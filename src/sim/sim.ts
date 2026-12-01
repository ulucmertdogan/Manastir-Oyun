// Oyun kuralları: deterministik, sabit adımlı simülasyon.
import { ANCHORS, BELL_AURA, C, DT, L, PULLEY } from './config';
import { HALF_WIDTH, pointAt, project, segDistance } from './path';
import { nextRandom } from './rng';
import type { Arm, Command, Enemy, EnemyKind, Game, GameEvent, Kind, KnightState, Phase, Slot, Stats } from './types';
import { FINAL_GROUPS, WAVES } from './waves';

export { DT };

function emptyStats(): Stats {
  return {
    firstArmUseT: null, armUses: 0, resonances: 0, resonanceHits: 0, shieldRips: 0, chainBlocked: 0,
    bellStrikes: 0, bellMultiHits: 0, chainPulls: 0, plantBlocks: 0, plantBreaks: 0, leaks: 0, killed: 0,
  };
}

function makeArm(slot: Slot, kind: Kind): Arm {
  return { slot, kind, state: 'sleep', t: 0, idle: 0, energy: C.arm.energyMax, cd: 0, windup: null, towerTimer: 1.0, swing: 0 };
}

export interface CreateOpts { seed?: number; coop?: boolean; requireMixed?: boolean; anchors?: boolean; training?: boolean; layout?: [Kind | null, Kind | null] }

export function createGame(opts: CreateOpts = {}): Game {
  const seed = opts.seed ?? 1;
  const layout: [Kind | null, Kind | null] = opts.layout ? [...opts.layout] as [Kind | null, Kind | null] : [null, null];
  return {
    seed, rngState: seed, coop: !!opts.coop, requireMixed: !!opts.requireMixed, anchors: opts.anchors ?? true, training: !!opts.training, freeze: false,
    phase: 'setup', phaseT: 0, time: 0, waveIdx: 0, waveT: 0, spawnCursor: 0,
    layout,
    arms: [makeArm(0, layout[0] ?? 'bell'), makeArm(1, layout[1] ?? 'winch')],
    enemies: [], chains: [], resonances: [], nextId: 1,
    gateHp: C.gateHp, giantHp: C.giantHp, riseProgress: 0, riseHolders: 0, transformT: 0, knocks: 0,
    finalSpawnCursor: 0, stats: emptyStats(), result: null,
  };
}

/** Eğitim dersleri için elle düşman çıkarır. */
export function spawnEnemy(g: Game, kind: EnemyKind, s: number, lat: number): Enemy {
  return spawn(g, kind, s, lat, []);
}

export function enemyPos(e: Enemy) { return pointAt(e.s, e.lat); }
export const isPreFinal = (p: Phase) => p === 'wave' || p === 'intermission' || p === 'approach';
const isStunned = (e: Enemy) => e.stagger > 0 || e.stun > 0 || e.ks === 'stagger' || e.ks === 'exposed';

/** Bir yuvadaki kule şu an otomatik savunma yapıyor mu? */
export function towerActive(g: Game, slot: Slot): boolean {
  return isPreFinal(g.phase) && g.layout[slot] !== null && g.arms[slot].state === 'sleep';
}

export function knight(g: Game): Enemy | undefined { return g.enemies.find(e => e.kind === 'knight' && e.alive); }

// ---------------------------------------------------------------------------

function setPhase(g: Game, p: Phase, ev: GameEvent[]) {
  g.phase = p;
  g.phaseT = 0;
  ev.push({ type: 'phase', phase: p });
}

function spawn(g: Game, kind: EnemyKind, s: number, lat: number, ev: GameEvent[]): Enemy {
  const base = kind === 'runner' ? C.runner : kind === 'guard' ? C.guard : C.knight;
  const e: Enemy = {
    id: g.nextId++, kind, s, lat, hp: base.hp, maxHp: base.hp, shield: kind !== 'runner',
    stagger: 0, stun: 0, speed: base.speed, tween: null, alive: true,
  };
  g.enemies.push(e);
  ev.push({ type: 'spawn', id: e.id, kind });
  return e;
}

function spawnGroup(g: Game, kind: EnemyKind, count: number, ev: GameEvent[]) {
  for (let i = 0; i < count; i++) {
    const lat = (nextRandom(g) * 2 - 1) * 1.6;
    spawn(g, kind, -i * 1.1, lat, ev);
  }
}

