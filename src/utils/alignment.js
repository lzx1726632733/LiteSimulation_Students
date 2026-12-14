// 所有矩形使用物理坐标：左下角 x/y，正数 width/height。
// raw 是鼠标未经网格吸附的位置，fallback 是 0.01m 步长后的候选位置。
export const alignPolygonEdges = (moving, targets, threshold, lockedAxis = null, accept = () => true) => {
  const edges = shape => {
    if (shape.radius || shape.parts) return [];
    const points = (shape.vertices ?? [{x: 0, y: 0}, {x: shape.width, y: 0},
      {x: shape.width, y: shape.height}, {x: 0, y: shape.height}])
      .map(p => ({x: p.x + shape.x, y: p.y + shape.y}));
    return points.map((a, i) => ({a, b: points[(i + 1) % points.length]}));
  };
  let best = null;
  const candidates = [];
  for (const shape of moving) for (const source of edges(shape)) {
    const length = Math.hypot(source.b.x - source.a.x, source.b.y - source.a.y);
    if (length < 1e-10) continue;
    const ux = (source.b.x - source.a.x) / length, uy = (source.b.y - source.a.y) / length;
    // 水平、垂直边继续由原来的轴向吸附处理。
    if (Math.abs(ux) < 1e-8 || Math.abs(uy) < 1e-8) continue;
    const nx = -uy, ny = ux;
    for (const target of targets) for (const edge of edges(target)) {
      const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y;
      const targetLength = Math.hypot(dx, dy);
      if (targetLength < 1e-10 || Math.abs(ux * dy - uy * dx) > targetLength * 1e-8) continue;
      const separation = (edge.a.x - source.a.x) * nx + (edge.a.y - source.a.y) * ny;
      const shift = lockedAxis === 'x' ? {x: 0, y: separation / ny}
        : lockedAxis === 'y' ? {x: separation / nx, y: 0}
        : {x: separation * nx, y: separation * ny};
      const distance = Math.hypot(shift.x, shift.y);
      if (distance > threshold) continue;
      const along = p => (p.x - source.a.x - shift.x) * ux + (p.y - source.a.y - shift.y) * uy;
      const start = Math.min(along(edge.a), along(edge.b)), end = Math.max(along(edge.a), along(edge.b));
      const overlaps = Math.min(length, end) - Math.max(0, start) > 1e-8;
      const makeGuide = offset => {
        const project = p => (p.x - source.a.x - offset.x) * ux + (p.y - source.a.y - offset.y) * uy;
        const low = Math.min(0, project(edge.a), project(edge.b));
        const high = Math.max(length, project(edge.a), project(edge.b));
        const point = t => ({x: source.a.x + offset.x + t * ux, y: source.a.y + offset.y + t * uy});
        return {axis: 'edge', fromPoint: point(low), toPoint: point(high)};
      };
      // 保留约束，即使单边吸附被阻挡，组合位移仍可能是合法的角点贴合。
      candidates.push({nx, ny, separation, overlaps, makeGuide});
      // 临近时优先贴合实际边段，避免已对齐的另一条延长线抢走贴合目标。
      if (best && ((best.overlaps && !overlaps) || (best.overlaps === overlaps && distance >= best.distance))) continue;
      // 平行边按所在直线对齐；沿边方向错开时，也允许吸附到延长线上。
      if (!accept(shift)) continue;
      best = {distance, overlaps, ...shift, guides: [makeGuide(shift)]};
    }
  }
  let intersection = null;
  for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
    const a = candidates[i], b = candidates[j];
    const determinant = a.nx * b.ny - a.ny * b.nx;
    if (Math.abs(determinant) < 1e-8) continue;
    const shift = {
      x: (a.separation * b.ny - a.ny * b.separation) / determinant,
      y: (a.nx * b.separation - a.separation * b.nx) / determinant,
    };
    const distance = Math.hypot(shift.x, shift.y);
    if (distance > threshold || (lockedAxis && Math.abs(shift[lockedAxis]) > 1e-8)) continue;
    const score = Number(a.overlaps) + Number(b.overlaps);
    if (intersection && (score < intersection.score || (score === intersection.score && distance >= intersection.distance))) continue;
    if (!accept(shift)) continue;
    intersection = {...shift, distance, score, guides: [a.makeGuide(shift), b.makeGuide(shift)]};
  }
  return intersection ?? best;
};

export const alignBounds = (raw, fallback, targets, threshold, lockedAxis = null) => {
  const anchors = (bounds, axis) => {
    const size = axis === "x" ? bounds.width : bounds.height;
    return [
      { value: bounds[axis], kind: "edge" },
      { value: bounds[axis] + size / 2, kind: "center" },
      { value: bounds[axis] + size, kind: "edge" },
    ];
  };
  const matches = {};
  for (const axis of ["x", "y"]) {
    if (axis === lockedAxis) continue;
    let best = null;
    for (const target of targets) {
      if (target.axes && !target.axes.includes(axis)) continue;
      for (const sourceAnchor of anchors(raw, axis)) {
        if (target.anchorKinds && !target.anchorKinds.includes(sourceAnchor.kind)) continue;
        for (const targetAnchor of anchors(target, axis)) {
          // 中线对中线；同侧边缘对齐及相邻边缘贴合。
          if (sourceAnchor.kind !== targetAnchor.kind) continue;
          const delta = targetAnchor.value - sourceAnchor.value;
          const distance = Math.abs(delta);
          if (distance > threshold + 1e-10) continue;
          if (!best || distance < best.distance - 1e-10 ||
            (Math.abs(distance - best.distance) <= 1e-10 &&
              ((target.id === "origin" && best.target.id !== "origin") ||
                (target.id !== "origin" && best.target.id !== "origin" &&
                  sourceAnchor.kind === "center" && best.kind !== "center")))) {
            best = { delta, distance, target, value: targetAnchor.value, kind: sourceAnchor.kind };
          }
        }
      }
    }
    if (best) matches[axis] = best;
  }

  const aligned = {
    ...fallback,
    x: matches.x ? raw.x + matches.x.delta : fallback.x,
    y: matches.y ? raw.y + matches.y.delta : fallback.y,
  };
  const guides = Object.entries(matches).map(([axis, match]) => {
    const other = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "height" : "width";
    return {
      axis, value: match.value, kind: match.kind, targetId: match.target.id,
      from: Math.min(aligned[other], match.target[other]),
      to: Math.max(aligned[other] + aligned[size], match.target[other] + match.target[size]),
    };
  });
  return { x: Number(aligned.x.toFixed(10)), y: Number(aligned.y.toFixed(10)), guides };
};
