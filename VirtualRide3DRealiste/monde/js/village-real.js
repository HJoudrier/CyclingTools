/* Virtual Ride 3D Réaliste — les villes et villages réels d'un parcours relevé (Commun/js/monde/reel.js) : chaque bâtiment à sa place, avec
   son emprise, son orientation et son nombre d'étages. Les façades, que les relevés ne donnent pas, sont tirées de la graine de chacun dans les
   matières de la région (brique et tuile du Nord). Maisons, granges et mairies passent par js/build-house.js, les églises par js/build-church.js ;
   ici, les annexes, les hangars et les immeubles, plus le mobilier des rues traversées.
   Il y en a des dizaines de milliers : un quartier (128 m) n'entre dans le flux (js/build-stream.js) qu'à l'approche, et en ressort. */
import { KINDS, M, rng, pick, hash2 } from './build-kit.js';
import { TEX } from './build-textures.js';
import { house, designHouse, gableRoof, glass, chimneyTops, FLOOR } from './build-house.js';
import { church, townHall } from './build-church.js';
import { pavement, dryWall, hedge, fence } from './build-lines.js';
import { SHOPS, litWindows, garden } from './village-plan.js';
import * as THREE from 'three';

const GROUP = 128, FAR = 300, HORIZON = 2600;       // m : quartier, passage au bloc lointain, portée des blocs lointains
const BRICK = [[0.38, 0.34, 0.33], [0.42, 0.33, 0.30], [0.34, 0.28, 0.27], [0.44, 0.38, 0.33]];
const PLASTER = [[0.62, 0.59, 0.53], [0.58, 0.55, 0.50], [0.64, 0.60, 0.50], [0.54, 0.48, 0.40], [0.66, 0.65, 0.62]];
const TILE = [0.29, 0.175, 0.14];
const CLAD = [[0.42, 0.44, 0.45], [0.55, 0.55, 0.52], [0.20, 0.29, 0.34], [0.24, 0.31, 0.22], [0.50, 0.45, 0.35], [0.32, 0.13, 0.10]];
const seedOf = (b) => (Math.imul(Math.round(b.x * 2), 2654435761) ^ Math.imul(Math.round(b.z * 2), 0x5F356495)) >>> 0;

/** Dessin d'une maison du Nord sur une emprise relevée : brique, tuile ou ardoise, faîtage selon les proportions. */
export function northHouse(lot) {
  const D = designHouse(lot), rnd = rng(lot.seed ^ 0x51ed), { w, d } = lot, mairie = lot.type === 'mairie';
  if (!mairie) {
    const r = rnd();
    if (r < 0.70 || lot.type === 'barn') { D.wallTex = D.lowTex = TEX.BRICK; D.wall = D.low = pick(rnd, BRICK); D.brick = true; } else { D.wallTex = D.lowTex = TEX.PLASTER; D.wall = D.low = pick(rnd, PLASTER); D.brick = false; }
    D.quoins = rnd() < 0.15; D.roof = rnd() < 0.62 ? 'tuile' : 'slate';
  }
  D.ridge = lot.party.l || lot.party.r || mairie || w >= d * 0.8 ? 'x' : 'z';
  const span = D.ridge === 'x' ? d : w; D.pitch = Math.min(D.pitch, 8.4 / span); D.rise = span / 2 * D.pitch;
  if (D.ridge === 'z' || D.pitch < 0.7 || span > 11 || w < 6) D.dormers = 0;
  if (w < 6.5) D.dormers = Math.min(1, D.dormers);
  if (!mairie) { D.cols = Math.max(1, Math.round(w / 2.75)); if (D.doorCol >= D.cols) D.doorCol = 0; if (D.cols === 1 && !lot.back) D.doorCol = rnd() < 0.5 ? 0 : -1; }
  D.vine = D.vine && rnd() < 0.4; D.top = D.H + D.rise + 0.15;
  return D;
}