function damage(g: Game, e: Enemy, d: number, ev: GameEvent[]) {
  if (!e.alive || e.invulnerable) return;
  e.hp -= d;
  if (e.hp <= 0) {
    e.alive = false;
    g.stats.killed++;
    ev.push({ type: 'enemyDied', id: e.id, kind: e.kind });
  }
}

function tweenTo(e: Enemy, s: number, lat: number, dur = C.pullDur) {
  e.tween = { fs: e.s, fl: e.lat, ts: Math.max(-2, Math.min(L - 0.6, s)), tl: Math.max(-HALF_WIDTH + 0.2, Math.min(HALF_WIDTH - 0.2, lat)), t: 0, dur };
}

function setKnight(e: Enemy, st: KnightState, t: number, ev: GameEvent[]) {
  e.ks = st;
  e.kt = t;
  ev.push({ type: 'knightState', state: st });
}

// ---------------------------------------------------------------------------
// Komutlar

function reject(ev: GameEvent[], reason: string) { ev.push({ type: 'rejected', reason }); }

function applyCommand(g: Game, c: Command, ev: GameEvent[]) {
  switch (c.t) {
    case 'place': {
      if (g.phase !== 'setup') return reject(ev, 'Kurulum bitti');
      g.layout[c.slot] = c.kind;
      g.arms[c.slot] = makeArm(c.slot, c.kind);
      return;
    }
    case 'start': {
      if (g.phase !== 'setup') return;
      if (!g.layout[0] || !g.layout[1]) return reject(ev, 'İki yuvaya da bir yapı yerleştir');
      if (g.requireMixed && g.layout[0] === g.layout[1]) return reject(ev, 'İlk maçta çan ve vinci birlikte dene');
      g.arms = [makeArm(0, g.layout[0]), makeArm(1, g.layout[1])];
      g.waveIdx = 0; g.waveT = 0; g.spawnCursor = 0;
      setPhase(g, 'wave', ev);
      return;
    }
    case 'wake': {
      const arm = g.arms[c.slot];
      if (!isPreFinal(g.phase)) return;
      if (arm.state !== 'sleep') return;
      if (arm.energy < C.arm.energyMax) return reject(ev, 'Kol dinleniyor');
      if (!g.coop) {
        for (const o of g.arms) if (o !== arm && o.state !== 'sleep') sleepArm(g, o, ev);
      }
      arm.state = 'waking';
      arm.t = C.arm.wakeTime;
      arm.idle = 0;
      g.stats.armUses++;
      if (g.stats.firstArmUseT === null) g.stats.firstArmUseT = g.time;
      ev.push({ type: 'wakeStart', slot: c.slot });
      return;
    }
    case 'release': {
      const arm = g.arms[c.slot];
      if (g.phase === 'final') return; // finalde iki kol hep uyanık
      if (arm.state !== 'sleep') sleepArm(g, arm, ev);
      return;
    }
    case 'strike': {
      const arm = g.arms[c.slot];
      if (arm.kind !== 'bell' || arm.state === 'sleep') return reject(ev, 'Çan kolu uyanık değil');
      if (arm.cd > 0 || arm.windup) return;
      // uyanırken gelen vuruş kaybolmaz: hazırlık uyanma bitince başlar
      const wakeLeft = arm.state === 'waking' ? Math.max(0, arm.t) : 0;
      arm.windup = { x: c.x, z: c.z, t: C.bellArm.windup + wakeLeft };
      arm.cd = C.bellArm.cd;
      ev.push({ type: 'bellWindup', slot: c.slot, x: c.x, z: c.z });
      return;
    }
    case 'chainPull': {
      const arm = g.arms[c.slot];
      if (arm.kind !== 'winch' || arm.state === 'sleep') return reject(ev, 'Zincir kolu uyanık değil');
      if (arm.cd > 0) return;
      const e = g.enemies.find(x => x.id === c.enemyId && x.alive);
      if (!e) return;
      arm.cd = C.winchArm.cd;
      g.stats.chainPulls++;
      if (e.kind === 'knight') return knightChain(g, e, c.slot, ev);
      chainPull(g, e, c.slot, c.x, c.z, ev);
      finishMove(g, arm, ev);
      return;
    }
    case 'chainAnchor': {
      const arm = g.arms[c.slot];
      if (!g.anchors) return reject(ev, 'Altın taşlar henüz kapalı');
      if (arm.kind !== 'winch' || arm.state === 'sleep') return reject(ev, 'Zincir kolu uyanık değil');
      if (arm.cd > 0) return;
      const a = ANCHORS.find(x => x.id === c.anchorId);
      if (!a) return;
      arm.cd = C.winchArm.cd;
      g.chains = g.chains.filter(ch => ch.slot !== c.slot);
      g.chains.push({ slot: c.slot, from: PULLEY[c.slot], to: a.pos, anchorId: a.id, ttl: C.winchArm.anchorTtl });
      ev.push({ type: 'chainAnchored', slot: c.slot, anchorId: a.id });
      // Zincir sabitlenince vinç kolu kuleye döner; çan kolu hemen uyandırılabilir.
      finishMove(g, arm, ev);
      return;
    }
    case 'riseHold': {
      const bit = 1 << (c.player ?? 0);
      g.riseHolders = c.on ? g.riseHolders | bit : g.riseHolders & ~bit;
      return;
    }
  }
}

