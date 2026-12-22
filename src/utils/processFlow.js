import {getAgvNetwork} from './agvNetwork.js';
import {PRODUCTION_COMPONENT_TYPES} from './componentAppearance.js';
import {componentGroups} from './componentGroups.js';
import {getComponentLabel} from './componentLabel.js';
import {getConnectionGeometry} from './connectionLine.js';
import {partOptions} from './partTypeRegistry.js';

export const FLOW_RULES = [
    {id: 'roundRobin', label: '按顺序轮询'},
    {id: 'random', label: '随机'},
    {id: 'shortestQueue', label: '优先空闲（队列最短）'},
    {id: 'preferAgv', label: '优先AGV路径'},
    {id: 'preferConveyor', label: '优先传送带'},
    {id: 'nearest', label: '就近原则'},
    {id: 'farthest', label: '就远原则'},
    {id: 'custom', label: '自定义规则'},
];

// 设备、加工站和缓冲区流出的工件类型与流入时相同。
const PASS_THROUGH_TYPES = new Set(['workstation', 'parallelWorkstation', 'buffer']);

// 每个来源只记录紧后控件。同一个目标有多种运输方式时仍只计一次。
export function buildFlowNetwork(items) {
    const controls = items.filter(item => PRODUCTION_COMPONENT_TYPES.has(item.type));
    const routes = new Map(controls.map(item => [item.id, new Map()]));
    function connect(from, to, method) {
        if (from === to || !routes.has(from) || !routes.has(to)) return;
        const targets = routes.get(from);
        if (!targets.has(to)) targets.set(to, new Set());
        targets.get(to).add(method);
    }
    for (const line of items) {
        if (line.type === 'connectionLine' && getConnectionGeometry(line, items)?.enabled) {
            connect(line.fromId, line.toId, '传送带');
        }
    }

    const {endpoints, outgoing} = getAgvNetwork(items);
    // AGV 可以经过多个站点。遇到生产控件后结束这一段运输，不能穿过料点继续找下一道工序。
    const ports = new Map(endpoints.filter(point => routes.has(point.component?.id)).map(point => [point.id, point]));
    for (const start of ports.values()) {
        if (start.portKey !== 'agvUnloadPoint' && start.portKey !== 'agv') continue;
        const visited = new Set([start.id]);
        for (const id of visited) {
            for (const {toId} of outgoing.get(id)) {
                if (visited.has(toId)) continue;
                const target = ports.get(toId);
                if (!target) visited.add(toId);
                else if (target.portKey === 'agvLoadPoint' || target.portKey === 'agv') {
                    connect(start.component.id, target.component.id, 'AGV');
                }
            }
        }
    }

    const scopes = new Map(componentGroups(controls));
    for (const item of controls) {
        scopes.set(item.id, {id: item.id, name: getComponentLabel(item), members: [item]});
    }
    const branches = new Set(controls.filter(item => routes.get(item.id).size > 1).map(item => item.id));
    const passThrough = new Set(controls.filter(item => PASS_THROUGH_TYPES.has(item.type)).map(item => item.id));
    return {routes, scopes, branches, passThrough};
}

// 以每个具体来源为准，不能将同组其他成员的线路当成自己的线路。
export function flowCandidates(network, sourceId, targetIds) {
    const reachable = network.routes.get(sourceId);
    const candidates = new Map();
    if (!reachable) return [];
    for (const id of targetIds) {
        for (const item of network.scopes.get(id)?.members ?? []) {
            const methods = reachable.get(item.id);
            if (methods) candidates.set(item.id, {item, methods: [...methods]});
        }
    }
    return [...candidates.values()];
}

// 相对比例为 0 的输入规则保留在工件登记表中，但不会实际生成工件。
export function flowProducers(part) {
    return (part?.sources ?? []).filter(({item, row}) => item.type !== 'systemInput' || row?.relativeWeight !== 0);
}

export function flowSources(network, part) {
    if (!part) return [];
    // 从实际产出点沿有向线路传播。单出口也能传递工件，装配和拆卸后的类型由各自的表决定。
    const canOutput = new Set(flowProducers(part).map(entry => entry.item.id));
    for (const id of canOutput) {
        for (const next of network.routes.get(id)?.keys() ?? []) {
            if (network.passThrough.has(next)) canOutput.add(next);
        }
    }

    const sources = [];
    for (const scope of network.scopes.values()) {
        const members = scope.members.filter(item => canOutput.has(item.id) && network.branches.has(item.id));
        if (members.length) sources.push({...scope, members});
    }
    return sources;
}