/** Ce qu'il faut pour bâtir b : le terrain du kit (pied de façade, sol, fondations). S : Site (js/village-plan.js). quick : au
 *  chargement, pour une façade sur rue ; l'altitude est celle de la route, sans lire le sol (coûteux par milliers), et rien n'est gardé. */
export function lotOf(b, S, K, quick = false) {
  if (b.lot) return b.lot;
  let { nx, nz, w, d } = b;
  if (b.kind === K.EGLISE && w > d) { [nx, nz, w, d] = [nz, -nx, d, w]; }
  if (b.kind === K.EGLISE && nx > 0) { nx = -nx; nz = -nz; }          // le chœur à l'est
  let lo = 1e9, hi = -1e9;
  if (quick) lo = hi = S.route.y[b.ri] - 0.12;
  else for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) { const h = S.ground(b.x + nz * i * w / 2 + nx * j * d / 2, b.z - nx * i * w / 2 + nz * j * d / 2); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  let y = Math.min(hi, lo + 2.2);
  if (b.ri >= 0 && b.rd < 9) y = Math.max(y, S.route.y[b.ri] + 0.12);
  const seed = seedOf(b), x = b.x + nx * d / 2, z = b.z + nz * d / 2, front = b.ri >= 0 && b.rd < 16, h2 = hash2(seed, 3);
  const type = b.kind === K.MAIRIE && w >= 9 ? 'mairie' : b.kind === K.GRANGE && w >= 6 ? 'barn' : 'house';
  const lot = { type, x, y: y + 0.02, z, nx, nz, w, d, floors: Math.max(1, b.floors), style: 'nord', seed, party: { l: !!(b.party & 1), r: !!(b.party & 2) }, under: y - lo + 0.8, back: !front, side: b.side, doorDrop: quick ? 0.12 : y - S.ground(x + nx * 0.5, z + nz * 0.5), h: b.h };
  if (!quick) b.lot = lot;
  if (b.shop >= 0) { const s = SHOPS[b.shop === 1 ? 5 : b.shop]; lot.shop = { text: s.t, color: s.c, awning: h2 < 0.6 ? s.a : null, cafe: s.cafe, lit: h2 < 0.7 }; }
  else if (front && type === 'house' && w > 7.5 && h2 < 0.45) lot.garage = true;
  if (front && type === 'house') lot.number = 1 + (seed >>> 5) % 48;
  if (b.kind === K.MAISON || b.kind === K.GRANGE || b.kind === K.MAIRIE) lot.design = northHouse(lot);
  return lot;
}

// deux pans bas dans le repère du bâtiment (façade en z = 0, corps vers −z), le faîtage suit le grand côté
function lowRoof(g, w, d, H, p, paint, wall) {
  const x = w >= d, W = x ? w : d, P = x ? d : w, rise = P / 2 * p, e = 0.18, o = P / 2 + e, y0 = -e * p;
  g.push().move(0, H, -d / 2, x ? 0 : Math.PI / 2);
  wall(); for (const s of [1, -1]) { g.push(); if (s < 0) g.turn(Math.PI); g.tri3([W / 2, 0, P / 2], [W / 2, 0, -P / 2], [W / 2, rise, 0]); g.pop(); }
  paint(); for (const s of [1, -1]) { g.push(); if (s < 0) g.turn(Math.PI); g.quad([-W / 2 - e, y0, o], [W / 2 + e, y0, o], [W / 2 + e, rise, 0], [-W / 2 - e, rise, 0]); if (g.lod < 2) g.quad([W / 2 + e, y0 - 0.02, o], [-W / 2 - e, y0 - 0.02, o], [-W / 2 - e, rise - 0.02, 0], [W / 2 + e, rise - 0.02, 0]); g.pop(); }
  g.pop();
}
const walls4 = (g, w, d, y0, y1) => { for (const [x, z, a, l] of [[0, 0, 0, w], [w / 2, -d / 2, Math.PI / 2, d], [0, -d, Math.PI, w], [-w / 2, -d / 2, -Math.PI / 2, d]]) { g.push().move(x, 0, z, a); g.quad([-l / 2, y0, 0], [l / 2, y0, 0], [l / 2, y1, 0], [-l / 2, y1, 0]); g.pop(); } };

