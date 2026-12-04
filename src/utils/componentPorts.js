import {RESIZABLE_COMPONENT_TYPES, RESIZABLE_COMPONENT_TYPES_WITHOUT_PORTS} from './componentAppearance.js';
import {getComponentBounds, getComponentCenter, getComponentFootprint, getComponentQuarterTurns} from './stations.js';

export const COMPONENT_PORT_COLORS = {load: '#16a34a', unload: '#dc2626'};
const PORT_GROUP_FIELDS = {conveyor: 'conveyorPortsEnabled', agv: 'agvPortsEnabled'};
const PORTS = [
    {key: 'loadPoint', group: 'conveyor', label: '上料点', color: COMPONENT_PORT_COLORS.load, side: -1, excludedType: 'systemInput'},
    {key: 'unloadPoint', group: 'conveyor', label: '下料点', color: COMPONENT_PORT_COLORS.unload, side: 1, excludedType: 'systemOutput'},
    {key: 'agvLoadPoint', group: 'agv', label: '上料点', color: COMPONENT_PORT_COLORS.load, side: -1, excludedType: 'systemInput'},
    {key: 'agvUnloadPoint', group: 'agv', label: '下料点', color: COMPONENT_PORT_COLORS.unload, side: 1, excludedType: 'systemOutput'},
];

export function getComponentPorts(component) {
    const type = component?.type;
    if (!RESIZABLE_COMPONENT_TYPES.has(type) || RESIZABLE_COMPONENT_TYPES_WITHOUT_PORTS.has(type)) return [];
    return PORTS.filter(port => port.excludedType !== type);
}

export function areComponentPortsEnabled(component, group) {
    const enabled = component?.[PORT_GROUP_FIELDS[group]];
    return group === 'conveyor' ? enabled !== false : enabled === true;
}

export function setComponentPortsEnabled(component, group, enabled) {
    if (typeof enabled !== 'boolean' || !getComponentPorts(component).some(port => port.group === group)) return;
    component[PORT_GROUP_FIELDS[group]] = enabled;
}

function rotateOffset({x, y}, turns) {
    switch (turns) {
        case 1: return {x: y || 0, y: -x || 0};
        case 2: return {x: -x || 0, y: -y || 0};
        case 3: return {x: -y || 0, y: x || 0};
        default: return {x, y};
    }
}

function fitOffset(point, {width, height}) {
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
    return fitOffset(point, bounds);
}

export function getLocalComponentPorts(component) {
    const bounds = getComponentBounds(component);
    return Object.fromEntries(getComponentPorts(component).map(port => [
        port.key, localOffset(component, port, bounds),
    ]));
}

export function getComponentPortOffset(component, key) {
    const port = getComponentPorts(component).find(entry => entry.key === key);
    if (!port) return null;
    return rotateOffset(localOffset(component, port, getComponentBounds(component)), getComponentQuarterTurns(component));
}

export function getComponentPortPosition(component, key) {
    const offset = getComponentPortOffset(component, key);
    if (!offset) return null;
    const center = getComponentCenter(component);
    return {x: center.x + offset.x, y: center.y + offset.y};
}

export function getAgvEndpointPosition(component, portKey) {
    if (!portKey) return component?.type === 'node' ? getComponentCenter(component) : null;
    if (portKey !== 'agvLoadPoint' && portKey !== 'agvUnloadPoint') return null;
    return getComponentPortPosition(component, portKey);
}

export function formatAgvEndpointLabel(componentLabel, portKey) {
    const port = PORTS.find(entry => entry.group === 'agv' && entry.key === portKey);
    return port ? `${componentLabel} · AGV${port.label}` : componentLabel;
}

export function isValidComponentPortOffset(component, point) {
    const {width, height} = getComponentFootprint(component);
    return Number.isFinite(point?.x) && Number.isFinite(point?.y) &&
        Math.abs(point.x) <= width / 2 && Math.abs(point.y) <= height / 2;
}

export function setComponentPortOffset(component, key, point) {
    if (!getComponentPorts(component).some(port => port.key === key) || !isValidComponentPortOffset(component, point)) return;
    component[key] = rotateOffset(point, (4 - getComponentQuarterTurns(component)) % 4);
}

export function fitComponentPorts(component, previousPorts) {
    const bounds = getComponentBounds(component);
    for (const [key, point] of Object.entries(previousPorts)) component[key] = fitOffset(point, bounds);
}
