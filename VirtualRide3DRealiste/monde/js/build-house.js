/* Virtual Ride 3D Réaliste — trousse de construction des maisons : murs percés, fenêtres en creux, volets, portes, vitrines, balcons,
   toits, cheminées, assemblés selon un dessin tiré de la graine du terrain (designHouse). Trois niveaux de détail avec le même dessin :
     0 : tout en relief (embrasures, menuiseries, lames des volets, chevrons, gouttières, rives de tuiles) ;
     1 : murs pleins, fenêtres et volets plaqués, toit épais ;
     2 : volumes, toits et fenêtres seules (bloc fusionné du village lointain).
   Styles : « montagne » (rez en moellons, étage en bardage, balcon de bois fleuri, lauze ou ardoise, grands débords), « sud » (enduits
   ocre, génoise, tuile canal, balconnets de fer), « nord » (brique ou enduit, linteaux clairs, ardoise pentue, lucarnes).
   Repère d'un bâtiment : origine au pied de la façade, au milieu ; x à droite, y en haut, z vers la rue ; le corps occupe z de −d à 0. */
import { TEX } from './build-textures.js';
import { KINDS, M, rng, pick } from './build-kit.js';

const WALLS = {
  sud: [[0.60, 0.42, 0.25], [0.64, 0.49, 0.34], [0.66, 0.55, 0.38], [0.58, 0.38, 0.29], [0.66, 0.60, 0.50], [0.55, 0.36, 0.20], [0.62, 0.52, 0.44]],
  montagne: [[0.62, 0.59, 0.53], [0.56, 0.52, 0.45], [0.64, 0.60, 0.50], [0.58, 0.50, 0.39]],
  nord: [[0.62, 0.59, 0.53], [0.60, 0.54, 0.43], [0.55, 0.53, 0.49], [0.64, 0.60, 0.50]],
};
const SHUTTERS = {
  sud: [[0.22, 0.30, 0.33], [0.28, 0.36, 0.27], [0.34, 0.33, 0.44], [0.30, 0.13, 0.08], [0.46, 0.44, 0.38], [0.12, 0.22, 0.26]],
  montagne: [[0.15, 0.08, 0.045], [0.10, 0.16, 0.08], [0.32, 0.06, 0.04], [0.20, 0.11, 0.06]],
  nord: [[0.55, 0.55, 0.52], [0.10, 0.16, 0.24], [0.08, 0.15, 0.11], [0.34, 0.05, 0.05], [0.40, 0.42, 0.40]],
};
const DOORS = [[0.10, 0.045, 0.025], [0.05, 0.10, 0.075], [0.055, 0.08, 0.14], [0.22, 0.04, 0.035], [0.16, 0.10, 0.06]];
const CURTAINS = [[0.62, 0.60, 0.55], [0.60, 0.54, 0.44], [0.45, 0.24, 0.20], [0.34, 0.40, 0.44]];
export const FLOWERS = [[0.55, 0.03, 0.035], [0.60, 0.12, 0.25], [0.62, 0.60, 0.55], [0.35, 0.10, 0.42], [0.65, 0.30, 0.03]];
export const LEAF = [0.055, 0.10, 0.028];
export const FLOOR = 2.75;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clampAbs = (v, m) => Math.max(-m, Math.min(m, v));

/** Dessin d'un bâtiment (sans géométrie) : même graine, même maison, à tous les niveaux de détail. */
export function designHouse(lot) {
  const rnd = rng(lot.seed), st = lot.style, w = lot.w, d = lot.d;
  const D = { st, w, d, lot, party: lot.party || {}, type: lot.type, seed: lot.seed };
  D.floors = lot.floors;
  D.base = 0.35 + rnd() * 0.25;
  D.H = D.base + D.floors * FLOOR + (st === 'nord' ? 0.35 : 0.15);
  D.wall = pick(rnd, WALLS[st]);
  D.shutter = pick(rnd, SHUTTERS[st]);
  D.door = pick(rnd, DOORS);
  D.curtain = pick(rnd, CURTAINS);
  D.flower = pick(rnd, FLOWERS);
  D.wallTex = TEX.PLASTER; D.lowTex = TEX.PLASTER; D.low = D.wall; D.trim = [0.50, 0.47, 0.41];
  D.quoins = false; D.balcony = null; D.dormers = 0;
  const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), joined = D.party.l || D.party.r;
  if (st === 'montagne') {
    D.lowTex = TEX.RUBBLE; D.low = [0.36, 0.34, 0.31];
    D.wood = D.floors > 1 && r1 < 0.7;            // étage en bardage de bois
    if (D.wood) { D.wallTex = TEX.BOARDS; D.wall = pick(rnd, [[0.13, 0.065, 0.032], [0.19, 0.105, 0.055], [0.25, 0.20, 0.155], [0.085, 0.045, 0.026]]); }
    D.roof = r2 < 0.45 ? 'lauze' : 'slate'; D.pitch = 0.42 + r3 * 0.12; D.eave = 1.0 + r4 * 0.35; D.verge = 0.9;
    D.ridge = joined || rnd() > 0.7 ? 'x' : 'z';
    if (D.floors > 1 && rnd() < 0.75) D.balcony = 'wood';
    D.quoins = !D.wood && rnd() < 0.5;
    D.trim = D.wood ? [0.10, 0.055, 0.03] : [0.42, 0.40, 0.36];
  } else if (st === 'sud') {
    if (r1 < 0.24) { D.wallTex = D.lowTex = TEX.RUBBLE; D.wall = D.low = [0.42, 0.36, 0.27]; }
    D.roof = 'canal'; D.pitch = 0.28 + r3 * 0.06; D.eave = 0.30; D.verge = 0.12; D.ridge = 'x'; D.genoise = true;
    if (D.floors > 1 && r4 < 0.35) D.balcony = 'iron';
    D.quoins = rnd() < 0.25; D.trim = rnd() < 0.5 ? [0.58, 0.54, 0.46] : D.wall.map((v) => Math.min(0.7, v * 1.25));
  } else {
    if (r1 < 0.5) { D.wallTex = D.lowTex = TEX.BRICK; D.wall = D.low = [0.38, 0.34, 0.33]; D.brick = true; }
    else if (r1 < 0.66) { D.wallTex = D.lowTex = TEX.RUBBLE; D.wall = D.low = [0.42, 0.39, 0.33]; }
    D.roof = 'slate'; D.pitch = 0.85 + r3 * 0.25; D.eave = 0.28; D.verge = 0.10; D.ridge = 'x';
    D.dormers = lot.type === 'house' && r4 < 0.55 ? (w > 8.5 ? 2 : 1) : 0;
    D.quoins = rnd() < 0.55; D.trim = [0.60, 0.58, 0.53];
  }
  if (lot.type === 'mairie') {
    Object.assign(D, { wood: false, brick: false, balcony: 'iron', dormers: 0, quoins: true, wallTex: TEX.PLASTER, lowTex: TEX.PLASTER, wall: [0.62, 0.57, 0.46], trim: [0.54, 0.50, 0.42], ridge: 'x', shutter: st === 'sud' ? SHUTTERS.sud[1] : SHUTTERS.nord[0] });
    D.low = D.wall; if (st === 'montagne') Object.assign(D, { eave: 0.6, verge: 0.4, roof: 'slate' });
  }
  if (lot.type === 'barn') D.balcony = null;
  D.rise = (D.ridge === 'x' ? d : w) / 2 * D.pitch;
  D.sag = st === 'nord' ? 0.02 : 0.05 + rnd() * 0.05;
  D.chimneys = lot.type === 'barn' ? 0 : 1 + (rnd() < 0.35 ? 1 : 0);
  D.chimneyX = (rnd() < 0.5 ? -1 : 1) * (0.24 + rnd() * 0.18);
  D.gutter = rnd() < 0.85 && lot.type !== 'barn'; D.pipe = rnd() < 0.5 ? -1 : 1;
  D.cols = lot.type === 'mairie' ? 5 : Math.max(2, Math.round(w / (st === 'sud' ? 3.1 : 2.75)));
  D.winW = st === 'sud' ? 0.95 : st === 'nord' ? 1.05 : 1.0;
  D.winH = st === 'montagne' ? 1.15 : 1.45;
  D.doorCol = lot.shop ? -1 : lot.type === 'mairie' ? 2 : Math.floor(rnd() * D.cols);
  D.side = rnd() < 0.7; D.antenna = rnd() < 0.35; D.vine = lot.type === 'house' && rnd() < (st === 'sud' ? 0.3 : 0.15);
  D.top = D.H + D.rise + 0.15;
  return D;
}

