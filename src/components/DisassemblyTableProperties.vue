<template>
    <div class="assembly-entry">
        <span>拆卸表</span><button type="button" @click="open">拆卸表配置</button>
        <div class="assembly-summary" tabindex="0" role="region" aria-label="已保存的拆卸表">
            <table class="summary-table">
                <colgroup><col class="summary-type"/><col class="summary-name"/><col class="summary-time"/><col class="summary-time"/><col class="summary-color"/><col class="summary-count"/><col class="summary-parts"/></colgroup>
                <thead><tr><th scope="col">输入工件类型</th><th scope="col">输入工件名称</th><th scope="col">拆卸时长</th><th scope="col">准备时长</th><th scope="col">显示颜色</th><th scope="col">输入数量</th><th scope="col">拆出工件清单</th></tr></thead>
                <tbody>
                    <tr v-for="(row, index) in item.disassemblyRows ?? []" :key="index">
                        <td :title="row.partType">{{ row.partType }}</td>
                        <td :title="row.name">{{ row.name || '—' }}</td>
                        <td :title="timeDescription(row.disassemblyTime)">{{ timeDescription(row.disassemblyTime) }}</td>
                        <td :title="timeDescription(row.setupTime)">{{ timeDescription(row.setupTime) }}</td>
                        <td><span class="summary-swatch" :style="{backgroundColor: row.fillColor}" :title="row.fillColor" role="img" :aria-label="'显示颜色 ' + row.fillColor"></span></td>
                        <td class="summary-number">{{ row.inputQuantity ?? 1 }}</td>
                        <td :title="partsDescription(row)">{{ partsDescription(row) }}</td>
                    </tr>
                    <tr v-if="!item.disassemblyRows?.length"><td colspan="7" class="summary-empty">暂无拆卸配置</td></tr>
                </tbody>
            </table>
        </div>
        <Dialog v-if="editing" dialog-type="disassembly-table" :title="getComponentLabel(item) + ' · 拆卸表配置'"
                :icon="item.icon" :default-width="940" :default-height="540" @close="editing = false">
            <div class="toolbar">
                <label class="recipe-picker">输入工件 <select v-model="selected" :disabled="!rows.length" @change="selectedPart = null">
                    <option v-for="(row, index) in rows" :key="rowKeys[index]" :value="index">{{ row.partType || '未命名输入工件' }}{{ row.name ? ' · ' + row.name : '' }}</option>
                </select></label>
                <button type="button" @click="addRow">新增拆卸规则</button>
                <button type="button" :disabled="selected === null" @click="removeRow">删除拆卸规则</button>
            </div>
            <div v-if="current" :key="'recipe-' + rowKeys[selected]" class="editor">
                <div class="details-grid">
                    <div class="basic-fields">
                        <label>输入工件类型<PartTypeInput :model-value="current.partType" :options="choices.main" label="输入工件类型" @update:model-value="changePartType(current, $event)"/></label>
                        <label class="color-field">颜色<input v-model="current.fillColor" type="color" aria-label="输入工件颜色"/></label>
                        <label>输入工件名称<PartTypeInput v-model="current.name" :options="choices.mainNames" label="输入工件名称"/></label>
                        <label class="output-field">输入数量<input v-model.number="current.inputQuantity" type="number" min="1" step="1" aria-label="输入工件数量" title="每次拆卸消耗的输入工件数量"/></label>
                    </div>
                    <div class="time-fields">
                        <div class="time-row"><span>拆卸时长：</span><AssemblyTimeField v-model="current.disassemblyTime" label="拆卸时长"/></div>
                        <div class="time-row"><span>准备时长：</span><AssemblyTimeField v-model="current.setupTime" label="准备时长"/></div>
                    </div>
                </div>
                <div class="parts-title">拆出工件清单</div>
                <div class="parts-area">
                    <div class="part-actions">
                        <button type="button" title="增加拆出工件" aria-label="增加拆出工件" @click="addPart">＋</button>
                        <button type="button" title="删除选中工件" aria-label="删除选中工件" :disabled="selectedPart === null" @click="removePart">−</button>
                        <button type="button" title="上移" aria-label="上移拆出工件" :disabled="selectedPart === null || selectedPart === 0" @click="movePart(-1)">⌃</button>
                        <button type="button" title="下移" aria-label="下移拆出工件" :disabled="selectedPart === null || selectedPart === current.outputs.length - 1" @click="movePart(1)">⌄</button>
                    </div>
                    <div class="table-scroll">
                        <table>
                            <thead><tr><th>拆出类型</th><th>拆出数量</th><th>拆出名称</th></tr></thead>
                            <tbody><tr v-for="(part, index) in current.outputs" :key="index" :class="{selected: selectedPart === index}" @click="selectedPart = index" @focusin="selectedPart = index">
                                <td><PartTypeInput :model-value="part.partType" :options="choices.parts" :label="'第' + (index + 1) + '行工件类型'" @update:model-value="changePartType(part, $event)"/></td>
                                <td><input v-model.number="part.quantity" type="number" min="1" step="1" :aria-label="'第' + (index + 1) + '行工件数量'"/></td>
                                <td><PartTypeInput v-model="part.name" :options="choices.partNames" :label="'第' + (index + 1) + '行工件名称'"/></td>
                            </tr></tbody>
                        </table>
                    </div>
                </div>
            </div>
            <div v-else class="empty-state">点击“新增拆卸规则”开始配置</div>
            <p v-if="error" class="error" role="status">{{ error }}</p>
            <template #footer><button type="button" class="save-button" :disabled="!!error" @click="save">确定</button><button type="button" @click="editing = false">取消</button></template>
        </Dialog>
    </div>
