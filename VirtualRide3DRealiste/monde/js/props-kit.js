/* Virtual Ride 3D Réaliste — mobilier et accessoires (géométrie) : lampadaires, bancs, fontaine, voitures, tracteur, camping-car, tentes,
   vélos posés, terrasse, barrières de course… Chaque pièce est une fonction (g, A) qui écrit dans un Geo (js/build-kit.js) au niveau de
   détail g.lod (0 ou 1) ; A donne les cellules de l'atlas. Origine au sol, z vers l'avant. La part « teintable » prend la couleur de
   l'instance : carrosserie, cadre de vélo, toile, fleurs. */
import { TEX } from './build-textures.js';
import { KINDS, M, rng } from './build-kit.js';
import { LEAF, woodPile } from './build-house.js';
import { cloth } from './build-church.js';

const TINT = [1, 1, 1];
const tint = (g, rough = 0.35, metal = 0) => g.color(TINT, 1, 1).mat(rough, metal);

// roue couchée sur l'axe x : pneu, jante
function wheel(g, x, y, z, r, w, hub = [0.45, 0.46, 0.48]) {
  g.push().move(x, y, z).roll(Math.PI / 2);
  M.rubber(g); g.cyl(0, -w / 2, 0, r, r, w, 18, 'tb'); g.color(hub).mat(0.3, 0.8); for (const s of [-1, 1]) g.disc(0, s * (w / 2 + 0.004), 0, r * 0.64, 14, s); g.color([0.03, 0.03, 0.032]).mat(0.6); for (const s of [-1, 1]) g.disc(0, s * (w / 2 + 0.008), 0, r * 0.16, 8, s);
  g.pop();
}
// section de carrosserie : demi-largeur w, bas yb, ceinture ys
const hoop = (w, yb, ys) => { const h = [[0, yb], [w * 0.88, yb], [w, yb + 0.12], [w * 1.0, (yb + ys) / 2], [w * 0.985, ys - 0.09], [w * 0.90, ys], [0, ys + 0.035]]; return [...h, ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y]), h[0]]; };

/** Voiture à hayon ou break (long) ; rack : galerie et vélos de rechange (voiture suiveuse). */
function car(g, { len = 4.05, h = 1.47, long = false, rack = false } = {}) {
  const k = len / 4, S = [[-2, 0.66, 0.40, 0.72], [-1.93, 0.80, 0.27, 0.90], [-1.2, 0.865, 0.22, 0.95], [0, 0.875, 0.20, 0.93], [0.95, 0.865, 0.22, 0.90], [1.55, 0.83, 0.24, 0.84], [1.88, 0.77, 0.27, 0.74], [2, 0.66, 0.34, 0.64]].map(([z, w, a, b]) => [z * k, hoop(w, a, b)]);
  tint(g, 0.28); const n = S[0][1].length - 1; g.surf(n, S.length - 1, (i, j) => [S[j][1][i][0], S[j][1][i][1], S[j][0]]);
  for (const [z, f, s] of [[S[0][0], S[0][1], -1], [S[7][0], S[7][1], 1]]) { const c = g.v(0, 0.55, z, 0, 0, s, 0, 0), i0 = g.nv; for (const [x, y] of f) g.v(x, y, z, 0, 0, s, 0, 0); for (let i = 0; i < n; i++) if (s > 0) g.tri(c, i0 + i, i0 + i + 1); else g.tri(c, i0 + i + 1, i0 + i); }
  // habitacle : vitres sombres, pavillon, montants
  const zr = long ? -1.86 * k : -1.72 * k, zt = long ? -1.62 * k : -1.28 * k, B = [[-0.79, 0.90, zr], [0.79, 0.90, zr], [0.79, 0.88, 1.05 * k], [-0.79, 0.88, 1.05 * k]], T = [[-0.60, h - 0.03, zt], [0.60, h - 0.03, zt], [0.60, h - 0.05, 0.22 * k], [-0.60, h - 0.05, 0.22 * k]];
  g.color([0.014, 0.017, 0.02]).mat(0.06, 0.5); for (const [a, b] of [[3, 2], [2, 1], [1, 0], [0, 3]]) g.quad(B[a], B[b], T[b], T[a]);
  tint(g, 0.28); g.box(0, h - 0.055, (zt + 0.22 * k) / 2, 1.2, 0.055, 0.22 * k - zt + 0.04, 0.02, '');
  for (let i = 0; i < 4; i++) g.bar(B[i], T[i], 0.035, 5); for (const s of [-1, 1]) g.bar([s * 0.80, 0.89, -0.35 * k], [s * 0.61, h - 0.03, -0.42 * k], 0.032, 4);
  for (const s of [-1, 1]) for (const z of [-1.25 * k, 1.27 * k]) { g.color([0.006, 0.006, 0.006]).mat(0.95); g.push().move(s * 0.862, 0.33, z).roll(-s * Math.PI / 2); g.disc(0, 0.012, 0, 0.375, 14, 1); g.pop(); wheel(g, s * 0.80, 0.315, z, 0.315, 0.19); }
  // feux, plaques, pare-chocs, rétroviseurs, poignées
  for (const s of [-1, 1]) {
    g.color([0.70, 0.72, 0.74]).mat(0.08, 0.6); g.box(s * 0.50, 0.505, 1.985 * k, 0.27, 0.11, 0.07, 0.02, ''); g.color([0.30, 0.012, 0.012]).mat(0.15); g.box(s * 0.68, 0.70, -1.93 * k, 0.20, 0.18, 0.10, 0.02, '');
    tint(g, 0.28); g.box(s * 0.94, 0.93, 0.62 * k, 0.17, 0.12, 0.09, 0.02, ''); M.rubber(g); if (g.lod === 0) for (const z of [-0.55, 0.35]) g.box(s * 0.872, 0.78, z * k, 0.02, 0.03, 0.16, 0);
  }
  M.rubber(g); g.box(0, 0.30, 1.955 * k, 1.2, 0.14, 0.08, 0.02, ''); g.box(0, 0.33, -1.955 * k, 1.3, 0.12, 0.08, 0.02, ''); g.box(0, 0.51, 1.99 * k, 0.66, 0.085, 0.05, 0.01, ''); M.white(g); g.box(0, 0.385, 2.0 * k, 0.5, 0.1, 0.02, 0); g.box(0, 0.62, -1.995 * k, 0.5, 0.1, 0.02, 0);
  if (rack) {
    M.rubber(g); for (const z of [-0.9, -0.1]) g.box(0, h + 0.06, z, 1.25, 0.04, 0.05, 0.01, '');
    for (let i = 0; i < 4; i++) { g.push().move(-0.48 + i * 0.32, h + 0.10, -0.5); bicycle(g, [[0.55, 0.05, 0.04], [0.06, 0.10, 0.35], [0.6, 0.6, 0.58], [0.03, 0.03, 0.03]][i]); g.pop(); }
  }
}

