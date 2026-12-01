// Rehberli eğitim: kısa dersler. Her adımda dünya donar, el işareti hareketi gösterir,
// oyuncu hamleyi yapınca kısa bir övgü ve sonraki ders gelir.
import * as THREE from 'three';
import { L } from '../sim/config';
import { createGame, enemyPos, spawnEnemy, step } from '../sim/sim';
import { pointAt } from '../sim/path';
import type { Enemy, Game, GameEvent, Slot, Vec2 } from '../sim/types';
import type { GameView } from '../render/view';
import type { Hud } from './hud';
import { TOUCH_OFFSET } from './controls';

const BELL: Slot = 0;
const WINCH: Slot = 1;

interface Guide { slot: Slot; to: Vec2[] }
type Check = { done: true; praise?: string } | { retry: string } | null;

interface LessonStep {
  text: string;
  freeze: boolean;
  enter?(g: Game): void;
  guide?(g: Game): Guide | null;
  check(g: Game, ev: GameEvent[], t: number): Check;
  praise?: string;
  watch?: number; // övgüden sonra dünyanın akacağı süre (sn)
  final?: boolean;
}

const alive = (g: Game) => g.enemies.filter(e => e.alive);
const byId = (g: Game, id: number | undefined) => g.enemies.find(e => e.id === id && e.alive);
const center = (list: Enemy[]): Vec2 | null => {
  if (!list.length) return null;
  let x = 0, z = 0;
  for (const e of list) { const p = enemyPos(e); x += p.x; z += p.z; }
  return { x: x / list.length, z: z / list.length };
};
const behind = (e: Enemy, m: number) => pointAt(Math.max(0, e.s - m), e.lat);

function clear(g: Game) { g.enemies = []; g.chains = []; g.resonances = []; }

/** Ders içi kayıtlar (hedef düşman kimlikleri). */
const mem: { lead?: number; guard?: number } = {};

const STEPS: LessonStep[] = [
  {
    text: 'Kuleler <b>kendiliğinden</b> savunur. Sadece izle.',
    freeze: false,
    enter(g) {
      clear(g);
      for (const lat of [-0.6, 0.6]) { const e = spawnEnemy(g, 'runner', L - 34, lat); e.speed = 2; }
    },
    check: g => (alive(g).length === 0 ? { done: true } : null),
    praise: 'Kuleler yavaş ama durmadan savunur. Kalabalık gelince <b>sen</b> devreye girersin.',
    watch: 2.6,
  },
  {
    text: 'Kalabalık geliyor! <b>Çan düğmesine</b> dokun, parmağını kalabalığın üstüne sürükle ve bırak.',
    freeze: true,
    enter(g) {
      clear(g);
      const pts: [number, number][] = [[0, 0], [-0.7, -0.8], [0.7, -0.8], [-0.5, 0.8], [0.5, 0.8]];
      for (const [ds, lat] of pts) spawnEnemy(g, 'runner', L - 22 + ds, lat);
    },
    guide: g => { const c = center(alive(g)); return c ? { slot: BELL, to: [c] } : null; },
    check(_g, ev) {
      for (const e of ev) if (e.type === 'bellImpact') {
        if (e.hits.length >= 2) return { done: true, praise: `Bam! Tek vuruşta <b>×${e.hits.length}</b>.` };
        return { retry: 'Az kaldı! Kalabalığın <b>tam ortasına</b> bırak. Çan birazdan yeniden hazır.' };
      }
      return null;
    },
    watch: 2.2,
  },
  {
    text: 'Biri kapıya çok yaklaştı! <b>Zincir düğmesine</b> dokun, düşmanı tut ve <b>geriye</b> sürükle.',
    freeze: true,
    enter(g) { clear(g); mem.lead = spawnEnemy(g, 'runner', L - 12, 0).id; },
    guide(g) { const e = byId(g, mem.lead); return e ? { slot: WINCH, to: [enemyPos(e), behind(e, 7)] } : null; },
    check(_g, ev) { return ev.some(e => e.type === 'chainPulled') ? { done: true } : null; },
    praise: 'Geri çekildi! Kuleler gerisini halleder.',
    watch: 2.4,
  },
  {
    text: 'Şimdi bir <b>kombinasyon</b>: öndekini zincirle <b>grubun içine</b> sürükle.',
    freeze: true,
    enter(g) {
      clear(g);
      mem.lead = spawnEnemy(g, 'runner', L - 15, 0).id;
      for (const [ds, lat] of [[0, -0.9], [0, 0.9], [-0.6, -0.3], [-0.6, 0.3]] as [number, number][]) spawnEnemy(g, 'runner', L - 21.5 + ds, lat);
    },
    guide(g) {
      const e = byId(g, mem.lead);
      const rest = alive(g).filter(x => x.id !== mem.lead);
      const c = center(rest);
      return e && c ? { slot: WINCH, to: [enemyPos(e), c] } : null;
    },
    check(_g, ev) {
      for (const e of ev) if (e.type === 'chainPulled') return { done: true, praise: e.gathered.length >= 2 ? 'Yığıldılar!' : 'Güzel. Şimdi hepsine birden vur.' };
      return null;
    },
    watch: 0,
  },
  {
    text: 'Hepsi bir arada: <b>çanla yığına vur!</b>',
    freeze: true,
    guide: g => { const c = center(alive(g)); return c ? { slot: BELL, to: [c] } : null; },
    check(_g, ev) {
      for (const e of ev) if (e.type === 'bellImpact') {
        if (e.hits.length >= 1) return { done: true, praise: `Kombinasyon! <b>×${e.hits.length}</b> düşman tek vuruşta.` };
        return { retry: 'Iska! Yığının <b>üstüne</b> bırak.' };
      }
      return null;
    },
    watch: 2.2,
  },
  {
    text: 'Kalkanlı muhafız! Kalkanı zinciri sektirir. Önce <b>çanla vur</b>.',
    freeze: true,
    enter(g) { clear(g); mem.guard = spawnEnemy(g, 'guard', L - 18, 0).id; },
    guide(g) { const e = byId(g, mem.guard); return e ? { slot: BELL, to: [enemyPos(e)] } : null; },
    check(g, ev) {
      for (const e of ev) {
        if (e.type === 'chainBlocked') return { retry: 'Kalkan zinciri sektirdi. <b>Önce çan!</b>' };
        if (e.type === 'bellImpact') {
          if (e.hits.includes(mem.guard!)) return { done: true };
          return { retry: 'Iska! Muhafızın <b>üstüne</b> bırak.' };
        }
      }
      if (!byId(g, mem.guard)) return { done: true };
      return null;
    },
    praise: 'Sendeledi! (sarı yıldızlar)',
    watch: 0,
  },
  {
    text: 'Dengesizken <b>zincirle sürükle</b>: kalkanı sökülür.',
    freeze: true,
    guide(g) { const e = byId(g, mem.guard); return e ? { slot: WINCH, to: [enemyPos(e), behind(e, 6)] } : null; },
    check(g, ev) {
      if (ev.some(e => e.type === 'shieldRipped') || !byId(g, mem.guard)) return { done: true };
      return null;
    },
    praise: 'Kalkan söküldü! Artık tam hasar alır.',
    watch: 2.6,
  },
  {
    text: 'Hazırsın! <b>Kalabalığa çan</b>, <b>kapıya yaklaşana zincir</b>. Manastırı koru.',
    freeze: false,
    enter(g) { clear(g); },
    check: () => null,
    final: true,
  },
];

