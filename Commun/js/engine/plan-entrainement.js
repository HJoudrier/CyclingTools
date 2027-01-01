/* author : Hugo Joudrier-Faure */
/* Wattlas — le plan d'entraînement : un objectif, une date, des heures et des jours disponibles donnent des macro-cycles (fond, développement, spécifique,
 * affûtage), découpés en micro-cycles d'une semaine : deux ou trois semaines de charge croissante, puis une semaine allégée.
 * Chaque semaine reçoit ses séances clés (la famille dépend de l'objectif et du macro-cycle, la difficulté monte avec l'avancement), une sortie longue et
 * du fond pour finir les heures. Le plan ne garde que ses réglages : build() le refabrique toujours à l'identique.
 * Module sans DOM (tests/seance.test.js). */
(function (PYR) {
  'use strict';

  const Se = PYR.seance, Base = PYR.seancesBase;

  /** Objectifs : ce que chaque macro-cycle travaille (familles de séances clés, la première est la plus importante). */
  const GOALS = {
    col: { name: trad('Passer un grand col'), say: trad('Cyclosportive, montagne, longues montées'), dev: ['sweet', 'seuil', 'endurance'], spe: ['col', 'seuil', 'pma'], base: ['endurance', 'tempo'] },
    course: { name: trad('Gagner une course'), say: trad('Attaques, relances et final nerveux'), dev: ['pma', 'seuil', 'sweet'], spe: ['course', 'anaerobie', 'pma'], base: ['endurance', 'tempo'] },
    chrono: { name: trad('Rouler vite tout seul'), say: trad('Contre la montre, triathlon, échappée'), dev: ['seuil', 'sweet', 'pma'], spe: ['seuil', 'course', 'sweet'], base: ['tempo', 'endurance'] },
    sprint: { name: trad('Gagner au sprint'), say: trad('Vitesse, puissance maximale, dernier kilomètre'), dev: ['sprint', 'anaerobie', 'sweet'], spe: ['sprint', 'course', 'anaerobie'], base: ['endurance', 'sprint'] },
    distance: { name: trad('Tenir la distance'), say: trad('Cent kilomètres et plus, sans finir vidé'), dev: ['tempo', 'sweet', 'endurance'], spe: ['tempo', 'sweet', 'col'], base: ['endurance', 'tempo'] },
    seuil: { name: trad('Relever mon seuil'), say: trad('Plus de watts sur une heure'), dev: ['sweet', 'seuil', 'pma'], spe: ['seuil', 'pma', 'sweet'], base: ['tempo', 'endurance'] },
    reprise: { name: trad('Reprendre en douceur'), say: trad('Après une coupure, ou pour débuter'), dev: ['endurance', 'tempo', 'sweet'], spe: ['tempo', 'sweet', 'endurance'], base: ['endurance', 'recup'] },
  };
  const PHASES = {
    base: { name: trad('Fond'), say: trad('Du volume facile : le moteur grossit.'), color: '#3f9bff' },
    dev: { name: trad('Développement'), say: trad('L\'intensité entre : le seuil et la PMA montent.'), color: '#ffd23f' },
    spe: { name: trad('Spécifique'), say: trad('Des efforts qui ressemblent à ton objectif.'), color: '#ff8a1f' },
    taper: { name: trad('Affûtage'), say: trad('Moins d\'heures, un peu d\'intensité : la fraîcheur revient.'), color: '#33c27a' },
  };
  const DAYS = [trad('lundi'), trad('mardi'), trad('mercredi'), trad('jeudi'), trad('vendredi'), trad('samedi'), trad('dimanche')];
  const DAY = 86400000, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const at = (s) => Date.parse(String(s) + 'T00:00:00Z');
  /** Lundi de la semaine d'une date (AAAA-MM-JJ). */
  const monday = (d) => { const t = at(d); return iso(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY); };
  const addDays = (d, n) => iso(at(d) + n * DAY);

  /** Réglages vérifiés : { goal, start (lundi), weeks 4–24, event (date ou ''), hours 2–20, days (0 = lundi), easy (semaines de charge entre deux semaines allégées) }. */
  function normalize(raw, today) {
    const r = raw && typeof raw === 'object' ? raw : {}, ok = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && Number.isFinite(at(d));
    const now = ok(today) ? today : iso(Date.now()), start = monday(ok(r.start) ? r.start : now);
    const o = { goal: Object.hasOwn(GOALS, r.goal) ? r.goal : 'col', start, event: ok(r.event) && at(r.event) > at(start) ? r.event : '' };
    o.weeks = Math.round(clamp(o.event ? Math.floor((at(o.event) - at(start)) / (7 * DAY)) + 1 : Number(r.weeks) || 12, 4, 24));
    o.hours = clamp(Math.round((Number(r.hours) || 6) * 2) / 2, 2, 20);
    const d = [...new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((x) => x >= 0 && x <= 6 && Number.isInteger(x)))].sort((a, b) => a - b);
    o.days = d.length >= 2 ? d : [1, 3, 5, 6];
    o.load = Number(r.load) === 2 ? 2 : 3;                                        // 3 semaines de charge puis 1 allégée, ou 2 et 1
    return o;
  }

  /** Macro-cycles : combien de semaines pour chacun. */
  function phases(p) {
    const taper = p.weeks >= 10 ? 2 : 1, left = p.weeks - taper, spe = Math.max(1, Math.round(left * 0.28)), base = Math.min(left - spe - 1, Math.max(1, Math.round(left * (p.goal === 'reprise' ? 0.5 : 0.38))));
    return [['base', base], ['dev', Math.max(1, left - base - spe)], ['spe', spe], ['taper', taper]].map(([id, weeks]) => Object.assign({ id, weeks }, PHASES[id]));
  }

  /** Une sortie d'endurance de m minutes. */
  function fond(m) {
    const t = Math.max(30, Math.round(m / 5) * 5);
    if (t <= 35) return Base.find('base:decrassage');
    const w = Se.normalize({ id: `fond:${t}`, goal: 'endurance', name: trad`Fond, ${Se.fmt(t * 60)}`, note: trad('De l\'endurance, à une allure où l\'on peut parler.'),
      blocks: [{ k: 'warm', s: 480, a: 0.45, b: 0.65 }, ...(t >= 80 ? [{ k: 'steady', s: Math.round((t - 15) * 30), a: 0.66 }, { k: 'steady', s: Math.round((t - 15) * 30), a: 0.69 }] : [{ k: 'steady', s: (t - 15) * 60, a: 0.67 }]), { k: 'cool', s: 420, a: 0.6, b: 0.42 }] });
    return w;
  }
  /** Raccourcit une séance clé trop longue (moins de répétitions, blocs continus plus courts), sans toucher aux puissances. */
  function shorten(w, max) {
    if (Se.duration(w) <= max * 1.08) return w;
    const c = { id: w.id, goal: w.goal, name: w.name, note: w.note, blocks: w.blocks.map((b) => Object.assign({}, b)) };
    for (let guard = 0; guard < 60 && Se.duration(c) > max * 1.08; guard++) {
      const r = c.blocks.filter((b) => b.k === 'reps' && b.n > 2).sort((a, b) => b.n * (b.s + b.s2) - a.n * (a.s + a.s2))[0];
      if (r) { r.n--; continue; }
      const s = c.blocks.filter((b) => b.k === 'steady' && b.s > 300).sort((a, b) => b.s - a.s)[0] || c.blocks.filter((b) => b.k !== 'reps' && b.s > 300).sort((a, b) => b.s - a.s)[0];
      if (!s) break;
      s.s = Math.max(300, Math.round(s.s * 0.85 / 30) * 30);
    }
    return Object.assign(Se.normalize(c), { cut: true });
  }

  /** Le plan complet : { p (réglages), phases, weeks: [{ i, start, phase, micro, step, easy, minutes, tss, days: [{ date, day, w (séance), key, event }] }], tss, minutes }. */
  function build(raw, today) {
    const p = normalize(raw, today), G = GOALS[p.goal], ph = phases(p), weeks = [];
    const seen = {};                                                                // prochaine marche de chaque famille
    let i = 0, micro = 1, step = 0;
    ph.forEach((f) => {
      for (let k = 0; k < f.weeks; k++, i++) {
        const taper = f.id === 'taper';
        // micro-cycle : la semaine allégée tombe après p.load semaines de charge, jamais juste avant l'affûtage déjà allégé
        const easy = !taper && step === p.load && i < p.weeks - ph[3].weeks;
        const grow = 0.78 + 0.22 * Math.min(1, i / Math.max(1, p.weeks * 0.6));     // les premières semaines n'ont pas encore toutes les heures
        const vol = taper ? (k === f.weeks - 1 ? 0.45 : 0.65) : easy ? 0.6 * grow : grow * [0.92, 1, 1.08][Math.min(2, step)];
        const w = { i, start: addDays(p.start, i * 7), phase: f.id, micro, step: easy ? 0 : step + 1, easy, days: [] };
        fill(w, p, G, vol, seen, f, k);
        weeks.push(w);
        if (easy || taper) { step = 0; if (easy) micro++; } else step++;
      }
      if (f.id === 'spe') { micro++; step = 0; }
    });
    const sum = (k) => weeks.reduce((t, w) => t + w[k], 0);
    return { p, phases: ph, weeks, tss: sum('tss'), minutes: sum('minutes') };
  }

  /** Séances d'une semaine : clés, sortie longue, puis fond (ou récupération) pour les heures qui restent. */
  function fill(week, p, G, vol, seen, f, k) {
    const days = p.days, n = days.length, target = p.hours * 60 * vol, taper = f.id === 'taper';
    const list = f.id === 'base' ? G.base : f.id === 'dev' ? G.dev : G.spe;
    const keys = week.easy ? 1 : taper ? Math.min(2, n - 1) : n >= 5 ? 3 : n >= 3 ? 2 : 1;
    // places : la sortie longue le jour le plus libre (dimanche, sinon le dernier jour), les séances clés espacées avant elle
    const long = days.includes(6) ? 6 : days.includes(5) ? 5 : days[n - 1], rest = days.filter((d) => d !== long), slots = [];
    for (let j = 0; j < Math.min(keys, rest.length); j++) slots.push(rest[Math.floor((j + (rest.length > keys ? 0.5 : 0)) * rest.length / Math.min(keys, rest.length))]);
    const maxKey = clamp(target / n * 1.35, 40, 120) * 60, plan = new Map();
    slots.forEach((d, j) => {
      // la première séance clé est celle de l'objectif, les autres se partagent le reste, une semaine sur deux
      const fam = week.easy ? (f.id === 'base' ? 'endurance' : list[0]) : j === 0 ? list[0] : list[1 + (j - 1 + k) % Math.max(1, list.length - 1)] || list[0];
      const L = Base.of(fam), at0 = seen[fam] || 0;
      const w = L[Math.min(L.length - 1, Math.max(0, week.easy || taper ? Math.floor(at0 / 2) - 1 : Math.floor(at0 / 2)))];
      if (!week.easy && !taper) seen[fam] = at0 + 1;                                // chaque marche se monte deux fois
      plan.set(d, { w: shorten(w, week.easy || taper ? Math.min(maxKey, 3600) : maxKey), key: true });
    });
    let left = target - [...plan.values()].reduce((t, x) => t + Se.duration(x.w) / 60, 0);
    const easyDays = rest.filter((d) => !plan.has(d));
    const longMin = clamp(easyDays.length ? left * (easyDays.length > 1 ? 0.5 : 0.62) : left, 40, 300);
    plan.set(long, { w: fond(longMin), key: false, long: true });
    left -= Se.duration(plan.get(long).w) / 60;
    easyDays.forEach((d, j) => { const m = left / (easyDays.length - j); const w = m < 38 || (j === 0 && easyDays.length > 1) ? Base.find(m < 38 ? 'base:decrassage' : 'base:recuperation') : fond(Math.min(m, 180)); plan.set(d, { w, key: false }); left -= Se.duration(w) / 60; });
    for (const d of days) {
      const x = plan.get(d), date = addDays(week.start, d);
      if (p.event && date > p.event) continue;                                       // après l'objectif : repos
      if (p.event === date) continue;
      week.days.push({ date, day: d, w: x.w, key: !!x.key, long: !!x.long });
    }
    if (p.event && p.event >= week.start && p.event < addDays(week.start, 7)) week.days.push({ date: p.event, day: Math.round((at(p.event) - at(week.start)) / DAY), event: true, key: true, w: null });
    week.days.sort((a, b) => a.day - b.day);
    const st = week.days.filter((d) => d.w).map((d) => Se.stats(d.w));
    week.minutes = Math.round(st.reduce((t, x) => t + x.s, 0) / 60);
    week.tss = Math.round(st.reduce((t, x) => t + x.tss, 0));
  }

  /** Semaine du plan qui contient la date (−1 : hors du plan). */
  const weekAt = (plan, date) => plan.weeks.findIndex((w) => date >= w.start && date < addDays(w.start, 7));

  PYR.planEntrainement = { GOALS, PHASES, DAYS, normalize, phases, build, fond, shorten, monday, addDays, weekAt };
})(globalThis.PYR = globalThis.PYR || {});
