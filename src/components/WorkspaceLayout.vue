<template>
    <div v-show="active" class="workspace-layout">
        <!-- 左侧资源面板 -->
        <div class="left-panel panel-box" :style="{ width: leftPanelWidth + 'px' }"
             data-workspace-panel="model-tree" role="region" aria-label="模型树" tabindex="0" @pointerdown="focusPanel">
            <ResourceSidebar
                :placedComponents="placedComponents"
                :selectedId="selectedId"
                :selectedIds="selectedIds"
                @select-component="selectTreeMember"
                @select-components="handleSelectComponents"
                @group-menu="openGroupMenu"
                @toggle-component-selection="handleToggleComponentSelection"
                @focus-component="handleTreeFocusComponent"
                @remove-component="handleRemoveComponent"
                @add-log="handleAddLog"
            />
        </div>

        <!-- 左侧面板分割条 -->
        <div
            class="resizer resizer-vertical"
            @mousedown="startResizeLeft"
        >
            <div class="resizer-line"></div>
        </div>

        <!-- 中间区域容器 -->
        <div class="center-container">
            <!-- 画布上的工具栏 -->
            <div class="canvas-toolbar">
                <SimulationToolbar/>
                <span class="separator" aria-hidden="true"></span>
                <div class="canvas-view-controls" role="group" aria-label="画布显示">
                    <span v-for="item in canvasToolBarMenus" :key="item.id" class="toolbar-button-tooltip"
                          v-bootstrap-tooltip data-bs-placement="top" :data-bs-title="item.name">
                        <label class="btn coordinate-system-toggle">
                            <img class="btn-img" :src="item.icon" alt=""/>
                            <input v-model="canvasVisibility[item.id]" type="checkbox"
                                   :aria-label="item.id === 'autoAlignment' ? '启用自动对齐' : '显示' + item.name"/>
                        </label>
                    </span>
                </div>
            </div>
            <!-- 上部画布区域 -->
            <div class="canvas-panel panel-box" data-workspace-panel="canvas"
                 role="region" aria-label="画布" tabindex="-1" @pointerdown="focusPanel">
                <DesignCanvas
                    :placement-modifier="placementModifier"
                    :active="active"
                    ref="designCanvas"
                    :activeControl="activeControl"  tips="父组件调用子组件时顺便传参"
                    :placedComponents="placedComponents"
                    :show-coordinate-system="canvasVisibility['coordinate-system']"
                    :show-grid="canvasVisibility.grid"
                    :show-names="canvasVisibility.names"
                    :auto-alignment="canvasVisibility.autoAlignment"
                    :selectedId="selectedId"
                    :selectedIds="selectedIds"
                    @placement-done="emit('placement-done')"
                    @add-log="handleAddLog"
                    @component-placed="handleComponentPlaced"
                    @select-component="handleSelectComponent"
                    @select-components="handleSelectComponents"
                    @group-menu="openGroupMenu"
                    @canvas-drag-start="beginCanvasEdit"
                    @canvas-drag-end="endCanvasEdit"
                    @update-component-position="handleUpdateComponentPosition"
                    @update-component-positions="handleUpdateComponentPositions"
                    @resize-obstacle-edge="handleResizeObstacleEdge"
                    @update-component-properties="handleUpdateComponentProperties"
                    @rename-component="handleRenameComponent"
                    @open-component-properties="openComponentProperties"
                />
            </div>

            <!-- 控制台分割条 -->
            <div
                class="resizer resizer-horizontal"
                @mousedown="startResizeBottom"
            >
                <div class="resizer-line"></div>
            </div>

            <!-- 底部控制台 -->
            <div class="bottom-panel panel-box" :style="{ height: bottomPanelHeight + 'px' }"
                 data-workspace-panel="console" role="region" aria-label="日志和控制台" tabindex="0" @pointerdown="focusPanel">
                <ConsolePanel ref="consolePanel" :logs="logs"/>
            </div>
        </div>

        <!-- 右侧属性面板分割条 -->
        <div
            class="resizer resizer-vertical"
            @mousedown="startResizeRight"
        >
            <div class="resizer-line"></div>
        </div>

        <!-- 右侧属性面板 -->
        <div class="right-panel panel-box" :style="{ width: rightPanelWidth + 'px' }"
             data-workspace-panel="properties" role="region" aria-label="属性面板" tabindex="0" @pointerdown="focusPanel">
            <div v-if="selectedGroup" class="group-panel">
                <strong>组群属性</strong>
                <label>名称 <input :key="selectedGroup.id" :value="selectedGroup.name" maxlength="40"
                    @keydown.enter.prevent="$event.target.blur()" @change="renameGroup($event.target)"/></label>
                <span>组内控件（{{ selectedGroup.members.length }}）</span>
                <button v-for="member in selectedGroup.members" :key="member.id" type="button"
                        @click="handleSelectComponent(member.id)">{{ getComponentLabel(member) }}</button>
            </div>
            <PropertyPanel v-else
                :selectedItem="selectedComponent"
                :placedComponents="placedComponents"
                @update-component-properties="handleUpdateComponentProperties"
                @update-component-position="handleUpdateComponentPosition"
                @open-dialog="openDialog"
                @open-component-properties="openComponentProperties"
            />
        </div>
        <div v-if="groupMenu && currentGroupAction" class="group-menu" role="menu"
             :style="{left: groupMenu.x + 'px', top: groupMenu.y + 'px'}" @pointerdown.stop @contextmenu.prevent>
            <button type="button" role="menuitem" @click="applyGroupAction">{{ currentGroupAction.label }}</button>
        </div>
    </div>
    <ComponentPropertiesDialog v-if="active && componentPropertiesDraft" ref="componentPropertiesDialog"
                               :key="componentPropertiesDraft.id" :item="componentPropertiesDraft"
                               :placed-components="componentPropertiesComponents" :has-basic-changes="hasBasicPropertyChanges"
                               :has-pending-editor="!!activeDialog?.componentDraft"
                               :apply-draft="applyComponentProperties"
                               @close="closeComponentProperties" @open-dialog="openComponentPropertyEditor"
                               @edit-basic="stageComponentProperties"/>
    <InputRuleDialog :components="activeDialog?.componentDraft ? componentPropertiesComponents : placedComponents" v-if="active && activeDialog?.dialogType === 'input-rule' && dialogItem"
                     :key="activeDialog.key" :item="dialogItem" @close="activeDialog = null" @save="saveDialog"/>
    <ObstacleEditDialog v-else-if="active && dialogItem && ['triangle-definition', 'wall-exits'].includes(activeDialog?.dialogType)"
                        :key="activeDialog.key" :item="dialogItem" :dialog-type="activeDialog.dialogType"
                        :validate="validateObstacleDefinition" @close="activeDialog = null" @save="saveDialog"/>
    <Dialog v-else-if="active && activeDialog && dialogItem"
            :key="activeDialog.key"
            :item="dialogItem" :dialog-type="activeDialog.dialogType"
            :connection-corner="dialogConnectionCorner"
            :connection-segment="activeDialog.segment"
            @close="activeDialog = null" @save="saveDialog"/>
</template>

<script setup>
import {expandFlowGroup, flowError} from '../utils/processFlow.js'
import {componentGroups, detachGroup, groupAction, makeGroup} from '../utils/componentGroups.js'
import {supportsPropertyDialog} from '../config/properties/index.js';
import {ref, computed, watch, onMounted, onBeforeUnmount} from 'vue'
import ResourceSidebar from './ResourceSidebar.vue'
import DesignCanvas from './DesignCanvas.vue'
import SimulationToolbar from './SimulationToolbar.vue'
import PropertyPanel from './PropertyPanel.vue'
import ComponentPropertiesDialog from './ComponentPropertiesDialog.vue'
import {partRegistry, checkPartChanges} from '../utils/partTypeRegistry.js'
import InputRuleDialog from './InputRuleDialog.vue'
import ObstacleEditDialog from './ObstacleEditDialog.vue'
import {getAssemblyBufferError} from '../utils/assemblyBuffer.js'
import {getAssemblyTableError, copyAssemblyRows} from '../utils/assemblyTable.js'
import {getDisassemblyTableError, copyDisassemblyRows} from '../utils/disassemblyTable.js'
import {INPUT_PROPERTY_DEFAULTS, isValidInputProperty, createNextInputRule, copyInputRule, getInputRuleValidationMessage} from '../utils/inputRules.js'
import Dialog from './Dialog.vue'
import ConsolePanel from './ConsolePanel.vue'
import {getComponentLabel} from '../utils/componentLabel.js'
import {STATION_TYPES, getStationType, getNextStationIndex, getComponentCenter, getComponentFootprint, getComponentQuarterTurns, getShapeOutline} from '../utils/stations.js'
import {CIRCULAR_OBSTACLE_TYPE, getCircleRadius, MIN_CIRCLE_RADIUS, RECTANGULAR_OBSTACLE_TYPE, RESIZABLE_COMPONENT_TYPES} from '../utils/componentAppearance.js'
import {AGV_PATH_DIRECTIONS, getAgvPathDirection, getPathParameters} from '../utils/agvPath.js'
import {menuControls, singleInstanceMessages} from "@/config/controlMenuData";
import {canvasToolBarMenus} from '../config/canvasToolBarMenuData.js'
import {createBootstrapTooltipDirective} from '../assets/bootstrap/tooltipController.js'
import {WORKSTATION_PROPERTY_DEFAULTS, PARALLEL_WORKSTATION_PROPERTY_DEFAULTS, isValidWorkstationProperty, isValidParallelWorkstationProperty, ensureParallelWorkstationEquipment} from '../utils/workstationProperties.js'
import {fitComponentPorts, formatAgvEndpointLabel, getAgvEndpointPosition, getLocalComponentPorts, resolveAgvPortKey, setComponentPortOffset, setComponentPortsEnabled} from '../utils/componentPorts.js'
import {DEFAULT_WORKPIECE_SPEED, getConnectionGeometry, getConnectionSegmentMove, getEditableRouteGeometry} from '../utils/connectionLine.js'
import {distanceToCollisionFootprint, getCollisionFootprint, hasComponentCollision, hasTriangleVertexSweepCollision, resolveComponentDrag} from '../utils/componentCollision.js'
import {AGV_CONFIGURATION_TYPE, normalizeAgvRow, canParkAgv,
    createAgvRow, findAgvConfiguration, getAgvRowsError, isAgvParkingStation, isValidAgvRange} from '../utils/agvConfiguration.js'
