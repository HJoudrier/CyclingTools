/* Virtual Ride 3D Réaliste — mobilier instancié en un seul appel de dessin : toutes les pièces de js/props-kit.js et leurs deux niveaux de
   détail partagent un BatchedMesh (multi-dessin WebGL). La liste à dessiner est refaite pour chaque vue — la caméra et chaque cascade
   d'ombre — d'après la pyramide de vue, la distance et le niveau de détail, sans allocation. Une grille par distance réduit d'abord le parcours aux
   objets proches. La couleur d'instance teinte carrosseries, toiles, fleurs et cadres de vélo. */
import * as THREE from 'three';
import { Geo } from './build-kit.js';
import { PIECES } from './props-kit.js';
import { tier } from './quality.js';

const K = [0.7, 1.2, 1.6], LIGHT = [0.42, 0.6], PAINTED = [1, 1.4];   // portée selon la qualité (PAINTED : style animé, Haute et Ultra)
const MOVE = 12;                       // m : déplacement de la caméra avant de refaire la liste des objets proches

const PAINT = {
  car: [[0.52, 0.53, 0.54], [0.03, 0.035, 0.04], [0.30, 0.31, 0.32], [0.38, 0.03, 0.03], [0.04, 0.09, 0.22], [0.62, 0.62, 0.60], [0.20, 0.23, 0.20], [0.42, 0.36, 0.26]],
  cloth: [[0.55, 0.05, 0.05], [0.05, 0.14, 0.36], [0.62, 0.40, 0.05], [0.06, 0.26, 0.14], [0.60, 0.58, 0.52], [0.36, 0.08, 0.26], [0.62, 0.20, 0.05]],
  tent: [[0.40, 0.18, 0.03], [0.05, 0.16, 0.20], [0.14, 0.20, 0.08], [0.34, 0.05, 0.04], [0.30, 0.32, 0.33]],
  flower: [[0.60, 0.05, 0.06], [0.62, 0.18, 0.34], [0.62, 0.60, 0.55], [0.40, 0.12, 0.46], [0.65, 0.36, 0.04]],
  tractor: [[0.36, 0.04, 0.03], [0.05, 0.20, 0.06], [0.05, 0.12, 0.30]],
  bin: [[0.45, 0.34, 0.03], [0.05, 0.14, 0.07], [0.12, 0.12, 0.12]],
  awning: [[0.60, 0.58, 0.52], [0.30, 0.05, 0.05], [0.08, 0.14, 0.26], [0.38, 0.36, 0.33]],
};
const PAINT_OF = {
  car: 'car', wagon: 'car', motorbike: 'car', bikeLean: 'cloth', planter: 'flower', pots: 'flower', memorial: 'flower', tractor: 'tractor', binWheel: 'bin', camper: 'awning', campSet: 'cloth', tent: 'tent',
  cafeTable: 'cloth', flagHand: 'cloth', hut: 'cloth', tribune: 'cloth',
};
const WHITE = [1, 1, 1];

export class PropBatch {
  constructor(engine, mat, signs) {
    this.engine = engine; this.mat = mat; this.signs = signs; this.items = []; this.k = tier(engine.Q, K, LIGHT, PAINTED, { batiments: true }); this.mesh = null;
  }

  /** Objet : { t (nom de pièce), x, y, z, yaw, pitch (rad, le nez monte), roll, c (rang de couleur) }. */
  add(o) { if (!PIECES[o.t]) throw new Error('pièce inconnue : ' + o.t); this.items.push(o); return o; }

