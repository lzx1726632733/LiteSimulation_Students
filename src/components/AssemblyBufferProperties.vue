<template>
    <div class="assembly-buffer">
        <div class="capacity-row">
            <label :for="uid">{{ bufferName }}容量</label>
            <input :id="uid" type="number" min="0" step="1" :value="item.bufferCapacity ?? 0"
                   @change="changeCapacity" @keydown.enter.prevent="$event.target.blur()"/>
            <span>个</span>
            <button class="buffer-settings-button" type="button" :title="'配置' + bufferName" :aria-label="'配置' + bufferName" @click="!editing && open(item.bufferCapacity ?? 0)">
                <img :src="settingsIcon" alt="" draggable="false"/>
            </button>
        </div>
        <p v-if="fieldError" class="error" role="status">{{ fieldError }}</p>
        <p v-else-if="savedError" class="error" role="status">{{ savedError }}</p>
        <Dialog v-if="editing" dialog-type="assembly-buffer" :title="getComponentLabel(item) + ' · ' + bufferName + '配置'"
                :icon="item.icon" :default-width="680" :default-height="480" @close="editing = false">
            <div class="buffer-content">
                <label class="dialog-field"><span>分类方式</span><select aria-label="分类方式"><option>根据工件类别</option></select></label>
                <div class="row-toolbar">
                    <button type="button" @click="addRow">增加行</button>
                    <button type="button" :disabled="selected === null" @click="removeRow">删除行</button>
                </div>
                <div class="table-scroll">
                    <table>
                        
                        <thead><tr><th scope="col">序号</th><th scope="col">工件类别</th><th scope="col">缓冲区容量</th></tr></thead>
                        <tbody><tr v-for="(row, index) in rows" :key="index" :class="{selected: selected === index}" @click="selected = index" @focusin="selected = index">
                            <td class="row-index">{{ index + 1 }}</td>
                            <td><PartTypeInput v-model="row.partType" :options="partTypes" :label="`第${index + 1}行工件类别`"/></td><td><input v-model.number="row.capacity" type="number" min="0" step="1" :aria-label="`第${index + 1}行缓冲区容量`"/></td>
                        </tr><tr v-if="!rows.length"><td colspan="3" class="empty-cell">暂无配置</td></tr></tbody>
                    </table>
                </div>
                <div class="capacity-summary" role="status"><span>总容量 <strong>{{ draftCapacity }}</strong></span><span>已分配 <strong>{{ allocated }}</strong></span></div>
                <p v-if="error" class="rule-error" role="alert">{{ error }}</p>
            </div>
            <template #footer><button type="button" :disabled="!!error" @click="save">确定</button><button type="button" @click="editing = false">取消</button></template>
        </Dialog>
    </div>
</template>
<script setup>
import {computed, ref, useId, watch} from 'vue';
import Dialog from './Dialog.vue';
import PartTypeInput from './PartTypeInput.vue';
import settingsIcon from '../assets/icons/settings.svg';
import {getComponentLabel} from '../utils/componentLabel.js';
import {getAssemblyPartTypes, getAssemblyBufferError} from '../utils/assemblyBuffer.js';
import {getDisassemblyParts} from '../utils/disassemblyParts.js';
const props = defineProps({item: {type: Object, required: true}, components: {type: Array, required: true}});
const emit = defineEmits(['change', 'editing-change']);
const uid = useId();
const bufferName = computed(() => props.item.type === 'disassemblyWorkstation' ? '后置缓冲区' : '前置缓冲区');
const editing = ref(false);
watch(editing, value => emit('editing-change', value), {flush: 'sync'});
const fieldError = ref('');
const draftCapacity = ref(0);
const rows = ref([]);
const selected = ref(null);
const partTypes = computed(() => props.item.type === 'disassemblyWorkstation'
    ? getDisassemblyParts(props.components).map(part => part.partType) : getAssemblyPartTypes(props.components));
const allocated = computed(() => rows.value.reduce((sum, row) => sum + (Number.isSafeInteger(row.capacity) ? row.capacity : 0), 0));
const error = computed(() => getAssemblyBufferError(draftCapacity.value, rows.value));
const savedError = computed(() => props.item.bufferAllocations
    ? getAssemblyBufferError(props.item.bufferCapacity ?? 0, props.item.bufferAllocations) : '');
function open(capacity) {
    fieldError.value = '';
    draftCapacity.value = capacity;
    rows.value = (props.item.bufferAllocations ?? []).map(row => ({...row}));
    selected.value = null;
    editing.value = true;
}
function addRow() {
    rows.value.push({partType: '', capacity: 0});
    selected.value = rows.value.length - 1;
}
function removeRow() {
    if (selected.value === null) return;
    rows.value.splice(selected.value, 1);
    selected.value = null;
}
function changeCapacity(event) {
    const value = event.target.value.trim() === '' ? NaN : Number(event.target.value);
    event.target.value = String(props.item.bufferCapacity ?? 0);
    if (!Number.isSafeInteger(value) || value < 0) { fieldError.value = bufferName.value + '容量必须为非负整数。'; return; }
    fieldError.value = '';
    if (value !== (props.item.bufferCapacity ?? 0)) open(value);
}
function save() {
    if (error.value) return;
    emit('change', {bufferCapacity: draftCapacity.value, bufferAllocations: rows.value.map(row => ({partType: row.partType.trim(), capacity: row.capacity}))});
    editing.value = false;
}
</script>
<style scoped>
.assembly-buffer { width: 100%; min-width: 0; }
.capacity-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 20px 54px; gap: 8px; align-items: center; font-size: 13px; }
.capacity-row label { text-align: right; color: #6b7280; }
input, select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 4px 6px; border: 1px solid #d1d5db; border-radius: 3px; background: white; color: #1f2937; font: inherit; }
.capacity-row .buffer-settings-button { box-sizing: border-box; width: 28px; min-width: 28px; max-width: 28px; height: 28px; min-height: 28px; display: grid; place-items: center; padding: 0; margin: 0; border: 1px solid #93b4e8; border-radius: 6px; color: #2563eb; background: #eff6ff; cursor: pointer; }
.buffer-settings-button:hover { background: #dbeafe; }
.buffer-settings-button img { display: block; width: 18px; height: 18px; object-fit: contain; }
.buffer-content { display: flex; flex: 1; flex-direction: column; min-height: 0; font-size: 13px; }
.dialog-field { display: flex; align-items: center; gap: 8px; padding: 10px 10px 0; }
.dialog-field span { flex: none; }
.dialog-field select { width: 160px; }
.row-toolbar { display: flex; gap: 8px; padding: 10px; }
.table-scroll { flex: 1; min-height: 0; overflow: auto; margin: 0 10px; border: 1px solid #cbd5e1; }
table { width: 100%; min-width: 500px; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
th, td { padding: 5px; border: 1px solid #e5e7eb; text-align: center; }
th { background: #f3f4f6; position: sticky; top: 0; }
th:first-child { width: 42px; }
td input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 3px 6px; border: 1px solid #d1d5db; border-radius: 3px; font: inherit; }
.selected { background: #eff6ff; }
.capacity-summary { margin: 10px 0 0; padding: 0 10px; }
.rule-error { padding: 0 10px; color: #b91c1c; }
.error { color: #b91c1c; font-size: 12px; }
</style>
