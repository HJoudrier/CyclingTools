/* Virtual Ride 3D Réaliste — couleur de l'image finale : une table 3D (32 × 32 × 32, rangée en bande) qui fait d'un seul coup la balance
   des blancs, la courbe de tons et l'étalonnage. Elle est recalculée par la carte graphique quand l'heure ou le temps ont changé.
     - Balance des blancs en kelvins (adaptation de Bradford) : 6 500 K est neutre ; plus haut, l'image est réchauffée.
     - Courbe AgX (Troy Sobotka) : à luminance égale, une couleur très éclairée va doucement vers le blanc au lieu de virer (le maillot
       orange reste orange, le ciel garde son dégradé), là où ACES sature, durcit les ombres et tire l'orange vers le jaune.
     - Étalonnage : scénario des couleurs de la journée (GRADES), mêlé d'après la hauteur du soleil, le matin ou le soir, la couverture
       nuageuse, la pluie et la neige ; les couleurs de l'épreuve (js/tons.js) s'y ajoutent. */
import * as THREE from 'three';
import { ton, tonRev } from '../tons.js';

const N = 32, EPS = 0.0014, MAX = 20;
const LOG0 = Math.log2(EPS), LOGR = Math.log2(MAX + EPS) - LOG0;

/** Chaque ambiance : kelvins de la balance des blancs, exposition (diaphragmes), contraste, saturation, teintes des ombres et des
 *  hautes lumières (multiplicateurs RVB) ; eye : adaptation de l'œil à l'obscurité. */
export const GRADES = {
  matin: { k: 6900, ev: 0.3, contrast: 1.12, sat: 1.2, shadows: [0.95, 1.0, 1.09], lights: [1.05, 1.0, 0.93] },
  midi: { k: 6600, ev: 0.5, contrast: 1.13, sat: 1.22, shadows: [0.97, 1.0, 1.05], lights: [1.015, 1.0, 0.98] },
  soir: { k: 7100, ev: 0.25, contrast: 1.12, sat: 1.22, shadows: [0.93, 0.98, 1.12], lights: [1.08, 1.0, 0.89] },
  nuit: { k: 5600, ev: 0, contrast: 1.1, sat: 0.9, shadows: [0.9, 0.98, 1.14], lights: [1.0, 1.0, 1.0], eye: 1 },
  couvert: { k: 6300, ev: 0.35, contrast: 1.14, sat: 1.12, shadows: [0.98, 1.0, 1.03], lights: [1.0, 1.0, 1.0] },
  pluie: { k: 5900, ev: 0.15, contrast: 1.12, sat: 0.98, shadows: [0.95, 1.0, 1.06], lights: [0.99, 1.0, 1.01] },
  orage: { k: 5900, ev: -0.8, contrast: 1.2, sat: 0.92, shadows: [0.94, 1.0, 1.07], lights: [0.98, 1.0, 1.03] },
  neige: { k: 6100, ev: 0.35, contrast: 1.12, sat: 1.0, shadows: [0.95, 1.0, 1.07], lights: [1.0, 1.0, 1.01] },
};

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Poids de chaque ambiance (somme 1). c : {sunY (sinus de la hauteur du soleil), am (matin), cover, storm, rain, snow} */
export function gradeWeights(c, out = {}) {
  const night = 1 - sm(-0.16, -0.02, c.sunY), low = (1 - night) * (1 - sm(0.12, 0.42, c.sunY)), day = 1 - night - low;
  const grey = sm(0.5, 0.95, c.cover) * (1 - night) * 0.85, wet = Math.min(1, c.rain * 1.6), snow = Math.min(1, c.snow);
  const clear = 1 - grey;
  out.nuit = night;
  out.matin = low * clear * (c.am ? 1 : 0);
  out.soir = low * clear * (c.am ? 0 : 1);
  out.midi = day * clear;
  const g = 1 - night - (out.matin + out.soir + out.midi);
  const storm = (1 - snow) * sm(0.6, 0.95, c.storm || 0);
  out.neige = g * snow; out.orage = g * storm; out.pluie = g * (1 - snow - storm) * wet; out.couvert = g * (1 - snow - storm) * (1 - wet);
  return out;
}

/** Couleur (x, y CIE) de la lumière du jour à T kelvins. */
function daylightXY(T) {
  const x = T <= 7000 ? 0.244063 + 99.11 / T + 2.9678e6 / (T * T) - 4.607e9 / (T * T * T) : 0.23704 + 247.48 / T + 1.9018e6 / (T * T) - 2.0064e9 / (T * T * T);
  return [x, -3 * x * x + 2.87 * x - 0.275];
}

const M = (...a) => new THREE.Matrix3().set(...a);
const RGB2XYZ = M(0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.072175, 0.0193339, 0.119192, 0.9503041);
const BRADFORD = M(0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296);
const TO_LMS = BRADFORD.clone().multiply(RGB2XYZ), FROM_LMS = TO_LMS.clone().invert();
const lms = (T) => { const [x, y] = daylightXY(T); return new THREE.Vector3(x / y, 1, (1 - x - y) / y).applyMatrix3(BRADFORD); };
const D65 = lms(6504);

/** Matrice (RVB linéaire) d'une caméra réglée sur T kelvins dans une scène dont la lumière neutre est à 6 500 K. */
export function whiteBalance(T, out = new THREE.Matrix3()) {
  const w = lms(T);
  const d = M(D65.x / w.x, 0, 0, 0, D65.y / w.y, 0, 0, 0, D65.z / w.z);
  return out.copy(FROM_LMS).multiply(d).multiply(TO_LMS);
}

/** Luminance (exposée) sous laquelle l'œil s'accoutume, et gain par qualité (l'exposition locale fait déjà une part du travail en haute). */
const EYE_L = 0.012, EYE_GAIN = [6, 2.6, 2.6];

