import {RESIZABLE_COMPONENT_TYPES, RESIZABLE_COMPONENT_TYPES_WITHOUT_PORTS} from './componentAppearance.js';
import {getComponentBounds, getComponentCenter, getComponentRotationDegrees, getStationType} from './stations.js';
import {insideOutline, nearestBoundary, shapePoints} from './shapeGeometry.js';
import {getWarehouseTrackPoints, WAREHOUSE_NODES, WAREHOUSE_TYPE} from './warehouse.js';

export const COMPONENT_PORT_COLORS = {load: '#16a34a', unload: '#dc2626'};
const PORT_GROUP_FIELDS = {conveyor: 'conveyorPortsEnabled', agv: 'agvPortsEnabled'};
const PORTS = [
    {key: 'loadPoint', group: 'conveyor', label: '上料点', color: COMPONENT_PORT_COLORS.load, side: -1, excludedType: 'systemInput'},
    {key: 'unloadPoint', group: 'conveyor', label: '下料点', color: COMPONENT_PORT_COLORS.unload, side: 1, excludedType: 'systemOutput'},
    {key: 'agvLoadPoint', group: 'agv', label: '上料点', color: COMPONENT_PORT_COLORS.load, side: -1, excludedType: 'systemInput'},
    {key: 'agvUnloadPoint', group: 'agv', label: '下料点', color: COMPONENT_PORT_COLORS.unload, side: 1, excludedType: 'systemOutput'},
];
const WAREHOUSE_PORTS = WAREHOUSE_NODES.map(node => ({...node, group: 'agv', color: getStationType().color}));

export function getComponentPorts(component) {
    const type = component?.type;
    if (type === WAREHOUSE_TYPE) return WAREHOUSE_PORTS;
    if (!RESIZABLE_COMPONENT_TYPES.has(type) || RESIZABLE_COMPONENT_TYPES_WITHOUT_PORTS.has(type)) return [];
    return PORTS.filter(port => port.excludedType !== type);
}

export function areComponentPortsEnabled(component, key) {
    const ports = getComponentPorts(component);
    const port = ports.find(port => port.key === key);
    if (port) {
        if (component.type === WAREHOUSE_TYPE) return true;
        const enabled = component[`${key}Enabled`];
        // 旧模型只有分组开关；未单独设置的料点继承旧状态。
        return typeof enabled === 'boolean' ? enabled : component[PORT_GROUP_FIELDS[port.group]] === true;
    }
    const groupPorts = ports.filter(port => port.group === key);
    return groupPorts.length > 0 && groupPorts.every(port => areComponentPortsEnabled(component, port.key));
}

export function setComponentPortsEnabled(component, key, enabled) {
    if (typeof enabled !== 'boolean' || component.type === WAREHOUSE_TYPE) return;
    const ports = getComponentPorts(component);
    if (ports.some(port => port.key === key)) {
        component[`${key}Enabled`] = enabled;
        return;
    }
    // 保留旧调用的分组设置能力；界面只传具体料点 key。
    for (const port of ports.filter(port => port.group === key)) component[`${port.key}Enabled`] = enabled;
}

function rotateOffsetDegrees({x, y}, degrees) {
    const radians = -degrees * Math.PI / 180;
    const cosine = Math.cos(radians), sine = Math.sin(radians);
    return {x: x * cosine - y * sine, y: x * sine + y * cosine};
}

function fitOffset(point, {width, height}, shape) {
    if (shape?.kind === 'circle') {
        const ratio = Math.min(1, (width / 2) / Math.hypot(point.x, point.y));
        return {x: point.x * ratio, y: point.y * ratio};
    }
    if (shape) {
        const vertices = shapePoints(shape, width, height);
        const local = {x: point.x + width / 2, y: point.y + height / 2};
        if (insideOutline(local, vertices)) return {...point};
        const nearest = nearestBoundary(local, vertices);
        return {x: nearest.x - width / 2, y: nearest.y - height / 2};
    }
    return {
        x: Math.max(-width / 2, Math.min(width / 2, point.x)),
        y: Math.max(-height / 2, Math.min(height / 2, point.y)),
    };
}

