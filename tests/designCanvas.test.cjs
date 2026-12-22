const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const vue = require('vue');
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc');

const filename = path.resolve(__dirname, '../src/components/DesignCanvas.vue');
const source = fs.readFileSync(filename, 'utf8');
const { descriptor } = parse(source, { filename });
const { menuControls, singleInstanceMessages } = loadExports('config/controlMenuData.js', 'menuControls, singleInstanceMessages');
const agvGeometry = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/agvPath.js'), 'utf8',
).replace(/export const /g, 'const ') + '\n;({ DEFAULT_PATH_WIDTH, AGV_PATH_COLOR, AGV_PATH_STROKE_WIDTH, AGV_PATH_DIRECTIONS, getAgvPathDirection, getPathWidth, getPathParameters, buildPathGeometry, pointOnPathSegment, tracePathGeometry, isPointInPathArea, getPathBounds, getPathGeometryBounds, distanceToPathSegment, angleOnArc })');
const warehouseUtils = loadExports('utils/warehouse.js',
  'WAREHOUSE_TYPE,WAREHOUSE_NODES,DEFAULT_WAREHOUSE_SIZE,getWarehouseSettings,getWarehouseLayout,getWarehouseBounds,getWarehouseTrackPoints,getWarehouseCellAt,getVisibleWarehouseStock,getWarehouseStockError,storeWarehouseWorkpiece,takeWarehouseWorkpiece');
const triangleUtils = loadExports('utils/triangleObstacle.js',
  'TRIANGULAR_OBSTACLE_TYPE,DEFAULT_TRIANGLE_SIZE,getLocalTriangleVertices,getTriangleVertices,getTriangleChanges,getTriangleParameters,solveTriangle,orientTriangle');
const wallUtils = loadExports('utils/rectangularWall.js',
  'RECTANGULAR_WALL_TYPE,DEFAULT_WALL_SIZE,WALL_THICKNESS_MODES,getWallSettings,getWallGeometry,getWallOuterBounds,getWallValidationError');
const componentAppearance = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/componentAppearance.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export const /g, 'const ') +
  '\n;({RECTANGULAR_OBSTACLE_TYPE,CIRCULAR_OBSTACLE_TYPE,OBSTACLE_COMPONENT_TYPES,MIN_CIRCLE_RADIUS,getCircleRadius,RESIZABLE_COMPONENT_TYPES,RESIZABLE_COMPONENT_TYPES_WITHOUT_PORTS,PRODUCTION_COMPONENT_TYPES,DEFAULT_COMPONENT_SHADOW_COLORS,DEFAULT_COMPONENT_SIZES,getDefaultShadowColor})', {...triangleUtils, ...wallUtils, ...warehouseUtils});
const shapeGeometry = loadExports('utils/shapeGeometry.js', 'shapePresets,shapePoints,pointBounds,polygonPatch,edgeParameters,editEdge,fixedVertices,insideOutline,convexParts,nearestBoundary,shapeIconPosition');
const stations = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/stations.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export const /g, 'const ') +
  '\n;({ STATION_TYPES, DEFAULT_STATION_SIZE, getStationType, getNextStationIndex, getComponentBounds, getComponentCenter, getComponentFootprint, getComponentQuarterTurns, getComponentRotationDegrees, getShapeOutline })', {...componentAppearance, ...shapeGeometry, ...triangleUtils, ...wallUtils, ...warehouseUtils});
const warehouseDrawing = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/warehouseDrawing.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export function /g, 'function ') + '\n;({drawWarehousePlan})', {...agvGeometry, ...stations});
const canvasGeometryUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/canvasGeometry.js'), 'utf8',
).replace(/export function /g, 'function ') +
  '\n;({encloseCanvasBounds})');
const componentCollision = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/componentCollision.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export function /g, 'function ') +
  '\n;({distanceToCollisionFootprint,getCollisionFootprint,getContactNormals,footprintsOverlap,hasComponentCollision,hasTriangleVertexSweepCollision,resolveComponentDrag})',
{...stations, ...componentAppearance, ...shapeGeometry, ...triangleUtils, ...wallUtils, ...warehouseUtils});
test('station defaults to a point junction while retaining editable dimensions', () => {
  const node = {type: 'node', x: 5, y: 6, width: 4, height: 2};
  assert.equal(stations.getStationType(node).value, 'junction');
  assert.equal(stations.getComponentBounds(node).width, 4);
  const footprint = stations.getComponentFootprint(node);
  assert.equal(footprint.x, 5);
  assert.equal(footprint.y, 6);
  assert.equal(footprint.width, 0);
  assert.equal(footprint.height, 0);
  assert.equal(componentCollision.getCollisionFootprint(node), null);
});

test('rectangular stations rotate by arbitrary degrees around their center', () => {
  for (const stationType of ['parking', 'charging']) {
    const node = {type: 'node', stationType, x: 5, y: 6, width: 4, height: 2, rotationAngle: 45};
    const footprint = stations.getComponentFootprint(node);
    assert.ok(Math.abs(footprint.width - 3 * Math.SQRT2) < 1e-9);
    assert.ok(Math.abs(footprint.height - 3 * Math.SQRT2) < 1e-9);
    assert.equal(footprint.x + footprint.width / 2, 5);
    assert.equal(footprint.y + footprint.height / 2, 6);
    assert.equal(componentCollision.getCollisionFootprint(node).vertices.length, 4);
  }
});

test('rotated input collision excludes empty bounding-box corners and includes rotated tips', () => {
  const input = {id: 'input', type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const shape = componentCollision.getCollisionFootprint(input);
  assert.equal(shape.vertices.length, 4);
  assert.equal(componentCollision.footprintsOverlap(shape, {x: 1.2, y: 1.2, width: .1, height: .1}), false);
  assert.equal(componentCollision.footprintsOverlap(shape, {x: 1.25, y: -.05, width: .1, height: .1}), true);
  assert.equal(componentCollision.distanceToCollisionFootprint({x: 1.2, y: 1.2}, shape) > 0, true);
});

test('rotated input drag stops on the rotated edge rather than its bounding box', () => {
  const input = {type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const shape = componentCollision.getCollisionFootprint(input);
  const obstacle = {x: 3, y: 1.1, width: .2, height: .2};
  const delta = componentCollision.resolveComponentDrag([shape], [obstacle], {x: 5, y: 0}, {lockedAxis: 'y'});
  assert.ok(Math.abs(delta.x - (4.1 - Math.SQRT2)) < 1e-8);
  assert.equal(delta.y, 0);
  const moved = {...shape, x: shape.x + delta.x, y: shape.y + delta.y};
  assert.equal(componentCollision.footprintsOverlap(moved, obstacle), false);
  assert.equal(componentCollision.footprintsOverlap({...moved, x: moved.x + .001}, obstacle), true);
});

test('touching rotated inputs can slide, move away and respect axis locking', () => {
  const input = {type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const shape = componentCollision.getCollisionFootprint(input);
  const obstacle = componentCollision.getCollisionFootprint({...input, x: Math.SQRT2 - 1, y: Math.SQRT2 - 1});
  for (const [requested, expected] of [
    [{x: 1, y: 0}, {x: .5, y: -.5}],
    [{x: 1, y: -1}, {x: 1, y: -1}],
    [{x: -1, y: -1}, {x: -1, y: -1}],
    [{x: 1, y: 1}, {x: 0, y: 0}],
  ]) {
    const delta = componentCollision.resolveComponentDrag([shape], [obstacle], requested);
    assert.ok(Math.abs(delta.x - expected.x) < 1e-8);
    assert.ok(Math.abs(delta.y - expected.y) < 1e-8);
    assert.equal(componentCollision.footprintsOverlap({...shape, x: shape.x + delta.x, y: shape.y + delta.y}, obstacle), false);
  }
  const locked = componentCollision.resolveComponentDrag([shape], [obstacle], {x: 1, y: 0}, {lockedAxis: 'y'});
  assert.ok(Math.abs(locked.x) < 1e-8);
  assert.equal(locked.y, 0);
});

test('separated parallel rotated edges align along their extensions', () => {
  const input = {type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const moving = componentCollision.getCollisionFootprint(input);
  // 沿斜边方向错开，两个边段不重叠，法向仅相差 0.02 * sqrt(2)。
  const target = componentCollision.getCollisionFootprint({...input, x: 4.02, y: -5.98});
  const result = alignPolygonEdges([moving], [target], .06);
  assert.ok(result);
  assert.ok(Math.abs(result.x - .02) < 1e-8);
  assert.ok(Math.abs(result.y - .02) < 1e-8);
  assert.equal(alignPolygonEdges([moving], [target], .01), null);
  const guide = result.guides[0];
  assert.ok(Math.hypot(guide.toPoint.x - guide.fromPoint.x, guide.toPoint.y - guide.fromPoint.y) > 7);
  const shifted = {...moving, x: moving.x + result.x, y: moving.y + result.y};
  assert.equal(componentCollision.footprintsOverlap(shifted, target), false);
  const aligned = alignPolygonEdges([shifted], [target], .06);
  assert.ok(Math.hypot(aligned.x, aligned.y) < 1e-8);
});

test('rotated edge alignment snaps parallel edges and honors distance and axis locks', () => {
  const input = {type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const moving = componentCollision.getCollisionFootprint(input);
  const target = componentCollision.getCollisionFootprint({...input, x: Math.SQRT2 - 1 + .02, y: Math.SQRT2 - 1 + .02});
  const result = alignPolygonEdges([moving], [target], .06);
  assert.ok(result);
  assert.ok(Math.abs(result.x - .02) < 1e-8);
  assert.ok(Math.abs(result.y - .02) < 1e-8);
  assert.equal(result.guides[0].axis, 'edge');
  const extension = alignPolygonEdges([moving], [target], .01);
  assert.ok(Math.hypot(extension.x, extension.y) < 1e-8);
  const locked = alignPolygonEdges([moving], [target], .06, 'y');
  assert.equal(locked.y, 0);
  assert.ok(Math.abs(locked.x - .04) < 1e-8);
  assert.equal(alignPolygonEdges([moving], [target], .06, null, () => false), null);
});

test('rotated edge intersection alignment satisfies both edge constraints without overlap', () => {
  const input = {type: 'systemInput', x: -1, y: -1, width: 2, height: 2, rotationAngle: 45};
  const moving = componentCollision.getCollisionFootprint(input);
  for (const center of [{x: 2 * Math.SQRT2, y: 0}, {x: Math.SQRT2, y: Math.SQRT2}]) {
    const target = componentCollision.getCollisionFootprint({...input, x: center.x - 1 + .02, y: center.y - 1 + .03});
    const accept = shift => !componentCollision.footprintsOverlap({...moving, x: moving.x + shift.x, y: moving.y + shift.y}, target);
    const result = alignPolygonEdges([moving], [target], .06, null, accept);
    assert.ok(result);
    assert.equal(result.guides.length, 2);
    assert.ok(Math.abs(result.x - .02) < 1e-8);
    assert.ok(Math.abs(result.y - .03) < 1e-8);
    assert.ok(accept(result));
    const moved = {...moving, x: moving.x + result.x, y: moving.y + result.y};
    const again = alignPolygonEdges([moved], [target], .06);
    assert.ok(Math.hypot(again.x, again.y) < 1e-8);
  }
});

const componentPorts = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/componentPorts.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export (const|function) /g, '$1 ') +
  '\n;({COMPONENT_PORT_COLORS,areComponentPortsEnabled,setComponentPortsEnabled,getComponentPorts,getComponentPortOffset,getComponentPortPosition,isValidComponentPortOffset,setComponentPortOffset,getLocalComponentPorts,fitComponentPorts,getAgvEndpointPosition,resolveAgvPortKey,formatAgvEndpointLabel})',
{...stations, ...componentAppearance, ...shapeGeometry, ...warehouseUtils});
const {alignBounds, alignPolygonEdges, findPortMidpoint} = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/alignment.js'), 'utf8',
).replace(/export const /g, 'const ') + '\n;({alignBounds, alignPolygonEdges, findPortMidpoint})');
const workstationProperties = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/workstationProperties.js'), 'utf8',
).replace(/export (const|function) /g, '$1 ') +
  '\n;({TIME_DISTRIBUTIONS,isValidTimeDistribution,WORKSTATION_PROPERTY_DEFAULTS,PARALLEL_WORKSTATION_PROPERTY_DEFAULTS,isValidWorkstationProperty,isValidParallelWorkstationProperty,ensureParallelWorkstationEquipment,parseGenerationInterval,formatGenerationInterval})');
const inputRules = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/inputRules.js'), 'utf8',
).replace(/export (const|function) /g, '$1 ') +
  '\n;({INPUT_PROPERTY_DEFAULTS,isValidInputProperty,createInputRule,createNextInputRule,copyInputRule,getInputRuleValidationMessage,getInputRuleProbabilities})');
const registryApi = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/partTypeRegistry.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export /g, '') +
  '\n;({partRegistry,checkPartChanges,partOptions,recipeOptions,changePartType})',
  {...inputRules, getComponentLabel: item => item.id});
const connectionGeometry = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/connectionLine.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export (const|function) /g, '$1 ') +
  '\n;({DEFAULT_WORKPIECE_SPEED,getConveyorWidth,getConnectionGeometry,getEditableRouteGeometry,getConnectionSegmentMove})', {...stations, ...componentAppearance, ...componentPorts, ...agvGeometry, ...warehouseUtils});
const wallRouteUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/wallRoutes.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export function /g, 'function ') +
  '\n;({hasWallRouteCollision})', {...agvGeometry, ...connectionGeometry, ...componentCollision, ...wallUtils, ...warehouseUtils});

const agvConfigurationUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/agvConfiguration.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export (const|function) /g, '$1 ') +
  '\n;({AGV_CONFIGURATION_TYPE,AGV_COUNT_PER_STATION,agvSizeInMeters,normalizeAgvRow,createAgvRow,canParkAgv,findAgvConfiguration,getAgvRowsError,isAgvParkingStation,isValidAgvRange})',
{...stations, ...shapeGeometry, ...workstationProperties});
const agvNetworkUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/agvNetwork.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export (const|function) /g, '$1 ') +
  '\n;({getAgvEndpointId,getAgvNetwork,getShortestAgvRoutes,getShortestAgvPath,getCustomAgvRouteLength,getCustomAgvRoutesError,getWarehouseTrackId})',
{...agvGeometry, ...componentPorts, ...warehouseUtils});

const groupUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/componentGroups.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export function /g, 'function ') +
  '\n;({componentGroups,makeGroup,detachGroup,groupAction})', componentAppearance);

const flowUtils = vm.runInNewContext(fs.readFileSync(
  path.resolve(__dirname, '../src/utils/processFlow.js'), 'utf8',
).replace(/^import .*;\r?$/gm, '').replace(/export (const|function) /g, '$1 ') +
  '\n;({buildFlowNetwork,flowProducers,flowSources,flowTargets,flowCandidates,flowDestinations,flowError,expandFlowGroup,FLOW_RULES})',
{...agvNetworkUtils, ...groupUtils, ...componentAppearance, ...connectionGeometry, ...registryApi,
  getComponentLabel: item => item.name});

const propertyConfig = vm.runInNewContext(['common', 'station', 'agvConfiguration', 'controls', 'index'].map(name =>
  fs.readFileSync(path.resolve(__dirname, '../src/config/properties', name + '.js'), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace('export default ', `const ${name} = `)
    .replace(/export (const|function) /g, '$1 ')
).join('\n') + '\n;({getPropertyDefinition, supportsPropertyDialog})', {
  ...stations, ...componentAppearance, ...connectionGeometry, ...agvConfigurationUtils, ...triangleUtils, ...wallUtils, ...warehouseUtils,
  getComponentLabel: item => item.displayName || item.name,
});

// Run the actual component handlers with Vue reactivity and a small DOM/canvas stub.
// No test-only exports or alternate coordinate implementation are added to production.
function createCanvas(items = [], onPlacementDone, handlers = {}) {
  const mounted = [];
  const cleanup = [];
  const frames = new Map();
  let frameId = 0;
  const context = new Proxy({ measureText: (text) => ({ width: text.length * 12 }) }, {
    get: (target, key) => target[key] ?? (() => {}),
  });
  const document = { activeElement: null, createElement: () => ({ getContext: () => context }) };
  const element = vue.markRaw({
    style: {}, width: 0, height: 0,
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 180, top: 100, width: 1000, height: 600 }),
    focus() { document.activeElement = element; },
    setPointerCapture() {},
  });
  const container = vue.markRaw({ clientWidth: 1000, clientHeight: 600 });
  const props = vue.reactive({ active: true, placedComponents: items, activeControl: null, selectedId: null, selectedIds: [] });
  const events = [];
  const emit = (type, value) => {
    events.push({ type, value });
    if (handlers[type]) {
      handlers[type](value);
      return;
    }
    if (type === 'component-placed') props.placedComponents.push(value);
    if (type === 'placement-done') onPlacementDone?.();
    if (type === 'select-component') {
      props.selectedId = value;
      props.selectedIds = value ? [value] : [];
    }
    if (type === 'select-components') {
      props.selectedIds = [...value];
      props.selectedId = value[0] ?? null;
    }
    if (type === 'update-component-position') {
      const target = props.placedComponents.find(item => item.id === value.id);
      if (value.connectionCorner) {
        const {index, point} = value.connectionCorner;
        target.waypoints[index] = point;
        if (target.cornerRadii) target.cornerRadii[index] = 0;
      } else {
        Object.assign(target, value);
      }
    }
    if (type === 'update-component-positions') {
      value.forEach((position) => Object.assign(props.placedComponents.find((item) => item.id === position.id), position));
    }
  };
  let resize;
  const sandbox = {
    ...agvGeometry,

    ...stations, ...shapeGeometry,
    ...propertyConfig,
    ...canvasGeometryUtils, ...triangleUtils, ...wallUtils, ...wallRouteUtils,
    ...warehouseUtils, ...warehouseDrawing,
    ...componentCollision,
    ...componentAppearance,
    singleInstanceMessages,

    ...componentPorts, ...agvConfigurationUtils,
    ...connectionGeometry,
    alignBounds, alignPolygonEdges, findPortMidpoint,
    ...vue, document, defineProps: () => props, defineEmits: () => emit, defineExpose() {},
    onMounted: (callback) => mounted.push(callback),
    onBeforeUnmount: (callback) => cleanup.push(callback),
    getComponentLabel: (component) => component.displayName || `${component.name || component.type}${component.index || 1}`,
    requestAnimationFrame: (callback) => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: (id) => frames.delete(id),
    window: Object.assign(new EventTarget(), {devicePixelRatio: 2}),
    Image: class {
      complete = true;
      set src(value) { this.onload?.(); }
    },
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe() {}
      disconnect() {}
    },
  };
  const script = descriptor.scriptSetup.content.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\r?$/gm, '');
  const exports = `({ canvas, canvasContainer, ppm, viewOrigin, canvasWidth, canvasHeight,
    alignmentGuides, cursorX, cursorY, cursorStyle, showCursor, prepareCopies, revealCopies,
    portMarkers, portHint, drawPortMarker,
    metersPerCell, panning, selectionBox, isComponentSelected, imageCache, handleWheel, resetZoom, focusComponent,
    handleMouseDown, handleMouseMove, handleMouseUp, handleMouseEnter, handleMouseLeave, handleDoubleClick,
    handleCanvasKeyDown, handleCanvasContextMenu, handlePointerCancel, handleWindowBlur, getCanvasMousePosition, undoDraftPoint, finishCanvasDrag,
    drawGridNow, drawConnectionLine, dragging, draggingCorner, editingId, labelRects, labelEditorStyle,
    hitTestComponent, hitTestLabel, connectionScreenPoint, hitTestConnectionLine, hitTestAGVPath, findConnectionPort,
  })`;
  const scope = vue.effectScope();
  const api = scope.run(() => vm.runInNewContext(`${script}\n${exports}`, sandbox, { filename }));
  api.resolveLineEndpoints = line => {
    const {start, end} = connectionGeometry.getConnectionGeometry(line, props.placedComponents);
    return {start: api.connectionScreenPoint(start), end: api.connectionScreenPoint(end)};
  };
  api.canvas.value = element;
  api.canvasContainer.value = container;
  mounted.forEach((callback) => callback());
  api.handleMouseEnter();
  const pointer = (worldX, worldY, extra = {}) => ({
    clientX: 180 + (worldX - api.viewOrigin.value.x) * api.ppm.value,
    clientY: 100 + (api.viewOrigin.value.y - worldY) * api.ppm.value,
    button: 0, pointerId: 1, preventDefault() {}, ...extra,
  });
  return { api, props, events, element, container, pointer, window: sandbox.window, resize: () => resize(),
    dispose() { cleanup.forEach((callback) => callback()); scope.stop(); },
  };
}

const buffer = (overrides = {}) => ({
  id: 'component-1', type: 'buffer', name: '缓冲区', icon: 'buffer.svg', index: 1,
  x: 10, y: 10, width: 3, height: 3, ...overrides,
  loadPoint: overrides.loadPoint ?? {x: 0, y: 0},
  unloadPoint: overrides.unloadPoint ?? {x: 0, y: 0},
});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('warehouse plan reflects every row and depth and rotates its dashed rail with the racks', () => {
  const {getWarehouseLayout} = warehouseUtils;
  const vertical = getWarehouseLayout({warehouseSettings: {depth: 2}});
  near(vertical.height, 24);
  near(vertical.width, 4.7);
  assert.equal(vertical.racks.length, 2);
  for (const rack of vertical.racks) assert.deepEqual([rack.xCells, rack.yCells], [2, 20]);
  near(vertical.track.start.x, vertical.width / 2);
  const horizontal = getWarehouseLayout({warehouseSettings: {direction: 'x', depth: 2, trackPosition: 'left'}});
  for (const rack of horizontal.racks) assert.deepEqual([rack.xCells, rack.yCells], [20, 2]);
  near(horizontal.track.start.y, horizontal.height);
  near(horizontal.track.end.x, 24);
  assert.equal(getWarehouseLayout({warehouseSettings: {rows: 1}}).racks.length, 1);
  assert.equal(getWarehouseLayout({warehouseSettings: {levels: 50, unitHeight: 3}}).height, 24);
  assert.equal(warehouseUtils.getWarehouseSettings({warehouseSettings: {depth: 6, rowSpacing: 0.4}}).depth, 1);

  const strokes = [];
  const ctx = new Proxy({
    setLineDash(dash) { this.dash = dash; },
    stroke() { strokes.push({color: this.strokeStyle, width: this.lineWidth, dash: this.dash}); },
  }, {get: (target, key) => target[key] ?? (() => {})});
  warehouseDrawing.drawWarehousePlan(ctx, horizontal, {left: 0, top: 0, scale: 10});
  assert.equal(strokes.at(-1).color, agvGeometry.AGV_PATH_COLOR);
  assert.equal(strokes.at(-1).width, agvGeometry.AGV_PATH_STROKE_WIDTH);
  assert.equal(strokes.at(-1).dash.length, 2);
});

test('warehouse settings use rack footprints and support undo', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleComponentPlaced, openComponentProperties, stageComponentProperties, applyComponentProperties, undoCanvasEdit');
  const item = {id: 'warehouse', type: 'warehouse', x: -1.55, y: -12, ...warehouseUtils.DEFAULT_WAREHOUSE_SIZE};
  workspace.handleComponentPlaced(item);
  const warehouseFootprint = componentCollision.getCollisionFootprint(item);
  const insideAisle = componentCollision.getCollisionFootprint(buffer({x: -0.25, y: 0, width: 0.5, height: 0.5}));
  const insideRack = componentCollision.getCollisionFootprint(buffer({x: -1.5, y: 0, width: 0.5, height: 0.5}));
  assert.equal(componentCollision.footprintsOverlap(warehouseFootprint, insideAisle), false);
  assert.equal(componentCollision.footprintsOverlap(warehouseFootprint, insideRack), true);

  workspace.openComponentProperties(item.id);
  workspace.stageComponentProperties({id: item.id, warehouseSettings: {direction: 'x'}});
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(item.warehouseSettings.direction, 'x');
  near(stations.getComponentFootprint(item).width, 24);
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value[0].warehouseSettings.direction, 'y');
});

test('warehouse nodes accept AGV routes at both track ends and stay attached when the rack turns', async t => {
  const warehouse = {id: 'rack', type: 'warehouse', name: '立体仓库', index: 1, x: 0, y: 0,
    warehouseSettings: {direction: 'x', columns: 4}};
  const [start, end] = warehouseUtils.getWarehouseTrackPoints(warehouse);
  const station = {id: 'junction', type: 'node', name: '路径节点', index: 1, x: -2, y: start.y};
  const c = createCanvas([warehouse, station]);
  t.after(() => c.dispose());
  for (const point of [start, end]) assert.equal(c.api.findConnectionPort(point), null);
  const conveyor = {type: 'connectionLine', fromId: station.id, toId: warehouse.id};
  assert.equal(connectionGeometry.getConnectionGeometry(conveyor, c.props.placedComponents), null);
  c.props.activeControl = {type: 'AGVpath'};
  await vue.nextTick();
  await c.api.handleMouseDown(c.pointer(station.x, station.y));
  await c.api.handleMouseDown(c.pointer(start.x, start.y));
  const path = c.props.placedComponents.at(-1);
  assert.equal(path.toPort, 'warehouseStart');
  assert.match(path.toName, /仓库节点1/);
  const {getAgvNetwork, getAgvEndpointId, getShortestAgvRoutes, getShortestAgvPath, getWarehouseTrackId} = agvNetworkUtils;
  const network = getAgvNetwork(c.props.placedComponents);
  const endId = getAgvEndpointId(warehouse.id, 'warehouseEnd');
  const routes = getShortestAgvRoutes(network);
  assert.equal(getShortestAgvPath(routes, station.id, endId).join(','), [path.id, getWarehouseTrackId(warehouse.id)].join(','));
  assert.equal(network.outgoing.get(endId)[0].toId, getAgvEndpointId(warehouse.id, 'warehouseStart'));
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value = c.props.placedComponents;
  workspace.handleUpdateComponentProperties({id: warehouse.id, warehouseSettings: {direction: 'y'}});
  const [newStart] = warehouseUtils.getWarehouseTrackPoints(warehouse);
  near(path.nodes.at(-1).x, newStart.x);
  near(path.nodes.at(-1).y, newStart.y);
  assert.equal(path.toPort, 'warehouseStart');
});

test('AGV warehouse transfers assign addresses, stack within capacity, and expose each selected floor', () => {
  const w = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleComponentPlaced, handleUpdateComponentProperties, transferAgvWarehouseWorkpiece, openComponentProperties, stageComponentProperties, applyComponentProperties');
  const item = {id: 'rack', type: 'warehouse', x: 0, y: 0, warehouseSettings: {columns: 2, depth: 2, cellCapacity: 2}};
  w.handleComponentPlaced(item);
  const transfer = fields => w.transferAgvWarehouseWorkpiece({warehouseId: item.id, portKey: 'warehouseStart', ...fields});
  const deposit = (id, address) => transfer({workpiece: {id}, address});
  const address = {level: 2, row: 2, depth: 2, column: 2};
  assert.match(transfer({portKey: 'loadPoint', workpiece: {id: 'wrong'}}).error, /仓库节点/);
  assert.equal(deposit('bottom').location.level, 1);
  assert.equal(deposit('upper-1', address).location.stack, 1);
  assert.equal(deposit('upper-2', address).location.stack, 2);
  assert.match(deposit('upper-3', address).error, /已满/);
  assert.match(deposit('upper-2', {...address, column: 1}).error, /已在仓库/);
  assert.match(deposit('out-of-range', {...address, depth: 3}).error, /超出范围/);
  assert.equal(warehouseUtils.getVisibleWarehouseStock(item)[0].level, 1);
  w.handleUpdateComponentProperties({id: item.id, warehouseSettings: {displayLevel: 2}});
  const [visible] = warehouseUtils.getVisibleWarehouseStock(item);
  assert.equal(visible.count, 2);
  const layout = warehouseUtils.getWarehouseLayout(item);
  const rack = layout.racks[1];
  const hit = warehouseUtils.getWarehouseCellAt(item, {x: item.x + rack.x + .1, y: item.y + rack.y + 1.3});
  assert.deepEqual(JSON.parse(JSON.stringify(hit)), {...address, count: 2, capacity: 2});
  w.openComponentProperties(item.id);
  w.stageComponentProperties({id: item.id, warehouseSettings: {levels: 1}});
  assert.match(w.applyComponentProperties().error, /在库工件/);
  w.handleUpdateComponentProperties({id: item.id, warehouseSettings: {cellCapacity: 1}});
  assert.equal(item.warehouseSettings.cellCapacity, 2);
  assert.match(transfer({workpieceId: 'upper-1'}).error, /先取出/);
  assert.equal(transfer({workpieceId: 'upper-2', portKey: 'warehouseEnd'}).location.stack, 2);
  assert.equal(transfer({workpieceId: 'upper-1'}).workpiece.id, 'upper-1');
  assert.equal(w.applyComponentProperties().error, undefined);
  assert.equal(item.warehouseSettings.displayLevel, 1);
  assert.equal(item.warehouseStock.length, 1);
});

test('AGV configuration is unique and saves one vehicle per eligible parking station', () => {
  const workspace = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.name},
    'placedComponents, handleComponentPlaced, openComponentProperties, stageComponentProperties, applyComponentProperties, handleRemoveComponent, undoCanvasEdit, logs');
  const config = {id: 'fleet', type: 'AGVconfiguration', name: 'AGV系统', index: 1, x: -8, y: 0, width: 3, height: 3};
  workspace.handleComponentPlaced(config);
  workspace.handleComponentPlaced({...config, id: 'duplicate', x: -14});
  assert.equal(workspace.placedComponents.value.length, 1);
  assert.match(workspace.logs.value.at(-1), /只能有一个 AGV 系统/);

  const station = {id: 'park', type: 'node', stationType: 'parking', name: '停靠站点', index: 1, x: 0, y: 0, width: 3, height: 3};
  workspace.handleComponentPlaced(station);
  workspace.openComponentProperties(config.id);
  const row = agvConfigurationUtils.createAgvRow(station.id);
  assert.equal(agvConfigurationUtils.getAgvRowsError([agvConfigurationUtils.createAgvRow()], []), '');
  const stations = [station, {...station, id: 'park2'}];
  const fleet = {...row, stationIds: ['park', 'park2'], count: 2};
  const validate = rows => agvConfigurationUtils.getAgvRowsError(rows, stations);
  assert.equal(validate([fleet]), '');
  assert.match(validate([{...fleet, count: 1}]), /已分配/);
  assert.match(validate([{...fleet, count: 1.5}]), /正整数/);
  assert.match(validate([fleet, {...row, agvType: 'AGV2'}]), /已被选用/);
  assert.equal(row.count, 1);
  assert.deepEqual([row.emptyAcceleration, row.loadedAcceleration], [0, 0]);
  assert.deepEqual([row.loadTime, row.unloadTime], [0, 0]);
  workspace.stageComponentProperties({id: config.id, agvRows: [row, row]});
  assert.match(workspace.applyComponentProperties().error, /停靠站点已被选用/);
  workspace.stageComponentProperties({id: config.id, agvRows: [{...row, length: 4000}]});
  assert.match(workspace.applyComponentProperties().error, /放不下一辆 AGV/);
  workspace.stageComponentProperties({id: config.id, agvRows: [{...row, loadTime: -1}]});
  assert.match(workspace.applyComponentProperties().error, /装载时间参数无效/);
  workspace.stageComponentProperties({id: config.id, agvRows: [{...row, unloadTime: {distribution: 'normal', parameters: [20, 0]}}]});
  assert.match(workspace.applyComponentProperties().error, /卸载时间参数无效/);
  workspace.stageComponentProperties({id: config.id, agvRows: [{...row, emptyAcceleration: -1}]});
  assert.match(workspace.applyComponentProperties().error, /加速度都须大于或等于 0/);
  const {loadTime, unloadTime, emptyAcceleration, loadedAcceleration, ...legacyRow} = row;
  workspace.stageComponentProperties({id: config.id, agvRows: [{...legacyRow, agvType: ' AGV-A ', count: 8, unloadTime: 2.5}]});
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(config.agvRows[0].count, 8);
  assert.equal(config.agvRows[0].agvType, 'AGV-A');
  assert.deepEqual([config.agvRows[0].emptyAcceleration, config.agvRows[0].loadedAcceleration], [0, 0]);
  assert.deepEqual([config.agvRows[0].loadTime, config.agvRows[0].unloadTime], [0, 2.5]);
  workspace.stageComponentProperties({id: config.id, agvRows: [{...config.agvRows[0], emptyAcceleration: 1.2,
    loadedAcceleration: 0.8, loadTime: {distribution: 'uniform', parameters: [1, 3]}}]});
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.deepEqual([config.agvRows[0].emptyAcceleration, config.agvRows[0].loadedAcceleration], [1.2, 0.8]);
  assert.equal(config.agvRows[0].loadTime.distribution, 'uniform');
  assert.equal(config.agvRows[0].loadTime.parameters.join(', '), '1, 3');
  assert.equal(config.agvRows[0].unloadTime, 2.5);
  workspace.handleRemoveComponent(station.id);
  assert.equal(config.agvRows[0].stationIds.length, 0);
  assert.equal(config.agvRows[0].agvType, 'AGV-A');
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value.find(item => item.id === config.id).agvRows[0].stationIds[0], station.id);
});

