/* Virtual Ride 3D Réaliste — arbres, arbustes, vignes, rochers et bottes de foin du monde. Les tuiles du terrain (terrain-worker.js)
   donnent la place et la famille de chaque arbre ; ici on choisit l'essence (js/veg-rules.js), on épaissit les forêts, on ajoute
   sous-bois et lisières, toujours d'après la position et la graine du monde. Affichage, du plus près au plus loin :
     - trois niveaux de modèles ramifiés (js/foliage.js), instanciés par essence, éliminés par cellule hors du champ, fondus par tramage ;
     - des imposteurs octaédriques (js/impostor.js), un maillage d'instances par tuile, éliminé hors du champ ;
     - au-delà, des bosquets entiers en un seul imposteur (HLOD) sur les tuiles d'horizon.
   Les ombres suivent leur propre liste (les arbres hors champ projettent aussi) avec des modèles simplifiés, puis les imposteurs
   tournés vers le soleil. La couverture du sol (fougères, fleurs, pierres…) est dans js/scatter.js, que ce module crée. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildModels, SPECIES } from './foliage.js';
import { TREES } from './figures.js';
import { take } from './figure-store.js';
import { bakeVegAtlas } from './veg-atlas.js';
import { makeVegMaterial } from './veg-material.js';
import { bakeImpostors, makeImpostorMaterial, ImpostorCell } from './impostor.js';
import { rockGeometry, hayGeometry, makeRockMaterial } from './veg-rocks.js';
import { Scatter } from './scatter.js';
import { rng, cellSeed, hash2, patch, treeKind, understory, bloom, colony, ling } from './veg-rules.js';
import { mine, rising, tier } from './quality.js';
import { ANIME } from './style.js';

/** Réglages par qualité : distances des niveaux (m), distance où un rocher perd ses détails, pixels de l'atlas et des imposteurs, densification, début des bosquets. */
export const VQ = [
  { lod: [13, 42, 92], rock: 67.5, atlas: 256, imp: 96, fill: 0.40, fine: 230, far: [950, 1150], clump: 40, blend: 0, shrubs: 0.5, motion: false },
  { lod: [26, 78, 160], rock: 67.5, atlas: 512, imp: 128, fill: 0.75, fine: 390, far: [1350, 1620], clump: 32, blend: 420, shrubs: 1, motion: true },
  { lod: [42, 120, 230], rock: 67.5, atlas: 512, imp: 160, fill: 0.95, fine: 490, far: [1750, 2100], clump: 32, blend: 800, shrubs: 1.4, motion: true },
];
const LIGHT = [
  { lod: [5, 16, 38], rock: 19, atlas: 256, imp: 96, impN: 56, fill: 0.36, fine: 190, far: [760, 920], clump: 46, blend: 0, shrubs: 0.4, motion: false },
  { lod: [11, 36, 82], rock: 40, atlas: 256, imp: 96, fill: 0.44, fine: 230, far: [950, 1150], clump: 40, blend: 0, shrubs: 0.6, motion: false },
];
/** Style animé : l'éclairage peint coûte moins, les vrais modèles vont plus loin et les photos sont plus fines. Téléphone, console portable, PC, PC en Ultra. */
export const PAINTED = [
  { lod: [6, 20, 54], imp: 128, impN: 64, tris: 70000 },
  { lod: [13, 44, 110], imp: 144, impN: 80 },
  { lod: [22, 70, 160], imp: 176, impN: 96, far: [1350, 1620], fine: 390 },
  { lod: [32, 100, 210], imp: 192, impN: 112, far: [1750, 2100], fine: 490, shrubs: 1 },
];
/** Réglages de la végétation : ceux de la qualité, et ceux que le joueur a choisis à part. */
export function vegLevel(Q, anime = ANIME) {
  const base = tier(Q, VQ, LIGHT), Z = anime ? Object.assign({}, base, PAINTED[Q.paint > 1 ? 3 : Q.detail > 1 ? 2 : Q.lite - 1]) : base;
  if (!Q.own) return Z;
  const real = [...LIGHT, ...VQ], rows = anime ? [0, 1, 2, 2, 3].map((p, i) => Object.assign({}, LIGHT[Math.min(1, i)], PAINTED[p])) : real;
  const out = Object.assign({}, mine(Q, mine(Q, Z, rows, { feuillages: ['atlas', 'imp', 'impN'], moyens: ['rock'], lointains: ['fine'] }), real, { arbres: ['fill', 'shrubs'] }));
  const far = ['proches', 'moyens', 'lointains'].map((id, i) => (Q.own[id] === undefined ? null : rows[Q.own[id]].lod[i]));
  // distances choisies : plus de budget de triangles, qui les raccourcirait
  if (far.some((d) => d !== null)) { out.lod = rising(Z.lod.map((d, i) => (far[i] === null ? d : far[i]))); delete out.tris; }
  return out;
}
/** Portée des modèles (1 : celle du palier) après une image à `tris` triangles d'arbres pour `max` permis : elle rentre vite, ressort doucement. */
export const reach = (k, tris, max) => (!max ? 1 : tris > max ? Math.max(0.45, k * 0.95) : tris < 0.78 * max ? Math.min(1, k * 1.015) : k);
const STRIDE = 10, CELL = 32;
const SMALL = new Set(['vine', 'sapling']);   // pas d'imposteur
const MATS = [['heath', 211], ['juniper', 223], ['rhodo', 227], ['tussock', 229]];   // coussins et touffes : essence, sel du tirage des colonies
const ROCK_R = 1.35;     // rayon d'un rocher à l'échelle 1, au plus large
const FIELDS = 13;       // arbre : x, y, z, échelle, rotation, modèle, r, g, b, étirement, tirage, échelle × cosinus et sinus de la rotation

