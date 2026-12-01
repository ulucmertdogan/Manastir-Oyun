// Rehberli eğitim: telefonda el işaretinin gösterdiği hareketleri gerçek dokunmayla yapıp tüm dersleri bitirir.
// Kullanım (dev sunucusu açıkken): NODE_PATH=$(npm root -g) node tests/e2e/lessons.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
let pass = 0, total = 0;
const ok = (name, cond, info = '') => { total++; if (cond) pass++; console.log(`${cond ? 'GEÇTİ' : 'KALDI'}  ${name} ${info}`); };
await page.goto(BASE + '?fresh&nointro');
await page.waitForTimeout(2500);
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const st = () => page.evaluate(() => { const l = window.manastir.lessons; return { idx: l.idx, stage: l.stage, active: l.active, text: document.querySelector('.ltext')?.textContent }; });
const waitGo = async idx => { for (let i = 0; i < 80; i++) { const s = await st(); if (s.idx === idx && s.stage === 'go') return true; await page.waitForTimeout(250); } return false; };
const guidePts = async () => {
  for (let i = 0; i < 40; i++) {
    const d = await page.evaluate(() => { const svg = document.querySelector('.lguide'); return svg && svg.style.display !== 'none' ? svg.querySelector('path').getAttribute('d') : null; });
    if (d) return d.match(/-?[\d.]+,-?[\d.]+/g).map(p => { const [x, y] = p.split(',').map(Number); return { x, y }; });
    await page.waitForTimeout(150);
  }
  return null;
};
async function drag(pts) {
  await touch('touchStart', pts[0].x, pts[0].y);
  for (let i = 1; i <= 8; i++) { const f = i / 8; await touch('touchMove', pts[0].x + (pts[1].x - pts[0].x) * f, pts[0].y + (pts[1].y - pts[0].y) * f); await page.waitForTimeout(16); }
  await page.waitForTimeout(120);
  await touch('touchEnd', 0, 0);
  if (pts[2]) { await page.waitForTimeout(250); await touch('touchStart', pts[2].x, pts[2].y); await page.waitForTimeout(60); await touch('touchEnd', 0, 0); }
}

ok('İlk açılışta eğitim başlıyor', (await st()).active && (await st()).idx === 0);
ok('1. ders bitiyor (kuleler savunur)', await waitGo(1));
const names = ['Çanla kalabalığa vur', 'Zincirle geri çek', 'Zincirle gruba sürükle', 'Çanla yığına vur', 'Çanla muhafızı sendelet', 'Zincirle kalkanı sök'];
for (let k = 1; k <= 6; k++) {
  const pts = await guidePts();
  if (!pts) { ok(names[k - 1], false, 'el işareti yok'); break; }
  await drag(pts);
  const passed = await waitGo(k + 1);
  ok(`${k + 1}. ders: ${names[k - 1]}`, passed, passed ? '' : JSON.stringify(await st()));
  if (!passed) { await page.screenshot({ path: 'tests/e2e/out/ders-hata.png' }); break; }
  if (k === 1) await page.screenshot({ path: 'tests/e2e/out/ders-zincir.png' });
}
const s = await st();
ok('Son ekran: Savaşa başla', s.idx === 7 && await page.locator('.lnext').isVisible());
await page.screenshot({ path: 'tests/e2e/out/ders-son.png' });
await page.locator('.lnext').tap();
await page.waitForTimeout(500);
const g = await page.evaluate(() => ({ phase: window.manastir.game.phase, training: window.manastir.game.training, layout: window.manastir.game.layout }));
ok('Eğitimden sonra 1. maç kurulumu', g.phase === 'setup' && !g.training && g.layout[0] === 'bell', JSON.stringify(g));
await page.goto(BASE + '?nointro'); await page.waitForTimeout(2500);
ok('Eğitim bir kez görülünce tekrar açılmıyor', !(await page.evaluate(() => window.manastir.lessons.active)));
// Geç düğmesi
await page.goto(BASE + '?training&nointro'); await page.waitForTimeout(2000);
await page.locator('.lskip').tap(); await page.waitForTimeout(400);
ok('Geç düğmesi eğitimi atlıyor', !(await page.evaluate(() => window.manastir.lessons.active)) && (await page.evaluate(() => window.manastir.game.phase)) === 'setup');
ok('Sayfa hatası yok', errs.length === 0, errs.slice(0, 2).join(' | '));
console.log(`\n${pass}/${total} kontrol geçti`);
await browser.close();
process.exit(pass === total ? 0 : 1);
