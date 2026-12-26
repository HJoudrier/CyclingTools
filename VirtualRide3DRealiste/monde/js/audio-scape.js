/* Virtual Ride 3D Réaliste — tout ce qui sonne autour de la caméra, placé dans l'espace : peloton (pneus, roues libres), public, rivières,
   troupeaux, leurs cris et leurs sonnailles, animaux des fermes, oiseaux, grillons, vent dans les arbres, tonnerre. Quelques voix HRTF seulement, prêtées aux sources les
   plus proches ; hauteur selon l'effet Doppler, timbre et niveau selon la distance et le relief. */
import { Voice } from './audio-core.js';
import { BELLS } from './fauna-rules.js';
import { treesAt } from './vfx-cover.js';
import { doppler, occlusion, tyreTone, freewheelRate, soundscape, zoneOf, cheer, clamp, smooth, rng } from './audio-dsp.js';

const PELOTON = 7, HERD_STEP = 700, CRY = 130;
/** Cri d'une espèce qui n'a pas le sien : [enregistrement, vitesse de lecture]. */
const BORROW = { goose: ['duck', 0.72] };

export class Scape {
  constructor(mx, bank, world, seed) {
    this.mx = mx; this.B = bank; this.world = world;
    this.t = 0; this.scanT = 0; this.occT = 0; this.occI = 0;
    this.lp = { x: 0, y: 0, z: 0 }; this.lv = { x: 0, y: 0, z: 0 }; this.first = true;
    this.crowd = { x: 0 }; this.excite = 0; this.thunderK = 0;
    this.near = [];
    this.ctxt = { rain: 0, T: 18, sunY: 1, hour: 12, snow: 0, forest: 0, alt: 0, village: 0, south: false, wind: 0, bridge: 0, relief: 0 };
    this.S = {}; this.tone = {}; this.q = {};
    this.ground = (x, z) => world.terrain.heightAt(x, z);
    const V = (bus, o) => new Voice(mx, bus, o);
    this.pel = Array.from({ length: PELOTON }, () => { const v = V('peloton', { ref: 1.6, roll: 1.15, send: 0.35 }); v.roll = v.loop(bank.pink, 'bandpass', 700, 0.7); v.wheel = v.loop(bank.freewheel, null); v.id = null; return v; });
    // public : trois grappes (gauche, droite, derrière), clameur et applaudissements
    this.pub = [0, 1, 2].map((i) => { const v = V('public', { ref: 7, roll: 1.1, send: 0.8 }); v.cry = v.loop(bank.crowd, null); v.clap = v.loop(bank.claps, null); v.cry.src.playbackRate.value = 0.96 + 0.05 * i; v.c = { x: 0, y: 0, z: 0, n: 0 }; return v; });
    this.riv = [0, 1].map((i) => { const v = V('monde', { ref: 9, roll: 1.3, send: 0.3 }); v.eau = v.loop(bank.stream, null); v.eau.src.playbackRate.value = 0.9 + 0.12 * i; v.o = null; return v; });
    this.one = Array.from({ length: 5 }, () => { const v = V('monde', { ref: 12, roll: 1, send: 0.9 }); v.until = 0; return v; });
    // lit d'ambiance : quatre haut-parleurs virtuels aux points cardinaux, fixes par rapport au monde quand la tête tourne
    this.bed = [0, 1, 2, 3].map((i) => {
      const v = V('monde', { ref: 10, roll: 0.0001, send: 0 });
      v.leaf = v.loop(bank.pink, 'bandpass', 900 + 160 * i, 0.5); v.crick = v.loop(bank.crickets, null); v.crick.src.playbackRate.value = 0.94 + 0.05 * i;
      v.a = i * Math.PI / 2 + 0.4; v.gust = i * 1.7;
      return v;
    });
    this.sky = V('meteo', { ref: 60, roll: 0.6, send: 0.9 });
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

  _free() { for (const v of this.one) if (this.t > v.until) return v; return null; }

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
    // public proche : trois grappes
    const list = (W.roadside && W.roadside.crowd) || [], F = this._fwd;
    for (const v of this.pub) { v.c.x = v.c.y = v.c.z = v.c.n = 0; }
    for (const p of list) {
      const dx = p.x - cam.x, dz = p.z - cam.z, d2 = dx * dx + dz * dz;
      if (d2 > 90 * 90) continue;
      const ahead = dx * F.x + dz * F.z, right = -dx * F.z + dz * F.x, g = this.pub[ahead < -6 ? 2 : right > 0 ? 1 : 0].c, w = 1 / (1 + d2 / 400);
      g.x += p.x * w; g.y += p.y * w; g.z += p.z * w; g.n += w;
    }
    // rivières : les deux points d'eau les plus proches
    const src = this.water ? this.water.sources : [];
    let a = null, b = null, da = 150 * 150, db = da;
    for (const p of src) { const d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2; if (d < da) { b = a; db = da; a = p; da = d; } else if (d < db) { b = p; db = d; } }
    this.riv[0].o = a; this.riv[1].o = b;
  }

