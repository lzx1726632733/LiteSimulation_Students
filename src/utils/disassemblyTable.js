import {isValidTimeDistribution} from './workstationProperties.js';

export function createDisassemblyRow() {
    return {partType: '', name: '', fillColor: '#3b82f6', inputQuantity: 1,
        disassemblyTime: {distribution: 'constant', parameters: [60]},
        setupTime: {distribution: 'constant', parameters: [0]}, outputs: []};
}

export function getDisassemblyTableError(rows) {
    if (!Array.isArray(rows)) return '拆卸表必须为表格数据。';
    const types = new Set();
    for (const [index, row] of rows.entries()) {
        const prefix = `第 ${index + 1} 行：`;
        if (!row || typeof row.partType !== 'string' || !row.partType.trim()) return prefix + '请填写输入工件类型。';
        if (types.has(row.partType.trim())) return prefix + '输入工件类型重复。';
        types.add(row.partType.trim());
        if (typeof row.name !== 'string') return prefix + '输入工件名称无效。';
        if (!/^#[\da-f]{6}$/i.test(row.fillColor)) return prefix + '请选择输入工件颜色。';
        if (!Number.isSafeInteger(row.inputQuantity ?? 1) || (row.inputQuantity ?? 1) < 1) return prefix + '输入工件数量必须为正整数。';
        if (!isValidTimeDistribution(row.disassemblyTime)) return prefix + '拆卸时长参数无效。';
        if (!isValidTimeDistribution(row.setupTime)) return prefix + '拆卸准备时长参数无效。';
        if (!Array.isArray(row.outputs) || !row.outputs.length) return prefix + '请添加拆出工件。';
        const parts = new Set();
        for (const part of row.outputs) {
            if (!part || typeof part.partType !== 'string' || !part.partType.trim()) return prefix + '请填写拆出工件类型。';
            if (part.partType.trim() === row.partType.trim()) return prefix + '拆出工件类型不能与输入工件类型相同。';
            if (part.name != null && typeof part.name !== 'string') return prefix + '拆出工件名称无效。';
            if (parts.has(part.partType.trim())) return prefix + '拆出工件类型重复，请合并数量。';
            parts.add(part.partType.trim());
            if (!Number.isSafeInteger(part.quantity) || part.quantity < 1) return prefix + '拆出工件数量必须为正整数。';
        }
    }
    return '';
}

export function copyDisassemblyRows(rows) {
    return rows.map(row => ({partType: row.partType.trim(), name: row.name, fillColor: row.fillColor, inputQuantity: row.inputQuantity ?? 1,
        disassemblyTime: {distribution: row.disassemblyTime.distribution, parameters: [...row.disassemblyTime.parameters]},
        setupTime: {distribution: row.setupTime.distribution, parameters: [...row.setupTime.parameters]},
        outputs: row.outputs.map(part => ({partType: part.partType.trim(), name: part.name ?? '', quantity: part.quantity, fillColor: part.fillColor, partIcon: part.partIcon, partSize: part.partSize}))}));
}
