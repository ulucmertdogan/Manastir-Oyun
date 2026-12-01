// Açılış: dik ekranda tasarlanmış karşılama, yatayda 13 saniyelik sinematik, başlık ve "Dokun ve başla".
import * as THREE from 'three';
import iconSvg from '../../scripts/icon-src.svg?raw';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Kamera yolu: bulutlardan köprü boyunca manastırın kubbesine, sonra başlık kadrajına. */
const KEYS: { t: number; P: THREE.Vector3; T: THREE.Vector3 }[] = [
  { t: 0, P: V(60, 95, 175), T: V(10, 30, 80) },
  { t: 3, P: V(30, 46, 112), T: V(4, 4, 55) },
  { t: 6, P: V(15, 17, 66), T: V(0, 4, 26) },
  { t: 8.4, P: V(5, 13, 30), T: V(0, 13, -6) },
  { t: 10.4, P: V(2, 15.5, 21), T: V(0, 15, -6) },
  { t: 13, P: V(24, 26, 62), T: V(-2, 1, 10) },
];
export const INTRO_LEN = 13;
const TITLE_AT = 10.8;
const BELL_AT = 9.4;

export type IntroState = 'portrait' | 'playing' | 'title' | 'done';

export interface IntroHooks {
  onBell(): void; // derin çan (ses açıksa)
  onSoftBell(): void; // karşılamada çana dokunma
  onStart(): void; // "Dokun ve başla"
  unlockAudio(): void;
  shake(a: number): void;
}

function camAt(t: number) {
  if (t >= KEYS[KEYS.length - 1].t) return { P: KEYS[KEYS.length - 1].P.clone(), T: KEYS[KEYS.length - 1].T.clone() };
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const k = ease((t - a.t) / (b.t - a.t));
  return { P: a.P.clone().lerp(b.P, k), T: a.T.clone().lerp(b.T, k) };
}

export class Intro {
  state: IntroState = 'done';
  t = 0;
  bellPlayed = false;
  titleTime = 0;
  splash: HTMLDivElement;
  clouds: HTMLDivElement;
  title: HTMLDivElement;
  skip: HTMLButtonElement;
  private midGame = false;

