/* Virtual Ride 3D Réaliste — atlas des feuillages et des plantes : chaque couche est un rameau (ou une plante) MODÉLISÉ en géométrie,
   feuille par feuille et aiguille par aiguille, puis photographié par la carte graphique au chargement dans deux tableaux de textures :
     A : couleur de base (racine carrée de la couleur linéaire), couverture (alpha) ;
     N : normale (x, y, repère de la carte), translucidité (z : 0 bois, 1 limbe mince), occlusion entre feuilles (w).
   Les mipmaps sont calculés ici : couleur étendue sous les zones transparentes (pas de liseré), et couverture alpha conservée à chaque
   niveau (le feuillage ne s'éclaircit pas au loin).
   Une couche a sa base en bas au milieu (v = 0) et pousse vers le haut. */
import * as THREE from '../vendor/three/three.module.min.js';
import { rng } from './veg-rules.js';

/** Couches : rameaux d'arbres (0–15), plantes du sol (16–31). */
export const LAYER = {
  OAK: 0, BEECH: 1, BIRCH: 2, POPLAR: 3, SPRUCE: 4, FIR: 5, LARCH: 6, PINE: 7, CYPRESS: 8, OLIVE: 9, WILLOW: 10, FRUIT: 11, BUSH: 12, TWIGS: 13, VINE: 14, DEADBOUGH: 15,
  FERN: 16, MYRTLE: 17, HEATHER: 18, DAISY: 19, BUTTERCUP: 20, POPPY: 21, BELL: 22, UMBEL: 23, GRAMINEE: 24, SPIKE: 25, ROSETTE: 26, HERB: 27, IVY: 28, STRAW: 29, DANDELION: 30, REED: 31,
};
export const LAYERS = 32;
/** Seuil de transparence pour lequel la couverture est conservée dans les mipmaps. */
export const ALPHA_CUT = 0.45;

/* ---------------------------------------------------------------- maillage d'un rameau */

