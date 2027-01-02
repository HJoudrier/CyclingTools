/* Virtual Ride 3D Réaliste — vélo : la géométrie des cadres (route alu,
   endurance, grimpeur, aéro, contre-la-montre, gravel, VTT, ville), en pièces détaillées : tubes ronds ou profilés, fourche, potence
   et cintre (cocottes, leviers, guidoline), selle, tige, étriers ou disques, pédalier (plateaux, manivelles, pédales), cassette,
   dérailleur, chaîne, bidon et porte-bidon, roues (jante à hauteur de profil, rayons, moyeu, lenticulaire), pneus à flanc beige
   ou crampons ; compteur, gaines et durites, porte-bidons, étriers. Les arêtes sont arrondies et les tubes s'évasent à leurs jonctions.
   Chaque sommet porte sa couleur, son matériau (rugosité, métal, vernis) et ses coordonnées de matière (aTex : le shader de
   rider-bike.js y dessine tissage du carbone, maillons, dentures, perçages…) ; la peinture du cadre (masque) prend la couleur du
   coureur. Quatre maillages : le vélo, la roue avant, la roue arrière, le pédalier (qui tournent). */
import * as THREE from '../vendor/three/three.module.min.js';
import { joinGeometries } from './geo-pack.js';

const R = 0.34;
const HEAD = 0.3125;
const FRAME_BASE = { st: 0.815, seat: 0.3065, ht: 0.86, hb: [0.70, 0.41], k: 1, prof: 1, stays: 0, bar: 'drop', flare: 0, fork: 'road', bottle: true };
const FRAMES = {
  classic: {}, alu: { k: 1.3 }, endurance: { st: 0.80, ht: 0.895, k: 1.05 }, climber: { k: 0.78 },
  aero: { st: 0.80, k: 1.1, prof: 2.3, stays: 0.6, bar: 'aero' },
  tt: { st: 0.79, seat: 0.2126, saddleZ: -0.215, ht: 0.80, hb: [0.66, 0.422], k: 1.1, prof: 2.7, stays: 0.58, bar: 'tt', bottle: false, hug: 0.02 },
  gravel: { st: 0.76, ht: 0.90, hb: [0.71, 0.407], k: 1.15, flare: 0.045 },
  mtb: { st: 0.74, ht: 0.88, hb: [0.73, 0.41], k: 1.4, bar: 'flat', fork: 'susp' },
  // piste : ni frein, ni dérailleur, ni bidon ; cadre profilé, arrière très court, poste de pilotage bas
  piste: { st: 0.80, ht: 0.815, k: 1.05, prof: 2.4, stays: 0.6, bar: 'drop', bottle: false, track: true },
  city: { st: 0.75, ht: 0.92, k: 1.15, bar: 'city', fenders: true, rack: true },
};
const WHEELS = {
  tri: { depth: 0.045, carbon: true, spokes: 20 }, box: { depth: 0.018, alu: true, spokes: 32, cross: true }, alu: { depth: 0.025, alu: true, dark: true, spokes: 24, cross: true },
  climb: { depth: 0.03, carbon: true, spokes: 24 }, c45: { depth: 0.045, carbon: true, spokes: 20 }, c65: { depth: 0.06, carbon: true, spokes: 20 },
  piste: { rear: 'lenticular', front: 'batons' }, batons: { depth: 0.055, carbon: true, blades: 5 },      // roues de piste : pleine derrière, à bâtons devant
  c80: { depth: 0.08, carbon: true, spokes: 18 }, disc: { rear: 'lenticular', front: 'c80' }, gravel: { depth: 0.025, alu: true, dark: true, spokes: 28, cross: true, wide: true },
};
/** Hauteurs (mm) des jantes de carbone : leur inscription, CARBON30 à CARBON80 (planche : rider-shading.js, kitAtlas). Une roue pleine n'a pas de hauteur : rien. */
export const RIM_MM = [30, 45, 60, 80, 55];
const rimWord = (depth) => RIM_MM.indexOf(Math.round(depth * 1000)) + 1;      // 0 : pas d'inscription
const TIRES = { race: { r: 0.016, wall: [0.45, 0.3, 0.16] }, road: { r: 0.018 }, tubeless: { r: 0.019 }, training: { r: 0.02 }, gravel: { r: 0.029, wall: [0.4, 0.28, 0.15], knobs: 0.006 }, mtb: { r: 0.035, knobs: 0.01 } };
export const POSITIONS = {
  upright: { grip: 'tops', e: 1.0 }, tops: { grip: 'tops', e: 0.975 }, hoods: { grip: 'hoods', e: 0.98 }, hoods_bent: { grip: 'hoods', e: 0.81 },
  drops: { grip: 'drops', e: 0.86 }, forearms: { grip: 'forearms', tuckK: 0.4 }, tt: { grip: 'pads', tuckK: 0.25 }, tt_pro: { grip: 'pads', tuckK: 0.25, pro: true },
};
/** Positions prises en roulant, sur un cintre de route (posture.js) : e règle le coude ; flat : buste jamais plus bas que cet angle (rad).
 *  neutral : mains aux cocottes ; cruise : les mêmes, bras tendus, buste relevé ; aero : bras fléchis à 90°, avant-bras à l'horizontale. */
