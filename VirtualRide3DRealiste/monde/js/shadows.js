/* Virtual Ride 3D Réaliste — ombres du soleil et de la lune : cartes d'ombres en cascade (CSM).
   - La première cascade est une sphère serrée autour du sujet filmé (mise au point de la caméra, engine.photo.focus) : texel de 0,7 cm
     à 5 m du coureur. Les suivantes couvrent toute la pyramide de vue jusqu'à la portée de la qualité choisie.
   - Cascades stabilisées : rayon par paliers, centre calé sur la grille des texels, direction du soleil par pas de 0,03° (les ombres ne
     frémissent ni quand la caméra tourne, ni quand le soleil avance).
   - Toutes les cascades sont rangées dans un seul atlas : un échantillonneur à comparaison (PCF) et un échantillonneur de profondeur
     (recherche des occulteurs), au lieu d'un par cascade.
   - Biais en mètres, proportionnel au texel de chaque cascade : décalage le long de la normale, plan du récepteur (pente exacte sous le
     disque de filtrage) et petite constante ; renforcé sur les petites surfaces courbes (corps, plis), selon leur courbure. L'ombre touche l'objet qui la porte.
   - PCSS : la pénombre grandit avec la distance de l'occulteur (disque de Vogel fixe : pas de grain) ; nette au contact, douce sous un arbre.
   - Au-delà et par-dessus : ombre du relief lointain (js/shadow-relief.js), jusqu'à 8 km.
   - Fondu entre cascades ; les cascades lointaines ne sont redessinées qu'une image sur deux à quatre.
   - Élimination par cascade (`mask`) : un objet n'est dessiné que dans les cascades où son ombre peut être lue — pas dans la suivante quand
     la précédente le contient tout entier, pas si son ombre tombe hors du champ, pas s'il est plus petit qu'un texel. Un système range
     ses porteurs d'ombre dans `csm.groups[i]` (un groupe par cascade, invisible dans la vue), ou règle castShadow dans `csm.onCascade`.
   Pour une autre passe (rayons de lumière, particules) : insérer SHADOW_GLSL, ajouter csm.uniforms aux uniformes, appeler
   `csmShadowFast(positionVue)` (une seule lecture, sans pénombre) et `reliefShadow(positionMonde)`.
   Dans les matériaux éclairés, `gSunShadow` (0 à 1) donne l'ombre du soleil au pixel, après lights_fragment_begin. */
import * as THREE from 'three';
import { ReliefShadow, RELIEF_GLSL } from './shadow-relief.js';
import { tier } from './quality.js';

/** Réglages par niveau : tuile de l'atlas (px), cascades, prises PCF, recherche d'occulteurs (0 : PCF seul), cadence de mise à jour. */
const TABLE = [
  { tile: 1536, n: 3, pcf: 6, search: 0, every: [1, 1, 3] },
  { tile: 2048, n: 4, pcf: 16, search: 8, every: [1, 1, 2, 4] },
  { tile: 2048, n: 4, pcf: 22, search: 14, every: [1, 1, 2, 3] },
];
const LIGHT = [
  { tile: 1024, n: 2, pcf: 4, search: 0, every: [1, 3] },
  { tile: 1536, n: 3, pcf: 6, search: 0, every: [1, 2, 4] },
];
// style animé, Haute et Ultra : des ombres plus fines, pas plus douces ; le bord d'une ombre peinte est net
const PAINTED = [
  { tile: 2048, n: 3, pcf: 4, search: 0, every: [1, 2, 4] },
  { tile: 2560, n: 4, pcf: 4, search: 0, every: [1, 2, 3, 4] },
];
const MARGIN = 500;        // recul vers le soleil (m) : portée des objets qui font de l'ombre hors de la vue
const REACH = 600;         // longueur d'ombre considérée pour l'élimination hors champ (m)