class Sprig {
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.r = rng(seed); }

  vert(x, y, z, nx, ny, nz, u, v, c, kind) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.p.push(x, y, z); this.n.push(nx / l, ny / l, nz / l); this.u.push(u, v, kind); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }

  // teinte variée autour d'une couleur (clarté ± k, jaunissement)
  tint(c, k) { const r = this.r, l = 1 + (r() - 0.5) * 2 * (k === undefined ? 0.22 : k), y = (r() - 0.5) * 0.16; return [c[0] * l * (1 + y), c[1] * l, c[2] * l * (1 - y)]; }

  /** Tige : ruban étroit au profil bombé le long d'une polyligne [[x, y, z], …]. */
  stem(pts, w0, w1, c) {
    const n = pts.length;
    let prev = -1;
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], p = pts[k];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const w = (w0 + (w1 - w0) * k / (n - 1)) * 0.5, sx = -dy * w, sy = dx * w;
      const i0 = this.vert(p[0] - sx, p[1] - sy, p[2], dy, -dx, 0.35, -1, k / n, c, 2);
      this.vert(p[0], p[1], p[2] + w, 0, 0, 1, 0, k / n, c, 2);
      this.vert(p[0] + sx, p[1] + sy, p[2], -dy, dx, 0.35, 1, k / n, c, 2);
      if (prev >= 0) for (const [q, r] of [[0, 1], [1, 2]]) this.i.push(prev + q, prev + r, i0 + q, prev + r, i0 + r, i0 + q);
      prev = i0;
    }
  }

  /**
   * Feuille : limbe plié le long de la nervure. (x, y, z) base, a : angle dans le plan (0 = vers +y), len, wid : demi-largeur,
   * prof(v) : profil 0..1, tilt : inclinaison hors du plan (rad), roll : rotation autour de la nervure, curl : cambrure.
   */
  leaf(x, y, z, a, len, wid, prof, segs, c, o = {}) {
    const tilt = o.tilt || 0, roll = o.roll || 0, curl = o.curl || 0, fold = o.fold === undefined ? 0.35 : o.fold, kind = o.kind === undefined ? 1 : o.kind;
    const dx = Math.sin(a), dy = Math.cos(a), cr = Math.cos(roll), sr = Math.sin(roll);
    let px = x, py = y, pz = z, prev = -1, t = tilt;
    const sl = len / segs;
    for (let k = 0; k <= segs; k++) {
      const v = k / segs, w = wid * Math.max(0, prof(v));
      const ct = Math.cos(t), st = Math.sin(t);
      // repère local : D le long de la nervure, S en travers, N la normale
      const Dx = dx * ct, Dy = dy * ct, Dz = st;
      const Sx = dy * cr + dx * st * sr, Sy = -dx * cr + dy * st * sr, Sz = -ct * sr;
      const Nx = Sy * Dz - Sz * Dy, Ny = Sz * Dx - Sx * Dz, Nz = Sx * Dy - Sy * Dx;
      const f = fold * w;
      const i0 = this.vert(px - Sx * w + Nx * f, py - Sy * w + Ny * f, pz - Sz * w + Nz * f, Nx + Sx * fold, Ny + Sy * fold, Nz + Sz * fold, -1, v, c, kind);
      this.vert(px, py, pz, Nx, Ny, Nz, 0, v, c, kind);
      this.vert(px + Sx * w + Nx * f, py + Sy * w + Ny * f, pz + Sz * w + Nz * f, Nx - Sx * fold, Ny - Sy * fold, Nz - Sz * fold, 1, v, c, kind);
      if (prev >= 0) for (const [q, r] of [[0, 1], [1, 2]]) this.i.push(prev + q, prev + r, i0 + q, prev + r, i0 + r, i0 + q);
      prev = i0;
      px += Dx * sl; py += Dy * sl; pz += Dz * sl; t -= curl / segs;
    }
  }

  /** Aiguille : un quadrilatère effilé. */
  needle(x, y, z, a, len, wid, c, tilt) {
    const ct = Math.cos(tilt || 0), st = Math.sin(tilt || 0);
    const dx = Math.sin(a) * ct, dy = Math.cos(a) * ct, sx = Math.cos(a) * wid, sy = -Math.sin(a) * wid;
    const g = (this.r() - 0.5) * 0.9;
    const nx = -st * Math.sin(a) + g * Math.cos(a), ny = -st * Math.cos(a) - g * Math.sin(a), nz = ct;
    const i0 = this.vert(x - sx, y - sy, z, nx, ny, nz, -1, 0, c, 0);
    this.vert(x + sx, y + sy, z, nx, ny, nz, 1, 0, c, 0);
    this.vert(x + dx * len + sx * 0.35, y + dy * len + sy * 0.35, z + st * len, nx, ny, nz, 1, 1, c, 0);
    this.vert(x + dx * len - sx * 0.35, y + dy * len - sy * 0.35, z + st * len, nx, ny, nz, -1, 1, c, 0);
    this.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }

  /** Fleur vue de trois quarts : pétales rayonnants et cœur ; flat : écrasement vertical (vue de profil). */
  flower(x, y, z, R, petals, cp, cc, o = {}) {
    const flat = o.flat || 0.55, turn = this.r() * 6.28;
    for (let k = 0; k < petals; k++) {
      const a = turn + (k / petals) * Math.PI * 2, wd = o.wid || (1.25 * Math.PI / petals) * R * 0.5;
      const c = this.tint(cp, 0.1);
      const dx = Math.sin(a), dy = Math.cos(a) * flat, sx = Math.cos(a) * wd, sy = -Math.sin(a) * wd * flat;
      const n = [dx * 0.5, dy * 0.5 + 0.4, 0.8];
      const i0 = this.vert(x, y, z, 0, 0.5, 1, 0, 0, c, 3);
      this.vert(x + dx * R * 0.6 - sx, y + dy * R * 0.6 - sy, z + 0.004, n[0], n[1], n[2], -1, 0.6, c, 3);
      this.vert(x + dx * R * 0.6 + sx, y + dy * R * 0.6 + sy, z + 0.004, n[0], n[1], n[2], 1, 0.6, c, 3);
      this.vert(x + dx * R - sx * 0.5, y + dy * R - sy * 0.5, z + 0.002, n[0], n[1], n[2], -0.5, 1, c, 3);
      this.vert(x + dx * R + sx * 0.5, y + dy * R + sy * 0.5, z + 0.002, n[0], n[1], n[2], 0.5, 1, c, 3);
      this.i.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 4, i0 + 1, i0 + 4, i0 + 3);
    }
    if (cc) this.ball(x, y + R * 0.05, z + 0.012, R * (o.heart || 0.3), cc, flat + 0.15);
  }

  /** Petite boule (bourgeon, baie, cœur de fleur). */
  ball(x, y, z, R, c, flat) {
    const f = flat || 1, i0 = this.vert(x, y, z + R, 0, 0, 1, 0, 0.5, c, 2), N = 7;
    for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; this.vert(x + Math.cos(a) * R, y + Math.sin(a) * R * f, z, Math.cos(a), Math.sin(a), 0.25, Math.cos(a), 0.5, c, 2); }
    for (let k = 0; k < N; k++) this.i.push(i0, i0 + 1 + k, i0 + 1 + ((k + 1) % N));
  }

  geometry() {
    // rien ne dépasse de la carte : un dessin trop large ou trop haut est resserré
    let mx = 0, my = 0; for (let k = 0; k < this.p.length; k += 3) { mx = Math.max(mx, Math.abs(this.p[k])); my = Math.max(my, this.p[k + 1]); }
    const kx = Math.min(1, 0.492 / mx), ky = Math.min(1, 0.992 / my); for (let k = 0; k < this.p.length; k += 3) { this.p[k] *= kx; this.p[k + 1] *= ky; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 3));
    g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

/* ---------------------------------------------------------------- profils et branches */

// (l'arrondi peut rendre un sinus à peine négatif : une puissance n'y survivrait pas)
const sinPos = (x) => Math.max(0, Math.sin(Math.PI * x));
const ovate = (v) => Math.pow(sinPos(Math.pow(v, 0.72)), 0.85) * (v < 0.08 ? 0.35 : 1);
const lance = (v) => Math.pow(sinPos(Math.pow(v, 0.85)), 0.9);
const lobed = (v) => (0.32 + 0.68 * Math.sin(Math.PI * Math.pow(v, 0.9))) * (0.66 + 0.34 * Math.cos(v * Math.PI * 2 * 4 + Math.PI)) * (v < 0.1 ? 0.2 : 1) * (v > 0.97 ? 0.4 : 1);
const delta = (v) => (v < 0.12 ? 0.05 : Math.pow(Math.max(0, 1 - (v - 0.12) / 0.88), 0.8) * Math.min(1, (v - 0.12) * 9));
const BARK = [0.045, 0.034, 0.024];