/** Tek hamle: ön-finalde kol hamlesini yapınca kuleye döner ve kısa bir süre dinlenir. */
function finishMove(g: Game, arm: Arm, ev: GameEvent[]) {
  if (!isPreFinal(g.phase)) return;
  arm.energy = 0;
  if (arm.state !== 'sleep') sleepArm(g, arm, ev);
}

function sleepArm(g: Game, arm: Arm, ev: GameEvent[]) {
  arm.state = 'sleep';
  arm.windup = null;
  arm.towerTimer = Math.max(arm.towerTimer, 0.6); // kule yerine dönerken kısa gecikme
  ev.push({ type: 'sleep', slot: arm.slot });
}

// ---------------------------------------------------------------------------
// Kol eylemleri

function chainPull(g: Game, e: Enemy, slot: Slot, x: number, z: number, ev: GameEvent[]) {
  const p = enemyPos(e);
  let dx = x - p.x, dz = z - p.z;
  const d = Math.hypot(dx, dz);
  if (d > C.winchArm.maxPull) { dx *= C.winchArm.maxPull / d; dz *= C.winchArm.maxPull / d; }

  if (e.kind === 'guard' && e.shield && !isStunned(e)) {
    // Dengedeki muhafız: zincir kalkana çarpar, kalkan yerinde kalır.
    const f = C.winchArm.blockedPull / Math.max(1e-3, Math.hypot(dx, dz));
    const pr = project({ x: p.x + dx * Math.min(1, f), z: p.z + dz * Math.min(1, f) });
    tweenTo(e, pr.s, pr.lat, 0.2);
    g.stats.chainBlocked++;
    ev.push({ type: 'chainBlocked', slot, id: e.id });
    return;
  }
  if (e.kind === 'guard' && e.shield) {
    e.shield = false;
    g.stats.shieldRips++;
    ev.push({ type: 'shieldRipped', slot, id: e.id });
  }
  const dest = { x: p.x + dx, z: p.z + dz };
  const pr = project(dest);
  tweenTo(e, pr.s, pr.lat);
  e.stagger = Math.max(e.stagger, 0.8);
  damage(g, e, C.winchArm.dmg, ev);

  // Sürüklenen düşman hat üzerindekileri devirip varış noktasında bir yığına toplar.
  const gathered: number[] = [];
  for (const o of g.enemies) {
    if (o === e || !o.alive || o.kind === 'knight') continue;
    const op = enemyPos(o);
    const sd = segDistance(op, p, dest);
    if (sd.dist <= C.winchArm.gatherRadius || Math.hypot(op.x - dest.x, op.z - dest.z) <= C.winchArm.gatherRadius + 0.5) {
      const ang = nextRandom(g) * Math.PI * 2, r = 0.5 + nextRandom(g) * 0.6;
      const q = project({ x: dest.x + Math.cos(ang) * r, z: dest.z + Math.sin(ang) * r });
      tweenTo(o, q.s, q.lat, C.pullDur + 0.1);
      o.stagger = Math.max(o.stagger, C.winchArm.gatherStagger);
      gathered.push(o.id);
    }
  }
  ev.push({ type: 'chainPulled', slot, id: e.id, gathered, x: dest.x, z: dest.z });
}

