// =============================================================
// ROUGH FISHING ― マップ移動（描画・操作・会話・エンカウント）
// =============================================================
'use strict';

const Field = (() => {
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
    tile = Math.ceil(W > H ? H / 9 : Math.max(W / VIEW_TILES, H / 17));   // 横持ちは高さ基準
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

  // ---------- 描画 ----------
  const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997;
  function draw(now) {
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = grid(), MW = g[0].length, MH = g.length, s = tile;
    let px = P.x, py = P.y;
    if (P.moving) {
      const k = Math.min(1, (now - P.t0) / STEP_MS);
      px = P.fx + (P.x - P.fx) * k; py = P.fy + (P.y - P.fy) * k;
    }
    // カメラ（プレイヤー中心、マップ端で止める）
    let camX = px * s + s / 2 - W / 2, camY = py * s + s / 2 - H / 2;
    camX = clamp(camX, 0, Math.max(0, MW * s - W)); camY = clamp(camY, 0, Math.max(0, MH * s - H));
    cx.fillStyle = '#1d4f86'; cx.fillRect(0, 0, W, H);
    const x0 = Math.floor(camX / s), y0 = Math.floor(camY / s);
    const x1 = Math.min(MW - 1, x0 + Math.ceil(W / s) + 1), y1 = Math.min(MH - 1, y0 + Math.ceil(H / s) + 1);
    for (let y = Math.max(0, y0); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++)
      drawTile(g, x, y, Math.round(x * s - camX), Math.round(y * s - camY), s, now);
    // 看板（建物名）
    for (const d of DOORS) if (d.map === G.pos.map) {
      const sx = d.x * s - camX + s / 2, sy = (d.y - 2) * s - camY + s * 0.55;
      cx.font = `bold ${Math.round(s * 0.36)}px sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      const w = cx.measureText(d.name).width + s * 0.3;
      cx.fillStyle = 'rgba(40,24,10,.85)'; roundRect(sx - w / 2, sy - s * 0.24, w, s * 0.48, s * 0.1); cx.fill();
      cx.fillStyle = '#ffe9b0'; cx.fillText(d.name, sx, sy + 1);
    }
    // ヌシの影
    for (const b of bossesHere()) drawBoss(b.x * s - camX, b.y * s - camY, s, now);
    // 人
    const people = npcsHere().map(n => ({ y: n.y, f: () => drawPerson(n.x * s - camX, n.y * s - camY, s, n.dir || 'down', 0, n.look) }));
    people.push({ y: py, f: () => drawPerson(px * s - camX, py * s - camY, s, P.dir, P.moving ? P.frame : 0, 'hero') });
    people.sort((a, b) => a.y - b.y).forEach(p => p.f());
    if (bobber) drawBobber(bobber.x * s - camX, bobber.y * s - camY, s, now);
    if (balloon) drawBalloon(px * s - camX, py * s - camY, s);
  }

  function roundRect(x, y, w, h, r) {
    cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r);
    cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath();
  }
  const fill = (c, x, y, w, h) => { cx.fillStyle = c; cx.fillRect(x, y, w, h); };
  function grass(x, y, s, gx, gy) {
    fill('#6cb85a', x, y, s, s);
    const h = hash(gx, gy);
    cx.fillStyle = '#5aa64a';
    cx.fillRect(x + (h % 7) / 8 * s, y + ((h >> 3) % 7) / 8 * s, s * 0.08, s * 0.16);
    cx.fillRect(x + ((h >> 2) % 7) / 8 * s, y + ((h >> 5) % 7) / 8 * s, s * 0.08, s * 0.14);
  }
  function drawTile(g, gx, gy, x, y, s, now) {
    const t = g[gy][gx];
    const isW = c => WATER.has(c);
    if (t === '.' || t === 'T' || t === ',' || t === 'M') grass(x, y, s, gx, gy);
    if (t === ',') {
      const h = hash(gx, gy);
      [['#ffe36b', .25, .3], ['#ff8fb0', .65, .55], ['#fff', .4, .75]].forEach(([c, a, b], i) => {
        cx.fillStyle = c; cx.beginPath(); cx.arc(x + a * s + (h % 3) * 2, y + b * s, s * 0.07, 0, 7); cx.fill();
      });
    }
    if (t === 'T') {
      fill('#6b4a2a', x + s * 0.42, y + s * 0.6, s * 0.16, s * 0.32);
      cx.fillStyle = '#2f7d3a'; cx.beginPath(); cx.arc(x + s / 2, y + s * 0.42, s * 0.38, 0, 7); cx.fill();
      cx.fillStyle = '#3f9a48'; cx.beginPath(); cx.arc(x + s * 0.42, y + s * 0.34, s * 0.22, 0, 7); cx.fill();
    }
    if (t === 'M') {
      cx.fillStyle = '#8a7a66'; cx.beginPath(); cx.moveTo(x - s * 0.05, y + s); cx.lineTo(x + s / 2, y + s * 0.05); cx.lineTo(x + s * 1.05, y + s); cx.fill();
      cx.fillStyle = '#6f604f'; cx.beginPath(); cx.moveTo(x + s / 2, y + s * 0.05); cx.lineTo(x + s * 1.05, y + s); cx.lineTo(x + s * 0.55, y + s); cx.fill();
      cx.fillStyle = '#f2f2ee'; cx.beginPath(); cx.moveTo(x + s * 0.33, y + s * 0.3); cx.lineTo(x + s / 2, y + s * 0.05); cx.lineTo(x + s * 0.67, y + s * 0.3); cx.fill();
    }
    if (t === 's' || t === 'r') {
      fill('#e8d49a', x, y, s, s);
      const h = hash(gx, gy); cx.fillStyle = '#d6bf82';
      cx.fillRect(x + (h % 5) / 6 * s, y + ((h >> 3) % 5) / 6 * s, s * 0.08, s * 0.08);
    }
    if (t === 'r') {
      cx.fillStyle = '#7d828a'; cx.beginPath(); cx.ellipse(x + s / 2, y + s * 0.6, s * 0.4, s * 0.32, 0, 0, 7); cx.fill();
      cx.fillStyle = '#a3a8ae'; cx.beginPath(); cx.ellipse(x + s * 0.42, y + s * 0.52, s * 0.2, s * 0.14, 0, 0, 7); cx.fill();
    }
    if (t === '=' || t === 'D') fill('#d2b27a', x, y, s, s);
    if (isW(t) || t === 'b' || t === 'k') {
      const deep = t === 'w';
      fill(deep ? '#2a64a8' : '#4a9ad6', x, y, s, s);
      const ph = now / 700 + gx * 0.9 + gy * 1.7;
      cx.fillStyle = 'rgba(255,255,255,.35)';
      cx.fillRect(x + s * (0.15 + 0.1 * Math.sin(ph)), y + s * 0.3, s * 0.3, s * 0.05);
      cx.fillRect(x + s * (0.55 + 0.1 * Math.cos(ph)), y + s * 0.68, s * 0.28, s * 0.05);
      if (isW(t)) {   // 岸の白い縁
        const land = (ax, ay) => { const c = (g[ay] && g[ay][ax]); return c && !isW(c) && c !== 'b' && c !== 'k'; };
        cx.fillStyle = 'rgba(255,255,255,.55)';
        const e = s * 0.08;
        if (land(gx, gy - 1)) cx.fillRect(x, y, s, e);
        if (land(gx, gy + 1)) cx.fillRect(x, y + s - e, s, e);
        if (land(gx - 1, gy)) cx.fillRect(x, y, e, s);
        if (land(gx + 1, gy)) cx.fillRect(x + s - e, y, e, s);
      }
    }
    if (t === 'b' || t === 'k') {
      fill('#a87a48', x + (t === 'k' ? s * 0.12 : 0), y, t === 'k' ? s * 0.76 : s, s);
      cx.fillStyle = '#7d5a33';
      for (let i = 1; i < 4; i++) cx.fillRect(x + (t === 'k' ? s * 0.12 : 0), y + i * s / 4, t === 'k' ? s * 0.76 : s, s * 0.04);
    }
    if (t === 'R') {
      const top = g[gy - 1] && g[gy - 1][gx] === 'R';
      fill(top ? '#b94a3a' : '#c95a44', x, y, s, s);
      cx.fillStyle = 'rgba(0,0,0,.15)';
      for (let i = 0; i < 3; i++) cx.fillRect(x, y + i * s / 3, s, s * 0.05);
      if (!top) fill('#8a3328', x, y, s, s * 0.08);
    }
    if (t === 'H') {
      fill('#efe2c4', x, y, s, s);
      fill('#8ab8d8', x + s * 0.3, y + s * 0.25, s * 0.4, s * 0.35);
      fill('#6b4a2a', x + s * 0.48, y + s * 0.25, s * 0.04, s * 0.35);
    }
    if (t === 'D') {
      fill('#efe2c4', x, y, s, s * 0.15);
      fill('#7a4a24', x + s * 0.2, y + s * 0.1, s * 0.6, s * 0.9);
      cx.fillStyle = '#ffd36b'; cx.beginPath(); cx.arc(x + s * 0.68, y + s * 0.58, s * 0.05, 0, 7); cx.fill();
    }
  }

  const LOOKS = {
    hero:    { hat: '#3f6e52', body: '#e0803a', skin: '#f2c9a0', leg: '#2f3b4a', rod: true },
    elder:   { hat: null, hair: '#e8e8e8', body: '#6a5a8a', skin: '#efc49a', leg: '#4a3f5a' },
    girl:    { hat: null, hair: '#7a3e1a', body: '#e86a8a', skin: '#f6d0ab', leg: '#e86a8a' },
    boy:     { hat: '#3f6fc8', body: '#f0c040', skin: '#f2c9a0', leg: '#3a4a6a' },
    woman:   { hat: null, hair: '#3a2a1a', body: '#5aa07a', skin: '#f2c9a0', leg: '#5aa07a' },
    guard:   { hat: '#6a6f78', body: '#4a5a8a', skin: '#e8b88a', leg: '#2f3448', spear: true },
    captain: { hat: '#f4f4f4', body: '#1f3a6a', skin: '#e8b88a', leg: '#1f2a44', beard: true },
  };
  function drawPerson(x, y, s, dir, frame, look) {
    const L = LOOKS[look] || LOOKS.boy;
    const c = x + s / 2;
    cx.fillStyle = 'rgba(0,0,0,.2)'; cx.beginPath(); cx.ellipse(c, y + s * 0.92, s * 0.28, s * 0.08, 0, 0, 7); cx.fill();
    // 脚
    const lo = frame ? s * 0.06 : 0;
    fill(L.leg, c - s * 0.16, y + s * 0.66 - lo, s * 0.12, s * 0.26);
    fill(L.leg, c + s * 0.04, y + s * 0.66 + lo - (frame ? s * 0.06 : 0), s * 0.12, s * 0.26);
    // 胴
    cx.fillStyle = L.body; roundRect(c - s * 0.22, y + s * 0.38, s * 0.44, s * 0.34, s * 0.08); cx.fill();
    // 頭
    cx.fillStyle = L.skin; cx.beginPath(); cx.arc(c, y + s * 0.27, s * 0.17, 0, 7); cx.fill();
    if (L.hair) { cx.fillStyle = L.hair; cx.beginPath(); cx.arc(c, y + s * 0.23, s * 0.17, Math.PI, 0); cx.fill(); }
    if (L.hat) {
      cx.fillStyle = L.hat; cx.beginPath(); cx.arc(c, y + s * 0.22, s * 0.16, Math.PI, 0); cx.fill();
      const bx = dir === 'left' ? -s * 0.12 : dir === 'right' ? s * 0.12 : 0;
      fill(L.hat, c - s * 0.22 + bx, y + s * 0.2, s * 0.44, s * 0.05);
    }
    if (L.beard && dir !== 'up') { cx.fillStyle = '#ddd'; cx.beginPath(); cx.arc(c, y + s * 0.36, s * 0.1, 0, Math.PI); cx.fill(); }
    // 目
    if (dir !== 'up') {
      cx.fillStyle = '#222';
      const ex = dir === 'left' ? -s * 0.07 : dir === 'right' ? s * 0.07 : 0;
      if (dir === 'down') { cx.fillRect(c - s * 0.08, y + s * 0.27, s * 0.04, s * 0.05); cx.fillRect(c + s * 0.04, y + s * 0.27, s * 0.04, s * 0.05); }
      else cx.fillRect(c + ex - s * 0.02, y + s * 0.27, s * 0.04, s * 0.05);
    }
    // 竿・槍
    if (L.rod) {
      cx.strokeStyle = '#4a3420'; cx.lineWidth = Math.max(1.5, s * 0.04); cx.beginPath();
      const side = dir === 'left' ? -1 : 1;
      cx.moveTo(c + side * s * 0.2, y + s * 0.55); cx.lineTo(c + side * s * 0.45, y - s * 0.05); cx.stroke();
    }
    if (L.spear) {
      cx.strokeStyle = '#6b4a2a'; cx.lineWidth = Math.max(1.5, s * 0.05); cx.beginPath();
      cx.moveTo(c + s * 0.3, y + s * 0.85); cx.lineTo(c + s * 0.3, y + s * 0.02); cx.stroke();
      cx.fillStyle = '#c8ccd2'; cx.beginPath(); cx.moveTo(c + s * 0.24, y + s * 0.08); cx.lineTo(c + s * 0.3, y - s * 0.1); cx.lineTo(c + s * 0.36, y + s * 0.08); cx.fill();
    }
  }
  function drawBoss(x, y, s, now) {
    const b = Math.sin(now / 400) * s * 0.05;
    cx.save(); cx.globalAlpha = 0.75;
    cx.fillStyle = '#10243a';
    cx.beginPath(); cx.ellipse(x + s / 2, y + s / 2 + b, s * 0.62, s * 0.3, 0, 0, 7); cx.fill();
    cx.beginPath(); cx.moveTo(x + s * 1.05, y + s / 2 + b); cx.lineTo(x + s * 1.35, y + s * 0.25 + b); cx.lineTo(x + s * 1.35, y + s * 0.75 + b); cx.fill();
    cx.restore();
    cx.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 3; i++) {
      const p = ((now / 900 + i / 3) % 1);
      cx.beginPath(); cx.arc(x + s * (0.3 + i * 0.15), y + s * (0.3 - p * 0.4), s * 0.05 * (1 - p), 0, 7); cx.fill();
    }
  }
  function drawBobber(x, y, s, now) {
    const t = (now - bobber.t) / 520;
    const k = Math.min(1, t);
    const dip = bobber.bite ? Math.abs(Math.sin(now / 60)) * s * 0.12 : Math.sin(now / 300) * s * 0.03;
    const bx = x + s / 2, by = y + s / 2 - (1 - k) * s * 0.8 + dip;
    if (k >= 1) {
      cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.lineWidth = 1.5;
      const r = ((now / 600) % 1) * s * 0.4 + s * 0.1;
      cx.beginPath(); cx.ellipse(x + s / 2, y + s * 0.58, r, r * 0.4, 0, 0, 7); cx.stroke();
    }
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(bx, by, s * 0.1, 0, Math.PI); cx.fill();
    cx.fillStyle = '#e84a3a'; cx.beginPath(); cx.arc(bx, by, s * 0.1, Math.PI, 0); cx.fill();
  }
  function drawBalloon(x, y, s) {
    const bx = x + s / 2, by = y - s * 0.35;
    cx.fillStyle = '#fff'; roundRect(bx - s * 0.2, by - s * 0.25, s * 0.4, s * 0.42, s * 0.1); cx.fill();
    cx.fillStyle = '#e8402a'; cx.font = `900 ${Math.round(s * 0.36)}px sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText('!', bx, by - s * 0.03);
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