// tige courbe : de (x, y), angle a, longueur L, courbure b (rad), n points
function curve(x, y, z, a, L, b, n) {
  const out = [[x, y, z]];
  for (let k = 1; k <= n; k++) { a += b / n; x += Math.sin(a) * L / n; y += Math.cos(a) * L / n; out.push([x, y, z]); }
  out.a = a;
  return out;
}
const at = (pts, f) => { const q = Math.min(0.9999, Math.max(0, f)) * (pts.length - 1), i = Math.floor(q), t = q - i, a = pts[i], b = pts[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])]; };

/** Rameau de feuillu : une tige, des rameaux alternes, des feuilles le long de chacun. */
function broadSpray(S, o) {
  const r = S.r, main = curve(0, 0.0, 0, (r() - 0.5) * 0.1, 0.9, (r() - 0.5) * 0.35, 9);
  S.stem(main, 0.016, 0.005, o.bark || BARK);
  const twigs = [main];
  const n = o.twigs || 9;
  for (let k = 0; k < n; k++) {
    const f = 0.1 + 0.8 * (k + r() * 0.5) / n, p = at(main, f), side = k % 2 ? 1 : -1;
    const L = (o.reach || 0.46) * Math.sin(Math.PI * Math.min(0.98, 0.28 + f * 0.62)) * (0.8 + r() * 0.35);
    const t = curve(p[0], p[1], (r() - 0.5) * 0.1, p[3] + side * (o.angle || 0.95) * (0.8 + r() * 0.35), L, -side * (o.bend || 0.35) + (o.hang ? side * o.hang : 0), 6);
    S.stem(t, 0.008, 0.003, o.bark || BARK);
    twigs.push(t);
  }
  for (const t of twigs) {
    const m = Math.round((o.per || 15) * (t === main ? 1.1 : 1));
    for (let k = 0; k < m; k++) {
      const f = (t === main ? 0.12 : 0.08) + (t === main ? 0.88 : 0.92) * (k + r() * 0.6) / m, p = at(t, f), side = k % 2 ? 1 : -1;
      const sc = 0.72 + r() * 0.5, end = k === m - 1;
      S.leaf(p[0], p[1], p[2] + (r() - 0.3) * 0.09, p[3] + (end ? (r() - 0.5) * 0.5 : side * (0.55 + r() * 0.75)), o.len * sc, o.wid * sc, o.prof, o.segs || 6, S.tint(o.col, 0.28), { tilt: (r() - 0.45) * 1.0, roll: (r() - 0.5) * 1.5, curl: 0.5 * r(), fold: 0.12 + r() * 0.3 });
    }
  }
}

/** Branche de conifère : axe, rameaux latéraux et sous-rameaux garnis d'aiguilles. */
function conifer(S, o) {
  const r = S.r, main = curve(0, 0, 0, 0, 0.97, (r() - 0.5) * 0.1, 10);
  S.stem(main, 0.02, 0.006, BARK);
  const twigs = [[main, 1]];
  const n = o.twigs || 15;
  for (let k = 0; k < n; k++) for (const side of [-1, 1]) {
    const f = 0.03 + 0.9 * (k + r() * 0.7) / n, p = at(main, f);
    const L = (o.reach || 0.46) * Math.pow(sinPos(Math.min(1, 0.2 + 0.78 * f)), 0.8) * (0.82 + r() * 0.3);
    const t = curve(p[0], p[1], (r() - 0.5) * 0.06, side * (o.angle || 0.95) * (0.88 + r() * 0.25), L, -side * (o.bend === undefined ? 0.35 : o.bend), 5);
    S.stem(t, 0.008, 0.004, BARK);
    twigs.push([t, 0.8]);
    const sub = o.sub === undefined ? 3 : o.sub;
    for (let q = 0; q < sub; q++) for (const s2 of [-1, 1]) {
      if (L < 0.16 || r() < 0.15) continue;
      const g = 0.25 + 0.65 * (q + r() * 0.6) / sub, pp = at(t, g);
      const tt = curve(pp[0], pp[1], pp[2] + (r() - 0.5) * 0.04, pp[3] + s2 * (0.7 + r() * 0.2), L * 0.42 * (1 - g * 0.55), -s2 * 0.2, 3);
      S.stem(tt, 0.005, 0.003, BARK);
      twigs.push([tt, 0.62]);
    }
  }
  for (const [t, k0] of twigs) {
    let L = 0; for (let k = 1; k < t.length; k++) L += Math.hypot(t[k][0] - t[k - 1][0], t[k][1] - t[k - 1][1]);
    const m = Math.max(4, Math.round(L / (o.step || 0.0085)));
    const young = S.tint(o.tip, 0.15);
    for (let k = 0; k < m; k++) {
      const f = (k + r() * 0.5) / m, p = at(t, f), len = o.needle * (0.75 + r() * 0.4) * (0.7 + 0.3 * k0) * (1 - 0.35 * f * f);
      const c = S.tint(o.col, 0.3), e = f > 0.72 ? (f - 0.72) / 0.28 * 0.7 : 0;
      const cc = [c[0] + (young[0] - c[0]) * e, c[1] + (young[1] - c[1]) * e, c[2] + (young[2] - c[2]) * e];
      for (const side of [-1, 1]) S.needle(p[0], p[1], p[2] + 0.004, p[3] + side * (o.open || 0.95) * (0.75 + r() * 0.4), len, o.w || 0.0028, cc, (r() - 0.35) * (o.round || 0.9));
      if (o.round !== 0) S.needle(p[0], p[1], p[2] + 0.008, p[3] + (r() - 0.5) * 1.1, len * 0.8, o.w || 0.0028, cc, 0.5 + r() * 0.5);
    }
  }
}

