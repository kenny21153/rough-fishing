// HD-2D 試作の確認（iPhone 相当）。使い方: npm run build → npm run preview -- --port 4173 → node e2e/hd2d.cjs
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '.';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + '/hd_title.png' });
  await p.tap('#btn-hd2d');
  await p.waitForSelector('#hd.active canvas', { timeout: 20000 });
  await p.waitForTimeout(2500);
  // 自動画質は止めて「高」で撮る（テスト環境はソフトウェア描画で遅いため）
  await p.evaluate(() => { const b = document.querySelector('[data-t=q]'); b.click(); });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + '/hd_day.png' });
  // 歩く
  const hold = async (d, ms) => { const el = await p.$(`#hd .m-pad [data-d=${d}]`); const bb = await el.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.waitForTimeout(ms); await p.mouse.up(); await p.waitForTimeout(600); };
  await hold('up', 900);
  await p.screenshot({ path: OUT + '/hd_walk.png' });
  await p.evaluate(() => document.querySelector('[data-t=time]').click()); await p.waitForTimeout(1200);
  await p.screenshot({ path: OUT + '/hd_evening.png' });
  await p.evaluate(() => document.querySelector('[data-t=time]').click()); await p.waitForTimeout(1200);
  await p.screenshot({ path: OUT + '/hd_night.png' });
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + '/hd_land.png' });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500);
  const fps = await p.textContent('.hd-fps');
  // 戻る
  await p.evaluate(() => document.querySelector('[data-t=exit]').click()); await p.waitForTimeout(500);
  const back = await p.$('#title.active') !== null && await p.$('#hd') === null;
  console.log('fps(テスト環境・ソフト描画):', fps, ' タイトルに戻れた:', back);
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'エラーなし');
  await b.close();
})();
