/* Virtual Ride 3D Réaliste — tête du cycliste : visage (arcades, orbites, nez et ailes du nez, lèvres, pommettes, mâchoire, oreilles,
   muscles du cou), yeux (un globe par œil : les paupières, l'iris et la cornée sont dessinés par le shader, rider-shading.js),
   casques (route à aérations profondes, aéro, ville, chrono) avec leurs sangles et leur molette, lunettes (écran, monture, branches).
   Repère de la tête : x de côté, u vers le haut, f vers l'avant (m, tête à l'échelle 1), voir headFrame. */
import * as THREE from '../vendor/three/three.module.min.js';
import { FACETS } from './rider-facets.js';
import { V, ss, sdRoundCone, sdEllipsoidF, smin, carve, ell, cone, elp, ball, cut } from './rider-sdf.js';

const X = V(1, 0, 0);

/** Repère de la tête : centre, haut (U), devant (F), échelle ; at(x, u, f) : point à x de côté, u vers le haut, f vers l'avant. */
export function headFrame(J, M) {
  const p = J.headPitch || 0, hs = M.headS, H = J.head;
  const U = V(0, Math.cos(p), Math.sin(p)), F = V(0, -Math.sin(p), Math.cos(p));
  const at = (x, u, f) => V(H.x + x * hs, H.y + (U.y * u + F.y * f) * hs, H.z + (U.z * u + F.z * f) * hs);
  // coordonnées (m, tête à l'échelle 1) d'un point : u (haut), f (devant)
  const uf = (y, z) => [((y - H.y) * U.y + (z - H.z) * U.z) / hs, ((y - H.y) * F.y + (z - H.z) * F.z) / hs];
  return { H, U, F, hs, at, uf };
}

/* Proportions d'un visage moyen (m) : 64 mm entre les pupilles, le bas du nez 48 mm sous les yeux, la bouche à 71, le menton à 116 ;
   les sourcils, les lèvres et la barbe, dessinés par le shader (rider-shading.js), suivent les mêmes cotes. */
export const EYE = { x: 0.032, u: 0.001, f: 0.0634, r: 0.0152 };

