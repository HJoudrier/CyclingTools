/* Virtual Ride 3D Réaliste — calcul du terrain dans un fil à part (Web Worker classique), pour ne jamais ralentir l'image.
   Le monde est celui de Bike3D : le même tracé (B3D.Route), le même paysage (B3D.Landscape, même graine) — relief, rivières, lacs,
   villages, champs, forêts —, dont les fichiers sont chargés depuis l'univers cartoon (VirtualRide3D/univers/js/). Au-delà de ~1 km
   de la route, où le calcul de Bike3D devient très lent, un champ lointain prend le relais : l'altitude de la route diffusée sur une
   grille (« push-pull »), la distance à la route (chanfrein) et des chaînes de montagnes, pour un horizon de plusieurs kilomètres.
   Au-delà de 60 m de la route, un filtre d'érosion creuse ravins et couloirs dans la pente ; les tuiles lointaines emportent en plus
   une carte de normales et de creux bien plus fine que leur maille.
   Messages : init {points, name, seed, base} → ready {info} ; tile {id, level, tx, tz, size, seg, veg, map} → tile {id, ... tableaux}. */
'use strict';

// three.js n'est pas chargé ici : Bike3D n'utilise que THREE.Color (palettes des ambiances), recopiée en petit
function srgbToLin(c) { return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4); }
class MiniColor {
  constructor(r, g, b) {
    this.r = 1; this.g = 1; this.b = 1; this.isColor = true;
    if (typeof r === 'string') this.setHex(r);
    else if (r && r.isColor) this.copy(r);
    else if (typeof r === 'number' && g === undefined) this.setHex(r);
    else if (typeof r === 'number') { this.r = r; this.g = g; this.b = b; }
  }
  setHex(h) {
    const n = typeof h === 'number' ? h : parseInt(String(h).replace('#', ''), 16);
    this.r = srgbToLin(((n >> 16) & 255) / 255); this.g = srgbToLin(((n >> 8) & 255) / 255); this.b = srgbToLin((n & 255) / 255);
    return this;
  }
  set(v) { if (typeof v === 'string' || typeof v === 'number') return this.setHex(v); return this.copy(v); }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new MiniColor(this.r, this.g, this.b); }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  getHSL(out) {
    // en sRGB, comme three.js
    const lin2s = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
    const r = lin2s(this.r), g = lin2s(this.g), b = lin2s(this.b);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (min + max) / 2;
    if (min !== max) {
      const d = max - min;
      s = l <= 0.5 ? d / (max + min) : d / (2 - max - min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0); else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h /= 6;
    }
    out.h = h; out.s = s; out.l = l;
    return out;
  }
  offsetHSL() { return this; }
}
self.THREE = { Color: MiniColor };
self.window = self;

let B3D, route, L, far, slopes, info;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/* ---------------------------------------------------------------- champ lointain */

class FarField {
  constructor(R, Lnd, margin, cell) {
    this.L = Lnd;
    const bb = R.bbox;
    this.cell = cell;
    this.x0 = Math.floor((bb.x0 - margin) / cell) * cell;
    this.z0 = Math.floor((bb.z0 - margin) / cell) * cell;
    this.nx = Math.ceil((bb.x1 + margin - this.x0) / cell) + 1;
    this.nz = Math.ceil((bb.z1 + margin - this.z0) / cell) + 1;
    const N = this.nx * this.nz;
    const vy = new Float32Array(N), vm = new Float32Array(N), w = new Float32Array(N);
    // la route : altitude lissée et « montagnitude » de Bike3D (échantillons grossiers)
    const ci = R.coarse;
    for (let k = 0; k < ci.length; k++) {
      const i = ci[k];
      const gx = Math.round((R.x[i] - this.x0) / cell), gz = Math.round((R.z[i] - this.z0) / cell);
      if (gx < 0 || gz < 0 || gx >= this.nx || gz >= this.nz) continue;
      const q = gz * this.nx + gx;
      vy[q] += Lnd.cY[k]; vm[q] += Lnd.cM[k]; w[q] += 1;
    }
    this.B = this._pushPull(vy, w);
    this.M = this._pushPull(vm, w);
    for (let q = 0; q < N; q++) this.M[q] = clamp(this.M[q], 0.1, 1);
    this.D = this._chamfer(w);
    this._e = new Float64Array(3);
  }

