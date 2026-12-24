/* Virtual Ride 3D Réaliste — les coureurs : le joueur (son vélo, sa tenue et sa position, ceux du magasin de PaceYourRide) et le peloton
   (coureurs virtuels, fantômes, autres joueurs en direct). Les corps sont animés par la carte graphique : la pose de chaque coureur
   (rider-anim.js) est calculée ici, os par os, et rangée dans une texture avec celle de l'image précédente (vecteurs de mouvement) et
   l'état du coureur (effort, sueur, saleté, visage…) ; un seul maillage instancié dessine tous les corps d'un même modèle, qui lisent
   leur ligne de cette texture, avec leurs ombres. Trois niveaux de détail choisis d'après la taille à l'écran, qui se fondent l'un dans
   l'autre ; le corps détaillé est réservé au joueur et à ses voisins immédiats. Les vélos sont instanciés aussi : cadre à la couleur de
   l'équipe, guidon, roues, pédalier et chaîne qui tournent. Le vélo s'incline dans les virages et suit la pente.
   Matières : rider-shading.js (corps), rider-bike.js (vélos) ; cheveux : hair.js ; public : rider-crowd.js. */
import * as THREE from 'three';
import { FACETS, facets } from './rider-facets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { REGION, restJoints, buildBody, restInverse, morphology } from './body.js';
import { buildBike, plan, normGear } from './bike.js';
import { bodyMaterial, faceTraits, kitAtlas, packTint, COL, ST, ROW_W } from './rider-shading.js';
import { bikeMaterial, veilGeometry, veilMaterial, PIECE } from './rider-bike.js';
import { newState, advance, poseRider } from './rider-anim.js';
import { ponytailGeometry, ponytailInverse, ponytailRest, Ponytail } from './hair.js';
import { Crowd, CROWD_ROWS } from './rider-crowd.js';
import { simplify } from './simplify.js';
import { tier } from './quality.js';

const MAXR = 128;             // coureurs dessinés au plus ; les lignes suivantes de la texture sont celles du public
const VIS_D = 900, FAR_ANIM = 140;
const TAN_REF = Math.tan(25 * Math.PI / 180);
// par qualité : maille du corps détaillé (corps, tête, mains : m) du joueur et de ses voisins, nombre de voisins détaillés, distances
// (m, à 50° de champ) du corps détaillé et du corps intermédiaire (et du vélo complet)
const DETAIL = [
  { me: [0.0145, 0.0054, 0.0066], bot: [0.018, 0.0075, 0.009], near: 3, fine: 6, mid: 32, strands: 60 },
  { me: [0.0132, 0.0046, 0.0056], bot: [0.0165, 0.0066, 0.0082], near: 8, fine: 10, mid: 45, strands: 90 },
  { me: [0.0125, 0.0044, 0.0053], bot: [0.015, 0.0058, 0.0072], near: 14, fine: 14, mid: 60, strands: 110 },
];
// paliers légers : en plus, maille du corps intermédiaire et triangles du corps lointain, qui porte aussi les ombres ; les vélos y ont moins de facettes
// (full, half : triangles du corps détaillé (joueur, voisin) et du corps intermédiaire, allégés eux aussi ; far : modèle du vélo lointain, celui des ombres)
const LIGHT = [
  { me: [0.027, 0.0108, 0.0088], bot: [0.036, 0.0165, 0.0155], near: 1, fine: 5, mid: 6.5, strands: 24, body: 0.039, full: [13000, 9000], half: 3000, tris: 1500, shade: 45, thin: true, parts: 1, far: 2 },
  { me: [0.0165, 0.0062, 0.0068], bot: [0.022, 0.0092, 0.0112], near: 3, fine: 6, mid: 22, strands: 48, body: 0.026, tris: 3000, shade: 90, thin: false, parts: 0, far: 1 },
];
const BODY_ATTRS = [['aTint', 4], ['aWho', 3]], BIKE_ATTRS = [['aPaint', 4], ['aPaint2', 4]];

/* ---------------------------------------------------------------- lots instanciés */

class Batch {
  constructor(group, geo, mat, depth, cap, attrs, share) {
    this.cap = cap;
    // share : tampons de sommets communs avec un autre lot (seuls les attributs d'instance sont propres au lot)
    const g = share ? new THREE.BufferGeometry() : geo.clone();
    if (share) { g.setIndex(geo.index); for (const k in geo.attributes) if (!geo.attributes[k].isInstancedBufferAttribute) g.setAttribute(k, geo.attributes[k]); g.boundingSphere = geo.boundingSphere; }
    this.attrs = {};
    for (const [name, size] of attrs) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      this.attrs[name] = a;
    }
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    if (depth) this.mesh.customDepthMaterial = depth;
    group.add(this.mesh);
    this.n = 0;
  }
  begin() { this.n = 0; }
  push(matrix, vals) {
    if (this.n >= this.cap) return;
    const k = this.n++;
    matrix.toArray(this.mesh.instanceMatrix.array, k * 16);
    if (vals) for (const name in vals) { const a = this.attrs[name], v = vals[name]; for (let q = 0; q < a.itemSize; q++) a.array[k * a.itemSize + q] = v[q]; }
  }
  end() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of Object.values(this.attrs)) a.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

