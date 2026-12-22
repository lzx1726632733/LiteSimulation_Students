import {getAgvPathDirection, getPathParameters} from './agvPath.js';
import {areComponentPortsEnabled, getComponentPorts, resolveAgvPortKey} from './componentPorts.js';
import {getWarehouseTrackPoints, WAREHOUSE_NODES, WAREHOUSE_TYPE} from './warehouse.js';

// 一个组件的上料点和下料点是两个独立的路网节点。
export function getAgvEndpointId(componentId, portKey) {
    return portKey ? JSON.stringify([componentId, portKey]) : componentId;
}

export const getWarehouseTrackId = warehouseId => JSON.stringify([warehouseId, 'warehouseTrack']);

export function getAgvNetwork(components) {
    const stations = components.filter(item => item.type === 'node');
    const byId = new Map(stations.map(item => [item.id, item]));
    const aliases = new Map();
    for (const component of components) {
        for (const {key, group} of getComponentPorts(component)) {
            if (group !== 'agv' || !areComponentPortsEnabled(component, key)) continue;
            const portKey = resolveAgvPortKey(component, key);
            const id = getAgvEndpointId(component.id, portKey);
            byId.set(id, {id, component, portKey});
            aliases.set(getAgvEndpointId(component.id, key), id);
        }
    }
    const endpoints = [...byId.values()];
    const incoming = new Map(endpoints.map(({id}) => [id, []]));
    const outgoing = new Map(endpoints.map(({id}) => [id, []]));
    const segments = new Map();
    function addEdge(edge) {
        outgoing.get(edge.fromId).push(edge);
        incoming.get(edge.toId).push(edge);
    }

    for (const item of components) {
        const warehouse = item.type === WAREHOUSE_TYPE;
        if (!warehouse && item.type !== 'AGVpath') continue;
        const start = warehouse ? getAgvEndpointId(item.id, WAREHOUSE_NODES[0].key) : getAgvEndpointId(item.fromId, item.fromPort);
        const end = warehouse ? getAgvEndpointId(item.id, WAREHOUSE_NODES[1].key) : getAgvEndpointId(item.toId, item.toPort);
        const fromId = aliases.get(start) ?? start;
        const toId = aliases.get(end) ?? end;
        if (!outgoing.has(fromId) || !incoming.has(toId)) continue;
        const geometry = warehouse ? getPathParameters(getWarehouseTrackPoints(item), {}) : getPathParameters(item.nodes, item);
        if (!Number.isFinite(geometry?.length)) continue;
        const direction = warehouse ? 'bidirectional' : getAgvPathDirection(item);
        const id = warehouse ? getWarehouseTrackId(item.id) : item.id;
        const segment = {id, item, fromId, toId, length: geometry.length, direction, geometry};
        segments.set(id, segment);
        if (direction !== 'reverse') addEdge(segment);
        if (direction !== 'forward') {
            addEdge({...segment, fromId: toId, toId: fromId, reversed: true});
        }
    }
    return {stations, endpoints, segments, incoming, outgoing};
}

// 从每个站点做一次 Dijkstra；保留前驱线段供选中路线时还原。
export function getShortestAgvRoutes({endpoints, outgoing}) {
    const rows = [];
    const previousByOrigin = new Map();
    for (const {id: fromId} of endpoints) {
        const distance = new Map([[fromId, 0]]);
        const previous = new Map();
        const pending = new Set([fromId]);
        while (pending.size) {
            let closest;
            let bestDistance = Infinity;
            for (const id of pending) {
                if (distance.get(id) < bestDistance) {
                    closest = id;
                    bestDistance = distance.get(id);
                }
            }
            pending.delete(closest);
            for (const segment of outgoing.get(closest)) {
                const next = bestDistance + segment.length;
                if (next >= (distance.get(segment.toId) ?? Infinity)) continue;
                distance.set(segment.toId, next);
                previous.set(segment.toId, segment);
                pending.add(segment.toId);
            }
        }
        previousByOrigin.set(fromId, previous);
        for (const {id: toId} of endpoints) {
            if (fromId !== toId && distance.has(toId)) rows.push({fromId, toId, length: distance.get(toId)});
        }
    }
    return {rows, previousByOrigin};
}

export function getShortestAgvPath({previousByOrigin}, fromId, toId) {
    if (fromId === toId) return null;
    const previous = previousByOrigin.get(fromId);
    const pathIds = [];
    while (toId !== fromId) {
        const segment = previous?.get(toId);
        if (!segment) return null;
        pathIds.push(segment.id);
        toId = segment.fromId;
    }
    return pathIds.reverse();
}

// 路线保存画布路径 ID，结合出发端点确定每段的实际行驶方向。
export function getAgvRouteSegments(network, fromId, pathIds) {
    if (!Array.isArray(pathIds) || !pathIds.length) return null;
    const segments = [];
    let current = fromId;
    for (const id of pathIds) {
        const segment = network.outgoing.get(current)?.find(edge => edge.id === id);
        if (!segment) return null;
        segments.push(segment);
        current = segment.toId;
    }
    return segments;
}

export function getCustomAgvRouteLength(network, route) {
    if (!route || route.fromId === route.toId) return null;
    const segments = getAgvRouteSegments(network, route.fromId, route.pathIds);
    if (!segments || segments.at(-1).toId !== route.toId) return null;
    const length = segments.reduce((sum, segment) => sum + segment.length, 0);
    return Number.isFinite(length) ? length : null;
}

export function getCustomAgvRoutesError(network, routes) {
    const names = new Set();
    for (const route of routes) {
        if (typeof route?.name !== 'string' || !route.name.trim()) return '请输入 AGV 路线编号。';
        if (names.has(route.name.trim())) return `路线编号「${route.name}」已存在。`;
        names.add(route.name.trim());
        if (getCustomAgvRouteLength(network, route) === null) return `路线「${route.name}」的端点或线段连接已失效。`;
    }
    return '';
}

