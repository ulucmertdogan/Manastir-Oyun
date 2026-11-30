// Hızlı görsel kontrol: node tests/e2e/shot.mjs [url-ek] [dosya] [bekleme-ms]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [,, q = '', file = 'shot.png', wait = '2500', w = '1280', h = '720'] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', m => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message));
await page.goto('http://localhost:5173/' + q);
await page.waitForTimeout(+wait);
await page.screenshot({ path: 'tests/e2e/out/' + file });
console.log(logs.slice(0, 20).join('\n'));
await browser.close();
