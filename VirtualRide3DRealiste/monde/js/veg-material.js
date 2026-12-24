/* Virtual Ride 3D Réaliste — matériau commun de la végétation modélisée (arbres, arbustes, plantes) : écorce et feuillage dans un seul
   programme, donc un seul appel de dessin par modèle.
   Ombrage du feuillage : double face, normale gonflée du houppier et relief des feuilles, occlusion interne, lumière qui traverse les
   limbes (transmission selon l'épaisseur, avec les ombres), brillance cireuse. Le bord des feuilles est lissé par « alpha-to-coverage » ;
   deux niveaux de détail se fondent par un tramage complémentaire (aucun saut, aucune transparence).
   Vent hiérarchique, façon Pivot Painter : le tronc plie, chaque branche tourne autour de son pivot, chaque rameau et chaque feuille
   frémissent à leur phase ; les rafales (vegGust) sont les mêmes pour les arbres, l'herbe et les ombres portées. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { KIND } from './gbuffer.js';
import { NOISE } from './glsl.js';
import { BARK } from './textures.js';
import { ALPHA_CUT, LAYER, LAYERS } from './veg-atlas.js';
import { SHADOW_GLSL, SHADOW_LEAF } from './shadows.js';
import { LEAF_VERT } from './mat-lite.js';

/** Gain de couverture d'un rameau vu de loin (feuilles plus petites qu'un pixel) : ramure serrée des résineux, ajourée des feuillus et du mélèze. */
export const FAR_GAIN = `float farGain(float layer) { return layer > ${LAYER.SPRUCE - 0.5} && layer < ${LAYER.CYPRESS + 0.5} && abs(layer - ${LAYER.LARCH.toFixed(1)}) > 0.5 ? 1.5 : 1.05; }
`;

/** Rafales : champ de bruit qui avance avec le vent (0 : accalmie, 1 : rafale) ; uWindV = (direction x, force 0–1,6, direction z). */
export const GUST = NOISE + /* glsl */`
#ifndef VR_GUST
#define VR_GUST
uniform float uTimeV;
uniform vec3 uWindV;
float vegGust(vec2 xz, float t) {
  vec2 q = xz - uWindV.xz * t * (3.0 + 8.0 * uWindV.y);
  return smoothstep(0.22, 0.85, vnoise(q * 0.027) * 0.7 + vnoise(q * 0.13 + 7.3) * 0.35);
}
#endif
`;

/** Déplacement dû au vent dans le repère de l'objet : P position, piv pivot, wBr flexion de branche, sway souplesse, ph phase. */
export const TREE_WIND = GUST + /* glsl */`
vec3 treeWind(vec3 P, vec4 piv, float sway, float ph, vec3 ip, vec3 wd, float t) {
  float g = vegGust(ip.xz, t), k = 0.10 + uWindV.y, id = h12(ip.xz * 0.37);
  float h = max(P.y, 0.0);
  float w1 = 1.15 + 0.5 * id;
  vec3 off = wd * (0.0012 * h * h / (1.0 + 0.03 * h)) * k * (0.75 * g + 0.22 * (0.35 + g) * sin(t * w1 + id * 6.28));
  float a = piv.w * piv.w * min(length(P - piv.xyz), 6.0), s1 = sin(t * (1.5 + 1.2 * ph) + ph * 6.283 + id * 9.0);
  off += (wd * 0.055 * g + vec3(0.0, 0.050, 0.0) * s1 * (0.35 + g)) * a * k;
  float amp = sway * (0.010 + 0.050 * k * (0.25 + g));
  off += amp * vec3(sin(t * 3.1 + ph * 40.0), 0.7 * cos(t * 2.6 + ph * 25.0), sin(t * 3.7 + ph * 31.0));
  off += sway * 0.010 * k * (0.2 + g) * vec3(sin(t * 12.0 + (P.x + P.y) * 9.0 + ph * 60.0), cos(t * 10.0 + P.z * 9.0), 0.0);
  return off;
}
`;

