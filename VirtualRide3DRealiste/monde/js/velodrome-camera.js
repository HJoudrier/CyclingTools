/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — caméras du vélodrome, même interface que js/cameras.js (Director) : derrière le coureur, dans ses yeux, moto TV devant lui,
   centre de la piste (la caméra tourne sur elle-même et suit au téléobjectif), tribunes, câble au-dessus de la piste, réalisation automatique ; et deux plans que
   choisit la course : le vainqueur de face, la ligne d'arrivée, et la photo finish. Aucune ne traverse la piste ni la balustrade. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { Spring, Trauma, sway } from './camkit.js';
import { Hand } from './camera-hand.js';
import { fovOf, focalOf, PhotoCamera } from './post/photo.js';
import { leanOf, plankOf } from './velodrome.js';
import { RIM, WALK, DEEP, STEP, rimAt } from './velodrome-hall.js';

export const TRACK_CAMERAS = [
  { id: 'chase', name: trad('Poursuite') }, { id: 'infield', name: trad('Centre de la piste') }, { id: 'stands', name: trad('Tribunes') }, { id: 'tv', name: trad('De face') },
  { id: 'cable', name: trad('Caméra volante') }, { id: 'rider', name: trad('Vue cycliste') }, { id: 'auto', name: trad('Réalisation automatique') },
];
const RIG = { chase: [21, 0.0012], infield: [60, 0.0012], stands: [48, 0.001], tv: [46, 0.0018], cable: [30, 0.0012], rider: [15, 0.0028], face: [52, 0.0016], line: [40, 0.001], photo: [50, 0] };
const T = () => globalThis.PYR.velodrome, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _p = {}, _m = new THREE.Vector3(), _l = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class TrackDirector {
  constructor(engine, world) {
    this.engine = engine; this.world = world; this.cam = engine.camera; this.photo = engine.photo || new PhotoCamera();
    this.hand = new Hand(); this.index = 0; this.autoMode = 'chase'; this.autoT = 0; this.cut = true; this.scene = this.star = null; this.refused = false; this.shake = 0; this.time = 0;
    this.trauma = new Trauma(); this.S = {}; for (const k of ['s', 'h', 'mm', 'roll', 'up', 'x', 'y', 'z', 'v', 'back']) this.S[k] = new Spring();
    this.spot = 0; this.hot = 0; this.wide = 3;
  }
  get mode() { if (this.scene) return this.scene; const m = TRACK_CAMERAS[this.index].id; return m === 'auto' ? this.autoMode : m; }
  get fov() { return this.cam.fov; }
  name() { return TRACK_CAMERAS[this.index].name; }
  get id() { return TRACK_CAMERAS[this.index].id; }
  get list() { return TRACK_CAMERAS; }
  play(scene, star) {
    if (!scene) this.refused = false;
    if (scene && this.refused) return;
    if (scene !== this.scene || (scene === 'face' && this.star && star && star.id !== this.star.id)) this._cut();
    this.scene = scene || null; this.star = scene === 'face' ? star : null;
  }
  next() { if (this.scene) { this.scene = this.star = null; this.refused = true; this._cut(); return; } this.index = (this.index + 1) % TRACK_CAMERAS.length; this._cut(); this.autoT = 0; }
  set(id) { const i = TRACK_CAMERAS.findIndex((c) => c.id === id); if (i >= 0) { if (this.scene) { this.scene = this.star = null; this.refused = true; } this.index = i; this._cut(); this.autoT = 0; } }
  _cut() { this.cut = true; this.hand.cut(); }
  impulse(f) { this.trauma.add(f); }

  /** Point de la piste à l'abscisse s, h m de planches, levé de up le long de la normale des planches (tilt : part de cette normale). */
  _at(s, h, up, out, tilt = 0) {
    const q = T().at(s, h, _p), b = h > 0 ? q.bank * tilt : 0;
    return out.set(q.x - q.rx * Math.sin(b) * up, q.y + Math.cos(b) * up, q.z - q.rz * Math.sin(b) * up);
  }

  /** Ramène le point c dans la salle : au-dessus des planches et des têtes du public, sous le toit, à côté du cube d'affichage. */
  _inside(c) {
    const V = T(); let s = 0, best = 1e9;
    for (let i = 0; i < 50; i++) { const q = V.at(i * V.L / 50, V.BLACK, _p), d = (c.x - q.x) ** 2 + (c.z - q.z) ** 2; if (d < best) { best = d; s = i * V.L / 50; } }
    let q, lat = 0;
    for (let i = 0; i < 4; i++) { q = V.at(s, V.BLACK, _p); const x = c.x - q.x, z = c.z - q.z; lat = x * q.rx + z * q.rz; s += (x * q.tx + z * q.tz) / Math.max(0.3, 1 + q.curv * lat); }
    const cb = Math.cos(q.bank), rim = rimAt(s), out = lat - (V.WIDTH - V.BLACK) * cb, last = WALK + (RIM - rim) * DEEP / STEP + 1.4;
    if (out > last) { c.x -= q.rx * (out - last); c.z -= q.rz * (out - last); }
    const D = Math.min(out, last), low = lat < -V.BLACK * cb ? 0.4 : out < 0 ? (lat / cb + V.BLACK) * Math.sin(q.bank) + 0.45 + 1.6 * clamp(1 + out, 0, 1) : rim + 2.05 + Math.max(0, D - WALK) * STEP / DEEP;
    c.y = clamp(c.y, low, 13.4);
    if (Math.abs(c.x) < 6.5 && Math.abs(c.z) < 6.5) c.y = Math.min(c.y, 8);
  }

  update(dt, f) {
    this.time += dt;
    const W = this.world, S = this.S, cam = this.cam, E = this.engine, V = T(), h = plankOf(f.s, f.lat || 0), v = f.v || 0;
    if (!this.scene && TRACK_CAMERAS[this.index].id === 'auto') {
      this.autoT -= dt;
      if (this.autoT < 0) {
        const L = this.hot > 0.6 ? ['chase', 'tv', 'infield', 'cable', 'chase'] : ['chase', 'infield', 'stands', 'tv', 'cable', 'infield', 'rider'], n = L.filter((x) => x !== this.autoMode);
        this.autoMode = n[Math.floor(Math.random() * n.length)]; this.autoT = 7 + Math.random() * 8; this._cut();
      }
    }
    const m = this.mode, R = RIG[m], cut = this.cut; let mm = R[0], roll = 0, near = 0.15;
    if (cut) { S.s.set(0); S.h.set(h); S.v.set(v); S.roll.set(leanOf(f.s, h, v)); this.spot = (this.spot * 7 + 3) % 11; }
    S.v.step(v, 3, dt); S.h.step(h, m === 'chase' ? 7 : 4, dt); S.roll.step(leanOf(f.s, h, v), 8, dt);
    const lag = clamp((v - S.v.x) * 0.5, -1, 1.6), hs = S.h.x;
    const me = this._at(f.s, h, 0.95, _m, 0.85); _l.copy(me);
    if (m === 'rider') {
      // les yeux du coureur : la tête penche avec le vélo, un peu moins
      const lean = f.lean === undefined ? S.roll.x : f.lean, q = V.at(f.s, h, _p), ahead = 0.3 + 0.13 * (f.stand || 0), head = 1.4 + 0.08 * (f.stand || 0);
      _c.set(q.x + q.rx * Math.sin(lean) * head + q.tx * ahead, q.y + Math.cos(lean) * head, q.z + q.rz * Math.sin(lean) * head + q.tz * ahead);
      this._at(f.s + 2.7 + v * 0.04, h, 0.22, _l, 0.8); roll = lean * 0.55; near = 0.3;     // rien du buste ni des manches, tout près de l'objectif
    } else if (m === 'chase') {
      // des coureurs dans sa roue : elle monte pour voir par-dessus
      let n = 0; for (const o of (W.riders && W.riders.list) || []) { const d = f.s - o.s; if (d > 0.8 && d < 7.5 && Math.abs(o.lat - (f.lat || 0)) < 0.9) n++; }
      const pk = cut ? S.up.set(Math.min(1, n / 2)) : S.up.step(Math.min(1, n / 2), 1.8, dt), back = 4.7 + 0.6 * lag + 0.03 * v + 0.9 * pk;
      this._at(f.s - back, Math.max(0.2, hs + 0.15), 1.75 + 1.15 * pk, _c, 0.72);
      this._at(f.s + 6 + 0.25 * v - 3 * pk, hs, 0.75, _l, 0.7); roll = S.roll.x * 0.42; mm = 21 - 2.2 * clamp((v - 13) / 8, 0, 1);
    } else if (m === 'tv' || m === 'face') {
      // de l'intérieur, sur la zone de sécurité : personne ne passe entre elle et lui
      const far = m === 'face' ? 5.2 : 6.2;
      this._at(f.s + far + 0.1 * v, -1.9, 1.25, _c); mm *= clamp((hs + 5) / 6, 0.95, 1.5); roll = -S.roll.x * 0.3;
      if (cut) S.mm.set(mm);
    } else if (m === 'infield') {
      const ang = this.spot % 3 - 1; _c.set(ang * 11, 2.3, 2 * (this.spot % 2) - 1); const d = _c.distanceTo(me); mm = clamp(d * 1.75, 34, 95);
    } else if (m === 'stands') {
      // place assise dans les gradins, de l'autre côté de l'arrivée ou en haut du virage ; elle change à chaque plan
      const s0 = [0, 62, 130, 190][this.spot % 4], q = V.at(s0, V.WIDTH, _p); _c.set(q.x + q.rx * 7, Math.max(q.y + 5.4, RIM - 1.6), q.z + q.rz * 7); mm = clamp(_c.distanceTo(me) * 1.05, 30, 85);
    } else if (m === 'cable') {
      // câble tendu au-dessus de la corde : elle glisse un peu derrière, plus haut
      const q = V.at(f.s - 9, 0.2, _p); _c.set(q.x - q.rx * 4.2, 6.2, q.z - q.rz * 4.2); this._at(f.s + 1.5, hs, 0.6, _l, 0.6);
    } else if (m === 'line') {
      // contre la balustrade, au-dessus des coureurs : la cloche et le compte-tours du plateau ne cachent pas la sortie du virage
      this._at(15, 6.3, 1.9, _c); this._at(-9, 1.6, 0.7, _l, 0.3); mm = 40;
    } else if (m === 'photo') {
      // dans le plan de la ligne, depuis le plateau : elle est au milieu de l'image
      const q = V.at(0, 0, _p); _c.set(q.x - q.rx * 7, 2.7, q.z - q.rz * 7); this._at(0, 1.2, 0.8, _l, 0.4);
      const d = _c.distanceTo(_l); mm = focalOf(2 * Math.atan(Math.max(1.5, this.wide / (cam.aspect || 1.6)) / d) * 180 / Math.PI); near = 3;
    }
    // l'angle et la distance choisis par le joueur, sans traverser la piste, le public ni le toit
    const mine = m !== 'photo' && this.hand.step(this.scene ? 'scene' : this.id === 'auto' ? 'auto' : m, m, cut, dt), wide = m === 'photo' ? 1 : this.hand.apply(_c, _l, me, mm) / mm;
    if (mine && !this.hand.turned) this._inside(_c);
    if (cut) S.mm.set(mm); else S.mm.step(mm, 3, dt);
    // suivi : les caméras posées visent avec un léger retard, comme un opérateur
    const still = m === 'infield' || m === 'stands';
    if (still) { if (cut) { S.x.set(_l.x); S.y.set(_l.y); S.z.set(_l.z); } _l.set(S.x.step(_l.x, 16, dt), S.y.step(_l.y, 9, dt), S.z.step(_l.z, 16, dt)); }
    cam.position.copy(_c); cam.up.copy(UP);
    const hand = R[1] * (1 + 2 * this.trauma.step(dt) * 9), t = this.time;
    _d.copy(_l).sub(_c); const l = _d.length(); _u.crossVectors(_d, UP).normalize();
    _l.addScaledVector(_u, l * hand * sway(t * 0.9, 1)).addScaledVector(UP, l * hand * sway(t * 0.8, 2));
    cam.lookAt(_l); cam.rotateZ(-roll);
    const focal = S.mm.x * wide, fov = fovOf(focal);
    cam.near = near; cam.fov = Math.abs(cam.fov - fov) > 0.02 ? fov : cam.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const P = this.photo; P.focal = focal; P.aperture = m === 'infield' || m === 'face' ? 2.8 : 4; P.shutter = 1 / 240; P.distort = 0; P.focus = _c.distanceTo(me);
    if (cut) { E.cut = true; this.cut = false; }
    return m;
  }
}
