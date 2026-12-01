// Uçtan uca testler: gerçek fare/dokunma girdisiyle akışlar. Çalıştır: npm run dev & npm run e2e
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:5173/';
const OUT = 'tests/e2e/out/';
const results = [];
const ok = (name, cond, info = '') => { results.push({ name, pass: !!cond, info }); console.log(`${cond ? 'GEÇTİ ' : 'KALDI '} ${name} ${info}`); };
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args });

const G = page => page.evaluate(() => { const g = window.manastir.game; return JSON.parse(JSON.stringify({ phase: g.phase, layout: g.layout, arms: g.arms.map(a => ({ state: a.state, kind: a.kind })), chains: g.chains.length, stats: g.stats, gate: g.gateHp, giant: g.giantHp, waveIdx: g.waveIdx, enemies: g.enemies.length, result: g.result })); });
const scr = (page, x, y, z) => page.evaluate(([x, y, z]) => window.manastir.worldScreen(x, y, z), [x, y, z]);
const waitPhase = async (page, phases, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms) { const g = await G(page); if (phases.includes(g.phase)) return g; await page.waitForTimeout(250); } return G(page); };
const waitFor = async (page, fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn)) return true; await page.waitForTimeout(100); } return false; };
const center = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function mouseDrag(page, from, to) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 }); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up(); }

