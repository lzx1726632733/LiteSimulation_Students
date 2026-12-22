<template>
    <div class="flow-editor">
        <div class="flow-toolbar">
            <label>工件类型
                <select :value="partType" :title="producerTitle" :disabled="!types.length" @change="selectedType = $event.target.value">
                    <option value="" disabled>请选择工件类型</option>
                    <option v-for="type in types" :key="type" :value="type">{{ partLabel(type) }}</option>
                </select>
            </label>
            <label>分配规则
                <select :value="part ? flow.rule : ''" :disabled="!sources.length" @change="update({rule: $event.target.value})">
                    <option value="" disabled>请选择分配规则</option>
                    <option v-for="rule in FLOW_RULES" :key="rule.id" :value="rule.id">{{ rule.label }}</option>
                </select>
            </label>
            <button class="add" type="button" :disabled="!nextSource" @click="add">＋ 添加约束</button>
        </div>
        <label v-if="flow.rule === 'custom' && part" class="custom-rule">规则内容
            <textarea :value="flow.customRule ?? ''" rows="2" placeholder="填写自定义规则（仅保存说明）"
                      @input="update({customRule: $event.target.value})"></textarea>
        </label>
        <p v-if="!part && partType" class="notice">
            该工件已无生产来源，请恢复来源或
            <button type="button" @click="update({rows: []})">清除该工件配置</button>
        </p>
        <p v-else-if="!types.length" class="notice">请先在输入、装配站或拆卸站配置工件类型。</p>
        <p v-else-if="part && !sources.length && !rows.length" class="notice">该工件没有具备多个紧后控件的来源，无需添加约束。</p>
        <p v-else-if="!rows.length" class="notice">暂无约束，默认允许前往所有紧后控件。</p>
        <table v-if="flow.rows.length" aria-label="去向约束">
            <colgroup><col style="width:28%"/><col style="width:18%"/><col/><col style="width:76px"/></colgroup>
            <thead><tr><th>来源控件或组群</th><th>约束方式</th><th>目标控件或组群</th><th>操作</th></tr></thead>
            <tbody>
                <tr v-for="(row, index) in rows" :key="index">
                    <td>
                        <select :value="row.sourceId" :aria-label="'第 ' + (index + 1) + ' 行来源'"
                                @change="changeSource(index, $event.target.value)">
                            <option v-if="!row.source" :value="row.sourceId" disabled>来源不可用</option>
                            <option v-for="option in sources" :key="option.id" :value="option.id"
                                    :disabled="!availableModes(option, index).length">{{ scopeLabel(option) }}</option>
                        </select>
                    </td>
                    <td>
                        <select :value="row.mode" :disabled="!row.source" :class="{deny: row.mode === 'deny'}"
                                :aria-label="'第 ' + (index + 1) + ' 行约束方式'"
                                @change="patch(index, {mode: $event.target.value})">
                            <option v-for="choice in modes" :key="choice.id" :value="choice.id"
                                    :disabled="!availableModes(row.source, index).includes(choice.id)">{{ choice.name }}</option>
                        </select>
                    </td>
                    <td>
                        <button type="button" class="target-picker" :disabled="!row.source" :class="{invalid: row.invalid}"
                                :title="row.names" :aria-label="'第 ' + (index + 1) + ' 行目标控件或组群'"
                                :aria-expanded="expanded === index" @click="openTargets(index, $event.currentTarget)">
                            <span>{{ row.names || '选择目标' }}</span>
                        </button>
                        <FlowTargetMenu v-if="expanded === index" :anchor="anchor" :row="row"
                                        @toggle="(option, checked) => toggle(index, option, checked)"
                                        @set="patch(index, {targetIds: $event})" @close="closeTargets"/>
                    </td>
                    <td><button type="button" class="remove" @click="remove(index)">删除</button></td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
import {computed, ref, shallowRef, watch} from 'vue';
import FlowTargetMenu from './FlowTargetMenu.vue';
import {partOptions} from '../utils/partTypeRegistry.js';
import {buildFlowNetwork, FLOW_RULES, flowProducers, flowSources, flowTargets} from '../utils/processFlow.js';

const props = defineProps({item: {type: Object, required: true}, components: {type: Array, required: true}});
const emit = defineEmits(['change']);
const saved = props.item.processFlows ?? [];
const selectedType = ref((saved.find(entry => entry.rows.length) ?? saved[0])?.partType ?? '');
const expanded = ref(-1);
const anchor = shallowRef(null);

function openTargets(index, button) {
    if (expanded.value === index) return closeTargets();
    anchor.value = button;
    expanded.value = index;
}

function closeTargets() {
    expanded.value = -1;
    anchor.value = null;
}

const modes = [{id: 'only', name: '只能前往'}, {id: 'deny', name: '禁止前往'}];
const flows = computed(() => props.item.processFlows ?? []);
const model = computed(() => props.components.filter(item => item.id !== props.item.id));
const parts = computed(() => partOptions(model.value));
const types = computed(() => [...new Set([...parts.value, ...flows.value].map(entry => entry.partType))]);
const partType = computed(() => types.value.includes(selectedType.value) ? selectedType.value : '');
const part = computed(() => parts.value.find(entry => entry.partType === partType.value));
const producers = computed(() => flowProducers(part.value));
const producerTitle = computed(() => {
    if (!part.value) return '';
    const names = [...new Set(producers.value.map(entry => entry.label))];
    return names.length ? '由' + names.join('、') + '产生' : '该工件没有启用的生产来源';
});
const flow = computed(() => flows.value.find(entry => entry.partType === partType.value) ??
    {partType: partType.value, rule: FLOW_RULES[0].id, rows: []});