/** Lecture bilinéaire et par sommet des tableaux d'une tuile. */
export class TileReader {
  constructor(d, cover) { this.d = d; this.V = d.seg + 1; this.st = d.size / d.seg; this.names = cover; }
  h(x, z) {
    const d = this.d, V = this.V, fx = Math.max(0, Math.min(V - 1.001, (x - d.x0) / this.st)), fz = Math.max(0, Math.min(V - 1.001, (z - d.z0) / this.st));
    const ix = Math.floor(fx), iz = Math.floor(fz), a = fx - ix, b = fz - iz, q = iz * V + ix, H = d.H;
    return (H[q] * (1 - a) + H[q + 1] * a) * (1 - b) + (H[q + V] * (1 - a) + H[q + V + 1] * a) * b;
  }
  lin(A, x, z) {
    const d = this.d, V = this.V, fx = Math.max(0, Math.min(V - 1.001, (x - d.x0) / this.st)), fz = Math.max(0, Math.min(V - 1.001, (z - d.z0) / this.st));
    const ix = Math.floor(fx), iz = Math.floor(fz), a = fx - ix, b = fz - iz, q = iz * V + ix;
    return (A[q] * (1 - a) + A[q + 1] * a) * (1 - b) + (A[q + V] * (1 - a) + A[q + V + 1] * a) * b;
  }
  k(x, z) { const d = this.d, V = this.V; return Math.max(0, Math.min(V - 1, Math.round((z - d.z0) / this.st))) * V + Math.max(0, Math.min(V - 1, Math.round((x - d.x0) / this.st))); }
  cover(k) { return this.names[this.d.cover[k]]; }
}

