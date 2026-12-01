import { describe, expect, it } from 'vitest';
import { createGame, step, towerActive } from '../../src/sim/sim';
import { ANCHORS, BELL_AURA, PULLEY } from '../../src/sim/config';
import { project } from '../../src/sim/path';
import { clearAndPlace, enemyPos, L, run, started, wakeNow } from './helpers';

describe('kurulum', () => {
  it('iki yuva dolmadan başlamaz, ilk maçta çift çan reddedilir', () => {
    const g = createGame({ requireMixed: true });
    const ev = step(g, [{ t: 'start' }]);
    expect(g.phase).toBe('setup');
    expect(ev.some(e => e.type === 'rejected')).toBe(true);
    step(g, [{ t: 'place', slot: 0, kind: 'bell' }, { t: 'place', slot: 1, kind: 'bell' }, { t: 'start' }]);
    expect(g.phase).toBe('setup');
    step(g, [{ t: 'place', slot: 1, kind: 'winch' }, { t: 'start' }]);
    expect(g.phase).toBe('wave');
  });
});

describe('kule ve kol ikilemi', () => {
  it('kol uyanınca kule ateşi durur, bırakınca devam eder', () => {
    const g = started(['bell', 'winch']);
    const p = project(BELL_AURA[0]);
    clearAndPlace(g, [{ kind: 'guard', s: p.s, lat: p.lat }]);
    g.enemies[0].hp = 999;
    let ev = run(g, 3);
    expect(ev.filter(e => e.type === 'towerPulse' && e.slot === 0).length).toBeGreaterThan(0);

    wakeNow(g, 0);
    expect(towerActive(g, 0)).toBe(false);
    ev = run(g, 3);
    expect(ev.filter(e => e.type === 'towerPulse' && e.slot === 0).length).toBe(0);

    step(g, [{ t: 'release', slot: 0 }]);
    expect(towerActive(g, 0)).toBe(true);
    ev = run(g, 3);
    expect(ev.filter(e => e.type === 'towerPulse' && e.slot === 0).length).toBeGreaterThan(0);
  });

  it('solo oyunda aynı anda tek kol uyanık kalır', () => {
    const g = started(['bell', 'winch']);
    wakeNow(g, 0);
    wakeNow(g, 1);
    expect(g.arms[0].state).toBe('sleep');
    expect(g.arms[1].state).toBe('awake');
  });

  it('enerji bitince kol kendiliğinden uyur ve kule döner', () => {
    const g = started();
    clearAndPlace(g, [{ kind: 'guard', s: 5, lat: 0 }]);
    wakeNow(g, 0);
    run(g, 8.5);
    expect(g.arms[0].state).toBe('sleep');
  });
});

describe('dalgalar', () => {
  it('kapıya ulaşan düşman kapı canını düşürür', () => {
    const g = started();
    g.layout = ['bell', 'bell'];
    clearAndPlace(g, [{ kind: 'runner', s: L - 1, lat: 0 }]);
    g.enemies[0].speed = 3;
    g.arms[0].state = 'awake'; g.arms[1].state = 'awake'; // kuleler devre dışı
    const ev = run(g, 1);
    expect(ev.some(e => e.type === 'leak')).toBe(true);
    expect(g.gateHp).toBe(9);
  });
});

describe('kombinasyon 1: önce zincir, sonra çan', () => {
  it('sürüklenen muhafız koşucuları yığar, tek çan vuruşu gruba çarpar', () => {
    const g = started(['bell', 'winch']);
    const s0 = L - 30;
    const [guard, ...runners] = clearAndPlace(g, [
      { kind: 'guard', s: s0 + 6, lat: 0 },
      { kind: 'runner', s: s0 + 3, lat: 0.4 },
      { kind: 'runner', s: s0 + 1.5, lat: -0.6 },
      { kind: 'runner', s: s0, lat: 0.2 },
      { kind: 'runner', s: s0 + 0.5, lat: 1.1 },
    ]);
    runners.forEach(r => (r.hp = 20));
    guard.stagger = 1; // dengesiz: kalkan sökülür ve çekilir
    wakeNow(g, 1);
    const dest = enemyPos(runners[2]);
    const ev = step(g, [{ t: 'chainPull', slot: 1, enemyId: guard.id, x: dest.x, z: dest.z }]);
    const pulled = ev.find(e => e.type === 'chainPulled');
    expect(pulled && pulled.type === 'chainPulled' && pulled.gathered.length).toBeGreaterThanOrEqual(3);
    run(g, 0.6);

    wakeNow(g, 0);
    const c = enemyPos(guard);
    const ev2 = [...step(g, [{ t: 'strike', slot: 0, x: c.x, z: c.z }]), ...run(g, 0.5)];
    const imp = ev2.find(e => e.type === 'bellImpact');
    expect(imp && imp.type === 'bellImpact' && imp.hits.length).toBeGreaterThanOrEqual(4);
  });
});