/** Annexe : remise, garage ou appentis en brique, enduit ou bois. */
function shed(g, l) {
  const rnd = rng(l.seed), { w, d } = l, r = rnd(), H = 2.2 + rnd() * 0.5, c = r < 0.6 ? pick(rnd, BRICK) : pick(rnd, PLASTER), wall = () => (r < 0.6 ? g.tex(TEX.BRICK, c) : r < 0.85 ? g.tex(TEX.PLASTER, c) : g.tex(TEX.BOARDS, [0.20, 0.15, 0.10])), tile = rnd() < 0.55, p = Math.min(0.55, 3.2 / Math.min(w, d));
  wall().masks(0.5, 0, 0.1, 0.2); walls4(g, w, d, -(l.under || 0.6), H); g.masks();
  lowRoof(g, w, d, H, p, () => (tile ? g.tex(TEX.CANAL, TILE) : g.tex(TEX.SLATE, [0.16, 0.165, 0.175])).masks(0, 0, 0, 0.3), wall); g.masks();
  if (g.lod < 2 && w > 1.6) { const dw = w > 3.2 ? 2.4 : 0.85; g.tex(TEX.BOARDS, rnd() < 0.5 ? [0.45, 0.45, 0.43] : [0.16, 0.10, 0.06]); g.quad([-dw / 2, 0, 0.03], [dw / 2, 0, 0.03], [dw / 2, 2.05, 0.03], [-dw / 2, 2.05, 0.03]); }
}

/** Hangar, atelier, halle : bardage sur soubassement, toit à faible pente, portails. */
function hangar(g, l) {
  const rnd = rng(l.seed), { w, d } = l, c = pick(rnd, CLAD), H = Math.min(12, l.h ? Math.max(3.5, l.h - 1) : 4.5 + rnd() * 2), clad = () => g.color(c, 1.1).mat(0.55, 0.25);
  g.tex(TEX.PLASTER, [0.42, 0.41, 0.39]).masks(0.6); walls4(g, w, d, -(l.under || 0.6), 0.9);
  clad().masks(0.15, 0.1); walls4(g, w, d, 0.9, H); lowRoof(g, w, d, H, Math.min(0.14, 6 / Math.min(w, d)), () => g.color([0.40, 0.41, 0.41], c[0] > 0.4 ? 0.9 : 1.1).mat(0.55, 0.35), clad); g.masks();
  if (g.lod === 2) return;
  // nervures du bardage de près, portails sur la façade
  if (g.lod === 0) for (const [x, z, a, len] of [[0, 0, 0, w], [w / 2, -d / 2, Math.PI / 2, d], [-w / 2, -d / 2, -Math.PI / 2, d]]) { g.push().move(x, 0, z, a); clad(); const n = Math.min(160, Math.floor(len / 0.5)); for (let k = 0; k < n; k++) g.box(-len / 2 + (k + 0.5) * len / n, 0.9, 0.015, 0.06, H - 0.9, 0.03, 0, 'bt'); g.pop(); }
  const n = Math.max(1, Math.min(6, Math.floor(w / 9))), dh = Math.min(4, H - 0.8);
  for (let k = 0; k < n; k++) { const x = -w / 2 + (k + 0.5) * w / n, dw = Math.min(3.8, w * 0.5) / 2; g.color([0.50, 0.51, 0.51], 0.7 + 0.5 * rnd()).mat(0.5, 0.2).masks(0.4); g.quad([x - dw, 0, 0.05], [x + dw, 0, 0.05], [x + dw, dh, 0.05], [x - dw, dh, 0.05]); if (g.lod === 0) { g.color([0.20, 0.20, 0.20]).mat(0.6); for (let y = 0.6; y < dh; y += 0.6) g.box(x, y, 0.055, dw * 2, 0.025, 0.012, 0, 'b'); } }
  g.masks();
}

