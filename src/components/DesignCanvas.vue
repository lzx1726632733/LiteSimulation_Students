<template>
    <div class="design-canvas">
        <div
            class="canvas-container"
            ref="canvasContainer"
            :style="{ padding: CONTAINER_PADDING + 'px' }"
        >
            <!-- Canvas 只覆盖视口；模型位置和尺寸始终以米保存。 -->
            <canvas
                ref="canvas"
                :style="{ cursor: cursorStyle }"
                tabindex="0"
                aria-label="设计画布：左键选择、拖动或框选控件，按住中键平移画布，滚轮缩放，移动步长 0.01 米，靠近控件中线或边缘自动对齐，Alt 暂停自动对齐"
                @pointerdown="handleMouseDown"
                @pointermove="handleMouseMove"
                @pointerup="handleMouseUp"
                @pointercancel="handlePointerCancel"
                @lostpointercapture="handlePointerCancel"
                @pointerleave="handleMouseLeave"
                @pointerenter="handleMouseEnter"
                @wheel.prevent="handleWheel"
                @auxclick.prevent
                @contextmenu="handleCanvasContextMenu"
                @click="handleCanvasClick"
            ></canvas>
            <div v-if="portHint" class="port-hint" role="tooltip"
                 :style="portPopupStyle(portHint.point, portHint.cell ? 204 : 166, 56)">
                <template v-if="portHint.cell">
                    <div>第 {{ portHint.cell.level }} 层 · 第 {{ portHint.cell.row }} 行 · 深位 {{ portHint.cell.depth }} · 第 {{ portHint.cell.column }} 列</div>
                    <div>库存 {{ portHint.cell.count }} / {{ portHint.cell.capacity }}</div>
                </template>
                <div v-else-if="portHint.component.type === WAREHOUSE_TYPE">{{ portHint.agv[0].label }}</div>
                <template v-else>
                    <div v-if="portHint.conveyor.length === 2">传送带上下料共用点</div>
                    <div v-if="portHint.agv.length === 2">AGV 上下料共用点</div>
                </template>
            </div>
            <!--
                pointercancel:	指针操作被系统中断时清理状态。
                lostpointercapture:	画布失去指针捕获时清理状态，避免拖动状态残留。
                auxclick: 阻止辅助按键点击的默认行为；
            -->
            <!-- 双击名称标签时，在标签原位覆盖一个输入框用于改名 -->
            <input
                v-if="editingId"
                ref="labelInput"
                v-model="editingText"
                class="label-editor"
                :style="labelEditorStyle"
                :maxlength="LABEL_MAX_LENGTH"
                @keydown.enter.prevent="commitLabelEdit"
                @keydown.esc.prevent.stop="cancelLabelEdit"
                @blur="commitLabelEdit"
            />
        </div>

        <!-- 恢复全局视图；缩放使用滚轮，移动精度固定为 0.01m。 -->
        <div class="zoom-controls">
            <button
                class="zoom-btn"
                title="恢复全局缩放，显示全部控件"
                @click="resetZoom"
            >显示全部
            </button>
        </div>
    </div>

</template>

<script setup>
import {supportsPropertyDialog} from '../config/properties/index.js';
import {insideOutline, shapeIconPosition} from '../utils/shapeGeometry.js';
import {getShapeOutline} from '../utils/stations.js';
import {ref, onMounted, onBeforeUnmount, nextTick, computed, watch} from "vue";
import {getComponentLabel} from "../utils/componentLabel.js";
import {alignBounds, alignPolygonEdges, findPortMidpoint} from "../utils/alignment.js";
import {
    DEFAULT_STATION_SIZE,
    getStationType,
    getNextStationIndex,
    getComponentBounds,
    getComponentCenter,
    getComponentFootprint,
    getComponentQuarterTurns,
    getComponentRotationDegrees
} from "../utils/stations.js";
import {areComponentPortsEnabled, formatAgvEndpointLabel, getAgvEndpointPosition, resolveAgvPortKey,
    getComponentPorts, getComponentPortPosition} from "../utils/componentPorts.js";
import {getConnectionGeometry, getConveyorWidth} from "../utils/connectionLine.js";
import {encloseCanvasBounds} from '../utils/canvasGeometry.js';
import {agvSizeInMeters, canParkAgv, findAgvConfiguration, normalizeAgvRow} from '../utils/agvConfiguration.js';
import {singleInstanceMessages} from '../config/controlMenuData.js';
import {getLocalTriangleVertices, getTriangleVertices, TRIANGULAR_OBSTACLE_TYPE} from '../utils/triangleObstacle.js';
import {getWallGeometry, RECTANGULAR_WALL_TYPE} from '../utils/rectangularWall.js';
import {hasWallRouteCollision} from '../utils/wallRoutes.js';
import {getVisibleWarehouseStock, getWarehouseBounds, getWarehouseCellAt, getWarehouseLayout, getWarehouseSettings,
    WAREHOUSE_TYPE} from '../utils/warehouse.js';
import {drawWarehousePlan} from '../utils/warehouseDrawing.js';
import {footprintsOverlap, getCollisionFootprint, getContactNormals, resolveComponentDrag} from "../utils/componentCollision.js";
import {
    AGV_PATH_COLOR,
    AGV_PATH_STROKE_WIDTH,
    buildPathGeometry,
    pointOnPathSegment,
    distanceToPathSegment,
    tracePathGeometry,
    isPointInPathArea,
    getPathGeometryBounds,
    getPathBounds,
    getAgvPathDirection
} from "../utils/agvPath.js";
import {
    RECTANGULAR_OBSTACLE_TYPE,
    CIRCULAR_OBSTACLE_TYPE,
    OBSTACLE_COMPONENT_TYPES,
    RESIZABLE_COMPONENT_TYPES,
    DEFAULT_COMPONENT_SHADOW_COLORS,
    DEFAULT_COMPONENT_SIZES,
    getDefaultShadowColor
} from "../utils/componentAppearance.js";

// 定义 props
const props = defineProps({
    active: {type: Boolean, default: true},
    placementModifier: {type: String, default: 'ctrlKey'},
    activeControl: {
        type: Object,
        default: null,
    },
    // 已放置控件列表（由父组件统一维护，与模型树共享同一数据源）
    placedComponents: {
        type: Array,
        default: () => [],
    },
    showGrid: {type: Boolean, default: true},
    showNames: {type: Boolean, default: true},
    autoAlignment: {type: Boolean, default: true},
    showCoordinateSystem: {
        type: Boolean,
        default: true,
    },
    // 当前在模型树中选中的控件 id
    selectedId: {
        type: String,
        default: null,
    },
    selectedIds: {
        type: Array,
        default: () => [],
    },
});

// 定义 emit
const emit = defineEmits([
    "placement-done",
    "add-log",
    "component-placed",
    "select-component",
    "select-components",
    "group-menu",
    "canvas-drag-start",
    "canvas-drag-end",
    "update-component-position",
    "update-component-positions",
    "resize-obstacle-edge",
    "update-component-properties",
    "rename-component",
    "open-component-properties",
]);

// 控件唯一 id 计数器（序号 index 会在删除后被复用，因此需要独立的稳定 id）
//
// 计数器不能只靠自增：它是本组件的局部状态，而 placedComponents 由父组件持有。
// 一旦本组件的 setup 重新执行而父组件的数组还在（热更新最容易触发），计数器归零，
// 新控件会拿到已被占用的 id。id 撞车后按 id 匹配的地方全部失准——选中一个会同时
// 框住两个、拖拽会挪错对象。所以每次取 id 都从现有数据里重新求一次下界。
let componentIdCounter = 0;

// 生成一个在当前 placedComponents 中确定唯一的 id。
// 先把计数器推到已占用的最大编号之上，再自增，因此计数器被重置也不会撞车
const createComponentIds = (count, components = props.placedComponents) => {
    for (const item of components) {
        const match = /^component-(\d+)$/.exec(item.id);
        if (match) componentIdCounter = Math.max(componentIdCounter, Number(match[1]));
    }
    return Array.from({length: count}, () => `component-${++componentIdCounter}`);
};
const createComponentId = () => createComponentIds(1)[0];

// 模型以米保存；视图比例、原点与固定移动步长相互独立。
const SNAP_STEP = 0.01; // 固定的移动或吸附步长是 0.01 米。它属于模型坐标，不会因为放大或缩小而改变。
const ALIGNMENT_THRESHOLD_PX = 6;   // 自动对齐的触发距离是 6 个屏幕像素。这是屏幕上的距离；缩放变化时，代码会根据 ppm 换算成相应的模型距离。
const alignmentGuides = ref([]);    // 用响应式数组保存当前的对齐辅助线信息。没有对齐线时通常为空数组；计算出对齐位置时，数组中会有对应的数据。
// ppm 是当前缩放比例，单位可以理解为“像素/米”。
const DEFAULT_PPM = 10; // 默认每米显示为 10 像素。
const MIN_PPM = 0.001;  // 缩放比例允许的最小值，限制最小缩放程度。
const MAX_PPM = 1000;   // 缩放比例允许的最大值，限制最大放大程度。
const SMALL_GRID_SIZE = 10; // 站点和放置光标的屏幕尺寸
const ppm = ref(DEFAULT_PPM);   // 保存当前使用的比例。它变化时，依赖它的计算属性也会重新计算。
// 视口左上角对应的物理坐标；X 向右、Y 向上，均允许负数。
const viewOrigin = ref({x: 0, y: 0});
const viewportWidth = ref(1);   // 保存视口的屏幕宽度和高度，单位是像素。初始值 1 是占位值，组件挂载并测量实际尺寸后会更新。
const viewportHeight = ref(1);

// 网格只负责显示，自动选择 1、2、5 系列间距，最细显示 0.01m。
const metersPerCell = computed(() => {
    const target = Math.max(SNAP_STEP, 12 / ppm.value); // 确保计算目标不会小于 0.01 米。
    const base = 10 ** Math.floor(Math.log10(target));  // floor：向下取整，计算一个比 target 小或等于它的 10 的整数次幂，用它来确定网格间距的数量级。
    return [1, 2, 5, 10].find((factor) => factor * base >= target) * base;
});

// 可调整尺寸控件的默认实际尺寸与阴影颜色共用 componentAppearance 配置。

// 网格与背景颜色
const GRID_COLOR = "#e0e0e0"; // 网格线颜色（浅灰，需与背景有足够对比度）
const BACKGROUND_COLOR = "#fefefe"; // 背景色

// 画布容器内边距（像素）。作为单一来源同时驱动 JS 坐标换算与 CSS 样式，避免两处不一致
const CONTAINER_PADDING = 0;

// 引用
const canvas = ref(null);
const canvasContainer = ref(null);

// 位图始终与视口同大，平移和缩放不会改变模型的可用范围。
const canvasWidth = computed(() => viewportWidth.value);    // 画布的宽（或者叫长）
const canvasHeight = computed(() => viewportHeight.value);  // 画布的高
const totalCanvasWidth = computed(() => viewportWidth.value);
const totalCanvasHeight = computed(() => viewportHeight.value);
const viewOffsetX = computed(() => -viewOrigin.value.x * ppm.value);
const viewOffsetY = computed(() => viewOrigin.value.y * ppm.value);
const panning = ref(false);
const selectionBox = ref(null);
const selectedIdSet = computed(() => new Set(
    props.selectedIds?.length ? props.selectedIds : props.selectedId ? [props.selectedId] : [],
));
const isComponentSelected = (id) => selectedIdSet.value.has(id);
const isMovableComponent = (component) =>
    component.type !== "connectionLine" && component.type !== "AGVpath";
let panStart = null;
let resizeObserver = null;

// 光标状态
const showCursor = ref(false);
// 放置锚点的世界坐标（米），以此点作为控件中心；优先对齐控件，否则按 0.01m 吸附。
const cursorX = ref(0);
const cursorY = ref(0);
const mouseInsideCanvas = ref(false);

// 拖拽已放置控件的状态
const dragging = ref(false); // 是否正在拖拽控件
const dragId = ref(null); // 正在拖拽的控件 id
// 鼠标按下点相对于控件左下角的偏移，保证拖拽时控件不会”跳”到鼠标处
const dragOffsetX = ref(0);
const dragOffsetY = ref(0);
// 控件在本次拖拽开始时的原始位置（Shift 锁定主方向时用作被锁定轴的固定值）
const dragOriginX = ref(0);
const dragOriginY = ref(0);
// 是否发生过实际移动（用于区分”点击选中”与”拖拽移动”，避免多余日志/更新）
const dragMoved = ref(false);
let dragOrigins = [];
let dragContacts = null;

let shiftClickId = null;
let keepSelectionOnClick = false;
const obstacleResize = ref(null);
const hoveredObstacleAxis = ref(null);

// 拖拽路径拐点的状态
const draggingCorner = ref(false); // 是否正在拖拽拐点
const dragPathId = ref(null); // 正在拖拽拐点所属的路径 id
const dragCornerIndex = ref(null);
const dragCornerOriginX = ref(0); // 拐点原始位置 x
const dragCornerOriginY = ref(0); // 拐点原始位置 y

// 名称标签样式（绘制与输入框共用，保证改名时文字不跳动）
const LABEL_FONT_SIZE = 12;
const LABEL_FONT = `${LABEL_FONT_SIZE}px sans-serif`;
const LABEL_GAP = 2; // 标签与控件图标之间的间距
const LABEL_HIT_PADDING = 3; // 标签命中区域的外扩量（文字太窄，纯文字区不好点）
const LABEL_MAX_LENGTH = 32; // 改名长度上限，避免超长名称糊住画布

// 每个控件名称标签的实际包围盒（绘制时记录），供双击命中判定与输入框定位共用，
// 保证"看到的标签"和"点得到的区域"以及输入框位置三者一致。
// key = 控件 id，value = { x, y, width, height }（网格坐标系）
const labelRects = new Map();

// 正在改名的控件 id（null 表示没有在改名）
const editingId = ref(null);
// 输入框中的文本
const editingText = ref("");
const labelInput = ref(null);

// 连接线模式状态
const connectionLineMode = ref(false); // 是否处于连接线模式
const firstPort = ref(null);
const connectionWaypoints = ref([]);
const tempLineEnd = ref(null); // 临时连接线终点（鼠标位置）
const CONNECTION_PORT_GRAB = 8;
const PORT_MARKER_RADIUS = 4;
const portHint = ref(null);

// 只合并同一控件上实际坐标相同的料点，缩放不影响分组。
const portMarkers = computed(() => props.placedComponents.flatMap(component => {
    const markers = [];
    for (const port of getComponentPorts(component)) {
        if (!areComponentPortsEnabled(component, port.key)) continue;
        const point = getComponentPortPosition(component, port.key);
        let marker = markers.find(m => Math.hypot(m.point.x - point.x, m.point.y - point.y) < 1e-9);
        if (!marker) {
            marker = {component, point, conveyor: [], agv: []};
            markers.push(marker);
        }
        marker[port.group].push(port);
    }
    return markers;
}));

// 使用与画布标记相同的世界坐标，共用点只参与一次吸附。
const alignmentPorts = computed(() => {
    const byId = new Map();
    for (const {component, point} of portMarkers.value) {
        if (!byId.has(component.id)) byId.set(component.id, []);
        byId.get(component.id).push(point);
    }
    return byId;
});

function portPopupStyle(point, width, height) {
    const x = toPx(point.x) + viewOffsetX.value;
    const y = toScreenY(point.y) + viewOffsetY.value;
    return {
        left: Math.max(0, x + 16 + width <= canvasWidth.value ? x + 16 : x - width - 16) + 'px',
        top: Math.max(0, Math.min(y - 12, canvasHeight.value - height)) + 'px',
    };
}
const CONNECTION_HANDLE_SIZE = 8;

// AGV 路径模式状态
const agvPathMode = ref(false); // 是否处于 AGV 路径绘制模式
const agvStartEndpoint = ref(null);
const agvPathPoints = ref([]); // 当前 AGV 路径的起点及中间拐点
const tempAGVPoint = ref(null); // 临时 AGV 路径点（鼠标位置）

// 图片缓存对象
const imageCache = new Map();

