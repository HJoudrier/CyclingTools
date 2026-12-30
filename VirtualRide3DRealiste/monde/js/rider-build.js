/* Virtual Ride 3D Réaliste — gabarit d'un coureur : sa taille, son poids et son type déforment le corps et le vélo communs, sans changer un
   triangle. Comme pour le visage, seuls les points se déplacent :
     - les longueurs et les largeurs du squelette (jambes, bras, buste, épaules, bassin) : échelles posées sur les matrices des os (rider-anim.js) ;
     - l'épaisseur (corpulence) : chaque point avance ou recule le long de sa normale, d'après les os qu'il suit (rider-shading.js, bodyMorph) ;
     - le vélo réglé à sa taille : selle, haut du cadre et cintre (rider-bike.js, bikePoint) ; roues, pédalier et bas du cadre ne bougent pas.
   La corpulence vient de l'IMC, comparé à celui d'un coureur moyen du même sexe ; ses écarts sont grossis, pour se lire dans un peloton.
   Sans taille ou sans poids, pas de gabarit : le corps modelé, tel quel. */
import { CRANK, FOOT, footPitch, WRIST, plan } from './bike.js';
import { BONES, joints } from './body.js';

/** Le corps modelé (body.js, morphology) : sa taille (cm), et l'IMC moyen des coureurs des World Tours (Commun/js/engine/pros.js). */
export const REF = { m: { cm: 180, bmi: 21.3 }, f: { cm: 174, bmi: 20.1 } };
const GROW = 1.6, SURE = 0.09;                 // écarts d'épaisseur grossis de GROW, jusqu'à ± SURE ; au-delà, ils s'ajoutent sans être grossis
/** Épaisseur (m, le long de la normale) d'une partie du corps quand l'épaisseur relative croît de 1 : à peu près son rayon. */
const THICK = { pelvis: 0.105, chest: 0.085, uarm: 0.045, thigh: 0.085, farm: 0.03, shin: 0.045 };
/** À IMC égal, ce qui distingue un type de coureur (m) ; wide : largeur des épaules. */
const TYPES = {
  sprinter: { thigh: 0.005, pelvis: 0.002, chest: 0.003, uarm: 0.003, shin: 0.0015, wide: 1.025 }, classic: { thigh: 0.002, uarm: 0.001, wide: 1.01 },
  climber: { uarm: -0.003, farm: -0.002, chest: -0.002, wide: 0.985 }, stage: { uarm: -0.0015, farm: -0.001 },
  // pistards (Commun/js/engine/pistards.js)
  vitesse: { thigh: 0.01, pelvis: 0.005, chest: 0.005, uarm: 0.006, farm: 0.003, shin: 0.003, wide: 1.035 }, finisseur: { thigh: 0.004, chest: 0.002, uarm: 0.002, wide: 1.015 },
};
const BB = { y: 0.28, z: -0.08 }, AXLE = { y: 0.34, z: -0.5 }, FRONT = { y: 0.34, z: 0.57 }, HEAD = 0.3125, POST = 0.92;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Gabarit d'un coureur : body [taille (cm), poids (kg), type], sexe 'm' ou 'f'. null : mesures absentes ou impossibles. */
export function buildOf(body, sex) {
  if (!Array.isArray(body)) return null;
  const cm = Number(body[0]), kg = Number(body[1]);
  if (!(cm >= 130 && cm <= 215 && kg >= 30 && kg <= 200)) return null;
  const ref = REF[sex === 'f' ? 'f' : 'm'], bmi = clamp(kg / (cm / 100) ** 2, 15, 40), H = cm / ref.cm, e = Math.sqrt(bmi / ref.bmi) - 1, c = e + (GROW - 1) * clamp(e, -SURE, SURE);
  const T = Object.prototype.hasOwnProperty.call(TYPES, body[2]) ? TYPES[body[2]] : {}, thick = {};
  for (const k in THICK) thick[k] = THICK[k] * c + (T[k] || 0);
  return { cm, bmi, H, dm: (cm - ref.cm) / 100, c, thick, belly: 0.07 * clamp((bmi - 25) / 12, 0, 1), wide: T.wide || 1, head: H ** 0.3 };
}