  // remplissage des trous par pyramide : moyenne pondérée vers le bas, puis interpolation vers le haut
  _pushPull(val, wt) {
    const levels = [];
    let w = this.nx, h = this.nz;
    let V = new Float32Array(val.length), W = Float32Array.from(wt);
    for (let q = 0; q < V.length; q++) V[q] = wt[q] > 0 ? val[q] / wt[q] : 0;
    levels.push({ V, W, w, h });
    while (w > 1 || h > 1) {
      const nw = Math.max(1, Math.ceil(w / 2)), nh = Math.max(1, Math.ceil(h / 2));
      const NV = new Float32Array(nw * nh), NW = new Float32Array(nw * nh);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i, p = (j >> 1) * nw + (i >> 1);
        const ww = W[q];
        if (ww > 0) { NV[p] += V[q] * ww; NW[p] += ww; }
      }
      for (let p = 0; p < NV.length; p++) if (NW[p] > 0) NV[p] /= NW[p];
      V = NV; W = NW; w = nw; h = nh;
      levels.push({ V, W, w, h });
    }
    for (let l = levels.length - 2; l >= 0; l--) {
      const A = levels[l], C = levels[l + 1];
      for (let j = 0; j < A.h; j++) for (let i = 0; i < A.w; i++) {
        const q = j * A.w + i;
        const fx = clamp((i - 0.5) / 2, 0, C.w - 1), fz = clamp((j - 0.5) / 2, 0, C.h - 1);
        const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
        const i1 = Math.min(ix + 1, C.w - 1), j1 = Math.min(iz + 1, C.h - 1);
        const up = (C.V[iz * C.w + ix] * (1 - tx) + C.V[iz * C.w + i1] * tx) * (1 - tz) + (C.V[j1 * C.w + ix] * (1 - tx) + C.V[j1 * C.w + i1] * tx) * tz;
        const a = Math.min(1, A.W[q]);
        A.V[q] = A.V[q] * a + up * (1 - a);
        A.W[q] = 1;
      }
    }
    // lissage léger (les cellules de la route marquent trop)
    const out = levels[0].V, tmp = new Float32Array(out.length), W0 = this.nx;
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < this.nz; j++) for (let i = 0; i < W0; i++) {
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= W0 || b >= this.nz) continue;
          s += out[b * W0 + a]; n++;
        }
        tmp[j * W0 + i] = s / n;
      }
      out.set(tmp);
    }
    return out;
  }

  // distance à la route (m), transformée de chanfrein en deux passes
  _chamfer(wt) {
    const w = this.nx, h = this.nz, c = this.cell, D = new Float32Array(w * h);
    for (let q = 0; q < D.length; q++) D[q] = wt[q] > 0 ? 0 : 1e9;
    const a = c, b = c * Math.SQRT2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = j * w + i; let d = D[q];
      if (i > 0) d = Math.min(d, D[q - 1] + a);
      if (j > 0) { d = Math.min(d, D[q - w] + a); if (i > 0) d = Math.min(d, D[q - w - 1] + b); if (i < w - 1) d = Math.min(d, D[q - w + 1] + b); }
      D[q] = d;
    }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
      const q = j * w + i; let d = D[q];
      if (i < w - 1) d = Math.min(d, D[q + 1] + a);
      if (j < h - 1) { d = Math.min(d, D[q + w] + a); if (i < w - 1) d = Math.min(d, D[q + w + 1] + b); if (i > 0) d = Math.min(d, D[q + w - 1] + b); }
      D[q] = d;
    }
    return D;
  }

  _bil(A, x, z) {
    const fx = clamp((x - this.x0) / this.cell, 0, this.nx - 1.001), fz = clamp((z - this.z0) / this.cell, 0, this.nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, w = this.nx;
    const q = iz * w + ix;
    return (A[q] * (1 - tx) + A[q + 1] * tx) * (1 - tz) + (A[q + w] * (1 - tx) + A[q + w + 1] * tx) * tz;
  }

  dist(x, z) { return this._bil(this.D, x, z); }

  // grandes formes du champ lointain, avant l'érosion : versants, chaînes de montagnes à l'horizon, collines
  base(x, z) {
    const Lnd = this.L, P = Lnd.P, N = Lnd.noise, Nc = Lnd.noiseC;
    const B = this._bil(this.B, x, z), M = this._bil(this.M, x, z), D = this._bil(this.D, x, z) + 60;
    let X = x + Lnd.ox, Z = z + Lnd.oz, h = B;
    const M2 = M * M;
    if (M2 > 0.012) {
      // déformation du domaine : les crêtes serpentent au lieu de suivre la maille du bruit
      const wx = N.noise(X / 2300 + 5.2, Z / 2300 + 1.3), wz = N.noise(X / 2300 - 8.7, Z / 2300 + 6.1);
      const Xw = X + 420 * wx, Zw = Z + 420 * wz;
      const amp = M2 * P.mountainAmp;
      const m1 = 0.5 + 0.5 * Nc.fbm(Xw / 1500, Zw / 1500, 3, 2, 0.42);
      const r1 = crest(N, Xw / 2100, Zw / 2100, 0.16);
      h += amp * smoothstep(20, 1300, D) * (0.25 + 1.0 * m1 + 0.55 * r1);
      const big = smoothstep(1300, 6200, D);
      if (big > 0) h += amp * 3.5 * big * (crest(N, Xw / 5200 + 31.7, Zw / 5200 - 12.3, 0.12) * (0.55 + 0.45 * Nc.noise(X / 3100, Z / 3100)) - 0.12);
    }
    h += N.fbm(X / 300, Z / 300, 2) * (P.hillAmp + 10 * M) * smoothstep(5, 90, D);
    h += N.fbm(X / 1800 + 9.1, Z / 1800 - 3.3, 2) * (25 + 60 * M) * smoothstep(800, 3000, D);
    return h;
  }

  /**
   * Érosion : ravins et couloirs qui descendent la pente et se ramifient (dérivé des filtres d'érosion de clayjohn et R. Johansen).
   * gx, gz : pente des grandes formes ; amp : force (0..1) ; minWave : plus petite longueur d'onde (m) que la maille peut porter.
   * Écrit dans out : h (m à ajouter), gx, gz (sa pente), cav (−1 fond de couloir … +1 arête), big (la même chose pour les seuls grands couloirs).
   */
  erode(x, z, gx, gz, amp, minWave, out) {
    const X = x + this.L.ox, Z = z + this.L.oz, E = this._e;
    let h = 0, hx = 0, hz = 0, cav = 0, cw = 0;
    out.big = 0;
    for (let k = 0, cell = 560, w = 1; k < 7 && cell >= minWave; k++, cell *= 0.5, w *= 0.8) {
      // direction de la pente, enrichie des ravins plus grands (ramification) ; rien sur le plat
      const sx = gx + 0.9 * hx, sz = gz + 0.9 * hz, sl = Math.sqrt(sx * sx + sz * sz);
      if (sl < 1e-4) break;
      const a = amp * w * 0.082 * cell * smoothstep(0.14, 0.7, sl);
      erosionCell(X / cell, Z / cell, -sz / sl, sx / sl, 101 + k * 37, E);
      // vallées larges, arêtes vives
      h += a * E[0]; hx += a * E[1] / cell; hz += a * E[2] / cell;
      cav += w * E[0]; cw += w;
      if (k === 1) out.big = cav / cw * smoothstep(0.1, 0.5, sl);
    }
    out.h = h; out.gx = hx; out.gz = hz; out.cav = cw > 0 ? cav / cw : 0;
    return out;
  }

  // pente des grandes formes (différences finies sur 24 m)
  slope(x, z, out) {
    const e = 24, h = this.base(x, z);
    out.gx = (this.base(x + e, z) - h) / e; out.gz = (this.base(x, z + e) - h) / e; out.h = h;
    return out;
  }
}

// crête de bruit (0..1) dont le faîte est arrondi : pas d'aiguille au croisement des crêtes
function crest(N, x, z, soft) {
  const n = N.noise(x, z), a = 1 - (Math.sqrt(n * n + soft * soft) - soft);
  const n2 = N.noise(x * 2.03 + 31.7, z * 2.03 + 7.7), b = 1 - (Math.sqrt(n2 * n2 + soft * soft) - soft);
  return a * a * (0.72 + 0.28 * b * b);
}