// 预加载图片
const preloadImage = (src) => {
    return new Promise((resolve, reject) => {
        // 如果已经缓存，直接返回
        if (imageCache.has(src)) {
            resolve(imageCache.get(src));
            return;
        }

        const img = new Image();
        img.onload = () => {
            imageCache.set(src, img);
            resolve(img);
        };
        img.onerror = reject;
        img.src = src;
    });
};

// 计算光标样式
const cursorStyle = computed(() => {
    if (panning.value) return "grabbing";
    if (selectionBox.value) return "crosshair";
    if (dragging.value) return "move";
    if (connectionLineMode.value || agvPathMode.value) {
        return "crosshair";
    }
    const resizeAxis = obstacleResize.value?.axis ?? hoveredObstacleAxis.value;
    if (resizeAxis === 'radius' || resizeAxis === 'vertex') return 'crosshair';
    if (resizeAxis) return resizeAxis === 'x' ? 'ew-resize' : 'ns-resize';
    return "default";
});

// 判断是否应该显示自定义光标
const shouldShowCustomCursor = computed(() => {
    return (
        mouseInsideCanvas.value &&
        !panning.value &&
        !selectionBox.value &&
        props.activeControl &&
        props.activeControl.type !== "select" &&
        props.activeControl.type !== "connectionLine" &&
        props.activeControl.type !== "AGVpath"
    );
});

// 监听激活控件变化，判断是否进入连接线模式或 AGV 路径模式
let repeatingPlacement = false;

function finishPlacement(event) {
    repeatingPlacement = Boolean(event[props.placementModifier] && !singleInstanceMessages.has(props.activeControl?.type));
    if (!repeatingPlacement) emit("placement-done");
}

function stopContinuousPlacement(event) {
    if (!repeatingPlacement || event?.[props.placementModifier]) return;
    repeatingPlacement = false;
    emit("placement-done");
}

watch(
    () => props.activeControl,
    (newControl, oldControl) => {
        repeatingPlacement = false;
        portHint.value = null;
        showCursor.value = false;
        alignmentGuides.value = [];
        hoveredObstacleAxis.value = null;
        const isLineMode = newControl?.type === "connectionLine";
        const wasLineMode = oldControl?.type === "connectionLine";
        const isAGVPathMode = newControl?.type === "AGVpath";
        const wasAGVPathMode = oldControl?.type === "AGVpath";

        connectionLineMode.value = isLineMode;
        agvPathMode.value = isAGVPathMode;

        // 重置连接线状态
        if (!isLineMode) clearConnectionDraft();

        // 重置 AGV 路径状态
        if (!isAGVPathMode) clearAGVPathDraft();

        // 刚切到连接线或 AGV 路径模式：清掉上一步残留的选中态
        if ((isLineMode && !wasLineMode) || (isAGVPathMode && !wasAGVPathMode)) {
            emit("select-component", null);
        }

        drawGrid();
    }
);

// 绘制上下文与后备缓冲尺寸缓存。
//
// 给 canvas.width/height 赋值会让浏览器丢弃并重新分配整块像素缓冲区
// 并重置全部 context 状态，写 style.width/height 还会触发 layout。这些开销与"画什么"无关，
// 只取决于画布多大，所以从每帧的 drawGrid 里挪出来，仅在尺寸或设备像素比真正变化时执行。
let canvasCtx = null;
let backingWidth = 0; // 上次同步时的画布总宽（CSS 像素）
let backingHeight = 0;
let backingDpr = 0;

// 按需同步 canvas 后备缓冲尺寸。返回 2D context，画布不可用时返回 null。
// 尺寸未变时只重置变换矩阵，不碰 width/height
const syncCanvasSize = () => {
    const el = canvas.value;
    if (!el) return null;   // 	元素尚未挂载时，返回 null，避免继续操作。

    // 首次调用时取得 2D 绘图对象，并缓存在 canvasCtx 中。
    if (!canvasCtx) canvasCtx = el.getContext("2d");

    const totalWidth = totalCanvasWidth.value;  // 读取画布希望显示的宽度，单位是 CSS 像素。
    const totalHeight = totalCanvasHeight.value;
    /*            可以把 Canvas 理解成一张图片：`canvas.width` 和 canvas.height 决定这张图片有多少像素；CSS 宽高决定它在屏幕上显示多大。
                假设画布显示为 800 × 600 CSS 像素，设备像素比 dpr = 2。这块显示区域实际占用 1600 × 1200 个屏幕像素。
                - 如果内部画布仍只有 800 × 600 像素，浏览器需要把它放大显示。原来一个像素要覆盖多个屏幕像素，细线边缘可能显得模糊。
                - 代码把内部画布设为 1600 × 1200 像素，同时保持 CSS 显示尺寸为 800 × 600。这样画布有足够的像素来描绘细节。
    * */
    const dpr = window.devicePixelRatio || 1;   // 	读取设备像素比；取不到时按 1 处理。
    // 只有显示尺寸或设备像素比变化时，才重新设置像素缓冲区。
    if (
        backingWidth !== totalWidth ||
        backingHeight !== totalHeight ||
        backingDpr !== dpr
    ) {
        // 后备缓冲按设备像素比放大，保证高 DPI 屏下线条不发虚
        el.width = totalWidth * dpr;    // 	设置画布内部的实际像素宽度。
        el.height = totalHeight * dpr;
        // CSS 尺寸仍用逻辑像素，浏览器负责缩放显示
        el.style.width = totalWidth + "px";
        el.style.height = totalHeight + "px";
        // 记录这次使用的尺寸和 dpr，供下次判断是否需要更新。
        backingWidth = totalWidth;
        backingHeight = totalHeight;
        backingDpr = dpr;
    }

    // 重建缓冲会清空变换矩阵，未重建时上一帧的 scale 还在，两种情况都要重设。
    // 直接给出最终矩阵，省掉 setTransform + scale 两步
    canvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return canvasCtx;
};

// 按世界坐标绘制可见网格，平移时网格与控件一起移动。
const drawGridLines = (ctx) => {
    const step = metersPerCell.value;   // 当前网格间距，单位：米/格
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    const startX = Math.ceil(viewOrigin.value.x / step);    // 左边界：视口内第一条竖线的网格编号
    const endX = Math.floor((viewOrigin.value.x + canvasWidth.value / ppm.value) / step);   // 右边界：视口内最后一条竖线的网格编号，canvasWidth / ppm 把视口宽度从像素换算成米
    const startY = Math.ceil((viewOrigin.value.y - canvasHeight.value / ppm.value) / step); // 下边界：视口内第一条横线的网格编号，因为世界坐标 Y 向上，所以从顶部向下要做减法
    const endY = Math.floor(viewOrigin.value.y / step); // 上边界：视口内最后一条横线的网格编号
    for (let cell = startX; cell <= endX; cell++) {
        const x = viewOffsetX.value + cell * step * ppm.value;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, totalCanvasHeight.value);
    }
    for (let cell = startY; cell <= endY; cell++) {
        const y = viewOffsetY.value - cell * step * ppm.value;
        ctx.moveTo(0, y);
        ctx.lineTo(totalCanvasWidth.value, y);
    }
    ctx.stroke();   // 把前面加入路径的所有线条一次性画出来
};

// 合并到动画帧重绘视口，避免缩放时创建整张模型大小的位图。
const drawGridNow = () => {
    const ctx = syncCanvasSize();
    if (!ctx) return;   // 	Canvas 尚不可用时停止绘制。
    ctx.fillStyle = BACKGROUND_COLOR;
    ctx.fillRect(0, 0, totalCanvasWidth.value, totalCanvasHeight.value);    // 用背景色覆盖整个画布，同时盖掉上一帧的内容。
    ctx.save(); // 	保存当前绘图状态，包括坐标变换、样式等，方便最后恢复。
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth.value, canvasHeight.value);  // 定义一个与可见画布区域相同的矩形。
    ctx.clip(); // 	将这个矩形设为裁剪区域，后续绘制超出区域的部分不会显示。
    if (props.showGrid !== false) drawGridLines(ctx);
    ctx.translate(viewOffsetX.value, viewOffsetY.value);    // 移动绘图坐标原点，让世界坐标 (0, 0) 对应到当前视图中的正确像素位置
    drawPlacedComponents(ctx);  // 绘制已经放置的控件、路径和连接线。
    if (props.showCoordinateSystem) drawOriginMarker(ctx);  // 只控制坐标轴绘制，坐标变换与对齐参考仍保留。
    if (showCursor.value) drawCursor(ctx);  // 	需要显示自定义放置光标时才绘制它。
    drawAlignmentGuides(ctx);   // 绘制拖动控件时的对齐参考线。
    drawSelectionBox(ctx);  // 绘制鼠标框选区域。
    ctx.restore();  // 恢复 save() 时的状态，撤销本次设置的裁剪和坐标平移；已经画出的内容不会被撤销。
};

// 标记实际原点 (0, 0)。箭头固定为屏幕上的短线。
const drawOriginMarker = (ctx) => {
    // 原点移出视口时不单独留下箭头，以免被误认为固定在屏幕上的方向标。
    if (
        viewOffsetX.value < 0 || viewOffsetX.value > canvasWidth.value ||
        viewOffsetY.value < 0 || viewOffsetY.value > canvasHeight.value
    ) return;

    const length = 40;
    const arrowSize = 6;
    const originColor = "#dc2626";
    const xColor = "#2563eb";
    const yColor = "#15803d";
    ctx.save();
    ctx.lineWidth = 1.5;

    // X 轴和箭头使用蓝色，Y 轴和箭头使用绿色。
    ctx.strokeStyle = xColor;
    ctx.fillStyle = xColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(length, 0);
    ctx.lineTo(length - arrowSize, -arrowSize / 2);
    ctx.lineTo(length - arrowSize, arrowSize / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = yColor;
    ctx.fillStyle = yColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -length);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -length);
    ctx.lineTo(-arrowSize / 2, -length + arrowSize);
    ctx.lineTo(arrowSize / 2, -length + arrowSize);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = originColor;
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("0", -5, -5);
    ctx.fillStyle = xColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("X", length + 5, 0);
    ctx.fillStyle = yColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("Y", 0, -length - 5);
    ctx.restore();
};

// 重绘调度：把一帧内的多次重绘请求合并成一次。
//
// 原生 mousemove 在高精度鼠标上可达数百 Hz，远超屏幕刷新率，同步重绘出来的多数帧
// 会直接被丢弃。另外一次拖拽 mousemove 往往会请求两次重绘（处理函数显式调用一次，
// emit 改动父组件数据后 deep watch 又触发一次），合并后这类重复也一并消失。
let drawScheduled = false;
let rafId = 0;

// 请求一次重绘。同一帧内多次调用只会真正画一次
const drawGrid = () => {
    if (drawScheduled) return;
    drawScheduled = true;

    rafId = requestAnimationFrame(() => {
        drawScheduled = false;
        rafId = 0;
        drawGridNow();
    });
};

// 取消已排队但未执行的重绘（组件卸载时用，避免回调落在已销毁的画布上）
const cancelScheduledDraw = () => {
    if (!rafId) return;
    cancelAnimationFrame(rafId);
    rafId = 0;
    drawScheduled = false;
};

// 米 ↔ 像素换算。数据层存米，绘制时用 toPx 投影像素；反算用 toMeters
const toPx = (meters) => meters * ppm.value;
// 世界坐标 X 向右、Y 向上；矩形 x/y 是左下角，尺寸始终为正。
// 只转换位置的 Y，长度、文字和图标保持正常的屏幕方向。
const toScreenY = (y) => -toPx(y);
const toMeters = (px) => px / ppm.value;

// 米转显示字符串（去尾零），供日志与坐标显示使用
const fmtMeters = (m) => String(+m.toPrecision(6));

// 控件图标在屏幕上的最大尺寸（像素）。图标视觉大小固定，不随缩放/控件尺寸无限放大
const ICON_SIZE_PX = 32;
const OBSTACLE_HATCH_PITCH = 8 * Math.SQRT2; // 45° 斜线沿垂直于线条的方向间隔 8 CSS 像素。
const getObstacleCornerRadius = (width, height) => Math.min(3.5, width / 4, height / 4);

const drawObstacle = (ctx, {x, y, width, height}, {fillColor, selected = false, preview = false, points, circular,
    handles = selected} = {}) => {
    // 只为视口中可见的部分生成斜线。
    const left = Math.max(x, -viewOffsetX.value);
    const top = Math.max(y, -viewOffsetY.value);
    const visibleWidth = Math.min(x + width, canvasWidth.value - viewOffsetX.value) - left;
    const visibleHeight = Math.min(y + height, canvasHeight.value - viewOffsetY.value) - top;
    if (visibleWidth <= 0 || visibleHeight <= 0) return;

    ctx.save();
    if (preview) ctx.globalAlpha = 0.65;
    const centerX = x + width / 2, centerY = y + height / 2;
    const traceOutline = () => {
        ctx.beginPath();
        if (circular) {
            ctx.arc(centerX, centerY, width / 2, 0, Math.PI * 2);
        } else {
            ctx.moveTo(points[0].x, points[0].y);
            ctx.lineTo(points[1].x, points[1].y);
            ctx.lineTo(points[2].x, points[2].y);
            ctx.closePath();
        }
    };

    ctx.save();
    if (points || circular) {
        traceOutline();
        ctx.clip();
    }
    ctx.fillStyle = fillColor || DEFAULT_COMPONENT_SHADOW_COLORS[RECTANGULAR_OBSTACLE_TYPE];
    ctx.fillRect(left, top, visibleWidth, visibleHeight);

    ctx.beginPath();
    ctx.rect(left, top, visibleWidth, visibleHeight);
    ctx.clip();
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const phase = ((x - left + y - top) % OBSTACLE_HATCH_PITCH + OBSTACLE_HATCH_PITCH) % OBSTACLE_HATCH_PITCH;
    for (let offset = phase; offset <= visibleWidth + visibleHeight; offset += OBSTACLE_HATCH_PITCH) {
        ctx.moveTo(left + offset, top);
        ctx.lineTo(left + offset - visibleHeight, top + visibleHeight);
    }
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = selected || preview ? "#2566fd" : "#334155";
    ctx.lineWidth = selected ? 2 : 1;
    if (preview) ctx.setLineDash([5, 3]);
    if (points || circular) {
        traceOutline();
        ctx.stroke();
    } else {
        ctx.strokeRect(x, y, width, height);
    }
    if (handles) {
        const radius = getObstacleCornerRadius(width, height);
        const handles = points ?? (circular ? [
            {x, y: centerY}, {x: x + width, y: centerY},
            {x: centerX, y}, {x: centerX, y: y + height},
        ] : [x, x + width].flatMap(cornerX =>
            [y, y + height].map(cornerY => ({x: cornerX, y: cornerY}))));
        ctx.fillStyle = "#2566fd";
        ctx.beginPath();
        for (const corner of handles) {
            ctx.moveTo(corner.x + radius, corner.y);
            ctx.arc(corner.x, corner.y, radius, 0, Math.PI * 2);
        }
        ctx.fill();
        if (points && points.every((point, index) => {
            const next = points[(index + 1) % points.length];
            return Math.hypot(point.x - next.x, point.y - next.y) >= 28;
        })) {
            const centerX = points.reduce((sum, point) => sum + point.x, 0) / 3;
            const centerY = points.reduce((sum, point) => sum + point.y, 0) / 3;
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            points.forEach((point, index) => {
                const dx = point.x - centerX, dy = point.y - centerY;
                const distance = Math.hypot(dx, dy);
                ctx.fillText('ABC'[index], point.x + dx / distance * 11, point.y + dy / distance * 11);
            });
        }
    }
    ctx.restore();
};

const triangleScreenPoints = component => getTriangleVertices(component).map(point => ({
    x: toPx(point.x), y: toScreenY(point.y),
}));