/** Formes du cou et de la tête ; detail : visage modelé (le modèle vu de près ; 'solid', paliers légers : narines dessinées, pas creusées), sinon les volumes seuls. */
export function headForms(HF, M, J, detail) {
  const { at, U, hs } = HF, L = [];
  L.push(cone(J.neck.clone(), at(0, -0.058, -0.03), M.neckR + 0.002, M.neckR, 0.05));
  L.push(elp(ell(at(0, 0.016, -0.008), U, X, 0.077 * hs, 0.098 * hs, 0.098 * hs), 0.03));          // crâne
  L.push(elp(ell(at(0, -0.042, 0.03), U, X, 0.059 * hs, 0.076 * hs, 0.061 * hs), 0.035));           // visage, mâchoire
  if (!detail) {
    L.push(ball(at(0, -0.098, 0.066), 0.023 * hs, 0.03));                                            // menton
    L.push(cone(at(0, 0.0, 0.086), at(0, -0.037, 0.107), 0.0065, 0.011, 0.012));                  // nez
    L.push(elp(ell(at(0, 0.02, 0.084), U, X, 0.05 * hs, 0.012, 0.014), 0.02));                       // arcades
    for (const sx of [-1, 1]) L.push(elp(ell(at(sx * 0.077, -0.012, -0.012), U, X, 0.01, 0.03 * hs, 0.018 * hs), 0.012));   // oreilles
    return L;
  }
  const f = M.f, q = hs, jw = f ? 0.94 : 1, nw = f ? 0.88 : 1, lp = 1.06 * (f ? 1.08 : 1);
  for (const sx of [-1, 1]) {
    // branche et angle de la mâchoire, pommette douce, joue pleine
    L.push(cone(at(sx * 0.0465 * jw, -0.057, 0.006), at(sx * 0.0165 * jw, -0.0985, 0.063), 0.0135 * q, 0.0145 * q, 0.028));
    L.push(elp(ell(at(sx * 0.04, -0.022, 0.053), U, X, 0.0225 * q, 0.019 * q, 0.0195 * q), 0.034));
    L.push(elp(ell(at(sx * 0.036, -0.0515, 0.049), U, X, 0.0225 * q, 0.031 * q, 0.0265 * q), 0.03));
    // cou : du derrière de l'oreille à la clavicule
    L.push(cone(at(sx * (f ? 0.047 : 0.0485), -0.056, -0.034), J.neck.clone().addScaledVector(X, sx * 0.024).add(V(0, -0.012, 0.036)), 0.0125, 0.0115, 0.024));
  }
  L.push(elp(ell(at(0, -0.066, 0.066), U, X, 0.031 * q, 0.027 * q, 0.0245 * q), 0.026));             // autour de la bouche : un seul arrondi, du nez au menton
  L.push(ball(at(0, -0.1, 0.071), (f ? 0.0165 : 0.0185) * q, 0.026));                       // menton
  L.push(elp(ell(at(0, 0.0215, 0.0795), U, X, 0.046 * q, (f ? 0.0095 : 0.011) * q, (f ? 0.0118 : 0.0128) * q), 0.022));   // arcades
  for (const sx of [-1, 1]) L.push(cut(elp(ell(at(sx * 0.033, 0.0005, 0.0985), U, X, 0.0245 * q, 0.0195 * q, 0.0235 * q), 0.016)));       // orbites
  const tip = 0.1075;
  L.push(cone(at(0, 0.003, 0.0845), at(0, -0.0365, tip - 0.0025), 0.0048 * nw * q, 0.0068 * nw * q, 0.014));                       // arête du nez
  L.push(ball(at(0, -0.0402, tip - 0.001), 0.0088 * nw * q, 0.009));                                                                       // pointe
  for (const sx of [-1, 1]) {
    L.push(ball(at(sx * 0.0112 * nw, -0.043, 0.0965), 0.0068 * nw * q, 0.009));                                                   // aile du nez
    if (detail !== 'solid') L.push(cut(ball(at(sx * 0.0055 * nw, -0.0515, 0.1005), 0.0032 * nw * q, 0.004)));                      // narine
  }
  L.push(cut(elp(ell(at(0, -0.0565, 0.0985), U, X, 0.0045 * q, 0.0055 * q, 0.004 * q), 0.007)));        // sillon entre le nez et la lèvre
  L.push(elp(ell(at(0, -0.0662, 0.0872), U, X, 0.0205 * q, 0.0068 * lp * q, 0.0102 * q), 0.007));      // lèvres
  L.push(elp(ell(at(0, -0.0768, 0.0862), U, X, 0.0178 * q, 0.0078 * lp * q, 0.0112 * q), 0.007));
  L.push(cut(elp(ell(at(0, -0.0885, 0.0985), U, X, 0.016 * q, 0.0045 * q, 0.007 * q), 0.01)));         // pli sous la lèvre
  for (const sx of [-1, 1]) {
    // oreille : le pavillon, un peu décollé, creusé de sa conque
    const n = V(sx, 0, 0).addScaledVector(HF.F, -0.32).normalize();
    L.push(elp(ell(at(sx * 0.0795, -0.006, -0.018), U, n, 0.0068, 0.031 * q, 0.0185 * q), 0.007));
    L.push(cut(ball(at(sx * 0.0885, -0.006, -0.0125), 0.0112 * q, 0.005)));
    L.push(ball(at(sx * 0.0765, -0.0335, -0.0065), 0.0065 * q, 0.007));                              // lobe
  }
  return L;
}

/** Un œil : calotte de sphère tournée vers l'avant (indices, positions, normales, coordonnées angulaires de l'œil). */
export function eyeMesh(HF, sx, n = 16, big = 1) {
  const { at, U, F, hs } = HF, c = at(sx * EYE.x, EYE.u, EYE.f), r = EYE.r * hs * big;
  const dir = F.clone().addScaledVector(X, sx * 0.14).normalize();
  const right = new THREE.Vector3().crossVectors(U, dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const pos = [], nor = [], loc = [], index = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n * 2 - 1) * 1.2, b = (j / n * 2 - 1) * 0.9;
    const nn = dir.clone().multiplyScalar(Math.cos(a) * Math.cos(b)).addScaledVector(right, Math.sin(a) * Math.cos(b)).addScaledVector(up, Math.sin(b));
    const p = c.clone().addScaledVector(nn, r);
    pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); loc.push(a, b, sx, 20);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), loc: new Float32Array(loc), index };
}

