/* Virtual Ride 3D Réaliste — bras des coureurs : où le coude se place, et la forme du bras de l'épaule au poignet.
   Repères d'un cycliste affûté (rayons de côté, m) : biceps 0,047, coude 0,037, avant-bras 0,039 au plus gros (un quart de sa longueur),
   poignet 0,026. Le long supinateur part du bras, au-dessus du coude, et finit au milieu de l'avant-bras : il relie les deux d'une seule ligne. */
import { V, ell, cone, elp } from './rider-sdf.js';

/** Côté où le coude fléchit, bras posé sur le guidon : vers le bas et l'arrière, dans le plan de l'épaule et de la main */
export const elbowPole = () => V(0, -0.54, -0.84);

const X = V(1, 0, 0);
/** Formes du bras, de l'épaule sh au poignet wr ; bend : côté du biceps (perpendiculaire au bras, vers où l'avant-bras fléchit). */
export function armForms(sh, el, wr, sx, bend, M) {
  const dU = el.clone().sub(sh).normalize(), LU = el.distanceTo(sh), dF = wr.clone().sub(el).normalize(), LF = wr.distanceTo(el), out = V(sx, 0, 0);
  const r = M.armR, L = [];
  const on = (t, b = 0, o = 0) => sh.clone().lerp(el, t).addScaledVector(bend, b).addScaledVector(out, o);
  const up = bend.clone().addScaledVector(dF, -bend.dot(dF)).normalize(), low = (t, b = 0, o = 0) => el.clone().lerp(wr, t).addScaledVector(up, b).addScaledVector(out, o);
  L.push(cone(sh, el, r * 0.95, r * 0.72, 0));
  L.push(elp(ell(sh.clone().addScaledVector(dU, 0.045).addScaledVector(out, 0.012), dU, X, r * 1.2, 0.085, r * 1.26), 0.045));      // deltoïde
  L.push(elp(ell(on(0.5, 0.01), dU, X, r * 0.86, LU * 0.33, r * 0.92), 0.03));                                                       // biceps
  L.push(elp(ell(on(0.45, -0.012), dU, X, r * 0.86, LU * 0.35, r * 0.88), 0.03));                                                    // triceps
  // coude : l'olécrane en pointe douce au bout du triceps
  L.push(cone(on(0.7, -0.014), el.clone().addScaledVector(bend, -0.0155).addScaledVector(dU, 0.002), 0.018, 0.0145, 0.024));
  L.push(cone(el, wr, r * 0.72, 0.0245, 0.012));
  L.push(cone(el.clone().addScaledVector(X, -0.008), el.clone().addScaledVector(X, 0.008), r * 0.62, r * 0.62, 0.02));      // plus large que profond : les deux épicondyles
  // avant-bras : deux fuseaux, qui commencent au coude (plus longs, ils ressortent derrière le bras dès que le coude plie) : le gros des muscles
  // au premier quart, puis un plus mince presque jusqu'au poignet (plus court, il y laisse un creux) ; le long supinateur les relie au bras
  L.push(elp(ell(low(0.24, 0.001), dF, X, r * 0.75, LF * 0.3, r * 0.72), 0.024));
  L.push(elp(ell(low(0.5, 0.001), dF, X, r * 0.69, LF * 0.55, r * 0.67), 0.024));
  L.push(cone(on(0.84, 0.006, 0.01), low(0.3, 0.006, 0.009), 0.0165, 0.017, 0.03));
  return L;
}