  constructor(private hooks: IntroHooks) {
    this.splash = document.createElement('div');
    this.splash.id = 'splash';
    this.splash.innerHTML = `
      <div class="sp-sky"></div>
      <div class="sp-peaks"></div>
      <div class="sp-emblem" role="button" aria-label="Çana dokun">${iconSvg}</div>
      <div class="sp-name">MANASTIR</div>
      <div class="sp-sub">Uyuyan devin manastırı</div>
      <div class="sp-rotate"><div class="sp-phone"><i></i></div><span class="sp-msg">Devi uyandırmak için telefonu yan çevir</span></div>
      <div class="sp-tap">çana dokun ♪</div>`;
    this.splash.querySelector('.sp-emblem')!.addEventListener('pointerdown', () => {
      this.hooks.unlockAudio();
      this.hooks.onSoftBell();
      const e = this.splash.querySelector('.sp-emblem')!;
      e.classList.remove('ring');
      void (e as HTMLElement).offsetWidth;
      e.classList.add('ring');
    });
    this.clouds = document.createElement('div');
    this.clouds.id = 'clouds';
    this.title = document.createElement('div');
    this.title.id = 'title';
    this.title.innerHTML = `<div class="tt-name">MANASTIR</div><div class="tt-sub">Uyuyan devin manastırı</div><div class="tt-go">Dokun ve başla</div>`;
    this.skip = document.createElement('button');
    this.skip.id = 'skip';
    this.skip.textContent = 'Geç ›';
    document.body.append(this.clouds, this.title, this.skip, this.splash);
    // sinematikteyken ekrana dokunmak başlığa atlar; başlıktayken oyunu başlatır
    const tap = (e: Event) => {
      if (this.state === 'playing') { e.preventDefault(); this.hooks.unlockAudio(); this.jumpToTitle(); }
      else if (this.state === 'title' && this.titleTime > 0.4) { e.preventDefault(); this.hooks.unlockAudio(); this.start(); }
    };
    this.skip.addEventListener('pointerdown', e => { e.stopPropagation(); tap(e); });
    this.title.addEventListener('pointerdown', tap);
    this.clouds.addEventListener('pointerdown', tap);
    window.addEventListener('keydown', e => { if (this.state === 'playing' || this.state === 'title') { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') tap(e); } });
  }

  static portrait() { return matchMedia('(orientation: portrait) and (pointer: coarse)').matches; }

  /** İlk açılış: tam sinematik; daha önce görüldüyse doğrudan başlık. */
  begin(full: boolean) {
    this.t = full ? 0 : TITLE_AT + 1.4;
    this.bellPlayed = !full;
    this.titleTime = 0;
    this.state = Intro.portrait() ? 'portrait' : (full ? 'playing' : 'title');
    this.pendingFull = full;
    this.sync();
  }
  private pendingFull = true;

  jumpToTitle() {
    this.t = Math.max(this.t, TITLE_AT);
    this.state = 'title';
    this.titleTime = 0;
    this.sync();
  }

  start() {
    if (!this.bellPlayed) { this.bellPlayed = true; this.hooks.onBell(); }
    this.state = 'done';
    this.sync();
    this.hooks.onStart();
  }

  /** Her kare: dönen değer, kamera bu karede nereye bakmalı (yoksa null = oyun kamerası). */
  update(dt: number): { P: THREE.Vector3; T: THREE.Vector3; snap: boolean; eyes: number } | null {
    const portrait = Intro.portrait();
    // oyun sırasında dik ekrana dönülürse karşılama, duraklatma ekranı olarak geri gelir
    if (this.state === 'done') {
      if (portrait !== this.midGame) { this.midGame = portrait; this.sync(); }
      return null;
    }
    if (this.state === 'portrait') {
      if (!portrait) { this.state = this.pendingFull ? 'playing' : 'title'; this.hooks.onSoftBell(); this.sync(); }
      else return { ...camAt(TITLE_AT + 1.4), snap: true, eyes: 0 };
    } else if (portrait) { this.state = 'portrait'; this.sync(); }

    if (this.state === 'playing') {
      this.t += dt;
      if (!this.bellPlayed && this.t >= BELL_AT) { this.bellPlayed = true; this.hooks.onBell(); this.hooks.shake(0.35); }
      if (this.t >= TITLE_AT) { this.state = 'title'; this.titleTime = 0; this.sync(); }
      this.clouds.style.opacity = String(Math.max(0, 1 - this.t / 3.2));
    } else if (this.state === 'title') {
      this.t = Math.min(INTRO_LEN, this.t + dt);
      this.titleTime += dt;
      this.clouds.style.opacity = '0';
    }
    const cam = camAt(this.t);
    // başlıkta kamera hafifçe salınır
    if (this.t >= INTRO_LEN) {
      const w = performance.now() / 1000;
      cam.P.x += Math.sin(w * 0.25) * 3;
      cam.P.y += Math.sin(w * 0.18) * 1.2;
    }
    // devin gözleri: kubbenin altında bir an aralanır, titrer, kapanır
    let eyes = 0;
    const t = this.t;
    if (t > 8.8 && t < 9.4) eyes = (t - 8.8) / 0.6;
    else if (t >= 9.4 && t < 10.1) eyes = 0.85 + Math.sin(t * 40) * 0.15;
    else if (t >= 10.1 && t < 10.9) eyes = 1 - (t - 10.1) / 0.8 * 0.85;
    else if (t >= 10.9) eyes = 0.15;
    return { ...cam, snap: true, eyes };
  }

  private sync() {
    const s = this.state;
    const showSplash = s === 'portrait' || (s === 'done' && this.midGame);
    this.splash.classList.toggle('show', showSplash);
    this.splash.querySelector('.sp-msg')!.textContent = s === 'done' ? 'Devam etmek için telefonu yan çevir' : 'Devi uyandırmak için telefonu yan çevir';
    this.title.classList.toggle('show', s === 'title');
    this.skip.classList.toggle('show', s === 'playing');
    this.clouds.classList.toggle('show', s === 'playing');
    document.body.classList.toggle('intro', s === 'playing' || s === 'title' || s === 'portrait');
  }

  /** Oyun duraklatılmalı mı? (açılış ya da oyun sırasında dik ekran) */
  get blocking() { return this.state !== 'done' || this.midGame; }
}