/** Bouquets d'aiguilles (pin : longues, en brosse au bout des pousses ; mélèze : rosettes le long des rameaux). */
function tufts(S, o) {
  const r = S.r, main = curve(0, 0, 0, 0, 0.72, 0.15, 7);
  S.stem(main, 0.02, 0.008, BARK);
  const shoots = [main];
  for (let k = 0; k < o.shoots; k++) {
    const f = 0.12 + 0.86 * (k + r() * 0.4) / o.shoots, p = at(main, f), side = k % 2 ? 1 : -1;
    const t = curve(p[0], p[1], (r() - 0.5) * 0.12, p[3] + side * (0.75 + r() * 0.4), o.reach * (1 - 0.35 * f) * (0.8 + r() * 0.3), -side * 0.6, 5);
    S.stem(t, 0.01, 0.006, BARK); shoots.push(t);
  }
  for (const t of shoots) {
    const f0 = t === main ? 0.55 : o.from;
    for (let k = 0; k < o.knots; k++) {
      const p = at(t, f0 + (1 - f0) * k / Math.max(1, o.knots - 1)), z = p[2] + (r() - 0.5) * 0.05;
      const c0 = S.tint(o.col, 0.25);
      for (let q = 0; q < o.per; q++) {
        const a = o.full ? r() * 6.283 : p[3] + (r() - 0.5) * o.fan;
        S.needle(p[0], p[1], z, a, o.needle * (0.65 + r() * 0.5), o.w, S.tint(c0, 0.18), (r() - 0.3) * 1.2);
      }
    }
  }
}

/** Herbacée dressée : tiges depuis la base ; f(S, tige, k) habille chaque tige. */
function stems(S, n, spread, h, w, c, f) {
  const r = S.r;
  for (let k = 0; k < n; k++) {
    const u = n > 1 ? k / (n - 1) - 0.5 : 0;
    const t = curve(u * spread * 0.35, 0, (r() - 0.5) * 0.1, u * 0.7 + (r() - 0.5) * 0.25, h * (0.72 + r() * 0.3), (r() - 0.5) * 0.5 + u * 0.35, 8);
    S.stem(t, w, w * 0.6, S.tint(c, 0.15));
    f(t, k);
  }
}
function blades(S, n, h, w, c, spread, bend) {
  const r = S.r;
  for (let k = 0; k < n; k++) {
    const x = (r() - 0.5) * spread, a = x * 1.6 + (r() - 0.5) * 0.7, L = h * (0.5 + r() * 0.5);
    S.leaf(x * 0.5, 0, (r() - 0.5) * 0.12, a, L, w * (0.7 + r() * 0.6), (v) => (1 - v * v) * 0.9 + 0.05, 7, S.tint(c, 0.25), { tilt: (r() - 0.5) * 0.4, curl: (r() - 0.3) * (bend || 1.2), roll: (r() - 0.5) * 1.6 });
  }
}

/** Rameaux d'une couche (géométrie), pour les essais. */
export function sprigGeometry(l, o) { const S = new Sprig(4200 + l * 97); DRAW[l](S, o || {}); return S.geometry(); }

const GREEN = [0.052, 0.098, 0.020], STEM = [0.070, 0.105, 0.030];

