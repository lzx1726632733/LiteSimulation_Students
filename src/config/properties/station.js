import {STATION_TYPES, getStationType} from '../../utils/stations.js';
import {basicInformation, coordinates, dimensions, rotation, shapeField} from './common.js';

export default {
    type: 'node',
    groups: [
        {
            id: 'basic', label: '站点属性', expanded: true,
            fields: [
                {
                    key: 'stationType', label: '站点类型', editor: 'select',
                    options: STATION_TYPES, read: item => getStationType(item).value,
                },
                rotation,
                ...[...dimensions, shapeField].map(field => ({
                    ...field, visible: item => getStationType(item).value !== 'junction',
                })),
                {
                    key: 'liftTime', label: '提升时间', editor: 'number', unit: '秒', min: 0,
                    visible: item => getStationType(item).value === 'elevator',
                    read: item => item.liftTime ?? 0,
                },
                coordinates,
            ],
        },
        basicInformation('站点', item => getStationType(item).fill),
    ],
};
