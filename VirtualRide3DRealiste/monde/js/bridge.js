/* Virtual Ride 3D Réaliste — vue pilotée par PaceYourRide (index.html?pyr), protocole version 1
   (l'autre bout : Commun/js/jeu/view3d.js) : PaceYourRide simule la course, cette vue la montre.

   PaceYourRide → vue (messages pyr3d: 1)
     course : {key, name, seed, lat[], lng[], ele[], length, cps, feed, surfaces, roadW, me: {name, color, gear}, cp}
     frame  : {t, k, run, me, riders: [{id, name, color, sex, kind, s, y, v, P, w, dr, st, fin, ft (heure de passage sur la ligne), pl (place des trois premiers),
              al (2ᵉ ou 3ᵉ, le gagnant est de son équipe)}],
              rt (horloge de la course : t s'arrête avec le joueur),
              cel (célébration du gagnant : celebrations.js), env: {hour, doy, T, rain, ws, wd, gust, rh, wet}}
     gear   : {gear}           (équipement du joueur : vélo, roues, position, tenue)
     cmd    : {cmd: 'camera' (id : cette caméra, sinon la suivante) | 'camlock' | 'camreset' | 'sound' | 'reroll' | 'hud', on}
              {cmd: 'dire', text, sub, ms} : annonce dans le casque (js/vr.js, toast)
              {cmd: 'film', on} : rejouer l'arrivée (js/arrival-film.js), ou couper le film
   vue → PaceYourRide
     hello  : prête à recevoir le parcours (chaque seconde tant qu'il n'est pas arrivé)
     status : {state: 'building' | 'ready' | 'error', seed, text, cam (rang), cams (caméras offertes), camId, camLock (angle verrouillé), camMoved (réglée à la main), sound}
     film   : {on} (le film de l'arrivée commence ; il est fini, ou il n'y a rien à montrer)
     key    : {key, code, shift, ctrl, alt, meta} (touches renvoyées au jeu ; C change de caméra ici) */
import { trad } from './langue.js';
import { glide } from './attitude.js';
import { posOf } from './rider-anim.js';
import { nameOf } from './celebrations.js';
import { Arrival, WHEEL } from './arrival-film.js';

const V = 1;
const MAX_AGE = 0.3;     // s réelles : au-delà, on ne prolonge plus le mouvement depuis la dernière image reçue
const SNAP = 40;         // m : saut plus grand (reprise, nouveau départ) : on se place directement
const LANES = [0, 0.75, -0.75, 1.5, -1.5, 2.2, -2.2];
const KIND_ICON = { avatar: '🎮 ', trainer: '🏠 ', road: '🚴 ', bot: '', ghost: '👻 ' };
const POSES = ['relax', 'hoods', 'aero', 'drops', 'tuck', 'stand', 'sprint'];      // positions en course : Commun/js/engine/posture.js
const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);

/** Voies des coureurs sans position latérale (comme Bike3D) : chacun garde la sienne si elle est libre. */
export function assignLanes(list) {
  const placed = [];
  list.sort((a, b) => b.sT - a.sT);
  for (const o of list) {
    const cur = o.laneT === undefined ? 0 : o.laneT;
    const lim = Math.max(0, o.half - 0.4);
    let best = null, bestC = Infinity, any = 0, anyC = Infinity;
    for (const ln of LANES) {
      if (Math.abs(ln) > lim) continue;
      const c = Math.abs(ln - cur) + Math.abs(ln) * 0.15;
      if (c < anyC) { anyC = c; any = ln; }
      let busy = false;
      for (const p of placed) if (Math.abs(p.sT - o.sT) < 1.9 && Math.abs(p.laneT - ln) < 0.6) { busy = true; break; }
      if (busy) continue;
      if (c < bestC) { bestC = c; best = ln; }
    }
    o.laneT = best === null ? any : best;
    placed.push(o);
  }
}

