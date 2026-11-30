// Dalga tanımları. Zaman (sn), tür ve grup büyüklüğü. Yanal konumlar tohumlu RNG'den gelir.
import type { EnemyKind } from './types';

export interface SpawnGroup { t: number; kind: EnemyKind; count: number; tag?: string }

export const WAVES: SpawnGroup[][] = [
  // 1. dalga (~75 sn): öğretim + rezonans keşif fırsatı
  [
    { t: 2, kind: 'runner', count: 3 },
    { t: 11, kind: 'guard', count: 1 },
    { t: 19, kind: 'runner', count: 4 },
    // Kıvrımdan geçen 6'lı koşucu grubu: ankraj hattı için doğal fırsat
    { t: 29, kind: 'runner', count: 6, tag: 'resonans-firsati' },
    { t: 38, kind: 'guard', count: 1 },
    { t: 40, kind: 'runner', count: 3 },
    { t: 52, kind: 'runner', count: 5 },
    { t: 58, kind: 'guard', count: 1 },
  ],
  // 2. dalga (~90 sn): daha yoğun, iki grup aynı anda
  [
    { t: 2, kind: 'runner', count: 5 },
    { t: 9, kind: 'guard', count: 1 },
    { t: 12, kind: 'runner', count: 4 },
    { t: 22, kind: 'guard', count: 1 },
    { t: 23, kind: 'runner', count: 6 },
    { t: 36, kind: 'runner', count: 5 },
    { t: 37, kind: 'guard', count: 1 },
    { t: 50, kind: 'runner', count: 7 },
    { t: 60, kind: 'guard', count: 1 },
    { t: 62, kind: 'runner', count: 5 },
  ],
];

/** Finalde şövalyeye eşlik eden koşucu grupları (final başlangıcından itibaren sn). */
export const FINAL_GROUPS: SpawnGroup[] = [
  { t: 7, kind: 'runner', count: 5 },
  { t: 22, kind: 'runner', count: 6 },
];
