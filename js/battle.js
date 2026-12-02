// =============================================================
// ROUGH FISHING ― ターン制釣りバトル
// =============================================================
'use strict';

// ---------- 魚・釣り人のイラスト（SVG） ----------------------------
const FISH_SHAPES = {
  slim:   { rx: 36, ry: 11 },
  normal: { rx: 38, ry: 15 },
  fat:    { rx: 38, ry: 20 },
  round:  { rx: 30, ry: 22 },
  long:   { rx: 48, ry: 12 },
  sword:  { rx: 50, ry: 16 },
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// 魚は左向き（口が左＝釣り人側）
function fishSVG(fish) {
  const s = FISH_SHAPES[fish.shape] || FISH_SHAPES.normal;
  const c = fish.color, dark = shade(c, -45), light = shade(c, 55);
  const { rx, ry } = s;
  let extra = '';
  if (fish.shape === 'sword') extra += `<path d="M${-rx + 4},-3 L${-rx - 38},0 L${-rx + 4},3 Z" fill="${dark}"/>`;
  if (fish.id === 'namazu' || fish.id === 'b_namazu') extra += `<path d="M${-rx + 6},2 q-14,6 -20,16 M${-rx + 6},2 q-16,0 -24,4" stroke="${dark}" stroke-width="2" fill="none"/>`;
  if (fish.id === 'b_iwana') extra += `<path d="M${-rx + 8},4 q-8,10 -4,20 M${-rx + 12},4 q-4,12 2,20" stroke="#fff" stroke-width="2" fill="none" opacity=".9"/>`;
  return `
    <g class="fish-body">
      <path d="M${rx - 6},0 L${rx + 20},${-ry - 4} Q${rx + 12},0 ${rx + 20},${ry + 4} Z" fill="${dark}"/>
      <path d="M${-rx * 0.2},${-ry + 2} Q${rx * 0.15},${-ry - 14} ${rx * 0.55},${-ry + 3} Z" fill="${dark}"/>
      <ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="${c}" stroke="${dark}" stroke-width="2"/>
      <ellipse cx="${-rx * 0.05}" cy="${ry * 0.38}" rx="${rx * 0.78}" ry="${ry * 0.45}" fill="${light}" opacity=".55"/>
      <path d="M${-rx * 0.15},${ry * 0.2} q10,10 20,2" fill="${dark}" opacity=".7"/>
      <circle cx="${-rx * 0.62}" cy="${-ry * 0.22}" r="${Math.max(3, ry * 0.22)}" fill="#fff"/>
      <circle cx="${-rx * 0.66}" cy="${-ry * 0.22}" r="${Math.max(1.6, ry * 0.12)}" fill="#111"/>
      <path d="M${-rx * 0.4},${-ry * 0.7} q-6,${ry * 0.7} 0,${ry * 1.3}" stroke="${dark}" stroke-width="1.6" fill="none" opacity=".6"/>
      ${extra}
    </g>`;
}

function fishScale(fish) {
  const avg = (fish.size[0] + fish.size[1]) / 2;
  const s = 0.75 + Math.log(avg / 15) * 0.32;
  return clamp(s, 0.7, fish.boss ? 1.6 : 1.45) * (fish.boss ? 1.1 : 1);
}

const ANGLER_SVG = `
  <g class="angler">
    <ellipse cx="0" cy="58" rx="34" ry="10" fill="#4a4035" opacity=".5"/>
    <rect x="-9" y="22" width="7" height="34" rx="3" fill="#2f3b4a"/>
    <rect x="2"  y="22" width="7" height="34" rx="3" fill="#2f3b4a"/>
    <rect x="-13" y="-12" width="26" height="38" rx="9" fill="#d9813b"/>
    <rect x="-13" y="2" width="26" height="6" fill="#b5652a"/>
    <circle cx="0" cy="-24" r="12" fill="#f0c9a0"/>
    <path d="M-16,-28 Q0,-46 16,-28 Z" fill="#3f6e52"/>
    <rect x="-19" y="-30" width="38" height="5" rx="2" fill="#2f5540"/>
    <circle cx="5" cy="-24" r="1.8" fill="#222"/>
    <path d="M10,-4 L26,-14" stroke="#f0c9a0" stroke-width="6" stroke-linecap="round"/>
  </g>`;

// ---------- バトル本体 ---------------------------------------------
class Battle {
  constructor(fish, onEnd) {
    this.fish = fish;
    this.onEnd = onEnd;
    this.maxHp = fish.hp;
    this.hp = fish.hp;
    this.size = rollSize(fish);
    this.tension = 0;
    this.buff = { hook: false, net: false, calm: false };
    this.turn = 0;
    this.busy = false;
    this.over = false;
    this.el = {
      root:   document.getElementById('battle'),
      svg:    document.getElementById('b-svg'),
      fishG:  null,
      line:   null,
      rod:    null,
      msg:    document.getElementById('b-msg'),
      cmd:    document.getElementById('b-cmd'),
      fname:  document.getElementById('b-fname'),
      fbar:   document.getElementById('b-fbar'),
      tbar:   document.getElementById('b-tbar'),
      tval:   document.getElementById('b-tval'),
      status: document.getElementById('b-status'),
    };
    this.skipWait = null;
  }

  // ===== 表示 =====
  async start() {
    const f = this.fish;
    const spot = byId(SPOTS, f.spot);
    this.el.root.style.setProperty('--w1', spot.color[0]);
    this.el.root.style.setProperty('--w2', spot.color[1]);
    this.el.root.classList.toggle('boss', !!f.boss);
    this.drawScene();
    this.el.fname.textContent = f.name + (G.dex[f.id] ? '' : '（未登録）');
    this.el.msg.innerHTML = '';
    this.el.cmd.innerHTML = '';
    this.refresh();
    showScreen('battle');
    Sound.music(f.boss ? 'boss' : 'battle');
    if (f.boss) {
      await this.say(`水面が大きく盛り上がった……！`);
      await this.say(`<b>${f.name}</b> があらわれた！`);
    } else {
      await this.say(`<b>${f.name}</b> がかかった！`);
    }
    this.showCommands();
  }

  drawScene() {
    const f = this.fish;
    const sc = fishScale(f);
    const shp = FISH_SHAPES[f.shape] || FISH_SHAPES.normal;
    const fx = Math.min(262, 352 - (shp.rx + 20) * sc);   // 大きい魚が右にはみ出さないよう調整
    this.el.svg.innerHTML = `
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sky1)"/><stop offset="1" stop-color="var(--sky2)"/></linearGradient>
        <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--w1)"/><stop offset="1" stop-color="var(--w2)"/></linearGradient>
        <radialGradient id="aura"><stop offset="0" stop-color="#ffd76a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient>
      </defs>
      <rect y="-40" width="360" height="130" fill="url(#sky)"/>
      <rect y="84" width="360" height="146" fill="url(#water)"/>
      <path class="wave" d="M0,86 q15,-6 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0" stroke="#fff" stroke-opacity=".5" fill="none" stroke-width="2"/>
      <path d="M0,70 L95,74 L120,96 L120,230 L0,230 Z" fill="#7a6a55"/>
      <path d="M0,70 L95,74 L110,86 L0,84 Z" fill="#94836a"/>
      <g transform="translate(52,14)">${ANGLER_SVG}</g>
      <path id="b-rod" d="" stroke="#3b2a1a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path id="b-line" d="" stroke="#eef" stroke-width="1.3" fill="none"/>
      <g transform="translate(${fx},158)">
        <g id="b-fishwrap" class="fishanim">
          ${f.boss ? '<circle r="80" fill="url(#aura)" class="aura"/>' : ''}
          <g id="b-fish" transform="scale(${sc})">${fishSVG(f)}</g>
        </g>
      </g>`;
    this.el.fishG = this.el.svg.querySelector('#b-fish');
    this.el.fishWrap = this.el.svg.querySelector('#b-fishwrap');
    this.el.line = this.el.svg.querySelector('#b-line');
    this.el.rod = this.el.svg.querySelector('#b-rod');
    this.mouthX = fx - shp.rx * sc;
    this.drawLine();
  }

  // テンションに応じて竿のしなり・ラインの張りを描く
  drawLine() {
    const t = this.tension / BATTLE.breakAt;
    const hx = 78, hy = 0;               // 手元
    const tipX = 150 - t * 18, tipY = 2 + t * 34;
    const cx = 120, cy = -14 + t * 6;
    this.el.rod.setAttribute('d', `M${hx},${hy + 14} Q${cx},${cy} ${tipX},${tipY}`);
    const fx = this.mouthX, fy = 158;
    const sag = (1 - t) * 46;
    const mx = (tipX + fx) / 2, my = (tipY + fy) / 2 + sag;
    this.el.line.setAttribute('d', `M${tipX},${tipY} Q${mx},${my} ${fx},${fy}`);
    const col = t > 0.8 ? '#ff5a4a' : t > 0.55 ? '#ffd24a' : '#eef6ff';
    this.el.line.setAttribute('stroke', col);
    this.el.line.setAttribute('stroke-width', 1.2 + t * 1.2);
  }

  refresh() {
    const s = stats();
    const hpR = this.hp / this.maxHp;
    this.el.fbar.style.width = (hpR * 100) + '%';
    this.el.fbar.className = 'bar-in ' + (hpR < 0.25 ? 'low' : hpR < 0.5 ? 'mid' : '');
    const t = Math.round(this.tension);
    this.el.tbar.style.width = clamp(t, 0, 100) + '%';
    this.el.tbar.className = 'bar-in tension ' + (t >= 80 ? 'danger' : t >= 55 ? 'warn' : '');
    this.el.tval.textContent = t;
    this.el.status.innerHTML = `
      <div class="st-row"><span class="st-lv">Lv ${G.lv}</span><span class="st-lure">${LURE_TYPES[s.lureType]}</span></div>
      <div class="st-row"><span class="st-k">スタミナ</span><div class="bar"><div class="bar-in hp ${G.hp / s.maxHp < .3 ? 'low' : ''}" style="width:${G.hp / s.maxHp * 100}%"></div></div><span class="st-v">${G.hp}</span></div>
      <div class="st-row"><span class="st-k">集中力</span><div class="bar"><div class="bar-in mp" style="width:${G.mp / s.maxMp * 100}%"></div></div><span class="st-v">${G.mp}</span></div>`;
    this.drawLine();
  }

  // メッセージ表示（タップで早送り）
  say(html, wait = 620) {
    const p = document.createElement('p');
    p.innerHTML = html;
    this.el.msg.appendChild(p);
    while (this.el.msg.children.length > 4) this.el.msg.removeChild(this.el.msg.firstChild);
    this.el.msg.scrollTop = this.el.msg.scrollHeight;
    return new Promise(res => {
      const timer = setTimeout(done, wait * (Settings.fast ? 0.5 : 1));
      function done() { clearTimeout(timer); res(); }
      this.skipWait = done;
    });
  }
  skip() { if (this.skipWait) { const f = this.skipWait; this.skipWait = null; f(); } }

  anim(target, cls, ms = 450) {
    const el = target === 'fish' ? this.el.fishWrap : target === 'scene' ? this.el.svg : this.el.root;
    if (!el) return;
    el.classList.remove(cls);
    void el.getBoundingClientRect();
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }
  popup(text, kind) {
    const d = document.createElement('div');
    d.className = 'pop ' + kind;
    d.textContent = text;
    document.getElementById('b-scene').appendChild(d);
    setTimeout(() => d.remove(), 900);
  }

  // ===== コマンド =====
  showCommands() {
    if (this.over) return;
    this.busy = false;
    const c = this.el.cmd;
    c.className = 'b-cmd grid';
    c.innerHTML = `
      <button data-c="reel" class="main">釣る</button>
      <button data-c="skill">釣り技</button>
      <button data-c="item">道具</button>
      <button data-c="equip">装備</button>
      <button data-c="flee" class="sub">逃げる</button>`;
    c.onclick = e => {
      const b = e.target.closest('button'); if (!b || this.busy) return;
      const k = b.dataset.c;
      if (k === 'reel') this.act({ type: 'reel' });
      if (k === 'skill') this.menuSkills();
      if (k === 'item') this.menuItems();
      if (k === 'equip') this.menuLures();
      if (k === 'flee') this.act({ type: 'flee' });
    };
  }

  subMenu(title, rows, onPick) {
    const c = this.el.cmd;
    c.className = 'b-cmd list';
    c.innerHTML = `<div class="sub-head"><span>${title}</span><button data-back class="back">もどる</button></div>
      <div class="sub-list">${rows.length ? rows.map((r, i) => `
        <button data-i="${i}" ${r.disabled ? 'disabled' : ''}>
          <span class="r1"><b>${r.name}</b><em>${r.right || ''}</em></span>
          ${r.desc ? `<span class="r2">${r.desc}</span>` : ''}
        </button>`).join('') : '<p class="empty">なにも持っていない</p>'}</div>`;
    c.onclick = e => {
      if (this.busy) return;
      if (e.target.closest('[data-back]')) return this.showCommands();
      const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return;
      onPick(rows[+b.dataset.i]);
    };
  }

  menuSkills() {
    const known = !!G.dex[this.fish.id];
    const rows = learnedSkills().map(s => ({
      name: s.name, right: `集中 ${s.mp}`,
      desc: s.desc + (known && s.good.some(t => this.fish.tags.includes(t)) ? ' <span class="good">◎相性よし</span>' : ''),
      disabled: G.mp < s.mp, skill: s,
    }));
    this.subMenu('釣り技', rows, r => this.act({ type: 'skill', skill: r.skill }));
  }

  menuItems() {
    const rows = ITEMS.filter(it => (G.items[it.id] || 0) > 0).map(it => ({
      name: it.name, right: `×${G.items[it.id]}`, desc: it.desc, item: it,
      disabled: (it.effect && this.buff[it.effect]),
    }));
    this.subMenu('道具', rows, r => this.act({ type: 'item', item: r.item }));
  }

  menuLures() {
    const known = !!G.dex[this.fish.id];
    const rows = G.owned.lure.map(id => byId(LURES, id)).map(l => ({
      name: l.name + (l.id === G.equip.lure ? '（装備中）' : ''),
      right: LURE_TYPES[l.type],
      desc: `攻撃 +${l.atk}` + (known && this.fish.likes.includes(l.type) ? ' <span class="good">◎好物</span>' : ''),
      disabled: l.id === G.equip.lure, lure: l,
    }));
    this.subMenu('ルアー交換（1ターン使う）', rows, r => this.act({ type: 'lure', lure: r.lure }));
  }

  // ===== ターン進行 =====
  async act(a) {
    if (this.busy || this.over) return;
    this.busy = true;
    this.el.cmd.innerHTML = '';
    this.turn++;

    if (a.type === 'flee') {
      Sound.stopMusic();
      await this.say(`ラインを緩めて、${this.fish.name}を逃がした。`);
      return this.finish('flee');
    }

    // ---- プレイヤーの行動 ----
    if (a.type === 'reel') await this.playerAttack({ name: null, pow: 1, acc: 96, ten: BATTLE.reelTension, good: [] });
    if (a.type === 'skill') {
      G.mp -= a.skill.mp;
      await this.playerAttack(a.skill);
    }
    if (a.type === 'item') await this.useItem(a.item);
    if (a.type === 'lure') {
      G.equip.lure = a.lure.id;
      this.refresh();
      await this.say(`ルアーを <b>${a.lure.name}</b> に付け替えた。`);
      if (G.dex[this.fish.id] && this.fish.likes.includes(a.lure.type)) await this.say(`${this.fish.name}が興味を示している！`);
    }
    if (await this.checkBreak()) return;

    // ---- 魚が弱りきった → 取り込み ----
    if (this.hp <= 0) {
      const landed = await this.tryLanding();
      if (landed) return;
      if (await this.checkBreak()) return;
    } else {
      // ---- 魚の行動 ----
      const r = await this.fishTurn();
      if (r) return;
    }

    // ---- ターン終了処理 ----
    const s = stats();
    if (this.tension > 0) this.tension = Math.max(0, this.tension - s.drag);
    this.refresh();
    this.showCommands();
  }

  async playerAttack(sk) {
    const f = this.fish, s = stats();
    Sound.sfx('reel');
    if (sk.name) await this.say(`<b>${sk.name}</b>！`, 420);
    else await this.say(`リールを巻いた！`, 380);

    // ドラグ調整など、ダメージのない技
    if (!sk.pow) {
      this.tension = Math.max(0, this.tension + sk.ten);
      this.refresh();
      this.popup('テンション↓', 'info');
      Sound.sfx('drag');
      await this.say(`ドラグを緩めた。ラインの張りがやわらいだ。`);
      return;
    }

    const hits = sk.hits || 1;
    for (let h = 0; h < hits; h++) {
      if (Math.random() * 100 >= sk.acc) {
        this.tension = clamp(this.tension + sk.ten / 2, 0, 999);
        this.refresh();
        this.popup('MISS', 'miss');
        Sound.sfx('miss');
        await this.say(`しかし、${f.name}にかわされた！`);
        continue;
      }
      let dmg = s.atk * sk.pow * rand(0.88, 1.12) - f.res * 0.5;
      dmg = Math.max(1, dmg);
      const lureLike = f.likes.includes(s.lureType);
      const skillGood = sk.good.some(t => f.tags.includes(t));
      if (lureLike) dmg *= BATTLE.lureLikeBonus;
      if (skillGood) dmg *= BATTLE.skillGoodBonus;
      dmg *= 1 + this.tension / BATTLE.tensionBonusDiv;
      const crit = Math.random() < 0.06;
      if (crit) dmg *= 1.8;
      dmg = Math.max(1, Math.round(dmg));

      this.tension = clamp(this.tension + sk.ten, 0, 999);
      this.hp = Math.max(0, this.hp - dmg);
      this.anim('fish', 'hit');
      this.popup(dmg, crit ? 'crit' : 'dmg');
      Sound.sfx(crit ? 'crit' : 'hit');
      this.refresh();
      if (crit) await this.say(`完璧なアワセ！`, 420);
      if (skillGood) await this.say(`${f.name}が大きく反応した！`, 420);
      await this.say(`${f.name}を <b>${dmg}</b> 弱らせた！`);
      if (sk.effect === 'calm') { this.buff.calm = true; await this.say(`${f.name}の動きが鈍くなった。`); }
      if (this.tension >= BATTLE.breakAt || this.hp <= 0) break;
    }
  }

  async useItem(it) {
    G.items[it.id]--;
    const s = stats();
    await this.say(`<b>${it.name}</b> を使った！`, 420);
    if (it.hp || it.mp) Sound.sfx('heal'); else Sound.sfx('hit_on');
    if (it.hp) { const v = Math.min(it.hp, s.maxHp - G.hp); G.hp += v; this.refresh(); this.popup('+' + v, 'heal'); await this.say(`スタミナが ${v} 回復した。`); }
    if (it.mp) { const v = Math.min(it.mp, s.maxMp - G.mp); G.mp += v; this.refresh(); await this.say(`集中力が ${v} 回復した。`); }
    if (it.effect === 'hook') { this.buff.hook = true; await this.say(`フックががっちり掛かった！ 外れにくくなった。`); }
    if (it.effect === 'net') { this.buff.net = true; await this.say(`大型タモ網を構えた。取り込みは任せろ！`); }
  }

  pickFishAction() {
    let acts = BATTLE.fishActions.map(a => a.slice());
    if (this.buff.calm) acts = acts.map(([k, w]) => [k, k === 'thrash' ? 0 : k === 'run' ? w / 2 : k === 'rest' ? w * 2 : w]);
    if (this.fish.boss) acts.push(['rage', 14]);
    // 弱るほど暴れて外れやすくなる（最後の抵抗）
    if (this.hp / this.maxHp < 0.3) acts = acts.map(([k, w]) => [k, k === 'thrash' ? w * 1.4 : w]);
    const total = acts.reduce((s, a) => s + a[1], 0);
    let r = Math.random() * total;
    for (const [k, w] of acts) { r -= w; if (r <= 0) return k; }
    return 'pull';
  }

  async fishTurn() {
    const f = this.fish, s = stats();
    const act = this.pickFishAction();
    this.buff.calm = false;
    const ratio = clamp(f.pull / s.lb, 0.3, 2.5);
    const stamina = mult => Math.max(1, Math.round(f.pull * mult * rand(0.8, 1.2) - s.def));

    if (act === 'pull' || act === 'rage') {
      const rage = act === 'rage';
      const d = stamina(rage ? 1.5 : 1);
      this.tension += BATTLE.pullTension * ratio * rand(0.8, 1.2) * (rage ? 1.3 : 1);
      G.hp = Math.max(0, G.hp - d);
      this.anim('fish', rage ? 'rage' : 'tug');
      this.anim('root', 'shake');
      this.popup('-' + d, 'hurt');
      Sound.sfx('hurt');
      this.refresh();
      await this.say(rage ? `${f.name}が猛然と突っ込んできた！` : `${f.name}が強く引いた！`, 420);
      await this.say(`スタミナが <b>${d}</b> 減った。`);
    } else if (act === 'run') {
      const d = stamina(0.5);
      this.tension += BATTLE.runTension * ratio * rand(0.8, 1.2);
      G.hp = Math.max(0, G.hp - d);
      this.anim('fish', 'run');
      Sound.sfx('run');
      this.refresh();
      await this.say(`${f.name}が一気に走った！ ラインが引き出される！`, 420);
      await this.say(`スタミナが <b>${d}</b> 減った。`);
    } else if (act === 'thrash') {
      const jump = f.tags.includes('回遊') || !f.tags.includes('根魚');
      this.anim('fish', jump ? 'jump' : 'dive', 700);
      Sound.sfx('splash');
      await this.say(jump ? `${f.name}が水面で激しく暴れた！` : `${f.name}が障害物に潜り込もうとしている！`, 500);
      const hpR = this.hp / this.maxHp;
      const p = f.esc * (0.25 + 0.5 * hpR + (hpR < 0.3 ? 0.2 : 0)) * (1 - s.hook / 100) * (this.buff.hook ? 0.5 : 1);
      if (Math.random() < p) {
        Sound.stopMusic(); Sound.sfx('escape');
        await this.say(`……フッと手応えが消えた。`);
        await this.say(`<b>${f.name}</b> に逃げられてしまった！`);
        return this.finish('escape');
      }
      this.tension += 6;
      this.refresh();
      await this.say(`なんとか耐えた！`);
    } else {
      this.tension = Math.max(0, this.tension - 10);
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.04));
      Sound.sfx('rest');
      this.refresh();
      await this.say(`${f.name}の動きが止まった。息を整えている……`);
    }

    if (await this.checkBreak()) return true;
    if (G.hp <= 0) {
      Sound.stopMusic(); Sound.sfx('escape');
      await this.say(`腕が限界だ……竿を握っていられない！`);
      await this.say(`<b>${f.name}</b> に逃げられてしまった。`);
      return this.finish('exhaust');
    }
    return false;
  }

  async checkBreak() {
    if (this.tension < BATTLE.breakAt) return false;
    this.tension = BATTLE.breakAt;
    this.refresh();
    this.anim('root', 'flash', 500);
    this.popup('BREAK!', 'crit');
    Sound.stopMusic(); Sound.sfx('snap');
    await this.say(`<b>プツン！</b> ラインが切れてしまった！`, 800);
    await this.say(`テンションの上げすぎに注意しよう。`);
    this.finish('break');
    return true;
  }

  async tryLanding() {
    const f = this.fish;
    await this.say(`${f.name}が弱ってきた！ 取り込みにかかる……`, 700);
    const spotLv = byId(SPOTS, f.spot).lv;
    const p = this.buff.net ? 1 : clamp(1.12 - f.diff * 0.12 + (G.lv - spotLv) * 0.01, 0.4, 1);
    if (Math.random() < p) {
      await this.win();
      return true;
    }
    this.hp = Math.round(this.maxHp * 0.2);
    this.tension += 15;
    this.anim('fish', 'jump', 700);
    Sound.sfx('splash');
    this.refresh();
    await this.say(`取り込み失敗！ ${f.name}が最後の力で暴れた！`);
    return false;
  }

  async win() {
    const f = this.fish;
    const price = fishPrice(f, this.size);
    this.anim('fish', 'landed', 900);
    Sound.stopMusic(); Sound.sfx('splash');
    setTimeout(() => Sound.sfx('fanfare'), 350);
    this.el.line.style.opacity = 0;
    await this.say(`<b>${f.name}</b> を釣り上げた！`, 700);
    const prev = G.dex[f.id];
    const isNew = !prev;
    const isRecord = prev && this.size > prev.max;
    G.dex[f.id] = { count: (prev ? prev.count : 0) + 1, max: Math.max(prev ? prev.max : 0, this.size) };
    G.stats.caught++;
    const exp = Math.round(f.exp * BATTLE.expRate);
    const gold = Math.round(price * BATTLE.goldRate);
    await this.say(`サイズ <b>${this.size}cm</b>${isRecord ? '　<span class="good">自己記録更新！</span>' : ''}`);
    if (isNew) await this.say(`<span class="good">図鑑に登録された！</span>`);
    G.gold += gold;
    Sound.sfx('coin');
    this.popup('+' + gold + 'G', 'gold');
    await this.say(`経験値 <b>${exp}</b> と <b>${gold}G</b> を手に入れた！`, 800);
    const before = { lv: G.lv };
    const ups = gainExp(exp);
    this.refresh();
    if (ups.length) await this.showLevelUp(before.lv, ups);
    if (f.boss && isNew) await this.say(`<span class="lvup">ヌシを釣り上げた！ この地で語り継がれるだろう。</span>`, 1000);
    this.finish('win');
  }

  // レベルアップの演出（画面中央に大きく表示。タップで閉じる）
  showLevelUp(fromLv, ups) {
    const last = ups[ups.length - 1];
    const sum = k => ups.reduce((a, u) => a + u[k], 0);
    const skills = ups.flatMap(u => u.skills), spots = ups.flatMap(u => u.spots);
    const s = stats();
    Sound.sfx('levelup');
    this.anim('root', 'levelup', 900);
    const ov = document.createElement('div');
    ov.className = 'lvup-ov';
    ov.innerHTML = `
      <div class="lvup-rays"></div>
      <div class="lvup-card">
        <div class="lvup-title">LEVEL UP!</div>
        <div class="lvup-lv">Lv ${fromLv}<span>▶</span><b>${last.lv}</b></div>
        <ul class="lvup-stats">
          <li><span>スタミナ</span><b>+${sum('hp')}</b><em>${s.maxHp}</em></li>
          <li><span>集中力</span><b>+${sum('mp')}</b><em>${s.maxMp}</em></li>
          <li><span>腕力</span><b>+${sum('str')}</b><em>${GROWTH.str(G.lv)}</em></li>
        </ul>
        ${skills.map(k => `<div class="lvup-new"><small>新しい釣り技をおぼえた！</small><b>${k.name}</b><span>${k.desc}</span></div>`).join('')}
        ${spots.map(k => `<div class="lvup-new spot"><small>新しい釣り場へ行けるようになった！</small><b>${k.name}</b><span>${k.id === 'ocean' ? '港の桟橋の船長' : '関所の番人'}に話しかけよう</span></div>`).join('')}
        <p class="lvup-tap">タップして続ける</p>
      </div>
      ${Array.from({ length: 18 }, (_, i) => `<i class="spark" style="--x:${Math.round(Math.cos(i / 18 * 6.283) * 160)}px;--y:${Math.round(Math.sin(i / 18 * 6.283) * 220)}px;--d:${(i % 6) * 0.05}s"></i>`).join('')}`;
    document.body.appendChild(ov);
    return new Promise(res => {
      setTimeout(() => {
        ov.classList.add('ready');
        ov.addEventListener('click', () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 250); Sound.sfx('select'); res(); }, { once: true });
      }, 900);
    });
  }

  finish(result) {
    this.over = true;
    G.stats.battles++;
    if (result !== 'win' && result !== 'flee') G.stats.lost++;
    saveGame();
    const c = this.el.cmd;
    c.className = 'b-cmd grid';
    c.innerHTML = `<button class="main wide" data-next>つづける</button>`;
    c.onclick = e => { if (e.target.closest('[data-next]')) this.onEnd(result, this); };
    this.busy = false;
    return true;
  }
}
