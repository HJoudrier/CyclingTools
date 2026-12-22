/* Virtual Ride 3D Réaliste — construction des villages d'après leur plan (js/village-plan.js) : le partitionnement en îlots pour le flux
   (js/build-stream.js), le bloc fusionné du village lointain, les trottoirs, la place, les guirlandes et les murets des jardins. */
import { house } from './build-house.js';
import { church, townHall, cloth } from './build-church.js';
import { KINDS, M, rng } from './build-kit.js';
import { pavement, dryWall, hedge, fence, sweep } from './build-lines.js';
import { TEX } from './build-textures.js';

const BUNT = [[0.58, 0.05, 0.05], [0.62, 0.60, 0.55], [0.05, 0.15, 0.42], [0.62, 0.42, 0.04], [0.06, 0.30, 0.13]];

const at = (g, l, f) => { g.push().place(l.x, l.y, l.z, l.nx, l.nz); f(g); g.pop(); };

// pose de la maison, et de ce que la mairie porte en plus
function lotPart(l, A) {
  return (g) => at(g, l, () => { house(g, l); if (l.type === 'mairie') townHall(g, l.design, A.mairie); });
}

// place : dallage entre la rue et l'église
function square(g, S, q) {
  const n = g.lod === 0 ? 10 : g.lod === 1 ? 4 : 2;
  g.tex(TEX.PAVERS, [0.38, 0.36, 0.32]).masks(0.15);
  for (let k = 0; k < n; k++) {
    const a = q.s0 + (q.s1 - q.s0) * k / n, b = q.s0 + (q.s1 - q.s0) * (k + 1) / n, P = (s, lat) => { const p = S.at(s, q.side * lat); return [p.x, p.y + 0.12, p.z]; };
    const A = P(a, q.lat0), B = P(b, q.lat0), C = P(b, q.lat1), D = P(a, q.lat1), i0 = g.nv; [[A, a, 0], [B, b, 0], [C, b, q.lat1 - q.lat0], [D, a, q.lat1 - q.lat0]].forEach(([p, u, v]) => g.v(...p, 0, 1, 0, u, v)); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3);
  }
  if (g.lod < 2) { M.granite(g, 0.8); sweep(g, S, q.side, q.lat1, [[0, -0.7], [0, 0.12]], q.s0, q.s1, 4, (p) => p.y); for (const s of [q.s0, q.s1]) { const a = S.at(s, q.side * q.lat0), b = S.at(s, q.side * q.lat1), k = s === q.s0 ? -1 : 1, i0 = g.nv; for (const [p, y] of [[a, -0.7], [b, -0.7], [b, 0.12], [a, 0.12]]) g.v(p.x, p.y + y, p.z, k * a.tx, 0, k * a.tz, 0, y); g._oriented(i0, i0 + 1, i0 + 2, i0 + 3); } }
  g.masks();
}

// guirlande de fanions d'une façade à l'autre
function garland(g, G) {
  const { a, b } = G, rnd = rng(G.seed), L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(L / (g.lod === 0 ? 0.42 : 0.9)), sag = 0.45;
  g.color([0.4, 0.4, 0.38]); g.wire(a, b, sag, 0.004, 10);
  const P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t], w = g.lod === 0 ? 0.13 : 0.28, ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
  for (let k = 1; k < n; k++) { const p = P(k / n); g.color(BUNT[Math.floor(rnd() * 5)]).mat(0.8, 0, -1, KINDS.CLOTH); const q = [p[0], p[1] - 0.3, p[2]]; cloth(g, [q, q, [p[0] + ux * w, p[1], p[2] + uz * w], [p[0] - ux * w, p[1], p[2] - uz * w]], [0.8, 0.8, 0, 0]); }
  g.masks();
}

/** Ajoute un village au flux (stream) et son mobilier au lot (batch). A : cellules des panneaux. */
export function buildVillage(stream, batch, S, P, A) {
  const mid = S.at((P.s0 + P.s1) / 2, 0), R = (P.s1 - P.s0) / 2 + 45, ref = { x: mid.x, z: mid.z, r: R }, far = 430;
  for (const l of P.lots) { if (l.shop) l.shop.sign = A.shop(l.shop.text); if (l.number) l.number = A.number((l.number * 2 - (l.side > 0 ? 1 : 0)) % 48 + 1); }
  const bins = new Map(), bin = (key, x, y, z, r) => { let b = bins.get(key); if (!b) bins.set(key, b = { pts: [], parts: [] }); b.pts.push([x, y, z, r]); return b.parts; };
  for (const l of P.lots) bin((l.back ? 'b' : 'r') + l.side + ':' + Math.floor((l.s - P.s0) / (l.back ? 70 : 34)), l.x - l.nx * l.d / 2, l.y, l.z - l.nz * l.d / 2, Math.hypot(l.w, l.d) / 2 + 2).push(lotPart(l, A));
  // la rue : trottoirs, murets, guirlandes, par tronçons de 60 m
  for (let s = P.s0; s < P.s1; s += 60) {
    const e = Math.min(P.s1, s + 60), p = S.at((s + e) / 2, 0), parts = bin('s' + s, p.x, p.y, p.z, 40), a = Math.max(s, P.core[0]), b = Math.min(e, P.core[1]);
    if (b > a + 1) for (const side of [-1, 1]) parts.push((g) => pavement(g, S, side, a, b, S.half + (side === P.square.side && b > P.square.s0 && a < P.square.s1 ? 2.3 : 2.6)));
    for (const w of P.walls) if (w.s0 >= s && w.s0 < e) for (const [u, v] of [[w.s0, Math.min(w.gate[0], w.s1)], [Math.max(w.gate[1], w.s0), w.s1]]) if (v - u > 1.2) parts.push((g) => { const sd = Math.floor(u * 100); if (w.kind === 'stone') dryWall(g, S, w.side, w.lat, u, v, w.h, sd); else if (w.kind === 'hedge') hedge(g, S, w.side, w.lat, u, v, w.h, sd); else fence(g, S, w.side, w.lat, u, v, 'picket', sd); });
    for (const G of P.garlands) { const c = S.route.nearest(G.a[0], G.a[2], 30, {}); const gs = c.i * S.route.spacing; if (gs >= s && gs < e) parts.push((g) => garland(g, G)); }
  }
  const c = P.church, board = A.board;
  bin('church', c.x - c.nx * 11, c.y, c.z - c.nz * 11, 22).push((g) => at(g, c, () => church(g, c, board)), (g) => square(g, S, P.square));
  for (const b of bins.values()) {
    let x = 0, y = 0, z = 0; for (const p of b.pts) { x += p[0] / b.pts.length; y += p[1] / b.pts.length; z += p[2] / b.pts.length; }
    stream.add({ x, y, z, r: Math.max(...b.pts.map((p) => Math.hypot(p[0] - x, p[2] - z) + p[3])), parts: b.parts, near: 55, far, ref });
  }
  // village lointain : un seul maillage
  stream.add({ x: mid.x, y: mid.y, z: mid.z, r: R, level: 2, min: far, far: 9000, parts: [...P.lots.map((l) => lotPart(l, A)), (g) => at(g, c, () => church(g, c)), (g) => square(g, S, P.square)] });
  for (const p of P.props) batch.add(p);
}
