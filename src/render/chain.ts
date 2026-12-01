// Zincir halkaları: boşta sarkar, gerilince düzleşir, rezonansta titreşim halkalar boyunca ilerler.
import * as THREE from 'three';
import { M } from './builders';

const LINK = 0.3;
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const base = new THREE.Color(0x4a4c55);
const glow = new THREE.Color(0xffe39a);
const dim = new THREE.Color(0x26272c);
const goldC = new THREE.Color(0xd9a845);

export interface ChainStyle {
  vibFront?: number; // titreşim cephesi (zincir başından metre)
  vibAmp?: number;
  ttlFrac?: number; // gerili zincirde kalan süre oranı (0..1): sondan başa söner
  taut?: boolean;
  scale?: number;
}

export class ChainView {
  mesh: THREE.InstancedMesh;
  constructor(parent: THREE.Object3D, cap = 260) {
    const geo = new THREE.TorusGeometry(0.15, 0.05, 5, 10);
    geo.scale(1, 1.55, 1);
    this.mesh = new THREE.InstancedMesh(geo, M.iron.clone(), cap);
    (this.mesh.material as THREE.MeshStandardMaterial).color.set(0xffffff);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  hide() { this.mesh.count = 0; this.mesh.instanceMatrix.needsUpdate = true; }

  /** Polyline boyunca halkaları dizer. */
  setPath(pts: THREE.Vector3[], style: ChainStyle = {}, time = 0) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const len = cum[cum.length - 1];
    const cap = this.mesh.instanceMatrix.count;
    const sc = style.scale ?? 1;
    const n = Math.min(cap, Math.floor(len / (LINK * sc)));
    let seg = 0;
    const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const d = k * LINK * sc;
      while (seg < pts.length - 2 && cum[seg + 1] < d) seg++;
      const a = pts[seg], b = pts[seg + 1];
      const f = (d - cum[seg]) / Math.max(1e-4, cum[seg + 1] - cum[seg]);
      p.lerpVectors(a, b, f);
      t.subVectors(b, a).normalize();
      let colorMix = 0;
      if (style.vibFront !== undefined) {
        const dist = d - style.vibFront;
        const env = Math.exp(-(dist * dist) / 3.0);
        side.crossVectors(t, UP).normalize();
        const off = Math.sin(d * 3.2 - time * 30) * (style.vibAmp ?? 0.35) * env;
        p.addScaledVector(UP, off);
        p.addScaledVector(side, off * 0.5);
        colorMix = env;
        // geçtiği yer hafif parlak kalır
        if (dist < 0) colorMix = Math.max(colorMix, 0.25 * Math.exp(dist / 4));
      }
      tmpQ.setFromUnitVectors(Z, t);
      tmpQ2.setFromAxisAngle(Z, k % 2 ? Math.PI / 2 : 0);
      tmpQ.multiply(tmpQ2);
      tmpS.set(sc, sc, sc);
      tmpM.compose(p, tmpQ, tmpS);
      this.mesh.setMatrixAt(k, tmpM);
      const c = new THREE.Color().copy(style.taut ? goldC.clone().lerp(base, 0.55) : base);
      if (style.ttlFrac !== undefined && d / len > style.ttlFrac) c.copy(dim);
      c.lerp(glow, Math.min(1, colorMix));
      this.mesh.setColorAt(k, c);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** İki nokta arasında sarkan zincir eğrisi. */
export function catenary(a: THREE.Vector3, b: THREE.Vector3, sag: number, n = 24): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const p = new THREE.Vector3().lerpVectors(a, b, f);
    p.y -= sag * 4 * f * (1 - f);
    pts.push(p);
  }
  return pts;
}