/** Tramage par pixel (bruit à gradient entrelacé ; uniformes uDitF : engine.shared.uFrame, uDitJ : engine.shared.uJitter) : fondu entre deux niveaux ; f > 0 : on garde f, f < 0 : le complément. */
export const DITHER = /* glsl */`
#ifndef VR_VDITHER
#define VR_VDITHER
#ifdef VR_LITE
// moteur léger : rien ne lisse un motif fixe à l'écran, il fourmille dès qu'on avance ; ni bruit ni trame
float vegNoise(vec2 px) { return 0.5; }
bool vegFade(float f, vec2 px) { return false; }
#else
uniform float uDitF; uniform vec2 uDitJ;      // rang et gigue de l'image : le motif change à chaque image si l'accumulation temporelle le lisse
float vegNoise(vec2 px) { return fract(52.9829189 * fract(dot(px + (dot(uDitJ, uDitJ) > 0.0 ? 5.588238 * mod(uDitF, 32.0) : 0.0), vec2(0.06711056, 0.00583715)))); }
bool vegFade(float f, vec2 px) { return f >= 1.0 ? false : f >= 0.0 ? vegNoise(px) >= f : vegNoise(px) < 1.0 + f; }
#endif
#endif
`;

/** Écorce d'une couche : celle des résineux est la même écorce fissurée, plus serrée et plus rousse (con). */
export const BARK_GLSL = /* glsl */`
vec3 barkUv(vec2 uv, float bl, out bool con) { con = bl == ${BARK.PINE.toFixed(1)}; return con ? vec3(uv * vec2(1.5, 1.25), ${BARK.OAK.toFixed(1)}) : vec3(uv, bl); }
vec3 barkTone(bool con) { return con ? vec3(1.85, 1.38, 1.12) : vec3(1.7); }
`;

/** Fondu d'une instance entre deux niveaux : chacune a son seuil dans la bande (h : tirage), et ne trame que sur 3 % de la distance.
 * R = (entrée x → y, sortie z → w) ; rend f pour vegFade (négatif : entrée), 2 si l'instance est absente. */
export const LODFADE = /* glsl */`
#ifdef VR_LITE
#define LOD_BAND 0.07
#else
#define LOD_BAND 0.03
#endif
/** Moteur léger : part présente (0–1) d'un niveau pendant le passage ; le nouveau est entier avant que l'ancien ne commence à partir. */
float lodPart(float f) { return f > 1.5 ? 0.0 : clamp(2.0 * abs(f), 0.0, 1.0); }
float lodFade(float d, vec4 R, float h) {
  float a = mix(R.x, R.y, h), b = mix(R.z, R.w, h);
  float i = clamp((d - a) / max(abs(a) * LOD_BAND, 0.01) + 0.5, 0.0, 1.0), o = clamp((b - d) / max(b * LOD_BAND, 0.01) + 0.5, 0.0, 1.0);
  return i <= 0.0 || o <= 0.0 ? 2.0 : i < 1.0 ? -i : o;
}
`;

/** Couleurs d'automne d'un feuillage : essence jaune, orange ou rousse selon l'arbre (r : tirage 0–1). */
export const SEASON = /* glsl */`
uniform float uAutumn;
vec3 seasonLeaf(vec3 c, float r, float larch) {
  vec3 aut = r < 0.36 ? vec3(0.42, 0.26, 0.030) : r < 0.62 ? vec3(0.40, 0.135, 0.022) : r < 0.80 ? vec3(0.24, 0.115, 0.032) : vec3(0.20, 0.17, 0.030);
  aut = mix(aut, vec3(0.46, 0.27, 0.035), larch);
  float k = uAutumn * smoothstep(0.05, 0.6, fract(r * 7.13) * 0.8 + uAutumn * 0.55);
  float l = dot(c, vec3(0.3, 0.6, 0.1)) / 0.075;
  return mix(c, aut * clamp(l, 0.25, 1.9) * 0.62, k);
}
`;

/** Lumière qui traverse le feuillage : remplace RE_Direct, donc suit les ombres et toutes les lumières. */
export const TRANSMISSION = /* glsl */`
vec3 vegTrans = vec3(0.0);
void RE_Direct_Veg(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float nl = dot(geometryNormal, directLight.direction), vl = saturate(dot(-geometryViewDir, directLight.direction));
  // limbe éclairé par derrière : part diffuse, plus un lobe vers l'avant quand on regarde vers la lumière
  float back = saturate(0.45 - 0.55 * nl) * (0.55 + 2.6 * pow(vl, 6.0));
  reflectedLight.directDiffuse += directLight.color * vegTrans * back * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Veg
`;