export class Vegetation {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, Q = this.Q = vegLevel(world.Q), u = this.u = world.atmo.u, L = this.landscape = world.landscape;
    // saison : feuilles colorées, arbres nus
    u.uAutumn = u.uAutumn || { value: world.season.autumn };
    u.uBare = u.uBare || { value: world.season.bare * 0.95 };
    if (L.amb.id === 'automne') u.uAutumn.value = Math.max(u.uAutumn.value, 0.8);
    if (L.amb.id === 'hiver') u.uBare.value = Math.max(u.uBare.value, 0.9);
    this.coverNames = []; for (const [k, v] of Object.entries(window.B3D.Landscape.COVER)) this.coverNames[v] = k;
    this.atlas = bakeVegAtlas(E.renderer, Q.atlas, { bloom: bloom(world.doy), samples: world.Q.msaa });
    if (world.Q.lite === 1) this.atlas.A.anisotropy = this.atlas.N.anisotropy = 1;   // des feuilles tournées en tous sens : ruineux sur un téléphone
    this.models = buildModels(take(TREES));
    this.list = Object.values(this.models).flat();
    this.list.forEach((m, i) => { m.index = i; });
    this._clumps();
    this._bakeImp();
    const [r0, r1, r2] = Q.lod, F = 0.12, V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
    this.k = 1;       // portée du moment (reach) : raccourcie dans les bois très denses, sur téléphone
    // trois niveaux de modèles : chacun entre en fondu quand le précédent sort
    this.fades = [V4(-2, -1, r0 * (1 - F), r0 * (1 + F)), V4(r0 * (1 - F), r0 * (1 + F), r1 * (1 - F), r1 * (1 + F)), V4(r1 * (1 - F), r1 * (1 + F), r2 * (1 - F), r2 * (1 + F))];
    this.lods = this.fades.map((range, i) => makeVegMaterial({ engine: E, u, atlas: this.atlas, bark: world.tex.bark, range, motion: Q.motion && i < 2 }));
    this.group = new THREE.Group(); this.group.name = 'végétation'; this.group.matrixAutoUpdate = false;
    E.scene.add(this.group);
    for (const m of this.list) if (!m.clump) {
      m.draw = m.lods.map((g, i) => this._inst(g, this.lods[i].material, 32));
      if (world.Q.lite) m.draw.forEach((d, i) => { d.renderOrder = 1 + i; });   // du plus proche au plus lointain, avant la route et le sol : ce qu'un arbre cache n'est pas calculé
      // ombres : un lot par cascade et par niveau ; la première cascade garde le modèle intermédiaire, les plus lointaines le plus léger
      m.shade = E.csm.groups.map((g, c) => (c < 2 ? [1, 2] : [2]).map((i) => this._shadow(g, m.lods[i], this.lods[0].depth)));
    }
    // imposteurs : un matériau par couronne (tuiles fines, moyennes, horizon), avec ou sans mélange des trois vues
    const near = [r2 * (1 - F), r2 * (1 + F)], imp = (range) => {
      const one = makeImpostorMaterial({ engine: E, u, tex: this.imp, range, blend: false });
      return { one, three: Q.blend ? makeImpostorMaterial({ engine: E, u, tex: this.imp, range, blend: true }) : one };
    };
    this.impNear = [V4(near[0], near[1], Q.fine * 0.74, Q.fine), V4(near[0], near[1], Q.far[0], Q.far[1])];
    this.impMat = [imp(this.impNear[0]), imp(this.impNear[1]), imp(V4(Q.far[0], Q.far[1], 1e6, 2e6))];
    this._rocks();
    this.tiles = new Map(); this.queue = [];
    this.lastPos = new THREE.Vector3(1e9, 0, 0); this.lastDir = new THREE.Vector3();
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere(); this._d = new THREE.Vector3();
    this.dirty = true; this.rev = 0;      // rev : change quand une tuile arrive ou s'en va
    this._masks = new Uint8Array(4096); this._dist = new Float32Array(4096);   // par arbre proche : cascades d'ombre, distance
    // imposteurs : chaque tuile ne va que dans les cascades où son ombre peut se voir
    // (téléphone, soleil assez haut : les ombres des arbres lointains n'atteignent pas la première cascade, serrée autour du coureur)
    E.csm.onCascade.push((i) => {
      const skip = !i && world.Q.lite === 1 && E.csm.lightDirection.y < -0.45;
      for (const t of this.tiles.values()) if (skip) { if (t.imp) t.imp.mesh.castShadow = false; } else if (t.imp && t.level < 2) { const s = t.imp.geometry.boundingSphere, c = s.center; t.imp.mesh.castShadow = (E.csm.mask(c.x, c.y, c.z, s.radius) >> i & 1) === 1; }
    });
    this.scatter = new Scatter(this);
    world.terrain.onTile((ev, slot) => {
      const key = slot.level + ':' + slot.tx + ',' + slot.tz;
      if (ev === 'add') this.queue.push({ key, slot });
      else { this._drop(key); if (this.job && this.job.key === key) this.job = null; this.queue = this.queue.filter((q) => q.key !== key); this.scatter.drop(slot); }
      // le sol vient de changer sous les arbres de la tuile moyenne qui contient cette tuile fine
      if (slot.level === 0) { const t = this.tiles.get('1:' + Math.floor(slot.tx / 4) + ',' + Math.floor(slot.tz / 4)), S = world.terrain.levels[0].size; if (t) this._reseat(t, slot.tx * S, slot.tz * S, S); }
    });
  }

  /* ---------- modèles ---------- */

  _inst(geo, mat, cap) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.count = 0; m.visible = false; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.group.add(m);
    return m;
  }

  // porteur d'ombre seul, dans le groupe de sa cascade (js/shadows.js) : invisible dans la vue ; ni teinte ni ombre reçue
  _shadow(group, geo, depth) {
    const m = new THREE.InstancedMesh(geo, this.lods[0].material, 8);
    m.count = 0; m.visible = false; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.customDepthMaterial = depth;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return m;
  }

  _need(m, n) {
    if (n <= m.instanceMatrix.count) return;
    let cap = m.instanceMatrix.count; while (cap < n) cap *= 2;
    m.dispose();   // libère les anciens tampons d'instances
    m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage);
    if (m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
  }

  /** Bosquets : une quinzaine d'arbres simplifiés fondus en un maillage, photographiés comme un seul arbre (HLOD). */
  _clumps() {
    const mixes = { conif: ['spruce', 'spruce', 'fir', 'spruce', 'larch'], decid: ['beech', 'oak', 'beech', 'oak', 'birch'], mixed: ['spruce', 'beech', 'fir', 'beech', 'larch'], south: ['pine', 'oak', 'pine', 'oak', 'olive'], scrub: ['bush', 'bush', 'bush', 'sapling', 'bush'] };
    this.clumps = {};
    for (const [name, kinds] of Object.entries(mixes)) {
      const r = rng(5100 + name.length * 77 + name.charCodeAt(0)), parts = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      const n = name === 'scrub' ? 22 : 17;
      for (let k = 0; k < n; k++) {
        const a = k * 2.39996, d = 17 * Math.sqrt((k + 0.4) / n), kind = kinds[Math.floor(r() * kinds.length)], m = this.models[kind][Math.floor(r() * this.models[kind].length)], s = 0.72 + r() * 0.5;
        const g = m.lods[1].clone().applyMatrix4(M.compose(new THREE.Vector3(Math.cos(a) * d + (r() - 0.5) * 3, 0, Math.sin(a) * d + (r() - 0.5) * 3), q.setFromAxisAngle(up, r() * 6.28), new THREE.Vector3(s, s, s)));
        parts.push(g);
      }
      const geometry = mergeGeometries(parts); geometry.computeBoundingBox();
      let radius = 0; const p = geometry.attributes.position; for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)));
      const c = { clump: true, kind: name, geometry, height: geometry.boundingBox.max.y, radius, ever: name === 'conif' ? 1 : 0, tone: [1, 1, 1] };
      this.clumps[name] = c; this.list.push(c);
    }
  }

  _bakeImp() {
    const list = this.list.filter((m) => !SMALL.has(m.kind));
    this.imp = bakeImpostors(this.engine.renderer, list, this.atlas, this.world.tex.bark, this.Q.imp, { samples: this.world.Q.msaa, pxN: this.Q.impN });
    for (const m of list) if (m.clump) { m.geometry.dispose(); m.geometry = null; }
  }

  _rocks() {
    const E = this.engine, u = this.u, a = this.Q.rock - 7.5, b = this.Q.rock + 7.5, ground = this.world.tex.ground, V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
    const near = makeRockMaterial({ engine: E, u, ground, layer: 4, tile: 2.6, moss: true, gain: 0.85, swap: true, range: V4(-2, -1, a, b) });
    const far = makeRockMaterial({ engine: E, u, ground, layer: 4, tile: 2.6, moss: true, gain: 0.85, range: V4(a, b, 420, 520) });
    this.rockMats = [near, far];
    const hay = makeRockMaterial({ engine: E, u, ground, layer: 1, tile: 1.3, range: V4(-2, -1, 420, 520) });
    this.rocks = [0, 1, 2].map((v) => {
      const e = [this._inst(rockGeometry(310 + v * 17, 7), near, 32), this._inst(rockGeometry(310 + v * 17, 2), far, 32)];
      return e;
    });
    this.hay = this._inst(hayGeometry(), hay, 32);
    // ombres des rochers (3 formes) et du foin, par cascade : le maillage fin dans la première seulement
    this.rockShade = E.csm.groups.map((g, c) => [...this.rocks.map((e) => this._shadow(g, e[c ? 1 : 0].geometry)), this._shadow(g, this.hay.geometry)]);
  }

  /* ---------- tuiles : essences, densification, cellules ---------- */

  // générateur : rend la main (yield) souvent, pour s'étaler sur plusieurs images
  * _build({ key, slot }) {
    const d = slot.data, L = this.landscape, u = this.u, seed = this.world.seed;
    if (!d || !slot.ready) return;
    const T = new TileReader(d, this.coverNames), out = [], rocks = [], half = L.roadHalf, south = L.bio.south;
    if (slot.level === 2) return yield* this._horizon(key, slot, T);
    const ctx = { alt: 0, south, north: 0 };
    const tree = (kind, v, x, y, z, s, yaw, shade) => {
      const vs = this.models[kind], m = vs[Math.floor(v * vs.length) % vs.length], h = hash2(x + 3.7, z - 1.9), h2 = hash2(z, x), h3 = hash2(x * 1.3, z * 0.7);
      if (!(s = roadFit(m, s, roadDistance(this, x, z), half))) return;
      // teinte de l'arbre : clarté, jaune ou bleuté ; par taches (peuplements) et par individu
      const w = (h - 0.5) * 0.24 + (patch(x, z, 46, seed) - 0.5) * 0.22, l = shade * (0.86 + 0.30 * h2);
      out.push(x, y, z, s, yaw, m.index, l * (1 + w), l * (1 + w * 0.25), l * (1 - w * 0.8), 0.90 + 0.22 * h3, h, s * Math.cos(yaw), s * Math.sin(yaw));
    };
    const veg = d.veg || [];
    for (let i = 0; i < veg.length; i += STRIDE) {
      if (i % (STRIDE * 64) === 0) yield;
      const x = veg[i], y = veg[i + 1], z = veg[i + 2], sp = SPECIES[veg[i + 5]], v = (veg[i + 6] + 0.5) / 3, h = hash2(x, z);
      if (sp === 'rock' || sp === 'hay') {
        let s = veg[i + 3], dip = 0, nx = 0, nz = 0;
        const free = roadDistance(this, x, z) - half;
        if (sp === 'hay' && free < 2.5) continue;
        if (sp === 'rock') {
          // rochers : jamais à moins de 1,5 m de la chaussée (rayon compris), aucun sur une paroi ; couchés dans la pente et enfouis d'autant
          const k = T.k(x, z), t = d.slope[k];
          if (t > 1) continue;
          s = Math.min(s, (free - 1.5) / ROCK_R); if (s < 0.3) continue;
          nx = d.nor[k * 3]; nz = d.nor[k * 3 + 2]; dip = 0.45 * s * t;
        }
        rocks.push(x, y - dip, z, s, veg[i + 4], sp === 'hay' ? -1 : veg[i + 6], veg[i + 7], nx, nz); continue;
      }
      const k = T.k(x, z); ctx.alt = y; ctx.north = Math.max(0, Math.min(1, -d.nor[k * 3 + 2] * 2));
      const kind = treeKind(sp, h, ctx);
      // les arbres du fil du terrain gardent leur place ; un sous-bois plus varié : jeunes arbres parmi les buissons
      tree(sp === 'bush' && T.cover(k) === 'FOREST' && h < 0.45 ? 'sapling' : kind, v, x, y, z, veg[i + 3], veg[i + 4], 1);
    }
    yield* this._fill(slot, T, tree, seed);
    if (slot.level === 0) yield* this._under(slot, T, tree, seed);
    yield;
    const n = out.length / FIELDS;
    if (!n && !rocks.length) return;
    // cellules : arbres voisins contigus, avec leur boîte
    const nc = Math.max(1, Math.round(d.size / CELL)), cs = d.size / nc, cell = new Uint16Array(n), start = new Uint32Array(nc * nc + 1);
    for (let i = 0; i < n; i++) { const c = cell[i] = Math.min(nc - 1, Math.max(0, Math.floor((out[i * FIELDS] - d.x0) / cs))) + nc * Math.min(nc - 1, Math.max(0, Math.floor((out[i * FIELDS + 2] - d.z0) / cs))); start[c + 1]++; }
    for (let c = 0; c < nc * nc; c++) start[c + 1] += start[c];
    const at = start.slice(), data = new Float32Array(out.length);
    for (let i = 0; i < n; i++) { const o = at[cell[i]]++ * FIELDS; for (let q = 0; q < FIELDS; q++) data[o + q] = out[i * FIELDS + q]; }
    const cells = [];
    for (let c = 0; c < nc * nc; c++) {
      const a = start[c], b = start[c + 1]; if (a === b) continue;
      let y0 = 1e9, y1 = -1e9; for (let i = a; i < b; i++) { const y = data[i * FIELDS + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const x = d.x0 + ((c % nc) + 0.5) * cs, z = d.z0 + (Math.floor(c / nc) + 0.5) * cs;
      cells.push({ a, b, x, y: (y0 + y1 + 24) / 2, z, r: Math.hypot(cs * 0.7071 + 5, (y1 - y0 + 28) / 2), d: 0 });
    }
    yield;
    // imposteurs de la tuile : tous les arbres qui en ont un ; le shader ne montre que ceux de sa couronne
    let ni = 0; for (let i = 0; i < n; i++) if (this.list[data[i * FIELDS + 5]].imp) ni++;
    let cellMesh = null;
    if (ni) {
      const M = this.impMat[slot.level];
      cellMesh = new ImpostorCell(ni, M.one.material, M.one.depth);
      for (let i = 0; i < n; i++) { if (i % 256 === 0) yield; const o = i * FIELDS, m = this.list[data[o + 5]]; if (m.imp) cellMesh.push(data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], m, data[o + 6], data[o + 7], data[o + 8], data[o + 9], data[o + 10]); }
      cellMesh.done(); cellMesh.level = slot.level;
      if (this.world.Q.lite) cellMesh.mesh.renderOrder = 4 + slot.level;
      this.group.add(cellMesh.mesh);
    }
    const tile = { level: slot.level, data, cells, imp: cellMesh, rocks: Float32Array.from(rocks), cx: d.x0 + d.size / 2, cz: d.z0 + d.size / 2, half: d.size * 0.7072 };
    this.tiles.set(key, tile);
    if (slot.level === 1) {
      // hauteur de chaque pied au-dessus du relief de sa tuile : le sol affiché, lui, change quand les tuiles fines arrivent ou s'en vont
      const seat = (D, F) => { const a = new Float32Array(D.length / F); for (let i = 0; i < a.length; i++) a[i] = D[i * F + 1] - T.h(D[i * F], D[i * F + 2]); return a; };
      tile.seat = seat(data, FIELDS); tile.seatR = seat(tile.rocks, 9);
      this._reseat(tile, d.x0, d.z0, d.size);
    }
    this.dirty = true; this.rev++;
  }

  /** Repose sur le sol affiché les arbres et les rochers d'une tuile moyenne, dans le carré de côté size qui commence en (x0, z0). */
  _reseat(tile, x0, z0, size) {
    const ground = this.world.terrain, D = tile.data, x1 = x0 + size, z1 = z0 + size, I = tile.imp && tile.imp.a.iPos; let lo = 1e9, hi = -1, k = 0;
    for (let i = 0; i < tile.seat.length; i++) {
      const o = i * FIELDS, x = D[o], z = D[o + 2], own = this.list[D[o + 5]].imp ? k++ : -1;      // rang de l'imposteur : même ordre (_build)
      if (x < x0 || z < z0 || x >= x1 || z >= z1) continue;
      const h = ground.heightAt(x, z); if (h === null) continue;
      D[o + 1] = h + tile.seat[i];
      if (own >= 0) { I.array[own * 4 + 1] = D[o + 1]; if (own < lo) lo = own; if (own > hi) hi = own; }
    }
    if (hi >= 0) { I.addUpdateRange(lo * 4, (hi - lo + 1) * 4); I.needsUpdate = true; }
    const R = tile.rocks;
    for (let i = 0; i < tile.seatR.length; i++) { const o = i * 9, x = R[o], z = R[o + 2]; if (x < x0 || z < z0 || x >= x1 || z >= z1) continue; const h = ground.heightAt(x, z); if (h !== null) R[o + 1] = h + tile.seatR[i]; }
    this.dirty = true;
  }

  // forêts plus denses : arbres ajoutés dans les couverts forestiers des tuiles moyennes (visibles de partout)
  * _fill(slot, T, tree, seed) {
    if (slot.level !== 1) return;
    const d = T.d, st = 5.6, n = Math.floor(d.size / st), L = this.landscape, half = L.roadHalf, ctx = { alt: 0, south: L.bio.south, north: 0 };
    for (let j = 0; j < n; j++, yield) for (let i = 0; i < n; i++) {
      const cx = d.x0 + (i + 0.5) * st, cz = d.z0 + (j + 0.5) * st, c0 = T.cover(T.k(cx, cz));
      if (c0 !== 'FOREST' && c0 !== 'ROCK' && c0 !== 'HEDGE') continue;
      const r = rng(cellSeed(slot.tx * 128 + i, slot.tz * 128 + j, seed, 31)), p = r();
      const x = cx + (r() - 0.5) * st * 0.95, z = cz + (r() - 0.5) * st * 0.95, k = T.k(x, z), c = T.cover(k), slope = d.slope[k];
      const y = T.h(x, z);
      if (roadDistance(this, x, z) < half + 6) continue;
      ctx.alt = y; ctx.north = Math.max(0, Math.min(1, -d.nor[k * 3 + 2] * 2));
      // trouées et bouquets : la densité varie par taches ; plus claire en altitude
      const pt = patch(x, z, 38, seed + 5), dens = this.Q.fill * (0.45 + 0.75 * pt) * (1 - 0.55 * Math.max(0, Math.min(1, (y - 1500) / 600)));
      if (c === 'FOREST') {
        if (p > dens || slope > 1.25) continue;
        const h = r(), alt = y + 180 * (pt - 0.5), conif = L.bio.south && y < 800 ? h < 0.45 : h < (L.real ? 0.02 : 0.12) + 0.80 * Math.max(0, Math.min(1, (alt - 750) / 450));
        const kind = treeKind(conif ? (L.bio.south && y < 800 ? 'pine' : 'spruce') : h > 1 - L.bio.birch * 0.35 && y < 1300 ? 'birch' : 'broadleaf', r(), ctx);
        tree(kind, r(), x, y - 0.3, z, (0.62 + 0.62 * r()) * (1 - 0.25 * Math.max(0, Math.min(1, (y - 1600) / 500))), r() * 6.283, 0.96);
      } else if (c === 'ROCK' && slope < 1.15 && y < L.P.treeLine + 80 && p < 0.16 * this.Q.fill) tree(treeKind('spruce', r(), ctx), r(), x, y - 0.4, z, 0.40 + 0.4 * r(), r() * 6.283, 0.95);
      else if (c === 'HEDGE' && p < 0.45) tree('bush', r(), x, y - 0.1, z, 0.9 + 0.6 * r(), r() * 6.283, 1);
    }
  }

  // arbustes, jeunes arbres et touffes ligneuses des tuiles fines : lisières, landes, garrigue
  * _under(slot, T, tree, seed) {
    const d = T.d, st = 2.6, n = Math.floor(d.size / st), half = this.landscape.roadHalf, o = {}, c = { half, wet: 0, green: 1, flowers: 0, dry: 0, bare: 0, shade: 0 };
    const area = st * st * this.Q.shrubs;
    for (let j = 0; j < n; j++, yield) for (let i = 0; i < n; i++) {
      const r = rng(cellSeed(slot.tx * 64 + i, slot.tz * 64 + j, seed, 47)), x = d.x0 + (i + r()) * st, z = d.z0 + (j + r()) * st, k = T.k(x, z);
      const rd = T.lin(d.roadD, x, z);
      if (rd < half + 2.4 || d.under[k]) continue;
      c.cover = T.cover(k); c.alt = d.H[k]; c.slope = d.slope[k]; c.roadD = rd; c.north = Math.max(0, Math.min(1, -d.nor[k * 3 + 2] * 2));
      c.ling = ling(x, z, c.alt, seed);
      understory(c, o);
      const pt = 0.35 + 1.3 * patch(x, z, 17, seed + 9);
      let p = r() / Math.max(0.05, area * pt);
      const y = T.h(x, z) - 0.06, yaw = r() * 6.283, v = r();
      if ((p -= o.bush) < 0) tree('bush', v, x, y, z, (0.55 + 0.75 * r()) * (rd < half + 5 ? 0.6 : 1), yaw, 1);
      else if ((p -= o.sapling) < 0) tree('sapling', v, x, y, z, 0.6 + 0.9 * r(), yaw, 1);
      else if ((p -= o.bushlow) < 0) tree('bushlow', v, x, y, z, 0.7 + 0.9 * r(), yaw, 1);
      else {
        // coussins des landes et des alpages : chaque espèce en colonies, plus gros et plus serrés au cœur
        p = r() / area;
        for (const [kind, salt] of MATS) {
          if (!o[kind]) continue;
          const g = colony(x, z, seed + salt);
          if ((p -= o[kind] * (0.03 + 3.4 * g)) < 0) { tree(kind, v, x, y, z, (0.45 + 0.75 * r()) * (0.7 + 0.8 * g), yaw, 1); break; }
        }
      }
    }
  }

  // tuiles d'horizon : un bosquet (HLOD) par case boisée, haies et arbres isolés en bouquets plus petits
  * _horizon(key, slot, T) {
    const d = T.d, st = this.Q.clump, n = Math.floor(d.size / st), L = this.landscape, seed = this.world.seed, list = [];
    for (let j = 0; j < n; j++, yield) for (let i = 0; i < n; i++) {
      const r = rng(cellSeed(slot.tx * 256 + i, slot.tz * 256 + j, seed, 71)), x = d.x0 + (i + 0.15 + 0.7 * r()) * st, z = d.z0 + (j + 0.15 + 0.7 * r()) * st, k = T.k(x, z), c = T.cover(k), y = T.h(x, z), p = r();
      let name = null, s = st / 33 * (0.85 + 0.35 * r());
      const conif = Math.max(0, Math.min(1, (y - 650) / 500));
      if (c === 'FOREST') name = L.bio.south && y < 800 ? 'south' : p < conif * 0.75 ? 'conif' : p < (L.real ? 0.05 : 0.25) + conif * 0.8 ? 'mixed' : 'decid';
      else if (c === 'ROCK' && d.slope[k] < 1.1 && y < L.P.treeLine && p < 0.30) { name = 'conif'; s *= 0.55; }
      else if (c === 'MEADOW' && p < L.P.meadowTrees * 5) { name = conif > r() ? 'conif' : 'decid'; s *= 0.45; }
      else if (c === 'HEDGE' && p < 0.8) { name = 'decid'; s *= 0.4; }
      else if ((c === 'HEATH' || c === 'GARRIGUE') && p < 0.30) { name = 'scrub'; s *= 0.9; }
      if (!name || roadDistance(this, x, z) < L.roadHalf + this.clumps[name].radius * s * 0.85) continue;      // un bosquet entier ne pousse pas sur la route
      // au-dessus d'une pente, le bosquet s'enfonce un peu pour ne pas flotter
      const w = (hash2(x, z) - 0.5) * 0.22, l = 0.86 + 0.26 * r();
      list.push([x, y - 1.2 - 9 * s * Math.min(0.5, d.slope[k]), z, s, r() * 6.283, this.clumps[name], l * (1 + w), l, l * (1 - w), 0.85 + 0.3 * r(), r()]);
    }
    if (!list.length) return;
    const M = this.impMat[2], e = new ImpostorCell(list.length, M.one.material, M.one.depth);
    for (const a of list) e.push(...a);
    if (this.world.Q.lite) e.mesh.renderOrder = 6;
    e.done(); e.level = 2; e.mesh.castShadow = false;   // plus loin que les cartes d'ombres
    this.group.add(e.mesh);
    this.tiles.set(key, { level: 2, imp: e, cells: [], data: null, rocks: new Float32Array(0), cx: d.x0 + d.size / 2, cz: d.z0 + d.size / 2, half: d.size * 0.7072 });
  }

  _drop(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    if (t.imp) { this.group.remove(t.imp.mesh); t.imp.dispose(); }
    this.tiles.delete(key); this.dirty = true; this.rev++;
  }

  /** Pieds à moins de r (carré) de (x, z), pour l'ombre de contact (js/contact.js) : f(x, z, rayon de la tache, force). */
  feet(x, z, r, f) {
    for (const t of this.tiles.values()) {
      if (Math.abs(t.cx - x) > r + t.half || Math.abs(t.cz - z) > r + t.half) continue;
      const D = t.data, R = t.rocks;
      if (D) for (const c of t.cells) {
        if (Math.abs(c.x - x) > r + c.r || Math.abs(c.z - z) > r + c.r) continue;
        for (let i = c.a; i < c.b; i++) {
          const o = i * FIELDS, m = this.list[D[o + 5]], s = D[o + 3], h = m.height * s; if (h < 0.5) continue;
          if (h > 3.2) f(D[o], D[o + 2], Math.min(2.2, 0.55 + 0.11 * h), 0.75); else f(D[o], D[o + 2], Math.min(1.6, m.radius * s * 1.15), 0.6);      // arbre : autour du tronc ; buisson : toute sa largeur
        }
      }
      for (let i = 0; i < R.length; i += 9) f(R[i], R[i + 2], R[i + 3] * ROCK_R * 1.35, 0.8);
    }
  }

  /* ---------- image ---------- */

  update(dt, camera) {
    // tuiles préparées par tranches de quelques millisecondes (les plus proches d'abord ; toutes pendant le chargement)
    if (!this.job && this.queue.length) {
      const p = camera.position, dist = (q) => { const s = [128, 512, 2048][q.slot.level]; return Math.hypot((q.slot.tx + 0.5) * s - p.x, (q.slot.tz + 0.5) * s - p.z) - s * 0.7; };
      this.queue.sort((a, b) => dist(b) - dist(a));
      const q = this.queue.pop(); this.job = { key: q.key, run: this._build(q) };
    }
    const B = this.world.budget;
    if (this.job && B.ready('arbres')) {
      const t = performance.now(), all = this.world.loading;
      while (this.job) {
        if (this.job.run.next().done) { this.job = null; if (all && this.queue.length) { const q = this.queue.pop(); this.job = { key: q.key, run: this._build(q) }; } }
        else if (!all && performance.now() - t > 2) break;
      }
      B.spent(t);
    }
    camera.getWorldDirection(this._d);
    const old = this.dirty || camera.position.distanceToSquared(this.lastPos) > 2.2 || this._d.dot(this.lastDir) < 0.9992 || camera.fov !== this.lastFov || this._epoch !== this.engine.csm.epoch;
    if (old && this.world.turn(this)) this._select(camera);
    this.scatter.update(dt, camera);
  }

  // distances des trois niveaux pour la portée du moment ; les fondus des matériaux suivent (vecteurs partagés avec leurs uniformes)
  _ranges() {
    const q = this.Q.lod, k = this.k, F = 0.12, r = q.map((d) => d * k);
    if (k !== this._k) {
      this._k = k; const [a, b, c] = this.fades;
      a.z = b.x = r[0] * (1 - F); a.w = b.y = r[0] * (1 + F); b.z = c.x = r[1] * (1 - F); b.w = c.y = r[1] * (1 + F); c.z = r[2] * (1 - F); c.w = r[2] * (1 + F);
      for (const v of this.impNear) { v.x = c.z; v.y = c.w; }
    }
    return r;
  }

  /** Listes d'instances autour de la caméra : par essence et par niveau, cellules du champ seulement ; ombres : par cascade (js/shadows.js, mask). */
  _select(camera) {
    const p = camera.position, [r0, r1, r2] = this._ranges(), R = r2 * 1.12 + 2, M = 3, csm = this.engine.csm, NC = csm.cascades; let B = this._masks, A = this._dist;
    this.dirty = false; this.lastPos.copy(p); this.lastDir.copy(this._d); this.lastFov = camera.fov; this._epoch = csm.epoch;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of this.list) if (m.draw) { m.c = m.c || [0, 0, 0]; m.s = m.s || m.shade.map((g) => g.map(() => 0)); m.c.fill(0); for (const s of m.s) s.fill(0); }
    const near = this._cells || (this._cells = []); near.length = 0;
    for (const t of this.tiles.values()) {
      const dt = Math.hypot(t.cx - p.x, t.cz - p.z) - t.half;
      if (t.imp) {
        t.imp.mesh.visible = t.level !== 0 || dt < this.Q.fine;
        const mm = this.impMat[t.level], w = dt < this.Q.blend ? mm.three : mm.one;
        if (t.imp.mesh.material !== w.material) t.imp.mesh.material = w.material;
      }
      if (dt > R || !t.data) continue;
      for (const c of t.cells) { c.d = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) - c.r; if (c.d < R) { c.t = t.data; near.push(c); } }
    }
    near.sort((a, b) => a.d - b.d);   // du plus proche au plus loin : moins de surdessin
    // deux passages : compter, puis remplir
    for (let pass = 0; pass < 2; pass++) {
      if (pass && this.Q.tris) {
        let t = 0; for (const m of this.list) if (m.draw) m.c.forEach((n, i) => { t += n * m.lods[i].index.count / 3; });
        const k = reach(this.k, t, this.Q.tris); if (k < this.k) this.dirty = true; this.k = k;      // appliquée à la prochaine liste
      }
      if (pass) for (const m of this.list) if (m.draw) {
        m.draw.forEach((d, i) => { this._need(d, m.c[i]); d.count = m.c[i]; d.visible = m.c[i] > 0; m.c[i] = 0; });
        m.shade.forEach((g, c) => g.forEach((d, i) => { const n = m.s[c][i]; this._need(d, n); d.count = n; d.visible = n > 0; if (n) d.instanceMatrix.needsUpdate = true; m.s[c][i] = 0; }));
      }
      let j = 0;
      for (const c of near) {
        const D = c.t;
        if (pass && !c.see && !c.sun) continue;
        if (!pass) { this._s.center.set(c.x, c.y, c.z); this._s.radius = c.r + M; c.see = this.frustum.intersectsSphere(this._s); c.sun = c.d < r2 && csm.mask(c.x, c.y, c.z, c.r, 1.5) > 0; if (!c.see && !c.sun) continue; }
        for (let i = c.a; i < c.b; i++) {
          const o = i * FIELDS, m = this.list[D[o + 5]], n = j++;
          if (!pass) {
            if (n === B.length) { B = new Uint8Array(n * 2); B.set(this._masks); this._masks = B; A = new Float32Array(n * 2); A.set(this._dist); this._dist = A; }
            const dx = D[o] - p.x, dy = D[o + 1] - p.y, dz = D[o + 2] - p.z; A[n] = Math.sqrt(dx * dx + dy * dy + dz * dz); B[n] = 0;
          }
          const d = A[n];
          if (d > R) continue;
          // ombre : modèle simplifié près de la caméra, léger au-delà
          if (c.sun && d < (m.height < 1.4 ? r0 * 1.6 : r2)) {
            if (!pass) {
              const h = m.height * D[o + 3] * 0.55; B[n] = csm.mask(D[o], D[o + 1] + h, D[o + 2], Math.max(h, m.radius * D[o + 3]) + 0.3, 1.5);
            }
            for (let b = B[n], k = 0; k < NC && b; k++, b >>= 1) if (b & 1) { const S = m.s[k], l = S.length > 1 && d >= r0 * 1.6 ? 1 : 0, q = S[l]++; if (pass) put(m.shade[k][l], q, D, o); }
          }
          if (!c.see) continue;
          if (d < r0 * 1.12 + M) { const q = m.c[0]++; if (pass) put(m.draw[0], q, D, o); }
          if (d > r0 * 0.88 - M && d < r1 * 1.12 + M) { const q = m.c[1]++; if (pass) put(m.draw[1], q, D, o); }
          if (d > r1 * 0.88 - M) { const q = m.c[2]++; if (pass) put(m.draw[2], q, D, o); }
        }
      }
    }
    for (const m of this.list) if (m.draw) for (const d of m.draw) if (d.visible) { d.instanceMatrix.needsUpdate = true; d.instanceColor.needsUpdate = true; }
    this._selectRocks(p);
  }

  _selectRocks(p) {
    const n = [[0, 0], [0, 0], [0, 0]], csm = this.engine.csm, S = this._s, ns = this.rockShade.map(() => [0, 0, 0, 0]); let nh = 0;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) { this.rocks.forEach((e, v) => e.forEach((m, i) => { this._need(m, n[v][i]); m.count = n[v][i]; m.visible = m.count > 0; n[v][i] = 0; })); this._need(this.hay, nh); this.hay.count = nh; this.hay.visible = nh > 0; nh = 0;
        this.rockShade.forEach((g, c) => g.forEach((m, v) => { const k = ns[c][v]; this._need(m, k); m.count = k; m.visible = k > 0; if (k) m.instanceMatrix.needsUpdate = true; ns[c][v] = 0; })); }
      for (const t of this.tiles.values()) {
        if (Math.hypot(t.cx - p.x, t.cz - p.z) - t.half > 520) continue;
        const D = t.rocks;
        for (let o = 0; o < D.length; o += 9) {
          const d = Math.hypot(D[o] - p.x, D[o + 1] - p.y, D[o + 2] - p.z); if (d > 520) continue;
          const v = D[o + 5];
          for (let b = csm.mask(D[o], D[o + 1] + 0.5 * D[o + 3], D[o + 2], 1.4 * D[o + 3], 1.5), c = 0; b; b >>= 1, c++) if (b & 1) { const w = v < 0 ? 3 : v, q = ns[c][w]++; if (pass) putRock(this.rockShade[c][w], q, D, o, v < 0 ? 1 : 0.9); }
          S.center.set(D[o], D[o + 1], D[o + 2]); S.radius = 2 * D[o + 3] + 3 + 0.05 * d;
          if (!this.frustum.intersectsSphere(S)) continue;
          if (v < 0) { const q = nh++; if (pass) putRock(this.hay, q, D, o, 1); continue; }
          const s = 0.9;
          if (d < this.Q.rock + 10.5) { const q = n[v][0]++; if (pass) putRock(this.rocks[v][0], q, D, o, s); }
          if (d > this.Q.rock - 10.5) { const q = n[v][1]++; if (pass) putRock(this.rocks[v][1], q, D, o, s); }
        }
      }
    }
    for (const m of [...this.rocks.flat(), this.hay]) if (m.visible) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  dispose() {
    for (const k of [...this.tiles.keys()]) this._drop(k);
    this.scatter.dispose();
    for (const o of this.group.children) if (o.isInstancedMesh) o.dispose();
    for (const m of this.list) if (m.lods) for (const g of m.lods) g.dispose();
    for (const m of this.lods) { m.material.dispose(); m.depth.dispose(); }
    for (const rt of this.imp.rts) rt.dispose();
    this.atlas.A.dispose(); this.atlas.N.dispose();
    this.engine.scene.remove(this.group);
  }
}

