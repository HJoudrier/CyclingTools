/* Virtual Ride 3D Réaliste — plan des villages : où va chaque bâtiment, lampadaire, banc, fanion et spectateur. Règles déterministes (graine
   du village), sans géométrie ni navigateur (essayé sous Node). Les portions de route habitées viennent du paysage partagé ; ici, leur mise
   en scène :
   - l'entrée est aérée (maisons en retrait, jardins, murets, grange), le cœur est dense (façades mitoyennes sur le trottoir), et au centre
     la place, seul grand vide : l'église au fond, dans l'axe, fontaine, mairie en face — le regard se repose avant de repartir ;
   - la rue forme deux lignes de fuite (trottoirs, égouts des toits, guirlandes, lampadaires alternés) vers le clocher, plus haut que tout ;
   - les objets à taille humaine (portes, bancs, bicyclettes) donnent l'échelle ; rien n'entre dans la chaussée. */
import { rng } from './build-kit.js';
import { designHouse, openings } from './build-house.js';

export const SHOPS = [
  { t: 'BOULANGERIE', c: [0.18, 0.075, 0.03], a: [0.50, 0.10, 0.06] }, { t: 'CAFÉ DU COL', c: [0.03, 0.09, 0.07], a: [0.05, 0.16, 0.12], cafe: true },
  { t: 'ÉPICERIE', c: [0.05, 0.11, 0.04], a: [0.10, 0.26, 0.09] }, { t: 'TABAC · PRESSE', c: [0.28, 0.03, 0.025], a: null }, { t: 'PHARMACIE', c: [0.02, 0.14, 0.06], a: null },
  { t: 'RESTAURANT DES CYCLISTES', c: [0.24, 0.17, 0.08], a: [0.42, 0.32, 0.12], cafe: true }, { t: 'BOUCHERIE · CHARCUTERIE', c: [0.20, 0.02, 0.02], a: [0.46, 0.05, 0.05] }, { t: 'CYCLES · RÉPARATION', c: [0.03, 0.06, 0.14], a: null },
];

/** Outils de placement le long de la route : position, sol, collisions. */
export class Site {
  /** ground(x, z) : altitude du sol affiché (défaut : le relief partagé, que le monde réaliste retaille près de la route). */
  constructor({ L, route, path, halfAt, ground }) { this.L = L; if (ground) this.ground = ground; this.route = route; this.path = path; this.half = L.roadHalf; this.halfAt = halfAt || (() => L.roadHalf); this.boxes = []; this._q = {}; this._o = {}; this._n = {}; }

  /** Point à l'abscisse s, à lat m de l'axe (+ à droite) ; y : altitude de la chaussée ; tx, tz ; nx, nz : vers la route. */
  at(s, lat) {
    const q = this.path.sample(s, this._q), k = lat < 0 ? -1 : 1;
    return { s, lat, x: q.x + q.rx * lat, y: q.y, z: q.z + q.rz * lat, tx: q.tx, tz: q.tz, nx: -q.rx * k, nz: -q.rz * k };
  }
  ground(x, z) { return this.L.heightAt(x, z); }

  /** Sur la chaussée, que ce soit celle de ce passage ou d'un autre (carrefour, circuit) ? */
  onRoad(x, z, margin = 0.25) { const q = this.route.nearest(x, z, 6, this._n); return q.i >= 0 && q.d < this.halfAt(q.i * this.route.spacing) + margin; }

  /** Route déjà parcourue plus tôt (tour suivant, retour) ? Son décor y est déjà. */
  again(s) { const { dup, n, spacing, piste } = this.route; if (piste && s > piste.s0 - 8) return true; return !!dup && !!dup[Math.max(0, Math.min(n - 1, Math.round(s / spacing)))]; }

  /** Rectangle orienté libre ? (route et ses autres passages, eau, bâtiments déjà posés) ; margin : distance au bord de la route. */
  free(b, margin = 0.4, gap = 0.3) {
    for (const o of this.boxes) if (Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r + gap && overlap(b, o, gap)) return false;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [0, 0]]) {
      const x = b.x + b.ax * i * b.hw + b.nx * j * b.hd, z = b.z + b.az * i * b.hw + b.nz * j * b.hd;
      const nr = this.route.nearest(x, z, 24, this._n);
      if (nr.i >= 0 && nr.d < this.half + margin) return false;
      const o = this.L.sample(x, z, this._o), real = this.L.real;
      if (real && (real.batiAt(x, z, gap) || real.rueAt(x, z, 0.4))) return false;
      if (o.under || o.lakeRn < 1.3 || o.dr < o.rw + 5) return false;
    }
    return true;
  }
  add(b) { this.boxes.push(b); return b; }
}