export const SHADOW_GLSL = /* glsl */`
#ifndef VR_SHADOW
#define VR_SHADOW
#ifndef CSM_CASCADES
#define CSM_CASCADES 4
#endif
uniform mat3 uShRot;                    // repère de vue → repère de la lumière (z vers le soleil), origine à la caméra
uniform vec4 uShC[4];                   // xy : centre de la cascade (m), z : altitude de la caméra d'ombre (m), w : 1 / côté (1/m)
uniform vec4 uShB[4];                   // x : texel (m), y : 1 / profondeur couverte (1/m), z : plan proche (m), w : 1 si pénombre variable
uniform vec2 uShP;                      // x : tangente du rayon apparent du soleil, y : 1 / côté de l'atlas (px)
uniform highp sampler2DShadow tShPcf;
uniform highp sampler2D tShZ;
`+ RELIEF_GLSL + /* glsl */`
vec2 shTile(int i) { return vec2(float(i & 1), float(i >> 1)) * 0.5; }
// point k d'un disque de Vogel de n points. Le même disque partout : tourner par pixel donnerait du grain sous les feuillages, que
// l'accumulation temporelle n'efface pas sur un corps qui bouge
vec2 shVogel(int k, float n) { float r = sqrt((float(k) + 0.5) / n), a = float(k) * 2.399963; return vec2(cos(a), sin(a)) * r; }
// position dans la tuile (0 à 1), profondeur comparable ; bord : 1 au centre de la cascade, 0 à sa limite
vec3 shCoord(int i, vec3 L) { return vec3((L.xy - uShC[i].xy) * uShC[i].w + 0.5, (uShC[i].z - L.z - uShB[i].z) * uShB[i].y); }
float shEdge(vec3 c) { vec2 e = abs(c.xy - 0.5) * 2.0; return c.z > 0.0 && c.z < 1.0 ? clamp((0.97 - max(e.x, e.y)) / 0.12, 0.0, 1.0) : 0.0; }
float csmShadowFast(vec3 vp) {
  vec3 L = uShRot * vp;
  for (int i = 0; i < CSM_CASCADES; i++) {
    vec3 c = shCoord(i, L);
    if (shEdge(c) > 0.0) return texture(tShPcf, vec3(c.xy * 0.5 + shTile(i), c.z - 2.0 * uShB[i].x * uShB[i].y));
  }
  return 1.0;
}
#endif
`;

/** À placer après SHADOW_GLSL. */
export const SHADOW_LEAF = /* glsl */`
// feuillage sur téléphone : deux prises dans la première cascade qui contient le point, sans fondu ; les feuilles cachent la différence ; lisible aussi au sommet
float leafShadow(vec3 vp) {
  vec3 L = uShRot * vp;
  for (int i = 0; i < CSM_CASCADES; i++) {
    vec3 c = shCoord(i, L); float e = shEdge(c);
    if (e <= 0.0) continue;
    vec2 at = c.xy * 0.5 + shTile(i), o = vec2(0.35, 0.94) * uShB[i].x * uShC[i].w * 0.5; float z = c.z - 2.0 * uShB[i].x * uShB[i].y;
    float s = 0.5 * (texture(tShPcf, vec3(at + o, z)) + texture(tShPcf, vec3(at - o, z)));
    return i == CSM_CASCADES - 1 ? mix(1.0, s, e) : s;
  }
  return 1.0;
}
`;

