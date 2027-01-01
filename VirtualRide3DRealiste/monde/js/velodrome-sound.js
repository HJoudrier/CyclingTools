/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le son du vélodrome : le grondement creux des boyaux sur le bois, le sifflement des roues pleines, l'air, le peloton tout proche,
   et surtout la salle : une clameur qui ne s'arrête jamais, monte à chaque sprint et explose à l'arrivée, les applaudissements en cadence, la cloche.
   Même table de mixage que js/sound.js ; ni nature, ni roue libre (pignon fixe). Les commentateurs racontent la piste : js/commentary-piste.js. */
import { Sound } from './sound.js';
import { Loop } from './audio-core.js';
import { TrackCommentary } from './commentary-piste.js';
import { windTone, heartTone, mixTargets, micro, clamp } from './audio-dsp.js';

/** Un coup de la cloche du vélodrome, une cloche à main : le choc du battant, puis les partiels du bronze (850 Hz et au-dessus, là où la salle laisse la place). */
export function brass(rate) {
  const d = new Float32Array(Math.floor(rate * 2.2)); let r = 12345;
  for (const [m, a, k] of [[1, 0.8, 1.6], [1.19, 0.4, 2.2], [2, 1, 2.4], [2.52, 0.5, 3.4], [3.01, 0.8, 3.8], [4.17, 0.55, 6], [5.43, 0.4, 9], [6.8, 0.25, 14]])
    for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] += a * Math.exp(-t * k) * Math.sin(6.28318 * 850 * m * t + m); }
  for (let i = 0; i < 0.03 * rate; i++) { r = (r * 16807) % 2147483647; d[i] += 1.4 * Math.exp(-i / rate * 180) * (r / 1073741824 - 1); }
  let x = 0; for (const v of d) x = Math.max(x, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] *= 0.9 / x * Math.min(1, i / 12);
  return d;
}

/** Coups de cloche : on la secoue tout le long du passage pour le dernier tour, plus brièvement pour un sprint ou une élimination. [s, force] */
export function peal(last) { return Array.from({ length: last ? 14 : 8 }, (_, i) => [i * 0.23 + 0.02 * (i % 2), i % 2 ? 0.8 : 1]); }

export class TrackSound extends Sound {
  get trains() { return false; }

  constructor(ctx) {
    super(ctx);
    this.hall = true; this.x = 0;
    this.skip = new Set(['freewheel', 'gravel', 'rain', 'splash', 'bottle', 'stream', 'bells', 'thunder', 'roar', 'crickets', 'owl', 'birds']);
  }

  talker(mx) { return new TrackCommentary(mx); }

  /** Un fait de course à raconter ; reçu avant que le son soit prêt, il attend un peu. */
  fact(f) { if (this.talk) { if (this.voiceOn) this.talk.fact(f); } else (this.early || (this.early = [])).push({ f, t: performance.now() }); }

  async start() {
    await super.start();
    if (!this.mx) return;
    const mx = this.mx, B = this.B; B.brass = mx.buffer(brass(24000), 24000);
    const L = (b, bus, o) => new Loop(mx, b, bus, o);
    this.wood = L(B.pink, 'velo', { type: 'lowpass', freq: 190, q: 1.1 }); this.disc = L(B.pink, 'velo', { type: 'bandpass', freq: 620, q: 2.4 }); this.pel = L(B.pink, 'peloton', { type: 'bandpass', freq: 340, q: 0.8, send: 0.25 });
    this.murmur = L(B.crowd, 'public', { type: 'lowpass', freq: 1500, send: 0.5 }); this.cry = L(B.crowd, 'public', { send: 0.7 }); this.clap = L(B.claps, 'public', { send: 0.35 });
  }

