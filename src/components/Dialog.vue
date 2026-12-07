<template>
    <Teleport to="body">
        <section ref="dialog" v-bind="$attrs" class="floating-dialog" role="dialog" :aria-labelledby="titleId"
                 tabindex="-1" :style="windowStyle" @focusin="bringToFront" @keydown.stop="handleKeyDown"
                 @pointerdown.stop="bringToFront" @click.stop @dblclick.stop
                 @mousedown="isShortcutEditor && recordMouse($event)"
                 @mouseup="isShortcutEditor && preventSideNavigation($event)"
                 @auxclick="isShortcutEditor && preventSideNavigation($event)">
            <header class="dialog-titlebar" @pointerdown="startInteraction($event, 'move')"
                    @pointermove="moveInteraction" @pointerup="endInteraction" @pointercancel="endInteraction"
                    @lostpointercapture="endInteraction">
                <img :src="activeDialogIcon" alt="" draggable="false">
                <span :id="titleId">{{ dialogTitle }}</span>
                <button class="close-button" type="button" aria-label="关闭" @pointerdown.stop @click="emit('close')">×</button>
            </header>

            <slot v-if="$slots.default"/>
            <template v-else-if="isWallExitEditor">
                <p class="exit-hint">相对距离从目标的内边框量到出口中心，宽度和距离均以米为单位。</p>
                <div class="exit-table-container">
                    <table class="exit-table" aria-label="矩形墙出口">
                        <thead>
                            <tr>
                                <th scope="col">序号</th>
                                <th scope="col">出口位置</th>
                                <th scope="col">出口宽度</th>
                                <th scope="col">相对目标</th>
                                <th scope="col">相对距离</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, index) in wallRows" :key="index" :class="{selected: selectedWallRow === index}"
                                @click="selectedWallRow = index" @focusin="selectedWallRow = index">
                                <th scope="row">{{ index + 1 }}</th>
                                <td>
                                    <select v-model="row.side" :aria-label="`第 ${index + 1} 行出口位置`">
                                        <option value="">请选择</option>
                                        <option v-for="side in getWallSideOptions(row.reference)" :key="side.value" :value="side.value">
                                            {{ side.label }}
                                        </option>
                                    </select>
                                </td>
                                <td>
                                    <input v-model="row.width" type="number" min="0" step="any"
                                           :aria-label="`第 ${index + 1} 行出口宽度（米）`"/>
                                </td>
                                <td>
                                    <select v-model="row.reference" :aria-label="`第 ${index + 1} 行相对目标`">
                                        <option value="">请选择</option>
                                        <option v-for="side in getWallSideOptions(row.side)" :key="side.value" :value="side.value">
                                            {{ side.label }}
                                        </option>
                                    </select>
                                </td>
                                <td>
                                    <input v-model="row.distance" type="number" min="0" step="any"
                                           :aria-label="`第 ${index + 1} 行相对距离（米）`"/>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-if="wallValidationError" class="exit-error" role="status">{{ wallValidationError }}</p>
            </template>
            <template v-else-if="isShortcutEditor">
                <div class="shortcut-content">
                    <div class="shortcut-list">
                        <div v-for="(binding, id) in draft" :key="id" class="shortcut-row">
                            <span class="command-label">{{ shortcutLabels[id] }}</span>
                            <kbd>{{ formatShortcutBinding(binding) }}</kbd>
                            <button type="button" :aria-pressed="recordingId === id" @click="toggleRecording(id)">
                                {{ recordingId === id ? '取消录入' : '更改' }}
                            </button>
                        </div>
                    </div>
                    <p v-if="recordingId" class="recording-hint" role="status">按下键盘快捷键，或在窗口内按鼠标侧键。按 Esc 取消录入。</p>
                    <p v-if="recordingError || saveError" class="shortcut-error" role="alert">{{ recordingError || saveError }}</p>
                </div>
            </template>
            <p v-else-if="isExitPrompt" class="exit-prompt-message">数据发生了变化，是否保存？</p>
            <form v-else-if="isAgvRouteEditor" :id="routeFormId" class="route-editor" @submit.prevent="saveCustomRoute">
                <label><span>AGV路线编号</span><input v-model="routeDraft.name" type="text"/></label>
                <label><span>起点</span>
                    <select v-model="routeDraft.fromId">
                        <option value="">请选择</option>
                        <option v-for="endpoint in routeEditor.network.endpoints" :key="endpoint.id" :value="endpoint.id"
                                :disabled="endpoint.id === routeDraft.toId">{{ routeEndpointLabel(endpoint.id) }}</option>
                    </select>
                </label>
                <label><span>终点</span>
                    <select v-model="routeDraft.toId">
                        <option value="">请选择</option>
                        <option v-for="endpoint in routeEditor.network.endpoints" :key="endpoint.id" :value="endpoint.id"
                                :disabled="endpoint.id === routeDraft.fromId">{{ routeEndpointLabel(endpoint.id) }}</option>
                    </select>
                </label>
                <label><span>AGV路线对象集</span>
                    <textarea v-model="routeDraft.sequence" rows="3"
                              placeholder="站点1 → AGV路径1 → 站点2（留空时使用最短路线）"/>
                </label>
                <p v-if="routeError" class="route-error" role="status">{{ routeError }}</p>
            </form>
            <!-- 按控件类型和弹窗用途选择内容，后续弹窗统一在这里增加分支。 -->
            <template v-else-if="dialogDefinition">
                <div class="dialog-toolbar">
                    <button type="button" @click="addRow">新增行</button>
                    <button type="button" :disabled="selectedRow === null" @click="deleteRow">删除行</button>
                    <button type="button" :disabled="rows.length === 0" @click="clearRows">清空</button>
                </div>

                <div class="table-container">
                    <table class="editor-table" aria-label="输入规则">
                        <thead>
                            <tr>
                                <th scope="col" class="row-number"><span class="visually-hidden">行号</span></th>
                                <th v-for="column in columns" :key="column.key" scope="col" :title="column.title">{{ column.label }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, index) in rows" :key="index" :class="{selected: selectedRow === index}"
                                tabindex="0" :aria-selected="selectedRow === index" @click="selectedRow = index"
                                @focus="selectedRow = index" @focusin="selectedRow = index" @keydown.delete.prevent="deleteRow">
                                <th scope="row" class="row-number">{{ index + 1 }}</th>
                                <td v-for="column in columns" :key="column.key">
                                    <input v-if="column.key === 'fillColor'" class="color-swatch" type="color"
                                           :value="row.fillColor" :aria-label="`第${index + 1}行填充色`"
                                           title="双击修改填充色，或按 Enter 打开颜色选择器"
                                           @click.prevent @dblclick="openColorPicker" @keydown.stop
                                           @keydown.enter.prevent="openColorPicker" @keydown.space.prevent="openColorPicker"
                                           @input="row.fillColor = $event.target.value"/>
                                    <div v-else-if="column.key === 'relativeWeight'" class="weight-cell">
                                        <input v-model.number="row.relativeWeight" class="cell-input" type="number" min="0" step="any"
                                               :aria-label="`第${index + 1}行相对比例值`" @keydown.stop/>
                                        <span class="probability">占比 {{ formatProbability(index) }}</span>
                                    </div>
                                    <input v-else-if="column.key === 'length' || column.key === 'width'"
                                           v-model.number="row[column.key]" class="cell-input" type="number" min="0" step="any"
                                           :aria-label="`第${index + 1}行${column.label}`" title="单位：毫米（mm），必须大于 0" @keydown.stop/>
                                    <input v-else v-model="row[column.key]" class="cell-input" type="text"
                                           :aria-label="`第${index + 1}行${column.label}`" @keydown.stop/>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-if="validationMessage" class="rule-error" role="alert">{{ validationMessage }}</p>
            </template>

            <template v-else-if="isBomEditor">
                <div class="assembly-fields" :class="{'disassembly-fields': isDisassemblyEditor}">
                    <label>{{ bomObjectLabel }}类型 <input v-model="recipeDraft.productType" type="text" required></label>
                    <label v-if="isAssemblyEditor">类型
                        <select v-if="assemblyMode === 'container'" v-model="recipeDraft.packingType">
                            <option v-for="type in CONTAINER_TYPES" :key="type">{{ type }}</option>
                        </select>
                        <input v-else :value="recipeDraft.packingType" disabled>
                    </label>
                    <label>{{ isDisassemblyEditor ? '拆卸时长' : '装配时长' }}
                        <input v-model="recipeDraft[durationField]" title="dd:hh:mm:ss.ms" required
                               @blur="formatBomDuration(durationField)">
                    </label>
                    <label>{{ bomObjectLabel }}名称 <input v-model="recipeDraft.name" type="text"></label>
                    <label v-if="isAssemblyEditor">颜色
                        <input class="assembly-color" type="color" v-model="recipeDraft.fillColor"
                               :style="{'--assembly-fill': recipeDraft.fillColor}"
                               title="双击修改颜色，或按 Enter 打开颜色选择器"
                               @click.prevent @dblclick="openColorPicker"
                               @keydown.enter.prevent="openColorPicker" @keydown.space.prevent="openColorPicker">
                    </label>
                    <label>准备时长
                        <input v-model="recipeDraft.setupTime" title="dd:hh:mm:ss.ms" required
                               @blur="formatBomDuration('setupTime')">
                    </label>
                </div>
                <p v-if="isDisassemblyEditor && disassemblyMode === 'container'" class="bom-hint">提示：容器到站后自动卸下全部零件，无需填写 BOM。</p>
                <div class="table-container assembly-materials">
                    <table class="editor-table" :aria-label="isDisassemblyEditor ? '拆卸零件清单' : '装配所需工件'">
                        <thead>
                            <tr>
                                <th scope="col">{{ materialTypeLabel }}</th>
                                <th scope="col">{{ materialLabel }}数量</th>
                                <th scope="col">{{ materialLabel }}名称</th>
                                <th v-if="isDisassemblyEditor" scope="col">零件颜色</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, index) in recipeDraft.materials" :key="index" tabindex="0"
                                :class="{selected: selectedMaterialRow === index}" :aria-selected="selectedMaterialRow === index"
                                @click="selectedMaterialRow = index" @focusin="selectedMaterialRow = index">
                                <td><input v-model="row.partType" class="cell-input" :aria-label="`第 ${index + 1} 行${materialTypeLabel}`" required></td>
                                <td><input v-model.number="row.quantity" class="cell-input" type="number" min="1" step="1"
                                           :aria-label="`第 ${index + 1} 行${materialLabel}数量`" required></td>
                                <td><input v-model="row.name" class="cell-input" :aria-label="`第 ${index + 1} 行${materialLabel}名称`"></td>
                                <td v-if="isDisassemblyEditor">
                                    <input v-model="row.fillColor" class="color-swatch" type="color"
                                           :aria-label="`第 ${index + 1} 行零件颜色`"
                                           title="双击修改颜色，或按 Enter 打开颜色选择器"
                                           @click.prevent @dblclick="openColorPicker"
                                           @keydown.enter.prevent="openColorPicker" @keydown.space.prevent="openColorPicker">
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-if="bomError" class="rule-error" role="alert">{{ bomError }}</p>
            </template>

            <form v-else-if="isConnectionSegmentEditor" id="connection-segment-form" class="numeric-dialog-form"
                  @submit.prevent="saveConnectionSegment">
                <label for="connection-length">长度（米）</label>
                <input ref="initialNumericInput" id="connection-length" v-model.number="segmentDraft.length" type="number" step="0.01" min="0" required
                       @blur="segmentDraft.length = roundRouteParameter(segmentDraft.length)"/>
                <label for="connection-angle">角度（度）</label>
                <input id="connection-angle" v-model.number="segmentDraft.angle" type="number" step="0.01" min="-360" max="360" required
                       @blur="segmentDraft.angle = roundRouteParameter(segmentDraft.angle)"/>
            </form>
            <form v-else-if="isConnectionRadiusEditor" id="connection-radius-form" class="numeric-dialog-form"
                  @submit.prevent="saveConnectionRadius">
                <label for="connection-radius">半径（米）</label>
                <input ref="initialNumericInput" id="connection-radius" v-model.number="radiusDraft" type="number"
                       step="0.01" min="0" :max="radiusMaximum" required @blur="radiusDraft = roundRouteParameter(radiusDraft)"
                       aria-describedby="connection-radius-range"/>
                <p id="connection-radius-range" v-if="connectionCorner">
                    范围 0 至 {{ radiusMaximum }} 米。输入 0 恢复为拐点。
                </p>
                <p id="connection-radius-range" v-else>当前拐点已不可用。</p>
            </form>

            <form v-else-if="isFiniteCanvasEditor" id="finite-canvas-form" class="numeric-dialog-form"
                  @submit.prevent="saveCanvasSize">
                <label class="canvas-size-field">
                    <span>长度</span>
                    <input ref="initialNumericInput" v-model.number="canvasSizeDraft.length" type="number"
                           step="any" min="0" required aria-label="长度（米）" title="X 方向"/>
                    <span>m</span>
                </label>
                <label class="canvas-size-field">
                    <span>宽度</span>
                    <input v-model.number="canvasSizeDraft.width" type="number"
                           step="any" min="0" required aria-label="宽度（米）" title="Y 方向"/>
                    <span>m</span>
                </label>
                <p v-if="canvasSizeError" class="rule-error" role="status">{{ canvasSizeError }}</p>
            </form>

            <form v-else-if="isTriangleEditor" id="triangle-definition-form" class="numeric-dialog-form"
                  novalidate @submit.prevent="saveTriangleDefinition">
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
                                   aria-describedby="triangle-definition-status"/>
                            <span>{{ field.unit }}</span>
                        </label>
                    </div>
                </div>
                <p id="triangle-definition-status" role="status" :class="{'rule-error': triangleError}">
                    {{ triangleError || triangleSolution.hint || '三角形已确定。空白输入框中的灰色数值为计算结果。' }}
                </p>
            </form>
            <footer class="dialog-footer">
                <slot v-if="$slots.footer" name="footer"/>
                <template v-else-if="isBomEditor">
                    <button type="button" @click="addMaterialRow">增加行</button>
                    <button type="button" :disabled="selectedMaterialRow === null" @click="deleteMaterialRow">删除行</button>
                    <button type="button" class="save-button" :disabled="!!bomError" @click="saveBomRecipe">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isConnectionSegmentEditor">
                    <button type="submit" form="connection-segment-form" class="save-button" :disabled="!segmentValid">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isConnectionRadiusEditor || isFiniteCanvasEditor">
                    <button type="submit" :form="isFiniteCanvasEditor ? 'finite-canvas-form' : 'connection-radius-form'"
                            class="save-button" :disabled="isFiniteCanvasEditor ? !!canvasSizeError : !radiusValid">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isTriangleEditor">
                    <button type="submit" form="triangle-definition-form" class="save-button"
                            :disabled="!triangleSolution.vertices || !!triangleError">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="dialogDefinition">
                    <button type="button" class="save-button" :disabled="!dialogDefinition || !!validationMessage" @click="saveDialog">保存退出</button>
                    <button type="button" @click="emit('close')">退出</button>
                </template>
                <template v-else-if="isWallExitEditor">
                    <button type="button" @click="addWallRow">增加行</button>
                    <button type="button" :disabled="selectedWallRow === null" @click="removeWallRow">删除行</button>
                    <button type="button" class="save-button" :disabled="!!wallValidationError" @click="saveWallExits">确认</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isShortcutEditor">
                    <button type="button" class="reset-button" @click="restoreDefaults">恢复默认</button>
                    <button type="button" @click="emit('close')">取消</button>
                    <button type="button" class="save-button" :disabled="recordingId !== null"
                            @click="emit('save', draft)">保存</button>
                </template>
                <template v-else-if="isExitPrompt">
                    <button type="button" class="save-button" @click="emit('save')">是</button>
                    <button type="button" @click="emit('discard')">否</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isAgvRouteEditor">
                    <button type="submit" class="save-button" :form="routeFormId">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
            </footer>

            <div v-for="edge in resizeEdges" :key="edge" :class="['resize-handle', `resize-${edge}`]"
                 aria-hidden="true" @pointerdown="startInteraction($event, edge)" @pointermove="moveInteraction"
                 @pointerup="endInteraction" @pointercancel="endInteraction" @lostpointercapture="endInteraction"/>
        </section>
    </Teleport>