export interface LessonHost {
  view: GameView;
  hud: Hud;
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  onFinish(skipped: boolean): void;
}

export class Lessons {
  active = false;
  game: Game | null = null;
  private idx = 0;
  private t = 0;
  private stage: 'go' | 'praise' = 'go';
  private praiseT = 0;
  private guideT = 0;
  private panel: HTMLDivElement;
  private textEl: HTMLDivElement;
  private countEl: HTMLSpanElement;
  private nextBtn: HTMLButtonElement;
  private svg: SVGSVGElement;
  private path: SVGPathElement;
  private ring: SVGCircleElement;
  private dot: HTMLDivElement;

  constructor(private h: LessonHost) {
    this.panel = document.createElement('div');
    this.panel.className = 'lesson';
    this.panel.innerHTML = `<div class="lhead"><span class="lcount"></span><button class="lskip">Geç ›</button></div><div class="ltext"></div><button class="btn lnext">Savaşa başla</button>`;
    this.textEl = this.panel.querySelector('.ltext')!;
    this.countEl = this.panel.querySelector('.lcount')!;
    this.nextBtn = this.panel.querySelector('.lnext')!;
    this.panel.querySelector('.lskip')!.addEventListener('click', () => this.finish(true));
    this.nextBtn.addEventListener('click', () => this.finish(false));
    this.panel.style.display = 'none';
    h.root.append(this.panel);

    const NS = 'http://www.w3.org/2000/svg';
    this.svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
    this.svg.setAttribute('class', 'lguide');
    this.path = document.createElementNS(NS, 'path') as SVGPathElement;
    this.ring = document.createElementNS(NS, 'circle') as SVGCircleElement;
    this.ring.setAttribute('r', '26');
    this.svg.append(this.path, this.ring);
    this.dot = document.createElement('div');
    this.dot.className = 'lhand';
    this.dot.innerHTML = '<i></i>';
    h.root.append(this.svg, this.dot);
    this.hideGuide();
  }

  /** Eğitim oyununu kurar ve döndürür. */
  start(): Game {
    const g = createGame({ seed: 7, layout: ['bell', 'winch'], anchors: false, training: true, requireMixed: true });
    step(g, [{ t: 'start' }], 0);
    g.spawnCursor = 99;
    this.game = g;
    this.active = true;
    this.idx = -1;
    this.panel.style.display = 'block';
    this.next();
    return g;
  }

