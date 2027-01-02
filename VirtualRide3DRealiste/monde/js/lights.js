/* Virtual Ride 3D Réaliste — lumières locales : autant de lampes que voulu dans le monde, en unités physiques (js/lights-units.js),
   réparties par blocs de la vue (js/lights-cluster.js) et évaluées par tous les matériaux éclairés (extension `direct`). La nuit
   seulement : de jour, le shader saute tout en un test.
     const l = world.lights.add({ type: 'spot', position, direction, kelvin: 3000, lumens: 1200, angle: 0.5, ies: 'projecteur', gobo: 'phare' });
     l.position.set(x, y, z);  l.on = 0.5;  l.set({ lumens: 800 });  l.remove();
   type : 'point' (éclaire tout autour), 'spot' (cône de demi-angle `angle`, bord adouci sur `soft`), 'rect' (panneau width × height, lumière
   d'un seul côté) ; color (RVB linéaire) ou kelvin ; lumens : flux total ; radius : taille de la source (m : adoucit le voisinage immédiat) ;
   range : portée maximale (m ; sinon calculée) ; ies : profil d'intensité autour de `direction` ; gobo : masque projeté (spots), orienté
   par `up` ; on : 0 à 1 ; gi : false pour ne pas éclairer les sondes d'illumination globale (js/gi.js).
   Panneaux : diffus exact (facteur de forme du polygone, la partie sans table de la méthode LTC), brillance par point représentatif.
   Données : 2 textures seulement. tLt (RGBA32F, 256 × 40) : 4 lignes de lumières, 1 de profils IES, 32 de masques ; tLc (RGBA32UI) : blocs. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { animeLamps } from './anime.js';
import { iesTable, goboTable, solidAngle, kelvin, luxPerUnit, IES_NAMES, GOBO_NAMES, IES_N, GOBO_N } from './lights-units.js';
import { Clusters, TILES_X, TILES_Y, SLICES, PER_CLUSTER, Z_NEAR, Z_FAR, Z_SCALE } from './lights-cluster.js';
import { Sources } from './lights-sources.js';
import { tier } from './quality.js';

const MAX = 255, W = 256, H = 40, ROW_IES = 4, ROW_GOBO = 8;
/** Lumières par bloc et lumières visibles au plus, par niveau de qualité. */
const SETTINGS = [{ per: 6, max: 96 }, { per: 12, max: 200 }, { per: PER_CLUSTER, max: MAX }];
const LIGHT = [{ per: 3, max: 24 }, { per: 5, max: 64 }], PAINTED = [{ per: 6, max: 96 }, { per: 12, max: 200 }];   // PAINTED : style animé, Haute et Ultra
const TYPES = { point: 0, spot: 1, rect: 2 };
const E_MIN = 0.012;   // éclairement (unités de scène) en dessous duquel une lumière est négligée