</template>

<script>
let topDialogLayer = 1049;
</script>

<script setup>
import {computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch} from 'vue';
import wallIcon from '../assets/icons/rectangularWall.svg';
import {getWallSettings, getWallSideOptions} from '../utils/rectangularWall.js';
import {shortcutBindings, shortcutLabels} from '../config/shortcuts.js';
import {formatShortcutBinding, normalizeShortcutBinding} from '../utils/shortcuts.js';
import {getShortestAgvPath, parseAgvRouteSequence} from '../utils/agvNetwork.js';
import {getComponentLabel} from '../utils/componentLabel.js';
import systemInputIcon from '../assets/icons/systemInput.svg';
import dialogIcon from '../assets/icons/logo.svg';
import assemblyIcon from '../assets/icons/assemblyWorkstation.svg';
import disassemblyIcon from '../assets/icons/disassemblyWorkstation.svg';
import connectionIcon from '../assets/icons/connectionLine.svg';
import canvasIcon from '../assets/icons/canvas.svg';
import triangleIcon from '../assets/icons/triangularObstacle.svg';
import {PART_COLORS, INPUT_RULE_DEFAULT_DIMENSIONS, getInputType, getInputRuleCategory, getInputRuleProbabilities, getInputRuleValidationMessage, parseGenerationInterval, formatGenerationInterval} from '../utils/inputRules.js';
import {CONTAINER_TYPES, getAssemblyRecipeError} from '../utils/assemblyRecipes.js';
import {getDisassemblyRecipeError} from '../utils/disassemblyRecipes.js';
import {getCanvasSizeError} from '../utils/canvasBoundary.js';
import {formatTriangleValue, solveTriangle, TRIANGLE_FIELDS} from '../utils/triangleObstacle.js';

