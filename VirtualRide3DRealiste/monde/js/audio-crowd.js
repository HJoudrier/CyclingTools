/* Virtual Ride 3D Réaliste — le public, sans boucle. Un enregistrement qui tourne se reconnaît dès le deuxième tour : ici,
   - Texture : une nappe (clameur, applaudissements) cousue au fil de l'eau ; chaque point est un passage pris au hasard dans une des prises, à une
     vitesse et à un niveau un peu différents, fondu dans le suivant. Même usage qu'une boucle (js/audio-core.js, Loop) : set, stop ;
   - Fans : les gens que l'on distingue, un par un, à leur place au bord de la route : deux mains qui claquent, un cri, un sifflet, une cloche, des
     bâtons gonflables, un tambour, une poire, une trompette, et de temps en temps une corne de brume. Leur niveau, leur côté et leur hauteur suivent
     le passage du coureur ;
   - Bag : on tire sans remise, pour ne pas entendre deux fois de suite la même chose. */
import { hear, doppler, clamp } from './audio-dsp.js';

const MUTE = 0.0015, LINGER = 2, FADE = 0.9;
const RISE = new Float32Array(33), FALL = new Float32Array(33);
for (let i = 0; i < 33; i++) { RISE[i] = Math.sin(i / 32 * Math.PI / 2); FALL[i] = Math.cos(i / 32 * Math.PI / 2); }

/** Tirage sans remise des nombres 0 à n − 1 ; le premier d'un tour n'est jamais le dernier du précédent. */
export class Bag {
  constructor(n, rnd = Math.random) { this.n = n; this.rnd = rnd; this.l = []; this.last = -1; }
  next() {
    if (!this.l.length) {
      for (let i = 0; i < this.n; i++) this.l.push(i);
      for (let i = this.n - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.l[i], this.l[j]] = [this.l[j], this.l[i]]; }
      if (this.n > 1 && this.l[this.n - 1] === this.last) this.l.unshift(this.l.pop());
    }
    return (this.last = this.l.pop());
  }
}

/** Un passage d'une nappe : {take, at, len, rate, gain}, loin du précédent quand c'est la même prise. spans : [[début, fin]] (s) utiles de chaque prise. */
export function stitch(spans, bag, prev, rnd = Math.random) {
  const take = bag.next(), [a, b] = spans[take], rate = 0.9 + 0.22 * rnd(), len = Math.min(2.4 + 3.4 * rnd(), (b - a) / rate * 0.8), room = Math.max(0, b - a - len * rate);
  let at = a + room * rnd();
  if (prev && prev.take === take) for (let k = 0; k < 6 && Math.abs(at - prev.at) < Math.min(2, room / 3); k++) at = a + room * rnd();
  return { take, at, len, rate, gain: 0.72 + 0.4 * rnd() };
}

/** Nappe sans fin ni retour. takes : tampons (buf.tour : partie utile) ; opt : {type, freq, q, pan, send}, comme Loop. */
export class Texture {
  constructor(mx, takes, bus, opt = {}) {
    this.mx = mx; this.takes = takes.filter(Boolean); this.bus = bus; this.o = opt; this.n = null; this.r = 1; this.offT = 0;
    this.spans = this.takes.map((b) => b.tour || [0, b.duration]); this.bag = new Bag(this.takes.length);
  }

  _open() {
    const { mx, o } = this, C = mx.ctx, g = C.createGain(), n = this.n = { all: [g], src: [], g, v: 0, pv: 0, next: 0, prev: null };
    let x = n.in = g;
    g.gain.value = 0;
    if (o.type) { const f = C.createBiquadFilter(); f.type = o.type; f.frequency.value = o.freq; f.Q.value = o.q || 0.5; f.connect(g); n.in = f; n.all.push(f); }
    if (o.pan && C.createStereoPanner) { n.p = C.createStereoPanner(); x.connect(n.p); x = n.p; n.all.push(x); }
    x.connect(mx.bus[this.bus]);
    if (o.send) { const e = C.createGain(); e.gain.value = o.send; g.connect(e); e.connect(mx.send); n.all.push(e); }
    mx.loops.add(this);
  }

  /** Le passage suivant commence pendant que le précédent s'efface. */
  _sew(t) {
    const n = this.n, C = this.mx.ctx, k = n.prev = stitch(this.spans, this.bag, n.prev), at = Math.max(t, n.next - FADE), src = C.createBufferSource(), e = C.createGain();
    src.buffer = this.takes[k.take]; src.playbackRate.value = k.rate * this.r;
    const up = new Float32Array(RISE), down = new Float32Array(FALL); for (let i = 0; i < 33; i++) { up[i] *= k.gain; down[i] *= k.gain; }
    e.gain.value = 0; e.gain.setValueCurveAtTime(up, at, FADE); e.gain.setValueCurveAtTime(down, at + k.len - FADE, FADE);
    src.connect(e); e.connect(n.in); src.start(at, k.at); src.stop(at + k.len + 0.05);
    const one = { src, e }; n.src.push(one); src.onended = () => { src.disconnect(); e.disconnect(); n.src = n.src.filter((q) => q !== one); };
    n.next = at + k.len;
  }

