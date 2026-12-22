<template>
    <div class="fleet-settings">
        <div class="range-row">
            <label :for="rangeId">AGV续航</label>
            <input :id="rangeId" type="text" inputmode="decimal" :value="rangeText" :disabled="!item.agvRangeEnabled"
                   title="输入非负距离（米），∞ 表示无限续航" @blur="changeRange" @keydown.enter.prevent="$event.target.blur()"/>
            <span>m</span>
            <label class="range-toggle">
                <input type="checkbox" :checked="item.agvRangeEnabled" aria-label="启用 AGV续航"
                       @change="emit('change', {agvRangeEnabled: $event.target.checked})"/>
                启用
            </label>
        </div>
        <div class="fleet-actions">
            <button type="button" @click="addRow">增加行</button>
            <button type="button" :disabled="selectedRow === null || !rows.length" @click="deleteRow">删除行</button>
        </div>
        <div class="fleet-scroll">
            <table aria-label="AGV配置清单">
                <colgroup>
                    <col class="index-column"/>
                    <col class="vehicle-type-column"/>
                    <col class="station-column"/>
                    <col class="count-column"/>
                    <col v-for="field in AGV_FLEET_NUMERIC_COLUMNS" :key="field.key"
                         :class="field.unit === 'mm' ? 'size-column' : 'motion-column'"/>
                </colgroup>
                <colgroup v-for="field in AGV_FLEET_TIME_COLUMNS" :key="field.key">
                    <col class="time-column" span="2"/>
                </colgroup>
                <thead>
                    <tr>
                        <th scope="col">序号</th><th scope="col">AGV类型</th>
                        <th scope="col">AGV起始站点</th><th scope="col">AGV数量</th>
                        <th v-for="field in AGV_FLEET_NUMERIC_COLUMNS" :key="field.key" scope="col">
                            <span>{{ field.label }}</span>
                            <span class="column-unit">({{ field.unit }})</span>
                        </th>
                        <th v-for="field in AGV_FLEET_TIME_COLUMNS" :key="field.key" scope="colgroup" colspan="2">
                            {{ field.label }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, index) in rows" :key="index" :class="{selected: selectedRow === index}"
                        @click="selectedRow = index" @focusin="selectedRow = index">
                        <th scope="row">{{ index + 1 }}</th>
                        <td><input type="text" :value="row.agvType" :aria-label="`第 ${index + 1} 行 AGV类型`"
                                   @input="changeRow(index, {agvType: $event.target.value})"/></td>
                        <td>
                            <select :value="row.stationId" :aria-label="`第 ${index + 1} 行 AGV起始站点`"
                                    @change="changeRow(index, {stationId: $event.target.value})">
                                <option value="">请选择</option>
                                <option v-for="station in availableStations(index)" :key="station.id" :value="station.id">
                                    {{ getComponentLabel(station) }}
                                </option>
                            </select>
                        </td>
                        <td><input class="agv-count" type="text" :value="AGV_COUNT_PER_STATION" readonly
                                   :aria-label="`第 ${index + 1} 行 AGV数量`" title="每个停靠站点固定配置 1 辆 AGV"/></td>
                        <td v-for="field in AGV_FLEET_NUMERIC_COLUMNS" :key="field.key">
                            <input type="number" step="any" :min="field.min" :value="row[field.key] ?? field.defaultValue"
                                   :aria-label="`第 ${index + 1} 行 ${field.label}（${field.unit}）`"
                                   :title="`单位：${field.unit}，须${field.min === 0 ? '大于或等于' : '大于'} 0`"
                                   @input="changeNumber(index, field.key, $event)"/>
                        </td>
                        <template v-for="field in AGV_FLEET_TIME_COLUMNS" :key="field.key">
                            <td>
                                <select :value="getAgvTimeConfig(row[field.key]).distribution"
                                        :aria-label="`第 ${index + 1} 行 ${field.label}类型`"
                                        @change="chooseTime(index, field.key, $event.target.value)">
                                    <option v-for="option in TIME_DISTRIBUTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
                                </select>
                            </td>
                            <td>
                                <input :type="getAgvTimeConfig(row[field.key]).distribution === 'constant' ? 'number' : 'text'"
                                       min="0" step="any" :value="getAgvTimeConfig(row[field.key]).parameters?.join(', ')"
                                       :aria-label="`第 ${index + 1} 行 ${field.label}参数`" :title="timeHint(row[field.key])"
                                       @change="changeTime(index, field.key, $event.target.value)"
                                       @keydown.enter.prevent="$event.target.blur()"/>
                            </td>
                        </template>
                    </tr>
                    <tr v-if="!rows.length"><td class="fleet-empty" :colspan="columnCount">暂无 AGV 配置</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</template>