defineOptions({inheritAttrs: false});
const props = defineProps({
    item: {type: Object, default: null},
    dialogType: {type: String, required: true},
    assemblyRecipe: {type: Object, default: null},
    assemblyMode: {type: String, default: 'parts'},
    assemblyPackingType: {type: String, default: 'Workpiece'},
    disassemblyRecipe: {type: Object, default: null},
    disassemblyMode: {type: String, default: 'parts'},
    connectionCorner: {type: Object, default: null},
    connectionSegment: {type: Object, default: null},
    canvasSize: {type: Object, default: null},
    minimumCanvasSize: {type: Object, default: undefined},
    validateTriangle: {type: Function, default: null},
    validateWallExits: {type: Function, default: null},
    title: {type: String, default: ''},
    icon: {type: String, default: undefined},
    defaultWidth: {type: Number, default: undefined},
    defaultHeight: {type: Number, default: undefined},
    centered: Boolean,
    bindings: {type: Object, default: null},
    saveError: {type: String, default: ''},
    routeEditor: {type: Object, default: null},
});
const emit = defineEmits(['close', 'save', 'discard', 'keydown']);
const isWallExitEditor = computed(() => props.dialogType === 'wall-exits');
const isShortcutEditor = computed(() => props.dialogType === 'shortcut-settings');
const isExitPrompt = computed(() => props.dialogType === 'exit-prompt');
const isAgvRouteEditor = computed(() => props.dialogType === 'agv-route');
const inputType = computed(() => getInputType(props.item));
// 第一层区分控件类型，第二层区分该控件的弹窗用途。
const dialogDefinitions = {
    systemInput: {
        'input-rule': {
            icon: systemInputIcon,
            dataField: 'inputRuleRows',
        },
    },
};
const dialogDefinition = computed(() => dialogDefinitions[props.item?.type]?.[props.dialogType]);
const isAssemblyEditor = computed(() => props.item?.type === 'assemblyWorkstation' && props.dialogType === 'assembly-recipe');
const isDisassemblyEditor = computed(() => props.item?.type === 'disassemblyWorkstation' && props.dialogType === 'disassembly-recipe');
const isBomEditor = computed(() => isAssemblyEditor.value || isDisassemblyEditor.value);
const isConnectionRadiusEditor = computed(() => props.dialogType === 'connection-radius' &&
    (props.item?.type === 'connectionLine' || props.item?.type === 'AGVpath'));