  set(gain, tc = 0.12, rate, hz, pan) {
    if (rate) this.r = rate;
    const t = this.mx.ctx.currentTime, on = gain >= MUTE && this.takes.length > 0;
    if (!on && !this.n) return;
    if (!this.n) this._open();
    const n = this.n, v = on ? gain : 0;
    if (on) this.offT = 0; else if (!this.offT) this.offT = t + LINGER + 5 * tc; else if (t > this.offT) { this.stop(); return; }
    if (v !== n.v && (v === 0 || Math.abs(v - n.v) > 0.04 * n.v)) { n.v = v; n.g.gain.setTargetAtTime(v, t, tc); }
    if (n.p && pan !== undefined && Math.abs(pan - n.pv) > 0.03) { n.pv = pan; n.p.pan.setTargetAtTime(pan, t, 0.1); }
    if (t > n.next - FADE - 0.6) this._sew(t);
  }

  stop() { const n = this.n; if (!n) return; this.n = null; this.offT = 0; for (const k of n.src) { k.src.onended = null; k.src.stop(); k.src.disconnect(); k.e.disconnect(); } for (const x of n.all) x.disconnect(); this.mx.loops.delete(this); }
}

/** Ce que l'on distingue dans la foule : part du tirage, niveau, distance de référence (m), écart de vitesse de lecture. Un cri est un bref passage d'une clameur. */
export const KINDS = {
  hands: { p: 0.44, gain: 0.5, ref: 6, vary: 0.24 }, cry: { p: 0.24, gain: 0.42, ref: 7, vary: 0.4 }, whistle: { p: 0.10, gain: 0.22, ref: 8, vary: 0.2 }, shake: { p: 0.10, gain: 0.3, ref: 7, vary: 0.3 },
  sticks: { p: 0.06, gain: 0.42, ref: 7, vary: 0.16 }, drum: { p: 0.03, gain: 0.5, ref: 9, vary: 0.1 }, toot: { p: 0.03, gain: 0.3, ref: 8, vary: 0.14 }, horn: { p: 0, gain: 0.5, ref: 15, vary: 0.05 },
};
const MAX = 7;                            // sons de spectateurs à la fois

export class Fans {
  /** B : banque (B.fans : {sorte: [tampons]}). */
  constructor(mx, B, rnd = Math.random) {
    this.mx = mx; this.F = B.fans || {}; this.rnd = rnd; this.on = []; this.t = 0; this.next = 0.3; this.hornT = 6 + 14 * rnd(); this.h = {};
    this.bags = {}; for (const k of Object.keys(KINDS)) if (this.F[k] && this.F[k].length) this.bags[k] = new Bag(this.F[k].length, rnd);
    this.last = '';
  }

  /** Sorte suivante : selon les parts, mais jamais trois fois la même de suite. */
  kind() {
    for (let k = 0; k < 8; k++) {
      let x = this.rnd(), pick = 'hands'; for (const [n, o] of Object.entries(KINDS)) { x -= o.p; if (x < 0) { pick = n; break; } }
      if (!this.bags[pick] || this.last === pick + pick) continue;
      this.last = this.last.startsWith(pick) ? pick + pick : pick; return pick;
    }
    return this.bags.hands ? 'hands' : null;
  }