/** Chaque couche : son dessin. */
const DRAW = {
  [LAYER.OAK]: (S) => broadSpray(S, { len: 0.105, wid: 0.037, prof: lobed, segs: 14, per: 13, twigs: 9, col: [0.048, 0.090, 0.018] }),
  [LAYER.BEECH]: (S) => broadSpray(S, { len: 0.080, wid: 0.027, prof: ovate, per: 16, twigs: 10, col: [0.058, 0.112, 0.021] }),
  [LAYER.BIRCH]: (S) => broadSpray(S, { len: 0.060, wid: 0.024, prof: delta, segs: 6, per: 18, twigs: 11, reach: 0.44, hang: 0.5, col: [0.075, 0.128, 0.026], bark: [0.06, 0.04, 0.03] }),
  [LAYER.POPLAR]: (S) => broadSpray(S, { len: 0.072, wid: 0.032, prof: delta, segs: 6, per: 16, twigs: 10, angle: 0.65, reach: 0.42, col: [0.064, 0.108, 0.028] }),
  [LAYER.SPRUCE]: (S) => conifer(S, { needle: 0.028, w: 0.0027, col: [0.021, 0.045, 0.014], tip: [0.044, 0.082, 0.022], twigs: 13, sub: 3, bend: 0.5 }),
  [LAYER.FIR]: (S) => conifer(S, { needle: 0.030, w: 0.0032, step: 0.0100, open: 1.25, round: 0.35, col: [0.018, 0.041, 0.017], tip: [0.034, 0.066, 0.024], twigs: 11, angle: 1.05, sub: 2 }),
  [LAYER.LARCH]: (S) => tufts(S, { shoots: 11, reach: 0.44, from: 0.08, knots: 9, per: 20, needle: 0.055, w: 0.0026, full: true, col: [0.066, 0.112, 0.030] }),
  [LAYER.PINE]: (S) => tufts(S, { shoots: 9, reach: 0.40, from: 0.5, knots: 5, per: 60, needle: 0.150, w: 0.0030, fan: 3.6, col: [0.034, 0.062, 0.022] }),
  [LAYER.CYPRESS]: (S) => conifer(S, { needle: 0.016, w: 0.0060, step: 0.0075, open: 0.55, round: 0.5, col: [0.022, 0.044, 0.014], tip: [0.036, 0.062, 0.018], twigs: 16, angle: 0.6, bend: 0.5, reach: 0.40, sub: 4 }),
  [LAYER.OLIVE]: (S) => broadSpray(S, { len: 0.100, wid: 0.013, prof: lance, segs: 4, per: 16, twigs: 11, col: [0.080, 0.098, 0.056] }),
  // le saule pend : la couche se lit de haut en bas (la base est l'attache)
  [LAYER.WILLOW]: (S) => { const r = S.r; for (let k = 0; k < 13; k++) { const x = (k / 12 - 0.5) * 0.8, t = curve(x * 0.55, 0, (r() - 0.5) * 0.12, x * 0.9, 0.72 + r() * 0.26, -x * 0.9 + (r() - 0.5) * 0.25, 8); S.stem(t, 0.006, 0.003, BARK); for (let q = 0; q < 22; q++) { const p = at(t, 0.06 + 0.94 * q / 22); S.leaf(p[0], p[1], p[2] + (r() - 0.5) * 0.04, p[3] + (q % 2 ? 1 : -1) * (0.35 + r() * 0.4), 0.105 * (0.7 + r() * 0.5), 0.010, lance, 4, S.tint([0.080, 0.122, 0.036], 0.25), { roll: (r() - 0.5) * 1.8, tilt: (r() - 0.5) * 0.7 }); } } },
  [LAYER.FRUIT]: (S) => broadSpray(S, { len: 0.085, wid: 0.028, prof: ovate, per: 14, twigs: 10, col: [0.052, 0.100, 0.020] }),
  [LAYER.BUSH]: (S) => broadSpray(S, { len: 0.075, wid: 0.028, prof: ovate, per: 15, twigs: 11, reach: 0.48, angle: 0.8, col: [0.046, 0.086, 0.018] }),
  [LAYER.TWIGS]: (S) => { const r = S.r, grow = (x, y, z, a, L, w, d) => { const t = curve(x, y, z, a, L, (r() - 0.5) * 0.5, 6); S.stem(t, w, w * 0.55, S.tint([0.060, 0.048, 0.036], 0.2)); if (d < 3) { const n = d === 0 ? 9 : 4; for (let k = 0; k < n; k++) { const p = at(t, 0.2 + 0.78 * (k + r() * 0.5) / n); grow(p[0], p[1], p[2] + (r() - 0.5) * 0.05, p[3] + (k % 2 ? 1 : -1) * (0.55 + r() * 0.35), L * (d === 0 ? 0.46 : 0.42) * (1 - 0.35 * k / n), w * 0.55, d + 1); } } }; grow(0, 0, 0, 0, 0.95, 0.020, 0); },
  [LAYER.VINE]: (S) => broadSpray(S, { len: 0.180, wid: 0.090, prof: (v) => lobed(v) * 1.05, segs: 14, per: 7, twigs: 8, reach: 0.44, col: [0.058, 0.105, 0.020] }),
  [LAYER.DEADBOUGH]: (S) => conifer(S, { needle: 0.028, step: 0.034, col: [0.085, 0.050, 0.026], tip: [0.10, 0.065, 0.035], twigs: 13, sub: 2 }),
  // fougère : fronde bipennée
  [LAYER.FERN]: (S) => { const r = S.r, main = curve(0, 0, 0, 0, 0.98, 0.12, 14); S.stem(main, 0.014, 0.003, [0.085, 0.090, 0.030]); const N = 30; for (let k = 0; k < N; k++) for (const s of [-1, 1]) { const f = 0.14 + 0.85 * k / N, p = at(main, f), L = 0.40 * Math.pow(sinPos(Math.min(1, 0.30 + 0.70 * f)), 1.1) * (0.92 + r() * 0.14); const t = curve(p[0], p[1], 0, p[3] + s * 1.18, L, -s * 0.22, 6); const m = Math.max(4, Math.round(L / 0.021)); const c = S.tint([0.056, 0.110, 0.022], 0.2); for (let q = 0; q < m; q++) { const g = q / m, pp = at(t, g); for (const s2 of [-1, 1]) S.leaf(pp[0], pp[1], 0.004 * s2, pp[3] + s2 * 1.05, 0.052 * (1 - g * 0.8) * (0.55 + L * 1.6), 0.0095, lance, 3, c, { tilt: 0.15 + r() * 0.2, roll: s2 * 0.3 }); } } },
  // myrtillier : petites tiges ramifiées, petites feuilles, baies
  [LAYER.MYRTLE]: (S) => { const r = S.r; stems(S, 9, 1.6, 0.74, 0.012, [0.070, 0.085, 0.030], (t) => { for (let k = 0; k < 6; k++) { const p = at(t, 0.3 + 0.7 * k / 6), b = curve(p[0], p[1], p[2], p[3] + (k % 2 ? 1 : -1) * 0.7, 0.22 * (0.8 + r() * 0.4), 0, 4); S.stem(b, 0.006, 0.004, [0.070, 0.085, 0.030]); for (let q = 0; q < 9; q++) { const pp = at(b, 0.1 + 0.9 * q / 9); S.leaf(pp[0], pp[1], pp[2] + (r() - 0.5) * 0.06, pp[3] + (q % 2 ? 1 : -1) * (0.7 + r() * 0.5), 0.070 * (0.7 + r() * 0.5), 0.022, ovate, 5, S.tint([0.050, 0.095, 0.024], 0.3), { roll: (r() - 0.5) * 1.4, tilt: (r() - 0.4) * 0.8 }); } if (r() < 0.5) S.ball(p[0] + (r() - 0.5) * 0.05, p[1] - 0.02, 0.06, 0.013, [0.018, 0.022, 0.060]); } }); },
  [LAYER.HEATHER]: (S, o) => { const r = S.r; stems(S, 24, 1.9, 0.72, 0.008, [0.075, 0.088, 0.034], (t) => { for (let q = 0; q < 40; q++) { const f = 0.15 + 0.85 * q / 40, p = at(t, f); if (f < 0.5) S.needle(p[0], p[1], p[2], p[3] + (r() - 0.5) * 2.4, 0.032, 0.003, S.tint([0.050, 0.070, 0.024], 0.3), 0.2); else S.ball(p[0] + (r() - 0.5) * 0.034, p[1], p[2] + r() * 0.02, 0.0085, S.tint(o.bloom ? [0.250, 0.092, 0.180] : [0.095, 0.112, 0.042], 0.35)); } }); },
  [LAYER.DAISY]: (S) => { const r = S.r; blades(S, 34, 0.42, 0.010, GREEN, 0.9); stems(S, 9, 1.5, 0.82, 0.007, STEM, (t) => { const p = at(t, 1); S.flower(p[0], p[1], 0.08 + r() * 0.05, 0.058 * (0.85 + r() * 0.3), 13, [0.62, 0.62, 0.58], [0.52, 0.33, 0.02], { flat: 0.45 + r() * 0.3 }); }); },
  [LAYER.BUTTERCUP]: (S) => { const r = S.r; blades(S, 30, 0.45, 0.011, GREEN, 0.9); stems(S, 11, 1.5, 0.85, 0.006, STEM, (t) => { const p = at(t, 1), q = at(t, 0.55); S.leaf(q[0], q[1], q[2], q[3] + (r() - 0.5) * 2, 0.10, 0.022, lobed, 8, S.tint(GREEN), {}); S.flower(p[0], p[1], 0.08, 0.040 * (0.85 + r() * 0.3), 5, [0.62, 0.42, 0.01], [0.45, 0.32, 0.02], { flat: 0.6 }); }); },
  [LAYER.POPPY]: (S) => { const r = S.r; blades(S, 30, 0.42, 0.011, [0.060, 0.100, 0.030], 0.9); stems(S, 7, 1.5, 0.85, 0.006, STEM, (t) => { const p = at(t, 1); if (r() < 0.25) S.ball(p[0], p[1], 0.05, 0.020, STEM, 1.4); else S.flower(p[0], p[1], 0.08, 0.075 * (0.85 + r() * 0.3), 4, [0.52, 0.026, 0.010], [0.015, 0.012, 0.012], { flat: 0.7, wid: 0.062, heart: 0.2 }); }); },
  [LAYER.BELL]: (S) => { const r = S.r; blades(S, 30, 0.42, 0.010, GREEN, 0.9); stems(S, 8, 1.4, 0.85, 0.007, STEM, (t) => { for (let k = 0; k < 6; k++) { const p = at(t, 0.55 + 0.45 * k / 5); S.leaf(p[0], p[1], 0.05, p[3] + (k % 2 ? 1 : -1) * (1.3 + r() * 0.8), 0.062, 0.024, (v) => 0.45 + 0.55 * v, 4, S.tint([0.115, 0.100, 0.420], 0.25), { kind: 3, curl: -0.5 }); } }); },
  [LAYER.UMBEL]: (S) => { const r = S.r; blades(S, 26, 0.4, 0.010, GREEN, 0.9); stems(S, 5, 1.3, 0.80, 0.010, STEM, (t) => { const p = at(t, 1), R = 0.13 * (0.8 + r() * 0.4); for (let k = 0; k < 13; k++) { const a = (k / 12 - 0.5) * 2.2, x = p[0] + Math.sin(a) * R, y = p[1] + Math.cos(a) * R * 0.55 + 0.01; S.stem([[p[0], p[1], 0], [x, y, 0]], 0.003, 0.002, STEM); for (let q = 0; q < 12; q++) S.ball(x + (r() - 0.5) * 0.045, y + (r() - 0.2) * 0.020, 0.02 + r() * 0.03, 0.0062, S.tint([0.60, 0.60, 0.52], 0.1)); } const q = at(t, 0.4); for (let k = 0; k < 7; k++) S.leaf(q[0], q[1], 0, q[3] + (k - 3) * 0.35, 0.17, 0.012, lobed, 8, S.tint(GREEN), {}); }); },
  // graminées : feuilles fines, chaumes et épis ou panicules
  [LAYER.GRAMINEE]: (S) => { const r = S.r; blades(S, 46, 0.62, 0.008, [0.075, 0.100, 0.030], 1.0, 1.4); stems(S, 12, 1.7, 0.92, 0.005, [0.140, 0.130, 0.055], (t, k) => { const pan = k % 3 === 0; for (let q = 0; q < 26; q++) { const f = 0.70 + 0.30 * q / 26, p = at(t, f); S.needle(p[0], p[1], p[2] + 0.01, p[3] + (q % 2 ? 1 : -1) * (pan ? 0.8 : 0.35), (pan ? 0.075 : 0.034) * (1.25 - (f - 0.7) * 2.5) * (0.7 + r() * 0.6), 0.0042, S.tint([0.200, 0.160, 0.072], 0.25), 0.3); } }); },
  // épis pourpres (épilobe, sauge, digitale)
  [LAYER.SPIKE]: (S) => { const r = S.r; blades(S, 18, 0.34, 0.011, GREEN, 0.9); stems(S, 6, 1.3, 0.92, 0.010, [0.080, 0.080, 0.030], (t) => { for (let k = 0; k < 12; k++) { const p = at(t, 0.08 + 0.45 * k / 12); S.leaf(p[0], p[1], p[2], p[3] + (k % 2 ? 1 : -1) * 0.95, 0.16 * (1 - k / 22), 0.016, lance, 5, S.tint(GREEN), { curl: 0.7, roll: r() - 0.5 }); } for (let k = 0; k < 30; k++) { const f = 0.52 + 0.47 * k / 30, p = at(t, f); S.flower(p[0] + (r() - 0.5) * 0.062 * (1.4 - f), p[1], 0.03 + r() * 0.04, 0.027 * (1.55 - f), 4, [0.400, 0.075, 0.300], null, { flat: 0.8 }); } }); },
  // rosette de larges feuilles (plantain, gentiane, rumex)
  [LAYER.ROSETTE]: (S) => { const r = S.r; for (let k = 0; k < 15; k++) { const a = (k / 14 - 0.5) * 2.7; S.leaf(0, 0.01, (r() - 0.4) * 0.12, a + (r() - 0.5) * 0.2, 0.52 + r() * 0.36, 0.080, (v) => (v < 0.18 ? 0.14 : ovate((v - 0.18) / 0.82)), 9, S.tint([0.052, 0.098, 0.022], 0.25), { curl: 0.9, tilt: 0.3, roll: (r() - 0.5) * 0.9 }); } },
  [LAYER.HERB]: (S) => { const r = S.r; stems(S, 7, 1.7, 0.90, 0.010, STEM, (t) => { for (let k = 0; k < 11; k++) { const f = 0.12 + 0.86 * k / 11, p = at(t, f); for (const s of [-1, 1]) S.leaf(p[0], p[1], p[2] + (r() - 0.4) * 0.09, p[3] + s * (0.95 + r() * 0.4), 0.17 * (1.05 - f * 0.55), 0.042, ovate, 7, S.tint([0.046, 0.086, 0.020], 0.25), { curl: 0.7, roll: (r() - 0.5) * 1.2, tilt: 0.1 }); } }); },
  [LAYER.IVY]: (S) => { const r = S.r; for (let k = 0; k < 9; k++) { const t = curve((k / 8 - 0.5) * 0.7, 0, 0, (r() - 0.5) * 0.8, 0.85 + r() * 0.1, (r() - 0.5) * 1.2, 8); S.stem(t, 0.007, 0.004, BARK); for (let q = 0; q < 13; q++) { const p = at(t, q / 13); S.leaf(p[0], p[1], r() * 0.08, p[3] + (q % 2 ? 1 : -1) * (0.5 + r()), 0.10 * (0.7 + r() * 0.5), 0.048, lobed, 10, S.tint([0.030, 0.062, 0.016], 0.25), { roll: r() - 0.5, tilt: 0.2 }); } } },
  [LAYER.STRAW]: (S) => { blades(S, 90, 0.95, 0.007, [0.200, 0.165, 0.075], 1.2, 1.8); },
  [LAYER.DANDELION]: (S) => { const r = S.r; for (let k = 0; k < 15; k++) S.leaf(0, 0, r() * 0.08, (k / 14 - 0.5) * 2.8, 0.5 + r() * 0.18, 0.050, lobed, 14, S.tint(GREEN), { curl: 0.8, tilt: 0.2 }); stems(S, 6, 1.4, 0.72, 0.010, STEM, (t) => { const p = at(t, 1); S.flower(p[0], p[1], 0.09, 0.070, 22, [0.62, 0.40, 0.01], [0.55, 0.34, 0.01], { flat: 0.45, wid: 0.012 }); }); },
  [LAYER.REED]: (S) => { blades(S, 40, 0.98, 0.013, [0.075, 0.105, 0.034], 0.9, 0.7); stems(S, 5, 1.2, 0.95, 0.008, STEM, (t) => { const p = at(t, 0.80), q = at(t, 0.93); S.stem([[p[0], p[1], 0.07], [q[0], q[1], 0.07]], 0.036, 0.032, [0.090, 0.045, 0.020]); }); },
};

