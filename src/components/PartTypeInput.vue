<template>
    <div class="part-type-input">
        <input ref="input" :value="modelValue" :aria-label="label" role="combobox" autocomplete="off"
               aria-autocomplete="list" :aria-expanded="opened" :aria-controls="listId"
               :aria-activedescendant="opened && active >= 0 ? `${listId}-${active}` : undefined"
               @input="update" @focus="show" @click="show" @blur="close" @keydown="onKeydown"/>
        <span v-if="options.length" class="arrow" aria-hidden="true" @mousedown.prevent @click.prevent="toggle">
            <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg>
        </span>
        <ul v-if="opened" :id="listId" ref="list" class="part-type-options" role="listbox" :aria-label="label + '候选项'" :style="position" @mousedown.prevent>
            <li v-for="(option, index) in filtered" :id="`${listId}-${index}`" :key="valueOfOption(option)" role="option"
                :aria-selected="index === active" :class="{active: index === active}" @mouseenter="active = index" @click.prevent="choose(option)">
                    <span v-if="option.sourceLabel" :style="{color: option.fillColor || '#3b82f6'}">{{ option.partIcon || '■' }}</span>
                    {{ valueOfOption(option) }}
                    <small v-if="option.sourceLabel">{{ [option.name, option.sourceLabel, option.warning].filter(Boolean).join(' · ') }}</small>
                </li>
        </ul>
    </div>
</template>
<script setup>
import {computed, nextTick, onBeforeUnmount, onMounted, ref, useId} from 'vue';
const props = defineProps({modelValue: {type: String, default: ''}, options: {type: Array, default: () => []}, label: {type: String, required: true}});
const emit = defineEmits(['update:modelValue']);
const input = ref(null);
const list = ref(null);
const listId = useId();
const opened = ref(false);
const active = ref(-1);
const position = ref({});
const filtering = ref(false);
const valueOfOption = option => option.partType ?? option;
const filtered = computed(() => filtering.value ? props.options.filter(option => [valueOfOption(option), option.name, option.sourceLabel].join(' ').toLowerCase().includes(props.modelValue.trim().toLowerCase())) : props.options);
function close() { opened.value = false; active.value = -1; }
function place() {
    const rect = input.value.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const upward = below < 160 && above > below;
    const width = Math.min(window.innerWidth - 16, Math.max(rect.width, props.options[0]?.sourceLabel ? 225 : 0));
    position.value = {left: `${Math.min(rect.left, window.innerWidth - width - 8)}px`, width: `${width}px`, maxHeight: `${Math.min(180, Math.max(0, upward ? above : below))}px`,
        top: upward ? 'auto' : `${rect.bottom + 1}px`, bottom: upward ? `${window.innerHeight - rect.top + 1}px` : 'auto'};
}
function show() {
    filtering.value = false;
    active.value = -1;
    place();
    opened.value = filtered.value.length > 0;
}
function toggle() { if (opened.value) close(); else { input.value.focus(); show(); } }
async function update(event) {
    emit('update:modelValue', event.target.value);
    filtering.value = true;
    active.value = -1;
    await nextTick();
    place();
    opened.value = filtered.value.length > 0;
}
function choose(option) { emit('update:modelValue', valueOfOption(option)); close(); }
function onKeydown(event) {
    if (event.key === 'Escape' && opened.value) { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Enter' && opened.value && active.value >= 0) { event.preventDefault(); event.stopPropagation(); choose(filtered.value[active.value]); }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        if (!opened.value) show();
        if (!filtered.value.length) return;
        active.value = active.value < 0 ? (event.key === 'ArrowDown' ? 0 : filtered.value.length - 1)
            : (active.value + (event.key === 'ArrowDown' ? 1 : -1) + filtered.value.length) % filtered.value.length;
        nextTick(() => list.value?.children[active.value]?.scrollIntoView({block: 'nearest'}));
    }
}
function onScroll(event) { if (!list.value?.contains(event.target)) close(); }
onMounted(() => { window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', close); });
onBeforeUnmount(() => { window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', close); });
</script>
<style scoped>
.part-type-input { position: relative; width: 100%; }
input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 3px 28px 3px 6px; border: 1px solid #d1d5db; border-radius: 3px; background: #fff; color: #1f2937; font: inherit; }
.arrow { position: absolute; top: 0; right: 0; width: 28px; height: 100%; display: grid; place-items: center; color: #64748b; cursor: pointer; }
.arrow svg { display: block; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; }
.part-type-options { position: fixed; z-index: 1000000; box-sizing: border-box; overflow-y: auto; margin: 0; padding: 0; border: 1px solid #b8c2cf; border-radius: 0; background: #fff; box-shadow: 0 2px 5px #00000014; color: #1f2937; list-style: none; text-align: left; font-size: 13px; }
.part-type-options li { white-space: normal; padding: 7px 10px; min-height: 30px; box-sizing: border-box; line-height: 16px; border-bottom: 1px solid #edf0f3; cursor: pointer; overflow-wrap: anywhere; }
.part-type-options li:last-child { border-bottom: 0; }
.part-type-options li.active { background: #eaf2ff; color: #1d4ed8; }
.part-type-options small { display: block; color: #64748b; margin-top: 2px; }
</style>
