// Indexed framebuffer at native resolution. No alpha, no smoothing:
// translucency is faked with ordered dithering or palette remaps.
(function (B) {
  'use strict';
  const T = B.palette.TRANSPARENT;
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  /** @param {number} x @param {number} y @param {number} level 0..16 */
  function bayer(x, y, level) {
    return BAYER4[((y & 3) << 2) | (x & 3)] < level;
  }

  /** @param {number} w @param {number} h @param {number} [fill] */
  function Raster(w, h, fill) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h).fill(fill == null ? T : fill);
  }

  Raster.prototype.inb = function (x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  };

  Raster.prototype.px = function (x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (c == null || c === T || !this.inb(x, y)) return;
    this.buf[y * this.w + x] = c;
  };

  Raster.prototype.get = function (x, y) {
    return this.inb(x, y) ? this.buf[y * this.w + x] : T;
  };

  Raster.prototype.rect = function (x, y, w, h, c) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, c);
  };

  Raster.prototype.hline = function (x0, x1, y, c) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.px(x, y, c);
  };

  Raster.prototype.vline = function (x, y0, y1, c) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.px(x, y, c);
  };

  // Bresenham: one pixel per step, no doubled corners.
  Raster.prototype.line = function (x0, y0, x1, y1, c) {
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };

  // Remap existing colours through a table inside a mask. Used for light
  // shafts, shadows and the rotor disc: the scene stays inside the palette.
  Raster.prototype.remap = function (x, y, w, h, table, mask) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        if (!this.inb(i, j)) continue;
        if (mask && !mask(i, j)) continue;
        const k = j * this.w + i;
        const to = table[this.buf[k]];
        if (to != null) this.buf[k] = to;
      }
  };

  // Scanline ellipse with symmetric spans; cb(x, y) decides per pixel.
  Raster.prototype.ellipseSpans = function (cx, cy, rx, ry, cb) {
    for (let j = -ry; j <= ry; j++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry + 0.25 * ry))));
      for (let i = -half; i <= half; i++) cb(cx + i, cy + j, i, j, half);
    }
  };

  /**
   * Blit a compiled sprite. opts: { flip, only (colour index to paint over),
   * map (index -> index recolour table) }.
   */
  Raster.prototype.blit = function (spr, x, y, opts) {
    const o = opts || {};
    for (let j = 0; j < spr.h; j++)
      for (let i = 0; i < spr.w; i++) {
        let c = spr.data[j * spr.w + (o.flip ? spr.w - 1 - i : i)];
        if (c === T) continue;
        if (o.map && o.map[c] != null) c = o.map[c];
        if (o.only != null && this.get(x + i, y + j) !== o.only) continue;
        this.px(x + i, y + j, c);
      }
  };

  /** Draw a raster onto another (transparent pixels skipped). */
  Raster.prototype.draw = function (src, x, y) {
    for (let j = 0; j < src.h; j++)
      for (let i = 0; i < src.w; i++) this.px(x + i, y + j, src.buf[j * src.w + i]);
  };

  Raster.prototype.toImageData = function (ctx) {
    const img = ctx.createImageData(this.w, this.h);
    const rgb = B.palette.RGB;
    for (let k = 0; k < this.buf.length; k++) {
      const c = this.buf[k];
      if (c === T) continue;
      img.data[k * 4] = rgb[c][0];
      img.data[k * 4 + 1] = rgb[c][1];
      img.data[k * 4 + 2] = rgb[c][2];
      img.data[k * 4 + 3] = 255;
    }
    return img;
  };

  /** Present at an integer scale, nearest neighbour only. */
  Raster.prototype.present = function (canvas, scale) {
    const small = document.createElement('canvas');
    small.width = this.w;
    small.height = this.h;
    const sctx = small.getContext('2d');
    sctx.putImageData(this.toImageData(sctx), 0, 0);
    canvas.width = this.w * scale;
    canvas.height = this.h * scale;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
  };

  /** Count distinct palette entries in use (palette discipline check). */
  Raster.prototype.usedColours = function () {
    const seen = new Set();
    for (let k = 0; k < this.buf.length; k++) if (this.buf[k] !== T) seen.add(this.buf[k]);
    return seen.size;
  };

  /**
   * Compile a sprite from string rows using the palette chars.
   * @param {string[]} rows
   */
  function sprite(rows) {
    const h = rows.length;
    const w = rows[0].length;
    rows.forEach(function (row, j) {
      if (row.length !== w) throw new Error('Sprite row ' + j + ' is ' + row.length + ' wide, expected ' + w + ': "' + row + '"');
    });
    const data = new Uint8Array(w * h).fill(T);
    rows.forEach(function (row, j) {
      for (let i = 0; i < row.length; i++) {
        const c = B.palette.CHAR[row[i]];
        if (c === undefined) throw new Error('Unknown pixel char "' + row[i] + '" at row ' + j);
        data[j * w + i] = c;
      }
    });
    return { w: w, h: h, data: data };
  }

  /**
   * Midpoint ellipse outline: one pixel per step, no doubled corners.
   * Returns offsets with their angle (atan2 on the unit circle), for arcs.
   */
  function ellipsePoints(rx, ry) {
    const pts = [];
    const add = function (x, y) {
      [[x, y], [-x, y], [x, -y], [-x, -y]].forEach(function (p) {
        pts.push({ x: p[0], y: p[1], a: Math.atan2(p[1] / ry, p[0] / rx) });
      });
    };
    let x = 0, y = ry;
    const rx2 = rx * rx, ry2 = ry * ry;
    let d1 = ry2 - rx2 * ry + 0.25 * rx2;
    let dx = 2 * ry2 * x, dy = 2 * rx2 * y;
    while (dx < dy) {
      add(x, y);
      if (d1 < 0) { x++; dx += 2 * ry2; d1 += dx + ry2; }
      else { x++; y--; dx += 2 * ry2; dy -= 2 * rx2; d1 += dx - dy + ry2; }
    }
    let d2 = ry2 * (x + 0.5) * (x + 0.5) + rx2 * (y - 1) * (y - 1) - rx2 * ry2;
    while (y >= 0) {
      add(x, y);
      if (d2 > 0) { y--; dy -= 2 * rx2; d2 += rx2 - dy; }
      else { y--; x++; dx += 2 * ry2; dy -= 2 * rx2; d2 += dx - dy + rx2; }
    }
    const seen = {};
    return pts.filter(function (p) {
      const k = p.x + ',' + p.y;
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  /** Build an index -> index table from a { fromChar: toChar } object. */
  function table(pairs) {
    const t = {};
    Object.keys(pairs).forEach(function (k) { t[B.palette.CHAR[k]] = B.palette.CHAR[pairs[k]]; });
    return t;
  }

  B.Raster = Raster;
  B.sprite = sprite;
  B.table = table;
  B.ellipsePoints = ellipsePoints;
  B.bayer = bayer;
})(window.BATON);