const SHADOW_FULL = SHADOW_GLSL + /* glsl */`
float gSunShadow = 1.0;
// disque de filtrage, resserré dans le sens de la pente (la profondeur extrapolée le long du plan du récepteur reste bornée)
vec2 shDisc(int k, float n, float r, vec2 e, float m) { vec2 o = shVogel(k, n) * r; return o - e * dot(e, o) * m; }
// cv : courbure du récepteur (0 : plan ; 1 : rayon de 12 cm ou moins). Sur un bras ou un pli de maillot, le plan tangent ne vaut que sur
// quelques centimètres : disque réduit, et les occulteurs à moins de 1,5 cm (la surface elle-même) ne comptent pas.
#ifdef VR_LITE
// moteur léger : au bord des ombres, quatre prises matérielles en croix tournée près de la caméra ; deux au-delà et ailleurs
const vec2 SH4[4] = vec2[4](vec2(0.35, 0.94), vec2(-0.35, -0.94), vec2(-0.94, 0.35), vec2(0.94, -0.35));
float csmTap(int i, vec3 L, vec3 n, float cv) {
  float tx = uShB[i].x;
  vec3 c = shCoord(i, L + n * (tx * 1.3 + 0.006 * cv));
  vec2 g = n.xy / max(n.z, 0.08); float gl = length(g);
  g *= min(1.0, 2.5 / max(gl, 1e-3));
  float bias = (tx * (0.3 + 0.35 * min(gl, 3.0)) + 0.012 * cv) * uShB[i].y, r = tx * (i == 0 ? 1.1 : 0.8), s = 0.0;
  vec2 base = shTile(i), lo = base + 1.5 * uShP.y, hi = base + 0.5 - 1.5 * uShP.y, at = c.xy * 0.5 + base;
  for (int k = 0; k < 2; k++) { vec2 o = SH4[k] * r; s += texture(tShPcf, vec3(clamp(at + o * uShC[i].w * 0.5, lo, hi), c.z + dot(g, o) * uShB[i].y - bias)); }
  // les deux premières prises d'accord (plein soleil ou pleine ombre : presque toute l'image) : les deux autres ne changeraient rien
  if (i > 0 || s < 0.002 || s > 1.998) return s * 0.5;
  for (int k = 2; k < 4; k++) { vec2 o = SH4[k] * r; s += texture(tShPcf, vec3(clamp(at + o * uShC[i].w * 0.5, lo, hi), c.z + dot(g, o) * uShB[i].y - bias)); }
  return s * 0.25;
}
#else
float csmTap(int i, vec3 L, vec3 n, float cv) {
  float tx = uShB[i].x;
  vec3 c = shCoord(i, L + n * (tx * 1.3 + 0.006 * cv));
  vec2 g = n.xy / max(n.z, 0.08);                     // pente du récepteur : profondeur gagnée par mètre dans le plan de la carte
  float gl = length(g), m = 1.0 - min(1.0, mix(2.5, 0.7, cv) / max(gl, 1e-3));
  vec2 e = gl > 1e-3 ? g / gl : vec2(0.0);
  float bias = (tx * (0.3 + 0.35 * min(gl, 3.0)) + 0.012 * cv) * uShB[i].y;
  float side = uShC[i].w * 0.5;                       // mètres → uv de l'atlas
  vec2 base = shTile(i), lo = base + 1.5 * uShP.y, hi = base + 0.5 - 1.5 * uShP.y, at = c.xy * 0.5 + base;
  float rad = tx * 1.4;
  #if CSM_SEARCH > 0
  if (uShB[i].w > 0.5) {
    float rs = max(mix(0.34, 0.1, cv), tx * 2.5), sum = 0.0, cnt = 0.0;
    for (int k = 0; k < CSM_SEARCH; k++) {
      vec2 o = shDisc(k, float(CSM_SEARCH), rs, e, m);
      float zb = texture(tShZ, clamp(at + o * side, lo, hi)).r, zr = c.z + dot(g, o) * uShB[i].y - bias - length(o) * mix(0.12, 0.35, cv) * uShB[i].y;
      if (zb < zr) { sum += zr - zb; cnt += 1.0; }
    }
    if (cnt < 0.5) return 1.0;
    rad = clamp(sum / cnt / uShB[i].y * uShP.x, rad, rs);
  }
  #endif
  float s = 0.0;
  for (int k = 0; k < CSM_PCF; k++) {
    vec2 o = shDisc(k, float(CSM_PCF), rad, e, m);
    s += texture(tShPcf, vec3(clamp(at + o * side, lo, hi), c.z + dot(g, o) * uShB[i].y - bias));
  }
  return s / float(CSM_PCF);
}
#endif
#ifdef VR_LEAF
`+ SHADOW_LEAF + /* glsl */`
float csmShadow(vec3 vp, vec3 n, vec3 fn, float cv) { return leafShadow(vp); }
#else
// vp : position (vue) ; n : normale lissée (vue) ; fn : normale de la facette (vue) ; cv : courbure (0 à 1)
float csmShadow(vec3 vp, vec3 n, vec3 fn, float cv) {
  vec3 L = uShRot * vp, nl = normalize(uShRot * normalize(n + fn * 1.05));
  if (nl.z < 0.0) nl = -nl;
  float s = 0.0, w = 1.0;
  for (int i = 0; i < CSM_CASCADES; i++) {
    float e = shEdge(shCoord(i, L));
    if (e <= 0.0) continue;
    s += w * e * csmTap(i, L, nl, cv);
    w *= 1.0 - e;
    if (w < 0.004) break;
  }
  return s + w;                                        // au-delà de la dernière cascade : pas d'ombre
}
#endif
`;