test('group selection, movement, drill-down, tree, split and undo exclude paths and stations', async t => {
  const w = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.name},
    'placedComponents,handleSelectComponents,selectedIds,selectedGroup,applyGroupAction,renameGroup,undoCanvasEdit,handleRemoveComponent,openGroupMenu,groupMenu,selectTreeMember,handleSelectComponent,designCanvas,pasteComponents');
  const items = w.placedComponents.value;
  items.push(buffer({id: 'a', x: -6, y: -3}), buffer({id: 'b', x: 2, y: 2, type: 'workstation'}),
    {id: 'p', type: 'node', stationType: 'parking', x: 15, y: 15}, {id: 'l', type: 'connectionLine', fromId: 'a', toId: 'b'});
  w.handleSelectComponents(['a', 'b', 'l', 'p']);
  w.openGroupMenu({clientX: 20, clientY: 30});
  assert.equal(w.groupMenu.value.x, 20);
  w.applyGroupAction();
  assert.equal(w.groupMenu.value, null);
  assert.deepEqual([...w.selectedIds.value], ['a', 'b']);
  assert.equal(items[2].groupId, undefined);
  assert.equal(items[3].groupId, undefined);
  w.renameGroup({value: '设备组 A'});
  const sidebar = loadComponent('ResourceSidebar', {
    menuControls, tabList: [], defineProps: () => ({placedComponents: items}),
  }, 'treeData');
  const branch = sidebar.treeData.value[0];
  assert.equal(branch.name, '组群');
  assert.equal(branch.types[0].name, '设备组 A');
  assert.equal(branch.types[0].instances.length, 2);
  w.selectTreeMember('b');
  assert.deepEqual([...w.selectedIds.value], ['b']);
  w.handleSelectComponent(null);
  w.selectTreeMember('a');
  assert.deepEqual([...w.selectedIds.value], ['a', 'b']);
  const c = createCanvas(items.slice(0, 2));
  t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(-5, -2));
  c.api.handleMouseUp();
  assert.deepEqual(c.props.selectedIds.slice(), ['a', 'b']);
  c.api.handleCanvasContextMenu({preventDefault() {}, clientX: 25, clientY: 30});
  assert.equal(c.events.at(-1).type, 'group-menu');
  await c.api.handleMouseDown(c.pointer(-5, -2));
  c.api.handleMouseMove(c.pointer(-4, -2, {altKey: true}));
  c.api.handleMouseUp();
  near(items[0].x, -5);
  near(items[1].x, 3);
  await c.api.handleMouseDown(c.pointer(4, 3));
  c.api.handleMouseUp();
  assert.deepEqual([...c.props.selectedIds], ['b']);
  w.applyGroupAction();
  assert.equal(items[0].groupId, undefined);
  w.undoCanvasEdit();
  assert.equal(w.selectedGroup.value.name, '设备组 A');
  w.designCanvas.value = {finishCanvasDrag() {}, prepareCopies: c.api.prepareCopies, revealCopies() {}};
  w.pasteComponents(JSON.stringify(w.selectedGroup.value.members));
  assert.equal(groupUtils.componentGroups(w.placedComponents.value).size, 2);
  assert.notEqual(w.selectedGroup.value.id, w.placedComponents.value[0].groupId);
  w.handleRemoveComponent('a');
  assert.equal(w.placedComponents.value[0].groupId, undefined);
});

function flowFixture() {
  const source = buffer({id: 'in', type: 'systemInput', x: -12, y: 0, agvPortsEnabled: true, conveyorPortsEnabled: true,
    inputRuleRows: [{partType: 'A'}, {partType: 'B'}]});
  const equipment = ['a','b','c'].map((id,i) => buffer({id, type: 'workstation', x: 0, y: i*6, groupId: 'g',
    name: '设备' + id, groupName: '设备组', agvPortsEnabled: true, conveyorPortsEnabled: true}));
  const output = buffer({id: 'out', type: 'systemOutput', x: 12, y: 0, conveyorPortsEnabled: true});
  const belt = (fromId, toId) => ({id: fromId + toId, type: 'connectionLine', fromId, toId});
  const node = {type: 'node', id: 'n', x: -4, y: 0};
  const first = {id: 'p1', type: 'AGVpath', fromId: 'in', fromPort: 'agvUnloadPoint', toId: 'n',
    travelDirection: 'forward', nodes: [{x: -10, y: 0}, {x: -4, y: 0}]};
  const last = {id: 'p2', type: 'AGVpath', fromId: 'b', fromPort: 'agvLoadPoint', toId: 'n',
    travelDirection: 'reverse', nodes: [{x: 0, y: 6}, {x: -4, y: 0}]};
  return [source, ...equipment, output, belt('in','a'), belt('a','out'), belt('b','out'), node, first, last];
}

function branchingFlowFixture() {
  return [...flowFixture(), buffer({type: 'systemOutput', id: 'out2', x: 12, y: 6, conveyorPortsEnabled: true}),
    ...['a', 'b'].map(fromId => ({type: 'connectionLine', id: fromId + 'out2', fromId, toId: 'out2'}))];
}

test('only actual branches accept constraints, even when transfers use multiple paths', () => {
  const model = flowFixture();
  const part = registryApi.partOptions(model)[0];
  const sources = () => Array.from(flowUtils.flowSources(flowUtils.buildFlowNetwork(model), part), scope => scope.id);
  assert.deepEqual(sources(), ['in']);
  model.at(-1).travelDirection = 'forward';
  // 输入到 a 再到输出是单链，后续可达的输出不构成第二个直接下游。
  assert.deepEqual(sources(), []);
  model.at(-1).travelDirection = 'reverse';
  model.at(-1).fromId = 'a';
  assert.deepEqual(sources(), [], 'conveyor and AGV to the same destination count once');
  model.push({id: 'double', type: 'connectionLine', fromId: 'in', toId: 'a'});
  assert.deepEqual(sources(), []);
  const net = flowUtils.buildFlowNetwork(model);
  assert.deepEqual(Array.from(flowUtils.flowDestinations(net, 'in', [
    {sourceId: 'in', mode: 'deny', targetIds: ['a']},
  ]).allowed, target => target.id), ['a']);
  model.push({id: 'other', type: 'connectionLine', fromId: 'in', toId: 'b'});
  assert.deepEqual(sources(), ['in']);
  model[0].unloadPointEnabled = false;
  assert.deepEqual(sources(), [], 'one AGV destination needs no configuration');
  model.push({...model.find(item => item.id === 'p2'), id: 'second-agv', fromId: 'b'});
  assert.deepEqual(sources(), ['in']);
});

test('flow sources require both a branch and a matching output type on the same group member', () => {
  const model = branchingFlowFixture();
  const byId = id => model.find(item => item.id === id);
  Object.assign(byId('a'), {type: 'assemblyWorkstation', assemblyRows: [
    {partType: ' C ', components: [{partType: 'A'}, {partType: 'B'}]},
  ]});
  Object.assign(byId('b'), {type: 'disassemblyWorkstation', disassemblyRows: [
    {partType: 'C', outputs: [{partType: 'A'}, {partType: ' B '}]},
  ]});
  Object.assign(byId('c'), {type: 'assemblyWorkstation', assemblyRows: [{partType: 'D'}]});
  model.push({...byId('out2'), id: 'out3', y: 12},
    {type: 'connectionLine', fromId: 'c', toId: 'out3'});
  byId('bout2').toId = 'out3';
  const item = vue.reactive({id: 'sheet', processFlows: []});
  const ui = loadComponent('ProcessFlowProperties', {
    defineProps: () => ({item, components: model}),
    defineEmits: () => (_, changes) => Object.assign(item, changes),
  }, 'sources,rows,selectedType,add,changeSource,nextSource');
  const ids = entries => Array.from(entries, entry => entry.id);
  assert.deepEqual(ids(ui.sources.value), []);
  for (const type of ['A', 'B', 'C']) {
    ui.selectedType.value = type;
    const assembled = type === 'C';
    assert.deepEqual(ids(ui.sources.value), assembled ? ['g', 'a'] : ['g', 'in', 'b']);
    assert.deepEqual(ids(ui.sources.value[0].members), [assembled ? 'a' : 'b']);
    ui.add();
    assert.equal(ui.rows.value[0].sourceId, assembled ? 'a' : 'in');
    ui.changeSource(0, 'g');
    assert.deepEqual(ids(ui.rows.value[0].options), ['out', assembled ? 'out2' : 'out3']);
  }
  ui.selectedType.value = 'D';
  assert.deepEqual(ids(ui.sources.value), [], 'only c produces D and it has just one successor');
  assert.equal(ui.nextSource.value, undefined);
  const plan = (partType, sourceId, target) => [{partType, rule: 'random', rows: [{sourceId, targetIds: [target]}]}];
  assert.match(flowUtils.flowError(plan('A', 'a', 'out'), model), /无法流出/);
  assert.match(flowUtils.flowError(plan('C', 'b', 'out'), model), /无法流出/);
  assert.match(flowUtils.flowError(plan('C', 'g', 'out3'), model), /紧后控件/);
  assert.equal(flowUtils.flowError(plan('C', 'g', 'out2'), model), '');
  model.push({type: 'processSheet', processFlows: [...plan('C', 'g', 'out2'), ...plan('B', 'g', 'out3')]});
  flowUtils.expandFlowGroup(model, 'g');
  assert.deepEqual(Array.from(model.at(-1).processFlows, flow => flow.rows.map(row => row.sourceId).join()), ['a', 'b']);
});

test('Part2 from input 2 only branches at station 5 and reaches stations 6 to 9 through path nodes', () => {
  const model = require('./twoLineScene.cjs')();
  const item = vue.reactive({id: 'sheet', processFlows: []});
  const components = vue.reactive(model);
  const ui = loadComponent('ProcessFlowProperties', {
    defineProps: () => ({item, components}),
    defineEmits: () => (_, changes) => Object.assign(item, changes),
  }, 'sources,rows,selectedType,add,changeSource,nextSource');
  const ids = entries => Array.from(entries, entry => entry.id);
  ui.selectedType.value = 'Part2';
  assert.deepEqual(ids(ui.sources.value), ['s5']);
  ui.add();
  assert.equal(ui.rows.value[0].sourceId, 's5');
  assert.deepEqual(ids(ui.rows.value[0].options), ['s6', 's7', 's8', 's9']);
  ui.selectedType.value = 'Part1';
  assert.deepEqual(ids(ui.sources.value), ['s3', 's4']);
  ui.add();
  assert.deepEqual(ids(ui.rows.value[0].options), ['s1', 's2']);
  ui.changeSource(0, 's4');
  assert.deepEqual(ids(ui.rows.value[0].options), ['out1', 'out2']);
  ui.selectedType.value = 'Part2';
  assert.deepEqual(ids(ui.sources.value), ['s5']);
  assert.equal(ui.rows.value[0].sourceId, 's5');
  assert.deepEqual(ids(ui.rows.value[0].options), ['s6', 's7', 's8', 's9']);
  const upperRules = components.find(control => control.id === 'in1').inputRuleRows;
  upperRules.push({partType: 'Part2', relativeWeight: 10});
  assert.deepEqual(ids(ui.sources.value), ['s3', 's4', 's5']);
  upperRules[1].relativeWeight = 0;
  assert.deepEqual(ids(ui.sources.value), ['s5']);
  const invalid = [{partType: 'Part2', rule: 'random', rows: [{sourceId: 's3', targetIds: ['s1']}]}];
  assert.match(flowUtils.flowError(invalid, components), /无法流出/);
  components.find(edge => edge.id === 'j1j2').travelDirection = 'reverse';
  assert.deepEqual(ids(ui.rows.value[0].options), ['s6', 's7']);
  components.find(edge => edge.id === 'in2s5').travelDirection = 'reverse';
  assert.deepEqual(ids(ui.sources.value), []);
  assert.equal(ui.nextSource.value, undefined);
  const plan = [{partType: 'Part2', rule: 'random', rows: [{sourceId: 's5', targetIds: ['s6']}]}];
  assert.match(flowUtils.flowError(plan, components), /无法流出/);
  components.find(edge => edge.id === 'in2s5').travelDirection = 'bidirectional';
  assert.deepEqual(ids(ui.sources.value), ['s5']);
  assert.equal(flowUtils.flowError(plan, components), '');
});

test('flow sources keep connected devices and buffers but skip empty assembly and disassembly tables', () => {
  const model = branchingFlowFixture();
  const part = registryApi.partOptions(model)[0];
  const sources = () => Array.from(flowUtils.flowSources(flowUtils.buildFlowNetwork(model), part), scope => scope.id);
  model[1].type = 'assemblyWorkstation';
  model[2].type = 'disassemblyWorkstation';
  assert.deepEqual(sources(), ['in']);
  model[1].type = 'parallelWorkstation';
  model[2].type = 'buffer';
  assert.deepEqual(sources(), ['g', 'in', 'a', 'b']);
});

test('flow sources follow an unchanged part across single exits and cycles but stop at conversions', () => {
  const model = branchingFlowFixture();
  const [input, a, b] = model;
  input.inputRuleRows = [{partType: 'raw'}];
  a.type = 'buffer';
  b.type = 'parallelWorkstation';
  const feeder = buffer({id: 'feed', type: 'workstation', x: -6, y: 0, conveyorPortsEnabled: true});
  model.push(feeder, {type: 'connectionLine', fromId: 'feed', toId: 'a'},
    {type: 'connectionLine', fromId: 'a', toId: 'feed'},
    {type: 'connectionLine', fromId: 'b', toId: 'c'},
    {type: 'connectionLine', fromId: 'c', toId: 'b'});
  model.find(line => line.id === 'ina').toId = 'feed';
  model.find(line => line.id === 'p2').travelDirection = 'forward';
  const group = type => {
    const part = registryApi.partOptions(model).find(entry => entry.partType === type);
    const sources = flowUtils.flowSources(flowUtils.buildFlowNetwork(model), part);
    return Array.from(sources.find(scope => scope.id === 'g')?.members ?? [], item => item.id);
  };
  assert.deepEqual(group('raw'), ['a'], 'a separate cycle cannot supply the same part');
  feeder.type = 'assemblyWorkstation';
  feeder.assemblyRows = [{partType: 'product', components: [{partType: 'raw'}]}];
  assert.deepEqual(group('raw'), []);
  assert.deepEqual(group('product'), ['a']);
  feeder.type = 'disassemblyWorkstation';
  feeder.disassemblyRows = [{partType: 'raw', outputs: [{partType: 'piece'}]}];
  assert.deepEqual(group('raw'), []);
  assert.deepEqual(group('piece'), ['a']);
});

test('process flow respects directed AGV segments, disabled ports, groups and conveyor direction', () => {
  const model = flowFixture();
  const {buildFlowNetwork,flowCandidates,flowError} = flowUtils;
  const targets = () => flowCandidates(buildFlowNetwork(model), 'in', ['g','a']);
  const initial = targets();
  assert.deepEqual(Array.from(initial, entry => [entry.item.id, ...entry.methods]), [['a','传送带'],['b','AGV']]);
  const flows = [{partType: 'A', rule: 'random', rows: [
    {sourceId: 'in', targetIds: ['g']},
  ]}];
  assert.equal(flowError(flows, model), '');
  assert.equal(flowCandidates(buildFlowNetwork(model), 'out', ['g']).length, 0);
  model.push({id: 'also-belt', type: 'connectionLine', fromId: 'in', toId: 'b'});
  const dual = targets();
  assert.equal(dual.length, 2);
  assert.deepEqual([...dual[1].methods], ['传送带', 'AGV']);
  model.pop();
  model.at(-1).travelDirection = 'forward';
  assert.equal(targets().length, 1);
  flows[0].rows[0].targetIds = ['b'];
  assert.match(flowError(flows, model), /紧后控件不足两个/);
  model.at(-1).travelDirection = 'bidirectional';
  assert.equal(flowError(flows, model), '');
  model[2].agvLoadPointEnabled = false;
  assert.equal(targets().length, 1);
  model[0].unloadPointEnabled = false;
  assert.equal(targets().length, 0);
});

test('flow targets stop at the next control for belts, AGV transfers and cycles', () => {
  const {buildFlowNetwork, flowTargets, flowDestinations, flowError} = flowUtils;
  const model = flowFixture();
  const next = id => Array.from(flowDestinations(buildFlowNetwork(model), id).allowed, entry => entry.id);
  const options = () => {
    const network = buildFlowNetwork(model);
    return flowTargets(network, network.scopes.get('in'));
  };
  assert.deepEqual(next('in'), ['a', 'b']);
  assert.deepEqual(next('a'), ['out']);
  assert.deepEqual(next('b'), ['out']);
  assert.deepEqual(next('out'), []);
  assert.deepEqual(Array.from(options(), entry => entry.id), ['g', 'a', 'b']);
  const row = {sourceId: 'in', mode: 'only', targetIds: ['out']};
  const plan = [{partType: 'A', rule: 'nearest', rows: [row]}];
  assert.match(flowError(plan, model), /紧后控件/);
  model.splice(model.findIndex(item => item.id === 'aout'), 1);
  assert.deepEqual(next('in'), ['a', 'b'], 'an AGV trip followed by a belt is two operations');
  assert.match(flowError(plan, model), /紧后控件/);
  const path = model.find(item => item.id === 'p2');
  path.travelDirection = 'forward';
  assert.deepEqual(next('in'), ['a']);
  assert.match(flowError(plan, model), /紧后控件不足两个/);
  path.travelDirection = 'bidirectional';
  model.push({type: 'connectionLine', fromId: 'b', toId: 'a'}, {type: 'connectionLine', fromId: 'a', toId: 'b'});
  assert.deepEqual(next('a'), ['b']);
  assert.deepEqual(next('b'), ['out', 'a']);
  assert.deepEqual(next('in'), ['a', 'b']);
});

test('AGV routes may cross stations but stop at the first production port even when shared', () => {
  const model = flowFixture();
  const b = model.find(item => item.id === 'b');
  b.agvLoadPoint = b.agvUnloadPoint = {x: 0, y: 0};
  const path = model.find(item => item.id === 'p2');
  path.toId = 'n2';
  model.push({type: 'node', id: 'n2', x: -3, y: 4},
    {id: 'bridge', type: 'AGVpath', fromId: 'n', toId: 'n2', travelDirection: 'forward',
      nodes: [{x: -4, y: 0}, {x: -3, y: 4}]},
    {id: 'p3', type: 'AGVpath', fromId: 'b', fromPort: 'agvUnloadPoint', toId: 'c', toPort: 'agvLoadPoint',
      travelDirection: 'forward', nodes: [{x: 0, y: 6}, {x: 0, y: 12}]});
  const network = flowUtils.buildFlowNetwork(model);
  assert.deepEqual([...network.routes.get('in').keys()], ['a', 'b']);
  assert.deepEqual([...network.routes.get('b').keys()], ['out', 'c']);
  const group = flowUtils.flowTargets(network, network.scopes.get('in')).find(target => target.id === 'g');
  assert.deepEqual([...group.reachable], ['a', 'b']);
  model.find(item => item.id === 'bridge').travelDirection = 'reverse';
  assert.deepEqual([...flowUtils.buildFlowNetwork(model).routes.get('in').keys()], ['a']);
});

test('a rule can be saved, reopened and kept after clearing all constraints', () => {
  const w = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.name},
    'placedComponents,openComponentProperties,closeComponentProperties,componentPropertiesDraft,componentPropertiesComponents,stageComponentProperties,applyComponentProperties');
  w.placedComponents.value.push(...flowFixture(), buffer({id: 'sheet', type: 'processSheet', x: 25}));
  w.openComponentProperties('sheet');
  const ui = loadComponent('ProcessFlowProperties', {
    defineProps: () => ({get item() {return w.componentPropertiesDraft.value;}, get components() {return w.componentPropertiesComponents.value;}}),
    defineEmits: () => (_, changes) => w.stageComponentProperties({id: 'sheet', ...changes}),
  }, 'flow,update,add,patch,remove,selectedType');
  assert.equal(ui.flow.value.rows.length, 0);
  ui.selectedType.value = 'A';
  assert.equal(ui.flow.value.rows.length, 0);
  ui.update({rule: 'preferAgv'});
  assert.equal(w.applyComponentProperties().error, undefined);
  w.closeComponentProperties();
  w.openComponentProperties('sheet');
  assert.equal(ui.flow.value.rule, 'preferAgv');
  assert.equal(ui.flow.value.rows.length, 0);
  ui.add();
  ui.patch(0, {targetIds: ['a']});
  assert.deepEqual([...ui.flow.value.rows[0].targetIds], ['a']);
  ui.remove(0);
  assert.equal(ui.flow.value.rows.length, 0);
  assert.equal(ui.flow.value.rule, 'preferAgv');
  ui.selectedType.value = 'B';
  assert.equal(ui.flow.value.rule, 'roundRobin');
});

test('flow constraints restrict each origin independently, with exclusions taking precedence', () => {
  const model = branchingFlowFixture();
  const network = flowUtils.buildFlowNetwork(model);
  const from = (source, ...rows) => flowUtils.flowDestinations(network, source, rows);
  const ids = candidates => Array.from(candidates, entry => entry.id);
  const legacy = {sourceId: 'in', targetIds: ['a']};
  const groupOnly = {sourceId: 'in', mode: 'only', targetIds: ['g']};
  const deny = {sourceId: 'in', mode: 'deny', targetIds: ['b']};
  const groupBan = {sourceId: 'g', mode: 'deny', targetIds: ['out']};
  assert.deepEqual(ids(from('in').allowed), ['a', 'b']);
  assert.deepEqual(ids(from('in', legacy).allowed), ['a']);
  assert.equal(from('in', legacy).excluded[0].reason, '不在指定范围内');
  assert.deepEqual(ids(from('in', deny, groupOnly).allowed), ['a']);
  assert.deepEqual(ids(from('in', groupOnly, deny).excluded), ['b']);
  assert.equal(from('in', deny).excluded[0].reason, '禁止前往');
  assert.deepEqual(ids(from('in', {...deny, targetIds: ['g']}).allowed), []);
  assert.deepEqual(ids(from('a', groupBan).allowed), ['out2']);
  assert.deepEqual(ids(from('b', groupBan).allowed), ['out2']);
  assert.deepEqual(ids(from('in', groupBan).allowed), ['a', 'b']);
  const flow = {partType: 'A', rule: 'roundRobin', rows: [groupOnly, deny, groupBan]};
  assert.equal(flowUtils.flowError([flow], model), '');
  assert.match(flowUtils.flowError([{...flow, rows: [legacy, groupOnly]}], model), /重复/);
  model.push({type: 'processSheet', processFlows: [flow]});
  flowUtils.expandFlowGroup(model, 'g');
  const expanded = model.at(-1).processFlows[0].rows;
  assert.deepEqual(ids(from('in', ...expanded).allowed), ['a']);
  assert.deepEqual(ids(from('a', ...expanded).allowed), ['out2']);
});

test('target menu opens under its field, filters groups and stays open while selecting', () => {
  const events = [];
  const listeners = new Map();
  let mount, cleanup, focused;
  const anchor = {
    getBoundingClientRect: () => ({left: 300, width: 310, top: 120, bottom: 152}),
    focus: () => {focused = 'anchor';}, contains: target => target === anchor,
  };
  const a = {id: 'a'}, b = {id: 'b'};
  const row = {targetIds: [], options: [
    {id: 'g', label: '设备组', members: [a, b]}, {id: 'a', label: '设备 A', members: [a]},
    {id: 'b', label: '设备 B', members: [b]}, {id: 'out', label: '出口', members: [{id: 'out'}]},
  ]};
  const ui = loadComponent('FlowTargetMenu', {
    defineProps: () => ({row, anchor}), defineEmits: () => (...args) => events.push(args),
    onMounted: fn => {mount = fn;}, onBeforeUnmount: fn => {cleanup = fn;},
    window: {innerWidth: 1000, innerHeight: 700,
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type, fn) => {if (listeners.get(type) === fn) listeners.delete(type);}},
  }, 'keyword,filtered,selectAll,position,finish,search,menu');
  ui.search.value = {focus: () => {focused = 'search';}};
  ui.menu.value = {contains: target => target === ui.search.value};
  mount();
  assert.equal(focused, 'search');
  assert.equal(ui.position.value.left, '300px');
  assert.equal(ui.position.value.width, '310px');
  assert.equal(ui.position.value.top, '156px');
  listeners.get('pointerdown')({target: ui.search.value});
  listeners.get('scroll')({target: ui.search.value});
  assert.equal(events.length, 0);
  ui.selectAll();
  assert.deepEqual([...events.pop()[1]], ['g', 'out']);
  row.targetIds = ['g', 'out'];
  ui.keyword.value = ' 设备 b ';
  assert.equal(ui.filtered.value.length, 1);
  ui.selectAll();
  assert.deepEqual([...events.pop()[1]], ['b', 'out']);
  listeners.get('pointerdown')({target: {}});
  assert.deepEqual(events.pop(), ['close']);
  ui.finish();
  assert.equal(focused, 'anchor');
  assert.deepEqual(events.pop(), ['close']);
  cleanup();
  assert.equal(listeners.size, 0);
});

test('process editor saves separate part rules, selects groups and undoes changes', () => {
  const w = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.name},
    'placedComponents,openComponentProperties,componentPropertiesDraft,componentPropertiesComponents,stageComponentProperties,applyComponentProperties,undoCanvasEdit');
  w.placedComponents.value.push(...branchingFlowFixture(), buffer({id: 'sheet', type: 'processSheet', x: 25}));
  w.openComponentProperties('sheet');
  const props = {get item() {return w.componentPropertiesDraft.value;}, get components() {return w.componentPropertiesComponents.value;}};
  const ui = loadComponent('ProcessFlowProperties', {
    getComponentLabel: item => item.name, defineProps: () => props,
    defineEmits: () => (_, changes) => w.stageComponentProperties({id: 'sheet', ...changes}),
  }, 'add,rows,toggle,selectedType,update,flow,patch,changeSource,remove,expanded,openTargets,closeTargets');
  ui.selectedType.value = 'A';
  ui.add();
  assert.equal(ui.expanded.value, -1);
  ui.openTargets(0, {});
  assert.equal(ui.expanded.value, 0);
  assert.equal(ui.rows.value[0].sourceId, 'in');
  assert.match(w.applyComponentProperties().error, /请选择目标/);
  const group = ui.rows.value[0].options.find(option => option.id === 'g');
  assert.equal(group.reachable.size, 2);
  ui.toggle(0, group, true);
  assert.equal(ui.expanded.value, 0);
  assert.match(ui.rows.value[0].names, /设备组/);
  ui.closeTargets();
  assert.equal(ui.expanded.value, -1);
  ui.add();
  ui.changeSource(1, 'in');
  assert.equal(ui.expanded.value, -1);
  assert.equal(ui.rows.value[1].mode, 'deny');
  ui.toggle(1, ui.rows.value[1].options.find(option => option.id === 'a'), true);
  const network = flowUtils.buildFlowNetwork(w.placedComponents.value);
  const allowed = () => flowUtils.flowDestinations(network, 'in', ui.flow.value.rows).allowed;
  assert.equal(allowed()[0].id, 'b');
  ui.remove(1);
  assert.equal(allowed().length, 2);
  ui.add();
  assert.equal(ui.rows.value[1].sourceId, 'g');
  ui.toggle(1, ui.rows.value[1].options.find(option => option.id === 'out'), true);
  ui.selectedType.value = 'B';
  for (const rule of flowUtils.FLOW_RULES) {
    ui.update({rule: rule.id});
    assert.equal(ui.flow.value.rule, rule.id);
  }
  ui.update({rule: 'custom', customRule: '按批次分配'});
  ui.add();
  ui.toggle(0, ui.rows.value[0].options.find(option => option.id === 'a'), true);
  ui.patch(0, {mode: 'deny'});
  assert.equal(allowed()[0].id, 'b');
  ui.selectedType.value = 'A';
  assert.equal(allowed().length, 2);
  assert.equal(ui.flow.value.rule, 'roundRobin');
  assert.equal(w.applyComponentProperties().error, undefined);
  const saved = w.placedComponents.value.at(-1).processFlows[1];
  assert.equal(saved.rows[0].mode, 'deny');
  assert.equal(saved.rule, 'custom');
  assert.equal(saved.customRule, '按批次分配');
  const split = JSON.parse(JSON.stringify(w.placedComponents.value));
  flowUtils.expandFlowGroup(split, 'g');
  groupUtils.detachGroup(split.filter(item => item.groupId === 'g'));
  const afterSplit = split.at(-1).processFlows;
  assert.equal(flowUtils.flowError(afterSplit, split), '');
  assert.deepEqual([...afterSplit[0].rows[0].targetIds], ['a', 'b']);
  assert.deepEqual(Array.from(afterSplit[0].rows, row => row.sourceId), ['in','a','b']);
  w.undoCanvasEdit();
  assert.equal(w.placedComponents.value.at(-1).processFlows, undefined);
});

test('the process sheet has a shaded rectangle and is unique when placed or pasted', async t => {
  const c = createCanvas();
  t.after(() => c.dispose());
  c.props.activeControl = menuControls.commonControl.find(item => item.type === 'processSheet');
  await c.api.handleMouseDown(c.pointer(0, 0));
  const [sheet] = c.props.placedComponents;
  assert.equal(sheet.type, 'processSheet');
  assert.equal(componentPorts.getComponentPorts(sheet).length, 0);
  const colors = [];
  const ctx = c.element.getContext('2d');
  ctx.fillRect = () => colors.push(ctx.fillStyle);
  c.api.drawGridNow();
  assert.ok(colors.includes('#e0f2fe'));

  c.api.handleMouseMove(c.pointer(6, 0));
  assert.equal(c.api.showCursor.value, false);
  await c.api.handleMouseDown(c.pointer(6, 0));
  assert.equal(c.props.placedComponents.length, 1);
  assert.match(c.events.at(-1).value, /只能有一个工序流转控件/);

  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced, designCanvas, pasteComponents, logs');
  workspace.handleComponentPlaced({...sheet});
  workspace.designCanvas.value = {finishCanvasDrag() {}, prepareCopies: c.api.prepareCopies, revealCopies() {}};
  workspace.pasteComponents(JSON.stringify([sheet]));
  assert.equal(workspace.placedComponents.value.length, 1);
  assert.match(workspace.logs.value.at(-1), /只能有一个工序流转控件/);
});

test('the AGV network includes enabled and shared ports and calculates shortest routes', () => {
  const station = {id: 'park', type: 'node', stationType: 'parking', x: 0, y: 0};
  const shared = buffer({id: 'shared', x: 3, agvPortsEnabled: true,
    agvLoadPoint: {x: 0, y: 0}, agvUnloadPoint: {x: 0, y: 0}});
  const partial = buffer({id: 'partial', x: 7, agvLoadPointEnabled: true, agvUnloadPointEnabled: false});
  const path1 = {id: 'first', type: 'AGVpath', fromId: 'park', toId: 'shared', toPort: 'agv',
    nodes: [{x: 0, y: 0}, {x: 4, y: 0}]};
  const path2 = {id: 'second', type: 'AGVpath', fromId: 'shared', fromPort: 'agv', toId: 'partial',
    toPort: 'agvLoadPoint', nodes: [{x: 4, y: 0}, {x: 8, y: 0}]};
  const {getAgvNetwork, getAgvEndpointId, getShortestAgvRoutes, getShortestAgvPath} = agvNetworkUtils;
  const network = getAgvNetwork([station, shared, partial, path1, path2]);
  const destination = getAgvEndpointId(partial.id, 'agvLoadPoint');
  assert.equal(network.endpoints.length, 3);
  assert.equal(getShortestAgvPath(getShortestAgvRoutes(network), station.id, destination).join(','), 'first,second');
});

test('pasting an AGV configuration remaps copied stations and routes and skips a duplicate configuration', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, designCanvas, pasteComponents, logs');
  const c = createCanvas();
  workspace.designCanvas.value = {finishCanvasDrag() {}, prepareCopies: c.api.prepareCopies, revealCopies() {}};
  workspace.placedComponents.value.push(buffer({id: 'component-1'}));
  const snapshot = JSON.stringify([
    {id: 'component-1', type: 'AGVconfiguration', index: 1, x: -8, y: 0, width: 3, height: 3,
      agvRows: [agvConfigurationUtils.createAgvRow('a')], agvCustomRoutes: [{name: 'route', fromId: 'a', toId: 'b', pathIds: ['p']}]},
    {id: 'a', type: 'node', stationType: 'parking', index: 1, x: 0, y: 0, width: 3, height: 3},
    {id: 'b', type: 'node', stationType: 'junction', index: 1, x: 5, y: 0, width: 3, height: 3},
    {id: 'p', type: 'AGVpath', index: 1, fromId: 'a', toId: 'b', nodes: [{x: 0, y: 0}, {x: 5, y: 0}]},
  ]);
  workspace.pasteComponents(snapshot);
  const [, configuration, station, , route] = workspace.placedComponents.value;
  assert.equal(configuration.agvRows[0].stationIds[0], station.id);
  assert.equal(configuration.agvCustomRoutes[0].fromId, station.id);
  assert.equal(configuration.agvCustomRoutes[0].pathIds[0], route.id);

  workspace.pasteComponents(snapshot);
  assert.equal(workspace.placedComponents.value.filter(item => item.type === 'AGVconfiguration').length, 1);
  assert.match(workspace.logs.value.at(-1), /只能有一个 AGV 系统/);
  c.dispose();
});