/** Temps qu'il fait d'après la pluie (mm/h), la température et les rafales (avec un peu d'hystérésis), comme Bike3D. */
export function weatherOf(env, cur) {
  const r = num(env.rain, 0), wet = cur === 'pluie' || cur === 'orage' || cur === 'neige';
  if (r >= (wet ? 0.15 : 0.3)) return num(env.T, 10) <= 1 ? 'neige' : r >= (cur === 'orage' ? 5 : 7) && num(env.gust, 0) > 12 ? 'orage' : 'pluie';
  if (r > 0.02 || num(env.rh, 0) > 92) return 'nuageux';
  return cur === 'nuageux' && r > 0 ? 'nuageux' : 'soleil';
}

/**
 * Abscisse affichée d'un coureur : elle rejoint en douceur celle du jeu (sT), se place directement après un grand saut (reprise, nouveau
 * départ), et ne recule pas quand une image arrivée en retard corrige un mouvement prolongé trop loin : elle attend d'être rattrapée.
 */
export function follow(a, sT, dt) {
  if (Math.abs(sT - a) > SNAP) return sT;
  return sT < a && a - sT < 3 ? a : a + (sT - a) * (1 - Math.exp(-dt / 0.08));
}

const _pa = {}, _pb = {};
/** Courbure de la route dessinée à l'abscisse s (1/m, > 0 à droite), sur les huit mètres autour du coureur. */
export function bendAt(path, s) { const a = path.sample(s - 4, _pa), b = path.sample(s + 4, _pb); return Math.asin(Math.max(-1, Math.min(1, a.tx * b.tz - a.tz * b.tx))) / 8; }

export class Bridge {
  constructor(app) {
    this.app = app;
    this.embedded = window.parent !== window;
    this.hostWin = this.embedded ? window.parent : window.opener;
    document.body.classList.toggle('dans-jeu', this.embedded);   // la page qui l'accueille a ses propres boutons (menu, caméra, son)
    this.key = null;
    this.fr = null; this.frAt = 0; this.timeK = 0;
    this.ready = false;
    this.cast = new Map();
    this.me = null;
    this.hudOn = /[?&]hud=1/.test(location.search) || !this.embedded;
    this.soundOn = !this.embedded;
    this.list = [];
    this.film = null;                                          // le film de l'arrivée, quand il passe
    this.arrival = new Arrival(this.filmRules());
  }

  start() {
    window.addEventListener('message', (e) => this.onMessage(e));
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('keyup', (e) => this.onKeyUp(e), true);
    // le son ne démarre qu'après un geste ; les gestes sur la vue règlent la caméra (main.js, camera-hand.js)
    let down = false;
    const canvas = this.app.engine.renderer.domElement;
    for (const t of ['touchend', 'click']) window.addEventListener(t, () => this.wakeSound(), true);
    window.addEventListener('pointerdown', (e) => { this.wakeSound(); down = e.target === canvas; });
    window.addEventListener('pointerup', () => {
      if (!down || !this.ready) return;
      down = false;
      if (this.embedded) this.post({ type: 'touch' });      // la page profite du geste pour passer en plein écran (téléphone)
    });
    this.app.setSound(false);
    this.app.sound.onState = () => this.status();
    $('hud').classList.toggle('hidden', true);
    if (!this.hostWin) {
      this.app.progress(0, trad('Cette vue s\'ouvre depuis l\'écran de course de Course 3D réaliste (Wattlas).'));
      return;
    }
    this.app.progress(0, trad('En attente du parcours de Wattlas…'));
    const hello = () => { if (!this.key) { this.post({ type: 'hello' }); setTimeout(hello, 1000); } };
    hello();
  }

  /** Dans un geste du joueur : le son démarre, si le navigateur l'attendait. Appelé aussi par la page qui accueille la vue (view3d.js), dont les
   *  boutons sont par-dessus : Safari n'ouvre le son que pendant le geste lui-même. */
  wakeSound() { if (this.soundOn && !this.app.sound.playing) this.app.setSound(true); }

  post(msg) {
    if (!this.hostWin) return;
    try { this.hostWin.postMessage(Object.assign({ pyr3d: V }, msg), '*'); } catch (e) { /* fenêtre fermée */ }
  }

