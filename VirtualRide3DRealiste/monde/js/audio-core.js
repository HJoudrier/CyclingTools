/* Virtual Ride 3D Réaliste — table de mixage : bus (vélo, peloton, monde, public, météo, voix des commentateurs), réverbération par convolution,
   limiteur. Le fil audio d'un téléphone n'a que quelques pour cent de processeur à donner : au-delà, le navigateur ne sort plus aucun son pendant des
   secondes. D'où trois règles : une boucle n'existe que tant qu'on l'entend (Loop) ; la position devient ici un niveau et un côté (js/audio-dsp.js, hear),
   sans PannerNode ; un réglage n'est envoyé au navigateur que s'il change vraiment. Fonctionne aussi sur un OfflineAudioContext (essais). */
import { impulseResponse, ZONES, leveler, hear } from './audio-dsp.js';

const DUCK = 0.65;         // part de l'ambiance gardée sous une voix
const MUTE = 0.0015;       // gain sous lequel une boucle ne s'entend plus
const LINGER = 1.5;        // s : une boucle devenue muette est gardée un peu, au cas où elle reprendrait
export const BUSES = ['velo', 'peloton', 'monde', 'public', 'meteo', 'voix'];

const differs = (a, b, tol) => a === undefined || Math.abs(a - b) > tol * Math.abs(a) + 1e-4;

/** Gain qui rejoint une valeur en douceur ; rien n'est programmé tant que la cible bouge de moins de 4 %. */
class Fader {
  constructor(param, v) { this.p = param; param.value = this.v = v; }
  to(v, t, tc) { if (v === this.v || (v !== 0 && !differs(this.v, v, 0.04))) return; this.v = v; this.p.setTargetAtTime(v, t, tc); }
}

/** Boucle à la demande : les nœuds sont créés quand le gain devient audible, supprimés quand il ne l'est plus. opt : {type, freq, q, pan, send}. */
export class Loop {
  constructor(mx, buf, bus, opt = {}) { this.mx = mx; this.buf = buf; this.bus = bus; this.o = opt; this.n = null; this.r = 1; this.hz = opt.freq || 0; this.offT = 0; }

  _open() {
    const { mx, buf, o } = this, C = mx.ctx, src = C.createBufferSource(), g = C.createGain(), [a, b] = buf.tour || [0, buf.duration], n = this.n = { src, all: [src, g] };
    // buf.tour : [début, fin] (s) d'une boucle enregistrée (js/audio-files.js) ; lancée n'importe où dans le tour
    src.buffer = buf; src.loop = true; if (buf.tour) { src.loopStart = a; src.loopEnd = b; }
    src.playbackRate.value = n.r = this.r;
    let x = src;
    if (o.type) { const f = n.f = C.createBiquadFilter(); f.type = o.type; f.frequency.value = n.hz = this.hz; f.Q.value = o.q || 0.5; x.connect(f); x = f; n.all.push(f); }
    x.connect(g); n.g = new Fader(g.gain, 0);
    x = g;
    if (o.pan && C.createStereoPanner) { const p = C.createStereoPanner(); x.connect(p); x = p; n.p = new Fader(p.pan, 0); n.all.push(p); }
    x.connect(mx.bus[this.bus]);
    if (o.send) { const e = C.createGain(); e.gain.value = o.send; g.connect(e); e.connect(mx.send); n.all.push(e); }
    src.start(0, a + Math.random() * (b - a)); mx.loops.add(this);
  }

  /** Réglage de l'image : gain, vitesse de lecture, fréquence du filtre (Hz), côté (−1 à 1). */
  set(gain, tc = 0.12, rate, hz, pan) {
    if (rate) this.r = rate;
    if (hz) this.hz = hz;
    const t = this.mx.ctx.currentTime, on = gain >= MUTE;
    if (!on && !this.n) return;
    if (on && !this.n) this._open();
    const n = this.n;
    n.g.to(on ? gain : 0, t, tc);
    if (on) this.offT = 0; else if (!this.offT) this.offT = t + LINGER + 5 * tc; else if (t > this.offT) { this.stop(); return; }
    if (differs(n.r, this.r, 0.008)) n.src.playbackRate.value = n.r = this.r;
    if (n.f && differs(n.hz, this.hz, 0.03)) n.f.frequency.value = n.hz = this.hz;
    if (n.p && pan !== undefined && Math.abs(pan - n.p.v) > 0.03) n.p.to(pan, t, 0.1);
  }

  stop() { const n = this.n; if (!n) return; this.n = null; this.offT = 0; n.src.stop(); for (const x of n.all) x.disconnect(); this.mx.loops.delete(this); }
}