test('continuous placement repeats on left clicks until the configured modifier is released', async t => {
  for (const hold of ['ctrlKey', 'shiftKey']) {
    let done = 0;
    const c = createCanvas([], () => { done++; });
    t.after(() => c.dispose());
    c.props.placementModifier = hold;
    c.props.activeControl = {type: 'buffer', name: '缓冲区', icon: 'buffer.svg'};
    await vue.nextTick();
    for (const x of [-8, 0, 8]) {
      await c.api.handleMouseDown(c.pointer(x, 0, {[hold]: true}));
      c.api.handleMouseUp();
    }
    assert.deepEqual([...c.props.placedComponents.map(item => item.index)], [1, 2, 3]);
    assert.equal(done, 0);
    c.window.dispatchEvent(Object.assign(new Event('keyup'), {[hold]: true}));
    assert.equal(done, 0);
    c.window.dispatchEvent(Object.assign(new Event('keyup'), {[hold]: false}));
    assert.equal(done, 1);
    await c.api.handleMouseDown(c.pointer(16, 0));
    assert.equal(done, 2);
  }
});

test('canvas placement and dragging use the requested positions at distant coordinates', async t => {
  const c = createCanvas();
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'buffer', name: '缓冲区', icon: 'buffer.svg'};

  c.api.handleMouseMove(c.pointer(26, 0));
  assert.equal(c.api.showCursor.value, true);
  near(c.api.cursorX.value, 26);
  await c.api.handleMouseDown(c.pointer(26, 0));
  assert.equal(c.props.placedComponents.length, 1);
  const [item] = c.props.placedComponents;
  near(stations.getComponentCenter(item).x, 26);

  c.props.activeControl = null;
  await c.api.handleMouseDown(c.pointer(26, 0));
  c.api.handleMouseMove(c.pointer(-28, 0, {altKey: true}));
  c.api.handleMouseUp(c.pointer(-28, 0));
  near(stations.getComponentCenter(item).x, -28);
});

test('triangular obstacles keep three vertices and apply their v4 side-length editor around the same center', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentPosition, openDialog, saveDialog, undoCanvasEdit');
  const triangle = {id: 'triangle', type: 'triangularObstacle', x: 0, y: 0, ...triangleUtils.DEFAULT_TRIANGLE_SIZE};
  workspace.placedComponents.value.push(triangle);
  const item = workspace.placedComponents.value[0];
  workspace.handleUpdateComponentPosition({id: item.id, triangleVertex: {index: 0, point: {x: 2, y: 4}}});
  near(triangleUtils.getTriangleVertices(item)[0].y, 4);
  const center = stations.getComponentCenter(item);
  const {vertices} = triangleUtils.solveTriangle({side1: 3, side2: 4, side3: 5});
  workspace.openDialog({itemId: item.id, dialogType: 'triangle-definition'});
  workspace.saveDialog({itemId: item.id, dialogType: 'triangle-definition', properties: {triangleVertices: vertices}});
  near(triangleUtils.getTriangleParameters(item.triangleVertices).side3, 5);
  near(stations.getComponentCenter(item).x, center.x);
  near(stations.getComponentCenter(item).y, center.y);
  workspace.undoCanvasEdit();
  near(triangleUtils.getTriangleVertices(workspace.placedComponents.value[0])[0].y, 4);
});

test('rectangular walls leave the interior and exits open and reject exit edits that block a route', () => {
  const wall = {id: 'wall', type: 'rectangularWall', x: 0, y: 0, width: 40, height: 24};
  const route = {id: 'route', type: 'AGVpath', nodes: [{x: 5, y: 20}, {x: 5, y: 26}]};
  const solidRoute = {...route, nodes: [{x: 15, y: 20}, {x: 15, y: 26}]};
  assert.equal(wallRouteUtils.hasWallRouteCollision([wall], [route]), false);
  assert.equal(wallRouteUtils.hasWallRouteCollision([wall], [solidRoute]), true);
  const circle = {id: 'circle', type: 'circularObstacle', x: 10, y: 10, width: 2, height: 2};
  const wallFootprint = componentCollision.getCollisionFootprint(wall);
  const circleFootprint = componentCollision.getCollisionFootprint(circle);
  assert.equal(componentCollision.footprintsOverlap(wallFootprint, circleFootprint), false);
  near(componentCollision.resolveComponentDrag([circleFootprint], [wallFootprint], {x: -20, y: 0}).x, -10);

  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, openDialog, saveDialog, validateObstacleDefinition');
  workspace.placedComponents.value.push(wall, route);
  workspace.openDialog({itemId: wall.id, dialogType: 'wall-exits'});
  assert.match(workspace.validateObstacleDefinition({wallExits: []}), /挡住/);
  workspace.saveDialog({itemId: wall.id, dialogType: 'wall-exits',
    properties: {wallExits: [{side: 'top', width: 4, reference: 'left', distance: 5}]}});
  assert.equal(wall.wallExits[0].width, 4);
});

test('straight AGV lines ignore legacy width and use an explicit picking margin', () => {
  const route = { nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }], pathWidth: 2 };
  assert.equal(agvGeometry.isPointInPathArea(route, 5, 0.99), false);
  assert.equal(agvGeometry.isPointInPathArea(route, 5, -0.99), false);
  assert.equal(agvGeometry.isPointInPathArea(route, 5, 1.01), false);
  assert.equal(agvGeometry.isPointInPathArea(route, -0.01, 0), false);
  assert.equal(agvGeometry.isPointInPathArea(route, 10.01, 0), false);
  assert.equal(agvGeometry.buildPathGeometry({ nodes: [{ x: 0, y: 0 }, { x: 0, y: 0 }] }).length, 0);
  near(agvGeometry.getPathWidth({}), 0);
  assert.equal(agvGeometry.isPointInPathArea(route, 5, 0), true);
  assert.equal(agvGeometry.isPointInPathArea(route, 5, 0.09, 0.1), true);
  assert.equal(agvGeometry.isPointInPathArea(route, 5, 0.11, 0.1), false);
  near(agvGeometry.getPathBounds(route).minY, 0);
  near(agvGeometry.getPathBounds(route).maxY, 0);
});

test('a pure quarter-circle AGV line uses a picking margin and tangent directions in both orientations', () => {
  const route = { nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], pathWidth: 1, cornerRadii: [10] };
  const segments = agvGeometry.buildPathGeometry(route);
  assert.equal(segments.length, 1);
  const arc = segments[0];
  assert.equal(arc.type, 'arc');
  near(arc.center.x, 0); near(arc.center.y, 10);
  near(arc.length, 5 * Math.PI);
  const mid = agvGeometry.pointOnPathSegment(arc, 0.5);
  near(mid.ux, Math.SQRT1_2); near(mid.uy, Math.SQRT1_2);
  for (const radius of [9.51, 10.49]) {
    assert.equal(agvGeometry.isPointInPathArea(route, radius * Math.SQRT1_2, 10 - radius * Math.SQRT1_2, 0.5), true);
  }
  for (const radius of [9.49, 10.51]) {
    assert.equal(agvGeometry.isPointInPathArea(route, radius * Math.SQRT1_2, 10 - radius * Math.SQRT1_2, 0.5), false);
  }
  assert.equal(agvGeometry.isPointInPathArea(route, 0, 10), false);
  const reversed = agvGeometry.buildPathGeometry({ ...route, nodes: [...route.nodes].reverse() });
  const reverseMid = agvGeometry.pointOnPathSegment(reversed[0], 0.5);
  near(reverseMid.x, mid.x); near(reverseMid.y, mid.y);
  near(reverseMid.ux, -mid.ux); near(reverseMid.uy, -mid.uy);
  const commands = [];
  agvGeometry.tracePathGeometry({ beginPath() {}, moveTo() {}, arc(...args) { commands.push(args); } }, segments, 10);
  near(commands[0][2], 100);
  assert.equal(commands[0][5], true, 'Y-up left turn becomes counterclockwise canvas arc');
});

test('AGV arc radius limits account for sharp turns, duplicate points and neighboring arcs', () => {
  const nodes = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }];
  const maxRadius = agvGeometry.getPathParameters(nodes, {}).rows[1].maxRadius;
  assert.ok(maxRadius > 0 && maxRadius < 1);
  const arc = agvGeometry.buildPathGeometry({ nodes, cornerRadii: [100] }).find((s) => s.type === 'arc');
  near(arc.radius, maxRadius);
  const duplicate = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 2, y: 2 }];
  assert.equal(agvGeometry.getPathParameters(duplicate, {}).rows[1].maxRadius, 0);
  const shared = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }];
  const {rows} = agvGeometry.getPathParameters(shared, {cornerRadii: [8, 100]});
  near(rows[1].maxRadius, 8);
  near(rows[3].maxRadius, 2);
  near(rows[2].length, 0);
  const curve = agvGeometry.buildPathGeometry({ nodes: shared, cornerRadii: [100, 100] });
  assert.ok(curve.every((s) => Number.isFinite(s.length) && s.length > 0));
});

test('AGV line rendering keeps screen thickness and directional arrows across zoom levels', (t) => {
  const item = { id: 'route', type: 'AGVpath', nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }], pathWidth: 2, cornerRadii: [] };
  const c = createCanvas([item]); t.after(() => c.dispose());
  const ctx = c.element.getContext('2d');
  const strokes = [], arrows = [];
  let points = [];
  ctx.beginPath = () => { points = []; };
  ctx.moveTo = (x, y) => points.push({ x, y });
  ctx.lineTo = (x, y) => points.push({ x, y });
  ctx.stroke = () => strokes.push({ width: ctx.lineWidth, color: ctx.strokeStyle, cap: ctx.lineCap });
  ctx.fill = () => { if (ctx.fillStyle === '#047857') arrows.push([...points]); };
  for (const scale of [10, 40]) {
    c.api.ppm.value = scale;
    c.api.viewOrigin.value = { x: -2, y: 5 };
    strokes.length = 0; arrows.length = 0;
    c.api.drawGridNow();
    const band = strokes.find((stroke) => stroke.color === '#059669');
    near(band.width, 2);
    assert.equal(band.cap, 'butt');
    assert.ok(arrows.length > 0);
    assert.ok(arrows[0][0].x > arrows[0][1].x);
    assert.equal(c.api.hitTestAGVPath(item, 5, 0), true);
    assert.equal(c.api.hitTestAGVPath(item, 5, 2), false);
  }
  item.travelDirection = 'reverse';
  arrows.length = 0;
  c.api.drawGridNow();
  assert.ok(arrows[0][0].x < arrows[0][1].x);
  item.travelDirection = 'bidirectional';
  arrows.length = 0;
  c.api.drawGridNow();
  assert.ok(arrows[0][0].x < arrows[0][1].x);
  assert.ok(arrows[1][0].x > arrows[1][1].x);
  assert.ok(arrows[0][1].x < arrows[1][1].x, 'the paired arrow bases are separated');
  item.pathWidth = 100;
  c.api.resetZoom();
  const bounds = agvGeometry.getPathBounds(item);
  const lower = c.pointer(bounds.minX, bounds.minY), upper = c.pointer(bounds.maxX, bounds.maxY);
  assert.ok(lower.clientX >= 180 && upper.clientX <= 1180);
  assert.ok(upper.clientY >= 100 && lower.clientY <= 700);
});

test('AGV properties set travel direction without changing the original station links', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties, handleUpdateComponentPosition, undoCanvasEdit');
  workspace.placedComponents.value.push(
    { id: 'a', type: 'node', x: 0, y: 0, width: 3, height: 3 },
    { id: 'b', type: 'node', x: 10, y: 10, width: 3, height: 3 },
    { id: 'route', type: 'AGVpath', fromId: 'a', toId: 'b', fromName: 'A', toName: 'B',
      nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] },
  );
  const route = workspace.placedComponents.value[2];
  workspace.handleUpdateComponentProperties({id: 'route', pathWidth: 2.35});
  assert.equal(route.pathWidth, undefined);
  for (const travelDirection of ['reverse', 'forward', 'bidirectional']) {
    workspace.handleUpdateComponentProperties({id: 'route', travelDirection});
    assert.equal(route.travelDirection, travelDirection);
  }
  assert.equal(route.fromId, 'a'); assert.equal(route.toId, 'b');
  assert.equal(route.fromName, 'A'); assert.equal(route.toName, 'B');
  near(route.nodes[0].x, 0); near(route.nodes[2].x, 10);
  assert.equal(route.pathWidth, undefined);
  workspace.handleUpdateComponentPosition({ id: 'a', x: -1, y: -2 });
  near(route.nodes[0].x, -1); near(route.nodes[0].y, -2);
  workspace.undoCanvasEdit();
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value[2].travelDirection, 'forward');
});

test('AGV path drawing can cancel at a station or undo one draft waypoint', async (t) => {
  const stationsAt = [
    { id: 'start', type: 'node', name: '停靠站点', index: 1, x: 0, y: 0, width: 3, height: 3 },
    { id: 'end', type: 'node', name: '停靠站点', index: 2, x: 10, y: 10, width: 3, height: 3 },
  ];
  const c = createCanvas(stationsAt); t.after(() => c.dispose());
  c.props.activeControl = { type: 'AGVpath', name: 'AGV路径', icon: 'AGVpath.svg' };
  await vue.nextTick();
  assert.doesNotMatch(descriptor.template.content, /agvDrawingMode|arcDrawingRadius|圆弧/);
  await c.api.handleMouseDown(c.pointer(0, 0));
  await c.api.handleMouseDown(c.pointer(10, 0));
  let contextMenuSuppressed = false;
  await c.api.handleMouseDown(c.pointer(10, 10, {button: 2}));
  c.api.handleCanvasContextMenu({preventDefault() { contextMenuSuppressed = true; }});
  assert.equal(contextMenuSuppressed, true);
  assert.equal(c.api.undoDraftPoint(), false);
  assert.equal(c.props.placedComponents.length, 2);
  assert.ok(c.events.some(event => event.type === 'add-log' && event.value.includes('已取消当前绘制')));
  await c.api.handleMouseDown(c.pointer(0, 0));
  await c.api.handleMouseDown(c.pointer(10, 0));
  await c.api.handleMouseDown(c.pointer(12, 5));
  assert.equal(c.api.undoDraftPoint(), true);
  await c.api.handleMouseDown(c.pointer(10, 10));
  const path = c.props.placedComponents.find((item) => item.type === 'AGVpath');
  assert.ok(path);
  assert.equal(path.fromId, 'start'); assert.equal(path.toId, 'end');
  assert.deepEqual(Array.from(path.nodes, ({x, y}) => [x, y]), [[0, 0], [10, 0], [10, 10]]);
  assert.equal(path.cornerRadii, undefined);
  assert.equal(agvGeometry.buildPathGeometry(path).some((segment) => segment.type === 'arc'), false);
});

test('conveyors keep rung and arrow spacing in screen pixels while their body scales', (t) => {
  const line = {id: 'belt', type: 'connectionLine', fromId: 'from', toId: 'to'};
  const canvas = createCanvas([
    {id: 'from', type: 'systemInput', x: -3, y: -1.5, width: 3, height: 3},
    {id: 'to', type: 'systemOutput', x: 24, y: -1.5, width: 3, height: 3},
    line,
  ]);
  t.after(() => canvas.dispose());
  canvas.api.viewOrigin.value = {x: -5, y: 5};
  const sample = scale => {
    const strokes = [], arrows = [];
    let points = [];
    const ctx = {
      save() {}, restore() {}, closePath() {},
      beginPath() { points = []; },
      moveTo(x, y) { points.push({x, y}); },
      lineTo(x, y) { points.push({x, y}); },
      stroke() { strokes.push({points: [...points], width: this.lineWidth, color: this.strokeStyle}); },
      fill() { arrows.push({points: [...points], color: this.fillStyle}); },
    };
    canvas.api.ppm.value = scale;
    canvas.api.drawConnectionLine(ctx, line);
    return {strokes, arrows};
  };
  for (const [scale, rungCount, arrowCount] of [[10, 16, 2], [20, 31, 5]]) {
    const {strokes, arrows} = sample(scale);
    assert.equal(strokes[0].color, '#15803d');
    assert.equal(strokes[1].width, scale);
    assert.equal(strokes[2].points.length / 2, rungCount);
    near(strokes[2].points[4].x - strokes[2].points[2].x, 16);
    assert.equal(arrows.length, arrowCount);
    near(arrows[1].points[0].x - arrows[0].points[0].x, 96);
  }

  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value = [line];
  const selectedItem = workspace.placedComponents.value[0];
  const panel = loadPropertyFields({
    defineProps: () => ({selectedItem}),
    defineEmits: () => (_, changes) => workspace.handleUpdateComponentProperties(changes),
  });
  assert.equal(panel.read('conveyorWidth'), 1);
  panel.change('conveyorWidth', {target: {value: '2.5'}});
  assert.equal(panel.read('conveyorWidth'), 2.5);
  assert.equal(sample(20).strokes[1].width, 50);
  assert.equal(canvas.api.hitTestConnectionLine(line, 12, 1.2), true);
  const invalid = {target: {value: '0'}};
  panel.change('conveyorWidth', invalid);
  assert.equal(invalid.target.value, '2.5');
});

test('ordinary connections require a port to finish, can cancel over the port and support reverse drawing', async (t) => {
  const source = {id: 'source', type: 'systemInput', x: -3, y: -1.5, width: 3, height: 3};
  const sink = {id: 'sink', type: 'systemOutput', x: 12, y: -1.5, width: 3, height: 3};
  const c = createCanvas([source, sink]);
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'connectionLine', name: '连接线'};
  await vue.nextTick();
  const click = (x, y, button = 0) => c.api.handleMouseDown(c.pointer(x, y, {button}));
  const links = () => c.props.placedComponents.filter(item => item.type === 'connectionLine');
  await click(0, 0);
  await click(3, 4);
  await click(13.5, 0); // 点在组件内但没有点中端口。
  assert.equal(links().length, 0);
  await click(12, 0, 2);
  assert.equal(links().length, 0);
  assert.ok(c.events.some(event => event.type === 'add-log' && event.value.includes('已取消当前绘制')));
  await click(12, 0);
  await click(9, 5);
  await click(4, 3);
  await click(2, 7);
  assert.equal(c.api.undoDraftPoint(), true);
  await click(0, 0);
  assert.equal(links().length, 1);
  const [line] = links();
  assert.deepEqual([line.fromId, line.toId], ['source', 'sink']);
  assert.deepEqual(Array.from(line.waypoints, point => [point.x, point.y]), [[4, 3], [9, 5]]);
  assert.equal(c.api.undoDraftPoint(), false);
});

test('dragging an ordinary arc selects the line and resets its radius without moving the ports', async (t) => {
  const from = buffer({id: 'from', x: -1.5, y: -1.5});
  const to = buffer({id: 'to', x: 8.5, y: 8.5});
  const line = {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to', waypoints: [{x: 10, y: 0}], cornerRadii: [5]};
  const c = createCanvas([from, to, line]);
  t.after(() => c.dispose());
  const geometry = connectionGeometry.getConnectionGeometry(line, c.props.placedComponents);
  const arc = geometry.segments.find(segment => segment.type === 'arc');
  const mid = agvGeometry.pointOnPathSegment(arc, 0.5);
  assert.equal(c.api.hitTestConnectionLine(line, mid.x, mid.y), true);
  assert.equal(c.api.hitTestConnectionLine(line, 10, 0), false);
  const ctx = c.element.getContext();
  const rectangles = [];
  ctx.strokeRect = (...bounds) => rectangles.push(bounds);
  c.props.selectedId = line.id;
  c.props.selectedIds = [line.id];
  c.api.drawGridNow();
  assert.ok(rectangles.some(([x, y, w, h]) => x + w / 2 === 10 * c.api.ppm.value && y + h / 2 === 0 && w === 8 && h === 8));
  c.props.selectedId = null;
  c.props.selectedIds = [];
  await c.api.handleMouseDown(c.pointer(mid.x, mid.y));
  assert.equal(c.props.selectedId, line.id);
  c.api.handleMouseMove(c.pointer(mid.x + 1, mid.y + 2));
  c.api.handleMouseUp();
  assert.deepEqual({...line.waypoints[0]}, {x: 11, y: 2});
  assert.equal(line.cornerRadii[0], 0);
  const updated = connectionGeometry.getConnectionGeometry(line, c.props.placedComponents);
  assert.deepEqual({...updated.start}, {...geometry.start});
  assert.deepEqual({...updated.end}, {...geometry.end});
});

test('station placement numbers each subtype independently and reuses gaps without reusing IDs', async (t) => {
  const c = createCanvas(); t.after(() => c.dispose());
  const sequence = ['parking', 'charging', 'junction', 'junction', 'parking', 'charging'];
  for (const [i, stationType] of sequence.entries()) {
    c.props.activeControl = { type: 'node', name: '站点', stationType };
    await vue.nextTick();
    await c.api.handleMouseDown(c.pointer(i * 4, 0, { altKey: true }));
  }
  assert.deepEqual(c.props.placedComponents.map((item) => item.index), [1, 1, 1, 2, 2, 2]);
  const removed = c.props.placedComponents.splice(1, 1)[0];
  const survivors = c.props.placedComponents.map((item) => item.id);
  await c.api.handleMouseDown(c.pointer(25, 0, { altKey: true }));
  const replacement = c.props.placedComponents.at(-1);
  assert.equal(replacement.stationType, 'charging');
  assert.equal(replacement.index, 1);
  assert.notEqual(replacement.id, removed.id);
  assert.ok(!survivors.includes(replacement.id));
  assert.ok(c.events.some(({ type, value }) => type === 'add-log' && value.includes('充电站点1')));
});

test('changing station subtype allocates a free index and preserves custom names and references', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    { id: 'p1', type: 'node', stationType: 'parking', index: 1, displayName: '入口', x: 0, y: 0, width: 2, height: 1 },
    { id: 'p2', type: 'node', stationType: 'parking', index: 2, x: 4, y: 0, width: 2, height: 1 },
    { id: 'c1', type: 'node', stationType: 'charging', index: 1, x: 8, y: 0, width: 2, height: 1 },
    { id: 'route', type: 'AGVpath', fromId: 'p1', toId: 'p2', nodes: [{ x: 0, y: 0 }, { x: 4, y: 0 }] },
  );
  const item = workspace.placedComponents.value[0];
  const route = JSON.stringify(workspace.placedComponents.value[3]);
  workspace.handleUpdateComponentProperties({ id: 'p1', stationType: 'charging' });
  assert.equal(item.index, 2);
  assert.equal(item.name, '充电站点');
  assert.equal(item.displayName, '入口');
  workspace.handleUpdateComponentProperties({ id: 'p1', stationType: 'charging' });
  assert.equal(item.index, 2);
  workspace.handleUpdateComponentProperties({ id: 'p1', stationType: 'parking' });
  assert.equal(item.index, 1);
  assert.equal(item.name, '停靠站点');
  assert.equal(JSON.stringify(workspace.placedComponents.value[3]), route);
  workspace.handleUpdateComponentProperties({ id: 'p1', stationType: 'unknown' });
  assert.equal(item.index, 1);
  assert.equal(item.stationType, 'parking');
});

test('model tree groups stations by subtype with matching colors, sorted indices, search and independent collapse', () => {
  const menu = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/config/controlMenuData.js'), 'utf8')
    .replace(/export const /g, 'const ') + '\n;({ tabList, menuControls })');
  const getComponentLabel = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/utils/componentLabel.js'), 'utf8')
    .replace('export const ', 'const ') + '\n;getComponentLabel');
  const items = vue.reactive([
    { id: 'p2', type: 'node', stationType: 'parking', name: '停靠站点', index: 2 },
    { id: 'c1', type: 'node', stationType: 'charging', name: '充电站点', index: 1, displayName: '电池区' },
    { id: 'p1', type: 'node', name: '停靠站点', index: 1 },
    { id: 'j1', type: 'node', stationType: 'junction', name: '路径节点', index: 1 },
    { id: 'j2', type: 'node', stationType: 'junction', name: '路径节点', index: 2 },
    buffer(),
  ]);
  const sidebar = loadComponent('ResourceSidebar', {
    ...menu, getComponentLabel, defineProps: () => ({ placedComponents: items }),
  }, 'treeData, searchQuery, toggleNode, isCollapsed');
  const stationGroup = () => sidebar.treeData.value.find((category) => category.tabId === 'logistics').types.find((group) => group.type === 'node');
  const sections = stationGroup().sections;
  assert.equal(sections.length, 3);
  assert.deepEqual([...sections[0].instances].map((item) => item.id), ['p1', 'p2']);
  sections.forEach((section, i) => {
    assert.equal(section.name, stations.STATION_TYPES[i].label);
    assert.equal(section.color, stations.STATION_TYPES[i].color);
  });
  assert.equal(stationGroup().instances.length, 5);
  sidebar.toggleNode('logistics:node:parking');
  assert.equal(sidebar.isCollapsed('logistics:node:parking'), true);
  assert.equal(sidebar.isCollapsed('logistics:node:charging'), false);
  for (const query of ['充电站点', '电池区']) {
    sidebar.searchQuery.value = query;
    assert.equal(stationGroup().sections.length, 1);
    assert.equal(stationGroup().sections[0].instances[0].id, 'c1');
  }
  sidebar.searchQuery.value = '站点';
  assert.equal(stationGroup().instances.length, 5);
  sidebar.searchQuery.value = '';
  items[1].stationType = 'junction';
  assert.equal(stationGroup().sections.length, 2);
  assert.equal(stationGroup().sections.find((section) => section.stationType === 'junction').instances.length, 3);
  assert.equal(sidebar.treeData.value.find((category) => category.tabId === 'commonControl').total, 1);
});

test('all station types render real rectangular bounds and colors at different zoom levels', async (t) => {
  const fills = new Set();
  for (const type of stations.STATION_TYPES) {
    const c = createCanvas(); t.after(() => c.dispose());
    c.props.activeControl = { type: 'node', name: '站点', stationType: type.value };
    await vue.nextTick();
    await c.api.handleMouseDown(c.pointer(-5.23, 4.56));
    const item = c.props.placedComponents[0];
    assert.equal(item.stationType, type.value);
    assert.equal(item.name, type.label);
    near(item.x, -5.23); near(item.y, 4.56);
    near(item.width, 3); near(item.height, 3);
    fills.add(type.fill);
    const ctx = c.element.getContext('2d');
    const rectangles = [];
    ctx.fillRect = (...args) => rectangles.push({ color: ctx.fillStyle, args });
    for (const scale of [10, 100]) {
      rectangles.length = 0;
      c.api.ppm.value = scale;
      c.api.drawGridNow();
      const rect = rectangles.find((entry) => entry.color === type.fill);
      assert.ok(rect);
      near(rect.args[0], (-5.23 - 1.5) * scale);
      near(rect.args[1], -(4.56 + 1.5) * scale);
      near(rect.args[2], 3 * scale); near(rect.args[3], 3 * scale);
      assert.equal(c.api.hitTestComponent(-6.72, 6.05)?.id, item.id);
      assert.equal(c.api.hitTestComponent(-6.74, 6.05), null);
    }
  }
  assert.equal(fills.size, 3);
});

test('station type and dimensions can change while preserving its center, custom name and AGV route', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    { id: 'station', type: 'node', name: '停靠站点', displayName: '入口站', stationType: 'parking', x: -3.21, y: 5.67, width: 2, height: 1 },
    { id: 'route', type: 'AGVpath', fromId: 'station', nodes: [{ x: -3.21, y: 5.67 }, { x: 10, y: 10 }], cornerRadii: [] },
  );
  const item = workspace.placedComponents.value[0];
  const routeBefore = JSON.stringify(workspace.placedComponents.value[1]);
  const properties = loadComponent('PropertyPanel', {
    defineProps: () => ({ selectedItem: item }),
    defineEmits: () => (_, value) => workspace.handleUpdateComponentProperties(value),
  }, 'definition, updateField');
  properties.updateField({stationType: 'charging'});
  properties.updateField({width: 3.01});
  properties.updateField({height: 1.25});
  assert.equal(item.name, '充电站点');
  assert.equal(item.displayName, '入口站');
  assert.equal(properties.definition.value.groups[0].fields[0].read(item), 'charging');
  near(item.width, 3.01); near(item.height, 1.25);
  near(item.x, -3.21); near(item.y, 5.67);
  assert.equal(JSON.stringify(workspace.placedComponents.value[1]), routeBefore);
});

test('rectangular stations require their full bounds for box selection and drag from their center by 0.01m', async (t) => {
  const c = createCanvas([{ id: 'station', type: 'node', x: 0, y: 0, width: 2, height: 1 }]);
  t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(-10, -5));
  c.api.handleMouseMove(c.pointer(0.5, 0.4));
  c.api.handleMouseUp();
  assert.equal(c.props.selectedIds.length, 0);
  await c.api.handleMouseDown(c.pointer(-10, -5));
  c.api.handleMouseMove(c.pointer(1.1, 0.6));
  c.api.handleMouseUp();
  assert.deepEqual([...c.props.selectedIds], ['station']);
  await c.api.handleMouseDown(c.pointer(-0.9, 0.4));
  c.api.handleMouseMove(c.pointer(-0.87, 0.38, { altKey: true }));
  c.api.handleMouseUp();
  near(c.props.placedComponents[0].x, 0.03);
  near(c.props.placedComponents[0].y, -0.02);
});

test('alignment matches both centerlines and all edges, including adjacent edges and negative coordinates', () => {
  const target = { id: 'reference', x: -5, y: -8, width: 6, height: 8 };
  for (const axis of ['x', 'y']) {
    const extent = axis === 'x' ? target.width : target.height;
    for (const [offset, kind] of [[0, 'edge'], [extent - 2, 'edge'],
      [(extent - 2) / 2, 'center'], [-2, 'edge'], [extent, 'edge']]) {
      const expected = target[axis] + offset;
      const raw = { x: 100, y: 100, width: 2, height: 2, [axis]: expected + 0.04 };
      const aligned = alignBounds(raw, raw, [target], 0.06);
      near(aligned[axis], expected);
      assert.equal(aligned.guides.length, 1);
      assert.equal(aligned.guides[0].axis, axis);
      assert.equal(aligned.guides[0].kind, kind);
    }
  }
});

test('alignment picks the closest candidate and falls back to the movement step outside the threshold', () => {
  const raw = { x: 0.04, y: -10, width: 3, height: 3 };
  const fallback = { ...raw, x: 0 };
  const targets = [
    { id: 'farther', x: 0, y: 10, width: 3, height: 3 },
    { id: 'closer', x: 0.025, y: 10, width: 3, height: 3 },
  ];
  const result = alignBounds(raw, fallback, targets, 0.06);
  near(result.x, 0.025);
  assert.equal(result.guides[0].targetId, 'closer');
  assert.equal(result.guides[0].kind, 'center');
  const outside = alignBounds(raw, fallback, targets, 0.01);
  near(outside.x, 0);
  assert.equal(outside.guides.length, 0);
});

test('alignment can snap component edges to the X axis, Y axis and coordinate origin', () => {
  const axes = [
    { id: 'axis-x', axes: ['y'], anchorKinds: ['edge', 'center'], x: -100, y: 0, width: 200, height: 0 },
    { id: 'axis-y', axes: ['x'], anchorKinds: ['edge', 'center'], x: 0, y: -100, width: 0, height: 200 },
  ];
  const yAxisEdge = alignBounds(
    { x: 0.04, y: 10, width: 2, height: 2 },
    { x: 0, y: 10, width: 2, height: 2 }, axes, 0.06,
  );
  near(yAxisEdge.x, 0);
  assert.equal(yAxisEdge.guides[0].targetId, 'axis-y');
  assert.equal(yAxisEdge.guides[0].kind, 'edge');
  const xAxisEdge = alignBounds(
    { x: 10, y: 0.04, width: 2, height: 2 },
    { x: 10, y: 0, width: 2, height: 2 }, axes, 0.06,
  );
  near(xAxisEdge.y, 0);
  assert.equal(xAxisEdge.guides[0].targetId, 'axis-x');
  assert.equal(xAxisEdge.guides[0].kind, 'edge');

  const xAxis = alignBounds(
    { x: 20, y: -1.04, width: 2, height: 2 },
    { x: 20, y: -1, width: 2, height: 2 }, axes, 0.06,
  );
  near(xAxis.y + 1, 0);
  assert.deepEqual([...xAxis.guides].map((guide) => guide.targetId), ['axis-x']);
  assert.deepEqual([...xAxis.guides].map((guide) => guide.axis), ['y']);

  const origin = alignBounds(
    { x: -1.04, y: -1.04, width: 2, height: 2 },
    { x: -1, y: -1, width: 2, height: 2 }, [...axes, { id: 'origin', anchorKinds: ['center'], x: 0, y: 0, width: 0, height: 0 }], 0.06,
  );
  near(origin.x + 1, 0);
  near(origin.y + 1, 0);
  assert.deepEqual([...origin.guides].map((guide) => guide.targetId), ['origin', 'origin']);
});