const drawWall = (ctx, wall, options) => {
    const {parts, exitPoints} = getWallGeometry(wall);
    for (const {x, y, width, height} of parts) {
        drawObstacle(ctx, {x: toPx(x), y: toScreenY(y + height), width: toPx(width), height: toPx(height)},
            {...options, handles: false});
    }
    ctx.save();
    ctx.fillStyle = '#16a34a';
    for (const point of exitPoints) {
        ctx.beginPath();
        ctx.arc(toPx(point.x), toScreenY(point.y), 3, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
};

const drawWarehouse = (ctx, warehouse, options) => {
    const layout = getWarehouseLayout(warehouse);
    const bounds = getWarehouseBounds(warehouse, layout);
    drawWarehousePlan(ctx, layout, {
        left: toPx(bounds.x), top: toScreenY(bounds.y + bounds.height), scale: ppm.value,
        stock: getVisibleWarehouseStock(warehouse), ...options,
    });
};

// 绘制单个非连接线控件（普通控件 / 站点 / AGV 路径）。
const drawSingleComponent = (ctx, component) => {
    // AGV 路径单独绘制
    if (component.type === "AGVpath") {
        drawAGVPath(ctx, component);
        return;
    }

    if (component.type === WAREHOUSE_TYPE) {
        drawWarehouse(ctx, component, {selected: isComponentSelected(component.id)});
        drawComponentLabel(ctx, component);
        return;
    }
    if (component.type === RECTANGULAR_WALL_TYPE) {
        drawWall(ctx, component, {selected: isComponentSelected(component.id)});
        drawComponentLabel(ctx, component);
        return;
    }
    if (component.shape && !(component.type === 'node' && getStationType(component).value === 'junction') &&
        component.type !== TRIANGULAR_OBSTACLE_TYPE) {
        drawCustomShape(ctx, component);
        if (component.type === 'node') drawParkedAgv(ctx, component);
        drawComponentLabel(ctx, component);
        return;
    }
    // 站点按实际尺寸绘制，并以类型颜色区分。
    if (component.type === "node") {
        drawNodeComponent(ctx, component);
        return;
    }

    // 控件矩形（世界坐标 → 像素）
    const bounds = getComponentFootprint(component);
    const px = toPx(bounds.x);
    const py = toScreenY(bounds.y + bounds.height);
    const pw = toPx(bounds.width);
    const ph = toPx(bounds.height);

    if (OBSTACLE_COMPONENT_TYPES.has(component.type)) {
        drawObstacle(ctx, {x: px, y: py, width: pw, height: ph}, {
            fillColor: component.shadowColor,
            selected: isComponentSelected(component.id),
            points: component.type === TRIANGULAR_OBSTACLE_TYPE ? triangleScreenPoints(component) : undefined,
            circular: component.type === CIRCULAR_OBSTACLE_TYPE,
        });
        drawComponentLabel(ctx, component);
        return;
    }

    if (RESIZABLE_COMPONENT_TYPES.has(component.type)) {
        ctx.fillStyle = component.shadowColor || getDefaultShadowColor(component.type);
        ctx.strokeStyle = isComponentSelected(component.id) ? "#2566fd" : "rgba(100, 116, 139, 0.45)";
        ctx.lineWidth = isComponentSelected(component.id) ? 2 : 1;
        if (RESIZABLE_COMPONENT_TYPES.has(component.type) && getComponentRotationDegrees(component) !== 0) {
            const modelBounds = getComponentBounds(component);
            const shapeWidth = toPx(modelBounds.width), shapeHeight = toPx(modelBounds.height);
            ctx.save();
            ctx.translate(px + pw / 2, py + ph / 2);
            ctx.rotate(getComponentRotationDegrees(component) * Math.PI / 180);
            ctx.fillRect(-shapeWidth / 2, -shapeHeight / 2, shapeWidth, shapeHeight);
            ctx.strokeRect(-shapeWidth / 2, -shapeHeight / 2, shapeWidth, shapeHeight);
            ctx.restore();
        } else {
            ctx.fillRect(px, py, pw, ph);
            ctx.strokeRect(px, py, pw, ph);
        }
    }

    // 选中的控件先绘制高亮底框（外扩 1px 的视觉高亮，不随缩放变化）
    if (isComponentSelected(component.id)) {
        ctx.strokeStyle = "#2566fd";
        ctx.lineWidth = 2;
        ctx.strokeRect(px - 1, py - 1, pw + 2, ph + 2);
        ctx.fillStyle = "rgba(37, 102, 253, 0.08)";
        ctx.fillRect(px, py, pw, ph);
    }

    // 从缓存中获取图片
    const img = imageCache.get(component.icon);
    if (img && img.complete) {
        // 图标居中绘制，大小取固定值与控件像素尺寸的较小者，避免小控件上图标溢出
        const iconSize = Math.min(ICON_SIZE_PX, pw, ph);
        if (iconSize > 0) {
            const angle = getComponentRotationDegrees(component);
            if (angle) {
                ctx.save();
                ctx.translate(px + pw / 2, py + ph / 2);
                ctx.rotate(angle * Math.PI / 180);
                ctx.drawImage(img, -iconSize / 2, -iconSize / 2, iconSize, iconSize);
                ctx.restore();
            } else {
                ctx.drawImage(img, px + (pw - iconSize) / 2, py + (ph - iconSize) / 2, iconSize, iconSize);
            }
        }
    } else if (!imageCache.has(component.icon)) {
        // 图片未缓存，预加载
        preloadImage(component.icon).then(() => {
            // 图片加载完成后重绘
            drawGrid();
        });
    }

    // 在图片下方绘制控件名称（如：输入1）
    drawComponentLabel(ctx, component);
};

function drawCustomShape(ctx, item) {
    const selected = isComponentSelected(item.id);
    const station = item.type === 'node' ? getStationType(item) : null;
    const center = getComponentCenter(item);
    const circle = item.shape.kind === 'circle';
    const vertices = circle ? [] : getShapeOutline(item);
    ctx.save();
    ctx.beginPath();
    if (circle) ctx.arc(toPx(center.x), toScreenY(center.y), toPx(item.width / 2), 0, Math.PI * 2);
    else {
        vertices.forEach(({x, y}, i) => {
            if (!i) ctx.moveTo(toPx(x), toScreenY(y));
            else ctx.lineTo(toPx(x), toScreenY(y));
        });
        ctx.closePath();
    }
    ctx.fillStyle = item.shadowColor || station?.fill || getDefaultShadowColor(item.type);
    ctx.fill();
    ctx.strokeStyle = selected ? '#2566fd' : (station?.color || '#8392a7');
    ctx.lineWidth = selected ? 2 : 1;
    ctx.stroke();
    if (!station && !OBSTACLE_COMPONENT_TYPES.has(item.type) && item.icon) {
        const img = imageCache.get(item.icon);
        if (img?.complete) {
            const anchor = shapeIconPosition(item.shape, item.width, item.height);
            const size = Math.min(ICON_SIZE_PX, toPx(anchor.distance * 1.4));
            ctx.clip();
            ctx.translate(toPx(center.x), toScreenY(center.y));
            ctx.rotate(getComponentRotationDegrees(item) * Math.PI / 180);
            ctx.drawImage(img, toPx(anchor.x) - size / 2, -toPx(anchor.y) - size / 2, size, size);
        } else if (!img) preloadImage(item.icon).then(() => drawGrid());
    }
    ctx.restore();
}

function drawPortMarker(ctx, x, y, ports, square, fill = true) {
    // 圆半径与方框半边长始终一致，共用中心时四边相切。
    const radius = PORT_MARKER_RADIUS;
    const outline = () => {
        ctx.beginPath();
        if (square) ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
        else ctx.arc(x, y, radius, 0, 2 * Math.PI);
    };
    outline();
    if (fill) ctx.fill();
    // 同组端口按上料、下料排列，分别绘制左、右半边。
    ports.forEach((port, i) => {
        if (ports.length === 2) {
            const half = radius + 2;
            ctx.save();
            ctx.beginPath();
            ctx.rect(i ? x : x - half, y - half, half, half * 2);
            ctx.clip();
            outline();
        }
        ctx.strokeStyle = port.color;
        ctx.stroke();
        if (ports.length === 2) ctx.restore();
    });
}

// 先画控件，再画连接线，保证连接线显示在矩形区域之上
const drawPlacedComponents = (ctx) => {
    // 标签包围盒每帧重算，避免控件删除/移动后留下过期的命中区域
    labelRects.clear();

    // 通道铺在设备与站点下方，避免遮住站点区域。
    props.placedComponents.filter((component) => component.type === "AGVpath")
        .forEach((component) => drawAGVPath(ctx, component));

    props.placedComponents.forEach((component) => {
        // 连接线在所有控件绘制完成后统一绘制
        if (component.type === "connectionLine" || component.type === "AGVpath") {
            return;
        }
        drawSingleComponent(ctx, component);
    });

    // 连接线置于控件矩形和图标之上，避免被设备类矩形遮挡
    props.placedComponents
        .filter((component) => component.type === "connectionLine")
        .forEach((line) => drawConnectionLine(ctx, line));

    if (connectionLineMode.value && firstPort.value) drawTempConnectionLine(ctx);
    if (agvPathMode.value && agvStartEndpoint.value && agvPathPoints.value.length > 0) drawTempAGVPath(ctx);

    // 传送带用圆圈，AGV 用方框。两类点位都以固定屏幕尺寸绘制。
    ctx.save();
    ctx.lineWidth = 2;
    ctx.fillStyle = "#ffffff";
    for (const {component, point, conveyor, agv} of portMarkers.value) {
        if (component.type === WAREHOUSE_TYPE) continue;
        const x = toPx(point.x), y = toScreenY(point.y);
        ctx.lineWidth = conveyor.length && agv.length ? 1 : 2;
        if (agv.length) drawPortMarker(ctx, x, y, agv, true);
        if (conveyor.length) drawPortMarker(ctx, x, y, conveyor, false, !agv.length);
    }
    ctx.restore();
};

// 站点中心坐标保持不变，矩形宽高随视图比例缩放。
const agvConfiguration = computed(() => findAgvConfiguration(props.placedComponents));
const duplicatePlacementMessage = computed(() => {
    const type = props.activeControl?.type;
    const message = singleInstanceMessages.get(type);
    return message && props.placedComponents.some(item => item.type === type) ? message : null;
});
const agvParkingRows = computed(() => {
    const assignments = new Map();
    for (const row of agvConfiguration.value?.agvRows ?? []) {
        for (const id of normalizeAgvRow(row).stationIds) assignments.set(id, row);
    }
    return assignments;
});

function drawParkedAgv(ctx, station) {
    const row = agvParkingRows.value.get(station.id);
    if (!row || !canParkAgv(station, row)) return;
    const length = toPx(agvSizeInMeters(row.length));
    const width = toPx(agvSizeInMeters(row.width));
    if (Math.min(length, width) < 1) return;

    ctx.save();
    ctx.translate(toPx(station.x), toScreenY(station.y));
    ctx.rotate(getComponentRotationDegrees(station) * Math.PI / 180);

    const wheelLength = length * 0.16;
    const wheelWidth = width * 0.1;
    const plateWidth = width * 0.8;
    ctx.fillStyle = '#374151';
    for (const axle of [-0.32, 0.32]) {
        const wheelX = length * axle - wheelLength / 2;
        ctx.fillRect(wheelX, -width / 2, wheelLength, wheelWidth);
        ctx.fillRect(wheelX, plateWidth / 2, wheelLength, wheelWidth);
    }
    const rim = Math.min(length, width) * 0.065;
    const frontRim = rim * 1.5;
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-length / 2, -plateWidth / 2, length, plateWidth);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-length / 2 + rim, -plateWidth / 2 + rim, length - rim - frontRim, plateWidth - 2 * rim);
    ctx.fillStyle = '#991b1b';
    const markLength = frontRim * 0.5;
    const markWidth = plateWidth * 0.12;
    const markX = length / 2 - (frontRim + markLength) / 2;
    for (const side of [-0.25, 0.25]) {
        ctx.fillRect(markX, plateWidth * side - markWidth / 2, markLength, markWidth);
    }
    ctx.restore();
}

const drawNodeComponent = (ctx, component) => {
    const style = getStationType(component);
    if (style.value === 'junction') {
        ctx.beginPath();
        ctx.arc(toPx(component.x), toScreenY(component.y), 4, 0, Math.PI * 2);
        ctx.fillStyle = component.shadowColor || style.color;
        ctx.fill();
        if (isComponentSelected(component.id)) {
            ctx.beginPath();
            ctx.arc(toPx(component.x), toScreenY(component.y), 7, 0, Math.PI * 2);
            ctx.strokeStyle = '#2566fd';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        drawComponentLabel(ctx, component);
        return;
    }
    const bounds = getComponentBounds(component);
    ctx.save();
    ctx.translate(toPx(component.x), toScreenY(component.y));
    ctx.rotate(getComponentRotationDegrees(component) * Math.PI / 180);
    const x = -toPx(bounds.width) / 2;
    const y = -toPx(bounds.height) / 2;
    const width = toPx(bounds.width);
    const height = toPx(bounds.height);
    ctx.fillStyle = component.shadowColor || style.fill;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, width, height);

    if (isComponentSelected(component.id)) {
        ctx.strokeStyle = "#2566fd";
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 2, y - 2, width + 4, height + 4);
    }
    ctx.restore();
    if (style.value === 'parking') drawParkedAgv(ctx, component);
    drawComponentLabel(ctx, component);
};

// 在控件图片下方绘制名称标签，并记录其包围盒供双击改名使用
const drawComponentLabel = (ctx, component) => {
    if (props.showNames === false) return;
    const label = getComponentLabel(component);

    ctx.font = LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#333333";

    const bounds = getComponentFootprint(component);
    const centerX = toPx(bounds.x + bounds.width / 2);
    const labelY = toScreenY(bounds.y) + LABEL_GAP;

    // 用当前字体量出文本宽度，得到与绘制结果一致的包围盒。
    // labelRects 存世界坐标（米），供米域命中判定与输入框定位共用
    const textWidth = ctx.measureText(label).width;
    labelRects.set(component.id, {
        x: toMeters(centerX - textWidth / 2),
        y: -toMeters(labelY + LABEL_FONT_SIZE),
        width: toMeters(textWidth),
        height: toMeters(LABEL_FONT_SIZE),
    });

    // 正在改名的标签由 HTML 输入框接管显示，画布上不再画一遍，避免文字重影
    if (editingId.value === component.id) return;

    ctx.fillText(label, centerX, labelY);
};

const CONVEYOR_COLOR = "#15803d";
const CONVEYOR_SELECTED_COLOR = "#166534";
const CONVEYOR_RUNG_SPACING = 16;
const CONVEYOR_ARROW_SPACING = CONVEYOR_RUNG_SPACING * 6;
const CONVEYOR_OUTLINE = 1;

const connectionScreenPoint = (point) => ({x: toPx(point.x), y: toScreenY(point.y)});

// 按固定屏幕间距布置标记，跳过整段位于视口外的采样区间。
function forEachConveyorMark(segments, spacing, offset, padding, visit) {
    let travelled = 0;
    for (const segment of segments) {
        const length = toPx(segment.length);
        const first = Math.max(0, Math.ceil((travelled - offset) / spacing));
        const last = Math.ceil((travelled + length - offset) / spacing) - 1;
        function pointAt(index) {
            return pointOnPathSegment(segment, (offset + index * spacing - travelled) / length);
        }
        function visitRange(begin, end) {
            if (begin > end) return;
            const middle = begin + Math.floor((end - begin) / 2);
            const point = connectionScreenPoint(pointAt(middle));
            const reach = (end - middle) * spacing + padding;
            const x = point.x + viewOffsetX.value, y = point.y + viewOffsetY.value;
            if (x < -reach || x > canvasWidth.value + reach || y < -reach || y > canvasHeight.value + reach) return;
            if (end - begin < 8) {
                for (let index = begin; index <= end; index++) visit(pointAt(index));
                return;
            }
            visitRange(begin, middle);
            visitRange(middle + 1, end);
        }
        if (Number.isSafeInteger(last)) visitRange(first, last);
        travelled += length;
    }
}

