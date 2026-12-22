/* Virtual Ride 3D Réaliste — l'église du village (nef, contreforts, chevet, portail, rosace, clocher à flèche, à bulbe ou à campanile selon
   la région) et les ornements de la mairie. Même repère que js/build-house.js : façade en z = 0 vers la place, corps vers −z. La
   silhouette du clocher est pensée pour être reconnue de loin : elle garde sa forme au niveau 2. */
import { TEX } from './build-textures.js';
import { M, KINDS } from './build-kit.js';
import { gableRoof } from './build-house.js';

const STONE = { sud: [0.48, 0.40, 0.29], montagne: [0.42, 0.40, 0.36], nord: [0.47, 0.44, 0.37] };

// anneau de claveaux en demi-cercle (centre (x, y), rayon r, largeur t, saillie dz), jambages jusqu'à y0
function arch(g, x, y, r, t, dz, y0, z = 0) {
  const n = g.lod === 0 ? 12 : 6;
  for (let k = 0; k < n; k++) {
    const a = Math.PI * k / n, b = Math.PI * (k + 1) / n, P = (q, R, zz) => [x + Math.cos(q) * R, y + Math.sin(q) * R, z + zz];
    g.quad(P(a, r, dz), P(a, r + t, dz), P(b, r + t, dz), P(b, r, dz)); g.quad(P(a, r + t, dz), P(a, r + t, 0), P(b, r + t, 0), P(b, r + t, dz)); g.quad(P(a, r, 0), P(a, r, dz), P(b, r, dz), P(b, r, 0));
  }
  for (const s of [-1, 1]) g.box(x + s * (r + t / 2), y0, z + dz / 2, t, y - y0, dz, 0.015, 'bt');
}
function archPlane(g, x, y0, y, r, z) {
  const n = g.lod === 0 ? 12 : 6; if (y > y0) g.quad([x - r, y0, z], [x + r, y0, z], [x + r, y, z], [x - r, y, z]);
  const c = g.v(x, y, z, 0, 0, 1, x, y), i0 = g.nv; for (let k = 0; k <= n; k++) { const a = Math.PI * k / n; g.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1, x + Math.cos(a) * r, y + Math.sin(a) * r); }
  for (let k = 0; k < n; k++) g.tri(c, i0 + k, i0 + k + 1);
}
const darkGlass = (g) => g.color([0.030, 0.036, 0.050]).mat(0.16, 0.3);

function lancet(g, x, y0, y, r, stone) {
  darkGlass(g); archPlane(g, x, y0, y, r, 0.02);
  if (g.lod === 0) { M.iron(g); for (let h = y0 + 0.4; h < y + r * 0.6; h += 0.4) g.bar([x - r, h, 0.035], [x + r, h, 0.035], 0.012); g.bar([x, y0, 0.035], [x, y + r, 0.035], 0.018); }
  g.tex(TEX.ASHLAR, stone, 1.15).masks(0.1, 0, 0.7); arch(g, x, y, r, 0.24, 0.13, y0); g.box(x, y0 - 0.16, 0.08, 2 * r + 0.7, 0.16, 0.26, 0.02, ''); g.masks();
}

