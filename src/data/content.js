// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { nextExp } from '../core/rules.ts';
// =============================================================
// ROUGH FISHING ― ゲームデータ定義
// 数値調整はこのファイルだけで完結するようにしています。
// =============================================================

// ---- ルアーの種類 ------------------------------------------------
export const LURE_TYPES = {
  spoon:   'スプーン',
  spinner: 'スピナー',
  minnow:  'ミノー',
  crank:   'クランクベイト',
  worm:    'ワーム',
  jig:     'メタルジグ',
  popper:  'トップ',
};

// ---- 魚の性質タグ（釣り技との相性に使う） -------------------------
// 回遊: 動き回る魚      警戒: 用心深い魚
// 根魚: 底や障害物に潜む  大物: 重量級
export const FISH_TAGS = ['回遊', '警戒', '根魚', '大物'];

// ---- 釣り場 -----------------------------------------------------
// lv: 解放レベル / color: 背景の水の色
export const SPOTS = [
  { id: 'stream', name: '村はずれの小川', lv: 1,  color: ['#6fb7c9', '#2d6f86'],
    desc: '流れのゆるやかな小川。初心者向け。' },
  { id: 'pond',   name: '鏡ヶ池',         lv: 4,  color: ['#5f9e7a', '#2b5a45'],
    desc: '水草の多い静かな池。引きの強い魚が潜む。' },
  { id: 'valley', name: '霧吹き渓谷',     lv: 8,  color: ['#7ab0c4', '#284e66'],
    desc: '冷たく澄んだ渓流。警戒心の強い魚が多い。' },
  { id: 'harbor', name: '潮風の港',       lv: 12, color: ['#4f87b8', '#1d3e66'],
    desc: '漁船が並ぶ港。海の魚が回ってくる。' },
  { id: 'rocks',  name: '荒波の磯',       lv: 16, color: ['#3f7896', '#142f44'],
    desc: '波が砕ける岩場。一瞬の油断が命取り。' },
  { id: 'ocean',  name: '沖の大渦',       lv: 20, color: ['#2d5f9a', '#0b1c3d'],
    desc: '巨大魚の棲む外洋。最強の釣り人だけが挑める。' },
];

