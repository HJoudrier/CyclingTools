/* Virtual Ride 3D Réaliste — couverture du sol : plantes, pierres et bois mort répartis par règles de biome (js/veg-rules.js : couvert,
   altitude, pente, exposition, humidité, distance à la route). Le monde est découpé en cases de 16 m ; chaque case est tirée une fois,
   d'après la graine du monde et sa position (mêmes plantes pour tous les joueurs), quand on s'en approche. À l'image, les cases du
   champ sont recopiées dans une dizaine de maillages instanciés : touffes et fleurs (cartes croisées), fougères (rosettes de frondes),
   rampants, pierres, blocs, troncs, souches. Chaque famille a son rayon et son fondu. */
import * as THREE from 'three';
import { LAYER } from './veg-atlas.js';
import { makeVegMaterial } from './veg-material.js';
import { rockGeometry, logGeometry, stumpGeometry, makeRockMaterial } from './veg-rocks.js';
import { BARK } from './textures.js';
import { rng, cellSeed, patch, understory, ling } from './veg-rules.js';
import { TileReader } from './vegetation.js';
import { tier } from './quality.js';

const CELL = 16, F = 11;    // élément : x, y, z, échelle, rotation, couche, r, g, b, pente x, pente z
/** Par qualité : densité, rayon des plantes, des fougères et du bois, des pierres (m). */
export const SQ = [{ dens: 0.6, plant: 26, fern: 40, wood: 60, stone: 26 }, { dens: 1.5, plant: 46, fern: 75, wood: 110, stone: 50 }, { dens: 2.3, plant: 62, fern: 110, wood: 150, stone: 75 }];

const LIGHT = [{ dens: 0.45, plant: 20, fern: 28, wood: 45, stone: 18 }, { dens: 0.75, plant: 28, fern: 42, wood: 70, stone: 28 }];
// style animé, Haute et Ultra : plus de fleurs, de fougères et de cailloux, et plus loin
const PAINTED = [{ dens: 1, plant: 38, fern: 58, wood: 90, stone: 40 }, { dens: 1.5, plant: 50, fern: 85, wood: 120, stone: 56 }];

/** Plantes : famille de maillage, couche(s), taille (m), variation, teinte par taches. */
const PLANTS = {
  fern: ['fern', LAYER.FERN, 0.78, 0.5], myrtle: ['cross', LAYER.MYRTLE, 0.38, 0.5], heather: ['cross', LAYER.HEATHER, 0.42, 0.5], daisy: ['cross', LAYER.DAISY, 0.34, 0.4],
  buttercup: ['cross', LAYER.BUTTERCUP, 0.44, 0.4], dandelion: ['cross', LAYER.DANDELION, 0.24, 0.4], poppy: ['cross', LAYER.POPPY, 0.48, 0.4], bell: ['cross', LAYER.BELL, 0.40, 0.4],
  umbel: ['cross', LAYER.UMBEL, 0.85, 0.5], graminee: ['cross', LAYER.GRAMINEE, 0.70, 0.5], spike: ['cross', LAYER.SPIKE, 0.85, 0.5], rosette: ['cross', LAYER.ROSETTE, 0.24, 0.5],
  herb: ['cross', LAYER.HERB, 0.55, 0.6], straw: ['cross', LAYER.STRAW, 0.40, 0.5], reed: ['cross', LAYER.REED, 1.55, 0.4], ivy: ['mat', LAYER.IVY, 0.75, 0.6], branch: ['mat', LAYER.TWIGS, 1.0, 0.8],
};
/** Plantes et objets que ce module pose (les arbustes et coussins sont dans js/vegetation.js). */
const KEYS = [...Object.keys(PLANTS), 'stone', 'boulder', 'log', 'stump'];

/* ---------------------------------------------------------------- maillages des plantes */