/** Morphologie du coureur (body.js, morphology) à sa taille : ce que lisent la pose et la position. */
export function fitMorph(mo, b) {
  const { H } = b;
  return Object.assign({}, mo, {
    torso: mo.torso * H, neck: mo.neck * b.head, headS: mo.headS * b.head, upperArm: mo.upperArm * H, foreArm: WRIST + (mo.foreArm - WRIST) * H, thigh: mo.thigh * H, shin: mo.shin * H,
    shoulderX: mo.shoulderX * H ** 0.8 * b.wide * (1 + 0.2 * clamp(b.c, -0.2, 0.2)), hipX: mo.hipX * H ** 0.7,
  });
}

/** Hauteur de hanche où le genou reste fléchi de 37° en bas du coup de pédale, la selle à la profondeur z (bike.js, hipHeight, sans ses bornes). */
function hipFor(L, mo, z) {
  const p = footPitch(Math.PI, 0), ay = L.BB.y - CRANK + FOOT.up * Math.cos(p) + FOOT.back * Math.sin(p), az = L.BB.z - FOOT.back * Math.cos(p) + FOOT.up * Math.sin(p), dz = z + 0.02 - az;
  return ay + Math.sqrt(Math.max(0, mo.thigh ** 2 + mo.shin ** 2 + 2 * mo.thigh * mo.shin * Math.cos(37 * Math.PI / 180) - dz * dz));
}

/**
 * Le vélo réglé à la taille du coureur : les cotes du cadre L (bike.js, frameLayout), selle, haut du cadre et poste de pilotage déplacés, et `move`, ce qu'il faut
 * à movePoint et au shader. mo, my : morphologies du corps modelé et du coureur. La selle suit les jambes ; le cadre fait la moitié du chemin, la tige l'autre ;
 * la douille s'allonge ou se raccourcit, la potence aussi.
 */
export function fitBike(L, b, mo, my) {
  const F = L.F, base = hipFor(L, mo, L.saddle.z); let up = 0;
  for (let k = 0; k < 6; k++) up = hipFor(L, my, L.saddle.z - up * F.seat) - base;
  up = clamp(up, -0.15, 0.17);
  const frame = F.fenders ? 0 : 0.5 * up, tube = L.htTop.y - L.htBot.y - 0.06, front = clamp(0.3 * b.dm, -0.7 * tube, 0.1), stem = L.cockpit.bz - L.htTop.z, reach = clamp(0.25 * b.dm, -0.36 * stem, 0.06);
  const out = Object.assign({}, L), ck = out.cockpit = Object.assign({}, L.cockpit), dz = reach - front * HEAD;
  out.saddle = L.saddle.clone(); out.saddle.y += up; out.saddle.z -= up * F.seat;
  out.stTop = L.stTop.clone(); out.stTop.y += frame; out.stTop.z -= frame * F.seat;
  out.htTop = L.htTop.clone(); out.htTop.y += front; out.htTop.z -= front * HEAD;
  ck.by += front; ck.bz += dz;
  for (const k of ['forearm', 'forearmHand']) if (ck[k]) ck[k] = [ck[k][0], ck[k][1] + front, ck[k][2] + dz];
  out.move = [up, frame, front, reach, L.stTop.y, F.seat, L.htTop.y, stem];
  return out;
}

