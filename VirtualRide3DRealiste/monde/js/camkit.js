/* Virtual Ride 3D Réaliste — outils de mouvement des caméras, sans three.js (testés sous Node) : ressort à amortissement critique (la
   caméra rejoint sa cible sans jamais la dépasser, de la même façon quel que soit le nombre d'images par seconde), bruit lisse des
   secousses, choc qui s'éteint. */

/** Ressort critique : x suit la cible avec un retard d'environ 2 / w secondes. */
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }

  set(x) { this.x = x; this.v = 0; return x; }

  /** Solution exacte sur dt pour une cible fixe. */
  step(target, w, dt) {
    const d = this.x - target, e = Math.exp(-w * dt), t = (this.v + w * d) * dt;
    this.v = (this.v - w * t) * e;
    this.x = target + (d + t) * e;
    return this.x;
  }
}

/** Bruit lisse à une dimension, entre −1 et 1 (interpolation quintique de valeurs tirées par hachage) : une graine par axe. */
export function noise1(t, seed) {
  const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  return h(i, seed) * (1 - u) + h(i + 1, seed) * u;
}
function h(i, seed) {
  let x = Math.imul(i ^ Math.imul(seed + 1, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2147483647.5 - 1;
}

/** Deux octaves de bruit. */
export const sway = (t, seed) => 0.72 * noise1(t, seed) + 0.28 * noise1(t * 2.7 + 9.1, seed + 50);

/** Choc : `add` cumule (0 à 1), la secousse vaut le carré de ce qui reste et s'éteint en moins d'une seconde. */
export class Trauma {
  constructor() { this.x = 0; }

  add(f) { this.x = Math.min(1, this.x + Math.max(0, f)); }

  step(dt) { this.x = Math.max(0, this.x - dt * 1.5); return this.x * this.x; }
}
