// Kodla üretilen stilize geometri. Dış model ya da doku kullanılmaz.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALF_WIDTH, PATH_LEN, normalAt, pointAt, tangentAt } from '../sim/path';
import { ANCHORS, PULLEY, SLOT_POS } from '../sim/config';
import type { Kind, Slot } from '../sim/types';

// ---------------------------------------------------------------------------
// Renk dili (konsept görselinden)
export const PAL = {
  stone: 0x8a8f9c,
  stoneDark: 0x5d6270,
  stoneLight: 0xa9adb8,
  cobble: 0x9a9690,
  copper: 0x3f9c86,
  copperLight: 0x67bfa6,
  gold: 0xd9a845,
  bronze: 0xb27a34,
  wood: 0x6b4a2f,
  iron: 0x3b3d44,
  red: 0xa3222c,
  leaf: 0xc23a36,
  snow: 0xeef0f6,
  rock: 0x6d6a72,
  furnace: 0xff7a1e,
  cloak: 0xece8e0,
  steel: 0xb8bec8,
};

export function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, flatShading: true, ...opts });
}

export const M = {
  stone: mat(PAL.stone),
  stoneDark: mat(PAL.stoneDark),
  stoneLight: mat(PAL.stoneLight),
  copper: mat(PAL.copper, { roughness: 0.6, metalness: 0.25 }),
  copperLight: mat(PAL.copperLight, { roughness: 0.6, metalness: 0.2 }),
  gold: mat(PAL.gold, { roughness: 0.35, metalness: 0.85 }),
  bronze: mat(PAL.bronze, { roughness: 0.32, metalness: 0.9 }),
  wood: mat(PAL.wood),
  iron: mat(PAL.iron, { roughness: 0.45, metalness: 0.8 }),
  red: mat(PAL.red, { side: THREE.DoubleSide }),
  leaf: mat(PAL.leaf),
  snow: mat(PAL.snow),
  rock: mat(PAL.rock),
  deck: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }),
  furnace: new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: PAL.furnace, emissiveIntensity: 2.2, roughness: 1 }),
  window: new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: 0xffa040, emissiveIntensity: 1.4 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: 0xffb050, emissiveIntensity: 2.0 }),
  cloak: mat(PAL.cloak),
  steel: mat(PAL.steel, { roughness: 0.4, metalness: 0.7 }),
  dark: mat(0x15161c),
  eye: new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xffc060, emissiveIntensity: 3 }),
};

// ---------------------------------------------------------------------------
let seed = 12345;
export const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Köşeleri hafifçe oynatılmış, el yapımı hissi veren kutu. */
export function jbox(w: number, h: number, d: number, j = 0.06): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = g.attributes.position as THREE.BufferAttribute;
  const amp = j * Math.min(w, h, d, 1.5);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const hsh = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + w * 3.1 + h * 1.7) * 43758.5453;
    const r = hsh - Math.floor(hsh);
    const hsh2 = Math.sin(x * 93.9898 + y * 67.345 + z * 12.719) * 24634.6345;
    const r2 = hsh2 - Math.floor(hsh2);
    p.setXYZ(i, x + (r - 0.5) * amp, y + (r2 - 0.5) * amp, z + (r - r2) * amp);
  }
  g.computeVertexNormals();
  return g;
}

