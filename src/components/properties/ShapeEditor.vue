<template>
    <section class="shape-editor" @keydown.esc="escapeSketch">
        <div class="shape-row">
            <span>控件形状</span>
            <button class="toggle" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
                <span>{{ shapePresets[kind]?.label ?? '自定义多边形' }}{{ locks.length ? ' · 已锁 ' + locks.length : '' }}</span>
                <strong>{{ expanded ? '收起编辑区' : '编辑形状' }} {{ expanded ? '▴' : '▾' }}</strong>
            </button>
        </div>
        <div v-if="expanded" class="workbench">
            <div class="tools">
                <button v-for="(preset, key) in shapePresets" :key="key" type="button"
                        :disabled="!!locks.length" :aria-pressed="!sketch && kind === key" @click="choose(key)">
                    <svg viewBox="-2 -2 24 24" aria-hidden="true">
                        <circle v-if="key === 'circle'" cx="10" cy="10" r="10"/>
                        <polygon v-else :points="preset.points.map(([x,y]) => [x * 20, 20 - y * 20].join(',')).join(' ')"/>
                    </svg>
                    {{ preset.label }}
                </button>
                <button type="button" :disabled="!!locks.length" :aria-pressed="!!sketch" @click="startSketch">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V9L12 3L21 8L17 19" fill="none"/><circle cx="3" cy="20" r="2"/><circle cx="17" cy="19" r="2"/></svg>
                    自绘
                </button>
            </div>
            <svg ref="board" class="board" viewBox="0 0 460 246" :class="{drawing: sketch}" aria-label="形状编辑区"
                 @pointerdown.left="place" @pointermove="move" @pointerup="release" @pointercancel="drag = null">
                <defs>
                    <pattern :id="gridId" width="16" height="16" x="230" y="123" patternUnits="userSpaceOnUse">
                        <path d="M0 16 V0 H16" fill="none" stroke="#dce6f1" stroke-width="1"/>
                    </pattern>
                </defs>
                <rect width="460" height="246" :fill="'url(#'+gridId+')'"/>
                <path d="M230 0V246 M0 123H460" stroke="#b7cbe0" stroke-dasharray="4 4"/>
                <template v-if="sketch">
                    <polyline :points="path" fill="none" stroke="#2563eb" stroke-width="2"/>
                    <line v-if="cursor && points.length" :x1="sx(points.at(-1))" :y1="sy(points.at(-1))"
                          :x2="sx(cursor)" :y2="sy(cursor)" stroke="#2563eb" stroke-dasharray="5 3"/>
                </template>
                <template v-else-if="kind === 'circle'">
                    <circle class="outline" cx="230" cy="123" :r="size.width * scale / 2" @click="focusLength"/>
                    <path :d="'M230 123h'+size.width*scale/2" stroke="#2563eb" stroke-dasharray="4 3"/>
                    <text x="230" y="111">R {{ format(size.width / 2) }} m</text>
                </template>
                <template v-else>
                    <polygon :points="path" class="outline"/>
                    <g v-for="(edge, index) in edges" :key="index" class="edge" :class="{selected: selected === index, locked: locks.includes(index)}"
                       @click="selectEdge(index)">
                        <line class="segment" :x1="sx(edge.a)" :y1="sy(edge.a)" :x2="sx(edge.b)" :y2="sy(edge.b)"/>
                        <line class="hit" :x1="sx(edge.a)" :y1="sy(edge.a)" :x2="sx(edge.b)" :y2="sy(edge.b)"/>
                        <text v-if="edge.length * scale > 34 || selected === index" :x="edge.x" :y="edge.y">{{ locks.includes(index) ? '锁 ' : '' }}{{ format(edge.length) }}</text>
                        <path v-if="selected === index" d="M-6 -5 L5 0 L-6 5 Z" class="arrow"
                              :transform="'translate(' + (sx(edge.a)+sx(edge.b))/2 + ' ' + (sy(edge.a)+sy(edge.b))/2 + ') rotate(' + -parameters.angle + ')'"/>
                    </g>
                </template>
                <circle v-for="(p, i) in points" :key="i" class="handle" :class="{first: sketch && !i, fixed: fixed.has(i)}"
                        :cx="sx(p)" :cy="sy(p)" :r="sketch && !i ? 6 : 4" @pointerdown.left.stop="grab(i, $event)"/>
            </svg>
            <div v-if="sketch" class="actions">
                <span>{{ points.length }} 个顶点<span v-if="cursor && points.length"> · {{ format(Math.hypot(cursor.x - points.at(-1).x, cursor.y - points.at(-1).y)) }} m</span></span>
                <button type="button" :disabled="!points.length" @click="sketch.pop()">撤回一点</button>
                <button type="button" @click="cancelSketch">取消</button>
                <button class="primary" type="button" :disabled="points.length < 3" @click="finishSketch">闭合轮廓</button>
            </div>
            <template v-else>
                <div v-if="kind !== 'circle'" class="actions">
                    <select aria-label="选择边" :value="selected" @change="selectEdge(Number($event.target.value))">
                        <option v-for="(_, i) in edges" :key="i" :value="i">第 {{ i + 1 }} 边{{ locks.includes(i) ? ' · 已锁' : '' }}</option>
                    </select>
                    <button type="button" :aria-pressed="locked" @click="toggleLock">{{ locked ? '解锁此边' : '锁定此边' }}</button>
                    <button v-if="locks.length" type="button" @click="setLocks([])">全部解锁</button>
                    <span class="dimensions">{{ format(size.width) }} × {{ format(size.height) }} m</span>
                </div>
                <div class="parameters">
                    <label v-for="field in inputs" :key="field.key">
                        <span>{{ field.label }}</span>
                        <input :id="gridId + '-' + field.key" type="number" :min="field.min" :max="field.max" step="any"
                               :disabled="field.disabled" :value="editing?.key === field.key ? editing.raw : format(parameters[field.key])"
                               @input="editParameter(field.key, $event)" @blur="editing = null" @keydown.enter.prevent="$event.target.blur()"/>
                        <span>{{ field.key === 'length' ? 'm' : '°' }}</span>
                    </label>
                </div>
            </template>
            <p v-if="error" role="status">{{ error }}</p>
        </div>
    </section>
