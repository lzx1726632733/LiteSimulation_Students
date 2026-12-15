// 顶点以外接框左下角为原点，保存为 0..1 的比例，编辑时转换为米。
export const shapePresets = {
    rectangle: {label: '矩形', points: [[0,0],[1,0],[1,1],[0,1]]},
    circle: {label: '圆形'},
    triangle: {label: '三角形', points: [[0,0],[1,0],[0.5,1]]},
    trapezoid: {label: '梯形', points: [[0,0],[1,0],[0.8,1],[0.2,1]]},
    elbow: {label: 'L 形', points: [[0,0],[1,0],[1,0.4],[0.4,0.4],[0.4,1],[0,1]]},
    steps: {label: '阶梯形', points: [[0,0],[1,0],[1,1/3],[2/3,1/3],[2/3,2/3],[1/3,2/3],[1/3,1],[0,1]]},
};

export function shapePoints(shape, width, height) {
    const points = shape?.points ?? shapePresets[shape?.kind ?? 'rectangle']?.points ?? [];
    return points.map(([x, y]) => ({x: x * width, y: y * height}));
}

export function pointBounds(points) {
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return {x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y};
}

const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const eps = 1e-9;
const sign = value => Math.abs(value) < eps ? 0 : Math.sign(value);
const onSegment = (a, b, p) => !sign(cross(a, b, p)) &&
    (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) <= eps;

function intersect(a, b, c, d) {
    return onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b) ||
        (sign(cross(a, b, c)) * sign(cross(a, b, d)) < 0 && sign(cross(c, d, a)) * sign(cross(c, d, b)) < 0);
}

export function polygonPatch(points, kind = 'custom') {
    const n = points.length;
    if (n < 3 || !points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
    const {x, y, width, height} = pointBounds(points);
    if (width < 0.01 - eps || height < 0.01 - eps) return null;
    for (let i = 0; i < n; i++) {
        const a = points[i], b = points[(i + 1) % n], c = points[(i + 2) % n];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01 - eps || onSegment(a, b, c) || onSegment(b, c, a)) return null;
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            if (intersect(a, b, points[j], points[(j + 1) % n])) return null;
        }
    }
    const normalized = points.map(p => [(p.x - x) / width, (p.y - y) / height]);
    return {width, height, shape: {kind, points: normalized}};
}

const degrees = radians => (radians * 180 / Math.PI + 360) % 360;
const direction = (a, b) => degrees(Math.atan2(b.y - a.y, b.x - a.x));
const winding = points => Math.sign(points.reduce((area, p, i) =>
    area + cross(points[0], p, points[(i + 1) % points.length]), 0));

export function edgeParameters(points, index) {
    const n = points.length;
    const a = points[index], b = points[(index + 1) % n];
    const angle = direction(a, b);
    const previous = direction(points[(index + n - 1) % n], a);
    const next = direction(b, points[(index + 2) % n]);
    const order = winding(points);
    return {
        length: Math.hypot(b.x - a.x, b.y - a.y), angle,
        start: (540 - order * (angle - previous)) % 360,
        end: (540 - order * (next - angle)) % 360,
    };
}

export function fixedVertices(count, locks) {
    return new Set(locks.flatMap(i => [i, (i + 1) % count]));
}

// 优先固定起点；终点已锁定时反向计算。夹角以相应顶点为旋转中心。
export function editEdge(points, index, field, value, locks = []) {
    const n = points.length, next = (index + 1) % n;
    const fixed = fixedVertices(n, locks);
    const reverse = field === 'end' || (field !== 'start' && fixed.has(next));
    const pivot = reverse ? next : index;
    const moving = reverse ? index : next;
    if (fixed.has(moving) || !Number.isFinite(value)) return null;
    const current = edgeParameters(points, index);
    const order = winding(points);
    let angle = current.angle;
    if (field === 'angle') angle = value;
    if (field === 'start') angle += order * (current.start - value);
    if (field === 'end') angle += order * (value - current.end);
    const length = field === 'length' ? value : current.length;
    const radians = angle * Math.PI / 180;
    const distance = reverse ? -length : length;
    const a = points[pivot], b = points[moving];
    const result = points.map(p => ({...p}));
    result[moving] = {x: a.x + distance * Math.cos(radians), y: a.y + distance * Math.sin(radians)};
    const adjacent = (moving + (reverse ? n - 1 : 1)) % n;
    const c = points[adjacent];
    if (field === 'length' && !fixed.has(adjacent)) {
        if (Math.abs(a.y - b.y) < eps && Math.abs(b.x - c.x) < eps) result[adjacent].x = result[moving].x;
        if (Math.abs(a.x - b.x) < eps && Math.abs(b.y - c.y) < eps) result[adjacent].y = result[moving].y;
    }
    return winding(result) === order ? result : null;
}

export function insideOutline(point, points) {
    let inside = false;
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if (onSegment(a, b, point)) return true;
        if ((a.y > point.y) !== (b.y > point.y) &&
            point.x < a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
    }
    return inside;
}

export function nearestBoundary(point, points) {
    let best = {distance: Infinity};
    points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
        const x = a.x + t * dx, y = a.y + t * dy;
        const distance = Math.hypot(point.x - x, point.y - y);
        if (distance < best.distance) best = {x, y, distance};
    });
    return best;
}

// 在局部轮廓内寻找能放下图标的空位，避免把图标画在 L 形的凹口里。
const iconCache = new WeakMap();
export function shapeIconPosition(shape, width, height) {
    if (shape.kind === 'circle') return {x: 0, y: 0, distance: width / 2};
    const cached = iconCache.get(shape);
    if (cached?.width === width && cached.height === height) return cached.position;
    const points = shapePoints(shape, width, height);
    let position = {x: 0, y: 0, distance: 0};
    function consider(p) {
        if (!insideOutline(p, points)) return;
        const {distance} = nearestBoundary(p, points);
        if (distance > position.distance) position = {x: p.x - width / 2, y: p.y - height / 2, distance};
    }
    consider({x: width / 2, y: height / 2});
    for (const part of convexParts(points)) {
        consider({x: part.reduce((s, p) => s + p.x, 0) / part.length, y: part.reduce((s, p) => s + p.y, 0) / part.length});
    }
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) consider({x: width * i / 10, y: height * j / 10});
    iconCache.set(shape, {width, height, position});
    return position;
}

// 分离轴检测只适用于凸多边形。对凹多边形剪耳，保留相对于同一原点的坐标。
export function convexParts(points) {
    const ring = [...points], parts = [];
    const area = ring.reduce((sum, p, i) => sum + cross(ring[0], p, ring[(i + 1) % ring.length]), 0);
    if (area < 0) ring.reverse();
    while (ring.length > 3) {
        const n = ring.length;
        const triple = i => [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
        const flat = ring.findIndex((p, i) => !sign(cross(...triple(i))));
        if (flat >= 0) { ring.splice(flat, 1); continue; }
        if (ring.every((p, i) => cross(...triple(i)) > 0)) break;
        const ear = ring.findIndex((p, i) => {
            const [a, b, c] = triple(i);
            return cross(a, b, c) > 0 && !ring.some(q => q !== a && q !== b && q !== c &&
                cross(a, b, q) >= -eps && cross(b, c, q) >= -eps && cross(c, a, q) >= -eps);
        });
        if (ear < 0) return [points];
        parts.push(triple(ear));
        ring.splice(ear, 1);
    }
    return [...parts, ring];
}
