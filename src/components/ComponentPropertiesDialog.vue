<template>
    <Dialog dialog-type="component-properties" :title="getComponentLabel(item) + (isDirty ? ' *' : '')" :icon="item.icon"
                    :default-width="['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type) ? 680 : 1040" :default-height="['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type) ? 620 : 460" @close="requestClose()" @keydown="blurFieldOnEscape">
        <div class="component-properties-tabs" role="tablist" aria-label="组件属性">
            <button v-for="(tab, index) in tabs" :key="tab.id" :id="`${tabGroup}-${tab.id}-tab`"
                    class="component-properties-tab" type="button" role="tab"
                    :tabindex="activeTab === tab.id ? 0 : -1" :aria-selected="activeTab === tab.id"
                    :aria-controls="`${tabGroup}-${tab.id}-panel`"
                    @click="activeTab = tab.id" @keydown="moveTabFocus($event, index)">{{ tab.label }}</button>
        </div>
        <div v-show="['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type) || activeTab === 'basic'" :id="`${tabGroup}-${activeTab}-panel`" class="component-properties-page"
             role="tabpanel" :aria-labelledby="`${tabGroup}-${activeTab}-tab`" tabindex="0">
            <div class="process-properties component-properties-form" :class="{'input-component-form': ['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type), 'equipment-component-form': ['workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type)}">
                <div class="prop-section" :class="{'centered-logistics-fields': ['node', 'AGVpath'].includes(item.type)}">
                    <AgvPathProperties v-if="item.type === 'AGVpath'" v-show="activeTab === 'basic'" :selected-item="item" :placed-components="placedComponents"
                        @update-component-properties="emit('edit-basic', $event)" @open-dialog="emit('open-dialog', $event)"/>
                    <StationComponentProperties v-if="item.type === 'node'" v-show="activeTab === 'basic'" :item="item"
                        @change="emit('edit-basic', {id: item.id, ...$event})"/>
                    <InputComponentProperties v-if="item.type === 'systemInput'" v-show="activeTab === 'basic'" :item="item"
                        @change="emit('edit-basic', {id: item.id, ...$event})"
                        @edit-rules="emit('open-dialog', {itemId: item.id, dialogType: 'input-rule'})"/>
                    <div v-if="['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type)" v-show="activeTab === 'info'" class="basic-information">
                        <div class="information-row"><span class="information-label">名称</span><span>{{ getComponentLabel(item) }}</span></div>
                        <div class="information-row"><span class="information-label">类型</span><span>{{ item.type === 'node' ? '站点' : item.type }}</span></div>
                        <div v-if="item.type !== 'AGVpath'" class="information-row">
                            <label class="information-label" :for="`${tabGroup}-shadow`">阴影颜色</label>
                            <div class="information-color"><input :id="`${tabGroup}-shadow`" type="color" :value="shadowColor"
                                @input="emit('edit-basic', {id: item.id, shadowColor: $event.target.value})"/><span>{{ shadowColor }}</span></div>
                        </div>
                        <div v-for="axis in (['node', 'AGVpath'].includes(item.type) ? [] : ['x', 'y'])" :key="axis" class="information-row">
                            <label class="information-label" :for="`${tabGroup}-coordinate-${axis}`">{{ axis.toUpperCase() }} 坐标</label>
                            <input :id="`${tabGroup}-coordinate-${axis}`" class="information-coordinate" type="number" step="0.01"
                                :value="Number(getComponentCenter(item)[axis].toFixed(2))"
                                @change="changeCenterCoordinate(axis, $event)" @blur="changeCenterCoordinate(axis, $event)"
                                @keydown.enter.prevent="$event.target.blur()"/>
                            <span>m</span>
                        </div>
                    </div>

                    <InputComponentProperties v-show="activeTab === 'basic'" v-if="['workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(item.type)" :item="item" :components="placedComponents" @pending-editor="localPendingEditor = $event" @change="emit('edit-basic', {id: item.id, ...$event})"/>


                </div>
            </div>
        </div>

        <p v-if="saveError" class="properties-save-error" role="status">{{ saveError }}</p>
        <template #footer>
            <button type="button" class="save-button" @click="saveChanges(true)">确定</button>
            <button type="button" @click="saveChanges(false)">应用</button>
            <button type="button" @click="requestClose()">关闭</button>
        </template>
    </Dialog>
    <Dialog v-if="exitPrompt" dialog-type="exit-prompt" centered
            @close="cancelClose" @save="saveChanges(true)" @discard="closeWindow"/>

</template>

