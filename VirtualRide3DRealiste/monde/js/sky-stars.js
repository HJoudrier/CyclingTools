/* Virtual Ride 3D Réaliste — étoiles : les plus brillantes à leur vraie place (Orion, la Grande Ourse, le Triangle d'été…) avec leur
   magnitude et leur couleur, et cinq mille autres tirées selon la loi des magnitudes, plus serrées vers la Voie lactée. Ce sont des
   points (un seul appel de dessin), qui tournent avec la Terre, scintillent près de l'horizon et s'effacent derrière les nuages et la
   lueur du ciel. MILKY_GLSL : la bande diffuse de la Voie lactée, avec son bulbe et ses nuages sombres, pour le dôme. */
import * as THREE from 'three';
import { SKY_PANO } from './clouds.js';

// ascension droite (h), déclinaison (°), magnitude, indice de couleur B − V
const BRIGHT = [
  6.752, -16.72, -1.46, 0.0, 6.399, -52.7, -0.74, 0.15, 14.66, -60.83, -0.27, 0.71, 14.261, 19.18, -0.05, 1.23, 18.616, 38.78, 0.03, 0.0,
  5.278, 46.0, 0.08, 0.8, 5.242, -8.2, 0.13, -0.03, 7.655, 5.22, 0.34, 0.42, 1.629, -57.24, 0.46, -0.16, 5.919, 7.41, 0.5, 1.85,
  14.064, -60.37, 0.61, -0.23, 19.846, 8.87, 0.77, 0.22, 12.443, -63.1, 0.76, -0.24, 4.599, 16.51, 0.85, 1.54, 16.49, -26.43, 0.96, 1.83,
  13.42, -11.16, 0.97, -0.23, 7.755, 28.03, 1.14, 1.0, 22.961, -29.62, 1.16, 0.09, 20.69, 45.28, 1.25, 0.09, 12.795, -59.69, 1.25, -0.23,
  10.139, 11.97, 1.39, -0.11, 6.977, -28.97, 1.5, -0.21, 7.577, 31.89, 1.58, 0.03, 12.519, -57.11, 1.63, 1.6, 17.56, -37.1, 1.63, -0.22,
  5.418, 6.35, 1.64, -0.22, 5.438, 28.61, 1.65, -0.13, 9.22, -69.72, 1.68, 0.0, 5.603, -1.2, 1.69, -0.18, 5.679, -1.94, 1.77, -0.2,
  12.9, 55.96, 1.77, -0.02, 11.062, 61.75, 1.79, 1.07, 3.405, 49.86, 1.79, 0.48, 7.14, -26.39, 1.84, 0.68, 18.403, -34.38, 1.85, -0.03,
  13.792, 49.31, 1.86, -0.19, 5.992, 44.95, 1.9, 0.03, 6.629, 16.4, 1.92, 0.0, 6.378, -17.96, 1.98, -0.24, 9.46, -8.66, 1.98, 1.44,
  2.53, 89.26, 1.98, 0.6, 2.12, 23.46, 2.0, 1.15, 0.727, -17.99, 2.02, 1.02, 13.399, 54.93, 2.04, 0.02, 5.796, -9.67, 2.09, -0.17,
  1.162, 35.62, 2.05, 1.58, 0.14, 29.09, 2.06, -0.11, 14.845, 74.16, 2.08, 1.47, 17.582, 12.56, 2.08, 0.15, 3.136, 40.96, 2.12, -0.05,
  11.818, 14.57, 2.13, 0.09, 0.945, 60.72, 2.15, -0.15, 20.37, 40.26, 2.23, 0.68, 5.533, -0.3, 2.23, -0.22, 0.675, 56.54, 2.24, 1.17,
  0.153, 59.15, 2.28, 0.34, 15.578, 26.71, 2.23, 0.03, 17.943, 51.49, 2.23, 1.52, 11.031, 56.38, 2.37, -0.02, 11.897, 53.69, 2.44, 0.0,
  21.736, 9.88, 2.39, 1.53, 23.063, 28.08, 2.42, 1.67, 23.079, 15.21, 2.49, -0.04, 1.43, 60.24, 2.68, 0.13, 1.907, 63.67, 3.37, -0.15,
  12.257, 57.03, 3.31, 0.08, 20.77, 33.97, 2.48, 1.03, 19.749, 45.13, 2.87, -0.03, 19.512, 27.96, 3.08, 1.13, 3.791, 24.1, 2.87, -0.09,
  19.771, 10.61, 2.72, 1.52, 18.982, 32.69, 3.24, -0.05, 18.835, 33.36, 3.45, 0.0, 16.005, -22.62, 2.32, -0.12, 17.622, -43.0, 1.87, 0.4,
];
const D = Math.PI / 180;
const eq = (ra, dec) => [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
const POLE = eq(192.86 * D, 27.13 * D), CENTRE = eq(266.4 * D, -28.94 * D);   // pôle nord et centre de la Galaxie

/** Couleur (linéaire, luminance ≈ 1) d'un indice B − V : du bleu-blanc à l'orangé. */
function starColor(bv) {
  const t = Math.max(0, Math.min(1, (bv + 0.3) / 2));
  const c = [0.72 + 0.75 * t, 0.98 - 0.12 * t, 1.5 - 1.25 * t], l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => v / l);
}

