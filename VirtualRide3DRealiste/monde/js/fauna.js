/* Virtual Ride 3D Réaliste — les animaux : troupeaux des prés (vaches, moutons, chèvres, chevaux), écureuils qui grimpent aux troncs, oiseaux.
   Corps : js/fauna-shapes.js ; place et gestes : js/fauna-rules.js. Tous partagent un matériau et un matériau d'ombre ; pattes, cou, queue et
   ailes bougent dans le vertex shader. Un lot instancié par espèce et par finesse : une dizaine d'appels de dessin au plus.
   Bêtes sauvages, basse-cour, et une créature disparue ou fantastique tous les 2 km (réglage « Créatures fantastiques » du menu) : le pas du
   tyrannosaure fait trembler le sol (onStep), le dragon tourne au-dessus de la route et crache le feu.
   Oiseaux : des rapaces qui planent en cercles au loin, une bande de choucas, et de temps en temps un à trois passereaux qui volent
   quelques secondes à côté des coureurs. */
import * as THREE from 'three';
import { faunaGeometry } from './fauna-shapes.js';
import { SPECIES, planHerds, planWild, members, live, climb, escort, dragonFly, hopOf } from './fauna-rules.js';
import { GIANTS, pack, roam } from './fauna-legends.js';
import { roadDistance } from './vegetation.js';
import { tier } from './quality.js';
import { ANIME } from './style.js';

// far : portée des troupeaux (m) ; near : modèle fin ; live : bêtes qui bougent ; shade : portée des ombres ; cap : bêtes par espèce ; flock, soar : choucas, rapaces ; k : part des prés occupés
const LEVELS = [
  { far: 420, near: 40, live: 130, shade: 90, cap: 90, flock: 14, soar: 3, k: 1 },
  { far: 620, near: 60, live: 180, shade: 140, cap: 150, flock: 22, soar: 4, k: 1 },
  { far: 800, near: 90, live: 240, shade: 200, cap: 220, flock: 30, soar: 5, k: 1 },
];
const LIGHT = [{ far: 260, near: 17, live: 80, shade: 40, cap: 44, flock: 7, soar: 2, k: 1 }, { far: 380, near: 32, live: 120, shade: 70, cap: 72, flock: 12, soar: 3, k: 1 }];
const TAU = 2 * Math.PI, DRAGON = 21, LEGENDS = 'pyr.realiste.creatures';      // envergure du dragon (m) ; réglage gardé dans le navigateur

const RIG = /* glsl */`
attribute vec4 aRig, aCol, iAct, iLook;   // iAct : tirage, angle de la tête ou de l'aile, phase et longueur du pas ; iLook : descente du corps d'une bête couchée (m), part et échelle des taches, vitesse de la queue
attribute vec4 iC1, iC2, iPose;   // robes, puis hauteur et avancée du bassin d'un dinosaure (m) ; iPose : cou tourné (rad), gueule ouverte, queue courbée, buste levé (rad)
uniform float uTimeF;
void faunaRig(inout vec3 p, inout vec3 n) {
  float k = aRig.x;
  if (k > 4.5) {
    // flamme : la bouffée naît à la gueule, file, grossit et s'éteint ; iAct : jet ouvert, début et fin de la colonne
    float a = fract(uTimeF * 1.15 + aRig.y), on = step(iAct.w, a) * step(a, iAct.z) * iAct.y, r = mix(0.10, 1.05, sqrt(a)) * smoothstep(1.0, 0.72, a) * (0.7 + 0.5 * aRig.w) * on, sp = aRig.w * a * 1.25;
    p = p * r + vec3(sin(aRig.z) * sp, cos(aRig.z) * sp - 0.8 * a * a, a * 9.0);
  } else if (k > 3.5) {
    // aile : elle bat à l'épaule, la main suit avec retard
    float s = sign(p.x), a = iAct.y, w = abs(p.x), o = max(w - 0.24, 0.0), b = a * 1.15 + 0.25 * iAct.w;
    float x = min(w, 0.24) * cos(a) + o * cos(b), y = min(w, 0.24) * sin(a) + o * sin(b);
    p = vec3(s * x, p.y + y, p.z - 0.25 * o * abs(iAct.w)); n = normalize(n + vec3(-s * sin(b) * n.y, 0.0, 0.0));
  } else if (k > 2.5) {
    float d = length(p.yz - aRig.yz); p.x += iPose.z * d * d + d * 0.30 * sin(uTimeF * iLook.w + iAct.x) * (0.4 + 0.6 * sin(uTimeF * 0.31 + iAct.x * 3.0)); if (iC1.w < 0.5) p.z -= d * min(iAct.w, 0.6) * 0.8;
  } else if (k > 1.5) {
    float d = clamp((aRig.y - p.y) / aRig.y, 0.0, 1.0), ph = 6.2832 * (iAct.z + aRig.w);
    p.z += iAct.w * sin(ph) * d; p.y += iAct.w * 0.42 * max(cos(ph), 0.0) * d * d;
    float l = iLook.x / (0.54 * aRig.y); p.y = mix(p.y, aRig.y * 0.46 + (p.y - aRig.y) * 0.12, l); p.z = mix(p.z, aRig.z + (p.z - aRig.z) * 0.6 + 0.30 * d * aRig.y, l);   // couchée : pattes repliées
  } else if (k > 0.5) {
    float w = min(aRig.w, 1.0), j = max(aRig.w - 2.0, 0.0); p.y -= iPose.y * j; p.z -= 0.35 * iPose.y * iPose.y * j;   // la mâchoire du bas s'ouvre autour de sa charnière
    float a = iAct.y * w, c = cos(a), s = sin(a); vec2 q = p.yz - aRig.yz; p.yz = aRig.yz + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
    a = iPose.x * w; c = cos(a); s = sin(a); q = vec2(p.x, p.z - aRig.z); p.x = q.x * c + q.y * s; p.z = aRig.z + q.y * c - q.x * s; n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s);
  }
  if (k < 1.5 || (k > 2.5 && k < 3.5)) p.y += iAct.w * 0.10 * sin(12.566 * iAct.z) - iLook.x;
  // buste levé autour du bassin : les pattes arrière restent plantées, la queue ne descend pas dans le sol
  if (iC1.w > 0.5 && !(k > 1.5 && k < 2.5 && abs(aRig.z - iC2.w) < 0.4)) {
    float a = k > 2.5 ? clamp(iPose.w, -0.3, 0.08) : iPose.w, c = cos(a), s = sin(a); vec2 q = p.yz - vec2(iC1.w, iC2.w); p.yz = vec2(iC1.w, iC2.w) + vec2(q.x * c + q.y * s, q.y * c - q.x * s); n.yz = vec2(n.y * c + n.z * s, n.z * c - n.y * s);
  }
}
`;

