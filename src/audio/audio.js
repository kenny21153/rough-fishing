// @ts-nocheck  （既存コード。段階的に TypeScript へ移行する）
// =============================================================
// ROUGH FISHING ― BGM・効果音（Web Audio で合成。音源ファイル不要）
// 曲はすべてこのゲーム用のオリジナル。
// =============================================================

export const Sound = (() => {
  let ctx = null, master, musicBus, sfxBus, noiseBuf;
  const opt = { bgm: true, sfx: true };
  try { Object.assign(opt, JSON.parse(localStorage.getItem('roughFishing.sound') || '{}')); } catch (e) { /* noop */ }
  const saveOpt = () => { try { localStorage.setItem('roughFishing.sound', JSON.stringify(opt)); } catch (e) { /* noop */ } };

  // ---- 初期化（iPhone はタップ操作の中でしか音を出せない） ----
  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        // iOS 17+：マナーモードでも鳴らせるようにする
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* noop */ }
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
        musicBus = ctx.createGain(); musicBus.gain.value = opt.bgm ? 0.32 : 0; musicBus.connect(master);
        sfxBus = ctx.createGain(); sfxBus.gain.value = opt.sfx ? 0.7 : 0; sfxBus.connect(master);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // iOS の初回無音対策
        const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(ctx.destination); b.start(0);
      }
      if (ctx.state !== 'running') {
        const old = ctx;
        ctx.resume().then(() => { if (wanted) startMusic(wanted); }).catch(() => {
          // iPhone で再開できなくなった場合は作り直す
          if (ctx === old) { try { old.close(); } catch (e) { /* noop */ } ctx = null; unlock(); }
        });
      }
      if (wanted && playing !== wanted) startMusic(wanted);
    } catch (e) { /* 音が出せない環境ではゲームだけ動かす */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().then(() => { if (wanted) startMusic(wanted); }).catch(() => {});
  });
  // 見張り役：1秒ごとに「鳴っているはずの曲」が止まっていないか確認して復帰させる
  setInterval(() => {
    if (!ctx || !wanted || ctx.state !== 'running') return;
    if (playing !== wanted || !timer) startMusic(wanted);
  }, 1000);

  // ---- 音の部品 ----
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(n) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(n);
    if (!m) return 0;
    const midi = 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function tone(bus, f, t, dur, { type = 'square', vol = 0.2, a = 0.005, r = 0.08, slide = 0, detune = 0 } = {}) {
    if (!ctx || !f) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, dur - r));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(bus, t, dur, { vol = 0.2, hp = 800, lp = 8000, sweep = 0 } = {}) {
    if (!ctx) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(lp, t);
    if (sweep) l.frequency.exponentialRampToValueAtTime(Math.max(60, lp * sweep), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(h); h.connect(l); l.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const kick = (t, v = 0.5) => tone(musicBus, 140, t, 0.16, { type: 'sine', vol: v, slide: 0.3, r: 0.12 });
  const snare = (t, v = 0.18) => noise(musicBus, t, 0.12, { vol: v, hp: 1200 });
  const hat = (t, v = 0.05) => noise(musicBus, t, 0.04, { vol: v, hp: 6000 });

  // ---- 効果音 ----
  const SFX = {
    select: t => tone(sfxBus, 880, t, 0.05, { vol: 0.08, r: 0.03 }),
    back:   t => tone(sfxBus, 520, t, 0.06, { vol: 0.08, r: 0.03 }),
    cast:   t => { noise(sfxBus, t, 0.35, { vol: 0.25, hp: 1500, lp: 9000, sweep: 0.2 }); tone(sfxBus, 900, t, 0.3, { type: 'sine', vol: 0.06, slide: 0.4 }); },
    plop:   t => tone(sfxBus, 600, t, 0.12, { type: 'sine', vol: 0.25, slide: 0.35 }),
    bite:   t => { [0, 0.09, 0.18].forEach(d => tone(sfxBus, 1200, t + d, 0.06, { type: 'square', vol: 0.12 })); },
    hit_on: t => { tone(sfxBus, 1046, t, 0.08, { vol: 0.15 }); tone(sfxBus, 1568, t + 0.07, 0.16, { vol: 0.15 }); },
    reel:   t => { for (let i = 0; i < 6; i++) noise(sfxBus, t + i * 0.035, 0.02, { vol: 0.18, hp: 3000 }); },
    hit:    t => { tone(sfxBus, 220, t, 0.12, { type: 'square', vol: 0.2, slide: 0.5 }); noise(sfxBus, t, 0.1, { vol: 0.2, hp: 400, lp: 3000 }); },
    crit:   t => { tone(sfxBus, 330, t, 0.1, { vol: 0.2, slide: 0.5 }); tone(sfxBus, 1320, t + 0.06, 0.25, { vol: 0.14, slide: 1.5 }); noise(sfxBus, t, 0.18, { vol: 0.25, hp: 300 }); },
    miss:   t => tone(sfxBus, 700, t, 0.2, { type: 'triangle', vol: 0.15, slide: 0.5 }),
    hurt:   t => { tone(sfxBus, 160, t, 0.2, { type: 'sawtooth', vol: 0.16, slide: 0.6 }); noise(sfxBus, t, 0.15, { vol: 0.12, hp: 200, lp: 1500 }); },
    run:    t => { for (let i = 0; i < 10; i++) noise(sfxBus, t + i * 0.025, 0.02, { vol: 0.16, hp: 2000 + i * 300 }); tone(sfxBus, 400, t, 0.3, { type: 'sawtooth', vol: 0.06, slide: 1.8 }); },
    splash: t => { noise(sfxBus, t, 0.45, { vol: 0.35, hp: 300, lp: 6000, sweep: 0.15 }); tone(sfxBus, 300, t, 0.2, { type: 'sine', vol: 0.15, slide: 0.4 }); },
    drag:   t => { for (let i = 0; i < 8; i++) tone(sfxBus, 1800 - i * 150, t + i * 0.03, 0.025, { vol: 0.07 }); },
    rest:   t => tone(sfxBus, 300, t, 0.4, { type: 'sine', vol: 0.08, slide: 0.8 }),
    snap:   t => { noise(sfxBus, t, 0.08, { vol: 0.5, hp: 2500 }); tone(sfxBus, 2000, t, 0.06, { vol: 0.2 }); [0.15, 0.32, 0.5].forEach((d, i) => tone(sfxBus, [392, 330, 262][i], t + d, 0.2, { type: 'triangle', vol: 0.15 })); },
    escape: t => { ['E5', 'C5', 'A4', 'F4'].forEach((n, i) => tone(sfxBus, freq(n), t + i * 0.14, 0.16, { type: 'triangle', vol: 0.15 })); },
    heal:   t => { ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => tone(sfxBus, freq(n), t + i * 0.06, 0.15, { type: 'sine', vol: 0.15 })); },
    coin:   t => { tone(sfxBus, 988, t, 0.06, { vol: 0.12 }); tone(sfxBus, 1319, t + 0.06, 0.2, { vol: 0.12 }); },
    fanfare: t => {
      const mel = [['C5', 0, .12], ['E5', .12, .12], ['G5', .24, .12], ['C6', .36, .36], ['A5', .78, .12], ['B5', .9, .12], ['C6', 1.02, .6]];
      mel.forEach(([n, d, l]) => { tone(sfxBus, freq(n), t + d, l, { vol: 0.13 }); tone(sfxBus, freq(n) / 2, t + d, l, { type: 'triangle', vol: 0.12 }); });
    },
    levelup: t => {
      // 駆け上がり → 和音で締める（約2秒）
      ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'].forEach((n, i) => tone(sfxBus, freq(n), t + i * 0.06, 0.09, { vol: 0.1, type: 'square' }));
      const t2 = t + 0.6;
      [['C5', 'E5', 'G5', 'C6'], ['D5', 'F5', 'A5', 'D6'], ['E5', 'G5', 'B5', 'E6']].forEach((ch, k) =>
        ch.forEach(n => tone(sfxBus, freq(n), t2 + k * 0.22, k === 2 ? 0.9 : 0.18, { vol: 0.07, type: k === 2 ? 'triangle' : 'square', r: k === 2 ? 0.5 : 0.06 })));
      tone(sfxBus, freq('C3'), t2, 0.3, { type: 'triangle', vol: 0.18 });
      tone(sfxBus, freq('E3'), t2 + 0.44, 1.0, { type: 'triangle', vol: 0.18, r: 0.5 });
      for (let i = 0; i < 6; i++) tone(sfxBus, 2000 + i * 300, t2 + 0.5 + i * 0.07, 0.08, { type: 'sine', vol: 0.05 });
    },
    boss:   t => { [0, 0.25, 0.5].forEach(d => tone(sfxBus, 65, t + d, 0.22, { type: 'sawtooth', vol: 0.25, slide: 0.7 })); noise(sfxBus, t, 0.8, { vol: 0.2, hp: 60, lp: 600 }); },
  };
  function sfx(name) {
    if (!ctx || !opt.sfx || ctx.state !== 'running') return;
    try { SFX[name] && SFX[name](ctx.currentTime + 0.01); } catch (e) { /* noop */ }
  }

  // ---- BGM（8分音符単位のステップ再生） ----
  // 記法：音名+オクターブ / '.' 休符 / '-' 前の音を伸ばす。'|' は小節区切り（読み飛ばし）
  const parse = s => s.split(/\s+/).filter(x => x && x !== '|');
  const TRACKS = {
    town: {  // 港町：のんびり
      bpm: 104, lead: 'triangle', leadVol: 0.16,
      mel: parse(`E5 - G5 - A5 G5 E5 - | D5 - E5 D5 C5 - - . | E5 - G5 - A5 - C6 - | B5 A5 G5 - - - - . |
                  A5 - G5 - E5 - D5 - | C5 - D5 E5 G5 - - . | A5 G5 E5 D5 C5 - D5 - | C5 - - - - - - .`),
      roots: ['C3', 'G2', 'F2', 'G2', 'A2', 'C3', 'F2', 'C3'],
      bass: [0, null, 7, null, 12, null, 7, null], bassType: 'triangle', bassVol: 0.2,
      drums: 'soft',
    },
    field: { // 釣り場：水辺の静けさ
      bpm: 88, lead: 'sine', leadVol: 0.15,
      mel: parse(`A4 - - C5 E5 - - - | D5 - C5 - B4 - - - | C5 - - E5 A5 - - - | G5 - E5 - D5 - - - |
                  F5 - - E5 D5 - C5 - | B4 - - C5 D5 - - - | E5 - D5 - C5 - B4 - | A4 - - - - - - .`),
      roots: ['A2', 'E2', 'A2', 'C3', 'F2', 'G2', 'E2', 'A2'],
      arp: [0, 7, 12, 16, 12, 7], arpVol: 0.05,
      bass: [0, null, null, null, 7, null, null, null], bassType: 'sine', bassVol: 0.22,
      drums: 'none',
    },
    battle: { // 通常バトル：前のめり
      bpm: 152, lead: 'square', leadVol: 0.1,
      mel: parse(`D5 - F5 - A5 - G5 F5 | E5 - C5 - D5 - - - | D5 - F5 - A5 - C6 - | Bb5 - A5 G5 A5 - - - |
                  G5 - Bb5 - A5 - F5 - | G5 - E5 - F5 - D5 - | E5 F5 G5 A5 Bb5 A5 G5 E5 | D5 - - - A4 - D5 -`),
      roots: ['D2', 'C2', 'D2', 'Bb1', 'G1', 'C2', 'A1', 'D2'],
      bass: [0, 12, 0, 12, 0, 12, 7, 12], bassType: 'sawtooth', bassVol: 0.11,
      drums: 'rock',
    },
    boss: { // ヌシ戦：重く速い
      bpm: 168, lead: 'sawtooth', leadVol: 0.08,
      mel: parse(`E5 - F5 - E5 - B4 - | C5 - B4 - A4 - B4 - | E5 - G5 - F5 - E5 - | D#5 - - - B4 - - - |
                  E5 F5 G5 - A5 - G5 F5 | E5 - F5 - G5 - - - | A5 G5 F5 E5 F5 E5 D5 C5 | B4 - - - B4 - - -`),
      roots: ['E2', 'F2', 'E2', 'B1', 'C2', 'C2', 'A1', 'B1'],
      bass: [0, 0, 12, 0, 0, 12, 0, 13], bassType: 'sawtooth', bassVol: 0.13,
      drums: 'heavy',
    },
  };

  let wanted = null, playing = null, timer = null, step = 0, nextT = 0;
  function startMusic(name) {
    stopTimer();
    playing = name;
    if (!ctx || !TRACKS[name]) return;
    step = 0; nextT = ctx.currentTime + 0.08;
    timer = setInterval(schedule, 25);
  }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; playing = null; }
  function schedule() {
    const tr = TRACKS[playing]; if (!tr || !ctx) return;
    const dt = 60 / tr.bpm / 2; // 8分音符
    // 処理が大きく遅れたら、溜まった音をまとめて鳴らさずに今から再開する
    if (nextT < ctx.currentTime - 0.3) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.15) {
      if (opt.bgm) playStep(tr, step, nextT, dt);
      step = (step + 1) % tr.mel.length;
      nextT += dt;
    }
  }
  function playStep(tr, i, t, dt) {
    const n = tr.mel[i];
    if (n !== '.' && n !== '-') {
      let len = 1; while (tr.mel[(i + len) % tr.mel.length] === '-' && len < 8) len++;
      tone(musicBus, freq(n), t, dt * len * 0.95, { type: tr.lead, vol: tr.leadVol, r: Math.min(0.15, dt * len * 0.4) });
    }
    const bar = Math.floor(i / 8), beat = i % 8;
    const root = freq(tr.roots[bar % tr.roots.length]);
    const bo = tr.bass[beat];
    if (bo !== null && bo !== undefined) tone(musicBus, root * Math.pow(2, bo / 12), t, dt * 0.9, { type: tr.bassType, vol: tr.bassVol, r: 0.05 });
    if (tr.arp) tone(musicBus, root * 2 * Math.pow(2, tr.arp[i % tr.arp.length] / 12), t, dt * 1.6, { type: 'sine', vol: tr.arpVol, r: 0.2 });
    if (tr.drums === 'soft') { if (beat === 0 || beat === 4) kick(t, 0.25); if (beat % 2 === 1) hat(t, 0.025); }
    if (tr.drums === 'rock') { if (beat === 0 || beat === 3 || beat === 4) kick(t, 0.4); if (beat === 2 || beat === 6) snare(t); hat(t); }
    if (tr.drums === 'heavy') { if (beat % 2 === 0 || beat === 7) kick(t, 0.45); if (beat === 2 || beat === 6) snare(t, 0.22); hat(t, 0.06); }
  }

  return {
    unlock,
    sfx,
    music(name) {
      wanted = name;
      if (playing === name) return;
      if (ctx) startMusic(name);
    },
    stopMusic() { wanted = null; stopTimer(); },
    get opt() { return opt; },
    toggle(key) {
      opt[key] = !opt[key]; saveOpt();
      if (ctx) {
        musicBus.gain.value = opt.bgm ? 0.32 : 0;
        sfxBus.gain.value = opt.sfx ? 0.7 : 0;
      }
    },
  };
})();
