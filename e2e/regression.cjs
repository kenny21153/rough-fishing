// =============================================================
// 画面の総合テスト（iPhone 相当）
// 使い方:  npm run build  →  npm run preview -- --port 4173  →  node e2e/regression.cjs
// =============================================================
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '.';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = [], ok = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_TUNNEL|net::/.test(m.text())) errs.push(m.text()); });
  const check = (name, cond) => (cond ? ok : errs).push((cond ? 'OK  ' : 'NG  ') + name);
  const tapMsg = async n => { for (let i = 0; i < n; i++) { await p.tap('#m-msg').catch(() => {}); await p.waitForTimeout(120); } };

  await p.goto(URL); await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + '/e2e_title.png' });
  await p.evaluate(() => { RF.Settings.fast = true; });
  await p.tap('#btn-new'); await p.tap('[data-back]'); await p.waitForTimeout(300);
  check('マップ表示', await p.$('#map.active') !== null);

  // 会話
  await p.evaluate(() => { RF.Field.close(); Object.assign(RF.G.pos, { x: 9, y: 18, dir: 'right' }); RF.mapScreen(); });
  await p.waitForTimeout(200); await p.tap('#m-a'); await p.waitForTimeout(200);
  check('長老と会話', (await p.textContent('#m-msg')).includes('ルアーナ'));
  await tapMsg(3);

  // 釣具店の入口
  await p.evaluate(() => { RF.Field.close(); Object.assign(RF.G.pos, { x: 5, y: 16, dir: 'up' }); RF.mapScreen(); });
  await p.keyboard.down('ArrowUp'); await p.waitForTimeout(150); await p.keyboard.up('ArrowUp'); await p.waitForTimeout(400);
  check('釣具店に入る', (await p.textContent('#view h2').catch(() => '')) === '釣具店');
  await p.tap('[data-back]'); await p.waitForTimeout(200);

  // 竿を出して戦闘 → 逃げる
  await p.evaluate(() => { RF.Field.close(); Object.assign(RF.G.pos, { x: 14, y: 8, dir: 'left' }); RF.mapScreen(); });
  await p.waitForTimeout(200); await p.tap('#m-a');
  await p.waitForSelector('#b-cmd [data-c=flee]', { timeout: 10000 });
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/e2e_battle.png' });
  check('戦闘開始', !!(await p.evaluate(() => RF.battle && RF.battle.fish.name)));
  await p.tap('#b-cmd [data-c=flee]'); await p.waitForSelector('#b-cmd [data-next]'); await p.tap('#b-cmd [data-next]');
  await p.waitForTimeout(300);
  check('戦闘後マップへ戻る', await p.$('#map.active') !== null);

  // 釣り上げ＋レベルアップ
  await p.evaluate(() => { RF.Field.close(); RF.G.lv = 3; RF.G.exp = RF.content.GROWTH.next(3) - 5; RF.G.hp = 999; RF.startBattle(RF.content.FISH.find(f => f.id === 'nijimasu')); });
  await p.waitForSelector('#b-cmd [data-c=reel]', { timeout: 10000 });
  const gold0 = await p.evaluate(() => RF.G.gold);
  for (let i = 0; i < 20 && !(await p.$('.lvup-ov')); i++) {
    await p.evaluate(() => { RF.battle.hp = 1; RF.battle.buff.net = true; });
    if (await p.$('#b-cmd [data-c=reel]')) await p.tap('#b-cmd [data-c=reel]');
    await p.waitForTimeout(300); await p.tap('#b-msg').catch(() => {});
  }
  await p.waitForTimeout(1000);
  check('レベルアップ演出', await p.$('.lvup-ov') !== null);
  await p.screenshot({ path: OUT + '/e2e_lvup.png' });
  await p.tap('.lvup-ov'); await p.waitForSelector('#b-cmd [data-next]', { timeout: 10000 });
  check('お金が増える', (await p.evaluate(() => RF.G.gold)) > gold0);
  check('Lv4になる', (await p.evaluate(() => RF.G.lv)) === 4);
  await p.tap('#b-cmd [data-next]'); await p.waitForTimeout(300);

  // レア魚
  await p.evaluate(() => { RF.Field.close(); RF.G.hp = 999; RF.startBattle(RF.content.FISH.find(f => f.id === 'ginmekki')); });
  await p.waitForSelector('#b-cmd [data-c=reel]', { timeout: 10000 });
  check('レア魚の登場文', (await p.textContent('#b-msg')).includes('キラリ'));
  await p.tap('#b-cmd [data-c=flee]'); await p.waitForSelector('#b-cmd [data-next]'); await p.tap('#b-cmd [data-next]');

  // スタミナ切れ
  await p.evaluate(() => { RF.Field.close(); RF.startBattle(RF.content.FISH[0]); RF.battle.onEnd('exhaust'); });
  await p.waitForTimeout(400);
  check('スタミナ切れで宿屋前', (await p.evaluate(() => [RF.G.pos.x, RF.G.pos.y].join())) === '5,22');
  await tapMsg(3);

  // 船
  await p.evaluate(() => { RF.Field.close(); RF.G.lv = 20; Object.assign(RF.G.pos, { map: 'world', x: 12, y: 33, dir: 'down' }); RF.mapScreen(); });
  await p.waitForTimeout(200); await p.tap('#m-a'); await p.waitForTimeout(200); await p.tap('#m-msg');
  await p.waitForSelector('.dialog'); await p.tap('.dialog [data-v="1"]'); await p.waitForTimeout(400);
  check('船で島へ', (await p.evaluate(() => RF.G.pos.map)) === 'island');

  // 図鑑
  await p.evaluate(() => { RF.Field.close(); RF.dexScreen(); }); await p.waitForTimeout(200);
  check('図鑑表示（34種）', (await p.$$('.dex-cell')).length === 34);
  await p.screenshot({ path: OUT + '/e2e_dex.png' });

  // 横持ち
  await p.evaluate(() => RF.mapScreen()); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/e2e_land.png' });

  // 再読み込みしてセーブが残っているか
  await p.evaluate(() => RF.saveGame());
  await p.reload(); await p.waitForTimeout(600); await p.tap('#btn-continue'); await p.waitForTimeout(400);
  check('つづきから（Lv20・島）', (await p.evaluate(() => RF.G.lv + '/' + RF.G.pos.map)) === '20/island');

  console.log(ok.join('\n'));
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'エラーなし');
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