/** Prisme sur un contour quelconque (points du monde) : immeuble, maison de forme irrégulière, école, usine. */
function block(g, b, l, K) {
  const rnd = rng(l.seed), P = b.pts || [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => [b.x + b.nz * i * b.hw + b.nx * j * b.hd, b.z - b.nx * i * b.hw + b.nz * j * b.hd]);
  const plant = b.kind === K.HANGAR, low = b.kind === K.ANNEXE, small = b.kind === K.MAISON || b.kind === K.GRANGE, floors = Math.max(1, b.floors), brick = rnd() < (small ? 0.72 : 0.5), c = plant ? pick(rnd, CLAD) : brick ? pick(rnd, BRICK) : pick(rnd, PLASTER);
  const H = plant ? (b.h || 5.5) : low ? 2.7 : Math.max(floors * FLOOR + 0.5, small ? 0 : b.h || 0), y = l.y, y0 = y - l.under;
  const wall = () => (plant ? g.color(c, 1.1).mat(0.55, 0.25) : g.tex(brick ? TEX.BRICK : TEX.PLASTER, c)), n = P.length;
  let area = 0; for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const Q = area > 0 ? P.slice().reverse() : P, tint = [0.60, 0.56, 0.48], shut = pick(rnd, [[0.55, 0.55, 0.52], [0.10, 0.16, 0.24], [0.08, 0.15, 0.11], [0.34, 0.05, 0.05]]);
  for (let i = 0; i < n; i++) {
    const p = Q[i], q = Q[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 0.05) continue;
    const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;                    // l'axe x du mur ; dehors est à droite de u vu d'en haut
    g.push().place((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2, -uz, ux);
    wall().masks(0.35, 0.05, 0.1, 0.1); g.quad([-len / 2, y0 - y, 0], [len / 2, y0 - y, 0], [len / 2, H, 0], [-len / 2, H, 0]); g.masks();
    if (!plant && !low && len > 2.4) {
      const m = Math.max(1, Math.round(len / (small ? 3 : 2.9))), sp = len / m, door = i === l.seed % n ? Math.floor(m / 2) : -1;
      for (let f = 0; f < floors; f++) for (let k = 0; k < m; k++) {
        const x = -len / 2 + sp * (k + 0.5), s = rnd(), yy = 0.35 + f * FLOOR + 0.9;
        if (small && s < 0.3) continue;
        if (!f && k === door) { if (g.lod < 2) { g.color([0.06, 0.07, 0.08]).mat(0.4); g.quad([x - 0.7, 0.05, 0.03], [x + 0.7, 0.05, 0.03], [x + 0.7, 2.3, 0.03], [x - 0.7, 2.3, 0.03]); } continue; }
        glass(g, tint, x, yy, 1.15, 1.35, 0.04, s, { kind: KINDS.GLASS_FAR, lit: s > 0.72 });
        if (g.lod === 0) { g.tex(TEX.GRANITE, [0.55, 0.53, 0.48]); g.box(x, yy - 0.09, 0.05, 1.35, 0.09, 0.14, 0.01, ''); if (small) for (const e of [-1, 1]) { g.tex(TEX.BOARDS, shut); g.box(x + e * 0.86, yy, 0.03, 0.5, 1.35, 0.04, 0, ''); } else { M.white(g, 0.8); g.box(x, yy, 0.05, 0.05, 1.35, 0.04, 0, ''); } }
      }
    }
    g.pop();
  }
  // toit : pans inclinés vers le centre pour un petit contour convexe, terrasse à acrotère sinon
  let cx = 0, cz = 0; for (const p of Q) { cx += p[0] / n; cz += p[1] / n; }
  let convex = true; for (let i = 0; i < n && convex; i++) { const a = Q[i], p = Q[(i + 1) % n], q = Q[(i + 2) % n]; if ((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0]) > 0.05) convex = false; }
  const T = y + H, tri3 = (a, p, q) => g.tri3(a, p, q);
  g.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  if (convex && (small || low) && b.r < 14) {
    const rise = Math.min(low ? 1.2 : 3.4, b.r * 0.6), tile = rnd() < 0.6, paint = () => (tile ? g.tex(TEX.CANAL, TILE) : g.tex(TEX.SLATE, [0.135, 0.145, 0.165]));
    paint(); for (let i = 0; i < n; i++) { const p = Q[i], q = Q[(i + 1) % n]; tri3([p[0], T, p[1]], [q[0], T, q[1]], [cx, T + rise, cz]); }
  } else {
    const A = 0.45, shape = Q.map((p) => new THREE.Vector2(p[0], p[1])); g.color(plant ? [0.40, 0.41, 0.41] : [0.27, 0.26, 0.25]).mat(0.85, 0);
    const ids = Q.map((p) => g.v(p[0], T, p[1], 0, 1, 0, p[0], p[1])); for (const t of THREE.ShapeUtils.triangulateShape(shape, [])) g._orientedTri(ids[t[0]], ids[t[1]], ids[t[2]]);
    if (!small && g.lod < 2) { g.tex(TEX.PLASTER, [0.50, 0.49, 0.46]); for (let i = 0; i < n; i++) { const p = Q[i], q = Q[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 0.3) continue; g.push().place((p[0] + q[0]) / 2, T, (p[1] + q[1]) / 2, -(q[1] - p[1]) / len, (q[0] - p[0]) / len); g.box(0, -0.05, -0.1, len + 0.1, A, 0.28, 0, ''); g.pop(); } }
  }
}

