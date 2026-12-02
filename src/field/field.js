// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
import { G, bossReady, clamp, pickFish, saveGame, spotBoss, stats } from '../core/state.js';
import { Sound } from '../audio/audio.js';
import { PX } from '../render/pixel.js';
import { BLOCK, BOSS_POS, DOORS, MAPS, NPCS, START_POS, WATER, regionAt, regionName } from '../world/map.js';
import { ask, dexScreen, innScreen, menuScreen, shopScreen, showScreen, startBattle } from '../ui/screens.js';
// =============================================================
// ROUGH FISHING ― マップ移動（描画・操作・会話・エンカウント）
// =============================================================

export const Field = (() => {
  const VIEW_TILES = 10;          // 横に見えるマス数（縦持ち時）
  const STEP_MS = 170;            // 1マス歩く時間
  const ENCOUNTER_SHORE = 1 / 4;  // 水に接したマスの遭遇率
  const ENCOUNTER_NEAR = 1 / 6;   // 水から2〜3マス以内の遭遇率
  const SAFE_STEPS = 2;           // 戦闘直後に遭遇しない歩数
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  let cv, cx, tile = 32, W = 0, H = 0, dpr = 1, raf = 0, active = false;
  const P = { x: 0, y: 0, dir: 'down', moving: false, fx: 0, fy: 0, t0: 0, frame: 0 };
  let held = null, busy = false, bobber = null, balloon = null, steps = 0, lastRegion = undefined;

  // ---------- マップ参照 ----------
  const grid = () => MAPS[G.pos.map].grid;
  const tileAt = (x, y) => { const g = grid(); return (g[y] && g[y][x]) || 'T'; };
  function npcsHere() {
    return NPCS.filter(n => n.map === G.pos.map).map(n => {
      const open = n.gate && G.lv >= n.gate;
      const [x, y] = open ? n.open : [n.x, n.y];
      return Object.assign({}, n, { x, y, isOpen: open });
    });
  }
  function bossesHere() {
    return Object.entries(BOSS_POS).filter(([sp, b]) => b.map === G.pos.map && bossReady(sp) && !G.dex[spotBoss(sp).id])
      .map(([sp, b]) => ({ spot: sp, x: b.x, y: b.y }));
  }
  const npcAt = (x, y) => npcsHere().find(n => n.x === x && n.y === y);
  const bossAt = (x, y) => bossesHere().find(b => b.x === x && b.y === y);
  function walkable(x, y) { return !BLOCK.has(tileAt(x, y)) && !npcAt(x, y); }
  function nearWater(x, y) { return Object.values(DIRS).some(([dx, dy]) => WATER.has(tileAt(x + dx, y + dy))); }
  // 一番近い水までの距離（3マスまで。なければ 99）
  function waterDist(x, y) {
    for (let r = 1; r <= 3; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (Math.abs(dx) + Math.abs(dy) === r && WATER.has(tileAt(x + dx, y + dy))) return r;
    return 99;
  }
  let safe = 0;

  // ---------- 画面 ----------
  function open() {
    if (!G.pos) G.pos = Object.assign({}, START_POS);
    P.x = G.pos.x; P.y = G.pos.y; P.dir = G.pos.dir || 'down'; P.moving = false;
    safe = SAFE_STEPS;
    showScreen('map');
    active = true; busy = false; held = null; bobber = null; balloon = null;
    lastRegion = undefined;
    resize();
    updateHud();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }
  function close() { active = false; held = null; cancelAnimationFrame(raf); }

  function resize() {
    const box = document.getElementById('m-view');
    const r = box.getBoundingClientRect();
    dpr = Math.min(3, window.devicePixelRatio || 1);
    W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const cssTile = W > H ? H / 9 : Math.max(W / VIEW_TILES, H / 17);   // 横持ちは高さ基準
    tile = 16 * Math.max(1, Math.round(cssTile * dpr / 16));           // デバイスピクセルで16の倍数
  }

  function updateHud() {
    const s = stats();
    const reg = regionAt(G.pos.map, P.x, P.y);
    if (reg !== lastRegion) {
      lastRegion = reg;
      Sound.music(reg ? 'field' : 'town');
      const el = document.getElementById('m-area');
      el.textContent = regionName(G.pos.map, P.x, P.y);
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    }
    document.getElementById('m-hud').innerHTML = `
      <span class="lv">Lv ${G.lv}</span>
      <span class="hp ${G.hp / s.maxHp < .3 ? 'low' : ''}">スタミナ <b>${G.hp}</b>/${s.maxHp}</span>
      <span class="mp">集中 <b>${G.mp}</b></span>
      <span class="gold">${G.gold.toLocaleString()}G</span>`;
  }

  // ---------- ループ ----------
  function loop(now) {
    if (!active) return;
    if (P.moving) {
      const k = Math.min(1, (now - P.t0) / STEP_MS);
      if (k >= 1) { P.moving = false; arrived(); }
    }
    if (!P.moving && held && !busy) tryMove(held, now);
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  function tryMove(dir, now) {
    P.dir = dir;
    const [dx, dy] = DIRS[dir];
    const nx = P.x + dx, ny = P.y + dy;
    if (!walkable(nx, ny)) return;
    P.fx = P.x; P.fy = P.y; P.x = nx; P.y = ny;
    P.moving = true; P.t0 = now || performance.now(); P.frame ^= 1;
  }

  async function arrived() {
    G.pos.x = P.x; G.pos.y = P.y; G.pos.dir = P.dir;
    steps++;
    if (steps % 10 === 0) saveGame();
    updateHud();
    // 建物の入口
    const door = DOORS.find(d => d.map === G.pos.map && d.x === P.x && d.y === P.y);
    if (door) { held = null; enterDoor(door); return; }
    // 水辺でのエンカウント
    const reg = regionAt(G.pos.map, P.x, P.y);
    if (safe > 0) { safe--; return; }
    const dist = waterDist(P.x, P.y);
    const rate = dist === 1 ? ENCOUNTER_SHORE : dist <= 3 ? ENCOUNTER_NEAR : 0;
    if (reg && Math.random() < rate) {
      held = null;
      await encounter(pickFish(reg), false);
    }
  }

  // ---------- Aボタン ----------
  async function pressA() {
    if (busy || P.moving) { if (dialogNext) dialogNext(); return; }
    const [dx, dy] = DIRS[P.dir];
    const tx = P.x + dx, ty = P.y + dy;
    const npc = npcAt(tx, ty);
    if (npc) return talk(npc);
    const boss = bossAt(tx, ty);
    if (boss) {
      busy = true;
      await say(['水面に巨大な影が揺れている……！']);
      busy = false;
      if (await ask('ヌシに挑みますか？', '挑む', 'やめる')) return encounter(spotBoss(boss.spot), true);
      return;
    }
    const reg = regionAt(G.pos.map, P.x, P.y);
    if (WATER.has(tileAt(tx, ty)) && reg) return castLine(reg, tx, ty);
    if (WATER.has(tileAt(tx, ty))) { busy = true; await say(['ここでは釣れそうにない。']); busy = false; }
  }

  async function talk(n) {
    busy = true;
    P.dir = P.dir; // 向きはそのまま
    const lines = n.gate ? (n.isOpen ? n.opened() : n.closed()) : n.talk();
    await say(lines.map(l => `<span class="who">${n.name}</span>${l}`));
    busy = false;
    if (n.warp && G.lv >= n.warp.lv) {
      if (await ask(n.map === 'world' ? '船に乗りますか？' : '港へ戻りますか？', '乗る', 'やめる')) {
        const [map, x, y, dir] = n.warp.to;
        G.pos = { map, x, y, dir };
        saveGame();
        Sound.sfx('splash');
        open();
      }
    }
  }

  async function castLine(reg, tx, ty) {
    busy = true; held = null;
    if (G.hp <= 0) { await say(['スタミナがない。宿屋で休もう。']); busy = false; return; }
    Sound.sfx('cast');
    bobber = { x: tx, y: ty, t: performance.now(), bite: false };
    await wait(520); Sound.sfx('plop');
    await wait(500 + Math.random() * 1100);
    bobber.bite = true; Sound.sfx('bite');
    await wait(450);
    bobber = null;
    busy = false;
    await encounter(pickFish(reg), false, true);
  }

  async function encounter(fish, isBoss, cast) {
    if (G.hp <= 0) return;
    busy = true; held = null;
    balloon = { t: performance.now() };
    if (!cast) Sound.sfx('bite');
    await wait(isBoss ? 300 : 500);
    balloon = null;
    const f = document.getElementById('flash');
    f.textContent = isBoss ? '!!' : '!';
    f.className = 'flash on' + (isBoss ? ' boss' : '');
    Sound.sfx(isBoss ? 'boss' : 'hit_on');
    await wait(620);
    f.className = 'flash';
    close();
    saveGame();
    startBattle(fish);
  }

  function enterDoor(d) {
    close();
    // 戻ったときは入口の1マス下に立つ
    G.pos = { map: d.map, x: d.x, y: d.y + 1, dir: 'down' };
    saveGame();
    Sound.sfx('select');
    ({ shop: () => shopScreen('rod'), items: () => shopScreen('item'), inn: innScreen, dex: () => dexScreen() })[d.action]();
  }

  // ---------- 会話ウィンドウ ----------
  let dialogNext = null;
  function say(lines) {
    const box = document.getElementById('m-msg');
    return new Promise(async res => {
      for (const l of lines) {
        box.innerHTML = `<p>${l}</p><i class="more">▼</i>`;
        box.classList.add('on');
        await new Promise(r => { dialogNext = () => { dialogNext = null; Sound.sfx('select'); r(); }; });
      }
      box.classList.remove('on');
      res();
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------- 描画（ドット絵。1ドット = k デバイスピクセルの整数倍） ----------
  const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997;
  function draw(now) {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.imageSmoothingEnabled = false;
    const g = grid(), MW = g[0].length, MH = g.length, s = tile, k = tile / 16;
    const DW = cv.width, DH = cv.height;
    let px = P.x, py = P.y;
    if (P.moving) {
      const t = Math.min(1, (now - P.t0) / STEP_MS);
      px = P.fx + (P.x - P.fx) * t; py = P.fy + (P.y - P.fy) * t;
    }
    // カメラ（ドット単位にそろえて、にじまないようにする）
    let camX = px * s + s / 2 - DW / 2, camY = py * s + s / 2 - DH / 2;
    camX = Math.round(clamp(camX, 0, Math.max(0, MW * s - DW)) / k) * k;
    camY = Math.round(clamp(camY, 0, Math.max(0, MH * s - DH)) / k) * k;
    cx.fillStyle = '#23569e'; cx.fillRect(0, 0, DW, DH);
    const x0 = Math.floor(camX / s), y0 = Math.floor(camY / s);
    const x1 = Math.min(MW - 1, x0 + Math.ceil(DW / s) + 1), y1 = Math.min(MH - 1, y0 + Math.ceil(DH / s) + 1);
    const wf = Math.floor(now / 600) % 2;
    for (let y = Math.max(0, y0); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++)
      drawTile(g, x, y, x * s - camX, y * s - camY, s, k, wf);
    // 看板（建物名）
    for (const d of DOORS) if (d.map === G.pos.map) drawSign(d.name, d.x * s - camX + s / 2, (d.y - 2) * s - camY + s * .5, k);
    // ヌシの影
    for (const b of bossesHere()) drawBoss(b.x * s - camX, b.y * s - camY, s, k, now);
    // 人（奥から順に）
    const ppl = npcsHere().map(n => ({ y: n.y, f: () => drawPerson(n.x * s - camX, n.y * s - camY, s, k, n.dir || 'down', 0, n.look, n.gate) }));
    const step = P.moving ? (Math.floor((now - P.t0) / (STEP_MS / 2)) + P.frame) % 2 : 0;
    ppl.push({ y: py, f: () => drawPerson(Math.round(px * s - camX), Math.round(py * s - camY), s, k, P.dir, step, 'hero') });
    ppl.sort((a, b) => a.y - b.y).forEach(p => p.f());
    if (bobber) drawBobber(bobber.x * s - camX, bobber.y * s - camY, s, k, now);
    if (balloon) cx.drawImage(PX.misc.balloon, Math.round(px * s - camX + s / 2 - 5 * k), Math.round(py * s - camY - 12 * k), 10 * k, 12 * k);
  }

  const isWater = c => WATER.has(c);
  const isLand = c => c && !isWater(c) && c !== 'b' && c !== 'k';
  function drawTile(g, gx, gy, x, y, s, k, wf) {
    const t = g[gy][gx], T = PX.T, h = hash(gx, gy);
    const put = img => cx.drawImage(img, x, y, s, s);
    const ground = () => put(T['grass' + (h % 4)]);
    switch (t) {
      case '.': ground(); break;
      case ',': put(T['flower' + (h % 4)]); break;
      case 'T': ground(); put(T.tree); break;
      case 'M': ground(); put(T.mount); break;
      case 's': put(T['sand' + (h % 3)]); break;
      case 'r': put(T['sand' + (h % 3)]); put(T.rock); break;
      case '=': put(T['path' + (h % 3)]); break;
      case 'D': put(T.door); break;
      case 'H': put(gx % 2 ? T.wallWin : T.wall); break;
      case 'R': { const up = g[gy - 1] && g[gy - 1][gx] === 'R', dn = g[gy + 1] && g[gy + 1][gx] === 'R'; put(!up ? T.roofTop : !dn ? T.roofEave : T.roofMid); break; }
      case '~': case 'w': case 'b': case 'k': {
        const deep = t === 'w' || (t === 'k' && g[gy] && (g[gy][gx - 1] === 'w' || g[gy][gx + 1] === 'w'));
        put(T[(deep ? 'deep' : 'water') + ((wf + (gx + gy)) % 2)]);
        if (t === '~' || t === 'w') {   // 岸辺の泡
          cx.fillStyle = '#dff2ff';
          const e = k, nb = (ax, ay) => isLand(g[ay] && g[ay][ax]);
          if (nb(gx, gy - 1)) { cx.fillRect(x, y, s, e); for (let i = 0; i < 16; i += 3) cx.fillRect(x + ((i + wf) % 16) * k, y + e, k, k); }
          if (nb(gx, gy + 1)) cx.fillRect(x, y + s - e, s, e);
          if (nb(gx - 1, gy)) { cx.fillRect(x, y, e, s); for (let i = 0; i < 16; i += 3) cx.fillRect(x + e, y + ((i + wf) % 16) * k, k, k); }
          if (nb(gx + 1, gy)) cx.fillRect(x + s - e, y, e, s);
        }
        if (t === 'b') put(T.bridge);
        if (t === 'k') put(T.pier);
        break;
      }
      default: ground();
    }
  }

  function drawSign(text, cxp, cyp, k) {
    const fs = 7 * k;
    cx.font = `${fs}px "DotGothic16", "Hiragino Sans", sans-serif`;
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const w = Math.ceil((cx.measureText(text).width + 6 * k) / k) * k, h = 10 * k;
    const x = Math.round((cxp - w / 2) / k) * k, y = Math.round((cyp - h / 2) / k) * k;
    cx.fillStyle = '#2a1608'; cx.fillRect(x - k, y - k, w + 2 * k, h + 2 * k);
    cx.fillStyle = '#7a4a22'; cx.fillRect(x, y, w, h);
    cx.fillStyle = '#a8703a'; cx.fillRect(x, y, w, k);
    cx.fillStyle = '#4e2c10'; cx.fillRect(x, y + h - k, w, k);
    cx.fillStyle = '#fff0c8'; cx.fillText(text, x + w / 2, y + h / 2 + k * .5);
  }

  function drawPerson(x, y, s, k, dir, frame, look, gate) {
    const set = PX.people[look] || PX.people.boy;
    const img = set[dir + frame] || set.down0;
    cx.fillStyle = 'rgba(0,0,0,.22)';
    cx.fillRect(x + 4 * k, y + 14 * k, 8 * k, 2 * k);
    cx.drawImage(img, x, y - k, s, s);
    if (gate) {   // 番人の槍
      cx.fillStyle = '#5a3a1a'; cx.fillRect(x + 13 * k, y + 1 * k, k, 14 * k);
      cx.fillStyle = '#d0d4da'; cx.fillRect(x + 12 * k, y, 3 * k, k); cx.fillRect(x + 13 * k, y - 2 * k, k, 2 * k);
    }
  }
  function drawBoss(x, y, s, k, now) {
    const b = Math.round(Math.sin(now / 400) * 1) * k;
    cx.save(); cx.globalAlpha = .7;
    cx.drawImage(PX.misc.shadow, x - 2 * k, y + 4 * k + b, 16 * k * 1.25, 7 * k * 1.25);
    cx.restore();
    cx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const p = ((now / 900 + i / 3) % 1);
      const sz = p < .6 ? k : 0;
      if (sz) cx.fillRect(x + (4 + i * 4) * k, y + Math.round((6 - p * 8)) * k, sz, sz);
    }
  }
  function drawBobber(x, y, s, k, now) {
    const t = Math.min(1, (now - bobber.t) / 520);
    const dip = bobber.bite ? (Math.floor(now / 90) % 2) * 2 * k : (Math.floor(now / 400) % 2) * k;
    const bx = x + 6 * k, by = y + 6 * k - Math.round((1 - t) * 10) * k + dip;
    if (t >= 1) {
      cx.fillStyle = 'rgba(255,255,255,.8)';
      const r = (Math.floor(now / 150) % 4) + 2;
      cx.fillRect(x + (8 - r) * k, y + 10 * k, k, k); cx.fillRect(x + (8 + r) * k, y + 10 * k, k, k);
      cx.fillRect(x + 8 * k - r * k, y + 10 * k, r * 2 * k, k);
    }
    cx.drawImage(PX.misc.bobber, bx, by, 4 * k, 4 * k);
  }

  // ---------- 入力 ----------
  function init() {
    cv = document.getElementById('m-canvas');
    cx = cv.getContext('2d');
    window.addEventListener('resize', () => { if (active) resize(); });
    window.addEventListener('orientationchange', () => setTimeout(() => active && resize(), 300));
    document.querySelectorAll('#m-pad [data-d]').forEach(b => {
      const d = b.dataset.d;
      const on = e => { e.preventDefault(); Sound.unlock(); held = d; b.classList.add('on'); if (dialogNext) dialogNext(); };
      const off = e => { e.preventDefault(); if (held === d) held = null; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointerleave', off);
      b.addEventListener('pointercancel', off);
    });
    const a = document.getElementById('m-a');
    a.addEventListener('pointerdown', e => { e.preventDefault(); Sound.unlock(); a.classList.add('on'); pressA(); });
    a.addEventListener('pointerup', () => a.classList.remove('on'));
    a.addEventListener('pointerleave', () => a.classList.remove('on'));
    document.getElementById('m-menu').addEventListener('click', () => { if (busy || !active) return; close(); menuScreen(); });
    document.getElementById('m-msg').addEventListener('pointerdown', e => { e.preventDefault(); if (dialogNext) dialogNext(); });
    const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
    window.addEventListener('keydown', e => {
      if (!active) return;
      if (KEYS[e.key]) { held = KEYS[e.key]; e.preventDefault(); if (dialogNext) dialogNext(); }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'z') { e.preventDefault(); if (!e.repeat) pressA(); }
      if (e.key === 'Escape' || e.key === 'x') { if (!busy) { close(); menuScreen(); } }
    });
    window.addEventListener('keyup', e => { if (KEYS[e.key] === held) held = null; });
  }

  return { init, open, close, say, get active() { return active; } };
})();