const PARS = /* glsl */`
uniform highp sampler2D tLt;
uniform highp usampler2D tLc;
uniform float uLtN;
uniform vec2 uLtRes;
#ifdef MULTIVIEW
// casque, deux yeux d'un coup (js/multiview.js) : les tuiles sont celles de la tête, pas de l'œil
uniform vec4 uLtP;
vec2 ltUv(vec3 p) { return (uLtP.xy * p.xy / max(-p.z, 1e-3) - uLtP.zw) * 0.5 + 0.5; }
#else
vec2 ltUv(vec3 p) { return gl_FragCoord.xy / uLtRes; }
#endif
uniform vec3 uLtCam;
vec4 ltTexel(int i, int row) { return texelFetch(tLt, ivec2(i, row), 0); }
float ltIes(float ca, int k) {
  float x = acos(clamp(ca, -1.0, 1.0)) * 0.31830989 * ${(IES_N - 1).toFixed(1)}, i = min(floor(x), ${(IES_N - 2).toFixed(1)});
  return mix(ltTexel(int(i), ${ROW_IES}), ltTexel(int(i) + 1, ${ROW_IES}), x - i)[k];
}
float ltGobo(vec2 p, int k) {
  vec2 q = clamp((p * 0.5 + 0.5) * ${GOBO_N.toFixed(1)} - 0.5, vec2(0.0), vec2(${(GOBO_N - 1.001).toFixed(3)})); ivec2 i = ivec2(q); vec2 f = q - vec2(i);
  vec4 a = mix(ltTexel(i.x, ${ROW_GOBO} + i.y), ltTexel(i.x + 1, ${ROW_GOBO} + i.y), f.x), b = mix(ltTexel(i.x, ${ROW_GOBO + 1} + i.y), ltTexel(i.x + 1, ${ROW_GOBO + 1} + i.y), f.x);
  return mix(a, b, f.y)[k];
}
// lampe ponctuelle ou spot : facteur à appliquer à l'intensité dans l'axe (cd → éclairement) ; ld : direction de la lampe
float ltPoint(vec4 A, vec4 B, int id, vec3 P, out vec3 ld) {
  vec3 v = A.xyz - P; float d2 = dot(v, v), r2 = B.w * B.w;
  ld = v * inversesqrt(max(d2, 1e-6));
  if (d2 > r2) return 0.0;
  vec4 C = ltTexel(id, 2), D = ltTexel(id, 3);
  float w = 1.0 - d2 * d2 / (r2 * r2), ca = dot(-ld, C.xyz);
  float I = w * w / max(d2, D.w * D.w);
  if (A.w > 0.5) I *= smoothstep(D.x, D.y, ca);
  if (I <= 0.0) return 0.0;
  int code = int(D.z + 0.5), ies = code & 7, gobo = code >> 3;
  if (ies > 0) I *= ltIes(ca, ies - 1);
  if (gobo > 0) {
    // repère du masque : haut du monde (ou nord si la lampe est verticale), tourné de C.w
    vec3 up = viewMatrix[1].xyz; if (abs(dot(up, C.xyz)) > 0.985) up = viewMatrix[2].xyz;
    vec3 U = normalize(up - C.xyz * dot(up, C.xyz)), T = cross(C.xyz, U);
    float s = sin(C.w), c = cos(C.w); vec3 U2 = U * c + T * s, T2 = T * c - U * s;
    float k = sqrt(max(1.0 - D.x * D.x, 1e-6)) / max(D.x, 1e-3) * max(ca, 1e-3);
    I *= ltGobo(vec2(dot(-ld, T2), dot(-ld, U2)) / k, gobo - 1);
  }
  return I;
}
`;