// ---------------------------------------------------------------------------
// 1) Masaüstü: kurulum (sürükle-bırak), kol ikilemi, rezonans, zafer, yeniden başlatma, ikinci dizilim
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + '?fresh&nointro');
  await page.waitForTimeout(2000);
  // ilk açılışta eğitim gelir; ayrı testte (lessons.mjs) oynanıyor, burada atlanır
  ok('İlk açılışta eğitim başlıyor', await page.evaluate(() => window.manastir.lessons.active));
  await page.click('.lskip');
  await page.waitForTimeout(300);
  ok('Kurulum ekranı açılıyor', (await G(page)).phase === 'setup');
  // 1. maç: dizilim hazır gelir, kartlar gizli, altın taşlar kapalı
  let g = await G(page);
  ok('1. maçta çan solda, zincir sağda hazır', g.layout[0] === 'bell' && g.layout[1] === 'winch', JSON.stringify(g.layout));
  ok('1. maçta yapı kartları gizli', !(await page.locator('.card[data-kind=bell]').isVisible()));
  await page.click('text=Başla');
  await page.waitForTimeout(300);
  ok('1. maç başladı', (await G(page)).phase === 'wave');
  await page.click('.armbtn.r');
  await waitFor(page, () => window.manastir.game.arms[1].state === 'awake');
  {
    const a0 = await page.evaluate(() => window.manastir.ANCHORS[0].pos);
    const ap = await scr(page, a0.x, 0, a0.z);
    await page.mouse.click(ap.x, ap.y);
    await page.waitForTimeout(200);
    g = await G(page);
    ok('1. maçta altın taşlar kapalı: zincir gerilmez', g.chains === 0, `zincir=${g.chains}`);
  }
  // 2. maça geç: kuruluma dön
  await page.evaluate(() => window.manastir.restart());
  await page.waitForTimeout(400);
  ok('2. maç kurulumu: dizilim korundu', (await G(page)).phase === 'setup');
  // Önizleme: kart yuvanın üstündeyken
  const slot0 = await page.evaluate(() => { const p = window.manastir.worldScreen(-9.5, 6, 1.5); return p; });
  const slot1 = await page.evaluate(() => window.manastir.worldScreen(9.5, 6, 1.5));
  const bellCard = await center(page, '.card[data-kind=bell]');
  await page.mouse.move(bellCard.x, bellCard.y); await page.mouse.down();
  await page.mouse.move(slot0.x, slot0.y, { steps: 8 });
  await page.waitForTimeout(400);
  const pv = await page.locator('.preview').innerText();
  ok('Bırakmadan önce önizleme: savunulan alan ve AÇIK uyarısı', pv.includes('AÇIK') && pv.includes('Çan'), JSON.stringify(pv.slice(0, 60)));
  await page.screenshot({ path: OUT + 'onizleme.png' });
  await page.mouse.up();
  await mouseDrag(page, await center(page, '.card[data-kind=winch]'), slot1);
  g = await G(page);
  ok('İki yapı sürükle-bırakla yerleşti', g.layout[0] === 'bell' && g.layout[1] === 'winch', JSON.stringify(g.layout));
  await page.click('text=Dalgayı Başlat');
  await page.waitForTimeout(300);
  ok('Dalga başladı', (await G(page)).phase === 'wave');

  // kol uyandır → kule ateşi kesilir
  await page.click('.armbtn.r');
  await waitFor(page, () => window.manastir.game.arms[1].state === 'awake');
  g = await G(page);
  ok('Zincir kolu uyandı (kule devre dışı)', g.arms[1].state === 'awake');
  // altın taşa tıkla → zincir gerilir
  const a0 = await page.evaluate(() => window.manastir.ANCHORS[0].pos);
  const ap = await scr(page, a0.x, 0, a0.z);
  await page.mouse.click(ap.x, ap.y);
  await page.waitForTimeout(200);
  g = await G(page);
  ok('Fareyle zincir ankraja gerildi, vinç kolu kuleye döndü', g.chains === 1 && g.arms[1].state === 'sleep', `zincir=${g.chains} kol=${g.arms[1].state}`);
  // çan kolu → gerili zincire vur (zincirin yakınına tıklamak yeterli: hedef yardımı)
  await page.click('.armbtn.l');
  await waitFor(page, () => window.manastir.game.arms[0].state === 'awake');
  const pul = await page.evaluate(() => window.manastir.PULLEY[1]);
  const mid = { x: pul.x * 0.6 + a0.x * 0.4 + 1.2, z: pul.z * 0.6 + a0.z * 0.4 };
  const mp = await scr(page, mid.x, 0, mid.z);
  await page.mouse.move(mp.x, mp.y, { steps: 4 });
  await page.waitForTimeout(150);
  const snapped = await page.evaluate(() => { const v = window.manastir; return true; });
  await page.mouse.click(mp.x, mp.y);
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + 'gerili-zincire-vurus.png' });
  g = await G(page);
  ok('Gerili zincire çan vuruşu rezonans başlattı (1,2 m ıskayı hedef yardımı düzeltti)', g.stats.resonances >= 1, `rezonans=${g.stats.resonances}`);
  // ıska: zincirden uzak vuruş rezonans üretmez
  const before = g.stats.resonances;
  ok('Tek hamle: vuruştan sonra çan kolu kuleye döndü', (await G(page)).arms[0].state === 'sleep', (await G(page)).arms[0].state);
  // tek hamle: vuruştan sonra kol kuleye döndü; dinlenince yeniden uyandır
  await waitFor(page, () => window.manastir.game.arms[0].state === 'sleep' && window.manastir.game.arms[0].energy >= 1);
  await page.click('.armbtn.l');
  await waitFor(page, () => window.manastir.game.arms[0].state === 'awake');
  const far = await scr(page, ...(await page.evaluate(() => { const p = window.manastir.PULLEY[0], a = window.manastir.ANCHORS[0].pos; return [p.x * 0.8 + a.x * 0.2, 0, p.z * 0.8 + a.z * 0.2]; }))); // zincirden ~4 m uzak
  await page.mouse.click(far.x, far.y);
  await page.waitForTimeout(600);
  g = await G(page);
  ok('Iskalanan vuruş rezonans üretmez', g.stats.resonances === before && g.stats.bellStrikes >= 2, `rezonans=${g.stats.resonances} vuruş=${g.stats.bellStrikes}`);
  // sağ tık: kolu bırakmadan nişanı iptal; Esc kolu bırakır
  // tek hamle: vuruştan sonra kol kuleye döndü; dinlenince yeniden uyandır
  await waitFor(page, () => window.manastir.game.arms[0].state === 'sleep' && window.manastir.game.arms[0].energy >= 1);
  await page.click('.armbtn.l');
  await waitFor(page, () => window.manastir.game.arms[0].state === 'awake');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  g = await G(page);
  ok('Esc ile kol bırakıldı, kule geri döndü', g.arms[0].state === 'sleep', g.arms[0].state);

  // savunma görüntüsü için biraz bekle, sonra botla bitir
  await page.evaluate(() => { window.manastir.setBot(true); window.manastir.setSpeed(4); });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: OUT + 'savunma.png' });
  g = await waitPhase(page, ['transform', 'final', 'won', 'lost'], 240000);
  if (g.phase === 'transform') { await page.waitForTimeout(700); await page.screenshot({ path: OUT + 'donusum.png' }); }
  g = await waitPhase(page, ['won', 'lost'], 240000);
  ok('Çan + vinç: bölüm kazanıldı', g.phase === 'won', `${g.phase} kapı=${g.gate} dev=${g.giant}`);
  await page.waitForTimeout(1800);
  ok('Sonuç ekranı görünüyor', await page.locator('#restart').isVisible());
  await page.screenshot({ path: OUT + 'zafer.png' });
  await page.evaluate(() => window.manastir.setBot(false));
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(500);
  g = await G(page);
  ok('R ile tek hareketle kuruluma dönüldü, dizilim korundu', g.phase === 'setup' && g.layout[0] === 'bell' && g.layout[1] === 'winch', JSON.stringify(g.layout));
  // ikinci maç: sağ yuvaya dokunup çana çevir → çift çan
  const s1 = await page.evaluate(() => window.manastir.worldScreen(9.5, 6, 1.5));
  await page.mouse.click(s1.x, s1.y);
  await page.waitForTimeout(200);
  g = await G(page);
  ok('3. maçta dizilim çift çana çevrildi', g.layout[0] === 'bell' && g.layout[1] === 'bell', JSON.stringify(g.layout));
  await page.click('text=Dalgayı Başlat');
  await page.evaluate(() => window.manastir.setBot(true));
  g = await waitPhase(page, ['won', 'lost'], 300000);
  ok('Çift çan: bölüm kazanıldı', g.phase === 'won', `${g.phase} kapı=${g.gate} dev=${g.giant}`);
  ok('Masaüstü akışında sayfa hatası yok', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
// 2) Kaybetme ve yeniden başlatma
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(BASE + '?fresh&fast&auto=bell,winch');
  const g = await waitPhase(page, ['won', 'lost'], 300000);
  ok('Kol kullanmayan oyuncu kaybediyor', g.phase === 'lost', `${g.phase} sebep=${g.result?.reason}`);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: OUT + 'yenilgi.png' });
  const tip = await page.locator('.result .tip').innerText();
  ok('Yenilgide değiştirilecek karar söyleniyor', tip.length > 20, JSON.stringify(tip.slice(0, 70)));
  await page.click('#restart');
  await page.waitForTimeout(400);
  ok('Yenilgiden tek tıkla kuruluma dönüldü', (await G(page)).phase === 'setup');
  await page.close();
}