// une octave de ravins : ondes parallèles à la pente (dx, dz : direction des lignes de niveau), portées par des cellules floues
function erosionCell(x, z, dx, dz, seed, out) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, TAU = 6.283185307;
  let c = 0, s = 0, wt = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    let q = Math.imul(ix + i, 374761393) ^ Math.imul(iz + j, 668265263) ^ Math.imul(seed, 1274126177);
    q = Math.imul(q ^ (q >>> 13), 1103515245); q ^= q >>> 16;
    const px = fx - i - 0.25 - (q & 1023) / 2046, pz = fz - j - 0.25 - ((q >>> 10) & 1023) / 2046;
    const d = px * px + pz * pz;
    if (d > 1.56) continue;
    let w = 1 - d / 1.56; w *= w * w;
    const m = (px * dx + pz * dz) * TAU;
    c += Math.cos(m) * w; s += Math.sin(m) * w; wt += w;
  }
  const l = Math.sqrt(c * c + s * s);
  if (l < 1e-5) { out[0] = 0; out[1] = 0; out[2] = 0; return; }
  // mise en forme de l'onde : arête assez vive (phase 0), fond de couloir arrondi (phase π) ; plus faible là où les cellules se contredisent
  const cs = c / l, sn = s / l, k = Math.min(1, l / wt * 1.35);
  const sh = Math.sqrt(0.5 - 0.5 * cs + 0.004), ch = Math.sqrt(0.5 + 0.5 * cs);
  out[0] = (0.4 * cs + 0.6 * (1.15 - 2 * sh)) * k;
  const g = -TAU * (0.4 * sn + 0.6 * ch * clamp(sn * 2.5, -1, 1)) * k;
  out[1] = g * dx; out[2] = g * dz;
}

/* ---------------------------------------------------------------- versants */

/**
 * Pentes tenables autour de la route. Le relief partagé saute de plusieurs centaines de mètres là où deux passages de la route se
 * côtoient à des altitudes très différentes : au-delà de l'accotement, chaque point est ramené entre deux cônes posés sur la route
 * (rien ne monte ni ne descend plus vite), et quand deux passages se contredisent, une paroi régulière les relie. Calcul sur une grille
 * de 8 m, à la demande, en deux temps : la hauteur bornée, puis sa moyenne là où il restait un saut.
 */
