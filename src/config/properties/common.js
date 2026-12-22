import {getDefaultShadowColor} from '../../utils/componentAppearance.js';
import {getComponentLabel} from '../../utils/componentLabel.js';
import {getComponentBounds, getComponentCenter, getComponentRotationDegrees} from '../../utils/stations.js';

export const rotation = {
    key: 'rotationAngle', label: '方向调整', editor: 'number', unit: '度',
    min: 0, max: 359.99, read: getComponentRotationDegrees,
};

export const shapeField = {key: 'shape', label: '控件形状', editor: 'shape'};

export const dimensions = ['width', 'height'].map(key => ({
    key, label: key === 'width' ? '水平尺寸' : '垂直尺寸', editor: 'number',
    unit: 'm', min: 0.01, live: true, read: item => getComponentBounds(item)[key],
}));

export const coordinates = {
    key: 'coordinates', editor: 'pair',
    fields: ['x', 'y'].map(axis => ({
        key: axis === 'x' ? 'centerX' : 'centerY',
        label: axis.toUpperCase() + ' 坐标', editor: 'number', unit: 'm',
        read: item => getComponentCenter(item)[axis],
    })),
};

export function basicInformation(typeLabel, defaultColor) {
    return {
        id: 'info', label: '基本信息',
        fields: [
            {key: 'name', label: '名称', editor: 'readonly', read: getComponentLabel},
            {key: 'type', label: '类型', editor: 'readonly', read: () => typeLabel},
            {key: 'shadowColor', label: '阴影颜色', editor: 'color', read: item => item.shadowColor || defaultColor(item)},
        ],
    };
}

export function configurationInfo(name) {
    const info = basicInformation(name, item => getDefaultShadowColor(item.type));
    info.fields.push({key: 'dimensions', editor: 'pair', fields: dimensions}, coordinates);
    return info;
}
