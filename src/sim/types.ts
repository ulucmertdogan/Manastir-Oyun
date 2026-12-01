// Saf oyun tipleri. Çizim ya da DOM bağımlılığı yok.

export interface Vec2 { x: number; z: number }

export type Kind = 'bell' | 'winch';
export type Slot = 0 | 1; // 0 = Sol yuva, 1 = Sağ yuva
export type EnemyKind = 'runner' | 'guard' | 'knight';

export type Phase =
  | 'setup'
  | 'wave'
  | 'intermission'
  | 'approach'
  | 'knock'
  | 'rise'
  | 'transform'
  | 'final'
  | 'won'
  | 'lost';

export interface Tween { fs: number; fl: number; ts: number; tl: number; t: number; dur: number }

export type KnightState = 'advance' | 'plant' | 'windup' | 'exposed' | 'stagger' | 'idle';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  s: number; // yol boyu mesafe
  lat: number; // yanal sapma
  hp: number;
  maxHp: number;
  shield: boolean;
  stagger: number; // sendeleme süresi (sn)
  stun: number; // rezonans sersemlemesi (sn)
  speed: number;
  tween: Tween | null;
  alive: boolean;
  // final şövalyesi
  ks?: KnightState;
  kt?: number; // durum zamanlayıcısı
  cracks?: number; // kalkan dayamada çatlak sayısı
  pattern?: number;
  invulnerable?: boolean;
}

export type ArmState = 'sleep' | 'waking' | 'awake';

export interface Arm {
  slot: Slot;
  kind: Kind;
  state: ArmState;
  t: number; // waking zamanlayıcısı
  idle: number; // hamlesiz uyanık geçen süre
  energy: number; // hazırlık 0..1 (dolunca uyandırılabilir)
  cd: number; // eylem bekleme süresi
  windup: { x: number; z: number; t: number } | null; // çan hazırlığı
  towerTimer: number; // kule modunda bir sonraki atış
  swing: number; // çan salınımı (görsel için 0..1 sönümlenen)
}

export interface Chain {
  slot: Slot;
  from: Vec2;
  to: Vec2;
  anchorId: number;
  ttl: number;
}

export interface Resonance {
  id: number;
  slot: Slot;
  from: Vec2;
  to: Vec2;
  len: number;
  front: number; // zincir boyunca titreşim konumu (m)
  startAlong: number; // vuruşun zincir üzerindeki noktası (m)
  hit: number[];
  order: number;
  done: boolean;
}

export interface Stats {
  firstArmUseT: number | null; // dalga başlangıcından itibaren saniye
  armUses: number;
  resonances: number;
  resonanceHits: number;
  shieldRips: number;
  chainBlocked: number;
  bellStrikes: number;
  bellMultiHits: number; // 3+ düşmana tek vuruş
  chainPulls: number;
  plantBlocks: number;
  plantBreaks: number;
  leaks: number;
  killed: number;
}

export interface Game {
  seed: number;
  rngState: number;
  coop: boolean;
  requireMixed: boolean;
  anchors: boolean; // altın taşlar (zinciri germe, rezonans) açık mı
  training: boolean; // eğitim: dalga kendiliğinden ilerlemez, kapı hasar almaz
  freeze: boolean; // eğitimde oyuncu hamlesini beklerken düşmanlar ve kuleler durur
  phase: Phase;
  phaseT: number;
  time: number; // dalgalar başladığından beri toplam süre
  waveIdx: number;
  waveT: number;
  spawnCursor: number;
  layout: [Kind | null, Kind | null];
  arms: Arm[];
  enemies: Enemy[];
  chains: Chain[];
  resonances: Resonance[];
  nextId: number;
  gateHp: number;
  giantHp: number;
  riseProgress: number;
  riseHolders: number; // basılı tutan oyuncu sayısı
  transformT: number;
  knocks: number;
  finalSpawnCursor: number;
  stats: Stats;
  result: { win: boolean; reason: string } | null;
}

export type Command =
  | { t: 'place'; slot: Slot; kind: Kind }
  | { t: 'start' }
  | { t: 'wake'; slot: Slot }
  | { t: 'release'; slot: Slot }
  | { t: 'strike'; slot: Slot; x: number; z: number }
  | { t: 'chainPull'; slot: Slot; enemyId: number; x: number; z: number }
  | { t: 'chainAnchor'; slot: Slot; anchorId: number }
  | { t: 'riseHold'; on: boolean; player?: number };

export type GameEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'spawn'; id: number; kind: EnemyKind }
  | { type: 'towerPulse'; slot: Slot; hits: number[] }
  | { type: 'towerGrab'; slot: Slot; id: number; blocked: boolean }
  | { type: 'wakeStart'; slot: Slot }
  | { type: 'awake'; slot: Slot }
  | { type: 'sleep'; slot: Slot }
  | { type: 'bellWindup'; slot: Slot; x: number; z: number }
  | { type: 'bellImpact'; slot: Slot; x: number; z: number; hits: number[]; resonance: boolean; knight?: string }
  | { type: 'chainPulled'; slot: Slot; id: number; gathered: number[]; x: number; z: number }
  | { type: 'chainBlocked'; slot: Slot; id: number }
  | { type: 'shieldRipped'; slot: Slot; id: number }
  | { type: 'chainAnchored'; slot: Slot; anchorId: number }
  | { type: 'chainSlack'; slot: Slot }
  | { type: 'resonanceStart'; id: number; slot: Slot }
  | { type: 'resonanceHit'; id: number; enemyId: number; order: number; frac: number; x: number; z: number }
  | { type: 'resonanceEnd'; id: number; count: number }
  | { type: 'enemyDied'; id: number; kind: EnemyKind }
  | { type: 'leak'; id: number; dmg: number }
  | { type: 'knock'; n: number }
  | { type: 'innerBell' }
  | { type: 'knightState'; state: KnightState }
  | { type: 'giantHit'; dmg: number }
  | { type: 'plantCracked'; cracks: number }
  | { type: 'rejected'; reason: string };
