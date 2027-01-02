/* author : Hugo Joudrier-Faure */
/* Wattlas — l'écran de jeu (Jouer/index.html) : « Ta course », la page principale, résume la partie (parcours, coureur, tenue et vélo, adversaires, contrôles) le long
 * d'une ligne (Commun/js/ui/fil.js), puis « C'est parti » ; toucher un choix ouvre sa page, « Valider » ou le retour ramène au résumé.
 * « Réglages », en haut, a tout le reste, dont le style visuel, le casque VR et le plein écran (jouer-reglages.js).
 * Tout tient sur un écran, sans défilement de page ; le fond montre le monde du choix ouvert. La partie (Commun/js/jeu/partie.js) est toujours complète :
 * le départ est possible dès l'ouverture, avec la dernière partie jouée ou, la première fois, un parcours de démonstration.
 *
 * La course s'ouvre dans cette page, dans un cadre (VirtualRide3DRealiste/course.html ou piste.html, ?partie=1) : le plein écran pris au
 * départ et le home trainer relié ici ne se perdent pas. L'écran de course retrouve cette page par PYR.partie.host() (sensors, quit). La carte 2D garde sa page.
 *
 * Le parcours et le coureur se choisissent dans un carrousel : jouer-parcours.js (cartes, épreuves et étapes) et Commun/js/ui/athletes.js (la même page que dans Pace Your Ride).
 * Au vélodrome (partie.piste), les choix viennent de jouer-piste.js et la course est piste.html.
 *
 * Clavier et manette : ↑ ↓ le long de la ligne ou dans une liste, ← → d'une rubrique ou d'une carte à l'autre, Entrée ou A pour choisir, Échap ou B pour revenir, Start pour partir. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, P = PYR.partie, C = PYR.libCache, L = PYR.library, TG = PYR.teamGame, U = PYR.util, FT = PYR.filtres;
  const { $, $$, h } = D;
  const ROOT = PYR.root, IMG = (n) => `${ROOT}Commun/img/monde/${n}.jpg`;
  const SVG = 'http://www.w3.org/2000/svg';

  const ICO = {
    route: ['M2 19 8 8l4 6 4-9 6 14z'], coureur: ['M1.4 17a3.6 3.6 0 1 0 7.2 0 3.6 3.6 0 1 0-7.2 0', 'M15.4 17a3.6 3.6 0 1 0 7.2 0 3.6 3.6 0 1 0-7.2 0', 'M5 17l4-7h6l4 7M9 10l4 7 2-7M8 8h3M14 7h3'],
    materiel: ['M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z'],
    rivaux: ['M5 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M14.6 9a2.4 2.4 0 1 0 4.8 0 2.4 2.4 0 1 0-4.8 0', 'M2 20c0-4 3-6 6-6s6 2 6 6M15 14c4 0 7 2 7 6'],
    pedales: ['M4 20h16M7 20l2-6h6l2 6', 'M7 9a5 5 0 1 0 10 0A5 5 0 1 0 7 9'], retour: ['M14 5l-7 7 7 7'], meteo: ['M7 10a4 4 0 1 1 7-3', 'M7 19a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17.5 19z', 'M10 1v1M3.5 3.5l.8.8M1 10h1'], reglage: ['M4 7h10M18 7h2M4 17h2M10 17h10', 'M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
    maison: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5'],
    direct: ['M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16'],
  };
  const STEPS = ['route', 'coureur', 'materiel', 'rivaux', 'pedales'];
  const LEVEL = { weaker: trad('moins forts que toi'), equal: trad('de ton niveau'), stronger: trad('plus forts que toi'), mixed: trad('de tous niveaux'), worldtour: trad('du World Tour'), 'worldtour-top': trad('les stars du World Tour'), 'worldtour-teams': trad('du World Tour, en équipes') };

  const S = { p: P.read(), tab: 'partie', sub: null, q: '', frame: null, vrOk: null, w: null, help: '', bg: 0, bgKey: '', live: null };
  const power = () => PYR.sensors.power;

  /* ---------- petits outils ---------- */
  function ico(name) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
    for (const d of ICO[name]) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  }
  const fmt = (x, d) => U.fmt(x, d || 0);
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const set = (patch) => { S.p = P.write(P.choose(S.p, patch)); S.help = ''; render(); };

  /** Le vélodrome : ses choix à la place de ceux de la route (jouer-piste.js). */
  const Pi = PYR.jouerPiste({ S, h, IMG, set, open: (t, s) => open(t, s), segments: (l) => segments(l), colors: (k) => colors(k) });

  /** Le choix du coureur : la page commune avec Pace Your Ride. */
  const Ath = PYR.athletes();

  /* ---------- parcours ---------- */

  function routeInfo(it) {
    const pr = C.profileOf(it), up = L.routeAscent(it.data), km = pr ? pr.length / 1000 : L.routeLength(it.data) / 1000;
    return { pr, km, up, say: `${fmt(km, 1)} km` + (up === null ? '' : up < 12 * km ? trad`, ${fmt(up)} m à grimper, roulant` : trad`, ${fmt(up)} m à grimper`) };
  }
  /** Vue du monde qui ressemble au parcours : la montagne quand il grimpe, la campagne quand il roule. */
  function routeView(it) {
    return { montagne: 'col', vallonne: 'marmottes', plat: 'campagne' }[PYR.routeProfil.kind(it, C.profileOf(it))];
  }
  /** Vignette d'un parcours à soi : sa ligne de profil. */
  function profileArt(it) {
    const pr = routeInfo(it).pr;
    if (!pr) return ico('route');
    const n = 64, a = Array.from({ length: n }, (_, i) => pr.ele[Math.round(i * (pr.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
    const s = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', '0 0 160 90'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M0 90 ' + a.map((e, i) => `L${(160 * i / (n - 1)).toFixed(1)} ${(80 - 62 * (e - lo) / k).toFixed(1)}`).join(' ') + ' L160 90Z');
    path.setAttribute('fill', '#ffd9a8');
    s.appendChild(path);
    return s;
  }
  const cleanName = (it) => (it.project ? it.name.replace(/ · (?:projet en cours|current project)$/, '') : it.name);

  /** Séance d'entraînement : son dessin à la place du profil, et la course écrite pour elle. */
  const Se = PYR.seance, seance = () => S.p.seance;
  const seanceArt = (w) => { const s = PYR.seanceVue.chart(w, { height: 562, label: false }); s.setAttribute('style', 'padding:8px 6px 0'); return s; };
  function panelSeance() {
    const s = seance(), w = s.w, st = Se.stats(w), cur = P.route(Object.assign({}, S.p));
    return {
      title: w.name, say: trad`${Se.fmt(st.s)}, charge ${Math.round(st.tss)}. ${w.note || ''}`, bg: 'heros',
      opts: [{ id: 'seance', name: trad('Cette séance'), say: PYR.scenario.story(PYR.scenario.write(w, { ftp: 250, mass: 82, seed: s.seed })).filter((e) => !['depart', 'retour', 'peloton', 'recup'].includes(e.eps[0])).map((e) => e.title.toLowerCase()).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3).join(', ').replace(/^./, (c) => c.toUpperCase()) || trad('Une sortie dans le peloton'), art: () => seanceArt(w), on: true, act: () => {} },
        { id: 'autre', name: trad('Autre scénario'), say: trad('Mêmes efforts, une autre course'), icon: 'route', act: () => set({ seance: Object.assign({}, s, { seed: 1 + Math.floor(Math.random() * 1e6) }) }) },
        { id: 'seances', name: trad('Choisir une autre séance'), say: trad('Bibliothèque, plan, éditeur'), icon: 'pedales', href: ROOT + 'Entrainer/index.html' },
        { head: trad('Rouler sans séance') }, { id: cur.id, name: cleanName(cur), say: routeInfo(cur).say, img: cur.demo ? IMG(routeView(cur)) : null, art: cur.demo ? null : () => profileArt(cur), on: false, act: () => set({ route: cur.id }) }],
    };
  }

  /* ---------- le choix du parcours (jouer-parcours.js) ---------- */

  const WT = PYR.worldTour;
  /** Bascule « Mes parcours » / « World Tour » (et les saisons) en tête de liste. */
  const segments = (list) => h('div', { class: 'segments', role: 'group' }, list.map(([name, on, act]) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: act }, name)));
  const sources = (on) => segments([[trad('Mes parcours'), !on, () => open('route', 'miens')], WT && WT.seasons().length ? ['World Tour', on === 'wt', () => open('route', 'wt')] : null, [trad('Vélodrome'), on === 'piste', () => open('route', 'piste')]].filter(Boolean));
  async function keepStage(it) {
    if (L.findByName(C.state.lib, 'route', it.name)) { D.toast(trad('Cette étape est déjà dans tes parcours.')); return; }
    const r = await C.store('route', it.name, it.data);
    D.toast(r.error ? trad`Étape gardée sur cet appareil. Dropbox : ${r.error}` : trad('Étape ajoutée à tes parcours.'), r.error ? 'error' : undefined);
  }

  const Par = PYR.jouerParcours({ S, h, svg: D.svg, ico, set, open: (a, b) => open(a, b), render: () => render(), segments, sources, profile: (it) => routeInfo(it).pr, info: routeInfo, sex: () => own(), fieldFor: (w) => fieldFor(w), view: routeView, clean: cleanName, keep: keepStage, fmt });

  function panelRoute() {
    if (seance()) return panelSeance();
    if (S.sub === 'piste' || (Pi.on() && !S.sub)) return Pi.panelEpreuve(() => [sources('piste')]);
    return Par.panel(!Pi.on());
  }

  /* ---------- coureur ---------- */

  const riderSay = PYR.athletes.say;
  /** Femmes ou hommes, dans le choix d'une équipe : le peloton regardé, au départ celui du coureur ou de l'équipe choisis. */
  const peloton = () => S.sexe || own();
  const sexes = () => segments([[trad('Femmes'), 'f'], [trad('Hommes'), 'm']].map(([t, x]) => [t, peloton() === x, () => { S.sexe = x; render(); }]));
  const team = () => (S.p.team.on ? TG.findTeam(S.p.team.team) : null);
  const riderName = (it) => (it ? cleanName(it) || trad('Toi') : trad('Toi'));
  const pickRider = (id) => set({ athlete: id, team: Object.assign({}, S.p.team, { on: false }) });

  function panelCoureur() {
    const t = team(), cur = P.athlete(S.p), k = Pi.on() ? Pi.rider() : null;
    if (S.sub === 'equipes') {
      return { title: trad('Choisis ton équipe'), say: peloton() === 'f' ? trad('Tu mènes huit coureuses, et tu passes de l’une à l’autre en course.') : trad('Tu mènes huit coureurs, et tu passes de l’un à l’autre en course.'), bg: 'peloton', back: true, extra: () => h('div', { class: 'rangs' }, sexes()), opts: TG.teams(peloton()).map((x) => ({
        id: x.id, name: x.name, say: x.riders.slice(0, 2).map((r) => r.name).join(', '), letters: x.id.slice(0, 3), color: x.color, on: !!t && t.id === x.id,
        act: () => { set({ team: crew(Object.assign({}, S.p.team, { on: true, team: x.id }, t && t.id === x.id ? {} : { riders: [], plans: {} }), !!t && isGrand()) }); } })) };
    }
    return { kind: 'athletes', bg: Pi.on() ? 'velodrome' : t ? 'peloton' : 'heros', pick: pickRider, say: t ? trad`${t.name} : tu mènes ${S.p.team.riders.length || 8} ${t.sex === 'f' ? trad('coureuses') : trad('coureurs')}.` : '',
      rows: PYR.athletes.rows({ lib: C.state.lib.athletes, project: C.current('athlete'), id: t ? null : k ? k.id : cur ? cur.id : '', piste: Pi.on() }),
      tool: Pi.on() ? null : { text: trad('Équipe entière'), on: !!t, act: () => open('coureur', 'equipes') } };
  }

  /* ---------- tenue et vélo ---------- */

  const Kit = PYR.gearKit, Ma = PYR.maillots, SHOWROOM = ROOT + 'VirtualRide3DRealiste/monde/vitrine.html?nu=1', STUDIO = '#4a5568';
  /** La vue 3D : frame, son cadre ; box, l'image de l'article choisi, à sa place tant qu'elle se prépare ; late, elle n'a pas encore monté le dernier choix. */
  const V3 = { frame: null, ready: false, sent: '', box: null, still: null, wait: null, timer: 0, late: 0 };
  const thumb = (cat, id, st) => PYR.gearArt.thumb(cat, id, { style: S.p.style, sex: team() ? team().sex : st.rider.sex });
  const setGear = (patch) => { set({ gear: Object.assign({}, S.p.gear, patch) }); };
  /** Couleurs du maillot : en équipe, celles de l'équipe ; un coureur du World Tour porte le maillot de la sienne, sauf autre choix. */
  function colors(kind) {
    const g = S.p.gear, own = kind === 'jersey' && !team() ? P.teamColor(S.p) : '';
    const worn = kind === 'jersey' && !team() ? Ma.find(P.maillot(S.p)) : null;      // le maillot d'équipe porté, en tête de liste
    const list = kind === 'jersey' ? Kit.JERSEYS : Kit.PAINTS, now = worn ? '' : (g[kind] || own || list[0][0]).toLowerCase(), first = own || list[0][0];
    return (worn ? [{ id: 'porte', name: worn.name, say: worn.years, img: Ma.image(worn.code), on: true, act: () => { S.part = 'equipes'; render(); } }] : [])
      .concat((own ? [[own, trad('Son équipe')]] : []).concat(list).map(([hex, name], i) => ({ id: `${kind}-${i}`, name, say: '', color: hex, on: hex === now, act: () => setGear(Object.assign({ [kind]: hex === first ? '' : hex }, kind === 'jersey' ? { maillot: '' } : {})) })));
  }
  /** Maillots d'équipe, d'aujourd'hui et d'hier (engine/maillots.js) : en toucher un le met, le toucher encore l'enlève. */
  function maillots() {
    const worn = P.maillot(S.p), row = (x) => ({ id: 'm-' + x.code, name: x.name, say: x.years, img: Ma.image(x.code), on: x.code === worn, act: () => setGear({ maillot: x.code === worn ? '' : x.code }) });
    return [{ head: trad('Équipes d’aujourd’hui') }].concat(Ma.list(false).map(row), [{ head: trad('Équipes d’hier') }], Ma.list(true).map(row));
  }
  /** Les vélos ou les tenues rangés dans Pace Your Ride. En choisir un repart de lui, sans les articles changés ici. */
  function fromLibrary(kind) {
    const g = S.p.gear, cur = g[kind] === 'none' ? 'none' : C.pickId(kind, g[kind]), clean = { items: Kit.without(g.items, kind) };
    return C.items(kind).map((it) => { const s = L.summary(kind, it.data); return { id: it.id, name: cleanName(it), say: (s && s.title) || '', on: cur === it.id, act: () => setGear(Object.assign({ [kind]: it.id }, clean)) }; })
      .concat([{ id: 'none', name: kind === 'bike' ? trad('Vélo de base') : trad('Tenue de base'), say: trad('Les réglages par défaut du jeu'), on: cur === 'none', act: () => setGear(Object.assign({ [kind]: 'none' }, clean)) }]);
  }
  /** Les rubriques de « Tenue » ou de « Vélo » : la couleur, les parties du matériel, et la bibliothèque quand elle en a. */
  function gearTabs(of) {
    const kind = of === 'velo' ? 'bike' : 'outfit', parts = Kit.PARTS.filter((x) => x.of === of).map((x) => ({ id: x.id, label: x.id === 'clothing' ? trad('Coupe') : x.label, part: x }));
    if (of === 'tenue') parts.sort((a, b) => (a.id === 'clothing' ? -1 : b.id === 'clothing' ? 1 : a.id === 'position' ? 1 : b.id === 'position' ? -1 : 0));
    return [{ id: 'couleur', label: trad('Couleur') }].concat(of === 'tenue' ? [{ id: 'equipes', label: trad('Équipes') }] : [], parts, C.items(kind).length ? [{ id: 'biblio', label: of === 'velo' ? trad('Mes vélos') : trad('Mes tenues') }] : []);
  }
  const gearName = (st, id) => { const o = Kit.options(Kit.PARTS.find((x) => x.id === id)).find((x) => Kit.isOn(st, x)); return o ? o.name : trad('Réglage à toi'); };
  function panelMateriel() {
    if (Pi.on()) return Pi.panelMateriel();
    const of = S.sub === 'velo' ? 'velo' : 'tenue', tabs = gearTabs(of), tab = tabs.find((t) => t.id === S.part) || tabs[0], st = P.kit(S.p), t = team();
    const teams = tab.id === 'equipes', locked = (tab.id === 'couleur' || teams) && of === 'tenue' && t;
    const opts = locked ? [] : teams ? maillots() : tab.id === 'couleur' ? colors(of === 'velo' ? 'paint' : 'jersey') : tab.id === 'biblio' ? fromLibrary(of === 'velo' ? 'bike' : 'outfit')
      : Kit.options(tab.part).map((o) => ({ id: `${o.cat}-${o.id}`, name: o.name, say: [o.desc, o.mass ? `${trad.virgule(o.mass)} kg` : ''].filter(Boolean).join(' '), img: thumb(o.cat, o.id, st), on: Kit.isOn(st, o), act: () => setGear({ items: Kit.withItem(S.p.gear.items, o) }) }));
    return { title: trad('Ta tenue et ton vélo'), say: trad`${gearName(st, 'clothing')}, ${gearName(st, 'frame')}. Le matériel change ta masse, ton aérodynamisme et ton roulement.`, bg: 'heros', opts, kind: tab.id === 'couleur' ? 'teintes' : teams ? 'articles maillots' : tab.part ? 'articles' : 'sobre',
      empty: locked ? trad`En équipe, tes coureurs portent le maillot de ${t.name}. Tu peux choisir la coupe, le casque et le reste.` : '',
      extra: () => h('div', { class: 'rangs' }, segments([[trad('Tenue'), of === 'tenue', () => open('materiel', 'tenue')], [trad('Vélo'), of === 'velo', () => open('materiel', 'velo')]]),
        h('div', { class: 'puces', role: 'group', 'aria-label': trad('Partie à changer') }, tabs.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === tab), onclick: () => { S.part = x.id; render(); } }, x.label)))) };
  }

  /** Ce que montre l'image d'attente : l'article choisi dans la rubrique ouverte ; pour les couleurs, le cycliste ou le vélo, en gris (sa couleur viendra avec la 3D). */
  function still() {
    if (Pi.on()) return { src: PYR.gearArt.thumb('piste', 'tenue', { style: S.p.style, sex: P.pisteSex(S.p) }), gris: true };
    const st = P.kit(S.p), of = S.sub === 'velo' ? 'velo' : 'tenue', tab = gearTabs(of).find((x) => x.id === S.part), part = (tab && tab.part) || Kit.PARTS.find((x) => x.id === (of === 'velo' ? 'frame' : 'position'));
    const o = Kit.options(part).find((x) => Kit.isOn(st, x)) || Kit.options(part)[0];
    return { src: thumb(o.cat, o.id, st), gris: !(tab && tab.part) };
  }
  /** Le petit vélo tourne quand la 3D n'a pas encore monté le dernier choix (pas pour un simple instant). */
  function lateness(on) {
    clearTimeout(V3.late);
    if (V3.wait) V3.wait.classList.remove('vu');
    if (on) V3.late = setTimeout(() => { if (V3.wait) V3.wait.classList.add('vu'); }, 350);
  }
  function closeShowroom() {
    clearTimeout(V3.timer); clearTimeout(V3.late);
    for (const el of [V3.frame, V3.box, V3.wait]) if (el) el.remove();
    Object.assign(V3, { frame: null, ready: false, sent: '', box: null, still: null, wait: null, timer: 0 });
    document.body.classList.remove('vitrine-prete');
  }

  /**
   * Le cycliste en 3D, équipé comme il roulera, derrière ce choix seulement : quitter ce choix ou partir libère la carte graphique. Les images des articles
   * passent d'abord : le cadre de la 3D, qui partage le fil de cette page, ne s'ouvre qu'une fois l'écran dessiné.
   */
  function showroom() {
    const on = S.tab === 'materiel' && !S.frame;
    document.body.classList.toggle('vitrine', on);
    if (!on) { if (V3.box) closeShowroom(); return; }
    if (!V3.box) {
      V3.still = h('img', { alt: '', decoding: 'async' });
      V3.box = h('div', { class: 'apercu' }, V3.still);
      V3.wait = h('div', { class: 'patience', role: 'status', 'aria-label': trad('La vue 3D se prépare') }, PYR.velo());
      $('#fond').append(V3.box); $('#fond').after(V3.wait);
      lateness(true);
      V3.timer = setTimeout(() => {
        V3.frame = h('iframe', { src: `${SHOWROOM}&style=${S.p.style}`, title: trad('Ton coureur et son vélo en 3D : glisse pour tourner autour'), tabindex: '-1' });
        V3.box.after(V3.frame);
      }, 250);
    }
    if (!document.body.classList.contains('vitrine-prete')) { const s = still(); if (V3.still.getAttribute('src') !== s.src) V3.still.src = s.src; V3.still.classList.toggle('gris', s.gris); }
    if (!V3.ready) return;
    const st = P.kit(S.p), t = team(), tall = innerWidth <= 700 && innerHeight > 520;
    // le visage du coureur choisi (ou du premier de l'équipe) : la vitrine le reconnaît à son nom
    const first = t && C.find('athlete', S.p.team.riders[0] || TG.defaultSelection(t.id)[0]), who = first && first.name ? first.name : st.rider.name || '';
    const msg = { pyr3d: 1, type: 'gear', name: String(who), gear: PYR.gearArt.gear3d({ rider: Object.assign({}, st.rider, t ? { sex: t.sex } : {}), bike: st.bike, picks: st.shop }), color: t ? t.color : P.jersey(S.p) || Kit.JERSEYS[0][0], bikeColor: S.p.gear.paint, kit: t ? '' : P.maillot(S.p), bg: STUDIO, dark: true,
      shift: tall ? [0, 0.32] : innerHeight <= 520 ? [0.22, 0.09] : [0.2, 0.05], dist: tall ? 10 : 4.3 };
    if (Pi.on()) { const me = P.pisteMe(S.p); Object.assign(msg, { name: me.name, gear: P.pisteGear(S.p), color: me.color, bikeColor: '', kit: me.maillot || '' }); }
    const key = JSON.stringify(msg);
    if (key !== V3.sent) { V3.sent = key; lateness(true); V3.frame.contentWindow.postMessage(msg, '*'); }
  }
  function onShowroom(e) {
    const m = e.data;
    if (!m || m.pyr3d !== 1 || !V3.frame || e.source !== V3.frame.contentWindow) return;
    if (m.type === 'hello') { V3.ready = true; V3.sent = ''; showroom(); }
    else if (m.type === 'status' && m.state === 'ready') { document.body.classList.add('vitrine-prete'); lateness(false); }
    else if (m.type === 'status' && m.state === 'error') {      // sans 3D, les images restent et suivent les choix
      V3.frame.remove(); V3.frame = null; V3.ready = false; lateness(false);
      document.body.classList.remove('vitrine-prete'); showroom();
    }
  }

  /* ---------- le parcours en maquette ---------- */

  /** view : la maquette (Commun/js/ui/route-relief.js) ; box, son cadre dans le fond ; no : pas de WebGL, la photo du parcours reste. */
  const M3 = { view: null, box: null, timer: 0, no: false, more: null };
  function closeRelief() {
    clearTimeout(M3.timer);
    if (M3.view) M3.view.destroy();
    if (M3.box) M3.box.remove();
    Object.assign(M3, { view: null, box: null, timer: 0 });
    document.body.classList.remove('maquette', 'maquette-prete');
  }
  /** La place libre : au-dessus de la liste sur un téléphone debout (le vide laissé dans #choix), à sa droite sinon. */
  function freeRoom() {
    const v = $('#choix .place'), r = v && v.getBoundingClientRect();
    if (r && r.height) return { x: r.left, y: r.top, w: r.width, h: r.height };
    const x = $('#choix').getBoundingClientRect().right + 8, y = $('.haut').getBoundingClientRect().bottom, g = $('#go').getBoundingClientRect(), low = g.width && g.right > x ? g.top : innerHeight - 8;
    return { x, y, w: innerWidth - x - 8, h: low - y - 8 };
  }
  /** Le parcours choisi en 3D, tant que ce choix est ouvert ; la liste s'affiche d'abord, le terrain se calcule après. */
  function relief() {
    const it = (S.tab === 'route' || S.tab === 'partie') && !S.frame && !M3.no && !Pi.on() && S.sub !== 'piste' && !seance() ? P.route(S.p) : null, { it: all, from } = it ? Par.whole(it) : {}, pr = it && C.profileOf(all);
    if (!pr) { if (M3.box) closeRelief(); return; }
    document.body.classList.add('maquette');
    if (!M3.box) { M3.box = h('div', { class: 'relief' }, h('div', { class: 'legende' }, h('span', { class: 'gris' }, h('u'), trad('non couru')), h('span', null, trad('Pente')), [[-0.05, trad('descente')], [0, trad('0 à 3 %')], [0.05, trad('3 à 6 %')], [0.08, trad('6 à 9 %')], [0.1, trad('9 à 12 %')], [0.15, trad('plus')]].map(([g, t]) => h('span', null, h('u', { style: { background: `rgb(${PYR.routeThumb.gradeColor(g).map((c) => Math.round(255 * c)).join(',')})` } }), t)))); $('#fond').append(M3.box); }
    M3.box.classList.toggle('coupee', from > 0);
    clearTimeout(M3.timer);
    M3.timer = setTimeout(async () => {
      const box = M3.box;
      if (!M3.view) {
        const v = await PYR.routeRelief.mount(box, { region: freeRoom, most: () => (innerWidth < 900 ? 4 : 7), lost: () => { M3.no = true; closeRelief(); } });
        if (M3.box !== box || M3.view) { if (v) v.destroy(); if (M3.box) relief(); return; }
        if (!v) { M3.no = true; closeRelief(); return; }
        M3.view = v;
      }
      if (await M3.view.show(`${all.id}|${all.savedAt || 0}|${pr.n}`, pr, Object.assign({ fiction: !!(all.demo || all.data.route.fiction), from }, PYR.routeRelief.passages(all)))) { M3.view.state.dirty = true; document.body.classList.add('maquette-prete'); box.classList.toggle('vrai', M3.view.real); }
    }, 60);
  }

  /* ---------- adversaires ---------- */

  /** Peloton couru : femmes, hommes ou mixte ; sans choix, celui du coureur ou de l'équipe. Hors World Tour, les adversaires ressemblent au coureur. */
  const own = () => (team() ? team().sex : ((P.athlete(S.p) || { data: {} }).data.rider || {}).sex === 'f' ? 'f' : 'm');
  const isPro = () => !!team() || (S.p.bots > 0 && /^worldtour/.test(S.p.level));
  const versus = () => (isPro() ? PYR.pros.fieldOf(S.p.field, own()) : own());
  const FIELDS = [[trad('Femmes'), 'f'], [trad('Hommes'), 'm'], [trad('Mixte'), 'x']];
  /** Change de peloton ; celui du coureur redevient « sans choix », pour le suivre s'il change. */
  const setField = (x) => { const f = x === own() ? '' : x; set(Object.assign({ field: f }, team() ? { team: crew(Object.assign({}, S.p.team, { field: f }), S.p.team.size === TG.MAX_SIZE) } : {})); };
  /** Peloton de l'épreuve World Tour choisie : des femmes pour une épreuve féminine, celui du coureur en la quittant. Une équipe ou un peloton mixte ne change pas. */
  const fieldFor = (w) => (team() || S.p.field === 'x' ? {} : w ? { field: own() === 'f' ? '' : 'f' } : S.p.field === 'f' && ((WT.lookup((P.route(S.p).wt || {}).key) || {}).race || {}).f ? { field: '' } : {});
  /** Équipe et adversaires ; grand : autant d'équipes que le peloton en compte (vingt au plus), toutes à neuf, la sienne comprise ; sinon huit au plus. */
  function crew(t, grand, opp) {
    const field = PYR.pros.fieldOf(t.field, PYR.pros.teamSex(t.team)), n = TG.normalize(t).riders.length;
    return TG.normalize(Object.assign({}, t, { size: grand ? TG.MAX_SIZE : 8, opp: grand ? TG.maxOpp(field, t.team) : opp === undefined ? t.opp : opp, riders: grand ? TG.lineup(t, TG.MAX_OWN) : n > 8 ? TG.lineup(t, 8) : t.riders }));
  }
  /** Le plus grand départ de ce peloton : « 20 équipes de 9, 180 au départ ». */
  function grandSay() {
    const f = versus(), n = team() ? TG.maxOpp(f, S.p.team.team) + 1 : Math.min(TG.MAX_TEAMS, TG.teams(f === 'x' ? undefined : f).length);
    return trad`${n} équipes de ${TG.MAX_SIZE}, ${n * TG.MAX_SIZE} au départ`;
  }
  const FEM = [[/coureurs/g, 'coureuses'], [/Seul avec/, trad('Seule avec')], [/professionnels tirés/, trad('professionnelles tirées')], [/les meilleurs\b/, trad('les meilleures')]];
  /** Une phrase, au féminin quand la partie se joue avec une coureuse. */
  const fem = (t) => (versus() === 'f' ? FEM.reduce((x, [a, b]) => x.replace(a, b), t) : t);
  const RIVALS = [
    { bots: 0, level: null, name: trad('Personne'), say: trad('Seul avec le paysage'), img: 'heros' },
    { bots: 5, level: 'equal', name: trad('Une échappée'), say: trad('5 coureurs de ton niveau'), img: 'marmottes' },
    { bots: 40, level: 'equal', name: trad('Un peloton'), say: trad('40 coureurs de ton niveau'), img: 'peloton' },
    { bots: 40, level: 'stronger', name: trad('Un peloton costaud'), say: trad('40 coureurs plus forts que toi'), img: 'peloton' },
    { bots: 60, level: 'worldtour', name: trad('Le peloton du World Tour'), say: trad('60 professionnels tirés au hasard'), img: 'peloton' },
    { bots: 89, level: 'worldtour-top', name: trad('Les stars du World Tour'), say: trad('89 coureurs, les meilleurs'), img: 'col' },
    { bots: P.MAX_BOTS, level: 'worldtour-teams', name: trad('Le grand départ'), say: '', img: 'peloton' },
  ];
  const TEAM_RIVALS = [[0, trad('Aucune autre équipe'), trad('Ton équipe, seule sur la route'), 'heros'], [3, trad('Trois équipes'), trad('Une petite course'), 'marmottes'], [9, trad('Neuf équipes'), trad('Un vrai peloton'), 'peloton'], [12, trad('Douze équipes'), trad('La grande bagarre'), 'col']];
  const rivalSay = (r) => (r.level === 'worldtour-teams' ? grandSay() : fem(r.say));
  const isGrand = () => S.p.team.size === TG.MAX_SIZE && S.p.team.opp === TG.maxOpp(versus(), S.p.team.team);
  function rivals() {
    if (team()) { if (isGrand()) return { name: trad('Le grand départ'), say: grandSay(), img: 'peloton' }; const o = S.p.team.opp, r = TEAM_RIVALS.find((x) => x[0] === o); return { name: r ? r[1] : trad`${o} équipes`, say: r ? r[2] : trad('Réglé dans les détails'), img: r ? r[3] : 'peloton' }; }
    const r = RIVALS.find((x) => x.bots === S.p.bots && (x.level === null || x.level === S.p.level));
    return r || { custom: true, name: `${S.p.bots} ${versus() === 'f' ? trad('coureuse') : trad('coureur')}${S.p.bots > 1 ? 's' : ''}`, say: LEVEL[S.p.level], img: 'peloton' };
  }
  function panelRivaux() {
    if (Pi.on()) return Pi.panelRivaux();
    const now = rivals(), t = team();
    const opts = t
      ? TEAM_RIVALS.map(([n, name, say, img]) => ({ id: 't' + n, name, say, img: IMG(img), on: S.p.team.opp === n && !isGrand(), act: () => set({ team: crew(S.p.team, false, n) }) })).concat({ id: 'grand', name: trad('Le grand départ'), say: grandSay(), img: IMG('peloton'), on: isGrand(), act: () => set({ team: crew(S.p.team, true) }) })
      : (now.custom ? [now] : []).concat(RIVALS).map((r) => ({ id: `${r.bots}-${r.level}`, name: r.name, say: rivalSay(r), img: IMG(r.img), on: r === now, act: () => set(r.custom ? {} : { bots: r.bots, level: r.level || S.p.level }) }));
    return { title: trad('Choisis tes adversaires'), say: `${now.name}. ${((s) => s.charAt(0).toUpperCase() + s.slice(1))(t ? now.say : rivalSay(now))}.`, bg: 'peloton', opts,
      extra: isPro() ? () => h('div', { class: 'rangs' }, segments(FIELDS.map(([label, x]) => [label, versus() === x, () => setField(x)]))) : null };
  }

  /* ---------- contrôles ---------- */

  const SENSOR = { on: trad('Relié'), connecting: trad('Connexion…'), reconnecting: trad('Connexion perdue, nouvel essai…'), lost: trad('Connexion perdue') };
  function onPower(v) { if (v && Number.isFinite(v.w)) { S.w = Math.round(v.w); const el = $('#watts'); if (el) el.textContent = `${S.w} W`; } }
  function onPowerState() { if (!S.frame) render(); }
  /** Relie le home trainer (la liste du navigateur s'ouvre) ; vrai s'il l'est. */
  async function link(mode) {
    S.help = '';
    try {
      await (mode === 'again' ? power().reconnect(onPower, onPowerState) : power().connect(mode || 'service', onPower, onPowerState));
      return true;
    } catch (e) {
      S.help = !power().supported ? trad('Ce navigateur n’a pas le Bluetooth. Essaie Chrome sur Android ou ordinateur, ou Bluefy sur iPhone.')
        : /cancel|annul|User/i.test(e.message || '') ? trad('Aucun appareil choisi. Fais tourner les pédales pour réveiller le home trainer, puis réessaie.') : e.message || String(e);
      return false;
    }
  }
  /* le capteur cardio, à côté du home trainer : la course montre alors la fréquence mesurée */
  const cardio = () => PYR.sensors.hr;
  function onHr() { const el = $('#bpm'), p = PYR.sensors.pulse(); if (el) el.textContent = p && p.bpm ? `${p.bpm} bpm` : '– bpm'; }
  function onHrState() { if (!S.frame) render(); }
  async function linkHr(mode) {
    S.helpHr = '';
    try { await (mode === 'again' ? cardio().reconnect(onHr, onHrState) : cardio().connect(mode, onHr, onHrState)); } catch (e) {
      S.helpHr = !cardio().supported ? trad('Ce navigateur n’a pas le Bluetooth.') : /cancel|annul|User/i.test(e.message || '') ? trad('Aucun capteur choisi. Mets ta ceinture, ou active la diffusion cardio de ta montre, puis réessaie.') : e.message || String(e);
    }
    onHrState();
  }
  function cardioBox() {
    const st = cardio().state, on = st === 'on', known = cardio().canReconnect && cardio().known, p = PYR.sensors.pulse(), idle = st === 'off' || st === 'lost';
    return h('section', { class: 'relier', 'aria-label': trad('Capteur cardio') },
      on ? h('p', { class: 'watts', id: 'bpm' }, p && p.bpm ? `${p.bpm} bpm` : '– bpm') : null,
      h('p', { role: 'status' }, on ? trad`Relié : ${cardio().name || trad('capteur cardio')}. Ta fréquence cardiaque s’affiche pendant la course.` : S.helpHr || SENSOR[st] || trad('Capteur cardio (facultatif) : une ceinture, ou une montre qui diffuse ta fréquence cardiaque.')),
      h('div', { class: 'btns' }, !idle ? h('button', { type: 'button', class: 'second', onclick: () => { S.sansCardio = true; cardio().disconnect(); render(); } }, on ? trad('Détacher') : trad('Annuler'))
        : [h('button', { type: 'button', onclick: () => { S.sansCardio = false; linkHr('service'); } }, trad('Relier le cardio')), known ? h('button', { type: 'button', class: 'second', onclick: () => { S.sansCardio = false; linkHr('again'); } }, trad`Reprendre ${known.name || trad('le dernier')}`) : null,
          h('button', { type: 'button', class: 'second', onclick: () => { S.sansCardio = false; linkHr('any'); } }, trad('Voir tous les appareils'))]));
  }
  const relink = (mode) => link(mode).then(render);
  function trainerBox() {
    const st = power().state, on = st === 'on', known = power().canReconnect && power().known;
    return h('section', { class: 'relier', 'aria-label': trad('Home trainer') },
      on ? h('p', { class: 'watts', id: 'watts' }, S.w === null ? '0 W' : `${S.w} W`) : null,
      h('p', { role: 'status' }, on ? trad`${power().name || trad('Home trainer')} relié. Pédale : tes watts s’affichent ici.` : S.help || SENSOR[st] || trad('Allume ton home trainer et donne quelques tours de pédale.')),
      h('div', { class: 'btns' }, on ? h('button', { type: 'button', class: 'second', onclick: () => { power().disconnect(); S.w = null; render(); } }, trad('Détacher'))
        : [h('button', { type: 'button', onclick: () => relink() }, trad('Relier')), known ? h('button', { type: 'button', class: 'second', onclick: () => relink('again') }, trad`Reprendre ${known.name || trad('le dernier')}`) : null,
          h('button', { type: 'button', class: 'second', onclick: () => relink('any') }, trad('Voir tous les appareils'))]));
  }
  function panelPedales() {
    const t = S.p.source === 'trainer';
    return { title: trad('Comment roules-tu ?'), bg: 'heros', say: t ? trad('Tes vrais watts font avancer ton coureur.') : seance() ? trad('Sans home trainer, ton coureur suit la séance tout seul : pour la regarder ou l’essayer.') : trad('Tu doses l’effort à l’écran, au clavier ou à la manette.'),
      opts: (t ? [{ box: trainerBox }, { box: cardioBox }] : []).concat([{ id: 'trainer', name: trad('Home trainer'), say: seance() && seance().erg ? trad('La séance règle la résistance') : Pi.on() ? trad('L’air et l’abri règlent la résistance') : trad('La pente règle la résistance'), img: IMG('heros'), on: t, act: () => set({ source: 'trainer' }) },
        { id: 'avatar', name: trad('Écran et boutons'), say: seance() ? trad('La séance se roule toute seule') : trad('Tu doses la puissance au pouce'), img: IMG('marmottes'), on: !t, act: () => set({ source: 'avatar' }) }],
        t && seance() ? [{ head: trad('Résistance pendant la séance') }, { id: 'erg', name: trad('Puissance imposée'), say: trad('Le home trainer te met à la cible (mode ERG)'), icon: 'pedales', on: seance().erg, act: () => set({ seance: Object.assign({}, seance(), { erg: true }) }) },
          { id: 'pente', name: trad('Pente réelle'), say: trad('À toi de tenir la cible, avec tes vitesses'), icon: 'route', on: !seance().erg, act: () => set({ seance: Object.assign({}, seance(), { erg: false }) }) }] : []) };
  }

  /* ---------- réglages : tout le reste, à un geste ---------- */

  /** La vue « Partie » des réglages ; les autres sont dans reglages-vue.js. */
  function partieLinks() {
    const page = `${ROOT}${P.game(S.p).dir}/index.html`;
    return [
      Pi.on() ? null : { id: 'details', name: trad('Météo, départ et règles'), say: trad('Temps, décompte, alimentation, aides'), icon: 'reglage', href: page },
      team() ? { id: 'effectif', name: trad('Effectif et rôles'), say: trad('Qui part, et qui roule pour qui'), icon: 'rivaux', href: page + '#gs-team-sec' } : null,
      { id: 'creer', name: trad('Créer une course en direct'), say: trad('Tes amis te rejoignent avec un lien'), icon: 'direct', act: () => go({ do: 'live-create' }) },
      { id: 'joindre', name: trad('Rejoindre une course en direct'), say: trad('Avec le lien ou le code reçu'), icon: 'direct', act: () => go({ do: 'live-join' }) },
      { id: 'accueil', name: trad('Menu principal de Wattlas'), say: trad('Jouer, S’entraîner, Éditeur, Pace Your Ride'), icon: 'maison', href: ROOT + 'index.html' }].filter(Boolean);
  }
  const Re = PYR.jouerReglages({ S, h, set, open: (a, b) => open(a, b), render: () => render(), segments, partie: partieLinks, bg: () => (Pi.on() ? 'velodrome' : routeView(P.route(S.p))) });

  const PANELS = { route: panelRoute, coureur: panelCoureur, materiel: panelMateriel, rivaux: panelRivaux, pedales: panelPedales, reglages: () => Re.panel() };

  /* ---------- affichage ---------- */

  const isStage = (cur) => cur.wt && WT && WT.lookup(cur.wt.key);
  /** Ce qui est choisi, étape par étape : { id, label, name, say, todo } et de quoi faire sa vignette. */
  const STEP = {
    route() {
      if (Pi.on()) return { label: trad('Vélodrome'), name: Pi.title(), say: Pi.say(), art: Pi.art };
      if (seance()) { const st = Se.stats(seance().w); return { label: trad('Séance'), name: seance().w.name, say: trad`${Se.fmt(st.s)}, charge ${Math.round(st.tss)}`, art: () => seanceArt(seance().w) }; }
      const cur = P.route(S.p), at = isStage(cur), say = at && !cur.wt.final ? WT.size(at.stage) : routeInfo(cur).say;
      return { label: trad('Parcours'), name: cur.wt ? cur.name.replace(/ ?: .*?(, \d+ derniers km|, last \d+ km)?$/, '$1') : cleanName(cur), say: at && at.stage.n !== null && at.stage.v ? `${at.stage.v}, ${say}` : say, art: () => Par.art(cur) };
    },
    coureur() {
      const t = team(), k = Pi.on() ? Pi.rider() : null, a = P.athlete(S.p);
      if (t) return { label: trad('Équipe'), name: t.name, say: trad`Tu mènes ${S.p.team.riders.length || 8} ${t.sex === 'f' ? trad('coureuses') : trad('coureurs')}`, letters: t.id.slice(0, 3), color: t.color, face: true };
      if (k) return Object.assign({ label: trad('Coureur') }, Pi.row(k), { face: true });
      const own = !a || !a.pro, name = riderName(a);
      return { label: trad('Coureur'), name, say: a ? riderSay(a) : trad('72 kg, 250 W au seuil'), letters: a ? initials(name) : trad('Toi'), face: true, photoSrc: own && a && a.data.rider ? a.data.rider.avatar : '', photo: own ? '' : a.name, color: own ? '' : PYR.pros.TEAM_COLORS[a.pro.team] };
    },
    materiel() {
      if (Pi.on()) return { label: trad('Couleurs'), name: Pi.rider() ? PYR.pistards.nation(Pi.rider().pro.nat) : trad('Tenue de piste'), say: trad('Pignon fixe, roues pleines, pas de freins'), img: PYR.gearArt.thumb('piste', 'tenue', { style: S.p.style, sex: P.pisteSex(S.p) }), clair: true };
      const st = P.kit(S.p), pick = (id) => { const o = Kit.options(Kit.PARTS.find((x) => x.id === id)); return o.find((x) => Kit.isOn(st, x)) || null; }, on = pick('frame') || Kit.options(Kit.PARTS.find((x) => x.id === 'frame'))[0], hat = pick('helmet');
      return { label: trad('Tenue et vélo'), name: gearName(st, 'frame'), say: gearName(st, 'clothing') + (hat ? trad`, casque ${hat.name.replace(/^Casque | helmet$/, '').toLowerCase()}` : ''), img: thumb(on.cat, on.id, st), clair: true };
    },
    rivaux() {
      if (Pi.on()) return Object.assign({ label: trad('Adversaires'), img: IMG('velodrome') }, Pi.rivals());
      const r = rivals(); return { label: trad('Adversaires'), name: r.name, say: rivalSay(r), img: IMG(r.img) };
    },
    pedales() {
      if (S.p.source !== 'trainer') return { label: trad('Contrôles'), name: trad('Écran et boutons'), say: seance() ? trad('La séance se roule toute seule') : trad('À l’écran, au clavier ou à la manette'), img: IMG('marmottes') };
      const on = power().state === 'on', hr = cardio().state === 'on';
      return { label: trad('Contrôles'), name: trad('Home trainer'), say: (on ? trad`${power().name || trad('Home trainer')} relié` : trad('À relier, ici ou au départ')) + (hr ? trad(', cardio relié') : ''), img: IMG('heros'), todo: !on };
    },
  };
  const Res = PYR.fil({ h, open: (k) => open(k), vignette, steps: () => STEPS.map((k) => Object.assign(STEP[k](), { id: k })) });

  function background(name) {
    if (S.bgKey === name) return;
    S.bgKey = name;
    const layers = $$('#fond i'), next = layers[S.bg = 1 - S.bg], img = new Image(), key = name;
    img.onload = () => { if (S.bgKey !== key) return; next.style.backgroundImage = `url("${img.src}")`; next.classList.add('vu'); layers[1 - S.bg].classList.remove('vu'); };
    img.src = IMG(name);
  }

  /** L'image d'un choix : un dessin, une photo, les lettres d'un coureur ou une vue du monde. */
  function vignette(o) {
    const im = h('span', { class: 'im' + (o.photo || o.photoSrc || o.face ? ' visage' : '') + (o.clair ? ' clair' : ''), 'aria-hidden': 'true' }, o.icon ? ico(o.icon) : o.art ? o.art() : o.photoSrc ? null : o.letters && !o.img ? o.letters : null);
    if (o.img || o.photoSrc) im.style.backgroundImage = `url("${o.img || o.photoSrc}")`;
    if (o.color) im.style.backgroundColor = o.color;
    if (o.photo) PYR.watchPhoto(im, o.photo);
    return im;
  }

  function option(o) {
    if (o.head) return h('h2', null, o.head);
    if (o.box) return o.box();
    if (o.reg) return Re.row(o.reg);
    if (o.links) return h('p', { class: 'source' }, o.links.map(([t, u]) => (u ? h('a', { href: u, target: '_blank', rel: 'noopener' }, t) : t)));
    const im = vignette(o);
    const text = h('span', null, h('b', null, o.name), o.say ? h('small', null, o.say) : null);
    if (o.href) return h('a', { href: o.href, 'data-o': o.id }, im, text);
    const b = h('button', { type: 'button', 'data-o': o.id, onclick: () => { if (!o.off) o.act(); } }, im, text);
    if (o.on !== undefined) b.setAttribute('aria-pressed', String(!!o.on));
    if (o.off) b.setAttribute('aria-disabled', 'true');
    return b;
  }

  /** Le cadre d'une page : « Ta course » a la marque, l'engrenage, la sortie et le départ ; les autres, un retour (d'un seul cran) et « Valider ». */
  function chrome(v) {
    const home = S.tab === 'partie', b = $('#retour');
    document.body.classList.toggle('resume', home); document.body.classList.toggle('page', !home);
    $('.haut .marque').hidden = $('.haut > div').hidden = $('#go').hidden = !home; $('#valider').hidden = b.hidden = home;
    if (!home) { D.clear(b); b.append(ico('retour'), v.back === true ? trad('Coureur') : v.back ? v.back[0] : trad('Ta course')); }
  }
  function renderResume() {
    const box = $('#choix'), k = S.from || (document.activeElement && document.activeElement.dataset.k); S.from = '';
    S.car = null; S.vu = ''; S.q = '';
    D.clear(box); box.dataset.vue = 'partie'; box.classList.remove('aide', 'large', 'parcours');
    chrome({});
    box.append(h('div', { class: 'place' }), h('h1', null, trad('Ta course')), Res.list());
    background(Pi.on() ? 'velodrome' : seance() ? 'heros' : routeView(P.route(S.p)));
    showroom(); relief();
    const b = k && $(`.pas[data-k="${k}"]`); if (b) b.focus({ preventScroll: true });
  }

  /** Le choix du coureur est dessiné par athletes.js ; le fond et le retour restent ceux du jeu. */
  function renderAthletes(v) {
    const box = $('#choix');
    S.car = Ath; S.vu = ''; S.q = ''; box.classList.remove('aide', 'parcours');
    chrome(v); Ath.draw(box, v);
    background(v.bg); showroom(); relief();
  }
  function render() {
    if (S.tab === 'partie') { renderResume(); return; }
    const v = PANELS[S.tab]();
    if (v.kind === 'athletes') { renderAthletes(v); return; }
    const box = $('#choix'), act = document.activeElement, keep = act && act.dataset ? act.dataset.o : undefined, list = $('.op', box), rail = $('.puces', box), railX = rail ? rail.scrollLeft : 0, vue = S.tab + '/' + (v.vue || S.sub), same = list && box.dataset.vue === vue, top = same ? list.scrollTop : -1, left = same ? list.scrollLeft : -1, bande = v.kind === 'bande', into = bande ? h('div', { class: 'infos' }) : box;
    // le parcours : ses réglages à gauche, la maquette à droite, les cartes en bande dessous
    S.car = bande ? Par : null;
    D.clear(box);
    box.dataset.vue = vue;
    box.classList.toggle('aide', !!v.help);
    if (bande) { if (v.rangs) into.append(h('div', { class: 'rangs' }, v.rangs())); box.append(into, h('div', { class: 'place' })); }
    chrome(v);
    into.append(h('h1', null, v.title), h('p', null, v.say));
    const extra = v.extra && v.extra(); if (extra) into.append(extra);
    box.classList.toggle('large', bande); box.classList.toggle('parcours', bande);
    const op = h('div', { class: 'op' + (bande ? ' carrousel' : '') + (v.kind ? ' ' + v.kind : '') });
    const fill = () => { const q = plain(S.q), who = v.test ? v.opts.filter(v.test) : v.opts, c = $('.cherche', box); D.clear(op); if (v.count && c) c.placeholder = trad`Chercher (${who.filter((o) => o.fiche).length})`; const l = (v.order ? v.order(who) : who).filter((o) => (q ? !o.head && !o.links && plain(o.name + ' ' + o.say + ' ' + (o.find || '')).includes(q) : !o.hidden)); for (const o of l) op.append(o.carte ? Par.card(o) : option(o)); if (!l.length && v.none) op.append(h('div', { class: 'rien' }, v.none())); else if (!l.length) op.append(h('p', null, v.empty || trad('Rien à ce nom.'))); };
    if (v.search) (bande ? $('.rangs', box) : box).insertBefore(h('input', { class: 'cherche', type: 'search', placeholder: v.search, 'aria-label': v.search, value: S.q, oninput: (e) => { S.q = e.target.value; S.refill(); } }), null);
    else S.q = '';
    S.refill = (left = -1) => { fill(); if (bande) Par.start(op, left); };
    fill();
    box.append(op);
    if (bande) {
      const arrow = (d, name, cls) => h('button', { type: 'button', class: 'fleche ' + cls, 'aria-label': name, onclick: () => S.car.step(d) }, ico('retour'));
      const [a, b] = v.names;
      box.append(arrow(-1, a, 'avant'), arrow(1, b, 'apres'));
    }
    const on = $('[aria-pressed=true]', op);
    if (top >= 0) op.scrollTop = top; else if (on) op.scrollTop = Math.max(0, on.offsetTop - op.offsetTop - op.clientHeight / 2 + on.offsetHeight / 2);
    if (bande && left >= 0) Par.start(op, left); else if (bande) S.refill();
    if (bande && on && left >= 0 && S.vu !== on.dataset.o) Par.reveal();          // le nouveau choix vient au milieu
    S.vu = on ? on.dataset.o : '';
    // la rangée des parties reste où elle était, l'onglet choisi toujours en vue
    const strip = $('.puces', box), tab = strip && $('[aria-pressed=true]', strip);
    if (tab) { const a = tab.offsetLeft - strip.offsetLeft, max = a - 24, min = a + tab.offsetWidth + 40 - strip.clientWidth; strip.scrollLeft = U.clamp(railX, Math.min(min, max), max); }
    if (S.tab === 'route' && !bande) box.prepend(h('div', { class: 'place' }));
    background(v.bg);
    showroom();
    relief();

    // le clavier et la manette reprennent où ils étaient
    const again = keep !== undefined ? $$('[data-o]', box).find((x) => x.dataset.o === keep) || on : null;
    if (again) again.focus({ preventScroll: true });
  }
  function show(tab, sub) { S.tab = tab; S.sub = sub || null; S.q = ''; S.sexe = ''; S.help = ''; S.helpHr = ''; render(); }
  /** Ouvre la page d'un choix ; le bouton « Retour » du téléphone ou du navigateur ramène alors au résumé. */
  function open(tab, sub) {
    if (tab === 'partie') { home(); return; }
    if (S.tab === 'partie') history.pushState({ page: 1 }, '');
    show(tab, sub);
  }
  /** Retour à « Ta course », sur l'étape qu'on vient de voir. */
  function home() {
    if (S.tab === 'partie') return;
    S.from = S.tab; show('partie');
    if (history.state && history.state.page) history.back();
  }

  /* ---------- la course ---------- */

  function fullscreen() {
    PYR.plein.enter().then((ok) => { if (ok && matchMedia('(pointer: coarse)').matches) PYR.plein.lock(); });
  }

  async function go(params) {
    if (S.frame) return;
    if (params) S.p = Object.assign({}, S.p, { seance: null, piste: null });          // une course en direct se court sur un parcours, pas sur une séance
    S.p = P.write(S.p);
    if (S.p.source === 'trainer' && power().state !== 'on') {
      if (!(await link(power().canReconnect ? 'again' : 'service'))) { const why = S.help; open('pedales'); S.help = why; render(); return; }
    }
    // le capteur cardio de la dernière fois revient tout seul, sans retarder le départ
    if (S.p.source === 'trainer' && !S.sansCardio && cardio().state === 'off' && cardio().canReconnect) linkHr('again');
    const G = P.game(S.p), q = new URLSearchParams(Object.assign({ partie: 1 }, params || { start: 1 }));
    await PYR.kv.flush().catch(() => {});
    fullscreen();
    const cur = P.route(S.p), wait = h('div', { class: 'attente', role: 'status' }, h('h2', null, Pi.on() ? Pi.title() : seance() ? seance().w.name : cleanName(cur)), h('p', null, trad('Le monde se construit…')), PYR.velo());
    wait.style.backgroundImage = `url("${IMG(Pi.on() ? 'velodrome' : routeView(cur))}")`;
    const f = S.frame = h('iframe', { title: trad('La course'), src: `${ROOT}${G.dir}/${P.page(S.p)}?${q}`, allow: 'autoplay; fullscreen; bluetooth; xr-spatial-tracking; gamepad; gyroscope; accelerometer; screen-wake-lock; clipboard-write; vibrate' });
    const box = $('#course');
    D.clear(box); box.append(f, wait); box.hidden = false;
    showroom(); relief();
    $('#ecran').inert = true;
    history.pushState({ course: 1 }, '');
    S.live = !!params;
    let vrAsked = false;
    const t0 = Date.now();
    clearInterval(S.timer);
    S.timer = setInterval(() => {
      const w = f.contentWindow, V = w && w.PYR && w.PYR.view3d;
      if (!V) return;
      // le monde montre lui-même sa construction (sa barre d'avancement) dès que son cadre est là ; une course en direct montre d'abord ses réglages
      if (!wait.classList.contains('part') && (S.live || w.document.querySelector('.v3d-frame') || Date.now() - t0 > 20000)) { wait.classList.add('part'); f.focus(); setTimeout(() => wait.remove(), 600); }
      if (S.p.vr && !vrAsked && V.on && w.document.querySelector('.v3d-frame') && V.isReady()) {
        vrAsked = true;
        if (V.vrSupported()) { const b = h('button', { type: 'button', class: 'go casque', onclick: () => { V.enterVR(); b.remove(); } }, trad('Mettre le casque')); box.append(b); b.focus(); }
        else D.toast(trad('Aucun casque VR trouvé dans ce navigateur : la course se joue à l’écran.'));
      }
    }, 250);
  }

  /** L'écran de course rend la main : retour à « Ta course » ('jeu') ou à l'accueil ('accueil'). La langue changée dans le menu de la course vaut à partir d'ici. */
  function quit(where) {
    if (!S.frame) return;
    const spoken = trad.choisie() !== trad.langue;
    clearInterval(S.timer);
    try { PYR.reglages.adopt(S.frame.contentWindow.PYR); } catch (e) { /* course fermée avant d'être prête */ }
    S.frame = null;
    D.clear($('#course'));
    $('#course').hidden = true;
    $('#ecran').inert = false;
    power().listen(onPower, onPowerState); cardio().listen(onHr, onHrState);
    if (PYR.sensors.trainer) PYR.sensors.trainer.detach();
    if (where === 'accueil') { PYR.plein.exit(); const A = PYR.plein.top().PYR.accueil; if (A && !spoken) A.fermer(); else if (A) PYR.plein.top().location.reload(); else location.href = ROOT + 'index.html'; return; }
    PYR.plein.unlock();
    S.p = P.read();
    show('partie');
    $('#go').focus();
    const next = spoken ? () => location.reload() : null;
    if (history.state && history.state.course) { S.next = next; history.back(); } else if (next) next();      // la page suivante attend que l'historique soit revenu (onBack)
  }

  /** Bouton « Retour » du téléphone pendant la course : le menu de la course (pause), pas la sortie. */
  function onBack() {
    if (S.next) { const f = S.next; S.next = null; f(); return; }
    if (!S.frame) { if (S.tab !== 'partie' && !(history.state && history.state.page)) { S.from = S.tab; show('partie'); } return; }
    history.pushState({ course: 1 }, '');
    const w = S.frame.contentWindow, H = w && w.PYR && w.PYR.hud3d;
    if (H && H.on() && w.document.body.dataset.race) H.menu(); else quit('jeu');
  }

  /* ---------- clavier et manette ---------- */

  function move(dx, dy) {
    const act = document.activeElement;
    // « Ta course » : le long de la ligne, jusqu'au départ
    if (S.tab === 'partie') {
      const l = $$('.pas').concat($('#go')), i = l.indexOf(act);
      if (dy) l[i < 0 ? 0 : U.clamp(i + dy, 0, l.length - 1)].focus();
      return;
    }
    // carrousel : gauche et droite changent de carte ; au-dessus, la rangée des filtres
    const car = $('.op.carrousel'), bar = car ? $$(':is(.filtres, .infos) :is(select, button, input)').filter((x) => !x.disabled && x.offsetParent) : [], at = bar.indexOf(act);
    if (at >= 0) { if (dx) bar[U.clamp(at + dx, 0, bar.length - 1)].focus(); else if (dy > 0) S.car.focus(); return; }
    if (car) { if (dx) S.car.step(dx); else if (dy < 0 && bar[0]) bar[0].focus(); return; }
    if (S.tab === 'reglages') { Re.move(dx, dy, act); return; }
    if (dx) { shift(dx); return; }
    const l = $$('#choix .op [data-o]'), i = l.indexOf(act), j = i < 0 ? Math.max(0, l.findIndex((x) => x.getAttribute('aria-pressed') === 'true')) : U.clamp(i + dy, 0, l.length - 1);
    if (l[j]) { l[j].focus(); l[j].scrollIntoView({ block: 'nearest' }); }
  }
  /** Rubrique voisine d'une page en liste (couleur, coupe, casque…) ; au bout, l'autre groupe (tenue, vélo). */
  function shift(dx) {
    const next = (l) => l[l.findIndex((x) => x.getAttribute('aria-pressed') === 'true') + dx], b = next($$('#choix .puces button')) || next($$('#choix .segments button'));
    if (b) b.click();
  }
  /** Un cran en arrière : d'une étape à la saison, de l'équipe au coureur, d'une page au résumé. */
  const back = () => { const v = S.tab === 'partie' ? null : PANELS[S.tab](); if (!v) return; if (v.back) open(...(v.back === true ? ['coureur'] : v.back.slice(1))); else home(); };
  function onKey(e) {
    if (S.frame || FT.opened() || e.altKey || e.ctrlKey || e.metaKey) return;
    const typing = e.target.tagName === 'INPUT', pick = e.target.tagName === 'SELECT';
    if (pick && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;          // une liste ouverte ou non : ses valeurs
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') move(0, e.key === 'ArrowUp' ? -1 : 1);
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !typing) move(e.key === 'ArrowLeft' ? -1 : 1, 0);
    else if (e.key === 'Escape') { if (pick) S.car.focus(); else back(); }
    else return;
    e.preventDefault();
  }
  /** Bouton A de la manette ; sur un filtre, il passe à la valeur suivante : une manette n'ouvre pas une liste. */
  function press(el) {
    if (el && el.tagName === 'SELECT') { el.selectedIndex = (el.selectedIndex + 1) % el.options.length; el.dispatchEvent(new Event('change')); } else if (el) el.click();
  }
  const PAD = { 12: () => move(0, -1), 13: () => move(0, 1), 14: () => move(-1, 0), 15: () => move(1, 0), 0: () => press(document.activeElement), 1: back, 9: () => go() };
  const PAD_PAGE = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'A', 1: 'B' };          // la page des filtres est ouverte
  let padPrev = [];
  function pollPad() {
    if (S.frame || !navigator.getGamepads) return;
    const gp = Array.from(navigator.getGamepads() || []).find((p) => p && p.connected);
    const now = gp ? gp.buttons.map((b) => b.pressed) : [];
    const page = FT.opened() ? PAD_PAGE : null;
    for (const i of Object.keys(PAD)) if (now[i] && !padPrev[i]) { if (!page) PAD[i](); else if (page[i]) FT.pad(page[i], press); }
    padPrev = now;
  }

  /* ---------- démarrage ---------- */

  function init() {
    C.load();
    const want = new URLSearchParams(location.search).get('ouvre');
    if (PANELS[want]) S.tab = want;
    if (want === 'reglages') S.sub = new URLSearchParams(location.search).get('vue');
    if (want === 'pedales' && !S.p.seance) S.p.source = 'trainer';
    S.p = P.write(S.p);
    $('#go').addEventListener('click', () => go());
    $('#reglages').addEventListener('click', () => open('reglages'));
    $('#retour').addEventListener('click', back);
    $('#valider').addEventListener('click', home);
    document.addEventListener('keydown', onKey);
    window.addEventListener('message', onShowroom);
    window.addEventListener('resize', () => { showroom(); if (M3.view) M3.view.fit(); if (S.car) S.car.sync(); });
    window.addEventListener('popstate', onBack);
    window.addEventListener('gamepadconnected', () => { if (!S.pad) S.pad = setInterval(pollPad, 60); });
    const reread = () => { if (S.frame) return; C.load(); S.p = P.read(); render(); };
    window.addEventListener('pageshow', (e) => { if (e.persisted) PYR.kv.refresh().then(reread, reread); });
    window.addEventListener('pyr:kv', (e) => { const k = e.detail && e.detail.key; if (k === 'paceyourride.v1' || k === 'paceyourride.library.v1') reread(); else if (k === PYR.reglages.JEU && S.tab === 'reglages' && !S.frame) render(); });
    render();
    const kept = WT && WT.parse(S.p.route); if (kept) WT.refresh(kept.key).then((news) => { if (news && !S.frame) render(); });          // l'étape gardée d'une visite d'avant suit la mise à jour du site
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { S.vrOk = ok; if (S.tab === 'reglages') render(); }, () => { S.vrOk = false; });
    else S.vrOk = false;
    PYR.cloud.onChange(() => { if (S.tab === 'reglages' && S.sub === 'donnees' && !S.frame) render(); });
    if (PYR.cloud.status().connected) C.refresh().then(reread, () => {});
    if (new URLSearchParams(location.search).get('ouvre')) history.replaceState(null, '', location.pathname);
  }

  PYR.jouer = { quit, go, open, get sensors() { return PYR.sensors; }, _state: S };
  init();
})(globalThis.PYR = globalThis.PYR || {});