  /** Construit le lot (une fois, tous les objets connus). */
  build(group) {
    const names = [...new Set(this.items.map((o) => o.t))], n = this.items.length; if (!n) return;
    const geos = [], g = new Geo(8192); let nv = 0, ni = 0;
    for (const t of names) for (const lod of [0, 1]) { g.nv = g.ni = 0; g.lod = lod; PIECES[t].make(g, this.signs); const q = g.build(); geos.push(q); nv += g.nv; ni += g.ni; }
    const m = this.mesh = new THREE.BatchedMesh(n, nv, ni, this.mat);
    const ids = geos.map((q) => m.addGeometry(q)), G = ids.map((id) => m._geometryInfo[id]), W = m.geometry.index.array.BYTES_PER_ELEMENT;
    this.start = new Int32Array(n * 2); this.count = new Int32Array(n * 2);
    this.sph = new Float32Array(n * 4); this.lod2 = new Float32Array(n); this.far2 = new Float32Array(n); this.cast2 = new Float32Array(n);
    const M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), c = new THREE.Vector3();
    this.items.forEach((o, i) => {
      const k = names.indexOf(o.t) * 2, D = PIECES[o.t], id = m.addInstance(ids[k]);
      M.compose(P.set(o.x, o.y, o.z), Q.setFromEuler(E.set(-(o.pitch || 0), o.yaw || 0, o.roll || 0)), S); m.setMatrixAt(id, M);
      const pal = PAINT[PAINT_OF[o.t]], a = pal ? pal[(o.c || 0) % pal.length] : WHITE; m.setColorAt(id, C.setRGB(a[0], a[1], a[2]));
      const s = geos[k].boundingSphere; c.copy(s.center).applyMatrix4(M); this.sph.set([c.x, c.y, c.z, s.radius], i * 4);
      for (const l of [0, 1]) { this.start[i * 2 + l] = G[k + l].start * W; this.count[i * 2 + l] = G[k + l].count; }
      this.lod2[i] = (D.lod * this.k) ** 2; this.far2[i] = (D.far * this.k) ** 2; this.cast2[i] = (D.cast * this.k) ** 2;
    });
    for (const q of geos) q.dispose();
    this.near = new Uint32Array(n); this.nNear = 0; this.at = new THREE.Vector3(1e9, 0, 0); this.cam = new THREE.Vector3(); this.pl = new Float64Array(24); this._pv = new THREE.Matrix4();
    m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    m.onBeforeRender = (r, s, camera) => this._select(camera, false);
    m.onBeforeShadow = (r, o, camera, sc) => this._select(sc, true);
    group.add(m);
  }

  /** Une fois par image : objets proches de la caméra, avec une marge. */
  update(camera) {
    if (!this.mesh) return;
    const p = this.cam.copy(camera.position); if (p.distanceToSquared(this.at) < MOVE * MOVE) return;
    this.at.copy(p); const S = this.sph; let k = 0;
    for (let i = 0; i < this.items.length; i++) { const dx = S[i * 4] - p.x, dz = S[i * 4 + 2] - p.z, r = Math.sqrt(this.far2[i]) + MOVE; if (dx * dx + dz * dz < r * r) this.near[k++] = i; }
    this.nNear = k; this.mesh.visible = k > 0;
  }

  // liste de dessin d'une vue : plans de la pyramide (Gribb-Hartmann), distance à la caméra principale, niveau de détail
  _select(camera, shadow) {
    const e = this._pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, L = this.pl, m = this.mesh;
    for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? -1 : 1; let x = e[3] + s * e[a], y = e[7] + s * e[4 + a], z = e[11] + s * e[8 + a], w = e[15] + s * e[12 + a]; const l = 1 / Math.hypot(x, y, z); L[k * 4] = x * l; L[k * 4 + 1] = y * l; L[k * 4 + 2] = z * l; L[k * 4 + 3] = w * l; }
    const S = this.sph, F = shadow ? this.cast2 : this.far2, starts = m._multiDrawStarts, counts = m._multiDrawCounts, ind = m._indirectTexture.image.data, c = this.cam, fine = !shadow || camera.right < 20, csm = this.engine.csm;
    let n = 0;
    next: for (let q = 0; q < this.nNear; q++) {
      const i = this.near[q], x = S[i * 4], y = S[i * 4 + 1], z = S[i * 4 + 2], r = S[i * 4 + 3], d2 = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2;
      if (d2 > F[i]) continue;
      if (shadow) { if (!(csm.mask(x, y, z, r) >> csm.current & 1)) continue; } else for (let k = 0; k < 24; k += 4) if (L[k] * x + L[k + 1] * y + L[k + 2] * z + L[k + 3] < -r) continue next;
      const l = i * 2 + (fine && d2 < this.lod2[i] ? 0 : 1);
      starts[n] = this.start[l]; counts[n] = this.count[l]; ind[n++] = i;
    }
    m._multiDrawCount = n; m._indirectTexture.needsUpdate = true; m._visibilityChanged = false;
  }

  dispose() { if (this.mesh) this.mesh.dispose(); }
}