// pelage réaliste : couleurs rabattues, poil irrégulier, ventre et bas des pattes plus sombres
const FUR = /* glsl */`
        c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.70) * 0.66;
        vec3 fp = vFp * vec3(9.0, 13.0, 7.0) + vFl.x; float fn = sin(fp.x + 2.1 * sin(fp.y * 0.7)) * sin(fp.z + 1.7 * sin(fp.x * 0.9 + fp.y)), fg = fract(sin(dot(floor(vFp * vec3(70.0, 45.0, 70.0)), vec3(12.99, 78.23, 37.72))) * 43758.5);
        c *= (0.93 + 0.10 * fn + 0.12 * (fg - 0.5) * smoothstep(30.0, 6.0, vViewPosition.z)) * mix(0.62, 1.0, smoothstep(0.0, 0.75, vFp.y));`;

/** Matériaux partagés : {mat, depth, time}. */
function materials(E, u) {
  const time = { value: 0 }, uni = { uTimeF: time, uSnowF: u.uSnow, uWetF: u.uWet };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: ANIME });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + RIG + 'flat varying vec3 vFa, vFb; flat varying vec3 vFl; varying vec4 vFc; varying vec3 vFp;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, faP = position; faunaRig(faP, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = faP; vFa = iC1.xyz; vFb = iC2.xyz; vFl = vec3(iAct.x, iLook.yz); vFc = aCol; vFp = position;
        if (aRig.x > 4.5) { float a = fract(uTimeF * 1.15 + aRig.y); vFc = vec4(mix(mix(vec3(1.0, 0.86, 0.42), vec3(1.0, 0.36, 0.04), smoothstep(0.05, 0.45, a)), vec3(0.30, 0.03, 0.01), smoothstep(0.55, 1.0, a)), 2.0); }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnowF, uWetF; flat varying vec3 vFa, vFb; flat varying vec3 vFl; varying vec4 vFc; varying vec3 vFp;')
      .replace('#include <map_fragment>', `{
        vec3 c = vFc.a < 0.12 || vFc.a > 1.5 ? vFc.rgb : vFc.a < 0.37 ? vFb : vFa;
        if (vFc.a > 0.75 && vFc.a < 1.5 && vFl.y > 0.0) {
          // taches : une onde irrégulière, propre à chaque bête
          vec3 q = vFp * vFl.z + vFl.x; float f = 0.5 + 0.25 * (sin(q.x * 1.7 + 1.3 * sin(q.z * 1.1)) + sin(q.z * 2.3 + 1.7 * sin(q.y * 1.3 + q.x)));
          c = mix(c, vFb, smoothstep(-0.02, 0.02, vFl.y - f));
        }
        ${ANIME ? '' : FUR}
        diffuseColor.rgb = vFc.a > 1.5 ? vec3(0.0) : c * (1.0 - 0.25 * uWetF); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vFc.a > 1.5) totalEmissiveRadiance += vFc.rgb * ${E.shared && E.shared.uExpoL ? (ANIME ? '1.5' : '1.7') + ' / uExpoL' : '700.0'};`);
  };
  m.customProgramCacheKey = () => 'animal';
  E.prepare(m, { air: true, lit: ANIME ? { flat: 'true', rim: '0.3' } : {} });
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (s) => {
    s.uniforms.uTimeF = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG)
      .replace('#include <begin_vertex>', 'vec3 transformed = position, faN = vec3(0.0, 1.0, 0.0); faunaRig(transformed, faN);');
  };
  depth.customProgramCacheKey = () => 'animal-ombre';
  return { mat: m, depth, time };
}