export class Mixer {
  constructor(ctx) {
    const C = this.ctx = ctx;
    this.loops = new Set();                                    // boucles qui tournent en ce moment
    this.master = C.createGain(); this.master.gain.value = 0;
    // un seul étage : compression douce de l'ensemble, qui protège aussi des crêtes
    const li = this.limit = C.createDynamicsCompressor();
    li.threshold.value = -16; li.knee.value = 12; li.ratio.value = 8; li.attack.value = 0.003; li.release.value = 0.18;
    const trim = C.createGain(); trim.gain.value = 1.1;        // le compresseur de Web Audio compense de lui-même : on redonne de la marge
    this.sum = C.createGain();
    this.sum.connect(li); li.connect(trim); trim.connect(this.master); this.master.connect(C.destination);
    // tout sauf les voix passe par l'ambiance : mesurée, remontée quand elle est trop basse, baissée quand un commentateur parle (level)
    this.ambIn = C.createGain(); const amb = C.createGain(); this.ambIn.connect(amb); amb.connect(this.sum); this.amb = new Fader(amb.gain, 1);
    this.meter = C.createAnalyser(); this.meter.fftSize = 2048; this.ambIn.connect(this.meter); this.wave = new Float32Array(2048);
    this.lift = { x: 1 }; this.ambPow = 0.0008;
    this.bus = {}; this.fade = {};
    for (const b of BUSES) { const g = this.bus[b] = C.createGain(); this.fade[b] = new Fader(g.gain, 0); g.connect(b === 'voix' ? this.sum : this.ambIn); }
    // réverbération : un convolueur, branché seulement dans les lieux qui résonnent
    this.send = C.createGain(); this.send.channelCount = 1; this.send.channelCountMode = 'explicit';
    this.wet = C.createGain(); this.wet.gain.value = 0; this.wet.connect(this.ambIn);
    this.conv = null; this.zone = null; this.zoneT = -9; this.dry = false; this.ir = {};
    this.ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }; this._h = {};
  }

  impulse(zone) {
    if (this.ir[zone] || !ZONES[zone].wet) return this.ir[zone];
    const C = this.ctx, d = impulseResponse(zone, C.sampleRate, 5), b = C.createBuffer(2, d[0].length, C.sampleRate);
    b.copyToChannel(d[0], 0); b.copyToChannel(d[1], 1);
    return (this.ir[zone] = b);
  }

  /** Zone où l'on se trouve : l'ancienne réverbération s'éteint, puis la nouvelle monte ; au plus un changement toutes les 2 s. */
  setZone(zone) {
    const t = this.ctx.currentTime, wet = this.dry ? 0 : ZONES[zone].wet;
    if (this.nextIr !== undefined && t > this.zoneT + 0.6) {
      if (this.conv) { this.send.disconnect(this.conv); this.conv.disconnect(); this.conv = null; }
      if (this.nextIr) { const c = this.conv = this.ctx.createConvolver(); c.normalize = false; c.buffer = this.nextIr; this.send.connect(c); c.connect(this.wet); this.wet.gain.setTargetAtTime(this.nextWet, t, 0.3); }
      this.nextIr = undefined;
    }
    const key = wet ? zone : null;
    if (key === this.zone || t - this.zoneT < 2) return;
    this.zone = key; this.zoneT = t; this.nextIr = key ? this.impulse(key) : null; this.nextWet = wet * 2.2;
    this.wet.gain.setTargetAtTime(0, t, 0.12);
  }

  setBuses(m, tc = 0.25) { const t = this.ctx.currentTime; for (const b of BUSES) this.fade[b].to(m[b], t, tc); }

  /** Niveau de l'ambiance (js/audio-dsp.js, leveler) ; voice : un commentateur parle, elle s'efface un peu. */
  level(dt, voice, keep = DUCK) {
    if (this.meter.getFloatTimeDomainData) {
      this.meter.getFloatTimeDomainData(this.wave);
      let e = 0; for (const x of this.wave) e += x * x;
      this.ambPow += (e / this.wave.length - this.ambPow) * (1 - Math.exp(-dt / 0.4));
      leveler(this.lift, Math.sqrt(this.ambPow), dt);
    }
    this.amb.to(this.lift.x * (voice ? keep : 1), this.ctx.currentTime, 0.15);
  }

  /** Auditeur, près de la caméra : p : position, f : direction regardée. */
  listener(p, f) { const e = this.ear, k = Math.hypot(f.x, f.z) || 1; e.x = p.x; e.y = p.y; e.z = p.z; e.rx = -f.z / k; e.rz = f.x / k; }

  buffer(data, rate) { const b = this.ctx.createBuffer(1, data.length, rate); b.copyToChannel(data, 0); return b; }

  /** Son bref ; opt : {gain, rate, pan, send, when, type, freq}. Les nœuds disparaissent avec lui. */
  shot(buf, bus, opt) {
    const C = this.ctx, s = C.createBufferSource(), g = C.createGain(), t = C.currentTime + (opt.when || 0);
    s.buffer = buf; s.playbackRate.value = opt.rate || 1; g.gain.value = opt.gain;
    let n = s;
    if (opt.freq) { const f = C.createBiquadFilter(); f.type = opt.type || 'lowpass'; f.frequency.value = opt.freq; n.connect(f); n = f; }
    n.connect(g); n = g;
    if (opt.pan && C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = opt.pan; g.connect(p); n = p; }
    n.connect(this.bus[bus]);
    if (opt.send) { const e = C.createGain(); e.gain.value = opt.send; g.connect(e); e.connect(this.send); }
    s.start(t);
    return s;
  }

  /** Son bref placé en p : opt en plus : {ref, roll (js/audio-dsp.js, hear), occ : relief entre lui et nous (0–1)}. */
  shotAt(p, buf, bus, opt) {
    const h = hear(this.ear, p, opt.ref, opt.roll, opt.occ || 0, this._h);
    return this.shot(buf, bus, { gain: opt.gain * h.gain, rate: opt.rate, when: opt.when, pan: h.pan, freq: h.freq < 12000 ? h.freq : 0, send: opt.send });
  }
}