/**
 * Ouvertures d'un mur : face 'f' (rue), 'k' (arrière), 'l', 'r'. Chacune : {x, y, w, h, kind, fl, seed, shut (0 ouvert, 1 entrebâillé,
 * 2 fermé), box (jardinière), lit (éclairée la nuit)}.
 */
export function openings(D, face) {
  const O = [], street = face === 'f', len = street || face === 'k' ? D.w : D.d;
  if (D.type === 'barn') {
    if (street) { O.push({ x: 0, y: 0.02, w: Math.min(3.4, len * 0.42), h: 3.1, kind: 'barn' }, { x: -len * 0.36, y: D.base + 1.0, w: 0.6, h: 0.6, kind: 'hole' }); if (D.floors > 1) O.push({ x: 0, y: D.base + FLOOR + 0.9, w: 1.3, h: 1.35, kind: 'hay' }); }
    else if (face !== 'k') for (const s of [-1, 1]) O.push({ x: s * len * 0.27, y: D.base + 1.2, w: 0.55, h: 0.75, kind: 'hole' });
    return O;
  }
  if ((face === 'l' && D.party.l) || (face === 'r' && D.party.r)) return O;
  if (!street && face !== 'k' && !D.side) return O;
  const n = street || face === 'k' ? D.cols : Math.max(1, Math.round(len / 4.2)), sp = len / n, rnd = rng(D.seed ^ (face.charCodeAt(0) * 7919));
  for (let f = 0; f < D.floors; f++) for (let c = 0; c < n; c++) {
    const x = -len / 2 + sp * (c + 0.5), y = D.base + f * FLOOR, r = rnd(), s = rnd(), q = rnd();
    if (f === 0 && street && D.lot.shop) continue;
    if (f === 0 && street && c === D.doorCol) { O.push({ x, y: 0.02 + D.base * 0.6, w: 1.0, h: 2.2, kind: 'door', fl: 0 }); continue; }
    if (f === 0 && street && D.lot.garage && c === (D.doorCol + 1) % n && n > 2) { O.push({ x, y: 0.04, w: Math.min(2.5, sp - 0.35), h: 2.25, kind: 'garage' }); continue; }
    if (!street && r < (face === 'k' ? 0.3 : 0.4)) continue;
    const top = f === D.floors - 1 && D.floors > 2, h = top && D.st === 'sud' ? 0.85 : D.winH, big = f === 1 && street && D.balcony && (D.type !== 'mairie' || c === 2), shut = s < 0.10 ? 2 : s < 0.18 ? 1 : 0;
    O.push({ x, y: big ? y + 0.06 : y + 0.92, w: D.winW, h: big ? 2.1 : h, kind: 'window', fl: f, seed: r, shut, box: street && !big && f < 2 && s > 0.62, lit: shut < 2 && q < 0.34 });
  }
  if (street && D.lot.shop) O.push({ x: 0, y: 0.05, w: len - 1.1, h: 2.55, kind: 'shop', lit: D.lot.shop.lit });
  return O;
}

/* ---------------------------------------------------------------- murs */

const wallState = (g, D, low) => g.tex(low ? D.lowTex : D.wallTex, low ? D.low : D.wall);

// bande de mur de y0 à y1 percée de ses ouvertures, sur une grille de sommets qui portent les masques de vieillissement
function wallBand(g, len, y0, y1, ops, o) {
  const b = 0.025, X = new Set([-len / 2 + b, len / 2 - b]), Y = new Set([y0, y1]);
  const L0 = g.lod === 0, near = ops.filter((p) => p.y + p.h > y0 + 0.01 && p.y < y1 - 0.01);
  if (L0) {
    X.add(-len / 2 + 0.14); X.add(len / 2 - 0.14);
    for (const y of [0.45, 1.3, o.top - 0.55]) if (y > y0 + 0.05 && y < y1 - 0.05) Y.add(y);
    for (const p of near) {
      X.add(p.x - p.w / 2); X.add(p.x + p.w / 2); Y.add(Math.max(y0, p.y)); Y.add(Math.min(y1, p.y + p.h));
      if (p.kind === 'window' && o.rich) { X.add(p.x - p.w / 2 - 0.16); X.add(p.x + p.w / 2 + 0.16); if (p.y - 0.85 > y0 + 0.05) Y.add(p.y - 0.85); }
    }
  } else if (y0 < 1.2 && y1 > 1.2) Y.add(1.2);
  const xs = [...X].sort((p, q) => p - q), ys = [...Y].sort((p, q) => p - q), nx = xs.length, id = new Array(nx * ys.length);
  for (let j = 0; j < ys.length; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], y = ys[j], grime = Math.max(0, 1 - y / 1.25) * 0.95 + (y > o.top - 0.3 ? 0.42 : 0);
    let streak = 0;
    if (L0 && o.rich) for (const p of near) if (p.kind === 'window' && Math.abs(x - p.x) < p.w / 2 + 0.05 && y <= p.y + 0.01 && y > p.y - 0.8) streak = 0.85;
    g.masks(grime, streak, L0 && Math.abs(Math.abs(x) - len / 2) < 0.05 ? 0.8 : 0.12, o.north * Math.max(0, 1 - y / 0.6));
    id[j * nx + i] = g.v(x, y, 0, 0, 0, 1, x + o.u, y);
  }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (L0 && near.some((p) => Math.abs(cx - p.x) < p.w / 2 && cy > p.y && cy < p.y + p.h)) continue;
    const a = j * nx + i; g.face(id[a], id[a + 1], id[a + nx + 1], id[a + nx]);
  }
  g.masks();
}

// un mur entier : fondation, bandes de matières, pignon (hauteur rise), ouvertures et menuiseries
function wall(g, D, face, rise) {
  const len = face === 'f' || face === 'k' ? D.w : D.d, ops = openings(D, face), north = g.m[8] < -0.35 ? 0.75 : 0.1;
  const o = { top: D.H, rich: face === 'f', north, u: D.seed % 7 };
  const cut = D.lowTex !== D.wallTex || D.low !== D.wall ? D.base + FLOOR - 0.08 : 0, bot = -(D.lot.under || 0.6);
  if (g.lod < 2) { g.tex(TEX.RUBBLE, [0.32, 0.30, 0.27]).masks(0.9, 0, 0, north); g.quad([-len / 2, bot, 0], [len / 2, bot, 0], [len / 2, 0, 0], [-len / 2, 0, 0], o.u, bot); g.masks(); }
  if (cut > 0 && cut < D.H - 0.5) {
    wallState(g, D, true); wallBand(g, len, 0, cut, ops, o);
    wallState(g, D, false); wallBand(g, len, cut, D.H, ops, o);
    if (D.wood && g.lod === 0) { M.wood(g, 0.5); g.box(0, cut - 0.09, 0, len + 0.04, 0.18, 0.09, 0.012); }     // sablière
  } else { wallState(g, D, false); wallBand(g, len, 0, D.H, ops, o); }
  if (rise > 0) {
    wallState(g, D, false); if (D.st === 'montagne') g.tex(TEX.BOARDS, D.wood ? D.wall : [0.17, 0.10, 0.055]);
    g.masks(0.2, 0, 0.1, 0);
    const n = 6, ids = [], top = g.v(0, D.H + rise, 0, 0, 0, 1, o.u, D.H + rise);
    for (let k = 0; k <= n; k++) { const x = -len / 2 + len * k / n; ids.push(g.v(x, D.H, 0, 0, 0, 1, x + o.u, D.H)); }
    for (let k = 0; k < n; k++) g.tri(ids[k], ids[k + 1], top);
    g.masks();
    if (rise > 1.6 && g.lod < 2) gableWindow(g, D, D.H + rise * 0.28, Math.min(0.9, rise * 0.4));
  }
  for (const p of ops) if (g.lod === 0) opening(g, D, p, face); else flatOpening(g, D, p, face);
}

function gableWindow(g, D, y, s) {
  const t = 0.09; g.tex(TEX.GRANITE, D.trim);
  if (g.lod === 0) { g.box(0, y + s, 0.02, s + 2 * t, t, 0.09, 0.012); g.box(0, y - t, 0.03, s + 2 * t, t, 0.11, 0.012); for (const k of [-1, 1]) g.box(k * (s + t) / 2, y, 0.02, t, s, 0.09, 0.012); }
  glass(g, D.curtain, 0, y, s, s, 0.03, 0.4, { kind: KINDS.GLASS_FAR });
}

