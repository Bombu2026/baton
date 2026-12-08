(() => {
  // src/fonts.ts
  var FACES = ["800 20px Manrope", "700 20px Manrope", "400 20px 'DM Sans'", "700 20px 'DM Sans'"];
  async function whenFontsReady() {
    await Promise.all(FACES.map((face) => document.fonts.load(face)));
  }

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
  function seeded(seed) {
    let state = seed >>> 0;
    return () => {
      state = state + 1831565813 >>> 0;
      let t = state;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function channels(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  }
  function alpha(hex, a) {
    const [r, g, b] = channels(hex);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  function mix(a, b, t) {
    const ca = channels(a);
    const cb = channels(b);
    const out = ca.map((v, i) => Math.round(v + ((cb[i] ?? v) - v) * t));
    return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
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
  var SHADOW_SHIFT = 6000;
  function softShapes(width, height, scale, blur, color, draw) {
    const layer = createLayer(width, height, scale);
    const { ctx } = layer;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * scale;
    ctx.shadowOffsetX = SHADOW_SHIFT * scale;
    ctx.translate(-SHADOW_SHIFT, 0);
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#000";
    draw(ctx);
    ctx.restore();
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
  function polygon(ctx, points) {
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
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

  // src/world.ts
  var VIEW = { width: 360, height: 640, ceiling: 64, floor: 592 };
  var PLAYER_X = 100;
  var WALL_WIDTH = 52;
  var VP = { x: 180, y: 330 };
  var DEPTH = 0.84;
  var depthScale = (z) => 1 - z * (1 - DEPTH);
  function project(x, y, z) {
    const s = depthScale(z);
    return { x: VP.x + (x - VP.x) * s, y: VP.y + (y - VP.y) * s };
  }
  var BACK_TOP = project(0, VIEW.ceiling, 1).y;
  var BACK_BOTTOM = project(0, VIEW.floor, 1).y;
  function wallBlocks(wall) {
    return [
      { x: wall.x, y: VIEW.ceiling, w: WALL_WIDTH, h: wall.gapTop - VIEW.ceiling },
      { x: wall.x, y: wall.gapBottom, w: WALL_WIDTH, h: VIEW.floor - wall.gapBottom }
    ];
  }

  // src/duct.ts
  var RING_SPACING = 132;
  var RING_WIDTH = 4.6;
  var proximity = (x, y, fan, reach) => Math.max(0, 1 - Math.hypot(x - fan.x, y - fan.y) / reach);
  function paintBackWallBase(ctx, width) {
    const base = ctx.createLinearGradient(0, BACK_TOP, 0, BACK_BOTTOM);
    base.addColorStop(0, "#0c2427");
    base.addColorStop(0.5, "#123334");
    base.addColorStop(1, "#0c2221");
    ctx.fillStyle = base;
    ctx.fillRect(0, BACK_TOP, width, BACK_BOTTOM - BACK_TOP);
    for (const y of [236, 424]) {
      ctx.fillStyle = alpha("#000000", 0.42);
      ctx.fillRect(0, y, width, 0.8);
      ctx.fillStyle = alpha(LIGHT.warm, 0.05);
      ctx.fillRect(0, y + 0.8, width, 0.6);
    }
  }
  function wallGlowSprite(fan, scale) {
    const inner = 0.8 / 3.6;
    return glowSprite(fan.r * 3.6, scale, [
      { at: 0, color: alpha(LIGHT.amber, 0.38) },
      { at: inner, color: alpha(LIGHT.amber, 0.38) },
      { at: inner + (1 - inner) * 0.35, color: alpha(LIGHT.ember, 0.16) },
      { at: 1, color: alpha(LIGHT.ember, 0) }
    ]);
  }
  function drawBackWallLight(ctx, scroll, fan, glow) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, BACK_TOP, VIEW.width, BACK_BOTTOM - BACK_TOP);
    ctx.clip();
    ctx.drawImage(glow.canvas, fan.x - glow.width / 2, fan.y - glow.height / 2, glow.width, glow.height);
    ctx.restore();
    drawRings(ctx, scroll, fan);
  }
  function ringXs(scroll) {
    const first = Math.floor((scroll - VIEW.width) / RING_SPACING) * RING_SPACING;
    const xs = [];
    for (let wx = first;wx < scroll + VIEW.width * 2; wx += RING_SPACING)
      xs.push(wx - scroll);
    return xs;
  }
  function drawRings(ctx, scroll, fan) {
    for (const x of ringXs(scroll)) {
      const far = VP.x + (x - VP.x) * DEPTH;
      if (far < -10 || far > VIEW.width + 10)
        continue;
      const w = RING_WIDTH * DEPTH;
      const glow = proximity(far, fan.y, fan, 190);
      ctx.fillStyle = mix("#173a3b", "#6a5a3c", glow * 0.8);
      ctx.fillRect(far, BACK_TOP, w, BACK_BOTTOM - BACK_TOP);
      ctx.fillStyle = alpha("#000000", 0.45);
      ctx.fillRect(far - 1.2, BACK_TOP, 1.2, BACK_BOTTOM - BACK_TOP);
      ctx.fillStyle = alpha(LIGHT.warm, 0.1 + glow * 0.45);
      ctx.fillRect(far + (far < fan.x ? w - 0.6 : 0), BACK_TOP, 0.6, BACK_BOTTOM - BACK_TOP);
      for (let y = BACK_TOP + 10;y < BACK_BOTTOM - 6; y += 22) {
        ctx.fillStyle = alpha("#000000", 0.4);
        ctx.fillRect(far + w * 0.5 - 0.5, y, 1, 1);
      }
    }
  }
  function drawCeilingAndFloor(ctx, scroll, fan) {
    const ceil = ctx.createLinearGradient(0, VIEW.ceiling, 0, BACK_TOP);
    ceil.addColorStop(0, "#030908");
    ceil.addColorStop(1, "#11292a");
    ctx.fillStyle = ceil;
    ctx.fillRect(0, VIEW.ceiling, VIEW.width, BACK_TOP - VIEW.ceiling);
    const floor = ctx.createLinearGradient(0, BACK_BOTTOM, 0, VIEW.floor);
    floor.addColorStop(0, "#183634");
    floor.addColorStop(1, "#040b0a");
    ctx.fillStyle = floor;
    ctx.fillRect(0, BACK_BOTTOM, VIEW.width, VIEW.floor - BACK_BOTTOM);
    const sheen = ctx.createRadialGradient(fan.x - 30, BACK_BOTTOM + 8, 0, fan.x - 30, BACK_BOTTOM + 8, 150);
    sheen.addColorStop(0, alpha(LIGHT.amber, 0.38));
    sheen.addColorStop(1, alpha(LIGHT.amber, 0));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, BACK_BOTTOM, VIEW.width, VIEW.floor - BACK_BOTTOM);
    ctx.clip();
    ctx.translate(0, BACK_BOTTOM);
    ctx.scale(1, 0.22);
    ctx.translate(0, -BACK_BOTTOM);
    ctx.fillStyle = sheen;
    ctx.fillRect(0, BACK_BOTTOM - 200, VIEW.width, 400);
    ctx.restore();
    for (const z of [0.36, 0.7]) {
      const yc = project(0, VIEW.ceiling, z).y;
      const yf = project(0, VIEW.floor, z).y;
      ctx.fillStyle = alpha("#000000", 0.35);
      ctx.fillRect(0, yc, VIEW.width, 0.7);
      ctx.fillRect(0, yf, VIEW.width, 0.7);
    }
    for (const x of ringXs(scroll)) {
      const far = VP.x + (x - VP.x) * DEPTH;
      const glow = proximity(far, fan.y, fan, 220);
      const color = mix("#10292a", "#5e4c31", glow * 0.7);
      polygon(ctx, [
        { x, y: VIEW.ceiling },
        { x: x + RING_WIDTH, y: VIEW.ceiling },
        { x: far + RING_WIDTH * DEPTH, y: BACK_TOP },
        { x: far, y: BACK_TOP }
      ]);
      ctx.fillStyle = color;
      ctx.fill();
      polygon(ctx, [
        { x, y: VIEW.floor },
        { x: x + RING_WIDTH, y: VIEW.floor },
        { x: far + RING_WIDTH * DEPTH, y: BACK_BOTTOM },
        { x: far, y: BACK_BOTTOM }
      ]);
      ctx.fillStyle = mix("#163634", "#7a6040", glow * 0.8);
      ctx.fill();
    }
  }
  function drawFan(ctx, fan, rotation) {
    const { x, y, r } = fan;
    ellipsePath(ctx, x, y, r * 1.16, r * 1.16);
    ctx.fillStyle = "#050d0c";
    ctx.fill();
    const light = ctx.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, "#ffe6b8");
    light.addColorStop(0.45, "#f2c27a");
    light.addColorStop(0.8, "#cf8644");
    light.addColorStop(1, "#5e301a");
    ellipsePath(ctx, x, y, r, r);
    ctx.fillStyle = light;
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    for (const [offset, shade] of [[-0.09, 0.45], [0, 1]]) {
      ctx.globalAlpha = shade;
      for (let i = 0;i < 5; i += 1) {
        ctx.save();
        ctx.rotate(rotation + offset + i * Math.PI * 2 / 5);
        const pol = (k, a) => [Math.cos(a) * r * k, Math.sin(a) * r * k];
        ctx.beginPath();
        ctx.moveTo(...pol(0.2, -0.42));
        ctx.bezierCurveTo(...pol(0.5, -0.62), ...pol(0.8, -0.72), ...pol(0.97, -0.66));
        ctx.quadraticCurveTo(...pol(1.02, -0.2), ...pol(0.96, 0.2));
        ctx.bezierCurveTo(...pol(0.7, 0.24), ...pol(0.42, 0.34), ...pol(0.2, 0.36));
        ctx.closePath();
        ctx.fillStyle = "#081311";
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ellipsePath(ctx, 0, 0, r * 0.22, r * 0.22);
    ctx.fillStyle = "#0a1513";
    ctx.fill();
    ellipsePath(ctx, 0, 0, r * 0.22, r * 0.22);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = alpha(LIGHT.warm, 0.35);
    ctx.stroke();
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = alpha("#040a09", 0.75);
    for (const k of [0.45, 0.72]) {
      ellipsePath(ctx, 0, 0, r * k, r * k);
      ctx.stroke();
    }
    for (let i = 0;i < 8; i += 1) {
      const a = i * Math.PI / 4 + 0.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ellipsePath(ctx, 0, 0, r * 1.04, r * 1.04);
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = "#0b1715";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.98, Math.PI * 0.6, Math.PI * 1.45);
    ctx.lineWidth = 1;
    ctx.strokeStyle = alpha(LIGHT.warm, 0.5);
    ctx.stroke();
    ellipsePath(ctx, 0, 0, r * 1.2, r * 1.2);
    ctx.fillStyle = alpha("#6b5a40", 0.3);
    ctx.fill();
    ctx.restore();
  }
  function quad(ctx, pts, fill) {
    polygon(ctx, pts);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function far(x, y) {
    return project(x, y, 1);
  }
  function drawWallDepth(ctx, wall, fan) {
    const x0 = wall.x;
    const x1 = wall.x + WALL_WIDTH;
    const glow = proximity(x1, (wall.gapTop + wall.gapBottom) / 2, fan, 260);
    for (const b of wallBlocks(wall)) {
      const y0 = b.y;
      const y1 = b.y + b.h;
      if (x1 < VP.x) {
        const g = ctx.createLinearGradient(x1, 0, far(x1, 0).x, 0);
        g.addColorStop(0, "#0a1a18");
        g.addColorStop(1, mix("#16302d", "#6b5034", glow));
        quad(ctx, [{ x: x1, y: y0 }, far(x1, y0), far(x1, y1), { x: x1, y: y1 }], g);
      }
      if (x0 > VP.x) {
        const g = ctx.createLinearGradient(x0, 0, far(x0, 0).x, 0);
        g.addColorStop(0, "#050e0d");
        g.addColorStop(1, "#0b1b1a");
        quad(ctx, [{ x: x0, y: y0 }, far(x0, y0), far(x0, y1), { x: x0, y: y1 }], g);
      }
    }
    const tint = wall.passed ? LIGHT.coolRim : LIGHT.amber;
    if (wall.gapTop < VP.y) {
      const g = ctx.createLinearGradient(0, wall.gapTop, 0, far(0, wall.gapTop).y);
      g.addColorStop(0, "#0b1917");
      g.addColorStop(1, mix("#183230", tint, 0.25 + glow * 0.45));
      quad(ctx, [{ x: x0, y: wall.gapTop }, { x: x1, y: wall.gapTop }, far(x1, wall.gapTop), far(x0, wall.gapTop)], g);
    }
    if (wall.gapBottom > VP.y) {
      const g = ctx.createLinearGradient(0, wall.gapBottom, 0, far(0, wall.gapBottom).y);
      g.addColorStop(0, "#0b1917");
      g.addColorStop(1, mix("#183230", tint, 0.3 + glow * 0.5));
      quad(ctx, [{ x: x0, y: wall.gapBottom }, { x: x1, y: wall.gapBottom }, far(x1, wall.gapBottom), far(x0, wall.gapBottom)], g);
    }
  }
  var PIPES = [
    { z: 0.5, r: 7.5, onCeiling: true },
    { z: 0.55, r: 5.5, onCeiling: false }
  ];
  function segments(walls, z) {
    const s = depthScale(z);
    const px = (x) => VP.x + (x - VP.x) * s;
    const sorted = [...walls].sort((a, b) => a.x - b.x);
    const out = [];
    let start = -40;
    for (const w of sorted) {
      out.push([px(start), px(w.x)]);
      start = w.x + WALL_WIDTH;
    }
    out.push([px(start), px(VIEW.width + 80)]);
    return out;
  }
  function drawPipes(ctx, walls, scroll, fan) {
    for (const pipe of PIPES) {
      const s = depthScale(pipe.z);
      const r = pipe.r * s;
      const surface = project(0, pipe.onCeiling ? VIEW.ceiling : VIEW.floor, pipe.z).y;
      const yc = pipe.onCeiling ? surface + r + 1 : surface - r - 1;
      const g = ctx.createLinearGradient(0, yc - r, 0, yc + r);
      g.addColorStop(0, "#07110f");
      g.addColorStop(pipe.onCeiling ? 0.7 : 0.3, "#1d3a37");
      g.addColorStop(1, "#050c0b");
      for (const [a, b] of segments(walls, pipe.z)) {
        if (b <= a)
          continue;
        ctx.fillStyle = g;
        ctx.fillRect(a, yc - r, b - a, r * 2);
        const lit = ctx.createLinearGradient(a, 0, b, 0);
        const fx = (fan.x - a) / Math.max(1, b - a);
        lit.addColorStop(0, alpha(LIGHT.warm, 0));
        lit.addColorStop(Math.min(1, Math.max(0, fx)), alpha(LIGHT.warm, 0.5));
        lit.addColorStop(1, alpha(LIGHT.warm, 0.04));
        ctx.fillStyle = lit;
        ctx.fillRect(a, pipe.onCeiling ? yc + r * 0.35 : yc - r * 0.55, b - a, Math.max(0.5, r * 0.2));
        const step = 46 * s;
        const offset = (-scroll * s % step + step) % step;
        for (let x = a + offset;x < b; x += step) {
          ctx.fillStyle = "#040a09";
          ctx.fillRect(x, yc - r - 0.6, 2.2 * s, r * 2 + 1.2);
        }
      }
    }
  }
  function drawCables(ctx, walls, fan) {
    const z = 0.45;
    const s = depthScale(z);
    const top = project(0, VIEW.ceiling, z).y + 3;
    segments(walls, z).forEach(([a, b]) => {
      const near = proximity((a + b) / 2, fan.y, fan, 240);
      const sag = 16 + near * 60;
      const x0 = Math.max(a + 8 * s, -20);
      const x1 = Math.min(b - 8 * s, VIEW.width + 60);
      if (x1 - x0 < 30)
        return;
      for (const [dy, extra, width] of [[0, 0, 1.7], [4, 16, 1.2]]) {
        ctx.beginPath();
        ctx.moveTo(x0, top + dy);
        ctx.quadraticCurveTo((x0 + x1) / 2, top + dy + (sag + extra) * 2, x1, top + dy);
        ctx.lineWidth = width;
        ctx.strokeStyle = "#040908";
        ctx.stroke();
        const lit = proximity((x0 + x1) / 2, top + sag, fan, 200);
        if (lit <= 0)
          continue;
        ctx.beginPath();
        ctx.moveTo(x0, top + dy - 0.6);
        ctx.quadraticCurveTo((x0 + x1) / 2, top + dy - 0.6 + (sag + extra) * 2, x1, top + dy - 0.6);
        ctx.lineWidth = 0.5;
        ctx.strokeStyle = alpha(LIGHT.warm, 0.5 * lit);
        ctx.stroke();
      }
    });
  }
  function rivets(ctx, x, y0, y1, lit) {
    for (let y = y0 + 7;y < y1 - 4; y += 13) {
      ctx.fillStyle = "#030807";
      ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
      ctx.fillStyle = alpha(LIGHT.warm, 0.08 + lit * 0.25);
      ctx.fillRect(x + 0.1, y - 0.7, 0.6, 0.6);
    }
  }
  function drawWallFront(ctx, wall, fan, time) {
    const x0 = wall.x;
    const x1 = wall.x + WALL_WIDTH;
    const glow = proximity(x1, (wall.gapTop + wall.gapBottom) / 2, fan, 240);
    const tint = wall.passed ? BRAND.mint : LIGHT.amber;
    for (const b of wallBlocks(wall)) {
      const towardsGap = b.y < wall.gapTop;
      const edgeY = towardsGap ? b.y + b.h : b.y;
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, "#040b0a");
      g.addColorStop(1, "#0a1817");
      ctx.fillStyle = g;
      ctx.fillRect(x0, b.y, WALL_WIDTH, b.h);
      const spill = ctx.createLinearGradient(0, edgeY, 0, edgeY + (towardsGap ? -22 : 22));
      spill.addColorStop(0, alpha(tint, 0.08 + glow * 0.1));
      spill.addColorStop(1, alpha(tint, 0));
      ctx.fillStyle = spill;
      ctx.fillRect(x0, b.y, WALL_WIDTH, b.h);
      for (let y = b.y + 46;y < b.y + b.h - 10; y += 58) {
        ctx.fillStyle = alpha("#000000", 0.55);
        ctx.fillRect(x0, y, WALL_WIDTH, 0.9);
        ctx.fillStyle = alpha(SHADE.sage, 0.09);
        ctx.fillRect(x0, y + 0.9, WALL_WIDTH, 0.5);
      }
      ctx.fillStyle = alpha(LIGHT.coolRim, 0.12);
      ctx.fillRect(x0, b.y, 0.7, b.h);
      rivets(ctx, x0 + 2.4, b.y, b.y + b.h, 0);
      rivets(ctx, x1 - 2.4, b.y, b.y + b.h, glow);
      const rim = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      rim.addColorStop(0, alpha(LIGHT.rim, towardsGap ? 0.04 : 0.55 * glow + 0.1));
      rim.addColorStop(1, alpha(LIGHT.rim, towardsGap ? 0.55 * glow + 0.1 : 0.04));
      ctx.fillStyle = rim;
      ctx.fillRect(x1 - 0.9, b.y, 0.9, b.h);
      const lipY = towardsGap ? edgeY - 4 : edgeY;
      ctx.fillStyle = "#0f2120";
      ctx.fillRect(x0, lipY, WALL_WIDTH, 4);
      ctx.fillStyle = alpha(SHADE.sage, 0.18);
      ctx.fillRect(x0, towardsGap ? lipY : lipY + 3.4, WALL_WIDTH, 0.6);
    }
    const pulse = 0.85 + 0.15 * Math.sin(time * 4);
    const strip = wall.passed ? BRAND.mint : LIGHT.warm;
    ctx.fillStyle = alpha(strip, 0.95 * pulse);
    ctx.fillRect(x0 + 4, wall.gapTop - 1.6, WALL_WIDTH - 8, 1.2);
    ctx.fillRect(x0 + 4, wall.gapBottom + 0.4, WALL_WIDTH - 8, 1.2);
    ctx.save();
    ctx.font = "800 15px Manrope";
    ctx.textAlign = "center";
    ctx.fillStyle = alpha(BRAND.mint, 0.12);
    ctx.fillText(wall.label, x0 + WALL_WIDTH / 2, wall.gapBottom + 36);
    ctx.restore();
  }
  function drawLamp(ctx, at) {
    const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, 60);
    glow.addColorStop(0, alpha(LIGHT.coolRim, 0.42));
    glow.addColorStop(0.2, alpha(LIGHT.coolRim, 0.14));
    glow.addColorStop(1, alpha(LIGHT.coolRim, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(at.x - 60, at.y - 60, 120, 120);
    ctx.fillStyle = "#06100e";
    ctx.fillRect(at.x - 2.5, at.y - 9.5, 5, 3);
    ellipsePath(ctx, at.x, at.y, 5.4, 4);
    ctx.fillStyle = "#cffff0";
    ctx.fill();
    ellipsePath(ctx, at.x, at.y, 5.4, 4);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "#0a1816";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(at.x - 1.8, at.y - 3.8);
    ctx.lineTo(at.x - 1.8, at.y + 3.8);
    ctx.moveTo(at.x + 1.8, at.y - 3.8);
    ctx.lineTo(at.x + 1.8, at.y + 3.8);
    ctx.moveTo(at.x - 5.4, at.y);
    ctx.lineTo(at.x + 5.4, at.y);
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  function drawStencil(ctx, text, at) {
    ctx.save();
    ctx.font = "800 11px Manrope";
    ctx.textAlign = "left";
    ctx.fillStyle = alpha(BRAND.mint, 0.1);
    ctx.fillText(text, at.x, at.y);
    ctx.restore();
  }

  // src/hud.ts
  var DISPLAY = "Manrope, system-ui, sans-serif";
  var TEXT = "'DM Sans', system-ui, sans-serif";
  var MARGIN = 20;
  var LABEL_Y = 26;
  var VALUE_Y = 52;
  function tracked(ctx, text, x, y, tracking, align) {
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((s, w) => s + w, 0) + tracking * (text.length - 1);
    let cursor = align === "left" ? x : align === "center" ? x - total / 2 : x - total;
    ctx.textAlign = "left";
    [...text].forEach((ch, i) => {
      ctx.fillText(ch, cursor, y);
      cursor += (widths[i] ?? 0) + tracking;
    });
  }
  function label(ctx, text, x, align) {
    ctx.font = `700 9.5px ${TEXT}`;
    ctx.fillStyle = alpha(BRAND.mint, 0.75);
    tracked(ctx, text, x, LABEL_Y, 1.3, align);
  }
  function valueWithUnit(ctx, main, unit, x, align) {
    ctx.font = `800 21px ${DISPLAY}`;
    const mainW = ctx.measureText(main).width;
    ctx.font = `700 12px ${DISPLAY}`;
    const unitW = ctx.measureText(unit).width;
    const start = align === "left" ? x : x - mainW - unitW - 1;
    ctx.textAlign = "left";
    ctx.font = `800 21px ${DISPLAY}`;
    ctx.fillStyle = BRAND.cream;
    ctx.fillText(main, start, VALUE_Y);
    ctx.font = `700 12px ${DISPLAY}`;
    ctx.fillStyle = alpha(BRAND.cream, 0.5);
    ctx.fillText(unit, start + mainW + 1, VALUE_Y);
  }
  function drawHud(ctx, hud) {
    ctx.save();
    ctx.textBaseline = "alphabetic";
    label(ctx, "PASSES", MARGIN, "left");
    valueWithUnit(ctx, String(hud.passes), `/${hud.total}`, MARGIN, "left");
    const track = 56;
    ctx.fillStyle = alpha(BRAND.cream, 0.12);
    ctx.fillRect(MARGIN, VALUE_Y + 5, track, 1.4);
    ctx.fillStyle = BRAND.mint;
    ctx.fillRect(MARGIN, VALUE_Y + 5, track * hud.passes / hud.total, 1.4);
    label(ctx, "TIME", VIEW.width - MARGIN, "right");
    valueWithUnit(ctx, String(hud.seconds), "s", VIEW.width - MARGIN, "right");
    label(ctx, "SCORE", VIEW.width / 2, "center");
    ctx.font = `800 30px ${DISPLAY}`;
    ctx.textAlign = "center";
    ctx.shadowColor = alpha(BRAND.mint, 0.35);
    ctx.shadowBlur = 10;
    ctx.fillStyle = BRAND.white;
    ctx.fillText(String(hud.score), VIEW.width / 2, VALUE_Y + 2);
    ctx.restore();
  }
  function drawPopup(ctx, popup) {
    const fade = Math.max(0, 1 - popup.age / 50);
    const pop = 1 + 0.25 * Math.max(0, 1 - popup.age / 6);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(popup.x, popup.y - popup.age * 0.6);
    ctx.scale(pop, pop);
    ctx.textBaseline = "alphabetic";
    ctx.font = `800 22px ${DISPLAY}`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(3, 10, 9, 0.9)";
    ctx.strokeText(popup.points, 0, 0);
    ctx.fillStyle = BRAND.gold;
    ctx.fillText(popup.points, 0, 0);
    ctx.font = `800 9px ${TEXT}`;
    ctx.fillStyle = "rgba(3, 10, 9, 0.85)";
    tracked(ctx, popup.label, 0.5, 13.7, 1.5, "center");
    ctx.fillStyle = BRAND.cream;
    tracked(ctx, popup.label, 0, 13, 1.5, "center");
    ctx.restore();
  }

  // src/light.ts
  var LIGHT_SCALE = 1;
  var RAY_REACH = 520;
  var SHADOW_REACH = 60;
  function bakeRays(fanRadius) {
    const layer = createLayer(RAY_REACH * 2, RAY_REACH * 2, LIGHT_SCALE);
    const { ctx } = layer;
    const rnd = seeded(7);
    const count = 64;
    ctx.translate(RAY_REACH, RAY_REACH);
    for (let i = 0;i < count; i += 1) {
      const a = i / count * Math.PI * 2 + rnd() * 0.02;
      const w = (0.3 + rnd() * 0.9) * Math.PI * 2 / count;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, RAY_REACH, a, a + w);
      ctx.closePath();
      ctx.fillStyle = alpha("#ffffff", 0.4 + 0.6 * rnd() ** 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-in";
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, RAY_REACH);
    const rim = fanRadius / RAY_REACH;
    g.addColorStop(0, alpha(LIGHT.core, 0));
    g.addColorStop(rim * 0.85, alpha(LIGHT.core, 0.1));
    g.addColorStop(rim * 1.05, alpha(LIGHT.warm, 0.85));
    g.addColorStop(0.3, alpha(LIGHT.amber, 0.32));
    g.addColorStop(0.6, alpha(LIGHT.ember, 0.09));
    g.addColorStop(1, alpha(LIGHT.ember, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-RAY_REACH, -RAY_REACH, RAY_REACH * 2, RAY_REACH * 2);
    return layer;
  }
  function createLightRig(fanRadius) {
    return { layer: createLayer(VIEW.width, VIEW.height, LIGHT_SCALE), rays: bakeRays(fanRadius) };
  }
  function outline(o) {
    if (o.kind === "rect") {
      const { x, y, w, h } = o.rect;
      return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    }
    const pts = [];
    for (let i = 0;i < 18; i += 1) {
      const a = i / 18 * Math.PI * 2;
      pts.push({ x: o.center.x + Math.cos(a) * o.rx, y: o.center.y + Math.sin(a) * o.ry });
    }
    return pts;
  }
  var cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  function convexHull(points) {
    const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    const half = (list) => {
      const out = [];
      for (const p of list) {
        while (out.length >= 2 && cross(out[out.length - 2] ?? p, out[out.length - 1] ?? p, p) <= 0)
          out.pop();
        out.push(p);
      }
      out.pop();
      return out;
    };
    return [...half(pts), ...half([...pts].reverse())];
  }
  function castShadow(ctx, source, o) {
    const pts = outline(o);
    const extruded = pts.map((p) => ({ x: p.x + (p.x - source.x) * SHADOW_REACH, y: p.y + (p.y - source.y) * SHADOW_REACH }));
    const hull = convexHull([...pts, ...extruded]);
    ctx.fillStyle = alpha("#000000", o.opacity);
    ctx.beginPath();
    hull.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fill();
  }
  function renderLight(rig, source, fanRotation, occluders) {
    const { ctx } = rig.layer;
    ctx.save();
    ctx.setTransform(LIGHT_SCALE, 0, 0, LIGHT_SCALE, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    ctx.drawImage(rig.rays.canvas, source.x - RAY_REACH, source.y - RAY_REACH, RAY_REACH * 2, RAY_REACH * 2);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = alpha("#000000", 0.55);
    for (let i = 0;i < 5; i += 1) {
      const a = fanRotation + i * Math.PI * 2 / 5;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.arc(source.x, source.y, RAY_REACH, a - 0.16, a + 0.12);
      ctx.closePath();
      ctx.fill();
    }
    for (const o of occluders)
      castShadow(ctx, source, o);
    ctx.restore();
  }
  function compositeLight(ctx, rig, strength) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = strength;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(rig.layer.canvas, 0, 0, VIEW.width, VIEW.height);
    ctx.restore();
  }
  function isLit(source, p, rects) {
    return !rects.some((r) => segmentHitsRect(source, p, r));
  }
  function segmentHitsRect(a, b, r) {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const checks = [
      [-dx, a.x - r.x],
      [dx, r.x + r.w - a.x],
      [-dy, a.y - r.y],
      [dy, r.y + r.h - a.y]
    ];
    for (const [p, q] of checks) {
      if (p === 0) {
        if (q < 0)
          return false;
        continue;
      }
      const t = q / p;
      if (p < 0)
        t0 = Math.max(t0, t);
      else
        t1 = Math.min(t1, t);
      if (t0 > t1)
        return false;
    }
    return true;
  }
  function makeMotes(count, seed) {
    const rnd = seeded(seed);
    return Array.from({ length: count }, () => ({
      x: rnd() * VIEW.width,
      y: VIEW.ceiling + rnd() * (VIEW.floor - VIEW.ceiling),
      size: 0.35 + rnd() ** 3 * 1.6,
      drift: 4 + rnd() * 10,
      phase: rnd() * Math.PI * 2
    }));
  }
  function drawMotes(ctx, motes, dot, time, source, rects) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const m of motes) {
      const x = (m.x - time * m.drift + VIEW.width * 4) % VIEW.width;
      const y = m.y + Math.sin(time * 0.7 + m.phase) * 3;
      const p = { x, y };
      const lit = isLit(source, p, rects);
      const fall = Math.max(0, 1 - Math.hypot(x - source.x, y - source.y) / 330);
      ctx.globalAlpha = lit ? 0.25 + 0.75 * fall : 0.07;
      const size = m.size * (lit ? 2.2 : 1.6);
      ctx.drawImage(dot.canvas, x - size, y - size, size * 2, size * 2);
    }
    ctx.restore();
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

  // src/scene.ts
  var CEO_SIZE = 1.2;
  function bakeOverlay(scale) {
    const layer = createLayer(VIEW.width, VIEW.height, scale);
    const { ctx } = layer;
    const g = ctx.createRadialGradient(VIEW.width * 0.5, VIEW.height * 0.48, 120, VIEW.width * 0.5, VIEW.height * 0.48, 420);
    g.addColorStop(0, "rgba(2, 8, 7, 0)");
    g.addColorStop(1, "rgba(2, 8, 7, 0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawCutaway(ctx);
    return layer;
  }
  var FG_BILL = 2.6;
  function bakeBlurredBill(scale) {
    const w = 46;
    const h = 34;
    const paper = softShapes(w, h, scale, 3.4, alpha("#d8ecc8", 0.42), (ctx) => ctx.fillRect(w / 2 - 5.5 * FG_BILL, h / 2 - 2.8 * FG_BILL, 11 * FG_BILL, 5.6 * FG_BILL));
    const mark = softShapes(w, h, scale, 2.6, alpha(BRAND.green, 0.5), (ctx) => {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 1.6 * FG_BILL, 0, Math.PI * 2);
      ctx.fill();
    });
    paper.ctx.save();
    paper.ctx.setTransform(1, 0, 0, 1, 0, 0);
    paper.ctx.drawImage(mark.canvas, 0, 0);
    paper.ctx.restore();
    return paper;
  }
  function drawForegroundBills(ctx, sprite, bills) {
    for (const b of bills) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const k = b.size;
      ctx.drawImage(sprite.canvas, -sprite.width / 2 * k, -sprite.height / 2 * k, sprite.width * k, sprite.height * k);
      ctx.restore();
    }
  }
  var BACKDROP_TILE = 720;
  function bakeBackdrop(scale) {
    const layer = createLayer(BACKDROP_TILE, VIEW.height, scale);
    const { ctx } = layer;
    paintBackWallBase(ctx, BACKDROP_TILE);
    const rnd = seeded(23);
    for (let i = 0;i < 52; i += 1) {
      const x = rnd() * BACKDROP_TILE;
      const y = 110 + rnd() * 440;
      const r = 20 + rnd() * 70;
      const dark = rnd() < 0.6;
      for (const shift of [-BACKDROP_TILE, 0, BACKDROP_TILE]) {
        const g = ctx.createRadialGradient(x + shift, y, 0, x + shift, y, r);
        g.addColorStop(0, dark ? "rgba(0, 0, 0, 0.16)" : "rgba(120, 170, 150, 0.05)");
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(x + shift - r, y - r, r * 2, r * 2);
      }
    }
    for (let i = 0;i < 36; i += 1) {
      const x = rnd() * BACKDROP_TILE;
      const top = 110 + rnd() * 200;
      const g = ctx.createLinearGradient(0, top, 0, top + 120 + rnd() * 160);
      g.addColorStop(0, "rgba(0, 0, 0, 0.14)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, top, 0.8 + rnd() * 2.2, 300);
    }
    const haze = ctx.createLinearGradient(0, 380, 0, 552);
    haze.addColorStop(0, alpha(SHADE.tealLight, 0));
    haze.addColorStop(1, alpha(SHADE.tealLight, 0.22));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 380, BACKDROP_TILE, 172);
    return layer;
  }
  function drawBackdrop(ctx, tile, scroll) {
    const offset = (scroll * DEPTH % BACKDROP_TILE + BACKDROP_TILE) % BACKDROP_TILE;
    ctx.drawImage(tile.canvas, -offset, 0, tile.width, tile.height);
    if (BACKDROP_TILE - offset < VIEW.width)
      ctx.drawImage(tile.canvas, BACKDROP_TILE - offset, 0, tile.width, tile.height);
  }
  function bake(scale, fan) {
    return {
      scale,
      sprites: { fly: buildCeoSprite("fly", scale), boost: buildCeoSprite("boost", scale), crash: buildCeoSprite("crash", scale) },
      light: createLightRig(fan.r),
      batonGlow: glowSprite(46, scale, [
        { at: 0, color: alpha(BRAND.white, 0.7) },
        { at: 0.22, color: alpha(BRAND.mint, 0.3) },
        { at: 1, color: alpha(BRAND.mint, 0) }
      ]),
      fanBloom: glowSprite(150, scale, [
        { at: 0, color: alpha(LIGHT.core, 0.22) },
        { at: 0.3, color: alpha(LIGHT.amber, 0.1) },
        { at: 1, color: alpha(LIGHT.ember, 0) }
      ]),
      dot: glowSprite(4, scale, [
        { at: 0, color: alpha(LIGHT.core, 1) },
        { at: 0.4, color: alpha(LIGHT.warm, 0.5) },
        { at: 1, color: alpha(LIGHT.warm, 0) }
      ]),
      bokeh: glowSprite(10, scale, [
        { at: 0, color: alpha(LIGHT.warm, 0.16) },
        { at: 0.75, color: alpha(LIGHT.warm, 0.13) },
        { at: 1, color: alpha(LIGHT.warm, 0) }
      ]),
      overlay: bakeOverlay(scale),
      blurredBill: bakeBlurredBill(scale),
      backdrop: bakeBackdrop(scale),
      wallGlow: wallGlowSprite(fan, scale),
      motes: makeMotes(110, 11)
    };
  }
  function occluders(frame, rects) {
    const body = { kind: "ellipse", center: { x: PLAYER_X + 2, y: frame.playerY - 8 }, rx: 14, ry: 26, opacity: 0.85 };
    return [...rects.map((rect) => ({ kind: "rect", rect, opacity: 1 })), body];
  }
  function drawBills(ctx, frame, rects) {
    for (const b of frame.bills)
      drawBill(ctx, b, b.angle, b.fold, isLit(frame.fan, b, rects) ? 1 : 0);
  }
  function drawPlayer(ctx, cache, frame) {
    const sprite = cache.sprites[frame.pose];
    const hub = ceoHub(sprite, PLAYER_X, frame.playerY, CEO_SIZE);
    drawCeo(ctx, sprite, { x: PLAYER_X, y: frame.playerY, size: CEO_SIZE, rotorAngle: frame.rotorAngle, spin: frame.spin });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    blitCentered(ctx, cache.batonGlow, hub.x + 6, hub.y);
    const g = cache.batonGlow;
    ctx.drawImage(g.canvas, hub.x - 34, hub.y - 9, 80, 18);
    ctx.restore();
  }
  function drawBokeh(ctx, cache, time) {
    const spots = [
      [150, 452, 1.6],
      [312, 150, 1.2]
    ];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [x, y, s] of spots)
      blitCentered(ctx, cache.bokeh, x - time * 18 * s, y, s);
    ctx.restore();
  }
  function drawCutaway(ctx) {
    const top = ctx.createLinearGradient(0, 0, 0, VIEW.ceiling);
    top.addColorStop(0, "#010403");
    top.addColorStop(1, "#05100e");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, VIEW.width, VIEW.ceiling);
    const bottom = ctx.createLinearGradient(0, VIEW.floor, 0, VIEW.height);
    bottom.addColorStop(0, "#05100e");
    bottom.addColorStop(1, "#010403");
    ctx.fillStyle = bottom;
    ctx.fillRect(0, VIEW.floor, VIEW.width, VIEW.height - VIEW.floor);
    ctx.fillStyle = "#0d1c1a";
    ctx.fillRect(0, VIEW.ceiling - 3, VIEW.width, 3);
    ctx.fillRect(0, VIEW.floor, VIEW.width, 3);
    ctx.fillStyle = alpha("#9fc7b6", 0.16);
    ctx.fillRect(0, VIEW.ceiling - 3, VIEW.width, 0.6);
    ctx.fillRect(0, VIEW.floor + 2.4, VIEW.width, 0.6);
  }
  function createHeliArt(scale, fan) {
    const cache = bake(scale, fan);
    return {
      draw(ctx, frame) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const rects = frame.walls.flatMap(wallBlocks);
        drawBackdrop(ctx, cache.backdrop, frame.scroll);
        drawBackWallLight(ctx, frame.scroll, frame.fan, cache.wallGlow);
        if (frame.lamp)
          drawLamp(ctx, frame.lamp);
        if (frame.stencil)
          drawStencil(ctx, frame.stencil.text, frame.stencil.at);
        drawFan(ctx, frame.fan, frame.fanRotation);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        blitCentered(ctx, cache.fanBloom, frame.fan.x, frame.fan.y);
        ctx.restore();
        drawCeilingAndFloor(ctx, frame.scroll, frame.fan);
        for (const w of frame.walls)
          drawWallDepth(ctx, w, frame.fan);
        drawPipes(ctx, frame.walls, frame.scroll, frame.fan);
        drawCables(ctx, frame.walls, frame.fan);
        renderLight(cache.light, frame.fan, frame.fanRotation, occluders(frame, rects));
        compositeLight(ctx, cache.light, 0.74);
        for (const w of frame.walls)
          drawWallFront(ctx, w, frame.fan, frame.time);
        drawBills(ctx, frame, rects);
        drawPlayer(ctx, cache, frame);
        drawMotes(ctx, cache.motes, cache.dot, frame.time, frame.fan, rects);
        drawBokeh(ctx, cache, frame.time);
        ctx.drawImage(cache.overlay.canvas, 0, 0, VIEW.width, VIEW.height);
        drawForegroundBills(ctx, cache.blurredBill, frame.foregroundBills);
        if (frame.popup)
          drawPopup(ctx, frame.popup);
        drawHud(ctx, frame.hud);
        ctx.restore();
      }
    };
  }

  // src/entry-frame.ts
  var SCALE = 3;
  var FAN = { x: 326, y: 262, r: 60 };
  var MOMENT = {
    scroll: 0,
    time: 0.4,
    playerY: 318,
    pose: "fly",
    rotorAngle: 0.35,
    spin: 1,
    walls: [
      { x: -11, gapTop: 280, gapBottom: 456, passed: true, label: "08" },
      { x: 205, gapTop: 228, gapBottom: 396, passed: false, label: "09" }
    ],
    fan: FAN,
    fanRotation: 0.3,
    bills: [
      { x: 62, y: 318, angle: -0.5, fold: 0.6 },
      { x: 44, y: 352, angle: 0.8, fold: -0.5 },
      { x: 70, y: 376, angle: 1.5, fold: 0.4 },
      { x: 24, y: 300, angle: 2.4, fold: -0.3 }
    ],
    foregroundBills: [
      { x: 30, y: 556, angle: -0.5, size: 1 },
      { x: 336, y: 112, angle: 0.35, size: 0.73 }
    ],
    stencil: { text: "TREASURY  →", at: { x: 74, y: 512 } },
    lamp: { x: 128, y: 150 },
    hud: { score: 120, passes: 8, total: 48, seconds: 61 },
    popup: { points: "+15", label: "CENTERED", x: 104, y: 226, age: 4 }
  };
  var SPACING = 216;
  var SPEED = 120;
  var CENTERS = [368, 312, 268, 340, 404, 300];
  var FAN_MARGIN = 72;
  var FAN_SPAN = 504;
  function liveWalls(scroll) {
    const first = Math.floor(scroll / SPACING) - 1;
    return [0, 1, 2].map((i) => {
      const k = first + i;
      const centre = CENTERS[(k % CENTERS.length + CENTERS.length) % CENTERS.length] ?? 320;
      const x = -11 + k * SPACING - scroll;
      return { x, gapTop: centre - 84, gapBottom: centre + 84, passed: x + WALL_WIDTH < PLAYER_X - 14, label: String(8 + k).padStart(2, "0") };
    });
  }
  function liveFrame(t) {
    const scroll = t * SPEED;
    const travelled = FAN.x + FAN_MARGIN - scroll * DEPTH;
    const fanX = (travelled % FAN_SPAN + FAN_SPAN) % FAN_SPAN - FAN_MARGIN;
    return {
      ...MOMENT,
      scroll,
      time: t,
      playerY: 318 + Math.sin(t * 1.7) * 26,
      rotorAngle: t * 26,
      walls: liveWalls(scroll),
      fan: { ...FAN, x: fanX },
      fanRotation: t * 2.2,
      bills: [],
      foregroundBills: [{ x: (30 - t * 160) % 420 + 400, y: 556, angle: -0.5 + t, size: 1 }],
      stencil: null,
      popup: null
    };
  }
  var canvas = document.querySelector("#frame");
  var ctx = canvas?.getContext("2d");
  if (ctx) {
    whenFontsReady().then(() => {
      const art = createHeliArt(SCALE, FAN);
      if (!location.search.includes("live")) {
        art.draw(ctx, MOMENT);
        return;
      }
      const start = performance.now();
      const loop = (now) => {
        art.draw(ctx, liveFrame((now - start) / 1000));
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
  }
})();