/** Bâtit b dans le repère du monde. A : cellules des panneaux (js/props-signs.js). */
export function realPart(b, S, K, A) {
  return (g) => {
    const l = lotOf(b, S, K);
    if (A && l.shop && !l.shop.sign) l.shop.sign = A.shop(l.shop.text);
    if (A && typeof l.number === 'number') l.number = A.number(l.number);
    g.push();
    if (b.pts || b.kind === K.IMMEUBLE) block(g, b, l, K);
    else {
      g.place(l.x, l.y, l.z, l.nx, l.nz);
      if (b.kind === K.EGLISE) { const k = Math.max(0.75, Math.min(1.9, l.w * 0.85 / 10)); g.scale(k, k, k); church(g, Object.assign({}, l, { w: l.w * 0.85 / k, d: l.d * 0.88 / k, tower: 1 }), null); }
      else if (b.kind === K.ANNEXE) shed(g, l);
      else if (b.kind === K.HANGAR) hangar(g, l);
      else { house(g, l); if (l.type === 'mairie') townHall(g, l.design, A && A.mairie); }
    }
    g.pop();
  };
}

/** Une rue voisine, tronçon droit posé sur le sol : rien sur la chaussée de la course. q : { x, z, dx, dz, h (demi-largeur), dirt }. */
export function streetPart(q, S) {
  return (g) => {
    const len = Math.hypot(q.dx, q.dz); if (len < 0.3) return;
    const ux = q.dx / len, uz = q.dz / len, e = Math.min(q.h * 0.45, 1.5), near = S.route.nearest(q.x + q.dx / 2, q.z + q.dz / 2, len / 2 + 14, {}).i >= 0, step = g.lod === 2 ? 40 : near ? 1.2 : 10, n = Math.max(1, Math.ceil((len + 2 * e) / step)), up = g.lod === 2 ? 0.22 : q.dirt ? 0.035 : 0.05;
    if (q.dirt) g.tex(TEX.PLASTER, [0.25, 0.20, 0.14], 1, 0.6); else g.tex(TEX.PLASTER, [0.092, 0.092, 0.096], 1, 0.6);
    g.masks(0.1); let a = -1, b = -1;
    for (let k = 0; k <= n; k++) {
      const t = -e + (len + 2 * e) * k / n, cx = q.x + ux * t, cz = q.z + uz * t, L = [cx - uz * q.h, cz + ux * q.h], R = [cx + uz * q.h, cz - ux * q.h];
      if (near && (S.onRoad(cx, cz, 0.1) || S.onRoad(L[0], L[1], 0.1) || S.onRoad(R[0], R[1], 0.1))) { a = -1; continue; }
      const v = (p, u) => g.v(p[0], S.ground(p[0], p[1]) + up, p[1], 0, 1, 0, u, t), i = v(L, -q.h), j = v(R, q.h);
      if (a >= 0) g._oriented(a, b, j, i); a = i; b = j;
    }
    g.masks();
  };
}

