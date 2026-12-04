import {PRODUCTION_COMPONENT_TYPES} from './componentAppearance.js';
import {formatGenerationInterval, parseGenerationInterval} from './inputRules.js';
import {getComponentPorts} from './componentPorts.js';

export const AGV_CALL_TIMINGS = [
    {value: 'before-entry', label: '工件进入之前'},
    {value: 'after-entry', label: '工件进入之后'},
    {value: 'before-exit', label: '工件离开之前'},
    {value: 'after-exit', label: '工件离开之后'},
];

export function getAgvCallDraft(settings) {
    return {
        timing: settings?.timing ?? AGV_CALL_TIMINGS[0].value,
        rows: (settings?.rows ?? []).map(({fromStationId, toStationId, ...row}) => ({
            ...row,
            partName: row.partName ?? '',
            pathId: row.pathId ?? '',
            loadingTime: formatGenerationInterval(row.loadingTime ?? 60),
            unloadingTime: formatGenerationInterval(row.unloadingTime ?? 60),
        })),
    };
}

export function getAgvCallOptions(components) {
    const objects = components.filter(item => PRODUCTION_COMPONENT_TYPES.has(item.type));
    return {
        sources: objects.filter(item => getComponentPorts(item).some(port => port.key === 'agvUnloadPoint')),
        destinations: objects.filter(item => getComponentPorts(item).some(port => port.key === 'agvLoadPoint')),
        paths: components.filter(item => item.type === 'AGVpath'),
    };
}

export function readAgvCallDraft(draft, components) {
    if (!AGV_CALL_TIMINGS.some(option => option.value === draft?.timing) || !Array.isArray(draft.rows)) {
        return {error: '请选择有效的呼叫时机。'};
    }
    const {sources, destinations, paths} = getAgvCallOptions(components);
    const sourceIds = new Set(sources.map(item => item.id));
    const destinationIds = new Set(destinations.map(item => item.id));
    const pathIds = new Set(paths.map(item => item.id));
    const requiredReferences = [
        ['sourceId', sourceIds, '请选择带有 AGV 下料点的源对象。'],
        ['destinationId', destinationIds, '请选择带有 AGV 上料点的目的对象。'],
    ];
    const rows = [];
    for (const [index, row] of draft.rows.entries()) {
        for (const [field, ids, message] of requiredReferences) {
            if (!ids.has(row?.[field])) return {error: `第 ${index + 1} 行${message}`};
        }
        if (row.sourceId === row.destinationId) {
            return {error: `第 ${index + 1} 行的源对象和目的对象不能相同。`};
        }
        const partType = typeof row.partType === 'string' ? row.partType.trim() : '';
        const agvType = typeof row.agvType === 'string' ? row.agvType.trim() : '';
        if (!partType || !agvType) return {error: `第 ${index + 1} 行请填写工件类型和 AGV 类型。`};
        if (row.pathId && !pathIds.has(row.pathId)) return {error: `第 ${index + 1} 行请选择有效的 AGV 路径。`};
        const loadingTime = parseGenerationInterval(String(row.loadingTime ?? ''), {allowZero: true});
        const unloadingTime = parseGenerationInterval(String(row.unloadingTime ?? ''), {allowZero: true});
        if (!Number.isFinite(loadingTime) || !Number.isFinite(unloadingTime)) {
            return {error: `第 ${index + 1} 行请填写有效的装载时间和卸载时间。`};
        }
        rows.push({sourceId: row.sourceId, destinationId: row.destinationId,
            partType, agvType, partName: String(row.partName ?? '').trim(), pathId: row.pathId ?? '',
            loadingTime, unloadingTime});
    }
    return {settings: {timing: draft.timing, rows}};
}
