// Basit bot: dengeyi ölçmek ve uçtan uca testler için. Oyuncu gibi yalnızca komut gönderir.
import { ANCHORS, L } from './config';
import { enemyPos, knight } from './sim';
import type { Command, Enemy, Game, Slot } from './types';

export interface BotMem { lastAct: number; plan: 'none' | 'ripGuard'; target: number }
export const newBotMem = (): BotMem => ({ lastAct: -9, plan: 'none', target: 0 });

const slotsOf = (g: Game, kind: 'bell' | 'winch') => ([0, 1] as Slot[]).filter(s => g.arms[s].kind === kind);

function bestCluster(g: Game, minS: number): { x: number; z: number; n: number } | null {
  let best: { x: number; z: number; n: number } | null = null;
  for (const e of g.enemies) {
    if (e.kind === 'knight' || e.s < minS) continue;
    const p = enemyPos(e);
    let n = 0;
    for (const o of g.enemies) {
      const q = enemyPos(o);
      if (Math.hypot(p.x - q.x, p.z - q.z) <= 2.6) n += o.kind === 'guard' ? 2 : 1;
    }
    if (!best || n > best.n) best = { x: p.x, z: p.z, n };
  }
  return best;
}

export function botCommands(g: Game, mem: BotMem, opts: { useResonance?: boolean } = {}): Command[] {
  const cmds: Command[] = [];
  if (g.phase === 'rise') return [{ t: 'riseHold', on: true }];
  if (g.phase === 'final') return finalCommands(g);
  if (g.phase !== 'wave') return cmds;

  const bells = slotsOf(g, 'bell'), winches = slotsOf(g, 'winch');
  const awake = g.arms.find(a => a.state === 'awake');
  const anyBusy = g.arms.some(a => a.state === 'waking' || a.windup);
  if (anyBusy) return cmds;

  const guards = g.enemies.filter(e => e.kind === 'guard' && e.shield && e.s > L - 34).sort((a, b) => b.s - a.s);
  const guard: Enemy | undefined = guards[0];

  // Rezonans denemesi: hat üzerinde kalabalık varsa önce zinciri sabitle.
  if (opts.useResonance && g.anchors && winches.length && bells.length) {
    const chain = g.chains[0];
    if (chain && awake && awake.kind === 'bell' && awake.cd <= 0) {
      const m = { x: (chain.from.x + chain.to.x) / 2, z: (chain.from.z + chain.to.z) / 2 };
      return [{ t: 'strike', slot: awake.slot, x: chain.from.x * 0.7 + m.x * 0.3, z: chain.from.z * 0.7 + m.z * 0.3 }];
    }
    if (chain && !awake) return [{ t: 'wake', slot: bells[0] }];
    if (chain) return cmds;
    // Hattın kapsadığı bölgede kalabalık olan en uzak ankrajı seç.
    const pick = [...ANCHORS].reverse().find(a => g.enemies.filter(e => e.kind !== 'knight' && e.s > a.s - 6 && e.s < L - 5).length >= 4);
    if (pick) {
      if (awake && awake.kind === 'winch' && awake.cd <= 0) return [{ t: 'chainAnchor', slot: awake.slot, anchorId: pick.id }];
      if (!awake || awake.kind !== 'winch') return [{ t: 'wake', slot: winches[0] }];
      return cmds;
    }
  }

  if (guard) {
    // Önce çan, sonra zincir: dengesini boz, kalkanı sök.
    const stunned = guard.stagger > 0 || guard.stun > 0;
    if (winches.length && stunned) {
      if (awake && awake.kind === 'winch' && awake.cd <= 0) {
        const p = enemyPos(guard), back = enemyPos({ ...guard, s: guard.s - 6 });
        return [{ t: 'chainPull', slot: awake.slot, enemyId: guard.id, x: back.x + (p.x - p.x), z: back.z }];
      }
      if (!awake || awake.kind !== 'winch') return [{ t: 'wake', slot: winches[0] }];
    }
    if (awake && awake.kind === 'bell' && awake.cd <= 0) {
      const p = enemyPos(guard);
      return [{ t: 'strike', slot: awake.slot, x: p.x, z: p.z }];
    }
    if (!awake || awake.kind !== 'bell') {
      const s = bells.find(b => g.arms[b].energy >= 1);
      if (s !== undefined) return [{ t: 'wake', slot: s }];
    }
    return cmds;
  }

  const cl = bestCluster(g, L - 40);
  if (cl && cl.n >= 3) {
    if (awake && awake.kind === 'bell' && awake.cd <= 0) return [{ t: 'strike', slot: awake.slot, x: cl.x, z: cl.z }];
    if (!awake || awake.kind !== 'bell') {
      const s = bells.find(b => g.arms[b].energy >= 1);
      if (s !== undefined) return [{ t: 'wake', slot: s }];
    }
  }
  if (awake && g.time - mem.lastAct > 1.5 && (!cl || cl.n < 3) && !guard) {
    mem.lastAct = g.time;
    return [{ t: 'release', slot: awake.slot }];
  }
  return cmds;
}

function finalCommands(g: Game): Command[] {
  const k = knight(g);
  const cmds: Command[] = [];
  if (!k) return cmds;
  const kp = enemyPos(k);
  const bells = slotsOf(g, 'bell'), winches = slotsOf(g, 'winch');
  const open = k.ks === 'exposed' || k.ks === 'stagger';
  for (const w of winches) {
    const arm = g.arms[w];
    if (arm.cd > 0) continue;
    if (open && k.shield) cmds.push({ t: 'chainPull', slot: w, enemyId: k.id, x: kp.x, z: kp.z + 3 });
    else if (k.ks === 'windup' && k.s > L - 9.5) cmds.push({ t: 'chainPull', slot: w, enemyId: k.id, x: kp.x, z: kp.z + 3 });
  }
  const runnersNear = bestCluster(g, L - 12);
  for (const b of bells) {
    const arm = g.arms[b];
    if (arm.cd > 0 || arm.windup) continue;
    if (runnersNear && runnersNear.n >= 3) { cmds.push({ t: 'strike', slot: b, x: runnersNear.x, z: runnersNear.z }); continue; }
    const worth = open || !k.shield || (k.ks === 'plant' && winches.length === 0) || (k.ks !== 'plant' && winches.length === 0);
    if (worth) cmds.push({ t: 'strike', slot: b, x: kp.x, z: kp.z });
  }
  return cmds;
}
