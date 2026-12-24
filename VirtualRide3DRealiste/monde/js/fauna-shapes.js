/* Virtual Ride 3D Réaliste — corps des animaux (vache, mouton, chèvre, cheval, écureuil, oiseau), générés : des anneaux enfilés sur une
   ligne (le dos, le cou, une patte), reliés en un maillage fermé de quelques centaines de triangles. Avant : +z, haut : +y, sabots à y = 0.
   Attributs de chaque sommet, lus par js/fauna.js :
     aRig  partie (0 corps, 1 cou et tête, 2 patte, 3 queue, 4 aile), hauteur et avancée de l'articulation, poids (cou) ou décalage du pas (patte)
     aCol  couleur propre (linéaire), et 0 : cette couleur ; 0,25 : la seconde couleur de l'animal ; 0,5 : sa robe ; 1 : sa robe et ses taches */
import * as THREE from 'three';

const lin = (hex) => new THREE.Color(hex).toArray();
const PINK = lin('#d99a90'), HOOF = lin('#2a2422'), DARK = lin('#1c1a1d'), HORN = lin('#cdbd96'), WHITE = lin('#e9e4da');

export class Shape {
  /** fine : tous les anneaux et leurs côtés ; sinon un modèle allégé, vu de loin. */
  constructor(fine) { this.fine = fine; this.P = []; this.R = []; this.C = []; this.I = []; }

  /**
   * rings : [[x, y, z, demi-largeur, demi-hauteur dessus, dessous]…] ; o : {sides, col (couleur) ou coat (0,25, 0,5 ou 1), rig [partie, y, z, k] ou (anneau 0–1) => k,
   * ax : axe de la largeur (défaut : x)}.
   */
  loft(rings, o = {}) {
    let L = rings; if (!this.fine && L.length > 4 && !o.keep) L = L.filter((_, i) => i === 0 || i === L.length - 1 || i % 2 === 1);
    const n = Math.max(3, this.fine ? o.sides || 8 : Math.ceil((o.sides || 8) * 0.6)), base = this.P.length / 3, ax = new THREE.Vector3(...(o.ax || [1, 0, 0])), t = new THREE.Vector3(), X = new THREE.Vector3(), U = new THREE.Vector3();
    const [part, py, pz, k0] = o.rig || [0, 0, 0, 0], c = o.col || [1, 1, 1], mask = o.col ? 0 : o.coat || 1;
    const put = (x, y, z, k) => { this.P.push(x, y, z); this.R.push(part, py, pz, typeof k0 === 'function' ? k0(k) : k0 || 0); this.C.push(c[0], c[1], c[2], mask); };
    L.forEach((r, i) => {
      const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], k = i / (L.length - 1);
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); X.copy(ax).addScaledVector(t, -ax.dot(t)).normalize(); U.crossVectors(t, X);
      for (let s = 0; s < n; s++) {
        const q = s / n * 2 * Math.PI + (o.turn || 0), co = Math.cos(q), si = Math.sin(q), h = si > 0 ? r[4] : r[5] === undefined ? r[4] : r[5], f = o.bump ? 1 + o.bump * Math.sin(i * 5.1 + s * 2.7) : 1;
        put(r[0] + (X.x * r[3] * co + U.x * h * si) * f, r[1] + (X.y * r[3] * co + U.y * h * si) * f, r[2] + (X.z * r[3] * co + U.z * h * si) * f, k);
      }
      if (i) for (let s = 0; s < n; s++) { const A = base + (i - 1) * n + s, B = base + (i - 1) * n + (s + 1) % n; this.I.push(A, B, A + n, B, B + n, A + n); }
    });
    for (const end of [0, L.length - 1]) {
      const r = L[end], m = this.P.length / 3, q = base + end * n; put(r[0], r[1], r[2], end ? 1 : 0);
      for (let s = 0; s < n; s++) { const A = q + s, B = q + (s + 1) % n; if (end) this.I.push(m, A, B); else this.I.push(m, B, A); }
    }
    return this;
  }

  /** Deux fois la même pièce, à gauche et à droite. rig(côté) : articulation. */
  pair(rings, o, rig) {
    for (const s of [-1, 1]) this.loft(rings.map((r) => [r[0] * s, ...r.slice(1)]), Object.assign({}, o, rig ? { rig: rig(s) } : {}));
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('aRig', F(this.R, 4)); g.setAttribute('aCol', F(this.C, 4)); g.setIndex(this.I);
    g.computeVertexNormals();
    return g;
  }
}