/* ---------------------------------------------------------------- photographie et mipmaps */

const VERT = /* glsl */`
attribute vec3 aU, aC;
varying vec3 vU, vC, vN; varying float vZ;
void main() { vU = aU; vC = aC; vN = normal; vZ = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
uniform float uOut;
varying vec3 vU, vC, vN; varying float vZ;
void main() {
  vec3 n = normalize(vN);
  if (n.z < 0.0) n = -n;
  float kind = floor(vU.z + 0.5);
  vec3 c = vC;
  float ao = smoothstep(-0.10, 0.06, vZ), tr = 0.0;
  if (kind == 1.0) {                 // limbe : nervure centrale claire, nervures secondaires, bord plus sombre
    float mid = 1.0 - smoothstep(0.03, 0.10, abs(vU.x));
    float sv = pow(0.5 + 0.5 * cos((vU.y * 7.0 - abs(vU.x) * 1.3) * 6.2831853), 10.0) * smoothstep(0.05, 0.3, abs(vU.x));
    c *= 1.0 + 0.55 * mid + 0.22 * sv;
    c *= 0.90 + 0.18 * vU.y;
    tr = 1.0 - 0.65 * mid - 0.3 * sv;
  } else if (kind == 0.0) { c *= 0.85 + 0.3 * vU.y; tr = 0.35; }
  else if (kind == 3.0) { c *= 0.80 + 0.25 * vU.y; tr = 0.9; }
  if (uOut < 0.5) gl_FragColor = vec4(sqrt(clamp(c * mix(0.62, 1.0, ao), 0.0, 1.0)), 1.0);
  else gl_FragColor = vec4(n.xy * 0.5 + 0.5, tr, ao);
}`;

