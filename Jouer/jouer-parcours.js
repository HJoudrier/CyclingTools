/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — les parcours en carrousel : une bande de cartes au pied de la maquette. Toucher une carte choisit le parcours.
 *   - Mes parcours : une carte par parcours, avec son profil ;
 *   - World Tour : une carte par épreuve de la saison ; celle d'une course par étapes montre toutes ses étapes, et la toucher ouvre l'épreuve :
 *     le carrousel fait alors défiler ses étapes ;
 *   - sur chaque profil, une pastille par sprint (S) et par côte classée (4 à 1, HC), à sa place ;
 *   - une course se montre toujours en entier : quand on n'en court que les 50 ou 20 derniers kilomètres, le reste est gris, sur la carte comme sur la maquette.
 * J : { S, h, svg, ico, set, open, render, segments, sources, profile, info, view, clean, keep, fmt } prêtés par jouer.js.
 *   const Par = PYR.jouerParcours(J) ; Par.panel() → l'écran du choix (kind: 'bande') ; Par.whole(item) → { it, from (m) } : la course entière et le départ choisi ;
 *   Par.card(o), Par.start, Par.step… : le carrousel (PYR.carrousel, Commun/js/ui/athletes.js). */
(function (PYR) {
  'use strict';

  const WT = PYR.worldTour, P = PYR.partie, C = PYR.libCache;
  /** Couleur d'un profil selon le genre de l'étape. */
  const TONES = { plat: '#8fd6a0', vallonne: '#ffd27a', montagne: '#ff9466', chrono: '#a3c6ff' };
  const tone = (e) => (e.c ? TONES.chrono : TONES[e.t] || TONES.vallonne);
  const BG = { plat: 'campagne', vallonne: 'marmottes', montagne: 'col' };

  /** Surface d'un profil (altitudes de 0 à 1) entre les parts x0 et x1 du parcours, dans une boîte w × h. */
  function area(a, x0, x1, w, h) {
    const n = a.length - 1, at = (x) => { const i = Math.min(n - 1, Math.floor(x * n)), k = x * n - i; return a[i] + (a[i + 1] - a[i]) * k; }, y = (x) => (h - 3 - (h - 9) * at(x)).toFixed(1), X = (x) => (w * x).toFixed(1);
    let d = `M${X(x0)} ${h}L${X(x0)} ${y(x0)}`;
    for (let i = 0; i <= n; i++) if (i / n > x0 && i / n < x1) d += `L${X(i / n)} ${y(i / n)}`;
    return `${d}L${X(x1)} ${y(x1)}L${X(x1)} ${h}Z`;
  }
  /** Écarte des pastilles (0 à 1, dans l'ordre) d'au moins gap, sans sortir de la carte : chacune reste au plus près de sa place. */
  function spread(xs, gap) {
    const out = [], g = Math.min(gap, xs.length ? 1 / xs.length : 1);
    for (const x of xs) out.push(Math.max(x, out.length ? out[out.length - 1] + g : g / 2));
    for (let i = out.length - 1, max = 1 - g / 2; i >= 0; i--, max = out[i + 1] - g) out[i] = Math.min(out[i], max);
    return out;
  }
  const GAP = 0.082, SOUS = 0.62;          // place d'une pastille ; hauteur du profil quand il a des pastilles au-dessus de lui
  /** « 1 sprint, 3 côtes », pour qui n'a pas l'image. */
  const count = (ms) => [['sprint', ms.filter((m) => m.kind === 's').length], ['côte', ms.filter((m) => m.kind !== 's').length]].filter((x) => x[1]).map(([w, n]) => `${n} ${w}${n > 1 ? 's' : ''}`).join(', ');
  /** Rangées de la vue d'ensemble d'une course par étapes. */
  const rows = (n) => (n <= 8 ? 1 : n <= 14 ? 2 : 3);

  PYR.jouerParcours = function (J) {
    const { S, h, svg } = J, todo = new WeakMap(), one = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

    /* ---------- les cartes ---------- */

    const box = (kids) => svg('svg', { viewBox: '0 0 160 60', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...kids);
    /** Le profil entier ; from (0 à 1) : ce qui est avant ne se court pas, en gris ; ms : ses sprints et ses côtes [{ kind, x }], une pastille chacun, reliée à sa place. */
    function trace(a, color, from, ms) {
      if (!a || a.length < 2) return J.ico('route');
      if (ms && ms.length) {
        const low = a.map((v) => v * SOUS), at = spread(ms.map((m) => m.x), GAP), past = (m) => (m.x < from ? ' passe' : ''), n = a.length - 1;
        const y = (x) => { const i = Math.min(n - 1, Math.floor(x * n)); return 57 - 51 * (low[i] + (low[i + 1] - low[i]) * (x * n - i)); };
        const v = trace(low, color, from);
        ms.forEach((m, i) => v.append(svg('path', { d: `M${(160 * at[i]).toFixed(1)} 9L${(160 * m.x).toFixed(1)} ${y(m.x).toFixed(1)}`, class: 'tige' + past(m) })));
        return [v].concat(ms.map((m, i) => h('i', { class: `repere ${m.kind === 's' ? 'sprint' : 'kom'}${past(m)}`, style: { left: (100 * at[i]).toFixed(1) + '%' } }, m.kind === 's' ? 'S' : m.kind.toUpperCase())));
      }
      return box([from > 0 ? svg('path', { d: area(a, 0, from, 160, 60), class: 'passe' }) : null, svg('path', { d: area(a, from || 0, 1, 160, 60), fill: color }), from > 0 ? svg('path', { d: `M${160 * from} 0V60`, class: 'coupe' }) : null].filter(Boolean));
    }
    /** Toutes les étapes d'une épreuve, chacune avec son profil ; now : l'étape choisie. */
    function stages(r, now) {
      const n = r.etapes.length, R = rows(n), K = Math.ceil(n / R), w = 160 / K, H = 60 / R;
      return box(r.etapes.map((e, i) => {
        const g = svg('g', { transform: `translate(${(i % K) * w + 0.7} ${Math.floor(i / K) * H + 1})` });
        g.append(svg('rect', { width: w - 1.4, height: H - 2, rx: 1.5, class: 'case' + (e === now ? ' ici' : '') }));
        g.append(WT.playable(e) ? svg('path', { d: area(WT.spark(e), 0, 1, w - 1.4, H - 2), fill: tone(e) }) : svg('path', { d: `M3 ${H / 2}H${w - 4}`, class: 'absent' }));
        return g;
      }));
    }

    function fill(b) {
      const o = todo.get(b); if (!o) return;
      todo.delete(b);
      b.append(h('span', { class: 'dessin' }, o.art()), h('span', { class: 'texte' }, h('b', { class: 'nom' }, o.name), o.who ? h('small', { class: 'who' }, o.who) : null, h('small', null, o.say)));
    }
    function card(o) {
      const b = h('button', { type: 'button', class: 'carte' + (o.busy ? ' lit' : ''), 'data-o': o.id, 'aria-label': [o.name, o.who, o.say, o.marks && count(o.marks)].filter(Boolean).join(', '), onclick: () => { if (!b.dataset.glisse && !o.off) o.act(); } });
      b.setAttribute('aria-pressed', String(!!o.on));
      if (o.off) b.setAttribute('aria-disabled', 'true');
      todo.set(b, o);
      return b;
    }

    /* ---------- la course choisie ---------- */

    const now = () => { const it = P.route(S.p); return it.wt ? WT.lookup(it.wt.key) : null; };
    const year = () => S.wtYear || (now() || { year: Math.max(...WT.seasons()) }).year;
    /** Les derniers kilomètres choisis (0 : la course entière) ; le choix reste d'une course à l'autre. */
    const final = () => { const it = P.route(S.p); return it.wt ? it.wt.final : S.final || 0; };
    const fits = (e, f) => (f && e.km > f + 5 ? f : 0);
    /** La course entière d'un parcours raccourci, et où l'on part. */
    function whole(it) {
      const all = it.wt && it.wt.final ? WT.item('wt:' + it.wt.key) : null, pr = all && C.profileOf(all);
      return pr ? { it: all, from: Math.max(0, pr.length - it.wt.final * 1000) } : { it, from: 0 };
    }
    /** L'étape est lue, puis devient le parcours de la partie. Deux choix de suite : le dernier compte. */
    async function pick(key) {
      const q = WT.lookup(key), f = fits(q.stage, S.final === undefined ? final() : S.final);
      S.busy = key; S.q = ''; S.wtYear = q.year; S.sub = WT.isTour(q.race) ? `wt:${q.year}:${q.race.id}` : 'wt';
      J.render();
      try {
        const id = await WT.load(key);
        if (S.busy !== key) return;
        S.busy = null;
        J.set({ route: id + (f ? '@' + f : '') });
      } catch (e) { if (S.busy !== key) return; S.busy = null; PYR.dom.toast(e.message, 'error'); J.render(); }
    }
    /** Ouvrir une épreuve : le carrousel passe à ses étapes, à celle déjà choisie ou à la première. */
    function enter(y, r) {
      const on = now(), first = r.etapes.find(WT.playable);
      if (on && on.year === y && on.race.id === r.id) J.open('route', `wt:${y}:${r.id}`); else pick(WT.stageKey(y, r, first));
    }

    /* ---------- World Tour ---------- */

    function stage(y, r, e, full) {
      const key = WT.stageKey(y, r, e), on = now(), ok = WT.playable(e), f = fits(e, final());
      return { id: key, carte: true, name: e.n === null ? r.nom : full ? `${r.nom}, ${WT.stageNo(e).toLowerCase()}` : WT.stageNo(e), who: e.n === null ? WT.day(e.d) : e.v || WT.day(e.d), find: r.pays + ' ' + (e.v || ''),
        say: S.busy === key ? 'Lecture du parcours…' : !ok ? 'Tracé introuvable' : (e.n === null ? '' : WT.day(e.d) + ', ') + WT.size(e) + (e.c ? ', contre-la-montre' : ''), busy: S.busy === key,
        art: () => (ok ? trace(WT.spark(e), tone(e), f ? 1 - f / e.km : 0, WT.marks(e)) : J.ico('route')), marks: WT.marks(e), on: !!on && on.year === y && on.stage === e, off: !ok, act: () => pick(key) };
    }
    /** La carte d'une épreuve : une course d'un jour est son parcours, une course par étapes les montre toutes. */
    function event(y, r) {
      if (!WT.isTour(r) && r.etapes.length) return stage(y, r, r.etapes[0], true);
      const on = now(), cur = !!on && on.year === y && on.race.id === r.id, ok = r.etapes.filter(WT.playable), hills = r.etapes.filter((e) => e.t === 'montagne' && !e.c).length, tt = r.etapes.filter((e) => e.c).length;
      return { id: `${r.id}-${y}`, carte: true, name: r.nom, who: WT.dates(r), find: r.pays, art: () => stages(r, cur ? on.stage : null), on: cur, off: !ok.length, act: () => enter(y, r),
        say: !ok.length ? 'Tracé introuvable' : [(ok.length < r.etapes.length ? `${one(ok.length, 'étape')} sur ${r.etapes.length}` : one(r.etapes.length, 'étape')), hills ? `${hills} de montagne` : '', tt ? one(tt, 'chrono') : ''].filter(Boolean).join(', ') };
    }

    /** Ce qui se règle sur la course choisie : sa longueur, sa météo. */
    function settings(it, on) {
      const cut = (f) => { S.final = f; J.set({ route: `wt:${it.wt.key}` + (f ? '@' + f : '') }); };
      return h('div', { class: 'rangs' },
        J.segments([[on.stage.n === null ? 'Course entière' : 'Étape entière', !it.wt.final, () => cut(0)]].concat(WT.FINALS.filter((f) => fits(on.stage, f)).map((f) => [`${f} derniers km`, it.wt.final === f, () => cut(f)]))),
        points(it, on),
        weather('Météo de la course'),
        h('button', { type: 'button', class: 'filtre', onclick: () => J.keep(it) }, 'Garder dans mes parcours'));
    }
    const marks = (it, type) => (it.data.checkpoints || []).filter((c) => c.type === type && !c.hors);
    /** Sprints et côtes de la course : où ils sont, leurs points et leurs primes. */
    function points(it, on) {
      const pr = J.profile(it), cps = pr && PYR.classif.fromList(it.data.checkpoints, pr);
      if (!cps || !PYR.classif.active(cps)) return null;
      return h('button', { type: 'button', class: 'filtre ouvre', 'aria-haspopup': 'dialog', onclick: (e) => { const b = e.currentTarget; PYR.filtres.sheet(title(on), [
        h('p', null, [cps.some((c) => c.est) ? 'Positions de la vraie course, sauf celles marquées «\u00a0position estimée\u00a0».' : 'Positions de la vraie course.', PYR.classif.hasPurse(cps) ? 'Primes versées aux premiers de chaque passage' + (cps.every((c) => c.eur) ? '.' : ' ; un tiret : montant introuvable.') : 'Montant des primes introuvable pour cette course.',
          cps.every((c) => c.type === 'finish' || c.hors || c.pts) ? '' : 'Barème de points du jeu quand celui de la course n’est pas connu.'].filter(Boolean).join(' ')),
        PYR.classifView.sheet(cps)], () => b.focus({ preventScroll: true })); } }, 'Sprints et côtes');
    }
    function about(it, on) {
      const e = on.stage, sh = (it.data.surfaces || []).length, kom = marks(it, 'kom').length, spr = marks(it, 'sprint').length;
      return [e.v && e.n !== null ? e.v + '.' : '', `${WT.day(e.d, true)}, ${WT.size(e)}.`, it.wt.final ? `Tu cours la fin : ${J.info(it).say}.` : e.c ? `Un ${WT.kind(e)}.` : '', sh ? `${one(sh, 'secteur')} de pavés ou de terre.` : '',
        kom || spr ? `${[kom ? `${one(kom, 'côte')} classée${kom > 1 ? 's' : ''}` : '', spr ? `${one(spr, 'sprint')} intermédiaire${spr > 1 ? 's' : ''}` : ''].filter(Boolean).join(' et ')}.` : '', S.p.wx !== 'jeu' && WT.sky(e) ? `Ce jour-là : ${WT.sky(e)}.` : '', e.r ? `Raccourcie à ${J.fmt(e.r, 1)} km ce jour-là : voici le parcours prévu.` : ''].filter(Boolean).join(' ');
    }
    const CREDIT = { links: [['Tracés d’après '], ['cyclingstage.com', 'https://www.cyclingstage.com/'], [', relief '], ['Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'], [', météo '], ['Open-Meteo.com', 'https://open-meteo.com/'], [' (CC BY 4.0), calendrier '], ['Wikipédia', 'https://en.wikipedia.org/wiki/2026_UCI_World_Tour'], [' (CC BY-SA).']] };
    const NAMES = ['Parcours précédent', 'Parcours suivant'];

    /** La saison : une carte par épreuve, dans l'ordre du calendrier ; la recherche trouve aussi une ville d'étape, et l'autre saison. */
    function season() {
      const y = year(), R = WT.races(y), it = P.route(S.p), on = now(), here = on && on.year === y, n = R.reduce((a, r) => a + r.etapes.filter(WT.playable).length, 0), opts = R.map((r) => event(y, r));
      for (const r of R) if (WT.isTour(r)) for (const e of r.etapes) opts.push(Object.assign(stage(y, r, e, true), { hidden: true }));
      for (const v of WT.seasons()) if (v !== y) for (const r of WT.races(v)) for (const e of r.etapes) { const o = stage(v, r, e, true); opts.push(Object.assign(o, { hidden: true, name: `${o.name} (${v})` })); }
      return { kind: 'bande', vue: 'wt' + y, names: NAMES, title: here ? title(on) : `World Tour ${y}`, say: here ? about(it, on) : `${n} parcours, avec la météo du jour de course.`, bg: here ? BG[on.stage.t] || 'campagne' : 'peloton', search: 'Épreuve ou ville', opts: opts.concat(CREDIT),
        rangs: () => [J.sources('wt'), J.segments(WT.seasons().map((v) => [String(v), v === y, () => { S.wtYear = v; J.render(); }]))], extra: () => (here ? settings(it, on) : null) };
    }
    const title = (on) => on.race.nom + (on.stage.n === null ? ` ${on.year}` : `, ${WT.stageNo(on.stage).toLowerCase()}`);
    /** Une épreuve ouverte : ses étapes. */
    function tour(y, id) {
      const r = WT.race(y, id), it = P.route(S.p), on = now(), here = on && on.year === y && on.race.id === id;
      return { kind: 'bande', vue: `wt:${y}:${id}`, names: ['Étape précédente', 'Étape suivante'], title: here ? title(on) : `${r.nom} ${y}`, say: here ? about(it, on) : `${WT.dates(r)}. Vainqueur : ${r.gagne}.`, bg: here ? BG[on.stage.t] || 'campagne' : 'peloton',
        back: [`World Tour ${y}`, 'route', 'wt'], opts: r.etapes.map((e) => stage(y, r, e)), extra: () => (here ? settings(it, on) : null) };
    }

    /* ---------- mes parcours ---------- */

    function heights(it) {
      const pr = J.profile(it); if (!pr) return null;
      const n = 64, a = Array.from({ length: n }, (_, i) => pr.ele[Math.round(i * (pr.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
      return a.map((e) => (e - lo) / k);
    }
    /** Sprints et côtes d'un de mes parcours : ceux qu'on y a placés ; sans côte placée, celles que le jeu trouve dans son profil, comme sur la maquette. */
    function marksOf(it) {
      const pr = J.profile(it); if (!pr) return [];
      const L = pr.length / 1000, ms = (it.data.checkpoints || []).filter((c) => (c.type === 'sprint' && !c.hors) || c.type === 'kom').map((c) => ({ kind: c.type === 'sprint' ? 's' : c.cat, x: Math.min(1, c.km / L) }));
      if (!ms.some((m) => m.kind !== 's')) for (const c of PYR.classif.findClimbs(pr.ele, pr.step || pr.length / (pr.n - 1))) if (c.cat) ms.push({ kind: c.cat, x: Math.min(1, c.end / pr.length) });
      return ms.sort((a, b) => a.x - b.x).slice(0, 12);
    }
    /** La météo d'un de mes parcours : la sienne, si on lui en a donné une (page Parcours), ou celle du jeu. */
    const sky = (it) => { const k = !it.wt && PYR.library.sky(it.data); return k || null; };
    const weather = (own) => J.segments([[own, S.p.wx !== 'jeu', () => J.set({ wx: 'course' })], ['Météo du jeu', S.p.wx === 'jeu', () => J.set({ wx: 'jeu' })]]);
    function mine(on) {
      const cur = P.route(S.p), id = on ? cur.id : '', row = (it) => { const ms = marksOf(it); return { id: it.id, carte: true, name: J.clean(it), who: it.project ? 'Ouvert dans Pace Your Ride' : it.demo ? 'Parcours du jeu' : '', say: J.info(it).say, art: () => trace(heights(it), TONES[{ col: 'montagne', marmottes: 'vallonne' }[J.view(it)] || 'plat'], 0, ms), marks: ms, on: it.id === id, act: () => J.set({ route: it.id }) }; };
      const own = C.items('route').map(row), k = on ? sky(cur) : null;
      return { kind: 'bande', vue: 'miens', names: NAMES, title: on ? J.clean(cur) : 'Choisis ton parcours', say: on ? `${J.info(cur).say}.` + (k && S.p.wx !== 'jeu' ? ` ${k.text[0].toUpperCase()}${k.text.slice(1)}.` : '') : '', bg: J.view(cur), search: own.length > 8 ? 'Chercher un parcours' : '', rangs: () => [J.sources('')], extra: () => (k ? h('div', { class: 'rangs' }, weather('Météo du parcours')) : null),
        opts: own.concat(P.demos().map(row), [{ id: 'seances', name: 'Suivre une séance d’entraînement', say: 'La course s’écrit à partir de tes intervalles', icon: 'pedales', href: PYR.root + 'Entrainer/index.html' }]) };
    }

    /** L'écran du choix ; road : la partie se court sur route (pas au vélodrome). */
    function panel(road) {
      const on = road && now(), m = /^wt:(\d+):(\w+)$/.exec(S.sub || (on && WT.isTour(on.race) ? `wt:${on.year}:${on.race.id}` : ''));
      if (!WT || !WT.seasons().length || S.sub === 'miens' || !(m || on || S.sub === 'wt')) return mine(road);
      return m ? tour(Number(m[1]), m[2]) : season();
    }

    /** Le profil du parcours choisi, pour le résumé de la partie. */
    function art(it) {
      const on = it.wt && WT.lookup(it.wt.key), e = on && on.stage;
      return e ? trace(WT.spark(e), tone(e), it.wt.final ? 1 - it.wt.final / e.km : 0) : trace(heights(it), TONES[{ col: 'montagne', marmottes: 'vallonne' }[J.view(it)] || 'plat'], 0);
    }

    return Object.assign({ panel, card, whole, art }, PYR.carrousel(fill));
  };
  PYR.jouerParcours.area = area; PYR.jouerParcours.rows = rows; PYR.jouerParcours.spread = spread;
})(globalThis.PYR = globalThis.PYR || {});