function knightChain(g: Game, e: Enemy, slot: Slot, ev: GameEvent[]) {
  if (e.ks === 'plant') {
    g.stats.plantBlocks++;
    g.stats.chainBlocked++;
    ev.push({ type: 'chainBlocked', slot, id: e.id });
    return;
  }
  if ((e.ks === 'exposed' || e.ks === 'stagger') && e.shield) {
    e.shield = false;
    g.stats.shieldRips++;
    damage(g, e, C.k.ripDmg, ev);
    ev.push({ type: 'shieldRipped', slot, id: e.id });
    return;
  }
  tweenTo(e, e.s - C.k.chainPullBack, e.lat * 0.5);
  damage(g, e, C.k.chainDmg, ev);
  ev.push({ type: 'chainPulled', slot, id: e.id, gathered: [], x: enemyPos(e).x, z: enemyPos(e).z });
}

function knightBellFactor(g: Game, e: Enemy, ev: GameEvent[]): { f: number; label: string } {
  if (e.ks === 'plant') {
    e.cracks = (e.cracks ?? 0) + 1;
    ev.push({ type: 'plantCracked', cracks: e.cracks });
    if (e.cracks >= C.k.cracksToBreak) {
      g.stats.plantBreaks++;
      setKnight(e, 'stagger', C.k.stagger, ev);
      return { f: C.k.bell.planted, label: 'kalkan kırıldı' };
    }
    return { f: C.k.bell.planted, label: 'kalkana çarptı' };
  }
  if (e.ks === 'exposed' || e.ks === 'stagger') return { f: C.k.bell.exposed, label: 'açık' };
  if (!e.shield) return { f: C.k.bell.noShield, label: 'kalkansız' };
  return { f: C.k.bell.base, label: 'kalkanlı' };
}

function bellImpact(g: Game, arm: Arm, x: number, z: number, ev: GameEvent[]) {
  const hits: number[] = [];
  let knightLabel: string | undefined;
  for (const e of g.enemies) {
    if (!e.alive) continue;
    const p = enemyPos(e);
    const reach = e.kind === 'knight' ? C.bellArm.radius + 1.0 : C.bellArm.radius;
    if (Math.hypot(p.x - x, p.z - z) > reach) continue;
    hits.push(e.id);
    if (e.kind === 'knight') {
      const r = knightBellFactor(g, e, ev);
      knightLabel = r.label;
      damage(g, e, C.bellArm.dmg * r.f, ev);
      continue;
    }
    const shielded = e.kind === 'guard' && e.shield && !isStunned(e);
    damage(g, e, C.bellArm.dmg * (shielded ? 0.5 : 1), ev);
    e.stagger = Math.max(e.stagger, C.bellArm.stagger);
  }
  g.stats.bellStrikes++;
  if (hits.length >= 3) g.stats.bellMultiHits++;

  // Gerili zincire isabet: titreşim vuruş noktasından ankraja doğru ilerler.
  let resonance = false;
  for (const ch of g.chains) {
    if (ch.ttl <= 0) continue;
    const sd = segDistance({ x, z }, ch.from, ch.to);
    if (sd.dist <= C.resonance.radius) {
      resonance = true;
      const id = g.nextId++;
      g.resonances.push({ id, slot: ch.slot, from: ch.from, to: ch.to, len: sd.len, front: sd.along, startAlong: sd.along, hit: [], order: 0, done: false });
      g.stats.resonances++;
      ev.push({ type: 'resonanceStart', id, slot: ch.slot });
    }
  }
  arm.swing = 1;
  ev.push({ type: 'bellImpact', slot: arm.slot, x, z, hits, resonance, knight: knightLabel });
}

// ---------------------------------------------------------------------------
// Güncelleme