/** Vitre centrée en x, bas en y ; o : {kind, curtain (rideaux), lit (éclairée la nuit)}. */
export function glass(g, tint, x, y, w, h, z, seed, o = {}) {
  const C = o.curtain === false ? 0 : 2;
  g.color(tint).mat(0.05, 0, -1, o.kind || KINDS.GLASS);
  g.masks(w / 8, h / 8, Math.floor(seed * 255) / 255, (C + (o.lit ? 1 : 0)) / 3);
  const X = w / 2, Y = h / 2;
  g.face(g.v(x - X, y, z, 0, 0, 1, -X, -Y), g.v(x + X, y, z, 0, 0, 1, X, -Y), g.v(x + X, y + h, z, 0, 0, 1, X, Y), g.v(x - X, y + h, z, 0, 0, 1, -X, Y));
  g.masks();
}

const rect = (g, p, z) => g.quad([p.x - p.w / 2, p.y, z], [p.x + p.w / 2, p.y, z], [p.x + p.w / 2, p.y + p.h, z], [p.x - p.w / 2, p.y + p.h, z]);

function reveal(g, p, dep, sill = true) {
  const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, y0 = p.y, y1 = p.y + p.h;
  g.quad([x0, y0, 0], [x0, y0, -dep], [x0, y1, -dep], [x0, y1, 0]); g.quad([x1, y0, -dep], [x1, y0, 0], [x1, y1, 0], [x1, y1, -dep]);
  g.quad([x0, y1, -dep], [x1, y1, -dep], [x1, y1, 0], [x0, y1, 0]); if (sill) g.quad([x0, y0, 0], [x1, y0, 0], [x1, y0, -dep], [x0, y0, -dep]);
}

function shutters(g, D, p, z) {
  const lw = p.w / 2, h = p.h - 0.03, a = p.shut === 2 ? 0 : p.shut === 1 ? 1.15 : Math.PI - 0.045;   // fermé, entrebâillé, rabattu
  for (const s of [-1, 1]) {
    g.push().move(p.x + s * p.w / 2, p.y + 0.01, z, s * a);
    const cx = -s * lw / 2;
    g.masks(0.12, 0, 0.7, 0);
    if (D.st !== 'montagne') {
      // persienne : cadre et lames inclinées
      g.color(D.shutter).mat(0.55);
      for (const k of [-1, 1]) g.box(cx + k * (lw / 2 - 0.035), 0, 0, 0.055, h, 0.034, 0.006);
      for (const y of [0, h * 0.5 - 0.03, h - 0.07]) g.box(cx, y, 0, lw - 0.08, 0.07, 0.03, 0);
      const n = Math.round(h / 0.085), hw = lw / 2 - 0.05;
      for (let k = 1; k < n; k++) for (const f of [-1, 1]) { const y = k * h / n; g.quad([cx - f * hw, y - 0.034, 0.013 * f], [cx + f * hw, y - 0.034, 0.013 * f], [cx + f * hw, y + 0.03, -0.004 * f], [cx - f * hw, y + 0.03, -0.004 * f]); }
    } else {
      g.tex(TEX.BOARDS, D.shutter, 1.05, 0.42); g.box(cx, 0, 0, lw - 0.02, h, 0.035, 0.006);
      g.color(D.shutter, 0.85).mat(0.6); for (const f of [-1, 1]) for (const y of [h * 0.16, h * 0.78]) g.box(cx, y, f * 0.028, lw - 0.06, 0.09, 0.022, 0.004);
    }
    g.masks().pop();
  }
}

function opening(g, D, p, face) {
  const x0 = p.x - p.w / 2, dep = D.wood && p.fl > 0 ? 0.10 : 0.22, frame = () => (D.wood && p.fl > 0 ? M.wood(g, 0.55) : g.tex(TEX.GRANITE, D.trim));
  if (p.kind === 'shop') return shopFront(g, D, p);
  if (p.kind === 'hole') {
    g.tex(TEX.GRANITE, D.trim, 0.8); reveal(g, p, 0.25); g.color([0.01, 0.01, 0.011]).mat(0.9); rect(g, p, -0.25);
    M.iron(g); for (const t of [0.33, 0.67]) g.bar([x0 + p.w * t, p.y, -0.1], [x0 + p.w * t, p.y + p.h, -0.1], 0.012);
    return;
  }
  if (p.kind === 'barn' || p.kind === 'garage' || p.kind === 'hay') {
    g.tex(TEX.GRANITE, D.trim, 0.85); reveal(g, p, 0.2, false);
    M.wood(g, 0.9); g.box(p.x, p.y + p.h - 0.02, 0, p.w + 0.5, 0.26, 0.12, 0.02);
    g.masks(0.75, 0, 0.6).tex(TEX.BOARDS, p.kind === 'garage' ? D.shutter : [0.22, 0.17, 0.12]);
    for (const s of [-1, 1]) g.box(p.x + s * p.w / 4, p.y, -0.15, p.w / 2 - 0.02, p.h, 0.06, 0.01);
    M.iron(g); for (const s of [-1, 1]) for (const y of [0.3, p.h - 0.4]) g.box(p.x + s * p.w * 0.36, p.y + y, -0.11, p.w * 0.24, 0.05, 0.012, 0);
    g.masks(); return;
  }
  // encadrement : jambages, linteau
  const t = D.brick ? 0.16 : 0.13, tall = p.h > 1.9, pr = 0.03;
  frame().masks(0.15, 0, 0.75);
  if (face === 'f' || D.st !== 'sud' || D.quoins) {
    for (const s of [-1, 1]) g.box(p.x + s * (p.w / 2 + t / 2), p.y, pr / 2 - 0.02, t, p.h, pr + 0.04, 0.01);
    g.box(p.x, p.y + p.h, pr / 2 - 0.02, p.w + 2 * t, t + 0.05, pr + 0.05, 0.012);
  }
  g.masks(0.1, 0, 0.5); reveal(g, p, dep, tall);
  if (p.kind === 'door') {
    const top = 0.32, dh = p.h - top;
    g.masks(0.5, 0, 0.6); g.color(D.door).mat(0.4); g.box(p.x, p.y, -dep + 0.03, p.w - 0.02, dh, 0.05, 0.004);
    g.color(D.door, 1.25); for (const [yy, hh] of [[0.12, 0.62], [0.86, 0.9]]) for (const s of [-1, 1]) g.box(p.x + s * p.w * 0.225, p.y + yy, -dep + 0.062, p.w * 0.34, hh, 0.02, 0.008);
    glass(g, D.curtain, p.x, p.y + dh + 0.02, p.w - 0.06, top - 0.04, -dep + 0.03, 0.3, { curtain: false });
    M.steel(g); g.ball(p.x + p.w * 0.36, p.y + 1.02, -dep + 0.10, 0.03, 0.03, 0.03, 6);
    // marches jusqu'au trottoir
    const drop = p.y + (D.lot.doorDrop === undefined ? 0.12 : D.lot.doorDrop), n = Math.max(1, Math.min(6, Math.round(drop / 0.17)));
    M.granite(g); g.masks(0.5, 0, 0.8);
    for (let k = 0; k < n; k++) g.box(p.x, p.y - drop * (k + 1) / n - 0.25, 0.08 + 0.15 * k, p.w + 0.35 + 0.12 * k, drop / n + 0.25, 0.32, 0.015);
    g.masks();
    // applique près de la porte, numéro de rue
    const lx = p.x + p.w / 2 + 0.36;
    M.iron(g); g.box(lx, p.y + 1.95, 0.07, 0.05, 0.05, 0.14); g.box(lx, p.y + 1.94, 0.15, 0.15, 0.02, 0.15);
    g.color([1.0, 0.68, 0.36]).mat(0.3, 0, -1, KINDS.LAMP).masks(0.4, 0); g.cyl(lx, p.y + 1.72, 0.15, 0.045, 0.06, 0.2, 6); g.masks();
    if (D.lot.number) g.sign(D.lot.number, [p.x - p.w / 2 - 0.42, p.y + 1.62, 0.012], [p.x - p.w / 2 - 0.20, p.y + 1.62, 0.012], [p.x - p.w / 2 - 0.42, p.y + 1.77, 0.012]);
    return;
  }
  // appui saillant, menuiserie à deux vantaux, vitre
  if (!tall) { frame().masks(0.35, 0, 0.9); g.box(p.x, p.y - 0.075, -0.06, p.w + 2 * t + 0.06, 0.075, 0.34, 0.012); }
  const fz = -dep + 0.02, fr = 0.055; g.color(D.st === 'montagne' ? [0.22, 0.12, 0.06] : [0.62, 0.61, 0.57]).mat(0.5).masks(0.15, 0, 0.5);
  for (const s of [-1, 1]) g.box(p.x + s * (p.w / 2 - fr / 2), p.y, fz, fr, p.h, 0.05, 0.004);
  g.box(p.x, p.y + p.h - fr, fz, p.w, fr, 0.05, 0.004, ''); g.box(p.x, p.y, fz, p.w, fr + 0.02, 0.06, 0.004); g.box(p.x, p.y, fz + 0.01, 0.075, p.h, 0.05, 0.004);
  const bars = Math.max(1, Math.round(p.h / 0.55) - 1); for (let k = 1; k <= bars; k++) g.box(p.x, p.y + p.h * k / (bars + 1) - 0.012, fz, p.w, 0.024, 0.032, 0, 'lrk');
  g.masks();
  glass(g, D.curtain, p.x, p.y + 0.02, p.w - 0.04, p.h - 0.04, fz - 0.005, p.seed, { lit: p.lit });
  if (face === 'f' || p.seed > 0.55) shutters(g, D, p, 0.055);
  if (p.box) flowerBox(g, D, p.x, p.y - 0.01, 0.17, p.w * 0.9, p.seed);
}