  status(extra) {
    const d = this.app.director;
    this.post(Object.assign({ type: 'status', state: this.ready ? 'ready' : 'building', seed: this.seed, cam: d ? d.index : 0, cams: d ? d.list : [], camId: d ? d.id : '', camLock: !!d && d.hand.locked, camMoved: !!d && d.hand.moved, sound: this.soundOn, playing: this.app.sound.playing, vr: this.app.vr.supported,
      bench: this.ready && !!this.app.engine.Q.lite, real: !!(this.ready && this.app.world && this.app.world.landscape && this.app.world.landscape.real) }, extra || {}));
  }

  fail(text) { this.post({ type: 'status', state: 'error', text }); }

  onMessage(e) {
    const m = e.data;
    if (!m || m.pyr3d !== V || typeof m.type !== 'string') return;
    if (this.hostWin && e.source !== this.hostWin) return;
    if (m.type === 'course') this.onCourse(m);
    else if (m.type === 'frame') this.onFrame(m);
    else if (m.type === 'gear') this.setGear(m.gear);
    else if (m.type === 'cmd') this.onCmd(m);
  }

  onCmd(m) {
    if (m.cmd === 'camera') { if (this.ready) this.app.camera(typeof m.id === 'string' ? m.id : undefined); }
    else if (m.cmd === 'camlock') this.app.lockCamera(m.on);
    else if (m.cmd === 'camreset') this.app.resetCamera();
    else if (m.cmd === 'vr') { if (this.ready) this.app.vr.enter({ quiet: true }).then((ok) => { if (!ok) this.app.vr.arm(true); }); }
    else if (m.cmd === 'sound') { this.soundOn = m.on === undefined ? !this.soundOn : !!m.on; this.app.setSound(this.soundOn); }
    else if (m.cmd === 'reroll') { if (this.course && !this.building) this.build(this.course, (this.seed + 7919) % 1000000); }
    else if (m.cmd === 'hud') { this.hudOn = m.on === undefined ? !this.hudOn : !!m.on; $('hud').classList.toggle('hidden', !this.hudOn || !this.ready); }
    else if (m.cmd === 'film') { if (m.on) this.startFilm(); else this.endFilm(); return; }
    else if (m.cmd === 'dire') { if (this.app.vr.on) this.app.vr.toast(String(m.text || ''), String(m.sub || ''), m.ms); return; }
    else if (m.cmd === 'prefs') this.app.prefs();
    else if (m.cmd === 'bench') { if (m.on === false) this.app.benchOff(); else this.app.bench(); return; }
    this.status();
  }

  setGear(g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return;
    this.gear = g;
    if (this.app.riders && this.app.riders.setGear) this.app.riders.setGear(g);
  }

  onCourse(m) {
    if (!Array.isArray(m.lat) || !Array.isArray(m.lng) || m.lat.length < 2 || m.lat.length !== m.lng.length) { this.fail(trad('Parcours reçu illisible.')); return; }
    if (m.key && m.key === this.key) { this.setGear(m.me && m.me.gear); return; }
    if (this.building) { this.pending = m; return; }
    this.key = m.key || String(Date.now());
    const seed = (num(m.seed, 1234) >>> 0) % 1000000;
    this.build(m, seed);
  }

