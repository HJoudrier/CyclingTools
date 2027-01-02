/* Virtual Ride 3D Réaliste — tout ce qui sonne autour de la caméra, placé dans l'espace : peloton (pneus, roues libres), public, rivières,
   troupeaux, leurs cris et leurs sonnailles, animaux des fermes, oiseaux, grillons, vent dans les arbres, tonnerre. Sept boucles au plus (peloton 2, public 2,
   rivière, feuillage, insectes), qui n'existent que quand on les entend, et cinq sons brefs à la fois ; hauteur selon l'effet Doppler, timbre et niveau selon la distance et le relief. */
import { Loop } from './audio-core.js';
import { Texture, Fans } from './audio-crowd.js';
import { BELLS } from './fauna-rules.js';
import { treesAt } from './vfx-cover.js';
import { doppler, occlusion, tyreTone, freewheelRate, soundscape, zoneOf, cheer, hear, clamp, smooth, rng } from './audio-dsp.js';

const PELOTON = 12, SHOTS = 5, HERD_STEP = 700, CRY = 130;
/** Cri d'une espèce qui n'a pas le sien : [enregistrement, vitesse de lecture]. */
const BORROW = { goose: ['duck', 0.72] };

export class Scape {
  constructor(mx, bank, world, seed) {
    this.mx = mx; this.B = bank; this.world = world;
    this.t = 0; this.scanT = 0;
    this.lp = { x: 0, y: 0, z: 0 }; this.lv = { x: 0, y: 0, z: 0 }; this.first = true;
    this.crowd = { x: 0 }; this.excite = 0; this.thunderK = 0;
    this.near = [];
    this.ctxt = { rain: 0, T: 18, sunY: 1, hour: 12, snow: 0, forest: 0, alt: 0, village: 0, south: false, wind: 0, bridge: 0, relief: 0 };
    this.S = {}; this.tone = {}; this.q = {};
    this.ground = (x, z) => world.terrain.heightAt(x, z);
    const L = (buf, bus, o) => new Loop(mx, buf, bus, o);
    // peloton : le roulement de tout le groupe, et la roue libre la plus proche
    this.pel = { roll: L(bank.pink, 'peloton', { type: 'bandpass', freq: 700, q: 0.7, pan: true, send: 0.35 }), wheel: L(bank.freewheel, 'peloton', { pan: true }) };
    // public : la clameur et les applaudissements, placés au milieu des spectateurs proches, et ceux d'entre eux que l'on distingue
    this.pub = { cry: new Texture(mx, bank.cheers, 'public', { pan: true, send: 0.8 }), clap: new Texture(mx, [bank.claps], 'public', { pan: true }) }; this.fans = { x: 0, y: 0, z: 0, n: 0 }; this.folk = new Fans(mx, bank); this.close = [];
    this.riv = L(bank.stream, 'monde', { type: 'lowpass', freq: 12000, pan: true }); this.brook = null;
    this.leaf = L(bank.pink, 'monde', { type: 'bandpass', freq: 1100, q: 0.5 }); this.crick = L(bank.crickets, 'monde', {}); this.gust = 0;
    this.busyT = []; this.h = {};
    this.water = world.systems.find((s) => s.sources && s.bodies) || null;
    // troupeaux : tirés de la graine, dans les alpages au bord du parcours
    const R = rng((seed ^ 0xc0b5) >>> 0), W = world, q = {};
    // les bêtes que l'on voit (js/fauna.js) portent leurs cloches ; à défaut, des troupeaux tirés de la graine
    this.herds = W.fauna ? W.fauna.herds.filter((h) => BELLS.includes(h.kind)).map((h) => ({ x: h.x, y: W.landscape.heightAt(h.x, h.z) + 1, z: h.z, n: h.kind === 'cow' ? 5 : 3, p: h.kind === 'cow' ? 0.85 + 0.2 * R() : 1.15 + 0.3 * R() })) : [];
    if (!W.fauna) for (let s = W.route.sStart + 200; s < W.route.sEnd - 100; s += HERD_STEP * (0.6 + 0.9 * R())) {
      W.path.sample(s, q);
      const side = R() < 0.5 ? -1 : 1, d = 35 + 80 * R(), i = clamp(Math.round(s / W.route.spacing), 0, W.route.n - 1);
      if (W.landscape.villageW && W.landscape.villageW[i] > 0) continue;
      this.herds.push({ x: q.x + q.rx * side * d, y: q.y + 1, z: q.z + q.rz * side * d, n: 3 + Math.floor(R() * 4), p: 0.85 + 0.35 * R() });
    }
    // toutes les bêtes que l'on voit peuvent se faire entendre
    this.flocks = W.fauna ? W.fauna.herds.filter((h) => bank.cries[(BORROW[h.kind] || [h.kind])[0]]) : [];
    this.beast = null;              // le troupeau le plus proche {kind, d} (js/commentary.js)
    this.nextBell = this.nextBird = this.nextOwl = 0; this.nextCry = 2; this.nextFarm = 6; this.nextCrow = 15;
  }

