/* Virtual Ride 3D Réaliste — corps du cycliste : une seule surface continue, sans couture, construite à partir d'un champ de distance,
   extraite en maillage (« surface nets ») dans la pose de référence (restJoints : la position choisie, les deux jambes à la même
   phase, la hanche au milieu de sa course), puis rattachée à un squelette de 15 os.
   Les proportions et la posture sont celles d'un coureur professionnel (photos et images de course ; angles articulaires de la
   littérature) : hanches 8 à 9 cm au-dessus de la selle (genou fléchi de 35° en bas du coup de pédale, de 113° en haut), buste
   à 37° sur les cocottes, dos rond d'un seul arc, épaules avancées, coudes fléchis, cou projeté vers la route, casque incliné,
   cheville qui travaille (la pointe du pied plus basse que le talon, davantage en remontant).
   Le buste est une seule forme, du bassin posé sur la selle à la base du cou : des sections (largeur, ventre, dos) qui varient le
   long de la colonne, donc ni bosse ni raccord dans le dos ; les fessiers, les trapèzes et les pectoraux s'y fondent. Les bras et les
   jambes (deltoïde, biceps, triceps, quadriceps, ischio-jambiers, vastes, rotule, mollet, malléoles) ne se fondent dans le buste
   qu'autour de l'épaule et de la hanche : pas de palmure entre le bras et le buste, entre les cuisses.
   Chaque sommet suit les os voisins : il reçoit d'abord l'os de sa partie du corps, puis ces poids sont lissés le long de la surface
   (plus largement autour des hanches, de l'entrejambe et du milieu du dos). Les fessiers, ronds, restent avec le bassin, l'arrière
   de la cuisse avec la cuisse, raccordés sur quelques centimètres : quand la hanche s'ouvre (en danseuse, en bas du coup de pédale),
   la fesse ne pivote pas vers l'arrière avec la cuisse, et le pli sous la fesse reste discret (la cuisse ne glisse pas sous une
   peau restée au bassin) ; l'entrejambe suit le bassin et chaque jambe ne tire que son côté (pas de déchirure entre les cuisses
   quand l'une monte et l'autre descend).
   Casque, lunettes, chaussures et queue de cheval sont fabriqués de la même façon et suivent leur os. Chaque sommet porte sa zone
   (peau, maillot, cuissard, chaussette, chaussure, casque, verres, gants, cheveux) et la distance au bord de la tenue : les ourlets
   (manches, cuissard, chaussettes, col, gants) sont des lignes nettes.
   Repère : celui du vélo de Bike3D (y en haut, z vers l'avant, x vers la gauche du coureur ; roue de 0,34 m, boîtier en
   (0 ; 0,28 ; −0,08)). */
import * as THREE from '../vendor/three/three.module.min.js';
import { FACETS } from './rider-facets.js';
import { CRANK, FOOT, footPitch, WRIST } from './bike.js';
import { V, clamp, ss, sdRoundCone, sdEllipsoidF as sdEll, smin, ell, cone, elp, ball, evalGroup } from './rider-sdf.js';
import { headFrame, headForms, headgear, helmetRim, helmetMesh, eyeMesh, faceMesh, hairMesh, inFace, EYE } from './rider-head.js';
import { handFrame, handForms, gloveEdge } from './rider-hands.js';
import { armForms, elbowPole } from './rider-arm.js';

export const BONES = ['pelvis', 'chest', 'head', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'clavL', 'clavR', 'trapL', 'trapR'];
export const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
export const REGION = { SKIN: 0, JERSEY: 1, SHORTS: 2, SOCK: 3, SHOE: 4, HELMET: 5, LENS: 6, GLOVE: 7, HAIR: 8, SOLE: 9, STRAP: 10, EYE: 11, FRAME: 12, DIAL: 13 };

const NB = BONES.length;
/** Rayon (m), autour de l'épaule, de la part du buste qui suit l'omoplate. */
const HEM_FRONT = 0.15;          // m des hanches à l'ourlet du maillot, devant (tenue près du corps)
const GIRDLE = 0.08;
/** Portée (m) de la distance au bord d'une zone de la tenue, portée par les poids des zones (aRegW). */
export const EDGE = 0.028;
const LEG_L = [B.thighL, B.shinL, B.footL], LEG_R = [B.thighR, B.shinR, B.footR];
/** Profil lisse passant par des points [t, valeur] (Hermite cubique, pentes de Catmull-Rom), échantillonné : f(t), t de 0 à 1. */
function profile(pts) {
  const n = pts.length - 1, N = 96, tab = new Float32Array(N + 1);
  const slope = (k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n, k + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    let v;
    if (t <= pts[0][0]) v = pts[0][1];
    else if (t >= pts[n][0]) v = pts[n][1];
    else {
      let i = 0;
      while (t > pts[i + 1][0]) i++;
      const h = pts[i + 1][0] - pts[i][0], u = (t - pts[i][0]) / h, u2 = u * u, u3 = u2 * u;
      v = (2 * u3 - 3 * u2 + 1) * pts[i][1] + (u3 - 2 * u2 + u) * slope(i) * h + (-2 * u3 + 3 * u2) * pts[i + 1][1] + (u3 - u2) * slope(i + 1) * h;
    }
    tab[q] = v;
  }
  return (t) => { const f = clamp(t, 0, 1) * N, i = Math.min(N - 1, f | 0); return tab[i] + (tab[i + 1] - tab[i]) * (f - i); };
}

/* ---------------------------------------------------------------- pose */

/** Pédale, cheville et pointe du pied du côté sx (-1 gauche, 1 droite) pour un angle de pédalier ; opts : {legPhase, stand}. */
function legTargets(sx, crank, BB, opts = {}) {
  // phase de la pédale de ce côté (0 : en haut, π/2 : devant) ; opts.legPhase : les deux pieds à la même phase (pose de référence)
  const phi = opts.legPhase ?? (crank + (sx < 0 ? 0 : Math.PI));
  const pedal = V(sx * 0.12, BB.y + Math.cos(phi) * CRANK, BB.z + Math.sin(phi) * CRANK);
  // pied : la plante sur l'axe de la pédale ; il bascule autour de cet axe au fil du tour (phase depuis le point mort haut)
  const pitch = footPitch(phi, opts.stand || 0), c = Math.cos(pitch), sn = Math.sin(pitch);
  const ankle = pedal.clone().add(V(0, FOOT.up * c + FOOT.back * sn, -FOOT.back * c + FOOT.up * sn));
  // l'os du pied est parallèle à la semelle
  const toe = pedal.clone().add(V(0, FOOT.up * c - FOOT.fwd * sn, FOOT.fwd * c + FOOT.up * sn));
  return { pedal, ankle, toe };
}

/** Hanche du côté sx : roll fait basculer le bassin (la hanche de la jambe qui pousse descend). */
const hipAt = (pelvis, sx, morph, roll) => V(pelvis.x + sx * morph.hipX, pelvis.y - sx * morph.hipX * roll, pelvis.z);

/** Abaisse le bassin et les épaules (P, en place) de ce qu'il faut pour que ni l'une ni l'autre jambe ne dépasse `maxExt` de sa longueur
 *  (cuisse + jambe) : sans cela, en danseuse, la cinématique inverse plafonne la distance, la jambe se verrouille et le pied quitte la
 *  pédale. opts : ceux de joints() (stand, roll, legPhase), pour viser la même cheville. Rend l'abaissement (m). */
export function fitPelvisToLegs(P, crank, BB, morph, opts = {}, maxExt = 0.985) {
  const Lmax = (morph.thigh + morph.shin) * maxExt;
  let drop = 0;
  for (const sx of [-1, 1]) {
    const { ankle } = legTargets(sx, crank, BB, opts);
    const hip = hipAt(P.pelvis, sx, morph, opts.roll || 0);
    const dx = hip.x - ankle.x, dz = hip.z - ankle.z;
    const need = Math.sqrt(Math.max(0, Lmax * Lmax - dx * dx - dz * dz));
    drop = Math.max(drop, hip.y - (ankle.y + need));
  }
  if (drop > 0) { P.pelvis.y -= drop; P.shoulder.y -= drop; }
  return Math.max(0, drop);
}

/** Articulations du cycliste pour une pose : pelvis (le milieu des hanches), poitrine (milieu du dos), base du cou, tête, épaules,
 *  coudes, poignets, mains, hanches, genoux, chevilles, pointes de pied.
 *  P : plan de position {pelvis, shoulder (le milieu des épaules), hands[2]} ; crank : angle du pédalier ; morph :
 *  morphologie ; opts : {look (la tête tourne), roll (bascule du bassin, rad : la hanche de la jambe qui pousse descend), stand
 *  (0 à 1, en danseuse : talon plus haut), round (dos plus ou moins rond), shRoll, shYaw (les épaules roulent et tournent, rad),
 *  upright (rad : angle du vélo que le corps ne suit pas, la tête reste à l'aplomb), kneeOut [gauche, droite] (genou écarté, 0 à 1)} ; P.bends : côté où chaque coude fléchit (sinon vers le bas : elbowPole, rider-arm.js). */