// matrice et teinte d'un arbre dans un maillage d'instances
function put(mesh, k, D, o) {
  const M = mesh.instanceMatrix.array, s = D[o + 3], c = D[o + 11], n = D[o + 12], q = k * 16;
  M[q] = c; M[q + 1] = 0; M[q + 2] = -n; M[q + 3] = 0; M[q + 4] = 0; M[q + 5] = s * D[o + 9]; M[q + 6] = 0; M[q + 7] = 0;
  M[q + 8] = n; M[q + 9] = 0; M[q + 10] = c; M[q + 11] = 0; M[q + 12] = D[o]; M[q + 13] = D[o + 1]; M[q + 14] = D[o + 2]; M[q + 15] = 1;
  if (mesh.instanceColor) { const C = mesh.instanceColor.array; C[k * 3] = D[o + 6]; C[k * 3 + 1] = D[o + 7]; C[k * 3 + 2] = D[o + 8]; }
}
function putRock(mesh, k, D, o, f) {
  const M = mesh.instanceMatrix.array, s = D[o + 3] * f, c = Math.cos(D[o + 4]), n = Math.sin(D[o + 4]), q = k * 16;
  // repère : haut = normale du sol, avant = lacet ramené dans le plan de la pente
  const ux = D[o + 7], uz = D[o + 8], uy = Math.sqrt(Math.max(0.05, 1 - ux * ux - uz * uz));
  let ax = c - ux * (ux * c - uz * n), ay = -uy * (ux * c - uz * n), az = -n - uz * (ux * c - uz * n); const l = 1 / Math.hypot(ax, ay, az); ax *= l; ay *= l; az *= l;
  M[q] = ax * s; M[q + 1] = ay * s; M[q + 2] = az * s; M[q + 3] = 0; M[q + 4] = ux * s; M[q + 5] = uy * s; M[q + 6] = uz * s; M[q + 7] = 0;
  M[q + 8] = (ay * uz - az * uy) * s; M[q + 9] = (az * ux - ax * uz) * s; M[q + 10] = (ax * uy - ay * ux) * s; M[q + 11] = 0; M[q + 12] = D[o]; M[q + 13] = D[o + 1] - 0.12 * s; M[q + 14] = D[o + 2]; M[q + 15] = 1;
  if (mesh.instanceColor) { const C = mesh.instanceColor.array, g = D[o + 6]; C[k * 3] = g * 1.02; C[k * 3 + 1] = g; C[k * 3 + 2] = g * 0.97; }
}

