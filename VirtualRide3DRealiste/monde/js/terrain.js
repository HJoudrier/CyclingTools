/* Virtual Ride 3D Réaliste — terrain : tuiles calculées par des fils à part (terrain-worker.js), en trois niveaux de détail autour
   de la caméra (2 m, 8 m et 32 m entre les sommets, jusqu'à l'horizon). Une tuile grossière laisse un trou là où les tuiles fines
   sont prêtes ; une jupe le long du bord des tuiles fines cache les petites fentes.
   Les tuiles lointaines ont en plus une carte de relief (normale, creux, grands couloirs) bien plus fine que leur maille, rangée dans
   un tableau de textures dont les couches sont prêtées aux tuiles chargées et reprises quand elles s'en vont (texture virtuelle) :
   ravins et arêtes se lisent au pixel, et l'éclairage est le même de part et d'autre d'un changement de niveau.
   La matière du sol (couches, mélange par la hauteur, anti-répétition, roche, neige…) est dans mat-ground.js. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { animeSolid } from './anime.js';
import { GROUND_SHADE, GROUND_SHADE_LITE, matDefines } from './mat-ground.js';
import { GROUND_LITE, solidLit, noiseTexture } from './mat-lite.js';

const LEVELS = [
  { size: 128, seg: 64 },
  { size: 512, seg: 64 },
  { size: 2048, seg: 64 },
];

/** Carte de relief des tuiles lointaines par niveau de qualité : pixels de côté, couches (nombre de tuiles qui peuvent en avoir une). */
const MACRO = [{ size: 128, layers: 110 }, { size: 256, layers: 168 }, { size: 256, layers: 250 }];

/** Paliers légers : mailles par côté de tuile (les tuiles proches de la route gardent leurs 2 m), carte de relief, ombre portée par le sol. */
const LIGHT = [{ seg: [64, 32, 48], size: 128, layers: 64, cast: false }, { seg: [64, 48, 64], size: 128, layers: 110, cast: true }];

/** Couches qu'il faut à un relief choisi à part (réglages détaillés) : plus il va loin, plus il a de tuiles. */
const LAYERS = [64, 110, 110, 168, 250];

const TERRAIN_VERT_PARS = /* glsl */`
attribute vec4 aW0;
attribute vec4 aW1;
attribute vec3 aTint;
attribute vec3 aGeo;      // rangs des champs, creux et arêtes, couche de la carte de relief (−1 : aucune)
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec4 vW0;
varying vec4 vW1;
varying vec3 vTint;
varying vec2 vLoc;
varying vec2 vMUv;
varying float vCav;
flat varying float vStripe;
flat varying float vMLayer;
uniform float uMacroSize;
`;
const TERRAIN_VERT = /* glsl */`
vec4 tw = modelMatrix * vec4(transformed, 1.0);
vWPos = tw.xyz;
vWNorm = normalize(mat3(modelMatrix) * objectNormal);
vW0 = aW0; vW1 = aW1; vTint = aTint; vStripe = aGeo.x; vCav = aGeo.y; vMLayer = aGeo.z;
// position à une période de 480 m près (multiple de toutes les tailles de texture) : précise loin de l'origine du monde
vLoc = transformed.xz + mod(modelMatrix[3].xz, 480.0);
// les pixels extrêmes de la carte tombent sur les bords de la tuile
vMUv = (uv * (uMacroSize - 1.0) + 0.5) / uMacroSize;
`;

function patchGround(mat, uniforms, lite, contact) {
  if (contact) Object.assign(uniforms, contact.u);
  if (lite) uniforms.uNz = { value: noiseTexture() };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_VERT_PARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + TERRAIN_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (lite ? GROUND_LITE + GROUND_SHADE_LITE + (contact ? contact.glsl.foot : '') : GROUND_SHADE))
      .replace('#include <map_fragment>', '#include <map_fragment>\ngroundShade();' + (contact ? '\ngAlb *= piedSol(vWPos);' : '') + '\ndiffuseColor.rgb = gAlb;' + (lite ? ANIME ? animeSolid('gAlb', 'gNorm') : solidLit('gAlb', 'gNorm', 'gRough', '0.0', 'gAO', 'gSun') : ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNorm, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * gAO;');
  };
  mat.customProgramCacheKey = () => (lite ? 'ground-lite' : 'ground-v2');
}