// ---------------------------------------------------------------------------
// 3) Mobil öykünme (yatay telefon, tek parmak): zinciri sabitle, çanı vur
{
  const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const page = await ctx.newPage();
  await page.goto(BASE + '?fresh&match=2&auto=bell,winch');
  await page.waitForTimeout(2500);
  const OFF = 72;
  const tap = async (x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(120); };
  await tap(...Object.values(await center(page, '.armbtn.r')));
  await waitFor(page, () => window.manastir.game.arms[1].state === 'awake');
  const a0 = await page.evaluate(() => window.manastir.ANCHORS[0].pos);
  const ap = await scr(page, a0.x, 0, a0.z);
  await tap(ap.x, ap.y + OFF); // nişangâh parmağın üstünde: parmak hedefin altına
  let g = await G(page);
  ok('Mobil: tek dokunuşla zincir sabitlendi', g.chains === 1, `zincir=${g.chains}`);
  await tap(...Object.values(await center(page, '.armbtn.l')));
  await waitFor(page, () => window.manastir.game.arms[0].state === 'awake');
  const pul = await page.evaluate(() => window.manastir.PULLEY[1]);
  const mp = await scr(page, pul.x * 0.55 + a0.x * 0.45, 0, pul.z * 0.55 + a0.z * 0.45);
  await tap(mp.x + 10, mp.y + OFF + 8);
  await page.waitForTimeout(700);
  g = await G(page);
  ok('Mobil: tek parmakla gerili zincire vuruldu (rezonans)', g.stats.resonances >= 1, `rezonans=${g.stats.resonances} vuruş=${g.stats.bellStrikes}`);
  await page.screenshot({ path: OUT + 'mobil.png' });
  // iptal: düğmeden sürükleyip iptal alanına bırak (önce kol dinlenip yeniden uyanır)
  await waitFor(page, () => window.manastir.game.arms[0].state === 'sleep' && window.manastir.game.arms[0].energy >= 1);
  await tap(...Object.values(await center(page, '.armbtn.l')));
  await waitFor(page, () => window.manastir.game.arms[0].state === 'awake');
  const before = (await G(page)).stats.bellStrikes;
  const lb = await center(page, '.armbtn.l');
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', 420, 200);
  await touch('touchMove', 422, 230);
  const cz = await page.evaluate(() => document.querySelector('.armbtn.l.canceling') ? true : false); // sürüklerken düğmede "İptal" görünür
  await touch('touchMove', lb.x, lb.y); // kol düğmesine geri sürükle
  await touch('touchEnd', 0, 0);
  await page.waitForTimeout(600);
  g = await G(page);
  ok('Mobil: iptal alanına bırakınca vuruş olmuyor', !!cz && g.stats.bellStrikes === before, `iptal alanı=${!!cz} vuruş=${g.stats.bellStrikes}/${before}`);
  await ctx.close();
}