/** Statik parçaları malzemeye göre birleştirip az çizim çağrısıyla sahneye koyar. */
export class Batch {
  parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, material: THREE.Material, pos?: THREE.Vector3Like, rotY = 0, rot?: THREE.Euler, scale?: THREE.Vector3Like) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler(0, rotY, 0));
    m.compose(new THREE.Vector3(pos?.x ?? 0, pos?.y ?? 0, pos?.z ?? 0), q, new THREE.Vector3(scale?.x ?? 1, scale?.y ?? 1, scale?.z ?? 1));
    g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    // birleştirme için öznitelikleri eşitle
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material)!.push(g);
  }
  build(parent: THREE.Object3D, shadows = true) {
    for (const [m, geos] of this.parts) {
      const hasColor = geos.some(g => g.attributes.color);
      if (hasColor) for (const g of geos) if (!g.attributes.color) {
        const c = new Float32Array(g.attributes.position.count * 3).fill(1);
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.parts.clear();
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------
// Köprü

/** Köprüyü kurar; altın ankraj işaretlerini ayrı bir grupta döndürür (kilitliyken gizlenir). */
export function buildBridge(parent: THREE.Object3D): THREE.Group {
  const b = new Batch();
  const gold = new Batch();
  const step = 0.6;
  const hw = HALF_WIDTH + 0.45;
  const pos: number[] = [], col: number[] = [];
  const c1 = new THREE.Color(PAL.cobble), c2 = new THREE.Color(0x87847f), c3 = new THREE.Color(0xa8a49c);
  const pushQuad = (a: THREE.Vector3, bb: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color) => {
    for (const v of [a, bb, c, a, c, d]) { pos.push(v.x, v.y, v.z); col.push(color.r, color.g, color.b); }
  };
  const start = -6;
  for (let s = start; s < PATH_LEN; s += step) {
    const s2 = Math.min(PATH_LEN + 0.2, s + step);
    const a = pointAt(s, hw), bp = pointAt(s, -hw), c = pointAt(s2, -hw), d = pointAt(s2, hw);
    // sokak taşı şeritleri
    const row = Math.floor(s / step);
    for (let k = 0; k < 4; k++) {
      const f0 = k / 4, f1 = (k + 1) / 4;
      const L0 = V(a.x + (bp.x - a.x) * f0, 0, a.z + (bp.z - a.z) * f0);
      const L1 = V(a.x + (bp.x - a.x) * f1, 0, a.z + (bp.z - a.z) * f1);
      const R1 = V(d.x + (c.x - d.x) * f1, 0, d.z + (c.z - d.z) * f1);
      const R0 = V(d.x + (c.x - d.x) * f0, 0, d.z + (c.z - d.z) * f0);
      const pick = (row * 7 + k * 3 + (row % 2)) % 5;
      const color = (pick === 0 ? c2 : pick === 1 ? c3 : c1).clone().multiplyScalar(0.92 + rnd() * 0.12);
      pushQuad(L0, R0, R1, L1, color);
    }
    // yan duvarlar
    const side = new THREE.Color(PAL.stoneDark);
    pushQuad(V(a.x, 0, a.z), V(d.x, 0, d.z), V(d.x, -1.4, d.z), V(a.x, -1.4, a.z), side);
    pushQuad(V(bp.x, -1.4, bp.z), V(c.x, -1.4, c.z), V(c.x, 0, c.z), V(bp.x, 0, bp.z), side);
  }
  const deck = new THREE.BufferGeometry();
  deck.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  deck.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  deck.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deck, M.deck);
  deckMesh.receiveShadow = true;
  parent.add(deckMesh);

  // korkuluklar (alçak taş duvar) ve fenerler
  const segLen = 1.3;
  for (let s = start; s < PATH_LEN - 1.5; s += segLen) {
    const t = tangentAt(s + segLen / 2);
    const ang = Math.atan2(t.x, t.z);
    for (const side of [1, -1]) {
      const p = pointAt(s + segLen / 2, side * (hw - 0.18));
      b.add(jbox(0.42, 0.7, segLen + 0.05, 0.1), M.stone, V(p.x, 0.35, p.z), ang);
      b.add(jbox(0.55, 0.14, segLen + 0.08, 0.05), M.stoneLight, V(p.x, 0.75, p.z), ang);
    }
  }
  // sütun başlıkları, fenerler ve sancaklar
  let k = 0;
  for (let s = 4; s < PATH_LEN - 6; s += 7.5, k++) {
    const side = k % 2 ? 1 : -1;
    const p = pointAt(s, side * (hw - 0.1));
    b.add(jbox(0.75, 1.5, 0.75, 0.1), M.stoneLight, V(p.x, 0.75, p.z));
    b.add(jbox(0.5, 0.45, 0.5, 0.05), M.lamp, V(p.x, 1.75, p.z));
    b.add(new THREE.ConeGeometry(0.45, 0.5, 4), M.copper, V(p.x, 2.2, p.z), Math.PI / 4);
    if (k % 3 === 1) {
      const t = tangentAt(s);
      const ang = Math.atan2(t.x, t.z);
      const n = normalAt(s);
      const q = { x: p.x + n.x * side * 0.6, z: p.z + n.z * side * 0.6 };
      b.add(jbox(0.12, 3.6, 0.12, 0), M.wood, V(q.x, 1.8, q.z));
      b.add(new THREE.PlaneGeometry(1.0, 2.0), M.red, V(q.x - n.x * side * 0.05, 2.3, q.z - n.z * side * 0.05), ang + Math.PI / 2);
      b.add(new THREE.BoxGeometry(0.5, 0.5, 0.03), M.gold, V(q.x - n.x * side * 0.1, 2.6, q.z - n.z * side * 0.1), ang + Math.PI / 2, new THREE.Euler(0, ang + Math.PI / 2, Math.PI / 4));
    }
  }
  // ayaklar ve kemerler
  for (let s = 3; s < PATH_LEN - 2; s += 9) {
    const p = pointAt(s);
    const t = tangentAt(s);
    const ang = Math.atan2(t.x, t.z);
    b.add(jbox(hw * 2 - 0.4, 34, 2.2, 0.03), M.stone, V(p.x, -18.4, p.z), ang);
    b.add(jbox(hw * 2 + 0.3, 1.2, 2.8, 0.05), M.stoneLight, V(p.x, -1.4, p.z), ang);
    // iki ayak arası kemer
    const pm = pointAt(s + 4.5);
    const tm = tangentAt(s + 4.5);
    const angm = Math.atan2(tm.x, tm.z);
    const arch = new THREE.TorusGeometry(3.6, 0.55, 5, 12, Math.PI);
    for (const side of [1, -1]) {
      const n = normalAt(s + 4.5);
      b.add(arch, M.stoneDark, V(pm.x + n.x * side * (hw - 0.6), -4.6, pm.z + n.z * side * (hw - 0.6)), 0, new THREE.Euler(0, angm + Math.PI / 2, 0));
    }
  }
  // ankraj taşları (altın işaretli altıgen)
  for (const a of ANCHORS) {
    b.add(new THREE.CylinderGeometry(1.25, 1.35, 0.12, 6), M.stoneLight, V(a.pos.x, 0.03, a.pos.z));
    gold.add(new THREE.TorusGeometry(1.05, 0.07, 4, 6), M.gold, V(a.pos.x, 0.1, a.pos.z), 0, new THREE.Euler(Math.PI / 2, 0, Math.PI / 6));
    gold.add(jbox(0.45, 0.45, 0.45, 0.05), M.gold, V(a.pos.x, 0.25, a.pos.z), 0, new THREE.Euler(0, Math.PI / 4, 0));
  }
  // makara direkleri (zincirin köprüdeki dayanak noktası)
  for (const slot of [0, 1] as Slot[]) {
    const p = PULLEY[slot];
    b.add(jbox(0.6, 1.6, 0.6, 0.08), M.stoneDark, V(p.x, 0.8, p.z));
    b.add(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 10), M.iron, V(p.x, 1.7, p.z), 0, new THREE.Euler(Math.PI / 2, 0, 0));
  }
  b.build(parent);
  const marks = new THREE.Group();
  gold.build(marks);
  parent.add(marks);
  return marks;
}

// ---------------------------------------------------------------------------
// Kayalıklar, dağlar, ağaçlar

function rock(b: Batch, x: number, y: number, z: number, s: number, material = M.rock) {
  const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const h = Math.sin(vx * 5.1 + vy * 3.7 + vz * 4.3 + x) * 0.18;
    p.setXYZ(i, vx * (1 + h), vy * (1 + h), vz * (1 + h));
  }
  g.computeVertexNormals();
  b.add(g, material, V(x, y, z), rnd() * 6, undefined, V(s * (0.8 + rnd() * 0.5), s * (0.8 + rnd() * 0.6), s * (0.8 + rnd() * 0.5)));
}