/* ---- tête des paliers légers : la grille du corps (1 à 4 cm) efface le nez, la bouche et les lunettes ; ici, chaque maille est à sa place */

const FACE_C = [-0.03, 0];             // centre (u, f) d'où le visage est vu : chaque point de la peau a sa direction (côté, hauteur)
// colonnes (rad, d'un côté) serrées au nez, aux yeux et à l'oreille ; rangées (u, f) : sous le casque, sourcils, paupières, nez, narines, lèvres, menton
const FACE_COLS = [[0.063, 0.13, 0.22, 0.32, 0.44, 0.58, 0.75, 0.95, 1.2, 1.42, 1.58, 1.7, 1.84, 1.98, 2.2, 2.6], [0.1, 0.22, 0.38, 0.6, 0.88, 1.2, 1.5, 1.7, 1.9, 2.3]];
const FACE_ROWS = [
  [[0.07, 0.066], [0.04, 0.086], [0.0225, 0.0915], [0.011, 0.084], [0.001, 0.08], [-0.012, 0.085], [-0.026, 0.09], [-0.0365, 0.0915], [-0.0455, 0.0925], [-0.0525, 0.0915], [-0.062, 0.093], [-0.0712, 0.0935], [-0.0785, 0.0945], [-0.0885, 0.089], [-0.099, 0.0885], [-0.11, 0.081], [-0.117, 0.066]],
  [[0.07, 0.066], [0.0225, 0.0915], [0.005, 0.082], [-0.014, 0.086], [-0.032, 0.0905], [-0.0455, 0.0925], [-0.0555, 0.0915], [-0.0712, 0.0945], [-0.0885, 0.089], [-0.102, 0.0875], [-0.117, 0.066]],
];
const faceDir = (x, u, f) => [Math.atan2(x, f - FACE_C[1]), Math.atan2(u - FACE_C[0], Math.hypot(x, f - FACE_C[1]))];
const FACE_TOP = faceDir(0, ...FACE_ROWS[0][0])[1], FACE_LOW = faceDir(0, ...FACE_ROWS[0][16])[1];

/** Bas de la maille fine selon le côté (rad) : sous le menton devant, à la naissance des cheveux derrière. */
const faceLow = (a) => { const k = Math.max(0, Math.min(1, (Math.abs(a) - 1.2) / 1.2)); return FACE_LOW + (-0.42 - FACE_LOW) * k * k * (3 - 2 * k); };

/** Le point (coordonnées de tête) est-il là où faceMesh remplace la maille du corps ? Elles se recouvrent le long du cou. */
export function inFace(x, u, f, bare) {
  const [a, b] = faceDir(x, u, f);
  if (Math.hypot(x, u - FACE_C[0], f - FACE_C[1]) > (b < -0.4 ? 0.118 : 0.17)) return false;       // ni l'épaule, ni le haut du torse
  return b > faceLow(a) - 0.1 && !(bare && b > FACE_TOP - 0.1);
}

