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

            <template v-else-if="isShortcutEditor">
                <div class="shortcut-content">
                    <div class="shortcut-list">
                        <div v-for="(binding, id) in draft" :key="id" class="shortcut-row">
                            <span class="command-label">{{ shortcutLabels[id] }}</span>
                            <template v-if="binding.hold">
                                <kbd>{{ modifiers[binding.hold] }}</kbd>
                                <span>+</span>
                                <kbd class="fixed-key" title="鼠标左键不可更改">鼠标左键</kbd>
                            </template>
                            <kbd v-else>{{ formatShortcutBinding(binding) }}</kbd>
                            <button type="button" :aria-pressed="recordingId === id" @click="toggleRecording(id)">
                                {{ recordingId === id ? '取消录入' : '更改' }}
                            </button>
                        </div>
                    </div>
                    <p v-if="draft[recordingId]?.hold" class="recording-hint" role="status">按下 Ctrl、Shift、Alt 或 Meta，配合鼠标左键连续摆放。按 Esc 取消录入。</p>
                    <p v-else-if="recordingId" class="recording-hint" role="status">按下键盘快捷键，或在窗口内按鼠标侧键。按 Esc 取消录入。</p>
                    <p v-if="recordingError || saveError" class="shortcut-error" role="alert">{{ recordingError || saveError }}</p>
                </div>
            </template>
            <p v-else-if="isExitPrompt" class="exit-prompt-message">数据发生了变化，是否保存？</p>

            <!-- 按控件类型和弹窗用途选择内容，后续弹窗统一在这里增加分支。 -->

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

            <footer class="dialog-footer">
                <slot v-if="$slots.footer" name="footer"/>

                <template v-else-if="isConnectionSegmentEditor">
                    <button type="submit" form="connection-segment-form" class="save-button" :disabled="!segmentValid">确定</button>
                    <button type="button" @click="emit('close')">取消</button>
                </template>
                <template v-else-if="isConnectionRadiusEditor">
                    <button type="submit" form="connection-radius-form"
                            class="save-button" :disabled="!radiusValid">确定</button>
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
import {shortcutBindings, shortcutLabels} from '../config/shortcuts.js';
import {formatShortcutBinding, modifiers, normalizeShortcutBinding} from '../utils/shortcuts.js';
import {getComponentLabel} from '../utils/componentLabel.js';
import dialogIcon from '../assets/icons/logo.svg';
import connectionIcon from '../assets/icons/connectionLine.svg';

defineOptions({inheritAttrs: false});
const props = defineProps({
    item: {type: Object, default: null},
    dialogType: {type: String, required: true},
    connectionCorner: {type: Object, default: null},
    connectionSegment: {type: Object, default: null},
    title: {type: String, default: ''},
    icon: {type: String, default: undefined},
    defaultWidth: {type: Number, default: undefined},
    defaultHeight: {type: Number, default: undefined},
    centered: Boolean,
    bindings: {type: Object, default: null},
    saveError: {type: String, default: ''},
});
const emit = defineEmits(['close', 'save', 'discard', 'keydown']);
const isShortcutEditor = computed(() => props.dialogType === 'shortcut-settings');
const isExitPrompt = computed(() => props.dialogType === 'exit-prompt');
const isConnectionRadiusEditor = computed(() => props.dialogType === 'connection-radius' &&
    (props.item?.type === 'connectionLine' || props.item?.type === 'AGVpath'));

const initialNumericInput = ref(null);

const isConnectionSegmentEditor = computed(() => props.dialogType === 'connection-segment');
const roundRouteParameter = value => Number.isFinite(value) ? Number(value.toFixed(2)) : value;
const segmentDraft = reactive({length: roundRouteParameter(props.connectionSegment?.length) ?? '', angle: roundRouteParameter(props.connectionSegment?.angle) ?? ''});
const segmentValid = computed(() => !!props.connectionSegment && Number.isFinite(segmentDraft.length) && segmentDraft.length >= 0 &&
    Number.isFinite(segmentDraft.angle) && Math.abs(segmentDraft.angle) <= 360);