function updateArms(g: Game, dt: number, ev: GameEvent[]) {
  for (const arm of g.arms) {
    arm.swing = Math.max(0, arm.swing - dt * 0.6);
    if (arm.cd > 0) arm.cd -= dt;
    if (arm.state === 'waking') {
      arm.t -= dt;
      if (arm.t <= 0) { arm.state = 'awake'; ev.push({ type: 'awake', slot: arm.slot }); }
    } else if (arm.state === 'awake') {
      // hamle yapılmadan uzun süre beklenirse kol ceza almadan kuleye döner
      if (isPreFinal(g.phase) && !arm.windup && !g.training) {
        arm.idle += dt;
        if (arm.idle >= C.arm.idleTimeout) sleepArm(g, arm, ev);
      }
    } else {
      arm.energy = Math.min(C.arm.energyMax, arm.energy + dt / (g.training ? C.arm.rest * 0.35 : C.arm.rest));
    }
    if (arm.windup) {
      arm.windup.t -= dt;
      if (arm.windup.t <= 0) {
        const w = arm.windup;
        arm.windup = null;
        bellImpact(g, arm, w.x, w.z, ev);
        finishMove(g, arm, ev);
      }
    }
  }
}

function updateTowers(g: Game, dt: number, ev: GameEvent[]) {
  if (g.freeze) return;
  for (const slot of [0, 1] as Slot[]) {
    const arm = g.arms[slot];
    if (!towerActive(g, slot)) continue;
    arm.towerTimer -= dt;
    if (arm.towerTimer > 0) continue;
    if (arm.kind === 'bell') {
      const c = BELL_AURA[slot];
      const hits: number[] = [];
      for (const e of g.enemies) {
        if (!e.alive || e.kind === 'knight') continue;
        const p = enemyPos(e);
        if (Math.hypot(p.x - c.x, p.z - c.z) > C.bellTower.radius) continue;
        hits.push(e.id);
        const shielded = e.kind === 'guard' && e.shield && !isStunned(e);
        damage(g, e, C.bellTower.dmg * (shielded ? 0.5 : 1), ev);
        e.stagger = Math.max(e.stagger, C.bellTower.stagger);
      }
      if (hits.length) {
        arm.towerTimer = C.bellTower.period;
        arm.swing = 0.5;
        ev.push({ type: 'towerPulse', slot, hits });
      } else arm.towerTimer = 0.1;
    } else {
      let target: Enemy | null = null;
      for (const e of g.enemies) {
        if (!e.alive || e.kind === 'knight' || e.tween) continue;
        if (e.s < L - C.winchTower.reachFromGate) continue;
        if (!target || e.s > target.s) target = e;
      }
      if (!target) { arm.towerTimer = 0.1; continue; }
      arm.towerTimer = C.winchTower.period;
      const blocked = target.kind === 'guard' && target.shield && !isStunned(target);
      tweenTo(target, target.s - (blocked ? C.winchTower.blockedPull : C.winchTower.pullBack), target.lat, 0.4);
      if (!blocked) { damage(g, target, C.winchTower.dmg, ev); target.stagger = Math.max(target.stagger, 0.5); }
      ev.push({ type: 'towerGrab', slot, id: target.id, blocked });
    }
  }
}

function updateEnemies(g: Game, dt: number, ev: GameEvent[]) {
  for (const e of g.enemies) {
    if (!e.alive) continue;
    if (e.tween) {
      const tw = e.tween;
      tw.t += dt;
      const f = Math.min(1, tw.t / tw.dur);
      const k = 1 - (1 - f) * (1 - f);
      e.s = tw.fs + (tw.ts - tw.fs) * k;
      e.lat = tw.fl + (tw.tl - tw.fl) * k;
      if (f >= 1) e.tween = null;
      continue;
    }
    if (g.freeze) continue; // eğitim: oyuncu hamlesini beklerken zaman donar
    if (e.stagger > 0) e.stagger -= dt;
    if (e.stun > 0) e.stun -= dt;
    if (e.kind === 'knight') continue;
    if (e.stagger > 0 || e.stun > 0) continue;
    if (g.phase === 'rise' || g.phase === 'transform' || g.phase === 'knock') continue;
    e.s += e.speed * dt;
    if (e.s >= L - 0.5) {
      const dmg = e.kind === 'guard' ? 2 : 1;
      e.alive = false;
      if (!g.training) g.gateHp -= dmg;
      g.stats.leaks++;
      ev.push({ type: 'leak', id: e.id, dmg });
    }
  }
}