/** Jardinière fleurie, le bac posé en (x, y, z), largeur w. */
export function flowerBox(g, D, x, y, z, w, seed) {
  g.color(D.st === 'sud' ? [0.36, 0.15, 0.08] : [0.16, 0.09, 0.05]).mat(0.8); g.box(x, y, z, w, 0.17, 0.18, 0.012);
  g.clump(rng(Math.floor(seed * 1e6) + 11), x, y + 0.24, z + 0.02, w * 0.52, 0.17, 0.17, Math.round(w * 44), 0.10, [LEAF, D.flower], 0.42);
}

// la même ouverture, plaquée sur un mur plein
function flatOpening(g, D, p, face) {
  const z = g.lod === 1 ? 0.03 : 0.08;
  if (p.kind === 'shop') return shopFront(g, D, p);
  if (p.kind === 'hole') { if (g.lod === 1) { g.color([0.02, 0.02, 0.02]).mat(0.9); rect(g, p, z); } return; }
  if (p.kind !== 'window') {
    if (p.kind === 'door') g.color(D.door).mat(0.5); else g.tex(TEX.BOARDS, p.kind === 'garage' ? D.shutter : [0.20, 0.15, 0.10]);
    rect(g, p, z); return;
  }
  glass(g, D.curtain, p.x, p.y, p.w, p.h, z, p.seed, { kind: KINDS.GLASS_FAR, lit: p.lit });
  if (g.lod === 2 || !(face === 'f' || p.seed > 0.55)) return;
  g.tex(TEX.BOARDS, D.shutter, 1.0, 0.42);
  if (p.shut === 2) rect(g, p, z + 0.04); else for (const s of [-1, 1]) rect(g, { x: p.x + s * p.w * 0.76, y: p.y, w: p.w / 2, h: p.h }, z + 0.03);
  if (p.box) flowerBox(g, D, p.x, p.y - 0.01, 0.17, p.w * 0.9, p.seed);
}

/* ---------------------------------------------------------------- vitrine de commerce : lot.shop = {sign, color, awning, awning2, lit} */

function shopFront(g, D, p) {
  const S = D.lot.shop, w = p.w, x0 = p.x - w / 2, y1 = p.y + p.h, side = D.seed % 2 ? 1 : -1, doorW = 1.0, doorX = p.x + side * (w / 2 - doorW / 2 - 0.12);
  if (g.lod === 0) {
    g.color(S.color).mat(0.42).masks(0.2, 0, 0.3); reveal(g, p, 0.28);
    // soubassement, montants et bandeau de la devanture
    g.box(p.x, p.y, -0.1, w, 0.5, 0.16, 0.012); for (const x of [x0 + 0.08, x0 + w - 0.08, doorX - side * (doorW / 2 + 0.07)]) g.box(x, p.y, -0.08, 0.14, p.h, 0.22, 0.012);
    g.box(p.x, y1 - 0.02, 0.04, w + 0.3, 0.62, 0.16, 0.02, ''); g.box(p.x, y1 + 0.6, 0.08, w + 0.42, 0.07, 0.28, 0.015, '');
    const n = Math.floor(w / 1.4); for (let k = 1; k < n; k++) g.box(x0 + w * k / n, p.y + 0.5, -0.14, 0.05, p.h - 0.5, 0.06, 0.006);
    g.masks();
    glass(g, D.curtain, p.x, p.y + 0.45, w - 0.1, p.h - 0.5, -0.265, 0.62, { curtain: false, lit: p.lit });
    // étalage, sur une tablette derrière les montants ; pas devant la porte
    const xd = doorX - side * (doorW / 2 + 0.2), xa = side > 0 ? x0 + 0.2 : xd, xb = side > 0 ? xd : x0 + w - 0.2;
    g.tex(TEX.WOOD, [0.30, 0.19, 0.10]); g.box((xa + xb) / 2, p.y + 0.48, -0.19, xb - xa, 0.03, 0.15);
    wares(g, rng(D.seed + 5), S.text || '', xa + 0.04, xb - 0.04, p.y + 0.51, -0.19);
    g.color(S.color, 0.8).mat(0.4); g.box(doorX, p.y, -0.1, doorW, 2.15, 0.08, 0.01); glass(g, D.curtain, doorX, p.y + 0.6, doorW - 0.26, 1.42, -0.05, 0.5, { curtain: false, lit: p.lit });
    M.steel(g); g.bar([doorX - 0.38, p.y + 0.85, 0], [doorX - 0.38, p.y + 1.35, 0], 0.014, 6);
  } else {
    const z = g.lod === 1 ? 0.04 : 0.1;
    g.color(S.color).mat(0.5); g.box(p.x, p.y, z / 2, w, y1 + 0.6 - p.y, z); glass(g, D.curtain, p.x, p.y + 0.45, w - 0.3, p.h - 0.55, z + 0.03, 0.62, { kind: KINDS.GLASS_FAR, curtain: false, lit: p.lit });
  }
  if (S.sign && g.lod < 2) { const sw = Math.min(w - 0.2, 0.46 * S.sign.ratio), z = 0.128; g.sign(S.sign, [p.x - sw / 2, y1 + 0.05, z], [p.x + sw / 2, y1 + 0.05, z], [p.x - sw / 2, y1 + 0.05 + sw / S.sign.ratio, z]); }
  if (S.awning) awning(g, x0 + 0.05, x0 + w - 0.05, y1 - 0.02, 0.13, 1.25, S.awning, S.awning2 || [0.66, 0.64, 0.58]);
}