const STILL = [0, 0, 0, 0];
/** Lot instancié : push(matrice, bête). */
class Lot {
  constructor(group, geo, mats, cap, shadow) {
    this.cap = cap; this.n = 0;
    const g = this.geo = new THREE.BufferGeometry(), F = (k) => new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(geo.index); for (const k of ['position', 'normal', 'aRig', 'aCol']) g.setAttribute(k, geo.attributes[k]);
    this.a = { iAct: F(4), iLook: F(4), iC1: F(4), iC2: F(4), iPose: F(4) }; for (const k in this.a) g.setAttribute(k, this.a[k]);
    const m = this.mesh = new THREE.InstancedMesh(g, mats.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = mats.depth; m.castShadow = !!shadow; m.receiveShadow = !shadow; m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false;
    group.add(m);
  }
  /** pose, hip : dinosaures seulement (js/fauna-legends.js). */
  push(M, act, look, c1, c2, pose = STILL, hip = STILL) {
    if (this.n >= this.cap) return;
    const i = this.n++; M.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.a.iAct.array.set(act, i * 4); this.a.iLook.array.set(look, i * 4); const A = this.a.iC1.array, B = this.a.iC2.array; A.set(c1, i * 4); A[i * 4 + 3] = hip[0]; B.set(c2, i * 4); B[i * 4 + 3] = hip[1]; this.a.iPose.array.set(pose, i * 4);
  }
  end() {
    const m = this.mesh, n = this.n; m.count = n; m.visible = n > 0; this.n = 0;
    if (n) for (const a of [m.instanceMatrix, ...Object.values(this.a)]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); this.geo.dispose(); }
}

const _M = new THREE.Matrix4(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _P = new THREE.Vector3(), _S = new THREE.Sphere(), _F = new THREE.Frustum(), _V = new THREE.Matrix4();
const ACT = [0, 0, 0, 0], LOOK = [0, 0, 0, 0], colors = new Map();
const rgb = (hex) => { let c = colors.get(hex); if (!c) { c = new THREE.Color(hex).toArray(); colors.set(hex, c); } return c; };
/** Repère d'avant Z et de haut approché Y, à la place P et à l'échelle s. */
function frame(s) { _Z.normalize(); _X.crossVectors(_Y, _Z).normalize(); _Y.crossVectors(_Z, _X); return _M.makeBasis(_X.multiplyScalar(s), _Y.multiplyScalar(s), _Z.multiplyScalar(s)).setPosition(_P); }

export class Fauna {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, Q = this.Q = tier(world.Q, LEVELS, LIGHT), L = this.L = world.landscape, R = world.route, C = window.B3D.Landscape.COVER;
    this.C = C; this._o = {}; this._c = new THREE.Color(); this.t = 0; this.rnd = Math.random;
    const mats = this.mats = materials(E, world.atmo.u);
    this.group = new THREE.Group(); this.group.name = 'animaux'; E.scene.add(this.group);
    this.sky = new THREE.Group(); this.sky.name = 'oiseaux'; E.scene.add(this.sky);
    this.lots = {};
    // réaliste sur téléphone : pas d'ombre des bêtes, l'herbe cache leurs pieds (le nombre de programmes y est compté)
    const shade = this.shade = !!E.csm && (ANIME || world.Q.lite !== 1);
    this.lots.squirrel = { near: new Lot(this.group, faunaGeometry('squirrel'), mats, 2) };
    this.lots.bird = { near: new Lot(this.sky, faunaGeometry('bird'), mats, Q.flock + Q.soar + 4) };
    this.onStep = null; this.onCall = null;      // un pas lourd (force 0–1), un cri (espèce, force) : la caméra et le son s'en chargent (js/main.js)
    // où paître : prés, alpages et champs sans culture, hors des villages
    const zones = (L.villages || []).map((v) => [v.i0 * R.spacing - 30, v.i1 * R.spacing + 30]);
    const winter = world.snowBase > 0.3 ? 0.25 : 1;
    const plan = {
      s0: R.sStart + 60, s1: R.sEnd - 40, seed: world.seed, k: Q.k * winter, south: L.bio.south, half: (s) => world.halfAt(s), alt: (s) => R.y[Math.min(R.n - 1, Math.max(0, Math.round(s / R.spacing)))] + (R.altOffset || 0),
      at: (s, lat) => { const p = world.path.sample(s, this._q || (this._q = {})); return zones.some((z) => s > z[0] && s < z[1]) ? { x: NaN, z: NaN } : { x: p.x + p.rx * lat, z: p.z + p.rz * lat }; },
      meadow: (x, z) => this._meadow(x, z), height: (x, z) => L.heightAt(x, z),
      place: (x, z, s) => this._place(x, z, s), fits: (kind, x, z) => { if (this._built(x, z)) return false; const q = this._meadow(x, z, SPECIES[kind]); return q >= 0 && q < SPECIES[kind].steep; },
    };
    this.farms = zones; this.herds = planHerds(plan);
    const W = planWild(plan, this.herds); for (const h of W.wild) h.wild = true;
    this.herds.push(...W.wild, ...this._ponds());
    this.legends = W.legends; let on = true; try { on = localStorage.getItem(LEGENDS) !== '0'; } catch (e) { /* stockage indisponible */ }
    this.creatures = on; this.near = 0; this.dragon = null;
    this.squirrel = null; this.nextSquirrel = 6; this.nextEscort = 14; this.escort = null; this.flockAt = -1; this.centre = new THREE.Vector3();
    const r = this.rnd;
    this.flock = Array.from({ length: Q.flock }, () => ({ r: 42 + 26 * r(), a: 0.9 * r(), y: 12 * r(), w: 0.16 + 0.012 * r(), f: 2.6 + 1.2 * r(), s: 1.5 + 0.3 * r(), k: r() * 20 }));
    this.soar = Array.from({ length: Q.soar }, (_, i) => ({ r: 34 + 34 * r(), a: r() * TAU, y: 46 + 18 * r() + 8 * i, w: (r() < 0.5 ? -1 : 1) * (0.16 + 0.08 * r()), s: 3.4 + 0.8 * r(), k: r() * 20 }));
  }

  /** Lots d'une espèce, faits à sa première apparition. */
  _lots(k) {
    let T = this.lots[k]; if (T) return T;
    const S = SPECIES[k], n = Math.min(this.Q.cap, Math.max(8, 3 * S.n[1])), far = faunaGeometry(k, false), E = this.engine, m = this.mats;
    T = this.lots[k] = { near: new Lot(this.group, faunaGeometry(k, true), m, Math.min(n, 32)), far: new Lot(this.group, far, m, n), shade: (this.shade ? E.csm.groups : []).map((g) => new Lot(g, far, m, Math.min(n, 32), true)) };
    return T;
  }

  /** Créatures fantastiques : montrées ou non (réglage gardé dans le navigateur). */
  setCreatures(on) { this.creatures = on; try { localStorage.setItem(LEGENDS, on ? '1' : '0'); } catch (e) { /* stockage indisponible */ } }

  /** Nature d'un lieu, pour choisir l'animal qui y vit. */
  _place(x, z, s) {
    const L = this.L, C = this.C, o = this._o, cov = (a, b) => { L.sample(a, b, o); L.cover(a, b, o, 0.1, this._c); return o.cover; };
    const c = cov(x, z), h = o.h, wet = (o.dr < 1e8 && o.dr - o.rw < 26) || (o.lakeRn > 1 && o.lakeRn < 1.6); if (o.under || c === C.BED || c === C.SNOW || this._built(x, z)) return null;
    const slope = Math.hypot(L.heightAt(x + 3, z) - h, L.heightAt(x, z + 3) - h) / 3; let woods = c === C.FOREST;
    for (let k = 0; k < 4 && !woods; k++) woods = cov(x + 16 * Math.cos(k * 1.571 + 0.5), z + 16 * Math.sin(k * 1.571 + 0.5)) === C.FOREST;
    const farm = this.farms.some((f) => s > f[0] - 190 && s < f[1] + 190);
    return { alt: h + (this.world.route.altOffset || 0), slope, woods, dense: c === C.FOREST, rock: c === C.ROCK, wet, farm };
  }

  // une ferme, un hangar : on ne broute pas dedans
  _built(x, z) { const D = this.world.roadside && this.world.roadside.decor; return !!D && !!(this.L.real && this.L.real.batiAt(x, z, 4)) || !!D && D.site.boxes.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 5); }

