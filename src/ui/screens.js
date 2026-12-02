// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { FISH, GROWTH, ITEMS, LINES, LURES, LURE_TYPES, REELS, RODS, SKILLS, SPOTS } from '../data/content.js';
import { G, byId, deleteSave, fullRecover, hasSave, loadGame, resetGame, saveGame, stats, unlockedSpots } from '../core/state.js';
import { Sound } from '../audio/audio.js';
import { PX } from '../render/pixel.js';
import { INN_POS, MAPS, START_POS, regionAt, regionName } from '../world/map.js';
import { encodeSave, decodeSave } from '../core/save.ts';
import { Field } from '../field/field.js';
import { Battle } from '../battle/battle.js';
// =============================================================
// ROUGH FISHING ― 画面遷移（タイトル・町・釣り場・ショップ・図鑑など）
// =============================================================

export const Settings = { fast: false };
try { Object.assign(Settings, JSON.parse(localStorage.getItem('roughFishing.settings') || '{}')); } catch (e) { /* noop */ }
export function saveSettings() { try { localStorage.setItem('roughFishing.settings', JSON.stringify(Settings)); } catch (e) { /* noop */ } }

export let currentBattle = null;
export const getBattle = () => currentBattle;
export const $ = sel => document.querySelector(sel);

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
}

// 画面内の確認ダイアログ（confirm() が使えない環境向け）
export function ask(text, yes = 'はい', no = 'いいえ') {
  return new Promise(res => {
    const d = document.createElement('div');
    d.className = 'dialog';
    d.innerHTML = `<div class="dialog-box"><p>${text}</p><div class="dialog-btns">
      <button class="sub" data-v="0">${no}</button><button class="big" data-v="1">${yes}</button></div></div>`;
    d.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; d.remove(); res(b.dataset.v === '1'); };
    document.body.appendChild(d);
  });
}

export function toast(html, ms = 2200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = html;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function headerHTML() {
  const s = stats();
  const next = GROWTH.next(G.lv);
  return `<div class="hud">
    <div class="hud-l"><b>Lv ${G.lv}</b><div class="bar thin"><div class="bar-in exp" style="width:${G.lv >= GROWTH.maxLv ? 100 : G.exp / next * 100}%"></div></div></div>
    <div class="hud-m">
      <span>スタミナ <b>${G.hp}</b>/${s.maxHp}</span>
      <span>集中力 <b>${G.mp}</b>/${s.maxMp}</span>
    </div>
    <div class="hud-r">${G.gold.toLocaleString()} <small>G</small></div>
  </div>`;
}

export function currentTrack() { return G.pos && regionAt(G.pos.map, G.pos.x, G.pos.y) ? 'field' : 'town'; }
export function render(html, track = currentTrack()) {
  Sound.music(track);
  const v = $('#view');
  v.innerHTML = html;
  showScreen('field');
  return v;
}

// メニュー画面の「もどる」の戻り先（建物から来たらマップ、メニューから来たらメニュー）
export let returnTo = () => mapScreen();
export const backBtn = label => `<button class="back-btn" data-back>${label || 'もどる'}</button>`;

// ---------- タイトル ----------
export function titleScreen() {
  showScreen('title');
  const tf = $('#title-fish');
  if (tf && !tf.src) tf.src = PX.fishURL(byId(FISH, 'b_koi'), 5);
  Sound.music('town');
  $('#btn-continue').disabled = !hasSave();
}

// ---------- マップ ----------
export function mapScreen() {
  returnTo = () => mapScreen();
  Field.open();
}

// ---------- メニュー（マップ上の「メニュー」ボタン） ----------
export function menuScreen() {
  returnTo = () => menuScreen();
  const dexCount = Object.keys(G.dex).length;
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>メニュー</h2>
      <p class="lead">現在地：${regionName(G.pos.map, G.pos.x, G.pos.y)}</p>
      <div class="menu">
        <button data-go="item">道具</button>
        <button data-go="equip">装備</button>
        <button data-go="dex">魚図鑑 <small>${dexCount}/${FISH.length}</small></button>
        <button data-go="status">釣り人の記録</button>
        <button data-go="help">遊び方</button>
        <button data-go="settings" class="sub">設定</button>
      </div>
      ${backBtn('とじる')}
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return mapScreen();
    const b = e.target.closest('[data-go]'); if (!b) return;
    ({ item: fieldItemScreen, equip: () => equipScreen(), dex: () => dexScreen(), status: statusScreen,
       help: () => helpScreen(menuScreen), settings: settingsScreen })[b.dataset.go]();
  };
}