const isFiniteCanvasEditor = computed(() => props.dialogType === 'finite-canvas');
const isTriangleEditor = computed(() => props.dialogType === 'triangle-definition');
const triangleDraft = reactive({});
const triangleSolution = computed(() => solveTriangle(triangleDraft));
const triangleError = computed(() => triangleSolution.value.error ||
    (triangleSolution.value.vertices && props.validateTriangle?.(triangleSolution.value.vertices)));

function saveTriangleDefinition() {
    if (!triangleSolution.value.vertices || triangleError.value) return;
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, triangleVertices: triangleSolution.value.vertices});
}
const initialNumericInput = ref(null);
const isConnectionSegmentEditor = computed(() => props.dialogType === 'connection-segment');
const roundRouteParameter = value => Number.isFinite(value) ? Number(value.toFixed(2)) : value;
const segmentDraft = reactive({length: roundRouteParameter(props.connectionSegment?.length) ?? '', angle: roundRouteParameter(props.connectionSegment?.angle) ?? ''});
const segmentValid = computed(() => !!props.connectionSegment && Number.isFinite(segmentDraft.length) && segmentDraft.length >= 0 &&
    Number.isFinite(segmentDraft.angle) && Math.abs(segmentDraft.angle) <= 360);
function saveConnectionSegment() {
    if (!segmentValid.value) return;
    emit('save', {itemId: props.item.id, dialogType: props.dialogType,
        properties: {connectionSegment: {index: props.connectionSegment.index,
            length: roundRouteParameter(segmentDraft.length), angle: roundRouteParameter(segmentDraft.angle)}}});
}
const radiusMaximum = computed(() => Math.floor((props.connectionCorner?.maxRadius ?? 0) * 100) / 100);
const radiusDraft = ref(props.connectionCorner ? Math.min(roundRouteParameter(props.connectionCorner.radius), radiusMaximum.value) : '');
const radiusValid = computed(() => Number.isFinite(radiusDraft.value) && radiusDraft.value >= 0 &&
    radiusDraft.value <= radiusMaximum.value);

function saveConnectionRadius() {
    if (!radiusValid.value) return;
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, radius: roundRouteParameter(radiusDraft.value)});
}

const canvasSizeDraft = reactive({length: props.canvasSize?.length ?? '', width: props.canvasSize?.width ?? ''});
const canvasSizeError = computed(() => getCanvasSizeError(canvasSizeDraft, props.minimumCanvasSize));

function saveCanvasSize() {
    if (canvasSizeError.value) return;
    emit('save', {dialogType: props.dialogType, canvasSize: {...canvasSizeDraft}});
}