<script setup>
import {computed, ref, useId, watch} from 'vue';
import {AGV_COUNT_PER_STATION, AGV_FLEET_NUMERIC_COLUMNS, AGV_FLEET_TIME_COLUMNS, createAgvRow,
    getAgvParkingStations, getAgvTimeConfig, parseAgvRange} from '../utils/agvConfiguration.js';
import {getComponentLabel} from '../utils/componentLabel.js';
import {TIME_DISTRIBUTIONS} from '../utils/workstationProperties.js';

const props = defineProps({item: {type: Object, required: true}, components: {type: Array, required: true}});
const emit = defineEmits(['change']);
const rangeId = useId();
const rangeText = computed(() => String(props.item.agvRangeEnabled ? props.item.agvRange ?? '∞' : '∞'));
const rows = computed(() => props.item.agvRows ?? []);
const stations = computed(() => getAgvParkingStations(props.components));
const selectedRow = ref(null);
const columnCount = 4 + AGV_FLEET_NUMERIC_COLUMNS.length + 2 * AGV_FLEET_TIME_COLUMNS.length;

watch(() => rows.value.length, length => {
    if (selectedRow.value !== null && selectedRow.value >= length) selectedRow.value = null;
});

function changeRange(event) {
    if (!props.item.agvRangeEnabled) return;
    const value = parseAgvRange(event.target.value);
    if (value === undefined) event.target.value = rangeText.value;
    else {
        event.target.value = String(value ?? '∞');
        emit('change', {agvRange: value});
    }
}

function availableStations(index) {
    const used = new Set(rows.value.filter((_, i) => i !== index).map(row => row.stationId));
    return stations.value.filter(station => station.id === rows.value[index].stationId || !used.has(station.id));
}

function changeRow(index, changes) {
    emit('change', {agvRows: rows.value.map((row, i) => i === index ? {...row, ...changes} : row)});
}

function changeNumber(index, key, event) {
    changeRow(index, {[key]: event.target.value === '' ? '' : event.target.valueAsNumber});
}

function timeHint(value) {
    return TIME_DISTRIBUTIONS.find(option => option.id === getAgvTimeConfig(value).distribution)?.hint;
}

function chooseTime(index, key, distribution) {
    const option = TIME_DISTRIBUTIONS.find(option => option.id === distribution);
    if (!option) return;
    changeRow(index, {[key]: distribution === 'constant' ? 0 : {distribution, parameters: [...option.defaults]}});
}

function changeTime(index, key, value) {
    const {distribution} = getAgvTimeConfig(rows.value[index][key]);
    const parameters = value.split(/[,，]/).map(part => {
        const text = part.trim(), number = Number(text);
        return text && Number.isFinite(number) ? number : text;
    });
    changeRow(index, {[key]: distribution === 'constant' ? parameters[0] : {distribution, parameters}});
}

function addRow() {
    selectedRow.value = rows.value.length;
    emit('change', {agvRows: [...rows.value, createAgvRow()]});
}

function deleteRow() {
    const updated = rows.value.filter((_, i) => i !== selectedRow.value);
    selectedRow.value = updated.length ? Math.min(selectedRow.value, updated.length - 1) : null;
    emit('change', {agvRows: updated});
}
</script>

<style scoped>
.fleet-settings { display: grid; gap: 12px; min-width: 0; }
.range-row, .range-toggle, .fleet-actions { display: flex; align-items: center; gap: 8px; }
.range-row > input { width: 120px; }
.fleet-scroll { overflow: auto; border: 1px solid #cbd5e1; }
table { width: 100%; min-width: 1330px; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
th, td { padding: 5px; border: 1px solid #e5e7eb; text-align: center; }
thead th { padding: 7px 8px; line-height: 1.25; white-space: nowrap; background: #f3f4f6; }
.column-unit { display: block; margin-top: 2px; color: #58677a; font-size: 11px; font-weight: 400; }
tbody tr.selected { background: #eff6ff; }
tbody th { font-weight: 400; }
.index-column { width: 42px; }
.vehicle-type-column { width: 120px; }
.station-column { width: 126px; }
.count-column { width: 74px; }
.size-column { width: 76px; }
.motion-column { width: 102px; }
.time-column { width: 102px; }
.fleet-empty { height: 72px; color: #6b7280; background: #fff; }
td input, td select { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; }
input:not([type='checkbox']), select { padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 3px; font: inherit; }
.agv-count { background: #f1f5f9; color: #475569; text-align: center; }
</style>
