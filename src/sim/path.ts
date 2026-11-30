// Köprü yolu: uzaktaki dağ kapısından (s=0) manastır kapısına (s=L) S biçimli yol.
import type { Vec2 } from './types';

// Kontrol noktaları: kamera +z tarafında, manastır z=0'da.
const CONTROL: Vec2[] = [
  { x: 10, z: 70 },
  { x: -2, z: 64 },
  { x: -10, z: 54 },
  { x: -7, z: 43 },
  { x: 5, z: 34 },
  { x: 6, z: 24 },
  { x: 2, z: 14 },
  { x: 0, z: 6 },
  { x: 0, z: 1 },
];

export const HALF_WIDTH = 2.4; // köprünün yarı genişliği (m)

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

function buildPolyline(): Vec2[] {
  const pts: Vec2[] = [];
  const n = CONTROL.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = CONTROL[Math.max(0, i - 1)], p1 = CONTROL[i], p2 = CONTROL[i + 1], p3 = CONTROL[Math.min(n - 1, i + 2)];
    for (let k = 0; k < 12; k++) pts.push(catmull(p0, p1, p2, p3, k / 12));
  }
  pts.push(CONTROL[n - 1]);
  return pts;
}

export const POLY: Vec2[] = buildPolyline();
export const CUM: number[] = (() => {
  const c = [0];
  for (let i = 1; i < POLY.length; i++) c.push(c[i - 1] + Math.hypot(POLY[i].x - POLY[i - 1].x, POLY[i].z - POLY[i - 1].z));
  return c;
})();
export const PATH_LEN = CUM[CUM.length - 1];

function segIndex(s: number): number {
  if (s <= 0) return 0;
  if (s >= PATH_LEN) return POLY.length - 2;
  let lo = 0, hi = CUM.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (CUM[mid] <= s) lo = mid; else hi = mid;
  }
  return lo;
}

export function tangentAt(s: number): Vec2 {
  const i = segIndex(s);
  const a = POLY[i], b = POLY[i + 1];
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
}

/** Yürüme yönüne göre sol tarafı gösteren normal (oyuncu kameradan bakınca ekranın solu = -x). */
export function normalAt(s: number): Vec2 {
  const t = tangentAt(s);
  // yürüme yönü -z iken normal -x olsun
  return { x: t.z, z: -t.x };
}

export function pointAt(s: number, lat = 0): Vec2 {
  const cs = Math.max(0, Math.min(PATH_LEN, s));
  const i = segIndex(cs);
  const a = POLY[i], b = POLY[i + 1];
  const seg = CUM[i + 1] - CUM[i] || 1;
  const f = (cs - CUM[i]) / seg;
  const p = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
  if (lat !== 0) {
    const n = normalAt(cs);
    p.x += n.x * lat;
    p.z += n.z * lat;
  }
  return p;
}

/** Bir dünya noktasını yola izdüşür: {s, lat, dist}. */
export function project(p: Vec2): { s: number; lat: number; dist: number } {
  let best = { s: 0, lat: 0, dist: Infinity };
  for (let i = 0; i < POLY.length - 1; i++) {
    const a = POLY[i], b = POLY[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    let f = ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2;
    f = Math.max(0, Math.min(1, f));
    const qx = a.x + dx * f, qz = a.z + dz * f;
    const d = Math.hypot(p.x - qx, p.z - qz);
    if (d < best.dist) {
      const s = CUM[i] + f * Math.sqrt(l2);
      const n = normalAt(s);
      const lat = (p.x - qx) * n.x + (p.z - qz) * n.z;
      best = { s, lat, dist: d };
    }
  }
  return best;
}

/** Noktanın segmente uzaklığı ve segment boyunca konumu (m). */
export function segDistance(p: Vec2, a: Vec2, b: Vec2): { dist: number; along: number; len: number } {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  let f = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len);
  f = Math.max(0, Math.min(1, f));
  const qx = a.x + dx * f, qz = a.z + dz * f;
  return { dist: Math.hypot(p.x - qx, p.z - qz), along: f * len, len };
}
