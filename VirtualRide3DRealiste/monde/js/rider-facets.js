/* Virtual Ride 3D Réaliste — coureurs à facettes du style « animé » (js/anime.js) : le même corps, la même pose et les mêmes couleurs, taillés
   en environ trois mille triangles éclairés chacun d'un seul ton (animeObject, option flat). Les triangles sont fusionnés arête par arête, les
   moins coûteux d'abord ; les bords ouverts (manches, col, casque) restent droits et les limites entre peau et tenue restent des arêtes. Le
   devant du visage n'est pas simplifié : il est dessiné sur une grille à lui (FACETS.face, js/rider-head.js). */
import * as THREE from '../vendor/three/three.module.min.js';
import { ANIME } from './style.js';

/** Réglages, ou null dans le style réaliste. body : maille de départ (m) ; tris, mid : triangles gardés de près et à distance moyenne ;
 *  helmet : colonnes et rangées du casque ; side : triangles d'un côté de la tête (mâchoire, oreille, nuque) ;
 *  face : colonnes (rad, d'un côté) et rangées (u, f : js/rider-head.js), posées là où elles dessinent le visage. */
export const FACETS = ANIME ? {
  body: 0.0135, tris: 2400, mid: 1500, helmet: [20, 5], side: 110,
  face: { cols: [0.09, 0.20, 0.34, 0.50, 0.68, 0.95, 1.25, 1.55, 1.8, 2.3], rows: [[0.07, 0.066], [0.0225, 0.0915], [0.011, 0.084], [-0.001, 0.08], [-0.018, 0.0865], [-0.0365, 0.0915], [-0.0465, 0.0925], [-0.056, 0.0915], [-0.067, 0.094], [-0.0785, 0.0945], [-0.0905, 0.089], [-0.103, 0.0875], [-0.117, 0.066]] },
} : null;

