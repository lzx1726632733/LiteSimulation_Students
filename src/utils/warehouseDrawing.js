import {AGV_PATH_COLOR, AGV_PATH_STROKE_WIDTH} from './agvPath.js';
import {getStationType} from './stations.js';

// 画布和属性预览共用同一份世界坐标平面图，线宽以屏幕像素计。
export function drawWarehousePlan(ctx, layout, {left, top, scale, stock = [], selected = false, preview = false}) {
    const x = meters => left + meters * scale;
    const y = meters => top + (layout.height - meters) * scale;
    ctx.save();
    if (preview) ctx.globalAlpha = 0.65;
    ctx.setLineDash([]);
    for (const [index, rack] of layout.racks.entries()) {
        const leftEdge = x(rack.x), topEdge = y(rack.y + rack.height);
        const width = rack.width * scale, height = rack.height * scale;
        ctx.fillStyle = selected ? '#e4efff' : '#f0f5fb';
        ctx.fillRect(leftEdge, topEdge, width, height);
        const cellWidth = width / rack.xCells, cellHeight = height / rack.yCells;
        for (const {row, depth, column, count} of stock) {
            if (row !== index + 1) continue;
            const cellX = leftEdge + (layout.vertical ? rack.xCells - depth : column - 1) * cellWidth;
            const cellY = topEdge + (rack.yCells - (layout.vertical ? column : depth)) * cellHeight;
            ctx.fillStyle = '#6ba7d4';
            ctx.fillRect(cellX, cellY, cellWidth, cellHeight);
            if (count > 1 && Math.min(cellWidth, cellHeight) >= 15) {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = '11px sans-serif';
                ctx.fillStyle = '#0e2b40';
                ctx.fillText(String(count), cellX + cellWidth / 2, cellY + cellHeight / 2);
            }
        }
        ctx.strokeStyle = '#81a0c1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < rack.xCells; i++) {
            const divider = leftEdge + i * width / rack.xCells;
            ctx.moveTo(divider, topEdge);
            ctx.lineTo(divider, topEdge + height);
        }
        for (let i = 1; i < rack.yCells; i++) {
            const divider = topEdge + i * height / rack.yCells;
            ctx.moveTo(leftEdge, divider);
            ctx.lineTo(leftEdge + width, divider);
        }
        ctx.stroke();
        ctx.strokeStyle = selected ? '#2566fd' : '#45688f';
        ctx.lineWidth = selected ? 2 : 1.25;
        ctx.strokeRect(leftEdge, topEdge, width, height);
    }
    const {start, end} = layout.track;
    ctx.strokeStyle = AGV_PATH_COLOR;
    ctx.lineWidth = AGV_PATH_STROKE_WIDTH;
    ctx.lineCap = 'butt';
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x(start.x), y(start.y));
    ctx.lineTo(x(end.x), y(end.y));
    ctx.stroke();
    ctx.fillStyle = getStationType().color;
    for (const point of [start, end]) {
        ctx.beginPath();
        ctx.arc(x(point.x), y(point.y), preview ? 3 : 4, 0, 2 * Math.PI);
        ctx.fill();
    }
    ctx.restore();
}