export function joints(P, crank, BB, morph, opts = {}) {
  const J = {};
  const pelvis = P.pelvis.clone(), shoulder = P.shoulder.clone();
  J.pelvis = pelvis;
  const tdir = shoulder.clone().sub(pelvis);
  const tlen = tdir.length();
  tdir.normalize();
  const dorsal = V(0, tdir.z, -tdir.y).normalize();   // perpendiculaire au buste, vers le dos
  // dos rond : le milieu du dos est poussé vers le dos (le bas du dos plus relevé que le haut)
  J.chest = pelvis.clone().addScaledVector(tdir, tlen * 0.5).addScaledVector(dorsal, 0.04 * (opts.round ?? 1));
  J.neck = shoulder.clone().addScaledVector(tdir, 0.07).addScaledVector(dorsal, 0.02);
  // cou projeté vers l'avant et relevé : le coureur regarde la route (plus le buste est couché, plus le cou se redresse par
  // rapport à lui)
  const back = Math.atan2(tdir.y, tdir.z);
  const ha = Math.min(1.5, 0.56 + 0.62 * back) - (opts.headDown || 0) * 0.15;
  const nl = morph.neck || 0.165;
  J.head = J.neck.clone().add(V(Math.sin(ha) * nl * (opts.upright || 0), Math.sin(ha) * nl, Math.cos(ha) * nl));
  J.headLook = opts.look || 0;
  J.headPitch = 0.36;                                  // visage penché vers la route, le casque incliné
  const roll = opts.roll || 0, shR = opts.shRoll || 0, shY = opts.shYaw || 0;
  J.latC = shR || shY ? V(1, -shR, -shY).normalize() : null;
  J.latP = roll ? V(1, -roll, 0).normalize() : null;
  for (const [s, i] of [['L', 0], ['R', 1]]) {
    const sx = s === 'L' ? -1 : 1;
    const sh = J.latC ? shoulder.clone().addScaledVector(J.latC, sx * morph.shoulderX) : V(shoulder.x + sx * morph.shoulderX, shoulder.y, shoulder.z);
    const pole = (P.bends && P.bends[i]) || elbowPole(), G = P.grips && P.grips[i], free = G ? (P.free ? P.free[i] : 0) : 1;
    // main libre (bras levé, bidon) : dans le prolongement de l'avant-bras, paume vers l'intérieur ; sur le guidon, c'est la prise qui place le
    // poignet et oriente la main (P.grips, voir gripFrames dans bike.js)
    let W = null, q = null;
    if (free > 0) {
      // l'épaule n'est pas fixe : l'omoplate monte et se rapproche du cou quand le bras se lève, recule quand il s'écarte (elle est
      // alors au milieu de l'épaisseur du buste, plus en avant comme sur le guidon), avance quand il croise le buste
      const u = ik(sh, P.hands[i], morph.upperArm, morph.foreArm, pole).sub(sh).normalize(), e = u.dot(tdir), cross = ss(0, 0.5, -sx * u.x), rise = ss(-0.35, 0.95, e);
      sh.addScaledVector(tdir, free * (0.058 * rise - 0.012 * ss(0.4, 1, -e))).addScaledVector(LAT, -sx * free * (0.02 * rise + 0.014 * cross))
        .addScaledVector(dorsal, free * (0.028 * (1 - clamp(-u.dot(dorsal), 0, 1)) - 0.03 * cross));
      const hand = P.hands[i], el = ik(sh, hand, morph.upperArm, morph.foreArm, pole), f = hand.clone().sub(el).normalize();
      W = hand.clone().addScaledVector(f, -WRIST);
      const y = V(sx, 0, 0).addScaledVector(f, -sx * f.x).normalize();
      q = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(y.clone().cross(f), y, f));
    }
    if (free < 1) { W = W ? G.W.clone().lerp(W, free) : G.W.clone(); q = q ? G.q.clone().slerp(q, free) : G.q; }
    // le bras ne s'allonge jamais : hors de portée, l'épaule avance vers le guidon, ou la main libre s'arrête avant ; J.far : ce qui manquait (m)
    const arm = W.clone().sub(sh), dist = arm.length(), far = dist - (morph.upperArm + morph.foreArm - WRIST) * 0.997;
    (J.far = J.far || [null, null])[i] = far > 0 ? arm.multiplyScalar(far / dist) : null;
    if (far > 0) { sh.addScaledVector(arm, 1 - free); W.addScaledVector(arm, -free); }
    J['sh' + s] = sh; J['wr' + s] = W; J['hd' + s] = V(0, 0, WRIST + 0.03).applyQuaternion(q).add(W);
    J['el' + s] = ik(sh, W, morph.upperArm, morph.foreArm - WRIST, pole);
    J['hx' + s] = V(1, 0, 0).applyQuaternion(q); J.grip = G ? G.k : null;
  }
  for (const [s, sx] of [['L', -1], ['R', 1]]) {
    const { pedal, ankle, toe } = legTargets(sx, crank, BB, opts);
    const hip = hipAt(pelvis, sx, morph, roll);
    const knee = ik(hip, ankle, morph.thigh, morph.shin, V(sx * (0.05 + 0.7 * (opts.kneeOut ? opts.kneeOut[sx < 0 ? 0 : 1] : 0)), 0.25, 1).normalize());
    J['hip' + s] = hip; J['kn' + s] = knee; J['an' + s] = ankle;
    J['toe' + s] = toe;
    J['pedal' + s] = pedal;
  }
  return J;
}

/** Angle de la hanche (rad) entre l'axe du buste et la cuisse de ce côté (s : 'L' ou 'R') : 180° jambe dans le prolongement du buste. */
export function hipAngle(J, s) {
  const u = J.chest.clone().sub(J.pelvis).normalize(), d = J['kn' + s].clone().sub(J['hip' + s]).normalize();
  return Math.acos(Math.max(-1, Math.min(1, u.dot(d))));
}

/** Pose de référence du corps (celle où il est modelé et rattaché au squelette) : la position P, les deux jambes symétriques, à la
 *  phase du coup de pédale où la hanche est au milieu de sa course (ni fléchie comme en haut, ni ouverte comme en bas). Au pédalage, en
 *  danseuse ou buste relevé, le bassin et les fessiers se déforment ainsi le moins possible, et pareil des deux côtés. */
export function restJoints(P, BB, morph) {
  let lo = 9, hi = -9, pLo = 0, pHi = Math.PI;
  const N = 96, ang = [];
  for (let k = 0; k < N; k++) {
    const a = hipAngle(joints(P, 0, BB, morph, { legPhase: k / N * Math.PI * 2 }), 'L');
    ang.push(a);
    if (a < lo) { lo = a; pLo = k; } if (a > hi) { hi = a; pHi = k; }
  }
  // sur la descente de la pédale (de la hanche la plus fléchie à la plus ouverte), la phase du milieu, un peu plus ouverte : en
  // danseuse et en bas du coup de pédale, la hanche s'ouvre bien plus qu'elle ne se ferme en haut
  const mid = lo + (hi - lo) * 0.68;
  let best = pLo, bestD = 9;
  for (let k = pLo; k !== pHi; k = (k + 1) % N) if (Math.abs(ang[k] - mid) < bestD) { bestD = Math.abs(ang[k] - mid); best = k; }
  return joints(P, 0, BB, morph, { legPhase: best / N * Math.PI * 2 });
}

function ik(a, b, l1, l2, bend) {
  const d = b.clone().sub(a);
  let dist = d.length();
  dist = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-3, dist));
  d.normalize();
  const cosA = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const perp = bend.clone().addScaledVector(d, -bend.dot(d)).normalize();
  return a.clone().addScaledVector(d, Math.cos(ang) * l1).addScaledVector(perp, Math.sin(ang) * l1);
}

const LAT = V(1, 0, 0);
/** Omoplate au repos : à l'épaule, orientée comme le thorax. */
const along = (p, J) => J.neck.clone().sub(J.chest).add(p);
/** Os : [origine, extrémité, vecteur latéral de référence] dans les articulations J. */
export function boneEnds(J) {
  const lat = LAT;
  return [
    [J.pelvis, J.chest, J.latP || lat], [J.chest, J.neck, J.latC || lat], [J.neck, J.head, lat],
    [J.shL, J.elL, lat], [J.elL, J.wrL, lat], [J.wrL, J.hdL, J.hxL || lat],
    [J.shR, J.elR, lat], [J.elR, J.wrR, lat], [J.wrR, J.hdR, J.hxR || lat],
    [J.hipL, J.knL, lat], [J.knL, J.anL, lat], [J.anL, J.toeL, lat],
    [J.hipR, J.knR, lat], [J.knR, J.anR, lat], [J.anR, J.toeR, lat],
    [J.shL, along(J.shL, J), J.latC || lat], [J.shR, along(J.shR, J), J.latC || lat],      // omoplates
    [J.shL, along(J.shL, J), J.latC || lat], [J.shR, along(J.shR, J), J.latC || lat],      // trapèzes
  ];
}

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
/** Repère d'un os (matrice monde de l'os) : x le long de l'os, y latéral, z = x × y ; yaw : rotation propre (tête). */
export function boneFrame(a, b, lat, out, yaw) {
  _x.copy(b).sub(a).normalize();
  _y.copy(lat).addScaledVector(_x, -lat.dot(_x));
  if (_y.lengthSq() < 1e-8) _y.set(0, 1, 0).addScaledVector(_x, -_x.y);
  _y.normalize();
  _z.crossVectors(_x, _y);
  out.makeBasis(_x, _y, _z);
  if (yaw) out.multiply(_m.makeRotationX(yaw));
  out.setPosition(a);
  return out;
}

/* ---------------------------------------------------------------- morphologie */

/** Morphologie (m) d'un coureur de 1,80 m ou d'une coureuse de 1,74 m, affûtés : squelette (demi-largeur des épaules et des hanches,
 *  buste des hanches aux épaules, cou, bras jusqu'à la prise de la main, cuisse, jambe) et volumes (rayons, demi-largeurs). */
export function morphology(sex) {
  const f = sex === 'f';
  return {
    f, shoulderX: f ? 0.16 : 0.178, hipX: f ? 0.09 : 0.088, torso: f ? 0.49 : 0.52, neck: f ? 0.156 : 0.165, pelvisLen: f ? 0.056 : 0.058,
    upperArm: f ? 0.312 : 0.333, foreArm: f ? 0.312 : 0.327, thigh: f ? 0.428 : 0.435, shin: f ? 0.425 : 0.435,
    chestW: f ? 0.14 : 0.158, chestD: f ? 0.098 : 0.106, waistW: f ? 0.116 : 0.129, hipW: f ? 0.15 : 0.144, glute: f ? 0.074 : 0.069,
    armR: f ? 0.036 : 0.042, thighR: f ? 0.079 : 0.08, calfR: f ? 0.051 : 0.055, neckR: f ? 0.044 : 0.049, headS: f ? 0.94 : 1, vee: f ? 0.0036 : 0.006,
  };
}

/* ---------------------------------------------------------------- buste : une forme le long de la colonne */

/** Buste, du plancher du bassin (sur la selle, derrière et sous les hanches) à la base du cou : un arc (le dos rond) qui passe par le
 *  milieu du dos, et des sections en ellipse (demi-largeur, ventre, dos) qui varient le long de l'arc.
 *  d(x, y, z) : distance approchée ; coord(x, y, z, o) : o.s (m le long de l'arc), o.lx (latéral), o.ld (+ vers le dos). */
function makeTrunk(J, M, taut = 1) {
  const t0 = J.chest.clone().sub(J.pelvis).normalize();
  const P0 = J.pelvis.clone().addScaledVector(t0, -M.pelvisLen), P2 = J.neck, Q = J.chest;
  const l0 = Q.distanceTo(P0), l1 = P2.distanceTo(Q), uc = l0 / (l0 + l1), L = l0 + l1;
  // arc de Bézier qui passe par le milieu du dos en uc : C(u) = P0 + 2 u A + u² Bq
  const P1 = Q.clone().addScaledVector(P0, -(1 - uc) * (1 - uc)).addScaledVector(P2, -uc * uc).multiplyScalar(1 / (2 * uc * (1 - uc)));
  const ax = P1.x - P0.x, ay = P1.y - P0.y, az = P1.z - P0.z;
  const bx = P0.x - 2 * P1.x + P2.x, by = P0.y - 2 * P1.y + P2.y, bz = P0.z - 2 * P1.z + P2.z;
  const cx = P2.x - P0.x, cy = P2.y - P0.y, cz = P2.z - P0.z, cc = cx * cx + cy * cy + cz * cz;
  // repères le long de l'arc : hanches en fH, puis part k du trajet des hanches au cou
  const fH = M.pelvisLen / L, f = (k) => fH + (1 - fH) * k;
  const W = profile([[0, 0.072], [fH * 0.5, 0.118], [fH, M.hipW], [f(0.14), M.hipW - 0.008], [f(0.33), M.waistW], [f(0.55), (M.waistW + M.chestW) / 2 + 0.004 + 0.4 * M.vee],
    [f(0.74), M.chestW + 0.004 + M.vee], [f(0.87), M.chestW + 0.008 + 1.1 * M.vee], [f(0.95), M.chestW - 0.006 + 0.7 * M.vee], [1, 0.1]]);
  const DV = profile([[0, 0.05], [fH, 0.082], [f(0.14), 0.088], [f(0.33), 0.09], [f(0.55), 0.096], [f(0.74), M.chestD - (M.f ? 0 : 0.004 * taut)], [f(0.87), M.chestD - 0.012], [f(0.95), 0.075], [1, 0.06]]);
  const DD = profile([[0, 0.05], [fH, 0.084], [f(0.14), 0.087], [f(0.33), 0.088], [f(0.55), 0.094], [f(0.74), 0.101], [f(0.87), 0.1], [f(0.95), 0.09], [1, 0.072]]);
  const capA = 0.045, capB = 0.045;
  const o = { s: 0, lx: 0, ld: 0, la: 0, u: 0 };
  function coord(x, y, z, out) {
    let u = clamp(((x - P0.x) * cx + (y - P0.y) * cy + (z - P0.z) * cz) / cc, 0, 1);
    for (let k = 0; k < 3; k++) {
      const px = P0.x + 2 * u * ax + u * u * bx - x, py = P0.y + 2 * u * ay + u * u * by - y, pz = P0.z + 2 * u * az + u * u * bz - z;
      const dx = 2 * (ax + u * bx), dy = 2 * (ay + u * by), dz = 2 * (az + u * bz);
      const f2 = dx * dx + dy * dy + dz * dz + 2 * (px * bx + py * by + pz * bz);
      if (f2 < 1e-9) break;
      u = clamp(u - (px * dx + py * dy + pz * dz) / f2, 0, 1);
    }
    let tx = ax + u * bx, ty = ay + u * by, tz = az + u * bz;
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    // latéral : (1, 0, 0) rendu perpendiculaire à l'arc ; dos : T × latéral
    let ux = 1 - tx * tx, uy = -tx * ty, uz = -tx * tz;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
    const qx = x - (P0.x + 2 * u * ax + u * u * bx), qy = y - (P0.y + 2 * u * ay + u * u * by), qz = z - (P0.z + 2 * u * az + u * u * bz);
    out.u = u; out.s = u * L;
    out.lx = qx * ux + qy * uy + qz * uz; out.ld = qx * wx + qy * wy + qz * wz; out.la = qx * tx + qy * ty + qz * tz;
    return out;
  }
  function d(x, y, z) {
    coord(x, y, z, o);
    const w = W(o.u), r = o.ld > 0 ? DD(o.u) : DV(o.u), a = o.u < 0.5 ? capA : capB;
    const X = o.lx / w, Y = o.ld / r, Z = o.la / a;
    const k0 = Math.sqrt(X * X + Y * Y + Z * Z), k1 = Math.sqrt((X / w) ** 2 + (Y / r) ** 2 + (Z / a) ** 2);
    return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(w, r);
  }
  const at = (u) => V(P0.x + 2 * u * ax + u * u * bx, P0.y + 2 * u * ay + u * u * by, P0.z + 2 * u * az + u * u * bz);
  const tangent = (u) => V(ax + u * bx, ay + u * by, az + u * bz).normalize();
  return { d, coord, at, tangent, L, fH, f, uc, W, DV, DD };
}

