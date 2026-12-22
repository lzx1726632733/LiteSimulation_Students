import station from './station.js';
import agvConfiguration from './agvConfiguration.js';
import {controls} from './controls.js';

const definitions = new Map([station, agvConfiguration, ...controls].map(definition => [definition.type, definition]));

export const getPropertyDefinition = type => definitions.get(type);

export const supportsPropertyDialog = type => definitions.has(type);