export function tree(b: Batch, x: number, y: number, z: number, s = 1) {
  b.add(jbox(0.25 * s, 1.6 * s, 0.25 * s, 0.1), M.wood, V(x, y + 0.8 * s, z));
  for (let i = 0; i < 4; i++) {
    const g = new THREE.IcosahedronGeometry(0.9 * s * (0.7 + rnd() * 0.5), 0);
    b.add(g, M.leaf, V(x + (rnd() - 0.5) * 1.4 * s, y + (1.6 + rnd() * 1.0) * s, z + (rnd() - 0.5) * 1.4 * s), rnd() * 3);
  }
}

export function buildLandscape(parent: THREE.Object3D) {
  const b = new Batch();
  // manastırın oturduğu kaya kütlesi
  for (let i = 0; i < 22; i++) rock(b, (rnd() - 0.5) * 40, -10 - rnd() * 20, -14 + (rnd() - 0.5) * 20, 5 + rnd() * 4);
  b.add(jbox(40, 4, 26, 0.04), M.stoneDark, V(0, -2.2, -10));
  // yuva terasları
  for (const slot of [0, 1] as Slot[]) {
    const p = SLOT_POS[slot];
    b.add(jbox(8, 3, 8, 0.05), M.stoneDark, V(p.x, -1.6, p.z));
    b.add(jbox(8.4, 0.3, 8.4, 0.03), M.stoneLight, V(p.x, -0.1, p.z));
    for (let i = 0; i < 6; i++) rock(b, p.x + (rnd() - 0.5) * 8, -6 - rnd() * 10, p.z + (rnd() - 0.5) * 6, 3 + rnd() * 3);
  }
  // köprü başındaki küçük meydan
  b.add(jbox(12, 0.6, 5, 0.03), M.stoneLight, V(0, -0.28, 1.2));
  // düşman tarafındaki uçurum kapısı
  const sp = pointAt(-5);
  for (let i = 0; i < 12; i++) rock(b, sp.x + (rnd() - 0.5) * 24, -9 - rnd() * 14, sp.z + 7 + (rnd() - 0.5) * 10, 4 + rnd() * 4);
  b.add(jbox(4, 7, 1.6, 0.06), M.stoneDark, V(sp.x - 4, 3.5, sp.z));
  b.add(jbox(4, 7, 1.6, 0.06), M.stoneDark, V(sp.x + 4, 3.5, sp.z));
  b.add(jbox(12, 2, 1.8, 0.06), M.stone, V(sp.x, 7.6, sp.z));
  // köprü kenarı kayalıkları ve kırmızı ağaçlar
  // uçurumdan yükselen ince kaya sütunları (köprüden uzakta)
  for (let s = 10; s < PATH_LEN - 10; s += 9) {
    for (const side of [1, -1]) {
      if (rnd() < 0.5) continue;
      const p = pointAt(s, side * (13 + rnd() * 14));
      const top = -5 - rnd() * 6;
      b.add(jbox(3.5 + rnd() * 2, 30, 3.5 + rnd() * 2, 0.08), M.rock, V(p.x, top - 15.5, p.z), rnd() * 3);
      rock(b, p.x, top - 0.6, p.z, 2.2);
      if (rnd() < 0.7) tree(b, p.x, top + 0.6, p.z, 1.1);
    }
  }
  for (const [x, z] of [[-17, -2], [16, -4], [-14, 8], [15, 7], [-6, -24], [9, -22], [-20, -14], [20, -16]]) tree(b, x, -0.4, z, 1.3 + rnd() * 0.5);
  // uzak dağlar
  for (let i = 0; i < 22; i++) {
    const a = -Math.PI * 0.95 + (i / 21) * Math.PI * 1.9;
    const r = 150 + rnd() * 90;
    const x = Math.sin(a) * r, z = -Math.cos(a) * r * 0.8 - 20;
    const h = 50 + rnd() * 70, w = 30 + rnd() * 30;
    b.add(new THREE.ConeGeometry(w, h, 5 + Math.floor(rnd() * 3)), M.rock, V(x, h / 2 - 40, z), rnd() * 3);
    b.add(new THREE.ConeGeometry(w * 0.36, h * 0.36, 5), M.snow, V(x, h - 40 - h * 0.18 + 0.5, z), rnd() * 3);
  }
  b.build(parent, false);
}

