// HD-2D：描画方式の見比べ（同じ場所・同じ時間帯）。
// B方式 / B＋（優先0）/ B＋光（優先0＋1）/ 従来 を、昼・夕方・夜で撮る。
// 使い方: npm run build → npm run preview -- --port 4173 → node e2e/hd2d-compare.cjs
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '.';
const MODES = (process.env.MODES || 'B方式,B＋,B＋光,従来').split(',');
const TIMES = (process.env.TIMES || '昼,夕方,夜').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(500);
  await p.tap('#btn-hd2d'); await p.waitForSelector('#hd.active canvas', { timeout: 20000 }); await p.waitForTimeout(2500);
  const click = sel => p.evaluate(s => document.querySelector(s).click(), sel);
  const setMode = async m => { for (let i = 0; i < 6 && !(await p.textContent('[data-t=mode]')).endsWith('：' + m); i++) { await click('[data-t=mode]'); await p.waitForTimeout(500); } };
  const setTime = async t => { for (let i = 0; i < 4 && !(await p.textContent('[data-t=time]')).endsWith('：' + t); i++) { await click('[data-t=time]'); await p.waitForTimeout(200); } };
  for (const t of TIMES) {
    await setTime(t);
    for (const m of MODES) {
      await setMode(m);
      if (m === '従来' && (await p.textContent('[data-t=q]')).includes('自動')) { await click('[data-t=q]'); }
      await p.waitForTimeout(1800);
      await p.screenshot({ path: `${OUT}/cmp_${m}_${t}.png` });
      console.log(t, m, await p.textContent('.hd-fps'));
    }
  }
  await setMode('B＋光'); await setTime('夕方');
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(1800);
  await p.screenshot({ path: `${OUT}/cmp_B＋光_横.png` });
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'エラーなし');
  await b.close();
})();
