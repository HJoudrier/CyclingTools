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

  const WT = PYR.worldTour, P = PYR.partie, C = PYR.libCache, { TONES, area, box, marks: marksOf, heights, tone: toneOf } = PYR.routeProfil;
  /** Couleur d'un profil selon le genre de l'étape. */
  const tone = (e) => (e.c ? TONES.chrono : TONES[e.t] || TONES.vallonne);
  const BG = { plat: 'campagne', vallonne: 'marmottes', montagne: 'col' };

  /** « 1 sprint, 3 côtes », pour qui n'a pas l'image. */
  const count = (ms) => [['sprint', ms.filter((m) => m.kind === 's').length], [trad('côte'), ms.filter((m) => m.kind !== 's').length]].filter((x) => x[1]).map(([w, n]) => `${n} ${w}${n > 1 ? 's' : ''}`).join(', ');
  /** Rangées de la vue d'ensemble d'une course par étapes. */
  const rows = (n) => (n <= 8 ? 1 : n <= 14 ? 2 : 3);

  PYR.jouerParcours = function (J) {
    const { S, h, svg } = J, todo = new WeakMap(), one = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

    /* ---------- les cartes ---------- */

    /** Le profil d'un parcours (PYR.routeProfil.trace), ou une icône sans altitudes. */
    const trace = (...o) => PYR.routeProfil.trace(...o) || J.ico('route');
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
      b.append(h('span', { class: 'dessin vignette-profil' }, o.art()), h('span', { class: 'texte' }, h('b', { class: 'nom' }, o.name), o.who ? h('small', { class: 'who' }, o.who) : null, h('small', null, o.say)));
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
    /** Le calendrier montré, hommes ou femmes : le dernier choisi, celui de la course en cours, ou celui qui ressemble au coureur. */
    const women = () => { const on = now(); return S.wtF === undefined ? (on ? !!on.race.f : J.sex() === 'f') : S.wtF; };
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
      S.busy = key; S.q = ''; S.wtYear = q.year; S.wtF = !!q.race.f; S.sub = WT.isTour(q.race) ? `wt:${q.year}:${q.race.id}` : 'wt';
      J.render();
      try {
        const id = await WT.load(key);
        if (S.busy !== key) return;
        S.busy = null;
        J.set(Object.assign({ route: id + (f ? '@' + f : '') }, J.fieldFor(!!q.race.f)));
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
        say: S.busy === key ? trad('Lecture du parcours…') : !ok ? trad('Tracé introuvable') : (e.n === null ? '' : WT.day(e.d) + ', ') + WT.size(e) + (e.c ? trad(', contre-la-montre') : ''), busy: S.busy === key,
        art: () => (ok ? trace(WT.spark(e), tone(e), f ? 1 - f / e.km : 0, WT.marks(e)) : J.ico('route')), marks: WT.marks(e), on: !!on && on.year === y && on.stage === e, off: !ok, act: () => pick(key) };
    }
    /** La carte d'une épreuve : une course d'un jour est son parcours, une course par étapes les montre toutes. */
    function event(y, r) {
      if (!WT.isTour(r) && r.etapes.length) return stage(y, r, r.etapes[0], true);
      const on = now(), cur = !!on && on.year === y && on.race.id === r.id, ok = r.etapes.filter(WT.playable), hills = r.etapes.filter((e) => e.t === 'montagne' && !e.c).length, tt = r.etapes.filter((e) => e.c).length;
      return { id: `${r.id}-${y}`, carte: true, name: r.nom, who: WT.dates(r), find: r.pays, art: () => stages(r, cur ? on.stage : null), on: cur, off: !ok.length, act: () => enter(y, r),
        say: !ok.length ? trad('Tracé introuvable') : [(ok.length < r.etapes.length ? trad`${one(ok.length, trad('étape'))} sur ${r.etapes.length}` : one(r.etapes.length, trad('étape'))), hills ? trad`${hills} de montagne` : '', tt ? one(tt, trad('chrono')) : ''].filter(Boolean).join(', ') };
    }

    /** Ce qui se règle sur la course choisie : sa longueur, sa météo. */
    function settings(it, on) {
      const cut = (f) => { S.final = f; J.set({ route: `wt:${it.wt.key}` + (f ? '@' + f : '') }); };
      return h('div', { class: 'rangs' },
        J.segments([[on.stage.n === null ? trad('Course entière') : trad('Étape entière'), !it.wt.final, () => cut(0)]].concat(WT.FINALS.filter((f) => fits(on.stage, f)).map((f) => [trad`${f} derniers km`, it.wt.final === f, () => cut(f)]))),
        points(it, on),
        weather(trad('Météo de la course')),
        h('button', { type: 'button', class: 'filtre', onclick: () => J.keep(it) }, trad('Garder dans mes parcours')));
    }
    const marks = (it, type) => (it.data.checkpoints || []).filter((c) => c.type === type && !c.hors);
    /** Sprints et côtes de la course : où ils sont, leurs points et leurs primes. */
    function points(it, on) {
      const pr = J.profile(it), cps = pr && PYR.classif.fromList(it.data.checkpoints, pr);
      if (!cps || !PYR.classif.active(cps)) return null;
      return h('button', { type: 'button', class: 'filtre ouvre', 'aria-haspopup': 'dialog', onclick: (e) => { const b = e.currentTarget; PYR.filtres.sheet(title(on), [
        h('p', null, [cps.some((c) => c.est) ? trad('Positions de la vraie course, sauf celles marquées «\u00a0position estimée\u00a0».') : trad('Positions de la vraie course.'), PYR.classif.hasPurse(cps) ? trad('Primes versées aux premiers de chaque passage') + (cps.every((c) => c.eur) ? '.' : trad(' ; un tiret : montant introuvable.')) : trad('Montant des primes introuvable pour cette course.'),
          cps.every((c) => c.type === 'finish' || c.hors || c.pts) ? '' : trad('Barème de points du jeu quand celui de la course n’est pas connu.')].filter(Boolean).join(' ')),
        PYR.classifView.sheet(cps)], () => b.focus({ preventScroll: true })); } }, trad('Sprints et côtes'));
    }
    function about(it, on) {
      const e = on.stage, sh = (it.data.surfaces || []).length, kom = marks(it, 'kom').length, spr = marks(it, 'sprint').length;
      return [e.v && e.n !== null ? e.v + '.' : '', `${WT.day(e.d, true)}, ${WT.size(e)}.`, it.wt.final ? trad`Tu cours la fin : ${J.info(it).say}.` : e.c ? trad`Un ${WT.kind(e)}.` : '', sh ? trad`${one(sh, trad('secteur'))} de pavés ou de terre.` : '',
        kom || spr ? `${[kom ? trad`${one(kom, trad('côte'))} classée${kom > 1 ? 's' : ''}` : '', spr ? trad`${one(spr, 'sprint')} intermédiaire${spr > 1 ? 's' : ''}` : ''].filter(Boolean).join(trad(' et '))}.` : '', S.p.wx !== 'jeu' && WT.sky(e) ? trad`Ce jour-là : ${WT.sky(e)}.` : '', e.r ? trad`Raccourcie à ${J.fmt(e.r, 1)} km ce jour-là : voici le parcours prévu.` : ''].filter(Boolean).join(' ');
    }
    const CREDIT = { links: [[trad('Tracés d’après ')], ['cyclingstage.com', 'https://www.cyclingstage.com/'], [trad(', relief ')], ['Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'], [trad(', météo ')], ['Open-Meteo.com', 'https://open-meteo.com/'], [trad(' (CC BY 4.0), calendrier ')], [trad('Wikipédia'), 'https://en.wikipedia.org/wiki/2026_UCI_World_Tour'], [' (CC BY-SA).']] };
    const NAMES = [trad('Parcours précédent'), trad('Parcours suivant')];

    /** La saison : une carte par épreuve, dans l'ordre du calendrier ; la recherche trouve aussi une ville d'étape, et l'autre saison. */
    function season() {
      const y = year(), w = women(), R = WT.races(y, w), it = P.route(S.p), on = now(), here = on && on.year === y && !!on.race.f === w, n = R.reduce((a, r) => a + r.etapes.filter(WT.playable).length, 0), opts = R.map((r) => event(y, r));
      for (const r of R) if (WT.isTour(r)) for (const e of r.etapes) opts.push(Object.assign(stage(y, r, e, true), { hidden: true }));
      for (const v of WT.seasons()) for (const r of WT.everyRace(v)) if (v !== y || !!r.f !== w) for (const e of r.etapes) { const o = stage(v, r, e, true); opts.push(Object.assign(o, { hidden: true, name: `${o.name} (${v})` })); }
      return { kind: 'bande', vue: 'wt' + y + (w ? 'f' : ''), names: NAMES, title: here ? title(on) : `World Tour ${y}`, say: here ? about(it, on) : trad`${n} parcours, avec la météo du jour de course.`, bg: here ? BG[on.stage.t] || 'campagne' : 'peloton', search: trad('Épreuve ou ville'), opts: opts.concat(CREDIT),
        rangs: () => [J.sources('wt'), J.segments([[trad('Hommes'), false], [trad('Femmes'), true]].map(([t, f]) => [t, f === w, () => { S.wtF = f; J.render(); }])), J.segments(WT.seasons().map((v) => [String(v), v === y, () => { S.wtYear = v; J.render(); }]))], extra: () => (here ? settings(it, on) : null) };
    }
    const title = (on) => on.race.nom + (on.stage.n === null ? ` ${on.year}` : `, ${WT.stageNo(on.stage).toLowerCase()}`);
    /** Une épreuve ouverte : ses étapes. */
    function tour(y, id) {
      const r = WT.race(y, id), it = P.route(S.p), on = now(), here = on && on.year === y && on.race.id === id;
      return { kind: 'bande', vue: `wt:${y}:${id}`, names: [trad('Étape précédente'), trad('Étape suivante')], title: here ? title(on) : `${r.nom} ${y}`, say: here ? about(it, on) : r.f ? trad`${WT.dates(r)}. Gagnante : ${r.gagne}.` : trad`${WT.dates(r)}. Vainqueur : ${r.gagne}.`, bg: here ? BG[on.stage.t] || 'campagne' : 'peloton',
        back: [`World Tour ${y}`, 'route', 'wt'], opts: r.etapes.map((e) => stage(y, r, e)), extra: () => (here ? settings(it, on) : null) };
    }

    /* ---------- mes parcours ---------- */

    /** La météo d'un de mes parcours : la sienne, si on lui en a donné une (page Parcours), ou celle du jeu. */
    const sky = (it) => { const k = !it.wt && PYR.library.sky(it.data); return k || null; };
    const weather = (own) => J.segments([[own, S.p.wx !== 'jeu', () => J.set({ wx: 'course' })], [trad('Météo du jeu'), S.p.wx === 'jeu', () => J.set({ wx: 'jeu' })]]);
    function mine(on) {
      const cur = P.route(S.p), id = on ? cur.id : '', row = (it) => { const pr = J.profile(it), ms = marksOf(it, pr); return { id: it.id, carte: true, name: J.clean(it), who: it.project ? trad('Ouvert dans Pace Your Ride') : it.demo ? trad('Parcours du jeu') : '', say: J.info(it).say, art: () => trace(heights(pr), toneOf(it, pr), 0, ms), marks: ms, on: it.id === id, act: () => J.set({ route: it.id }) }; };
      const own = C.items('route').map(row), k = on ? sky(cur) : null;
      return { kind: 'bande', vue: 'miens', names: NAMES, title: on ? J.clean(cur) : trad('Choisis ton parcours'), say: on ? `${J.info(cur).say}.` + (k && S.p.wx !== 'jeu' ? ` ${k.text[0].toUpperCase()}${k.text.slice(1)}.` : '') : '', bg: J.view(cur), search: own.length > 8 ? trad('Chercher un parcours') : '', rangs: () => [J.sources('')], extra: () => (k ? h('div', { class: 'rangs' }, weather(trad('Météo du parcours'))) : null),
        opts: own.concat(P.demos().map(row), [{ id: 'seances', name: trad('Suivre une séance d’entraînement'), say: trad('La course s’écrit à partir de tes intervalles'), icon: 'pedales', href: PYR.root + 'Entrainer/index.html' }]) };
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
      return e ? trace(WT.spark(e), tone(e), it.wt.final ? 1 - it.wt.final / e.km : 0) : trace(heights(J.profile(it)), toneOf(it, J.profile(it)), 0);
    }

    return Object.assign({ panel, card, whole, art }, PYR.carrousel(fill));
  };
  PYR.jouerParcours.rows = rows;
})(globalThis.PYR = globalThis.PYR || {});