const DECID = Array.from({ length: LAYERS }, (_, l) => ([LAYER.OAK, LAYER.BEECH, LAYER.BIRCH, LAYER.POPLAR, LAYER.WILLOW, LAYER.FRUIT, LAYER.BUSH, LAYER.VINE].includes(l) ? 1 : l === LAYER.LARCH ? 2 : 0));

const VERT_PARS = TREE_WIND + LODFADE + /* glsl */`
attribute vec4 aMat, aPiv;
uniform float uBare;
uniform vec4 uRange;          // niveau de détail : fondu d'entrée (x → y) et de sortie (z → w), en mètres
uniform vec3 uCamV;
uniform float uDecid[${LAYERS}];
varying vec2 vUvV; varying float vAoV; varying float vRandV; varying float vFadeV;
flat varying float vLayV; flat varying float vCardV;
#ifdef VEG_PLANT
attribute float iLay;         // couche de l'atlas donnée par l'instance (plantes du sol)
#define LAY_V (aMat.x > -0.5 ? iLay : aMat.x)
#else
#define LAY_V aMat.x
#endif
`;
// position animée ; la distance de l'instance à la caméra (pas à la lumière, dans la passe des ombres) règle le fondu
const VERT_MAIN = /* glsl */`
vec3 ipV = instanceMatrix[3].xyz;
float s2V = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
vec3 wdV = vec3(dot(instanceMatrix[0].xyz, vec3(uWindV.x, 0.0, uWindV.z)), 0.0, dot(instanceMatrix[2].xyz, vec3(uWindV.x, 0.0, uWindV.z))) / max(s2V, 1e-4);
vUvV = uv; vAoV = aMat.y; vLayV = LAY_V;
vCardV = 0.80 + 0.42 * fract(aMat.w * 13.7);        // clarté propre à chaque rameau
vRandV = h12(ipV.xz * 1.37 + 3.1);
vec3 offV = treeWind(transformed, aPiv, aMat.z, aMat.w, ipV, wdV * sqrt(s2V), uTimeV);
transformed += offV;
{
  // arbres nus : les rameaux feuillés tombent un à un
  float dec = LAY_V > -0.5 ? uDecid[int(LAY_V + 0.5)] : 0.0;
  if (dec > 0.5 && fract(aMat.w * 7.77 + vRandV) < uBare * (0.75 + 0.35 * vRandV)) transformed = aPiv.xyz;
  float dV = length(ipV - uCamV);
  #ifdef VEG_PLANT
  // les plantes du sol rapetissent avant de disparaître, et devant l'objectif (caméras posées dans l'herbe)
  float gV = (1.0 - smoothstep(uRange.z, uRange.w, dV)) * smoothstep(0.9, 4.0, dV); vFadeV = 1.0; transformed *= gV;
  if (gV <= 0.0) transformed = vec3(0.0, -1.0e5, 0.0);
  #else
  vFadeV = lodFade(dV, uRange, h12(ipV.xz * 0.713 + 1.7));
  #ifdef VR_LITE
  // les rameaux poussent ou se retirent un à un sur leur branche, le bois change d'un coup, au milieu du passage : rien n'est tramé à l'écran
  float pV = lodPart(vFadeV);
  if (LAY_V > -0.5) transformed = mix(aPiv.xyz, transformed, clamp(pV * 1.7 - 0.7 * fract(aMat.w * 5.31), 0.0, 1.0));
  else if (abs(vFadeV) < 0.5) vFadeV = 2.0;
  #endif
  if (vFadeV > 1.5) transformed = vec3(0.0, -1.0e5, 0.0);
  #endif
}
`;
// téléphone (moteur léger, palier Mobile) : lumière des feuilles calculée aux sommets
const LEAF_PARS = `
#ifdef VR_LEAF
uniform float uWetV;
${SHADOW_GLSL}${SHADOW_LEAF}${LEAF_VERT}
#endif
`;
const LEAF_MAIN = /* glsl */`
#ifdef VR_LEAF
vLfD = vLfT = vLfS = vec3(0.0);
if (LAY_V > -0.5 && vFadeV < 1.5) leafLight(normalize(vNormal), mvPosition.xyz, vAoV, 0.66 - 0.23 * uWetV, vAirT, vAirL);
#endif
`;
const FRAG_PARS = DITHER + BARK_GLSL + FAR_GAIN + /* glsl */`
uniform highp sampler2DArray uVA, uVN, uBA, uBB;
uniform float uDecid[${LAYERS}], uCover, uWetV, uSnowV;
varying vec2 vUvV; varying float vAoV; varying float vRandV; varying float vFadeV;
flat varying float vLayV; flat varying float vCardV;
vec4 vegN;
#ifdef VR_LEAF
varying vec3 vLfD, vLfT, vLfS;
#endif
`;