/** Tête et cou, du bord du casque au col : la surface de sdf lue dans les directions utiles. neck : bas du cou, r : son rayon ; lod 0 (1 292 triangles), 1 (572). */
export function faceMesh(HF, sdf, lod, neck, r) {
  const { U, F, hs, at } = HF, C = at(0, ...FACE_C), half = FACETS ? FACETS.face.cols : FACE_COLS[lod], cols = [-Math.PI, ...half.map((a) => -a).reverse(), 0, ...half, Math.PI], rows = (FACETS ? FACETS.face.rows : FACE_ROWS[lod]).map((r) => faceDir(0, r[0], r[1])[1]);
  const pos = [], index = [], nc = cols.length, nr = rows.length + 3;
  for (const b0 of rows) for (const a of cols) {
    let b = b0 < 0 ? b0 * faceLow(a) / FACE_LOW : b0;
    // à facettes : sur la joue, les rangées serrées du nez et de la bouche s'écartent régulièrement
    if (FACETS) { const e = rows.findIndex((x) => x < 0.45), r = rows.indexOf(b0), n = rows.length - 1; if (r > e) { const k = Math.max(0, Math.min(1, (Math.abs(a) - 0.18) / 0.4)), even = rows[e] + (faceLow(a) - rows[e]) * (r - e) / (n - e); b += (even - b) * k * k * (3 - 2 * k); } }
    const d = U.clone().multiplyScalar(Math.sin(b)).addScaledVector(F, Math.cos(b) * Math.cos(a)).addScaledVector(X, Math.cos(b) * Math.sin(a));
    const at1 = (t) => sdf(C.x + d.x * t, C.y + d.y * t, C.z + d.z * t);
    let t = 0.04 * hs; while (t < 0.14 && at1(t) < 0) t += 0.002;
    let lo = t - 0.002, hi = t; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (at1(m) < 0) lo = m; else hi = m; }
    const p = C.clone().addScaledVector(d, lo + 0.0006); pos.push(p.x, p.y, p.z);
  }
  // le cou : trois anneaux autour de son axe, un peu au-dessus des grandes facettes du corps ; le dernier rentre dans le col
  const top = at(0, -0.058, -0.03), ax = neck.clone().sub(top), e = V(0, -ax.z, ax.y).normalize(); if (e.dot(F) < 0) e.negate();
  for (const k of [0.3, 0.68, 1]) for (const a of cols) {
    const o = top.clone().addScaledVector(ax, k), d = e.clone().multiplyScalar(Math.cos(a)).addScaledVector(X, Math.sin(a));
    let lo = 0, hi = r * 1.3; for (let q = 0; q < 14; q++) { const m = (lo + hi) / 2; if (sdf(o.x + d.x * m, o.y + d.y * m, o.z + d.z * m) < 0) lo = m; else hi = m; }
    o.addScaledVector(d, k > 0.9 ? lo - 0.006 : lo + 0.0035); pos.push(o.x, o.y, o.z);
  }
  for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nc - 1; i++) { const a = j * nc + i, b = a + nc; if (FACETS && i < (nc - 1) / 2) index.push(a, b, b + 1, a, b + 1, a + 1); else index.push(a, b, a + 1, a + 1, b, b + 1); }
  return { pos: new Float32Array(pos), index };
}

/** Assemble une maille à partir de bandes de points [p, normale, matière] de même longueur. */
const strips = (list, w, HF) => {
  const pos = [], nor = [], loc = [], index = [];
  for (const rows of list) {
    const o = pos.length / 3, n = rows[0].length;
    for (const row of rows) for (const [p, q] of row) { const [u, f] = HF.uf(p.y, p.z); pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); loc.push((p.x - HF.H.x) / HF.hs, u, f, w); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = o + j * n + i, b = a + n; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), loc: new Float32Array(loc), index };
};

/** Lunettes de sport : écran courbe échancré au nez, barre du haut, branches. big : grand écran ; w : matière (14 : portées par une partie du peloton). */
export function glassesMesh(HF, big, w) {
  const { at, U, F } = HF, top = big ? 0.026 : 0.019, bot = big ? 0.038 : 0.027, n = 14, S = (k) => k * k * (3 - 2 * k);
  const low = (ax) => (ax < 0.018 ? -0.005 - (bot - 0.005) * S(ax / 0.018) : -bot + 0.35 * Math.max(0, ax - 0.045));
  const pt = (a, u, out) => { const k = Math.sqrt(1 - (u / 0.08) ** 2), x = 0.085 * k * Math.sin(a), f = 0.012 + 0.1 * k * Math.cos(a); const N = V(0, 0, 0).addScaledVector(X, x / 0.085 ** 2).addScaledVector(U, u / 0.08 ** 2).addScaledVector(F, (f - 0.012) / 0.1 ** 2).normalize(); return [at(x, u, f).addScaledVector(N, out), N]; };
  const A = Array.from({ length: n + 1 }, (_, i) => { const s = i / n * 2 - 1; return 1.3 * (0.6 * s + 0.4 * s ** 3); }), xOf = (a) => Math.abs(0.085 * Math.sin(a)), dn = U.clone().negate();
  const lens = strips([[0, 0.5, 1].map((t) => A.map((a) => { const l = low(xOf(a)); return pt(a, top + (l - top) * t, 0); }))], w, HF);
  const back = (p, q) => [p[0].clone().addScaledVector(p[1], -0.011), q];
  const bar = [A.map((a) => back(pt(a, top + 0.004, 0.0015), U)), A.map((a) => [pt(a, top + 0.004, 0.0015)[0], U]), A.map((a) => pt(a, top + 0.0035, 0.0017)), A.map((a) => pt(a, top - 0.0025, 0.0017))];
  const edge = [A.map((a) => [pt(a, low(xOf(a)), 0)[0], dn]), A.map((a) => back(pt(a, low(xOf(a)), 0), dn))];
  // branche : de la charnière à l'oreille, une face vers l'extérieur et une vers le haut
  const arms = [-1, 1].map((sx) => { const p = (u, f, x) => at(sx * x, u, f), o = V(sx, 0, 0), row = (u, q) => { const r = [[p(u, 0.04, 0.0832), q], [p(u - 0.007, -0.014, 0.0862), q]]; return sx > 0 ? r : r.reverse(); }; return [row(0.0045, o), row(-0.003, o)]; });
  return { lens, frame: strips([bar, edge, ...arms], w, HF) };
}