function drawConveyorSurface(ctx, route, width, selected, shadowColor) {
    const segments = route.segments.filter(segment => segment.length > 0);
    if (!segments.length || !Number.isFinite(width)) return;
    const color = selected ? CONVEYOR_SELECTED_COLOR : CONVEYOR_COLOR;
    const halfWidth = width / 2;
    const outline = selected ? 1.5 : CONVEYOR_OUTLINE;
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    tracePathGeometry(ctx, segments, ppm.value);
    ctx.strokeStyle = color;
    ctx.lineWidth = width + outline * 2;
    ctx.stroke();
    ctx.strokeStyle = selected ? "#bbf7d0" : (shadowColor || "#f0fdf4");
    ctx.lineWidth = width;
    ctx.stroke();

    const crossbar = ({x, y, ux, uy}) => {
        const point = connectionScreenPoint({x, y});
        ctx.moveTo(point.x + uy * halfWidth, point.y + ux * halfWidth);
        ctx.lineTo(point.x - uy * halfWidth, point.y - ux * halfWidth);
    };
    ctx.strokeStyle = color;
    ctx.lineWidth = outline;
    ctx.beginPath();
    crossbar(pointOnPathSegment(segments[0], 0));
    forEachConveyorMark(segments, CONVEYOR_RUNG_SPACING, CONVEYOR_RUNG_SPACING, halfWidth + outline, crossbar);
    crossbar(pointOnPathSegment(segments.at(-1), 1));
    ctx.stroke();

    const length = toPx(route.length);
    const arrowLength = Math.min(10, width, length * 0.8);
    if (arrowLength < 3) return;
    const firstArrow = length < CONVEYOR_ARROW_SPACING ? length / 2 : CONVEYOR_ARROW_SPACING / 2 + CONVEYOR_RUNG_SPACING / 2;
    ctx.fillStyle = color;
    forEachConveyorMark(segments, CONVEYOR_ARROW_SPACING, firstArrow, arrowLength, ({x, y, ux, uy}) => {
        const point = connectionScreenPoint({x, y});
        const half = arrowLength / 2;
        const side = Math.min(3.5, width * 0.3);
        ctx.beginPath();
        ctx.moveTo(point.x + ux * half, point.y - uy * half);
        ctx.lineTo(point.x - ux * half + uy * side, point.y + uy * half + ux * side);
        ctx.lineTo(point.x - ux * half - uy * side, point.y + uy * half - ux * side);
        ctx.closePath();
        ctx.fill();
    });
}

const drawConnectionLine = (ctx, line) => {
    const route = getConnectionGeometry(line, props.placedComponents);
    if (!route) return;
    const selected = isComponentSelected(line.id);
    ctx.save();
    if (!route.enabled) ctx.globalAlpha = 0.35;
    drawConveyorSurface(ctx, route, Math.max(1, toPx(getConveyorWidth(line))), selected, line.shadowColor);
    if (selected) {
        const half = CONNECTION_HANDLE_SIZE / 2;
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        for (const point of route.nodes.slice(1, -1)) {
            const {x, y} = connectionScreenPoint(point);
            ctx.fillRect(x - half, y - half, CONNECTION_HANDLE_SIZE, CONNECTION_HANDLE_SIZE);
            ctx.strokeRect(x - half, y - half, CONNECTION_HANDLE_SIZE, CONNECTION_HANDLE_SIZE);
        }
    }
    ctx.restore();
    drawRouteLabel(ctx, line, route.segments, route.length, toPx(getConveyorWidth(line)) / 2);
};

// 已落点用实线，下一段用虚线跟随鼠标。
const drawTempConnectionLine = (ctx) => {
    const {component, key} = firstPort.value;
    const start = connectionScreenPoint(getComponentPortPosition(component, key));
    const bounds = getComponentFootprint(component);
    ctx.save();
    ctx.strokeStyle = CONVEYOR_COLOR;
    ctx.lineWidth = 2;
    ctx.strokeRect(toPx(bounds.x) - 1, toScreenY(bounds.y + bounds.height) - 1,
        toPx(bounds.width) + 2, toPx(bounds.height) + 2);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    let tail = start;
    for (const point of connectionWaypoints.value) {
        tail = connectionScreenPoint(point);
        ctx.lineTo(tail.x, tail.y);
    }
    ctx.stroke();
    if (tempLineEnd.value) {
        const tip = connectionScreenPoint(tempLineEnd.value);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
    }
    ctx.restore();
};

// AGV 路径颜色
const AGV_PATH_COLOR_SELECTED = "#047857";
const CORNER_RADIUS = 5;
const CORNER_GRAB_MARGIN = 3;