/** Les quartiers autour de la caméra : ils entrent dans le flux à portée d'horizon et le quittent au-delà. */
export class RealTown {
  constructor(real, S, stream, signs) {
    this.real = real; this.S = S; this.stream = stream; this.A = signs; this.K = real.constructor.KIND;
    this.on = new Map(); this.at = { x: 1e9, z: 1e9 }; this.groups = new Map();
    const at = (x, z) => { const i = Math.floor(x / GROUP), j = Math.floor(z / GROUP), k = i + ',' + j; let g = this.groups.get(k); if (!g) this.groups.set(k, g = { list: [], ways: [], x: (i + 0.5) * GROUP, z: (j + 0.5) * GROUP }); return g; };
    for (const b of real.batis) at(b.x, b.z).list.push(b);
    for (const q of real.segments()) at(q.x + q.dx / 2, q.z + q.dz / 2).ways.push(q);
    this.reach = Math.min(HORIZON, Math.max(1100, stream.engine.Q.terrain ? stream.engine.Q.terrain[2] : 2000));
  }

  _enter(k, G) {
    const { S, K, A, stream } = this, y = S.ground(G.x, G.z), ref = { x: G.x, z: G.z, r: GROUP * 0.72 }, bins = new Map(), out = [];
    for (const b of G.list) { const q = (b.x > G.x ? 1 : 0) + (b.z > G.z ? 2 : 0), l = bins.get(q); if (l) l.push(b); else bins.set(q, [b]); }
    for (const l of bins.values()) {
      let x = 0, z = 0; for (const b of l) { x += b.x / l.length; z += b.z / l.length; }
      out.push(stream.add({ x, y, z, r: Math.max(...l.map((b) => Math.hypot(b.x - x, b.z - z) + b.r)), parts: l.map((b) => realPart(b, S, K, A)), near: l.some((b) => b.rd < 30) ? 45 : 18, far: FAR, ref }));
    }
    if (G.ways.length) out.push(stream.add({ x: G.x, y, z: G.z, r: GROUP, parts: G.ways.map((q) => streetPart(q, S)), near: 0, far: FAR, ref, cast: false }));
    // au loin : le quartier d'un seul tenant, sans les remises
    const big = G.list.filter((b) => b.kind !== K.ANNEXE);
    if (big.length || G.ways.length) out.push(stream.add({ x: G.x, y, z: G.z, r: ref.r, parts: [...big.map((b) => realPart(b, S, K)), ...G.ways.map((q) => streetPart(q, S))], coarse: true, min: FAR, far: this.reach, ref, cast: false }));
    this.on.set(k, out);
  }