const DIRECT = /* glsl */`
#ifdef RE_Direct
if (uLtN > 0.5 && dot(cameraPosition - uLtCam, cameraPosition - uLtCam) < 0.01) {
  int ltS = int(log2(max(vViewPosition.z, ${Z_NEAR.toFixed(1)}) / ${Z_NEAR.toFixed(1)}) * ${Z_SCALE.toFixed(6)});
  if (ltS < ${SLICES}) {
    ivec2 ltT = clamp(ivec2(ltUv(-vViewPosition) * vec2(${TILES_X}.0, ${TILES_Y}.0)), ivec2(0), ivec2(${TILES_X - 1}, ${TILES_Y - 1}));
    uvec4 ltL = texelFetch(tLc, ivec2(ltT.y * ${TILES_X} + ltT.x, ltS), 0);
    IncidentLight lt; lt.visible = true;
    for (int k = 0; k < ${PER_CLUSTER}; k++) {
      int id = int((ltL[k >> 2] >> uint(8 * (k & 3))) & 255u) - 1;
      if (id < 0) break;
      vec4 A = ltTexel(id, 0), B = ltTexel(id, 1);
      if (A.w < 1.5) {
        float I = ltPoint(A, B, id, geometryPosition, lt.direction);
        if (I <= 0.0) continue;
        lt.color = B.rgb * I;
        RE_Direct(lt, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      } else {
        // panneau lumineux : A centre, U et V demi-côtés ; B luminance
        vec3 U = ltTexel(id, 2).xyz, V = ltTexel(id, 3).xyz, nl = normalize(cross(U, V)), v = geometryPosition - A.xyz;
        float d2 = dot(v, v), w = max(1.0 - d2 / (B.w * B.w), 0.0);
        if (dot(v, nl) <= 0.0 || w <= 0.0) continue;
        vec3 rc[4]; rc[0] = A.xyz + U - V; rc[1] = A.xyz - U - V; rc[2] = A.xyz - U + V; rc[3] = A.xyz + U + V;
        vec3 c0 = normalize(rc[0] - geometryPosition), c1 = normalize(rc[1] - geometryPosition), c2 = normalize(rc[2] - geometryPosition), c3 = normalize(rc[3] - geometryPosition);
        vec3 ff = LTC_EdgeVectorFormFactor(c0, c1) + LTC_EdgeVectorFormFactor(c1, c2) + LTC_EdgeVectorFormFactor(c2, c3) + LTC_EdgeVectorFormFactor(c3, c0);
        // part au-dessus de l'horizon de la surface (sphère équivalente)
        float fl = length(ff), fz = dot(ff, geometryNormal);
        vec3 dif = B.rgb * w * material.diffuseContribution * max((fl * fl + fz) / (fl + 1.0), 0.0);
        // brillance : point du panneau le plus proche du rayon réfléchi
        vec3 r = reflect(-geometryViewDir, geometryNormal), q = A.xyz;
        float den = dot(r, nl);
        vec3 hit = den < -1e-3 ? geometryPosition + r * (dot(A.xyz - geometryPosition, nl) / den) : geometryPosition + r * sqrt(d2);
        hit -= A.xyz;
        q += U * clamp(dot(hit, U) / dot(U, U), -1.0, 1.0) + V * clamp(dot(hit, V) / dot(V, V), -1.0, 1.0);
        vec3 lv = q - geometryPosition; float l2 = max(dot(lv, lv), 0.04), area = 4.0 * length(U) * length(V);
        lt.direction = lv / sqrt(l2);
        lt.color = B.rgb * w * area * max(dot(-lt.direction, nl), 0.0) / max(l2, area);
        vec3 keep = reflectedLight.directDiffuse;
        RE_Direct(lt, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        reflectedLight.directDiffuse = keep + dif;
      }
    }
  }
}
#endif
`;

const ANIME_LAMPS = animeLamps({ tx: TILES_X, ty: TILES_Y, slices: SLICES, per: PER_CLUSTER, near: Z_NEAR.toFixed(1), scale: Z_SCALE.toFixed(6) });

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();

/** Une lumière posée dans le monde (rendue par Lights.add). */
class Light {
  constructor(owner, o) {
    this.owner = owner;
    this.position = new THREE.Vector3(); this.direction = new THREE.Vector3(0, -1, 0); this.up = new THREE.Vector3(0, 1, 0);
    this.color = [1, 1, 1];
    Object.assign(this, { type: 'point', lumens: 800, radius: 0.05, range: 0, angle: 0.6, soft: 0.25, ies: null, gobo: null, width: 1, height: 1, on: 1, gi: true });
    this.set(o);
  }

  /** Change des propriétés ; l'intensité est recalculée depuis les lumens. */
  set(o) {
    for (const k of ['type', 'lumens', 'radius', 'range', 'angle', 'soft', 'ies', 'gobo', 'width', 'height', 'on', 'gi']) if (o[k] !== undefined) this[k] = o[k];
    for (const k of ['position', 'direction', 'up']) if (o[k]) this[k].copy(o[k]);
    this.direction.normalize();
    if (o.kelvin) this.color = kelvin(o.kelvin); else if (o.color) this.color = Array.isArray(o.color) ? o.color.slice() : [o.color.r, o.color.g, o.color.b];
    // intensité dans l'axe (cd) ; panneau : luminance (cd/m²), flux = π · L · aire
    this.cd = this.type === 'rect' ? this.lumens / (Math.PI * this.width * this.height) : this.lumens / solidAngle(this.ies, this.type === 'spot' ? this.angle : Math.PI);
    this.code = (this.ies ? IES_NAMES.indexOf(this.ies) + 1 : 0) + (this.gobo ? (GOBO_NAMES.indexOf(this.gobo) + 1) * 8 : 0);
    return this;
  }

  /** Intensité équivalente (cd) vue de loin. */
  get power() { return this.type === 'rect' ? this.cd * this.width * this.height : this.cd; }