const DIRECT = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && defined( USE_CSM )
{
  DirectionalLight directionalLight = directionalLights[0];    // les cascades sont une seule et même lumière
  getDirectionalLightInfo(directionalLight, directLight);
  #if defined( VR_FLATS ) || defined( VR_LEAF )
  // sol, route et feuillage du téléphone : surfaces lisses, sans courbure à mesurer
  vec3 shFn = nonPerturbedNormal; const float shCv = 0.0;
  #else
  vec3 shFn = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  float shL = length(shFn);
  // courbure (1/m) : variation de la normale lissée rapportée à celle de la position
  float shCv = clamp(length(fwidth(nonPerturbedNormal)) / max(length(fwidth(vViewPosition)), 1e-5) * 0.12, 0.0, 1.0);
  shFn = shL > 1e-12 ? shFn / shL : normal;
  shFn *= dot(shFn, geometryViewDir) < 0.0 ? -1.0 : 1.0;
  #endif
  #ifndef DOUBLE_SIDED
  if (dot(geometryNormal, directLight.direction) > 0.0)
  #endif
  #ifndef VR_NOSH
  if (receiveShadow) {
    #ifdef VR_AIR
    gSunShadow = vAirL.a;
    #else
    gSunShadow = reliefShadow(gWorldPos);
    #endif
    if (gSunShadow > 0.002) gSunShadow *= csmShadow(-vViewPosition, nonPerturbedNormal, shFn, shCv);
  }
  #endif
  directLight.color *= gSunShadow;
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
#elif`;

/**
 * Cascades (bits) où dessiner un porteur d'ombre. (u, v) : centre dans le plan de la lumière ; r : rayon ; P : par cascade [u, v, rayon, marge,
 * texel, glissement par mètre de `slack`] ; solo : la cascade qui contient tout l'objet dispense des suivantes (le fondu commence à 85 % du rayon).
 */
export function cascadeMask(u, v, r, P, n, solo, slack) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 6, d = Math.max(Math.abs(u - P[o]), Math.abs(v - P[o + 1])), g = P[o + 3] + slack * P[o + 5];
    if (d - r > P[o + 2] + g) continue;
    if (r >= 0.7 * P[o + 4]) m |= 1 << i;
    if (solo && d + r < 0.82 * P[o + 2] - g) break;
  }
  return m;
}

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3();

/** Rayon et distance du centre de la plus petite sphère qui contient la pyramide de vue jusqu'à la distance d (k : tangente de la demi-diagonale). */
export function frustumSphere(d, k) {
  const c = Math.min(d, d * (1 + k * k) / 2);
  return { c, r: Math.max(c, Math.hypot(d - c, d * k)) };
}

