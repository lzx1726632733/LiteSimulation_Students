<template>
    <div class="input-component-properties">
        <template v-for="section in sections" :key="section">
            <InputPropertiesFields v-if="section === 'input'" :item="item" @change="emit('change', $event)" @edit-rules="emit('edit-rules')"/>
            <EquipmentProperties v-else-if="section === 'equipment'" :item="item" @change="emit('change', $event)"/>
            <component v-else :is="tables[section]" :item="item" :components="components"
                       @change="emit('change', $event)" @editing-change="setPending(section, $event)"/>
        </template>
        <div class="port-fields">
            <div v-for="port in ports" :key="port.key" class="port-row">
                <span class="field-label">{{ port.group === 'conveyor' ? '传送带' : 'AGV' }}{{ port.label }}</span>
                <div class="port-coordinate-fields">
                <label v-for="axis in ['x', 'y']" :key="axis" class="coordinate">
                    <span>{{ axis.toUpperCase() }}</span>
                    <input type="number" step="any" :aria-label="`${port.label} ${axis.toUpperCase()}`" :disabled="!port.enabled"
                           :value="displayOffset(port.offset[axis])" @blur="changePort(port, axis, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                </label>
                </div>
                <span>m</span>
                <label class="enable-toggle"><input type="checkbox" :checked="port.enabled"
                    @change="emit('change', {portAvailability: {key: port.key, enabled: $event.target.checked}})"/>启用</label>
            </div>
            <p v-if="portError" class="port-error" role="alert">{{ portError }}</p>
        </div>
    </div>
</template>
<script setup>
import {computed, ref, watch} from 'vue';
import InputPropertiesFields from './InputPropertiesFields.vue';
import EquipmentProperties from './EquipmentProperties.vue';
import AssemblyBufferProperties from './AssemblyBufferProperties.vue';
import AssemblyTableProperties from './AssemblyTableProperties.vue';
import DisassemblyTableProperties from './DisassemblyTableProperties.vue';
import {getComponentRotationDegrees} from '../utils/stations.js';
import {getComponentPorts, getComponentPortOffset, areComponentPortsEnabled, isValidComponentPortOffset} from '../utils/componentPorts.js';
const tables = {allocation: AssemblyBufferProperties, assembly: AssemblyTableProperties, disassembly: DisassemblyTableProperties};
const props = defineProps({sections: {type: Array, required: true}, item: {type: Object, required: true}, components: {type: Array, default: () => []}});
const emit = defineEmits(['change', 'edit-rules', 'pending-editor']);
const pendingEditors = {};
function setPending(key, value) {
    pendingEditors[key] = value;
    emit('pending-editor', Object.values(pendingEditors).some(Boolean));
}
const ports = computed(() => getComponentPorts(props.item).map(port => ({...port,
    offset: getComponentPortOffset(props.item, port.key), enabled: areComponentPortsEnabled(props.item, port.key),
})));
const portError = ref('');
const displayOffset = value => Number(value.toFixed(10));
watch(() => [props.item.width, props.item.height, getComponentRotationDegrees(props.item)], () => { portError.value = ''; });
function changePort(port, axis, event) {
    if (!port.enabled) return;
    const point = {...port.offset, [axis]: event.target.value.trim() === '' ? NaN : Number(event.target.value)};
    if (!isValidComponentPortOffset(props.item, point)) {
        event.target.value = String(displayOffset(port.offset[axis]));
        portError.value = '上下料点坐标必须位于控件范围内。';
        return;
    }
    portError.value = '';
    if (point[axis] !== displayOffset(port.offset[axis])) emit('change', {portOffset: {key: port.key, point}});
}
</script>
<style scoped>
.input-component-properties { display: grid; gap: 18px; min-width: 520px; padding: 8px 0; }
.port-fields { display: grid; gap: 12px; }
.port-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; }
.port-coordinate-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.coordinate { display: grid; grid-template-columns: 12px minmax(0, 1fr); align-items: center; gap: 4px; min-width: 0; }
label, .field-label { text-align: right; white-space: nowrap; }
.input-component-properties { color: #6b7280; font-size: 13px; }
input:not([type=checkbox]) { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 3px; color: #1f2937; font: inherit; }
input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }
.enable-toggle { display: flex; gap: 4px; align-items: center; }
.enable-toggle input { margin: 0; accent-color: #0780ff; }
.port-error { margin: 0; color: #b91c1c; }
</style>