/** Hauteur (m, pose de référence) du milieu de l'inscription de la poitrine, la même pour toutes les tenues : les motifs du maillot se calent sur elle,
 *  sinon une bande à hauteur fixe passerait au-dessus du nom chez une coureuse, ou en position basse (rider-shading.js, jerseyColor). */
export function chestMark(J, M) {
  const T = makeTrunk(J, M), u = clamp(T.fH + (HEM_FRONT + 0.313) / T.L, 0, 1), t = T.tangent(u);
  return T.at(u).y - T.DV(u) * t.z - 0.02;      // (la poitrine et le tissu tendu, devant ce profil)
}

/* ---------------------------------------------------------------- le corps : buste, bras, jambes */

/** Maillot selon la tenue. taut : tension du tissu (0 : il suit chaque relief du corps, 1 : il passe tout droit de l'un à l'autre) ;
 *  span : ce qu'il ajoute au ventre en passant de la poitrine au cuissard (m) ; un maillot ample pend un peu plus bas. */
const TENSION = { skinsuit: { taut: 1, span: 0.008 }, skinsuit_tt: { taut: 1, span: 0.008 }, aero: { taut: 1, span: 0.008 },
  fitted: { taut: 0.75, span: 0.006 }, loose: { taut: 0.7, span: 0.016 }, casual: { taut: 0.7, span: 0.004 } };

// côté antérieur d'un segment de jambe (dans le plan sagittal) : la face du quadriceps, du tibia
const anterior = (dir) => V(0, dir.z, -dir.y).normalize();

function distSeg(x, y, z, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, px = x - a.x, py = y - a.y, pz = z - a.z;
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  const qx = px - bx * t, qy = py - by * t, qz = pz - bz * t;
  return Math.sqrt(qx * qx + qy * qy + qz * qz);
}

/** Le corps dans la pose J : groupes de formes (buste et tête, bras, jambes), champ de distance, et pour un point de la surface :
 *  son groupe, son os de départ, sa zone de tenue. */