export function church(g, lot, sign) {
  const st = lot.style, w = lot.w, d = lot.d, stone = STONE[st], H = 7.6, p = st === 'nord' ? 0.95 : st === 'sud' ? 0.42 : 0.75, L2 = g.lod === 2, wallTex = st === 'nord' ? TEX.ASHLAR : TEX.RUBBLE;
  const nave = (k = 1) => (st === 'sud' && k === 1 ? g.tex(TEX.PLASTER, [0.62, 0.52, 0.37]) : g.tex(wallTex, stone, k));
  const rise = w / 2 * p, faces = [['f', 0, 0, 0, w], ['r', w / 2, -d / 2, Math.PI / 2, d], ['k', 0, -d, Math.PI, w], ['l', -w / 2, -d / 2, -Math.PI / 2, d]];
  for (const [f, x, z, a, len] of faces) {
    g.push().move(x, 0, z, a); const north = g.m[8] < -0.35 ? 0.9 : 0.15;
    // rangées de sommets : pied, 1 m, tête
    nave(); const ys = L2 ? [-1.5, H] : [-2.5, 0, 1.2, H - 0.6, H];
    for (let j = 0; j < ys.length - 1; j++) {
      const ids = []; for (const [y, k] of [[ys[j], j], [ys[j + 1], j + 1]]) for (const s of [-1, 1]) { g.masks(k < 2 ? 0.9 : k === ys.length - 1 ? 0.4 : 0, 0, 0.1, k < 2 ? north : 0); ids.push(g.v(s * len / 2, y, 0, 0, 0, 1, s * len / 2, y)); }
      g.face(ids[0], ids[1], ids[3], ids[2]);
    }
    if (f === 'f' || f === 'k') g.tri3([-len / 2, H, 0], [len / 2, H, 0], [0, H + rise, 0]);
    g.masks();
    if (f === 'l' || f === 'r') {
      const n = 4, sp = len / n;
      if (!L2) for (let k = 0; k < n; k++) lancet(g, -len / 2 + sp * (k + 0.5), 2.6, 4.9, 0.55, stone);
      for (let k = 0; k <= n; k++) {
        // contreforts à ressauts, larmiers en glacis
        const bx = -len / 2 + sp * k + (k === 0 ? 0.4 : k === n ? -0.4 : 0); g.tex(TEX.ASHLAR, stone, 1.02).masks(0.7, 0, 0.8, north * 0.6); g.box(bx, -1.5, 0.45, 0.75, 4.6, 0.9, 0.03); g.masks(0.1, 0, 0.8, 0.5);
        if (!L2) { g.box(bx, 3.1, 0.28, 0.7, 2.9, 0.56, 0.03); g.push().move(bx, 3.05, 0.72).tilt(0.7); g.box(0, 0, 0, 0.8, 0.09, 0.5, 0.02, ''); g.pop(); g.push().move(bx, 5.98, 0.3).tilt(0.7); g.box(0, 0, 0, 0.75, 0.09, 0.8, 0.02, ''); g.pop(); }
      }
      if (!L2) { g.tex(TEX.ASHLAR, stone, 1.1).masks(0.3); g.box(0, H - 0.28, 0.09, len, 0.28, 0.2, 0.03, ''); g.masks(); }
    }
    g.pop();
  }
  g.push().move(0, H, -d / 2, Math.PI / 2); gableRoof(g, { W: d, P: w, p, eave: 0.35, verge: 0.1, kind: st === 'sud' ? 'canal' : 'slate', sag: 0.05, seed: lot.seed }); g.pop();
  // chevet arrondi
  {
    const n = L2 ? 5 : 10, r = w * 0.38, h = 5.6; nave(); g.masks(0.2);
    for (let k = 0; k < n; k++) {
      const a = Math.PI * k / n, b = Math.PI * (k + 1) / n, c = (q, R) => [Math.cos(q) * R, -d - Math.sin(q) * R], A = c(a, r), B = c(b, r), A2 = c(a, r + 0.3), B2 = c(b, r + 0.3);
      nave(); g.face(g.v(A[0], -2.5, A[1], Math.cos(a), 0, -Math.sin(a), a * r, -2.5), g.v(B[0], -2.5, B[1], Math.cos(b), 0, -Math.sin(b), b * r, -2.5), g.v(B[0], h, B[1], Math.cos(b), 0, -Math.sin(b), b * r, h), g.v(A[0], h, A[1], Math.cos(a), 0, -Math.sin(a), a * r, h));
      g.tex(st === 'sud' ? TEX.CANAL : TEX.SLATE, st === 'sud' ? [0.38, 0.365, 0.35] : [0.135, 0.145, 0.165]); g.tri3([A2[0], h - 0.1, A2[1]], [B2[0], h - 0.1, B2[1]], [0, h + 2.3, -d]);
    }
    g.masks();
  }
  // façade : portail, rosace, chaînes d'angle, croix de pignon
  if (!L2) {
    g.tex(TEX.BOARDS, [0.13, 0.07, 0.035], 1, 0.45).masks(0.5); archPlane(g, 0, 0.3, 2.6, 1.0, 0.03); M.iron(g); g.box(0, 0.3, 0.05, 0.04, 3.2, 0.03);
    for (const y of [0.8, 1.6, 2.4]) for (const s of [-1, 1]) g.box(s * 0.52, y, 0.05, 0.8, 0.06, 0.02);
    g.tex(TEX.ASHLAR, stone, 1.15).masks(0.35, 0, 0.8); arch(g, 0, 2.6, 1.0, 0.26, 0.16, 0.0); arch(g, 0, 2.6, 1.26, 0.30, 0.34, 0.0); arch(g, 0, 2.6, 1.56, 0.22, 0.46, 0.0);
    M.granite(g); g.masks(0.6, 0, 0.8); for (let k = 0; k < 3; k++) g.box(0, -0.5, 0.5 + 0.3 * k, 4.6 + 0.5 * k, 0.8 - 0.15 * k, 1.0, 0.02);
    darkGlass(g); g.masks(); const Y = H - 0.6, R = 0.95; { const c = g.v(0, Y, 0.02, 0, 0, 1, 0, 0), i0 = g.nv, n = 20; for (let k = 0; k <= n; k++) { const a = k / n * 6.2832; g.v(Math.cos(a) * R, Y + Math.sin(a) * R, 0.02, 0, 0, 1, 0, 0); } for (let k = 0; k < n; k++) g.tri(c, i0 + k, i0 + k + 1); }
    g.tex(TEX.ASHLAR, stone, 1.15).masks(0.1, 0, 0.6);
    const ring = (r, t) => { const pts = []; for (let k = 0; k <= 20; k++) { const a = k / 20 * 6.2832; pts.push([Math.cos(a) * r, Y + Math.sin(a) * r, 0.06]); } g.tube(pts, t, 6, false); };
    ring(R + 0.08, 0.13); ring(0.28, 0.05); if (g.lod === 0) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832; g.bar([Math.cos(a) * 0.28, Y + Math.sin(a) * 0.28, 0.05], [Math.cos(a) * R, Y + Math.sin(a) * R, 0.05], 0.045, 5); }
    g.box(0, H + rise + 0.05, -0.12, 0.34, 0.4, 0.34, 0.03, ''); g.box(0, H + rise + 0.4, -0.12, 0.12, 1.0, 0.12, 0.02); g.box(0, H + rise + 0.95, -0.12, 0.6, 0.12, 0.12, 0.02, ''); g.masks();
    if (sign) { M.wood(g); g.box(2.9, 1.0, 0.04, 0.9, 1.1, 0.06, 0.01); g.sign(sign, [2.5, 1.05, 0.08], [3.3, 1.05, 0.08], [2.5, 2.05, 0.08]); }
  }
  // clocher : sur le côté de la façade (porche central au Nord)
  const tx = st === 'nord' ? 0 : lot.tower * (w / 2 + 1.5), tz = st === 'nord' ? -2.7 : -2.6, tw = 4.4, TH = st === 'nord' ? 17 : 15.5;
  g.push().move(tx, 0, tz);
  g.tex(wallTex, stone).masks(0.15, 0, 0.7, 0.2); g.box(0, -2.5, 0, tw + 0.3, 7.5, tw + 0.3, 0.05); g.box(0, 5, 0, tw, TH - 5, tw, 0.05);
  if (!L2) { g.tex(TEX.ASHLAR, stone, 1.1).masks(0.3, 0, 0.9, 0.3); for (const [y, e] of [[4.95, 0.5], [TH - 4.7, 0.3], [TH - 0.35, 0.55]]) g.box(0, y, 0, tw + e, 0.3, tw + e, 0.05, ''); }
  g.masks();
  for (let k = 0; k < 4; k++) {
    g.push().move(0, 0, 0, k * Math.PI / 2).move(0, 0, tw / 2);
    const yb = TH - 4.0; g.color([0.012, 0.012, 0.013]).mat(0.9); archPlane(g, 0, yb, yb + 2.0, 0.72, 0.015);
    if (!L2) {
      M.wood(g, 0.55); for (let j = 0; j < 7; j++) { g.push().move(0, yb + 0.15 + j * 0.34, 0.03).tilt(0.7); g.box(0, 0, 0, 1.4, 0.035, 0.24, 0, ''); g.pop(); }
      g.tex(TEX.ASHLAR, stone, 1.15).masks(0.1, 0, 0.7); arch(g, 0, yb + 2.0, 0.72, 0.24, 0.12, yb); g.masks();
      // cadran d'horloge : couronne et aiguilles
      if (k !== 2) { const y = TH - 5.7; g.color([0.62, 0.60, 0.54]).mat(0.5); g.push().move(0, y, 0.05).tilt(Math.PI / 2); g.cyl(0, 0, 0, 0.72, 0.72, 0.05, 24); M.iron(g); for (let h = 0; h < 12; h++) { const a = h / 12 * 6.2832; g.box(Math.cos(a) * 0.58, 0.05, Math.sin(a) * 0.58, 0.07, 0.012, 0.07); } g.pop(); g.bar([0, y, 0.115], [0.28, y + 0.22, 0.115], 0.025); g.bar([0, y, 0.12], [-0.12, y + 0.52, 0.12], 0.018); }
    }
    g.pop();
  }
  const top = TH - 0.05, tip = (y) => { M.iron(g); g.bar([0, y - 0.3, 0], [0, y + 1.5, 0], 0.035, 6); g.bar([-0.42, y + 0.85, 0], [0.42, y + 0.85, 0], 0.028, 6); if (!L2) { g.color([0.5, 0.36, 0.10]).mat(0.3, 1); g.ball(0, y - 0.05, 0, 0.14, 0.14, 0.14, 8); g.box(0.02, y + 1.5, 0, 0.36, 0.2, 0.04, 0.015, ''); g.box(0.2, y + 1.66, 0, 0.1, 0.16, 0.04, 0.012, ''); } };
  const pyr = (y, r, h, n, mat, flare = 0) => { mat(); const A0 = Math.PI / n, prof = flare ? [[r + flare, 0], [r, 0.9], [0.05, h]] : [[r, 0], [0.05, h]]; for (let k = 0; k < n; k++) for (let j = 0; j < prof.length - 1; j++) { const a = A0 + k / n * 6.2832, b = A0 + (k + 1) / n * 6.2832, P = (q, [R, yy]) => [Math.cos(q) * R, y + yy, Math.sin(q) * R]; g.quad(P(b, prof[j]), P(a, prof[j]), P(a, prof[j + 1]), P(b, prof[j + 1])); } };
  const slate = () => g.tex(TEX.SLATE, [0.135, 0.145, 0.165]);
  if (st === 'nord') { pyr(top, tw * 0.74, 14.5, 8, slate, 0.35); pyr(top, tw * 0.80, 3.2, 4, slate); tip(top + 14.3); }
  else if (st === 'montagne') {
    // clocher à bulbe : toit débordant, tambour, bulbe et lanternon couverts de fer étamé
    pyr(top, tw * 0.86, 1.9, 4, slate); g.color([0.30, 0.31, 0.32]).mat(0.42, 0.85); g.lathe(0, top + 0.7, 0, [[1.5, 0], [1.42, 1.0], [1.75, 1.5], [2.0, 2.2], [1.85, 3.0], [1.25, 3.8], [0.72, 4.4], [0.62, 4.8]], L2 ? 8 : 16);
    g.tex(TEX.ASHLAR, stone); g.cyl(0, top + 5.4, 0, 0.55, 0.55, 1.3, 8); g.color([0.30, 0.31, 0.32]).mat(0.42, 0.85); g.lathe(0, top + 6.7, 0, [[0.8, 0], [0.62, 0.35], [0.72, 0.8], [0.5, 1.3], [0.12, 1.9], [0.05, 4.2]], L2 ? 6 : 12); tip(top + 10.8);
  } else {
    // campanile de fer forgé au-dessus d'un toit de tuiles à faible pente
    pyr(top, tw * 0.80, 1.3, 4, () => g.tex(TEX.CANAL, [0.38, 0.365, 0.35])); M.iron(g); const y = top + 0.7, R = 1.05;
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, pts = []; for (let j = 0; j <= 6; j++) { const t = j / 6, r = t < 0.5 ? R : R * Math.cos((t - 0.5) * Math.PI); pts.push([Math.cos(a) * r, y + t * 3.6, Math.sin(a) * r]); } g.tube(pts, 0.035, 4, false); }
    for (const h of [0.6, 1.2, 1.8]) { const pts = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * 6.2832; pts.push([Math.cos(a) * R, y + h, Math.sin(a) * R]); } g.tube(pts, 0.028, 4, false); }
    g.color([0.30, 0.22, 0.08]).mat(0.35, 1); g.lathe(0, y + 0.9, 0, [[0.62, 0], [0.5, 0.12], [0.38, 0.6], [0.26, 0.85], [0.05, 0.95]], 12); tip(y + 3.7);
  }
  g.pop();
}

