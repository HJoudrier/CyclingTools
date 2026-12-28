/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le film de l'arrivée : la vue garde les dernières secondes de la course autour du passage du vainqueur, puis les rejoue une fois
   le joueur arrivé : ceux qui débouchent face à la ligne (un ralenti sur la fin), la photo finish si les premiers se tiennent, le vainqueur de face qui célèbre.
   Sans three.js ni DOM (tests/film-arrivee.test.js) ; bridge.js et bridge-piste.js le remplissent, placent les coureurs et posent les légendes.
     A = new Arrival({ line: (s) => abscisse de la ligne la plus proche de s, side: 'lat' | 'h', free: (x) => [min, max] place en travers })
     A.add(t, [{ id, fin, ft (heure de passage, s), pl (place), ghost, x: { s, v, vs, [side], … } }])   à chaque image de la course
     F = A.cut() → null (rien à montrer) ou le film ; F.step(dt) → { t, rate, shot: 'line' | 'photo' | 'face', riders: [{ id, x, fin, pl }] }, ou null à la fin
     F.star : le vainqueur ; F.photo : null, ou [{ id, place, gap }] */

const BEFORE = 6, AFTER = 9;              // s de course gardées avant et après le passage du premier
const LEAD = 5, PARTY = 8;                // s : début du film avant la ligne ; la célébration après elle
const SLOW = 0.35, HOLD = 5;              // ralenti ; s réelles de photo finish
export const CLOSE = 0.2;                 // s : écart sous lequel l'arrivée se juge à la photo
export const ALONE = 4;                   // s d'avance : le vainqueur célèbre avant la ligne (js/riders.js)
export const WHEEL = 0.91;                // m : le bord de la roue avant, devant le point suivi du coureur
const LONG = 1.8, WIDE = 0.62;            // m : place d'un coureur
const FADE = 3;                           // s : une correction de place s'efface de part et d'autre de la ligne

const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

/** Image à l'instant t entre deux images gardées : l'abscisse suit les vitesses, le reste est en ligne droite. */
export function between(a, b, t) {
  const h = b.t - a.t, k = h > 1e-6 ? Math.min(1, Math.max(0, (t - a.t) / h)) : 1, x = {};
  for (const n in b.x) { const p = a.x[n], q = b.x[n]; x[n] = Number.isFinite(p) && Number.isFinite(q) ? p + (q - p) * k : k < 0.5 && p !== undefined ? p : q; }
  const A = a.x, B = b.x, d = B.s - A.s, va = Number.isFinite(A.vs) ? A.vs : A.v, vb = Number.isFinite(B.vs) ? B.vs : B.v, k2 = k * k, k3 = k2 * k;
  // une vitesse qui ne colle pas au chemin fait (place corrigée, arrêt) : la ligne droite
  const ok = (v) => Math.abs(v * h - d) < 0.5 * Math.abs(d) + 0.3;
  if (ok(va) && ok(vb)) x.s = A.s * (2 * k3 - 3 * k2 + 1) + va * h * (k3 - 2 * k2 + k) + B.s * (3 * k2 - 2 * k3) + vb * h * (k3 - k2);
  return x;
}

export class Arrival {
  constructor(o) { this.o = o; this.reset(); }
  reset() { this.last = -Infinity; this.first = Infinity; this.log = new Map(); this.ends = new Map(); }

  add(t, riders) {
    if (t < this.last - 1) this.reset();                        // une autre course commence
    for (const r of riders) {
      if (r.ghost || !r.fin || !Number.isFinite(r.ft)) continue;
      this.ends.set(r.id, { ft: r.ft, pl: r.pl || 0 }); this.first = Math.min(this.first, r.ft);
    }
    if (t <= this.last || t > this.first + AFTER) return;       // course arrêtée, ou film complet
    this.last = t;
    for (const r of riders) {
      if (r.ghost) continue;
      let l = this.log.get(r.id); if (!l) this.log.set(r.id, l = []);
      l.push({ t, x: r.x });
      const from = Math.min(t, this.first) - BEFORE; let n = 0; while (n + 2 < l.length && l[n + 1].t < from) n++;      // une image d'avance, pour les temps accélérés
      if (n) l.splice(0, n);
    }
  }

  /** Où était un coureur à l'instant t (null : pas filmé à ce moment). */
  at(id, t) {
    const l = this.log.get(id); if (!l || !l.length || t < l[0].t - 0.05 || t > l[l.length - 1].t + 1.6) return null;
    let i = 1; while (i < l.length - 1 && l[i].t < t) i++;
    return l.length < 2 ? Object.assign({}, l[0].x) : between(l[i - 1], l[i], t);
  }