function saveConnectionSegment() {
    if (!segmentValid.value) return;
    const connectionSegment = {index: props.connectionSegment.index};
    for (const key of ['length', 'angle']) {
        const value = roundRouteParameter(segmentDraft[key]);
        if (value !== roundRouteParameter(props.connectionSegment[key])) connectionSegment[key] = value;
    }
    if (connectionSegment.length === undefined && connectionSegment.angle === undefined) {
        emit('close');
        return;
    }
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, properties: {connectionSegment}});
}
const radiusMaximum = computed(() => Math.floor((props.connectionCorner?.maxRadius ?? 0) * 100) / 100);
const radiusDraft = ref(props.connectionCorner ? Math.min(roundRouteParameter(props.connectionCorner.radius), radiusMaximum.value) : '');
const radiusValid = computed(() => Number.isFinite(radiusDraft.value) && radiusDraft.value >= 0 &&
    radiusDraft.value <= radiusMaximum.value);

function saveConnectionRadius() {
    if (!radiusValid.value) return;
    emit('save', {itemId: props.item.id, dialogType: props.dialogType, radius: roundRouteParameter(radiusDraft.value)});
}

const activeDialogIcon = computed(() => {
    if (props.icon) return props.icon;

    if (isConnectionSegmentEditor.value || isConnectionRadiusEditor.value) {
        return props.item?.type === 'connectionLine' ? connectionIcon : props.item?.icon || connectionIcon;
    }
    return dialogIcon;
});
const dialogTitle = computed(() => {
    if (props.title) return props.title;
    if (isConnectionSegmentEditor.value || isConnectionRadiusEditor.value) {
        const row = isConnectionSegmentEditor.value ? props.connectionSegment : props.connectionCorner;
        const sequence = row ? row.index * 2 + (isConnectionSegmentEditor.value ? 1 : 2) : null;
        return `${getComponentLabel(props.item)}${sequence === null ? '' : ` · 序号${sequence}`} · 参数设置`;
    }
    if (isShortcutEditor.value) return '快捷键设置';
    if (isExitPrompt.value) return '退出提示';

    return props.item ? getComponentLabel(props.item) + '设置' : '设置';
});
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
    if (draft.value[recordingId.value].hold) {
        const hold = {Control: 'ctrlKey', Shift: 'shiftKey', Alt: 'altKey', Meta: 'metaKey'}[event.key];
        if (hold && !event.repeat) setBinding({hold});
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
    if (recordingId.value === null || draft.value[recordingId.value].hold) return;
    const binding = normalizeShortcutBinding(event);
    if (binding) setBinding(binding);
}

function restoreDefaults() {
    draft.value = {...shortcutBindings};
    stopRecording();
}

// AGV 自定义路线
// 浮动窗口位置、尺寸和层级
const editorSizes = {
    'connection-radius': [440, 260],
    'connection-segment': [440, 300],
    'shortcut-settings': [480, 260],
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
.numeric-dialog-form { display: grid; align-content: start; gap: 8px; flex: 1; padding: 16px 12px; overflow: auto; }
.numeric-dialog-form input { width: 100%; min-width: 0; box-sizing: border-box; padding: 5px 8px; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; }
.numeric-dialog-form p { margin: 0; overflow-wrap: anywhere; }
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
.exit-hint { margin: 8px; }
.shortcut-content { flex: 1; min-height: 0; overflow: auto; }
.shortcut-list { padding: 6px 16px; }
.shortcut-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 0; }
.command-label { flex: 1; min-width: 96px; }
.shortcut-row kbd { padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; background: #f1f5f9; color: #334155; font: inherit; }
.shortcut-row .fixed-key { background: #e2e8f0; color: #64748b; box-shadow: inset 0 1px 3px #0f172a1a; }
.reset-button { margin-right: auto; }
.recording-hint, .shortcut-error { margin: 0 16px 12px; }
.recording-hint { color: #1d4ed8; }
.shortcut-error { color: #b91c1c; }
.exit-prompt-message { flex: 1; margin: 0; padding: 22px 16px; }
</style>