const LUT_FRAG = /* glsl */`
uniform mat3 uWB;
uniform vec4 uLook;       // exposition (facteur), contraste, saturation, œil accoutumé à l'obscurité (gain des ombres)
uniform vec3 uShadows, uLights;
varying vec2 vUv;
const mat3 TO2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
const mat3 FROM2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const mat3 INSET = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
const mat3 OUTSET = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
vec3 agx(vec3 c) {
  c = INSET * (TO2020 * c);
  vec3 x = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0), x2 = x * x, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  // contraste autour du gris moyen, qui ne bouge pas (0,46 dans cet espace), et saturation
  c = max(c, 0.0);
  vec3 lo = 0.46 * pow(c / 0.46, vec3(uLook.y)), hi = 1.0 - 0.54 * pow(max(1.0 - c, 0.0) / 0.54, vec3(mix(1.0, uLook.y, 0.6)));
  c = mix(lo, hi, step(0.46, c));
  c = mix(vec3(dot(c, vec3(0.2627, 0.6780, 0.0593))), c, uLook.z);
  c = pow(max(OUTSET * c, 0.0), vec3(2.2));
  return max(FROM2020 * c, 0.0);
}
void main() {
  vec2 p = floor(gl_FragCoord.xy);
  vec3 t = vec3(mod(p.x, ${N}.0), p.y, floor(p.x / ${N}.0)) / ${N - 1}.0;
  vec3 c = max(exp2(t * float(${LOGR.toFixed(5)}) + float(${LOG0.toFixed(5)})) - ${EPS}, 0.0);
  c = max(uWB * c, 0.0) * uLook.x;
  // la nuit, les bâtonnets : les ombres se lisent, le ciel et les lampes ne bougent presque pas
  c *= 1.0 + uLook.w * ${EYE_L} / (dot(c, vec3(0.2126, 0.7152, 0.0722)) + ${EYE_L});
  c = agx(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), k = smoothstep(0.0, 0.5, sqrt(l) * 0.6);
  c *= mix(uShadows, uLights, k);
  c = clamp(c, 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c, 1.0);
}
`;

/** grade(c) : luminance exposée → couleur affichée (sRGB). */
export const GRADE_GLSL = /* glsl */`
uniform sampler2D tGrade;
vec3 grade(vec3 c) {
  vec3 t = clamp((log2(clamp(c, 0.0, ${MAX}.0) + ${EPS}) - float(${LOG0.toFixed(5)})) / float(${LOGR.toFixed(5)}), 0.0, 1.0) * ${N - 1}.0;
  float b = min(floor(t.b), ${N - 2}.0);
  vec2 uv = vec2((t.r + 0.5) / ${N * N}.0, (t.g + 0.5) / ${N}.0);
  return mix(textureLod(tGrade, uv + vec2(b / ${N}.0, 0.0), 0.0).rgb, textureLod(tGrade, uv + vec2((b + 1.0) / ${N}.0, 0.0), 0.0).rgb, t.b - b);
}
`;

export class Grade {
  constructor(engine) {
    this.engine = engine;
    this.rt = engine.target(N * N, N);
    this.texture = this.rt.texture;
    this.u = { uWB: { value: new THREE.Matrix3() }, uLook: { value: new THREE.Vector4(1, 1, 1, 0) }, uShadows: { value: new THREE.Vector3(1, 1, 1) }, uLights: { value: new THREE.Vector3(1, 1, 1) } };
    this.mat = engine.pass(LUT_FRAG, this.u);
    this.cond = { sunY: 0.7, am: true, cover: 0, storm: 0, rain: 0, snow: 0 };
    this.w = {}; this.last = {};
    this.t = 0;
  }

  /** Recalcule la table si les ambiances ont bougé d'un demi-centième (au plus deux fois par seconde, sauf changement de plan). */
  update(dt, cut) {
    this.t -= dt;
    if (this.t > 0 && !cut) return;
    this.t = 0.5;
    const A = this.engine.atmo, c = this.cond;
    if (A) { c.sunY = A.sunDir.y; c.am = A.sunDir.x > 0; c.cover = A.cur.cover; c.storm = A.cur.storm || 0; c.rain = A.u.uRain.value; c.snow = A.u.uSnow.value; }
    gradeWeights(c, this.w);
    const race = ton();
    let moved = this.rev !== tonRev();
    for (const k in GRADES) if (!(Math.abs(this.w[k] - this.last[k]) < 0.005)) moved = true;
    if (!moved) return;
    Object.assign(this.last, this.w); this.rev = tonRev();
    let K = 0, ev = 0, contrast = 0, sat = 0, eye = 0;
    const sh = this.u.uShadows.value.set(0, 0, 0), li = this.u.uLights.value.set(0, 0, 0);
    for (const k in GRADES) {
      const g = GRADES[k], w = this.w[k];
      K += w * g.k; ev += w * g.ev; contrast += w * g.contrast; sat += w * g.sat; eye += w * (g.eye || 0);
      sh.x += w * g.shadows[0]; sh.y += w * g.shadows[1]; sh.z += w * g.shadows[2];
      li.x += w * g.lights[0]; li.y += w * g.lights[1]; li.z += w * g.lights[2];
    }
    sh.set(sh.x * race.sh[0], sh.y * race.sh[1], sh.z * race.sh[2]); li.set(li.x * race.li[0], li.y * race.li[1], li.z * race.li[2]);
    whiteBalance(K + race.k, this.u.uWB.value);
    this.u.uLook.value.set(Math.pow(2, ev), contrast * race.con, sat * race.sat, eye * EYE_GAIN[this.engine.Q.level]);
    this.engine.draw(this.mat, this.rt);
  }
}
