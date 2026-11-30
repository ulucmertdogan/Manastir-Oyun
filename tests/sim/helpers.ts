import { createGame, enemyPos, step, DT } from '../../src/sim/sim';
import type { Command, Enemy, EnemyKind, Game, GameEvent, Kind } from '../../src/sim/types';
import { L } from '../../src/sim/config';

export function started(layout: [Kind, Kind] = ['bell', 'winch'], seed = 1): Game {
  const g = createGame({ seed, layout });
  step(g, [{ t: 'start' }]);
  return g;
}

/** Sabit dalga yerine test için düşman düzenini elle kur. */
export function clearAndPlace(g: Game, list: { kind: EnemyKind; s: number; lat: number }[]): Enemy[] {
  g.enemies = [];
  g.spawnCursor = 99; // dalga çıkışı test sırasında araya girmesin
  return list.map(d => {
    const e: Enemy = {
      id: g.nextId++, kind: d.kind, s: d.s, lat: d.lat,
      hp: d.kind === 'guard' ? 16 : 4, maxHp: d.kind === 'guard' ? 16 : 4,
      shield: d.kind !== 'runner', stagger: 0, stun: 0, speed: 0, tween: null, alive: true,
    };
    g.enemies.push(e);
    return e;
  });
}

export function run(g: Game, seconds: number, cmds: (g: Game, t: number) => Command[] = () => []): GameEvent[] {
  const all: GameEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) all.push(...step(g, cmds(g, i * DT)));
  return all;
}

export function wakeNow(g: Game, slot: 0 | 1): GameEvent[] {
  const ev = step(g, [{ t: 'wake', slot }]);
  ev.push(...run(g, 0.55));
  return ev;
}

export { L, enemyPos };
