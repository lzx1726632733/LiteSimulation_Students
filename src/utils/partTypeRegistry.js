import {createInputRule} from './inputRules.js';
import {getComponentLabel} from './componentLabel.js';

// Keep references for optional synchronization when a source changes type.
export function partRegistry(items = []) {
    const registry = new Map();
    for (const item of items) {
        function collect(row, source, field) {
            const type = row?.partType?.trim();
            if (!type) return;
            if (!registry.has(type)) registry.set(type, {partType: type, sources: [], references: [], names: new Set()});
            const entry = registry.get(type);
            const label = getComponentLabel(item);
            (source ? entry.sources : entry.references).push({item, row, label, field});
            const name = row.name?.trim();
            if (name) entry.names.add(name);
            if (source) {
                entry.name ||= name;
                entry.fillColor ||= row.fillColor;
                entry.partIcon ||= row.partIcon;
                entry.partSize ??= row.partSize;
            }
        }
        if (item.type === 'systemInput') {
            for (const row of item.inputRuleRows ?? [createInputRule()]) collect(row, true, '输入规则');
        }
        if (item.type === 'assemblyWorkstation') {
            for (const row of item.assemblyRows ?? []) {
                collect(row, true, '装配件');
                for (const part of row.components ?? []) collect(part, false, '组成工件');
            }
        }
        if (item.type === 'disassemblyWorkstation') {
            for (const row of item.disassemblyRows ?? []) {
                collect(row, false, '拆卸输入');
                for (const part of row.outputs ?? []) collect(part, true, '拆出工件');
            }
        }
        for (const row of item.processFlows ?? []) collect(row, false, '工序流转');
        for (const row of item.bufferAllocations ?? []) collect(row, false, '缓冲区');
    }
    for (const entry of registry.values()) {
        entry.sourceLabel = [...new Set(entry.sources.map(s => s.label))].join('、');
        entry.warning = [!entry.sources.length && '缺少生产来源', entry.names.size > 1 && '名称冲突'].filter(Boolean).join(' · ');
    }
    return registry;
}

export function partOptions(items) {
    return [...partRegistry(items).values()].filter(entry => entry.sources.length);
}

// Only the two sides of the selected recipe must be disjoint.
export function recipeOptions(options, row) {
    const listed = new Set((row?.components ?? row?.outputs ?? []).map(part => part.partType.trim()));
    const type = row?.partType.trim();
    const main = options.filter(option => !listed.has(option.partType));
    const parts = options.filter(option => option.partType !== type);
    const names = entries => [...new Set(entries.map(entry => entry.name).filter(Boolean))];
    return {main, parts, mainNames: names(main), partNames: names(parts)};
}

export function checkPartChanges(items, target, proposed, confirm = message => window.confirm(message)) {
    const fields = ['inputRuleRows', 'assemblyRows', 'disassemblyRows'];
    if (fields.every(key => target[key] === proposed?.[key])) return true;
    const before = partRegistry(items);
    const after = partRegistry(items.map(item => item === target ? proposed : item).filter(Boolean));
    const lost = [...after.values()].filter(entry => !entry.sources.length && before.get(entry.partType)?.sources.length);
    if (!lost.length) return true;
    const added = [...after.values()].filter(entry => entry.sources.length && !before.has(entry.partType));
    const affected = lost.map(entry => entry.partType + '（' + [...new Set(entry.references.map(r => r.label))].join('、') + '）').join('、');
    if (lost.length === 1 && added.length === 1) {
        const next = added[0];
        if (confirm(affected + ' 将失去生产来源。是否将以上引用同步改为 ' + next.partType + '？')) {
            for (const {row} of lost[0].references) {
                row.partType = next.partType;
                if ('name' in row) row.name = next.name ?? '';
            }
            return true;
        }
    }
    return confirm(affected + ' 将失去生产来源。是否继续并保留原引用？');
}

export function changePartType(part, type, options, producer = false) {
    const lookup = key => options.find(entry => entry.partType === key.trim());
    const previous = lookup(part.partType);
    const match = lookup(type);
    part.partType = type;
    if (match) part.name = match.name ?? '';
    else if (part.name === previous?.name) part.name = '';
    if (producer) {
        if (match?.fillColor) part.fillColor = match.fillColor;
        if (match?.partIcon) part.partIcon = match.partIcon;
        if (match?.partSize) part.partSize = match.partSize;
    }
}
