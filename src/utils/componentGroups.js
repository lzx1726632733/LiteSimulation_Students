import {PRODUCTION_COMPONENT_TYPES} from './componentAppearance.js';

export function componentGroups(items) {
    const groups = new Map();
    for (const item of items) {
        if (!item.groupId || !PRODUCTION_COMPONENT_TYPES.has(item.type)) continue;
        if (!groups.has(item.groupId)) {
            groups.set(item.groupId, {id: item.groupId, name: item.groupName, members: []});
        }
        groups.get(item.groupId).members.push(item);
    }
    return groups;
}

export function detachGroup(items) {
    for (const item of items) {
        delete item.groupId;
        delete item.groupName;
    }
}

// 组名可以复用，流转引用只使用稳定 ID。
export function makeGroup(members, items, id) {
    const names = new Set(items.map(item => item.groupName));
    let index = 1;
    while (names.has('组群' + index)) index++;
    const name = '组群' + index;
    for (const item of members) {
        item.groupId = id;
        item.groupName = name;
    }
    return name;
}

export function groupAction(items, selectedIds) {
    const selected = new Set(selectedIds);
    const members = items.filter(item => selected.has(item.id) && PRODUCTION_COMPONENT_TYPES.has(item.type));
    if (members.length < 2) return null;
    const id = members[0].groupId;
    if (id && members.length === selected.size && members.every(item => item.groupId === id) &&
        items.every(item => item.groupId !== id || selected.has(item.id))) {
        return {kind: 'split', label: '解散组群', members};
    }
    if (members.some(item => item.groupId)) return null;
    const label = members.length === selected.size ? '合并为组' : '合并为组（仅 ' + members.length + ' 个生产控件）';
    return {kind: 'merge', label, members};
}
