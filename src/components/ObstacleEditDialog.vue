<template>
    <Dialog :dialog-type="dialogType" :title="title" :icon="item.icon"
            :default-width="isTriangle ? 560 : 680" :default-height="isTriangle ? 370 : 420"
            @close="emit('close')">
        <form v-if="isTriangle" :id="formId" class="numeric-dialog-form" novalidate @submit.prevent="save">
            <div class="triangle-definition">
                <svg viewBox="0 0 224 186" role="img" aria-label="角 A 在上方，B 在左下，C 在右下。边 1 是 AB，边 2 是 AC，边 3 是 BC。">
                    <path d="M112 25 30 150H194Z" fill="#eff6ff" stroke="#2563eb" stroke-width="2"/>
                    <path d="M99 45Q112 53 125 45 M44 129Q56 136 56 150 M180 129Q168 136 168 150"
                          fill="none" stroke="#64748b" stroke-width="1"/>
                    <g text-anchor="middle" fill="#1f2937">
                        <text x="112" y="67">A</text>
                        <text x="68" y="141">B</text>
                        <text x="156" y="141">C</text>
                        <text x="59" y="85">1</text>
                        <text x="165" y="85">2</text>
                        <text x="112" y="172">3</text>
                    </g>
                </svg>
                <div class="triangle-fields">
                    <label v-for="field in TRIANGLE_FIELDS" :key="field.key">
                        <span>{{ field.label }}</span>
                        <input v-model="triangleDraft[field.key]" type="number" step="any"
                               :placeholder="triangleSolution.parameters ? formatTriangleValue(triangleSolution.parameters[field.key]) : ''"
                               :aria-describedby="formId + '-status'"/>
                        <span>{{ field.unit }}</span>
                    </label>
                </div>
            </div>
            <p :id="formId + '-status'" role="status" :class="{'rule-error': error}">
                {{ error || triangleSolution.hint || '三角形已确定。空白输入框中的灰色数值为计算结果。' }}
            </p>
        </form>
        <template v-else>
            <p class="exit-hint">相对距离从目标的内边框量到出口中心，宽度和距离均以米为单位。</p>
            <div class="exit-table-container">
                <table class="exit-table" aria-label="矩形墙出口">
                    <thead><tr>
                        <th scope="col">序号</th><th scope="col">出口位置</th><th scope="col">出口宽度</th>
                        <th scope="col">相对目标</th><th scope="col">相对距离</th>
                    </tr></thead>
                    <tbody>
                        <tr v-for="(row, index) in wallRows" :key="index" :class="{selected: selectedWallRow === index}"
                            @click="selectedWallRow = index" @focusin="selectedWallRow = index">
                            <th scope="row">{{ index + 1 }}</th>
                            <td>
                                <select v-model="row.side" :aria-label="`第 ${index + 1} 行出口位置`">
                                    <option value="">请选择</option>
                                    <option v-for="side in getWallSideOptions(row.reference)" :key="side.value" :value="side.value">{{ side.label }}</option>
                                </select>
                            </td>
                            <td><input v-model="row.width" type="number" min="0" step="any"
                                       :aria-label="`第 ${index + 1} 行出口宽度（米）`"/></td>
                            <td>
                                <select v-model="row.reference" :aria-label="`第 ${index + 1} 行相对目标`">
                                    <option value="">请选择</option>
                                    <option v-for="side in getWallSideOptions(row.side)" :key="side.value" :value="side.value">{{ side.label }}</option>
                                </select>
                            </td>
                            <td><input v-model="row.distance" type="number" min="0" step="any"
                                       :aria-label="`第 ${index + 1} 行相对距离（米）`"/></td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p v-if="error" class="exit-error rule-error" role="status">{{ error }}</p>
        </template>
        <template #footer>
            <button v-if="isTriangle" type="submit" :form="formId" class="save-button" :disabled="!properties || !!error">确定</button>
            <template v-else>
                <button type="button" @click="addWallRow">增加行</button>
                <button type="button" :disabled="selectedWallRow === null" @click="removeWallRow">删除行</button>
                <button type="button" class="save-button" :disabled="!!error" @click="save">确认</button>
            </template>
            <button type="button" @click="emit('close')">取消</button>
        </template>
    </Dialog>
</template>

<script setup>
import {computed, reactive, ref, useId} from 'vue';
import Dialog from './Dialog.vue';
import {getComponentLabel} from '../utils/componentLabel.js';
import {formatTriangleValue, solveTriangle, TRIANGLE_FIELDS} from '../utils/triangleObstacle.js';
import {getWallSettings, getWallSideOptions} from '../utils/rectangularWall.js';

const props = defineProps({
    item: {type: Object, required: true},
    dialogType: {type: String, required: true},
    validate: {type: Function, required: true},
});
const emit = defineEmits(['close', 'save']);
const isTriangle = computed(() => props.dialogType === 'triangle-definition');
const title = computed(() => getComponentLabel(props.item) + (isTriangle.value ? ' · 定义三角形' : ' · 编辑出口'));
const formId = useId();
const triangleDraft = reactive({});
const triangleSolution = computed(() => solveTriangle(triangleDraft));
const wallRows = ref(isTriangle.value ? [] : getWallSettings(props.item).wallExits.map(exit => ({...exit})));
const selectedWallRow = ref(null);
const properties = computed(() => {
    if (!isTriangle.value) return {wallExits: wallRows.value};
    return triangleSolution.value.vertices ? {triangleVertices: triangleSolution.value.vertices} : null;
});
const error = computed(() => (isTriangle.value && triangleSolution.value.error) ||
    (properties.value ? props.validate(properties.value) : ''));

function addWallRow() {
    wallRows.value.push({side: '', width: '', reference: '', distance: ''});
    selectedWallRow.value = wallRows.value.length - 1;
}

function removeWallRow() {
    if (selectedWallRow.value === null) return;
    wallRows.value.splice(selectedWallRow.value, 1);
    selectedWallRow.value = wallRows.value.length ? Math.min(selectedWallRow.value, wallRows.value.length - 1) : null;
}

function save() {
    if (!properties.value || error.value) return;
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, properties: properties.value});
}
</script>

<style scoped>
.numeric-dialog-form { display: grid; align-content: start; gap: 8px; flex: 1; padding: 16px 12px; overflow: auto; }
.triangle-definition { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.triangle-definition svg { width: 100%; max-width: 224px; flex: 1 1 170px; margin-inline: auto; font-size: 15px; }
.triangle-fields { flex: 1 1 220px; min-width: 0; display: grid; gap: 6px; }
.triangle-fields label { display: grid; grid-template-columns: 6em minmax(0, 1fr) 1em; align-items: center; gap: 6px; }
.triangle-fields input::placeholder { color: #556274; opacity: 1; }
input, select { width: 100%; min-width: 0; padding: 5px 8px; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; }
.exit-hint, .exit-error { margin: 8px 12px; }
.exit-table-container { flex: 1; margin: 0 12px; overflow: auto; }
.exit-table { width: 100%; min-width: 460px; border-collapse: collapse; text-align: center; }
.exit-table th, .exit-table td { padding: 5px 8px; border: 1px solid #dbe2eb; }
.exit-table thead th { background: #eef2f7; }
.exit-table tr.selected { background: #eaf2ff; }
.rule-error { color: #b91c1c; }
</style>
