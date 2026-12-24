/* Virtual Ride 3D Réaliste — musique adaptative, composée au fil de la course (aucun fichier) et sobre : nappe d'accords, basse, arpège et
   percussion feutrée s'ajoutent ou se retirent selon l'intensité (effort, sprint, dernier kilomètre). COUPÉE PAR DÉFAUT : elle ne joue que
   si « Musique » est cochée dans le menu ⚙️ (réglage gardé dans le navigateur).
   Le choix des notes (nextBar, intensity) est une logique pure, testée sous Node. */
import { rng, clamp } from './audio-dsp.js';

export const BPM = 92;
// progressions en do dorien / mi bémol lydien : fondamentale (demi-tons depuis do) et accord
const CHORDS = [
  { root: 0, notes: [0, 7, 10, 15, 22] }, { root: -2, notes: [-2, 5, 10, 14, 17] }, { root: -4, notes: [-4, 3, 8, 12, 19] }, { root: 3, notes: [3, 10, 14, 19, 22] },
  { root: 5, notes: [5, 9, 12, 19, 24] }, { root: -5, notes: [-5, 2, 10, 14, 17] },
];
const NEXT = [[2, 1, 4], [0, 3], [3, 1], [1, 4, 5], [0, 5, 2], [0, 2]];
const SCALE = [0, 2, 3, 5, 7, 9, 10];

/** Intensité visée (0–1) : effort (puissance / puissance critique), reste à parcourir (m), sprint, public. */
export function intensity(st) {
  const e = clamp((st.effort - 0.45) / 0.75, 0, 1) * 0.55, end = st.left < 1000 ? 0.35 * (1 - st.left / 1000) + 0.15 : 0;
  return clamp(0.12 + e + end + (st.sprint ? 0.25 : 0) + 0.12 * (st.crowd || 0), 0, 1);
}

/**
 * Mesure suivante. st : {bar, chord, seed} (modifié) ; I : intensité (0–1). Renvoie les notes
 * [{t (temps, 0–4), d (durée en temps), n (demi-tons depuis do3), v (0–1), k: 'nappe' | 'basse' | 'arpege' | 'peau' | 'balai'}].
 */
export function nextBar(st, I) {
  const R = rng((st.seed * 31 + st.bar * 977) >>> 0), out = [];
  if (st.bar > 0 && st.bar % 2 === 0) { const L = NEXT[st.chord]; st.chord = L[Math.floor(R() * L.length)]; }
  const c = CHORDS[st.chord];
  if (st.bar % 2 === 0) c.notes.forEach((n, i) => { if (i < 3 || I > 0.3) out.push({ t: 0.02 * i, d: 8.4, n, v: 0.55 - 0.05 * i, k: 'nappe' }); });
  if (I > 0.25) {
    const pat = I > 0.6 ? [0, 0.75, 1.5, 2, 2.75, 3.5] : [0, 1.5, 2.5];
    for (const t of pat) out.push({ t, d: 0.45, n: c.root - 12, v: t === 0 ? 0.8 : 0.5, k: 'basse' });
  }
  if (I > 0.42) {
    const step = I > 0.72 ? 0.25 : 0.5;
    for (let t = 0; t < 4; t += step) {
      if (R() > 0.55 + 0.4 * I) continue;
      const base = c.notes[Math.floor(R() * c.notes.length)] + (R() < 0.35 ? 12 : 0), m = ((base % 12) + 12) % 12;
      out.push({ t, d: step * 1.6, n: SCALE.includes(m) ? base : base - 1, v: 0.22 + 0.25 * R() + (t % 1 === 0 ? 0.12 : 0), k: 'arpege' });
    }
  }
  if (I > 0.55) { out.push({ t: 0, d: 0.3, n: 0, v: 0.7, k: 'peau' }); out.push({ t: 2, d: 0.3, n: 0, v: 0.5, k: 'peau' }); if (I > 0.8) out.push({ t: 2.75, d: 0.3, n: 0, v: 0.35, k: 'peau' }); }
  if (I > 0.65) for (let t = 0.5; t < 4; t++) out.push({ t, d: 0.1, n: 0, v: 0.25 + 0.1 * R(), k: 'balai' });
  st.bar++;
  return out;
}

const hz = (n) => 130.81 * Math.pow(2, n / 12);

export class Music {
  constructor(mx, noise, seed) {
    this.mx = mx; this.noise = noise;
    this.st = { bar: 0, chord: 0, seed: seed >>> 0 };
    this.I = 0.2; this.next = 0;
    const C = mx.ctx;
    this.out = C.createBiquadFilter(); this.out.type = 'lowpass'; this.out.frequency.value = 1400; this.out.Q.value = 0.3;
    this.out.connect(mx.bus.musique);
    const e = C.createGain(); e.gain.value = 0.5; this.out.connect(e); e.connect(mx.send);
  }

  /** À appeler à chaque image tant que la musique est allumée ; target : intensité visée. */
  update(dt, target) {
    const C = this.mx.ctx, now = C.currentTime, beat = 60 / BPM;
    this.I += (target - this.I) * (1 - Math.exp(-dt / 4));
    this.out.frequency.setTargetAtTime(900 + 3600 * this.I, now, 0.5);
    if (this.next < now) this.next = now + 0.15;
    if (this.next - now > 0.4) return;          // une mesure d'avance suffit
    for (const o of nextBar(this.st, this.I)) this._note(o, this.next + o.t * beat, o.d * beat);
    this.next += 4 * beat;
  }

  _note(o, t, d) {
    const C = this.mx.ctx, g = C.createGain();
    g.connect(this.out);
    if (o.k === 'peau' || o.k === 'balai') {
      if (o.k === 'peau') { const s = C.createOscillator(); s.frequency.setValueAtTime(120, t); s.frequency.exponentialRampToValueAtTime(46, t + 0.09); g.gain.setValueAtTime(o.v * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); s.connect(g); s.start(t); s.stop(t + 0.3); }
      else { const s = C.createBufferSource(), f = C.createBiquadFilter(); s.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 2600; g.gain.setValueAtTime(o.v * 0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09); s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + 0.12); }
      return;
    }
    const s = C.createOscillator(); s.frequency.value = hz(o.n);
    if (o.k === 'nappe') {
      // deux voix légèrement désaccordées, attaque lente
      const s2 = C.createOscillator(); s.type = s2.type = 'sawtooth'; s2.frequency.value = hz(o.n) * 1.004;
      const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520 + 500 * this.I; s.connect(f); s2.connect(f); f.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v * 0.075, t + d * 0.3); g.gain.setValueAtTime(o.v * 0.075, t + d * 0.65); g.gain.linearRampToValueAtTime(0, t + d);
      s2.start(t); s2.stop(t + d + 0.05);
    } else {
      s.type = o.k === 'basse' ? 'triangle' : 'sine';
      const a = o.k === 'basse' ? 0.34 : 0.17;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v * a, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.25);
      s.connect(g);
      s.start(t); s.stop(t + d + 0.3);
      return;
    }
    s.start(t); s.stop(t + d + 0.05);
  }
}
