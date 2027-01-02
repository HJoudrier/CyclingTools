/* Virtual Ride 3D Réaliste — le public au bord de la route : hommes et femmes, en short ou en pantalon, qui attendent, applaudissent,
   lèvent les bras, crient, agitent un drapeau ou une cloche, filment, sautent. Seize poses animées (une ligne chacune dans la texture des
   os), calculées une fois par image pour tout le public : chaque spectateur suit l'une d'elles, tiré de son rang (déterministe). Mêmes
   maillages et même matériau que les coureurs (riders.js), quatre niveaux de détail ; seuls ceux qui sont dans le champ sont dessinés, et leur
   ombre ne va que dans les cascades où elle peut se voir (js/shadows.js). */
import * as THREE from 'three';
import { restInverse, boneEnds, boneFrame, armSkin, B, BONES } from './body.js';
import { crowdRecipes, standing, LIGHT_BODY } from './figures.js';
import { take } from './figure-store.js';
import { Flags } from './cloth.js';
import { V, clamp } from './rider-sdf.js';
import { packTint } from './rider-shading.js';
import { rising, tier } from './quality.js';

export { standing, LIGHT_BODY };

export const CROWD_ROWS = 16;
const REACH = [[8, 26, 60, 300], [13, 36, 76, 320], [17, 50, 100, 340]], LIGHT = [[3, 6, 18, 150], [7, 22, 70, 230]];   // m, par qualité : corps détaillé, simplifié, silhouette, puis au loin (quelques pixels)
const FOULE = [1500, 1900, 2400], FOULE_LIGHT = [240, 700], FOULE_PAINTED = [1300, 1900];   // spectateurs à la fois, au plus : au-delà, ceux du fond s'éclaircissent
const PAINTED = REACH.slice(1);     // style animé, Haute et Ultra : aussi loin qu'en réaliste, les corps à facettes sont légers
const ACTS = ['attend', 'applaudit', 'drapeau', 'leve', 'attend', 'crie', 'filme', 'applaudit', 'cloche', 'saute', 'attend', 'applaudit', 'drapeau', 'leve', 'filme', 'crie'];
const UP = [3, 9, 13, 5, 2, 12, 15, 1], CALM = [0, 1, 4, 6, 7, 8, 10, 11, 14, 12];   // poses des plus et des moins démonstratifs
export const FLAG_ROWS = ACTS.map((a, i) => (a === 'drapeau' ? i : -1)).filter((i) => i >= 0);

const COLORS = ['#a81226', '#c79a28', '#c9c7c2', '#23508f', '#2f7450', '#bdb6a8', '#1d1e21', '#c0601c', '#5d2a6c', '#7f9fc0', '#b98598', '#4c5a30', '#3a4350', '#8d8f92'].map((c) => new THREE.Color(c).toArray());
const TROUSERS = ['#22304a', '#2b2c30', '#6d5f4a', '#8b8272', '#3d4a38', '#16171a', '#4a5a75'].map((c) => new THREE.Color(c).toArray());
// drapeaux : bandes verticales (1) ou horizontales (0)
const FLAGS = [[['#0b2a86', '#e9e9e6', '#c8102e'], 1], [['#0f0f10', '#e9b90e', '#c8102e'], 1], [['#0a7a43', '#e9e9e6', '#c8102e'], 1], [['#b5152b', '#e9e9e6', '#1c3f94'], 0], [['#d9b310', '#1c3f94', '#c8102e'], 0], [['#e9e9e6', '#c8102e', '#e9e9e6'], 0]].map(([c, v]) => [c.map((x) => new THREE.Color(x).toArray()), v]);

const REST = standing(), UA = REST.shL.distanceTo(REST.elL), FA = REST.elL.distanceTo(REST.wrL), HA = REST.wrL.distanceTo(REST.hdL), TH = REST.hipL.distanceTo(REST.knL), SH = REST.knL.distanceTo(REST.anL);

function bend(a, b, l1, l2, pole) {
  const d = b.clone().sub(a), l = Math.min(d.length(), (l1 + l2) * 0.996); d.normalize();
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return [a.clone().addScaledVector(d, x).addScaledVector(p, h), a.clone().addScaledVector(d, l)];
}