const activeDialogIcon = computed(() => {
    if (props.icon) return props.icon;
    if (isWallExitEditor.value) return wallIcon;
    if (isTriangleEditor.value) return triangleIcon;
    if (isFiniteCanvasEditor.value) return canvasIcon;
    if (isConnectionSegmentEditor.value || isConnectionRadiusEditor.value) {
        return props.item?.type === 'connectionLine' ? connectionIcon : props.item?.icon || connectionIcon;
    }
    if (isDisassemblyEditor.value) return disassemblyIcon;
    if (isAssemblyEditor.value) return assemblyIcon;
    return dialogDefinition.value?.icon || dialogIcon;
});
const originalRecipe = isDisassemblyEditor.value ? props.disassemblyRecipe : props.assemblyRecipe;
const durationField = isDisassemblyEditor.value ? 'disassemblyTime' : 'assemblyTime';
const dialogTitle = computed(() => {
    if (props.title) return props.title;
    if (isConnectionSegmentEditor.value || isConnectionRadiusEditor.value) {
        const row = isConnectionSegmentEditor.value ? props.connectionSegment : props.connectionCorner;
        const sequence = row ? row.index * 2 + (isConnectionSegmentEditor.value ? 1 : 2) : null;
        return `${getComponentLabel(props.item)}${sequence === null ? '' : ` · 序号${sequence}`} · 参数设置`;
    }
    if (isShortcutEditor.value) return '快捷键设置';
    if (isExitPrompt.value) return '退出提示';
    if (isAgvRouteEditor.value) return '新增AGV路线';
    if (isWallExitEditor.value) return getComponentLabel(props.item) + ' · 编辑出口';
    if (isTriangleEditor.value) return `${getComponentLabel(props.item)} · 定义三角形`;
    if (isFiniteCanvasEditor.value) return '有限画布';
    if (isBomEditor.value) {
        const title = isDisassemblyEditor.value ? '拆卸 BOM 清单' : 'BOM清单';
        return `${title} · ${originalRecipe ? '编辑行' : '增加行'}`;
    }
    return getComponentLabel(props.item) + (dialogDefinition.value ? `产生的 ${inputType.value} 类别及相对比例` : '设置');
});
const bomObjectLabel = computed(() => {
    if (isDisassemblyEditor.value) return props.disassemblyMode === 'container' ? '容器' : '部件';
    return props.assemblyMode === 'container' ? '容器' : '装配件';
});
const materialLabel = computed(() => isDisassemblyEditor.value ? '零件' : '工件');
const materialTypeLabel = computed(() => isDisassemblyEditor.value ? '零件类型' : '工件类别');
const recipeDraft = reactive({
    productType: originalRecipe?.productType ?? '',
    name: originalRecipe?.name ?? '',
    ...(isAssemblyEditor.value ? {
        packingType: props.assemblyPackingType ?? 'Workpiece',
        fillColor: originalRecipe?.fillColor ?? '#000000',
    } : {}),
    [durationField]: isBomEditor.value ? formatGenerationInterval(originalRecipe?.[durationField] ?? 300) : '',
    setupTime: isBomEditor.value ? formatGenerationInterval(originalRecipe?.setupTime ?? 0) : '',
    materials: originalRecipe?.materials?.map(row => ({...row})) ?? [],
});
const selectedMaterialRow = ref(null);
const normalizedRecipe = computed(() => ({
    ...recipeDraft,
    productType: recipeDraft.productType.trim(),
    name: recipeDraft.name.trim(),
    [durationField]: parseGenerationInterval(recipeDraft[durationField], {allowZero: true}),
    setupTime: parseGenerationInterval(recipeDraft.setupTime, {allowZero: true}),
    materials: recipeDraft.materials.map(row => ({...row, partType: row.partType.trim(), name: row.name.trim()})),
}));
const bomError = computed(() => isDisassemblyEditor.value
    ? getDisassemblyRecipeError(normalizedRecipe.value, {allowEmpty: props.disassemblyMode === 'container'})
    : getAssemblyRecipeError(normalizedRecipe.value));

function formatBomDuration(field) {
    const seconds = parseGenerationInterval(recipeDraft[field], {allowZero: true});
    if (Number.isFinite(seconds)) recipeDraft[field] = formatGenerationInterval(seconds);
}

function addMaterialRow() {
    const row = {partType: '', quantity: '', name: ''};
    if (isDisassemblyEditor.value) row.fillColor = '#000000';
    recipeDraft.materials.push(row);
    selectedMaterialRow.value = recipeDraft.materials.length - 1;
}

function deleteMaterialRow() {
    if (selectedMaterialRow.value === null) return;
    recipeDraft.materials.splice(selectedMaterialRow.value, 1);
    selectedMaterialRow.value = null;
}

function saveBomRecipe() {
    if (!isBomEditor.value || bomError.value) return;
    const field = isDisassemblyEditor.value ? 'disassemblyRecipe' : 'assemblyRecipe';
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, [field]: normalizedRecipe.value});
}

// 输入规则窗口的草稿，仅在保存时写回对应控件。
const rows = ref([]);
const selectedRow = ref(null);
let nextColorIndex = 0;
watch(() => [props.item?.id, props.item?.type, props.dialogType], () => {
    const savedRows = props.item?.[dialogDefinition.value?.dataField];
    rows.value = Array.isArray(savedRows) ? savedRows.map(({entityType, ...row}, index) => ({
        ...row,
        partType: getInputRuleCategory({...row, entityType}) ?? '',
        name: row.name ?? '',
        length: row.length ?? INPUT_RULE_DEFAULT_DIMENSIONS.length,
        width: row.width ?? INPUT_RULE_DEFAULT_DIMENSIONS.width,
        fillColor: row.fillColor ?? PART_COLORS[index % PART_COLORS.length],
        relativeWeight: row.relativeWeight ?? 100,
    })) : [];
    nextColorIndex = rows.value.length;
    selectedRow.value = null;
}, {immediate: true});