// style animé (js/anime.js) : feuilles en trois tons, bois en deux
const LEAF_ANIME = /* glsl */`{
          vec3 c = diffuseColor.rgb, N = normalize(vNormal), o;
          if (vegLeaf) o = anLeaf(c, vLfD.x + 0.10 * (vCardV - 1.0), vLfD.y);
          if (vegLeaf) o *= 0.80 + 0.20 * floor(3.0 * fract(vCardV * 37.7));      // un ton par rameau : ils se détachent les uns des autres
          else { float sh = vAirL.a; if (sh > 0.002) sh *= leafShadow(-vViewPosition); o = anLit(c * 1.15 + 0.012, dot(N, (viewMatrix * vec4(uLightDir, 0.0)).xyz), sh, mix(0.6, 1.0, vAoV)); }
          if (uLtN > 0.5) o += c * anLamps(-vViewPosition, N);
          gl_FragColor = vec4(liteEnc(o * vAirT + vAirL.rgb), diffuseColor.a); return;
        }
        `;

/**
 * Matériau d'un niveau de détail. o : {engine, u (uniformes de l'atmosphère), atlas {A, N}, bark {A, B}, range (THREE.Vector4), motion (vitesse des sommets
 * pour l'accumulation temporelle), plant (couche donnée par l'instance)}.
 * Rend {material, depth} ; depth : ombre portée, animée et découpée comme le modèle.
 */