// ---- 魚 ---------------------------------------------------------
// hp:体力  res:抵抗力  pull:引きの強さ  esc:逃走率(暴れた時に外れる確率)
// diff:釣り上げ難易度(1〜5)  w:出現しやすさ  size:[最小,最大]cm
// likes:好きなルアー  boss:ヌシ
export const FISH = [
  // 村はずれの小川
  { id: 'oikawa',   spot: 'stream', name: 'オイカワ',     hp: 36,  res: 1,  pull: 3,  esc: .15, diff: 1, exp: 4,    price: 20,    size: [10, 16],  w: 30, tags: ['回遊'], likes: ['spinner', 'spoon'], color: '#9fc6d8', shape: 'slim' },
  { id: 'kawamutsu',spot: 'stream', name: 'カワムツ',     hp: 45,  res: 2,  pull: 3,  esc: .15, diff: 1, exp: 5,    price: 25,    size: [12, 18],  w: 30, tags: ['警戒'], likes: ['spinner', 'minnow'], color: '#b9b07a', shape: 'slim' },
  { id: 'ugui',     spot: 'stream', name: 'ウグイ',       hp: 70,  res: 3,  pull: 5,  esc: .20, diff: 2, exp: 9,    price: 40,    size: [18, 30],  w: 25, tags: ['根魚'], likes: ['worm', 'spoon'],    color: '#8a9aa6', shape: 'normal' },
  { id: 'nijimasu', spot: 'stream', name: 'ニジマス',     hp: 125,  res: 5,  pull: 7,  esc: .30, diff: 3, exp: 22,   price: 160,   size: [30, 50],  w: 10, tags: ['回遊'], likes: ['spoon', 'minnow'],  color: '#c98fa3', shape: 'normal' },
  { id: 'b_koi',    spot: 'stream', name: '川のヌシ オオガネ', hp: 300, res: 7, pull: 8, esc: .25, diff: 4, exp: 150, price: 1200, size: [80, 105], w: 0, tags: ['大物', '根魚'], likes: ['worm'], color: '#d9a441', shape: 'fat', boss: true,
    bossText: '金色に輝く巨大な鯉。村の言い伝えに残るヌシ。' },

  // 鏡ヶ池
  { id: 'gill',     spot: 'pond', name: 'ブルーギル',     hp: 90,  res: 5,  pull: 6,  esc: .15, diff: 1, exp: 12,   price: 50,    size: [12, 20],  w: 30, tags: ['警戒'], likes: ['worm', 'spinner'],  color: '#6f8f6a', shape: 'round' },
  { id: 'namazu',   spot: 'pond', name: 'ナマズ',         hp: 165,  res: 8,  pull: 9,  esc: .20, diff: 2, exp: 22,   price: 110,   size: [40, 65],  w: 25, tags: ['根魚'], likes: ['worm', 'popper'],   color: '#5e5a4a', shape: 'long' },
  { id: 'bass',     spot: 'pond', name: 'ブラックバス',   hp: 195,  res: 9,  pull: 11, esc: .30, diff: 3, exp: 30,   price: 180,   size: [30, 50],  w: 25, tags: ['警戒', '回遊'], likes: ['worm', 'crank', 'minnow'], color: '#5d7a45', shape: 'normal' },
  { id: 'raigyo',   spot: 'pond', name: 'ライギョ',       hp: 285,  res: 12, pull: 14, esc: .35, diff: 4, exp: 50,   price: 320,   size: [60, 90],  w: 10, tags: ['大物'], likes: ['popper', 'worm'],   color: '#4c5a3a', shape: 'long' },
  { id: 'b_namazu', spot: 'pond', name: '沼の主 ドロカブト', hp: 650, res: 14, pull: 15, esc: .25, diff: 4, exp: 320, price: 2500, size: [100, 130], w: 0, tags: ['大物', '根魚'], likes: ['worm', 'crank'], color: '#3d3a2c', shape: 'long', boss: true,
    bossText: '泥をまとった兜のような頭。池の底で何十年も生きている。' },

  // 霧吹き渓谷
  { id: 'amago',    spot: 'valley', name: 'アマゴ',       hp: 180,  res: 12, pull: 11, esc: .30, diff: 2, exp: 32,   price: 200,   size: [18, 28],  w: 30, tags: ['警戒'], likes: ['spinner', 'minnow'], color: '#b38f7a', shape: 'slim' },
  { id: 'yamame',   spot: 'valley', name: 'ヤマメ',       hp: 195,  res: 13, pull: 12, esc: .35, diff: 2, exp: 35,   price: 220,   size: [18, 30],  w: 30, tags: ['警戒', '回遊'], likes: ['spinner', 'minnow'], color: '#a6a088', shape: 'slim' },
  { id: 'iwana',    spot: 'valley', name: 'イワナ',       hp: 270,  res: 16, pull: 15, esc: .25, diff: 3, exp: 48,   price: 280,   size: [25, 45],  w: 25, tags: ['根魚'], likes: ['minnow', 'spoon'],  color: '#7d7a5c', shape: 'normal' },
  { id: 'sakuramasu',spot: 'valley', name: 'サクラマス',  hp: 450, res: 20, pull: 20, esc: .35, diff: 4, exp: 90,   price: 900,   size: [45, 65],  w: 8,  tags: ['回遊', '大物'], likes: ['spoon', 'minnow'], color: '#c7a3ad', shape: 'normal' },
  { id: 'b_iwana',  spot: 'valley', name: '幻の白髭イワナ', hp: 1260, res: 24, pull: 26, esc: .30, diff: 5, exp: 600, price: 4000, size: [60, 80], w: 0, tags: ['大物', '警戒', '根魚'], likes: ['minnow'], color: '#e6e2d3', shape: 'normal', boss: true,
    bossText: '霧の奥で目撃される白い巨体。姿を見た者は少ない。' },

  { id: 'ginmekki', spot: 'valley', name: 'ギンメッキ',   hp: 4,   res: 0,  pull: 5,  esc: .45, diff: 1, exp: 250,  price: 200,   size: [14, 20],  w: 4,  tags: ['回遊'], likes: ['spinner'], color: '#c8d0dc', shape: 'slim', metal: true,
    rareText: '銀色に輝く小魚。めったに姿を見せず、すぐに逃げてしまう。' },

  // 潮風の港
  { id: 'aji',      spot: 'harbor', name: 'アジ',         hp: 210,  res: 15, pull: 13, esc: .20, diff: 1, exp: 40,   price: 120,   size: [15, 30],  w: 30, tags: ['回遊'], likes: ['jig', 'spoon'],     color: '#a9b8bf', shape: 'slim' },
  { id: 'mebaru',   spot: 'harbor', name: 'メバル',       hp: 285,  res: 20, pull: 15, esc: .20, diff: 2, exp: 55,   price: 220,   size: [18, 30],  w: 25, tags: ['根魚', '警戒'], likes: ['worm', 'minnow'], color: '#6a5a4a', shape: 'round' },
  { id: 'kurodai',  spot: 'harbor', name: 'クロダイ',     hp: 450, res: 26, pull: 20, esc: .30, diff: 3, exp: 85,   price: 450,   size: [30, 50],  w: 20, tags: ['警戒', '根魚'], likes: ['worm', 'crank'], color: '#4a4f55', shape: 'round' },
  { id: 'seabass',  spot: 'harbor', name: 'シーバス',     hp: 540, res: 28, pull: 24, esc: .35, diff: 3, exp: 110,  price: 600,   size: [50, 80],  w: 15, tags: ['回遊'], likes: ['minnow', 'jig'],    color: '#b4c0c8', shape: 'normal' },
  { id: 'b_seabass',spot: 'harbor', name: '港の番人 鉄面', hp: 1800, res: 34, pull: 32, esc: .35, diff: 5, exp: 900, price: 6000, size: [90, 115], w: 0, tags: ['大物', '回遊'], likes: ['minnow'], color: '#8796a3', shape: 'normal', boss: true,
    bossText: '何本ものルアーを口に残した歴戦の大型魚。' },

  { id: 'mirroraji', spot: 'harbor', name: 'ミラーアジ',  hp: 5,   res: 0,  pull: 8,  esc: .45, diff: 1, exp: 450,  price: 400,   size: [18, 28],  w: 4,  tags: ['回遊'], likes: ['jig'], color: '#c8d0dc', shape: 'normal', metal: true,
    rareText: '鏡のような体で光を跳ね返す。釣れたら港じゅうの噂になる。' },

  // 荒波の磯
  { id: 'kasago',   spot: 'rocks', name: 'カサゴ',        hp: 420, res: 30, pull: 22, esc: .15, diff: 2, exp: 90,   price: 300,   size: [18, 30],  w: 30, tags: ['根魚'], likes: ['worm'],             color: '#b5543c', shape: 'round' },
  { id: 'ishidai',  spot: 'rocks', name: 'イシダイ',      hp: 660, res: 38, pull: 30, esc: .30, diff: 3, exp: 140,  price: 900,   size: [35, 60],  w: 25, tags: ['根魚', '大物'], likes: ['worm', 'crank'], color: '#7d8590', shape: 'round' },
  { id: 'hirasuzuki',spot: 'rocks', name: 'ヒラスズキ',   hp: 720, res: 36, pull: 32, esc: .40, diff: 4, exp: 160,  price: 1100,  size: [60, 90],  w: 20, tags: ['回遊', '警戒'], likes: ['minnow', 'popper'], color: '#c4ccd2', shape: 'normal' },
  { id: 'buri',     spot: 'rocks', name: 'ブリ',          hp: 900, res: 40, pull: 38, esc: .30, diff: 4, exp: 200,  price: 1500,  size: [70, 100], w: 12, tags: ['回遊', '大物'], likes: ['jig', 'popper'], color: '#6f8fa8', shape: 'long' },
  { id: 'b_hiramasa',spot: 'rocks', name: '磯の暴君 荒神', hp: 2700, res: 46, pull: 46, esc: .35, diff: 5, exp: 1600, price: 12000, size: [110, 150], w: 0, tags: ['大物', '回遊'], likes: ['popper', 'jig'], color: '#d6b34a', shape: 'long', boss: true,
    bossText: '岩をも砕く突進力を持つ大型魚。磯の釣り人たちが恐れる存在。' },

  { id: 'platinadai', spot: 'rocks', name: 'プラチナダイ', hp: 6,  res: 0,  pull: 10, esc: .45, diff: 1, exp: 800,  price: 800,   size: [25, 40],  w: 3,  tags: ['警戒'], likes: ['crank'], color: '#c8d0dc', shape: 'round', metal: true,
    rareText: '白金色の鯛。磯の釣り人たちの間で幻と呼ばれている。' },

  // 沖の大渦
  { id: 'shiira',   spot: 'ocean', name: 'シイラ',        hp: 780, res: 40, pull: 36, esc: .35, diff: 3, exp: 200,  price: 800,   size: [80, 130], w: 30, tags: ['回遊'], likes: ['popper', 'minnow'], color: '#7fbf5a', shape: 'long' },
  { id: 'katsuo',   spot: 'ocean', name: 'カツオ',        hp: 900, res: 44, pull: 40, esc: .30, diff: 3, exp: 230,  price: 1000,  size: [50, 80],  w: 30, tags: ['回遊'], likes: ['jig'],              color: '#4d6b8a', shape: 'fat' },
  { id: 'gt',       spot: 'ocean', name: 'ロウニンアジ',  hp: 1260, res: 52, pull: 50, esc: .35, diff: 4, exp: 330,  price: 2000,  size: [80, 130], w: 20, tags: ['大物', '回遊'], likes: ['popper'], color: '#6d7a82', shape: 'round' },
  { id: 'maguro',   spot: 'ocean', name: 'クロマグロ',    hp: 1800, res: 58, pull: 58, esc: .30, diff: 5, exp: 500,  price: 5000,  size: [120, 200], w: 8, tags: ['大物'], likes: ['jig', 'popper'],      color: '#2f3f5c', shape: 'fat' },
  { id: 'goldfin',  spot: 'ocean', name: 'ゴールドフィン', hp: 8,  res: 0,  pull: 12, esc: .45, diff: 1, exp: 1400, price: 1500,  size: [40, 60],  w: 3,  tags: ['回遊'], likes: ['popper'], color: '#e4b640', shape: 'fat', metal: true,
    rareText: '黄金のヒレを持つ伝説の魚。一生に一度会えるかどうか。' },
  { id: 'b_kajiki', spot: 'ocean', name: '大渦の王 蒼角', hp: 4800, res: 64, pull: 64, esc: .35, diff: 5, exp: 3000, price: 30000, size: [250, 350], w: 0, tags: ['大物', '回遊'], likes: ['popper', 'jig'], color: '#2f6fb0', shape: 'sword', boss: true,
    bossText: '大渦の中心に棲む、青い角を持つ海の王。' },
];

