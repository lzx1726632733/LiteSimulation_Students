<template>
    <Dialog dialog-type="component-properties" :title="getComponentLabel(item) + (isDirty ? ' *' : '')" :icon="item.icon"
                    :default-width="definition.dialogSize?.width ?? 680" :default-height="definition.dialogSize?.height ?? 620"
                    @close="requestClose()" @keydown="blurFieldOnEscape">
        <div class="component-properties-tabs" role="tablist" aria-label="组件属性">
            <button v-for="(tab, index) in tabs" :key="tab.id" :id="`${tabGroup}-${tab.id}-tab`"
                    class="component-properties-tab" type="button" role="tab"
                    :tabindex="activeTab === tab.id ? 0 : -1" :aria-selected="activeTab === tab.id"
                    :aria-controls="`${tabGroup}-${tab.id}-panel`"
                    @click="activeTab = tab.id" @keydown="moveTabFocus($event, index)">{{ tab.label }}</button>
        </div>
        <div :id="`${tabGroup}-${activeTab}-panel`" class="component-properties-page"
             role="tabpanel" :aria-labelledby="`${tabGroup}-${activeTab}-tab`" tabindex="0">
            <div class="process-properties">
                <PropertyRenderer v-for="group in tabs" :key="group.id" v-show="group.id === activeTab"
                    :class="{'component-properties-form': !definition.dialogSize}"
                    :item="item" :components="placedComponents" :group="group"
                    @change="emit('edit-basic', {id: item.id, ...$event})" @open-dialog="emit('open-dialog', $event)"
                    @pending-editor="localPendingEditor = $event" @sketch-change="pendingSketch = $event ? group.id : null"/>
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
import PropertyRenderer from './properties/PropertyRenderer.vue';
import {getPropertyDefinition} from '../config/properties/index.js';
import {getComponentLabel} from '../utils/componentLabel.js';

const props = defineProps({
    item: {type: Object, required: true},
    placedComponents: {type: Array, default: () => []},
    hasBasicChanges: Boolean,
    hasPendingEditor: Boolean,
    applyDraft: {type: Function, required: true},
});
const emit = defineEmits(['close', 'edit-basic', 'open-dialog']);
const definition = computed(() => getPropertyDefinition(props.item.type));
const tabs = computed(() => definition.value.groups);
const tabGroup = useId();
const activeTab = ref(tabs.value[0].id);
const saveError = ref('');
const exitPrompt = ref(false);
const localPendingEditor = ref(false);
const pendingSketch = ref(null);
const isDirty = computed(() => props.hasBasicChanges || !!pendingSketch.value);
const pendingEditor = computed(() => props.hasPendingEditor || localPendingEditor.value);
let afterClose;

watch(pendingEditor, pending => { if (!pending) saveError.value = ''; });
watch(pendingSketch, group => { if (!group) saveError.value = ''; });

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
    if (pendingSketch.value) {
        exitPrompt.value = false;
        afterClose = undefined;
        activeTab.value = pendingSketch.value;
        saveError.value = '请先在“编辑形状”中闭合轮廓，或取消自绘。';
        return;
    }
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
.component-properties-form { max-width: 560px; margin-inline: auto; }
.properties-save-error { margin: 8px 14px 0; color: #b91c1c; }
.process-properties { box-sizing: border-box; height: 100%; min-width: 0; overflow: auto; padding: 16px; scrollbar-width: thin; scrollbar-color: #94a3b8 #f1f5f9; }
.process-properties::-webkit-scrollbar { width: 8px; height: 8px; }
.process-properties::-webkit-scrollbar-thumb { background: #94a3b8; border: 2px solid #f1f5f9; border-radius: 6px; }
.process-properties::-webkit-scrollbar-track { background: #f1f5f9; }
</style>
