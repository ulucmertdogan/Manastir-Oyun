// Bot ile oynatıp belirli anlarda görüntü al: node tests/e2e/play.mjs <query> <prefix> <saniyeler,virgüllü>
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [,, q = '', prefix = 'p', times = '5', w = '1280', h = '720'] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') logs.push('ERR: ' + m.text()); });
await page.goto('http://localhost:5173/' + q);
await page.waitForTimeout(1500);
let t0 = Date.now();
for (const t of times.split(',').map(Number)) {
  const wait = t * 1000 - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
  const info = await page.evaluate(() => { const g = window.manastir.game; return { phase: g.phase, wave: g.waveIdx, time: Math.round(g.time), gate: g.gateHp, giant: g.giantHp, enemies: g.enemies.length }; });
  await page.screenshot({ path: `tests/e2e/out/${prefix}_${t}.png` });
  console.log(t, JSON.stringify(info));
}
console.log(logs.slice(0, 15).join('\n'));
await browser.close();