// ---- 釣り技 -----------------------------------------------------
// pow: 威力倍率  mp: 消費集中力  acc: 成功率  good: 相性の良い魚タグ
// ten: テンション変化  hits: 攻撃回数  effect: 特殊効果
export const SKILLS = [
  { id: 'tadamaki', name: 'ただ巻き',        lv: 1,  mp: 2, pow: 1.3, acc: 95, ten: 6,   good: ['回遊'],
    desc: '一定の速さで巻く基本技。失敗しにくい。' },
  { id: 'drag',     name: 'ドラグ調整',      lv: 3,  mp: 2, pow: 0,   acc: 100, ten: -45, good: [],
    desc: 'ドラグを緩めてテンションを大きく下げる。ラインブレイク対策。' },
  { id: 'twitch',   name: 'トゥイッチ',      lv: 5,  mp: 3, pow: 1.7, acc: 85, ten: 8,   good: ['警戒'],
    desc: '竿先を小刻みに動かす。警戒心の強い魚に効く。' },
  { id: 'stopgo',   name: 'ストップ＆ゴー',  lv: 7,  mp: 4, pow: 1.4, acc: 90, ten: 4,   good: ['根魚'], effect: 'calm',
    desc: '巻いて止めてを繰り返す。次のターン魚が暴れにくくなる。' },
  { id: 'jerk',     name: 'ジャーク',        lv: 9,  mp: 5, pow: 2.3, acc: 75, ten: 16,  good: ['回遊'],
    desc: '竿を大きくあおる強技。テンションが上がりやすい。' },
  { id: 'fastret',  name: '高速リトリーブ',  lv: 12, mp: 6, pow: 1.1, acc: 85, ten: 12,  good: ['回遊'], hits: 2,
    desc: '一気に巻き上げる。2回連続で魚を弱らせる。' },
  { id: 'pumping',  name: 'ポンピング',      lv: 15, mp: 7, pow: 2.6, acc: 85, ten: 14,  good: ['大物', '根魚'],
    desc: '竿の弾力で魚を浮かせる。大物・根魚に強い。' },
  { id: 'fullcast', name: 'フルキャスト',    lv: 18, mp: 9, pow: 3.4, acc: 60, ten: 10,  good: [],
    desc: '遠投して誘い直す大技。当たれば大きいが外れやすい。' },
];

