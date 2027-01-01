/* Virtual Ride 3D Réaliste — mains du cycliste : la paume et les cinq doigts, selon la prise (rider-sdf.js) ; au loin, une main en bloc.
   La place de la main sur le guidon vient de gripFrames (bike.js). */
import { V, cone, elp, ball, ell } from './rider-sdf.js';

/** Repère de la main : poignet wr, f vers les doigts, u vers le dos de la main, o vers l'auriculaire ; hx : son axe latéral (x), sx : le côté. */
export function handFrame(wr, hd, hx, sx) {
  const f = hd.clone().sub(wr).normalize(), o = (hx || V(1, 0, 0)).clone().multiplyScalar(sx);
  o.addScaledVector(f, -o.dot(f)).normalize();
  const u = f.clone().cross(o).multiplyScalar(sx);
  return { f, o, u, at: (a, b, c) => wr.clone().addScaledVector(o, a).addScaledVector(f, b).addScaledVector(u, c) };
}

/* Articulations [vers l'auriculaire, vers l'avant, vers le dos de la main] (m, depuis le poignet), de l'index à l'auriculaire puis le pouce ;
   far : la main en bloc [de, à, rayons]. */
const GRIPS = {
  // haut du cintre : la main à plat dessus, les doigts retombent devant, le pouce reste posé le long du tube
  tops: {
    fingers: [[[-0.0256, 0.097, 0.002], [-0.0284, 0.126, -0.006], [-0.0274, 0.138, -0.026], [-0.0256, 0.134, -0.045]], [[-0.0085, 0.101, 0.004], [-0.0096, 0.133, -0.005], [-0.0096, 0.146, -0.027], [-0.0092, 0.141, -0.048]],
      [[0.009, 0.099, 0.003], [0.009, 0.129, -0.006], [0.0087, 0.141, -0.027], [0.0082, 0.136, -0.047]], [[0.0252, 0.092, 0], [0.027, 0.116, -0.007], [0.0261, 0.126, -0.024], [0.0247, 0.123, -0.04]]],
    thumb: [[-0.028, 0.042, -0.005], [-0.046, 0.07, -0.006], [-0.043, 0.1, -0.011]],
    far: [[[0, 0.1, 0], [0, 0.131, -0.028], 0.022, 0.018], [[-0.032, 0.045, -0.005], [-0.042, 0.092, -0.01], 0.0165, 0.013]],
  },
  // cocotte : l'index et le majeur le long du levier, l'annulaire et l'auriculaire refermés dessous, le pouce du côté intérieur
  hoods: {
    fingers: [[[-0.02, 0.097, 0.001], [0.007, 0.1155, -0.0225], [0.032, 0.125, -0.035], [0.053, 0.127, -0.0445]], [[-0.003, 0.099, 0.004], [0.023, 0.1145, -0.012], [0.049, 0.115, -0.027], [0.072, 0.1225, -0.0465]],
      [[0.0135, 0.096, 0.003], [0.042, 0.1034, -0.0139], [0.052, 0.098, -0.036], [0.045, 0.094, -0.056]], [[0.0275, 0.086, -0.001], [0.049, 0.088, -0.0155], [0.052, 0.083, -0.036], [0.043, 0.08, -0.052]]],
    thumb: [[-0.026, 0.034, -0.01], [-0.04, 0.056, -0.036], [-0.026, 0.082, -0.06]],
    far: [[[-0.006, 0.1, 0], [0.048, 0.121, -0.032], 0.019, 0.013], [[0.02, 0.088, -0.004], [0.036, 0.086, -0.044], 0.019, 0.015], [[-0.028, 0.045, -0.02], [-0.03, 0.075, -0.054], 0.0165, 0.0135]],
  },
  // creux du cintre, ou main libre : le poing fermé autour du tube, le pouce refermé sur l'index
  drops: {
    fingers: [[[-0.0256, 0.1, -0.001], [-0.027, 0.11, -0.027], [-0.0261, 0.093, -0.052], [-0.0247, 0.07, -0.056]], [[-0.0085, 0.104, 0.001], [-0.009, 0.113, -0.028], [-0.0087, 0.095, -0.054], [-0.0082, 0.069, -0.057]],
      [[0.009, 0.101, 0], [0.009, 0.111, -0.028], [0.0087, 0.093, -0.053], [0.0082, 0.069, -0.056]], [[0.0252, 0.094, -0.003], [0.0261, 0.105, -0.028], [0.0256, 0.09, -0.05], [0.0247, 0.07, -0.054]]],
    thumb: [[-0.027, 0.04, -0.012], [-0.036, 0.052, -0.04], [-0.025, 0.077, -0.069]],
    far: [[[0, 0.1, -0.008], [0, 0.088, -0.047], 0.022, 0.018], [[-0.03, 0.045, -0.018], [-0.028, 0.066, -0.056], 0.0165, 0.014]],
  },
};
const WIDE = [1, 1.04, 1, 0.92];