function bodyModel(J, M, gear, detail, fingers) {
  const X = LAT, cloth = TENSION[gear.clothing] || TENSION.fitted;
  const T = makeTrunk(J, M, cloth.taut);
  const HF = headFrame(J, M);
  const hs = M.headS;
  /* --- buste, cou, tête --- */
  const tm = T.at(0.5);
  const suitK = /skinsuit/.test(gear.clothing || '') ? 0 : gear.clothing === 'casual' ? 0 : 1;
  const hemB = T.fH * T.L + 0.065, to = { s: 0, lx: 0, ld: 0, la: 0, u: 0 };
  /** Relief des trois poches dorsales garnies (m) : ravitaillement dans celles des côtés, le bas du dos reste d'un seul arc. */
  const pockets = (x, y, z) => {
    T.coord(x, y, z, to);
    if (to.ld < 0.02) return 0;
    const v = to.s - hemB, a = Math.abs(to.lx), e = ss(0.006, 0.035, v) * (1 - ss(0.1, 0.135, v));
    return e * (0.0085 * ss(0.034, 0.055, a) * (1 - ss(0.088, 0.112, a)) + 0.0028 * (1 - ss(0.02, 0.036, a)));
  };
  const trunkField = suitK ? (x, y, z) => { const d = T.d(x, y, z); return Math.abs(d) < 0.04 ? d - pockets(x, y, z) : d; } : T.d;
  const trunk = [{ d: trunkField, k: 0.001, cx: tm.x, cy: tm.y, cz: tm.z, R: T.L / 2 + 0.2 }];
  const pc = T.at(T.fH), pt = T.tangent(T.fH), pd = V(0, pt.z, -pt.y).normalize();      // bassin : centre, axe, dos
  for (const sx of [-1, 1]) {
    // fessiers : derrière et sous les hanches, posés sur l'arrière de la selle ; larges et peu saillants, dans la ligne du dos
    // (sur les photos de coureurs assis, le bas du dos descend vers la selle d'un seul arrondi)
    trunk.push(elp(ell(pc.clone().addScaledVector(X, sx * 0.064).addScaledVector(pt, 0.01), pt, X, M.glute + 0.002, 0.072, M.glute), 0.035));
    // trapèze et clavicule : du cou à la pointe de l'épaule
    const sh = J[sx < 0 ? 'shL' : 'shR'];
    const st = T.tangent(1), sd = V(0, st.z, -st.y).normalize();
    trunk.push(cone(J.neck.clone().addScaledVector(X, sx * 0.029).addScaledVector(st, -0.014), sh.clone().addScaledVector(sd, 0.022).addScaledVector(st, 0.012).addScaledVector(X, -sx * 0.004), 0.038, 0.045, 0.06));
    // devant, le maillot passe tout droit du col à la pointe de l'épaule, par-dessus le creux de la clavicule
    trunk.push(cone(J.neck.clone().addScaledVector(X, sx * 0.03).addScaledVector(sd, -0.03).addScaledVector(st, -0.035), sh.clone().addScaledVector(sd, -0.015).addScaledVector(X, -sx * 0.01), 0.045, 0.042, 0.06));
    // grand dorsal : de l'arrière de l'aisselle à la taille, il donne au dos sa forme en V ; omoplate, à plat : de profil, le dos reste d'un seul arc
    const ua = T.f(0.8), ub = T.f(0.42), at = (u, w, q) => { const t = T.tangent(u); return T.at(u).addScaledVector(X, sx * w).addScaledVector(V(0, t.z, -t.y).normalize(), q); };
    trunk.push(cone(at(ua, M.chestW + M.vee - 0.02, 0.012), at(ub, M.waistW - 0.034, 0.014), 0.043, 0.03, 0.05));
    trunk.push(elp(ell(at(T.f(0.8), 0.088, T.DD(ua) - 0.046), T.tangent(ua), X, 0.062, 0.08, 0.03), 0.03));
  }
  {
    // pectoraux, ou poitrine d'une coureuse, sous un maillot élastique : plus il est tendu, plus les deux côtés se fondent et s'aplatissent
    const front = (k, w, q) => { const u = T.f(k), t = T.tangent(u); return { t, c: T.at(u).addScaledVector(X, w).addScaledVector(V(0, t.z, -t.y).normalize(), q - T.DV(u)) }; };
    const mix = (a, b) => a + (b - a) * cloth.taut;
    for (const sx of [-1, 1]) {
      const p = M.f ? front(0.7, sx * mix(0.066, 0.05), mix(0.012, 0.022)) : front(0.76, sx * 0.07, mix(0.026, 0.034));
      if (M.f) trunk.push(elp(ell(p.c, p.t, X, mix(0.054, 0.07), mix(0.052, 0.066), mix(0.046, 0.036)), mix(0.04, 0.065)));
      else trunk.push(elp(ell(p.c, p.t, X, mix(0.072, 0.085), mix(0.065, 0.07), 0.03), mix(0.06, 0.07)));
    }
    // le tissu, tendu de la poitrine au ventre : il ne rentre pas dans le creux entre les deux
    const b = front(0.57, 0, 0.038 - cloth.span);
    trunk.push(elp(ell(b.c, b.t, X, 0.085, 0.15, 0.038), 0.06));
    // et du col à la poitrine : pas de creux sous la gorge
    const n = front(M.f ? 0.86 : 0.9, 0, 0.03);
    trunk.push(elp(ell(n.c, n.t, X, 0.07, 0.07, 0.03), 0.055));
  }
  const nHead = trunk.length;                                                               // à partir d'ici : cou et tête
  for (const p of headForms(HF, M, J, gear.face ? 'solid' : detail)) trunk.push(p);
  /* --- bras --- */
  const arms = [];
  for (const [s, sx] of [['L', -1], ['R', 1]]) {
    const sh = J['sh' + s], el = J['el' + s], wr = J['wr' + s], hd = J['hd' + s];
    const dU = el.clone().sub(sh).normalize(), LU = el.distanceTo(sh), dF = wr.clone().sub(el).normalize(), LF = wr.distanceTo(el);
    // côté du biceps : vers où l'avant-bras fléchit
    let bend = dF.clone().addScaledVector(dU, -dF.dot(dU));
    if (bend.lengthSq() < 1e-6) bend = V(0, 1, 0).addScaledVector(dU, -dU.y);
    bend.normalize();
    const L = armForms(sh, el, wr, sx, bend, M);
    // main sur sa prise
    const H = handFrame(wr, hd, J['hx' + s], sx), hf = handForms(H, J.grip, fingers);
    for (const p of hf.list) L.push(p);
    const bis = dU.clone().add(dF).normalize();
    arms.push({ list: L, joint: sh, k: 0.08, r0: 0.1, r1: 0.2, path: [sh, el, wr, hd], R: 0.09, s, sx, sh, el, wr, hd, H, dU, LU, dF, LF, bis, bend, fingers: hf.fingers, bones: [B['uarm' + s], B['farm' + s], B['hand' + s]], clav: B['clav' + s] });
  }
  /* --- jambes --- */
  const legs = [];
  for (const [s, sx] of [['L', -1], ['R', 1]]) {
    const hip = J['hip' + s], kn = J['kn' + s], an = J['an' + s], toe = J['toe' + s];
    const dT = kn.clone().sub(hip).normalize(), LT = kn.distanceTo(hip), dS = an.clone().sub(kn).normalize(), LS = an.distanceTo(kn);
    const aT = anterior(dT), aS = anterior(dS), out = V(sx, 0, 0);
    const r = M.thighR, c = M.calfR, L = [];
    L.push(cone(hip.clone().addScaledVector(dT, 0.06), kn, r * 0.97, 0.05, 0));
    L.push(elp(ell(hip.clone().lerp(kn, 0.42).addScaledVector(aT, 0.022).addScaledVector(out, 0.004), dT, X, r * 0.86, LT * 0.43, r * 0.72), 0.04));    // quadriceps
    L.push(elp(ell(hip.clone().lerp(kn, 0.46).addScaledVector(aT, -0.02), dT, X, r * 0.76, LT * 0.4, r * 0.62), 0.04));                              // ischio-jambiers
    L.push(elp(ell(hip.clone().lerp(kn, 0.24).addScaledVector(aT, -0.03), dT, X, r * 0.8, LT * 0.22, r * 0.66), 0.05));                              // haut des ischio-jambiers, adducteurs
    L.push(elp(ell(hip.clone().lerp(kn, 0.5).addScaledVector(out, 0.018).addScaledVector(aT, 0.008), dT, X, r * 0.56, LT * 0.36, r * 0.62), 0.04));   // vaste externe
    L.push(elp(ell(hip.clone().lerp(kn, 0.84).addScaledVector(aT, 0.014).addScaledVector(out, -0.021), dT, X, 0.036, 0.06, 0.036), 0.03));            // vaste interne
    // genou : condyles larges et plats ; tendon du quadriceps, rotule, tendon rotulien jusqu'au tibia (une ligne continue, pas une boule)
    const aK = aT.clone().add(aS).normalize(), pat = kn.clone().addScaledVector(aK, 0.025);
    L.push(ball(kn, 0.0465, 0.03));
    L.push(cone(kn.clone().addScaledVector(X, -0.017), kn.clone().addScaledVector(X, 0.017), 0.036, 0.036, 0.024));
    L.push(cone(hip.clone().lerp(kn, 0.7).addScaledVector(aT, 0.036), pat.clone().addScaledVector(dT, -0.02), 0.032, 0.0225, 0.03));
    L.push(elp(ell(pat, dT.clone().add(dS).normalize(), X, 0.0265, 0.031, 0.019), 0.016));
    L.push(cone(pat, kn.clone().addScaledVector(dS, 0.066).addScaledVector(aS, 0.027), 0.018, 0.0145, 0.022));
    L.push(cone(kn, an, c * 0.86, 0.031, 0.03));
    // mollet : le chef interne, plus gros et plus bas, et l'externe ; puis le tendon d'Achille
    if (detail) {
      L.push(elp(ell(kn.clone().lerp(an, 0.285).addScaledVector(aS, -0.024).addScaledVector(out, -0.013), dS, X, c * 0.66, LS * 0.27, c * 0.85), 0.03));
      L.push(elp(ell(kn.clone().lerp(an, 0.25).addScaledVector(aS, -0.022).addScaledVector(out, 0.017), dS, X, c * 0.6, LS * 0.24, c * 0.82), 0.022));
      L.push(cone(kn.clone().lerp(an, 0.66).addScaledVector(aS, -0.024), an.clone().addScaledVector(aS, -0.03), 0.0125, 0.0092, 0.022));
      for (const m of [-1, 1]) L.push(cone(kn.clone().addScaledVector(dT, -0.075).addScaledVector(aT, -0.034).addScaledVector(out, m * 0.024), kn.clone().addScaledVector(dS, 0.03).addScaledVector(aS, -0.026).addScaledVector(out, m * 0.03), 0.011, 0.009, 0.02));   // tendons du creux du genou
    } else L.push(elp(ell(kn.clone().lerp(an, 0.27).addScaledVector(aS, -0.024), dS, X, c * 0.93, LS * 0.27, c * 0.86), 0.035));   // mollet
    L.push(elp(ell(kn.clone().lerp(an, 0.3).addScaledVector(aS, 0.01).addScaledVector(out, 0.01), dS, X, 0.03, LS * 0.25, 0.03), 0.03));              // jambier
    for (const m of [-1, 1]) L.push(ball(an.clone().addScaledVector(out, m * 0.027), 0.017, 0.015));                                                  // malléoles
    // pied (dans la chaussure)
    const fw = toe.clone().sub(an).normalize(), up = V(0, fw.z, -fw.y).normalize();
    L.push(cone(an.clone().addScaledVector(up, -0.03).addScaledVector(fw, -0.03), an.clone().addScaledVector(fw, 0.17).addScaledVector(up, -0.045), 0.033, 0.026, 0.02));
    const bis = dT.clone().add(dS).normalize();
    legs.push({ list: L, joint: hip, k: 0.07, r0: 0.15, r1: 0.26, path: [hip, kn, an, toe], R: 0.12, s, sx, hip, kn, an, dT, aT, LT, dS, aS, LS, bis, bones: [B['thigh' + s], B['shin' + s], B['foot' + s]] });
  }
  const limbs = arms.concat(legs);
  for (const g of limbs) {
    const bb = new THREE.Box3().setFromPoints(g.path), c = bb.getCenter(V(0, 0, 0));
    g.cx = c.x; g.cy = c.y; g.cz = c.z; g.RR = bb.min.distanceTo(bb.max) / 2 + g.R;
  }
  const limbD = (g, x, y, z) => evalGroup(g.list, x, y, z);
  const trunkD = (x, y, z) => evalGroup(trunk, x, y, z);
  // plus proche du cou ou de la tête que du reste du buste
  const headish = (x, y, z) => {
    let dh = 1e9, db = 1e9;
    for (let i = 0; i < trunk.length; i++) { const d = trunk[i].d(x, y, z); if (i >= nHead) dh = Math.min(dh, d); else db = Math.min(db, d); }
    return dh < db;
  };
  // borne inférieure de la distance au membre : sa sphère englobante d'abord, puis ses segments
  const limbFar = (g, x, y, z, lim) => {
    const dx = x - g.cx, dy = y - g.cy, dz = z - g.cz, m0 = lim + g.RR;
    if (m0 > 0 && dx * dx + dy * dy + dz * dz > m0 * m0) return 1e9;
    let m = 1e9;
    for (let i = 0; i + 1 < g.path.length; i++) m = Math.min(m, distSeg(x, y, z, g.path[i], g.path[i + 1]));
    return m - g.R;
  };
  /** Champ du corps : le buste, puis chaque membre, fondu dans le buste seulement près de son articulation. */
  const sdf = (x, y, z) => {
    let d = trunkD(x, y, z);
    for (let i = 0; i < limbs.length; i++) {
      const g = limbs[i];
      if (limbFar(g, x, y, z, Math.max(d, 0) + 0.09) > Math.max(d, 0) + 0.09) continue;
      const dl = limbD(g, x, y, z);
      const jx = x - g.joint.x, jy = y - g.joint.y, jz = z - g.joint.z;
      const k = g.k * (1 - ss(g.r0, g.r1, Math.sqrt(jx * jx + jy * jy + jz * jz)));
      d = k > 1e-3 ? smin(d, dl, k) : Math.min(d, dl);
    }
    return d;
  };
  /* --- tenue --- */
  const cl = gear.clothing || 'fitted';
  const suit = cl === 'skinsuit' || cl === 'skinsuit_tt', long = cl === 'skinsuit_tt', loose = cl === 'loose' || cl === 'casual', trousers = !!gear.trousers;
  const sleeve = loose ? 0.6 : cl === 'aero' || suit ? 0.86 : 0.55;                        // manche : part du bras couverte
  const hemT = loose ? 0.82 : 0.68;                                                          // cuissard : part de la cuisse couverte
  const sockH = { short: 0.045, classic: 0.12, aero: 0.18 }[gear.socks || 'classic'] ?? 0.12;   // chaussette : m au-dessus de la cheville
  const gloves = gear.gloves !== false && gear.helmet !== 'none';
  // col montant : plan en travers du cou, un peu plus bas devant
  const nd = J.head.clone().sub(J.neck).normalize(), nv = V(0, nd.z, -nd.y).normalize().multiplyScalar(-1);
  const cn = nd.clone().addScaledVector(nv, 0.24).normalize(), col = J.neck.clone().addScaledVector(nd, 0.052);
  const tc = { s: 0, lx: 0, ld: 0, la: 0, u: 0 };
  const hemBack = T.fH * T.L + (loose ? 0.02 : 0.065), hemFront = T.fH * T.L + (loose ? 0.06 : HEM_FRONT);
  // jonction du maillot et du cuissard, plus haute devant ; combinaison : empiècement sombre du bassin, qui remonte en pointe sur les flancs
  const hemAt = (q) => hemFront + (hemBack - hemFront) * ss(-0.05, 0.05, q.ld) + (suit ? 0.075 * ss(0.05, 0.125, Math.abs(q.lx)) : 0);
  // m au-dessus de cette jonction ; le bord du maillot passe du buste au pli de l'aine sans marche : il s'arrête à mesure que l'on
  // s'éloigne du buste, sur la cuisse
  const overHem = (x, y, z) => { T.coord(x, y, z, tc); const s = tc.s - hemAt(tc); return s < -EDGE ? s : s - 1.6 * Math.max(0, trunkD(x, y, z) - 0.002); };
  const R = { a: 0, b: 0, s: 0 };
  const solid = (r) => { R.a = r; R.b = r; R.s = -1; return R; };
  const edge = (a, b, s) => { R.a = a; R.b = b; R.s = s; return R; };
  /** Zone de tenue d'un point de la surface : {a, b, s} — zone a, zone b au-delà du bord, s : distance au bord (m, + du côté de b). */
  function region(g, x, y, z) {
    if (g === 0) {
      const sc = (x - col.x) * cn.x + (y - col.y) * cn.y + (z - col.z) * cn.z;
      if (sc > -0.03) return edge(REGION.JERSEY, REGION.SKIN, sc);
      return edge(REGION.SHORTS, REGION.JERSEY, overHem(x, y, z));
    }
    if (g <= 2) {
      const A = arms[g - 1];
      const past = (x - A.el.x) * A.bis.x + (y - A.el.y) * A.bis.y + (z - A.el.z) * A.bis.z > 0;
      const f = A.H.f, tw = (x - A.wr.x) * f.x + (y - A.wr.y) * f.y + (z - A.wr.z) * f.z;
      // gant de route : il s'arrête au milieu de la première phalange (mains détaillées)
      if (past && tw > 0.05 && gloves && !long && A.fingers.length) return edge(REGION.GLOVE, REGION.SKIN, gloveEdge(A.fingers, x, y, z, fingers ? 0.02 : 0.027));
      if (past && tw > -0.03) return gloves ? edge(long ? REGION.JERSEY : REGION.SKIN, REGION.GLOVE, tw - 0.012) : long ? edge(REGION.JERSEY, REGION.SKIN, tw + 0.012) : solid(REGION.SKIN);
      if (past || long) return solid(long ? REGION.JERSEY : REGION.SKIN);
      const tu = (x - A.sh.x) * A.dU.x + (y - A.sh.y) * A.dU.y + (z - A.sh.z) * A.dU.z;
      return edge(REGION.JERSEY, REGION.SKIN, tu - sleeve * A.LU);
    }
    const G = legs[g - 3];
    const past = (x - G.kn.x) * G.bis.x + (y - G.kn.y) * G.bis.y + (z - G.kn.z) * G.bis.z > 0;
    if (trousers) return edge(REGION.SHORTS, REGION.SOCK, (x - G.an.x) * G.dS.x + (y - G.an.y) * G.dS.y + (z - G.an.z) * G.dS.z + 0.015);
    if (!past) {
      const tt = (x - G.hip.x) * G.dT.x + (y - G.hip.y) * G.dT.y + (z - G.hip.z) * G.dT.z;
      if (tt < 0.16) return edge(REGION.SHORTS, REGION.JERSEY, overHem(x, y, z));
      return edge(REGION.SHORTS, REGION.SKIN, tt - hemT * G.LT);
    }
    const ts = (x - G.kn.x) * G.dS.x + (y - G.kn.y) * G.dS.y + (z - G.kn.z) * G.dS.z;
    return edge(REGION.SKIN, REGION.SOCK, ts - (G.LS - sockH));
  }
  /** Coordonnées de matière d'un point de la surface, pour le shader (rider-shading.js), o = [a, b, c, code] :
   *  buste (0 ; 8 en combinaison, sans ourlet ni poches) : m au-dessus de l'ourlet du maillot, abscisse curviligne depuis la colonne, vers le dos ; tête (1) : côté, haut, avant
   *  (m, à l'échelle 1) ; bras (2), avant-bras (3) : m depuis l'ourlet (ou le coude), extérieur, biceps ; main (4) : avant, extérieur,
   *  dessus ; cuisse (5) : m depuis l'ourlet, extérieur, avant ; jambe (6) : m depuis le haut de la chaussette ; pied (7). */
  function matter(g, x, y, z, o) {
    if (g === 0) {
      if (headish(x, y, z)) { const [u, f] = HF.uf(y, z); o[0] = (x - HF.H.x) / hs; o[1] = u; o[2] = f; o[3] = 1; return; }
      T.coord(x, y, z, tc);
      const w = T.W(tc.u), r = tc.ld > 0 ? T.DD(tc.u) : T.DV(tc.u);
      o[0] = tc.s - hemAt(tc);
      // maillot ample : son ourlet est plus bas, pas son dessin ni ses inscriptions ; la différence se répartit entre les poches et la poitrine
      if (loose) o[0] -= (0.09 - 0.045 * ss(-0.05, 0.05, tc.ld)) * clamp((o[0] - 0.14) / 0.21, 0, 1);
      o[1] = Math.atan2(tc.lx / w, tc.ld / r) * Math.sqrt((w * w + r * r) / 2); o[2] = tc.ld; o[3] = suit ? 8 : 0;
      return;
    }
    if (g <= 2) {
      const A = arms[g - 1];
      const past = (x - A.el.x) * A.bis.x + (y - A.el.y) * A.bis.y + (z - A.el.z) * A.bis.z > 0;
      const p = past ? A.el : A.sh, d = past ? A.dF : A.dU, t = (x - p.x) * d.x + (y - p.y) * d.y + (z - p.z) * d.z;
      const h = A.H, dx = x - A.wr.x, dy = y - A.wr.y, dz = z - A.wr.z, tw = dx * h.f.x + dy * h.f.y + dz * h.f.z;
      if (past && tw > 0) { o[0] = tw; o[1] = dx * h.o.x + dy * h.o.y + dz * h.o.z; o[2] = dx * h.u.x + dy * h.u.y + dz * h.u.z; o[3] = 4; return; }
      o[0] = past ? t : t - sleeve * A.LU; o[1] = (x - p.x - d.x * t) * A.sx;
      o[2] = (x - p.x - d.x * t) * A.bend.x + (y - p.y - d.y * t) * A.bend.y + (z - p.z - d.z * t) * A.bend.z; o[3] = past ? 3 : 2;
      return;
    }
    const G = legs[g - 3];
    const past = (x - G.kn.x) * G.bis.x + (y - G.kn.y) * G.bis.y + (z - G.kn.z) * G.bis.z > 0;
    const p = past ? G.kn : G.hip, d = past ? G.dS : G.dT, a = past ? G.aS : G.aT, t = (x - p.x) * d.x + (y - p.y) * d.y + (z - p.z) * d.z;
    o[0] = past ? t - (G.LS - sockH) : t - hemT * G.LT; o[1] = (x - p.x - d.x * t) * G.sx; o[2] = (y - p.y) * a.y + (z - p.z) * a.z; o[3] = past ? (t > G.LS + 0.02 ? 7 : 6) : 5;
  }
  /** m au-delà de l'emmanchure : une ligne à 94 mm de l'axe du bras, lisse d'une maille à l'autre (la couture des manches d'équipe). */
  const armhole = (x, y, z) => { let m = 1; for (const A of arms) m = Math.min(m, distSeg(x, y, z, A.sh, A.el)); return m - 0.094; };
  /** Ampleur du tissu (0 : collé à la peau, 1 : libre, il frémit au vent) : bas du dos entre les épaules et les poches, flancs, manches. */
  function ease(g, x, y, z) {
    const k = suit || cl === 'aero' ? 0.12 : loose ? 1.6 : 0.6;
    if (g === 0) {
      T.coord(x, y, z, tc);
      const v = tc.s - hemBack;
      if (v < 0) return 0;
      const back = ss(0.1, 0.2, v) * (1 - ss(0.3, 0.42, v)) * ss(-0.03, 0.06, tc.ld), belly = ss(0.02, 0.1, v) * (1 - ss(0.2, 0.34, v)) * ss(0.02, 0.08, -tc.ld);
      return k * Math.max(back * 0.7, belly);
    }
    if (g <= 2) {
      const A = arms[g - 1], tu = (x - A.sh.x) * A.dU.x + (y - A.sh.y) * A.dU.y + (z - A.sh.z) * A.dU.z;
      return tu < sleeve * A.LU + 0.004 ? k * ss(0.03, sleeve * A.LU, tu) * 0.9 : 0;
    }
    return 0;
  }
  /** Groupe d'un point de la surface : 0 le buste et la tête, 1-2 les bras, 3-4 les jambes. */
  function groupOf(x, y, z) {
    let best = 0, bd = trunkD(x, y, z);
    for (let i = 0; i < limbs.length; i++) {
      const g = limbs[i];
      if (limbFar(g, x, y, z, bd + 0.02) > bd + 0.02) continue;
      const d = limbD(g, x, y, z);
      if (d < bd) { bd = d; best = i + 1; }
    }
    return best;
  }
  /** Os de départ d'un point de la surface (avant le lissage des poids). */
  function boneOf(g, x, y, z) {
    if (g === 0) {
      // cou et tête : ce qui est plus proche du cou ou de la tête que du reste du buste
      if (headish(x, y, z)) return ((x - J.neck.x) * nd.x + (y - J.neck.y) * nd.y + (z - J.neck.z) * nd.z) > 0.035 ? B.head : B.chest;
      T.coord(x, y, z, tc);
      if (tc.u < T.uc) return B.pelvis;
      // (devant, l'omoplate ne prend que le bord de la poitrine : le milieu du maillot et ses lettres restent avec le thorax)
      const A = arms[x < 0 ? 0 : 1], front = tc.ld < 0;
      return Math.hypot(x - A.sh.x, y - A.sh.y, z - A.sh.z) < (front ? GIRDLE * 0.8 : GIRDLE) && (!front || Math.abs(x - J.neck.x) > 0.13) ? A.clav : B.chest;
    }
    const G = limbs[g - 1], j = G.path;
    // le deltoïde est à l'épaule, pas au bras : il ne tourne que de moitié avec lui
    if (g <= 2 && (x - G.sh.x) * G.dU.x + (y - G.sh.y) * G.dU.y + (z - G.sh.z) * G.dU.z < 0.04) return G.clav;
    if (g >= 3) {
      // (l'arrière de la racine de la cuisse est à la cuisse : s'il restait avec le bassin, la cuisse qui s'ouvre, en danseuse, glisserait
      // dessous et creuserait un pli profond sous la fesse ; le raccord du fessier à la cuisse l'adoucit, voir buttock)
      // entrejambe : entre les racines des deux cuisses, la peau suit le bassin (chaque cuisse s'y raccorde de son côté) ; sinon,
      // quand une cuisse monte et l'autre descend, la surface entre elles s'étire
      if (Math.abs(x - J.pelvis.x) < 0.03 && y < J.pelvis.y - 0.04 && Math.abs(z - J.pelvis.z) < 0.16) return B.pelvis;
    }
    if ((x - j[1].x) * G.bis.x + (y - j[1].y) * G.bis.y + (z - j[1].z) * G.bis.z <= 0) return G.bones[0];
    const d2 = g <= 2 ? G.H.f : G.dS;
    return (x - j[2].x) * d2.x + (y - j[2].y) * d2.y + (z - j[2].z) * d2.z > (g <= 2 ? 0 : 0.012) ? G.bones[2] : G.bones[1];
  }
  /** Lissage supplémentaire des poids (0 à 1) : autour des hanches (raccord progressif du bassin à la cuisse) et au milieu du dos. */
  function wide(g, x, y, z) {
    let m = 0;
    for (const G of legs) m = Math.max(m, 1 - ss(0.13, 0.24, Math.hypot(x - G.hip.x, y - G.hip.y, z - G.hip.z)));
    if (g === 0) { T.coord(x, y, z, tc); m = Math.max(m, 1 - ss(0.1, 0.2, Math.abs(tc.s - T.uc * T.L))); }
    // épaule : thorax, omoplate et bras se partagent une large bande de peau
    if (g <= 2) for (const A of arms) m = Math.max(m, ss(tc.ld < 0 && g === 0 ? 0.1 : 0.06, tc.ld < 0 && g === 0 ? 0.16 : 0.13, Math.abs(x - J.neck.x)) * 0.8 * (1 - ss(0.12, 0.2, Math.hypot(x - A.sh.x, y - A.sh.y, z - A.sh.z))));
    // entrejambe et haut de l'intérieur des cuisses : le raccord de chaque cuisse au bassin y est large
    const cx = x - J.pelvis.x, cy = y - (J.pelvis.y - 0.15), cz = z - (J.pelvis.z + 0.05);
    m = Math.max(m, 1 - ss(0.07, 0.15, Math.sqrt(cx * cx + cy * cy + cz * cz)));
    return m;
  }
  /** Le fessier (0 à 1) : derrière la hanche et en arrière de la racine de la cuisse, jusqu'au haut des ischio-jambiers. Son raccord à
   *  la cuisse est plus court qu'ailleurs autour de la hanche : quand la hanche s'ouvre, le bas du fessier accompagne un peu la cuisse
   *  et le haut des ischio-jambiers un peu le bassin (fessier et cuisse d'une seule courbe, un pli fessier discret) sans que la fesse
   *  pivote vers l'arrière avec la cuisse (pas de bosse). */
  function buttock(g, x, y, z) {
    if (g !== 0) return 0;
    let m = 0;
    for (const G of legs) {
      const dx = x - G.hip.x, dy = y - G.hip.y, dz = z - G.hip.z, d2 = dx * dx + dy * dy + dz * dz;
      const t = dx * G.dT.x + dy * G.dT.y + dz * G.dT.z, a = dx * G.aT.x + dy * G.aT.y + dz * G.aT.z;
      const perp = Math.sqrt(Math.max(1e-6, d2 - t * t));
      m = Math.max(m, ss(0.1, 0.35, -a / perp) * (1 - ss(0, 0.06, t)) * (1 - ss(0.16, 0.24, Math.sqrt(d2))));
    }
    return m;
  }
  /** Demi-largeur (m) du raccord entre deux os au sommet (x, y, z) du groupe g. */
  function blend(g, x, y, z) {
    const b = buttock(g, x, y, z);
    return (0.034 + 0.058 * wide(g, x, y, z)) * (1 - b) + 0.075 * b;
  }
  // zones affinées du modèle vu de près : la tête et le cou (au-dessus d'un plan parallèle au col) et les deux mains (au-delà du poignet) sont
  // extraites à part, d'une grille plus fine ; > 0 dans la zone. Loin des articulations : elles suivent un seul os.
  const zones = [], collar = (x, y, z) => (x - col.x) * cn.x + (y - col.y) * cn.y + (z - col.z) * cn.z;
  // (le raccord de la tête passe 3 cm sous le col, dans le tissu uni : au bord du col, il l'entaillerait)
  zones.push({ key: 'head', center: HF.at(0, -0.03, 0.01), half: V(0.14, 0.19, 0.17), d: (x, y, z) => collar(x, y, z) + 0.032 });
  for (const A of arms) zones.push({ key: 'hand', center: A.H.at(0.008, 0.052, -0.022), half: V(0.09, 0.115, 0.115), d: (x, y, z) => (x - A.wr.x) * A.H.f.x + (y - A.wr.y) * A.H.f.y + (z - A.wr.z) * A.H.f.z });
  /** Surface cachée (le crâne sous le casque, le pied dans la chaussure) : elle n'est pas dessinée. */
  const hidden = (g, x, y, z) => {
    if (g === 0) { if (gear.helmet === 'none' || gear.helmet === 'tt') return false; const [u, f] = HF.uf(y, z); return u > helmetRim(f) + 0.024 && headish(x, y, z); }
    if (g < 3) return false;
    const G = legs[g - 3], fw = G.path[3].clone().sub(G.an).normalize();
    return (y - G.an.y) * fw.z - (z - G.an.z) * fw.y < -0.018 && (y - G.an.y) * fw.y + (z - G.an.z) * fw.z > -0.03;
  };
  return { sdf, region, groupOf, boneOf, blend, matter, armhole, ease, zones, hidden, HF, collar };
}

