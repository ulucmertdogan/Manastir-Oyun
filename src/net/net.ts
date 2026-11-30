// Co-op denemesi: aynı bilgisayarda iki pencere, BroadcastChannel ile.
// Ev sahibi simülasyonu yürütür; misafir komut gönderir, durumu alır.
import type { Aim } from '../render/view';
import type { Command, Game, GameEvent } from '../sim/types';

export type NetRole = 'solo' | 'host' | 'guest';

type Msg =
  | { k: 'cmd'; c: Command }
  | { k: 'state'; g: Game; ev: GameEvent[] }
  | { k: 'aim'; from: NetRole; a: Aim | null }
  | { k: 'reset' }
  | { k: 'hello'; from: NetRole };

export class Net {
  ch: BroadcastChannel | null = null;
  onCmd: (c: Command) => void = () => {};
  onState: (g: Game, ev: GameEvent[]) => void = () => {};
  onAim: (a: Aim | null) => void = () => {};
  onReset: () => void = () => {};
  connected = false;
  private lastAim = '';

  constructor(public role: NetRole) {
    if (role === 'solo') return;
    try {
      this.ch = new BroadcastChannel('manastir-coop');
      this.ch.onmessage = e => this.recv(e.data as Msg);
      this.post({ k: 'hello', from: role });
    } catch {
      this.ch = null; // bu ortamda pencereler arası kanal yok
    }
  }

  private post(m: Msg) { try { this.ch?.postMessage(m); } catch { /* yok say */ } }

  private recv(m: Msg) {
    this.connected = true;
    if (m.k === 'cmd' && this.role === 'host') this.onCmd(m.c);
    if (m.k === 'state' && this.role === 'guest') this.onState(m.g, m.ev);
    if (m.k === 'aim' && m.from !== this.role) this.onAim(m.a);
    if (m.k === 'reset' && this.role === 'guest') this.onReset();
    if (m.k === 'hello' && m.from !== this.role) { this.connected = true; if (m.from === 'guest') this.post({ k: 'hello', from: this.role }); }
  }

  sendCmd(c: Command) { this.post({ k: 'cmd', c }); }
  sendState(g: Game, ev: GameEvent[]) { this.post({ k: 'state', g, ev }); }
  sendReset() { this.post({ k: 'reset' }); }
  sendAim(a: Aim | null) {
    const key = a ? `${a.slot}|${a.mode}|${a.x.toFixed(2)}|${a.z.toFixed(2)}|${a.targetId ?? ''}|${a.snapped ? 1 : 0}` : 'null';
    if (key === this.lastAim) return;
    this.lastAim = key;
    this.post({ k: 'aim', from: this.role, a });
  }
}