/** Pose du public : rang k, au temps t (s) → articulations. */
export function crowdJoints(k, t) {
  const act = ACTS[k], ph = k * 2.399, J = standing(), sway = Math.sin(t * 0.7 + ph), T = t + ph * 3;
  // appui qui passe d'une jambe à l'autre, buste qui se penche vers la route
  let lift = 0, crouch = 0.012 + 0.008 * sway, lean = 0.05 + 0.02 * Math.sin(t * 0.43 + ph);
  if (act === 'saute') { const u = (T * 1.7) % 1, air = u < 0.55 ? 4 * (u / 0.55) * (1 - u / 0.55) : 0; lift = 0.13 * air; crouch = u < 0.55 ? 0.01 : 0.075 * Math.sin((u - 0.55) / 0.45 * Math.PI); }
  if (act === 'crie' || act === 'leve') lean += 0.05 + 0.03 * Math.sin(T * 2.3);
  if (act === 'applaudit') lean += 0.02 * Math.sin(T * 1.3);
  const hips = 0.028 * sway * (lift ? 0.2 : 1), dy = lift - crouch;
  J.pelvis.add(V(hips, dy, -lean * 0.25));
  const up = V(-hips * 0.8, 1, lean).normalize(), P = J.pelvis;
  J.chest = P.clone().addScaledVector(up, 0.25); J.neck = J.chest.clone().addScaledVector(V(-hips * 1.6, 1, lean * 1.5).normalize(), 0.25);
  // la tête suit la course : à gauche, à droite
  const look = 0.16 * Math.sin(t * 0.31 + ph * 1.7);
  J.head = J.neck.clone().add(V(look * 0.07, 0.149, 0.02 + lean * 0.03));
  const hands = [];
  for (const [i, sx] of [[0, -1], [1, 1]]) {
    const c = J.neck.clone().add(V(0, -0.04, -0.005)), sh = c.clone().add(V(sx * 0.185, (act === 'leve' || act === 'saute' || (act === 'drapeau' && i)) ? 0.028 : 0, 0));
    J[i ? 'shR' : 'shL'] = sh;
    let h = V(sh.x + sx * 0.05, sh.y - 0.5, sh.z + 0.06 + 0.01 * sway), pole = V(sx * 0.5, -0.1, -1);
    const at = (x, y, z) => { h = V(c.x + x, c.y + y, c.z + z); };
    if (act === 'applaudit') { const g = 0.055 + 0.075 * Math.abs(Math.sin(T * 9.2 + 0.4 * Math.sin(T * 1.1))); at(sx * g, -0.2 + 0.03 * Math.sin(T * 1.7), 0.34); pole = V(sx, -0.9, -0.3); }
    else if (act === 'leve') { const p = Math.sin(T * 4.6 + sx * 0.5); at(sx * (0.3 + 0.03 * p), 0.4 + 0.07 * p, 0.12); pole = V(sx, -0.2, 0.2); }
    else if (act === 'saute') { at(sx * 0.27, 0.42 + 0.05 * Math.sin(T * 10.7), 0.1); pole = V(sx, -0.2, 0.2); }
    else if (act === 'crie') { if (i === k % 2) { at(sx * 0.24, 0.24 + 0.1 * Math.sin(T * 5.2), 0.36); pole = V(sx, -0.7, 0); } else { at(sx * 0.07, 0.1, 0.17); pole = V(sx, -0.6, 0.1); } }
    else if (act === 'filme') { at(sx * 0.045, 0.1 + 0.01 * Math.sin(T), 0.37); pole = V(sx * 0.7, -1, 0); }
    else if (act === 'drapeau') { if (i) { at(0.27 + 0.13 * Math.sin(T * 2.7), 0.3 + 0.05 * Math.cos(T * 5.4), 0.27); pole = V(1, -0.6, 0); } }
    else if (act === 'cloche') { if (i) { at(0.22 + 0.02 * Math.sin(T * 12), 0.02 + 0.09 * Math.sin(T * 12), 0.36); pole = V(1, -0.8, -0.2); } }
    else if (k % 4 === 0) { at(sx * 0.03, -0.27 - 0.03 * i, 0.17); pole = V(sx, -0.5, -0.5); }                                            // bras croisés
    else if (i) { at(0.21, -0.42, -0.02); pole = V(1, 0, -0.5); }                                                                        // main sur la hanche
    const [el, wr] = bend(sh, h, UA, FA, pole);
    hands.push(wr); J[i ? 'elR' : 'elL'] = el; J[i ? 'wrR' : 'wrL'] = wr;
    const d = wr.clone().sub(el).normalize(); if (act === 'applaudit') d.add(V(0, 0.5, 0.25)).normalize(); if (act === 'leve' || act === 'saute') d.add(V(0, 0.3, 0)).normalize();
    J[i ? 'hdR' : 'hdL'] = wr.clone().addScaledVector(d, HA);
    const hip = P.clone().add(V(sx * 0.09, -0.03, 0.01)), an = V(sx * 0.115, 0.09 + lift, -0.01), [kn] = bend(hip, an, TH, SH, V(sx * 0.12, 0, 1));
    const s = i ? 'R' : 'L'; J['hip' + s] = hip; J['kn' + s] = kn; J['an' + s] = an;
    J['toe' + s] = V(sx * 0.13, 0.09 + lift - 0.05 * clamp(lift * 14, 0, 1), an.z + 0.145);
  }
  return J;
}