export class Terrain {
  /** world : {engine, tex, atmo, Q, landscape, route, workerInit} */
  constructor(world) {
    this.world = world;
    this.engine = world.engine;
    this.Q = world.Q;
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    this.engine.scene.add(this.group);
    const F = this.Q.lite ? LIGHT[this.Q.lite - 1] : null;
    this.levels = LEVELS.map((d, i) => Object.assign({}, d, F && { seg: F.seg[i] }, { ring: this.Q.terrain[i], tiles: new Map() }));
    this.cast = !(F && !F.cast);
    const L = world.landscape;
    const C = (h) => new THREE.Color(h);
    // cartes de relief : un tableau de textures, dont les couches sont prêtées aux tuiles
    const gl = this.engine.gl, mc = F || MACRO[this.Q.level], own = this.Q.own || {}, n = Math.min(Math.max(mc.layers, LAYERS[own.relief] || 0), gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    this.macro = new THREE.DataArrayTexture(new Uint8Array(mc.size * mc.size * 4 * n), mc.size, mc.size, n);
    Object.assign(this.macro, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
    this.macroSize = mc.size;
    this.freeLayers = Array.from({ length: n }, (_, k) => n - 1 - k);
    const tex = world.tex, u = world.atmo.u;
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    this.material.defines = Object.assign(this.material.defines || {}, matDefines(this.Q.level));
    patchGround(this.material, {
      uGA: { value: tex.ground.A }, uGB: { value: tex.ground.B }, uMacro: { value: this.macro }, uMacroSize: { value: mc.size },
      uSunDirG: u.uLightDir, uWet: u.uWet, uSnow: u.uSnow, uRainT: u.uRain, uTimeT: u.uTime,
      uTree: { value: L.P.treeLine }, uSnowLine: { value: L.P.snowLine }, uForestFar: { value: this.Q.terrain[1] },
      uRowDir: { value: new THREE.Vector2(L.bio.rowDir[0], L.bio.rowDir[1]) }, uVineRow: { value: C('#2f4a1c') }, uLavender: { value: C('#5d4a8c') },
    }, this.Q.lite > 0, world.contact);
    this.engine.prepare(this.material, { air: true, flat: true });
    this.indexCache = new Map();
    this.pending = new Map();
    this.workers = [];
    this.queue = [];
    this.inflight = 0;
    this.idSeq = 1;
    this.listeners = [];
    this.ready = false;
    this.lastCam = new THREE.Vector3(1e9, 0, 0);
    // ombre du relief proche : chaque tuile seulement dans les cascades où elle peut se voir (js/shadows.js)
    const csm = this.engine.csm;
    if (csm && this.cast) csm.onCascade.push((i) => {
      for (const l of [0, 1]) for (const s of this.levels[l].tiles.values()) if (s.mesh) { const c = s.sphere; s.mesh.castShadow = (csm.mask(c.x, c.y, c.z, c.r) >> i & 1) === 1; }
    });
  }

  /** Lance les fils de calcul ; résout quand ils ont construit le paysage. */
  start() {
    const n = Math.max(1, Math.min(this.Q.lite === 1 ? 2 : 4, (navigator.hardwareConcurrency || 4) - 1));
    const url = new URL('./terrain-worker.js', import.meta.url);
    const init = this.world.workerInit;
    const ps = [];
    for (let i = 0; i < n; i++) {
      const w = new Worker(url);
      w.busy = 0;
      ps.push(new Promise((res, rej) => {
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'ready') { w.onmessage = (ev) => this._onMsg(w, ev.data); res(); }
          else if (m.type === 'error') rej(new Error(m.text));
        };
        w.onerror = (e) => rej(new Error(e.message || 'fil du terrain'));
      }));
      w.postMessage(Object.assign({ type: 'init' }, init));
      this.workers.push(w);
    }
    return Promise.all(ps).then(() => { this.ready = true; });
  }

