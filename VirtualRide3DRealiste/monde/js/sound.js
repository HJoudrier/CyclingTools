/* Virtual Ride 3D Réaliste — sons (Web Audio). Ce module joue ce que le coureur produit et ressent : le vent aux oreilles selon la vitesse, le vent et
   l'abri des roues ; la roue libre (cliquets à la cadence exacte de la roue) ; les freins ; les pavés et le gravier, sur ces secteurs seulement ; les
   battements de son cœur à haute intensité ; la pluie ; plus les sons brefs demandés par js/feel.js (event). Autour : js/audio-scape.js (peloton,
   nature, dans l'espace), js/audio-crowd.js (public), js/commentary.js (commentateurs), js/audio-core.js (bus, boucles à la demande, réverbération, limiteur),
   js/audio-bank.js (sons calculés une fois, au démarrage, puis joués comme des enregistrements), js/audio-files.js (sons enregistrés), js/audio-dsp.js (réglages).
   Le son est allumé d'office dans une partie ; le navigateur ne le laisse sortir qu'après un geste (« C'est parti » compte, sauf sur Safari). */
import { trad } from './langue.js';
import * as BANK from './audio-bank.js';
import { Mixer, Loop } from './audio-core.js';
import { Scape } from './audio-scape.js';
import { loadSounds } from './audio-files.js';
import { Commentary } from './commentary.js';
import { tyreTone, windTone, freewheelRate, heartTone, mixTargets, micro, overrun, ZONES, clamp } from './audio-dsp.js';

const RATE = 24000, HI = 44100;
const CKEY = 'pyr.realiste.commentaires', TKEY = 'pyr.realiste.entrainement';
const CALL = { unicorn: 'horse' };      // cri emprunté : la licorne hennit

/** Recettes de la banque, calculées une par une au démarrage (l'image ne se fige pas) : [nom, cadence, fonction]. */
const TASKS = [
  ['pink', HI, () => BANK.pink(HI, 3, 1)], ['freewheel', HI, () => BANK.freewheel(HI, 24, 2)], ['heart', RATE, () => BANK.heart(RATE)],
  ['cobbles', RATE, () => BANK.cobbles(RATE, 40, 5)], ['gravel', RATE, () => BANK.gravel(RATE, 6)],
  ['rain', RATE, () => BANK.rain(RATE, 9)],
  ['splash', RATE, () => BANK.splash(RATE, 10)], ['bottle', RATE, () => BANK.bottle(RATE, 11)], ['stream', RATE, () => BANK.stream(RATE, 14)],
  ['bells.0', RATE, () => BANK.cowbell(RATE, 520, 16)], ['bells.1', RATE, () => BANK.cowbell(RATE, 690, 17)], ['bells.2', RATE, () => BANK.cowbell(RATE, 880, 18)],
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => [`hands.${i}`, RATE, () => BANK.hands(RATE, 31 + i)]), ...[0, 1, 2, 3].map((i) => [`whistle.${i}`, RATE, () => BANK.whistle(RATE, i, 41 + i)]),
  ['shake.0', RATE, () => BANK.shake(RATE, 610, 46)], ['shake.1', RATE, () => BANK.shake(RATE, 830, 47)], ['shake.2', RATE, () => BANK.shake(RATE, 1040, 48)],
  ['sticks.0', RATE, () => BANK.beats(RATE, 360, [1, 1, 0.5, 0.5, 1], 0.36, 49)], ['sticks.1', RATE, () => BANK.beats(RATE, 410, [1, 1, 1, 1, 1, 1], 0.24, 50)], ['sticks.2', RATE, () => BANK.beats(RATE, 330, [1, 0.5, 0.5, 1, 0.5, 0.5, 1], 0.33, 51)],
  ['drum.0', RATE, () => BANK.beats(RATE, 92, [1, 1, 0.5, 0.5, 1], 0.42, 52)], ['drum.1', RATE, () => BANK.beats(RATE, 104, [0.75, 0.75, 0.5, 1, 1], 0.4, 53)],
  // cornes de brume : une petite bombe aiguë, deux trompes, une grosse de bateau ; un coup long, ou des appels
  ['horn.0', RATE, () => BANK.horn(RATE, [438], [[0, 1.5]], 54)], ['horn.1', RATE, () => BANK.horn(RATE, [392, 494], [[0, 0.28], [0.42, 0.28], [0.84, 1.2]], 55)], ['horn.2', RATE, () => BANK.horn(RATE, [233], [[0, 2.1]], 56)],
  ['horn.3', RATE, () => BANK.horn(RATE, [465], [[0, 0.2], [0.3, 0.2], [0.6, 0.2], [0.9, 0.55]], 57)], ['horn.4', RATE, () => BANK.horn(RATE, [311, 370], [[0, 0.9], [1.15, 0.9]], 58)],
  ['thunder.0', RATE, () => BANK.thunder(RATE, 1, 23)], ['thunder.1', RATE, () => BANK.thunder(RATE, 3, 24)],
  ['thud', RATE, () => BANK.thud(RATE, 25)], ['roar.0', RATE, () => BANK.roar(RATE, 62, 0.15, 26)], ['roar.1', RATE, () => BANK.roar(RATE, 88, 0.55, 27)],
];
/** Remplaçants calculés des sons enregistrés qui n'ont pas pu être chargés. */
const SPARE = [
  ['crowd', RATE, () => BANK.crowd(RATE, 90, 12)], ['claps', RATE, () => BANK.claps(RATE, 26, 13)], ['crickets', RATE, () => BANK.crickets(RATE, 9, 15)], ['owl', RATE, () => BANK.bird(RATE, 3, 22)],
  ['birds.0', RATE, () => BANK.bird(RATE, 0, 19)], ['birds.1', RATE, () => BANK.bird(RATE, 1, 20)], ['birds.2', RATE, () => BANK.bird(RATE, 2, 21)],
];

