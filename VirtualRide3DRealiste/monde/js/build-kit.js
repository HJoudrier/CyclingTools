/* Virtual Ride 3D Réaliste — atelier de géométrie du décor construit : un écrivain de sommets compact et les pièces de base dont tout
   le reste est assemblé (kitbashing) : boîtes à arêtes chanfreinées et normales pondérées, cylindres, tubes, profils, nappes de feuilles.
   Un sommet (36 octets) : position, normale, uv en mètres, couleur (racine carrée du linéaire) et part teintable (a),
     aMat  : rugosité, métal, couche de texture (255 : aucune), nature (KINDS) ;
     aMask : crasse, coulures, usure des arêtes, mousse — ou, pour une vitre, demi-largeur / 4, demi-hauteur / 4, graine, état (éclairée, rideaux).
   Repère local : x vers la droite de la façade, y vers le haut, z vers l'extérieur. Sans dépendance au navigateur (essayé sous Node). */
import * as THREE from 'three';
import { TEX } from './build-textures.js';

/** Nature d'un sommet (aMat.w) : surface, vitre (intérieur suggéré), vitre à cadre peint (lointain), panneau de l'atlas, lampe, fil, toile au vent. */
export const KINDS = { SOLID: 0, GLASS: 1, GLASS_FAR: 2, ATLAS: 3, LAMP: 4, WIRE: 5, CLOTH: 6 };

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const pick = (rnd, list) => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
export const hash2 = (a, b) => { let h = Math.imul(a | 0, 0x9E3779B1) ^ Math.imul(b | 0, 0x85EBCA6B); h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

export class Geo {
  constructor(cap = 4096) {
    this.cap = cap; this.nv = 0; this.ni = 0;
    this.pos = new Float32Array(cap * 3); this.nor = new Int8Array(cap * 4); this.uv = new Float32Array(cap * 2);
    this.colr = new Uint8Array(cap * 4); this.matr = new Uint8Array(cap * 4); this.mask = new Uint8Array(cap * 4);
    this.idx = new Uint32Array(cap * 3);
    this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];   // colonnes x, y, z puis origine
    this.stack = [];
    this.lod = 0;
    this._c = [128, 128, 128, 0]; this._m = [204, 0, 255, 0]; this._k = [0, 0, 0, 0];
  }

  /* ---------- état ---------- */

  /** Couleur linéaire (0..1) ; t : part teintée par la couleur de l'instance. */
  color(c, k = 1, t = 0) { this._c = [u8(Math.sqrt(c[0] * k)), u8(Math.sqrt(c[1] * k)), u8(Math.sqrt(c[2] * k)), u8(t)]; return this; }
  /** Matière : rugosité, métal, couche de texture (TEX ou −1), nature (KINDS). Avec une texture, 0,5 garde sa rugosité. */
  mat(rough, metal = 0, layer = -1, kind = 0) { this._m = [u8(rough), u8(metal), layer < 0 ? 255 : layer, kind]; return this; }
  /** Couleur et texture d'une pièce, en un appel. */
  tex(layer, c, k = 1, rough = 0.5) { return this.color(c, k).mat(rough, 0, layer, 0); }
  masks(grime = 0, streak = 0, wear = 0, moss = 0) { this._k = [u8(grime), u8(streak), u8(wear), u8(moss)]; return this; }

  push() { this.stack.push(this.m); this.m = this.m.slice(); return this; }
  pop() { this.m = this.stack.pop(); return this; }
  /** Enchaîne un déplacement (x, y, z) puis une rotation d'axe y (rad), dans le repère courant. */
  move(x, y, z, ry = 0) {
    const m = this.m;
    m[9] += m[0] * x + m[3] * y + m[6] * z; m[10] += m[1] * x + m[4] * y + m[7] * z; m[11] += m[2] * x + m[5] * y + m[8] * z;
    if (ry) this.turn(ry);
    return this;
  }
  turn(a) { const m = this.m, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const x = m[k], z = m[6 + k]; m[k] = x * c - z * s; m[6 + k] = x * s + z * c; } return this; }
  /** Rotation d'axe x (bascule) ou z (roulis). */
  tilt(a) { const m = this.m, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const y = m[3 + k], z = m[6 + k]; m[3 + k] = y * c + z * s; m[6 + k] = -y * s + z * c; } return this; }
  roll(a) { const m = this.m, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const x = m[k], y = m[3 + k]; m[k] = x * c + y * s; m[3 + k] = -x * s + y * c; } return this; }
  scale(x, y, z) { const m = this.m; for (let k = 0; k < 3; k++) { m[k] *= x; m[3 + k] *= y; m[6 + k] *= z; } return this; }
  /** Repère posé dans le monde : origine, cap (l'axe z local regarde vers (nx, nz)). */
  place(x, y, z, nx, nz) { this.m = [nz, 0, -nx, 0, 1, 0, nx, 0, nz, x, y, z]; return this; }

  /* ---------- sommets ---------- */

  _grow(v, i) {
    if (this.nv + v > this.cap) {
      let c = this.cap; while (c < this.nv + v) c *= 2;
      for (const [k, n] of [['pos', 3], ['nor', 4], ['uv', 2], ['colr', 4], ['matr', 4], ['mask', 4]]) { const a = new this[k].constructor(c * n); a.set(this[k]); this[k] = a; }
      this.cap = c;
    }
    if (this.ni + i > this.idx.length) { let c = this.idx.length; while (c < this.ni + i) c *= 2; const a = new Uint32Array(c); a.set(this.idx); this.idx = a; }
  }

  v(x, y, z, nx, ny, nz, u, v) {
    if (this.nv >= this.cap) this._grow(1, 0);
    const m = this.m, i = this.nv++, p = i * 3, q = i * 4;
    this.pos[p] = m[0] * x + m[3] * y + m[6] * z + m[9]; this.pos[p + 1] = m[1] * x + m[4] * y + m[7] * z + m[10]; this.pos[p + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
    let a = m[0] * nx + m[3] * ny + m[6] * nz, b = m[1] * nx + m[4] * ny + m[7] * nz, c = m[2] * nx + m[5] * ny + m[8] * nz;
    const l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
    this.nor[q] = a * l; this.nor[q + 1] = b * l; this.nor[q + 2] = c * l;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    const C = this._c, M = this._m, K = this._k;
    for (let k = 0; k < 4; k++) { this.colr[q + k] = C[k]; this.matr[q + k] = M[k]; this.mask[q + k] = K[k]; }
    return i;
  }
  tri(a, b, c) { if (this.ni + 3 > this.idx.length) this._grow(0, 3); const I = this.idx; I[this.ni++] = a; I[this.ni++] = b; I[this.ni++] = c; }
  face(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /** Quadrilatère a, b, c, d ([x, y, z], sens direct vu de dehors), uv en mètres (ab : u, ad : v). */
  quad(a, b, c, d, u0 = 0, v0 = 0) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const lu = Math.hypot(...e), lv = Math.hypot(...f);
    const lc = Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]);
    this.face(this.v(...a, ...n, u0, v0), this.v(...b, ...n, u0 + lu, v0), this.v(...c, ...n, u0 + lc, v0 + lv), this.v(...d, ...n, u0, v0 + lv));
  }
  tri3(a, b, c) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], lu = Math.hypot(...e) || 1, t = (e[0] * f[0] + e[1] * f[1] + e[2] * f[2]) / lu;
    this.tri(this.v(...a, ...n, 0, 0), this.v(...b, ...n, lu, 0), this.v(...c, ...n, t, Math.sqrt(Math.max(0, f[0] * f[0] + f[1] * f[1] + f[2] * f[2] - t * t))));
  }

  /**
   * Boîte : x, z au centre, y en bas. b : chanfrein (m) — les faces gardent leur normale et le chanfrein passe de l'une à l'autre (normales
   * pondérées par l'aire) ; sans chanfrein au loin. skip : faces omises ('b' dessous, 't' dessus, 'l' gauche, 'r' droite, 'f' devant, 'k' derrière).
   */
  box(x, y, z, w, h, d, b = 0, skip = 'b') {
    const X = w / 2, Y = h / 2, Z = d / 2, cy = y + Y;
    if (this.lod > 0) b = 0;
    b = Math.min(b, X * 0.45, Y * 0.45, Z * 0.45);
    const F = { r: [0, 1, 2, 1], l: [0, 1, 2, -1], t: [1, 2, 0, 1], b: [1, 2, 0, -1], f: [2, 0, 1, 1], k: [2, 0, 1, -1] };
    const S = [X, Y, Z], id = {};
    for (const key in F) {
      if (skip.includes(key)) continue;
      const [ax, bx, cx, s] = F[key], q = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[ax] = s * S[ax]; p[bx] = i * (S[bx] - b); p[cx] = j * (S[cx] - b); n[ax] = s;
        const u = ax === 1 ? p[0] : ax === 0 ? -p[2] * s : p[0] * s, v = ax === 1 ? p[2] : p[1] + Y;
        const k = this.v(x + p[0], cy + p[1], z + p[2], n[0], n[1], n[2], u + x + z, v);
        q.push(k); id[key + (p[0] > 0 ? 1 : 0) + (p[1] > 0 ? 1 : 0) + (p[2] > 0 ? 1 : 0)] = k;
      }
      if (s > 0) this.face(q[0], q[1], q[2], q[3]); else this.face(q[1], q[0], q[3], q[2]);
    }
    if (b <= 0) return;
    // arêtes et coins : relient les sommets des faces voisines
    const E = (f1, f2, a, c) => { const p = id[f1 + a], q = id[f1 + c], r = id[f2 + c], t = id[f2 + a]; if (p === undefined || r === undefined) return; this._oriented(p, q, r, t); };
    E('f', 't', '011', '111'); E('t', 'k', '010', '110'); E('f', 'b', '001', '101'); E('b', 'k', '000', '100');
    E('f', 'r', '101', '111'); E('f', 'l', '001', '011'); E('k', 'r', '100', '110'); E('k', 'l', '000', '010');
    E('r', 't', '110', '111'); E('l', 't', '010', '011'); E('r', 'b', '100', '101'); E('l', 'b', '000', '001');
    for (const c of ['000', '001', '010', '011', '100', '101', '110', '111']) {
      const p = id[(c[0] === '1' ? 'r' : 'l') + c], q = id[(c[1] === '1' ? 't' : 'b') + c], r = id[(c[2] === '1' ? 'f' : 'k') + c];
      if (p === undefined || q === undefined || r === undefined) continue;
      this._orientedTri(p, q, r);
    }
  }
  _nrm(i) { const q = i * 4; return [this.nor[q], this.nor[q + 1], this.nor[q + 2]]; }
  _facing(a, b, c) {
    const P = this.pos, A = a * 3, B = b * 3, C = c * 3;
    const e = [P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]], f = [P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]];
    const n = this._nrm(a), m = this._nrm(c);
    return (e[1] * f[2] - e[2] * f[1]) * (n[0] + m[0]) + (e[2] * f[0] - e[0] * f[2]) * (n[1] + m[1]) + (e[0] * f[1] - e[1] * f[0]) * (n[2] + m[2]);
  }
  _oriented(a, b, c, d) { if (this._facing(a, b, c) >= 0) this.face(a, b, c, d); else this.face(a, d, c, b); }
  _orientedTri(a, b, c) { if (this._facing(a, b, c) >= 0) this.tri(a, b, c); else this.tri(a, c, b); }

  /** Cylindre ou cône vertical de base (x, y, z). caps : 't' dessus, 'b' dessous. */
  cyl(x, y, z, r0, r1, h, n = 10, caps = 't') {
    if (this.lod > 0) n = Math.max(4, Math.round(n * 0.5));
    const sl = (r0 - r1) / (h || 1), i0 = this.nv, per = Math.PI * (r0 + r1);
    for (let k = 0; k <= n; k++) {
      const a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.v(x + c * r0, y, z + s * r0, c, sl, s, k / n * per, 0); this.v(x + c * r1, y + h, z + s * r1, c, sl, s, k / n * per, h);
    }
    for (let k = 0; k < n; k++) { const a = i0 + k * 2; this.face(a, a + 1, a + 3, a + 2); }
    if (caps.includes('t') && r1 > 0) this.disc(x, y + h, z, r1, n, 1);
    if (caps.includes('b')) this.disc(x, y, z, r0, n, -1);
  }
  disc(x, y, z, r, n = 10, s = 1) {
    const c = this.v(x, y, z, 0, s, 0, 0, 0), i0 = this.nv;
    for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; this.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, s, 0, Math.cos(a) * r, Math.sin(a) * r); }
    for (let k = 0; k < n; k++) if (s > 0) this.tri(c, i0 + k + 1, i0 + k); else this.tri(c, i0 + k, i0 + k + 1);
  }
  /** Solide de révolution d'axe y : profil [[r, y], …] de bas en haut, normales lissées sauf arêtes vives (angle > 50°). */
  lathe(x, y, z, prof, n = 12) {
    if (this.lod > 0) n = Math.max(5, Math.round(n * 0.5));
    let v0 = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const [ra, ya] = prof[j], [rb, yb] = prof[j + 1], len = Math.hypot(rb - ra, yb - ya) || 1e-6;
      const N = [(yb - ya) / len, -(rb - ra) / len];
      const near = (o) => { if (!o) return N; const l = Math.hypot(o[1][0] - o[0][0], o[1][1] - o[0][1]) || 1e-6, m = [(o[1][1] - o[0][1]) / l, -(o[1][0] - o[0][0]) / l]; return m[0] * N[0] + m[1] * N[1] > 0.64 ? [m[0] + N[0], m[1] + N[1]] : N; };
      const na = near(j ? [prof[j - 1], prof[j]] : null), nb = near(j < prof.length - 2 ? [prof[j + 1], prof[j + 2]] : null), i0 = this.nv;
      for (let k = 0; k <= n; k++) {
        const a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), u = k / n * Math.PI * (ra + rb);
        this.v(x + c * ra, y + ya, z + s * ra, c * na[0], na[1], s * na[0], u, v0); this.v(x + c * rb, y + yb, z + s * rb, c * nb[0], nb[1], s * nb[0], u, v0 + len);
      }
      for (let k = 0; k < n; k++) { const a = i0 + k * 2; if (ra > 1e-4) this.tri(a, a + 1, a + 2); if (rb > 1e-4) this.tri(a + 1, a + 3, a + 2); }
      v0 += len;
    }
  }
  /** Tube le long de points [[x, y, z], …] ; r : rayon ou fonction de t (0..1). */
  tube(pts, r, n = 6, caps = true) {
    if (this.lod > 0) n = Math.max(3, Math.round(n * 0.5));
    const K = pts.length, i0 = this.nv, rad = typeof r === 'function' ? r : () => r;
    let px = null, len = 0;
    for (let j = 0; j < K; j++) {
      const a = pts[Math.max(0, j - 1)], b = pts[Math.min(K - 1, j + 1)];
      const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...t) || 1; t[0] /= l; t[1] /= l; t[2] /= l;
      if (!px) px = Math.abs(t[1]) < 0.9 ? [t[2], 0, -t[0]] : [1, 0, 0];
      const dp = px[0] * t[0] + px[1] * t[1] + px[2] * t[2];
      px = [px[0] - t[0] * dp, px[1] - t[1] * dp, px[2] - t[2] * dp]; const lp = Math.hypot(...px) || 1; px = [px[0] / lp, px[1] / lp, px[2] / lp];
      const py = [t[1] * px[2] - t[2] * px[1], t[2] * px[0] - t[0] * px[2], t[0] * px[1] - t[1] * px[0]];
      if (j) len += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]);
      const R = rad(j / (K - 1));
      for (let k = 0; k <= n; k++) {
        const an = k / n * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), d = [px[0] * c + py[0] * s, px[1] * c + py[1] * s, px[2] * c + py[2] * s];
        this.v(pts[j][0] + d[0] * R, pts[j][1] + d[1] * R, pts[j][2] + d[2] * R, d[0], d[1], d[2], k / n * 6.28 * R, len);
      }
    }
    for (let j = 0; j < K - 1; j++) for (let k = 0; k < n; k++) { const a = i0 + j * (n + 1) + k, b = a + n + 1; this.face(a, a + 1, b + 1, b); }
    if (caps) for (const j of [0, K - 1]) {
      const a = pts[j], b = pts[j ? K - 2 : 1], N = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], c = this.v(...a, ...N, 0, 0), r0 = this.nv;
      for (let k = 0; k <= n; k++) { const q = (i0 + j * (n + 1) + k); this.v(0, 0, 0, ...N, 0, 0); this.pos.copyWithin((r0 + k) * 3, q * 3, q * 3 + 3); }
      for (let k = 0; k < n; k++) if (j) this.tri(c, r0 + k, r0 + k + 1); else this.tri(c, r0 + k + 1, r0 + k);
    }
  }
  /** Barre droite de section carrée ou ronde (n côtés) entre deux points. */
  bar(a, b, r, n = 4) { this.tube([a, b], r, n, false); }

  /** Profil [[z, y], …] (dehors à gauche en montant) extrudé le long de x de x0 à x1, bouts fermés si caps. */
  extrude(prof, x0, x1, caps = false) {
    let v0 = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const [za, ya] = prof[j], [zb, yb] = prof[j + 1], l = Math.hypot(zb - za, yb - ya) || 1e-6, nz = (yb - ya) / l, ny = -(zb - za) / l;
      this.face(this.v(x0, ya, za, 0, ny, nz, x0, v0), this.v(x1, ya, za, 0, ny, nz, x1, v0), this.v(x1, yb, zb, 0, ny, nz, x1, v0 + l), this.v(x0, yb, zb, 0, ny, nz, x0, v0 + l));
      v0 += l;
    }
    if (caps) for (const [x, s] of [[x0, -1], [x1, 1]]) {
      const c = [0, 0]; for (const p of prof) { c[0] += p[0] / prof.length; c[1] += p[1] / prof.length; }
      const ic = this.v(x, c[1], c[0], s, 0, 0, c[0], c[1]), i0 = this.nv;
      for (const [z, y] of prof) this.v(x, y, z, s, 0, 0, z, y);
      for (let j = 0; j < prof.length; j++) { const a = i0 + j, b = i0 + (j + 1) % prof.length; if (s > 0) this.tri(ic, b, a); else this.tri(ic, a, b); }
    }
  }

  /** Surface de points f(i, j) → [x, y, z] (i : 0..ni, j : 0..nj), normales lissées ; le sens i puis j tourne autour de la normale. */
  surf(ni, nj, f) {
    const P = []; for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) P.push(f(i, j));
    const at = (i, j) => P[j * (ni + 1) + i], loop = Math.hypot(...[0, 1, 2].map((c) => at(0, 0)[c] - at(ni, 0)[c])) < 1e-6, i0 = this.nv;
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
      const a = i > 0 ? at(i - 1, j) : loop ? at(ni - 1, j) : at(0, j), b = i < ni ? at(i + 1, j) : loop ? at(1, j) : at(ni, j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(nj, j + 1)), p = at(i, j);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      this.v(p[0], p[1], p[2], u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0], p[0] + p[2], p[1]);
    }
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const a = i0 + j * (ni + 1) + i; this.face(a, a + 1, a + ni + 2, a + ni + 1); }
  }

  /** Boule (ou ellipsoïde) peu maillée. */
  ball(x, y, z, rx, ry, rz, n = 8) {
    if (this.lod > 0) n = Math.max(4, Math.round(n * 0.6));
    const m = Math.max(3, Math.round(n * 0.6)), i0 = this.nv;
    for (let j = 0; j <= m; j++) for (let k = 0; k <= n; k++) {
      const t = j / m * Math.PI, a = k / n * Math.PI * 2, s = Math.sin(t), d = [s * Math.cos(a), -Math.cos(t), s * Math.sin(a)];
      this.v(x + d[0] * rx, y + d[1] * ry, z + d[2] * rz, d[0] / rx, d[1] / ry, d[2] / rz, k / n * 6.28 * rx, j / m * 3.14 * ry);
    }
    for (let j = 0; j < m; j++) for (let k = 0; k < n; k++) { const a = i0 + j * (n + 1) + k, b = a + n + 1; if (j) this.tri(a, b + 1, a + 1); if (j < m - 1) this.tri(a, b, b + 1); }
  }

  /** Touffe : petites feuilles (quadrilatères) sur une enveloppe ellipsoïdale, normales de l'enveloppe ; couleurs [feuille, fleur] (fleur nulle : teinte de l'instance), part de fleurs. */
  clump(rnd, x, y, z, rx, ry, rz, count, size, colors, flowers = 0) {
    if (this.lod > 0) { count = Math.ceil(count * 0.3); size *= 1.8; }
    for (let k = 0; k < count; k++) {
      const a = rnd() * 6.283, u = rnd() * 1.7 - 0.7, s = Math.sqrt(Math.max(0, 1 - u * u)), d = [s * Math.cos(a), u, s * Math.sin(a)], rr = 0.75 + 0.3 * rnd();
      const p = [x + d[0] * rx * rr, y + d[1] * ry * rr, z + d[2] * rz * rr], fl = rnd() < flowers;
      this.color(fl ? colors[1] || [1, 1, 1] : colors[0], (fl && !colors[1] ? 0.55 + rnd() * 0.4 : (0.7 + rnd() * 0.6) * (0.65 + 0.35 * (u + 1) / 2)), fl && !colors[1] ? 1 : 0).mat(fl ? 0.6 : 0.65);
      const b = rnd() * 6.283, t = [Math.cos(b), rnd() - 0.5, Math.sin(b)], sz = size * (fl ? 0.8 : 1) * (0.7 + 0.6 * rnd());
      const w = [d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]], lw = Math.hypot(...w) || 1;
      const q = [t[0] + d[0] * 0.5, t[1] + d[1] * 0.5, t[2] + d[2] * 0.5];
      const P = (i, j) => this.v(p[0] + (w[0] / lw * i + q[0] * j) * sz, p[1] + (w[1] / lw * i + q[1] * j) * sz, p[2] + (w[2] / lw * i + q[2] * j) * sz, d[0], d[1] + 0.3, d[2], i, j);
      const i0 = P(-0.5, 0), i1 = P(0, 0.55), i2 = P(0, -0.55), i3 = P(0.5, 0);
      this.face(i0, i2, i3, i1); this.face(i0, i1, i3, i2);
    }
  }

  /** Fil souple entre deux points, flèche sag (m), rayon r : segments élargis à l'écran par le shader (au moins un demi-pixel). */
  wire(a, b, sag, r = 0.008, n = 10) {
    if (this.lod > 0) n = Math.max(3, Math.round(n / 2));
    const M = this._m, C = this._c; this.mat(0.6, 0, -1, KINDS.WIRE);
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, y = -4 * sag * t * (1 - t), dy = b[1] - a[1] - 4 * sag * (1 - 2 * t);
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t], d = [b[0] - a[0], dy, b[2] - a[2]];
      const i = this.v(...p, ...d, -1, r); this.v(...p, ...d, 1, r);
      if (prev !== null) { this.face(prev, prev + 1, i + 1, i); this.face(prev, i, i + 1, prev + 1); }
      prev = i;
    }
    this._m = M; this._c = C;
  }

  /** Panneau rectangulaire de l'atlas : cell = {u0, v0, u1, v1}, coin bas gauche a, axes ab et ad. */
  sign(cell, a, b, d, rough = 0.45) {
    const M = this._m, C = this._c; this.mat(rough, 0, -1, KINDS.ATLAS); this._c = [255, 255, 255, 0];
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    this.face(this.v(...a, ...n, cell.u0, cell.v0), this.v(...b, ...n, cell.u1, cell.v0), this.v(b[0] + f[0], b[1] + f[1], b[2] + f[2], ...n, cell.u1, cell.v1), this.v(...d, ...n, cell.u0, cell.v1));
    this._m = M; this._c = C;
  }

  /* ---------- sortie ---------- */

  get tris() { return this.ni / 3; }

  /** Géométrie three.js (tableaux à la taille juste), décalée de −o si o est donné. */
  build(o) {
    const g = new THREE.BufferGeometry(), n = this.nv, P = this.pos.slice(0, n * 3);
    if (o) for (let i = 0; i < n; i++) { P[i * 3] -= o.x; P[i * 3 + 1] -= o.y; P[i * 3 + 2] -= o.z; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.colr.slice(0, n * 4), 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(this.matr.slice(0, n * 4), 4, true));
    g.setAttribute('aMask', new THREE.BufferAttribute(this.mask.slice(0, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    if (n) g.computeBoundingSphere();
    return g;
  }
}

/** Matières courantes : fonctions qui règlent couleur, texture et rugosité. */
export const M = {
  galva: (g, k = 1) => g.color([0.55, 0.56, 0.57], k).mat(0.42, 0.9),
  zinc: (g) => g.color([0.36, 0.38, 0.40]).mat(0.5, 0.8),
  iron: (g) => g.color([0.028, 0.03, 0.032]).mat(0.5, 0.3),
  green: (g) => g.color([0.02, 0.055, 0.035]).mat(0.42, 0.2),
  steel: (g) => g.color([0.62, 0.63, 0.65]).mat(0.25, 1),
  wood: (g, k = 1) => g.tex(TEX.WOOD, [0.20, 0.13, 0.075], k),
  greywood: (g, k = 1) => g.tex(TEX.WOOD, [0.26, 0.235, 0.20], k),
  granite: (g, k = 1) => g.tex(TEX.GRANITE, [0.36, 0.35, 0.33], k),
  stone: (g, k = 1) => g.tex(TEX.RUBBLE, [0.33, 0.30, 0.26], k),
  rubber: (g) => g.color([0.014, 0.014, 0.015]).mat(0.85),
  white: (g, k = 1) => g.color([0.72, 0.72, 0.70], k).mat(0.5),
  paint: (g, c, rough = 0.45) => g.color(c).mat(rough),
  chrome: (g) => g.color([0.8, 0.8, 0.8]).mat(0.12, 1),
};
