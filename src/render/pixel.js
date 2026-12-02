// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { SPOTS } from '../data/content.js';
// =============================================================
// ROUGH FISHING ― ドット絵（すべてこのゲームのオリジナル）
// 1文字 = 1ドット。'.' は透明。パレットで色を割り当てる。
// =============================================================

export const PX = (() => {
  // ---------- 共通 ----------
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function toHex([r, g, b]) { return '#' + ((1 << 24) + (Math.round(r) << 16) + (Math.round(g) << 8) + Math.round(b)).toString(16).slice(1); }
  function mix(a, b, t) { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); }
  // 文字列の絵 → canvas
  function sprite(rows, pal, flip = false) {
    const w = Math.max(...rows.map(r => r.length)), h = rows.length;
    const c = canvas(w, h), x = c.getContext('2d');
    rows.forEach((r, y) => {
      for (let i = 0; i < w; i++) {
        const ch = r[flip ? w - 1 - i : i] || '.';
        if (ch === '.' || !pal[ch]) continue;
        x.fillStyle = pal[ch]; x.fillRect(i, y, 1, 1);
      }
    });
    return c;
  }
  // 疑似乱数（同じ場所は毎回同じ模様）
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function px(c, x, y, col) { c.fillStyle = col; c.fillRect(x, y, 1, 1); }
  // 2x2 ディザ
  const dither = (x, y) => ((x + y) & 1) === 0;

  // =============================================================
  // マップタイル（16x16）
  // =============================================================
  const T = {};
  function tileGrass(seed, flowers) {
    const c = canvas(16, 16), x = c.getContext('2d'), r = rng(seed * 7919 + 13);
    x.fillStyle = '#5aae3e'; x.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 14; i++) px(x, (r() * 16) | 0, (r() * 16) | 0, r() < .5 ? '#4f9e36' : '#66ba48');
    // 草むら（ハの字）
    const n = 2 + ((r() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const gx = 2 + ((r() * 12) | 0), gy = 3 + ((r() * 11) | 0);
      px(x, gx, gy, '#3c862a'); px(x, gx - 1, gy + 1, '#3c862a'); px(x, gx + 1, gy + 1, '#3c862a');
      px(x, gx, gy - 1, '#82cc5c');
    }
    if (flowers) {
      const cols = [['#ffffff', '#f8d040'], ['#ffd8e8', '#f07898'], ['#fff6a0', '#f0a030']];
      for (let i = 0; i < 3; i++) {
        const fx = 2 + ((r() * 11) | 0), fy = 2 + ((r() * 11) | 0), [p, cc] = cols[i % 3];
        px(x, fx, fy - 1, p); px(x, fx - 1, fy, p); px(x, fx + 1, fy, p); px(x, fx, fy + 1, p); px(x, fx, fy, cc);
        px(x, fx + 1, fy + 2, '#3c862a');
      }
    }
    return c;
  }
  function tileNoise(base, dark, light, seed, n = 18) {
    const c = canvas(16, 16), x = c.getContext('2d'), r = rng(seed);
    x.fillStyle = base; x.fillRect(0, 0, 16, 16);
    for (let i = 0; i < n; i++) px(x, (r() * 16) | 0, (r() * 16) | 0, dark);
    for (let i = 0; i < n / 2; i++) px(x, (r() * 16) | 0, (r() * 16) | 0, light);
    return c;
  }
  function tilePath(seed) {
    const c = tileNoise('#cfa86c', '#b48c54', '#e2c592', seed, 10), x = c.getContext('2d'), r = rng(seed + 5);
    for (let i = 0; i < 3; i++) { const gx = 1 + ((r() * 13) | 0), gy = 1 + ((r() * 13) | 0); px(x, gx, gy, '#9c7646'); px(x, gx + 1, gy, '#9c7646'); px(x, gx, gy - 1, '#ecd4a6'); }
    return c;
  }
  const WAVE = [
    'BBBBBBBBBBBBBBBB', 'BBwwBBBBBBBBBBBB', 'BwBBwBBBBBBBwwBB', 'BBBBBBBBBBBwBBwB',
    'BBBBBBBbBBBBBBBB', 'BBBBBBwwBBBBBBBB', 'BBBBBwBBwBBBbBBB', 'BBBBBBBBBBBBBBBB',
    'BBbBBBBBBBBBBBBB', 'BBBBBBBBBBBwwBBB', 'BwwBBBBBBBwBBwBB', 'wBBwBBBBBBBBBBBB',
    'BBBBBBBBbBBBBBBB', 'BBBBBwwBBBBBBBBB', 'BBBBwBBwBBBBBBbB', 'BBBBBBBBBBBBBBBB',
  ];
  const shiftRows = (rows, n) => rows.map(r => r.slice(n) + r.slice(0, n));
  const WATER_PAL = { B: '#3a80d0', b: '#2f6ebc', w: '#a4d6f8' };
  const DEEP_PAL = { B: '#23569e', b: '#1c4888', w: '#5c94d4' };

  const TREE = [
    '.....KKKKKK.....', '...KKLLGGGGKK...', '..KLLLLGGGGGGK..', '.KLLLGGGGGGGDGK.',
    '.KLLGGGGGGGDGDK.', 'KGLGGGGGGGGGDDGK', 'KGGGGGGGGGGDGDDK', 'KGGGGGGGGGDGDDDK',
    'KDGGGGGGGDDDDDDK', '.KDGDGGDDDDDDDK.', '.KDDDDDDDDDDDDK.', '..KKDDDDDDDDKK..',
    '....KKKTtKKK....', '......KTtK......', '.....KKTttK.....', '.....KKKKKK.....',
  ];
  const TREE_PAL = { K: '#1b3a20', D: '#2a6a30', G: '#3d9140', L: '#72c458', T: '#80532a', t: '#523419' };
  const MOUNT = [
    '.......KK.......', '......KWWK......', '.....KWWwwK.....', '....KWWWwwbK....',
    '....KLWWbwbK....', '...KLLBBbbbbK...', '...KLLBBBbbbK...', '..KLLBBBBBbbbK..',
    '..KLBBBBBBBbbK..', '.KLLBBBBBBBbbbK.', '.KLBBBBBBBBBbbK.', 'KLLBBBBBBBBBbbbK',
    'KLBBBBBBBBBBBbbK', 'KLBBBBBBBBBBBbbK', 'KKKKKKKKKKKKKKKK', '................',
  ];
  const MOUNT_PAL = { K: '#3b2e24', L: '#c69c6c', B: '#9b7550', b: '#6c4e33', W: '#f6f6f2', w: '#c2ccd6' };
  const ROCK = [
    '................', '................', '.....KKKKK......', '...KKGLLLGKK....',
    '..KGGGLLLLGGK...', '.KDGGGGLLGGGGK..', '.KDGGGGGGGGGGK..', 'KDDGGGGGGGGGGGK.',
    'KDDDGGGGGGGGGDK.', 'KDDDDGGGGGGGDDK.', 'KDDDDDDGGGGDDDK.', '.KDDDDDDDDDDDK..',
    '..KKKDDDDDDKK...', '.....KKKKKK.....', '................', '................',
  ];
  const ROCK_PAL = { K: '#2c3036', L: '#d0d4d8', G: '#8d9399', D: '#5e646b' };
  const DOOR = [
    'pppppppppppppppp', 'PPPPKKKKKKKKPPPP', 'PPPKDDDDDDDDKPPP', 'PPPKDdDDDDdDKPPP',
    'PPPKDdDDDDdDKPPP', 'PPPKDdDDDDdDKPPP', 'PPPKDDDDDDDDKPPP', 'PPPKDdDDDDdDKPPP',
    'PPPKDdDDDYdDKPPP', 'PPPKDdDDDDdDKPPP', 'PPPKDdDDDDdDKPPP', 'PPPKDDDDDDDDKPPP',
    'PPPKDdDDDDdDKPPP', 'PPPKDdDDDDdDKPPP', 'PPPKDdDDDDdDKPPP', 'KKKKKKKKKKKKKKKK',
  ];
  const WALL_WIN = [
    'pppppppppppppppp', 'PPPPPPPPPPPPPPPP', 'PPPPPPPPPPPPPPPP', 'PPPFFFFFFFFFFPPP',
    'PPPFbbBBFbbBBFPP', 'PPPFbBBBFbBBBFPP', 'PPPFBBBBFBBBBFPP', 'PPPFFFFFFFFFFFPP',
    'PPPFBBBBFBBBBFPP', 'PPPFBBBBFBBBBFPP', 'PPPFFFFFFFFFFFPP', 'PPPPPPPPPPPPPPPP',
    'pPPPPPPPPPPPPPPp', 'pPPPPPPPPPPPPPPp', 'pppppppppppppppp', 'KKKKKKKKKKKKKKKK',
  ];
  const HOUSE_PAL = { P: '#f0e2be', p: '#d0bb8e', F: '#6e4626', B: '#4a8ccc', b: '#aedcf8', K: '#3a2818', D: '#8c5c2c', d: '#5e3a18', Y: '#f6cc44' };
  function tileWallPlain() {
    const c = canvas(16, 16), x = c.getContext('2d');
    x.fillStyle = '#f0e2be'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#d0bb8e'; x.fillRect(0, 0, 16, 1); x.fillRect(0, 14, 16, 1);
    for (let y = 2; y < 14; y++) for (let i = 0; i < 16; i++) if (dither(i, y) && (y === 7 || y === 8)) px(x, i, y, '#e2d0a6');
    x.fillStyle = '#7a5030'; x.fillRect(7, 1, 2, 13);
    x.fillStyle = '#3a2818'; x.fillRect(0, 15, 16, 1);
    return c;
  }
  function tileRoof(kind) { // kind: 'top' 'mid' 'eave'
    const c = canvas(16, 16), x = c.getContext('2d');
    x.fillStyle = '#c4553c'; x.fillRect(0, 0, 16, 16);
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4, off = (row & 1) * 2;
      for (let i = 0; i < 16; i++) {
        px(x, i, y0, '#e8835e');
        px(x, i, y0 + 3, '#8c3626');
        if ((i + off) % 4 === 0) { px(x, i, y0 + 1, '#8c3626'); px(x, i, y0 + 2, '#8c3626'); }
      }
    }
    if (kind === 'top') { x.fillStyle = '#6a281a'; x.fillRect(0, 0, 16, 2); x.fillStyle = '#9a4430'; x.fillRect(0, 2, 16, 1); }
    if (kind === 'eave') { x.fillStyle = '#5a2216'; x.fillRect(0, 13, 16, 2); x.fillStyle = '#2a120a'; x.fillRect(0, 15, 16, 1); }
    return c;
  }
  function tileBridge() {
    const c = canvas(16, 16), x = c.getContext('2d');
    x.fillStyle = '#b8824a'; x.fillRect(0, 2, 16, 12);
    for (let i = 0; i < 16; i++) { if (i % 4 === 3) { x.fillStyle = '#6e4a24'; x.fillRect(i, 2, 1, 12); } if (i % 4 === 0) { x.fillStyle = '#d8a468'; x.fillRect(i, 2, 1, 12); } }
    x.fillStyle = '#3a2412'; x.fillRect(0, 0, 16, 1); x.fillRect(0, 15, 16, 1);
    x.fillStyle = '#8a5a2c'; x.fillRect(0, 1, 16, 1); x.fillRect(0, 14, 16, 1);
    return c;
  }
  function tilePier() {
    const c = canvas(16, 16), x = c.getContext('2d');
    x.fillStyle = '#3a2412'; x.fillRect(1, 0, 14, 16);
    x.fillStyle = '#b8824a'; x.fillRect(2, 0, 12, 16);
    for (let y = 0; y < 16; y++) { if (y % 4 === 3) { x.fillStyle = '#6e4a24'; x.fillRect(2, y, 12, 1); } if (y % 4 === 0) { x.fillStyle = '#d8a468'; x.fillRect(2, y, 12, 1); } }
    x.fillStyle = '#5a3a1a'; x.fillRect(1, 6, 2, 3); x.fillRect(13, 6, 2, 3);
    return c;
  }

  function buildTiles() {
    for (let v = 0; v < 4; v++) { T['grass' + v] = tileGrass(v + 1, false); T['flower' + v] = tileGrass(v + 31, true); }
    for (let v = 0; v < 3; v++) { T['sand' + v] = tileNoise('#e8d096', '#cdb276', '#f6e8be', v * 31 + 7, 14); T['path' + v] = tilePath(v * 17 + 3); }
    T.water0 = sprite(WAVE, WATER_PAL); T.water1 = sprite(shiftRows(WAVE, 2), WATER_PAL);
    T.deep0 = sprite(WAVE, DEEP_PAL); T.deep1 = sprite(shiftRows(WAVE, 2), DEEP_PAL);
    T.tree = sprite(TREE, TREE_PAL); T.mount = sprite(MOUNT, MOUNT_PAL); T.rock = sprite(ROCK, ROCK_PAL);
    T.door = sprite(DOOR, HOUSE_PAL); T.wallWin = sprite(WALL_WIN, HOUSE_PAL); T.wall = tileWallPlain();
    T.roofTop = tileRoof('top'); T.roofMid = tileRoof('mid'); T.roofEave = tileRoof('eave');
    T.bridge = tileBridge(); T.pier = tilePier();
  }

  // =============================================================
  // 人物（16x16、4方向×2コマ）
  // =============================================================
  const HEAD_DOWN = [
    '................', '.....KKKKKK.....', '....KAAAAAAK....', '...KAAaaaaAAK...',
    '..KKKKKKKKKKKK..', '...KSSSSSSSSK...', '...KSKSSSSKSK...', '...KSSSSSSSSK...',
    '....KKsSSsKK....',
  ];
  const BODY_DOWN = ['...KCCKKKKCCK...', '..KCCCCCCCCCCK..', '..KSKCCCCCCKSK..', '..KKKCccccCKKK..'];
  const HEAD_UP = [
    '................', '.....KKKKKK.....', '....KAAAAAAK....', '...KAAAAAAAAK...',
    '..KKKKKKKKKKKK..', '...KHHHHHHHHK...', '...KHHHHHHHHK...', '...KHHHHHHHHK...',
    '....KKHHHHKK....',
  ];
  const HEAD_LEFT = [
    '................', '......KKKKK.....', '.....KAAAAAK....', '....KAAaaaaAK...',
    '..KKKKKKKKKKK...', '....KSSSHHHHK...', '....KSKSSHHHK...', '....KSSSSHHHK...',
    '.....KKsSSKK....',
  ];
  const BODY_LEFT = ['.....KCCCCK.....', '....KCCCCCCK....', '....KCSSCCCK....', '....KCccccCK....'];
  const LEGS_FB = [['....KPPKKPPK....', '....KBBKKBBK....', '.....KK..KK.....'], ['....KPPKKPPK....', '....KBBK.KPK....', '.....KK..KBBK...']];
  const LEGS_SIDE = [['.....KPPPPK.....', '.....KBBKBBK....', '......KK.KK.....'], ['.....KPPPPK.....', '....KBBK.KBK....', '....KK....KK....']];
  const LOOKS = {
    hero:    { A: '#3f7a4e', a: '#2b5a38', H: '#5a3a1e', C: '#e07c34', c: '#b0581e', P: '#34405a', B: '#5a3a20' },
    elder:   { A: '#ececec', a: '#bcbcbc', H: '#e4e4e4', C: '#6a5a9a', c: '#4a3c78', P: '#4a3f5a', B: '#4a3020' },
    girl:    { A: '#8a4a22', a: '#663414', H: '#8a4a22', C: '#e8648a', c: '#b84668', P: '#e8648a', B: '#7a3a2a' },
    boy:     { A: '#3a6ad0', a: '#2848a0', H: '#3a2a1a', C: '#f0c040', c: '#c09020', P: '#3a4a6a', B: '#5a3a20' },
    woman:   { A: '#3a2a1a', a: '#2a1a0a', H: '#3a2a1a', C: '#4aa07a', c: '#2f7a58', P: '#4aa07a', B: '#5a3a20' },
    guard:   { A: '#a4aab4', a: '#6a7078', H: '#6a7078', C: '#4a5a9a', c: '#33407a', P: '#2f3448', B: '#2a2a30' },
    captain: { A: '#f4f4f4', a: '#c8c8c8', H: '#dddddd', C: '#1f3a6a', c: '#142848', P: '#1f2a44', B: '#1a1a1a' },
  };
  const BASE_PAL = { K: '#1c1a24', S: '#f6c79c', s: '#d89a6a' };
  const people = {};
  function buildPeople() {
    for (const [name, col] of Object.entries(LOOKS)) {
      const pal = Object.assign({}, BASE_PAL, col);
      const set = {};
      for (let f = 0; f < 2; f++) {
        set['down' + f] = sprite([...HEAD_DOWN, ...BODY_DOWN, ...LEGS_FB[f]], pal);
        set['up' + f] = sprite([...HEAD_UP, ...BODY_DOWN.map(r => r.replace(/S/g, 'C')), ...LEGS_FB[f]], pal);
        set['left' + f] = sprite([...HEAD_LEFT, ...BODY_LEFT, ...LEGS_SIDE[f]], pal);
        set['right' + f] = sprite([...HEAD_LEFT, ...BODY_LEFT, ...LEGS_SIDE[f]], pal, true);
      }
      people[name] = set;
    }
  }

  // 小物
  const SHADOW_FISH = [
    '....KKKKK.......', '..KKKKKKKKK..KK.', '.KKKKKKKKKKKKKK.', 'KKKKKKKKKKKKKK..',
    '.KKKKKKKKKKKKKK.', '..KKKKKKKKK..KK.', '....KKKKK.......',
  ];
  const BALLOON = [
    '.KKKKKKKK.', 'KWWWWWWWWK', 'KWWWRRWWWK', 'KWWWRRWWWK', 'KWWWRRWWWK', 'KWWWRRWWWK',
    'KWWWWWWWWK', 'KWWWRRWWWK', 'KWWWWWWWWK', '.KKKKKWKK.', '.....KWK..', '......K...',
  ];
  const BOBBER = ['.KK.', 'KRRK', 'KWWK', '.KK.'];
  const misc = {};
  function buildMisc() {
    misc.shadow = sprite(SHADOW_FISH, { K: '#0c1a2c' });
    misc.balloon = sprite(BALLOON, { K: '#1c1a24', W: '#ffffff', R: '#e8402a' });
    misc.bobber = sprite(BOBBER, { K: '#1c1a24', R: '#e8402a', W: '#ffffff' });
  }

  // =============================================================
  // 魚（体型・ヒレ・模様を魚ごとに指定して描く）
  // =============================================================
  // pat: 模様  fin: ヒレの色  tail: 尾の形  dorsal: 背ビレ  eye: 目の大きさ補正
  const FISH_STYLE = {
    oikawa:    { pat: 'bars', patCol: '#3e9e9a', fin: '#e8806a' },
    kawamutsu: { pat: 'stripe', patCol: '#28304a', fin: '#e0a050' },
    ugui:      { pat: 'redlines', patCol: '#e05a3a', fin: '#c87a5a' },
    nijimasu:  { pat: 'rainbow', patCol: '#e87898', dots: '#2a2a32', fin: '#b88aa0' },
    b_koi:     { pat: 'scales', patCol: '#fff0a0', fin: '#e8a830', whisker: true, eye: 1 },
    gill:      { pat: 'gill', patCol: '#4c6a44', fin: '#6a8a5a', dorsal: 'spiny' },
    namazu:    { pat: 'mottle', patCol: '#3a382c', fin: '#4e4a3a', tail: 'round', dorsal: 'small', whisker: true, flatHead: true },
    bass:      { pat: 'zigzag', patCol: '#2e4826', fin: '#6a8a50', dorsal: 'spiny', bigMouth: true },
    raigyo:    { pat: 'blotch', patCol: '#24301c', fin: '#3e4a2e', tail: 'round', dorsal: 'long' },
    b_namazu:  { pat: 'mottle', patCol: '#1c1a12', fin: '#2e2a1e', tail: 'round', dorsal: 'small', whisker: true, flatHead: true, eye: 1 },
    amago:     { pat: 'parr', patCol: '#5a5a7a', dots: '#e0442a', fin: '#c8a070' },
    yamame:    { pat: 'parr', patCol: '#4a5070', fin: '#b0a888' },
    iwana:     { pat: 'lightspots', patCol: '#f4ecc8', fin: '#c87a3a' },
    sakuramasu:{ pat: 'blush', patCol: '#e8a0b4', dots: '#3a3a48', fin: '#b8a0a8' },
    b_iwana:   { pat: 'lightspots', patCol: '#ffffff', fin: '#d8d0c0', whisker: true, eye: 1 },
    aji:       { pat: 'scute', patCol: '#c8b050', fin: '#d8c878', tail: 'deep' },
    mebaru:    { pat: 'bars', patCol: '#4a3a2c', fin: '#5a4a3a', dorsal: 'spiny', eye: 2 },
    kurodai:   { pat: 'bars', patCol: '#3a3e44', fin: '#3a3e44', dorsal: 'spiny' },
    seabass:   { pat: 'none', fin: '#8a98a4', dorsal: 'spiny', bigMouth: true },
    b_seabass: { pat: 'scars', patCol: '#e8eef2', fin: '#5a6a78', dorsal: 'spiny', bigMouth: true, eye: 1 },
    kasago:    { pat: 'mottle', patCol: '#f4e0c8', fin: '#c0402a', dorsal: 'tall', tail: 'round', eye: 1 },
    ishidai:   { pat: 'bold', patCol: '#22242a', fin: '#5a5e66', dorsal: 'spiny' },
    hirasuzuki:{ pat: 'none', fin: '#9aa6b0', dorsal: 'spiny', bigMouth: true },
    buri:      { pat: 'yellow', patCol: '#f0d040', fin: '#d8c060', tail: 'deep' },
    b_hiramasa:{ pat: 'yellow', patCol: '#fff080', fin: '#f0c840', tail: 'deep', eye: 1 },
    shiira:    { pat: 'bluedots', patCol: '#3a8ad8', fin: '#4aa0d8', dorsal: 'long', bigHead: true },
    katsuo:    { pat: 'bellylines', patCol: '#3a4a6a', fin: '#2a3a58', tail: 'deep', finlets: true },
    gt:        { pat: 'none', fin: '#4a5660', tail: 'deep', bigHead: true },
    maguro:    { pat: 'none', fin: '#1e2a40', tail: 'deep', finlets: true },
    b_kajiki:  { pat: 'marlin', patCol: '#8ad0ff', fin: '#1e4a88', tail: 'deep', dorsal: 'sail', eye: 1 },
    // レア魚
    ginmekki:  { metal: 'silver' },
    mirroraji: { metal: 'silver', tail: 'deep' },
    platinadai:{ metal: 'silver', dorsal: 'spiny' },
    goldfin:   { metal: 'gold', tail: 'deep' },
  };
  const SHAPE_H = { slim: .30, normal: .38, fat: .48, round: .62, long: .24, sword: .30 };

  function fishPalette(f, st) {
    if (st.metal === 'silver') return { K: '#2e3a4c', D: '#7c8ca4', M: '#b8c6d8', L: '#e2eaf4', W: '#ffffff', H: '#ffffff', F: '#9aaac0', f: '#d4dcea', P: '#ffffff', E: '#101018' };
    if (st.metal === 'gold') return { K: '#4a2e06', D: '#b07a18', M: '#e4b640', L: '#f8dc80', W: '#fff6cc', H: '#ffffff', F: '#d09a28', f: '#f8d870', P: '#ffffff', E: '#101018' };
    const c = f.color;
    return {
      K: mix(c, '#0a0e18', .72), D: mix(c, '#101420', .32), M: c, L: mix(c, '#ffffff', .32),
      W: mix(mix(c, '#ffffff', .68), '#fff4e0', .3), H: mix(c, '#ffffff', .62),
      F: st.fin || mix(c, '#202020', .2), f: mix(st.fin || c, '#ffffff', .3), P: st.patCol || '#000', E: '#101018',
      Q: st.dots || '#000',
    };
  }

  const fishCache = {};
  function fish(f) {
    if (fishCache[f.id]) return fishCache[f.id];
    const st = FISH_STYLE[f.id] || {};
    const avg = (f.size[0] + f.size[1]) / 2;
    let L = Math.round(22 + Math.log2(avg / 10) * 10);
    L = Math.max(22, Math.min(60, L));
    if (f.boss) L = Math.round(L * 1.32);
    if (st.metal) L = Math.max(26, Math.min(38, L));
    const hr = SHAPE_H[f.shape] || .36;
    const bl = Math.round(L * .78), tl = L - bl;
    const Hb = Math.max(8, Math.round(bl * hr));
    const bill = f.shape === 'sword' ? Math.round(L * .34) : 0;
    const finTop = st.dorsal === 'sail' ? Math.round(Hb * .9) : st.dorsal === 'tall' ? 7 : 5;
    const W = bill + L + 4, H = Hb + finTop + 6;
    const ox = bill + 2, cy = finTop + 2 + Math.floor(Hb / 2);
    const G = [...Array(H)].map(() => Array(W).fill(null));
    const V = [...Array(H)].map(() => Array(W).fill(0)); // 体の上下位置 -1..1
    const set = (x, y, k, v) => { if (x >= 0 && y >= 0 && x < W && y < H) { G[y][x] = k; if (v !== undefined) V[y][x] = v; } };
    const get = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? G[y][x] : null;
    const r0 = Hb / 2;
    const headK = st.flatHead ? .22 : st.bigHead ? .42 : .3;
    const hh = t => {
      if (t < headK) { const k = Math.sqrt(t / headK); return r0 * (st.bigHead ? .55 + .45 * k : .18 + .82 * k); }
      return r0 * (1 - Math.pow((t - headK) / (1 - headK), 1.7) * .66);
    };
    // 尾ビレ
    for (let x = bl - 2; x < bl + tl; x++) {
      const u = Math.max(0, (x - bl + 2) / (tl + 2));
      for (let y = 0; y < H; y++) {
        const dy = Math.abs(y - cy + .5);
        let spread, notch = 0;
        if (st.tail === 'round') { if (u > .85) continue; spread = r0 * (.3 + Math.sin(u / .85 * Math.PI * .85) * .42); }
        else { spread = r0 * (.3 + u * (st.tail === 'deep' ? 1.35 : 1.05)); notch = u > .4 ? (u - .4) / .6 * spread * (st.tail === 'deep' ? .82 : .62) : 0; }
        if (dy <= spread && dy >= notch) set(x, y, (Math.round(dy) % 2 === 1 && u > .25) ? 'f' : 'F');
      }
    }
    // 背ビレ
    const top = x => cy - hh((x + .5) / bl);
    const dorsal = (a, b, hmax, shape) => {
      for (let x = Math.round(bl * a); x <= Math.round(bl * b); x++) {
        const v = (x - bl * a) / (bl * (b - a));
        const h = shape === 'flat' ? hmax : shape === 'sail' ? hmax * Math.sin(Math.min(1, v * 1.4) * Math.PI * .5) * (1 - v * .4) : hmax * (1 - v * .75);
        const ty = Math.floor(top(x));
        for (let k = 0; k < Math.round(h); k++) set(ox + x, ty - k, (x & 1) ? 'f' : 'F');
      }
    };
    if (st.dorsal === 'long') dorsal(.22, .92, 3, 'flat');
    else if (st.dorsal === 'small') dorsal(.4, .5, 2, 'tri');
    else if (st.dorsal === 'sail') dorsal(.18, .7, finTop, 'sail');
    else if (st.dorsal === 'tall') dorsal(.24, .7, 6, 'tri');
    else if (st.dorsal === 'spiny') { dorsal(.26, .5, 5, 'tri'); dorsal(.52, .7, 3, 'flat'); }
    else dorsal(.3, .62, 4, 'tri');
    // 腹ビレ・尻ビレ
    const bot = x => cy + hh((x + .5) / bl);
    for (let x = Math.round(bl * .58); x <= Math.round(bl * .74); x++) { const by = Math.ceil(bot(x)); set(ox + x, by, 'F'); if (x < bl * .68) set(ox + x, by + 1, 'F'); }
    for (let x = Math.round(bl * .3); x <= Math.round(bl * .38); x++) set(ox + x, Math.ceil(bot(x)), 'F');
    // 胴体（陰影つき）
    for (let x = 0; x < bl; x++) {
      const t = (x + .5) / bl, h = hh(t);
      for (let y = 0; y < H; y++) {
        const dy = y - cy + .5;
        if (Math.abs(dy) > h) continue;
        const v = dy / h;
        let k;
        if (v < -.4) k = 'D'; else if (v < .22) k = 'M'; else if (v < .58) k = 'L'; else k = 'W';
        // 境目はディザでなじませる
        if (Math.abs(v + .4) < .1 && dither(x, y)) k = 'D';
        if (Math.abs(v - .22) < .09 && dither(x, y)) k = 'L';
        if (Math.abs(v - .58) < .09 && dither(x, y)) k = 'W';
        if (v > -.74 && v < -.56 && t > .14 && t < .62 && (x % 3) !== 0) k = 'H';   // 背中のツヤ
        set(ox + x, y, k, v);
      }
    }
    // 模様
    const body = (x, y) => { const k = get(x, y); return k && 'DMLWH'.includes(k); };
    const each = fn => { for (let x = 0; x < bl; x++) for (let y = 0; y < H; y++) if (body(ox + x, y)) fn(ox + x, y, x / bl, V[y][ox + x]); };
    const P = st.pat || 'none';
    if (P === 'bars') each((x, y, t, v) => { if (t > .26 && t < .9 && v > -.8 && v < .45 && Math.floor(t * 14) % 2 === 0 && dither(x, y) | (v < 0)) set(x, y, 'P'); });
    if (P === 'bold') each((x, y, t, v) => { if (t > .14 && t < .92 && Math.floor(t * 15) % 2 === 1) set(x, y, 'P'); });
    if (P === 'stripe') each((x, y, t, v) => { if (t > .2 && v > -.12 && v < .16) set(x, y, 'P'); });
    if (P === 'redlines') each((x, y, t, v) => { if (t > .24 && (Math.abs(v - .02) < .07 || Math.abs(v - .42) < .07)) set(x, y, 'P'); });
    if (P === 'rainbow') each((x, y, t, v) => { if (t > .22 && v > -.14 && v < .2) set(x, y, dither(x, y) ? 'P' : 'L'); if (v < -.3 && (x * 7 + y * 3) % 11 === 0) set(x, y, 'Q'); });
    if (P === 'scales') each((x, y, t, v) => { if (t > .25 && v > -.7 && v < .6 && ((x + (y % 4 < 2 ? 0 : 2)) % 4 === 0) && y % 2 === 0) set(x, y, 'P'); });
    if (P === 'gill') each((x, y, t, v) => { if (t > .3 && Math.floor(t * 10) % 2 === 0 && dither(x, y) && v < .5) set(x, y, 'P'); });
    if (P === 'mottle') { const r = rng(f.id.length * 97); each((x, y, t, v) => { if (t > .1 && v < .55 && r() < .22) set(x, y, 'P'); }); }
    if (P === 'zigzag') each((x, y, t, v) => { if (t > .24 && t < .94 && Math.abs(v - Math.sin(t * 22) * .12) < .1) set(x, y, 'P'); });
    if (P === 'blotch') each((x, y, t, v) => { const b = Math.sin(t * 26) > .3; if (t > .2 && b && (Math.abs(v + .35) < .2 || Math.abs(v - .2) < .18)) set(x, y, 'P'); });
    if (P === 'parr') each((x, y, t, v) => { const b = Math.sin(t * 30) > .45; if (t > .24 && t < .92 && b && Math.abs(v) < .3) set(x, y, 'P'); if (st.dots && v < .2 && (x * 5 + y * 7) % 13 === 0) set(x, y, 'Q'); });
    if (P === 'lightspots') each((x, y, t, v) => { if (t > .2 && v < .3 && (x * 5 + y * 9) % 9 === 0) set(x, y, 'P'); });
    if (P === 'blush') each((x, y, t, v) => { if (t > .25 && v > -.2 && v < .3 && dither(x, y)) set(x, y, 'P'); if (v < -.4 && (x * 3 + y * 5) % 9 === 0) set(x, y, 'Q'); });
    if (P === 'scute') each((x, y, t, v) => { if (t > .5 && Math.abs(v) < .1) set(x, y, dither(x, y) ? 'P' : 'D'); if (v > .2 && v < .4 && dither(x, y)) set(x, y, 'P'); });
    if (P === 'yellow') each((x, y, t, v) => { if (t > .15 && Math.abs(v - .02) < .11) set(x, y, 'P'); });
    if (P === 'bluedots') each((x, y, t, v) => { if (v < .4 && (x * 5 + y * 11) % 10 === 0) set(x, y, 'P'); });
    if (P === 'bellylines') each((x, y, t, v) => { if (t > .3 && v > .1 && Math.round(v * 12) % 3 === 0) set(x, y, 'P'); });
    if (P === 'marlin') each((x, y, t, v) => { if (t > .2 && t < .9 && v > -.6 && v < .4 && Math.floor(t * 18) % 3 === 0) set(x, y, 'P'); });
    if (P === 'scars') each((x, y, t, v) => { if ((t > .4 && t < .46 && v < .2) || (t > .6 && t < .64 && v > -.5 && v < .1) || (Math.abs(v + .2 - (t - .5) * 1.6) < .06 && t > .5 && t < .7)) set(x, y, 'P'); });
    // エラぶた
    const gx = Math.round(bl * (st.bigHead ? .3 : .24));
    for (let y = 0; y < H; y++) {
      if (!body(ox + gx, y)) continue;
      const v = V[y][ox + gx];
      if (Math.abs(v) < .72) set(ox + gx + (Math.abs(v) > .45 ? -1 : 0), y, 'D');
    }
    if (st.dorsal !== undefined || true) {   // 胸ビレ
      const px0 = ox + gx + 2, py0 = cy + 1;
      [[0, 0], [1, 0], [2, 0], [1, 1], [2, 1], [3, 1]].forEach(([a, b]) => { if (body(px0 + a, py0 + b)) set(px0 + a, py0 + b, 'F'); });
    }
    // 目
    const es = Math.max(0, (L >= 30 ? 1 : 0) + (st.eye || 0) + (f.boss ? 1 : 0));
    const ex = ox + Math.max(2, Math.round(bl * (st.bigHead ? .16 : .11))), ey = cy - Math.max(1, Math.round(Hb * .16));
    for (let a = 0; a <= es + 1; a++) for (let b = 0; b <= es + 1; b++) set(ex + a, ey + b, 'W');
    for (let a = 0; a <= Math.max(0, es); a++) for (let b = 0; b <= Math.max(0, es); b++) set(ex + a, ey + b + (es > 0 ? 1 : 0), 'E');
    set(ex + es + 1, ey, 'H');
    // 口
    const mw = st.bigMouth ? 3 : 2;
    for (let a = 0; a < mw; a++) set(ox + a, cy + 1, 'K');
    // ヒゲ
    if (st.whisker) for (let i = 1; i <= Math.round(Hb * .45); i++) { set(ox - i, cy + 1 + Math.floor(i / 2), 'K'); set(ox + 1 - i, cy + 3 + Math.floor(i / 3), 'K'); }
    // 角（カジキ）
    if (bill) for (let i = 1; i <= bill; i++) { set(ox - i, cy, 'D'); if (i < bill * .6) set(ox - i, cy - 1, 'M'); }
    // 小離鰭（カツオ・マグロ）
    if (st.finlets) for (let x = Math.round(bl * .72); x < bl - 1; x += 2) { set(ox + x, Math.floor(top(x)) - 1, 'P2'); set(ox + x, Math.ceil(bot(x)) + 1, 'P2'); }
    // メタルの照り
    if (st.metal) each((x, y, t, v) => { if (Math.abs(v + (t - .5) * 1.2) < .08 && t > .2 && t < .8) set(x, y, 'H'); });
    // 輪郭線
    const out = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (G[y][x]) continue;
      if (get(x - 1, y) || get(x + 1, y) || get(x, y - 1) || get(x, y + 1)) out.push([x, y]);
    }
    out.forEach(([x, y]) => { G[y][x] = 'K'; });
    // 描く
    const pal = fishPalette(f, st); pal.P2 = '#f0d040';
    const c = canvas(W, H), cx = c.getContext('2d');
    const wc = canvas(W, H), wx = wc.getContext('2d'); wx.fillStyle = '#ffffff';
    const sc = canvas(W, H), sx = sc.getContext('2d'); sx.fillStyle = '#1c3048';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = G[y][x]; if (!k) continue;
      cx.fillStyle = pal[k] || '#ff00ff'; cx.fillRect(x, y, 1, 1);
      wx.fillRect(x, y, 1, 1); sx.fillRect(x, y, 1, 1);
    }
    const res = { img: c, white: wc, sil: sc, w: W, h: H, mouthX: ox - 1, mouthY: cy + 1, cy };
    fishCache[f.id] = res;
    return res;
  }
  // 拡大した画像（図鑑などの <img> 用）
  const urlCache = {};
  function fishURL(f, k = 4, sil = false) {
    const key = f.id + k + sil;
    if (urlCache[key]) return urlCache[key];
    const s = fish(f), src = sil ? s.sil : s.img;
    const c = canvas(s.w * k, s.h * k), x = c.getContext('2d');
    x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, s.w * k, s.h * k);
    return (urlCache[key] = c.toDataURL());
  }

  // =============================================================
  // 戦闘：釣り人（右向き）
  // =============================================================
  const ANGLER = [
    '.......KKKKK........', '......KAAAAAK.......', '.....KAAaaaAAK......', '.....KKKKKKKKKKK....',
    '......KHHSSSSK......', '......KHSSSKSK......', '......KHSSSSSK......', '.......KHsSSsK......',
    '........KKKKK.......', '......KKCCCCKK......', '.....KCCCCCCCCK.....', '.....KCCCCCCCSSK....',
    '....KCCCCCCKSSSSK...', '....KCCcCCCCKKKK....', '....KCCcCCCCK.......', '....KCCcCCCCK.......',
    '.....KCccccCK.......', '.....KPPPPPPK.......', '.....KPPPPPPK.......', '.....KPPKKPPK.......',
    '.....KPPK.KPPK......', '.....KPPK.KPPK......', '.....KPPK..KPPK.....', '....KBBBK..KBBBK....',
    '....KKKKK..KKKKK....',
  ];
  let angler = null;

  // =============================================================
  // 戦闘背景（160x120）
  // =============================================================
  const BW = 160, BH = 120, SURF = 50;
  const SKY = {
    stream: ['#8cc8ee', '#b4dcf4', '#dcf0f4'], pond: ['#94c4e0', '#b8d8d8', '#d8e8c8'],
    valley: ['#a4b8cc', '#c4d0dc', '#e4eaf0'], harbor: ['#e89860', '#f4bc7c', '#fce0b0'],
    rocks: ['#58688a', '#7a8aa6', '#a2b0c4'], ocean: ['#2a5aa8', '#4c86cc', '#90bce6'],
  };
  const bgCache = {};
  function bg(spotId) {
    if (bgCache[spotId]) return bgCache[spotId];
    const sp = SPOTS.find(s => s.id === spotId);
    const c = canvas(BW, BH), x = c.getContext('2d'), r = rng(spotId.length * 131 + 7);
    const sky = SKY[spotId];
    // 空（3色をディザでつなぐ）
    for (let y = 0; y < SURF; y++) for (let i = 0; i < BW; i++) {
      const t = y / SURF * 2.6;
      const k = Math.min(2, Math.floor(t + (((i + y) & 1) ? .25 : -.25) * ((t % 1) > .7 || (t % 1) < .3 ? 1 : 0)));
      px(x, i, y, sky[Math.max(0, k)]);
    }
    const cloud = (cx, cy, w) => {
      for (let i = -w; i <= w; i++) {
        const hgt = Math.round(Math.sqrt(Math.max(0, 1 - (i / w) ** 2)) * w * .45) + 1;
        for (let k = 0; k < hgt; k++) px(x, cx + i, cy - k, k < 2 ? '#d8e4ee' : '#ffffff');
      }
    };
    if (spotId === 'stream' || spotId === 'pond' || spotId === 'ocean') { cloud(30, 16, 10); cloud(44, 18, 7); cloud(118, 10, 12); cloud(134, 12, 7); }
    if (spotId === 'ocean') { x.fillStyle = '#fff6c0'; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) if (a * a + b * b <= 25) px(x, 132 + a, 26 + b, a * a + b * b > 16 ? '#ffe070' : '#fffbe0'); }
    if (spotId === 'harbor') { for (let a = -9; a <= 9; a++) for (let b = -9; b <= 0; b++) if (a * a + b * b <= 81) px(x, 120 + a, SURF - 2 + b, a * a + b * b > 60 ? '#f8a050' : '#ffd890'); }
    // 遠景
    const ridge = (base, amp, freq, col, col2, phase) => {
      for (let i = 0; i < BW; i++) {
        const h = Math.round(base - amp * (Math.sin(i * freq + phase) * .6 + Math.sin(i * freq * 2.3 + phase * 2) * .4));
        for (let y = h; y < SURF; y++) px(x, i, y, (y === h) ? col2 : col);
      }
    };
    if (spotId === 'stream') { ridge(36, 6, .05, '#6aa850', '#8cc868', 1); ridge(42, 4, .08, '#4c8c3c', '#6aa850', 3); }
    if (spotId === 'pond') {
      for (let i = -4; i < BW + 8; i += 7) { const h = 30 + ((r() * 6) | 0); for (let a = -5; a <= 5; a++) for (let b = -6; b <= 6; b++) if (a * a + b * b <= 30) px(x, i + a, h + b, b < -2 ? '#4e9a48' : '#357a34'); }
      x.fillStyle = '#2c6a2e'; x.fillRect(0, 38, BW, SURF - 38);
    }
    if (spotId === 'valley') {
      const mtn = (cx, w, h, col, dark) => { for (let i = -w; i <= w; i++) { const top = SURF - Math.round(h * (1 - Math.abs(i) / w)); for (let y = top; y < SURF; y++) px(x, cx + i, y, y < top + h * .25 ? '#f4f6f8' : (i > 0 ? dark : col)); } };
      mtn(40, 40, 38, '#8a96a8', '#6a7688'); mtn(110, 50, 44, '#7a8698', '#5c6878'); mtn(150, 30, 26, '#8a96a8', '#6a7688');
      for (let y = 36; y < SURF; y++) for (let i = 0; i < BW; i++) if (((i + y) & 1) && r() < (y - 36) / 18) px(x, i, y, '#e8eef4');
    }
    if (spotId === 'harbor') {
      for (let i = 0; i < BW; i += 1) { const bh = [10, 14, 8, 16, 12][Math.floor(i / 18) % 5]; for (let y = SURF - bh; y < SURF; y++) px(x, i, y, y === SURF - bh ? '#7a4a5a' : '#5a3a4a'); }
      for (let i = 4; i < BW; i += 9) for (let y = SURF - 6; y < SURF - 3; y++) px(x, i, y, '#f8d070');
      // 灯台
      for (let y = 14; y < SURF; y++) for (let i = 146; i < 152; i++) px(x, i, y, Math.floor((y - 14) / 5) % 2 ? '#f4f4f4' : '#d83a2a');
      x.fillStyle = '#ffec80'; x.fillRect(145, 10, 8, 4); x.fillStyle = '#3a2a2a'; x.fillRect(144, 9, 10, 1);
    }
    if (spotId === 'rocks') {
      for (let i = 60; i < BW; i++) {
        const h = Math.round(14 + Math.abs(Math.sin(i * .21)) * 14 + (i - 60) * .2);
        for (let y = SURF - h; y < SURF; y++) {
          let col = y < SURF - h + 2 ? '#8a8e96' : (Math.sin(i * .21) > 0 ? '#555a62' : '#464a52');
          if (r() < .12) col = '#3a3e46'; if (r() < .05) col = '#6a6e76';
          px(x, i, y, col);
        }
      }
      for (let i = 0; i < 30; i++) { const sx = 70 + r() * 80, sy = SURF - 4 - r() * 10; px(x, sx | 0, sy | 0, '#ffffff'); }
    }
    if (spotId === 'ocean') { for (let i = 20; i < 50; i++) { const h = Math.round(5 * Math.sin((i - 20) / 30 * Math.PI)); for (let y = SURF - h; y < SURF; y++) px(x, i, y, '#5a7aa0'); } }
    // 水
    const [w1, w2] = sp.color;
    const wcol = [mix(w1, '#ffffff', .15), w1, mix(w1, w2, .5), w2, mix(w2, '#000000', .25)];
    for (let y = SURF; y < BH; y++) for (let i = 0; i < BW; i++) {
      const t = (y - SURF) / (BH - SURF) * 4;
      let k = Math.floor(t); if ((t % 1) > .6 && dither(i, y)) k++;
      px(x, i, y, wcol[Math.min(4, k)]);
    }
    x.fillStyle = mix(w1, '#ffffff', .55); x.fillRect(0, SURF, BW, 1);
    // 足場
    const ground = spotId === 'harbor' ? 'pier' : spotId === 'rocks' ? 'rock' : spotId === 'ocean' ? 'boat' : 'bank';
    if (ground === 'bank') {
      const grassC = spotId === 'valley' ? ['#5a9a4a', '#3e7a36', '#7cba60'] : ['#5aae3e', '#3c862a', '#82cc5c'];
      for (let y = 56; y < BH; y++) {
        const edge = 46 - Math.round((y - 56) * .25 + Math.sin(y * .7) * 1.5);
        for (let i = 0; i <= edge; i++) {
          let col = y < 60 ? grassC[0] : ((i * 7 + y * 5) % 11 === 0 ? '#6a4a2a' : ((i + y) % 5 === 0 ? '#9a7048' : '#83603a'));
          if (y < 60 && (i * 3 + y) % 7 === 0) col = grassC[2];
          if (y === 60 || (y === 61 && dither(i, y))) col = grassC[1];
          if (i === edge) col = '#3a2a18';
          px(x, i, y, col);
        }
      }
      for (let i = 0; i < 46; i++) px(x, i, 55, '#2e5a20');
      for (let i = 2; i < 44; i += 5) { px(x, i, 54, grassC[1]); px(x, i + 1, 53, grassC[2]); }
    }
    if (ground === 'pier') {
      for (let pz of [6, 24, 42]) for (let y = 60; y < BH; y++) { px(x, pz, y, '#3a2412'); px(x, pz + 1, y, '#6e4a24'); px(x, pz + 2, y, '#4a2e16'); }
      for (let y = 56; y < 61; y++) for (let i = 0; i < 52; i++) px(x, i, y, y === 56 ? '#e0b070' : y === 60 ? '#3a2412' : (i % 8 === 7 ? '#6e4a24' : '#b8824a'));
    }
    if (ground === 'rock') {
      for (let y = 54; y < BH; y++) {
        const edge = 50 - Math.round((y - 54) * .35 + Math.abs(Math.sin(y * .5)) * 3);
        for (let i = 0; i <= edge; i++) {
          let col = i === edge || y === 54 ? '#2c3036' : y < 58 ? '#a8aeb4' : '#7c838a';
          if (y >= 58 && i < edge) { const n = r(); if (n < .14) col = '#5e646b'; else if (n < .2) col = '#9aa0a6'; if ((y + Math.round(i * .4)) % 13 === 0) col = '#4e545a'; }
          px(x, i, y, col);
        }
      }
    }
    if (ground === 'boat') {
      for (let y = 56; y < BH; y++) {
        const edge = 56 - Math.round(Math.max(0, y - 70) * .4);
        for (let i = 0; i <= edge; i++) px(x, i, y, i === edge ? '#1a1a1a' : y < 59 ? '#c89a5a' : y < 61 ? '#f4f4f4' : y < 64 ? '#c83a2a' : y < 66 ? '#f4f4f4' : (dither(i, y) && y < 68 ? '#f4f4f4' : '#22385a'));
      }
      for (let i = 0; i < 56; i++) px(x, i, 48, '#8a6a3a');
      for (let i = 4; i < 56; i += 10) for (let y = 48; y < 56; y++) px(x, i, y, '#8a6a3a');
    }
    bgCache[spotId] = c;
    return c;
  }

  function init() {
    buildTiles(); buildPeople(); buildMisc();
    angler = sprite(ANGLER, Object.assign({}, BASE_PAL, LOOKS.hero));
  }

  return {
    init, T, people, misc, fish, fishURL, bg, BW, BH, SURF, sprite, mix, rng,
    get angler() { return angler; },
  };
})();
