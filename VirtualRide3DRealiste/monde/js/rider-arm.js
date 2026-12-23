/* Virtual Ride 3D Réaliste — bras des coureurs : où le coude se place, et la forme du bras de l'épaule au poignet.
   Repères d'un cycliste affûté (rayons de côté, m) : biceps 0,044, coude 0,037, avant-bras 0,04 au plus gros (un quart de sa longueur),
   poignet 0,027. Le long supinateur part du bras, au-dessus du coude, et finit au milieu de l'avant-bras : il relie les deux d'une seule ligne.
   Trois styles, choisis par ?bras= : axe (coude dans l'axe du cintre), aero (coudes rentrés, plus pliés, bras fins), puissant (coude à peine
   ouvert, bras musclés). out : part du pli vers l'extérieur ; e : distance de l'épaule à la main, en part de celle du style axe. */
import { V, ell, cone, elp } from './rider-sdf.js';

export const ARMS = {
  axe: { out: 0, e: 1, upper: 1, elbow: 1, fore: 1 },
  aero: { out: -0.17, e: 0.96, upper: 0.9, elbow: 0.94, fore: 0.9 },
  puissant: { out: 0.14, e: 1, upper: 1.16, elbow: 1.05, fore: 1.15 },
};
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('bras');
export const ARM_STYLE = asked in ARMS ? asked : 'axe';
export const ARM = ARMS[ARM_STYLE];

/** Côté où le coude fléchit, bras posé sur le guidon : vers le bas et l'arrière, dans le plan de l'épaule et de la main (sx : -1 ou 1). */
export const elbowPole = (sx, A = ARM) => V(sx * A.out, -0.54, -0.84);

const X = V(1, 0, 0);
/** Formes du bras, de l'épaule sh au poignet wr ; bend : côté du biceps (perpendiculaire au bras, vers où l'avant-bras fléchit). */
export function armForms(sh, el, wr, sx, bend, M, A = ARM) {
  const dU = el.clone().sub(sh).normalize(), LU = el.distanceTo(sh), dF = wr.clone().sub(el).normalize(), LF = wr.distanceTo(el), out = V(sx, 0, 0);
  const r = M.armR, u = r * A.upper, e = r * A.elbow, f = r * A.fore, L = [];
  const on = (t, b = 0, o = 0) => sh.clone().lerp(el, t).addScaledVector(bend, b).addScaledVector(out, o);
  const up = bend.clone().addScaledVector(dF, -bend.dot(dF)).normalize(), low = (t, b = 0, o = 0) => el.clone().lerp(wr, t).addScaledVector(up, b).addScaledVector(out, o);
  L.push(cone(sh, el, u * 0.95, e * 0.72, 0));
  L.push(elp(ell(sh.clone().addScaledVector(dU, 0.045).addScaledVector(out, 0.012), dU, X, r * 1.2, 0.085, r * 1.26), 0.045));      // deltoïde
  L.push(elp(ell(on(0.5, 0.01), dU, X, u * 0.86, LU * 0.33, u * 0.92), 0.03));                                                       // biceps
  L.push(elp(ell(on(0.45, -0.012), dU, X, u * 0.86, LU * 0.35, u * 0.88), 0.03));                                                    // triceps
  // coude : l'olécrane en pointe douce au bout du triceps
  L.push(cone(on(0.7, -0.014), el.clone().addScaledVector(bend, -0.0155).addScaledVector(dU, 0.002), 0.018, 0.0145, 0.024));
  L.push(cone(el, wr, e * 0.72, 0.0255, 0.012));
  // avant-bras : un fuseau long, le plus gros au quart ; le long supinateur le relie au bras par-dessus le pli du coude
  L.push(elp(ell(low(0.27, 0.001), dF, X, f * 0.82, LF * 0.42, f * 0.78), 0.024));
  L.push(cone(on(0.84, 0.006, 0.01), low(0.3, 0.006, 0.009), 0.0165 * A.fore, 0.017 * A.fore, 0.03));
  return L;
}
