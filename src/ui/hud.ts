// Türkçe arayüz: üst bilgi, kol düğmeleri, kurulum, doğrulma, sonuç, ayarlar.
import { C, L } from '../sim/config';
import { knight } from '../sim/sim';
import type { Game, Kind, Slot } from '../sim/types';
import { FINAL_GROUPS, WAVES } from '../sim/waves';

export const ICON: Record<Kind, string> = {
  bell: `<svg viewBox="0 0 48 48"><path d="M24 5c-2 0-3 1.2-3 2.6v1.6C14 11 11 17 11 25v7l-4 5h34l-4-5v-7c0-8-3-14-10-15.8V7.6C27 6.2 26 5 24 5z" fill="#d6a345" stroke="#6b4a12" stroke-width="2"/><circle cx="24" cy="41" r="3.5" fill="#d6a345" stroke="#6b4a12" stroke-width="2"/><path d="M14 30h20" stroke="#fbe7a8" stroke-width="2" opacity=".7"/></svg>`,
  winch: `<svg viewBox="0 0 48 48"><g fill="none" stroke="#9fe8d6" stroke-width="3.4"><rect x="6" y="8" width="11" height="15" rx="5.5"/><rect x="18" y="19" width="11" height="15" rx="5.5" transform="rotate(-40 23.5 26.5)"/><rect x="30" y="27" width="11" height="15" rx="5.5"/></g><circle cx="11.5" cy="15.5" r="2" fill="#e6b552"/></svg>`,
};
/** Başka bir sayfanın içinde (yayın görüntüleyicisi) çalışıyorsa indirme ve yeni pencere yok. */
const EMBEDDED = (() => { try { return window.self !== window.top; } catch { return true; } })();

