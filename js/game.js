// =============================================================
// ROUGH FISHING ― 画面遷移（タイトル・町・釣り場・ショップ・図鑑など）
// =============================================================
'use strict';

const Settings = { fast: false };
try { Object.assign(Settings, JSON.parse(localStorage.getItem('roughFishing.settings') || '{}')); } catch (e) { /* noop */ }
function saveSettings() { try { localStorage.setItem('roughFishing.settings', JSON.stringify(Settings)); } catch (e) { /* noop */ } }

let currentBattle = null;
const $ = sel => document.querySelector(sel);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
}

// 画面内の確認ダイアログ（confirm() が使えない環境向け）
function ask(text, yes = 'はい', no = 'いいえ') {
  return new Promise(res => {
    const d = document.createElement('div');
    d.className = 'dialog';
    d.innerHTML = `<div class="dialog-box"><p>${text}</p><div class="dialog-btns">
      <button class="sub" data-v="0">${no}</button><button class="big" data-v="1">${yes}</button></div></div>`;
    d.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; d.remove(); res(b.dataset.v === '1'); };
    document.body.appendChild(d);
  });
}

function toast(html, ms = 2200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = html;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

function headerHTML() {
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

function render(html, track = G.spot ? 'field' : 'town') {
  Sound.music(track);
  const v = $('#view');
  v.innerHTML = html;
  showScreen('field');
  return v;
}

// ---------- タイトル ----------
function titleScreen() {
  showScreen('title');
  Sound.music('town');
  $('#btn-continue').disabled = !hasSave();
}

// ---------- 町 ----------
function townScreen() {
  G.spot = null;
  fullRecover();
  saveGame();
  const coolerCount = G.cooler.length;
  const dexCount = Object.keys(G.dex).length;
  const v = render(`${headerHTML()}
    <div class="panel town">
      <h2>港町ルアーナ</h2>
      <p class="lead">釣り人が集まる小さな町。町に戻るとスタミナと集中力は全回復します。</p>
      <div class="menu">
        <button data-go="spots" class="big">🎣 釣りに出かける</button>
        <button data-go="shop">釣具店</button>
        <button data-go="sell">魚を売る ${coolerCount ? `<span class="badge">${coolerCount}</span>` : ''}</button>
        <button data-go="equip">装備</button>
        <button data-go="dex">魚図鑑 <small>${dexCount}/${FISH.length}</small></button>
        <button data-go="status">釣り人の記録</button>
        <button data-go="settings" class="sub">設定</button>
      </div>
    </div>`);
  v.onclick = e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    ({ spots: spotsScreen, shop: () => shopScreen('rod'), sell: sellScreen, equip: equipScreen,
       dex: dexScreen, status: statusScreen, settings: settingsScreen })[b.dataset.go]();
  };
}

// ---------- 釣り場選択 ----------
function spotsScreen() {
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>釣り場をえらぶ</h2>
      <div class="spot-list">
        ${SPOTS.map(sp => {
          const open = G.lv >= sp.lv;
          const list = spotFish(sp.id);
          const got = list.filter(f => G.dex[f.id]).length;
          const boss = spotBoss(sp.id);
          return `<button class="spot-card" data-spot="${sp.id}" ${open ? '' : 'disabled'} style="--w1:${sp.color[0]};--w2:${sp.color[1]}">
            <span class="sp-name">${sp.name}</span>
            <span class="sp-desc">${open ? sp.desc : `Lv ${sp.lv} で解放`}</span>
            ${open ? `<span class="sp-meta">図鑑 ${got}/${list.length}${G.dex[boss.id] ? '　👑ヌシ制覇' : ''}</span>` : ''}
          </button>`;
        }).join('')}
      </div>
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return townScreen();
    const b = e.target.closest('[data-spot]'); if (b && !b.disabled) spotScreen(b.dataset.spot);
  };
}