/**
 * Niveaux de mipmaps d'une couche : A et N (RGBA 8 bits, taille s × s) → écrits dans les tableaux des niveaux, à la couche l.
 * La couleur est moyennée en pondérant par la couverture ; les trous sont remplis par le niveau supérieur ; la couverture au seuil
 * ALPHA_CUT est la même à tous les niveaux.
 */
export function buildMips(A, N, s, mipsA, mipsN, l) {
  const lev = [];
  let n = s, w = new Float32Array(s * s), C = new Float32Array(s * s * 7);
  for (let i = 0; i < s * s; i++) {
    const a = A[i * 4 + 3] / 255; w[i] = a;
    if (a > 0) for (let k = 0; k < 3; k++) { C[i * 7 + k] = A[i * 4 + k] / a; }   // cible multi-échantillonnée : couleur prémultipliée
    if (a > 0) for (let k = 0; k < 4; k++) C[i * 7 + 3 + k] = N[i * 4 + k] / a;
  }
  lev.push({ n, w, C });
  while (n > 1) {
    const m = n >> 1, W = new Float32Array(m * m), D = new Float32Array(m * m * 7);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const o = y * m + x, i = (y * 2) * n + x * 2;
      let sum = 0;
      for (let q = 0; q < 4; q++) { const j = i + (q & 1) + (q >> 1) * n, a = w[j]; if (!a) continue; sum += a; for (let k = 0; k < 7; k++) D[o * 7 + k] += C[j * 7 + k] * a; }
      if (sum) for (let k = 0; k < 7; k++) D[o * 7 + k] /= sum;
      W[o] = sum / 4;
    }
    n = m; w = W; C = D; lev.push({ n, w, C });
  }
  // trous : la couleur du niveau supérieur (du plus grossier au plus fin)
  for (let q = lev.length - 2; q >= 0; q--) {
    const a = lev[q], b = lev[q + 1];
    for (let y = 0; y < a.n; y++) for (let x = 0; x < a.n; x++) {
      const o = y * a.n + x;
      if (a.w[o] > 0) continue;
      const p = (y >> 1) * b.n + (x >> 1);
      for (let k = 0; k < 7; k++) a.C[o * 7 + k] = b.C[p * 7 + k];
    }
  }
  let cover = 0; for (let i = 0; i < s * s; i++) if (lev[0].w[i] >= ALPHA_CUT) cover++;
  cover /= s * s;
  const scales = [];
  for (let q = 0; q < lev.length && q < mipsA.length; q++) {
    const { n: m, w: W, C: D } = lev[q], cnt = m * m, base = l * cnt * 4;
    let k0 = 1;
    if (q > 0 && cnt >= 16) {
      const h = new Int32Array(257); for (let i = 0; i < cnt; i++) h[Math.round(W[i] * 256)]++;
      let acc = 0, t = 256; while (t > 1 && (acc += h[t]) < cover * cnt) t--;
      k0 = Math.min(4, Math.max(1, ALPHA_CUT / (t / 256)));
    } else if (q > 0) k0 = scales[q - 1];
    scales.push(k0);
    const da = mipsA[q].data, dn = mipsN[q].data;
    for (let i = 0; i < cnt; i++) {
      const o = base + i * 4;
      da[o] = D[i * 7]; da[o + 1] = D[i * 7 + 1]; da[o + 2] = D[i * 7 + 2]; da[o + 3] = Math.min(255, W[i] * k0 * 255);
      for (let k = 0; k < 4; k++) dn[o + k] = D[i * 7 + 3 + k];
    }
  }
  return { cover, scales };
}