const RIDING = { neutral: { grip: 'hoods', e: 0.91 }, cruise: { grip: 'hoods', e: 0.985 }, aero: { grip: 'hoods', e: 0.72, flat: 0.23 } };
const has = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
export function normGear(g) {
  g = g || {};
  const pick = (t, k, d) => (has(t, k) ? k : d);
  return {
    frame: pick(FRAMES, g.frame, 'aero'), wheels: pick(WHEELS, g.wheels, 'c45'), tire: pick(TIRES, g.tire, 'road'), position: pick(POSITIONS, g.position, 'hoods'),
    helmet: ['road', 'city', 'aero', 'tt'].includes(g.helmet) ? g.helmet : 'road', clothing: ['loose', 'fitted', 'aero', 'skinsuit', 'skinsuit_tt'].includes(g.clothing) ? g.clothing : 'fitted',
    glasses: ['none', 'sport', 'shield'].includes(g.glasses) ? g.glasses : 'sport', socks: ['short', 'classic', 'aero'].includes(g.socks) ? g.socks : 'classic',
    shoes: ['flat', 'mtb', 'road', 'carbon', 'aero'].includes(g.shoes) ? g.shoes : 'road', sex: g.sex === 'f' ? 'f' : 'm',
  };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Cotes du cadre (m, repère du vélo). */
export function frameLayout(id) {
  const F = Object.assign({}, FRAME_BASE, FRAMES[id] || {});
  const rearAxle = V(0, R, -0.5), frontAxle = V(0, R, 0.57), BB = V(0, 0.28, -0.08);
  const onSeat = (y) => V(0, y, BB.z - (y - BB.y) * F.seat);
  const onHead = (y) => V(0, y, F.hb[1] - (y - F.hb[0]) * HEAD);
  const L = { F, rearAxle, frontAxle, BB, onSeat, onHead, stTop: onSeat(F.st), htTop: onHead(F.ht), htBot: V(0, F.hb[0], F.hb[1]), saddle: onSeat(0.965) };
  if (F.saddleZ) L.saddle.z = F.saddleZ;
  L.dtHalf = 0.026 * F.k * (F.prof > 1.2 ? Math.sqrt(F.prof) : 1);
  L.dt = [BB, onHead(F.hb[0] + 0.05)];
  L.arc = null;
  if (F.hug) {
    const A = frontAxle, rc = R + L.dtHalf + F.hug, at = (a) => V(0, A.y + Math.sin(a) * rc, A.z + Math.cos(a) * rc);
    let a0 = Math.atan2(BB.y - A.y, BB.z - A.z); if (a0 < 0) a0 += Math.PI * 2;
    const from = a0 - Math.acos(rc / Math.hypot(BB.y - A.y, BB.z - A.z));
    const c0 = F.hb[0] - A.y, c1 = F.hb[1] - A.z, qa = 1 + HEAD * HEAD, qb = 2 * (c0 - c1 * HEAD), qc = c0 * c0 + c1 * c1 - rc * rc;
    const s = (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
    const to = Math.atan2(c0 + s, c1 - s * HEAD);
    if (to < from) { L.dt = [BB, at(from)]; L.arc = { r: rc, from, to, at }; }
  }
  const u = L.dt[1].clone().sub(BB).normalize(), inward = V(0, u.z, -u.y);
  L.bottle = { center: BB.clone().addScaledVector(u, 0.25).addScaledVector(inward, L.dtHalf + 0.035 + 0.003), dir: u };
  L.cockpit = cockpit(F, L.htTop);
  return L;
}

/** Cotes du poste de pilotage (repère du vélo) ; la place des mains : gripFrames. */
function cockpit(F, ht) {
  const ck = {};
  if (F.bar === 'drop' || F.bar === 'aero') {
    const aero = F.bar === 'aero', by = ht.y + (aero ? 0.012 : 0.025), bz = ht.z + 0.14, w = 0.21, fl = F.flare;
    Object.assign(ck, { by, bz, w, fl, tops: 0.15, forearm: [0.14, by + 0.048, bz - 0.02], forearmHand: [0.1, by + 0.035, bz + 0.24], dropBar: true });
  } else if (F.bar === 'tt') {
    const by = ht.y - 0.015, bz = ht.z + 0.115;
    Object.assign(ck, { by, bz, dropsE: 0.86 });
  } else if (F.bar === 'flat') {
    const by = ht.y + 0.05, bz = ht.z + 0.11;
    Object.assign(ck, { by, bz });
  } else {
    const by = ht.y + 0.06, bz = ht.z + 0.07;
    Object.assign(ck, { by, bz });
  }
  if (!ck.dropsE) ck.dropsE = ck.dropBar ? 0.86 : 0.8;
  return ck;
}

/** Cintre de route, du milieu à l'extrémité droite (points lissés) ; ck : cotes du poste de pilotage. */
export function barPath({ by, bz, w, fl }, sx = 1) {
  return smoothPath([V(0, by, bz), V(sx * (w - 0.03), by, bz + 0.002), V(sx * w, by + 0.006, bz + 0.05), V(sx * (w + fl * 0.15), by + 0.01, bz + 0.1), V(sx * (w + fl * 0.4), by - 0.035, bz + 0.122), V(sx * (w + fl * 0.8), by - 0.09, bz + 0.095), V(sx * (w + fl), by - 0.115, bz + 0.035)], 5);
}

/** Longueur (m) du poignet à la prise de la main : l'avant-bras de la morphologie la compte. */
export const WRIST = 0.07;

/**
 * Les deux mains sur une prise : [{ W : poignet, q : orientation de la main (x : côté, y : dos de la main, z : vers les doigts), k : forme }].
 * k = 'tops' (paume à plat sur le haut du cintre), 'hoods' (sur la cocotte : paume tournée vers l'intérieur, index et majeur le long du levier),
 * 'drops' (au creux du cintre : poing fermé, paume vers l'intérieur). C'est le guidon qui oriente la main ; l'avant-bras suit.
 */
export function gripFrames(L, grip, co) {
  const F = L.F, ck = L.cockpit, { by, bz } = ck, road = !!ck.dropBar;
  if (road && F.track && grip === 'hoods') grip = 'drops';      // cintre de piste : pas de cocottes
  let k, C, out, dir, off;                                    // C : point tenu ; out : dos de la main ; dir : vers les doigts ; off : C dans le repère de la main
  if (road && grip === 'drops') {
    // le creux : là où le cintre redescend, sous la cocotte
    const p = barPath(ck), top = p.reduce((m, v, i) => (v.y > p[m].y ? i : m), 0); let i = top; while (i < p.length - 2 && p[i].y > by - 0.062) i++;
    const A = p[i - 1].clone().sub(p[i + 1]).normalize(); k = 'drops'; C = p[i].clone(); out = V(1, 0, 0).addScaledVector(A, -A.x).normalize(); dir = A.clone().negate().cross(out); off = V(0, -0.0322, 0.078);
  } else if ((road && grip === 'tops') || F.bar === 'flat') {
    k = 'tops'; C = road ? V(ck.tops, by, bz + 0.001) : V(0.295, by, bz); out = V(0, 1, 0); dir = V(-0.12, -0.12, 1); off = V(0, -0.017 - (!road ? 0.0165 : F.bar === 'aero' ? 0.008 : 0.0145), 0.078);
  } else {
    k = 'hoods'; off = V(-0.005, -0.0355, 0.05); out = V(0.88, 0.47, 0);
    if (co && grip !== 'hoods') { C = V(co.ext[0], co.ext[1] - 0.012, co.ext[2] - 0.035); dir = V(0, 0.12, 1); out = V(1, 0.15, 0); }          // prolongateurs
    else if (grip === 'forearms' && ck.forearmHand) { C = V(ck.forearmHand[0], ck.forearmHand[1] - 0.02, ck.forearmHand[2] - 0.03); dir = V(-0.1, -0.05, 1); }
    else if (road) { C = V(ck.w + ck.fl * 0.15, by + 0.027, bz + 0.086); dir = V(-0.04, -0.28, 1); }
    else if (F.bar === 'tt') { C = V(0.205, by - 0.008, bz + 0.09); dir = V(0, -0.2, 1); }
    else { C = V(0.262, by + 0.024, bz - 0.095); dir = V(-0.3, -0.25, 1); }
  }
  dir.normalize(); out.addScaledVector(dir, -out.dot(dir)).normalize();
  return [-1, 1].map((sx) => {
    const y = V(out.x * sx, out.y, out.z), z = V(dir.x * sx, dir.y, dir.z), x = y.clone().cross(z), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    return { W: V(C.x * sx, C.y, C.z).sub(V(off.x * sx, off.y, off.z).applyQuaternion(q)), q, k };
  });
}

/** Milieu de la paume d'une prise. */
export const palmOf = (G) => V(0, 0, WRIST).applyQuaternion(G.q).add(G.W);

/** Manchettes et prolongateurs : position des coudes et des mains. */
export function clipOns(L, pro) {
  const F = L.F, ck = L.cockpit;
  const tt = F.bar === 'tt';
  const y = tt ? ck.by : ck.by + 0.012, z = ck.bz - (tt ? 0.04 : 0.03), rise = tt ? 0.07 : 0.035;
  const px = pro ? 0.075 : 0.09, py = y + rise;
  return { y, z, rise, px, py, pad: [px, py + 0.06, z], ext: pro ? [0.045, py + 0.085, z + 0.25] : [0.055, py + 0.06, z + 0.27] };
}

/* Pédalage : manivelle (m) ; pied : la cheville au-dessus (up) et en arrière (back) de l'axe de la pédale, la plante sur l'axe ;
   fwd : bout de l'os du pied, devant l'axe. */
export const CRANK = 0.17;
export const FOOT = { up: 0.087, back: 0.125, fwd: 0.085 };
/** Inclinaison du pied (rad, pointe plus basse que le talon) à la phase phi du tour (0 : pédale en haut, π/2 : devant) : presque à
 *  plat en poussant (vers 3 heures), talon relevé en remontant (vers 9-10 heures) ; stand : en danseuse, talon plus haut. */
export function footPitch(phi, stand) {
  return 0.35 - 0.21 * Math.cos(phi - 1.83) + 0.12 * (stand || 0);
}

const MORPH = { shoulderX: 0.178, upperArm: 0.333, foreArm: 0.327, torso: 0.52, thigh: 0.435, shin: 0.435 };
/** Hauteur des hanches (leur milieu) : au-dessus de la selle, là où le genou reste fléchi de 37° en bas du coup de pédale (la
 *  moyenne mesurée chez des coureurs professionnels ; entre 7 et 10 cm au-dessus de la selle : les ischions sont posés dessus,
 *  l'articulation est plus haut). */
export function hipHeight(L, morph) {
  const M = morph || MORPH, p = footPitch(Math.PI, 0);
  const ay = L.BB.y - CRANK + FOOT.up * Math.cos(p) + FOOT.back * Math.sin(p), az = L.BB.z - FOOT.back * Math.cos(p) + FOOT.up * Math.sin(p);
  const D2 = M.thigh * M.thigh + M.shin * M.shin + 2 * M.thigh * M.shin * Math.cos(37 * Math.PI / 180), dz = L.saddle.z + 0.02 - az;
  return Math.max(L.saddle.y + 0.07, Math.min(L.saddle.y + 0.1, ay + Math.sqrt(Math.max(0, D2 - dz * dz))));
}

/** Plan de la position : le milieu des hanches (au-dessus de la selle), le milieu des épaules, les mains, et, avant-bras posés, les appuis (pads) et les coudes. L'angle du buste
 *  est cherché pour que l'épaule soit à e × longueur du bras des mains ; avant-bras posés, à une longueur de bras du coude.
 *  stand : en danseuse (mains sur les cocottes, hanches au-dessus du boîtier de pédalier, épaules au-dessus du cintre). */
export function plan(L, posId, stand, morph) {
  const P = POSITIONS[posId] || RIDING[posId] || POSITIONS.hoods, ck = L.cockpit, M = morph || MORPH;
  const side = (p) => [V(-p[0], p[1], p[2]), V(p[0], p[1], p[2])];
  const pelvis = V(0, hipHeight(L, M), L.saddle.z + 0.02);
  const TORSO = M.torso || MORPH.torso;
  let pads = null, e = P.grip === 'drops' ? ck.dropsE : P.e;
  const co = P.grip === 'pads' || (P.grip === 'forearms' && L.F.bar === 'tt') ? clipOns(L, P.pro) : null;
  if (P.grip === 'forearms' && ck.forearm) pads = side(ck.forearm);
  else if (co) pads = side(co.pad);
  const grips = gripFrames(L, P.grip, co);
  // avant-bras posés : il part du poignet, passe par l'appui et finit au coude, juste derrière ; l'épaule est à une longueur de bras du coude
  const elbows = pads && pads.map((p, i) => p.clone().sub(grips[i].W).setLength(M.foreArm - WRIST).add(grips[i].W));
  let a = 0.6;
  {
    const h = elbows ? elbows[1] : grips[1].W, reach = elbows ? M.upperArm : (M.upperArm + M.foreArm - WRIST) * e;
    let lo = P.flat || 0.08, hi = 1.3;
    for (let k = 0; k < 22; k++) {
      a = (lo + hi) / 2;
      const d = Math.hypot(Math.abs(h.x) - M.shoulderX, h.y - (pelvis.y + TORSO * Math.sin(a)), h.z - (pelvis.z + TORSO * Math.cos(a)));
      if (d < reach) lo = a; else hi = a;
    }
  }
  if (stand) {
    // épaules au-dessus du cintre, aussi hautes que le bras le permet sans se tendre
    pelvis.y += 0.075; pelvis.z += 0.17; a = 0.66;
    const h = grips[1].W, far = (M.upperArm + M.foreArm - WRIST) * 0.945;
    while (a > 0.2 && Math.hypot(h.x - M.shoulderX, h.y - pelvis.y - TORSO * Math.sin(a), h.z - pelvis.z - TORSO * Math.cos(a)) > far) a -= 0.01;
  }
  const shoulder = V(0, pelvis.y + TORSO * Math.sin(a), pelvis.z + TORSO * Math.cos(a));
  // côté où le coude plie pour se trouver là (joints, body.js) : les os gardent leur longueur, le coude n'est jamais placé de force
  const bends = elbows && elbows.map((p, i) => p.clone().sub(V((i ? 1 : -1) * M.shoulderX, shoulder.y, shoulder.z)).normalize());
  return { pelvis, shoulder, hands: grips.map(palmOf), pads, elbows, bends, grips, drops: ck.dropBar && !L.F.track && (P.grip === 'hoods' || P.grip === 'tops') ? gripFrames(L, 'drops', null) : null, pro: !!P.pro, tuckK: P.tuckK || 1, clipOns: co };
}

/* ---------------------------------------------------------------- constructeur de géométrie */

/** Matières dessinées par le shader (rider-bike.js) : le rang va dans aTex.z ; 100 de plus : la pièce tourne avec le guidon. */
export const STUFF = { PLAIN: 0, PAINT: 1, CARBON: 2, BRUSHED: 3, CHAIN: 4, SPOKE: 5, ROTOR: 6, TIRE: 7, TAPE: 8, TEETH: 9, SCREEN: 10, BOTTLE: 11, SADDLE: 12, RIM: 13, CABLE: 14, LOGO: 15, BOTTLE2: 16, RUBBER: 17 };
const K = STUFF;
// matériaux : [albédo r, g, b, rugosité, métal, vernis, masque de peinture (0 non, 0,5 liseré, 1 cadre), matière]
const MAT = {
  paint: [0.5, 0.5, 0.5, 0.36, 0.35, 1.0, 1, K.PAINT], logo: [0.5, 0.5, 0.5, 0.36, 0.35, 1.0, 1, K.LOGO], accent: [0.9, 0.9, 0.9, 0.3, 0.0, 1.0, 0.5, K.PLAIN],
  carbon: [0.022, 0.022, 0.025, 0.4, 0.0, 0.9, 0, K.CARBON], matte: [0.026, 0.026, 0.028, 0.62, 0.0, 0.0, 0, K.RUBBER], black: [0.018, 0.018, 0.02, 0.42, 0.0, 0.25, 0, K.PLAIN],
  alu: [0.72, 0.73, 0.75, 0.3, 1.0, 0.0, 0, K.BRUSHED], steel: [0.6, 0.6, 0.62, 0.24, 1.0, 0.0, 0, K.PLAIN], darkMetal: [0.085, 0.086, 0.092, 0.34, 1.0, 0.15, 0, K.BRUSHED],
  chain: [0.5, 0.49, 0.47, 0.3, 1.0, 0.0, 0, K.CHAIN], cog: [0.42, 0.42, 0.43, 0.34, 1.0, 0.0, 0, K.TEETH], ring: [0.06, 0.061, 0.066, 0.33, 1.0, 0.0, 0, K.TEETH],
  rubber: [0.028, 0.028, 0.029, 0.86, 0.0, 0.0, 0, K.TIRE], tape: [0.03, 0.03, 0.033, 0.72, 0.0, 0.0, 0, K.TAPE], hood: [0.02, 0.02, 0.022, 0.66, 0.0, 0.0, 0, K.RUBBER],
  saddle: [0.02, 0.02, 0.021, 0.5, 0.0, 0.12, 0, K.SADDLE], bottle: [0.82, 0.82, 0.8, 0.4, 0.0, 0.15, 0, K.BOTTLE], bottle2: [0.82, 0.82, 0.8, 0.4, 0.0, 0.15, 0, K.BOTTLE2],
  rimC: [0.02, 0.02, 0.023, 0.34, 0.0, 0.85, 0, K.RIM], rimA: [0.62, 0.63, 0.65, 0.3, 1.0, 0.0, 0, K.BRUSHED], rimD: [0.055, 0.056, 0.06, 0.36, 1.0, 0.0, 0, K.BRUSHED],
  spokeD: [0.05, 0.05, 0.055, 0.35, 1.0, 0.0, 0, K.SPOKE], spokeS: [0.62, 0.62, 0.64, 0.25, 1.0, 0.0, 0, K.SPOKE], rotor: [0.55, 0.55, 0.56, 0.3, 1.0, 0.0, 0, K.ROTOR],
  cable: [0.02, 0.02, 0.02, 0.45, 0.0, 0.2, 0, K.CABLE], screen: [0.03, 0.035, 0.04, 0.12, 0.0, 1.0, 0, K.SCREEN], reflector: [0.6, 0.05, 0.03, 0.3, 0, 0.5, 0, K.PLAIN],
};

let LOW = 0;       // vélo lointain : géométrie allégée (1), réduite à la silhouette (2)
let ROUND = false; // paliers légers : pneus et jantes à plus de facettes sur le tour, moins dans le profil
let THIN = false;  // mêmes pièces que le vélo complet, moins de facettes (paliers légers, js/quality.js)

class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.t = []; this.i = []; this.steer = 0; }
  get count() { return this.p.length / 3; }
  v(p, n, mat, tu, tv, aux) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(mat[0], mat[1], mat[2]); this.m.push(mat[3], mat[4], mat[5], mat[6]);
    this.t.push(tu || 0, tv || 0, (mat[7] || 0) + this.steer, aux || 0);
    return this.count - 1;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 4));
    g.setAttribute('aTex', new THREE.Float32BufferAttribute(this.t, 4));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
  // tube le long d'un chemin (points), rayons r0 → r1 (ou une liste, un par point), profil (prof : profondeur / largeur dans le plan du
  // cadre), sections fermées ; sq : section plus ou moins carrée (2 : ellipse). Matière : (longueur, angle, rayon).
  tube(pts, r0, r1, mat, sides, prof, caps, sq) {
    sides = sides || 12; prof = prof || 1; sq = sq || 2;
    if (LOW > 1 && !Array.isArray(r0) && r0 < 0.0075) return;   // câbles, chaîne, tiges : moins d'un pixel
    const R = Array.isArray(r0) ? r0 : null;
    let keep = pts.map((p, k) => k);
    if (THIN) sides = Math.max(5, Math.round(sides * 0.6));
    if (LOW) { sides = LOW > 1 ? 3 : Math.max(4, Math.round(sides / 2)); if (pts.length > 4) keep = keep.filter((k) => k % 2 === 0 || k === pts.length - 1); }
    const P = keep.map((k) => pts[k]), n = P.length, base = this.count;
    // la largeur de la section suit x ; sur un tube qui part en travers du vélo (haut du cintre), elle est transportée de point en point à
    // partir de la verticale : projeter x y ferait tourner la section d'un quart de tour entre deux points, et le tube se pincerait
    const side = V(1, 0, 0), span = P[1].clone().sub(P[0]), across = Math.abs(span.x) > 0.8 * span.length();
    if (across) side.set(0, 1, 0);
    let len = 0;
    for (let k = 0; k < n; k++) {
      const p = P[k], t = k / (n - 1);
      if (k) len += p.distanceTo(P[k - 1]);
      // tangente moyenne : les coudes sont lisses
      const dir = (k === 0 ? P[1].clone().sub(p) : k === n - 1 ? p.clone().sub(P[k - 1]) : P[k + 1].clone().sub(p).normalize().add(p.clone().sub(P[k - 1]).normalize())).normalize();
      const u = side.clone().addScaledVector(dir, -side.dot(dir));
      if (u.lengthSq() < 1e-6) u.set(0, 1, 0).addScaledVector(dir, -dir.y);
      u.normalize(); if (across) side.copy(u);
      const w = new THREE.Vector3().crossVectors(dir, u).normalize();
      const r = R ? R[keep[k]] : r0 + (r1 - r0) * t;
      const sx = 1 / Math.sqrt(prof), sz = Math.sqrt(prof), e = 2 / sq;
      // évasement du tube : la normale s'incline avec la variation de rayon (raccords lissés)
      const ka = Math.max(0, k - 1), kb = Math.min(n - 1, k + 1), sl = R && kb > ka ? (R[keep[kb]] - R[keep[ka]]) / Math.max(1e-5, P[kb].distanceTo(P[ka])) : 0;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const cx = Math.sign(ca) * Math.abs(ca) ** e, cz = Math.sign(sa) * Math.abs(sa) ** e;
        const off = u.clone().multiplyScalar(cx * r * sx).addScaledVector(w, cz * r * sz);
        const nn = u.clone().multiplyScalar(Math.sign(ca) * Math.abs(ca) ** (2 - e) / sx).addScaledVector(w, Math.sign(sa) * Math.abs(sa) ** (2 - e) / sz).normalize().addScaledVector(dir, -sl).normalize();
        this.v(p.clone().add(off), nn, mat, len, a, r);
      }
    }
    for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) {
      const a = base + k * (sides + 1) + s, b = a + sides + 1;
      this.i.push(a, a + 1, b, a + 1, b + 1, b);
    }
    if (caps !== false) for (const [k, sgn] of [[0, -1], [n - 1, 1]]) {
      const p = P[k], dir = (k === 0 ? P[1].clone().sub(p) : p.clone().sub(P[n - 2])).normalize().multiplyScalar(sgn);
      // bout : un anneau à part (arête nette), légèrement bombé
      const ring = base + k * (sides + 1), r2 = this.count, rr = R ? R[keep[k]] : (k ? r1 : r0);
      for (let s = 0; s < sides; s++) { const q = (ring + s) * 3; this.v(V(this.p[q], this.p[q + 1], this.p[q + 2]), dir, mat, k ? len : 0, (s / sides) * Math.PI * 2, rr); }
      const c = this.v(p.clone().addScaledVector(dir, Math.min(0.002, rr * 0.15)), dir, mat, k ? len : 0, 0, rr);
      for (let s = 0; s < sides; s++) { const a = r2 + s, b = r2 + (s + 1) % sides; if (sgn > 0) this.i.push(c, a, b); else this.i.push(c, b, a); }
    }
  }
  // boîte orientée aux arêtes arrondies (centre, demi-tailles, rotation autour de x, rayon des arêtes) ; au loin, une boîte simple
  box(c, hx, hy, hz, mat, rotX, rad) {
    const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), rotX || 0);
    const faces = [[V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)], [V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)], [V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)], [V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)], [V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)], [V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)]];
    const h = [hx, hy, hz], r = LOW ? 0 : rad === undefined ? Math.min(hx, hy, hz) * 0.42 : rad;
    const dot3 = (d, k) => (k === 0 ? d.x : k === 1 ? d.y : d.z);
    for (const [n, a, b] of faces) {
      const base = this.count, axis = (d) => (d.x ? 0 : d.y ? 1 : 2), ha = h[axis(a)], hb = h[axis(b)], hn = h[axis(n)];
      const g = r > 0 ? (H) => [-H, -(H - r), H - r, H] : (H) => [-H, H], ga = g(ha), gb = g(hb), m = ga.length;
      for (const pb of gb) for (const pa of ga) {
        const s = [0, 0, 0];
        s[axis(n)] = hn * dot3(n, axis(n)); s[axis(a)] = pa; s[axis(b)] = pb;
        const inn = s.map((x, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, x)));
        const nn = r > 0 ? V(s[0] - inn[0], s[1] - inn[1], s[2] - inn[2]).normalize() : n.clone();
        const p = V(inn[0] + nn.x * r, inn[1] + nn.y * r, inn[2] + nn.z * r);
        this.v((r > 0 ? p : V(s[0], s[1], s[2])).applyQuaternion(q).add(c), nn.applyQuaternion(q), mat, pa, pb, dot3(n, 1) > 0.5 ? 1 : 0);
      }
      for (let y = 0; y < m - 1; y++) for (let x = 0; x < m - 1; x++) { const o = base + y * m + x; this.i.push(o, o + 1, o + m + 1, o, o + m + 1, o + m); }
    }
  }
  // révolution autour de l'axe x (roues) ou d'un axe donné : profil [(rayon, x)] ; mats par segment. Matière : (angle, abscisse du profil).
  // tour : matière (angle, rang sur le profil, rayon + mark)
  /** Solide de révolution. profile : [[rayon, abscisse]…], abscisses croissantes là où la surface regarde vers le dehors ; à l'envers, on verrait l'intérieur. */
  lathe(profile, mats, segs, center, axis, fixed, mark = 0) {
    segs = segs || 64;
    if (THIN && !fixed) segs = Math.max(20, Math.round(segs / 2));
    if (LOW && !fixed) segs = LOW > 1 ? 12 : Math.max(12, Math.round(segs / 4));
    const base = this.count, n = profile.length;
    const q = axis ? new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), axis) : null;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < n; k++) {
        const [r, x] = profile[k];
        const prev = profile[Math.max(0, k - 1)], next = profile[Math.min(n - 1, k + 1)];
        // normale du profil : perpendiculaire à la tangente (dr, dx)
        const dr = next[0] - prev[0], dx = next[1] - prev[1];
        const nr = dx, nx = -dr, l = Math.hypot(nr, nx) || 1;
        const p = V(x, ca * r, sa * r), nn = V(nx / l, ca * nr / l, sa * nr / l);
        if (q) { p.applyQuaternion(q); nn.applyQuaternion(q); }
        this.v(p.add(center), nn, mats[Math.min(k, mats.length - 1)], a, k / (n - 1), r + mark);
      }
    }
    for (let s = 0; s < segs; s++) for (let k = 0; k < n - 1; k++) {
      const a = base + s * n + k, b = a + n;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // couronne plate d'axe x entre deux rayons (plateau, pignon, disque), deux faces et la tranche ; matière : (rayon, angle, aux)
  annulus(x, th, r0, r1, segs, mat, aux) {
    if (THIN) segs = Math.max(16, Math.round(segs / 2));
    if (LOW) segs = LOW > 1 ? 8 : Math.max(10, Math.round(segs / 3));
    for (const sg of [-1, 1]) {
      const base = this.count;
      for (let s = 0; s <= segs; s++) { const a = s / segs * Math.PI * 2; for (const r of [r0, r1]) this.v(V(x + sg * th / 2, Math.cos(a) * r, Math.sin(a) * r), V(sg, 0, 0), mat, r, a, aux); }
      for (let s = 0; s < segs; s++) { const a = base + s * 2; if (sg > 0) this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
}

/* ---------------------------------------------------------------- pièces */

/** Rayon intérieur de la jante (0 : roue pleine) et couverture des rayons, pour leur voile à grande vitesse (rider-bike.js). */
function spokeInfo(spec, tire, front) {
  if (!front && spec.rear === 'lenticular') return { r: 0, n: 0 };
  const W = spec.rear ? WHEELS[front ? spec.front : 'c80'] : spec;
  return { r: R - (TIRES[tire] || TIRES.road).r * 1.6 - (W.depth || 0.025), n: W.blades ? 0 : W.spokes || 24, dark: !!W.carbon };
}

function wheel(spec, tire, front, wide, track) {
  const g = new GB();
  const c = V(0, 0, 0);
  const T = TIRES[tire] || TIRES.road;
  const tr = T.r;
  const rimR = R - tr * 1.6;
  const lent = !front && spec.rear === 'lenticular';
  const W = spec.rear ? WHEELS[front ? spec.front : 'c80'] : spec;
  // pneu : tore, flanc beige éventuel, crampons
  const turn = !ROUND ? 0 : LOW > 1 ? 24 : LOW ? 36 : THIN ? 72 : 0;       // facettes du tour
  const tp = [], NP = LOW > 1 ? 4 : LOW ? (turn ? 6 : 8) : turn ? 8 : 16;
  for (let k = 0; k <= NP; k++) {
    const a = -Math.PI * 0.85 + (k / NP) * Math.PI * 1.7;
    tp.push([rimR + tr * 0.6 + Math.cos(a) * tr, Math.sin(a) * tr * 0.92]);
  }
  const wall = T.wall ? [...T.wall, 0.8, 0, 0, 0, K.TIRE] : MAT.rubber;
  g.lathe(tp, tp.map((p, k) => (k < NP * 0.25 || k > NP * 0.75 ? wall : MAT.rubber)), turn || 96, c, null, turn > 0);
  if (T.knobs && !LOW) {
    // gravier : pavés bas et longs, serrés ; VTT : crampons hauts. Les rangées des bords sont décalées d'un demi-pas
    const big = T.knobs > 0.008, hx = big ? 0.0085 : 0.0048, hy = big ? 0.0055 : 0.0022, hz = big ? 0.0062 : 0.0082;
    for (let k = 0; k < 64; k++) {
      for (const sx of [-0.6, 0, 0.6]) {
        const a = ((k + (sx ? 0.5 : 0)) / 64) * Math.PI * 2;
        const p = V(sx * tr, Math.cos(a) * (rimR + tr * 1.55), Math.sin(a) * (rimR + tr * 1.55));
        g.box(p, hx, hy, hz, MAT.matte, -a, 0);
      }
    }
  }
  // jante
  const depth = lent ? 0 : W.depth || 0.025;
  const rimMat = W.carbon ? MAT.rimC : W.dark ? MAT.rimD : MAT.rimA;
  const half = (wide ? 0.014 : 0.0115);
  if (lent) {
    const prof = [[0.02, 0.034], [0.05, 0.028], [rimR * 0.4, 0.022], [rimR * 0.7, 0.0165], [rimR - 0.004, half], [rimR + 0.004, 0], [rimR - 0.004, -half], [rimR * 0.7, -0.0165], [rimR * 0.4, -0.022], [0.05, -0.028], [0.02, -0.034]].reverse();
    g.lathe(prof, [MAT.rimC], turn || 72, c, null, turn > 0);
  } else {
    // profil caréné : flancs bombés, nez arrondi du côté du moyeu, gorge du pneu
    const inner = rimR - depth, deep = Math.min(1, depth / 0.045), prof = [[rimR + 0.002, half * 0.85], [rimR - 0.001, half]];
    const N = LOW > 1 ? 1 : LOW ? (turn ? 2 : 3) : turn ? 4 : 7;
    for (let k = 0; k <= N; k++) { const u = k / N, y = Math.cos(u * Math.PI / 2) ** (0.75 + 0.1 * deep); prof.push([rimR - 0.006 - (depth - 0.006) * u, half * (1 + 0.1 * deep * Math.sin(u * 2.6)) * Math.max(0, y)]); }
    const full = prof.concat(prof.slice(0, -1).reverse().map(([r, x]) => [r, -x]));
    g.lathe(full, [rimMat], turn || 84, c, null, turn > 0, W.carbon ? rimWord(depth) : 0);
    // rayons (pas au loin) : plats sur les roues de carbone, croisés sur les roues classiques ; écrous et valve
    // bâtons de carbone : profil d'aile, larges au moyeu, fins à la jante
    for (let s = 0; s < (W.blades || 0); s++) { const a = s / W.blades * Math.PI * 2, d = V(0, Math.cos(a), Math.sin(a)); g.tube([d.clone().multiplyScalar(0.012), d.clone().multiplyScalar(0.07), d.clone().multiplyScalar(inner * 0.6), d.clone().multiplyScalar(inner + 0.006)], [0.013, 0.0105, 0.0085, 0.0095], 0, MAT.rimC, LOW > 1 ? 6 : 10, 3.2); }
    const n = LOW || W.blades ? 0 : W.spokes || 24;
    const hubR = 0.0205;
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2;
      const side = s % 2 ? 1 : -1;
      const cross = (W.cross ? 0.42 : 0.16) * (s % 4 < 2 ? 1 : -1);
      const ah = a + cross;
      const pHub = V(side * 0.03, Math.cos(ah) * hubR, Math.sin(ah) * hubR);
      const pRim = V(side * 0.0035, Math.cos(a) * (inner + 0.003), Math.sin(a) * (inner + 0.003));
      g.tube([pHub, pRim], 0.0011, 0.0011, W.carbon ? MAT.spokeD : MAT.spokeS, 4, 1, false);
      g.tube([pRim.clone().lerp(pHub, 0.055), pRim], 0.0019, 0.0021, W.carbon ? MAT.darkMetal : MAT.steel, 5, 1, false);
    }
    if (!LOW) g.tube([V(0, Math.cos(0.12) * (inner + 0.002), Math.sin(0.12) * (inner + 0.002)), V(0, Math.cos(0.12) * (inner - 0.03), Math.sin(0.12) * (inner - 0.03)), V(0, Math.cos(0.12) * (inner - 0.036), Math.sin(0.12) * (inner - 0.036))], [0.003, 0.003, 0.0016], 0, MAT.darkMetal, 7);
    // moyeu : corps creusé entre deux flasques
    g.lathe([[0.004, -0.047], [0.0105, -0.046], [0.011, -0.034], [0.0225, -0.0325], [0.0225, -0.0285], [0.0125, -0.024], [0.0105, 0], [0.0125, 0.024], [0.0225, 0.0285], [0.0225, 0.0325], [0.011, 0.034], [0.0105, 0.046], [0.004, 0.047]], [MAT.darkMetal], 22, c);
  }
  // disque de frein (à gauche du coureur : x > 0) et cassette (à droite, le grand pignon contre les rayons)
  if (track) {      // moyeu de piste : un seul pignon, vissé, sans disque
    if (lent || !front) g.tube([V(-0.045, 0, 0), V(-0.0515, 0, 0)], 0.022, 0.02, MAT.darkMetal, 16);
    if (!front) g.annulus(-0.0515, 0.0026, 0.012, 0.0298, 28, MAT.cog, 14 + 0.0298);
    return g.build();
  }
  const rr = front ? 0.07 : 0.08;
  g.annulus(0.034, 0.0018, 0.017, rr, 48, MAT.rotor, rr);
  if (!LOW) g.tube([V(0.0325, 0, 0), V(0.037, 0, 0)], 0.0185, 0.0175, MAT.darkMetal, 18);
  if (!front) {
    if (!LOW) for (let k = 0; k < 11; k++) { const ro = 0.056 - k * 0.0034, nt = Math.round(ro * 2 * Math.PI / 0.0127); g.annulus(-0.0295 - k * 0.0038, 0.0017, 0.013, ro, Math.max(24, Math.round(nt * 1.2)), MAT.cog, nt + ro); }
    else g.tube([V(-0.03, 0, 0), V(-0.066, 0, 0)], 0.052, 0.022, MAT.darkMetal, 16);
  }
  return g.build();
}

const RING = 0.1035, COG = 0.0424, PUL = 0.0225;   // rayons du grand plateau, du pignon utilisé, des galets (m)

/** Trajet fermé de la chaîne (plan x = -0,0515) : brin du haut, grand plateau, brin du bas, les deux galets en S, pignon. */
export function chainPath(BB) {
  const pts = [], arc = (cy, cz, r, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push(V(-0.0515, cy + Math.sin(a) * r, cz + Math.cos(a) * r)); } };
  const D = Math.PI / 180, rc = RING - 0.004;
  arc(BB.y, BB.z, rc, 98 * D, -98 * D, 26);
  const p2 = [R - 0.152, -0.5 + 0.042], p1 = [R - 0.083, -0.5 + 0.012];
  arc(p2[0], p2[1], PUL - 0.002, -96 * D, -232 * D, 9);
  arc(p1[0], p1[1], PUL - 0.002, -42 * D, 100 * D, 8);
  arc(R, -0.5, COG - 0.003, -112 * D, -262 * D, 10);
  pts.push(pts[0].clone());
  return { pts, p1, p2 };
}

/** Chaîne d'un vélo de piste : deux brins tendus, du plateau au pignon. */
function trackChain(BB) {
  const pts = [], arc = (cy, cz, r, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push(V(-0.0515, cy + Math.sin(a) * r, cz + Math.cos(a) * r)); } }, D = Math.PI / 180;
  arc(BB.y, BB.z, RING - 0.004, 98 * D, -98 * D, 26); arc(R, -0.5, 0.0285, -98 * D, -262 * D, 10); pts.push(pts[0].clone());
  return { pts };
}