/** Palier supérieur d'une progression géométrique de raison 2^(1/4) : la taille du texel ne change que par paliers. */
export function stepUp(r) { return Math.pow(2, Math.ceil(Math.log2(r) * 4 - 1e-6) / 4); }

/** Cascades : [{ c : distance du centre sur l'axe de visée (m), r : rayon (m) }]. focus : distance du sujet ; k : tangente de la demi-diagonale. */
export function cascadeSpheres(n, focus, k, far) {
  const f = Math.max(5, Math.min(focus, far * 0.5));
  const r0 = stepUp(Math.max(7.2, f * k * 1.1)), out = [{ c: f + r0 * 0.15, r: r0 }];
  const d0 = Math.min(f + r0, far * 0.6), q = Math.pow(far / d0, 1 / (n - 1));
  for (let i = 1; i < n; i++) { const s = frustumSphere(d0 * Math.pow(q, i), k); out.push({ c: s.c, r: stepUp(s.r) }); }
  return out;
}

/** Douceur des bords, d'après le nombre de prises : au-delà de 6, le moteur complet cherche aussi ce qui fait l'ombre (pénombre vraie). */
const SEARCH = { 16: 8, 22: 14 };
/** Réglages d'un moteur, avec ceux du joueur : une ombre qui porte plus loin demande plus de cascades, les lointaines rarement refaites. */
function shadowLevel(engine) {
  const Q = engine.Q, T = tier(Q, TABLE, LIGHT, PAINTED), own = Q.own;
  if (!own || !(own.ombreFine || own.ombreLoin || own.ombreDouce)) return T;
  const R = Object.assign({}, T);
  if (own.ombreFine) R.tile = Math.min(own.ombreFine, engine.renderer.capabilities.maxTextureSize >> 1);
  if (own.ombreDouce) { R.pcf = own.ombreDouce; R.search = Q.lite ? 0 : SEARCH[R.pcf] || 0; }
  const n = own.ombreLoin > 300 ? 4 : own.ombreLoin > 150 ? 3 : 2;
  if (own.ombreLoin && n > T.n) { R.n = n; R.every = n > 3 ? [1, 2, 3, 4] : [1, 2, 4]; }
  return R;
}

