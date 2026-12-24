/* Virtual Ride 3D Réaliste — ouvrages en ligne posés le long de la route (outil de spline : un profil balayé sur le tracé) : glissières,
   parapets et ponts, trottoirs, murets de pierre sèche, haies taillées, clôtures de bois ou de fil, lignes électriques. Les fonctions
   écrivent dans un Geo (js/build-kit.js) au niveau de détail g.lod ; S est le Site de js/village-plan.js (tracé et sol). */
import { TEX } from './build-textures.js';
import { M, rng, hash2 } from './build-kit.js';

/**
 * Balaye un profil [[lat, y], …] (m ; lat vers l'extérieur, y au-dessus de la base) de s0 à s1, du côté side (±1). base(p) : altitude de
 * référence d'un point { s, x, y, z } (défaut : la chaussée). Normales du profil, lissées sous 50°. Le profil tourne dehors → dessus → route.
 */
export function sweep(g, S, side, lat, prof, s0, s1, step, base, masks) {
  const n = Math.max(1, Math.round((s1 - s0) / step)), m = prof.length, N = [], ids = [];
  for (let j = 0; j < m - 1; j++) { const a = prof[j], b = prof[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; N.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l]); }
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, p = S.at(s, side * lat), y = base ? base(p) : p.y; let v = 0;
    for (let j = 0; j < m - 1; j++) {
      const nr = (o) => (o && o[0] * N[j][0] + o[1] * N[j][1] > 0.64 ? [o[0] + N[j][0], o[1] + N[j][1]] : N[j]), na = nr(N[j - 1]), nb = nr(N[j + 1]);
      for (const [q, nn, vv, e] of [[prof[j], na, v, 0], [prof[j + 1], nb, v + N[j][2], 1]]) {
        if (masks) g.masks(...masks(j + e, m));
        ids.push(g.v(p.x - p.nx * q[0], y + q[1], p.z - p.nz * q[0], -p.nx * nn[0], nn[1], -p.nz * nn[0], s, vv));
      }
      v += N[j][2];
    }
  }
  const k = (m - 1) * 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = ids[i * k + j * 2], b = ids[i * k + j * 2 + 1], c = ids[(i + 1) * k + j * 2 + 1], d = ids[(i + 1) * k + j * 2]; g._oriented(a, b, c, d); }
  if (masks) g.masks();
}

/** Pose le repère local au point p : x le long de la route, z vers la route. */
export const stand = (g, p, y = p.y) => g.push().place(p.x, y, p.z, p.nx, p.nz);

/**
 * Soubassement d'une glissière : là où l'accotement tombe à pic, un mur de soutènement en pierre, coiffé d'une longrine, descend jusqu'au
 * sol et porte les poteaux. [lat0, lat1] : épaisseur du mur depuis l'axe.
 */
function footing(g, S, side, lat0, lat1, s0, s1) {
  const n = Math.max(1, Math.round((s1 - s0) / 2)), P = []; let any = false;
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, p = S.at(s, side * lat1), low = Math.min(S.ground(p.x, p.z), S.ground(p.x - p.nx * 0.5, p.z - p.nz * 0.5)), q = S.at(s, side * lat0);
    P.push({ s, p, q, low, gap: p.y - low }); if (p.y - low > 0.45) any = true;
  }
  if (!any) return;
  const T = 0.02, B = 0.24;      // dessus de la longrine et son épaisseur (m)
  const face = (a, b, ya, yb, za, zb, k) => { const i0 = g.nv; g.v(a.x, ya, a.z, k * -a.nx, 0, k * -a.nz, a.s, ya - a.y); g.v(b.x, yb, b.z, k * -b.nx, 0, k * -b.nz, b.s, yb - b.y); g.v(b.x, zb, b.z, k * -b.nx, 0, k * -b.nz, b.s, zb - b.y); g.v(a.x, za, a.z, k * -a.nx, 0, k * -a.nz, a.s, za - a.y); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3); };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[i + 1]; let near = 0; for (let k = Math.max(0, i - 3); k <= Math.min(n, i + 4); k++) near = Math.max(near, P[k].gap);
    if (near <= 0.45) continue;      // la longrine déborde un peu de chaque côté du vide : elle reste d'un seul tenant
    g.tex(TEX.RUBBLE, [0.40, 0.375, 0.33]).masks(0.45, 0.1, 0.5, 0.35); face(a.p, b.p, a.p.y - B, b.p.y - B, Math.min(a.low, a.p.y - B) - 0.8, Math.min(b.low, b.p.y - B) - 0.8, 1);
    M.granite(g, 1.05); g.masks(0.25, 0, 0.8, 0.3); face(a.p, b.p, a.p.y + T, b.p.y + T, a.p.y - B, b.p.y - B, 1);
    const i0 = g.nv; for (const [r, v] of [[a.q, 0], [b.q, 0], [b.p, 0.5], [a.p, 0.5]]) g.v(r.x, r.y + T, r.z, 0, 1, 0, r.s, v); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3);
    face(a.q, b.q, a.q.y + T, b.q.y + T, a.q.y - B, b.q.y - B, -1);
  }
  g.masks();
}