const LAT = 8, BL = 16, REACH = 620, HASH = 160;
class Slopes {
  constructor(R, Lnd) {
    this.L = Lnd; this.raw = new Map(); this.fin = new Map(); this._o = {}; this._v = new Float64Array(7);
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
}

/* ---------------------------------------------------------------- échantillonnage */

const NEAR = 450, FAR = 1300;
const S = {};   // échantillon courant
const _sl = {}, _er = {};
/** Relief en (x, z) ; minWave : plus petite forme utile (m), selon la finesse de la maille. o.hb : sans l'érosion ; o.ero : sa force. */
function sampleAt(x, z, o, minWave) {
  const d = far.dist(x, z);
  far.slope(x, z, _sl);
  let ero = smoothstep(0.02, 0.35, far._bil(far.M, x, z));
  if (d < FAR) {
    L.sample(x, z, o);
    // la forme vient de Bike3D près de la route, du champ lointain au-delà ; les rivières et les lacs gardent leur lit
    const wat = Math.min(smoothstep(o.rw + 12, o.rw + 74, o.dr), smoothstep(1.15, 1.6, o.lakeRn));
    const keep = 1 - (1 - wat) * (1 - smoothstep(FAR - 250, FAR, d));
    // versants : à partir de l'accotement (de la plate-forme dans les villages) ; ni les lits, ni l'approche des ponts
    const edge = L.roadHalf + 2 + 24 * o.vill, k = smoothstep(edge, edge + 5, o.roadD) * (1 - smoothstep(NEAR, REACH, d)), v = d < REACH ? slopes.at(x, z) : null;
    if (v) {
      // une rivière très en contrebas (gorge à pic au bord de la route) est comblée ; il en reste un ravin sec sous les ponts. Sans rivière à
      // portée, il n'y a pas de gorge (wl vaut alors 0) ; sans pont sur le parcours, le ravin suit la route
      const gorge = o.dr < 1e8 ? smoothstep(25, 60, v[0] - o.wl) : 0, span = gorge > 0 ? slopes.bridge(x, z) : 1e9, deck = span < 1e8 ? slopes.by : v[0];
      const deep = gorge * (o.dr < 200 ? smoothstep(30, 62, span) : 1), bed = smoothstep(o.rw + 3, o.rw + 18, o.dr);
      const kk = k * Math.max(deep, bed) * smoothstep(1.12, 1.4, o.lakeRn);
      if (gorge > 0 && deep < 1) o.h += (deck - 28 - o.h) * gorge * Math.max(k, 1 - smoothstep(o.rw + 2, o.rw + 4, o.dr), o.roadY > deck + 60 ? 1 - deep * deep * deep : 0);
      if (kk > 0) o.h += (Math.max(slopes.height(x, z, o.h, minWave || 8), Math.min(v[6], v[1] + 12)) - o.h) * kk;
      // l'approche du ciel est progressive : un sommet du maillage n'est jamais coupé seul à côté d'un voisin laissé debout
      const w = smoothstep(v[5] - 4, v[5], o.h);
      if (w > 0) o.h += (Math.min(o.h, v[5], slopes.under(x, z, o.h - 20)) - o.h) * w;
      if (gorge > 0.5 && o.dr < 1e8) { o.dr = 1e9; if (o.lakeRn > 1.07) o.waterLevel = -1e9; }
      o.under = o.waterLevel > o.h + 0.02;
    }
    const t = smoothstep(NEAR, 1050, d) * keep;
    if (t > 0) o.h = o.h * (1 - t) + _sl.h * t;
    // les abords de la route restent ceux du cartoon : l'érosion ne creuse qu'à partir de 60 m
    ero *= smoothstep(60, 330, o.D) * keep;
  } else {
    o.h = _sl.h;
    o.roadD = 1e9; o.roadY = 0; o.roadI = -1; o.vill = 0; o.dr = 1e9; o.wl = 0; o.rw = 0; o.lakeRn = 9; o.lakeLevel = 0;
    o.waterLevel = -1e9; o.lakePond = false; o.under = false;
  }
  o.hb = o.h; o.ero = ero; o.gx = _sl.gx; o.gz = _sl.gz; o.cav = 0;
  if (ero > 0.001) { far.erode(x, z, _sl.gx, _sl.gz, ero, minWave || 8, _er); o.h += _er.h; o.cav = _er.cav * ero; }
  o.farD = d;
  return o;
}

/* ---------------------------------------------------------------- couverture → matériaux du sol */

const G = { GRASS: 0, DRY: 1, FOREST: 2, SOIL: 3, ROCK: 4, SNOW: 5, GRAVEL: 6, MUD: 7 };
let COVER, STRIPE;

function lum(c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

// teinte relative (≈ 1) tirée de la couleur de Bike3D : on en garde l'écart de teinte, atténué (couleurs plus naturelles)
function relTint(col, k, out, o) {
  const l = Math.max(1e-4, lum(col));
  out[o] = 1 + (col.r / l - 1) * k; out[o + 1] = 1 + (col.g / l - 1) * k; out[o + 2] = 1 + (col.b / l - 1) * k;
}

const _col = new MiniColor();
const _hsl = {};
function weights(x, z, o, slope, W, wo, T, to, ST, so) {
  for (let k = 0; k < 8; k++) W[wo + k] = 0;
  T[to] = 1; T[to + 1] = 1; T[to + 2] = 1;
  o.stripe = 0;
  L.cover(x, z, o, slope, _col);
  const c = o.cover, C = COVER;
  ST[so] = o.stripe;
  const var1 = 0.5 + 0.5 * L.noiseB.noise((x + L.ox) / 90, (z + L.oz) / 90);
  switch (c) {
    case C.SHOULDER: {
      const t = smoothstep(0.6, 3.2, o.roadD - L.roadHalf + 0.9 * L.noiseB.noise((x + L.ox) / 2.7, (z + L.oz) / 2.7));
      W[wo + G.GRAVEL] = 0.55 * (1 - t); W[wo + G.SOIL] = 0.38 * (1 - t) + 0.05; W[wo + G.GRASS] = 0.35 + 0.35 * t; W[wo + G.DRY] = 0.12 + 0.2 * (1 - var1);
      break;
    }
    case C.MEADOW: case C.ORCHARD:
      W[wo + G.GRASS] = 0.72 + 0.28 * var1; W[wo + G.DRY] = 0.3 * (1 - var1) + info.dry * 0.35;
      relTint(_col, 0.25, T, to);
      break;
    case C.FOREST: W[wo + G.FOREST] = 1; W[wo + G.GRASS] = 0.22 * var1; break;
    case C.FIELD: {
      const kind = L.cropKind[o.crop];
      _col.getHSL(_hsl);
      const brown = _hsl.h < 0.11 && _hsl.s < 0.6 || _hsl.l < 0.45 && _hsl.h < 0.13;
      if (kind === 'lavender' || kind === 'sunflower' || kind === 'pumpkin') { W[wo + G.SOIL] = 0.8; W[wo + G.GRASS] = 0.2; }
      // terres nues : labour, ou chaume et repousses selon la culture
      else if (brown && (o.crop & 1)) { W[wo + G.SOIL] = 0.9; W[wo + G.DRY] = 0.1; }
      else if (brown) { W[wo + G.DRY] = 0.62; W[wo + G.SOIL] = 0.28; W[wo + G.GRASS] = 0.1 + 0.25 * var1; }
      else if (_hsl.h < 0.17) { W[wo + G.DRY] = 1; relTint(_col, 0.28, T, to); }       // blé, orge : doré
      else { W[wo + G.GRASS] = 1; relTint(_col, 0.45, T, to); }                       // jeunes pousses, prairie temporaire
      break;
    }
    case C.ROCK: W[wo + G.ROCK] = 0.86; W[wo + G.GRASS] = 0.08; W[wo + G.DRY] = 0.06; break;
    case C.ALPINE: W[wo + G.DRY] = 0.32 + 0.2 * (1 - var1); W[wo + G.GRASS] = 0.6; W[wo + G.ROCK] = 0.06; relTint(_col, 0.2, T, to); break;
    case C.SNOW: W[wo + G.SNOW] = 1; W[wo + G.ROCK] = 0.12; break;
    case C.SAND: W[wo + G.GRAVEL] = 0.7; W[wo + G.SOIL] = 0.3; T[to] = 1.12; T[to + 1] = 1.04; T[to + 2] = 0.86; break;
    case C.BED: W[wo + G.GRAVEL] = 0.6; W[wo + G.MUD] = 0.4; break;
    case C.HEDGE: W[wo + G.FOREST] = 0.5; W[wo + G.GRASS] = 0.5; break;
    case C.VILLAGE: {
      const g = clamp((L.roadHalf + 11 - o.roadD) / 6, 0, 1);
      W[wo + G.GRASS] = 0.86 - 0.5 * g; W[wo + G.GRAVEL] = 0.08 + 0.45 * g; W[wo + G.SOIL] = 0.12 * g;
      break;
    }
    case C.VINEYARD: W[wo + G.SOIL] = 0.85; W[wo + G.GRASS] = 0.15; T[to] = 1.08; T[to + 1] = 1.0; T[to + 2] = 0.9; break;
    case C.GARRIGUE: W[wo + G.DRY] = 0.6; W[wo + G.SOIL] = 0.25; W[wo + G.ROCK] = 0.2; T[to] = 1.05; T[to + 1] = 1.02; T[to + 2] = 0.9; break;
    case C.HEATH: W[wo + G.GRASS] = 0.3 + 0.35 * var1; W[wo + G.DRY] = 0.42 - 0.2 * var1; W[wo + G.FOREST] = 0.16; W[wo + G.ROCK] = 0.05; T[to] = 1.04; T[to + 1] = 0.96; T[to + 2] = 0.98; break;
    case C.WETLAND: W[wo + G.MUD] = 0.5; W[wo + G.GRASS] = 0.6; break;
    default: W[wo + G.GRASS] = 1;
  }
  // roches dans les pentes fortes (le shader affine au pixel, d'après le relief de détail)
  const rk = smoothstep(0.62, 1.05, slope);
  if (rk > 0 && c !== C.SNOW) { for (let k = 0; k < 8; k++) W[wo + k] *= 1 - rk; W[wo + G.ROCK] += rk; }
  // l'été sec jaunit les prés du Sud et les alpages
  if (info.dry > 0 && W[wo + G.GRASS] > 0) { const t = info.dry * 0.45 * (0.6 + 0.4 * var1); W[wo + G.DRY] += W[wo + G.GRASS] * t; W[wo + G.GRASS] *= 1 - t; }
  let s = 0;
  for (let k = 0; k < 8; k++) s += W[wo + k];
  if (s > 0) for (let k = 0; k < 8; k++) W[wo + k] /= s;
  return c;
}

/* ---------------------------------------------------------------- tuiles */

// végétation : espèces (ordre de vegetation.js)
const SP = { BROADLEAF: 0, SPRUCE: 1, PINE: 2, POPLAR: 3, BIRCH: 4, CYPRESS: 5, OLIVE: 6, FRUIT: 7, WILLOW: 8, BUSH: 9, ROCK: 10, HAY: 11, VINE: 12 };

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// plus petite forme (m) que porte la maille de chaque niveau : quatre pas de grille
const WAVE = [8, 32, 128];

/**
 * Route dégagée sur une maille grossière : entre deux sommets écartés de 8 à 40 m, le relief passait au-dessus de la chaussée (de plus de
 * 2 m sur la moitié du parcours), et la route sortait de l'herbe à l'arrivée des tuiles fines. Chaque triangle qui la recouvre est
 * abaissé au plus court : ses trois sommets descendent selon leur part. H : (N × N) hauteurs dont la première est en (x0, z0).
 * Rend H, ou une copie corrigée.
 */
function clearRoad(H, N, x0, z0, step) {
  const R = route, size = (N - 1) * step, at = [], gap = 0.12 + 0.015 * step, wide = L.roadHalf + 0.8;
  for (let i = 0; i < R.n; i++) {
    if (R.x[i] < x0 - 9 || R.z[i] < z0 - 9 || R.x[i] > x0 + size + 9 || R.z[i] > z0 + size + 9) continue;
    const a = Math.max(0, i - 1), b = Math.min(R.n - 1, i + 1), tx = R.x[b] - R.x[a], tz = R.z[b] - R.z[a], l = Math.hypot(tx, tz) || 1;
    for (const k of [-wide, 0, wide]) {
      const u = (R.x[i] - tz / l * k - x0) / step, v = (R.z[i] + tx / l * k - z0) / step, ix = Math.floor(u), iz = Math.floor(v);
      if (ix < 0 || iz < 0 || ix >= N - 1 || iz >= N - 1) continue;
      // triangles de la maille : (a, c, b) et (b, c, d), coupés de b à c
      const ax = u - ix, az = v - iz, q = iz * N + ix, up = ax + az > 1, w0 = up ? ax + az - 1 : 1 - ax - az, w1 = up ? 1 - az : ax, w2 = up ? 1 - ax : az;
      at.push(up ? q + N + 1 : q, q + 1, q + N, w0, w1, w2, R.y[i] - gap, 1 / (w0 * w0 + w1 * w1 + w2 * w2));
    }
  }
  if (!at.length) return H;
  const G = H.slice();
  for (let pass = 0; pass < 60; pass++) {
    let worst = 0;
    for (let k = 0; k < at.length; k += 8) {
      const e = at[k + 3] * G[at[k]] + at[k + 4] * G[at[k + 1]] + at[k + 5] * G[at[k + 2]] - at[k + 6];
      if (e <= 0) continue;
      if (e > worst) worst = e;
      for (let j = 0; j < 3; j++) G[at[k + j]] -= e * at[k + 3 + j] * at[k + 7];
    }
    if (worst < 0.05) break;
  }
  return G;
}

function buildTile(m) {
  const { level, tx, tz, size, seg } = m;
  const N = seg, V = N + 1, NB = N + 3, step = size / N;
  const x0 = tx * size, z0 = tz * size;
  const H = new Float32Array(NB * NB);
  const gm = m.map ? NB * NB : 0, Hb = new Float32Array(gm), Sx = new Float32Array(gm), Sz = new Float32Array(gm), Er = new Float32Array(gm);
  const cnt = V * V;
  const info2 = { roadD: new Float32Array(cnt), dr: new Float32Array(cnt), rw: new Float32Array(cnt), wl: new Float32Array(cnt), lakeRn: new Float32Array(cnt), under: new Uint8Array(cnt), vill: new Float32Array(cnt), pond: new Uint8Array(cnt), water: new Float32Array(cnt), farD: new Float32Array(cnt) };
  const cav = new Float32Array(cnt);
  const o = S;
  let minH = Infinity, maxH = -Infinity, nearRoad = false, hasWater = false;
  for (let j = 0; j < NB; j++) {
    for (let i = 0; i < NB; i++) {
      const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step;
      sampleAt(x, z, o, WAVE[level]);
      const b = j * NB + i;
      H[b] = o.h;
      if (m.map) { Hb[b] = o.hb; Sx[b] = o.gx; Sz[b] = o.gz; Er[b] = o.ero; }
      if (i >= 1 && j >= 1 && i <= V && j <= V) {
        const k = (j - 1) * V + (i - 1);
        info2.roadD[k] = o.roadD; info2.dr[k] = o.dr; info2.rw[k] = o.rw; info2.wl[k] = o.wl; info2.lakeRn[k] = o.lakeRn;
        info2.under[k] = o.under ? 1 : 0; info2.vill[k] = o.vill; info2.pond[k] = o.lakePond ? 1 : 0; info2.water[k] = o.waterLevel; info2.farD[k] = o.farD; cav[k] = o.cav;
        if (o.roadD < 60) nearRoad = true;
        if (o.under) hasWater = true;
        if (o.h < minH) minH = o.h; if (o.h > maxH) maxH = o.h;
      }
    }
  }
  const G = level ? clearRoad(H, NB, x0 - step, z0 - step, step) : H;      // hauteurs dessinées ; la pente et l'éclairage gardent le vrai relief
  // sommets : position (relative à la tuile), normale, poids des 8 matériaux, teinte, rangs ; puis la jupe (bord rabattu vers le bas)
  // jupes : les quatre bords et, pour les tuiles à trous, les six lignes où un trou peut s'ouvrir (terrain.js, _index)
  const skirt = (level ? 10 : 4) * V;
  const nv = cnt + skirt;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), w0 = new Float32Array(nv * 4), w1 = new Float32Array(nv * 4), tint = new Float32Array(nv * 3), stripe = new Float32Array(nv), relief = new Float32Array(nv);
  const W = new Float32Array(8), T = new Float32Array(3), ST = new Float32Array(1);
  const cover = new Uint8Array(cnt), crop = new Uint8Array(cnt), slopeA = new Float32Array(cnt), Hc = new Float32Array(cnt);
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const k = j * V + i, hb = (j + 1) * NB + (i + 1);
      const h = H[hb];
      const dx = (H[hb + 1] - H[hb - 1]) / (2 * step), dz = (H[hb + NB] - H[hb - NB]) / (2 * step);
      const inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      if (G[hb] < minH) minH = G[hb];
      pos[k * 3] = i * step; pos[k * 3 + 1] = G[hb]; pos[k * 3 + 2] = j * step;
      nor[k * 3] = -dx * inv; nor[k * 3 + 1] = inv; nor[k * 3 + 2] = -dz * inv;
      const slope = Math.sqrt(dx * dx + dz * dz);
      slopeA[k] = slope; Hc[k] = G[hb];
      o.h = h; o.roadD = info2.roadD[k]; o.dr = info2.dr[k]; o.rw = info2.rw[k]; o.wl = info2.wl[k]; o.lakeRn = info2.lakeRn[k];
      o.under = !!info2.under[k]; o.vill = info2.vill[k]; o.lakePond = !!info2.pond[k];
      cover[k] = weights(x0 + i * step, z0 + j * step, o, slope, W, 0, T, 0, ST, 0);
      crop[k] = o.crop;
      for (let q = 0; q < 4; q++) { w0[k * 4 + q] = W[q]; w1[k * 4 + q] = W[q + 4]; }
      tint[k * 3] = T[0]; tint[k * 3 + 1] = T[1]; tint[k * 3 + 2] = T[2];
      stripe[k] = ST[0]; relief[k] = cav[k];
    }
  }
  if (skirt) {
    let s = cnt;      // profondeur : plus grande en pente, où la maille voisine s'écarte davantage
    const border = [];
    for (let i = 0; i < V; i++) border.push(i);                         // bord nord (j = 0)
    for (let i = 0; i < V; i++) border.push((V - 1) * V + i);           // bord sud
    for (let j = 0; j < V; j++) border.push(j * V);                     // bord ouest
    for (let j = 0; j < V; j++) border.push(j * V + V - 1);             // bord est
    if (level) {
      for (let c = 1; c < 4; c++) for (let i = 0; i < V; i++) border.push(c * N / 4 * V + i);
      for (let c = 1; c < 4; c++) for (let j = 0; j < V; j++) border.push(j * V + c * N / 4);
    }
    for (const k of border) {
      pos[s * 3] = pos[k * 3]; pos[s * 3 + 1] = pos[k * 3 + 1] - (level ? 24 : 6 + 14 * Math.min(4, slopeA[k])); pos[s * 3 + 2] = pos[k * 3 + 2];
      nor.copyWithin(s * 3, k * 3, k * 3 + 3); w0.copyWithin(s * 4, k * 4, k * 4 + 4); w1.copyWithin(s * 4, k * 4, k * 4 + 4);
      tint.copyWithin(s * 3, k * 3, k * 3 + 3); stripe[s] = stripe[k]; relief[s] = relief[k];
      s++;
    }
  }
  const out = { id: m.id, level, tx, tz, size, seg, x0, z0, minH, maxH: Math.max(maxH, minH + 1), nearRoad, hasWater, pos, nor, w0, w1, tint, stripe, relief, H: Hc, cover, crop, slope: slopeA };
  const transfer = [pos.buffer, nor.buffer, w0.buffer, w1.buffer, tint.buffer, stripe.buffer, relief.buffer, Hc.buffer, cover.buffer, crop.buffer, slopeA.buffer];
  if (m.map) { out.macro = macroMap(m, Hb, Sx, Sz, Er, NB, step); transfer.push(out.macro.buffer); }
  if (m.veg) {
    const veg = vegetation(m, out, info2, step, V);
    out.veg = veg; transfer.push(veg.buffer);
  }
  if (level === 0) { out.roadD = info2.roadD; out.under = info2.under; out.water = info2.water; transfer.push(info2.roadD.buffer, info2.under.buffer, info2.water.buffer); }
  return { out, transfer };
}

