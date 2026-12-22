<template>
    <div ref="menu" class="target-menu" :style="position" role="group" aria-label="目标控件或组群"
         @keydown.esc.stop.prevent="finish">
        <input ref="search" v-model="keyword" type="search" aria-label="搜索控件或组群" placeholder="搜索控件或组群"/>
        <div class="menu-tools">
            <button type="button" :disabled="!filtered.length" @click="selectAll">全选</button>
            <button type="button" :disabled="!row.targetIds.length" @click="emit('set', [])">清空</button>
            <span>已选 {{ row.targetIds.length }} 项</span>
        </div>
        <p v-if="row.invalid" class="warning">部分目标不可用，请清空后重选。</p>
        <div class="options">
            <label v-for="option in filtered" :key="option.id">
                <input type="checkbox" :checked="row.targetIds.includes(option.id)"
                       @change="emit('toggle', option, $event.target.checked)"/>
                <span>{{ option.label }}<small v-if="option.members.length > 1">（紧后 {{ option.reachable.size }}/{{ option.members.length }}）</small></span>
                <small>{{ option.methods.join(' / ') }}</small>
            </label>
            <p v-if="!filtered.length">{{ keyword ? '没有匹配的目标' : '没有紧后控件' }}</p>
        </div>
        <footer><button type="button" @click="finish">完成</button></footer>
    </div>
</template>

<script setup>
import {computed, ref, onMounted, onBeforeUnmount} from 'vue';

const props = defineProps({anchor: {type: Object, required: true}, row: {type: Object, required: true}});
const emit = defineEmits(['toggle', 'set', 'close']);
const menu = ref(null);
const search = ref(null);
const keyword = ref('');
const filtered = computed(() => {
    const query = keyword.value.trim().toLowerCase();
    return props.row.options.filter(option => option.label.toLowerCase().includes(query));
});
const position = ref({});

function selectAll() {
    // 组群和成员都在列表中，批量勾选时只记录一次，优先保留组群。
    const covered = new Set();
    const ids = [];
    for (const option of filtered.value) {
        if (covered.has(option.id)) continue;
        ids.push(option.id);
        for (const member of option.members) covered.add(member.id);
    }
    // 搜索时保留其他已选目标，避免选择下一批结果时丢失之前的勾选。
    for (const option of props.row.options) {
        if (props.row.targetIds.includes(option.id) && !option.members.some(member => covered.has(member.id))) {
            ids.push(option.id);
        }
    }
    emit('set', ids);
}

function finish() {
    emit('close');
    props.anchor.focus({preventScroll: true});
}

function closeOutside(event) {
    if (event.target === window || (!menu.value.contains(event.target) && !props.anchor.contains(event.target))) close();
}

function close() {
    emit('close');
}

onMounted(() => {
    const rect = props.anchor.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upward = below < 210 && above > below;
    const width = Math.min(rect.width, window.innerWidth - 16);
    position.value = {
        width: width + 'px',
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px',
        maxHeight: Math.min(326, upward ? above : below) + 'px',
        [upward ? 'bottom' : 'top']: (upward ? window.innerHeight - rect.top : rect.bottom) + 4 + 'px',
    };
    search.value.focus({preventScroll: true});
    for (const type of ['pointerdown', 'focusin', 'scroll']) window.addEventListener(type, closeOutside, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
});

onBeforeUnmount(() => {
    for (const type of ['pointerdown', 'focusin', 'scroll']) window.removeEventListener(type, closeOutside, true);
    window.removeEventListener('resize', close);
    window.removeEventListener('blur', close);
});
</script>

<style scoped>
.target-menu {
    position: fixed;
    z-index: 10;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: 8px 0;
    color: #243449;
    background: white;
    border: 1px solid #bfcbdc;
    border-radius: 5px;
    box-shadow: 0 4px 14px #0f172a24;
    text-align: left;
    font-size: 13px;
}
input[type=search] { min-width: 0; margin: 0 10px; padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 4px; font: inherit; }
input[type=search]:focus { outline: 1px solid #4285de; }
.menu-tools, label { display: flex; align-items: center; gap: 8px; padding: 6px 10px; }
.menu-tools { border-bottom: 1px solid #e2e8f0; }
.target-menu .menu-tools button { min-width: 0; padding: 2px; border: none; color: #155fc3; }
.menu-tools span, label > small { margin-left: auto; white-space: nowrap; }
.options { overflow-y: auto; overscroll-behavior: contain; }
label { cursor: pointer; min-height: 20px; }
label:hover { background: #eff6ff; }
label span { overflow-wrap: anywhere; }
input[type=checkbox] { flex: none; margin: 0; accent-color: #1764ca; }
small, .menu-tools span { font-size: 12px; color: #64748b; }
p { margin: 8px 10px; }
.warning { color: #b45309; }
footer { display: flex; justify-content: flex-end; padding: 8px 10px 0; border-top: 1px solid #e2e8f0; }
.target-menu footer button { background: #1764ca; color: white; border: none; padding: 5px 12px; min-width: 62px; }
.target-menu footer button:hover { background: #124fa0; }
</style>
