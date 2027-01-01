/* Virtual Ride 3D Réaliste — mise en scène des abords hors des villages (PCG à règles, déterministe d'après la graine du monde). Chaque
   règle lit le paysage partagé (nature du sol, dénivelé, virages, pentes, côtés en surplomb) avant de poser :
   - des lignes qui accompagnent la route et mènent l'œil : ligne électrique de vallée, clôtures de pré, murets, lisses de bois ;
   - la signalisation d'une vraie route : virages, chevrons des lacets, pente, départementale, entrées et sorties, nom et altitude du col ;
   - des scènes : ferme isolée et son tracteur, bois coupé en lisière, belvédère et son banc, campement des derniers kilomètres d'un
     grand col (camping-cars, tentes, drapeaux), aire d'arrivée (podium, tribune, voitures et motos de l'organisation) ;
   - entre elles, rien : les longues portions vides font exister les autres.
   Les ouvrages en ligne vont au flux (js/build-stream.js), les objets répétés au lot instancié (js/props-batch.js). */
import { trad } from './langue.js';
import { dryWall, fence, powerLine } from './build-lines.js';
import { house, designHouse, chimneyTops } from './build-house.js';
import { boxOf, footprint } from './village-plan.js';
import { M, hash2 } from './build-kit.js';

const V0 = { r: 0, g: 0, b: 0, copy() { return this; }, lerp() { return this; }, multiplyScalar() { return this; }, setRGB() { return this; }, offsetHSL() { return this; } };   // la couleur du sol n'intéresse pas ces règles

/**
 * Plus long passage de [s0, s1] où une clôture tient au sol : dy(s) donne l'écart au niveau de la route, ou null là où rien ne peut se
 * poser ; un ressaut de plus d'un mètre d'un pas au suivant (2,5 m) coupe le passage. Renvoie [a, b], vide (a = b) si rien ne convient.
 */
export function holds(dy, s0, s1, step = 2.5) {
  const n = Math.max(1, Math.round((s1 - s0) / step)); let best = [s0, s0], a = null, prev = 0;
  for (let k = 0; k <= n; k++) {
    const s = s0 + (s1 - s0) * k / n, v = dy(s);
    if (v === null) { a = null; continue; }
    if (a === null || Math.abs(v - prev) > 1) a = s;
    if (s - a > best[1] - best[0]) best = [a, s];
    prev = v;
  }
  return best;
}

export class Props {
  constructor(world) {
    this.world = world;
    const R = this.R = world.roadside, D = this.D = R.decor;
    this.S = D.site; this.A = D.signs; this.L = world.landscape; this.route = world.route; this.sp = world.route.spacing; this.seed = world.seed;
    this.C = window.B3D.Landscape.COVER; this._o = {}; this._sm = {};
    this.zones = (this.L.villages || []).map((v) => [v.i0 * this.sp - 25, v.i1 * this.sp + 25]);
    this._signs(); this._finish(); this._camps(); if (!this.L.real) this._farms(); this._edges(); this._power();
    D.batch.build(R.group);
  }

  /* ---------- lecture du terrain ---------- */