</template>

<script setup>
import {computed, nextTick, onBeforeUnmount, ref, useId, watch} from 'vue';
import {getComponentBounds} from '../../utils/stations.js';
import {shapePresets, shapePoints, polygonPatch, edgeParameters, editEdge, fixedVertices} from '../../utils/shapeGeometry.js';

const props = defineProps({item: {type: Object, required: true}, live: Boolean});
const emit = defineEmits(['change', 'sketch-change']);
const gridId = 'shape-' + useId();
const board = ref(null);
const expanded = ref(false), selected = ref(0), error = ref('');
const sketch = ref(null), cursor = ref(null), drag = ref(null), editing = ref(null);
watch(() => Boolean(sketch.value?.length), pending => emit('sketch-change', pending));
onBeforeUnmount(() => { if (sketch.value?.length) emit('sketch-change', false); });
const size = computed(() => getComponentBounds(props.item));
const kind = computed(() => props.item.shape?.kind ?? 'rectangle');
const points = computed(() => sketch.value ?? drag.value?.points ??
    shapePoints(props.item.shape, size.value.width, size.value.height));
const scale = computed(() => Math.min(350 / size.value.width, 170 / size.value.height));
const format = n => Number(n.toFixed(3));
const sx = p => 230 + (p.x - size.value.width / 2) * scale.value;
const sy = p => 123 - (p.y - size.value.height / 2) * scale.value;
const path = computed(() => points.value.map(p => sx(p) + ',' + sy(p)).join(' '));
const edges = computed(() => points.value.map((a, i, all) => {
    const b = all[(i + 1) % all.length];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    return {a, b, length, x: (sx(a) + sx(b)) / 2 + 18 * dy / (length || 1),
        y: (sy(a) + sy(b)) / 2 + 15 * dx / (length || 1)};
}));
const locks = computed(() => props.item.lockedEdges ?? []);
const fixed = computed(() => fixedVertices(points.value.length, locks.value));
const locked = computed(() => locks.value.includes(selected.value));
const startFixed = computed(() => fixed.value.has(selected.value));
const endFixed = computed(() => fixed.value.has((selected.value + 1) % points.value.length));
const blocked = computed(() => startFixed.value && endFixed.value);
const parameters = computed(() => kind.value === 'circle' ? {length: size.value.width / 2}
    : edgeParameters(points.value, selected.value));
