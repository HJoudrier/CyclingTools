/* Virtual Ride 3D Réaliste — manette (API Gamepad : manettes Xbox, PlayStation, et le navigateur des consoles de salon). Les commandes
   sont relayées telles quelles à l'écran de course (bridge.js, padRaw : steer-input.js les interprète) ou jouées par la démonstration (demo.js) :
     gâchette droite / gauche : puissance + / − (plus on appuie, plus ça monte vite) ; croix ↑ ↓ : ±10 W (±50 W avec LB) ;
     croix ← → : changer de place sur la route ; A : sprint ; B : roue libre ; X : manger ; L3 : boire ; R3 : ravitaillement ;
     RB : tactique suivante (1 → 9) ; Y : caméra ; Vue (Back) : pilote automatique ; Menu (Start) : pause.
   Dans la course, ses commandes sont celles de steer-input.js (PAD_ACTIONS), les mêmes qu'au casque ; celles ci-dessus sont celles de la démonstration.
   Les boutons sont relevés toutes les 4 ms, pas seulement à chaque image : un appui plus bref qu'une image n'est jamais perdu, deux
   appuis dans la même image comptent pour deux. Un appui donné pendant que le jeu est occupé est gardé un quart de seconde. */
import { trad } from './langue.js';
const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const k = (key, code, shift) => ({ key, code, shift: !!shift });
const SAMPLE_MS = 4;
export const HOLD = 0.25;      // s : durée de vie d'un appui en attente

/** File des appuis : relevés à tout moment (press), servis dans l'ordre (take) s'ils ne sont pas périmés. */
export class InputBuffer {
  constructor(hold = HOLD, max = 32) { this.hold = hold; this.max = max; this.q = []; }
  press(btn, t, shift) { if (this.q.length >= this.max) this.q.shift(); this.q.push({ btn, t, shift: !!shift }); }
  /** Appui suivant encore valable à l'instant t (s), ou null. */
  take(t) { while (this.q.length) { const o = this.q.shift(); if (t - o.t <= this.hold) return o; } return null; }
  clear() { this.q.length = 0; }
}

/** Fronts montants d'une manette entre deux relevés (seuil avec hystérésis : 0,5 pour appuyer, 0,35 pour relâcher). */
export class EdgeSampler {
  constructor() { this.down = []; }
  sample(values, t, buffer) {
    const lb = values[BTN.LB] > 0.5;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!this.down[i] && v > 0.5) { this.down[i] = true; buffer.press(i, t, lb); } else if (this.down[i] && v < 0.35) this.down[i] = false;
    }
  }
}

/** Réponse d'une gâchette : zone morte de 12 %, puis progression douce au début. */
export function triggerCurve(v) { const x = Math.max(0, (Math.abs(v) - 0.12) / 0.88); return Math.sign(v) * Math.min(1, x * (0.45 + 0.55 * x)); }

export class Pad {
  constructor() {
    this.buffer = new InputBuffer();
    this.edges = new EdgeSampler();
    this.repeat = {};
    this.values = [];
    this.trig = 0;
    this.tactic = 0;
    this.connected = false;
    this.gp = null;
    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      const app = window.VR3R;
      if (app && app.toast) app.toast(app.driver && app.driver.padRaw ? trad('🎮 Manette connectée<small>RT : puissance · LB RB : consigne · B maintenu : dans la roue · A à répétition : sprint</small>') : trad('🎮 Manette connectée<small>gâchettes : puissance · croix : ±10 W et place · Y : caméra</small>'), 3200);
      this.id = e.gamepad && e.gamepad.id;
      if (!this.timer) this.timer = setInterval(() => this.read(), SAMPLE_MS);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.connected = !!this.pick();
      if (!this.connected) { clearInterval(this.timer); this.timer = 0; this.gp = null; this.values.length = 0; this.buffer.clear(); }
    });
  }

  pick() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    let any = null;
    for (const p of pads) if (p && p.connected) { if (p.mapping === 'standard') return p; any = any || p; }
    return any;
  }

  /** Relevé de la manette (toutes les 4 ms, et au début de chaque image). */
  read() {
    const gp = this.gp = this.pick();
    if (!gp) return false;
    const V = this.values, B = gp.buttons;
    V.length = B.length;
    for (let i = 0; i < B.length; i++) V[i] = typeof B[i] === 'object' ? B[i].value : B[i];
    this.edges.sample(V, performance.now() / 1000, this.buffer);
    return true;
  }

  poll(dt, driver) {
    if (!this.connected || !driver || !driver.pad || !this.read()) return;
    if (driver.padRaw) { this.buffer.clear(); driver.padRaw(this.gp); return; }      // dans la course, c'est l'écran de course qui interprète la manette
    if (driver.ready === false) return;                 // monde en construction : l'appui attend (0,25 s au plus)
    const now = performance.now() / 1000, V = this.values;
    for (let o; (o = this.buffer.take(now));) this.command(o.btn, o.shift, driver);
    // croix ↑ ↓ maintenue : répétition
    for (const b of [BTN.UP, BTN.DOWN]) {
      if (!(V[b] > 0.5)) { this.repeat[b] = 0.45; continue; }
      this.repeat[b] -= dt;
      if (this.repeat[b] <= 0) { this.command(b, V[BTN.LB] > 0.5, driver); this.repeat[b] = 0.12; }
    }
    // gâchettes : rythme des pas de 10 W selon l'appui
    const t = triggerCurve((V[BTN.RT] || 0) - (V[BTN.LT] || 0));
    if (t !== 0) {
      this.trig -= dt;
      if (this.trig <= 0) { driver.pad('power', t > 0 ? 10 : -10); this.trig = 0.26 - 0.2 * Math.abs(t); }
    } else this.trig = 0;
  }

  command(b, shift, driver) {
    const send = (kk) => driver.pad('key', kk);
    if (b === BTN.UP) driver.pad('power', shift ? 50 : 10);
    else if (b === BTN.DOWN) driver.pad('power', shift ? -50 : -10);
    else if (b === BTN.LEFT) driver.pad('lane', -1);
    else if (b === BTN.RIGHT) driver.pad('lane', 1);
    else if (b === BTN.Y) driver.pad('camera');
    else if (b === BTN.A) send(k('s', 'KeyS'));
    else if (b === BTN.B) send(k('0', 'Digit0'));
    else if (b === BTN.X) send(k('m', 'KeyM'));
    else if (b === BTN.L3) send(k('b', 'KeyB'));
    else if (b === BTN.R3) send(k('r', 'KeyR'));
    else if (b === BTN.BACK) send(k('a', 'KeyA'));
    else if (b === BTN.START) send(k(' ', 'Space'));
    else if (b === BTN.RB) { this.tactic = this.tactic % 9 + 1; send(k(String(this.tactic), 'Digit' + this.tactic)); }
  }

  /** Vibration (0–1 par moteur) pendant ms millisecondes ; triggers : gâchettes à retour de force, si la manette en a. */
  rumble(strong, weak, ms, triggers) {
    const a = this.gp && this.gp.vibrationActuator;
    if (!a || !a.playEffect) return false;
    const o = this._fx || (this._fx = { startDelay: 0 });
    o.duration = ms; o.strongMagnitude = strong; o.weakMagnitude = weak;
    const trig = triggers > 0 && a.effects && a.effects.includes && a.effects.includes('trigger-rumble');
    o.leftTrigger = trig ? triggers : 0; o.rightTrigger = trig ? triggers : 0;
    const p = a.playEffect(trig ? 'trigger-rumble' : 'dual-rumble', o);
    if (p && p.catch) p.catch(() => {});
    return true;
  }
}