  remove() { this.owner.list.delete(this); }
}

export class Lights {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine;
    this.S = tier(E.Q, SETTINGS, LIGHT, PAINTED, { lampes: ['per', 'max'] });
    this.list = new Set();
    this.lux = 1;
    // données des lumières, profils et masques
    const D = this.data = new Float32Array(W * H * 4);
    D.set(iesTable(), ROW_IES * W * 4);
    const G = goboTable();
    for (let j = 0; j < GOBO_N; j++) D.set(G.subarray(j * GOBO_N * 4, (j + 1) * GOBO_N * 4), (ROW_GOBO + j) * W * 4);
    this.tex = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    E.renderer.initTexture(this.tex);
    this.clusters = new Clusters();
    this.texC = new THREE.DataTexture(this.clusters.data, TILES_X * TILES_Y, SLICES, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    this.texC.internalFormat = 'RGBA32UI';
    this.texC.needsUpdate = true;
    this.uniforms = { tLt: { value: this.tex }, tLc: { value: this.texC }, uLtN: { value: 0 }, uLtRes: E.shared.uRes, uLtP: { value: new THREE.Vector4(1, 1, 0, 0) }, uLtCam: { value: new THREE.Vector3() } };
    E.surface.add({ id: 'lt', uniforms: this.uniforms, pars: PARS + (ANIME ? ANIME_LAMPS : ''), direct: ANIME ? '' : DIRECT });
    this.flat = new Float32Array(MAX * 5);
    this.pick = [];
    this.count = 0;
    this.sources = new Sources(world, this);
    this.hook = () => this.prepare();
    this.hook.perEye = true;      // rangées dans le repère de la vue : à refaire pour chaque œil du casque
    E.frameHooks.push(this.hook);
  }

  /** Pose une lumière ; renvoie sa poignée (position, direction, on… modifiables ; set({…}), remove()). */
  add(o) { const l = new Light(this, o); this.list.add(l); return l; }

  update(dt, camera) {
    const A = this.world.atmo;
    // échelle photométrique de l'instant : lux réels par unité de scène
    const y = A.sunDir.y, sky = A.u.uSunE.value * (0.1 + 0.22 * Math.max(0, y)) * THREE.MathUtils.smoothstep(y, -0.2, 0.08);
    this.lux = luxPerUnit(Math.asin(y) * 180 / Math.PI, A.lightIntensity * Math.max(0, A.lightDir.y) * (1 - A.night) + sky, A.cur.cover);
    this.sources.update(dt, camera);
  }

