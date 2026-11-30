import { describe, expect, it } from 'vitest';
import { createGame, step, DT, knight } from '../../src/sim/sim';
import { botCommands, newBotMem } from '../../src/sim/bot';
import type { Game, GameEvent, Kind } from '../../src/sim/types';

function playFull(layout: [Kind, Kind], mode: 'bot' | 'passive', seed = 1, useResonance = false) {
  const g = createGame({ seed, layout });
  const mem = newBotMem();
  const events: GameEvent[] = step(g, [{ t: 'start' }]);
  const phaseTimes: Record<string, number> = {};
  for (let i = 0; i < 60 * 600 && g.phase !== 'won' && g.phase !== 'lost'; i++) {
    let cmds = mode === 'bot' ? botCommands(g, mem, { useResonance }) : [];
    if (mode === 'passive' && g.phase === 'rise') cmds = [{ t: 'riseHold', on: true }];
    const ev = step(g, cmds, DT);
    for (const e of ev) if (e.type === 'phase' && !(e.phase in phaseTimes)) phaseTimes[e.phase] = Math.round(g.time);
    events.push(...ev);
  }
  return { g, events, phaseTimes };
}

describe('tam oyun', () => {
  it('çan + vinç dizilimi finali kazanır', () => {
    const { g, phaseTimes } = playFull(['bell', 'winch'], 'bot');
    console.log('çan+vinç', g.phase, g.gateHp, g.giantHp, phaseTimes, g.stats);
    expect(g.phase).toBe('won');
  });

  it('vinç + çan (yuvalar ters) da kazanır ve sol/sağ eşlemesi korunur', () => {
    const { g } = playFull(['winch', 'bell'], 'bot');
    expect(g.arms[0].kind).toBe('winch');
    expect(g.arms[1].kind).toBe('bell');
    expect(g.phase).toBe('won');
  });

  it('çift çan dizilimi finali kazanır', () => {
    const { g, phaseTimes } = playFull(['bell', 'bell'], 'bot');
    console.log('çift çan', g.phase, g.gateHp, g.giantHp, phaseTimes, g.stats);
    expect(g.phase).toBe('won');
  });

  it('kol kullanmayan oyuncu kaybeder', () => {
    const { g, phaseTimes } = playFull(['bell', 'winch'], 'passive');
    console.log('pasif', g.phase, g.result, g.gateHp, g.giantHp, phaseTimes);
    expect(g.phase).toBe('lost');
  });

  it('rezonans kullanan bot da kazanır ve rezonans gerçekleşir', () => {
    const { g } = playFull(['bell', 'winch'], 'bot', 1, true);
    console.log('rezonanslı', g.phase, g.stats.resonances, g.stats.resonanceHits);
    expect(g.stats.resonances).toBeGreaterThan(0);
    expect(g.phase).toBe('won');
  });

  it('final akışı: üç kapı vuruşu, iç çan, doğrulma, final', () => {
    const { events } = playFull(['bell', 'winch'], 'bot');
    const knocks = events.filter(e => e.type === 'knock').length;
    expect(knocks).toBe(3);
    expect(events.some(e => e.type === 'innerBell')).toBe(true);
    const order = events.filter(e => e.type === 'phase').map(e => (e as any).phase);
    expect(order).toEqual(['wave', 'intermission', 'wave', 'approach', 'knock', 'rise', 'transform', 'final', 'won']);
  });
});

describe('final şövalyesi', () => {
  function toFinal(layout: [Kind, Kind]): Game {
    const g = createGame({ layout });
    step(g, [{ t: 'start' }]);
    g.waveIdx = 1; g.spawnCursor = 99; g.enemies = [];
    for (let i = 0; i < 60 * 40 && g.phase !== 'final'; i++) step(g, g.phase === 'rise' ? [{ t: 'riseHold', on: true }] : []);
    return g;
  }

  it('dönüşümden sonra iki kol da uyanık ve kontrol edilebilir', () => {
    const g = toFinal(['bell', 'winch']);
    expect(g.phase).toBe('final');
    expect(g.arms.map(a => a.state)).toEqual(['awake', 'awake']);
  });

  it('kalkan dayamışken zincir seker, ağır vuruş sonrası açıkta kalkanı söker', () => {
    const g = toFinal(['bell', 'winch']);
    const k = knight(g)!;
    let sawBlock = false, sawRip = false;
    for (let i = 0; i < 60 * 40 && k.alive && !(sawBlock && sawRip); i++) {
      const cmds: any[] = [];
      if (g.arms[1].cd <= 0 && (k.ks === 'plant' || k.ks === 'exposed')) cmds.push({ t: 'chainPull', slot: 1, enemyId: k.id, x: 0, z: 10 });
      const ev = step(g, cmds);
      if (ev.some(e => e.type === 'chainBlocked')) sawBlock = true;
      if (ev.some(e => e.type === 'shieldRipped')) sawRip = true;
    }
    expect(sawBlock).toBe(true);
    expect(sawRip).toBe(true);
    expect(k.shield).toBe(false);
  });

  it('kalkan dayamasını üç çan vuruşu kırar', () => {
    const g = toFinal(['bell', 'bell']);
    const k = knight(g)!;
    let broke = false;
    for (let i = 0; i < 60 * 40 && !broke; i++) {
      const cmds: any[] = [];
      if (k.ks === 'plant') for (const s of [0, 1]) if (g.arms[s].cd <= 0 && !g.arms[s].windup) cmds.push({ t: 'strike', slot: s, x: 0, z: 14 });
      const ev = step(g, cmds.map(c => ({ ...c, ...posOf(g) })));
      if (ev.some(e => e.type === 'knightState' && e.state === 'stagger')) broke = true;
    }
    expect(broke).toBe(true);
  });
});

import { enemyPos } from '../../src/sim/sim';
function posOf(g: Game) { const p = enemyPos(knight(g)!); return { x: p.x, z: p.z }; }