// 点位以组件自身轴存储，属性面板读写旋转后的画布坐标偏移。
function localOffset(component, {key, side, group}, bounds) {
    const saved = component[key];
    const defaultPoint = group === 'agv'
        ? {x: side * bounds.width / 4, y: -bounds.height / 2}
        : {x: side * bounds.width / 2, y: 0};
    const point = Number.isFinite(saved?.x) && Number.isFinite(saved?.y)
        ? saved : defaultPoint;
    return fitOffset(point, bounds, component.shape);
}

export function getLocalComponentPorts(component) {
    if (component.type === WAREHOUSE_TYPE) return {};
    const bounds = getComponentBounds(component);
    return Object.fromEntries(getComponentPorts(component).map(port => [
        port.key, localOffset(component, port, bounds),
    ]));
}

export function getComponentPortOffset(component, key) {
    const port = getComponentPorts(component).find(entry => entry.key === key);
    if (!port) return null;
    if (component.type === WAREHOUSE_TYPE) {
        const point = getWarehouseTrackPoints(component)[WAREHOUSE_PORTS.indexOf(port)];
        const center = getComponentCenter(component);
        return {x: point.x - center.x, y: point.y - center.y};
    }
    return rotateOffsetDegrees(localOffset(component, port, getComponentBounds(component)), getComponentRotationDegrees(component));
}

export function getComponentPortPosition(component, key) {
    const offset = getComponentPortOffset(component, key);
    if (!offset) return null;
    const center = getComponentCenter(component);
    return {x: center.x + offset.x, y: center.y + offset.y};
}

// 路径用已有的 agv 分组键同时绑定两个共用料点。
export function resolveAgvPortKey(component, key, previous) {
    if (!component || !key) return key;
    const load = getComponentPortPosition(component, 'agvLoadPoint');
    const unload = getComponentPortPosition(component, 'agvUnloadPoint');
    if (!load || !unload) return key;
    const loadEnabled = areComponentPortsEnabled(component, 'agvLoadPoint');
    const unloadEnabled = areComponentPortsEnabled(component, 'agvUnloadPoint');
    if (loadEnabled && unloadEnabled && Math.hypot(load.x - unload.x, load.y - unload.y) < 1e-9) return 'agv';
    if (key !== 'agv') return key;
    if (loadEnabled !== unloadEnabled) return loadEnabled ? 'agvLoadPoint' : 'agvUnloadPoint';
    if (!loadEnabled) return key;
    // 拆分共用点后，路径留在距离原端点最近的料点。
    const distance = point => Math.hypot(point.x - previous.x, point.y - previous.y);
    return distance(load) <= distance(unload) ? 'agvLoadPoint' : 'agvUnloadPoint';
}

export function getAgvEndpointPosition(component, portKey) {
    if (!portKey) return component?.type === 'node' ? getComponentCenter(component) : null;
    if (portKey === 'agv') return getComponentPortPosition(component, 'agvLoadPoint');
    if (getComponentPorts(component).some(port => port.group === 'agv' && port.key === portKey)) {
        return getComponentPortPosition(component, portKey);
    }
    return null;
}

export function formatAgvEndpointLabel(componentLabel, portKey) {
    if (portKey === 'agv') return `${componentLabel} 路 AGV上下料共用点`;
    const warehouseNode = WAREHOUSE_NODES.find(node => node.key === portKey);
    if (warehouseNode) return `${componentLabel} · ${warehouseNode.label}`;
    const port = PORTS.find(entry => entry.group === 'agv' && entry.key === portKey);
    return port ? `${componentLabel} · AGV${port.label}` : componentLabel;
}

export function isValidComponentPortOffset(component, point) {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
    const local = rotateOffsetDegrees(point, -getComponentRotationDegrees(component));
    const {width, height} = getComponentBounds(component);
    if (component.shape) {
        const fitted = fitOffset(local, {width, height}, component.shape);
        return Math.hypot(local.x - fitted.x, local.y - fitted.y) < 1e-8;
    }
    return Math.abs(local.x) <= width / 2 && Math.abs(local.y) <= height / 2;
}

export function setComponentPortOffset(component, key, point) {
    if (component.type === WAREHOUSE_TYPE || !getComponentPorts(component).some(port => port.key === key) ||
        !isValidComponentPortOffset(component, point)) return;
    component[key] = rotateOffsetDegrees(point, -getComponentRotationDegrees(component));
}

export function fitComponentPorts(component, previousPorts) {
    const bounds = getComponentBounds(component);
    for (const [key, point] of Object.entries(previousPorts)) component[key] = fitOffset(point, bounds, component.shape);
}
