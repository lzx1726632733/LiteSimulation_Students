<template>
    <div class="property-panel" :class="{'input-selected': ['systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(selectedItem?.type)}">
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
            <div v-else class="prop-list">
                <!-- 基本信息 -->
                <details class="prop-section accordion basic-info-accordion" :key="`${selectedItem.id}-basic`">
                    <summary class="section-title">基本信息</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <div class="prop-row">
                        <span class="prop-key">名称</span>
                        <span class="prop-value">{{ getComponentLabel(selectedItem) }}</span>
                    </div>
                    <div class="prop-row">
                        <span class="prop-key">类型</span>
                        <span class="prop-value">{{ selectedItem.type === 'node' ? '站点' : selectedItem.type }}</span>
                    </div>
                    <template v-if="selectedItem.type === 'connectionLine'">
                        <div class="prop-row">
                            <span class="prop-key">起点</span>
                            <span class="prop-value">{{ fromLabel }}</span>
                        </div>
                        <div class="prop-row">
                            <span class="prop-key">终点</span>
                            <span class="prop-value">{{ toLabel }}</span>
                        </div>
                    </template>
                    <div v-if="selectedItem.type === 'node'" class="prop-row">
                        <span class="prop-key">阴影颜色</span>
                        <input class="color-input" type="color" :value="selectedItem.shadowColor || stationStyle.fill" @input="handleShadowColorChange"/>
                        <span class="color-value">{{ selectedItem.shadowColor || stationStyle.fill }}</span>
                    </div>
                    <template v-if="isProductionPanel">
                        <div class="prop-row">
                            <span class="prop-key">阴影颜色</span>
                            <input class="color-input" type="color" :value="shadowColor" @input="handleShadowColorChange"/>
                            <span class="color-value">{{ shadowColor }}</span>
                        </div>
                        <div v-for="axis in ['x', 'y']" :key="`${selectedItem.id}-basic-${axis}`" class="prop-row dimension-row">
                            <label class="prop-key" :for="`center-coordinate-${axis}`">{{ axis.toUpperCase() }} 坐标</label>
                            <input :id="`center-coordinate-${axis}`" class="property-input" type="number" step="0.01"
                                   :readonly="selectedItem.type === 'connectionLine'" :value="centerCoordinates[axis]" @change="handleCenterCoordinateChange(axis, $event)"
                                   @blur="handleCenterCoordinateChange(axis, $event)"
                                   @keydown.enter.prevent="$event.target.blur()"/>
                            <span class="property-unit">m</span>
                        </div>
                    </template>
                    </div>
                </div>
                </details>
                <!-- 站点 -->
                <details v-if="selectedItem.type === 'node'" class="prop-section accordion station-properties-accordion" open :key="`${selectedItem.id}-station`">
                    <summary class="section-title">站点属性</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <div class="prop-row dimension-row">
                        <label class="prop-key" for="station-type">站点类型</label>
                        <select id="station-type" class="property-input station-type-select" :value="stationStyle.value"
                                @change="handleStationTypeChange">
                            <option v-for="type in STATION_TYPES" :key="type.value" :value="type.value">{{
                                    type.label
                                }}
                            </option>
                        </select>
                    </div>
                    <div class="prop-row dimension-row">
                        <label class="prop-key" for="station-rotation-angle">方向调整</label>
                        <input id="station-rotation-angle" class="property-input" type="number" min="0" max="359.99" step="0.01"
                               :value="rotationAngle" @change="handleRotationAngleChange" @blur="handleRotationAngleChange"/>
                        <span class="property-unit">度</span>
                    </div>
                    <template v-if="stationStyle.value !== 'junction'">
                    <div v-for="dimension in ['width', 'height']" :key="dimension" class="prop-row dimension-row">
                        <label class="prop-key" :for="`station-${dimension}`">{{ dimension === 'width' ? '水平尺寸' : '垂直尺寸' }}</label>
                        <input :id="`station-${dimension}`" class="property-input" type="number" min="0.01" step="0.01"
                               :value="dimension === 'width' ? widthInMeters : heightInMeters"
                               @input="handleDimensionChange(dimension, $event)" @blur="handleDimensionBlur(dimension, $event)"/>
                        <span class="property-unit">m</span>
                    </div>
                    </template>
                    <div class="prop-row station-coordinate-row">
                    <template v-for="axis in ['x', 'y']" :key="axis">
                        <label class="prop-key" :for="`station-coordinate-${axis}`">{{ axis.toUpperCase() }} 坐标</label>
                        <input :id="`station-coordinate-${axis}`" class="property-input" type="number" step="0.01"
                               :value="centerCoordinates[axis]" @change="handleCenterCoordinateChange(axis, $event)"
                               @blur="handleCenterCoordinateChange(axis, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                        <span class="property-unit">m</span>
                    </template>
                    </div>
                    </div>
                </div>
                </details>
                <!-- 是可调整大小的组件：“尺寸与外观” -->
                <details v-if="isResizableComponent && selectedItem.type !== 'node'" :class="['prop-section', 'accordion', { 'input-properties-accordion': isProductionPanel }]"
                         :open="isProductionPanel" :key="`${selectedItem.id}-primary`">
                    <summary class="section-title">{{ isProductionPanel ? primaryTitle : '尺寸与外观' }}</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <div v-if="['systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(selectedItem.type)" class="input-size-row">
                        <label class="input-size-field"><span class="prop-key">水平尺寸</span>
                            <input class="property-input" type="number" min="0.01" step="0.01" :value="widthInMeters"
                                   @input="handleDimensionChange('width', $event)" @blur="handleDimensionBlur('width', $event)"/><span class="property-unit">m</span>
                        </label>
                        <label class="input-size-field"><span class="prop-key">垂直尺寸</span>
                            <input class="property-input" type="number" min="0.01" step="0.01" :value="heightInMeters"
                                   @input="handleDimensionChange('height', $event)" @blur="handleDimensionBlur('height', $event)"/><span class="property-unit">m</span>
                        </label>
                    </div>
                    <div v-else class="prop-row dimension-row">
                        <span class="prop-key">水平尺寸</span>
                        <input class="property-input" type="number" min="0.01" step="0.01" :value="widthInMeters"
                               @input="handleDimensionChange('width', $event)"
                               @blur="handleDimensionBlur('width', $event)"/>
                        <span class="property-unit">m</span>
                    </div>
                    <div v-if="!['systemInput', 'workstation', 'parallelWorkstation', 'buffer', 'assemblyWorkstation', 'disassemblyWorkstation'].includes(selectedItem.type)" class="prop-row dimension-row">
                        <span class="prop-key">垂直尺寸</span>
                        <input class="property-input" type="number" min="0.01" step="0.01" :value="heightInMeters"
                               @input="handleDimensionChange('height', $event)"
                               @blur="handleDimensionBlur('height', $event)"/>
                        <span class="property-unit">m</span>
                    </div>
                    <div v-if="isProductionPanel && selectedItem.type !== 'connectionLine'" class="prop-row dimension-row input-angle-row">
                        <label class="prop-key" for="input-rotation-angle">方向调整</label>
                        <input id="input-rotation-angle" class="property-input" type="number" min="0" max="359.99" step="0.01"
                               :value="rotationAngle" @change="handleRotationAngleChange" @blur="handleRotationAngleChange"/>
                        <span class="property-unit">度</span>
                    </div>
                    <div v-else-if="!isProductionPanel" class="prop-row">
                        <span class="prop-key">方向调整</span>
                        <div class="rotation-buttons">
                            <button type="button" title="顺时针旋转 90°" aria-label="顺时针旋转 90°"
                                    @click="rotateSelectedComponent(1)">
                                <img :src="clockwiseIcon" alt="" draggable="false"/>
                            </button>
                            <button type="button" title="逆时针旋转 90°" aria-label="逆时针旋转 90°"
                                    @click="rotateSelectedComponent(-1)">
                                <img :src="anticlockwiseIcon" alt="" draggable="false"/>
                            </button>
                        </div>
                    </div>
                    <div v-if="selectedItem.type !== 'node' && !isProductionPanel" class="prop-row dimension-row">
                        <span class="prop-key">阴影颜色</span>
                        <input class="color-input" type="color" :value="shadowColor" @input="handleShadowColorChange"/>
                        <span class="color-value">{{ shadowColor }}</span>
                    </div>

                    <AssemblyBufferProperties v-if="['assemblyWorkstation', 'disassemblyWorkstation'].includes(selectedItem.type)" :key="selectedItem.id" :item="selectedItem" :components="placedComponents"
                        @change="emit('update-component-properties', {id: selectedItem.id, ...$event})"/>
                    <AssemblyTableProperties v-if="selectedItem.type === 'assemblyWorkstation'" :key="selectedItem.id" :item="selectedItem" :components="placedComponents"
                        @change="emit('update-component-properties', {id: selectedItem.id, ...$event})"/>
                    <DisassemblyTableProperties v-if="selectedItem.type === 'disassemblyWorkstation'" :key="selectedItem.id" :item="selectedItem" :components="placedComponents"
                        @change="emit('update-component-properties', {id: selectedItem.id, ...$event})"/>
                    <EquipmentProperties v-if="['workstation', 'parallelWorkstation', 'buffer'].includes(selectedItem.type)" :key="selectedItem.id" :item="selectedItem"
                        @change="emit('update-component-properties', {id: selectedItem.id, ...$event})"/>
                    <InputPropertiesFields v-if="selectedItem.type === 'systemInput'" :item="selectedItem"
                        @change="emit('update-component-properties', {id: selectedItem.id, ...$event})"
                        @edit-rules="emit('open-dialog', {itemId: selectedItem.id, dialogType: 'input-rule'})"/>
                    <template v-if="isProductionPanel">
                        <template v-for="group in portGroups" :key="`${selectedItem.id}-input-${group.key}`">
                            <div v-for="port in group.ports" :key="port.key" class="prop-row port-row">
                                <span class="prop-key">{{ group.key === 'conveyor' ? '传送带' : 'AGV' }}{{ port.label }}</span>
                                <div class="port-coordinate-fields">
                                <label v-for="axis in ['x', 'y']" :key="axis" class="port-coordinate"><span>{{ axis.toUpperCase() }}</span>
                                    <input class="property-input" type="number" step="any" :disabled="!port.enabled"
                                           :value="port.offset[axis]" :min="-portLimits[axis]" :max="portLimits[axis]"
                                           @blur="handlePortCoordinateChange(port.key, axis, $event)" @keydown.enter.prevent="$event.target.blur()"/>
                                </label>
                                </div>
                                <span class="property-unit">m</span>
                                <label class="port-edit-toggle"><input type="checkbox" :checked="port.enabled"
                                    @change="handlePortAvailabilityChange(port.key, $event.target.checked)"/>启用</label>
                            </div>
                        </template>
                        <p v-if="portError" class="port-error" role="status">{{ portError }}</p>
                    </template>
                    </div>
                </div>
                </details>
                <!-- 两条连接线 -->
                <details v-if="selectedItem.type === 'connectionLine' || selectedItem.type === 'AGVpath'" :class="['prop-section', 'accordion', {'input-properties-accordion': isProductionPanel, 'agv-properties-accordion': selectedItem.type === 'AGVpath'}]" open :key="selectedItem.id + '-connection'">
                    <summary class="section-title">{{ selectedItem.type === 'connectionLine' ? '传送带属性' : 'AGV路径属性' }}</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <div class="prop-row dimension-row">
                        <span id="connection-affected-endpoint-label" class="prop-key">更改时影响</span>
                        <div class="connection-endpoint-options" role="radiogroup" aria-labelledby="connection-affected-endpoint-label"
                             title="编辑直线长度或角度时，移动该线段所选的一端。若该端连着站点或组件，则移动整个站点或组件。">
                            <label v-for="option in connectionEndpointOptions" :key="option.value" class="square-radio-label">
                                <input type="radio" class="square-radio" :name="`connection-endpoint-${selectedItem.id}`"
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
                    <div v-if="selectedItem.type === 'connectionLine'" class="prop-row dimension-row">
                        <label class="prop-key" for="conveyor-width">传送带宽度</label>
                        <input id="conveyor-width" class="property-input" type="number" min="0" step="any"
                               :value="conveyorWidth" title="仅调整画布显示宽度，单位为米"
                               @change="handleConnectionPropertyChange('conveyorWidth', $event)"
                               @blur="handleConnectionPropertyChange('conveyorWidth', $event)"
                               @keydown.enter.prevent="$event.target.blur()"/>
                        <span class="property-unit">m</span>
                    </div>
                    <div v-if="selectedItem.type === 'connectionLine'" class="prop-row dimension-row">
                        <label class="prop-key" for="connection-workpiece-speed">传送带速度</label>
                        <input id="connection-workpiece-speed" class="property-input" type="number" min="0" step="0.01"
                               :value="connectionWorkpieceSpeed"
                               @change="handleConnectionPropertyChange('workpieceSpeed', $event)"
                               @blur="handleConnectionPropertyChange('workpieceSpeed', $event)"
                               @keydown.enter.prevent="$event.target.blur()"/>
                        <span class="property-unit">m/s</span>
                    </div>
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
                </div>
                </details>
                <!-- 普通控件和站点：可编辑的中心点物理坐标 -->
                <details v-else-if="!isProductionPanel && selectedItem.type !== 'node'" class="prop-section accordion">
                    <summary v-if="selectedItem.type !== 'systemInput'" class="section-title">中心点物理坐标与端口</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <template v-if="selectedItem.type !== 'systemInput'">
                    <div v-for="axis in ['x', 'y']" :key="`${selectedItem.id}-${axis}`" class="prop-row dimension-row">
                        <label class="prop-key" :for="`center-coordinate-${axis}`">{{ axis.toUpperCase() }} 坐标</label>
                        <input
                            :id="`center-coordinate-${axis}`"
                            class="property-input"
                            type="number"
                            step="0.01"
                            :value="centerCoordinates[axis]"
                            @change="handleCenterCoordinateChange(axis, $event)"
                            @blur="handleCenterCoordinateChange(axis, $event)"
                            @keydown.enter.prevent="$event.target.blur()"
                        />
                        <span class="property-unit">m</span>
                    </div>
                    </template>
                    <template v-if="selectedItem.type !== 'systemInput'">
                    <div v-for="group in portGroups" :key="`${selectedItem.id}-${group.key}`" class="component-ports">
                        <div class="section-title port-section-title">
                            {{ group.title }}
                            <span class="port-legend" aria-hidden="true">
                                <span :class="{round: group.key === 'conveyor'}" :style="{color: COMPONENT_PORT_COLORS.load}" title="上料点"></span>
                                <span :class="{round: group.key === 'conveyor'}" :style="{color: COMPONENT_PORT_COLORS.unload}" title="下料点"></span>
                            </span>
                        </div>
                        <div v-for="port in group.ports" :key="port.key" class="prop-row port-row">
                            <span class="prop-key">{{ port.label }}</span>
                            <label v-for="axis in ['x', 'y']" :key="axis" class="port-coordinate">
                                <span>{{ axis.toUpperCase() }}</span>
                                <input class="property-input" type="number" step="any" :disabled="!port.enabled"
                                       :value="port.offset[axis]" :min="-portLimits[axis]" :max="portLimits[axis]"
                                       :aria-label="`${group.title} ${port.label} ${axis.toUpperCase()} 坐标（米）`"
                                       :title="`相对组件中心，范围 ${-portLimits[axis]} 至 ${portLimits[axis]} 米`"
                                       @blur="handlePortCoordinateChange(port.key, axis, $event)"
                                       @keydown.enter.prevent="$event.target.blur()"/>
                            </label>
                            <label class="port-edit-toggle"><input type="checkbox" :checked="port.enabled" :aria-label="`启用${group.title}${port.label}`"
                                @change="handlePortAvailabilityChange(port.key, $event.target.checked)"/>启用</label>
                        </div>
                    </div>
                    </template>
                    <p v-if="portError" class="port-error" role="status">{{ portError }}</p>

                                    </div>
                </div>
                </details>
                <details v-if="circleRadius !== null" class="prop-section accordion">
                    <summary class="section-title">圆形属性</summary>
                    <div class="accordion-body" tabindex="0">
                    <div class="accordion-fields">
                    <div class="prop-row dimension-row">
                        <label class="prop-key" for="circle-radius">半径</label>
                        <input id="circle-radius" :key="selectedItem.id" class="property-input" type="number"
                               :min="MIN_CIRCLE_RADIUS" step="any" :value="circleRadius"
                               @blur="handleCircleRadiusBlur" @keydown.enter.prevent="$event.target.blur()"/>
                        <span class="property-unit">m</span>
                    </div>
                                    </div>
                </div>
                </details>
            </div>
        </div>
    </div>