class SunShadows {
  constructor(engine) {
    this.engine = engine;
    const T = this.T = shadowLevel(engine), n = this.cascades = T.n;
    this.maxFar = engine.Q.shadowFar;
    this.lightDirection = new THREE.Vector3(-1, -1, -1).normalize();   // sens de la lumière (world.js la fait suivre le soleil)
    this._dir = new THREE.Vector3();
    this._frame = 0;
    this.lights = [];
    const px = T.tile * 2;
    const depth = new THREE.DepthTexture(px, px, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    // la couleur de l'atlas garde la même profondeur, lisible sans comparaison (recherche des occulteurs ; inutile aux paliers légers, qui s'en passent)
    const atlas = this.atlas = new THREE.WebGLRenderTarget(px, px, { type: engine.Q.lite ? THREE.UnsignedByteType : THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth, depthBuffer: true });
    atlas.scissorTest = true;
    this.spheres = [];
    this.relief = new ReliefShadow(engine);
    this.uniforms = {
      uShRot: { value: new THREE.Matrix3() },
      uShC: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
      uShB: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(1, 1, 1, 0)) },
      uShP: { value: new THREE.Vector2(0.0075, 1 / px) },
      tShPcf: { value: depth }, tShZ: { value: atlas.texture },
    };
    Object.assign(this.uniforms, this.relief.uniforms);
    this._rot = new THREE.Matrix4();       // repère de la lumière → monde
    this._inv = new THREE.Matrix4();
    this._prism = new Float64Array(n * 6); // cascades de l'image, dans le plan de la lumière (voir cascadeMask)
    this._side = new Float64Array(20);     // plans latéraux du champ : normale, distance, avancée le long de l'ombre
    this.current = -1;                     // cascade en cours de dessin
    this.epoch = 0;                        // change quand la lumière a tourné de plus de 0,5° : les listes d'ombre sont à refaire
    this._mark = new THREE.Vector3();
    this.onCascade = [];                   // fonctions (i) appelées avant le dessin de la cascade i
    this.groups = Array.from({ length: n }, (_, i) => { const g = new THREE.Group(); g.name = 'ombres ' + i; g.visible = false; g.matrixAutoUpdate = false; engine.scene.add(g); return g; });
    this._ctr = [];                        // centre de chaque cascade (repère de la lumière, origine du monde), au dernier dessin
    for (let i = 0; i < n; i++) {
      const l = new THREE.DirectionalLight(0xffffff, 4);
      l.castShadow = true;
      l.layers.enable(1);                  // éclaire aussi la passe transparente (LAYER.TRANSPARENT)
      const s = l.shadow;
      s.mapSize.set(T.tile, T.tile);
      s._frameExtents.set(2, 2);
      s._viewports[0].set(i & 1, i >> 1, 1, 1);
      s.map = atlas;
      s.autoUpdate = false; s.needsUpdate = true;
      // three.js efface toute la cible avant chaque lumière : le découpage limite l'effacement à la tuile de la cascade
      s.getFrameExtents = () => { this._enter(i); atlas.scissor.set((i & 1) * T.tile, (i >> 1) * T.tile, T.tile, T.tile); return s._frameExtents; };
      engine.scene.add(l, l.target);
      this.lights.push(l);
      this._ctr.push(new THREE.Vector3());
    }
  }

  /** Prépare un matériau (appelé par engine.prepare). */
  setupMaterial(mat) {
    mat.defines = mat.defines || {};
    mat.defines.USE_CSM = 1;
    mat.defines.CSM_CASCADES = this.cascades;
    mat.defines.CSM_PCF = this.T.pcf;
    mat.defines.CSM_SEARCH = this.T.search;
    mat.onBeforeCompile = (shader) => { Object.assign(shader.uniforms, this.uniforms); };
  }

  /** Changement de taille ou de focale : tout est recalculé à la prochaine image. */
  updateFrustums() { this._all = true; }

  // three.js va dessiner la cascade i : seul son groupe de porteurs d'ombre est visible
  _enter(i) {
    this.current = i;
    for (let k = 0; k < this.cascades; k++) this.groups[k].visible = k === i;
    for (const f of this.onCascade) f(i);
  }

  /** Avant la mise à jour des systèmes : cascades de l'image à venir dans le plan de la lumière et bords du champ, que lit `mask`. */
  aim() {
    const E = this.engine, cam = E.camera, n = this.cascades, T = this.T, P = this._prism, L = this._side;
    if (this._dir.angleTo(this.lightDirection) > 0.0005) {
      this._dir.copy(this.lightDirection);
      this._rot.lookAt(_o, this._dir, _up);
      this._inv.copy(this._rot).invert();
      this._all = true;
      if (this._mark.dot(this._dir) < 0.99996) { this._mark.copy(this._dir); this.epoch++; }
    }
    cam.updateMatrixWorld();
    const kv = Math.tan(cam.fov * Math.PI / 360), k = kv * Math.hypot(1, cam.aspect);
    const S = cascadeSpheres(n, E.photo ? E.photo.focus : 3.2 / kv, k, this.maxFar), e = this._inv.elements, w = cam.matrixWorld.elements;
    for (let i = 0; i < n; i++) {
      const c = S[i].c, x = w[12] - w[8] * c, y = w[13] - w[9] * c, z = w[14] - w[10] * c, o = i * 6;
      P[o] = e[0] * x + e[4] * y + e[8] * z; P[o + 1] = e[1] * x + e[5] * y + e[9] * z; P[o + 2] = S[i].r;
      P[o + 3] = 0.3 + (T.every[i] - 1) * (0.6 + 0.02 * c); P[o + 4] = 2 * S[i].r / T.tile; P[o + 5] = 1 + 0.027 * c;
    }
    const p = _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, D = this._dir;
    for (let q = 0; q < 4; q++) {
      const a = q >> 1, s = q & 1 ? -1 : 1, x = p[3] + s * p[a], y = p[7] + s * p[4 + a], z = p[11] + s * p[8 + a], l = 1 / Math.hypot(x, y, z), o = q * 5;
      L[o] = x * l; L[o + 1] = y * l; L[o + 2] = z * l; L[o + 3] = (p[15] + s * p[12 + a]) * l;
      L[o + 4] = Math.max(0, (L[o] * D.x + L[o + 1] * D.y + L[o + 2] * D.z) * REACH);
    }
    this._eye = cam.position;
    this._low = D.y > -0.2;        // soleil bas : l'ombre d'un grand objet sort par le fond de sa cascade
  }

  /** Cascades (bits) où dessiner un porteur d'ombre : sphère (x, y, z, r) du monde ; slack : déplacement (m) permis à la caméra avant le prochain appel
   *  (et rotation : 1,5° par mètre). */
  mask(x, y, z, r, slack = 0) {
    const L = this._side, E = this._eye, t = r + 1 + slack + 0.05 * (Math.abs(x - E.x) + Math.abs(y - E.y) + Math.abs(z - E.z));
    // le volume d'ombre (la sphère, étirée dans le sens de la lumière) est-il tout entier d'un côté du champ ?
    for (let o = 0; o < 20; o += 5) if (L[o] * x + L[o + 1] * y + L[o + 2] * z + L[o + 3] + L[o + 4] < -t) return 0;
    const e = this._inv.elements;
    return cascadeMask(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, r, this._prism, this.cascades, !this._low || r < 2, slack);
  }

  /** Avant chaque image : place les cascades autour de la caméra et choisit celles qui sont redessinées. */
  update() {
    const E = this.engine, cam = E.camera, U = this.uniforms, n = this.cascades, T = this.T;
    this.aim();
    this.current = -1;
    for (const g of this.groups) g.visible = false;
    const all = this._all || E.cut;
    this._all = false;
    this.relief.update(_x.copy(this._dir).negate(), E.cut);
    const kv = Math.tan(cam.fov * Math.PI / 360), k = kv * Math.hypot(1, cam.aspect);
    const focus = E.photo ? E.photo.focus : 3.2 / kv;
    const S = this.spheres = cascadeSpheres(n, focus, k, this.maxFar);
    const axis = _x.set(0, 0, -1).transformDirection(cam.matrixWorld), pos = _c.setFromMatrixPosition(cam.matrixWorld);
    U.uShRot.value.setFromMatrix4(_m.multiplyMatrices(this._inv, _r.extractRotation(cam.matrixWorld)));
    const px = pos.x, py = pos.y, pz = pos.z, e = this._inv.elements;
    // caméra dans le repère de la lumière (en double précision : les coordonnées du monde sont grandes)
    const lx = e[0] * px + e[4] * py + e[8] * pz, ly = e[1] * px + e[5] * py + e[9] * pz, lz = e[2] * px + e[6] * py + e[10] * pz;
    for (let i = 0; i < n; i++) {
      const l = this.lights[i], sc = l.shadow.camera, s = S[i], c = this._ctr[i];
      const grew = Math.abs(sc.right - s.r) > 1e-4;
      if (all || grew || (this._frame + i) % T.every[i] === 0) {
        const tx = 2 * s.r / T.tile;
        c.copy(axis).multiplyScalar(s.c).applyMatrix4(this._inv);
        c.x = Math.floor((c.x + lx) / tx) * tx; c.y = Math.floor((c.y + ly) / tx) * tx;
        c.z = Math.ceil((c.z + lz + s.r + MARGIN) / 8) * 8;
        if (grew) {
          sc.left = sc.bottom = -s.r; sc.right = sc.top = s.r;
          sc.near = 1; sc.far = 2 * s.r + MARGIN + 60;
          sc.updateProjectionMatrix();
        }
        l.position.copy(c).applyMatrix4(this._rot);
        l.target.position.copy(l.position).add(this._dir);
        l.shadow.needsUpdate = true;
      }
      const r = sc.right, tx = 2 * r / T.tile;
      U.uShC.value[i].set(c.x - lx, c.y - ly, c.z - lz, 0.5 / r);
      U.uShB.value[i].set(tx, 1 / (sc.far - sc.near), sc.near, T.search && tx < 0.12 ? 1 : 0);
    }
    this._frame++;
  }

  /** Casque : les mêmes cascades, vues d'un autre œil (à appeler après `update`). */
  eye(cam) {
    for (const g of this.groups) g.visible = false;      // les ombres du premier œil viennent d'être dessinées : leurs porteurs ne sont pas dans la vue
    const U = this.uniforms, m = cam.matrixWorld, e = this._inv.elements, p = _c.setFromMatrixPosition(m);
    U.uShRot.value.setFromMatrix4(_m.multiplyMatrices(this._inv, _r.extractRotation(m)));
    const lx = e[0] * p.x + e[4] * p.y + e[8] * p.z, ly = e[1] * p.x + e[5] * p.y + e[9] * p.z, lz = e[2] * p.x + e[6] * p.y + e[10] * p.z;
    for (let i = 0; i < this.cascades; i++) { const c = this._ctr[i], v = U.uShC.value[i]; v.set(c.x - lx, c.y - ly, c.z - lz, v.w); }
  }

  dispose() {
    for (const l of this.lights) { l.parent && l.parent.remove(l); l.target.parent && l.target.parent.remove(l.target); }
    this.atlas.depthTexture.dispose();
    this.atlas.dispose();
    this.relief.dispose();
  }
}

