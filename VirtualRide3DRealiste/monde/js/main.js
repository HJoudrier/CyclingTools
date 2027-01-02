/* Virtual Ride 3D Réaliste — démarrage de la vue : moteur, monde, caméras, coureurs ; pilotée par PaceYourRide (index.html?pyr, dans le
   cadre de l'écran de course ou une fenêtre à part : js/bridge.js), ou seule en démonstration (index.html : un parcours d'exemple de
   Bike3D et un petit peloton qui roule tout seul). Paramètres de l'adresse : q=mobile|portable|moyenne|haute|ultra (qualité), demo=marmottes|hc|campagne,
   hud=1 (compteur), stats=1 (images par seconde et temps de chaque passe), bench=1 (banc d'essai de la carte graphique, 10 s après le départ), vr=1 (partie au casque), casque=1 (propose le casque dès que le monde est prêt), mv=1 (casque : les deux yeux en une passe, à l'essai), ton=pr|giro… (couleurs d'une épreuve), cam=chase|tv|heli|rider|roadside|drone|auto, hour=14.5, wx=pluie|orage|neige|nuageux. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { createEngine } from './lite.js';
import { LIMIT_KEY, QUALITY, capped, chooseQuality, headsetQuality, openTry, ownSettings, readDevice } from './quality.js';
import { STYLE, ANIME, STYLES, STYLE_KEY } from './style.js';
import { World } from './world.js';
import { Director, CAMERAS } from './cameras.js';
import { Riders, figuresFor } from './riders.js';
import { TREES } from './figures.js';
import { need, prepare } from './figure-store.js';
import { Vegetation } from './vegetation.js';
import { Grass } from './grass.js';
import { Water } from './water.js';
import { Roadside } from './roadside.js';
import { Weather } from './weather.js';
import { Props } from './props.js';
import { Vfx } from './vfx.js';
import { Fauna } from './fauna.js';
import { Feel } from './feel.js';
import { Bridge } from './bridge.js';
import { Demo } from './demo.js';
import { Pad } from './input.js';
import { Sound } from './sound.js';
import { VRView, againUrl } from './vr.js';
import { Profiler, prepareShaders, bench } from './perf.js';
import { HALL } from './quality.js';
import { Velodrome } from './velodrome.js';
import { memory, gestures } from './camera-hand.js';
import { TrackDirector } from './velodrome-camera.js';
import { TrackBridge } from './bridge-piste.js';
import { TrackSound } from './velodrome-sound.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const QKEY = 'pyr.realiste.qualite', SCALE_KEY = 'pyr.realiste.resolution', STATS_KEY = 'pyr.realiste.images';
const DETAILS_KEY = 'pyr.realiste.details';      // réglages détaillés (Commun/js/jeu/graphismes.js)
const flag = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const keepFlag = (key, on) => { try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) { /* stockage indisponible */ } };
const CAPTURE = Q.get('capture') === '1';

function qualityName(gl) {
  let saved = null;
  try { saved = localStorage.getItem(QKEY); } catch (e) { /* stockage indisponible */ }
  const name = Q.get('q') ? chooseQuality(Q.get('q'), saved, readDevice(gl)) : capped(chooseQuality(null, saved, readDevice(gl)), flag(LIMIT_KEY));
  return Q.get('vr') === '1' ? headsetQuality(name) : name;
}

