<template>
    <div class="equipment-properties">
        <div v-if="item.type === 'parallelWorkstation'" class="capacity-pair">
<template v-for="field in capacityFields" :key="field.key"><label :for="uid + field.key">{{ field.label }}</label><input :id="uid + field.key" type="number" :min="field.min" step="1" :value="capacity(field.key)" @change="updateCapacity(field.key, $event)" @blur="updateCapacity(field.key, $event)" @keydown.enter.prevent="$event.target.blur()"/></template></div>
<div v-else-if="item.type === 'buffer'" class="row capacity-row"><label :for="uid + '-buffer-capacity'">缓冲区最大容量</label><div class="capacity-input"><input :id="uid + '-buffer-capacity'" type="number" min="-1" step="1" :value="item.bufferCapacity ?? -1" :aria-describedby="uid + '-capacity-hint'" @change="updateBufferCapacity" @blur="updateBufferCapacity" @keydown.enter.prevent="$event.target.blur()"/><span class="help" tabindex="0" aria-label="-1 表示无限容量">*<span :id="uid + '-capacity-hint'" role="tooltip">-1 表示无限容量</span></span></div></div>
<div v-else class="row capacity-row"><label :for="`${uid}-capacity`">设备容量</label><input :id="`${uid}-capacity`" value="1" disabled title="设备容量固定为 1"/></div>
        <div v-for="field in fields" :key="field.key" class="row">
            <label :for="`${uid}-${field.key}`">{{ item.type === 'parallelWorkstation' ? field.label.replace('时长', '时间') : field.label }}</label>
            <select :id="`${uid}-${field.key}`" :value="config(field.key).distribution" @change="choose(field.key, $event.target.value)">
                <option v-for="option in TIME_DISTRIBUTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
            </select>
            <div class="parameters">
                <input :aria-label="field.label + '参数'" :value="config(field.key).parameters.join(', ')" @change="update(field.key, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                <span class="help" tabindex="0" :aria-label="hint(field.key)">*<span role="tooltip">{{ hint(field.key) }}</span></span>
            </div>
        </div>
        <div v-if="item.type === 'parallelWorkstation'" class="row capacity-row"><label :for="uid + '-rule'">加工调度规则</label><select :id="uid + '-rule'" :value="item.schedulingRule ?? 'FIFS'" @change="emit('change', {schedulingRule: $event.target.value})"><option value="FIFS">FIFS先来先服务</option></select></div>
<p v-if="error" role="status">{{ error }}</p>
    </div>
</template>
<script setup>
import {computed, ref, useId} from 'vue';
import {TIME_DISTRIBUTIONS, WORKSTATION_PROPERTY_DEFAULTS, PARALLEL_WORKSTATION_PROPERTY_DEFAULTS, isValidParallelWorkstationProperty, isValidTimeDistribution} from '../utils/workstationProperties.js';
const props = defineProps({item: {type: Object, required: true}});
const emit = defineEmits(['change']);
const uid = useId();
const error = ref('');
const fields = computed(() => props.item.type === 'buffer' ? [{key: 'minimumStayTime', label: '最短停留时间'}] : [{key: 'processingTime', label: '加工时长'}, {key: 'setupTime', label: '准备时长'}]);
const capacityFields = [{key: 'bufferCapacity', label: '前置缓冲区容量', min: 0}, {key: 'equipmentCount', label: '加工站容量', min: 1}];
function updateBufferCapacity(event) {
 const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
 if (!Number.isSafeInteger(value) || value < -1) { event.target.value = String(props.item.bufferCapacity ?? -1); return; }
 if (value !== (props.item.bufferCapacity ?? -1)) emit('change', {bufferCapacity: value});
}
function capacity(key) { return props.item[key] ?? PARALLEL_WORKSTATION_PROPERTY_DEFAULTS[key]; }
function updateCapacity(key, event) {
 const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
 if (!isValidParallelWorkstationProperty(key, value)) { event.target.value = String(capacity(key)); return; }
 event.target.value = String(value);
 if (value !== capacity(key)) emit('change', {[key]: value});
}
function config(key) {
    const value = props.item[key] ?? (key === 'minimumStayTime' ? 0 : WORKSTATION_PROPERTY_DEFAULTS[key]);
    return typeof value === 'number' ? {distribution: 'constant', parameters: [value]} : value;
}
function hint(key) { return TIME_DISTRIBUTIONS.find(option => option.id === config(key).distribution)?.hint; }
function choose(key, distribution) {
    const parameters = [...TIME_DISTRIBUTIONS.find(option => option.id === distribution).defaults];
    emit('change', {[key]: distribution === 'constant' ? parameters[0] : {distribution, parameters}});
    error.value = '';
}
function update(key, event) {
    const parameters = event.target.value.trim().split(/[,，]/).map(part => part.trim() === '' ? NaN : Number(part));
    const distribution = config(key).distribution;
    if (!isValidTimeDistribution({distribution, parameters})) {
        error.value = '参数无效：' + hint(key);
        event.target.value = config(key).parameters.join(', ');
        return;
    }
    error.value = '';
    emit('change', {[key]: distribution === 'constant' ? parameters[0] : {distribution, parameters}});
}
</script>
<style scoped>
.equipment-properties { display: grid; gap: 12px; padding: 0; min-width: 0; width: 100%; }
.row { display: grid; grid-template-columns: 104px minmax(110px, 1fr) minmax(110px, 1fr) 20px 54px; gap: 8px; align-items: center; font-size: 13px; }
.capacity-pair { display: grid; grid-template-columns: 104px minmax(0, 1fr) 90px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; font-size: 13px; }
.capacity-input { grid-column: 2 / 4; position: relative; }
.capacity-row input, .capacity-row select { grid-column: 2 / 4; }
label { text-align: right; color: #6b7280; }
input, select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 6px; border: 1px solid #d1d5db; border-radius: 3px; background: white; color: #1f2937; }
input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }
.parameters { position: relative; }
.help { position: absolute; right: 0; top: -10px; line-height: 12px; color: #2563eb; cursor: help; }
.help span { display: none; position: absolute; right: 0; top: 18px; width: 230px; padding: 9px; border-radius: 4px; background: #1f2937; color: white; line-height: 1.6; z-index: 10; }
.help:hover span, .help:focus span { display: block; }
p { color: #b91c1c; font-size: 12px; margin: 0; }
</style>
