(() => {
  // src/canvas.ts
  function createLayer(width, height, scale) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width * scale));
    canvas.height = Math.max(1, Math.ceil(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx)
      throw new Error("Canvas 2D is unavailable");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return { canvas, ctx, width, height };
  }
  function channels(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  }
  function alpha(hex, a) {
    const [r, g, b] = channels(hex);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  function glowSprite(radius, scale, stops) {
    const layer = createLayer(radius * 2, radius * 2, scale);
    const g = layer.ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    for (const s of stops)
      g.addColorStop(s.at, s.color);
    layer.ctx.fillStyle = g;
    layer.ctx.fillRect(0, 0, radius * 2, radius * 2);
    return layer;
  }
  function blitCentered(ctx, layer, x, y, size = 1) {
    const w = layer.width * size;
    const h = layer.height * size;
    ctx.drawImage(layer.canvas, x - w / 2, y - h / 2, w, h);
  }
  function ellipsePath(ctx, x, y, rx, ry, rotation = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rotation, 0, Math.PI * 2);
  }
  function smoothPath(ctx, points) {
    ctx.beginPath();
    const first = points[0];
    if (!first)
      return;
    ctx.moveTo(first.x, first.y);
    for (let i = 0;i < points.length - 1; i += 1) {
      const p0 = points[i - 1] ?? points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] ?? p2;
      if (!p0 || !p1 || !p2 || !p3)
        continue;
      ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
  }
  function rotate(p, angle, origin = { x: 0, y: 0 }) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
  }

  // src/palette.ts
  var BRAND = {
    forest: "#0a1c15",
    mint: "#8af0b4",
    baton: "#5aea98",
    cream: "#edf4eb",
    green: "#1a7343",
    gold: "#e8bc60",
    white: "#ffffff"
  };
  var SHADE = {
    void: "#030907",
    ink: "#06110f",
    deep: "#0a1d1c",
    teal: "#0f2c2d",
    tealMid: "#174044",
    tealLight: "#2a5f5e",
    sage: "#5b8a78"
  };
  var LIGHT = {
    core: "#fff3d6",
    warm: "#ffd58a",
    amber: "#f0a44c",
    ember: "#c96a2c",
    rim: "#ffcf86",
    coolRim: "#7fe0c0"
  };
  var CEO_COLORS = {
    fur: "#dc8a3f",
    furShade: "#9e5424",
    furDeep: "#6e3518",
    furLight: "#f3b56c",
    cream: "#f6ead4",
    creamShade: "#cdb592",
    innerEar: "#f1cfae",
    eye: "#1b0f0b",
    nose: "#140d0b",
    suit: "#1d2933",
    suitShade: "#111921",
    suitLight: "#3a4b58",
    shirt: "#e6eeea",
    tie: "#1a7343",
    tieLight: "#3fbf7a",
    shoe: "#0b0e10",
    cuff: "#e9efe8"
  };
  var TONFA_COLORS = {
    shaft: "#f4f8f6",
    shaftShade: "#b9d3c8",
    shaftHighlight: "#ffffff",
    grip: "#5aea98",
    gripShade: "#23a865",
    gripLight: "#b4ffd2"
  };

  // src/tonfa.ts
  var TONFA = {
    long: 31,
    short: 10,
    shaftWidth: 5.2,
    gripLength: 13,
    gripWidth: 4,
    knob: 2.9
  };
  function frameOf(hub, tilt) {
    return { hub, ux: { x: Math.cos(tilt), y: Math.sin(tilt) }, uy: { x: -Math.sin(tilt), y: Math.cos(tilt) } };
  }
  function at(f, u, v) {
    return { x: f.hub.x + u * f.ux.x + v * f.uy.x, y: f.hub.y + u * f.ux.y + v * f.uy.y };
  }
  function shaftEnds(f, angle, flat) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [at(f, -c * TONFA.short, -s * TONFA.short * flat), at(f, c * TONFA.long, s * TONFA.long * flat)];
  }
  function line(ctx, a, b, width, color) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  function shiftTowardsTop(a, b, amount) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sign = ny > 0 ? -1 : 1;
    return { x: nx * amount * sign, y: ny * amount * sign };
  }
  function drawShaft(ctx, a, b, width) {
    const off = shiftTowardsTop(a, b, width * 0.14);
    const hi = shiftTowardsTop(a, b, width * 0.24);
    line(ctx, a, b, width, TONFA_COLORS.shaftShade);
    line(ctx, { x: a.x + off.x, y: a.y + off.y }, { x: b.x + off.x, y: b.y + off.y }, width * 0.74, TONFA_COLORS.shaft);
    line(ctx, { x: a.x + hi.x, y: a.y + hi.y }, { x: b.x + hi.x, y: b.y + hi.y }, width * 0.26, TONFA_COLORS.shaftHighlight);
  }
  function drawGripBar(ctx, top, bottom) {
    line(ctx, top, bottom, TONFA.gripWidth, TONFA_COLORS.gripShade);
    const dx = bottom.x - top.x;
    const dy = bottom.y - top.y;
    const len = Math.hypot(dx, dy) || 1;
    const side = { x: dy / len * -0.7, y: -dx / len * -0.7 };
    line(ctx, { x: top.x - side.x * 0.3, y: top.y - side.y * 0.3 }, { x: bottom.x - side.x * 0.3, y: bottom.y - side.y * 0.3 }, TONFA.gripWidth * 0.62, TONFA_COLORS.grip);
    line(ctx, { x: top.x + side.x, y: top.y + side.y }, { x: bottom.x + side.x, y: bottom.y + side.y }, TONFA.gripWidth * 0.22, TONFA_COLORS.gripLight);
    ellipsePath(ctx, bottom.x, bottom.y, TONFA.knob, TONFA.knob * 0.8, Math.atan2(dy, dx));
    ctx.fillStyle = TONFA_COLORS.gripShade;
    ctx.fill();
    ellipsePath(ctx, bottom.x + side.x * 0.6, bottom.y + side.y * 0.6 - 0.3, TONFA.knob * 0.55, TONFA.knob * 0.4, Math.atan2(dy, dx));
    ctx.fillStyle = TONFA_COLORS.grip;
    ctx.fill();
  }
  function drawRotorGrip(ctx, hub, spec) {
    const f = frameOf(hub, spec.tilt);
    drawGripBar(ctx, at(f, 0, 0), at(f, 0, TONFA.gripLength));
  }
  function drawDisc(ctx, f, spec) {
    const strength = Math.min(1, spec.spin);
    const rx = TONFA.long;
    const ry = TONFA.long * spec.flat;
    ctx.save();
    ctx.translate(f.hub.x, f.hub.y);
    ctx.rotate(spec.tilt);
    ctx.scale(1, spec.flat);
    const g = ctx.createRadialGradient(0, 0, TONFA.short * 0.8, 0, 0, rx);
    g.addColorStop(0, alpha(BRAND.white, 0));
    g.addColorStop(0.7, alpha(BRAND.mint, 0.07 * strength));
    g.addColorStop(0.94, alpha(BRAND.white, 0.2 * strength));
    g.addColorStop(1, alpha(BRAND.white, 0));
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(f.hub.x, f.hub.y);
    ctx.rotate(spec.tilt);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - 1, ry - 0.2, 0, 0.15, Math.PI - 0.15);
    ctx.lineWidth = 1;
    ctx.strokeStyle = alpha(BRAND.white, 0.32 * strength);
    ctx.stroke();
    const steps = 7;
    const sweep = 0.9 + 0.5 * Math.min(1.8, spec.spin);
    for (let i = 0;i < steps; i += 1) {
      const a0 = spec.angle - sweep * (1 - i / steps);
      const a1 = spec.angle - sweep * (1 - (i + 1) / steps);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx - 0.6, ry - 0.1, 0, a0, a1);
      ctx.lineWidth = 0.6 + 2.4 * (i + 1) / steps;
      ctx.strokeStyle = alpha(BRAND.white, (0.06 + 0.6 * ((i + 1) / steps) ** 2) * strength);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawGhosts(ctx, f, spec) {
    const [a, b] = shaftEnds(f, spec.angle - 0.28, spec.flat);
    line(ctx, a, b, TONFA.shaftWidth * 0.85, alpha(BRAND.white, 0.16 * Math.min(1, spec.spin)));
  }
  function drawRotorTop(ctx, hub, spec) {
    const f = frameOf(hub, spec.tilt);
    if (spec.spin > 0) {
      drawDisc(ctx, f, spec);
      drawGhosts(ctx, f, spec);
    }
    const [a, b] = shaftEnds(f, spec.angle, spec.flat);
    drawShaft(ctx, a, b, TONFA.shaftWidth);
    ellipsePath(ctx, hub.x, hub.y + 0.3, TONFA.gripWidth * 0.62, TONFA.gripWidth * 0.42, spec.tilt);
    ctx.fillStyle = TONFA_COLORS.grip;
    ctx.fill();
  }
  function drawTonfaStatic(ctx, origin, angle, scale = 1) {
    ctx.save();
    ctx.translate(origin.x, origin.y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    drawGripBar(ctx, { x: 0, y: 0 }, { x: 0, y: TONFA.gripLength });
    drawShaft(ctx, { x: -TONFA.short, y: 0 }, { x: TONFA.long, y: 0 }, TONFA.shaftWidth);
    ellipsePath(ctx, 0, 0.3, TONFA.gripWidth * 0.62, TONFA.gripWidth * 0.42);
    ctx.fillStyle = TONFA_COLORS.grip;
    ctx.fill();
    ctx.restore();
  }

  // src/ceo.ts
  var P = (x, y) => ({ x, y });
  var POSES = {
    fly: {
      lean: 0.16,
      stretch: 1,
      head: P(3, -17),
      headTilt: -0.05,
      eyes: "deadpan",
      mouth: "smirk",
      earsBack: -0.14,
      farLeg: { hip: P(1.4, 8.4), ankle: P(-2.6, 17.4), toe: 0.55 },
      nearLeg: { hip: P(-3.6, 8.6), ankle: P(-8.8, 16.4), toe: 0.75 },
      tie: [P(4.5, -2.6), P(4.7, 1.4), P(4.1, 5.4), P(2, 9.4), P(-1.8, 12.6)],
      nearArm: [P(-6.6, -4.6), P(-12, 1.6), P(-6.2, 6.2)],
      handInPocket: true,
      hub: P(1.5, -44),
      holdsRotor: true,
      tail: 0
    },
    boost: {
      lean: 0.04,
      stretch: 1.1,
      head: P(3, -17.5),
      headTilt: -0.1,
      eyes: "focused",
      mouth: "set",
      earsBack: -0.5,
      farLeg: { hip: P(1.4, 8), ankle: P(-0.6, 13.6), toe: 0.2 },
      nearLeg: { hip: P(-3.6, 8.2), ankle: P(-7.4, 12.6), toe: 0.35 },
      tie: [P(4.5, -2.6), P(4.2, 2.2), P(2.2, 6.8), P(-0.8, 10.8), P(-3.4, 14.6)],
      nearArm: [P(-6.8, -4.4), P(-11.4, 0.8), P(-15.2, 5.2)],
      handInPocket: false,
      hub: P(1.5, -47),
      holdsRotor: true,
      tail: -0.2
    },
    crash: {
      lean: -0.4,
      stretch: 0.88,
      head: P(2.4, -16.4),
      headTilt: 0.12,
      eyes: "squeeze",
      mouth: "open",
      earsBack: 0.4,
      farLeg: { hip: P(1.4, 8.2), ankle: P(6.8, 14.6), toe: -0.3 },
      nearLeg: { hip: P(-3.6, 8.4), ankle: P(0.6, 17.2), toe: -0.1 },
      tie: [P(4.5, -2.6), P(7.4, -4.2), P(10.4, -3.2), P(13.2, -5.2), P(16, -4.4)],
      nearArm: [P(-6.8, -4.4), P(-12, -9.8), P(-10.6, -17.6)],
      handInPocket: false,
      hub: P(1.5, -44),
      holdsRotor: false,
      tail: 0.35
    }
  };
  function fillPath(ctx, path, fill) {
    ctx.fillStyle = fill;
    ctx.fill(path);
  }
  var SKULL = new Path2D("M -1.5 -13.4 C 5.6 -14.2 10.8 -11 12.1 -5.8 C 13.9 -4.6 16.2 -4 18.2 -3 C 20.6 -1.9 21.7 0.4 21.3 2.4 C 20.9 4.6 18.6 5.9 15.8 6.3 " + "C 15.4 8.3 14 9.7 12.2 10.2 Q 12 11.2 10 11.6 Q 8.8 10.6 7.2 11 Q 5.6 12.4 3.4 12 Q 1.6 11.3 0 12 Q -2.4 12.9 -4.4 11.6 " + "Q -6 11.4 -7.6 11.6 Q -10.4 11.2 -12.4 9.6 Q -14.4 9.8 -15.2 8 Q -15.2 6.8 -15.8 5.4 C -16.8 -1.6 -13.6 -11.4 -1.5 -13.4 Z");
  var MASK = new Path2D("M 11.6 -2.6 C 14.5 -1.4 18 -0.8 21 0.6 L 25 3 L 24 9 L 14 16 L -12 16 L -17 10 C -15.5 6.4 -14.4 4.2 -11.6 3.2 " + "C -9 4.4 -6.2 4.6 -3.6 3.6 C -1.4 2.8 0.6 1.4 2.6 1.6 C 5 1.8 6.5 0.8 8.4 -0.4 C 9.6 -1.2 10.6 -2.2 11.6 -2.6 Z");
  var NEAR_EAR = new Path2D("M -13.4 -4.6 C -14.6 -11 -13.6 -16.8 -11.3 -20.4 Q -10.3 -21.3 -9.4 -20.2 C -7 -16.8 -4.6 -14 -2 -11.6 Z");
  var NEAR_EAR_IN = new Path2D("M -11.6 -8.2 C -12.2 -12.6 -11.8 -15.8 -10.7 -18 C -9 -15.4 -7.2 -13.2 -5.2 -11.2 Z");
  var FAR_EAR = new Path2D("M 1.6 -13.2 C 3.2 -16.2 5.2 -18.9 7.3 -21 Q 8.2 -21.7 8.7 -20.6 C 9.7 -17 10.2 -12.8 10.5 -8.8 Z");
  var FAR_EAR_IN = new Path2D("M 3.9 -12.4 C 5.1 -14.8 6.4 -16.8 7.9 -18.4 C 8.5 -15.8 8.9 -13.2 9 -10.8 Z");
  var NOSE = new Path2D("M 18.1 -1 C 18.8 -2.4 21.5 -2.3 22 -0.7 C 22.3 0.7 21.1 2.1 20.1 2.1 C 18.8 2.1 17.8 0.7 18.1 -1 Z");
  var TORSO = new Path2D("M -8.6 -6.8 C -4 -9.4 5 -9.4 9.6 -6.2 C 11.8 -1.5 12 4.6 10.4 9.6 C 5.4 11.8 -4.4 11.8 -9.8 9.8 C -11.4 4.2 -11.2 -2.2 -8.6 -6.8 Z");
  function drawEar(ctx, outer, inner, base, angle) {
    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(angle);
    ctx.translate(-base.x, -base.y);
    const g = ctx.createLinearGradient(-14, 0, 10, 0);
    g.addColorStop(0, CEO_COLORS.furShade);
    g.addColorStop(1, CEO_COLORS.fur);
    fillPath(ctx, outer, g);
    fillPath(ctx, inner, CEO_COLORS.innerEar);
    ctx.restore();
  }
  function drawEyes(ctx, eyes) {
    ctx.fillStyle = CEO_COLORS.eye;
    if (eyes === "squeeze") {
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = CEO_COLORS.eye;
      ctx.beginPath();
      ctx.moveTo(-6.6, -4.6);
      ctx.lineTo(-3, -2.6);
      ctx.lineTo(-6.2, -0.6);
      ctx.moveTo(8.6, -4.8);
      ctx.lineTo(5.6, -3);
      ctx.lineTo(8.4, -1.2);
      ctx.stroke();
      return;
    }
    const focused = eyes === "focused";
    const near = focused ? [P(-7, -4.3), P(-1.2, -2.7)] : [P(-6.9, -3.1), P(-1.2, -3.3)];
    const far = focused ? [P(4.6, -2.6), P(8.6, -4.4)] : [P(4.6, -3.4), P(8.5, -3.6)];
    const depth = focused ? 1.5 : 0;
    ctx.beginPath();
    ctx.moveTo(near[0]?.x ?? 0, near[0]?.y ?? 0);
    ctx.lineTo(near[1]?.x ?? 0, near[1]?.y ?? 0);
    ctx.quadraticCurveTo(-2.4, 0.1 + depth * 0.4, -4.4, -0.2 + depth * 0.3);
    ctx.quadraticCurveTo(-6.6, -0.6, near[0]?.x ?? 0, near[0]?.y ?? 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(far[0]?.x ?? 0, far[0]?.y ?? 0);
    ctx.lineTo(far[1]?.x ?? 0, far[1]?.y ?? 0);
    ctx.quadraticCurveTo(8, -0.9 + depth * 0.3, 6.1, -1.1 + depth * 0.3);
    ctx.quadraticCurveTo(4.7, -1.5, far[0]?.x ?? 0, far[0]?.y ?? 0);
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.lineCap = "round";
    ctx.strokeStyle = CEO_COLORS.furDeep;
    ctx.beginPath();
    ctx.moveTo((near[0]?.x ?? 0) - 0.5, (near[0]?.y ?? 0) - 0.1);
    ctx.lineTo((near[1]?.x ?? 0) + 0.4, near[1]?.y ?? 0);
    ctx.moveTo((far[0]?.x ?? 0) - 0.3, far[0]?.y ?? 0);
    ctx.lineTo((far[1]?.x ?? 0) + 0.4, (far[1]?.y ?? 0) - 0.1);
    ctx.stroke();
    if (focused) {
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-7, -6.6);
      ctx.lineTo(-2.4, -5);
      ctx.moveTo(4.8, -5.4);
      ctx.lineTo(8.6, -7);
      ctx.stroke();
    }
    ctx.fillStyle = alpha(CEO_COLORS.cream, 0.9);
    ellipsePath(ctx, -2.9, -1.3, 0.6, 0.48);
    ctx.fill();
    ellipsePath(ctx, 7, -2, 0.42, 0.36);
    ctx.fill();
  }
  function drawMouth(ctx, mouth) {
    ctx.strokeStyle = CEO_COLORS.furDeep;
    ctx.lineWidth = 0.7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(20.1, 2.2);
    ctx.lineTo(19.8, 3.4);
    if (mouth === "smirk")
      ctx.quadraticCurveTo(17.8, 4.7, 15.4, 3.8);
    if (mouth === "set")
      ctx.lineTo(15.6, 4.5);
    ctx.stroke();
    if (mouth === "open") {
      ellipsePath(ctx, 17.8, 5, 2.2, 1.6, 0.1);
      ctx.fillStyle = CEO_COLORS.furDeep;
      ctx.fill();
      ellipsePath(ctx, 17.6, 5.7, 1.3, 0.7);
      ctx.fillStyle = "#d9776b";
      ctx.fill();
    }
  }
  function drawHead(ctx, pose) {
    ctx.save();
    ctx.translate(pose.head.x, pose.head.y);
    ctx.rotate(pose.headTilt);
    drawEar(ctx, NEAR_EAR, NEAR_EAR_IN, P(-8, -8.6), pose.earsBack);
    drawEar(ctx, FAR_EAR, FAR_EAR_IN, P(6, -10.6), pose.earsBack * 0.8);
    const fur = ctx.createLinearGradient(-16, -4, 20, 4);
    fur.addColorStop(0, CEO_COLORS.furShade);
    fur.addColorStop(0.42, CEO_COLORS.fur);
    fur.addColorStop(1, CEO_COLORS.furLight);
    fillPath(ctx, SKULL, fur);
    ctx.save();
    ctx.clip(SKULL);
    const cream = ctx.createLinearGradient(-16, 0, 18, 0);
    cream.addColorStop(0, CEO_COLORS.creamShade);
    cream.addColorStop(0.45, CEO_COLORS.cream);
    fillPath(ctx, MASK, cream);
    const under = ctx.createRadialGradient(-5, 15, 2, -5, 15, 12);
    under.addColorStop(0, alpha("#b88a58", 0.55));
    under.addColorStop(1, alpha("#b88a58", 0));
    ctx.fillStyle = under;
    ctx.fillRect(-17, 3, 30, 12);
    const brow = ctx.createRadialGradient(-3.5, -1.5, 0, -3.5, -1.5, 5);
    brow.addColorStop(0, alpha(CEO_COLORS.furDeep, 0.28));
    brow.addColorStop(1, alpha(CEO_COLORS.furDeep, 0));
    ctx.fillStyle = brow;
    ctx.fillRect(-10, -7, 13, 11);
    const crown = ctx.createRadialGradient(6, -9, 0, 6, -9, 12);
    crown.addColorStop(0, alpha(CEO_COLORS.furLight, 0.55));
    crown.addColorStop(1, alpha(CEO_COLORS.furLight, 0));
    ctx.fillStyle = crown;
    ctx.fillRect(-16, -14, 40, 30);
    ctx.restore();
    ctx.fillStyle = CEO_COLORS.cream;
    ellipsePath(ctx, -4.2, -7, 1.7, 1, -0.1);
    ctx.fill();
    ellipsePath(ctx, 6.5, -7.6, 1.2, 0.78, -0.15);
    ctx.fill();
    drawEyes(ctx, pose.eyes);
    fillPath(ctx, NOSE, CEO_COLORS.nose);
    ellipsePath(ctx, 20.4, -1.1, 0.85, 0.45, -0.2);
    ctx.fillStyle = alpha(CEO_COLORS.cream, 0.55);
    ctx.fill();
    drawMouth(ctx, pose.mouth);
    ctx.restore();
  }
  function drawLeg(ctx, leg, cloth) {
    ctx.beginPath();
    ctx.moveTo(leg.hip.x, leg.hip.y);
    ctx.lineTo(leg.ankle.x, leg.ankle.y);
    ctx.lineWidth = 4.6;
    ctx.lineCap = "round";
    ctx.strokeStyle = cloth;
    ctx.stroke();
    const shoe = { x: leg.ankle.x + Math.cos(leg.toe) * 1.8, y: leg.ankle.y + Math.sin(leg.toe) * 1.8 + 0.6 };
    ellipsePath(ctx, shoe.x, shoe.y, 3.5, 2.1, leg.toe);
    ctx.fillStyle = CEO_COLORS.shoe;
    ctx.fill();
    ellipsePath(ctx, shoe.x + Math.cos(leg.toe) * 1.2, shoe.y - 0.9, 1.4, 0.5, leg.toe);
    ctx.fillStyle = alpha("#9fb3b6", 0.55);
    ctx.fill();
  }
  function drawTail(ctx, curl) {
    ctx.save();
    ctx.translate(-9.6, 3.2);
    ctx.rotate(curl);
    const spine = [P(0, 0), P(-4, -0.8), P(-6.6, -4.8), P(-5.4, -9), P(-1.6, -10), P(0.6, -7.4), P(-0.8, -5)];
    smoothPath(ctx, spine);
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.strokeStyle = CEO_COLORS.fur;
    ctx.stroke();
    smoothPath(ctx, spine.slice(2).map((p) => P(p.x * 0.72 - 0.9, p.y * 0.72 - 1.6)));
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = CEO_COLORS.cream;
    ctx.stroke();
    ctx.restore();
  }
  function drawTorso(ctx) {
    const suit = ctx.createLinearGradient(-11, 0, 12, 0);
    suit.addColorStop(0, CEO_COLORS.suitShade);
    suit.addColorStop(0.55, CEO_COLORS.suit);
    suit.addColorStop(1, CEO_COLORS.suitLight);
    fillPath(ctx, TORSO, suit);
    ctx.beginPath();
    ctx.moveTo(0.6, -7.6);
    ctx.lineTo(7.6, -7.2);
    ctx.lineTo(4.6, 2.8);
    ctx.closePath();
    ctx.fillStyle = CEO_COLORS.shirt;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.lineJoin = "round";
    ctx.strokeStyle = CEO_COLORS.suitLight;
    ctx.beginPath();
    ctx.moveTo(0.4, -7.4);
    ctx.lineTo(4.6, 2.9);
    ctx.lineTo(7.8, -7);
    ctx.stroke();
    ellipsePath(ctx, 5.4, 5.6, 0.7, 0.7);
    ctx.fillStyle = CEO_COLORS.suitShade;
    ctx.fill();
  }
  function tieOutline(spine) {
    const left = [];
    const right = [];
    const n = spine.length;
    spine.forEach((p, i) => {
      const prev = spine[i - 1] ?? p;
      const next = spine[i + 1] ?? p;
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const w = i === n - 1 ? 0 : 1.1 + i / (n - 1) * 1.1;
      left.push(P(p.x - dy / len * w, p.y + dx / len * w));
      right.push(P(p.x + dy / len * w, p.y - dx / len * w));
    });
    return [...left, ...right.reverse()];
  }
  function drawTie(ctx, spine) {
    const outline = tieOutline(spine);
    smoothPath(ctx, [...outline, outline[0] ?? P(0, 0)]);
    ctx.closePath();
    ctx.fillStyle = CEO_COLORS.tie;
    ctx.fill();
    smoothPath(ctx, spine.slice(0, -1).map((p) => P(p.x + 0.4, p.y - 0.5)));
    ctx.lineWidth = 0.7;
    ctx.lineCap = "round";
    ctx.strokeStyle = alpha(CEO_COLORS.tieLight, 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, -5.2);
    ctx.lineTo(6, -5);
    ctx.lineTo(5.3, -2.4);
    ctx.lineTo(3.7, -2.4);
    ctx.closePath();
    ctx.fillStyle = CEO_COLORS.tie;
    ctx.fill();
  }
  function drawPaw(ctx, at, radius) {
    ellipsePath(ctx, at.x, at.y, radius * 1.05, radius * 0.95);
    ctx.fillStyle = CEO_COLORS.fur;
    ctx.fill();
    ellipsePath(ctx, at.x + radius * 0.35, at.y + radius * 0.05, radius * 0.6, radius * 0.75);
    ctx.fillStyle = alpha(CEO_COLORS.furLight, 0.7);
    ctx.fill();
    ctx.lineWidth = 0.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = alpha(CEO_COLORS.furDeep, 0.85);
    ctx.beginPath();
    for (const k of [-0.32, 0.1, 0.5]) {
      ctx.moveTo(at.x - radius * 0.1, at.y + radius * k);
      ctx.quadraticCurveTo(at.x + radius * 0.5, at.y + radius * (k + 0.12), at.x + radius * 0.95, at.y + radius * k);
    }
    ctx.stroke();
  }
  function drawArm(ctx, points, inPocket) {
    smoothPath(ctx, points);
    ctx.lineWidth = 4.3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = CEO_COLORS.suit;
    ctx.stroke();
    smoothPath(ctx, points.slice(0, -1).map((p) => P(p.x + 0.9, p.y - 0.9)));
    ctx.lineWidth = 1;
    ctx.strokeStyle = alpha(CEO_COLORS.suitLight, 0.8);
    ctx.stroke();
    const paw = points[points.length - 1];
    const before = points[points.length - 2];
    if (!paw || !before)
      return;
    if (inPocket) {
      ctx.beginPath();
      ctx.moveTo(paw.x - 2.6, paw.y + 0.6);
      ctx.lineTo(paw.x + 2.2, paw.y - 0.2);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = CEO_COLORS.suitShade;
      ctx.stroke();
      return;
    }
    const dx = paw.x - before.x;
    const dy = paw.y - before.y;
    const len = Math.hypot(dx, dy) || 1;
    const cuff = P(paw.x - dx / len * 2.6, paw.y - dy / len * 2.6);
    ctx.beginPath();
    ctx.moveTo(cuff.x - dx / len * 0.8, cuff.y - dy / len * 0.8);
    ctx.lineTo(cuff.x + dx / len * 0.6, cuff.y + dy / len * 0.6);
    ctx.lineWidth = 4.4;
    ctx.lineCap = "butt";
    ctx.strokeStyle = CEO_COLORS.cuff;
    ctx.stroke();
    drawPaw(ctx, paw, 2.5);
  }
  function drawRaisedArm(ctx, pose) {
    const paw = P(pose.hub.x, pose.hub.y + 8.6);
    ctx.beginPath();
    ctx.moveTo(paw.x + 0.2, paw.y + 2);
    ctx.lineTo(paw.x + 1.4, paw.y + 14);
    ctx.lineWidth = 4.3;
    ctx.lineCap = "round";
    ctx.strokeStyle = CEO_COLORS.suit;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(paw.x + 0.1, paw.y + 2.2);
    ctx.lineTo(paw.x + 0.25, paw.y + 3.6);
    ctx.lineWidth = 4.4;
    ctx.lineCap = "butt";
    ctx.strokeStyle = CEO_COLORS.cuff;
    ctx.stroke();
  }
  function drawFigure(ctx, pose) {
    ctx.save();
    ctx.rotate(pose.lean);
    ctx.scale(1 / Math.sqrt(pose.stretch), pose.stretch);
    if (pose.holdsRotor)
      drawRaisedArm(ctx, pose);
    drawTail(ctx, pose.tail);
    drawLeg(ctx, pose.farLeg, CEO_COLORS.suitShade);
    drawLeg(ctx, pose.nearLeg, CEO_COLORS.suit);
    drawTorso(ctx);
    drawTie(ctx, pose.tie);
    ctx.save();
    ctx.clip(TORSO);
    ellipsePath(ctx, 4, -3.6, 10, 3.2);
    ctx.fillStyle = "rgba(4, 10, 10, 0.5)";
    ctx.fill();
    ctx.restore();
    drawArm(ctx, pose.nearArm, pose.handInPocket);
    drawHead(ctx, pose);
    if (pose.holdsRotor)
      drawPaw(ctx, P(pose.hub.x, pose.hub.y + 8.6), 2.8);
    ctx.restore();
  }
  function applyEdgeLight(target, scale, light) {
    const tmp = createLayer(target.width, target.height, scale);
    const t = tmp.ctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.drawImage(target.canvas, 0, 0);
    t.globalCompositeOperation = "destination-out";
    t.drawImage(target.canvas, -light.dx * scale, -light.dy * scale);
    t.globalCompositeOperation = "source-in";
    t.fillStyle = light.color;
    t.fillRect(0, 0, tmp.canvas.width, tmp.canvas.height);
    const c = target.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = light.strength;
    c.globalCompositeOperation = light.blend;
    c.drawImage(tmp.canvas, 0, 0);
    c.restore();
  }
  var BOX = { x: -36, y: -52, w: 76, h: 90 };
  var DEFAULT_LIGHTING = {
    key: { dx: 0.85, dy: -0.4, color: LIGHT.rim, strength: 0.9, blend: "source-atop" },
    fill: { dx: -0.6, dy: 0.1, color: "#4aa58c", strength: 0.22, blend: "source-atop" },
    core: { dx: -2.8, dy: 1.6, color: "#b07a50", strength: 0.6, blend: "multiply" }
  };
  function buildCeoSprite(name, scale, lighting = DEFAULT_LIGHTING) {
    const pose = POSES[name];
    const layer = createLayer(BOX.w, BOX.h, scale);
    layer.ctx.translate(-BOX.x, -BOX.y);
    drawFigure(layer.ctx, pose);
    applyEdgeLight(layer, scale, lighting.core);
    applyEdgeLight(layer, scale, lighting.fill);
    applyEdgeLight(layer, scale, lighting.key);
    const stretched = P(pose.hub.x / Math.sqrt(pose.stretch), pose.hub.y * pose.stretch);
    return { layer, originX: -BOX.x, originY: -BOX.y, hub: rotate(stretched, pose.lean), rotorTilt: pose.lean, pose };
  }
  function drawCeo(ctx, sprite, d) {
    const hub = P(d.x + sprite.hub.x * d.size, d.y + sprite.hub.y * d.size);
    const rotor = { angle: d.rotorAngle, spin: d.spin, tilt: sprite.rotorTilt, flat: 0.2 };
    ctx.save();
    ctx.translate(hub.x, hub.y);
    ctx.scale(d.size, d.size);
    if (sprite.pose.holdsRotor)
      drawRotorGrip(ctx, P(0, 0), rotor);
    ctx.restore();
    ctx.drawImage(sprite.layer.canvas, d.x - sprite.originX * d.size, d.y - sprite.originY * d.size, sprite.layer.width * d.size, sprite.layer.height * d.size);
    if (!sprite.pose.holdsRotor)
      return;
    ctx.save();
    ctx.translate(hub.x, hub.y);
    ctx.scale(d.size, d.size);
    drawRotorTop(ctx, P(0, 0), rotor);
    ctx.restore();
  }
  function ceoHub(sprite, x, y, size = 1) {
    return P(x + sprite.hub.x * size, y + sprite.hub.y * size);
  }

  // src/props.ts
  var BILL_W = 11;
  var BILL_H = 5.6;
  function drawBill(ctx, at, angle, fold, light = 1) {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(angle);
    const half = BILL_W / 2;
    const bend = fold * 1.6;
    ctx.beginPath();
    ctx.moveTo(-half, -BILL_H / 2 + bend);
    ctx.lineTo(0, -BILL_H / 2);
    ctx.lineTo(0, BILL_H / 2);
    ctx.lineTo(-half, BILL_H / 2 + bend);
    ctx.closePath();
    ctx.fillStyle = light > 0.5 ? "#c9d9a8" : "#5f8a74";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -BILL_H / 2);
    ctx.lineTo(half, -BILL_H / 2 - bend * 0.5);
    ctx.lineTo(half, BILL_H / 2 - bend * 0.5);
    ctx.lineTo(0, BILL_H / 2);
    ctx.closePath();
    ctx.fillStyle = light > 0.5 ? "#f4efc8" : "#8fb39c";
    ctx.fill();
    ctx.strokeStyle = alpha(BRAND.green, 0.75);
    ctx.lineWidth = 0.45;
    ctx.strokeRect(-half + 1, -BILL_H / 2 + 1 + bend * 0.5, BILL_W - 2, BILL_H - 2);
    ellipsePath(ctx, 0.2, 0, 1.6, 1.6);
    ctx.fillStyle = alpha(BRAND.green, 0.85);
    ctx.fill();
    ctx.restore();
  }
  function drawSpark(ctx, at, size, color) {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.beginPath();
    const inner = size * 0.22;
    for (let i = 0;i < 8; i += 1) {
      const r = i % 2 === 0 ? size : inner;
      const a = i / 8 * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0)
        ctx.moveTo(x, y);
      else
        ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  // src/sheet.ts
  var WIDTH = 1920;
  var HEIGHT = 1080;
  var SCALE = 6;
  var LW = WIDTH / SCALE;
  var LH = HEIGHT / SCALE;
  var COLUMNS = [
    { pose: "fly", title: "FLIGHT", caption: "Cruising. Paw in pocket.", x: LW * 0.18 },
    { pose: "boost", title: "BOOST", caption: "Tap. The rotor spins up.", x: LW * 0.5 },
    { pose: "crash", title: "CRASH", caption: "Partition. Rotor lost.", x: LW * 0.82 }
  ];
  var FIGURE_Y = 100;
  var SIZE = 1.25;
  function backdrop(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0, SHADE.deep);
    g.addColorStop(1, SHADE.ink);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LW, LH);
    for (const col of COLUMNS) {
      const spot = ctx.createRadialGradient(col.x + 26, FIGURE_Y - 16, 0, col.x + 26, FIGURE_Y - 16, 74);
      spot.addColorStop(0, alpha(LIGHT.amber, 0.24));
      spot.addColorStop(0.5, alpha(SHADE.tealLight, 0.12));
      spot.addColorStop(1, alpha(SHADE.teal, 0));
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, LW, LH);
    }
  }
  function labels(ctx) {
    ctx.textAlign = "center";
    for (const col of COLUMNS) {
      ctx.font = "800 7px Manrope";
      ctx.fillStyle = BRAND.mint;
      ctx.fillText(col.title, col.x, LH - 26);
      ctx.font = "400 4.4px 'DM Sans'";
      ctx.fillStyle = alpha(BRAND.cream, 0.7);
      ctx.fillText(col.caption, col.x, LH - 18);
    }
    ctx.textAlign = "left";
    ctx.font = "800 4.6px Manrope";
    ctx.fillStyle = alpha(BRAND.cream, 0.55);
    ctx.fillText("BATON CORPORATION  /  CEO  /  DIRECTION A, ATMOSPHERIC", 8, 11);
  }
  function crashExtras(ctx, at) {
    drawTonfaStatic(ctx, { x: at.x + 8, y: at.y - 66 }, 0.55, SIZE);
    drawSpark(ctx, { x: at.x + 30, y: at.y - 24 }, 4.2, BRAND.gold);
    drawSpark(ctx, { x: at.x + 26, y: at.y - 40 }, 2.6, BRAND.mint);
    drawSpark(ctx, { x: at.x + 34, y: at.y - 8 }, 2.2, BRAND.cream);
    drawBill(ctx, { x: at.x - 22, y: at.y - 6 }, -0.6, 1);
    drawBill(ctx, { x: at.x + 18, y: at.y + 18 }, 0.9, 0.9);
  }
  function renderSheet(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
      throw new Error("Canvas 2D is unavailable");
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    backdrop(ctx);
    const glow = glowSprite(40, SCALE, [
      { at: 0, color: alpha(BRAND.white, 0.5) },
      { at: 0.35, color: alpha(BRAND.mint, 0.18) },
      { at: 1, color: alpha(BRAND.mint, 0) }
    ]);
    for (const col of COLUMNS) {
      const sprite = buildCeoSprite(col.pose, SCALE * SIZE);
      const spin = col.pose === "boost" ? 1.8 : 1;
      if (sprite.pose.holdsRotor) {
        const hub = ceoHub(sprite, col.x, FIGURE_Y, SIZE);
        ctx.globalCompositeOperation = "lighter";
        blitCentered(ctx, glow, hub.x + 6, hub.y);
        ctx.globalCompositeOperation = "source-over";
      }
      drawCeo(ctx, sprite, { x: col.x, y: FIGURE_Y, size: SIZE, rotorAngle: 0.35, spin });
      if (col.pose === "crash")
        crashExtras(ctx, { x: col.x, y: FIGURE_Y });
    }
    labels(ctx);
  }

  // src/fonts.ts
  var FACES = ["800 20px Manrope", "700 20px Manrope", "400 20px 'DM Sans'", "700 20px 'DM Sans'"];
  async function whenFontsReady() {
    await Promise.all(FACES.map((face) => document.fonts.load(face)));
  }

  // src/entry-sheet.ts
  var canvas = document.querySelector("#sheet");
  if (canvas)
    whenFontsReady().then(() => renderSheet(canvas));
})();