function crankset(L, gear) {
  const g = new GB();
  // plateaux, étoile, manivelles, pédales (repère centré sur l'axe du pédalier)
  // (les plateaux à la droite du coureur : x < 0)
  const arm = gear.frame === 'tt' || gear.frame === 'aero' || gear.frame === 'climber' || gear.frame === 'piste' ? MAT.carbon : MAT.alu;
  g.annulus(-0.0515, 0.0028, 0.079, RING + 0.0015, 104, MAT.ring, 52 + RING + 0.0015);
  if (!L.F.track) g.annulus(-0.0445, 0.0026, 0.06, 0.074, 72, MAT.ring, 36 + 0.074);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2, d = V(0, Math.cos(a), Math.sin(a));
    g.tube([V(-0.05, 0, 0).addScaledVector(d, 0.012), V(-0.0515, 0, 0).addScaledVector(d, 0.05), V(-0.0505, 0, 0).addScaledVector(d, 0.087)], [0.0125, 0.0085, 0.0075], 0, arm, 8, 2.2);
    if (!LOW) g.tube([V(-0.0555, 0, 0).addScaledVector(d, 0.0845), V(-0.0485, 0, 0).addScaledVector(d, 0.0845)], 0.0042, 0.0042, MAT.steel, 8);
  }
  g.tube([V(-0.07, 0, 0), V(0.07, 0, 0)], 0.0125, 0.0125, MAT.darkMetal, 12);
  for (const sx of [-1, 1]) {
    // manivelle : de l'axe vers la pédale ; à crank = 0, la pédale du côté x < 0 (la droite du coureur) est en haut (convention de
    // Bike3D, celle des pieds du coureur : body.js)
    const dy = sx > 0 ? -1 : 1;
    g.tube([V(sx * 0.071, -dy * 0.016, 0), V(sx * 0.073, 0, 0), V(sx * 0.077, dy * 0.03, 0), V(sx * 0.083, dy * 0.15, 0), V(sx * 0.084, dy * 0.17, 0), V(sx * 0.084, dy * 0.181, 0)], [0.009, 0.0165, 0.0135, 0.0105, 0.0112, 0.0068], 0, arm, 12, 1.9, true, 2.7);
    if (!LOW) g.tube([V(sx * 0.079, 0, 0), V(sx * 0.0845, 0, 0)], 0.0095, 0.0085, MAT.darkMetal, 14);
    // pédale automatique : axe, corps, ressort
    g.tube([V(sx * 0.09, dy * 0.17, 0), V(sx * 0.15, dy * 0.17, 0)], 0.0065, 0.0055, MAT.steel, 10);
    if (gear.shoes === 'flat' || gear.frame === 'city') g.box(V(sx * 0.12, dy * 0.17, 0), 0.044, 0.0095, 0.046, MAT.matte, 0, 0.004);
    else { g.box(V(sx * 0.119, dy * 0.17, 0.004), 0.029, 0.0085, 0.031, MAT.carbon, 0, 0.004); g.box(V(sx * 0.119, dy * 0.17, -0.034), 0.017, 0.0065, 0.012, MAT.matte, 0, 0.003); g.box(V(sx * 0.119, dy * 0.17, 0.034), 0.017, 0.0065, 0.012, MAT.matte, 0, 0.003); }
  }
  return g.build();
}