/** Rectangle : centre, normale de façade (nx, nz), demi-largeur, demi-profondeur. */
export const boxOf = (x, z, nx, nz, hw, hd) => ({ x, z, nx, nz, ax: nz, az: -nx, hw, hd, r: Math.hypot(hw, hd) });

/** Deux rectangles orientés se touchent-ils à moins de gap m ? (axes séparateurs) */
export function overlap(a, b, gap = 0) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ux, uz] of [[a.ax, a.az], [a.nx, a.nz], [b.ax, b.az], [b.nx, b.nz]]) {
    const ra = Math.abs(a.ax * ux + a.az * uz) * a.hw + Math.abs(a.nx * ux + a.nz * uz) * a.hd, rb = Math.abs(b.ax * ux + b.az * uz) * b.hw + Math.abs(b.nx * ux + b.nz * uz) * b.hd;
    if (Math.abs(dx * ux + dz * uz) >= ra + rb + gap) return false;
  }
  return true;
}

export const WALK = 2.3;      // m : bord extérieur du trottoir depuis le bord de la chaussée

/**
 * Plan d'un village. Renvoie { lots, church, square, props, lamps, garlands, walls, crowd, core: [s0, s1] } ; un lot :
 * {type (house, barn, back), x, y, z (pied de façade), nx, nz, w, d, floors, style, seed, party, shop, s, side, doorDrop, under}.
 */