  update(dt, app, cam, fwd, focus) {
    const W = this.world, t = this.mx.ctx.currentTime, lp = this.lp, lv = this.lv;
    this.t += dt; this._fwd = fwd;
    // vitesse de l'auditeur, lissée ; oubliée à un changement de plan
    if (this.first || Math.hypot(cam.x - lp.x, cam.z - lp.z) > 12 + 40 * dt) { lv.x = lv.y = lv.z = 0; this.first = false; } else if (dt > 0) {
      const k = 1 - Math.exp(-dt * 8);
      lv.x += ((cam.x - lp.x) / dt - lv.x) * k; lv.y += ((cam.y - lp.y) / dt - lv.y) * k; lv.z += ((cam.z - lp.z) / dt - lv.z) * k;
    }
    lp.x = cam.x; lp.y = cam.y; lp.z = cam.z;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.5; this._scan(cam, focus.s); }
    this._peloton(dt, app, cam, t);
    this._public(dt, cam);
    for (const v of this.riv) {
      const o = v.o;
      if (!o) { v.mute(0.6); continue; }
      const d = Math.hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z);
      v.set(o.x, o.y, o.z, 0.9 * o.force, d, this._occ(v, o), 0.3); v.eau.g.gain.setTargetAtTime(1, t, 0.3);
    }
    this._ambience(dt, cam, t);
    this.thunderK = Math.max(0, this.thunderK - dt / 5);
    this.excite = Math.max(0, this.excite - dt / 9);
  }

  // occlusion par le relief : une voix est mesurée à la fois (8 lectures du terrain)
  _occ(v, o) {
    if (v.occAt === undefined || this.t - v.occAt > 0.4 + (v.occJ || (v.occJ = Math.random() * 0.3))) { v.occAt = this.t; v.occV = occlusion(this.lp, o, this.ground); }
    return v.occV;
  }

  _peloton(dt, app, cam, t) {
    const W = this.world, list = app.riders && app.riders.list, near = this.near, D = app.driver, me = D && D.me, own = app.director && (app.director.mode === 'chase' || app.director.mode === 'rider');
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
    // chaque voix garde son coureur tant qu'il reste parmi les plus proches
    for (const v of this.pel) if (v.id !== null && !near.some((o) => o.id === v.id)) { v.id = null; v.mute(0.1); }
    const wet = W.weather ? W.weather.wet : 0;
    for (const o of near) {
      const v = this.pel.find((x) => x.id === o.id) || this.pel.find((x) => x.id === null);
      if (!v) continue;
      v.id = o.id;
      const a = o._son, sp = o.v || 0, T = tyreTone(W.surfaceAt(o.s), sp, wet, this.tone);
      const ux = (cam.x - a.x) / Math.max(a.d, 0.5), uy = (cam.y - a.y) / Math.max(a.d, 0.5), uz = (cam.z - a.z) / Math.max(a.d, 0.5);
      const k = doppler((a.tx * ux + a.tz * uz) * sp, -(this.lv.x * ux + this.lv.y * uy + this.lv.z * uz));
      v.set(a.x, a.y, a.z, 1, a.d, 0, 0.12);
      v.roll.g.gain.setTargetAtTime((T.roll + 0.3 * T.rumble + T.crunch + T.hiss) * 1.5, t, 0.1);
      v.roll.f.frequency.setTargetAtTime(T.freq * 1.35 * k, t, 0.06); v.roll.src.playbackRate.setTargetAtTime(k, t, 0.06);
      const libre = (o.P === undefined ? 100 : o.P) < 15 && sp > 2 ? 1 : 0;
      v.wheel.g.gain.setTargetAtTime(libre * 0.10, t, 0.04);
      v.wheel.src.playbackRate.setTargetAtTime(clamp(freewheelRate(sp) / 96 * k, 0.05, 4), t, 0.08);
    }
  }

  _public(dt, cam) {
    let tot = 0;
    for (const v of this.pub) tot += v.c.n;
    const amb = cheer(this.crowd, clamp(tot / 16 + this.excite * (tot > 0.5 ? 0.6 : 0.25), 0, 1), dt), t = this.mx.ctx.currentTime;
    for (const v of this.pub) {
      const c = v.c;
      if (c.n < 0.05) { v.mute(0.8); continue; }
      const x = c.x / c.n, y = c.y / c.n + 1.5, z = c.z / c.n, share = Math.sqrt(c.n / Math.max(tot, 0.1));
      v.set(x, y, z, share, Math.hypot(x - cam.x, y - cam.y, z - cam.z), 0, 0.4);
      v.cry.g.gain.setTargetAtTime(0.25 * amb + 1.0 * amb * amb, t, 0.4); v.clap.g.gain.setTargetAtTime(0.45 * amb, t, 0.5);
    }
  }

  _ambience(dt, cam, t) {
    const S = this.S, c = this.ctxt;
    for (const v of this.bed) {
      v.gust += dt * (0.25 + 0.05 * c.wind);
      const raf = 0.55 + 0.45 * Math.sin(v.gust) * Math.sin(v.gust * 0.37 + 1);
      v.set(cam.x + Math.cos(v.a) * 10, cam.y + 2, cam.z + Math.sin(v.a) * 10, 1, 10, 0, 0.3);
      v.leaf.g.gain.setTargetAtTime(0.16 * (S.leaves || 0) * raf, t, 0.5);
      v.crick.g.gain.setTargetAtTime(0.055 * (S.crickets || 0) + 0.05 * (S.cicadas || 0), t, 1);
    }
    const at = (d0, d1, h) => { const a = Math.random() * 6.283, d = d0 + Math.random() * (d1 - d0), x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d, g = this.ground(x, z); return { x, z, y: Math.max(g === null ? cam.y : g, cam.y - 30) + h }; };
    const play = (p, buf, gain, rate) => {
      const v = buf && this._free();
      if (!v) return;
      v.until = this.t + buf.duration / rate + 0.1; v.set(p.x, p.y, p.z, 1, Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), occlusion(cam, p, this.ground), 0.001); v.shot(buf, gain, rate);
    };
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
    this.sky.set(this.lp.x + Math.cos(a) * d, this.lp.y + 60, this.lp.z + Math.sin(a) * d, 1, 40 * km, 0, 0.01);
    this.sky.shot(buf, 2.6 / (0.6 + 0.6 * km), 0.92 + 0.16 * Math.random(), delay);
    setTimeout(() => { this.thunderK = 1 / (0.7 + 0.5 * km); }, delay * 1000);
  }
  dispose() {
    for (const v of [...this.pel, ...this.pub, ...this.riv, ...this.one, ...this.bed, this.sky]) {
      for (const k of ['roll', 'wheel', 'cry', 'clap', 'eau', 'leaf', 'crick']) if (v[k]) v[k].src.stop();
      v.p.disconnect(); v.s.disconnect();
    }
  }
}
