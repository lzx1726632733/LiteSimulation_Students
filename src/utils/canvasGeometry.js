export function encloseCanvasBounds(bounds) {
    if (!bounds.length) return null;
    const x = Math.min(...bounds.map(item => item.x));
    const y = Math.min(...bounds.map(item => item.y));
    return {
        x, y,
        width: Math.max(...bounds.map(item => item.x + item.width)) - x,
        height: Math.max(...bounds.map(item => item.y + item.height)) - y,
    };
}