/** Glissière métallique : lisse à double onde, poteaux et écarteurs, sur un soubassement là où l'accotement tombe. */
export function rail(g, S, side, s0, s1) {
  const L0 = g.lod === 0, W = L0 ? [[0, 0.44], [-0.02, 0.47], [-0.075, 0.51], [-0.075, 0.545], [-0.01, 0.585], [-0.01, 0.615], [-0.075, 0.655], [-0.075, 0.69], [-0.02, 0.73], [0, 0.76]] : [[0, 0.44], [-0.07, 0.53], [-0.01, 0.6], [-0.07, 0.68], [0, 0.76]];
  const lat = S.half + 0.75;
  footing(g, S, side, lat - 0.12, lat + 0.42, s0, s1);
  M.galva(g).masks(0.18, 0, 0.35); sweep(g, S, side, lat, W.slice().reverse(), s0, s1, L0 ? 2 : 4);
  M.galva(g, 0.7).masks(0.4); if (L0) sweep(g, S, side, lat + 0.004, W, s0, s1, 4);
  for (let s = Math.ceil(s0 / 4) * 4; s < s1; s += 4) {
    const p = S.at(s, side * (lat + 0.13)); stand(g, p); M.galva(g, 0.75); g.box(0, -0.7, 0, 0.06, 1.44, 0.1, 0, 'b'); if (L0) { g.box(0, 0.5, 0.08, 0.09, 0.2, 0.08, 0.006, ''); g.color([0.5, 0.06, 0.02]).mat(0.3); if (s % 12 === 0) g.box(0, 0.575, 0.212, 0.05, 0.05, 0.012); } g.pop();
  }
  g.masks();
}

