// The air duct: back wall (parallax), ceiling and floor strips in perspective,
// cut metal lips, dark building bands. In game the wall is a cached tile.

import { INK, DUCT, BRAND, GOLD, CORAL, PAPER, NOTE_GOLD, NOTE_MINT, NOTE_CORAL, DUST, FUR } from "./palette.js";
import { W, H, CEIL, FLOOR, VP, DEPTH, back, BACK_CEIL, BACK_FLOOR } from "./world.js";
import { inked, roundRect, ellipse, toon, smoothClosed } from "./draw-kit.js";

const PANEL_W = 300;

/** @param {CanvasRenderingContext2D} ctx */
function backWall(ctx, scroll) {
  const g = ctx.createLinearGradient(0, BACK_CEIL, 0, BACK_FLOOR);
  g.addColorStop(0, DUCT.wallTop);
  g.addColorStop(0.18, DUCT.wall);
  g.addColorStop(0.8, DUCT.wall);
  g.addColorStop(1, DUCT.wallLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, BACK_CEIL, W, BACK_FLOOR - BACK_CEIL);

  const off = -((scroll * DEPTH) % PANEL_W);
  for (let x = off; x < W + PANEL_W; x += PANEL_W) {
    ctx.fillStyle = DUCT.seam;
    ctx.fillRect(x - 3, BACK_CEIL, 6, BACK_FLOOR - BACK_CEIL);
    ctx.fillStyle = DUCT.seamLight;
    ctx.fillRect(x + 3, BACK_CEIL, 4, BACK_FLOOR - BACK_CEIL);
    for (let y = BACK_CEIL + 60; y < BACK_FLOOR; y += 110) {
      ctx.fillStyle = DUCT.rivet;
      ctx.fill(ellipse(x + 20, y, 6, 6));
      ctx.fillStyle = DUCT.seamLight;
      ctx.fill(ellipse(x + 18, y - 2, 2.5, 2.5));
    }
  }
  const rows = [BACK_CEIL, BACK_CEIL + 340, BACK_FLOOR - 330, BACK_FLOOR];
  for (let x = off; x < W + PANEL_W; x += PANEL_W) {
    for (let r = 0; r < rows.length - 1; r++) {
      const inset = 34;
      const bx = x + inset;
      const by = rows[r] + inset;
      const bw = PANEL_W - inset * 2;
      const bh = rows[r + 1] - rows[r] - inset * 2;
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fill(roundRect(bx, by, bw, bh, 18));
      ctx.strokeStyle = "rgba(196,160,98,0.32)";
      ctx.lineWidth = 4;
      ctx.stroke(roundRect(bx + 2, by + 2, bw, bh, 18));
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 3;
      ctx.stroke(roundRect(bx - 1, by - 1, bw, bh, 18));
    }
  }
  for (const y of rows.slice(1, 3)) {
    ctx.fillStyle = DUCT.seam;
    ctx.fillRect(0, y - 3, W, 6);
    ctx.fillStyle = DUCT.seamLight;
    ctx.fillRect(0, y + 3, W, 4);
  }
  const ao = ctx.createLinearGradient(0, BACK_CEIL, 0, BACK_CEIL + 160);
  ao.addColorStop(0, "rgba(120,86,40,0.22)");
  ao.addColorStop(1, "rgba(120,86,40,0)");
  ctx.fillStyle = ao;
  ctx.fillRect(0, BACK_CEIL, W, 160);
  const aoLow = ctx.createLinearGradient(0, BACK_FLOOR, 0, BACK_FLOOR - 120);
  aoLow.addColorStop(0, "rgba(120,86,40,0.16)");
  aoLow.addColorStop(1, "rgba(120,86,40,0)");
  ctx.fillStyle = aoLow;
  ctx.fillRect(0, BACK_FLOOR - 120, W, 120);
}

