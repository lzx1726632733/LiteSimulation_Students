<template>
    <Dialog dialog-type="input-rule" :title="getComponentLabel(item) + ' · 默认规则'" :icon="item.icon" :default-width="680" :default-height="480" @close="emit('close')">
        <div class="rule-toolbar">
            <button type="button" @click="addRow">增加行</button>
            <button type="button" :disabled="selected === null" @click="removeRow">删除行</button>
            <button type="button" :disabled="!rows.length" @click="rows = []; selected = null">清空</button>
        </div>
        <div class="rule-table-scroll">
            <table>
                <thead><tr><th>序号</th><th>类别</th><th>名称</th><th>颜色</th><th title="每次随机选择类别的相对权重，支持小数">相对比例</th><th>概率</th></tr></thead>
                <tbody><tr v-for="(row, index) in rows" :key="index" :class="{selected: selected === index}" @click="selected = index" @focusin="selected = index">
                    <td>{{ index + 1 }}</td>
                    <td><PartTypeInput :model-value="row.partType" :options="options" @update:model-value="changePartType(row, $event, options, true)" :label="`第${index + 1}行类别`"/></td>
                    <td><input v-model="row.name" :aria-label="`第${index + 1}行名称`"/></td>
                    <td><input v-model="row.fillColor" type="color" :aria-label="`第${index + 1}行颜色`"/></td>
                    <td><input v-model.number="row.relativeWeight" type="number" min="0" step="any" title="随机选择的相对权重，支持小数；0 表示不产生" :aria-label="`第${index + 1}行相对比例`"/></td>
                    <td>{{ error ? '—' : `${(probabilities[index] * 100).toFixed(2)}%` }}</td>
                </tr></tbody>
            </table>
        </div>
        <p v-if="error" class="rule-error" role="alert">{{ error }}</p>
        <template #footer><button type="button" :disabled="!!error" @click="save">确定</button><button type="button" @click="emit('close')">取消</button></template>
    </Dialog>
</template>
<script setup>
import {computed, ref} from 'vue';
import PartTypeInput from './PartTypeInput.vue';
import {partRegistry, partOptions, changePartType} from '../utils/partTypeRegistry.js';
import Dialog from './Dialog.vue';
import {getComponentLabel} from '../utils/componentLabel.js';
import {createInputRule, createNextInputRule, copyInputRule, getInputRuleValidationMessage, getInputRuleProbabilities} from '../utils/inputRules.js';
const props = defineProps({components: {type: Array, default: () => []}, item: {type: Object, required: true}});
const options = computed(() => partOptions(props.components));
const emit = defineEmits(['close', 'save']);
const rows = ref((props.item.inputRuleRows ?? [createInputRule()]).map(copyInputRule));
const selected = ref(null);
const error = computed(() => getInputRuleValidationMessage(rows.value));
const probabilities = computed(() => getInputRuleProbabilities(rows.value));
function addRow() {
    const others = props.components?.filter(item => item.id !== props.item.id);
    rows.value.push(createNextInputRule([...rows.value, ...partRegistry(others).values()]));
    selected.value = rows.value.length - 1;
}
function removeRow() { if (selected.value === null) return; rows.value.splice(selected.value, 1); selected.value = null; }
function save() {
    if (error.value) return;
    emit('save', {itemId: props.item.id, dialogType: 'input-rule', properties: {inputRuleRows: rows.value.map(copyInputRule)}});
}
</script>
<style scoped>
.rule-toolbar { display: flex; gap: 8px; padding: 10px; }
.rule-table-scroll { flex: 1; min-height: 0; overflow: auto; margin: 0 10px; border: 1px solid #cbd5e1; }
table { width: 100%; min-width: 500px; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
th, td { padding: 5px; border: 1px solid #e5e7eb; text-align: center; }
th { background: #f3f4f6; position: sticky; top: 0; }
th:first-child { width: 42px; }
td input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 3px; font: inherit; }
.selected { background: #eff6ff; }
.rule-error { padding: 0 10px; color: #b91c1c; }
</style>
