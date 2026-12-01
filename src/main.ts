// Giriş noktası: döngü, maç yönetimi, öğretim ipuçları, ses, co-op.
import { initAudio, setMuted, sfx } from './audio/audio';
import { GameView, type Aim } from './render/view';
import { ANCHORS, C, L, PULLEY } from './sim/config';
import { createGame, DT, enemyPos, isPreFinal, step } from './sim/sim';
import { botCommands, newBotMem } from './sim/bot';
import type { Command, Game, GameEvent, Kind, Slot } from './sim/types';
import { Controls } from './ui/controls';
import { Hud, ICON, KIND_NAME, SLOT_NAME, resultHtml } from './ui/hud';
import { Net, type NetRole } from './net/net';
import { WAVES } from './sim/waves';
import { Intro } from './ui/intro';
import { Lessons } from './ui/lessons';

// ---------------------------------------------------------------------------
// Kalıcı ayarlar (tarayıcı izin vermezse sessizce varsayılana döner)
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('manastir.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('manastir.' + k, JSON.stringify(v)); } catch { /* yok say */ } },
};

const params = new URLSearchParams(location.search);
const role: NetRole = params.get('coop') === 'guest' ? 'guest' : params.get('coop') === 'host' ? 'host' : 'solo';

const settings: Record<string, any> = {
  shake: store.get('shake', 1),
  muted: store.get('muted', false),
  sameWaves: store.get('sameWaves', true),
};
let match: number = store.get('match', 1);
let tutorialSeen: boolean = store.get('tutorialSeen', false);
let trainingSeen: boolean = store.get('trainingSeen', false);
let lastLayout: [Kind | null, Kind | null] = store.get('layout', [null, null]);
if (params.has('fresh')) { match = 1; tutorialSeen = false; trainingSeen = false; lastLayout = [null, null]; store.set('introSeen', false); store.set('trainingSeen', false); }
if (params.has('match')) { match = Math.max(1, Number(params.get('match')) || 1); if (match > 1) tutorialSeen = true; } // test: ?match=2

const canvas = document.getElementById('c') as HTMLCanvasElement;
const labelsEl = document.getElementById('labels') as HTMLDivElement;
const uiEl = document.getElementById('ui') as HTMLDivElement;

const view = new GameView(canvas, labelsEl);
view.shakeScale = settings.shake;
setMuted(settings.muted);

let game: Game = newGame();
let queue: Command[] = [];
let acc = 0;
let resultShown = false;
let resultTimer = 0;
let selectedCard: Kind | null = null;
let cardDrag: { kind: Kind; id: number; ghost: HTMLDivElement; hot: Slot | null } | null = null;
let riseHeld = false;
let partnerAim: Aim | null = null;
let botOn = params.has('bot');
let speed = params.has('fast') ? 4 : 1;
const botMem = newBotMem();
const net = new Net(role);
const mySlots: Slot[] = role === 'host' ? [0] : role === 'guest' ? [1] : [0, 1];

function newGame(): Game {
  const seed = settings.sameWaves ? 1 : (Math.random() * 1e9) | 0;
  // 1. maç: çan solda, zincir sağda hazır gelir; altın taşlar (germe, rezonans) 2. maçtan itibaren açılır
  const first = match === 1;
  const layout: [Kind | null, Kind | null] = first ? ['bell', 'winch'] : lastLayout;
  const g = createGame({ seed, coop: role !== 'solo', requireMixed: first, anchors: !first, layout });
  return g;
}