  async build(m, seed) {
    this.building = true;
    this.ready = false;
    this.course = m;
    this.seed = seed;
    this.status();
    const ele = Array.isArray(m.ele) ? m.ele : [];
    const points = m.lat.map((lat, i) => ({ lat: +lat, lon: +m.lng[i], ele: Number.isFinite(+ele[i]) && ele[i] !== null ? +ele[i] : null }));
    if (m.me && m.me.gear) this.gear = m.me.gear;
    const course = {
      name: String(m.name || trad('Parcours Wattlas')).slice(0, 80), points, seed, length: num(m.length, 0),
      surfaces: m.surfaces, roadW: m.roadW, cps: m.cps, feed: m.feed, me: Object.assign({}, m.me || {}, { gear: this.gear }),
    };
    // l'heure de départ sans météo datée : tirée de la graine (la même pour tous les joueurs d'une course en direct)
    this.baseHour = 9 + (seed % 800) / 100;
    try {
      const env = this.fr && this.fr.env ? this.fr.env : {};
      await this.app.buildWorld(course, { hour: Number.isFinite(env.hour) ? env.hour : this.baseHour, doy: Number.isFinite(m.doy) ? m.doy : Number.isFinite(env.doy) ? env.doy : undefined, amb: m.amb, epreuve: typeof m.epreuve === 'string' ? m.epreuve : '', paysage: typeof m.paysage === 'string' ? m.paysage : '' });
    } catch (e) {
      console.error(e);
      this.building = false;
      this.fail(e.message || String(e));
      this.app.fail(e.message || String(e));
      return;
    }
    this.world = this.app.world;
    this.film = null; this.arrival.reset(); this.legend();
    this.cast.clear();
    this.envSet = false;
    this.finished = false;
    this.sector = null;
    this.building = false;
    this.ready = true;
    $('hud').classList.toggle('hidden', !this.hudOn);
    this.status();
    if (this.pending) { const p = this.pending; this.pending = null; this.onCourse(p); }
  }

  onFrame(m) {
    if (!Array.isArray(m.riders)) return;
    this.fr = m;
    this.frAt = performance.now();
    this.timeK = m.run ? clamp(num(m.k, 1), 0, 100) : 0;
  }

  /** Abscisse de Bike3D d'un coureur (prolongée à sa vitesse depuis la dernière image) ; un arrivé roule encore après la ligne. */
  targetS(o, ext) {
    const run = !o.st;
    return this.world.toRide(num(o.s, 0) + (run ? num(o.v, 0) * ext : 0));
  }