/**
 * Carte de relief de détail d'une tuile lointaine (m.map × m.map pixels, RGBA) : bien plus fine que la maille, elle porte au pixel
 * les ravins que la géométrie ne peut pas dessiner. r, g : normale (x, z) ; b : creux et arêtes ; a : grands couloirs.
 * Les bords tombent pile sur ceux de la tuile : les cartes voisines se raccordent.
 */
function macroMap(m, Hb, Sx, Sz, Er, NB, step) {
  const n = m.map, px = new Uint8Array(n * n * 4), size = m.size, wave = size / n * 4, k2 = 1 / (2 * step), e = {};
  const x0 = m.tx * size, z0 = m.tz * size, ds = size / (n - 1);
  for (let j = 0; j < n; j++) {
    const z = j * ds, fz = Math.min(z / step + 1, NB - 2.001), iz = Math.floor(fz), az = fz - iz;
    for (let i = 0; i < n; i++) {
      const x = i * ds, fx = Math.min(x / step + 1, NB - 2.001), ix = Math.floor(fx), ax = fx - ix, q = iz * NB + ix;
      const a = (1 - ax) * (1 - az), b = ax * (1 - az), c = (1 - ax) * az, d = ax * az;
      let gx = ((Hb[q + 1] - Hb[q - 1]) * a + (Hb[q + 2] - Hb[q]) * b + (Hb[q + NB + 1] - Hb[q + NB - 1]) * c + (Hb[q + NB + 2] - Hb[q + NB]) * d) * k2;
      const q2 = iz < NB - 2 ? q + 2 * NB : q + NB;
      let gz = ((Hb[q + NB] - Hb[q - NB]) * a + (Hb[q + NB + 1] - Hb[q - NB + 1]) * b + (Hb[q2] - Hb[q]) * c + (Hb[q2 + 1] - Hb[q + 1]) * d) * k2;
      const er = Er[q] * a + Er[q + 1] * b + Er[q + NB] * c + Er[q + NB + 1] * d;
      let cv = 0, big = 0;
      if (er > 0.001) {
        const sx = Sx[q] * a + Sx[q + 1] * b + Sx[q + NB] * c + Sx[q + NB + 1] * d, sz = Sz[q] * a + Sz[q + 1] * b + Sz[q + NB] * c + Sz[q + NB + 1] * d;
        far.erode(x0 + x, z0 + z, sx, sz, er, wave, e);
        gx += e.gx; gz += e.gz; cv = e.cav * er; big = e.big * er;
      }
      const inv = 1 / Math.sqrt(gx * gx + 1 + gz * gz), p = (j * n + i) * 4;
      px[p] = Math.round((0.5 - 0.5 * gx * inv) * 255); px[p + 1] = Math.round((0.5 - 0.5 * gz * inv) * 255);
      px[p + 2] = Math.round(clamp(0.5 + 0.5 * cv, 0, 1) * 255); px[p + 3] = Math.round(clamp(0.5 + 0.5 * big, 0, 1) * 255);
    }
  }
  return px;
}