</template>

<script setup>
import {computed, ref, useId, watch} from "vue";
import {getComponentLabel} from "../utils/componentLabel.js";
import {STATION_TYPES, getStationType, getComponentBounds, getComponentFootprint, getComponentCenter, getComponentQuarterTurns} from "../utils/stations.js";
import clockwiseIcon from "../assets/icons/clockwise.svg";
import EquipmentProperties from './EquipmentProperties.vue';
import AssemblyBufferProperties from './AssemblyBufferProperties.vue';
import AssemblyTableProperties from './AssemblyTableProperties.vue';
import DisassemblyTableProperties from './DisassemblyTableProperties.vue';
import InputPropertiesFields from './InputPropertiesFields.vue';
import anticlockwiseIcon from "../assets/icons/anticlockwise.svg";
import {AGV_PATH_DIRECTIONS, getAgvPathDirection} from "../utils/agvPath.js";
import {CIRCULAR_OBSTACLE_TYPE, getCircleRadius, getDefaultShadowColor, MIN_CIRCLE_RADIUS, RESIZABLE_COMPONENT_TYPES} from "../utils/componentAppearance.js";
import {DEFAULT_WORKPIECE_SPEED, getConveyorWidth, getEditableRouteGeometry} from "../utils/connectionLine.js";
import {COMPONENT_PORT_COLORS, areComponentPortsEnabled, getComponentPorts,
    getComponentPortOffset, isValidComponentPortOffset} from "../utils/componentPorts.js";