const drawAGVPath = (ctx, pathComponent, preview = false) => {
    const segments = buildPathGeometry(pathComponent);
    if (!segments.length) return;
    const selected = !preview && isComponentSelected(pathComponent.id);
    ctx.save();
    if (preview) ctx.globalAlpha = 0.6;
    else if ((pathComponent.fromPort && !areComponentPortsEnabled(
        props.placedComponents.find(item => item.id === pathComponent.fromId), pathComponent.fromPort)) ||
        (pathComponent.toPort && !areComponentPortsEnabled(
            props.placedComponents.find(item => item.id === pathComponent.toId), pathComponent.toPort))) {
        ctx.globalAlpha = 0.35;
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    ctx.setLineDash([]);
    tracePathGeometry(ctx, segments, ppm.value);
    ctx.strokeStyle = selected ? AGV_PATH_COLOR_SELECTED : AGV_PATH_COLOR;
    ctx.lineWidth = AGV_PATH_STROKE_WIDTH + Number(selected);
    ctx.stroke();
    ctx.fillStyle = "#047857";
    const direction = getAgvPathDirection(pathComponent);
    const directions = direction === 'bidirectional' ? [-1, 1] : [direction === 'reverse' ? -1 : 1];
    for (const segment of segments) {
        const lengthPx = toPx(segment.length);
        const arrowLength = Math.min(12, lengthPx * 0.45);
        if (arrowLength < 2) continue;
        const count = Math.min(150, Math.max(1, Math.floor(lengthPx / 100)));
        const pairOffset = direction === 'bidirectional' ? arrowLength * 0.6 / lengthPx : 0;
        const half = arrowLength / 2, side = arrowLength * 0.4;
        for (let i = 0; i < count; i++) {
            for (const sign of directions) {
                const point = pointOnPathSegment(segment, (i + 0.5) / count + sign * pairOffset);
                const x = toPx(point.x), y = toScreenY(point.y);
                if (x + viewOffsetX.value < -20 || x + viewOffsetX.value > canvasWidth.value + 20 ||
                    y + viewOffsetY.value < -20 || y + viewOffsetY.value > canvasHeight.value + 20) continue;
                const ux = sign * point.ux, uy = -sign * point.uy;
                ctx.beginPath();
                ctx.moveTo(x + ux * half, y + uy * half);
                ctx.lineTo(x - ux * half - uy * side, y - uy * half + ux * side);
                ctx.lineTo(x - ux * half + uy * side, y - uy * half - ux * side);
                ctx.closePath();
                ctx.fill();
            }
        }
    }
    if (selected) {
        for (const point of pathComponent.nodes.slice(1, -1)) {
            ctx.beginPath();
            ctx.arc(toPx(point.x), toScreenY(point.y), CORNER_RADIUS, 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.strokeStyle = AGV_PATH_COLOR_SELECTED;
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }
    ctx.restore();
    if (!preview) drawRouteLabel(ctx, pathComponent, segments);
};

const drawRouteLabel = (ctx, pathComponent, segments, length, halfWidth = 0) => {
    if (props.showNames === false) return;
    let remaining = (length ?? segments.reduce((sum, segment) => sum + segment.length, 0)) / 2;
    let midNode;
    for (const segment of segments) {
        if (segment.length > 0 && remaining <= segment.length) {
            midNode = pointOnPathSegment(segment, remaining / segment.length);
            break;
        }
        remaining -= segment.length;
    }
    if (!midNode) return;
    const label = getComponentLabel(pathComponent);

    ctx.font = LABEL_FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#333333";

    // 标签显示在路径中点右上方
    const labelX = toPx(midNode.x) + 8 + halfWidth;
    const labelY = toScreenY(midNode.y) - 8 - halfWidth;

    // 记录包围盒（世界坐标，米）供双击改名使用
    const textWidth = ctx.measureText(label).width;
    labelRects.set(pathComponent.id, {
        x: toMeters(labelX),
        y: -toMeters(labelY + LABEL_FONT_SIZE / 2),
        width: toMeters(textWidth),
        height: toMeters(LABEL_FONT_SIZE),
    });

    // 正在改名的标签由 HTML 输入框接管显示
    if (editingId.value === pathComponent.id) return;

    ctx.fillText(label, labelX, labelY);
};

// 绘制过程中预览相同宽度的通道区域和方向。
const drawTempAGVPath = (ctx) => {
    if (!agvStartEndpoint.value || !agvPathPoints.value.length) return;
    const nodes = [...agvPathPoints.value];
    if (tempAGVPoint.value) nodes.push(tempAGVPoint.value);
    drawAGVPath(ctx, {nodes}, true);
    ctx.save();
    ctx.strokeStyle = AGV_PATH_COLOR;
    ctx.lineWidth = 2;
    const bounds = getComponentFootprint(agvStartEndpoint.value.component);
    ctx.strokeRect(toPx(bounds.x) - 1, toScreenY(bounds.y + bounds.height) - 1,
        toPx(bounds.width) + 2, toPx(bounds.height) + 2);
    ctx.restore();
};

const drawCursor = (ctx) => {
    const cx = toPx(cursorX.value);
    const cy = toScreenY(cursorY.value);
    const type = props.activeControl?.type;
    const size = DEFAULT_COMPONENT_SIZES[type] ?? DEFAULT_STATION_SIZE;
    const width = toPx(size.width);
    const height = toPx(size.height);
    const bounds = {x: cx - width / 2, y: cy - height / 2, width, height};
    const placement = {x: cursorX.value - size.width / 2, y: cursorY.value - size.height / 2, ...size};
    if (type === WAREHOUSE_TYPE) {
        drawWarehouse(ctx, placement, {preview: true});
    } else if (type === RECTANGULAR_WALL_TYPE) {
        drawWall(ctx, placement, {preview: true});
    } else if (OBSTACLE_COMPONENT_TYPES.has(type)) {
        const points = type === TRIANGULAR_OBSTACLE_TYPE ? triangleScreenPoints(placement) : undefined;
        drawObstacle(ctx, bounds, {preview: true, points, circular: type === CIRCULAR_OBSTACLE_TYPE});
    } else {
        ctx.save();
        const station = type === "node" ? getStationType(props.activeControl) : null;
        if (station?.value === 'junction') {
            ctx.beginPath();
            ctx.arc(cx, cy, 4, 0, Math.PI * 2);
            ctx.fillStyle = station.color;
            ctx.fill();
            ctx.restore();
            return;
        }
        ctx.fillStyle = station?.fill || "rgba(37, 99, 235, 0.06)";
        ctx.strokeStyle = station?.color || "#2563eb";
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(bounds.x, bounds.y, width, height);
        ctx.strokeRect(bounds.x, bounds.y, width, height);
        ctx.restore();
    }
    const half = SMALL_GRID_SIZE / 2;
    const left = cx - half;
    const top = cy - half;

    // 半透明黄色填充
    ctx.fillStyle = "rgba(251, 191, 36, 0.2)";
    ctx.fillRect(left, top, SMALL_GRID_SIZE, SMALL_GRID_SIZE);

    // 黄色边框
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, SMALL_GRID_SIZE, SMALL_GRID_SIZE);

    // 交点十字标记，强调锚点在线上而非格子中心
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx + half, cy);
    ctx.moveTo(cx, cy - half);
    ctx.lineTo(cx, cy + half);
    ctx.stroke();
};

// 视口像素与世界坐标转换，所有命中检测、放置和拖动共用。
const getCanvasMousePosition = (e) => {
    const rect = canvas.value.getBoundingClientRect();
    return {
        x: (e.clientX - rect.left - viewOffsetX.value) / ppm.value,
        y: (viewOffsetY.value - (e.clientY - rect.top)) / ppm.value,
    };
};

// 普通移动步长为 0.01m；对齐控件时使用其精确坐标。
const snapToStep = (value) =>
    Number((Math.round(value / SNAP_STEP) * SNAP_STEP).toFixed(10));

const snapCanvasPoint = point => ({x: snapToStep(point.x), y: snapToStep(point.y)});

// 对齐按屏幕距离判断，避免缩放后吸附范围过大或难以触发。
const alignToComponents = (raw, fallback, excludedIds, event, lockedAxis = null, moving = []) => {
    alignmentGuides.value = [];
    if (props.autoAlignment === false || event.altKey) return fallback;
    const margin = ALIGNMENT_THRESHOLD_PX / ppm.value;
    const viewportWidth = canvasWidth.value / ppm.value;
    const viewportHeight = canvasHeight.value / ppm.value;
    const targets = props.placedComponents
        .filter((item) => isMovableComponent(item) && !excludedIds.has(item.id))
        .map((item) => ({id: item.id, ...getComponentFootprint(item), ports: alignmentPorts.value.get(item.id)}))
        .filter((item) =>
            Number.isFinite(item.x) && Number.isFinite(item.y) &&
            item.x + (item.width ?? 0) >= viewOrigin.value.x - margin &&
            item.x <= viewOrigin.value.x + canvasWidth.value / ppm.value + margin &&
            item.y + (item.height ?? 0) >= viewOrigin.value.y - canvasHeight.value / ppm.value - margin &&
            item.y <= viewOrigin.value.y + margin
        );
    // 中点同时确定两个坐标，优先于分别吸附到两条辅助线。
    if (raw.stationCenter) {
        const center = raw.stationCenter;
        const match = findPortMidpoint(center, targets, margin, lockedAxis);
        if (match) {
            alignmentGuides.value = [{axis: 'edge', kind: 'midpoint', ...match}];
            return {
                x: lockedAxis === 'x' ? fallback.x : match.midpoint.x + (raw.x - center.x),
                y: lockedAxis === 'y' ? fallback.y : match.midpoint.y + (raw.y - center.y),
            };
        }
    }
    if (moving.length) {
        const obstacles = props.placedComponents.filter(item => !excludedIds.has(item.id))
            .map(getCollisionFootprint).filter(Boolean);
        const edgeSnap = alignPolygonEdges(moving, obstacles, margin, lockedAxis, shift =>
            moving.every(shape => !obstacles.some(obstacle => footprintsOverlap(
                {...shape, x: shape.x + shift.x, y: shape.y + shift.y}, obstacle))));
        if (edgeSnap) {
            alignmentGuides.value = edgeSnap.guides;
            return {...raw, x: (lockedAxis === 'x' ? fallback.x : raw.x) + edgeSnap.x,
                y: (lockedAxis === 'y' ? fallback.y : raw.y) + edgeSnap.y};
        }
    }
    // 路径节点原本仅按网格放置，新增料点吸附，不引入其他矩形对齐。
    if (!moving.length && raw.width === 0 && raw.height === 0) {
        const result = alignBounds(raw, fallback, targets.filter(t => t.ports).map(t => ({...t, portsOnly: true})), margin);
        alignmentGuides.value = result.guides;
        return result;
    }
    targets.push(
        {
            id: "axis-x",
            axes: ["y"],
            anchorKinds: ["edge", "center", "port"],
            x: viewOrigin.value.x,
            y: 0,
            width: viewportWidth,
            height: 0
        },
        {
            id: "axis-y",
            axes: ["x"],
            anchorKinds: ["edge", "center", "port"],
            x: 0,
            y: viewOrigin.value.y - viewportHeight,
            width: 0,
            height: viewportHeight
        },
    );
    if (viewOrigin.value.x <= margin && viewOrigin.value.x + viewportWidth >= -margin &&
        viewOrigin.value.y - viewportHeight <= margin && viewOrigin.value.y >= -margin) {
        targets.push({id: "origin", anchorKinds: ["center"], x: 0, y: 0, width: 0, height: 0});
    }
    const result = alignBounds(raw, fallback, targets, margin, lockedAxis);
    alignmentGuides.value = result.guides;
    return result;
};

// 预览和落点使用同一套计算，吸附后的中心位置就是实际放置位置。
const getPlacementAnchor = (position, event) => {
    const type = props.activeControl?.type;
    if (duplicatePlacementMessage.value) {
        alignmentGuides.value = [];
        return null;
    }
    if (type === 'node' && getStationType(props.activeControl).value === 'junction') {
        return alignToComponents({...position, width: 0, height: 0, stationCenter: position}, snapCanvasPoint(position), new Set(), event);
    }
    const size = DEFAULT_COMPONENT_SIZES[type] ?? DEFAULT_STATION_SIZE;
    const raw = {x: position.x - size.width / 2, y: position.y - size.height / 2, ...size};
    if (type === 'node') raw.stationCenter = position;
    const fallback = {
        ...size, x: snapToStep(position.x) - size.width / 2, y: snapToStep(position.y) - size.height / 2,
    };
    const aligned = alignToComponents(raw, fallback, new Set(), event);
    const obstacles = props.placedComponents.map(getCollisionFootprint).filter(Boolean);
    const fit = ({x, y}) => {
        const bounds = {...size, x, y};
        const footprint = type === "node" ? bounds : getCollisionFootprint({...bounds, type});
        return obstacles.some(obstacle => footprintsOverlap(footprint, obstacle)) ? null : bounds;
    };
    // 吸附位置被占用时，仍允许在未吸附的空闲格点放置。
    const placement = fit(aligned) ?? (aligned.x !== fallback.x || aligned.y !== fallback.y ? fit(fallback) : null);
    if (!placement) {
        alignmentGuides.value = [];
        return null;
    }
    alignmentGuides.value = alignmentGuides.value.filter(guide => guide.axis === 'edge'
        ? placement.x === aligned.x && placement.y === aligned.y
        : placement[guide.axis] === aligned[guide.axis]);
    return {x: placement.x + size.width / 2, y: placement.y + size.height / 2};
};

const drawAlignmentGuides = (ctx) => {
    if (!alignmentGuides.value.length) return;
    ctx.save();
    ctx.strokeStyle = "#db2777";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    const margin = toMeters(8);
    ctx.beginPath();
    for (const guide of alignmentGuides.value) {
        if (guide.axis === 'edge') {
            ctx.moveTo(toPx(guide.fromPoint.x), toScreenY(guide.fromPoint.y));
            ctx.lineTo(toPx(guide.toPoint.x), toScreenY(guide.toPoint.y));
            if (guide.kind === 'midpoint') {
                const x = toPx(guide.midpoint.x), y = toScreenY(guide.midpoint.y);
                ctx.moveTo(x + 8, y);
                ctx.arc(x, y, 8, 0, Math.PI * 2);
            }
        } else if (guide.axis === "x") {
            ctx.moveTo(toPx(guide.value), toScreenY(guide.from - margin));
            ctx.lineTo(toPx(guide.value), toScreenY(guide.to + margin));
        } else {
            ctx.moveTo(toPx(guide.from - margin), toScreenY(guide.value));
            ctx.lineTo(toPx(guide.to + margin), toScreenY(guide.value));
        }
    }
    ctx.stroke();
    ctx.restore();
};

// 为指定类型计算下一个可用的序号（填补空缺）
// 取当前已放置的同类型控件占用序号中，最小的未被使用的正整数
const getNextIndexForType = (type, components = props.placedComponents) => {
    const usedIndexes = new Set(
        components
            .filter((component) => component.type === type)
            .map((component) => component.index),
    );

    let index = 1;
    while (usedIndexes.has(index)) {
        index += 1;
    }
    return index;
};

// 整组选区向右平移，按占地从左到右寻找能容纳整组的空位。点站也参与避让。
const getPasteOffset = (items, components) => {
    const bounds = items.filter(isMovableComponent).map(getComponentFootprint);
    const left = Math.min(...bounds.map(b => b.x));
    const right = Math.max(...bounds.map(b => b.x + b.width));
    const bottom = Math.min(...bounds.map(b => b.y));
    const top = Math.max(...bounds.map(b => b.y + b.height));
    const obstacles = components.filter(isMovableComponent).map(getComponentFootprint)
        .filter(b => b.y <= top && b.y + b.height >= bottom)
        .sort((a, b) => a.x - b.x);
    const gap = 1;
    let offset = right - left + gap;
    for (const obstacle of obstacles) {
        if (obstacle.x > right + offset) break;
        offset = Math.max(offset, obstacle.x + obstacle.width + gap - left);
    }
    return offset;
};

const prepareCopies = (items, components = props.placedComponents) => {
    const offset = getPasteOffset(items, components);
    const copies = new Map(items.map(item => [item.id, item]));
    const ids = createComponentIds(items.length, components);
    const occupied = [...components];
    items.forEach((item, i) => {
        item.id = ids[i];
        item.index = item.type === "node"
            ? getNextStationIndex(occupied, getStationType(item).value)
            : getNextIndexForType(item.type, occupied);
        occupied.push(item);
        if (isMovableComponent(item)) item.x += offset;
    });
    // 端点可能排在连线之后，等全部编号确定再重建引用。
    for (const line of items.filter(item => !isMovableComponent(item))) {
        const from = copies.get(line.fromId);
        const to = copies.get(line.toId);
        line.fromId = from.id;
        line.toId = to.id;
        line.fromName = formatAgvEndpointLabel(getComponentLabel(from), line.fromPort);
        line.toName = formatAgvEndpointLabel(getComponentLabel(to), line.toPort);
        for (const point of line.nodes ?? line.waypoints ?? []) point.x += offset;
    }
    return items;
};

// 命中测试：返回鼠标坐标下最上层的控件（后放置的优先），无则返回 null
// 连接线和 AGV 路径没有矩形包围盒，按"点到线段的距离"判定，因此单独处理；
// 图标控件优先于连接线和路径，避免线经过图标时抢走点击
const hitTestComponent = (x, y) => {
    for (let i = props.placedComponents.length - 1; i >= 0; i -= 1) {
        const component = props.placedComponents[i];
        if (component.type === "connectionLine" || component.type === "AGVpath") continue;
        if (component.type === 'node' && getStationType(component).value === 'junction') {
            if (Math.hypot(x - component.x, y - component.y) <= toMeters(8)) return component;
            continue;
        }

        const bounds = getComponentFootprint(component);
        if (
            x >= bounds.x &&
            x <= bounds.x + bounds.width &&
            y >= bounds.y &&
            y <= bounds.y + bounds.height
        ) {
            if (component.type === WAREHOUSE_TYPE && !getWarehouseLayout(component).racks.some(rack =>
                x >= bounds.x + rack.x && x <= bounds.x + rack.x + rack.width &&
                y >= bounds.y + rack.y && y <= bounds.y + rack.y + rack.height)) continue;
            if (component.type === RECTANGULAR_WALL_TYPE && !getWallGeometry(component).parts.some(part =>
                x >= part.x && x <= part.x + part.width && y >= part.y && y <= part.y + part.height)) continue;
            if (component.type === TRIANGULAR_OBSTACLE_TYPE && !insideOutline({x, y}, getTriangleVertices(component))) continue;
            if (component.shape && component.shape.kind !== 'circle' && !insideOutline({x, y}, getShapeOutline(component))) continue;
            if (component.type === CIRCULAR_OBSTACLE_TYPE || component.shape?.kind === 'circle') {
                const radius = bounds.width / 2;
                if (Math.hypot(x - bounds.x - radius, y - bounds.y - radius) > radius) continue;
            }
            return component;
        }
    }

    for (let i = props.placedComponents.length - 1; i >= 0; i -= 1) {
        const line = props.placedComponents[i];
        if (line.type !== "connectionLine") continue;
        if (hitTestConnectionLine(line, x, y)) {
            return line;
        }
    }

    for (let i = props.placedComponents.length - 1; i >= 0; i -= 1) {
        const path = props.placedComponents[i];
        if (path.type !== "AGVpath") continue;
        if (hitTestAGVPath(path, x, y)) {
            return path;
        }
    }

    return null;
};

// 命中测试：检测鼠标是否点击了 AGV 路径的拐点
// 返回 { pathId, cornerIndex } 或 null
const hitTestAGVCorner = (x, y) => {
    // 只有选中的路径才显示拐点，因此只检测选中的路径
    const selectedPath = props.placedComponents.find(
        (c) => c.id === props.selectedId && c.type === "AGVpath"
    );

    if (!selectedPath || !selectedPath.nodes) return null;

    // 只检测中间拐点。抓取余量是像素，换算成米。
    const grabMeters = toMeters(CORNER_RADIUS + CORNER_GRAB_MARGIN);
    for (let i = 1; i < selectedPath.nodes.length - 1; i++) {
        const node = selectedPath.nodes[i];
        const dist = Math.hypot(x - node.x, y - node.y);
        if (dist <= grabMeters) {
            return {pathId: selectedPath.id, cornerIndex: i};
        }
    }

    return null;
};

const hitTestConnectionCorner = (line, x, y, includeHandles) => {
    const route = getConnectionGeometry(line, props.placedComponents);
    if (!route) return null;
    const tolerance = toMeters(CONNECTION_HANDLE_SIZE / 2 + LINE_GRAB_MARGIN);
    // 靠近端口时保留组件的选择，避免把端口误当成重合的拐点。
    if ([route.start, route.end].some(point => Math.hypot(x - point.x, y - point.y) <= tolerance)) return null;
    if (includeHandles) {
        const index = route.nodes.slice(1, -1).findIndex(point => Math.abs(x - point.x) <= tolerance && Math.abs(y - point.y) <= tolerance);
        if (index >= 0) return {pathId: line.id, cornerIndex: index};
    }
    const arc = route.segments.find(segment => segment.type === 'arc' && distanceToPathSegment(segment, x, y) <= tolerance);
    return arc ? {pathId: line.id, cornerIndex: arc.cornerIndex} : null;
};

const getDraggablePathCorner = (path, index) => (path?.type === 'connectionLine' ? path.waypoints : path?.nodes)?.[index];

// 命中测试：返回名称标签落在鼠标坐标下的控件（后放置的优先），无则返回 null。
// 包围盒来自绘制时记录的 labelRects（米），外扩 LABEL_HIT_PADDING 便于点中
const hitTestLabel = (x, y) => {
    if (props.showNames === false) return null;
    const pad = toMeters(LABEL_HIT_PADDING);

    for (let i = props.placedComponents.length - 1; i >= 0; i -= 1) {
        const component = props.placedComponents[i];
        const rect = labelRects.get(component.id);
        if (!rect) continue;

        if (
            x >= rect.x - pad &&
            x <= rect.x + rect.width + pad &&
            y >= rect.y - pad &&
            y <= rect.y + rect.height + pad
        ) {
            return component;
        }
    }

    return null;
};

// 细线难以精确点中，在实际绘制宽度外再放宽这些像素作为抓取余量
const LINE_GRAB_MARGIN = 3;

const hitTestConnectionLine = (line, x, y) => {
    const route = getConnectionGeometry(line, props.placedComponents);
    const tolerance = getConveyorWidth(line) / 2 + toMeters(CONVEYOR_OUTLINE + LINE_GRAB_MARGIN);
    return !!route?.segments.some(segment => segment.length > 0 && distanceToPathSegment(segment, x, y) <= tolerance);
};

// 按真实直线和圆弧区域命中，同时保留少量屏幕抓取余量。
const hitTestAGVPath = (path, x, y) =>
    isPointInPathArea(path, x, y, toMeters(LINE_GRAB_MARGIN));

const labelEditorStyle = computed(() => {
    const rect = editingId.value ? labelRects.get(editingId.value) : null;
    if (!rect) return {display: "none"};

    // 文字很短时输入框会窄到没法点，给一个下限；同时留出光标和左右内边距的余量
    const width = Math.max(toPx(rect.width) + 16, 64);
    const centerX = toPx(rect.x + rect.width / 2);

    return {
        left: `${viewOffsetX.value + centerX - width / 2}px`,
        top: `${viewOffsetY.value + toScreenY(rect.y + rect.height)}px`,
        width: `${width}px`,
    };
});

// 进入改名状态：把当前标签文本放进输入框并全选，直接输入即可覆盖
const startLabelEdit = (component) => {
    editingId.value = component.id;
    editingText.value = getComponentLabel(component);

    // 改名时同步选中该控件，属性面板与模型树保持一致
    emit("select-component", component.id);

    nextTick(() => {
        labelInput.value?.focus();
        labelInput.value?.select();
    });

    // 画布上那一行文字要让位给输入框
    drawGrid();
};

// 退出改名状态（不写回数据）
const closeLabelEdit = () => {
    editingId.value = null;
    editingText.value = "";
    drawGrid();
};

const cancelLabelEdit = () => {
    if (!editingId.value) return;
    closeLabelEdit();
};

// 提交改名。空名称、与原名相同、与其他控件重名都按"不修改"处理
const commitLabelEdit = () => {
    // blur 会在 closeLabelEdit 移除输入框时再触发一次，这里直接短路
    if (!editingId.value) return;

    const id = editingId.value;
    const target = props.placedComponents.find((item) => item.id === id);
    if (!target) {
        closeLabelEdit();
        return;
    }

    const oldLabel = getComponentLabel(target);
    const newLabel = editingText.value.trim().slice(0, LABEL_MAX_LENGTH);

    // 空名称视为放弃修改，保留原名（否则画布上会出现没有标签的控件）
    if (newLabel === "" || newLabel === oldLabel) {
        closeLabelEdit();
        return;
    }

    // 重名会让模型树和日志无法区分对象，拒绝并提示
    const duplicated = props.placedComponents.some(
        (item) => item.id !== id && getComponentLabel(item) === newLabel,
    );
    if (duplicated) {
        emit("add-log", `重命名失败：名称 ${newLabel} 已被占用`);
        closeLabelEdit();
        return;
    }

    emit("rename-component", {id, displayName: newLabel});
    emit("add-log", `重命名对象，${oldLabel} → ${newLabel}`);
    closeLabelEdit();
};

// 创建 AGV 路径对象并通知父组件
const createAGVPath = (end, event) => {
    const start = agvStartEndpoint.value;
    // 计算序号
    const index = getNextIndexForType("AGVpath");

    // 生成唯一 id
    const id = createComponentId();

    // 创建 AGV 路径对象
    const agvPath = {
        id,
        type: "AGVpath",
        name: "AGV路径",
        icon: props.activeControl.icon,
        tabId: props.activeControl.tabId,
        index,
        fromId: start.component.id,
        toId: end.component.id,
        ...(start.portKey && {fromPort: start.portKey}),
        ...(end.portKey && {toPort: end.portKey}),
        fromName: formatAgvEndpointLabel(getComponentLabel(start.component), start.portKey),
        toName: formatAgvEndpointLabel(getComponentLabel(end.component), end.portKey),
        travelDirection: 'forward',
        nodes: [...agvPathPoints.value, end.point],
        // 每两个点之间是一条线段
        segments: agvPathPoints.value.map(() => ({type: "line", radius: 0})),
    };

    if (hasWallRouteCollision(props.placedComponents, [agvPath])) {
        emit("add-log", "AGV 路径不能穿过实体墙，请从出口通过。");
        return;
    }
    // 通知父组件新增控件
    emit("component-placed", agvPath);

    // 输出日志
    const pointCount = agvPath.nodes.length;
    emit(
        "add-log",
        `新建对象，类型：AGVpath，编号：AGV路径${index}，连接：${agvPath.fromName} → ${agvPath.toName}，点数：${pointCount}`
    );

    // 重置状态
    clearAGVPathDraft();

    finishPlacement(event);

    drawGrid();
};

let clickStart = null;
let previousCanvasClick = null;

const getClickTarget = (e) => {
    if (props.activeControl && props.activeControl.type !== "select") return null;
    const pos = getCanvasMousePosition(e);
    const label = hitTestLabel(pos.x, pos.y);
    if (label) return `label:${label.id}`;
    const component = hitTestComponent(pos.x, pos.y);
    return component ? `component:${component.id}` : null;
};

const handleCanvasClick = (e) => {
    const start = clickStart;
    clickStart = null;
    const target = getClickTarget(e);
    // 只统计按下时就已存在的控件，放置、空白点击和拖动都不参与双击。
    if (e.button !== 0 || !start?.target || start.target !== target ||
        Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) {
        previousCanvasClick = null;
        return;
    }
    // detail 沿用系统的连续点击时间判断，但两次点击必须命中同一控件。
    if (e.detail > 1 && previousCanvasClick === target) {
        previousCanvasClick = null;
        handleDoubleClick(e);
    } else {
        previousCanvasClick = target;
    }
};

// 名称标签用于改名，生产组件本体用于打开属性窗口。
const handleDoubleClick = (e) => {
    if (props.activeControl && props.activeControl.type !== "select") return;

    const pos = getCanvasMousePosition(e);
    const label = hitTestLabel(pos.x, pos.y);
    if (label) {
        startLabelEdit(label);
        return;
    }

    const component = hitTestComponent(pos.x, pos.y);
    if (supportsPropertyDialog(component?.type)) {
        emit("open-component-properties", component.id);
    }
};

// 中键按住拖动平移，左键始终用于选择和编辑。
const startPan = (e) => {
    e.preventDefault();
    panning.value = true;
    panStart = {x: e.clientX, y: e.clientY, origin: {...viewOrigin.value}};
    showCursor.value = false;
    drawGrid();
};

const startSelectionBox = (e, position) => {
    e.preventDefault();
    const initialIds = [...selectedIdSet.value];
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    selectionBox.value = {
        start: position, end: position, moved: false,
        initialIds, baseIds: additive ? initialIds : [],
    };
    if (!additive) emit("select-component", null);
    showCursor.value = false;
    drawGrid();
};

const updateSelectionBox = (position) => {
    const box = selectionBox.value;
    if (!box) return;
    box.end = position;
    if (Math.max(Math.abs(position.x - box.start.x), Math.abs(position.y - box.start.y)) * ppm.value >= 3) {
        box.moved = true;
    }
    if (!box.moved) return;
    const minX = Math.min(box.start.x, position.x);
    const maxX = Math.max(box.start.x, position.x);
    const minY = Math.min(box.start.y, position.y);
    const maxY = Math.max(box.start.y, position.y);
    const containsPoint = (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY;
    // 连接线按可见线段判断；AGV 通道需完整落入选框才能选中。
    const enclosed = props.placedComponents.filter((item) => {
        if (item.type === "connectionLine") {
            const route = getConnectionGeometry(item, props.placedComponents);
            if (!route?.length) return false;
            const bounds = getPathGeometryBounds(route.segments, getConveyorWidth(item) / 2);
            return containsPoint(bounds.minX, bounds.minY) && containsPoint(bounds.maxX, bounds.maxY);
        }
        if (item.type === "AGVpath") {
            const bounds = getPathBounds(item);
            return bounds && containsPoint(bounds.minX, bounds.minY) && containsPoint(bounds.maxX, bounds.maxY);
        }
        const bounds = getComponentFootprint(item);
        return isMovableComponent(item) && containsPoint(bounds.x, bounds.y) &&
            containsPoint(bounds.x + bounds.width, bounds.y + bounds.height);
    }).map((item) => item.id);
    const ids = [...new Set([...box.baseIds, ...enclosed])];
    if (ids.length !== selectedIdSet.value.size || ids.some((id) => !isComponentSelected(id))) {
        emit("select-components", ids);
    }
    drawGrid();
};

const cancelSelectionBox = () => {
    if (!selectionBox.value) return;
    const ids = selectionBox.value.initialIds;
    selectionBox.value = null;
    emit("select-components", ids);
    drawGrid();
};

const drawSelectionBox = (ctx) => {
    const box = selectionBox.value;
    if (!box?.moved) return;
    const x = toPx(Math.min(box.start.x, box.end.x));
    const y = toScreenY(Math.max(box.start.y, box.end.y));
    const width = toPx(Math.abs(box.end.x - box.start.x));
    const height = toPx(Math.abs(box.end.y - box.start.y));
    ctx.save();
    ctx.fillStyle = "rgba(37, 99, 235, 0.10)";
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.fillRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
    ctx.restore();
};

const hitTestObstacleBorder = (point) => {
    const margin = toMeters(5);
    for (let i = props.placedComponents.length - 1; i >= 0; i--) {
        const item = props.placedComponents[i];
        if (!isComponentSelected(item.id)) continue;
        if (item.type === CIRCULAR_OBSTACLE_TYPE) {
            const center = getComponentCenter(item);
            const radius = getComponentFootprint(item).width / 2;
            const grabRadius = Math.hypot(point.x - center.x, point.y - center.y);
            if (Math.abs(grabRadius - radius) <= Math.min(margin, radius / 2)) {
                return {id: item.id, axis: 'radius', center, radius, grabRadius};
            }
            continue;
        }
        if (item.type === TRIANGULAR_OBSTACLE_TYPE) {
            const points = getTriangleVertices(item);
            const distances = points.map(vertex => Math.hypot(vertex.x - point.x, vertex.y - point.y));
            const nearest = Math.min(...distances);
            if (nearest <= toMeters(7)) {
                const index = distances.indexOf(nearest);
                return {id: item.id, axis: 'vertex', index, vertex: points[index]};
            }
            if (points.some((start, index) => {
                const end = points[(index + 1) % points.length];
                const length = Math.hypot(end.x - start.x, end.y - start.y);
                return distanceToPathSegment({type: 'line', start, end, length}, point.x, point.y) <= toMeters(2);
            })) return {id: item.id};
            continue;
        }
        if (item.type !== RECTANGULAR_OBSTACLE_TYPE || item.shape || item.lockedEdges?.length) continue;
        const {x, y, width, height} = getComponentFootprint(item);
        const right = x + width, top = y + height;
        const leftGap = Math.abs(point.x - x), rightGap = Math.abs(point.x - right);
        const bottomGap = Math.abs(point.y - y), topGap = Math.abs(point.y - top);
        const gapX = Math.min(leftGap, rightGap), gapY = Math.min(bottomGap, topGap);
        const cornerRadius = toMeters(getObstacleCornerRadius(toPx(width), toPx(height)) * 1.35);
        // 角点只是轮廓标记，优先消耗命中，避免被当作边或整个障碍物的拖动起点。
        if (Math.hypot(gapX, gapY) <= cornerRadius) return {id: item.id};
        const vertical = gapX <= margin && point.y >= y && point.y <= top;
        const horizontal = gapY <= margin && point.x >= x && point.x <= right;
        if (vertical && (!horizontal || gapX <= gapY)) {
            return leftGap <= rightGap ? {id: item.id, axis: 'x', direction: -1, edge: x}
                : {id: item.id, axis: 'x', direction: 1, edge: right};
        }
        if (horizontal) {
            return bottomGap <= topGap ? {id: item.id, axis: 'y', direction: -1, edge: y}
                : {id: item.id, axis: 'y', direction: 1, edge: top};
        }
    }
    return null;
};

const toggleComponentSelection = (id) => {
    const ids = [...selectedIdSet.value];
    emit("select-components", isComponentSelected(id) ? ids.filter((selected) => selected !== id) : [...ids, id]);
};

function clearConnectionDraft() {
    firstPort.value = null;
    connectionWaypoints.value = [];
    tempLineEnd.value = null;
}

function clearAGVPathDraft() {
    agvStartEndpoint.value = null;
    agvPathPoints.value = [];
    tempAGVPoint.value = null;
}

function undoDraftPoint() {
    if (firstPort.value) {
        if (connectionWaypoints.value.length) {
            connectionWaypoints.value.pop();
            tempLineEnd.value = null;
        } else {
            clearConnectionDraft();
        }
    } else if (agvStartEndpoint.value) {
        agvPathPoints.value.pop();
        tempAGVPoint.value = null;
        if (!agvPathPoints.value.length) agvStartEndpoint.value = null;
    } else {
        return false;
    }
    drawGrid();
    return true;
}

const cancelConnectionDraft = () => {
    if (!firstPort.value) return;
    clearConnectionDraft();
    emit("add-log", "传送带：已取消当前绘制");
    drawGrid();
};

const cancelAGVPathDraft = () => {
    if (!agvStartEndpoint.value) return;
    clearAGVPathDraft();
    emit("add-log", "AGV 路径：已取消当前绘制");
    drawGrid();
};

const handleCanvasContextMenu = (event) => {
    event.preventDefault();
    if (connectionLineMode.value || agvPathMode.value || shouldShowCustomCursor.value || editingId.value) return;
    if (selectedIdSet.value.size >= 2) emit('group-menu', {clientX: event.clientX, clientY: event.clientY});
};

function nearestPortMarker(position, matches) {
    let nearest = null;
    let closest = Infinity;
    for (const marker of portMarkers.value) {
        if (!matches(marker)) continue;
        const dx = Math.abs(position.x - marker.point.x) * ppm.value;
        const dy = Math.abs(position.y - marker.point.y) * ppm.value;
        const distance = Math.hypot(dx, dy);
        if (distance > CONNECTION_PORT_GRAB) continue;
        if (distance <= closest) {
            nearest = marker;
            closest = distance;
        }
    }
    return nearest;
}

const findConnectionPort = (position) => {
    const first = firstPort.value;
    const required = !first || first.shared ? null : first.key === 'loadPoint' ? 'unloadPoint' : 'loadPoint';
    const marker = nearestPortMarker(position, m => m.component.id !== first?.component.id &&
        m.conveyor.some(port => !required || port.key === required));
    if (!marker) return null;
    const {component, point, conveyor} = marker;
    const shared = conveyor.length === 2;
    const key = required ?? (shared ? (first ? 'loadPoint' : 'unloadPoint') : conveyor[0].key);
    return {component, key, point, shared};
};

function findAgvEndpoint(position) {
    const marker = nearestPortMarker(position, m => m.agv.length);
    if (marker) return {component: marker.component, point: marker.point, portKey: marker.agv.length === 2 ? 'agv' : marker.agv[0].key};
    const station = hitTestComponent(position.x, position.y);
    if (station?.type !== 'node') return null;
    return {component: station, portKey: null, point: getAgvEndpointPosition(station)};
}

const placeConnectionPoint = (position, event) => {
    const port = findConnectionPort(position);
    const first = firstPort.value;
    if (!port) {
        if (first) {
            const point = snapCanvasPoint(position);
            const last = connectionWaypoints.value.at(-1) ?? getComponentPortPosition(first.component, first.key);
            if (Math.hypot(point.x - last.x, point.y - last.y) > 1e-9) connectionWaypoints.value.push(point);
            tempLineEnd.value = point;
            drawGrid();
        } else {
            const hit = hitTestComponent(position.x, position.y);
            emit("add-log", hit?.type === 'node' ? "传送带：不能连接站点，请使用 AGV 路径连接站点" : "传送带：请点击组件的传送带上下料点");
        }
        return;
    }
    if (!first) {
        firstPort.value = port;
        tempLineEnd.value = port.point;
        emit("add-log", "传送带：已选择起点 " + getComponentLabel(port.component));
        drawGrid();
        return;
    }
    // 两端均可作为落笔端，模型中的运输方向统一为下料点到上料点。
    const forward = port.key === 'loadPoint';
    const from = forward ? first.component : port.component;
    const to = forward ? port.component : first.component;
    const waypoints = [...connectionWaypoints.value];
    if (!forward) waypoints.reverse();
    const index = getNextIndexForType("connectionLine");
    const line = {
        id: createComponentId(), type: "connectionLine", name: "传送带", index,
        icon: props.activeControl.icon, tabId: props.activeControl.tabId,
        fromId: from.id, toId: to.id, fromName: getComponentLabel(from), toName: getComponentLabel(to),
        waypoints,
    };

    if (hasWallRouteCollision(props.placedComponents, [line])) {
        emit("add-log", "传送带不能穿过实体墙，请从出口通过。");
        return;
    }
    emit("component-placed", line);
    emit("add-log", '新建对象，类型：connectionLine，编号：' + getComponentLabel(line) + '，连接：' + line.fromName + ' → ' + line.toName);
    clearConnectionDraft();
    finishPlacement(event);
    drawGrid();
};

function placeAgvEndpoint(endpoint, event) {
    const start = agvStartEndpoint.value;
    if (!start) {
        agvStartEndpoint.value = endpoint;
        agvPathPoints.value = [endpoint.point];
        emit("add-log", `AGV 路径：已选择起点 ${formatAgvEndpointLabel(getComponentLabel(endpoint.component), endpoint.portKey)}`);
        drawGrid();
    } else if (agvPathPoints.value.length === 1 &&
        Math.hypot(start.point.x - endpoint.point.x, start.point.y - endpoint.point.y) < 1e-9) {
        emit("add-log", "AGV 路径：起点和终点相同，请添加拐点或选择另一端");
    } else {
        createAGVPath(endpoint, event);
    }
}

// 鼠标事件处理
const handleMouseDown = async (e) => {
    portHint.value = null;
    clickStart = e.button === 0 && !e.ctrlKey && !editingId.value
        ? {target: getClickTarget(e), x: e.clientX, y: e.clientY} : null;
    if (!clickStart?.target) previousCanvasClick = null;
    if (e.button === 2 && (connectionLineMode.value || agvPathMode.value)) {
        e.preventDefault();
        if (agvPathMode.value) cancelAGVPathDraft();
        else cancelConnectionDraft();
        return;
    }
    if (e.button !== 0 && e.button !== 1) return;
    if (panning.value || selectionBox.value || dragging.value || draggingCorner.value || obstacleResize.value) return;
    // 对齐参考线
    alignmentGuides.value = [];
    // 点击画布先结束文字编辑，避免聚焦引发 blur 后误放置新控件。
    if (editingId.value) {
        commitLabelEdit();
        return;
    }
    // getBoundingClientRect() 是浏览器提供的 DOM 原生方法，它返回一个 DOMRect 对象，记录元素相对于浏览器视口的位置和尺寸，例如：
    const rect = canvas.value.getBoundingClientRect();
    // console.log("e.clientX=",e.clientX,"rect.left=",rect.left)
    // 没看懂
    if (e.clientX < rect.left || e.clientY < rect.top) return;
    // focus() 让画布获得键盘焦点，这样它可以接收键盘操作。`preventScroll: true` 表示聚焦时不让浏览器自动滚动页面。
    canvas.value.focus({preventScroll: true});
    // setPointerCapture() 让画布捕获当前指针。之后即使指针移出画布，相关的 pointermove 和 pointerup 事件仍会发给画布，便于持续完成拖动。
    canvas.value.setPointerCapture(e.pointerId);    // `e.pointerId` 用来指定当前是哪一个指针
    if (e.button === 1) {
        startPan(e);
        return;
    }
    // 点击站点或端口开始和结束路径，其余位置添加拐点。
    if (agvPathMode.value) {
        const pos = getCanvasMousePosition(e);

        const endpoint = findAgvEndpoint(pos);
        if (endpoint) {
            placeAgvEndpoint(endpoint, e);
            return;
        }
        if (!agvStartEndpoint.value) {
            emit("add-log", "AGV 路径：请点击站点或已启用的 AGV 上下料点");
            return;
        }

        // 点击空白处或其他控件：添加拐点
        // 对齐到小网格线交点
        const point = snapCanvasPoint(pos);

        // 添加拐点到路径（世界坐标，米）
        agvPathPoints.value.push(point);
        emit("add-log", `AGV 路径：添加拐点 (${fmtMeters(point.x)}, ${fmtMeters(point.y)}) m`);

        drawGrid();
        return;
    }

    if (connectionLineMode.value) {
        const pos = getCanvasMousePosition(e);
        placeConnectionPoint(pos, e);
        return;
    }

    // 选择模式：左键拖动控件，空白处开始框选。
    if (!shouldShowCustomCursor.value) {
        const pos = getCanvasMousePosition(e);
        const border = !e.shiftKey && hitTestObstacleBorder(pos);
        if (e.ctrlKey) {
            const target = border || hitTestComponent(pos.x, pos.y) || hitTestLabel(pos.x, pos.y);
            if (target) toggleComponentSelection(target.id);
            else startSelectionBox(e, pos);
            return;
        }
        if (border) {
            if (border.axis) {
                obstacleResize.value = {...border, grab: pos};
                emit('canvas-drag-start');
            }
            return;
        }

        const selected = props.placedComponents.find(item => item.id === props.selectedId);
        let cornerHit = hitTestConnectionCorner(selected, pos.x, pos.y, true) ?? hitTestAGVCorner(pos.x, pos.y);
        const hit = cornerHit ? props.placedComponents.find(item => item.id === cornerHit.pathId) : hitTestComponent(pos.x, pos.y);
        if (!cornerHit && hit?.type === 'connectionLine' && hit !== selected) {
            cornerHit = hitTestConnectionCorner(hit, pos.x, pos.y, false);
        }
        if (cornerHit && !e.shiftKey) {
            // 开始拖拽拐点
            draggingCorner.value = true;
            dragPathId.value = cornerHit.pathId;
            dragCornerIndex.value = cornerHit.cornerIndex;

            const corner = getDraggablePathCorner(hit, cornerHit.cornerIndex);
            dragCornerOriginX.value = corner.x;
            dragCornerOriginY.value = corner.y;
            dragOffsetX.value = pos.x - corner.x;
            dragOffsetY.value = pos.y - corner.y;
            if (!isComponentSelected(hit.id)) emit('select-component', hit.id);
            emit("canvas-drag-start");
            return;
        }

        // 第一次点击成员时整组进入拖动，下一次单击才收窄到成员。
        const labelHit = hit ? null : hitTestLabel(pos.x, pos.y);
        const target = hit ?? labelHit;
        const groupIds = target?.groupId && !e.shiftKey && !isComponentSelected(target.id)
            ? props.placedComponents.filter(item => item.groupId === target.groupId).map(item => item.id)
            : null;
        if (groupIds) {
            clickStart = null;
            emit("select-components", groupIds);
        }

        // 点在名称标签上：只选中不拖拽。双击改名的第一次 mousedown 会走到这里，
        // 若按"空白处"处理会先把控件取消选中，标签闪一下再进输入框
        if (!hit) {
            if (labelHit) {
                if (groupIds) return;
                if (e.shiftKey) toggleComponentSelection(labelHit.id);
                else emit("select-component", labelHit.id);
                return;
            }
        }

        if (!hit) {
            startSelectionBox(e, pos);
            return;
        }

        // 按下已选控件时保留整组选中，供随后一起拖动；单击松开则选中该控件。
        const wasSelected = isComponentSelected(hit.id);
        const dragIds = groupIds ?? (wasSelected ? [...selectedIdSet.value]
            : e.shiftKey ? [...selectedIdSet.value, hit.id] : [hit.id]);
        if (e.shiftKey && !isMovableComponent(hit)) {
            toggleComponentSelection(hit.id);
            return;
        }
        keepSelectionOnClick = Boolean(e.shiftKey || groupIds);
        // Shift 单击已选对象时松开后取消选择；实际拖动时仍保留多选和方向锁定。
        shiftClickId = e.shiftKey && wasSelected ? hit.id : null;
        if (!wasSelected && !groupIds) {
            if (e.shiftKey) emit("select-components", dragIds);
            else emit("select-component", hit.id);
        }

        // 连接线和 AGV 路径不能拖拽，其他控件（包括站点）都可以拖拽
        if (hit && hit.type !== "connectionLine" && hit.type !== "AGVpath") {
            // 记录拖拽初始状态：命中控件、按下点相对控件左下角的偏移、原始位置
            dragging.value = true;
            dragId.value = hit.id;
            dragOffsetX.value = pos.x - hit.x;
            dragOffsetY.value = pos.y - hit.y;
            dragOriginX.value = hit.x;
            dragOriginY.value = hit.y;
            dragMoved.value = false;
            dragOrigins = props.placedComponents
                .filter((item) => dragIds.includes(item.id) && isMovableComponent(item))
                .map((item) => ({
                    id: item.id,
                    type: item.type,
                    x: item.x,
                    y: item.y,
                    ports: alignmentPorts.value.get(item.id) ?? [],
                    bounds: getCollisionFootprint(item) ?? getComponentFootprint(item)
                }));
            emit("canvas-drag-start");
        } else {
            emit("select-component", hit.id);
        }
        return;
    }

    const control = props.activeControl;
    const {type} = control;
    if (duplicatePlacementMessage.value) {
        emit("add-log", duplicatePlacementMessage.value);
        return;
    }

    // 使用点击时的世界坐标，平移或恢复全局视图后无需先移动鼠标。
    const position = getCanvasMousePosition(e);
    const anchor = getPlacementAnchor(position, e);
    if (!anchor) {
        emit("add-log", "无法放置：这里没有足够的空闲空间。");
        return;
    }
    const anchorX = anchor.x;
    const anchorY = anchor.y;

    // 站点放置在网格线交点上（不偏移，直接使用锚点坐标）
    if (props.activeControl.type === "node") {
        const finalX = anchorX;
        const finalY = anchorY;

        // 四种站点分别编号。
        const station = getStationType(props.activeControl);
        const index = getNextStationIndex(props.placedComponents, station.value);

        // 生成稳定唯一 id
        const id = createComponentId();

        // 站点的 x/y 继续保存中心，宽高保存实际占地区域。
        emit("component-placed", {
            id,
            type: props.activeControl.type,
            name: station.label,
            icon: props.activeControl.icon,
            tabId: props.activeControl.tabId,
            index,
            x: finalX,
            y: finalY,
            width: DEFAULT_STATION_SIZE.width,
            height: DEFAULT_STATION_SIZE.height,
            stationType: station.value,
            ...(station.value === 'elevator' && {liftTime: 0}),
        });

        // 输出日志
        emit(
            "add-log",
            `新建对象，类型：${station.label}，编号：${station.label}${index}`,
        );

        finishPlacement(e);

        // prop 变更是异步的，立即手动隐藏游标并重绘，避免黄框残留
        showCursor.value = false;
        alignmentGuides.value = [];
        drawGrid();
        return;
    }

    // 其他控件：由中心反推左下角（默认真实尺寸，米）
    const defaultSize = DEFAULT_COMPONENT_SIZES[type] ?? DEFAULT_STATION_SIZE;
    const componentX = anchorX - defaultSize.width / 2;
    const componentY = anchorY - defaultSize.height / 2;

    const finalX = componentX;
    const finalY = componentY;
    if (!OBSTACLE_COMPONENT_TYPES.has(type) && type !== WAREHOUSE_TYPE) {
        await preloadImage(control.icon);
        if (props.activeControl !== control) return;
        if (duplicatePlacementMessage.value) {
            emit("add-log", duplicatePlacementMessage.value);
            return;
        }
    }
    const bounds = getCollisionFootprint({...defaultSize, type, x: finalX, y: finalY});
    if (props.placedComponents.some(item => {
        const obstacle = getCollisionFootprint(item);
        return obstacle && footprintsOverlap(bounds, obstacle);
    })) return;

    // 计算同类型控件的序号（填补被删除控件留下的空缺）
    const index = getNextIndexForType(type);

    // 生成稳定唯一 id（序号 index 会被复用，不能当作 id）
    const id = createComponentId();

    // 通知父组件新增控件（父组件维护 placedComponents 单一数据源，模型树共享）
    const component = {
        id,
        type,
        name: control.name,
        icon: control.icon,
        tabId: control.tabId,
        index,
        x: finalX,
        y: finalY,
        width: defaultSize.width,
        height: defaultSize.height,
        shadowColor: DEFAULT_COMPONENT_SHADOW_COLORS[type],
        ...(type === TRIANGULAR_OBSTACLE_TYPE && {triangleVertices: getLocalTriangleVertices({})}),
        ...(type === WAREHOUSE_TYPE && {warehouseSettings: getWarehouseSettings()}),
    };
    if (type === RECTANGULAR_WALL_TYPE && hasWallRouteCollision(props.placedComponents, [component])) {
        emit("add-log", "无法放置：墙体会挡住已有的传送带或 AGV 路径。");
        return;
    }
    emit("component-placed", component);

    // 输出日志：新建对象，类型：<type>，编号：<name><序号>
    emit(
        "add-log",
        singleInstanceMessages.has(type) ? `新建对象：${getComponentLabel(component)}` : `新建对象，类型：${type}，编号：${control.name}${index}`,
    );

    finishPlacement(e);

    // prop 变更是异步的，立即手动隐藏游标并重绘，避免黄框残留
    // placedComponents 更新后会由 watch 触发重绘
    showCursor.value = false;
    alignmentGuides.value = [];
    drawGrid();
};

const handleMouseMove = (e) => {
    alignmentGuides.value = [];
    hoveredObstacleAxis.value = null;
    if (panning.value && panStart) {
        viewOrigin.value = {
            x: panStart.origin.x - (e.clientX - panStart.x) / ppm.value,
            y: panStart.origin.y + (e.clientY - panStart.y) / ppm.value,
        };
        drawGrid();
        return;
    }
    const pos = getCanvasMousePosition(e);
    portHint.value = e.buttons ? null : nearestPortMarker(pos, m => m.component.type === WAREHOUSE_TYPE ||
        m.agv.length === 2 || m.conveyor.length === 2);
    if (!e.buttons && !portHint.value && !agvPathMode.value && !connectionLineMode.value) {
        for (const component of props.placedComponents) {
            if (component.type !== WAREHOUSE_TYPE) continue;
            const cell = getWarehouseCellAt(component, pos);
            if (cell) {
                portHint.value = {point: pos, cell};
                break;
            }
        }
    }
    if (selectionBox.value) {
        updateSelectionBox(pos);
        return;
    }

    if (obstacleResize.value) {
        const {id, axis, direction, edge, grab, center, radius, grabRadius, index, vertex} = obstacleResize.value;
        if (axis === 'vertex') {
            const point = {x: vertex.x + snapToStep(pos.x - grab.x), y: vertex.y + snapToStep(pos.y - grab.y)};
            emit('update-component-position', {id, triangleVertex: {index, point}});
        } else if (axis === 'radius') {
            const delta = Math.hypot(pos.x - center.x, pos.y - center.y) - grabRadius;
            emit('resize-obstacle-edge', {id, axis, radius: radius + snapToStep(delta)});
        } else {
            emit('resize-obstacle-edge', {id, axis, direction, coordinate: edge + snapToStep(pos[axis] - grab[axis])});
        }
        drawGrid();
        return;
    }

    // 拖拽路径拐点，保留鼠标相对拐点的抓取偏移。
    if (draggingCorner.value && dragPathId.value !== null && dragCornerIndex.value !== null) {
        const path = props.placedComponents.find((c) => c.id === dragPathId.value);
        const index = dragCornerIndex.value;
        const corner = getDraggablePathCorner(path, index);
        if (!corner) return;

        // 对齐到小网格线交点
        const offsetX = snapToStep(pos.x - dragOffsetX.value - dragCornerOriginX.value);
        const offsetY = snapToStep(pos.y - dragOffsetY.value - dragCornerOriginY.value);
        let newX = offsetX ? Number((dragCornerOriginX.value + offsetX).toFixed(10)) : dragCornerOriginX.value;
        let newY = offsetY ? Number((dragCornerOriginY.value + offsetY).toFixed(10)) : dragCornerOriginY.value;

        // 按住 Shift：锁定到位移较大的主方向（水平或垂直）
        if (e.shiftKey) {
            const deltaX = Math.abs(newX - dragCornerOriginX.value);
            const deltaY = Math.abs(newY - dragCornerOriginY.value);
            if (deltaX >= deltaY) {
                newY = dragCornerOriginY.value; // 锁定水平移动
            } else {
                newX = dragCornerOriginX.value; // 锁定垂直移动
            }
        }

        if (corner.x === newX && corner.y === newY) return;
        const point = {x: newX, y: newY};
        if (path.type === 'connectionLine') {
            emit('update-component-position', {id: path.id, connectionCorner: {index, point}});
        } else {
            const nodes = [...path.nodes];
            nodes[index] = point;
            emit('update-component-position', {id: path.id, nodes});
        }

        drawGrid();
        return;
    }

    // AGV 路径预览吸附到站点中心或端口坐标。
    if (agvPathMode.value && agvStartEndpoint.value) {
        const endpoint = findAgvEndpoint(pos);
        tempAGVPoint.value = endpoint
            ? endpoint.point
            : snapCanvasPoint(pos);
        drawGrid();
        return;
    }

    if (connectionLineMode.value && firstPort.value) {
        tempLineEnd.value = findConnectionPort(pos)?.point ?? pos;
        drawGrid();
        return;
    }

    // 拖拽已放置控件：控件跟随鼠标，对齐到小网格
    if (dragging.value && dragId.value) {
        const draggedComponent = props.placedComponents.find((c) => c.id === dragId.value);
        if (!draggedComponent) return;

        // 相对于拖动起点按 0.01m 移动，保留抓取偏移，避免已有控件开始拖动时跳动。
        const rawX = pos.x - dragOffsetX.value;
        const rawY = pos.y - dragOffsetY.value;
        let newX = Number((dragOriginX.value +
            snapToStep(rawX - dragOriginX.value)).toFixed(10));
        let newY = Number((dragOriginY.value +
            snapToStep(rawY - dragOriginY.value)).toFixed(10));

        // 按住 Shift：锁定到位移较大的主方向（水平或垂直）
        let lockedAxis = null;
        if (e.shiftKey) {
            const deltaX = Math.abs(newX - dragOriginX.value);
            const deltaY = Math.abs(newY - dragOriginY.value);
            if (deltaX >= deltaY) {
                newY = dragOriginY.value; // 锁定水平移动
                lockedAxis = "y";
            } else {
                newX = dragOriginX.value; // 锁定垂直移动
                lockedAxis = "x";
            }
        }

        // 按拖动开始时的料点坐标计算候选位置，避免连续移动时重复累加位移。
        const ports = dragOrigins.flatMap(origin => origin.ports.map(point => ({
            x: point.x + rawX - dragOriginX.value,
            y: point.y + rawY - dragOriginY.value,
        })));
        const {x: minX, y: minY, width, height} = encloseCanvasBounds(dragOrigins.map(item => item.bounds));
        const movingIds = new Set(dragOrigins.map(item => item.id));
        const stationCenter = dragOrigins.length === 1 && draggedComponent.type === 'node'
            ? {x: lockedAxis === 'x' ? newX : rawX, y: lockedAxis === 'y' ? newY : rawY}
            : null;
        const aligned = alignToComponents(
            {width, height, ports, stationCenter, x: minX + rawX - dragOriginX.value, y: minY + rawY - dragOriginY.value},
            {width, height, x: minX + newX - dragOriginX.value, y: minY + newY - dragOriginY.value},
            movingIds, e, lockedAxis,
            dragOrigins.map(({bounds}) => ({...bounds,
                x: bounds.x + (lockedAxis === 'x' ? newX : rawX) - dragOriginX.value,
                y: bounds.y + (lockedAxis === 'y' ? newY : rawY) - dragOriginY.value})),
        );
        const snapped = {x: aligned.x - minX, y: aligned.y - minY};
        const offset = {...snapped};
        const obstacles = props.placedComponents.filter(item => !movingIds.has(item.id)).map(getCollisionFootprint).filter(Boolean);
        dragContacts ??= getContactNormals(dragOrigins.map(item => item.bounds), obstacles);
        // 贴边起拖时允许立即拉开。离开吸附范围后，往回拖仍可正常贴合。
        const requested = {x: newX - dragOriginX.value, y: newY - dragOriginY.value};
        dragContacts = dragContacts.filter(normal => {
            const gap = normal.x * requested.x + normal.y * requested.y;
            if (gap * ppm.value > ALIGNMENT_THRESHOLD_PX + 1e-8) return false;
            if (gap > 1e-8 && normal.x * offset.x + normal.y * offset.y < gap - 1e-8) {
                if (Math.abs(normal.x) > 1e-8) offset.x = requested.x;
                if (Math.abs(normal.y) > 1e-8) offset.y = requested.y;
            }
            return true;
        });
        const from = {x: draggedComponent.x - dragOriginX.value, y: draggedComponent.y - dragOriginY.value};
        const moving = dragOrigins.map(({bounds}) => ({...bounds, x: bounds.x + from.x, y: bounds.y + from.y}));
        const desired = {x: offset.x - from.x, y: offset.y - from.y};
        let traveled = resolveComponentDrag(moving, obstacles, desired, {lockedAxis});
        if (alignmentGuides.value.length && Math.hypot(traveled.x - desired.x, traveled.y - desired.y) > 1e-8) {
            // 吸附目标被阻挡时，退回鼠标的网格位移，避免吸附持续把控件压向障碍物。
            traveled = resolveComponentDrag(moving, obstacles,
                {x: requested.x - from.x, y: requested.y - from.y}, {lockedAxis});
            alignmentGuides.value = [];
        }
        const allowed = {x: from.x + traveled.x, y: from.y + traveled.y};
        alignmentGuides.value = alignmentGuides.value.filter(guide => guide.axis === 'edge'
            ? Math.hypot(snapped.x - allowed.x, snapped.y - allowed.y) < 1e-8
            : Math.abs(snapped[guide.axis] - allowed[guide.axis]) < 1e-8);
        newX = Number((dragOriginX.value + allowed.x).toFixed(10));
        newY = Number((dragOriginY.value + allowed.y).toFixed(10));

        if (newX === draggedComponent.x && newY === draggedComponent.y) {
            drawGrid();
            return;
        }
        dragMoved.value = true;

        // 整组使用相同位移，保留控件间距；父组件批量同步关联路径。
        if (dragOrigins.length > 1) {
            const dx = newX - dragOriginX.value;
            const dy = newY - dragOriginY.value;
            emit("update-component-positions", dragOrigins.map((origin) => ({
                id: origin.id,
                x: Number((origin.x + dx).toFixed(10)),
                y: Number((origin.y + dy).toFixed(10)),
            })));
        } else {
            emit("update-component-position", {id: dragId.value, x: newX, y: newY});
        }

        drawGrid();
        return;
    }

    const shouldShow = shouldShowCustomCursor.value;
    if (!shouldShow && !e.shiftKey && !e.ctrlKey) hoveredObstacleAxis.value = hitTestObstacleBorder(pos)?.axis ?? null;
    const anchor = shouldShow ? getPlacementAnchor(pos, e) : {x: snapToStep(pos.x), y: snapToStep(pos.y)};
    if (anchor) {
        cursorX.value = anchor.x;
        cursorY.value = anchor.y;
    }
    showCursor.value = shouldShow && !!anchor;

    drawGrid();
};

const endDrag = () => {
    if (dragMoved.value) {
        dragOrigins.forEach((origin) => {
            const moved = props.placedComponents.find((item) => item.id === origin.id);
            if (!moved || (moved.x === origin.x && moved.y === origin.y)) return;
            const center = getComponentCenter(moved);
            emit("add-log", `移动对象，编号：${getComponentLabel(moved)}` +
                `，中心点物理坐标：(${fmtMeters(center.x + (origin.x - moved.x))} m, ${fmtMeters(center.y + (origin.y - moved.y))} m)` +
                ` → (${fmtMeters(center.x)} m, ${fmtMeters(center.y)} m)`);
        });
    } else if (shiftClickId) {
        toggleComponentSelection(shiftClickId);
    } else if (dragId.value && !keepSelectionOnClick) {
        emit("select-component", dragId.value);
    }
    dragging.value = false;
    dragId.value = null;
    dragMoved.value = false;
    dragOrigins = [];
    dragContacts = null;
    shiftClickId = null;
    keepSelectionOnClick = false;
};

const finishCanvasDrag = () => {
    if (!draggingCorner.value && !dragging.value && !obstacleResize.value) return;
    if (alignmentGuides.value.length) {
        alignmentGuides.value = [];
        drawGrid();
    }
    // 结束拐点拖拽
    if (obstacleResize.value) {
        obstacleResize.value = null;
        hoveredObstacleAxis.value = null;
    } else if (draggingCorner.value) {
        const path = props.placedComponents.find((c) => c.id === dragPathId.value);
        const corner = getDraggablePathCorner(path, dragCornerIndex.value);
        if (corner) {
            const originX = dragCornerOriginX.value;
            const originY = dragCornerOriginY.value;

            // 如果拐点位置发生了变化，输出日志（坐标均为米）
            if (corner.x !== originX || corner.y !== originY) {
                emit(
                    "add-log",
                    `移动拐点，路径：${getComponentLabel(path)}，拐点索引：${dragCornerIndex.value}` +
                    `，物理坐标：(${fmtMeters(originX)} m, ${fmtMeters(originY)} m) → (${fmtMeters(corner.x)} m, ${fmtMeters(corner.y)} m)`,
                );
            }
        }

        draggingCorner.value = false;
        dragPathId.value = null;
        dragCornerIndex.value = null;
    } else {
        endDrag();
    }
    emit("canvas-drag-end");
};

const handleMouseUp = (e) => {
    if (alignmentGuides.value.length) {
        alignmentGuides.value = [];
        drawGrid();
    }
    if (selectionBox.value) {
        if (Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)) {
            updateSelectionBox(getCanvasMousePosition(e));
        }
        selectionBox.value = null;
        drawGrid();
    }
    panning.value = false;
    panStart = null;
    finishCanvasDrag();
};

const handlePointerCancel = () => {
    cancelSelectionBox();
    handleMouseUp();
};

const handleMouseLeave = () => {
    portHint.value = null;
    alignmentGuides.value = [];
    hoveredObstacleAxis.value = null;
    // 鼠标离开画布时隐藏自定义光标
    mouseInsideCanvas.value = false;
    showCursor.value = false;

    // Pointer Capture 让拖动在画布外继续，松开时由 pointerup 统一结束。
    // 鼠标离开时，清除连接线临时状态（但保留第一个控件的选择）
    if (connectionLineMode.value) {
        tempLineEnd.value = null;
    }

    // 鼠标离开时，清除 AGV 路径临时预览点
    if (agvPathMode.value) {
        tempAGVPoint.value = null;
    }

    // 重绘画布以移除光标
    drawGrid();
};

const handleMouseEnter = () => {
    // 鼠标进入画布
    mouseInsideCanvas.value = true;
};

// 缩放只改变视图，鼠标下面的世界坐标保持不变。
const handleWheel = (e) => {
    portHint.value = null;
    if (panning.value || selectionBox.value || dragging.value || draggingCorner.value || obstacleResize.value) return;
    const rect = canvas.value.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    if (mx < 0 || my < 0) return;
    if (editingId.value) commitLabelEdit();
    const anchor = getCanvasMousePosition(e);
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvasHeight.value : 1);
    const nextPpm = Math.min(MAX_PPM, Math.max(MIN_PPM,
        ppm.value * Math.exp(-Math.max(-200, Math.min(200, delta)) * 0.0015)));
    ppm.value = nextPpm;
    viewOrigin.value = {x: anchor.x - mx / nextPpm, y: anchor.y + my / nextPpm};
    // 更新放置和路径预览，避免下一次点击使用缩放前的光标坐标。
    handleMouseMove(e);
};

