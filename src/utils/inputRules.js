export const PART_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7'];
export const INPUT_PROPERTY_DEFAULTS = {
    inputRuleMode: 'default', generationInterval: 60, firstGenerationTime: 0,
    maxOutputCount: 100, inputCloseTime: 0, inputCloseEnabled: false,
};
export function isValidInputProperty(field, value) {
    if (field === 'inputRuleMode') return value === 'default';
    if (field === 'inputCloseEnabled') return typeof value === 'boolean';
    if (field === 'maxOutputCount') return Number.isSafeInteger(value) && value >= 0;
    if (field === 'generationInterval') return Number.isFinite(value) && value > 0 && Number.isSafeInteger(Math.round(value * 1000));
    return ['firstGenerationTime', 'inputCloseTime'].includes(field) && Number.isFinite(value) && value >= 0;
}
export function createInputRule(index = 0) {
    return {partType: `Part${index + 1}`, name: '', fillColor: PART_COLORS[index % PART_COLORS.length], relativeWeight: 100};
}
export function createNextInputRule(rows) {
    const occupied = new Set(rows.map(row => row.partType.trim()));
    let index = 0;
    while (occupied.has(`Part${index + 1}`)) index++;
    return createInputRule(index);
}
// 每次生成时按 relativeWeight / 总权重独立随机选择类别，0 权重不参与。
export function getInputRuleProbabilities(rows) {
    if (!rows.length || getInputRuleValidationMessage(rows)) return rows.map(() => 0);
    // 先缩放，避免大权重相加溢出。
    const maxWeight = rows.reduce((max, row) => Math.max(max, row.relativeWeight), 0);
    const weights = rows.map(row => row.relativeWeight / maxWeight);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map(weight => weight / total);
}
// 只保存配置字段，概率根据当前权重实时计算。
export function copyInputRule(row, index = 0) {
    const defaults = createInputRule(index);
    const copy = Object.fromEntries(Object.entries(defaults).map(([field, fallback]) => [field, row[field] ?? fallback]));
    if (row.partIcon) copy.partIcon = row.partIcon;
    if (row.partSize) copy.partSize = row.partSize;
    return copy;
}
export function getInputRuleValidationMessage(rows) {
    if (!Array.isArray(rows)) return '输入规则必须为表格数据。';
    const categoryRows = new Map();
    for (const [index, row] of rows.entries()) {
        if (!row || typeof row.partType !== 'string' || !row.partType.trim()) return `请填写第 ${index + 1} 行的类别。`;
        const category = row.partType.trim();
        if (categoryRows.has(category)) return `第 ${index + 1} 行与第 ${categoryRows.get(category)} 行的类别“${category}”重复，类别名称不能相同。`;
        categoryRows.set(category, index + 1);
        if (!Number.isFinite(row.relativeWeight) || row.relativeWeight < 0) return `第 ${index + 1} 行的相对比例为概率权重，必须为大于或等于 0 的有限数值。`;
        if (!/^#[\da-f]{6}$/i.test(row.fillColor)) return `请选择第 ${index + 1} 行的颜色。`;
    }
    return rows.length && !rows.some(row => row.relativeWeight > 0) ? '至少一行的相对比例必须大于 0。' : '';
}