for (const scale of [10, 100, 1000]) {
  test(`drag alignment uses a screen-space threshold at ${scale}px/m; Alt bypasses it and release clears guides`, async (t) => {
    const size = 30 / scale;
    const start = -100 / scale;
    const c = createCanvas([
      buffer({ x: start, y: start, width: size, height: size }),
      buffer({ id: 'reference', x: -0.04, y: 30 / scale, width: size, height: size }),
    ]); t.after(() => c.dispose());
    c.api.ppm.value = scale;
    c.api.viewOrigin.value = { x: -200 / scale, y: 200 / scale };
    await c.api.handleMouseDown(c.pointer(start + size / 2, start + size / 2));
    const rawX = -0.04 - 5 / scale;
    const move = c.pointer(rawX + size / 2, start + size / 2);
    c.api.handleMouseMove(move);
    near(c.props.placedComponents[0].x, -0.04);
    assert.equal(c.api.alignmentGuides.value[0].targetId, 'reference');
    c.api.drawGridNow();
    c.api.handleMouseMove({ ...move, altKey: true });
    assert.ok(Math.abs(c.props.placedComponents[0].x - (start + Math.round((rawX - start) / 0.01) * 0.01)) <= 0.01 + 1e-8);
    assert.equal(c.api.alignmentGuides.value.length, 0);
    c.api.handleMouseMove(move);
    c.api.handleMouseUp();
    near(c.props.placedComponents[0].x, -0.04);
    assert.equal(c.api.alignmentGuides.value.length, 0);
  });
}

test('Shift direction lock prevents alignment from moving the locked axis', async (t) => {
  const c = createCanvas([
    buffer({ x: -10, y: 0 }),
    buffer({ id: 'reference', x: -0.025, y: 3.2 }),
  ]); t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(-9, 1));
  c.api.handleMouseMove(c.pointer(0.9, 1.1, { shiftKey: true }));
  near(c.props.placedComponents[0].x, -0.025);
  near(c.props.placedComponents[0].y, 0);
  assert.deepEqual([...c.api.alignmentGuides.value].map((guide) => guide.axis), ['x']);
});

test('group alignment uses its outer bounds without changing spacing or snapping to its own members', async (t) => {
  const c = createCanvas([
    buffer({ id: 'a', x: -10, y: 0 }),
    buffer({ id: 'b', x: -6, y: 2 }),
    buffer({ id: 'reference', x: -0.025, y: 10 }),
  ]); t.after(() => c.dispose());
  c.props.selectedId = 'a'; c.props.selectedIds = ['a', 'b'];
  await c.api.handleMouseDown(c.pointer(-9, 1));
  // Group right edge approaches the reference's left edge.
  c.api.handleMouseMove(c.pointer(-6.1, 1));
  near(c.props.placedComponents[0].x, -7.025);
  near(c.props.placedComponents[1].x - c.props.placedComponents[0].x, 4);
  near(c.props.placedComponents[1].y - c.props.placedComponents[0].y, 2);
  assert.equal(c.api.alignmentGuides.value[0].targetId, 'reference');
  c.api.handleMouseUp();
});

test('placement preview and final coordinates agree for automatic center and edge alignment', async (t) => {
  const c = createCanvas([buffer({ x: -5.025, y: -8, width: 6, height: 8 })]);
  t.after(() => c.dispose());
  c.props.activeControl = { type: 'buffer', name: '缓冲区', icon: 'buffer.svg' };
  await vue.nextTick();
  const move = c.pointer(-2.1, 1.4);
  c.api.handleMouseMove(move);
  near(c.api.cursorX.value, -2.025);
  near(c.api.cursorY.value, 1.5);
  assert.equal(c.api.alignmentGuides.value.length, 2);
  c.api.drawGridNow();
  await c.api.handleMouseDown(move);
  const placed = c.props.placedComponents.at(-1);
  near(placed.x + placed.width / 2, -2.025);
  near(placed.y, 0);
  assert.equal(c.api.alignmentGuides.value.length, 0);
});

test('auto alignment toggle clears guides and bypasses snapping for placement and dragging', async t => {
  const c = createCanvas([
    buffer({id: 'a', x: -6, y: 1, unloadPointEnabled: true}),
    buffer({id: 'b', x: 4, y: 1, loadPointEnabled: true}),
  ]);
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'node', stationType: 'junction'};
  await vue.nextTick();
  const move = c.pointer(.624, 2.583);
  c.api.handleMouseMove(move);
  assert.equal(c.api.alignmentGuides.value[0].kind, 'midpoint');
  c.props.autoAlignment = false;
  await vue.nextTick();
  assert.equal(c.api.alignmentGuides.value.length, 0);
  c.api.handleMouseMove(move);
  near(c.api.cursorX.value, .62);
  near(c.api.cursorY.value, 2.58);
  await c.api.handleMouseDown(move);
  near(c.props.placedComponents[2].x, .62);
  near(c.props.placedComponents[2].y, 2.58);
  c.props.activeControl = {type: 'select'};
  await vue.nextTick();
  await c.api.handleMouseDown(c.pointer(.62, 2.58));
  c.api.handleMouseMove(c.pointer(.73, 2.6));
  near(c.props.placedComponents[2].x, .73);
  assert.equal(c.api.alignmentGuides.value.length, 0);
  c.props.autoAlignment = true;
  await vue.nextTick();
  c.api.handleMouseMove(c.pointer(.73, 2.6));
  near(c.props.placedComponents[2].x, .5);
  near(c.props.placedComponents[2].y, 2.5);
});

test('station midpoint picks the nearest pair from different components and respects locked axes', () => {
  const targets = [
    {id: 'a', ports: [{x: -4, y: 1}, {x: 4, y: 1}]},
    {id: 'b', ports: [{x: 4.1, y: 1.06}, {x: 4.04, y: 1.02}]},
  ];
  const center = {x: 0, y: 1};
  assert.equal(findPortMidpoint(center, targets.slice(0, 1), .1), null);
  assert.equal(findPortMidpoint(center, targets, .1, 'y'), null);
  const match = findPortMidpoint(center, targets, .1);
  near(match.midpoint.x, .02);
  near(match.midpoint.y, 1.01);
  assert.equal(findPortMidpoint(center, targets, .01), null);
});

for (const [stationType, dx, dy] of [['junction', 8, 0], ['parking', 0, 8], ['elevator', 8, 8]]) {
  test('station midpoint preview and placement between enabled ports: ' + stationType, async t => {
    const c = createCanvas([
      buffer({id: 'a', x: -5.5, y: -5.5, agvUnloadPointEnabled: true, agvUnloadPoint: {x: .31, y: .23}}),
      buffer({id: 'b', x: -5.5 + dx, y: -5.5 + dy, loadPointEnabled: true, loadPoint: {x: .31, y: .23}}),
    ]);
    t.after(() => c.dispose());
    c.api.ppm.value = 40;
    c.api.viewOrigin.value = {x: -12, y: 7};
    c.props.activeControl = {type: 'node', stationType};
    await vue.nextTick();
    const x = -3.69 + dx / 2, y = -3.77 + dy / 2;
    const move = c.pointer(x + .08, y - .07);
    c.api.handleMouseMove({...move, altKey: true});
    near(c.api.cursorX.value, x + .08);
    near(c.api.cursorY.value, y - .07);
    c.api.handleMouseMove(move);
    near(c.api.cursorX.value, x);
    near(c.api.cursorY.value, y);
    assert.equal(c.api.alignmentGuides.value[0].kind, 'midpoint');
    c.api.drawGridNow();
    await c.api.handleMouseDown(move);
    const station = c.props.placedComponents.at(-1);
    assert.equal(station.type, 'node');
    near(station.x, x);
    near(station.y, y);
    assert.equal(c.api.alignmentGuides.value.length, 0);
  });
}

test('station midpoint dragging uses the node center and ignores disabled reference ports', async t => {
  const c = createCanvas([
    buffer({id: 'a', x: -6, y: 1, unloadPointEnabled: true}),
    buffer({id: 'b', x: 4, y: 1, loadPointEnabled: true}),
    {id: 'junction', type: 'node', stationType: 'junction', x: -2, y: -3},
  ]);
  t.after(() => c.dispose());
  c.api.ppm.value = 40;
  c.api.viewOrigin.value = {x: -12, y: 7};
  await c.api.handleMouseDown(c.pointer(-1.95, -3));
  const move = c.pointer(.65, 2.54);
  c.api.handleMouseMove(move);
  near(c.props.placedComponents[2].x, .5);
  near(c.props.placedComponents[2].y, 2.5);
  assert.equal(c.api.alignmentGuides.value[0].kind, 'midpoint');
  c.props.placedComponents[0].unloadPointEnabled = false;
  c.api.handleMouseMove(move);
  near(c.props.placedComponents[2].x, .6);
  assert.ok(!c.api.alignmentGuides.value.some(g => g.kind === 'midpoint'));
});

test('station midpoint drops its guide if a collision forces placement back to the grid', async t => {
  const c = createCanvas([
    buffer({id: 'a', x: -7, y: -1.5, unloadPointEnabled: true}),
    buffer({id: 'b', x: 4, y: -1.5, loadPointEnabled: true}),
    buffer({id: 'obstacle', x: -4.45, y: -1.5}),
  ]);
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'node', stationType: 'charging'};
  await vue.nextTick();
  c.api.handleMouseMove(c.pointer(.1, 0));
  near(c.api.cursorX.value, .1);
  assert.equal(c.api.alignmentGuides.value.length, 0);
});

test('placement centers on enabled rotated AGV ports and ignores disabled ports', async t => {
  const c = createCanvas([buffer({id: 'ref', x: 3, y: 2, rotationAngle: 90,
    agvLoadPointEnabled: true, agvLoadPoint: {x: 0, y: .7}})]);
  t.after(() => c.dispose());
  c.api.ppm.value = 50;
  c.api.viewOrigin.value = {x: -10, y: 6};
  c.props.activeControl = {type: 'buffer', name: 'Buffer', icon: 'buffer.svg'};
  await vue.nextTick();
  const move = c.pointer(5.25, -3);
  c.api.handleMouseMove(move);
  near(c.api.cursorX.value, 5.2);
  assert.equal(c.api.alignmentGuides.value[0].kind, 'port');
  c.props.placedComponents[0].agvLoadPointEnabled = false;
  c.api.handleMouseMove(move);
  near(c.api.cursorX.value, 5.25);
  c.props.placedComponents[0].agvLoadPointEnabled = true;
  await c.api.handleMouseDown(move);
  near(c.props.placedComponents.at(-1).x + 1.5, 5.2);
});

test('dragging aligns moving conveyor ports with shared AGV ports, centers and edges without drift', async t => {
  const c = createCanvas([
    buffer({x: -8, y: -6, unloadPointEnabled: true, unloadPoint: {x: .3, y: 0}}),
    buffer({id: 'ref', x: 3, y: 2, agvPortsEnabled: true,
      agvLoadPoint: {x: .7, y: 0}, agvUnloadPoint: {x: .7, y: 0}}),
  ]);
  t.after(() => c.dispose());
  c.api.ppm.value = 50;
  c.api.viewOrigin.value = {x: -10, y: 6};
  await c.api.handleMouseDown(c.pointer(-6.5, -4.5));
  for (const target of [5.2, 4.5, 3, 5.2]) {
    const move = c.pointer(target - .3 + .05, -4.5);
    c.api.handleMouseMove(move);
    const port = componentPorts.getComponentPortPosition(c.props.placedComponents[0], 'unloadPoint');
    near(port.x, target);
    const guide = c.api.alignmentGuides.value.find(g => g.axis === 'x');
    near(guide.value, target);
    assert.equal(guide.kind, 'port');
    c.api.handleMouseMove({...move, altKey: true});
    near(c.props.placedComponents[0].x + 1.8, target + .05);
    assert.equal(c.api.alignmentGuides.value.length, 0);
  }
});

test('a group snaps by a member port on the unlocked axis and preserves spacing', async t => {
  const c = createCanvas([
    buffer({id: 'a', x: -8, y: -5}),
    buffer({id: 'b', x: -4, y: -5, agvLoadPointEnabled: true, agvLoadPoint: {x: 0, y: .7}}),
    buffer({id: 'ref', x: 4, y: 1, loadPointEnabled: true, loadPoint: {x: 0, y: .4}}),
  ]);
  t.after(() => c.dispose());
  c.api.ppm.value = 50;
  c.api.viewOrigin.value = {x: -10, y: 6};
  c.props.selectedIds = ['a', 'b'];
  c.props.selectedId = 'a';
  await c.api.handleMouseDown(c.pointer(-6.5, -3.5));
  c.api.handleMouseMove(c.pointer(-6.48, 2.25, {shiftKey: true}));
  near(c.props.placedComponents[1].y + 2.2, 2.9);
  near(c.props.placedComponents[0].y, c.props.placedComponents[1].y);
  near(c.props.placedComponents[0].x, -8);
  assert.deepEqual([...c.api.alignmentGuides.value].map(g => g.axis), ['y']);
});

test('alignment ignores offscreen objects, connections and the dragged object itself', async (t) => {
  const c = createCanvas([
    buffer({ x: 0, y: 0 }),
    buffer({ id: 'offscreen', x: 0.025, y: 10000 }),
    { id: 'line', type: 'connectionLine', x: 0.025, y: 10, width: 3, height: 3 },
    { id: 'route', type: 'AGVpath', x: 0.025, y: 10, width: 3, height: 3, nodes: [] },
  ]); t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(1, 1));
  c.api.handleMouseMove(c.pointer(1.1, 1.1, { altKey: true }));
  near(c.props.placedComponents[0].x, 0.1);
  near(c.props.placedComponents[0].y, 0.1);
  assert.equal(c.api.alignmentGuides.value.length, 0);
});

test('Vue template and setup compile; zoom toolbar contains only fit-all', () => {
  const script = compileScript(descriptor, { id: 'canvas-test' });
  const template = compileTemplate({ source: descriptor.template.content, filename,
    id: 'canvas-test', compilerOptions: { bindingMetadata: script.bindings } });
  assert.deepEqual(template.errors, []);
  assert.equal((descriptor.template.content.match(/class="zoom-btn"/g) || []).length, 1);
  assert.match(descriptor.template.content, /@click="resetZoom"/);
});

test('wheel preserves the mouse world point, model dimensions and viewport bitmap at every scale', (t) => {
  const c = createCanvas([buffer()]); t.after(() => c.dispose());
  const model = JSON.stringify(c.props.placedComponents);
  const event = c.pointer(11.5, 11.5, { deltaY: -120, deltaMode: 0 });
  for (let i = 0; i < 45; i++) {
    c.api.handleWheel(event);
    const anchor = c.api.getCanvasMousePosition(event);
    near(anchor.x, 11.5); near(anchor.y, 11.5);
  }
  near(c.api.ppm.value, 1000);
  for (let i = 0; i < 90; i++) {
    c.api.handleWheel({ ...event, deltaY: 3, deltaMode: 1 });
    const anchor = c.api.getCanvasMousePosition(event);
    near(anchor.x, 11.5); near(anchor.y, 11.5);
  }
  assert.equal(JSON.stringify(c.props.placedComponents), model);
  c.api.imageCache.set('buffer.svg', { complete: true });
  c.api.drawGridNow();
  assert.equal(c.element.width, 2000);
  assert.equal(c.element.height, 1200);
});

for (const scale of [10, 45, 1000]) {
  test(`drag moves by 0.01m at ${scale}px/m, preserving grab offset and Shift axis lock`, async (t) => {
    const c = createCanvas([buffer({ x: 10.025 })]); t.after(() => c.dispose());
    c.api.ppm.value = scale;
    await c.api.handleMouseDown(c.pointer(10.7, 10.8));
    c.api.handleMouseMove(c.pointer(10.704, 10.8));
    near(c.props.placedComponents[0].x, 10.025);
    c.api.handleMouseMove(c.pointer(10.706, 10.8));
    near(c.props.placedComponents[0].x, 10.035);
    c.api.handleMouseMove(c.pointer(10.694, 10.806));
    near(c.props.placedComponents[0].x, 10.015);
    near(c.props.placedComponents[0].y, 10.01);
    c.api.handleMouseMove(c.pointer(11.96, 11.04, { shiftKey: true }));
    near(c.props.placedComponents[0].x, 11.285);
    near(c.props.placedComponents[0].y, 10);
    c.api.handleMouseUp();
    assert.equal(c.api.dragging.value, false);
  });
}

test('only middle-button pans; Space plus left-button selects a component; losing focus clears interaction', async (t) => {
  const c = createCanvas([buffer()]); t.after(() => c.dispose());
  const before = JSON.stringify(c.props.placedComponents);
  const initialOrigin = { ...c.api.viewOrigin.value };
  const event = c.pointer(11, 11, { button: 1 });
  await c.api.handleMouseDown(event);
  c.api.handleMouseMove({ ...event, clientX: event.clientX + 80, clientY: event.clientY + 40 });
  near(c.api.viewOrigin.value.x, initialOrigin.x - 8);
  near(c.api.viewOrigin.value.y, initialOrigin.y + 4);
  c.api.handleMouseLeave();
  assert.equal(c.api.panning.value, true);
  c.api.handleMouseUp();
  c.api.handleMouseEnter();
  c.api.handleCanvasKeyDown({ code: 'Space', preventDefault() {} });
  await c.api.handleMouseDown(c.pointer(11, 11));
  assert.equal(c.api.panning.value, false);
  assert.equal(c.api.dragging.value, true);
  c.api.handleWindowBlur();
  assert.equal(c.api.dragging.value, false);
  assert.equal(c.api.panning.value, false);
  assert.equal(JSON.stringify(c.props.placedComponents), before);
});

for (const reverse of [false, true]) {
  test(`left-button box selection works ${reverse ? 'backward' : 'forward'} across axes without panning`, async (t) => {
    const c = createCanvas([
      buffer({ x: -6, y: -3 }), buffer({ id: 'component-2', x: 2, y: 2 }),
      buffer({ id: 'partial', x: 9, y: 9 }), buffer({ id: 'outside', x: 30, y: 30 }),
      { id: 'station', type: 'node', x: 0, y: -5, width: 0, height: 0 },
    ]); t.after(() => c.dispose());
    const before = JSON.stringify(c.props.placedComponents);
    const origin = JSON.stringify(c.api.viewOrigin.value);
    const start = reverse ? [10, -10] : [-10, 10];
    const end = reverse ? [-10, 10] : [10, -10];
    await c.api.handleMouseDown(c.pointer(...start));
    assert.equal(c.api.panning.value, false);
    c.api.handleMouseMove(c.pointer(...end));
    assert.equal(c.api.selectionBox.value.moved, true);
    assert.deepEqual([...c.props.selectedIds], ['component-1', 'component-2', 'station']);
    for (const id of c.props.selectedIds) assert.equal(c.api.isComponentSelected(id), true);
    c.api.drawGridNow();
    c.api.handleMouseUp(c.pointer(...end));
    assert.equal(c.api.selectionBox.value, null);
    assert.equal(JSON.stringify(c.api.viewOrigin.value), origin);
    assert.equal(JSON.stringify(c.props.placedComponents), before);
    // 拖动已框选的一员，整组使用同一 0.01m 步长位移。
    await c.api.handleMouseDown(c.pointer(-4.5, -1.5));
    c.api.handleMouseMove(c.pointer(-4.24, -1.86, { altKey: true }));
    c.api.handleMouseUp();
    near(c.props.placedComponents[0].x, -5.74); near(c.props.placedComponents[0].y, -3.36);
    near(c.props.placedComponents[1].x, 2.26); near(c.props.placedComponents[1].y, 1.64);
    near(c.props.placedComponents[4].x, 0.26); near(c.props.placedComponents[4].y, -5.36);
    near(c.props.placedComponents[3].x, 30);
    assert.equal(c.props.selectedIds.length, 3);
  });
}

test('box selection cancels on Escape or pointer cancellation and a blank click clears selection', async (t) => {
  const c = createCanvas([buffer({ x: 1, y: 1 })]); t.after(() => c.dispose());
  c.props.selectedId = 'component-1'; c.props.selectedIds = ['component-1'];
  await c.api.handleMouseDown(c.pointer(-10, 10));
  c.api.handleMouseMove(c.pointer(10, -10));
  c.api.handleCanvasKeyDown({ key: 'Escape' });
  assert.equal(c.api.selectionBox.value, null);
  assert.deepEqual([...c.props.selectedIds], ['component-1']);
  await c.api.handleMouseDown(c.pointer(-20, 20));
  c.api.handleMouseMove(c.pointer(-10, 10));
  c.api.handlePointerCancel();
  assert.equal(c.api.selectionBox.value, null);
  assert.deepEqual([...c.props.selectedIds], ['component-1']);
  await c.api.handleMouseDown(c.pointer(-10, 10));
  const scale = c.api.ppm.value;
  c.api.handleWheel(c.pointer(-10, 10, { deltaY: -120, deltaMode: 0 }));
  near(c.api.ppm.value, scale);
  c.api.handleMouseUp();
  assert.deepEqual([...c.props.selectedIds], []);
  c.api.handleWheel(c.pointer(-10, 10, { deltaY: -120, deltaMode: 0 }));
  assert.ok(c.api.ppm.value > scale);
});

test('Escape returns a pending placement to selection and clears its preview', async (t) => {
  const item = buffer({x: 1, y: 1});
  const canvas = createCanvas([item], () => { canvas.props.activeControl = {type: 'select'}; });
  t.after(() => canvas.dispose());
  const tool = {type: 'buffer', name: '缓冲区', icon: 'buffer.svg'};
  canvas.props.selectedId = item.id;
  canvas.props.selectedIds = [item.id];
  canvas.props.activeControl = tool;
  await vue.nextTick();
  canvas.api.handleMouseMove(canvas.pointer(-8, 0));
  assert.equal(canvas.api.showCursor.value, true);
  canvas.api.handleCanvasKeyDown({key: 'Escape', target: {closest: () => true}});
  assert.equal(canvas.props.activeControl.type, 'buffer');
  canvas.api.handleCanvasKeyDown({key: 'Escape'});
  await vue.nextTick();
  assert.equal(canvas.props.activeControl.type, 'select');
  assert.equal(canvas.api.showCursor.value, false);
  assert.deepEqual([...canvas.props.selectedIds], [item.id]);

  canvas.props.activeControl = tool;
  await vue.nextTick();
  const pendingPlacement = canvas.api.handleMouseDown(canvas.pointer(-8, 0));
  canvas.api.handleCanvasKeyDown({key: 'Escape'});
  await pendingPlacement;
  assert.equal(canvas.props.activeControl.type, 'select');
  assert.deepEqual(Array.from(canvas.props.placedComponents, component => component.id), [item.id]);
});

test('middle-button panning preserves a multi-selection and never creates a selection rectangle', async (t) => {
  const c = createCanvas([buffer(), buffer({ id: 'second', x: 20 })]); t.after(() => c.dispose());
  c.props.selectedIds = ['component-1', 'second']; c.props.selectedId = 'component-1';
  const start = c.pointer(11, 11, { button: 1 });
  await c.api.handleMouseDown(start);
  c.api.handleMouseMove({ ...start, clientX: start.clientX + 120 });
  c.api.handleMouseUp();
  assert.equal(c.api.selectionBox.value, null);
  assert.equal(c.api.panning.value, false);
  assert.deepEqual([...c.props.selectedIds], ['component-1', 'second']);
  near(c.props.placedComponents[0].x, 10);
});

for (const scale of [10, 200]) {
  test(`box selection includes a complete connection line without requiring its endpoint objects at ${scale}px/m`, async (t) => {
    const c = createCanvas([
      buffer({ x: -11.5, y: -1.5 }), buffer({ id: 'second', x: 8.5, y: -1.5 }),
      { id: 'line', type: 'connectionLine', fromId: 'component-1', toId: 'second' },
      { id: 'orphan', type: 'connectionLine', fromId: 'missing', toId: 'second' },
    ]); t.after(() => c.dispose());
    c.api.ppm.value = scale;
    for (const [start, end] of [
      [[-12, 1], [12, -1]], [[12, -1], [-12, 1]],
    ]) {
      await c.api.handleMouseDown(c.pointer(...start));
      c.api.handleMouseMove(c.pointer(...end));
      c.api.handleMouseUp();
      assert.deepEqual([...c.props.selectedIds], ['line']);
      assert.equal(c.api.isComponentSelected('line'), true);
    }
    // 与控件一样，连接线也必须完整落入选框。
    await c.api.handleMouseDown(c.pointer(-2, 1));
    c.api.handleMouseMove(c.pointer(2, -1));
    c.api.handleMouseUp();
    assert.deepEqual([...c.props.selectedIds], []);
  });
}

test('AGV paths can be box selected in either drag direction only when the entire area is enclosed', async (t) => {
  const route = { id: 'route', type: 'AGVpath', pathWidth: 2,
    nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], cornerRadii: [3] };
  const bounds = agvGeometry.getPathBounds(route);
  for (const reverse of [false, true]) {
    const c = createCanvas([route]); t.after(() => c.dispose());
    const corner = reverse
      ? [[bounds.maxX + 1, bounds.maxY + 1], [bounds.minX - 1, bounds.minY - 1]]
      : [[bounds.minX - 1, bounds.minY - 1], [bounds.maxX + 1, bounds.maxY + 1]];
    await c.api.handleMouseDown(c.pointer(bounds.minX - 1, bounds.minY - 1));
    c.api.handleMouseMove(c.pointer(bounds.maxX - 1, bounds.maxY + 1));
    c.api.handleMouseUp();
    assert.deepEqual([...c.props.selectedIds], [], 'a box that cuts through the route must not select it');
    await c.api.handleMouseDown(c.pointer(...corner[0]));
    c.api.handleMouseMove(c.pointer(...corner[1]));
    c.api.handleMouseUp();
    assert.deepEqual([...c.props.selectedIds], ['route']);
    assert.equal(c.api.isComponentSelected('route'), true);
    assert.deepEqual(c.props.placedComponents[0].nodes, route.nodes, 'box selection does not move or alter the path');
  }
});

test('Ctrl-click adds a distant object and removes one object after box selection', async t => {
  const c = createCanvas([buffer({id: 'a', x: -8, y: 0}), buffer({id: 'b', x: -3, y: 0}),
    buffer({id: 'far', x: 8, y: 0})]);
  t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(-10, -2));
  c.api.handleMouseMove(c.pointer(2, 5));
  c.api.handleMouseUp();
  assert.deepEqual([...c.props.selectedIds], ['a', 'b']);
  for (const [x, expected] of [[9, ['a', 'b', 'far']], [-7, ['b', 'far']]]) {
    await c.api.handleMouseDown(c.pointer(x, 1, {ctrlKey: true}));
    c.api.handleMouseUp();
    assert.deepEqual([...c.props.selectedIds], expected);
  }
});

for (const modifier of ['shiftKey', 'ctrlKey']) test(modifier + '-click accumulates and toggles objects and connection lines, and labels also support it', async (t) => {
  const c = createCanvas([
    buffer({ x: -6, y: -3 }), buffer({ id: 'second', x: 2, y: 2 }),
    { id: 'line', type: 'connectionLine', fromId: 'component-1', toId: 'second' },
  ]); t.after(() => c.dispose());
  const before = JSON.stringify(c.props.placedComponents);
  const click = async (x, y, enabled = true) => {
    await c.api.handleMouseDown(c.pointer(x, y, { [modifier]: enabled }));
    c.api.handleMouseUp();
  };
  await click(-4.5, -1.5);
  await click(3.5, 3.5);
  await click(-0.5, 1);
  assert.deepEqual([...c.props.selectedIds], ['component-1', 'second', 'line']);
  await click(3.5, 3.5);
  assert.deepEqual([...c.props.selectedIds], ['component-1', 'line']);
  await click(-0.5, 1);
  assert.deepEqual([...c.props.selectedIds], ['component-1']);
  c.api.drawGridNow();
  const label = c.api.labelRects.get('second');
  await click(label.x + label.width / 2, label.y + label.height / 2);
  assert.deepEqual([...c.props.selectedIds], ['component-1', 'second']);
  assert.equal(JSON.stringify(c.props.placedComponents), before);
  await click(3.5, 3.5, false);
  assert.deepEqual([...c.props.selectedIds], ['second']);
});

test('Shift-drag preserves the group selection and axis lock instead of toggling the dragged object off', async (t) => {
  const c = createCanvas([buffer({ x: -6, y: -3 }), buffer({ id: 'second', x: 2, y: 2 })]);
  t.after(() => c.dispose());
  c.props.selectedIds = ['component-1', 'second']; c.props.selectedId = 'component-1';
  await c.api.handleMouseDown(c.pointer(-4.5, -1.5, { shiftKey: true }));
  c.api.handleMouseMove(c.pointer(-3.5, -1.2, { shiftKey: true, altKey: true }));
  c.api.handleMouseUp();
  assert.deepEqual([...c.props.selectedIds], ['component-1', 'second']);
  near(c.props.placedComponents[0].x, -5); near(c.props.placedComponents[0].y, -3);
  near(c.props.placedComponents[1].x, 3); near(c.props.placedComponents[1].y, 2);
});

test('fit-all includes distant components and AGV bends without changing the model', (t) => {
  const c = createCanvas([
    buffer({ x: -120, y: -80 }), buffer({ id: 'component-2', x: 310, y: 200 }),
    { id: 'path-1', type: 'AGVpath', nodes: [{ x: -115, y: -75 }, { x: 600, y: 440 }, { x: 310, y: 200 }] },
  ]); t.after(() => c.dispose());
  const before = JSON.stringify(c.props.placedComponents);
  c.api.ppm.value = 1000;
  c.api.viewOrigin.value = { x: 100, y: 100 };
  c.api.resetZoom();
  for (const point of [{ x: -120, y: -80 }, { x: 313, y: 203 }, { x: 600, y: 440 }]) {
    const px = (point.x - c.api.viewOrigin.value.x) * c.api.ppm.value;
    const py = (c.api.viewOrigin.value.y - point.y) * c.api.ppm.value;
    assert.ok(px >= 0 && px <= c.api.canvasWidth.value);
    assert.ok(py >= 0 && py <= c.api.canvasHeight.value);
  }
  assert.equal(JSON.stringify(c.props.placedComponents), before);
  const scale = c.api.ppm.value;
  c.api.resetZoom(); near(c.api.ppm.value, scale);
});

test('screen quadrants map to signed physical coordinates; buffers and stations can be placed in all four', async (t) => {
  for (const type of ['buffer', 'node']) {
    const c = createCanvas(); t.after(() => c.dispose());
    c.api.imageCache.set('buffer.svg', {complete: true});
    c.props.activeControl = { type, name: type, icon: 'buffer.svg' };
    await vue.nextTick();
    for (const [dx, dy] of [[100, -100], [-100, -100], [-100, 100], [100, 100], [0, 0]]) {
      const event = { clientX: 680 + dx, clientY: 400 + dy, button: 0, pointerId: 1, preventDefault() {} };
      const physical = c.api.getCanvasMousePosition(event);
      near(physical.x, dx / 10); near(physical.y, -dy / 10);
      await c.api.handleMouseDown(event);
      c.api.handleMouseUp();
      const placed = c.props.placedComponents.at(-1);
      const center = stations.getComponentCenter(placed);
      near(center.x, dx / 10);
      near(center.y, -dy / 10);
      assert.equal(placed.type, type);
    }
    assert.equal(c.props.placedComponents.length, 5);
  }
});

test('a buffer can cross both axes while dragging and retains signed coordinates in movement logs', async (t) => {
  const c = createCanvas([buffer({ x: 0.5, y: 0.5 })]); t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(2, 2));
  c.api.handleMouseMove(c.pointer(-2.1, -3.2, { altKey: true }));
  c.api.handleMouseUp();
  near(c.props.placedComponents[0].x, -3.6);
  near(c.props.placedComponents[0].y, -4.7);
  assert.match(c.events.find((e) => e.type === 'add-log').value, /\(-2.1 m, -3.2 m\)/);
});

test('AGV paths can be drawn and their bends dragged across negative coordinates', async (t) => {
  const c = createCanvas([
    { id: 'node-1', type: 'node', x: -5, y: 5, width: 0, height: 0 },
    { id: 'node-2', type: 'node', x: 5, y: -5, width: 0, height: 0 },
  ]); t.after(() => c.dispose());
  c.props.activeControl = { type: 'AGVpath', name: 'AGV路径' };
  await vue.nextTick();
  for (const [x, y] of [[-5, 5], [-10, -10], [5, -5]]) {
    await c.api.handleMouseDown(c.pointer(x, y));
    c.api.handleMouseUp();
  }
  const route = c.props.placedComponents.at(-1);
  assert.equal(route.type, 'AGVpath');
  near(route.nodes[1].x, -10); near(route.nodes[1].y, -10);
  c.props.activeControl = null;
  await vue.nextTick();
  c.props.selectedId = route.id;
  await c.api.handleMouseDown(c.pointer(-10, -10));
  c.api.handleMouseMove(c.pointer(-12.1, 2.3));
  c.api.handleMouseUp();
  near(route.nodes[1].x, -12.1); near(route.nodes[1].y, 2.3);
});

test('Y-up rendering keeps labels, editing positions and connection hit tests aligned', (t) => {
  const c = createCanvas([
    buffer({ x: -11.5, y: -11.5 }), buffer({ id: 'component-2', x: 8.5, y: 8.5 }),
    { id: 'line-1', type: 'connectionLine', fromId: 'component-1', toId: 'component-2' },
  ]); t.after(() => c.dispose());
  c.api.drawGridNow();
  assert.equal(c.api.hitTestComponent(-10, -10).id, 'component-1');
  const label = c.api.labelRects.get('component-1');
  assert.ok(label.y + label.height < -11.5, 'label is below the lower edge in physical coordinates');
  assert.equal(c.api.hitTestLabel(label.x + label.width / 2, label.y + label.height / 2).id, 'component-1');
  c.api.editingId.value = 'component-1';
  near(parseFloat(c.api.labelEditorStyle.value.top), 417);
  const line = c.props.placedComponents[2];
  const endpoints = c.api.resolveLineEndpoints(line);
  assert.ok(endpoints.start.y > endpoints.end.y, 'increasing physical Y goes upward on screen');
  assert.equal(c.api.hitTestConnectionLine(line, 0, 0), true);
});