// 按实际视口尺寸将世界原点放在正中央，启动与空场景复位共用。
const centerOrigin = () => {
    ppm.value = DEFAULT_PPM;
    viewOrigin.value = {
        x: -canvasWidth.value / (2 * ppm.value),
        y: canvasHeight.value / (2 * ppm.value),
    };
};

// 按指定对象的真实范围适配视图，全局恢复和模型树定位共用。
const fitComponentsInView = (components, {maxScale = 100, minExtent = 3, onlyIfOutside = false} = {}) => {
    const points = [];
    let labelPadding = 48;
    const ctx = canvas.value?.getContext("2d");
    if (ctx) ctx.font = LABEL_FONT;
    components.forEach((component) => {
        if (component.type === "connectionLine") {
            const route = getConnectionGeometry(component, props.placedComponents);
            const bounds = route?.length ? getPathGeometryBounds(route.segments, getConveyorWidth(component) / 2) : null;
            if (bounds) points.push({x: bounds.minX, y: bounds.minY}, {x: bounds.maxX, y: bounds.maxY});
            else if (route) points.push(...route.nodes);
            return;
        }
        if (component.type === "AGVpath") {
            const bounds = getPathBounds(component);
            if (bounds) points.push({x: bounds.minX, y: bounds.minY}, {x: bounds.maxX, y: bounds.maxY});
        } else {
            const bounds = getComponentFootprint(component);
            points.push({x: bounds.x, y: bounds.y});
            points.push({x: bounds.x + bounds.width, y: bounds.y + bounds.height});
        }
        if (ctx) {
            labelPadding = Math.max(labelPadding, ctx.measureText(getComponentLabel(component)).width + 24);
        }
    });
    const validPoints = points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
    if (!validPoints.length) return false;
    const minX = Math.min(...validPoints.map((p) => p.x));
    const maxX = Math.max(...validPoints.map((p) => p.x));
    const minY = Math.min(...validPoints.map((p) => p.y));
    const maxY = Math.max(...validPoints.map((p) => p.y));
    if (onlyIfOutside && minX >= viewOrigin.value.x && maxX <= viewOrigin.value.x + canvasWidth.value / ppm.value &&
        maxY <= viewOrigin.value.y && minY >= viewOrigin.value.y - canvasHeight.value / ppm.value) return false;
    const padX = Math.min(labelPadding, canvasWidth.value / 4);
    const padY = Math.min(64, canvasHeight.value / 4);
    ppm.value = Math.min(maxScale,
        (canvasWidth.value - padX * 2) / Math.max(minExtent, maxX - minX),
        (canvasHeight.value - padY * 2) / Math.max(minExtent, maxY - minY));
    viewOrigin.value = {
        x: (minX + maxX) / 2 - canvasWidth.value / (2 * ppm.value),
        y: (minY + maxY) / 2 + canvasHeight.value / (2 * ppm.value),
    };
    return true;
};