// ---------------------------------------------------------------------------
const hud = new Hud(uiEl, {
  onArmDown: (s, ev) => { initAudio(); controls.onArmDown(s, ev); },
  onStart: () => { initAudio(); sfx.ui(); push({ t: 'start' }); },
  onRiseHold: on => { initAudio(); riseHeld = on; push({ t: 'riseHold', on, player: role === 'guest' ? 1 : 0 }); if (on) sfx.rumble(2.2, 0.35); },
  onRestart: () => restart(),
  onSettings: (k, v) => {
    if (k === 'shake') { view.shakeScale = v; store.set('shake', v); }
    if (k === 'muted') { setMuted(v); store.set('muted', v); }
    if (k === 'sameWaves') store.set('sameWaves', v);
    if (k === 'tutorial') { match = 1; tutorialSeen = false; lastLayout = [null, null]; store.set('match', 1); store.set('tutorialSeen', false); store.set('layout', lastLayout); hud.settingsEl.classList.remove('open'); restart(true); startTraining(); }
    if (k === 'intro') { hud.settingsEl.classList.remove('open'); intro.begin(true); }
    if (k === 'log') downloadLog();
    if (k === 'showlog') {
      const box = document.getElementById('logbox') as HTMLTextAreaElement | null;
      if (box) { box.style.display = 'block'; box.value = JSON.stringify(store.get<any[]>('log', []), null, 1); box.select(); }
    }
    if (k === 'coop') startCoop();
  },
  onCardDown: (kind, ev) => startCardDrag(kind, ev),
  onSlotTap: s => slotTap(s),
}, settings);
hud.hideResult();

const controls = new Controls({
  game: () => game,
  push: c => push(c),
  view,
  hud,
  canControl: s => mySlots.includes(s),
  onFeedback: k => {
    if (k === 'tired') hud.hint('Kol dinleniyor, birazdan hazır.', 'tired', 2);
    if (k === 'noArm') hud.hint('Önce alt köşedeki bir düğmeye dokun.', 'noArm', 2.5);
    if (k === 'hooked') { sfx.chainRattle(0, 4, 0.12); hud.hint('Yakalandı. Şimdi götüreceğin yere dokun.', 'hooked', 3); }
    if (k === 'cancel') { sfx.ui(); hud.hint('İptal edildi.', 'cancel', 1.2); }
    if (k === 'miss') hud.hint(game.anchors ? 'Zincir: bir düşmana ya da altın taşa dokun.' : 'Zincir: bir düşmana dokun ve sürükle.', 'miss', 2.5);
  },
}, canvas);

// ---------------------------------------------------------------------------
// Açılış: ilk açılışta tam sinematik, sonrakilerde başlık. Testler ve co-op atlar.
const intro = new Intro({
  onBell: () => sfx.innerBell(),
  onSoftBell: () => sfx.bellTower(0),
  unlockAudio: () => initAudio(),
  shake: a => view.addShake(a),
  onStart: () => {
    store.set('introSeen', true);
    view.landing = 2.5;
  },
});
const skipIntro = ['nointro', 'auto', 'coop', 'bot', 'jump'].some(k => params.has(k));
if (!skipIntro) intro.begin(params.has('intro') || !store.get('introSeen', false));

function push(c: Command) {
  if (role === 'guest') { net.sendCmd(c); return; }
  queue.push(c);
}

// ---------------------------------------------------------------------------
// Kurulum: kart sürükle-bırak ya da dokun-seç

function startCardDrag(kind: Kind, ev: PointerEvent) {
  if (game.phase !== 'setup' || role === 'guest') return;
  initAudio();
  selectedCard = kind;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.innerHTML = ICON[kind];
  ghost.style.left = ev.clientX + 'px';
  ghost.style.top = ev.clientY + 'px';
  document.body.appendChild(ghost);
  cardDrag = { kind, id: ev.pointerId, ghost, hot: null };
}

function slotUnder(x: number, y: number): Slot | null {
  const { w, h } = { w: canvas.clientWidth, h: canvas.clientHeight };
  for (const s of [0, 1] as Slot[]) {
    const p = view.slotScreen(s, w, h);
    if (Math.hypot(p.x - x, p.y - y) < 75) return s;
  }
  return null;
}

window.addEventListener('pointermove', e => {
  if (!cardDrag || e.pointerId !== cardDrag.id) return;
  cardDrag.ghost.style.left = e.clientX + 'px';
  cardDrag.ghost.style.top = e.clientY + 'px';
  cardDrag.hot = slotUnder(e.clientX, e.clientY);
});
window.addEventListener('pointerup', e => {
  if (!cardDrag || e.pointerId !== cardDrag.id) return;
  const { kind, hot, ghost } = cardDrag;
  ghost.remove();
  cardDrag = null;
  if (hot !== null) place(hot, kind);
});