// 声明接受父组件传来的两个对象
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
const emit = defineEmits(["update-component-properties", "update-component-position", "open-dialog"]);
const productionNames = {systemInput: '输入', systemOutput: '输出', workstation: '设备', parallelWorkstation: '加工站', assemblyWorkstation: '装配站', disassemblyWorkstation: '拆卸站', buffer: '缓冲区', connectionLine: '传送带'};
const isProductionPanel = computed(() => Boolean(productionNames[props.selectedItem?.type]));
const primaryTitle = computed(() => productionNames[props.selectedItem?.type] + '属性');
const pathDirectionGroup = useId();
const pathDirection = computed(() => getAgvPathDirection(props.selectedItem));
const pathDirectionOptions = [
    {value: 'forward', label: '正向', title: '按初始连线方向行驶'},
    {value: 'reverse', label: '反向', title: '按初始连线的反方向行驶'},
    {value: 'bidirectional', label: '双向', title: '允许两个方向通行'},
];

const circleRadius = computed(() => props.selectedItem?.type === CIRCULAR_OBSTACLE_TYPE
    ? Number(getCircleRadius(props.selectedItem).toPrecision(8)) : null);

function handleCircleRadiusBlur(event) {
    const input = event.target;
    const radius = Number(input.value);
    if (circleRadius.value === null) return;
    if (Number.isFinite(radius) && radius >= MIN_CIRCLE_RADIUS && radius !== circleRadius.value) {
        emit("update-component-properties", {id: props.selectedItem.id, circleRadius: radius});
    }
    input.value = String(circleRadius.value);
}
const componentPorts = computed(() => getComponentPorts(props.selectedItem).map(port => ({
    ...port, offset: getComponentPortOffset(props.selectedItem, port.key), enabled: areComponentPortsEnabled(props.selectedItem, port.key),
})));
const portGroups = computed(() => [
    {key: 'conveyor', title: '传送带上下料点'},
    {key: 'agv', title: 'AGV上下料点'},
].map(group => ({...group,
    ports: componentPorts.value.filter(port => port.group === group.key),
})).filter(group => group.ports.length));
const portError = ref('');