// 全局视图按所有控件与路径的实际范围适配，空场景恢复初始视图。
const resetZoom = () => {
    alignmentGuides.value = [];
    if (editingId.value) commitLabelEdit();
    if (!fitComponentsInView(props.placedComponents)) centerOrigin();
    showCursor.value = false;
    drawGrid();
};

// 模型树双击对象后定位到它；连接线使用两端控件的范围，路径包含全部拐点。
const focusComponent = (id) => {
    alignmentGuides.value = [];
    const component = props.placedComponents.find((item) => item.id === id);
    if (!component) return;
    if (editingId.value) commitLabelEdit();
    const targets = component.type === "connectionLine"
        ? [component, ...props.placedComponents.filter((item) => item.id === component.fromId || item.id === component.toId)]
        : [component];
    if (!fitComponentsInView(targets, {maxScale: MAX_PPM, minExtent: 1})) return;
    showCursor.value = false;
    drawGrid();
};

const revealCopies = (items) => {
    if (fitComponentsInView(items, {maxScale: ppm.value, onlyIfOutside: true})) drawGrid();
};

defineExpose({resetZoom, focusComponent, undoDraftPoint, finishCanvasDrag, prepareCopies, revealCopies});

watch(() => [props.showCoordinateSystem, props.showGrid, props.showNames, props.autoAlignment], () => {
    if (props.autoAlignment === false) alignmentGuides.value = [];
    if (props.showNames === false) editingId.value = null;
    drawGrid();
});

