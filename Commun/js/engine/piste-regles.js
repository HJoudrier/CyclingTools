/* author : Hugo Joudrier-Faure */
/* Wattlas — les règles des courses sur piste : keirin, scratch, course tempo, élimination, course aux points.
 *
 * Le compte des tours se fait sur d, la distance du coureur « tours pris déduits » : qui prend un tour au peloton recule d'un tour (d − 250 m) et repart
 * avec lui, qui en perd un avance d'un tour. Tout s'en déduit : l'ordre, le tour de la course (celui de la tête), les sprints (les premiers à atteindre
 * d = n tours) et la fin (chacun termine quand son d atteint la distance).
 *   - peloton : le groupe le plus nombreux (à égalité, le plus avancé). Un tour est pris quand on revient à moins de 5 m de son dernier coureur,
 *     perdu quand sa tête revient à moins de 5 m derrière soi ;
 *   - course aux points : 5, 3, 2, 1 points tous les dix tours, double au dernier sprint ; ±20 points par tour pris ou perdu ;
 *   - tempo : un point au premier de chaque tour à partir de la fin du cinquième ; ±20 ;
 *   - scratch : les tours, puis l'ordre à l'arrivée ;
 *   - élimination : tous les deux tours, le dernier dont la roue arrière passe la ligne sort ; les deux derniers se départagent au sprint ;
 *   - keirin : personne devant le derny avant sa sortie, à trois tours de la fin ; puis le premier sur la ligne.
 * Trois tours perdus : on quitte la course. */