watch(() => props.selectedItem?.id, () => { portError.value = ''; });

function handlePortAvailabilityChange(key, enabled, owner = props.selectedItem) {
    portError.value = '';
    emit('update-component-properties', {id: owner.id, portAvailability: {key, enabled}});
}

function handlePortCoordinateChange(key, axis, event, owner = props.selectedItem) {
    const definition = getComponentPorts(owner).find(entry => entry.key === key);
    const port = definition && {...definition, offset: getComponentPortOffset(owner, key)};
    if (!port || !areComponentPortsEnabled(owner, port.key)) return;
    const raw = event.target.value.trim();
    const point = {...port.offset, [axis]: raw === '' ? NaN : Number(raw)};
    if (!isValidComponentPortOffset(owner, point)) {
        event.target.value = String(port.offset[axis]);
        portError.value = `${port.label} ${axis.toUpperCase()} 坐标应在 ${-portLimits.value[axis]} 至 ${portLimits.value[axis]} 米之间。`;
        return;
    }
    portError.value = '';
    event.target.value = String(point[axis]);
    if (point[axis] !== port.offset[axis]) {
        emit('update-component-properties', {id: owner.id, portOffset: {key, point}});
    }
}

const connectionGeometry = computed(() => getEditableRouteGeometry(props.selectedItem, props.placedComponents));
const connectionWorkpieceSpeed = computed(() => props.selectedItem?.workpieceSpeed ?? DEFAULT_WORKPIECE_SPEED);
const conveyorWidth = computed(() => getConveyorWidth(props.selectedItem));
const connectionEndpointOptions = [{value: 'to', label: '终点'}, {value: 'from', label: '起点'}];
const connectionAffectedEndpoint = computed(() => props.selectedItem?.affectedEndpoint === 'from' ? 'from' : 'to');
const formatConnectionNumber = value => Number(value).toFixed(2);
const formatWaypoint = point => '(' + formatConnectionNumber(point.x) + ', ' + formatConnectionNumber(point.y) + ')';
const readConnectionNumber = value => String(value).trim() === '' ? NaN : Number(value);

