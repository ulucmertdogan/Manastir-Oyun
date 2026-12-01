// İkonu SVG kaynağından PNG boyutlarına çevirir: node scripts/icons.mjs
import { createRequire } from 'module';
import { readFileSync, writeFileSync } from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const src = readFileSync('scripts/icon-src.svg', 'utf8');
// maskelenebilir sürüm: içerik güvenli bölgeye (merkezden %40 yarıçap) sığsın diye küçültülür
const maskable = src.replace('<g id="art">', '<g id="art" transform="translate(256 262) scale(0.8) translate(-256 -262)">');
writeFileSync('public/icon.svg', src);
const browser = await chromium.launch();
const page = await browser.newPage();
const jobs = [[src, 512, 'icon-512.png'], [src, 192, 'icon-192.png'], [src, 180, 'apple-touch-icon.png'], [src, 32, 'favicon-32.png'], [maskable, 512, 'icon-maskable-512.png']];
for (const [svg, size, name] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.screenshot({ path: 'public/' + name, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log('ikonlar üretildi');