(function (PYR) {
  'use strict';

  const V = PYR.velodrome, L = V.L;
  const NEAR = 5;                 // m : un tour est pris ou perdu à cette distance du peloton
  const HOLE = 14;                // m entre deux coureurs : au-delà, deux groupes
  const OUT_LAPS = 3;             // tours perdus : on quitte la course
  const LAP_PTS = 20;
  const LATE = 90;                // s après le vainqueur

  const KINDS = {
    keirin: { name: 'Keirin', max: 6, laps: { court: 6 }, neutral: false },
    points: { name: trad('Course aux points'), max: 24, laps: { court: 40, omnium: { m: 100, f: 80 }, champ: { m: 160, f: 100 } }, every: 10, neutral: true, gain: true },
    scratch: { name: 'Scratch', max: 24, laps: { court: 20, omnium: { m: 40, f: 30 }, champ: { m: 60, f: 40 } }, neutral: true, gain: true },
    tempo: { name: trad('Course tempo'), max: 24, laps: { court: 20, omnium: { m: 40, f: 30 }, champ: { m: 40, f: 30 } }, neutral: true, gain: true },
    elimination: { name: trad('Élimination'), max: 24, laps: {}, neutral: true },
  };
  /** Tours d'une épreuve : length 'court', 'omnium' ou 'champ', sex, n (coureurs, pour l'élimination : deux tours par éliminé). */
  function lapsOf(kind, length, sex, n) {
    if (kind === 'elimination') return 2 * (n - 1);
    const l = KINDS[kind].laps, x = l[length] || l.court;
    return typeof x === 'number' ? x : x[sex === 'f' ? 'f' : 'm'];
  }

  /** Prépare les règles d'une course dont les coureurs sont placés. o : {kind, laps, every}. */
  function init(race, o) {
    const K = KINDS[o.kind];
    race.rules = {
      kind: o.kind, laps: o.laps, every: o.every || K.every || 0, gain: !!K.gain,
      lap: -1, started: false, sprints: [], open: [], field: null, left: race.riders.length, elim: o.kind === 'elimination' ? 2 : 0, order: [], tWin: NaN, bell: false,
    };
    for (const r of race.riders) { r.d = r.s; r.k = Math.floor(r.d / L); r.taken = r.lost = 0; r.pts = o.pts && o.pts[r.id] || 0; r.pts0 = r.pts; r.fin = NaN; r.out = null; }
    if (o.kind === 'keirin') race.derny = derny(race);
    return race.rules;
  }

  function emit(race, type, data) {
    const e = Object.assign({ t: race.t, type }, data);
    race.events.push(e);
    if (race.onEvent) race.onEvent(e);
    return e;
  }

  const racing = (r) => !r.out && Number.isNaN(r.fin);
  const active = (race) => race.riders.filter(racing);

  /* ---------- derny ---------- */

  const DERNY = { v0: 30 / 3.6, v1: 50 / 3.6, laps: 3 };
  function derny(race) {
    const k = race.k;
    return {
      id: 'derny', derny: true, on: true, gone: false, s: 1.5, h: 0.3, v: DERNY.v0 * k, vh: 0, num: -1,
      move(rc, dt) {
        const end = DERNY.laps * L, x = Math.min(1, Math.max(0, this.s) / (end - 0.4 * L));
        if (this.on) {
          // il accélère régulièrement et atteint sa vitesse un peu avant sa sortie
          this.v = (DERNY.v0 + (DERNY.v1 - DERNY.v0) * x) * k;
          if (this.s >= end) { this.on = false; emit(rc, 'derny', { v: this.v }); }
        } else {
          this.h = Math.max(-2.6, this.h - 1.4 * dt);            // il descend sur le plat et s'arrête
          this.v = Math.max(0, this.v - 0.9 * dt);
          if (this.v < 0.5) this.gone = true;
        }
        this.s += this.v * dt;
      },
    };
  }

  /* ---------- groupes et tours pris ---------- */

  /** Groupes de la course, du plus avancé au dernier : [{riders (de la tête à la queue), head, tail}]. */
  function groups(race) {
    const a = active(race).sort((x, y) => y.d - x.d), out = [];
    for (const r of a) {
      const g = out[out.length - 1];
      if (g && g.tail - r.d <= HOLE) { g.riders.push(r); g.tail = r.d; } else out.push({ riders: [r], head: r.d, tail: r.d });
    }
    return out;
  }

  function gains(race, R) {
    const gs = groups(race);
    R.groups = gs;
    if (!gs.length) return;
    let f = gs[0];
    for (const g of gs) if (g.riders.length > f.riders.length) f = g;
    R.field = f;
    if (!R.gain || !R.started || !Number.isNaN(R.tWin)) return;   // la course est jouée : plus de tour à prendre
    for (const g of gs) {
      if (g === f) continue;
      for (const r of g.riders) {
        if (r.d - f.tail >= L - NEAR) {
          r.taken++; r.d -= L; r.k = Math.floor(r.d / L);
          if (R.kind !== 'scratch') r.pts += LAP_PTS;
          emit(race, 'tour-pris', { id: r.id });
        } else if (f.head - r.d >= L - NEAR) {
          r.lost++; r.d += L; r.k = Math.floor(r.d / L);
          if (R.kind !== 'scratch') r.pts -= LAP_PTS;
          emit(race, 'tour-perdu', { id: r.id, lost: r.lost });
          if (r.lost - r.taken >= OUT_LAPS) leave(race, r, 'tours');
        }
      }
    }
  }

  /** Un coureur quitte la course : éliminé, ou trois tours perdus. */
  function leave(race, r, why) {
    if (r.out) return;
    const R = race.rules;
    R.left--;
    r.out = { why, t: race.t, place: R.left + 1, leave: NaN };
    emit(race, 'sortie', { id: r.id, why, place: r.out.place });
  }

  /* ---------- sprints ---------- */

  const isSprint = (R, k) => (R.kind === 'points' ? k > 0 && k % R.every === 0 : R.kind === 'tempo' ? k >= 5 : false) && k <= R.laps;
  const scale = (R, k) => (R.kind === 'tempo' ? [1] : k === R.laps ? [10, 6, 4, 2] : [5, 3, 2, 1]);
  /** Prochain sprint (tour), ou 0. */
  function nextSprint(R) {
    const k = Math.max(0, R.lap) + 1;
    if (R.kind === 'points') { const n = Math.ceil(k / R.every) * R.every; return n <= R.laps ? n : 0; }
    if (R.kind === 'tempo') return k <= R.laps ? Math.max(5, k) : 0;
    if (R.kind === 'elimination') return R.elim;
    return R.laps;
  }

  /** Un coureur passe la ligne : k tours faits, à l'instant t. */
  function crossed(race, R, r, k, t) {
    if (k > R.lap) {
      R.lap = k;
      if (k === 0) { R.started = true; emit(race, 'depart', {}); }
      else {
        emit(race, 'tour', { lap: k, left: Math.max(0, R.laps - k) });
        if (R.kind !== 'elimination' && R.laps - k === 1) { R.bell = true; emit(race, 'cloche', { why: 'dernier' }); }
        else if (R.kind === 'points' && isSprint(R, k + 1)) emit(race, 'cloche', { why: 'sprint' });
        else if (R.kind === 'tempo' && isSprint(R, k + 1) && !isSprint(R, k)) emit(race, 'cloche', { why: 'sprint' });      // ensuite, il y en a un à chaque tour
        else if (R.kind === 'elimination' && k === R.elim - 1) emit(race, 'cloche', { why: R.left === 2 ? 'dernier' : 'elimination' });
      }
    }
    if (k <= 0) return;
    if (isSprint(R, k)) {
      let sp = R.sprints.find((x) => x.lap === k);
      if (!sp) { sp = { n: R.sprints.length + 1, lap: k, order: [], pts: scale(R, k), done: false }; R.sprints.push(sp); }
      if (!sp.done && !sp.order.includes(r.id)) {
        const p = sp.pts[sp.order.length] || 0;
        sp.order.push(r.id); r.pts += p;
        if (sp.order.length >= Math.min(sp.pts.length, active(race).length)) { sp.done = true; emit(race, 'sprint', { n: sp.n, lap: k, order: sp.order.slice(), pts: sp.pts }); }
      }
    }
    if (R.kind === 'elimination') return;
    if (k >= R.laps && Number.isNaN(r.fin)) finish(race, R, r, t);
  }

  function finish(race, R, r, t) {
    r.fin = t; r.vFin = r.v; R.order.push(r.id);
    if (Number.isNaN(R.tWin)) R.tWin = t;
    emit(race, 'arrivee', { id: r.id, rank: R.order.length, t });
  }

  function eliminations(race, R) {
    const a = active(race);
    if (a.length < 2) return;
    if (a.length === 2) {                                           // les deux derniers : le sprint
      const first = a.slice().sort((x, y) => x.tk - y.tk).find((r) => r.k >= R.elim);
      if (!first) return;
      const other = a.find((r) => r !== first);
      finish(race, R, first, first.tk);
      R.left = 1; finish(race, R, other, Math.max(first.tk, other.k >= R.elim ? other.tk : race.t) + 1e-6);
      return;
    }
    const back = a.filter((r) => r.d - PYR.pisteCourse.BIKE < R.elim * L);   // roue arrière pas encore passée
    if (back.length > 1) return;
    const last = back[0] || a.slice().sort((x, y) => x.d - y.d)[0];
    const lap = R.elim;
    R.elim += 2;
    leave(race, last, 'elimination');
    emit(race, 'elimination', { id: last.id, lap, left: R.left });
  }

  /** Après chaque quart de seconde : passages, sprints, tours pris, éliminations, fin. */
  function update(race, dt) {
    const R = race.rules, L0 = [];
    for (const r of race.riders) {
      if (!racing(r)) continue;
      const k = Math.floor(r.d / L);
      for (let q = r.k + 1; q <= k; q++) L0.push({ r, k: q, t: race.t - dt * (r.d - q * L) / Math.max(1e-6, r.ds) });
      r.k = Math.max(r.k, k);
    }
    L0.sort((a, b) => a.t - b.t || b.r.d - a.r.d);
    for (const x of L0) { x.r.tk = x.t; if (racing(x.r)) crossed(race, R, x.r, x.k, x.t); }
    gains(race, R);
    if (R.kind === 'elimination' && R.started) eliminations(race, R);
    // une minute et demie après le vainqueur, on n'attend plus : les derniers sont classés à leur distance
    if (race.t > R.tWin + LATE) for (const r of active(race).sort((a, b) => b.d - a.d)) { r.late = true; finish(race, R, r, race.t); }
    if (!race.over && !active(race).length) { race.over = true; race.tOver = race.t; emit(race, 'fin', {}); }
  }

  /* ---------- classement ---------- */

  /** Classement du moment, ou final : coureurs du premier au dernier. */
  function standing(race) {
    const R = race.rules;
    const pos = (r) => { const i = R.order.indexOf(r.id); return i >= 0 ? i : 1000 - r.d / 1e5; };
    return race.riders.slice().sort((a, b) => {
      if (a.out && b.out) return a.out.place - b.out.place;
      if (a.out || b.out) return a.out ? 1 : -1;
      if (R.kind === 'points' || R.kind === 'tempo') return b.pts - a.pts || pos(a) - pos(b);
      if (R.kind === 'scratch') return (b.taken - b.lost) - (a.taken - a.lost) || pos(a) - pos(b);
      return pos(a) - pos(b);
    });
  }

  PYR.pisteRegles = { KINDS, DERNY, NEAR, HOLE, OUT_LAPS, LAP_PTS, lapsOf, init, update, emit, racing, active, groups, nextSprint, isSprint, scale, standing, leave };
})(globalThis.PYR = globalThis.PYR || {});