watch([portMarkers, () => props.active], () => {
    portHint.value = null;
});

// 已放置控件或选中项变化时（含模型树的删除、选中），重绘画布
watch(
    () => [props.placedComponents, props.selectedId, props.selectedIds],
    () => {
        // 改名中的控件被删除（如模型树里点了×）时收起输入框，避免悬空
        if (
            editingId.value &&
            !props.placedComponents.some((item) => item.id === editingId.value)
        ) {
            editingId.value = null;
            editingText.value = "";
        }

        if (firstPort.value && (!props.placedComponents.includes(firstPort.value.component) ||
            !areComponentPortsEnabled(firstPort.value.component, firstPort.value.key))) clearConnectionDraft();
        const start = agvStartEndpoint.value;
        if (start) {
            const component = props.placedComponents.find(item => item.id === start.component.id);
            start.portKey = resolveAgvPortKey(component, start.portKey, start.point);
            const point = getAgvEndpointPosition(component, start.portKey);
            if (!point || (start.portKey && !areComponentPortsEnabled(component, start.portKey))) clearAGVPathDraft();
            else {
                start.component = component;
                start.point = point;
                agvPathPoints.value[0] = point;
            }
        }

        if (canvas.value) {
            drawGrid();
        }
    },
    {deep: true},
);

// 先取消框选或路径草稿，否则退出当前放置工具。
const handleCanvasKeyDown = (e) => {
    if (!props.active) return;
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    if (selectionBox.value) {
        cancelSelectionBox();
        return;
    }

    if (connectionLineMode.value && firstPort.value) cancelConnectionDraft();
    else if (agvPathMode.value && agvStartEndpoint.value) cancelAGVPathDraft();
    else if (props.activeControl && props.activeControl.type !== "select") emit("placement-done");
};

const handleWindowBlur = () => {
    stopContinuousPlacement();
    handlePointerCancel();
    handleMouseLeave();
};

// 容器大小变化（包括侧栏/控制台拖动）只调整视口，不修改模型坐标。
onMounted(() => {
    const resize = () => {
        if (!canvasContainer.value.clientWidth || !canvasContainer.value.clientHeight) return;
        viewportWidth.value = Math.max(1, canvasContainer.value.clientWidth);
        viewportHeight.value = Math.max(1, canvasContainer.value.clientHeight);
        drawGrid();
    };
    resize();
    // 仅在画布首次挂载时居中；后续尺寸变化保留当前视图位置和缩放。
    centerOrigin();
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvasContainer.value);
    drawGridNow();
    window.addEventListener("keydown", handleCanvasKeyDown);
    window.addEventListener("keyup", stopContinuousPlacement);
    window.addEventListener("blur", handleWindowBlur);
});

onBeforeUnmount(() => {
    cancelScheduledDraw();
    resizeObserver?.disconnect();
    window.removeEventListener("keydown", handleCanvasKeyDown);
    window.removeEventListener("keyup", stopContinuousPlacement);
    window.removeEventListener("blur", handleWindowBlur);
});
</script>

<style scoped>
.design-canvas {
    display: flex;
    flex-direction: column;
    height: 100%;
    background-color: #fefefe;
    overflow: hidden;
    position: relative;
}

/* 右下角缩放控件 */
.zoom-controls {
    position: absolute;
    right: 16px;
    bottom: 16px;
    display: flex;
    align-items: center;
    gap: 6px;
    background: #ffffff;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    padding: 4px 6px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
    z-index: 10;
}

.zoom-btn {
    padding: 0 12px;
    height: 30px;
    border: none;
    background: #f3f4f6;
    color: #374151;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.1s;
}

.zoom-btn:hover {
    background: #e5e7eb;
}

.canvas-container {
    flex: 1;
    overflow: hidden;
    min-height: 0;
    /* 内边距由 CONTAINER_PADDING 常量通过内联样式驱动，避免 JS 坐标换算与 CSS 不一致 */
    position: relative;
}

canvas {
    display: block;
    position: absolute;
    inset: 0;
    outline: none;
    touch-action: none;
}

.port-hint {
    position: absolute;
    z-index: 5;
    border-radius: 6px;
    box-shadow: 0 3px 12px #0f172a26;
    font: 12px/20px "Microsoft YaHei", sans-serif;
    white-space: nowrap;
    pointer-events: none;
    padding: 5px 10px;
    color: white;
    background: #253349;
}

/* 名称标签改名输入框：覆盖在标签原位，字体与画布绘制保持一致 */
.label-editor {
    position: absolute;
    /* 字号/行高与 LABEL_FONT_SIZE 对齐，文字位置与原标签重合 */
    font: 12px sans-serif;
    line-height: 12px;
    height: 18px;
    /* 上下各留 2px 内边距凑出 18px 高度，文字仍落在原标签的基线上 */
    padding: 2px 4px;
    margin: -3px 0 0 0;
    box-sizing: border-box;
    text-align: center;
    color: #333333;
    background-color: #ffffff;
    border: 1px solid #2566fd;
    border-radius: 2px;
    outline: none;
}
</style>
