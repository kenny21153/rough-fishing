// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { FISH, GROWTH, LINES, LURES, REELS, RODS, SKILLS, SPOTS } from '../data/content.js';
import { MAPS, START_POS } from '../world/map.js';
// =============================================================
// ROUGH FISHING ― プレイヤー状態・セーブ・共通計算
// =============================================================

export const SAVE_KEY = 'roughFishing.save.v1';

export const byId = (list, id) => list.find(x => x.id === id);
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newGame() {
  return {
    ver: 1,
    lv: 1,
    exp: 0,
    gold: 100,
    hp: GROWTH.hp(1),
    mp: GROWTH.mp(1),
    equip: { rod: 'r1', reel: 'e1', line: 'l1', lure: 'u1' },
    owned: { rod: ['r1'], reel: ['e1'], line: ['l1'], lure: ['u1'] },
    items: { onigiri: 3, coffee: 1 },
    cooler: [],        // 釣った魚 [{id, size, price}]
    dex: {},           // 図鑑 {fishId: {count, max}}
    pos: null,         // マップ上の位置 {map, x, y, dir}
    stats: { battles: 0, caught: 0, lost: 0 },
  };
}

export const G = newGame();
// 新しいゲーム・ロード時は中身だけ入れ替える（参照は常に同じ）
export function resetGame(data) {
  for (const k of Object.keys(G)) delete G[k];
  Object.assign(G, newGame(), data || {});
}

export function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch (e) { /* プライベートモード等 */ }
}
export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    resetGame(data);
    if (!G.pos || !MAPS[G.pos.map]) G.pos = Object.assign({}, START_POS);
    // 旧バージョンのクーラーボックスの魚はお金に換える
    if (G.cooler && G.cooler.length) { G.gold += G.cooler.reduce((a, c) => a + c.price, 0); G.cooler = []; }
    delete G.spot;
    return true;
  } catch (e) { return false; }
}
export function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
}
export function deleteSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* noop */ }
}

// ---- 現在の能力値 -------------------------------------------------
export function gear() {
  return {
    rod:  byId(RODS,  G.equip.rod),
    reel: byId(REELS, G.equip.reel),
    line: byId(LINES, G.equip.line),
    lure: byId(LURES, G.equip.lure),
  };
}
export function stats() {
  const g = gear();
  return {
    maxHp: GROWTH.hp(G.lv),
    maxMp: GROWTH.mp(G.lv),
    atk:   GROWTH.str(G.lv) + g.rod.atk + g.lure.atk,
    def:   GROWTH.def(G.lv) + g.reel.def,
    hook:  g.rod.hook,
    drag:  g.reel.drag,
    lb:    g.line.lb,
    lureType: g.lure.type,
  };
}
export function learnedSkills() {
  return SKILLS.filter(s => s.lv <= G.lv);
}
export function unlockedSpots() {
  return SPOTS.filter(s => s.lv <= G.lv);
}
export function spotIndex(id) { return SPOTS.findIndex(s => s.id === id); }
export function fullRecover() {
  const s = stats();
  G.hp = s.maxHp; G.mp = s.maxMp;
}

// 経験値を加算し、レベルアップ情報を返す
export function gainExp(n) {
  G.exp += n;
  const ups = [];
  while (G.lv < GROWTH.maxLv && G.exp >= GROWTH.next(G.lv)) {
    G.exp -= GROWTH.next(G.lv);
    const before = { hp: GROWTH.hp(G.lv), mp: GROWTH.mp(G.lv), str: GROWTH.str(G.lv) };
    G.lv++;
    G.hp += GROWTH.hp(G.lv) - before.hp;
    G.mp += GROWTH.mp(G.lv) - before.mp;
    ups.push({
      lv: G.lv,
      skills: SKILLS.filter(s => s.lv === G.lv),
      spots: SPOTS.filter(s => s.lv === G.lv),
      hp: GROWTH.hp(G.lv) - before.hp,
      mp: GROWTH.mp(G.lv) - before.mp,
      str: GROWTH.str(G.lv) - before.str,
    });
  }
  return ups;
}

// 魚のサイズを決める（大きいほど出にくい）
export function rollSize(fish) {
  const [a, b] = fish.size;
  const t = Math.pow(Math.random(), 1.6);
  return Math.round((a + (b - a) * t) * 10) / 10;
}
export function fishPrice(fish, size) {
  const [a, b] = fish.size;
  const ratio = (size - a) / Math.max(1, b - a);
  return Math.round(fish.price * (0.75 + ratio * 0.75));
}

// 釣り場の魚・ヌシ挑戦条件
// 図鑑・ヌシ条件の対象（レア魚は含めない）
export function spotFish(spotId) { return FISH.filter(f => f.spot === spotId && !f.boss && !f.metal); }
export function spotBoss(spotId) { return FISH.find(f => f.spot === spotId && f.boss); }
export function bossReady(spotId) {
  return spotFish(spotId).every(f => G.dex[f.id]);
}

export function pickFish(spotId) {
  const list = FISH.filter(f => f.spot === spotId && !f.boss);   // レア魚も出る
  const total = list.reduce((s, f) => s + f.w, 0);
  let r = Math.random() * total;
  for (const f of list) { r -= f.w; if (r <= 0) return f; }
  return list[0];
}