function place(slot: Slot, kind: Kind) {
  push({ t: 'place', slot, kind });
  sfx.place();
  if (game.requireMixed) {
    // ilk maç: diğer yuvaya kalan yapıyı öner
    const other = (1 - slot) as Slot;
    selectedCard = game.layout[other] ? null : kind === 'bell' ? 'winch' : 'bell';
  } else selectedCard = null;
}

function slotTap(s: Slot) {
  if (game.phase !== 'setup' || cardDrag) return;
  initAudio();
  if (selectedCard) { place(s, selectedCard); return; }
  // seçili kart yoksa: yuvadaki yapıyı değiştir
  const cur = game.layout[s];
  place(s, cur === 'bell' ? 'winch' : 'bell');
}

// ---------------------------------------------------------------------------
// Öğretim: ekranı kilitlemeyen, bağlama duyarlı ipuçları. Rezonanstan söz etmez.

const tut = { firstGuardShown: false, wokeBell: false, struckGuard: false, wokeWinch: false, ripped: false, waveStartShown: false, finalShown: false };

function tutorial(g: Game, events: GameEvent[]) {
  if (g.training) return; // eğitimde dersler konuşur
  const teach = match === 1 && !tutorialSeen;
  for (const e of events) {
    if (e.type === 'phase' && e.phase === 'wave' && g.waveIdx === 0 && teach) hud.hint('Kuleler kendiliğinden savunur.', 'w1', 4);
    if (e.type === 'phase' && e.phase === 'wave' && g.waveIdx === 0 && match === 2 && g.anchors && g.layout.includes('winch')) hud.hint('<b>Yeni:</b> köprüdeki altın taşlar açıldı. Zinciri bir taşa dokunarak ger.', 'anch', 6);
    if (e.type === 'phase' && e.phase === 'rise') hud.hint('<b>DOĞRUL</b> düğmesini basılı tut.', 'rise', 30);
    if (e.type === 'phase' && e.phase === 'transform') hud.clearHint('rise');
    if (e.type === 'phase' && e.phase === 'final' && !tut.finalShown) {
      tut.finalShown = true;
      hud.hint('İki kol da senin. Kalkanı parlarken zincir seker; <b>ağır vuruştan sonra AÇIK verdiğinde</b> saldır.', 'final', 7);
    }
    if (e.type === 'phase' && e.phase === 'approach') hud.hint('Şövalye zırhı kollarına şimdilik dayanıyor…', 'appr', 4);
    if (!teach) continue;
    if (e.type === 'awake') {
      const kind = g.arms[e.slot].kind;
      if (kind === 'bell' && !tut.wokeBell) { tut.wokeBell = true; hud.hint('Hedefe sürükle, bırak: <b>çan oraya iner.</b>', 'bell1', 5); }
      if (kind === 'winch' && !tut.wokeWinch) { tut.wokeWinch = true; hud.hint('Bir düşmanı tut, <b>götüreceğin yere sürükle.</b>', 'winch1', 5); }
    }
    if (e.type === 'bellImpact' && !tut.struckGuard) {
      const hitGuard = e.hits.some(id => g.enemies.find(x => x.id === id && x.kind === 'guard' && x.shield));
      if (hitGuard && g.layout.includes('winch')) { tut.struckGuard = true; hud.hint('Muhafız sendeledi! <b>Hemen zincirle sürükle:</b> kalkanı sökülür.', 'guard2', 5); }
    }
    if (e.type === 'chainBlocked' && !tut.ripped) hud.hint('Kalkan zinciri sektirdi. <b>Önce çanla vur.</b>', 'blocked', 4);
    if (e.type === 'shieldRipped') tut.ripped = true;
  }
  if (teach && g.phase === 'wave' && !tut.firstGuardShown && g.stats.armUses === 0) {
    const guard = g.enemies.find(e => e.kind === 'guard' && e.s > L - 34);
    if (guard) {
      tut.firstGuardShown = true;
      const bellSlot = ([0, 1] as Slot[]).find(s => g.arms[s].kind === 'bell');
      hud.hint(`Kalkanlı muhafız geliyor. <b>${bellSlot !== undefined ? 'Çan düğmesine' : 'Alt köşedeki düğmeye'} dokun</b> ve üstüne sürükle.`, 'guard1', 8);
      if (bellSlot !== undefined) hud.armBtns[bellSlot].classList.add('pulse');
    }
  }
  if (g.stats.armUses > 0) hud.armBtns.forEach(b => b.classList.remove('pulse'));
}