  update(dt, app) {
    const W = app.world, D = app.driver;
    if (!this.on || !this.bankReady || !this.clap || !W || !W.ready || !D) return;
    this._alive(dt); this._clock();
    const mx = this.mx, me = D.me || {}, v = me.v || 0, cam = app.director ? app.director.mode : 'chase', e = app.engine.camera.matrixWorld.elements, q = W.path.sample(D.focus().s, this._q || (this._q = {}));
    this.f.x = -e[8]; this.f.y = -e[9]; this.f.z = -e[10];
    mx.listener(micro(cam === 'infield' || cam === 'stands' ? 'drone' : cam, app.engine.camera.position, q, this._mic || (this._mic = {})), this.f);
    mx.setZone('salle');
    const k = clamp(v / 16, 0, 1.3), bend = Math.abs(globalThis.PYR.velodrome.curv(me.s || 0)) / globalThis.PYR.velodrome.KMAX;
    // le bois gronde plus fort dans le virage, où le vélo pèse deux fois son poids ; les roues pleines sifflent
    this.wood.set(0.55 * k * (0.75 + 0.45 * bend), 0.12, 0, 120 + 9 * v); this.disc.set(0.10 * k * k * (0.8 + 0.4 * bend), 0.12, 0, 380 + 22 * v);
    let n = 0; for (const o of D.list || []) if (o !== me && Math.abs(o.s - me.s) < 9 && o.v > 3) n++;
    this.pel.set(0.16 * Math.min(1, n / 5) * k, 0.3, 0, 240 + 14 * v);
    const N = windTone(v, 0, me.dr || 0, this.W); this.wind.set(N.gain * 0.8, 0.12, 0, N.freq);
    // la salle
    const S = W.show, want = clamp(Math.max(S.excite, S.pulse, S.party), 0, 1); this.x += (want - this.x) * (1 - Math.exp(-dt * (want > this.x ? 1.8 : 0.35)));
    const x = this.x, br = 1 + 0.08 * Math.sin(this.ctx.currentTime * 0.9) + 0.05 * Math.sin(this.ctx.currentTime * 2.3);
    this.murmur.set(0.30 + 0.25 * x, 0.6); this.cry.set((0.10 * x + 0.95 * x * x) * br, 0.4, 1 + 0.05 * x); this.clap.set(0.16 + 0.42 * x, 0.5);
    // encouragements isolés, plus serrés quand la salle s'échauffe
    this.yellT = (this.yellT || 0) - dt;
    if (this.yellT < 0 && this.B.bravo) { this.yellT = 5 + 9 * Math.random() * (1.2 - x); mx.shot(this.B.bravo, 'public', { gain: 0.05 + 0.13 * x, rate: 0.92 + 0.16 * Math.random(), pan: Math.random() * 1.6 - 0.8, send: 0.8 }).stop(this.ctx.currentTime + 3.5); }
    const P = Number.isFinite(me.P) ? me.P : 0, eff = P / (me.cp || 350); this.effort += (eff - this.effort) * (1 - Math.exp(-dt / 6));
    const H = heartTone(me.w, this.effort, me.hr, this.H); this.beatT -= dt;
    if (this.beatT <= 0 && H.gain > 0.02 && !me.st && !me.fin) { this.beatT = 60 / H.bpm; mx.shot(this.B.heart, 'velo', { gain: H.gain }); }
    this.st.cam = cam === 'infield' || cam === 'stands' || cam === 'line' ? 'roadside' : cam; this.st.effort = eff; this.st.crowd = 0.6 * x; this.st.thunder = 0;
    if (this.early) { for (const e of this.early) if (performance.now() - e.t < 12000 || e.f.what === 'depart') this.fact(e.f); this.early = null; }
    if (this.voiceOn) { if (D.film) this.talk.film(D); else this.talk.update(dt, app); }
    mx.setBuses(mixTargets(this.st, this.M)); const bell = this.ctx.currentTime < (this.bellT || 0); mx.level(dt, bell || this.talk.speaking, bell ? 0.42 : undefined);
  }

  event(name, a) {
    if (!this.on || !this.bankReady || !this.clap) return;
    const mx = this.mx, B = this.B;
    // la cloche passe au-dessus de tout : hors de l'ambiance, qui s'efface pour elle (sinon la salle la couvre)
    if (name === 'cloche') { const L = peal(a >= 1); for (const [when, f] of L) mx.shot(B.brass, 'voix', { gain: 0.5 * f, when, rate: f < 1 ? 1.006 : 1, send: 0.35, pan: -0.15 }); this.bellT = this.ctx.currentTime + L[L.length - 1][0] + 0.5; }
    else if (name === 'clameur' && B.bravo) mx.shot(B.bravo, 'public', { gain: 0.35 * a, rate: 0.95, send: 0.7 }).stop(this.ctx.currentTime + 5);
    else if (name === 'arrivee') for (const [w, r] of [[0, 1], [0.25, 0.93], [0.7, 1.06]]) if (B.bravo) mx.shot(B.bravo, 'public', { gain: 0.45, rate: r, when: w, pan: r > 1 ? 0.5 : r < 1 ? -0.5 : 0, send: 0.7 });
  }
}
