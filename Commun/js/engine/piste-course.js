/* author : Hugo Joudrier-Faure */
/* Wattlas — une course sur piste, quart de seconde par quart de seconde.
 *
 * Chaque coureur a une distance s (m, à la ligne noire, cumulée depuis la ligne de départ), une hauteur h dans les planches (velodrome.js), une vitesse,
 * un W′ et une commande : une puissance, et une hauteur visée. step() fait, dans l'ordre :
 *   1. les intentions (piste-tactique.js) : adversaires, et ligne automatique du joueur ;
 *   2. l'abri, d'après la place réelle sur la piste : un coureur qui a un tour d'avance abrite comme les autres (peloton.field, coureurs dédoublés d'un tour) ;
 *   3. la hauteur : on n'occupe pas la place d'un autre, on ne descend pas sur la côte d'azur, on glisse vers le bas quand on roule trop lentement ;
 *   4. la vitesse : puissance, air, roulement (alourdi dans les virages), hauteur gagnée ou rendue ; pignon fixe : pas de frein, une cadence qui plafonne ;
 *   5. les règles (piste-regles.js) : tours, sprints, points, éliminations, fin.
 * Puissance disponible : modèle de puissance critique à trois paramètres (CP, W′, Pmax ; Morton 1996), fois la courbe force-vitesse des jambes.
 * Sans DOM ; à graine égale, même course. */
