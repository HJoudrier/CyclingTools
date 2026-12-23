/* Virtual Ride 3D Réaliste — effets : particules sur la carte graphique (js/vfx-shader.js), d'après les recettes de js/vfx-presets.js, avec
   une fumée issue d'une vraie simulation de fluide (js/vfx-fluid.js) ; bidons jetés en corps rigides (js/vfx-debris.js) ; oiseaux au loin.
     world.vfx.burst(nom, {x, y, z}, {n, dir: {x, y, z} (vitesse ajoutée, m/s), sol (hauteur du sol, m), col, taille, a})
     world.vfx.bidon(position, vitesse, couleur, hauteur de la route)
   Tout seuls : gerbes d'eau, poussière, gravillons et boue des roues, souffle par temps froid, fumigènes du public aux sommets et à
   l'arrivée, cheminées des villages (roadside.chimneys), feuilles d'automne, insectes au couchant, bidons après le ravitaillement. */
import * as THREE from 'three';
import { KINDS, KIND_IDS, EFFECTS, DUST, wheelRates, breathVisible, breathPeriod } from './vfx-presets.js';
import { partVert, PART_FRAG, OISEAU_VERT, OISEAU_FRAG } from './vfx-shader.js';
import { bakeSmoke } from './vfx-fluid.js';
import { Debris } from './vfx-debris.js';
import { treesAt } from './vfx-cover.js';
import { tier } from './quality.js';

