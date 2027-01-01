/* Virtual Ride 3D Réaliste — caméras de la course, comme à la télévision, avec une vraie caméra (focale en millimètres, ouverture,
   obturation : post/photo.js) :
     poursuite          22 mm, derrière le coureur : elle prend du retard quand il accélère, l'objectif s'ouvre avec la vitesse, le regard
                        entre dans le virage avant lui ;
     moto TV            devant, de trois quarts, du côté où le soleil éclaire le visage, là où aucun autre coureur ne cache le sujet ; elle se
                        rapproche s'il le faut (28 à 72 mm, f/2,8) et garde le même cadrage ; fond légèrement flou ;
     hélicoptère        haut et loin, 55 mm, en lente rotation ;
     vue cycliste       sur le casque, 14 mm : la route, et en bas le cintre et les mains ; tremblée par la route, penchée dans les virages ;
     bord de route      caméra posée sur le bas-côté, à l'écart du public et des roseaux : elle suit le passage au téléobjectif, puis se
                        replace plus loin ;
     drone              35 mm, au-dessus, qui précède ;
     réalisation        change de plan toutes les 9 à 18 secondes selon la course (sprint, descente, montagne).
   Les mouvements passent par des ressorts critiques, dans le repère de la route : pas de retard qui dépend de la vitesse, pas d'à-coup.
   Les secousses sont un bruit lisse : `shake` (revêtement, 0 à 1,6, réglé à chaque image) et `impulse(force)` (choc, 0 à 1).
   Une caméra ne passe pas sous le terrain et se lève si le relief lui cache le coureur. Chaque coupe met engine.cut à vrai (l'historique de
   l'image est oublié). */
import { trad } from './langue.js';
import * as THREE from 'three';
import { Spring, Trauma, sway } from './camkit.js';
import { Hand } from './camera-hand.js';
import { fovOf, focalOf, PhotoCamera, SENSOR_H } from './post/photo.js';

export const CAMERAS = [
  { id: 'chase', name: trad('Poursuite') },
  { id: 'tv', name: trad('Moto TV') },
  { id: 'heli', name: trad('Hélicoptère') },
  { id: 'rider', name: trad('Vue cycliste') },
  { id: 'roadside', name: trad('Bord de route') },
  { id: 'drone', name: 'Drone' },
  { id: 'auto', name: trad('Réalisation automatique') },
];

/** Réglages de chaque caméra : focale (mm), ouverture, obturation (s), tremblement de l'opérateur (rad), distorsion. */
const RIG = {
  chase: { mm: 22, f: 5.6, t: 1 / 240, hand: 0.0012, distort: 0 },
  tv: { mm: 60, f: 2.8, t: 1 / 240, hand: 0.0022, distort: 0 },
  heli: { mm: 55, f: 4, t: 1 / 120, hand: 0.0014, distort: 0 },
  rider: { mm: 14, f: 8, t: 1 / 240, hand: 0.003, distort: 0.06 },
  roadside: { mm: 85, f: 3.2, t: 1 / 160, hand: 0.0011, distort: 0 },
  drone: { mm: 32, f: 4, t: 1 / 100, hand: 0.0012, distort: 0 },
  // plans de l'arrivée, choisis par la course (play) : de face, tournée vers la ligne, et la photo finish, dans l'axe de la ligne
  face: { mm: 50, f: 3.2, t: 1 / 240, hand: 0.0016, distort: 0 },
  line: { mm: 70, f: 4, t: 1 / 240, hand: 0.0011, distort: 0 },
  photo: { mm: 50, f: 11, t: 1 / 1000, hand: 0, distort: 0 },
};

/** Places de la moto TV : avance (m), distance au bord de la chaussée (m, négative : dessus). */
const HIDDEN = 6;   // gêne au-delà de laquelle une place au bord de la route ne vaut plus le plan
const TV_SPOTS = [[15, -0.5], [10, -0.4], [7, 0.1], [5, 0.7], [3.4, 1.1]];