/** Cheveux qui dépassent du casque : devant l'oreille et sur la nuque. head : champ de la tête. */
export function hairMesh(HF, head) {
  const { at, F, hs } = HF, n = 32, rows = [[], [], []], S = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  for (let i = 0; i <= n; i++) {
    const ph = 0.95 + (Math.PI * 2 - 1.9) * i / n, d = V(0, 0, 0).addScaledVector(X, Math.sin(ph)).addScaledVector(F, Math.cos(ph));      // d'une tempe à l'autre, par la nuque
    const cast = (u, out) => { const o = at(0, u, -0.01); let a = 0.02, b = 0.11; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (head(o.x + d.x * m, o.y + d.y * m, o.z + d.z * m) < 0) a = m; else b = m; } return o.addScaledVector(d, a + out * hs); };
    const f0 = -0.01 + 0.088 * Math.cos(ph), rim = helmetRim(f0), front = S((f0 - 0.006) / 0.014), nape = S((-0.046 - f0) / 0.02), len = 0.002 + 0.03 * front + 0.034 * nape;
    const thick = 0.0065 * Math.max(front * 0.8, nape);
    rows[0].push([cast(rim + 0.014, 0.004), d.clone()]); rows[1].push([cast(rim - len * 0.55, thick), d.clone()]); rows[2].push([cast(rim - len, -0.001), d.clone().addScaledVector(HF.U, -0.5).normalize()]);
  }
  return strips([rows], 10, HF);
}

/** Bord du casque (u) au point f : bas sur la nuque, deux doigts au-dessus des sourcils, un peu creusé au-dessus de l'oreille. */
export const helmetRim = (f) => -0.002 + 0.24 * f + 0.42 * Math.max(0, f - 0.045) - 0.006 * Math.exp(-(((f + 0.035) / 0.04) ** 2));

/**
 * Casque plein, sans aération : la coque (shell, champ de distance) lue le long de rayons partis de son centre, du sommet au bord. Peu de
 * triangles, une silhouette et un bord lisses ; puis l'épaisseur du bord et un retour sombre vers l'intérieur. segs : facettes du tour,
 * rings : du sommet au bord. Rend {pos, nor, loc, index}, comme eyeMesh.
 */