export function makeVegMaterial(o) {
  const { engine, u } = o, S = engine.shared;
  const uni = {
    uTimeV: u.uTime, uWindV: u.uWind, uAutumn: u.uAutumn, uBare: u.uBare, uRange: { value: o.range }, uCamV: S.uCamPos, uDecid: { value: DECID },
    uVA: { value: o.atlas.A }, uVN: { value: o.atlas.N }, uBA: { value: o.bark.A }, uBB: { value: o.bark.B }, uCover: { value: engine.rtScene.samples > 1 ? 1 : 0 }, uWetV: u.uWet, uSnowV: u.uSnow, uDtV: S.uDt, uDitF: S.uFrame, uDitJ: S.uJitter,
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uni);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uDtV;\n' + VERT_PARS + LEAF_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + LEAF_MAIN)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN + (o.motion ? 'gMotion = mat3(instanceMatrix) * (offV - treeWind(position, aPiv, aMat.z, aMat.w, ipV, wdV * sqrt(s2V), uTimeV - uDtV));\n' : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + SEASON)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + TRANSMISSION)
      .replace('#include <color_fragment>', '')
      .replace('#include <map_fragment>', /* glsl */`
        if (vegFade(vFadeV, gl_FragCoord.xy)) discard;
        bool vegLeaf = vLayV > -0.5;
        float vegDec = 0.0;
        if (vegLeaf) {
          vec3 tc = vec3(vUvV, floor(vLayV + 0.5));
          vec4 a = texture(uVA, tc);
          #ifdef VR_LEAF
          vegN = vec4(0.5, 0.5, 0.62, 0.8);      // téléphone : feuilles sans relief propre, moyennes de la carte
          #else
          vegN = texture(uVN, tc);
          #endif
          // bord net à toutes les distances, réparti sur les échantillons du pixel
          float al = clamp((a.a - ${ALPHA_CUT.toFixed(2)}) / max(fwidth(a.a), 0.02) + 0.5, 0.0, 1.0);
          // feuilles plus petites qu'un pixel : le rameau reste ajouré (couverture tirée au pixel), il ne devient pas une plaque
          vec2 gx = dFdx(vUvV), gy = dFdy(vUvV);
          float lv = 0.5 * log2(max(dot(gx, gx), dot(gy, gy)) * float(textureSize(uVA, 0).x * textureSize(uVA, 0).x) + 1e-9);
          al = mix(al, clamp(a.a * farGain(vLayV) + (vegNoise(gl_FragCoord.xy + vCardV * 71.0) - 0.5) * 0.45, 0.0, 1.0), smoothstep(1.4, 3.2, lv));
          if (uCover < 0.5) al = step(0.5, al);
          if (al < 0.03) discard;
          diffuseColor.a = al;
          vegDec = uDecid[int(vLayV + 0.5)];
          vec3 c = a.rgb * a.rgb;
          if (vegDec > 0.5) c = seasonLeaf(c, vRandV, step(1.5, vegDec));
          // envers des feuilles : plus clair, plus mat
          if (!gl_FrontFacing) c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.0, 1.12, 0.9), 0.22) * 1.12;
          diffuseColor.rgb = c * vColor.rgb * vCardV;
          diffuseColor.rgb *= mix(0.50, 1.0, vAoV);
        } else {
          float bl = floor(-vLayV - 0.5);
          bool con; vec3 bc = barkUv(vUvV, bl, con);
          vec4 a = texture(uBA, bc);
          vegN = texture(uBB, bc);
          diffuseColor.rgb = a.rgb * a.rgb * barkTone(con) * mix(vec3(1.0), vColor.rgb, 0.4) * mix(0.45, 1.0, vAoV);
          diffuseColor.a = 1.0;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uSnowV * smoothstep(0.35, 0.8, normalize(vNormal * mat3(viewMatrix)).y) * (vegLeaf ? 0.75 * vAoV : 0.6));
        diffuseColor.rgb *= 1.0 - 0.25 * uWetV;
        #ifdef VR_LEAF
        ${ANIME ? LEAF_ANIME : ''}if (vegLeaf && uLtN < 0.5) {      // une lampe alentour (js/lights.js) : éclairage complet
          vec3 c = diffuseColor.rgb;
          gl_FragColor = vec4(liteEnc(c * (vLfD + vLfT * vec3(0.961, 0.899, 0.341) * ((1.0 - 0.75 * smoothstep(0.16, 0.40, c.b)) * (0.35 + 0.65 * vAoV))) + vLfS), diffuseColor.a);
          return;
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = (vegLeaf ? 0.66 : vegN.z) * (1.0 - 0.35 * uWetV);')
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize(vNormal);
        #ifdef VR_LEAF
        if (!vegLeaf)
        #endif
        {
          vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition); vec2 du1 = dFdx(vUvV), du2 = dFdy(vUvV);
          vec3 p2 = cross(dp2, normal), p1 = cross(normal, dp1);
          vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
          float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
          vec2 tn = vegN.xy * 2.0 - 1.0;
          normal = normalize(normal + (T * tn.x + B * tn.y) * im * (vegLeaf ? 0.75 : 1.1));
        }
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        vegTrans = vegLeaf ? diffuseColor.rgb * (1.0 - 0.75 * smoothstep(0.16, 0.40, diffuseColor.b)) * vec3(1.55, 1.45, 0.55) * vegN.z * (0.35 + 0.65 * vAoV) : vec3(0.0);
        material.specularColor *= vegLeaf ? 0.9 * vAoV : 0.6;
        material.specularColorBlended *= vegLeaf ? 0.9 * vAoV : 0.6;
        material.specularF90 *= vegLeaf ? 0.25 * vAoV : 0.6;      // sans quoi la cime d'un houppier blanchit à contre-jour`)
      .replace('#include <aomap_fragment>', `
        { float oc = vAoV * (vegLeaf ? mix(0.6, 1.0, vegN.w) : vegN.w);
          reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectSpecular *= oc * oc; reflectedLight.directDiffuse *= mix(0.72, 1.0, vAoV); }`);
  };
  if (o.plant) m.defines.VEG_PLANT = 1;
  m.customProgramCacheKey = () => 'veg-' + (o.motion ? 'm' : 's') + (o.plant ? 'p' : '');
  engine.prepare(m, { kind: KIND.FOLIAGE, air: true, leaf: true });

  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uni, { uRange: { value: new THREE.Vector4(-2, -1, 1e8, 2e8) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uVA; varying vec2 vUvV; flat varying float vLayV;')
      .replace('#include <map_fragment>', `if (vLayV > -0.5 && texture(uVA, vec3(vUvV, floor(vLayV + 0.5))).a < ${ALPHA_CUT.toFixed(2)}) discard;`);
  };
  depth.customProgramCacheKey = () => 'veg-ombre';
  return { material: m, depth };
}