  frame(dt) {
    const F = this.fr, W = this.world;
    if (!F || !W || !this.ready) return;
    const ext = Math.min(MAX_AGE, (performance.now() - this.frAt) / 1000) * this.timeK;
    const dtRace = dt * this.timeK;
    const lanes = [];
    const list = [];
    for (const o of F.riders) {
      let c = this.cast.get(o.id);
      const sT = this.targetS(o, ext);
      if (!c) { c = { id: String(o.id), s: sT, lat: 0, laneT: 0 }; this.cast.set(o.id, c); }
      c.sT = sT;
      c.s = follow(c.s, sT, dt);
      c.v = o.st ? 0 : num(o.v, 0);
      c.P = Number.isFinite(o.P) ? o.P : c.v > 1 ? 180 : 0;
      c.dr = num(o.dr, 0); c.w = o.w; c.hr = o.hr;        // réserve anaérobie et FC : battements de cœur (js/sound.js)
      c.po = POSES.includes(o.po) ? o.po : '';
      c.name = (KIND_ICON[o.kind] || '') + String(o.name || trad('Cycliste')).slice(0, 30);
      c.who = String(o.name || '');                                        // son nom seul, pour les commentateurs
      c.color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#6f6d66';
      c.bikeColor = /^#[0-9a-f]{6}$/i.test(o.bc) ? o.bc : undefined;      // peinture du cadre du joueur (choisie sur l'écran de jeu)
      c.kit = typeof o.kit === 'string' ? o.kit : '';                      // … et son maillot d'équipe
      c.kind = o.kind; c.sex = o.sex; c.fin = !!o.fin; c.st = !!o.st;
      c.pl = o.fin ? num(o.pl, 0) : 0; c.ally = !!o.al; c.ft = o.ft;       // place des trois premiers, et son temps
      c.half = W.halfAt(sT);
      if (Number.isFinite(o.y)) { const m = o.free ? c.half + 1.5 : c.half - 0.35; c.laneT = clamp(o.y, -m, m); }
      else lanes.push(c);
      list.push(c);
    }
    if (lanes.length) assignLanes(lanes);
    if (F !== this.kept) {
      this.kept = F;
      if (!this.film) this.arrival.add(num(F.rt, num(F.t, 0)), F.riders.map((o, i) => ({ id: list[i].id, fin: !!o.fin, ft: o.ft, pl: o.pl, ghost: o.kind === 'ghost', x: { s: W.toRide(num(o.s, 0)), lat: list[i].laneT, v: list[i].v, P: list[i].P, po: list[i].po, hdg: o.h, bank: o.b } })));
    }
    list.forEach((c, i) => { const o = F.riders[i]; glide(c, o, dt, dtRace, Number.isFinite(o.c) ? bendAt(W.path, c.s) - o.c : 0); });
    // position : celle de la course (Commun/js/engine/posture.js) ; pour un fantôme ou un joueur en direct, d'après son allure
    const cp = num(this.course && this.course.cp, 280), q = {};
    for (const c of list) {
      W.path.sample(c.s, q);
      c.pos = c.po || posOf(c, cp, q.grade);
      c.standing = c.pos === 'stand'; c.tuck = c.pos === 'tuck';
    }
    // le joueur en premier ; les fantômes à part (même rendu)
    const meId = String(F.me);
    list.sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : 0));
    this.me = list.find((c) => c.id === meId) || null;
    this.list = list;
    if (this.film) { this.runFilm(dt, F); return; }
    this.finale(dt);
    if (this.app.riders) { this.app.riders.cel = Number.isInteger(F.cel) ? F.cel : undefined; this.app.riders.set(list, meId, dt); }
    this.applyEnv(dt, F, dtRace);
    this.sectorCheck();
    if (this.me && this.me.fin && !this.finished) {
      this.finished = true;
      const cel = this.me.pl === 1 && nameOf(F.cel);
      this.app.toast(this.me.pl === 1 ? trad('🏆 Victoire !') + (cel ? trad('<small>Célébration : ') + cel + '</small>' : '') : trad('🏁 Arrivée !'), 3600);
    }
    if (this.hudOn) this.updateHud();
    // pour les fenêtres sans PaceYourRide visible : vitesse de défilement du temps
    if (this.app.weather) this.app.weather.raceK = this.timeK;
  }

  /**
   * Après l'arrivée du joueur : s'il a gagné, la caméra le prend de face ; sinon elle reste sur lui, jusqu'à son arrêt. Vient alors le film de l'arrivée, que le jeu
   * demande (startFilm). Ensuite elle se tourne vers la ligne pour les suivants. Dans un casque, elle ne bouge pas ; changer de caméra rend la main (cameras.js, play).
   */
  finale(dt) {
    const D = this.app.director, me = this.me;
    if (!D || !D.play) return;
    if (!me || !me.fin || (this.app.vr && this.app.vr.on)) { this.end = null; D.play(null); return; }
    const E = this.end || (this.end = { t: 0, still: 0 }), won = me.pl === 1;
    E.t += dt; E.still = me.v > 0.1 ? 0 : E.still + dt;
    if (E.still < 0.5 || (won && E.t < 10)) { if (won) D.play('face', me); return; }      // une demi-seconde : le temps que le jeu demande le film
    if (this.list.some((c) => !c.fin && c.kind !== 'ghost')) D.play('line'); else if (D.scene) D.play(null);
  }

  /* ---------- le film de l'arrivée (js/arrival-film.js) ---------- */

  /** Où est la ligne, et la largeur où ranger les coureurs (m). */
  filmRules() { return { side: 'lat', line: () => this.world.toRide(this.world.pyrLen), free: (x) => { const m = this.world.halfAt(x.s) - 0.35; return [-m, m]; } }; }

  /** Ce que la vue montre d'un coureur filmé. */
  filmPose(c, x) {
    c.s = x.s; c.lat = x.lat; c.hdg = num(x.hdg, 0); c.bank = x.bank;
    c.pos = x.po || posOf(c, num(this.course && this.course.cp, 280), this.world.path.sample(c.s, this._fq || (this._fq = {})).grade);
    c.standing = c.pos === 'stand'; c.tuck = c.pos === 'tuck';
  }

  startFilm() {
    const cut = this.ready && !this.film && this.app.riders && !this.app.vr.on && this.arrival.cut(), D = this.app.director;
    if (!cut) { if (!this.film) this.post({ type: 'film', on: false }); return; }
    this.film = { cut, cast: new Map(), names: new Map(this.fr.riders.map((o) => [String(o.id), String(o.name || trad('Cycliste')).slice(0, 40)])), shot: '' };
    this.app.riders.stage(true);
    D.play(null);
    if (cut.photo) D.wide = clamp(WHEEL + 0.6 + cut.photo[1].gap * 17, 2.7, 4.6);
    this.post({ type: 'film', on: true });
  }

  runFilm(dt, F) {
    const X = this.film, D = this.app.director, now = this.app.vr.on || !this.me || !this.me.fin ? null : X.cut.step(dt);
    if (!now) { this.endFilm(); return; }
    const list = [];
    for (const r of now.riders) {
      let c = X.cast.get(r.id);
      if (!c) { const from = this.cast.get(r.id); if (!from) continue; c = Object.assign({}, from, { st: false, dr: 0, w: undefined, hr: undefined, down: 0, downSide: 1 }); X.cast.set(r.id, c); }
      c.v = Math.max(0, num(r.x.v, 0)); c.P = r.fin ? 0 : num(r.x.P, 0); c.fin = r.fin; c.pl = r.pl;
      if (c.toLine !== undefined) c.toLine = r.fin ? -1 : 1e9;
      this.filmPose(c, r.x);
      list.push(c);
      if (r.id === X.cut.star) X.star = c;
    }
    if (!X.star) { this.endFilm(); return; }
    this.me = X.star; this.list = list;                       // le vent, la foule et les secousses sont ceux du vainqueur
    if (now.shot !== X.shot || now.rate < 0.9 !== X.slow) { X.shot = now.shot; X.slow = now.rate < 0.9; this.legend(now.shot === 'photo' ? X.cut.photo.map((p) => ({ place: p.place, name: X.names.get(p.id) || '', gap: p.gap })) : null, X.slow); }
    D.play(now.shot, X.star);
    if (now.shot === 'photo') $('film').classList.toggle('droite', D.from > 0);      // les places, du côté vide de l'image
    const R = this.app.riders;
    R.cel = Number.isInteger(F.cel) ? F.cel : undefined; R.pace = now.rate;
    R.set(list, String(F.me), dt);
  }

  endFilm() {
    if (!this.film) return;
    this.film = null; this.legend();
    if (this.app.riders) this.app.riders.stage(false);
    this.app.director.play(null);
    this.post({ type: 'film', on: false });
  }

  /** Légendes du film : photo ([{place, name, gap}], ou null), ralenti ; sans argument, plus rien. */
  legend(photo, slow) {
    let el = $('film');
    if (!el) { if (photo === undefined) return; el = document.createElement('div'); el.id = 'film'; el.className = 'film'; document.body.appendChild(el); }
    el.hidden = photo === undefined; el.classList.toggle('photo', !!photo);
    el.textContent = '';
    if (photo === undefined) return;
    const put = (tag, text, to = el) => { const n = document.createElement(tag); n.textContent = text; to.appendChild(n); return n; };
    put('b', photo ? 'Photo finish' : slow ? trad('Le film de l’arrivée, au ralenti') : trad('Le film de l’arrivée'));
    if (!photo) return;
    const ol = put('ol', '');
    for (const p of photo) { const li = put('li', '', ol); put('span', String(p.place), li); put('span', p.name, li); put('span', p.place > 1 ? '+' + trad.virgule(p.gap.toFixed(3)) + ' s' : '', li); }
  }

  focus() {
    const m = this.film && this.film.star ? this.film.star : this.app.director && this.app.director.scene === 'face' && this.app.director.star ? this.app.director.star : this.me;
    if (!m) {
      const W = this.world || this.app.world;
      return { s: W && W.route ? W.route.sStart + 30 : 30, lat: 0, v: 0, head: 1.55 };
    }
    const surf = this.world ? this.world.surfaceAt(m.s) : 'asphalt';
    return { s: m.s, lat: m.lat, v: m.v, head: 1.55, shake: surf.startsWith('cobbles') ? (surf === 'cobbles_hard' ? 1.6 : 1) : surf === 'gravel_loose' || surf === 'dirt' ? 0.4 : 0, lean: (m._lean || 0) * (1 - (m.down || 0)), stand: m._stand || 0 };
  }

  // météo à la position et à l'heure du joueur
  applyEnv(dt, F, dtRace) {
    const W = this.world, A = W.atmo, env = F.env || {};
    A.setTime(Number.isFinite(env.hour) ? env.hour : this.baseHour + num(F.t, 0) / 3600, Number.isFinite(env.doy) ? env.doy : undefined);
    this._envT = (this._envT || 0) - dt;
    if (this._envT > 0 && this.envSet) return;
    this._envT = 0.5;
    if (Number.isFinite(env.ws) && Number.isFinite(env.wd)) A.setWind(env.ws, env.wd);
    const want = Number.isFinite(env.rain) ? weatherOf(env, A.state) : A.state;
    if (want !== A.state) A.setWeather(want, !this.envSet);
    if (this.app.weather) this.app.weather.setEnv(env, !this.envSet);
    this.envSet = true;
  }

  sectorCheck() {
    const W = this.world, m = this.me;
    if (!m || !W.sectors) return;
    const cur = W.sectors.find((x) => m.s >= x.s0 && m.s < x.s1) || null;
    if (cur === this.sector) return;
    this.sector = cur;
    if (!cur || !this.timeK) return;
    const km = trad.virgule(((cur.s1 - cur.s0) / 1000).toFixed(1));
    this.app.toast(cur.icon + ' ' + cur.title.charAt(0) + cur.title.slice(1).toLowerCase() + ' n°' + cur.n + '<small>' + cur.name + ' · ' + km + ' km · ' + '★'.repeat(cur.stars) + '☆'.repeat(5 - cur.stars) + '</small>', 2800);
  }

  onKey(e) {
    if (!this.ready) return;
    if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat) this.app.camera();
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (!this.hostWin) return;                                                // F : plein écran (main.js) ; dans la course, F freine
    if (/^(Arrow|Page|Space)/.test(e.code) || e.key === ' ') e.preventDefault();
    if (!e.repeat || /^Arrow/.test(e.code)) this.post({ type: 'key', key: e.key, code: e.code, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
    e.stopImmediatePropagation();
  }

  /** Touche relâchée : la trajectoire manuelle et le frein se tiennent enfoncés (steer-input.js). */
  onKeyUp(e) {
    if (this.hostWin && /^(ArrowLeft|ArrowRight|KeyF)$/.test(e.code)) this.post({ type: 'keyup', key: e.key, code: e.code });
  }

  /** Manette lue par la vue quand elle a le focus : relayée telle quelle à l'écran de course (steer-input.js), au plus 30 fois par seconde. */
  padRaw(gp) {
    if (!this.hostWin || (document.hasFocus && !document.hasFocus())) return;
    const now = performance.now();
    if (now - (this.padAt || 0) < 33) return;
    this.padAt = now;
    const val = (b) => (b ? Number(b.value) || (b.pressed ? 1 : 0) : 0);
    this.post({ type: 'pad', src: 'gamepad', axes: Array.from(gp.axes || []).slice(0, 4), buttons: Array.from(gp.buttons || []).slice(0, 17).map(val) });
  }

  /** Contrôleurs du casque : la même disposition qu'une manette ; sticks, A B, X Y, grips, gâchettes, clics. Leur rôle : jeu/steer-input.js, PAD_ACTIONS. */
  vrPad(pads) {
    const now = performance.now();
    if (!this.hostWin || now - (this.vrPadAt || 0) < 33) return;
    this.vrPadAt = now;
    const L = pads.left, R = pads.right;
    const ax = (gp, i) => (gp && gp.axes && gp.axes.length > i ? Number(gp.axes[i]) || 0 : 0);
    const bt = (gp, i) => (gp && gp.buttons && gp.buttons[i] ? Number(gp.buttons[i].value) || (gp.buttons[i].pressed ? 1 : 0) : 0);
    const b = new Array(17).fill(0);
    b[0] = bt(R, 4); b[1] = bt(R, 5); b[2] = bt(L, 4); b[3] = bt(L, 5); b[4] = bt(L, 1); b[5] = bt(R, 1); b[6] = bt(L, 0); b[7] = bt(R, 0); b[10] = bt(L, 3); b[11] = bt(R, 3);
    this.post({ type: 'pad', src: 'vr', axes: [ax(L, 2), ax(L, 3), ax(R, 2), ax(R, 3)], buttons: b });
  }

  /** Ce que montre le compteur du casque (js/vr.js). */
  vrData() {
    const F = this.fr, m = this.me, W = this.world;
    if (!F || !m || !W) return null;
    const o = F.riders.find((x) => String(x.id) === String(F.me)) || {}, racers = F.riders.filter((x) => x.kind !== 'ghost');
    return {
      v: m.v, P: num(o.P, 0), w: Number.isFinite(o.w) ? clamp(o.w, 0, 1) : null, grade: W.path.sample(m.s, {}).grade, left: Math.max(0, W.pyrLen - num(o.s, 0)), time: fmtTime(num(F.t, 0)), note: F.note,
      rank: racers.filter((x) => x !== o && (x.fin && !o.fin ? true : x.s > o.s)).length + 1, total: racers.length,
    };
  }

  /** Commande de la manette (input.js) : renvoyée au jeu comme une touche. */
  pad(cmd, v) {
    if (cmd === 'camera') { this.app.camera(); return; }
    const key = (k, code, shift) => this.post({ type: 'key', key: k, code, shift: !!shift });
    if (cmd === 'power') key(v > 0 ? 'ArrowUp' : 'ArrowDown', v > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(v) >= 50);
    else if (cmd === 'lane') key(v > 0 ? 'ArrowRight' : 'ArrowLeft', v > 0 ? 'ArrowRight' : 'ArrowLeft');
    else if (cmd === 'key') key(v.key, v.code, v.shift);
  }

  updateHud() {
    const now = performance.now();
    if (now - (this._hudT || 0) < 120) return;
    this._hudT = now;
    const F = this.fr, m = this.me, W = this.world;
    if (!F || !m) return;
    const meO = F.riders.find((o) => String(o.id) === String(F.me));
    const set = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
    const q = W.path.sample(m.s, {});
    set('h-speed', String(Math.round(m.v * 3.6)));
    set('h-power', Math.round(num(meO && meO.P, 0)) + ' W');
    set('h-grade', Math.round(q.grade * 100) + trad(' %'));
    set('h-time', fmtTime(num(F.t, 0)));
    const done = meO ? num(meO.s, 0) : 0;
    set('h-dist', trad.virgule((done / 1000).toFixed(1)) + ' / ' + trad.virgule((W.pyrLen / 1000).toFixed(1)) + ' km');
    if (meO) {
      const racers = F.riders.filter((o) => o.kind !== 'ghost');
      const ahead = racers.filter((o) => o !== meO && (o.fin && !meO.fin ? true : o.s > meO.s)).length;
      set('h-rank', racers.length > 1 ? (ahead + 1) + trad.rang(ahead + 1, false, true) + ' / ' + racers.length : '');
      set('h-wbal', Number.isFinite(meO.w) ? '🔋 ' + Math.round(clamp(meO.w, 0, 1) * 100) + trad(' %') : '');
    }
    const surf = W.surfaceAt(m.s);
    set('h-surf', surf === 'asphalt' ? '' : (W.surfaceName ? W.surfaceName(surf) : surf));
    const env = F.env || {};
    set('h-wx', Number.isFinite(env.T) ? Math.round(env.T) + ' °C' : '');
  }
}

function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
}