export function helmetMesh(HF, shell, segs, rings) {
  const { at, U, F, H, hs, uf } = HF, C = at(0, 0.026, -0.016), pos = [], nor = [], loc = [], index = [], d = V(0, 0, 0), p = V(0, 0, 0);
  const cast = (th, ph) => {                                       // point de la coque dans la direction (angle au sommet, tour)
    d.copy(U).multiplyScalar(Math.cos(th)).addScaledVector(X, Math.sin(th) * Math.cos(ph)).addScaledVector(F, Math.sin(th) * Math.sin(ph));
    let a = 0, b = 0.3; for (let k = 0; k < 26; k++) { const m = (a + b) / 2; p.copy(C).addScaledVector(d, m); if (shell(p.x, p.y, p.z) < 0) a = m; else b = m; }
    return p;
  };
  const above = (q) => { const [u, f] = uf(q.y, q.z); return u - helmetRim(f); };
  const put = (q, n, inner) => { const [u, f] = uf(q.y, q.z); pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); loc.push((q.x - H.x) / hs, u, f, 10 + inner); };
  const grad = (q) => { const e = 1e-3; return V(shell(q.x + e, q.y, q.z) - shell(q.x - e, q.y, q.z), shell(q.x, q.y + e, q.z) - shell(q.x, q.y - e, q.z), shell(q.x, q.y, q.z + e) - shell(q.x, q.y, q.z - e)).normalize(); };
  const rows = rings + 4, down = U.clone().negate();
  for (let s = 0; s <= segs; s++) {
    const ph = s / segs * Math.PI * 2;
    let a = 0.5, b = 2.6; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (above(cast(m, ph)) > 0) a = m; else b = m; }
    for (let k = 0; k <= rings; k++) { const q = cast(a * k / rings, ph).clone(); put(q, grad(q), 0); }
    const e = cast(a, ph).clone(), n = grad(e), out = n.clone().addScaledVector(U, -n.dot(U)).normalize();   // vers l'extérieur, dans le plan du bord
    const lip = e.clone().addScaledVector(out, -0.004).addScaledVector(U, -0.004), inn = e.clone().addScaledVector(out, -0.018).addScaledVector(U, -0.001), up = inn.clone().addScaledVector(U, 0.028).addScaledVector(out, -0.006);
    put(lip, out.clone().addScaledVector(U, -0.8).normalize(), 0); put(inn, down, 1); put(up, out.clone().negate(), 1);
  }
  for (let s = 0; s < segs; s++) for (let k = 0; k < rows - 1; k++) { const i = s * rows + k, j = i + rows; if (k) index.push(i, j, i + 1); index.push(i + 1, j, j + 1); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), loc: new Float32Array(loc), index };
}

/**
 * Accessoires de la tête : [{ d, part, h (pas de grille relatif), inner(x, y, z) → part intérieure sombre (0 à 1), cull }].
 * part : 'helmet', 'lens', 'strap', 'hair'. detail : aérations, molette, branches (le modèle vu de près).
 */
