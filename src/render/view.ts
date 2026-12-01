// Three.js sahnesi: simülasyon durumunu okur, olaylara görsel tepki verir.
import * as THREE from 'three';
import { ANCHORS, BELL_AURA, C, L, PULLEY, SLOT_POS } from '../sim/config';
import { HALF_WIDTH, PATH_LEN, pointAt, tangentAt } from '../sim/path';
import { enemyPos } from '../sim/sim';
import type { Enemy, Game, GameEvent, Kind, Slot } from '../sim/types';
import {
  armSegment, buildBridge, buildEnemy, buildHand, buildLandscape, buildMonastery, buildSlot, buildSlotMarker,
  M, makeBell, type EnemyView, type MonasteryParts, type SlotView,
} from './builders';
import { ChainView, catenary } from './chain';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export type AimMode = 'bell' | 'winch';
export interface Aim {
  slot: Slot;
  mode: AimMode;
  x: number; z: number;
  snapped?: boolean; // gerili zincire yapıştı
  targetId?: number | null; // zincir hedefi (düşman)
  anchorId?: number | null;
  dragFrom?: { x: number; z: number } | null; // zincirle sürükleme başlangıcı
  color?: number;
  label?: string;
}

interface ArmVis {
  segs: THREE.Group[];
  ext: number;
  hand: THREE.Vector3;
  hover: THREE.Vector3; // kolun son nişan noktası
  strike: { t: number; x: number; z: number; impact: number } | null;
  hook: THREE.Group;
  shot: { id: number; t: number; dur: number } | null; // zincir atışı (kule ya da kol)
}

interface Label { el: HTMLDivElement; pos: THREE.Vector3; t: number; dur: number; follow?: number; rise: number }
interface Particle { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; g: number }
interface Ring { m: THREE.Mesh; t: number; dur: number; r0: number; r1: number; o: number }
interface Falling { o: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; t: number }

