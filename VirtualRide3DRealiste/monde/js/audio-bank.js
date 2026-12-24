/* Virtual Ride 3D Réaliste — banque de sons, tous calculés au premier démarrage du son (aucun fichier) : bruits, cliquetis, clameur,
   applaudissements, ruisseau, sonnailles, oiseaux, grillons, tonnerre… Chaque fonction renvoie un Float32Array à la cadence demandée ;
   sans Web Audio : testé sous Node. */
import { rng } from './audio-dsp.js';

const TAU = Math.PI * 2;

function norm(d, peak) { let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); const k = m > 0 ? peak / m : 1; for (let i = 0; i < d.length; i++) d[i] *= k; return d; }
/** Raccorde la fin au début d'une boucle (fondu de `f` échantillons). */
function loop(d, f) { const n = d.length - f, o = new Float32Array(n); o.set(d.subarray(0, n)); for (let i = 0; i < f; i++) { const t = i / f; o[i] = d[i] * Math.sqrt(t) + d[n + i] * Math.sqrt(1 - t); } return o; }

/** Bruit rose en boucle. */
export function pink(rate, sec, seed) {
  const n = Math.floor(rate * (sec + 0.2)), d = new Float32Array(n), R = rng(seed);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { const w = R() * 2 - 1; a = 0.99765 * a + w * 0.099; b = 0.963 * b + w * 0.2965; c = 0.57 * c + w * 1.0526; d[i] = (a + b + c + w * 0.1848) * 0.2; }
  return norm(loop(d, Math.floor(rate * 0.2)), 0.9);
}

/** Chocs des pavés : un coup sourd par pavé, irréguliers ; joué à la vitesse du vélo. hz : chocs par seconde de la boucle. */
export function cobbles(rate, hz, seed) {
  const n = rate, d = new Float32Array(n), R = rng(seed);
  for (let k = 0; k < hz; k++) {
    const i0 = Math.floor((k + R() * 0.45) / hz * n), f = 62 + 50 * R(), a = 0.4 + 0.6 * R(), f2 = 380 + 300 * R();
    for (let i = 0; i < rate * 0.05; i++) { const t = i / rate; d[(i0 + i) % n] += a * Math.exp(-t * 75) * (Math.sin(TAU * f * t) + 0.22 * Math.sin(TAU * f2 * t) * Math.exp(-t * 130)); }
  }
  return norm(d, 0.9);
}

/** Gravier : grains secs serrés. */
export function gravel(rate, seed) {
  const n = rate * 2, d = new Float32Array(n), R = rng(seed);
  for (let k = 0; k < 900; k++) {
    const i0 = Math.floor(R() * n), a = Math.pow(R(), 2.5), dec = 700 + 1500 * R(), f = 1600 + 3800 * R(), ph = R() * TAU;
    for (let i = 0; i < rate * 0.006; i++) { const t = i / rate; d[(i0 + i) % n] += a * Math.exp(-t * dec) * (Math.sin(TAU * f * t + ph) * 0.6 + (R() - 0.5)); }
  }
  return norm(d, 0.85);
}

/** Un tour de roue libre : n cliquets métalliques (joué à la vitesse de la roue). La boucle dure 0,25 s. */
export function freewheel(rate, teeth, seed) {
  const n = Math.floor(rate * 0.25), d = new Float32Array(n), R = rng(seed);
  for (let k = 0; k < teeth; k++) {
    const i0 = Math.floor(k / teeth * n), a = 0.75 + 0.25 * R(), f = 2900 + 200 * R();
    for (let i = 0; i < rate * 0.004; i++) { const t = i / rate; d[(i0 + i) % n] += a * Math.exp(-t * 1500) * (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 1.83 * t) + 0.3 * (R() - 0.5)); }
  }
  return norm(d, 0.8);
}

/** Chaîne sous charge : engrènement des maillons, un peu rugueux ; la boucle vaut un tour de pédalier (50 dents), joué à la cadence. */
export function chain(rate, seed) {
  const n = Math.floor(rate * 0.68), d = new Float32Array(n), R = rng(seed);
  let lp = 0;
  for (let k = 0; k < 50; k++) {
    const i0 = Math.floor(k / 50 * n), a = 0.6 + 0.4 * R();
    for (let i = 0; i < rate * 0.009; i++) { const t = i / rate; lp += 0.35 * ((R() * 2 - 1) - lp); d[(i0 + i) % n] += a * Math.exp(-t * 420) * (lp + 0.35 * Math.sin(TAU * 1750 * t)); }
  }
  // la charge passe deux fois par tour
  for (let i = 0; i < n; i++) d[i] *= 0.45 + 0.55 * Math.pow(Math.abs(Math.sin(TAU * i / n)), 1.5);
  return norm(d, 0.8);
}

