import {getPathGeometryBounds, pointOnPathSegment} from './agvPath.js';
import {footprintsOverlap} from './componentCollision.js';

const EPS = 1e-8;
const PASSING_GAP_MS = 1;

export function sliceAgvSegment(segment, from, to) {
    return {...segment, start: pointOnPathSegment(segment, from), end: pointOnPathSegment(segment, to),
        length: segment.length * (to - from),
        ...(segment.type === 'arc' && {startAngle: segment.startAngle + segment.sweep * from,
            sweep: segment.sweep * (to - from)})};
}

export function getAgvTravelRoute(segments, end, angle = 0) {
    return {segments, end, angle, length: segments.reduce((sum, segment) => sum + segment.length, 0)};
}

// 从站点中心沿路径寻找第一次越过边界的位置，进站沿反向寻找。
export function getAgvRoadOutsideParking(route, bounds, departing) {
    const inside = point => point.x >= bounds.x - EPS && point.x <= bounds.x + bounds.width + EPS &&
        point.y >= bounds.y - EPS && point.y <= bounds.y + bounds.height + EPS;
    const segments = departing ? route.segments : [...route.segments].reverse();
    for (const [index, segment] of segments.entries()) {
        if (!segment.length) continue;
        const steps = segment.type === 'arc' ? 32 : 1;
        const fraction = progress => departing ? progress : 1 - progress;
        for (let step = 1; step <= steps; step++) {
            if (inside(pointOnPathSegment(segment, fraction(step / steps)))) continue;
            let lo = (step - 1) / steps, hi = step / steps;
            for (let i = 0; i < 32; i++) {
                const mid = (lo + hi) / 2;
                if (inside(pointOnPathSegment(segment, fraction(mid)))) lo = mid;
                else hi = mid;
            }
            const cut = fraction(lo);
            const join = pointOnPathSegment(segment, cut);
            const retained = departing
                ? [sliceAgvSegment(segment, cut, 1), ...route.segments.slice(index + 1)]
                : [...route.segments.slice(0, segments.length - index - 1), sliceAgvSegment(segment, 0, cut)];
            return {join, route: getAgvTravelRoute(retained, departing ? route.end : join, route.angle)};
        }
    }
    const join = departing ? route.segments[0].start : route.end;
    return {join, route};
}

export function getAgvParkingPaths(from, to) {
    const candidates = [[from, to]];
    if (Math.abs(from.x - to.x) > EPS && Math.abs(from.y - to.y) > EPS) {
        candidates.push([from, {x: from.x, y: to.y}, to], [from, {x: to.x, y: from.y}, to]);
    }
    const paths = candidates.map(nodes => nodes.slice(1).map((end, index) => {
        const start = nodes[index];
        return {type: 'line', start, end, length: Math.hypot(end.x - start.x, end.y - start.y),
            angle: Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI};
    }).filter(segment => segment.length > EPS));
    // 车位内允许低速横移，在窄通道里保持车身朝向。
    const angle = from.angle ?? to.angle;
    const sideways = paths.filter(path => path.some(segment => Math.abs(Math.sin((segment.angle - angle) * Math.PI / 180)) > EPS));
    return [...paths, ...sideways.map(path => path.map(segment => ({...segment, angle})))];
}

export function getAgvParkingApproaches(route, vehicle) {
    const last = route.segments.at(-1);
    const angle = vehicle.berth.angle;
    if (last?.type !== 'line' || !last.length ||
        Math.abs(Math.sin((last.angle - angle) * Math.PI / 180)) <= EPS) return [route.segments];
    const maneuverLength = Math.min(last.length, Math.hypot(vehicle.length, vehicle.width) / 2);
    const cut = 1 - maneuverLength / last.length;
    const approach = {...sliceAgvSegment(last, cut, 1), angle};
    const prefix = route.segments.slice(0, -1);
    if (cut > 0) prefix.push(sliceAgvSegment(last, 0, cut));
    return [route.segments, [...prefix, approach]];
}

function convexHull(points) {
    const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
    const side = points => {
        const result = [];
        for (const point of points) {
            while (result.length >= 2) {
                const [a, b] = result.slice(-2);
                const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
                if (cross > 0) break;
                result.pop();
            }
            result.push(point);
        }
        return result.slice(0, -1);
    };
    return [...side(sorted), ...side([...sorted].reverse())];
}

export function getAgvFootprint(vehicle, pose, end) {
    const radians = pose.angle * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    const corners = point => [
        [-1, -1], [1, -1], [1, 1], [-1, 1],
    ].map(([horizontal, vertical]) => ({
        x: point.x + horizontal * vehicle.length / 2 * cos - vertical * vehicle.width / 2 * sin,
        y: point.y + horizontal * vehicle.length / 2 * sin + vertical * vehicle.width / 2 * cos,
    }));
    const vertices = end ? convexHull([...corners(pose), ...corners(end)]) : corners(pose);
    const xs = vertices.map(point => point.x), ys = vertices.map(point => point.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return {x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y,
        vertices: vertices.map(point => ({x: point.x - x, y: point.y - y}))};
}

export function getAgvTravelWindows(vehicle, route, speed, from, footprintsBySegment) {
    const windows = [];
    for (const segment of route.segments) {
        if (!segment.length) continue;
        let footprints = footprintsBySegment.get(segment);
        if (!footprints) {
            const count = Math.min(128, Math.ceil(segment.length / Math.max(vehicle.length, vehicle.width, 0.5)));
            footprints = Array.from({length: count}, (_, index) => {
                const slice = sliceAgvSegment(segment, index / count, (index + 1) / count);
                if (slice.type === 'line') return getAgvFootprint(vehicle, {...slice.start, angle: slice.angle}, slice.end);
                const radius = Math.hypot(vehicle.length, vehicle.width) / 2;
                const {minX, minY, maxX, maxY} = getPathGeometryBounds([slice], radius);
                return {x: minX, y: minY, width: maxX - minX, height: maxY - minY};
            });
            footprintsBySegment.set(segment, footprints);
        }
        const count = footprints.length;
        const duration = segment.length / speed * 1000;
        for (const [index, footprint] of footprints.entries()) {
            windows.push({from: from + duration * index / count, to: from + duration * (index + 1) / count,
                footprint});
        }
        from += duration;
    }
    return windows;
}

// 把线路上相交的扫掠区域分配到不同时间窗，包含转角、站点与双向共线路段。
export function getAgvDepartureTime(windows, traffic, at, overlapCache) {
    const conflicts = [];
    for (const window of windows) {
        let overlaps = overlapCache.get(window.footprint);
        if (!overlaps) overlapCache.set(window.footprint, overlaps = new WeakMap());
        for (const other of traffic) {
            const from = other.from - window.to - PASSING_GAP_MS;
            const to = other.to - window.from + PASSING_GAP_MS;
            if (to <= at) continue;
            let overlap = overlaps.get(other.footprint);
            if (overlap === undefined) {
                overlap = footprintsOverlap(window.footprint, other.footprint);
                overlaps.set(other.footprint, overlap);
            }
            if (!overlap) continue;
            if (to === Infinity && from < at - EPS) return Infinity;
            if (from < to) conflicts.push({from, to});
        }
    }
    conflicts.sort((a, b) => a.from - b.from);
    for (const conflict of conflicts) {
        if (conflict.from >= at - EPS) break;
        at = Math.max(at, conflict.to);
    }
    return at;
}