function updateResonances(g: Game, dt: number, ev: GameEvent[]) {
  for (const r of g.resonances) {
    if (r.done) continue;
    r.front = Math.min(r.len, r.front + C.resonance.speed * dt);
    const start = r.startAlong;
    // Bu karede titreşimin ulaştığı düşmanlar, zincir boyunca sırayla işlenir.
    const reached: { e: Enemy; along: number }[] = [];
    for (const e of g.enemies) {
      if (!e.alive || r.hit.includes(e.id)) continue;
      const sd = segDistance(enemyPos(e), r.from, r.to);
      if (sd.dist > C.resonance.radius) continue;
      if (sd.along < start - 1.0) continue; // titreşim yalnızca ankraja doğru ilerler
      if (sd.along > r.front) continue;
      reached.push({ e, along: sd.along });
    }
    reached.sort((a, b) => a.along - b.along);
    for (const { e, along } of reached) {
      const sd = { along };
      r.hit.push(e.id);
      r.order++;
      g.stats.resonanceHits++;
      if (e.kind === 'knight') {
        const f = knightBellFactor(g, e, ev).f;
        damage(g, e, C.resonance.dmg * f, ev);
      } else {
        e.stun = Math.max(e.stun, C.resonance.stun);
        damage(g, e, C.resonance.dmg, ev);
      }
      const p = enemyPos(e);
      ev.push({ type: 'resonanceHit', id: r.id, enemyId: e.id, order: r.order, frac: sd.along / r.len, x: p.x, z: p.z });
    }
    if (r.front >= r.len) {
      r.done = true;
      ev.push({ type: 'resonanceEnd', id: r.id, count: r.order });
    }
  }
  g.resonances = g.resonances.filter(r => !r.done);
}

function updateChains(g: Game, dt: number, ev: GameEvent[]) {
  for (const ch of g.chains) {
    ch.ttl -= dt;
    if (ch.ttl <= 0) ev.push({ type: 'chainSlack', slot: ch.slot });
  }
  g.chains = g.chains.filter(ch => ch.ttl > 0);
}

function updateKnight(g: Game, dt: number, ev: GameEvent[]) {
  const e = knight(g);
  if (!e || g.phase !== 'final') return;
  if (e.tween) return;
  e.kt = (e.kt ?? 0) - dt;
  const noShield = !e.shield;
  switch (e.ks) {
    case 'advance': {
      e.s = Math.min(L - 4, e.s + e.speed * dt);
      if (e.kt <= 0) {
        const seq = ['windup', 'plant', 'windup', 'windup', 'plant'] as const;
        const next = noShield ? 'windup' : seq[(e.pattern ?? 0) % seq.length];
        e.pattern = (e.pattern ?? 0) + 1;
        if (next === 'windup' && e.s < L - C.k.swingReach) { e.kt = 0.8; break; }
        if (next === 'plant') { e.cracks = 0; setKnight(e, 'plant', C.k.plant, ev); }
        else setKnight(e, 'windup', noShield ? C.k.noShield.windup : C.k.windup, ev);
      }
      break;
    }
    case 'plant':
      if (e.kt <= 0) setKnight(e, 'advance', C.k.advance, ev);
      break;
    case 'windup':
      if (e.kt <= 0) {
        if (e.s >= L - C.k.swingReach) {
          const dmg = noShield ? C.k.noShield.swingDmg : C.k.swingDmg;
          g.giantHp -= dmg;
          ev.push({ type: 'giantHit', dmg });
        }
        setKnight(e, 'exposed', noShield ? C.k.noShield.exposed : C.k.exposed, ev);
      }
      break;
    case 'exposed':
    case 'stagger':
      if (e.kt <= 0) setKnight(e, 'advance', noShield ? 1.2 : C.k.advance, ev);
      break;
    default:
      setKnight(e, 'advance', C.k.advance, ev);
  }
}