// ---------------------------------------------------------------------------
// Ses

function audioFor(g: Game, events: GameEvent[]) {
  const pan = (x: number) => x / 18;
  for (const e of events) {
    switch (e.type) {
      case 'bellWindup': sfx.bellWindup(pan(e.x)); break;
      case 'bellImpact': sfx.bellHeavy(pan(e.x)); if (e.resonance) sfx.resonanceStart(pan(e.x)); break;
      case 'towerPulse': sfx.bellTower(e.slot === 0 ? -0.5 : 0.5); break;
      case 'towerGrab': sfx.chainRattle(e.slot === 0 ? -0.4 : 0.4, 5, 0.1); if (e.blocked) sfx.clang(0); break;
      case 'chainPulled': sfx.chainRattle(pan(e.x), 8, 0.18); break;
      case 'chainBlocked': sfx.clang(0); break;
      case 'shieldRipped': sfx.rip(0); break;
      case 'chainAnchored': sfx.chainTaut(e.slot === 0 ? -0.3 : 0.3); break;
      case 'resonanceHit': sfx.resonancePing(e.frac, e.order, pan(e.x)); break;
      case 'wakeStart': sfx.thud(e.slot === 0 ? -0.5 : 0.5, 0.25); break;
      case 'leak': sfx.leak(); break;
      case 'knock': sfx.knock(); break;
      case 'innerBell': sfx.innerBell(); break;
      case 'giantHit': sfx.thud(0, 0.9); break;
      case 'plantCracked': sfx.clang(0); break;
      case 'phase':
        if (e.phase === 'transform') sfx.rumble(5, 0.7);
        if (e.phase === 'won') sfx.win();
        if (e.phase === 'lost') sfx.lose();
        break;
    }
  }
}

// ---------------------------------------------------------------------------
// Maç sonu, yeniden başlatma, kayıt

function onEnd(g: Game) {
  const entry = {
    t: new Date().toISOString(), match, win: g.result?.win, reason: g.result?.reason, layout: g.layout,
    time: Math.round(g.time), firstArmUseT: g.stats.firstArmUseT === null ? null : Math.round(g.stats.firstArmUseT),
    resonances: g.stats.resonances, resonanceHits: g.stats.resonanceHits, shieldRips: g.stats.shieldRips,
    chainBlocked: g.stats.chainBlocked, armUses: g.stats.armUses, leaks: g.stats.leaks, gateHp: g.gateHp, giantHp: g.giantHp,
  };
  const log = store.get<any[]>('log', []);
  log.push(entry);
  store.set('log', log.slice(-100));
  if (match === 1) { tutorialSeen = true; store.set('tutorialSeen', true); }
  lastLayout = [...g.layout] as [Kind, Kind];
  store.set('layout', lastLayout);
}

function showResult() {
  hud.showResult(resultHtml(game, match, settings.sameWaves));
  document.getElementById('restart')?.addEventListener('click', () => restart());
  const chk = document.getElementById('sameWaves') as HTMLInputElement | null;
  chk?.addEventListener('change', () => { settings.sameWaves = chk.checked; store.set('sameWaves', chk.checked); hud.renderSettings(); });
}

let restartLock = 0;
function restart(keepMatch = false, force = false) {
  if (!force && performance.now() < restartLock) return; // art arda basışlar tek maç sayılır
  restartLock = performance.now() + 600;
  if (!keepMatch) { match++; store.set('match', match); }
  game = newGame();
  queue = [];
  resultShown = false;
  resultTimer = 0;
  selectedCard = match === 1 ? 'bell' : null;
  riseHeld = false;
  Object.keys(tut).forEach(k => ((tut as any)[k] = false));
  controls.reset();
  view.resetVisuals();
  hud.hideResult();
  hud.clearHint();
  updateGhosts();
  if (role === 'host') net.sendReset();
}