/** Photographie toutes les couches : {A, N} (tableaux de textures), size : pixels par couche. */
export function bakeVegAtlas(renderer, size, o) {
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: o.samples || 4, type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const mat = new THREE.ShaderMaterial({ uniforms: { uOut: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
  const cam = new THREE.OrthographicCamera(-0.5, 0.5, 1, 0, 0.1, 10);
  cam.position.z = 5;
  const scene = new THREE.Scene();
  const nm = Math.log2(size) + 1, mk = () => Array.from({ length: nm }, (_, q) => ({ data: new Uint8Array((size >> q) * (size >> q) * 4 * LAYERS), width: size >> q, height: size >> q }));
  const mA = mk(), mN = mk(), bA = new Uint8Array(size * size * 4), bN = new Uint8Array(size * size * 4);
  const prev = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  for (let l = 0; l < LAYERS; l++) {
    const mesh = new THREE.Mesh(sprigGeometry(l, o), mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    for (const [out, buf] of [[0, bA], [1, bN]]) {
      mat.uniforms.uOut.value = out;
      renderer.setRenderTarget(rt);
      renderer.clear(true, true, false);
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    }
    // la passe des normales n'a pas de couverture (alpha : occlusion) : elle est remise par A
    buildMips(bA, bN, size, mA, mN, l);
    scene.remove(mesh); mesh.geometry.dispose();
  }
  renderer.setRenderTarget(prev); renderer.setClearColor(clear, ca);
  rt.dispose(); mat.dispose();
  const tex = (m) => {
    const t = new THREE.CompressedArrayTexture(m, size, size, LAYERS, THREE.RGBAFormat, THREE.UnsignedByteType);   // mipmaps fournis
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  };
  return { A: tex(mA), N: tex(mN), mips: mA };
}
