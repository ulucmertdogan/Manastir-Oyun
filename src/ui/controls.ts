// Fare ve tek parmak girdisi → simülasyon komutları.
// Nişangâh dokunmada parmağın üstünde durur; iptal için kol düğmesine ya da "İptal" alanına geri sürüklenir.
import { ANCHORS, L } from '../sim/config';
import { HALF_WIDTH, pointAt, project, segDistance } from '../sim/path';
import { enemyPos, isPreFinal } from '../sim/sim';
import type { Command, Game, Slot } from '../sim/types';
import type { Aim, GameView } from '../render/view';
import type { Hud } from './hud';

export const TOUCH_OFFSET = 72; // px: nişangâh parmağın bu kadar üstünde
const SNAP_CHAIN = 2.0; // m: çan nişanı gerili zincire yapışır
const PICK_ENEMY = 2.3; // m
const PICK_ANCHOR = 2.4; // m

interface Gesture {
  id: number;
  touch: boolean;
  fromButton: Slot | null;
  leftButton: boolean;
  tapReleases: boolean;
  grabbedEnemy: number | null;
  sx: number; sy: number;
  x: number; y: number;
}

export interface ControlsHost {
  game(): Game;
  push(c: Command): void;
  view: GameView;
  hud: Hud;
  canControl(slot: Slot): boolean;
  onFeedback(kind: string): void;
}

export class Controls {
  selected: Slot | null = null;
  gesture: Gesture | null = null;
  hook: { slot: Slot; enemyId: number; t: number } | null = null;
  hover: { x: number; y: number } | null = null;
  aim: { x: number; z: number; snapped: boolean } | null = null;
  lastAim: Aim | null = null;
  pendingWake = 0; // uyandırma komutu işlenene kadar seçim korunur