(function (PYR) {
  'use strict';

  const V = PYR.velodrome, L = V.L;
  const G = 9.81, DT = 0.25;
  const BIKE = 1.8, GAP = 1.86;                // m : longueur d'un vélo, écart le plus court entre deux coureurs dans la même file
  const SIDE = 0.62;                           // m de planches entre deux coureurs côte à côte
  const H_MIN = 0.12, H_MAX = V.WIDTH - 0.6;   // on roule juste au-dessus de la corde, et à une épaule de la balustrade
  const RHO = 1.165;                           // kg/m³ : salle à 27 °C (air calme)
  const CRR = 0.0019;                          // boyaux sur des planches
  const ETA = 0.985;                           // chaîne fixe
  const RETAIN = 1.0;                          // m/s² : jambes qui retiennent les pédales
  const V_GRIP = 25 / 3.6;                     // sous 25 km/h, le vélo glisse vers le bas du virage
  const V_LAT = 2.4;                           // m/s de planches montées ou descendues, au plus

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  function create(o) {
    return {
      seed: (o.seed >>> 0) || 1, rnd: PYR.util.mulberry32((o.seed >>> 0) || 1),
      t: 0, k: o.k || 1,                       // k : allure de la course par rapport aux championnats du monde (amateurs : moins de 1)
      riders: [], events: [], onEvent: null, derny: null, rules: null, over: false,
    };
  }

  /**
   * Ajoute un coureur. o : {id, name, nat, color, human, sprint (0 à 1 : goût du sprint), cp, w0, pmax, mass (coureur et vélo), cda, gear (m par tour de pédale),
   * cad (cadence de la plus grande puissance), s, h, v, w (part du W′ au départ)}.
   */
  function addRider(race, o) {
    const r = {
      id: o.id, name: o.name, nat: o.nat || '', color: o.color || '#8a8a8a', sex: o.sex || 'm', human: !!o.human, measured: !!o.measured, num: o.num || 0, look: o.look || null, body: o.body,
      sprint: o.sprint === undefined ? 0.5 : o.sprint, aggr: o.aggr === undefined ? 0.3 : o.aggr,
      cp: o.cp, w0: o.w0, pmax: o.pmax, recF: o.recF || 0.75, mass: o.mass, mEff: o.mass + 1.4, cda: o.cda, gear: o.gear, cad: o.cad || 125,
      s: o.s || 0, h: o.h === undefined ? 0.35 : o.h, v: o.v || 0, vh: 0, w: o.w0 * (o.w === undefined ? 1 : o.w), P: 0, rpm: 0, want: 0,
      cmd: { P: 0, hT: 0.35, retain: 0 },      // posée par la tactique, ou par le joueur
      ctl: { mode: 'roue', P: 0, u: 0, brake: 0, auto: true },   // joueur : effort, direction (−1 à 1, > 0 : monter), ligne automatique
      ai: null, R: 0, role: 'solo', wheel: null, gap: Infinity,
      d: o.s || 0, k: 0, taken: 0, lost: 0, pts: 0, fin: NaN, out: null, gone: false,   // règles : distance au compte des tours, dernier passage, tours pris et perdus
      stats: { sumP: 0, n: 0, pMax: 0, vMax: 0, wMin: o.w0, front: 0, shelter: 0 },
    };
    r.d = r.s; r.k = Math.floor(r.d / L);
    race.riders.push(r);
    return r;
  }

  /** Puissance (W) que le coureur peut donner à cet instant : ce que laisse son W′, à la cadence où le pignon fixe le fait tourner. */
  function available(r) {
    const wk = r.w > 0 ? Math.pow(r.w / r.w0, 0.8) : 0;                  // la réserve se sent surtout quand elle s’épuise
    const x = r.v / r.gear * 60 / r.cad;                                    // cadence, en part de celle de la plus grande puissance
    const legs = clamp(x * (2 - x), 0.12, 1);
    return Math.min(r.cp + (r.pmax - r.cp) * wk, r.pmax * legs);
  }

  /** Force (N) qui s'oppose à l'avance à la vitesse v : air (abri compris), roulement sous le poids augmenté par le virage. */
  function drag(r, v, s) {
    const b = V.slope(s), n = G * Math.cos(b) + v * v * V.curv(s) * Math.sin(b);
    return 0.5 * RHO * r.cda * (1 - r.R) * v * v + r.mass * CRR * n;
  }
  /** Puissance (W) pour tenir la vitesse v avec l'accélération a, à cet endroit et dans cet abri. */
  const powerFor = (r, v, a) => (drag(r, v, r.s) + r.mEff * (a || 0)) * v / ETA;
  /** Vitesse (m/s) tenue seul, en ligne droite, à la puissance P. */
  function speedAt(r, P) {
    let lo = 1, hi = 30;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if ((0.5 * RHO * r.cda * m * m + r.mass * CRR * G * 1.3) * m / ETA > P) hi = m; else lo = m; }
    return lo;
  }

  const inRace = (r) => !r.gone;
  /** De combien (m) b est devant a sur la piste (−125 à 125), quel que soit le nombre de tours. */
  const rel = (a, b) => { const d = V.ahead(a.s, b.s); return d > L / 2 ? d - L : d; };

  /* ---------- abri ---------- */

  const list = [];
  function shelter(race) {
    list.length = 0;
    const add = (id, p, r) => list.push({ id, s: p, v: r.v, y: r.h, tb: 0 });
    const all = race.derny && race.derny.on ? race.riders.concat(race.derny) : race.riders;
    for (const r of all) {
      if (r.gone || r.h < -0.5) { r.R = 0; r.role = 'solo'; continue; }
      const p = V.mod(r.s, L);
      add(r.id, p, r);
      if (p < 60) add('+' + r.id, p + L, r); else if (p > L - 20) add('-' + r.id, p - L, r);   // le même, vu de l'autre côté de la ligne
    }
    const out = PYR.peloton.field(list, null);
    for (const r of race.riders) {
      const f = out.get(r.id);
      if (!f) continue;
      // derrière le derny, l'abri d'une moto et de son pilote : bien plus grand que celui d'un vélo
      r.R = f.R; r.role = f.role; r.gap = f.gapAhead;
      r.wheel = f.wheel === null ? null : String(f.wheel).replace(/^[+-]/, '');
      if (race.derny && race.derny.on && r.wheel === race.derny.id) r.R = Math.max(r.R, 0.62 * Math.exp(-Math.max(0, r.gap) / 6));
    }
  }

  /* ---------- hauteur ---------- */

  function lateral(race, r, dt) {
    const c = r.cmd, max = Math.min(V_LAT, 0.17 * r.v);
    let want;
    if (r.human && !r.ctl.auto && !r.out && Number.isNaN(r.fin)) want = clamp(r.ctl.u, -1, 1) * max;
    else want = clamp((c.hT - r.h) * 1.6, -max, max);
    if (r.v < V_GRIP && r.h > 0.3) want -= 1.2 * (1 - r.v / V_GRIP) * V.slope(r.s) / V.BANK1;
    r.vh += clamp(want - r.vh, -5 * dt, 5 * dt);
    let h = r.h + r.vh * dt;
    const floor = r.out && !Number.isNaN(r.out.leave) ? -3 : H_MIN;
    if (h < floor) { h = floor; r.vh = Math.max(0, r.vh); }
    if (h > H_MAX) { h = H_MAX; r.vh = Math.min(0, r.vh); }
    // une place déjà prise : on s'arrête contre l'épaule de l'autre
    for (const o of race.riders) {
      if (o === r || o.gone) continue;
      const dx = rel(r, o);
      if (dx > GAP || dx < -GAP) continue;
      const now = r.h - o.h, side = now === 0 ? (r.num > o.num ? 1 : -1) : Math.sign(now), next = (h - o.h) * side;
      if (next < SIDE) {
        const keep = Math.max(Math.abs(now), Math.min(SIDE, Math.abs(now) + 0.5 * dt)), g = o.h + side * keep;   // trop près : on s'écarte doucement
        if (side > 0 ? h < g : h > g) { h = clamp(g, floor, H_MAX); r.vh = 0; }
      }
    }
    return h;
  }

  /* ---------- vitesse ---------- */

  function advance(race, r, h1, dt) {
    const P0 = r.measured && !r.out && Number.isNaN(r.fin) ? Math.max(0, r.cmd.P) : clamp(r.cmd.P, 0, available(r));
    const P = r.v > 0.5 ? P0 : Math.min(P0, 400);
    const F = drag(r, r.v, r.s) + r.mEff * RETAIN * clamp(r.cmd.retain, 0, 1);
    const E = 0.5 * r.mEff * r.v * r.v + (P * ETA - F * r.v) * dt;
    // la place atteinte à cette vitesse, puis l'énergie rendue ou prise par la hauteur
    const c = Math.sqrt(Math.max(0, 1 - (r.vh / Math.max(2, r.v)) ** 2));
    let v1 = Math.sqrt(Math.max(0.04, 2 * E / r.mEff));
    if (r.v < 1) v1 = Math.min(v1, r.v + 2.2 * dt);
    let ds = 0.5 * (r.v + v1) * dt * c / V.ratio(r.s, 0.5 * (r.h + h1));
    const dz = V.height(r.s + ds, h1) - V.height(r.s, r.h);
    v1 = Math.sqrt(Math.max(0.04, 2 * (E - r.mass * G * dz) / r.mEff));
    ds = 0.5 * (r.v + v1) * dt * c / V.ratio(r.s, 0.5 * (r.h + h1));
    r.P = P;
    return { v: v1, ds };
  }

  /** Une roue devant dans la même file : on ne la traverse pas. */
  function blocked(race, r, h1, mv, dt) {
    let max = Infinity, vj = 0;
    for (const o of race.riders) {
      if (o === r || o.gone || Math.abs(o.h - h1) >= SIDE - 0.1) continue;
      const dx = rel(r, o);
      if (dx <= 0.6 || dx > 8) continue;
      const m = dx + o.v * dt / V.ratio(o.s, o.h) - GAP;
      if (m < max) { max = m; vj = o.v; }
    }
    const D = race.derny;
    if (D && D.on) { const m = D.s - GAP - 0.2 - r.s; if (m < max) { max = m; vj = D.v; } }
    if (mv.ds > max) { mv.ds = Math.max(0, max); mv.v = Math.min(mv.v, Math.max(vj, r.v - 4 * dt)); }
    return mv;
  }

  /** Avance la course de DT secondes. */
  function step(race) {
    const dt = DT, T = PYR.pisteTactique, R = PYR.pisteRegles;
    shelter(race);
    if (T) T.think(race, dt);
    const act = race.riders.filter(inRace).sort((a, b) => b.s - a.s);
    const D = race.derny;
    if (D && !D.gone) D.move(race, dt);
    for (const r of act) { r.prevS = r.s; r.prevD = r.d; r.h1 = lateral(race, r, dt); }
    for (const r of act) {
      const mv = blocked(race, r, r.h1, advance(race, r, r.h1, dt), dt);
      r.ds = mv.ds; r.v = mv.v;
      // W′ : se vide au-dessus de la puissance critique, se recharge en dessous
      if (r.P >= r.cp) r.w = Math.max(0, r.w - (r.P - r.cp) * dt);
      else r.w = r.w0 - (r.w0 - r.w) * Math.exp(-r.recF * (r.cp - r.P) * dt / r.w0);
      r.rpm = r.v / r.gear * 60;
      const st = r.stats;
      if (Number.isNaN(r.fin) && !r.out) {
        st.sumP += r.P; st.n++; if (r.P > st.pMax) st.pMax = r.P; if (r.v > st.vMax) st.vMax = r.v; if (r.w < st.wMin) st.wMin = r.w;
        if (r.role === 'lead') st.front += dt; else if (r.R > 0.15) st.shelter += dt;
      }
    }
    for (const r of act) { r.s += r.ds; r.d += r.ds; r.h = r.h1; }
    race.t += dt;
    if (R && race.rules) R.update(race, dt);
    return race;
  }

  /** Énergie mécanique (J) d'un coureur : vitesse et hauteur. */
  const energy = (r) => 0.5 * r.mEff * r.v * r.v + r.mass * G * V.height(r.s, r.h);

  PYR.pisteCourse = { DT, BIKE, GAP, SIDE, H_MIN, H_MAX, RHO, CRR, ETA, create, addRider, step, available, drag, powerFor, speedAt, rel, energy };
})(globalThis.PYR = globalThis.PYR || {});
