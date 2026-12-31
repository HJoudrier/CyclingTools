/* Virtual Ride 3D Réaliste — champ de hauteur autour de la caméra : le monde simplifié dans lequel l'illumination globale (js/gi.js) lance
   ses rayons. Deux niveaux emboîtés de 256 × 256 cases (2 m : ± 256 m ; 16 m : ± 2 km), défilants : une case du monde garde sa place dans
   la texture (adresse modulo 256), seuls les blocs de 16 × 16 cases qui entrent dans la fenêtre, ou dont la tuile de terrain vient
   d'arriver, sont recalculés, quelques-uns par image (budget de temps). Chaque case porte :
     texA (RGBA32F) : altitude du sol (m), hauteur du bâtiment (m, 0 : aucun), densité du couvert des arbres (0–1), altitude de leur cime (m) ;
     texB (RGBA8)   : couleur moyenne du sol ou du toit (racine carrée du linéaire), nature (alpha : 0 sol, 0,5 toit, 1 eau).
   Sources : les tuiles de terrain (altitudes, poids des huit sols, teintes, arbres), la route et ses revêtements, les maisons du bord de
   route (roadside.footprints). Aucune ne dépend de la vue : le contenu est le même pour tous les joueurs. */
import * as THREE from 'three';
import { SAMPLE } from './textures.js';
import { SURFACE_IDS, SURFACE_INFO } from './road.js';

export const HF_N = 256, HF_BLOCK = 16, HF_CELL = [2, 16];
const NB = HF_N / HF_BLOCK;
const ROOF = [0.26, 0.17, 0.12];     // couleur moyenne des toits et des façades (linéaire)

/** Arbres et buissons (ordre de SPECIES, foliage.js) : rayon du couvert, hauteur (m, échelle 1), densité, persistant. */
const TREES = [
  [4.0, 15, 0.85, 0], [3.2, 22, 0.8, 1], [3.4, 16, 0.6, 1], [2.0, 22, 0.85, 0], [2.8, 14, 0.6, 0], [1.3, 13, 0.95, 1], [2.3, 6, 0.6, 1],
  [2.1, 6.5, 0.7, 0], [4.0, 11, 0.75, 0], [1.2, 1.4, 0.8, 0], null, null, null,
];

export const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Couvert des arbres d'une tuile sur une grille g × g : {dens, top}. veg : enregistrements de 10 nombres du terrain
 * ([x, y, z, échelle, rotation, espèce…]) ; bare : part des feuilles tombées des feuillus.
 */
export function splatCanopy(veg, x0, z0, size, g, bare) {
  const dens = new Float32Array(g * g), top = new Float32Array(g * g).fill(-1e4), c = size / g;
  for (let i = 0; i + 9 < veg.length; i += 10) {
    const T = TREES[veg[i + 5]];
    if (!T) continue;
    const s = veg[i + 3], r = T[0] * s, h = veg[i + 1] + T[1] * s, d = T[2] * (T[3] ? 1 : 1 - 0.8 * bare);
    const x = veg[i] - x0, z = veg[i + 2] - z0;
    const i0 = Math.max(0, Math.floor((x - r) / c)), i1 = Math.min(g - 1, Math.floor((x + r) / c));
    const j0 = Math.max(0, Math.floor((z - r) / c)), j1 = Math.min(g - 1, Math.floor((z + r) / c));
    const small = c > r;   // cases plus grandes que l'arbre : sa part de la surface
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      let cov;
      if (small) cov = Math.min(1, (Math.min(x + r, (k + 1) * c) - Math.max(x - r, k * c)) * (Math.min(z + r, (j + 1) * c) - Math.max(z - r, j * c)) * 0.785 / (c * c));
      else { const q = Math.hypot((k + 0.5) * c - x, (j + 0.5) * c - z) / r; cov = q > 1.15 ? 0 : Math.min(1, 1.6 - 1.3 * q); }
      if (cov <= 0) continue;
      const n = j * g + k;
      dens[n] = 1 - (1 - dens[n]) * (1 - cov * d);
      if (h > top[n]) top[n] = h;
    }
  }
  return { dens, top, g };
}

/** Clé d'une case de 2 m dans la carte des bâtiments. */
const bKey = (ix, iz) => (ix + 1048576) * 2097152 + (iz + 1048576);