const VERT = SKY_PANO + /* glsl */`
attribute vec4 aStar;      // couleur, éclat
uniform mat3 uSkyRot;
uniform float uNight, uTime;
uniform vec2 uRes;
varying vec3 vC;
void main() {
  vec3 d = uSkyRot * position;
  // extinction par l'épaisseur d'air et scintillement près de l'horizon
  float air = 1.0 / max(d.y + 0.05, 0.05);
  float tw = 1.0 + min(0.6, 0.05 * air) * sin(uTime * (5.0 + fract(position.x * 91.7) * 7.0) + position.y * 400.0);
  float vis = smoothstep(0.35, 0.95, uNight) * exp(-0.13 * air) * step(0.0, d.y) * (1.0 - skyPano(d).a);
  float px = uRes.y / 1080.0, size = clamp(1.6 * pow(aStar.w, 0.18), 1.5, 4.2) * max(px, 0.55);
  vC = aStar.rgb * aStar.w * tw * vis / max(size * size / (px * px), 0.6) * 0.75;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d, 0.0);     // une direction, sans place : à l'infini pour les deux yeux (js/multiview.js)
  gl_Position.z = gl_Position.w * 0.9999999;
  gl_PointSize = size + 0.5;
  if (vis * aStar.w < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */`
varying vec3 vC;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vC * smoothstep(1.0, 0.25, r) * 2.0, 1.0);
}
`;

/** Voie lactée : luminance dans la direction équatoriale e. */
export const MILKY_GLSL = /* glsl */`
vec3 milkyWay(vec3 e) {
  const vec3 P = vec3(${POLE.map((v) => v.toFixed(5)).join()}), C = vec3(${CENTRE.map((v) => v.toFixed(5)).join()});
  float s = dot(e, P), c = dot(e, C);
  float wide = exp(-s * s / 0.045);
  if (wide < 0.01) return vec3(0.0);
  vec3 q = e * 7.0;
  float n = vfbm3(q, 4), dust = vfbm3(q * 1.7 + 9.0, 5);
  float core = exp(-s * s / (0.008 + 0.012 * smoothstep(0.2, 1.0, c)));
  float bulge = exp((c - 1.0) * 7.0);
  float lane = smoothstep(0.46, 0.66, dust + 0.16 * exp(-s * s / 0.0016)) * core;
  float L = (0.25 * wide + core * (0.5 + 0.7 * smoothstep(-0.6, 1.0, c) + 1.1 * bulge)) * (0.35 + 1.3 * n) * (1.0 - 0.75 * lane);
  return L * mix(vec3(0.78, 0.9, 1.15), vec3(1.15, 0.97, 0.78), 0.6 * bulge);
}
`;

/** Points du ciel étoilé ; u : uniformes de l'atmosphère (uSkyRot, uNight, uTime, panorama des nuages). */
export function buildStars(engine, u) {
  const pos = [], att = [];
  const add = (v, mag, bv) => { const c = starColor(bv); pos.push(...v); att.push(c[0], c[1], c[2], Math.pow(10, -0.4 * (mag - 2.5))); };
  for (let i = 0; i < BRIGHT.length; i += 4) add(eq(BRIGHT[i] * 15 * D, BRIGHT[i + 1] * D), BRIGHT[i + 2], BRIGHT[i + 3]);
  let s = 20260621;
  const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let n = 0; n < 5000;) {
    const z = rnd() * 2 - 1, a = rnd() * 2 * Math.PI, r = Math.sqrt(1 - z * z), v = [r * Math.cos(a), r * Math.sin(a), z];
    const b = v[0] * POLE[0] + v[1] * POLE[1] + v[2] * POLE[2];
    if (rnd() > 0.45 + 0.55 * Math.exp(-b * b / 0.06)) continue;
    // trois fois plus d'étoiles par magnitude, de 2,8 à 6,3
    add(v, Math.max(2.8, 6.3 + Math.log10(Math.max(1e-4, rnd())) / 0.48), Math.max(-0.25, Math.min(1.8, 0.55 + (rnd() + rnd() + rnd() - 1.5) * 0.9)));
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aStar', new THREE.Float32BufferAttribute(att, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uRes: engine.shared.uRes }, u), vertexShader: VERT, fragmentShader: FRAG,
    depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  engine.prepareUnlit(m);
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}