export function headgear(HF, M, gear, detail) {
  const P = [], { at, U, H, hs, uf } = HF;
  const helmet = gear.helmet || 'road';
  if (helmet === 'none') {
    // tête nue (le public) : cheveux courts, ou longs jusqu'à la nuque
    const E = ell(at(0, 0.02, -0.012), U, X, 0.081 * hs, 0.1 * hs, 0.101 * hs), long = gear.hair === 'long';
    const a = at(0, -0.03, -0.055), b = at(0, -0.135, -0.075);
    P.push({ part: 'hair', d: (x, y, z) => {
      // calotte pleine (elle se voit à tous les niveaux de détail) : au-dessus du front, plus bas sur la nuque
      const [u, f] = uf(y, z);
      const cap = Math.max(sdEllipsoidF(x, y, z, E), 0.04 - Math.max(0, -f) * (long ? 1.6 : 0.8) - u);
      return long ? smin(cap, sdRoundCone(H.x + (x - H.x) * 0.72, y, z, a, b, 0.052 * hs, 0.034 * hs), 0.03) : cap;
    } });
    return P;
  }
  if (helmet === 'tt') {
    // casque chrono : coque qui s'étire en pointe vers l'arrière, le long du dos ; visière
    const a = at(0, 0.03, 0.01), b = at(0, -0.03, -0.25);
    P.push({ part: 'helmet', d: (x, y, z) => {
      const [u, f] = uf(y, z);
      return Math.max(sdRoundCone(x, y, z, a, b, 0.113 * hs, 0.018), -0.03 - u + Math.max(0, f) * 0.55 - Math.max(0, -f) * 0.3);
    } });
    const E = ell(at(0, 0.004, 0.03), U, X, 0.106 * hs, 0.078 * hs, 0.1 * hs);
    P.push({ part: 'lens', thin: true, d: (x, y, z) => {
      let d = sdEllipsoidF(x, y, z, E); d = Math.max(d, -(d + 0.008));
      const [u, f] = uf(y, z);
      return Math.max(d, 0.055 - f, u - 0.04, -0.055 - u);
    } });
  } else {
    // coque allongée, bord plus bas sur la nuque que sur le front ; aérations en long, arrondies, qui laissent voir l'intérieur sombre
    const E = ell(at(0, 0.026, -0.016), U, X, 0.099 * hs, 0.108 * hs, 0.142 * hs);
    const aero = helmet === 'aero', city = helmet === 'city';
    const tail = aero ? [at(0, 0.05, -0.06), at(0, 0.03, -0.175)] : null;
    const onShell = (x, f, k) => at(x, 0.026 + 0.108 * Math.sqrt(Math.max(0, 1 - (x / 0.099) ** 2 - ((f + 0.016) / 0.142) ** 2)) - (k || 0), f);
    const vents = [];
    const vent = (x0, f0, x1, f1, r0, r1) => { const p = onShell(x0, f0), q = onShell(x1, f1); vents.push(cone(p, q, r0 * hs, (r1 || r0) * hs, 0.004)); };
    if (city) {
      for (const sx of [-1, 1]) { vent(sx * 0.024, 0.075, sx * 0.024, 0.035, 0.0095); vent(sx * 0.024, -0.03, sx * 0.024, -0.075, 0.0095); vent(sx * 0.06, 0.03, sx * 0.06, -0.02, 0.009); }
    } else if (aero) {
      vent(0, 0.1, 0, 0.066, 0.009, 0.007);
      for (const sx of [-1, 1]) { vent(sx * 0.036, 0.088, sx * 0.033, 0.055, 0.0085, 0.0065); vent(sx * 0.03, -0.118, sx * 0.028, -0.138, 0.008, 0.009); }
    } else {
      vent(0, 0.112, 0, 0.052, 0.0105, 0.0085); vent(0, 0.018, 0, -0.058, 0.0085, 0.0095); vent(0, -0.1, 0, -0.142, 0.0085, 0.0105);
      for (const sx of [-1, 1]) {
        vent(sx * 0.0315, 0.1, sx * 0.029, 0.036, 0.0108, 0.0085); vent(sx * 0.031, 0.002, sx * 0.033, -0.078, 0.0088, 0.0098);
        vent(sx * 0.061, 0.066, sx * 0.057, 0.008, 0.01, 0.008); vent(sx * 0.06, -0.026, sx * 0.055, -0.084, 0.008, 0.0092);
        vent(sx * 0.03, -0.112, sx * 0.027, -0.142, 0.0085, 0.01);
      }
    }
    if (gear.solid) vents.length = 0;                    // casque plein
    const peak = city ? [at(0, 0.052, 0.1), at(0, 0.043, 0.142)] : null;
    const shell = (x, y, z) => {
      let d = sdEllipsoidF(x, y, z, E);
      if (tail) d = smin(d, sdRoundCone(x, y, z, tail[0], tail[1], 0.07 * hs, 0.032), 0.03);
      return d;
    };
    P.push({
      part: 'helmet', shell: gear.solid && !city ? shell : null,
      d: (x, y, z) => {
        const s = shell(x, y, z), [u, f] = uf(y, z);
        let d = Math.max(s, -(s + 0.021));                             // coque de 21 mm
        d = carve(d, u - helmetRim(f), 0.005);
        if (detail) {
          // une nervure fine le long du bord, puis les aérations
          for (let i = 0; i < vents.length; i++) {
            const p = vents[i], dx = x - p.cx, dy = y - p.cy, dz = z - p.cz, m = p.R + 0.02;
            if (dx * dx + dy * dy + dz * dz < m * m) d = carve(d, p.d(x, y, z), 0.006);
          }
        } else if (!aero && !gear.solid) {
          const lx = (x - H.x) / hs;
          for (const c of [-0.05, -0.025, 0, 0.025, 0.05]) {
            const len = Math.abs(c) > 0.04 ? 0.045 : Math.abs(c) > 0.01 ? 0.065 : 0.078;
            d = Math.max(d, -Math.max(Math.abs(lx - c) - 0.0068, Math.abs(f - 0.008) - len, 0.058 - u));
          }
        }
        if (peak) d = smin(d, sdRoundCone(H.x + (x - H.x) * 0.2, y, z, peak[0], peak[1], 0.0085, 0.006), 0.008);
        return d;
      },
      inner: (x, y, z) => Math.max(0, Math.min(1, -shell(x, y, z) / 0.02)),       // profondeur sous la coque (20 mm : 1)
      cull: (x, y, z) => { const [u, f] = uf(y, z); return u > helmetRim(f) + 0.02 && shell(x, y, z) < -0.017; },
    });
    if (detail && !gear.solid) {
      // calotte sombre sous la coque : par les aérations, on voit la chevelure dans l'ombre, pas le jour de l'autre côté
      const C = ell(at(0, 0.017, -0.01), U, X, 0.0775 * hs, 0.092 * hs, 0.1 * hs);
      P.push({ part: 'helmet', grid: 0.016, d: (x, y, z) => { const [u, f] = uf(y, z); return Math.max(sdEllipsoidF(x, y, z, C), helmetRim(f) + 0.012 - u); }, inner: () => 1 });
    }
    // jugulaire : de la tempe et de l'arrière de l'oreille jusque sous le menton
    for (const sx of [-1, 1]) {
      const j = at(sx * 0.0735, -0.054, 0.012), c = at(sx * 0.03, -0.114, 0.04);
      const a1 = at(sx * 0.082, 0.012, 0.034), a2 = at(sx * 0.085, 0.004, -0.044);
      const w = 0.0034;
      P.push({ part: 'strap', thin: true, d: (x, y, z) => Math.min(sdRoundCone(x, y, z, a1, j, w, w), sdRoundCone(x, y, z, a2, j, w, w), sdRoundCone(x, y, z, j, c, w, w), detail ? sdRoundCone(x, y, z, j, j.clone().add(V(0, -0.008, 0)), 0.0062, 0.0055) : 1) });
    }
    if (detail) {
      // serrage de la nuque : berceau et molette
      const kn = at(0, -0.044, -0.0925), kE = ell(kn, U, X, 0.0135, 0.011, 0.007);
      const arms = [-1, 1].map((sx) => [at(sx * 0.071, -0.01, -0.048), at(sx * 0.03, -0.038, -0.083)]);
      P.push({ part: 'strap', thin: true, d: (x, y, z) => {
        let d = sdEllipsoidF(x, y, z, kE);
        for (const [a, b] of arms) d = smin(d, Math.min(sdRoundCone(x, y, z, a, b, 0.0036, 0.0036), sdRoundCone(x, y, z, b, kn, 0.0036, 0.0036)), 0.004);
        return d;
      } });
    }
  }
  if (gear.face) {                                        // visage en maille dessinée (faceMesh) : lunettes en mailles dessinées, visibles à toutes les distances
    if ((gear.glasses || 'sport') !== 'none' && helmet !== 'tt') { const g = glassesMesh(HF, gear.glasses === 'shield', gear.mixed ? 14 : 10); P.push({ part: 'lens', mesh: g.lens }, { part: 'frame', mesh: g.frame }); }
    return P;
  }
  // lunettes : écran courbe devant les yeux, creusé pour le nez ; monture et branches
  if ((gear.glasses || 'sport') !== 'none' && helmet !== 'tt') {
    const big = gear.glasses === 'shield', top = big ? 0.026 : 0.019, bot = big ? 0.038 : 0.027;
    const E = ell(at(0, 0.0, 0.012), U, X, 0.085 * hs, 0.08 * hs, 0.1 * hs);
    const n0 = at(0, 0.004, 0.092), n1 = at(0, -0.045, 0.116);
    P.push({ part: 'lens', thin: true, d: (x, y, z) => {
      let d = sdEllipsoidF(x, y, z, E); d = Math.max(d, -(d + (0.008)));
      const [u, f] = uf(y, z), ax = Math.abs(x - H.x) / hs;
      // le bas de l'écran remonte vers les tempes
      d = Math.max(d, u - top, -(bot - 0.35 * Math.max(0, ax - 0.045)) - u, 0.036 - f);
      return detail ? Math.max(d, -sdRoundCone(x, y, z, n0, n1, 0.0085, 0.0145)) : d;
    } });
    if (detail) P.push({ part: 'frame', thin: true, d: (x, y, z) => {
      const [u, f] = uf(y, z);
      const s = sdEllipsoidF(x, y, z, E);
      let d = Math.max(Math.hypot(s + 0.002, u - top) - 0.0032, 0.03 - f);                           // barre du haut
      const sx = x < H.x ? -1 : 1;
      d = Math.min(d, sdRoundCone(x, y, z, at(sx * 0.0815, top - 0.006, 0.04), at(sx * 0.0855, 0.01, -0.03), 0.0036, 0.0028));
      return d;
    } });
  }
  return P;
}
