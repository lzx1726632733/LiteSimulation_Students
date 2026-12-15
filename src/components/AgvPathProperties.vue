<template>
<div class="agv-fields">
                    <div class="prop-row dimension-row">
                        <span :id="`${pathDirectionGroup}-endpoint-label`" class="prop-key">更改时影响</span>
                        <div class="connection-endpoint-options" role="radiogroup" :aria-labelledby="`${pathDirectionGroup}-endpoint-label`"
                             title="编辑直线长度或角度时，移动该线段所选的一端。若该端连着站点或组件，则移动整个站点或组件。">
                            <label v-for="option in connectionEndpointOptions" :key="option.value" class="square-radio-label">
                                <input type="radio" class="square-radio" :name="`${pathDirectionGroup}-endpoint`"
                                       :value="option.value" :checked="connectionAffectedEndpoint === option.value"
                                       @change="emit('update-component-properties', {id: selectedItem.id, affectedEndpoint: option.value})"/>
                                {{ option.label }}
                            </label>
                        </div>
                    </div>
                    <template v-if="selectedItem.type === 'AGVpath'">
                        <div class="prop-row">
                            <span class="prop-key">行驶方向</span>
                            <div class="path-direction-control" role="radiogroup" aria-label="AGV 行驶方向"
                                 :style="{'--direction-index': AGV_PATH_DIRECTIONS.indexOf(pathDirection)}">
                                <label v-for="option in pathDirectionOptions" :key="option.value"
                                       :title="option.title">
                                    <input type="radio" :name="pathDirectionGroup" :value="option.value"
                                           :checked="pathDirection === option.value"
                                           @change="emit('update-component-properties', {id: selectedItem.id, travelDirection: option.value})">
                                    <span>{{ option.label }}</span>
                                </label>
                            </div>
                        </div>
                    </template>


                    <table class="connection-table">
                        <thead>
                            <tr>
                                <th scope="col">序号</th>
                                <th scope="col">类型</th>
                                <th scope="col" title="长度、半径和画布坐标的单位均为米">物理参数</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, i) in connectionGeometry?.rows" :key="i"
                                class="connection-corner-row" tabindex="0" title="点击编辑参数"
                                @click="row.type === 'Line' ? openConnectionSegment(row) : openConnectionRadius(row)"
                                @keydown.enter.self.prevent="row.type === 'Line' ? openConnectionSegment(row) : openConnectionRadius(row)"
                                @keydown.space.self.prevent="row.type === 'Line' ? openConnectionSegment(row) : openConnectionRadius(row)">
                                <td>{{ i + 1 }}</td>
                                <td>{{ row.type }}</td>
                                <template v-if="row.type === 'Line'">
                                    <td>
                                        长度：{{ formatConnectionNumber(row.length) }}m，角度：{{ formatConnectionNumber(row.angle) }}°
                                    </td>
                                </template>
                                <template v-else>
                                    <td>{{ row.type === 'Arc' ? `圆角半径：${formatConnectionNumber(row.radius ?? 0)}m` : `坐标：${formatWaypoint(row.point)}，圆角半径：${formatConnectionNumber(row.radius ?? 0)}m` }}</td>
                                </template>
                            </tr>
                        </tbody>
                        <tfoot v-if="connectionGeometry">
                            <tr><th scope="row" colspan="2">总长</th><td>{{ formatConnectionNumber(connectionGeometry.length) }} m</td></tr>
                        </tfoot>
                    </table>