/** Taped forecast poster: the only chart in the building, and it goes up. */
function forecastPoster(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.04);
  ctx.fillStyle = "rgba(120,86,40,0.14)";
  ctx.fill(roundRect(8, 10, 200, 170, 6));
  inked(ctx, roundRect(0, 0, 200, 170, 6), PAPER.base, 6);
  ctx.strokeStyle = "rgba(10,28,21,0.15)";
  ctx.lineWidth = 2;
  for (let gy = 48; gy < 140; gy += 22) {
    ctx.beginPath();
    ctx.moveTo(22, gy);
    ctx.lineTo(180, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const pts = [[26, 132], [62, 112], [92, 122], [128, 82], [160, 50]];
  const line = new Path2D();
  pts.forEach(([px, py], i) => (i === 0 ? line.moveTo(px, py) : line.lineTo(px, py)));
  ctx.stroke(line);
  ctx.strokeStyle = BRAND.baton;
  ctx.lineWidth = 6;
  ctx.stroke(line);
  const head = new Path2D();
  head.moveTo(176, 32);
  head.lineTo(146, 42);
  head.lineTo(168, 64);
  head.closePath();
  inked(ctx, head, BRAND.baton, 4);
  ctx.fillStyle = INK;
  ctx.font = "800 20px Manrope, sans-serif";
  ctx.textAlign = "left";
  ctx.letterSpacing = "2px";
  ctx.fillText("Q4 FORECAST", 20, 30);
  for (const [tx, ty, a] of [[-6, -4, -0.6], [206, -4, 0.6]]) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(a);
    ctx.fillStyle = "rgba(255,244,205,0.9)";
    ctx.fillRect(-20, -8, 40, 16);
    ctx.restore();
  }
  ctx.restore();
}