// ---------------------------------------------------------------------------
// Manastır (dönüşümde ayağa kalkan gövde)

export interface MonasteryParts { body: THREE.Group; head: THREE.Group; furnaceLight: THREE.PointLight; legs: THREE.Group; eyes: THREE.MeshStandardMaterial }

export function buildMonastery(parent: THREE.Object3D): MonasteryParts {
  const body = new THREE.Group();
  const b = new Batch();
  // ana gövde
  b.add(jbox(16, 13, 11, 0.03), M.stone, V(0, 6.5, -9));
  b.add(jbox(17, 1, 12, 0.03), M.stoneLight, V(0, 13.3, -9));
  for (let i = 0; i < 6; i++) b.add(jbox(16.3, 0.18, 11.3, 0.02), M.stoneDark, V(0, 1.5 + i * 2, -9));
  // çatılar
  const roof = new THREE.CylinderGeometry(0.01, 6.5, 4, 4, 1);
  b.add(roof, M.copper, V(-5.5, 15.5, -9), Math.PI / 4, undefined, V(0.8, 1, 1.4));
  b.add(roof, M.copper, V(5.5, 15.5, -9), Math.PI / 4, undefined, V(0.8, 1, 1.4));
  // kubbe kasnağı ve kubbe
  b.add(new THREE.CylinderGeometry(4.6, 5, 3.4, 12), M.stoneLight, V(0, 15.5, -9.5));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.add(jbox(0.7, 1.6, 0.3, 0), M.window, V(Math.sin(a) * 4.75, 15.5, -9.5 + Math.cos(a) * 4.75), a);
  }
  b.add(new THREE.SphereGeometry(4.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.copper, V(0, 17.1, -9.5));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(new THREE.TorusGeometry(4.95, 0.1, 3, 14, Math.PI / 2), M.gold, V(0, 17.1, -9.5), 0, new THREE.Euler(0, a, Math.PI / 2));
  }
  // yan kuleler ve sivri tepeler
  for (const x of [-8.6, 8.6]) {
    b.add(jbox(3, 16, 3, 0.05), M.stoneLight, V(x, 8, -4));
    b.add(new THREE.ConeGeometry(2.2, 5, 4), M.copper, V(x, 18.5, -4), Math.PI / 4);
    b.add(new THREE.SphereGeometry(0.35, 6, 5), M.gold, V(x, 21.2, -4));
    for (let y = 4; y < 15; y += 3.5) b.add(jbox(0.6, 1.3, 0.2, 0), M.window, V(x, y, -2.45));
  }
  // cephe: kapı kemeri (alt), göğüs fırını (üst), heykeller
  b.add(jbox(6.5, 7, 1.4, 0.04), M.stoneLight, V(0, 3.5, -3.2));
  b.add(new THREE.TorusGeometry(2.3, 0.45, 5, 10, Math.PI), M.stoneLight, V(0, 4.3, -2.5));
  b.add(jbox(4.2, 4.3, 0.4, 0), M.dark, V(0, 2.15, -2.6));
  for (let i = -3; i <= 3; i++) b.add(jbox(0.16, 4.2, 0.16, 0), M.iron, V(i * 0.6, 2.1, -2.35));
  for (let j = 0; j < 5; j++) b.add(jbox(4.2, 0.14, 0.16, 0), M.iron, V(0, 0.5 + j * 0.85, -2.35));
  b.add(jbox(3.6, 3.2, 0.3, 0), M.window, V(0, 1.9, -2.75));
  // fırın (göğüs)
  b.add(new THREE.TorusGeometry(2.6, 0.55, 5, 12, Math.PI), M.stoneLight, V(0, 9.2, -3.2));
  b.add(jbox(5.4, 2.6, 0.6, 0.02), M.furnace, V(0, 8.1, -3.35));
  b.add(new THREE.CircleGeometry(2.4, 12, 0, Math.PI), M.furnace, V(0, 9.2, -3.3));
  for (let i = -3; i <= 3; i++) b.add(jbox(0.18, 3.8, 0.2, 0), M.iron, V(i * 0.68, 8.6, -3.05));
  b.add(jbox(6, 0.5, 1.2, 0.04), M.gold, V(0, 6.65, -3));
  // keşiş heykelleri nişlerde
  for (const x of [-5, 5]) {
    b.add(jbox(2.6, 6, 1, 0.03), M.stoneDark, V(x, 9, -3.6));
    b.add(new THREE.TorusGeometry(1.3, 0.12, 3, 10, Math.PI), M.gold, V(x, 12, -3.05));
    b.add(new THREE.CylinderGeometry(0.55, 1.0, 4.2, 7), M.stoneLight, V(x, 8.6, -3.1));
    b.add(new THREE.ConeGeometry(0.75, 1.5, 7), M.stoneLight, V(x, 11.1, -3.1));
  }
  // sancaklar
  for (const x of [-2.9, 2.9]) {
    b.add(new THREE.PlaneGeometry(1.2, 3.2), M.red, V(x, 5.2, -2.45));
    b.add(new THREE.BoxGeometry(0.55, 0.55, 0.04), M.gold, V(x, 5.6, -2.42), 0, new THREE.Euler(0, 0, Math.PI / 4));
  }
  // yuvalara uzanan kemerli kanatlar
  for (const side of [-1, 1]) {
    b.add(jbox(5, 5, 3, 0.04), M.stone, V(side * 10.5, 2.5, -4.5));
    b.add(new THREE.CylinderGeometry(0.01, 3.3, 2, 4), M.copper, V(side * 10.5, 6, -4.5), Math.PI / 4, undefined, V(1.4, 1, 0.8));
    for (let i = 0; i < 2; i++) b.add(new THREE.TorusGeometry(0.9, 0.22, 4, 8, Math.PI), M.stoneLight, V(side * (9.4 + i * 2.2), 2.2, -2.95));
  }
  // arka ek binalar
  b.add(jbox(10, 9, 8, 0.04), M.stoneDark, V(-4, 4.5, -19));
  b.add(new THREE.CylinderGeometry(0.01, 6, 3, 4), M.copper, V(-4, 10.5, -19), Math.PI / 4);
  b.add(jbox(7, 12, 7, 0.04), M.stone, V(7, 6, -18));
  b.add(new THREE.ConeGeometry(4.6, 5, 4), M.copper, V(7, 14.5, -18), Math.PI / 4);
  b.build(body);

  // kubbedeki haç
  const cross = new THREE.Group();
  const cb = new Batch();
  cb.add(jbox(0.3, 2.6, 0.3, 0), M.gold, V(0, 1.3, 0));
  cb.add(jbox(1.5, 0.3, 0.3, 0), M.gold, V(0, 1.8, 0));
  cb.add(new THREE.TorusGeometry(0.55, 0.08, 4, 12), M.gold, V(0, 1.8, 0));
  cb.build(cross);
  cross.position.set(0, 21.8, -9.5);
  body.add(cross);

  const furnaceLight = new THREE.PointLight(0xff8a30, 60, 26, 1.6);
  furnaceLight.position.set(0, 8.6, -1.5);
  body.add(furnaceLight);
  const gateLight = new THREE.PointLight(0xffa050, 18, 12, 1.8);
  gateLight.position.set(0, 2, -1.2);
  body.add(gateLight);

  // uyuyan devin gözleri: kubbe kasnağının önünde iki koyu yarık; açılışta bir an aralanır
  const eyes = new THREE.MeshStandardMaterial({ color: 0x1a0d05, emissive: 0xffa53a, emissiveIntensity: 0 });
  const eyeGroup = new THREE.Group();
  eyeGroup.name = 'eyeGroup';
  eyeGroup.visible = false;
  for (const side of [-1, 1]) {
    // taş kaş + kapak gibi açılan parlak yarık
    const brow = new THREE.Mesh(jbox(2.6, 0.5, 0.7, 0.05), M.stoneDark);
    brow.position.set(side * 1.7, 16.75, -4.35);
    brow.rotation.z = side * -0.2;
    eyeGroup.add(brow);
    const eye = new THREE.Mesh(jbox(2.1, 0.7, 0.4, 0), eyes);
    eye.position.set(side * 1.7, 16.05, -4.35);
    eye.rotation.z = side * -0.2;
    eye.name = 'eyeSlit';
    eyeGroup.add(eye);
  }
  body.add(eyeGroup);
  const eyeLight = new THREE.PointLight(0xffc070, 0, 14, 1.5);
  eyeLight.position.set(0, 16, -2.5);
  eyeLight.name = 'eyeLight';
  body.add(eyeLight);

  // devin başı: kubbenin içinde gizli, dönüşümde yükselir
  const head = new THREE.Group();
  const hb = new Batch();
  hb.add(jbox(4.4, 4.2, 4.0, 0.06), M.stoneLight, V(0, 2.1, 0));
  hb.add(jbox(4.8, 0.8, 4.4, 0.05), M.stone, V(0, 4.3, 0));
  hb.add(jbox(1.0, 0.45, 0.2, 0), M.eye, V(-1.0, 2.6, 2.02));
  hb.add(jbox(1.0, 0.45, 0.2, 0), M.eye, V(1.0, 2.6, 2.02));
  hb.add(jbox(0.7, 1.6, 0.5, 0.05), M.stone, V(0, 1.6, 2.1));
  hb.build(head);
  head.position.set(0, 13.5, -7.5);
  head.visible = false;
  body.add(head);

  // bacaklar: dönüşümde kayalıktan çıkar
  const legs = new THREE.Group();
  const lb = new Batch();
  for (const x of [-5, 5]) {
    for (let i = 0; i < 4; i++) lb.add(jbox(4.2 - i * 0.2, 2.6, 4.2 - i * 0.2, 0.08), i % 2 ? M.stone : M.stoneDark, V(x, -1.4 - i * 2.6, -9));
    lb.add(jbox(4.6, 0.5, 4.6, 0.05), M.copper, V(x, -0.1, -9));
  }
  lb.build(legs);
  legs.visible = false;
  body.add(legs);

  parent.add(body);
  return { body, head, furnaceLight, legs, eyes };
}