/** Vélo debout, roues dans le plan (y, z), empattement 1 m ; color null : teinte de l'instance. */
function bicycle(g, color) {
  const r = 0.335, zf = 0.5, zb = -0.5, L0 = g.lod === 0, n = L0 ? 20 : 9;
  for (const z of [zb, zf]) {
    const pts = []; for (let k = 0; k <= n; k++) { const a = k / n * 6.2832; pts.push([0, r + Math.sin(a) * r * 0.97, z + Math.cos(a) * r * 0.97]); }
    M.rubber(g); g.tube(pts, 0.014, L0 ? 5 : 3, false);
    if (L0) { g.color([0.5, 0.5, 0.52]).mat(0.35, 0.9); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832; g.bar([0, r, z], [0, r + Math.sin(a) * r * 0.95, z + Math.cos(a) * r * 0.95], 0.0028, 3); } g.push().move(0, r, z).roll(Math.PI / 2); g.cyl(0, -0.05, 0, 0.022, 0.022, 0.1, 8, 'tb'); g.pop(); }
  }
  if (color) g.color(color).mat(0.3); else tint(g, 0.3);
  const bb = [0, 0.28, -0.09], st = [0, 0.80, -0.24], ht = [0, 0.86, 0.33], hb = [0, 0.72, 0.38], s = L0 ? 6 : 3;
  g.bar(st, ht, 0.017, s); g.bar(bb, hb, 0.021, s); g.bar(bb, st, 0.018, s); g.bar(ht, hb, 0.022, s); g.bar(hb, [0, r, zf], 0.014, s);
  for (const x of [-0.05, 0.05]) { g.bar([x * 0.4, 0.28, -0.09], [x, r, zb], 0.009, s); g.bar([0, 0.76, -0.23], [x, r, zb], 0.008, s); }
  M.rubber(g); g.bar(st, [0, 0.93, -0.27], 0.013, s); g.box(0, 0.93, -0.27, 0.13, 0.045, 0.26, 0.02, '');
  g.tube([[-0.21, 0.80, 0.50], [-0.21, 0.93, 0.50], [-0.20, 0.95, 0.40], [0, 0.95, 0.37], [0.20, 0.95, 0.40], [0.21, 0.93, 0.50], [0.21, 0.80, 0.50]], 0.013, s);
  if (L0) { M.steel(g); g.push().move(0.06, 0.28, -0.09).roll(Math.PI / 2); g.cyl(0, -0.005, 0, 0.095, 0.095, 0.01, 14, 'tb'); g.pop(); g.bar([0.07, 0.28, -0.09], [0.075, 0.12, -0.04], 0.01, 4); g.bar([-0.07, 0.28, -0.09], [-0.075, 0.44, -0.14], 0.01, 4); }
}

const flowers = (g, rnd, x, y, z, r, n) => g.clump(rnd, x, y, z, r, r * 0.8, r, n, 0.11, [LEAF, null], 0.4);