// pattes : l'épaule et la hanche en haut, le pas croisé (avant gauche avec arrière droite)
const legs = (S, h, front, hind, o = {}) => {
  o = Object.assign({ keep: true }, o);
  S.pair(front, Object.assign({ sides: 6 }, o), (s) => [2, h, front[0][2], s < 0 ? 0 : 0.5]);
  S.pair(hind, Object.assign({ sides: 6 }, o), (s) => [2, h, hind[0][2], s < 0 ? 0.5 : 0]);
  const hoof = (r, k) => { const q = r[r.length - 1]; S.pair([[q[0], 0.09 * o.k, q[2], q[3] * 1.05, q[4] * 1.05], [q[0], 0, q[2] + 0.02 * o.k, q[3] * 1.35, q[4] * 1.4]], { sides: 6, col: HOOF }, (s) => [2, h, r[0][2], (s < 0) === (k > 0) ? 0 : 0.5]); };
  hoof(front, 1); hoof(hind, -1);
};
const neck = (y, z, a = 0.25) => [1, y, z, (k) => Math.min(1, a + (1 - a) * k * 1.7)];

function cow(fine) {
  const S = new Shape(fine), H = [1, 1.18, 0.66, 1];
  S.loft([[0, 1.20, -1.04, 0.09, 0.08, 0.14], [0, 1.18, -0.94, 0.24, 0.19, 0.28], [0, 1.15, -0.72, 0.30, 0.25, 0.36], [0, 1.08, -0.36, 0.33, 0.28, 0.42], [0, 1.04, 0.02, 0.36, 0.31, 0.45], [0, 1.05, 0.36, 0.32, 0.34, 0.42], [0, 1.09, 0.60, 0.25, 0.33, 0.38], [0, 1.14, 0.80, 0.16, 0.24, 0.30]], { sides: 12 });
  S.loft([[0, 1.14, 0.62, 0.17, 0.26, 0.32], [0, 1.26, 0.88, 0.12, 0.17, 0.22], [0, 1.38, 1.06, 0.10, 0.12, 0.15]], { sides: 9, rig: neck(1.18, 0.66), keep: true });
  S.loft([[0, 1.45, 1.04, 0.08, 0.07, 0.08], [0, 1.45, 1.14, 0.125, 0.10, 0.13], [0, 1.37, 1.29, 0.115, 0.085, 0.12], [0, 1.27, 1.43, 0.080, 0.065, 0.085]], { sides: 9, rig: H, keep: true });
  S.loft([[0, 1.27, 1.42, 0.082, 0.067, 0.086], [0, 1.19, 1.54, 0.092, 0.066, 0.070], [0, 1.15, 1.60, 0.060, 0.040, 0.045]], { sides: 9, rig: H, col: PINK, keep: true });
  S.pair([[0.10, 1.45, 1.10, 0.02, 0.02], [0.20, 1.45, 1.10, 0.055, 0.018], [0.31, 1.40, 1.09, 0.015, 0.010]], { sides: 5, ax: [0, 0.3, 1], rig: H, coat: 0.5, keep: true });
  S.pair([[0.07, 1.52, 1.10, 0.025, 0.025], [0.17, 1.58, 1.12, 0.020, 0.020], [0.20, 1.69, 1.17, 0.005, 0.005]], { sides: 5, rig: H, col: HORN, ax: [0, 0, 1], keep: true });
  if (fine) S.pair([[0.10, 1.41, 1.24, 0.020, 0.020], [0.125, 1.41, 1.245, 0.012, 0.012]], { sides: 5, rig: H, col: DARK, ax: [0, 0, 1] });
  legs(S, 0.98, [[0.17, 1.28, 0.46, 0.08, 0.11], [0.22, 1.02, 0.52, 0.11, 0.17], [0.20, 0.70, 0.50, 0.080, 0.098], [0.20, 0.45, 0.51, 0.062, 0.066], [0.20, 0.36, 0.50, 0.046, 0.050], [0.20, 0.09, 0.50, 0.050, 0.054]],
    [[0.20, 1.31, -0.62, 0.08, 0.11], [0.215, 1.06, -0.70, 0.13, 0.24], [0.215, 0.76, -0.70, 0.095, 0.16], [0.21, 0.54, -0.82, 0.056, 0.080], [0.21, 0.36, -0.82, 0.044, 0.055], [0.21, 0.09, -0.77, 0.050, 0.054]], { k: 1 });
  S.loft([[0, 0.74, -0.62, 0.10, 0.05, 0.05], [0, 0.66, -0.52, 0.17, 0.10, 0.12], [0, 0.68, -0.32, 0.13, 0.08, 0.08], [0, 0.74, -0.18, 0.05, 0.03, 0.03]], { sides: 7, col: PINK });
  S.loft([[0, 1.30, -1.00, 0.035, 0.035], [0, 1.18, -1.09, 0.026, 0.026], [0, 0.80, -1.09, 0.018, 0.018], [0, 0.66, -1.08, 0.045, 0.045], [0, 0.46, -1.07, 0.012, 0.012]], { sides: 5, rig: [3, 1.3, -1, 0], coat: 0.5, keep: true });
  return S.geometry();
}

