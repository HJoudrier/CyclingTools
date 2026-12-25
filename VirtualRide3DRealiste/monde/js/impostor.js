/* Virtual Ride 3D Réaliste — imposteurs octaédriques : chaque arbre (et chaque bosquet, pour les forêts lointaines : HLOD) est
   photographié au chargement sous une demi-sphère de directions (grille octaédrique FRAMES × FRAMES), en couleur + couverture et en
   normale + profondeur. À l'écran, un seul rectangle par arbre : les trois vues les plus proches de l'angle de la caméra sont mélangées,
   chacune décalée selon la profondeur du feuillage (parallaxe). L'éclairage est celui des arbres modélisés : normales du monde,
   lumière qui traverse le houppier, saisons, ombres reçues et portées. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { KIND } from './gbuffer.js';
import { BARK_GLSL, FAR_GAIN, GUST, DITHER, LODFADE, SEASON, TRANSMISSION } from './veg-material.js';

/** Vues par côté de la grille octaédrique (36 directions : 20 sur l'horizon, 16 au-dessus). */
export const FRAMES = 6;

/** Direction (demi-sphère haute) de la vue (i, j), et repère de sa photo : {n, r, u}. */
export function frameBasis(i, j, N = FRAMES) {
  const a = i / (N - 1) * 2 - 1, b = j / (N - 1) * 2 - 1, x = (a - b) / 2, z = (a + b) / 2, y = 1 - Math.abs(x) - Math.abs(z), l = Math.hypot(x, y, z);
  const n = [x / l, y / l, z / l], h = Math.hypot(n[0], n[2]) || 1;
  const r = [n[2] / h, 0, -n[0] / h];                                 // haut × n
  const u = [n[1] * r[2] - n[2] * r[1], n[2] * r[0] - n[0] * r[2], n[0] * r[1] - n[1] * r[0]];
  return { n, r, u };
}

/** Coordonnées (0 … N − 1) d'une direction dans la grille. */
export function octCoord(x, y, z, N = FRAMES) {
  y = Math.max(y, 0); const l = Math.abs(x) + y + Math.abs(z); x /= l; z /= l;
  return [(x + z) * 0.5 * (N - 1) + 0.5 * (N - 1), (z - x) * 0.5 * (N - 1) + 0.5 * (N - 1)];
}

const OCT = /* glsl */`
const float NF = ${FRAMES.toFixed(1)};
void impBasis(vec2 c, out vec3 n, out vec3 r, out vec3 u) {
  vec2 e = c / (NF - 1.0) * 2.0 - 1.0;
  n = vec3((e.x - e.y) * 0.5, 0.0, (e.x + e.y) * 0.5);
  n.y = 1.0 - abs(n.x) - abs(n.z); n = normalize(n);
  r = normalize(vec3(n.z, 0.0, -n.x)); u = cross(n, r);
}
`;

/* ---------------------------------------------------------------- photographies */

/**
 * list : [{lods | geometry, height, radius}] ; px : pixels par vue. Donne à chaque modèle imp = {layer, S (demi-côté du cadre), cy, w, h}.
 * Rend {A, N} : tableaux de textures (couleurs prémultipliées par la couverture).
 */
