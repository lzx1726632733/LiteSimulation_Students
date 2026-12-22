<template>
    <div class="network-properties">
        <div class="network-scroll">
            <table v-if="section === 'routes'" aria-label="AGV运行路线">
                <thead><tr>
                    <th scope="col">序号</th><th scope="col" title="仿真使用状态">使用</th>
                    <th scope="col">路线编号</th><th scope="col">路线长度（m）</th>
                </tr></thead>
                <tbody>
                    <tr v-for="(route, index) in routeRows" :key="route.key" tabindex="0"
                        :class="{selected: selectedKey === route.key}" @click="selectedKey = route.key"
                        @keydown.enter.prevent="selectedKey = route.key" @keydown.space.prevent="selectedKey = route.key">
                        <th scope="row">{{ index + 1 }}</th><td>—</td>
                        <td>{{ route.name }}</td><td>{{ formatLength(route.length) }}</td>
                    </tr>
                </tbody>
            </table>
            <table v-else-if="section === 'stations'" aria-label="站点列表">
                <thead><tr>
                    <th scope="col">序号</th><th scope="col">站点或端口</th><th scope="col">前驱</th><th scope="col">后继</th>
                </tr></thead>
                <tbody>
                    <tr v-for="(endpoint, index) in network.endpoints" :key="endpoint.id">
                        <th scope="row">{{ index + 1 }}</th><td>{{ label(endpoint.id) }}</td>
                        <td>{{ segmentLabels(network.incoming.get(endpoint.id)) }}</td>
                        <td>{{ segmentLabels(network.outgoing.get(endpoint.id)) }}</td>
                    </tr>
                </tbody>
            </table>
            <table v-else aria-label="线段列表">
                <thead><tr>
                    <th scope="col">序号</th><th scope="col">AGV线段编号</th><th scope="col">起点</th>
                    <th scope="col">终点</th><th scope="col">行驶方向</th><th scope="col">长度（m）</th>
                </tr></thead>
                <tbody>
                    <tr v-for="(segment, index) in segmentRows" :key="segment.id">
                        <th scope="row">{{ index + 1 }}</th><td>{{ label(segment.id) }}</td>
                        <td>{{ label(segment.fromId) }}</td><td>{{ label(segment.toId) }}</td>
                        <td>{{ directionLabels[segment.direction] }}</td><td>{{ formatLength(segment.length) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p v-if="section === 'routes' && selectedRoute">{{ routeDetails }}</p>
    </div>
</template>

<script setup>
import {computed, ref} from 'vue';
import {formatAgvEndpointLabel} from '../utils/componentPorts.js';
import {getComponentLabel} from '../utils/componentLabel.js';
import {WAREHOUSE_TYPE} from '../utils/warehouse.js';
import {getAgvNetwork, getAgvRouteSegments, getCustomAgvRouteLength, getShortestAgvPath, getShortestAgvRoutes} from '../utils/agvNetwork.js';

const props = defineProps({
    item: {type: Object, required: true},
    components: {type: Array, required: true},
    section: {type: String, required: true},
});
const network = computed(() => getAgvNetwork(props.components));
const segmentRows = computed(() => [...network.value.segments.values()]);
const directionLabels = {forward: '正向', reverse: '反向', bidirectional: '双向'};
const shortest = computed(() => getShortestAgvRoutes(network.value));
const labels = computed(() => new Map([
    ...network.value.endpoints.map(endpoint => [endpoint.id,
        formatAgvEndpointLabel(getComponentLabel(endpoint.component ?? endpoint), endpoint.portKey)]),
    ...segmentRows.value.map(({id, item}) => [id, `${getComponentLabel(item)}${item.type === WAREHOUSE_TYPE ? ' · AGV轨道' : ''}`]),
]));
const label = id => labels.value.get(id) ?? id;
const segmentLabels = segments => segments.map(segment => label(segment.id)).join('、') || '—';
const formatLength = length => Number.isFinite(length) ? Number(length.toFixed(4)) : '—';
const customRoutes = computed(() => props.item.agvCustomRoutes ?? []);
const routeRows = computed(() => [
    ...shortest.value.rows.map(route => ({...route, key: JSON.stringify([route.fromId, route.toId]),
        name: `${label(route.fromId)} → ${label(route.toId)}`})),
    ...customRoutes.value.map(route => ({...route, key: `custom:${route.name}`, custom: true,
        length: getCustomAgvRouteLength(network.value, route)})),
]);
const selectedKey = ref(null);
const selectedRoute = computed(() => routeRows.value.find(route => route.key === selectedKey.value));
const routeDetails = computed(() => {
    const route = selectedRoute.value;
    if (route.length === null) return '该路线的站点或线段连接已失效。';
    const pathIds = route.custom ? route.pathIds : getShortestAgvPath(shortest.value, route.fromId, route.toId);
    const segments = getAgvRouteSegments(network.value, route.fromId, pathIds);
    return [label(route.fromId), ...segments.flatMap(segment => [label(segment.id), label(segment.toId)])].join(' → ');
});
</script>

<style scoped>
.network-properties { display: grid; gap: 12px; }
.network-scroll { overflow: auto; border: 1px solid #cbd5e1; border-radius: 4px; }
table { width: 100%; min-width: 520px; border-collapse: collapse; text-align: center; }
th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
thead th { background: #eef2f7; white-space: nowrap; }
tr[tabindex] { cursor: pointer; }
tr.selected { background: #eaf2ff; }
</style>
