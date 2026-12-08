// Character sheet: every CEO pose on a neutral duct-steel card, x8.
(function (B) {
  'use strict';
  const C = B.palette.C;
  const SCALE = 8;
  const CELL_W = 64;
  const SHEET_H = 100;
  const BODY_CENTER_X = 21;
  const ORIGIN_Y = 30;
  const names = Object.keys(B.ceo.POSES);
  const labels = { fly: 'VOL', boost: 'IMPULSION', hit: 'CHOC' };
  const r = new B.Raster(CELL_W * names.length, SHEET_H, C.steel1);

  names.forEach(function (name, i) {
    const x0 = i * CELL_W;
    r.rect(x0 + 2, 2, CELL_W - 4, SHEET_H - 4, C.steel2);
    r.rect(x0 + 2, 74, CELL_W - 4, 1, C.steel3);
    r.rect(x0 + 2, 75, CELL_W - 4, SHEET_H - 77, C.steel1);
    // Align every pose on the same body origin so they compare frame to frame.
    const pose = B.ceo.renderPose(name);
    const px = x0 + CELL_W / 2 - BODY_CENTER_X - pose.ox;
    const py = ORIGIN_Y - pose.oy;
    r.draw(pose.raster, px, py);
    const label = labels[name] || name.toUpperCase();
    const w = B.font.measure('small', label);
    B.font.draw(r, 'small', label, x0 + Math.round((CELL_W - w) / 2), SHEET_H - 11, {
      fill: C.cream, outline: C.forest, shadow: null,
    });
  });

  r.present(document.getElementById('sheet'), SCALE);
  document.title += ' [' + r.usedColours() + ' colours]';
})(window.BATON);