export class Sound {
  /** ctx : contexte audio déjà ouvert (essais hors ligne) ; sinon il est créé au premier geste. */
  constructor(ctx) {
    this.on = false; this.ctx = null; this.given = ctx || null;
    let c = true;
    try { c = localStorage.getItem(CKEY) !== '0'; } catch (e) { /* stockage indisponible */ }
    this.voiceOn = c;
    let k = true;
    try { k = localStorage.getItem(TKEY) !== '0'; } catch (e) { /* stockage indisponible */ }
    this.coachOn = k;
    if (!ctx) this._menu();
  }

  /** S'entend-il vraiment ? Allumé, mais en attente d'un geste, il se tait. */
  get playing() { return this.on && !!this.ctx && this.ctx.state === 'running'; }

  _menu() {
    const close = document.getElementById('m-close');
    const add = (id, text, key, now, set) => {
      let box = document.getElementById(id);
      if (!box && close) { const l = document.createElement('label'); box = document.createElement('input'); box.type = 'checkbox'; box.id = id; l.append(box, ' ' + text); close.before(l); }
      if (!box) return;
      box.checked = now;
      box.onchange = () => { set(box.checked); try { localStorage.setItem(key, box.checked ? '1' : '0'); } catch (e) { /* stockage indisponible */ } };
    };
    add('m-voices', trad('Commentateurs de la course'), CKEY, this.voiceOn, (v) => { this.voiceOn = v; if (!v && this.talk && !this.talk.coached) this.talk.stop(); });
    if (this.trains) add('m-coach', trad('Voix de l\'entraînement'), TKEY, this.coachOn, (v) => { this.coachOn = v; if (!v && this.talk && this.talk.coached) this.talk.stop(); });
  }

  /** Une séance d'entraînement peut se courir dans cette vue. */
  get trains() { return true; }

  /** Les commentateurs de cette vue (ceux de la piste : js/velodrome-sound.js). */
  talker(mx) { return new Commentary(mx); }