// arbres, buissons, rochers et bottes de foin de la tuile : [x, y, z, échelle, rotation, espèce, variante, r, g, b]
function vegetation(m, t, inf, step, V) {
  const list = [];
  const P = L.P, B = L.bio, half = L.roadHalf;
  const dense = m.level === 0 ? 1 : 0.55;
  const st = m.level === 0 ? 5.2 : 7.4;
  const n = Math.floor(m.size / st);
  const hAt = (x, z) => {
    const fx = clamp((x - t.x0) / step, 0, V - 1.001), fz = clamp((z - t.z0) / step, 0, V - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, q = iz * V + ix;
    return (t.H[q] * (1 - ax) + t.H[q + 1] * ax) * (1 - az) + (t.H[q + V] * (1 - ax) + t.H[q + V + 1] * ax) * az;
  };
  const push = (x, y, z, sc, sp, rnd) => {
    const g = 0.9 + rnd() * 0.2;
    list.push(x, y, z, sc, rnd() * Math.PI * 2, sp, Math.floor(rnd() * 3), g * (0.94 + rnd() * 0.1), g * (0.94 + rnd() * 0.1), g * (0.94 + rnd() * 0.08));
  };
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) {
      const rnd = mulberry(Math.imul(m.tx * 1024 + gi, 73856093) ^ Math.imul(m.tz * 1024 + gj, 19349663) ^ Math.imul(L.seed + m.level, 83492791));
      const x = t.x0 + (gi + 0.1 + rnd() * 0.8) * st, z = t.z0 + (gj + 0.1 + rnd() * 0.8) * st;
      const ix = clamp(Math.round((x - t.x0) / step), 0, V - 1), iz = clamp(Math.round((z - t.z0) / step), 0, V - 1);
      const k = iz * V + ix;
      if (inf.under[k] || inf.lakeRn[k] < 1.25) continue;
      if (inf.roadD[k] < half + 4.5) continue;
      if (inf.vill[k] > 0.15 && inf.roadD[k] < 40) { if (rnd() < 0.05 && inf.roadD[k] > half + 15) push(x, hAt(x, z) - 0.1, z, 0.7 + rnd() * 0.5, SP.BUSH, rnd); continue; }
      const cov = t.cover[k], slope = t.slope[k];
      const y = hAt(x, z);
      const r = rnd();
      const sc = 0.75 + rnd() * 0.55;
      const nearRiver = inf.dr[k] < inf.rw[k] + 16 && inf.dr[k] > inf.rw[k] + 3;
      if (nearRiver && r < 0.16) { push(x, y - 0.2, z, sc, r < 0.06 ? SP.WILLOW : SP.POPLAR, rnd); continue; }
      const C = COVER;
      switch (cov) {
        case C.FOREST: {
          if (r > 0.9 * dense) break;
          const south = B.south && y < 800;
          if (south && rnd() < 0.55) push(x, y - 0.3, z, sc, SP.PINE, rnd);
          else if (!south && y < 1300 && rnd() < B.birch * 0.6) push(x, y - 0.3, z, sc, SP.BIRCH, rnd);
          else {
            const conif = y > 950 + 250 * L.noiseC.noise(x / 300, z / 300) || rnd() < 0.15;
            push(x, y - 0.3, z, conif ? sc * 1.1 : sc, conif ? SP.SPRUCE : SP.BROADLEAF, rnd);
          }
          if (m.level === 0 && rnd() < 0.25) { const bx = x + (rnd() - 0.5) * 3, bz = z + (rnd() - 0.5) * 3; push(bx, hAt(bx, bz) - 0.1, bz, 0.6 + rnd() * 0.5, SP.BUSH, rnd); }
          break;
        }
        case C.MEADOW:
          if (r < P.meadowTrees * 1.4) push(x, y - 0.3, z, sc * 1.15, y > 1250 ? SP.SPRUCE : SP.BROADLEAF, rnd);
          else if (r < P.meadowTrees * 1.4 + 0.015 * dense) push(x, y - 0.1, z, sc, SP.BUSH, rnd);
          else if (r > 0.994 && m.level === 0) push(x, y - 0.25, z, 0.4 + rnd() * 0.9, SP.ROCK, rnd);
          break;
        case C.HEDGE:
          if (r < 0.55) push(x, y - 0.1, z, sc * 1.15, SP.BUSH, rnd);
          else if (r < 0.7) push(x, y - 0.3, z, sc, SP.BROADLEAF, rnd);
          break;
        case C.FIELD:
          if (m.level === 0 && r < 0.012 && info.hay && L.cropHay[t.crop[k]]) push(x, y, z, 0.95 + rnd() * 0.15, SP.HAY, rnd);
          break;
        case C.GARRIGUE:
          if (r < 0.05) push(x, y - 0.2, z, sc, SP.OLIVE, rnd);
          else if (r < 0.065) push(x, y - 0.2, z, sc, SP.CYPRESS, rnd);
          else if (r < 0.085) push(x, y - 0.3, z, sc * 0.9, SP.PINE, rnd);
          else if (r < 0.26 * dense) push(x, y - 0.15, z, sc * 0.6, SP.BUSH, rnd);
          else if (r < 0.29) push(x, y - 0.2, z, 0.4 + rnd() * 0.8, SP.ROCK, rnd);
          break;
        case C.HEATH:
          if (r < 0.03) push(x, y - 0.2, z, sc * 0.6, SP.SPRUCE, rnd);
          else if (r < 0.045 && y < 1500) push(x, y - 0.3, z, sc * 0.8, SP.BIRCH, rnd);
          else if (r < 0.2 * dense) push(x, y - 0.1, z, sc * 0.5, SP.BUSH, rnd);
          else if (r < 0.23) push(x, y - 0.2, z, 0.4 + rnd() * 0.9, SP.ROCK, rnd);
          break;
        case C.WETLAND:
          if (r < 0.03) push(x, y - 0.2, z, sc * 0.9, SP.WILLOW, rnd);
          else if (r < 0.05) push(x, y - 0.2, z, sc, SP.POPLAR, rnd);
          else if (r < 0.1 * dense) push(x, y - 0.1, z, sc * 0.6, SP.BUSH, rnd);
          break;
        case C.ALPINE:
          if (r < 0.05 * P.rockiness) push(x, y - 0.3, z, 0.6 + rnd() * 1.6, SP.ROCK, rnd);
          else if (r < 0.075) push(x, y - 0.3, z, sc * 0.75, SP.SPRUCE, rnd);
          break;
        case C.ROCK:
          if (r < 0.14) push(x, y - 0.8, z, 1.1 + rnd() * 2.4, SP.ROCK, rnd);
          else if (r < 0.18 && slope < 1.2) push(x, y - 0.3, z, sc * 0.8, SP.SPRUCE, rnd);
          break;
        default: break;
      }
    }
  }
  // vergers et vignes : rangs alignés sur les rangs des champs
  if (m.level === 0) { orchards(m, t, inf, step, V, list, hAt); vines(m, t, inf, step, V, list, hAt); }
  return Float32Array.from(list);
}