/** Simplifie geo jusqu'à target triangles. held : sommets à ne pas toucher ; seam : limite entre deux matières (0 : aucune), qu'un sommet ne quitte pas. */
function collapse(geo, target, held, seam) {
  const P = geo.attributes.position.array, n = P.length / 3, src = geo.index.array, nt = src.length / 3, T = new Uint32Array(src);
  const dead = new Uint8Array(nt), gone = new Uint8Array(n), near = Array.from({ length: n }, () => []), Q = new Float64Array(n * 10);
  const normal = (a, b, c, o) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); o[0] = x / (l || 1); o[1] = y / (l || 1); o[2] = z / (l || 1); return l;
  };
  const N = [0, 0, 0], O = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], w = normal(a, b, c, N), d = -(N[0] * P[a * 3] + N[1] * P[a * 3 + 1] + N[2] * P[a * 3 + 2]), [x, y, z] = N;
    const q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (const v of [a, b, c]) { near[v].push(t); for (let k = 0; k < 10; k++) Q[v * 10 + k] += q[k] * w; }
  }
  // bords ouverts : un plan dressé sur l'arête les garde droits, et ils peuvent s'alléger le long d'eux-mêmes
  const edge = new Map(), open = new Uint8Array(n);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3], e = a < b ? a * n + b : b * n + a; edge.set(e, edge.has(e) ? -1 : t); }
  for (const [e, t] of edge) {
    if (t < 0) continue;
    const a = e % n, b = Math.floor(e / n); open[a] = open[b] = 1;
    normal(T[t * 3], T[t * 3 + 1], T[t * 3 + 2], N);
    const u = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), w = 2 * (u[0] ** 2 + u[1] ** 2 + u[2] ** 2), m = [u[1] * N[2] - u[2] * N[1], u[2] * N[0] - u[0] * N[2], u[0] * N[1] - u[1] * N[0]], l = Math.hypot(...m) || 1;
    const [x, y, z] = m.map((c) => c / l), d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (const v of [a, b]) for (let k = 0; k < 10; k++) Q[v * 10 + k] += q[k] * w;
  }
  // coût de la fusion de u dans v : écart aux plans des deux sommets, et un peu la longueur (triangles réguliers sur les surfaces plates)
  const cost = (u, v) => {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], q = (k) => Q[u * 10 + k] + Q[v * 10 + k];
    const e = q(0) * x * x + q(4) * y * y + q(7) * z * z + 2 * (q(1) * x * y + q(2) * x * z + q(5) * y * z + q(3) * x + q(6) * y + q(8) * z) + q(9);
    const l = (P[u * 3] - x) ** 2 + (P[u * 3 + 1] - y) ** 2 + (P[u * 3 + 2] - z) ** 2;
    return Math.max(0, e) + 2e-3 * l * l;
  };
  const ring = (v) => { const s = new Set(); for (const t of near[v]) if (!dead[t]) for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== v) s.add(T[t * 3 + k]); return s; };
  const fits = (u, v, Ru) => {
    if ((open[u] && !open[v]) || (seam[u] && seam[u] !== seam[v])) return false;
    // la surface resterait-elle une surface ?
    let common = 0; for (const r of ring(v)) if (Ru.has(r)) common++;
    if (common !== (open[u] ? 1 : 2)) return false;
    for (const t of near[u]) {
      if (dead[t]) continue;
      const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; if (a === v || b === v || c === v) continue;
      normal(a, b, c, N); const l = normal(a === u ? v : a, b === u ? v : b, c === u ? v : c, O);
      if (l < 1e-10 || N[0] * O[0] + N[1] * O[1] + N[2] * O[2] < 0.05) return false;   // facette retournée ou écrasée
    }
    return true;
  };
  let left = nt;
  for (let pass = 0; pass < 200 && left > target; pass++) {
    // les fusions les moins coûteuses d'abord, au plus une par voisinage et par passe
    const list = [], lock = new Uint8Array(n), before = left;
    for (let u = 0; u < n; u++) {
      if (gone[u] || held[u]) continue;
      const R = ring(u); let best = -1, bc = Infinity;
      for (const v of R) { const c = cost(u, v); if (c < bc && fits(u, v, R)) { bc = c; best = v; } }
      if (best >= 0) list.push([bc, u, best]);
    }
    list.sort((a, b) => a[0] - b[0]);
    const most = Math.max(8, list.length >> 2);
    for (let i = 0; i < list.length && i < most && left > target; i++) {
      const [, u, v] = list[i]; if (lock[u] || lock[v]) continue;
      const R = ring(u); if (!R.has(v) || !fits(u, v, R)) continue;
      for (const t of near[u]) {
        if (dead[t]) continue;
        const k = t * 3; if (T[k] === v || T[k + 1] === v || T[k + 2] === v) { dead[t] = 1; left--; continue; }
        for (let j = 0; j < 3; j++) if (T[k + j] === u) T[k + j] = v;
        near[v].push(t);
      }
      for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
      gone[u] = 1; lock[u] = lock[v] = 1; for (const r of R) lock[r] = 1;
    }
    if (left === before) break;
  }
  // sommets utiles, dans leur ordre
  const map = new Int32Array(n).fill(-1), index = []; let m = 0;
  for (let t = 0; t < nt; t++) if (!dead[t]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (map[v] < 0) map[v] = m++; index.push(map[v]); }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const s = a.itemSize, arr = new a.array.constructor(m * s);
    for (let v = 0; v < n; v++) if (map[v] >= 0) for (let k = 0; k < s; k++) arr[map[v] * s + k] = a.array[v * s + k];
    out.setAttribute(name, new THREE.BufferAttribute(arr, s, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(m > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  if (geo.boundingSphere) out.boundingSphere = geo.boundingSphere.clone();
  if (geo.boundingBox) out.boundingBox = geo.boundingBox.clone();
  return out;
}

/** Corps à facettes tiré de geo (js/body.js) : target triangles, en plus du visage dessiné, des mains et des accessoires fins. */
export function facets(geo, target) {
  const keep = geo.userData.keep, mark = new Uint8Array(geo.attributes.position.count);
  for (let v = 0; v < mark.length; v++) mark[v] = keep[v] ? 1 : 0;
  geo.setAttribute('keep', new THREE.BufferAttribute(mark, 1));      // suit les sommets d'une étape à l'autre
  const step = (g, want, free) => {
    const n = g.attributes.position.count, I = g.index.array, ref = g.attributes.aRef.array, loc = g.attributes.aLoc.array, K = g.attributes.keep.array;
    const seam = new Int32Array(n), held = new Uint8Array(n), region = (v) => Math.round(ref[v * 4 + 3]);
    for (let v = 0; v < n; v++) held[v] = free(K[v], region(v), loc[v * 4 + 3] === 1 && loc[v * 4 + 2] < 0.078) ? 0 : 1;
    let still = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (held[I[t]] || held[I[t + 1]] || held[I[t + 2]]) still++;
      for (let j = 0; j < 3; j++) { const a = I[t + j], b = I[t + (j + 1) % 3], ra = region(a), rb = region(b); if (ra !== rb) { seam[a] = 1 + ra * 16 + rb; seam[b] = 1 + rb * 16 + ra; } }
    }
    return collapse(g, want + still, held, seam);
  };
  // le côté de la tête (à moins de 78 mm devant son centre) d'abord, puis le corps (5, 6, 11 : pièces fines, js/body.js)
  let g = step(geo, FACETS.side, (k, r, side) => k && r === 0 && side);
  g = step(g, target, (k, r) => !k && r !== 5 && r !== 6 && r !== 11);
  g.deleteAttribute('keep'); geo.deleteAttribute('keep');
  return g;
}