export function bakeImpostors(renderer, list, atlas, bark, px, { samples = 4, pxN = px } = {}) {
  const W = FRAMES * px, SS = 2, D = list.length;
  const mk = (p) => {
    const rt = new THREE.WebGLArrayRenderTarget(FRAMES * p, FRAMES * p, D, { depthBuffer: false, type: THREE.UnsignedByteType });
    Object.assign(rt.texture, { colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 });
    return rt;
  };
  const rtA = mk(px), rtN = mk(pxN), big = new THREE.WebGLRenderTarget(W * SS, W * SS, { samples, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uVA: { value: atlas.A }, uVN: { value: atlas.N }, uBA: { value: bark.A }, uOut: { value: 0 }, uS: { value: 1 }, uNdir: { value: new THREE.Vector3() }, uCy: { value: 0 }, uTone: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: 'attribute vec4 aMat; varying vec2 vU; flat varying float vL; varying float vAo; varying vec3 vN, vP; uniform float uCy; void main() { vU = uv; vL = aMat.x; vAo = aMat.y; vN = normal; vP = position - vec3(0.0, uCy, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: BARK_GLSL + FAR_GAIN + /* glsl */`
      uniform highp sampler2DArray uVA, uVN, uBA; uniform float uOut, uS; uniform vec3 uNdir, uTone;
      varying vec2 vU; flat varying float vL; varying float vAo; varying vec3 vN, vP;
      void main() {
        vec3 c;
        if (vL > -0.5) { vec4 a = texture(uVA, vec3(vU, floor(vL + 0.5))); if (a.a * farGain(vL) < 0.15 + 0.85 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + vAo * 90.0, vec2(0.06711056, 0.00583715))))) discard; c = a.rgb * a.rgb * mix(0.50, 1.0, vAo); }
        else { bool con; vec4 a = texture(uBA, barkUv(vU, floor(-vL - 0.5), con)); c = a.rgb * a.rgb * barkTone(con) * uTone * mix(0.45, 1.0, vAo); }
        if (uOut < 0.5) gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0);
        else {
          // la normale du houppier garde l'orientation de chaque branche : l'ombre propre les détache
          vec3 fn = cross(dFdx(vP), dFdy(vP)); fn *= (dot(fn, uNdir) < 0.0 ? -1.0 : 1.0) / max(length(fn), 1e-9);
          gl_FragColor = vec4(normalize(normalize(vN) + fn * 0.75) * 0.5 + 0.5, dot(vP, uNdir) / (2.0 * uS) + 0.5);
        }
      }`,
    side: THREE.DoubleSide, blending: THREE.NoBlending,
  });
  const copy = new THREE.ShaderMaterial({ uniforms: { t: { value: big.texture } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vUv); }', depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy); quad.frustumCulled = false;
  const scene = new THREE.Scene(), flat = new THREE.Scene(); flat.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), one = new THREE.Camera();
  const prev = renderer.getRenderTarget(), pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.autoClear = false;
  list.forEach((m, layer) => {
    const geo = m.geometry || m.lods[0], p = geo.attributes.position, cy = m.height * 0.5;
    let R = 0; for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getX(i), p.getY(i) - cy, p.getZ(i)));
    const s = R * 1.03;
    m.imp = { layer, S: s, cy, w: m.radius * 1.03, h: cy * 1.04 };
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.near = 0.1; cam.far = s * 4; cam.updateProjectionMatrix();
    mat.uniforms.uS.value = s; mat.uniforms.uCy.value = cy; mat.uniforms.uTone.value.fromArray(m.tone || [1, 1, 1]);
    for (const [rt, out] of [[rtA, 0], [rtN, 1]]) {
      mat.uniforms.uOut.value = out;
      renderer.setRenderTarget(big);
      renderer.setClearColor(out ? 0x808080 : 0x000000, out ? 0.5 : 0);   // profondeur de fond : le plan médian (pas de parallaxe)
      renderer.clear(true, true, false);
      for (let j = 0; j < FRAMES; j++) for (let i = 0; i < FRAMES; i++) {
        const f = frameBasis(i, j);
        mat.uniforms.uNdir.value.fromArray(f.n);
        cam.position.set(f.n[0] * s * 2, cy + f.n[1] * s * 2, f.n[2] * s * 2);
        cam.up.fromArray(f.u); cam.lookAt(0, cy, 0); cam.updateMatrixWorld();
        big.viewport.set(i * px * SS, j * px * SS, px * SS, px * SS); big.scissor.copy(big.viewport); big.scissorTest = true;
        renderer.setRenderTarget(big);
        renderer.render(scene, cam);
      }
      big.viewport.set(0, 0, W * SS, W * SS); big.scissorTest = false;
      renderer.setRenderTarget(rt, layer);
      renderer.render(flat, one);
    }
    scene.remove(mesh);
  });
  renderer.autoClear = auto; renderer.setRenderTarget(prev); renderer.setClearColor(pc, pa);
  big.dispose(); mat.dispose(); copy.dispose(); quad.geometry.dispose();
  return { A: rtA.texture, N: rtN.texture, rts: [rtA, rtN] };
}

/* ---------------------------------------------------------------- matériau */

const VERT_PARS = GUST + LODFADE + OCT + /* glsl */`
attribute vec4 iPos;       // centre du pied (m), échelle
attribute vec4 iPar;       // cosinus et sinus de la rotation, couche + 100 × (0 feuillu, 1 persistant, 2 mélèze), étirement vertical
attribute vec4 iTint;      // teinte, tirage 0–1
attribute vec4 iBox;       // demi-côté du cadre, demi-hauteur, demi-largeur (m, modèle), rayon d'ombre
uniform vec4 uRange;
uniform vec3 uCamV, uSunV;
uniform float uShadowV;
varying vec4 vF0, vF1, vF2;     // uv dans la vue, décalage de parallaxe par unité de profondeur
flat varying vec4 vC01; flat varying vec4 vC2W;   // cases des trois vues ; poids
flat varying vec4 vTintF; flat varying vec4 vRot;  // rotation, couche, nature
flat varying float vShR;                            // rayon d'ombre (m)
flat varying vec4 vSunI;                            // soleil dans le repère de la photo dominante (droite, haut, vers l'objectif) ; côté du cadre (m)
varying float vFadeV;
vec3 impP, impN;
void impFrame(vec2 c, vec3 cam, vec3 v, float S, out vec4 f) {
  vec3 n, r, u; impBasis(c, n, r, u);
  // intersection du rayon de vue avec le plan de la photo
  float dn = dot(v, n), t = -dot(cam, n) / min(dn, -0.05);
  vec3 q = cam + v * t;
  f = vec4(vec2(dot(q, r), dot(q, u)) / (2.0 * S) + 0.5, vec2(dot(v, r), dot(v, u)) / min(dn, -0.05));
}
`;
const VERT_MAIN = /* glsl */`
{
  vFadeV = lodFade(length(iPos.xyz - uCamV), uRange, h12(iPos.xz * 0.713 + 1.7));   // même tirage que le modèle qu'il relaie
  float S = iBox.x, sc = iPos.w, hs = iPar.w;
  vec3 c = iPos.xyz + vec3(0.0, iBox.y * sc * hs, 0.0);
  // direction de la vue dans le repère de l'arbre (sans rotation ni échelle) ; dans les ombres, la vue du soleil
  vec3 w = mix(uCamV - c, uSunV * 900.0, uShadowV);
  vec3 cam = vec3(iPar.x * w.x - iPar.y * w.z, w.y / hs, iPar.y * w.x + iPar.x * w.z) / sc;
  vec3 V = normalize(cam); V.y = max(V.y, 0.02); V = normalize(V);
  vec3 r = normalize(vec3(V.z, 0.0, -V.x)), up = cross(V, r);
  float ch = length(V.xz);
  vec3 pO = r * position.x * iBox.z + up * position.y * (iBox.y * ch + iBox.z * V.y);
  vec3 v = normalize(mix(pO - cam, -V, uShadowV));
  vec3 o3 = mix(cam, pO + V * 4.0 * S, uShadowV);
  // cases voisines dans la grille octaédrique et poids du mélange
  vec3 a = V / (abs(V.x) + V.y + abs(V.z));
  vec2 g = (vec2(a.x + a.z, a.z - a.x) * 0.5 + 0.5) * (NF - 1.0), g0 = min(floor(g), NF - 2.0), fr = g - g0;
  vec2 c1 = g0 + (fr.x > fr.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec3 ww = vec3(1.0 - max(fr.x, fr.y), abs(fr.x - fr.y), min(fr.x, fr.y));
  impFrame(g0, o3, v, S, vF0); impFrame(c1, o3, v, S, vF1); impFrame(g0 + 1.0, o3, v, S, vF2);
  vC01 = vec4(g0, c1); vC2W = vec4(g0 + 1.0, ww.x, ww.y);
  {
    vec3 sw = uSunV, n, rr, uu, so = normalize(vec3(iPar.x * sw.x - iPar.y * sw.z, sw.y / hs, iPar.y * sw.x + iPar.x * sw.z));
    impBasis(ww.x > ww.y && ww.x > ww.z ? g0 : ww.y > ww.z ? c1 : g0 + 1.0, n, rr, uu);
    vSunI = vec4(dot(so, rr), dot(so, uu), dot(so, n), 2.0 * S * sc);
  }
  // retour au monde, avec la flexion du tronc au vent
  impP = vec3(iPar.x * pO.x + iPar.y * pO.z, pO.y * hs, -iPar.y * pO.x + iPar.x * pO.z) * sc + c;
  float hh = max(impP.y - iPos.y, 0.0), gu = vegGust(iPos.xz, uTimeV), id = h12(iPos.xz * 0.37);
  if (iBox.w > 0.0) impP.xz += uWindV.xz * (0.0012 * hh * hh / (1.0 + 0.03 * hh)) * (0.10 + uWindV.y) * (0.75 * gu + 0.22 * (0.35 + gu) * sin(uTimeV * (1.15 + 0.5 * id) + id * 6.28));
  if (vFadeV > 1.5 || (uShadowV > 0.5 && abs(vFadeV) < 0.5)) impP = vec3(0.0, -1.0e5, 0.0);
  vRot = vec4(iPar.x, iPar.y, mod(iPar.z, 100.0), floor(iPar.z / 100.0));
  vTintF = iTint; vShR = abs(iBox.w) * sc;
  transformed = impP;
}
`;
const FRAG_COMMON = OCT + DITHER + LODFADE + /* glsl */`
uniform highp sampler2DArray uIA, uIN;
uniform float uCover;
varying vec4 vF0, vF1, vF2; flat varying vec4 vC01, vC2W, vTintF, vRot; varying float vFadeV;
vec3 impUv(vec2 c, vec2 uv) { return vec3((c + clamp(uv, 0.004, 0.996)) / NF, vRot.z); }
`;

// ombre des rameaux voisins : trois pas vers le soleil dans la profondeur photographiée (le fond, au plan médian, n'arrête rien)
const SHADE = /* glsl */`
#ifdef VR_LEAF
#define SHADE0 1
#define SHADE1 2      // téléphone : le pas du milieu seulement
#else
#define SHADE0 0
#define SHADE1 3
#endif
#ifdef IMP_BLEND
#define IMP_N(uv, b) texture(uIN, uv, b)
#else
float impL;      // niveau de détail de la photo, calculé avant tout abandon de point
#define IMP_N(uv, b) textureLod(uIN, uv, impL + b)
#endif
float impShade(vec2 c, vec3 p) {
  float o = 0.0;
  for (int k = SHADE0; k < SHADE1; k++) {
    float t = k == 0 ? 0.014 : k == 1 ? 0.034 : 0.075;
    vec3 q = p + vSunI.xyz * t; float d = IMP_N(impUv(c, q.xy), 0.5).a;
    o = max(o, smoothstep(0.004, 0.022, d - q.z) * smoothstep(0.503, 0.515, d));
  }
  return 1.0 - 0.95 * o;
}
`;

// style animé : de près, la photo agrandie est redessinée. Des ondes en dents de scie, plus fines que ses points, découpent le feuillage en petites
// pointes ; puis son contour est coupé net, à la finesse de l'écran. leafy : 1 quand la photo est agrandie, 0 quand elle est réduite.
const IMP_LEAFY = /* glsl */`          { float px = float(textureSize(uIA, 0).x) / NF, s = length(vec2(dFdx(f.x), dFdy(f.x))) * px; leafy = 1.0 - smoothstep(0.30, 0.75, s);
            vec2 q = f.xy * px * 0.26 + vTintF.a * 17.0, a = abs(fract(vec2(q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6)) - 0.5), b = abs(fract(vec2(q.x * 1.1 - q.y * 1.5, q.y * 1.2 + q.x * 1.4) + a.yx) - 0.5);
            f.xy += (a + 0.8 * b - 0.45) * (3.6 * leafy / px); }
`;
const IMP_CRISP = '        al = mix(al, clamp((impA.a - 0.46) / max(fwidth(impA.a), 0.02) + 0.5, 0.0, 1.0), leafy);\n';

// style animé (js/anime.js) : trois tons d'après le côté éclairé du houppier et ses creux
const IMP_ANIME = /* glsl */`          {
            vec3 q = deep.xyz * 2.0 - 1.0; q = normalize(vec3(vRot.x * q.x + vRot.y * q.z, q.y, -vRot.y * q.x + vRot.x * q.z) + vec3(0.0, 1e-3, 0.0));
            float tn = (dot(normalize(q + 0.45 * impNorm), uSunV) * 0.5 + 0.5) * 0.72 + 0.30 * (impOcc - 0.35);
            vec3 o = leafI > 0.5 || dot(c, vec3(0.33)) > 0.3 ? anLeaf(c, tn, sh) : anLit(vec3(0.075, 0.055, 0.050), nl, sh, 1.0);
            if (uLtN > 0.5) o += c * anLamps(-vViewPosition, (viewMatrix * vec4(impNorm, 0.0)).xyz);
            gl_FragColor = vec4(liteEnc(o * vAirT + vAirL.rgb), al); return;
          }
`;

/**
 * Matériau des imposteurs d'une couronne de distances. o : {engine, u, tex {A, N}, range (Vector4), blend (true : trois vues avec
 * parallaxe jusqu'à near mètres ; au-delà et sinon, la vue la plus proche)}. Rend {material, depth}.
 */
export function makeImpostorMaterial(o) {
  const { engine, u, tex } = o, S = engine.shared;
  const uni = {
    uTimeV: u.uTime, uWindV: u.uWind, uAutumn: u.uAutumn, uBare: u.uBare, uRange: { value: o.range }, uCamV: S.uCamPos, uSunV: u.uLightDir, uDitF: S.uFrame, uDitJ: S.uJitter, uIA: { value: tex.A }, uIN: { value: tex.N },
    uCover: { value: engine.rtScene.samples > 1 ? 1 : 0 }, uSnowV: u.uSnow, uWetV: u.uWet, uShadowV: { value: 0 },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true });
  const vertex = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uni);
    vertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_COMMON + SEASON + 'uniform float uSnowV, uWetV; uniform vec3 uSunV; flat varying float vShR; flat varying vec4 vSunI; float impSun, impOcc, impDeep; vec3 impNorm; vec4 impA;' + SHADE)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + TRANSMISSION)
      .replace('#include <map_fragment>', /* glsl */`
        if (vegFade(vFadeV, gl_FragCoord.xy)) discard;
        vec4 iN, deep;${ANIME ? ' float leafy = 0.0;' : ''}
        #ifdef IMP_BLEND
        {
          vec3 w = vec3(vC2W.z, vC2W.w, 1.0 - vC2W.z - vC2W.w); w = w * w * w; w /= w.x + w.y + w.z;   // la vue dominante garde son détail
          vec2 u0 = vF0.xy + vF0.zw * (texture(uIN, impUv(vC01.xy, vF0.xy)).a - 0.5);
          vec2 u1 = vF1.xy + vF1.zw * (texture(uIN, impUv(vC01.zw, vF1.xy)).a - 0.5);
          vec2 u2 = vF2.xy + vF2.zw * (texture(uIN, impUv(vC2W.xy, vF2.xy)).a - 0.5);
          impA = texture(uIA, impUv(vC01.xy, u0)) * w.x + texture(uIA, impUv(vC01.zw, u1)) * w.y + texture(uIA, impUv(vC2W.xy, u2)) * w.z;
          iN = texture(uIN, impUv(vC01.xy, u0)) * w.x + texture(uIN, impUv(vC01.zw, u1)) * w.y + texture(uIN, impUv(vC2W.xy, u2)) * w.z;
          bool d0 = w.x > w.y && w.x > w.z, d1 = w.y > w.z; vec2 c = d0 ? vC01.xy : d1 ? vC01.zw : vC2W.xy, ud = d0 ? u0 : d1 ? u1 : u2;   // vue dominante
          deep = texture(uIN, impUv(c, ud), 2.5);
          impSun = impShade(c, vec3(ud, texture(uIN, impUv(c, ud)).a));
        }
        #else
        vec2 cI; vec4 f;
        {
          vec3 w = vec3(vC2W.z, vC2W.w, 1.0 - vC2W.z - vC2W.w);
          f = w.x > w.y && w.x > w.z ? vF0 : w.y > w.z ? vF1 : vF2;
          cI = w.x > w.y && w.x > w.z ? vC01.xy : w.y > w.z ? vC01.zw : vC2W.xy;
${ANIME ? IMP_LEAFY : ''}          impA = texture(uIA, impUv(cI, f.xy));
          vec2 gx = dFdx(f.xy), gy = dFdy(f.xy); impL = 0.5 * log2(max(max(dot(gx, gx), dot(gy, gy)), 1.0e-12)) + log2(float(textureSize(uIN, 0).x) / NF);
        }
        #endif
        // couverture proportionnelle, tirée au pixel : le houppier reste ajouré et garde sa densité à toute distance
        float al = clamp(impA.a * 1.32 - 0.22 + (vegNoise(gl_FragCoord.xy + vTintF.a * 71.0) - 0.5) * 0.5, 0.0, 1.0);
        #ifdef VR_LITE
        al = clamp(al - 1.1 * (1.0 - lodPart(vFadeV)), 0.0, 1.0);      // le houppier s'ajoure depuis ses bords, d'après la photo
        #endif
${ANIME ? IMP_CRISP : ''}        if (uCover < 0.5) al = step(0.5, al);
        if (al < 0.03) discard;
        diffuseColor.a = al;
        #ifndef IMP_BLEND
        // la moitié du cadre est vide : relief et ombres ne sont lus que là où il reste de l'arbre ; au loin, l'ombre des rameaux n'est plus qu'un ton moyen
        iN = IMP_N(impUv(cI, f.xy), 0.0); deep = IMP_N(impUv(cI, f.xy), 2.5);
        #ifdef VR_LEAF
        float farI = smoothstep(120.0, 180.0, length(vViewPosition)); impSun = 0.8;
        if (farI < 1.0) impSun = mix(impShade(cI, vec3(f.xy, iN.a)), impSun, farI);
        #else
        impSun = impShade(cI, vec3(f.xy, iN.a));
        #endif
        #endif
        vec3 ic = impA.rgb / max(impA.a, 0.02); ic *= ic;
        // creux entre les branches : en retrait de la profondeur moyenne voisine, donc à l'ombre des rameaux de devant
        impOcc = smoothstep(-0.018, 0.014, iN.a - deep.a); ic *= mix(0.28, 1.05, impOcc);
        // feuilles ou écorce : la couleur le dit (vert plus fort que le rouge)
        float leafI = smoothstep(1.02, 1.25, ic.g / max(ic.r, 1e-3));
        ic *= mix(vec3(1.0), vTintF.rgb, leafI);
        if (vRot.w != 1.0) ic = mix(ic, seasonLeaf(ic, vTintF.a, step(1.5, vRot.w)), leafI);
        impNorm = iN.xyz * 2.0 - 1.0 + (iN.xyz - deep.xyz) * 3.0;   // la moyenne des vues lisse les branches : leur relief est rétabli
        impDeep = (iN.a - 0.5) * vSunI.w;
        impNorm = normalize(vec3(vRot.x * impNorm.x + vRot.y * impNorm.z, impNorm.y, -vRot.y * impNorm.x + vRot.x * impNorm.z) + vec3(0.0, 1e-3, 0.0));
        ic = mix(ic, vec3(0.78, 0.82, 0.88), uSnowV * smoothstep(0.1, 0.7, impNorm.y) * 0.6);
        diffuseColor.rgb = ic * (1.0 - 0.25 * uWetV);
        #ifdef VR_LEAF
        if (${ANIME ? 'true' : 'uLtN < 0.5'}) {
          // téléphone, sans lampe alentour : la même lumière en quelques produits, sans les brillances (un vingtième de la clarté d'un houppier vu de loin)
          vec3 c = diffuseColor.rgb, lv = (viewMatrix * vec4(uSunV, 0.0)).xyz;
          float oc = mix(0.22, 0.80, impOcc), nl = dot(impNorm, uSunV), vl = max(dot(normalize(vViewPosition), -lv), 0.0), v3 = vl * vl * vl, sh = vAirL.a * impSun;
          if (sh > 0.002) sh *= leafShadow(lv * vShR - vViewPosition * (1.0 - impDeep / length(vViewPosition)));
${ANIME ? IMP_ANIME : ''}          vec3 tr = c * vec3(0.8525, 0.7975, 0.3025) * ((1.0 - 0.75 * smoothstep(0.16, 0.40, c.b)) * (0.35 + 0.65 * impOcc) * impSun * leafI);
          c = uLightColor * (sh * RECIPROCAL_PI) * (c * max(nl, 0.0) + tr * (clamp(0.45 - 0.55 * nl, 0.0, 1.0) * (0.55 + 2.6 * v3 * v3))) + ambWorld(impNorm) * (c * (0.97 * oc) + 0.022 * oc * oc);
          gl_FragColor = vec4(liteEnc(c * vAirT + vAirL.rgb), al); return;
        }
        #endif`)
      // ombre reçue : lue du côté du soleil, à la profondeur photographiée du houppier (sinon le panneau tourné vers la lumière couperait l'arbre en deux)
      .replace('#include <lights_fragment_begin>', 'vec3 impVP = vViewPosition * (1.0 - impDeep / length(vViewPosition)) - (viewMatrix * vec4(uSunV, 0.0)).xyz * vShR;\n#define vViewPosition impVP\n#include <lights_fragment_begin>\n#undef vViewPosition')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.72;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(impNorm, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        vegTrans = diffuseColor.rgb * (1.0 - 0.75 * smoothstep(0.16, 0.40, diffuseColor.b)) * vec3(1.55, 1.45, 0.55) * 0.55 * (0.35 + 0.65 * impOcc) * impSun * leafI;
        material.specularColor *= 0.45; material.specularColorBlended *= 0.45; material.specularF90 *= 0.2;`)
      // mêmes occultations que l'arbre proche (veg-material.js) : creux du houppier sans ciel, rameaux à l'ombre de leurs voisins
      .replace('#include <aomap_fragment>', `
        { float oc = mix(0.22, 0.80, impOcc); reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectSpecular *= oc * oc; reflectedLight.directDiffuse *= impSun; reflectedLight.directSpecular *= impSun; }`);
  };
  m.defines = Object.assign(m.defines || {}, o.blend ? { IMP_BLEND: 1 } : {});
  m.customProgramCacheKey = () => 'imposteur' + (o.blend ? '3' : '1');
  engine.prepare(m, { kind: KIND.FOLIAGE, air: true, leaf: true });

  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uni, { uShadowV: { value: 1 } });
    vertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_COMMON)
      .replace('#include <map_fragment>', `{
        vec3 w = vec3(vC2W.z, vC2W.w, 1.0 - vC2W.z - vC2W.w);
        vec4 f = w.x > w.y && w.x > w.z ? vF0 : w.y > w.z ? vF1 : vF2;
        vec2 c = w.x > w.y && w.x > w.z ? vC01.xy : w.y > w.z ? vC01.zw : vC2W.xy;
        if (texture(uIA, impUv(c, f.xy)).a < 0.42) discard; }`);
  };
  depth.customProgramCacheKey = () => 'imposteur-ombre';
  return { material: m, depth };
}

/* ---------------------------------------------------------------- instances */

const EVER = (o) => (o.larch ? 2 : o.evergreen ? 1 : 0);

/** Maillage d'une cellule d'imposteurs : n arbres décrits par put(k, set) ; set(x, y, z, échelle, rotation, modèle, r, g, b, étirement, tirage). */
export class ImpostorCell {
  constructor(n, material, depth) {
    this.n = 0;
    const F = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.a = { iPos: F(), iPar: F(), iTint: F(), iBox: F() };
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', QUAD_P); g.setAttribute('normal', QUAD_N); g.setAttribute('uv', QUAD_U); g.setIndex(QUAD_I);
    for (const k in this.a) g.setAttribute(k, this.a[k]);
    this.box = new THREE.Box3();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
  }

  push(x, y, z, sc, yaw, m, r, g, b, hs, rnd) {
    const o = this.n++ * 4, A = this.a, I = m.imp;
    A.iPos.array.set([x, y, z, sc], o);
    A.iPar.array.set([Math.cos(yaw), Math.sin(yaw), I.layer + 100 * (m.o ? EVER(m.o) : m.ever || 0), hs], o);
    A.iTint.array.set([r, g, b, rnd], o);
    A.iBox.array.set([I.S, I.cy, I.w, m.clump ? -I.w * 0.4 : I.w * 0.9], o);
    this.box.expandByPoint(_p.set(x, y, z)); this.box.expandByPoint(_p.set(x, y + 2 * I.cy * sc * hs, z));
  }

  done() {
    const g = this.geometry;
    g.instanceCount = this.n;
    this.box.expandByScalar(8);
    g.boundingBox = this.box; g.boundingSphere = this.box.getBoundingSphere(new THREE.Sphere());
    return this;
  }

  dispose() { this.geometry.dispose(); }
}
const _p = new THREE.Vector3();
const QUAD_P = new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3);
const QUAD_N = new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3);
const QUAD_U = new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2);
const QUAD_I = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