  onTile(fn) { this.listeners.push(fn); }

  _onMsg(w, m) {
    w.busy--;
    this.inflight--;
    if (m.type === 'error') { console.error('terrain', m.text, m.stack); return; }
    if (m.type !== 'tile') return;
    const lv = this.levels[m.level];
    const key = m.tx + ',' + m.tz;
    const slot = lv.tiles.get(key);
    if (!slot || slot.id !== m.id) return;   // tuile devenue inutile entre-temps
    this._makeMesh(slot, m);
    for (const fn of this.listeners) fn('add', slot);
    this._markParents(m.level, m.tx, m.tz);
  }

  _index(level, holes) {
    const N = this.levels[level].seg, V = N + 1;
    const key = level + '|' + (holes || '');
    if (this.indexCache.has(key)) return this.indexCache.get(key);
    const idx = [];
    const k = level === 0 ? 0 : 4;        // une tuile de niveau n contient 4 × 4 tuiles du niveau n − 1
    const sub = N / 4;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (holes && k) {
          const c = Math.floor(j / sub) * 4 + Math.floor(i / sub);
          if (holes[c] === '1') continue;
        }
        const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    // mur sous une arête de la surface : k → k2 (vers +x ou +z) ; tourné vers +z ou −x, ou de l'autre côté si back
    const wall = (k, k2, s, back) => { if (back) idx.push(k, k2, s, k2, s + 1, s); else idx.push(k, s, k2, k2, s, s + 1); };
    const base = V * V;
    // jupes : bord nord, sud, ouest, est (la jupe suit le bord)
    if (level === 2) {
      for (let q = 0; q < N; q++) {
        wall(q, q + 1, base + q, true); wall(N * V + q, N * V + q + 1, base + V + q, false);
        wall(q * V, (q + 1) * V, base + 2 * V + q, false); wall(q * V + N, (q + 1) * V + N, base + 3 * V + q, true);
      }
    }
    // bords des trous : là où le relief grossier passe au-dessus du relief fin, un mur ferme le jour (on voyait le ciel au travers, en montagne)
    if (holes && k) {
      const hole = (i, j) => holes[j * 4 + i] === '1';
      for (let c = 1; c < 4; c++) for (let q = 0; q < N; q++) {
        const m = Math.floor(q / sub), l = c * sub, h0 = hole(m, c - 1), h1 = hole(m, c), v0 = hole(c - 1, m), v1 = hole(c, m);
        if (h0 !== h1) wall(l * V + q, l * V + q + 1, base + (3 + c) * V + q, h0);
        if (v0 !== v1) wall(q * V + l, (q + 1) * V + l, base + (6 + c) * V + q, v1);
      }
    }
    if (level < 2) {
      const side = (s, edge) => {
        for (let q = 0; q < N; q++) {
          const a = edge(q), b = edge(q + 1), sa = base + s * V + q, sb = sa + 1;
          idx.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa);
        }
      };
      side(0, (q) => q);
      side(1, (q) => N * V + q);
      side(2, (q) => q * V);
      side(3, (q) => q * V + N);
    }
    const arr = (V * V + 10 * V) > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
    const attr = new THREE.BufferAttribute(arr, 1);
    this.indexCache.set(key, attr);
    return attr;
  }

  _makeMesh(slot, m) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
    g.setAttribute('aW0', new THREE.BufferAttribute(m.w0, 4));
    g.setAttribute('aW1', new THREE.BufferAttribute(m.w1, 4));
    g.setAttribute('aTint', new THREE.BufferAttribute(m.tint, 3));
    // carte de relief : une couche libre du tableau (à défaut, la tuile se contente de ses sommets)
    let layer = -1;
    if (m.macro && this.freeLayers.length) {
      layer = this.freeLayers.pop();
      this.macro.image.data.set(m.macro, layer * m.macro.length);
      this.macro.addLayerUpdate(layer);
      this.macro.needsUpdate = true;
      m.macro = null;
    }
    slot.layer = layer;
    const nv = m.stripe.length, geo = new Float32Array(nv * 3);
    for (let k = 0; k < nv; k++) { geo[k * 3] = m.stripe[k]; geo[k * 3 + 1] = m.relief[k]; geo[k * 3 + 2] = layer; }
    g.setAttribute('aGeo', new THREE.BufferAttribute(geo, 3));
    g.setAttribute('uv', this._uv(m.level));
    g.setIndex(this._index(m.level, slot.holes));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, m.minH - 64, 0), new THREE.Vector3(m.size, m.maxH + 5, m.size));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.position.set(m.x0, 0, m.z0);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.receiveShadow = true;
    mesh.castShadow = m.level < 2 && this.cast;
    if (this.Q.lite) mesh.renderOrder = 50;   // en dernier (juste avant le ciel) : le sol n'est calculé que là où rien ne le cache
    this.group.add(mesh);
    slot.mesh = mesh;
    const b = g.boundingSphere; slot.sphere = { x: m.x0 + b.center.x, y: b.center.y, z: m.z0 + b.center.z, r: b.radius };
    slot.data = m;
    slot.ready = true;
  }

  // position dans la tuile (0..1), jupe comprise : la même pour toutes les tuiles d'un niveau
  _uv(level) {
    const lv = this.levels[level];
    if (lv.uv) return lv.uv;
    const V = lv.seg + 1, a = [];
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) a.push(i / lv.seg, j / lv.seg);
    for (let s = 0; s < 4; s++) for (let q = 0; q < V; q++) a.push(...(s < 2 ? [q / lv.seg, s] : [s - 2, q / lv.seg]));
    if (level) for (let s = 0; s < 6; s++) for (let q = 0; q < V; q++) a.push(...(s < 3 ? [q / lv.seg, (s + 1) / 4] : [(s - 2) / 4, q / lv.seg]));
    return (lv.uv = new THREE.Float32BufferAttribute(a, 2));
  }

  // une tuile fine prête ou retirée : la tuile grossière qui la contient refait son trou
  _markParents(level, tx, tz) {
    for (let l = level + 1; l < this.levels.length; l++) {
      const f = Math.pow(4, l - level);
      const px = Math.floor(tx / f), pz = Math.floor(tz / f);
      const p = this.levels[l].tiles.get(px + ',' + pz);
      if (p) p.dirty = true;
    }
  }

  _holes(level, tx, tz) {
    if (level === 0) return '';
    const fine = this.levels[level - 1].tiles;
    let s = '';
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const c = fine.get((tx * 4 + i) + ',' + (tz * 4 + j));
      s += c && c.ready && this._covered(level - 1, tx * 4 + i, tz * 4 + j, c) ? '1' : '0';
    }
    return s;
  }

  // une tuile fine couvre-t-elle tout son carré ? (oui si elle est prête ; ses propres trous sont couverts par plus fin encore)
  _covered() { return true; }

  /** Tuiles à charger et à retirer autour de la caméra (appelé à chaque image). */
  update(cam) {
    if (!this.ready) return;
    const cx = cam.x, cz = cam.z;
    const moved = Math.hypot(cx - this.lastCam.x, cz - this.lastCam.z) > 8;
    if (moved) {
      this.lastCam.set(cx, 0, cz);
      this.queue.length = 0;
      for (let l = 0; l < this.levels.length; l++) {
        const lv = this.levels[l], S = lv.size, R = lv.ring;
        const i0 = Math.floor((cx - R) / S), i1 = Math.floor((cx + R) / S), j0 = Math.floor((cz - R) / S), j1 = Math.floor((cz + R) / S);
        const want = new Set();
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const ccx = (i + 0.5) * S, ccz = (j + 0.5) * S;
          const d = Math.max(0, Math.hypot(ccx - cx, ccz - cz) - S * 0.7071);
          if (d > R) continue;
          const key = i + ',' + j;
          want.add(key);
          let slot = lv.tiles.get(key);
          if (!slot) { slot = { level: l, tx: i, tz: j, id: 0, ready: false, holes: '', d }; lv.tiles.set(key, slot); this._markParents(l, i, j); }
          slot.d = d;
          if (!slot.id) this.queue.push(slot);
        }
        // tuiles trop loin : retirées (avec une marge pour ne pas osciller)
        for (const [key, slot] of lv.tiles) {
          if (want.has(key)) continue;
          const ccx = (slot.tx + 0.5) * S, ccz = (slot.tz + 0.5) * S;
          if (Math.hypot(ccx - cx, ccz - cz) - S * 0.7071 < R + S * 0.6) continue;
          this._remove(lv, key, slot);
        }
      }
      // les plus proches d'abord ; les tuiles fines passent devant à distance égale
      this.queue.sort((a, b) => (a.d + a.level * 150) - (b.d + b.level * 150));
    }
    // envoi aux fils libres
    const cap = this.workers.length * 2;
    while (this.queue.length && this.inflight < cap) {
      const slot = this.queue.shift();
      if (slot.id) continue;
      const w = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
      slot.id = this.idSeq++;
      w.busy++; this.inflight++;
      const lv = this.levels[slot.level];
      w.postMessage({ type: 'tile', id: slot.id, level: slot.level, tx: slot.tx, tz: slot.tz, size: lv.size, seg: lv.seg, veg: slot.level < 2, map: slot.level > 0 ? this.macroSize : 0 });
    }
    // trous des tuiles grossières
    for (let l = 1; l < this.levels.length; l++) {
      for (const slot of this.levels[l].tiles.values()) {
        if (!slot.dirty || !slot.ready) continue;
        slot.dirty = false;
        const h = this._holes(l, slot.tx, slot.tz);
        if (h !== slot.holes) {
          slot.holes = h;
          slot.mesh.geometry.setIndex(this._index(l, h));
          slot.mesh.visible = h !== '1111111111111111';
        }
      }
    }
  }

  _remove(lv, key, slot) {
    lv.tiles.delete(key);
    if (slot.mesh) {
      this.group.remove(slot.mesh);
      if (slot.layer >= 0) this.freeLayers.push(slot.layer);
      slot.mesh.geometry.dispose();
      for (const fn of this.listeners) fn('remove', slot);
    }
    this._markParents(slot.level, slot.tx, slot.tz);
  }

  /** Nombre de tuiles encore à calculer près de la caméra (écran de chargement). */
  pendingNear(cam, r) {
    let n = 0, tot = 0;
    for (const lv of this.levels) for (const s of lv.tiles.values()) {
      if (s.d > (lv === this.levels[0] ? r : lv.ring)) continue;
      tot++; if (!s.ready) n++;
    }
    return { left: n, total: tot };
  }

  /** Altitude du sol (m) en (x, z), d'après les tuiles chargées (la plus fine), ou null. */
  heightAt(x, z) {
    for (const lv of this.levels) {
      const S = lv.size, i = Math.floor(x / S), j = Math.floor(z / S);
      const slot = lv.tiles.get(i + ',' + j);
      if (!slot || !slot.ready) continue;
      const d = slot.data, V = lv.seg + 1, st = S / lv.seg;
      const fx = Math.min(V - 1.001, (x - d.x0) / st), fz = Math.min(V - 1.001, (z - d.z0) / st);
      const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, q = iz * V + ix, H = d.H;
      return (H[q] * (1 - ax) + H[q + 1] * ax) * (1 - az) + (H[q + V] * (1 - ax) + H[q + V + 1] * ax) * az;
    }
    return null;
  }

  /** Tuile fine (niveau 0) prête qui contient (x, z), ou null. */
  fineTile(x, z) {
    const lv = this.levels[0], S = lv.size;
    const slot = lv.tiles.get(Math.floor(x / S) + ',' + Math.floor(z / S));
    return slot && slot.ready ? slot : null;
  }

  dispose() {
    for (const w of this.workers) w.terminate();
    for (const lv of this.levels) for (const [key, slot] of lv.tiles) this._remove(lv, key, slot);
    this.macro.dispose(); this.material.dispose();
  }
}