// ---------------------------------------------------------------------------
// Rehberli eğitim (ilk açılışta; ayarlardan yeniden)
const lessons = new Lessons({
  view, hud, root: uiEl, canvas,
  onFinish: () => {
    trainingSeen = true;
    store.set('trainingSeen', true);
    hud.armBtns.forEach(b => b.classList.remove('pulse'));
    restart(true, true);
  },
});

function startTraining() {
  if (role !== 'solo') return;
  controls.reset();
  view.resetVisuals();
  hud.hideResult();
  hud.clearHint();
  queue = [];
  game = lessons.start();
  updateGhosts();
}

function updateGhosts() {
  if (game.training) { view.setGhosts([]); return; }
  // sonraki dalganın ilk gruplarının silüetleri köprü girişinde
  const idx = game.phase === 'intermission' ? 1 : 0;
  const kinds: string[] = [];
  for (const gr of WAVES[idx].slice(0, 3)) for (let i = 0; i < gr.count; i++) kinds.push(gr.kind);
  view.setGhosts(kinds);
}

function downloadLog() {
  const log = store.get<any[]>('log', []);
  const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'manastir-oturum-kaydi.json';
  a.click();
}

// ---------------------------------------------------------------------------
// Co-op (aynı bilgisayarda iki pencere)

function startCoop() {
  const url = new URL(location.href);
  url.searchParams.set('coop', 'guest');
  window.open(url.toString(), 'manastir-guest', 'width=1100,height=640');
  url.searchParams.set('coop', 'host');
  location.href = url.toString();
}

net.onCmd = c => { if (role === 'host') queue.push(c); };
net.onAim = a => { partnerAim = a; };
net.onState = (g, events) => {
  if (role !== 'guest') return;
  game = g;
  view.onEvents(game, events);
  audioFor(game, events);
  tutorial(game, events);
};
net.onReset = () => { if (role === 'guest') { view.resetVisuals(); controls.reset(); hud.hideResult(); resultShown = false; } };

// ---------------------------------------------------------------------------
// Klavye

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'Digit1') controls.selectKey(0);
  if (e.code === 'Digit2') controls.selectKey(1);
  if (e.code === 'Escape') controls.escape();
  if (e.code === 'Space') { e.preventDefault(); if (game.phase === 'rise' && !riseHeld) { riseHeld = true; initAudio(); push({ t: 'riseHold', on: true, player: role === 'guest' ? 1 : 0 }); sfx.rumble(2.2, 0.35); } }
  if (e.code === 'KeyR' && (game.phase === 'won' || game.phase === 'lost') && role !== 'guest') restart();
  if (e.code === 'Enter' && game.phase === 'setup') push({ t: 'start' });
});
window.addEventListener('keyup', e => {
  if (e.code === 'Space' && riseHeld) { riseHeld = false; push({ t: 'riseHold', on: false, player: role === 'guest' ? 1 : 0 }); }
});

// ---------------------------------------------------------------------------
// Döngü