const handleConnectionPropertyChange = (field, event) => {
    if (props.selectedItem?.type !== 'connectionLine') return;
    const isWidth = field === 'conveyorWidth';
    const current = isWidth ? conveyorWidth.value : connectionWorkpieceSpeed.value;
    const value = readConnectionNumber(event.target.value);
    if (!Number.isFinite(value) || value < 0 || (isWidth && value === 0)) {
        event.target.value = String(current);
        return;
    }
    if (value !== current) emit('update-component-properties', {id: props.selectedItem.id, [field]: value});
};

function openConnectionSegment(row) {
    emit('open-dialog', {itemId: props.selectedItem.id, dialogType: 'connection-segment', rowIndex: row.index});
}
function openConnectionRadius(row) {
    emit('open-dialog', {itemId: props.selectedItem.id, dialogType: 'connection-radius', rowIndex: row.index});
}

const shadowColor = computed(() => props.selectedItem?.shadowColor || getDefaultShadowColor(props.selectedItem?.type));
const stationStyle = computed(() => getStationType(props.selectedItem));
const handleStationTypeChange = (event) => {
    emit("update-component-properties", {id: props.selectedItem.id, stationType: event.target.value});
};

// 按 id 找出对象的显示名称（名称+序号），找不到则提示已删除
const resolveLabel = (id) => {
    const target = props.placedComponents.find((item) => item.id === id);
    return target ? getComponentLabel(target) : "（对象已删除）";
};