function orchards(m, t, inf, step, V, list, hAt) {
  const dir = L.bio.rowDir, sp = 8;
  const ux = dir[0], uz = dir[1], vx = -uz, vz = ux;
  const corners = [[t.x0, t.z0], [t.x0 + m.size, t.z0], [t.x0, t.z0 + m.size], [t.x0 + m.size, t.z0 + m.size]];
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, z] of corners) { const a = x * ux + z * uz, b = x * vx + z * vz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  for (let a = Math.ceil(a0 / sp) * sp; a <= a1; a += sp) {
    for (let b = Math.ceil(b0 / sp) * sp; b <= b1; b += sp) {
      const x = a * ux + b * vx, z = a * uz + b * vz;
      if (x < t.x0 || z < t.z0 || x >= t.x0 + m.size || z >= t.z0 + m.size) continue;
      const k = clamp(Math.round((z - t.z0) / step), 0, V - 1) * V + clamp(Math.round((x - t.x0) / step), 0, V - 1);
      if (t.cover[k] !== COVER.ORCHARD || inf.roadD[k] < L.roadHalf + 5) continue;
      const rnd = mulberry(Math.imul(Math.round(a), 2654435761) ^ Math.imul(Math.round(b), 40503));
      const sc = 0.85 + rnd() * 0.3;
      list.push(x, hAt(x, z) - 0.2, z, sc, rnd() * 6.28, L.bio.south && rnd() < 0.5 ? SP.OLIVE : SP.FRUIT, Math.floor(rnd() * 3), 1, 1, 1);
    }
  }
}