<script setup>
import {computed, nextTick, ref, useId, watch} from 'vue';
import Dialog from './Dialog.vue';
import InputComponentProperties from './InputComponentProperties.vue';
import StationComponentProperties from './StationComponentProperties.vue';
import AgvPathProperties from './AgvPathProperties.vue';
import {getComponentCenter, getStationType} from '../utils/stations.js';
import {getDefaultShadowColor} from '../utils/componentAppearance.js';
import {getComponentLabel} from '../utils/componentLabel.js';
import {parseGenerationInterval, formatGenerationInterval, WORKSTATION_PROPERTY_DEFAULTS, PARALLEL_WORKSTATION_PROPERTY_DEFAULTS, isValidWorkstationProperty, isValidParallelWorkstationProperty} from "../utils/workstationProperties.js";

const props = defineProps({
    item: {type: Object, required: true},
    placedComponents: {type: Array, default: () => []},
    hasBasicChanges: Boolean,
    hasPendingEditor: Boolean,
    applyDraft: {type: Function, required: true},
});
const emit = defineEmits(['close', 'edit-basic', 'open-dialog']);
const shadowColor = computed(() => props.item.shadowColor || (props.item.type === 'node' ? getStationType(props.item).fill : getDefaultShadowColor(props.item.type)));
const tabs = computed(() => ['AGVpath', 'node', 'systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(props.item.type) ? [
    {id: 'basic', label: props.item.type === 'AGVpath' ? 'AGV路径属性' : props.item.type === 'node' ? '站点属性' : props.item.type === 'disassemblyWorkstation' ? '拆卸站属性' : props.item.type === 'assemblyWorkstation' ? '装配站属性' : props.item.type === 'buffer' ? '缓冲区属性' : '输入属性'},
    {id: 'info', label: '基本信息'},
] : [{id: 'basic', label: `${props.item.name || getComponentLabel(props.item)}属性`}]);
const tabGroup = useId();
const activeTab = ref('basic');
function changeCenterCoordinate(axis, event) {
    const raw = event.target.value.trim();
    const value = Number(raw);
    const current = Number(getComponentCenter(props.item)[axis].toFixed(2));
    if (raw === '' || !Number.isFinite(value)) {
        event.target.value = String(current);
        return;
    }
    const rounded = Number(value.toFixed(2));
    event.target.value = String(rounded);
    if (rounded !== current) emit('edit-basic', {id: props.item.id, [axis === 'x' ? 'centerX' : 'centerY']: rounded});
}
const isDirty = computed(() => props.hasBasicChanges);
const saveError = ref('');
const exitPrompt = ref(false);
const localPendingEditor = ref(false);
const pendingEditor = computed(() => props.hasPendingEditor || localPendingEditor.value);
let afterClose;

watch(pendingEditor, pending => { if (!pending) saveError.value = ''; });

function blurFieldOnEscape(event) {
    if (event.key === 'Escape' && event.target?.matches?.('input, select, textarea')) event.target.blur();
}

async function requestClose(next) {
    await nextTick();
    if (exitPrompt.value) return;
    if (pendingEditor.value) {
        saveError.value = '请先完成或关闭当前子窗口。';
        return;
    }
    afterClose = next;
    if (isDirty.value) exitPrompt.value = true;
    else closeWindow();
}

function closeWindow() {
    exitPrompt.value = false;
    emit('close');
    afterClose?.();
    afterClose = undefined;
}

defineExpose({requestClose});

function cancelClose() {
    exitPrompt.value = false;
    afterClose = undefined;
}

function saveChanges(closeAfterSave) {
    if (pendingEditor.value) {
        saveError.value = '请先完成或关闭当前子窗口。';
        return;
    }
    const result = props.applyDraft();
    saveError.value = result.error ?? '';
    exitPrompt.value = false;
    if (saveError.value) {
        if (result.tab) activeTab.value = result.tab;
        afterClose = undefined;
        return;
    }
    if (closeAfterSave) closeWindow();
}