  update(p) {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) < 24) return;
    this.at.x = p.x; this.at.z = p.z; const r = this.reach + 120;
    for (const [k, l] of this.on) { const G = this.groups.get(k); if (Math.hypot(G.x - p.x, G.z - p.z) > r + 150) { for (const c of l) this.stream.remove(c); for (const b of G.list) if (b.ri < 0 || b.rd > 16) b.lot = null; this.on.delete(k); } }
    const n = Math.ceil(r / GROUP), i0 = Math.floor(p.x / GROUP), j0 = Math.floor(p.z / GROUP); let fresh = false;
    for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) { const k = i + ',' + j, G = this.groups.get(k); if (G && !this.on.has(k) && Math.hypot(G.x - p.x, G.z - p.z) < r) { this._enter(k, G); fresh = true; } }
    if (fresh) this.stream.at.x += 4;      // les nouveaux venus sont examinés à cette image
  }
}

/**
 * La rue d'un village traversé : trottoirs là où les façades la bordent, clôtures des maisons en retrait, lampadaires, public. Renvoie un plan de
 * même forme que planVillage (js/village-plan.js), sans bâtiments ; pave : [[côté, s0, s1], …].
 */
export function planStreet(S, v, real) {
  const { half } = S, sp = S.route.spacing, rnd = rng(v.seed || 1), s0 = v.i0 * sp, s1 = v.i1 * sp, sc = v.ic * sp, n = v.i1 - v.i0 + 1, K = real.constructor.KIND;
  const P = { v, style: 'nord', real: true, lots: [], front: [], props: [], lamps: [], garlands: [], walls: [], crowd: [], pave: [], s0, s1, core: [sc - 150, sc + 150] };
  const place = (t, p, o = {}) => { const q = Object.assign({ t, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.nx, p.nz) }, o); q.yaw += o.dyaw || 0; P.props.push(q); return q; };
  const local = (l, x, z, y = 0) => ({ x: l.x + l.nz * x + l.nx * z, y: l.y + y, z: l.z - l.nx * x + l.nz * z, nx: l.nx, nz: l.nz });
  const urb = { '-1': new Uint8Array(n), 1: new Uint8Array(n) };
  for (const b of real.along(v.i0, v.i1)) {
    if (b.rd > 16 || S.again(b.ri * sp)) continue;
    P.front.push(b);
    if (b.kind !== K.ANNEXE) for (let i = Math.max(0, b.ri - v.i0 - 7); i <= Math.min(n - 1, b.ri - v.i0 + 7); i++) urb[b.side][i] = 1;
  }
  const clear = (s, side, lat) => { const p = S.at(s, side * lat); return !S.again(s) && !S.onRoad(p.x, p.z) && real.rueAt(p.x, p.z) !== 1; };
  for (const side of [-1, 1]) {
    let a = -1; for (let i = 0; i <= n; i++) { const s = s0 + i * sp, on = i < n && urb[side][i] && clear(s, side, half + 1.4); if (on && a < 0) a = s; else if (!on && a >= 0) { if (s - sp - a > 9) P.pave.push([side, a, s - sp]); a = -1; } }
  }
  const paved = (s, side) => P.pave.some(([k, a, b]) => k === side && s > a && s < b);
  // maisons en retrait : jardin et clôture sur la rue ; en ville, le sol dessiné est celui du paysage, bien plus rapide à lire
  const flat = Object.create(S, { ground: { value: (x, z) => S.L.heightAt(x, z) } });
  let end = { '-1': -1e9, 1: -1e9 };
  for (const b of P.front.slice().sort((p, q) => p.ri - q.ri)) {
    if (b.kind !== K.MAISON || b.pts || b.rd < half + 4 || b.shop >= 0) continue;
    const s = b.ri * sp, p = S.at(s, b.side * half); if (b.nx * p.nx + b.nz * p.nz < 0.94 || s - b.w / 2 - 2 < end[b.side]) continue;
    const c = S.at(s, b.side * (half + 2.4)); if (real.batiAt(c.x, c.z, 1) || !clear(s - b.w / 2 - 1.5, b.side, half + 2.4) || !clear(s + b.w / 2 + 1.5, b.side, half + 2.4) || real.alt(c.x, c.z) - c.y > 1.5) continue;
    garden(P, flat, lotOf(b, S, K, true), rnd, place, local, s - b.w / 2, b.w, b.side, half, b.rd - half); end[b.side] = s + b.w / 2 + 2;
  }
  P.props = P.props.filter((q) => !real.batiAt(q.x, q.z, 0.2) && !S.onRoad(q.x, q.z));
  for (let s = s0 + 12, k = 0; s < s1; s += 36, k++) for (const side of k % 2 ? [-1, 1] : [1, -1]) {
    const core = Math.abs(s - sc) < 150 && paved(s, side), p = S.at(s, side * (S.halfAt(s) + (core ? 0.72 : 1.35))); if (S.again(s) || S.onRoad(p.x, p.z) || real.batiAt(p.x, p.z, 0.3) || real.rueAt(p.x, p.z, 0.3)) continue;
    P.lamps.push(place(core ? 'lantern' : 'mast', p, { y: p.y + (paved(s, side) ? 0.13 : -0.12), s })); break;
  }
  const m = Math.min(150, Math.round((s1 - s0) * 0.16));
  for (let k = 0; k < m; k++) {
    const t = rnd() + rnd() - 1, s = Math.max(s0, Math.min(s1, sc + t * Math.min(s1 - s0, 700) * 0.5)), side = rnd() < 0.5 ? -1 : 1, on = paved(s, side), p = S.at(s, side * (S.halfAt(s) + 0.75 + rnd() * rnd() * 1.1));
    if (S.again(s) || S.onRoad(p.x, p.z) || real.batiAt(p.x, p.z, 0.35) || P.lamps.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.6)) continue;
    P.crowd.push({ x: p.x, y: p.y, z: p.z, gy: on ? p.y + 0.14 : undefined, yaw: Math.atan2(p.nx, p.nz) + (rnd() - 0.5) * 0.8, up: rnd() < 0.28 });
  }
  return P;
}