export class GameView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  root = new THREE.Group();
  mon!: MonasteryParts;
  slots: (SlotView | null)[] = [null, null];
  markers: THREE.Group[] = [];
  enemies = new Map<number, { v: EnemyView; kind: string; prevS: number; walk: number }>();
  chains: ChainView[];
  arms: ArmVis[];
  gripHands: THREE.Group[] = [];
  labelsEl: HTMLDivElement;
  labels: Label[] = [];
  particles: Particle[] = [];
  pPoints: THREE.Points;
  rings: Ring[] = [];
  falling: Falling[] = [];
  aims: Aim[] = [];
  shake = 0;
  shakeScale = 1;
  time = 0;
  camPos = V(0, 40, 62);
  camTarget = V(0, 0, 20);
  hoverEnemy: number | null = null;
  // kapsama alanları
  bellAura: THREE.Mesh[] = [];
  winchZone: THREE.Mesh[] = [];
  openLabels: HTMLDivElement[] = [];
  previewSlot: Slot | null = null;
  previewKind: Kind | null = null;
  ghosts: THREE.Group;
  reticle: THREE.Group;
  dragLine: ChainView;
  anchorGlows: THREE.Mesh[] = [];
  anchorMarks!: THREE.Group;
  hatchTex: THREE.Texture;
  layoutKey = '';
  lastPhase = '';
  dustTimer = 0;
  finalLock = 0;
  sun: THREE.DirectionalLight;
  /** Açılış sinematiği kamerayı ve devin gözlerini yönetir (null = oyun kamerası). */
  landing = 0; // başlıktan kurulum kamerasına yumuşak iniş süresi
  camOverride: { P: THREE.Vector3; T: THREE.Vector3; snap: boolean; eyes: number } | null = null;

  constructor(canvas: HTMLCanvasElement, labelsEl: HTMLDivElement) {
    this.labelsEl = labelsEl;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.6 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 900);

    this.scene.fog = new THREE.Fog(0xb7a3c4, 90, 330);
    this.scene.add(this.root);
    this.buildSky();
    const hemi = new THREE.HemisphereLight(0xd8c4ff, 0x3a3550, 1.15);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xffd2b0, 2.6);
    this.sun.position.set(-45, 70, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -50; sc.right = 50; sc.top = 60; sc.bottom = -45; sc.near = 10; sc.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.sun.target.position.set(0, 0, 25);
    this.scene.add(this.sun, this.sun.target);
    const rim = new THREE.DirectionalLight(0x9db6ff, 0.6);
    rim.position.set(40, 30, -60);
    this.scene.add(rim);

    buildLandscape(this.root);
    this.anchorMarks = buildBridge(this.root);
    this.mon = buildMonastery(this.root);
    this.buildMist();
    for (const s of [0, 1] as Slot[]) {
      const mk = buildSlotMarker(s);
      this.markers.push(mk);
      this.root.add(mk);
    }
    this.chains = [new ChainView(this.root), new ChainView(this.root)];
    this.dragLine = new ChainView(this.root, 60);
    this.arms = [0, 1].map(() => {
      const segs = [armSegment(1, 1.5), armSegment(1, 1.35), armSegment(1, 1.2)];
      segs.forEach(s => { s.visible = false; this.root.add(s); });
      const hook = new THREE.Group();
      const claw = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 5, 10, Math.PI * 1.4), M.iron);
      hook.add(claw);
      const fist = buildHand();
      fist.scale.setScalar(0.6);
      fist.position.y = 0.9;
      hook.add(fist);
      hook.visible = false;
      this.root.add(hook);
      return { segs, ext: 0, hand: V(0, 0, 0), hover: V(0, 5, 20), strike: null, hook, shot: null };
    });
    for (const side of [1, -1]) {
      const h = buildHand();
      h.visible = false;
      this.root.add(h);
      this.gripHands.push(h);
    }

    // parçacıklar
    const cap = 900;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    this.pPoints = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.45, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.pPoints.frustumCulled = false;
    this.root.add(this.pPoints);

    // taralı "AÇIK" dokusu
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const cx = cv.getContext('2d')!;
    cx.fillStyle = 'rgba(70,72,82,0.55)';
    cx.fillRect(0, 0, 64, 64);
    cx.strokeStyle = 'rgba(230,230,235,0.75)';
    cx.lineWidth = 7;
    for (let i = -64; i < 128; i += 22) { cx.beginPath(); cx.moveTo(i, 0); cx.lineTo(i + 64, 64); cx.stroke(); }
    this.hatchTex = new THREE.CanvasTexture(cv);
    this.hatchTex.wrapS = this.hatchTex.wrapT = THREE.RepeatWrapping;
    this.buildCoverage();

    this.ghosts = new THREE.Group();
    this.root.add(this.ghosts);
    this.reticle = this.buildReticle();
    this.root.add(this.reticle);
    for (const a of ANCHORS) {
      const m = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.75, 6), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.PI / 6;
      m.position.set(a.pos.x, 0.15, a.pos.z);
      this.root.add(m);
      this.anchorGlows.push(m);
    }
  }

  // -------------------------------------------------------------------------
  buildSky() {
    const geo = new THREE.SphereGeometry(600, 24, 12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){
        float h = vP.y;
        vec3 top = vec3(0.27,0.27,0.52);
        vec3 mid = vec3(0.70,0.52,0.74);
        vec3 hor = vec3(0.98,0.74,0.66);
        vec3 c = mix(hor, mid, smoothstep(0.0,0.25,h));
        c = mix(c, top, smoothstep(0.25,0.8,h));
        c = mix(c, vec3(0.62,0.56,0.72), smoothstep(0.0,-0.3,h));
        gl_FragColor = vec4(c,1.0); }`,
    });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  buildMist() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const cx = cv.getContext('2d')!;
    const grd = cx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grd;
    cx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, color: 0xe8dcf0 });
    for (let i = 0; i < 30; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      const s = 30 + Math.random() * 40;
      p.scale.set(s, s * 0.5, 1);
      p.rotation.x = -Math.PI / 2;
      p.position.set((Math.random() - 0.5) * 160, -12 - Math.random() * 16, -40 + Math.random() * 130);
      this.root.add(p);
    }
    // aşağıdaki sis tabanı
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0xbfaecb, fog: true }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -30;
    this.root.add(floor);
    // şelaleler
    const wf = new THREE.MeshBasicMaterial({ color: 0xf4f0ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z, h] of [[-20, 2, 24], [21, -2, 20], [-15, 60, 18]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(2.4, h), wf);
      w.position.set(x, -h / 2 - 1, z);
      w.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.root.add(w);
    }
  }

  buildCoverage() {
    for (const s of [0, 1] as Slot[]) {
      const a = BELL_AURA[s];
      const m = new THREE.Mesh(new THREE.CircleGeometry(C.bellTower.radius, 40), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.16, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(a.x, 0.07 + s * 0.01, a.z);
      m.visible = false;
      this.root.add(m);
      this.bellAura.push(m);
      // vinç kulesinin erişim bölgesi: köprü şeridi
      const pos: number[] = [], uv: number[] = [];
      const s0 = L - C.winchTower.reachFromGate;
      for (let ss = s0; ss < L - 0.5; ss += 0.8) {
        const a1 = pointAt(ss, HALF_WIDTH), b1 = pointAt(ss, -HALF_WIDTH), a2 = pointAt(ss + 0.8, HALF_WIDTH), b2 = pointAt(ss + 0.8, -HALF_WIDTH);
        for (const [p, u, v] of [[a1, 0, ss], [b1, 1, ss], [b2, 1, ss + 0.8], [a1, 0, ss], [b2, 1, ss + 0.8], [a2, 0, ss + 0.8]] as const) {
          pos.push(p.x, 0.08 + s * 0.01, p.z);
          uv.push(u * 2, v / 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const zm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x67e0c0, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }));
      zm.visible = false;
      this.root.add(zm);
      this.winchZone.push(zm);
      const lab = document.createElement('div');
      lab.className = 'wlabel open';
      lab.textContent = 'AÇIK';
      lab.style.display = 'none';
      this.labelsEl.appendChild(lab);
      this.openLabels.push(lab);
    }
  }

  buildReticle(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(C.bellArm.radius - 0.18, C.bellArm.radius, 48), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.name = 'ring';
    g.add(ring);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(C.bellArm.radius, 48), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.12, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2;
    fill.name = 'fill';
    g.add(fill);
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.42, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, transparent: true }));
    dot.rotation.x = -Math.PI / 2;
    dot.name = 'dot';
    g.add(dot);
    g.position.y = 0.12;
    g.visible = false;
    return g;
  }

  // -------------------------------------------------------------------------
  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLayout(layout: [Kind | null, Kind | null]) {
    const key = layout.join(',');
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    for (const s of [0, 1] as Slot[]) {
      const old = this.slots[s];
      if (old) this.root.remove(old.root);
      this.slots[s] = null;
      const k = layout[s];
      if (k) {
        const v = buildSlot(k, s);
        this.root.add(v.root);
        this.slots[s] = v;
      }
      this.markers[s].visible = !k;
    }
  }

  setPreview(slot: Slot | null, kind: Kind | null) { this.previewSlot = slot; this.previewKind = kind; }

  /** Sonraki dalganın silüetleri, köprü girişinde. */
  setGhosts(kinds: string[]) {
    this.ghosts.clear();
    const mat = new THREE.MeshBasicMaterial({ color: 0x302838, transparent: true, opacity: 0.45, depthWrite: false });
    kinds.slice(0, 10).forEach((k, i) => {
      const v = buildEnemy(k as any);
      v.root.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = mat; });
      v.stars.visible = false;
      const p = pointAt(1.5 + (i % 5) * 1.3, ((Math.floor(i / 5) ? 1 : -1) * 0.9));
      v.root.position.set(p.x, 0, p.z);
      const t = tangentAt(2);
      v.root.rotation.y = Math.atan2(t.x, t.z);
      this.ghosts.add(v.root);
    });
  }

  resetVisuals() {
    for (const [, e] of this.enemies) this.root.remove(e.v.root);
    this.enemies.clear();
    for (const l of this.labels) l.el.remove();
    this.labels = [];
    for (const f of this.falling) this.root.remove(f.o);
    this.falling = [];
    this.particles = [];
    for (const r of this.rings) this.root.remove(r.m);
    this.rings = [];
    this.chains.forEach(c => c.hide());
    this.arms.forEach(a => { a.ext = 0; a.strike = null; a.shot = null; });
    this.gripHands.forEach(h => (h.visible = false));
    this.mon.body.position.set(0, 0, 0);
    this.mon.body.rotation.set(0, 0, 0);
    this.mon.head.visible = false;
    this.mon.legs.visible = false;
    this.mon.head.position.set(0, 12, -8);
    this.layoutKey = '';
    this.finalLock = 0;
  }

  // -------------------------------------------------------------------------
  // Koordinat dönüşümleri

  screenToWorld(px: number, py: number, w: number, h: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(V(0, 1, 0), -0.0);
    const out = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, out);
  }

  worldToScreen(p: THREE.Vector3, w: number, h: number) {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, behind: v.z > 1 };
  }

  slotScreen(slot: Slot, w: number, h: number) {
    const p = SLOT_POS[slot];
    return this.worldToScreen(V(p.x, 6, p.z), w, h);
  }

  // -------------------------------------------------------------------------
  // Efektler

  ring(x: number, z: number, color: number, r0: number, r1: number, dur = 0.6, y = 0.15, opacity = 0.9) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.root.add(m);
    this.rings.push({ m, t: 0, dur, r0, r1, o: opacity });
  }

  burst(p: THREE.Vector3, n: number, color: number, speed: number, up = 3, grav = 9, life = 0.9) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        p: p.clone(), v: V(Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s),
        life: life * (0.6 + Math.random() * 0.6), max: life, c: c.clone().multiplyScalar(0.8 + Math.random() * 0.4), g: grav,
      });
    }
    if (this.particles.length > 880) this.particles.splice(0, this.particles.length - 880);
  }

  dust(p: THREE.Vector3, n = 20) { this.burst(p, n, 0xd8ccbc, 2.2, 1.2, 0.8, 1.6); }

  label(text: string, pos: THREE.Vector3, cls = '', dur = 1.2, follow?: number, rise = 1.2) {
    const el = document.createElement('div');
    el.className = 'wlabel ' + cls;
    el.textContent = text;
    this.labelsEl.appendChild(el);
    this.labels.push({ el, pos: pos.clone(), t: 0, dur, follow, rise });
  }

  addShake(a: number) { this.shake = Math.min(1.4, this.shake + a * this.shakeScale); }

  // -------------------------------------------------------------------------
  onEvents(g: Game, events: GameEvent[]) {
    for (const e of events) {
      switch (e.type) {
        case 'bellWindup': {
          this.arms[e.slot].strike = { t: 0, x: e.x, z: e.z, impact: -1 };
          break;
        }
        case 'bellImpact': {
          const a = this.arms[e.slot];
          if (a.strike) a.strike.impact = a.strike.t;
          const p = V(e.x, 0.2, e.z);
          this.ring(e.x, e.z, e.resonance ? 0x9fe8ff : 0xffd36b, 0.5, C.bellArm.radius + 1.2, 0.55);
          this.ring(e.x, e.z, 0xffffff, 0.3, C.bellArm.radius * 0.7, 0.3);
          this.dust(p, 26);
          this.burst(p.clone().setY(1), 12, 0xffd36b, 5, 4, 12, 0.5);
          this.addShake(0.55);
          if (e.hits.length >= 3) this.label(`×${e.hits.length}`, V(e.x, 3.5, e.z), 'big', 1.3);
          if (e.knight) this.label(e.knight.toUpperCase(), V(e.x, 6, e.z), e.knight === 'açık' || e.knight === 'kalkan kırıldı' ? 'good' : 'warn', 1.2);
          break;
        }
        case 'towerPulse': {
          const a = BELL_AURA[e.slot];
          this.ring(a.x, a.z, 0xffd36b, 1, C.bellTower.radius, 0.7, 0.12, 0.6);
          break;
        }
        case 'towerGrab':
          this.arms[e.slot].shot = { id: e.id, t: 0, dur: 0.55 };
          break;
        case 'chainPulled': {
          this.arms[e.slot].shot = { id: e.id, t: 0, dur: 0.5 };
          if (e.gathered.length >= 2) this.label(`YIĞIN ×${e.gathered.length + 1}`, V(e.x, 3, e.z), 'good', 1.4);
          this.dust(V(e.x, 0.3, e.z), 14);
          break;
        }
        case 'chainBlocked': {
          this.arms[e.slot].shot = { id: e.id, t: 0, dur: 0.4 };
          const en = g.enemies.find(x => x.id === e.id);
          if (en) {
            const p = enemyPos(en);
            this.burst(V(p.x, 1.2, p.z), 22, 0xffc040, 6, 3, 14, 0.4);
            this.label('KALKANA ÇARPTI', V(p.x, en.kind === 'knight' ? 5 : 3, p.z), 'warn', 1.2);
          }
          break;
        }
        case 'shieldRipped': {
          this.arms[e.slot].shot = { id: e.id, t: 0, dur: 0.5 };
          const ev = this.enemies.get(e.id);
          const en = g.enemies.find(x => x.id === e.id);
          if (ev && ev.v.shield && en) {
            const sh = ev.v.shield;
            const wp = new THREE.Vector3();
            sh.getWorldPosition(wp);
            ev.v.root.remove(sh);
            sh.position.copy(wp);
            sh.rotation.set(0, ev.v.root.rotation.y, 0);
            this.root.add(sh);
            const dir = V(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
            this.falling.push({ o: sh, v: V(dir.x * 6, 7, dir.z * 6), w: V(4, 6, 3), t: 0 });
            ev.v.shield = undefined;
            this.label('KALKAN SÖKÜLDÜ', V(wp.x, en.kind === 'knight' ? 5.5 : 3, wp.z), 'good', 1.5);
          }
          this.addShake(0.3);
          break;
        }
        case 'chainAnchored':
          this.label('ZİNCİR GERİLDİ', V(ANCHORS[e.anchorId].pos.x, 2.5, ANCHORS[e.anchorId].pos.z), 'chain', 1.4);
          break;
        case 'resonanceHit': {
          this.ring(e.x, e.z, 0x9fe8ff, 0.3, 1.8, 0.45, 0.3);
          this.burst(V(e.x, 1.4, e.z), 10, 0xbff2ff, 3, 2, 4, 0.6);
          this.label(String(e.order), V(e.x, 2.6, e.z), 'order', 1.8, e.enemyId, 0.3);
          break;
        }
        case 'resonanceEnd':
          if (e.count >= 2) {
            const ch = g.chains.find(c => true);
            const at = ch ? V(ch.to.x, 3.5, ch.to.z) : V(0, 3, L - 16);
            this.label(`REZONANS ×${e.count}`, at, 'chain big', 1.8);
          }
          break;
        case 'enemyDied': {
          const ev = this.enemies.get(e.id);
          if (ev) {
            const p = ev.v.root.position.clone().setY(0.8);
            this.burst(p, e.kind === 'knight' ? 70 : 16, 0xece8e0, 3, 3, 9, 0.8);
          }
          break;
        }
        case 'leak':
          this.addShake(0.25);
          this.ring(0, L - 0.3 > 0 ? pointAt(L).z : 1, 0xff5050, 1, 4, 0.6);
          break;
        case 'knock':
          this.addShake(0.6 + e.n * 0.2);
          this.dust(V(0, 1.5, 0.5), 30);
          this.burst(V(0, 2, -1.5), 14, 0xffa040, 4, 2, 8, 0.5);
          break;
        case 'giantHit':
          this.addShake(0.8);
          this.dust(V(0, 2, 2), 30);
          break;
        case 'plantCracked': {
          const k = g.enemies.find(x => x.kind === 'knight');
          if (k) { const p = enemyPos(k); this.label(`ÇATLAK ${e.cracks}/${C.k.cracksToBreak}`, V(p.x, 5.5, p.z), 'warn', 1.0); }
          break;
        }
        case 'phase':
          if (e.phase === 'transform') { this.addShake(1.0); this.dust(V(0, 0.5, 3), 80); }
          if (e.phase === 'final') this.finalLock = 1;
          break;
      }
    }
  }

  // -------------------------------------------------------------------------
  update(g: Game, dt: number) {
    this.time += dt;
    this.setLayout(g.layout);
    const phase = g.phase;

    // ---- düşmanlar
    const seen = new Set<number>();
    for (const e of g.enemies) {
      seen.add(e.id);
      let ev = this.enemies.get(e.id);
      if (!ev) {
        const v = buildEnemy(e.kind);
        this.root.add(v.root);
        ev = { v, kind: e.kind, prevS: e.s, walk: Math.random() * 6 };
        this.enemies.set(e.id, ev);
      }
      this.updateEnemy(ev, e, dt, g);
    }
    for (const [id, ev] of this.enemies) if (!seen.has(id)) { this.root.remove(ev.v.root); this.enemies.delete(id); }

    // ---- dönüşüm
    const tr = phase === 'transform' ? clamp01(g.phaseT / C.transformTime) : phase === 'final' || phase === 'won' || (phase === 'lost' && g.result?.reason !== 'gate' && g.riseProgress >= 1) ? 1 : 0;
    const lift = ease(clamp01((tr - 0.1) / 0.6)) * 9;
    this.mon.body.position.y = lift;
    this.mon.legs.visible = tr > 0.05;
    this.mon.legs.position.y = 0;
    this.mon.head.visible = tr > 0.3;
    const hk = ease(clamp01((tr - 0.3) / 0.5));
    this.mon.head.position.y = 12 + hk * 2.6; // kubbe kasnağının önünde yükselen yüz
    this.mon.head.position.z = -8 + hk * 3.4;
    this.mon.furnaceLight.intensity = 60 + Math.sin(this.time * 3) * 8 + tr * 60;
    if (phase === 'transform') {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.12;
        this.dust(V((Math.random() - 0.5) * 16, -0.5 + lift * 0.4, (Math.random() - 0.3) * 6), 10);
        const bp = pointAt(L - 3 - Math.random() * 10, (Math.random() < 0.5 ? -1 : 1) * (HALF_WIDTH + 0.4));
        this.dust(V(bp.x, -0.6, bp.z), 6); // köprüden dökülen toz
        this.addShake(0.08);
      }
    }

    // ---- yuva yapıları: kule gövdesi = devin üst kolu
    for (const s of [0, 1] as Slot[]) {
      const sv = this.slots[s];
      if (!sv) continue;
      const side = s === 0 ? -1 : 1;
      const base = SLOT_POS[s];
      const k = ease(clamp01((tr - 0.25) / 0.6));
      const shoulder = this.mon.body.localToWorld(V(side * 11.5, 12.5, -5.5));
      sv.root.position.set(base.x + (shoulder.x - base.x) * k, (shoulder.y - 0) * k, base.z + (shoulder.z - base.z) * k);
      sv.root.rotation.set(k * 1.05, 0, -side * k * 0.35);
      sv.root.scale.setScalar(1 - k * 0.25);
      if (sv.drum) sv.drum.rotation.x += dt * (this.arms[s].shot ? 8 : 0.3);
      if (sv.gear) sv.gear.rotation.y += dt * (this.arms[s].shot ? 5 : 0.2);
    }

    // ---- kollar
    this.updateArms(g, dt, tr);

    // ---- köprüyü kavrayan eller (doğrulma)
    const grip = phase === 'rise' ? g.riseProgress : phase === 'transform' ? 1 - clamp01((g.phaseT / C.transformTime - 0.55) / 0.3) : 0;
    this.gripHands.forEach((h, i) => {
      const side = i === 0 ? 1 : -1;
      const p = pointAt(L - 6, side * (HALF_WIDTH + 1.5));
      h.visible = grip > 0.01;
      h.position.set(p.x, -7 + ease(grip) * 7.2, p.z);
      h.rotation.set(0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      h.scale.setScalar(1.3);
      if (phase === 'rise' && g.riseHolders && Math.random() < 0.3) this.dust(V(p.x, 0.2, p.z), 3);
    });

    // ---- zincirler
    this.updateChains(g);

    // ---- kapsama alanları ve "AÇIK"
    const W = this.renderer.domElement.clientWidth, H = this.renderer.domElement.clientHeight;
    for (const s of [0, 1] as Slot[]) {
      const kind = g.layout[s];
      const preview = phase === 'setup' && this.previewSlot === s ? this.previewKind : null;
      const showKind = phase === 'setup' ? (preview ?? kind) : kind;
      const active = phase === 'setup' || g.phase === 'wave' || g.phase === 'intermission' || g.phase === 'approach';
      const open = active && (phase === 'setup' ? preview !== null && Math.floor(this.time / 1.3) % 2 === 1 : g.arms[s].state !== 'sleep');
      const bm = this.bellAura[s].material as THREE.MeshBasicMaterial;
      const zm = this.winchZone[s].material as THREE.MeshBasicMaterial;
      this.bellAura[s].visible = active && showKind === 'bell';
      this.winchZone[s].visible = active && showKind === 'winch';
      for (const m of [bm, zm]) {
        m.map = open ? this.hatchTex : null;
        m.color.set(open ? 0xffffff : m === bm ? 0xffd36b : 0x67e0c0);
        m.opacity = open ? 0.55 : preview ? 0.32 : 0.14;
        m.needsUpdate = true;
      }
      if (open) this.hatchTex.offset.x = (this.time * 0.25) % 1;
      const lab = this.openLabels[s];
      if (open && showKind) {
        const at = showKind === 'bell' ? V(BELL_AURA[s].x, 1, BELL_AURA[s].z) : (() => { const p = pointAt(L - 12, 0); return V(p.x + (s ? -1 : 1) * 0.01, 1, p.z); })();
        const sp = this.worldToScreen(at, W, H);
        lab.style.display = 'block';
        lab.textContent = phase === 'setup' ? 'Kol uyanınca AÇIK' : 'AÇIK';
        lab.style.transform = `translate(${sp.x}px, ${sp.y + (s ? 18 : -18)}px) translate(-50%,-50%)`;
      } else lab.style.display = 'none';
    }
    this.ghosts.visible = phase === 'setup' || phase === 'intermission';

    // ---- nişangâh ve hedef yardımı
    this.updateAim(g);

    // ---- efektler
    this.updateFx(dt);

    // ---- kamera
    this.updateCamera(g, dt, tr);

    // ---- etiketler
    for (const l of this.labels) {
      l.t += dt;
      if (l.follow !== undefined) {
        const ev = this.enemies.get(l.follow);
        if (ev) l.pos.set(ev.v.root.position.x, l.pos.y, ev.v.root.position.z);
      }
      const p = l.pos.clone();
      p.y += (l.t / l.dur) * l.rise;
      const sp = this.worldToScreen(p, W, H);
      const a = 1 - clamp01((l.t - l.dur * 0.7) / (l.dur * 0.3));
      l.el.style.opacity = String(a);
      l.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.3 - l.t) * 1.2})`;
    }
    this.labels = this.labels.filter(l => { if (l.t >= l.dur) { l.el.remove(); return false; } return true; });

    this.renderer.render(this.scene, this.camera);
  }

  updateEnemy(ev: { v: EnemyView; kind: string; prevS: number; walk: number }, e: Enemy, dt: number, g: Game) {
    const p = enemyPos(e);
    const r = ev.v.root;
    r.position.set(p.x, 0, p.z);
    const t = tangentAt(Math.max(0, Math.min(PATH_LEN, e.s)));
    let face = Math.atan2(t.x, t.z);
    r.rotation.y = face;
    const moving = Math.abs(e.s - ev.prevS) > 0.0005 && !e.tween;
    ev.prevS = e.s;
    if (moving) ev.walk += dt * (e.kind === 'runner' ? 14 : 8);
    const stunned = e.stagger > 0 || e.stun > 0;
    ev.v.body.position.y = moving ? Math.abs(Math.sin(ev.walk)) * 0.12 : 0;
    ev.v.body.rotation.z = stunned ? Math.sin(this.time * 9) * 0.18 : moving ? Math.sin(ev.walk) * 0.05 : 0;
    ev.v.body.rotation.x = e.tween ? -0.4 : 0;
    ev.v.stars.visible = e.stagger > 0 || e.ks === 'stagger';
    if (ev.v.stars.visible) {
      ev.v.stars.rotation.y += dt * 5;
      ev.v.stars.children.forEach((c, i) => c.position.set(Math.cos(i * 2.09) * 0.45, Math.sin(this.time * 6 + i) * 0.05, Math.sin(i * 2.09) * 0.45));
    }
    ev.v.stun.visible = e.stun > 0;
    if (e.stun > 0) ev.v.stun.scale.setScalar(1 + Math.sin(this.time * 14) * 0.12);
    // hedef çerçevesi
    const targeted = this.aims.some(a => a.targetId === e.id) || this.hoverEnemy === e.id;
    ev.v.highlight.visible = targeted;
    if (targeted) {
      const m = ev.v.highlight.material as THREE.MeshBasicMaterial;
      const ripable = e.kind === 'guard' && e.shield && stunned;
      m.color.set(e.kind === 'guard' && e.shield && !stunned ? 0xffa040 : ripable ? 0x7dff9a : 0xffffff);
      ev.v.highlight.scale.setScalar(1 + Math.sin(this.time * 10) * 0.08);
    }
    if (e.kind === 'knight') {
      const s = ev.v;
      const ks = e.ks;
      s.body.scale.y = ks === 'plant' ? 0.82 : 1;
      if (s.shield) {
        s.shield.position.set(0.1, ks === 'plant' ? 1.1 : 1.8, ks === 'plant' ? 1.1 : 0.75);
        s.shield.rotation.x = ks === 'plant' ? 0.15 : 0;
        const glowOn = ks === 'plant';
        s.shield.traverse(o => { const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (mm && mm.emissive) { if (!o.userData.own) { (o as THREE.Mesh).material = mm.clone(); o.userData.own = true; } ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.set(glowOn ? 0xffc040 : 0x000000); ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = glowOn ? 0.6 + Math.sin(this.time * 8) * 0.3 : 0; } });
      }
      if (s.weapon) {
        const target = ks === 'windup' ? -2.6 : ks === 'exposed' ? 1.3 : -0.3;
        s.weapon.rotation.x += (target - s.weapon.rotation.x) * Math.min(1, dt * (ks === 'exposed' ? 20 : 6));
      }
      if (ks === 'windup' && Math.floor(this.time * 8) % 2 === 0) this.ring(p.x, p.z + 2, 0xff4040, 2.5, 3.2, 0.15, 0.1, 0.5);
      if (ks === 'exposed' || ks === 'stagger') ev.v.body.rotation.x = 0.35;
    }
    ev.v.root.visible = g.phase !== 'setup';
  }

  // -------------------------------------------------------------------------
  updateArms(g: Game, dt: number, tr: number) {
    const final = tr >= 0.85;
    for (const s of [0, 1] as Slot[]) {
      const sv = this.slots[s];
      const av = this.arms[s];
      const arm = g.arms[s];
      if (!sv) { av.segs.forEach(x => (x.visible = false)); av.hook.visible = false; continue; }
      const awake = arm.state === 'awake' || (g.phase === 'final');
      const waking = arm.state === 'waking';
      const gripping = g.phase === 'rise' || (g.phase === 'transform' && tr < 0.6);
      const target = awake ? 1 : waking ? 0.6 : gripping ? 1 : 0;
      av.ext += (target - av.ext) * Math.min(1, dt * (target > av.ext ? 6 : 4));
      if (av.ext < 0.01) av.ext = 0;

      // nişan noktası
      const aim = this.aims.find(a => a.slot === s);
      const sideX = s === 0 ? -1 : 1;
      let hx: number, hz: number;
      if (gripping) { const p = pointAt(L - 6, -sideX * (HALF_WIDTH + 1.5)); hx = p.x; hz = p.z; }
      else if (aim) { hx = aim.dragFrom && aim.targetId ? aim.x : aim.x; hz = aim.z; }
      else if (final) { const p = pointAt(L - 9, -sideX * 2.5); hx = p.x; hz = p.z; }
      else { const p = pointAt(L - 10, -sideX * 1.2); hx = av.hover.x || p.x; hz = av.hover.z || p.z; }
      if (aim && !gripping) { av.hover.set(aim.x, 0, aim.z); }

      let hy = sv.kind === 'bell' ? 6.5 : 5.5;
      if (gripping) hy = -0.2;
      // çan vuruşu animasyonu: hazırlıkta yüksel, temasta çak, sonra yerine dön
      if (av.strike) {
        av.strike.t += dt;
        hx = av.strike.x; hz = av.strike.z;
        if (av.strike.impact < 0) hy = 6.5 + ease(clamp01(av.strike.t / C.bellArm.windup)) * 3.5;
        else {
          const k = av.strike.t - av.strike.impact;
          hy = k < 0.06 ? 10 - (k / 0.06) * 8.2 : 1.8 + ease(clamp01((k - 0.15) / 0.5)) * 4.7;
          if (k > 0.7) av.strike = null;
        }
      }
      const shoulder = sv.root.localToWorld(sv.shoulder.clone());
      const rest = sv.root.localToWorld(sv.rest.clone());
      const hoverP = V(hx, hy, hz);
      av.hand.lerpVectors(rest, hoverP, ease(av.ext));

      // kol parçaları: omuzdan ele bükülmüş taş bloklar
      const show = av.ext > 0.04;
      const mid = shoulder.clone().lerp(av.hand, 0.5);
      mid.y += 4 + shoulder.distanceTo(av.hand) * 0.15;
      const bez = (t: number) => {
        const a = shoulder.clone().multiplyScalar((1 - t) * (1 - t));
        a.addScaledVector(mid, 2 * (1 - t) * t);
        a.addScaledVector(av.hand, t * t);
        return a;
      };
      const n = av.segs.length;
      for (let i = 0; i < n; i++) {
        const seg = av.segs[i];
        seg.visible = show;
        if (!show) continue;
        const a = bez(i / n), b = bez((i + 1) / n);
        seg.position.lerpVectors(a, b, 0.5);
        seg.lookAt(b);
        const thick = av.ext * (final ? 1.6 : 1);
        seg.scale.set(thick, thick, a.distanceTo(b) * 1.05);
      }
      // çan: kulede asılı ya da kolun ucunda
      if (sv.bell) {
        const swing = Math.sin(this.time * 5.5) * arm.swing * 0.55;
        if (av.ext > 0.04) {
          const local = sv.root.worldToLocal(av.hand.clone());
          sv.bell.position.copy(local);
          const inv = new THREE.Quaternion();
          sv.root.getWorldQuaternion(inv).invert();
          sv.bell.quaternion.copy(inv).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(swing, 0, swing * 0.4)));
          sv.bell.scale.setScalar(final ? 1.9 : 1);
        } else {
          sv.bell.position.set(0, 11.5, 0);
          sv.bell.rotation.set(swing, 0, swing * 0.3);
          sv.bell.scale.setScalar(1);
        }
      }
      // vinç kancası
      av.hook.visible = sv.kind === 'winch' && av.ext > 0.04;
      if (av.hook.visible) { av.hook.position.copy(av.hand); av.hook.scale.setScalar(av.ext * (final ? 1.3 : 1)); }
      if (av.shot) { av.shot.t += dt; if (av.shot.t > av.shot.dur) av.shot = null; }
    }
  }

  updateChains(g: Game) {
    for (const s of [0, 1] as Slot[]) {
      const sv = this.slots[s];
      const cv = this.chains[s];
      if (!sv || sv.kind !== 'winch') { cv.hide(); continue; }
      const av = this.arms[s];
      const drum = sv.drum ? sv.drum.getWorldPosition(new THREE.Vector3()) : sv.root.position.clone();
      const start = av.ext > 0.04 ? av.hand.clone() : drum;
      const pulley = V(PULLEY[s].x, 1.8, PULLEY[s].z);
      const taut = g.chains.find(c => c.slot === s);
      const res = g.resonances.find(r => r.slot === s);
      if (taut) {
        // makaradan ankraja gerili hat + kuleden makaraya
        const anchor = V(taut.to.x, 0.35, taut.to.z);
        const pts = [...catenary(start, pulley, 0.4, 10), anchor];
        const lenA = pts.slice(0, pts.length - 1).reduce((acc, p, i) => i ? acc + p.distanceTo(pts[i - 1]) : 0, 0);
        // kalan süre: gerili hat ankrajdan makaraya doğru söner
        const total = lenA + pulley.distanceTo(anchor);
        const style: { taut: boolean; ttlFrac: number; vibFront?: number; vibAmp?: number } = {
          taut: true,
          ttlFrac: (lenA + pulley.distanceTo(anchor) * clamp01(taut.ttl / C.winchArm.anchorTtl)) / total,
        };
        if (res) { style.vibFront = lenA + res.front; style.vibAmp = 0.35; }
        cv.setPath(pts, style, this.time);
        continue;
      }
      if (av.shot) {
        const en = g.enemies.find(e => e.id === av.shot!.id);
        const ep = this.enemies.get(av.shot.id)?.v.root.position;
        if (en && ep) {
          const k = av.shot.t / av.shot.dur;
          const tip = V(ep.x, 1.1, ep.z);
          const reach = k < 0.35 ? k / 0.35 : 1;
          const end = start.clone().lerp(tip, reach);
          cv.setPath(catenary(start, end, 0.2, 16), { taut: true }, this.time);
          continue;
        }
      }
      if (av.ext > 0.04) {
        const end = av.hand.clone(); end.y -= 1.2;
        cv.setPath(catenary(drum, av.hand, 1.5, 16), {}, this.time);
      } else {
        cv.setPath(catenary(drum, pulley, 1.2, 16), {}, this.time);
      }
    }
  }

  updateAim(g: Game) {
    const aim = this.aims.find(a => a.mode === 'bell' && !a.color) ?? this.aims.find(a => a.mode === 'bell');
    const r = this.reticle;
    r.visible = !!aim;
    if (aim) {
      r.position.set(aim.x, 0.14, aim.z);
      const col = aim.color ?? (aim.snapped ? 0x9fe8ff : 0xffd36b);
      (r.getObjectByName('ring') as THREE.Mesh).material = (r.getObjectByName('ring') as any).material;
      ((r.getObjectByName('ring') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(col);
      ((r.getObjectByName('fill') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(col);
      ((r.getObjectByName('fill') as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = aim.snapped ? 0.28 : 0.12;
      const s = 1 + Math.sin(this.time * 8) * 0.03;
      r.scale.set(s, 1, s);
    }
    // zincir sürükleme önizlemesi
    const w = this.aims.find(a => a.mode === 'winch' && a.dragFrom && a.targetId);
    if (w && w.dragFrom) {
      const a = V(w.dragFrom.x, 0.6, w.dragFrom.z), b = V(w.x, 0.6, w.z);
      this.dragLine.setPath([a, b], { taut: true, scale: 0.8 }, this.time);
    } else this.dragLine.hide();
    // ankraj taşları: vinç kolu nişandayken parlar
    const winchAim = g.anchors ? this.aims.find(a => a.mode === 'winch') : undefined;
    this.anchorMarks.visible = g.anchors;
    this.anchorGlows.forEach((m, i) => {
      const mm = m.material as THREE.MeshBasicMaterial;
      const hot = winchAim?.anchorId === i;
      mm.opacity = winchAim ? (hot ? 0.95 : 0.35 + Math.sin(this.time * 4) * 0.15) : 0;
      m.scale.setScalar(hot ? 1.15 : 1);
    });
  }

  updateFx(dt: number) {
    // halkalar
    for (const r of this.rings) {
      r.t += dt;
      const k = clamp01(r.t / r.dur);
      const s = r.r0 + (r.r1 - r.r0) * ease(k);
      r.m.scale.set(s, s, s);
      (r.m.material as THREE.MeshBasicMaterial).opacity = r.o * (1 - k);
    }
    this.rings = this.rings.filter(r => { if (r.t >= r.dur) { this.root.remove(r.m); r.m.geometry.dispose(); return false; } return true; });
    // parçacıklar
    const pos = this.pPoints.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.pPoints.geometry.attributes.color as THREE.BufferAttribute;
    let n = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.v.y -= p.g * dt;
      p.v.multiplyScalar(1 - dt * 1.5);
      p.p.addScaledVector(p.v, dt);
      pos.setXYZ(n, p.p.x, p.p.y, p.p.z);
      const a = clamp01(p.life / p.max);
      col.setXYZ(n, p.c.r * a, p.c.g * a, p.c.b * a);
      n++;
    }
    this.particles = this.particles.filter(p => p.life > 0);
    this.pPoints.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
    col.needsUpdate = true;
    // düşen kalkanlar
    for (const f of this.falling) {
      f.t += dt;
      f.v.y -= 18 * dt;
      f.o.position.addScaledVector(f.v, dt);
      f.o.rotation.x += f.w.x * dt; f.o.rotation.y += f.w.y * dt; f.o.rotation.z += f.w.z * dt;
    }
    this.falling = this.falling.filter(f => { if (f.t > 3) { this.root.remove(f.o); return false; } return true; });
  }

  updateCamera(g: Game, dt: number, tr: number) {
    const W = this.renderer.domElement.clientWidth, H = this.renderer.domElement.clientHeight;
    const aspect = W / Math.max(1, H);
    const back = aspect < 1.6 ? (1.6 - aspect) * 30 : 0;
    const q = new URLSearchParams(location.search);
    const cx = +(q.get('cx') ?? 22), cy = +(q.get('cy') ?? 41), cz = +(q.get('cz') ?? 55), tz = +(q.get('tz') ?? 14), ty = +(q.get('ty') ?? 1), tx = +(q.get('tx') ?? -2);
    const defP = V(cx, cy + back * 0.6, cz + back);
    const defT = V(tx, ty, tz);
    const finP = V(10 + back * 0.2, 32 + back * 0.4, 55 + back);
    const finT = V(-1, 7.5, 6);
    let P = defP, T = defT;
    const ph = g.phase;
    // devin gözleri: açılışta aralanır, oyunda kapalı (dönüşümden sonra baş kendi gözleriyle çıkar)
    const eg = this.camOverride?.eyes ?? 0;
    this.mon.eyes.emissiveIntensity = eg * 3.2;
    const el = this.mon.body.getObjectByName('eyeLight') as THREE.PointLight | undefined;
    if (el) el.intensity = eg * 55;
    const eyeGroup = this.mon.body.getObjectByName('eyeGroup');
    if (eyeGroup) {
      eyeGroup.visible = eg > 0.02;
      eyeGroup.children.forEach(c => { if (c.name === 'eyeSlit') c.scale.y = Math.max(0.05, eg); });
    }
    if (this.camOverride) {
      const o = this.camOverride;
      this.camPos.lerp(o.P, o.snap ? 1 : Math.min(1, dt * 2.5));
      this.camTarget.lerp(o.T, o.snap ? 1 : Math.min(1, dt * 2.5));
      this.camera.position.copy(this.camPos);
      if (this.shake > 0.001) {
        const s = this.shake * 0.45;
        this.camera.position.add(V((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
        this.shake = Math.max(0, this.shake - dt * 2.2);
      }
      this.camera.lookAt(this.camTarget);
      return;
    }
    if (ph === 'knock' || (ph === 'approach' && g.phaseT > 3)) { P = V(0, 24, 34); T = V(0, 4, 2); }
    else if (ph === 'rise') { P = V(0, 26 + back * 0.3, 40 + back * 0.5); T = V(0, 3, 4); }
    else if (ph === 'transform') {
      const k = g.phaseT / C.transformTime;
      const wideP = V(0, 30, 82), wideT = V(0, 12, -6);
      if (k < 0.55) { P = V(0, 26, 40).lerp(wideP, ease(k / 0.55)); T = V(0, 3, 4).lerp(wideT, ease(k / 0.55)); }
      else { P = wideP.clone().lerp(finP, ease((k - 0.55) / 0.45)); T = wideT.clone().lerp(finT, ease((k - 0.55) / 0.45)); }
    } else if (ph === 'final' || (tr >= 1 && (ph === 'won' || ph === 'lost'))) { P = finP; T = finT; }
    const snap = ph === 'transform' ? 1 : Math.min(1, dt * (this.landing > 0 ? 1.4 : 2.5));
    if (this.landing > 0) this.landing -= dt;
    this.camPos.lerp(P, snap);
    this.camTarget.lerp(T, snap);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.001) {
      const s = this.shake * 0.45;
      this.camera.position.add(V((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    this.camera.lookAt(this.camTarget);
  }
}

export { makeBell };
