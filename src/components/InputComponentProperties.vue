<template>
    <div class="input-component-properties">
        <div class="geometry-fields">
            <div class="geometry-row">
                <label :for="`${groupId}-angle`">方向调整</label>
                <input :id="`${groupId}-angle`" type="number" min="0" max="359.99" step="0.01" :value="angle"
                       @change="changeNumber('rotationAngle', $event)" @blur="changeNumber('rotationAngle', $event)"/>
                <span>度</span>
            </div>
            <div class="size-row">
                <template v-for="field in dimensions" :key="field.key">
                    <label :for="`${groupId}-${field.key}`">{{ field.label }}</label>
                    <input :id="`${groupId}-${field.key}`" type="number" min="0.01" step="0.01" :value="item[field.key]"
                           @change="changeNumber(field.key, $event)" @blur="changeNumber(field.key, $event)"/>
                    <span>m</span>
                </template>
            </div>
        </div>
        <EquipmentProperties v-if="['workstation', 'parallelWorkstation', 'buffer'].includes(item.type)" :item="item" @change="emit('change', $event)"/>
        <InputPropertiesFields v-else-if="item.type === 'systemInput'" :item="item" @change="emit('change', $event)" @edit-rules="emit('edit-rules')"/>
        <template v-else-if="['assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type)">
            <AssemblyBufferProperties :item="item" :components="components" @change="emit('change', $event)" @editing-change="setPending('buffer', $event)"/>
            <AssemblyTableProperties v-if="item.type === 'assemblyWorkstation'" :item="item" :components="components" @change="emit('change', $event)" @editing-change="setPending('table', $event)"/>
            <DisassemblyTableProperties v-else :item="item" :components="components" @change="emit('change', $event)" @editing-change="setPending('table', $event)"/>
        </template>
        <div class="port-fields">
            <div v-for="port in ports" :key="port.key" class="port-row">
                <span class="field-label">{{ port.group === 'conveyor' ? '传送带' : 'AGV' }}{{ port.label }}</span>
                <div class="port-coordinate-fields">
                <label v-for="axis in ['x', 'y']" :key="axis" class="coordinate">
                    <span>{{ axis.toUpperCase() }}</span>
                    <input type="number" step="any" :aria-label="`${port.label} ${axis.toUpperCase()}`" :disabled="!port.enabled"
                           :value="port.offset[axis]" @change="changePort(port, axis, $event)" @blur="changePort(port, axis, $event)"/>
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
import {computed, ref, useId, watch} from 'vue';
import InputPropertiesFields from './InputPropertiesFields.vue';
import EquipmentProperties from './EquipmentProperties.vue';
import AssemblyBufferProperties from './AssemblyBufferProperties.vue';
import AssemblyTableProperties from './AssemblyTableProperties.vue';
import DisassemblyTableProperties from './DisassemblyTableProperties.vue';
import {getComponentRotationDegrees} from '../utils/stations.js';
import {getComponentPorts, getComponentPortOffset, areComponentPortsEnabled, isValidComponentPortOffset} from '../utils/componentPorts.js';
const props = defineProps({item: {type: Object, required: true}, components: {type: Array, default: () => []}});
const emit = defineEmits(['change', 'edit-rules', 'pending-editor']);
const pendingEditors = {buffer: false, table: false};
function setPending(key, value) {
    pendingEditors[key] = value;
    emit('pending-editor', Object.values(pendingEditors).some(Boolean));
}
const groupId = useId();
const dimensions = [{key: 'width', label: '水平尺寸'}, {key: 'height', label: '垂直尺寸'}];
const angle = computed(() => Number(getComponentRotationDegrees(props.item).toFixed(2)));
const ports = computed(() => getComponentPorts(props.item).map(port => ({...port,
    offset: getComponentPortOffset(props.item, port.key), enabled: areComponentPortsEnabled(props.item, port.key),
})));
const portError = ref('');
watch(() => [props.item.width, props.item.height, angle.value], () => { portError.value = ''; });
function changeNumber(field, event) {
    const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
    const current = field === 'rotationAngle' ? angle.value : props.item[field];
    const rounded = Number(value.toFixed(2));
    const valid = Number.isFinite(rounded) && (field === 'rotationAngle' ? rounded >= 0 && rounded < 360 : rounded >= 0.01);
    event.target.value = String(valid ? rounded : current);
    if (valid && rounded !== current) emit('change', {[field]: rounded});
}
function changePort(port, axis, event) {
    if (!port.enabled) return;
    const point = {...port.offset, [axis]: event.target.value.trim() === '' ? NaN : Number(event.target.value)};
    if (!isValidComponentPortOffset(props.item, point)) {
        event.target.value = String(port.offset[axis]);
        portError.value = '上下料点坐标必须位于控件范围内。';
        return;
    }
    portError.value = '';
    if (point[axis] !== port.offset[axis]) emit('change', {portOffset: {key: port.key, point}});
}
</script>
<style scoped>
.input-component-properties { display: grid; gap: 18px; min-width: 520px; padding: 8px 0; }
.geometry-fields, .port-fields { display: grid; gap: 12px; }
.geometry-row, .port-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; }
.size-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 76px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; }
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
