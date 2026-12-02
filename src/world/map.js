// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { SPOTS } from '../data/content.js';
import { G, byId } from '../core/state.js';
// =============================================================
// ROUGH FISHING ― ワールドマップ定義
// タイル： . 草  , 花  T 木  M 山  ~ 水(浅)  w 海(深)  s 砂  = 道
//          b 橋  k 桟橋  R 屋根  H 壁  D 入口  r 岩
// =============================================================

export const BLOCK = new Set(['T', 'M', '~', 'w', 'R', 'H', 'r']);
export const WATER = new Set(['~', 'w']);

export function makeGrid(W, H, fill) { return [...Array(H)].map(() => Array(W).fill(fill)); }
export function painter(g) {
  const H = g.length, W = g[0].length;
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y][x] = c; };
  return {
    set,
    rect(x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); },
    ellipse(cx, cy, rx, ry, c) {
      for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, c);
    },
    house(x, y, w = 5) { this.rect(x, y, x + w - 1, y + 1, 'R'); this.rect(x, y + 2, x + w - 1, y + 2, 'H'); set(x + (w >> 1), y + 2, 'D'); },
  };
}

// ---------- 本土 ----------
export function buildWorld() {
  const W = 48, H = 40, g = makeGrid(W, H, '.'), p = painter(g);
  // 海（南）
  p.rect(0, 31, W - 1, H - 1, 'w');
  p.rect(0, 29, W - 1, 30, '~');
  p.rect(0, 26, W - 1, 28, 's');
  // 外周の木
  p.rect(0, 0, W - 1, 0, 'T'); p.rect(0, 0, 0, 28, 'T'); p.rect(W - 1, 0, W - 1, 28, 'T');

  // --- 村はずれの小川（北） ---
  for (let y = 1; y <= 9; y++) { const x = 15 + Math.round(3 * Math.sin(y / 1.6)); p.rect(x, y, x + 1, y, '~'); }
  p.ellipse(17, 9, 3, 1, '~');
  for (let y = 1; y <= 9; y++) { const x = 15 + Math.round(3 * Math.sin(y / 1.6)); if (y === 4) p.rect(x, y, x + 1, y, 'b'); }
  p.ellipse(6, 5, 2, 1, '~'); p.ellipse(25, 5, 2, 2, '~');       // 小さな池
  [[3, 3], [8, 2], [28, 3], [27, 8], [22, 8], [4, 9], [21, 2]].forEach(([x, y]) => p.set(x, y, 'T'));
  [[10, 7], [21, 5], [3, 7]].forEach(([x, y]) => p.set(x, y, ','));
  p.rect(1, 11, 30, 11, 'T'); p.set(8, 11, '=');                 // 小川と町の境（入口 8,11）

  // --- 山（小川と渓谷の境） ---
  p.rect(31, 0, 32, 11, 'M');

  // --- 霧吹き渓谷（北東） ---
  p.rect(33, 11, W - 2, 11, 'M'); p.set(40, 11, '=');            // 渓谷の入口（40,11）
  p.ellipse(41, 6, 3, 2, '~');
  p.rect(41, 1, 42, 4, '~');
  [[34, 2], [35, 2], [34, 3], [46, 2], [45, 9], [46, 9], [36, 8], [44, 3]].forEach(([x, y]) => p.set(x, y, 'M'));
  [[34, 6], [37, 4], [46, 6], [35, 9]].forEach(([x, y]) => p.set(x, y, 'T'));

  // --- 町と池の境（関所 30,17） ---
  p.rect(30, 12, 30, 24, 'T'); p.set(30, 17, '=');

  // --- 鏡ヶ池（東） ---
  p.ellipse(39, 18, 5, 3, '~');
  p.ellipse(34, 23, 1, 1, '~');                                  // 池の脇の水たまり
  [[33, 13], [45, 13], [45, 23], [44, 14], [33, 21]].forEach(([x, y]) => p.set(x, y, 'T'));
  [[36, 13], [42, 23], [35, 15]].forEach(([x, y]) => p.set(x, y, ','));

  // --- 南の境（港 12,25 / 磯 37,25） ---
  p.rect(1, 25, 29, 25, 'T'); p.set(12, 25, '=');
  p.rect(31, 25, W - 2, 25, 'T'); p.set(37, 25, '=');
  p.rect(23, 26, 25, 28, 'M');                                    // 港と磯の境
  p.rect(30, 25, 30, 25, 'T');

  // --- 港 ---
  p.rect(12, 29, 12, 34, 'k');
  p.rect(10, 26, 10, 26, 'r');

  // --- 磯 ---
  [[28, 27], [33, 26], [42, 27], [45, 26], [35, 28], [29, 28]].forEach(([x, y]) => p.set(x, y, 'r'));
  [[31, 29], [44, 29], [38, 29]].forEach(([x, y]) => p.set(x, y, 'r'));

  // --- 港町ルアーナ ---
  p.rect(1, 17, 29, 17, '=');
  p.rect(8, 12, 8, 17, '=');
  p.rect(12, 17, 12, 24, '=');
  p.house(3, 13); p.house(15, 13); p.house(3, 19); p.house(20, 19);
  p.rect(5, 16, 5, 16, '='); p.rect(17, 16, 17, 16, '='); p.rect(5, 22, 5, 22, '='); p.rect(22, 22, 22, 22, '=');
  [[11, 13], [11, 14], [23, 13], [24, 14]].forEach(([x, y]) => p.set(x, y, 'T'));
  [[10, 20], [15, 21], [16, 23], [26, 14], [2, 23]].forEach(([x, y]) => p.set(x, y, ','));
  return g;
}

