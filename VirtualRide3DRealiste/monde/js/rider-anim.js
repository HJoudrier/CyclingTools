/* Virtual Ride 3D Réaliste — animation des coureurs, entièrement calculée (aucun mouvement enregistré) :
     - machine à états : assis, danseuse, sprint, recherche de vitesse, roue libre, à boire, victoire, arrivé ; chaque état tire sur des
       ressorts amortis, dont les réponses se mélangent (assis ↔ mains en haut du cintre ↔ danseuse ↔ sprint ↔ recroquevillé). Se lever
       commence par un léger tassement (anticipation), dépasse un peu puis se pose (prolongement) ; un état chasse l'autre à tout moment ;
     - couches additives : balancement selon la cadence et la charge, roulis des épaules, respiration, tête et regard (virage à venir,
       coups d'œil, tête basse à l'effort, oreille interne qui garde la tête droite), micro-corrections du guidon, genou ouvert en virage ;
     - cinématique inverse (body.js) : mains sur le cintre qui tourne, pieds sur les pédales, bassin abaissé pour des jambes jamais tendues ;
     - visage : clignements, plissement, bouche qui s'ouvre avec le souffle ; effort, sueur et saleté qui s'accumulent.
   Tout est déterministe par coureur (graine : son identifiant) : chacun a sa cadence, son style et ses habitudes.
   Repère : celui du vélo (y en haut, z vers l'avant) ; côté 0 : x < 0. */
import * as THREE from 'three';
import { joints, boneEnds, boneFrame, armSkin, fitPelvisToLegs, B, BONES } from './body.js';
import { elbowPole } from './rider-arm.js';
import { WHEEL_R, palmOf } from './bike.js';
import { headFrame } from './rider-head.js';
import { V, clamp, ss } from './rider-sdf.js';
import { celebrate, wheelie, heldSide, isSad, podiumGesture, CELEBRATIONS } from './celebrations.js';

const TAU = Math.PI * 2;
const ease = (a, b, x) => ss(a, b, x);