  // canards posés sur les lacs que l'on voit de la route
  _ponds() {
    const L = this.L, R = this.world.route, out = [];
    for (const lk of L.lakes || []) {
      const q = R.nearest(lk.x, lk.z, lk.r * 1.5 + 38, {}); if (q.i < 0) continue;
      const dx = R.x[q.i] - lk.x, dz = R.z[q.i] - lk.z, d = Math.hypot(dx, dz) || 1, k = 0.72 * lk.r / d, a = Math.abs(Math.sin(lk.x * 12.9 + lk.z * 78.2) * 43758.5) % 1;
      out.push({ s: q.i * R.spacing, x: lk.x + dx * k, z: lk.z + dz * k, kind: a < 0.7 ? 'duck' : 'goose', n: 4 + Math.floor(a * 6), r: Math.min(9, lk.r * 0.24), seed: Math.floor(a * 1e6), swim: lk.level });
    }
    return out;
  }

  /** Pente du sol en (x, z) si une bête de l'espèce S (défaut : un troupeau) peut s'y tenir, −1 sinon. */
  _meadow(x, z, S) {
    if (!Number.isFinite(x)) return -1;
    const L = this.L, C = this.C, o = this._o; L.sample(x, z, o);
    const h = o.h, slope = Math.hypot(L.heightAt(x + 2, z) - h, L.heightAt(x, z + 2) - h) / 2; L.cover(x, z, o, slope, this._c);
    const c = o.cover, ok = c === C.MEADOW || c === C.ALPINE || (c === C.FIELD && (o.stripe & 7) < 2) || (S && (c === C.HEATH || c === C.GARRIGUE || c === C.WETLAND || (S.woods && c === C.FOREST) || (S.rock && (c === C.ROCK || c === C.FOREST))));
    return ok && !o.under && roadDistance(this, x, z) > L.roadHalf + ((S && S.clear) || 6.4) ? slope : -1;
  }
  get landscape() { return this.L; }

  _ground(x, z) { return this.world.terrain.heightAt(x, z); }

  /** Pente du sol affiché : les talus de la route ne sont creusés que dans le relief fin. */
  _slope(x, z) {
    const a = this._ground(x + 1, z), b = this._ground(x - 1, z), c = this._ground(x, z + 1), d = this._ground(x, z - 1);
    return a === null || b === null || c === null || d === null ? 0 : Math.hypot(a - b, c - d) / 2;
  }

