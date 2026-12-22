import {insideOutline, shapePoints} from './shapeGeometry.js';
import {getComponentBounds, getStationType} from './stations.js';
import {isValidTimeDistribution} from './workstationProperties.js';

export const AGV_CONFIGURATION_TYPE = 'AGVconfiguration';
export const AGV_COUNT_PER_STATION = 1;
export const DEFAULT_AGV_TYPE = 'AGV';
export const DEFAULT_AGV_SPEED = 1;
export const AGV_FLEET_NUMERIC_COLUMNS = [
    {key: 'length', label: 'AGV长', unit: 'mm'},
    {key: 'width', label: 'AGV宽', unit: 'mm'},
    {key: 'emptySpeed', label: 'AGV空载速度', unit: 'm/s'},
    {key: 'loadedSpeed', label: 'AGV负载速度', unit: 'm/s'},
    {key: 'emptyAcceleration', label: '空载加速度', unit: 'm/s2', min: 0, defaultValue: 0},
    {key: 'loadedAcceleration', label: '负载加速度', unit: 'm/s2', min: 0, defaultValue: 0},
];
export const AGV_FLEET_TIME_COLUMNS = [
    {key: 'loadTime', label: '装载时间'},
    {key: 'unloadTime', label: '卸载时间'},
];
export const findAgvConfiguration = components => components.find(item => item.type === AGV_CONFIGURATION_TYPE);
export const isAgvParkingStation = item => item?.type === 'node' && getStationType(item).value === 'parking';
export const getAgvParkingStations = components => components.filter(isAgvParkingStation);

export function createAgvRow(stationId = '') {
    return {
        agvType: DEFAULT_AGV_TYPE,
        stationId,
        count: AGV_COUNT_PER_STATION,
        length: 900,
        width: 700,
        emptySpeed: DEFAULT_AGV_SPEED,
        loadedSpeed: DEFAULT_AGV_SPEED,
        emptyAcceleration: 0,
        loadedAcceleration: 0,
        loadTime: 0,
        unloadTime: 0,
    };
}

// 旧配置和定值仍以秒数保存，分布参数沿用设备时长的数据结构。
export function getAgvTimeConfig(value) {
    return value && typeof value === 'object' ? value : {distribution: 'constant', parameters: [value ?? 0]};
}

const isPositiveNumber = value => Number.isFinite(value) && value > 0;
const EPSILON = 1e-8;

// 边界接触允许。检查多边形是否有边穿过车身内部，以覆盖凹形停靠站。
function crossesVehicleInterior(a, b, center, halfSize) {
    let enter = 0;
    let leave = 1;
    for (const axis of ['x', 'y']) {
        const low = center[axis] - halfSize[axis] + EPSILON;
        const high = center[axis] + halfSize[axis] - EPSILON;
        const delta = b[axis] - a[axis];
        if (low >= high) return false;
        if (Math.abs(delta) < EPSILON) {
            if (a[axis] <= low || a[axis] >= high) return false;
        } else {
            const first = (low - a[axis]) / delta;
            const last = (high - a[axis]) / delta;
            enter = Math.max(enter, Math.min(first, last));
            leave = Math.min(leave, Math.max(first, last));
        }
    }
    return enter < leave;
}

export function canParkAgv(station, row) {
    if (!isAgvParkingStation(station) || !isPositiveNumber(row?.length) || !isPositiveNumber(row?.width)) return false;
    const {width, height} = getComponentBounds(station);
    const length = row.length / 1000;
    const vehicleWidth = row.width / 1000;
    if (length > width + EPSILON || vehicleWidth > height + EPSILON) return false;
    if (!station.shape) return true;
    if (station.shape.kind === 'circle') return Math.hypot(length, vehicleWidth) <= width + EPSILON;

    const outline = shapePoints(station.shape, width, height);
    const center = {x: width / 2, y: height / 2};
    const halfSize = {x: length / 2, y: vehicleWidth / 2};
    return insideOutline(center, outline) &&
        !outline.some((a, index) => crossesVehicleInterior(a, outline[(index + 1) % outline.length], center, halfSize));
}

export const isValidAgvRange = value => value === null || (Number.isFinite(value) && value >= 0);

export function parseAgvRange(text) {
    const input = text.trim();
    if (input === '∞' || input === '+∞') return null;
    const value = input === '' ? NaN : Number(input);
    return isValidAgvRange(value) ? value : undefined;
}

export function getAgvRowsError(rows, components) {
    if (!Array.isArray(rows)) return 'AGV 配置表无效。';
    const used = new Set();
    const stations = new Map(getAgvParkingStations(components).map(station => [station.id, station]));
    for (const [index, row] of rows.entries()) {
        const prefix = `第 ${index + 1} 行`;
        const station = stations.get(row?.stationId);
        if (!station) return `${prefix}请选择一个有效的停靠站点。`;
        if (typeof row.agvType !== 'string' || !row.agvType.trim()) return `${prefix}请填写 AGV 类型。`;
        if (used.has(row.stationId)) return `${prefix}的停靠站点已被选用。`;
        used.add(row.stationId);
        if (![row.length, row.width].every(isPositiveNumber)) return `${prefix}的 AGV 长、宽都须大于 0。`;
        if (!canParkAgv(station, row)) return `${prefix}所选的停靠站点放不下一辆 AGV。`;
        if (row.count !== AGV_COUNT_PER_STATION) return `${prefix}的 AGV 数量须为 1。`;
        if (![row.emptySpeed, row.loadedSpeed].every(isPositiveNumber)) {
            return `${prefix}的空载速度和负载速度都须大于 0。`;
        }
        if (![row.emptyAcceleration ?? 0, row.loadedAcceleration ?? 0].every(value => Number.isFinite(value) && value >= 0)) {
            return `${prefix}的空载加速度和负载加速度都须大于或等于 0。`;
        }
        for (const {key, label} of AGV_FLEET_TIME_COLUMNS) {
            if (!isValidTimeDistribution(getAgvTimeConfig(row[key]))) return `${prefix}的${label}参数无效。`;
        }
    }
    return '';
}