function bottle(g, C, d, mat, big) {
  // bidon : corps, ceinture, épaule, bouchon, tétine (l'axe pointe vers le goulot)
  const r = 0.0365, h = big ? 0.075 : 0.068, P = [[0.004, -0.1], [r - 0.004, -0.1], [r, -0.095], [r, 0.02], [r - 0.004, 0.028], [r - 0.004, 0.036], [r, 0.044], [r, h], [r - 0.006, h + 0.012]];
  g.lathe(P, [mat], 28, C, d);
  const m2 = MAT.black.slice(); m2[7] = mat[7];
  g.lathe([[0.0305, h + 0.011], [0.031, h + 0.024], [0.027, h + 0.029], [0.0135, h + 0.032], [0.0095, h + 0.036], [0.009, h + 0.05], [0.0065, h + 0.053], [0.0005, h + 0.0535]], [m2], 20, C, d);
}

function cage(g, C, d, back) {
  // porte-bidon : dos plat, deux bras qui enveloppent, butée
  const n = back.clone().normalize(), x = V(1, 0, 0), r = 0.0385;
  g.tube([C.clone().addScaledVector(n, r).addScaledVector(d, -0.085), C.clone().addScaledVector(n, r).addScaledVector(d, 0.04)], 0.006, 0.006, MAT.carbon, 8, 0.35);
  for (const sx of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 7; k++) { const a = k / 7 * 2.35; pts.push(C.clone().addScaledVector(n, Math.cos(a) * r).addScaledVector(x, sx * Math.sin(a) * r).addScaledVector(d, -0.075 + 0.085 * (k / 7) ** 0.7)); }
    g.tube(pts, 0.004, 0.0036, MAT.carbon, 6);
  }
  g.tube([C.clone().addScaledVector(n, r).addScaledVector(d, -0.098), C.clone().addScaledVector(n, -r * 0.4).addScaledVector(d, -0.105)], 0.005, 0.004, MAT.carbon, 6);
}