const CRUST = [[0.36, 0.16, 0.05], [0.28, 0.11, 0.032], [0.43, 0.22, 0.08]];
/** Marchandises de la vitrine, selon l'enseigne, de x0 à x1 sur une tablette à la hauteur y (profondeur 14 cm autour de z). */
function wares(g, rnd, text, x0, x1, y, z) {
  const loaf = (x, r) => { g.color(pick(rnd, CRUST), 0.8 + 0.4 * rnd()).mat(0.8); g.ball(x, y + 0.045, z, r, 0.048, 0.062, 10);
    g.color([0.62, 0.46, 0.27]).mat(0.9); for (const d of [-0.5, 0, 0.5]) g.bar([x + d * r - 0.014, y + 0.092 - 0.03 * d * d, z - 0.026], [x + d * r + 0.018, y + 0.088 - 0.03 * d * d, z + 0.034], 0.006, 4); };   // grignes
  const bottle = (x, dz, c, h, label) => {
    g.color(c).mat(0.12); g.lathe(x, y, z + dz, [[0.036, 0], [0.037, h * 0.6], [0.014, h * 0.78], [0.0135, h * 0.96]], 8);
    if (label) { g.color(label).mat(0.7); g.cyl(x, y + h * 0.18, z + dz, 0.0385, 0.0385, h * 0.26, 8, ''); }
    g.color([0.10, 0.02, 0.02]).mat(0.4); g.cyl(x, y + h * 0.9, z + dz, 0.0155, 0.0155, h * 0.1, 6);
  };
  // boîte ou carton : le corps, une étiquette, une bande de couleur
  const carton = (x, yb, bw, h, c, label, band) => {
    g.color(c).mat(0.75); g.box(x, yb, z, bw, h, 0.10, 0.004);
    g.color(label).mat(0.6); g.box(x, yb + h * 0.32, z + 0.05, bw * 0.62, h * 0.4, 0.003);
    g.color(band).mat(0.6); g.box(x, yb + h * 0.44, z + 0.052, bw * 0.46, h * 0.07, 0.003); g.box(x, yb + h * 0.58, z + 0.052, bw * 0.3, h * 0.045, 0.003);
  };
  const crate = (x, cw, cols) => {
    g.tex(TEX.WOOD, [0.46, 0.32, 0.18]); g.box(x, y, z, cw, 0.03, 0.13); for (const dz of [-0.062, 0.062]) for (const dy of [0.035, 0.085]) g.box(x, y + dy, z + dz, cw, 0.036, 0.008);
    const n = Math.floor(cw / 0.068), c = pick(rnd, cols);
    for (let k = 0; k < n; k++) for (const dz of [-0.03, 0.03]) { g.color(c, 0.75 + 0.5 * rnd()).mat(0.4); g.ball(x - cw / 2 + (k + 0.5) * cw / n, y + 0.115 + 0.012 * rnd(), z + dz, 0.032, 0.031, 0.031, 6); }
  };
  const KRAFT = [0.40, 0.26, 0.14], WHITE = [0.72, 0.71, 0.67], GLASS = [[0.02, 0.07, 0.025], [0.10, 0.045, 0.012], [0.03, 0.05, 0.03]], INK = [[0.03, 0.10, 0.28], [0.42, 0.04, 0.03], [0.03, 0.22, 0.10], [0.50, 0.30, 0.03]];
  const bread = /BOULANGERIE/.test(text), meat = /BOUCHERIE/.test(text), care = /PHARMACIE/.test(text), press = /PRESSE/.test(text), bikes = /CYCLES/.test(text);
  for (let x = x0; x < x1 - 0.16;) {
    const r = rnd(); let w = 0.2;
    if (bread && r < 0.45) {
      // baguettes debout dans une panière
      w = 0.26; g.color([0.34, 0.21, 0.09]).mat(0.9); g.lathe(x + w / 2, y, z, [[0.052, 0], [0.066, 0.2], [0.07, 0.21]], 10);
      for (let k = 0; k < 6; k++) { const a = k * 1.05, c = Math.cos(a) * 0.036, s = Math.sin(a) * 0.036; g.color(pick(rnd, CRUST), 0.8 + 0.4 * rnd()).mat(0.8); g.tube([[x + w / 2 + c, y + 0.02, z + s], [x + w / 2 + c * 1.6, y + 0.3, z + s * 1.3], [x + w / 2 + c * 2.4, y + 0.5 + 0.08 * rnd(), z + s * 1.5]], (t) => 0.024 * Math.sqrt(Math.max(0.12, 1 - Math.pow(Math.abs(2 * t - 1), 4))), 6); }
    } else if (bread) { w = 0.27 + 0.05 * rnd(); loaf(x + w / 2, w / 2 - 0.02); }
    else if (meat && r < 0.55) {
      // jambons et saucissons pendus à la tringle, bocaux dessous
      w = 0.24; const h = y + 1.35; g.color([0.3, 0.29, 0.28]).mat(0.35, 0.9); g.bar([x, h + 0.22, z], [x + w, h + 0.22, z], 0.006, 4);
      for (let k = 0; k < 3; k++) { const l = 0.13 + 0.06 * rnd(); g.color([0.24, 0.075, 0.05], 0.8 + 0.5 * rnd()).mat(0.6); g.ball(x + 0.05 + k * 0.07, h + 0.2 - l, z, 0.026, l, 0.026, 6); }
      g.color([0.42, 0.2, 0.09]).mat(0.25); g.cyl(x + 0.07, y, z, 0.045, 0.045, 0.12, 9); g.cyl(x + 0.17, y, z, 0.045, 0.045, 0.12, 9); g.color([0.5, 0.05, 0.04]).mat(0.6); g.cyl(x + 0.07, y + 0.12, z, 0.047, 0.047, 0.014, 9); g.cyl(x + 0.17, y + 0.12, z, 0.047, 0.047, 0.014, 9);
    } else if (press && r < 0.7) {
      // revues en présentoir
      w = 0.24; for (const [dz, dy] of [[-0.04, 0.14], [0.02, 0]]) { const c = pick(rnd, INK); g.color(WHITE).mat(0.45); g.box(x + w / 2, y + dy, z + dz, 0.21, 0.28, 0.006); g.color(c).mat(0.4); g.box(x + w / 2, y + dy + 0.215, z + dz + 0.004, 0.19, 0.045, 0.003); g.color(pick(rnd, INK), 0.6).mat(0.4); g.box(x + w / 2, y + dy + 0.03, z + dz + 0.004, 0.17, 0.16, 0.003); }
    } else if (bikes && r < 0.4) {
      // pneu pendu au mur de la vitrine
      w = 0.7; if (x + w > x1) break; const P = []; for (let k = 0; k <= 20; k++) { const a = k / 20 * 6.2832; P.push([x + 0.35 + Math.cos(a) * 0.32, y + 0.36 + Math.sin(a) * 0.32, z]); } g.color([0.018, 0.018, 0.019]).mat(0.8); g.tube(P, 0.014, 6, false);
    } else if (care || bikes || press || r < 0.3) {
      w = 0.17 + 0.09 * rnd(); const h = 0.10 + 0.09 * rnd(), n = 1 + Math.floor(rnd() * 3), c = care ? WHITE : KRAFT, i = pick(rnd, INK);
      for (let k = 0; k < n; k++) carton(x + w / 2, y + k * (h + 0.002), w - 0.02, h, c, care ? [0.55, 0.62, 0.6] : WHITE, care ? INK[2] : i);
    } else if (r < 0.65) { const c = pick(rnd, GLASS), l = rnd() < 0.8 ? [0.66, 0.62, 0.5] : null; w = 0.27; for (let k = 0; k < 3; k++) bottle(x + 0.05 + k * 0.085, (k % 2) * 0.03 - 0.015, c, 0.28 + 0.02 * (k % 2), l); }
    else { w = 0.42; if (x + w > x1) break; crate(x + w / 2, 0.4, [[0.52, 0.05, 0.03], [0.62, 0.24, 0.02], [0.28, 0.40, 0.05], [0.60, 0.48, 0.05]]); }
    x += w + 0.03 + 0.07 * rnd();
  }
}

/** Store banne rayé : de x0 à x1, accroché à la hauteur y, avancée dz, lambrequin. */
export function awning(g, x0, x1, y, z, dz, c1, c2) {
  const n = g.lod === 0 ? Math.max(4, Math.round((x1 - x0) / 0.3)) : 1, dy = 0.48, zf = z + dz;
  for (let k = 0; k < n; k++) {
    const a = x0 + (x1 - x0) * k / n, b = x0 + (x1 - x0) * (k + 1) / n;
    g.color(k % 2 ? c2 : c1).mat(0.85).masks(0.12);
    g.quad([a, y - dy, zf], [b, y - dy, zf], [b, y, z], [a, y, z]); g.quad([b, y - dy, zf], [a, y - dy, zf], [a, y - 0.004, z], [b, y - 0.004, z]);
    g.quad([a, y - dy - 0.2, zf], [b, y - dy - 0.2, zf], [b, y - dy, zf], [a, y - dy, zf]); g.quad([b, y - dy - 0.2, zf - 0.004], [a, y - dy - 0.2, zf - 0.004], [a, y - dy, zf - 0.004], [b, y - dy, zf - 0.004]);
  }
  g.masks();
  if (g.lod === 0) { M.white(g); g.bar([x0, y - dy, zf - 0.02], [x1, y - dy, zf - 0.02], 0.02, 6); for (const x of [x0 + 0.1, x1 - 0.1]) g.bar([x, y - 0.75, z - 0.05], [x, y - dy, zf - 0.03], 0.014, 5); }
}