  cut() {
    const seen = [...this.ends].filter(([id, e]) => this.at(id, e.ft)).map(([id, e]) => Object.assign({ id }, e)).sort((a, b) => a.ft - b.ft || (a.pl || 99) - (b.pl || 99));
    if (!seen.length) return null;
    const star = seen.find((e) => e.pl === 1 && e.ft < this.first + 3) || seen[0], next = seen.find((e) => e !== star && e.ft >= star.ft);
    if (this.last - star.ft < 1) return null;
    // la photo ne juge que la place à la ligne : pas une course gagnée aux points par un autre que le premier à passer
    const tight = star === seen[0] && star.pl === 1 && next && next.ft - star.ft <= CLOSE;
    return new Film(this, seen, star, tight ? seen.slice(0, 3).filter((e) => e.ft - star.ft < 1) : null, !next || next.ft - star.ft >= ALONE);
  }
}

class Film {
  constructor(A, seen, star, tight, alone) {
    const v = Math.max(3, A.at(star.id, star.ft).v || 0);
    Object.assign(this, { A, star: star.id, ends: new Map(seen.map((e) => [e.id, e])), alone, t1: star.ft, wheel: star.ft - WHEEL / v, held: 0 });
    this.photo = tight && tight.map((e, i) => ({ id: e.id, place: i + 1, gap: e.ft - star.ft }));
    const first = A.log.get(star.id)[0].t;
    this.t = Math.max(first, this.t1 - LEAD); this.end = Math.min(this.t1 + PARTY, A.last);
    this.fix = new Map(); this._place(seen);
  }

  /** Chacun passe la ligne à son heure exacte (la course avance seconde par seconde), et personne n'est dans un autre à l'instant de la photo. */
  _place(seen) {
    const { line, side, free } = this.A.o, near = [];
    for (const e of seen) { const x = this.A.at(e.id, e.ft); this.fix.set(e.id, { ds: line(x.s) - x.s, at: e.ft, dy: 0 }); }
    for (const id of this.A.log.keys()) { const x = this._at(id, this.t1); if (x && Math.abs(x.s - line(x.s)) < 9) near.push({ id, x }); }
    near.sort((a, b) => b.x.s - a.x.s);
    near.forEach((o, i) => {
      const y0 = o.x[side], [lo, hi] = free(o.x), hit = (y) => near.slice(0, i).some((p) => Math.abs(p.x.s - o.x.s) < LONG && Math.abs(p.x[side] - y) < WIDE - 1e-6);
      if (!Number.isFinite(y0) || !hit(y0)) return;
      for (let d = 0.05; d < 6; d += 0.05) for (const y of [y0 + d, y0 - d]) if (y >= lo && y <= hi && !hit(y)) { o.x[side] = y; const f = this.fix.get(o.id) || { ds: 0, at: this.t1 }; f.dy = y - y0; this.fix.set(o.id, f); return; }
    });
  }

  _at(id, t) {
    const x = this.A.at(id, t), f = x && this.fix.get(id);
    if (f) { x.s += f.ds * (1 - smooth(Math.abs(t - f.at) / FADE)); if (f.dy) x[this.A.o.side] += f.dy * (1 - smooth((Math.abs(t - this.t1) - 1) / FADE)); }
    return x;
  }

  /** Vitesse du film : un ralenti dans la dernière seconde avant la ligne. */
  rate(t) { return t < this.t1 ? 1 - (1 - SLOW) * smooth((t - this.wheel + 1.3) / 0.6) : SLOW + (1 - SLOW) * smooth((t - this.t1) / 0.6); }

  step(dt) {
    let rate = this.rate(this.t), shot = this.t < (this.photo ? this.wheel : this.t1 + 0.12) ? 'line' : 'face';
    if (this.photo && this.held < HOLD && this.t >= this.wheel) { shot = 'photo'; rate = 0; this.held += dt; } else {
      const t = this.t + dt * rate;
      this.t = this.photo && this.held < HOLD ? Math.min(t, this.wheel) : t;                       // l'image s'arrête quand la roue touche la ligne
    }
    if (this.t > this.end) return null;
    const riders = [];
    for (const id of this.A.log.keys()) {
      const x = this._at(id, this.t); if (!x) continue;
      const e = this.ends.get(id), fin = !!e && this.t >= e.ft;
      riders.push({ id, x, fin, pl: e && (fin || (this.alone && id === this.star)) ? e.pl : 0 });
    }
    return { t: this.t, rate, shot, riders };
  }
}
