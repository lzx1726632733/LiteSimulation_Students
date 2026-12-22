import {basicInformation, configurationInfo, coordinates, dimensions, rotation, shapeField} from './common.js';
import {getDefaultShadowColor, getCircleRadius, MIN_CIRCLE_RADIUS} from '../../utils/componentAppearance.js';
import {getComponentLabel} from '../../utils/componentLabel.js';
import {DEFAULT_WORKPIECE_SPEED, getConveyorWidth, getEditableRouteGeometry} from '../../utils/connectionLine.js';
import {getWallSettings, RECTANGULAR_WALL_TYPE, WALL_THICKNESS_MODES} from '../../utils/rectangularWall.js';
import {TRIANGULAR_OBSTACLE_TYPE} from '../../utils/triangleObstacle.js';
import {getComponentFootprint} from '../../utils/stations.js';
import {WAREHOUSE_TYPE} from '../../utils/warehouse.js';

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

const processInfo = configurationInfo('工序流转');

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
    control('createScript', '创建脚本', [...dimensions, shapeField, {key: 'rotationDelta', label: '方向调整', editor: 'turn'}, coordinates]),
    {
        type: 'processSheet',
        dialogSize: {width: 880, height: 500},
        groups: [
            {id: 'flow', label: '工序流转配置', fields: [{key: 'processFlows', editor: 'process-flow'}]},
            processInfo,
        ],
        panelGroups: [
            {id: 'basic', label: '工序流转', expanded: true, fields: [
                {key: 'configure', label: '工序流转配置', editor: 'component-properties'},
            ]},
            processInfo,
        ],
    },
    control('rectangularObstacle', '矩形障碍物', [
        ...dimensions.map(field => ({...field, read: item => getComponentFootprint(item)[field.key]})),
        {key: 'rotationDelta', label: '方向调整', editor: 'turn'}, coordinates,
    ]),
    control(TRIANGULAR_OBSTACLE_TYPE, '三角形障碍物', [{key: 'triangle', editor: 'obstacle-settings'}, coordinates]),
    control('circularObstacle', '圆形障碍物', [
        {key: 'circleRadius', label: '半径', editor: 'number', unit: 'm',
            min: MIN_CIRCLE_RADIUS, precision: null, step: 'any', read: getCircleRadius},
        coordinates,
    ], [], false),
    control(RECTANGULAR_WALL_TYPE, '矩形墙', [
        ...[['width', '长度'], ['height', '宽度'], ['wallThickness', '墙体厚度']].map(([key, label]) => ({
            key, label, editor: 'number', min: Number.MIN_VALUE, step: 'any', precision: null, unit: 'm',
            read: item => getWallSettings(item)[key],
        })),
        {key: 'wallThicknessMode', label: '厚度方向', editor: 'select', options: WALL_THICKNESS_MODES,
            read: item => getWallSettings(item).wallThicknessMode},
        {key: 'wallExits', editor: 'obstacle-settings'}, coordinates,
    ], [], false),
    {
        ...control(WAREHOUSE_TYPE, '立体仓库', [{key: 'rackSettings', editor: 'warehouse'}], [coordinates], false),
        dialogSize: {width: 560, height: 680},
    },
    ...[['capacityConfiguration', '容量配置'], ['feedingControl', '投料控制']]
        .map(([type, name]) => control(type, name, [...dimensions, shapeField, coordinates], [], false)),
];