function updatePhase(g: Game, dt: number, ev: GameEvent[]) {
  g.phaseT += dt;
  switch (g.phase) {
    case 'wave': {
      g.waveT += dt;
      if (g.training) break; // eğitimde düşmanları ders yönetir
      const groups = WAVES[g.waveIdx];
      while (g.spawnCursor < groups.length && groups[g.spawnCursor].t <= g.waveT) {
        const gr = groups[g.spawnCursor++];
        spawnGroup(g, gr.kind, gr.count, ev);
      }
      if (g.spawnCursor >= groups.length && !g.enemies.some(e => e.alive)) {
        if (g.waveIdx === 0) setPhase(g, 'intermission', ev);
        else {
          setPhase(g, 'approach', ev);
          const k = spawn(g, 'knight', L - C.approachStartBack, 0, ev);
          k.invulnerable = true;
          k.speed = C.knight.approachSpeed;
        }
      }
      break;
    }
    case 'intermission':
      if (g.phaseT >= C.intermission) {
        g.waveIdx = 1; g.waveT = 0; g.spawnCursor = 0;
        setPhase(g, 'wave', ev);
      }
      break;
    case 'approach': {
      const k = knight(g)!;
      k.s += k.speed * dt;
      if (k.s >= L - 1.8) {
        k.s = L - 1.8;
        for (const a of g.arms) if (a.state !== 'sleep') sleepArm(g, a, ev);
        g.chains = [];
        setPhase(g, 'knock', ev);
      }
      break;
    }
    case 'knock':
      while (g.knocks < C.knockTimes.length && g.phaseT >= C.knockTimes[g.knocks]) {
        g.knocks++;
        ev.push({ type: 'knock', n: g.knocks });
      }
      if (g.phaseT >= C.innerBellAt) {
        ev.push({ type: 'innerBell' });
        setPhase(g, 'rise', ev);
      }
      break;
    case 'rise':
      if (g.riseHolders) {
        const both = g.coop && (g.riseHolders & 3) === 3;
        g.riseProgress = Math.min(1, g.riseProgress + (dt / C.riseHoldTime) * (both ? 2 : 1));
      }
      if (g.riseProgress >= 1) {
        setPhase(g, 'transform', ev);
        const k = knight(g)!;
        tweenTo(k, L - C.finalKnightStartBack, 0, 1.6);
      }
      break;
    case 'transform':
      g.transformT = Math.min(1, g.phaseT / C.transformTime);
      if (g.phaseT >= C.transformTime) {
        const k = knight(g)!;
        k.invulnerable = false;
        k.speed = C.knight.speed;
        setKnight(k, 'advance', C.k.advance, ev);
        for (const a of g.arms) { a.state = 'awake'; a.energy = C.arm.energyMax; a.cd = 0; }
        g.finalSpawnCursor = 0;
        setPhase(g, 'final', ev);
      }
      break;
    case 'final':
      while (g.finalSpawnCursor < FINAL_GROUPS.length && FINAL_GROUPS[g.finalSpawnCursor].t <= g.phaseT) {
        const gr = FINAL_GROUPS[g.finalSpawnCursor++];
        spawnGroup(g, gr.kind, gr.count, ev);
      }
      break;
  }
}

function checkEnd(g: Game, ev: GameEvent[]) {
  if (g.phase === 'won' || g.phase === 'lost' || g.phase === 'setup') return;
  if (g.gateHp <= 0) {
    g.gateHp = 0;
    g.result = { win: false, reason: 'gate' };
    setPhase(g, 'lost', ev);
  } else if (g.giantHp <= 0) {
    g.giantHp = 0;
    g.result = { win: false, reason: 'giant' };
    setPhase(g, 'lost', ev);
  } else if (g.phase === 'final' && !knight(g)) {
    g.result = { win: true, reason: 'knight' };
    setPhase(g, 'won', ev);
  }
}

/** Komutları uygular ve oyunu bir adım (varsayılan 1/60 sn) ilerletir. */
export function step(g: Game, cmds: Command[] = [], dt: number = DT): GameEvent[] {
  const ev: GameEvent[] = [];
  for (const c of cmds) applyCommand(g, c, ev);
  if (g.phase === 'setup' || g.phase === 'won' || g.phase === 'lost') return ev;
  g.time += dt;
  updateArms(g, dt, ev);
  updateTowers(g, dt, ev);
  updateEnemies(g, dt, ev);
  updateResonances(g, dt, ev);
  updateChains(g, dt, ev);
  updateKnight(g, dt, ev);
  updatePhase(g, dt, ev);
  g.enemies = g.enemies.filter(e => e.alive);
  checkEnd(g, ev);
  return ev;
}
