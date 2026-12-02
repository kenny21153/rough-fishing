// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { BATTLE, GROWTH, ITEMS, LURES, LURE_TYPES, SPOTS } from '../data/content.js';
import { G, byId, clamp, fishPrice, gainExp, learnedSkills, rand, rollSize, saveGame, stats } from '../core/state.js';
import { Sound } from '../audio/audio.js';
import { PX } from '../render/pixel.js';
import { Settings, showScreen } from '../ui/screens.js';
// =============================================================
// ROUGH FISHING ― ターン制釣りバトル
// =============================================================

// ---------- バトル本体 ---------------------------------------------
export class Battle {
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
      cv:     document.getElementById('b-cv'),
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
      if (f.metal) { Sound.sfx('heal'); await this.say(`水の中で何かがキラリと光った……！`); }
      await this.say(`<b>${f.name}</b> がかかった！`);
    }
    this.showCommands();
  }

  // ===== 描画（160x120 のドット絵を画面に拡大して表示） =====
  drawScene() {
    const f = this.fish;
    this.spr = PX.fish(f);
    this.bgImg = PX.bg(f.spot);
    const { BW, BH } = PX;
    this.fx = Math.round(Math.max(56, Math.min(BW - 3 - this.spr.w, 110 - this.spr.w / 2)));
    this.fy = Math.round(Math.max(PX.SURF - (f.boss ? 14 : 0) + 3, Math.min(BH - 18 - this.spr.h, 80 - this.spr.h / 2)));   // 下のゲージに隠れない位置
    this.buf = document.createElement('canvas'); this.buf.width = BW; this.buf.height = BH;
    this.bx = this.buf.getContext('2d');
    this.fa = null; this.parts = []; this.hideLine = false; this.fishGone = false;
    const r = PX.rng(7);
    this.waves = Array.from({ length: 26 }, () => ({ y: PX.SURF + 3 + Math.floor(r() * (BH - PX.SURF - 5)), x: r() * BW, len: 2 + Math.floor(r() * 5), sp: 3 + r() * 6 }));
    this.sparks = [];
    this.running = true;
    this.resize = () => {
      const cv = this.el.cv, rc = cv.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(rc.width * dpr)); cv.height = Math.max(1, Math.round(rc.height * dpr));
    };
    window.addEventListener('resize', this.resize);
    requestAnimationFrame(() => { this.resize(); this.loop(); });
  }
  stop() { this.running = false; window.removeEventListener('resize', this.resize); }

  loop() {
    if (!this.running) return;
    this.render(performance.now());
    requestAnimationFrame(() => this.loop());
  }

  // 魚の位置ずらし（アニメーション）
  fishOffset(now) {
    let dx = Math.round(Math.sin(now / 900)), dy = Math.round(Math.sin(now / 520) * 1.5), alpha = 1, white = false;
    const a = this.fa;
    if (a) {
      const p = Math.min(1, (now - a.t0) / a.dur), sn = Math.sin(p * Math.PI);
      if (p >= 1 && a.type !== 'landed') this.fa = null;
      switch (a.type) {
        case 'hit':  dx += p < .2 ? -3 : p < .45 ? 2 : 0; white = p < .6 && Math.floor((now - a.t0) / 60) % 2 === 0; break;
        case 'tug':  dx += Math.round(sn * 6); break;
        case 'rage': dx -= Math.round(sn * 16); white = Math.floor((now - a.t0) / 50) % 3 === 0 && p < .5; break;
        case 'run':  dx += Math.round(sn * 26); dy += Math.round(sn * 4); break;
        case 'jump': dy -= Math.round(sn * (this.fy - 8)); break;
        case 'dive': dy += Math.round(sn * 14); alpha = 1 - sn * .65; break;
        case 'landed': dx -= Math.round(p * (this.fx - 14)); dy -= Math.round(Math.sin(p * Math.PI * .8) * (this.fy - 4)) + Math.round(p * 10); alpha = p > .85 ? 1 - (p - .85) / .15 : 1; if (p >= 1) this.fishGone = true; break;
      }
    }
    return { dx, dy, alpha, white };
  }

  splash(x, y, n = 14) {
    for (let i = 0; i < n; i++) this.parts.push({ x, y, vx: (Math.random() - .5) * 2.4, vy: -1 - Math.random() * 2.4, life: 30 + Math.random() * 20 });
  }

  render(now) {
    const b = this.bx, { BW, BH, SURF } = PX, f = this.fish;
    b.imageSmoothingEnabled = false;
    b.drawImage(this.bgImg, 0, 0);
    // 波のきらめき
    b.fillStyle = 'rgba(255,255,255,.55)';
    for (const w of this.waves) {
      const x = Math.floor((w.x + now / 1000 * w.sp) % (BW + 10)) - 5;
      if (x > 50 || w.y < 60) b.fillRect(x, w.y, w.len, 1);
    }
    // 魚
    const o = this.fishOffset(now);
    const X = this.fx + o.dx, Y = this.fy + o.dy;
    if (!this.fishGone) {
      if (f.boss) {   // ヌシのオーラ
        const k = (Math.sin(now / 260) + 1) / 2;
        b.save(); b.globalAlpha = .25 + k * .35;
        for (const [ax, ay] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) b.drawImage(this.spr.white, X + ax, Y + ay);
        b.restore();
      }
      b.save(); b.globalAlpha = o.alpha;
      b.drawImage(o.white ? this.spr.white : this.spr.img, X, Y);
      b.restore();
      // 水中にいる部分には水面の線をかぶせる
      if (Y < SURF && Y + this.spr.h > SURF) { b.fillStyle = 'rgba(255,255,255,.7)'; b.fillRect(X - 2, SURF, this.spr.w + 4, 1); }
      if (f.metal && Math.random() < .08) this.sparks.push({ x: X + Math.random() * this.spr.w, y: Y + Math.random() * this.spr.h, t: now });
    }
    // キラキラ（レア魚）
    this.sparks = this.sparks.filter(s => now - s.t < 400);
    for (const s of this.sparks) {
      const r = Math.round((1 - Math.abs((now - s.t) / 200 - 1)) * 3);
      b.fillStyle = '#ffffff';
      b.fillRect(Math.round(s.x) - r, Math.round(s.y), r * 2 + 1, 1); b.fillRect(Math.round(s.x), Math.round(s.y) - r, 1, r * 2 + 1);
    }
    // 釣り人
    const AX = 10, AY = 32;
    b.drawImage(PX.angler, AX, AY);
    // 竿（テンションでしなる）
    const t = Math.min(1, this.tension / BATTLE.breakAt);
    const hx = AX + 15, hy = AY + 12;
    const tipX = Math.round(64 - t * 8), tipY = Math.round(14 + t * 18);
    const cxr = 46, cyr = 12 + t * 2;
    let lx = hx, ly = hy;
    for (let i = 0; i <= 40; i++) {
      const u = i / 40, x = (1 - u) ** 2 * hx + 2 * (1 - u) * u * cxr + u * u * tipX, y = (1 - u) ** 2 * hy + 2 * (1 - u) * u * cyr + u * u * tipY;
      b.fillStyle = u < .3 ? '#2a1a0c' : '#5a3a1a'; b.fillRect(Math.round(x), Math.round(y), 1, 1);
      if (u < .25) b.fillRect(Math.round(x), Math.round(y) + 1, 1, 1);
      lx = x; ly = y;
    }
    // 糸
    if (!this.hideLine && !this.fishGone) {
      const mx = X + this.spr.mouthX, my = Y + this.spr.mouthY;
      const sag = (1 - t) * 20;
      const qx = (tipX + mx) / 2, qy = (tipY + my) / 2 + sag;
      b.fillStyle = t > .8 ? '#ff5a4a' : t > .55 ? '#ffd24a' : '#f4faff';
      const n = Math.ceil(Math.hypot(mx - tipX, my - tipY) * 1.4);
      for (let i = 0; i <= n; i++) {
        const u = i / n, x = (1 - u) ** 2 * tipX + 2 * (1 - u) * u * qx + u * u * mx, y = (1 - u) ** 2 * tipY + 2 * (1 - u) * u * qy + u * u * my;
        b.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
    }
    // しぶき
    this.parts = this.parts.filter(p => p.life > 0);
    for (const p of this.parts) {
      p.x += p.vx; p.y += p.vy; p.vy += .12; p.life--;
      b.fillStyle = p.life > 15 ? '#ffffff' : '#a8d8f8';
      b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    // 画面へ拡大
    const cv = this.el.cv, c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    const sc = Math.max(cv.width / BW, cv.height / BH);
    const dw = Math.round(BW * sc), dh = Math.round(BH * sc);
    c.drawImage(this.buf, Math.round((cv.width - dw) / 2), Math.round((cv.height - dh) / 2), dw, dh);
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
  }

  // メッセージ表示（タップで早送り）
  say(html, wait = 620) {
    const p = document.createElement('p');
    p.innerHTML = html;
    this.el.msg.appendChild(p);
    while (this.el.msg.children.length > 3) this.el.msg.removeChild(this.el.msg.firstChild);
    this.el.msg.scrollTop = this.el.msg.scrollHeight;
    return new Promise(res => {
      const timer = setTimeout(done, wait * (Settings.fast ? 0.5 : 1));
      function done() { clearTimeout(timer); res(); }
      this.skipWait = done;
    });
  }
  skip() { if (this.skipWait) { const f = this.skipWait; this.skipWait = null; f(); } }

  anim(target, cls, ms = 450) {
    if (target === 'fish') {
      this.fa = { type: cls, t0: performance.now(), dur: ms };
      const mx = this.fx + this.spr.w / 2, sy = PX.SURF;
      if (cls === 'jump') { this.splash(mx, sy, 18); setTimeout(() => this.splash(mx, sy, 14), ms * .85); }
      if (cls === 'landed') this.splash(mx, sy, 22);
      if (cls === 'run') this.splash(this.fx + this.spr.w, this.fy, 6);
      return;
    }
    const el = target === 'scene' ? this.el.cv : this.el.root;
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
      const crit = Math.random() < (f.metal ? BATTLE.metalCrit : 0.06);
      if (crit) dmg *= 1.8;
      dmg = Math.max(1, Math.round(dmg));
      // レア魚：会心なら一撃、それ以外は 0〜1 しか通らない
      if (f.metal) dmg = crit ? this.hp : (Math.random() < .55 ? 1 : 0);
      if (f.metal && dmg === 0) {
        this.tension = clamp(this.tension + sk.ten / 2, 0, 999);
        this.anim('fish', 'tug'); this.popup('0', 'miss'); Sound.sfx('miss'); this.refresh();
        await this.say(`${f.name}の鱗にはじかれた！`);
        continue;
      }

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
    // レア魚：毎ターン高い確率で逃げる
    if (f.metal && Math.random() < f.esc * (this.buff.hook ? .7 : 1)) {
      this.anim('fish', 'run', 500);
      Sound.stopMusic(); Sound.sfx('escape');
      await this.say(`${f.name}は すばやく泳ぎ去った！`);
      return this.finish('escape');
    }
    const act = f.metal ? (Math.random() < .5 ? 'rest' : 'pull') : this.pickFishAction();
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
    this.hideLine = true;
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
    c.onclick = e => { if (e.target.closest('[data-next]')) { this.stop(); this.onEnd(result, this); } };
    this.busy = false;
    return true;
  }
}