/** Formes de la main ; H : handFrame ; grip : la prise ; detail : doigts séparés. Rend {list, fingers : [[a, b, c, d]] (articulations), pour savoir où
 *  s'arrête le gant}. */
export function handForms(H, grip, detail) {
  const { f, o, at } = H, G = GRIPS[grip] || GRIPS.drops, L = [], pt = (p) => at(p[0], p[1], p[2]), fingers = G.fingers.map((q) => q.map(pt)), [t0, t1, t2] = G.thumb.map(pt);
  fingers.push([t0, t1, t2, t2]);
  L.push(cone(at(0, -0.012, 0), at(0, 0.03, 0), 0.0245, 0.022, 0.006));                             // poignet : peu fondu, sinon il gonfle à la jonction
  if (!detail) {
    L.push(elp(ell(at(0, 0.063, 0), f, o, 0.042, 0.049, 0.022), 0.022));
    for (const [a, b, ra, rb] of G.far) L.push(cone(pt(a), pt(b), ra, rb, 0.012));
    return { list: L, fingers };
  }
  L.push(elp(ell(at(0.001, 0.06, 0.001), f, o, 0.04, 0.05, 0.0195), 0.022));                       // paume
  L.push(elp(ell(at(-0.023, 0.05, -0.009), f, o, 0.016, 0.032, 0.0145), 0.014));                   // base du pouce
  fingers.slice(0, 4).forEach(([k0, k1, k2, k3], i) => {
    const r = WIDE[i];
    L.push(ball(k0, 0.0116 * r, 0.012));                                                           // articulation (poing)
    L.push(cone(k0, k1, 0.0106 * r, 0.0098 * r, 0.007));
    L.push(cone(k1, k2, 0.0098 * r, 0.0092 * r, 0.004));
    L.push(cone(k2, k3, 0.0092 * r, 0.0082 * r, 0.004));
  });
  L.push(cone(t0, t1, 0.0145, 0.0112, 0.012));
  L.push(cone(t1, t2, 0.0112, 0.009, 0.004));
  return { list: L, fingers };
}

/** Distance (m) d'un point à la limite du gant : positive sur les doigts nus (au-delà du milieu de la première phalange) ; near : épaisseur
 *  des doigts. Entre deux doigts, la moyenne des deux : le bord du gant passe de l'un à l'autre sans marche. */
export function gloveEdge(fingers, x, y, z, near = 0.02) {
  let sum = 0, all = 0, best = 1e9;
  for (const f of fingers) {
    let d = 1e9, s = 0;
    for (let q = 0; q < 3; q++) {
      const p = f[q], n = f[q + 1], ux = n.x - p.x, uy = n.y - p.y, uz = n.z - p.z, uu = ux * ux + uy * uy + uz * uz;
      if (uu < 1e-9) continue;
      const t = ((x - p.x) * ux + (y - p.y) * uy + (z - p.z) * uz) / uu, w = Math.max(0, Math.min(1, t));
      const dd = Math.hypot(x - p.x - ux * w, y - p.y - uy * w, z - p.z - uz * w);
      if (dd < d) { d = dd; s = q ? 0.02 : (Math.max(-0.6, Math.min(1.2, t)) - 0.62) * Math.sqrt(uu); }
    }
    const k = Math.exp(-d / 0.0035); sum += k * s; all += k; best = Math.min(best, d);
  }
  return best < near ? sum / all : -0.02;
}
