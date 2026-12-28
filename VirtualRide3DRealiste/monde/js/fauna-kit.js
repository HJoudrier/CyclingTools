/* Virtual Ride 3D Réaliste — atelier des corps d'animaux (js/fauna-shapes.js, js/fauna-wild.js) : des anneaux enfilés sur une ligne, reliés en
   un maillage fermé ; couleurs communes ; pattes et cou articulés. Attributs des sommets : voir js/fauna-shapes.js. */
import * as THREE from 'three';

export const lin = (hex) => new THREE.Color(hex).toArray();
export const PINK = lin('#d99a90'), HOOF = lin('#2a2422'), DARK = lin('#1c1a1d'), HORN = lin('#cdbd96'), WHITE = lin('#e9e4da');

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

  /** Tout le corps à l'échelle k, articulations comprises. */
  scale(k) { for (let i = 0; i < this.P.length; i++) this.P[i] *= k; for (let i = 0; i < this.R.length; i += 4) { this.R[i + 1] *= k; this.R[i + 2] *= k; if (this.R[i] === 1 && this.R[i + 3] > 2) this.R[i + 3] = 2 + (this.R[i + 3] - 2) * k; } return this; }

  geometry() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('aRig', F(this.R, 4)); g.setAttribute('aCol', F(this.C, 4)); g.setIndex(this.I);
    g.computeVertexNormals();
    return g;
  }
}

// pattes : l'épaule et la hanche en haut, le pas croisé (avant gauche avec arrière droite)
export const legs = (S, h, front, hind, o = {}) => {
  o = Object.assign({ keep: true }, o);
  S.pair(front, Object.assign({ sides: 6 }, o), (s) => [2, h, front[0][2], s < 0 ? 0 : 0.5]);
  S.pair(hind, Object.assign({ sides: 6 }, o), (s) => [2, h, hind[0][2], s < 0 ? 0.5 : 0]);
  const hoof = (r, k) => { const q = r[r.length - 1]; S.pair([[q[0], 0.09 * o.k, q[2], q[3] * 1.05, q[4] * 1.05], [q[0], 0, q[2] + 0.02 * o.k, q[3] * 1.35, q[4] * 1.4]], { sides: 6, col: HOOF }, (s) => [2, h, r[0][2], (s < 0) === (k > 0) ? 0 : 0.5]); };
  hoof(front, 1); hoof(hind, -1);
};
/** Mâchoire du bas : elle suit la tête et s'ouvre ; len : sa longueur depuis la charnière (m). */
export const jawOf = (y, z, len) => [1, y, z, (k) => 2 + len * k];
export const neck = (y, z, a = 0.25) => [1, y, z, (k) => Math.min(1, a + (1 - a) * k * 1.7)];
