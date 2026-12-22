
import {CIRCULAR_OBSTACLE_TYPE, getCircleRadius} from './componentAppearance.js';
import {shapePoints, pointBounds} from './shapeGeometry.js';
import {getTriangleVertices, TRIANGULAR_OBSTACLE_TYPE} from './triangleObstacle.js';
import {getWallOuterBounds, getWallSettings, RECTANGULAR_WALL_TYPE} from './rectangularWall.js';
import {getWarehouseBounds, WAREHOUSE_TYPE} from './warehouse.js';

// 站点的 x/y 始终表示中心，尺寸以米保存。
export const STATION_TYPES = [
  { value: "parking", label: "停靠站点", color: "#3b82f6", fill: "#dbeafe" },
  { value: "charging", label: "充电站点", color: "#16a34a", fill: "#dcfce7" },
  { value: "junction", label: "路径节点", color: "#9333ea", fill: "#f3e8ff" },
  { value: "elevator", label: "提升机站点", color: "#ea580c", fill: "#ffedd5" },
];

export const DEFAULT_STATION_SIZE = { width: 3, height: 3 };

export const getStationType = (component) =>
  STATION_TYPES.find((type) => type.value === component?.stationType) || STATION_TYPES.find(type => type.value === 'junction');

// 每种站点独立编号；删除或转出分类后，空出的序号可再次使用。
export const getNextStationIndex = (components, stationType, excludedId) => {
  const used = new Set(components
    .filter((item) => item.type === "node" && item.id !== excludedId &&
      getStationType(item).value === stationType)
    .map((item) => item.index));
  let index = 1;
  while (used.has(index)) index += 1;
  return index;
};

// 同时兼容原来没有尺寸的站点。
export const getComponentBounds = (component) => {
  if (component.type === WAREHOUSE_TYPE) return getWarehouseBounds(component);
  if (component.type === RECTANGULAR_WALL_TYPE) {
    const {width, height} = getWallSettings(component);
    return {x: component.x, y: component.y, width, height};
  }
  if (component.type === TRIANGULAR_OBSTACLE_TYPE) return pointBounds(getTriangleVertices(component));
  if (component.type === CIRCULAR_OBSTACLE_TYPE) {
    const diameter = 2 * getCircleRadius(component);
    return {x: component.x, y: component.y, width: diameter, height: diameter};
  }
  const isStation = component.type === "node";
  const width = isStation ? (component.width > 0 ? component.width : DEFAULT_STATION_SIZE.width) : (component.width ?? 0);
  const height = isStation ? (component.height > 0 ? component.height : DEFAULT_STATION_SIZE.height) : (component.height ?? 0);
  return {
    x: component.x - (isStation ? width / 2 : 0),
    y: component.y - (isStation ? height / 2 : 0),
    width,
    height,
  };
};

export const getComponentCenter = (component) => {
  if (component.type === "node") return { x: component.x, y: component.y };
  const {x, y, width, height} = getComponentBounds(component);
  return {x: x + width / 2, y: y + height / 2};
};

// 一个单位表示顺时针转 90°。模型坐标和本地尺寸仍按未旋转矩形存储。
export const getComponentQuarterTurns = (component) => {
  const turns = component.quarterTurns;
  return Number.isInteger(turns) ? ((turns % 4) + 4) % 4 : 0;
};

export const getComponentRotationDegrees = (component) => {
  const extra = Number.isFinite(component?.rotationAngle)
    ? component.rotationAngle : 0;
  return ((getComponentQuarterTurns(component) * 90 + extra) % 360 + 360) % 360;
};

const ROTATABLE_PRODUCTION_TYPES = new Set([
  'node',
  'systemInput', 'systemOutput', 'workstation', 'parallelWorkstation',
  'assemblyWorkstation', 'disassemblyWorkstation', 'buffer',
]);

export const getShapeOutline = component => {
  const {width, height} = getComponentBounds(component);
  const center = getComponentCenter(component);
  const angle = -getComponentRotationDegrees(component) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return shapePoints(component.shape, width, height).map(point => {
    const x = point.x - width / 2, y = point.y - height / 2;
    return {x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos};
  });
};

export const getComponentFootprint = (component) => {
  if (component.type === RECTANGULAR_WALL_TYPE) return getWallOuterBounds(component);
  if (component.type === WAREHOUSE_TYPE) return getWarehouseBounds(component);
  if (component.type === 'node' && getStationType(component).value === 'junction') {
    return {x: component.x, y: component.y, width: 0, height: 0};
  }
  const bounds = getComponentBounds(component);
  if (component.type === TRIANGULAR_OBSTACLE_TYPE || component.type === CIRCULAR_OBSTACLE_TYPE || component.shape?.kind === 'circle') return bounds;
  if (component.shape) return pointBounds(getShapeOutline(component));
  if (ROTATABLE_PRODUCTION_TYPES.has(component.type)) {
    const angle = getComponentRotationDegrees(component) * Math.PI / 180;
    const width = Math.abs(bounds.width * Math.cos(angle)) + Math.abs(bounds.height * Math.sin(angle));
    const height = Math.abs(bounds.width * Math.sin(angle)) + Math.abs(bounds.height * Math.cos(angle));
    const center = getComponentCenter(component);
    return {x: center.x - width / 2, y: center.y - height / 2, width, height};
  }
  if (getComponentQuarterTurns(component) % 2 === 0) return bounds;
  const {x, y} = getComponentCenter(component);
  return {
    x: x - bounds.height / 2,
    y: y - bounds.width / 2,
    width: bounds.height,
    height: bounds.width,
  };
};
