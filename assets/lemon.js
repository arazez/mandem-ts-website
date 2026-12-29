// Drawn lemons (and what goes with them) for the 404 page's game and Lémön
// mode, so they look the same on every device.

// Draws around (x, y); `size` is about how wide it comes out.
function at(ctx, x, y, size, angle, paint) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size / 40, size / 40);
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  paint();
  ctx.restore();
}

export function drawLemon(ctx, x, y, size, angle = 0) {
  at(ctx, x, y, size, angle - 0.5, () => {
    ctx.beginPath();
    ctx.moveTo(-19, 0);
    ctx.quadraticCurveTo(-15, -2, -13, -6);
    ctx.bezierCurveTo(-8, -15, 8, -15, 13, -6);
    ctx.quadraticCurveTo(15, -2, 19, 0);
    ctx.quadraticCurveTo(15, 2, 13, 6);
    ctx.bezierCurveTo(8, 15, -8, 15, -13, 6);
    ctx.quadraticCurveTo(-15, 2, -19, 0);
    ctx.closePath();
    ctx.fillStyle = "#ffd21f";
    ctx.fill();
    ctx.strokeStyle = "#8a6a00";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.quadraticCurveTo(-3, -9.5, 3, -9);
    ctx.strokeStyle = "#fff3b0";
    ctx.stroke();
  });
}

export function drawBomb(ctx, x, y, size) {
  at(ctx, x, y, size, 0, () => {
    ctx.beginPath();
    ctx.moveTo(8, -7);
    ctx.quadraticCurveTo(11, -17, 17, -15);
    ctx.strokeStyle = "#c9b98a";
    ctx.stroke();
    ctx.fillStyle = "#e8493c";
    ctx.fillRect(15, -18, 5, 5);
    ctx.beginPath();
    ctx.arc(0, 3, 13, 0, Math.PI * 2);
    ctx.fillStyle = "#14150f";
    ctx.fill();
    ctx.strokeStyle = "#7d8470";
    ctx.stroke();
  });
}

export function drawBasket(ctx, x, y, size) {
  at(ctx, x, y, size, 0, () => {
    ctx.beginPath();
    ctx.moveTo(-20, -8);
    ctx.lineTo(20, -8);
    ctx.lineTo(14, 14);
    ctx.lineTo(-14, 14);
    ctx.closePath();
    ctx.fillStyle = "#a87842";
    ctx.fill();
    ctx.strokeStyle = "#4d3312";
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    [[-18, -1], [-16, 6]].forEach(([left, row]) => { ctx.moveTo(left, row); ctx.lineTo(-left, row); });
    [-10, 0, 10].forEach((top) => { ctx.moveTo(top, -8); ctx.lineTo(top * 0.7, 14); });
    ctx.stroke();
  });
}