const App = {
  engine: null, world: null, director: null, riders: null, driver: null, running: false, last: 0,

  init() {
    const canvas = $('view');
    // contexte d'essai, sur une autre toile : les options du vrai sont fixées par le moteur
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      this.fail(trad('Ce navigateur n\'a pas WebGL 2 : le monde 3D demande un appareil récent et un navigateur à jour (Chrome, Edge, Firefox, Safari).'));
      return;
    }
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      this.fail(trad('La puce graphique de cet appareil ne sait pas calculer la lumière du monde 3D (rendu en virgule flottante).'));
      return;
    }
    let box = null;
    try { box = CAPTURE || Q.get('q') ? null : localStorage; } catch (e) { /* stockage indisponible */ }
    this.trying = openTry(box);
    window.addEventListener('pagehide', () => this.trying.done());   // quitter pendant le chargement n'est pas un échec
    try {
      // réglages détaillés du joueur ; une adresse qui impose la qualité les ignore
      const name = qualityName(gl), own = Q.get('q') ? null : ownSettings(flag(DETAILS_KEY), flag(LIMIT_KEY), name, Q.get('vr') === '1');
      this.trying.start(name, !!own);
      this.engine = createEngine(canvas, name, own);
      const x = gl.getExtension('WEBGL_lose_context');   // les téléphones n'accordent que quelques contextes
      if (x) x.loseContext();
    } catch (e) {
      this.fail(trad('Impossible de démarrer le rendu 3D : ') + e.message);
      return;
    }
    // le système peut reprendre la carte graphique (application en arrière-plan sur un téléphone, pilote relancé) : rien n'est récupérable
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ready = false;
      // au casque, il ne resterait que du noir : on en sort. Reprise par le passage en VR lui-même, la vue se recharge, prête pour lui
      const again = this.vr && this.vr.entering ? againUrl(location.href) : null;
      if (this.vr) this.vr.exit();
      if (again) { location.replace(again); return; }
      // pendant le chargement : l'appareil n'y arrive pas à cette qualité ; une plus légère, sans rien demander (sauf si l'adresse impose la sienne)
      if (this.trying.lost()) { location.reload(); return; }
      this.fail(trad('L\'affichage 3D a été interrompu par l\'appareil.'));
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ld-again'; b.textContent = trad('Recharger la vue');
      b.addEventListener('click', () => location.reload());
      $('ld-hint').replaceChildren(b);
    });
    if (Q.get('scale')) { this.engine.autoScale = false; this.engine.scale = Math.max(0.3, Math.min(1, +Q.get('scale'))); this.engine._applyScale(); } else if (flag(SCALE_KEY) === '0') this.engine.setAutoScale(false);
    this.perf = new Profiler(this.engine);
    this.sound = HALL ? new TrackSound() : new Sound();
    this.pad = new Pad();
    this.vr = new VRView(this);
    this.bindUi();
    // piloté par PaceYourRide, ou démonstration
    this.driver = HALL ? new TrackBridge(this) : /[?&]pyr(=|&|$)/.test(location.search) ? new Bridge(this) : new Demo(this, Q.get('demo') || 'marmottes');
    this.driver.start();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  },

  progress(f, text) {
    $('loading').style.setProperty('--f', Math.max(0, Math.min(1, f)).toFixed(3));
    if (text) $('ld-text').textContent = text;
  },

  fail(text) {
    const L = $('loading');
    L.classList.remove('done');
    L.classList.add('error');
    if (this.trying) this.trying.done();
    $('ld-text').textContent = '⚠️ ' + text;
    if (this.driver && this.driver.fail) this.driver.fail(text);
  },

  /** Construit le monde d'un parcours (course : voir World), puis les coureurs ; résout quand on peut rouler. */
  async buildWorld(course, opts) {
    const E = this.engine;
    $('loading').classList.remove('done');
    this.ready = false;
    if (this.world) this.disposeWorld();
    if (HALL) return this.buildHall(course);
    const world = new World(E, course, Object.assign({ onProgress: (f, t) => this.progress(f, t) }, opts, Q.get('ton') ? { epreuve: Q.get('ton') } : {}));
    this.world = world;
    // corps, public et arbres se fabriquent dans un autre fil pendant ce temps (js/figure-store.js)
    const figures = figuresFor(E.Q, (course.me || {}).gear), scenery = [...figures.crowd, TREES];
    await prepare([...figures.riders, ...scenery]);
    await world.build();
    $('m-source').classList.toggle('hidden', !world.landscape.real);
    this.progress(0.32, trad('Coureurs et vélos…'));
    await new Promise((r) => requestAnimationFrame(r));
    await need(figures.riders);
    this.riders = world.riders = world.add(new Riders(world, { me: course.me || {} }));
    this.progress(0.33, trad('Eau, villages, forêts…'));
    await new Promise((r) => requestAnimationFrame(r));
    await need(scenery);
    world.add(new Water(world));
    this.roadside = world.roadside = world.add(new Roadside(world));
    this.props = world.props = world.add(new Props(world));
    this.veg = world.veg = world.add(new Vegetation(world));
    this.grass = world.grass = world.add(new Grass(world));
    this.weather = world.weather = world.add(new Weather(world));
    this.vfx = world.vfx = world.add(new Vfx(world));
    this.fauna = world.fauna = world.add(new Fauna(world));
    this.feel = new Feel(this);
    this.fauna.onStep = (k) => { this.feel.kick(0.42 * k, 0.7 * k, 0.2 * k, 0.22); this.feel.sound('pas', k); };
    this.fauna.onCall = (kind, k, act) => this.feel.sound('cri', k, kind, act);
    $('m-creatures').checked = this.fauna.creatures;
    this.director = new Director(E, world);
    this.keepCamera('pyr.camera.route');
    if (Q.get('wx')) world.atmo.setWeather(Q.get('wx'), true);
    // on attend que le terrain proche soit prêt (la caméra est déjà à sa place)
    const focus = this.driver.focus();
    const t0 = performance.now();
    let shaders = null;
    for (;;) {
      this.director.update(1 / 60, focus);
      world.update(1 / 60, E.camera);
      // les programmes se compilent en parallèle pendant que le terrain se construit (js/perf.js) ; il faut le ciel et ses lumières en place
      if (!shaders) { world.atmo.updateEnv(); shaders = prepareShaders(E); }
      const p = world.terrain.pendingNear(E.camera.position, 600);
      const f = p.total ? 1 - p.left / p.total : 0;
      this.progress(0.35 + 0.6 * f, trad('Paysage : ') + Math.round(f * 100) + trad(' %'));
      if ((p.total && p.left === 0) || performance.now() - t0 > 45000) break;
      await new Promise((r) => setTimeout(r, 60));
    }
    // une première image pour compiler les shaders avant de lever le rideau
    this.progress(0.97, trad('Lumière…'));
    await shaders;
    world.atmo.updateEnv();
    if (ANIME) world.atmo.settle();
    await prepareShaders(E);
    E.render(1 / 60);
    world.loading = false;
    this.settled();
    $('loading').classList.add('done');
    if (Q.get('bench') === '1' && E.Q.lite) setTimeout(() => this.bench(), 10000);
    return world;
  },

  /** Le monde est prêt : encore quelques secondes de course, et l'appareil est jugé à la hauteur. */
  settled() {
    this.ready = true;
    setTimeout(() => this.trying.done(), 15000);
    if (this.trying.died) this.toast(this.trying.custom ? trad('Réglages détaillés mis de côté : le chargement précédent n’avait pas abouti.') : trad('Qualité baissée : le chargement précédent n’avait pas abouti.'), 5000);
  },

  /** Le vélodrome (js/velodrome.js) : même déroulé, sans paysage. */
  async buildHall(course) {
    const E = this.engine, world = this.world = new Velodrome(E, course, { onProgress: (f, t) => this.progress(f, t) });
    const figures = figuresFor(E.Q, (course.me || {}).gear);
    await prepare([...figures.riders, ...figures.crowd]);
    await world.build();
    this.progress(0.5, trad('Coureurs et vélos…'));
    await need(figures.riders);
    this.riders = world.riders = world.add(new Riders(world, { me: course.me || {} }));
    // la moto du keirin suit son pilote, une fois celui-ci placé
    world.add({ update: () => { const R = this.riders, d = R.list.some((o) => o.kind === 'derny') && R.state.get('derny'); world.show.derny(d && d.age >= 0 ? d : null); } });
    this.progress(0.6, trad('Public au bord de la piste…'));
    await need(figures.crowd);
    this.riders.addCrowd(world.hall.people());
    this.feel = new Feel(this);
    this.director = new TrackDirector(E, world);
    this.keepCamera('pyr.camera.piste');
    const focus = this.driver.focus();
    for (let i = 0; i < 3; i++) { this.director.update(1 / 60, focus); world.update(1 / 60, E.camera); }
    this.progress(0.8, trad('Lumière…'));
    world.atmo.updateEnv(); await prepareShaders(E); world.atmo.settle();
    E.render(1 / 60);
    world.loading = false; this.settled();
    $('loading').classList.add('done');
    if (Q.get('bench') === '1') setTimeout(() => this.bench(), 10000);
    return world;
  },

  disposeWorld() {
    const E = this.engine;
    if (this.world) this.world.dispose();
    E.renderer.renderLists.dispose();
    this.world = null;
  },

  loop(now) {
    requestAnimationFrame(this.loop);
    if (CAPTURE || this._bench === true || this.vr.on) return;      // dans le casque, c'est lui qui donne la cadence (js/vr.js)
    const dt = Math.min(0.1, Math.max(0.0005, (now - (this.last || now)) / 1000));
    this.last = now;
    this.step(dt);
  },

  /** Captures (essais) : n images à pas fixe, puis l'image en PNG. */
  capture(n, dt) {
    for (let i = 0; i < (n || 1); i++) this.step(dt || 1 / 30);
    return this.engine.renderer.domElement.toDataURL('image/png');
  },

  step(dt) {
    this.pad.poll(dt, this.driver);
    if (!this.ready || !this.world) return;
    const E = this.engine;
    this.driver.frame(dt);
    const focus = this.driver.focus();
    this.director.shake = focus.shake || 0;
    this.feel.update(dt, this, focus);
    const mode = this.vr.on ? this.vr.place(dt, focus) : this.director.update(dt, focus);
    if (this.riders) this.riders.cameraMode = this.world.hall && mode === 'rider' ? 'headset' : mode;   // sur la piste, mains en bas du cintre : le buste viendrait devant l'objectif
    this.world.mood(focus.s);
    this.world.update(dt, E.camera);
    E.render(dt);
    this.sound.update(dt, this);
    if (this._stats) {
      this._statsT = (this._statsT || 0) - dt;
      if (this._statsT < 0 && !this._bench) {
        this._statsT = 0.5;
        const s = E.stats();
        $('stats').textContent = trad`${s.fps} i/s · ${s.w}×${s.h} (${Math.round(s.scale * 100)} %)\n${s.calls} appels · ${(s.tris / 1e6).toFixed(2)} M triangles\n${this.perf.text()}${this.redone()}`;
      }
    }
  },

  /** Mise au point : couches de texture que la carte graphique a perdues et qu'il a fallu refaire (js/textures.js). */
  redone() {
    const t = this.world.tex, L = Object.keys(t).filter((k) => t[k].fixed.length).map((k) => `${k} ${t[k].fixed.join(' ')}`);
    return L.length ? `\ntextures refaites : ${L.join(', ')}` : '';
  },

  /** Banc d'essai (js/perf.js) : le monde s'arrête quelques secondes ; le résultat reste affiché jusqu'à ce qu'on le touche. */
  async bench() {
    const done = () => { if (this.driver.post) this.driver.post({ type: 'settings', open: false }); };
    if (this._bench) return;
    if (!this.ready) { done(); return; }
    const el = $('stats');
    this._bench = true;
    $('menu').classList.add('hidden'); el.classList.remove('hidden');
    this.perf.set(false);
    try { el.textContent = await bench(this.engine, (t) => { el.textContent = t; }) + trad`${this.redone()}\n${readDevice(this.engine.renderer.getContext()).gpu || ''}\n(toucher pour fermer)`; }
    catch (e) { el.textContent = trad('Mesure impossible : ') + e.message; }
    this._bench = 'fini';
    this.last = 0;
    el.style.pointerEvents = 'auto';
    el.addEventListener('click', () => { this.benchOff(); done(); }, { once: true });
  },
  /** Le résultat de la mesure s'en va. */
  benchOff() {
    if (this._bench !== 'fini') return;
    const el = $('stats');
    this._bench = null; el.style.pointerEvents = ''; this.perf.set(this._stats); el.classList.toggle('hidden', !this._stats);
  },

  /** Les réglages changés dans le menu de la course (Commun/js/jeu/menu-course.js) : relus sur l'appareil, et appliqués comme si l'on touchait les cases de la vue. */
  prefs() {
    for (const [id, key, def] of [['m-auto', SCALE_KEY, true], ['m-stats', STATS_KEY, false], ['m-creatures', 'pyr.realiste.creatures', true], ['m-feel', 'pyr.realiste.sensations', true], ['m-voices', 'pyr.realiste.commentaires', true], ['m-coach', 'pyr.realiste.entrainement', true]]) {
      const box = $(id), v = flag(key), on = v === null ? def : v === '1';
      if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change')); }
    }
  },

  /* ---------- interface de la vue ---------- */

  toast(html, ms) {
    const [a, b] = String(html).split('<small>').map((x) => x.replace(/<[^>]*>/g, ''));
    if (this.vr.on) { this.vr.toast(a, b, ms ? ms + 600 : 0); return; }
    // dans la page de jeu : elle l'affiche avec ses autres messages, sur le côté
    if (this.driver && this.driver.embedded && this.driver.post) { this.driver.post({ type: 'toast', text: a, sub: b || '', ms: (ms || 2000) + 400 }); return; }
    const el = $('toast');
    el.innerHTML = html;
    el.hidden = false;
    el.classList.remove('out');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.hidden = true; }, 400); }, ms || 2000);
  },

  /** La caméra, son réglage et le verrou de la dernière fois ; ?cam= l'emporte. */
  keepCamera(key) {
    const D = this.director, last = D.hand.keep(memory(key));
    D.set(Q.get('cam') || last); D.hand.cam = D.id;
  },

  /** Caméra id ; sans id, la suivante (touche C, manette). */
  camera(id) {
    if (!this.director) return;
    if (this.vr.on) { if (!id) this.vr.next(); return; }
    if (id) this.director.set(id); else this.director.next();
    this.director.hand.save(this.director.id);
    this.cams();
    this.toast('🎥 ' + this.director.name(), 1100);
    if (this.driver.status) this.driver.status();
  },

  /** Verrouiller l'angle de vue (on), ou revenir au plan d'origine de la caméra. */
  lockCamera(on) { const D = this.director; if (!D) return; D.hand.locked = !!on; D.hand.save(); this.camChanged(); },
  resetCamera() { const D = this.director; if (!D) return; D.hand.reset(); D.hand.save(); this.camChanged(); },
  camChanged() { this.cams(); if (this.driver.status) this.driver.status(); },

  /** Le menu des caméras de la vue seule (fenêtre à part, démonstration) ; dans une course, le HUD a le sien (Commun/js/jeu/cam-menu.js). */
  cams() {
    const D = this.director, box = $('c-list');
    if (!D || $('cams').classList.contains('hidden')) return;
    box.textContent = '';
    for (const c of D.list) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = c.name; b.setAttribute('aria-pressed', String(c.id === D.id));
      b.addEventListener('click', () => this.camera(c.id));
      box.appendChild(b);
    }
    $('c-lock').checked = D.hand.locked; $('c-reset').disabled = !D.hand.moved;
  },

  bindUi() {
    const near = (f) => (...a) => { if (this.ready && this.director && !this.vr.on) f(this.director.hand, ...a); };
    gestures(this.engine.renderer.domElement, { drag: near((h, ...a) => h.drag(...a)), pinch: near((h, k) => h.pinch(k)), end: near((h) => { h.save(); this.camChanged(); }) });
    $('c-lock').addEventListener('change', (e) => this.lockCamera(e.target.checked));
    $('c-reset').addEventListener('click', () => this.resetCamera());
    $('c-close').addEventListener('click', () => $('cams').classList.add('hidden'));
    if (ANIME) $('ld-style').textContent = trad('animée');
    $('b-cam').addEventListener('click', () => { $('menu').classList.add('hidden'); $('cams').classList.toggle('hidden'); this.cams(); });
    $('b-sound').addEventListener('click', () => { const on = !this.sound.on; if ('soundOn' in this.driver) this.driver.soundOn = on; this.setSound(on); });
    $('b-full').addEventListener('click', () => this.fullscreen());
    $('b-full').hidden = !document.documentElement.requestFullscreen;   // Safari sur iPhone n'a pas de plein écran pour une page
    // page cachée (appel, autre application) : le son se tait ; l'image s'arrête d'elle-même
    document.addEventListener('visibilitychange', () => this.sound.hush(document.hidden));
    $('b-quality').addEventListener('click', () => { $('cams').classList.add('hidden'); $('menu').classList.toggle('hidden'); });
    $('m-close').addEventListener('click', () => { $('menu').classList.add('hidden'); if (this.driver.post) this.driver.post({ type: 'settings', open: false }); });
    // style et qualité : le choix est gardé, puis le monde rechargé ; l'adresse ne doit plus imposer l'ancien
    const choice = (box, list, now, key, param) => {
      for (const [id, label] of list) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.dataset.q = id;
        b.setAttribute('aria-pressed', String(id === now));
        b.addEventListener('click', () => {
          let kept = true;
          try { localStorage.setItem(key, id); if (key === QKEY) { localStorage.removeItem(LIMIT_KEY); const d = flag(DETAILS_KEY); if (d) localStorage.setItem(DETAILS_KEY, d.replace('"on":true', '"on":false')); } } catch (e) { kept = false; }
          const to = new URL(location.href);
          if (kept) to.searchParams.delete(param); else to.searchParams.set(param, id);
          if (to.href === location.href) location.reload(); else location.replace(to.href);
        });
        $(box).appendChild(b);
      }
    };
    choice('m-style', Object.entries(STYLES), STYLE, STYLE_KEY, 'style');
    choice('m-quality', Object.entries(QUALITY).map(([id, q]) => [id, q.label]), this.engine.qName, QKEY, 'q');
    $('m-fps').textContent = this.engine.Q.fps || 60;
    $('m-auto').checked = this.engine.autoScale;
    $('m-auto').addEventListener('change', (e) => { this.engine.setAutoScale(e.target.checked); keepFlag(SCALE_KEY, e.target.checked); });
    $('m-bench').hidden = !this.engine.Q.lite;
    $('m-bench').addEventListener('click', () => this.bench());
    $('m-creatures').addEventListener('change', (e) => { if (this.fauna) this.fauna.setCreatures(e.target.checked); });
    this._stats = Q.get('stats') === '1' || flag(STATS_KEY) === '1';
    this.perf.set(this._stats);
    $('m-stats').checked = this._stats;
    $('stats').classList.toggle('hidden', !this._stats);
    $('m-stats').addEventListener('change', (e) => { this._stats = e.target.checked; keepFlag(STATS_KEY, this._stats); this.perf.set(this._stats); $('stats').classList.toggle('hidden', !this._stats); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) { this.fullscreen(); e.preventDefault(); }
    });
  },

  setSound(on) {
    this.sound.setOn(on);
    $('b-sound').textContent = on ? '🔊' : '🔇';
    if (this.driver.status) this.driver.status();
  },

  fullscreen() {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen().catch(() => {});
    else {
      // sur un téléphone, en largeur dès que le plein écran est là (refusé ailleurs, sans conséquence)
      const wide = () => { const o = window.screen.orientation; if (this.engine.Q.lite === 1 && o && o.lock) o.lock('landscape').catch(() => {}); };
      d.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(wide, () => {});
    }
  },
};

window.addEventListener('error', (e) => { if (!App.ready) App.fail(String(e.message || e)); });
window.addEventListener('unhandledrejection', (e) => { if (!App.ready) App.fail(String((e.reason && e.reason.message) || e.reason)); });
window.VR3R = App;
App.init();

export { App, CAMERAS, THREE };