</template>
<script setup>
import {computed, ref, watch} from 'vue';
import Dialog from './Dialog.vue';
import AssemblyTimeField from './AssemblyTimeField.vue';
import PartTypeInput from './PartTypeInput.vue';
import {getComponentLabel} from '../utils/componentLabel.js';
import {partOptions, recipeOptions, partRegistry, changePartType as assignType} from '../utils/partTypeRegistry.js';
import {createDisassemblyRow, copyDisassemblyRows, getDisassemblyTableError} from '../utils/disassemblyTable.js';
import {TIME_DISTRIBUTIONS} from '../utils/workstationProperties.js';
const props = defineProps({item: {type: Object, required: true}, components: {type: Array, required: true}});
const emit = defineEmits(['change', 'editing-change']);
const editing = ref(false);
watch(editing, value => emit('editing-change', value), {flush: 'sync'});
const rows = ref([]);
const rowKeys = ref([]);
let nextKey = 0;
const selected = ref(null);
const selectedPart = ref(null);
const current = computed(() => selected.value === null ? null : rows.value[selected.value]);
const model = computed(() => [...props.components.filter(item => item.id !== props.item.id),
    {...props.item, disassemblyRows: rows.value}]);
const inputParts = computed(() => partOptions(props.components));
const partTypes = computed(() => partOptions(model.value));
const choices = computed(() => recipeOptions(partTypes.value, current.value));
const error = computed(() => getDisassemblyTableError(rows.value));
function timeDescription(value) {
    if (!value) return '—';
    const definition = TIME_DISTRIBUTIONS.find(option => option.id === value.distribution);
    return `${definition?.label ?? value.distribution}：${value.parameters.join(', ')}`;
}
function partsDescription(row) {
    return row.outputs.map(part => `${part.partType} × ${part.quantity}`).join('；') || '—';
}
function open() {
    rows.value = copyDisassemblyRows(props.item.disassemblyRows ?? []);
    rows.value.forEach((row, rowIndex) => row.outputs.forEach((part, partIndex) => {
        if (props.item.disassemblyRows[rowIndex].outputs[partIndex].name == null) part.name = partName(part.partType);
    }));
    rowKeys.value = rows.value.map(() => nextKey++);
    selected.value = rows.value.length ? 0 : null;
    selectedPart.value = null;
    editing.value = true;
}
function addRow() {
    const row = createDisassemblyRow();
    rows.value.push(row); rowKeys.value.push(nextKey++); selected.value = rows.value.length - 1;
    selectedPart.value = null;
}
function removeRow() {
    if (selected.value === null) return;
    rows.value.splice(selected.value, 1); rowKeys.value.splice(selected.value, 1);
    selected.value = rows.value.length ? Math.min(selected.value, rows.value.length - 1) : null;
    selectedPart.value = null;
}
function addPart() {
    if (!current.value) return;
    const occupied = partRegistry(model.value);
    let index = 1;
    while (occupied.has('Disassembly' + index)) index++;
    current.value.outputs.push({partType: 'Disassembly' + index, name: '', quantity: 1});
    selectedPart.value = current.value.outputs.length - 1;
}
function removePart() {
    if (!current.value || selectedPart.value === null) return;
    current.value.outputs.splice(selectedPart.value, 1);
    selectedPart.value = null;
}
function movePart(direction) {
    if (!current.value || selectedPart.value === null) return;
    const next = selectedPart.value + direction;
    if (next < 0 || next >= current.value.outputs.length) return;
    const [part] = current.value.outputs.splice(selectedPart.value, 1);
    current.value.outputs.splice(next, 0, part);
    selectedPart.value = next;
}
function partName(type) {
    return inputParts.value.find(part => part.partType.trim() === type.trim() && part.name?.trim())?.name ?? '';
}
function changePartType(part, type) {
    const producer = part !== current.value;
    assignType(part, type, producer ? inputParts.value : partTypes.value, producer);
}
function save() {
    if (error.value) return;
    emit('change', {disassemblyRows: copyDisassemblyRows(rows.value)});
    editing.value = false;
}
</script>
<style scoped>
.assembly-entry { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; width: 100%; min-width: 0; font-size: 13px; }
.assembly-entry > span { text-align: right; color: #6b7280; }
.assembly-entry > button { justify-self: start; height: 28px; padding: 3px 12px; border: 1px solid #93b4e8; border-radius: 3px; color: #2563eb; background: #eff6ff; cursor: pointer; }
.assembly-summary { grid-column: 2 / -1; min-width: 0; max-height: 240px; overflow: auto; border: 1px solid #cbd5e1; background: #fff; }
.assembly-summary:focus-visible { outline: 2px solid #93c5fd; outline-offset: 1px; }
.summary-table { min-width: 900px; }
.summary-type, .summary-name { width: 120px; }
.summary-time { width: 150px; }
.summary-color { width: 76px; }
.summary-count { width: 90px; }
.summary-parts { width: 230px; }
.summary-table th { background: #f3f4f6; color: #374151; white-space: nowrap; }
.summary-table td { height: 30px; box-sizing: border-box; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #374151; }
.summary-table tbody tr:hover { background: #eff6ff; }
.summary-table .summary-number { text-align: center; font-variant-numeric: tabular-nums; }
.summary-swatch { display: block; height: 20px; width: 100%; box-sizing: border-box; border: 1px solid #0000001a; }
.summary-table .summary-empty { height: 72px; text-align: center; color: #9ca3af; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px; }
.recipe-picker { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.recipe-picker select { width: 220px; }
.editor { display: flex; flex: 1; flex-direction: column; min-height: 0; padding: 12px 16px 0; overflow: auto; font-size: 13px; }
.details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
.basic-fields { display: grid; grid-template-columns: 1.1fr 1fr; gap: 12px 18px; }
.basic-fields label { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; white-space: nowrap; }
.basic-fields input { width: 100%; }
.time-fields { display: grid; gap: 12px; }
.time-row { display: grid; grid-template-columns: 78px minmax(0, 1fr); align-items: center; }
.editor input, .recipe-picker select { box-sizing: border-box; min-width: 0; height: 30px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 0; background: white; color: #1f2937; font: inherit; }
.editor input[type=color] { padding: 0; }
.parts-title { margin: 18px 0 8px; }
.parts-area { display: flex; flex: 1; min-height: 180px; gap: 8px; }
.part-actions { display: flex; flex-direction: column; gap: 4px; width: 26px; }
.part-actions button { width: 26px; min-width: 26px; height: 28px; padding: 0; border: 0; background: transparent; color: #487bd7; font-size: 24px; line-height: 1; }
.table-scroll { flex: 1; min-width: 0; overflow: auto; border: 1px solid #cbd5e1; background: white; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
th, td { padding: 5px; border: 1px solid #e5e7eb; text-align: center; vertical-align: middle; }
th { background: #fff; position: sticky; top: 0; z-index: 1; font-weight: 400; height: 30px; box-sizing: border-box; }
td input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 0; font: inherit; }
.editor :deep(input), .editor :deep(select) { border-radius: 0; }
.parts-area :deep(input) { height: 28px; }
.selected { background: #eff6ff; }
.error { padding: 0 10px; color: #b91c1c; font-size: 13px; }
.empty-state { flex: 1; display: grid; place-items: center; color: #6b7280; font-size: 13px; }
</style>
