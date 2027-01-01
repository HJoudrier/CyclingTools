/* Virtual Ride 3D Réaliste — sensations : relie ce qui se passe dans la course (revêtement, sprint, freinage, dépassement, sommet, col,
   arrivée, flaques) à la caméra (secousses et à-coups, js/cameras.js), aux vibrations de la manette et du téléphone, aux effets
   (js/vfx.js) et aux sons (js/sound.js). update(dt, app, focus) est appelé à chaque image, avant les caméras.
   Discret, et réglable : « Secousses et vibrations » dans le menu ⚙️ (gardé dans le navigateur). Si le système demande moins
   d'animations (prefers-reduced-motion), la caméra ne tremble pas du tout et les vibrations sont réduites de moitié. */
import { trad } from './langue.js';
import { RaceEvents, HapticMix, ROUGH, spring, speedLines } from './feel-core.js';

const KEY = 'pyr.realiste.sensations';
const PAD_MS = 80;          // la manette reçoit un nouvel ordre toutes les 80 ms, valable un peu plus longtemps

export class Feel {
  constructor(app) {
    this.app = app;
    this.race = new RaceEvents();
    this.hap = new HapticMix();
    this.t = 0; this.padT = 0; this.lastRumble = false; this.puddle = 5; this.phoneT = 0;
    this.shake = { x: 0, v: 0 };
    this.road = { surf: 'asphalt', y: 0, grade: 0 };
    this.q = {};
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.calm = !!(mq && mq.matches);
    if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { this.calm = e.matches; });
    this.touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches && navigator.vibrate);
    let on = true;
    try { on = localStorage.getItem(KEY) !== '0'; } catch (e) { /* stockage indisponible */ }
    this.on = on;
    this._menu();
  }

  _menu() {
    let box = document.getElementById('m-feel');
    const close = document.getElementById('m-close');
    if (!box && close) {
      const l = document.createElement('label');
      box = document.createElement('input'); box.type = 'checkbox'; box.id = 'm-feel';
      l.append(box, trad(' Secousses et vibrations'));
      close.before(l);
    }
    if (!box) return;
    box.checked = this.on;
    box.onchange = () => { this.on = box.checked; try { localStorage.setItem(KEY, this.on ? '1' : '0'); } catch (e) { /* stockage indisponible */ } };
  }

  /** À-coup : caméra (0–1), moteurs de la manette (0–1), durée (s). */
  kick(cam, strong, weak, dur) {
    if (!this.on) return;
    const d = this.app.director;
    if (cam > 0 && !this.calm && d && d.impulse) d.impulse(cam);
    this.hap.shot(this.t, strong, weak, dur);
    if (this.touch && this.t > this.phoneT) { this.phoneT = this.t + 0.4; navigator.vibrate(Math.round(18 + 60 * Math.max(strong, weak) * Math.min(1, dur * 2))); }
  }

  sound(name, a, b, c) { const s = this.app.sound; if (s && s.on && s.event) s.event(name, a, b, c); }

  update(dt, app, focus) {
    this.t += dt;
    const W = app.world, D = app.driver, me = D && D.me, dir = app.director;
    if (!W || !me) return;
    const q = W.path.sample(me.s, this.q), R = this.road;
    R.surf = W.surfaceAt(me.s); R.y = q.y; R.grade = q.grade;
    const cp = me.cp || (D.course && Number(D.course.cp)) || 280;
    const ev = this.race.update(dt, me, D.list || D.riders, cp, R, W.points && W.points.koms, W.toS(W.pyrLen));
    // secousse du revêtement : la valeur suit en douceur (pas de saut à la jonction, l'à-coup s'en charge)
    const r = ROUGH[R.surf] || ROUGH.asphalt, k = this.on && !this.calm ? 1 : 0;
    const sh = spring(this.shake, Math.max(r[0], focus.shake || 0) * k, 9, dt);
    if (dir) dir.shake = Math.max(0, sh);
    // traits de vitesse (style animé) : seulement derrière ou à la place du coureur
    const E = app.engine, near = dir && (dir.mode === 'chase' || dir.mode === 'rider'), fast = k && near ? speedLines(me.v, this.race.sprinting, this.race.effort) : 0;
    if (E && E.fast !== undefined) E.fast += (fast - E.fast) * (1 - Math.exp(-dt * (fast > E.fast ? 4 : 2)));
    const f = Math.min(1, me.v / 11), bed = r[1] * f;
    this.hap.bed(bed * (0.55 + 0.45 * Math.sin(this.t * 31) * Math.sin(this.t * 13.7)), Math.min(1, bed * 0.8 + 0.12 * this.race.braking * f));
    for (const e of ev) this._event(e, me, W, q);
    this._puddles(dt, me, W, q);
    this._pad(app);
  }

  _event(e, me, W, q) {
    const fx = W.vfx;
    if (e.type === 'sprint') { this.kick(0.10 * e.force, 0.35 * e.force, 0.6 * e.force, 0.35); this.sound('sprint', e.force); }
    else if (e.type === 'frein') { this.kick(0.08 * e.force, 0.15, 0.5 * e.force, 0.3); this.sound('frein', e.force); }
    else if (e.type === 'depasse') { this.kick(0.03, 0, 0.22, 0.14); }
    else if (e.type === 'sommet') { this.kick(0, 0.2, 0.3, 0.5); this.sound('sommet', Math.min(1, e.montee / 300)); }
    else if (e.type === 'revetement') {
      const a = ROUGH[e.de] || ROUGH.asphalt, b = ROUGH[e.vers] || ROUGH.asphalt, d = Math.abs(b[0] - a[0]);
      if (d > 0.2) this.kick(0.16 * d, 0.6 * d, 0.5 * d, 0.25);
      this.sound('jonction', d);
      if (e.vers === 'wet' && fx) this._splash(fx, me, q, 1);
    } else if (e.type === 'col') { this._confetti(fx, me, W, 0.4); this.kick(0.06, 0.3, 0.5, 0.6); this.sound('public', 1); }
    else if (e.type === 'arrivee') { this._confetti(fx, me, W, 1); this.kick(0.14, 0.6, 0.9, 1.1); this.sound('arrivee', 1); }
  }

  // canons à confettis de part et d'autre de l'arche, un peu devant le coureur
  _confetti(fx, me, W, k) {
    if (!fx) return;
    const n = Math.round(330 * k);
    for (const side of [-1, 1]) for (const ahead of [5, 11]) {
      const s = me.s + ahead, p = W.path.sample(s, {}), o = W.halfAt(s) + 0.6;
      fx.burst('confettis', { x: p.x + p.rx * o * side, y: p.y + 1.1, z: p.z + p.rz * o * side }, { n: Math.round(n / 2), sol: p.y, dir: { x: -p.rx * side * 2.2, y: 0, z: -p.rz * side * 2.2 } });
    }
  }

  _splash(fx, me, q, k) {
    const v = me.v || 0, lat = me.lat || 0;
    fx.burst('flaque', { x: q.x + q.rx * lat + q.tx * 0.4, y: q.y + 0.06, z: q.z + q.rz * lat + q.tz * 0.4 }, { n: Math.round(80 * k), sol: q.y, dir: { x: q.tx * v * 0.75, y: 0, z: q.tz * v * 0.75 } });
    this.kick(0.03, 0.12, 0.35 * k, 0.16);
    this.sound('flaque', k * Math.min(1, v / 10));
  }

  // chaussée détrempée : une flaque traversée de temps en temps
  _puddles(dt, me, W, q) {
    const wet = W.weather ? W.weather.wet : 0;
    if (wet < 0.6 || me.v < 4) return;
    this.puddle -= dt * me.v / 10;
    if (this.puddle < 0) { this.puddle = 4 + Math.random() * 9; if (W.vfx) this._splash(W.vfx, me, q, 0.4 + 0.6 * Math.random()); }
  }

  _pad(app) {
    if (this.t < this.padT) return;
    this.padT = this.t + PAD_MS / 1000;
    const pad = app.pad, k = this.on ? (this.calm ? 0.5 : 1) : 0, h = this.hap.sample(this.t);
    const on = k > 0 && (h.strong > 0.02 || h.weak > 0.02);
    if (!pad || !pad.rumble || (!on && !this.lastRumble)) return;
    pad.rumble(h.strong * k, h.weak * k, PAD_MS * 1.6, this.race.braking > 0.25 ? 0.4 * this.race.braking * k : 0);
    this.lastRumble = on;
  }
}