/** Office plant lost in the duct. */
function plant(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(120,86,40,0.18)";
  ctx.fill(ellipse(6, 4, 54, 11));
  const leaves = [[-30, -78, -0.7], [28, -84, 0.6], [-6, -104, 0.05], [-34, -48, -1.1], [34, -52, 1.0]];
  for (const [lx, ly, a] of leaves) {
    ctx.save();
    ctx.translate(lx * 0.4, -28);
    ctx.rotate(a);
    const leaf = new Path2D();
    leaf.moveTo(0, 0);
    leaf.bezierCurveTo(-22, -20, -16, -58, 0, -70);
    leaf.bezierCurveTo(16, -58, 22, -20, 0, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.stroke(leaf);
    toon(ctx, leaf, { ramp: { base: "#4cc985", shade: "#2fa868", light: "#9ff0c2" }, shade: [6, 0], light: [-4, 0] });
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(0, -52);
    ctx.stroke();
    ctx.restore();
  }
  const pot = new Path2D();
  pot.moveTo(-34, -34);
  pot.lineTo(34, -34);
  pot.lineTo(26, 6);
  pot.quadraticCurveTo(0, 12, -26, 6);
  pot.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.stroke(pot);
  toon(ctx, pot, { ramp: CORAL, shade: [10, 0], deep: [4, 0], light: [-5, 0] });
  inked(ctx, roundRect(-40, -44, 80, 16, 6), CORAL.light, 6);
  ctx.restore();
}

/** Soft shafts of light falling from the upper left across the back wall. */
function lightShafts(ctx) {
  for (const [x, w] of [[120, 150], [520, 90]]) {
    const p = new Path2D();
    p.moveTo(x, BACK_CEIL);
    p.lineTo(x + w, BACK_CEIL);
    p.lineTo(x + w + 900, BACK_FLOOR);
    p.lineTo(x + 900, BACK_FLOOR);
    p.closePath();
    const g = ctx.createLinearGradient(0, BACK_CEIL, 0, BACK_FLOOR);
    g.addColorStop(0, "rgba(255,255,255,0.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fill(p);
  }
}

/** Paper plane drifting through the duct. */
function paperPlane(ctx, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const top = new Path2D();
  top.moveTo(46, 0);
  top.lineTo(-40, -22);
  top.lineTo(-22, 2);
  top.closePath();
  const fold = new Path2D();
  fold.moveTo(46, 0);
  fold.lineTo(-22, 2);
  fold.lineTo(-30, 18);
  fold.closePath();
  inked(ctx, fold, PAPER.shade, 5);
  inked(ctx, top, PAPER.base, 5);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = "rgba(150,112,58,0.35)";
  ctx.lineWidth = 4;
  ctx.setLineDash([2, 14]);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - 60, y + 14);
  ctx.bezierCurveTo(x - 140, y + 40, x - 200, y - 30, x - 290, y + 6);
  ctx.stroke();
  ctx.restore();
}

/** Louvered vent with office light behind it, and its beam toward the viewer. */
function vent(ctx, x, y, w, h) {
  const glow = ctx.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w);
  glow.addColorStop(0, "rgba(255,236,170,0.55)");
  glow.addColorStop(1, "rgba(255,236,170,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - w / 2, y - h / 2, w * 2, h * 2);

  const frame = roundRect(x, y, w, h, 14);
  inked(ctx, frame, "#e6f6ec", 6);
  ctx.save();
  ctx.clip(roundRect(x + 14, y + 14, w - 28, h - 28, 6));
  ctx.fillStyle = DUCT.glow;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#ffd978";
  ctx.fillRect(x, y + h * 0.55, w, h);
  for (let sy = y + 18; sy < y + h - 14; sy += 18) {
    ctx.fillStyle = "#7fb79e";
    ctx.fillRect(x, sy, w, 9);
    ctx.fillStyle = "#c2e6d3";
    ctx.fillRect(x, sy, w, 3);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke(roundRect(x + 14, y + 14, w - 28, h - 28, 6));
}

/** Someone in the office next door peeks through the vent slats. */
function peekingEyes(ctx, x, y) {
  ctx.save();
  ctx.fillStyle = "#3a2a22";
  ctx.fillRect(x - 46, y - 16, 92, 30);
  for (const dx of [-20, 20]) {
    inked(ctx, ellipse(x + dx, y, 13, 10), "#ffffff", 3);
    ctx.fillStyle = INK;
    ctx.fill(ellipse(x + dx - 6, y + 1, 5, 6));
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - 32, y - 16);
  ctx.lineTo(x - 10, y - 12);
  ctx.moveTo(x + 32, y - 16);
  ctx.lineTo(x + 10, y - 12);
  ctx.stroke();
  ctx.restore();
}

/** Soft frustum of light from a back-wall vent to the front plane. */
function beam(ctx, x, y, w, h) {
  const k = 1 / DEPTH;
  const f = (px, py) => [VP[0] + (px - VP[0]) * k * 1.06, VP[1] + (py - VP[1]) * k * 1.06 + 140];
  const a = f(x, y + h);
  const b = f(x + w, y + h);
  const p = new Path2D();
  p.moveTo(x, y + h * 0.4);
  p.lineTo(x + w, y + h * 0.4);
  p.lineTo(b[0] + 60, b[1]);
  p.lineTo(a[0] - 60, a[1]);
  p.closePath();
  const g = ctx.createLinearGradient(0, y, 0, a[1]);
  g.addColorStop(0, "rgba(255,240,190,0.42)");
  g.addColorStop(1, "rgba(255,240,190,0)");
  ctx.fillStyle = g;
  ctx.fill(p);
}

/** "EXECUTIVE SHORTCUT" sign, like an exit sign. */
function shortcutSign(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.03);
  inked(ctx, roundRect(-6, 8, 292, 92, 16), "rgba(10,28,21,0.18)", 0);
  inked(ctx, roundRect(0, 0, 286, 92, 16), BRAND.green, 6);
  ctx.strokeStyle = BRAND.mint;
  ctx.lineWidth = 3;
  ctx.stroke(roundRect(9, 9, 268, 74, 10));
  ctx.fillStyle = BRAND.cream;
  ctx.font = "800 25px Manrope, sans-serif";
  ctx.textAlign = "left";
  ctx.letterSpacing = "2px";
  ctx.fillText("EXECUTIVE", 26, 41);
  ctx.fillText("SHORTCUT", 26, 71);
  const arrow = new Path2D();
  arrow.moveTo(200, 34);
  arrow.lineTo(232, 34);
  arrow.lineTo(232, 22);
  arrow.lineTo(260, 46);
  arrow.lineTo(232, 70);
  arrow.lineTo(232, 58);
  arrow.lineTo(200, 58);
  arrow.closePath();
  inked(ctx, arrow, BRAND.mint, 4);
  ctx.restore();
}

/** Framed "employee of the month": the duct's dust bunny. */
function employeeFrame(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.05);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(30, -30);
  ctx.lineTo(80, 0);
  ctx.lineTo(130, -30);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fill(ellipse(80, -32, 6, 6));
  inked(ctx, roundRect(30, 0, 100, 128, 8), GOLD.base, 6);
  inked(ctx, roundRect(42, 12, 76, 84, 4), "#fdf3d6", 4);
  dustBunny(ctx, 80, 66, 0.62, 0);
  ctx.fillStyle = INK;
  ctx.font = "800 11px Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("EMPLOYEE", 80, 110);
  ctx.fillText("OF THE MONTH", 80, 122);
  ctx.restore();
}

