import { describe, it, expect } from 'vitest';
import { migrate, encodeSave, decodeSave, SAVE_VERSION } from '../src/core/save';

const v1 = {
  ver: 1, lv: 7, exp: 30, gold: 500, hp: 50, mp: 20,
  equip: { rod: 'r2', reel: 'e2', line: 'l2', lure: 'u3' },
  owned: { rod: ['r1', 'r2'], reel: ['e1', 'e2'], line: ['l1', 'l2'], lure: ['u1', 'u3'] },
  items: { onigiri: 2 }, cooler: [{ id: 'ugui', size: 20, price: 40 }, { id: 'oikawa', size: 12, price: 18 }],
  dex: { ugui: { count: 3, max: 25 } }, spot: 'stream', pos: null, stats: { battles: 9, caught: 7, lost: 2 },
};

describe('セーブの版の変換', () => {
  it('v1 → 最新版：クーラーの魚はお金に、spot は消える、中身は保たれる', () => {
    const d = migrate(v1);
    expect(d.ver).toBe(SAVE_VERSION);
    expect(d.gold).toBe(500 + 40 + 18);
    expect(d.cooler).toEqual([]);
    expect('spot' in d).toBe(false);
    expect(d.lv).toBe(7);
    expect(d.dex).toEqual(v1.dex);
    expect(d.owned).toEqual(v1.owned);
  });
  it('版番号がない古いセーブも v1 として扱う', () => {
    const { ver, ...noVer } = v1;
    expect(migrate(noVer).ver).toBe(SAVE_VERSION);
  });
  it('最新版はそのまま', () => {
    const d = migrate(v1);
    expect(migrate(d)).toEqual(d);
  });
  it('未来の版は読み込まない', () => {
    expect(() => migrate({ ...v1, ver: SAVE_VERSION + 1 })).toThrow();
  });
  it('元のデータを書き換えない', () => {
    const copy = JSON.parse(JSON.stringify(v1));
    migrate(v1);
    expect(v1).toEqual(copy);
  });
});

describe('引き継ぎコード', () => {
  const d = migrate(v1);
  it('書き出し → 読み込みで元に戻る（日本語を含んでも）', () => {
    const withJa = { ...d, memo: '港町ルアーナ' };
    expect(decodeSave(encodeSave(withJa))).toEqual(withJa);
  });
  it('改行や空白が混ざっても読める', () => {
    const code = encodeSave(d);
    expect(decodeSave(code.slice(0, 20) + '\n  ' + code.slice(20))).toEqual(d);
  });
  it('1文字でも書き換えられていたら読み込まない', () => {
    const code = encodeSave(d);
    const i = code.length - 10;
    const bad = code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1);
    expect(() => decodeSave(bad)).toThrow();
  });
  it('途中で切れたコード・関係ない文字は読み込まない', () => {
    const code = encodeSave(d);
    expect(() => decodeSave(code.slice(0, code.length / 2))).toThrow();
    expect(() => decodeSave('こんにちは')).toThrow();
  });
  it('古い版のコードも読み込み時に最新版へ変換される', () => {
    expect(decodeSave(encodeSave(v1)).ver).toBe(SAVE_VERSION);
  });
});
