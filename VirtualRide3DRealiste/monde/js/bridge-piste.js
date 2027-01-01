/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — vue du vélodrome pilotée par l'écran de course sur piste (Commun/js/jeu/piste-jeu.js). Même protocole que js/bridge.js, avec :
     course : {piste: true, key, name, seed, me: {name, color, gear}, cp, sex, nations: {FRA: [nom, dominante, détail, troisième]}, fans: [[c1, c2, c3], …]}
     frame  : riders : [{id, name, color, nat, sex, kind (avatar | bot | derny), s (m, à la ligne noire), vs (m/s le long de cette ligne), h (m de planches), vh, v, P, w, st, fin,
              pl, po, tone}] ; piste : {title, left, bell, next, rows, excite, intro, party, dash : [gauche, droite]}
     cmd    : {cmd: 'piste', ev: 'cloche' | 'clameur' | 'ola' | 'confettis' | 'choc', k} ; {cmd: 'piste', ev: 'fait', fait: {…}} : ce que les commentateurs racontent (js/commentary-piste.js) ; {cmd: 'dire', text, sub, ms} (affiché dans le casque) */
import { trad } from './langue.js';
import { Bridge, follow } from './bridge.js';
import { leanOf } from './velodrome.js';
import { addNation } from './team-kits.js';
import { nameOf } from './celebrations.js';

const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const POSES = ['tops', 'drops', 'stand', 'sprint', 'aero'];
const HEX = /^#[0-9a-f]{6}$/i;

export class TrackBridge extends Bridge {
  onCourse(m) {
    if (!m.piste || !globalThis.PYR || !globalThis.PYR.velodrome) { this.fail(trad('Course sur piste illisible.')); return; }
    if (m.key && m.key === this.key) { this.setGear(m.me && m.me.gear); return; }
    if (this.building) { this.pending = m; return; }
    this.key = m.key || String(Date.now());
    this.build(m, (num(m.seed, 1234) >>> 0) % 1000000);
  }

  async build(m, seed) {
    this.building = true; this.ready = false; this.course = m; this.seed = seed;
    this.status();
    for (const k in m.nations || {}) addNation(k, m.nations[k]);
    addNation('DER', ['Derny', '#1b1c20', '#4a4d55', '#1b1c20', 'DERNY']);
    if (m.me && m.me.gear) this.gear = m.me.gear;
    try {
      await this.app.buildWorld({ piste: true, name: String(m.name || trad('Vélodrome')).slice(0, 80), seed, fans: m.fans, me: Object.assign({}, m.me || {}, { gear: this.gear }) }, {});
    } catch (e) {
      console.error(e); this.building = false; this.fail(e.message || String(e)); this.app.fail(e.message || String(e));
      return;
    }
    this.world = this.app.world; this.film = null; this.arrival.reset(); this.legend(); this.cast.clear(); this.finished = false; this.won = null; this.building = false; this.ready = true;
    this.status();
    if (this.pending) { const p = this.pending; this.pending = null; this.onCourse(p); }
  }

  onCmd(m) {
    if (m.cmd === 'dire') { if (this.app.vr.on) this.app.vr.toast(String(m.text || ''), String(m.sub || ''), m.ms); return; }
    if (m.cmd !== 'piste') { super.onCmd(m); return; }
    if (m.ev === 'fait') { const s = this.app.sound; if (s && s.fact && m.fait) s.fact(m.fait); return; }
    const W = this.world, S = W && W.show; if (!S || !this.ready) return;
    const snd = this.app.sound, k = num(m.k, 1);
    if (m.ev === 'cloche') { W.hall.ring(); S.cheer(0.85); if (snd.on) snd.event('cloche', k); this.app.feel.kick(0, 0.1, 0.4, 0.4); }
    else if (m.ev === 'clameur') { S.cheer(k); if (snd.on) snd.event('clameur', k); }
    else if (m.ev === 'ola') W.hall.crowd.ola();
    else if (m.ev === 'confettis') { const c = this.me; if (c && this.at) S.burst(this.at.x, this.at.y, this.at.z); S.cheer(1); if (snd.on) snd.event('arrivee', 1); }
    else if (m.ev === 'choc') this.app.feel.kick(0.12 * k, 0.4 * k, 0.5 * k, 0.25);
  }