import {getAgvEndpointId, getAgvNetwork, getCustomAgvRouteLength, getCustomAgvRoutesError, getWarehouseTrackId} from '../utils/agvNetwork.js'
import {getLocalTriangleVertices, getTriangleChanges, getTriangleVertices, orientTriangle, TRIANGULAR_OBSTACLE_TYPE} from '../utils/triangleObstacle.js'
import {getWallSettings, getWallValidationError, RECTANGULAR_WALL_TYPE} from '../utils/rectangularWall.js'
import {hasWallRouteCollision} from '../utils/wallRoutes.js'
import {getWarehouseLayout, getWarehouseSettings, getWarehouseStockError, storeWarehouseWorkpiece,
    takeWarehouseWorkpiece, WAREHOUSE_TYPE} from '../utils/warehouse.js'

const WALL_ROUTE_ERROR = '传送带或 AGV 路径不能穿过实体墙。'

const vBootstrapTooltip = createBootstrapTooltipDirective()
const props = defineProps({active: {type: Boolean, default: true}, placementModifier: String})

// 定义 emit
const emit = defineEmits(['placement-done'])

const canvasVisibility = ref({'coordinate-system': true, grid: true, names: true, autoAlignment: true})

// 当前激活的控件信息
const activeControl = ref(null)

// 日志列表
const logs = ref([])

// 已放置控件列表（单一数据源，画布与模型树共享）
const placedComponents = ref([])
const registry = computed(() => partRegistry(placedComponents.value))

const MAX_CANVAS_UNDO_STEPS = 100
const canvasHistory = []
let canvasEditBefore = null

function beginCanvasEdit() {
    if (canvasEditBefore) return false
    canvasEditBefore = {model: JSON.stringify(placedComponents.value), selection: [...selectedIds.value]}
    return true
}

function endCanvasEdit() {
    const before = canvasEditBefore
    canvasEditBefore = null
    if (!before || before.model === JSON.stringify(placedComponents.value)) return
    canvasHistory.push(before)
    if (canvasHistory.length > MAX_CANVAS_UNDO_STEPS) canvasHistory.shift()
}

// 拖动期间的逐帧更新和属性编辑引起的关联变更共用一次记录。
function recordCanvasEdit(edit) {
    return (...args) => {
        const started = beginCanvasEdit()
        try {
            return edit(...args)
        } finally {
            if (started) endCanvasEdit()
        }
    }
}

function undoCanvasEdit() {
    if (designCanvas.value?.undoDraftPoint()) return
    designCanvas.value?.finishCanvasDrag()
    const previous = canvasHistory.pop()
    if (!previous) return

    // 保留未修改对象的引用，避免打断它们已打开的属性编辑窗口。
    const current = new Map(placedComponents.value.map(item => [item.id, item]))
    const restored = JSON.parse(previous.model).map(item => {
        const existing = current.get(item.id)
        return existing && JSON.stringify(existing) === JSON.stringify(item) ? existing : item
    })
    const editingItem = current.get(activeDialog.value?.itemId)
    if (editingItem && !restored.includes(editingItem)) activeDialog.value = null
    placedComponents.value = restored
    handleSelectComponents(previous.selection)
    handleAddLog('已撤回上一步画布操作。')
}

// 记录打开时的控件 ID 和弹窗用途，背景中的选择变化不会改变编辑目标。
const activeDialog = ref(null)
let nextDialogKey = 0

const componentPropertiesId = ref(null)
const componentPropertiesDialog = ref(null)
const componentPropertiesChanges = ref({})
const componentPropertiesRelated = ref({})
const componentPropertiesComponents = computed(() => placedComponents.value.map(item => item.id === componentPropertiesId.value ? componentPropertiesDraft.value : componentPropertiesRelated.value[item.id] ?? item))
const componentPropertiesItem = computed(() => placedComponents.value.find(item => item.id === componentPropertiesId.value))
const hasBasicPropertyChanges = computed(() => Object.keys(componentPropertiesChanges.value).length > 0 || Object.keys(componentPropertiesRelated.value).length > 0)
const componentPropertiesDraft = computed(() => componentPropertiesItem.value && {
    ...componentPropertiesItem.value, ...componentPropertiesChanges.value,
})
const dialogItem = computed(() => activeDialog.value?.componentDraft
    ? componentPropertiesDraft.value
    : placedComponents.value.find(item => item.id === activeDialog.value?.itemId))
watch(componentPropertiesItem, item => {
    if (!item) closeComponentProperties()
})

function closeComponentProperties() {
    if (activeDialog.value?.componentDraft) activeDialog.value = null
    componentPropertiesChanges.value = {}
    componentPropertiesRelated.value = {}
    componentPropertiesId.value = null
}

function openComponentProperties(id) {
    const item = placedComponents.value.find(component => component.id === id)
    if (!supportsPropertyDialog(item?.type) || componentPropertiesId.value === id) return
    if (componentPropertiesDialog.value) {
        componentPropertiesDialog.value.requestClose(() => { componentPropertiesId.value = id })
    } else {
        componentPropertiesChanges.value = {}
        componentPropertiesId.value = id
    }
}

function updateStationProperties(target, {stationType, liftTime}) {
    const station = STATION_TYPES.find(type => type.value === stationType)
    if (station && getStationType(target).value !== stationType) {
        target.index = getNextStationIndex(placedComponents.value, stationType, target.id)
        target.stationType = stationType
        target.name = station.label
    }
    if (target.stationType === 'elevator') {
        target.liftTime ??= 0
        if (Number.isFinite(liftTime) && liftTime >= 0) target.liftTime = liftTime
    }
}

function clearAgvParkingAssignment(stationId) {
    const configuration = findAgvConfiguration(placedComponents.value)
    if (!configuration) return
    function clearAssignment(target) {
        if (!target.agvRows?.some(row => normalizeAgvRow(row).stationIds.includes(stationId))) return
        target.agvRows = target.agvRows.map(row => {
            const vehicle = normalizeAgvRow(row)
            return {...vehicle, stationIds: vehicle.stationIds.filter(id => id !== stationId)}
        })
    }
    clearAssignment(configuration)
    if (componentPropertiesId.value === configuration.id) clearAssignment(componentPropertiesChanges.value)
}

function parkingSpaceError(proposed) {
    if (!isAgvParkingStation(proposed)) return ''
    const assignment = findAgvConfiguration(placedComponents.value)?.agvRows?.find(row => normalizeAgvRow(row).stationIds.includes(proposed.id))
    return assignment && !canParkAgv(proposed, assignment) ? '停靠站点的新尺寸或轮廓放不下已配置的 AGV。' : ''
}

function applyAgvConfigurationProperties(target, {agvRangeEnabled, agvRange, agvRows, agvCustomRoutes}) {
    if (typeof agvRangeEnabled === 'boolean') {
        target.agvRangeEnabled = agvRangeEnabled
        if (!agvRangeEnabled) target.agvRange = null
    }
    if (target.agvRangeEnabled && isValidAgvRange(agvRange)) target.agvRange = agvRange
    if (Array.isArray(agvRows)) target.agvRows = agvRows.map(row => ({
        ...normalizeAgvRow(row),
        emptyAcceleration: row.emptyAcceleration ?? 0, loadedAcceleration: row.loadedAcceleration ?? 0,
        loadTime: row.loadTime ?? 0, unloadTime: row.unloadTime ?? 0,
    }))
    if (Array.isArray(agvCustomRoutes)) target.agvCustomRoutes = agvCustomRoutes.map(route => ({...route, pathIds: [...route.pathIds]}))
}

function shapeDimensions(item, properties) {
    const {width, height, shape = item.shape} = properties
    if (item.lockedEdges?.length && properties.shape === undefined) return {}
    if (item.type === RECTANGULAR_OBSTACLE_TYPE && !shape && getComponentQuarterTurns(item) % 2) {
        return {width: height, height: width}
    }
    if (shape?.kind !== 'circle') return {width, height}
    const diameter = width ?? height
    return {width: diameter, height: diameter}
}

// 轮廓归一化会改变外接框中心。按锁定端点的世界坐标补偿平移，并核对其他锁。
function alignLockedEdges(before, after) {
    if (!before.lockedEdges?.length) return true
    const original = getShapeOutline(before)
    const updated = getShapeOutline(after)
    if (!updated.length || original.length !== updated.length) return false
    const first = before.lockedEdges[0]
    const dx = original[first].x - updated[first].x
    const dy = original[first].y - updated[first].y
    for (const edge of before.lockedEdges) {
        for (const i of [edge, (edge + 1) % original.length]) {
            if (Math.hypot(updated[i].x + dx - original[i].x, updated[i].y + dy - original[i].y) > 1e-8) return false
        }
    }
    after.x += dx
    after.y += dy
    return true
}

function getWallChanges(target, {width, height, wallThickness, wallThicknessMode, wallExits}) {
    const settings = getWallSettings(target)
    const nextWidth = width ?? settings.width, nextHeight = height ?? settings.height
    return {
        ...settings, width: nextWidth, height: nextHeight,
        x: target.x + (settings.width - nextWidth) / 2,
        y: target.y + (settings.height - nextHeight) / 2,
        wallThickness: wallThickness ?? settings.wallThickness,
        wallThicknessMode: wallThicknessMode ?? settings.wallThicknessMode,
        wallExits: (wallExits ?? settings.wallExits).map(row => ({...row})),
    }
}

