<template>
    <div class="time-field">
        <select :value="modelValue.distribution" :aria-label="label + '分布'" @change="choose($event.target.value)">
            <option v-for="option in TIME_DISTRIBUTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>
        <input :value="text" :aria-label="label + '参数'" :title="hint" @input="update($event.target.value)"/>
        <span class="help" tabindex="0" :aria-label="hint">*<span role="tooltip">{{ hint }}</span></span>
    </div>
</template>
<script setup>
import {computed, ref, watch} from 'vue';
import {TIME_DISTRIBUTIONS} from '../utils/workstationProperties.js';
const props = defineProps({modelValue: {type: Object, required: true}, label: {type: String, required: true}});
const emit = defineEmits(['update:modelValue']);
const text = ref(props.modelValue.parameters.join(', '));
const hint = computed(() => TIME_DISTRIBUTIONS.find(option => option.id === props.modelValue.distribution)?.hint);
watch(() => props.modelValue.distribution, () => { text.value = props.modelValue.parameters.join(', '); });
function choose(distribution) {
    const parameters = [...TIME_DISTRIBUTIONS.find(option => option.id === distribution).defaults];
    text.value = parameters.join(', ');
    emit('update:modelValue', {distribution, parameters});
}
function update(value) {
    text.value = value;
    emit('update:modelValue', {distribution: props.modelValue.distribution,
        parameters: value.split(/[,，]/).map(part => part.trim() === '' ? NaN : Number(part))});
}
</script>
<style scoped>
.time-field { display: grid; grid-template-columns: 100px minmax(85px, 1fr) 12px; align-items: center; gap: 5px; }
input, select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 3px; background: white; color: #1f2937; font: inherit; }
.help { position: relative; color: #2563eb; cursor: help; }
.help span { display: none; position: absolute; right: 0; top: 18px; width: 220px; padding: 8px; background: #1f2937; color: white; text-align: left; line-height: 1.6; z-index: 3; }
.help:hover span, .help:focus span { display: block; }
</style>