/** Pièces : nom → { far (m, au-delà : non dessinée), lod (m, passage au niveau 1), cast (portée de l'ombre, m ; 0 : aucune), make(g, A) }. */
export const PIECES = {
  lantern: { far: 420, lod: 45, cast: 220, make(g) {
    M.green(g); g.box(0, 0, 0, 0.36, 0.16, 0.36, 0.02); g.lathe(0, 0.16, 0, [[0.15, 0], [0.16, 0.10], [0.10, 0.2], [0.115, 0.55], [0.075, 0.66], [0.062, 0.9], [0.05, 3.1], [0.08, 3.14], [0.08, 3.2], [0.04, 3.26], [0.04, 3.4]], 12);
    if (g.lod === 0) for (const s of [-1, 1]) g.tube([[s * 0.05, 3.2, 0], [s * 0.3, 3.24, 0], [s * 0.36, 3.33, 0]], 0.014, 5);
    // lanterne : cage, verre, chapeau
    g.color([1.0, 0.70, 0.38]).mat(0.2, 0, -1, KINDS.LAMP).masks(0.55, 0.02); for (let k = 0; k < 4; k++) { g.push().move(0, 0, 0, k * Math.PI / 2); g.quad([-0.115, 3.58, 0.115], [0.115, 3.58, 0.115], [0.18, 4.02, 0.18], [-0.18, 4.02, 0.18]); g.pop(); }
    g.masks(); M.green(g); g.box(0, 3.52, 0, 0.27, 0.06, 0.27, 0.01, ''); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar([a * 0.12, 3.56, b * 0.12], [a * 0.187, 4.03, b * 0.187], 0.013);
    for (let k = 0; k < 4; k++) { g.push().move(0, 0, 0, k * Math.PI / 2); g.quad([-0.23, 4.02, 0.23], [0.23, 4.02, 0.23], [0.07, 4.24, 0.07], [-0.07, 4.24, 0.07]); g.quad([-0.23, 4.02, -0.23], [0.23, 4.02, -0.23], [0.23, 4.02, 0.0], [-0.23, 4.02, 0.0]); g.pop(); } g.cyl(0, 4.24, 0, 0.07, 0.05, 0.08, 8); g.ball(0, 4.37, 0, 0.045, 0.06, 0.045, 8);
  } },
  mast: { far: 600, lod: 60, cast: 220, make(g) {
    M.galva(g, 0.8); g.box(0, 0, 0, 0.3, 0.03, 0.3, 0.005); g.cyl(0, 0, 0, 0.085, 0.045, 6.6, 10); g.tube([[0, 6.5, 0], [0, 6.85, 0.12], [0, 6.98, 0.5], [0, 7.0, 1.1]], 0.035, 7);
    g.color([0.10, 0.105, 0.11]).mat(0.5, 0.4); g.box(0, 6.93, 1.42, 0.26, 0.09, 0.72, 0.03, 'b'); g.color([1.0, 0.86, 0.66]).mat(0.3, 0, -1, KINDS.LAMP).masks(0.9, 0.02); g.quad([-0.11, 6.928, 1.08], [0.11, 6.928, 1.08], [0.11, 6.928, 1.76], [-0.11, 6.928, 1.76]); g.masks();
    if (g.lod === 0) { g.color([0.10, 0.105, 0.11]).mat(0.5, 0.4); g.box(0, 0.6, 0.08, 0.11, 0.35, 0.03, 0.005); }
  } },
  bench: { far: 160, lod: 28, cast: 60, make(g) {
    M.iron(g); for (const s of [-1, 1]) { const x = s * 0.72; g.tube([[x, 0, 0.24], [x, 0.42, 0.20], [x, 0.43, -0.16], [x, 0, -0.24]], 0.02, 5); g.bar([x, 0.43, -0.16], [x, 0.86, -0.28], 0.02, 5); g.tube([[x, 0.62, -0.22], [x, 0.64, 0.14], [x, 0.43, 0.20]], 0.016, 5); }
    M.wood(g, 1.1).masks(0.1, 0, 0.6); for (let k = 0; k < 4; k++) g.box(0, 0.44, -0.13 + k * 0.105, 1.7, 0.035, 0.085, 0.008, ''); for (let k = 0; k < 3; k++) { g.push().move(0, 0.54 + k * 0.115, -0.175 - k * 0.032).tilt(-0.27); g.box(0, 0, 0, 1.7, 0.085, 0.03, 0.008, ''); g.pop(); } g.masks();
  } },
  bin: { far: 90, lod: 22, cast: 35, make(g) { M.green(g); g.cyl(0, 0.05, 0, 0.19, 0.22, 0.62, 12, 'b'); g.cyl(0, 0.67, 0, 0.235, 0.235, 0.05, 12, ''); g.color([0.01, 0.01, 0.01]).mat(0.9); g.disc(0, 0.62, 0, 0.21, 12, 1); M.green(g); for (const s of [-1, 1]) g.bar([s * 0.2, 0.68, 0], [s * 0.2, 0.98, 0], 0.012); g.cyl(0, 0.98, 0, 0.25, 0.05, 0.1, 12); } },
  binWheel: { far: 110, lod: 22, cast: 35, make(g) { g.color([0.045, 0.05, 0.05]).mat(0.6).masks(0.3); g.surf(8, 1, (i, j) => { const q = [[-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]][i], k = j ? 0.29 : 0.22; return [q[0] * k, j ? 0.93 : 0.09, q[1] * k * 1.15]; }); tint(g, 0.55); g.push().move(0, 0.94, -0.02).tilt(-0.05); g.box(0, 0, 0, 0.62, 0.07, 0.72, 0.02, ''); g.pop(); g.masks(); M.rubber(g); for (const s of [-1, 1]) wheel(g, s * 0.24, 0.1, -0.26, 0.1, 0.05); } },
  planter: { far: 200, lod: 30, cast: 60, make(g) { M.granite(g).masks(0.5, 0, 0.8, 0.3); g.lathe(0, 0, 0, [[0.34, 0], [0.36, 0.08], [0.30, 0.13], [0.46, 0.5], [0.52, 0.56], [0.52, 0.64], [0.44, 0.64]], 14); g.color([0.05, 0.035, 0.022]).mat(0.95); g.disc(0, 0.6, 0, 0.46, 12, 1); g.masks(); const r = rng(5); flowers(g, r, 0, 0.78, 0, 0.44, 90); } },
  pots: { far: 110, lod: 22, cast: 30, make(g) { const r = rng(9); for (const [x, z, s] of [[0, 0, 1], [0.38, 0.05, 0.75], [-0.33, 0.1, 0.62]]) { g.tex(TEX.GRANITE, [0.36, 0.15, 0.08]).masks(0.4); g.lathe(x, 0, z, [[0.12 * s, 0], [0.17 * s, 0.26 * s], [0.19 * s, 0.27 * s], [0.19 * s, 0.33 * s], [0.16 * s, 0.33 * s]], 10); g.color([0.05, 0.035, 0.022]).mat(0.95); g.disc(x, 0.30 * s, z, 0.165 * s, 9, 1); g.masks(); flowers(g, r, x, 0.42 * s, z, 0.24 * s, 34); } } },
  mailbox: { far: 90, lod: 20, cast: 0, make(g) { M.galva(g, 0.6); g.bar([0, 0, 0], [0, 1.0, 0], 0.025, 6); g.color([0.09, 0.13, 0.10]).mat(0.4); g.box(0, 0.98, 0, 0.26, 0.3, 0.36, 0.015, ''); g.push().move(0, 1.28, 0); g.extrude([[0.2, 0], [0, 0.07], [-0.2, 0]], -0.15, 0.15, true); g.pop(); g.color([0.01, 0.01, 0.01]).mat(0.8); g.box(0, 1.17, 0.181, 0.18, 0.025, 0.004, 0); M.white(g); g.box(0, 1.07, 0.181, 0.12, 0.05, 0.004, 0); } },
  fountain: { far: 300, lod: 45, cast: 90, make(g) {
    const st = (k = 1) => g.tex(TEX.ASHLAR, [0.44, 0.41, 0.35], k).masks(0.55, 0.2, 0.7, 0.6), n = 8; st(); g.push().move(0, 0, 0, Math.PI / 8);
    g.lathe(0, 0, 0, [[2.0, 0], [2.0, 0.14], [1.72, 0.14], [1.66, 0.66], [1.78, 0.70], [1.78, 0.80], [1.5, 0.80], [1.48, 0.2]], n);
    g.color([0.035, 0.065, 0.06]).mat(0.05, 0.3).masks(); g.disc(0, 0.66, 0, 1.5, 16, 1); g.pop();
    st(1.05); g.box(0, 0.2, 0, 0.62, 1.5, 0.62, 0.05); g.box(0, 1.7, 0, 0.8, 0.12, 0.8, 0.03, ''); g.lathe(0, 1.82, 0, [[0.26, 0], [0.3, 0.12], [0.18, 0.3], [0.26, 0.5], [0.05, 0.75]], 12); g.masks();
    M.iron(g); for (let k = 0; k < 4; k++) { g.push().move(0, 0, 0, k * Math.PI / 2); g.tube([[0, 1.25, 0.3], [0, 1.3, 0.5], [0, 1.2, 0.62]], 0.025, 6); g.color([0.55, 0.62, 0.66]).mat(0.08, 0.2); g.tube([[0, 1.18, 0.63], [0, 0.98, 0.72], [0, 0.66, 0.78]], 0.013, 5); M.iron(g); g.pop(); }
  } },
  memorial: { far: 260, lod: 40, cast: 80, make(g, A) { const st = (k) => g.tex(TEX.GRANITE, [0.42, 0.41, 0.39], k).masks(0.4, 0.4, 0.7, 0.4); st(0.9); g.box(0, 0, 0, 2.6, 0.18, 2.6, 0.03); g.box(0, 0.18, 0, 1.8, 0.2, 1.8, 0.03); st(1); g.box(0, 0.38, 0, 1.0, 1.25, 1.0, 0.03); g.box(0, 1.6, 0, 1.2, 0.14, 1.2, 0.03, ''); const P = (s, y) => [[-s, y, s], [s, y, s], [s, y, -s], [-s, y, -s]], a = P(0.36, 1.74), b = P(0.24, 4.0); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; g.quad(a[k], a[j], b[j], b[k]); g.tri3(b[k], b[j], [0, 4.35, 0]); } g.masks(); g.sign(A.memorial, [-0.36, 0.72, 0.507], [0.36, 0.72, 0.507], [-0.36, 1.35, 0.507]); const r = rng(3); g.clump(r, 0, 0.5, 0.95, 0.42, 0.2, 0.2, 60, 0.1, [LEAF, [0.45, 0.03, 0.04]], 0.45); M.iron(g); if (g.lod === 0) for (const [x, z] of [[-1.5, 1.5], [1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) { g.cyl(x, 0, z, 0.05, 0.045, 0.7, 8); g.ball(x, 0.76, z, 0.07, 0.07, 0.07, 8); } } },
  flagpole: { far: 420, lod: 60, cast: 120, make(g) { M.white(g); g.cyl(0, 0, 0, 0.05, 0.03, 7.5, 8); g.color([0.5, 0.36, 0.1]).mat(0.3, 1); g.ball(0, 7.55, 0, 0.07, 0.07, 0.07, 8); const C = [[0.02, 0.035, 0.20], [0.68, 0.68, 0.66], [0.55, 0.02, 0.03]], m = g.lod ? 1 : 3; for (let b = 0; b < 3; b++) for (let j = 0; j < m; j++) { const x0 = 0.05 + (b + j / m) * 0.62, x1 = 0.05 + (b + (j + 1) / m) * 0.62, q = (x) => Math.min(1, x / 1.9); g.color(C[b]).mat(0.75, 0, -1, KINDS.CLOTH); cloth(g, [[x0, 6.1 - q(x0) * 0.12, 0], [x1, 6.1 - q(x1) * 0.12, 0], [x1, 7.35 - q(x1) * 0.12, 0], [x0, 7.35 - q(x0) * 0.12, 0]], [q(x0), q(x1), q(x1), q(x0)]); } g.masks(); } },
  bikeLean: { far: 120, lod: 20, cast: 40, make(g) { g.push().roll(0.20); bicycle(g, null); g.pop(); } },
  car: { far: 420, lod: 45, cast: 140, make(g) { car(g); } },
  wagon: { far: 420, lod: 45, cast: 140, make(g) { car(g, { len: 4.6, h: 1.5, long: true }); } },
  teamCar: { far: 420, lod: 45, cast: 140, make(g, A) { car(g, { len: 4.6, h: 1.5, long: true, rack: true }); for (const s of [-1, 1]) g.sign(A.team, [s * 0.889, 0.42, s * 0.75], [s * 0.889, 0.42, -s * 0.95], [s * 0.889, 0.80, s * 0.75]); } },
  motorbike: { far: 260, lod: 30, cast: 70, make(g) {
    wheel(g, 0, 0.32, -0.72, 0.32, 0.17); wheel(g, 0, 0.32, 0.78, 0.32, 0.12); tint(g, 0.25); g.surf(8, 4, (i, j) => { const a = i / 8 * 6.2832, t = j / 4, z = -0.35 + t * 1.0, r = 0.12 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)); return [Math.cos(a) * r, 0.80 + 0.06 * t + Math.sin(a) * r * 0.9, z]; });
    g.push().move(0, 0.86, 0.72).tilt(-0.5); g.box(0, 0, 0, 0.42, 0.4, 0.14, 0.05, ''); g.pop(); g.color([0.10, 0.12, 0.13]).mat(0.08, 0.4); g.push().move(0, 1.18, 0.64).tilt(-0.55); g.box(0, 0, 0, 0.36, 0.34, 0.012, 0, ''); g.pop();
    g.color([0.72, 0.74, 0.76]).mat(0.1, 0.5); g.box(0, 0.94, 0.80, 0.2, 0.12, 0.06, 0.02, ''); M.rubber(g); g.box(0, 0.86, -0.38, 0.3, 0.1, 0.75, 0.04, ''); g.box(0, 0.98, -0.62, 0.28, 0.22, 0.1, 0.04, ''); g.color([0.12, 0.12, 0.125]).mat(0.4, 0.8); g.box(0, 0.32, 0.02, 0.3, 0.42, 0.55, 0.05, ''); g.bar([0.16, 0.32, 0.1], [0.2, 0.4, -0.8], 0.045, 7);
    M.steel(g); for (const s of [-1, 1]) g.bar([s * 0.09, 0.32, 0.78], [s * 0.1, 1.0, 0.52], 0.022, 6); M.rubber(g); g.tube([[-0.38, 1.05, 0.38], [-0.14, 1.08, 0.5], [0.14, 1.08, 0.5], [0.38, 1.05, 0.38]], 0.016, 6); tint(g, 0.3); for (const s of [-1, 1]) g.box(s * 0.33, 0.55, -0.68, 0.24, 0.38, 0.45, 0.04, ''); M.iron(g); g.bar([0.14, 0.25, -0.1], [0.32, 0.01, 0.02], 0.014, 5);
  } },
  tractor: { far: 500, lod: 50, cast: 140, make(g) {
    tint(g, 0.4).masks(0.35, 0, 0.4); g.box(0, 0.95, 0.95, 0.72, 0.62, 1.55, 0.06, ''); g.box(0, 0.7, -0.35, 0.8, 0.45, 1.3, 0.05, ''); g.color([0.02, 0.02, 0.02]).mat(0.7); g.box(0, 1.0, 1.735, 0.55, 0.45, 0.03, 0.01); for (const s of [-1, 1]) g.box(s * 0.365, 1.05, 1.0, 0.02, 0.32, 1.0, 0);
    M.galva(g, 0.7); g.bar([0.24, 1.5, 1.2], [0.24, 2.35, 1.2], 0.035, 7); tint(g, 0.4); for (const s of [-1, 1]) { g.push().move(s * 0.78, 1.52, -0.65); g.box(0, 0, 0, 0.42, 0.05, 1.1, 0.02, ''); g.box(0, -0.3, 0.55, 0.42, 0.32, 0.05, 0.02, ''); g.pop(); }
    // cabine
    g.color([0.03, 0.035, 0.04]).mat(0.07, 0.5); g.box(0, 1.45, -0.5, 1.12, 0.95, 1.15, 0.03, ''); tint(g, 0.4); g.box(0, 2.4, -0.5, 1.3, 0.1, 1.4, 0.03, ''); M.rubber(g); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(x * 0.56, 1.45, -0.5 + z * 0.57, 0.07, 0.95, 0.07, 0);
    for (const s of [-1, 1]) { wheel(g, s * 0.82, 0.78, -0.65, 0.78, 0.42, [0.50, 0.42, 0.10]); wheel(g, s * 0.68, 0.46, 1.25, 0.46, 0.28, [0.50, 0.42, 0.10]); if (g.lod === 0) { M.rubber(g); for (let k = 0; k < 18; k++) { const a = k / 18 * 6.2832; g.push().move(s * 0.82, 0.78 + Math.cos(a) * 0.79, -0.65 + Math.sin(a) * 0.79).tilt(a); g.box(0, -0.02, 0, 0.42, 0.05, 0.06, 0); g.pop(); } } } g.masks();
  } },
  bale: { far: 260, lod: 35, cast: 90, make(g) { g.tex(TEX.WOOD, [0.40, 0.30, 0.12], 1.1, 0.6).masks(0.2); g.push().move(0, 0.6, 0).roll(Math.PI / 2); g.cyl(0, -0.6, 0, 0.6, 0.6, 1.2, 18, 'tb'); g.pop(); if (g.lod === 0) { const r = rng(7); for (const s of [-1, 1]) for (let k = 0; k < 26; k++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.56, b = r() * 6.28; g.color([0.44, 0.34, 0.15], 0.7 + r() * 0.6).mat(0.9); g.bar([s * 0.6, 0.6 + Math.sin(a) * q, Math.cos(a) * q], [s * 0.64, 0.6 + Math.sin(a) * q + Math.sin(b) * 0.12, Math.cos(a) * q + Math.cos(b) * 0.12], 0.006, 3); } g.color([0.55, 0.56, 0.5]).mat(0.6); for (const x of [-0.36, -0.12, 0.12, 0.36]) { g.push().move(x, 0.6, 0).roll(Math.PI / 2); g.cyl(0, -0.006, 0, 0.606, 0.606, 0.012, 18, ''); g.pop(); } } g.masks(); } },
  woodStack: { far: 200, lod: 30, cast: 70, make(g) { const r = rng(21); woodPile(g, r, 0, 0, 0, 3.4, 1.35); M.greywood(g); for (const s of [-1, 1]) { g.box(s * 1.78, 0, 0, 0.09, 1.6, 0.09, 0.01); } g.color([0.16, 0.17, 0.17]).mat(0.5, 0.6); g.push().move(0, 1.4, 0.05).tilt(0.08); g.box(0, 0, 0, 3.7, 0.03, 0.9, 0.005, ''); g.pop(); } },
  cafeTable: { far: 160, lod: 26, cast: 60, make(g) {
    M.iron(g); g.cyl(0, 0, 0, 0.2, 0.16, 0.03, 10); g.cyl(0, 0.03, 0, 0.022, 0.022, 0.68, 6, ''); g.color([0.55, 0.54, 0.50]).mat(0.25); g.cyl(0, 0.71, 0, 0.32, 0.32, 0.025, 16, 'tb');
    for (const a of [0.5, 2.9]) { g.push().move(Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62, a + Math.PI); g.color([0.22, 0.12, 0.05]).mat(0.5); for (const [x, z] of [[-0.18, 0.17], [0.18, 0.17]]) g.bar([x, 0, z], [x * 0.9, 0.45, z * 0.9], 0.012, 5); for (const s of [-1, 1]) g.tube([[s * 0.19, 0, -0.2], [s * 0.17, 0.46, -0.16], [s * 0.14, 0.86, -0.22]], 0.012, 5); tint(g, 0.6); g.box(0, 0.44, 0, 0.38, 0.025, 0.36, 0.01, ''); g.push().move(0, 0.62, -0.20).tilt(-0.12); g.box(0, 0, 0, 0.32, 0.22, 0.02, 0.008, ''); g.pop(); g.pop(); }
    // parasol
    M.white(g); g.bar([0, 0.7, 0], [0, 2.45, 0], 0.018, 6); const n = 8; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832, P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; if (k % 2) M.white(g); else tint(g, 0.8); g.mat(0.85); g.tri3(P(b, 1.25, 2.12), P(a, 1.25, 2.12), [0, 2.5, 0]); g.tri3(P(a, 1.25, 2.11), P(b, 1.25, 2.11), [0, 2.48, 0]); g.quad(P(b, 1.25, 1.97), P(a, 1.25, 1.97), P(a, 1.25, 2.12), P(b, 1.25, 2.12)); }
    if (g.lod === 0) { g.color([0.35, 0.20, 0.04]).mat(0.1); g.cyl(0.1, 0.735, 0.08, 0.028, 0.034, 0.13, 8); M.white(g); g.cyl(-0.09, 0.735, -0.06, 0.03, 0.04, 0.06, 8); }
  } },
  chalkboard: { far: 70, lod: 18, cast: 25, make(g, A) { M.wood(g); for (const s of [-1, 1]) { g.push().move(0, 0, s * 0.16).tilt(-s * 0.17); g.box(0, 0, 0, 0.62, 1.02, 0.035, 0.006); if (s > 0) g.sign(A.menu, [-0.26, 0.14, 0.02], [0.26, 0.14, 0.02], [-0.26, 0.96, 0.02]); g.pop(); } } },
  gardenTable: { far: 90, lod: 20, cast: 35, make(g) { M.white(g, 0.9); g.cyl(0, 0.7, 0, 0.5, 0.5, 0.03, 14, 'tb'); for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.78; g.bar([Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], [Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3], 0.018, 5); } for (const a of [0, 2, 4]) { g.push().move(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85, a + Math.PI); g.box(0, 0.42, 0, 0.46, 0.04, 0.44, 0.015, ''); g.push().move(0, 0.45, -0.2).tilt(-0.2); g.box(0, 0, 0, 0.44, 0.45, 0.03, 0.012, ''); g.pop(); for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [0.2, 0.18], [-0.2, 0.18]]) g.bar([x, 0, z], [x * 0.9, 0.43, z * 0.9], 0.016, 4); g.pop(); } } },
  laundry: { far: 110, lod: 25, cast: 40, make(g) { M.galva(g, 0.6); for (const s of [-1, 1]) { g.bar([s * 1.9, 0, 0], [s * 1.9, 1.95, 0], 0.03, 6); g.bar([s * 1.9, 1.9, -0.4], [s * 1.9, 1.9, 0.4], 0.018, 5); } const r = rng(4), C = [[0.62, 0.62, 0.60], [0.10, 0.18, 0.35], [0.55, 0.08, 0.07], [0.60, 0.50, 0.16], [0.62, 0.62, 0.60]]; for (const z of [-0.35, 0.35]) { M.white(g); g.wire([-1.9, 1.9, z], [1.9, 1.9, z], 0.06, 0.004, 4); for (let x = -1.6; x < 1.4;) { const w = 0.4 + r() * 0.7, h = 0.5 + r() * 0.8; g.color(C[Math.floor(r() * 5)]).mat(0.85, 0, -1, KINDS.CLOTH); cloth(g, [[x, 1.85 - h, z], [x + w, 1.85 - h, z], [x + w, 1.85, z], [x, 1.85, z]], [0.7, 0.7, 0, 0]); x += w + 0.12; } } g.masks(); } },
  camper: { far: 700, lod: 60, cast: 200, make(g) {
    const W = 2.15; g.color([0.62, 0.62, 0.60]).mat(0.38).masks(0.25, 0.3); g.box(0, 0.42, -0.55, W, 2.3, 4.6, 0.09, ''); g.box(0, 1.75, 2.0, W, 0.97, 1.3, 0.16, ''); g.masks();
    g.surf(8, 3, (i, j) => { const q = hoop(0.98, 0.42, j === 3 ? 1.0 : 1.25)[Math.round(i * 12 / 8)], z = [1.7, 2.3, 2.85, 3.05][j]; return [q[0], q[1], z]; }); { const c = g.v(0, 0.7, 3.05, 0, 0, 1, 0, 0), i0 = g.nv, H = hoop(0.98, 0.42, 1.0); for (const [x, y] of H) g.v(x, y, 3.05, 0, 0, 1, 0, 0); for (let i = 0; i < 12; i++) g.tri(c, i0 + i, i0 + i + 1); }
    g.color([0.014, 0.017, 0.02]).mat(0.06, 0.5); g.quad([-0.86, 1.2, 2.72], [0.86, 1.2, 2.72], [0.82, 1.82, 2.3], [-0.82, 1.82, 2.3]); for (const s of [-1, 1]) { const x = s * (W / 2 + 0.006), q = (z0, z1, y0, y1) => (s > 0 ? g.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]) : g.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0])); q(-2.4, -1.4, 1.35, 1.95); q(-0.2, 0.8, 1.35, 1.95); q(2.1, 2.5, 2.0, 2.45); tint(g, 0.4); q(-2.8, 1.7, 0.95, 1.13); g.color([0.014, 0.017, 0.02]).mat(0.06, 0.5); }
    g.color([0.5, 0.5, 0.49]).mat(0.5); g.box(W / 2 + 0.01, 0.55, -0.75, 0.03, 1.85, 0.62, 0.01, ''); g.box(0, 2.72, -1.4, 0.7, 0.12, 0.7, 0.03); g.color([0.02, 0.025, 0.05]).mat(0.12, 0.4); g.box(0.3, 2.72, 0.4, 1.1, 0.05, 1.5, 0.01);
    for (const s of [-1, 1]) { wheel(g, s * 0.92, 0.35, -1.75, 0.35, 0.22); wheel(g, s * 0.92, 0.35, 2.2, 0.35, 0.22); g.color([0.7, 0.72, 0.74]).mat(0.08, 0.6); g.box(s * 0.72, 0.72, 2.98, 0.32, 0.2, 0.12, 0.03, ''); g.color([0.3, 0.012, 0.012]).mat(0.15); g.box(s * 0.9, 0.8, -2.86, 0.16, 0.4, 0.04, 0.01, ''); }
    // store déroulé, table et chaises de camping, glacière
    tint(g, 0.85); const a = W / 2 + 0.05, b = a + 2.3; g.quad([b, 2.12, 0.9], [b, 2.12, -2.6], [a, 2.5, -2.6], [a, 2.5, 0.9]); g.quad([b, 2.11, -2.6], [b, 2.11, 0.9], [a, 2.49, 0.9], [a, 2.49, -2.6]); g.quad([b, 1.95, 0.9], [b, 1.95, -2.6], [b, 2.12, -2.6], [b, 2.12, 0.9]); g.quad([b - 0.01, 1.95, -2.6], [b - 0.01, 1.95, 0.9], [b - 0.01, 2.12, 0.9], [b - 0.01, 2.12, -2.6]); M.galva(g); for (const z of [0.85, -2.55]) g.bar([b - 0.03, 0, z], [b - 0.03, 2.12, z], 0.016, 5);
    g.color([0.5, 0.5, 0.47]).mat(0.5); g.box(a + 1.2, 0.7, -0.8, 0.7, 0.03, 1.2, 0.01, ''); M.galva(g); for (const [x, z] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) g.bar([a + 1.2 + x * 0.3, 0, -0.8 + z * 0.5], [a + 1.2 - x * 0.1, 0.7, -0.8 + z * 0.5], 0.012, 4); for (const [z, r] of [[0.35, 2.8], [-1.95, 0.3]]) { g.push().move(a + 1.2, 0, z, r); foldChair(g); g.pop(); } g.color([0.04, 0.10, 0.28]).mat(0.4); g.box(a + 0.5, 0, -2.0, 0.34, 0.32, 0.5, 0.02); M.white(g); g.box(a + 0.5, 0.32, -2.0, 0.36, 0.07, 0.52, 0.015);
  } },
  campSet: { far: 160, lod: 26, cast: 50, make(g) { for (const [x, z, a] of [[-0.5, 0, 0.15], [0.45, 0.08, -0.2]]) { g.push().move(x, 0, z, a); foldChair(g); g.pop(); } g.color([0.55, 0.06, 0.05]).mat(0.4); g.box(1.15, 0, -0.1, 0.4, 0.3, 0.28, 0.02); M.white(g); g.box(1.15, 0.3, -0.1, 0.42, 0.06, 0.3, 0.015); tint(g, 0.85); const n = 8; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832, P = (q, r, y) => [Math.cos(q) * r, y, -0.5 + Math.sin(q) * r]; if (k % 2) g.color([0.6, 0.6, 0.57]).mat(0.85); else tint(g, 0.85); g.tri3(P(b, 1.1, 1.95), P(a, 1.1, 1.95), [0, 2.3, -0.5]); g.tri3(P(a, 1.1, 1.94), P(b, 1.1, 1.94), [0, 2.28, -0.5]); } M.galva(g); g.bar([0, 0, -0.5], [0, 2.3, -0.5], 0.016, 5); } },
  tent: { far: 320, lod: 40, cast: 100, make(g) {
    // tente igloo : dôme à arceaux, auvent ouvert
    tint(g, 0.75); const n = g.lod ? 8 : 16, m = g.lod ? 3 : 7; g.surf(n, m, (i, j) => { const a = i / n * 6.2832, t = j / m * 1.5708, r = Math.cos(t) * (1 + 0.05 * Math.cos(4 * a)); return [-Math.sin(a) * r * 1.2, Math.sin(t) * 1.2 - 0.02, -Math.cos(a) * r * 1.5]; });
    g.color([0.02, 0.02, 0.024]).mat(0.9); g.push().move(0, 0.02, 1.33).tilt(-0.45); g.tri3([-0.42, 0, 0.06], [0.42, 0, 0.06], [0, 0.95, 0.06]); g.pop(); if (g.lod === 0) { g.color([0.5, 0.5, 0.48]).mat(0.5); for (const s of [-1, 1]) { const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12 * Math.PI; pts.push([s * Math.cos(t) * 0.88, Math.sin(t) * 1.23, Math.cos(t) * 1.08]); } g.tube(pts, 0.008, 4, false); } for (const [x, z] of [[1.6, 1.4], [-1.6, 1.4], [1.6, -1.5], [-1.6, -1.5]]) g.wire([x, 0, z], [x * 0.5, 0.8, z * 0.45], 0, 0.004, 2); }
  } },
  barrier: { far: 420, lod: 32, cast: 60, make(g, A) { barrierBase(g, null, A); } },
  barrierTarp: { far: 520, lod: 32, cast: 60, make(g, A) { barrierBase(g, 0, A); } },
  barrierTarp2: { far: 520, lod: 32, cast: 60, make(g, A) { barrierBase(g, 1, A); } },
  barrierTarp3: { far: 520, lod: 32, cast: 60, make(g, A) { barrierBase(g, 2, A); } },
  flagHand: { far: 220, lod: 30, cast: 0, make(g) { M.wood(g); g.bar([0, 0, 0], [0, 3.0, 0], 0.014, 5); const m = g.lod ? 1 : 3; for (let j = 0; j < m; j++) { const a = j / m, b = (j + 1) / m; tint(g, 0.8); g.mat(0.8, 0, -1, KINDS.CLOTH); cloth(g, [[a * 1.1, 2.2 - a * 0.1, 0], [b * 1.1, 2.2 - b * 0.1, 0], [b * 1.1, 2.95 - b * 0.1, 0], [a * 1.1, 2.95 - a * 0.1, 0]], [a, b, b, a]); } g.masks(); } },
  podium: { far: 420, lod: 80, cast: 150, make(g, A) {
    g.color([0.52, 0.52, 0.50]).mat(0.5); g.box(0, 0, 0, 9, 1.1, 5, 0.03); g.color([0.10, 0.10, 0.11]).mat(0.8); g.box(0, 1.1, 0, 9, 0.04, 5, 0); g.sign(A.finish, [-4.3, 0.1, 2.515], [4.3, 0.1, 2.515], [-4.3, 1.02, 2.515]);
    M.white(g); for (const [x, h] of [[0, 0.75], [-1.5, 0.5], [1.5, 0.3]]) { g.box(x, 1.14, 0.3, 1.45, h, 1.2, 0.02); } g.sign(A.podium, [-4.2, 1.6, -2.36], [4.2, 1.6, -2.36], [-4.2, 4.4, -2.36]); g.color([0.10, 0.10, 0.11]).mat(0.7); g.box(0, 1.14, -2.45, 8.9, 3.5, 0.12, 0.01);
    M.galva(g); for (const s of [-1, 1]) for (const z of [-2.3, 2.3]) { truss(g, [s * 4.3, 1.1, z], [s * 4.3, 5.0, z]); } for (const z of [-2.3, 2.3]) truss(g, [-4.3, 5.0, z], [4.3, 5.0, z]); g.color([0.60, 0.60, 0.58]).mat(0.7); g.push().move(0, 5.15, 0); g.extrude([[2.7, 0], [2.7, 0.05], [0, 0.9], [-2.7, 0.05], [-2.7, 0]], -4.7, 4.7, true); g.extrude([[-2.7, 0], [2.7, 0]], -4.7, 4.7); g.pop(); for (let k = 0; k < 4; k++) { M.granite(g); g.box(5.0 + k * 0.28, 0, 1.2, 0.28, 0.9 - k * 0.24, 1.3, 0.01); }
  } },
  tribune: { far: 420, lod: 80, cast: 150, make(g) { M.galva(g, 0.8); const n = 6; for (let k = 0; k < n; k++) { M.greywood(g); g.box(0, 0.55 + k * 0.42, 1.8 - k * 0.75, 11, 0.05, 0.36, 0.01, ''); g.color([0.05, 0.08, 0.16]).mat(0.6); if (g.lod === 0) for (let i = 0; i < 20; i++) g.box(-5.2 + i * 0.547, 0.60 + k * 0.42, 1.78 - k * 0.75, 0.42, 0.05, 0.34, 0.01); M.galva(g, 0.8); g.box(0, 0.36 + k * 0.42, 1.4 - k * 0.75, 11, 0.04, 0.4, 0, ''); } for (const x of [-5.4, -1.8, 1.8, 5.4]) { g.bar([x, 0, 2.0], [x, 0, -2.4], 0.03); g.bar([x, 0.4, 2.0], [x, 2.75, -2.3], 0.035); for (let k = 0; k < 5; k++) { const z = 1.4 - k * 0.9; g.bar([x, 0, z], [x, 0.5 + (1.9 - z) * 0.55, z], 0.025); } g.bar([x, 0, -2.4], [x, 5.0, -2.4], 0.04); g.bar([x, 5.0, -2.4], [x, 4.6, 2.2], 0.035); } tint(g, 0.7); g.quad([-5.6, 4.62, 2.3], [5.6, 4.62, 2.3], [5.6, 5.08, -2.5], [-5.6, 5.08, -2.5]); g.quad([5.6, 4.6, 2.3], [-5.6, 4.6, 2.3], [-5.6, 5.06, -2.5], [5.6, 5.06, -2.5]); } },
  hut: { far: 420, lod: 60, cast: 120, make(g) { /* stand pliant : toit en pointe, comptoir */ M.white(g); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar([x * 1.45, 0, z * 1.45], [x * 1.45, 2.2, z * 1.45], 0.025, 5); tint(g, 0.8); for (let k = 0; k < 4; k++) { g.push().move(0, 0, 0, k * Math.PI / 2); g.tri3([-1.5, 2.2, 1.5], [1.5, 2.2, 1.5], [0, 3.3, 0]); g.tri3([1.5, 2.19, 1.5], [-1.5, 2.19, 1.5], [0, 3.28, 0]); g.quad([-1.5, 1.95, 1.5], [1.5, 1.95, 1.5], [1.5, 2.2, 1.5], [-1.5, 2.2, 1.5]); g.quad([1.5, 1.95, 1.49], [-1.5, 1.95, 1.49], [-1.5, 2.2, 1.49], [1.5, 2.2, 1.49]); if (k) { g.color([0.6, 0.6, 0.58]).mat(0.85); g.quad([-1.46, 0, 1.46], [1.46, 0, 1.46], [1.46, 1.95, 1.46], [-1.46, 1.95, 1.46]); g.quad([1.46, 0, 1.45], [-1.46, 0, 1.45], [-1.46, 1.95, 1.45], [1.46, 1.95, 1.45]); tint(g, 0.8); } g.pop(); } g.color([0.5, 0.5, 0.48]).mat(0.5); g.box(0, 0.85, 1.2, 2.8, 0.05, 0.6, 0.01, ''); tint(g, 0.8); g.quad([-1.4, 0, 1.51], [1.4, 0, 1.51], [1.4, 0.88, 1.51], [-1.4, 0.88, 1.51]); } },
};

