// Helicopter Money, style frame C: the CEO mid-flight in an air duct.
// Native grid 180x320, shown at x6 (1080x1920), nearest neighbour only.
(function (B) {
  'use strict';
  const C = B.palette.C;
  const T = B.palette.TRANSPARENT;
  const W = 180;
  const H = 320;
  const SCALE = 6;

  const HUD_H = 26;
  const CEIL_TOP = 26;
  const CEIL_BOTTOM = 39;
  const FLOOR_TOP = 288;
  const PANEL = 40;
  const PANEL_X0 = -12;
  const PANEL_Y0 = CEIL_BOTTOM + 1;

  const PARTITIONS = [
    { x: 4, w: 24, gapTop: 100, gapBottom: 186 },
    { x: 142, w: 24, gapTop: 156, gapBottom: 242 },
  ];
  const CEO_AT = { x: 80, y: 175 };
  const REGISTER = { x: 38, y: 52, w: 58, h: 36 };
  const GRILLE = { x0: 106, x1: 138 };

  const STEEL = [C.steel0, C.steel1, C.steel2, C.steel3, C.steel4, C.steel5];
  const PLAY_TOP = CEIL_BOTTOM + 1;
  const PLAY_H = FLOOR_TOP - PLAY_TOP;

  function steel(t) { return STEEL[Math.max(0, Math.min(5, t))]; }

  // Back wall: riveted duct panels with an X cross-break, flat facets.
  function drawBackWall(r) {
    for (let y = PLAY_TOP; y < FLOOR_TOP; y++) {
      const row = Math.floor((y - PANEL_Y0) / PANEL);
      const dim = row >= 5 ? -1 : 0;
      for (let x = 0; x < W; x++) {
        const u = ((x - PANEL_X0) % PANEL + PANEL) % PANEL;
        const v = ((y - PANEL_Y0) % PANEL + PANEL) % PANEL;
        let t;
        if (u === v || u === PANEL - 1 - v) t = v < PANEL / 2 ? 3 : 0;
        else if (v < u && v < PANEL - 1 - u) t = 2;
        else if (v > u && v > PANEL - 1 - u) t = 1;
        else if (u < v) t = 1;
        else t = 2;
        r.px(x, y, steel(t + (t > 0 ? dim : 0)));
      }
    }
    for (let sx = PANEL_X0; sx < W; sx += PANEL) {
      r.vline(sx, PLAY_TOP, FLOOR_TOP - 1, C.steel0);
      r.vline(sx + 1, PLAY_TOP, FLOOR_TOP - 1, C.steel3);
      for (let y = PLAY_TOP + 4; y < FLOOR_TOP - 2; y += 8) rivet(r, sx + 3, y);
    }
    for (let sy = PANEL_Y0; sy < FLOOR_TOP; sy += PANEL) {
      r.hline(0, W - 1, sy, C.steel0);
      r.hline(0, W - 1, sy + 1, C.steel3);
    }
  }

  function rivet(r, x, y) {
    r.px(x, y, C.steel3);
    r.px(x + 1, y, C.steel5);
    r.px(x, y + 1, C.steel0);
    r.px(x + 1, y + 1, C.steel1);
  }

  // Far plane: a supply register opening onto a night office.
  function drawRegister(r) {
    const g = REGISTER;
    const ix = g.x + 3, iy = g.y + 3, iw = g.w - 6, ih = g.h - 6;
    r.rect(ix, iy, iw, ih, C.maroon);
    // Window with skyline and lit floors.
    r.rect(ix + 2, iy + 2, 20, 17, C.plumDark);
    r.hline(ix + 2, ix + 21, iy + 2, C.plum);
    [[ix + 2, 9], [ix + 6, 13], [ix + 10, 7], [ix + 14, 11], [ix + 18, 8]].forEach(function (b, n) {
      r.rect(b[0], iy + 19 - b[1], 4, b[1], C.plumBlack);
      for (let k = 2; k < b[1] - 1; k += 3) r.px(b[0] + 1 + ((k + n) % 2) * 2, iy + 19 - b[1] + k, C.gold);
    });
    r.vline(ix + 12, iy + 2, iy + 18, C.maroon);
    r.hline(ix + 1, ix + 22, iy + 19, C.rust);
    // Desk lamp: warm pool on the wall.
    r.ellipseSpans(ix + 40, iy + 9, 11, 9, function (x, y) { r.px(x, y, C.rust); });
    r.ellipseSpans(ix + 40, iy + 10, 6, 5, function (x, y) { r.px(x, y, C.orange); });
    r.ellipseSpans(ix + 40, iy + 11, 2, 2, function (x, y) { r.px(x, y, C.amber); });
    // Monitor with a rising chart.
    r.rect(ix + 26, iy + 8, 12, 10, C.forest);
    r.rect(ix + 27, iy + 9, 10, 7, C.green);
    [[0, 5], [1, 5], [2, 4], [3, 4], [4, 4], [5, 2], [6, 3], [7, 1], [8, 0], [9, 0]].forEach(function (q) { r.px(ix + 27 + q[0], iy + 9 + q[1], C.mint); });
    r.rect(ix + 30, iy + 18, 4, 2, C.forest);
    // Desk.
    r.rect(ix, iy + ih - 9, iw, 9, C.plumBlack);
    r.hline(ix, ix + iw - 1, iy + ih - 9, C.amber);
    r.hline(ix, ix + iw - 1, iy + ih - 8, C.rust);
    r.rect(ix + 44, iy + ih - 13, 2, 4, C.plumBlack);
    r.rect(ix + 42, iy + ih - 14, 6, 1, C.paleGold);
    // Louvres: one bright lip, one dark blade, three open rows.
    for (let y = iy; y < iy + ih; y++) {
      const k = (y - iy) % 5;
      if (k === 0) r.hline(ix, ix + iw - 1, y, C.steel3);
      else if (k === 1) r.hline(ix, ix + iw - 1, y, C.steel0);
    }
    // Frame with a lit top/right bevel.
    r.rect(g.x, g.y, g.w, 3, C.steel4);
    r.rect(g.x, g.y + g.h - 3, g.w, 3, C.steel1);
    r.rect(g.x, g.y, 3, g.h, C.steel2);
    r.rect(g.x + g.w - 3, g.y, 3, g.h, C.steel3);
    r.hline(g.x, g.x + g.w - 1, g.y - 1, C.forest);
    r.hline(g.x, g.x + g.w - 1, g.y + g.h, C.forest);
    r.vline(g.x - 1, g.y, g.y + g.h - 1, C.forest);
    r.vline(g.x + g.w, g.y, g.y + g.h - 1, C.forest);
    r.hline(ix, ix + iw - 1, iy - 1, C.steel0);
    r.vline(ix - 1, iy, iy + ih - 1, C.steel0);
    [[g.x + 1, g.y + 1], [g.x + g.w - 3, g.y + 1], [g.x + 1, g.y + g.h - 3], [g.x + g.w - 3, g.y + g.h - 3]].forEach(function (q) { rivet(r, q[0], q[1]); });
  }

  // Inspection hatch and stencils: wall storytelling, kept low contrast.
  function drawWallDetails(r) {
    const hx = 106, hy = 64, hw = 24, hh = 22;
    r.rect(hx, hy, hw, hh, C.steel2);
    r.hline(hx, hx + hw - 1, hy, C.steel4);
    r.vline(hx + hw - 1, hy, hy + hh - 1, C.steel3);
    r.hline(hx, hx + hw - 1, hy + hh - 1, C.steel0);
    r.vline(hx, hy, hy + hh - 1, C.steel1);
    r.rect(hx - 1, hy - 1, 1, hh + 2, C.forest);
    r.rect(hx + hw, hy - 1, 1, hh + 2, C.forest);
    r.hline(hx - 1, hx + hw, hy - 1, C.forest);
    r.hline(hx - 1, hx + hw, hy + hh, C.forest);
    r.rect(hx + 2, hy + 4, 2, 4, C.steel0);
    r.rect(hx + 2, hy + 14, 2, 4, C.steel0);
    r.rect(hx + hw - 6, hy + 9, 3, 4, C.steel4);
    r.px(hx + hw - 6, hy + 12, C.steel0);
    r.rect(hx + 7, hy + 5, 10, 5, C.gold);
    r.hline(hx + 8, hx + 15, hy + 7, C.maroon);
    r.hline(hx + 7, hx + 16, hy + 10, C.rust);
    // AIR stencil with flow chevrons near the copper line.
    B.font.draw(r, 'medium', 'AIR', 40, 244, { fill: C.steel3, outline: null });
    [0, 6, 12].forEach(function (o) {
      const x = 62 + o;
      for (let k = 0; k < 4; k++) { r.px(x + k, 244 + k, C.steel3); r.px(x + k, 250 - k, C.steel3); r.px(x + k + 1, 244 + k, C.steel3); r.px(x + k + 1, 250 - k, C.steel3); }
    });
  }

  function drawPipes(r) {
    const py = 264;
    r.hline(0, W - 1, py - 1, C.maroon);
    r.hline(0, W - 1, py, C.amber);
    r.hline(0, W - 1, py + 1, C.orange);
    r.hline(0, W - 1, py + 2, C.orange);
    r.hline(0, W - 1, py + 3, C.rust);
    r.hline(0, W - 1, py + 4, C.maroon);
    for (let x = 34; x < W; x += 52) {
      r.rect(x, py - 3, 4, 11, C.steel1);
      r.vline(x, py - 3, py + 7, C.steel4);
      r.vline(x + 3, py - 3, py + 7, C.steel0);
    }
  }

  function drawCeiling(r) {
    r.rect(0, CEIL_TOP, W, CEIL_BOTTOM - CEIL_TOP + 1, C.steel1);
    r.hline(0, W - 1, CEIL_TOP, C.forest);
    r.hline(0, W - 1, CEIL_TOP + 1, C.steel0);
    r.hline(0, W - 1, CEIL_BOTTOM - 3, C.steel0);
    r.hline(0, W - 1, CEIL_BOTTOM - 2, C.steel3);
    r.hline(0, W - 1, CEIL_BOTTOM - 1, C.steel4);
    r.hline(0, W - 1, CEIL_BOTTOM, C.forest);
    for (let x = 6; x < W; x += 12) rivet(r, x, CEIL_TOP + 4);
    // Ceiling register: warm office light pours through its slats.
    r.rect(GRILLE.x0 - 2, CEIL_TOP + 2, GRILLE.x1 - GRILLE.x0 + 5, CEIL_BOTTOM - CEIL_TOP - 1, C.forest);
    for (let x = GRILLE.x0; x <= GRILLE.x1; x++)
      for (let y = CEIL_TOP + 3; y <= CEIL_BOTTOM - 1; y++) {
        const k = (x - GRILLE.x0) % 4;
        r.px(x, y, k === 3 ? C.steel0 : k === 0 || y < CEIL_TOP + 6 ? C.gold : C.paleGold);
      }
  }

  function drawFloor(r) {
    r.hline(0, W - 1, FLOOR_TOP, C.forest);
    r.hline(0, W - 1, FLOOR_TOP + 1, C.steel4);
    r.rect(0, FLOOR_TOP + 2, W, 4, C.steel2);
    r.hline(0, W - 1, FLOOR_TOP + 6, C.steel0);
    r.rect(0, FLOOR_TOP + 7, W, 7, C.steel1);
    for (let x = 5; x < W; x += 12) rivet(r, x, FLOOR_TOP + 9);
    r.hline(0, W - 1, FLOOR_TOP + 14, C.forest);
    r.rect(0, FLOOR_TOP + 15, W, H - FLOOR_TOP - 15, C.plumBlack);
    for (let x = 0; x < W; x += 2) r.px(x, FLOOR_TOP + 16, C.plumDark);
    B.font.draw(r, 'small', 'BATON CORP  HVAC  LEVEL 48', 34, FLOOR_TOP + 21, { fill: C.plum, outline: null });
    r.blit(B.props.cup, 58, FLOOR_TOP - 6);
    r.blit(B.props.paperBall, 70, FLOOR_TOP - 3);
    r.blit(B.props.billEdge, 112, FLOOR_TOP - 2);
  }

  function partitionBody(r, p, y0, y1) {
    for (let y = y0; y <= y1; y++) {
      const k = ((y - y0) % 6 + 6) % 6;
      const slat = [C.plumLight, C.plum, C.plum, C.plum, C.plum, C.plumDark][k];
      for (let x = p.x; x < p.x + p.w; x++) {
        const i = x - p.x;
        let c = slat;
        if (i === 0 || i === p.w - 1) c = C.forest;
        else if (i === 1) c = C.plumDark;
        else if (i === 2) c = C.plum;
        else if (i === 3 || i === p.w - 4) c = C.plumBlack;
        else if (i === p.w - 3) c = C.plum;
        else if (i === p.w - 2) c = C.plumLight;
        r.px(x, y, c);
      }
    }
  }

  function hazardLip(r, p, y, h, facesDown) {
    for (let j = 0; j < h; j++)
      for (let x = p.x - 2; x <= p.x + p.w + 1; x++) {
        let c = ((x + y + j) % 6 + 6) % 6 < 3 ? C.gold : C.forest;
        if (j === 0) c = facesDown ? C.steel4 : C.paleGold;
        if (j === 1 && !facesDown) c = C.gold;
        if (j === h - 1) c = C.forest;
        if (x === p.x - 2 || x === p.x + p.w + 1) c = C.forest;
        r.px(x, y + j, c);
      }
    const ly = facesDown ? y + h : y - 1;
    r.hline(p.x + p.w / 2 - 2, p.x + p.w / 2 + 1, ly, C.mint);
  }

  function bracket(r, p, y) {
    r.rect(p.x - 3, y, p.w + 6, 4, C.steel1);
    r.hline(p.x - 3, p.x + p.w + 2, y, C.steel4);
    r.hline(p.x - 3, p.x + p.w + 2, y + 3, C.forest);
    r.vline(p.x - 4, y, y + 3, C.forest);
    r.vline(p.x + p.w + 3, y, y + 3, C.forest);
    rivet(r, p.x - 2, y + 1);
    rivet(r, p.x + p.w, y + 1);
  }

  function drawPartition(r, p) {
    partitionBody(r, p, PLAY_TOP, p.gapTop - 1);
    partitionBody(r, p, p.gapBottom + 1, FLOOR_TOP - 1);
    bracket(r, p, PLAY_TOP);
    bracket(r, p, FLOOR_TOP - 4);
    hazardLip(r, p, p.gapTop - 7, 7, true);
    hazardLip(r, p, p.gapBottom + 1, 7, false);
  }

  const DARKER = (function () {
    const t = {};
    STEEL.forEach(function (c, i) { t[c] = STEEL[Math.max(0, i - 1)]; });
    t[C.amber] = C.orange; t[C.orange] = C.rust; t[C.rust] = C.maroon; t[C.maroon] = C.plumBlack;
    t[C.plum] = C.plumDark; t[C.plumLight] = C.plum; t[C.plumDark] = C.plumBlack;
    return t;
  })();

  function castShadow(r, mask, dx, dy, level) {
    r.remap(0, PLAY_TOP, W, PLAY_H, DARKER, function (x, y) {
      return mask(x - dx, y - dy) && B.bayer(x, y, level);
    });
  }

  // Light shaft from the ceiling register, falling onto the CEO.
  function beamAt(x, y) {
    const d = y - CEIL_BOTTOM;
    const center = 122 - d * 0.15;
    const half = 16 + d * 0.06;
    return { inside: Math.abs(x - center), half: half, d: d };
  }

  function drawLightBeam(r, avoid) {
    const lit = {};
    STEEL.forEach(function (c, i) { lit[c] = STEEL[Math.min(5, i + 1)]; });
    lit[C.plumBlack] = C.plumDark; lit[C.plumDark] = C.plum; lit[C.plum] = C.plumLight;
    lit[C.maroon] = C.rust; lit[C.rust] = C.orange; lit[C.orange] = C.amber;
    lit[C.forest] = C.steel0;
    // Solid core, one dithered edge column, and a stepped fade at the far end.
    r.remap(0, PLAY_TOP, W, PLAY_H, lit, function (x, y) {
      const b = beamAt(x, y);
      const level = b.d < 196 ? 16 : b.d < 201 ? 8 : b.d < 205 ? 4 : 0;
      if (level === 0) return false;
      if (b.inside < b.half - 1) return B.bayer(x, y, level);
      if (b.inside < b.half) return B.bayer(x, y, Math.min(level, 8));
      return false;
    });
    // Dust motes catching the light.
    let seed = 7;
    for (let k = 0; k < 40; k++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const y = PLAY_TOP + 4 + (seed % 170);
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const b = beamAt(0, y);
      const x = Math.round(122 - b.d * 0.15 + ((seed % 100) / 100 - 0.5) * 2 * (b.half - 3));
      if (!avoid(x, y)) r.px(x, y, k % 3 === 0 ? C.white : C.paleGold);
    }
  }

  // Rotor smear, seen from slightly above. The long end swept round the
  // back of the disc: bright where it just was, fading behind. Midpoint
  // ellipses keep every stair step even.
  function drawRotorSmear(r, hx, hy) {
    const SWEEP = Math.PI * 0.95;
    B.ellipsePoints(32, 8).forEach(function (p) {
      if (p.a > -0.02 || p.a < -SWEEP) return;
      const k = -p.a / SWEEP;
      const x = hx + p.x, y = hy + p.y;
      if (k < 0.22) r.px(x, y, C.white);
      else if (k < 0.55) r.px(x, y, C.mint);
      else if (B.bayer(x, y, Math.round((1 - k) / 0.45 * 16))) r.px(x, y, C.mint2);
    });
    B.ellipsePoints(29, 6).forEach(function (p) {
      if (p.a > -0.05 || p.a < -SWEEP * 0.4) return;
      r.px(hx + p.x, hy + p.y, -p.a / SWEEP < 0.2 ? C.mint : C.mint2);
    });
    B.ellipsePoints(32, 8).forEach(function (p) {
      if (p.a < Math.PI * 0.62 || p.a > Math.PI * 0.9) return;
      if (B.bayer(hx + p.x, hy + p.y, 8)) r.px(hx + p.x, hy + p.y, C.mint2);
    });
  }

  function drawBills(r) {
    const P = B.props;
    [
      [P.billTilt, 46, 186], [P.billFlat, 22, 214], [P.billEdge, 60, 166],
      [P.billFlat, 116, 112], [P.billTilt, 64, 236], [P.billEdge, 128, 256],
    ].forEach(function (b) { r.blit(b[0], b[1], b[2]); });
  }

  // Near plane: one big bill in shadow and soft dust close to the lens.
  function drawForeground(r) {
    const near = { K: 'K', M: 'm', m: 'G', G: 'G', c: 'M' };
    const map = B.table(near);
    r.blit(B.props.billNear, 100, 270, { map: map });
  }

  // Out-of-focus cable loop in front of everything, top right.
  function drawForegroundCable(r) {
    for (let x = 146; x < W; x++) {
      const t = (x - 146) / (W - 146);
      const y = Math.round(CEIL_BOTTOM - 2 + Math.sin(t * Math.PI) * 22);
      r.vline(x, y - 2, y + 2, C.plumBlack);
      r.px(x, y - 2, C.plumDark);
      r.px(x, y + 3, C.forest);
    }
    r.rect(144, CEIL_BOTTOM - 4, 5, 6, C.plumBlack);
    r.hline(144, 148, CEIL_BOTTOM - 4, C.plum);
  }

  function sparkle(r, x, y, c) {
    r.px(x, y, C.white);
    r.px(x - 1, y, c); r.px(x + 1, y, c); r.px(x, y - 1, c); r.px(x, y + 1, c);
  }

  function drawSpeedLines(r) {
    [[38, 200, 12], [30, 210, 18], [46, 222, 9], [52, 192, 7], [36, 232, 10]].forEach(function (l) {
      r.hline(l[0], l[0] + l[2], l[1], C.steel4);
      r.hline(l[0] + l[2] + 1, l[0] + l[2] + 2, l[1], C.steel5);
    });
  }

  function drawHud(r) {
    r.rect(0, 0, W, HUD_H, C.plumBlack);
    r.hline(0, W - 1, HUD_H - 3, C.plumDark);
    r.hline(0, W - 1, HUD_H - 2, C.green);
    r.hline(0, W - 1, HUD_H - 1, C.forest);
    const F = B.font;
    const label = { fill: C.steel4, outline: null };
    const value = { fill: C.cream, outline: C.forest, shadow: null };
    r.blit(B.props.iconGate, 8, 4);
    F.draw(r, 'small', 'PASSES', 15, 5, label);
    F.draw(r, 'medium', '8/48', 8, 13, value);
    const tw = F.measure('small', 'TIME');
    r.blit(B.props.iconClock, W - 8 - tw - 7, 5);
    F.draw(r, 'small', 'TIME', W - 8 - tw, 5, label);
    const sw = F.measure('small', 'S');
    const vw = F.measure('medium', '61') + 1 + sw;
    F.draw(r, 'medium', '61', W - 8 - vw, 13, value);
    F.draw(r, 'small', 'S', W - 8 - sw, 15, value);
    const bw = F.measure('big', '120');
    F.draw(r, 'big', '120', Math.round((W - bw) / 2), 6, {
      fill: function (row) { return row < 2 ? C.white : row < 6 ? C.cream : C.gold; },
      outline: C.forest, shadow: C.forest,
    });
  }

  function drawPopup(r) {
    const F = B.font;
    const x = 44, y = 140;
    F.draw(r, 'medium', '+15', x + 8, y, {
      fill: function (row) { return row < 3 ? C.paleGold : C.gold; },
      outline: C.forest, shadow: C.forest,
    });
    F.draw(r, 'small', 'CENTERED', x, y + 10, { fill: C.mint, outline: C.forest, shadow: C.forest });
    sparkle(r, x + 2, y + 2, C.gold);
    sparkle(r, x + 33, y - 1, C.mint);
    r.px(x + 30, y + 4, C.paleGold);
  }

  function render() {
    const r = new B.Raster(W, H, C.steel1);
    drawBackWall(r);
    drawRegister(r);
    drawPipes(r);
    drawWallDetails(r);
    const ceo = B.ceo.renderPose('fly');
    const cx = CEO_AT.x - ceo.ox;
    const cy = CEO_AT.y - ceo.oy;
    PARTITIONS.forEach(function (p) {
      castShadow(r, function (x, y) {
        return x >= p.x && x < p.x + p.w && (y < p.gapTop || y > p.gapBottom);
      }, -5, 4, 16);
    });
    castShadow(r, function (x, y) { return ceo.raster.get(x - cx, y - cy) !== T; }, -8, 7, 16);
    PARTITIONS.forEach(function (p) { drawPartition(r, p); });
    drawLightBeam(r, function (x, y) {
      return x >= cx - 3 && x < cx + ceo.raster.w + 3 && y >= cy - 3 && y < cy + ceo.raster.h + 3;
    });
    drawSpeedLines(r);
    drawBills(r);
    drawRotorSmear(r, cx + ceo.hub.x, cy + ceo.hub.y);
    r.draw(ceo.raster, cx, cy);
    drawCeiling(r);
    drawFloor(r);
    drawForeground(r);
    drawForegroundCable(r);
    drawPopup(r);
    drawHud(r);
    return r;
  }

  const frame = render();
  frame.present(document.getElementById('frame'), SCALE);
  document.title += ' [' + frame.usedColours() + ' colours]';
  B.scene = { render: render, W: W, H: H, SCALE: SCALE };
})(window.BATON);