/* ---------------------------------------------------------------- toit */

const ROOF = { canal: [TEX.CANAL, [0.38, 0.365, 0.35]], slate: [TEX.SLATE, [0.135, 0.145, 0.165]], lauze: [TEX.LAUZE, [0.25, 0.245, 0.235]], tuile: [TEX.CANAL, [0.29, 0.175, 0.14]] };

/**
 * Toit à deux pans dans le repère du faîtage (x le long du faîtage, origine au centre, y = 0 en tête de mur) : longueur W, portée P,
 * pente p, débords eave (égout) et verge (rive), kind : canal, slate ou lauze, sag : flèche du faîtage (m).
 */
export function gableRoof(g, o) {
  const { W, P, p, eave, verge, kind, sag = 0, seed = 1 } = o, [layer, col] = ROOF[kind], rnd = rng(seed + 77);
  const t = kind === 'lauze' ? 0.16 : kind === 'canal' ? 0.12 : 0.09, Z = P / 2 + eave, rise = P / 2 * p, L0 = g.lod === 0;
  const X0 = -W / 2 - (o.partyL ? 0.02 : verge), X1 = W / 2 + (o.partyR ? 0.02 : verge), nx = L0 && sag ? 6 : 1, sl = Math.hypot(1, p);
  const slab = (k = 1) => g.tex(TEX.GRANITE, [0.24, 0.235, 0.22], k * (0.7 + rnd() * 0.6));
  for (const s of [1, -1]) {
    g.push(); if (s < 0) g.turn(Math.PI);
    const xa = s > 0 ? X0 : -X1, xb = s > 0 ? X1 : -X0, L = xb - xa, north = g.m[8] < -0.2 ? 1 : 0.25;
    const yAt = (z, x) => (P / 2 - z) * p + t - sag * Math.sin(Math.PI * clamp01((x - xa) / L)) * (1 - z / Z * 0.8);
    // pan : deux rangées, la mousse gagne le bas
    g.tex(layer, col);
    const rows = L0 ? [Z, Z * 0.6, 0] : [Z, 0], ids = [];
    for (let j = 0; j < rows.length; j++) for (let i = 0; i <= nx; i++) {
      const x = xa + L * i / nx, z = rows[j]; g.masks(0, 0, 0.1, north * (j === 0 ? 0.75 : j === 1 ? 0.4 : 0.15) * (kind === 'canal' ? 0.6 : 1));
      ids.push(g.v(x, yAt(z, x), z, 0, 1, p, x, (Z - z) * sl));
    }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; g.face(ids[a], ids[a + 1], ids[a + nx + 2], ids[a + nx + 1]); }
    g.masks();
    if (g.lod < 2) {
      // chant de l'égout, sous-face, rives
      if (kind === 'slate') M.wood(g, 0.6); else g.tex(layer, col, 0.8);
      for (let i = 0; i < nx; i++) { const a = xa + L * i / nx, b = xa + L * (i + 1) / nx; g.quad([a, yAt(Z, a) - t, Z], [b, yAt(Z, b) - t, Z], [b, yAt(Z, b), Z], [a, yAt(Z, a), Z]); }
      M.wood(g, kind === 'canal' ? 0.9 : 0.55); g.quad([xb, yAt(Z, xb) - t, Z], [xa, yAt(Z, xa) - t, Z], [xa, rise, 0], [xb, rise, 0]);
      if (kind === 'canal') g.tex(layer, col, 0.85); else M.wood(g, 0.6);
      for (const [x, k] of [[xa, -1], [xb, 1]]) { const a = [x, yAt(Z, x) - t, Z], b = [x, yAt(Z, x), Z], c = [x, yAt(0, x), 0], d = [x, rise, 0]; if (k > 0) g.quad(a, d, c, b); else g.quad(d, a, b, c); }
    }
    if (L0) {
      if (kind === 'canal') { const n = Math.round(L / 0.2); for (let i = 0; i < n; i++) { const x = xa + (i + 0.5) * L / n; g.tex(TEX.GRANITE, [0.46, 0.22, 0.125], 0.6 + rnd() * 0.6); halfTile(g, x, yAt(Z, x) - 0.02, Z + 0.05 + rnd() * 0.02, 0.082, 0.42, p); } }
      if (kind === 'lauze') { const n = Math.round(L / 0.42); for (let i = 0; i < n; i++) { const x = xa + (i + 0.5) * L / n; slab(); g.push().move(x, yAt(Z, x) - 0.02, Z - 0.12).tilt(Math.atan(p)); g.box(0, 0, 0, L / n - 0.02, 0.05 + rnd() * 0.03, 0.42 + rnd() * 0.12, 0.012, ''); g.pop(); } }
      if (o.rafters) {
        M.wood(g, 0.55); const n = Math.round(W / 0.62), a = Math.atan(p);
        for (let i = 0; i <= n; i++) { g.push().move((xa + xb) / 2 - W / 2 + 0.06 + (W - 0.12) * i / n, -eave * p / 2 - 0.05, P / 2 + eave / 2).tilt(a); g.box(0, -0.07, 0, 0.075, 0.12, eave * sl + 0.1, 0.008, ''); g.pop(); }
      }
      if (o.gutter) gutter(g, xa, xb, yAt(Z, 0) - t * 0.4, Z + 0.075, o, (o.pipe || 1) * s);
    }
    g.pop();
  }
  if (g.lod === 2) return;
  // pannes apparentes en pignon (chalets), faîtage
  if (L0 && o.purlins) { M.wood(g, 0.5); for (const e of [-1, 1]) if (!(e < 0 ? o.partyL : o.partyR)) for (const z of [-0.98, -0.5, 0, 0.5, 0.98]) g.box(e * (W / 2 + verge / 2 - 0.1), (1 - Math.abs(z)) * rise - 0.26, z * P / 2, verge + 0.1, 0.24, 0.18, 0.015, ''); }
  const y = rise + t, dip = (u) => -sag * Math.sin(Math.PI * u), LR = X1 - X0;
  if (kind === 'canal' && L0) {
    const n = Math.round(LR / 0.42);
    for (let i = 0; i < n; i++) { const a = X0 + LR * i / n, b = X0 + LR * (i + 1) / n + 0.05, q = dip((i + 0.5) / n); g.tex(TEX.GRANITE, [0.46, 0.22, 0.125], 0.6 + rnd() * 0.5); g.tube([[a, y - 0.03 + q, 0], [b, y - 0.015 + q, 0]], (k) => 0.105 + 0.015 * k, 8); }
  } else if (kind === 'lauze' && L0) {
    const n = Math.round(LR / 0.5);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { slab(); g.push().move(X0 + LR * (i + 0.5) / n, y - 0.05 + dip((i + 0.5) / n) + (s > 0 ? 0.02 : 0), s * 0.13).tilt(s * Math.atan(p)); g.box(0, 0, 0, 0.47, 0.05, 0.34, 0.012, ''); g.pop(); }
  } else {
    if (kind === 'canal' || kind === 'tuile') g.tex(TEX.GRANITE, [0.42, 0.20, 0.12]); else M.zinc(g);
    g.extrude([[0.14, -0.14 * p - 0.01], [0.1, 0.03 - 0.1 * p], [0, 0.05], [-0.1, 0.03 - 0.1 * p], [-0.14, -0.14 * p - 0.01]].map(([z, h]) => [z, y + h - sag * 0.5]), X0, X1);
  }
}

// demi-tuile couchée dans la pente, tête en avant
function halfTile(g, x, y, z, r, len, p) {
  const n = 4, i0 = g.nv, c = 1 / Math.hypot(1, p), dy = p * c * len, dz = c * len;
  for (let k = 0; k <= n; k++) { const a = Math.PI * k / n, nx = Math.cos(a), ny = Math.sin(a); g.v(x + nx * r, y + ny * r, z, nx, ny, 0.25, k * 0.05, 0); g.v(x + nx * r * 0.85, y + ny * r * 0.85 + dy, z - dz, nx, ny, 0.25, k * 0.05, len); }
  for (let k = 0; k < n; k++) { const a = i0 + k * 2; g.face(a, a + 1, a + 3, a + 2); }
  const ic = g.v(x, y, z, 0, 0, 1, 0, 0), j0 = g.nv; for (let k = 0; k <= n; k++) { const a = Math.PI * k / n; g.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1, 0.1 * k, 0.1); }
  for (let k = 0; k < n; k++) g.tri(ic, j0 + k, j0 + k + 1);
}