  frame(dt) {
    const F = this.fr, W = this.world, V = globalThis.PYR.velodrome;
    if (!F || !W || !this.ready) return;
    const ext = Math.min(0.3, (performance.now() - this.frAt) / 1000) * this.timeK, k = 1 - Math.exp(-dt / 0.09), list = [], meId = String(F.me);
    for (const o of F.riders) {
      let c = this.cast.get(o.id);
      const run = o.st ? 0 : 1, sT = num(o.s, 0) + run * num(o.vs, num(o.v, 0)) * ext, hT = num(o.h, 0.3) + run * num(o.vh, 0) * ext;
      if (!c) { c = { id: String(o.id), s: sT, h: hT, hdg: 0, bank: 0, lat: 0, fresh: true }; this.cast.set(o.id, c); }
      const jump = c.fresh || Math.abs(sT - c.s) > 40; c.fresh = false;
      c.sT = sT; c.s = follow(c.s, sT, dt);
      c.v = o.st ? 0 : num(o.v, 0);
      c.h = jump ? hT : c.h + (hT - c.h) * k;
      c.lat = V.offset(c.s, c.h);
      c.hdg = jump ? 0 : c.hdg + (Math.atan2(num(o.vh, 0), Math.max(4, c.v)) - c.hdg) * k;
      const lean = leanOf(c.s, c.h, c.v) + 0.35 * c.hdg;
      c.bank = jump ? lean : c.bank + (lean - c.bank) * k;
      c.down = 0; c.downSide = 1;
      c.P = num(o.P, c.v > 1 ? 200 : 0); c.w = o.w; c.hr = o.hr; c.dr = num(o.dr, 0);
      c.pos = c.po = POSES.includes(o.po) ? o.po : 'drops'; c.standing = c.pos === 'stand'; c.tuck = false;
      c.name = String(o.name || trad('Coureur')).slice(0, 40); c.color = HEX.test(o.color) ? o.color : '#6f6d66'; c.bikeColor = HEX.test(o.bc) ? o.bc : undefined;
      c.nat = o.kind === 'derny' ? 'DER' : o.nat || ''; c.tone = o.tone; c.num = o.num;
      c.kind = o.kind; c.sex = o.sex; c.fin = !!o.fin; c.st = !!o.st; c.pl = o.fin ? num(o.pl, 0) : 0; c.ally = !!o.al;
      c.toLine = o.fin ? -1 : 1e9;       // la célébration part à la ligne (js/rider-anim.js) ; avant, chacun roule
      c.cp = num(o.cp, 0) || undefined;
      list.push(c);
    }
    if (F !== this.kept) {
      this.kept = F;
      if (!this.film) this.arrival.add(num(F.rt, num(F.t, 0)), F.riders.map((o, i) => ({ id: list[i].id, fin: !!o.fin, ft: o.ft, pl: o.pl, x: { s: num(o.s, 0), h: num(o.h, 0.3), v: list[i].v, vs: num(o.vs, list[i].v), vh: num(o.vh, 0), P: list[i].P, po: list[i].po } })));
    }
    list.sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : 0));
    this.me = list.find((c) => c.id === meId) || null; this.list = list;
    const p = F.piste || {}, S = W.show;
    // où est la tête du groupe : le public se lève devant elle
    let lead = null; for (const c of list) if (c.kind !== 'derny' && !c.fin && (!lead || c.s > lead.s)) lead = c;
    const at = lead || this.me; if (at) { const q = V.at(at.s, at.h, this._q || (this._q = {})); this.pack = this.pack || {}; this.pack.x = q.x; this.pack.z = q.z; S.pack = this.pack; }
    if (this.me) { const q = V.at(this.me.s + 6, this.me.h, this._q2 || (this._q2 = {})); this.at = q; }
    S.excite = clamp(num(p.excite, 0.25), 0, 1); S.intro = !!p.intro; S.party = num(p.party, 0);
    W.hall.show(p);
    this.app.director.hot = S.excite;
    if (this.film) { this.runFilm(dt, F); return; }
    this.finale();
    if (this.app.riders) { this.app.riders.cel = Number.isInteger(F.cel) ? F.cel : undefined; this.app.riders.set(list, meId, dt); }
  }

  /** Vainqueur : la caméra le prend de face le temps de sa célébration, puis revient derrière lui ; sinon, elle ne quitte jamais le coureur suivi. */
  finale() {
    const D = this.app.director, me = this.me;
    if (!me || !me.fin || me.pl !== 1 || this.app.vr.on) { this.won = null; D.play(null); return; }
    if (this.won === null) { this.won = performance.now(); const cel = nameOf(this.fr.cel); if (cel) this.post({ type: 'celebration', text: cel }); }
    D.play(performance.now() - this.won < 8500 ? 'face' : null, me);
  }

  filmRules() { const V = globalThis.PYR.velodrome; return { side: 'h', line: (s) => Math.round(s / V.L) * V.L, free: () => [0.1, V.WIDTH - 0.6] }; }
  filmPose(c, x) {
    const V = globalThis.PYR.velodrome;
    c.s = x.s; c.h = x.h; c.lat = V.offset(x.s, x.h); c.hdg = Math.atan2(num(x.vh, 0), Math.max(4, c.v)); c.bank = leanOf(x.s, x.h, c.v) + 0.35 * c.hdg;
    c.pos = c.po = x.po || 'drops'; c.standing = c.pos === 'stand';
  }

  focus() {
    const m = this.film && this.film.star ? this.film.star : this.me;
    if (!m) return { s: -6, lat: 0, v: 0, head: 1.5 };
    return { s: m.s, lat: m.lat, v: m.v, head: 1.46, shake: 0, lean: m._lean === undefined ? m.bank : m._lean, stand: m._stand || 0 };
  }

  vrData() {
    const F = this.fr, m = this.me;
    if (!F || !m) return null;
    const o = F.riders.find((x) => String(x.id) === String(F.me)) || {}, p = F.piste || {};
    return { v: m.v, P: num(o.P, 0), w: Number.isFinite(o.w) ? clamp(o.w, 0, 1) : null, piste: true, a: (p.dash || [])[0] || '', b: (p.dash || [])[1] || '', time: p.left > 0 ? (p.left === 1 ? trad('Dernier tour') : p.left + trad(' tours')) : '', rank: num(p.rank, 1), total: num(p.total, 1) };
  }
  vrManual() { return trad('Stick gauche : monter ou descendre dans la piste. Stick droit haut et bas : effort. Gâchette gauche : retenir. Stick droit appuyé : changer de vue'); }
  updateHud() {}
  applyEnv() {}
  sectorCheck() {}
}