function loadPropertyFields(bindings) {
  const panel = loadComponent('PropertyPanel', bindings, 'definition, updateField');
  const props = bindings.defineProps();
  const field = key => panel.definition.value.groups.flatMap(group => group.fields)
    .flatMap(entry => entry.fields ?? [entry]).find(entry => entry.key === key);
  const editor = key => loadComponent('properties/PropertyField', {
    defineProps: () => ({item: props.selectedItem, field: field(key), components: props.placedComponents}),
    defineEmits: () => (_, changes) => panel.updateField(changes),
    nextTick: callback => callback(),
  }, 'value, changeNumber, update');
  return {
    ...panel, field,
    read: key => editor(key).value.value,
    change: (key, event) => editor(key).changeNumber(event),
    select: (key, value) => editor(key).update(value),
  };
}

function loadComponent(name, bindings, exposed) {
  const file = path.resolve(__dirname, `../src/components/${name}.vue`);
  const {descriptor} = parse(fs.readFileSync(file, 'utf8'));
  const script = (descriptor.script?.content ?? '') + descriptor.scriptSetup.content
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\r?$/gm, '');
  return vm.runInNewContext(`${script}\n;({ ${exposed} })`, {
    ...agvGeometry,

    ...stations, ...shapeGeometry,
    ...propertyConfig,
    ...triangleUtils, ...wallUtils, ...wallRouteUtils,
    ...warehouseUtils,
    ...componentCollision,
    ...componentAppearance,
    singleInstanceMessages,

    ...componentPorts, ...agvConfigurationUtils, ...agvNetworkUtils, ...groupUtils, ...flowUtils,
    ...registryApi, ...inputRules, ...workstationProperties, ...connectionGeometry,
    createBootstrapTooltipDirective: () => ({}),
    AssemblyBufferProperties: {}, AssemblyTableProperties: {}, DisassemblyTableProperties: {},
    ...vue, onMounted() {}, onUnmounted() {}, onBeforeUnmount() {}, defineExpose() {},
    defineOptions() {}, useId: () => 'test-dialog', window: {innerWidth: 1440, innerHeight: 900},
    systemInputIcon: '',
    defineProps: () => name === 'WorkspaceLayout' ? {active: true} : {}, defineEmits: () => () => {}, ...bindings,
  });
}

test('AGV dialog stages endpoint geometry and child editors until apply or discard', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties, openComponentPropertyEditor, saveDialog, activeDialog');
  workspace.placedComponents.value.push(
    {id: 'a', type: 'node', stationType: 'junction', x: 0, y: 0},
    {id: 'b', type: 'node', stationType: 'junction', x: 10, y: 0},
    {id: 'path', type: 'AGVpath', fromId: 'a', toId: 'b', nodes: [{x: 0, y: 0}, {x: 10, y: 0}]},
  );
  workspace.openComponentProperties('path');
  workspace.stageComponentProperties({id: 'path', travelDirection: 'reverse', affectedEndpoint: 'to'});
  workspace.openComponentPropertyEditor({itemId: 'path', dialogType: 'connection-segment', rowIndex: 0});
  assert.equal(workspace.activeDialog.value.componentDraft, true);
  workspace.saveDialog({itemId: 'path', dialogType: 'connection-segment', properties: {connectionSegment: {index: 0, length: 15, angle: 0}}});
  assert.equal(workspace.placedComponents.value[1].x, 10);
  assert.equal(workspace.placedComponents.value[2].nodes[1].x, 10);
  assert.equal(workspace.componentPropertiesDraft.value.nodes[1].x, 15);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(workspace.placedComponents.value[1].x, 15);
  assert.equal(workspace.placedComponents.value[2].travelDirection, 'reverse');
  workspace.stageComponentProperties({id: 'path', connectionSegment: {index: 0, length: 20, angle: 0}});
  workspace.closeComponentProperties();
  assert.equal(workspace.placedComponents.value[1].x, 15);
  assert.equal(workspace.placedComponents.value[2].nodes[1].x, 15);
});

test('AGV dialog corner radius remains a draft when saved from its child editor', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, openComponentProperties, componentPropertiesDraft, openComponentPropertyEditor, saveDialog, applyComponentProperties');
  workspace.placedComponents.value.push({id: 'path', type: 'AGVpath', nodes: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 10}]});
  workspace.openComponentProperties('path');
  workspace.openComponentPropertyEditor({itemId: 'path', dialogType: 'connection-radius', rowIndex: 0});
  workspace.saveDialog({itemId: 'path', dialogType: 'connection-radius', radius: 2});
  assert.equal(workspace.placedComponents.value[0].cornerRadii, undefined);
  assert.equal(workspace.componentPropertiesDraft.value.cornerRadii[0], 2);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(workspace.placedComponents.value[0].cornerRadii[0], 2);
});

test('station dialog stages type and geometry, applies linked paths and discards unsaved changes', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  const item = {id: 'station-dialog', type: 'node', stationType: 'junction', x: 10, y: 10, width: 3, height: 3, index: 1};
  workspace.handleComponentPlaced(item);
  workspace.placedComponents.value.push({id: 'station-path', type: 'AGVpath', fromId: item.id, nodes: [{x: 10, y: 10}, {x: 20, y: 10}]});
  workspace.openComponentProperties(item.id);
  workspace.stageComponentProperties({id: item.id, stationType: 'parking', width: 4, height: 2, centerX: 12, centerY: 14, rotationAngle: 35, shadowColor: '#abcdef'});
  assert.equal(workspace.placedComponents.value[0].stationType, 'junction');
  assert.equal(workspace.componentPropertiesDraft.value.x, 12);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  const saved = workspace.placedComponents.value[0];
  assert.equal(saved.stationType, 'parking');
  assert.equal(saved.rotationAngle, 35);
  assert.equal(saved.shadowColor, '#abcdef');
  assert.equal(workspace.placedComponents.value[1].nodes[0].x, 12);
  assert.equal(workspace.placedComponents.value[1].nodes[0].y, 14);
  workspace.stageComponentProperties({id: item.id, stationType: 'junction', centerX: 99});
  workspace.closeComponentProperties();
  assert.equal(saved.stationType, 'parking');
  assert.equal(saved.x, 12);
});

test('elevator stations share lift time across panel, dialog, undo and station type changes', () => {
  const w = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleUpdateComponentProperties, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties, undoCanvasEdit');
  const id = 'lift';
  w.placedComponents.value = [
    {id, type: 'node', stationType: 'junction', x: 0, y: 0, width: 3, height: 3, index: 1},
    {id: 'other', type: 'node', stationType: 'elevator', x: 20, y: 0, index: 2},
  ];
  const current = () => w.placedComponents.value[0];
  const panel = loadComponent('PropertyPanel', {
    defineProps: () => ({get selectedItem() { return current(); }}),
    defineEmits: () => (_, patch) => w.handleUpdateComponentProperties(patch),
  }, 'updateField');
  panel.updateField({stationType: 'elevator'});
  assert.equal(current().index, 1);
  assert.equal(current().liftTime, 0);
  panel.updateField({liftTime: 5.75});
  for (const liftTime of [-1, NaN, Infinity]) panel.updateField({liftTime});
  assert.equal(current().liftTime, 5.75);
  w.openComponentProperties(id);
  w.stageComponentProperties({id, liftTime: 12.5, rotationAngle: 45, width: 4, height: 2, centerX: 1, centerY: 2});
  assert.equal(w.componentPropertiesDraft.value.liftTime, 12.5);
  assert.equal(current().liftTime, 5.75);
  assert.equal(w.applyComponentProperties().error, undefined);
  assert.deepEqual(['liftTime','rotationAngle','width','height','x','y'].map(k => current()[k]), [12.5,45,4,2,1,2]);
  w.stageComponentProperties({id, liftTime: 20});
  w.closeComponentProperties();
  assert.equal(current().liftTime, 12.5);
  w.undoCanvasEdit();
  assert.equal(current().liftTime, 5.75);
  panel.updateField({stationType: 'parking'});
  panel.updateField({liftTime: 100});
  panel.updateField({stationType: 'elevator'});
  assert.equal(current().liftTime, 5.75);
});

test('station dialog numeric fields reject invalid input and emit center coordinates', () => {
  const changes = [];
  const item = vue.reactive({type: 'node', stationType: 'junction', x: 2, y: 3, width: 3, height: 3});
  const dialog = loadComponent('ComponentPropertiesDialog', {
    defineProps: () => ({item}),
  }, 'activeTab, tabs');
  assert.equal(dialog.tabs.value, propertyConfig.getPropertyDefinition('node').groups);
  const group = dialog.tabs.value.find(entry => entry.id === dialog.activeTab.value);
  const renderer = loadComponent('properties/PropertyRenderer', {
    defineProps: () => ({item, group}),
  }, 'visibleFields');
  const keys = () => Array.from(renderer.visibleFields.value, field => field.key);
  assert.deepEqual(keys(), ['stationType', 'rotationAngle', 'coordinates']);
  item.stationType = 'parking';
  assert.deepEqual(keys(), ['stationType', 'rotationAngle', 'width', 'height', 'shape', 'coordinates']);
  function change(key, value) {
    const field = group.fields.flatMap(part => part.fields ?? [part]).find(part => part.key === key);
    loadComponent('properties/PropertyField', {
      defineProps: () => ({item, field}),
      defineEmits: () => (event, patch) => changes.push(patch),
    }, 'changeNumber').changeNumber({target: {value}});
  }
  change('rotationAngle', '360');
  change('width', '0');
  change('centerX', '');
  assert.equal(changes.length, 0);
  change('centerY', '-4.25');
  assert.equal(changes[0].centerY, -4.25);
});

test('input properties restore defaults, stage rule edits, cancel and save independently', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties, openComponentPropertyEditor, saveDialog, activeDialog');
  workspace.handleComponentPlaced({id: 'source', type: 'systemInput', name: '输入', index: 1, x: 0, y: 0, width: 3, height: 3});
  const item = workspace.placedComponents.value[0];
  assert.equal(item.generationInterval, 60);
  assert.equal(item.inputCloseEnabled, false);
  workspace.openComponentProperties(item.id);
  assert.equal(workspace.componentPropertiesDraft.value.id, item.id);
  workspace.stageComponentProperties({id: item.id, generationInterval: 12.125, inputCloseTime: 30, inputCloseEnabled: true});
  workspace.stageComponentProperties({id: item.id, maxOutputCount: -1});
  assert.equal(item.generationInterval, 60);
  assert.equal(workspace.componentPropertiesDraft.value.maxOutputCount, 100);
  workspace.openComponentPropertyEditor({itemId: item.id, dialogType: 'input-rule'});
  assert.ok(workspace.applyComponentProperties().error);
  const rows = [{...inputRules.createInputRule(), partType: 'Bolt', relativeWeight: 10}];
  workspace.saveDialog({itemId: item.id, dialogType: 'input-rule', properties: {inputRuleRows: rows}});
  assert.equal(item.inputRuleRows[0].partType, 'Part1');
  assert.equal(workspace.componentPropertiesDraft.value.inputRuleRows[0].partType, 'Bolt');
  workspace.closeComponentProperties();
  assert.equal(item.generationInterval, 60);
  workspace.openComponentProperties(item.id);
  workspace.stageComponentProperties({id: item.id, generationInterval: 12.125, inputRuleRows: rows});
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(item.generationInterval, 12.125);
  assert.equal(item.inputRuleRows[0].partType, 'Bolt');
});

test('assembly dialog stages geometry, buffer and recipes until apply and discards canceled edits', () => {
  const assembly = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/utils/assemblyTable.js'), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/export /g, '') + '\n;({getAssemblyTableError, copyAssemblyRows})',
    {isValidTimeDistribution: () => true});
  const buffer = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/utils/assemblyBuffer.js'), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/export /g, '') + '\n;({getAssemblyBufferError})');
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true}), ...assembly, ...buffer},
    'placedComponents, handleComponentPlaced, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  workspace.handleComponentPlaced({id: 'assembly', type: 'assemblyWorkstation', name: 'Assembly', index: 1, x: 0, y: 0, width: 3, height: 3});
  const item = workspace.placedComponents.value[0];
  workspace.openComponentProperties(item.id);
  assert.equal(workspace.componentPropertiesDraft.value.id, item.id);
  const recipes = [{partType: 'A', name: '', fillColor: '#123456', outputQuantity: 1,
    assemblyTime: {distribution: 'constant', parameters: [60]}, setupTime: {distribution: 'constant', parameters: [0]},
    components: [{partType: 'Part1', quantity: 2, name: 'Part'}]}];
  workspace.stageComponentProperties({id: item.id, width: 4, rotationAngle: 30, bufferCapacity: 2,
    bufferAllocations: [{partType: 'Part1', capacity: 2}], assemblyRows: recipes});
  assert.equal(item.width, 3);
  assert.equal(item.assemblyRows, undefined);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(item.width, 4);
  assert.equal(item.rotationAngle, 30);
  assert.equal(item.bufferCapacity, 2);
  assert.equal(item.assemblyRows[0].components[0].name, 'Part');
  workspace.stageComponentProperties({id: item.id, assemblyRows: [], width: 5});
  workspace.closeComponentProperties();
  assert.equal(item.width, 4);
  assert.equal(item.assemblyRows.length, 1);
});

test('disassembly dialog stages geometry, buffer and recipes until apply and discards canceled edits', () => {
  const assembly = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/utils/disassemblyTable.js'), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/export /g, '') + '\n;({getDisassemblyTableError, copyDisassemblyRows})',
    {isValidTimeDistribution: () => true});
  const buffer = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src/utils/assemblyBuffer.js'), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/export /g, '') + '\n;({getAssemblyBufferError})');
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true}), ...assembly, ...buffer},
    'placedComponents, handleComponentPlaced, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  workspace.handleComponentPlaced({id: 'assembly', type: 'disassemblyWorkstation', name: 'Assembly', index: 1, x: 0, y: 0, width: 3, height: 3});
  const item = workspace.placedComponents.value[0];
  workspace.openComponentProperties(item.id);
  assert.equal(workspace.componentPropertiesDraft.value.id, item.id);
  const recipes = [{partType: 'A', name: '', fillColor: '#123456', inputQuantity: 1,
    disassemblyTime: {distribution: 'constant', parameters: [60]}, setupTime: {distribution: 'constant', parameters: [0]},
    outputs: [{partType: 'Part1', quantity: 2, name: 'Part'}]}];
  workspace.stageComponentProperties({id: item.id, width: 4, rotationAngle: 30, bufferCapacity: 2,
    bufferAllocations: [{partType: 'Part1', capacity: 2}], disassemblyRows: recipes});
  assert.equal(item.width, 3);
  assert.equal(item.disassemblyRows, undefined);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(item.width, 4);
  assert.equal(item.rotationAngle, 30);
  assert.equal(item.bufferCapacity, 2);
  assert.equal(item.disassemblyRows[0].outputs[0].name, 'Part');
  workspace.stageComponentProperties({id: item.id, disassemblyRows: [], width: 5});
  workspace.closeComponentProperties();
  assert.equal(item.width, 4);
  assert.equal(item.disassemblyRows.length, 1);
});

test('input dialog stages geometry and both port groups, and rejects collisions atomically', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  workspace.handleComponentPlaced({id: 'source', type: 'systemInput', name: '输入', index: 1, x: 0, y: 0, width: 3, height: 3});
  const item = workspace.placedComponents.value[0];
  const center = stations.getComponentCenter(item);
  workspace.openComponentProperties(item.id);
  workspace.stageComponentProperties({id: item.id, width: 4, height: 2, rotationAngle: 32.25});
  for (const group of ['conveyor', 'agv']) workspace.stageComponentProperties({id: item.id, portAvailability: {group, enabled: true}});
  workspace.stageComponentProperties({id: item.id, portOffset: {key: 'unloadPoint', point: {x: 0, y: 0}}});
  workspace.stageComponentProperties({id: item.id, portOffset: {key: 'agvUnloadPoint', point: {x: 0.25, y: 0.25}}});
  assert.equal(item.width, 3);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agv'), false);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(item.width, 4);
  assert.equal(item.height, 2);
  near(stations.getComponentCenter(item).x, center.x);
  near(stations.getComponentCenter(item).y, center.y);
  assert.equal(item.rotationAngle, 32.25);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'conveyor'), true);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agv'), true);
  near(componentPorts.getComponentPortOffset(item, 'agvUnloadPoint').x, .25);
  near(componentPorts.getComponentPortOffset(item, 'agvUnloadPoint').y, .25);
  workspace.placedComponents.value.push({id: 'obstacle', type: 'rectangularObstacle', x: 5, y: 0, width: 2, height: 3});
  workspace.stageComponentProperties({id: item.id, width: 12, generationInterval: 20});
  assert.ok(workspace.applyComponentProperties().error);
  assert.equal(item.width, 4);
  assert.equal(item.generationInterval, 60);
  assert.equal(workspace.componentPropertiesDraft.value.width, 12);
  workspace.closeComponentProperties();
  assert.equal(item.width, 4);
});

test('input field and rule editors validate values without mutating saved settings', () => {
  const item = {id: 'source', type: 'systemInput', generationInterval: 60, inputRuleRows: [inputRules.createInputRule()]};
  const events = [];
  const fields = loadComponent('InputPropertiesFields', {defineProps: () => ({item}), defineEmits: () => (name, payload) => events.push({name, payload})},
    'values, changeInterval, changeNumber');
  assert.equal(fields.values.value.inputCloseEnabled, false);
  const invalid = {target: {value: '0'}};
  fields.changeInterval(invalid);
  assert.equal(invalid.target.value, '1:0');
  assert.equal(events.length, 0);
  fields.changeInterval({target: {value: '2:03.125'}});
  assert.equal(events[0].payload.generationInterval, 123.125);
  const editor = loadComponent('InputRuleDialog', {defineProps: () => ({item}), defineEmits: () => (name, payload) => events.push({name, payload})},
    'rows, save, error');
  editor.rows.value[0].partType = 'Bolt';
  assert.equal(item.inputRuleRows[0].partType, 'Part1');
  editor.rows.value[0].relativeWeight = 0;
  assert.ok(editor.error.value);
  const count = events.length;
  editor.save();
  assert.equal(events.length, count);
  editor.rows.value[0].relativeWeight = 10;
  assert.equal(editor.error.value, '');
  editor.save();
  assert.equal(events.at(-1).payload.properties.inputRuleRows[0].partType, 'Bolt');
});

test('default rules preserve probability weights while dropping obsolete dimensions', () => {
  const rows = ['A', 'B'].map((partType, index) => ({...inputRules.createInputRule(index), partType,
    relativeWeight: index === 0 ? 10 : 5, length: 500, width: 400, probability: 0.5}));
  const events = [];
  const editor = loadComponent('InputRuleDialog', {
    defineProps: () => ({item: {id: 'source', inputRuleRows: rows}}),
    defineEmits: () => (_, payload) => events.push(payload),
  }, 'rows, save, error, probabilities');
  assert.deepEqual(Array.from(editor.probabilities.value), [2 / 3, 1 / 3]);
  editor.save();
  const saved = events[0].properties.inputRuleRows;
  assert.deepEqual(Array.from(saved, row => [row.partType, row.relativeWeight]), [['A', 10], ['B', 5]]);
  for (const row of saved) {
    assert.equal('length' in row, false);
    assert.equal('width' in row, false);
    assert.equal('probability' in row, false);
  }
  for (const count of [-1, Infinity, NaN, '']) {
    editor.rows.value[0].relativeWeight = count;
    assert.ok(editor.error.value);
  }
  editor.rows.value[0].relativeWeight = 0.5;
  editor.rows.value[1].relativeWeight = 0.25;
  assert.equal(editor.error.value, '');
  assert.deepEqual(Array.from(editor.probabilities.value), [2 / 3, 1 / 3]);
  editor.rows.value[0].relativeWeight = Number.MAX_VALUE;
  editor.rows.value[1].relativeWeight = Number.MAX_VALUE;
  assert.deepEqual(Array.from(editor.probabilities.value), [0.5, 0.5]);
  editor.rows.value[0].relativeWeight = 0;
  assert.equal(editor.error.value, '');
  assert.deepEqual(Array.from(editor.probabilities.value), [0, 1]);
  editor.rows.value[1].relativeWeight = 0;
  assert.ok(editor.error.value);
});

test('input rule editor rejects duplicate category names until renamed', () => {
  const events = [];
  const editor = loadComponent('InputRuleDialog', {
    defineProps: () => ({item: {id: 'source'}}),
    defineEmits: () => (_, payload) => events.push(payload),
  }, 'rows, addRow, save, error');
  editor.addRow();
  for (const name of ['Part1', ' Part1 ']) {
    editor.rows.value[1].partType = name;
    assert.match(editor.error.value, /第 2 行与第 1 行.*重复/);
    editor.save();
    assert.equal(events.length, 0);
  }
  editor.rows.value[0].partType = '螺栓';
  editor.rows.value[1].partType = '螺栓';
  editor.rows.value[1].relativeWeight = 0;
  assert.match(editor.error.value, /重复/);
  editor.save();
  assert.equal(events.length, 0);
  editor.rows.value[1].partType = '螺母';
  assert.equal(editor.error.value, '');
  editor.save();
  assert.equal(events.length, 1);
});

test('input categories reuse the smallest free Part number after deletion and renaming', () => {
  const editor = loadComponent('InputRuleDialog', {
    defineProps: () => ({item: {id: 'source'}}), defineEmits: () => () => {},
  }, 'rows, selected, addRow, removeRow');
  const names = () => Array.from(editor.rows.value, row => row.partType);
  assert.deepEqual(names(), ['Part1']);
  editor.addRow();
  assert.deepEqual(names(), ['Part1', 'Part2']);
  editor.selected.value = 0;
  editor.removeRow();
  editor.addRow();
  assert.deepEqual(names(), ['Part2', 'Part1']);
  editor.rows.value[0].partType = 'Bolt';
  editor.addRow();
  assert.deepEqual(names(), ['Bolt', 'Part1', 'Part2']);
  editor.addRow();
  assert.deepEqual(names(), ['Bolt', 'Part1', 'Part2', 'Part3']);
  editor.rows.value = [];
  editor.addRow();
  assert.deepEqual(names(), ['Part1']);
});

test('remaining production controls retain placement, geometry edits and workstation settings', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, handleUpdateComponentProperties, openComponentProperties, stageComponentProperties, applyComponentProperties');
  for (const [index, type] of ['systemInput', 'assemblyWorkstation', 'disassemblyWorkstation', 'buffer', 'workstation'].entries()) {
    workspace.handleComponentPlaced({id: type, type, name: type, index: 1, x: index * 10, y: 0, width: 3, height: 3});
    workspace.handleUpdateComponentProperties({id: type, rotationAngle: 32.25});
    assert.equal(workspace.placedComponents.value[index].rotationAngle, 32.25);
  }
  workspace.openComponentProperties('workstation');
  workspace.stageComponentProperties({id: 'workstation', processingTime: 90.125, setupTime: 2});
  assert.equal(workspace.applyComponentProperties().error, undefined);
  const station = workspace.placedComponents.value.at(-1);
  assert.equal(station.processingTime, 90.125);
  assert.equal(station.setupTime, 2);
  assert.equal(workstationProperties.parseGenerationInterval('1:30.125', {allowZero: true}), 90.125);
});

test('AGV width edits are ignored while corner radius edits still apply', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleUpdateComponentProperties');
  const route = {id: 'route', type: 'AGVpath', nodes: [{x: 0, y: 0}, {x: 8, y: 0}, {x: 8, y: 8}]};
  workspace.placedComponents.value.push(route);
  workspace.handleUpdateComponentProperties({id: route.id, pathWidth: 2.5});
  assert.equal(route.pathWidth, undefined);
  workspace.handleUpdateComponentProperties({id: route.id, connectionRadius: {index: 0, radius: 2}});
  assert.equal(route.cornerRadii[0], 2);
  workspace.handleUpdateComponentProperties({id: route.id, cornerRadii: [3]});
  assert.equal(route.cornerRadii[0], 3);
});

test('rotation buttons turn the icon and footprint about the same center without moving its links', (t) => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties, handleUpdateComponentPosition');
  workspace.placedComponents.value.push(
    buffer({id: 'rotated', x: -3, y: -1, width: 6, height: 2}),
    buffer({id: 'other', x: 9, y: -1, width: 2, height: 2}),
    {id: 'line', type: 'connectionLine', fromId: 'rotated', toId: 'other'},
    {id: 'station', type: 'node', stationType: 'parking', x: 2, y: 10, width: 6, height: 2},
  );
  const [item, , line, station] = workspace.placedComponents.value;
  const props = vue.reactive({selectedItem: item});
  const panel = loadPropertyFields({
    defineProps: () => props,
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update),
  });
  const canvas = createCanvas(workspace.placedComponents.value);
  t.after(() => canvas.dispose());
  const centerBefore = stations.getComponentCenter(item);
  const lineLength = connectionGeometry.getConnectionGeometry(line, workspace.placedComponents.value).length;
  const endpoints = canvas.api.resolveLineEndpoints(line);
  assert.equal(canvas.api.hitTestComponent(2, 0).id, item.id);

  panel.updateField({rotationDelta: 1});
  assert.equal(item.quarterTurns, 1);
  assert.deepEqual(stations.getComponentCenter(item), centerBefore);
  assert.deepEqual(canvas.api.resolveLineEndpoints(line), endpoints);
  assert.deepEqual([panel.read('width'), panel.read('height')], [6, 2]);
  assert.equal(canvas.api.hitTestComponent(0, 2).id, item.id);
  assert.equal(canvas.api.hitTestComponent(2, 0).id, line.id);
  const rotations = [];
  const ctx = canvas.element.getContext();
  ctx.rotate = angle => rotations.push(angle);
  canvas.api.drawGridNow();
  assert.ok(rotations.includes(Math.PI / 2));
  const label = canvas.api.labelRects.get(item.id);
  near(label.x + label.width / 2, centerBefore.x);
  assert.ok(label.y + label.height < -3);

  panel.change('height', {target: {value: '4'}});
  assert.deepEqual([panel.read('width'), panel.read('height'), item.width, item.height], [6, 4, 6, 4]);
  assert.deepEqual(stations.getComponentCenter(item), centerBefore);
  assert.equal(connectionGeometry.getConnectionGeometry(line, workspace.placedComponents.value).length, lineLength);
  panel.updateField({rotationDelta: -1});
  assert.deepEqual([item.quarterTurns, panel.read('width'), panel.read('height')], [0, 6, 4]);

  props.selectedItem = station;
  panel.updateField({rotationDelta: -1});
  assert.deepEqual([station.x, station.y, station.quarterTurns], [2, 10, 3]);
  assert.equal(canvas.api.hitTestComponent(2, 12).id, station.id);
  assert.equal(canvas.api.hitTestComponent(4, 10), null);
  props.selectedItem = line;
  panel.updateField({rotationDelta: 1});
  assert.equal(line.quarterTurns, undefined);
});

function loadExports(file, fields) {
  return vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../src', file), 'utf8')
    .replace(/export (const|function) /g, '$1 ') + `\n;({${fields}})`);
}

const shortcuts = {
  ...loadExports('config/shortcuts.js', 'shortcutBindings,shortcutLabels'),
  ...loadExports('utils/shortcuts.js', 'installShortcuts,loadShortcutBindings,saveShortcutBindings,formatShortcutBinding,normalizeShortcutBinding'),
};

test('canvas model placement movement resizing and undo work at distant negative coordinates', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, handleUpdateComponentPosition, handleUpdateComponentProperties, undoCanvasEdit');
  workspace.handleComponentPlaced(buffer({id: 'far', x: -1000, y: -800}));
  assert.equal(workspace.placedComponents.value.length, 1);
  workspace.handleUpdateComponentPosition({id: 'far', x: 1200, y: -900});
  const item = workspace.placedComponents.value[0];
  assert.equal(item.x, 1200);
  assert.equal(item.y, -900);
  workspace.handleUpdateComponentProperties({id: 'far', width: 100, height: 80});
  assert.equal(item.width, 100);
  assert.equal(item.height, 80);
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value[0].width, 3);
  assert.equal(workspace.placedComponents.value[0].x, 1200);
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value[0].x, -1000);
  assert.equal(workspace.placedComponents.value[0].y, -800);
});

test('canvas places nodes and drags components beyond the initial viewport', async (t) => {
  const canvas = createCanvas([]);
  t.after(() => canvas.dispose());
  canvas.api.viewOrigin.value = {x: -550, y: 630};
  canvas.props.activeControl = {type: 'node', name: 'Station'};
  await vue.nextTick();
  await canvas.api.handleMouseDown(canvas.pointer(-500, 600));
  canvas.api.handleMouseUp();
  const node = canvas.props.placedComponents[0];
  assert.equal(node.x, -500);
  assert.equal(node.y, 600);
  canvas.props.activeControl = null;
  await vue.nextTick();
  await canvas.api.handleMouseDown(canvas.pointer(-500, 600));
  canvas.api.handleMouseMove(canvas.pointer(-480, 580, {altKey: true}));
  canvas.api.handleMouseUp();
  assert.equal(node.x, -480);
  assert.equal(node.y, 580);
});

test('rectangular obstacle hatching fills its footprint at every zoom with constant pixel spacing', (t) => {
  const obstacle = buffer({id: 'pillar', type: 'rectangularObstacle', icon: 'rectangularObstacle.svg',
    x: -3, y: -2, width: 6, height: 4});
  const canvas = createCanvas([obstacle]);
  t.after(() => canvas.dispose());
  canvas.api.imageCache.set(obstacle.icon, {complete: true});
  canvas.props.selectedId = obstacle.id;
  const ctx = canvas.element.getContext();
  let path;
  let hatches;
  let outline;
  let icons = 0;
  let corners = [];
  ctx.beginPath = () => { path = []; };
  ctx.moveTo = (x, y) => path.push([x, y]);
  ctx.lineTo = (x, y) => path.push([x, y]);
  ctx.stroke = () => {
    if (ctx.strokeStyle === '#64748b') hatches = {path, lineWidth: ctx.lineWidth};
  };
  ctx.strokeRect = (...bounds) => { outline = bounds; };
  ctx.drawImage = () => { icons++; };
  ctx.arc = (x, y, radius) => corners.push([x, y, radius]);
  const render = scale => {
    canvas.api.ppm.value = scale;
    canvas.api.viewOrigin.value = {x: -canvas.api.canvasWidth.value / (2 * scale), y: canvas.api.canvasHeight.value / (2 * scale)};
    corners = [];
    canvas.api.drawGridNow();
    assert.deepEqual(outline, [-3 * scale, -2 * scale, 6 * scale, 4 * scale]);
    assert.deepEqual(corners, [[-3 * scale, -2 * scale, 3.5], [-3 * scale, 2 * scale, 3.5],
      [3 * scale, -2 * scale, 3.5], [3 * scale, 2 * scale, 3.5]]);
    assert.equal(hatches.lineWidth, 1);
    near((hatches.path[2][0] - hatches.path[0][0]) / Math.SQRT2, 8);
    near(hatches.path[1][0] - hatches.path[0][0], -(hatches.path[1][1] - hatches.path[0][1]));
    return hatches.path.length;
  };
  const normalCount = render(10);
  assert.ok(render(20) > normalCount);
  canvas.props.selectedId = null;
  corners = [];
  canvas.api.drawGridNow();
  assert.equal(corners.length, 0);
  assert.equal(icons, 0);
  assert.equal(componentPorts.getComponentPorts(obstacle).length, 0);
});

test('circular obstacles draw a round outline and resize around their center through both editing paths', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleComponentPlaced, handleUpdateComponentProperties, handleResizeObstacleEdge, beginCanvasEdit, endCanvasEdit, undoCanvasEdit');
  workspace.handleComponentPlaced(buffer({id: 'block', x: 3, y: -1, width: 2, height: 2}));
  const canvas = createCanvas(workspace.placedComponents.value, undefined, {
    'component-placed': workspace.handleComponentPlaced,
    'resize-obstacle-edge': workspace.handleResizeObstacleEdge,
    'canvas-drag-start': workspace.beginCanvasEdit,
    'canvas-drag-end': workspace.endCanvasEdit,
  });
  t.after(() => canvas.dispose());
  canvas.props.activeControl = {type: 'circularObstacle', name: '圆形障碍物', icon: 'circularObstacle.svg'};
  await vue.nextTick();
  await canvas.api.handleMouseDown(canvas.pointer(0, 0, {altKey: true}));
  canvas.api.handleMouseUp();
  const circle = workspace.placedComponents.value[1];
  assert.deepEqual([circle.width, circle.height], [3, 3]);
  assert.equal(canvas.api.hitTestComponent(1.4, 1.4), null);
  assert.equal(canvas.api.hitTestComponent(0, 1).id, circle.id);

  canvas.props.activeControl = null;
  canvas.props.selectedId = circle.id;
  await vue.nextTick();
  const arcs = [];
  canvas.element.getContext().arc = (x, y, radius) => arcs.push([x, y, radius]);
  canvas.api.drawGridNow();
  assert.ok(arcs.some(([x, y, radius]) => x === 0 && y === 0 && radius === 1.5 * canvas.api.ppm.value));
  assert.equal(arcs.filter(([, , radius]) => radius === 3.5).length, 4);
  assert.equal(canvas.api.imageCache.has(circle.icon), false);

  const panel = loadPropertyFields({
    defineProps: () => ({get selectedItem() { return workspace.placedComponents.value[1]; }}),
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update),
  });
  const setRadius = value => {
    const target = {value};
    panel.change('circleRadius', {target});
    return target.value;
  };
  assert.equal(setRadius('2'), '2');
  assert.equal(setRadius('0'), '2');
  assert.equal(setRadius('3.1'), '2');
  await canvas.api.handleMouseDown(canvas.pointer(2, 0));
  canvas.api.handleMouseMove(canvas.pointer(4, 0));
  canvas.api.handleMouseUp();
  near(panel.read('circleRadius'), 3);
  assert.deepEqual({...stations.getComponentCenter(circle)}, {x: 0, y: 0});
  workspace.undoCanvasEdit();
  near(panel.read('circleRadius'), 2);

  assert.equal(setRadius('2.6'), '2.6');
  assert.equal(setRadius('2.5'), '2.5');
});