/** Ombres d'un modèle : un petit lot par cascade (js/shadows.js), avec le maillage complet dans la première, celle du sujet, et le plus léger ensuite. */
class Casters {
  constructor(csm, near, far, mat, depth, cap, attrs) {
    if (!csm) { this.lots = []; return; }        // vitrine : pas de cascades, les modèles gardent leur ombre ordinaire
    this.lots = csm.groups.map((g, i) => { const src = i ? far : near; return src ? new Batch(g, src.mesh.geometry, mat, depth, cap, attrs, true) : null; });
    if (near) near.mesh.castShadow = false;
    if (far) far.mesh.castShadow = false;
  }
  begin() { for (const l of this.lots) if (l) l.begin(); }
  push(mask, matrix, vals) { for (let i = 0; mask; i++, mask >>= 1) if (mask & 1 && this.lots[i]) this.lots[i].push(matrix, vals); }
  end() { for (const l of this.lots) if (l) l.end(); }
  dispose() { for (const l of this.lots) if (l) l.dispose(); }
}

const TEAM_PATTERNS = [1, 2, 3, 4, 5, 6, 0, 2];
const hex = (c) => { const col = new THREE.Color(c); return [col.r, col.g, col.b]; };
const SKINS = ['#dba383', '#cf9571', '#b97f5c', '#9a6644', '#74462b', '#e2b091'].map((c) => hex(c));   // teints hâlés des coureurs

/* ---------------------------------------------------------------- les coureurs */

const _a = new THREE.Matrix4(), _b = new THREE.Matrix4(), _inv = new THREE.Matrix4();
/** out = r × (matrice 4 × 4 en colonnes de src, à s) ; tableaux plats, sans objet intermédiaire. */
function mulInto(r, src, s, out, o) {
  for (let c = 0; c < 16; c += 4) {
    const x = src[s + c], y = src[s + c + 1], z = src[s + c + 2], w = src[s + c + 3];
    out[o + c] = r[0] * x + r[4] * y + r[8] * z + r[12] * w; out[o + c + 1] = r[1] * x + r[5] * y + r[9] * z + r[13] * w;
    out[o + c + 2] = r[2] * x + r[6] * y + r[10] * z + r[14] * w; out[o + c + 3] = r[3] * x + r[7] * y + r[11] * z + r[15] * w;
  }
}

/**
 * Niveau de détail voulu d'un coureur à d mètres : 0 fin, 1 moyen, 2 allégé. first : parmi les plus proches, room : place dans le lot fin.
 * hold (paliers légers, sans fondu possible) : le niveau se garde bien plus loin qu'il ne se prend, tant que le coureur est à l'écran ;
 * les changements se font donc le plus souvent hors champ, ou assez loin pour ne pas se voir.
 */
export function pickLod(lod, d, D, first, room, hold) {
  const f = D.fine * (lod !== 0 ? 1 : hold ? 2 : 1.12), m = D.mid * (hold ? lod === 1 ? 1.4 : 1 : lod <= 1 ? 1.1 : 1);
  return d < f && first && room ? 0 : d < m ? 1 : 2;
}

// allègement du corps : le casque a déjà le nombre de facettes voulu, le retoucher le cabosserait
const isHelmet = (g, i) => g.attributes.aRef.getW(i) === REGION.HELMET || !!(g.userData.keep && g.userData.keep[i]);
/** Allège le corps à n triangles, sans compter le visage, les lunettes et les cheveux, laissés tels quels. */
/** Sommets du bord d'un morceau de surface (arête d'une seule facette) : ils restent en place, sinon le raccord d'un morceau à l'autre s'effile en pointes. */
const borders = (g) => {
  const I = g.index.array, n = g.attributes.position.count, seen = new Map(), open = new Uint8Array(n);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], e = a < b ? a * n + b : b * n + a; seen.set(e, (seen.get(e) || 0) + 1); }
  for (const [e, c] of seen) if (c === 1) { open[e % n] = 1; open[Math.floor(e / n)] = 1; }
  return open;
};
const slim = (g, n) => { const K = g.userData.keep, I = g.index; let k = 0; if (K) for (let t = 0; t < I.count; t += 3) if (K[I.getX(t)]) k++; const open = borders(g); return simplify(g, n + k, (q, i) => open[i] || isHelmet(q, i)); };

