import {createInputRule} from './inputRules.js';

// 拆卸的输入可以是输入控件生成的工件，也可以是前序装配站的产物。
export function getDisassemblyParts(components) {
    const parts = components.flatMap(item => {
        if (item.type === 'systemInput') return item.inputRuleRows ?? [createInputRule()];
        if (item.type === 'assemblyWorkstation') return item.assemblyRows ?? [];
        if (item.type === 'disassemblyWorkstation') return (item.disassemblyRows ?? []).flatMap(row => row.outputs);
        return [];
    });
    const result = new Map();
    for (const part of parts) {
        const type = part?.partType?.trim();
        if (type && (!result.has(type) || (!result.get(type).name && part.name))) result.set(type, {...part, partType: type});
    }
    return [...result.values()];
}