/** Vue cycliste : cocottes du guidon (avance et hauteur, m, repère du vélo) et leur place dans l'image (0 centre, 1 bas). */
const HOODS = [0.56, 0.95], HOODS_Y = 0.72;
/** Vue cycliste : en danseuse, la tête avance au-dessus du cintre (m) ; sans cela, les épaules passent devant l'objectif. */
const STAND_FWD = 0.13;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _a = {}, _b = {};
const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export class Director {
  constructor(engine, world) {
    this.engine = engine;
    this.world = world;
    this.cam = engine.camera;
    this.photo = engine.photo || new PhotoCamera();
    this.index = 0;
    this.hand = new Hand();                                     // l'angle et la distance réglés par le joueur
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.cut = true;
    this.autoT = 0;
    this.autoMode = 'chase';
    this.side = 1;
    this.road = null;
    this.shake = 0;       // revêtement : 0 lisse, 1 pavés, 1,6 pavés rudes
    this.trauma = new Trauma();
    this.time = 0;
    this.lift = new Spring();                                   // hauteur prise pour voir par-dessus le relief
    this.S = {};                                                // ressorts, par nom
    for (const k of ['back', 'lat', 'up', 'yaw', 'ahead', 'mm', 'focus', 'acc', 'v', 'lx', 'ly', 'lz', 'roll']) this.S[k] = new Spring();
    this._v = 0;
    this._los = 0; this._lift = 0;
    this.wide = 3; this.from = -1;
    this.scene = null; this.star = null; this.refused = false;  // plan de l'arrivée (play)
    this.tv = [15, 2.5]; this._spot = 0;                        // moto TV : avance et place en travers
  }

  get mode() { if (this.scene) return this.scene; const m = CAMERAS[this.index].id; return m === 'auto' ? this.autoMode : m; }
  get fov() { return this.cam.fov; }
  name() { return CAMERAS[this.index].name; }
  get id() { return CAMERAS[this.index].id; }
  get list() { return CAMERAS; }

  /**
   * Plan de l'arrivée : 'face' (star : le coureur filmé), 'line' (la ligne, vue de l'après), 'photo' (la ligne, vue de côté : this.wide, m à montrer de part et d'autre) ou null (la caméra du joueur). Le joueur qui change de caméra
   * reprend la main jusqu'à la course suivante.
   */
  play(scene, star) {
    if (!scene) this.refused = false;
    if (scene && this.refused) return;
    if (scene !== this.scene || (scene === 'face' && this.star && star && star.id !== this.star.id)) this._cut();
    this.scene = scene || null; this.star = scene === 'face' ? star : null;
  }

  next() { if (this.scene) { this.scene = this.star = null; this.refused = true; this._cut(); return; } this.index = (this.index + 1) % CAMERAS.length; this._cut(); this.autoT = 0; }
  set(id) { const i = CAMERAS.findIndex((c) => c.id === id); if (i >= 0) { if (this.scene) { this.scene = this.star = null; this.refused = true; } this.index = i; this._cut(); this.autoT = 0; } }
  _cut() { this.cut = true; this.road = null; this.hand.cut(); }

  /** Choc (chute, bordure, nid-de-poule, coup de sprint) : 0,2 discret, 1 violent. */
  impulse(force) { this.trauma.add(force); }

  ground(x, z) {
    const h = this.world.terrain.heightAt(x, z), A = this.world.anneau, t = A ? A.ring.top(x, z) : NaN;
    return t === t ? t : h === null ? -1e9 : h;
  }

  /** De combien (m) il faut lever le point a pour que le terrain ne le sépare pas de b (0 : la vue est libre) ; trees : hauteur des arbres. */
  blocked(ax, ay, az, bx, by, bz, trees = 0) {
    let m = 0;
    for (let i = 1; i < 12; i++) {
      const k = i / 12, h = this.ground(ax + (bx - ax) * k, az + (bz - az) * k) + 0.5 + (k < 0.85 ? trees : 0) - (ay + (by - ay) * k);
      if (h > 0) m = Math.max(m, h / (1 - k));
    }
    return m;
  }

  /** Réalisation automatique : le plan suivant, tiré selon la course (jamais deux fois le même de suite). */
  _pick(f, grade) {
    const v = this.S.v.x, sprint = this.S.acc.x > 0.5 || v > 15;
    const w = { chase: 3, tv: sprint ? 4 : 3, roadside: v > 5 ? 2 : 1, heli: grade > 0.05 ? 2 : 1, drone: 1.5, rider: grade < -0.03 || sprint ? 2 : 0.7 };
    delete w[this.autoMode];
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'chase';
  }

  /** Place de la caméra posée au bord de la route : à hauteur de la chaussée, sans mur, ravin ni tronc entre elle et le coureur. null : aucune n'est dégagée. */
  _place(f) {
    const P = this.world.path, L = this.world.landscape;
    const f0 = P.sample(f.s, {});
    let best = null, bestC = 1e9;
    const at = (m, i) => (m ? Math.max(m[Math.max(0, i - 5)] || 0, m[i] || 0, m[Math.min(m.length - 1, i + 5)] || 0) : 0);
    for (let k = 0; k < 30; k++) {
      // dernier recours : debout sur la ligne blanche (pont, muret, ravin)
      const onRoad = k >= 24, s = f.s + 32 + Math.max(0, f.v) * 2.5 + (onRoad ? (k - 24) * 12 : (k >> 1) * 11), side = (k & 1 ? -1 : 1) * this.side;
      const b = P.sample(s, _b), half = this.world.halfAt(s), off = onRoad ? half - 0.1 : half + 0.6 + (k % 3) * 0.6, i = b.i;
      const x = b.x + b.rx * side * off, z = b.z + b.rz * side * off, gy = onRoad ? b.y : this.ground(x, z);
      const drop = !onRoad && L && L.dropL ? (side < 0 ? L.dropL[i] : L.dropR[i]) : 0;
      const pref = k * 0.1 + Math.abs(gy - b.y) * 3 + (onRoad ? 5 : Math.abs(drop) > 1.2 ? 8 : 0)
        + (!onRoad && L && (L.villages || []).some((w) => i >= w.i0 && i <= w.i1) ? 10 : 0);   // en ville, le trottoir est pris : plutôt le bord de la chaussée
      let c = onRoad || !L ? 0 : 20 * at(L.bridgeMask, i) + 9 * at(side < 0 ? L.railL : L.railR, i);   // ce qui bouche la vue
      const y = onRoad ? b.y + 1.55 : Math.max(gy, b.y - 0.4) + 1.45;   // au-dessus des herbes hautes
      for (const d of [-26, -14, 8]) { const q = P.sample(s + d, _a); c += Math.min(8, this.blocked(x, y, z, q.x, q.y + 1, q.z) * 4); }
      c += Math.min(8, this.blocked(x, y, z, f0.x, f0.y + 1, f0.z) * 4);   // visible dès le début du plan : le talus d'un lacet le cacherait
      if (!onRoad) {
        // ni dans le public (on ne filmerait que des dos), ni dans les roseaux, ni derrière des arbres
        let n = 0;
        for (const p of (this.world.roadside && this.world.roadside.crowd) || []) if (Math.abs(p.x - x) < 2.5 && Math.abs(p.z - z) < 2.5) n++;
        c += Math.min(12, n * 4) + this._reeds(x, z);
      }
      c += this._screen(x, z, s) + Math.min(4, this._trees(x, z, f0.x, f0.z));
      let hide = Math.max(this._crowded(x, z, f0.x, f0.z), this._walls(x, z, f0.x, f0.z) ? 10 : 0);
      for (const d of [-26, -12]) { const q = P.sample(s + d, _a); hide = Math.max(hide, this._crowded(x, z, q.x, q.z), this._walls(x, z, q.x, q.z) ? 10 : 0); }
      c += hide;
      if (c + pref < bestC && c < HIDDEN) { bestC = c + pref; best = { s, x, y, z, side, gy }; }
    }
    return best;
  }

  /** Une maison coupe-t-elle la visée de a vers b (en plan) ? */
  _walls(ax, az, bx, bz) {
    const R = this.world.roadside;
    for (const f of R ? R.around(ax, az) : []) {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), ex = ax - f.x, ez = az - f.z, dx = bx - ax, dz = bz - az;
      if (ex * ex + ez * ez > 40000) continue;
      // segment contre boîte, dans le repère de la maison
      const u = ex * c - ez * s, v = ex * s + ez * c, du = dx * c - dz * s || 1e-9, dv = dx * s + dz * c || 1e-9;
      const a0 = (-f.hw - u) / du, a1 = (f.hw - u) / du, b0 = (-f.hd - v) / dv, b1 = (f.hd - v) / dv;
      if (Math.max(0, Math.min(a0, a1), Math.min(b0, b1)) < Math.min(1, Math.max(a0, a1), Math.max(b0, b1))) return true;
    }
    return false;
  }

  /** Spectateurs et lampadaires devant l'objectif, sur la visée de a vers b : plus ils sont près, plus ils cachent. */
  _crowded(ax, az, bx, bz) {
    const R = this.world.roadside;
    if (!R) return 0;
    const l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l;
    let c = 0;
    for (const list of [R.crowd, R.lamps]) for (const p of list || []) {
      const ex = p.x - ax, ez = p.z - az, t = ex * dx + ez * dz;
      if (t > 0.2 && t < l && Math.abs(ex * dz - ez * dx) < 0.45 + 0.12 * Math.min(t, 8)) c += t < 8 ? 4 : 0.3;
    }
    return Math.min(16, c);
  }

  /** Ce qui s'interpose sur les soixante derniers mètres du coureur avant une place, durée du plan : arbres, glissière quand la visée coupe un lacet. */
  _screen(x, z, s) {
    const P = this.world.path, L = this.world.landscape;
    let n = 0, rail = 0;
    for (const d of [-60, -45, -30, -18, -8]) {
      const q = P.sample(s + d, _a);
      n = Math.max(n, this._trees(x, z, q.x, q.z));
      if (!L || !L.railL) continue;
      const mx = (x + q.x) / 2, mz = (z + q.z) / 2, m = P.sample(s + d / 2, _b), out = (mx - m.x) * m.rx + (mz - m.z) * m.rz;
      if (Math.abs(out) > this.world.halfAt(s + d / 2) + 0.3 && (out < 0 ? L.railL : L.railR)[m.i]) rail = 7;
    }
    return Math.min(16, n * 4) + rail;
  }

  /** Place choisie avant que le terrain fin n'y soit chargé : une fois qu'il l'est, le sol ou les plantes la condamnent-ils ? */
  _spoiled(r) {
    const T = this.world.terrain;
    if (r.sure || !T.fineTile || !T.fineTile(r.x, r.z)) return false;
    r.sure = true;
    return Math.abs(this.ground(r.x, r.z) - r.gy) > 0.6 || this._reeds(r.x, r.z) > 0 || this._screen(r.x, r.z, r.s) >= HIDDEN;
  }

  /** Moto TV : la place (avance, côté) d'où l'on voit le coureur sans qu'un autre passe devant ; elle ne change que pour y gagner. */
  _tvSpot(f, px, pz, fresh) {
    const P = this.world.path, list = (this.world.riders && this.world.riders.list) || [];
    let best = this.tv, bestC = 1e9;
    for (let k = 0; k < TV_SPOTS.length * 2; k++) {
      const ahead = TV_SPOTS[k >> 1][0], side = (k & 1 ? -1 : 1) * this.side;
      const a = P.sample(f.s + ahead, _b), lat = side * (this.world.halfAt(f.s + ahead) + TV_SPOTS[k >> 1][1]);
      const cx = a.x + a.rx * lat, cz = a.z + a.rz * lat, dx = px - cx, dz = pz - cz, l = Math.hypot(dx, dz);
      let c = (k >> 1) * 0.5 + (k & 1) * 0.9 + (!fresh && this.tv[0] === ahead && this.tv[1] * lat > 0 ? -0.8 : 0);
      c += this._walls(cx, cz, px, pz) ? 8 : 0.6 * this._crowded(cx, cz, px, pz);
      for (const o of list) {
        const ds = o.s - f.s;
        if (Math.abs(ds) < 0.05 || ds < -2 || ds > ahead + 6) continue;
        const q = P.sample(o.s, _a), ox = q.x + q.rx * (o.lat || 0) - cx, oz = q.z + q.rz * (o.lat || 0) - cz;
        const t = (ox * dx + oz * dz) / l, off = Math.abs(ox * dz - oz * dx) / l;   // le long de la visée, et à côté
        if (t > 0 && t < l - 0.6) c += 4 * clamp(1.6 - off / (0.45 + 0.3 * t / l), 0, 1.2) + (t < 3 && off < 1.4 ? 2 : 0);
        if (Math.hypot(ox, oz) < 1.3) c += 6;
      }
      if (c < bestC) { bestC = c; best = [ahead, lat]; }
    }
    this.tv = best;
  }

  /** Arbres et rochers à moins de 4,5 m du point a, ou de 2,2 m de la visée de a vers b (tuiles de végétation du terrain). */
  _trees(ax, az, bx, bz) {
    const levels = this.world.terrain.levels, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, seen = new Set();
    let n = 0;
    for (const t of [0, 0.5, 1]) {
      const x = ax + dx * t, z = az + dz * t;
      for (const lv of levels || []) {
        const slot = lv.tiles.get(Math.floor(x / lv.size) + ',' + Math.floor(z / lv.size)), veg = slot && slot.ready && slot.data && slot.data.veg;
        if (!veg) continue;
        if (!seen.has(slot)) for (let i = 0; i < veg.length; i += 10) {
          const ex = veg[i] - ax, ez = veg[i + 2] - az, k = clamp((ex * dx + ez * dz) / l2, 0, 1), d2 = (ex - dx * k) ** 2 + (ez - dz * k) ** 2;
          const e2 = ex * ex + ez * ez;   // sur la ligne, contre la caméra, ou devant elle à moins de neuf mètres (ses branches rempliraient l'image)
          if (d2 < 4.8 || e2 < 20 || (e2 < 81 && ex * dx + ez * dz > 0.7 * Math.sqrt(e2 * l2))) n++;
        }
        seen.add(slot);
        break;
      }
    }
    return n;
  }

  /** Coût d'une place en zone humide, où les roseaux montent plus haut que la caméra. */
  _reeds(x, z) {
    const T = this.world.terrain, slot = T.fineTile && T.fineTile(x, z);
    if (!slot) return 0;
    const C = window.B3D.Landscape.COVER, d = slot.data, m = d.seg, st = d.size / m;
    let c = 0;
    for (let k = 0; k < 25; k++) {
      const i = clamp(Math.round((x - d.x0) / st) + (k % 5) - 2, 0, m), j = clamp(Math.round((z - d.z0) / st) + ((k / 5) | 0) - 2, 0, m), v = d.cover[j * (m + 1) + i];
      if (v === C.WETLAND || v === C.BED) c += 2.5;
    }
    return Math.min(12, c);
  }

  /**
   * f : le coureur suivi {s (abscisse de Bike3D), lat (m, + à droite), v (m/s), lean (rad), head (y de la tête, m au-dessus de la route)}.
   * dt : secondes réelles.
   */
  update(dt, f) {
    this.time += dt;
    const P = this.world.path, S = this.S, tgt = _t, look = this.look;
    const q = P.sample(f.s, _a), grade = q.grade;
    const px = q.x + q.rx * f.lat, pz = q.z + q.rz * f.lat, py = q.y + 0.04, tx = q.tx, tz = q.tz, rx = q.rx, rz = q.rz;
    if (this.cut) { S.v.set(f.v); S.acc.set(0); this._v = f.v; }
    // vitesse et accélération lissées : recul de la caméra, focale
    const acc = clamp((f.v - this._v) / Math.max(dt, 1e-3), -6, 6);
    this._v = f.v;
    const v = S.v.step(f.v, 3, dt), ac = S.acc.step(acc, 2.5, dt);
    if (CAMERAS[this.index].id === 'auto' && !this.scene) {
      this.autoT -= dt;
      if (this.autoT <= 0) {
        this.autoMode = this._pick(f, grade);
        this.autoT = 9 + Math.random() * 9;
        this._cut();
      }
    }
    let mode = this.mode;
    if (mode === 'roadside') {
      // sans place dégagée, la moto TV prend le relais ; on en cherche une autre soixante mètres plus loin
      const r = this.road, tv = r && r.x === undefined;
      if (!r || f.s - r.s > 16 || r.s - f.s > 300 || (!tv && this._spoiled(r))) {
        this.road = this._place(f) || { s: f.s + 44 };
        if (!(tv && this.road.x === undefined)) this.cut = true;
      }
      if (this.road.x === undefined) mode = 'tv';
    }
    const R = RIG[mode];
    const fresh = this.cut, T = this.time;
    if (fresh) this._frame(mode, f, q);
    const go = (k, x, w) => (fresh ? S[k].set(x) : S[k].step(x, w, dt));
    let mm = R.mm, roll = 0, focusY = 1.0, sharp = 0, clip = 0;
    const curv = P.sample(f.s + 8 + v * 0.7, _b).curv;

    if (mode === 'chase') {
      // derrière lui, dans le repère de la route ; décalée vers le milieu de la chaussée : le coureur n'est pas au centre, et la ligne de la
      // route part de l'autre côté vers l'horizon
      const back = go('back', 3.9 + Math.min(1.5, v * 0.05) + clamp(ac * 0.45, -0.5, 1.1), 3);
      const out = Math.sign(f.lat) * Math.max(0, Math.abs(f.lat) - 2); // sur le bas-côté (sortie de route, chute) : elle le suit
      const lat = go('lat', f.lat * 0.75 + out * 0.6 - clamp(f.lat * 0.5, -0.35, 0.35) - clamp(curv * 14, -0.5, 0.5), 2.2);
      const up = go('up', 1.62 + clamp(-grade, -0.05, 0.12) * 2.5, 2);
      const b = P.sample(f.s - back, _b);
      tgt.set(b.x + b.rx * lat, Math.max(b.y, py - back * 0.25) + up, b.z + b.rz * lat);
      // le regard va chercher le virage : plus loin quand on roule vite
      const a = P.sample(f.s + go('ahead', 7 + v * 0.75, 2), _b);
      const ax = a.x + a.rx * lat * 0.6 - px, az = a.z + a.rz * lat * 0.6 - pz, ay = a.y + 0.1 - py;
      look.set(px + go('lx', ax, 4), py + go('ly', ay, 3), pz + go('lz', az, 4));
      mm = R.mm - 3.5 * clamp((v - 9) / 11, 0, 1) - 1.5 * clamp(ac * 0.6, 0, 1);
      roll = clamp(curv * v * v * 0.006, -0.035, 0.035);
    } else if (mode === 'tv') {
      // moto devant, de trois quarts ; le coureur est aux deux tiers de l'image et roule vers le tiers vide
      this._spot -= dt;
      if (fresh || this._spot <= 0) { this._spot = 0.8; this._tvSpot(f, px, pz, fresh); }
      const ahead = go('ahead', this.tv[0] + sway(T * 0.11, 3) + clamp(ac * 0.8, -1.2, 1.2), 1.3);
      const lat = go('lat', this.tv[1] + 0.25 * sway(T * 0.17, 4), 1.3);
      const a = P.sample(f.s + ahead, _b);
      tgt.set(a.x + a.rx * lat, a.y + go('up', 1.45 + 0.2 * sway(T * 0.13, 5), 1.6), a.z + a.rz * lat);
      _d.set(px - tgt.x, 0, pz - tgt.z);
      const dist = _d.length(), third = 0.045 * dist * -Math.sign(lat);   // décalage du regard, dans le plan de l'image
      _d.divideScalar(dist);
      look.set(px + _d.z * -third, py + 0.95, pz + _d.x * third);
      mm = clamp(dist * 5.2, 28, 72) + 3 * sway(T * 0.09, 6);
    } else if (mode === 'heli') {
      const ang = this.orbit + T * 0.045, r = 125;
      tgt.set(px + Math.cos(ang) * r, py + 72 + 6 * sway(T * 0.05, 7), pz + Math.sin(ang) * r);
      look.set(px + tx * 5, py + 1, pz + tz * 5);
      mm = R.mm + 8 * sway(T * 0.06, 8);
    } else if (mode === 'rider') {
      // caméra sur le casque : elle suit la tête (penchée, tremblée par la route) et regarde la route, le cintre au bas de l'image
      // (repère du vélo, qui penche avec la pente : en côte, une verticale passerait devant le guidon)
      const head = (f.head || 1.55) + 0.05, cg = 1 / Math.hypot(1, grade), sg = grade * cg, ahead = 0.04 + STAND_FWD * (f.stand || 0), fwd = ahead * cg - head * sg;
      const lat = Math.sin(f.lean || 0) * head;
      tgt.set(px + tx * fwd + rx * lat, py + (head * cg + ahead * sg) * Math.cos(f.lean || 0), pz + tz * fwd + rz * lat);
      mm = R.mm - 1.5 * clamp((v - 10) / 10, 0, 1);
      // le cap va chercher le virage ; l'inclinaison place toujours les cocottes (HOODS) à la même hauteur, au bas de l'image
      const b = P.sample(f.s + 7 + v * 0.35, _b), hx = go('lx', b.x + b.rx * f.lat * 0.5 - px, 5), hz = go('lz', b.z + b.rz * f.lat * 0.5 - pz, 5), hl = Math.hypot(hx, hz) || 1;
      const down = Math.atan2(head - HOODS[1], HOODS[0] - 0.04 - 0.6 * (ahead - 0.04)) - Math.atan(HOODS_Y * SENSOR_H / (2 * (fresh ? mm : S.mm.x))), pitch = go('ly', Math.atan(grade), 4) - down;
      look.set(tgt.x + hx / hl * Math.cos(pitch), tgt.y + Math.sin(pitch), tgt.z + hz / hl * Math.cos(pitch));
      roll = -(f.lean || 0) * 0.55;
    } else if (mode === 'roadside') {
      // posée : l'opérateur suit le coureur, avec un peu d'avance, et cadre toujours le même champ autour de lui
      tgt.set(this.road.x, this.road.y, this.road.z);
      const d = Math.hypot(px - tgt.x, pz - tgt.z);
      look.set(px + go('lx', tx * 0.5, 3), py + 0.95, pz + go('lz', tz * 0.5, 3));
      mm = clamp(focalOf(2 * Math.atan(1.9 / Math.max(d, 1)) * 180 / Math.PI), 20, 135);
    } else if (mode === 'face') {
      // de face, un peu de côté : du casque aux roues, les bras levés compris (écran en hauteur : c'est l'envergure qui compte)
      const ahead = go('ahead', 7 + 0.3 * sway(T * 0.12, 3), 2), a = P.sample(f.s + ahead, _b), lat = go('lat', f.lat * 0.7 + this.side * 1.1 + 0.2 * sway(T * 0.1, 4), 1.5);
      tgt.set(a.x + a.rx * lat, Math.max(a.y, py) + 1.35, a.z + a.rz * lat);
      look.set(px, py + 1.12, pz);
      mm = clamp(focalOf(2 * Math.atan(Math.max(1.55, 1.15 / (this.cam.aspect || 1.6)) / ahead) * 180 / Math.PI), 14, 70);
    } else if (mode === 'line') {
      // posée après la ligne, au bord de la chaussée : ceux qui arrivent lui font face, ceux qui sont arrêtés sont derrière elle
      const W = this.world, end = W.toS(W.pyrLen), a = P.sample(end + 26, _b), lat = this.side * (W.halfAt(end + 26) + 0.35);
      tgt.set(a.x + a.rx * lat, a.y + 2.3, a.z + a.rz * lat);
      const b = P.sample(end - 6, _b);
      look.set(b.x, b.y + 1.5, b.z);
      sharp = Math.hypot(look.x - tgt.x, look.z - tgt.z);
      mm = clamp(focalOf(2 * Math.atan(3.6 / sharp) * 180 / Math.PI), 20, 85) + 2 * sway(T * 0.07, 6);
    } else if (mode === 'photo') {
      // photo finish : l'objectif est dans le plan de la ligne, elle est donc au milieu de l'image ; ce qui est au bord de la route (barrières, public, arche) est coupé (clip)
      const W = this.world, end = W.toS(W.pyrLen), a = P.sample(end, _b), half = W.halfAt(end), out = half + 7;
      const up = (sd) => this.ground(a.x + a.rx * sd * out, a.z + a.rz * sd * out) - a.y, sd = W.anneau ? -1 : up(this.side) > up(-this.side) + 1.5 ? -this.side : this.side;
      this.from = sd;                                          // à droite de la route, ils arrivent par la gauche de l'image
      tgt.set(a.x + a.rx * sd * out, a.y + 3.1, a.z + a.rz * sd * out);
      look.set(a.x, a.y + 0.85, a.z);
      const d = tgt.distanceTo(look); clip = d * (1 - (half + 0.2) / out);
      mm = focalOf(2 * Math.atan(Math.max(1.35, this.wide / (this.cam.aspect || 1.6)) / d) * 180 / Math.PI);
    } else {
      // drone : au-dessus et devant, le regarde arriver
      const a = P.sample(f.s + go('ahead', 19 + 3 * sway(T * 0.06, 9), 1.2), _b);
      const lat = go('lat', this.side * (4.5 + 1.5 * sway(T * 0.07, 10)), 1.2);
      tgt.set(a.x + a.rx * lat, a.y + go('up', 9.5 + 2 * sway(T * 0.05, 11), 1.2), a.z + a.rz * lat);
      look.set(px + rx * -this.side * 0.8, py + 1.2, pz + rz * -this.side * 0.8);
    }

    // l'angle et la distance choisis par le joueur
    const mine = !clip && this.hand.step(this.scene ? 'scene' : this.id === 'auto' ? 'auto' : mode, mode, fresh, dt);
    if (!clip) mm = this.hand.apply(tgt, look, _s.set(px, py + 1, pz), mm);
    if (mine && sharp) sharp = Math.hypot(look.x - tgt.x, look.z - tgt.z);

    // ni sous le terrain ni sous la route ; le relief ne cache pas le coureur (vérifié quatre fois par seconde)
    const gy = this.ground(tgt.x, tgt.z);
    const clear = mode === 'heli' && !mine ? 45 : 0.55;
    if (tgt.y < gy + clear && !clip) tgt.y = gy + clear;
    this._los -= dt;
    if (fresh || this._los <= 0) { this._los = 0.25; this._lift = mode === 'rider' || mode === 'roadside' || mode === 'line' || clip ? 0 : Math.min(90, this.blocked(tgt.x, tgt.y, tgt.z, px, py + 1.2, pz, mode === 'heli' ? 18 : 0)); }
    tgt.y += fresh ? this.lift.set(this._lift) : this.lift.step(this._lift, 2, dt);

    const cam = this.cam, ph = this.photo;
    this.pos.copy(tgt);
    cam.position.copy(tgt);
    cam.up.copy(_up);
    cam.lookAt(look);
    if (roll || !fresh) cam.rotateZ(-go('roll', roll, 5));

    // secousses : main de l'opérateur, route (selon la vitesse et le revêtement ; celles de la moto et du casque plus que des autres), chocs
    const hit = this.trauma.step(dt), carried = mode === 'chase' ? 0.45 : mode === 'tv' ? 0.3 : mode === 'rider' ? 1 : 0;
    const rough = carried * clamp(v / 9, 0, 1.4) * (0.0009 + 0.0062 * this.shake), k = 22 / mm + 0.25;   // au téléobjectif, un même tremblement se voit plus
    const rot = (seed) => R.hand * k * sway(T * 0.9, seed) + rough * k * sway(T * 11, seed + 7) + hit * (carried + 0.15) * 0.05 * k * sway(T * 16, seed + 13);
    cam.rotateX(rot(20)); cam.rotateY(rot(30)); cam.rotateZ(rot(40) * 0.6);
    if (carried) cam.translateY((rough * 1.6 + hit * carried * 0.05) * sway(T * 13, 60));

    // la caméra physique : focale (l'objectif respire), mise au point sur le coureur
    ph.focal = go('mm', mm, mode === 'roadside' ? 6 : 1.8);
    ph.aperture = R.f; ph.shutter = R.t; ph.distort = R.distort;
    ph.focus = Math.max(0.5, mode === 'rider' ? 12 : go('focus', sharp || Math.hypot(px - tgt.x, py + focusY - tgt.y, pz - tgt.z), 6));
    const fov = fovOf(ph.focal), near = clip || (mode === 'rider' ? 0.34 : 0.25);   // vue cycliste : rien des manches ni du buste, tout près de l'objectif
    if (Math.abs(cam.fov - fov) > 0.002 || cam.near !== near) { cam.fov = fov; cam.near = near; cam.updateProjectionMatrix(); }
    if (fresh) { this.cut = false; this.engine.cut = true; }
    return mode;
  }

  /** Début d'un plan : le côté d'où l'on filme. Le soleil éclaire le visage de trois quarts plutôt que le dos. */
  _frame(mode, f, q) {
    const A = this.world.atmo, L = A ? A.lightDir : null;
    const sun = L ? L.x * q.rx + L.z * q.rz : 0;
    this.side = mode === 'tv' || mode === 'drone' || mode === 'face' || mode === 'photo' ? (Math.abs(sun) > 0.15 ? Math.sign(sun) : f.lat > 0 ? -1 : 1) : this.side;
    // hélicoptère : du côté du soleil, à 50° de lui, pour garder du relief dans les ombres
    this.orbit = (L ? Math.atan2(L.z, L.x) + 0.9 : 0) - this.time * 0.045;
  }
}
