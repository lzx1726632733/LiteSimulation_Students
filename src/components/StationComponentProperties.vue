<template>
    <div class="station-fields">
        <div class="station-row">
            <label :for="`${uid}-type`">站点类型</label>
            <select :id="`${uid}-type`" :value="station.value" @change="emit('change', {stationType: $event.target.value})">
                <option v-for="type in STATION_TYPES" :key="type.value" :value="type.value">{{ type.label }}</option>
            </select>
        </div>
        <div class="station-row">
            <label :for="`${uid}-angle`">方向调整</label>
            <input :id="`${uid}-angle`" type="number" min="0" max="359.99" step="0.01" :value="angle"
                   @change="changeNumber('rotationAngle', $event)" @blur="changeNumber('rotationAngle', $event)" @keydown.enter.prevent="$event.target.blur()"/>
            <span>度</span>
        </div>
        <template v-if="station.value !== 'junction'">
            <div v-for="field in dimensions" :key="field.key" class="station-row">
                <label :for="`${uid}-${field.key}`">{{ field.label }}</label>
                <input :id="`${uid}-${field.key}`" type="number" min="0.01" step="0.01" :value="bounds[field.key]"
                       @change="changeNumber(field.key, $event)" @blur="changeNumber(field.key, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                <span>m</span>
            </div>
        </template>
        <div class="station-coordinates">
            <template v-for="axis in ['x', 'y']" :key="axis">
                <label :for="`${uid}-${axis}`">{{ axis.toUpperCase() }} 坐标</label>
                <input :id="`${uid}-${axis}`" type="number" step="0.01" :value="Number(item[axis].toFixed(2))"
                       @change="changeNumber(axis, $event)" @blur="changeNumber(axis, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                <span>m</span>
            </template>
        </div>
    </div>
</template>
<script setup>
import {computed, useId} from 'vue';
import {STATION_TYPES, getStationType, getComponentBounds, getComponentRotationDegrees} from '../utils/stations.js';
const props = defineProps({item: {type: Object, required: true}});
const emit = defineEmits(['change']);
const uid = useId();
const station = computed(() => getStationType(props.item));
const bounds = computed(() => getComponentBounds(props.item));
const angle = computed(() => Number(getComponentRotationDegrees(props.item).toFixed(2)));
const dimensions = [{key: 'width', label: '水平尺寸'}, {key: 'height', label: '垂直尺寸'}];
function changeNumber(field, event) {
    const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
    const rounded = Number(value.toFixed(2));
    const coordinate = field === 'x' || field === 'y';
    const current = field === 'rotationAngle' ? angle.value : coordinate ? props.item[field] : bounds.value[field];
    const valid = Number.isFinite(rounded) && (coordinate || (field === 'rotationAngle' ? rounded >= 0 && rounded < 360 : rounded >= 0.01));
    event.target.value = String(valid ? rounded : current);
    if (valid && rounded !== current) emit('change', {[coordinate ? (field === 'x' ? 'centerX' : 'centerY') : field]: rounded});
}
</script>
<style scoped>
.station-fields { display: grid; gap: 14px; min-width: 520px; padding: 8px 0; font-size: 13px; color: #6b7280; }
.station-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px; gap: 8px; align-items: center; }
.station-coordinates { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 52px minmax(0, 1fr) 20px; gap: 8px; align-items: center; }
label { text-align: right; white-space: nowrap; }
input, select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 3px; background: white; color: #1f2937; font: inherit; }
</style>