function horse(fine) {
  const S = new Shape(fine), H = [1, 1.32, 0.55, 1], M = DARK;
  S.loft([[0, 1.28, -0.98, 0.10, 0.10, 0.16], [0, 1.27, -0.84, 0.23, 0.20, 0.30], [0, 1.24, -0.58, 0.27, 0.24, 0.32], [0, 1.17, -0.18, 0.25, 0.23, 0.31], [0, 1.16, 0.18, 0.26, 0.25, 0.34], [0, 1.20, 0.48, 0.24, 0.29, 0.34], [0, 1.21, 0.70, 0.17, 0.21, 0.28], [0, 1.20, 0.78, 0.08, 0.10, 0.14]], { sides: 12 });
  S.loft([[0, 1.24, 0.50, 0.16, 0.24, 0.16], [0, 1.45, 0.76, 0.105, 0.19, 0.18], [0, 1.68, 0.93, 0.080, 0.14, 0.14], [0, 1.84, 1.04, 0.070, 0.10, 0.11]], { sides: 9, rig: neck(1.32, 0.55), keep: true });
  S.loft([[0, 1.92, 1.02, 0.06, 0.05, 0.08], [0, 1.88, 1.12, 0.092, 0.075, 0.13], [0, 1.77, 1.26, 0.075, 0.065, 0.105], [0, 1.62, 1.40, 0.055, 0.052, 0.065], [0, 1.52, 1.49, 0.058, 0.050, 0.055], [0, 1.49, 1.52, 0.03, 0.03, 0.03]], { sides: 8, rig: H, keep: true });
  S.pair([[0.05, 1.94, 1.05, 0.028, 0.018], [0.06, 2.01, 1.06, 0.024, 0.014], [0.055, 2.08, 1.08, 0.005, 0.005]], { sides: 5, rig: H, coat: 0.5, keep: true });
  // crinière et queue
  S.loft([[0, 1.50, 0.48, 0.02, 0.03, 0.03], [0.02, 1.66, 0.62, 0.035, 0.05, 0.12], [0.02, 1.86, 0.82, 0.032, 0.05, 0.13], [0, 1.99, 1.00, 0.025, 0.04, 0.06], [0, 1.92, 1.16, 0.015, 0.015, 0.02]], { sides: 5, rig: neck(1.32, 0.55, 0.3), col: M, keep: true });
  S.loft([[0, 1.38, -0.96, 0.04, 0.04], [0, 1.28, -1.09, 0.055, 0.055], [0, 0.95, -1.14, 0.075, 0.085], [0, 0.62, -1.12, 0.06, 0.065], [0, 0.45, -1.10, 0.012, 0.012]], { sides: 6, rig: [3, 1.38, -0.96, 0], col: M, keep: true });
  legs(S, 1.08, [[0.15, 1.30, 0.42, 0.06, 0.12], [0.18, 1.08, 0.50, 0.10, 0.17], [0.175, 0.80, 0.47, 0.070, 0.095], [0.17, 0.52, 0.48, 0.052, 0.058], [0.17, 0.42, 0.47, 0.036, 0.042], [0.17, 0.16, 0.47, 0.040, 0.046], [0.17, 0.09, 0.49, 0.042, 0.046]],
    [[0.14, 1.38, -0.66, 0.07, 0.16], [0.185, 1.12, -0.70, 0.12, 0.23], [0.185, 0.84, -0.67, 0.085, 0.14], [0.18, 0.60, -0.82, 0.050, 0.072], [0.18, 0.44, -0.81, 0.038, 0.048], [0.18, 0.16, -0.77, 0.040, 0.046], [0.18, 0.09, -0.75, 0.042, 0.046]], { k: 1 });
  return S.geometry();
}

