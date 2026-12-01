// Tüm ayar değerleri tek yerde. Tasarım belgesindeki sayılar başlangıç noktasıdır.
import { PATH_LEN, pointAt } from './path';
import type { Slot, Vec2 } from './types';

export const DT = 1 / 60;
export const L = PATH_LEN;

export const C = {
  gateHp: 10,
  giantHp: 12,

  runner: { hp: 4, speed: 3.0 },
  guard: { hp: 16, speed: 1.45 },
  knight: { hp: 90, speed: 1.1, approachSpeed: 2.6 },

  // Kule modu
  bellTower: { period: 2.5, radius: 6.5, dmg: 1.5, stagger: 0.6 },
  winchTower: { period: 4.0, reachFromGate: 24, pullBack: 5, blockedPull: 1, dmg: 1 },

  // Kol modu
  // Tek hamle: kol uyanır, bir hamle yapar, kuleye döner. energy = hazırlık (0..1); dolunca yeniden uyandırılabilir.
  arm: { wakeTime: 0.25, energyMax: 1, rest: 3.0, idleTimeout: 6 },
  bellArm: { windup: 0.35, radius: 3.0, dmg: 6, stagger: 1.5, cd: 1.2 },
  winchArm: { maxPull: 7, gatherRadius: 1.5, gatherStagger: 1.0, dmg: 1, cd: 1.5, blockedPull: 1, anchorTtl: 6 },
  resonance: { radius: 1.5, speed: 12, stun: 2.0, dmg: 3 },

  // Bir sürüklenme / çekme animasyonu süresi
  pullDur: 0.35,

  intermission: 8,
  approachStartBack: 28,
  knockTimes: [0.7, 1.9, 3.1],
  innerBellAt: 4.0,
  riseHoldTime: 2.0,
  transformTime: 5.0,
  finalKnightStartBack: 15,

  // Final şövalyesi
  k: {
    advance: 2.0,
    plant: 3.0,
    windup: 1.2,
    exposed: 2.0,
    stagger: 1.5,
    swingReach: 9, // kapıya bu kadar yakınsa ağır vuruş deve ulaşır
    swingDmg: 2,
    noShield: { windup: 1.0, exposed: 1.5, swingDmg: 3 },
    bell: { base: 0.5, planted: 0.25, exposed: 2, noShield: 1.5 },
    cracksToBreak: 3,
    chainPullBack: 3,
    chainDmg: 2,
    ripDmg: 4,
  },
};

/** Yuva konumları (kule ve kol tabanı). 0 = Sol, 1 = Sağ. */
export const SLOT_POS: Record<Slot, Vec2> = {
  0: { x: -9.5, z: 1.5 },
  1: { x: 9.5, z: 1.5 },
};

/** Çan kulesinin savunduğu alanın merkezi (köprü üzerinde). */
export const BELL_AURA: Record<Slot, Vec2> = {
  0: pointAt(L - 5, 1.2),
  1: pointAt(L - 5, -1.2),
};

/** Vinç makarasının köprüdeki ucu: gerili zincir buradan ankraja uzanır. */
export const PULLEY: Record<Slot, Vec2> = {
  0: pointAt(L - 3, 2.2),
  1: pointAt(L - 3, -2.2),
};

/** Köprünün ortasındaki altın işaretli ankraj taşları. */
export const ANCHORS: { id: number; s: number; pos: Vec2 }[] = [
  { id: 0, s: L - 16, pos: pointAt(L - 16, 0) },
  { id: 1, s: L - 28, pos: pointAt(L - 28, 0) },
  { id: 2, s: L - 41, pos: pointAt(L - 41, 0) },
];