export function flowTargets(network, source) {
    if (!source) return [];
    const targets = [];
    for (const scope of network.scopes.values()) {
        if (scope.id === source.id) continue;
        const members = new Set();
        const methods = new Set();
        for (const from of source.members) {
            for (const candidate of flowCandidates(network, from.id, [scope.id])) {
                members.add(candidate.item.id);
                candidate.methods.forEach(method => methods.add(method));
            }
        }
        if (members.size) targets.push({...scope, reachable: members, methods: [...methods]});
    }
    return targets;
}

// 原有的目标范围相当于“只能前往”。约束只过滤当前来源的紧后控件。
export function flowDestinations(network, sourceId, rows = []) {
    const reachable = network.routes.get(sourceId);
    const allowed = [];
    const excluded = [];
    if (!reachable) return {allowed, excluded};
    const only = [];
    const forbidden = new Set();
    for (const row of network.branches.has(sourceId) ? rows : []) {
        if (!row.targetIds.length || !network.scopes.get(row.sourceId)?.members.some(item => item.id === sourceId)) continue;
        const matches = new Set(flowCandidates(network, sourceId, row.targetIds).map(entry => entry.item.id));
        if (row.mode === 'deny') {
            for (const id of matches) forbidden.add(id);
        } else {
            only.push(matches);
        }
    }
    for (const [id, methods] of reachable) {
        const reason = forbidden.has(id) ? '禁止前往' : only.some(ids => !ids.has(id)) ? '不在指定范围内' : '';
        const target = {id, name: network.scopes.get(id).name, methods: [...methods], reason};
        if (reason) excluded.push(target);
        else allowed.push(target);
    }
    return {allowed, excluded};
}

export function flowError(flows, items) {
    const network = buildFlowNetwork(items);
    const parts = partOptions(items);
    for (const flow of flows) {
        if (!FLOW_RULES.some(rule => rule.id === flow.rule)) return '请选择分配规则。';
        if (!flow.rows.length) continue;
        const part = parts.find(entry => entry.partType === flow.partType);
        if (!part) return '工件类型「' + flow.partType + '」已失效，请删除对应流转或恢复生产来源。';
        const sources = flowSources(network, part);
        const used = {only: new Set(), deny: new Set()};
        for (const [index, row] of flow.rows.entries()) {
            const prefix = flow.partType + ' 第 ' + (index + 1) + ' 行';
            const mode = row.mode ?? 'only';
            if (mode !== 'only' && mode !== 'deny') return prefix + '请选择约束方式。';
            const source = sources.find(entry => entry.id === row.sourceId);
            if (!source) {
                const scope = network.scopes.get(row.sourceId);
                if (!scope) return prefix + '的来源已失效，请重新选择。';
                if (!scope.members.some(item => network.branches.has(item.id))) {
                    return prefix + '的来源紧后控件不足两个，请删除约束或重新选择来源。';
                }
                return prefix + '的来源无法流出该类型工件，请检查与生产来源之间的线路方向和工件配置。';
            }
            if (!row.targetIds.length) return prefix + '请选择目标。';
            const targets = flowTargets(network, source);
            if (row.targetIds.some(id => !targets.some(target => target.id === id))) {
                return prefix + '的目标已失效或不是该来源的紧后控件，请重新选择。';
            }
            for (const item of source.members) {
                if (used[mode].has(item.id)) return prefix + '的来源与其他同类约束重复，请合并目标。';
                used[mode].add(item.id);
            }
        }
    }
    return '';
}

// 解散组群时，按工件类型展开有效来源，并为每个来源单独保留紧后目标。
export function expandFlowGroup(items, groupId) {
    const sheet = items.find(item => item.type === 'processSheet');
    if (!sheet?.processFlows?.some(flow => flow.rows.some(row =>
        row.sourceId === groupId || row.targetIds.includes(groupId)))) return;
    const network = buildFlowNetwork(items);
    const parts = partOptions(items);
    sheet.processFlows = sheet.processFlows.map(flow => {
        const sources = flowSources(network, parts.find(part => part.partType === flow.partType));
        const rows = flow.rows.flatMap(row => {
            if (row.sourceId !== groupId && !row.targetIds.includes(groupId)) return [row];
            const source = sources.find(entry => entry.id === row.sourceId);
            if (!source) return [row];
            const from = row.sourceId === groupId ? source.members.map(item => item.id) : [row.sourceId];
            return from.map(sourceId => {
                const scope = sources.find(entry => entry.id === sourceId);
                const targets = flowTargets(network, scope);
                const targetIds = row.targetIds.flatMap(id => {
                    if (id === groupId) return network.scopes.get(id).members.map(item => item.id);
                    return [id];
                }).filter(id => targets.some(target => target.id === id));
                return {...row, sourceId, targetIds: [...new Set(targetIds)]};
            }).filter(entry => entry.mode !== 'deny' || entry.targetIds.length);
        });
        return {...flow, rows};
    });
}