const _chest = new THREE.Matrix4(), _skin = { clav: new THREE.Matrix4(), trap: new THREE.Matrix4(), uarm: new THREE.Matrix4(), farm: new THREE.Matrix4() };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _f = new THREE.Frustum(), _b = new THREE.Sphere();
const hash = (i) => { let h = Math.imul(i + 1, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

export class Crowd {
  /** rows : {D (texture des os), W (flottants par ligne), first, setRow(ligne, état)} ; make(geo, cap) : lot instancié (riders.js). */
  constructor(world, group, U, list, make, rows) {
    this.world = world; this.list = list; this.rows = rows; this.t = 0; this.near = 0;
    this.at = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3();
    this.inv = restInverse(REST);
    this.models = [];
    const Q = world.engine.Q;
    for (const recipe of crowdRecipes(Q.lite)) {
      const [near, far, tiny, dot] = take(recipe);
      const M = { near: make(near, 48), far: make(far, 260), tiny: make(tiny, 500), dot: make(dot, 900) };
      // ombre : la silhouette dans la première cascade, le modèle lointain ensuite (téléphone : partout)
      M.shade = make.casters(Q.lite === 1 ? M.dot : M.tiny, M.dot, 700); for (const k of ['near', 'far', 'tiny', 'dot']) M[k].mesh.castShadow = false;
      this.models.push(M);
    }
    this.flags = new Flags(world.engine, group, U, 160, rows.prev);
    if (world.hall) this.flags.mesh.castShadow = false;
    this.flags.uRest.value.set(REST.hdR.x, REST.hdR.y, REST.hdR.z, 0);
    for (let k = 0; k < CROWD_ROWS; k++) rows.state(rows.first + k, { effort: ACTS[k] === 'crie' || ACTS[k] === 'saute' ? 0.5 : 0.15, seed: (k * 0.6180339) % 1, jaw: ACTS[k] === 'crie' ? 0.2 : ACTS[k] === 'leve' || ACTS[k] === 'saute' ? 0.12 : 0 });
    // axe de la hampe dans le repère de repos de la main : dressé, un peu vers l'avant, au milieu du geste
    const k = FLAG_ROWS[0], e = boneEnds(crowdJoints(k, 0))[B.handR], m = boneFrame(e[0], e[1], e[2], new THREE.Matrix4()).multiply(this.inv[B.handR]);
    this.flags.uAxis.value.copy(V(0.12, 1, 0.22).normalize()).transformDirection(m.invert());
  }

  update(dt, cam) {
    this.t += dt;
    if (this.active) {
      const D = this.rows.D, W = this.rows.W, NB = BONES.length * 16, P = this.rows.prev * 16;
      const tel = this.world.engine.Q.lite === 1; this.beat = (this.beat || 0) + 1;
      for (let k = 0; k < CROWD_ROWS; k++) {
        if (tel && this.posed && (k + this.beat) % 3) continue;      // téléphone : un tiers des poses par image
        const base = (this.rows.first + k) * W;
        if (this.posed) D.copyWithin(base + P, base, base + NB);
        const J = crowdJoints(k, this.t), ends = boneEnds(J);
        for (let b = 0; b < BONES.length; b++) boneFrame(ends[b][0], ends[b][1], ends[b][2], _m).multiply(this.inv[b]).toArray(D, base + b * 16);
        for (const i of [0, 1]) { const s = i ? 'R' : 'L'; armSkin(J, i, this.inv.arms[i], _chest.fromArray(D, base + B.chest * 16), _m.fromArray(D, base + B['hand' + s] * 16), _skin); for (const [b, m] of [['clav', _skin.clav], ['trap', _skin.trap], ['uarm', _skin.uarm], ['farm', _skin.farm]]) m.toArray(D, base + B[b + s] * 16); }
        if (!this.posed) D.copyWithin(base + P, base, base + NB);
      }
      this.posed = true;
    }
    // listes refaites quand la caméra a bougé d'un mètre et demi ou tourné de deux degrés
    const E = this.world.engine, csm = E.csm, camera = E.camera, e = camera.matrixWorld.elements, turn = e[8] * this.dir.x + e[9] * this.dir.y + e[10] * this.dir.z;
    if (cam.distanceToSquared(this.at) < 2.25 && turn > 0.9994 && this.fov === camera.fov && this.epoch === csm.epoch) return;
    if (this.world.turn && !this.world.turn(this)) return;
    this.at.copy(cam); this.dir.set(e[8], e[9], e[10]); this.fov = camera.fov; this.epoch = csm.epoch;
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const T = this.world.terrain;
    for (const M of this.models) for (const k in M) M[k].begin();
    this.flags.begin();
    const [near2, mid2, tiny2, far2] = rising(tier(E.Q, REACH, LIGHT, PAINTED, { proches: [0], moyens: [1], public: [2, 3] })).map((d) => d * d), tel = E.Q.lite === 1;      // téléphone : des ombres seulement près du sujet
    // au-delà de la limite de l'appareil, le fond de la foule s'éclaircit ; toujours les mêmes, par paliers, pour que personne ne clignote
    const all = E.Q.own && E.Q.own.foule > 100 ? 1e9 : tier(E.Q, FOULE, FOULE_LIGHT, FOULE_PAINTED, { public: true }), full2 = tel ? 400 : 1600; let close = 0, back = 0;
    for (const c of this.list) { const d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2; if (d2 < full2) close++; else if (d2 < far2) back++; }
    const want = Math.min(1, Math.max(0.1, (all - close) / Math.max(1, back))); if (this.keep === undefined || want < this.keep || want > this.keep + 0.12) this.keep = want >= 1 ? 1 : want * 0.94;
    let near = 0, n = 0, wait = false;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i], dx = c.x - cam.x, dz = c.z - cam.z, d2 = dx * dx + dz * dz;
      if (d2 > far2) continue;
      if (d2 < 1600) near++;
      if (d2 > full2 && this.keep < 1 && hash(i) / 4294967296 > this.keep) continue;
      // pieds au sol : hauteur du terrain à l'endroit exact, relue tant que la tuile fine n'est pas là ; un peu enfoncé
      // dans une pente (le corps ne s'y plie pas). « gy » fourni : trottoir, déjà connu.
      if (c.gy === undefined || c.foot) {
        const h = T.heightAt(c.x, c.z); if (h === null) { wait = true; continue; }
        const e = 0.25, hx = T.heightAt(c.x + e, c.z), hz = T.heightAt(c.x, c.z + e);
        c.gy = h - 0.14 * Math.min(1, Math.hypot((hx === null ? h : hx) - h, (hz === null ? h : hz) - h) / e);
        c.foot = !T.fineTile(c.x, c.z);
      }
      const sun = csm.mask(c.x, c.gy + 1, c.z, 1.2, 1.5) & (tel ? 1 : -1);
      _b.center.set(c.x, c.gy + 1.1, c.z); _b.radius = 3.2 + 0.05 * Math.sqrt(d2);
      const see = _f.intersectsSphere(_b);
      n++;
      if (!sun && !see) continue;
      if (!c.vals) this._cast(c, i);
      const M = this.models[c.model], L = d2 < near2 && M.near.n < M.near.cap ? M.near : d2 < mid2 && M.far.n < M.far.cap ? M.far : d2 < tiny2 && M.tiny.n < M.tiny.cap ? M.tiny : M.dot;
      _q.setFromAxisAngle(_up, c.yaw);
      _m.compose(_p.set(c.x, c.gy, c.z), _q, _s.set(c.wide, c.tall, c.wide));
      if (see) L.push(_m, c.vals);
      if (!c.flat) M.shade.push(sun, _m, c.vals);
      if (c.flag) this.flags.push(_m, c.flag[0], c.vals.aWho[0], B.handR, c.phase, c.flag[1]);
    }
    for (const M of this.models) for (const k in M) M[k].end();
    this.flags.end();
    this.active = n > 0; this.near = near;
    if (wait) this.at.set(1e9, 0, 0);     // relief pas encore construit là : liste à refaire à l'image suivante, même caméra posée
  }

  // tirage d'un spectateur : silhouette, taille, vêtements, pose
  _cast(c, i) {
    const h = hash(i), f = h % 100 < 42, r = (k) => ((h >>> k) & 255) / 255, S = this.rows.skins;
    const row = (c.up ? UP[(h >>> 5) % UP.length] : CALM[(h >>> 5) % CALM.length]);
    c.model = (f ? 2 : 0) + ((h >>> 9) % 100 < 55 ? 1 : 0);
    c.tall = (f ? 0.93 : 0.985) + 0.075 * (r(3) - 0.5) - (r(11) > 0.93 ? 0.22 : 0); c.wide = c.tall * (0.96 + 0.13 * r(17));
    const top = COLORS[(h >>> 4) % COLORS.length], low = TROUSERS[(h >>> 13) % TROUSERS.length], sk = S[(h >>> 7) % S.length];
    c.phase = r(9) * 20;
    c.vals = { aTint: [packTint(top), packTint(low), packTint([r(6), r(12), r(15)]), packTint(sk)], aWho: [this.rows.first + row, 1, f ? 10 : 0, 1.25] };
    c.flag = ACTS[row] === 'drapeau' ? FLAGS[(h >>> 10) % FLAGS.length] : null;
  }

  dispose() { for (const M of this.models) for (const k in M) M[k].dispose(); this.flags.dispose(); }
}