  /** Une bête du pré : repère posé sur la pente, lot et ombre. */
  _beast(m, d) {
    const S = SPECIES[m.kind], fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), e = m.giant ? 3 : 0.6 * m.size;
    if (m.gone) return;
    if (m.y === undefined || m.moved || !m.fine) {
      const y0 = this._ground(m.x, m.z), a = this._ground(m.x + fx * e, m.z + fz * e), b = this._ground(m.x - fx * e, m.z - fz * e); if (y0 === null || a === null || b === null) return;
      m.y = m.herd.swim ? m.herd.swim - 0.17 * m.size : m.giant && m.y !== undefined ? m.y + ((y0 + a + b) / 3 - 0.05 - m.y) * 0.25 : (y0 + a + b) / 3 - 0.02; m.pitch = m.herd.swim ? 0 : (a - b) / (2 * e); m.moved = false; m.fine = !!this.world.terrain.fineTile(m.x, m.z);
      if (m.fine && !m.seat && !m.herd.swim && !m.giant) { m.seat = true; if (this._slope(m.x, m.z) > 1.3 * S.steep) { m.gone = true; return; } }      // le relief fin vient d'arriver : ce n'était pas un pré mais un talus
    }
    // un bond par pas (kangourou) ; une bête à l'eau se balance
    const leap = S.hop ? hopOf(m) : null, hop = leap ? leap.up : m.herd.swim ? 0.015 * Math.sin(this.t * 1.7 + m.seed) : 0, big = S.legend ? S.leg * 1.4 : 0.8;
    _P.set(m.x, m.y + hop, m.z); _S.center.set(m.x, m.y + big, m.z); _S.radius = S.legend ? S.leg * 3.4 : 2.2;
    const see = _F.intersectsSphere(_S), csm = this.engine.csm, sun = this.shade && d < this.Q.shade ? csm.mask(m.x, m.y + big, m.z, S.legend ? S.leg * 1.6 : 1.4, 1.5) : 0;
    if (!see && !sun) return;
    _Z.set(fx, m.pitch + (leap ? leap.lean : 0), fz); _Y.set(0, 1, 0); frame(m.size);
    // elle mâche, la tête va et vient dans l'herbe
    ACT[0] = m.seed; ACT[1] = m.head + 0.22 * m.lie + (m.state === 'graze' ? 0.05 * Math.sin(this.t * 2.1 + m.seed * 5) : 0.03 * Math.sin(this.t * 0.8 + m.seed)); ACT[2] = m.phase; ACT[3] = m.gait;
    LOOK[0] = m.lie * 0.54 * S.leg; LOOK[1] = m.coat[2]; LOOK[2] = m.kind === 'cow' ? 2.4 : 4.2; LOOK[3] = m.kind === 'cow' || m.kind === 'horse' || m.kind === 'unicorn' ? 2.2 : S.legend ? 1.1 : 5; if (S.giant) { LOOK[2] = 0.6; LOOK[3] = m.kind === 'trex' ? 1.3 + 0.12 * m.v : 0.8; }
    const T = this._lots(m.kind), c1 = rgb(m.coat[0]), c2 = rgb(m.coat[1]);
    const hip = m.giant ? GIANTS[m.kind].hip : undefined;
    if (see) (d < this.Q.near * (m.giant ? 2.2 : 1) && T.near.n < T.near.cap ? T.near : T.far).push(_M, ACT, LOOK, c1, c2, m.pose, hip);
    for (let b = sun, k = 0; b; b >>= 1, k++) if (b & 1 && T.shade[k]) T.shade[k].push(_M, ACT, LOOK, c1, c2, m.pose, hip);
  }

  _herds(dt, cam, me) {
    const far = this.Q.far, race = { d: 0, yaw: 0, x: 0, z: 0, v: me ? me.v || 0 : 0 }, q = me && this.world.path.sample(me.s, this._q);
    const mx = q ? q.x : cam.x, mz = q ? q.z : cam.z; race.x = mx; race.z = mz; if (q) race.yaw = Math.atan2(q.tx, q.tz);
    let close = 45; this.seen = null;          // le troupeau que l'on a sous les yeux (js/commentary.js)
    for (const L of [this.herds, this.creatures ? this.legends : []]) for (const h of L) {
      if (h.kind === 'dragon') continue;
      const d = Math.hypot(h.x - cam.x, h.z - cam.z) - h.r;
      if (d < close && !SPECIES[h.kind].legend) { close = d; this.seen = h.kind; }
      if (d > far + 40) { h.list = null; continue; }
      if (d > far) continue;
      if (SPECIES[h.kind].giant) { this._giants(h, dt, cam, me); continue; }
      const S = SPECIES[h.kind], steep = S.steep, own = S.woods || S.rock || S.clear || h.wild ? S : null;
      const ok = h.swim ? (x, z) => { this.L.sample(x, z, this._o); return this._o.under && this._o.lakeRn < 0.93; } : (x, z) => { const q = this._meadow(x, z, own); return q >= 0 && q < steep && this._slope(x, z) < 1.15 * steep; };
      if (!h.list) { if (this._made) continue; this._made = true; let a = h.seed; h.list = members(h, ok, () => { a = (a + 1) >>> 0; const s = Math.sin(a * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); }); }      // un troupeau par image au plus
      for (const m of h.list) {
        const dc = Math.hypot(m.x - cam.x, m.z - cam.z);
        if (dc < this.Q.live) { race.d = Math.hypot(m.x - mx, m.z - mz); const p0 = m.phase; live(m, dt, race, ok, this.rnd); if (S.legend) this._heavy(m, S, p0, dc); }
        this._beast(m, dc);
      }
    }
    this._made = false;
  }

  /** Peut-on y poser un dinosaure ? Il piétine champs et prés, pas la forêt, l'eau ni les maisons ; il ne monte sur la route que pour la traverser. */
  _giantAt(x, z, cross) {
    const L = this.L, C = this.C, o = this._o; if (!Number.isFinite(x) || (!cross && roadDistance(this, x, z) < L.roadHalf + 1.5) || this._built(x, z)) return false;
    L.sample(x, z, o); if (o.under) return false;
    const h = o.h, slope = Math.hypot(L.heightAt(x + 3, z) - h, L.heightAt(x, z + 3) - h) / 3; L.cover(x, z, o, slope, this._c);
    return o.cover !== C.FOREST && o.cover !== C.BED && slope < 0.5;
  }

  /** Les dinosaures d'un lieu (js/fauna-legends.js) : du repère de la route à celui du monde. */
  _giants(h, dt, cam, me) {
    const S = SPECIES[h.kind], W = this.world, P = W.path, B = this._race || (this._race = { s: -1e9, v: 0, riders: [] });
    if (!h.list) { let a = h.seed; h.list = pack(h, S, () => { a = (a + 1) >>> 0; const s = Math.sin(a * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); }); }
    const env = this._env || (this._env = { half: (s) => W.halfAt(s), free: (s, lat, cross) => { const q = P.sample(s, this._q); return this._giantAt(q.x + q.rx * lat, q.z + q.rz * lat, cross); } });
    for (const m of h.list) {
      const p0 = m.phase; roam(m, S, dt, B, env, this.rnd);
      const q = P.sample(m.s, this._q), c = Math.cos(m.a), s = -m.side * Math.sin(m.a), l = m.side * m.lat, dx = q.tx * c + q.rx * s, dz = q.tz * c + q.rz * s;
      m.x = q.x + q.rx * l; m.z = q.z + q.rz * l; m.yaw = Math.atan2(dx, dz);
      const dc = Math.hypot(m.x - cam.x, m.z - cam.z), turn = -m.side * Math.sign(q.rx * q.tz - q.rz * q.tx), look = m.pose[0];
      m.pose[0] = look * turn; this._heavy(m, S, p0, dc); this._beast(m, dc); m.pose[0] = look;
    }
  }

  /** La course vue du bord de la route : où elle en est et à quelle vitesse elle défile (le temps peut être accéléré). */
  _pace(dt, me, list) {
    const B = this._race || (this._race = { s: -1e9, v: 0, riders: [] }); if (!me) { B.s = -1e9; B.v = 0; B.riders = []; return; }
    const v = (me.s - B.s) / Math.max(1e-3, dt); B.v = v < -1 || v > 150 ? me.v || 0 : B.v + (Math.max(0, v) - B.v) * Math.min(1, dt * 3); B.s = me.s;
    const k = me.v > 1 ? Math.max(1, B.v / me.v) : 1; B.riders = (list || []).filter((r) => r.kind !== 'ghost').map((r) => ({ s: r.s, v: (r.v || 0) * k }));
  }

  // un pas de géant : le sol tremble, la poussière se lève ; le cri quand la course arrive
  _heavy(m, S, p0, d) {
    if (m.call) { const what = m.call; m.call = ''; if (this.onCall) this.onCall(m.kind, Math.max(0.1, 1 - d / 140), what); }
    if (m.thud) { m.thud = 0; const f = Math.max(0, 1 - d / 110); if (f > 0) this._stomp(m, f, 14, 9); }
    if (S.leg < 2 || m.v < 0.4 || Math.floor(p0 * 2) === Math.floor(m.phase * 2)) return;
    const f = Math.max(0, 1 - d / 90) * (m.kind === 'trex' ? 1 : 0.7); if (f > 0) this._stomp(m, f, 9, 7);
  }
  _stomp(m, f, n, size) {
    if (this.onStep) this.onStep(f);
    const V = this.world.vfx, o = this._dust || (this._dust = { n: 7, taille: 5, a: 1 }); o.n = n; o.taille = size; if (V && m.y !== undefined) V.burst('choc', { x: m.x, y: m.y + 0.15, z: m.z }, o);
  }

  /* ---------- dragon ---------- */

  _dragon(dt, me) {
    const L = this.creatures && me ? this.legends.find((h) => h.kind === 'dragon' && me.s > h.s - 280 && me.s < h.s + 260) : null;
    let D = this.dragon;
    if (!D) { if (!L) return; D = this.dragon = { L, t: (L.seed % 90) / 10, near: 0, x: NaN, y: 0, z: 0, coat: L.seed % 3 }; }
    // il se tient à 90 m devant la course, d'un côté puis de l'autre
    const p = this.world.path.sample(me.s + 88, this._q), k0 = D.x === D.x && Math.hypot(p.x - D.x, p.z - D.z) < 120 ? 1 - Math.exp(-dt * 1.5) : 1; D.x = k0 === 1 ? p.x : D.x + (p.x - D.x) * k0; D.y = k0 === 1 ? p.y : D.y + (p.y - D.y) * k0; D.z = k0 === 1 ? p.z : D.z + (p.z - D.z) * k0;
    D.near = Math.max(0, Math.min(1, D.near + (D.L === L ? dt / 7 : -dt / 6))); D.t += dt; if (D.near <= 0 && D.L !== L) { this.dragon = null; return; }
    const e = D.near * D.near * (3 - 2 * D.near), a = dragonFly(D.t, e), b = dragonFly(D.t + 0.25, e), c = dragonFly(D.t - 0.4, e);
    if (!this.lots.dragon) { this.lots.dragon = { near: new Lot(this.sky, faunaGeometry('dragon'), this.mats, 1), shade: (this.shade ? this.engine.csm.groups : []).map((g) => new Lot(g, faunaGeometry('dragon', false), this.mats, 1, true)) }; this.lots.fire = { near: new Lot(this.sky, faunaGeometry('fire', !this.world.Q.lite), this.mats, 1) }; }
    // penché dans le virage ; il bat des ailes par séries, puis plane
    const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, bend = (vx * (a.z - c.z) - vz * (a.x - c.x)) / (vx * vx + vz * vz + 1e-6), bank = Math.max(-0.7, Math.min(0.7, bend * 6));
    _P.set(D.x + a.x, D.y + a.y, D.z + a.z); _Z.set(vx, vy, vz).normalize(); _Y.set(-_Z.z * bank, 1, _Z.x * bank);
    const beat = 0.35 + 0.65 * Math.max(0, Math.min(1, 0.5 + Math.sin(D.t * 0.55))), w = D.t * 4.6, cam = this.engine.camera.position, d = _P.distanceTo(cam), k = [['#8e1f1c', '#d9772b'], ['#2c5a3c', '#a8b04a'], ['#3a3550', '#8a4fb0']][D.coat], c1 = rgb(k[0]), c2 = rgb(k[1]);
    const px = _P.x, py = _P.y, pz = _P.z; frame(DRAGON);
    ACT[0] = 2; ACT[1] = 0.10 + 0.55 * beat * Math.sin(w); ACT[2] = 0; ACT[3] = -0.5 * beat * Math.cos(w); LOOK[0] = 0; LOOK[1] = 0; LOOK[2] = 1; LOOK[3] = 1.6;
    // l'angle de la tête et celui de l'aile partagent iAct.y : le cou accompagne le battement
    this.lots.dragon.near.push(_M, ACT, LOOK, c1, c2);
    const sun = this.shade ? this.engine.csm.mask(px, py, pz, DRAGON * 0.6, 2) : 0; for (let b = sun, i = 0; b; b >>= 1, i++) if (b & 1 && this.lots.dragon.shade[i]) this.lots.dragon.shade[i].push(_M, ACT, LOOK, c1, c2);
    if (a.roar && !D.roar && D.near > 0.9 && this.onCall) this.onCall('dragon', Math.max(0.12, 1 - d / 130)); D.roar = a.roar;
    if (a.fire > 0 && a.out < 1) {
      // le jet part de la gueule, là où la tête l'emmène, et plonge un peu
      const h = ACT[1], y = 0.02 + 0.045 * Math.cos(h) - 0.33 * Math.sin(h), z = 0.16 + 0.045 * Math.sin(h) + 0.33 * Math.cos(h), e = _M.elements;
      _P.set(px + e[4] * y + e[8] * z, py + e[5] * y + e[9] * z, pz + e[6] * y + e[10] * z); _Z.set(e[8], e[9], e[10]).normalize(); _Z.y -= 0.35; _Y.set(0, 1, 0); frame(2);
      ACT[0] = 0; ACT[1] = 1; ACT[2] = a.fire; ACT[3] = a.out; this.lots.fire.near.push(_M, ACT, LOOK, c1, c2);
    }
  }

  /* ---------- écureuils ---------- */

  // un tronc nu à portée de vue devant la course, à 4 à 15 m de l'axe
  _trunk(me) {
    const V = this.world.veg; if (!V || !me) return null;
    const p = this.world.path.sample(me.s + 24 + 30 * this.rnd(), this._q), pool = []; const px = p.x, pz = p.z;
    for (const t of V.tiles.values()) if (t.level < 2) for (const c of t.cells) {
      if (Math.hypot(c.x - px, c.z - pz) > 42) continue;
      for (let i = c.a; i < c.b && pool.length < 60; i++) {
        const D = t.data, o = i * 13, m = V.list[D[o + 5]], s = D[o + 3]; if (!m.o || m.height * s < 8 || m.o.gen === 'willow' || m.o.base * m.height * s < 3) continue;      // un tronc nu : dans un sapin, on ne le verrait pas
        const rd = roadDistance(this, D[o], D[o + 2]); if (rd > 3.5 && rd < 17 && Math.hypot(D[o] - px, D[o + 2] - pz) < 30) pool.push([D[o], D[o + 1], D[o + 2], ((m.o.gen === 'conifer' ? 0.0125 : 0.0155 * (m.o.stout || 1)) * m.height + 0.035) * s, m.height * s]);
      }
    }
    if (!pool.length) return null;
    const T = pool[Math.floor(this.rnd() * pool.length)], dx = px - T[0], dz = pz - T[2];
    return { x: T[0], y: T[1], z: T[2], r: T[3], up: Math.min(6.5, T[4] * 0.42), a: Math.atan2(dx, dz) + (this.rnd() - 0.5) * 1.2, t: 0, from: 3 + 3 * this.rnd(), coat: this.rnd() < 0.7 ? '#a4481c' : '#4a3128' };
  }

  _squirrels(dt, me, calm) {
    let q = this.squirrel;
    if (!q) { this.nextSquirrel -= dt; if (this.nextSquirrel > 0 || !calm) return; q = this.squirrel = this._trunk(me); this.nextSquirrel = q ? 14 + 22 * this.rnd() : 3; if (!q) return; }
    q.t += dt;
    const sx = Math.sin(q.a), cz = Math.cos(q.a), run = q.from / 2.6, s = 1.5; let move = 1;
    if (q.t < run) {
      // au sol, par bonds, vers le tronc
      const d = q.r + q.from * (1 - q.t / run), x = q.x + sx * d, z = q.z + cz * d, y = this._ground(x, z); if (y === null) { this.squirrel = null; return; }
      _P.set(x, y + 0.10 * Math.abs(Math.sin(q.t * 11)), z); _Z.set(-sx, 0, -cz); _Y.set(0, 1, 0);
    } else {
      const c = climb(q.t - run, q.up), a = q.a + c.turn; if (c.done) { this.squirrel = null; return; }
      move = c.move; const r = q.r * (1 - 0.06 * c.y), nx = Math.sin(a), nz = Math.cos(a);
      _P.set(q.x + nx * r, q.y + 0.12 + c.y, q.z + nz * r); _Z.set(nz * 0.34, 1, -nx * 0.34); _Y.set(nx, 0, nz);
    }
    frame(s);
    ACT[0] = 3; ACT[1] = move ? 0 : -0.35 + 0.25 * Math.sin(this.t * 3); ACT[2] = (this.t * 3.4) % 1; ACT[3] = move ? 0.07 : 0; LOOK[0] = 0; LOOK[1] = 0; LOOK[2] = 1; LOOK[3] = move ? 0 : 7;
    const c = rgb(q.coat); this.lots.squirrel.near.push(_M, ACT, LOOK, c, c);
  }

  /* ---------- oiseaux ---------- */

  // place P, avant Z, haut Y déjà posés ; flap : angle de l'aile, late : retard de la main
  _bird(size, flap, late, coat, belly) {
    frame(size); ACT[0] = 0; ACT[1] = flap; ACT[2] = 0; ACT[3] = late; LOOK[0] = LOOK[1] = 0; LOOK[2] = 1; LOOK[3] = 0;
    this.lots.bird.near.push(_M, ACT, LOOK, rgb(coat), rgb(belly || coat));
  }

  _birds(dt, me) {
    const P = this.world.path, t = this.t, s = me ? me.s : 0, C = this.centre;
    // les vols tournent au-dessus d'un point du parcours, à 190 m devant (un peu plus grands que nature : on les voit de loin) ; ils se replacent quand on l'a dépassé
    if (this.flockAt < 0 || s > this.flockAt + 150 || s < this.flockAt - 900) {
      this.flockAt = s + 190; this.flockT = 0; const q = P.sample(this.flockAt, this._q), sd = (Math.floor(this.flockAt / 97) % 2) * 2 - 1; C.set(q.x + q.rx * sd * 55, q.y, q.z + q.rz * sd * 55);
    }
    this.flockT += dt; const grow = Math.min(1, this.flockT / 4);
    for (const b of this.flock) {
      const a = b.a + t * b.w, r = b.r * (1 + 0.15 * Math.sin(t * 0.13 + b.a * 5)), on = Math.max(0, Math.min(1, (Math.sin(t * 0.7 + b.k) + 0.1) / 0.4));
      _P.set(C.x + Math.cos(a) * r, C.y + 40 + b.y + 4 * Math.sin(t * 0.21 + b.k), C.z + Math.sin(a) * r * 0.75); _Z.set(-Math.sin(a), 0.04, Math.cos(a) * 0.75); _Y.set(-Math.cos(a) * 0.35, 1, -Math.sin(a) * 0.35);
      const w = t * b.f * TAU + b.k; this._bird(b.s * grow, 0.15 + 0.75 * on * Math.sin(w), -on * Math.cos(w), '#17171c');
    }
    for (const b of this.soar) {
      const a = b.a + t * b.w, sg = Math.sign(b.w), beat = Math.sin(t * 0.23 + b.k) > 0.93 ? Math.sin(t * 9) * 0.45 : 0;
      _P.set(C.x + Math.cos(a) * b.r * 1.6, C.y + b.y + 5 * Math.sin(t * 0.11 + b.k), C.z + Math.sin(a) * b.r * 1.6); _Z.set(-Math.sin(a) * sg, 0.03, Math.cos(a) * sg); _Y.set(-Math.cos(a) * 0.45, 1, -Math.sin(a) * 0.45);
      this._bird(b.s * grow, 0.16 + beat, 0.15, '#4a3322');
    }
    // passereaux de passage, ou un faucon
    let e = this.escort;
    if (!e) { this.nextEscort -= dt; if (this.nextEscort > 0 || !me || !(me.v > 3)) return; this.nextEscort = 20 + 30 * this.rnd(); const big = this.rnd() < 0.25; e = this.escort = { big, t: 0, T: 12 + 7 * this.rnd(), side: this.rnd() < 0.5 ? -1 : 1, n: big ? 1 : 2 + Math.floor(4 * this.rnd()), coat: big ? '#7a4a28' : ['#1f6fd0', '#e8b514', '#8a5a3a', '#26334f'][Math.floor(4 * this.rnd())] }; }
    e.t += dt; if (e.t > e.T) { this.escort = null; return; }
    for (let i = 0; i < e.n; i++) {
      const at = (q) => { const o = escort(q, e.T, e.side), p = P.sample(me.s + o.ds - i * 1.6, this._q), l = o.lat * (e.big ? 1.4 : 1) + e.side * (i % 3) * 0.9; return [p.x + p.rx * l, p.y + o.up + (e.big ? 1.2 : 0.35 * i), p.z + p.rz * l, p.tx, p.tz]; };
      const u = e.t - i * 0.25, a = at(u), b = at(u + 0.1), v = me.v || 8;
      _P.set(a[0], a[1], a[2]); _Z.set(b[0] - a[0] + a[3] * v * 0.1, b[1] - a[1], b[2] - a[2] + a[4] * v * 0.1); _Y.set(0, 1, 0);
      // vol par bonds : une volée de battements, puis les ailes fermées un instant
      const on = Math.sin(t * 2.6 + i * 1.9) > -0.45 ? 1 : 0.15, w = t * (e.big ? 24 : 52) + i * 2; this._bird(e.big ? 1.0 : 0.5, 0.2 + 0.9 * on * Math.sin(w), -on * Math.cos(w), e.coat, '#e6dccb');
    }
  }

  update(dt, camera) {
    this.t += dt; this.mats.time.value = this.t;
    const W = this.world, A = W.atmo, wx = A.state, L = W.riders && W.riders.list, me = (L && L.find((z) => z.id === W.riders.meId)) || (L && L[0]) || null, night = A.u.uNight.value > 0.55, bad = wx === 'pluie' || wx === 'orage' || wx === 'neige';
    _F.setFromProjectionMatrix(_V.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this._pace(dt, me, L); this._herds(dt, camera.position, me);
    this._squirrels(dt, me, !night && !bad && W.snowBase < 0.3);
    if (!night && !bad) this._birds(dt, me);
    this._dragon(dt, me);
    for (const k in this.lots) { const T = this.lots[k]; T.near.end(); if (T.far) T.far.end(); if (T.shade) for (const l of T.shade) l.end(); }
  }

  dispose() {
    for (const k in this.lots) { const T = this.lots[k]; for (const l of [T.near, T.far, ...(T.shade || [])]) if (l) l.dispose(); }
    this.mats.mat.dispose(); this.mats.depth.dispose(); this.group.removeFromParent(); this.sky.removeFromParent();
  }
}