const fromLabel = computed(() =>
    props.selectedItem ? resolveLabel(props.selectedItem.fromId) : "",
);

const toLabel = computed(() =>
    props.selectedItem ? resolveLabel(props.selectedItem.toId) : "",
);

// 站点存中心，其他控件存左下角；统一按 0.01m 精度显示中心，允许负坐标。
const centerCoordinates = computed(() => {
    const item = props.selectedItem;
    if (!item) return {x: 0, y: 0};
    if (item.type === 'connectionLine') {
        const nodes = connectionGeometry.value?.nodes ?? [];
        return Object.fromEntries(['x', 'y'].map(axis => [axis, nodes.length ? Number(((Math.min(...nodes.map(p => p[axis])) + Math.max(...nodes.map(p => p[axis]))) / 2).toFixed(2)) : 0]));
    }
    if (item.type === 'AGVpath') return {x: 0, y: 0};
    const center = getComponentCenter(item);
    return {x: Number(center.x.toFixed(2)), y: Number(center.y.toFixed(2))};
});

// 完成输入后提交；清空或尚未输完负号时不移动控件，失焦恢复原坐标。
const handleCenterCoordinateChange = (axis, event) => {
    const item = props.selectedItem;
    if (!item || item.type === "connectionLine" || item.type === "AGVpath") return;
    const rawValue = event.target.value.trim();
    const inputValue = Number(rawValue);
    if (rawValue === "" || !Number.isFinite(inputValue)) {
        event.target.value = String(centerCoordinates.value[axis]);
        return;
    }
    const value = Number(inputValue.toFixed(2));
    event.target.value = String(value);
    if (value === centerCoordinates.value[axis]) return;
    const position = {id: item.id, x: item.x, y: item.y};
    const offset = getComponentCenter(item)[axis] - item[axis];
    position[axis] = Number((value - offset).toFixed(10));
    // 共用拖动的更新事件，使站点关联的 AGV 路径也同步更新。
    emit("update-component-position", position);
    event.target.value = String(centerCoordinates.value[axis]);
};

const isResizableComponent = computed(() =>
    Boolean(props.selectedItem && RESIZABLE_COMPONENT_TYPES.has(props.selectedItem.type)),
);
const rotationAngle = computed(() => Number((((props.selectedItem?.rotationAngle ?? 0) + getComponentQuarterTurns(props.selectedItem) * 90) % 360).toFixed(2)));
function handleRotationAngleChange(event) {
    const raw = event.target.value.trim();
    const angle = Number(raw);
    if (raw === '' || !Number.isFinite(angle) || angle < 0 || angle >= 360) {
        event.target.value = String(rotationAngle.value.toFixed(2));
        return;
    }
    const normalized = Number(angle.toFixed(2));
    event.target.value = normalized.toFixed(2);
    if (normalized !== rotationAngle.value) {
        emit('update-component-properties', {id: props.selectedItem.id, rotationAngle: normalized});
    }
}
function rotateSelectedComponent(rotationDelta) {
    if (isResizableComponent.value) {
        emit("update-component-properties", {id: props.selectedItem.id, rotationDelta});
    }
}

const footprint = computed(() => props.selectedItem ? getComponentFootprint(props.selectedItem) : null);
const dimensionBounds = computed(() => ['systemInput', 'node'].includes(props.selectedItem?.type) ? getComponentBounds(props.selectedItem) : footprint.value);
const portLimits = computed(() => ({x: (footprint.value?.width ?? 0) / 2, y: (footprint.value?.height ?? 0) / 2}));
watch([() => footprint.value?.width, () => footprint.value?.height], () => { portError.value = ''; });
// 尺寸已直接以米存储，这里只做 2 位小数显示（与输入框 step 0.01 一致）
const widthInMeters = computed(() => Number(dimensionBounds.value?.width.toFixed(2) ?? 0));
const heightInMeters = computed(() => Number(dimensionBounds.value?.height.toFixed(2) ?? 0));