/** Où va le point (x, y, z) du vélo commun sur le vélo réglé : le même calcul que MOVE_BIKE. turns : la pièce tourne avec le guidon ; hb : bas de la douille {y, z}. */
export function movePoint([x, y, z], turns, hb, m) {
  const [up, frame, front, reach, st, seat, ht, stem] = m, ax = Math.abs(x), zS = BB.z - (y - BB.y) * seat, zH = hb.z - (y - hb.y) * HEAD;
  const f = turns ? 1 : mix(clamp((z - zS) / Math.max(zH - zS, 0.05), 0, 1), step(0, 0.12, z), step(0.87, 0.9, y));
  const s = mix(frame * clamp((y - AXLE.y) / (st - AXLE.y), 0, 1), up, clamp((y - st - 0.03) / (POST - st - 0.03), 0, 1)) * step(0.37, 0.43, Math.hypot(y - AXLE.y, z - AXLE.z)) * (1 - f), off = step(0.35, 0.375, Math.hypot(y - FRONT.y, z - FRONT.z));      // les deux roues restent où elles sont
  const gate = turns ? step(hb.y - 0.005, hb.y + 0.01, y) : 0, bar = step(0.065, 0.09, ax) * gate;
  const t = Math.max(clamp((y - hb.y - 0.06) / (ht - hb.y - 0.06), 0, 1), bar, step(0.02, 0.06, z - zH) * gate);
  const q = Math.max(bar, step(ht - 0.03, ht, y) * step(0.028, 0.045, ax) * gate, t * gate * clamp((z - zH) / (0.6 * stem), 0, 1));
  return [x, y + off * (s + front * t * f), z + off * (reach * q - s * seat - front * t * f * HEAD)];
}
export const MOVE_BIKE = /* glsl */`
// le vélo réglé à la taille du coureur (rider-build.js, movePoint) : m, montée de la selle, du haut du cadre, du cintre, allonge de la potence ; c, haut du tube de selle, sa pente, haut de la douille, potence
vec3 moveBike(vec3 p, bool turns, vec2 hb, vec4 m, vec4 c) {
  if (m == vec4(0.0)) return p;
  float ax = abs(p.x), zS = ${BB.z.toFixed(3)} - (p.y - ${BB.y.toFixed(3)}) * c.y, zH = hb.y - (p.y - hb.x) * ${HEAD};
  float f = turns ? 1.0 : mix(clamp((p.z - zS) / max(zH - zS, 0.05), 0.0, 1.0), smoothstep(0.0, 0.12, p.z), smoothstep(0.87, 0.9, p.y));
  float s = mix(m.y * clamp((p.y - ${AXLE.y}) / (c.x - ${AXLE.y}), 0.0, 1.0), m.x, clamp((p.y - c.x - 0.03) / (${POST} - c.x - 0.03), 0.0, 1.0)) * smoothstep(0.37, 0.43, length(p.yz - vec2(${AXLE.y}, ${AXLE.z.toFixed(3)}))) * (1.0 - f);
  float gate = turns ? smoothstep(hb.x - 0.005, hb.x + 0.01, p.y) : 0.0, bar = smoothstep(0.065, 0.09, ax) * gate;
  float t = max(max(clamp((p.y - hb.x - 0.06) / (c.z - hb.x - 0.06), 0.0, 1.0), bar), smoothstep(0.02, 0.06, p.z - zH) * gate);
  float q = max(max(bar, smoothstep(c.z - 0.03, c.z, p.y) * smoothstep(0.028, 0.045, ax) * gate), t * gate * clamp((p.z - zH) / (0.6 * c.w), 0.0, 1.0));
  return p + vec3(0.0, s + m.z * t * f, m.w * q - s * c.y - m.z * t * f * ${HEAD}) * smoothstep(0.35, 0.375, length(p.yz - vec2(${FRONT.y}, ${FRONT.z})));
}
`;

/** Épaisseur d'un point du corps (m, le long de sa normale), d'après les os qu'il suit : g (bassin, buste, bras, cuisse), h (avant-bras, jambe, ventre). */
export const THICKNESS = /* glsl */`
float thickOf(int b, vec4 g, vec4 h) {
  return b == 0 ? g.x : b == 1 ? g.y : b == 3 || b == 6 ? g.z : b == 9 || b == 12 ? g.w : b == 4 || b == 7 ? h.x : b == 10 || b == 13 ? h.y : b > 14 ? 0.5 * (g.y + g.z) : 0.0;
}
float thickness(vec4 si, vec4 sw, vec4 loc, vec4 g, vec4 h) {
  float t = 0.0, pel = 0.0, che = 0.0, up = 0.0, low = 0.0;      // up, low : au-dessus et au-dessous du genou ou du coude
  for (int k = 0; k < 4; k++) {
    int b = int(si[k] + 0.5); float w = sw[k];
    t += w * thickOf(b, g, h);
    if (b == 0) pel += w; else if (b == 1) che += w; else if (b == 3 || b == 6 || b == 9 || b == 12) up += w; else if (b == 4 || b == 7 || b == 10 || b == 13) low += w;
  }
  t *= 1.0 - 2.8 * up * low;                                      // genoux et coudes : de l'os, presque la même épaisseur pour tous
  bool trunk = loc.w < 0.5 || (loc.w > 7.5 && loc.w < 8.5);
  return trunk ? t + h.z * (pel + che) * smoothstep(-0.1, 0.09, loc.x) * (1.0 - smoothstep(0.12, 0.31, loc.x)) * smoothstep(-0.02, 0.08, -loc.z) : t;      // ventre : du bas du maillot au bas des côtes
}
`;