function bikeStatic(L, gear) {
  const g = new GB();
  const F = L.F, k = F.k, pf = F.prof, aero = pf > 1.2;
  const { BB, onSeat, onHead, stTop, htTop, htBot, rearAxle, frontAxle } = L;
  const paint = MAT.paint, sq = aero ? 2.5 : 2;
  // tube du cadre : évasé aux deux bouts, comme les congés d'un cadre moulé
  const FT = [0, 0.03, 0.07, 0.14, 0.5, 0.86, 0.93, 0.97, 1], FR = [1.17, 1.1, 1.045, 1.0, 0.97, 0.99, 1.04, 1.1, 1.17];
  const t = (a, b, r, prof, mat) => g.tube(FT.map((u) => a.clone().lerp(b, u)), FR.map((x) => x * r), 0, mat || paint, 16, prof, true, sq);
  // cadre
  t(BB, stTop, 0.022 * k, pf);
  t(stTop, onHead(F.ht - 0.02), 0.019 * k, aero ? 1.5 : 1);
  if (L.arc) {
    const pts = [BB, L.dt[1]];
    const n = 10;
    for (let i = 1; i <= n; i++) pts.push(L.arc.at(L.arc.from + (L.arc.to - L.arc.from) * i / n));
    g.tube(pts, L.dtHalf / Math.sqrt(pf), L.dtHalf / Math.sqrt(pf) * 0.9, MAT.logo, 16, pf, true, sq);
  } else t(L.dt[0], L.dt[1], 0.026 * k, pf, MAT.logo);
  const hA = htBot.clone().add(V(0, -0.02, 0.006)), hB = htTop.clone().add(V(0, 0.004, -0.001));
  g.tube([hA, hA.clone().lerp(hB, 0.12), hA.clone().lerp(hB, 0.5), hA.clone().lerp(hB, 0.88), hB], [0.0305 * k, 0.0285 * k, 0.026 * k, 0.027 * k, 0.0285 * k], 0, paint, 18, aero ? 1.6 : 1, true, sq);
  // jeu de direction, bagues et capuchon (ils tournent avec le guidon)
  g.steer = 100;
  g.tube([hB, hB.clone().add(V(0, 0.004, -0.00125)), hB.clone().add(V(0, 0.0045, -0.0014)), hB.clone().add(V(0, 0.012, -0.004))], [0.0225, 0.0225, 0.019, 0.0185], 0, MAT.matte, 18, aero ? 1.6 : 1);
  g.steer = 0;
  const stayTop = F.stays ? onSeat(F.stays) : stTop;
  for (const sx of [-1, 1]) {
    const a = stayTop.clone().add(V(sx * 0.012, 0, 0)), b = V(sx * 0.062, R, -0.5), c = BB.clone().add(V(sx * 0.03, 0, 0));
    // haubans et bases : un léger galbe autour de la roue
    g.tube(smoothPath([a, a.clone().lerp(b, 0.22).add(V(sx * 0.012, 0, 0)), a.clone().lerp(b, 0.6).add(V(sx * 0.004, 0, 0)), b], 3), 0.0115 * Math.min(k, 1.2), 0.0088 * Math.min(k, 1.2), paint, 12, aero ? 1.7 : 1.2, true, sq);
    g.tube(smoothPath([c, c.clone().lerp(b, 0.25).add(V(sx * 0.009, -0.002, 0)), c.clone().lerp(b, 0.7).add(V(sx * 0.003, -0.002, 0)), b], 3), 0.0142 * Math.min(k, 1.2), 0.0098 * Math.min(k, 1.2), paint, 12, 1.4, true, sq);
    // pattes et axe traversant
    g.tube([V(sx * 0.058, R, -0.5), V(sx * 0.0675, R, -0.5)], 0.0125, 0.0115, paint, 14);
    g.tube([V(sx * 0.067, R, -0.5), V(sx * 0.0695, R, -0.5)], 0.0085, 0.008, MAT.darkMetal, 12);
  }
  g.tube([V(-0.07, R, -0.5), V(0.07, R, -0.5)], 0.006, 0.006, MAT.darkMetal, 8);
  g.tube([BB.clone().add(V(-0.045, 0, 0)), BB.clone().add(V(-0.04, 0, 0)), BB.clone().add(V(0.04, 0, 0)), BB.clone().add(V(0.045, 0, 0))], [0.0215, 0.0235, 0.0235, 0.0215], 0, paint, 20);
  // fourche (elle tourne)
  g.steer = 100;
  const crown = htBot.clone().add(V(0, -0.025, 0.008));
  if (F.fork !== 'susp') g.tube([crown.clone().add(V(-0.036, -0.006, 0)), crown.clone().add(V(0, 0.004, 0)), crown.clone().add(V(0.036, -0.006, 0))], [0.0145 * k, 0.0195 * k, 0.0145 * k], 0, paint, 14, 1.3, true, sq);
  for (const sx of [-1, 1]) {
    const tip = V(sx * 0.052, R, frontAxle.z);
    const mid = crown.clone().lerp(tip, 0.5).add(V(sx * 0.03, 0, 0.012));
    if (F.fork === 'susp') {
      g.tube([crown.clone().add(V(sx * 0.05, 0.02, -0.006)), mid.clone().add(V(sx * 0.005, 0, 0))], 0.017, 0.017, MAT.alu, 16);
      g.tube([mid.clone().add(V(sx * 0.005, 0.03, 0)), mid.clone().add(V(sx * 0.005, 0.024, 0)), mid.clone().lerp(tip, 0.7), tip], [0.0225, 0.0215, 0.02, 0.016], 0, MAT.black, 16);
    } else g.tube(smoothPath([crown.clone().add(V(sx * 0.024, 0, 0)), crown.clone().lerp(mid, 0.45).add(V(sx * 0.01, 0, 0)), mid, tip], 4), 0.0165 * k, 0.0088, paint, 14, aero ? 1.9 : 1.3, true, sq);
    g.tube([V(sx * 0.048, R, frontAxle.z), V(sx * 0.058, R, frontAxle.z)], 0.0115, 0.0105, paint, 14);
  }
  if (F.fork === 'susp') { g.tube([crown.clone().add(V(-0.056, 0.016, -0.004)), crown.clone().add(V(0.056, 0.016, -0.004))], 0.02, 0.02, MAT.black, 14, 1.2); g.tube([V(-0.055, R + 0.36, 0.545), V(0, R + 0.385, 0.565), V(0.055, R + 0.36, 0.545)], 0.013, 0.013, MAT.black, 10); }
  g.tube([V(-0.061, R, frontAxle.z), V(0.061, R, frontAxle.z)], 0.006, 0.006, MAT.darkMetal, 10);
  g.steer = 0;
  // tige de selle, collier, chariot
  const sad = L.saddle;
  const pB = stTop.clone().add(V(0, -0.02, 0.006)), pT = sad.clone().add(V(0, -0.04, 0.004));
  g.tube([pB, pT], 0.0135, 0.0135, MAT.carbon, 14, aero ? 2 : 1, true, sq);
  g.tube([stTop.clone().add(V(0, -0.004, 0.001)), stTop.clone().add(V(0, 0.009, -0.003))], 0.0215 * k, 0.0195 * k, MAT.black, 14, aero ? 1.9 : 1, true, sq);
  g.box(sad.clone().add(V(0, -0.034, 0.004)), 0.021, 0.0085, 0.019, MAT.darkMetal, 0, 0.003);
  // selle : coque d'un seul tenant, large derrière, étroite au bec, galbée, 2 cm d'épaisseur ; le dessus est à la hauteur de la selle
  {
    const NZ = LOW > 1 ? 4 : LOW ? 6 : 18, NS = LOW > 1 ? 5 : LOW ? 8 : 22, TH = 0.01, base = g.count;
    const at = (tt, a) => {
      const z = sad.z - 0.12 + tt * 0.27, wdt = 0.072 * (1 - ss01((tt - 0.02) / 0.62) * 0.74) * Math.min(1, 0.55 + 4.5 * (tt + 0.01)) + 0.002, y0 = sad.y + 0.012 * Math.sin(tt * Math.PI) - 0.008 * tt;
      const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (tt - 0.93) / 0.07) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (0.05 - tt) / 0.05) ** 2 * 0.8));
      const ca = Math.cos(a), sa = Math.sin(a), x = Math.sign(ca) * Math.abs(ca) ** 0.8 * wdt * (0.35 + 0.65 * end);
      return V(x, y0 - TH + Math.sign(sa) * Math.abs(sa) ** 0.8 * TH * (0.3 + 0.7 * end) - 0.008 * (x / 0.074) ** 2, z);
    };
    for (let i = 0; i <= NZ; i++) for (let s = 0; s <= NS; s++) {
      const tt = i / NZ, a = s / NS * Math.PI * 2, e = 0.004, p = at(tt, a);
      const du = at(Math.min(1, tt + e), a).sub(at(Math.max(0, tt - e), a)), dv = at(tt, a + 0.02).sub(at(tt, a - 0.02));
      const nn = dv.cross(du); if (nn.lengthSq() < 1e-16) nn.set(0, 0, tt < 0.5 ? -1 : 1); else nn.normalize();
      g.v(p, nn, MAT.saddle, tt, p.x, Math.sin(a) > 0 ? 1 : 0);
    }
    for (let i = 0; i < NZ; i++) for (let s = 0; s < NS; s++) { const a = base + i * (NS + 1) + s, b = a + NS + 1; g.i.push(a, a + 1, b, a + 1, b + 1, b); }
    for (const sx of [-1, 1]) g.tube(smoothPath([V(sx * 0.02, sad.y - 0.02, sad.z - 0.105), V(sx * 0.021, sad.y - 0.032, sad.z - 0.05), V(sx * 0.021, sad.y - 0.032, sad.z + 0.05), V(sx * 0.012, sad.y - 0.019, sad.z + 0.115)], 3), 0.0035, 0.0035, MAT.steel, 8);
  }
  // poste de pilotage (il tourne avec la roue avant)
  g.steer = 100;
  const ck = L.cockpit;
  const stem = (r0, r1, mat, prof, end) => {
    const a = htTop.clone().add(V(0, 0.014, -0.004));
    g.tube([a.clone().add(V(0, 0, -0.018)), a, a.clone().lerp(end, 0.4), a.clone().lerp(end, 0.8), end], [r0 * 0.9, r0 * 1.12, r0 * 0.94, r1 * 0.96, r1 * 1.15], 0, mat, 14, prof, true, 2.6);
    if (!LOW) { g.tube([a.clone().add(V(0, 0.016, -0.001)), a.clone().add(V(0, 0.021, -0.003))], 0.0165, 0.0155, MAT.black, 18); g.tube([a.clone().add(V(0, 0.02, -0.003)), a.clone().add(V(0, 0.0225, -0.0036))], 0.0045, 0.0045, MAT.steel, 8); for (const sx of [-1, 1]) for (const dy of [-0.011, 0.011]) g.tube([end.clone().add(V(sx * 0.013, dy, 0.012)), end.clone().add(V(sx * 0.013, dy, 0.0175))], 0.0026, 0.0026, MAT.steel, 6); }
  };
  if (F.bar === 'drop' || F.bar === 'aero') {
    const { by, bz, w, fl } = ck;
    stem(aero ? 0.0165 : 0.0155, 0.016, aero ? MAT.carbon : MAT.black, aero ? 1.5 : 1, V(0, by, bz));
    const right = V(w + fl, by - 0.115, bz + 0.035);
    for (const sx of [-1, 1]) {
      const pts = barPath(ck, sx);
      // partie haute nue (profilée sur un cintre aéro), puis guidoline
      const cutAt = 6;
      g.tube(pts.slice(0, cutAt + 1), aero ? 0.0128 : 0.0158, aero ? 0.0122 : 0.0125, aero ? MAT.carbon : MAT.black, 12, aero ? 2 : 1);
      g.tube(pts.slice(cutAt), 0.0132, 0.0132, MAT.tape, 12);
      const tail = V(right.x * sx, right.y, right.z); g.tube([tail, tail.clone().add(V(0, -0.001, -0.004))], 0.0142, 0.012, MAT.black, 12);
      if (F.track) continue;
      // cocotte : corps en caoutchouc, corne, levier de frein courbe, palettes de changement de vitesse
      const x = sx * (w + fl * 0.15);
      g.tube(smoothPath([V(x, by + 0.014, bz + 0.048), V(x, by + 0.024, bz + 0.075), V(x, by + 0.03, bz + 0.105), V(x, by + 0.046, bz + 0.128), V(x, by + 0.063, bz + 0.133)], 3), [0.0125, 0.0148, 0.0165, 0.0168, 0.0162, 0.0158, 0.0156, 0.0155, 0.0152, 0.0146, 0.0138, 0.0128, 0.0105], 0, MAT.hood, 14, 1.35, true, 2.5);
      const lev = smoothPath([V(x, by + 0.028, bz + 0.128), V(sx * (w + fl * 0.22), by - 0.004, bz + 0.143), V(sx * (w + fl * 0.32), by - 0.045, bz + 0.139), V(sx * (w + fl * 0.42), by - 0.085, bz + 0.126), V(sx * (w + fl * 0.46), by - 0.098, bz + 0.128)], 3);
      g.tube(lev, 0.0078, 0.0056, MAT.darkMetal, 10, 0.55);
      if (!LOW) g.box(V(sx * (w + fl * 0.32 - 0.004), by - 0.03, bz + 0.122), 0.0032, 0.021, 0.0085, MAT.carbon, 0.12, 0.002);
      // gaines : de sous le cintre à l'avant de la douille
      if (!LOW) g.tube(smoothPath([V(sx * 0.055, by - 0.008, bz + 0.004), V(sx * 0.045, by - 0.03, bz + 0.022), V(sx * 0.028, by - 0.055, bz - 0.01), V(sx * 0.012, htTop.y - 0.035, onHead(htTop.y - 0.035).z + 0.03)], 4), 0.0025, 0.0025, MAT.cable, 6);
    }
    // compteur sur son support, devant la potence
    if (!LOW && !F.track) { g.tube(smoothPath([V(0, by + 0.012, bz + 0.012), V(0, by + 0.018, bz + 0.035), V(0, by + 0.016, bz + 0.05)], 3), 0.0065, 0.008, MAT.matte, 8, 0.6); g.box(V(0, by + 0.026, bz + 0.063), 0.0265, 0.0075, 0.043, MAT.screen, -0.16, 0.004); }
  } else if (F.bar === 'tt') {
    const { by, bz } = ck;
    g.tube([htTop, V(0, by, bz)], 0.02, 0.02, paint, 14, 1.8, true, 2.5);
    for (const sx of [-1, 1]) {
      const b = smoothPath([V(0, by, bz), V(sx * 0.145, by, bz), V(sx * 0.19, by - 0.003, bz + 0.035), V(sx * 0.205, by - 0.008, bz + 0.09), V(sx * 0.205, by - 0.012, bz + 0.15)], 4);
      g.tube(b, 0.0125, 0.0125, MAT.carbon, 12, 1.8, true, 2.5); g.tube(b.slice(-5), 0.0138, 0.0138, MAT.tape, 12, 1.5);
      g.tube([V(sx * 0.205, by - 0.012, bz + 0.15), V(sx * 0.206, by - 0.04, bz + 0.185), V(sx * 0.206, by - 0.055, bz + 0.2)], 0.0065, 0.0045, MAT.darkMetal, 8, 1.7);
    }
  } else if (F.bar === 'flat') {
    const { by, bz } = ck;
    stem(0.018, 0.0175, MAT.black, 1, V(0, by, bz));
    g.tube([V(-0.33, by, bz), V(-0.08, by, bz), V(0, by, bz), V(0.08, by, bz), V(0.33, by, bz)], [0.0112, 0.0125, 0.0158, 0.0125, 0.0112], 0, MAT.black, 14);
    for (const sx of [-1, 1]) {
      g.tube([V(sx * 0.255, by, bz), V(sx * 0.335, by, bz)], 0.0165, 0.0165, MAT.tape, 14);
      g.tube(smoothPath([V(sx * 0.215, by - 0.004, bz + 0.012), V(sx * 0.24, by - 0.008, bz + 0.035), V(sx * 0.305, by - 0.012, bz + 0.042)], 3), 0.0062, 0.005, MAT.darkMetal, 8, 0.6);
      if (!LOW) g.tube(smoothPath([V(sx * 0.2, by - 0.004, bz + 0.014), V(sx * 0.12, by - 0.02, bz + 0.07), V(sx * 0.03, by - 0.07, bz + 0.05), V(sx * 0.02, htTop.y - 0.05, onHead(htTop.y - 0.05).z + 0.03)], 4), 0.0025, 0.0025, MAT.cable, 6);
    }
  } else {
    const { by, bz } = ck;
    stem(0.018, 0.017, MAT.alu, 1, V(0, by, bz));
    for (const sx of [-1, 1]) { const b = smoothPath([V(0, by, bz), V(sx * 0.15, by + 0.01, bz + 0.012), V(sx * 0.24, by + 0.02, bz - 0.045), V(sx * 0.268, by + 0.025, bz - 0.12)], 4); g.tube(b, 0.012, 0.012, MAT.alu, 12); g.tube(b.slice(-5), 0.0162, 0.0162, MAT.tape, 12); }
  }
  // prolongateurs (contre-la-montre, ou rapportés)
  const P = POSITIONS[gear.position] || POSITIONS.hoods;
  if (P.grip === 'pads' || F.bar === 'tt') {
    const co = clipOns(L, P.pro);
    for (const sx of [-1, 1]) {
      g.box(V(sx * co.px, co.py, co.z), 0.036, 0.012, 0.06, MAT.hood, 0, 0.008);
      g.tube([V(sx * co.px, co.py - 0.01, co.z), V(sx * co.px, ck.by, co.z + 0.01)], 0.011, 0.011, MAT.darkMetal, 10);
      const e = smoothPath([V(sx * (co.px - 0.015), co.py - 0.005, co.z + 0.03), V(sx * (co.px - 0.025), co.py, co.z + 0.16), V(sx * (co.ext[0] + 0.004), co.py + (P.pro ? 0.04 : 0.02), co.z + 0.26), V(sx * co.ext[0], co.ext[1] - 0.01, co.ext[2])], 4);
      g.tube(e, 0.011, 0.011, MAT.carbon, 12); g.tube(e.slice(-4), 0.0128, 0.0128, MAT.tape, 12);
    }
    if (!LOW) g.box(V(0, co.py + 0.01, co.z + 0.16), 0.0265, 0.0075, 0.043, MAT.screen, -0.12, 0.004);
  }
  // étrier avant (sur la fourche), durite
  if (!F.track) {
  g.box(V(0.045, R + 0.06, frontAxle.z - 0.04), 0.0125, 0.0255, 0.0165, MAT.black, -0.6, 0.006);
  if (!LOW) g.tube(smoothPath([V(0.052, R + 0.09, frontAxle.z - 0.055), V(0.056, R + 0.16, frontAxle.z - 0.06), V(0.045, R + 0.26, frontAxle.z - 0.07)], 3), 0.0024, 0.0024, MAT.cable, 6);
  g.steer = 0;
  g.box(V(0.045, R + 0.052, -0.5 + 0.052), 0.0125, 0.0165, 0.0255, MAT.black, 0.6, 0.006);
  if (!LOW) g.tube(smoothPath([V(0.05, R + 0.045, -0.435), V(0.053, R + 0.012, -0.38), V(0.05, R - 0.006, -0.32)], 3), 0.0024, 0.0024, MAT.cable, 6);
  }
  g.steer = 0;
  // chaîne : une boucle fermée autour du plateau, des galets et du pignon ; sa longueur est un nombre entier de maillons
  const CH = F.track ? trackChain(BB) : chainPath(BB);
  if (LOW) {
    g.tube([V(-0.052, BB.y + 0.1, BB.z), V(-0.05, R + 0.04, -0.5)], 0.0045, 0.0045, MAT.chain, 6, 3);
    g.tube([V(-0.052, BB.y - 0.1, BB.z), V(-0.052, F.track ? R - 0.028 : R - 0.17, F.track ? -0.5 : -0.5 + 0.042)], 0.0045, 0.0045, MAT.chain, 6, 3);
  } else {
    let len = 0; for (let i = 1; i < CH.pts.length; i++) len += CH.pts[i].distanceTo(CH.pts[i - 1]);
    const from = g.count, kLen = Math.round(len / 0.0254) * 0.0254 / len;
    g.tube(CH.pts, 0.0034, 0.0034, MAT.chain, 8, 1.7, false, 6);
    for (let i = from; i < g.count; i++) g.t[i * 4] *= kLen;
    if (!F.track) {
    // dérailleur : corps, chape, galets
    const [y1, z1] = CH.p1, [y2, z2] = CH.p2;
    g.box(V(-0.0655, R - 0.045, -0.497), 0.0105, 0.022, 0.0125, MAT.black, 0.35, 0.005);
    g.tube([V(-0.062, R - 0.006, -0.5), V(-0.066, R - 0.028, -0.503)], 0.0075, 0.0085, MAT.darkMetal, 10);
    for (const x of [-0.0592, -0.0445]) g.tube([V(x, y1 + 0.014, z1 - 0.004), V(x, y1, z1), V(x, y2, z2), V(x, y2 - 0.012, z2 + 0.004)], [0.006, 0.0085, 0.0085, 0.005], 0, MAT.carbon, 8, 5);
    for (const [y, z] of [CH.p1, CH.p2]) { const n0 = g.count; g.annulus(-0.0515, 0.0024, 0.0045, PUL, 30, MAT.ring, 11 + PUL); for (let i = n0; i < g.count; i++) { g.p[i * 3 + 1] += y; g.p[i * 3 + 2] += z; } }
    // dérailleur avant
    g.box(V(-0.051, BB.y + RING + 0.013, BB.z - 0.006), 0.0075, 0.013, 0.031, MAT.black, 0.12, 0.004);
    g.tube([V(-0.045, BB.y + RING + 0.018, BB.z - 0.02), V(-0.012, BB.y + RING + 0.024, onSeat(BB.y + RING + 0.024).z)], 0.0065, 0.008, MAT.black, 8);
    g.tube(smoothPath([V(-0.056, R - 0.01, -0.46), V(-0.066, R - 0.012, -0.53), V(-0.068, R - 0.05, -0.528), V(-0.067, R - 0.06, -0.508)], 4), 0.0022, 0.0022, MAT.cable, 6);
    }
  }
  // bidons et porte-bidons : celui du tube oblique peut être pris par le coureur
  if (F.bottle) {
    const B = L.bottle, d = B.dir, back = V(0, -d.z, d.y);
    bottle(g, B.center, d, MAT.bottle);
    if (!LOW) {
      cage(g, B.center, d, back);
      const s = stTop.clone().sub(BB).normalize(), n = V(0, -s.z, s.y);          // sur le tube de selle, vers l'avant
      const off = 0.022 * k * Math.sqrt(pf) + 0.0385, c2 = BB.clone().addScaledVector(s, 0.245).addScaledVector(n, -off);
      if (c2.z < BB.clone().addScaledVector(s, 0.245).z) c2.addScaledVector(n, 2 * off);
      if (c2.distanceTo(B.center) > 0.105 && gear.frame !== 'aero') { bottle(g, c2, s, MAT.bottle2); cage(g, c2, s, BB.clone().addScaledVector(s, 0.245).sub(c2)); }
    }
  }
  if (F.fenders) {
    for (const [ax, a0, a1] of [[rearAxle, 0.2, 2.6], [frontAxle, 0.6, 2.9]]) {
      const pts = [];
      for (let i = 0; i <= 18; i++) { const a = a0 + (a1 - a0) * i / 18; pts.push(V(0, ax.y + Math.sin(a) * (R + 0.025), ax.z + Math.cos(a) * (R + 0.025) * (ax === rearAxle ? -1 : 1))); }
      g.steer = ax === frontAxle ? 100 : 0;
      g.tube(pts, 0.026, 0.026, MAT.black, 12, 0.2);
      g.steer = 0;
    }
  }
  if (F.rack) {
    for (const sx of [-1, 1]) {
      g.tube(smoothPath([V(sx * 0.055, 0.735, -0.26), V(sx * 0.062, 0.74, -0.32), V(sx * 0.062, 0.74, -0.62), V(sx * 0.05, 0.74, -0.65)], 3), 0.005, 0.005, MAT.alu, 8);
      g.tube([V(sx * 0.062, 0.74, -0.47), V(sx * 0.07, R + 0.03, -0.5)], 0.0045, 0.0045, MAT.alu, 8);
    }
    for (const z of [-0.32, -0.42, -0.52, -0.64]) g.tube([V(-0.06, 0.74, z), V(0.06, 0.74, z)], 0.0042, 0.0042, MAT.alu, 6);
    g.box(V(0, 0.71, -0.665), 0.03, 0.016, 0.008, MAT.reflector, 0, 0.004);
  }
  return g.build();
}

