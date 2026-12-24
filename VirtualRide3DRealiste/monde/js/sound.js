/* Virtual Ride 3D Réaliste — sons, tous synthétisés (Web Audio, aucun fichier). Ce module joue ce que le coureur produit et ressent : pneus
   selon le revêtement, roue libre (cliquets à la cadence exacte de la roue), chaîne sous charge, changements de vitesse, freins,
   respiration à l'effort, vent aux oreilles selon la vitesse, le vent et l'abri des roues, pluie ; plus les sons brefs demandés par
   js/feel.js (event). Autour : js/audio-scape.js (peloton, public, nature, dans l'espace), js/audio-core.js (bus, réverbération,
   limiteur), js/audio-bank.js (sons calculés), js/audio-dsp.js (réglages), js/music.js (musique, coupée par défaut).
   Le son ne démarre qu'après un geste (règle des navigateurs). */
import * as BANK from './audio-bank.js';
import { Mixer } from './audio-core.js';
import { Scape } from './audio-scape.js';
import { Music, intensity } from './music.js';
import { tyreTone, windTone, freewheelRate, pickGear, cadence, mixTargets, ZONES, clamp, smooth } from './audio-dsp.js';

const RATE = 24000, HI = 44100;
const MKEY = 'pyr.realiste.musique';

/** Recettes de la banque, calculées une par une au démarrage (l'image ne se fige pas) : [nom, cadence, fonction]. */
const TASKS = [
  ['pink', HI, () => BANK.pink(HI, 3, 1)], ['freewheel', HI, () => BANK.freewheel(HI, 24, 2)], ['chain', RATE, () => BANK.chain(RATE, 3)],
  ['shift', HI, () => BANK.shift(HI, 4)], ['cobbles', RATE, () => BANK.cobbles(RATE, 40, 5)], ['gravel', RATE, () => BANK.gravel(RATE, 6)],
  ['breathIn', RATE, () => BANK.breath(RATE, 0, 0.8, 7)], ['breathOut', RATE, () => BANK.breath(RATE, 1, 0.9, 8)], ['rain', RATE, () => BANK.rain(RATE, 9)],
  ['splash', RATE, () => BANK.splash(RATE, 10)], ['bottle', RATE, () => BANK.bottle(RATE, 11)], ['crowd', RATE, () => BANK.crowd(RATE, 90, 12)],
  ['claps', RATE, () => BANK.claps(RATE, 26, 13)], ['stream', RATE, () => BANK.stream(RATE, 14)], ['crickets', RATE, () => BANK.crickets(RATE, 9, 15)],
  ['bells.0', RATE, () => BANK.cowbell(RATE, 520, 16)], ['bells.1', RATE, () => BANK.cowbell(RATE, 690, 17)], ['bells.2', RATE, () => BANK.cowbell(RATE, 880, 18)],
  ['birds.0', RATE, () => BANK.bird(RATE, 0, 19)], ['birds.1', RATE, () => BANK.bird(RATE, 1, 20)], ['birds.2', RATE, () => BANK.bird(RATE, 2, 21)], ['birds.3', RATE, () => BANK.bird(RATE, 3, 22)],
  ['thunder.0', RATE, () => BANK.thunder(RATE, 1, 23)], ['thunder.1', RATE, () => BANK.thunder(RATE, 3, 24)],
  ['thud', RATE, () => BANK.thud(RATE, 25)], ['roar.0', RATE, () => BANK.roar(RATE, 62, 0.15, 26)], ['roar.1', RATE, () => BANK.roar(RATE, 88, 0.55, 27)],
];

export class Sound {
  /** ctx : contexte audio déjà ouvert (essais hors ligne) ; sinon il est créé au premier geste. */
  constructor(ctx) {
    this.on = false; this.ctx = null; this.given = ctx || null;
    let m = false;
    try { m = localStorage.getItem(MKEY) === '1'; } catch (e) { /* stockage indisponible */ }
    this.musicOn = m;
    if (!ctx) this._menu();
  }