// ---------- 宿屋 ----------
export function innPrice() { return 5 + G.lv * 3; }
export function innScreen() {
  returnTo = () => mapScreen();
  const s = stats(), price = innPrice();
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>宿屋</h2>
      <p class="lead">「いらっしゃい。ひと晩 <b>${price}G</b> だよ。<br>ぐっすり眠れば、スタミナも集中力も元どおりさ。」</p>
      <div class="menu">
        <button class="big" data-stay>泊まる（${price}G）</button>
      </div>
      ${backBtn('店を出る')}
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return mapScreen();
    if (!e.target.closest('[data-stay]')) return;
    if (G.gold >= price) { G.gold -= price; toast('ぐっすり眠った。<br>スタミナと集中力が回復した！'); }
    else toast('「お代はツケにしとくよ」<br>スタミナと集中力が回復した！', 2600);
    fullRecover(); saveGame(); Sound.sfx('heal');
    innScreen();
  };
}

export function startBattle(fish) {
  currentBattle = new Battle(fish, (result) => {
    currentBattle = null;
    if (result === 'exhaust') {
      G.pos = Object.assign({}, INN_POS);
      fullRecover(); saveGame();
      mapScreen();
      Field.say(['へとへとになって倒れてしまった……', '気がつくと宿屋の前にいた。<br>スタミナと集中力が回復した。']);
    } else {
      mapScreen();
    }
  });
  currentBattle.start();
}

// ---------- 道具（マップで使う） ----------
export function fieldItemScreen() {
  const s = stats();
  const usable = ITEMS.filter(it => it.use === 'battle_field' && (G.items[it.id] || 0) > 0);
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>道具</h2>
      <div class="list">
        ${usable.length ? usable.map(it => `<button class="row" data-id="${it.id}">
          <span class="r1"><b>${it.name}</b><em>×${G.items[it.id]}</em></span><span class="r2">${it.desc}</span></button>`).join('')
          : '<p class="empty">使える道具がない</p>'}
      </div>
      <p class="hint small">フックとタモ網は戦闘中に使えます。</p>
      ${backBtn()}
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return returnTo();
    const b = e.target.closest('[data-id]'); if (!b) return;
    const it = byId(ITEMS, b.dataset.id);
    G.items[it.id]--;
    if (it.hp) G.hp = Math.min(s.maxHp, G.hp + it.hp);
    if (it.mp) G.mp = Math.min(s.maxMp, G.mp + it.mp);
    Sound.sfx('heal');
    saveGame();
    toast(`${it.name}を使った。`);
    fieldItemScreen();
  };
}