function modelDimension(dimension) {
    if (props.selectedItem?.type === 'node') return dimension;
    if (getComponentQuarterTurns(props.selectedItem) % 2 === 0) return dimension;
    return dimension === 'width' ? 'height' : 'width';
}

const handleDimensionChange = (dimension, event) => {
    const inputValue = Number(event.target.value);
    // 允许用户输入过程中的任意值（米），不做限制
    if (!isNaN(inputValue) && inputValue > 0) {
        emit("update-component-properties", {id: props.selectedItem.id, [modelDimension(dimension)]: inputValue});
    }
};

const handleDimensionBlur = (dimension, event) => {
    const inputValue = Number(event.target.value);
    // 失焦时应用最小值限制（0.01 米）
    const meters = Math.max(0.01, inputValue || 0.01);
    const current = dimension === 'width' ? widthInMeters : heightInMeters;
    if (Number.isFinite(meters) && meters !== inputValue) {
        emit("update-component-properties", {id: props.selectedItem.id, [modelDimension(dimension)]: meters});
    }
    event.target.value = String(current.value);
};

const handleShadowColorChange = (event) => {
    emit("update-component-properties", {id: props.selectedItem.id, shadowColor: event.target.value});
};

</script>

<style scoped>
.input-selected .accordion .accordion-fields { min-width: 520px; }
.input-selected .basic-info-accordion .color-value { flex: 1; }