// ---------- 釣り場 ----------
function spotScreen(spotId) {
  G.spot = spotId;
  saveGame();
  const sp = byId(SPOTS, spotId);
  const list = spotFish(spotId);
  const boss = spotBoss(spotId);
  const ready = bossReady(spotId);
  const s = stats();
  const v = render(`${headerHTML()}
    <div class="panel spot">
      <div class="spot-scene" style="--w1:${sp.color[0]};--w2:${sp.color[1]}">
        <div class="spot-title">${sp.name}</div>
        <div class="bobber" id="bobber"></div>
        <div class="ripple" id="ripple"></div>
      </div>
      <div class="fish-chips">
        ${list.map(f => `<span class="chip ${G.dex[f.id] ? 'got' : ''}">${G.dex[f.id] ? f.name : '？？？'}</span>`).join('')}
        <span class="chip boss ${G.dex[boss.id] ? 'got' : ''}">👑 ${G.dex[boss.id] ? boss.name : 'ヌシ'}</span>
      </div>
      <p class="hint">${ready ? `<b>ヌシの気配がする……！</b>` : `この釣り場の魚をすべて図鑑に登録すると、ヌシに挑めます。`}</p>
      <p class="hint small">装備中：${byId(LURES, G.equip.lure).name}（${LURE_TYPES[s.lureType]}）／${byId(LINES, G.equip.line).name}</p>
      <div class="menu">
        <button class="big" data-act="cast">キャストする</button>
        ${ready ? `<button class="boss-btn" data-act="boss">👑 ヌシに挑む</button>` : ''}
        <button data-act="item">道具を使う</button>
        <button data-act="equip">装備を変える</button>
        <button class="sub" data-act="town">町に戻る（全回復）</button>
      </div>
    </div>`);
  let casting = false;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b || casting) return;
    const a = b.dataset.act;
    if (a === 'town') return townScreen();
    if (a === 'equip') return equipScreen(() => spotScreen(spotId));
    if (a === 'item') return fieldItemScreen(spotId);
    if (a === 'cast' || a === 'boss') {
      if (G.hp <= 0) return toast('スタミナがない。町で休もう。');
      casting = true;
      v.querySelectorAll('button').forEach(x => x.disabled = true);
      const fish = a === 'boss' ? boss : pickFish(spotId);
      await castAnimation(a === 'boss');
      startBattle(fish, spotId);
    }
  };
}

function castAnimation(isBoss) {
  return new Promise(res => {
    const bob = $('#bobber'), rip = $('#ripple');
    bob.classList.add('cast');
    Sound.sfx('cast');
    setTimeout(() => Sound.sfx('plop'), 520);
    const wait = isBoss ? 1600 : 700 + Math.random() * 900;
    setTimeout(() => { bob.classList.add('bite'); rip.classList.add('on'); Sound.sfx('bite'); }, wait);
    setTimeout(() => {
      Sound.sfx(isBoss ? 'boss' : 'hit_on');
      const f = $('#flash');
      f.textContent = isBoss ? '!!' : '!';
      f.className = 'flash on' + (isBoss ? ' boss' : '');
      setTimeout(() => { f.className = 'flash'; res(); }, 650);
    }, wait + 450);
  });
}

function startBattle(fish, spotId) {
  currentBattle = new Battle(fish, (result) => {
    currentBattle = null;
    if (result === 'exhaust') {
      townScreen();
      toast('へとへとになって町に戻った……<br>スタミナと集中力が回復した。', 2800);
    } else {
      spotScreen(spotId);
    }
  });
  currentBattle.start();
}

// ---------- 釣り場で道具を使う ----------
function fieldItemScreen(spotId) {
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
      <button class="back-btn" data-back>もどる</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return spotScreen(spotId);
    const b = e.target.closest('[data-id]'); if (!b) return;
    const it = byId(ITEMS, b.dataset.id);
    G.items[it.id]--;
    if (it.hp) G.hp = Math.min(s.maxHp, G.hp + it.hp);
    if (it.mp) G.mp = Math.min(s.maxMp, G.mp + it.mp);
    Sound.sfx('heal');
    saveGame();
    toast(`${it.name}を使った。`);
    fieldItemScreen(spotId);
  };
}