function sheep(fine) {
  const S = new Shape(fine), H = [1, 0.70, 0.34, 1], F = { coat: 0.5 };
  S.loft([[0, 0.66, -0.58, 0.10, 0.09, 0.10], [0, 0.66, -0.50, 0.21, 0.18, 0.19], [0, 0.65, -0.32, 0.27, 0.23, 0.25], [0, 0.64, -0.06, 0.29, 0.24, 0.27], [0, 0.65, 0.20, 0.27, 0.24, 0.26], [0, 0.68, 0.38, 0.21, 0.20, 0.21], [0, 0.72, 0.48, 0.12, 0.13, 0.13]], { sides: 13, coat: 1, bump: 0.085 });
  S.loft([[0, 0.70, 0.36, 0.14, 0.15, 0.16], [0, 0.81, 0.50, 0.105, 0.11, 0.12], [0, 0.88, 0.57, 0.085, 0.085, 0.09]], { sides: 8, rig: neck(0.70, 0.34), coat: 1, bump: 0.05, keep: true });
  S.loft([[0, 0.94, 0.55, 0.05, 0.05, 0.06], [0, 0.93, 0.61, 0.075, 0.060, 0.085], [0, 0.86, 0.71, 0.060, 0.050, 0.065], [0, 0.79, 0.79, 0.042, 0.035, 0.040], [0, 0.77, 0.81, 0.02, 0.02, 0.02]], { sides: 7, rig: H, coat: 0.25, keep: true });
  S.pair([[0.06, 0.93, 0.59, 0.012, 0.012], [0.12, 0.92, 0.58, 0.032, 0.012], [0.18, 0.88, 0.57, 0.008, 0.006]], { sides: 4, ax: [0, 0.3, 1], rig: H, coat: 0.25, keep: true });
  legs(S, 0.52, [[0.13, 0.52, 0.27, 0.055, 0.07], [0.13, 0.30, 0.27, 0.036, 0.040], [0.13, 0.06, 0.27, 0.028, 0.032]], [[0.13, 0.54, -0.37, 0.06, 0.10], [0.13, 0.32, -0.42, 0.036, 0.046], [0.13, 0.06, -0.39, 0.028, 0.032]], { k: 0.6, coat: 0.25, sides: 5 });
  S.loft([[0, 0.72, -0.56, 0.035, 0.035], [0, 0.60, -0.63, 0.040, 0.040], [0, 0.46, -0.62, 0.012, 0.012]], Object.assign({ sides: 5, rig: [3, 0.72, -0.56, 0], keep: true }, F));
  return S.geometry();
}

function goat(fine) {
  const S = new Shape(fine), H = [1, 0.74, 0.34, 1];
  S.loft([[0, 0.74, -0.56, 0.07, 0.07, 0.09], [0, 0.73, -0.46, 0.14, 0.12, 0.16], [0, 0.70, -0.24, 0.18, 0.15, 0.21], [0, 0.68, 0.04, 0.19, 0.16, 0.23], [0, 0.70, 0.28, 0.15, 0.17, 0.20], [0, 0.74, 0.44, 0.09, 0.12, 0.14]], { sides: 10 });
  S.loft([[0, 0.74, 0.34, 0.09, 0.13, 0.15], [0, 0.90, 0.50, 0.062, 0.080, 0.095], [0, 1.02, 0.58, 0.055, 0.060, 0.065]], { sides: 8, rig: neck(0.74, 0.34), keep: true });
  S.loft([[0, 1.07, 0.56, 0.04, 0.035, 0.04], [0, 1.06, 0.62, 0.062, 0.050, 0.065], [0, 0.99, 0.72, 0.046, 0.040, 0.052], [0, 0.92, 0.80, 0.032, 0.028, 0.034], [0, 0.90, 0.82, 0.015, 0.015, 0.015]], { sides: 7, rig: H, coat: 0.5, keep: true });
  S.pair([[0.05, 1.05, 0.59, 0.012, 0.012], [0.11, 1.03, 0.59, 0.030, 0.010], [0.18, 0.99, 0.59, 0.006, 0.005]], { sides: 4, ax: [0, 0.4, 1], rig: H, coat: 0.5, keep: true });
  // cornes en sabre, barbiche
  S.pair([[0.028, 1.09, 0.60, 0.018, 0.022], [0.045, 1.21, 0.57, 0.015, 0.019], [0.065, 1.30, 0.49, 0.011, 0.014], [0.085, 1.32, 0.39, 0.004, 0.004]], { sides: 5, rig: H, col: lin('#6d6152'), keep: true });
  S.loft([[0, 0.92, 0.76, 0.018, 0.018], [0, 0.85, 0.755, 0.014, 0.014], [0, 0.77, 0.745, 0.003, 0.003]], { sides: 4, rig: H, coat: 0.5, keep: true });
  legs(S, 0.62, [[0.10, 0.62, 0.30, 0.045, 0.07], [0.105, 0.38, 0.30, 0.034, 0.038], [0.105, 0.06, 0.30, 0.025, 0.029]], [[0.10, 0.64, -0.38, 0.055, 0.10], [0.11, 0.38, -0.46, 0.034, 0.046], [0.11, 0.06, -0.42, 0.025, 0.029]], { k: 0.6, coat: 0.5, sides: 5 });
  S.loft([[0, 0.80, -0.54, 0.028, 0.028], [0, 0.89, -0.60, 0.034, 0.034], [0, 0.93, -0.66, 0.008, 0.008]], { sides: 5, rig: [3, 0.8, -0.54, 0], coat: 0.5, keep: true });
  return S.geometry();
}

