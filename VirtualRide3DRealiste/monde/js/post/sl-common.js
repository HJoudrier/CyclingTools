/* Virtual Ride 3D Réaliste — éclairage en espace écran : ce que ses passes partagent.
   Elles tournent en demi-résolution sur tG (RGBA16F), une copie du G-buffer d'un pixel sur quatre : normale en repère de vue
   (octaédrique, xy), nature + rugosité (z : partie entière KIND, partie fractionnaire rugosité), profondeur linéaire (w, m). Le pixel
   retenu dans chaque bloc de 2 × 2 (uHO) change à chaque image : l'accumulation temporelle retrouve les quatre. */
import { GBUFFER_READ, DEPTH_READ } from '../gbuffer.js';
import * as THREE from 'three';

export const HALF_READ = GBUFFER_READ + DEPTH_READ + /* glsl */`
uniform sampler2D tG;
uniform vec2 uHO, uHalf;
varying vec2 vUv;
struct Half { vec3 n; float rough; float z; int kind; };
Half hUnpack(vec4 g) { return Half(gOctDecode(g.xy), fract(g.z), g.w, int(g.z)); }
Half hRead(ivec2 p) { return hUnpack(texelFetch(tG, clamp(p, ivec2(0), ivec2(uHalf) - 1), 0)); }
ivec2 hFull(ivec2 p) { return min(p * 2 + ivec2(uHO), ivec2(uRes) - 1); }
vec2 hUv(ivec2 p) { return (vec2(hFull(p)) + 0.5) / uRes; }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

/** Copie du G-buffer en demi-résolution. FULL : dans la même passe, le niveau 0 de la pyramide de profondeur (le plus proche des 4 pixels). */
export const HALF_FRAG = GBUFFER_READ + DEPTH_READ + /* glsl */`
#if FULL
layout(location = 1) out highp vec4 oZ;
#endif
uniform vec2 uHO;
void main() {
  ivec2 p = min(ivec2(gl_FragCoord.xy) * 2 + ivec2(uHO), ivec2(uRes) - 1);
  vec4 n = texelFetch(tNormal, p, 0);
  float z = texelFetch(tLinZ, p, 0).r;      // bord de silhouette sur le ciel : la nature est moyennée, la profondeur fait foi
  gl_FragColor = vec4(n.xy, (z > SKY_Z ? 0.0 : floor(n.a * 3.0 + 0.5)) + clamp(n.z, 0.0, 0.998), min(z, 6.0e4));
  #if FULL
  ivec2 q = ivec2(gl_FragCoord.xy) * 2, m = ivec2(uRes) - 1;
  oZ = vec4(min(min(texelFetch(tLinZ, min(q, m), 0).r, texelFetch(tLinZ, min(q + ivec2(1, 0), m), 0).r),
    min(texelFetch(tLinZ, min(q + ivec2(0, 1), m), 0).r, texelFetch(tLinZ, min(q + 1, m), 0).r)), 0.0, 0.0, 1.0);
  #endif
}
`;

/** Pyramide de profondeur, niveaux suivants : le plus proche de chaque bloc du niveau d'avant. */
export const HIZN_FRAG = /* glsl */`
uniform highp sampler2D tHiZ;
uniform int uLevel;     // niveau lu
void main() {
  ivec2 s = textureSize(tHiZ, uLevel), d = max(s / 2, ivec2(1)), p = ivec2(gl_FragCoord.xy) * 2, m = s - 1;
  // taille impaire : la dernière rangée compte aussi
  int nx = s.x > 2 * d.x ? 3 : 2, ny = s.y > 2 * d.y ? 3 : 2;
  float z = 1e9;
  for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) z = min(z, texelFetch(tHiZ, min(p + ivec2(x, y), m), uLevel).r);
  gl_FragColor = vec4(z, 0.0, 0.0, 1.0);
}
`;

/** Lecture de la carte d'environnement du ciel (PMREM de three.js) : envRad(direction du monde, rugosité), avec l'intensité de la scène. */
export const ENV_GLSL = /* glsl */`
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH uEnvTexel.x
#define CUBEUV_TEXEL_HEIGHT uEnvTexel.y
#define CUBEUV_MAX_MIP uEnvTexel.z
uniform sampler2D tEnv;
uniform vec4 uEnvTexel;   // taille d'un texel (uv), dernier niveau, intensité (0 : pas encore de carte)
` + THREE.ShaderChunk.cube_uv_reflection_fragment + /* glsl */`
vec3 envRad(vec3 d, float r) { return uEnvTexel.w > 0.0 ? textureCubeUV(tEnv, d, r).rgb * uEnvTexel.w : vec3(0.0); }
// part de l'environnement réfléchie (approximation analytique de l'intégrale de la BRDF, Karis)
vec3 envBrdf(vec3 f0, float r, float nv) {
  vec4 q = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  vec2 ab = vec2(-1.04, 1.04) * a + q.zw;
  return f0 * ab.x + ab.y;
}
`;