export const KIND_NAME: Record<Kind, string> = { bell: 'Çan', winch: 'Zincir Vinci' };
export const SLOT_NAME: Record<Slot, string> = { 0: 'Sol yuva', 1: 'Sağ yuva' };
const KNIGHT_STATE: Record<string, string> = {
  advance: 'İlerliyor', plant: 'KALKANI DAYADI · zincir seker', windup: 'AĞIR VURUŞ HAZIRLIYOR', exposed: 'AÇIK VERDİ · şimdi!', stagger: 'SENDELEDİ · şimdi!', idle: '',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export interface HudCallbacks {
  onArmDown(slot: Slot, ev: PointerEvent): void;
  onStart(): void;
  onRiseHold(on: boolean): void;
  onRestart(): void;
  onSettings(key: string, value: any): void;
  onCardDown(kind: Kind, ev: PointerEvent): void;
  onSlotTap(slot: Slot): void;
}

export class Hud {
  root: HTMLElement;
  top: HTMLDivElement;
  gate: HTMLDivElement;
  waveTitle: HTMLDivElement;
  upcoming: HTMLDivElement;
  bars: HTMLDivElement;
  armBtns: HTMLDivElement[] = [];
  hintEl: HTMLDivElement;
  cancelEl: HTMLDivElement;
  setupEl: HTMLDivElement;
  cards: HTMLDivElement[] = [];
  startBtn: HTMLButtonElement;
  slotDrops: HTMLDivElement[] = [];
  previewEl: HTMLDivElement;
  riseEl: HTMLDivElement;
  resultEl: HTMLDivElement;
  settingsEl: HTMLDivElement;
  chainReadyEl: HTMLDivElement;
  coopEl: HTMLDivElement;
  hintTimer = 0;
  hintKey = '';

  constructor(root: HTMLElement, private cb: HudCallbacks, private settings: Record<string, any>) {
    this.root = root;
    this.top = el('div', 'top');
    this.gate = el('div', 'pill gate');
    const mid = el('div', 'wave');
    this.waveTitle = el('div', 'pill title');
    this.upcoming = el('div', 'upcoming');
    this.bars = el('div', 'bars');
    mid.append(this.waveTitle, this.upcoming, this.bars);
    const gear = el('div', 'pill gear', '⚙');
    gear.title = 'Ayarlar';
    gear.addEventListener('click', () => this.settingsEl.classList.toggle('open'));
    this.top.append(this.gate, mid, gear);
    root.append(this.top);

    for (const s of [0, 1] as Slot[]) {
      const b = el('div', 'armbtn ' + (s === 0 ? 'l' : 'r'));
      b.innerHTML = `<div class="ring"></div><span class="key">${s + 1}</span><div class="ic"></div><span class="st"></span>`;
      b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); cb.onArmDown(s, ev); });
      b.addEventListener('contextmenu', e => e.preventDefault());
      root.append(b);
      this.armBtns.push(b);
    }
    this.hintEl = el('div', 'hint hidden');
    this.cancelEl = el('div', 'cancel', 'İptal için buraya sürükle');
    this.chainReadyEl = el('div', 'chainready', 'ZİNCİR HAZIR');
    this.coopEl = el('div', 'pill coopbadge');
    this.coopEl.style.display = 'none';
    root.append(this.hintEl, this.cancelEl, this.chainReadyEl, this.coopEl);

    // kurulum
    this.setupEl = el('div', 'setup');
    const desc: Record<Kind, string> = {
      bell: 'Kule: yakındakileri sendeletir. Kol: hedefe ağır vuruş.',
      winch: 'Kule: öndekini geri çeker. Kol: düşman sürükler, zinciri gerer.',
    };
    for (const k of ['bell', 'winch'] as Kind[]) {
      const c = el('div', 'card', `${ICON[k]}<div class="n">${KIND_NAME[k]}</div><div class="d">${desc[k]}</div>`);
      c.dataset.kind = k;
      c.addEventListener('pointerdown', ev => { ev.preventDefault(); cb.onCardDown(k, ev); });
      this.setupEl.append(c);
      this.cards.push(c);
    }
    this.startBtn = el('button', 'btn', 'Dalgayı Başlat');
    this.startBtn.addEventListener('click', () => cb.onStart());
    this.setupEl.append(this.startBtn);
    root.append(this.setupEl);
    for (const s of [0, 1] as Slot[]) {
      const d = el('div', 'slotdrop', `<span>${SLOT_NAME[s]}</span>`);
      d.addEventListener('pointerup', () => cb.onSlotTap(s));
      root.append(d);
      this.slotDrops.push(d);
    }
    this.previewEl = el('div', 'preview');
    root.append(this.previewEl);

    // doğrul
    this.riseEl = el('div', 'rise', '<div class="ring"></div><div>DOĞRUL<small>basılı tut · Boşluk</small></div>');
    const down = (e: PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); cb.onRiseHold(true); };
    const up = () => cb.onRiseHold(false);
    this.riseEl.addEventListener('pointerdown', down);
    this.riseEl.addEventListener('pointerup', up);
    this.riseEl.addEventListener('pointercancel', up);
    this.riseEl.addEventListener('pointerleave', up);
    root.append(this.riseEl);

    this.resultEl = el('div', 'result');
    root.append(this.resultEl);

    this.settingsEl = el('div', 'settings');
    root.append(this.settingsEl);
    this.renderSettings();
  }

  renderSettings() {
    const s = this.settings;
    const seg = (key: string, opts: [any, string][]) =>
      `<div class="seg" data-key="${key}">${opts.map(([v, n]) => `<button data-v='${JSON.stringify(v)}' class="${s[key] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    this.settingsEl.innerHTML = `
      <h3>Ayarlar</h3>
      <div class="opt">Kamera sarsıntısı${seg('shake', [[1, 'Tam'], [0.35, 'Az'], [0, 'Kapalı']])}</div>
      <div class="opt">Ses${seg('muted', [[false, 'Açık'], [true, 'Kapalı']])}</div>
      <div class="opt">Dalgalar${seg('sameWaves', [[true, 'Hep aynı'], [false, 'Karışık']])}<div class="small">Aynı dalgalar, farklı dizilimleri karşılaştırmayı kolaylaştırır.</div></div>
      <span class="link" data-act="intro">Açılışı izle</span>
      <span class="link" data-act="tutorial">Eğitimi yeniden oyna (1. maçtan başla)</span>
      <span class="link" data-act="showlog">Oturum kaydını göster (test için)</span>
      ${EMBEDDED ? '' : '<span class="link" data-act="log">Oturum kaydını indir</span><span class="link" data-act="coop">Co-op denemesi: ikinci pencereyi aç</span>'}
      <textarea id="logbox" readonly style="display:none;width:100%;height:120px;margin-top:6px;font-size:11px;background:#15121f;color:#ddd;border:1px solid #444;border-radius:6px"></textarea>`;
    this.settingsEl.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
      const key = (b.parentElement as HTMLElement).dataset.key!;
      const v = JSON.parse((b as HTMLElement).dataset.v!);
      this.settings[key] = v;
      this.cb.onSettings(key, v);
      this.renderSettings();
    }));
    this.settingsEl.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => this.cb.onSettings((b as HTMLElement).dataset.act!, true)));
  }

  hint(text: string, key = text, dur = 6) {
    if (this.hintKey === key && !this.hintEl.classList.contains('hidden')) { this.hintTimer = dur; return; }
    this.hintKey = key;
    this.hintEl.innerHTML = text;
    this.hintEl.classList.remove('hidden');
    this.hintTimer = dur;
  }
  clearHint(key?: string) { if (!key || key === this.hintKey) { this.hintEl.classList.add('hidden'); this.hintTimer = 0; } }

  showResult(html: string) { this.resultEl.innerHTML = html; this.resultEl.style.display = 'grid'; }
  hideResult() { this.resultEl.style.display = 'none'; this.resultEl.innerHTML = ''; }

  update(g: Game, dt: number, ctx: { selected: Slot | null; slotScreen: (s: Slot) => { x: number; y: number }; dragHot: Slot | null; selectedCard: Kind | null; match: number; partnerSlot: Slot | null; coopRole: string | null }) {
    const ph = g.phase;
    if (this.hintTimer > 0) { this.hintTimer -= dt; if (this.hintTimer <= 0) this.hintEl.classList.add('hidden'); }

    // kapı canı
    let pips = '';
    for (let i = 0; i < C.gateHp; i++) pips += `<div class="pip ${i < g.gateHp ? '' : 'off'}"></div>`;
    this.gate.innerHTML = `Kapı <div class="pips">${pips}</div>`;

    // başlık ve yaklaşanlar
    const titles: Record<string, string> = {
      setup: `Maç ${ctx.match} · Kurulum`, wave: `${g.waveIdx + 1}. Dalga`, intermission: '2. dalga yaklaşıyor', approach: 'Bir şövalye geliyor…',
      knock: 'Kapıya vuruyor!', rise: 'İçeriden bir çan sesi…', transform: 'Manastır doğruluyor', final: 'Final: Şövalye', won: 'Zafer', lost: 'Yenilgi',
    };
    this.waveTitle.textContent = g.training ? 'Eğitim' : titles[ph] ?? '';
    let up = '';
    if (g.training) { /* eğitimde dalga şeridi yok */ }
    else if (ph === 'setup' || ph === 'intermission' || ph === 'wave') {
      const idx = ph === 'intermission' ? 1 : g.waveIdx;
      const t = ph === 'wave' ? g.waveT : 0;
      const groups = WAVES[idx].filter(gr => gr.t >= t - 0.01).slice(0, ph === 'setup' ? 3 : 2);
      up = groups.map(gr => `<div class="u ${gr.kind}"><span class="icon-${gr.kind}"></span><b>${gr.count}× ${gr.kind === 'guard' ? 'Muhafız' : 'Koşucu'}</b>${ph === 'wave' ? ` ${Math.max(0, Math.ceil(gr.t - t))} sn` : ''}</div>`).join('');
      if (ph === 'setup') up = `<div class="u">1. dalga:</div>` + up;
    }
    if (ph === 'final') {
      const groups = FINAL_GROUPS.filter(gr => gr.t >= g.phaseT);
      up = groups.slice(0, 2).map(gr => `<div class="u"><span class="icon-runner"></span><b>${gr.count}× Koşucu</b> ${Math.ceil(gr.t - g.phaseT)} sn</div>`).join('');
    }
    if (this.upcoming.innerHTML !== up) this.upcoming.innerHTML = up;

    // final çubukları
    const k = knight(g);
    if (ph === 'final' || ph === 'won' || (ph === 'lost' && g.riseProgress >= 1)) {
      const kh = k ? Math.max(0, k.hp / k.maxHp) : 0;
      const ks = k?.ks ?? 'idle';
      this.bars.innerHTML = `<div class="bar"><i style="transform:scaleX(${kh})"></i><span>Şövalye${k && !k.shield ? ' · kalkansız' : ''}</span></div>
        <div class="bar giant"><i style="transform:scaleX(${Math.max(0, g.giantHp / C.giantHp)})"></i><span>Dev ${Math.max(0, g.giantHp)}/${C.giantHp}</span></div>
        ${k ? `<div class="kstate ${ks}">${KNIGHT_STATE[ks] ?? ''}</div>` : ''}`;
    } else this.bars.innerHTML = '';

    // kol düğmeleri
    const showArms = ph === 'wave' || ph === 'intermission' || ph === 'approach' || ph === 'final';
    for (const s of [0, 1] as Slot[]) {
      const b = this.armBtns[s];
      const arm = g.arms[s];
      const kind = g.layout[s];
      b.style.display = showArms && kind ? 'grid' : 'none';
      if (!kind) continue;
      const ic = b.querySelector('.ic') as HTMLElement;
      if (ic.dataset.k !== kind) { ic.innerHTML = ICON[kind]; ic.dataset.k = kind; }
      b.classList.toggle('winch', kind === 'winch');
      b.classList.toggle('awake', arm.state !== 'sleep');
      b.classList.toggle('selected', ctx.selected === s);
      b.classList.toggle('tired', arm.state === 'sleep' && arm.energy < C.arm.energyMax && ph !== 'final');
      b.classList.toggle('partner', ctx.partnerSlot === s);
      const e = ph === 'final' ? 1 : arm.energy / C.arm.energyMax;
      b.style.setProperty('--e', String(e));
      b.style.setProperty('--c', kind === 'bell' ? 'var(--gold)' : 'var(--copper)');
      let st = '';
      if (ph === 'final') st = arm.cd > 0 ? 'Hazırlanıyor' : ctx.selected === s ? 'Seçili' : 'Hazır';
      else if (arm.state === 'sleep') st = arm.energy < C.arm.energyMax ? 'Dinleniyor' : 'Hazır';
      else st = kind === 'bell' ? 'Nişan al' : 'Düşman seç';
      const stEl = b.querySelector('.st') as HTMLElement;
      if (stEl.textContent !== st) stEl.textContent = st;
    }

    // kurulum
    const setup = ph === 'setup';
    this.setupEl.style.display = setup ? 'flex' : 'none';
    this.previewEl.style.display = setup ? 'block' : 'none';
    for (const s of [0, 1] as Slot[]) {
      const d = this.slotDrops[s];
      d.style.display = setup && !g.requireMixed ? 'grid' : 'none'; // 1. maçta dizilim hazır gelir
      if (!setup) continue;
      const p = ctx.slotScreen(s);
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.classList.toggle('filled', !!g.layout[s]);
      d.classList.toggle('hot', ctx.dragHot === s);
      const lab = `${SLOT_NAME[s]}${g.layout[s] ? ' · ' + KIND_NAME[g.layout[s]!] : ''}`;
      const sp = d.querySelector('span')!;
      if (sp.textContent !== lab) sp.textContent = lab;
    }
    if (setup) {
      for (const c of this.cards) { c.classList.toggle('sel', ctx.selectedCard === c.dataset.kind); c.style.display = g.requireMixed ? 'none' : ''; }
      const label = g.requireMixed ? 'Başla' : 'Dalgayı Başlat';
      if (this.startBtn.textContent !== label) this.startBtn.textContent = label;
      const ready = !!g.layout[0] && !!g.layout[1] && !(g.requireMixed && g.layout[0] === g.layout[1]);
      this.startBtn.disabled = !ready;
      let pv = '';
      if (ctx.dragHot !== null && ctx.selectedCard) {
        pv = ctx.selectedCard === 'bell'
          ? `<b>Çan · ${SLOT_NAME[ctx.dragHot]}</b>: sarı daire kulenin savunduğu alan. <span class="o">Kolu uyandırınca bu alan <b>AÇIK</b> kalır.</span>`
          : `<b>Zincir Vinci · ${SLOT_NAME[ctx.dragHot]}</b>: yeşil şerit kulenin erişimi; öndeki düşmanı geri çeker. <span class="o">Kolu uyandırınca bu şerit <b>AÇIK</b> kalır.</span>`;
      } else if (g.requireMixed) pv = '<b>Çan</b> solda, <b>Zincir</b> sağda hazır. Başlamak için dokun.';
      else pv = 'Dizilimi değiştirebilirsin: aynı yapıdan iki tane de olur. Bir yuvaya dokunarak yapıyı değiştir.';
      if (this.previewEl.innerHTML !== pv) this.previewEl.innerHTML = pv;
    }

    // doğrul
    this.riseEl.style.display = ph === 'rise' ? 'grid' : 'none';
    this.riseEl.style.setProperty('--p', String(g.riseProgress));

    // co-op: zincir hazır
    const chainUp = g.chains.length > 0 && (ph === 'wave' || ph === 'final' || ph === 'intermission');
    this.chainReadyEl.classList.toggle('show', chainUp && !!ctx.coopRole);
    this.coopEl.style.display = ctx.coopRole ? 'block' : 'none';
    if (ctx.coopRole) this.coopEl.textContent = ctx.coopRole;
  }
}

export function resultHtml(g: Game, match: number, sameWaves: boolean): string {
  const st = g.stats;
  const win = g.result?.win;
  const lay = `${KIND_NAME[g.layout[0]!]} · ${KIND_NAME[g.layout[1]!]}`;
  const why = win ? 'Şövalye köprüden düştü.' : g.result?.reason === 'gate' ? 'Kapı yıkıldı: çok fazla düşman kapıya ulaştı.' : 'Dev yere yığıldı: şövalyenin ağır vuruşları ulaştı.';
  const tip = decisionTip(g);
  const row = (a: string, b: string | number) => `<div>${a}</div><div>${b}</div>`;
  return `<div class="box">
    <h1 class="${win ? 'win' : 'lose'}">${win ? 'Zafer!' : 'Yenilgi'}</h1>
    <div class="why">${why}</div>
    <div class="stats">
      ${row('Dizilim (sol · sağ)', lay)}
      ${row('İlk kol kullanımı', st.firstArmUseT === null ? '—' : `${Math.round(st.firstArmUseT)}. saniye`)}
      ${row('Rezonans', st.resonances ? `${st.resonances} kez · ${st.resonanceHits} düşman` : '—')}
      ${row('Sökülen kalkan', st.shieldRips)}
      ${row('Kalkana çarpan zincir', st.chainBlocked)}
      ${row('Tek vuruşta 3+ düşman', st.bellMultiHits)}
      ${row('Kapıya ulaşan', st.leaks)}
    </div>
    <div class="tip">${tip}</div>
    <div class="row">
      <label class="chk"><input type="checkbox" id="sameWaves" ${sameWaves ? 'checked' : ''}/> Aynı dalgaları tekrar et</label>
      <button class="btn" id="restart">Kuruluma Dön (R)</button>
    </div>
    <div class="small" style="margin-top:8px;opacity:.7;font-size:12px">Maç ${match} bitti · dizilimin yuvalarda seni bekliyor</div>
  </div>`;
}

function decisionTip(g: Game): string {
  const st = g.stats;
  const mixed = g.layout[0] !== g.layout[1];
  const bells = g.layout.filter(k => k === 'bell').length;
  if (g.result?.win) {
    if (mixed && st.resonances === 0) return 'Henüz denemediğin bir şey var: <b>zinciri bir altın taşa ger</b>, sonra gerili zincire çanla vur. Ya da <b>çift çan</b> dizilimini dene — kalabalığa karşı daha güçlü.';
    if (mixed) return 'Bir sonraki maçta <b>çift çan</b> dene: kalabalığı daha iyi durdurur ve şövalyenin kalkan dayamasını üç vuruşta kırar.';
    return '<b>Çan + vinç</b> ile dene: zincirle kalkan sökebilir, gerili zincire vurup titreşimi köprü boyunca yollayabilirsin.';
  }
  if (g.result?.reason === 'gate') {
    if (st.firstArmUseT === null || st.armUses < 3) return 'Kolları neredeyse hiç kullanmadın. Kule ateşi kesilse de <b>uyanık bir kol kalabalığı tek vuruşta durdurur</b>. Alt köşedeki düğmeye dokun.';
    if (g.layout.includes('winch') && st.shieldRips === 0) return 'Kalkanlı muhafızlar kapıya ulaştı. <b>Önce çanla sendelet</b> (sarı yıldızlar), <b>sonra zincirle sürükle</b>: kalkanı sökülür.';
    if (bells === 2) return 'İki çan da aynı anda uyuyorsa kapı açık kalır. <b>Birini kule olarak bırak</b>, diğeriyle kalabalığa vur.';
    return 'Kol tek hamle yapıp kuleye döner. <b>Kalabalık bir araya gelince vur</b>: tek vuruşta hepsi durur.';
  }
  if (st.plantBlocks >= 2) return `Şövalye kalkanını dayadığında zincir ${st.plantBlocks} kez sekti. <b>Ağır vuruştan sonraki AÇIK anı bekle</b> ya da <b>çift çan</b> ile dayamayı üç vuruşta kır.`;
  if (bells === 2) return 'Kalkan dayaması parlarken <b>iki çanı sırayla vur</b>: üç vuruşta kırılır ve şövalye sendeler.';
  return 'Kırmızı halka ağır vuruşun geldiğini gösterir. <b>Zincirle geri çek</b>: menzil dışına düşerse vuruş deve ulaşmaz. Ardından AÇIK anda vur.';
}