function plantGeometry(kind) {
  const p = [], n = [], uv = [], m = [], v = [], idx = [];
  const vert = (x, y, z, nx, ny, nz, u, w, ao, sway, ph, wt) => { const l = Math.hypot(nx, ny, nz); p.push(x, y, z); n.push(nx / l, ny / l, nz / l); uv.push(u, w); m.push(0, ao, sway, ph); v.push(0, 0, 0, wt); return p.length / 3 - 1; };
  if (kind === 'cross') {
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI / 3 + 0.2, c = Math.cos(a), s = Math.sin(a), lean = 0.16 * (k % 2 ? 1 : -1), i = p.length / 3;
      for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { const o = lean * (y - 0.1); vert(c * x - s * o, y * 0.98 - 0.02, s * x + c * o, c * x * 0.7, 1, s * x * 0.7, x + 0.5, y, 0.45 + 0.55 * y, y * 0.9, 0.2 + k * 0.31, 0); }
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  } else if (kind === 'fern') {
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785 + (k % 3) * 0.13, c = Math.cos(a), s = Math.sin(a), L = 0.85 + 0.22 * ((k * 7) % 5) / 5; let el = 1.05 + 0.12 * (k % 3), r = 0.02, y = 0;
      const base = p.length / 3, S = 4;
      for (let q = 0; q <= S; q++) {
        const f = q / S;
        for (const x of [-0.5, 0.5]) { const w = x * 0.78 * L, up = Math.abs(x) * -0.06 * f; vert(c * r - s * w, y + up, s * r + c * w, -c * Math.sin(el) * 0.6 - s * x * 0.5, 1, -s * Math.sin(el) * 0.6 + c * x * 0.5, x + 0.5, f, 0.35 + 0.65 * f, f * 1.1, k * 0.125, 0); }
        r += Math.cos(el) * L / S; y += Math.sin(el) * L / S; el -= 0.52;
      }
      for (let q = 0; q < S; q++) { const i = base + q * 2; idx.push(i, i + 1, i + 3, i, i + 3, i + 2); }
    }
  } else {   // rampant : cartes presque couchées, en étoile
    for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.3, c = Math.cos(a), s = Math.sin(a), i = p.length / 3; for (const [x, y] of [[-0.4, 0], [0.4, 0], [0.4, 1], [-0.4, 1]]) vert(c * y * 0.8 - s * x, 0.03 + 0.05 * k * 0.4 + y * 0.09, s * y * 0.8 + c * x, 0, 1, 0, x / 0.8 + 0.5, y, 0.75, 0.1 * y, k * 0.2, 0); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  }
  const g = new THREE.BufferGeometry(), A = (x, k) => new THREE.Float32BufferAttribute(x, k);
  g.setAttribute('position', A(p, 3)); g.setAttribute('normal', A(n, 3)); g.setAttribute('uv', A(uv, 2)); g.setAttribute('aMat', A(m, 4)); g.setAttribute('aPiv', A(v, 4)); g.setIndex(idx);
  return g;
}

export class Scatter {
  /** veg : Vegetation (atlas, matériaux, monde). */
  constructor(veg) {
    this.veg = veg; this.world = veg.world;
    const E = veg.engine, W = veg.world, Q = this.Q = tier(W.Q, SQ, LIGHT, PAINTED, { plantes: ['dens', 'plant', 'fern', 'wood', 'stone'] }), u = veg.u, V4 = (r, k) => new THREE.Vector4(-2, -1, r * (k || 0.72), r);
    const common = { engine: E, u, atlas: veg.atlas, bark: W.tex.bark, plant: true, motion: veg.Q.motion };
    const plant = makeVegMaterial(Object.assign({ range: V4(Q.plant) }, common)).material, fern = makeVegMaterial(Object.assign({ range: V4(Q.fern) }, common)).material;
    const stone = makeRockMaterial({ engine: E, u, ground: W.tex.ground, layer: 4, tile: 1.3, moss: true, gain: 0.95, range: V4(Q.stone) });
    const block = makeRockMaterial({ engine: E, u, ground: W.tex.ground, layer: 4, tile: 2.6, moss: true, gain: 0.85, range: V4(Q.wood * 1.6) });
    const wood = makeRockMaterial({ engine: E, u, bark: W.tex.bark, layer: BARK.OAK, tile: 1.4, moss: true, gain: 0.9, range: V4(Q.wood) });
    const trunk = makeRockMaterial({ engine: E, u, bark: W.tex.bark, layer: BARK.OAK, tile: 1.4, moss: true, gain: 0.9, lying: true, range: V4(Q.wood) });
    // light : maillage de l'ombre au-delà de la première cascade (un lot par cascade, js/shadows.js) ; sans lui, pas d'ombre portée
    const M = (geo, mat, r, light) => ({ m: veg._inst(geo, mat, 256), r, shade: light && E.csm.groups.map((g, c) => veg._shadow(g, c ? light : geo)) });
    const facets = W.Q.lite === 1 ? 3 : 6;   // blocs : 320 triangles au lieu de 980 sur un téléphone
    const log = logGeometry(75), stump = stumpGeometry(76);
    /** Familles : maillage instancié et rayon. */
    this.bins = {
      cross: M(plantGeometry('cross'), plant, Q.plant), fern: M(plantGeometry('fern'), fern, Q.fern), mat: M(plantGeometry('mat'), plant, Q.plant),
      stone0: M(rockGeometry(71, 1, 0.6), stone, Q.stone), stone1: M(rockGeometry(72, 1, 0.5), stone, Q.stone), boulder0: M(rockGeometry(73, facets), block, Q.wood * 1.6, rockGeometry(73, 2)), boulder1: M(rockGeometry(74, facets, 0.55), block, Q.wood * 1.6, rockGeometry(74, 2, 0.55)),
      log: M(log, trunk, Q.wood, log), stump: M(stump, wood, Q.wood, stump),
    };
    for (const k of ['cross', 'fern', 'mat']) this._lay(this.bins[k].m, 256);
    this.names = Object.keys(this.bins);
    this.cells = new Map();
    this.R = Math.max(...Object.values(this.bins).map((b) => b.r));
    this.last = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this._d = new THREE.Vector3(); this._s = new THREE.Sphere(); this.dirty = true;
    this._o = {}; this._c = {};
    const g = W.season;
    this.season = { green: g.green * (1 - 0.4 * g.dry) + 0.25 * g.autumn, flowers: Math.max(0, g.green * (W.landscape.P.flowers || 0.4) * 1.6 * (1 - 0.6 * g.dry)), dry: g.dry, bare: g.bare };
  }