test('rectangular obstacles can be placed and resized using the same physical collision footprint', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleComponentPlaced, handleUpdateComponentPosition, handleUpdateComponentProperties');
  workspace.handleComponentPlaced(buffer({id: 'buffer', x: 4, y: -1.5}));
  const canvas = createCanvas(workspace.placedComponents.value, undefined, {'component-placed': workspace.handleComponentPlaced});
  t.after(() => canvas.dispose());
  canvas.props.activeControl = {type: 'rectangularObstacle', name: '矩形障碍物', icon: 'rectangularObstacle.svg'};
  await vue.nextTick();
  await canvas.api.handleMouseDown(canvas.pointer(0, 0, {altKey: true}));
  const obstacle = workspace.placedComponents.value[1];
  assert.deepEqual([obstacle.width, obstacle.height], [3, 3]);
  const panel = loadPropertyFields({
    defineProps: () => ({selectedItem: obstacle}),
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update),
  });
  assert.equal(Boolean(panel.field('width')), true);
  panel.change('width', {target: {value: '8'}});
  assert.equal(obstacle.width, 8, 'the obstacle can touch the buffer');
  panel.change('width', {target: {value: '9'}});
  assert.equal(obstacle.width, 8, 'an intersecting resize is rejected');
  panel.updateField({rotationDelta: 1});
  const footprint = stations.getComponentFootprint(obstacle);
  assert.deepEqual([footprint.x, footprint.y, footprint.width, footprint.height], [-1.5, -4, 3, 8]);
});

test('a selected obstacle edge resizes a rotated footprint up to contact and undo restores the entire drag', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced, ' +
    'handleResizeObstacleEdge, beginCanvasEdit, endCanvasEdit, undoCanvasEdit');
  workspace.handleComponentPlaced(buffer({id: 'buffer', x: 3, y: -1, width: 2, height: 2}));
  workspace.handleComponentPlaced(buffer({id: 'pillar', type: 'rectangularObstacle', x: -2, y: -1, width: 4, height: 2, quarterTurns: 1}));
  const items = workspace.placedComponents.value;
  const obstacle = items[1];
  const canvas = createCanvas(items, undefined, {
    'canvas-drag-start': workspace.beginCanvasEdit,
    'canvas-drag-end': workspace.endCanvasEdit,
    'resize-obstacle-edge': workspace.handleResizeObstacleEdge,
  });
  t.after(() => canvas.dispose());
  canvas.props.selectedId = obstacle.id;
  const box = () => ({...stations.getComponentFootprint(obstacle)});
  canvas.api.handleMouseMove(canvas.pointer(1.2, 0));
  assert.equal(canvas.api.cursorStyle.value, 'ew-resize');
  await canvas.api.handleMouseDown(canvas.pointer(1.2, 0));
  canvas.api.handleMouseMove(canvas.pointer(1.2, 3));
  assert.deepEqual(box(), {x: -1, y: -2, width: 2, height: 4});
  canvas.api.handleMouseMove(canvas.pointer(2.2, 0));
  assert.deepEqual(box(), {x: -1, y: -2, width: 3, height: 4});
  canvas.api.handleMouseMove(canvas.pointer(15, 0));
  canvas.api.handleMouseUp();
  assert.deepEqual(box(), {x: -1, y: -2, width: 4, height: 4});

  workspace.undoCanvasEdit();
  assert.deepEqual({...stations.getComponentFootprint(workspace.placedComponents.value[1])}, {x: -1, y: -2, width: 2, height: 4});
});

test('obstacle corners are visual only and the other three edges resize without canvas limits', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced, ' +
    'handleResizeObstacleEdge');
  workspace.handleComponentPlaced(buffer({id: 'obstacle', type: 'rectangularObstacle', x: -2, y: -2, width: 4, height: 4}));
  const [obstacle] = workspace.placedComponents.value;
  const canvas = createCanvas(workspace.placedComponents.value, undefined, {'resize-obstacle-edge': workspace.handleResizeObstacleEdge});
  t.after(() => canvas.dispose());
  canvas.props.selectedId = obstacle.id;
  const drag = async (start, end) => {
    await canvas.api.handleMouseDown(canvas.pointer(...start));
    canvas.api.handleMouseMove(canvas.pointer(...end));
    canvas.api.handleMouseUp();
  };
  await drag([2, 2], [5, 5]);
  assert.deepEqual([obstacle.x, obstacle.y, obstacle.width, obstacle.height], [-2, -2, 4, 4]);
  assert.equal(canvas.events.some(event => event.type === 'resize-obstacle-edge' || event.type === 'update-component-position'), false);
  await drag([-2, 0], [-20, 1]);
  assert.deepEqual([obstacle.x, obstacle.y, obstacle.width, obstacle.height], [-20, -2, 22, 4]);
  canvas.api.handleMouseMove(canvas.pointer(0, 2));
  assert.equal(canvas.api.cursorStyle.value, 'ns-resize');
  await drag([0, 2], [1, 8]);
  assert.deepEqual([obstacle.y, obstacle.height], [-2, 10]);
  await drag([0, -2], [0, 10]);
  near(obstacle.height, 0.01);
  near(obstacle.y + obstacle.height, 8);
});

test('touching decimal bounds release even when roundoff leaves microscopic overlap', () => {
  const a = {x: .1, y: 0, width: .2, height: 1};
  const b = {x: .3, y: 0, width: 1, height: 1};
  near(componentCollision.resolveComponentDrag([a], [b], {x: -.01, y: 0}).x, -.01);
  near(componentCollision.resolveComponentDrag([b], [a], {x: .01, y: 0}).x, .01);
  near(componentCollision.resolveComponentDrag([a], [b], {x: .01, y: 0}).x, 0);
});

for (const axis of ['x', 'y']) for (const sign of [-1, 1]) {
  test('touching drag releases on the first pixel and snaps again on return ' + axis + sign, async t => {
    const a = buffer({id: 'a', x: 0, y: 0});
    const b = buffer({id: 'b', x: 0, y: 0, [axis]: -3 * sign});
    const c = createCanvas([a, b]);
    t.after(() => c.dispose());
    c.api.ppm.value = 50;
    c.api.viewOrigin.value = {x: -10, y: 7};
    await c.api.handleMouseDown(c.pointer(1.5, 1.5));
    const move = pixels => c.api.handleMouseMove(c.pointer(
      1.5 + (axis === 'x' ? sign * pixels / 50 : 0),
      1.5 + (axis === 'y' ? sign * pixels / 50 : 0)));
    move(1);
    near(a[axis], sign * .02);
    assert.ok(!c.api.alignmentGuides.value.some(g => g.axis === axis));
    move(4);
    near(a[axis], sign * .08);
    move(10);
    near(a[axis], sign * .2);
    move(3);
    near(a[axis], 0);
    move(-10);
    near(a[axis], 0);
  });
}

test('touching drag releases parallel rotated edges on a small outward movement', async t => {
  const a = buffer({x: -1, y: -1, width: 2, height: 2, rotationAngle: 45});
  const b = {...a, id: 'b', x: Math.SQRT2 - 1, y: Math.SQRT2 - 1};
  const c = createCanvas([a, b]);
  t.after(() => c.dispose());
  c.api.ppm.value = 50;
  c.api.viewOrigin.value = {x: -10, y: 7};
  await c.api.handleMouseDown(c.pointer(0, 0));
  c.api.handleMouseMove(c.pointer(-.02, -.02));
  near(a.x, -1.02);
  near(a.y, -1.02);
});

test('dragging cannot jump through a component and can slide along its edge', async (t) => {
  const moving = buffer({id: 'moving', x: -6, y: 0});
  const obstacle = buffer({id: 'obstacle', x: 0, y: -4, width: 4, height: 14});
  const c = createCanvas([moving, obstacle]);
  t.after(() => c.dispose());
  await c.api.handleMouseDown(c.pointer(-4.5, 1.5));
  c.api.handleMouseMove(c.pointer(15, 1.5, {altKey: true}));
  assert.deepEqual([moving.x, moving.y], [-3, 0]);
  c.api.handleMouseMove(c.pointer(15, 5.5, {altKey: true}));
  assert.deepEqual([moving.x, moving.y], [-3, 4]);
  c.api.handleMouseUp();
});

test('group drag checks each physical footprint, allowing an obstacle between members', async (t) => {
  const bottom = buffer({id: 'bottom', x: -6, y: 0});
  const top = buffer({id: 'top', x: -6, y: 10});
  const gap = buffer({id: 'gap', x: 0, y: 5});
  const wall = buffer({id: 'wall', x: 5, y: 10});
  const c = createCanvas([bottom, top, gap, wall]);
  t.after(() => c.dispose());
  c.props.selectedIds = [bottom.id, top.id];
  c.props.selectedId = bottom.id;
  await c.api.handleMouseDown(c.pointer(-4.5, 1.5));
  c.api.handleMouseMove(c.pointer(20, 1.5, {altKey: true}));
  c.api.handleMouseUp();
  assert.deepEqual([bottom.x, bottom.y, top.x, top.y], [2, 0, 2, 10]);
});

test('placement and property edits allow touching but reject intersecting footprints', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, handleComponentPlaced, handleUpdateComponentPosition, handleUpdateComponentProperties');
  workspace.handleComponentPlaced(buffer({id: 'moving', x: 0, y: 0, width: 6, height: 2}));
  workspace.handleComponentPlaced(buffer({id: 'side', x: 6, y: 0}));
  workspace.handleComponentPlaced(buffer({id: 'above', x: 2, y: 3}));
  workspace.handleComponentPlaced(buffer({id: 'rejected', x: 5.9, y: 0}));
  assert.equal(workspace.placedComponents.value.length, 3);

  const c = createCanvas(workspace.placedComponents.value, undefined, {'component-placed': workspace.handleComponentPlaced});
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'buffer', name: '缓冲区', icon: 'buffer.svg'};
  await vue.nextTick();
  await c.api.handleMouseDown(c.pointer(1.5, 1, {altKey: true}));
  assert.equal(c.events.filter(event => event.type === 'component-placed').length, 0);
  await c.api.handleMouseDown(c.pointer(10.5, 1.5, {altKey: true}));
  assert.equal(workspace.placedComponents.value.at(-1).x, 9);

  const [item] = workspace.placedComponents.value;
  const panel = loadPropertyFields({
    defineProps: () => ({selectedItem: item}),
    defineEmits: () => (type, value) => (type === 'update-component-position'
      ? workspace.handleUpdateComponentPosition(value) : workspace.handleUpdateComponentProperties(value)),
  });
  const width = {target: {value: '10'}};
  panel.change('width', width);
  panel.change('width', width);
  assert.equal(width.target.value, '6');
  const center = {target: {value: '5'}};
  panel.change('centerX', center);
  assert.equal(center.target.value, '3');
  panel.updateField({rotationDelta: 1});
  assert.deepEqual([item.x, item.width, item.quarterTurns], [0, 6, undefined]);
});

test('an already overlapping layout can be separated without increasing the overlap', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentPosition');
  workspace.placedComponents.value.push(buffer({id: 'left', x: 0, y: 0}), buffer({id: 'right', x: 2, y: 0}));
  const right = workspace.placedComponents.value[1];
  workspace.handleUpdateComponentPosition({id: 'right', x: 1, y: 0});
  assert.equal(right.x, 2);
  workspace.handleUpdateComponentPosition({id: 'right', x: 2.5, y: 0});
  assert.equal(right.x, 2.5);
  workspace.handleUpdateComponentPosition({id: 'right', x: 3, y: 0});
  assert.equal(right.x, 3);
});

test('Ctrl+C and Ctrl+V snapshot a box selection, fill gaps and undo each paste as a group', async t => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, selectedIds, designCanvas, handleSelectComponents, canCopyComponents, canPasteComponents, copyComponents, pasteComponents, undoCanvasEdit');
  const c = createCanvas([
    buffer({x: -6, y: 0, bufferAllocations: [{partType: 'A', capacity: 7}]}),
    buffer({id: 'component-3', index: 3, x: 1, y: 0}),
    buffer({id: 'component-5', index: 5, x: 7, y: 0}),
  ]);
  t.after(() => c.dispose());
  workspace.placedComponents.value = c.props.placedComponents;
  workspace.designCanvas.value = vue.markRaw(c.api);
  await c.api.handleMouseDown(c.pointer(-8, 6));
  c.api.handleMouseMove(c.pointer(5, -2));
  c.api.handleMouseUp(c.pointer(5, -2));
  workspace.handleSelectComponents(c.props.selectedIds);
  const target = Object.assign(new EventTarget(), {
    document: {activeElement: null},
    closest: selector => selector === '[data-workspace-panel]' ? {dataset: {workspacePanel: 'canvas'}} : null,
  });
  let mount, unmount;
  const app = loadComponent('../App', {...shortcuts, window: target,
    onMounted: fn => { mount = fn; }, onBeforeUnmount: fn => { unmount = fn; }}, 'workspaceRefs');
  app.workspaceRefs.set(1, workspace);
  mount();
  t.after(unmount);
  const press = key => !target.dispatchEvent(Object.assign(new Event('keydown', {cancelable: true}), {key, ctrlKey: true}));
  assert.equal(press('v'), false);
  assert.equal(press('c'), true);
  const items = workspace.placedComponents.value;
  items[0].bufferAllocations[0].capacity = 8;
  target.document.activeElement = {closest: () => true};
  assert.equal(press('v'), false);
  target.document.activeElement = null;
  assert.equal(press('v'), true);
  assert.deepEqual(items.slice(3).map(item => item.index), [2, 4]);
  assert.deepEqual([...workspace.selectedIds.value], items.slice(3).map(item => item.id));
  assert.ok(items[3].x > 10);
  near(items[4].x - items[3].x, 7);
  assert.equal(items[3].bufferAllocations[0].capacity, 7);
  items[3].bufferAllocations[0].capacity = 9;
  press('v');
  assert.equal(items[5].bufferAllocations[0].capacity, 7);
  assert.equal(items[0].bufferAllocations[0].capacity, 8);
  assert.equal(new Set(items.map(item => item.id)).size, 7);
  assert.ok(items[5].x > items[4].x + 3);
  press('z');
  assert.equal(workspace.placedComponents.value.length, 5);
  workspace.handleSelectComponents(['component-1']);
  press('c');
  press('v');
  assert.equal(workspace.placedComponents.value.length, 6);
  assert.equal(workspace.placedComponents.value[5].index, 6);
});

test('pasted stations fill subtype gaps and internal paths follow the copied endpoints', t => {
  const items = [
    {id: 'path', type: 'AGVpath', index: 1, fromId: 'a', toId: 'b', nodes: [{x: 0,y: 0}, {x: 6,y: 0}]},
    {id: 'a', type: 'node', stationType: 'parking', name: '停车', index: 2, x: 0, y: 0},
    {id: 'b', type: 'node', stationType: 'charging', name: '充电', index: 1, x: 6, y: 0},
  ];
  const c = createCanvas(items);
  t.after(() => c.dispose());
  const [path, a, b] = c.api.prepareCopies(structuredClone(items));
  assert.deepEqual([a.index, b.index, path.index], [1, 2, 2]);
  assert.deepEqual([path.fromId, path.toId], [a.id, b.id]);
  assert.deepEqual([path.fromName, path.toName], ['停车1', '充电2']);
  assert.deepEqual(path.nodes.map(p => p.x), [a.x, b.x]);
});

test('Ctrl+Z undoes the last canvas edit while leaving editable controls to handle their own undo', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced, undoCanvasEdit');
  const target = Object.assign(new EventTarget(), {document: {activeElement: null}, localStorage: {
    getItem: () => '{"copy-components":{"button":4}}',
  }});
  let mount;
  let unmount;
  const app = loadComponent('../App', {
    ...shortcuts, window: target,
    onMounted: callback => { mount = callback; },
    onBeforeUnmount: callback => { unmount = callback; },
  }, 'workspaceRefs, activeShortcutBindings');
  app.workspaceRefs.set(1, workspace);
  workspace.handleComponentPlaced(buffer({id: 'first'}));
  workspace.handleComponentPlaced(buffer({id: 'second', x: 15}));
  mount();
  assert.equal(app.activeShortcutBindings.value['copy-components'].button, 4);
  assert.equal(shortcuts.formatShortcutBinding(app.activeShortcutBindings.value['undo-canvas-edit']), 'Ctrl + Z');

  const press = (modifiers = {}) => {
    const event = Object.assign(new Event('keydown', {cancelable: true}), {key: 'z', ctrlKey: true, ...modifiers});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  target.document.activeElement = {closest: selector => selector.includes('input')};
  assert.equal(press(), false);
  assert.equal(workspace.placedComponents.value.length, 2);
  target.document.activeElement = null;
  assert.equal(press({shiftKey: true}), false);
  assert.equal(press(), true);
  assert.deepEqual(Array.from(workspace.placedComponents.value, item => item.id), ['first']);
  assert.equal(press({repeat: true}), true);
  assert.equal(workspace.placedComponents.value.length, 1);
  assert.equal(press(), true);
  assert.equal(workspace.placedComponents.value.length, 0);
  unmount();
});

test('canvas undo groups pointer moves and restores a batch deletion with its connections', async (t) => {
  const workspace = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.id},
    'placedComponents, designCanvas, selectedIds, handleComponentPlaced, handleSelectComponents, handleKeyDown, ' +
    'handleUpdateComponentPositions, handleUpdateComponentProperties, beginCanvasEdit, endCanvasEdit, undoCanvasEdit');
  workspace.handleComponentPlaced(buffer({id: 'a', x: 0, y: 0}));
  workspace.handleComponentPlaced(buffer({id: 'b', x: 10, y: 0}));
  workspace.handleComponentPlaced({id: 'line', type: 'connectionLine', fromId: 'a', toId: 'b'});
  workspace.handleSelectComponents(['a', 'b']);
  const canvas = createCanvas(workspace.placedComponents.value, undefined, {
    'canvas-drag-start': workspace.beginCanvasEdit,
    'canvas-drag-end': workspace.endCanvasEdit,
    'update-component-positions': workspace.handleUpdateComponentPositions,
  });
  t.after(() => canvas.dispose());
  canvas.props.selectedIds = ['a', 'b'];
  canvas.props.selectedId = 'a';
  workspace.designCanvas.value = canvas.api;
  const positions = () => Array.from(workspace.placedComponents.value.slice(0, 2), item => [item.x, item.y]);
  await canvas.api.handleMouseDown(canvas.pointer(1, 1));
  canvas.api.handleMouseMove(canvas.pointer(3, 4, {altKey: true}));
  await vue.nextTick();
  canvas.api.handleMouseMove(canvas.pointer(4, 5, {altKey: true}));
  canvas.api.handleMouseUp();
  assert.deepEqual(positions(), [[3, 4], [13, 4]]);

  workspace.handleUpdateComponentProperties({id: 'a', width: 5});
  workspace.handleUpdateComponentProperties({id: 'a', width: 5});
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value[0].width, 3);
  assert.deepEqual(positions(), [[3, 4], [13, 4]]);
  workspace.undoCanvasEdit();
  assert.deepEqual(positions(), [[0, 0], [10, 0]]);

  workspace.handleKeyDown({key: 'Delete', preventDefault() {}});
  assert.equal(workspace.placedComponents.value.length, 0);
  workspace.undoCanvasEdit();
  assert.deepEqual(Array.from(workspace.placedComponents.value, item => item.id), ['a', 'b', 'line']);
  assert.deepEqual(Array.from(workspace.selectedIds.value), ['a', 'b']);
});

test('Ctrl+A selects all model objects or the active console tab according to the focused panel', (t) => {
  const workspace = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.id},
    'placedComponents, selectedIds, consolePanel, canSelectAll, selectAll, handleSelectComponent, handleKeyDown, undoCanvasEdit');
  workspace.placedComponents.value.push(
    buffer({id: 'input'}), buffer({id: 'output'}),
    {id: 'link', type: 'connectionLine', fromId: 'input', toId: 'output'},
  );
  let selectedContent;
  const doc = {
    getSelection() {
      return {
        removeAllRanges() { selectedContent = null; },
        addRange(range) { selectedContent = range.content; },
      };
    },
    createRange() {
      return {selectNodeContents(content) { this.content = content; }};
    },
  };
  const consoleView = loadComponent('ConsolePanel', {defineProps: () => ({logs: []})},
    'logList, consoleContent, activeTab, selectVisibleContent');
  consoleView.logList.value = vue.markRaw({ownerDocument: doc});
  consoleView.consoleContent.value = vue.markRaw({ownerDocument: doc});
  workspace.consolePanel.value = {selectVisibleContent: consoleView.selectVisibleContent};

  let activePanel = 'model-tree';
  let editing = false;
  const target = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    localStorage: {getItem: () => null},
    closest(selector) {
      if (selector === '[data-workspace-panel]') return {dataset: {workspacePanel: activePanel}};
      if (editing && selector.includes('input')) return this;
      return null;
    },
  });
  let mount, unmount;
  const app = loadComponent('../App', {
    ...shortcuts, window: target,
    onMounted: callback => { mount = callback; },
    onBeforeUnmount: callback => { unmount = callback; },
  }, 'workspaceRefs');
  app.workspaceRefs.set(1, workspace);
  mount();
  t.after(unmount);
  const ctrlA = () => {
    const event = Object.assign(new Event('keydown', {cancelable: true}), {key: 'a', ctrlKey: true});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(ctrlA(), true);
  assert.deepEqual([...workspace.selectedIds.value], ['input', 'output', 'link']);
  workspace.handleSelectComponent('input');
  editing = true;
  assert.equal(ctrlA(), false, 'the search field keeps native select all');
  assert.deepEqual([...workspace.selectedIds.value], ['input']);
  editing = false;
  activePanel = 'canvas';
  assert.equal(ctrlA(), true);
  assert.deepEqual([...workspace.selectedIds.value], ['input', 'output', 'link']);

  activePanel = 'console';
  assert.equal(ctrlA(), true);
  assert.equal(selectedContent, consoleView.logList.value);
  consoleView.activeTab.value = 'console';
  assert.equal(ctrlA(), true);
  assert.equal(selectedContent, consoleView.consoleContent.value);
  const deleteKey = {key: 'Delete', target, preventDefault() {}};
  workspace.handleKeyDown(deleteKey);
  assert.equal(workspace.placedComponents.value.length, 3, 'Delete in the console leaves the model selection intact');
  activePanel = 'properties';
  assert.equal(ctrlA(), false);
  activePanel = 'model-tree';
  assert.equal(ctrlA(), true);
  assert.equal(selectedContent, null);
  workspace.handleKeyDown(deleteKey);
  assert.equal(workspace.placedComponents.value.length, 0);
  workspace.undoCanvasEdit();
  assert.equal(workspace.placedComponents.value.length, 3);
});

test('floating windows can move and resize within the viewport and let the editor consume Escape', () => {
  let emittedClose = 0;
  let recording = true;
  const floating = loadComponent('Dialog', {
    defineProps: () => ({dialogType: 'component-properties', defaultWidth: 480, defaultHeight: 260}),
    defineEmits: () => (event, nativeEvent) => {
      if (event === 'keydown' && recording) nativeEvent.preventDefault();
      if (event === 'close') emittedClose++;
    },
    window: {innerWidth: 1000, innerHeight: 700},
  }, 'dialog, bounds, startInteraction, moveInteraction, endInteraction, handleKeyDown');
  floating.dialog.value = {focus() {}};
  let captured;
  const handle = {
    setPointerCapture: id => { captured = id; },
    hasPointerCapture: id => captured === id,
    releasePointerCapture: () => { captured = null; },
  };
  const pointer = (clientX, clientY) => ({
    button: 0, pointerId: 1, clientX, clientY, currentTarget: handle, preventDefault() {},
  });
  floating.startInteraction(pointer(300, 130), 'move');
  floating.moveInteraction(pointer(900, 600));
  floating.endInteraction(pointer(900, 600));
  assert.equal(captured, null);
  assert.equal(floating.bounds.left, 520);
  assert.equal(floating.bounds.top, 440);
  floating.startInteraction(pointer(999, 699), 'se');
  floating.moveInteraction(pointer(950, 730));
  floating.endInteraction(pointer(950, 730));
  assert.equal(floating.bounds.width, 431);
  assert.equal(floating.bounds.height, 260);
  const escape = () => Object.assign(new Event('keydown', {cancelable: true}), {key: 'Escape'});
  floating.handleKeyDown(escape());
  assert.equal(emittedClose, 0);
  recording = false;
  floating.handleKeyDown(escape());
  assert.equal(emittedClose, 1);
});

test('shortcut settings record a draft, rebind on save and load the preference at the next start', () => {
  const stored = new Map();
  const target = Object.assign(new EventTarget(), {
    document: {activeElement: null},
    localStorage: {getItem: key => stored.get(key) ?? null, setItem: (key, data) => stored.set(key, data)},
  });
  let executions = 0;
  const createApp = () => {
    let mount;
    let unmount;
    const app = loadComponent('../App', {
      ...shortcuts, window: target,
      onMounted: callback => { mount = callback; },
      onBeforeUnmount: callback => { unmount = callback; },
    }, 'workspaceRefs, activeShortcutBindings, showShortcutSettings, openShortcutSettings, saveShortcutSettings');
    app.workspaceRefs.set(1, {canCopyComponents: () => true, copyComponents: () => { executions++; }});
    mount();
    return {app, unmount};
  };
  const {app, unmount} = createApp();
  app.openShortcutSettings();
  assert.equal(app.showShortcutSettings.value, true);
  let emitted;
  const settings = loadComponent('Dialog', {
    ...shortcuts, defineProps: () => ({dialogType: 'shortcut-settings', bindings: app.activeShortcutBindings.value}),
    defineEmits: () => (event) => { emitted = event; },
  }, 'draft, recordingId, toggleRecording, recordKey, recordMouse, restoreDefaults');
  const send = (type, fields) => {
    const event = Object.assign(new Event(type, {cancelable: true}), fields);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const placement = 'continuous-placement';
  assert.equal(shortcuts.formatShortcutBinding(settings.draft.value[placement]), 'Ctrl + 鼠标左键');
  settings.toggleRecording(placement);
  settings.recordKey({key: 'Shift', preventDefault() {}});
  assert.equal(settings.draft.value[placement].hold, 'shiftKey');
  const command = 'copy-components';
  const defaultCopy = {key: 'c', ctrlKey: true};
  const forward = {button: 4, buttons: 16};
  settings.toggleRecording(command);
  settings.recordMouse({...forward, preventDefault() {}});
  assert.equal(settings.draft.value[command].button, 4);
  assert.equal(app.activeShortcutBindings.value[command].key, 'c');
  settings.toggleRecording(command);
  settings.recordKey({key: 'R', ctrlKey: true, shiftKey: true, preventDefault() {}});
  assert.equal(shortcuts.formatShortcutBinding(settings.draft.value[command]), 'Ctrl + Shift + R');
  target.document.activeElement = {closest: selector => selector.includes('dialog')};
  send('keydown', defaultCopy);
  assert.equal(executions, 0);
  target.document.activeElement = null;
  assert.equal(send('keydown', defaultCopy), true);
  assert.equal(executions, 1);
  app.saveShortcutSettings(settings.draft.value);
  assert.equal(app.showShortcutSettings.value, false);
  assert.equal(send('keydown', defaultCopy), false);
  assert.equal(send('keydown', {key: 'R', ctrlKey: true}), false);
  const combination = {key: 'R', ctrlKey: true, shiftKey: true};
  assert.equal(send('keydown', combination), true);
  assert.equal(send('keydown', {...combination, repeat: true}), true);
  assert.equal(executions, 2);
  unmount();

  const restarted = createApp();
  assert.equal(restarted.app.activeShortcutBindings.value[placement].hold, 'shiftKey');
  assert.equal(restarted.app.activeShortcutBindings.value[command].key, 'r');
  send('keydown', combination);
  assert.equal(executions, 3);
  settings.toggleRecording(command);
  const escape = Object.assign(new Event('keydown', {cancelable: true}), {key: 'Escape'});
  settings.recordKey(escape);
  assert.equal(settings.recordingId.value, null);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(emitted, undefined);
  settings.restoreDefaults();
  restarted.app.saveShortcutSettings(settings.draft.value);
  assert.equal(send('keydown', combination), false);
  assert.equal(send('keydown', defaultCopy), true);
  assert.equal(executions, 4);
  restarted.unmount();
});

test('workstations initialize fixed durations and preserve supplied values', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced');
  workspace.handleComponentPlaced(buffer({id: 'machine-1', type: 'workstation'}));
  workspace.handleComponentPlaced(buffer({id: 'machine-2', x: 15, type: 'workstation', processingTime: 0, setupTime: 1.005}));
  const [first, second] = workspace.placedComponents.value;
  assert.equal(first.processingTime, 60);
  assert.equal(first.setupTime, 0);
  assert.equal(second.processingTime, 0);
  assert.equal(second.setupTime, 1.005);
});

test('parallel workstation properties initialize defaults, validate edits and preserve unique equipment IDs', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced, handleUpdateComponentProperties');
  workspace.handleComponentPlaced(buffer({id: 'parallel-1', type: 'parallelWorkstation'}));
  workspace.handleComponentPlaced(buffer({id: 'parallel-2', x: 15, type: 'parallelWorkstation', equipmentCount: 4}));
  const [first, second] = workspace.placedComponents.value;
  assert.equal(first.equipmentCount, 1);
  assert.equal(first.processingTime, 60);
  assert.equal(first.setupTime, 0);
  const originalId = first.equipmentIds[0];
  const props = vue.reactive({item: first});
  let updates = 0;
  const panel = loadComponent('EquipmentProperties', {
    defineProps: () => props,
    defineEmits: () => (event, value) => { updates++; workspace.handleUpdateComponentProperties({id: first.id, ...value}); },
  }, 'updateCapacity, update, config');
  panel.updateCapacity('equipmentCount', {target: {value: '4'}});
  assert.equal(first.equipmentIds.length, 4);
  assert.equal(first.equipmentIds[0], originalId);
  assert.equal(new Set([...first.equipmentIds, ...second.equipmentIds]).size, 8);
  panel.updateCapacity('equipmentCount', {target: {value: '4'}});
  assert.equal(updates, 1, 'blur does not commit the same count twice');
  for (const raw of ['', '0', '-1', '1.5', 'Infinity', '9007199254740992']) {
    const event = {target: {value: raw}};
    panel.updateCapacity('equipmentCount', event);
    assert.equal(event.target.value, '4');
    workspace.handleUpdateComponentProperties({id: first.id, equipmentCount: Number(raw)});
    assert.equal(first.equipmentCount, 4);
  }
  panel.update('processingTime', {target: {value: '93784.005'}});
  panel.update('setupTime', {target: {value: '0.001'}});
  assert.equal(first.processingTime, 93784.005);
  assert.equal(first.setupTime, .001);
  const invalid = {target: {value: '-1'}};
  panel.update('setupTime', invalid);
  assert.equal(invalid.target.value, '0.001');
  const removedIds = Array.from(first.equipmentIds.slice(1));
  panel.updateCapacity('equipmentCount', {target: {value: '1'}});
  panel.updateCapacity('equipmentCount', {target: {value: '4'}});
  assert.equal(first.equipmentIds[0], originalId);
  assert.ok(first.equipmentIds.slice(1).every(id => !removedIds.includes(id)));
  const restored = JSON.parse(JSON.stringify(first));
  workstationProperties.ensureParallelWorkstationEquipment(restored);
  assert.deepEqual(Array.from(restored.equipmentIds), Array.from(first.equipmentIds));
  props.item = second;
  assert.equal(panel.config('processingTime').parameters[0], 60);
  assert.equal(panel.config('setupTime').parameters[0], 0);
  const file = path.resolve(__dirname, '../src/components/ComponentPropertiesDialog.vue');
  const {descriptor} = parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(compileTemplate({source: descriptor.template.content, filename: file, id: 'parallel-properties'}).errors, []);
});