  constructor(private h: ControlsHost, private canvas: HTMLCanvasElement) {
    canvas.addEventListener('pointerdown', e => this.onCanvasDown(e));
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancel());
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); this.cancel(); });
  }

  reset() { this.selected = null; this.gesture = null; this.hook = null; this.aim = null; }

  private size() { return { w: this.canvas.clientWidth, h: this.canvas.clientHeight }; }

  /** Ekran noktasını köprü üzerinde bir dünya noktasına çevirir (köprü dışına taşmaz). */
  worldAt(px: number, py: number): { x: number; z: number } | null {
    const { w, h } = this.size();
    const p = this.h.view.screenToWorld(px, py, w, h);
    if (!p) return null;
    const pr = project({ x: p.x, z: p.z });
    const s = Math.max(0, Math.min(L - 0.5, pr.s));
    const lat = Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, pr.lat));
    if (pr.dist > 14) return null;
    return pointAt(s, lat);
  }

  armUsable(slot: Slot): boolean {
    const g = this.h.game();
    const a = g.arms[slot];
    if (!this.h.canControl(slot)) return false;
    return g.phase === 'final' || (isPreFinal(g.phase) && a.state !== 'sleep');
  }

  // ---------------------------------------------------------------------------
  onArmDown(slot: Slot, e: PointerEvent) {
    const g = this.h.game();
    if (!this.h.canControl(slot)) return;
    const arm = g.arms[slot];
    let tapReleases = false;
    if (g.phase === 'final') this.selected = slot;
    else if (isPreFinal(g.phase)) {
      if (arm.state === 'sleep') {
        if (arm.energy < 1) { this.h.onFeedback('tired'); return; }
        this.h.push({ t: 'wake', slot });
        this.pendingWake = 0.5;
        this.hook = null;
      } else if (this.selected === slot) tapReleases = true;
      this.selected = slot;
    } else return;
    this.gesture = { id: e.pointerId, touch: e.pointerType !== 'mouse', fromButton: slot, leftButton: false, tapReleases, grabbedEnemy: null, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
  }

  private onCanvasDown(e: PointerEvent) {
    const g = this.h.game();
    if (e.button === 2) { this.cancel(); return; }
    if (g.phase === 'setup' || g.phase === 'won' || g.phase === 'lost') return;
    const touch = e.pointerType !== 'mouse';
    // kol seçili değilse kuleye dokunmak o kolu uyandırır
    if (this.selected === null || !this.armUsable(this.selected)) {
      const { w, h } = this.size();
      for (const s of [0, 1] as Slot[]) {
        if (!g.layout[s]) continue;
        const sp = this.h.view.slotScreen(s, w, h);
        if (Math.hypot(sp.x - e.clientX, sp.y - e.clientY) < 80) { this.onArmDown(s, e); this.gesture = null; return; }
      }
      if (this.selected === null) { this.h.onFeedback('noArm'); return; }
    }
    if (this.selected === null) return;
    const kind = g.arms[this.selected].kind;
    let grabbed: number | null = null;
    if (kind === 'winch') {
      // önce parmağın tam altına, sonra nişangâha bak
      const raw = this.worldAt(e.clientX, e.clientY);
      const off = touch ? this.worldAt(e.clientX, e.clientY - TOUCH_OFFSET) : raw;
      grabbed = (raw && this.pickEnemy(raw)) ?? (off && this.pickEnemy(off)) ?? null;
      if (this.hook) grabbed = null; // ikinci dokunuş: varış noktası
    }
    this.gesture = { id: e.pointerId, touch, fromButton: null, leftButton: true, tapReleases: false, grabbedEnemy: grabbed, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
    this.updateAim();
  }

  private onMove(e: PointerEvent) {
    if (e.pointerType === 'mouse') this.hover = { x: e.clientX, y: e.clientY };
    const gs = this.gesture;
    if (!gs || gs.id !== e.pointerId) return;
    gs.x = e.clientX; gs.y = e.clientY;
    if (gs.fromButton !== null && !gs.leftButton) {
      const b = this.h.hud.armBtns[gs.fromButton].getBoundingClientRect();
      const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      if (Math.hypot(e.clientX - cx, e.clientY - cy) > b.width * 0.75) gs.leftButton = true;
    }
    this.updateCancelZone();
  }

  // İptal: parmağı kol düğmesine geri sürükle. (Köprünün üstünde ayrı bir iptal alanı yok:
  // telefonda köprüye denk gelip hamleleri yanlışlıkla iptal ediyordu.)
  private overCancel(gs: Gesture): boolean {
    if (!gs.touch && gs.fromButton === null) return false;
    if (this.selected !== null && gs.leftButton) {
      const b = this.h.hud.armBtns[this.selected].getBoundingClientRect();
      const m = 10;
      if (gs.x >= b.left - m && gs.x <= b.right + m && gs.y >= b.top - m && gs.y <= b.bottom + m) return true;
    }
    return false;
  }

  private updateCancelZone() {
    const gs = this.gesture;
    const show = !!gs && gs.leftButton && (gs.touch || gs.fromButton !== null);
    this.h.hud.armBtns.forEach((btn, i) => {
      const mine = show && this.selected === i;
      btn.classList.toggle('canceling', mine);
      btn.classList.toggle('cancel-hot', mine && this.overCancel(gs!));
    });
  }

  private onUp(e: PointerEvent) {
    const gs = this.gesture;
    if (!gs || gs.id !== e.pointerId) return;
    gs.x = e.clientX; gs.y = e.clientY;
    const cancelled = this.overCancel(gs); // iptal alanı gizlenmeden önce bak
    this.gesture = null;
    this.h.hud.armBtns.forEach(btn => btn.classList.remove('canceling', 'cancel-hot'));
    const g = this.h.game();
    if (gs.fromButton !== null && !gs.leftButton) {
      // düğmeye dokunup bırakmak: uyanık seçili kolu kuleye geri gönderir
      if (gs.tapReleases && isPreFinal(g.phase)) { this.h.push({ t: 'release', slot: gs.fromButton }); this.selected = null; this.hook = null; }
      return;
    }
    if (cancelled) { this.hook = null; this.h.onFeedback('cancel'); return; }
    if (this.selected === null || !this.armUsable(this.selected)) return;
    const w = this.aimPoint(gs.x, gs.y, gs.touch);
    if (!w) return;
    this.fire(this.selected, w, gs);
  }

  cancel() {
    this.gesture = null;
    this.hook = null;
    this.h.hud.armBtns.forEach(btn => btn.classList.remove('canceling', 'cancel-hot'));
  }

  /** Esc: önce nişanı, sonra kolu bırakır. */
  escape() {
    if (this.gesture || this.hook) { this.cancel(); return; }
    const g = this.h.game();
    if (this.selected !== null && isPreFinal(g.phase)) { this.h.push({ t: 'release', slot: this.selected }); this.selected = null; }
  }

  selectKey(slot: Slot) {
    const g = this.h.game();
    if (!this.h.canControl(slot)) return;
    if (g.phase === 'final') { this.selected = slot; return; }
    if (!isPreFinal(g.phase)) return;
    const a = g.arms[slot];
    if (a.state === 'sleep') { if (a.energy < 1) { this.h.onFeedback('tired'); return; } this.h.push({ t: 'wake', slot }); this.pendingWake = 0.5; }
    else if (this.selected === slot) { this.h.push({ t: 'release', slot }); this.selected = null; return; }
    this.selected = slot;
    this.hook = null;
  }

  // ---------------------------------------------------------------------------
  pickEnemy(p: { x: number; z: number }): number | null {
    const g = this.h.game();
    let best: number | null = null, bd = PICK_ENEMY;
    for (const e of g.enemies) {
      const q = enemyPos(e);
      const d = Math.hypot(q.x - p.x, q.z - p.z) - (e.kind === 'knight' ? 1.2 : 0);
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }

  pickAnchor(p: { x: number; z: number }): number | null {
    if (!this.h.game().anchors) return null;
    let best: number | null = null, bd = PICK_ANCHOR;
    for (const a of ANCHORS) {
      const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
      if (d < bd) { bd = d; best = a.id; }
    }
    return best;
  }

  /** Çan nişanı: gerili zincire yakınsa zincire yapışır. */
  aimPoint(px: number, py: number, touch: boolean): { x: number; z: number; snapped: boolean } | null {
    const w = this.worldAt(px, touch ? py - TOUCH_OFFSET : py);
    if (!w) return null;
    const g = this.h.game();
    if (this.selected !== null && g.arms[this.selected].kind === 'bell') {
      let best: { x: number; z: number } | null = null, bd = SNAP_CHAIN;
      for (const ch of g.chains) {
        const sd = segDistance(w, ch.from, ch.to);
        if (sd.dist < bd) {
          bd = sd.dist;
          const f = sd.along / sd.len;
          best = { x: ch.from.x + (ch.to.x - ch.from.x) * f, z: ch.from.z + (ch.to.z - ch.from.z) * f };
        }
      }
      if (best) return { ...best, snapped: true };
    }
    return { ...w, snapped: false };
  }

  private fire(slot: Slot, w: { x: number; z: number; snapped: boolean }, gs: Gesture) {
    const g = this.h.game();
    const kind = g.arms[slot].kind;
    if (kind === 'bell') { this.h.push({ t: 'strike', slot, x: w.x, z: w.z }); return; }
    // zincir
    if (gs.grabbedEnemy !== null) {
      const e = g.enemies.find(x => x.id === gs.grabbedEnemy);
      if (!e) return;
      const p = enemyPos(e);
      if (Math.hypot(p.x - w.x, p.z - w.z) > 1.4) { this.h.push({ t: 'chainPull', slot, enemyId: e.id, x: w.x, z: w.z }); this.hook = null; }
      else { this.hook = { slot, enemyId: e.id, t: 4 }; this.h.onFeedback('hooked'); }
      return;
    }
    if (this.hook) {
      const e = g.enemies.find(x => x.id === this.hook!.enemyId);
      if (e) this.h.push({ t: 'chainPull', slot, enemyId: e.id, x: w.x, z: w.z });
      this.hook = null;
      return;
    }
    const raw = this.worldAt(gs.x, gs.y);
    const an = this.pickAnchor(w) ?? (raw ? this.pickAnchor(raw) : null);
    const en = this.pickEnemy(w);
    if (en !== null && (an === null || this.distTo(en, w) < this.distToAnchor(an, w))) { this.hook = { slot, enemyId: en, t: 4 }; this.h.onFeedback('hooked'); return; }
    if (an !== null) { this.h.push({ t: 'chainAnchor', slot, anchorId: an }); return; }
    this.h.onFeedback('miss');
  }

  private distTo(id: number, w: { x: number; z: number }) { const e = this.h.game().enemies.find(x => x.id === id)!; const p = enemyPos(e); return Math.hypot(p.x - w.x, p.z - w.z); }
  private distToAnchor(id: number, w: { x: number; z: number }) { const a = ANCHORS[id]; return Math.hypot(a.pos.x - w.x, a.pos.z - w.z); }

  // ---------------------------------------------------------------------------
  /** Her karede görsel nişan durumunu günceller. */
  update(dt: number): Aim | null {
    const g = this.h.game();
    if (this.hook) { this.hook.t -= dt; if (this.hook.t <= 0 || !g.enemies.some(e => e.id === this.hook!.enemyId)) this.hook = null; }
    if (g.phase === 'final' && this.selected === null) {
      const mine = ([0, 1] as Slot[]).filter(s => this.h.canControl(s));
      this.selected = mine.find(s => g.arms[s].kind === 'bell') ?? mine[0] ?? null;
    }
    if (this.pendingWake > 0) this.pendingWake -= dt;
    if (this.selected !== null && isPreFinal(g.phase) && g.arms[this.selected].state === 'sleep' && !this.gesture && this.pendingWake <= 0) { this.selected = null; this.hook = null; }
    if (!isPreFinal(g.phase) && g.phase !== 'final') { this.selected = null; this.hook = null; }
    this.updateAim();
    return this.lastAim;
  }

  private updateAim() {
    this.lastAim = null;
    this.h.view.hoverEnemy = null;
    const g = this.h.game();
    const s = this.selected;
    if (s === null || !this.armUsable(s) && g.arms[s].state !== 'waking') return;
    const gs = this.gesture;
    let px: number, py: number, touch: boolean;
    if (gs && (gs.leftButton || gs.fromButton === null)) { px = gs.x; py = gs.y; touch = gs.touch; }
    else if (this.hover && !gs) { px = this.hover.x; py = this.hover.y; touch = false; }
    else return;
    const w = this.aimPoint(px, py, touch);
    if (!w) return;
    const kind = g.arms[s].kind;
    const aim: Aim = { slot: s, mode: kind, x: w.x, z: w.z, snapped: w.snapped };
    if (kind === 'winch') {
      const grabbed = gs?.grabbedEnemy ?? this.hook?.enemyId ?? null;
      if (grabbed !== null) {
        const e = g.enemies.find(x => x.id === grabbed);
        if (e) {
          const p = enemyPos(e);
          // en fazla 7 m çekilebilir: önizleme de kısıtlı
          let dx = w.x - p.x, dz = w.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 7) { dx *= 7 / d; dz *= 7 / d; }
          aim.x = p.x + dx; aim.z = p.z + dz;
          aim.targetId = grabbed;
          aim.dragFrom = { x: p.x, z: p.z };
        }
      } else {
        aim.anchorId = this.pickAnchor(w);
        const en = this.pickEnemy(w);
        if (en !== null) this.h.view.hoverEnemy = en;
      }
    }
    this.lastAim = aim;
  }
}