/** Changement de vitesse : le câble, le saut de la chaîne, l'accroche. */
export function shift(rate, seed) {
  const d = new Float32Array(Math.floor(rate * 0.22)), R = rng(seed);
  for (const [t0, a, f, dec] of [[0, 0.5, 3100, 420], [0.055, 0.8, 1900, 260], [0.085, 1, 2400, 190], [0.12, 0.45, 1500, 240]]) {
    const i0 = Math.floor(t0 * rate);
    for (let i = 0; i0 + i < d.length; i++) { const t = i / rate; d[i0 + i] += a * Math.exp(-t * dec) * (Math.sin(TAU * f * t) * 0.5 + 0.3 * Math.sin(TAU * f * 2.41 * t) + 0.5 * (R() * 2 - 1)); }
  }
  return norm(d, 0.8);
}

/** Clameur : une foule qui crie, voyelles « o », « a », « é » sur des hauteurs mêlées ; boucle de 7 s. */
export function crowd(rate, voices, seed) {
  const sec = 7, n = Math.floor(rate * (sec + 0.6)), d = new Float32Array(n), R = rng(seed);
  const VOW = [[480, 900], [760, 1250], [430, 1900], [640, 1100]];
  for (let k = 0; k < voices; k++) {
    let i = Math.floor(R() * n);
    const f0 = R() < 0.55 ? 140 + 110 * R() : 260 + 190 * R(), dist = 0.25 + 0.75 * R(), len = Math.floor((0.35 + 1.3 * R()) * rate), V = VOW[Math.floor(R() * VOW.length)];
    const w1 = Math.exp(-Math.PI * 95 / rate), w2 = Math.exp(-Math.PI * 140 / rate), c1 = 2 * w1 * Math.cos(TAU * V[0] / rate), c2 = 2 * w2 * Math.cos(TAU * V[1] / rate);
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, ph = R();
    for (let j = 0; j < len; j++, i++) {
      const t = j / len, f = f0 * (1 + 0.10 * Math.sin(Math.PI * t) + 0.012 * Math.sin(j * 0.0021 * 24000 / rate));
      ph += f / rate; if (ph > 1) ph -= 1;
      const src = (1 - 2 * ph) * 0.5 + 0.18 * (R() * 2 - 1);
      const y1 = src + c1 * a1 - w1 * w1 * a2; a2 = a1; a1 = y1;
      const y2 = src + c2 * b1 - w2 * w2 * b2; b2 = b1; b1 = y2;
      const env = Math.min(1, t * 9) * Math.pow(1 - t, 0.8);
      d[i % n] += (y1 * 0.03 + y2 * 0.022) * env * dist;
    }
  }
  return norm(loop(d, Math.floor(rate * 0.6)), 0.85);
}

/** Applaudissements : boucle de 4 s. */
export function claps(rate, hands, seed) {
  const n = rate * 4, d = new Float32Array(n), R = rng(seed);
  for (let h = 0; h < hands; h++) {
    const per = 0.2 + 0.09 * R(), a = 0.25 + 0.75 * R(), f = 900 + 1100 * R();
    for (let t0 = R() * per; t0 < 4; t0 += per * (0.92 + 0.16 * R())) {
      const i0 = Math.floor(t0 * rate); let lp = 0, hp = 0;
      for (let i = 0; i < rate * 0.012; i++) { const w = R() * 2 - 1; lp += Math.min(1, TAU * f * 1.8 / rate) * (w - lp); hp += 0.12 * (lp - hp); d[(i0 + i) % n] += a * Math.exp(-i / rate * 430) * (lp - hp); }
    }
  }
  return norm(d, 0.85);
}

/** Ruisseau : nappe de bruit et milliers de bulles (sinus courts dont la hauteur monte). Boucle de 5 s. */
export function stream(rate, seed) {
  const n = rate * 5, d = new Float32Array(n), R = rng(seed), p = pink(rate, 5, seed + 1);
  for (let i = 0; i < n; i++) d[i] = 0.55 * p[i];
  for (let k = 0; k < 1500; k++) {
    const i0 = Math.floor(R() * n), f = 420 + 2300 * Math.pow(R(), 1.7), a = 0.13 * Math.pow(R(), 2), dec = 55 + 160 * R();
    for (let i = 0; i < rate * 0.05; i++) { const t = i / rate; d[(i0 + i) % n] += a * Math.exp(-t * dec) * Math.min(1, t * 900) * Math.sin(TAU * f * t * (1 + 3.2 * t)); }
  }
  return norm(d, 0.8);
}

