// The CEO: a shiba inu in a plum suit and a mint-green tie, hanging from
// his tonfa. Paper-doll parts so every pose reuses the same head, torso, tail.
// Key light comes from the upper right, where the ceiling register glows.
(function (B) {
  'use strict';
  const S = B.sprite;

  const PARTS = {
    headCalm: S([
      '...n..............n...',
      '..non............nan..',
      '..nocn..........ncan..',
      '.noccon.nnnnnn.noccan.',
      '.nocscooaaaaaaoocscan.',
      '.nrooooooooooooooaaan.',
      '.nrooocoooooooocooaan.',
      '.nroonnnoooooonnnoaan.',
      '.nrooKwKooooooKwKoaan.',
      'nrooccccooooooccccoaan',
      'nroccccccooooccccwcoan',
      'nrcccccccKK5Kccccwccan',
      'nsscccccccKKcccccccccn',
      'nsscccccccnncccccccccn',
      'nsscccccnnccnncccccccn',
      '.nssscccccccccccccccn.',
      '..nssscccccccccccssn..',
      '....nnnnnnnnnnnnnn....',
    ]),

    armsUp: S([
      '........nnnn.m.nnnn........',
      '.......nccwcnKnccwcn.......',
      '.......nscscnmnscswn.......',
      '.......nsscsnKnsscsn.......',
      '......qwwwq.KmK.qwwwq......',
      '.....qQuuUq.KGK.qQuuUq.....',
      '....qQuuUq...K...qQuuUq....',
      '...qQuuUq.........qQuuUq...',
      '..qQuuUq...........qQuuUq..',
      '.qQuuUq.............qQuuUq.',
      'qQuuUq...............qQuuUq',
      'qQuuUq...............qQuuUq',
      '.qQuuUq.............qQuuUq.',
      '..qQuuUq...........qQuuUq..',
      '...qQuuUq.........qQuuUq...',
    ]),

    torso: S([
      '.qqqqqqqqqqqqqqqq.',
      'qQuuuuuuuuuuuuuuUq',
      'qQuuuUwcGmcwUuuuUq',
      'qQuuuuUwccwUuMmuUq',
      'qQuuuuuUccUuuuuuUq',
      'qQuuuuuuUUuuuuuuUq',
      'qQQuuuuuyuuuuuuuUq',
      '.qQuuuuuuuuuuuuUq.',
      '.qQQuuuuuuuuuuuUq.',
      '.qqqqqqqqqqqqqqqq.',
    ]),

    tieFlap: S([
      '........KmMK',
      '.....KKmmMmK',
      '..KKmmmGGmK.',
      'KKmmGGGKKK..',
      'KmGGKK......',
      '.KK.........',
    ]),

    legsTrail: S([
      '....qQQQqqQuuUq.',
      '...qQQQq.qQuuUq.',
      '..qQQQq..qQuuUq.',
      '.qQQQq..qQuuUq..',
      '.qQQq..qQuuuUq..',
      'qKKKq..qQuuUq...',
      'K4KKq.qKKKKKq...',
      'qKKq..K4KKKKq...',
      '.qq...qqqqqq....',
    ]),

    tail: S([
      '..nnnnn..',
      '.naaaaon.',
      'naoooccon',
      'nooonnccn',
      'nroon..nn',
      'nroon....',
      '.nrron...',
      '..nrroonn',
      '...nnnnn.',
    ]),

    headPush: S([
      '...n..............n...',
      '..non............nan..',
      '..nocn..........ncan..',
      '.noccon.nnnnnn.noccan.',
      '.nocscooaaaaaaoocscan.',
      '.nrooocoooooooocooaan.',
      '.nrooKooooooooooKoaan.',
      '.nroooKKooooooKKooaan.',
      '.nrooKooooooooooKoaan.',
      'nrooccccooooooccccoaan',
      'nroccccccooooccccwcoan',
      'nrcccccccKK5Kccccwccan',
      'nsscccccccKKcccccccccn',
      'nsscccccccnncccccccccn',
      'nsscccccnKKKKncccccccn',
      '.nssccccnKppKnccccccn.',
      '..nssscccnnnnccccssn..',
      '....nnnnnnnnnnnnnn....',
    ]),

    headHit: S([
      '...n..............n...',
      '..non............nan..',
      '..nocn..........ncan..',
      '.noccon.nnnnnn.noccan.',
      '.nocscooaaaaaaoocscan.',
      '.nrooooooooooooooaaan.',
      '.nrooKoKooooooKoKoaan.',
      '.nroooKooooooooKooaan.',
      '.nrooKoKooooooKoKoaan.',
      'nrooccccooooooccccoaan',
      'nroccccccooooccccwcoan',
      'nrcccccccKK5Kccccwccan',
      'nsscccccccKKcccccccccn',
      'nssccccccnnnnccccccccn',
      'nsscccccnKKKKnnccccccn',
      '.nsssccccnnnpppnccccn.',
      '..nssscccccnpppnsssn..',
      '....nnnnnnnnnppnnn....',
      '............nnn.......',
    ]),

    armsFlail: S([
      '.n.n....................................',
      'ncncn...................................',
      'nccccn..................................',
      'nsccccn.................................',
      '.nscccn.................................',
      '..qwwwq.................................',
      '...qQuUq................................',
      '....qQuUq...............................',
      '.....qQuUq..............................',
      '......qQuUq.............................',
      '.......qQuUq............................',
      '........qQuUq...........................',
      '.........qQuUq..........................',
      '..........qQuUq.........................',
      '...........qQuUq........................',
      '............qQuUq.......................',
      '.............qQuUq......................',
      '..............qQuUq.....................',
      '...............qQuUq........qQuUq.......',
      '.............................qQuUq......',
      '..............................qQuUq.....',
      '...............................qqwwwq...',
      '.................................nccccn.',
      '.................................nsccccn',
      '..................................nscscn',
      '...................................n.n.n',
      '........................................',
    ]),

    tieDown: S([
      '...KmK',
      '..KmmK',
      '..KmMK',
      '.KmmGK',
      '.KmGK.',
      'KmGK..',
      'KGK...',
      '.K....',
    ]),

    legsTuck: S([
      '..qQQQqqQuuuUq..',
      '.qQQQQq.qQuuuUq.',
      'qQQQq...qQuuuUq.',
      'qKKKqq..qqKKKKq.',
      'K4KKq...qK4KKKq.',
      '.qqq.....qqqqq..',
    ]),

    legsSplay: S([
      '...qQQQqqQuuUq....',
      '..qQQQq..qQuuUq...',
      '.qQQQq....qQuuUq..',
      'qQQQq......qQuuUq.',
      'qqqq.......qqqqqq.',
      'KKKq........qKKKKq',
      'K4KKq.......qK4KKK',
      '.qqq.........qqqq.',
    ]),

    rotorTilt: S([
      '....................................KKKwK',
      '.................................KKKwwwcK',
      '..............................KKKwwwccccK',
      '...........................KKKwwwcccccc5K',
      '........................KKKwwwcccccc555..',
      '.....................KKKwwwcccccc555KKK..',
      '..................KKKwwwcccccc555KKK.....',
      '...............KKKwwwcccccc555KKK........',
      '............KKKwwwcccccc555KKK...........',
      '.........KKKwwwcccccc555KKK..............',
      '......KKKwwwcccccc555KKK.................',
      '...KKKwwwcccccc555KKK....................',
      '..Kwwwcccccc555KKK.......................',
      'Kwwcccccc555KKK..........................',
      'Kccccc555KKK.............................',
      'Kcc555KKK................................',
      'K55KKK.KGmMK.............................',
      '..K....KGmMK.............................',
    ]),

    stars: S([
      '..y.........w.......',
      '..Y........wYw......',
      'yYwYy.......w....y..',
      '..Y..............Y..',
      '..y............yYwYy',
      '.................Y..',
      '.................y..',
    ]),

    rotor: S([
      '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
      'Kccc5ccccccccwwwwwwwwwwwwwwwwwwwwccc5cccK',
      'Kccc5ccccccccccccccccccccccccccccccc5cccK',
      'Kccc5ccccccccccccccccccccccccccccccc5cccK',
      'K555555555555555555555555555555555555555K',
      '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
      '.....KGmMK...............................',
      '.....KGmMK...............................',
      '.....KGmMK...............................',
      '.....KGmMK...............................',
    ]),
  };

  // Pose = ordered parts (back to front) in pose space. The hub is where the
  // handle meets the shaft: scenes centre the rotor smear on it.
  const POSES = {
    fly: {
      hub: { x: 16, y: -11 },
      parts: [
        ['tail', 2, 22],
        ['legsTrail', 6, 30],
        ['armsUp', 3, -4],
        ['torso', 8, 21],
        ['tieFlap', 6, 24],
        ['headCalm', 6, 5],
        ['rotor', 9, -14],
      ],
    },
    // One tap: he hauls himself up the handle, legs tucked, tie snapped down.
    boost: {
      hub: { x: 16, y: -8 },
      parts: [
        ['tail', 2, 21],
        ['legsTuck', 7, 30],
        ['armsUp', 3, -1],
        ['torso', 8, 21],
        ['tieDown', 12, 23],
        ['headPush', 6, 5],
        ['rotor', 9, -11],
      ],
    },
    // Crash: the tonfa is knocked loose and tumbles away.
    hit: {
      hub: null,
      parts: [
        ['tail', 1, 23],
        ['legsSplay', 6, 30],
        ['armsFlail', -3, 4],
        ['torso', 8, 21],
        ['tieFlap', 13, 24, { flip: true }],
        ['headHit', 6, 5],
        ['rotorTilt', 2, -22],
        ['stars', 1, 0],
      ],
    },
  };

  /** Render a pose into its own raster. Returns { raster, ox, oy, hub }. */
  function renderPose(name) {
    const pose = POSES[name];
    let minX = 0, minY = 0, maxX = 0, maxY = 0;
    pose.parts.forEach(function (p) {
      const spr = PARTS[p[0]];
      minX = Math.min(minX, p[1]); minY = Math.min(minY, p[2]);
      maxX = Math.max(maxX, p[1] + spr.w); maxY = Math.max(maxY, p[2] + spr.h);
    });
    const r = new B.Raster(maxX - minX, maxY - minY);
    pose.parts.forEach(function (p) {
      r.blit(PARTS[p[0]], p[1] - minX, p[2] - minY, p[3]);
    });
    const hub = pose.hub ? { x: pose.hub.x - minX, y: pose.hub.y - minY } : null;
    return { raster: r, ox: -minX, oy: -minY, hub: hub };
  }

  B.ceo = { PARTS: PARTS, POSES: POSES, renderPose: renderPose };
})(window.BATON);