// un peu plus grand que nature : il se voit depuis un vélo
function squirrel(fine) {
  const S = new Shape(fine), H = [1, 0.10, 0.08, 1];
  S.loft([[0, 0.075, -0.15, 0.03, 0.03], [0, 0.09, -0.11, 0.060, 0.060], [0, 0.10, -0.03, 0.062, 0.060], [0, 0.095, 0.05, 0.048, 0.046], [0, 0.11, 0.11, 0.034, 0.034]], { sides: 8, coat: 0.5, keep: true });
  S.loft([[0, 0.12, 0.09, 0.030, 0.030], [0, 0.135, 0.14, 0.042, 0.040], [0, 0.125, 0.18, 0.028, 0.026], [0, 0.118, 0.205, 0.008, 0.008]], { sides: 7, rig: H, coat: 0.5, keep: true });
  S.pair([[0.022, 0.165, 0.125, 0.012, 0.008], [0.030, 0.205, 0.12, 0.004, 0.004]], { sides: 4, rig: H, coat: 0.5 });
  S.loft([[0, 0.075, 0.06, 0.025, 0.015], [0, 0.062, 0.0, 0.036, 0.018], [0, 0.066, -0.06, 0.03, 0.015]], { sides: 5, col: WHITE });
  S.loft([[0, 0.09, -0.14, 0.020, 0.020], [0, 0.13, -0.22, 0.045, 0.040], [0, 0.23, -0.25, 0.060, 0.055], [0, 0.33, -0.21, 0.058, 0.052], [0, 0.38, -0.14, 0.035, 0.032], [0, 0.375, -0.09, 0.008, 0.008]], { sides: 7, rig: [3, 0.09, -0.14, 0], coat: 0.5, keep: true });
  S.pair([[0.035, 0.09, 0.06, 0.016, 0.018], [0.042, 0.045, 0.08, 0.011, 0.012], [0.042, 0, 0.095, 0.012, 0.018]], { sides: 4, coat: 0.5 }, () => [2, 0.1, 0.06, 0]);
  S.pair([[0.045, 0.09, -0.09, 0.026, 0.036], [0.056, 0.04, -0.09, 0.016, 0.022], [0.056, 0, -0.06, 0.013, 0.030]], { sides: 4, coat: 0.5 }, () => [2, 0.1, -0.09, 0.45]);
  return S.geometry();
}

// envergure 1 ; l'aile se plie au coude (js/fauna.js)
function bird(fine) {
  const S = new Shape(fine);
  S.loft([[0, 0, -0.20, 0.012, 0.010], [0, 0, -0.12, 0.034, 0.030], [0, 0, 0.0, 0.046, 0.042], [0, 0.005, 0.10, 0.034, 0.032], [0, 0.012, 0.16, 0.028, 0.027], [0, 0.008, 0.20, 0.012, 0.011], [0, 0.002, 0.225, 0.003, 0.003]], { sides: 7, coat: 1, keep: true });
  S.loft([[0, 0, -0.17, 0.022, 0.006], [0, 0, -0.26, 0.055, 0.005], [0, 0, -0.31, 0.066, 0.002]], { sides: 4, coat: 0.5, keep: true });
  S.pair([[0.03, 0.012, 0.03, 0.085, 0.010], [0.14, 0.014, 0.045, 0.080, 0.008], [0.26, 0.014, 0.05, 0.068, 0.006], [0.38, 0.012, 0.025, 0.048, 0.004], [0.50, 0.010, -0.03, 0.012, 0.002]], { sides: 4, ax: [0, 0, 1], coat: 0.5, keep: true }, () => [4, 0.012, 0, 0]);
  return S.geometry();
}

const MAKE = { cow, horse, sheep, goat, squirrel, bird };
/** Maillage de l'espèce : fine (de près) ou allégé. */
export const faunaGeometry = (kind, fine = true) => MAKE[kind](fine);