/* ---------------------------------------------------------------- extraction du maillage (surface nets) */

function surfaceNets(sdf, box, h, bandK) {
  const nx = Math.ceil((box.max.x - box.min.x) / h) + 1, ny = Math.ceil((box.max.y - box.min.y) / h) + 1, nz = Math.ceil((box.max.z - box.min.z) / h) + 1;
  const F = new Float32Array(nx * ny * nz);
  const ox = box.min.x, oy = box.min.y, oz = box.min.z;
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  // bande étroite : une grille 4 fois plus grossière d'abord ; le champ exact n'est calculé que près de la surface
  const S = 4, cx = Math.ceil((nx - 1) / S) + 1, cy = Math.ceil((ny - 1) / S) + 1, cz = Math.ceil((nz - 1) / S) + 1, H = h * S;
  const G = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) G[(k * cy + j) * cx + i] = sdf(ox + i * H, oy + j * H, oz + k * H);
  const band = H * (bandK || 1.9);
  for (let k = 0; k < nz; k++) {
    const fk = k / S, k0 = Math.min(cz - 2, Math.floor(fk)), tk = fk - k0;
    for (let j = 0; j < ny; j++) {
      const fj = j / S, j0 = Math.min(cy - 2, Math.floor(fj)), tj = fj - j0;
      for (let i = 0; i < nx; i++) {
        const fi = i / S, i0 = Math.min(cx - 2, Math.floor(fi)), ti = fi - i0;
        const g = (a, b, c) => G[((k0 + c) * cy + (j0 + b)) * cx + (i0 + a)];
        const v = (((g(0, 0, 0) * (1 - ti) + g(1, 0, 0) * ti) * (1 - tj) + (g(0, 1, 0) * (1 - ti) + g(1, 1, 0) * ti) * tj) * (1 - tk)
          + ((g(0, 0, 1) * (1 - ti) + g(1, 0, 1) * ti) * (1 - tj) + (g(0, 1, 1) * (1 - ti) + g(1, 1, 1) * ti) * tj) * tk);
        F[idx(i, j, k)] = Math.abs(v) < band ? sdf(ox + i * h, oy + j * h, oz + k * h) : v;
      }
    }
  }
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { v[c] = F[idx(i + C[c][0], j + C[c][1], k + C[c][2])]; if (v[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
    }
    vid[cidx(i, j, k)] = pos.length / 3;
    pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
  }
  const ind = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ind.push(a, c, b, a, d, c); else ind.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i + 1, j, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cidx(i, j - 1, k - 1)], vid[cidx(i, j, k - 1)], vid[cidx(i, j, k)], vid[cidx(i, j - 1, k)], a < 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j + 1, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cidx(i - 1, j, k - 1)], vid[cidx(i - 1, j, k)], vid[cidx(i, j, k)], vid[cidx(i, j, k - 1)], a < 0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j, k + 1)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cidx(i - 1, j - 1, k)], vid[cidx(i, j - 1, k)], vid[cidx(i, j, k)], vid[cidx(i - 1, j, k)], a < 0);
  }
  return { pos: new Float32Array(pos), index: ind };
}