function ss01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }

function smoothPath(pts, sub) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return c.getPoints((pts.length - 1) * (sub || 3));
}

/** Les quatre maillages d'un vélo (repères : vélo ; roues centrées sur leur axe ; pédalier centré sur le boîtier) ; low : un seul
 *  maillage allégé (vélo lointain : roues et pédalier fixes). */
/** low : 0 complet, 1 allégé, 2 silhouette (1 et 2 : un seul maillage, dont `wheels` donne les sommets des roues) ; opt.thin : moins de
 *  facettes ; opt.parts : pièces séparées même allégé ; opt.round : roues plus rondes, à profil simplifié. */
export function buildBike(gear, low, opt = {}) {
  const G = normGear(gear);
  const L = frameLayout(G.frame);
  const W = WHEELS[G.wheels] || WHEELS.c45;
  const wide = G.frame === 'gravel' || G.frame === 'mtb';
  const tire = G.frame === 'mtb' ? 'mtb' : G.frame === 'gravel' && G.tire !== 'mtb' ? 'gravel' : G.tire;
  LOW = +low || 0; THIN = !!opt.thin; ROUND = !!opt.round;
  try {
    const out = {
      layout: L, gear: G,
      static: bikeStatic(L, G),
      front: wheel(W, tire, true, wide, L.F.track),
      rear: wheel(W, tire, false, wide, L.F.track),
      crank: crankset(L, G),
      spokes: { front: spokeInfo(W, tire, true), rear: spokeInfo(W, tire, false) },
    };
    if (low && !opt.parts) {
      const at = (g, p) => g.translate(p.x, p.y, p.z);
      at(out.front, L.frontAxle); at(out.rear, L.rearAxle); at(out.crank, L.BB);
      const nv = (g) => g.attributes.position.count, n0 = nv(out.static);
      out.wheels = [n0, n0 + nv(out.front) + nv(out.rear)];
      out.static = joinGeometries([out.static, out.front, out.rear, out.crank]);
      out.front = out.rear = out.crank = null;
    }
    return out;
  } finally { LOW = 0; THIN = ROUND = false; }
}

export { R as WHEEL_R };