/** Grey fluff ball with eyes. */
export function dustBunny(ctx, x, y, s, look) {
  const pts = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = (i % 2 === 0 ? 34 : 27) * s;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86]);
  }
  const body = smoothClosed(pts);
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7 * s;
  ctx.lineJoin = "round";
  ctx.stroke(body);
  toon(ctx, body, { ramp: DUST, shade: [5 * s, 7 * s], light: [4 * s, 4 * s] });
  for (const dx of [-10, 10]) {
    ctx.fillStyle = "#ffffff";
    ctx.fill(ellipse(x + dx * s + look * 3 * s, y - 4 * s, 8 * s, 10 * s));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3 * s;
    ctx.stroke(ellipse(x + dx * s + look * 3 * s, y - 4 * s, 8 * s, 10 * s));
    ctx.fillStyle = INK;
    ctx.fill(ellipse(x + dx * s + look * 6 * s, y - 3 * s, 4 * s, 5.5 * s));
  }
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx */
function stickyNote(ctx, x, y, a, ramp, scribble) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const p = roundRect(-34, -34, 68, 68, 4);
  ctx.fillStyle = "rgba(10,28,21,0.12)";
  ctx.fill(roundRect(-31, -29, 68, 68, 4));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(p);
  toon(ctx, p, { ramp, shade: [0, 10], light: [0, 3] });
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  scribble(ctx);
  ctx.restore();
}

const chartUp = (ctx) => {
  ctx.beginPath();
  ctx.moveTo(-20, 16);
  ctx.lineTo(-6, 2);
  ctx.lineTo(4, 10);
  ctx.lineTo(20, -14);
  ctx.moveTo(10, -14);
  ctx.lineTo(20, -14);
  ctx.lineTo(20, -4);
  ctx.stroke();
};
const gmNote = (ctx) => {
  ctx.fillStyle = INK;
  ctx.font = "800 26px Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("GM", 0, 10);
};
const heartNote = (ctx) => {
  ctx.beginPath();
  ctx.moveTo(-22, -12);
  ctx.lineTo(20, -12);
  ctx.moveTo(-22, 0);
  ctx.lineTo(12, 0);
  ctx.moveTo(-22, 12);
  ctx.lineTo(16, 12);
  ctx.stroke();
};