const network = computed(() => buildFlowNetwork(model.value));
const sources = computed(() => part.value ? flowSources(network.value, part.value) : []);
const rows = computed(() => flow.value.rows.map(row => {
    const source = sources.value.find(entry => entry.id === row.sourceId);
    const options = flowTargets(network.value, source).map(option => ({...option, label: scopeLabel(option)}));
    const selected = row.targetIds.map(id => options.find(option => option.id === id));
    return {
        ...row, mode: row.mode ?? 'only', source, options, invalid: selected.includes(undefined),
        names: selected.map(option => option?.label ?? '目标不可用').join('、'),
    };
}));

function scopeLabel(scope) {
    return scope.id === scope.members[0]?.groupId && !scope.name.startsWith('组群') ? '组群 · ' + scope.name : scope.name;
}

function partLabel(type) {
    const entry = parts.value.find(option => option.partType === type);
    if (!entry) return type + '（无来源）';
    const label = entry.name ? type + ' · ' + entry.name : type;
    const count = flows.value.find(flow => flow.partType === type)?.rows.length;
    return count ? label + '（' + count + ' 条约束）' : label;
}

function availableModes(option, index) {
    if (!option) return [];
    const used = rows.value.filter((row, i) => i !== index && row.source?.members.some(item => option.members.includes(item)));
    return modes.map(mode => mode.id).filter(mode => !used.some(row => row.mode === mode));
}

const nextSource = computed(() => {
    if (!part.value) return undefined;
    const available = sources.value.filter(option => availableModes(option).length);
    const unused = available.filter(option => availableModes(option).length === modes.length);
    const previous = rows.value.at(-1);
    return unused.find(option => previous?.targetIds.includes(option.id)) ??
        unused.find(option => producers.value.some(entry => entry.item.id === option.id)) ?? unused[0] ?? available[0];
});

function update(changes) {
    const next = {...flow.value, ...changes};
    const processFlows = flows.value.filter(entry => entry.partType !== partType.value);
    if (next.rows.length || (part.value && next.rule !== FLOW_RULES[0].id)) processFlows.push(next);
    emit('change', {processFlows});
}

function patch(index, changes) {
    update({rows: flow.value.rows.map((row, i) => i === index ? {...row, ...changes} : row)});
}

function add() {
    if (!nextSource.value) return;
    closeTargets();
    const source = nextSource.value;
    update({rows: [...flow.value.rows, {sourceId: source.id, mode: availableModes(source)[0], targetIds: []}]});
}

function remove(index) {
    closeTargets();
    update({rows: flow.value.rows.filter((_, i) => i !== index)});
}

function changeSource(index, sourceId) {
    closeTargets();
    const option = sources.value.find(entry => entry.id === sourceId);
    const available = availableModes(option, index);
    const mode = rows.value[index].mode;
    patch(index, {sourceId, mode: available.includes(mode) ? mode : available[0], targetIds: []});
}

function toggle(index, option, checked) {
    const row = rows.value[index];
    // 切换到组群时去掉已勾选成员，反过来选择成员则缩小到单独的控件。
    const targetIds = row.targetIds.filter(id => {
        const other = network.value.scopes.get(id);
        return id !== option.id && !other?.members.some(member => option.members.includes(member));
    });
    if (checked) targetIds.push(option.id);
    patch(index, {targetIds});
}

watch(partType, closeTargets);
</script>

<style scoped>
.flow-editor { min-width: 0; font-size: 13px; color: #233044; }
.flow-toolbar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)) auto; gap: 20px; margin-bottom: 16px; }
.flow-toolbar label, .custom-rule { display: grid; grid-template-columns: 4em minmax(0, 1fr); gap: 10px; align-items: center; }
.flow-editor button, select, textarea {
    box-sizing: border-box;
    min-width: 0;
    padding: 5px 10px;
    font: inherit;
    color: inherit;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    background: white;
}
.flow-editor button, select { height: 32px; cursor: pointer; }
select, .target-picker { width: 100%; text-overflow: ellipsis; }
select:disabled { background: #f3f4f6; color: #64748b; cursor: default; }
.flow-toolbar .add { background: #1764ca; border-color: #1764ca; color: white; padding: 0 16px; }
.flow-toolbar .add:enabled:hover { background: #124fa0; }
.custom-rule { align-items: start; margin-bottom: 16px; }
.custom-rule textarea { resize: vertical; }
table { width: 100%; border-spacing: 0; border: 1px solid #dce3ec; border-radius: 5px; table-layout: fixed; }
th, td { padding: 8px; text-align: left; }
th { background: #f1f5f9; font-weight: 500; }
td { border-top: 1px solid #e2e8f0; }
th:last-child, td:last-child { text-align: center; }
.target-picker { display: flex; align-items: center; gap: 8px; text-align: left; }
.target-picker span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.target-picker::after { content: ''; flex: none; margin: 0 1px 3px auto; width: 5px; height: 5px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.flow-editor .target-picker[aria-expanded=true] { border-color: #4285de; outline: 1px solid #4285de; }
.flow-editor .remove { min-width: 0; padding-inline: 8px; border: none; color: #b42318; }
.flow-editor .remove:hover { background: #fff1f0; }
.deny, .flow-editor .invalid { color: #b45309; }
.notice { padding: 20px; color: #64748b; text-align: center; }
</style>