const validationMessage = computed(() => getInputRuleValidationMessage(rows.value));
const probabilities = computed(() => validationMessage.value ? [] : getInputRuleProbabilities(rows.value));

function formatProbability(index) {
    const probability = probabilities.value[index];
    return probability === undefined ? '—' : `${Number((probability * 100).toFixed(2))}%`;
}

function openColorPicker(event) {
    event.currentTarget.showPicker();
}

function saveDialog() {
    if (!dialogDefinition.value || validationMessage.value) return;
    emit('save', {
        itemId: props.item.id,
        dialogType: props.dialogType,
        properties: {
            [dialogDefinition.value.dataField]: rows.value.map(row => ({
                ...row, partType: row.partType.trim(), name: row.name.trim(),
            })),
        },
    });
}
const columns = computed(() => [
    {key: 'partType', label: `${inputType.value}类别`},
    {key: 'name', label: `${inputType.value}名称`},
    {key: 'length', label: '实际长度', title: '单位：毫米（mm）'},
    {key: 'width', label: '实际宽度', title: '单位：毫米（mm）'},
    {key: 'fillColor', label: '填充色'},
    {key: 'relativeWeight', label: '相对比例值'}
]);

function addRow() {
    rows.value.push({
        partType: inputType.value,
        name: '',
        ...INPUT_RULE_DEFAULT_DIMENSIONS,
        fillColor: PART_COLORS[nextColorIndex % PART_COLORS.length],
        relativeWeight: 100,
    });
    nextColorIndex++;
    selectedRow.value = rows.value.length - 1;
}

function deleteRow() {
    if (selectedRow.value === null) return;
    rows.value.splice(selectedRow.value, 1);
    selectedRow.value = rows.value.length ? Math.min(selectedRow.value, rows.value.length - 1) : null;
}

function clearRows() {
    rows.value = [];
    selectedRow.value = null;
    nextColorIndex = 0;
}

// 矩形墙出口
const wallRows = ref(isWallExitEditor.value ? getWallSettings(props.item).wallExits.map(exit => ({...exit})) : []);
const selectedWallRow = ref(null);
const wallValidationError = computed(() => props.validateWallExits?.(wallRows.value));

function addWallRow() {
    wallRows.value.push({side: '', width: '', reference: '', distance: ''});
    selectedWallRow.value = wallRows.value.length - 1;
}

function removeWallRow() {
    if (selectedWallRow.value === null) return;
    wallRows.value.splice(selectedWallRow.value, 1);
    selectedWallRow.value = wallRows.value.length ? Math.min(selectedWallRow.value, wallRows.value.length - 1) : null;
}

function saveWallExits() {
    if (wallValidationError.value) return;
    emit('save', {itemId: props.item.id, dialogType: 'wall-exits', wallExits: wallRows.value});
}

// 快捷键设置
const draft = ref({...props.bindings});
const recordingId = ref(null);
const recordingError = ref('');

function stopRecording() {
    recordingId.value = null;
    recordingError.value = '';
}

function toggleRecording(id) {
    const alreadyRecording = recordingId.value === id;
    stopRecording();
    if (!alreadyRecording) recordingId.value = id;
}

function setBinding(binding) {
    const id = recordingId.value;
    const label = formatShortcutBinding(binding);
    const conflict = Object.entries(draft.value).find(([otherId, other]) =>
        otherId !== id && formatShortcutBinding(other) === label);
    if (conflict) {
        recordingError.value = `${label}已绑定到「${shortcutLabels[conflict[0]]}」。`;
        return;
    }
    draft.value[id] = binding;
    stopRecording();
}

function recordKey(event) {
    if (recordingId.value === null || event.key === 'Tab' || event.isComposing) return;
    event.preventDefault();
    if (event.key === 'Escape') {
        stopRecording();
        return;
    }
    if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    const binding = normalizeShortcutBinding(event);
    if (binding) setBinding(binding);
    else recordingError.value = '请使用字符键、功能键或鼠标侧键。';
}

function preventSideNavigation(event) {
    if (event.button === 3 || event.button === 4) event.preventDefault();
}

function recordMouse(event) {
    preventSideNavigation(event);
    if (recordingId.value === null) return;
    const binding = normalizeShortcutBinding(event);
    if (binding) setBinding(binding);
}

function restoreDefaults() {
    draft.value = {...shortcutBindings};
    stopRecording();
}

// AGV 自定义路线
const routeFormId = useId();
const routeDraft = reactive({name: '', fromId: '', toId: '', sequence: ''});
const routeError = ref('');
const routeEndpointLabel = id => props.routeEditor?.labels.get(id) ?? id;

function saveCustomRoute() {
    const {network, labels, shortest, customRoutes} = props.routeEditor;
    const {fromId, toId, sequence} = routeDraft;
    const name = routeDraft.name.trim();
    if (!name || customRoutes.some(route => route.name === name)) {
        routeError.value = name ? '该路线编号已存在。' : '请输入 AGV 路线编号。';
        return;
    }
    if (!fromId || !toId || fromId === toId || !network.outgoing.has(fromId) || !network.incoming.has(toId)) {
        routeError.value = '请选择两个不同的端点。';
        return;
    }
    const pathIds = sequence.trim() ? parseAgvRouteSequence(network, labels, fromId, toId, sequence)
        : getShortestAgvPath(shortest, fromId, toId);
    if (!pathIds) {
        routeError.value = sequence.trim() ? '请按行驶方向填写连续的端点和 AGV 线段。' : '起点无法沿现有 AGV 线段到达终点。';
        return;
    }
    emit('save', {name, fromId, toId, pathIds});
}