  _lay(m, cap) { m.geometry.setAttribute('iLay', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage)); }

  /** Une tuile s'en va : ses cases aussi. */
  drop(slot) {
    if (slot.level) return;
    const x0 = slot.tx * 128, z0 = slot.tz * 128;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) this.cells.delete((x0 / CELL + i) + ',' + (z0 / CELL + j));
    this.dirty = true;
  }

  /** Tirage d'une case (i, j) : listes par famille, ou null si la tuile fine n'est pas prête. */
  _make(i, j) {
    const W = this.world, slot = W.terrain.fineTile((i + 0.5) * CELL, (j + 0.5) * CELL);
    if (!slot) return null;
    const d = slot.data, T = slot._reader || (slot._reader = new TileReader(d, this.veg.coverNames)), half = W.landscape.roadHalf, S = this.season, seed = W.seed;
    const r = rng(cellSeed(i, j, seed, 101)), L = {}; for (const k of this.names) L[k] = [];
    const c = this._c, o = this._o; let y0 = 1e9, y1 = -1e9;
    Object.assign(c, { half, green: S.green, flowers: S.flowers, dry: S.dry, bare: S.bare });
    const put = (bin, x, y, z, s, lay, cr, cg, cb, k) => { L[bin].push(x, y, z, s, r() * 6.283, lay, cr, cg, cb, d.nor[k * 3], d.nor[k * 3 + 2]); if (y < y0) y0 = y; if (y > y1) y1 = y; };
    const MAX = 2.0, n = Math.round(CELL * CELL * MAX * this.Q.dens);
    for (let q = 0; q < n; q++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, pick = r(), v = r(), k = T.k(x, z);
      const rd = T.lin(d.roadD, x, z), road = rd - half;
      if (road < 0.35) continue;
      const cover = T.cover(k), y = T.h(x, z);
      // accotement : gravillons et petites pierres
      if (road < 1.7) { if (pick < 0.30 * (1.7 - road)) put(v < 0.5 ? 'stone0' : 'stone1', x, y, z, 0.016 + 0.045 * v * v, 0, 1.15, 1.1, 1.0, k); if (road < 1) continue; }
      if (d.under[k] && cover !== 'BED') continue;
      const nz = d.nor[k * 3 + 2];
      c.cover = cover; c.alt = y; c.slope = d.slope[k]; c.roadD = rd; c.north = Math.max(0, Math.min(1, -nz * 2)); c.wet = 0.6 * patch(x, z, 31, seed + 3) * (1 - Math.min(1, c.slope));
      c.ling = ling(x, z, y, seed);
      understory(c, o);
      let p = pick * MAX;
      for (let q2 = 0; q2 < KEYS.length; q2++) {
        const key = KEYS[q2]; let dn = o[key] || 0; if (!dn) continue;
        // chaque espèce pousse en colonies : taches de bruit à elle
        const pl = PLANTS[key];
        if (pl) { const t = patch(x, z, 5 + (q2 % 5) * 2.3, seed + 200 + q2 * 13); dn *= t < 0.42 ? 0.12 : 2.6 * (t - 0.30) * 1.45; }
        if ((p -= dn) >= 0) continue;
        const l = 0.82 + 0.36 * v, h = (r() - 0.5) * 0.14;
        if (pl) {
          let s = pl[2] * (1 - pl[3] * 0.5 + pl[3] * r()); if (road < 2.6) s *= 0.45 + 0.55 * (road - 1) / 1.6;   // fauché au bord
          const dry = key === 'graminee' || key === 'straw' ? 0.5 * S.dry : 0.12 * S.dry;
          put(pl[0], x, y - 0.01, z, s, pl[1], l * (1 + h + dry * 0.7), l * (1 + dry * 0.15), l * (1 - h - dry * 0.3), k);
        } else if (key === 'stone') put(v < 0.5 ? 'stone0' : 'stone1', x, y, z, Math.min(road < 1.8 ? 0.07 : 1, 0.05 + 0.20 * v * v * v + 0.03 * r()), 0, l, l, l, k);
        else if (key === 'boulder') {
          // jamais à moins de 1,5 m de la chaussée (rayon compris) ni sur une paroi ; enfoui d'autant plus que le sol penche
          const s = Math.min(0.35 + 1.0 * v * v, (road - 1.5) / 1.5);
          if (s > 0.25 && c.slope < 1) put(v < 0.5 ? 'boulder0' : 'boulder1', x, y - 0.05 - 0.3 * s * c.slope, z, s, 0, l, l, l, k);
        }
        else if (key === 'log') {
          // couché en travers de la pente, comme il s'arrête en roulant ; jamais sur une paroi, sur une bosse ni à portée de la chaussée
          const s = 0.8 + 0.8 * v, nx = d.nor[k * 3], nl = Math.hypot(nx, nz), a = nl > 0.06 ? Math.atan2(-nx, -nz) : v * 6.283, ex = Math.cos(a) * 2.2 * s, ez = -Math.sin(a) * 2.2 * s;
          const h1 = T.h(x + ex, z + ez), h2 = T.h(x - ex, z - ez);
          if (road < 2.8 * s + 0.6 || c.slope > 0.75 || Math.abs(h1 - h2) > 0.9 * s || Math.abs((h1 + h2) / 2 - y) > 0.22 * s) break;
          put('log', x, (h1 + h2 + 2 * y) / 4 - 0.03, z, s, 0, l * 0.8, l * 0.8, l * 0.8, k); L.log[L.log.length - F + 4] = a;
        }
        else if (road > 1.2) put('stump', x, y, z, 0.6 + 0.6 * v, 0, l * 0.9, l * 0.9, l * 0.9, k);
        break;
      }
    }
    const e = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, y: y0 > y1 ? 0 : (y0 + y1) / 2, r: 12.5 + Math.max(0, y1 - y0) / 2, L: {} };
    for (const k of this.names) e.L[k] = Float32Array.from(L[k]);
    return e;
  }

  update(dt, camera) {
    const p = camera.position, W = this.world, gh = W.terrain.heightAt(p.x, p.z);
    // cases manquantes, les plus proches d'abord, quelques-unes par image
    const R = gh !== null && p.y - gh > this.R ? 0 : this.R, C = Math.ceil(R / CELL), ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL);
    if (!this.order || this.order.C !== C) { this.order = []; this.order.C = C; for (let j = -C; j <= C; j++) for (let i = -C; i <= C; i++) if (Math.hypot(i, j) * CELL < R + CELL * 0.8) this.order.push([i, j]); this.order.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); }
    let left = W.loading ? 400 : 2;
    const B = W.budget, t0 = performance.now();
    if (B.ready('plantes')) for (const [i, j] of this.order) {
      const key = (ci + i) + ',' + (cj + j);
      if (this.cells.has(key)) continue;
      const e = this._make(ci + i, cj + j);
      if (!e) continue;
      this.cells.set(key, e); this.dirty = true;
      if (--left <= 0 || (!W.loading && performance.now() - t0 > 2)) break;
    }
    B.spent(t0);
    const csm = this.veg.engine.csm;
    camera.getWorldDirection(this._d);
    if (!this.dirty && p.distanceToSquared(this.last) < 2 && this._d.dot(this.dir) > 0.9992 && this._epoch === csm.epoch) return;
    if (!W.turn(this)) return;
    this.dirty = false; this._epoch = csm.epoch; this.last.copy(p); this.dir.copy(this._d);
    const see = this._see || (this._see = []); see.length = 0;
    for (const [i, j] of this.order) { const e = this.cells.get((ci + i) + ',' + (cj + j)); if (!e) continue; this._s.center.set(e.x, e.y, e.z); this._s.radius = e.r + 3; e.d = Math.hypot(e.x - p.x, e.z - p.z) - 11.4; e.v = this.veg.frustum.intersectsSphere(this._s); e.sun = csm.mask(e.x, e.y, e.z, e.r, 1.5) > 0; if (e.v || e.sun) see.push(e); }
    for (const k of this.names) {
      const b = this.bins[k]; let n = 0;
      if (b.shade) this._shades(b, k, see);
      for (const e of see) if (e.d < b.r && e.v) n += e.L[k].length / F;
      if (n > b.m.instanceMatrix.count) { this.veg._need(b.m, n); if (b.m.geometry.attributes.iLay) this._lay(b.m, b.m.instanceMatrix.count); }
      b.m.count = n; b.m.visible = n > 0;
      if (!n) continue;
      const M = b.m.instanceMatrix.array, Cc = b.m.instanceColor.array, Ly = b.m.geometry.attributes.iLay && b.m.geometry.attributes.iLay.array, tilt = k === 'cross' || k === 'fern' ? 0.35 : 1;
      let q = 0;
      for (const e of see) {
        if (!(e.d < b.r && e.v)) continue;
        const D = e.L[k];
        for (let o = 0; o < D.length; o += F, q++) {
          put(M, q * 16, D, o, tilt);
          Cc[q * 3] = D[o + 6]; Cc[q * 3 + 1] = D[o + 7]; Cc[q * 3 + 2] = D[o + 8]; if (Ly) Ly[q] = D[o + 5];
        }
      }
      b.m.instanceMatrix.needsUpdate = true; b.m.instanceColor.needsUpdate = true; if (Ly) b.m.geometry.attributes.iLay.needsUpdate = true;
    }
  }

  // porteurs d'ombre d'une famille, par cascade
  _shades(b, k, see) {
    const csm = this.veg.engine.csm, n = this._ns || (this._ns = [0, 0, 0, 0]);
    for (let pass = 0; pass < 2; pass++) {
      if (pass) b.shade.forEach((m, c) => { this.veg._need(m, n[c]); m.count = n[c]; m.visible = n[c] > 0; m.instanceMatrix.needsUpdate = true; });
      n.fill(0);
      for (const e of see) if (e.sun && e.d < b.r) {
        const D = e.L[k];
        for (let o = 0; o < D.length; o += F) for (let q = csm.mask(D[o], D[o + 1], D[o + 2], 2.6 * D[o + 3], 1.5), c = 0; q; q >>= 1, c++) if (q & 1) { const i = n[c]++; if (pass) put(b.shade[c].instanceMatrix.array, i * 16, D, o, 1); }
      }
    }
  }

  dispose() { for (const k of this.names) { const b = this.bins[k]; b.m.geometry.dispose(); b.m.material.dispose(); b.m.dispose(); if (b.shade) for (const m of b.shade) { m.geometry.dispose(); m.dispose(); } } }
}

// matrice d'un élément, penché avec la pente : haut = normale du sol
function put(M, m, D, o, tilt) {
  const s = D[o + 3], c = Math.cos(D[o + 4]), n = Math.sin(D[o + 4]), ux = D[o + 9] * tilt, uz = D[o + 10] * tilt, uy = Math.sqrt(Math.max(0.05, 1 - ux * ux - uz * uz));
  let xx = c, xy = -(c * ux - n * uz) / uy, xz = -n; const l = 1 / Math.hypot(xx, xy, xz); xx *= l; xy *= l; xz *= l;
  const zx = xy * uz - xz * uy, zy = xz * ux - xx * uz, zz = xx * uy - xy * ux;
  M[m] = xx * s; M[m + 1] = xy * s; M[m + 2] = xz * s; M[m + 3] = 0; M[m + 4] = ux * s; M[m + 5] = uy * s; M[m + 6] = uz * s; M[m + 7] = 0;
  M[m + 8] = zx * s; M[m + 9] = zy * s; M[m + 10] = zz * s; M[m + 11] = 0; M[m + 12] = D[o]; M[m + 13] = D[o + 1]; M[m + 14] = D[o + 2]; M[m + 15] = 1;
}