/** Échelles des os (x : le long de l'os ; y : côté ; z : épaisseur), dans l'ordre de BONES : du corps modelé (J) à celui du coureur (K), articulations de la même pose. */
function boneScales(J, K, mo, my, b) {
  const len = (a, c) => K[a].distanceTo(K[c]) / J[a].distanceTo(J[c]), g = Math.sqrt(b.H);
  const of = { pelvis: [len('pelvis', 'chest'), my.hipX / mo.hipX, g], chest: [len('chest', 'neck'), my.shoulderX / mo.shoulderX, g], head: [b.head, b.head, b.head] };
  const limb = (k) => [k, g, g], arm = my.upperArm / mo.upperArm, fore = (my.foreArm - WRIST) / (mo.foreArm - WRIST);
  return BONES.map((n) => of[n] || (n.startsWith('uarm') ? limb(arm) : n.startsWith('farm') ? limb(fore) : n.startsWith('thigh') ? limb(my.thigh / mo.thigh) : n.startsWith('shin') ? limb(my.shin / mo.shin) : n.startsWith('clav') ? [g, g, g] : [1, 1, 1]));
}

/** Étire une matrice de peau (m, en place) : de k le long de l'axe u, de g en travers, autour du point p. */
export function stretch(m, p, u, k, g) {
  const e = m.elements, d = k - g;
  for (let c = 0; c < 16; c += 4) {
    const w = e[c + 3], x = e[c] - w * p.x, y = e[c + 1] - w * p.y, z = e[c + 2] - w * p.z, a = d * (x * u.x + y * u.y + z * u.z);
    e[c] = g * x + a * u.x + w * p.x; e[c + 1] = g * y + a * u.y + w * p.y; e[c + 2] = g * z + a * u.z + w * p.z;
  }
  return m;
}

/** Positions du coureur sur son vélo : assis, en danseuse, mains en haut du cintre, et celles que l'allure demande sur un cintre de route. */
export function plansOf(L, position, mo) {
  const racing = ['tops', 'hoods', 'hoods_bent', 'drops'].includes(position), at = (id) => plan(L, id, false, mo);
  return {
    seat: at(position), stand: plan(L, 'hoods', true, mo), tops: racing && L.F.bar !== 'flat' ? at('tops') : null,
    // sur un cintre de route, la position change en roulant (rider-anim.js) ; sinon elle reste celle de la tenue
    ride: racing && L.cockpit.dropBar ? Object.fromEntries(['neutral', 'cruise', 'tops', 'aero', 'drops'].map((k) => [k, at(k)])) : null,
  };
}

/** Rang, dans l'état d'un coureur, des nombres de son gabarit (rider-shading.js, ST.build) : SIZE flottants. */
export const SIZE = 16;
/**
 * Le modèle M ({morph, layout, plans, G}) au gabarit b : morphologie, vélo réglé, positions, échelles des os (`scale`), `state` (pour les shaders) et `eye` (m) :
 * de combien ses yeux sont plus hauts que ceux du corps modelé.
 */
export function fitModel(M, b) {
  const morph = fitMorph(M.morph, b), layout = fitBike(M.layout, b, M.morph, morph), plans = plansOf(layout, M.G.position, morph);
  const J = joints(M.plans.seat, 0, M.layout.BB, M.morph), K = joints(plans.seat, 0, layout.BB, morph), t = b.thick;
  return Object.assign({}, M, { morph, layout, plans, scale: boneScales(J, K, M.morph, morph, b), eye: K.head.y - J.head.y,
    state: Float32Array.of(t.pelvis, t.chest, t.uarm, t.thigh, t.farm, t.shin, b.belly, 0, ...layout.move) });
}