.input-selected .basic-info-accordion .dimension-row,
.input-selected .input-properties-accordion .dimension-row,
.input-selected .input-properties-accordion .prop-row.port-row {
    display: grid;
    grid-template-columns: 104px minmax(0, 1fr) 20px 54px;
    gap: 8px;
}
.input-selected .input-size-row { grid-template-columns: 104px minmax(0, 1fr) 20px 76px minmax(0, 1fr) 20px 54px; gap: 8px; }
.input-selected .port-coordinate-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.input-selected .port-coordinate { display: grid; grid-template-columns: 12px minmax(0, 1fr); gap: 4px; }
.input-selected .port-coordinate .property-input { width: 100%; min-width: 0; height: 28px; }
.input-selected .dimension-row .property-input { box-sizing: border-box; width: 100%; min-width: 0; height: 28px; }
.property-panel {
    --property-field-width: 140px;
    --property-label-width: 104px;
}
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
.connection-edit-error { margin: 0; color: #b91c1c; font-size: 12px; }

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
.btn {
    display: flex;
    border-radius: 8px;
    border: none;
    background-color: #fefefe;
    align-items: center;
    padding: 4px 6px;
    margin-right: 6px;
    user-select: none;
    cursor: pointer;
}
.btn:hover {
    background-color: #e8eaf0;
}
.btn-img {
    width: 18px;
    height: 18px;
    margin-right: 4px;
    user-select: none;
    -webkit-user-drag: none;
}

.station-type-select {
    flex: 1;
    min-width: 110px;
}

.station-color {
    width: 28px;
    height: 18px;
    border: 2px solid;
    border-radius: 2px;
}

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
.accordion-fields { display: flex; flex-direction: column; gap: 12px; min-width: 360px; }
.input-properties-accordion .accordion-fields { min-width: 560px; }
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
.input-properties-accordion { order: -2; }
.basic-info-accordion { order: -1; }
.station-properties-accordion { order: -2; }
.agv-properties-accordion { order: -2; }
.agv-properties-accordion .prop-row {
    display: grid;
    grid-template-columns: var(--property-label-width) minmax(0, 1fr);
    gap: 8px;
}
.agv-properties-accordion .path-direction-control { box-sizing: border-box; width: 100%; max-width: none; }
.agv-properties-accordion .connection-table {
    margin-left: calc(var(--property-label-width) + 8px);
    width: calc(100% - var(--property-label-width) - 8px);
}
.station-properties-accordion .accordion-fields { min-width: 460px; }
.station-properties-accordion .dimension-row {
    display: grid;
    grid-template-columns: var(--property-label-width) minmax(0, 1fr) 20px;
    gap: 8px;
}
.station-properties-accordion .station-coordinate-row {
    display: grid;
    grid-template-columns: var(--property-label-width) minmax(0, 1fr) 20px 52px minmax(0, 1fr) 20px;
    gap: 8px;
}
.station-coordinate-row .prop-key { width: auto; }
.station-properties-accordion .property-input {
    width: 100%;
    min-width: 0;
    height: 28px;
}
.input-properties-accordion > summary { order: -2; }
.input-angle-row { order: -1; }
.input-size-row { display: grid; grid-template-columns: var(--property-label-width) var(--property-field-width) 20px 76px var(--property-field-width) 20px; align-items: center; gap: 8px; font-size: 13px; }
.input-size-field { display: contents; }
.input-size-field .prop-key {
    width: auto; text-align: right; min-width: 0; }
.input-size-field .property-input { box-sizing: border-box; width: 100%; min-width: 0; }
.input-properties-accordion .dimension-row { display: grid; grid-template-columns: var(--property-label-width) var(--property-field-width) 20px 54px; column-gap: 8px; row-gap: 6px; }
.input-properties-accordion .dimension-row .property-input,
.input-properties-accordion .dimension-row select { box-sizing: border-box; width: 100%; min-width: 0; }
.input-properties-accordion .property-action-button { grid-column: 3 / 5; justify-self: start; }
.property-action-button { display: grid; place-items: center; box-sizing: border-box; width: 29px; height: 29px; padding: 4px; border: 1px solid #a8bdd8; border-radius: 4px; background: #eaf2ff; cursor: pointer; box-shadow: 0 1px 2px #0f172a12; }
.property-action-button:hover { background: #dbeafe; border-color: #6094d8; }
.property-action-button:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.property-action-button img { width: 18px; height: 18px; }

.input-properties-accordion .component-ports { padding-top: 8px; border-top: 1px solid #e2e8f0; }
.input-properties-accordion .port-section-title { border: 0; padding-bottom: 2px; font-size: 12px; color: #64748b; }
.port-edit-toggle { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; cursor: pointer; color: #475569; }
.port-edit-toggle input { margin: 0; accent-color: #2563eb; }
.input-properties-accordion .prop-row.port-row { grid-template-columns: var(--property-label-width) max-content 20px 54px; column-gap: 8px; padding-right: 0; align-items: center; }
.input-properties-accordion .port-edit-toggle { grid-column: 4; grid-row: 1; }
.input-properties-accordion .port-coordinate > span { flex: 0 0 auto; font-size: 12px; }
.port-coordinate-fields { display: grid; grid-template-columns: repeat(2, max-content); gap: 8px; min-width: 0; }
.input-properties-accordion .property-input { height: 29px; }
.input-properties-accordion .property-input:disabled { background: #f1f5f9; color: #94a3b8; cursor: not-allowed; }

.dimension-row {
    align-items: center;
}
.component-ports { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.port-section-title { display: flex; align-items: center; gap: 8px; }
.port-legend { display: inline-flex; align-items: center; gap: 5px; }
.port-legend span { width: 10px; height: 10px; border: 2px solid currentColor; background: white; }
.port-legend .round { border-radius: 50%; }
.port-enable-row { width: fit-content; cursor: pointer; }
.port-enable-row input { accent-color: #0780ff; }
.prop-row.port-row { display: grid; grid-template-columns: var(--property-label-width) max-content max-content; gap: 8px; }
.port-coordinate { display: flex; align-items: center; gap: 4px; color: #6b7280; min-width: 0; }
.port-coordinate .property-input { box-sizing: border-box; width: var(--property-field-width); min-width: var(--property-field-width); flex: 0 0 var(--property-field-width); }
.port-coordinate .property-input:disabled { background: #f3f4f6; color: #9ca3af; cursor: not-allowed; }
.port-error { margin: 0; color: #b91c1c; font-size: 12px; }

.rotation-buttons { display: flex; gap: 6px; }
.rotation-buttons button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 28px;
    padding: 0;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    background: #fff;
    cursor: pointer;
}
.rotation-buttons button:hover { background: #eff6ff; }
.rotation-buttons img { width: 16px; height: 16px; }

.property-input {
    box-sizing: border-box;
    width: var(--property-field-width);
    min-width: var(--property-field-width);
    flex: 0 0 var(--property-field-width);
    padding: 4px 8px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    font-size: 13px;
    color: #1f2937;
}

.property-unit,
.color-value {
    color: #6b7280;
    font-size: 12px;
}

.color-input {
    width: 34px;
    height: 26px;
    padding: 1px;
    border: 1px solid #d1d5db;
    border-radius: 3px;
    background: #ffffff;
}

.section-title {
    font-size: 13px;
    font-weight: 600;
    color: #1f2937;
    padding-bottom: 6px;
    border-bottom: 1px solid #e5e7eb;
    user-select: none;
}

.prop-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
}

.prop-key {
    flex: 0 0 var(--property-label-width);
    width: var(--property-label-width);
    min-width: 0;
    text-align: right;
    color: #6b7280;
    user-select: none;
    white-space: nowrap;
}

.prop-value {
    flex: 1;
    color: #374151;
    word-break: break-all;
}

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

@media (prefers-reduced-motion: reduce) {
    .path-direction-control::before { transition: none; }
}

</style>