export class Riders {
  /** opts : {me : {name, color, gear}} */
  constructor(world, opts) {
    this.world = world;
    const E = this.engine = world.engine;
    this.group = new THREE.Group();
    this.group.name = 'coureurs';
    E.scene.add(this.group);
    this.detail = E.Q && E.Q.level !== undefined ? tier(E.Q, DETAIL, LIGHT) : DETAIL[1];
    this.boneData = new Float32Array(ROW_W * 4 * (MAXR + CROWD_ROWS));
    this.boneTex = new THREE.DataTexture(this.boneData, ROW_W, MAXR + CROWD_ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.boneTex.needsUpdate = true;
    this.U = { uBones: { value: this.boneTex }, uWetB: world.atmo.u.uWet, uTimeR: { value: 0 }, uDtR: { value: 1 / 60 }, uNeck: { value: new THREE.Vector3() }, uFrameR: E.shared ? E.shared.uFrame : { value: 0 }, uKit: { value: kitAtlas() } };
    this.colors = { shorts: new THREE.Color(0.014, 0.014, 0.016), sock: new THREE.Color(0.72, 0.72, 0.7), shoe: new THREE.Color(0.68, 0.68, 0.67), glove: new THREE.Color(0.02, 0.02, 0.022) };
    const bm = bodyMaterial(E, this.U, this.colors, MAXR), km = bikeMaterial(E, this.U);
    this.bodyMat = bm.material; this.bodyDepth = bm.depth;
    this.bikeMat = km.material; this.bikeDepth = km.depth;
    this.state = new Map();      // id → état d'animation
    this.list = [];
    this.meId = null;
    this.me = opts.me || {};
    this.models = new Map();     // clé d'équipement → {corps aux trois niveaux, vélo, lots}
    this.bodies = new Map();
    this.cameraMode = 'chase';
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._p2 = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._pq = {}; this._pq2 = {}; this._near = new Float32Array(16);
    this._ctx = { cp: 280, grade: 0, kappa: 0, ahead: 0, wet: 0, feed: false, win: 0, toLine: 1e9, bottle: true };
    // voile des rayons lancés (roues proches)
    this.veil = new Batch(this.group, veilGeometry(), veilMaterial(E), null, 48, [['aSpin', 4]]);
    this.veil.mesh.castShadow = this.veil.mesh.receiveShadow = false;
    if (E.addTransparent) E.addTransparent(this.veil.mesh);
    // phare du joueur : il éclaire la route la nuit (sans ombre ; allumé au crépuscule)
    this.lamp = new THREE.SpotLight('#fff3dc', 0, 70, 0.42, 0.55, 2);
    this.lamp.castShadow = false;
    this.lamp.visible = !world.lights;   // le monde a ses propres phares (js/lights-sources.js) : une lampe de moins, et des programmes compilés une seule fois
    this.group.add(this.lamp, this.lamp.target);
    this.setGear(this.me.gear);
    // les modèles du peloton sont préparés tout de suite (pas d'à-coup quand les coureurs arrivent)
    const sex = this.meGear.sex;
    if (!opts.noBots) { this._botModel(sex, 0); this._botModel(sex, 1); }
  }

  /** Équipement du joueur (magasin) : son modèle est reconstruit, l'ancien libéré. */
  setGear(gear) {
    const G = normGear(Object.assign({ frame: 'aero', wheels: 'c45' }, gear || {}));
    const key = JSON.stringify(G);
    if (key === this.meKey) return;
    const old = this.models.get('me|' + this.meKey);
    this.meKey = key;
    this.meGear = G;
    this._model('me|' + key, G, 1);
    if (old) { for (const b of old.batches) b.dispose(); this.models.delete(old.key); this.bodies.delete(old.key); }
  }

  /** Modèle (corps fin et simplifiés, vélo) d'un équipement, avec ses lots instanciés. */
  _model(key, G, cap) {
    if (this.models.has(key)) return this.models.get(key);
    const me = cap === 1, D = this.detail, lite = !!D.body, bike = lite ? buildBike(G, me ? 0 : D.parts, { thin: me ? D.thin : true, parts: true, round: true }) : buildBike(G);
    // paliers légers, et coureurs éloignés sur PC : casque plein, à la surface lisse, et tête en maille dessinée (js/rider-head.js)
    const away = Object.assign({ solid: true, face: true, mixed: lite && !me }, G), wear = lite ? away : G;
    // le corps ne dépend que de la morphologie, de la position et de la tenue : les coureurs virtuels le partagent (mixed : lunettes pour les uns, yeux nus pour les autres)
    const bodyKey = me ? key : 'bot|' + G.sex;
    let BD = this.bodies.get(bodyKey);
    if (!BD) {
      const morph = morphology(G.sex);
      const P = plan(bike.layout, G.position, false, morph);
      const J = restJoints(P, bike.layout.BB, morph);
      const [h, head, hand] = me ? D.me : D.bot;
      let fineGeo = buildBody(J, wear, h, { head, hand });
      const pony = G.sex === 'f' && G.helmet !== 'none' && G.helmet !== 'tt';
      let hair = null;
      if (pony) {
        const rest = ponytailRest(J, morph);
        hair = { rest, inv: ponytailInverse(rest) };
        const keep = fineGeo.userData.keep;
        fineGeo = mergeGeometries([fineGeo, ponytailGeometry(J, morph, COL.HAIR, me ? D.strands : 36)]); fineGeo.userData.keep = keep;
      }
      // au loin : une maille plus grosse, ou en mode léger le corps intermédiaire allégé (js/simplify.js) ; pour le joueur, ce modèle ne sert qu'aux ombres
      let midGeo = me ? null : buildBody(J, away, lite ? D.body : 0.021);
      const coarseGeo = lite ? slim(midGeo || buildBody(J, wear, D.body), D.tris) : buildBody(J, away, 0.036);
      if (FACETS) { fineGeo = facets(buildBody(J, away, FACETS.body), FACETS.tris); if (midGeo) midGeo = facets(midGeo, FACETS.mid); }      // style animé
      else {
        if (D.full) fineGeo = slim(fineGeo, D.full[me ? 0 : 1]);
        if (D.half && midGeo) midGeo = slim(midGeo, D.half);
      }
      for (const g of [fineGeo, midGeo, coarseGeo]) if (g) { renameSkin(g); if (lite) packGeometry(g); }
      const racing = G.position === 'hoods' || G.position === 'drops' || G.position === 'tops';
      BD = { morph, P, fineGeo, midGeo, coarseGeo, hair, restInv: restInverse(J), neck: J.neck, stand: plan(bike.layout, 'hoods', true, morph), tops: racing && bike.layout.F.bar !== 'flat' ? plan(bike.layout, 'tops', false, morph) : null };
      this.bodies.set(bodyKey, BD);
    }
    const { morph, neck, fineGeo, midGeo, coarseGeo } = BD;
    const far = buildBike(G, lite ? D.far : 1, { round: lite });
    if (lite) for (const g of [far.static, bike.static, bike.front, bike.rear, bike.crank]) packGeometry(g);
    const bodyLot = (geo, n) => new Batch(this.group, geo, this.bodyMat, this.bodyDepth, n, BODY_ATTRS), bikeLot = (geo, n) => new Batch(this.group, geo, this.bikeMat, this.bikeDepth, n, BIKE_ATTRS);
    const M = {
      key, G, layout: bike.layout, morph, neck, restInv: BD.restInv, hair: BD.hair, spokes: bike.spokes,
      plans: { seat: BD.P, stand: BD.stand, tops: BD.tops },
      fine: bodyLot(fineGeo, me ? 1 : D.near * 2),
      mid: midGeo ? bodyLot(midGeo, cap) : null,
      coarse: bodyLot(coarseGeo, cap),
      bikeFar: bikeLot(far.static, cap),
      bike: bikeLot(bike.static, cap), front: bikeLot(bike.front, cap), rear: bikeLot(bike.rear, cap), crank: bikeLot(bike.crank, cap),
    };
    // ombres : le joueur garde son corps complet près de lui, les autres le modèle intermédiaire ; au-delà de la première cascade, modèles légers
    const sh = (near, light, mat, depth, attrs) => new Casters(this.engine.csm, near, light, mat, depth, me ? 1 : 48, attrs), B = this.bodyMat, K = this.bikeMat;
    M.fine.mesh.castShadow = false;
    M.shBody = sh(lite ? M.coarse : me ? M.fine : M.mid, M.coarse, B, this.bodyDepth, BODY_ATTRS);
    M.shBike = sh(lite ? M.bikeFar : M.bike, M.bikeFar, K, this.bikeDepth, BIKE_ATTRS);
    M.shPart = (lite ? [] : [M.front, M.rear, M.crank]).map((b) => sh(b, null, K, this.bikeDepth, BIKE_ATTRS));
    if (lite && this.engine.csm) for (const b of [M.mid, M.front, M.rear, M.crank, M.bike]) if (b) b.mesh.castShadow = false;   // l'ombre vient des seuls porteurs légers
    M.batches = [M.fine, M.mid, M.coarse, M.bike, M.bikeFar, M.front, M.rear, M.crank, M.shBody, M.shBike, ...M.shPart].filter(Boolean);
    this.models.set(key, M);
    return M;
  }

  // vélos des coureurs virtuels : aéro ou grimpeur, selon le coureur ; même sexe que le joueur (une course de femmes)
  _botModel(sex, kind) {
    const G = normGear({ frame: kind ? 'climber' : 'aero', wheels: kind ? 'c45' : 'c65', position: 'hoods', helmet: 'road', clothing: 'fitted', glasses: 'sport', socks: 'classic', shoes: kind ? 'road' : 'carbon', sex });
    return this._model('bot|' + sex + kind, G, MAXR);
  }

  /**
   * Liste des coureurs à montrer (le pilote : bridge.js ou demo.js), à chaque image : [{id, name, color, kind, s (abscisse de Bike3D),
   * lat (m), v (m/s), P (W), standing, tuck, sex, fin, st}] ; meId : le joueur.
   */
  set(list, meId) {
    this.list = list;
    this.meId = meId;
  }

  _newState(o) {
    const a = newState(hashStr(o.id), o.s, o.lat || 0);
    Object.assign(a, {
      stand: 0, pony: new Ponytail(), v: 0, lod: 0, lodOld: 0, lodT: 1, far: false, seen: false, col: null, colSrc: '',
      B: new Float32Array(COL.N * 16), M: new THREE.Matrix4(), parts: [0, 1, 2, 3].map(() => new THREE.Matrix4()), age: -1,
      skin: SKINS[a.h % SKINS.length], number: 2 + (a.h >>> 7) % 217, face: faceTraits(a.h),
      body: { aTint: [0, 0, 0, 0], aWho: [0, 1, 0] }, bike: { aPaint: [0, 0, 0, 1], aPaint2: [0, 0, 0, 0] },
    });
    this.state.set(o.id, a);
    return a;
  }

  // couleurs d'un coureur (recalculées si sa couleur change)
  _paint(a, o, isMe, sex) {
    const src = o.color + '|' + o.bikeColor + sex + isMe;
    if (a.colSrc === src) return;
    a.colSrc = src;
    const col = hex(o.color || '#6f6d66'), acc = isMe ? hex('#1d1a2b') : accentOf(col, a.h), helmet = isMe ? col : a.h % 2 ? [0.8, 0.8, 0.8] : col, V = a.body;
    const paint = isMe ? hex(o.bikeColor || '#22252b') : col, paint2 = isMe ? col : acc;
    for (let k = 0; k < 3; k++) { a.bike.aPaint[k] = paint[k]; a.bike.aPaint2[k] = paint2[k]; }
    V.aTint[0] = packTint(col); V.aTint[1] = packTint(acc); V.aTint[2] = packTint(helmet); V.aTint[3] = packTint(isMe ? SKINS[1] : a.skin);
    // motif du maillot ; + 10 : pas de barbe
    V.aWho[2] = (isMe ? 1 : TEAM_PATTERNS[a.h % TEAM_PATTERNS.length]) + (sex === 'f' ? 10 : 0);
  }

  _state(row, st) {
    const D = this.boneData, o = row * ROW_W * 4 + COL.STATE * 4;
    for (const k in st) D[o + ST[k]] = st[k];
  }

  update(dt, camera) {
    const W = this.world, path = W.path, cam = camera.position, D = this.detail, C = this._ctx, stamp = this._stamp = (this._stamp || 0) + 1;
    this.U.uTimeR.value += dt; this.U.uDtR.value = dt;
    if (!this.engine.shared) this.U.uFrameR.value++;
    for (const M of this.models.values()) for (const b of M.batches) b.begin();
    this.veil.begin();
    const list = this.list || [], zoom = Math.tan(camera.fov * Math.PI / 360) / TAN_REF;
    const wet = W.atmo.u.uWet.value, line = W.end && W.route ? W.route.sEnd : null, feeds = W.points && W.points.feeds;
    const meM = this.models.get('me|' + this.meKey);
    // rang des plus proches : seuls quelques-uns ont le corps détaillé
    // (paliers légers : celui qui l'a déjà le garde tant qu'un autre n'est pas nettement plus près, et un coureur visible passe avant un caché)
    const cull = this.engine.Q && this.engine.Q.lite > 0, rank = (o) => { const a = cull && this.state.get(o.id); return !cull ? o._d : o._d * (a && a.lod === 0 ? 0.7 : 1) * (a && a.seen ? 1 : 1.25); };
    const N = this._near.fill(1e9); let lead = -1e9;
    for (const o of list) {
      if (o.kind !== 'ghost' && o.s > lead) { lead = o.s; this._lead = o.id; }
      if (o.id === this.meId) continue;
      const q = path.sample(o.s, this._pq), d = Math.hypot(q.x + q.rx * (o.lat || 0) - cam.x, q.z + q.rz * (o.lat || 0) - cam.z) * zoom;
      o._d = d;
      const n = o._rank = Math.fround(rank(o));
      for (let k = 0; k < D.near; k++) if (n < N[k]) { N.copyWithin(k + 1, k, D.near - 1); N[k] = n; break; }
    }
    const nearest = N[D.near - 1];
    // moteur léger : dans un peloton serré, la moitié des coureurs est derrière la caméra ; ils gardent leur pose et leur ombre, sans être dessinés
    if (cull) { camera.updateMatrixWorld(); FRUSTUM.setFromProjectionMatrix(_f.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    let row = 0;
    for (const o of list) {
      if (row >= MAXR) break;
      const isMe = o.id === this.meId;
      if (!isMe && o._d > VIS_D) continue;
      const q = path.sample(o.s, this._pq), lat = o.lat || 0, v = Math.max(0, o.v || 0);
      const x = q.x + q.rx * lat, z = q.z + q.rz * lat, y = q.y + 0.04 + (W.roadLift ? W.roadLift(o.s, lat) : 0), tx = q.tx, tz = q.tz, grade = q.grade;
      const a = this.state.get(o.id) || this._newState(o);
      const sex = o.sex === 'f' || (o.sex === undefined && this.meGear.sex === 'f') ? 'f' : 'm';
      const M = isMe && meM ? meM : this._botModel(sex, a.h % 3 === 0 ? 1 : 0);
      this._paint(a, o, isMe, M.G.sex);
      // cap, inclinaison dans les virages, pente
      const yaw0 = Math.atan2(tx, tz), turn = (s) => { const p = path.sample(s, this._pq2), d = Math.atan2(p.tx, p.tz) - yaw0; return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
      const kappa = turn(o.s + 2) / 2;
      const latV = dt > 0 ? clampV((lat - a.latPrev) / dt, 6) : 0;
      a.latPrev = lat;
      a.steer += (Math.atan2(latV, Math.max(2, v)) - a.steer) * (1 - Math.exp(-dt * 4));
      const rollT = -Math.atan(v * v * kappa / 9.81) - a.steer * 0.8;
      a.roll += (Math.max(-0.6, Math.min(0.6, rollT)) - a.roll) * (1 - Math.exp(-dt * 6));
      a.v = v;
      C.cp = o.cp || 280; C.grade = grade; C.kappa = kappa; C.ahead = turn(o.s + 7 + v * 1.3); C.wet = wet; C.bottle = !!M.layout.F.bottle && !M.plans.seat.elbows;
      C.toLine = line === null ? 1e9 : line - o.s; C.win = 0;
      if (C.toLine < 60 && C.toLine > -5) { if (!this.winner || this.winner.at < this.U.uTimeR.value - 600) { if (o.id === this._lead) this.winner = { id: o.id, at: this.U.uTimeR.value }; } C.win = this.winner && this.winner.id === o.id ? 1 : isMe ? 2 : 0; }
      C.feed = false; if (feeds) for (const f of feeds) if (o.s > f.s0 && o.s < f.s1) C.feed = true;
      advance(a, o, dt, C);
      a.stand = Math.max(0, Math.min(1, a.st.x));
      this._e.set(-Math.atan(grade), yaw0 + a.steer + 0.4 * (a.bar - C.kappa * 1.07) * a.st.x, a.roll + a.sway);
      this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(x, y, z), this._q, this._s);
      // pose du corps → texture des os ; au loin, une image sur trois (chacun son tour)
      const base = row * ROW_W * 4, T = this.boneData, P = base + COL.PREV * 16;
      const fresh = a.age !== stamp - 1, rel = fresh ? _a.identity() : _a.multiplyMatrices(_inv.copy(this._m).invert(), a.M);
      const R = rel.elements;
      if (!fresh) for (let b = 0; b < COL.N; b++) mulInto(R, a.B, b * 16, T, P + b * 16);
      if (isMe || fresh || o._d < FAR_ANIM || (row + stamp) % 3 === 0) { poseRider(M, a, T, base, dt); a.B.set(T.subarray(base, base + COL.N * 16)); } else T.set(a.B, base);
      if (fresh) T.copyWithin(P, base, base + COL.N * 16);
      a.M.copy(this._m); a.age = stamp;
      const S = a.out, o4 = base + COL.STATE * 4, L = M.layout, hide = !isMe ? 0 : this.cameraMode === 'rider' ? 1 : this.cameraMode === 'headset' ? 2 : 0;
      if (hide === 2) this.U.uNeck.value.copy(M.neck);
      T[o4 + ST.speed] = v; T[o4 + ST.effort] = Math.min(1, a.effort); T[o4 + ST.sweat] = a.sweat; T[o4 + ST.seed] = (a.h % 9973) / 9973; T.set(a.face, o4 + ST.face);
      T[o4 + ST.stand] = a.stand; T[o4 + ST.hipL] = S.hipL; T[o4 + ST.hipR] = S.hipR; T[o4 + ST.breath] = a.breath;
      T[o4 + ST.jaw] = S.jaw; T[o4 + ST.lid] = S.lid; T[o4 + ST.steer] = a.bar; T[o4 + ST.chain] = a.chain;
      T[o4 + ST.dirt] = a.dirt; T[o4 + ST.hide] = hide; T[o4 + ST.spin] = v; T[o4 + ST.number] = isMe ? 1 : a.number;
      T[o4 + ST.gazeX] = S.gazeX; T[o4 + ST.gazeY] = S.gazeY; T[o4 + ST.wet] = wet; T[o4 + ST.squint] = S.squint;
      const ax = this._p.copy(L.htTop).sub(L.htBot).normalize();
      T[o4 + ST.headY] = L.htBot.y; T[o4 + ST.headZ] = L.htBot.z; T[o4 + ST.axisY] = ax.y; T[o4 + ST.axisZ] = ax.z;
      T[o4 + ST.cadence] += ((S.cadence * 9.5493) - T[o4 + ST.cadence]) * (fresh ? 1 : 1 - Math.exp(-dt * 2));
      // cascades où l'ombre du coureur peut se voir (js/shadows.js)
      const sun = this.engine.csm && !(o._d > D.shade && !isMe) && this.engine.csm.mask(x, y + 0.9, z, 1.2);
      /* --- niveau de détail : d'après la distance, avec une marge ; l'ancien et le nouveau se fondent en un tiers de seconde (bascule nette dans les paliers légers) --- */
      const V = a.body, K = a.bike, d = o._d;
      const seen = !cull || isMe || FRUSTUM.intersectsSphere(BALL.set(this._p2.set(x, y + 0.85, z), 1.9));
      a.seen = seen; V.aWho[0] = row;
      if (isMe) { V.aWho[1] = 1; M.fine.push(this._m, V); }
      else {
        const m = !cull && a.lod === 0 ? 1.12 : 1, want = pickLod(a.lod, d, D, o._rank <= nearest * m, M.fine.n < M.fine.cap, cull && seen);
        // paliers légers : un seul corps à la fois ; sans accumulation d'images pour lisser le tramage, deux corps superposés se verraient (deux casques)
        if (fresh || cull) { a.lod = a.lodOld = want; a.lodT = 1; } else if (want !== a.lod && a.lodT >= 1) { a.lodOld = a.lod; a.lod = want; a.lodT = 0; }
        a.lodT = Math.min(1, a.lodT + dt * 3);
        const lots = [M.fine, M.mid, M.coarse];
        V.aWho[1] = Math.max(0.002, a.lodT); if (seen) lots[a.lod].push(this._m, V);
        if (seen && a.lodT < 1) { V.aWho[1] = -Math.max(0.002, a.lodT); lots[a.lodOld].push(this._m, V); }
      }
      if (sun) M.shBody.push(sun, this._m, V);
      // vélo : cadre, roues, pédalier ; au loin, un seul maillage allégé (même fondu)
      const wasFar = !isMe && a.lodOld === 2, isFar = !isMe && a.lod === 2, blend = !isMe && wasFar !== isFar && a.lodT < 1 ? Math.max(0.002, a.lodT) : 1;
      const parts = T, pb = base + COL.PARTS * 16;
      const tel = this.engine.Q.lite === 1;                             // téléphone : l'ombre du vélo seulement dans la première cascade
      const part = (lot, k, w, f) => {
        K.aPaint[3] = f; K.aPaint2[3] = row + 256 * k; if (seen) lot.push(w, K);
        if (sun && (!k || M.shPart.length)) (k ? M.shPart[k - 1] : M.shBike).push(tel ? (o._d < 16 || isMe ? sun & 1 : 0) : sun, w, K);
        if (fresh) _b.identity(); else _b.multiplyMatrices(_inv.copy(w).invert(), a.parts[k]);
        _b.toArray(parts, pb + k * 16); a.parts[k].copy(w);
      };
      if (isFar || blend < 1) { K.aPaint[3] = isFar ? blend : -blend; K.aPaint2[3] = row; if (seen) M.bikeFar.push(this._m, K); if (isFar && blend === 1) M.shBike.push(M.shPart.length ? sun & ~1 : sun, this._m, K); }
      if (!isFar || blend < 1) {
        const f = isFar ? -blend : blend, w = this._m2;
        part(M.bike, PIECE.FRAME, this._m, f);
        // roue avant : elle tourne sur son axe et avec la fourche
        w.makeRotationAxis(ax, a.bar); _b.makeTranslation(0, -L.htBot.y, -L.htBot.z); w.multiply(_b); _b.makeTranslation(0, L.htBot.y, L.htBot.z); w.premultiply(_b);
        _b.makeTranslation(L.frontAxle.x, L.frontAxle.y, L.frontAxle.z); w.multiply(_b).premultiply(this._m);
        w.multiply(_b.makeRotationX(a.wheel));
        if (seen && (o._d < 30 || isMe)) this._veil(w, M.spokes.front, v);
        part(M.front, PIECE.FRONT, w, f);
        w.makeTranslation(L.rearAxle.x, L.rearAxle.y, L.rearAxle.z).premultiply(this._m);
        w.multiply(_b.makeRotationX(a.wheel));
        if (seen && (o._d < 30 || isMe)) this._veil(w, M.spokes.rear, v);
        part(M.rear, PIECE.REAR, w, f);
        w.makeRotationX(a.crank).setPosition(L.BB).premultiply(this._m); part(M.crank, PIECE.CRANK, w, f);
      } else {
        // la matrice du vélo entier sert aussi au maillage allégé
        rel.toArray(parts, pb);
        a.parts[0].copy(this._m); a.parts[1].copy(this._m); a.parts[2].copy(this._m); a.parts[3].copy(this._m);
      }
      o._lean = a.roll; o._stand = a.stand;
      if (isMe) {
        const night = this.world.atmo && this.world.atmo.night !== undefined ? this.world.atmo.night : 0;
        this.lamp.intensity = 45 * night;
        this.lamp.position.set(0, 0.85, 0.56).applyMatrix4(this._m);
        this.lamp.target.position.set(0, 0, 14).applyMatrix4(this._m);
      }
      row++;
    }
    for (const M of this.models.values()) for (const b of M.batches) b.end();
    this.veil.end();
    if (this.crowd) { this.crowd.update(dt, cam); this.crowdNear = this.crowd.near; }
    this.boneTex.needsUpdate = true;
  }

  _veil(w, sp, v) {
    if (!sp.n || v < 4) return;
    const s = this._spin || (this._spin = { aSpin: [0, 0, 0, 0] }), q = s.aSpin;
    q[0] = sp.r; q[1] = sp.n; q[2] = v; q[3] = sp.dark ? 1 : 0;
    this.veil.push(w, s);
  }

  /** Public au bord de la route (roadside.js) : [{x, y, z, yaw, up (bras levés)}] ; dessiné près de la caméra (rider-crowd.js). */
  addCrowd(list) {
    if (!list || !list.length) return;
    const make = (geo, cap) => { renameSkin(geo); if (this.engine.Q.lite) packGeometry(geo); return new Batch(this.group, geo, this.bodyMat, this.bodyDepth, cap, BODY_ATTRS); };
    make.casters = (near, far, cap) => new Casters(this.engine.csm, near, far, this.bodyMat, this.bodyDepth, cap, BODY_ATTRS);
    this.crowd = new Crowd(this.world, this.group, this.U, list, make, { D: this.boneData, W: ROW_W * 4, first: MAXR, prev: COL.PREV, skins: SKINS, state: (row, st) => this._state(row, st) });
  }

  dispose() {
    for (const M of this.models.values()) for (const b of M.batches) b.dispose();
    this.veil.dispose();
    if (this.crowd) this.crowd.dispose();
    this.boneTex.dispose(); this.U.uKit.value.dispose();
    for (const m of [this.bodyMat, this.bodyDepth, this.bikeMat, this.bikeDepth]) m.dispose();
    this.group.removeFromParent();
  }

  /** Position du joueur pour la caméra (vue cycliste : la tête). */
  focusOf(id) {
    const a = this.state.get(id);
    return a ? { lean: a.roll } : { lean: 0 };
  }
}

const FRUSTUM = new THREE.Frustum(), BALL = new THREE.Sphere(), _f = new THREE.Matrix4();
const clampV = (x, m) => Math.max(-m, Math.min(m, x));

/**
 * Attributs flottants rangés en entiers de 16 bits (8 pour les numéros d'os) quand leurs valeurs le permettent : la moitié de la mémoire à lire
 * par sommet, ce qui compte sur un téléphone. Les positions restent en flottants, les
 * couleurs aussi (à quatre composantes, three.js les croirait transparentes). Les valeurs lues par le shader sont les mêmes à 1/32 767 près.
 */
export function packGeometry(g) {
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === 'position' || name === 'color' || !(a.array instanceof Float32Array)) continue;
    let lo = Infinity, hi = -Infinity, whole = true;
    for (const v of a.array) { if (v < lo) lo = v; if (v > hi) hi = v; if (v !== Math.floor(v)) whole = false; }
    const byte = whole && lo >= 0 && hi <= 255, s = a.itemSize, w = byte || s > 2 ? 4 : 2;   // sommets alignés sur 4 octets
    if (!byte && (lo < -1 || hi > 1)) continue;
    const Type = byte ? Uint8Array : lo < 0 ? Int16Array : Uint16Array, k = byte ? 1 : lo < 0 ? 32767 : 65535, n = a.count, out = new Type(n * w);
    for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) out[i * w + j] = Math.round(a.array[i * s + j] * k);
    g.setAttribute(name, new THREE.BufferAttribute(out, w, !byte));
  }
  return g;
}

function renameSkin(g) {
  g.setAttribute('aSkinI', new THREE.Float32BufferAttribute(Float32Array.from(g.attributes.skinIndex.array), 4));
  g.setAttribute('aSkinW', g.attributes.skinWeight);
  g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
}

function accentOf(c, h) {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  if (h % 3 === 0) return [0.85, 0.85, 0.83];
  return l > 0.3 ? [0.02, 0.02, 0.025] : [0.85, 0.85, 0.83];
}

function hashStr(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
