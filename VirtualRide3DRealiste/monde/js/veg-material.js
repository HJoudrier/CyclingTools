/* Virtual Ride 3D Réaliste — matériau commun de la végétation modélisée (arbres, arbustes, plantes) : écorce et feuillage dans un seul
   programme, donc un seul appel de dessin par modèle.
   Ombrage du feuillage : double face, normale gonflée du houppier et relief des feuilles, occlusion interne, lumière qui traverse les
   limbes (transmission selon l'épaisseur, avec les ombres), brillance cireuse. Le bord des feuilles est lissé par « alpha-to-coverage » ;
   deux niveaux de détail se fondent par un tramage complémentaire (aucun saut, aucune transparence).
   Vent hiérarchique, façon Pivot Painter : le tronc plie, chaque branche tourne autour de son pivot, chaque rameau et chaque feuille
   frémissent à leur phase ; les rafales (vegGust) sont les mêmes pour les arbres, l'herbe et les ombres portées. */
import * as THREE from 'three';
import { KIND } from './gbuffer.js';
import { NOISE } from './glsl.js';
import { ALPHA_CUT, LAYER, LAYERS } from './veg-atlas.js';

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
uniform float uDitF; uniform vec2 uDitJ;      // rang et gigue de l'image : le motif change à chaque image si l'accumulation temporelle le lisse
float vegNoise(vec2 px) { return fract(52.9829189 * fract(dot(px + (dot(uDitJ, uDitJ) > 0.0 ? 5.588238 * mod(uDitF, 32.0) : 0.0), vec2(0.06711056, 0.00583715)))); }
bool vegFade(float f, vec2 px) { return f >= 1.0 ? false : f >= 0.0 ? vegNoise(px) >= f : vegNoise(px) < 1.0 + f; }
#endif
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

const VERT_PARS = TREE_WIND + /* glsl */`
attribute vec4 aMat, aPiv;
uniform float uBare;
uniform vec4 uRange;          // niveau de détail : fondu d'entrée (x → y) et de sortie (z → w), en mètres
uniform vec3 uCamV;
uniform float uDecid[${LAYERS}];
varying vec2 vUvV; varying float vAoV; varying float vRandV; varying float vFadeV;
flat varying float vLayV;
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
vRandV = h12(ipV.xz * 1.37 + 3.1);
vec3 offV = treeWind(transformed, aPiv, aMat.z, aMat.w, ipV, wdV * sqrt(s2V), uTimeV);
transformed += offV;
{
  // arbres nus : les rameaux feuillés tombent un à un
  float dec = LAY_V > -0.5 ? uDecid[int(LAY_V + 0.5)] : 0.0;
  if (dec > 0.5 && fract(aMat.w * 7.77 + vRandV) < uBare * (0.75 + 0.35 * vRandV)) transformed = aPiv.xyz;
  float dV = length(ipV - uCamV);
  float inV = clamp((dV - uRange.x) / max(uRange.y - uRange.x, 0.01), 0.0, 1.0), outV = 1.0 - clamp((dV - uRange.z) / max(uRange.w - uRange.z, 0.01), 0.0, 1.0);
  vFadeV = inV < 1.0 ? -inV : outV;
  if (inV <= 0.0 || outV <= 0.0) transformed = vec3(0.0, -1.0e5, 0.0);
}
`;
const FRAG_PARS = DITHER + /* glsl */`
uniform highp sampler2DArray uVA, uVN, uBA, uBB;
uniform float uDecid[${LAYERS}], uCover, uWetV, uSnowV;
varying vec2 vUvV; varying float vAoV; varying float vRandV; varying float vFadeV;
flat varying float vLayV;
vec4 vegN;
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
      .replace('#include <common>', '#include <common>\nuniform float uDtV;\n' + VERT_PARS)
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
          vegN = texture(uVN, tc);
          // bord net à toutes les distances, réparti sur les échantillons du pixel
          float al = clamp((a.a - ${ALPHA_CUT.toFixed(2)}) / max(fwidth(a.a), 0.02) + 0.5, 0.0, 1.0);
          if (uCover < 0.5) al = step(0.5, al);
          if (al < 0.03) discard;
          diffuseColor.a = al;
          vegDec = uDecid[int(vLayV + 0.5)];
          vec3 c = a.rgb * a.rgb;
          if (vegDec > 0.5) c = seasonLeaf(c, vRandV, step(1.5, vegDec));
          // envers des feuilles : plus clair, plus mat
          if (!gl_FrontFacing) c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.0, 1.12, 0.9), 0.22) * 1.12;
          diffuseColor.rgb = c * vColor.rgb;
          diffuseColor.rgb *= mix(0.50, 1.0, vAoV);
        } else {
          float bl = floor(-vLayV - 0.5);
          vec4 a = texture(uBA, vec3(vUvV, bl));
          vegN = texture(uBB, vec3(vUvV, bl));
          diffuseColor.rgb = a.rgb * a.rgb * 1.7 * mix(vec3(1.0), vColor.rgb, 0.4) * mix(0.45, 1.0, vAoV);
          diffuseColor.a = 1.0;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uSnowV * smoothstep(0.35, 0.8, normalize(vNormal * mat3(viewMatrix)).y) * (vegLeaf ? 0.75 * vAoV : 0.6));
        diffuseColor.rgb *= 1.0 - 0.25 * uWetV;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = (vegLeaf ? 0.62 : vegN.z) * (1.0 - 0.35 * uWetV);')
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize(vNormal);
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
        vegTrans = vegLeaf ? diffuseColor.rgb * vec3(1.55, 1.45, 0.55) * vegN.z * (0.35 + 0.65 * vAoV) : vec3(0.0);
        material.specularColor *= vegLeaf ? 0.9 * vAoV : 0.6;
        material.specularColorBlended *= vegLeaf ? 0.9 * vAoV : 0.6;`)
      .replace('#include <aomap_fragment>', `
        { float oc = vAoV * (vegLeaf ? mix(0.6, 1.0, vegN.w) : vegN.w);
          reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectSpecular *= oc * oc; reflectedLight.directDiffuse *= mix(0.72, 1.0, vAoV); }`);
  };
  if (o.plant) m.defines.VEG_PLANT = 1;
  m.customProgramCacheKey = () => 'veg-' + (o.motion ? 'm' : 's') + (o.plant ? 'p' : '');
  engine.prepare(m, { kind: KIND.FOLIAGE });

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
