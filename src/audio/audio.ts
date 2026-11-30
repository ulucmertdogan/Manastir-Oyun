// Web Audio ile sentezlenen sesler. Dış ses dosyası yok.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
  } catch { ctx = null; }
}

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.8;
}
export const isMuted = () => muted;

function out(pan = 0): AudioNode | null {
  if (!ctx || !master) return null;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(master);
  return p;
}

let noiseBuf: AudioBuffer | null = null;
function noise(): AudioBuffer | null {
  if (!ctx) return null;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function partial(dst: AudioNode, f: number, gain: number, decay: number, t0: number, type: OscillatorType = 'sine') {
  const c = ctx!;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = f;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  o.connect(g).connect(dst);
  o.start(t0);
  o.stop(t0 + decay + 0.05);
}

function noiseBurst(dst: AudioNode, t0: number, dur: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', sweepTo?: number) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noise();
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(dst);
  src.start(t0, Math.random());
  src.stop(t0 + dur + 0.05);
}

// Bronz çan: uyumsuz kısmi tonlar (hum, prime, tierce, quint, nominal...)
const BELL_PARTIALS = [[0.5, 0.5, 1.0], [1, 0.8, 0.7], [1.19, 0.5, 0.55], [1.56, 0.35, 0.45], [2, 0.45, 0.4], [2.51, 0.22, 0.3], [2.66, 0.18, 0.25], [3.01, 0.12, 0.2], [4.1, 0.08, 0.12]];

export function bell(f0: number, vol: number, pan = 0, length = 3) {
  const d = out(pan); if (!d) return;
  const t = ctx!.currentTime;
  for (const [r, g, dec] of BELL_PARTIALS) partial(d, f0 * r * (1 + (Math.random() - 0.5) * 0.004), g * vol, length * dec + 0.2, t);
  noiseBurst(d, t, 0.06, vol * 0.5, 2500, 0.8);
}

export const sfx = {
  bellHeavy(pan = 0) { bell(98, 0.55, pan, 4.5); thud(pan, 0.35); },
  bellTower(pan = 0) { bell(196, 0.22, pan, 1.6); },
  bellWindup(pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    noiseBurst(d, t, 0.35, 0.12, 300, 2, 'bandpass', 900);
  },
  innerBell() { bell(65, 0.7, 0, 7); },
  thud,
  knock() { thud(0, 0.8); const d = out(0); if (d) noiseBurst(d, ctx!.currentTime, 0.25, 0.3, 180, 1, 'lowpass'); },
  chainRattle(pan = 0, n = 6, vol = 0.18) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    for (let i = 0; i < n; i++) {
      const ti = t + i * 0.035 + Math.random() * 0.015;
      partial(d, 2600 + Math.random() * 1800, vol * 0.5, 0.08, ti, 'triangle');
      noiseBurst(d, ti, 0.04, vol, 4500, 3);
    }
  },
  chainTaut(pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    const o = ctx!.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.3);
    const f = ctx!.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 800; f.Q.value = 6;
    const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(f).connect(g).connect(d); o.start(t); o.stop(t + 0.5);
    sfx.chainRattle(pan, 4, 0.12);
  },
  /** Rezonans: zincir boyunca ilerledikçe perdesi yükselen "çın". */
  resonancePing(frac: number, order: number, pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    const f = 520 * Math.pow(2, frac * 1.4) * (1 + order * 0.02);
    partial(d, f, 0.32, 0.9, t, 'triangle');
    partial(d, f * 2.76, 0.12, 0.5, t);
    partial(d, f * 5.4, 0.05, 0.25, t);
  },
  resonanceStart(pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    const o = ctx!.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(1400, t + 1.1);
    const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(g).connect(d); o.start(t); o.stop(t + 1.3);
  },
  clang(pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    partial(d, 1400, 0.25, 0.25, t, 'square');
    partial(d, 2150, 0.15, 0.2, t, 'square');
    noiseBurst(d, t, 0.12, 0.4, 3500, 2);
  },
  rip(pan = 0) {
    const d = out(pan); if (!d) return;
    const t = ctx!.currentTime;
    noiseBurst(d, t, 0.45, 0.45, 3000, 1.2, 'bandpass', 200);
    partial(d, 700, 0.2, 0.3, t, 'sawtooth');
    sfx.chainRattle(pan, 8, 0.15);
  },
  rumble(dur = 2, vol = 0.5) {
    const d = out(0); if (!d) return;
    const t = ctx!.currentTime;
    noiseBurst(d, t, dur, vol, 70, 0.7, 'lowpass');
    noiseBurst(d, t + dur * 0.3, dur * 0.7, vol * 0.4, 400, 0.8, 'bandpass', 120);
  },
  leak() { const d = out(0); if (d) { partial(d, 220, 0.2, 0.4, ctx!.currentTime, 'sawtooth'); partial(d, 165, 0.2, 0.5, ctx!.currentTime + 0.1, 'sawtooth'); } },
  ui() { const d = out(0); if (d) partial(d, 880, 0.08, 0.12, ctx!.currentTime, 'triangle'); },
  place() { const d = out(0); if (d) { thud(0, 0.25); partial(d, 330, 0.12, 0.4, ctx!.currentTime); } },
  win() { [0, 0.25, 0.5].forEach((dt, i) => setTimeout(() => bell([130, 164, 196][i], 0.35, 0, 3), dt * 1000)); },
  lose() { bell(73, 0.4, 0, 5); },
};

function thud(pan = 0, vol = 0.5) {
  const d = out(pan); if (!d) return;
  const t = ctx!.currentTime;
  const o = ctx!.createOscillator();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(g).connect(d);
  o.start(t); o.stop(t + 0.55);
  noiseBurst(d, t, 0.2, vol * 0.4, 600, 0.7, 'lowpass');
}