  private get cur(): LessonStep { return STEPS[this.idx]; }

  private next() {
    this.idx++;
    const s = this.cur;
    const g = this.game!;
    s.enter?.(g);
    g.freeze = s.freeze;
    this.stage = 'go';
    this.t = 0;
    this.guideT = 0;
    this.countEl.textContent = s.final ? 'Eğitim bitti' : `Eğitim · ${this.idx + 1}/${STEPS.length - 1}`;
    this.setText(s.text);
    this.nextBtn.style.display = s.final ? 'inline-block' : 'none';
    (this.panel.querySelector('.lskip') as HTMLElement).style.display = s.final ? 'none' : '';
    this.panel.classList.remove('ok', 'retry');
  }

  private setText(html: string) { if (this.textEl.innerHTML !== html) this.textEl.innerHTML = html; }

  finish(skipped: boolean) {
    if (!this.active) return;
    this.active = false;
    this.game = null;
    this.panel.style.display = 'none';
    this.hideGuide();
    this.h.onFinish(skipped);
  }

  /** Simülasyon adımından sonra her karede çağrılır. */
  update(dt: number, events: GameEvent[]) {
    if (!this.active || !this.game) return;
    const g = this.game;
    const s = this.cur;
    this.t += dt;
    if (this.stage === 'go') {
      const r = s.check(g, events, this.t);
      if (r && 'retry' in r) {
        this.setText(`${r.retry}`);
        this.panel.classList.add('retry');
        this.guideT = 0;
      } else if (r && r.done) {
        this.stage = 'praise';
        this.praiseT = 0;
        this.panel.classList.remove('retry');
        this.panel.classList.add('ok');
        this.setText(r.praise ?? s.praise ?? 'Harika!');
        g.freeze = (s.watch ?? 0) > 0 ? false : s.freeze;
        this.hideGuide();
      }
    } else {
      this.praiseT += dt;
      if (this.praiseT >= Math.max(1.3, s.watch ?? 0)) this.next();
    }
    if (this.stage === 'go') this.drawGuide(dt); else this.hideGuide();
  }

  private hideGuide() { this.svg.style.display = 'none'; this.dot.style.display = 'none'; }

  /** El işareti: kol düğmesinden başlar, hedef noktalara sürüklenir, bırakır; döngü. */
  private drawGuide(dt: number) {
    const g = this.game!;
    const s = this.cur;
    const guide = s.guide?.(g);
    const arm = guide ? g.arms[guide.slot] : null;
    // kol uyanıkken ya da dinlenirken el gösterilmez; çan/zincir düğmesi nabız atar
    this.h.hud.armBtns.forEach((b, i) => b.classList.toggle('pulse', !!guide && guide.slot === i && arm!.state === 'sleep'));
    if (!guide || !arm || arm.state !== 'sleep' || arm.energy < 1) { this.hideGuide(); return; }
    const W = this.h.canvas.clientWidth, H = this.h.canvas.clientHeight;
    const touch = matchMedia('(pointer: coarse)').matches;
    const off = touch ? TOUCH_OFFSET : 0;
    const b = this.h.hud.armBtns[guide.slot].getBoundingClientRect();
    const pts = [{ x: b.left + b.width / 2, y: b.top + b.height / 2 }];
    let last = pts[0];
    for (const p of guide.to) {
      const sp = this.h.view.worldToScreen(new THREE.Vector3(p.x, 0.6, p.z), W, H);
      last = sp;
      pts.push({ x: sp.x, y: sp.y + off }); // parmak hedefin altında: nişangâh üstte kalır
    }
    // asıl hedef: halka ile işaretlenir
    this.ring.setAttribute('cx', last.x.toFixed(1));
    this.ring.setAttribute('cy', last.y.toFixed(1));
    this.svg.style.display = 'block';
    this.path.setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    // animasyon: 0–0.3 bas, 0.3–1.5 sürükle, 1.5–1.9 bırak
    this.guideT = (this.guideT + dt) % 2.1;
    const t = this.guideT;
    const segs = pts.length - 1;
    let x = pts[0].x, y = pts[0].y, press = 1;
    if (t < 0.3) press = 1 - t / 0.3 * 0.25;
    else if (t < 1.5) {
      const f = (t - 0.3) / 1.2;
      const k = Math.min(segs - 1e-6, f * segs);
      const i = Math.floor(k), u = k - i;
      const e = u * u * (3 - 2 * u);
      x = pts[i].x + (pts[i + 1].x - pts[i].x) * e;
      y = pts[i].y + (pts[i + 1].y - pts[i].y) * e;
      press = 0.75;
    } else { x = pts[segs].x; y = pts[segs].y; press = 0.75 + Math.min(1, (t - 1.5) / 0.2) * 0.25; }
    this.dot.style.display = 'block';
    this.dot.style.opacity = t > 1.9 ? '0' : '1';
    this.dot.style.transform = `translate(${x}px, ${y}px) scale(${press})`;
  }
}