/** Cable bundle along the back edge of the ceiling, with a lost badge. */
function cables(ctx, scroll, t) {
  const y0 = BACK_CEIL + 6;
  const off = -((scroll * DEPTH) % 360);
  const colors = [CORAL.base, GOLD.base, BRAND.baton, "#f6efe0"];
  colors.forEach((c, i) => {
    ctx.beginPath();
    for (let x = off - 360; x < W + 360; x += 360) {
      const y = y0 + i * 13;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 180, y + 34 + i * 4, x + 360, y);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = c;
    ctx.lineWidth = 8;
    ctx.stroke();
  });
  for (let x = off - 360; x < W + 360; x += 360) {
    inked(ctx, roundRect(x - 9, y0 - 10, 18, 58, 5), "#f6efe0", 4);
  }
  const bx = off + 540 + 180;
  const by = y0 + 70;
  ctx.strokeStyle = BRAND.green;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(bx - 14, y0 + 40);
  ctx.lineTo(bx + Math.sin(t * 3) * 6, by);
  ctx.lineTo(bx + 14, y0 + 42);
  ctx.stroke();
  ctx.save();
  ctx.translate(bx + Math.sin(t * 3) * 6, by);
  ctx.rotate(Math.sin(t * 3) * 0.15);
  inked(ctx, roundRect(-26, 0, 52, 66, 7), "#ffffff", 5);
  ctx.fillStyle = BRAND.green;
  ctx.fillRect(-23, 3, 46, 14);
  ctx.fillStyle = FUR.base;
  ctx.fill(ellipse(0, 36, 12, 12));
  ctx.fillStyle = INK;
  ctx.fillRect(-14, 54, 28, 4);
  ctx.restore();
}

/** Ceiling and floor strips with seams converging to the vanishing point. */
function strips(ctx, scroll) {
  const ceil = new Path2D();
  ceil.rect(0, CEIL, W, BACK_CEIL - CEIL);
  const cg = ctx.createLinearGradient(0, CEIL, 0, BACK_CEIL);
  cg.addColorStop(0, DUCT.ceilingDeep);
  cg.addColorStop(1, DUCT.ceiling);
  ctx.fillStyle = cg;
  ctx.fill(ceil);
  const floor = new Path2D();
  floor.rect(0, BACK_FLOOR, W, FLOOR - BACK_FLOOR);
  const fg = ctx.createLinearGradient(0, BACK_FLOOR, 0, FLOOR);
  fg.addColorStop(0, DUCT.floor);
  fg.addColorStop(1, DUCT.floorFront);
  ctx.fillStyle = fg;
  ctx.fill(floor);

  const off = -(scroll % 200);
  ctx.lineWidth = 4;
  for (let x = off - 400; x < W + 400; x += 200) {
    const [bxTop, byTop] = back(x, CEIL);
    const [bxBot, byBot] = back(x, FLOOR);
    ctx.strokeStyle = "rgba(10,28,21,0.16)";
    ctx.beginPath();
    ctx.moveTo(x, CEIL);
    ctx.lineTo(bxTop, byTop);
    ctx.moveTo(x, FLOOR);
    ctx.lineTo(bxBot, byBot);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(10,28,21,0.25)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, BACK_CEIL);
  ctx.lineTo(W, BACK_CEIL);
  ctx.moveTo(0, BACK_FLOOR);
  ctx.lineTo(W, BACK_FLOOR);
  ctx.stroke();
}

/** Things lying on the duct floor. */
function floorProps(ctx, scroll) {
  const y = (BACK_FLOOR + FLOOR) / 2 - 14;
  const sx = (x) => x - scroll;
  plant(ctx, sx(215), y + 10);
  mug(ctx, sx(470), y + 6);
  coin(ctx, sx(580), y + 22, 0.3);
  coin(ctx, sx(612), y + 30, -0.2);
  paperBall(ctx, sx(860), y + 12);
  dustBunny(ctx, sx(985), y - 4, 0.95, -1);
}

function mug(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(10,28,21,0.15)";
  ctx.fill(ellipse(4, 30, 46, 10));
  const handle = new Path2D();
  handle.arc(34, 0, 16, -1.3, 1.3);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 16;
  ctx.stroke(handle);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 7;
  ctx.stroke(handle);
  const body = new Path2D();
  body.moveTo(-32, -30);
  body.lineTo(32, -30);
  body.lineTo(28, 26);
  body.quadraticCurveTo(0, 34, -28, 26);
  body.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.stroke(body);
  toon(ctx, body, { ramp: PAPER, shade: [10, 0], deep: [4, 0], light: [-4, 0] });
  ctx.lineWidth = 4;
  ctx.stroke(body);
  inked(ctx, ellipse(0, -30, 32, 8), "#6b3d22", 4);
  ctx.fillStyle = BRAND.green;
  ctx.font = "800 15px Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("CEO", -2, 4);
  ctx.fillText("MODE", -2, 19);
  ctx.restore();
}