</div>
</template>
<script setup>
import {computed, useId} from 'vue';
import {AGV_PATH_DIRECTIONS, getAgvPathDirection} from '../utils/agvPath.js';
import {getEditableRouteGeometry} from '../utils/connectionLine.js';
const props = defineProps({selectedItem: {type: Object, required: true}, placedComponents: {type: Array, default: () => []}});
const emit = defineEmits(['update-component-properties', 'open-dialog']);
const pathDirectionGroup = useId();
const pathDirection = computed(() => getAgvPathDirection(props.selectedItem));
const pathDirectionOptions = [{value: 'forward', label: '正向'}, {value: 'reverse', label: '反向'}, {value: 'bidirectional', label: '双向'}];
const connectionEndpointOptions = [{value: 'to', label: '终点'}, {value: 'from', label: '起点'}];
const connectionAffectedEndpoint = computed(() => props.selectedItem.affectedEndpoint === 'from' ? 'from' : 'to');
const connectionGeometry = computed(() => getEditableRouteGeometry(props.selectedItem, props.placedComponents));
const formatConnectionNumber = value => Number(value).toFixed(2);
const formatWaypoint = point => '(' + formatConnectionNumber(point.x) + ', ' + formatConnectionNumber(point.y) + ')';
function openConnectionSegment(row) { emit('open-dialog', {itemId: props.selectedItem.id, dialogType: 'connection-segment', rowIndex: row.index}); }
function openConnectionRadius(row) { emit('open-dialog', {itemId: props.selectedItem.id, dialogType: 'connection-radius', rowIndex: row.index}); }
</script>
<style scoped>
.connection-table-title { margin-top: 8px; }
.connection-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; color: #1f2937; }
.connection-table th, .connection-table td { padding: 6px 4px; text-align: center; border: 1px solid #dbe2eb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.connection-table th, .connection-table tfoot td { background: #f3f6fa; font-weight: 600; }
.connection-table th:nth-child(1) { width: 34px; }
.connection-table th:nth-child(2) { width: 42px; }
.connection-table th:nth-child(4) { width: 72px; }
.connection-table td[tabindex], .connection-corner-row { cursor: pointer; }
.connection-table tbody tr:hover { background: #eaf2ff; }
.connection-table .connection-cell-input { box-sizing: border-box; width: 100%; padding: 3px; }
.connection-endpoint-options { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.square-radio-label { display: inline-flex; align-items: center; gap: 6px; color: #374151; cursor: pointer; }
.square-radio {
    appearance: none;
    display: grid;
    place-content: center;
    flex: 0 0 14px;
    width: 14px;
    height: 14px;
    margin: 0;
    border: 1px solid #9ca3af;
    border-radius: 2px;
    background: white;
    cursor: pointer;
}
.square-radio:checked { border-color: #0780ff; background: #0780ff; }
.square-radio:checked::after { content: '✓'; color: white; font-size: 11px; line-height: 12px; }
.square-radio:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.path-direction-control {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    flex: 1;
    max-width: 210px;
    padding: 3px;
    border: 1px solid #dbe2eb;
    border-radius: 7px;
    background: #eef2f7;
}
.path-direction-control::before {
    content: "";
    position: absolute;
    inset: 3px auto 3px 3px;
    width: calc((100% - 6px) / 3);
    border-radius: 4px;
    background: #fff;
    box-shadow: 0 1px 3px #0f172a26;
    transform: translateX(calc(var(--direction-index) * 100%));
    transition: transform 160ms ease;
    pointer-events: none;
}
.path-direction-control label {
    position: relative;
    min-width: 0;
    cursor: pointer;
    text-align: center;
}
.path-direction-control input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
}
.path-direction-control span {
    display: block;
    padding: 4px 0;
    border-radius: 4px;
    color: #475569;
    white-space: nowrap;
}
.path-direction-control input:checked + span {
    color: #1d4ed8;
    font-weight: 600;
}
.path-direction-control input:focus-visible + span {
    outline: 2px solid #3b82f6;
    outline-offset: -2px;
}
.path-direction-control::before { transition: none; }

.agv-fields { display: grid; gap: 14px; min-width: 460px; padding: 8px 0; font-size: 13px; }
.prop-row { display: grid; grid-template-columns: var(--label) minmax(0, 1fr) var(--unit); gap: 8px; align-items: center; }
.prop-key { color: #6b7280; text-align: right; white-space: nowrap; }
.agv-fields .path-direction-control { box-sizing: border-box; width: 100%; max-width: none; }
.agv-fields .connection-table { margin-left: calc(var(--label) + var(--gap)); width: calc(100% - var(--label) - var(--unit) - 2 * var(--gap)); }
</style>