describe('kombinasyon 2: önce çan, sonra zincir', () => {
  it('dengedeki muhafıza zincir kalkana çarpar', () => {
    const g = started(['bell', 'winch']);
    const [guard] = clearAndPlace(g, [{ kind: 'guard', s: L - 25, lat: 0 }]);
    wakeNow(g, 1);
    const p = enemyPos(guard);
    const ev = step(g, [{ t: 'chainPull', slot: 1, enemyId: guard.id, x: p.x + 5, z: p.z }]);
    expect(ev.some(e => e.type === 'chainBlocked')).toBe(true);
    expect(guard.shield).toBe(true);
  });

  it('çanla sendeleyen muhafızın kalkanı zincirle sökülür', () => {
    const g = started(['bell', 'winch']);
    const [guard] = clearAndPlace(g, [{ kind: 'guard', s: L - 25, lat: 0 }]);
    wakeNow(g, 0);
    const p = enemyPos(guard);
    step(g, [{ t: 'strike', slot: 0, x: p.x, z: p.z }]);
    run(g, 0.4);
    expect(guard.stagger).toBeGreaterThan(0);
    wakeNow(g, 1); // sendeleme 1,5 sn: uyanma 0,5 sn içinde sığar
    const q = enemyPos(guard);
    const ev = step(g, [{ t: 'chainPull', slot: 1, enemyId: guard.id, x: q.x - 3, z: q.z }]);
    expect(ev.some(e => e.type === 'shieldRipped')).toBe(true);
    expect(guard.shield).toBe(false);
  });
});

describe('kombinasyon 3: gerili zincire çan (rezonans)', () => {
  function setupLine() {
    const g = started(['bell', 'winch']);
    const a = ANCHORS[0];
    const from = PULLEY[1], to = a.pos;
    // hat boyunca dizili düşmanlar
    const pts = [0.3, 0.5, 0.7, 0.9].map(f => project({ x: from.x + (to.x - from.x) * f, z: from.z + (to.z - from.z) * f }));
    const foes = clearAndPlace(g, pts.map(p => ({ kind: 'runner' as const, s: p.s, lat: p.lat })));
    foes.forEach(f => (f.hp = 50));
    wakeNow(g, 1);
    const ev = step(g, [{ t: 'chainAnchor', slot: 1, anchorId: a.id }]);
    g.arms[1].towerTimer = 99; // vinç kulesi hattaki düşmanları çekmesin
    return { g, from, to, foes, ev };
  }

  it('zincir sabitlenince vinç kolu uyur, zincir 6 sn gerili kalır', () => {
    const { g, ev } = setupLine();
    expect(ev.some(e => e.type === 'chainAnchored')).toBe(true);
    expect(g.arms[1].state).toBe('sleep');
    run(g, 5.5);
    expect(g.chains.length).toBe(1);
    run(g, 0.6);
    expect(g.chains.length).toBe(0);
  });

  it('hatta vuruş titreşimi ankraja doğru sırayla iletir', () => {
    const { g, from, to, foes } = setupLine();
    wakeNow(g, 0);
    const hit = { x: from.x + (to.x - from.x) * 0.2, z: from.z + (to.z - from.z) * 0.2 };
    const ev = [...step(g, [{ t: 'strike', slot: 0, x: hit.x, z: hit.z }]), ...run(g, 2)];
    const imp = ev.find(e => e.type === 'bellImpact');
    expect(imp && imp.type === 'bellImpact' && imp.resonance).toBe(true);
    const hits = ev.filter(e => e.type === 'resonanceHit') as any[];
    expect(hits.map(h => h.enemyId)).toEqual(foes.map(f => f.id));
    expect(hits.map(h => h.order)).toEqual([1, 2, 3, 4]);
    for (let i = 1; i < hits.length; i++) expect(hits[i].frac).toBeGreaterThan(hits[i - 1].frac);
    expect(foes.every(f => f.stun > 0)).toBe(true);
  });

  it('ıskalanan vuruş rezonans üretmez', () => {
    const { g } = setupLine();
    wakeNow(g, 0);
    const far = enemyPos({ s: L - 40, lat: 0 } as any);
    const ev = [...step(g, [{ t: 'strike', slot: 0, x: far.x, z: far.z }]), ...run(g, 2)];
    expect(ev.some(e => e.type === 'resonanceHit')).toBe(false);
    const imp = ev.find(e => e.type === 'bellImpact');
    expect(imp && imp.type === 'bellImpact' && imp.resonance).toBe(false);
  });
});

describe('sağlamlık', () => {
  it('aynı karede vur ve bırak: çift vuruş olmaz', () => {
    const g = started();
    clearAndPlace(g, [{ kind: 'runner', s: L - 20, lat: 0 }]);
    wakeNow(g, 0);
    const p = enemyPos(g.enemies[0]);
    const ev = [...step(g, [{ t: 'strike', slot: 0, x: p.x, z: p.z }, { t: 'strike', slot: 0, x: p.x, z: p.z }]), ...run(g, 1)];
    expect(ev.filter(e => e.type === 'bellImpact').length).toBe(1);
  });

  it('kol uyanıkken final yaklaşınca kol uyutulur', () => {
    const g = started();
    g.waveIdx = 1;
    clearAndPlace(g, []);
    wakeNow(g, 0);
    run(g, 20);
    expect(['knock', 'rise']).toContain(g.phase);
    expect(g.arms.every(a => a.state === 'sleep')).toBe(true);
  });

  it('aynı tohum aynı dalgaları üretir', () => {
    const a = started(['bell', 'winch'], 7), b = started(['bell', 'winch'], 7);
    run(a, 30); run(b, 30);
    expect(a.enemies.map(e => [e.s.toFixed(3), e.lat.toFixed(3)])).toEqual(b.enemies.map(e => [e.s.toFixed(3), e.lat.toFixed(3)]));
  });
});
