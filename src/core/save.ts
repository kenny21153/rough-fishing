// =============================================================
// ROUGH FISHING ― セーブデータ
//  ・保存先は2か所（localStorage と IndexedDB）。読み込み時は新しいほうを使う
//  ・セーブには版番号（ver）を付け、古い版は migrate() で最新版へ変換する
//  ・引き継ぎコード（書き出し／読み込み）。壊れたコードは読み込まない
// =============================================================

export const SAVE_VERSION = 2;
const LS_KEY = 'roughFishing.save.v2';
const LEGACY_KEY = 'roughFishing.save.v1';
const CODE_PREFIX = 'RF2';
const DB_NAME = 'rough-fishing';
const DB_STORE = 'saves';
const SLOT = 'slot1';

// 保存の外側の包み。savedAt で新旧を比べる
export interface SaveEnvelope { ver: number; savedAt: number; data: GameData }
// ゲームの中身（詳しい型は今後 TypeScript 化と一緒に付ける）
export type GameData = Record<string, any>;

// ---------- 版の変換（古い順に1段ずつ） ----------
const MIGRATIONS: Record<number, (d: GameData) => GameData> = {
  // v1 → v2：クーラーボックスの魚をお金に換える／釣り場選択式の名残（spot）を消す
  1: d => {
    const out = { ...d };
    if (Array.isArray(out.cooler) && out.cooler.length) {
      out.gold = (out.gold || 0) + out.cooler.reduce((a: number, c: any) => a + (c.price || 0), 0);
    }
    out.cooler = [];
    delete out.spot;
    out.ver = 2;
    return out;
  },
};

export function migrate(raw: GameData): GameData {
  let d = { ...raw };
  let v = typeof d.ver === 'number' ? d.ver : 1;
  if (v > SAVE_VERSION) throw new Error('このセーブは新しい版のゲームで作られています。ページを再読み込みしてください。');
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`セーブの変換方法がありません（版 ${v}）`);
    d = step(d);
    v = d.ver;
  }
  return d;
}

// ---------- 引き継ぎコード ----------
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function fromBase64(b: string): string {
  const bin = atob(b);
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
/** セーブ → 引き継ぎコード（RF2-チェック値-本体） */
export function encodeSave(data: GameData): string {
  const json = JSON.stringify(data);
  return `${CODE_PREFIX}-${fnv1a(json)}-${toBase64(json)}`;
}
/** 引き継ぎコード → セーブ（壊れていれば日本語のエラーを投げる） */
export function decodeSave(code: string): GameData {
  const m = /^RF2-([0-9a-f]{8})-([A-Za-z0-9+/=]+)$/.exec(code.replace(/\s+/g, ''));
  if (!m) throw new Error('引き継ぎコードの形式が正しくありません。全部コピーできているか確認してください。');
  let json: string;
  try { json = fromBase64(m[2]); } catch { throw new Error('引き継ぎコードが途中で切れているようです。'); }
  if (fnv1a(json) !== m[1]) throw new Error('引き継ぎコードが壊れています（書き換えられたか、一部が欠けています）。');
  let data: GameData;
  try { data = JSON.parse(json); } catch { throw new Error('引き継ぎコードを読み取れませんでした。'); }
  if (!data || typeof data !== 'object' || typeof data.lv !== 'number') throw new Error('ゲームのセーブではないようです。');
  return migrate(data);
}

// ---------- 保存先 ----------
let cache: SaveEnvelope | null = null;

function lsGet(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function lsSet(key: string, v: string) { try { localStorage.setItem(key, v); } catch { /* 容量不足・プライベートモード */ } }
function lsDel(key: string) { try { localStorage.removeItem(key); } catch { /* noop */ } }

function openDB(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      if (typeof indexedDB === 'undefined') return res(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(DB_STORE); };
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
    } catch { res(null); }
  });
}
async function idbGet(): Promise<SaveEnvelope | null> {
  const db = await openDB(); if (!db) return null;
  return new Promise(res => {
    try {
      const r = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(SLOT);
      r.onsuccess = () => res((r.result as SaveEnvelope) || null);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function idbPut(env: SaveEnvelope | null): Promise<void> {
  const db = await openDB(); if (!db) return;
  await new Promise<void>(res => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite'), st = tx.objectStore(DB_STORE);
      if (env) st.put(env, SLOT); else st.delete(SLOT);
      tx.oncomplete = () => res(); tx.onerror = () => res(); tx.onabort = () => res();
    } catch { res(); }
  });
}
function parseEnvelope(raw: string | null): SaveEnvelope | null {
  if (!raw) return null;
  try { const e = JSON.parse(raw); return e && e.data ? e : null; } catch { return null; }
}

/** 起動時に一度だけ呼ぶ。2か所＋旧版の保存を調べ、一番新しいものを使う */
export async function initSaves(): Promise<void> {
  const fromLS = parseEnvelope(lsGet(LS_KEY));
  const fromDB = await idbGet();
  let best = [fromLS, fromDB].filter(Boolean).sort((a, b) => b!.savedAt - a!.savedAt)[0] || null;
  if (!best) {
    // 旧版（v1）のセーブを引き継ぐ
    const legacy = lsGet(LEGACY_KEY);
    if (legacy) { try { best = { ver: SAVE_VERSION, savedAt: Date.now(), data: JSON.parse(legacy) }; } catch { best = null; } }
  }
  if (best) {
    try { best = { ...best, ver: SAVE_VERSION, data: migrate(best.data) }; } catch { best = null; }
  }
  cache = best;
  if (cache) { lsSet(LS_KEY, JSON.stringify(cache)); idbPut(cache); }
  // 端末の空き容量が減っても消されにくくするよう、ブラウザにお願いする
  try { await (navigator.storage && navigator.storage.persist && navigator.storage.persist()); } catch { /* noop */ }
}

export function hasSaveData(): boolean { return !!cache; }
export function readSave(): GameData | null { return cache ? cache.data : null; }

let idbTimer: ReturnType<typeof setTimeout> | null = null;
/** 保存（localStorage はすぐ、IndexedDB は少しまとめてから） */
export function writeSave(data: GameData): void {
  cache = { ver: SAVE_VERSION, savedAt: Date.now(), data: JSON.parse(JSON.stringify({ ...data, ver: SAVE_VERSION })) };
  lsSet(LS_KEY, JSON.stringify(cache));
  if (idbTimer) clearTimeout(idbTimer);
  idbTimer = setTimeout(() => { idbTimer = null; idbPut(cache); }, 300);
}
export async function clearSave(): Promise<void> {
  cache = null;
  lsDel(LS_KEY); lsDel(LEGACY_KEY);
  await idbPut(null);
}