export function planVillage(site, v) {
  const { half, path } = site, sp = site.route.spacing, rnd = rng(v.seed || 1), south = v.style === 'sud';
  const s0 = v.i0 * sp, s1 = v.i1 * sp, sc = v.ic * sp, coreR = Math.min(115, (s1 - s0) * 0.32), style = v.style;
  const P = { v, style, lots: [], props: [], lamps: [], garlands: [], walls: [], crowd: [], s0, s1, core: [sc - coreR, sc + coreR] };
  const place = (t, p, o = {}) => { const q = Object.assign({ t, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.nx, p.nz) }, o); q.yaw += o.dyaw || 0; P.props.push(q); return q; };
  const local = (l, x, z, y = 0) => ({ x: l.x + l.nz * x + l.nx * z, y: l.y + y, z: l.z - l.nx * x + l.nz * z, nx: l.nx, nz: l.nz });

  // la place et son église, d'un côté ; la mairie en face
  const cs = rnd() < 0.5 ? -1 : 1, cS = sc + (rnd() - 0.5) * 30, SQ = 15;
  P.square = { side: cs, s0: cS - SQ, s1: cS + SQ, lat0: half + WALK, lat1: half + 25 };
  {
    const p = site.at(cS, cs * (half + 12.5)), b = boxOf(p.x - p.nx * 12.5, p.z - p.nz * 12.5, p.nx, p.nz, 7.5, 14.5);
    P.church = { type: 'church', x: p.x, y: p.y - 0.02, z: p.z, nx: p.nx, nz: p.nz, w: 10, d: 23, style, seed: (rnd() * 4294967296) >>> 0, s: cS, side: cs, tower: rnd() < 0.5 ? -1 : 1, name: v.name };
    site.add(b);
    site.add(boxOf(site.at(cS, cs * (half + 8)).x, site.at(cS, cs * (half + 8)).z, p.nx, p.nz, SQ, 6));   // la place reste vide
  }

  // rues : des deux côtés, de l'entrée à la sortie
  const shops = SHOPS.slice(); for (let i = shops.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shops[i], shops[j]] = [shops[j], shops[i]]; }
  let number = 1;
  for (const side of [-1, 1]) {
    let s = s0 + rnd() * 8, prev = null, guard = 0;
    while (s < s1 - 4 && guard++ < 300) {
      const core = Math.abs(s - sc) < coreR, mairie = side !== cs && !P.mairie && s > cS - 7;
      const barn = !core && !mairie && rnd() < 0.16;
      const w = mairie ? 13 : barn ? 11 + rnd() * 3 : core ? 6.8 + rnd() * 4.2 : 8 + rnd() * 3.5, d = mairie ? 10 : 8 + rnd() * 3;
      const sMid = s + w / 2, retreat = core || mairie ? WALK + 0.05 + (mairie ? 1.5 : rnd() < 0.25 ? 0.5 : 0) : 4.5 + rnd() * 4.5, p = site.at(sMid, side * (half + retreat));
      const b = boxOf(p.x - p.nx * d / 2, p.z - p.nz * d / 2, p.nx, p.nz, w / 2, d / 2);
      if (!site.free(b, core ? WALK - 0.4 : 2.5, core ? -0.35 : 1.0)) { s += 2.5; prev = null; continue; }
      site.add(b);
      // assise : la façade suit la pente de la rue ; le point haut commande, les fondations rattrapent
      const ya = path.sample(s, site._q).y, yb = path.sample(s + w, site._q).y, hi = Math.max(ya, yb), base = hi + (core ? 0.12 : -0.05);
      const floors = mairie ? 2 : barn ? 2 : core ? 2 + (rnd() < (south ? 0.45 : 0.3) ? 1 : 0) : 1 + (rnd() < 0.65 ? 1 : 0);
      const lot = { type: mairie ? 'mairie' : barn ? 'barn' : 'house', x: p.x, y: base, z: p.z, nx: p.nx, nz: p.nz, w, d, floors, style, seed: (rnd() * 4294967296) >>> 0, party: {}, s: sMid, side, core, under: hi - Math.min(ya, yb) + 1.2, doorDrop: base - (p.y + (core ? 0.12 : -0.12)), number: number++ };
      if (prev && core && s - prev.end < 0.3) {
        // mitoyenneté : côté gauche ou droit vu de la rue (x local = (nz, −nx))
        const right = (prev.x - lot.x) * lot.nz - (prev.z - lot.z) * lot.nx > 0; lot.party[right ? 'r' : 'l'] = true; prev.party[right ? 'l' : 'r'] = true;
      }
      lot.end = s + w;
      if (mairie) P.mairie = lot;
      else if (core && !barn && shops.length && rnd() < 0.5) { const h = shops.shift(); lot.shop = { text: h.t, color: h.c, awning: h.a, cafe: h.cafe, lit: rnd() < 0.7 }; }
      else lot.garage = !core && rnd() < 0.6;
      P.lots.push(lot);
      if (!core && !barn && !mairie) garden(P, site, lot, rnd, place, local, s, w, side, half, retreat);
      if (barn) { place('tractor', local(lot, w * 0.30, 3.0, -0.05), { dyaw: 0.4, y: site.ground(local(lot, w * 0.30, 3.0).x, local(lot, w * 0.30, 3.0).z) }); for (let k = 0; k < 3; k++) { const q = local(lot, -w * 0.32 + k * 1.35, 1.4); q.y = site.ground(q.x, q.z); place('bale', q, { dyaw: rnd() * 0.3 }); } }
      if (lot.shop && lot.shop.cafe) terrace(site, lot, rnd, place, local);
      prev = lot;
      s += w + (core ? (rnd() < 0.72 ? 0.02 : 1.4 + rnd() * 2) : 4 + rnd() * 9);
      if (core && s - prev.end > 0.3) prev = null;
    }
  }
  // second rang : le village s'épaissit derrière la rue
  for (const side of [-1, 1]) for (let s = s0 + 20 + rnd() * 12; s < s1 - 20; s += 15 + rnd() * 14) {
    const w = 8 + rnd() * 3, d = 7.5 + rnd() * 2, p = site.at(s, side * (half + 21 + rnd() * 9)), a = Math.atan2(p.nx, p.nz) + (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.5, nx = Math.sin(a), nz = Math.cos(a);
    const b = boxOf(p.x - nx * d / 2, p.z - nz * d / 2, nx, nz, w / 2, d / 2);
    if (!site.free(b, 12, 1.5)) continue;
    let lo = 1e9, hi = -1e9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const h = site.ground(b.x + b.ax * i * b.hw + nx * j * b.hd, b.z + b.az * i * b.hw + nz * j * b.hd); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (hi - lo > 2.4) continue;
    site.add(b);
    P.lots.push({ type: 'house', back: true, x: p.x, y: hi - 0.02, z: p.z, nx, nz, w, d, floors: 1 + (rnd() < 0.6 ? 1 : 0), style, seed: (rnd() * 4294967296) >>> 0, party: {}, s, side, core: false, under: hi - lo + 0.8, doorDrop: 0.1 });
  }
  for (const l of P.lots) l.design = designHouse(l);

  // la place : fontaine, monument, bancs autour, terrasse d'arbres en bacs, vélos posés contre la fontaine
  const sq = (ds, lat) => site.at(cS + ds, cs * (half + WALK + lat));
  const S = (t, ds, lat, o) => { const p = sq(ds, lat); p.y += 0.10; return place(t, p, o); };
  S('fountain', -7.5, 5.2); S('bikeLean', -5.2, 4.6, { dyaw: 1.2, c: 1 }); S('bikeLean', -9.9, 5.6, { dyaw: -1.8, c: 3 });
  S('memorial', 9.2, 6.2);
  for (const [ds, lat, a] of [[-11.5, 3.6, 1.2], [-7.6, 8.4, 0], [6.4, 4.4, 1.57], [12.2, 5.4, -1.4]]) S('bench', ds, lat, { dyaw: a });
  for (const ds of [-13.8, -3.4, 3.4, 13.8]) S('planter', ds, 1.0, { c: Math.floor(rnd() * 5) });
  for (const [ds, lat, a] of [[12.4, 14.5, 0.1], [9.4, 14.8, -0.05]]) S('car', ds, lat, { dyaw: a, c: Math.floor(rnd() * 8) });
  S('bin', -13.2, 2.2); S('flagpole', 5.2, 9.3, { c: 0 });
  // lampadaires : en quinconce, une lanterne tous les 24 m dans le cœur, un mât aux entrées
  for (let s = s0 + 10, k = 0; s < s1; s += 24, k++) {
    const side = k % 2 ? -1 : 1, core = Math.abs(s - sc) < coreR, p = site.at(s, side * (site.halfAt(s) + (core ? 0.72 : 1.5)));
    if (!core && P.lots.some((l) => !l.back && Math.abs(l.s - s) < 1 && l.side === side)) continue;
    P.lamps.push(place(core ? 'lantern' : 'mast', p, { y: p.y + (core ? 0.13 : -0.12), s }));
  }
  // guirlandes de fanions, d'une façade à l'autre, là où deux façades se font face
  const facade = (s, side) => P.lots.find((l) => !l.back && l.side === side && l.core && l.floors > 1 && Math.abs(l.s - s) < l.w / 2 - 0.5);
  for (let s = P.core[0] + 6, last = -99; s < P.core[1]; s += 3) {
    if (s - last < 20) continue;
    const a = facade(s, -1), b = facade(s, 1); if (!a || !b) continue;
    const pa = site.at(s, -(half + WALK)), pb = site.at(s, half + WALK), y = pa.y + 5.7 + rnd() * 0.5;
    P.garlands.push({ a: [pa.x, y, pa.z], b: [pb.x, y, pb.z], seed: Math.floor(rnd() * 1e6), banner: P.garlands.length === 1 }); last = s;
  }
  // petits objets du trottoir du cœur, contre les façades
  for (const l of P.lots) {
    if (l.back || !l.core || l.shop) continue;
    const r = rnd(), x = (rnd() < 0.5 ? -1 : 1) * (l.w / 2 - 0.7), g = (t, xx, z, o) => place(t, local(l, xx, z, -(l.doorDrop || 0)), o);
    if (r < 0.28) g('pots', x, 0.42, { c: Math.floor(rnd() * 5), sd: Math.floor(rnd() * 3) }); else if (r < 0.40) g('bikeLean', x * 0.8, 0.30, { dyaw: Math.PI / 2, c: Math.floor(rnd() * 6) }); else if (r < 0.50) g('bench', x * 0.6, 0.5); else if (r < 0.58) g('binWheel', x, 0.5, { c: Math.floor(rnd() * 2) }); else if (r < 0.66) g('mailbox', x, 0.12);
  }
  // public : au bord du trottoir, serré au cœur du village et sur la place
  const n = Math.round((s1 - s0) * 0.26);
  for (let k = 0; k < n; k++) {
    const t = rnd() + rnd() - 1, s = sc + t * (s1 - s0) * 0.48, side = rnd() < 0.5 ? -1 : 1, core = Math.abs(s - sc) < coreR, p = site.at(s, side * (site.halfAt(s) + 0.75 + rnd() * rnd() * (core ? 1.2 : 1.5)));
    if (P.lamps.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.6)) continue;
    P.crowd.push({ x: p.x, y: p.y, z: p.z, gy: core ? p.y + 0.14 : undefined, yaw: Math.atan2(p.nx, p.nz) + (rnd() - 0.5) * 0.8, up: rnd() < 0.28 });
  }
  return P;
}

