/* Virtual Ride 3D Réaliste — briques du modelage par champ de distance (corps, tête, mains, casque : body.js, rider-head.js,
   rider-hands.js) : cônes arrondis, ellipsoïdes orientées, boules, fondus d'union et de creusement, sphères englobantes. */
import * as THREE from '../vendor/three/three.module.min.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function sdRoundCone(px, py, pz, a, b, r1, r2) {
  // iq : cône arrondi entre a (rayon r1) et b (rayon r2)
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a.x, pay = py - a.y, paz = pz - a.z;
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// ellipsoïde dans le repère (u, v, w) centré en c, demi-axes r
export function sdEllipsoidF(px, py, pz, E) {
  const dx = px - E.c.x, dy = py - E.c.y, dz = pz - E.c.z;
  const x = dx * E.u.x + dy * E.u.y + dz * E.u.z, y = dx * E.v.x + dy * E.v.y + dz * E.v.z, z = dx * E.w.x + dy * E.w.y + dz * E.w.z;
  const k0 = Math.sqrt((x / E.r.x) ** 2 + (y / E.r.y) ** 2 + (z / E.r.z) ** 2);
  const k1 = Math.sqrt((x / (E.r.x * E.r.x)) ** 2 + (y / (E.r.y * E.r.y)) ** 2 + (z / (E.r.z * E.r.z)) ** 2);
  return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(E.r.x, E.r.y, E.r.z);
}

export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
/** Creusement adouci : la matière de a sans celle de b (arête arrondie sur k). */
export const carve = (a, b, k) => -smin(-a, b, k);

/** Ellipsoïde orientée : centre, axe principal (direction de v), axe latéral approximatif (u), demi-axes le long de u, v, w = u × v. */
export function ell(c, along, lateral, rx, ry, rz) {
  const v = along.clone().normalize();
  const u = lateral.clone().sub(v.clone().multiplyScalar(lateral.dot(v))).normalize();
  const w = new THREE.Vector3().crossVectors(u, v).normalize();
  return { c, u, v, w, r: V(rx, ry, rz) };
}

// Formes : d(x, y, z), k (rayon de fondu avec les précédentes), et leur sphère englobante (cx, cy, cz, R), pour ne calculer que
// celles qui comptent au point demandé ; cut : la forme creuse les précédentes au lieu de s'y ajouter.
export const cone = (a, b, r1, r2, k) => ({ d: (x, y, z) => sdRoundCone(x, y, z, a, b, r1, r2), k: k || 0.03,
  cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, cz: (a.z + b.z) / 2, R: a.distanceTo(b) / 2 + Math.max(r1, r2) });
export const elp = (E, k) => ({ d: (x, y, z) => sdEllipsoidF(x, y, z, E), k: k || 0.03, cx: E.c.x, cy: E.c.y, cz: E.c.z, R: Math.max(E.r.x, E.r.y, E.r.z) });
export const ball = (c, r, k) => ({ d: (x, y, z) => Math.sqrt((x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) + (z - c.z) * (z - c.z)) - r, k: k || 0.03, cx: c.x, cy: c.y, cz: c.z, R: r });
export const cut = (p) => Object.assign(p, { cut: true });

/** Champ d'un groupe de formes fondues entre elles ; une forme trop loin pour changer le résultat n'est pas calculée. */
export function evalGroup(list, x, y, z) {
  let d = 1e9;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], dx = x - p.cx, dy = y - p.cy, dz = z - p.cz;
    if (p.cut) {
      const m = p.k + p.R - Math.min(d, 0);
      if (dx * dx + dy * dy + dz * dz > m * m) continue;
      d = carve(d, p.d(x, y, z), p.k);
      continue;
    }
    const m = d + p.k + p.R;
    if (m > 0 && dx * dx + dy * dy + dz * dz > m * m) continue;
    const v = p.d(x, y, z);
    d = d > 1e8 ? v : smin(d, v, p.k);
  }
  return d;
}