function resize() { view.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();
selectedCard = match === 1 && !lastLayout[0] ? 'bell' : null;
updateGhosts();
// ilk açılışta (ya da ?training ile) eğitim başlar; testler ve co-op atlar
if (role === 'solo' && (params.has('training') || (!trainingSeen && !['auto', 'bot', 'jump', 'match'].some(k => params.has(k))))) startTraining();

// Test kısayolu: ?auto=bell,winch → dizilimi kur ve dalgayı başlat
if (params.get('auto') && role !== 'guest') {
  const [a, b] = params.get('auto')!.split(',') as Kind[];
  queue.push({ t: 'place', slot: 0, kind: a }, { t: 'place', slot: 1, kind: b }, { t: 'start' });
  if (params.get('jump') === 'final') {
    step(game, queue, 0);
    queue = [];
    game.waveIdx = 1; game.spawnCursor = 99; game.enemies = [];
  }
}

let last = performance.now();
let frameEvents: GameEvent[] = [];
function frame(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000); // arka plandan dönünce büyük sıçrama olmasın
  last = now;
  frameEvents = [];

  // açılış ya da oyun ortasında dik ekran: oyun duraklar
  view.camOverride = intro.update(dt);
  const paused = intro.blocking;
  if (paused) acc = 0;

  if (role !== 'guest' && !paused) {
    acc += dt * speed;
    let first = true;
    while (acc >= DT) {
      const cmds = first ? queue : [];
      if (botOn) cmds.push(...botCommands(game, botMem, { useResonance: params.get('bot') === 'res' }));
      const ev = step(game, cmds, DT);
      if (first) { queue = []; first = false; }
      frameEvents.push(...ev);
      acc -= DT;
    }
    if (queue.length && game.phase === 'setup') { frameEvents.push(...step(game, queue, 0)); queue = []; }
    view.onEvents(game, frameEvents);
    audioFor(game, frameEvents);
    tutorial(game, frameEvents);
    if (lessons.active) lessons.update(dt, frameEvents);
    if (role === 'host') net.sendState(game, frameEvents);
  }

  // kurulum önizlemesi
  if (game.phase === 'setup') {
    const hot = cardDrag?.hot ?? null;
    view.setPreview(hot, cardDrag ? cardDrag.kind : null);
  } else view.setPreview(null, null);
  if (frameEvents.some(e => e.type === 'phase' && e.phase === 'intermission')) updateGhosts();

  const aim = controls.update(dt);
  view.aims = [];
  if (aim) view.aims.push(aim);
  if (aim && role !== 'solo') net.sendAim(aim);
  if (!aim && role !== 'solo') net.sendAim(null);
  if (partnerAim) view.aims.push({ ...partnerAim, color: 0xb38cff });
  view.update(game, dt);

  const W = canvas.clientWidth, H = canvas.clientHeight;
  hud.update(game, dt, {
    selected: controls.selected,
    slotScreen: s => view.slotScreen(s, W, H),
    dragHot: cardDrag?.hot ?? null,
    selectedCard,
    match,
    partnerSlot: role === 'solo' ? null : (role === 'host' ? 1 : 0),
    coopRole: role === 'host' ? 'Co-op · Sen: Sol kol (mor nişan: arkadaşın)' : role === 'guest' ? 'Co-op · Sen: Sağ kol (mor nişan: arkadaşın)' : null,
  });
  // partner nişanı (DOM)
  if ((game.phase === 'won' || game.phase === 'lost') && !resultShown) {
    resultTimer += dt;
    if (resultTimer > 1.4) {
      resultShown = true;
      if (role !== 'guest') onEnd(game);
      showResult();
      if (role === 'guest') document.getElementById('restart')?.setAttribute('disabled', 'true');
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Ana ekrana eklenince çevrimdışı da açılsın (yalnızca kendi alanında; yayın görüntüleyicisinde değil)
try {
  const embedded = window.self !== window.top;
  if (!embedded && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
} catch { /* yok say */ }

// Test ve gözlem için küçük bir arayüz
(window as any).manastir = {
  get game() { return game; },
  push,
  restart,
  setBot(on: boolean) { botOn = on; },
  setSpeed(n: number) { speed = n; },
  enemyScreen(id: number) {
    const e = game.enemies.find(x => x.id === id);
    if (!e) return null;
    const p = enemyPos(e);
    return view.worldToScreen(new (view.camera.position.constructor as any)(p.x, 0.8, p.z), canvas.clientWidth, canvas.clientHeight);
  },
  worldScreen(x: number, y: number, z: number) { return view.worldToScreen(new (view.camera.position.constructor as any)(x, y, z), canvas.clientWidth, canvas.clientHeight); },
  C, isPreFinal, KIND_NAME, ANCHORS, PULLEY,
  get selected() { return controls.selected; },
  lessons,
  intro,
  view,
};