// jardin d'une maison en retrait : muret ou haie sur la rue avec portillon, allée, voiture, boîte aux lettres
export function garden(P, site, lot, rnd, place, local, s, w, side, half, retreat) {
  const kind = rnd(), lat = half + 2.4, gate = 0.5 * w * (rnd() - 0.5), a = s - 2, b = s + w + 2;
  if (kind < 0.75) P.walls.push({ kind: kind < 0.35 ? 'stone' : kind < 0.55 ? 'hedge' : 'picket', side, lat, s0: a, s1: b, gate: [s + w / 2 + gate - 1.4, s + w / 2 + gate + 1.4], h: kind < 0.35 ? 0.85 : 1.05 });
  const gy = (q) => { q.y = site.ground(q.x, q.z); return q; };
  place('mailbox', gy(local(lot, (side > 0 ? 1 : -1) * gate + 1.9, retreat - 2.15)));
  if (lot.garage && retreat > 6) place('car', gy(local(lot, w / 2 - 1.6, retreat - 4.4)), { dyaw: Math.PI + (rnd() - 0.5) * 0.1, c: Math.floor(rnd() * 8) });
  if (rnd() < 0.5) place('pots', gy(local(lot, -w / 2 + 0.6, 0.6)), { c: Math.floor(rnd() * 5), sd: Math.floor(rnd() * 3) });
  if (rnd() < 0.3) place('gardenTable', gy(local(lot, -w * 0.25, 2.4)), { dyaw: rnd() });
  if (rnd() < 0.25) place('laundry', gy(local(lot, w / 2 + 1.6, -1.5)), { dyaw: 1.5, c: 0 });
}