/** Ressort amorti (pulsation w, amortissement z ≤ 1 : dépasse sa cible) ; pas borné : stable à toute cadence d'image. */
export class Spring {
  constructor(x = 0, w = 6, z = 1) { this.x = x; this.v = 0; this.w = w; this.z = z; }
  step(target, dt) {
    let n = Math.max(1, Math.ceil(dt * this.w / 0.25)), h = dt / n;
    if (n > 40) { this.x = target; this.v = 0; return target; }
    while (n--) { this.v += (this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

/** Suite de nombres pseudo-aléatoires propre à un coureur. */
function randOf(seed) { let s = seed >>> 0 || 1; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0; let t = s ^ (s >>> 13); t = Math.imul(t, 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }; }

/** Somme de sinus lents : bruit continu de moyenne nulle (−1 à 1 environ). */
const drift = (t, p) => (Math.sin(t * 1.13 + p) + Math.sin(t * 1.87 + p * 2.3) * 0.7 + Math.sin(t * 3.17 + p * 4.1) * 0.4) / 2.1;

/** Développement des pistards : tours de roue par tour de pédale (57 × 14). */
const FIXED = 4.07;
export const DRINK_T = 6.4, VICTORY_T = 9;
/** Roue arrière à une main : la roue avant tournée du côté du bras qui tire (rad). */
const WHEELIE_BAR = 0.42;

/** État d'animation d'un coureur neuf ; h : hachage de son identifiant. */
export function newState(h, s, lat) {
  const rnd = randOf(h ^ 0x5bd1e995), r = () => rnd();
  return {
    h, rnd, t: r() * 50, lastS: s, latPrev: lat, crank: r() * TAU, wheel: 0, steer: 0, bar: 0, roll: 0, chain: 0,
    style: { cad: 84 + 14 * r(), sway: 0.8 + 0.35 * r(), head: 0.6 + 0.8 * r(), rock: 0.6 + 0.8 * r(), tops: r() < 0.35, duty: 0.35 + 0.3 * r(), period: 24 + 26 * r(), glance: 7 + 13 * r() },
    st: new Spring(0, 7.2, 0.62), sprint: new Spring(0, 6, 0.8), tuck: new Spring(0, 3.6, 0.9), tops: new Spring(0, 2.6, 1), vic: new Spring(0, 5.4, 0.66), low: new Spring(0, 2.2, 1),
    relax: new Spring(0, 1.9, 1), aero: new Spring(0, 2.4, 1), drops: new Spring(0, 3.4, 0.95), posed: 0,
    look: new Spring(0, 7, 0.85), nod: new Spring(0, 4.5, 0.9), shoulder: new Spring(0, 6, 0.8),
    mode: 'seated', modeT: 9, standClock: r() * 20, effort: 0.4, fatigue: 0.3, sweat: 0.05 + 0.12 * r(), dirt: 0, breathPh: r() * TAU, breath: 0,
    glanceT: 2 + r() * 9, glanceEnd: 0, glanceYaw: 0, blinkT: 1 + r() * 3, blink: 0, drinkT: 25 + r() * 110, drink: -1, vicT: -1, cel: 0, celYaw: 0, celNod: 0, roue: new Spring(0, 4.6, 0.8), wasFin: false,
    out: { jaw: 0, lid: 0, squint: 0, gazeX: 0, gazeY: 0, hipL: 0.5, hipR: 0.5, bottle: null, cadence: 0 },
  };
}

/** Position d'après l'allure seule, pour qui n'en a pas de la course (fantôme, joueur en direct, démonstration) : mêmes noms que posture.js. */
export function posOf(o, cp, grade) {
  const v = o.v || 0, rel = (o.P || 0) / (cp || 280), dr = o.dr || 0;
  if (rel < 0.15 && v > 13.5 && grade < -0.02) return 'tuck';
  if (rel > 1.9 && o.P > 480 && v > 7) return 'sprint';
  if ((grade < -0.025 && v > 11) || (v > 12.5 && rel > 1.12)) return 'drops';
  if (grade > 0.06 && v < 8.5 && rel > 0.95) return 'stand';
  if (v > 8.9 && rel > (dr < 0.12 ? 0.62 : 0.85)) return 'aero';
  return rel < 0.6 && (dr > 0.1 || v < 6.9) ? 'relax' : 'hoods';
}

/**
 * Avance l'état d'un coureur de dt secondes. o : {v, P, standing, tuck, pos (position en course : posture.js), fin, st} (le pilote) ; c : {cp (W), grade, kappa (1/m, + vers x > 0),
 * ahead (cap de la route devant, rad), wet, feed (ravitaillement), win (0 non, 1 gagne, 2 ou 3 : sa place derrière le gagnant), ally (vrai : le gagnant est de son équipe), toLine (m avant l'arrivée), cel (célébration du
 * gagnant : celebrations.js), flat (vrai : pas de roue arrière, la vue est dans ses yeux)}.
 */
export function advance(a, o, dt, c) {
  const S = a.style, v = Math.max(0, o.v || 0), P = o.P === undefined ? (v > 1 ? 180 : 0) : o.P, rel = P / (c.cp || 280);
  a.t += dt; a.modeT += dt;
  /* --- effort, fatigue, sueur, saleté --- */
  a.effort += (clamp((rel - 0.35) / 0.95, 0, 1.15) - a.effort) * (1 - Math.exp(-dt / 2.5));
  a.fatigue += (clamp((rel - 0.45) / 0.75, 0, 1) - a.fatigue) * (1 - Math.exp(-dt / 40));
  a.sweat = clamp(a.sweat + dt * (0.012 * a.fatigue - 0.004 * a.sweat - 0.0002 * v), 0, 1);
  if (c.wet > 0.25) a.dirt = Math.min(1, a.dirt + dt * c.wet * v * 0.0011); else a.dirt = Math.max(0, a.dirt - dt * 0.0002);
  /* --- machine à états --- */
  const pedaling = c.fixed ? v > 0.3 && !o.st : P > 15 && v > 0.3 && !o.st && !o.fin;      // pignon fixe : les jambes tournent tant que le vélo roule
  // dans une longue pente, on ne reste pas en danseuse : le coureur alterne, à son rythme
  a.standClock = o.standing ? a.standClock + dt : S.period * 0.2;
  const stands = !!o.standing && (a.standClock % S.period) < S.period * S.duty + 6;
  let mode = 'seated';
  if (a.vicT >= 0 && a.vicT < VICTORY_T) mode = 'victory';
  else if (o.fin) mode = 'finished';
  else if (pedaling && (o.pos ? o.pos === 'sprint' : rel > 1.9 && P > 480 && v > 7)) mode = 'sprint';
  else if (stands && pedaling) mode = 'standing';
  else if (o.tuck) mode = 'tuck';
  else if (!pedaling) mode = 'coasting';
  else if (a.drink >= 0) mode = 'drinking';
  // on ne change pas d'avis à chaque hésitation de la puissance
  if (mode !== a.mode && (a.modeT > (a.mode === 'standing' || a.mode === 'sprint' ? 1.4 : 0.35) || mode === 'victory' || mode === 'sprint')) {
    const up = mode === 'standing' || mode === 'sprint', was = a.mode === 'standing' || a.mode === 'sprint';
    if (up && !was) { a.st.v -= 3.2; a.nod.v += 0.9; }       // anticipation : il se tasse et plonge la tête avant de se lever
    if (was && !up) a.st.v += 0.9;                             // il se hisse un peu avant de se rasseoir
    if (up || mode === 'tuck' || mode === 'victory') a.drink = -1;                   // le geste commencé est abandonné
    a.mode = mode; a.modeT = 0;
  }
  const M = a.mode, stand = M === 'standing' || M === 'sprint' ? 1 : 0;
  a.st.step(stand, dt); a.sprint.step(M === 'sprint' ? 1 : 0, dt); a.tuck.step(M === 'tuck' ? 1 : 0, dt);
  a.low.step(M === 'seated' && (o.pos ? o.pos === 'aero' : rel > 1.02 || (v > 11.5 && P > 120)) ? 1 : 0, dt);          // à bloc : coudes fléchis, dos plus bas
  // position de la course : tranquille, il se relève (mains en haut du cintre, ou bras tendus sur les cocottes : il en change de temps en temps) ;
  // vite et longtemps, bras à angle droit ; en descente ou à très grande vitesse, mains en bas. Pour boire, il revient aux cocottes
  a.posed = o.pos ? 1 : 0;
  const sits = M !== 'finished' && M !== 'victory' && M !== 'tuck' && a.drink < 0 ? o.pos : '';
  a.relax.step(sits === 'relax' ? 1 : 0, dt); a.aero.step(sits === 'aero' ? 1 : 0, dt); a.drops.step(sits === 'drops' ? 1 : 0, dt);
  const upTops = sits === 'relax' && Math.sin(a.t * TAU / (S.period * 4) + a.h % 89) > 0;
  a.tops.step(M === 'finished' || sits === 'tops' || upTops || (M === 'seated' && S.tops && c.grade > 0.035 && v < 8 && sits !== 'aero') ? 1 : 0, dt);
  /* --- victoire : la célébration du premier ; les deux suivants se réjouissent sobrement pour un équipier, sinon ils sont déçus --- */
  if (c.win && a.vicT < 0 && c.toLine < 26 + v * 1.4 && c.toLine > -60) {
    a.vicT = 0; a.cel = c.win > 1 ? podiumGesture(c.ally, c.win, a.h + (Number.isInteger(c.cel) ? c.cel : 0)) : Number.isInteger(c.cel) ? c.cel : a.h % CELEBRATIONS.length;
  }
  if (a.vicT >= 0) a.vicT += dt;
  if (!o.fin && c.toLine > 200) a.vicT = -1;
  a.vic.step(M === 'victory' && a.vicT < VICTORY_T - 1.2 ? 1 : 0, dt);
  // roue arrière : la main revient au cintre avant que la roue avant se repose
  a.roue.step(M === 'victory' && a.vicT < VICTORY_T - 0.9 && !c.flat ? wheelie(a.cel, a.vicT, v) : 0, dt);
  if (a.roue.x < 0) { a.roue.x = 0; a.roue.v = 0; }            // la route arrête la roue
  /* --- boire : au ravitaillement, sinon de temps en temps quand l'allure le permet --- */
  a.drinkT -= dt;
  if (c.feed && !a.wasFeed) a.drinkT = Math.min(a.drinkT, 0.5 + a.rnd() * 5);
  a.wasFeed = !!c.feed;
  const calm = (M === 'seated' || M === 'coasting') && v > 3 && a.effort < 0.95 && Math.abs(c.kappa) * v * v < 1.5 && c.grade < 0.06 && a.st.x < 0.05;
  if (a.drink < 0 && a.drinkT < 0 && calm && c.bottle) { a.drink = 0; a.drinkT = 70 + a.rnd() * 160; }
  if (a.drink >= 0) { a.drink += dt / DRINK_T; if (a.drink >= 1) a.drink = -1; }
  /* --- pédalier : cadence propre au coureur, plus lente debout et en côte ; en roue libre, manivelles à plat, ou le pied extérieur en
         bas dans un virage --- */
  a.wheel = (a.wheel + v / WHEEL_R * dt) % TAU;
  const before = a.crank;
  if (c.fixed) { a.crank += v / WHEEL_R * dt / FIXED; a.out.cadence = v / WHEEL_R / FIXED; }      // piste : la roue et le pédalier ne font qu'un
  else if (pedaling || (a.roue.x > 0.12 && v > 2.5)) {      // sur la roue arrière, il pédale doucement pour la tenir
    const rpm = v / (TAU * WHEEL_R) * 60, want = S.cad - 13 * a.st.x * (1 - a.sprint.x) + 16 * a.sprint.x - 60 * clamp(c.grade, 0, 0.12);
    const ratio = clamp(rpm / want, 1, 4.4), w = rpm / ratio / 60 * TAU;
    // au point mort, la manivelle ralentit un peu quand la charge est forte
    a.crank += w * dt * (1 - (0.05 + 0.05 * a.st.x) * Math.cos(2 * a.crank));
    a.out.cadence = w;
  } else {
    const corner = clamp(Math.abs(a.roll) / 0.2, 0, 1), side = a.roll < 0 ? Math.PI : 0;
    const flat = Math.round((a.crank - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2, down = Math.round((a.crank - side) / TAU) * TAU + side;
    a.crank += ((corner > 0.6 ? down : flat) - a.crank) * (1 - Math.exp(-dt * 4));
    a.out.cadence = 0;
  }
  a.chain = (a.chain + (a.crank - before) * 0.105) % 0.0254;    // m de chaîne passés (deux maillons par période)
  if (a.crank > 1e4) a.crank -= TAU * 1000;
  /* --- souffle : de 14 à 52 par minute, bouche fermée, puis lèvres entrouvertes, puis bouche ouverte --- */
  const hard = Math.max(a.effort, a.fatigue * 0.9);
  a.breathPh = (a.breathPh + dt * TAU * (0.24 + 0.63 * hard)) % TAU;
  a.breath = 0.5 + 0.5 * Math.sin(a.breathPh + 0.4 * Math.sin(a.breathPh));
  const e2 = clamp(hard, 0, 1) ** 1.6;
  let jaw = ease(0.5, 0.75, hard) * (0.012 + 0.018 * a.breath) + ease(0.72, 1.05, hard) * (0.1 + 0.1 * a.breath);
  /* --- tête et regard ; déçu, il ne sourit pas et garde les yeux plissés --- */
  const sad = a.vicT >= 0 && isSad(a.cel);
  a.glanceT -= dt;
  if (a.glanceT < 0) {
    a.glanceYaw = (a.rnd() < 0.5 ? -1 : 1) * (0.45 + 0.75 * a.rnd()) * S.head; a.glanceEnd = 0.7 + 0.9 * a.rnd();
    a.glanceT = S.glance * (0.6 + 0.9 * a.rnd());
    if (v > 14 || M === 'sprint' || M === 'victory') a.glanceYaw *= 0.35;
  }
  a.glanceEnd -= dt;
  const ahead = clamp(c.ahead || 0, -0.6, 0.6), yaw = (a.glanceEnd > 0 ? a.glanceYaw : 0) + ahead * 0.8;
  const px = a.look.x;
  a.look.step(yaw + 0.05 * drift(a.t * 0.8, a.h % 97), dt);
  // à bloc, la tête tombe entre les épaules, puis se relève pour regarder la route
  const drop = ease(0.75, 1.05, a.effort) * (Math.sin(a.t * 0.55 + a.h % 13) > 0.25 ? 1 : 0.25);
  a.nod.step(0.3 * drop * S.head * (a.glanceEnd > 0 ? 0.2 : 1) * (1 - 0.7 * clamp(a.sprint.x, 0, 1)) + 0.02 * a.sprint.x - (sad ? 0 : 0.2 * a.vic.x) + (M === 'finished' ? 0.22 : 0), dt);
  a.blinkT -= dt;
  if (a.blinkT < 0) a.blinkT = 1.6 + a.rnd() * 3.6;
  a.blink = a.blinkT < 0.14 ? Math.sin(a.blinkT / 0.14 * Math.PI) : 0;
  const O = a.out, grin = sad ? 0 : a.vic.x;
  // le regard part avant la tête
  O.gazeX = clamp((yaw - px) * 0.7 + 0.05 * drift(a.t * 2.3, a.h % 31), -0.38, 0.38); O.gazeY = clamp(0.1 + 0.4 * a.nod.x, -0.2, 0.3);
  O.squint = clamp(0.2 + 0.75 * e2 + 0.25 * a.sprint.x - 0.3 * grin + (sad ? 0.35 * a.vic.x : 0), 0, 1);
  if (a.drink >= 0) jaw = Math.max(jaw * (1 - ease(0.3, 0.36, a.drink)), 0.11 * ease(0.34, 0.4, a.drink) * (1 - ease(0.64, 0.7, a.drink)));
  O.jaw = Math.max(jaw * (sad ? 1 - 0.8 * clamp(a.vic.x, 0, 1) : 1), 0.17 * grin); O.lid = Math.max(a.blink, 0.12 * a.fatigue + 0.1 * O.squint);
  /* --- guidon : le virage, le balancement en danseuse, et de petites corrections, plus grandes à basse vitesse --- */
  // le vélo s'écarte de la jambe qui pousse : pédale x < 0 en bas (sin > 0), son haut va vers x > 0 (angle négatif), tiré par le bras du même côté que la jambe
  const pull = -Math.sin(a.crank) * S.sway;
  a.bar = clamp(c.kappa * 1.07, -0.5, 0.5) + drift(a.t * 2.1, a.h % 59) * (0.006 + 0.035 / (1 + v)) * (v > 0.2 ? 1 : 0) - pull * a.st.x * (0.035 + 0.03 * a.sprint.x) * (pedaling ? 1 : 0);
  // roue arrière à une main : le bras qui tire amène le cintre à lui, et la roue avant, en l'air, tourne de son côté ; droite avant de se reposer
  if (a.roue.x > 0.02 && a.vicT >= 0) a.bar += heldSide(a.cel) * (WHEELIE_BAR + 0.05 * Math.sin(a.t * 1.7)) * clamp(a.vic.x, 0, 1) * ease(0.45, 1.3, a.vicT) * ease(0.06, 0.45, a.roue.x);
  a.sway = (pedaling ? pull : 0) * (0.115 * a.st.x + 0.035 * a.sprint.x + 0.006 * clamp(a.effort, 0, 1));
  a.shoulder.step((pedaling ? Math.sin(a.crank - 0.35) : 0) * S.rock * ((0.012 + 0.035 * clamp(a.effort - 0.5, 0, 1)) * (1 - a.st.x) - 0.015 * a.st.x), dt);
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _ax = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const lerpP = (p, q, t) => p.clone().lerp(q, t);
const _skin = { clav: new THREE.Matrix4(), trap: new THREE.Matrix4(), uarm: new THREE.Matrix4(), farm: new THREE.Matrix4() };
const DOWN = -0.3;
/** Sprint : hauteur (m) des épaules au-dessus du cintre. */
const SPRINT_H = 0.24;

/** Fait passer une main (en place) de sa prise à une autre : k de 0 à 1. */
export const mixGrip = (g, to, k) => { g.W.lerp(to.W, k); g.q.slerp(to.q, k); return g; };

/** Rotation d'un point autour de l'axe de direction du vélo (L : cotes du cadre). */
export function steerPoint(p, L, ang) {
  if (!ang) return p;
  _ax.copy(L.htTop).sub(L.htBot).normalize();
  return p.sub(L.htBot).applyAxisAngle(_ax, ang).add(L.htBot);
}

/** Repos du bidon dans sa cage : centre et axe. */
export const bottleRest = (L) => ({ c: L.bottle.center.clone(), d: L.bottle.dir.clone() });

/**
 * Trajet du bidon au fil du geste (u : 0 à 1), de la cage à la bouche et retour : {c, d (axe, vers le goulot), k (0 : dans la cage, 1 : tenu),
 * grip (0 à 1 : la main est sur le bidon ou en route)}. mouth : la bouche ; out : direction du visage.
 */
export function drinkPath(u, L, mouth, face, sx) {
  const R = bottleRest(L);
  const reach = ease(0, 0.17, u) * (1 - ease(0.85, 1, u)), k = ease(0.2, 0.36, u) * (1 - ease(0.68, 0.82, u)), tip = ease(0.36, 0.44, u) * (1 - ease(0.6, 0.68, u));
  // à la bouche, le bidon vient de l'avant et du côté ; il se redresse pour boire
  const axis = face.clone().multiplyScalar(-1).add(V(-sx * 0.42, DOWN - 0.75 * tip + 0.45, 0)).normalize();
  const at = mouth.clone().addScaledVector(axis, -0.118);
  const c = R.c.clone().addScaledVector(R.d, 0.1 * ease(0.17, 0.22, u) * (1 - ease(0.8, 0.86, u))).lerp(at, k), arc = Math.sin(k * Math.PI);
  c.x += sx * 0.17 * arc; c.z += 0.05 * arc;
  _q.setFromUnitVectors(R.d, axis); _q2.identity().slerp(_q, k);
  return { c, d: R.d.clone().applyQuaternion(_q2), q: _q2.clone(), k, grip: reach, lean: Math.max(ease(0.02, 0.18, u) * (1 - ease(0.22, 0.34, u)), ease(0.7, 0.8, u) * (1 - ease(0.86, 0.98, u))), tip };
}

/** Articulations, le buste penché de ce qu'il faut pour que chaque main atteigne sa prise (ou le bidon, pris par la main 0 : take de 0 à 1) ;
 *  il tourne autour du bassin, sans s'allonger. */
const AHEAD = 0.14;      // m
function lean(P, c, BB, mo, jo, take) {
  let J = joints(P, c, BB, mo, jo);
  const long = P.shoulder.distanceTo(P.pelvis);
  if (take > 0) {
    // le buste part avant que le bras ne soit en butée, sans à-coup
    const d = P.hands[0].clone().sub(J.shL), l = d.length(), t = l - (mo.upperArm + mo.foreArm) + AHEAD;
    if (t > 0) { P.shoulder.addScaledVector(d, take * (t < 2 * AHEAD ? t * t / (4 * AHEAD) : t - AHEAD) / l).sub(P.pelvis).setLength(long).add(P.pelvis); J = joints(P, c, BB, mo, jo); }
  }
  for (let k = 0; k < 8; k++) {
    let any = false;
    for (const i of [0, 1]) { const w = Math.max(P.hold[i] * (1 - P.free[i]), i ? 0 : take); if (J.far[i] && w * J.far[i].length() > 0.002) { P.shoulder.addScaledVector(J.far[i], w); any = true; } }
    if (!any) break;
    P.shoulder.sub(P.pelvis).setLength(long).add(P.pelvis);
    J = joints(P, c, BB, mo, jo);
  }
  return J;
}

/**
 * Pose complète d'un coureur : articulations et matrices de ses os, écrites dans D à partir de `base` (matrices 4 × 4 en colonnes : BONES,
 * puis la queue de cheval si le modèle en a une, puis le bidon). M : modèle {plans, morph, layout, restInv, hair}.
 */
export function poseRider(M, a, D, base, dt) {
  // en course, sur un cintre de route : position de base aux cocottes, puis celles que l'allure demande ; sinon, celle de la tenue
  const ride = a.posed ? M.plans.ride : null, S = ride ? ride.neutral : M.plans.seat, T = M.plans.stand, L = M.layout, mo = M.morph;
  const st = a.st.x, st1 = clamp(st, 0, 1), sp = clamp(a.sprint.x, 0, 1), vic = clamp(a.vic.x, 0, 1.1);
  const tk = clamp(a.tuck.x, 0, 1) * (1 - st1) * (S.tuckK || 1), tp = M.plans.tops ? clamp(a.tops.x, 0, 1) * (1 - st1) : 0, low = clamp(a.low.x, 0, 1) * (1 - st1) * (1 - tk) * (1 - tp) * (S.elbows || ride ? 0 : 1);
  const P = {
    pelvis: lerpP(S.pelvis, T.pelvis, st), shoulder: lerpP(S.shoulder, T.shoulder, st),
    hands: null, grips: [0, 1].map((i) => mixGrip({ W: S.grips[i].W.clone(), q: S.grips[i].q.clone(), k: S.grips[i].k }, T.grips[i], st1)), free: [0, 0], hold: [1, 1],
    bends: S.bends && S.bends.map((b) => b.clone().lerp(elbowPole(), st1).normalize()),
  };
  if (ride) for (const [k, s] of [['cruise', a.relax], ['aero', a.aero], ['drops', a.drops]]) {
    const x = clamp(s.x, 0, 1) * (1 - st1), to = ride[k]; if (x < 0.001) continue;
    P.pelvis.lerp(to.pelvis, x); P.shoulder.lerp(to.shoulder, x); P.grips.forEach((g, i) => mixGrip(g, to.grips[i], x));
  }
  let low1 = 0;      // part du sprint ramassé
  if (tp > 0.001) { P.shoulder.lerp(M.plans.tops.shoulder, tp); P.grips.forEach((g, i) => mixGrip(g, M.plans.tops.grips[i], tp)); }
  if (sp > 0.001) {
    // sprint : ramassé, mains en bas du cintre, dos à plat, la poitrine juste au-dessus du cintre, coudes très pliés et ouverts ; sans creux
    // au cintre, le buste s'abaisse seulement
    P.pelvis.y += 0.012 * sp;
    if (S.drops) {
      const y = L.cockpit.by + SPRINT_H, dy = clamp(y - P.pelvis.y, -0.2, 0.3);
      P.shoulder.lerp(V(0, P.pelvis.y + dy, P.pelvis.z + Math.sqrt(mo.torso * mo.torso - dy * dy)), sp);
      P.grips.forEach((g, i) => mixGrip(g, S.drops[i], sp));
      P.bends = [-1, 1].map((sx) => elbowPole().lerp(V(sx * 0.42, -0.45, -0.75), sp).normalize()); low1 = sp;
    } else { P.shoulder.y -= 0.115 * sp; P.shoulder.z += 0.035 * sp; }
  }
  if (low > 0.001) { P.shoulder.y -= 0.05 * low; P.shoulder.z += 0.018 * low; }
  if (tk > 0.01) {
    // recroquevillé : le bassin bascule en avant sur la selle (il ne descend presque pas), les épaules descendent sur le cintre
    P.pelvis.y -= 0.012 * tk; P.pelvis.z += 0.025 * tk; if (ride) P.shoulder.lerp(ride.drops.shoulder.clone().add(V(0, -0.07, 0.03)), tk); else { P.shoulder.y -= 0.15 * tk; P.shoulder.z += 0.075 * tk; }
    if (S.drops) P.grips.forEach((g, i) => mixGrip(g, S.drops[i], tk));
  }
  // le haut du corps d'un coureur reste presque immobile assis ; en danseuse, il monte et descend à chaque coup de pédale
  const eff = clamp(a.effort, 0, 1), c = a.crank, moving = a.out.cadence > 0 ? 1 : 0, bob = moving * Math.sin(c * 2 + 0.4) * (0.0022 + 0.002 * eff + 0.007 * st1);
  P.pelvis.y += bob; P.shoulder.y += bob * 0.6 + 0.0035 * (a.breath - 0.5) * (0.4 + eff);
  // en danseuse, le corps reste vertical au-dessus des roues et c'est le vélo qui passe d'un côté à l'autre. La pose est donnée dans le repère du
  // vélo : elle tourne donc de l'angle opposé, autour du contact des pneus. Le bassin suit un peu le vélo (la selle et le cadre passent entre
  // les cuisses), les épaules presque pas ; les bras se plient un peu quand le cintre s'éloigne
  const up = (a.sway || 0) * st1;
  for (const [p, k] of [[P.pelvis, 0.7], [P.shoulder, 0.9]]) { const { x, y } = p, cu = Math.cos(up * k), su = Math.sin(up * k); p.x = x * cu + y * su; p.y = y * cu - x * su; }
  P.shoulder.y -= 0.34 * Math.abs(up) * (1 - 0.7 * low1); P.shoulder.x += a.shoulder.x * 0.12 * (1 - st1);
  // en virage, le buste se porte un peu vers l'intérieur
  P.shoulder.x += clamp(-a.roll, -0.5, 0.5) * 0.06 * (1 - st1);
  if (a.bar) { _q.setFromAxisAngle(_ax.copy(L.htTop).sub(L.htBot).normalize(), a.bar); for (const g of P.grips) { steerPoint(g.W, L, a.bar); g.q.premultiply(_q); } }
  P.hands = P.grips.map(palmOf);
  // avant-bras posés : ils restent sur leurs appuis ; quand le buste bouge, les épaules tournent autour des coudes, à une longueur de bras
  if (S.elbows && st1 < 1) {
    _v.set(0, 0, 0);
    for (const i of [0, 1]) {
      const e = S.elbows[i].clone(), d = V((i ? 1 : -1) * mo.shoulderX, 0, 0).add(P.shoulder); if (a.bar) steerPoint(e, L, a.bar);
      d.sub(e); P.bends[i].copy(d).negate().normalize().lerp(elbowPole(), st1).normalize();
      _v.addScaledVector(d, (mo.upperArm / d.length() - 1) / 2);
    }
    P.shoulder.addScaledVector(_v, 1 - st1);
  }
  const inner = a.roll < 0 ? 1 : 0, open = moving ? 0 : ss(0.16, 0.4, Math.abs(a.roll));
  const jo = {
    look: a.look.x * 0.35, roll: 0.03 * Math.cos(c) * moving * (1 - st1) + up, stand: st1, upright: up, shRoll: a.shoulder.x * (1 - 0.4 * tk) + up, shYaw: a.look.x * 0.05,
    headDown: 0.5 * a.nod.x + 1.6 * low1, kneeOut: [inner === 0 ? open : 0, inner === 1 ? open : 0],
  };
  /* --- victoire : buste redressé, et le geste choisi (celebrations.js) ; une main peut rester au guidon, le buste se redresse alors moins --- */
  a.celYaw = a.celNod = 0;
  if (vic > 0.001) {
    const TO = mo.torso, size = (mo.upperArm + mo.foreArm) / 0.66, sh = P.shoulder.clone(), k2 = clamp(vic, 0, 1);
    // une première fois pour savoir où se trouve la tête, que certains gestes visent
    const bar = () => P.hands.map((h) => [h.x - P.shoulder.x, h.y - P.shoulder.y, h.z - P.shoulder.z]);
    let G = celebrate(a.cel, a.vicT, { size, half: mo.shoulderX, bar: bar() });
    // sur la roue arrière, le vélo est cabré : le buste, déjà droit pour la route, reste penché vers le cintre, et gestes et tête se règlent sur la route
    const w = a.roue.x, cw = Math.cos(w), sw = Math.sin(w), k = clamp(G.arms[0] && G.arms[1] ? vic : vic * 0.45, 0, 1.05), ang = clamp(1.2 + G.pitch - 0.5 * w, 0.55, 1.5);
    P.shoulder.copy(sh).lerp(V(G.side, P.pelvis.y + TO * Math.sin(ang), P.pelvis.z + TO * Math.cos(ang)), k);
    const H = joints(P, c, L.BB, mo, jo).head.sub(P.shoulder);
    G = celebrate(a.cel, a.vicT, { size, half: mo.shoulderX, bar: bar(), head: [H.x, H.y * cw + H.z * sw, H.z * cw - H.y * sw] });
    const at = S.bends ? P.bends : [null, null]; P.bends = [...at]; jo.shRoll -= 0.9 * G.side * k2;
    // le dos se redresse ; un seul bras levé : le buste s'ouvre de son côté
    const one = G.arms[0] && G.arms[1] ? 0 : G.arms[1] ? 1 : G.arms[0] ? -1 : 0;
    jo.round = 1 - (one ? 0.35 : 0.65) * k2; jo.shYaw += 0.14 * one * k2;
    // les deux mains lèvent le vélo ; l'une lâche ensuite
    const lift = G.roue ? ss(0.45, 1.15, a.vicT) : 1, go = clamp(vic, 0, 1.06) * lift, arc = Math.sin(clamp(go, 0, 1) * Math.PI);
    for (const i of [0, 1]) {
      const g = G.arms[i], sx = i ? 1 : -1;
      if (!g) continue;
      // les bras passent par l'avant et le côté avant de se lever (pas à travers le buste)
      P.hands[i].lerp(P.shoulder.clone().add(V(g.p[0], g.p[1] * cw - g.p[2] * sw, g.p[2] * cw + g.p[1] * sw)), go); P.hands[i].x += sx * 0.16 * arc; P.hands[i].z += 0.14 * arc;
      // bras levé vers le ciel : la main monte et recule avec l'omoplate ; une main posée sur la tête, non
      { const T0 = _v.copy(P.shoulder).sub(P.pelvis).normalize(), e = _ax.copy(P.hands[i]).sub(P.shoulder).normalize().dot(T0); P.hands[i].addScaledVector(T0, 0.055 * go * (1 - g.h) * ss(0.1, 0.7, e)).addScaledVector(V(0, T0.z, -T0.y), 0.018 * go * (1 - g.h) * ss(0.1, 0.7, e)); }
      P.free[i] = ss(0, 0.35, go); P.hold[i] = 0;      // une main qui part ne retient plus le buste
      P.bends[i] = (at[i] ? at[i].clone() : elbowPole()).lerp(V(g.e[0], g.e[1] * cw - g.e[2] * sw, g.e[2] * cw + g.e[1] * sw).normalize(), Math.min(1, go)).normalize();
    }
    a.celYaw = G.yaw * k2; a.celNod = G.nod * k2 + 0.6 * w;
  }
  /* --- boire --- */
  let bot = null;
  if (a.drink >= 0 && L.F.bottle && !S.elbows) {
    // la main droite (x < 0) lâche la cocotte, plonge sous le cadre ; l'épaule suit
    const pre = joints(P, c, L.BB, mo, jo), HF = headFrame(pre, mo);
    bot = drinkPath(a.drink, L, HF.at(0, -0.073, 0.108), HF.F, -1);
    P.shoulder.y -= 0.075 * bot.lean; P.shoulder.z -= 0.02 * bot.lean; P.shoulder.x -= 0.03 * bot.lean;
    jo.shRoll -= 0.36 * bot.lean; jo.shYaw += 0.12 * bot.lean; jo.headDown = 0.5 * a.nod.x + 0.5 * bot.lean;
    a.headBack = 0.3 * bot.tip;
    const hold = bot.c.clone().addScaledVector(bot.d, 0.03 + 0.05 * (1 - bot.k)).add(V(-0.034, 0.004, 0.012 * (1 - bot.k)));
    P.hands[0].lerp(hold, bot.grip); P.hands[0].x -= 0.13 * Math.sin(bot.grip * Math.PI) * (bot.k < 0.01 ? 1 : 0);
    P.free[0] = Math.max(P.free[0], ss(0, 0.5, bot.grip)); P.bends = P.bends || [null, null];
    P.bends[0] = elbowPole().lerp(V(-0.85, -0.5, 0.1), bot.k).normalize();
  } else a.headBack = 0;
  // en danseuse, le bassin se lève de ce que la jambe permet (jamais jambe tendue ni pied décollé de la pédale)
  if (st > 0.01) fitPelvisToLegs(P, c, L.BB, mo, jo);
  const J = lean(P, c, L.BB, mo, jo, bot ? bot.grip : 0), ends = boneEnds(J), NB = BONES.length;
  for (let b = 0; b < NB; b++) {
    const [p, q, lat] = ends[b];
    boneFrame(p, q, lat, _m, 0);
    // cage thoracique qui se gonfle, surtout vers l'avant
    if (b === B.chest) { const k = (a.breath - 0.4) * (0.012 + 0.03 * eff); _m.multiply(_m2.makeScale(1, 1 + 0.45 * k, 1 + k)); }
    _m.multiply(M.restInv[b]);
    if (b === B.head) {
      // la tête tourne, s'incline et reste droite quand le vélo penche ; pivot à la base du crâne
      const tilt = clamp(-0.55 * (a.roll + (a.sway || 0) - up), -0.4, 0.4) - 0.25 * a.look.x * 0.3;
      _q.setFromEuler(new THREE.Euler(1.1 * a.nod.x + a.celNod - a.headBack - 0.06 * tk - 0.36 * low1, a.look.x * 0.75 * (1 - 0.7 * clamp(vic, 0, 1)) + a.celYaw, tilt, 'YXZ'));
      _v.copy(J.neck).lerp(J.head, 0.35);
      _m2.compose(_v, _q, _one).multiply(new THREE.Matrix4().makeTranslation(-_v.x, -_v.y, -_v.z));
      _m.premultiply(_m2);
    }
    _m.toArray(D, base + b * 16);
  }
  // épaules et bras : l'omoplate entre le thorax et le bras (armSkin, body.js)
  boneFrame(...ends[B.chest], _m, 0).multiply(M.restInv[B.chest]);
  for (const i of [0, 1]) {
    const s = i ? 'R' : 'L';
    armSkin(J, i, M.restInv.arms[i], _m, _m2.fromArray(D, base + B['hand' + s] * 16), _skin);
    _skin.clav.toArray(D, base + B['clav' + s] * 16); _skin.trap.toArray(D, base + B['trap' + s] * 16); _skin.uarm.toArray(D, base + B['uarm' + s] * 16); _skin.farm.toArray(D, base + B['farm' + s] * 16);
  }
  let n = NB;
  if (M.hair) {
    const H = M.hair;
    _m.fromArray(D, base + B.head * 16);
    const root = H.rest[0].clone().applyMatrix4(_m), dir = H.rest[1].clone().applyMatrix4(_m).sub(root).normalize();
    const t = J.neck.clone().sub(J.chest).normalize(), dorsal = V(0, t.z, -t.y).normalize();
    const c3 = a.pony.step(dt, root, dir, a.v || 0, a.roll + (a.sway || 0), a.t, J.neck.clone().addScaledVector(dorsal, 0.07), dorsal);
    for (let k = 0; k < 2; k++) boneFrame(c3[k], c3[k + 1], _v.set(1, 0, 0), _m).multiply(H.inv[k]).toArray(D, base + (n + k) * 16);
  } else { _m.identity(); for (let k = 0; k < 2; k++) _m.toArray(D, base + (n + k) * 16); }
  n += 2;
  if (bot) { const R = bottleRest(L); _m.compose(bot.c, bot.q, _one).multiply(_m2.makeTranslation(-R.c.x, -R.c.y, -R.c.z)); } else _m.identity();
  _m.toArray(D, base + n * 16);
  // flexion des hanches (0 : ouverte, 1 : genou en haut) : plis de l'aine et de la fesse
  for (const [s, k] of [['L', 'hipL'], ['R', 'hipR']]) {
    const d = J['kn' + s].clone().sub(J['hip' + s]).normalize(), u = J.chest.clone().sub(J.pelvis).normalize();
    a.out[k] = clamp((2.5 - Math.acos(clamp(u.dot(d), -1, 1))) / 1.5, 0, 1);
  }
  return J;
}