// max : particules vivantes ; riders : coureurs dont les roues projettent quelque chose ; far : portée (m) ; k : part des quantités
const LEVELS = [
  { max: 1536, riders: 5, far: 35, k: 0.5, birds: 10, jac: 8 },
  { max: 4096, riders: 12, far: 60, k: 1, birds: 22, jac: 14 },
  { max: 8192, riders: 24, far: 90, k: 1.4, birds: 34, jac: 18 },
];
const LIGHT = [{ max: 640, riders: 3, far: 22, k: 0.35, birds: 6, jac: 4 }, { max: 1024, riders: 5, far: 32, k: 0.5, birds: 10, jac: 6 }];
const STRIDE = 17;
const SMOKES = [[0.62, 0.07, 0.04], [0.75, 0.32, 0.03], [0.62, 0.62, 0.64], [0.06, 0.20, 0.55]];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Vfx {
  constructor(world) {
    this.world = world; this.engine = world.engine;
    const E = this.engine, cfg = this.cfg = tier(E.Q, LEVELS, LIGHT);
    this.time = 0; this.head = 0; this.dirty0 = 0; this.dirtyN = 0; this.lastDeath = 0;
    this.rnd = Math.random;          // effets de passage, sans incidence sur le monde partagé
    this.planche = bakeSmoke(E, cfg.jac);
    this._particles(cfg);
    this._birds(cfg);
    this.debris = new Debris(world);
    this.riders = new Map();         // état par coureur : restes de cadence, respiration, bidon
    this.near = [];
    this.flares = null; this.nearFlares = [];
    this.leafAcc = this.bugAcc = this.scanT = 0;
    this.q = {}; this.r = {};
    this._v = { x: 0, y: 0, z: 0 };
    this._o = { n: 0, dir: null, sol: 0, col: null, taille: 1, a: 1 };
    this._dir = { x: 0, y: 0, z: 0 };
    this._hit = (b, h) => {
      const v = this._v; v.x = b.p.x; v.y = b.p.y; v.z = b.p.z;
      this.burst('choc', v, null);
      if (this.onDebris) this.onDebris(b.p, h);
    };
    this._byDist = (a, b) => a._d2 - b._d2;
  }

  /* ---------------------------------------------------------------- particules */

  _particles(cfg) {
    const E = this.engine, S = E.shared, A = this.world.atmo, quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    this.data = new Float32Array(cfg.max * STRIDE);
    const ib = this.ib = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    ib.setUsage(THREE.DynamicDrawUsage);
    ib.onUpload(() => { this.dirtyN = 0; });
    g.setAttribute('aP', new THREE.InterleavedBufferAttribute(ib, 4, 0));
    g.setAttribute('aV', new THREE.InterleavedBufferAttribute(ib, 4, 4));
    g.setAttribute('aT', new THREE.InterleavedBufferAttribute(ib, 4, 8));
    g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 4, 12));
    g.setAttribute('aSol', new THREE.InterleavedBufferAttribute(ib, 1, 16));
    g.instanceCount = 0;
    const KA = KIND_IDS.map((k) => { const o = KINDS[k]; return new THREE.Vector4(o.k, o.g, o.vent, o.turb); });
    const KB = KIND_IDS.map((k) => { const o = KINDS[k]; return new THREE.Vector4(o.in, o.out, o.doux, o.forme); });
    this.u = Object.assign({}, S, A.fogUniforms(), E.csm.uniforms, { uKA: { value: KA }, uKB: { value: KB }, uVentP: { value: new THREE.Vector3() }, uAmbP: A.u.uCloudAmb, uTimeV: { value: 0 }, tFumee: { value: this.planche.texture } });
    const m = this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, defines: { CSM_CASCADES: E.csm.cascades }, vertexShader: partVert(KIND_IDS.length), fragmentShader: PART_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = this.mesh = new THREE.Mesh(g, m);
    mesh.name = 'particules'; mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false;
    this.ranges = [{ start: 0, count: 0 }, { start: 0, count: 0 }];
    E.addTransparent(mesh);
  }

  /** Une particule. e : recette (EFFECTS) ; (vx, vy, vz) s'ajoute à sa vitesse. dt, bx, bz : la source avance ; naissance étalée sur l'image écoulée. */
  _spawn(e, x, y, z, vx, vy, vz, sol, col, taille, alpha, dt, bx, bz) {
    const max = this.cfg.max, i = this.head, D = this.data, o = i * STRIDE, R = this.rnd;
    this.head = (i + 1) % max;
    if (this.dirtyN === 0) this.dirty0 = i;
    if (this.dirtyN < max) this.dirtyN++;
    const g = () => R() + R() - 1;      // loi triangulaire, −1 à 1
    const ret = dt > 0 ? R() * dt : 0;
    const life = e.vie[0] + (e.vie[1] - e.vie[0]) * R(), c = col || (Array.isArray(e.col[0]) ? e.col[Math.floor(R() * e.col.length)] : e.col), s = taille * (0.75 + 0.5 * R());
    D[o] = x - bx * ret + g() * e.pos; D[o + 1] = y + g() * e.pos * 0.6; D[o + 2] = z - bz * ret + g() * e.pos; D[o + 3] = this.time - ret;
    D[o + 4] = vx + e.v[0] + g() * e.disp[0]; D[o + 5] = vy + e.v[1] + g() * e.disp[1]; D[o + 6] = vz + e.v[2] + g() * e.disp[2]; D[o + 7] = life;
    D[o + 8] = e.t0 * s; D[o + 9] = e.t1 * s; D[o + 10] = e.a * alpha; D[o + 11] = R();
    D[o + 12] = c[0]; D[o + 13] = c[1]; D[o + 14] = c[2]; D[o + 15] = e.kind;
    D[o + 16] = sol;
    if (this.time + life > this.lastDeath) this.lastDeath = this.time + life;
  }

  burst(name, p, opt) {
    const e = EFFECTS[name];
    if (!e) return;
    if (e.kind === undefined) e.kind = KIND_IDS.indexOf(e.nature);
    const O = opt || this._o0 || (this._o0 = {}), d = O.dir, k = this.cfg.k;
    const n0 = O.n || e.n, n = n0 > 6 ? Math.round(n0 * k) : n0;
    const sol = O.sol === undefined ? p.y - 0.05 : O.sol;
    for (let i = 0; i < n; i++) this._spawn(e, p.x, p.y, p.z, d ? d.x : 0, d ? d.y : 0, d ? d.z : 0, sol, O.col || null, O.taille || 1, O.a === undefined ? 1 : O.a, O.dt || 0, O.bx || 0, O.bz || 0);
  }

  bidon(p, v, color, roadY) { this.debris.launch(p.x, p.y, p.z, v.x, v.y, v.z, color, roadY, this.rnd); }

  // naissances à cadence donnée (par seconde), avec le reste gardé d'une image à l'autre
  _rate(st, key, rate, dt) { const a = (st[key] || 0) + rate * dt, n = Math.floor(a); st[key] = a - n; return Math.min(n, 16); }

  /* ---------------------------------------------------------------- oiseaux */

  _birds(cfg) {
    // silhouette : corps en losange et deux ailes à deux segments, 14 triangles
    const P = [], I = [], v = (x, y, z) => P.push(x, y, z) / 3 - 1;
    v(0, 0, 0.26); v(0.05, 0, 0.05); v(-0.05, 0, 0.05); v(0, 0, -0.3); v(0, 0.045, 0.05); v(0.07, 0, -0.36); v(-0.07, 0, -0.36);
    I.push(0, 1, 4, 0, 4, 2, 1, 3, 4, 2, 4, 3, 0, 2, 3, 0, 3, 1, 3, 5, 6);
    for (const s of [-1, 1]) { const a = v(s * 0.03, 0.02, 0.14); v(s * 0.03, 0.02, -0.08); v(s * 0.24, 0.02, 0.17); v(s * 0.24, 0.02, -0.03); v(s * 0.5, 0.0, 0.04); v(s * 0.46, 0.0, -0.05); I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, a + 2, a + 4, a + 3, a + 3, a + 4, a + 5); }
    const g = new THREE.InstancedBufferGeometry(), n = cfg.birds, vol = new Float32Array(n * 4), aile = new Float32Array(n * 3), R = rng((this.world.seed ^ 0x0b17d5) >>> 0);
    g.setIndex(I); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const flock = Math.floor(n * 0.7);
    for (let i = 0; i < n; i++) {
      const f = i < flock;      // une bande serrée (choucas), et quelques planeurs isolés
      vol.set(f ? [70 + R() * 30, R() * 1.4, R() * 16, 0.12 + R() * 0.012] : [110 + R() * 160, R() * 6.28, 35 + R() * 50, (R() < 0.5 ? -1 : 1) * (0.03 + 0.03 * R())], i * 4);
      aile.set(f ? [0, 2.6 + R() * 1.2, 0.75 + R() * 0.15] : [0, 0.5 + R() * 0.3, 1.5 + R() * 0.6], i * 3);
    }
    g.setAttribute('aVol', new THREE.InstancedBufferAttribute(vol, 4)); g.setAttribute('aAile', new THREE.InstancedBufferAttribute(aile, 3));
    g.instanceCount = n;
    this.uB = Object.assign({}, this.engine.shared, this.world.atmo.fogUniforms(), { uCentre: { value: new THREE.Vector3() }, uTimeV: this.u.uTimeV, uNightV: this.world.atmo.u.uNight });
    this.birds = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uB, vertexShader: OISEAU_VERT, fragmentShader: OISEAU_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.birds.name = 'oiseaux'; this.birds.frustumCulled = false; this.birds.renderOrder = 7;
    this.engine.addTransparent(this.birds);
    this.birdAt = -1;
  }

  // le vol tourne au-dessus d'un point du parcours, à 250 m du coureur ; il se replace quand on l'a dépassé
  _birdsUpdate(cam, me) {
    const P = this.world.path, wx = this.world.atmo.state;
    this.birds.visible = !(wx === 'pluie' || wx === 'orage' || wx === 'neige');
    const s = me ? me.s : 0;
    if (this.birdAt < 0 || s > this.birdAt + 260 || s < this.birdAt - 900) {
      this.birdAt = s + 330;
      const q = P.sample(this.birdAt, this.q), sd = (Math.floor(this.birdAt / 97) % 2) * 2 - 1;
      this.uB.uCentre.value.set(q.x + q.rx * sd * 90, q.y + 42, q.z + q.rz * sd * 90);
    }
  }

  /* ---------------------------------------------------------------- sources permanentes */

  _riders(dt, cam) {
    const W = this.world, L = W.riders && W.riders.list, near = this.near, cfg = this.cfg, k = cfg.k;
    near.length = 0;
    if (!L) return;
    const far2 = cfg.far * cfg.far;
    for (const o of L) {
      const q = W.path.sample(o.s, this.q), lat = o.lat || 0, dx = q.x + q.rx * lat - cam.x, dy = q.y - cam.y, dz = q.z + q.rz * lat - cam.z;
      o._d2 = dx * dx + dy * dy + dz * dz;
      if (o._d2 < far2) near.push(o);
    }
    near.sort(this._byDist);
    if (near.length > cfg.riders) near.length = cfg.riders;
    const wx = W.weather, wet = wx ? wx.wet : 0, env = wx && wx.env, T = env && Number.isFinite(env.T) ? env.T : W.snowBase > 0 ? -2 : wx && wx.snow > 0.3 ? 0 : 15;
    const cold = breathVisible(T, env ? Number(env.rh) : NaN), O = this._o, d = this._dir, p = this._v;
    O.dir = d;
    for (const o of near) {
      const q = W.path.sample(o.s, this.q), lat = o.lat || 0, v = o.v || 0, x = q.x + q.rx * lat, z = q.z + q.rz * lat, y = q.y + 0.04 + (W.roadLift ? W.roadLift(o.s, lat) : 0);
      let st = this.riders.get(o.id);
      if (!st) { st = { souffle: Math.random() * 2, surf: '', s: o.s }; this.riders.set(o.id, st); }
      const surf = W.surfaceAt(o.s), r = wheelRates(surf, v, wet, this.r);
      O.sol = y; O.col = null; O.taille = 1; O.a = 1; O.dt = dt; O.bx = q.tx * v; O.bz = q.tz * v;
      // roue arrière : les gouttes et les grains quittent le pneu vers le haut et l'avant (vitesse du vélo), puis l'air les freine
      const lod = o._d2 > 900 ? 0.5 : 1;
      p.x = x - q.tx * 0.62; p.z = z - q.tz * 0.62; p.y = y + 0.05;
      if (r.gerbe > 0) {
        const n = this._rate(st, 'g', r.gerbe * k * lod, dt);
        if (n) { p.x = x - q.tx * 0.75; p.z = z - q.tz * 0.75; p.y = y + 0.25; const up = Math.min(3.4, 0.6 + 0.2 * v); d.x = q.tx * v * 0.72; d.z = q.tz * v * 0.72; d.y = up; O.n = n * 2; this.burst('gerbe', p, O); d.x = q.tx * v * 0.3; d.z = q.tz * v * 0.3; d.y = 0.5; p.y = y + 0.05; O.n = n; this.burst('gerbe', p, O); }
        O.n = this._rate(st, 'b', r.brouillard * k * lod, dt);
        if (O.n) { p.y = y + 0.18; d.x = q.tx * v * 0.45; d.z = q.tz * v * 0.45; d.y = 0.35; this.burst('brouillard', p, O); }
      }
      if (r.poussiere > 0 && (O.n = this._rate(st, 'p', r.poussiere * k * lod, dt))) { O.col = DUST[surf] || null; p.y = y + 0.08; d.x = q.tx * v * 0.35; d.z = q.tz * v * 0.35; d.y = 0; this.burst('poussiere', p, O); }
      if (r.gravillons > 0 && (O.n = this._rate(st, 'c', r.gravillons * k * lod, dt))) { O.col = DUST[surf] || null; p.y = y + 0.03; d.x = q.tx * v * 0.2; d.z = q.tz * v * 0.2; d.y = 0; this.burst('gravillons', p, O); }
      if (r.boue > 0 && (O.n = this._rate(st, 'm', r.boue * k * lod, dt))) { O.col = null; p.y = y + 0.2; d.x = q.tx * v * 0.6; d.z = q.tz * v * 0.6; d.y = Math.min(2, 0.15 * v); this.burst('boue', p, O); }
      // souffle : une expiration par cycle, plus rapide à l'effort
      if (cold > 0.05 && o._d2 < 900) {
        st.souffle -= dt;
        if (st.souffle < 0) {
          st.souffle = breathPeriod((o.P || 0) / (o.cp || 280)) * (0.9 + 0.2 * Math.random());
          O.col = null; O.n = 2; O.a = cold; p.x = x + q.tx * 0.42; p.z = z + q.tz * 0.42; p.y = y + 1.36; d.x = q.tx * (v + 1.1); d.z = q.tz * (v + 1.1); d.y = -0.25; this.burst('souffle', p, O);
          O.a = 0.7 * cold; p.x += q.tx * 0.1; p.z += q.tz * 0.1; this.burst('souffle', p, O); O.a = 1;
        }
      }
      // pédale ou plateau qui touche un pavé : quelques étincelles, rarement
      if (surf === 'cobbles_hard' && v > 9 && Math.random() < dt * 0.02) { p.x = x; p.y = y + 0.06; p.z = z; d.x = q.tx * v * 0.6; d.z = q.tz * v * 0.6; d.y = 0; O.n = 0; O.col = null; this.burst('etincelles', p, O); }
      this._bottle(o, st, q, x, y, z, v);
      st.s = o.s;
    }
    O.dt = O.bx = O.bz = 0;
  }

  // bidon vide jeté sur le bas-côté dans les 400 m qui suivent un ravitaillement (un coureur sur trois)
  _bottle(o, st, q, x, y, z, v) {
    const F = this.world.points && this.world.points.feeds;
    if (!F || !F.length || v < 3) return;
    for (const f of F) {
      if (st.feed === f || o.s < f.s1 || o.s > f.s1 + 400) continue;
      if (st.at === undefined || st.atFeed !== f) { st.atFeed = f; st.at = Math.random() < 0.33 ? f.s1 + 40 + Math.random() * 320 : Infinity; }
      if (o.s < st.at) continue;
      st.feed = f;
      this.throwBottle(o, q, x, y, z, v);
    }
  }

  throwBottle(o, q, x, y, z, v) {
    const side = (o.lat || 0) >= 0 ? 1 : -1, p = this._v, d = this._dir;
    p.x = x + q.rx * side * 0.35; p.y = y + 1.0; p.z = z + q.rz * side * 0.35;
    d.x = q.tx * v * 0.8 + q.rx * side * 3.2; d.y = 1.4; d.z = q.tz * v * 0.8 + q.rz * side * 3.2;
    this.bidon(p, d, o.color || '#e8e4dc', q.y);
  }

  // fumigènes : quelques spectateurs aux sommets classés, aux sprints et à l'arrivée, toujours les mêmes pour une course donnée
  _placeFlares() {
    const W = this.world, C = (W.roadside && W.roadside.crowd) || [], out = this.flares = [], P = W.points || { koms: [], sprints: [] };
    if (!C.length) return;
    const R = rng((W.seed ^ 0xf1a5e) >>> 0), q = {}, spots = [];
    for (const k of P.koms) spots.push([k.s1, k.cat <= 1 ? 9 : 4, k.cat <= 1 ? 420 : 120]);
    spots.push([W.toS(W.pyrLen), 6, 200]);
    for (const [s, n, back] of spots) for (let i = 0; i < n; i++) {
      W.path.sample(s - R() * back + 8, q);
      let best = null, bd = 12 * 12;
      for (const c of C) { const dx = c.x - q.x, dz = c.z - q.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = c; } }
      if (best && !out.some((f) => f.c === best)) out.push({ c: best, x: best.x, y: best.y + 1.9, z: best.z, sol: best.y, col: SMOKES[Math.floor(R() * SMOKES.length)], st: {}, k: 0.6 + 0.6 * R() });
    }
  }

  _still(dt, cam) {
    const W = this.world, O = this._o, d = this._dir, k = this.cfg.k;
    this.scanT -= dt;
    if (this.scanT < 0) {
      this.scanT = 0.7;
      if (!this.flares && W.roadside) this._placeFlares();
      this.nearFlares.length = 0;
      for (const f of this.flares || []) if (Math.hypot(f.x - cam.x, f.z - cam.z) < 220) this.nearFlares.push(f);
      const ch = (W.roadside && W.roadside.chimneys) || null;
      const L = this.nearChimneys || (this.nearChimneys = []);
      L.length = 0;
      if (ch) for (let i = 0; i < ch.length && L.length < 14; i++) if ((i * 7 + 3) % 5 < (W.season.snowy > 0.3 || W.doy > 290 || W.doy < 100 ? 4 : 1) && Math.hypot(ch[i].x - cam.x, ch[i].z - cam.z) < 260) L.push(ch[i]);
    }
    O.sol = -1e4; O.taille = 1; O.a = 1; d.x = d.y = d.z = 0;
    for (const f of this.nearFlares) { O.n = this._rate(f.st, 'f', 9 * k * f.k, dt); if (O.n) { O.col = f.col; this.burst('fumigene', f, O); } }
    if (this.nearChimneys) for (const c of this.nearChimneys) { const st = c._st || (c._st = {}); O.n = this._rate(st, 'f', 1.6 * k, dt); if (O.n) { O.col = null; this.burst('cheminee', c, O); } }
  }

  // tire un point du sol devant la caméra, entre near et far mètres (dans this._v) ; false s'il est inconnu ou trop loin en hauteur
  _ahead(camera, near, far, side) {
    const cam = camera.position, f = this._f || (this._f = new THREE.Vector3()), p = this._v;
    camera.getWorldDirection(f); f.y = 0; f.normalize();
    const a = near + Math.random() * (far - near), b = (Math.random() - 0.5) * side;
    p.x = cam.x + f.x * a - f.z * b; p.z = cam.z + f.z * a + f.x * b;
    const h = this.world.terrain.heightAt(p.x, p.z);
    if (h === null) return false;
    p.y = h;
    return Math.abs(h - cam.y) < 25;
  }

  // feuilles mortes et insectes : naissent devant la caméra, là où la végétation est proche
  _air(dt, camera) {
    const W = this.world, A = W.atmo, p = this._v, O = this._o, d = this._dir, doy = W.doy, rain = W.weather ? W.weather.rain : 0;
    const U = A.wind.length(), autumn = W.route.lat0 >= 0 ? doy > 262 && doy < 335 : doy > 80 && doy < 152;
    d.x = d.y = d.z = 0; O.col = null; O.taille = 1; O.a = 1;
    this.leafAcc += dt * this.cfg.k * (W.snowBase > 0 ? 0 : autumn ? 6 + 2 * U : U > 9 ? U - 9 : 0);
    while (this.leafAcc >= 1) { this.leafAcc--; if (this._ahead(camera, 4, 34, 30) && Math.random() < treesAt(W.landscape, p.x, p.z)) { O.sol = p.y; p.y += 2 + Math.random() * 6; O.n = 1; this.burst('feuilles', p, O); } }
    const sy = A.sunDir.y, dusk = Math.max(0, Math.min(1, (sy + 0.06) / 0.06)) * Math.max(0, Math.min(1, (0.3 - sy) / 0.14)), warm = doy > 110 && doy < 280 && U < 7 && rain < 0.05 ? 1 : 0;
    this.bugAcc += dt * this.cfg.k * 7 * dusk * warm;
    while (this.bugAcc >= 1) { this.bugAcc--; if (this._ahead(camera, 2.5, 16, 14)) { O.sol = p.y; p.y += 0.7 + Math.random() * 1.8; O.n = 2; this.burst('insectes', p, O); } }
  }

  /* ---------------------------------------------------------------- */

  update(dt, camera) {
    const W = this.world, cam = camera.position, A = W.atmo;
    // l'horloge des particules reste petite (précision des flottants) : remise à zéro quand plus rien ne vit
    if (this.time > 600 && this.time > this.lastDeath) { this.time = 0; this.lastDeath = 0; this.data.fill(0); this.dirty0 = 0; this.dirtyN = this.cfg.max; }
    this.time += dt;
    this.u.uTimeV.value = this.time;
    this.u.uVentP.value.set(A.wind.x * 0.5, 0, A.wind.y * 0.5);
    this._riders(dt, cam);
    this._still(dt, cam);
    this._air(dt, camera);
    this.debris.update(dt, camera, this._hit);
    const L = W.riders && W.riders.list, me = L && L[0];
    this._birdsUpdate(cam, me);
    this._upload();
  }

  // seules les particules nées depuis le dernier envoi partent vers la carte graphique (dirtyN est remis à zéro par l'envoi)
  _upload() {
    const live = this.time < this.lastDeath;
    this.mesh.visible = live;
    if (this.dirtyN) {
      const max = this.cfg.max, ib = this.ib, a = this.ranges[0], b = this.ranges[1], n1 = Math.min(this.dirtyN, max - this.dirty0);
      ib.updateRanges.length = 0;
      a.start = this.dirty0 * STRIDE; a.count = n1 * STRIDE; ib.updateRanges.push(a);
      if (this.dirtyN > n1) { b.start = 0; b.count = (this.dirtyN - n1) * STRIDE; ib.updateRanges.push(b); }
      ib.needsUpdate = true;
      this.used = Math.max(this.used || 0, Math.min(max, this.dirty0 + this.dirtyN > max ? max : this.dirty0 + this.dirtyN));
      this.mesh.geometry.instanceCount = this.used;
    }
  }

  dispose() {
    this.planche.dispose(); this.mesh.geometry.dispose(); this.mat.dispose();
    this.birds.geometry.dispose(); this.birds.material.dispose();
    this.debris.mesh.geometry.dispose(); this.debris.mesh.material.dispose();
  }
}