// terrasse de café sur le trottoir : guéridons et parasols contre la façade
function terrace(site, lot, rnd, place, local) {
  const n = Math.max(2, Math.floor(lot.w / 2.6));
  for (let k = 0; k < n; k++) { const x = -lot.w / 2 + 1.2 + k * (lot.w - 2.4) / (n - 1); place('cafeTable', local(lot, x, 0.95, -(lot.doorDrop || 0)), { dyaw: rnd() * 3, c: 0 }); }
  place('chalkboard', local(lot, lot.w / 2 - 0.35, 1.5, -(lot.doorDrop || 0)), { dyaw: 0.4 });
}

/** Fenêtres éclairées la nuit d'un lot, côté rue, dans le repère du monde (contrat de js/lights-sources.js). */
export function litWindows(lot) {
  if (lot.back) return [];
  return openings(lot.design, 'f').filter((p) => p.lit).map((p) => ({ x: lot.x + lot.nz * p.x, y: lot.y + p.y + p.h / 2, z: lot.z - lot.nx * p.x, nx: lot.nx, nz: lot.nz, w: p.w, h: p.h, kelvin: p.kind === 'shop' ? 3200 : 2500 + 100 * Math.floor(p.seed * 6) }));
}

/** Emprise d'un bâtiment (contrat de js/heightfield.js). */
export function footprint(l) {
  const top = l.type === 'church' ? l.y + 13 : l.y + l.design.top, d = l.d / 2;
  return { x: l.x - l.nx * d, z: l.z - l.nz * d, yaw: Math.atan2(l.nx, l.nz), hw: l.w / 2, hd: d, top };
}