const inputs = computed(() => kind.value === 'circle' ? [{key: 'length', label: '半径', min: 0.01}] : [
    {key: 'length', label: '边长', min: 0.01, disabled: blocked.value},
    {key: 'angle', label: '方向角', min: -360, max: 360, disabled: blocked.value},
    {key: 'start', label: '起点夹角', min: 0, max: 360, disabled: endFixed.value},
    {key: 'end', label: '终点夹角', min: 0, max: 360, disabled: startFixed.value},
]);
function setLocks(indices) {
    error.value = '';
    editing.value = null;
    emit('change', {lockedEdges: indices});
}
function toggleLock() {
    setLocks(locked.value ? locks.value.filter(i => i !== selected.value) : [...locks.value, selected.value]);
}
watch(() => props.item, item => {
    if (item && !sketch.value && selected.value >= edges.value.length) selected.value = 0;
});
function focusLength() {
    nextTick(() => {
        const input = board.value?.ownerDocument.getElementById(gridId + '-length');
        if (input && !input.disabled) { input.focus({preventScroll: true}); input.select(); }
    });
}
function selectEdge(i) {
    editing.value = null;
    selected.value = i;
    error.value = '';
    focusLength();
}
function commit(patch) {
    if (!patch) {
        error.value = '轮廓不能交叉或重叠，边长和外接尺寸至少为 0.01 m。';
        return false;
    }
    error.value = '';
    emit('change', patch);
    if (props.live) nextTick(() => {
        if (Math.abs(size.value.width - patch.width) > 1e-8 || Math.abs(size.value.height - patch.height) > 1e-8 ||
            JSON.stringify(props.item.shape ?? null) !== JSON.stringify(patch.shape)) {
            error.value = '修改未生效，请检查是否与其他控件重叠。';
        }
    });
    return true;
}
function choose(key) {
    if (locks.value.length) return;
    cancelSketch();
    selected.value = 0;
    const {width, height} = size.value;
    const diameter = Math.min(width, height);
    if (key === 'circle') commit({shape: {kind: key}, width: diameter, height: diameter});
    else commit({shape: key === 'rectangle' ? null : {kind: key}, width, height});
}
function editParameter(key, event) {
    if (inputs.value.find(field => field.key === key)?.disabled) return;
    const raw = event.target.value;
    editing.value = {key, raw};
    const value = raw.trim() ? Number(raw) : NaN;
    if (key === 'length' && (!Number.isFinite(value * 2) || value < 0.01)) {
        error.value = '请输入至少 0.01 m 的长度。';
        return;
    }
    if (key === 'angle' && !(value >= -360 && value <= 360)) {
        error.value = '方向角范围为 -360° 至 360°。';
        return;
    }
    if ((key === 'start' || key === 'end') && !(value > 0 && value < 360)) {
        error.value = '夹角必须大于 0° 且小于 360°。';
        return;
    }
    if (kind.value === 'circle') {
        commit({shape: {kind: 'circle'}, width: value * 2, height: value * 2});
    } else if (kind.value === 'rectangle' && !locks.value.length && key === 'length') {
        const {width, height} = size.value;
        commit({width, height, shape: null, [selected.value % 2 ? 'height' : 'width']: value});
    } else {
        const result = editEdge(points.value, selected.value, key, value, locks.value);
        const preserve = key === 'length' && !locks.value.length;
        commit(result && polygonPatch(result, preserve ? kind.value : 'custom'));
    }
}
function startSketch() {
    if (sketch.value || locks.value.length) return;
    sketch.value = [];
    cursor.value = null;
    error.value = '';
}
function escapeSketch(event) {
    if (!sketch.value) return;
    event.preventDefault();
    event.stopPropagation();
    cancelSketch();
}
function cancelSketch() {
    sketch.value = null;
    cursor.value = null;
    error.value = '';
}
function finishSketch() {
    if (commit(polygonPatch(sketch.value))) {
        selected.value = 0;
        if (props.live) nextTick(() => { if (!error.value) cancelSketch(); });
        else cancelSketch();
    }
}
function localPoint(event) {
    const screen = new DOMPoint(event.clientX, event.clientY).matrixTransform(board.value.getScreenCTM().inverse());
    const point = {
        x: size.value.width / 2 + (screen.x - 230) / scale.value,
        y: size.value.height / 2 + (123 - screen.y) / scale.value,
    };
    const last = sketch.value?.at(-1);
    if (event.shiftKey && last) {
        if (Math.abs(point.x - last.x) > Math.abs(point.y - last.y)) point.y = last.y;
        else point.x = last.x;
    }
    return point;
}
function place(event) {
    if (!sketch.value) return;
    const point = localPoint(event);
    if (sketch.value.length >= 3 && point.x === points.value[0].x && point.y === points.value[0].y) finishSketch();
    else sketch.value.push(point);
}
function grab(i, event) {
    if (fixed.value.has(i)) {
        error.value = '此顶点已固定，请先解锁与它相连的边。';
        return;
    }
    if (sketch.value) {
        if (i === 0 && sketch.value.length >= 3) finishSketch();
        return;
    }
    board.value.setPointerCapture(event.pointerId);
    drag.value = {index: i, points: points.value.map(p => ({...p})), moved: false};
}
function move(event) {
    if (sketch.value) cursor.value = localPoint(event);
    if (!drag.value) return;
    drag.value.points[drag.value.index] = localPoint(event);
    drag.value.moved = true;
}
function release() {
    if (drag.value?.moved) commit(polygonPatch(drag.value.points));
    drag.value = null;
}
</script>