/** Sonnaille : cloche de tôle, partiels inharmoniques, coup un peu mat. pitch : fondamentale (Hz). */
export function cowbell(rate, pitch, seed) {
  const d = new Float32Array(Math.floor(rate * 1.1)), R = rng(seed);
  for (const [m, a, dec] of [[1, 1, 5.5], [1.51, 0.6, 7], [2.27, 0.45, 9], [3.05, 0.3, 13], [4.2, 0.2, 18], [5.4, 0.12, 26]]) {
    const f = pitch * m * (1 + 0.01 * (R() - 0.5)), ph = R() * TAU;
    for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] += a * Math.exp(-t * dec) * Math.sin(TAU * f * t + ph); }
  }
  for (let i = 0; i < rate * 0.004; i++) d[i] += (R() - 0.5) * 1.5 * (1 - i / (rate * 0.004));
  for (let i = 0; i < 30; i++) d[i] *= i / 30;
  return norm(d, 0.8);
}

/** Chant d'oiseau : phrases de sifflements glissés. kind 0 pinson, 1 mésange, 2 merle, 3 chouette. */
export function bird(rate, kind, seed) {
  const R = rng(seed), notes = [];
  if (kind === 0) { for (let k = 0, t = 0; k < 11; k++) { const f = 5200 - 210 * k + 300 * R(); notes.push([t, 0.07, f, f - 1300, 0.7]); t += 0.105 - 0.003 * k; } notes.push([1.12, 0.2, 2900, 4300, 1]); }
  else if (kind === 1) { for (let k = 0; k < 4; k++) { notes.push([k * 0.36, 0.13, 4900, 4750, 1]); notes.push([k * 0.36 + 0.17, 0.12, 3850, 3800, 0.8]); } }
  else if (kind === 2) { let t = 0; for (let k = 0; k < 6; k++) { const f = 1700 + 1100 * R(), l = 0.12 + 0.2 * R(); notes.push([t, l, f, f * (0.8 + 0.45 * R()), 1]); t += l + 0.04; } for (let k = 0; k < 5; k++) notes.push([t + k * 0.05, 0.04, 4300 + 1500 * R(), 5200, 0.35]); }
  else { notes.push([0, 0.55, 410, 385, 1]); notes.push([1.35, 0.12, 390, 395, 0.6]); notes.push([1.6, 0.9, 415, 370, 1]); }
  const end = Math.max(...notes.map((n) => n[0] + n[1])) + 0.05, d = new Float32Array(Math.floor(end * rate));
  for (const [t0, l, f0, f1, a] of notes) {
    let ph = 0; const n = Math.floor(l * rate), i0 = Math.floor(t0 * rate);
    for (let i = 0; i < n; i++) { const t = i / n, f = f0 + (f1 - f0) * t + (kind === 2 ? 60 * Math.sin(i / rate * TAU * 26) : 0); ph += f / rate; d[i0 + i] += a * Math.sin(Math.PI * t) * (Math.sin(TAU * ph) + 0.12 * Math.sin(2 * TAU * ph)); }
  }
  return norm(d, 0.7);
}

/** Grillons : stridulations par trains de trois ; boucle de 4 s. */
export function crickets(rate, count, seed) {
  const n = rate * 4, d = new Float32Array(n), R = rng(seed);
  for (let k = 0; k < count; k++) {
    const f = 4100 + 900 * R(), reps = 5 + Math.floor(5 * R()), per = 4 / reps, a = 0.2 + 0.8 * Math.pow(R(), 2), t0 = R() * per;
    for (let r = 0; r < reps; r++) for (let s = 0; s < 3; s++) {
      const i0 = Math.floor((t0 + r * per + s * 0.034) * rate), l = Math.floor(rate * 0.02);
      for (let i = 0; i < l; i++) d[(i0 + i) % n] += a * Math.sin(Math.PI * i / l) * Math.sin(TAU * f * i / rate);
    }
  }
  return norm(d, 0.7);
}

/** Tonnerre à la distance km : craquement (proche seulement), puis roulement de plusieurs coups. */
export function thunder(rate, km, seed) {
  const R = rng(seed), sec = 4.5 + 1.5 * Math.min(km, 4), n = Math.floor(rate * sec), d = new Float32Array(n), near = Math.max(0, 1 - km / 2.2), hits = [];
  for (let k = 0; k < 9; k++) hits.push([k === 0 ? 0 : 0.15 + Math.pow(R(), 1.3) * (sec - 2), (k === 0 ? 1 : 0.35 + 0.5 * R()), 1.1 + 1.6 * R()]);
  let b = 0, lp = 0;
  const cut = 0.035 / (1 + km * 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / rate, w = R() * 2 - 1;
    b = b * 0.996 + w * 0.06; lp += cut * 4 * (b - lp);
    let e = 0;
    for (const [t0, a, dec] of hits) if (t > t0) { const u = t - t0; e += a * Math.min(1, u * (12 + 30 * near)) * Math.exp(-u * dec); }
    const crack = near * Math.exp(-t * 9) * w * (R() < 0.35 ? 1 : 0.15);
    d[i] = (lp * e + crack * 0.5) * Math.min(1, (sec - t) * 2);
  }
  return norm(d, 0.95);
}