// ---------------------------------------------------------------------------
// Yuva yapıları

export interface SlotView {
  root: THREE.Group; // yuvadaki yapı (kule gövdesi = devin üst kolu)
  kind: Kind;
  bell?: THREE.Group; // çan (pivot tepede)
  drum?: THREE.Object3D;
  gear?: THREE.Object3D;
  shoulder: THREE.Vector3; // yerel: kol buradan uzanır
  rest: THREE.Vector3; // yerel: çanın/kancanın dinlenme noktası
}

export function makeBell(scale = 1): THREE.Group {
  const pts: THREE.Vector2[] = [];
  const prof = [[0.0, 0], [0.35, 0.02], [0.5, -0.15], [0.56, -0.55], [0.62, -0.95], [0.78, -1.3], [0.92, -1.48], [0.9, -1.58], [0.7, -1.5], [0.0, -1.5]];
  for (const [x, y] of prof) pts.push(new THREE.Vector2(x * scale, y * scale));
  const geo = new THREE.LatheGeometry(pts, 18);
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(geo, M.bronze);
  mesh.castShadow = true;
  g.add(mesh);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.88 * scale, 0.06 * scale, 5, 18), M.gold);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = -1.5 * scale;
  g.add(lip);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.55 * scale, 0.04 * scale, 4, 16), M.gold);
  band.rotation.x = Math.PI / 2;
  band.position.y = -0.55 * scale;
  g.add(band);
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.2 * scale, 0.07 * scale, 5, 10), M.iron);
  crown.position.y = 0.1 * scale;
  g.add(crown);
  return g;
}

