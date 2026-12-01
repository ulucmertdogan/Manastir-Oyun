// Açılış kontrolü: dik ekran karşılaması → yan çevir → sinematik → başlık → dokun → kurulum.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:5173/';
const OUT = 'tests/e2e/out/';
const results = [];
const ok = (n, c, i = '') => { results.push(!!c); console.log(`${c ? 'GEÇTİ ' : 'KALDI '} ${n} ${i}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// Telefon: önce dik
{
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(BASE + '?fresh');
  await page.waitForTimeout(2500);
  ok('Dik ekranda tasarlanmış karşılama görünüyor', await page.locator('#splash.show').count() === 1);
  await page.screenshot({ path: OUT + 'acilis-dik.png' });
  const t0 = await page.evaluate(() => window.manastir.game.phase);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(1200);
  ok('Yan çevirince karşılama kalkıyor, sinematik başlıyor', await page.locator('#splash.show').count() === 0 && await page.locator('#skip.show').count() === 1);
  await page.screenshot({ path: OUT + 'acilis-bulut.png' });
  await page.waitForTimeout(4500); await page.screenshot({ path: OUT + 'acilis-kopru.png' });
  await page.waitForTimeout(3500); await page.screenshot({ path: OUT + 'acilis-gozler.png' });
  await page.waitForTimeout(3500);
  ok('Sinematik başlıkla bitiyor', await page.locator('#title.show').count() === 1);
  await page.screenshot({ path: OUT + 'acilis-baslik.png' });
  await page.touchscreen.tap(422, 300);
  await page.waitForTimeout(2600);
  ok('Dokununca kuruluma iniyor, arayüz geliyor', await page.locator('#title.show').count() === 0 && await page.locator('.setup').isVisible(), t0);
  await page.screenshot({ path: OUT + 'acilis-kurulum.png' });
  ok('Açılışta sayfa hatası yok', errs.length === 0, errs[0] ?? '');
  await ctx.close();
}
// PC: geç düğmesi ve ikinci açılışta doğrudan başlık
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(BASE + '?fresh');
  await page.waitForTimeout(2000);
  ok('PC: dik ekran adımı yok, sinematik doğrudan başlıyor', await page.locator('#splash.show').count() === 0 && await page.locator('#skip.show').count() === 1);
  await page.click('#skip');
  await page.waitForTimeout(800);
  ok('PC: "Geç" başlığa atlıyor', await page.locator('#title.show').count() === 1);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  ok('PC: Enter ile kuruluma geçiliyor', await page.locator('#title.show').count() === 0);
  await page.goto(BASE);
  await page.waitForTimeout(2000);
  ok('İkinci açılışta sinematik atlanıp başlık geliyor', await page.locator('#title.show').count() === 1 && await page.locator('#skip.show').count() === 0);
  await page.close();
}
await browser.close();
console.log(`${results.filter(Boolean).length}/${results.length} kontrol geçti`);
process.exit(results.every(Boolean) ? 0 : 1);