  _menu() {
    const close = document.getElementById('m-close');
    let box = document.getElementById('m-music');
    if (!box && close) { const l = document.createElement('label'); box = document.createElement('input'); box.type = 'checkbox'; box.id = 'm-music'; l.append(box, ' Musique (suit l\'effort et la course)'); close.before(l); }
    if (!box) return;
    box.checked = this.musicOn;
    box.onchange = () => { this.musicOn = box.checked; try { localStorage.setItem(MKEY, box.checked ? '1' : '0'); } catch (e) { /* stockage indisponible */ } };
  }

  setOn(v) {
    this.on = !!v;
    if (this.on && !this.ctx) this.start();
    if (this.ctx && this.mx) {
      if (this.on && this.ctx.state === 'suspended') this.ctx.resume();
      this.mx.master.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, 0.1);
    }
  }

  /** Page cachée : le contexte est suspendu, puis repris si le son est allumé. */
  hush(hidden) {
    if (!this.ctx || this.given) return;
    if (hidden) this.ctx.suspend(); else if (this.on) this.ctx.resume();
  }

  /** Ouvre le contexte et calcule la banque ; résout quand tout peut sonner. */
  async start() {
    let C = this.given;
    if (!C) { try { C = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { return; } }
    this.ctx = C;
    const mx = this.mx = new Mixer(C), B = this.B = {};
    if (this.on) mx.master.gain.setTargetAtTime(0.9, C.currentTime, 0.1);
    for (const [name, rate, make] of TASKS) {
      const b = mx.buffer(make(), rate), [k, i] = name.split('.');
      if (i === undefined) B[k] = b; else (B[k] = B[k] || [])[+i] = b;
      if (!this.given) await new Promise((r) => setTimeout(r, 8));
    }
    for (const z of Object.keys(ZONES)) { mx.impulse(z); if (!this.given) await new Promise((r) => setTimeout(r, 8)); }
    const L = (buf, type, f, q) => mx.loop(buf, 'velo', type, f, q);
    this.wind = L(B.pink, 'lowpass', 500, 0.5); this.windHi = L(B.pink, 'bandpass', 1400, 0.6);
    this.roll = L(B.pink, 'bandpass', 600, 0.7); this.rumble = L(B.cobbles, 'lowpass', 900, 0.5); this.crunch = L(B.gravel, 'highpass', 700, 0.4);
    this.hiss = L(B.pink, 'highpass', 2600, 0.5); this.free = L(B.freewheel, 'highpass', 900, 0.5); this.chain = L(B.chain, 'bandpass', 2300, 0.5);
    this.brake = L(B.pink, 'bandpass', 3400, 2.2);
    this.rain = mx.loop(B.rain, 'meteo', 'highpass', 300, 0.4);
    this.gear = -1; this.breathT = 0; this.breathPhase = 0; this.shiftT = 0;
    this.T = {}; this.W = {}; this.M = {}; this.st = { cam: 'chase', effort: 0, crowd: 0, thunder: 0, music: false };
    this.f = { x: 0, y: 0, z: -1 }; this.u = { x: 0, y: 1, z: 0 };
    this.mst = { effort: 0, left: 1e5, sprint: false, crowd: 0 };
    this.bankReady = true;
  }

  update(dt, app) {
    const world = app.world, D = app.driver;
    if (!this.on || !this.bankReady || !world || !world.ready || !D) return;
    // un nouveau monde : la nature sonore est refaite
    if (this.world !== world) { this.world = world; if (this.scape) this.scape.dispose(); this.scape = new Scape(this.mx, this.B, world, world.seed || 1); this.music = this.music || new Music(this.mx, this.B.pink, world.seed || 1); if (world.vfx) world.vfx.onDebris = (p, h) => this.bottle(p, h); }
    const mx = this.mx, t = this.ctx.currentTime, f = D.focus(), me = D.me || {}, v = f.v || 0, A = world.atmo, wx = world.weather, wet = wx ? wx.wet : 0, st = this.st;
    const e = app.engine.camera.matrixWorld.elements, F = this.f, U = this.u;
    F.x = -e[8]; F.y = -e[9]; F.z = -e[10]; U.x = e[4]; U.y = e[5]; U.z = e[6];
    const cam = app.engine.camera.position;
    mx.listener(cam, F, U);
    this.scape.update(dt, app, cam, F, f);
    const set = (l, g, tc) => l.g.gain.setTargetAtTime(g, t, tc || 0.12);

    /* vélo du joueur */
    const surf = world.surfaceAt(f.s), T = tyreTone(surf, v, wet, this.T), q = world.path.sample(f.s, this._q || (this._q = {}));
    set(this.roll, T.roll * 1.1); this.roll.f.frequency.setTargetAtTime(T.freq, t, 0.15);
    set(this.rumble, 0.42 * T.rumble); this.rumble.src.playbackRate.setTargetAtTime(clamp(T.rumbleHz / 40, 0.15, 2.4), t, 0.1);
    set(this.crunch, T.crunch * 1.5); this.crunch.src.playbackRate.setTargetAtTime(clamp(0.6 + v * 0.05, 0.6, 1.5), t, 0.2);
    set(this.hiss, T.hiss);
    const P = Number.isFinite(me.P) ? me.P : v > 1 ? 150 : 0, cp = me.cp || (D.course && Number(D.course.cp)) || 280, effort = P / cp, pedals = P > 15 && v > 0.5;
    set(this.free, !pedals && v > 1.5 ? 0.075 : 0, 0.03); this.free.src.playbackRate.setTargetAtTime(clamp(freewheelRate(v) / 96, 0.05, 4), t, 0.05);
    // transmission : la chaîne tourne à la cadence et chante plus sous la charge ; un rapport qui change claque
    const g = pickGear(this.gear, Math.max(v, 1.5)), rpm = cadence(g, v);
    this.shiftT -= dt;
    if (g !== this.gear) { if (this.gear >= 0 && pedals && this.shiftT < 0) { this.shiftT = 0.7; mx.shot(this.B.shift, 'velo', { gain: 0.20 + 0.10 * Math.min(1, effort), rate: 0.95 + 0.1 * Math.random() }); } this.gear = g; }
    set(this.chain, pedals ? 0.016 + 0.045 * smooth(0.3, 1.5, effort) : 0, 0.06); this.chain.src.playbackRate.setTargetAtTime(clamp(rpm / 88, 0.25, 1.8), t, 0.1);
    const br = app.feel && app.feel.race ? app.feel.race.braking : 0;
    set(this.brake, 0.12 * br * Math.min(1, v / 6) * (1 + 0.6 * wet), 0.05); this.brake.f.frequency.setTargetAtTime(2500 + 90 * v, t, 0.1);
    this._breath(dt, effort, mx);

    /* air et pluie */
    const along = A.wind.x * q.tx + A.wind.y * q.tz, N = windTone(v, along, me.dr || 0, this.W);
    this.buff = (this.buff || 0) + dt * (2 + 0.4 * N.air);
    const fl = 1 + 0.16 * Math.sin(this.buff * 1.7) * Math.sin(this.buff * 0.63) + 0.1 * Math.sin(this.buff * 5.1) * Math.sin(this.buff * 1.31);
    set(this.wind, N.gain * fl); this.wind.f.frequency.setTargetAtTime(N.freq * fl, t, 0.1);
    set(this.windHi, 0.10 * N.gain * fl); this.windHi.f.frequency.setTargetAtTime(900 + 60 * N.air, t, 0.2);
    set(this.rain, wx && !(A.state === 'neige') ? 0.5 * Math.pow(clamp(wx.rain, 0, 1), 0.7) : 0, 0.6);
    if (A.thunder) { this.scape.thunder(A.thunder); A.thunder = 0; }

    /* mixage et musique */
    st.cam = app.director ? app.director.mode : 'chase'; st.effort = effort; st.crowd = this.scape.crowd.x; st.thunder = this.scape.thunderK; st.music = this.musicOn;
    mx.setBuses(mixTargets(st, this.M));
    if (this.musicOn) { const m = this.mst; m.effort = effort; m.sprint = !!(app.feel && app.feel.race && app.feel.race.sprinting); m.crowd = st.crowd; m.left = Math.max(0, world.toS(world.pyrLen) - f.s); this.music.update(dt, intensity(m)); }
  }

  // respiration : inspiration puis expiration, plus rapide et plus forte à l'effort ; muette au repos
  _breath(dt, effort, mx) {
    this.fatigue = (this.fatigue || 0) + (effort - (this.fatigue || 0)) * (1 - Math.exp(-dt / 6));
    const k = smooth(0.55, 1.25, this.fatigue);
    this.breathT -= dt;
    if (k < 0.03 || this.breathT > 0) return;
    const out = this.breathPhase = 1 - this.breathPhase, period = 1.9 - 0.85 * k;
    this.breathT = period * (out ? 0.55 : 0.45);
    mx.shot(out ? this.B.breathOut : this.B.breathIn, 'velo', { gain: (out ? 0.16 : 0.07) * k, rate: (0.95 + 0.1 * Math.random()) * (0.85 + 0.35 * k) });
  }

  /** Un bidon touche le sol en p à la vitesse h (m/s). */
  bottle(p, h) {
    const v = this.on && this.scape && this.scape._free();
    if (!v) return;
    const c = this.scape.lp, d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
    v.until = this.scape.t + 0.2; v.set(p.x, p.y, p.z, 1, d, 0, 0.001); v.shot(this.B.bottle, Math.min(1.4, 0.25 * h), 0.9 + 0.25 * Math.random());
  }

  /** Sons brefs demandés par js/feel.js. */
  event(name, a, b) {
    if (!this.on || !this.bankReady) return;
    const mx = this.mx, B = this.B;
    if (name === 'flaque') mx.shot(B.splash, 'velo', { gain: 0.4 * a, rate: 0.9 + 0.25 * Math.random(), pan: Math.random() - 0.5 });
    else if (name === 'jonction') mx.shot(B.cobbles, 'velo', { gain: 0.35 * Math.min(1, a), rate: 0.8, freq: 260 }).stop(this.ctx.currentTime + 0.09);
    else if (name === 'depasse') mx.shot(B.breathOut, 'peloton', { gain: 0.10 + 0.02 * Math.min(6, b || 0), rate: 0.42, pan: 0.75 * a, freq: 1300 });
    else if (name === 'sprint') { mx.shot(B.shift, 'velo', { gain: 0.3 * a, rate: 0.85 }); if (this.scape) this.scape.excite = Math.max(this.scape.excite, 0.5); }
    else if (name === 'pas') mx.shot(B.thud, 'monde', { gain: 0.9 * a * a, rate: 0.9 + 0.15 * Math.random(), send: 0.4 });
    else if (name === 'cri') mx.shot(b === 'dragon' ? B.roar[1] : b === 'trex' ? B.roar[0] : B.birds[0], 'monde', { gain: (b === 'unicorn' ? 0.12 : 0.55) * a, rate: b === 'unicorn' ? 1.6 : 0.95 + 0.1 * Math.random(), send: 0.6 });
    else if (name === 'sommet') { if (this.scape) this.scape.excite = Math.max(this.scape.excite, 0.5 * a); }
    else if (name === 'public' || name === 'arrivee') { if (this.scape) this.scape.excite = 1; mx.shot(B.crowd, 'public', { gain: name === 'arrivee' ? 0.5 : 0.25, send: 0.4 }).stop(this.ctx.currentTime + 5); }
  }
}
