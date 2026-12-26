/* Virtual Ride 3D Réaliste — table de mixage : bus (vélo, peloton, monde, public, météo, musique, voix des commentateurs), réverbération par convolution qui passe
   d'une zone à l'autre en fondu, compression douce puis limiteur ; voix spatialisées (PannerNode HRTF) avec effet Doppler, filtrage par la
   distance et par le relief. Fonctionne sur un AudioContext comme sur un OfflineAudioContext (essais). */
import { impulseResponse, ZONES, muffle, leveler } from './audio-dsp.js';

const DUCK = 0.65;         // part de l'ambiance gardée sous une voix
export const BUSES = ['velo', 'peloton', 'monde', 'public', 'meteo', 'musique', 'voix'];

/** Source qui tourne en boucle, lancée n'importe où dans le tour ; buf.tour : [début, fin] (s) d'une boucle enregistrée (js/audio-files.js). */
function looped(C, buf) {
  const s = C.createBufferSource(), [a, b] = buf.tour || [0, buf.duration];
  s.buffer = buf; s.loop = true; if (buf.tour) { s.loopStart = a; s.loopEnd = b; }
  s.start(0, a + Math.random() * (b - a));
  return s;
}

/** Position d'un nœud (panoramique ou auditeur), avec repli sur l'ancienne interface. */
function place(node, x, y, z) {
  if (node.positionX) { node.positionX.value = x; node.positionY.value = y; node.positionZ.value = z; } else node.setPosition(x, y, z);
}

export class Mixer {
  constructor(ctx) {
    const C = this.ctx = ctx;
    this.master = C.createGain(); this.master.gain.value = 0;
    // compression de l'ensemble (colle, protège les faibles), puis limiteur
    const co = this.comp = C.createDynamicsCompressor();
    co.threshold.value = -20; co.knee.value = 14; co.ratio.value = 2.6; co.attack.value = 0.012; co.release.value = 0.22;
    const li = this.limit = C.createDynamicsCompressor();
    li.threshold.value = -5; li.knee.value = 0; li.ratio.value = 20; li.attack.value = 0.001; li.release.value = 0.09;
    const trim = C.createGain(); trim.gain.value = 0.95;        // le compresseur de Web Audio compense de lui-même : on redonne de la marge
    this.sum = C.createGain();
    this.sum.connect(co); co.connect(li); li.connect(trim); trim.connect(this.master); this.master.connect(C.destination);
    // tout sauf les voix passe par l'ambiance : mesurée, remontée quand elle est trop basse, baissée quand un commentateur parle (level)
    this.ambIn = C.createGain(); this.amb = C.createGain(); this.ambIn.connect(this.amb); this.amb.connect(this.sum);
    this.meter = C.createAnalyser(); this.meter.fftSize = 2048; this.ambIn.connect(this.meter); this.wave = new Float32Array(2048);
    this.lift = { x: 1 }; this.ambPow = 0.0008;
    this.bus = {};
    for (const b of BUSES) { const g = this.bus[b] = C.createGain(); g.gain.value = 0; g.connect(b === 'voix' ? this.sum : this.ambIn); }
    // réverbération : deux convolueurs, l'un sonne pendant que l'autre se prépare
    this.send = C.createGain();
    this.rev = [0, 1].map(() => { const c = C.createConvolver(), g = C.createGain(); c.normalize = false; g.gain.value = 0; this.send.connect(c); c.connect(g); g.connect(this.ambIn); return { c, g, zone: null }; });
    this.cur = 0; this.zone = null; this.zoneT = -9; this.ir = {};
  }

  impulse(zone) {
    if (this.ir[zone]) return this.ir[zone];
    const C = this.ctx, d = impulseResponse(zone, C.sampleRate, 5), b = C.createBuffer(2, d[0].length, C.sampleRate);
    b.copyToChannel(d[0], 0); b.copyToChannel(d[1], 1);
    return (this.ir[zone] = b);
  }

  /** Passe à une autre zone en 1,2 s ; au plus un changement toutes les 2 s. */
  setZone(zone) {
    const t = this.ctx.currentTime;
    if (zone === this.zone || t - this.zoneT < 2) return;
    this.zone = zone; this.zoneT = t;
    const old = this.rev[this.cur]; this.cur = 1 - this.cur;
    const nw = this.rev[this.cur];
    nw.c.buffer = this.impulse(zone); nw.zone = zone;
    nw.g.gain.setTargetAtTime(ZONES[zone].wet * 2.2, t, 0.4); old.g.gain.setTargetAtTime(0, t, 0.4);
  }

  setBuses(m, tc = 0.25) { const t = this.ctx.currentTime; for (const b of BUSES) this.bus[b].gain.setTargetAtTime(m[b], t, tc); }