export function coin(ctx, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const c = ellipse(0, 0, 20, 12);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(c);
  toon(ctx, c, { ramp: GOLD, shade: [0, 5], light: [0, 3] });
  ctx.fillStyle = GOLD.shade;
  ctx.fill(ellipse(0, 1, 10, 5.5));
  ctx.fillStyle = "#ffffff";
  ctx.fill(ellipse(-8, -4, 4, 2, -0.3));
  ctx.restore();
}

function paperBall(ctx, x, y) {
  const p = smoothClosed([[x - 26, y], [x - 18, y - 20], [x + 2, y - 26], [x + 22, y - 16], [x + 26, y + 4], [x + 12, y + 20], [x - 10, y + 20]]);
  ctx.fillStyle = "rgba(10,28,21,0.15)";
  ctx.fill(ellipse(x + 4, y + 22, 30, 7));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(p);
  toon(ctx, p, { ramp: PAPER, shade: [6, 7], light: [3, 3] });
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 8);
  ctx.lineTo(x + 2, y + 2);
  ctx.lineTo(x + 14, y - 10);
  ctx.moveTo(x - 4, y + 12);
  ctx.lineTo(x + 8, y + 6);
  ctx.stroke();
}

/** Building bands above and below the duct, and the cut metal lips. */
function bands(ctx) {
  ctx.fillStyle = DUCT.band;
  ctx.fillRect(0, 0, W, CEIL);
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.save();
  ctx.strokeStyle = DUCT.bandPattern;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  for (const [y0, y1] of [[0, CEIL], [FLOOR, H]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, W, y1 - y0);
    ctx.clip();
    for (let x = -200; x < W + 200; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x + (y1 - y0), y0);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  for (const y of [CEIL, FLOOR]) {
    const lip = new Path2D();
    lip.rect(-10, y - 9, W + 20, 18);
    inked(ctx, lip, DUCT.lip, 6);
    for (let x = 30; x < W; x += 90) {
      ctx.fillStyle = DUCT.rivet;
      ctx.fill(ellipse(x, y, 4.5, 4.5));
    }
  }
}

/**
 * Everything behind the partitions and the player.
 * @param {CanvasRenderingContext2D} ctx @param {{ scroll: number, t: number }} s
 */
export function drawDuct(ctx, s) {
  backWall(ctx, s.scroll);
  const wall = (x) => x - s.scroll * DEPTH;
  vent(ctx, wall(820), 1440, 220, 140);
  vent(ctx, wall(840), 420, 200, 124);
  ctx.save();
  ctx.beginPath();
  ctx.rect(wall(840) + 14, 434, 172, 96);
  ctx.clip();
  peekingEyes(ctx, wall(940), 474);
  for (let sy = 434 + 4; sy < 530; sy += 18) {
    if (sy > 454 && sy < 492) continue;
    ctx.fillStyle = "#7fb79e";
    ctx.fillRect(wall(840), sy, 200, 9);
    ctx.fillStyle = "#c2e6d3";
    ctx.fillRect(wall(840), sy, 200, 3);
  }
  ctx.restore();
  shortcutSign(ctx, wall(778), 712);
  employeeFrame(ctx, wall(850), 1090);
  lightShafts(ctx);
  forecastPoster(ctx, wall(300), 1420);
  stickyNote(ctx, wall(140), 1530, -0.12, NOTE_GOLD, chartUp);
  stickyNote(ctx, wall(205), 1555, 0.1, NOTE_MINT, gmNote);
  stickyNote(ctx, wall(760), 1560, 0.06, NOTE_CORAL, heartNote);
  strips(ctx, s.scroll);
  cables(ctx, s.scroll, s.t);
  floorProps(ctx, s.scroll);
  beam(ctx, wall(820), 1440, 220, 140);
  beam(ctx, wall(840), 420, 200, 124);
  paperPlane(ctx, wall(1010), 940, -0.1);
}

/** Bands and lips go over everything that crosses the duct edges. */
export function drawDuctFrame(ctx) {
  bands(ctx);
}