// 浮动窗口位置、尺寸和层级
const editorSizes = {
    'triangle-definition': [560, 370],
    'connection-radius': [440, 260],
    'connection-segment': [440, 300],
    'finite-canvas': [440, 260],
    'wall-exits': [680, 420],
    'shortcut-settings': [480, 260],
    'agv-route': [520, 350],
    'exit-prompt': [420, 180],
};
const [editorWidth, editorHeight] = editorSizes[props.dialogType] ?? [920, 560];
const defaultWidth = props.defaultWidth ?? editorWidth;
const defaultHeight = props.defaultHeight ?? editorHeight;
const dialog = ref(null);
const titleId = useId();
const layer = ref(topDialogLayer);

const bounds = reactive({
    left: Math.max(8, (window.innerWidth - defaultWidth) / 2),
    top: props.centered ? Math.max(8, (window.innerHeight - defaultHeight) / 2)
        : Math.min(120, Math.max(8, window.innerHeight - defaultHeight - 8)),
    width: Math.min(defaultWidth, window.innerWidth - 16),
    height: Math.min(defaultHeight, window.innerHeight - 16),
});
const windowStyle = computed(() => ({
    left: `${bounds.left}px`, top: `${bounds.top}px`,
    width: `${bounds.width}px`, height: `${bounds.height}px`, zIndex: layer.value,
}));
const resizeEdges = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
let interaction = null;

function bringToFront() {
    if (layer.value !== topDialogLayer) layer.value = ++topDialogLayer;
}

function handleKeyDown(event) {
    if (isShortcutEditor.value) recordKey(event);
    emit('keydown', event);
    if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        emit('close');
    }
}

function startInteraction(event, mode) {
    if (event.button !== 0) return;
    event.preventDefault();
    dialog.value.focus({preventScroll: true});
    interaction = {mode, pointerId: event.pointerId, x: event.clientX, y: event.clientY, ...bounds};
    event.currentTarget.setPointerCapture(event.pointerId);
}

function moveInteraction(event) {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    const start = interaction;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (start.mode === 'move') {
        bounds.left = Math.max(0, Math.min(window.innerWidth - bounds.width, start.left + dx));
        bounds.top = Math.max(0, Math.min(window.innerHeight - bounds.height, start.top + dy));
        return;
    }

    const minWidth = Math.min(420, start.width);
    const minHeight = Math.min(260, start.height);
    if (start.mode.includes('e')) {
        bounds.width = Math.max(minWidth, Math.min(window.innerWidth - start.left, start.width + dx));
    }
    if (start.mode.includes('s')) {
        bounds.height = Math.max(minHeight, Math.min(window.innerHeight - start.top, start.height + dy));
    }
    if (start.mode.includes('w')) {
        bounds.left = Math.max(0, Math.min(start.left + start.width - minWidth, start.left + dx));
        bounds.width = start.left + start.width - bounds.left;
    }
    if (start.mode.includes('n')) {
        bounds.top = Math.max(0, Math.min(start.top + start.height - minHeight, start.top + dy));
        bounds.height = start.top + start.height - bounds.top;
    }
}

function endInteraction(event) {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    interaction = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
    }
}

function fitToViewport() {
    interaction = null;
    bounds.width = Math.min(bounds.width, window.innerWidth);
    bounds.height = Math.min(bounds.height, window.innerHeight);
    bounds.left = Math.max(0, Math.min(bounds.left, window.innerWidth - bounds.width));
    bounds.top = Math.max(0, Math.min(bounds.top, window.innerHeight - bounds.height));
}

let previousFocus;
onMounted(() => {
    previousFocus = document.activeElement;
    layer.value = ++topDialogLayer;
    dialog.value.focus({preventScroll: true});
    window.addEventListener('resize', fitToViewport);
    initialNumericInput.value?.focus({preventScroll: true});
    initialNumericInput.value?.select();
});
onBeforeUnmount(() => {
    window.removeEventListener('resize', fitToViewport);
    if (dialog.value?.contains(document.activeElement) && previousFocus?.isConnected) {
        previousFocus.focus({preventScroll: true});
    }
});
</script>