/** h12 de glsl.js en JavaScript : même hasard que les shaders (aux arrondis près). */
export function h12js(x, y) {
  const f = (v) => v - Math.floor(v);
  let a = f(x * 0.1031), b = f(y * 0.1031), c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return f((a + b) * c);
}

/** Emprises de maisons ({x, z, yaw, hw, hd, top}) : ajoute leurs cases à map (clé → altitude du toit), au faîte adouci vers les rives. */
export function rasterFootprints(list, map, cell) {
  for (const f of list) {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), R = Math.hypot(f.hw, f.hd);
    for (let j = Math.floor((f.z - R) / cell); j <= Math.floor((f.z + R) / cell); j++) for (let i = Math.floor((f.x - R) / cell); i <= Math.floor((f.x + R) / cell); i++) {
      const dx = (i + 0.5) * cell - f.x, dz = (j + 0.5) * cell - f.z, u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) > f.hw || Math.abs(v) > f.hd) continue;
      const y = f.top - 0.5 * Math.abs(v), k = bKey(i, j), o = map.get(k);
      if (o === undefined || y > o) map.set(k, y);
    }
  }
}

export class Heightfield {
  constructor(world) {
    this.world = world;
    const n = HF_N * 2 * HF_N;
    this.A = new Float32Array(n * 4);
    this.B = new Uint8Array(n * 4);
    const T = (d, type) => { const t = new THREE.DataTexture(d, HF_N * 2, HF_N, THREE.RGBAFormat, type); t.needsUpdate = true; return t; };
    this.texA = T(this.A, THREE.FloatType);
    this.texB = T(this.B, THREE.UnsignedByteType);
    // fenêtre d'un niveau : première case (coin nord-ouest), en cases du monde ; stamp : bloc du monde rangé dans chaque emplacement
    this.levels = HF_CELL.map((cell, l) => ({ l, cell, ox: 0, oz: 0, bx: NaN, bz: NaN, stamp: new Array(NB * NB).fill(null), dirty: new Set() }));
    /** Uniformes de lecture (gi-glsl.js) : par niveau, première case x, z, taille d'une case (m), demi-largeur utile (m). */
    this.uniforms = { tHfA: { value: this.texA }, tHfB: { value: this.texB }, uHfO: { value: this.levels.map((v) => new THREE.Vector4(0, 0, v.cell, 0)) }, uHfTop: { value: 0 } };
    this.canopy = new WeakMap();
    this.roofs = null;
    this._full = true;         // envoi complet des textures au prochain dessin (sinon : seulement les lignes changées)
    this._top = new Float32Array(NB * NB * 2).fill(-1e4);
    this._q = {};
    this._palettes();
  }

  // couleurs moyennes des textures (dernier niveau de détail), relues une seule fois au chargement
  _palettes() {
    const E = this.world.engine, tex = this.world.tex;
    const rt = E.target(8, 2, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const mat = E.pass('uniform sampler2DArray tG, tR;\n' + SAMPLE + `
      void main() { float i = floor(gl_FragCoord.x); int r = int(gl_FragCoord.y);
        vec3 c = r == 0 ? textureLod(tG, vec3(0.5, 0.5, i), 20.0).rgb : textureLod(tR, vec3(0.5, 0.5, min(i, 6.0)), 20.0).rgb;
        gl_FragColor = vec4(c, 1.0); }`, { tG: { value: tex.ground.A }, tR: { value: tex.road.A } });
    E.draw(mat, rt);
    const px = new Uint8Array(8 * 2 * 4);
    E.renderer.readRenderTargetPixels(rt, 0, 0, 8, 2, px);
    const row = (r) => Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((c) => Math.pow(px[(r * 8 + i) * 4 + c] / 255, 2)));
    this.ground = row(0); this.road = row(1);
    mat.dispose(); rt.dispose();
  }

  _listen() {
    this._on = true;
    this.world.terrain.onTile((ev, slot) => {
      if (ev !== 'add') return;
      // les blocs couverts par la nouvelle tuile sont à refaire
      const S = slot.data.size;
      for (const v of this.levels) {
        const s = v.cell * HF_BLOCK;
        if (S < s) continue;
        const i0 = Math.max(Math.floor(slot.data.x0 / s), v.bx), i1 = Math.min(Math.floor((slot.data.x0 + S - 1) / s), v.bx + NB - 1);
        const j0 = Math.max(Math.floor(slot.data.z0 / s), v.bz), j1 = Math.min(Math.floor((slot.data.z0 + S - 1) / s), v.bz + NB - 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const q = v.stamp[mod(j, NB) * NB + mod(i, NB)];
          if (!q || q.i !== i || q.j !== j || q.src > slot.level) v.dirty.add(mod(j, NB) * NB + mod(i, NB));
        }
      }
    });
  }

