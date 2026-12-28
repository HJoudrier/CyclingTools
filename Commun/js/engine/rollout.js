/* author : Hugo Joudrier-Faure */
/* PaceYourRide — après la ligne d'arrivée : chaque arrivé cesse de pédaler, freine et s'arrête plus loin, pendant que la course continue pour les
 * autres. Sans DOM, testé par tests/rollout.test.js. Ce mouvement se calcule à côté de la course (race.js), qui arrête un coureur sur la ligne : ni les temps
 * ni le classement n'en dépendent. Distances d : m après la ligne. Le gagnant s'arrête le plus loin, seul ; les suivants derrière lui, rang par rang :
 * personne n'a à traverser un groupe arrêté.
 * Le module dit aussi à quelle vitesse passe le temps en attendant les derniers (pace), quelle célébration tirer (pick) et, en direct, comment ranger
 * les joueurs derrière la ligne avant le départ (gridBack). */
(function (PYR) {
  'use strict';

  const FAR = 110, FAR_MAX = 215;          // m : arrêt du gagnant ; au plus loin (le monde 3D prolonge la route de 250 m)
  const ROW = 2.6, COL = 1;                // m : entre deux rangs, entre deux coureurs d'un rang
  const LEN = 1.8, SIDE = 0.55;             // m : longueur et largeur occupées par un coureur
  const COAST = 0.3, BRAKE = 1.2, ROLL = 6; // m/s² : roue libre, freinage tranquille ; m/s : allure gardée jusqu'au freinage
  const ACROSS = 0.8;                      // m/s : déplacement en travers
  const SUB = 4;                           // pas de calcul par seconde
  const BACK = 2.2;                        // m : entre deux rangs avant le départ (comme peloton.js, grid)
  const PACE_MAX = 60, PACE_ROLL = 8, AROUND = 4; // vitesses du temps ; s à ×1 avant et après chaque arrivée
  const CELEBRATIONS = 120;                // célébrations du monde 3D (celebrations.js)

  /** n : nombre de coureurs attendus ; hw : demi-largeur utile de la route à l'arrivée (m). */
  function create(n, hw) {
    const w = Math.min(3, Number.isFinite(hw) ? Math.max(0, hw) : 2.6), m = Math.max(1, Math.floor(2 * w / COL) + 1);
    const lanes = Array.from({ length: m }, (_, k) => (m > 1 ? (k / (m - 1) - 0.5) * 2 * Math.min(w, (m - 1) * COL / 2) : 0));
    const rows = 1 + Math.ceil(Math.max(0, n - 1) / m);
    const far = Math.min(FAR_MAX, Math.max(FAR, 40 + 1.8 * rows * ROW));
    return { t: 0, w, lanes, far, gap: Math.min(ROW, (far - 25) / rows), list: [], by: new Map(), last: -Infinity };
  }

  /** Un coureur franchit la ligne : v (m/s), y (m en travers), time (temps à l'arrivée), d (m déjà faits au-delà), prev (m il y a une seconde, négatif avant la ligne). */
  function add(R, o) {
    if (R.by.has(o.id)) return R.by.get(o.id);
    const k = R.list.length, m = R.lanes.length, row = k ? 1 + Math.floor((k - 1) / m) : 0;
    const y = Number.isFinite(o.y) ? o.y : 0, taken = R.list.filter((e) => e.row === row).map((e) => e.Y);
    const free = row ? R.lanes.filter((l) => !taken.includes(l)) : [0];
    const Y = free.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
    const v = Math.min(25, Math.max(0, Number(o.v) || 0));
    // celui qui précède ralentit déjà : on ne se pose pas sur lui (dans un gros sprint, quelques mètres avant la ligne)
    let d = Math.max(0, Number(o.d) || 0);
    for (const e of R.list.slice().sort((a, b) => b.d - a.d)) if (Math.abs(e.y - y) < SIDE && Math.abs(e.d - d) < LEN) d = Math.max(-8, e.d - LEN);
    const e = { id: o.id, time: Number.isFinite(o.time) ? o.time : Infinity, row, Y, D: R.far - row * R.gap, d, v, v0: v, y, vy: 0, prev: Number.isFinite(o.prev) ? Math.min(o.prev, d) : d, prevY: y };
    R.list.push(e); R.by.set(o.id, e); R.last = R.t;
    return e;
  }

  /** Avance d'une seconde. */
  function step(R) {
    const L = R.list, h = 1 / SUB;
    for (const e of L) { e.prev = e.d; e.prevY = e.y; }
    for (let q = 0; q < SUB; q++) {
      const order = L.slice().sort((a, b) => b.d - a.d);   // d'avant en arrière : la place de celui qui précède est connue
      order.forEach((e, i) => {
        const left = Math.max(0, e.D - e.d), keep = Math.max(3, Math.min(e.v0, ROLL)), need = left > 0.01 ? e.v * e.v / (2 * left) : 99;
        let v = need >= BRAKE ? e.v - need * h : e.v > keep ? Math.max(keep, e.v - COAST * h) : Math.min(keep, e.v + COAST * h);
        if (left < 0.15) v = 0;
        v = Math.max(0, Math.min(v, Math.sqrt(2 * Math.max(BRAKE, need) * left)));
        let d = Math.min(e.D, e.d + v * h), front = Infinity;
        for (let j = 0; j < i; j++) if (Math.abs(order[j].y - e.y) < SIDE && order[j].d - LEN < d) { d = Math.max(e.d, order[j].d - LEN); front = Math.min(front, order[j].v); }
        // dans la roue de celui qui précède : sa vitesse, sans à-coup qui se propage derrière
        e.v = Math.max((d - e.d) / h, Math.min(v, front < 25 ? front : 0)); e.d = d;
        // en travers : vers sa place, sans venir contre un voisin
        const to = Math.max(-ACROSS * h, Math.min(ACROSS * h, e.Y - e.y)) * Math.min(1, e.v / 3), y = e.y + to;
        if (!L.some((o) => o !== e && Math.abs(o.d - e.d) < LEN && Math.abs(o.y - y) < SIDE && Math.abs(o.y - y) < Math.abs(o.y - e.y))) e.y = y;
      });
    }
    for (const e of L) e.vy = e.y - e.prevY;
    R.t++;
  }

  /** Où est un arrivé : {d, y, v, parked}, à la part f (0 à 1) de la dernière seconde, ou prolongé de ext secondes. null : pas encore arrivé. */
  function at(R, id, f, ext) {
    const e = R && R.by.get(id);
    if (!e) return null;
    if (ext !== undefined) return { d: Math.min(e.D, e.d + e.v * ext), y: e.y + e.vy * Math.min(1, ext), v: e.v, parked: e.v < 0.05 };
    const k = f === undefined ? 1 : f;
    return { d: e.prev + (e.d - e.prev) * k, y: e.prevY + (e.y - e.prevY) * k, v: e.v, parked: e.v < 0.05 };
  }

  /** Arrivé et arrêté. */
  const parked = (R, id) => { const e = R.by.get(id); return !!e && e.v < 0.05 && e.d > 1; };
  const rolling = (R) => R.list.some((e) => e.v >= 0.05);

  /** Place à l'arrivée, à partir de 1 (0 : pas arrivé) : par le temps, car deux coureurs peuvent passer dans la même seconde. */
  function place(R, id) {
    const e = R.by.get(id);
    if (!e) return 0;
    let n = 1;
    for (const o of R.list) if (o !== e && (o.time < e.time || (o.time === e.time && R.list.indexOf(o) < R.list.indexOf(e)))) n++;
    return n;
  }

  /** Fantôme (il ne gêne personne) : m après la ligne, t secondes après son arrivée. */
  function ghost(v, t) {
    const a = Math.max(1, v * v / 120), k = Math.min(Math.max(0, t), v / a);
    return { d: v * k - a * k * k / 2, v: Math.max(0, v - a * k) };
  }

  /**
   * Vitesse du temps en attendant les derniers : ×1 tant que le joueur roule, et autour de chaque arrivée ; plus vite quand la route est vide, en
   * ralentissant à l'approche du prochain. o : {me (le joueur est arrêté), next (s avant le prochain), since (s depuis le dernier), rolling, live}.
   */
  function pace(o) {
    if (o.live || !o.me || o.since < AROUND || o.next <= AROUND) return 1;
    return Math.max(1, Math.min(o.rolling ? PACE_ROLL : PACE_MAX, o.next - AROUND + 1));
  }

  /** Tire une célébration pas encore vue ; toutes vues, on recommence (sans refaire la dernière). Renvoie {i, seen}. */
  function pick(seen, n, rnd) {
    const old = (Array.isArray(seen) ? seen : []).filter((x, k, a) => Number.isInteger(x) && x >= 0 && x < n && a.indexOf(x) === k);
    const all = Array.from({ length: n }, (_, k) => k);
    let left = all.filter((x) => !old.includes(x)), base = old;
    if (!left.length) { base = []; left = all.filter((x) => x !== old[old.length - 1]); }
    const i = left[Math.min(left.length - 1, Math.floor(rnd() * left.length))];
    return { i, seen: base.concat(i) };
  }

  /** Direct, avant le départ : tous les joueurs sont sur la ligne ; m de recul de chacun à l'écran pour que personne ne se superpose. y0 : voie du joueur, au premier rang. */
  function gridBack(list, y0) {
    const rows = [[Number.isFinite(y0) ? y0 : 0]], back = new Map();
    for (const o of list.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))) {
      const y = Number.isFinite(o.y) ? o.y : 0;
      let k = rows.findIndex((r) => r.every((x) => Math.abs(x - y) >= SIDE));
      if (k < 0) { k = rows.length; rows.push([]); }
      rows[k].push(y); back.set(o.id, k * BACK);
    }
    return back;
  }
  /** Part de ce recul encore visible à s mètres du départ : il s'efface en roulant. */
  const backAt = (s) => { const k = Math.min(1, Math.max(0, s / 250)); return 1 - k * k * (3 - 2 * k); };

  PYR.rollout = { create, add, step, at, parked, rolling, place, ghost, pace, pick, gridBack, backAt, FAR, FAR_MAX, LEN, SIDE, CELEBRATIONS };
})(globalThis.PYR = globalThis.PYR || {});
