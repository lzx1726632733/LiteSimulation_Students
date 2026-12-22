<template>
    <div class="warehouse-properties">
        <label class="warehouse-field">
            <span>展示层数</span>
            <select :value="settings.displayLevel" @change="changeValue('displayLevel', $event, true)">
                <option v-for="level in settings.levels" :key="level" :value="level">{{ level }}</option>
            </select>
        </label>
        <label class="warehouse-field">
            <span>货架行数</span>
            <select :value="settings.rows" @change="changeValue('rows', $event, true)">
                <option :value="1">1</option>
                <option :value="2">2</option>
            </select>
        </label>
        <label class="warehouse-field">
            <span>AGV轨道</span>
            <select :value="settings.trackPosition" @change="changeValue('trackPosition', $event)">
                <option v-for="option in WAREHOUSE_TRACK_POSITIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
        </label>
        <label v-for="field in WAREHOUSE_NUMBER_FIELDS" :key="field.key" class="warehouse-field">
            <span>{{ field.label }}</span>
            <input type="number" :value="settings[field.key]" :min="field.min" :max="field.max" :step="field.step"
                   :title="`取值范围：${field.min}～${field.max}${field.unit === 'm' ? ' 米' : ''}`"
                   :aria-label="field.label"
                   @change="changeValue(field.key, $event, true)" @keydown.enter.prevent="$event.target.blur()"/>
            <span v-if="field.unit" class="field-unit">{{ field.unit }}</span>
        </label>
        <div class="warehouse-direction" role="group" aria-label="仓库方向">
            <label v-for="direction in WAREHOUSE_DIRECTIONS" :key="direction.value">
                <input type="radio" :name="directionGroupId" :value="direction.value" :checked="settings.direction === direction.value"
                       @change="changeDirection"/>
                {{ direction.label }}
            </label>
        </div>
        <canvas ref="previewCanvas" class="warehouse-preview" :width="previewWidth" :height="previewHeight"
                role="img" :aria-label="`立体仓库第 ${settings.displayLevel} 层俯视示意图，+${settings.direction.toUpperCase()}方向`"/>
    </div>
</template>

<script setup>
import {computed, nextTick, ref, useId, watchEffect} from 'vue';
import {getVisibleWarehouseStock, getWarehouseLayout, getWarehouseSettings, WAREHOUSE_DIRECTIONS,
    WAREHOUSE_NUMBER_FIELDS, WAREHOUSE_TRACK_POSITIONS} from '../utils/warehouse.js';
import {drawWarehousePlan} from '../utils/warehouseDrawing.js';

const props = defineProps({item: {type: Object, required: true}});
const emit = defineEmits(['change']);
const directionGroupId = useId();
const previewCanvas = ref(null);
const previewWidth = 220;
const previewHeight = 158;
const settings = computed(() => getWarehouseSettings(props.item));

function updateSetting(key, value) {
    const warehouseSettings = getWarehouseSettings({warehouseSettings: {...settings.value, [key]: value}});
    if (warehouseSettings[key] === value && value !== settings.value[key]) emit('change', {warehouseSettings});
}

async function changeValue(key, event, numeric = false) {
    const input = event.target;
    const value = numeric ? Number(input.value || NaN) : input.value;
    updateSetting(key, value);
    await nextTick();
    input.value = String(settings.value[key]);
}

async function changeDirection(event) {
    const input = event.target;
    const group = input.closest('.warehouse-direction');
    updateSetting('direction', input.value);
    await nextTick();
    for (const radio of group.querySelectorAll('input[type=radio]')) radio.checked = radio.value === settings.value.direction;
}

watchEffect(() => {
    const layout = getWarehouseLayout(props.item);
    const canvas = previewCanvas.value;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(previewWidth * ratio);
    canvas.height = Math.round(previewHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const scale = Math.min((previewWidth - 24) / layout.width, (previewHeight - 24) / layout.height);
    drawWarehousePlan(ctx, layout, {
        scale,
        stock: getVisibleWarehouseStock(props.item),
        left: (previewWidth - layout.width * scale) / 2,
        top: (previewHeight - layout.height * scale) / 2,
    });
}, {flush: 'post'});
</script>

<style scoped>
.warehouse-properties { display: grid; gap: 8px; min-width: 0; }
.warehouse-field { display: grid; grid-template-columns: 5.8em minmax(0, 1fr) 1.6em; align-items: center; gap: 6px; }
.warehouse-field > span:first-child { text-align: right; white-space: nowrap; color: #6b7280; }
.warehouse-field input, .warehouse-field select {
    width: 100%;
    min-width: 0;
    height: 28px;
    padding: 4px 7px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    background: white;
    color: #1f2937;
    font: inherit;
}
.field-unit { color: #6b7280; }
.warehouse-direction { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 16px; padding: 5px 0 0; }
.warehouse-direction label { display: flex; align-items: center; gap: 4px; cursor: pointer; }
.warehouse-preview {
    display: block;
    width: min(100%, 220px);
    height: auto;
    justify-self: center;
    border: 1px solid #e2e8f0;
    border-radius: 5px;
    background: #fbfdff;
}
</style>
