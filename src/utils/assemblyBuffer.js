import {createInputRule} from './inputRules.js';

export function getAssemblyPartTypes(components) {
    return [...new Set(components.filter(item => item.type === 'systemInput')
        .flatMap(item => item.inputRuleRows ?? [createInputRule()])
        .map(row => row.partType?.trim()).filter(Boolean))];
}

export function getAssemblyBufferError(capacity, rows) {
    if (!Number.isSafeInteger(capacity) || capacity < 0) return '缓冲区容量必须为非负整数。';
    if (!Array.isArray(rows)) return '请填写工件类别及分配容量。';
    const categories = new Set();
    for (const [index, row] of rows.entries()) {
        if (!row || typeof row.partType !== 'string' || !row.partType.trim()) return `请填写第 ${index + 1} 行的工件类别。`;
        const category = row.partType.trim();
        if (categories.has(category)) return `工件类别“${category}”重复，请合并为一行。`;
        categories.add(category);
    }
    if (rows.some(row => !Number.isSafeInteger(row.capacity) || row.capacity < 0)) return '各工件类别的缓冲区容量必须为非负整数。';
    const total = rows.reduce((sum, row) => sum + row.capacity, 0);
    if (total !== capacity) return `已分配 ${total}，${total > capacity ? '超出' : '还需分配'} ${Math.abs(capacity - total)}；各类别容量总和必须等于 ${capacity}。`;
    return '';
}