/* ---------------------------------------------------------------- accessoires (casque, lunettes, chaussures, cheveux) */

function accessoryPrims(J, M, gear, HF, detail) {
  const P = [], X = LAT;
  const PART = { helmet: REGION.HELMET, lens: REGION.LENS, strap: REGION.STRAP, hair: REGION.HAIR, frame: REGION.FRAME };
  for (const a of headgear(HF, M, gear, detail)) P.push(Object.assign(a, { bone: B.head, region: PART[a.part], fine: a.part === 'helmet' ? 0.42 : a.thin ? 0.3 : 0.65 }));
  // chaussures : tige, pointe effilée, semelle rigide et plate ; couvre-chaussures qui montent sur la cheville
  const cover = gear.shoes === 'aero';
  for (const [s, ft] of [['L', B.footL], ['R', B.footR]]) {
    const an = J['an' + s], toe = J['toe' + s];
    const fw = toe.clone().sub(an).normalize(), up = V(0, fw.z, -fw.y).normalize();
    const pt = (f, u) => an.clone().addScaledVector(fw, f).addScaledVector(up, u);
    const heel = pt(-0.041, -0.042), tip = pt(0.186, -0.058), in0 = pt(-0.006, -0.02), in1 = pt(0.082, -0.036), ball0 = pt(0.115, -0.056), top = pt(-0.01, cover ? 0.075 : 0.02);
    const sole = FOOT.up - 0.012;                                    // de la cheville au-dessous de la semelle
    const shape = (x, y, z) => {
      const wx = an.x + (x - an.x) * 0.8;                              // plus large que haute
      let d = smin(sdRoundCone(wx, y, z, heel, tip, 0.0315, 0.0215), sdRoundCone(wx, y, z, in0, in1, 0.033, 0.029), 0.022);
      d = smin(d, sdRoundCone(wx, y, z, ball0, tip, 0.0335, 0.0205), 0.018);          // avant-pied, plus large
      if (cover) d = smin(d, sdRoundCone(wx, y, z, in0, top, 0.037, 0.037), 0.02);
      return d;
    };
    const uOf = (x, y, z) => (x - an.x) * up.x + (y - an.y) * up.y + (z - an.z) * up.z;
    P.push({ bone: ft, region: REGION.SHOE, d: (x, y, z) => { const u = uOf(x, y, z); return Math.max(shape(x, y, z), -(u + sole - 0.007), u - (cover ? 0.07 : -0.004)); } });
    P.push({ bone: ft, region: REGION.SOLE, d: (x, y, z) => { const u = uOf(x, y, z); return Math.max(shape(x, y, z) - 0.002, Math.abs(u + sole - 0.002) - 0.006); } });
  }
  if (detail && gear.shoes !== 'flat' && !cover) for (const [s, ft, sx] of [['L', B.footL, -1], ['R', B.footR, 1]]) {
    // molettes de serrage sur le côté du cou-de-pied
    const an = J['an' + s], toe = J['toe' + s], fw = toe.clone().sub(an).normalize(), up = V(0, fw.z, -fw.y).normalize();
    for (const f of gear.shoes === 'mtb' ? [0.05] : [0.04, 0.095]) {
      const n = up.clone().multiplyScalar(0.75).addScaledVector(X, sx * 0.66).normalize();
      const c = an.clone().addScaledVector(fw, f).addScaledVector(up, -0.004 - f * 0.13).addScaledVector(X, sx * 0.027);
      const E = ell(c, n, fw, 0.0095, 0.0055, 0.0095);
      P.push({ bone: ft, region: REGION.DIAL, thin: true, fine: 0.3, d: (x, y, z) => sdEll(x, y, z, E) });
    }
  }
  // cheveux : queue de cheval sous le casque (au loin ; de près, des mèches : hair.js)
  if (M.f && !detail && gear.helmet !== 'none') { const a = HF.at(0, -0.035, -0.098), b = HF.at(0, -0.17, -0.165); P.push({ bone: B.head, region: REGION.HAIR, fine: 0.65, d: (x, y, z) => sdRoundCone(x, y, z, a, b, 0.03, 0.018) }); }
  return P;
}

/* ---------------------------------------------------------------- assemblage */

/** Poids des os le long de la surface. Chaque sommet a un os de départ (label) ; pour chaque os, on mesure la distance le long de la
 *  surface (arêtes du maillage) depuis sa partie du corps, jusqu'à radius[v] au plus : l'os garde un poids qui décroît avec cette
 *  distance (1 sur sa partie, 0 à radius[v]). De part et d'autre d'une articulation, les deux os se partagent le sommet ; à l'entrejambe,
 *  le bassin et les deux cuisses. W : nv × NB poids (non normalisés). */
function surfaceWeights(label, radius, nv, start, nbr, pos, rmax) {
  const W = new Float32Array(nv * NB), dist = new Float32Array(nv), queue = new Int32Array(nv), inq = new Uint8Array(nv);
  for (let b = 0; b < NB; b++) {
    // départ : les sommets de l'os qui touchent un autre os
    let head = 0, tail = 0, count = 0, any = false;
    for (let v = 0; v < nv; v++) {
      if (label[v] !== b) { dist[v] = Infinity; continue; }
      dist[v] = 0; any = true; W[v * NB + b] = 1;
      for (let k = start[v]; k < start[v + 1]; k++) if (label[nbr[k]] !== b) { queue[tail] = v; tail = (tail + 1) % nv; count++; inq[v] = 1; break; }
    }
    if (!any) continue;
    while (count > 0) {
      const v = queue[head]; head = (head + 1) % nv; count--; inq[v] = 0;
      const dv = dist[v], vx = pos[v * 3], vy = pos[v * 3 + 1], vz = pos[v * 3 + 2];
      for (let k = start[v]; k < start[v + 1]; k++) {
        const n = nbr[k];
        if (label[n] === b) continue;
        const ex = pos[n * 3] - vx, ey = pos[n * 3 + 1] - vy, ez = pos[n * 3 + 2] - vz, d = dv + Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d < dist[n] && d < rmax) { dist[n] = d; if (!inq[n]) { queue[tail] = n; tail = (tail + 1) % nv; count++; inq[n] = 1; } }
      }
    }
    for (let v = 0; v < nv; v++) {
      const d = dist[v];
      if (d > 0 && d < radius[v]) { const t = d / radius[v]; W[v * NB + b] = 1 - t * t * (3 - 2 * t); }
    }
  }
  return W;
}

/** Extrait un champ en maillage, sans les triangles que `drop(x, y, z)` écarte (ceux dont les trois sommets sont écartés), et ne garde
 *  que les sommets utiles. */
function extract(sdf, box, h, drop, bandK) {
  const { pos, index } = surfaceNets(sdf, box, h, bandK);
  if (!drop) return { pos, index };
  const n = pos.length / 3, out = new Uint8Array(n), map = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) out[i] = drop(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) ? 1 : 0;
  const keep = [], p2 = [];
  const use = (v) => { if (map[v] < 0) { map[v] = p2.length / 3; p2.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } return map[v]; };
  for (let k = 0; k < index.length; k += 3) if (!(out[index[k]] && out[index[k + 1]] && out[index[k + 2]])) keep.push(use(index[k]), use(index[k + 1]), use(index[k + 2]));
  return { pos: new Float32Array(p2), index: keep };
}