function foldChair(g) { M.galva(g); for (const s of [-1, 1]) { g.bar([s * 0.24, 0, 0.2], [s * 0.24, 0.46, -0.16], 0.01, 4); g.bar([s * 0.24, 0, -0.2], [s * 0.24, 0.44, 0.2], 0.01, 4); g.bar([s * 0.24, 0.4, -0.12], [s * 0.24, 0.92, -0.3], 0.01, 4); } tint(g, 0.8); g.push().move(0, 0.42, 0.02); g.box(0, 0, 0, 0.46, 0.02, 0.38, 0.005, ''); g.pop(); g.push().move(0, 0.55, -0.18).tilt(-0.33); g.box(0, 0, 0, 0.46, 0.38, 0.015, 0.005, ''); g.pop(); }

/** Poutre treillis en aluminium entre deux points. */
export function truss(g, a, b, s = 0.16, r = 0.022) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), up = Math.abs(d[1]) > L * 0.7, u = up ? [1, 0, 0] : [0, 1, 0], w = up ? [0, 0, 1] : [d[2] / L, 0, -d[0] / L];
  const P = (t, i, j) => [0, 1, 2].map((k) => a[k] + d[k] * t + u[k] * i * s + w[k] * j * s), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], n = Math.max(1, Math.round(L / 0.5));
  for (const [i, j] of C) g.bar(P(0, i, j), P(1, i, j), r, g.lod ? 3 : 6);
  if (g.lod === 0) for (let k = 0; k < n; k++) for (let c = 0; c < 4; c++) { const A = C[c], B = C[(c + 1) % 4]; g.bar(P(k / n, ...(k % 2 ? A : B)), P((k + 1) / n, ...(k % 2 ? B : A)), r * 0.55, 3); }
}