// ---------- ショップ ----------
const SHOP_TABS = [
  ['rod', 'ロッド', RODS], ['reel', 'リール', REELS], ['line', 'ライン', LINES], ['lure', 'ルアー', LURES], ['item', '道具', ITEMS],
];
function gearSpec(kind, g) {
  if (kind === 'rod')  return `攻撃 +${g.atk}　フッキング ${g.hook}%`;
  if (kind === 'reel') return `踏ん張り +${g.def}　ドラグ ${g.drag}`;
  if (kind === 'line') return `強度 ${g.lb}lb`;
  if (kind === 'lure') return `${LURE_TYPES[g.type]}　攻撃 +${g.atk}`;
  return g.desc;
}
function shopScreen(tab) {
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
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return townScreen();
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
function sellScreen() {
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
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return townScreen();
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
const SLOTS = [['rod', 'ロッド', RODS], ['reel', 'リール', REELS], ['line', 'ライン', LINES], ['lure', 'ルアー', LURES]];
function equipScreen(back = townScreen, open = null) {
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
function stars(n, max = 5) { return '★'.repeat(n) + '<span class="dim">' + '★'.repeat(max - n) + '</span>'; }
function rank(v, steps) { let r = 1; for (const s of steps) if (v >= s) r++; return Math.min(5, r); }
function dexScreen(detail = null) {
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
            return `<button class="dex-cell ${d ? 'got' : ''} ${f.boss ? 'boss' : ''}" data-id="${f.id}" ${d ? '' : 'disabled'}>
              <svg viewBox="-70 -40 140 80"><g transform="scale(${f.shape === 'sword' ? 0.8 : 1})" ${d ? '' : 'class="sil"'}>${fishSVG(f)}</g></svg>
              <span>${d ? f.name : (f.boss ? '👑 ？？？' : '？？？')}</span></button>`;
          }).join('')}
        </div>`).join('')}
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return townScreen();
    const b = e.target.closest('[data-id]'); if (b && !b.disabled) dexDetail(b.dataset.id);
  };
}
function dexDetail(id) {
  const f = byId(FISH, id), d = G.dex[id];
  const v = render(`${headerHTML()}
    <div class="panel dex-detail">
      <h2>${f.boss ? '👑 ' : ''}${f.name}</h2>
      <div class="dex-pic"><svg viewBox="-80 -45 160 90">${fishSVG(f)}</svg></div>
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
function statusScreen() {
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
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => { if (e.target.closest('[data-back]')) townScreen(); };
}

// ---------- 設定 ----------
function settingsScreen() {
  const v = render(`${headerHTML()}
    <div class="panel">
      <h2>設定</h2>
      <div class="menu">
        <button data-s="bgm">BGM：${Sound.opt.bgm ? 'ON' : 'OFF'}</button>
        <button data-s="sfx">効果音：${Sound.opt.sfx ? 'ON' : 'OFF'}</button>
        <button data-s="fast">メッセージ速度：${Settings.fast ? 'はやい' : 'ふつう'}</button>
        <button data-s="help">遊び方</button>
        <button data-s="reset" class="danger">セーブデータを消す</button>
      </div>
      <button class="back-btn" data-back>町に戻る</button>
    </div>`);
  v.onclick = e => {
    if (e.target.closest('[data-back]')) return townScreen();
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'bgm' || b.dataset.s === 'sfx') { Sound.toggle(b.dataset.s); return settingsScreen(); }
    if (b.dataset.s === 'fast') { Settings.fast = !Settings.fast; saveSettings(); settingsScreen(); }
    if (b.dataset.s === 'help') helpScreen(settingsScreen);
    if (b.dataset.s === 'reset') ask('本当にセーブデータを消しますか？', '消す', 'やめる').then(ok => { if (ok) { deleteSave(); G = newGame(); titleScreen(); } });
  };
}

function helpScreen(back) {
  const v = render(`<div class="panel help">
    <h2>遊び方</h2>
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
      <li><b>スタミナ切れ</b>：スタミナ0で町に戻される。</li>
    </ul>
    <h3>テンションのコツ</h3>
    <p>テンションが高いほど魚を大きく弱らせられますが、切れる危険も増えます。赤くなったら「ドラグ調整」で下げましょう。</p>
    <button class="back-btn" data-back>もどる</button>
  </div>`);
  v.onclick = e => { if (e.target.closest('[data-back]')) back(); };
}

// ---------- 起動 ----------
document.addEventListener('DOMContentLoaded', () => {
  $('#btn-new').onclick = async () => {
    if (hasSave() && !(await ask('セーブデータがあります。<br>はじめから遊びますか？', 'はじめから', 'やめる'))) return;
    G = newGame(); saveGame();
    helpScreen(townScreen);
  };
  $('#btn-continue').onclick = () => {
    if (!loadGame()) return;
    if (G.spot) { spotScreen(G.spot); } else townScreen();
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
  // iOS のダブルタップ拡大は CSS の touch-action: manipulation で防止
  titleScreen();
});