test('individual ports allow mixed conveyor load and AGV unload for every production type', () => {
  for (const type of ['workstation', 'parallelWorkstation', 'assemblyWorkstation', 'disassemblyWorkstation', 'buffer']) {
    const item = {type};
    componentPorts.setComponentPortsEnabled(item, 'loadPoint', true);
    componentPorts.setComponentPortsEnabled(item, 'agvUnloadPoint', true);
    assert.equal(componentPorts.areComponentPortsEnabled(item, 'loadPoint'), true);
    assert.equal(componentPorts.areComponentPortsEnabled(item, 'unloadPoint'), false);
    assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvLoadPoint'), false);
    assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvUnloadPoint'), true);
    componentPorts.setComponentPortsEnabled(item, 'loadPoint', false);
    assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvUnloadPoint'), true);
    const restored = JSON.parse(JSON.stringify(item));
    assert.equal(componentPorts.areComponentPortsEnabled(restored, 'loadPoint'), false);
    assert.equal(componentPorts.areComponentPortsEnabled(restored, 'agvUnloadPoint'), true);
  }
});

test('individual ports override legacy groups without changing their siblings', () => {
  const item = {type: 'assemblyWorkstation', conveyorPortsEnabled: true, agvPortsEnabled: true};
  componentPorts.setComponentPortsEnabled(item, 'loadPoint', false);
  componentPorts.setComponentPortsEnabled(item, 'agvUnloadPoint', false);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'loadPoint'), false);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'unloadPoint'), true);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvLoadPoint'), true);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvUnloadPoint'), false);
  const source = {type: 'systemInput'};
  componentPorts.setComponentPortsEnabled(source, 'loadPoint', true);
  assert.equal(componentPorts.areComponentPortsEnabled(source, 'loadPoint'), false);
});

test('individual ports control conveyor routing and canvas endpoint selection', (t) => {
  const from = {id: 'from', type: 'workstation', x: 0, y: 0, width: 4, height: 4, unloadPointEnabled: true, loadPointEnabled: false};
  const to = {id: 'to', type: 'buffer', x: 10, y: 0, width: 4, height: 4, loadPointEnabled: true, unloadPointEnabled: false};
  const line = {type: 'connectionLine', fromId: 'from', toId: 'to'};
  assert.equal(connectionGeometry.getConnectionGeometry(line, [from, to]).enabled, true);
  const canvas = createCanvas([from, to]);
  t.after(() => canvas.dispose());
  assert.equal(canvas.api.findConnectionPort(componentPorts.getComponentPortPosition(from, 'loadPoint')), null);
  assert.equal(canvas.api.findConnectionPort(componentPorts.getComponentPortPosition(from, 'unloadPoint')).key, 'unloadPoint');
  componentPorts.setComponentPortsEnabled(to, 'loadPoint', false);
  componentPorts.setComponentPortsEnabled(to, 'unloadPoint', true);
  assert.equal(connectionGeometry.getConnectionGeometry(line, [from, to]).enabled, false);
});

test('individual ports remain independent in panel and staged dialog edits', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({active: true})},
    'placedComponents, handleComponentPlaced, handleUpdateComponentProperties, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  workspace.handleComponentPlaced({id: 'machine', type: 'assemblyWorkstation', x: 0, y: 0, width: 3, height: 3});
  const item = workspace.placedComponents.value[0];
  const panel = loadPropertyFields({defineProps: () => ({selectedItem: item}),
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update)});
  panel.updateField({portAvailability: {key: 'loadPoint', enabled: true}});
  panel.updateField({portAvailability: {key: 'agvUnloadPoint', enabled: true}});
  const editor = loadComponent('InputComponentProperties', {defineProps: () => ({item})}, 'ports');
  assert.deepEqual(Array.from(editor.ports.value, port => port.enabled), [true, false, false, true]);
  workspace.openComponentProperties(item.id);
  workspace.stageComponentProperties({id: item.id, portAvailability: {key: 'loadPoint', enabled: false}});
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'loadPoint'), true);
  assert.equal(workspace.applyComponentProperties().error, undefined);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'loadPoint'), false);
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvUnloadPoint'), true);
  workspace.stageComponentProperties({id: item.id, portAvailability: {key: 'agvUnloadPoint', enabled: false}});
  workspace.closeComponentProperties();
  assert.equal(componentPorts.areComponentPortsEnabled(item, 'agvUnloadPoint'), true);
});

test('port offsets are validated, clamped independently on resize and rotated with the component', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    {id: 'machine', type: 'workstation', x: -3, y: -2, width: 6, height: 4, conveyorPortsEnabled: true},
    {id: 'source', type: 'systemInput', x: -10, y: 0, width: 3, height: 3},
    {id: 'sink', type: 'systemOutput', x: 10, y: 0, width: 3, height: 3},
  );
  const [machine, source, sink] = workspace.placedComponents.value;
  const props = vue.reactive({selectedItem: machine});
  const panel = loadPropertyFields({
    defineProps: () => props,
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update),
  });
  const editor = loadComponent('InputComponentProperties', {
    defineProps: () => ({get item() { return props.selectedItem; }}),
    defineEmits: () => (_, patch) => panel.updateField(patch),
  }, 'ports, changePort, portError, displayOffset');
  const group = index => editor.ports.value.filter(port => port.group === ['conveyor', 'agv'][index]);
  const ports = (index = 0) => Array.from(group(index), ({key, offset}) => [key, editor.displayOffset(offset.x), editor.displayOffset(offset.y)]);
  assert.deepEqual(ports(), [['loadPoint', -3, 0], ['unloadPoint', 3, 0]]);
  assert.equal(group(0).every(port => port.enabled), true);
  assert.equal(group(1).some(port => port.enabled), false);
  const edit = (key, axis, value) => {
    const target = {value};
    editor.changePort(editor.ports.value.find(port => port.key === key), axis, {target});
    return target.value;
  };
  assert.equal(edit('loadPoint', 'x', '-2.25'), '-2.25');
  assert.equal(edit('loadPoint', 'y', '1.75'), '1.75');
  assert.equal(edit('loadPoint', 'y', '2.01'), '1.75');
  assert.ok(editor.portError.value);
  assert.equal(edit('unloadPoint', 'x', '1'), '1');
  panel.updateField({portAvailability: {key: 'agv', enabled: true}});
  assert.equal(componentPorts.areComponentPortsEnabled(machine, 'agv'), true);
  assert.equal(edit('agvLoadPoint', 'x', '-2.5'), '-2.5');
  assert.deepEqual(ports(1), [['agvLoadPoint', -2.5, -2], ['agvUnloadPoint', 1.5, -2]]);
  panel.updateField({portAvailability: {key: 'agv', enabled: false}});
  assert.equal(editor.portError.value, '');
  panel.change('width', {target: {value: '4'}});
  assert.deepEqual(ports(), [['loadPoint', -2, 1.75], ['unloadPoint', 1, 0]]);
  panel.change('width', {target: {value: '8'}});
  assert.deepEqual(ports(), [['loadPoint', -2, 1.75], ['unloadPoint', 1, 0]]);
  panel.updateField({rotationDelta: 1});
  assert.deepEqual(ports(), [['loadPoint', 1.75, 2], ['unloadPoint', 0, -1]]);
  panel.updateField({portAvailability: {key: 'agv', enabled: true}});
  assert.deepEqual(ports(1), [['agvLoadPoint', -2, 2], ['agvUnloadPoint', -2, -1.5]]);
  assert.equal(edit('loadPoint', 'y', '4'), '4');
  panel.change('height', {target: {value: '2'}});
  assert.deepEqual(ports(), [['loadPoint', 1, 4], ['unloadPoint', 0, -1]]);
  assert.deepEqual({...stations.getComponentCenter(machine)}, {x: 0, y: 0});
  props.selectedItem = source;
  assert.deepEqual(ports(), [['unloadPoint', 1.5, 0]]);
  assert.deepEqual(ports(1), [['agvUnloadPoint', .75, -1.5]]);
  props.selectedItem = sink;
  assert.deepEqual(ports(), [['loadPoint', -1.5, 0]]);
  assert.deepEqual(ports(1), [['agvLoadPoint', -.75, -1.5]]);
});

test('connection lines and canvas rings use the same unloading and loading points', (t) => {
  const from = {id: 'from', type: 'systemInput', x: 0, y: 0, width: 4, height: 4, unloadPoint: {x: 1, y: 1}};
  const to = {id: 'to', type: 'systemOutput', x: 10, y: 0, width: 4, height: 4, loadPoint: {x: -1, y: -2}};
  const link = {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to'};
  const canvas = createCanvas([from, to, link]);
  t.after(() => canvas.dispose());
  const route = connectionGeometry.getConnectionGeometry(link, [from, to]);
  assert.deepEqual({...route.start}, {x: 3, y: 3});
  assert.deepEqual({...route.end}, {x: 11, y: 0});
  near(route.length, Math.hypot(8, 3));
  assert.equal(connectionGeometry.getConnectionGeometry({...link, fromId: 'to', toId: 'from'}, [from, to]), null);

  const rings = [];
  const ctx = canvas.element.getContext();
  let arc = null;
  ctx.beginPath = () => { arc = null; };
  ctx.arc = (x, y, radius) => { arc = {x, y, radius}; };
  ctx.stroke = () => { if (arc) rings.push({...arc, color: ctx.strokeStyle}); };
  canvas.api.drawGridNow();
  const endpoints = canvas.api.resolveLineEndpoints(link);
  assert.deepEqual(rings, [
    {...endpoints.start, radius: 4, color: '#dc2626'},
    {...endpoints.end, radius: 4, color: '#16a34a'},
  ]);

  const [source, destination] = canvas.props.placedComponents;
  const squares = [];
  let rect = null;
  ctx.beginPath = () => { arc = null; rect = null; };
  ctx.rect = (x, y, width, height) => { rect = {x, y, width, height}; };
  ctx.stroke = () => {
    if (arc) rings.push({...arc, color: ctx.strokeStyle});
    if (rect) squares.push({...rect, color: ctx.strokeStyle});
  };
  source.conveyorPortsEnabled = false;
  source.agvPortsEnabled = true;
  destination.agvPortsEnabled = true;
  assert.equal(connectionGeometry.getConnectionGeometry(link, [source, destination]).enabled, false);
  assert.equal(canvas.api.findConnectionPort(route.start), null);
  const agvStart = componentPorts.getComponentPortPosition(source, 'agvUnloadPoint');
  const agvEnd = componentPorts.getComponentPortPosition(destination, 'agvLoadPoint');
  assert.equal(canvas.api.findConnectionPort(agvStart), null);
  rings.length = 0;
  canvas.api.drawGridNow();
  const squareAt = (point, color) => {
    const {x, y} = canvas.api.connectionScreenPoint(point);
    return {x: x - 4, y: y - 4, width: 8, height: 8, color};
  };
  assert.deepEqual(rings, [{...endpoints.end, radius: 4, color: '#16a34a'}]);
  assert.deepEqual(squares, [squareAt(agvStart, '#dc2626'), squareAt(agvEnd, '#16a34a')]);
  source.conveyorPortsEnabled = true;
  assert.equal(canvas.api.findConnectionPort(route.start).component.id, 'from');
});

const sharedPorts = (id, x) => buffer({id, x, y: 0, conveyorPortsEnabled: true, agvPortsEnabled: true,
  agvLoadPoint: {x: 0, y: 0}, agvUnloadPoint: {x: 0, y: 0}});

test('shared ports draw nested split outlines, show a hint and separate when offsets change', t => {
  const c = createCanvas([sharedPorts('a', 0)]);
  t.after(() => c.dispose());
  const [marker] = c.api.portMarkers.value;
  assert.equal(c.api.portMarkers.value.length, 1);
  const strokes = [];
  const ctx = c.element.getContext('2d');
  let side, square, circle;
  ctx.rect = (x, y, w, h) => {
    if (h === w * 2) side = x;
    if (h === w) square = [x, y, w, h];
  };
  ctx.arc = (x, y, r) => { circle = [x - r, y - r, 2 * r, 2 * r]; };
  ctx.stroke = () => strokes.push([side, ctx.strokeStyle]);
  c.api.drawPortMarker(ctx, 0, 0, marker.agv, true);
  c.api.drawPortMarker(ctx, 0, 0, marker.conveyor, false, false);
  assert.deepEqual(square, [-4, -4, 8, 8]);
  assert.deepEqual(circle, square);
  assert.deepEqual(strokes, [[-6, '#16a34a'], [0, '#dc2626'], [-6, '#16a34a'], [0, '#dc2626']]);
  c.api.handleMouseMove(c.pointer(1.5, 1.5));
  assert.equal(c.api.portHint.value.agv.length, 2);
  c.props.placedComponents[0].agvLoadPoint.x = .01;
  assert.equal(c.api.portMarkers.value.length, 2);
  c.props.placedComponents[0].agvLoadPointEnabled = false;
  assert.equal(c.api.portMarkers.value.length, 1);
  assert.equal(c.api.portMarkers.value[0].agv.length, 1);
  c.props.placedComponents[0].agvPortsEnabled = false;
  c.api.drawPortMarker(ctx, 0, 0, c.api.portMarkers.value[0].conveyor, false);
  assert.deepEqual(circle, [-4, -4, 8, 8]);
});

test('shared AGV endpoints connect both ports with one click and survive copy and edits', async t => {
  const c = createCanvas([sharedPorts('a', 0), sharedPorts('b', 8)]);
  t.after(() => c.dispose());
  c.props.activeControl = {type: 'AGVpath'};
  await vue.nextTick();
  for (const x of [1.5, 9.5]) await c.api.handleMouseDown(c.pointer(x, 1.5));
  assert.equal(c.props.placedComponents.length, 3);
  const path = c.props.placedComponents[2];
  assert.deepEqual([path.fromPort, path.toPort], ['agv', 'agv']);
  assert.equal(path.fromName, componentPorts.formatAgvEndpointLabel(c.props.placedComponents[0].name + '1', 'agv'));
  const copies = c.api.prepareCopies(JSON.parse(JSON.stringify(c.props.placedComponents)));
  assert.deepEqual([copies[2].fromPort, copies[2].toPort], ['agv', 'agv']);
  const w = loadComponent('WorkspaceLayout', {getComponentLabel: item => item.name + item.index},
    'placedComponents, handleUpdateComponentPosition, handleUpdateComponentProperties');
  w.placedComponents.value = c.props.placedComponents;
  w.handleUpdateComponentPosition({id: 'a', x: -3, y: 0});
  near(path.nodes[0].x, -1.5);
  const toggle = enabled => w.handleUpdateComponentProperties({id: 'b', portAvailability: {key: 'agvLoadPoint', enabled}});
  toggle(false);
  assert.equal(path.toPort, 'agvUnloadPoint');
  toggle(true);
  assert.equal(path.toPort, 'agv');
  const offset = x => w.handleUpdateComponentProperties({id: 'a', portOffset: {key: 'agvLoadPoint', point: {x, y: 0}}});
  offset(1);
  assert.equal(path.fromPort, 'agvUnloadPoint');
  near(path.nodes[0].x, -1.5);
  offset(0);
  assert.equal(path.fromPort, 'agv');
});

test('distinct AGV ports still connect independently', async t => {
  const c = createCanvas([sharedPorts('a', 0), sharedPorts('b', 8)]);
  t.after(() => c.dispose());
  c.props.placedComponents[0].agvLoadPoint.x = 1;
  c.props.placedComponents[1].agvUnloadPoint.x = 1;
  c.props.activeControl = {type: 'AGVpath'};
  await vue.nextTick();
  for (const x of [1.5, 9.5]) await c.api.handleMouseDown(c.pointer(x, 1.5));
  const path = c.props.placedComponents[2];
  assert.deepEqual([path.fromPort, path.toPort], ['agvUnloadPoint', 'agvLoadPoint']);
});

test('shared conveyor start accepts reverse drawing and defaults to click order with two shared points', async t => {
  for (const shared of [true, false]) {
    const c = createCanvas([sharedPorts('a', 0), {...sharedPorts('b', 8), loadPointEnabled: shared}]);
    t.after(() => c.dispose());
    c.props.activeControl = {type: 'connectionLine'};
    await vue.nextTick();
    for (const x of [1.5, 9.5]) await c.api.handleMouseDown(c.pointer(x, 1.5));
    const line = c.props.placedComponents[2];
    assert.deepEqual([line.fromId, line.toId], shared ? ['a', 'b'] : ['b', 'a']);
  }
});

test('a connection using offsets set at the centers keeps its length when resized around those centers', () => {
  const from = buffer({id: 'from', x: -53, y: -14, width: 100, height: 20});
  const to = buffer({id: 'to', x: -.5, y: -40, width: 1, height: 80});
  const line = {type: 'connectionLine', fromId: 'from', toId: 'to'};
  near(connectionGeometry.getConnectionGeometry(line, [from, to]).length, 5);
  from.width = 200;
  from.x -= 50;
  to.height = 500;
  to.y -= 210;
  near(connectionGeometry.getConnectionGeometry(line, [from, to]).length, 5);
  assert.equal(connectionGeometry.getConnectionGeometry(line, [from]), null);
});

test('connection angle follows the positive X and Y axes and preserves equivalent signed angles', () => {
  const from = {id: 'from', x: 0, y: 0};
  const to = {id: 'to', x: 1, y: 0};
  const line = {type: 'connectionLine', fromId: 'from', toId: 'to'};
  for (const [x, y, angle] of [[1, 0, 0], [0, 1, 90], [-1, 0, 180], [0, -1, -90]]) {
    Object.assign(to, {x, y});
    near(connectionGeometry.getConnectionGeometry(line, [from, to]).angle, angle);
  }
  line.angle = 270;
  near(connectionGeometry.getConnectionGeometry(line, [from, to]).angle, 270);
  Object.assign(to, {x: 1, y: 1});
  near(connectionGeometry.getConnectionGeometry(line, [from, to]).angle, 45);
});

test('the floating radius editor stays with its corner and can consume the full shared straight', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, activeDialog, dialogItem, dialogConnectionCorner, openDialog, saveDialog');
  workspace.placedComponents.value.push(buffer({id: 'from', x: -1.5, y: -1.5}), buffer({id: 'to', x: 18.5, y: 8.5}),
    {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to', waypoints: [{x: 8, y: 0}, {x: 8, y: 10}]});
  const line = workspace.placedComponents.value[2];
  const selectedItem = vue.ref(line);
  const panel = loadComponent('AgvPathProperties', {
    defineProps: () => ({get selectedItem() { return selectedItem.value; }, placedComponents: workspace.placedComponents.value}),
    defineEmits: () => (event, update) => {
      if (event === 'open-dialog') workspace.openDialog(update);
    },
  }, 'connectionGeometry, openConnectionRadius');
  const openRadius = row => {
    panel.openConnectionRadius(row);
    return loadComponent('Dialog', {
      defineProps: () => ({item: workspace.dialogItem.value, dialogType: workspace.activeDialog.value.dialogType,
        get connectionCorner() { return workspace.dialogConnectionCorner.value; }}),
      defineEmits: () => (event, payload) => {
        if (event === 'save') workspace.saveDialog(payload);
        if (event === 'close') workspace.activeDialog.value = null;
      },
      window: {innerWidth: 1280, innerHeight: 800}, systemInputIcon: '',
    }, 'radiusDraft, radiusValid, saveConnectionRadius, emit');
  };
  const rows = () => panel.connectionGeometry.value.rows;
  assert.deepEqual(Array.from(rows(), row => row.type), ['Line', 'Point', 'Line', 'Point', 'Line']);
  const first = openRadius(rows()[1]);
  assert.equal(first.radiusDraft.value, 0);
  first.radiusDraft.value = rows()[1].maxRadius;
  selectedItem.value = workspace.placedComponents.value[0];
  assert.equal(workspace.dialogItem.value.id, line.id);
  first.saveConnectionRadius();
  assert.equal(workspace.activeDialog.value, null);
  selectedItem.value = line;
  near(rows()[1].radius, 8);
  near(rows()[0].length, 0);
  const second = openRadius(rows()[3]);
  near(workspace.dialogConnectionCorner.value.maxRadius, 2);
  second.radiusDraft.value = 3;
  assert.equal(second.radiusValid.value, false);
  second.saveConnectionRadius();
  assert.equal(rows()[3].type, 'Point');
  second.radiusDraft.value = workspace.dialogConnectionCorner.value.maxRadius;
  second.saveConnectionRadius();
  assert.deepEqual(Array.from(rows(), row => row.type), ['Line', 'Arc', 'Line', 'Arc', 'Line']);
  near(rows()[2].length, 0);
  assert.equal(rows()[2].angle, 90);
  assert.ok(rows().filter(row => row.type === 'Line').every(row => row.length >= 0));
  const cancel = openRadius(rows()[1]);
  near(cancel.radiusDraft.value, 8);
  cancel.radiusDraft.value = 0;
  cancel.emit('close');
  assert.equal(rows()[1].type, 'Arc');
  const reset = openRadius(rows()[1]);
  reset.radiusDraft.value = 0;
  reset.saveConnectionRadius();
  assert.equal(rows()[1].type, 'Point');
  assert.deepEqual({...rows()[1].point}, {x: 8, y: 0});
});

test('connection segment edits follow the chosen side and move components with their local ports', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    buffer({id: 'from', x: -1.5, y: -1.5, unloadPoint: {x: 1, y: 0}}),
    buffer({id: 'to', x: 18.5, y: 8.5, loadPoint: {x: -1, y: 0}}),
    {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to', affectedEndpoint: 'from',
      waypoints: [{x: 8, y: 0}, {x: 8, y: 10}], cornerRadii: [2, 1]});
  const [from, to, line] = workspace.placedComponents.value;
  const route = () => connectionGeometry.getConnectionGeometry(line, workspace.placedComponents.value);
  const edit = (index, fields) => workspace.handleUpdateComponentProperties({id: line.id, connectionSegment: {index, ...fields}});
  edit(0, {length: 200});
  near(route().rows[0].length, 200);
  assert.ok(from.x < -100);
  edit(0, {length: 4});
  assert.equal(line.affectedEndpoint, 'from');
  near(route().rows[0].length, 4);
  assert.equal(route().rows[0].angle, 0);
  near(from.x, -0.5);
  assert.deepEqual({...from.unloadPoint}, {x: 1, y: 0});
  assert.deepEqual({...line.waypoints[0]}, {x: 8, y: 0});
  assert.deepEqual({...line.waypoints[1]}, {x: 8, y: 10});
  const lastLength = route().rows[4].length;
  workspace.handleUpdateComponentProperties({id: line.id, affectedEndpoint: 'to'});
  edit(2, {angle: 30});
  assert.equal(line.affectedEndpoint, 'to');
  near(route().rows[4].angle, 30);
  near(route().rows[4].length, lastLength);
  assert.notEqual(to.y, 8.5);
  assert.deepEqual({...to.loadPoint}, {x: -1, y: 0});
  assert.deepEqual({...line.waypoints[1]}, {x: 8, y: 10});
  const end = {...route().end};
  edit(1, {length: 5});
  near(route().rows[2].length, 5);
  assert.deepEqual({...line.waypoints[0]}, {x: 8, y: 0});
  assert.notEqual(line.waypoints[1].y, 10);
  near(route().start.x, 2);
  assert.deepEqual({...route().end}, end);
});

test('the shared parameter editor changes AGV waypoints and drawn arcs while keeping station links', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, openDialog, activeDialog, dialogItem, dialogConnectionCorner, saveDialog, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    {id: 'start', type: 'node', x: 0, y: 0}, {id: 'end', type: 'node', x: 20, y: 10},
    {id: 'route', type: 'AGVpath', fromId: 'start', toId: 'end', affectedEndpoint: 'from',
      nodes: [{x: 0, y: 0}, {x: 8, y: 0}, {x: 20, y: 10}]},
  );
  const [start, end, route] = workspace.placedComponents.value;
  const panel = loadComponent('AgvPathProperties', {
    defineProps: () => ({selectedItem: route, placedComponents: workspace.placedComponents.value}),
    defineEmits: () => (event, update) => {
      if (event === 'open-dialog') workspace.openDialog(update);
      if (event === 'update-component-properties') workspace.handleUpdateComponentProperties(update);
    },
  }, 'connectionGeometry, openConnectionSegment, openConnectionRadius');
  const rows = () => panel.connectionGeometry.value.rows;
  panel.openConnectionSegment(rows()[0]);
  workspace.saveDialog({itemId: route.id, dialogType: 'connection-segment',
    properties: {connectionSegment: {index: rows()[0].index, length: 10}}});
  near(rows()[0].length, 10);
  assert.equal(route.affectedEndpoint, 'from');
  assert.deepEqual({x: start.x, y: start.y}, {x: -2, y: 0});
  assert.deepEqual({...route.nodes[1]}, {x: 8, y: 0});
  workspace.handleUpdateComponentProperties({id: route.id, affectedEndpoint: 'to'});
  panel.openConnectionSegment(rows()[2]);
  workspace.saveDialog({itemId: route.id, dialogType: 'connection-segment',
    properties: {connectionSegment: {index: rows()[2].index, angle: 90}}});
  near(rows()[2].angle, 90);
  assert.equal(route.affectedEndpoint, 'to');
  near(end.x, 8);
  near(end.y, Math.hypot(12, 10));
  assert.deepEqual({...route.nodes[1]}, {x: 8, y: 0});
  assert.deepEqual({...route.nodes[0]}, {x: start.x, y: start.y});
  assert.deepEqual({...route.nodes[2]}, {x: end.x, y: end.y});

  panel.openConnectionRadius(rows()[1]);
  const dialog = loadComponent('Dialog', {
    defineProps: () => ({item: workspace.dialogItem.value, dialogType: workspace.activeDialog.value.dialogType,
      connectionCorner: workspace.dialogConnectionCorner.value}),
    defineEmits: () => (event, payload) => { if (event === 'save') workspace.saveDialog(payload); },
    window: {innerWidth: 1280, innerHeight: 800}, systemInputIcon: '',
  }, 'isConnectionRadiusEditor, radiusDraft, saveConnectionRadius');
  assert.equal(dialog.isConnectionRadiusEditor.value, true);
  dialog.radiusDraft.value = 3;
  dialog.saveConnectionRadius();
  assert.equal(workspace.activeDialog.value, null);
  assert.equal(rows()[1].type, 'Arc');
  const drawn = agvGeometry.buildPathGeometry(route);
  near(drawn.find(segment => segment.type === 'arc').radius, 3);
  near(drawn.reduce((sum, segment) => sum + segment.length, 0), panel.connectionGeometry.value.length);

  workspace.placedComponents.value.push({id: 'straight', type: 'AGVpath', fromId: start.id, toId: end.id,
    nodes: [{x: start.x, y: start.y}, {x: end.x, y: end.y}]});
  workspace.handleUpdateComponentProperties({id: 'straight', affectedEndpoint: 'from'});
  workspace.handleUpdateComponentProperties({id: 'straight', connectionSegment: {index: 0, length: 15, angle: 0}});
  assert.deepEqual({x: start.x, y: start.y}, {x: end.x - 15, y: end.y});
  near(end.x, 8);
  near(end.y, Math.hypot(12, 10));
  assert.deepEqual({...route.nodes[0]}, {x: start.x, y: start.y});
});

test('editing connection length or angle moves only its endpoint and speed is stored independently', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties, handleComponentPlaced');
  workspace.placedComponents.value.push(
    buffer({id: 'from', x: 0, y: 0}), buffer({id: 'to', x: 3, y: 4}), buffer({id: 'other', x: 20, y: 30}),
  );
  workspace.handleComponentPlaced({id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to'});
  const [from, to, other, line] = workspace.placedComponents.value;
  assert.equal(line.workpieceSpeed, 1);
  assert.equal(line.affectedEndpoint, 'to');
  workspace.handleUpdateComponentProperties({id: 'line', length: 10});
  near(to.x, 6); near(to.y, 8);
  workspace.handleUpdateComponentProperties({id: 'line', angle: 90});
  near(to.x, 0); near(to.y, 10);
  workspace.handleUpdateComponentProperties({id: 'line', angle: -360});
  near(to.x, 10); near(to.y, 0);
  assert.equal(connectionGeometry.getConnectionGeometry(line, workspace.placedComponents.value).angle, -360);
  workspace.handleUpdateComponentProperties({id: 'line', workpieceSpeed: 2.5});
  assert.equal(line.workpieceSpeed, 2.5);
  assert.equal(from.x, 0); assert.equal(from.y, 0);
  assert.equal(other.x, 20); assert.equal(other.y, 30);
});

test('choosing the start endpoint preserves line direction and fixes the end center for unequal component sizes', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(
    buffer({id: 'from', x: 0, y: 0, width: 2, height: 4}),
    buffer({id: 'to', x: 5, y: 6, width: 4, height: 8}),
    {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to'},
    {id: 'other-line', type: 'connectionLine', fromId: 'from', toId: 'to'},
  );
  const [from, to, line, otherLine] = workspace.placedComponents.value;
  const props = vue.reactive({selectedItem: line, placedComponents: workspace.placedComponents.value});
  const properties = loadComponent('AgvPathProperties', {defineProps: () => props}, 'connectionAffectedEndpoint');
  assert.equal(properties.connectionAffectedEndpoint.value, 'to');
  workspace.handleUpdateComponentProperties({id: 'line', affectedEndpoint: 'from'});
  assert.equal(properties.connectionAffectedEndpoint.value, 'from');
  near(from.x, 0); near(from.y, 0);
  workspace.handleUpdateComponentProperties({id: 'line', length: 8});
  near(from.x, 1.2); near(from.y, 1.6);
  workspace.handleUpdateComponentProperties({id: 'line', angle: 90});
  near(from.x, 6); near(from.y, 0);
  workspace.handleUpdateComponentProperties({id: 'line', angle: -360});
  near(from.x, -2); near(from.y, 8);
  workspace.handleUpdateComponentProperties({id: 'line', length: 0});
  near(from.x, -2); near(from.y, 8);
  workspace.handleUpdateComponentProperties({id: 'line', length: 3});
  near(from.x, 3); near(from.y, 8);
  workspace.handleUpdateComponentProperties({id: 'line', workpieceSpeed: 4});
  assert.equal(line.workpieceSpeed, 4);
  near(from.x, 3); near(from.y, 8);
  near(to.x, 5); near(to.y, 6);
  workspace.handleUpdateComponentProperties({id: 'line', affectedEndpoint: 'invalid'});
  assert.equal(line.affectedEndpoint, 'from');
  props.selectedItem = otherLine;
  assert.equal(properties.connectionAffectedEndpoint.value, 'to');
  workspace.handleUpdateComponentProperties({id: 'line', affectedEndpoint: 'to', length: 6});
  near(from.x, 3); near(from.y, 8);
  near(to.x, 8); near(to.y, 6);
});

test('connection geometry edits reject invalid numbers and retain direction through zero length', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(buffer({id: 'from', x: 0, y: 0, unloadPoint: {x: 0, y: 1.5}}),
    buffer({id: 'to', x: 0, y: 5, loadPoint: {x: 0, y: -1.5}}),
    {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to'});
  const to = workspace.placedComponents.value[1];
  for (const change of [{length: -1}, {length: Infinity}, {angle: 361}, {angle: NaN}, {workpieceSpeed: -1}]) {
    workspace.handleUpdateComponentProperties({id: 'line', ...change});
    near(to.x, 0); near(to.y, 5);
  }
  workspace.handleUpdateComponentProperties({id: 'line', length: 0});
  near(to.x, 0); near(to.y, 3);
  workspace.handleUpdateComponentProperties({id: 'line', length: 7});
  near(to.x, 0); near(to.y, 10);
});

test('connection table edits a segment without rounding untouched values or issuing duplicate updates', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(buffer({id: 'from', x: 0, y: 0}), buffer({id: 'to', x: 1, y: 1}),
    {id: 'line', type: 'connectionLine', fromId: 'from', toId: 'to'});
  const events = [];
  const item = workspace.placedComponents.value[2];
  const bindings = {
    defineProps: () => ({selectedItem: item, placedComponents: workspace.placedComponents.value}),
    defineEmits: () => (_, update) => workspace.handleUpdateComponentProperties(update),
  };
  const properties = loadComponent('AgvPathProperties', bindings, 'connectionGeometry');
  const dialog = loadComponent('Dialog', {
    defineProps: () => ({item, dialogType: 'connection-segment', get connectionSegment() { return properties.connectionGeometry.value.rows[0]; }}),
    defineEmits: () => (event, update) => {
      if (event !== 'save') return;
      events.push(update);
      workspace.handleUpdateComponentProperties({id: item.id, ...update.properties});
    },
  }, 'saveConnectionSegment, segmentDraft');
  dialog.saveConnectionSegment();
  assert.equal(events.length, 0);
  near(properties.connectionGeometry.value.length, Math.SQRT2);
  dialog.segmentDraft.length = 10;
  dialog.saveConnectionSegment();
  dialog.saveConnectionSegment();
  assert.equal(events.length, 1);
  near(properties.connectionGeometry.value.length, 10);
  loadPropertyFields(bindings).change('workpieceSpeed', {target: {value: '5'}});
  assert.equal(workspace.placedComponents.value[2].workpieceSpeed, 5);
});

test('system input and output have distinct shaded rectangles and editable physical dimensions', () => {
  const cases = [
    { type: 'systemInput', color: '#cffafe' },
    { type: 'systemOutput', color: '#ffe4e6' },
  ];
  for (const { type, color } of cases) {
    assert.equal(componentAppearance.RESIZABLE_COMPONENT_TYPES.has(type), true);
    assert.deepEqual({ ...componentAppearance.DEFAULT_COMPONENT_SIZES[type] }, { width: 3, height: 3 });
    assert.equal(componentAppearance.getDefaultShadowColor(type), color);

    const item = { id: type, type, name: type, icon: `${type}.svg`, index: 1,
      x: 1, y: 2, width: 3, height: 3 };
    const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
    workspace.placedComponents.value.push(item);
    const placedItem = workspace.placedComponents.value[0];
    const properties = loadPropertyFields({
      defineProps: () => ({ selectedItem: placedItem }),
      defineEmits: () => (_, value) => workspace.handleUpdateComponentProperties(value),
    });
    assert.equal(Boolean(properties.field('width')), true);
    assert.equal(properties.read('width'), 3);
    assert.equal(properties.read('height'), 3);
    assert.equal(properties.read('shadowColor'), color);
    properties.change('width', { target: { value: '4' } });
    properties.change('height', { target: { value: '2' } });
    assert.equal(placedItem.width, 4);
    assert.equal(placedItem.height, 2);
    near(placedItem.x + placedItem.width / 2, 2.5);
    near(placedItem.y + placedItem.height / 2, 3.5);
    properties.select('shadowColor', '#123456');
    assert.equal(placedItem.shadowColor, '#123456');
    assert.equal(properties.read('shadowColor'), '#123456');
  }
});

test('group movement translates both station endpoints and AGV bends together without shrinking the corner', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentPositions');
  workspace.placedComponents.value.push(
    { id: 'a', type: 'node', x: 0, y: 0, width: 0, height: 0 },
    { id: 'b', type: 'node', x: 10, y: 10, width: 0, height: 0 },
    { id: 'route', type: 'AGVpath', fromId: 'a', toId: 'b',
      nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], cornerRadii: [4] },
  );
  workspace.handleUpdateComponentPositions([{ id: 'a', x: -9, y: 7 }, { id: 'b', x: 1, y: 17 }]);
  const route = workspace.placedComponents.value[2];
  near(route.nodes[0].x, -9); near(route.nodes[0].y, 7);
  near(route.nodes[1].x, 1); near(route.nodes[1].y, 7);
  near(route.nodes[2].x, 1); near(route.nodes[2].y, 17);
  near(route.cornerRadii[0], 4);
  workspace.handleUpdateComponentPositions([{ id: 'a', x: -8.9, y: 7.2 }, { id: 'b', x: 1.1, y: 17.2 }]);
  near(route.nodes[1].x, 1.1); near(route.nodes[1].y, 7.2);
  near(route.cornerRadii[0], 4);
});