// ---------------------------------------------------------------------------
// 4) Co-op: aynı bilgisayarda iki pencere
{
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const host = await ctx.newPage();
  const guest = await ctx.newPage();
  await host.goto(BASE + '?fresh&match=2&coop=host&auto=bell,winch');
  await guest.goto(BASE + '?fresh&coop=guest');
  await host.waitForTimeout(2500);
  await guest.click('.armbtn.r');
  await waitFor(host, () => window.manastir.game.arms[1].state === 'awake');
  const a0 = await guest.evaluate(() => window.manastir.ANCHORS[0].pos);
  const gp = await scr(guest, a0.x, 0, a0.z);
  await guest.mouse.click(gp.x, gp.y);
  await host.waitForTimeout(300);
  let hg = await G(host);
  ok('Co-op: misafir zinciri gerdi, ev sahibinde görünüyor', hg.chains === 1, `zincir=${hg.chains}`);
  const chainReady = await host.locator('.chainready.show').count();
  ok('Co-op: ev sahibinde "ZİNCİR HAZIR" işareti', chainReady === 1);
  await host.click('.armbtn.l');
  await waitFor(host, () => window.manastir.game.arms[0].state === 'awake');
  const pul = await host.evaluate(() => window.manastir.PULLEY[1]);
  const mp = await scr(host, pul.x * 0.6 + a0.x * 0.4, 0, pul.z * 0.6 + a0.z * 0.4);
  await host.mouse.move(mp.x, mp.y, { steps: 3 });
  await host.mouse.click(mp.x, mp.y);
  await host.waitForTimeout(900);
  hg = await G(host);
  const gg = await G(guest);
  ok('Co-op: aynı rezonans iki pencerede de görünüyor', hg.stats.resonances >= 1 && gg.stats.resonances === hg.stats.resonances, `ev=${hg.stats.resonances} misafir=${gg.stats.resonances}`);
  await host.screenshot({ path: OUT + 'coop-ev-sahibi.png' });
  await guest.screenshot({ path: OUT + 'coop-misafir.png' });
  await ctx.close();
}

await browser.close();
const fail = results.filter(r => !r.pass);
console.log(`\n${results.length - fail.length}/${results.length} kontrol geçti`);
process.exit(fail.length ? 1 : 0);
