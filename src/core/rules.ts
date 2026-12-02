// =============================================================
// ROUGH FISHING ― ゲームルール（計算式）
// 画面や状態に触れない「純粋な計算」だけを置く。自動テストの対象。
// 乱数は引数 rng で受け取る（テストでは固定値を渡せる）。
// =============================================================

export type Rng = () => number;

/** バトル調整値（content.js の BATTLE と同じ形） */
export interface BattleTuning {
  lureLikeBonus: number;
  skillGoodBonus: number;
  tensionBonusDiv: number;
  metalCrit: number;
  pullTension: number;
  runTension: number;
  breakAt: number;
  expRate: number;
  goldRate: number;
}

/** ルールが必要とする魚の能力 */
export interface FishStats {
  res: number;
  pull: number;
  esc: number;
  diff: number;
  exp: number;
  price: number;
  size: readonly number[];   // [最小, 最大] cm
  tags: string[];
  likes: string[];
  metal?: boolean;
}

export const NORMAL_CRIT = 0.06;
export const CRIT_MULT = 1.8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

// ---------- 攻撃 ----------
export interface AttackInput {
  atk: number;          // 攻撃力（腕力＋ロッド＋ルアー）
  pow: number;          // 技の威力倍率
  good: string[];       // 技が得意な魚の性質
  lureType: string;     // 装備中のルアーの種類
  tension: number;      // 現在のテンション
  fishHp: number;       // 魚の残り体力（レア魚の一撃用）
}
export interface AttackResult { dmg: number; crit: boolean; lureLike: boolean; skillGood: boolean; deflected: boolean }

/**
 * 与えるダメージ。
 * (攻撃力×威力×乱数 − 抵抗力×0.5) × 好物ルアー × 技の相性 × テンション補正 × 会心
 * レア魚は会心なら残り体力ぶん（一撃）、それ以外は 0 か 1。
 */
export function attackDamage(i: AttackInput, f: FishStats, T: BattleTuning, rng: Rng = Math.random): AttackResult {
  let dmg = Math.max(1, i.atk * i.pow * between(rng, 0.88, 1.12) - f.res * 0.5);
  const lureLike = f.likes.includes(i.lureType);
  const skillGood = i.good.some(t => f.tags.includes(t));
  if (lureLike) dmg *= T.lureLikeBonus;
  if (skillGood) dmg *= T.skillGoodBonus;
  dmg *= 1 + i.tension / T.tensionBonusDiv;
  const crit = rng() < (f.metal ? T.metalCrit : NORMAL_CRIT);
  if (crit) dmg *= CRIT_MULT;
  dmg = Math.max(1, Math.round(dmg));
  if (f.metal) dmg = crit ? i.fishHp : (rng() < 0.55 ? 1 : 0);
  return { dmg, crit, lureLike, skillGood, deflected: !!f.metal && dmg === 0 };
}

// ---------- 魚の反撃 ----------
/** 引きの強さとラインの強度の比（0.3〜2.5）。テンションの上がり方に使う */
export function lineRatio(pull: number, lb: number): number {
  return clamp(pull / lb, 0.3, 2.5);
}
/** 魚に削られるスタミナ（最低1） */
export function staminaLoss(pull: number, mult: number, def: number, rng: Rng = Math.random): number {
  return Math.max(1, Math.round(pull * mult * between(rng, 0.8, 1.2) - def));
}
/** 魚の行動で上がるテンション */
export function tensionGain(kind: 'pull' | 'rage' | 'run', pull: number, lb: number, T: BattleTuning, rng: Rng = Math.random): number {
  const r = lineRatio(pull, lb) * between(rng, 0.8, 1.2);
  if (kind === 'run') return T.runTension * r;
  return T.pullTension * r * (kind === 'rage' ? 1.3 : 1);
}
/** 暴れた時に針が外れる確率 */
export function escapeChance(f: FishStats, hpRatio: number, hookPct: number, hookItem: boolean): number {
  return f.esc * (0.25 + 0.5 * hpRatio + (hpRatio < 0.3 ? 0.2 : 0)) * (1 - hookPct / 100) * (hookItem ? 0.5 : 1);
}

// ---------- 取り込み・報酬 ----------
/** 体力0の時の取り込み成功率。難易度★1=100%、★5≒52%。レベル差で少し上下 */
export function landingChance(diff: number, playerLv: number, spotLv: number, net: boolean): number {
  return net ? 1 : clamp(1.12 - diff * 0.12 + (playerLv - spotLv) * 0.01, 0.4, 1);
}
/** 釣り上げた魚の値段（大きいほど高い：最小0.75倍〜最大1.5倍） */
export function fishPrice(f: Pick<FishStats, 'price' | 'size'>, size: number): number {
  const [a, b] = f.size;
  const ratio = (size - a) / Math.max(1, b - a);
  return Math.round(f.price * (0.75 + ratio * 0.75));
}
/** サイズ（大きいほど出にくい） */
export function rollSize(f: Pick<FishStats, 'size'>, rng: Rng = Math.random): number {
  const [a, b] = f.size;
  const t = Math.pow(rng(), 1.6);
  return Math.round((a + (b - a) * t) * 10) / 10;
}
export function rewards(f: Pick<FishStats, 'exp'>, price: number, T: BattleTuning): { exp: number; gold: number } {
  return { exp: Math.round(f.exp * T.expRate), gold: Math.round(price * T.goldRate) };
}

// ---------- 成長 ----------
export const nextExp = (lv: number) => Math.floor(12 * Math.pow(lv, 1.35) + 4 * lv);