// barrière de course (2,3 m, pied évasé), barreaux ou bâche imprimée côté route (+z)
function barrierBase(g, tarp, A) {
  const w = 1.13; M.galva(g).masks(0.15);
  g.tube([[-w, 0.12, 0], [-w, 1.02, 0], [-w + 0.08, 1.1, 0], [w - 0.08, 1.1, 0], [w, 1.02, 0], [w, 0.12, 0]], 0.021, 6); g.bar([-w, 0.2, 0], [w, 0.2, 0], 0.016, 5);
  for (const s of [-1, 1]) g.tube([[s * 0.78, 0.2, 0], [s * 0.78, 0.07, 0.05], [s * 0.78, 0.015, 0.34]], 0.016, 5); for (const s of [-1, 1]) g.tube([[s * 0.78, 0.2, 0], [s * 0.78, 0.07, -0.05], [s * 0.78, 0.015, -0.30]], 0.016, 5);
  if (tarp === null) { if (g.lod === 0) for (let k = 1; k < 17; k++) g.bar([-w + k * 2 * w / 17, 0.2, 0], [-w + k * 2 * w / 17, 1.1, 0], 0.0075, 4); else for (let k = 1; k < 6; k++) g.bar([-w + k * w / 3, 0.2, 0], [-w + k * w / 3, 1.1, 0], 0.01, 3); }
  else { const c = A.tarps[tarp]; g.sign(c, [-w + 0.02, 0.13, 0.03], [w - 0.02, 0.13, 0.03], [-w + 0.02, 1.11, 0.03], 0.6); g.sign(c, [w - 0.02, 0.13, -0.03], [-w + 0.02, 0.13, -0.03], [w - 0.02, 1.11, -0.03], 0.6); }
  g.masks();
}