// ---- 装備 -------------------------------------------------------
// spot: その釣り場が解放されるとショップに並ぶ
// ロッド  atk:攻撃力  hook:フッキング力(逃走率を下げる%)
export const RODS = [
  { id: 'r1', name: '竹ののべ竿',         price: 0,     spot: 0, atk: 3,  hook: 0 },
  { id: 'r2', name: 'グラスロッド',       price: 400,   spot: 0, atk: 8,  hook: 5 },
  { id: 'r3', name: 'カーボンロッド',     price: 1500,  spot: 1, atk: 14, hook: 10 },
  { id: 'r4', name: '渓流ロッド 疾風',    price: 3500,  spot: 2, atk: 20, hook: 15 },
  { id: 'r5', name: 'シーバスロッド',     price: 7000,  spot: 3, atk: 27, hook: 18 },
  { id: 'r6', name: '磯竿 波切',          price: 14000, spot: 4, atk: 34, hook: 22 },
  { id: 'r7', name: 'オフショアロッド 剛',price: 28000, spot: 5, atk: 42, hook: 28 },
];
// リール  def:踏ん張り(スタミナ減少を軽減)  drag:毎ターンのテンション自然減少
export const REELS = [
  { id: 'e1', name: '古びたリール',       price: 0,     spot: 0, def: 1,  drag: 3 },
  { id: 'e2', name: 'スピニング2000',     price: 350,   spot: 0, def: 4,  drag: 5 },
  { id: 'e3', name: 'スピニング3000',     price: 1300,  spot: 1, def: 8,  drag: 6 },
  { id: 'e4', name: 'スピニング4000HG',   price: 3500,  spot: 2, def: 12, drag: 8 },
  { id: 'e5', name: '大型スピニング',     price: 8000,  spot: 3, def: 17, drag: 10 },
  { id: 'e6', name: '剛力ベイトリール',   price: 18000, spot: 4, def: 23, drag: 12 },
  { id: 'e7', name: '深海ドラグ 鯨',      price: 30000, spot: 5, def: 30, drag: 15 },
];
// ライン  lb:強度(魚の引きの強さと比べてテンションの上がり方が変わる)
export const LINES = [
  { id: 'l1', name: 'ナイロン 4lb',  price: 0,     spot: 0, lb: 4 },
  { id: 'l2', name: 'ナイロン 8lb',  price: 150,   spot: 0, lb: 8 },
  { id: 'l3', name: 'フロロ 12lb',   price: 600,   spot: 1, lb: 13 },
  { id: 'l4', name: 'PE 1号',        price: 2000,  spot: 2, lb: 20 },
  { id: 'l5', name: 'PE 2号',        price: 5000,  spot: 3, lb: 30 },
  { id: 'l6', name: 'PE 4号',        price: 12000, spot: 4, lb: 48 },
  { id: 'l7', name: 'PE 6号',        price: 25000, spot: 5, lb: 70 },
];
// ルアー  type:種類  atk:攻撃力
export const LURES = [
  { id: 'u1',  name: '小型スプーン',       price: 0,     spot: 0, type: 'spoon',   atk: 2 },
  { id: 'u2',  name: 'くるくるスピナー',   price: 100,   spot: 0, type: 'spinner', atk: 3 },
  { id: 'u3',  name: 'ストレートワーム',   price: 120,   spot: 0, type: 'worm',    atk: 3 },
  { id: 'u4',  name: 'フローティングミノー', price: 300, spot: 0, type: 'minnow',  atk: 5 },
  { id: 'u5',  name: 'ずんぐりクランク',   price: 450,   spot: 1, type: 'crank',   atk: 7 },
  { id: 'u6',  name: 'ポッパー',           price: 600,   spot: 1, type: 'popper',  atk: 7 },
  { id: 'u7',  name: '重めのスプーン',     price: 1200,  spot: 2, type: 'spoon',   atk: 11 },
  { id: 'u8',  name: 'シンキングミノー',   price: 1800,  spot: 2, type: 'minnow',  atk: 12 },
  { id: 'u9',  name: 'メタルジグ 30g',     price: 2500,  spot: 3, type: 'jig',     atk: 15 },
  { id: 'u10', name: '高比重ワーム',       price: 2800,  spot: 3, type: 'worm',    atk: 15 },
  { id: 'u11', name: 'ダイビングペンシル', price: 6000,  spot: 4, type: 'popper',  atk: 20 },
  { id: 'u12', name: 'ディープクランク',   price: 6000,  spot: 4, type: 'crank',   atk: 20 },
  { id: 'u13', name: '大型メタルジグ',     price: 12000, spot: 5, type: 'jig',     atk: 26 },
  { id: 'u14', name: '大型ポッパー',       price: 14000, spot: 5, type: 'popper',  atk: 27 },
  { id: 'u15', name: 'マグナムミノー',     price: 14000, spot: 5, type: 'minnow',  atk: 26 },
];

