/* author : Hugo Joudrier-Faure */
/* Wattlas — piste : qui court, comment la course se place au départ, et l'enchaînement de plusieurs courses.
 *   - field() tire les adversaires : « monde » (pistards des championnats du monde) ou « toi » (les mêmes, ramenés à tes puissances) ;
 *   - start() place une course : derrière le derny au keirin, un tour lancé avant la ligne pour les autres ;
 *   - concours() : une course seule, l'omnium (scratch, tempo, élimination, course aux points : 40, 38, 36… points par place aux trois premières, puis les
 *     points de la dernière) ou le tournoi de keirin (trois séries, repêchages, deux demi-finales, finale).
 * Sans DOM. */
(function (PYR) {
  'use strict';

  const L = PYR.velodrome.L, R = PYR.pisteRegles, C = PYR.pisteCourse;
  const EVENTS = {
    keirin: { name: 'Keirin', say: 'Une course de 6 tours derrière le derny', family: 'vitesse', n: 6 },
    tournoi: { name: 'Tournoi de keirin', say: 'Séries, repêchages, demi-finales et finale', family: 'vitesse', n: 18 },
    omnium: { name: 'Omnium', say: 'Quatre courses, un seul classement', family: 'endurance', n: 20 },
    points: { name: 'Course aux points', say: 'Un sprint tous les 10 tours, 20 points par tour pris', family: 'endurance', n: 20 },
    scratch: { name: 'Scratch', say: 'Le premier sur la ligne', family: 'endurance', n: 20 },
    tempo: { name: 'Course tempo', say: 'Un point à chaque tour pour le premier', family: 'endurance', n: 20 },
    elimination: { name: 'Élimination', say: 'Tous les deux tours, le dernier sort', family: 'endurance', n: 20 },
  };
  const OMNIUM = ['scratch', 'tempo', 'elimination', 'points'];
  const COLORS = ['#e4572e', '#3d8bd4', '#f2b705', '#57a773', '#b05cc6', '#e0529a', '#29b6c6', '#a07855', '#7d8491', '#c1d72f'];

  /** Paramètres des coureurs ramenés au niveau de `me` : mêmes différences entre eux, même moyenne que lui (puissance par prise au vent). */
  function level(list, me) {
    const mean = (k) => list.reduce((s, p) => s + p[k] / p.cda, 0) / list.length;
    const q = { cp: me.cp / me.cda / mean('cp'), w0: me.w0 / me.cda / mean('w0'), pmax: me.pmax / me.cda / mean('pmax') };
    return list.map((p) => Object.assign({}, p, { cp: p.cp * q.cp, w0: p.w0 * q.w0, pmax: p.pmax * q.pmax }));
  }

  /**
   * Les engagés. o : {event, sex, level ('monde' | 'toi'), n, seed, me: {id, name, nat, color, rider (profil), type, piste (id d'un pistard) , measured}}.
   * Renvoie {list: [{id, name, nat, sex, color, human, phys}], k (allure de la course)}. me absent : que des adversaires.
   */
  function field(o) {
    const P = PYR.pistards, E = EVENTS[o.event], rnd = PYR.util.mulberry32((o.seed >>> 0) || 1), n = Math.max(2, Math.min(24, o.n || E.n)), want = n - (o.me ? 1 : 0);
    let pool = P.all(o.sex, E.family).filter((it) => !o.me || (it.id !== o.me.piste && it.name !== o.me.name));
    // les meilleurs d'abord, avec un peu de hasard ; au plus deux coureurs par pays
    pool = pool.map((it) => ({ it, x: it.pro.level + 22 * rnd() })).sort((a, b) => b.x - a.x).map((x) => x.it);
    const seen = {}, picked = [];
    for (const it of pool) if (picked.length < want && (seen[it.pro.nat] || 0) < 2) { seen[it.pro.nat] = (seen[it.pro.nat] || 0) + 1; picked.push(it); }
    for (const it of pool) if (picked.length < want && !picked.includes(it)) picked.push(it);
    let ph = picked.map((it) => P.phys(it.data.rider, it.pro.type));
    const me = o.me ? P.phys(o.me.rider, o.me.type) : null;
    if (me && o.level === 'toi') ph = level(ph, me);
    const day = (p) => { const f = 1 + 0.02 * (rnd() - 0.5) * 2; return Object.assign({}, p, { cp: p.cp * f, w0: p.w0 * (1 + 0.08 * (rnd() - 0.5)), pmax: p.pmax * f }); };   // la forme du jour
    const k = ph.reduce((s, p) => s + P.paceOf(p, E.family), 0) / Math.max(1, ph.length);
    const list = picked.map((it, i) => ({ id: it.id, name: it.name, nat: it.pro.nat, sex: it.pro.sex, color: P.NATIONS[it.pro.nat][1], human: false, phys: day(ph[i]), body: PYR.physics.bodyShape(it.data.rider, it.pro.type) }));
    if (o.me) list.unshift({ id: 'me', name: o.me.name, nat: o.me.nat || '', sex: o.sex, color: o.me.color || '#ff6a13', human: true, measured: !!o.me.measured, phys: me, body: PYR.physics.bodyShape(o.me.rider, o.me.type) });
    list.forEach((x, i) => { x.dot = x.human ? x.color : COLORS[i % COLORS.length]; x.num = i + 1; });
    return { list, k: Math.max(0.5, Math.min(1.06, k)), family: E.family };
  }

  function shuffle(a, rnd) { const l = a.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }

  /**
   * Une course prête à partir. o : {kind, laps, list, k, seed, w: {id: part du W′ au départ}, pts: {id: points apportés}}.
   * Au keirin, l'ordre derrière le derny est tiré au sort ; ailleurs, la file fait un tour lancé avant la ligne.
   */
  function start(o) {
    const race = C.create({ seed: o.seed, k: o.k }), keirin = o.kind === 'keirin';
    shuffle(o.list, race.rnd).forEach((x, i) => {
      const p = x.phys, gear = (keirin ? 8.9 : 8.6) * Math.max(0.62, o.k);
      const sprint = Math.max(0, Math.min(1, p.sprint + 0.24 * (race.rnd() - 0.5)));
      const r = C.addRider(race, { id: x.id, name: x.name, nat: x.nat, sex: x.sex, color: x.color, human: x.human, measured: x.measured, num: x.num, sprint, aggr: 0.15 + 0.7 * race.rnd(), look: x.look, body: x.body,
        cp: p.cp, w0: p.w0, pmax: p.pmax, recF: p.recF, mass: p.mass, cda: p.cda, cad: p.cad, gear, w: o.w && o.w[x.id],
        s: keirin ? -0.6 - i * 2.35 : -L - 1 - i * 2.35, v: keirin ? R.DERNY.v0 * o.k : 10.8 * o.k, h: 0.35 });
      r.dot = x.dot;
    });
    R.init(race, { kind: o.kind, laps: o.laps, pts: o.pts });
    return race;
  }

  /* ---------- omnium et tournoi ---------- */

  /** Points de l'omnium pour une place (1 : premier). */
  const omniumPts = (rank) => (rank <= 20 ? 42 - 2 * rank : 1);

  /**
   * Enchaînement. o : {event, length ('court' | 'champ'), sex, list, k, seed}. L'objet rendu :
   *   race : la course en cours ; next() la prépare (null : c'est fini) ; close() enregistre son résultat ;
   *   title, step, steps ; standing : classement général [{id, name, nat, pts, detail: [...]}] ; done ; result (tournoi et course seule : ordre final).
   */
  function concours(o) {
    const M = {
      event: o.event, name: EVENTS[o.event].name, list: o.list, k: o.k, length: o.length || 'court', sex: o.sex, step: 0, steps: 1, race: null, title: '', standing: null, done: false, result: null, log: [], tired: {},
      byId: new Map(o.list.map((x) => [x.id, x])),
    };
    const seed = (o.seed >>> 0) || 1, rnd = PYR.util.mulberry32(seed ^ 0x5bd1e995);
    const who = (ids) => ids.map((id) => M.byId.get(id));
    /** Fatigue gardée d'une course à la suivante : une part du W′ manque encore, d'autant plus que l'effort a été long. */
    const tire = (race) => { for (const r of race.riders) M.tired[r.id] = Math.max(0.8, 1 - 0.12 * Math.min(1, r.stats.n * C.DT / 900) - 0.06 * (1 - r.stats.wMin / r.w0)); };

    function single() {
      M.steps = 1;
      M.next = () => { if (M.step) return null; M.step = 1; M.title = M.name; return go(o.event, o.list, R.lapsOf(o.event, M.length, o.sex, o.list.length)); };
      M.close = () => { M.result = R.standing(M.race).map((r) => r.id); M.done = true; };
    }
    function go(kind, list, laps, pts) { M.race = start({ kind, laps, list, k: o.k, seed: seed + 7919 * M.step, w: M.tired, pts }); return M.race; }

    function omnium() {
      M.steps = 4;
      const row = new Map(o.list.map((x) => [x.id, { id: x.id, name: x.name, nat: x.nat, pts: 0, detail: [], last: 0 }]));
      const len = (kind) => R.lapsOf(kind, M.length === 'champ' ? 'omnium' : 'court', o.sex, o.list.length);
      const sort = () => { M.standing = Array.from(row.values()).sort((a, b) => b.pts - a.pts || a.last - b.last); };
      sort();
      M.next = () => {
        if (M.step >= 4) return null;
        const kind = OMNIUM[M.step++];
        M.title = `Omnium ${M.step} / 4 : ${R.KINDS[kind].name.toLowerCase()}`;
        const pts = {};
        if (kind === 'points') for (const x of row.values()) pts[x.id] = x.pts;
        return go(kind, o.list, len(kind), kind === 'points' ? pts : null);
      };
      M.close = () => {
        const final = M.race.rules.kind === 'points', st = R.standing(M.race);
        st.forEach((r, i) => { const x = row.get(r.id), p = final ? r.pts - r.pts0 : omniumPts(i + 1); x.pts += p; x.detail.push(p); x.last = i; x.out = final && r.out ? r.out.place : 0; });
        // course aux points : à égalité, le sprint final ; hors course, derrière
        if (final) { const at = new Map(st.map((r, i) => [r.id, i])); for (const x of row.values()) x.last = at.get(x.id); }
        sort();
        if (final) M.standing.sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || b.pts - a.pts || a.last - b.last);
        tire(M.race);
        if (final) { M.done = true; M.result = M.standing.map((x) => x.id); }
      };
    }

    /** Tournoi : le joueur court ses séries ; les autres se jouent en accéléré, sans image. */
    function tournoi() {
      M.steps = 4;                                         // série, repêchage (peut-être), demi-finale, finale
      let pool = shuffle(o.list.map((x) => x.id), rnd), stage = 'serie', out = [], semi = [], rep = [], fin = [];
      const NAMES = { serie: 'Série', repechage: 'Repêchage', demi: 'Demi-finale', finale: 'Finale' };
      const me = (o.list.find((x) => x.human) || {}).id;
      const auto = (ids) => { const race = start({ kind: 'keirin', laps: 6, list: who(ids), k: o.k, seed: Math.floor(rnd() * 1e9), w: M.tired }); for (const r of race.riders) r.human = false; for (let i = 0; i < 2400 && !race.over; i++) C.step(race); tire(race); return R.standing(race).map((r) => r.id); };
      /** Joue toutes les courses d'un tour sauf celle du joueur, qui est rendue. */
      function round(groups, take) {
        let mine = null;
        for (const g of groups) { if (g.includes(me)) mine = g; else take(auto(g)); }
        return mine;
      }
      const cut = (a, n) => { const m = []; for (let i = 0; i < n; i++) m.push(a.filter((_, j) => j % n === i)); return m; };
      let take = null;
      M.next = () => {
        for (;;) {
          let mine = null;
          if (stage === 'serie') {
            take = (res) => { semi.push(...res.slice(0, 2)); rep.push(...res.slice(2)); };
            mine = round(cut(pool, 3), take); M.stage = stage; stage = 'repechage';
          } else if (stage === 'repechage') {
            take = (res) => { semi.push(...res.slice(0, 2)); out.push(...res.slice(2)); };
            mine = round(cut(rep, 3), take); M.stage = stage; stage = 'demi';
          } else if (stage === 'demi') {
            if (me && !semi.includes(me)) { M.done = true; M.result = null; return null; }
            const late = [];
            take = (res) => { fin.push(...res.slice(0, 3)); late.push(...res.slice(3)); };
            mine = round(cut(semi, 2), take); M.stage = stage; stage = 'finale'; M.late = late;
          } else if (stage === 'finale') {
            if (me && !fin.includes(me)) { M.done = true; M.result = null; return null; }
            take = (res) => { M.result = res; M.done = true; };
            mine = round([fin], take); M.stage = stage; stage = 'fin';
          } else return null;
          if (mine) { M.step++; M.title = `Keirin, ${NAMES[M.stage].toLowerCase()}`; return go('keirin', who(mine), 6); }
          if (M.done) return null;
        }
      };
      M.close = () => {
        const res = R.standing(M.race).map((r) => r.id), at = res.indexOf(me) + 1;
        tire(M.race); take(res);
        // les autres courses du tour sont déjà jouées : on sait qui continue
        const ok = { serie: at <= 2, repechage: at <= 2, demi: at <= 3, finale: false }[M.stage];
        M.after = M.stage === 'finale' ? '' : ok ? (M.stage === 'demi' ? 'Tu es en finale.' : 'Tu es en demi-finale.') : M.stage === 'serie' ? 'Il te reste le repêchage.' : 'Ton tournoi s’arrête là.';
        M.qualified = ok || M.stage === 'serie';
        if (!M.qualified) { M.done = true; }
      };
    }
    if (o.event === 'omnium') omnium(); else if (o.event === 'tournoi') tournoi(); else single();
    return M;
  }

  PYR.pisteConcours = { EVENTS, OMNIUM, COLORS, level, field, start, omniumPts, concours };
})(globalThis.PYR = globalThis.PYR || {});
