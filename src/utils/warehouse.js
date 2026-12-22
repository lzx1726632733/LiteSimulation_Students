export const WAREHOUSE_TYPE = 'warehouse';

export const WAREHOUSE_NODES = [
    {key: 'warehouseStart', end: 'start', label: '仓库节点1'},
    {key: 'warehouseEnd', end: 'end', label: '仓库节点2'},
];

export const WAREHOUSE_TRACK_POSITIONS = [
    {value: 'center', label: '居中'},
    {value: 'left', label: '左边'},
    {value: 'right', label: '右边'},
];

export const WAREHOUSE_DIRECTIONS = [
    {value: 'y', label: '+Y方向'},
    {value: 'x', label: '+X方向'},
];

export const WAREHOUSE_NUMBER_FIELDS = [
    {key: 'rowSpacing', label: '两行间距', unit: 'm', min: 0.5, max: 3, step: 'any'},
    {key: 'columns', label: '仓库列数', min: 1, max: 50, step: 1},
    {key: 'levels', label: '仓库层数', min: 1, max: 50, step: 1},
    {key: 'depth', label: '仓库深位', min: 1, max: 5, step: 1},
    {key: 'cellCapacity', label: '单元容量', min: 1, max: 50, step: 1},
    ...[['unitLength', '单元长'], ['unitWidth', '单元宽'], ['unitHeight', '单元高']].map(([key, label]) =>
        ({key, label, unit: 'm', min: 0.2, max: 3, step: 'any'})),
];

const DEFAULT_WAREHOUSE_SETTINGS = {
    rows: 2, trackPosition: 'center', rowSpacing: 1.5, columns: 20, levels: 5, depth: 1,
    displayLevel: 1, cellCapacity: 1, unitLength: 1.2, unitWidth: 0.8, unitHeight: 0.8, direction: 'y',
};

export function getWarehouseSettings(item, fallback = DEFAULT_WAREHOUSE_SETTINGS) {
    const settings = {...fallback};
    const stored = item?.warehouseSettings;
    if (!stored) return settings;
    if (stored.rows === 1 || stored.rows === 2) settings.rows = stored.rows;
    if (WAREHOUSE_TRACK_POSITIONS.some(option => option.value === stored.trackPosition)) settings.trackPosition = stored.trackPosition;
    if (WAREHOUSE_DIRECTIONS.some(option => option.value === stored.direction)) settings.direction = stored.direction;
    for (const {key, min, max, step} of WAREHOUSE_NUMBER_FIELDS) {
        const value = stored[key];
        if (Number.isFinite(value) && value >= min && value <= max && (step !== 1 || Number.isInteger(value))) {
            settings[key] = value;
        }
    }
    const displayLevel = Number.isInteger(stored.displayLevel) && stored.displayLevel > 0
        ? stored.displayLevel : settings.displayLevel;
    settings.displayLevel = Math.min(displayLevel, settings.levels);
    return settings;
}

// 先沿 +X 排列列数和深位，再把整张平面图旋转到选定轴向。
export function getWarehouseLayout(item) {
    const {rows, trackPosition, rowSpacing, columns, depth, unitLength, unitWidth, direction} = getWarehouseSettings(item);
    const run = columns * unitLength;
    const rackDepth = depth * unitWidth;
    const across = rows * rackDepth + (rows === 2 ? rowSpacing : 0);
    const clearance = (rows === 2 ? rowSpacing : DEFAULT_WAREHOUSE_SETTINGS.rowSpacing) / 2;
    const trackAcross = trackPosition === 'left' ? across + clearance
        : trackPosition === 'right' || rows === 1 ? -clearance : across / 2;
    const low = Math.min(0, trackAcross);
    const high = Math.max(across, trackAcross);
    const vertical = direction === 'y';
    const racks = Array.from({length: rows}, (_, index) => {
        const start = index * (rackDepth + rowSpacing);
        return vertical
            ? {x: high - start - rackDepth, y: 0, width: rackDepth, height: run, xCells: depth, yCells: columns}
            : {x: 0, y: start - low, width: run, height: rackDepth, xCells: columns, yCells: depth};
    });
    return {
        width: vertical ? high - low : run,
        height: vertical ? run : high - low,
        vertical,
        racks,
        track: vertical
            ? {start: {x: high - trackAcross, y: 0}, end: {x: high - trackAcross, y: run}}
            : {start: {x: 0, y: trackAcross - low}, end: {x: run, y: trackAcross - low}},
    };
}

const defaultLayout = getWarehouseLayout();
export const DEFAULT_WAREHOUSE_SIZE = {width: defaultLayout.width, height: defaultLayout.height};

export function getWarehouseBounds(item, {width, height} = getWarehouseLayout(item)) {
    // 旧模型保存的是图标尺寸，首次以货架绘制时仍沿用之前的中心。
    const legacyWidth = !item.warehouseSettings && item.width > 0 ? item.width : width;
    const legacyHeight = !item.warehouseSettings && item.height > 0 ? item.height : height;
    return {x: item.x + (legacyWidth - width) / 2, y: item.y + (legacyHeight - height) / 2, width, height};
}

