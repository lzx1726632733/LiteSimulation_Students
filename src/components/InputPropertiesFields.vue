<template>
    <div class="input-fields">
        <div class="input-field-row">
            <label :for="`${groupId}-rule`">输入规则</label>
            <div class="rule-control">
                <select :id="`${groupId}-rule`" value="default"><option value="default">默认方式</option></select>
                <button class="rule-settings-button" type="button" title="编辑输入规则" aria-label="编辑输入规则" @click="emit('edit-rules')">
                    <img :src="settingsIcon" alt="" draggable="false"/>
                </button>
            </div>
        </div>
        <div class="input-field-row">
            <label :for="`${groupId}-interval`">工件产生间隔</label>
            <input :id="`${groupId}-interval`" type="text" title="格式：dd:hh:mm:ss.ms" :value="formatGenerationInterval(values.generationInterval)"
                   @change="changeInterval" @blur="changeInterval" @keydown.enter.prevent="$event.target.blur()"/>
        </div>
        <div v-for="field in numericFields" :key="field.key" class="input-field-row">
            <label :for="`${groupId}-${field.key}`">{{ field.label }}</label>
            <input :id="`${groupId}-${field.key}`" type="number" min="0" :step="field.key === 'maxOutputCount' ? 1 : 0.01"
                   :disabled="field.key === 'inputCloseTime' && !values.inputCloseEnabled" :value="values[field.key]"
                   @change="changeNumber(field.key, $event)" @blur="changeNumber(field.key, $event)" @keydown.enter.prevent="$event.target.blur()"/>
            <span class="unit">{{ field.unit }}</span>
            <label v-if="field.key === 'inputCloseTime'" class="enable-toggle">
                <input type="checkbox" :checked="values.inputCloseEnabled" @change="emit('change', {inputCloseEnabled: $event.target.checked})"/>启用
            </label>
        </div>
    </div>
</template>
<script setup>
import {computed, useId} from 'vue';
import settingsIcon from '../assets/icons/settings.svg';
import {INPUT_PROPERTY_DEFAULTS, isValidInputProperty} from '../utils/inputRules.js';
import {parseGenerationInterval, formatGenerationInterval} from '../utils/workstationProperties.js';
const props = defineProps({item: {type: Object, required: true}});
const emit = defineEmits(['change', 'edit-rules']);
const groupId = useId();
const values = computed(() => Object.fromEntries(Object.entries(INPUT_PROPERTY_DEFAULTS).map(([key, fallback]) =>
    [key, isValidInputProperty(key, props.item[key]) ? props.item[key] : fallback])));
const numericFields = [
    {key: 'firstGenerationTime', label: '首次产生时间', unit: '秒'},
    {key: 'maxOutputCount', label: '最大产生个数', unit: '个'},
    {key: 'inputCloseTime', label: '入口关闭时间', unit: '秒'},
];
function changeInterval(event) {
    const value = parseGenerationInterval(event.target.value);
    const valid = isValidInputProperty('generationInterval', value);
    event.target.value = formatGenerationInterval(valid ? value : values.value.generationInterval);
    if (valid && value !== values.value.generationInterval) emit('change', {generationInterval: value});
}
function changeNumber(field, event) {
    const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
    const valid = isValidInputProperty(field, value);
    event.target.value = String(valid ? value : values.value[field]);
    if (valid && value !== values.value[field]) emit('change', {[field]: value});
}
</script>
<style scoped>
.input-fields { display: grid; gap: 12px; width: 100%; min-width: 0; }
.input-field-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; font-size: 13px; }
.input-field-row > label { text-align: right; color: #6b7280; white-space: nowrap; }
input:not([type=checkbox]), select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 3px; background: white; color: #1f2937; font: inherit; }
input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }
.rule-control { display: contents; }
.rule-control .rule-settings-button { box-sizing: border-box; width: 28px; min-width: 28px; max-width: 28px; height: 28px; min-height: 28px; display: grid; place-items: center; padding: 0; margin: 0; border: 1px solid #93b4e8; border-radius: 6px; color: #2563eb; background: #eff6ff; cursor: pointer; }
.rule-control button:hover { background: #dbeafe; }
.rule-settings-button img { display: block; width: 18px; height: 18px; object-fit: contain; }
.unit { color: #6b7280; }
.input-field-row .enable-toggle { display: flex; align-items: center; gap: 3px; text-align: left; }
.enable-toggle input { margin: 0; accent-color: #0780ff; }
</style>