// gouttière demi-ronde et descente au coin (side : ±1), jusqu'au sol
function gutter(g, xa, xb, y, z, o, side) {
  M.zinc(g); const r = 0.065, arc = [];
  for (let k = 0; k <= 5; k++) { const a = Math.PI * (1 + k / 5); arc.push([z + Math.cos(a) * r, y + Math.sin(a) * r]); }
  g.extrude(arc, xa, xb); g.extrude(arc.slice().reverse(), xa, xb);
  const over = (xb - xa - o.W) / 2, x = side > 0 ? xb - 0.25 : xa + 0.25, wx = side > 0 ? xb - over - 0.1 : xa + over + 0.1, zw = o.P / 2 + 0.07;
  g.tube([[x, y - r, z], [x, y - 0.18, z], [wx, y - 0.25 - (z - zw) * 0.6, zw], [wx, -o.down + 0.06, zw]], 0.042, 7);
}

function chimney(g, D, x, z, y0, y1) {
  if (D.brick) g.tex(TEX.BRICK, D.wall); else if (D.st === 'montagne') M.stone(g); else g.tex(TEX.PLASTER, D.wall, 0.95);
  g.masks(0.25, 0, 0.8, 0.2); g.box(x, y0, z, 0.62, y1 - y0, 0.5, 0.015); g.masks();
  if (g.lod > 1) return;
  M.granite(g, 0.9); g.masks(0.4, 0, 0.8); g.box(x, y1, z, 0.76, 0.09, 0.64, 0.012, ''); g.masks();
  if (D.st === 'montagne') { M.granite(g, 0.8); for (const s of [-1, 1]) g.box(x + s * 0.2, y1 + 0.09, z, 0.09, 0.22, 0.34); g.box(x, y1 + 0.31, z, 0.7, 0.06, 0.6, 0.01, ''); return; }
  for (const s of [-1, 1]) { g.tex(TEX.GRANITE, [0.36, 0.17, 0.10]); g.cyl(x + s * 0.15, y1 + 0.09, z, 0.10, 0.075, 0.32, 8, ''); g.color([0.008, 0.008, 0.008]).mat(0.9); g.disc(x + s * 0.15, y1 + 0.38, z, 0.07, 8, 1); }
}

function dormer(g, D, x) {
  const w = 1.35, h = 1.45, dep = h / D.pitch + 0.3;
  g.push().move(x, D.H + 0.55 * D.pitch, -0.55);
  if (D.brick) g.tex(TEX.BRICK, D.wall); else g.tex(TEX.PLASTER, D.wall);
  g.masks(0.3, 0, 0.4); g.box(0, 0, -dep / 2, w, h, dep, 0.015, 'bt'); g.masks();
  g.tex(TEX.GRANITE, D.trim); for (const s of [-1, 1]) g.box(s * 0.53, 0.06, 0.015, 0.14, h - 0.06, 0.05, 0.01); g.box(0, h - 0.16, 0.02, w + 0.06, 0.16, 0.07, 0.01); g.box(0, 0, 0.04, w + 0.06, 0.08, 0.12, 0.01);
  glass(g, D.curtain, 0, 0.1, 0.9, h - 0.28, 0.012, 0.33, { kind: KINDS.GLASS_FAR });
  g.move(0, h, -dep / 2, Math.PI / 2);
  gableRoof(g, { W: dep, P: w, p: 0.8, eave: 0.14, verge: 0.14, kind: 'slate' });
  g.pop();
}

/* ---------------------------------------------------------------- balcons */

function balconyWood(g, D) {
  const w = D.w - 0.3, y = D.base + FLOOR - 0.06, dz = 0.95;
  M.wood(g, 0.6); g.box(0, y - 0.09, dz / 2, w, 0.09, dz, 0.01, '');
  if (g.lod > 0) { g.tex(TEX.BOARDS, [0.15, 0.085, 0.045]); g.box(0, y + 0.08, dz - 0.05, w, 0.86, 0.05); return; }
  const n = Math.max(2, Math.round(w / 2.4));
  for (let k = 0; k <= n; k++) { const x = -w / 2 + 0.07 + (w - 0.14) * k / n; g.box(x, y, dz - 0.06, 0.12, 2.35, 0.12, 0.012); g.box(x, y - 0.24, dz / 2, 0.12, 0.16, dz, 0.012, ''); g.push().move(x, y - 0.75, 0.05).tilt(0.95); g.box(0, 0, 0, 0.09, 0.85, 0.09, 0.008, ''); g.pop(); }
  g.box(0, y + 0.92, dz - 0.06, w, 0.08, 0.14, 0.01, ''); g.box(0, y + 0.08, dz - 0.06, w, 0.06, 0.06, 0, '');
  g.tex(TEX.BOARDS, [0.20, 0.12, 0.065]);
  const m = Math.round(w / 0.155); for (let k = 0; k < m; k++) g.box(-w / 2 + (k + 0.5) * w / m, y + 0.13, dz - 0.055, 0.108, 0.8, 0.024, 0, 'bt');
  for (let k = 0; k < n; k++) if ((D.seed >> k) % 4 !== 0) flowerBox(g, D, -w / 2 + (k + 0.5) * w / n, y + 0.72, dz + 0.10, w / n - 0.3, ((D.seed >> (k * 3)) % 97) / 97);
}

function balconyIron(g, D, p) {
  const w = p.w + 0.7, y = p.y - 0.02, dz = 0.62;
  M.granite(g); g.masks(0.6, 0, 0.8); g.box(p.x, y - 0.13, dz / 2, w, 0.13, dz, 0.02, ''); g.masks();
  if (g.lod > 0) return;
  for (const s of [-1, 1]) g.box(p.x + s * w * 0.36, y - 0.42, 0.16, 0.12, 0.3, 0.32, 0.03);
  M.iron(g); const F = [p.x - w / 2 + 0.03, p.x + w / 2 - 0.03], z = dz - 0.04, n = Math.round((F[1] - F[0]) / 0.12);
  for (const h of [0.08, 0.95]) { g.bar([F[0], y + h, z], [F[1], y + h, z], 0.016); for (const x of F) g.bar([x, y + h, 0], [x, y + h, z], 0.016); }
  for (let k = 0; k <= n; k++) { const x = F[0] + (F[1] - F[0]) * k / n; g.bar([x, y + 0.08, z], [x, y + 0.95, z], 0.007, 4); }
  for (const x of F) for (let q = 0.12; q < z; q += 0.12) g.bar([x, y + 0.08, q], [x, y + 0.95, q], 0.007, 4);
  flowerBox(g, D, p.x, y + 0.66, z + 0.11, w * 0.8, p.seed);
}

/* ---------------------------------------------------------------- bâtiment entier */

// souches de cheminée : pied sous le toit, tête au-dessus du faîtage
function stacks(D) {
  const { w, d, H } = D, along = D.ridge === 'x', out = [];
  for (let k = 0; k < D.chimneys; k++) {
    const off = D.chimneyX * (k ? -1 : 1), x = clampAbs(along ? off * w : off * 1.4, w / 2 - 0.5), z = along ? -d / 2 - 0.7 : -d / 2 + off * d * 0.6;
    out.push({ x, z, y0: H + D.rise - (along ? 0.7 : Math.abs(x)) * D.pitch - 0.4, y1: H + D.rise + 0.75 });
  }
  return out;
}

/** Bouches des cheminées d'un lot (repère du monde), d'où sort la fumée. */
export const chimneyTops = (l) => stacks(l.design).map((c) => ({ x: l.x + l.nz * c.x + l.nx * c.z, y: l.y + c.y1 + 0.4, z: l.z - l.nx * c.x + l.nz * c.z }));