function getWarehouseChanges(target, changes) {
    const previous = getWarehouseSettings(target)
    const warehouseSettings = getWarehouseSettings({warehouseSettings: {...previous, ...changes}}, previous)
    const {width, height} = getWarehouseLayout({warehouseSettings})
    const center = getComponentCenter(target)
    return {warehouseSettings, width, height, x: center.x - width / 2, y: center.y - height / 2}
}

function warehousePlanChanged(before, after) {
    const previous = getWarehouseSettings(before), next = getWarehouseSettings(after)
    return before.x !== after.x || before.y !== after.y ||
        ['rows', 'trackPosition', 'rowSpacing', 'columns', 'depth', 'unitLength', 'unitWidth', 'direction']
            .some(key => previous[key] !== next[key])
}

function getTriangleDefinitionChanges(target, vertices) {
    if (!Array.isArray(vertices) || vertices.length !== 3 ||
        vertices.some(point => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) return null
    return getTriangleChanges(orientTriangle(vertices, getLocalTriangleVertices(target)), getComponentCenter(target))
}

function obstacleEditError(proposed, scene = placedComponents.value) {
    if (!proposed) return '请输入能构成有效三角形的参数。'
    const isWall = proposed.type === RECTANGULAR_WALL_TYPE
    const error = isWall ? getWallValidationError(proposed) : ''
    if (error) return error
    if (hasComponentCollision(scene, [proposed])) return isWall ? '墙体会与其他组件重叠。' : '这个三角形会与其他组件重叠。'
    if (isWall && hasWallRouteCollision(scene, [proposed])) return '墙体会挡住已有的传送带或 AGV 路径。'
    return ''
}

function routeChangesAreClear(changes, log = false) {
    if (!hasWallRouteCollision(placedComponents.value, changes)) return true
    if (log) handleAddLog(WALL_ROUTE_ERROR)
    return false
}

function stageComponentProperties({id, ...properties}) {
    const item = componentPropertiesItem.value
    if (item?.id !== id) return
    const draft = {...componentPropertiesDraft.value}
    applyProductionProperties(draft, properties)
    if (properties.lockedEdges) draft.lockedEdges = properties.lockedEdges
    if (item.type === 'processSheet' && Array.isArray(properties.processFlows)) draft.processFlows = properties.processFlows
    if (item.type === AGV_CONFIGURATION_TYPE) applyAgvConfigurationProperties(draft, properties)
    if (item.type === 'AGVpath' || item.type === 'connectionLine') {
        const conveyor = item.type === 'connectionLine'
        if (conveyor) {
            if (Number.isFinite(properties.conveyorWidth) && properties.conveyorWidth > 0) draft.conveyorWidth = properties.conveyorWidth
            if (Number.isFinite(properties.workpieceSpeed) && properties.workpieceSpeed >= 0) draft.workpieceSpeed = properties.workpieceSpeed
            if (/^#[\da-f]{6}$/i.test(properties.shadowColor)) draft.shadowColor = properties.shadowColor
        }
        if (['from', 'to'].includes(properties.affectedEndpoint)) draft.affectedEndpoint = properties.affectedEndpoint
        if (!conveyor && AGV_PATH_DIRECTIONS.includes(properties.travelDirection)) draft.travelDirection = properties.travelDirection
        const geometry = getEditableRouteGeometry(draft, componentPropertiesComponents.value)
        if (geometry && properties.connectionRadius) {
            const {index, radius} = properties.connectionRadius
            const row = geometry.rows.find(row => row.index === index && row.type !== 'Line')
            if (row && Number.isFinite(radius) && radius >= 0 && radius <= row.maxRadius) {
                draft.cornerRadii = geometry.cornerRadii.map((value, i) => i === index ? radius : value)
            }
        }
        if (geometry && properties.connectionSegment) {
            const edit = properties.connectionSegment
            const update = getConnectionSegmentMove(geometry, edit.index, edit, draft)
            if (update) {
                const {nodeIndex, point} = update
                const endpoint = nodeIndex === 0 || nodeIndex === geometry.nodes.length - 1
                const moving = nodeIndex === 0 ? geometry.from : geometry.to
                if (endpoint && (!moving || (geometry.nodes.length === 2 && (!geometry.from || !geometry.to || geometry.from.id === geometry.to.id)))) return
                if (endpoint) {
                    const anchor = geometry.nodes[nodeIndex]
                    componentPropertiesRelated.value = {...componentPropertiesRelated.value, [moving.id]: {
                        ...moving, x: Number((moving.x + point.x - anchor.x).toFixed(10)), y: Number((moving.y + point.y - anchor.y).toFixed(10)),
                    }}
                }
                const nodes = geometry.nodes.map((node, i) => {
                    if (i === nodeIndex) return point
                    const opposite = nodeIndex === 0 ? geometry.nodes.length - 1 : 0
                    if (endpoint && i === opposite && geometry.from?.id === geometry.to?.id) {
                        const anchor = geometry.nodes[nodeIndex]
                        return {x: node.x + point.x - anchor.x, y: node.y + point.y - anchor.y}
                    }
                    return {...node}
                })
                if (!conveyor) draft.nodes = nodes
                else if (!endpoint) draft.waypoints = nodes.slice(1, -1)
                if (conveyor && nodes.length === 2) draft.angle = update.angle
                else draft.segmentAngles = geometry.rows.filter(row => row.type === 'Line').map(row => row.index === edit.index ? update.angle : row.angle)
                draft.cornerRadii = getPathParameters(nodes, {...draft, cornerRadii: geometry.cornerRadii}).cornerRadii
            }
        }
    } else {
        if (item.type === 'node') updateStationProperties(draft, properties)
        const center = getComponentCenter(draft)
        if (item.type === RECTANGULAR_WALL_TYPE) Object.assign(draft, getWallChanges(draft, properties))
        if (item.type === WAREHOUSE_TYPE && properties.warehouseSettings) {
            Object.assign(draft, getWarehouseChanges(draft, properties.warehouseSettings))
        }
        if (item.type === TRIANGULAR_OBSTACLE_TYPE && properties.triangleVertices) {
            const changes = getTriangleDefinitionChanges(draft, properties.triangleVertices)
            if (changes) Object.assign(draft, changes)
        }
        if (typeof properties.shadowColor === 'string' && /^#[\da-f]{6}$/i.test(properties.shadowColor)) draft.shadowColor = properties.shadowColor
        const previousPorts = getLocalComponentPorts(draft)
        const size = [RECTANGULAR_WALL_TYPE, TRIANGULAR_OBSTACLE_TYPE, WAREHOUSE_TYPE].includes(item.type)
            ? {} : shapeDimensions(draft, properties)
        if (properties.shape !== undefined) draft.shape = properties.shape
        for (const dimension of ['width', 'height']) {
            const value = size[dimension]
            if (Number.isFinite(value) && value >= 0.01) draft[dimension] = value
        }
        const radius = properties.circleRadius
        if (item.type === CIRCULAR_OBSTACLE_TYPE && Number.isFinite(2 * radius) && radius >= MIN_CIRCLE_RADIUS) {
            draft.width = draft.height = 2 * radius
        }
        const resized = getComponentCenter(draft)
        for (const [axis, key] of [['x', 'centerX'], ['y', 'centerY']]) {
            const next = Number.isFinite(properties[key]) ? properties[key] : center[axis]
            if (next !== resized[axis]) draft[axis] = Number((draft[axis] + next - resized[axis]).toFixed(10))
        }
        if (properties.shape !== undefined && !alignLockedEdges(componentPropertiesDraft.value, draft)) return
        if (properties.rotationDelta === 1 || properties.rotationDelta === -1) {
            draft.quarterTurns = (getComponentQuarterTurns(draft) + properties.rotationDelta + 4) % 4
        }
        if (properties.shape !== undefined || properties.width !== undefined || properties.height !== undefined) fitComponentPorts(draft, previousPorts)
        if (Number.isFinite(properties.rotationAngle) && properties.rotationAngle >= 0 && properties.rotationAngle < 360) {
            draft.rotationAngle = properties.rotationAngle
            draft.quarterTurns = 0
        }
        if (properties.portOffset) setComponentPortOffset(draft, properties.portOffset.key, properties.portOffset.point)
        if (properties.portAvailability) setComponentPortsEnabled(draft, properties.portAvailability.key ?? properties.portAvailability.group, properties.portAvailability.enabled)
    }
    componentPropertiesChanges.value = Object.fromEntries(Object.entries(draft).filter(([key, value]) =>
        value !== item[key] && JSON.stringify(value) !== JSON.stringify(item[key])))
}

const applyComponentProperties = recordCanvasEdit(() => {
    const item = componentPropertiesItem.value
    if (!item) return {error: '当前组件已不存在。'}
    if (activeDialog.value?.componentDraft) return {error: '请先完成或关闭当前子窗口。'}
    if (hasBasicPropertyChanges.value) {
        const changes = componentPropertiesChanges.value
        if (item.type === 'processSheet' && changes.processFlows) {
            const error = flowError(changes.processFlows, placedComponents.value)
            if (error) return {error, tab: 'flow'}
        }
        if (item.type === AGV_CONFIGURATION_TYPE) {
            if (changes.agvRows) {
                const error = getAgvRowsError(changes.agvRows, placedComponents.value)
                if (error) return {error, tab: 'basic'}
            }
            if (changes.agvCustomRoutes) {
                const error = getCustomAgvRoutesError(getAgvNetwork(placedComponents.value), changes.agvCustomRoutes)
                if (error) return {error, tab: 'agv-routes'}
            }
        }
        if (item.type === 'AGVpath' || item.type === 'connectionLine') {
            const proposed = {...componentPropertiesDraft.value}
            const related = Object.values(componentPropertiesRelated.value)

            if (hasComponentCollision(placedComponents.value, related)) return {error: '调整后的关联控件与其他控件重叠。'}
            const paths = getConnectedAgvPathChanges(related).filter(({component}) => component.id !== item.id)
            const geometry = [...related, ...paths.map(({component, updates}) => ({...component, ...updates})), proposed]
            if (!routeChangesAreClear(geometry)) return {error: WALL_ROUTE_ERROR}

            for (const component of related) Object.assign(placedComponents.value.find(current => current.id === component.id), component)
            Object.assign(item, proposed)
            applyAgvPathChanges(paths)
        } else {
            const proposed = {...componentPropertiesDraft.value}
            if (item.type === AGV_CONFIGURATION_TYPE && changes.agvRows) {
                proposed.agvRows = changes.agvRows.map(row => ({...row, agvType: row.agvType.trim()}))
            }

            const parkingError = parkingSpaceError(proposed)
            if (parkingError) return {error: parkingError}
            if ([RECTANGULAR_WALL_TYPE, TRIANGULAR_OBSTACLE_TYPE].includes(item.type)) {
                const error = obstacleEditError(proposed)
                if (error) return {error}
            }
            let paths = []
            if (item.type === WAREHOUSE_TYPE) {
                const error = getWarehouseStockError(proposed)
                if (error) return {error}
            }
            if (item.type !== WAREHOUSE_TYPE || warehousePlanChanged(item, proposed)) {
                if (hasComponentCollision(placedComponents.value, [proposed])) return {error: '调整后的控件与其他控件重叠，请修改尺寸或方向。'}
                paths = getConnectedAgvPathChanges([proposed])
                if (!routeChangesAreClear([proposed, ...paths.map(({component, updates}) => ({...component, ...updates}))])) {
                    return {error: WALL_ROUTE_ERROR}
                }
            }
            if (!checkPartChanges(placedComponents.value, item, proposed)) return {error: '已取消工件类型修改。'}
            Object.assign(item, proposed)
            applyAgvPathChanges(paths)
            if (item.type === 'node' && !isAgvParkingStation(item)) clearAgvParkingAssignment(item.id)
            if (item.type === 'parallelWorkstation') ensureParallelWorkstationEquipment(item)
        }
    }
    componentPropertiesChanges.value = {}
    componentPropertiesRelated.value = {}
    return {}
})

function openComponentPropertyEditor(request) {
    openDialog({...request, componentDraft: true})
}

const findConnectionCorner = (item, index) => Number.isInteger(index) && index >= 0
    ? getEditableRouteGeometry(item, componentPropertiesComponents.value)?.rows[index * 2 + 1]
    : null
const dialogConnectionCorner = computed(() => activeDialog.value?.dialogType === 'connection-radius'
    ? findConnectionCorner(dialogItem.value, activeDialog.value.rowIndex)
    : null)
function validateObstacleDefinition(properties) {
    const item = dialogItem.value
    if (!item) return '当前组件已不存在。'
    const changes = item.type === RECTANGULAR_WALL_TYPE ? getWallChanges(item, properties)
        : getTriangleDefinitionChanges(item, properties.triangleVertices)
    const scene = activeDialog.value?.componentDraft ? componentPropertiesComponents.value : placedComponents.value
    return obstacleEditError(changes ? {...item, ...changes} : null, scene)
}

const openDialog = ({itemId, dialogType, rowIndex = null, componentDraft = false}) => {
    const item = componentDraft ? componentPropertiesDraft.value : placedComponents.value.find(component => component.id === itemId)
    if (!item || item.id !== itemId) return
    if ((dialogType === 'triangle-definition' && item.type === TRIANGULAR_OBSTACLE_TYPE) ||
        (dialogType === 'wall-exits' && item.type === RECTANGULAR_WALL_TYPE)) {
        activeDialog.value = {itemId, dialogType, componentDraft, key: ++nextDialogKey}
        return
    }
    if (dialogType === 'input-rule') {
        if (item.type !== 'systemInput') return
        activeDialog.value = {itemId, dialogType, componentDraft, key: ++nextDialogKey}
        return
    }
    if (dialogType === 'connection-segment') {
        const segment = getEditableRouteGeometry(item, componentDraft ? componentPropertiesComponents.value : placedComponents.value)?.rows.find(row => row.type === 'Line' && row.index === rowIndex)
        if (!segment) return
        activeDialog.value = {itemId, dialogType, rowIndex, segment, componentDraft, key: ++nextDialogKey}
        return
    }
    if (dialogType === 'connection-radius') {
        if (!findConnectionCorner(item, rowIndex)) return
        activeDialog.value = {itemId, dialogType, rowIndex, componentDraft, key: ++nextDialogKey}
        return
    }
}
const saveDialog = ({itemId, dialogType, properties, radius}) => {
    if (itemId !== activeDialog.value?.itemId || dialogType !== activeDialog.value?.dialogType) return
    const updateProperties = activeDialog.value.componentDraft ? stageComponentProperties : handleUpdateComponentProperties
    if (['triangle-definition', 'wall-exits'].includes(dialogType) && validateObstacleDefinition(properties)) return
    if (dialogType === 'connection-radius') {
        const corner = dialogConnectionCorner.value
        if (!corner || !Number.isFinite(radius) || radius < 0 || radius > corner.maxRadius) return
        updateProperties({id: itemId, connectionRadius: {index: corner.index, radius}})
    } else {
        updateProperties({id: itemId, ...properties})
    }
    activeDialog.value = null
}

// 模型树中当前选中的控件 id
const selectedId = ref(null)
const selectedIds = ref([])
const designCanvas = ref(null)
const consolePanel = ref(null)

const groupMenu = ref(null)
const currentGroupAction = computed(() => groupAction(placedComponents.value, selectedIds.value))
const selectedGroup = computed(() => {
    const action = currentGroupAction.value
    if (action?.kind !== 'split') return null
    const [first] = action.members
    return {id: first.groupId, name: first.groupName, members: action.members}
})

function closeGroupMenu() {
    groupMenu.value = null
}

function openGroupMenu({clientX, clientY, ids}) {
    if (ids) handleSelectComponents(ids)
    if (!currentGroupAction.value) return
    groupMenu.value = {
        x: Math.max(0, Math.min(clientX, window.innerWidth - 240)),
        y: Math.max(0, Math.min(clientY, window.innerHeight - 52)),
    }
}

let groupSerial = 0
function nextGroupId() {
    do { groupSerial++ } while (placedComponents.value.some(item => item.groupId === 'group-' + groupSerial))
    return 'group-' + groupSerial
}

const applyGroupAction = recordCanvasEdit(() => {
    closeGroupMenu()
    const action = currentGroupAction.value
    if (!action) return
    const {members} = action
    if (action.kind === 'merge') {
        const name = makeGroup(members, placedComponents.value, nextGroupId())
        handleSelectComponents(members.map(item => item.id))
        handleAddLog('已合并为' + name + '，共 ' + members.length + ' 个控件。')
    } else {
        handleAddLog('已解散' + members[0].groupName + '。')
        expandFlowGroup(placedComponents.value, members[0].groupId)
        detachGroup(members)
    }
})

const renameGroup = recordCanvasEdit(input => {
    const group = selectedGroup.value
    if (!group) return
    const name = input.value.trim()
    if (!name || placedComponents.value.some(item => item.groupId !== group.id && item.groupName === name)) {
        input.value = group.name
        handleAddLog('组群名称不能为空或与其他组群重名。')
        return
    }
    for (const member of group.members) member.groupName = name
    input.value = name
})

function selectTreeMember(id) {
    const member = placedComponents.value.find(item => item.id === id)
    if (member?.groupId && selectedGroup.value?.id !== member.groupId && !selectedIds.value.includes(id)) {
        handleSelectComponents(placedComponents.value.filter(item => item.groupId === member.groupId).map(item => item.id))
    } else handleSelectComponent(id)
}

function focusPanel(event) {
    const panel = event.currentTarget
    if (event.target.closest('[tabindex], button, input, select, textarea, a[href], [contenteditable]') === panel) {
        panel.focus({preventScroll: true})
    }
}

const getWorkspacePanel = target => target?.closest?.('[data-workspace-panel]')?.dataset.workspacePanel

function canSelectAll(target) {
    return ['model-tree', 'canvas', 'console'].includes(getWorkspacePanel(target))
}

function canPasteComponents(target) {
    return !activeDialog.value && !componentPropertiesId.value &&
        ['model-tree', 'canvas'].includes(getWorkspacePanel(target))
}

function canCopyComponents(target) {
    return canPasteComponents(target) && selectedIds.value.length > 0
}

function copyComponents() {
    const ids = new Set(selectedIds.value)
    const items = placedComponents.value.filter(item => ids.has(item.id) &&
        (!['connectionLine', 'AGVpath'].includes(item.type) || (ids.has(item.fromId) && ids.has(item.toId))))
    if (items.length < ids.size) handleAddLog('复制连线或路径时需同时选中两端控件，已跳过不完整的连接。')
    return items.length ? JSON.stringify(items.map(item => {
        if (item.type !== WAREHOUSE_TYPE) return item
        const {warehouseStock, ...layout} = item
        return layout
    })) : null
}

const insertCopies = recordCanvasEdit(items => {
    placedComponents.value.push(...items)
    handleSelectComponents(items.map(item => item.id))
})

function remapAgvConfigurationCopy(configuration, copiesBySourceId) {
    const used = new Set()
    configuration.agvRows = (configuration.agvRows ?? []).map(row => {
        const vehicle = normalizeAgvRow(row)
        const updated = {...createAgvRow(), ...vehicle, stationIds: []}
        for (const id of vehicle.stationIds) {
            const station = copiesBySourceId.get(id)
            if (!station || used.has(station.id) || !canParkAgv(station, updated)) continue
            updated.stationIds.push(station.id)
            used.add(station.id)
        }
        return updated
    })

    if (!configuration.agvCustomRoutes?.length) return
    const sourceIds = new Map([...copiesBySourceId].map(([sourceId, item]) => [item.id, sourceId]))
    const network = getAgvNetwork([...copiesBySourceId.values()])
    const endpoints = new Map(network.endpoints.map(endpoint => {
        const sourceId = sourceIds.get(endpoint.component?.id ?? endpoint.id)
        return [getAgvEndpointId(sourceId, endpoint.portKey), endpoint.id]
    }))
    const trackIds = new Map([...copiesBySourceId].filter(([, item]) => item.type === WAREHOUSE_TYPE)
        .map(([sourceId, item]) => [getWarehouseTrackId(sourceId), getWarehouseTrackId(item.id)]))
    configuration.agvCustomRoutes = configuration.agvCustomRoutes.map(route => ({
        ...route,
        fromId: endpoints.get(route.fromId),
        toId: endpoints.get(route.toId),
        pathIds: route.pathIds.map(id => copiesBySourceId.get(id)?.id ?? trackIds.get(id)),
    })).filter(route => getCustomAgvRouteLength(network, route) !== null)
}

function pasteComponents(snapshot) {
    const canvas = designCanvas.value
    canvas.finishCanvasDrag()
    const existingTypes = new Set(placedComponents.value.map(item => item.type))
    const items = JSON.parse(snapshot).filter(item => {
        const message = singleInstanceMessages.get(item.type)
        if (!message) return true
        if (existingTypes.has(item.type)) {
            handleAddLog(message)
            return false
        }
        existingTypes.add(item.type)
        return true
    })
    if (!items.length) return
    const sourceIds = items.map(item => item.id)
    const copies = canvas.prepareCopies(items, placedComponents.value)
    const groupIds = new Map()
    for (const group of componentGroups(copies).values()) {
        detachGroup(group.members)
        if (group.members.length < 2) continue
        const id = nextGroupId()
        makeGroup(group.members, [...placedComponents.value, ...copies], id)
        groupIds.set(group.id, id)
    }
    const sheet = copies.find(item => item.type === 'processSheet')
    if (sheet?.processFlows) {
        const ids = new Map(sourceIds.map((source, index) => [source, copies[index].id]))
        const remap = id => groupIds.get(id) ?? ids.get(id)
        sheet.processFlows = sheet.processFlows.map(flow => ({
            ...flow,
            rows: flow.rows.map(row => ({
                ...row,
                sourceId: remap(row.sourceId),
                targetIds: row.targetIds.map(remap).filter(Boolean),
            })).filter(row => row.sourceId && row.targetIds.length),
        }))
    }
    const configuration = findAgvConfiguration(copies)
    if (configuration) remapAgvConfigurationCopy(configuration, new Map(copies.map((item, i) => [sourceIds[i], item])))
    if (!routeChangesAreClear(copies, true)) return
    insertCopies(copies)
    canvas.revealCopies(copies)
}

function selectAll(target) {
    const panel = getWorkspacePanel(target)
    if (panel === 'console') {
        consolePanel.value?.selectVisibleContent()
    } else if (panel === 'model-tree' || panel === 'canvas') {
        target.ownerDocument?.getSelection()?.removeAllRanges()
        handleSelectComponents(placedComponents.value.map(item => item.id))
    }
}

// 右侧属性面板宽度
const rightPanelWidth = ref(280)
const isResizingRight = ref(false)

// 左侧资源面板宽度
const leftPanelWidth = ref(250)
const isResizingLeft = ref(false)

// 底部控制台高度
const bottomPanelHeight = ref(180)
const isResizingBottom = ref(false)

// 当前选中的控件对象（属性面板展示用）
const selectedComponent = computed(
    () => placedComponents.value.find((item) => item.id === selectedId.value) || null
)

// 处理控件变化，传给画布决定当前是选择、放置设备还是绘制路径等模式。
const handleControlChange = (controlInfo) => {
    activeControl.value = controlInfo
}

// 接收画布上报的日志
const handleAddLog = (message) => {
    logs.value.push(message)
}

// AGV 抵达任一仓库节点后，通过同一个库存入口交接工件。
function transferAgvWarehouseWorkpiece({warehouseId, portKey, workpiece, address, workpieceId}) {
    const warehouse = placedComponents.value.find(item => item.id === warehouseId && item.type === WAREHOUSE_TYPE)
    if (!warehouse || !getAgvEndpointPosition(warehouse, portKey)) return {error: '请通过有效的仓库节点交接工件。'}
    if (workpiece && placedComponents.value.some(item => item !== warehouse && item.type === WAREHOUSE_TYPE &&
        item.warehouseStock?.some(entry => entry.workpiece.id === workpiece.id))) return {error: '该工件已在另一座仓库中。'}
    const result = workpiece ? storeWarehouseWorkpiece(warehouse, workpiece, address) : takeWarehouseWorkpiece(warehouse, workpieceId)
    if (result.error) return result
    warehouse.warehouseStock = result.stock
    return {warehouseId, location: {...result.location}, ...(result.workpiece && {workpiece: {...result.workpiece}})}
}

// 画布放置控件后，加入统一列表
const handleComponentPlaced = recordCanvasEdit((component) => {
    const message = singleInstanceMessages.get(component.type)
    if (message && placedComponents.value.some(item => item.type === component.type)) {
        handleAddLog(message)
        return
    }
    if (component.type === RECTANGULAR_WALL_TYPE) Object.assign(component, getWallChanges(component, {}))
    if (component.type === WAREHOUSE_TYPE) Object.assign(component, getWarehouseChanges(component, component.warehouseSettings))
    if (component.type === 'connectionLine' && placedComponents.value.some(item => item.type === WAREHOUSE_TYPE &&
        (item.id === component.fromId || item.id === component.toId))) {
        handleAddLog('仓库节点只能连接 AGV 路径。')
        return
    }
    if (component.type === 'systemInput') {
        for (const [field, fallback] of Object.entries(INPUT_PROPERTY_DEFAULTS)) {
            if (!isValidInputProperty(field, component[field])) component[field] = fallback
        }
        component.inputRuleRows ??= [createNextInputRule([...registry.value.values()])]
    }

    if (hasComponentCollision(placedComponents.value, [component])) {
        handleAddLog('无法放置：组件占地与其他组件重叠。')
        return
    }
    if (!routeChangesAreClear([component], true)) return
    if ((component.type === 'connectionLine' || component.type === 'AGVpath') && component.affectedEndpoint === undefined) {
        component.affectedEndpoint = 'to'
    }
    if (component.type === 'connectionLine' && component.workpieceSpeed === undefined) {
        component.workpieceSpeed = DEFAULT_WORKPIECE_SPEED
    }
    if (component.type === 'workstation') {
        for (const [field, defaultValue] of Object.entries(WORKSTATION_PROPERTY_DEFAULTS)) {
            if (component[field] === undefined) component[field] = defaultValue
        }
    }
    if (component.type === 'parallelWorkstation') {
        for (const [field, defaultValue] of Object.entries(PARALLEL_WORKSTATION_PROPERTY_DEFAULTS)) {
            if (component[field] === undefined) component[field] = defaultValue
        }
        ensureParallelWorkstationEquipment(component)
    }
    if (component.type === AGV_CONFIGURATION_TYPE) {
        component.agvRangeEnabled = false
        component.agvRange = null
        component.agvRows = []
        component.agvCustomRoutes = []
    }
    placedComponents.value.push(component)
    // 放置后自动选中该控件，效果与在模型树中选中一致（显示蓝色选中框）
    handleSelectComponent(component.id)
})

// 模型树单击和画布选择只更新选中态，保持视图稳定。
const handleSelectComponent = (id) => {
    selectedId.value = id
    selectedIds.value = id ? [id] : []
}

const handleSelectComponents = (ids) => {
    const existingIds = new Set(placedComponents.value.map((item) => item.id))  // 1. 收集当前确实存在的组件 ID
    selectedIds.value = [...new Set(ids)].filter((id) => existingIds.has(id))   // 2. 去重，过滤掉ids中在existingIds已经存在的 ID
    selectedId.value = selectedIds.value[0] ?? null     // 3. 把多选列表里的第一个 ID 作为主选中项，用于属性面板展示
}

const handleToggleComponentSelection = (id) => {
    const ids = selectedIds.value
    handleSelectComponents(ids.includes(id) ? ids.filter((selected) => selected !== id) : [...ids, id])
}

// 模型树双击时定位，即使双击的仍是当前选中对象。
const handleTreeFocusComponent = (id) => {
    handleSelectComponent(id)
    designCanvas.value?.focusComponent(id)
}

function resizeCircleObstacle(target, requested, clampToSpace = false) {
    if (!Number.isFinite(requested) || !Number.isFinite(2 * requested)) return
    const current = getCircleRadius(target)
    if (clampToSpace) requested = Math.max(MIN_CIRCLE_RADIUS, requested)
    if (requested < MIN_CIRCLE_RADIUS || Math.abs(requested - current) < 1e-10) return

    const center = getComponentCenter(target)
    let limit = Infinity
    for (const item of placedComponents.value) {
        if (item.id === target.id) continue
        const footprint = getCollisionFootprint(item)
        // 已经重叠的旧模型可以缩小，不能继续扩张。
        if (footprint) limit = Math.min(limit, Math.max(current, distanceToCollisionFootprint(center, footprint)))
    }
    if (!clampToSpace && requested > limit + 1e-8) {
        handleAddLog('无法调整半径：圆形障碍物会与其他组件重叠。')
        return
    }
    const radius = Math.min(requested, limit)
    if (radius < MIN_CIRCLE_RADIUS || Math.abs(radius - current) < 1e-10) return
    Object.assign(target, {x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius})
}

const handleResizeObstacleEdge = recordCanvasEdit(({id, axis, direction, coordinate, radius}) => {
    const target = placedComponents.value.find(item => item.id === id)
    if (target?.type === CIRCULAR_OBSTACLE_TYPE && axis === 'radius') {
        resizeCircleObstacle(target, radius, true)
        return
    }
    if (target?.type !== RECTANGULAR_OBSTACLE_TYPE || target.shape || target.lockedEdges?.length || (axis !== 'x' && axis !== 'y') ||
        (direction !== -1 && direction !== 1) || !Number.isFinite(coordinate)) return

    const bounds = getComponentFootprint(target)
    const dimension = axis === 'x' ? 'width' : 'height'
    const start = bounds[axis]
    const end = start + bounds[dimension]
    const leading = direction === 1
    const oldEdge = leading ? end : start
    const fixedEdge = leading ? start : end
    const minSize = 0.01
    let edge = leading ? Math.max(coordinate, fixedEdge + minSize) : Math.min(coordinate, fixedEdge - minSize)

    if ((edge - oldEdge) * direction > 0) {
        // 扩张时只扫过被拉动的边，对边和其余尺寸始终固定。
        const face = {...bounds, [axis]: oldEdge, [dimension]: 0}
        const obstacles = placedComponents.value.filter(item => item.id !== id).map(getCollisionFootprint).filter(Boolean)
        const traveled = resolveComponentDrag([face], obstacles, {x: 0, y: 0, [axis]: edge - oldEdge})
        edge = oldEdge + traveled[axis]
    }
    if (Math.abs(edge - oldEdge) < 1e-10) return
    const resized = {...bounds, [axis]: Math.min(edge, fixedEdge), [dimension]: Math.abs(edge - fixedEdge)}

    // 画布拖动的是旋转后的外框，模型仍使用未旋转的长宽与左下角。
    const turned = getComponentQuarterTurns(target) % 2 !== 0
    const width = turned ? resized.height : resized.width
    const height = turned ? resized.width : resized.height
    const changes = {width, height, x: resized.x + (resized.width - width) / 2, y: resized.y + (resized.height - height) / 2}

    Object.assign(target, changes)
})

function getConnectedAgvPathChanges(proposedComponents, translateWaypoints = false) {
    const byId = new Map(proposedComponents.map(item => [item.id, item]))
    const paths = []
    for (const component of placedComponents.value) {
        if (component.type !== 'AGVpath' || !component.nodes?.length) continue
        const first = component.nodes[0], last = component.nodes.at(-1)
        const updates = {}
        function endpoint(side, previous) {
            const item = byId.get(component[side + 'Id'])
            if (!item) return null
            const key = component[side + 'Port']
            const resolved = resolveAgvPortKey(item, key, previous)
            if (resolved !== key) {
                updates[side + 'Port'] = resolved
                updates[side + 'Name'] = formatAgvEndpointLabel(getComponentLabel(item), resolved)
            }
            return getAgvEndpointPosition(item, resolved)
        }
        const from = endpoint('from', first)
        const to = endpoint('to', last)
        if (!from && !to) continue
        const dx = from ? from.x - first.x : 0
        const dy = from ? from.y - first.y : 0
        const distinctEndpoints = component.fromId !== component.toId || component.fromPort !== component.toPort
        const translate = translateWaypoints && from && to && distinctEndpoints &&
            Math.abs(to.x - last.x - dx) < 1e-8 && Math.abs(to.y - last.y - dy) < 1e-8
        const nodes = component.nodes.map((point, index) => {
            if (index === 0 && from) return from
            if (index === component.nodes.length - 1 && to) return to
            return translate ? {x: point.x + dx, y: point.y + dy} : point
        })
        paths.push({component, updates: {...updates, nodes}})
    }
    return paths
}

function applyAgvPathChanges(paths) {
    for (const {component, updates} of paths) {
        Object.assign(component, updates)
        clampAGVPathCornerRadii(component)
    }
}

function applyComponentGeometry(target, proposed) {
    const parkingError = parkingSpaceError(proposed)
    if (parkingError) {
        handleAddLog(parkingError)
        return
    }
    const paths = getConnectedAgvPathChanges([proposed])
    if (!routeChangesAreClear([proposed, ...paths.map(({component, updates}) => ({...component, ...updates}))], true)) return

    Object.assign(target, proposed)
    applyAgvPathChanges(paths)
}

// 画布拖拽控件后，更新单一数据源中的位置
const handleUpdateComponentPosition = recordCanvasEdit(({id, x, y, nodes, connectionCorner, triangleVertex}) => {
    const target = placedComponents.value.find((item) => item.id === id)
    if (!target) return
    if (target.type === TRIANGULAR_OBSTACLE_TYPE && triangleVertex) {
        const {index, point} = triangleVertex
        const vertices = getTriangleVertices(target)
        if (!Number.isInteger(index) || !vertices[index] || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
        if (Math.hypot(point.x - vertices[index].x, point.y - vertices[index].y) < 1e-10) return
        vertices[index] = point
        const changes = getTriangleChanges(vertices)
        if (!changes || obstacleEditError({...target, ...changes}) ||
            hasTriangleVertexSweepCollision(placedComponents.value, target, index, point)) return
        Object.assign(target, changes)
        return
    }
    if (target.type === 'connectionLine') {
        const index = connectionCorner?.index
        const point = connectionCorner?.point
        if (!Number.isInteger(index) || !target.waypoints?.[index] || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
        const waypoints = target.waypoints.map((waypoint, i) => i === index ? point : waypoint)

        const radii = target.cornerRadii ?? []
        const proposed = {...target, waypoints, cornerRadii: waypoints.map((_, i) => radii[i] ?? 0)}
        if (!routeChangesAreClear([proposed])) return
        target.waypoints = waypoints
        target.cornerRadii = getConnectionGeometry(proposed, placedComponents.value)?.cornerRadii ?? proposed.cornerRadii
        return
    }
    // 如果提供了 nodes 参数，说明是在拖动 AGV 路径的拐点
    if (target.type === 'AGVpath' && nodes) {
        if (!routeChangesAreClear([{...target, nodes}])) return
        target.nodes = nodes
        // 拐点移动后线段长度变化，修正可能超限的圆角
        clampAGVPathCornerRadii(target)
        return
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return

    return handleUpdateComponentPositions([{id, x, y}])
})

function applyProductionProperties(target, {
    inputRuleMode, generationInterval, firstGenerationTime, maxOutputCount, inputCloseTime, inputCloseEnabled, inputRuleRows,
    processingTime, setupTime, equipmentCount, bufferCapacity, bufferAllocations, schedulingRule, minimumStayTime, assemblyRows, disassemblyRows,
}) {
    if (target.type === 'systemInput') {
        for (const [field, value] of Object.entries({inputRuleMode, generationInterval, firstGenerationTime, maxOutputCount, inputCloseTime, inputCloseEnabled})) {
            if (isValidInputProperty(field, value)) target[field] = value
        }
        if (Array.isArray(inputRuleRows) && !getInputRuleValidationMessage(inputRuleRows)) {
            target.inputRuleRows = inputRuleRows.map(copyInputRule)
        }
    }

    if (target.type === 'workstation' || target.type === 'parallelWorkstation') {
        for (const [field, value] of Object.entries({processingTime, setupTime})) {
            if (isValidWorkstationProperty(field, value)) target[field] = value
        }
    }
    if (target.type === 'assemblyWorkstation' && assemblyRows !== undefined && !getAssemblyTableError(assemblyRows)) {
        target.assemblyRows = copyAssemblyRows(assemblyRows)
    }
    if (target.type === 'disassemblyWorkstation' && disassemblyRows !== undefined && !getDisassemblyTableError(disassemblyRows)) {
        target.disassemblyRows = copyDisassemblyRows(disassemblyRows)
    }
    if (['assemblyWorkstation', 'disassemblyWorkstation'].includes(target.type) && bufferAllocations !== undefined &&
        !getAssemblyBufferError(bufferCapacity, bufferAllocations)) {
        target.bufferCapacity = bufferCapacity
        target.bufferAllocations = bufferAllocations.map(row => ({partType: row.partType.trim(), capacity: row.capacity}))
    }
    if (target.type === 'buffer') {
        if (Number.isSafeInteger(bufferCapacity) && bufferCapacity >= -1) target.bufferCapacity = bufferCapacity
        if (isValidWorkstationProperty('processingTime', minimumStayTime)) target.minimumStayTime = minimumStayTime
    }
    if (target.type === 'parallelWorkstation') {
        for (const [field, value] of Object.entries({equipmentCount, bufferCapacity, schedulingRule})) {
            if (isValidParallelWorkstationProperty(field, value)) target[field] = value
        }
    }
}

const handleUpdateComponentProperties = recordCanvasEdit((properties) => {
    const {
        id,
        length,
        angle,
        workpieceSpeed,
        conveyorWidth,
        affectedEndpoint,
        connectionSegment,
        connectionRadius,
        circleRadius,
        shape,
        rotationDelta,
        rotationAngle,
        portOffset,
        portAvailability,
        shadowColor,
        cornerRadii,
        travelDirection
    } = properties
    const target = placedComponents.value.find((item) => item.id === id)
    if (!target) return

    if (properties.lockedEdges) target.lockedEdges = properties.lockedEdges

    if (target.type === CIRCULAR_OBSTACLE_TYPE) {
        resizeCircleObstacle(target, circleRadius)
        return
    }
    if (target.type === RECTANGULAR_WALL_TYPE || target.type === TRIANGULAR_OBSTACLE_TYPE) {
        const changes = target.type === RECTANGULAR_WALL_TYPE ? getWallChanges(target, properties)
            : getTriangleDefinitionChanges(target, properties.triangleVertices)
        if (!changes) return
        const error = obstacleEditError({...target, ...changes})
        if (error) handleAddLog(error)
        else Object.assign(target, changes)
        return
    }
    if (target.type === WAREHOUSE_TYPE) {
        if (!properties.warehouseSettings) return
        const proposed = {...target, ...getWarehouseChanges(target, properties.warehouseSettings)}
        const stockError = getWarehouseStockError(proposed)
        if (stockError) {
            handleAddLog(stockError)
        } else if (!warehousePlanChanged(target, proposed)) {
            Object.assign(target, proposed)
        } else if (hasComponentCollision(placedComponents.value, [proposed])) {
            handleAddLog('无法调整货架：仓库会与其他组件重叠。')
        } else {
            applyComponentGeometry(target, proposed)
        }
        return
    }

    const isAgvPath = target.type === 'AGVpath'
    if (target.type === 'connectionLine' || isAgvPath) {
        if (typeof shadowColor === 'string') target.shadowColor = shadowColor
        if (affectedEndpoint === 'to' || affectedEndpoint === 'from') target.affectedEndpoint = affectedEndpoint
    }
    if (target.type === 'connectionLine' && Number.isFinite(workpieceSpeed) && workpieceSpeed >= 0) {
        target.workpieceSpeed = workpieceSpeed
    }
    if (target.type === 'connectionLine' && Number.isFinite(conveyorWidth) && conveyorWidth > 0) {
        target.conveyorWidth = conveyorWidth
    }
    if ((target.type === 'connectionLine' || isAgvPath) &&
        (connectionSegment || connectionRadius || length !== undefined || angle !== undefined)) {
        const geometry = getEditableRouteGeometry(target, placedComponents.value)
        if (!geometry || (!isAgvPath && geometry.from.id === geometry.to.id)) return
        if (connectionRadius) {
            const {index, radius} = connectionRadius
            const row = Number.isInteger(index) && index >= 0 ? geometry.rows[index * 2 + 1] : null
            if (!row || !Number.isFinite(radius) || radius < 0 || radius > row.maxRadius) return
            const cornerRadii = geometry.cornerRadii.map((current, i) => i === index ? radius : current)
            const proposed = [{...target, cornerRadii}]
            if (routeChangesAreClear(proposed, true)) target.cornerRadii = cornerRadii
            return
        }
        const edit = connectionSegment ?? {index: 0, length, angle}
        const update = getConnectionSegmentMove(geometry, edit.index, edit, target)
        if (!update) return
        const {point, nodeIndex} = update
        const segmentAngles = geometry.rows.filter(row => row.type === 'Line')
            .map(row => row.index === edit.index ? update.angle : row.angle)
        if (nodeIndex === 0 || nodeIndex === geometry.nodes.length - 1) {
            const moving = nodeIndex === 0 ? geometry.from : geometry.to
            if (!moving || (geometry.nodes.length === 2 &&
                (!geometry.from || !geometry.to || geometry.from.id === geometry.to.id))) return
            // 按路径端点的世界坐标差平移整个组件，保留上下料点的局部坐标。
            const anchor = geometry.nodes[nodeIndex]
            const x = Number((moving.x + (point.x - anchor.x)).toFixed(10))
            const y = Number((moving.y + (point.y - anchor.y)).toFixed(10))

            if ((x !== moving.x || y !== moving.y) && !handleUpdateComponentPosition({id: moving.id, x, y})) return
            if (!isAgvPath && geometry.nodes.length === 2) target.angle = update.angle
            else target.segmentAngles = segmentAngles
        } else {
            const nodes = geometry.nodes.map((node, i) => i === nodeIndex ? point : node)
            const changes = isAgvPath ? {nodes} : {waypoints: nodes.slice(1, -1)}
            const proposed = {...target, ...changes, segmentAngles, cornerRadii: geometry.cornerRadii}

            const adjusted = getPathParameters(nodes, proposed)
            if (!Number.isFinite(adjusted?.length)) return
            proposed.cornerRadii = adjusted.cornerRadii
            if (routeChangesAreClear([proposed], true)) Object.assign(target, proposed)
        }
        return
    }

    if (target.type === 'connectionLine') return

    const production = {...target}
    applyProductionProperties(production, properties)
    if (!checkPartChanges(placedComponents.value, target, production)) return
    Object.assign(target, production)
    if (target.type === 'parallelWorkstation' && isValidParallelWorkstationProperty('equipmentCount', properties.equipmentCount)) {
        ensureParallelWorkstationEquipment(target)
    }

    if (isAgvPath) {
        if (Array.isArray(cornerRadii)) {
            const radii = Array.from({length: Math.max(0, (target.nodes?.length || 0) - 2)}, (_, i) =>
                Number.isFinite(cornerRadii[i]) ? Math.max(0, cornerRadii[i]) : 0)
            const proposed = {...target, cornerRadii: radii}
            clampAGVPathCornerRadii(proposed)
            if (routeChangesAreClear([proposed], true)) target.cornerRadii = proposed.cornerRadii
        }
        if (AGV_PATH_DIRECTIONS.includes(travelDirection) && travelDirection !== getAgvPathDirection(target)) {
            target.travelDirection = travelDirection
        }
        return
    }

    const {x: centerX, y: centerY} = getComponentCenter(target)
    const {width, height} = shapeDimensions(target, properties)
    const updateWidth = Number.isFinite(width) && width > 0 && width !== target.width
    const updateHeight = Number.isFinite(height) && height > 0 && height !== target.height
    const isResizable = RESIZABLE_COMPONENT_TYPES.has(target.type)
    const rotate = (rotationDelta === 1 || rotationDelta === -1) && isResizable
    const updateRotationAngle = isResizable && Number.isFinite(rotationAngle) && rotationAngle >= 0 && rotationAngle < 360 &&
        (rotationAngle !== (target.rotationAngle ?? 0) || getComponentQuarterTurns(target) !== 0)
    if (updateWidth || updateHeight || rotate || updateRotationAngle || shape !== undefined) {
        const changes = {}
        if (shape !== undefined) changes.shape = shape
        if (updateWidth) Object.assign(changes, {width, x: target.type === 'node' ? centerX : centerX - width / 2})
        if (updateHeight) Object.assign(changes, {height, y: target.type === 'node' ? centerY : centerY - height / 2})
        if (rotate) changes.quarterTurns = (getComponentQuarterTurns(target) + rotationDelta + 4) % 4
        if (updateRotationAngle) Object.assign(changes, {rotationAngle, quarterTurns: 0})
        const proposed = {...target, ...changes}
        if (shape !== undefined && !alignLockedEdges(target, proposed)) return
        if (hasComponentCollision(placedComponents.value, [proposed])) {
            handleAddLog('无法调整尺寸或方向：组件占地会与其他组件重叠。')
        } else {
            const previousPorts = (updateWidth || updateHeight || shape !== undefined) && isResizable ? getLocalComponentPorts(target) : null
            if (previousPorts) fitComponentPorts(proposed, previousPorts)
            applyComponentGeometry(target, proposed)
        }
    }
    if (portOffset) {
        const proposed = {...target}
        setComponentPortOffset(proposed, portOffset.key, portOffset.point)
        applyComponentGeometry(target, proposed)
    }
    if (portAvailability) {
        const proposed = {...target}
        setComponentPortsEnabled(proposed, portAvailability.key ?? portAvailability.group, portAvailability.enabled)
        applyComponentGeometry(target, proposed)
    }
    if (typeof shadowColor === 'string') target.shadowColor = shadowColor
    if (target.type === 'node') {
        updateStationProperties(target, properties)
        if (!isAgvParkingStation(target)) clearAgvParkingAssignment(target.id)
    }
})

// 多选拖动同时更新控件及关联端点，避免中间状态误缩小圆角。
const handleUpdateComponentPositions = recordCanvasEdit((positions) => {
    const updates = []
    for (const {id, x, y} of positions) {
        const target = placedComponents.value.find((item) => item.id === id)
        if (!target || !Number.isFinite(x) || !Number.isFinite(y)) continue

        updates.push({target, x, y})
    }
    const movedComponents = updates.map(({target, x, y}) => ({...target, x, y}))
    if (hasComponentCollision(placedComponents.value, movedComponents)) {
        handleAddLog('无法移动：组件占地会与其他组件重叠。')
        return false
    }
    const paths = getConnectedAgvPathChanges(movedComponents, true)
    const geometry = [...movedComponents, ...paths.map(({component, updates}) => ({...component, ...updates}))]
    if (!routeChangesAreClear(geometry)) return false

    for (const {target, x, y} of updates) Object.assign(target, {x, y})
    applyAgvPathChanges(paths)
    return true
})

// 结合转弯角度和相邻线段长度，限制圆弧半径，避免相邻圆弧交叠。
const clampAGVPathCornerRadii = (component) => {
    if (!component.cornerRadii) return
    const path = getPathParameters(component.nodes, component)
    if (path) component.cornerRadii = path.cornerRadii
}

// 画布上双击标签改名后，写回单一数据源。
// 只改 displayName，不动 name/index，序号复用等逻辑不受影响
const handleRenameComponent = recordCanvasEdit(({id, displayName}) => {
    const target = placedComponents.value.find((item) => item.id === id)
    if (!target) return
    target.displayName = displayName
})

// 模型树删除控件（与画布同步）
const handleRemoveComponent = recordCanvasEdit((id) => {
    const target = placedComponents.value.find((item) => item.id === id)
    if (!target) return

    if (!checkPartChanges(placedComponents.value, target, null)) return
    if (target.type === 'node') clearAgvParkingAssignment(id)

    // 连着被删控件的连接线会失去一端，必须一并删除，否则画布上会残留悬空的线
    const orphanLines = placedComponents.value.filter(
        (item) =>
            item.type === 'connectionLine' && (item.fromId === id || item.toId === id)
    )

    // 连着被删站点或端口的 AGV 路径也一并删除
    const orphanAGVPaths = placedComponents.value.filter(
        (item) =>
            item.type === 'AGVpath' && (item.fromId === id || item.toId === id)
    )

    const removedIds = new Set([
        id,
        ...orphanLines.map((line) => line.id),
        ...orphanAGVPaths.map((path) => path.id)
    ])

    placedComponents.value = placedComponents.value.filter(
        (item) => !removedIds.has(item.id)
    )

    if (target.groupId) {
        const remaining = placedComponents.value.filter(item => item.groupId === target.groupId)
        if (remaining.length === 1) {
            expandFlowGroup(placedComponents.value, target.groupId)
            detachGroup(remaining)
        }
    }
    // 清理被删除及连带删除的选中项。
    handleSelectComponents(selectedIds.value.filter((selected) => !removedIds.has(selected)))

    // 输出日志：删除对象
    logs.value.push(`删除对象，类型：${target.type}，编号：${getComponentLabel(target)}`)

    // 连带删除的连接线也各自记录一条
    orphanLines.forEach((line) => {
        logs.value.push(
            `删除对象，类型：${line.type}，编号：${getComponentLabel(line)}（关联对象已删除）`
        )
    })

    // 连带删除的 AGV 路径也各自记录一条
    orphanAGVPaths.forEach((path) => {
        logs.value.push(
            `删除对象，类型：${path.type}，编号：${getComponentLabel(path)}（关联站点已删除）`
        )
    })
})

const removeSelectedComponents = recordCanvasEdit(() => {
    const ids = selectedIds.value.length ? [...selectedIds.value] : [selectedId.value]
    ids.forEach(handleRemoveComponent)
})

// 键盘删除：选中控件后按 Delete 删除该控件
const handleKeyDown = (e) => {
    if (!props.active) return
    if (e.key === 'Escape') closeGroupMenu()
    if (e.key !== 'Delete') return

    // 正在输入框中编辑时不触发删除
    const target = e.target
    const tag = target && target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable ||
        getWorkspacePanel(target) === 'console') {
        return
    }

    if (selectedId.value == null) return

    e.preventDefault()
    designCanvas.value?.finishCanvasDrag()
    removeSelectedComponents()
}

// 开始拖动右侧分割条
const startResizeRight = (e) => {
    isResizingRight.value = true
    e.preventDefault()
}

// 开始拖动左侧分割条
const startResizeLeft = (e) => {
    isResizingLeft.value = true
    e.preventDefault()
}

// 开始拖动底部分割条
const startResizeBottom = (e) => {
    isResizingBottom.value = true
    e.preventDefault()
}

// 拖动分割条
const handleMouseMove = (e) => {
    // 拖动右侧属性面板
    if (isResizingRight.value) {
        // 计算新宽度：从窗口右边缘到鼠标位置的距离
        const newWidth = window.innerWidth - e.clientX - 12 // 12px 是右侧 padding

        // 限制最小和最大宽度
        const minWidth = 250
        const maxWidth = 600
        rightPanelWidth.value = Math.max(minWidth, Math.min(maxWidth, newWidth))
    }

    // 拖动左侧资源面板
    if (isResizingLeft.value) {
        // 计算新宽度：鼠标位置减去左侧 padding
        const newWidth = e.clientX - 12 // 12px 是左侧 padding

        // 限制最小和最大宽度
        const minWidth = 200
        const maxWidth = 500
        leftPanelWidth.value = Math.max(minWidth, Math.min(maxWidth, newWidth))
    }

    // 拖动底部控制台
    if (isResizingBottom.value) {
        // 计算新高度：从窗口底部到鼠标位置的距离
        const newHeight = window.innerHeight - e.clientY - 42 // 42px = 24+12+6
        // 限制最小和最大高度
        const minHeight = 100
        const maxHeight = 400
        bottomPanelHeight.value = Math.max(minHeight, Math.min(maxHeight, newHeight))
    }
}

// 停止拖动分割条
const handleMouseUp = () => {
    isResizingRight.value = false
    isResizingLeft.value = false
    isResizingBottom.value = false
}

onMounted(() => {
    window.addEventListener('pointerdown', closeGroupMenu)
    window.addEventListener('blur', closeGroupMenu)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
})

onBeforeUnmount(() => {
    window.removeEventListener('pointerdown', closeGroupMenu)
    window.removeEventListener('blur', closeGroupMenu)
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('mousemove', handleMouseMove)
    window.removeEventListener('mouseup', handleMouseUp)
})

// 暴露方法供 App.vue 调用
defineExpose({
    canCopyComponents,
    canPasteComponents,
    copyComponents,
    pasteComponents,
    handleControlChange,
    undoCanvasEdit,
    transferAgvWarehouseWorkpiece,
    canSelectAll,
    selectAll
})
</script>

<style scoped>
.group-menu { position: fixed; z-index: 1200; padding: 4px; border: 1px solid #cbd5e1; border-radius: 6px; background: white; box-shadow: 0 4px 14px #0f172a24; }
.group-menu button, .group-panel button { display: block; width: 100%; padding: 7px 12px; border: 0; border-radius: 4px; text-align: left; background: #fff; color: #1e293b; font-size: 13px; cursor: pointer; }
.group-menu button { min-width: 144px; }
.group-menu button:hover, .group-panel button:hover { background: #eaf2ff; color: #165cc7; }
.group-panel { padding: 16px; display: flex; flex-direction: column; gap: 6px; overflow: auto; height: 100%; font-size: 13px; }
.group-panel label { display: flex; align-items: center; gap: 8px; margin: 10px 0; }
.group-panel input { flex: 1; min-width: 0; border: 1px solid #cbd5e1; padding: 5px; border-radius: 4px; }
.group-panel span { color: #64748b; }

/* 主容器布局 */
.workspace-layout {
    display: flex;
    gap: 0;
    width: 100%;
    height: 100%;
    flex: 1;
    background-color: #f5f7f9;
    overflow: hidden;
    padding: 12px;
    box-sizing: border-box;
}

.canvas-toolbar {
    display: flex;
    flex-direction: row;
    flex: 0 0 auto;
    min-height: 30px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    width: 100%;
    padding-block: 2px;
    background-color: #ffffff;
    align-items: center;
    user-select: none;
    border: 1px solid #e0e0e0;
    border-bottom: 0;
    border-radius: 5px 5px 0 0;
}
.canvas-toolbar > div { flex-shrink: 0; }
.canvas-view-controls { display: flex; align-items: center; }
.toolbar-button-tooltip {
    display: inline-flex;
}
.btn {
    display: flex;
    border-radius: 8px;
    border: none;
    background-color: #fefefe;
    align-items: center;
    padding: 4px 6px 4px 6px;
    margin-left: 4px;
    user-select: none;
    cursor: pointer;
    position: relative
}
.btn.active {
    background-color: #eff6ff;
}
.coordinate-system-toggle { gap: 4px; }
.coordinate-system-toggle input { margin: 0; accent-color: #0780ff; cursor: pointer; }
.coordinate-system-toggle:has(input:focus-visible) { outline: 2px solid #93c5fd; outline-offset: 1px; }
.btn:not(:disabled):hover {
    background-color: #e8eaf0;
}
.btn:disabled {
    cursor: not-allowed;
    pointer-events: none;
}
.btn:disabled .btn-img {
    opacity: 0.4;
}
.btn-img {
    width: 20px;
    height: 20px;
    user-select: none;
    -webkit-user-drag: none;
}
/* 通用面板样式 - 每个面板都有圆角边框 */
.panel-box {
    background-color: #ffffff;
    border: 1px solid #e0e0e0;
    border-radius: 0 0 5px 5px;
    overflow: hidden;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

/* 左侧资源面板 */
.panel-box:focus,
.canvas-panel :deep(canvas:focus) {
    outline: none;
}

.left-panel {
    flex: 0 0 auto;
    min-width: 200px;
    max-width: 500px;
    height: 100%;
}

/* 中间区域容器 */
.center-container {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
    min-height: 0;
    height: 100%;
}

/* 画布面板 */
.canvas-panel {
    flex: 1;
    min-height: 0;
    position: relative;
    isolation: isolate;
}

/* 底部控制台面板 */
.bottom-panel {
    flex: 0 0 auto;
    min-height: 100px;
    max-height: 400px;
}

/* 分割条 - 垂直方向（左右分割） */
.resizer-vertical {
    width: 12px;
    cursor: col-resize;
    background-color: transparent;
    position: relative;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
}

/* 分割条 - 水平方向（上下分割） */
.resizer-horizontal {
    height: 12px;
    cursor: row-resize;
    background-color: transparent;
    position: relative;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
}

/* 分割线 - 默认不可见 */
.resizer-line {
    background-color: transparent;
    transition: background-color 0.2s;
}

.resizer-vertical .resizer-line {
    width: 2px;
    height: 100%;
}

.resizer-horizontal .resizer-line {
    width: 100%;
    height: 2px;
}

/* 悬停时显示分割线 */
.resizer-vertical:hover .resizer-line {
    background-color: #d1d5db;
}

.resizer-horizontal:hover .resizer-line {
    background-color: #d1d5db;
}

/* 拖动时加深颜色 */
.resizer-vertical:active .resizer-line {
    background-color: #9ca3af;
}

.resizer-horizontal:active .resizer-line {
    background-color: #9ca3af;
}

/* 右侧属性面板 */
.right-panel {
    flex: 0 0 auto;
    min-width: 250px;
    max-width: 600px;
    height: 100%;
}
.separator {
    width: 1px;
    height: 20px;
    margin: 0 6px 0 10px;
    background-color: #c9d0d4;
    flex-shrink: 0;
    user-select: none;
}
</style>