  /** Son bref en p ({x, y, z}) ; au plus cinq à la fois. */
  one(p, buf, gain, rate) {
    this.busyT = this.busyT.filter((t) => t > this.t);
    if (!buf || this.busyT.length >= SHOTS) return;
    this.busyT.push(this.t + buf.duration / rate);
    this.mx.shotAt(p, buf, 'monde', { gain, rate, ref: 12, roll: 1, occ: occlusion(this.lp, p, this.ground), send: 0.6 });
  }

  // contexte du lieu, relu deux fois par seconde
  _scan(cam, s) {
    const W = this.world, L = W.landscape, A = W.atmo, c = this.ctxt, R = W.route, i = clamp(Math.round(s / R.spacing), 0, R.n - 1), wx = W.weather, env = wx && wx.env;
    c.rain = wx ? wx.rain : 0; c.snow = Math.max(W.snowBase || 0, wx ? wx.snow : 0);
    c.T = env && Number.isFinite(env.T) ? env.T : 14 + 8 * Math.sin((W.doy - 105) / 365 * Math.PI * 2) - Math.max(0, cam.y - 300) * 0.006 + (A.sunDir.y > 0 ? 3 : -3);
    c.sunY = A.sunDir.y; c.hour = A.hour; c.wind = A.wind.length(); c.alt = cam.y; c.south = R.lat0 < 45.4;
    c.village = L.villageW ? L.villageW[i] : 0; c.bridge = L.bridgeMask && L.bridgeMask[i] ? 1 : 0;
    // forêt et relief : quelques sondages du paysage de Bike3D autour de la route
    let f = 0, up = 0;
    W.path.sample(s, this.q);
    for (let k = 0; k < 6; k++) {
      const side = k % 2 ? 1 : -1, d = 12 + 14 * (k >> 1), x = this.q.x + this.q.rx * side * d, z = this.q.z + this.q.rz * side * d;
      f += treesAt(L, x, z) / 6;
      const h = this.ground(this.q.x + this.q.rx * side * (90 + 70 * (k >> 1)), this.q.z + this.q.rz * side * (90 + 70 * (k >> 1)));
      if (h !== null) up = Math.max(up, (h - cam.y) / (90 + 70 * (k >> 1)));
    }
    c.forest = clamp(f, 0, 1); c.relief = smooth(0.08, 0.5, up);
    soundscape(c, this.S);
    this.mx.setZone(zoneOf(c));
    // public proche : son centre, les plus proches comptant davantage
    const list = (W.roadside && W.roadside.crowd) || [], g = this.fans;
    g.x = g.y = g.z = g.n = 0; const near = this.close; near.length = 0;
    for (const p of list) {
      const d2 = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2;
      if (d2 > 90 * 90) continue;
      const w = 1 / (1 + d2 / 400);
      g.x += p.x * w; g.y += p.y * w; g.z += p.z * w; g.n += w;
      if (d2 < 2000) near.push(p);
    }
    // le point d'eau le plus proche
    let bd = 150 * 150; this.brook = null;
    for (const p of this.water ? this.water.sources : []) { const d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2; if (d < bd) { this.brook = p; bd = d; } }
    this.brookOcc = this.brook ? occlusion(cam, this.brook, this.ground) : 0;
  }

