// Direction C: one shared indexed palette. Every sprite char maps to one entry.
// Ramps are hue-shifted: cool shadows lean violet, warm lights lean yellow.
window.BATON = window.BATON || {};
(function (B) {
  'use strict';

  const ENTRIES = [
    // char, hex, name
    ['K', '#0a1c15', 'forest'],     // brand forest: darkest outline, eyes, nose
    ['q', '#1b1830', 'plumBlack'],
    ['Q', '#2b2846', 'plumDark'],
    ['u', '#433f66', 'plum'],
    ['U', '#66628c', 'plumLight'],
    ['0', '#1d2d3c', 'steel0'],
    ['1', '#27424f', 'steel1'],
    ['2', '#355d68', 'steel2'],
    ['3', '#4d7d82', 'steel3'],
    ['4', '#73a19c', 'steel4'],
    ['5', '#a5c8b8', 'steel5'],
    ['c', '#edf4eb', 'cream'],       // brand cream
    ['w', '#ffffff', 'white'],
    ['G', '#1a7343', 'green'],       // brand green
    ['m', '#5aea98', 'mint2'],       // brand mint 2
    ['M', '#8af0b4', 'mint'],        // brand mint
    ['n', '#4a1a26', 'maroon'],
    ['r', '#9c3d2a', 'rust'],
    ['o', '#df7432', 'orange'],
    ['a', '#f0a048', 'amber'],
    ['y', '#e8bc60', 'gold'],        // brand gold
    ['Y', '#fbe6a2', 'paleGold'],
    ['t', '#6e5e62', 'taupe'],
    ['s', '#b39a86', 'sand'],
    ['p', '#e0687a', 'pink'],
  ];

  const TRANSPARENT = 255;
  const C = {};
  const CHAR = { '.': TRANSPARENT, ' ': TRANSPARENT };
  const HEX = [];
  ENTRIES.forEach(function (e, i) {
    C[e[2]] = i;
    CHAR[e[0]] = i;
    HEX.push(e[1]);
  });

  const RGB = HEX.map(function (h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  });

  B.palette = { ENTRIES: ENTRIES, C: C, CHAR: CHAR, HEX: HEX, RGB: RGB, TRANSPARENT: TRANSPARENT };
})(window.BATON);