const STONE = [0.42, 0.385, 0.32];
/** Pont de pierre : parapets à couronnement, bandeau, tablier et piles à avant-becs jusqu'au sol, arcs entre les piles. */
export function bridge(g, S, s0, s1) {
  const h = S.half + 0.02, st = (k = 1) => g.tex(TEX.ASHLAR, STONE, k), step = g.lod === 0 ? 2 : 6, L = s1 - s0;
  for (const side of [-1, 1]) {
    st().masks(0.2, 0.15, 0.5, 0.35); sweep(g, S, side, h, [[0.46, -1.5], [0.46, 0.92], [0.0, 0.92], [0.0, -0.1]], s0, s1, step, null, (j) => [j === 0 ? 0.8 : 0.25, 0, 0.5, j === 1 || j === 2 ? 0.4 : 0.15]);
    M.granite(g, 1.05); g.masks(0.25, 0, 0.8, 0.45); sweep(g, S, side, h, [[0.52, 0.90], [0.52, 1.02], [0.46, 1.06], [0.02, 1.06], [-0.05, 1.02], [-0.05, 0.90]], s0, s1, step);
    sweep(g, S, side, h, [[0.46, -0.32], [0.62, -0.28], [0.62, -0.10], [0.46, -0.02]], s0, s1, step); g.masks();
    for (const s of [s0, s1]) { const p = S.at(s, side * (h + 0.23)); stand(g, p); st(1.05); g.masks(0.4, 0, 0.8, 0.4); g.box(0, -1.2, 0, 0.8, 2.45, 0.72, 0.03); M.granite(g); g.box(0, 1.25, 0, 0.92, 0.14, 0.84, 0.03, ''); g.masks(); g.pop(); }
  }
  // sous-face du tablier
  st(0.7); for (let s = s0; s < s1 - 0.1; s += step) { const a = S.at(s, -h - 0.46), b = S.at(s, h + 0.46), e = Math.min(s1, s + step), c = S.at(e, h + 0.46), d = S.at(e, -h - 0.46); g.quad([a.x, a.y - 1.45, a.z], [d.x, d.y - 1.45, d.z], [c.x, c.y - 1.45, c.z], [b.x, b.y - 1.45, b.z]); }
  // arches : tympans pleins au-dessus de l'arc, piles
  const span = Math.max(1, Math.round(L / 13)), w = L / span;
  for (let k = 0; k < span; k++) {
    const a = s0 + k * w, pw = 0.8, r = w / 2 - pw, mid = S.at(a + w / 2, 0), low = S.ground(mid.x, mid.z), rise = Math.max(1.2, Math.min(r, mid.y - 1.6 - low - 0.6)), n = g.lod === 0 ? 14 : 6, spr = -1.9 - rise;
    const Y = (u) => spr + rise * Math.sqrt(Math.max(0, 1 - u * u));
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
      const u0 = -1 + 2 * i / n, u1 = -1 + 2 * (i + 1) / n, p = S.at(a + w / 2 + u0 * r, side * (h + 0.44)), q = S.at(a + w / 2 + u1 * r, side * (h + 0.44)); st().masks(0.35, 0.3, 0.3, 0.3);
      const A = [p.x, p.y + Y(u0), p.z], B = [q.x, q.y + Y(u1), q.z], C = [q.x, q.y - 1.4, q.z], D = [p.x, p.y - 1.4, p.z]; const i0 = g.nv; for (const v of [A, B, C, D]) g.v(...v, -p.nx, 0, -p.nz, v === A || v === D ? u0 * r : u1 * r, v[1] - p.y); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3);
      if (side > 0) { const p2 = S.at(a + w / 2 + u0 * r, -(h + 0.44)), q2 = S.at(a + w / 2 + u1 * r, -(h + 0.44)), j0 = g.nv, nx = -(u0 + u1) / 2; st(0.8); for (const [v, uu, vv] of [[A, u0 * r, 0], [B, u1 * r, 0], [[q2.x, q2.y + Y(u1), q2.z], u1 * r, 2 * h], [[p2.x, p2.y + Y(u0), p2.z], u0 * r, 2 * h]]) g.v(...v, p.tx * nx, -0.6, p.tz * nx, uu, vv); g._oriented(j0, j0 + 1, j0 + 2, j0 + 3); }
    }
    for (const s of k === span - 1 ? [a, a + w] : [a]) { const p = S.at(s, 0), gy = S.ground(p.x, p.z), H = p.y - 1.4 - gy + 2; if (H < 0.5) continue; stand(g, p, gy - 2); st(0.95); g.masks(0.6, 0.3, 0.6, 0.5); g.box(0, 0, 0, pw * 2, H, 2 * h + 0.88, 0.04, 'b'); g.box(0, 0, 0, pw * 2 + 0.5, Math.max(0.6, H * 0.35), 2 * h + 1.5, 0.06, 'b'); g.masks(); g.pop(); }
  }
}

/** Trottoir : bordure de granit et dalles, du bord de la chaussée jusqu'aux façades (lat1 ≥ 0 : largeur). */
export function pavement(g, S, side, s0, s1, lat1, top = 0.12) {
  const step = g.lod === 0 ? 3 : g.lod === 1 ? 8 : 20, y = (p) => p.y, half = S.halfAt((s0 + s1) / 2) + 0.28;
  if (g.lod < 2) { M.granite(g, 1.05); g.masks(0.35, 0, 0.8); sweep(g, S, side, half, [[0.18, top], [0.03, top], [0, top - 0.03], [0, -0.35]], s0, s1, step, y); }
  g.tex(TEX.PAVERS, [0.34, 0.325, 0.30]).masks(0.22); sweep(g, S, side, half + 0.18, [[lat1 - half - 0.18, top], [0, top]], s0, s1, step, y);
  // bout du trottoir et fond : fermés vers le terrain
  if (g.lod < 2) { M.granite(g, 0.8); sweep(g, S, side, lat1, [[0, -0.6], [0, top]], s0, s1, step, y); } g.masks();
  for (const s of [s0, s1]) { const a = S.at(s, side * half), b = S.at(s, side * lat1), i0 = g.nv, k = s === s0 ? -1 : 1; for (const [q, yy] of [[a, -0.35], [b, -0.35], [b, top], [a, top]]) g.v(q.x, q.y + yy, q.z, k * a.tx, 0, k * a.tz, 0, yy); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3); }
}