/** Pas de géant : un coup très grave, et la terre qui retombe. */
export function thud(rate, seed) {
  const n = Math.floor(rate * 0.9), d = new Float32Array(n), R = rng(seed); let lp = 0;
  for (let i = 0; i < n; i++) { const t = i / rate; lp += 0.05 * (R() * 2 - 1 - lp); d[i] = Math.sin(TAU * (34 * t + 3.2 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 7) * Math.min(1, t * 300) + lp * 2.2 * Math.exp(-t * 5); }
  return norm(d, 0.95);
}

/** Rugissement : une voix rauque qui monte puis retombe ; f0 : hauteur (Hz) ; souffle : part de bruit (0–1), forte pour le dragon et son jet. */
export function roar(rate, f0, souffle, seed) {
  const sec = 2.3, n = Math.floor(rate * sec), d = new Float32Array(n), R = rng(seed); let ph = 0, lp = 0, a = 0, b = 0, j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, w = R() * 2 - 1, e = Math.min(1, t * 9) * Math.pow(Math.max(0, 1 - t / sec), 0.9); j += 0.004 * (w - j);
    ph += f0 * (0.8 + 0.55 * Math.sin(Math.min(1, t / 1.1) * 2.4) + 14 * j) / rate; lp += 0.16 * (w - lp);
    const x = ((ph % 1) * 2 - 1) * (0.62 + 0.38 * Math.sin(TAU * 27 * t + 5 * j)) * (1 - souffle) + lp * (0.5 + 2.6 * souffle);
    // deux résonances de gorge
    a += 0.11 * (x - a); b += 0.05 * (a - b); d[i] = (a - 0.55 * b) * e;
  }
  return norm(d, 0.95);
}

/** Pluie : gouttes proches sur le casque et la route, sur fond de bruissement. Boucle de 3 s. */
export function rain(rate, seed) {
  const n = rate * 3, d = new Float32Array(n), R = rng(seed);
  let hp = 0;
  for (let i = 0; i < n; i++) { const w = R() * 2 - 1; hp += 0.22 * (w - hp); d[i] = (w - hp) * 0.16; }
  for (let k = 0; k < 420; k++) {
    const i0 = Math.floor(R() * n), a = 0.5 * Math.pow(R(), 3), f = 1200 + 3600 * R(), dec = 380 + 600 * R();
    for (let i = 0; i < rate * 0.01; i++) { const t = i / rate; d[(i0 + i) % n] += a * Math.exp(-t * dec) * Math.sin(TAU * f * t); }
  }
  return norm(d, 0.7);
}

/** Une respiration (0 : inspiration, 1 : expiration), soufflée ; dure `sec`. */
export function breath(rate, out, sec, seed) {
  const n = Math.floor(rate * sec), d = new Float32Array(n), R = rng(seed), f = out ? 900 : 1500, g = out ? 2100 : 3000;
  const r1 = Math.exp(-Math.PI * 500 / rate), r2 = Math.exp(-Math.PI * 900 / rate), c1 = 2 * r1 * Math.cos(TAU * f / rate), c2 = 2 * r2 * Math.cos(TAU * g / rate);
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = R() * 2 - 1, y = w + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y;
    const z = w + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = z;
    const t = i / n, e = out ? Math.min(1, t * 12) * Math.pow(1 - t, 1.6) : Math.pow(Math.sin(Math.PI * t), 1.3);
    d[i] = (y * 0.5 + z * 0.35) * e;
  }
  return norm(d, 0.7);
}

/** Éclaboussure de flaque. */
export function splash(rate, seed) {
  const n = Math.floor(rate * 0.55), d = new Float32Array(n), R = rng(seed);
  let lp = 0;
  for (let i = 0; i < n; i++) { const t = i / rate; lp += (0.5 * Math.exp(-t * 6) + 0.06) * ((R() * 2 - 1) - lp); d[i] = lp * Math.min(1, t * 90) * Math.exp(-t * 9) * (1 + 0.6 * (R() < 0.02 ? 2 : 0)); }
  return norm(d, 0.85);
}

/** Bidon vide qui tombe : deux modes de plastique creux. */
export function bottle(rate, seed) {
  const n = Math.floor(rate * 0.16), d = new Float32Array(n), R = rng(seed);
  for (let i = 0; i < n; i++) { const t = i / rate; d[i] = Math.exp(-t * 45) * (Math.sin(TAU * 330 * t) + 0.6 * Math.sin(TAU * 790 * t) * Math.exp(-t * 30) + 0.4 * (R() - 0.5) * Math.exp(-t * 200)); }
  return norm(d, 0.7);
}