/** Construit le bâtiment d'un terrain, à l'origine du repère courant. */
export function house(g, lot) {
  const D = lot.design || (lot.design = designHouse(lot)), { w, d, H } = D, L0 = g.lod === 0, along = D.ridge === 'x';
  for (const [face, x, z, a] of [['f', 0, 0, 0], ['r', w / 2, -d / 2, Math.PI / 2], ['k', 0, -d, Math.PI], ['l', -w / 2, -d / 2, -Math.PI / 2]]) {
    g.push().move(x, 0, z, a); wall(g, D, face, (face === 'l' || face === 'r') === along ? D.rise : 0); g.pop();
  }
  if (L0) {
    // arêtes verticales chanfreinées : la normale passe d'une façade à l'autre
    const b = 0.025, cut = D.lowTex !== D.wallTex ? D.base + FLOOR - 0.08 : 0;
    for (const [sx, sz, n1, n2] of [[1, 0, [0, 1], [1, 0]], [1, 1, [1, 0], [0, -1]], [-1, 1, [0, -1], [-1, 0]], [-1, 0, [-1, 0], [0, 1]]]) {
      const at = (n) => [sx * (w / 2 - (n[0] ? 0 : b)), sz ? -d + (n[1] ? 0 : b) : -(n[1] ? 0 : b)], pa = at(n1), pb = at(n2);
      for (const [y0, y1, low] of cut ? [[0, cut, true], [cut, H, false]] : [[0, H, false]]) {
        wallState(g, D, low).masks(y0 === 0 ? 0.6 : 0.1, 0, 1, 0);
        g.face(g.v(pa[0], y0, pa[1], n1[0], 0, n1[1], 0, y0), g.v(pb[0], y0, pb[1], n2[0], 0, n2[1], b, y0), g.v(pb[0], y1, pb[1], n2[0], 0, n2[1], b, y1), g.v(pa[0], y1, pa[1], n1[0], 0, n1[1], 0, y1));
      }
    }
    if (D.quoins) {
      const top = D.wood ? D.base + FLOOR - 0.15 : H - (D.genoise ? 0.3 : 0.05), n = Math.floor(top / 0.34);
      g.tex(TEX.GRANITE, D.trim).masks(0.15, 0, 0.9);
      for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const long = k % 2 === 0; g.box(s * (w / 2 - (long ? 0.24 : 0.14) + 0.015), k * top / n + 0.006, -(long ? 0.14 : 0.24) + 0.015, long ? 0.5 : 0.3, top / n - 0.012, long ? 0.3 : 0.5, 0.014); }
    }
    if (D.type !== 'barn' && D.lowTex !== TEX.RUBBLE && !lot.shop) {
      // soubassement, interrompu aux portes
      const O = openings(D, 'f').filter((p) => p.y < D.base).map((p) => [p.x - p.w / 2 - 0.12, p.x + p.w / 2 + 0.12]).sort((a, c) => a[0] - c[0]);
      let x = -w / 2 - 0.02; g.tex(TEX.GRANITE, D.trim, 0.72).masks(0.9, 0, 0.7, 0.3);
      for (const [a, c] of [...O, [w / 2 + 0.02, 0]]) { if (a - x > 0.1) g.box((a + x) / 2, 0, 0, a - x, D.base, 0.08, 0.015); x = c; }
    }
    g.masks();
    if (D.genoise) for (const [k, y, z] of [[0, H - 0.13, 0.08], [1, H - 0.26, 0.04]]) {
      // deux rangs de tuiles en encorbellement sous l'égout
      g.tex(TEX.PLASTER, D.wall, 1.05).box(0, y, z / 2, w, 0.13, z, 0, ''); const n = Math.round(w / 0.17);
      for (let i = 0; i < n; i++) { g.tex(TEX.GRANITE, [0.48, 0.23, 0.13], 0.8 + 0.4 * ((i * 7 + k * 3) % 5) / 5); halfTile(g, -w / 2 + (i + 0.5) * w / n, y + 0.02, z + 0.035, 0.07, 0.05, 0); }
    }
  }
  g.push().move(0, H, -d / 2, along ? 0 : Math.PI / 2);
  gableRoof(g, { W: along ? w : d, P: along ? d : w, p: D.pitch, eave: D.eave, verge: D.verge, kind: D.roof, sag: D.sag, seed: D.seed, rafters: !D.genoise, purlins: D.st === 'montagne', gutter: D.gutter, pipe: D.pipe, down: H, partyL: along && D.party.l, partyR: along && D.party.r });
  g.pop();
  for (const c of stacks(D)) chimney(g, D, c.x, c.z, c.y0, c.y1);
  if (g.lod === 2) return;
  for (let k = 0; k < D.dormers; k++) dormer(g, D, D.dormers === 1 ? 0 : (k ? 1 : -1) * w * 0.24);
  if (D.balcony === 'wood') balconyWood(g, D);
  if (D.balcony === 'iron') for (const p of openings(D, 'f')) if (p.kind === 'window' && p.fl === 1 && (D.type !== 'mairie' || Math.abs(p.x) < 0.5)) balconyIron(g, D, p);
  if (L0) extras(g, D);
}

// détails qui racontent : antenne, plante grimpante, tas de bois sous le balcon
function extras(g, D) {
  const { w, H } = D, rnd = rng(D.seed + 99);
  if (D.antenna && D.type !== 'barn') { M.galva(g, 0.7); const x = w * 0.28, z = -D.d / 2, y = H + D.rise; g.bar([x, y - 0.3, z], [x, y + 1.9, z], 0.018, 5); for (let k = 0; k < 6; k++) g.bar([x - 0.35 + k * 0.03, y + 1.75, z - 0.5 + k * 0.2], [x + 0.35 - k * 0.03, y + 1.75, z - 0.5 + k * 0.2], 0.006, 3); g.bar([x, y + 1.75, z - 0.55], [x, y + 1.75, z + 0.55], 0.01, 4); }
  if (D.vine) {
    const s = rnd() < 0.5 ? -1 : 1, x = s * (w / 2 - 0.35), top = Math.min(H - 0.7, 3.6 + rnd() * 1.6), sud = D.st === 'sud';
    M.wood(g, 0.6); g.tube([[x, -0.1, 0.1], [x - s * 0.08, 1.0, 0.08], [x + s * 0.05, 2.0, 0.07], [x - s * 0.4, top - 0.3, 0.06]], (t) => 0.05 * (1 - 0.6 * t), 5);
    for (let k = 0; k < 11; k++) { const t = k / 10; g.clump(rnd, x - s * t * t * 1.5, 0.8 + t * (top - 0.6), 0.09, 0.40 + 0.25 * t, 0.42, 0.13, 34, 0.12, [sud ? [0.07, 0.12, 0.03] : [0.06, 0.105, 0.03], [0.38, 0.12, 0.38]], sud ? 0.22 : 0.03); }
  }
  if (D.st === 'montagne' && D.type === 'house' && !D.lot.shop && rnd() < 0.6) woodPile(g, rnd, w * 0.30, 0, 0.32, Math.min(2.2, w * 0.28), 1.2);
}

/** Bûches empilées (bouts visibles) : largeur w, hauteur h, posées en (x, y, z). */
export function woodPile(g, rnd, x, y, z, w, h) {
  const r = 0.085, nx = Math.floor(w / (r * 2.05)), ny = Math.floor(h / (r * 1.8)), n = 6;
  if (g.lod > 0) { g.tex(TEX.WOOD, [0.30, 0.21, 0.12]); g.box(x, y, z, w, h, 0.5); return; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (j > ny - 3 && rnd() < 0.3) continue;
    const cx = x - w / 2 + r + (i + (j % 2) / 2) * r * 2.05, cy = y + r + j * r * 1.76, q = r * (0.78 + rnd() * 0.24), zf = z + 0.25 + (rnd() - 0.5) * 0.06;
    const ring = (f) => { for (let k = 0; k <= n; k++) { const a = k / n * 6.2832 + j; f(Math.cos(a), Math.sin(a), k * 0.08); } };
    g.tex(TEX.WOOD, [0.15, 0.115, 0.085], 0.8 + rnd() * 0.4); const i0 = g.nv;
    ring((c, s, u) => { g.v(cx + c * q, cy + s * q, zf, c, s, 0, u, 0); g.v(cx + c * q, cy + s * q, z - 0.25, c, s, 0, u, 0.5); });
    for (let k = 0; k < n; k++) { const a = i0 + k * 2; g.face(a, a + 1, a + 3, a + 2); }
    g.color([0.42, 0.29, 0.16], 0.75 + rnd() * 0.5).mat(0.85); const c0 = g.v(cx, cy, zf, 0, 0, 1, 0, 0), j0 = g.nv;
    ring((c, s) => g.v(cx + c * q, cy + s * q, zf, 0, 0, 1, 0, 0)); for (let k = 0; k < n; k++) g.tri(c0, j0 + k, j0 + k + 1);
  }
}