  /** Niveau de l'ambiance (js/audio-dsp.js, leveler) ; voice : un commentateur parle, elle s'efface un peu. */
  level(dt, voice) {
    if (this.meter.getFloatTimeDomainData) {
      this.meter.getFloatTimeDomainData(this.wave);
      let e = 0; for (const x of this.wave) e += x * x;
      this.ambPow += (e / this.wave.length - this.ambPow) * (1 - Math.exp(-dt / 0.4));
      leveler(this.lift, Math.sqrt(this.ambPow), dt);
    }
    this.amb.gain.setTargetAtTime(this.lift.x * (voice ? DUCK : 1), this.ctx.currentTime, 0.15);
  }

  /** Auditeur, près de la caméra. p, f (avant), u (haut) : {x, y, z}. */
  listener(p, f, u) {
    const L = this.ctx.listener;
    place(L, p.x, p.y, p.z);
    if (L.forwardX) { L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z; } else L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
  }

  buffer(data, rate) { const b = this.ctx.createBuffer(1, data.length, rate); b.copyToChannel(data, 0); return b; }

  /** Boucle non spatialisée : {src, f (filtre), g (gain)}. */
  loop(buf, bus, type, freq, q) {
    const C = this.ctx, src = looped(C, buf), f = C.createBiquadFilter(), g = C.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(this.bus[bus]);
    return { src, f, g };
  }

  /** Son bref non spatialisé ; opt : {gain, rate, pan, send, when, type, freq}. */
  shot(buf, bus, opt) {
    const C = this.ctx, s = C.createBufferSource(), g = C.createGain(), t = C.currentTime + (opt.when || 0);
    s.buffer = buf; s.playbackRate.value = opt.rate || 1; g.gain.value = opt.gain;
    let n = s;
    if (opt.freq) { const f = C.createBiquadFilter(); f.type = opt.type || 'lowpass'; f.frequency.value = opt.freq; n.connect(f); n = f; }
    n.connect(g); n = g;
    if (opt.pan && C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = opt.pan; g.connect(p); n = p; }
    n.connect(this.bus[bus]);
    if (opt.send) { const e = C.createGain(); e.gain.value = opt.send; n.connect(e); e.connect(this.send); }
    s.start(t);
    return s;
  }
}

/** Voix spatialisée : source quelconque → filtre → gain → HRTF → bus, avec un envoi vers la réverbération. */
export class Voice {
  constructor(mx, bus, opt = {}) {
    const C = mx.ctx;
    this.mx = mx; this.gain = 0; this.free = true;
    this.f = C.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 18000; this.f.Q.value = 0.4;
    this.g = C.createGain(); this.g.gain.value = 0;
    this.p = C.createPanner();
    this.p.panningModel = opt.hrtf === false ? 'equalpower' : 'HRTF'; this.p.distanceModel = 'inverse';
    this.p.refDistance = opt.ref || 3; this.p.rolloffFactor = opt.roll || 1; this.p.maxDistance = 2000;
    this.s = C.createGain(); this.s.gain.value = opt.send === undefined ? 0.5 : opt.send;
    this.f.connect(this.g); this.g.connect(this.p); this.p.connect(mx.bus[bus]); this.g.connect(this.s); this.s.connect(mx.send);
    this.ref = opt.ref || 3; this.sendK = opt.send === undefined ? 0.5 : opt.send;
    this.occ = 0; this._m = {};
  }

  /** Ajoute une boucle à la voix : {src, g, f?}. */
  loop(buf, type, freq, q) {
    const C = this.mx.ctx, src = looped(C, buf), g = C.createGain(); let f = null, n = src;
    g.gain.value = 0;
    if (type) { f = C.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; n.connect(f); n = f; }
    n.connect(g); g.connect(this.f);
    return { src, g, f };
  }

  /** Place la voix ; gain (0–1), dist : distance à l'auditeur (m), occ : occlusion (0–1). */
  set(x, y, z, gain, dist, occ, tc = 0.08) {
    const t = this.mx.ctx.currentTime;
    this.occ += (occ - this.occ) * 0.3;
    place(this.p, x, y, z);
    const m = muffle(dist, this.occ, this._m);
    this.f.frequency.setTargetAtTime(m.freq, t, 0.1);
    this.g.gain.setTargetAtTime(gain * m.gain, t, tc);
    // la part réverbérée baisse moins vite que le son direct avec la distance
    this.s.gain.setTargetAtTime(this.sendK * Math.sqrt(this.ref / (this.ref + dist)), t, 0.2);
    this.gain = gain;
  }

  mute(tc = 0.2) { this.g.gain.setTargetAtTime(0, this.mx.ctx.currentTime, tc); this.gain = 0; }

  /** Son bref joué par cette voix, à l'endroit où elle se trouve. */
  shot(buf, gain, rate, when) {
    const C = this.mx.ctx, s = C.createBufferSource(), g = C.createGain();
    s.buffer = buf; s.playbackRate.value = rate || 1; g.gain.value = gain; s.connect(g); g.connect(this.f); s.start(C.currentTime + (when || 0));
  }
}