  inVillage(s, m = 0) { return this.zones.some(([a, b]) => s > a - m && s < b + m); }
  idx(s) { return Math.max(0, Math.min(this.route.n - 1, Math.round(s / this.sp))); }
  rail(s, side) { const i = this.idx(s); return (side < 0 ? this.L.railL : this.L.railR)[i] || this.L.bridgeMask[i]; }
  h(s, k) { return hash2(Math.round(s), this.seed * 13 + k); }
  /** Nature du sol en un point du monde. */
  cover(p) { const o = this.L.sample(p.x, p.z, this._o), h = this.L.heightAt(p.x + 1, p.z) - o.h, k = this.L.heightAt(p.x, p.z + 1) - o.h; this.L.cover(p.x, p.z, o, Math.hypot(h, k), V0); return o; }
  /** Point au sol à lat m du bord ; dy : écart au niveau de la route. */
  ground(s, side, off) { const p = this.S.at(s, side * (this.S.half + off)); p.road = p.y; p.y = this.S.ground(p.x, p.z); p.dy = p.y - p.road; return p; }
  /** Libre : ni route voisine, ni eau, ni bâtiment. */
  clear(p, hw, hd, margin = 0.6) { return this.S.free(boxOf(p.x, p.z, p.nx, p.nz, hw, hd), margin, 0.3); }
  put(t, p, o) { return this.D.batch.add(Object.assign({ t, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.nx, p.nz) + ((o && o.dyaw) || 0) }, o)); }
  part(p, r, near, far, fn, o) { return this.D.stream.add(Object.assign({ x: p.x, y: p.y, z: p.z, r, near, far, parts: [fn] }, o)); }

  /* ---------- signalisation ---------- */

  // panneau sur mât galvanisé, à droite de la chaussée du sens de la marche (rev : sens inverse) ; cells : de haut en bas
  sign(s, cells, w, h, o = {}) {
    const side = o.side || (o.rev ? -1 : 1), p = this.ground(s, side, o.off || 1.25), y0 = Math.max(p.y, p.road - 1.2), top = (o.top || 2.1) - (y0 - p.road) * 0.7, k = o.rev ? 1 : -1, A = this.A;
    if (p.road - p.y > 1.2 || this.S.again(s) || this.S.onRoad(p.x, p.z) || (this.L.real && this.L.real.batiAt(p.x, p.z, 0.3))) return;
    this.part({ x: p.x, y: p.road, z: p.z }, 2, 40, o.far || 260, (g) => {
      g.push().place(p.x, p.y, p.z, k * p.tx, k * p.tz).turn((o.turn || 0) - 0.06 * side * k); let y = top;
      M.galva(g, 0.9); g.masks(0.25); for (const x of w > 1.3 ? [-w * 0.32, w * 0.32] : [0]) g.box(x, -0.4, -0.05, 0.05, top + h * cells.length + 0.3, 0.05, 0.006, ''); g.masks();
      for (const c of cells.slice().reverse()) {
        const hh = w / c.ratio; g.sign(c, [-w / 2, y, 0], [w / 2, y, 0], [-w / 2, y + hh, 0], 0.4);
        // dos gris de même contour que la face (la cellule découpe les deux) : plaque unie
        if (!o.cut) g.sign(A.back, [w / 2, y, -0.012], [-w / 2, y, -0.012], [w / 2, y + hh, -0.012], 0.5); else { M.galva(g, 0.7); if (o.cut === 'o') { g.push().move(0, y + hh / 2, -0.012).tilt(-Math.PI / 2); g.disc(0, 0, 0, w * 0.47, 18, 1); g.pop(); } else g.tri3([w * 0.42, y + hh * 0.14, -0.012], [-w * 0.42, y + hh * 0.14, -0.012], [0, y + hh * 0.9, -0.012]); }
        y += hh + 0.04;
      }
      g.pop();
    });
  }

  _signs() {
    const R = this.route, A = this.A, L = this.L, S0 = R.iStart * this.sp, S1 = R.iEnd * this.sp;
    // villages : entrée et sortie, dans les deux sens ; limite à 50
    for (const v of L.villages || []) {
      const a = v.i0 * this.sp - 14, b = v.i1 * this.sp + 14, name = v.name || 'Village';
      this.sign(a, [A.town(name)], 1.7, 0.43, { top: 1.75 }); this.sign(a - 0.5, [A.town(name, true)], 1.7, 0.43, { top: 1.75, rev: true });
      this.sign(b, [A.town(name, true)], 1.7, 0.43, { top: 1.75 }); this.sign(b + 0.5, [A.town(name)], 1.7, 0.43, { top: 1.75, rev: true }); this.sign(a + 16, [A.limit], 0.72, 0.72, { cut: 'o' });
    }
    // virages : courbure lissée sur 12 m ; danger 90 m avant, chevrons à l'extérieur des lacets
    let last = -1e9;
    const turn = (s) => { const a = this.S.at(s - 9, 0), b = this.S.at(s + 9, 0); return Math.asin(Math.max(-1, Math.min(1, a.tx * b.tz - a.tz * b.tx))) / 18; };
    for (let s = S0 + 60; s < S1 - 60; s += 6) {
      const k = turn(s); if (Math.abs(k) < 0.028 || s - last < 60 || this.inVillage(s, 30)) continue;
      let m = s, mk = k; for (let u = s; u < s + 60; u += 4) { const q = turn(u); if (Math.abs(q) > Math.abs(mk)) { m = u; mk = q; } }
      if (s - last > 260 && s - 90 > S0 && !this.inVillage(s - 90)) this.sign(s - 90, [mk > 0 ? A.bendR : A.bendL], 1.0, 1.0, { cut: 't' });
      if (Math.abs(mk) > 0.045) {
        const out = mk > 0 ? -1 : 1, r = 1 / Math.abs(mk), n = r < 14 ? 4 : 3;
        for (let j = 0; j < n; j++) { const u = m + (j - (n - 1) / 2) * 6.5, p = this.S.at(u, out * (this.S.half + 1.35)), cell = A.chevron, flip = mk < 0; if (this.S.again(u) || this.S.onRoad(p.x, p.z, 0.6)) continue; p.g = this.S.ground(p.x, p.z);
          this.part(p, 1, 36, 240, (g) => { g.push().place(p.x, p.y, p.z, p.nx * 0.75 - p.tx * 0.66, p.nz * 0.75 - p.tz * 0.66); M.galva(g, 0.9); g.box(0, Math.max(-2, p.g - p.y) - 0.3, -0.05, 0.05, 1.5 - Math.max(-2, p.g - p.y), 0.05); const c = flip ? { u0: cell.u1, u1: cell.u0, v0: cell.v0, v1: cell.v1 } : cell; g.sign(c, [-0.36, 0.75, 0], [0.36, 0.75, 0], [-0.36, 1.47, 0], 0.4); g.sign(A.back, [0.36, 0.75, -0.012], [-0.36, 0.75, -0.012], [0.36, 1.47, -0.012], 0.5); g.pop(); }); }
      }
      last = m + 20; s = Math.max(s, m);
    }
    // pentes : au pied des côtes ; balise de route départementale ; nom et altitude au sommet
    const road = 'D ' + (100 + this.seed % 830);
    for (let s = S0 + 420; s < S1; s += 2600) if (!this.inVillage(s)) this.sign(s, [A.road(road)], 0.62, 0.27, { top: 1.0, off: 1.5 });
    R.climbs.forEach((c, i) => {
      const a = S0 + c.d0, b = S0 + c.d1, p = Math.max(4, Math.min(18, Math.round(c.gain / Math.max(1, c.length) * 100)));
      if (!this.inVillage(a + 30)) this.sign(a + 30, [A.slope(p)], 1.0, 1.0, { cut: 't' });
      if (c.cat > 2 && c.gain < 180) return;
      const top = Math.min(S1 - 12, b + 6), alt = Math.round(R.y[this.idx(b)] + (R.altOffset || 0)); this.sign(top, [A.col(L.climbNames[i] || trad('Col'), alt)], 1.9, 1.1, { top: 1.0, off: 2.2, turn: 0.35, far: 420 });
    });
  }

  /* ---------- lignes ---------- */

  // clôtures et murets : par tronçons, là où un pré borde la route
  _edges() {
    const R = this.route, C = this.C, LEN = 45, south = this.L.bio.south, end = R.iEnd * this.sp;
    for (const side of [-1, 1]) for (let s = R.iStart * this.sp + 10; s < end - LEN; s += LEN) {
      const zone = Math.floor(s / 380), z = hash2(zone, this.seed + side * 5); if (z > 0.62) continue;       // un peu moins de deux tronçons sur trois ; le reste respire
      if (this.inVillage(s, LEN) || this.R.L.bridgeMask[this.idx(s)]) continue;
      const off = 4.2, [a, b] = holds((u) => {
        const p = this.ground(u, side, off); if (this.S.again(u) || this.rail(u, side) || Math.abs(p.dy) > 2.6 || !this.clear(p, 0.5, 0.5)) return null;
        const e = this.ground(u, side, off + 1), c = this.cover(p).cover; return Math.abs(e.y - p.y) < 0.9 && (c === C.MEADOW || c === C.ALPINE || c === C.ORCHARD || c === C.VINEYARD) ? p.dy : null;
      }, s, s + LEN * (this.h(s, 3) < 0.18 ? 0.86 : 1));
      if (b - a < 12) continue;
      const alt = R.y[this.idx(s)], kind = z < 0.16 || (south && z < 0.34) ? 'wall' : alt > 900 && z < 0.42 ? 'rail' : 'wire', lat = this.S.half + off, p = this.S.at((a + b) / 2, side * lat), sd = Math.round(s) * 2 + (side > 0 ? 1 : 0);
      this.part(p, (b - a) / 2 + 1, kind === 'wall' ? 16 : 22, kind === 'wire' ? 190 : 320, (g) => (kind === 'wall' ? dryWall(g, this.S, side, lat, a, b, 0.72 + 0.2 * this.h(s, 4), sd) : fence(g, this.S, side, lat, a, b, kind, sd)));
    }
  }

  // ligne électrique de vallée : change de côté selon les places libres, saute les virages serrés
  _power() {
    const R = this.route, C = this.C, SP = 46, end = R.iEnd * this.sp, off = 8.5; let side = hash2(this.seed, 9) < 0.5 ? -1 : 1, pts = [];
    const flush = () => {
      if (pts.length > 3) for (let k = 0; k < pts.length; k += 4) {
        const seg = pts.slice(k, k + 5), m = seg[Math.floor(seg.length / 2)], draw = seg.map((p, j) => Object.assign({}, p, { draw: j < 4 || k + 4 >= pts.length, link: j < 4 }));
        this.part({ x: m.x, y: m.y + 5, z: m.z }, SP * 2.2 + 8, 40, 520, (g) => powerLine(g, draw, this.seed));
      }
      pts = [];
    };
    for (let s = R.iStart * this.sp + 40; s < end; s += SP) {
      const p = this.ground(s, side, off), alt = R.y[this.idx(s)], wild = hash2(Math.floor(s / 1900), this.seed + 71) > 0.6;
      const c = wild || this.S.again(s) || alt > 1500 || Math.abs(p.dy) > 5 || this.inVillage(s, 12) || !this.clear(p, 0.5, 0.5) ? -1 : this.cover(p).cover;
      if (c < 0 || c === C.FOREST || c === C.ROCK || c === C.SAND || (pts.length && Math.abs(Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) - SP) > 9)) { flush(); if (this.h(s, 12) < 0.3) side = -side; continue; }
      pts.push(p);
    }
    flush();
  }

  /* ---------- scènes ---------- */

  // fermes isolées (grange, tracteur, bottes), bois coupé en lisière, belvédères
  _farms() {
    const R = this.route, C = this.C, S0 = R.iStart * this.sp, end = R.iEnd * this.sp;
    for (let s = S0 + 260, last = -1e9; s < end - 200; s += 55) {
      if (this.inVillage(s, 160) || this.S.again(s)) continue;
      const side = this.h(s, 21) < 0.5 ? -1 : 1, r = this.h(s, 22), alt = R.y[this.idx(s)];
      if (r < 0.30 && s - last > 1100 && alt < 1700) {
        const p = this.ground(s, side, 15), w = 11, d = 9; if (Math.abs(p.dy) > 2.2) continue;
        const b = boxOf(p.x - p.nx * d / 2, p.z - p.nz * d / 2, p.nx, p.nz, w / 2, d / 2), c = this.cover(p).cover; if ((c !== C.MEADOW && c !== C.ALPINE && c !== C.FIELD) || !this.S.free(b, 6, 2)) continue;
        let lo = 1e9, hi = -1e9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const h = this.S.ground(b.x + b.ax * i * b.hw + b.nx * j * b.hd, b.z + b.az * i * b.hw + b.nz * j * b.hd); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 2) continue;
        this.S.add(b); last = s;
        const lot = { type: 'barn', x: p.x, y: hi, z: p.z, nx: p.nx, nz: p.nz, w, d, floors: 2, style: alt > 750 ? 'montagne' : this.L.bio.south ? 'sud' : 'nord', seed: Math.floor(this.h(s, 23) * 4294967296), party: {}, under: hi - lo + 0.8 }; lot.design = designHouse(lot);
        this.part({ x: b.x, y: hi + 3, z: b.z }, 9, 30, 1500, (g) => { g.push().place(lot.x, lot.y, lot.z, lot.nx, lot.nz); house(g, lot); g.pop(); }); this.R.footprints.push(footprint(lot)); this.R.chimneys.push(...chimneyTops(lot));
        const q = (x, z) => { const u = { x: p.x + p.nz * x + p.nx * z, z: p.z - p.nx * x + p.nz * z, nx: p.nx, nz: p.nz }; u.y = this.S.ground(u.x, u.z); return u; };
        this.put('tractor', q(3.4, 3.6), { dyaw: 0.5 + this.h(s, 24), c: Math.floor(this.h(s, 25) * 3) }); for (let k = 0; k < 4; k++) this.put('bale', q(-w / 2 + 0.2 + k * 1.28, 1.2 + 0.2 * this.h(s, 30 + k)), { dyaw: 0.2 * this.h(s, 40 + k) }); if (this.h(s, 26) < 0.5) this.put('car', q(-1.5, 6.4), { dyaw: 1.7, c: Math.floor(this.h(s, 27) * 7) });
      } else if (r > 0.86) {
        const p = this.ground(s, side, 2.9); if (this.rail(s, side) || Math.abs(p.dy) > 0.9 || this.cover(this.ground(s, side, 7)).cover !== C.FOREST || !this.clear(p, 2, 0.8)) continue; this.put('woodStack', p, { dyaw: 0.05 });
      } else if (r > 0.74 && alt > 700) {
        // belvédère : un banc du côté du vide, face à la vallée
        const p = this.ground(s, side, 2.1), v = this.ground(s, side, 22); if (this.rail(s, side) || Math.abs(p.dy) > 0.6 || v.dy > -5 || !this.clear(p, 1, 0.5)) continue; this.put('bench', p, { dyaw: Math.PI }); this.put('bin', { ...p, x: p.x + p.tx * 1.7, z: p.z + p.tz * 1.7 });
      }
    }
  }

  // campement des cols : camping-cars, tentes, chaises, drapeaux, de plus en plus serrés vers le sommet
  _camps() {
    const C = this.C;
    for (const k of this.route.climbs.map((c) => ({ s0: this.route.iStart * this.sp + c.d0, s1: this.route.iStart * this.sp + c.d1, cat: c.cat })).filter((c) => c.cat <= 3)) {
      const a = Math.max(k.s0, k.s1 - [2200, 2000, 1100, 500][k.cat]);
      for (let s = a; s < k.s1 - 8; s += 9 + 34 * (1 - (s - a) / (k.s1 - a)) * this.h(s, 51)) for (const side of [-1, 1]) {
        const r = this.h(s, 52 + side); if (r > 0.78 || this.rail(s, side) || this.inVillage(s, 20) || this.S.again(s)) continue;
        const p = this.ground(s, side, 3.0), far = this.ground(s, side, 6.2); if (Math.abs(p.dy) > 0.8 || Math.abs(far.dy - p.dy) > 0.9) continue;
        const cv = this.cover(far).cover; if (cv === C.FOREST || cv === C.HEDGE || cv === C.ROCK) continue;
        // pente le long du véhicule (son avant est l'axe x de la façade, parallèle à la route)
        const pitch = Math.atan((this.S.ground(p.x + 2 * p.nz, p.z - 2 * p.nx) - this.S.ground(p.x - 2 * p.nz, p.z + 2 * p.nx)) / 4), c = Math.floor(this.h(s, 55 + side) * 7);
        if (r < 0.26 && this.clear(p, 3.2, 1.2, 0.8)) {   // porte et store du côté opposé à la route
          this.S.add(boxOf(p.x - p.nx * 1.2, p.z - p.nz * 1.2, p.nx, p.nz, 3.4, 2.4)); this.put('camper', p, { dyaw: Math.PI / 2, pitch, c }); if (this.h(s, 59) < 0.6) this.put('flagHand', { ...p, x: p.x + p.tx * 3.6, z: p.z + p.tz * 3.6 }, { c: c + 1, dyaw: 1 });
        } else if (r < 0.42 && this.clear(far, 1.6, 1.6)) { this.S.add(boxOf(far.x, far.z, far.nx, far.nz, 1.6, 1.6)); this.put('tent', far, { dyaw: (this.h(s, 60) - 0.5) * 1.6, c }); if (this.h(s, 61) < 0.5) this.put('campSet', p, { c }); }
        else if (r < 0.56 && this.clear(p, 1.2, 0.8, 0.8)) { this.S.add(boxOf(p.x, p.z, p.nx, p.nz, 1.4, 0.9)); this.put('campSet', p, { dyaw: (this.h(s, 62) - 0.5) * 0.5, c }); if (this.h(s, 63) < 0.5) this.put('bikeLean', { ...p, x: p.x - p.tx * 2, z: p.z - p.tz * 2 }, { dyaw: 1.4, c }); }
        else if (r < 0.68) { const f = this.ground(s, side, 1.9); if (!this.S.onRoad(f.x, f.z)) this.put('flagHand', f, { c, dyaw: this.h(s, 64) * 6 }); }
        else if (this.clear(p, 2.2, 1, 0.9)) { this.S.add(boxOf(p.x, p.z, p.nx, p.nz, 2.3, 1.1)); this.put('car', p, { dyaw: Math.PI / 2, pitch, c }); }
      }
    }
  }

  // aire d'arrivée : podium, tribune, stands, voitures suiveuses et motos après la ligne
  _finish() {
    if (this.world.anneau) return;      // vélodrome : sur sa pelouse (js/anneau.js)
    const W = this.world, end = W.toS(W.pyrLen), len = this.route.n * this.sp, take = (t, ds, side, off, hw, hd, dyaw, o) => {
      // glisse le long de la route jusqu'à trouver une place plane
      for (let k = 0; k < 9; k++) { const s = end + ds + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 5; if (s > len - 6 || s < 0 || this.inVillage(s)) continue; const p = this.ground(s, side, off); if (Math.abs(p.dy) > 1.4 || this.rail(s, side) || !this.clear(p, hw, hd, off - hd - 0.3)) continue; this.S.add(boxOf(p.x, p.z, p.nx, p.nz, hw, hd)); p.y = Math.max(p.y, p.road - 0.6); return this.put(t, p, Object.assign({ dyaw }, o)); }
      return null;
    };
    const side = this.h(end, 80) < 0.5 ? -1 : 1;
    take('podium', 26, side, 9, 5.6, 3, 0); take('tribune', -22, -side, 7.4, 5.8, 2.8, 0, { c: 1 }); take('tribune', -36, -side, 7.4, 5.8, 2.8, 0, { c: 1 });
    take('hut', -12, side, 5.6, 1.7, 1.7, 0, { c: 0 }); take('hut', -16.5, side, 5.6, 1.7, 1.7, 0, { c: 2 }); take('hut', -52, side, 5.6, 1.7, 1.7, 0, { c: 3 });
    take('teamCar', 44, side, 3.4, 2.4, 1.1, 1.57, { c: 0 }); take('teamCar', 51, side, 3.4, 2.4, 1.1, 1.57, { c: 0 }); take('wagon', 58, side, 3.4, 2.4, 1.1, 1.57, { c: 4 });
    take('motorbike', 38, -side, 2.6, 0.7, 1.2, 0.7, { c: 3 }); take('motorbike', 40, -side, 2.6, 0.7, 1.2, 0.8, { c: 5 }); take('flagpole', 14, side, 3.2, 0.4, 0.4, 0); take('flagpole', 17, side, 3.2, 0.4, 0.4, 0);
  }

  update(dt, camera) { this.D.batch.update(camera); }
}
