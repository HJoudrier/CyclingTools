/* Virtual Ride 3D Réaliste — dôme du ciel : table du ciel dégagé (js/sky-lut.js), Voie lactée et étoiles (js/sky-stars.js), disque du
   soleil (assombri et rougi au bord, aplati par la réfraction à l'horizon), lune (phase, mers, lumière cendrée), nuages (panorama de
   js/clouds.js), éclairs, puis la brume de l'horizon. Une version sans disques ni étoiles sert à la carte d'environnement. */
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { SKY_LOOKUP, SKY_VIEW } from './sky-lut.js';
import { SKY_PANO } from './clouds.js';
import { MILKY_GLSL, buildStars } from './sky-stars.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

const FRAG = NOISE + SKY_LOOKUP + SKY_VIEW + SKY_PANO + MILKY_GLSL + /* glsl */`
uniform vec3 uSun, uMoon, uSunColor, uMoonColor, uCam, uFlashDir, uFlashCol;
uniform mat3 uSkyRot;
uniform float uSunE, uMoonE, uNight, uTime, uMoonPhase, uFlash, uFlashSeed, uFogDensity, uFogHeight, uFogBase;
varying vec3 vDir;
#ifdef SKY_BODIES
// éclair : ligne brisée qui descend des nuages dans la direction uFlashDir, avec une branche
float bolt(vec3 d) {
  float az = atan(d.x, -d.z) - atan(uFlashDir.x, -uFlashDir.z);
  az = mod(az + 3.14159265, 6.28318530718) - 3.14159265;
  float top = 0.40, y = d.y;
  if (y > top || y < 0.0 || abs(az) > 0.25) return 0.0;
  float s = (top - y) * 14.0 + uFlashSeed * 37.0, x = 0.0, a = 0.07;
  for (int k = 0; k < 6; k++) { float i = floor(s), f = s - i; x += a * (mix(h11(i + float(k) * 13.7), h11(i + 1.0 + float(k) * 13.7), f) - 0.5); s *= 2.1; a *= 0.42; }
  float px = fwidth(az) + 1e-5, w = max(0.0016, px);
  float b = exp(-pow((az - x) / w, 2.0)) * 1.4 + 0.012 / (1.0 + abs(az - x) * 160.0);
  // branche
  float y0 = 0.16 + 0.08 * h11(uFlashSeed * 3.1);
  if (y < y0) b += exp(-pow((az - x - (y0 - y) * (h11(uFlashSeed * 7.7) > 0.5 ? 0.6 : -0.6)) / w, 2.0)) * 0.5 * smoothstep(0.0, y0, y);
  return b;
}
#endif
void main() {
  vec3 d = normalize(vDir);
  vec2 at = skyUv(d);
  vec3 L = textureLod(uSkyView, at, 0.0).rgb * uSunE;
  float above = smoothstep(-0.02, 0.005, d.y);
  vec4 cl = d.y > -0.017 ? skyPano(d) : vec4(0.0);
  vec3 trait = vec3(0.0);     // éclair, devant les nuages
#ifdef SKY_BODIES
  if (uNight > 0.3 && d.y > 0.0) L += milkyWay(d * uSkyRot) * 0.0045 * smoothstep(0.55, 1.0, uNight) * exp(-0.16 / (d.y + 0.06));
  // soleil : assombrissement du bord (Hestroffer, plus fort dans le bleu), aplati près de l'horizon
  float cs = dot(d, uSun);
  const float SR = 0.00545;
  if (cs > 0.9998) {
    vec3 e = d - uSun * cs; e.y *= 1.0 + 0.22 * exp(-max(uSun.y, 0.0) * 18.0);
    float x = length(e) / SR, w = fwidth(x) + 1e-4;
    float mu = sqrt(max(0.0, 1.0 - min(x * x, 1.0)));
    L += uSunColor * uSunE * 2200.0 * pow(vec3(max(mu, 0.02)), vec3(0.42, 0.55, 0.72)) * (1.0 - smoothstep(1.0 - w, 1.0, x)) * above;
  }
  // lune : disque éclairé selon sa phase (terminateur), mers, lumière cendrée
  float cm = dot(d, uMoon);
  const float MR = 0.0062;
  if (cm > 0.9999 && uMoon.y > -0.05) {
    vec3 mu = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
    vec3 mv = cross(mu, uMoon);
    vec2 q = vec2(dot(d, mu), dot(d, mv)) / MR;
    float rr = dot(q, q);
    if (rr < 1.0) {
      vec3 n = vec3(q, sqrt(1.0 - rr));
      float ang = uMoonPhase * 6.28318530718;
      // croissant : le côté éclairé regarde le soleil
      vec2 to = vec2(dot(uSun, mu), dot(uSun, mv)); to /= max(length(to), 1e-4);
      vec3 ls = vec3(to * abs(sin(ang)), -cos(ang));
      float lit = pow(smoothstep(-0.03, 0.35, dot(n, ls)), 0.8);
      float seas = smoothstep(0.3, 0.68, vfbm(q * 1.5 + 5.3, 3)), rays = vfbm(q * 7.0, 3);
      float alb = mix(1.0, 0.52, seas) * (0.82 + 0.36 * rays);
      L += uMoonColor * alb * (uMoonE * 16.0 * lit + 0.006 * uNight) * smoothstep(1.0, 0.94, rr) * above;
    }
  }
  if (uFlash > 0.0) {
    trait = uFlashCol * bolt(d) * uFlash * (1.0 - 0.75 * smoothstep(0.22, 0.4, d.y)) * 34.0;
  }
#endif
  L = L * (1.0 - cl.a) + cl.rgb;
  // éclair : la lueur gonfle dans les nuages autour du point de décharge, modelée par leur épaisseur
  if (uFlash > 0.0) {
    float g = exp((dot(d, uFlashDir) - 1.0) * 9.0);
    float lum = dot(cl.rgb, vec3(0.33));
    L += uFlashCol * uFlash * (g * 2.2 + 0.10) * cl.a * (0.35 + 0.65 * vfbm(d.xz / (d.y + 0.25) * 3.0 + uFlashSeed, 4)) * above * (1.0 + lum);
  }
  // brume : le bas du ciel se fond dans le lointain (la même couleur que le brouillard)
  float od = uFogDensity * exp(-max(uCam.y - uFogBase, -200.0) / uFogHeight) * uFogHeight / max(d.y + 0.012, 0.012);
  // au-dessus de 30°, elle n'y ajoute rien ; ailleurs, sauf au ras de l'horizon, la même case de la table que le ciel dégagé
  if (d.y < 0.5) L = mix(textureLod(uSkyLut, d.y > 0.015 ? at : skyUv(vec3(d.x, 0.015, d.z)), 0.0).rgb * uSunE, L, exp(-min(od * 0.8, 20.0) * smoothstep(0.5, 0.0, d.y)));
  gl_FragColor = vec4(L + trait, 1.0);
}
`;

/** {dome (scène, avec les étoiles), env (carte d'environnement)} ; u : uniformes de l'atmosphère. */
export function buildDome(engine, u) {
  const mk = (defines) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, defines, side: THREE.BackSide, depthWrite: false, depthTest: true });
  const env = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mk({}));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), engine.prepareUnlit(mk({ SKY_BODIES: 1 })));
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.add(buildStars(engine, u));
  return { dome, env };
}