// ceps de vigne : sur les rangs peints par le terrain (espacement 3,2 m, un cep tous les 1,2 m), dans les deux orientations
function vines(m, t, inf, step, V, list, hAt) {
  let any = false;
  for (let k = 0; k < t.stripe.length && !any; k++) if (t.stripe[k] % 8 === STRIPE.VINE) any = true;
  if (!any) return;
  const dir = L.bio.rowDir;
  for (const rot of [0, 8]) {
    const ux = rot ? -dir[1] : dir[0], uz = rot ? dir[0] : dir[1];      // le long des rangs
    const vx = -uz, vz = ux;                                             // à travers
    const corners = [[t.x0, t.z0], [t.x0 + m.size, t.z0], [t.x0, t.z0 + m.size], [t.x0 + m.size, t.z0 + m.size]];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of corners) { const a = x * ux + z * uz, b = x * vx + z * vz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    for (let b = Math.ceil(b0 / 3.2) * 3.2; b <= b1; b += 3.2) {
      for (let a = Math.ceil(a0 / 1.2) * 1.2; a <= a1; a += 1.2) {
        const x = a * ux + b * vx, z = a * uz + b * vz;
        if (x < t.x0 || z < t.z0 || x >= t.x0 + m.size || z >= t.z0 + m.size) continue;
        const k = clamp(Math.round((z - t.z0) / step), 0, V - 1) * V + clamp(Math.round((x - t.x0) / step), 0, V - 1);
        if (t.stripe[k] !== STRIPE.VINE + rot || inf.roadD[k] < L.roadHalf + 3) continue;
        const rnd = mulberry(Math.imul(Math.round(a * 10), 2654435761) ^ Math.imul(Math.round(b * 10), 40503));
        const g = 0.9 + rnd() * 0.15;
        list.push(x, hAt(x, z) - 0.05, z, 0.85 + rnd() * 0.3, Math.atan2(ux, uz) + (rnd() - 0.5) * 0.3, SP.VINE, Math.floor(rnd() * 3), g, g, g * 0.95);
      }
    }
  }
}

/* ---------------------------------------------------------------- messages */

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      importScripts(m.base + 'util.js', m.base + 'ambiances.js', m.base + 'route.js', m.base + 'landscape.js');
      B3D = self.B3D;
      COVER = B3D.Landscape.COVER; STRIPE = B3D.Landscape.STRIPE;
      route = new B3D.Route({ name: m.name, points: m.points });
      L = new B3D.Landscape(route, m.seed);
      info = { dry: m.dry || 0, hay: m.hay !== false };
      far = new FarField(route, L, m.margin || 12000, 128);
      slopes = new Slopes(route, L);
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'tile') {
      const { out, transfer } = buildTile(m);
      out.type = 'tile';
      self.postMessage(out, transfer);
    } else if (m.type === 'heights') {
      // altitudes de points isolés (caméras, objets loin de la route)
      const pts = m.pts, res = new Float32Array(pts.length / 2), o = {};
      for (let i = 0; i < res.length; i++) res[i] = sampleAt(pts[i * 2], pts[i * 2 + 1], o).h;
      self.postMessage({ type: 'heights', id: m.id, res }, [res.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, text: String(err && err.message || err), stack: String(err && err.stack || '') });
  }
};