test('parent keeps multi-selection in sync when selecting from the tree and deleting selected objects', () => {
  const workspace = loadComponent('WorkspaceLayout', {
    getComponentLabel: (item) => item.id,
  }, 'placedComponents, selectedIds, selectedId, handleSelectComponents, handleSelectComponent, handleKeyDown');
  workspace.placedComponents.value.push(buffer(), buffer({ id: 'second' }), buffer({ id: 'third' }));
  workspace.handleSelectComponents(['component-1', 'second', 'second', 'missing']);
  assert.deepEqual([...workspace.selectedIds.value], ['component-1', 'second']);
  assert.equal(workspace.selectedId.value, 'component-1');
  workspace.handleSelectComponent('third');
  assert.deepEqual([...workspace.selectedIds.value], ['third']);
  workspace.handleSelectComponents(['component-1', 'second']);
  workspace.handleKeyDown({ key: 'Delete', target: { tagName: 'INPUT' }, preventDefault() {} });
  assert.equal(workspace.placedComponents.value.length, 3);
  workspace.handleKeyDown({ key: 'Delete', target: { tagName: 'CANVAS' }, preventDefault() {} });
  assert.deepEqual([...workspace.placedComponents.value].map((item) => item.id), ['third']);
  assert.equal(workspace.selectedIds.value.length, 0);
  assert.equal(workspace.selectedId.value, null);
});

test('model tree Shift-click adds and removes objects through the shared selection state', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, selectedIds, handleToggleComponentSelection, handleSelectComponent');
  workspace.placedComponents.value.push(buffer(), buffer({ id: 'second' }));
  const sidebar = loadComponent('ResourceSidebar', {
    defineProps: () => ({}),
    defineEmits: () => (event, id) => {
      if (event === 'toggle-component-selection') workspace.handleToggleComponentSelection(id);
      else if (event === 'select-component') workspace.handleSelectComponent(id);
    },
  }, 'selectInstance');
  sidebar.selectInstance('component-1', { shiftKey: false });
  sidebar.selectInstance('second', { shiftKey: true });
  assert.deepEqual([...workspace.selectedIds.value], ['component-1', 'second']);
  sidebar.selectInstance('component-1', { shiftKey: true });
  assert.deepEqual([...workspace.selectedIds.value], ['second']);
});

test('focusing a component centers and fits its bounds, including small, large and negative-coordinate objects', (t) => {
  const c = createCanvas([
    buffer({ x: -120, y: -200 }),
    buffer({ id: 'large', x: 300, y: 500, width: 240, height: 80 }),
    buffer({ id: 'small', x: -500, y: 800, width: 0.2, height: 0.2 }),
    { id: 'station', type: 'node', x: -1000, y: -800, width: 0, height: 0 },
  ]); t.after(() => c.dispose());
  const before = JSON.stringify(c.props.placedComponents);
  for (const item of c.props.placedComponents) {
    c.api.focusComponent(item.id);
    const center = c.api.getCanvasMousePosition({ clientX: 680, clientY: 400 });
    near(center.x, item.x + item.width / 2);
    near(center.y, item.y + item.height / 2);
    assert.ok(item.width * c.api.ppm.value <= 904);
    assert.ok(item.height * c.api.ppm.value <= 472 + 1e-8);
    assert.ok(Number.isFinite(c.api.ppm.value) && c.api.ppm.value > 0);
    if (item.id === 'small') assert.ok(item.width * c.api.ppm.value >= 50);
  }
  assert.equal(JSON.stringify(c.props.placedComponents), before);
  const view = JSON.stringify(c.api.viewOrigin.value);
  c.api.focusComponent('deleted');
  assert.equal(JSON.stringify(c.api.viewOrigin.value), view);
});

test('focusing a line includes both endpoints; focusing an AGV path includes distant bends', (t) => {
  const c = createCanvas([
    buffer({ x: -20, y: -40 }), buffer({ id: 'component-2', x: 30, y: 50 }),
    { id: 'line', type: 'connectionLine', fromId: 'component-1', toId: 'component-2' },
    { id: 'path', type: 'AGVpath', nodes: [{ x: -20, y: -40 }, { x: -800, y: 900 }, { x: 30, y: 50 }] },
  ]); t.after(() => c.dispose());
  for (const [id, points] of [
    ['line', [{ x: -20, y: -40 }, { x: 33, y: 53 }]],
    ['path', c.props.placedComponents[3].nodes],
  ]) {
    c.api.focusComponent(id);
    for (const p of points) {
      const screen = c.pointer(p.x, p.y);
      assert.ok(screen.clientX > 180 && screen.clientX < 1180);
      assert.ok(screen.clientY > 100 && screen.clientY < 700);
    }
  }
});

test('model-tree double-click focuses the object, while single-click selection leaves the view unchanged', (t) => {
  const c = createCanvas([buffer({ x: -40, y: 70 })]); t.after(() => c.dispose());
  const workspace = loadComponent('WorkspaceLayout', {},
    'selectedId, designCanvas, handleTreeFocusComponent, handleSelectComponent');
  workspace.designCanvas.value = { focusComponent: c.api.focusComponent };
  workspace.handleTreeFocusComponent('component-1');
  assert.equal(workspace.selectedId.value, 'component-1');
  const origin = { ...c.api.viewOrigin.value };
  const scale = c.api.ppm.value;
  c.api.viewOrigin.value = { x: 999, y: -999 };
  c.api.ppm.value = 2;
  workspace.handleSelectComponent('component-1');
  near(c.api.viewOrigin.value.x, 999); near(c.api.ppm.value, 2);
  workspace.handleTreeFocusComponent('component-1');
  near(c.api.viewOrigin.value.x, origin.x); near(c.api.viewOrigin.value.y, origin.y);
  near(c.api.ppm.value, scale);
});

test('resizing across the origin preserves the center, and properties display signed Y-up coordinates', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentProperties');
  workspace.placedComponents.value.push(buffer({ x: -1, y: -2 }));
  workspace.handleUpdateComponentProperties({ id: 'component-1', width: 8, height: 10 });
  const item = workspace.placedComponents.value[0];
  near(item.x, -3.5); near(item.y, -5.5);
  near(item.x + item.width / 2, 0.5); near(item.y + item.height / 2, -0.5);
  const properties = loadPropertyFields({
    defineProps: () => ({ selectedItem: item, placedComponents: [item] }),
  });
  near(properties.read('centerX'), 0.5);
  near(properties.read('centerY'), -0.5);
});

test('editing center coordinates moves the selected component without changing its size or other axis', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentPosition');
  workspace.placedComponents.value.push(buffer({ x: -3, y: 5, width: 3.01, height: 4 }));
  const item = workspace.placedComponents.value[0];
  const updates = [];
  const properties = loadPropertyFields({
    defineProps: () => ({ selectedItem: item }),
    defineEmits: () => (event, value) => {
      assert.equal(event, 'update-component-position');
      updates.push(value);
      workspace.handleUpdateComponentPosition(value);
    },
  });
  const input = (value) => ({ target: { value } });
  const roundedInput = input('-12.346');
  properties.change('centerX', roundedInput);
  assert.equal(roundedInput.target.value, '-12.35');
  near(item.x, -13.855); near(item.y, 5);
  near(properties.read('centerX'), -12.35);
  properties.change('centerY', input('0'));
  near(item.x, -13.855); near(item.y, -2);
  near(item.width, 3.01); near(item.height, 4);
  properties.change('centerY', input('0'));
  assert.equal(updates.length, 2, 'change followed by blur must not emit a duplicate move');
  for (const value of ['', '-', 'Infinity', '1e999', 'invalid']) {
    const event = input(value);
    properties.change('centerX', event);
    assert.equal(event.target.value, '-12.35');
  }
  assert.equal(updates.length, 2);
  workspace.handleUpdateComponentPosition({ id: item.id, x: 10.001, y: -8 });
  near(properties.read('centerX'), 11.51);
  near(properties.read('centerY'), -6);
});

test('editing a station coordinate updates attached AGV path endpoints', () => {
  const workspace = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleUpdateComponentPosition');
  workspace.placedComponents.value.push(
    { id: 'node-1', type: 'node', x: 5, y: 5, width: 0, height: 0 },
    { id: 'path-1', type: 'AGVpath', fromId: 'node-1', toId: 'node-2',
      nodes: [{ x: 5, y: 5 }, { x: 10, y: 10 }], cornerRadii: [] },
  );
  const item = workspace.placedComponents.value[0];
  const properties = loadPropertyFields({
    defineProps: () => ({ selectedItem: item }),
    defineEmits: () => (_, value) => workspace.handleUpdateComponentPosition(value),
  });
  properties.change('centerX', { target: { value: '-4.23' } });
  properties.change('centerY', { target: { value: '-3.16' } });
  near(item.x, -4.23); near(item.y, -3.16);
  const nodes = workspace.placedComponents.value[1].nodes;
  near(nodes[0].x, -4.23); near(nodes[0].y, -3.16);
  near(nodes[1].x, 10); near(nodes[1].y, 10);
});

test('placement after reset uses click coordinates and the default 3m buffer; empty reset and resize work', async (t) => {
  const c = createCanvas(); t.after(() => c.dispose());
  const viewportCenter = { clientX: 680, clientY: 400 };
  const initialCenter = c.api.getCanvasMousePosition(viewportCenter);
  near(initialCenter.x, 0); near(initialCenter.y, 0);
  c.api.ppm.value = 120;
  c.api.viewOrigin.value = { x: 100, y: 100 };
  c.api.resetZoom();
  near(c.api.ppm.value, 10);
  const resetCenter = c.api.getCanvasMousePosition(viewportCenter);
  near(resetCenter.x, 0); near(resetCenter.y, 0);
  c.props.activeControl = { type: 'buffer', name: '缓冲区', icon: 'buffer.svg' };
  c.api.imageCache.set('buffer.svg', { complete: true });
  await c.api.handleMouseDown(c.pointer(20.24, 25.26));
  const placed = c.props.placedComponents[0];
  near(placed.x + placed.width / 2, 20.24);
  near(placed.y + placed.height / 2, 25.26);
  assert.equal(placed.width, 3); assert.equal(placed.height, 3);
  c.container.clientWidth = 720; c.container.clientHeight = 420;
  c.resize(); c.api.drawGridNow();
  assert.equal(c.element.width, 1440); assert.equal(c.element.height, 840);
});

test('AGV bend and station dragging retain grab offset and 0.01m steps', async (t) => {
  const c = createCanvas([
    { id: 'node-1', type: 'node', x: 5, y: 5, width: 0, height: 0 },
    { id: 'path-1', type: 'AGVpath', nodes: [{ x: 5, y: 5 }, { x: 15, y: 15 }, { x: 25, y: 5 }] },
  ]); t.after(() => c.dispose());
  c.api.ppm.value = 100;
  c.props.selectedId = 'path-1';
  await c.api.handleMouseDown(c.pointer(15.02, 15.01));
  assert.equal(c.api.draggingCorner.value, true);
  c.api.handleMouseMove(c.pointer(15.08, 15.15));
  near(c.props.placedComponents[1].nodes[1].x, 15.06);
  near(c.props.placedComponents[1].nodes[1].y, 15.14);
  c.api.handleMouseUp();
  await c.api.handleMouseDown(c.pointer(5.02, 5.01));
  c.api.handleMouseMove(c.pointer(5.08, 5.01));
  near(c.props.placedComponents[0].x, 5.06);
  near(c.props.placedComponents[0].y, 5);
  c.api.handleMouseUp();
});

test('all non-route controls can stage geometry, discard it and apply it independently', () => {
  const {menuControls} = loadExports('config/controlMenuData.js', 'menuControls');
  for (const {type} of Object.values(menuControls).flat()) {
    if (['select', 'connectionLine', 'AGVpath'].includes(type)) continue;
    const workspace = loadComponent('WorkspaceLayout', {},
      'placedComponents, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
    workspace.placedComponents.value.push({id: type, type, x: 0, y: 0, width: 3, height: 3});
    const item = workspace.placedComponents.value[0];
    const before = JSON.stringify(item);
    const changes = {id: item.id, centerX: 10, centerY: -5};
    if (type === 'circularObstacle') changes.circleRadius = 2;
    if (componentAppearance.PRODUCTION_COMPONENT_TYPES.has(type)) {
      Object.assign(changes, {width: 4, height: 2, rotationAngle: 30,
        portAvailability: {key: type === 'systemInput' ? 'unloadPoint' : 'loadPoint', enabled: true}});
    }
    if (type === 'parallelWorkstation') changes.equipmentCount = 3;
    for (const save of [false, true]) {
      workspace.openComponentProperties(item.id);
      workspace.stageComponentProperties(changes);
      const draftCenter = stations.getComponentCenter(workspace.componentPropertiesDraft.value);
      near(draftCenter.x, 10);
      near(draftCenter.y, -5);
      assert.equal(JSON.stringify(item), before, type);
      if (save) assert.equal(workspace.applyComponentProperties().error, undefined, type);
      workspace.closeComponentProperties();
      if (!save) assert.equal(JSON.stringify(item), before, type);
    }
    const center = stations.getComponentCenter(item);
    near(center.x, 10);
    near(center.y, -5);
    if (changes.portAvailability) {
      assert.deepEqual([item.width, item.height, item.rotationAngle], [4, 2, 30], type);
      assert.equal(componentPorts.areComponentPortsEnabled(item, changes.portAvailability.key), true, type);
    }
    if (type === 'parallelWorkstation') assert.equal(item.equipmentIds.length, 3);
    if (type === 'circularObstacle') assert.equal(stations.getComponentBounds(item).width, 4);
  }
});

test('conveyor dialog saves width, speed and endpoint movement together only on apply', () => {
  const workspace = loadComponent('WorkspaceLayout', {},
    'placedComponents, openComponentProperties, stageComponentProperties, applyComponentProperties, closeComponentProperties, componentPropertiesComponents');
  workspace.placedComponents.value.push(buffer({id: 'a', x: 0}), buffer({id: 'b', x: 10}),
    {type: 'connectionLine', id: 'belt', fromId: 'a', toId: 'b'});
  const [, end, belt] = workspace.placedComponents.value;
  for (const save of [false, true]) {
    workspace.openComponentProperties(belt.id);
    workspace.stageComponentProperties({id: belt.id, conveyorWidth: 1.25, workpieceSpeed: 0});
    workspace.stageComponentProperties({id: belt.id, connectionSegment: {index: 0, length: 15}});
    near(workspace.componentPropertiesComponents.value[1].x, 15);
    assert.equal(end.x, 10);
    assert.equal(belt.conveyorWidth, undefined);
    if (save) assert.equal(workspace.applyComponentProperties().error, undefined);
    workspace.closeComponentProperties();
  }
  near(end.x, 15);
  assert.equal(belt.conveyorWidth, 1.25);
  assert.equal(belt.workpieceSpeed, 0);
  assert.equal(belt.nodes, undefined);
});

test('shape editor applies preset edges and circles live, and isolates custom dialog drafts', () => {
  const workspace = loadComponent('WorkspaceLayout', {defineProps: () => ({})},
    'placedComponents, handleUpdateComponentProperties, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  workspace.placedComponents.value.push(buffer({id: 'part', x: -2, y: -1, width: 4, height: 2}));
  const item = workspace.placedComponents.value[0];
  const editor = draft => loadComponent('properties/ShapeEditor', {
    defineProps: () => ({get item() { return draft ? workspace.componentPropertiesDraft.value : item; }, live: !draft}),
    defineEmits: () => (event, patch) => {
      if (event === 'change') (draft ? workspace.stageComponentProperties : workspace.handleUpdateComponentProperties)({id: item.id, ...patch});
    },
  }, 'choose, selected, parameters, editParameter, startSketch, sketch, finishSketch, error, points');
  const live = editor(false);
  for (const preset of Object.keys(shapeGeometry.shapePresets)) {
    live.choose(preset);
    assert.equal(item.shape?.kind ?? 'rectangle', preset);
  }
  live.choose('elbow');
  live.selected.value = 1;
  live.editParameter('length', {target: {value: '1.25'}});
  near(live.parameters.value.length, 1.25);
  near(live.points.value[3].y, 1.25);
  live.choose('circle');
  live.editParameter('length', {target: {value: '2.5'}});
  assert.deepEqual([item.width, item.height], [5, 5]);
  workspace.handleUpdateComponentProperties({id: item.id, height: 4});
  assert.deepEqual([item.width, item.height], [4, 4]);
  for (const save of [false, true]) {
    workspace.openComponentProperties(item.id);
    const dialog = editor(true);
    dialog.startSketch();
    dialog.sketch.value = [{x: 0, y: 0}, {x: 4, y: 3}, {x: 0, y: 3}, {x: 4, y: 0}];
    dialog.finishSketch();
    assert.ok(dialog.error.value);
    dialog.sketch.value = [{x: 0, y: 0}, {x: 4, y: 0}, {x: 0, y: 3}];
    dialog.finishSketch();
    assert.equal(workspace.componentPropertiesDraft.value.shape.kind, 'custom');
    assert.equal(item.shape.kind, 'circle');
    if (save) assert.equal(workspace.applyComponentProperties().error, undefined);
    workspace.closeComponentProperties();
  }
  assert.equal(item.shape.kind, 'custom');
  assert.deepEqual([item.width, item.height, item.x, item.y], [4, 3, -2, -1.5]);
  live.choose('rectangle');
  assert.equal(item.shape, null);
});

test('custom shape hit testing, ports and drag collision respect the empty notch after rotation', t => {
  const item = buffer({x: 0, y: 0, width: 10, height: 10, shape: {kind: 'elbow'}, unloadPoint: {x: 5, y: 0}});
  const canvas = createCanvas([item]);
  t.after(() => canvas.dispose());
  assert.equal(canvas.api.hitTestComponent(8, 8), null);
  assert.equal(canvas.api.hitTestComponent(1, 8).id, item.id);
  const footprint = componentCollision.getCollisionFootprint(item);
  const box = {x: 6, y: 6, width: 1, height: 1};
  assert.equal(componentCollision.footprintsOverlap(footprint, box), false);
  assert.equal(componentCollision.footprintsOverlap(footprint, {...box, x: 3.5}), true);
  near(componentCollision.distanceToCollisionFootprint({x: 7, y: 7}, footprint), 3);
  near(componentCollision.resolveComponentDrag([box], [footprint], {x: -5, y: 0}).x, -2);
  const port = componentPorts.getComponentPortPosition(item, 'unloadPoint');
  near(port.x, 10); near(port.y, 4);
  const rotated = componentCollision.getCollisionFootprint({...item, rotationAngle: 90});
  assert.equal(componentCollision.footprintsOverlap(rotated, {x: 7, y: 1, width: 1, height: 1}), false);
  assert.equal(componentCollision.footprintsOverlap(rotated, box), true);
  const circle = componentCollision.getCollisionFootprint({...item, shape: {kind: 'circle'}});
  assert.equal(componentCollision.footprintsOverlap(circle, {x: 0, y: 0, width: 1, height: 1}), false);
});

test('property dialog keeps an unfinished outline open until the user closes or cancels it', () => {
  let saves = 0;
  const dialog = loadComponent('ComponentPropertiesDialog', {
    defineProps: () => ({item: {type: 'buffer'}, applyDraft() { saves++; return {}; }}),
  }, 'activeTab, pendingSketch, saveChanges, saveError, isDirty');
  dialog.activeTab.value = 'info';
  dialog.pendingSketch.value = 'basic';
  assert.equal(dialog.isDirty.value, true);
  dialog.saveChanges(true);
  assert.equal(saves, 0);
  assert.equal(dialog.activeTab.value, 'basic');
  assert.ok(dialog.saveError.value);
  dialog.pendingSketch.value = null;
  dialog.saveChanges(false);
  assert.equal(saves, 1);
});

test('edge locks keep both world endpoints fixed through adjacent edits, resize attempts and draft save', () => {
  const w = loadComponent('WorkspaceLayout', {defineProps: () => ({})},
    'placedComponents, handleUpdateComponentProperties, openComponentProperties, componentPropertiesDraft, stageComponentProperties, applyComponentProperties, closeComponentProperties');
  w.placedComponents.value.push(buffer({id: 'shape', x: 2, y: -3, width: 5, height: 3, rotationAngle: 37}));
  const item = w.placedComponents.value[0];
  const editor = draft => loadComponent('properties/ShapeEditor', {
    defineProps: () => ({get item() { return draft ? w.componentPropertiesDraft.value : item; }, live: !draft}),
    defineEmits: () => (event, patch) => {
      if (event === 'change') (draft ? w.stageComponentProperties : w.handleUpdateComponentProperties)({id: item.id, ...patch});
    },
  }, 'selected, parameters, editParameter, toggleLock, blocked, choose, grab, drag, setLocks, error');
  const live = editor(false);
  const anchors = stations.getShapeOutline(item).slice(0, 2);
  const verify = obj => stations.getShapeOutline(obj).slice(0, 2).forEach((p, i) => {
    near(p.x, anchors[i].x); near(p.y, anchors[i].y);
  });
  const change = (ui, key, value) => ui.editParameter(key, {target: {value: String(value)}});
  live.toggleLock();
  assert.equal(live.blocked.value, true);
  live.grab(0, {});
  assert.equal(live.drag.value, null);
  live.choose('circle');
  w.handleUpdateComponentProperties({id: item.id, width: 8});
  assert.equal(item.width, 5);
  live.selected.value = 1;
  change(live, 'length', 4);
  near(live.parameters.value.length, 4);
  verify(item);
  change(live, 'start', 120);
  near(live.parameters.value.start, 120);
  near(live.parameters.value.angle, 60);
  near(live.parameters.value.length, 4);
  verify(item);
  live.selected.value = 3;
  change(live, 'angle', -80);
  near(live.parameters.value.angle, 280);
  verify(item);
  change(live, 'end', 105);
  near(live.parameters.value.end, 105);
  verify(item);
  for (const save of [false, true]) {
    w.openComponentProperties(item.id);
    const dialog = editor(true);
    dialog.selected.value = 1;
    change(dialog, 'length', 4.5);
    near(dialog.parameters.value.length, 4.5);
    verify(w.componentPropertiesDraft.value);
    dialog.toggleLock();
    assert.deepEqual(Array.from(item.lockedEdges), [0]);
    if (save) assert.equal(w.applyComponentProperties().error, undefined);
    w.closeComponentProperties();
    verify(item);
  }
  assert.deepEqual(Array.from(item.lockedEdges), [0, 1]);
  live.setLocks([]);
  assert.equal(item.lockedEdges.length, 0);
});

test('edge angles use polygon winding and preserve reflex corners for both drawing directions', () => {
  const {shapePoints, edgeParameters, editEdge} = shapeGeometry;
  const points = shapePoints({kind: 'elbow'}, 5, 5);
  for (const [ring, i] of [[points, 3], [[...points].reverse(), 2]]) {
    near(edgeParameters(ring, i).start, 270);
    const changed = editEdge(ring, i, 'start', 240, [i - 1]);
    near(edgeParameters(changed, i).start, 240);
    near(edgeParameters(changed, i).length, edgeParameters(ring, i).length);
    assert.equal(editEdge(ring, i, 'length', 2, [i - 1, i + 1]), null);
  }
});

test('shape drawing and vertex dragging keep unsnapped pointer positions in both property views', () => {
  for (const live of [false, true]) {
    const editor = loadComponent('properties/ShapeEditor', {
      defineProps: () => ({item: buffer({width: 4, height: 2}), live}),
      DOMPoint: class {
        constructor(x, y) { this.x = x; this.y = y; }
        matrixTransform() { return this; }
      },
    }, 'board, place, move, grab, points, startSketch, cancelSketch');
    editor.board.value = {getScreenCTM: () => ({inverse: () => ({})}), setPointerCapture() {}};
    const pointer = {clientX: 237.25, clientY: 121.5};
    const check = () => {
      near(editor.points.value[0].x, 2 + 7.25 / 85);
      near(editor.points.value[0].y, 1 + 1.5 / 85);
    };
    editor.startSketch();
    editor.place(pointer);
    check();
    editor.cancelSketch();
    editor.grab(0, {pointerId: 1});
    editor.move(pointer);
    check();
  }
});

test('part registry distinguishes producers from references and merges shared outputs', () => {
  const items = [
    {id:'input', type:'systemInput', inputRuleRows:[{partType:' Bolt ', name:'Bolt'}]},
    {id:'assembly', type:'assemblyWorkstation', assemblyRows:[{partType:'Assembly1', components:[{partType:'Missing'}]}]},
    {id:'split', type:'disassemblyWorkstation', disassemblyRows:[{partType:'Assembly1', outputs:[{partType:'Bolt', name:'Other'}, {partType:'Wheel'}]}]},
  ];
  const registry = registryApi.partRegistry(items);
  assert.deepEqual(Array.from(registryApi.partOptions(items), p => p.partType), ['Bolt','Assembly1','Wheel']);
  assert.equal(registry.get('Bolt').sources.length, 2);
  assert.match(registry.get('Bolt').warning, /名称冲突/);
  assert.match(registry.get('Missing').warning, /缺少生产来源/);
  assert.equal(registry.get('Assembly1').references[0].label, 'split');
  assert.equal(registryApi.partRegistry([]).size, 0);
});

test('workspaces allocate independent input numbers', () => {
  const w = loadComponent('WorkspaceLayout', {}, 'placedComponents, handleComponentPlaced');
  for (let i=0; i<2; i++) w.handleComponentPlaced({id:'input'+i, type:'systemInput', x:i*10, y:0, width:3, height:3});
  const items = w.placedComponents.value;
  assert.deepEqual(Array.from(items, item => item.inputRuleRows[0].partType), ['Part1','Part2']);
});

test('assembly and disassembly editors reserve numbers across stations and unsaved rows', () => {
  const components = [
    {id:'a', type:'assemblyWorkstation', assemblyRows:[{partType:'Assembly1',name:'Kit'}]},
    {id:'d', type:'disassemblyWorkstation', disassemblyRows:[{partType:'Assembly1',outputs:[{partType:'Disassembly1'}]}]},
  ];
  for (const assembly of [true,false]) {
    const name = assembly ? 'Assembly' : 'Disassembly';
    const item = {id:'new', type:name.toLowerCase()+'Workstation'};
    const factories = vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../src/utils/'+name.toLowerCase()+'Table.js'),'utf8')
      .replace(/^import .*;\r?$/gm,'').replace(/export /g,'')+'\n;({create'+name+'Row})');
    const editor = loadComponent(name+'TableProperties', {...factories, assignType:registryApi.changePartType, defineProps:()=>({item,components})},
      'addRow, addPart, current, rows, partTypes, choices, changePartType');
    editor.addRow();
    if (assembly) editor.addRow();
    else {
      assert.equal(editor.current.value.partType, '');
      editor.changePartType(editor.current.value, 'Assembly1');
      assert.equal(editor.current.value.name, 'Kit');
      editor.addPart();
      editor.addPart();
    }
    const rows = assembly ? editor.rows.value : editor.current.value.outputs;
    assert.deepEqual(Array.from(rows, r => r.partType), [name+'2', name+'3']);
    assert.ok(editor.partTypes.value.some(p => p.partType === name+'3'));
    const available = () => Array.from(editor.choices.value.parts, p => p.partType);
    assert.ok(!available().includes(editor.current.value.partType));
    assert.ok(available().includes(name+'2'));
    if (assembly) {
      editor.addPart();
      editor.changePartType(editor.current.value.components[0], 'Assembly1');
    }
    const listed = assembly ? 'Assembly1' : 'Disassembly2';
    assert.ok(!editor.choices.value.main.some(p => p.partType === listed));
    editor.changePartType(editor.current.value, ' Disassembly1 ');
    assert.ok(!available().includes('Disassembly1'));
    assert.ok(available().includes('Assembly1'));
  }
});

test('editing the last source offers sync, keep references or cancel', () => {
  const source = {type:'systemInput', inputRuleRows:[{partType:'A'}]};
  const target = {type:'disassemblyWorkstation', disassemblyRows:[{partType:'A', name:'Old', outputs:[]}]};
  const proposed = {...source, inputRuleRows:[{partType:'B',name:'New'}]};
  const change = (...answers) => registryApi.checkPartChanges([source,target],source,proposed,()=>answers.shift());
  assert.equal(change(false,false),false);
  assert.equal(change(false,true),true);
  assert.equal(target.disassemblyRows[0].partType,'A');
  assert.equal(change(true),true);
  assert.equal(target.disassemblyRows[0].partType,'B');
  assert.equal(target.disassemblyRows[0].name,'New');
});

test('recipe editors render after adding, clearing and adding again or reopening', async () => {
  // Exercise Vue's optimized branch patching. A valid current row alone does not guarantee a mounted editor.
  const element = tag => ({tag, children: [], props: {}});
  const renderer = vue.createRenderer({
    createElement: element, createText: element, createComment: element,
    setText() {}, setElementText(el, text) { el.text = text; el.children = []; },
    patchProp(el, key, old, value) { el.props[key] = value; },
    parentNode: el => el.parent,
    nextSibling: el => el.parent.children[el.parent.children.indexOf(el) + 1],
    insert(el, parent, anchor) {
      el.parent = parent;
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, el);
    },
    remove(el) { el.parent.children.splice(el.parent.children.indexOf(el), 1); },
  });
  for (const kind of ['Assembly', 'Disassembly']) {
    const name = kind + 'TableProperties';
    const source = fs.readFileSync(path.resolve(__dirname, '../src/components/'+name+'.vue'), 'utf8');
    const {code} = require('@vue/compiler-dom').compile(parse(source).descriptor.template.content, {prefixIdentifiers:true, cacheHandlers:true, hoistStatic:true});
    const render = new Function('Vue', code)({...vue, vModelSelect:{}, vModelText:{}});
    const item = {id:'station', type:kind.toLowerCase()+'Workstation'};
    const bindings = {defineProps:()=>({item, components:[item]}), getComponentLabel:()=>kind,
      ['create'+kind+'Row']:()=>({partType:'A', components:[], outputs:[]}),
      ['copy'+kind+'Rows']:()=>[], ['get'+kind+'TableError']:()=>''};
    const state = loadComponent(name, bindings,
      'editing,open,rows,rowKeys,selected,selectedPart,current,addRow,removeRow,partTypes,error,save,addPart,removePart,movePart,choices');
    const app = renderer.createApp({setup:()=>({...state, item, getComponentLabel:()=>kind}), render});
    app.component('Dialog', {render(){return vue.h('section',[vue.renderSlot(this.$slots,'default')])}});
    for (const field of ['PartTypeInput','AssemblyTimeField']) app.component(field,{render:()=>vue.h('input')});
    const root = element('root');
    const find = (cls, node=root) => node.props.class === cls ? node : node.children.map(child=>find(cls,child)).find(Boolean);
    app.mount(root);
    for (const action of [state.open,state.addRow,state.removeRow,state.addRow,state.addRow,state.removeRow,
      ()=>{state.editing.value=false},state.open,state.addRow]) {
      action();
      await vue.nextTick();
      if (!state.editing.value) continue;
      assert.equal(!!find('details-grid'), !!state.current.value, name+' row '+state.rowKeys.value[state.selected.value]);
      assert.equal(!!find('empty-state'), !state.current.value);
    }
    app.unmount();
  }
});
