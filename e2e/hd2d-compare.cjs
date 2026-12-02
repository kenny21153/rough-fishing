// HD-2D：B方式と従来の見比べ（同じ場所・同じ時間帯）。
// 使い方: npm run build → npm run preview -- --port 4173 → node e2e/hd2d-compare.cjs
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '.';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(500);
  await p.tap('#btn-hd2d'); await p.waitForSelector('#hd.active canvas', { timeout: 20000 }); await p.waitForTimeout(2500);
  const click = sel => p.evaluate(s => document.querySelector(s).click(), sel);
  const mode = () => p.textContent('[data-t=mode]');
  if (!(await mode()).includes('B')) { await click('[data-t=mode]'); await p.waitForTimeout(800); }
  const shots = async tag => {
    for (const t of ['昼', '夕方', '夜']) {
      while (!(await p.textContent('[data-t=time]')).includes(t)) { await click('[data-t=time]'); await p.waitForTimeout(200); }
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${OUT}/cmp_${tag}_${t}.png` });
    }
  };
  await shots('B');
  console.log('B方式:', await p.textContent('.hd-fps'));
  await click('[data-t=mode]'); await p.waitForTimeout(1000);
  await click('[data-t=q]'); await p.waitForTimeout(600);     // 従来は「高」で固定して撮る
  await shots('従来');
  await click('[data-t=mode]'); await p.waitForTimeout(800);
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/cmp_B_横.png` });
  console.log('横持ち B方式:', await p.textContent('.hd-fps'));
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'エラーなし');
  await b.close();
})();