/** Ajoute au flux les trottoirs et clôtures d'une rue, par tronçons, et son mobilier au lot. */
export function buildStreet(stream, batch, S, P) {
  const bins = new Map(), bin = (s) => { const k = Math.floor((s - P.s0) / 60); let b = bins.get(k); if (!b) bins.set(k, b = []); return b; };
  for (const [side, a, b] of P.pave) for (let s = a; s < b;) { const e = Math.min(b, P.s0 + (Math.floor((s - P.s0) / 60) + 1) * 60 + 0.001), u = s; if (e - u > 0.5) bin(u).push((g) => pavement(g, S, side, u, e, S.half + 2.3)); s = e; }
  for (const w of P.walls) for (const [u, v] of [[w.s0, Math.min(w.gate[0], w.s1)], [Math.max(w.gate[1], w.s0), w.s1]]) if (v - u > 1.2) bin((u + v) / 2).push((g) => { const sd = Math.floor(u * 100); if (w.kind === 'stone') dryWall(g, S, w.side, w.lat, u, v, w.h, sd); else if (w.kind === 'hedge') hedge(g, S, w.side, w.lat, u, v, w.h, sd); else fence(g, S, w.side, w.lat, u, v, 'picket', sd); });
  for (const [k, parts] of bins) { const p = S.at(P.s0 + (k + 0.5) * 60, 0); stream.add({ x: p.x, y: p.y, z: p.z, r: 42, parts, near: 45, far: 360 }); }
  for (const p of P.props) batch.add(p);
}

/** Fenêtres éclairées et cheminées qui fument, pour les façades sur rue seulement. */
export function streetLights(P, S, real) {
  const K = real.constructor.KIND, windows = [], chimneys = [];
  for (const b of P.front) { if (b.pts || b.rd > 9 || b.kind !== K.MAISON || (seedOf(b) & 3) > 0 && b.shop < 0) continue; const l = lotOf(b, S, K, true); windows.push(...litWindows(l).slice(0, 2)); chimneys.push(...chimneyTops(l)); }
  return { windows, chimneys };
}