/** Ornements de la mairie par-dessus une maison (js/build-house.js) : fronton à horloge, inscription, drapeaux. sign : cellule d'atlas. */
export function townHall(g, D, sign) {
  if (g.lod === 2) return;
  const y = D.H + 0.02; g.tex(TEX.ASHLAR, [0.52, 0.48, 0.40]).masks(0.2, 0, 0.8);
  g.box(0, y - 0.2, -0.1, 3.4, 1.7, 0.5, 0.03); g.box(0, y + 1.5, -0.05, 3.8, 0.16, 0.7, 0.03, ''); g.push().move(0, y + 1.66, -0.35); g.extrude([[0.6, 0], [0.6, 0.02], [-0.05, 0.02]], -1.9, 1.9); g.tri3([-1.75, 0.02, 0.55], [1.75, 0.02, 0.55], [0, 0.85, 0.55]); g.quad([1.75, 0.02, 0.55], [1.75, 0.02, 0], [0, 0.85, 0], [0, 0.85, 0.55]); g.quad([-1.75, 0.02, 0], [-1.75, 0.02, 0.55], [0, 0.85, 0.55], [0, 0.85, 0]); g.pop(); g.masks();
  g.color([0.64, 0.63, 0.58]).mat(0.4); g.push().move(0, y + 0.72, 0.15).tilt(Math.PI / 2); g.cyl(0, 0, 0, 0.52, 0.52, 0.05, 20); g.pop(); M.iron(g); g.bar([0, y + 0.72, 0.215], [0.2, y + 0.9, 0.215], 0.02); g.bar([0, y + 0.72, 0.22], [-0.05, y + 1.1, 0.22], 0.014);
  if (sign) g.sign(sign, [-1.9, D.base + 2.42, 0.06], [1.9, D.base + 2.42, 0.06], [-1.9, D.base + 2.42 + 3.8 / sign.ratio, 0.06]);
  // drapeaux tricolores en berne de façade
  for (const s of [-1, 0, 1]) { const x = s * 0.35, b = [x, D.base + 2.9, 0.06], e = [x + s * 0.55, D.base + 4.5, 0.95]; M.white(g); g.bar(b, e, 0.02, 6); flagCloth(g, e, [0.22 * s, -0.95, 0.12], [s * 0.3 + 0.03, -0.35, -0.75], [[0.02, 0.035, 0.20], [0.68, 0.68, 0.66], [0.55, 0.02, 0.03]]); }
}

