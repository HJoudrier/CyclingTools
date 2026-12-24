/* Virtual Ride 3D Réaliste — versants et accotements : la hauteur du sol près de la route, la même pour le terrain (terrain-worker.js, dans
   son fil) et pour tout ce qui se pose dessus (village-plan.js, dans la page). Script sans import ni export, chargé des deux façons :
   importScripts dans le fil, import dans la page. Il expose globalThis.VRSlopes. */
(() => {
'use strict';
const MESH = 2, WAVE0 = 8;      // maille des tuiles proches (m) et plus petite forme qu'elles portent
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Pentes tenables autour de la route. Le relief partagé saute de plusieurs centaines de mètres là où deux passages de la route se
 * côtoient à des altitudes très différentes : au-delà de l'accotement, chaque point est ramené entre deux cônes posés sur la route
 * (rien ne monte ni ne descend plus vite), et quand deux passages se contredisent, une paroi régulière les relie. Calcul sur une grille
 * de 8 m, à la demande, en deux temps : la hauteur bornée, puis sa moyenne là où il restait un saut.
 */
const LAT = 8, BL = 16, REACH = 620, HASH = 160;
class Slopes {
  constructor(R, Lnd) {
    this.L = Lnd; this.mesh = new Map(); this._m = {}; this.raw = new Map(); this.fin = new Map(); this._o = {}; this._v = new Float64Array(7);
    this.bridges = (Lnd.bridges || []).map(([a, b]) => { const m = (a + b) >> 1; return [R.x[m], R.z[m], (b - a) * R.spacing / 2, R.y[m]]; });
    this.cells = new Map();
    const pts = [];
    for (let i = 0; i < R.n; i += 2) pts.push(i);
    this.px = Float32Array.from(pts, (i) => R.x[i]); this.pz = Float32Array.from(pts, (i) => R.z[i]); this.py = Float32Array.from(pts, (i) => R.y[i]);
    this.pv = Float32Array.from(pts, (i) => 26 * (Lnd.villageW ? Lnd.villageW[i] : 0));   // plate-forme des villages (m)
    this.pw = Float32Array.from(this.py, (y) => Math.exp((R.y[0] - y) / 700));   // la route basse pèse plus : la vallée s'ouvre, la paroi se dresse plus haut
    // chaque case connaît les points de route à portée de toute sa surface
    const n = Math.ceil(REACH / HASH);
    for (let k = 0; k < pts.length; k++) {
      const cx = Math.floor(this.px[k] / HASH), cz = Math.floor(this.pz[k] / HASH);
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const key = (cx + i + 32768) * 65536 + cz + j + 32768; let a = this.cells.get(key); if (!a) this.cells.set(key, a = []); a.push(k); }
    }
  }

  // hauteur bornée d'un nœud : [bas, haut, hauteur, ciel, assise], ou bas = NaN hors de portée de la route ; ciel : ce qu'il faut laisser
  // libre au-dessus d'une route quand un autre passage la croise très haut ; assise : ce qui la porte au bord d'un à-pic
  _node(x, z, out, q) {
    const pts = this.cells.get((Math.floor(x / HASH) + 32768) * 65536 + Math.floor(z / HASH) + 32768);
    let lo = -1e9, up = 1e9, sky = 1e9, flo = -1e9, sy = 0, sw = 0;
    if (pts) for (let k = 0; k < pts.length; k++) {
      const p = pts[k], dx = this.px[p] - x, dz = this.pz[p] - z, d2 = dx * dx + dz * dz;
      if (d2 >= REACH * REACH) continue;
      const d = Math.sqrt(d2), y = this.py[p], e = d > 6 ? d - 6 : 0, g = 2.5 + 0.9 * e + e * e / 700, f = 1 - d / REACH, w = f * f / (d2 + 9) * this.pw[p], o = y + 4 + 22 * Math.max(0, d - 20), u = y - 2 - 20 * Math.max(0, d - 8 - this.pv[p]);
      if (u > flo) flo = u;
      if (o < sky) sky = o;
      if (y - g > lo) lo = y - g;
      if (y + g < up) up = y + g;
      sy += y * w; sw += w;
    }
    if (!(sw > 0)) { out[q] = NaN; return; }
    if (lo > up) { const c = smoothstep(0, 40, lo - up); lo = up = (lo + up) / 2 * (1 - c) + sy / sw * c; }
    out[q] = lo; out[q + 1] = up; out[q + 2] = Math.min(sky, Math.max(flo, clamp(this.L.sample(x, z, this._o).h, lo, up))); out[q + 3] = sky; out[q + 4] = Math.min(flo, sky);
  }

  _raw(bx, bz) {
    const key = (bx + 32768) * 65536 + bz + 32768;
    let b = this.raw.get(key);
    if (!b) {
      if (this.raw.size > 700) this.raw.clear();
      b = new Float32Array(BL * BL * 5);
      for (let j = 0; j < BL; j++) for (let i = 0; i < BL; i++) this._node((bx * BL + i) * LAT, (bz * BL + j) * LAT, b, (j * BL + i) * 5);
      this.raw.set(key, b);
    }
    return b;
  }

  // distance au pont le plus proche (m) ; by : l'altitude de son tablier
  bridge(x, z) {
    let d = 1e9;
    for (const [bx, bz, h, y] of this.bridges) { const e = Math.hypot(bx - x, bz - z) - h; if (e < d) { d = e; this.by = y; } }
    return d;
  }

  // nœuds achevés d'un bloc : bas, haut, moyenne sur 24 m, part de moyenne (là où il y a un saut), pente, ciel, assise
  _fin(bx, bz) {
    const key = (bx + 32768) * 65536 + bz + 32768;
    let b = this.fin.get(key);
    if (b) return b;
    if (this.fin.size > 700) this.fin.clear();
    b = new Float32Array(BL * BL * 7);
    const M = 4, W = BL + 2 * M, T = new Float32Array(W * W * 5);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const gi = i - M, gj = j - M, ox = gi < 0 ? -1 : gi >= BL ? 1 : 0, oz = gj < 0 ? -1 : gj >= BL ? 1 : 0;
      const src = this._raw(bx + ox, bz + oz), q = ((gj - oz * BL) * BL + gi - ox * BL) * 5, t = (j * W + i) * 5;
      T[t] = src[q]; T[t + 1] = src[q + 1]; T[t + 2] = src[q + 2]; T[t + 3] = src[q + 3]; T[t + 4] = src[q + 4];
    }
    for (let j = 0; j < BL; j++) for (let i = 0; i < BL; i++) {
      const c = ((j + M) * W + i + M) * 5, q = (j * BL + i) * 7;
      if (T[c] !== T[c]) { b[q] = NaN; continue; }
      let sh = 0, sw = 0, jump = 0;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const t = c + (dj * W + di) * 5, h = T[t + 2];
        if (T[t] !== T[t]) continue;
        const w = Math.exp(-(di * di + dj * dj) / 5);
        sh += h * w; sw += w;
        const a = Math.abs(T[t + 7] - h), e = Math.abs(T[t + W * 5 + 2] - h), s = Math.max(a === a ? a : 0, e === e ? e : 0) * Math.min(1, w * 2.2);
        if (s > jump) jump = s;
      }
      const gx = (T[c + 7] - T[c - 3]) / (2 * LAT), gz = (T[c + W * 5 + 2] - T[c - W * 5 + 2]) / (2 * LAT);
      b[q] = T[c]; b[q + 1] = T[c + 1]; b[q + 2] = sh / sw; b[q + 3] = smoothstep(14, 26, jump); b[q + 4] = Math.min(6, Math.sqrt(gx * gx + gz * gz) || 0); b[q + 5] = Math.min(T[c + 3], 1e5); b[q + 6] = Math.max(T[c + 4], -1e5);
    }
    this.fin.set(key, b);
    return b;
  }

  // croisement très en contrebas : hauteur permise d'après la route la plus proche sous l'altitude top, au mètre près
  under(x, z, top) {
    const pts = this.cells.get((Math.floor(x / HASH) + 32768) * 65536 + Math.floor(z / HASH) + 32768) || [];
    let best = 1e18, y = 1e9;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = p + 1 < this.px.length ? p + 1 : p;
      if (this.py[p] > top) continue;
      const ax = this.px[p], az = this.pz[p], bx = this.px[q] - ax, bz = this.pz[q] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
      const dx = ax + bx * t - x, dz = az + bz * t - z, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; y = this.py[p] + (this.py[q] - this.py[p]) * t; }
    }
    const d = Math.sqrt(best);
    return y - 0.12 + 0.4 * Math.max(0, d - 6) + 22 * Math.max(0, d - 12);
  }

  // bas, haut, moyenne, part de moyenne, pente en (x, z) ; null loin de la route
  at(x, z) {
    const fx = x / LAT, fz = z / LAT, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, v = this._v;
    v.fill(0);
    for (let k = 0; k < 4; k++) {
      const i = ix + (k & 1), j = iz + (k >> 1), w = (k & 1 ? tx : 1 - tx) * (k >> 1 ? tz : 1 - tz), bx = Math.floor(i / BL), bz = Math.floor(j / BL);
      const b = this._fin(bx, bz), q = ((j - bz * BL) * BL + i - bx * BL) * 7;
      if (b[q] !== b[q]) return null;
      for (let n = 0; n < 7; n++) v[n] += b[q + n] * w;
    }
    return v;
  }

  /** Hauteur tenable d'un point d'altitude h (x, z), avec les ressauts et contreforts de la roche ; minWave : finesse de la maille (m). */
  height(x, z, h, minWave) {
    const v = this.at(x, z);
    if (!v) return h;
    let y = clamp(h, v[0], v[1]);
    y += (v[2] - y) * v[3];
    const c = smoothstep(0.85, 1.7, v[4]);
    if (c > 0) {
      // contreforts : la paroi avance et recule, autrement à chaque étage ; puis vires et ressauts d'épaisseur inégale
      const N = this.L.noise, X = x + this.L.ox, Z = z + this.L.oz, st = Math.min(v[4], 2.6);
      let off = 4.6 * N.noise(X / 34 + y / 120, Z / 34 - y / 95);
      if (minWave <= 16) off += 1.6 * N.noise(X / 12 + y / 41, Z / 12 - y / 33);
      y += c * st * off;
      const P = 24, u = (y + 11 * N.noise(X / 85, Z / 85)) / P, i = Math.floor(u), f = u - i, a = 0.18 + 0.4 * ((Math.imul(i, 1103515245) >>> 8 & 255) / 255);
      y += c * 0.62 * P * (smoothstep(a, 1, f) - f);
    }
    return y;
  }

  /** Relief proche de la route : o, rempli par L.sample(x, z, o), reçoit la hauteur affichée. fade : 1 près de la route, 0 hors de portée. */
  shape(x, z, o, minWave, fade) {
    // versants : à partir de l'accotement (de la plate-forme dans les villages) ; ni les lits, ni l'approche des ponts
    const L = this.L, edge = L.roadHalf + 2 + 24 * o.vill, k = smoothstep(edge, edge + 5, o.roadD) * fade, v = fade > 0 ? this.at(x, z) : null;
    if (v) {
      // une rivière très en contrebas (gorge à pic au bord de la route) est comblée ; il en reste un ravin sec sous les ponts. Sans rivière à
      // portée, il n'y a pas de gorge (wl vaut alors 0) ; sans pont sur le parcours, le ravin suit la route
      const gorge = o.dr < 1e8 ? smoothstep(25, 60, v[0] - o.wl) : 0, span = gorge > 0 ? this.bridge(x, z) : 1e9, deck = span < 1e8 ? this.by : v[0];
      const deep = gorge * (o.dr < 200 ? smoothstep(30, 62, span) : 1), bed = smoothstep(o.rw + 3, o.rw + 18, o.dr);
      const kk = k * Math.max(deep, bed) * smoothstep(1.12, 1.4, o.lakeRn);
      if (gorge > 0 && deep < 1) o.h += (deck - 28 - o.h) * gorge * Math.max(k, 1 - smoothstep(o.rw + 2, o.rw + 4, o.dr), o.roadY > deck + 60 ? 1 - deep * deep * deep : 0);
      if (kk > 0) o.h += (Math.max(this.height(x, z, o.h, minWave || 8), Math.min(v[6], v[1] + 12)) - o.h) * kk;
      // l'approche du ciel est progressive : un sommet du maillage n'est jamais coupé seul à côté d'un voisin laissé debout
      const w = smoothstep(v[5] - 4, v[5], o.h);
      if (w > 0) o.h += (Math.min(o.h, v[5], this.under(x, z, o.h - 20)) - o.h) * w;
      if (gorge > 0.5 && o.dr < 1e8) { o.dr = 1e9; if (o.lakeRn > 1.07) o.waterLevel = -1e9; }
      o.under = o.waterLevel > o.h + 0.02;
    }
    return o;
  }

  /** Hauteur du sol tel qu'il est dessiné à moins de 60 m de la route : nœuds de la maille fine (2 m), puis interpolation. */
  ground(x, z) {
    const fx = x / MESH, fz = z / MESH, i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    return (this._mesh(i, j) * (1 - a) + this._mesh(i + 1, j) * a) * (1 - b) + (this._mesh(i, j + 1) * (1 - a) + this._mesh(i + 1, j + 1) * a) * b;
  }
  _mesh(i, j) {
    const key = (i + 1e6) * 4e6 + j + 1e6; let h = this.mesh.get(key);
    if (h === undefined) { const o = this._m; this.L.sample(i * MESH, j * MESH, o); this.mesh.set(key, h = this.shape(i * MESH, j * MESH, o, WAVE0, 1).h); }
    return h;
  }
}
globalThis.VRSlopes = Slopes;
})();
