import {basicInformation, coordinates, dimensions, rotation, shapeField} from './common.js';
import {getDefaultShadowColor, getCircleRadius, MIN_CIRCLE_RADIUS} from '../../utils/componentAppearance.js';
import {getComponentLabel} from '../../utils/componentLabel.js';
import {DEFAULT_WORKPIECE_SPEED, getConveyorWidth, getEditableRouteGeometry} from '../../utils/connectionLine.js';

function control(type, name, fields, extra = [], color = true) {
    const info = basicInformation(name, item => getDefaultShadowColor(item.type));
    if (!color) info.fields = info.fields.filter(field => field.key !== 'shadowColor');
    info.fields.push(...extra);
    return {
        type,
        groups: [{id: 'basic', label: name + '属性', expanded: true, fields}, info],
    };
}

const production = {
    systemInput: ['输入', 'input'],
    systemOutput: ['输出'],
    workstation: ['设备', 'equipment'],
    parallelWorkstation: ['加工站', 'equipment'],
    assemblyWorkstation: ['装配站', 'allocation', 'assembly'],
    disassemblyWorkstation: ['拆卸站', 'allocation', 'disassembly'],
    buffer: ['缓冲区', 'equipment'],
};

const route = {key: 'route', editor: 'route'};
const endpoints = ['fromId', 'toId'].map(key => ({
    key, label: key === 'fromId' ? '起点' : '终点', editor: 'readonly',
    read(item, components) {
        const target = components.find(component => component.id === item[key]);
        return target ? getComponentLabel(target) : '（对象已删除）';
    },
}));
const conveyorCenter = coordinates.fields.map((field, i) => ({
    ...field, editor: 'readonly',
    read(item, components) {
        const axis = i === 0 ? 'x' : 'y';
        const values = getEditableRouteGeometry(item, components)?.nodes.map(point => point[axis]);
        return values?.length ? Number(((Math.min(...values) + Math.max(...values)) / 2).toFixed(2)) : '—';
    },
}));

export const controls = [
    ...Object.entries(production).map(([type, [name, ...sections]]) => control(type, name, [
        rotation, {key: 'dimensions', editor: 'pair', fields: dimensions},
        shapeField,
        {key: 'production', editor: 'production', sections},
    ], [coordinates])),
    control('AGVpath', 'AGV路径', [route], [], false),
    control('connectionLine', '传送带', [
        {key: 'conveyorWidth', label: '传送带宽度', editor: 'number', unit: 'm',
            min: Number.MIN_VALUE, step: 'any', precision: null, read: getConveyorWidth},
        {key: 'workpieceSpeed', label: '传送带速度', editor: 'number', unit: 'm/s',
            min: 0, precision: null, read: item => item.workpieceSpeed ?? DEFAULT_WORKPIECE_SPEED},
        route,
    ], [...endpoints, ...conveyorCenter]),
    ...[['createScript', '创建脚本'], ['rectangularObstacle', '矩形障碍物']].map(([type, name]) =>
        control(type, name, [...dimensions, shapeField, {key: 'rotationDelta', label: '方向调整', editor: 'turn'}, coordinates])),
    control('circularObstacle', '圆形障碍物', [
        {key: 'circleRadius', label: '半径', editor: 'number', unit: 'm',
            min: MIN_CIRCLE_RADIUS, precision: null, step: 'any', read: getCircleRadius},
        coordinates,
    ], [], false),
    ...[['warehouse', '立体仓库'], ['capacityConfiguration', '容量配置'], ['feedingControl', '投料控制']]
        .map(([type, name]) => control(type, name, [...dimensions, shapeField, coordinates], [], false)),
];
