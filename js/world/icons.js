// chain/js/world/icons.js: the Meridian disc mark drawn on a 2D canvas (the badge's printed logo).
// fix r2: the keycap icon atlas is gone with the keycaps (the user: "remove the keys").
const ARROW = ['M3 16.5l5.5-5.5 4 4L21 6.5', 'M15.5 6.5H21V12'];

export function drawDisc(ctx, cx, cy, r, knock = true) {
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  if (knock) {
    const s = r / 14; ctx.translate(cx - 14 * s, cy - 14 * s); ctx.scale(s, s); ctx.translate(2, 2);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000';
    for (const d of ARROW) ctx.stroke(new Path2D(d));
  }
  ctx.restore();
}