  /** Choisit les lumières visibles, les range dans la texture et les répartit dans les blocs. */
  prepare() {
    this.sources.placeRiders();
    const cam = this.engine.camera, D = this.data, F = this.flat, P = this.pick, M = cam.matrixWorldInverse, e = cam.projectionMatrix.elements, k = 1 / this.lux;
    const tx = (1 + Math.abs(e[8])) / e[0], ty = (1 + Math.abs(e[9])) / e[5], nx = 1 / Math.hypot(1, tx), ny = 1 / Math.hypot(1, ty);
    P.length = 0;
    for (const l of this.list) {
      if (l.on <= 0.002) continue;
      const I = l.power * l.on * k;
      l._R = Math.min(l.range || 1e9, Math.sqrt(I / E_MIN));
      if (l._R < 0.4) continue;
      _v.copy(l.position).applyMatrix4(M);
      if (l.type === 'spot') {
        // sphère englobante du cône
        _d.copy(l.direction).transformDirection(M);
        const c = Math.cos(l.angle), R = l._R;
        if (l.angle < 0.785) { l._r = R / (2 * c); _v.addScaledVector(_d, l._r); } else { l._r = R * Math.sin(l.angle); _v.addScaledVector(_d, R * c); }
      } else l._r = l._R;
      const r = l._r, z = -_v.z;
      if (z < -r || z - r > Z_FAR || (Math.abs(_v.x) - z * tx) * nx > r || (Math.abs(_v.y) - z * ty) * ny > r) continue;
      l._w = I / Math.max(4, cam.position.distanceToSquared(l.position));
      P.push(l);
    }
    if (P.length > this.S.max) { P.sort((a, b) => b._w - a._w); P.length = this.S.max; }
    const n = this.count = P.length;
    this.uniforms.uLtN.value = n;
    if (!n) return;
    this.uniforms.uLtCam.value.copy(cam.position); this.uniforms.uLtP.value.set(e[0], e[5], e[8], e[9]);
    for (let i = 0; i < n; i++) {
      const l = P[i], a = i * 4, b = a + W * 4, c = b + W * 4, d = c + W * 4, s = l.cd * l.on * k;
      _w.copy(l.position).applyMatrix4(M);
      D[a] = _w.x; D[a + 1] = _w.y; D[a + 2] = _w.z; D[a + 3] = TYPES[l.type];
      D[b] = l.color[0] * s; D[b + 1] = l.color[1] * s; D[b + 2] = l.color[2] * s; D[b + 3] = l._R;
      if (l.type === 'rect') {
        // demi-côtés du panneau : cross(U, V) = direction de la lumière
        _v.crossVectors(l.up, l.direction).normalize(); _u.crossVectors(l.direction, _v);
        _v.transformDirection(M).multiplyScalar(l.width / 2);
        _u.transformDirection(M).multiplyScalar(l.height / 2);
        D[c] = _v.x; D[c + 1] = _v.y; D[c + 2] = _v.z; D[d] = _u.x; D[d + 1] = _u.y; D[d + 2] = _u.z;
        _v.copy(_w);
      } else {
        _d.copy(l.direction).transformDirection(M);
        D[c] = _d.x; D[c + 1] = _d.y; D[c + 2] = _d.z;
        // roulis du masque : angle entre le haut du monde et le haut de la lampe, autour de l'axe
        let roll = 0;
        if (l.gobo && Math.abs(l.direction.y) < 0.985) {
          _u.set(0, 1, 0).addScaledVector(l.direction, -l.direction.y).normalize();
          _v.crossVectors(l.direction, _u);
          roll = Math.atan2(l.up.dot(_v), l.up.dot(_u));
        }
        D[c + 3] = roll;
        const co = l.type === 'spot' ? Math.cos(l.angle) : -1;
        D[d] = co; D[d + 1] = co + (1 - co) * Math.max(0.02, l.soft); D[d + 2] = l.code; D[d + 3] = Math.max(l.radius, 0.05);
        _v.copy(_w);
        if (l.type === 'spot') _v.addScaledVector(_d, l.angle < 0.785 ? l._r : l._R * co);
      }
      F[i * 5] = _v.x; F[i * 5 + 1] = _v.y; F[i * 5 + 2] = _v.z; F[i * 5 + 3] = l._r; F[i * 5 + 4] = l.power * l.on * k;
    }
    for (let r = 0; r < 4; r++) this.tex.addUpdateRange(r * W * 4, n * 4);
    this.tex.needsUpdate = true;
    this.clusters.build(F, n, e[0], e[5], this.S.per, -e[8], -e[9]);
    this.texC.needsUpdate = true;
  }

  /** Les 16 lumières les plus utiles autour d'un point, pour les sondes : position et portée, intensité et direction ; renvoie leur nombre. */
  nearest(p, pos, col) {
    const k = 1 / this.lux, N = this._near || (this._near = []), max = pos.length;
    N.length = 0;
    for (const l of this.list) {
      if (!l.gi || l.on < 0.02) continue;
      const d2 = p.distanceToSquared(l.position);
      if (d2 > 200 * 200) continue;
      l._g = l.power * l.on / Math.max(25, d2);
      N.push(l);
    }
    if (N.length > max) { N.sort((a, b) => b._g - a._g); N.length = max; }
    N.forEach((l, i) => {
      const s = l.power * l.on * k;
      pos[i].set(l.position.x, l.position.y, l.position.z, Math.min(l.range || 60, 60));
      col[i].set(l.color[0] * s, l.color[1] * s, l.color[2] * s, l.type === 'point' ? 0 : 1);
    });
    return N.length;
  }

  dispose() { this.tex.dispose(); this.texC.dispose(); this.sources.dispose(); }
}