// ---------- ショップ ----------
export const SHOP_TABS = [
  ['rod', 'ロッド', RODS], ['reel', 'リール', REELS], ['line', 'ライン', LINES], ['lure', 'ルアー', LURES], ['item', '道具', ITEMS],
];
export function gearSpec(kind, g) {
  if (kind === 'rod')  return `攻撃 +${g.atk}　フッキング ${g.hook}%`;
  if (kind === 'reel') return `踏ん張り +${g.def}　ドラグ ${g.drag}`;
  if (kind === 'line') return `強度 ${g.lb}lb`;
  if (kind === 'lure') return `${LURE_TYPES[g.type]}　攻撃 +${g.atk}`;
  return g.desc;
}
export function shopScreen(tab) {
  const maxSpot = unlockedSpots().length - 1;
  const [, , list] = SHOP_TABS.find(t => t[0] === tab);
  const rows = list.filter(g => g.price > 0 && (g.spot === undefined || g.spot <= maxSpot));
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>釣具店</h2>
      <div class="tabs">${SHOP_TABS.map(t => `<button data-tab="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>
      <div class="list">
        ${rows.map(g => {
          const owned = tab !== 'item' && G.owned[tab].includes(g.id);
          const cnt = tab === 'item' ? (G.items[g.id] || 0) : 0;
          return `<div class="row shop-row">
            <div class="info"><span class="r1"><b>${g.name}</b>${tab === 'item' ? `<em>所持 ${cnt}</em>` : ''}</span><span class="r2">${gearSpec(tab, g)}</span></div>
            ${owned ? '<span class="owned">購入済</span>'
              : `<button class="buy" data-id="${g.id}" ${G.gold < g.price ? 'disabled' : ''}>${g.price.toLocaleString()}G</button>`}
          </div>`;
        }).join('')}
      </div>
      <p class="hint small">新しい釣り場が解放されると品ぞろえが増えます。</p>
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return returnTo();
    const t = e.target.closest('[data-tab]'); if (t) return shopScreen(t.dataset.tab);
    const b = e.target.closest('.buy'); if (!b || b.disabled) return;
    const g = byId(list, b.dataset.id);
    if (G.gold < g.price) return;
    G.gold -= g.price;
    Sound.sfx('coin');
    if (tab === 'item') { G.items[g.id] = (G.items[g.id] || 0) + 1; toast(`${g.name}を買った。`); }
    else {
      G.owned[tab].push(g.id);
      toast(`${g.name}を買った！<br><small>装備画面で付け替えよう</small>`);
    }
    saveGame();
    shopScreen(tab);
  };
}

// ---------- 魚を売る ----------
export function sellScreen() {
  const total = G.cooler.reduce((s, c) => s + c.price, 0);
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>魚を売る</h2>
      <p class="lead">クーラーボックス：${G.cooler.length}匹</p>
      <div class="list">
        ${G.cooler.length ? G.cooler.map((c, i) => {
          const f = byId(FISH, c.id);
          return `<div class="row shop-row"><div class="info"><span class="r1"><b>${f.boss ? '👑 ' : ''}${f.name}</b></span><span class="r2">${c.size}cm</span></div>
            <button class="buy" data-i="${i}">${c.price.toLocaleString()}G</button></div>`;
        }).join('') : '<p class="empty">クーラーボックスは空っぽだ</p>'}
      </div>
      ${G.cooler.length ? `<button class="big" data-all>すべて売る（${total.toLocaleString()}G）</button>` : ''}
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return returnTo();
    if (e.target.closest('[data-all]')) {
      G.gold += total; G.cooler = []; saveGame(); Sound.sfx('coin');
      toast(`${total.toLocaleString()}G で売れた！`);
      return sellScreen();
    }
    const b = e.target.closest('[data-i]'); if (!b) return;
    const c = G.cooler.splice(+b.dataset.i, 1)[0];
    G.gold += c.price; saveGame(); Sound.sfx('coin');
    toast(`${c.price.toLocaleString()}G で売れた。`);
    sellScreen();
  };
}

// ---------- 装備 ----------
export const SLOTS = [['rod', 'ロッド', RODS], ['reel', 'リール', REELS], ['line', 'ライン', LINES], ['lure', 'ルアー', LURES]];
export function equipScreen(back = () => returnTo(), open = null) {
  const s = stats();
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>装備</h2>
      <div class="stat-grid">
        <div><span>攻撃</span><b>${s.atk}</b></div>
        <div><span>踏ん張り</span><b>${s.def}</b></div>
        <div><span>フッキング</span><b>${s.hook}%</b></div>
        <div><span>ドラグ</span><b>${s.drag}</b></div>
        <div><span>ライン強度</span><b>${s.lb}lb</b></div>
      </div>
      ${SLOTS.map(([k, label, list]) => {
        const cur = byId(list, G.equip[k]);
        return `<div class="slot ${open === k ? 'open' : ''}">
          <button class="slot-head" data-slot="${k}"><span class="slot-k">${label}</span><span class="slot-v"><b>${cur.name}</b><small>${gearSpec(k, cur)}</small></span><span class="chev">${open === k ? '▲' : '▼'}</span></button>
          ${open === k ? `<div class="slot-list">${G.owned[k].map(id => byId(list, id)).map(g => `
            <button class="row" data-k="${k}" data-id="${g.id}" ${g.id === cur.id ? 'disabled' : ''}>
              <span class="r1"><b>${g.name}</b><em>${g.id === cur.id ? '装備中' : ''}</em></span><span class="r2">${gearSpec(k, g)}</span></button>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}
      <p class="hint small">ルアーは魚ごとに「好物」があります。図鑑で確認できます。</p>
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return back();
    const h = e.target.closest('[data-slot]');
    if (h) return equipScreen(back, open === h.dataset.slot ? null : h.dataset.slot);
    const r = e.target.closest('[data-k]');
    if (r && !r.disabled) {
      G.equip[r.dataset.k] = r.dataset.id;
      const st = stats();
      G.hp = Math.min(G.hp, st.maxHp); G.mp = Math.min(G.mp, st.maxMp);
      saveGame();
      equipScreen(back, null);
    }
  };
}

// ---------- 図鑑 ----------
export function stars(n, max = 5) { return '★'.repeat(n) + '<span class="dim">' + '★'.repeat(max - n) + '</span>'; }
export function rank(v, steps) { let r = 1; for (const s of steps) if (v >= s) r++; return Math.min(5, r); }
export function dexScreen(detail = null) {
  if (detail) return dexDetail(detail);
  const total = FISH.length, got = Object.keys(G.dex).length;
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>魚図鑑 <small>${got}/${total}（${Math.floor(got / total * 100)}%）</small></h2>
      ${SPOTS.map(sp => `
        <h3>${sp.name}${G.lv < sp.lv ? ' <small>（未解放）</small>' : ''}</h3>
        <div class="dex-grid">
          ${FISH.filter(f => f.spot === sp.id).map(f => {
            const d = G.dex[f.id];
            return `<button class="dex-cell ${d ? 'got' : ''} ${f.boss ? 'boss' : ''} ${f.metal ? 'metal' : ''}" data-id="${f.id}" ${d ? '' : 'disabled'}>
              <img class="px" src="${PX.fishURL(f, 4, !d)}" alt="">
              <span>${d ? f.name : (f.boss ? '👑 ？？？' : f.metal ? '✦ ？？？' : '？？？')}</span></button>`;
          }).join('')}
        </div>`).join('')}
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return returnTo();
    const b = e.target.closest('[data-id]'); if (b && !b.disabled) dexDetail(b.dataset.id);
  };
}
export function dexDetail(id) {
  const f = byId(FISH, id), d = G.dex[id];
  const v = render(`${headerHTML()}
    <div class="panel dex-detail">
      <h2>${f.boss ? '👑 ' : ''}${f.name}</h2>
      <div class="dex-pic" style="--w1:${byId(SPOTS, f.spot).color[0]};--w2:${byId(SPOTS, f.spot).color[1]}"><img class="px" src="${PX.fishURL(f, 6)}" alt=""></div>
      ${f.metal ? `<p class="lead"><b>レア魚</b>：${f.rareText}</p>` : ''}
      ${f.bossText ? `<p class="lead">${f.bossText}</p>` : ''}
      <table class="dex-table">
        <tr><th>釣った数</th><td>${d.count}匹</td><th>最大</th><td>${d.max}cm</td></tr>
        <tr><th>体力</th><td colspan="3">${stars(rank(f.hp, [120, 270, 600, 1500]))}</td></tr>
        <tr><th>抵抗力</th><td colspan="3">${stars(rank(f.res, [6, 14, 26, 44]))}</td></tr>
        <tr><th>引きの強さ</th><td colspan="3">${stars(rank(f.pull, [6, 14, 26, 44]))}</td></tr>
        <tr><th>逃走率</th><td colspan="3">${stars(rank(f.esc, [.16, .21, .31, .36]))}</td></tr>
        <tr><th>釣り上げ難易度</th><td colspan="3">${stars(f.diff)}</td></tr>
        <tr><th>性質</th><td colspan="3">${f.tags.join('・')}</td></tr>
        <tr><th>好きなルアー</th><td colspan="3">${f.likes.map(t => LURE_TYPES[t]).join('・')}</td></tr>
        <tr><th>効く釣り技</th><td colspan="3">${SKILLS.filter(s => s.good.some(t => f.tags.includes(t))).map(s => s.name).join('・') || '―'}</td></tr>
      </table>
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => { if (e.target.closest('[data-back]')) dexScreen(); };
}

// ---------- 記録 ----------
export function statusScreen() {
  const s = stats();
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>釣り人の記録</h2>
      <div class="stat-grid">
        <div><span>レベル</span><b>${G.lv}</b></div>
        <div><span>次まで</span><b>${G.lv >= GROWTH.maxLv ? '―' : GROWTH.next(G.lv) - G.exp}</b></div>
        <div><span>腕力</span><b>${GROWTH.str(G.lv)}</b></div>
        <div><span>攻撃</span><b>${s.atk}</b></div>
        <div><span>釣った数</span><b>${G.stats.caught}</b></div>
        <div><span>逃した数</span><b>${G.stats.lost}</b></div>
      </div>
      <h3>釣り技</h3>
      <div class="list">
        ${SKILLS.map(sk => `<div class="row ${sk.lv > G.lv ? 'locked' : ''}">
          <span class="r1"><b>${sk.lv > G.lv ? '？？？' : sk.name}</b><em>${sk.lv > G.lv ? `Lv ${sk.lv}` : `集中 ${sk.mp}`}</em></span>
          ${sk.lv > G.lv ? '' : `<span class="r2">${sk.desc}（威力 ${sk.pow ? '×' + sk.pow : '―'}／成功率 ${sk.acc}%${sk.good.length ? '／得意：' + sk.good.join('・') : ''}）</span>`}
        </div>`).join('')}
      </div>
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => { if (e.target.closest('[data-back]')) returnTo(); };
}

// ---------- 設定 ----------
export function settingsScreen() {
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>設定</h2>
      <div class="menu">
        <button data-s="bgm">BGM：${Sound.opt.bgm ? 'ON' : 'OFF'}</button>
        <button data-s="sfx">効果音：${Sound.opt.sfx ? 'ON' : 'OFF'}</button>
        <button data-s="fast">メッセージ速度：${Settings.fast ? 'はやい' : 'ふつう'}</button>
        <button data-s="help">遊び方</button>
        <button data-s="export">引き継ぎコードを書き出す</button>
        <button data-s="import">引き継ぎコードを読み込む</button>
        <button data-s="reset" class="danger">セーブデータを消す</button>
      </div>
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return returnTo();
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'bgm' || b.dataset.s === 'sfx') { Sound.toggle(b.dataset.s); return settingsScreen(); }
    if (b.dataset.s === 'fast') { Settings.fast = !Settings.fast; saveSettings(); settingsScreen(); }
    if (b.dataset.s === 'help') helpScreen(settingsScreen);
    if (b.dataset.s === 'export') return exportScreen(settingsScreen);
    if (b.dataset.s === 'import') return importScreen(settingsScreen);
    if (b.dataset.s === 'reset') ask('本当にセーブデータを消しますか？', '消す', 'やめる').then(ok => { if (ok) { deleteSave(); resetGame(); titleScreen(); } });
  };
}

// ---------- 引き継ぎコード ----------
export function exportScreen(back) {
  saveGame();
  const code = encodeSave(G);
  const v = render(`<div class="panel">
    <h2>引き継ぎコード（書き出し）</h2>
    <p class="lead">このコードを別の端末やブラウザで読み込むと、続きから遊べます。メモアプリなどに保存しておくと、万一のときも安心です。</p>
    <textarea class="code" readonly>${code}</textarea>
    <div class="menu"><button class="big" data-copy>コピーする</button></div>
    <p class="hint small">コピーできないときは、枠の中を長押しして「すべてを選択」→「コピー」してください。</p>
    ${backBtn()}
  </div>`);
  v.onclick = async e => {
    if (e.target.closest('[data-back]')) return back();
    if (e.target.closest('[data-copy]')) {
      try { await navigator.clipboard.writeText(code); toast('コピーしました'); }
      catch (err) { const t = v.querySelector('textarea'); t.focus(); t.select(); toast('自動でコピーできませんでした。<br>選択した文字をコピーしてください。', 3000); }
    }
  };
}
export function importScreen(back) {
  const v = render(`<div class="panel">
    <h2>引き継ぎコード（読み込み）</h2>
    <p class="lead">書き出したコードを貼り付けて「読み込む」を押してください。<br><b>今のセーブは上書きされます。</b></p>
    <textarea class="code" placeholder="RF2-…… で始まるコード"></textarea>
    <p class="err" hidden></p>
    <div class="menu"><button class="big" data-load>読み込む</button></div>
    ${backBtn()}
  </div>`);
  v.onclick = async e => {
    if (e.target.closest('[data-back]')) return back();
    if (!e.target.closest('[data-load]')) return;
    const err = v.querySelector('.err');
    let data;
    try { data = decodeSave(v.querySelector('textarea').value); }
    catch (x) { err.hidden = false; err.textContent = x.message; return; }
    if (!(await ask(`Lv ${data.lv}・所持金 ${data.gold}G のセーブです。<br>読み込みますか？`, '読み込む', 'やめる'))) return;
    resetGame(data);
    if (!G.pos || !MAPS[G.pos.map]) G.pos = Object.assign({}, START_POS);
    saveGame();
    toast('セーブを読み込みました');
    mapScreen();
  };
}

export function helpScreen(back) {
  const v = render(`<div class="panel help">
    <h2>遊び方</h2>
    <h3>マップ</h3>
    <ul>
      <li><b>十字キー</b>で歩く。<b>Aボタン</b>で話す・調べる。</li>
      <li><b>水辺を歩く</b>と、ときどき魚が飛びついてくる。</li>
      <li><b>水に向かってA</b>を押すと、自分で竿を出せる。</li>
      <li>魚を釣り上げると、経験値とお金が手に入る。</li>
      <li>建物の入口に入ると、釣具店・道具屋・宿屋・図鑑館を使える。</li>
      <li>関所の番人は、レベルが上がると通してくれる。</li>
      <li>中盤以降、まれに<b>キラリと光るレア魚</b>がかかる。攻撃はほとんど効かず、すぐ逃げるが、<b>完璧なアワセ</b>なら一発。釣れれば経験値がとても多い。2回攻撃の技が有効。</li>
      <li>釣り場の魚を全部図鑑に載せると、水面に<b>ヌシの影</b>が現れる。</li>
    </ul>
    <h3>バトルの基本</h3>
    <ul>
      <li><b>釣る</b>：リールを巻いて魚を弱らせる。魚の体力が0になると取り込みに挑戦。</li>
      <li><b>釣り技</b>：集中力を使う強力な技。魚の性質と相性があります。</li>
      <li><b>道具</b>：回復やタモ網など。</li>
      <li><b>装備</b>：戦闘中にルアーを付け替えられます（1ターン使用）。</li>
      <li><b>逃げる</b>：魚を逃がして戦闘を終えます。</li>
    </ul>
    <h3>負けになる3つのパターン</h3>
    <ul>
      <li><b>ラインブレイク</b>：テンションが100になるとラインが切れる。</li>
      <li><b>バラシ</b>：魚が暴れた時にフックが外れる。</li>
      <li><b>スタミナ切れ</b>：スタミナ0で宿屋に戻される。</li>
    </ul>
    <h3>テンションのコツ</h3>
    <p>テンションが高いほど魚を大きく弱らせられますが、切れる危険も増えます。赤くなったら「ドラグ調整」で下げましょう。</p>
    <button class="back-btn" data-back>もどる</button>
  </div>`);
  v.onclick = e => { if (e.target.closest('[data-back]')) back(); };
}

// ---------- 起動 ----------
export function boot() {
  $('#btn-new').onclick = async () => {
    if (hasSave() && !(await ask('セーブデータがあります。<br>はじめから遊びますか？', 'はじめから', 'やめる'))) return;
    resetGame(); saveGame();
    helpScreen(mapScreen);
  };
  $('#btn-import').onclick = () => importScreen(titleScreen);
  // HD-2D 試作（必要になった時だけ読み込む。2D版は重くならない）
  $('#btn-hd2d').onclick = async () => {
    const b = $('#btn-hd2d'); b.disabled = true; b.firstChild.textContent = '読み込み中…';
    try {
      if (hasSave() && !G.pos) loadGame();
      const m = await import('../hd2d/hd2d.ts');
      m.openHD2D(() => titleScreen());
    } catch (e) { toast('HD-2D 試作版を開けませんでした。<br>' + (e && e.message ? e.message : ''), 4000); titleScreen(); }
    finally { b.disabled = false; b.firstChild.textContent = 'HD-2D 試作版を見る'; }
  };
  $('#btn-continue').onclick = () => {
    if (!loadGame()) return;
    mapScreen();
  };
  // バトル中、画面タップでメッセージ早送り
  $('#b-scene').addEventListener('click', () => currentBattle && currentBattle.skip());
  $('#b-msg').addEventListener('click', () => currentBattle && currentBattle.skip());
  // 音：最初のタップで有効化（iPhone の制約）。ボタンを押すたびに軽い決定音
  ['pointerdown', 'touchend', 'click'].forEach(ev => document.addEventListener(ev, Sound.unlock, { passive: true }));
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || b.dataset.c || b.dataset.act === 'cast' || b.dataset.act === 'boss' || b.classList.contains('buy') || b.hasAttribute('data-all')) return;
    Sound.sfx(b.matches('[data-back], .back-btn, .back') ? 'back' : 'select');
  });
  PX.init();
  Field.init();
  // iOS のダブルタップ拡大は CSS の touch-action: manipulation で防止
  titleScreen();
}
