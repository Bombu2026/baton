// Props: banknotes blown by the rotor, floor clutter, HUD icons.
(function (B) {
  'use strict';
  const S = B.sprite;

  B.props = {
    billFlat: S([
      '.KKKKKKKKKKK.',
      'KMMMMMMMMMMMK',
      'KMGGMMcMMGGMK',
      'KMGMMcGcMMGMK',
      'KMGGMMcMMGGMK',
      'KmmmmmmmmmmmK',
      '.KKKKKKKKKKK.',
    ]),
    billTilt: S([
      '........KK.',
      '......KKMMK',
      '....KKMMMMK',
      '..KKMMcMMmK',
      'KKMMMcGcmK.',
      'KMMMMMcmK..',
      'KmmMMmmK...',
      '.KKKKKK....',
    ]),
    billEdge: S([
      '.KKKKKKK.',
      'KMMMMMmmK',
      '.KKKKKKK.',
    ]),
    billNear: S([
      'KKKKKKKKKKKKKKKKKK..',
      'KmMMMMMMMMMMMMMMMMKK',
      'KMGGMMMMMcMMMMMGGMMK',
      'KMGMMMMMcGcMMMMMGMMK',
      'KMGGMMMMMcMMMMMGGMMK',
      'KmMMMMMMMMMMMMMMMMmK',
      'KKmmmmmmmmmmmmmmmmmK',
      '..KKKKKKKKKKKKKKKKKK',
    ]),
    cup: S([
      '.KKKKKK.',
      'KwcccccK',
      '.KMMMmK.',
      '.KMGGmK.',
      '.KmMMmK.',
      '.KcccsK.',
      '..KKKK..',
    ]),
    paperBall: S([
      '.KKK.',
      'KcwcK',
      'KscsK',
      '.KKK.',
    ]),
    iconGate: S([
      'MMMMM',
      'MMMMM',
      'yyyyy',
      '.....',
      '.....',
      'yyyyy',
      'MMMMM',
    ]),
    iconClock: S([
      '.MMM.',
      'MqMqM',
      'MqMMM',
      'MqqqM',
      '.MMM.',
    ]),
  };
})(window.BATON);