<style scoped>
.dialog-toolbar { display: flex; justify-content: center; flex-wrap: wrap; gap: 12px; padding: 10px 8px 8px; }
.assembly-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 14px; padding: 8px 12px 12px; overflow: auto; }
.assembly-fields.disassembly-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.bom-hint { margin: 0 12px 8px; color: #c02626; }
.assembly-fields label { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.assembly-fields input, .assembly-fields select { min-width: 0; flex: 1 1 90px; height: 28px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; }
.assembly-fields input:disabled { background: #e9edf2; color: #4b5563; cursor: default; }
.assembly-fields .assembly-color {
    appearance: none;
    padding: 0;
    border-radius: 0;
    border-color: color-mix(in srgb, var(--assembly-fill) 75%, black);
    background-color: var(--assembly-fill);
    cursor: pointer;
}
.assembly-color::-webkit-color-swatch-wrapper { padding: 0; }
.assembly-color::-webkit-color-swatch { border: 0; }
.assembly-color::-moz-color-swatch { border: 0; }
.assembly-materials .editor-table { min-width: 300px; }
.table-container { flex: 1; min-height: 0; margin: 0 7px; overflow: auto; border: 2px solid #5b96ff; background: white; }
.editor-table { width: 100%; min-width: 760px; border-collapse: collapse; table-layout: fixed; }
.editor-table th, .editor-table td { height: 26px; padding: 0 6px; text-align: center; font-weight: normal; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.editor-table thead { position: sticky; top: 0; z-index: 1; background: white; }
.editor-table thead th { height: 30px; border-right: 1px solid #e9edf2; border-bottom: 1px solid #e9edf2; }
.editor-table th:last-child { width: 24%; }
.row-number { width: 40px; background: white; color: #1f2937; }
.editor-table tbody tr { cursor: default; }
.editor-table tbody tr.selected td { background: #065de8; color: white; }
.editor-table tbody tr:focus-visible { outline: 1px solid #111; outline-offset: -1px; }
.color-swatch {
    display: block;
    box-sizing: border-box;
    width: calc(100% + 12px);
    height: 42px;
    margin: 0 -6px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
}
.color-swatch::-webkit-color-swatch-wrapper { padding: 0; }
.color-swatch::-webkit-color-swatch { border: none; }
.color-swatch::-moz-color-swatch { border: none; }
.cell-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 4px;
    border: 1px solid transparent;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
}
.cell-input:focus { outline: none; border-color: #4b8dff; background: white; color: #1f2937; }
.weight-cell { display: flex; flex-direction: column; align-items: center; }
.probability { font-size: 11px; opacity: .8; }
.rule-error { margin: 6px 8px 0; color: #b91c1c; }
.numeric-dialog-form { display: grid; align-content: start; gap: 8px; flex: 1; padding: 16px 12px; overflow: auto; }
.numeric-dialog-form input { width: 100%; min-width: 0; box-sizing: border-box; padding: 5px 8px; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; }
.numeric-dialog-form p { margin: 0; overflow-wrap: anywhere; }
.canvas-size-field { display: grid; grid-template-columns: 3em minmax(0, 1fr) auto; align-items: center; gap: 8px; }
.triangle-definition { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.triangle-definition svg { width: 100%; max-width: 224px; flex: 1 1 170px; margin-inline: auto; font-size: 15px; }
.triangle-fields { flex: 1 1 220px; min-width: 0; display: grid; gap: 6px; }
.triangle-fields label { display: grid; grid-template-columns: 6em minmax(0, 1fr) 1em; align-items: center; gap: 6px; }
.triangle-fields input::placeholder { color: #556274; opacity: 1; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.floating-dialog {
    position: fixed;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    border: 1px solid #858585;
    background: #f5f5f5;
    box-shadow: 0 3px 12px #0003;
    color: #1f2937;
    font-family: inherit;
    font-size: 13px;
    outline: none;
}
.dialog-titlebar {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    gap: 8px;
    min-height: 38px;
    padding-left: 10px;
    cursor: move;
    touch-action: none;
    user-select: none;
}
.dialog-titlebar img { width: 22px; height: 22px; }
.dialog-titlebar span { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #737b87; }
.floating-dialog :deep(button) {
    min-width: 82px;
    padding: 5px 16px;
    border: 1px solid #d5d5d5;
    border-radius: 6px;
    background: #fff;
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.floating-dialog :deep(button:hover) { background: #eaf2ff; }
.floating-dialog :deep(button:focus-visible) { outline: 2px solid #4b8dff; outline-offset: 1px; }
.floating-dialog :deep(button:disabled) { opacity: .45; cursor: default; }
.floating-dialog .close-button {
    align-self: stretch;
    min-width: 42px;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    font-size: 23px;
}
.floating-dialog .close-button:hover { background: #e81123; color: white; }
.dialog-footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; padding: 12px 8px 8px; }
.floating-dialog :deep(.save-button) { border-color: #0780ff; background: #0780ff; color: white; }
.floating-dialog :deep(.save-button:hover) { background: #006ad9; }
.resize-handle { position: absolute; touch-action: none; }
.resize-n, .resize-s { left: 6px; right: 6px; height: 6px; cursor: ns-resize; }
.resize-n { top: -3px; } .resize-s { bottom: -3px; }
.resize-e, .resize-w { top: 6px; bottom: 6px; width: 6px; cursor: ew-resize; }
.resize-e { right: -3px; } .resize-w { left: -3px; }
.resize-ne, .resize-nw, .resize-se, .resize-sw { width: 10px; height: 10px; }
.resize-ne, .resize-sw { cursor: nesw-resize; }
.resize-nw, .resize-se { cursor: nwse-resize; }
.resize-ne { top: -3px; right: -3px; } .resize-nw { top: -3px; left: -3px; }
.resize-se { bottom: -3px; right: -3px; } .resize-sw { bottom: -3px; left: -3px; }
.exit-hint, .exit-error { margin: 8px; }
.exit-error { color: #b91c1c; }
.exit-table-container { flex: 1; min-height: 0; margin: 0 7px; overflow: auto; border: 2px solid #5b96ff; background: white; }
.exit-table { width: 100%; min-width: 405px; border-collapse: collapse; table-layout: fixed; }
.exit-table th, .exit-table td { padding: 4px 6px; text-align: center; font-weight: normal; border-bottom: 1px solid #e9edf2; }
.exit-table thead { position: sticky; top: 0; background: white; }
.exit-table thead th:first-child { width: 46px; }
.exit-table tr.selected { background: #dbeafe; }
.exit-table input, .exit-table select {
    width: 100%;
    min-width: 0;
    padding: 4px;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    background: white;
    font: inherit;
}
.shortcut-content { flex: 1; min-height: 0; overflow: auto; }
.shortcut-list { padding: 6px 16px; }
.shortcut-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 0; }
.command-label { flex: 1; min-width: 96px; }
.shortcut-row kbd { padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; background: #f1f5f9; color: #334155; font: inherit; }
.reset-button { margin-right: auto; }
.recording-hint, .shortcut-error { margin: 0 16px 12px; }
.recording-hint { color: #1d4ed8; }
.shortcut-error { color: #b91c1c; }
.route-editor { flex: 1; min-height: 0; overflow: auto; display: grid; align-content: start; gap: 10px; padding: 14px; }
.route-editor label { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); align-items: start; gap: 8px; }
.route-editor label span { padding-top: 5px; }
.route-editor input, .route-editor select, .route-editor textarea {
    box-sizing: border-box; width: 100%; min-width: 0; padding: 5px 7px; border: 1px solid #cbd5e1;
    border-radius: 4px; background: #fff; color: #1f2937; font: inherit;
}
.route-error { margin: 0; color: #b91c1c; }
.exit-prompt-message { flex: 1; margin: 0; padding: 22px 16px; }
</style>
