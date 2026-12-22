<template>
    <div class="obstacle-properties">
        <template v-if="triangle">
            <table aria-label="三角形属性">
                <thead><tr><th scope="col">参数</th><th scope="col">值</th></tr></thead>
                <tbody>
                    <tr v-for="field in TRIANGLE_FIELDS" :key="field.key">
                        <th scope="row">{{ field.shortLabel ?? field.label }}</th>
                        <td>{{ formatTriangleValue(triangle[field.key]) }} {{ field.unit }}</td>
                    </tr>
                </tbody>
            </table>
            <button type="button" @click="edit('triangle-definition')">定义三角形</button>
        </template>
        <template v-else>
            <table aria-label="矩形墙出口">
                <thead><tr>
                    <th scope="col">序号</th><th scope="col">出口位置</th><th scope="col">出口宽度</th>
                </tr></thead>
                <tbody>
                    <tr v-for="(exit, index) in wallExits" :key="index">
                        <th scope="row">{{ index + 1 }}</th><td>{{ WALL_SIDES.find(side => side.value === exit.side)?.label }}</td>
                        <td>{{ exit.width }} m</td>
                    </tr>
                </tbody>
            </table>
            <button type="button" @click="edit('wall-exits')">编辑表格</button>
        </template>
    </div>
</template>

<script setup>
import {computed} from 'vue';
import {formatTriangleValue, getLocalTriangleVertices, getTriangleParameters, TRIANGLE_FIELDS, TRIANGULAR_OBSTACLE_TYPE} from '../utils/triangleObstacle.js';
import {getWallSettings, WALL_SIDES} from '../utils/rectangularWall.js';

const props = defineProps({item: {type: Object, required: true}});
const emit = defineEmits(['open-dialog']);
const triangle = computed(() => props.item.type === TRIANGULAR_OBSTACLE_TYPE
    ? getTriangleParameters(getLocalTriangleVertices(props.item)) : null);
const wallExits = computed(() => getWallSettings(props.item).wallExits);
const edit = dialogType => emit('open-dialog', {itemId: props.item.id, dialogType});
</script>

<style scoped>
.obstacle-properties { display: grid; gap: 6px; }
table { width: 100%; border-collapse: collapse; border: 1px solid #dbe2eb; text-align: center; }
th, td { padding: 5px 8px; border-bottom: 1px solid #e5e7eb; }
thead th { background: #eef2f7; }
button { justify-self: start; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 4px; background: white; cursor: pointer; }
button:hover { background: #e8eaf0; }
</style>