/** Muret de pierre sèche coiffé de pierres dressées. h : hauteur ; le mur suit le sol. */
export function dryWall(g, S, side, lat, s0, s1, h, seed) {
  const gy = (p) => S.ground(p.x, p.z), L0 = g.lod === 0;
  g.tex(TEX.DRYSTONE, [0.36, 0.345, 0.31]);
  sweep(g, S, side, lat, [[0.27, -0.7], [0.21, h], [-0.21, h], [-0.27, -0.7]], s0, s1, L0 ? 2 : 6, gy, (j) => [j === 0 || j === 3 ? 0.7 : 0.1, 0, 0.3, j === 1 || j === 2 ? 0.75 : 0.35]);
  if (L0) { const rnd = rng(seed); for (let s = s0 + 0.1; s < s1;) { const w = 0.16 + rnd() * 0.24, p = S.at(s + w / 2, side * lat); stand(g, p, gy(p)); g.move(0, h - 0.06, 0, (rnd() - 0.5) * 0.2).roll((rnd() - 0.5) * 0.25); g.tex(TEX.GRANITE, [0.36, 0.345, 0.31], 0.7 + rnd() * 0.6).masks(0.15, 0, 0.8, 0.4 + rnd() * 0.5); g.box(0, 0, 0, w * 0.96, 0.14 + rnd() * 0.13, 0.38 + rnd() * 0.1, 0.03); g.pop(); s += w; } }
  // bouts maçonnés
  for (const s of [s0, s1]) { const p = S.at(s, side * lat); stand(g, p, gy(p)); g.tex(TEX.RUBBLE, [0.36, 0.345, 0.31]).masks(0.5, 0, 0.7, 0.5); g.box(0, -0.6, 0, 0.44, h + 0.72, 0.52, 0.03); g.pop(); }
  g.masks();
}

/** Haie taillée : masse sombre et feuilles en surface. */
export function hedge(g, S, side, lat, s0, s1, h, seed) {
  const gy = (p) => S.ground(p.x, p.z), rnd = rng(seed);
  g.color([0.022, 0.042, 0.012]).mat(0.95); sweep(g, S, side, lat, [[0.33, -0.2], [0.33, h - 0.1], [0.2, h], [-0.2, h], [-0.33, h - 0.1], [-0.33, -0.2]], s0, s1, 3, gy);
  if (g.lod < 2) for (let s = s0 + 0.25; s < s1; s += 0.5) { const p = S.at(s, side * lat); stand(g, p, gy(p)); g.clump(rnd, 0, h * 0.5, 0, 0.42, h * 0.62, 0.44, 34, 0.13, [[0.05, 0.095, 0.025]]); g.pop(); }
}