export function buildSlot(kind: Kind, slot: Slot): SlotView {
  const root = new THREE.Group();
  const p = SLOT_POS[slot];
  root.position.set(p.x, 0, p.z);
  const b = new Batch();
  const face = slot === 0 ? 1 : -1; // köprüye bakan yön (x)
  if (kind === 'bell') {
    b.add(jbox(4.2, 8, 4.2, 0.04), M.stone, V(0, 4, 0));
    b.add(jbox(4.6, 0.5, 4.6, 0.03), M.stoneLight, V(0, 8.1, 0));
    for (const [x, z] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) b.add(jbox(0.7, 3.8, 0.7, 0.06), M.stoneLight, V(x, 10.2, z));
    for (const r of [0, Math.PI / 2]) b.add(new THREE.TorusGeometry(1.7, 0.18, 4, 10, Math.PI), M.stoneLight, V(0, 11.2, 0), 0, new THREE.Euler(0, r, 0));
    b.add(jbox(4.8, 0.6, 4.8, 0.03), M.stoneLight, V(0, 12.4, 0));
    b.add(new THREE.ConeGeometry(3.4, 3.6, 4), M.copper, V(0, 14.5, 0), Math.PI / 4);
    b.add(new THREE.SphereGeometry(0.3, 6, 5), M.gold, V(0, 16.5, 0));
    b.add(jbox(0.18, 1.4, 0.18, 0), M.gold, V(0, 17.2, 0));
    b.add(jbox(0.8, 0.18, 0.18, 0), M.gold, V(0, 17.4, 0));
    b.add(new THREE.TorusGeometry(0.75, 0.12, 4, 12), M.gold, V(face * 2.15, 10.6, 0), Math.PI / 2);
    b.add(new THREE.PlaneGeometry(1.3, 3.6), M.red, V(face * 2.13, 4.6, 0), face * Math.PI / 2);
    b.add(new THREE.BoxGeometry(0.6, 0.6, 0.04), M.gold, V(face * 2.15, 5.2, 0), 0, new THREE.Euler(0, face * Math.PI / 2, Math.PI / 4));
    for (let y = 2.5; y < 7; y += 2.2) b.add(jbox(0.2, 1.0, 0.6, 0), M.window, V(face * 2.12, y, 0));
    b.add(jbox(0.25, 0.25, 4.2, 0), M.wood, V(0, 11.6, 0));
  } else {
    b.add(jbox(4.4, 5.2, 4.4, 0.04), M.stone, V(0, 2.6, 0));
    b.add(jbox(4.8, 0.45, 4.8, 0.03), M.stoneLight, V(0, 5.35, 0));
    for (const [x, z] of [[-1.9, -1.7], [1.9, -1.7], [-1.9, 1.7], [1.9, 1.7]]) b.add(jbox(0.45, 4.6, 0.45, 0.06), M.wood, V(x, 7.8, z));
    b.add(jbox(4.6, 0.4, 0.5, 0.05), M.wood, V(0, 10.1, -1.7));
    b.add(jbox(4.6, 0.4, 0.5, 0.05), M.wood, V(0, 10.1, 1.7));
    b.add(new THREE.CylinderGeometry(0.01, 3.6, 2.2, 4), M.copper, V(0, 11.4, 0), Math.PI / 4, undefined, V(1.1, 1, 1));
    b.add(new THREE.PlaneGeometry(1.3, 3.0), M.red, V(face * 2.23, 2.8, 0), face * Math.PI / 2);
    b.add(new THREE.BoxGeometry(0.6, 0.6, 0.04), M.gold, V(face * 2.25, 3.2, 0), 0, new THREE.Euler(0, face * Math.PI / 2, Math.PI / 4));
  }
  b.build(root);

  const view: SlotView = { root, kind, shoulder: V(0, kind === 'bell' ? 12.6 : 10.4, 0), rest: V(0, 11.4, 0) };
  if (kind === 'bell') {
    const bell = makeBell(1.15);
    bell.position.set(0, 11.5, 0);
    root.add(bell);
    view.bell = bell;
  } else {
    const drum = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 12), M.wood);
    cyl.rotation.x = Math.PI / 2;
    cyl.castShadow = true;
    drum.add(cyl);
    for (let i = -4; i <= 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.1, 4, 14), M.iron);
      ring.position.z = i * 0.28;
      drum.add(ring);
    }
    for (const z of [-1.35, 1.35]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.18, 12), M.gold);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = z;
      drum.add(cap);
    }
    drum.position.set(0, 7.4, 0);
    drum.rotation.y = Math.PI / 2;
    root.add(drum);
    view.drum = drum;
    const gear = new THREE.Group();
    gear.add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 14), M.gold));
    for (let i = 0; i < 12; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.5), M.gold);
      const a = (i / 12) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * 1.65, 0, Math.sin(a) * 1.65);
      tooth.rotation.y = -a;
      gear.add(tooth);
    }
    gear.rotation.x = Math.PI / 2;
    gear.position.set(0, 7.4, -2.1);
    root.add(gear);
    view.gear = gear;
    view.rest = V(face * 1.3, 7.4, 0);
  }
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return view;
}