export function getWarehouseTrackPoints(item) {
    const layout = getWarehouseLayout(item);
    const bounds = getWarehouseBounds(item, layout);
    return WAREHOUSE_NODES.map(({end}) => ({x: bounds.x + layout.track[end].x, y: bounds.y + layout.track[end].y}));
}

const cellKey = ({level, row, depth, column}) => `${level}/${row}/${depth}/${column}`;

function validCell(settings, address) {
    return [['level', settings.levels], ['row', settings.rows], ['depth', settings.depth],
        ['column', settings.columns]].every(([key, max]) => Number.isInteger(address?.[key]) && address[key] >= 1 && address[key] <= max);
}

export function getWarehouseCellAt(item, point) {
    const {displayLevel, cellCapacity} = getWarehouseSettings(item);
    const layout = getWarehouseLayout(item);
    const bounds = getWarehouseBounds(item, layout);
    for (const [index, rack] of layout.racks.entries()) {
        const x = point.x - bounds.x - rack.x, y = point.y - bounds.y - rack.y;
        if (x < 0 || x >= rack.width || y < 0 || y >= rack.height) continue;
        const xIndex = Math.min(rack.xCells - 1, Math.floor(x / rack.width * rack.xCells));
        const yIndex = Math.min(rack.yCells - 1, Math.floor(y / rack.height * rack.yCells));
        const address = {level: displayLevel, row: index + 1,
            depth: layout.vertical ? rack.xCells - xIndex : yIndex + 1,
            column: (layout.vertical ? yIndex : xIndex) + 1};
        const key = cellKey(address);
        const count = (item.warehouseStock ?? []).filter(({location}) => cellKey(location) === key).length;
        return {...address, count, capacity: cellCapacity};
    }
    return null;
}

export function getVisibleWarehouseStock(item) {
    const {displayLevel} = getWarehouseSettings(item);
    const cells = new Map();
    for (const {location} of item.warehouseStock ?? []) {
        if (location.level !== displayLevel) continue;
        const key = cellKey(location);
        const cell = cells.get(key);
        if (cell) cell.count++;
        else cells.set(key, {...location, count: 1});
    }
    return [...cells.values()];
}

export function getWarehouseStockError(item) {
    const settings = getWarehouseSettings(item);
    for (const {location} of item.warehouseStock ?? []) {
        if (!validCell(settings, location) || location.stack > settings.cellCapacity) {
            return '调整后有在库工件的货格或堆叠位置会超出范围，请先由 AGV 取出相关工件。';
        }
    }
    return '';
}

// 投料可指定货格，也可按从底层开始的层、行、深位、列顺序自动分配。
export function storeWarehouseWorkpiece(item, workpiece, address) {
    const stock = item.warehouseStock ?? [];
    const settings = getWarehouseSettings(item);
    if (!((typeof workpiece?.id === 'string' && workpiece.id.trim()) || Number.isFinite(workpiece?.id))) {
        return {error: '投料工件必须有唯一编号。'};
    }
    if (stock.some(entry => entry.workpiece.id === workpiece.id)) return {error: '该工件已在仓库中。'};
    if (address != null && !validCell(settings, address)) return {error: '指定的仓库货格超出范围。'};
    const stacks = new Map();
    for (const {location} of stock) {
        const key = cellKey(location);
        stacks.set(key, Math.max(stacks.get(key) ?? 0, location.stack));
    }
    if (address == null) {
        search:
        for (let level = 1; level <= settings.levels; level++) {
            for (let row = 1; row <= settings.rows; row++) {
                for (let depth = 1; depth <= settings.depth; depth++) {
                    for (let column = 1; column <= settings.columns; column++) {
                        const cell = {level, row, depth, column};
                        if ((stacks.get(cellKey(cell)) ?? 0) >= settings.cellCapacity) continue;
                        address = cell;
                        break search;
                    }
                }
            }
        }
        if (!address) return {error: '仓库已满。'};
    }
    const {level, row, depth, column} = address;
    const stack = (stacks.get(cellKey(address)) ?? 0) + 1;
    if (stack > settings.cellCapacity) return {error: '指定的仓库货格已满。'};
    const location = {level, row, depth, column, stack};
    return {stock: [...stock, {workpiece: {...workpiece}, location}], location};
}

export function takeWarehouseWorkpiece(item, workpieceId) {
    const stock = item.warehouseStock ?? [];
    const entry = stock.find(({workpiece}) => workpiece.id === workpieceId);
    if (!entry) return {error: '仓库中没有该工件。'};
    const key = cellKey(entry.location);
    if (stock.some(({location}) => location.stack > entry.location.stack && cellKey(location) === key)) {
        return {error: '该工件上方还有工件，请先取出上层工件。'};
    }
    return {stock: stock.filter(current => current !== entry), workpiece: entry.workpiece, location: entry.location};
}
