import { describe, it, expect } from 'vitest';
import {
  attackDamage, staminaLoss, tensionGain, escapeChance, landingChance,
  fishPrice, rollSize, rewards, nextExp, lineRatio, type Rng,
} from '../src/core/rules';
// @ts-expect-error 既存データは JS
import { BATTLE, FISH, SPOTS, SKILLS, LURES, RODS, REELS, LINES, ITEMS, LURE_TYPES } from '../src/data/content.js';

// 再現できる乱数
function seeded(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---- 旧版（モジュール化前）の計算式をそのまま写したもの。新ルールと一致するかを確かめる ----
function legacyDamage(atk: number, pow: number, good: string[], lureType: string, tension: number, hp: number, f: any, R: Rng) {
  const rand = (a: number, b: number) => a + R() * (b - a);
  let dmg = atk * pow * rand(0.88, 1.12) - f.res * 0.5;
  dmg = Math.max(1, dmg);
  if (f.likes.includes(lureType)) dmg *= BATTLE.lureLikeBonus;
  if (good.some((t: string) => f.tags.includes(t))) dmg *= BATTLE.skillGoodBonus;
  dmg *= 1 + tension / BATTLE.tensionBonusDiv;
  const crit = R() < (f.metal ? BATTLE.metalCrit : 0.06);
  if (crit) dmg *= 1.8;
  dmg = Math.max(1, Math.round(dmg));
  if (f.metal) dmg = crit ? hp : (R() < 0.55 ? 1 : 0);
  return { dmg, crit };
}

describe('戦闘ルール：旧版と同じ結果になる', () => {
  it('与ダメージ（全魚×全技×1万通り）', () => {
    const R1 = seeded(42), R2 = seeded(42), pick = seeded(7);
    for (let n = 0; n < 10000; n++) {
      const f = FISH[Math.floor(pick() * FISH.length)];
      const sk = SKILLS.filter((s: any) => s.pow)[Math.floor(pick() * 7)] || SKILLS[0];
      const atk = 5 + Math.floor(pick() * 120), tension = Math.floor(pick() * 100), hp = 1 + Math.floor(pick() * 500);
      const lure = Object.keys(LURE_TYPES)[Math.floor(pick() * 7)];
      const a = legacyDamage(atk, sk.pow, sk.good, lure, tension, hp, f, R1);
      const b = attackDamage({ atk, pow: sk.pow, good: sk.good, lureType: lure, tension, fishHp: hp }, f, BATTLE, R2);
      expect([b.dmg, b.crit]).toEqual([a.dmg, a.crit]);
    }
  });
  it('スタミナ減少・テンション・逃走・取り込み', () => {
    const R = seeded(3);
    for (const f of FISH) {
      for (const lb of [4, 13, 30, 70]) {
        const r1 = seeded(9), r2 = seeded(9);
        const legacy = BATTLE.pullTension * clamp(f.pull / lb, 0.3, 2.5) * (0.8 + r1() * 0.4) * 1.3;
        expect(tensionGain('rage', f.pull, lb, BATTLE, r2)).toBeCloseTo(legacy, 10);
      }
      const hpR = R(), hook = Math.floor(R() * 30);
      expect(escapeChance(f, hpR, hook, true)).toBeCloseTo(f.esc * (0.25 + 0.5 * hpR + (hpR < 0.3 ? 0.2 : 0)) * (1 - hook / 100) * 0.5, 12);
      const s1 = seeded(5), s2 = seeded(5);
      expect(staminaLoss(f.pull, 1.5, 10, s2)).toBe(Math.max(1, Math.round(f.pull * 1.5 * (0.8 + s1() * 0.4) - 10)));
    }
  });
});

describe('戦闘ルール：性質', () => {
  it('ダメージは最低1（レア魚以外）', () => {
    const R = seeded(1);
    for (const f of FISH.filter((x: any) => !x.metal))
      expect(attackDamage({ atk: 1, pow: 0.1, good: [], lureType: 'spoon', tension: 0, fishHp: 99 }, f, BATTLE, R).dmg).toBeGreaterThanOrEqual(1);
  });
  it('レア魚：会心なら一撃、それ以外は0か1', () => {
    const f = FISH.find((x: any) => x.metal);
    const R = seeded(11);
    let crits = 0;
    for (let i = 0; i < 5000; i++) {
      const r = attackDamage({ atk: 999, pow: 3, good: [], lureType: 'spoon', tension: 99, fishHp: 4 }, f, BATTLE, R);
      if (r.crit) { crits++; expect(r.dmg).toBe(4); } else expect([0, 1]).toContain(r.dmg);
    }
    expect(crits / 5000).toBeGreaterThan(BATTLE.metalCrit * 0.8);
    expect(crits / 5000).toBeLessThan(BATTLE.metalCrit * 1.2);
  });
  it('取り込み率：★1=100%、★5≒52%、タモ網なら必ず成功', () => {
    expect(landingChance(1, 10, 10, false)).toBe(1);
    expect(landingChance(5, 10, 10, false)).toBeCloseTo(0.52);
    expect(landingChance(5, 1, 20, false)).toBeGreaterThanOrEqual(0.4);
    expect(landingChance(5, 1, 20, true)).toBe(1);
  });
  it('ラインが強いほどテンションの上がり方が小さい', () => {
    expect(lineRatio(20, 4)).toBe(2.5);
    expect(lineRatio(20, 70)).toBe(0.3);
    expect(lineRatio(20, 40)).toBeLessThan(lineRatio(20, 20));
  });
  it('サイズは範囲内、値段は大きいほど高い', () => {
    const R = seeded(2);
    for (const f of FISH) {
      for (let i = 0; i < 50; i++) { const s = rollSize(f, R); expect(s).toBeGreaterThanOrEqual(f.size[0]); expect(s).toBeLessThanOrEqual(f.size[1]); }
      expect(fishPrice(f, f.size[1])).toBeGreaterThan(fishPrice(f, f.size[0]));
    }
  });
  it('報酬は倍率どおり', () => {
    expect(rewards({ exp: 10 }, 100, BATTLE)).toEqual({ exp: Math.round(10 * BATTLE.expRate), gold: Math.round(100 * BATTLE.goldRate) });
  });
  it('必要経験値はレベルとともに増える', () => {
    expect(nextExp(1)).toBe(16);
    for (let lv = 1; lv < 30; lv++) expect(nextExp(lv + 1)).toBeGreaterThan(nextExp(lv));
  });
});

describe('データの整合性', () => {
  const ids = (list: any[]) => list.map(x => x.id);
  it('IDが重複していない', () => {
    for (const list of [FISH, SPOTS, SKILLS, LURES, RODS, REELS, LINES, ITEMS]) expect(new Set(ids(list)).size).toBe(list.length);
  });
  it('魚の釣り場・好きなルアーが実在する', () => {
    const spots = new Set(ids(SPOTS));
    for (const f of FISH) {
      expect(spots.has(f.spot)).toBe(true);
      for (const l of f.likes) expect(Object.keys(LURE_TYPES)).toContain(l);
      expect(f.size[0]).toBeLessThan(f.size[1]);
      expect(f.hp).toBeGreaterThan(0);
    }
  });
  it('各釣り場に通常魚4種・ヌシ1体', () => {
    for (const sp of SPOTS) {
      expect(FISH.filter((f: any) => f.spot === sp.id && !f.boss && !f.metal).length).toBe(4);
      expect(FISH.filter((f: any) => f.spot === sp.id && f.boss).length).toBe(1);
    }
  });
  it('レア魚は中盤以降の4か所に1種ずつ', () => {
    const m = FISH.filter((f: any) => f.metal).map((f: any) => f.spot).sort();
    expect(m).toEqual(['harbor', 'ocean', 'rocks', 'valley']);
  });
  it('ルアーの種類はすべて定義済み', () => {
    for (const l of LURES) expect(Object.keys(LURE_TYPES)).toContain(l.type);
  });
});