  /** Recentre les fenêtres sur la caméra et remplit les blocs manquants, les plus proches d'abord, pendant `ms` au plus. */
  update(cam, ms) {
    const W = this.world;
    if (!this._on) this._listen();
    if (!this.roofs && W.roadside) {
      this.roofs = new Map();
      rasterFootprints(W.roadside.footprints, this.roofs, HF_CELL[0]);
      for (let k = 0; k < NB * NB; k++) this.levels[0].dirty.add(k);
    }
    for (const v of this.levels) {
      const s = v.cell * HF_BLOCK, bx = Math.round(cam.x / s) - NB / 2, bz = Math.round(cam.z / s) - NB / 2;
      if (bx === v.bx && bz === v.bz) continue;
      v.bx = bx; v.bz = bz; v.ox = bx * HF_BLOCK; v.oz = bz * HF_BLOCK;
      for (let j = bz; j < bz + NB; j++) for (let i = bx; i < bx + NB; i++) {
        const k = mod(j, NB) * NB + mod(i, NB), q = v.stamp[k];
        if (!q || q.i !== i || q.j !== j) v.dirty.add(k);
      }
      this.uniforms.uHfO.value[v.l].set(v.ox, v.oz, v.cell, HF_N * v.cell * 0.5);
    }
    const n = this.pending();
    if (!n) return;
    if (n > 40) this._full = true;
    const t0 = performance.now(), full = this._full;
    let done = 0;
    for (const v of this.levels) {
      if (!v.dirty.size) continue;
      const s = v.cell * HF_BLOCK, L = [];
      for (const k of v.dirty) {
        const i = v.bx + mod((k % NB) - v.bx, NB), j = v.bz + mod(Math.floor(k / NB) - v.bz, NB);
        L.push([(i + 0.5) * s - cam.x, (j + 0.5) * s - cam.z, k, i, j]);
      }
      L.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]);
      for (const [, , k, i, j] of L) {
        if (done && performance.now() - t0 > ms) break;
        this._block(v, i, j, k, !full);
        v.dirty.delete(k);
        done++;
      }
    }
    if (full) { this.texA.clearUpdateRanges(); this.texB.clearUpdateRanges(); }
    this.texA.needsUpdate = true; this.texB.needsUpdate = true;
    let top = -1e4; for (const h of this._top) if (h > top) top = h;
    this.uniforms.uHfTop.value = top;
  }

  /** Les textures viennent d'être envoyées à la carte graphique : les envois suivants peuvent être partiels. */
  sent() { this._full = false; }

  pending() { return this.levels[0].dirty.size + this.levels[1].dirty.size; }

  _tile(level, x, z) {
    for (let l = level; l < 3; l++) {
      const lv = this.world.terrain.levels[l], s = lv.tiles.get(Math.floor(x / lv.size) + ',' + Math.floor(z / lv.size));
      if (s && s.ready) return s;
    }
    return null;
  }

  _canopyOf(d, cell) {
    let c = this.canopy.get(d);
    if (!c) {
      const u = this.world.atmo.u, bare = u.uBare ? u.uBare.value : 0;
      c = d.veg ? splatCanopy(d.veg, d.x0, d.z0, d.size, Math.round(d.size / cell), bare) : { g: 0 };
      this.canopy.set(d, c);
    }
    return c;
  }

  // recalcule un bloc de 16 × 16 cases
  _block(v, bi, bj, slot, ranges) {
    const cell = v.cell, s = cell * HF_BLOCK, A = this.A, B = this.B, W = this.world, L = W.landscape;
    const X0 = bi * s, Z0 = bj * s, tile = this._tile(v.l, X0 + s / 2, Z0 + s / 2);
    const px0 = mod(bi, NB) * HF_BLOCK + v.l * HF_N, pz0 = mod(bj, NB) * HF_BLOCK;
    v.stamp[slot] = { i: bi, j: bj, src: tile ? tile.level : 9 };
    let top = -1e4;
    const d = tile && tile.data, V = d ? d.seg + 1 : 0, st = d ? d.size / d.seg : 1;
    const can = d ? this._canopyOf(d, cell) : null, g = can && can.g, gc = g ? d.size / g : 1;
    const FOREST = window.B3D.Landscape.COVER.FOREST, hw = L.roadHalf;
    for (let j = 0; j < HF_BLOCK; j++) {
      const o = ((pz0 + j) * HF_N * 2 + px0) * 4;
      if (ranges) { this.texA.addUpdateRange(o, HF_BLOCK * 4); this.texB.addUpdateRange(o, HF_BLOCK * 4); }
      for (let i = 0; i < HF_BLOCK; i++) {
        const q = o + i * 4, x = X0 + (i + 0.5) * cell, z = Z0 + (j + 0.5) * cell;
        if (!d) { A[q] = -1e4; A[q + 1] = 0; A[q + 2] = 0; A[q + 3] = -1e4; B[q] = B[q + 1] = B[q + 2] = 90; B[q + 3] = 0; continue; }
        const fx = clamp((x - d.x0) / st, 0, V - 1.001), fz = clamp((z - d.z0) / st, 0, V - 1.001);
        const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, n = iz * V + ix, H = d.H;
        const w00 = (1 - ax) * (1 - az), w10 = ax * (1 - az), w01 = (1 - ax) * az, w11 = ax * az;
        let h = H[n] * w00 + H[n + 1] * w10 + H[n + V] * w01 + H[n + V + 1] * w11;
        const nn = (az > 0.5 ? iz + 1 : iz) * V + (ax > 0.5 ? ix + 1 : ix);
        // couleur du sol : mélange des huit textures moyennes, teinté comme le terrain (herbe, herbe sèche, terre)
        let r = 0, gg = 0, b = 0, kind = 0;
        for (let k = 0; k < 8; k++) {
          const w = k < 4 ? d.w0[nn * 4 + k] : d.w1[nn * 4 + k - 4];
          if (w < 0.004) continue;
          const c = this.ground[k], tn = k === 0 || k === 1 || k === 3;
          r += c[0] * w * (tn ? d.tint[nn * 3] : 1); gg += c[1] * w * (tn ? d.tint[nn * 3 + 1] : 1); b += c[2] * w * (tn ? d.tint[nn * 3 + 2] : 1);
        }
        let bh = 0, dn = 0, ct = -1e4;
        if (d.roadD) {
          const rd = d.roadD[n] * w00 + d.roadD[n + 1] * w10 + d.roadD[n + V] * w01 + d.roadD[n + V + 1] * w11;
          if (rd < hw + 0.6) {
            const near = W.route.nearest(x, z, 30, this._q);
            const c = this.road[near.i >= 0 && L.surf ? SURFACE_INFO[SURFACE_IDS[L.surf[near.i]]].layer : 0];
            r = c[0]; gg = c[1]; b = c[2];
          } else if (d.under && d.under[nn]) { h = Math.max(h, d.water[nn]); r = 0.02; gg = 0.035; b = 0.04; kind = 255; }
          const bat = L.real ? L.real.batiAt(x, z) : null, roof = bat ? h + L.real.constructor.hauteur(bat) : this.roofs && this.roofs.get(bKey(Math.floor(x / cell), Math.floor(z / cell)));
          if (roof - h > 2.2) { bh = roof - h; r = ROOF[0]; gg = ROOF[1]; b = ROOF[2]; kind = 128; }
        }
        if (g) { const m = clamp(Math.floor((z - d.z0) / gc), 0, g - 1) * g + clamp(Math.floor((x - d.x0) / gc), 0, g - 1); dn = can.dens[m]; ct = can.top[m]; }
        else if (d.cover && d.cover[nn] === FOREST) { dn = 0.75; ct = h + 14; }
        A[q] = h; A[q + 1] = bh; A[q + 2] = bh > 0 ? 0 : dn; A[q + 3] = ct;
        B[q] = Math.min(255, Math.sqrt(r) * 255); B[q + 1] = Math.min(255, Math.sqrt(gg) * 255); B[q + 2] = Math.min(255, Math.sqrt(b) * 255); B[q + 3] = kind;
        top = Math.max(top, h + bh, dn > 0 ? ct : -1e4);
      }
    }
    this._top[v.l * NB * NB + slot] = top;
  }

  dispose() { this.texA.dispose(); this.texB.dispose(); }
}
