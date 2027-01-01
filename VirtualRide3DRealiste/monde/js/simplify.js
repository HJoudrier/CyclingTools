/* Virtual Ride 3D Réaliste — allègement d'un maillage par fusion d'arêtes (erreur quadrique de Garland et Heckbert) : à chaque pas, le
   sommet dont la disparition déforme le moins la surface rejoint un voisin. Les sommets gardés le sont tels quels, avec leurs normales,
   leurs os et leurs zones de matière : le modèle allégé se dessine donc comme l'original. Contrairement à une grille plus grossière, un
   poignet ou une cheville ne disparaît pas. */
import * as THREE from '../vendor/three/three.module.min.js';

/** Rend une copie de geo (indexée) ramenée à `target` triangles au plus, ou au plus près si la surface ne s'y prête pas. keep(geo, i) : le
 *  sommet i reste (formes déjà au juste nombre de facettes : casque plein). zone(geo, i) : matière du sommet i ; un sommet posé sur la limite
 *  entre deux matières ne glisse que le long d'elle, sinon les ourlets se dentellent. */
export function simplify(geo, target, keep, zone) {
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
  // coût de la fusion de u dans v : écart aux plans des deux sommets, et un peu la longueur (triangles réguliers sur les surfaces plates)
  const cost = (u, v) => {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], q = (k) => Q[u * 10 + k] + Q[v * 10 + k];
    const e = q(0) * x * x + q(4) * y * y + q(7) * z * z + 2 * (q(1) * x * y + q(2) * x * z + q(5) * y * z + q(3) * x + q(6) * y + q(8) * z) + q(9);
    const l = (P[u * 3] - x) ** 2 + (P[u * 3 + 1] - y) ** 2 + (P[u * 3 + 2] - z) ** 2;
    return Math.max(0, e) + 1e-3 * l * l;
  };
  const ring = (v) => { const s = new Set(); for (const t of near[v]) if (!dead[t]) for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== v) s.add(T[t * 3 + k]); return s; };
  const seam = new Int32Array(n);      // 0 : loin de toute limite
  if (zone) for (let t = 0; t < nt * 3; t++) { const a = T[t], b = T[t - t % 3 + (t + 1) % 3], za = zone(geo, a), zb = zone(geo, b); if (za !== zb) { seam[a] = 1 + za * 16 + zb; seam[b] = 1 + zb * 16 + za; } }
  const fits = (u, v, Ru) => {
    if (seam[u] && seam[u] !== seam[v]) return false;
    let common = 0; for (const r of ring(v)) if (Ru.has(r)) common++;
    if (common !== 2) return false;                                  // la surface resterait-elle une surface ?
    for (const t of near[u]) {
      if (dead[t]) continue;
      const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; if (a === v || b === v || c === v) continue;
      normal(a, b, c, N); const l = normal(a === u ? v : a, b === u ? v : b, c === u ? v : c, O);
      if (l < 1e-10 || N[0] * O[0] + N[1] * O[1] + N[2] * O[2] < 0.25) return false;   // facette retournée ou écrasée
    }
    return true;
  };
  const held = new Uint8Array(n); if (keep) for (let i = 0; i < n; i++) held[i] = keep(geo, i) ? 1 : 0;
  let left = nt;
  for (let pass = 0; pass < 60 && left > target; pass++) {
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