/** Clôture : 'picket' (palis de jardin), 'rail' (lisses de bois), 'wire' (piquets et fils). skip(s) : passage libre. */
export function fence(g, S, side, lat, s0, s1, kind, seed) {
  const sp = kind === 'wire' ? 3.2 : kind === 'rail' ? 2.6 : 2, n = Math.max(1, Math.round((s1 - s0) / sp)), rnd = rng(seed), L0 = g.lod === 0; let prev = null;
  for (let k = 0; k <= n; k++) {
    const s = s0 + (s1 - s0) * k / n, p = S.at(s, side * lat), y = S.ground(p.x, p.z), lean = (rnd() - 0.5) * (kind === 'picket' ? 0.02 : 0.14), dh = rnd() * 0.12;
    stand(g, p, y); g.roll(lean);
    if (kind === 'picket') { M.white(g, 0.85); g.masks(0.4, 0, 0.3); g.box(0, -0.3, 0, 0.09, 1.35, 0.09, 0.01); } else { M.greywood(g, 0.8 + rnd() * 0.4); g.masks(0.5, 0, 0.4, 0.35); g.cyl(0, -0.5, 0, 0.055, 0.05, (kind === 'rail' ? 1.6 : 1.55) + dh, 7); }
    g.masks(); g.pop();
    if (prev) {
      const dx = p.x - prev.p.x, dz = p.z - prev.p.z, len = Math.hypot(dx, dz), at = (h, off = 0) => [[prev.p.x + prev.p.nx * off, prev.y + h, prev.p.z + prev.p.nz * off], [p.x + p.nx * off, y + h, p.z + p.nz * off]];
      if (kind === 'wire') { g.color([0.30, 0.30, 0.30]); for (const h of L0 ? [0.35, 0.65, 0.95] : [0.95, 0.5]) g.wire(...at(h, 0.055), 0.02 + rnd() * 0.03, 0.0022, L0 ? 4 : 2); }
      else if (kind === 'rail') for (const h of [0.45, 0.92]) { M.greywood(g, 0.7 + rnd() * 0.5); const q = at(h + (rnd() - 0.5) * 0.06, 0.07); if (hash2(seed + k, h * 100) > 0.05) g.bar(q[0], q[1], 0.045, 5); else g.bar(q[0], [q[1][0], q[1][1] - h * 0.9, q[1][2]], 0.045, 5); }
      else {
        M.white(g, 0.85); g.masks(0.25, 0, 0.3); for (const h of [0.25, 0.8]) g.bar(...at(h, 0.02), 0.028, 4);
        const m = Math.round(len / (L0 ? 0.13 : 0.4)); for (let j = 1; j < m; j++) { const t = j / m; g.push().place(prev.p.x + dx * t, prev.y + (y - prev.y) * t, prev.p.z + dz * t, p.nx, p.nz); g.box(0, 0.08, 0.05, L0 ? 0.075 : 0.2, 0.95, 0.02, 0); g.pop(); } g.masks();
      }
    }
    prev = { p, y };
  }
}

/** Ligne électrique : poteaux de bois à console et trois fils ; pts : [{ s, x, y, z, nx, nz }], y : pied. */
export function powerLine(g, pts, seed) {
  const H = 8.2;
  pts.forEach((p, k) => {
    if (!p.draw) return;
    const r = hash2(seed, k + Math.round(p.s)); stand(g, p); g.roll((r - 0.5) * 0.04);
    M.greywood(g, 0.75); g.masks(0.4, 0.3, 0.3, 0.15); g.cyl(0, -1, 0, 0.15, 0.10, H + 1.4, 9); g.masks(); M.galva(g, 0.7); g.box(0, H - 0.05, 0, 0.09, 0.09, 1.5, 0.01, '');
    for (const z of [-0.65, 0, 0.65]) { g.color([0.30, 0.17, 0.10]).mat(0.15); g.lathe(0, H + 0.04 + (z ? 0 : 0.35), z, [[0.03, 0], [0.055, 0.05], [0.035, 0.09], [0.055, 0.13], [0.02, 0.18]], 8); }
    if (r > 0.86 && g.lod === 0) { M.galva(g, 0.8); g.cyl(0.32, H - 1.7, 0, 0.24, 0.24, 0.75, 12, 'tb'); g.box(0.1, H - 1.5, 0, 0.3, 0.06, 0.1); } g.pop();
    if (g.lod === 0) { M.white(g, 0.8); stand(g, p); g.box(0, 2.1, 0.145, 0.11, 0.15, 0.01, 0); g.pop(); }
    const q = pts[k + 1]; if (!q || !p.link) return;
    g.color([0.05, 0.05, 0.05]); for (const z of [-0.65, 0, 0.65]) { const y = H + 0.2 + (z ? 0 : 0.35); g.wire([p.x + p.nx * z, p.y + y, p.z + p.nz * z], [q.x + q.nx * z, q.y + y, q.z + q.nz * z], 0.55 + r * 0.2, 0.007, 12); }
  });
}
