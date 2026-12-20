import {isValidTimeDistribution} from './workstationProperties.js';

export function createAssemblyRow(rows) {
    let index = 1;
    while (rows.some(row => row.partType.trim() === `Assembly${index}`)) index++;
    return {partType: `Assembly${index}`, name: '', fillColor: '#3b82f6', outputQuantity: 1,
        assemblyTime: {distribution: 'constant', parameters: [60]},
        setupTime: {distribution: 'constant', parameters: [0]}, components: []};
}

export function getAssemblyTableError(rows) {
    if (!Array.isArray(rows)) return '装配表必须为表格数据。';
    const types = new Set();
    for (const [index, row] of rows.entries()) {
        const prefix = `第 ${index + 1} 行：`;
        if (!row || typeof row.partType !== 'string' || !row.partType.trim()) return prefix + '请填写装配件类型。';
        if (types.has(row.partType.trim())) return prefix + '装配件类型重复。';
        types.add(row.partType.trim());
        if (typeof row.name !== 'string') return prefix + '装配件名称无效。';
        if (!/^#[\da-f]{6}$/i.test(row.fillColor)) return prefix + '请选择装配件颜色。';
        if (!Number.isSafeInteger(row.outputQuantity ?? 1) || (row.outputQuantity ?? 1) < 1) return prefix + '组成的装配件个数必须为正整数。';
        if (!isValidTimeDistribution(row.assemblyTime)) return prefix + '装配时长参数无效。';
        if (!isValidTimeDistribution(row.setupTime)) return prefix + '装配准备时长参数无效。';
        if (!Array.isArray(row.components) || !row.components.length) return prefix + '请添加组成工件。';
        const parts = new Set();
        for (const part of row.components) {
            if (!part || typeof part.partType !== 'string' || !part.partType.trim()) return prefix + '请填写组成工件类型。';
            if (part.partType.trim() === row.partType.trim()) return prefix + '组成工件类型不能与装配件类型相同。';
            if (part.name != null && typeof part.name !== 'string') return prefix + '组成工件名称无效。';
            if (parts.has(part.partType.trim())) return prefix + '组成工件类型重复，请合并数量。';
            parts.add(part.partType.trim());
            if (!Number.isSafeInteger(part.quantity) || part.quantity < 1) return prefix + '组成工件数量必须为正整数。';
        }
    }
    return '';
}

export function copyAssemblyRows(rows) {
    return rows.map(row => ({partType: row.partType.trim(), name: row.name, partIcon: row.partIcon, partSize: row.partSize, fillColor: row.fillColor, outputQuantity: row.outputQuantity ?? 1,
        assemblyTime: {distribution: row.assemblyTime.distribution, parameters: [...row.assemblyTime.parameters]},
        setupTime: {distribution: row.setupTime.distribution, parameters: [...row.setupTime.parameters]},
        components: row.components.map(part => ({partType: part.partType.trim(), name: part.name ?? '', quantity: part.quantity}))}));
}