  /** Fait sonner une sorte, à la place p ({x, y, z}) ou au côté pan quand elle n'en a pas (salle, arrivée). */
  play(kind, { p = null, pan = 0, gain = 1, when = 0, send = 0.45 } = {}) {
    if (!this.bags[kind]) return null;
    const { mx, rnd } = this, K = KINDS[kind], C = mx.ctx, buf = this.F[kind][this.bags[kind].next()], rate = 1 + K.vary * (rnd() - 0.5), t = C.currentTime + when, src = C.createBufferSource(), g = C.createGain(), o = { kind, p, src, g, rate, r: rate, v: -1, pv: 9, base: K.gain * gain * (0.7 + 0.5 * rnd()), ref: K.ref, pan };
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = 0; src.connect(g); let x = g;
    if (C.createStereoPanner) { o.sp = C.createStereoPanner(); g.connect(o.sp); x = o.sp; }
    x.connect(mx.bus.public);
    if (send) { o.e = C.createGain(); o.e.gain.value = send; g.connect(o.e); o.e.connect(mx.send); }
    if (kind === 'cry') {        // un morceau de clameur, qui monte et retombe
      const a = buf.tour ? buf.tour[0] : 0, b = buf.tour ? buf.tour[1] : buf.duration, len = 0.7 + 1.5 * rnd(), env = C.createGain(); src.disconnect(); src.connect(env); env.connect(g); o.env = env;
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + 0.18 * len); env.gain.setValueAtTime(1, t + 0.5 * len); env.gain.linearRampToValueAtTime(0, t + len);
      src.start(t, a + Math.max(0, b - a - 1.3 * len) * rnd()); src.stop(t + len + 0.05);
    } else src.start(t);
    src.onended = () => { for (const q of [src, g, o.sp, o.e, o.env]) if (q) q.disconnect(); this.on = this.on.filter((q) => q !== o); };
    this.on.push(o); this._place(o, t, true);
    return o;
  }

  _place(o, t, first) {
    let v = o.base, pan = o.pan, rate = o.rate;
    if (o.p) {
      const e = this.mx.ear, h = hear(e, o.p, o.ref, 1.15, 0, this.h); v *= h.gain; pan = h.pan;
      const dx = e.x - o.p.x, dy = e.y - o.p.y, dz = e.z - o.p.z, d = Math.max(1, Math.hypot(dx, dy, dz)), lv = this.lv; if (lv) rate *= doppler(0, -(lv.x * dx + lv.y * dy + lv.z * dz) / d);
    }
    if (first) { o.v = v; o.g.gain.value = v; if (o.sp) { o.pv = pan; o.sp.pan.value = pan; } return; }
    if (Math.abs(v - o.v) > 0.05 * o.v) { o.v = v; o.g.gain.setTargetAtTime(v, t, 0.06); }
    if (o.sp && Math.abs(pan - o.pv) > 0.03) { o.pv = pan; o.sp.pan.setTargetAtTime(pan, t, 0.06); }
    if (Math.abs(rate - o.r) > 0.008 * o.r) { o.r = rate; o.src.playbackRate.setTargetAtTime(rate, t, 0.05); }
  }

  /**
   * near : spectateurs proches [{x, y, z}] (vide : personne ; null : une salle, sans place précise) ; amb : ferveur (0–1) ; many : combien ils sont (0–1) ;
   * lv : vitesse de l'auditeur ; few : l'appareil peine, presque rien.
   */
  update(dt, near, amb, many, lv, few) {
    this.t += dt; this.lv = lv; const t = this.mx.ctx.currentTime, { rnd } = this;
    for (const o of this.on) if (o.p) this._place(o, t);
    if (near && !near.length) return;
    const where = () => { if (!near) return { pan: rnd() * 1.7 - 0.85, send: 0.8 }; const c = near[Math.floor(near.length * rnd() ** 1.5)]; return { p: { x: c.x, y: c.y + 1.5, z: c.z } }; };
    if (this.t > this.next) {
      this.next = this.t + (0.12 + 0.9 * rnd()) / (0.35 + 1.6 * many + 0.9 * amb);
      if (this.on.length < (few ? 2 : MAX)) { const k = this.kind(); if (k) this.play(k, { ...where(), gain: 0.55 + 0.6 * amb }); }
    }
    // la corne de brume : rare, et seulement là où il y a du monde
    if (this.t > this.hornT) { this.hornT = this.t + 14 + 38 * rnd() * (1.3 - clamp(many, 0, 1)); if (many > 0.25) this.play('horn', { ...where(), gain: 0.7 + 0.4 * amb, send: 0.7 }); }
  }

  /** Grand moment (arrivée, attaque devant le public) : une volée de cris, de sifflets et deux ou trois cornes. force : 0–1. */
  burst(force = 1) {
    const { rnd } = this, n = Math.round(5 + 7 * force);
    for (let i = 0; i < n; i++) { const k = this.kind(); if (k) this.play(k, { pan: rnd() * 1.6 - 0.8, gain: 0.5 + 0.4 * force, when: 2.8 * rnd() * (i / n + 0.3), send: 0.6 }); }
    if (force > 0.7) for (const w of [0.3, 1.5 + rnd(), 3 + 1.5 * rnd()].slice(0, 2 + Math.round(rnd()))) this.play('horn', { pan: rnd() * 1.4 - 0.7, gain: 0.5, when: w, send: 0.7 });
  }

  stop() { for (const o of this.on) { o.src.onended = null; o.src.stop(); for (const q of [o.src, o.g, o.sp, o.e, o.env]) if (q) q.disconnect(); } this.on = []; }
}