/**
 * Corps + accessoires dans la pose de référence : BufferGeometry avec position, normal, skinIndex (4 os), skinWeight, aRegW (poids
 * des zones de la tenue : maillot, cuissard, peau, chaussette ou gant), aRef (position de référence, pour les motifs du maillot, et
 * zone en w), aLoc (coordonnées de matière, voir matter), aFx (occlusion ambiante précalculée, courbure, mâchoire — sur le buste et la manche, distance à l'emmanchure —, ampleur du tissu).
 * h : pas de la grille (m) ; 0,036 pour le modèle lointain. fine : {head, hand} (pas des zones affinées, m) pour le modèle vu de près :
 * visage, doigts et casque détaillés, surfaces cachées retirées. net : pas de la grille du corps seul, quand il sera allégé ensuite
 * (js/figures.js) ; au-delà de 2 cm, un avant-bras, à peine plus large que deux mailles, en sort pincé.
 */
export function buildBody(J, gear, h, fine, net = h) {
  const M = morphology(gear.sex);
  const body = bodyModel(J, M, gear, !!fine, !!fine && fine.hand < 0.015);   // doigts séparés : seulement si la maille peut les suivre
  const acc = accessoryPrims(J, M, gear, body.HF, !!fine);
  // boîte : autour des articulations (le coureur sur son vélo, le spectateur debout, bras levés)
  const box = new THREE.Box3();
  for (const k in J) if (J[k] && J[k].isVector3 && k !== 'latP' && k !== 'hxL' && k !== 'hxR') box.expandByPoint(J[k]);
  box.expandByScalar(0.24);
  const parts = [];
  // gear.face (paliers légers, et modèles éloignés sur PC) : la tête a sa propre maille ; celle du corps s'arrête à son bord
  const face = gear.face ? (x, y, z) => { const [u, f] = body.HF.uf(y, z); return inFace((x - J.head.x) / body.HF.hs, u, f, gear.helmet === 'none' || !gear.solid); } : null;
  if (!fine) {
    const { pos, index } = extract(body.sdf, box, net, face);
    parts.push({ pos, index, sdf: body.sdf, body: true, h });
  } else {
    const Z = body.zones, hid = (x, y, z) => (face && face(x, y, z)) || body.hidden(body.groupOf(x, y, z), x, y, z);
    // la grande maille s'arrête au poignet, avant le pouce qu'elle rendrait en pointes ; le raccord de la main est sous le bord du gant
    for (const q of Z) if (q.key === 'hand') { q.cut = Math.max(0.01, 0.05 - h); q.from = Math.min(0.016, q.cut - 0.008); } else { q.cut = 0; q.from = -h * 1.2; }
    const zd = (x, y, z) => { let m = -1; for (const q of Z) if (Math.abs(x - q.center.x) < q.half.x && Math.abs(y - q.center.y) < q.half.y && Math.abs(z - q.center.z) < q.half.z) m = Math.max(m, q.d(x, y, z) - q.cut); return m; };
    parts.push(Object.assign(extract(body.sdf, box, net, (x, y, z) => zd(x, y, z) > 0 || hid(x, y, z)), { sdf: body.sdf, body: true, h }));
    // les deux surfaces se recouvrent d'une maille : même champ, mêmes normales, le raccord ne se voit pas
    for (const q of Z) {
      const hq = fine[q.key], b = new THREE.Box3(q.center.clone().sub(q.half), q.center.clone().add(q.half));
      parts.push(Object.assign(extract(body.sdf, b, hq, (x, y, z) => q.d(x, y, z) < q.from || hid(x, y, z), 2.2), { sdf: body.sdf, body: true, h: hq }));
    }
    if (!face && (gear.glasses === 'none' || !gear.glasses) && gear.helmet !== 'tt') for (const sx of [-1, 1]) {
      const e = eyeMesh(body.HF, sx);
      parts.push({ pos: e.pos, nor: e.nor, loc: e.loc, index: e.index, regionFixed: REGION.EYE, boneFixed: B.head, h: 0.002 });
    }
  }
  if (face) {
    parts.push(Object.assign(faceMesh(body.HF, body.sdf, h > 0.03 && !fine ? 1 : 0, J.neck, M.neckR + 0.01), { sdf: body.sdf, body: true, h: 0.005, keep: true }));
    if (gear.helmet !== 'none' && gear.helmet !== 'tt') parts.push(Object.assign(hairMesh(body.HF, body.sdf), { regionFixed: REGION.HAIR, boneFixed: B.head, h: 0.002, keep: true }));
    if ((gear.glasses === 'none' || !gear.glasses || gear.mixed || gear.helmet === 'none') && gear.helmet !== 'tt') for (const sx of [-1, 1]) {
      const e = eyeMesh(body.HF, sx, fine ? 8 : 5, 1.1); if (gear.mixed) for (let i = 3; i < e.loc.length; i += 4) e.loc[i] = 21;
      parts.push(Object.assign(e, { regionFixed: REGION.EYE, boneFixed: B.head, h: 0.002, keep: true }));
    }
  }
  for (const a of acc) {
    if (a.mesh) { parts.push(Object.assign(a.mesh, { regionFixed: a.region, boneFixed: a.bone, h: 0.002, keep: true })); continue; }
    if (a.shell) { parts.push(Object.assign(helmetMesh(body.HF, a.shell, ...(FACETS ? FACETS.helmet : [fine ? 40 : 20, fine ? 9 : 4])), { regionFixed: a.region, boneFixed: a.bone, h: 0.002 })); continue; }
    if (a.thin && h > 0.02) continue;                  // au loin, ni verres ni jugulaire
    const ah = a.grid ? a.grid : fine ? Math.max(0.0021, (a.region === REGION.HELMET ? Math.min(0.0066, fine.head * 1.25) : a.region === REGION.DIAL ? 0.0034 : a.region === REGION.LENS ? Math.min(0.0038, fine.head * 0.8) : a.thin ? fine.head * 0.8 : h * (a.fine || 0.6))) : a.thin ? Math.max(0.0028, h * 0.3) : Math.min(0.02, Math.max(0.006, h * 0.65));
    // boîte serrée autour de l'accessoire : on la cherche sur une grille grossière, près de son os (tête ou pied)
    const o = a.bone === B.head ? J.head : J[a.bone === B.footL ? 'anL' : 'anR'];
    const bb = tightBox(a.d, new THREE.Box3(o.clone().addScalar(-0.34), o.clone().addScalar(0.34)).intersect(box), a.region === REGION.DIAL ? 0.008 : 0.02);
    if (!bb) continue;
    const { pos, index } = extract(a.d, bb, ah, fine ? a.cull : null, 2.9);
    parts.push({ pos, index, regionFixed: a.region, boneFixed: a.bone, sdf: a.d, h: ah, inner: fine ? a.inner : null });
  }
  // fusion, normales par le gradient du champ, os et poids
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.pos.length / 3; ni += p.index.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), reg = new Float32Array(nv), regW = new Float32Array(nv * 4);
  const loc = new Float32Array(nv * 4), fx = new Float32Array(nv * 4), lo = [0, 0, 0, 0];
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  const skins = [];
  const keep = new Uint8Array(nv), helm = fine || face ? acc.filter((a) => a.region === REGION.HELMET && a.d).map((a) => a.d) : [], H = J.head, HF = body.HF;
  const SLOT = { [REGION.JERSEY]: 0, [REGION.SHORTS]: 1, [REGION.SKIN]: 2, [REGION.SOCK]: 3, [REGION.GLOVE]: 3 };
  for (const p of parts) {
    const n = p.pos.length / 3; if (p.keep) keep.fill(1, vo, vo + n);
    const e = p.regionFixed === REGION.LENS ? 0.0006 : p.h * 0.5;
    const label = p.body ? new Uint8Array(n) : null, radius = p.body ? new Float32Array(n) : null;
    for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2], o = (vo + i) * 3, q = (vo + i) * 4;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      fx[q] = 1;
      if (p.nor) { for (let k = 0; k < 3; k++) nor[o + k] = p.nor[o - vo * 3 + k]; si[q] = p.boneFixed; sw[q] = 1; reg[vo + i] = p.regionFixed; for (let k = 0; k < 4; k++) loc[q + k] = p.loc[i * 4 + k]; continue; }
      const f = p.sdf;
      const x1 = f(x + e, y, z), x0 = f(x - e, y, z), y1 = f(x, y + e, z), y0 = f(x, y - e, z), z1 = f(x, y, z + e), z0 = f(x, y, z - e);
      const gx = x1 - x0, gy = y1 - y0, gz = z1 - z0, l = Math.hypot(gx, gy, gz) || 1;
      nor[o] = gx / l; nor[o + 1] = gy / l; nor[o + 2] = gz / l;
      if (p.body) {
        const g = body.groupOf(x, y, z);
        label[i] = body.boneOf(g, x, y, z);
        radius[i] = body.blend(g, x, y, z);                       // demi-largeur du raccord entre deux os
        // zone de la tenue : les deux poids varient en ligne droite avec la distance au bord, sur plusieurs mailles ; leur écart
        // donne cette distance, exacte au pixel : le bord est net et lisse quelle que soit la maille
        const R = body.region(g, x, y, z), s = clamp(R.s / (2 * EDGE), -0.5, 0.5);
        reg[vo + i] = s > 0 ? R.b : R.a;
        regW[q + SLOT[R.a]] += 0.5 - s;
        regW[q + SLOT[R.b]] += 0.5 + s;
        body.matter(g, x, y, z, lo);
        for (let k = 0; k < 4; k++) loc[q + k] = lo[k];
        if (h < 0.03 || p.keep) {
          // occlusion précalculée : le champ de distance le long de la normale (aisselles, entrejambe, sous le menton et le casque)
          let ao = 0;
          const near = helm.length && (x - H.x) ** 2 + (y - H.y) ** 2 + (z - H.z) ** 2 < 0.05;
          for (const [t, w] of [[0.012, 0.3], [0.03, 0.3], [0.06, 0.25], [0.11, 0.15]]) {
            const px = x + nor[o] * t, py = y + nor[o + 1] * t, pz = z + nor[o + 2] * t;
            let d = f(px, py, pz);
            if (near) for (const hd of helm) d = Math.min(d, Math.max(0, hd(px, py, pz)));
            ao += w * clamp(1 - d / t, 0, 1);
          }
          fx[q] = 1 - 0.85 * ao;
          // courbure moyenne (1/m) : la lumière traverse davantage la peau là où elle est fine et bombée (nez, doigts, oreilles)
          fx[q + 1] = clamp((x1 + x0 + y1 + y0 + z1 + z0 - 6 * f(x, y, z)) / (e * e) / 2 / 90, 0, 1);
        }
        if (lo[3] === 1) {
          // mâchoire : ce qui descend quand la bouche s'ouvre (sous la ligne des lèvres, en avant de l'oreille). Rien au bord du col : il ne
          // suit pas la bouche, sinon il se déchire sous le menton
          fx[q + 2] = ss(-0.0698, -0.0726, lo[1]) * ss(-0.035, 0.03, lo[2]) * ss(0.004, 0.034, body.collar(x, y, z));
        } else if (g <= 2 && lo[3] !== 3 && lo[3] !== 4) fx[q + 2] = body.armhole(x, y, z);
        fx[q + 3] = body.ease(g, x, y, z);
      } else {
        si[q] = p.boneFixed; sw[q] = 1;
        reg[vo + i] = p.regionFixed;
        if (p.boneFixed === B.head) { const [u, w] = HF.uf(y, z); loc[q] = (x - H.x) / HF.hs; loc[q + 1] = u; loc[q + 2] = w; loc[q + 3] = 10 + (p.inner ? p.inner(x, y, z) : 0); }
        else {
          const s = p.boneFixed === B.footL ? 'L' : 'R', an = J['an' + s], fw = J['toe' + s].clone().sub(an).normalize();
          loc[q] = (y - an.y) * fw.y + (z - an.z) * fw.z; loc[q + 1] = (y - an.y) * fw.z - (z - an.z) * fw.y; loc[q + 2] = (x - an.x) * (s === 'L' ? -1 : 1); loc[q + 3] = 12;
        }
      }
    }
    if (p.body) { p.label = label; p.radius = radius; skins.push(p); p.first = vo; }
    // chaque triangle tourne sa face vers l'extérieur (la normale du champ, d'après ses trois sommets)
    for (let k = 0; k < p.index.length; k += 3) {
      let a = p.index[k], b = p.index[k + 1], c = p.index[k + 2];
      const Q = p.pos, oa = (vo + a) * 3;
      const ux = Q[b * 3] - Q[a * 3], uy = Q[b * 3 + 1] - Q[a * 3 + 1], uz = Q[b * 3 + 2] - Q[a * 3 + 2];
      const wx = Q[c * 3] - Q[a * 3], wy = Q[c * 3 + 1] - Q[a * 3 + 1], wz = Q[c * 3 + 2] - Q[a * 3 + 2];
      const fx1 = uy * wz - uz * wy, fy1 = uz * wx - ux * wz, fz1 = ux * wy - uy * wx;
      let gx = nor[oa], gy = nor[oa + 1], gz = nor[oa + 2];
      for (const v of [b, c]) { const q = (vo + v) * 3; gx += nor[q]; gy += nor[q + 1]; gz += nor[q + 2]; }
      if (fx1 * gx + fy1 * gy + fz1 * gz < 0) { const t = b; b = c; c = t; }
      index[io + k] = a + vo; index[io + k + 1] = b + vo; index[io + k + 2] = c + vo;
    }
    vo += n; io += p.index.length;
  }
  skinPart(joinParts(skins, h), skins[0].first, si, sw, J);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  // position de référence (motifs du maillot) et zone (w) dans un seul attribut : on reste sous les 16 attributs du WebGL
  const ref = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) { ref[i * 4] = pos[i * 3]; ref[i * 4 + 1] = pos[i * 3 + 1]; ref[i * 4 + 2] = pos[i * 3 + 2]; ref[i * 4 + 3] = reg[i]; }
  g.setAttribute('aRegW', new THREE.BufferAttribute(regW, 4));
  g.setAttribute('aRef', new THREE.BufferAttribute(ref, 4));
  g.setAttribute('aLoc', new THREE.BufferAttribute(loc, 4));
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.userData.keep = keep;                                 // visage, lunettes, cheveux : déjà au juste nombre de triangles (js/simplify.js les laisse)
  return g;
}

