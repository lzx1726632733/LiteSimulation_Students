<template>
    <div>
        <p v-if="!stations.length">请先在画布上添加停靠站点。</p>
        <template v-else>
            <table aria-label="停靠站点配置">
                <thead>
                    <tr><th>停靠站点</th><th>AGV类型及属性</th><th>AGV数量</th></tr>
                </thead>
                <tbody>
                    <tr v-for="(station, index) in stations" :key="station.id">
                        <th scope="row">{{ getComponentLabel(station) }}</th>
                        <td>
                            <select :aria-label="getComponentLabel(station) + ' 的 AGV'"
                                    :value="rows.findIndex(row => row.stationIds.includes(station.id))"
                                    :disabled="!rows.length" @change="assign(station.id, Number($event.target.value))">
                                <option :value="-1">未分配</option>
                                <option v-for="(row, i) in rows" :key="i" :value="i"
                                        :disabled="row.stationIds.length >= row.count && !row.stationIds.includes(station.id)">
                                    {{ vehicleLabel(row) }}
                                </option>
                            </select>
                        </td>
                        <td><input type="text" :value="AGV_COUNT_PER_STATION" readonly
                                   :aria-label="`第 ${index + 1} 行 AGV数量`" title="每个停靠站点限停一台 AGV"/></td>
                    </tr>
                </tbody>
            </table>
        </template>
    </div>
</template>

<script setup>
import {computed} from 'vue';
import {agvSizeInMeters, AGV_COUNT_PER_STATION, getAgvParkingStations, normalizeAgvRow} from '../utils/agvConfiguration.js';
import {getComponentLabel} from '../utils/componentLabel.js';

const props = defineProps({item: {type: Object, required: true}, components: {type: Array, required: true}});
const emit = defineEmits(['change']);
const rows = computed(() => (props.item.agvRows ?? []).map(normalizeAgvRow));
const stations = computed(() => getAgvParkingStations(props.components));

function vehicleLabel(row) {
    return [
        row.agvType,
        `长×宽 ${agvSizeInMeters(row.length)}×${agvSizeInMeters(row.width)} m`,
        `速度（空载/负载）${row.emptySpeed}/${row.loadedSpeed} m/s`,
        `加速度（空载/负载）${row.emptyAcceleration ?? 0}/${row.loadedAcceleration ?? 0} m/s²`,
    ].join(' ｜ ');
}

function assign(stationId, index) {
    const agvRows = rows.value.map((row, i) => {
        const stationIds = row.stationIds.filter(id => id !== stationId);
        if (i === index) stationIds.push(stationId);
        return {...row, stationIds};
    });
    emit('change', {agvRows});
}
</script>

<style scoped>
p { margin: 0 0 12px; color: #475569; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
th, td { padding: 6px; border: 1px solid #e5e7eb; text-align: center; overflow-wrap: anywhere; }
thead { background: #f3f4f6; }
thead th:first-child { width: 16%; }
thead th:last-child { width: 110px; }
tbody th { font-weight: 400; }
input, select { box-sizing: border-box; width: 100%; height: 28px; border: 1px solid #cbd5e1; border-radius: 3px; font: inherit; }
input { background: #f1f5f9; text-align: center; color: #475569; cursor: not-allowed; }
</style>