/** Boş yuva: altın işaretli taş ve yerleştirme halkası. */
export function buildSlotMarker(slot: Slot): THREE.Group {
  const g = new THREE.Group();
  const p = SLOT_POS[slot];
  g.position.set(p.x, 0.1, p.z);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.3, 0.15, 6), M.stoneLight);
  g.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.12, 4, 6), M.gold);
  ring.rotation.x = Math.PI / 2;
  ring.rotation.z = Math.PI / 6;
  ring.position.y = 0.12;
  g.add(ring);
  return g;
}

// ---------------------------------------------------------------------------
// Düşmanlar

export interface EnemyView { root: THREE.Group; body: THREE.Group; shield?: THREE.Object3D; stars: THREE.Group; stun: THREE.Mesh; highlight: THREE.Mesh; weapon?: THREE.Object3D }

const crossGeo = (s: number) => {
  const b = new Batch();
  b.add(new THREE.BoxGeometry(0.12 * s, 0.5 * s, 0.03), M.gold);
  b.add(new THREE.BoxGeometry(0.34 * s, 0.12 * s, 0.03), M.gold, V(0, 0.08 * s, 0));
  return b;
};

export function buildEnemy(kind: 'runner' | 'guard' | 'knight'): EnemyView {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const s = kind === 'runner' ? 0.85 : kind === 'guard' ? 1.05 : 1.9;
  const b = new Batch();
  b.add(new THREE.ConeGeometry(0.42 * s, 1.15 * s, 7), M.cloak, V(0, 0.58 * s, 0));
  b.add(new THREE.CylinderGeometry(0.22 * s, 0.3 * s, 0.6 * s, 7), M.steel, V(0, 1.15 * s, 0));
  b.add(new THREE.SphereGeometry(0.2 * s, 8, 6), M.steel, V(0, 1.55 * s, 0));
  b.add(jbox(0.42 * s, 0.07 * s, 0.1 * s, 0), M.dark, V(0, 1.56 * s, 0.17 * s));
  b.add(new THREE.BoxGeometry(0.08 * s, 0.4 * s, 0.03), M.red, V(0, 1.12 * s, 0.24 * s));
  b.add(new THREE.BoxGeometry(0.28 * s, 0.08 * s, 0.03), M.red, V(0, 1.2 * s, 0.24 * s));
  // pelerin
  b.add(new THREE.PlaneGeometry(0.7 * s, 1.0 * s), kind === 'knight' ? M.red : M.cloak, V(0, 0.95 * s, -0.3 * s), 0, new THREE.Euler(0.2, 0, 0));
  if (kind === 'runner') {
    b.add(new THREE.CylinderGeometry(0.03, 0.03, 1.9 * s, 4), M.wood, V(0.32 * s, 1.0 * s, 0.1), 0, new THREE.Euler(0.3, 0, 0));
    b.add(new THREE.ConeGeometry(0.07, 0.25, 4), M.steel, V(0.32 * s, 1.95 * s, 0.38 * s), 0, new THREE.Euler(0.3, 0, 0));
  }
  if (kind === 'knight') {
    b.add(new THREE.ConeGeometry(0.12 * s, 0.35 * s, 4), M.gold, V(0, 1.82 * s, 0));
    b.add(jbox(0.9 * s, 0.22 * s, 0.4 * s, 0.05), M.steel, V(0, 1.38 * s, 0));
  }
  b.build(body);

  const view: EnemyView = { root, body, stars: new THREE.Group(), stun: null as any, highlight: null as any };
  if (kind !== 'runner') {
    const shield = new THREE.Group();
    const sb = new Batch();
    const w = kind === 'knight' ? 1.0 : 0.75, h = kind === 'knight' ? 1.25 : 0.95;
    sb.add(jbox(w * s, h * s, 0.1 * s, 0.02), M.cloak);
    sb.add(new THREE.TorusGeometry(0.28 * s, 0.035 * s, 4, 12), M.gold, V(0, 0.05 * s, 0.06 * s));
    const cg = crossGeo(s);
    for (const [m, geos] of cg.parts) for (const gg of geos) { gg.translate(0, 0, 0.07 * s); sb.add(gg, m); }
    sb.add(jbox(w * s + 0.06, 0.06 * s, 0.12 * s, 0), M.red, V(0, h * s / 2, 0));
    sb.build(shield);
    shield.position.set(0.05 * s, 0.95 * s, 0.4 * s);
    root.add(shield);
    view.shield = shield;
  }
  if (kind === 'knight') {
    const sword = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 1.3 * s, 0.03 * s), M.steel);
    blade.position.y = 0.75 * s;
    sword.add(blade);
    const guardBar = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 0.06 * s, 0.06 * s), M.gold);
    guardBar.position.y = 0.1 * s;
    sword.add(guardBar);
    sword.position.set(0.5 * s, 1.0 * s, 0.1 * s);
    root.add(sword);
    view.weapon = sword;
  }
  // sendeleme yıldızları
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.12 * Math.max(1, s * 0.8)), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    view.stars.add(st);
  }
  view.stars.position.y = 2.0 * s;
  view.stars.visible = false;
  root.add(view.stars);
  // rezonans sersemleme halkası
  view.stun = new THREE.Mesh(new THREE.TorusGeometry(0.55 * s, 0.06, 4, 16), new THREE.MeshBasicMaterial({ color: 0x9fe8ff }));
  view.stun.rotation.x = Math.PI / 2;
  view.stun.position.y = 1.9 * s;
  view.stun.visible = false;
  root.add(view.stun);
  // hedef çerçevesi (yerde)
  view.highlight = new THREE.Mesh(new THREE.RingGeometry(0.7 * s, 0.9 * s, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  view.highlight.rotation.x = -Math.PI / 2;
  view.highlight.position.y = 0.06;
  view.highlight.visible = false;
  root.add(view.highlight);
  // okunabilirlik için koyu zemin gölgesi
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5 * s, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.04;
  root.add(disc);
  root.traverse(o => { if ((o as THREE.Mesh).isMesh && o !== disc) o.castShadow = true; });
  return view;
}

// ---------------------------------------------------------------------------
// Dev elleri (köprüye dayanan taş eller)

export function buildHand(): THREE.Group {
  const g = new THREE.Group();
  const b = new Batch();
  b.add(jbox(3.0, 2.0, 2.6, 0.1), M.stone, V(0, 0, 0));
  for (let i = 0; i < 4; i++) b.add(jbox(0.6, 1.8, 0.7, 0.12), M.stoneLight, V(-1.0 + i * 0.66, 1.2, 1.0));
  b.add(jbox(0.7, 1.4, 0.8, 0.12), M.stoneLight, V(1.6, 0.4, -0.4));
  b.add(jbox(3.2, 0.4, 2.8, 0.05), M.copper, V(0, -1.0, 0));
  b.build(g);
  return g;
}

/** Kol parçası: taş blok + bakır kaplama. */
export function armSegment(len: number, thick: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Batch();
  b.add(jbox(thick, thick, len, 0.08), M.stone, V(0, 0, 0));
  b.add(jbox(thick * 1.08, thick * 0.35, len * 0.6, 0.05), M.copper, V(0, thick * 0.5, 0));
  b.add(jbox(thick * 1.12, thick * 1.12, 0.25, 0.03), M.gold, V(0, 0, len * 0.45));
  b.build(g);
  return g;
}
