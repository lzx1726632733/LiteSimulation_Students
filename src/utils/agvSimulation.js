import {findAgvConfiguration, getAgvParkingLayout, getAgvType} from './agvConfiguration.js';
import {getAgvEndpointId, getAgvNetwork, getShortestAgvRoutes, getShortestAgvPath, getAgvRouteSegments} from './agvNetwork.js';
import {getComponentFootprint, getComponentQuarterTurns} from './stations.js';
import {getPointOnConnection} from './connectionLine.js';
import {getAgvFootprint, getAgvDepartureTime, getAgvParkingApproaches, getAgvParkingPaths, getAgvRoadOutsideParking, getAgvTravelRoute, getAgvTravelWindows} from './agvTraffic.js';

function getTravelSegments({geometry: {segments}, reversed}) {
    if (!reversed) return segments;
    // 反向沿原有圆弧行驶，保留相邻圆角的实际切点。
    return [...segments].reverse().map(segment => {
        const {start, end, startAngle, sweep, angle} = segment;
        return segment.type === 'arc'
            ? {...segment, start: end, end: start, startAngle: startAngle + sweep, sweep: -sweep}
            : {...segment, start: end, end: start, angle: angle > 0 ? angle - 180 : angle + 180};
    });
}

export function createAgvSimulation() {
    const vehicles = [];
    const requests = [];
    const jobs = new Map();
    const travelFootprints = new WeakMap();
    const overlapCache = new WeakMap();
    let network;
    let shortest;
    let routes;

    function reset() {
        vehicles.length = 0;
        requests.length = 0;
        jobs.clear();
        network = undefined;
    }

    function initialize(components) {
        if (network) return false;
        network = getAgvNetwork(components);
        routes = new Map();
        const stations = new Map(network.stations.map(station => [station.id, station]));
        const usedStations = new Set();
        for (const row of findAgvConfiguration(components)?.agvRows ?? []) {
            const station = stations.get(row.stationId);
            const layout = getAgvParkingLayout(station, row);
            const type = getAgvType(row);
            if (!layout || !type || usedStations.has(station.id) ||
                ![row.emptySpeed, row.loadedSpeed].every(speed => Number.isFinite(speed) && speed > 0)) continue;
            usedStations.add(station.id);
            const {width, height, count, columns, rows, vehicleLength, vehicleWidth} = layout;
            const angle = -90 * getComponentQuarterTurns(station);
            const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
            const footprint = getComponentFootprint(station);
            for (let index = 0; index < count; index++) {
                const rowIndex = Math.floor(index / columns);
                const columnsInRow = Math.min(columns, count - rowIndex * columns);
                const x = width * ((index % columns + 0.5) / columnsInRow - 0.5);
                const y = height * (0.5 - (rowIndex + 0.5) / rows);
                const berth = {x: station.x + x * cos - y * sin, y: station.y + x * sin + y * cos, angle};
                vehicles.push({id: `${station.id}:agv:${index + 1}`, type, homeId: station.id, berth,
                    footprint, length: vehicleLength, width: vehicleWidth, ...berth,
                    emptySpeed: row.emptySpeed, loadedSpeed: row.loadedSpeed, phase: 'idle'});
            }
        }
        shortest = vehicles.length ? getShortestAgvRoutes(network) : null;
        return vehicles.length > 0;
    }

    function getRoute(fromId, toId) {
        let destinations = routes.get(fromId);
        if (!destinations) routes.set(fromId, destinations = new Map());
        if (destinations.has(toId)) return destinations.get(toId);
        const path = getAgvRouteSegments(network, fromId, getShortestAgvPath(shortest, fromId, toId));
        let route = null;
        if (path) {
            const segments = path.flatMap(getTravelSegments);
            route = getAgvTravelRoute(segments, segments.at(-1).end, segments[0].angle);
        }
        destinations.set(toId, route);
        return route;
    }

    function enqueue(part, rule) {
        if (!shortest || part.agvReserved) return false;
        const pickupId = getAgvEndpointId(rule.sourceId, 'agvUnloadPoint');
        const dropoffId = getAgvEndpointId(rule.destinationId, 'agvLoadPoint');
        const loadedRoute = getRoute(pickupId, dropoffId);
        if (!loadedRoute) return false;
        const candidates = [];
        for (const vehicle of vehicles) {
            if (vehicle.type !== rule.agvType) continue;
            const pickup = getRoute(vehicle.homeId, pickupId);
            const returning = getRoute(dropoffId, vehicle.homeId);
            if (!pickup || !returning) continue;
            const exit = getAgvRoadOutsideParking(pickup, vehicle.footprint, true);
            const entrance = getAgvRoadOutsideParking(returning, vehicle.footprint, false);
            const distance = Math.hypot(vehicle.berth.x - exit.join.x, vehicle.berth.y - exit.join.y);
            candidates.push({vehicle, exit, entrance, distance});
        }
        if (!candidates.length) return false;
        candidates.sort((a, b) => a.distance - b.distance);
        part.agvReserved = true;
        requests.push({part, rule, loadedRoute, candidates});
        return true;
    }

    function berthWindow(vehicle, from, to) {
        return {from, to, footprint: getAgvFootprint(vehicle, vehicle.berth)};
    }

    function planTrip(vehicle, rule, pickup, loadedRoute, returning) {
        const stages = [];
        const windows = [];
        let footprintsBySegment = travelFootprints.get(vehicle);
        if (!footprintsBySegment) travelFootprints.set(vehicle, footprintsBySegment = new WeakMap());
        let time = 0;
        const drive = (phase, route, speed) => {
            const duration = route.length / speed * 1000;
            stages.push({phase, route, speed, from: time, to: time + duration});
            for (const window of getAgvTravelWindows(vehicle, route, speed, time, footprintsBySegment)) windows.push(window);
            time += duration;
        };
        const stop = (phase, route, seconds) => {
            const position = getPointOnConnection(route, route.length);
            const to = time + seconds * 1000;
            stages.push({phase, from: time, to});
            if (to > time) windows.push({from: time, to, footprint: getAgvFootprint(vehicle, position)});
            time = to;
        };
        drive('to-pickup', pickup, vehicle.emptySpeed);
        stop('loading', pickup, rule.loadingTime);
        drive('to-dropoff', loadedRoute, vehicle.loadedSpeed);
        stop('unloading', loadedRoute, rule.unloadingTime);
        drive('returning', returning, vehicle.emptySpeed);
        windows.push(berthWindow(vehicle, time, Infinity));
        return {stages, windows};
    }

    function findTrip(request, at) {
        let earliest;
        for (const {vehicle, exit, entrance} of request.candidates) {
            if (jobs.has(vehicle.id)) continue;
            const traffic = [];
            for (const other of vehicles) {
                if (other === vehicle) continue;
                const job = jobs.get(other.id);
                if (!job) traffic.push(berthWindow(other, at, Infinity));
                else {
                    if (job.start > at) traffic.push(berthWindow(other, at, job.start));
                    for (const window of job.windows) if (window.to > at) traffic.push(window);
                }
            }

            const returningPaths = getAgvParkingApproaches(entrance.route, vehicle).flatMap(approach =>
                getAgvParkingPaths(entrance.join, vehicle.berth).map(arriving =>
                    getAgvTravelRoute([...approach, ...arriving], vehicle.berth, vehicle.berth.angle)));
            for (const departing of getAgvParkingPaths(vehicle.berth, exit.join)) {
                const pickup = getAgvTravelRoute([...departing, ...exit.route.segments], exit.route.end, vehicle.berth.angle);
                for (const returning of returningPaths) {
                    const plan = planTrip(vehicle, request.rule, pickup, request.loadedRoute, returning);
                    const start = getAgvDepartureTime(plan.windows, traffic, at, overlapCache);
                    if (!Number.isFinite(start) || (earliest && start >= earliest.start)) continue;
                    earliest = {vehicle, start, ...plan};
                    if (start === at) return earliest;
                }
            }
        }
        return earliest;
    }

    function dispatch(at, schedule, canReserve, reserve) {
        for (let index = 0; index < requests.length;) {
            const request = requests[index];
            const destinationId = request.rule.destinationId;
            const plan = canReserve(destinationId) ? findTrip(request, at) : null;
            if (!plan) {
                index++;
                continue;
            }
            requests.splice(index, 1);
            const {vehicle, start, stages, windows} = plan;
            const job = {...request, vehicle, start, stages, destinationId, awaitingUnload: true, loaded: false,
                windows: windows.map(window => ({...window, from: window.from + start, to: window.to + start})),
                stageIndex: -1, nextAt: start};
            jobs.set(vehicle.id, job);
            reserve(destinationId);
            vehicle.phase = 'waiting-to-depart';
            if (start === at) startNextStage(job, schedule);
            else scheduleStage(job, schedule);
            // 一辆车的离库时间确定后，之前挡住的车位也可以重新尝试。
            index = 0;
        }
    }

    function scheduleStage(job, schedule) {
        schedule({kind: 'agv-stage', at: job.nextAt, agvJob: job});
    }

    function startNextStage(job, schedule) {
        const stage = job.stages[++job.stageIndex];
        job.vehicle.phase = stage.phase;
        job.nextAt = job.start + stage.to;
        scheduleStage(job, schedule);
    }

    function scheduleEvents(schedule) {
        for (const job of jobs.values()) scheduleStage(job, schedule);
    }

    function updatePosition(job, at) {
        const stage = job.stages[job.stageIndex];
        if (!stage?.route) return false;
        const elapsed = Math.max(0, Math.min(at, job.nextAt) - (job.start + stage.from));
        Object.assign(job.vehicle, getPointOnConnection(stage.route, elapsed * stage.speed / 1000));
        return true;
    }

    function advancePosition(at) {
        let changed = false;
        for (const job of jobs.values()) changed = updatePosition(job, at) || changed;
        return changed;
    }

    function finishStage(job, at, schedule, load, unload, release) {
        const {vehicle, part, rule} = job;
        updatePosition(job, at);
        if (vehicle.phase === 'loading') job.loaded = load(part, vehicle, at);
        if (vehicle.phase === 'unloading') {
            job.awaitingUnload = false;
            if (!job.loaded || !unload(part, rule, at)) release(rule.destinationId);
        }
        if (vehicle.phase === 'returning') {
            Object.assign(vehicle, vehicle.berth, {phase: 'idle'});
            jobs.delete(vehicle.id);
        } else {
            startNextStage(job, schedule);
        }
    }

    function* reservedDestinations() {
        for (const job of jobs.values()) if (job.awaitingUnload) yield job.destinationId;
    }

    return {vehicles, initialize, reset, enqueue, dispatch, scheduleEvents, finishStage, advancePosition,
        reservedDestinations, hasPendingRequests: () => requests.length > 0,
        isBusy: () => jobs.size > 0 || requests.length > 0};
}