<style scoped>
.shape-editor { min-width: 0; }
.shape-row { display: grid; grid-template-columns: var(--label) minmax(0, 1fr) var(--unit); gap: var(--gap); align-items: center; text-align: right; color: #6b7280; }
button, select, input[type=number] { font: inherit; border: 1px solid #cbd5e1; background: white; color: #334155; border-radius: 4px; padding: 4px 8px; min-height: 28px; box-sizing: border-box; }
button { cursor: pointer; }
button:hover, button[aria-pressed=true] { background: #eff6ff; color: #1d4ed8; border-color: #60a5fa; }
button:disabled { opacity: .5; cursor: default; }
.toggle, .actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.toggle strong { font-weight: 500; color: #2563eb; }
.workbench { margin-top: 10px; padding: 10px; border-radius: 6px; border: 1px solid #dbe4ef; background: #f8fafc; }
.tools { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.tools button { padding: 5px 1px; font-size: 12px; }
.tools svg { display: block; width: 21px; margin: 0 auto 3px; fill: #dbeafe; stroke: currentColor; stroke-width: 1.6; }
.board { display: block; box-sizing: border-box; width: 100%; background: white; margin: 9px 0; border: 1px solid #dbe4ef; touch-action: none; user-select: none; }
.outline { fill: #dbeafbc9; stroke: #3976bf; stroke-width: 2; }
.edge, circle.outline { cursor: pointer; }
.hit { stroke: transparent; stroke-width: 14; }
.selected .segment, .edge:hover .segment { stroke: #ea780c; stroke-width: 4; }
.locked .segment { stroke: #1e40af; stroke-width: 4; }
.locked.selected .segment { stroke-dasharray: 7 3; }
.arrow { fill: #ea780c; stroke: white; stroke-width: 1; pointer-events: none; }
text { font: 12px sans-serif; fill: #475569; stroke: white; stroke-width: 4px; paint-order: stroke; text-anchor: middle; dominant-baseline: middle; }
.selected text { fill: #bd5400; font-weight: bold; }
.handle { fill: white; stroke: #2563eb; stroke-width: 2; cursor: grab; }
.handle.fixed { fill: #1e40af; stroke: white; cursor: not-allowed; }
.drawing, .drawing .handle { cursor: crosshair; }
.handle.first { fill: #bfdbfe; cursor: pointer; }
.actions { margin-top: 9px; justify-content: flex-start; flex-wrap: wrap; }
.parameters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; margin-top: 10px; }
.parameters label { display: grid; grid-template-columns: 56px minmax(0, 1fr) 15px; align-items: center; gap: 6px; }
.parameters label span:first-child { text-align: right; }
.parameters input { width: 100%; min-width: 0; }
.parameters input:disabled { background: #eef2f7; color: #64748b; }
.dimensions { margin-left: auto; color: #475569; font-variant-numeric: tabular-nums; }
.primary { background: #2563eb; color: white; }
p { color: #b45309; margin: 8px 0 0; }
</style>