  update(dt, app, cam, fwd, focus) {
    const lp = this.lp, lv = this.lv, ear = this.mx.ear;
    this.t += dt;
    // vitesse de l'auditeur, lissée ; oubliée à un changement de plan
    if (this.first || Math.hypot(cam.x - lp.x, cam.z - lp.z) > 12 + 40 * dt) { lv.x = lv.y = lv.z = 0; this.first = false; } else if (dt > 0) {
      const k = 1 - Math.exp(-dt * 8);
      lv.x += ((cam.x - lp.x) / dt - lv.x) * k; lv.y += ((cam.y - lp.y) / dt - lv.y) * k; lv.z += ((cam.z - lp.z) / dt - lv.z) * k;
    }
    lp.x = cam.x; lp.y = cam.y; lp.z = cam.z;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.5; this._scan(cam, focus.s); }
    // fil audio débordé (js/sound.js, _clock) : il ne reste que le vélo, le public, les sons brefs et les voix
    if (this.spare) { for (const l of [this.pel.roll, this.pel.wheel, this.riv, this.crick]) l.set(0, 0.3); } else this._peloton(app, cam, ear);
    this._public(dt, ear);
    if (this.spare) { /* rien */ } else if (this.brook) { const o = this.brook, h = hear(ear, o, 9, 1.3, this.brookOcc, this.h); this.riv.set(0.9 * o.force * h.gain, 0.3, 0, Math.min(12000, h.freq), h.pan); } else this.riv.set(0, 0.6);
    this._ambience(dt, cam);
    this.thunderK = Math.max(0, this.thunderK - dt / 5);
    this.excite = Math.max(0, this.excite - dt / 9);
  }

  _peloton(app, cam, ear) {
    const W = this.world, list = app.riders && app.riders.list, near = this.near, D = app.driver, me = D && D.me, own = app.director && (app.director.mode === 'chase' || app.director.mode === 'rider'), h = this.h;
    near.length = 0;
    if (list) for (const o of list) {
      if (o === me && own) continue;
      const q = W.path.sample(o.s, this.q), x = q.x + q.rx * (o.lat || 0), z = q.z + q.rz * (o.lat || 0), y = q.y + 0.4;
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (d > 70) continue;
      const a = o._son || (o._son = {}); a.x = x; a.y = y; a.z = z; a.d = d; a.tx = q.tx; a.tz = q.tz; near.push(o);
    }
    near.sort((a, b) => a._son.d - b._son.d);
    if (near.length > PELOTON) near.length = PELOTON;
    const wet = W.weather ? W.weather.wet : 0;
    // les roulements s'ajoutent en puissance ; le côté est la moyenne, le timbre celui du plus proche
    let pow = 0, side = 0, hz = 0, wheel = 0, wRate = 1, wPan = 0;
    for (const o of near) {
      const a = o._son, sp = o.v || 0, T = tyreTone(W.surfaceAt(o.s), sp, wet, this.tone), d = Math.max(a.d, 0.5);
      const ux = (cam.x - a.x) / d, uy = (cam.y - a.y) / d, uz = (cam.z - a.z) / d, k = doppler((a.tx * ux + a.tz * uz) * sp, -(this.lv.x * ux + this.lv.y * uy + this.lv.z * uz));
      hear(ear, a, 1.6, 1.15, 0, h);
      const g = (T.roll + 0.3 * T.rumble + T.crunch + T.hiss) * 1.5 * h.gain;
      pow += g * g; side += g * g * h.pan;
      if (!hz) hz = T.freq * 1.35 * k;
      if (!wheel && (o.P === undefined ? 100 : o.P) < 15 && sp > 2) { wheel = 0.10 * h.gain; wRate = clamp(freewheelRate(sp) / 96 * k, 0.05, 4); wPan = h.pan; }
    }
    this.pel.roll.set(Math.sqrt(pow), 0.12, 0, hz, pow ? side / pow : 0);
    this.pel.wheel.set(wheel, 0.05, wheel ? wRate : 0, 0, wPan);
  }

  _public(dt, ear) {
    const c = this.fans, amb = cheer(this.crowd, clamp(c.n / 60 + this.excite * (c.n > 0.5 ? 0.6 : 0.25), 0, 1), dt), h = this.h, p = this._c || (this._c = {});
    this.folk.update(dt, this.close, amb, clamp(c.n / 30, 0, 1), this.lv, this.spare);
    if (c.n < 0.05) { this.pub.cry.set(0, 0.8); this.pub.clap.set(0, 0.8); return; }
    p.x = c.x / c.n; p.y = c.y / c.n + 1.5; p.z = c.z / c.n; hear(ear, p, 7, 1.1, 0, h);
    this.pub.cry.set((0.25 * amb + 1.0 * amb * amb) * h.gain, 0.4, 0, 0, h.pan); this.pub.clap.set(0.45 * amb * h.gain, 0.5, 0, 0, h.pan);
  }

  _ambience(dt, cam) {
    const S = this.S, c = this.ctxt;
    this.gust += dt * (0.25 + 0.05 * c.wind);
    const raf = 0.7 + 0.2 * Math.sin(this.gust) * Math.sin(this.gust * 0.37 + 1);
    // un souffle d'air reste toujours : la campagne n'est jamais muette
    this.leaf.set(0.05 + 0.32 * (S.leaves || 0) * raf, 0.5);
    if (!this.spare) this.crick.set(0.11 * (S.crickets || 0) + 0.10 * (S.cicadas || 0), 1);
    const at = (d0, d1, h) => { const a = Math.random() * 6.283, d = d0 + Math.random() * (d1 - d0), x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d, g = this.ground(x, z); return { x, z, y: Math.max(g === null ? cam.y : g, cam.y - 30) + h }; };
    const play = (p, buf, gain, rate) => this.one(p, buf, gain, rate);
    const any = (l) => (l ? l[Math.floor(Math.random() * l.length)] : null), cries = this.B.cries, day = c.sunY > -0.05;
    if (this.t > this.nextCry) {
      // la bête la plus proche : plus elle est près, plus elle se fait entendre ; la nuit, il ne reste que le loup
      this.nextCry = this.t + 1; this.beast = null;
      let h = null, bd = CRY;
      for (const o of this.flocks) { const d = Math.hypot(o.x - cam.x, o.z - cam.z) - (o.r || 0); if (d < bd && (day || o.kind === 'wolf')) { bd = d; h = o; } }
      if (h) {
        const [kind, rate] = BORROW[h.kind] || [h.kind, 1], a = Math.random() * 6.283, r = (h.r || 5) * Math.sqrt(Math.random()), x = h.x + r * Math.cos(a), z = h.z + r * Math.sin(a), g = this.ground(x, z);
        this.beast = { kind: h.kind, d: bd };
        play({ x, y: (g === null ? cam.y : g) + 1, z }, any(cries[kind]), kind === 'wolf' ? 0.8 : 1, rate * (0.92 + 0.16 * Math.random()));
        this.nextCry = this.t + 2.5 + Math.random() * 6;
      }
    }
    // autour des villages : le chien, et le coq le matin ; dans les champs : le corbeau
    if (this.t > this.nextFarm) { this.nextFarm = this.t + 9 + Math.random() * 20; if (c.village > 0.3 && c.rain < 0.3) { const l = c.hour > 4.5 && c.hour < 11 && Math.random() < 0.6 ? cries.rooster : cries.dog; play(at(30, 80, 1), any(l), 0.7, 0.95 + 0.1 * Math.random()); } }
    if (this.t > this.nextCrow) { this.nextCrow = this.t + 22 + Math.random() * 45; if (day && c.rain < 0.3 && c.village < 0.3 && c.forest < 0.6) play(at(40, 100, 14), any(cries.crow), 0.6, 0.95 + 0.1 * Math.random()); }
    if (S.birds > 0.03 && this.t > this.nextBird) { this.nextBird = this.t + 1.5 + Math.random() * 6 / S.birds; play(at(12, 55, 7), any(this.B.birds), 0.6, 0.94 + Math.random() * 0.12); }
    if (S.owl > 0.2 && this.t > this.nextOwl) { this.nextOwl = this.t + 14 + Math.random() * 30; play(at(40, 90, 9), this.B.owl, 0.7, 0.95 + 0.1 * Math.random()); }
    if (S.bells > 0.05 && this.t > this.nextBell) {
      this.nextBell = this.t + 0.12 + Math.random() * 0.9;
      let h = null, bd = 170;
      for (const o of this.herds) { const d = Math.hypot(o.x - cam.x, o.z - cam.z); if (d < bd) { bd = d; h = o; } }
      if (h) { const p = { x: h.x + (Math.random() - 0.5) * 26, y: h.y, z: h.z + (Math.random() - 0.5) * 26 }, k = Math.floor(Math.random() * h.n); play(p, this.B.bells[k % 3], 0.75 * S.bells * (0.35 + 0.65 * Math.random()), h.p * (0.88 + 0.09 * k)); }
    }
  }

  /** Tonnerre à km kilomètres : le son arrive après l'éclair. */
  thunder(km) {
    const a = Math.random() * 6.283, d = 80 + 60 * km, buf = this.B.thunder[km < 1.6 ? 0 : 1], delay = Math.min(8, km * 2.9);
    const p = { x: this.lp.x + Math.cos(a) * d, y: this.lp.y + 60, z: this.lp.z + Math.sin(a) * d };
    this.mx.shotAt(p, buf, 'meteo', { gain: 2.6 / (0.6 + 0.6 * km), rate: 0.92 + 0.16 * Math.random(), when: delay, ref: 60, roll: 0.6, send: 0.9 });
    setTimeout(() => { this.thunderK = 1 / (0.7 + 0.5 * km); }, delay * 1000);
  }

  dispose() { for (const l of [this.pel.roll, this.pel.wheel, this.pub.cry, this.pub.clap, this.riv, this.leaf, this.crick]) l.stop(); this.folk.stop(); }
}