/** Réunit les morceaux du corps (tronc et membres, tête et mains plus fines) en un seul graphe : chaque sommet d'un morceau fin est lié
 *  au sommet le plus proche du grand maillage qu'il recouvre. Les poids des os sont alors les mêmes de part et d'autre d'un raccord. */
function joinParts(parts, h) {
  if (parts.length === 1) return parts[0];
  let n = 0, ni = 0;
  for (const p of parts) { n += p.pos.length / 3; ni += p.index.length; }
  const pos = new Float32Array(n * 3), index = new Uint32Array(ni), label = new Uint8Array(n), radius = new Float32Array(n), links = [];
  let v = 0, k = 0;
  for (const p of parts) { pos.set(p.pos, v * 3); label.set(p.label, v); radius.set(p.radius, v); for (let q = 0; q < p.index.length; q++) index[k++] = p.index[q] + v; v += p.pos.length / 3; }
  const grid = new Map(), n0 = parts[0].pos.length / 3, key = (x, y, z) => (Math.floor(x / h) + 512) * 1048576 + (Math.floor(y / h) + 512) * 1024 + Math.floor(z / h) + 512;
  for (let i = 0; i < n0; i++) { const c = key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); const L = grid.get(c); if (L) L.push(i); else grid.set(c, [i]); }
  for (let i = n0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let best = -1, bd = h * h;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const q of grid.get(key(x + a * h, y + b * h, z + c * h)) || []) {
      const d = (pos[q * 3] - x) ** 2 + (pos[q * 3 + 1] - y) ** 2 + (pos[q * 3 + 2] - z) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    if (best >= 0) links.push(i, best);
  }
  return { pos, index, label, radius, links };
}

/** Os et poids des sommets du corps (p : maillage, `label` et `radius` par sommet ; vo : rang de son premier sommet dans si et sw). */
function skinPart(p, vo, si, sw, J) {
  const n = p.pos.length / 3, { label, radius } = p, links = p.links || [];
  // voisins de chaque sommet (arêtes des triangles), puis poids des os : raccords plus larges aux hanches et au milieu du dos
  const deg = new Uint32Array(n + 1);
  for (let k = 0; k < p.index.length; k += 3) for (let c = 0; c < 3; c++) deg[p.index[k + c] + 1] += 2;
  for (const v of links) deg[v + 1]++;
  for (let v = 0; v < n; v++) deg[v + 1] += deg[v];
  const fill = deg.slice(0, n), nbr = new Uint32Array(deg[n]);
  for (let k = 0; k < p.index.length; k += 3) for (let c = 0; c < 3; c++) {
    const a = p.index[k + c], b = p.index[k + (c + 1) % 3], d = p.index[k + (c + 2) % 3];
    nbr[fill[a]++] = b; nbr[fill[a]++] = d;
  }
  for (let k = 0; k < links.length; k += 2) { const a = links[k], b = links[k + 1]; nbr[fill[a]++] = b; nbr[fill[b]++] = a; }
  const W = surfaceWeights(label, radius, n, deg, nbr, p.pos, 0.1);
  // chaque jambe ne tire que son côté du corps : à l'entrejambe, la cuisse opposée (proche par la surface) n'a pas d'influence ;
  // sinon, quand une cuisse descend et l'autre monte (en danseuse), la surface se déchire entre elles
  for (let v = 0; v < n; v++) {
    const x = p.pos[v * 3], o = v * NB;
    const kL = ss(-0.03, 0.03, -x), kR = ss(-0.03, 0.03, x);
    for (const b of LEG_L) W[o + b] *= kL;
    for (const b of LEG_R) W[o + b] *= kR;
    let sum = 0;
    for (let b = 0; b < NB; b++) sum += W[o + b];
    if (sum < 1e-6) W[o + B.pelvis] = 1;
    // du cou à l'épaule, la peau suit peu à peu le trapèze : sinon, bras levés, l'épaule monte seule et le haut du buste fait un dôme
    // autour du cou, avec un pli de chaque côté
    const s = x < J.neck.x ? 'L' : 'R', y = p.pos[v * 3 + 1], z = p.pos[v * 3 + 2], near = 1 - ss(0.07, 0.13, distSeg(x, y, z, J.neck, J['sh' + s]));
    if (near > 0) {
      const a = Math.abs(x - J.neck.x), ci = o + B.chest, ki = o + B['clav' + s], all = W[ci] + W[ki], up = all * clamp((a - 0.06) / 0.16, 0, 1), k = Math.min(W[ki], up * ss(0.14, 0.21, a));
      W[o + B['trap' + s]] = (up - k) * near; W[ci] += (all - up - W[ci]) * near; W[ki] += (k - W[ki]) * near;
    }
  }
  // les quatre os les plus présents
  const order = new Array(NB);
  for (let i = 0; i < n; i++) {
    for (let b = 0; b < NB; b++) order[b] = b;
    order.sort((a, b) => W[i * NB + b] - W[i * NB + a]);
    let s = 0;
    for (let k = 0; k < 4; k++) s += W[i * NB + order[k]];
    const q = (vo + i) * 4;
    for (let k = 0; k < 4; k++) { si[q + k] = order[k]; sw[q + k] = s > 0 ? W[i * NB + order[k]] / s : k === 0 ? 1 : 0; }
  }
}

function tightBox(f, box, h) {
  const bb = new THREE.Box3();
  let any = false;
  for (let x = box.min.x; x <= box.max.x; x += h) for (let y = box.min.y; y <= box.max.y; y += h) for (let z = box.min.z; z <= box.max.z; z += h) {
    if (f(x, y, z) < h) { bb.expandByPoint(V(x, y, z)); any = true; }
  }
  if (!any) return null;
  bb.expandByScalar(h * 1.5);
  return bb;
}

/** Inverse des repères de référence des os (pour la texture des os). */
export function restInverse(J) {
  const inv = boneEnds(J).map(([a, b, lat]) => boneFrame(a, b, lat, new THREE.Matrix4()).invert());
  inv.arms = ['L', 'R'].map((s) => {
    const u = J['el' + s].clone().sub(J['sh' + s]).normalize(), f = J['wr' + s].clone().sub(J['el' + s]).normalize();
    return { sh: J['sh' + s].clone(), el: J['el' + s].clone(), u, f, bend: f.clone().addScaledVector(u, -f.dot(u)).normalize() };
  });
  return inv;
}

const _qc = new THREE.Quaternion(), _qu = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qs = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
const turnOf = (m, q) => q.setFromRotationMatrix(m);
/** Déplacement de la peau : tourne de q et amène p0 (repos) en p. */
const about = (q, p0, p, out) => { _a.copy(p0).applyQuaternion(q); return out.makeRotationFromQuaternion(q).setPosition(p.x - _a.x, p.y - _a.y, p.z - _a.z); };
/** Un angle près du demi-tour n'a plus de sens : on y renonce en douceur. */
const sane = (a) => a * (1 - ss(2.2, 3, Math.abs(a)));

/**
 * Peau de l'épaule et du bras i, sans torsion parasite : le bras va de sa direction de repos (portée par le thorax) à la nouvelle par le plus court
 * chemin, puis tourne sur lui-même pour présenter le biceps du côté où le coude plie ; l'avant-bras suit, et prend la moitié du tour de la main ;
 * l'omoplate et le deltoïde tournent de la moitié du chemin du thorax au bras. chest, hand : déplacements du thorax et de la main ; out :
 * {clav, trap, uarm, farm} (matrices) ; le trapèze monte avec l'épaule sans pivoter comme l'omoplate. R : restInverse().arms[i].
 */
export function armSkin(J, i, R, chest, hand, out) {
  const s = i ? 'R' : 'L', sh = J['sh' + s], el = J['el' + s];
  _u.copy(el).sub(sh).normalize(); _f.copy(J['wr' + s]).sub(el).normalize();
  turnOf(chest, _qc);
  _qu.setFromUnitVectors(_b.copy(R.u).applyQuaternion(_qc), _u).multiply(_qc);
  about(_qs.copy(_qc).slerp(_qu, 0.5), R.sh, sh, out.clav);
  about(_qc, R.sh, sh, out.trap);
  _b.copy(R.bend).applyQuaternion(_qu); _c.copy(_f).addScaledVector(_u, -_f.dot(_u));
  const bent = _c.length();
  if (bent > 1e-4) { _c.divideScalar(bent); const a = Math.atan2(_a.crossVectors(_b, _c).dot(_u), _b.dot(_c)); _qu.premultiply(_qs.setFromAxisAngle(_u, 0.6 * sane(a) * ss(0.1, 0.5, bent))); }
  about(_qu, R.sh, sh, out.uarm);
  _qf.setFromUnitVectors(_b.copy(R.f).applyQuaternion(_qu), _f).multiply(_qu);
  turnOf(hand, _qh).multiply(_qs.copy(_qf).invert());
  let t = 2 * Math.atan2(_qh.x * _f.x + _qh.y * _f.y + _qh.z * _f.z, _qh.w);
  if (t > Math.PI) t -= 2 * Math.PI; else if (t < -Math.PI) t += 2 * Math.PI;
  _qf.premultiply(_qs.setFromAxisAngle(_f, 0.5 * sane(t)));
  about(_qf, R.el, el, out.farm);
  return out;
}