/** Remplace, dans les shaders de three.js, les ombres des lumières directionnelles par les cascades ci-dessus (matériaux USE_CSM). */
let patched = false;
export function patchChunks() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;
  const swap = (k, from, to) => {
    if (!C[k].includes(from)) throw new Error('ombres : ' + k + ' de three.js a changé');
    C[k] = C[k].replace(from, to);
  };
  swap('shadowmap_pars_vertex', '#if NUM_DIR_LIGHT_SHADOWS > 0', '#if NUM_DIR_LIGHT_SHADOWS > 0 && ! defined( USE_CSM )');
  swap('shadowmap_vertex', '#if defined( USE_SHADOWMAP )\n\t#if NUM_DIR_LIGHT_SHADOWS > 0', '#if defined( USE_SHADOWMAP )\n\t#if NUM_DIR_LIGHT_SHADOWS > 0 && ! defined( USE_CSM )');
  swap('shadowmap_pars_fragment', '#if NUM_DIR_LIGHT_SHADOWS > 0', '#if NUM_DIR_LIGHT_SHADOWS > 0 && ! defined( USE_CSM )');
  C.shadowmap_pars_fragment += '\n#ifdef USE_CSM\n' + SHADOW_FULL + '\n#endif\n';
  swap('lights_fragment_begin', '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', DIRECT.trimEnd() + ' ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  // les matériaux de profondeur écrivent la profondeur brute dans la couleur de l'atlas
  const D = THREE.ShaderLib.depth;
  D.fragmentShader = D.fragmentShader.replace(/#if DEPTH_PACKING == 3200\s+gl_FragColor[\s\S]*?#endif/, 'gl_FragColor = vec4( fragCoordZ, 0.0, 0.0, 1.0 );');
}

export function setupShadows(engine) {
  patchChunks();
  if (engine.csm) engine.csm.dispose();
  if (engine.screenLight) engine.screenLight.extendSurface();
  return new SunShadows(engine);
}