/** Distance (m) à l'axe de la route, exacte jusqu'à 32 m (au-delà : une borne par excès) : les segments du tracé, rangés par cases. */
export function roadDistance(veg, x, z) {
  const R = veg.landscape.route, C = 32, key = (i, j) => (i + 32768) * 65536 + j + 32768;
  let g = veg._road;
  if (!g) { g = veg._road = new Map(); for (let i = 0; i < R.n; i++) { const k = key(Math.floor(R.x[i] / C), Math.floor(R.z[i] / C)), l = g.get(k); if (l) l.push(i); else g.set(k, [i]); } }
  let best = 1e18; const ix = Math.floor(x / C), iz = Math.floor(z / C);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const l = g.get(key(ix + a, iz + b));
    if (l) for (const i of l) for (let k = Math.max(0, i - 1); k <= i && k + 1 < R.n; k++) {
      const ux = R.x[k + 1] - R.x[k], uz = R.z[k + 1] - R.z[k], px = x - R.x[k], pz = z - R.z[k], f = Math.max(0, Math.min(1, (px * ux + pz * uz) / (ux * ux + uz * uz || 1)));
      const dx = px - ux * f, dz = pz - uz * f, d = dx * dx + dz * dz; if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

/**
 * Taille permise à un arbre d'échelle s dont le tronc est à q mètres de l'axe d'une route de demi-largeur half ; 0 : pas de place. Un houppier
 * haut (au-dessus de 4 m) peut avancer de 2,5 m sur la chaussée ; un buisson, un sapin ou une branche basse s'arrête au bord.
 */
export function roadFit(m, s, q, half) {
  if (q < half + 1.6) return 0;
  const fit = (room) => { const k = room / (m.radius * s); return k >= 1 ? s : k < 0.5 ? 0 : s * k; }, room = q - half - 0.3;
  const high = m.o && m.o.gen === 'broad' ? fit(room + 2.5) : 0;
  return high && (m.o.base || 0) * m.height * high > 4 ? high : fit(room);
}