/** Drapeau en bandes : accroché en a, bandes empilées le long de v, battant le long de u ; ondule au vent (KINDS.CLOTH). */
export function flagCloth(g, a, u, v, bands) {
  const n = bands.length, m = g.lod === 0 ? 4 : 1, P = (s, t) => [a[0] + v[0] * s + u[0] * t, a[1] + v[1] * s + u[1] * t, a[2] + v[2] * s + u[2] * t];
  for (let k = 0; k < n; k++) for (let j = 0; j < m; j++) { g.color(bands[k]).mat(0.75, 0, -1, KINDS.CLOTH); cloth(g, [P(k / n, j / m), P((k + 1) / n, j / m), P((k + 1) / n, (j + 1) / m), P(k / n, (j + 1) / m)], [j / m, j / m, (j + 1) / m, (j + 1) / m]); }
  g.masks();
}

/** Quadrilatère de toile à deux faces ; sway : souplesse (0 : attaché, 1 : libre) de chaque coin. L'envers a la même normale : il ondule avec l'endroit. */
export function cloth(g, q, sway) {
  const e = [0, 1, 2].map((c) => q[1][c] - q[0][c]), f = [0, 1, 2].map((c) => q[3][c] - q[0][c]), N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  const id = q.map((p, k) => { g.masks(sway[k]); return g.v(...p, ...N, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0); });
  g.face(id[0], id[1], id[2], id[3]); g.face(id[3], id[2], id[1], id[0]);
}
