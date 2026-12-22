<template>
    <div class="property-panel">
        <div class="panel-header">
            <span class="panel-title">属性面板</span>
        </div>
        <div class="panel-content">
            <!-- 未选中任何元素 -->
            <div v-if="!selectedItem" class="empty-state">
                <div class="empty-icon">📋</div>
                <p class="empty-text">请在画布中选择一个元素</p>
            </div>

            <!-- 侧边属性面板 -->
            <div v-else-if="definition" class="prop-list" :key="selectedItem.id">
                <details v-for="group in definition.panelGroups ?? definition.groups" :key="group.id" class="prop-section accordion" :open="group.expanded">
                    <summary class="section-title">{{ group.label }}</summary>
                    <div class="accordion-body" tabindex="0">
                        <PropertyRenderer :item="selectedItem" :group="group" live :components="placedComponents"
                                          @change="updateField" @open-dialog="emit('open-dialog', $event)"
                                          @open-component-properties="emit('open-component-properties', $event)"/>
                    </div>
                </details>
            </div>
        </div>
    </div>
</template>

<script setup>
import {computed} from 'vue';
import {getComponentCenter} from '../utils/stations.js';
import PropertyRenderer from './properties/PropertyRenderer.vue';
import {getPropertyDefinition} from '../config/properties/index.js';
const props = defineProps({
    // 当前选中的控件对象（由父组件根据 selectedId 查出后传入）
    selectedItem: {
        type: Object,
        default: null,
    },
    // 已放置控件列表，用于解析连接线两端对象的名称
    placedComponents: {
        type: Array,
        default: () => [],
    },
});
const emit = defineEmits(["update-component-properties", "update-component-position", "open-dialog", "open-component-properties"]);
const definition = computed(() => getPropertyDefinition(props.selectedItem?.type));
function updateField(changes) {
    const item = props.selectedItem;
    if (changes.centerX !== undefined || changes.centerY !== undefined) {
        const center = getComponentCenter(item);
        emit('update-component-position', {
            id: item.id,
            x: changes.centerX === undefined ? item.x : Number((item.x + changes.centerX - center.x).toFixed(10)),
            y: changes.centerY === undefined ? item.y : Number((item.y + changes.centerY - center.y).toFixed(10)),
        });
    } else {
        emit('update-component-properties', {id: item.id, ...changes});
    }
}

</script>

<style scoped>
.property-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
}

.panel-header {
    background-color: #f9f9fe;
    padding: 8px 16px;
    border-bottom: 1px solid #e0e4e8;
}

.panel-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: #000000;
    user-select: none;
    -webkit-user-drag: none;
}

.panel-content {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
}

/* 滚动条整体宽度（垂直滚动条）， 控制垂直滚动条粗细，设为6px细滚动条；水平滚动条用height属性 */
.panel-content::-webkit-scrollbar {
    width: 6px;
}

/* 滚动条滑动的底板背景色，浅灰底色 */
.panel-content::-webkit-scrollbar-track {
    background: #f3f4f6;
}

/* 拖动块默认浅灰色，圆角实现圆润效果（宽度 6px，圆角 3px 刚好半圆）。 */
.panel-content::-webkit-scrollbar-thumb {
    background: #d1d5db;
    border-radius: 3px;
}

/* 鼠标放上去滑块加深灰色，提升交互反馈 */
.panel-content::-webkit-scrollbar-thumb:hover {
    background: #9ca3af;
}

.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    color: #9ca3af;
}

.empty-icon {
    font-size: 48px;
    margin-bottom: 12px;
    opacity: 0.5;
    user-select: none;
    -webkit-user-drag: none;
}

.empty-text {
    font-size: 14px;
    margin: 0;
    user-select: none;
    -webkit-user-drag: none;
}

/* 属性列表 */
.prop-list {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.prop-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.prop-section.accordion { display: block; padding: 0; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; background: #fff; }
.accordion-body { box-sizing: border-box; min-width: 0; max-height: min(60vh, 560px); overflow: auto; padding: 12px 10px; border-top: 1px solid #cbd5e1; background: #fff; scrollbar-width: thin; scrollbar-color: #94a3b8 #f1f5f9; }
.accordion-body::-webkit-scrollbar { width: 8px; height: 8px; }
.accordion-body::-webkit-scrollbar-track, .accordion-body::-webkit-scrollbar-corner { background: #f1f5f9; }
.accordion-body::-webkit-scrollbar-thumb { border: 2px solid #f1f5f9; border-radius: 4px; background: #94a3b8; }
.accordion > summary.section-title { margin: 0; padding: 9px 12px; border: 0; background: #eef2f7; color: #334155; }
.accordion[open] > summary.section-title { background: #eaf2ff; color: #1d4ed8; }
.accordion > summary:hover { background: #e2eaf5; }
.accordion > summary {
    display: flex;
    align-items: center;
    min-height: 30px;
    cursor: pointer;
    list-style: none;
}
.accordion > summary::-webkit-details-marker { display: none; }
.accordion > summary::after {
    content: '';
    width: 7px;
    height: 7px;
    margin-left: auto;
    border: solid #64748b;
    border-width: 0 1.5px 1.5px 0;
    transform: translateY(-2px) rotate(45deg);
    transition: transform 120ms ease;
}
.accordion[open] > summary::after { transform: translateY(2px) rotate(225deg); }
.accordion:not([open]) > :not(summary) { display: none; }
.accordion > summary:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.section-title { font-size: 13px; font-weight: 600; user-select: none; }
</style>
