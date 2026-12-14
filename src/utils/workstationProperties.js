// 设备时长固定为定值，内部以秒存储，精确到毫秒。
export const WORKSTATION_PROPERTY_DEFAULTS = {
    processingTime: 60,
    setupTime: 0,
};

export const PARALLEL_WORKSTATION_PROPERTY_DEFAULTS = {
    equipmentCount: 1,
    bufferCapacity: 0,
    schedulingRule: 'FIFS',
    ...WORKSTATION_PROPERTY_DEFAULTS,
};

export function isValidWorkstationProperty(field, value) {
    if (Object.hasOwn(WORKSTATION_PROPERTY_DEFAULTS, field) && value && typeof value === 'object') return isValidTimeDistribution(value);
    return Object.hasOwn(WORKSTATION_PROPERTY_DEFAULTS, field) &&
        Number.isFinite(value) && value >= 0 && Number.isSafeInteger(Math.round(value * 1000));
}

export const TIME_DISTRIBUTIONS = [
    {id: 'constant', label: '定值', defaults: [60], hint: '时长（秒），≥ 0。例如：60'},
    {id: 'exponential', label: '指数分布', defaults: [60], hint: '均值（秒），> 0。例如：60'},
    {id: 'normal', label: '正态分布', defaults: [60, 10], hint: '均值（秒）, 标准差（秒）；均值 ≥ 0，标准差 > 0。例如：60, 10'},
    {id: 'uniform', label: '均匀分布', defaults: [30, 90], hint: '下限（秒）, 上限（秒）；0 ≤ 下限 < 上限。例如：30, 90'},
    {id: 'gamma', label: 'Gamma分布', defaults: [2, 30], hint: '形状参数 k, 尺度参数 θ（秒）；均 > 0。例如：2, 30'},
    {id: 'weibull', label: 'Weibull分布', defaults: [2, 60], hint: '形状参数 k, 尺度参数 λ（秒）；均 > 0。例如：2, 60'},
    {id: 'erlang', label: 'n阶Erlang分布', defaults: [2, 30], hint: '阶数 n, 每阶段均值（秒）；n 为正整数，均值 > 0。例如：2, 30'},
    {id: 'triangular', label: '三角分布', defaults: [30, 60, 90], hint: '最小值, 最可能值, 最大值（秒）；0 ≤ 最小值 ≤ 最可能值 ≤ 最大值，最小值 < 最大值。例如：30, 60, 90'},
];

export function isValidTimeDistribution(value) {
    const definition = TIME_DISTRIBUTIONS.find(entry => entry.id === value?.distribution);
    const p = value?.parameters;
    if (!definition || !Array.isArray(p) || p.length !== definition.defaults.length || !p.every(Number.isFinite)) return false;
    switch (value.distribution) {
        case 'constant': return p[0] >= 0;
        case 'normal': return p[0] >= 0 && p[1] > 0;
        case 'uniform': return p[0] >= 0 && p[0] < p[1];
        case 'triangular': return p[0] >= 0 && p[0] <= p[1] && p[1] <= p[2] && p[0] < p[2];
        case 'erlang': return Number.isSafeInteger(p[0]) && p[0] > 0 && p[1] > 0;
        default: return p.every(number => number > 0);
    }
}

export function isValidParallelWorkstationProperty(field, value) {
    if (field === 'bufferCapacity') return Number.isSafeInteger(value) && value >= 0;
    if (field === 'schedulingRule') return value === 'FIFS';
    if (field === 'equipmentCount') return Number.isSafeInteger(value) && value >= 1;
    return isValidWorkstationProperty(field, value);
}

// ID 随模型保存；缩减后新增设备使用递增序号，避免历史加工记录关联到另一台设备。
export function ensureParallelWorkstationEquipment(station) {
    const count = isValidParallelWorkstationProperty('equipmentCount', station.equipmentCount) ?
        station.equipmentCount : PARALLEL_WORKSTATION_PROPERTY_DEFAULTS.equipmentCount;
    const prefix = `${station.id}:equipment:`;
    const ids = [...new Set((station.equipmentIds ?? []).filter(id => typeof id === 'string' &&
        id.startsWith(prefix) && /^[1-9]\d*$/.test(id.slice(prefix.length))))];
    let next = Math.max(1, Number.isSafeInteger(station.nextEquipmentIndex) ? station.nextEquipmentIndex : 1,
        ...ids.map(id => Number(id.slice(prefix.length)) + 1));
    ids.length = Math.min(ids.length, count);
    while (ids.length < count) ids.push(`${prefix}${next++}`);
    if (!station.equipmentIds || station.equipmentIds.length !== ids.length ||
        ids.some((id, index) => id !== station.equipmentIds[index])) station.equipmentIds = ids;
    if (station.nextEquipmentIndex !== next) station.nextEquipmentIndex = next;
    return station.equipmentIds;
}

export function parseGenerationInterval(text, {allowZero = false} = {}) {
    const parts = text.trim().split(':');
    if (parts.length > 4 || !parts.every((part, index) =>
        (index === parts.length - 1 ? /^\d+(?:\.\d{1,3})?$/ : /^\d+$/).test(part))) return NaN;
    const values = parts.map(Number);
    const last = values.length - 1;
    if (last >= 1 && values[last] >= 60) return NaN;
    if (last >= 2 && values[last - 1] >= 60) return NaN;
    if (last === 3 && values[1] >= 24) return NaN;
    const units = [1000, 60000, 3600000, 86400000];
    const milliseconds = values.reduce((total, value, index) => total + Math.round(value * units[last - index]), 0);
    return Number.isSafeInteger(milliseconds) && (allowZero ? milliseconds >= 0 : milliseconds > 0) ? milliseconds / 1000 : NaN;
}

export function formatGenerationInterval(seconds) {
    let remaining = Math.round(seconds * 1000);
    const days = Math.floor(remaining / 86400000);
    remaining %= 86400000;
    const hours = Math.floor(remaining / 3600000);
    remaining %= 3600000;
    const minutes = Math.floor(remaining / 60000);
    const lastSeconds = (remaining % 60000) / 1000;
    if (days) return `${days}:${hours}:${minutes}:${lastSeconds}`;
    if (hours) return `${hours}:${minutes}:${lastSeconds}`;
    return `${minutes}:${lastSeconds}`;
}