// ---- 道具（消耗品） ----------------------------------------------
export const ITEMS = [
  { id: 'onigiri', name: 'おにぎり',       price: 30,   desc: 'スタミナを40回復',          use: 'battle_field', hp: 40 },
  { id: 'bento',   name: '釣り人弁当',     price: 150,  desc: 'スタミナを150回復',         use: 'battle_field', hp: 150 },
  { id: 'coffee',  name: '缶コーヒー',     price: 60,   desc: '集中力を12回復',            use: 'battle_field', mp: 12 },
  { id: 'energy',  name: 'エナジードリンク', price: 250, desc: '集中力を40回復',            use: 'battle_field', mp: 40 },
  { id: 'hook',    name: '新品のフック',   price: 120,  desc: 'この戦闘中、魚が外れにくくなる', use: 'battle', effect: 'hook' },
  { id: 'net',     name: '大型タモ網',     price: 200,  desc: 'この戦闘中、取り込みが必ず成功する', use: 'battle', effect: 'net' },
];

// ---- 成長 -------------------------------------------------------
export const GROWTH = {
  hp:  lv => 26 + lv * 6,
  mp:  lv => 6 + lv * 2,
  str: lv => 4 + lv * 2,
  def: lv => Math.floor(lv / 2),
  // 次のレベルまでに必要な経験値
  next: nextExp,
  maxLv: 30,
};

// ---- バトル調整値 ------------------------------------------------
export const BATTLE = {
  expRate: 2.5,          // 釣り上げた時の経験値倍率（魚データの exp × この値）
  goldRate: 3,           // 釣り上げた時のお金の倍率（魚の値段 × この値）
  metalCrit: 0.12,       // レア魚に「完璧なアワセ」が出る確率（出れば一撃）
  breakAt: 100,          // テンションがこの値に達するとラインブレイク
  reelTension: 8,        // 「釣る」で上がるテンション
  tensionBonusDiv: 160,  // テンションによるダメージ補正（1 + テンション/この値）
  lureLikeBonus: 1.4,    // 好きなルアーの倍率
  skillGoodBonus: 1.5,   // 相性の良い釣り技の倍率
  // 魚の行動: [行動ID, 重み]
  fishActions: [['pull', 45], ['run', 20], ['thrash', 22], ['rest', 13]],
  pullTension: 13,       // 「引く」で上がるテンションの基準値
  runTension: 24,        // 「走る」で上がるテンションの基準値
};
