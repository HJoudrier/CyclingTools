/* Virtual Ride 3D Réaliste — tampon géométrique (G-buffer) : en plus de la couleur HDR, la passe opaque écrit pour chaque pixel
     gNormal (RGB10_A2)  : normale en repère de vue (octaédrique, xy), rugosité (z), nature du pixel (a : voir KIND) ;
     gVelocity (RG16F)   : déplacement à l'écran depuis l'image précédente (uv actuelle − uv précédente, sans la gigue) ;
     gAlbedo (RGBA8)     : couleur de base (racine carrée) et métal (a).
   Tous les matériaux de la passe opaque passent par engine.prepare() (éclairés) ou engine.prepareUnlit() (ciel, objets sans éclairage) :
   WebGL refuse un dessin qui n'écrit pas toutes les sorties.
   Un matériau dont les sommets bougent d'eux-mêmes (coureurs, roues) écrit dans son vertex shader, après project_vertex au plus tard,
   `gMotion = position monde actuelle − position monde de l'image précédente` (m, repère du monde) : le flou de mouvement et
   l'accumulation temporelle suivent alors l'objet. */

/** Nature d'un pixel (alpha de gNormal, 2 bits). */
export const KIND = { SKY: 0, SOLID: 1, FOLIAGE: 2, CHARACTER: 3 };

/** Lecture du G-buffer dans les passes plein écran. */
export const GBUFFER_READ = /* glsl */`
#ifndef VR_GBUFFER
#define VR_GBUFFER
uniform sampler2D tNormal, tVelocity, tAlbedo;
vec3 gOctDecode(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) v.xy = (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
  return normalize(v);
}
vec3 gNormalView(vec2 uv) { return gOctDecode(texture(tNormal, uv).xy); }
float gRoughness(vec2 uv) { return texture(tNormal, uv).z; }
int gKind(vec2 uv) { return int(texture(tNormal, uv).a * 3.0 + 0.5); }
vec3 gBaseColor(vec2 uv) { vec3 a = texture(tAlbedo, uv).rgb; return a * a; }
float gMetal(vec2 uv) { return texture(tAlbedo, uv).a; }
#endif
`;

/** Profondeur linéaire (m, positive devant la caméra ; ciel : 1e5) et positions, dans les passes plein écran. */
export const DEPTH_READ = /* glsl */`
#ifndef VR_DEPTH
#define VR_DEPTH
uniform sampler2D tLinZ;
uniform mat4 uProj, uInvProj, uView, uCamWorld, uViewProj, uPrevViewProj;
uniform vec3 uCamPos;
uniform vec2 uRes, uJitter;      // résolution de rendu (px) ; gigue de l'image (en NDC)
uniform float uFrame, uTimeE;
const float SKY_Z = 9.0e4;
#ifdef VR_LITE
float linZ(vec2 uv) { return 1.0e5; }       // moteur léger (js/lite.js) : pas de profondeur relue
#else
float linZ(vec2 uv) { return textureLod(tLinZ, uv, 0.0).r; }
#endif
vec3 viewPos(vec2 uv, float z) { vec2 n = uv * 2.0 - 1.0; return vec3((n.x + uProj[2][0]) / uProj[0][0], (n.y + uProj[2][1]) / uProj[1][1], -1.0) * z; }
vec3 worldPos(vec2 uv, float z) { return (uCamWorld * vec4(viewPos(uv, z), 1.0)).xyz; }
vec2 viewToUv(vec3 p) { vec4 c = uProj * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
// bruit à gradient entrelacé, renouvelé à chaque image (intégré par l'accumulation temporelle)
float ign(vec2 px) { return fract(52.9829189 * fract(dot(px + 5.588238 * mod(uFrame, 64.0), vec2(0.06711056, 0.00583715)))); }
#endif
`;

const OUT_PARS = /* glsl */`
layout(location = 1) out highp vec4 gOutNormal;
layout(location = 2) out highp vec4 gOutVelocity;
layout(location = 3) out highp vec4 gOutAlbedo;
`;

const OCT = /* glsl */`
vec2 gOctEncode(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}
`;

/** Ajoute les sorties du G-buffer à un matériau éclairé de three.js ; kind : KIND. */
export function patchLit(shader, shared, kind) {
  Object.assign(shader.uniforms, { uViewProjNJ: shared.uViewProjNJ, uPrevViewProj: shared.uPrevViewProj, uCamWorldG: shared.uCamWorld });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      uniform mat4 uViewProjNJ, uPrevViewProj, uCamWorldG;
      varying vec4 vClipNow, vClipPrev;
      vec3 gMotion = vec3(0.0);`)
    .replace(/}\s*$/, `
      { vec4 gW = uCamWorldG * mvPosition; vClipNow = uViewProjNJ * gW; vClipPrev = uPrevViewProj * vec4(gW.xyz - gMotion, 1.0); }
    }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + OUT_PARS + OCT + 'varying vec4 vClipNow, vClipPrev;')
    .replace(/}\s*$/, `
      gOutNormal = vec4(gOctEncode(normalize(normal)), roughnessFactor, ${(kind / 3).toFixed(4)});
      gOutVelocity = vec4((vClipNow.xy / vClipNow.w - vClipPrev.xy / vClipPrev.w) * 0.5, 0.0, 1.0);
      gOutAlbedo = vec4(sqrt(clamp(diffuseColor.rgb, 0.0, 1.0)), metalnessFactor);
    }`);
}

/** Même chose pour un matériau sans éclairage (ciel…) : tampon « ciel », la vitesse vient de la profondeur. */
export function patchUnlit(shader) {
  shader.fragmentShader = OUT_PARS + shader.fragmentShader
    .replace(/}\s*$/, 'gOutNormal = vec4(0.5, 0.5, 1.0, 0.0); gOutVelocity = vec4(0.0); gOutAlbedo = vec4(0.0); }');
}
