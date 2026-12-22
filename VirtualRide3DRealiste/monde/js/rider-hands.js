/* Virtual Ride 3D Réaliste — mains du cycliste : la paume et les cinq doigts refermés sur le cintre ou la cocotte (rider-sdf.js), pour
   le modèle vu de près ; au loin, une main en bloc. L'index est plus tendu, vers le levier de frein. */
import { V, cone, elp, ball, ell } from './rider-sdf.js';

const X = V(1, 0, 0);

/** Repère de la main : paume (centre), avant (dF, la direction de l'avant-bras), dessus (hup), extérieur (out). */
export function handFrame(wr, dF, sx) {
  const hup = V(0, 1, 0).addScaledVector(dF, -dF.y).normalize();
  return { palm: wr.clone().addScaledVector(dF, 0.065), dF, hup, out: V(sx, 0, 0) };
}

/** Formes de la main ; detail : doigts séparés. Rend {list, fingers : [[a, b, c, d]] (articulations), pour savoir où s'arrête le gant}. */
export function handForms(H, detail) {
  const { palm, dF, hup, out } = H, L = [], fingers = [];
  const at = (o, f, u) => palm.clone().addScaledVector(out, o).addScaledVector(dF, f).addScaledVector(hup, u);
  if (!detail) {
    L.push(elp(ell(palm, dF, X, 0.043, 0.05, 0.026), 0.025));
    L.push(cone(at(0, 0.04, -0.004), at(0, 0.028, -0.042), 0.021, 0.017, 0.02));
    L.push(cone(at(-0.036, -0.01, 0), at(-0.03, 0.04, -0.02), 0.014, 0.011, 0.015));
    return { list: L, fingers };
  }
  L.push(elp(ell(at(0, -0.006, 0.001), dF, X, 0.04, 0.05, 0.0215), 0.022));                       // paume
  L.push(elp(ell(at(-0.022, -0.012, -0.012), dF, X, 0.017, 0.034, 0.016), 0.016));                 // base du pouce
  // du côté du pouce à l'auriculaire : décalage latéral, longueur, flexion
  for (const [o, len, bend, r] of [[-0.0295, 0.96, 0.42, 1], [-0.0095, 1.06, 0.86, 1.04], [0.0105, 1, 1, 1], [0.0295, 0.82, 1.05, 0.86]]) {
    const k0 = at(o * 0.94, 0.032 - Math.abs(o) * 0.12, 0.006);
    const seg = (p, l, a) => p.clone().addScaledVector(dF, Math.cos(a) * l * len).addScaledVector(hup, -Math.sin(a) * l * len);
    const k1 = seg(k0, 0.036, 0.2 + 0.32 * bend), k2 = seg(k1, 0.025, 0.55 + 0.95 * bend), k3 = seg(k2, 0.02, 0.8 + 1.65 * bend);
    L.push(ball(k0, 0.0118 * r, 0.012));                                                            // articulation (poing)
    L.push(cone(k0, k1, 0.0108 * r, 0.0098 * r, 0.008));
    L.push(cone(k1, k2, 0.0099 * r, 0.0086 * r, 0.004));
    L.push(cone(k2, k3, 0.0086 * r, 0.0075 * r, 0.004));
    fingers.push([k0, k1, k2, k3]);
  }
  const t0 = at(-0.03, -0.02, -0.006), t1 = at(-0.042, 0.012, -0.012), t2 = at(-0.034, 0.042, -0.022);   // pouce
  L.push(cone(t0, t1, 0.0145, 0.0112, 0.014));
  L.push(cone(t1, t2, 0.0112, 0.0092, 0.005));
  fingers.push([t0, t1, t2, t2]);
  return { list: L, fingers };
}

/** Distance (m) d'un point à la limite du gant : positive sur les doigts nus (au-delà du milieu de la première phalange). */
export function gloveEdge(fingers, x, y, z) {
  let best = 1e9, s = -0.02;
  for (let i = 0; i < fingers.length; i++) {
    const f = fingers[i], a = f[0], b = f[1], bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l = Math.sqrt(bx * bx + by * by + bz * bz);
    const t = ((x - a.x) * bx + (y - a.y) * by + (z - a.z) * bz) / l;
    // distance au doigt : sa première phalange, puis la suite
    let d = 1e9;
    for (let q = 0; q < 3; q++) {
      const p = f[q], n = f[q + 1], ux = n.x - p.x, uy = n.y - p.y, uz = n.z - p.z, uu = ux * ux + uy * uy + uz * uz;
      if (uu < 1e-9) continue;
      const w = Math.max(0, Math.min(1, ((x - p.x) * ux + (y - p.y) * uy + (z - p.z) * uz) / uu));
      const dd = Math.hypot(x - p.x - ux * w, y - p.y - uy * w, z - p.z - uz * w);
      if (dd < d) { d = dd; if (dd < best) { best = dd; s = q === 0 ? t - 0.62 * l : Math.max(0.004, t - 0.62 * l); } }
    }
  }
  return best < 0.02 ? s : -0.02;
}
