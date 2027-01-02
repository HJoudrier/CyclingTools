/* author : Hugo Joudrier-Faure */
/* Wattlas — la partie : ce que le joueur choisit sur l'écran de jeu (Jouer/index.html), gardé d'une fois sur l'autre et relu par l'écran de course du style
 * choisi. Un seul enregistrement pour tous les styles : parcours, coureur (ou équipe), adversaires, style, casque VR et pédales. Il est toujours complet :
 * à la première visite, un parcours de démonstration, le coureur par défaut et un peloton de son niveau, pour partir en un geste.
 *
 * Deux styles, « Animé » et « Réaliste » : le même monde (VirtualRide3DRealiste) peint de deux façons, aussi dans un casque VR. Une partie enregistrée quand le
 * jeu avait encore un style cartoon et une carte 2D reprend en Animé. Les réglages avancés restent ceux du jeu (store.state.game) ; ceux que la partie
 * connaît aussi (adversaires, équipe, pédales, tenue et vélo) sont recopiés dans les deux sens : applyTo au départ, capture quand la page de réglages les change.
 * Module sans DOM (tests/partie.test.js). */
(function (PYR) {
  'use strict';

  const KEY = 'paceyourride.partie.v1';
  const STYLE_KEY = 'pyr.realiste.style';            // style du monde réaliste (VirtualRide3DRealiste/monde/js/style.js)
  const PROJECT = '__project__';                     // le projet en cours de Plan (lib-cache.js)
  const LEVELS = ['weaker', 'equal', 'stronger', 'mixed', 'worldtour', 'worldtour-top', 'worldtour-teams'];
  const MAX_BOTS = 179;

  /** Styles du jeu : leur dossier, et s'ils acceptent un casque VR. */
  const STYLES = {
    anime: { name: trad('Animé'), dir: 'VirtualRide3DRealiste', app: 'jeu3dr', vr: true },
    realiste: { name: trad('Réaliste'), dir: 'VirtualRide3DRealiste', app: 'jeu3dr', vr: true },
  };

  const DEFAULTS = {
    route: '', athlete: '',                          // identifiants de la bibliothèque, '__project__', 'demo:…', 'pro:…', 'piste:…' ; '' : le premier proposé
    team: { on: false, team: '', riders: [], plans: {}, opp: 9, size: 8 },
    bots: 40, level: 'equal',
    field: '',                                       // peloton du World Tour : 'f' femmes, 'm' hommes, 'x' mixte ; '' : celui du coureur ou de l'équipe choisis
    style: 'anime', vr: false, source: 'avatar',
    wx: 'course',                                    // 'course' : la météo du parcours s'il en a une (écrite sur la page Parcours, ou relevée le jour d'une épreuve World Tour) ; ou 'jeu' (celle des réglages du jeu)
    // tenue et vélo : articles choisis (gear-kit.js ; catégorie → article), couleurs du maillot et du cadre ('' : celles d'origine), vélo et tenue de la bibliothèque
    // maillot : celui d'une équipe d'hier ou d'aujourd'hui (engine/maillots.js), à la place de la couleur
    gear: { items: {}, jersey: '', maillot: '', paint: '', bike: '', outfit: '' },
    piste: null,                                     // vélodrome, à la place d'un parcours : { event, length, sex, level, n, rider } (engine/piste-concours.js, pistards.js)
    seance: null,                                    // séance d'entraînement jouée à la place d'un parcours : { w (engine/seance.js), seed, erg, plan (date dans le plan) }
  };

  /* ---------- parcours de démonstration ---------- */

  const DEMO = { hc: trad('Col hors catégorie'), col: 'Col des Marmottes', campagne: trad('Balade en campagne') };
  const demoMemo = {};
  /** Un parcours de démonstration ou l'étape World Tour choisie (world-tour.js), comme un élément de la bibliothèque (null s'il n'existe pas). */
  function demo(id) {
    if (/^wt:/.test(id)) return PYR.worldTour ? PYR.worldTour.item(id) : null;
    const k = String(id || '').replace(/^demo:/, ''), B = globalThis.B3D;
    if (!Object.hasOwn(DEMO, k) || !B || !B.demoRoutes) return null;
    if (!demoMemo[k]) {
      const pts = B.demoRoutes.get(k).points.map((p) => [p.lat, p.lon, p.ele]);
      demoMemo[k] = { id: 'demo:' + k, name: DEMO[k], savedAt: 0, demo: true, data: PYR.libCache.routeFromPoints(DEMO[k], pts) };
    }
    return demoMemo[k];
  }
  const demos = () => Object.keys(DEMO).map(demo).filter(Boolean);

  /* ---------- enregistrement ---------- */

  const num = (x, d) => (Number.isFinite(Number(x)) && x !== '' && x !== null ? Number(x) : d);
  function seanceOf(s) {
    const w = s && typeof s === 'object' && s.w && Array.isArray(s.w.blocks) ? (PYR.seance ? PYR.seance.normalize(s.w) : s.w) : null;
    return w ? { w, seed: (Number(s.seed) >>> 0) || 1, erg: s.erg !== false, plan: typeof s.plan === 'string' ? s.plan : '' } : null;
  }
  /** Course sur piste : l'épreuve, 'court' ou 'champ' ; sex '' : celui du coureur ; level 'toi' (ton niveau) ou 'monde' ; n : coureurs ; rider : un pistard, '' : le coureur de la partie. */
  function pisteOf(q) {
    if (!q || typeof q !== 'object') return null;
    const E = PYR.pisteConcours && PYR.pisteConcours.EVENTS, ev = typeof q.event === 'string' && (!E || Object.hasOwn(E, q.event)) ? q.event : 'keirin', fam = E ? E[ev].family : '';
    return { event: ev, length: q.length === 'champ' ? 'champ' : 'court', sex: q.sex === 'f' || q.sex === 'm' ? q.sex : '', level: q.level === 'monde' ? 'monde' : 'toi',
      n: fam === 'vitesse' ? E[ev].n : Math.max(8, Math.min(24, Math.round(num(q.n, 20)))), rider: typeof q.rider === 'string' && /^piste:/.test(q.rider) ? q.rider : '' };
  }
  const hexOf = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : '');
  function gearOf(g) {
    const r = g && typeof g === 'object' ? g : {}, it = r.items && typeof r.items === 'object' && !Array.isArray(r.items) ? r.items : {}, s = (x) => (typeof x === 'string' ? x : '');
    return { items: Object.fromEntries(Object.entries(it).filter(([, v]) => typeof v === 'string' && v)), jersey: hexOf(r.jersey), maillot: PYR.maillots ? PYR.maillots.valid(r.maillot) : s(r.maillot), paint: hexOf(r.paint), bike: s(r.bike), outfit: s(r.outfit) };
  }
  /** Partie vérifiée : toujours complète, le casque VR seulement avec un style qui l'accepte. */
  function normalize(raw) {
    const r = raw && typeof raw === 'object' ? raw : {}, D = DEFAULTS;
    const p = {
      route: typeof r.route === 'string' ? r.route : '', athlete: typeof r.athlete === 'string' ? r.athlete : '',
      team: Object.assign({}, D.team, r.team && typeof r.team === 'object' ? r.team : {}),
      bots: Math.max(0, Math.min(MAX_BOTS, Math.round(num(r.bots, D.bots)))),
      level: LEVELS.includes(r.level) ? r.level : D.level, field: ['f', 'm', 'x'].includes(r.field) ? r.field : '',
      style: Object.hasOwn(STYLES, r.style) ? r.style : D.style,
      vr: !!r.vr, source: r.source === 'trainer' ? 'trainer' : 'avatar', wx: r.wx === 'jeu' ? 'jeu' : 'course', gear: gearOf(r.gear), piste: pisteOf(r.piste), seance: seanceOf(r.seance),
    };
    if (p.piste) p.seance = null;
    if (p.seance) p.team.on = false;                 // une séance se roule seul, avec des adversaires mis en scène
    p.team.on = !!p.team.on && !!p.team.team; p.team.field = p.field;
    if (!STYLES[p.style].vr) p.vr = false;
    return p;
  }
  /** Partie enregistrée avant le choix de la tenue et du vélo : le matériel déjà modifié dans les réglages du jeu. */
  function gearSeed() {
    try {
      const g = (JSON.parse(PYR.kv.getItem('paceyourride.jeu3dr.v1')) || {}).game, pick = g.pick || {};
      return gearOf({ items: g.gearEdit, jersey: g.jersey, maillot: g.maillot, paint: g.paint, bike: pick.bike, outfit: pick.outfit });
    } catch (e) { return gearOf(null); }
  }
  /** Première ouverture de l'écran de jeu chez quelqu'un qui jouait déjà : ses adversaires, son équipe et ses pédales d'avant, y compris dans les anciens
   *  jeux cartoon et 2D (null : rien de réglé). */
  function seed() {
    for (const ns of ['paceyourride.jeu3dr', 'paceyourride.jeu3d', 'paceyourride.jeu2d']) {
      try {
        const g = (JSON.parse(PYR.kv.getItem(ns + '.v1')) || {}).game;
        if (g && (g.bots !== 3 || g.source === 'trainer' || (g.team && g.team.on))) return { bots: g.bots, level: g.botLevel, source: g.source, team: g.team, style: 'anime' };
      } catch (e) { /* pas de partie de ce jeu */ }
    }
    return null;
  }
  function read() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* rien d'enregistré, ou illisible */ }
    const p = normalize(raw || seed());
    if (!raw || !raw.gear) p.gear = gearSeed();
    // le style du monde a pu être changé dans son propre menu : c'est le dernier choix qui compte
    let st = null;
    try { st = localStorage.getItem(STYLE_KEY); } catch (e) { /* stockage indisponible */ }
    if (st === 'anime' || st === 'realiste') p.style = st;
    return p;
  }
  /** Une partie a-t-elle déjà été choisie ici ? */
  function known() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } }
  function write(p) {
    const n = normalize(p);
    try { localStorage.setItem(KEY, JSON.stringify(n)); localStorage.setItem(STYLE_KEY, n.style); } catch (e) { /* stockage indisponible : la partie vaut pour cette page */ }
    return n;
  }

  /** Change un choix. Renvoie la partie. */
  function choose(p, patch) {
    const n = Object.assign({}, p, patch);
    if (!patch.piste && (patch.route || patch.seance || (patch.team && patch.team.on))) n.piste = null;       // un parcours, une séance ou une équipe : on quitte le vélodrome
    if (!patch.piste && n.piste && patch.athlete !== undefined) n.piste = Object.assign({}, n.piste, { rider: '' });   // son coureur, au lieu d'un pistard
    if (!patch.seance && (patch.route || (patch.team && patch.team.on))) n.seance = null;   // un parcours ou une équipe : on ne s'entraîne plus, on court
    return normalize(n);
  }

  /* ---------- parcours et coureur ---------- */

  /** Ce qui est choisi dans Plan (le projet en cours), sous l'identifiant de la bibliothèque s'il y est déjà ; sinon le premier élément ; '' sans rien. */
  function own(kind) {
    const C = PYR.libCache, id = C.pickId(kind, PROJECT), list = C.items(kind);
    if (id !== PROJECT || list.some((x) => x.id === id)) return id;
    const name = C.find(kind, id).name.replace(/ · (?:projet en cours|current project)$/, ''), same = list.find((x) => x.name === name);
    return same ? same.id : id;
  }
  /** Identifiant du parcours de la partie : le choix, sinon le projet en cours ou la bibliothèque, sinon une démonstration. */
  function routeId(p) {
    const C = PYR.libCache;
    if (p.route && p.route !== PROJECT && C.find('route', p.route)) return p.route;
    return own('route') || 'demo:hc';
  }
  const route = (p) => { const id = routeId(p); return demo(id) || PYR.libCache.find('route', id); };
  const athleteId = (p) => (p.athlete && p.athlete !== PROJECT && PYR.libCache.find('athlete', p.athlete) ? p.athlete : own('athlete'));
  /** L'athlète choisi, ou null : le coureur par défaut du jeu. */
  const athlete = (p) => PYR.libCache.find('athlete', athleteId(p));

  /** Le cycliste et le vélo de la partie, équipés : { rider, bike, shop }, comme la page de course les compose (game-setup.js, compose). */
  function kit(p) {
    const C = PYR.libCache, st = PYR.gearKit.base(), a = athlete(p), g = p.gear;
    const lib = (kind, id) => (id === 'none' ? null : C.find(kind, C.pickId(kind, id)));
    for (const [kind, it] of [['athlete', a], ['bike', lib('bike', g.bike)], ['outfit', lib('outfit', g.outfit)]]) if (it) PYR.library.apply(kind, st, it.data);
    return PYR.gearKit.apply(st, Object.assign({}, g.items));
  }

  /* ---------- lien avec les réglages d'un jeu (store.state.game) ---------- */

  /** Couleur de l'équipe du coureur choisi s'il court au World Tour, sinon ''. En 3D, cette couleur lui donne le vrai maillot de son équipe. */
  function teamColor(p) { const a = athlete(p); return (a && a.pro && PYR.pros && PYR.pros.TEAM_COLORS[a.pro.team] || '').toLowerCase(); }
  /** Maillot d'équipe choisi pour le joueur : son code ('' : aucun). */
  const maillot = (p) => (PYR.maillots ? p.gear.maillot : '');
  /** Couleur du maillot : celle du maillot d'équipe ou de la couleur choisis, sinon celle de son équipe ('' : l'orange du joueur). */
  const jersey = (p) => (maillot(p) && PYR.maillots.color(maillot(p))) || p.gear.jersey || teamColor(p);

  function applyTo(game, p) {
    game.bots = p.bots; game.botLevel = p.level; game.field = p.field; game.source = p.source;
    game.team = Object.assign({}, game.team, JSON.parse(JSON.stringify(p.team)));
    const g = p.gear;
    game.gearEdit = Object.assign({}, g.items); game.jersey = jersey(p); game.maillot = maillot(p); game.paint = g.paint;
    game.pick = Object.assign({}, game.pick, { bike: g.bike, outfit: g.outfit });
    return game;
  }
  /** Ce que la page de réglages d'un jeu a changé revient dans la partie. */
  function capture(p, game) {
    // un maillot d'équipe laissé tel quel reste « Son équipe » ; l'orange, choisi à sa place, est écrit en toutes lettres
    const own = teamColor(p), team = game.maillot && PYR.maillots && PYR.maillots.color(game.maillot) === game.jersey ? game.maillot : '', worn = team ? p.gear.jersey : own && !p.gear.jersey && game.jersey === own ? '' : game.jersey || (own ? PYR.gearKit.JERSEYS[0][0] : '');
    const pick = game.pick || {}, gear = { items: game.gearEdit, jersey: worn, maillot: team, paint: game.paint, bike: pick.bike, outfit: pick.outfit };
    return normalize(Object.assign({}, p, { gear, bots: game.bots, level: game.botLevel, field: (game.team && game.team.on ? game.team.field : game.field) || '', source: game.source, team: game.team ? JSON.parse(JSON.stringify(game.team)) : p.team }));
  }

  /** Vélodrome : le pistard qui court, ou null : celui de l'épreuve, sinon le coureur de la partie s'il est pistard, ou s'il court aussi sur piste. */
  function pisteRider(p) {
    const K = PYR.pistards, id = athleteId(p);
    return p.piste && K ? (p.piste.rider && K.find(p.piste.rider)) || K.find(id) || K.twin(id) : null;
  }
  /** Vélodrome : le coureur du joueur, comme l'attend piste-concours.js (field) : le pistard choisi, sinon le coureur de la partie. */
  function pisteMe(p) {
    const it = pisteRider(p), measured = p.source === 'trainer';
    if (it) return { id: 'me', name: it.name, nat: it.pro.nat, color: PYR.pistards.NATIONS[it.pro.nat][1], rider: it.data.rider, type: it.pro.type, piste: it.id, sex: it.pro.sex, measured };
    const a = athlete(p), r = kit(p).rider;
    return { id: 'me', name: (a && a.name.replace(/ · (?:projet en cours|current project)$/, '')) || r.name || trad('Toi'), nat: '', color: jersey(p) || PYR.gearKit.JERSEYS[0][0], maillot: maillot(p), rider: r, type: '', piste: '', sex: r.sex === 'f' ? 'f' : 'm', measured };
  }
  /** Vélo et tenue de piste pour la vue 3D : donnés par l'épreuve. */
  const PISTE_GEAR = { frame: 'piste', wheels: 'piste', tire: 'race', position: 'drops', helmet: 'aero', clothing: 'skinsuit', glasses: 'sport', socks: 'aero', shoes: 'aero' };
  const pisteGear = (p) => Object.assign({}, PISTE_GEAR, { sex: pisteMe(p).sex });
  /** Femmes ou hommes : un pistard court avec les siens, sinon c'est au choix. */
  const pisteSex = (p) => { const me = pisteMe(p); return me.piste ? me.sex : p.piste.sex || me.sex; };

  /** Page de la course, dans le dossier du jeu. */
  const page = (p) => (p.piste ? 'piste.html' : 'course.html');

  /** Dossier et application du jeu qui joue cette partie. */
  const game = (p) => STYLES[p.style];

  /** L'écran de jeu qui contient cette page (Jouer/index.html ouvre la course dans un cadre, sans changer de page : plein écran et capteurs restent), ou null. */
  function host() {
    try { return typeof window !== 'undefined' && window.parent !== window && window.parent.PYR && window.parent.PYR.jouer || null; } catch (e) { return null; }
  }

  PYR.partie = { host, KEY, STYLE_KEY, STYLES, LEVELS, MAX_BOTS, DEFAULTS, normalize, read, write, known, choose, demo, demos, routeId, route, athleteId, athlete, kit, applyTo, jersey, maillot, teamColor, capture, game, page, pisteMe, pisteRider, pisteGear, pisteSex };
})(globalThis.PYR = globalThis.PYR || {});