// ---------- 沖の島 ----------
export function buildIsland() {
  const W = 26, H = 22, g = makeGrid(W, H, 'w'), p = painter(g);
  p.ellipse(13, 10, 9, 7, '~');
  p.ellipse(13, 10, 6, 4, 's');
  p.ellipse(13, 10, 4, 2, '.');
  [[11, 9], [15, 10], [13, 8]].forEach(([x, y]) => p.set(x, y, 'T'));
  p.rect(13, 15, 13, 17, 'k');
  return g;
}

export const MAPS = {
  world:  { name: '本土', grid: buildWorld() },
  island: { name: '沖の大渦', grid: buildIsland() },
};

// どの釣り場か（null は町＝魚が出ない）
export function regionAt(mapId, x, y) {
  if (mapId === 'island') return 'ocean';
  if (y >= 26) return x <= 24 ? 'harbor' : 'rocks';
  if (x >= 31 && y <= 11) return 'valley';
  if (x >= 30) return 'pond';
  if (y <= 10) return 'stream';
  return null;
}
export function regionName(mapId, x, y) {
  const r = regionAt(mapId, x, y);
  return r ? byId(SPOTS, r).name : '港町ルアーナ';
}

// 建物の入口
export const DOORS = [
  { map: 'world', x: 5,  y: 15, name: '釣具店', action: 'shop' },
  { map: 'world', x: 17, y: 15, name: '道具屋', action: 'items' },
  { map: 'world', x: 5,  y: 21, name: '宿屋',   action: 'inn' },
  { map: 'world', x: 22, y: 21, name: '図鑑館', action: 'dex' },
];

// 人々（gate: 通せんぼするレベル）
export const NPCS = [
  { map: 'world', x: 10, y: 18, look: 'elder', name: '長老',
    talk: () => ['ようこそ、港町ルアーナへ。', '水辺を歩いていると、魚の影に出くわすことがある。', '水に向かってAボタンを押せば、自分で竿を出すこともできるぞ。'] },
  { map: 'world', x: 7,  y: 16, look: 'girl', name: '娘',
    talk: () => ['糸がすぐ切れるなら、釣具店で強いラインを買うといいよ。', 'テンションが赤くなったら「ドラグ調整」！'] },
  { map: 'world', x: 19, y: 18, look: 'boy', name: '少年',
    talk: () => ['ヌシはね、その釣り場の魚を全部図鑑に載せると姿を見せるんだって！', '水面に大きな影が出たら、それがヌシだよ。'] },
  { map: 'world', x: 4,  y: 23, look: 'woman', name: 'おかみ',
    talk: () => ['スタミナが減ったら宿屋で休みなさいな。', '魚は好きなルアーがあるの。図鑑で確かめてごらん。'] },
  { map: 'world', x: 20, y: 6, look: 'elder', name: '釣り人',
    talk: () => ['この川のヌシは金色の大鯉さ。', '細い糸じゃあ、あっという間に切られちまうよ。'] },
  // 関所
  { map: 'world', x: 30, y: 17, open: [29, 16], gate: 4,  look: 'guard', name: '池の番人',
    closed: () => ['この先は鏡ヶ池。引きの強い魚が多い。', '<b>Lv 4</b> になったら通してやろう。'], opened: () => ['鏡ヶ池は東だ。気をつけてな！'] },
  { map: 'world', x: 40, y: 11, open: [39, 12], gate: 8,  look: 'guard', name: '渓谷の番人',
    closed: () => ['この先は霧吹き渓谷。足場が悪いぞ。', '<b>Lv 8</b> になったら通してやろう。'], opened: () => ['霧の奥には白いヌシがいるらしい……。'] },
  { map: 'world', x: 12, y: 25, open: [11, 24], gate: 12, look: 'guard', name: '港の番人',
    closed: () => ['港は海の魚の縄張りだ。', '<b>Lv 12</b> になったら通してやろう。'], opened: () => ['港の先の桟橋に船長がいるぞ。'] },
  { map: 'world', x: 37, y: 25, open: [36, 24], gate: 16, look: 'guard', name: '磯の番人',
    closed: () => ['荒波の磯は命がけだ。', '<b>Lv 16</b> になったら通してやろう。'], opened: () => ['波にさらわれるなよ！'] },
  // 船長
  { map: 'world', x: 12, y: 34, look: 'captain', name: '船長', warp: { lv: 20, to: ['island', 13, 14, 'up'] },
    talk: () => G.lv >= 20 ? ['沖の大渦へ行くかい？'] : ['沖の大渦は、腕利きしか連れて行けねえ。', '<b>Lv 20</b> になったら乗せてやるよ。'] },
  { map: 'island', x: 13, y: 17, look: 'captain', name: '船長', warp: { lv: 0, to: ['world', 12, 33, 'up'] },
    talk: () => ['港へ戻るかい？'] },
];

// ヌシの居場所（水の上）
export const BOSS_POS = {
  stream: { map: 'world', x: 17, y: 10 },
  pond:   { map: 'world', x: 39, y: 15 },
  valley: { map: 'world', x: 41, y: 8 },
  harbor: { map: 'world', x: 7,  y: 29 },
  rocks:  { map: 'world', x: 41, y: 29 },
  ocean:  { map: 'island', x: 13, y: 5 },
};

export const START_POS = { map: 'world', x: 9, y: 18, dir: 'down' };
export const INN_POS = { map: 'world', x: 5, y: 22, dir: 'down' };