const workstationTimeProperties = [
    {field: 'processingTime', label: '加工时长'},
    {field: 'setupTime', label: '准备时长'},
];
const workstationProperties = computed(() => Object.fromEntries(
    Object.entries(WORKSTATION_PROPERTY_DEFAULTS).map(([field, defaultValue]) =>
        [field, props.item?.[field] ?? defaultValue]),
));
const parallelWorkstationProperties = computed(() => Object.fromEntries(
    Object.entries(PARALLEL_WORKSTATION_PROPERTY_DEFAULTS).map(([field, defaultValue]) =>
        [field, props.item?.[field] ?? defaultValue]),
));
const handleEquipmentCountChange = (event) => {
    const item = props.item;
    if (item?.type !== 'parallelWorkstation') return;
    const raw = event.target.value.trim();
    const count = raw === '' ? NaN : Number(raw);
    if (!isValidParallelWorkstationProperty('equipmentCount', count)) {
        event.target.value = String(parallelWorkstationProperties.value.equipmentCount);
        return;
    }
    event.target.value = String(count);
    if (count !== parallelWorkstationProperties.value.equipmentCount) {
        emit('edit-basic', {id: item.id, equipmentCount: count});
    }
};
const handleWorkstationTimeChange = (field, event) => {
    const item = props.item;
    if (item?.type !== 'workstation' && item?.type !== 'parallelWorkstation') return;
    const seconds = parseGenerationInterval(event.target.value, {allowZero: true});
    if (!isValidWorkstationProperty(field, seconds)) {
        event.target.value = formatGenerationInterval(workstationProperties.value[field]);
        return;
    }
    event.target.value = formatGenerationInterval(seconds);
    if (seconds !== workstationProperties.value[field]) {
        emit('edit-basic', {id: item.id, [field]: seconds});
    }
};
function moveTabFocus(event, index) {
    const next = {
        ArrowLeft: (index + tabs.value.length - 1) % tabs.value.length,
        ArrowRight: (index + 1) % tabs.value.length,
        Home: 0,
        End: tabs.value.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activeTab.value = tabs.value[next].id;
    document.getElementById(`${tabGroup}-${activeTab.value}-tab`)?.focus();
}
</script>

<style scoped>
.component-properties-form .centered-logistics-fields { box-sizing: border-box; width: 100%; max-width: 560px; min-width: 520px; margin-inline: auto; }
.component-properties-form.equipment-component-form { max-width: 640px; margin-inline: auto; }
.basic-information { display: grid; gap: 14px; min-width: 520px; padding: 8px 0; font-size: 13px; color: #374151; }
.information-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; }
.information-label { text-align: right; color: #6b7280; white-space: nowrap; }
.information-coordinate { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 3px; font: inherit; color: #1f2937; }
.information-color { display: flex; gap: 8px; align-items: center; }
.information-color input { box-sizing: border-box; width: 34px; height: 28px; padding: 1px; border: 1px solid #d1d5db; border-radius: 3px; background: white; }
.component-properties-tabs {
    display: flex;
    flex: 0 0 auto;
    gap: 8px;
    padding: 10px 12px;
    overflow-x: auto;
    min-width: 0;
}
.component-properties-tabs .component-properties-tab {
    flex: 0 0 auto;
    padding: 7px 14px;
    white-space: nowrap;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    background: #fff;
}
.component-properties-tabs .component-properties-tab:hover { background: #eef4ff; }
.component-properties-tabs .component-properties-tab[aria-selected='true'] {
    border-color: #0780ff;
    background: #eaf2ff;
    color: #1d4ed8;
}
.component-properties-page { flex: 1; width: 100%; min-width: 0; min-height: 0; overflow: hidden; }
.component-properties-form { max-width: 560px; }
.input-component-form { box-sizing: border-box; max-width: none; width: 100%; }
.properties-save-error { margin: 8px 14px 0; color: #b91c1c; }
.process-properties { box-sizing: border-box; height: 100%; min-width: 0; overflow: auto; padding: 16px; scrollbar-width: thin; scrollbar-color: #94a3b8 #f1f5f9; }
.process-properties::-webkit-scrollbar { width: 8px; height: 8px; }
.process-properties::-webkit-scrollbar-thumb { background: #94a3b8; border: 2px solid #f1f5f9; border-radius: 6px; }
.process-properties::-webkit-scrollbar-track { background: #f1f5f9; }
.input-settings { display: flex; flex-direction: column; gap: 10px; }
.prop-row.input-property-row { display: grid; }
.input-property-row { grid-template-columns: 96px minmax(0, 1fr) 28px 54px; gap: 6px; }
.input-property-row .property-input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; background: white; }
.input-property-row .property-input:focus { outline: 2px solid #93c5fd; outline-offset: 1px; }
.input-property-row .property-input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }

.prop-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.property-input {
    width: 72px;
    padding: 4px 6px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    font-size: 13px;
    color: #1f2937;
}

.property-unit { color: #6b7280; font-size: 12px; }
.section-title {
    font-size: 13px;
    font-weight: 600;
    color: #1f2937;
    padding-bottom: 6px;
    border-bottom: 1px solid #e5e7eb;
    user-select: none;
}

.prop-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
}

.prop-key {
    flex: 0 0 auto;
    min-width: 60px;
    color: #6b7280;
    user-select: none;
    white-space: nowrap;
}
</style>