  setOn(v) {
    this.on = !!v;
    if (this.on && !this.ctx) this.start();
    if (this.ctx && this.mx) {
      if (this.on && this.ctx.state !== 'running') this.ctx.resume();
      this.mx.master.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, 0.1);
      // son coupé : plus rien n'est calculé
      if (!this.on && !this.given) setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 600);
    }
  }

  /** Page cachée : le contexte est suspendu, puis repris si le son est allumé. */
  hush(hidden) {
    if (!this.ctx || this.given) return;
    this.hidden = hidden;
    if (hidden) this.ctx.suspend(); else if (this.on) this.ctx.resume();
  }

  /** Le navigateur a coupé le contexte de lui-même (appel, casque débranché, autre application) : on le relance, une fois par seconde au plus. */
  _alive(dt) {
    this.aliveT = (this.aliveT || 0) - dt;
    if (this.given || this.hidden || this.ctx.state === 'running' || this.aliveT > 0) return;
    this.aliveT = 1; const p = this.ctx.resume(); if (p) p.catch(() => {});
  }

  /** Fil audio débordé : on allège, d'abord la réverbération, puis le peloton, l'eau et les insectes ; mieux vaut moins de sons que plus aucun. */
  _clock() {
    if (this.given || this.ctx.state !== 'running') { this.late = {}; return; }
    if (overrun(this.late || (this.late = {}), this.ctx.currentTime, performance.now() / 1000)) { this.eco = Math.min(2, (this.eco || 0) + 1); console.info(trad`Son allégé (niveau ${this.eco}) : l'appareil ne suit pas.`); }
    if (this.eco) this.mx.dry = true;
    if (this.scape) this.scape.spare = this.eco > 1;
  }

  /** Ouvre le contexte et calcule la banque ; résout quand tout peut sonner. */
  async start() {
    let C = this.given;
    // « playback » : une réserve de son plus longue, qui couvre une image lente ; le retard ajouté (moins de 0,1 s) ne s'entend pas ici
    if (!C) { try { C = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); } catch (e) { return; } }
    this.ctx = C;
    C.onstatechange = () => { if (this.onState) this.onState(); };
    const mx = this.mx = new Mixer(C), B = this.B = {};
    if (this.on) mx.master.gain.setTargetAtTime(0.9, C.currentTime, 0.1);
    const make = async (tasks) => {
      for (const [name, rate, f] of tasks) {
        if (this.skip && this.skip.has(name.split('.')[0])) continue;
        const b = mx.buffer(f(), rate), [k, i] = name.split('.');
        if (i === undefined) B[k] = b; else (B[k] = B[k] || [])[+i] = b;
        if (!this.given) await new Promise((r) => setTimeout(r, 8));
      }
    };
    const files = loadSounds(C);             // pendant que les autres se calculent
    await make(TASKS);
    for (const z of Object.keys(ZONES)) { if (this.hall ? z !== 'salle' : z === 'salle') continue; mx.impulse(z); if (!this.given) await new Promise((r) => setTimeout(r, 8)); }
    const rec = await files;
    Object.assign(B, rec);
    await make(SPARE.filter(([n]) => { const k = n.split('.')[0]; return !rec[k] || rec[k].length === 0; }));
    // le public : nappes prises dans toutes les clameurs, et chacun de ceux que l'on distingue (js/audio-crowd.js)
    B.cheers = [B.crowd, B.crowd2].filter(Boolean); B.fans = { hands: B.hands, cry: [B.bravo, B.crowd, B.crowd2].filter(Boolean), whistle: B.whistle, shake: B.shake, sticks: B.sticks, drum: B.drum, toot: B.toot, horn: B.horn };
    this.talk = this.talker(mx);
    const L = (buf, bus, type, freq, q) => new Loop(mx, buf, bus, { type, freq, q });
    this.wind = L(B.pink, 'velo', 'lowpass', 500, 0.5); this.free = L(B.freewheel, 'velo', 'highpass', 900, 0.5); this.brake = L(B.pink, 'velo', 'bandpass', 3400, 2.2);
    this.rumble = L(B.cobbles, 'velo', 'lowpass', 900, 0.5); this.crunch = L(B.gravel, 'velo', 'highpass', 700, 0.4);
    this.rain = L(B.rain, 'meteo', 'highpass', 300, 0.4);
    this.T = {}; this.W = {}; this.M = {}; this.H = {}; this.st = { cam: 'chase', effort: 0, crowd: 0, thunder: 0 };
    this.beatT = 0; this.effort = 0;
    this.f = { x: 0, y: 0, z: -1 };
    this.bankReady = true;
  }

  update(dt, app) {
    const world = app.world, D = app.driver;
    if (!this.on || !this.bankReady || !world || !world.ready || !D) return;
    this._alive(dt); this._clock();
    // un nouveau monde : la nature sonore est refaite
    if (this.world !== world) { this.world = world; if (this.scape) this.scape.dispose(); this.scape = new Scape(this.mx, this.B, world, world.seed || 1); this.talk.stop(); if (world.vfx) world.vfx.onDebris = (p, h) => this.bottle(p, h); }
    const mx = this.mx, t = this.ctx.currentTime, f = D.focus(), me = D.me || {}, v = f.v || 0, A = world.atmo, wx = world.weather, wet = wx ? wx.wet : 0, st = this.st;
    const e = app.engine.camera.matrixWorld.elements, F = this.f;
    F.x = -e[8]; F.y = -e[9]; F.z = -e[10];
    const q = world.path.sample(f.s, this._q || (this._q = {})), cam = micro(app.director ? app.director.mode : 'chase', app.engine.camera.position, q, this._mic || (this._mic = {}));
    mx.listener(cam, F);
    this.scape.update(dt, app, cam, F, f);

    /* vélo du joueur : sur une route lisse, seulement l'air, la roue libre et les freins */
    const T = tyreTone(world.surfaceAt(f.s), v, wet, this.T);
    this.rumble.set(0.42 * T.rumble, 0.12, clamp(T.rumbleHz / 40, 0.15, 2.4));
    this.crunch.set(T.crunch * 1.5, 0.12, clamp(0.6 + v * 0.05, 0.6, 1.5));
    const P = Number.isFinite(me.P) ? me.P : v > 1 ? 150 : 0, cp = me.cp || (D.course && Number(D.course.cp)) || 280, effort = P / cp, pedals = P > 15 && v > 0.5;
    this.free.set(!pedals && v > 1.5 ? 0.075 : 0, 0.03, clamp(freewheelRate(v) / 96, 0.05, 4));
    const br = app.feel && app.feel.race ? app.feel.race.braking : 0;
    this.brake.set(0.12 * br * Math.min(1, v / 6) * (1 + 0.6 * wet), 0.05, 0, 2500 + 90 * v);

    /* le cœur, à haute intensité ; il suit l'effort avec quelques secondes de retard, comme en vrai */
    this.effort += (effort - this.effort) * (1 - Math.exp(-dt / 6));
    const H = heartTone(me.w, this.effort, me.hr, this.H);
    this.beatT -= dt;
    if (this.beatT <= 0 && H.gain > 0.02 && !me.st && !me.fin) { this.beatT = 60 / H.bpm; mx.shot(this.B.heart, 'velo', { gain: H.gain }); }

    /* air et pluie */
    const along = A.wind.x * q.tx + A.wind.y * q.tz, N = windTone(v, along, me.dr || 0, this.W);
    this.buff = (this.buff || 0) + dt * (2 + 0.4 * N.air);
    // rafales légères : plus marquées, elles s'entendent comme un souffle
    const fl = 1 + 0.07 * Math.sin(this.buff * 1.7) * Math.sin(this.buff * 0.63) + 0.05 * Math.sin(this.buff * 5.1) * Math.sin(this.buff * 1.31);
    this.wind.set(N.gain * fl, 0.12, 0, N.freq * fl);
    this.rain.set(wx && !(A.state === 'neige') ? 0.5 * Math.pow(clamp(wx.rain, 0, 1), 0.7) : 0, 0.6);
    if (A.thunder) { this.scape.thunder(A.thunder); A.thunder = 0; }

    /* mixage */
    st.cam = app.director ? app.director.mode : 'chase'; st.effort = effort; st.crowd = this.scape.crowd.x; st.thunder = this.scape.thunderK;
    // pendant le film de l'arrivée, on raconte le film, pas la course une deuxième fois
    const co = D.fr && D.fr.coach;
    if (co) this.talk.coach(co, this.coachOn); else if (this.talk.coached) { this.talk.coached = false; this.talk.stop(); } else if (this.voiceOn) { if (D && D.film) this.talk.film(D); else this.talk.update(dt, app, this.scape); }
    mx.setBuses(mixTargets(st, this.M)); mx.level(dt, this.talk.speaking);
  }

  /** Un bidon touche le sol en p à la vitesse h (m/s). */
  bottle(p, h) {
    if (this.on && this.scape) this.scape.one({ x: p.x, y: p.y, z: p.z }, this.B.bottle, Math.min(1.4, 0.25 * h), 0.9 + 0.25 * Math.random());
  }

  /** Sons brefs demandés par js/feel.js. */
  event(name, a, b, act) {
    if (!this.on || !this.bankReady) return;
    const mx = this.mx, B = this.B;
    if (name === 'flaque') mx.shot(B.splash, 'velo', { gain: 0.4 * a, rate: 0.9 + 0.25 * Math.random(), pan: Math.random() - 0.5 });
    else if (name === 'jonction') mx.shot(B.cobbles, 'velo', { gain: 0.35 * Math.min(1, a), rate: 0.8, freq: 260 }).stop(this.ctx.currentTime + 0.09);
    else if (name === 'sprint') { if (this.scape) this.scape.excite = Math.max(this.scape.excite, 0.5); }
    else if (name === 'pas') mx.shot(B.thud, 'monde', { gain: 0.9 * a * a, rate: 0.9 + 0.15 * Math.random(), send: 0.4 });
    else if (name === 'cri') {
      const own = CALL[b] && B.cries[CALL[b]], buf = b === 'dragon' ? B.roar[1] : b === 'trex' || b === 'diplo' ? B.roar[0] : own && own[0];
      if (buf && a > 0) mx.shot(buf, 'monde', { gain: (own ? 0.4 : 0.55) * a, rate: (own ? 1.2 : b === 'diplo' ? 0.55 : b === 'trex' ? 0.85 : 0.95) + 0.1 * Math.random(), send: 0.6 });
      this.talk.creature(b, act);
    }
    else if (name === 'sommet') { if (this.scape) this.scape.excite = Math.max(this.scape.excite, 0.5 * a); }
    else if (name === 'public' || name === 'arrivee') { if (this.scape) { this.scape.excite = 1; this.scape.folk.burst(name === 'arrivee' ? 1 : 0.5); } mx.shot(B.bravo || B.crowd, 'public', { gain: name === 'arrivee' ? 0.5 : 0.22, rate: 0.92 + 0.16 * Math.random(), send: 0.4 }).stop(this.ctx.currentTime + 5); }
  }
}
