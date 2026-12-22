import {configurationInfo} from './common.js';
import {AGV_CONFIGURATION_TYPE} from '../../utils/agvConfiguration.js';

const agvInfo = configurationInfo('AGV系统');

export default {
    type: AGV_CONFIGURATION_TYPE,
    dialogSize: {width: 1370, height: 460},
    groups: [
        {id: 'basic', label: 'AGV配置', fields: [{key: 'fleet', editor: 'agv-fleet'}]},
        {id: 'agv-parking', label: '停靠站点配置', fields: [{key: 'parking', editor: 'agv-parking'}]},
        agvInfo,
    ],
    panelGroups: [
        {id: 'basic', label: 'AGV系统', expanded: true, fields: [
            {key: 'configure', label: '编辑 AGV 系统', editor: 'component-properties'},
        ]},
        agvInfo,
    ],
};
