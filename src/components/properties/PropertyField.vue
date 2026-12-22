<template>
    <template v-if="field.editor === 'readonly'">
        <span class="field-label">{{ field.label }}</span>
        <span class="field-value">{{ value }}</span>
        <span v-if="field.unit" class="field-unit">{{ field.unit }}</span>
    </template>
    <template v-else-if="field.editor === 'turn'">
        <span class="field-label">{{ field.label }}</span>
        <div class="turn-buttons">
            <button type="button" title="顺时针旋转 90°" @click="update(1)"><img :src="clockwise" alt="顺时针旋转 90°"/></button>
            <button type="button" title="逆时针旋转 90°" @click="update(-1)"><img :src="anticlockwise" alt="逆时针旋转 90°"/></button>
        </div>
    </template>
    <template v-else>
        <label class="field-label" :for="uid">{{ field.label }}</label>
        <select v-if="field.editor === 'select'" :id="uid" :value="value" @change="changeSelect">
            <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <div v-else-if="field.editor === 'color'" class="field-color">
            <input :id="uid" type="color" :value="value" @input="update($event.target.value)"/>
            <span>{{ value }}</span>
        </div>
        <input v-else-if="field.editor === 'number'" :id="uid" type="number" :value="value"
               :disabled="sizeLocked" :title="sizeLocked ? '请先解锁轮廓边，再调整整体尺寸' : undefined"
               :min="field.min" :max="field.max" :step="field.step ?? 0.01"
               @input="live && field.live && changeNumber($event, true)"
               @change="changeNumber($event)" @blur="changeNumber($event)" @keydown.enter.prevent="$event.target.blur()"/>
        <span v-if="field.unit" class="field-unit">{{ field.unit }}</span>
    </template>
</template>

<script setup>
import {computed, nextTick, useId} from 'vue';
import clockwise from '../../assets/icons/clockwise.svg';
import anticlockwise from '../../assets/icons/anticlockwise.svg';

const props = defineProps({item: {type: Object, required: true}, field: {type: Object, required: true}, live: Boolean, components: Array});
const emit = defineEmits(['change']);
const uid = useId();
const sizeLocked = computed(() => !!props.item.lockedEdges?.length && ['width', 'height'].includes(props.field.key));
const value = computed(() => {
    const field = props.field;
    const current = field.read ? field.read(props.item, props.components) : props.item[field.key];
    return field.editor === 'number' ? round(current) : current;
});

function round(number) {
    return props.field.precision === null ? number : Number(number.toFixed(props.field.precision ?? 2));
}

function update(next) {
    if (next !== value.value) emit('change', {[props.field.key]: next});
}

function changeSelect(event) {
    const select = event.target;
    update(select.value);
    nextTick(() => { select.value = value.value; });
}

function changeNumber(event, typing = false) {
    const input = event.target;
    const field = props.field;
    const number = input.value.trim() === '' ? NaN : Number(input.value);
    const rounded = round(number);
    if (Number.isFinite(rounded) && rounded >= (field.min ?? -Infinity) && rounded <= (field.max ?? Infinity)) {
        update(rounded);
    }
    // 碰撞校验可能拒绝更新，提交后以模型或弹窗草稿的值为准。
    if (!typing) nextTick(() => { input.value = String(value.value); });
}
</script>

<style scoped>
.field-label { text-align: right; white-space: nowrap; color: #6b7280; }
.field-value { overflow-wrap: anywhere; }
.field-unit { color: #6b7280; }
input, select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 28px;
    padding: 4px 8px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    background: white;
    color: #1f2937;
    font: inherit;
}
.field-color { display: flex; gap: 8px; align-items: center; }
.field-color input { width: 34px; padding: 1px; }
.turn-buttons { display: flex; gap: 8px; }
.turn-buttons img { width: 20px; height: 20px; }
</style>
