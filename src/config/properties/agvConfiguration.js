import {AGV_CONFIGURATION_TYPE} from '../../utils/agvConfiguration.js';

export default {
    type: AGV_CONFIGURATION_TYPE,
    dialogSize: {width: 1370, height: 460},
    groups: [
        {id: 'basic', label: '基本属性', fields: [{key: 'fleet', editor: 'agv-fleet'}]},
        {id: 'agv-routes', label: 'AGV运行路线', fields: [{key: 'routes', editor: 'agv-network'}]},
        {id: 'agv-stations', label: '站点列表', fields: [{key: 'stations', editor: 'agv-network'}]},
        {id: 'agv-segments', label: '线段列表', fields: [{key: 'segments', editor: 'agv-network'}]},
    ],
    panelGroups: [
        {id: 'basic', label: 'AGV配置', expanded: true, fields: [
            {key: 'configure', label: '编辑 AGV 配置', editor: 'component-properties'},
        ]},
    ],
};
