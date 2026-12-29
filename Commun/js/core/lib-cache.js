/* author : Hugo Joudrier-Faure */
/* PaceYourRide — la bibliothèque de PaceYourRide vue des jeux et du compteur : une copie locale de ce que Dropbox contient (parcours, athlètes,
 * vélos, tenues, et le projet en cours avec son plan), qu'on actualise depuis Dropbox, à laquelle on peut ajouter un parcours (GPX) ou un athlète,
 * et dont on recopie les éléments choisis dans l'état de l'application. Ce qu'on ajoute part dans Dropbox (cloud.saveLibrary), où PaceYourRide,
 * l'autre jeu et le compteur le retrouvent. Rien d'ici n'écrit le projet en cours de PaceYourRide. */
(function (PYR) {
  'use strict';

  const L = PYR.library;
  const PROJECT_ID = '__project__';                                       // le projet en cours de PaceYourRide, proposé en tête de chaque liste
  const PROJECT_KEY = (PYR.storageNs || 'paceyourride') + '.cloudproject.v1';

  // Le choix du parcours, de l'athlète, du vélo et de la tenue se fait sur la page d'accueil du site (index.html, racine), qui écrit le projet en cours et
  // la bibliothèque dans le stockage de PaceYourRide ; les jeux et le compteur, sur la même origine, les lisent directement (sans passer par Dropbox)
  const SHARED_LIB = 'paceyourride.library.v1', SHARED_PROJECT = 'paceyourride.v1', SHARED_MTIME = 'paceyourride.v1.mtime';

  const C = { lib: L.empty(), project: null, local: null, localAt: 0, projectAt: 0, pulledAt: 0, busy: false, error: '', memo: {}, profiles: new Map() };

  function readJSON(k) { try { const r = PYR.kv.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }

  /** Le projet en cours de l'accueil de ce navigateur (parcours, athlète… choisis), ou null s'il est vide. */
  function localProject() {
    const p = readJSON(SHARED_PROJECT);
    return p && typeof p === 'object' && !Array.isArray(p) && (L.routeLength(p) > 0 || p.rider) ? p : null;
  }

  function load() {
    C.memo = {};
    C.lib = L.merge(readJSON(L.STORAGE_KEY), readJSON(SHARED_LIB));
    C.local = localProject();
    C.localAt = Number(localStorage.getItem(SHARED_MTIME)) || 0;
    if (PYR.pros) PYR.pros.setOverrides(C.lib.athletes);       // coureurs du World Tour modifiés et enregistrés
    if (PYR.pistards) PYR.pistards.setOverrides(C.lib.athletes);
    const c = readJSON(PROJECT_KEY);
    if (c && typeof c === 'object') { C.project = c.project || null; C.projectAt = Number(c.savedAt) || 0; C.pulledAt = Number(c.pulledAt) || 0; }
    return C;
  }
  function save() {
    try {
      PYR.kv.setItem(L.STORAGE_KEY, JSON.stringify(C.lib));
      if (L.STORAGE_KEY !== SHARED_LIB) PYR.kv.setItem(SHARED_LIB, JSON.stringify(L.merge(readJSON(SHARED_LIB), C.lib)));      // l'accueil et les autres applications le retrouvent
      PYR.kv.setItem(PROJECT_KEY, JSON.stringify({ project: C.project, savedAt: C.projectAt, pulledAt: C.pulledAt }));
      return true;
    } catch (e) { return false; }
  }

  /** Rubriques que contient un projet : les séances et les plans d'entraînement (Entrainer/) ne vivent que dans la bibliothèque. */
  const PROJECT_KINDS = ['route', 'athlete', 'bike', 'outfit'];
  /** Ce que le projet en cours de PaceYourRide offre pour la rubrique, ou null. */
  function projectItem(kind) {
    if (!PROJECT_KINDS.includes(kind)) return null;
    const p = C.local || C.project;
    if (!p || typeof p !== 'object') return null;
    const has = kind === 'route' ? L.routeLength(p) > 0 : kind === 'bike' ? !!p.bike : kind === 'athlete' ? !!p.rider && ['name', 'weight', 'ftp'].some((k) => p.rider[k]) : !!p.rider;
    if (!has) return null;
    const own = kind === 'route' ? p.route && p.route.name : kind === 'bike' ? p.bike && p.bike.name : kind === 'outfit' ? p.rider && p.rider.outfitName : p.rider && p.rider.name;
    return { id: PROJECT_ID, name: (own ? own + ' · ' : '') + 'projet en cours', savedAt: C.local ? C.localAt : C.projectAt, data: L.extract(kind, p), project: true };
  }

  /** Éléments proposés pour la rubrique : le projet en cours (sauf s'il est déjà dans la bibliothèque), puis la bibliothèque (le plus récent d'abord). */
  function items(kind) {
    if (C.memo[kind]) return C.memo[kind];
    const out = C.lib[L.KINDS[kind].list].slice();
    const pj = projectItem(kind);
    const json = pj ? JSON.stringify(pj.data) : '';
    // le projet est enregistré avec un tracé allégé (extract) : un parcours plus ancien de la bibliothèque, plus dense, s'allège de même avant la comparaison
    const same = (x) => JSON.stringify(kind === 'route' ? L.extract('route', x.data) : x.data) === json;
    C.memo[kind] = pj && !out.some(same) ? [pj].concat(out) : out;
    return C.memo[kind];
  }
  /** Un élément par son identifiant : le projet en cours (PROJECT_ID : ce qui est choisi sur l'accueil du site), la bibliothèque ou, pour un athlète, un coureur du World Tour ou un pistard. */
  const find = (kind, id) => (id === PROJECT_ID ? projectItem(kind) : null) || items(kind).find((x) => x.id === id) || (kind === 'athlete' && PYR.pros ? PYR.pros.find(id) || (PYR.pistards ? PYR.pistards.find(id) : null) : kind === 'route' && PYR.partie ? PYR.partie.demo(id) : null);
  /** Identifiant choisi s'il existe encore, sinon le premier proposé ('' s'il n'y en a pas). */
  const pickId = (kind, id) => (find(kind, id) ? id : (items(kind)[0] ? items(kind)[0].id : ''));

  /** Profil du parcours d'un élément (calculé une fois par version). */
  function profileOf(it) {
    const key = it.id + '@' + it.savedAt;
    if (!C.profiles.has(key)) C.profiles.set(key, L.routeProfile(it.data));
    return C.profiles.get(key);
  }

  /** Lit Dropbox et remplace la copie locale. Renvoie 'ok', 'vide' (rien dans Dropbox) ou lève une erreur lisible. */
  async function refresh() {
    C.busy = true; C.error = '';
    try {
      const snap = await PYR.cloud.pull();
      if (!snap) return 'vide';
      C.memo = {}; C.lib = L.merge(C.lib, snap.library); if (PYR.pros) PYR.pros.setOverrides(C.lib.athletes); if (PYR.pistards) PYR.pistards.setOverrides(C.lib.athletes); C.project = snap.project; C.projectAt = snap.savedAt; C.pulledAt = snap.pulledAt;
      save();
      return 'ok';
    } catch (e) { C.error = e.message; throw e; } finally { C.busy = false; }
  }

  /** Range un élément dans la bibliothèque locale, puis l'envoie à Dropbox si l'appareil y est connecté (sinon il restera local : message à l'appelant). */
  async function store(kind, name, data) {
    const it = L.add(C.lib, kind, name, data);
    return Object.assign({ item: it }, await publish());
  }
  /** La bibliothèque vient de changer : gardée ici, puis envoyée à Dropbox. */
  async function publish() {
    overrides(); save();
    let sent = false, error = '';
    if (PYR.cloud.status().connected) {
      try { C.lib = await PYR.cloud.saveLibrary(C.lib); overrides(); save(); sent = true; } catch (e) { error = e.message; }
    }
    return { sent, error };
  }
  function overrides() { C.memo = {}; if (PYR.pros) PYR.pros.setOverrides(C.lib.athletes); if (PYR.pistards) PYR.pistards.setOverrides(C.lib.athletes); }

  /** Un nom libre pour un élément (id : celui qui le porte déjà) : ni un autre de la bibliothèque, ni un parcours du jeu, ni un coureur professionnel, dont il remplacerait le profil. */
  function freeName(kind, name, id) {
    const max = kind === 'athlete' ? 30 : 60, own = L.find(C.lib, kind, id || ''), base = String(name || '').trim().slice(0, max) || L.KINDS[kind].label;
    if (own && own.name.trim().toLowerCase() === base.toLowerCase()) return base;
    const taken = (n) => { const x = L.findByName(C.lib, kind, n); return (x && x.id !== id) || (kind === 'route' && !!PYR.partie && PYR.partie.demos().some((r) => r.name.toLowerCase() === n.toLowerCase())) || (kind === 'athlete' && ((PYR.pros && PYR.pros.idOfName(n)) || (PYR.pistards && PYR.pistards.all().some((r) => r.name.toLowerCase() === n.toLowerCase())))); };
    if (!taken(base)) return base;
    for (let k = 1; ; k++) { const end = k === 1 ? ' (copie)' : ` (copie ${k})`, n = base.replace(/ \(copie( \d+)?\)$/, '').slice(0, max - end.length).trim() + end; if (!taken(n)) return n; }
  }

  /** Le projet en cours de ce navigateur contient-il exactement ces données ? */
  const inProject = (kind, data) => { const pj = C.local && projectItem(kind); return !!pj && JSON.stringify(pj.data) === JSON.stringify(kind === 'route' ? L.extract('route', data) : data); };
  /** Recopie (ou, sans données, retire) la rubrique dans le projet en cours : il ne garde pas l'ancienne version d'un élément modifié ou supprimé. */
  function project(kind, data) {
    const p = localProject(); if (!p) return;
    if (kind === 'route') { L.startRoute(p); if (!data) p.route.name = ''; }
    if (data) L.apply(kind, p, data); else if (kind === 'athlete') p.rider = L.extract('outfit', p).rider;
    PYR.kv.setItem(SHARED_PROJECT, JSON.stringify(p));
    C.localAt = Date.now(); localStorage.setItem(SHARED_MTIME, String(C.localAt)); C.local = localProject();
  }
  /** Enregistre un parcours ou un athlète : à la place de l'élément id s'il est dans la bibliothèque, sinon comme un nouveau. Renvoie { item, sent, error }. */
  async function put(kind, id, name, data) {
    const old = L.find(C.lib, kind, id || ''), linked = id === PROJECT_ID || (!!old && inProject(kind, old.data));
    let item = old;
    if (old) { old.data = JSON.parse(JSON.stringify(data)); L.rename(C.lib, kind, id, name); } else item = L.add(C.lib, kind, name, data);
    if (linked) project(kind, item.data);
    return Object.assign({ item }, await publish());
  }
  /** L'élément choisi devient celui du projet en cours, que Pace Your Ride, les jeux et le compteur suivent. Vrai si c'est fait. */
  function choose(kind, id) {
    const it = id === PROJECT_ID ? null : find(kind, id);
    if (!it) return false;
    const p = localProject() || {};
    L.apply(kind, p, JSON.parse(JSON.stringify(it.data)));
    if (kind === 'route' && p.route) p.route.name = it.name;
    try { PYR.kv.setItem(SHARED_PROJECT, JSON.stringify(p)); C.localAt = Date.now(); localStorage.setItem(SHARED_MTIME, String(C.localAt)); } catch (e) { return false; }
    C.memo = {}; C.local = localProject();
    return true;
  }
  /** Retire un élément de la bibliothèque (ou du projet en cours). Renvoie { sent, error }. */
  async function remove(kind, id) {
    const old = L.find(C.lib, kind, id);
    if (id === PROJECT_ID || (old && inProject(kind, old.data))) project(kind, null);
    if (old) L.remove(C.lib, kind, id, Math.max(Date.now(), old.savedAt));
    return publish();
  }

  /** Données d'un parcours (comme la bibliothèque les range) pour une trace [[lat, lng, altitude]…], allégée à 3 000 points au plus. */
  function routeFromPoints(name, all) {
    let pts = all;
    if (pts.length > 3000) { const k = (pts.length - 1) / 2999; pts = Array.from({ length: 3000 }, (_, i) => all[Math.round(i * k)]); }
    const coords = pts.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, p[2] === null || p[2] === undefined ? null : Math.round(p[2] * 10) / 10]);
    return { route: { name, mode: 'fastbike', fixed: null, waypoints: [{ lat: coords[0][0], lng: coords[0][1] }, { lat: coords[coords.length - 1][0], lng: coords[coords.length - 1][1] }], legs: [{ coords }] }, surfaces: [], winds: [], feedZones: [], checkpoints: [] };
  }

  /**
   * Parcours d'un fichier GPX (une simple trace, ou un parcours complet exporté par PaceYourRide) : ce qui se range dans la bibliothèque
   * ({route, surfaces, winds…}) et son nom. La trace est allégée (au plus 3 000 points) ; sans altitude dans le fichier, le parcours n'a pas de dénivelé.
   */
  function routeFromGpx(text) {
    const parsed = PYR.services.parseGpx(text);
    const full = PYR.routeFile.restore(parsed);
    if (full) return { name: String(full.route && full.route.name || parsed.name || '').trim(), data: full };
    const name = String(parsed.name || '').trim().slice(0, 60);
    return { name, hasEle: parsed.hasEle, data: routeFromPoints(name, parsed.points) };
  }

  /**
   * Recopie dans l'état `st` (celui du store de l'application) le parcours, l'athlète, le vélo et la tenue choisis (identifiants de `pick` ; 'none' pour le vélo
   * ou la tenue : réglages par défaut), puis les réglages de stratégie et le plan optimal du projet de PaceYourRide. Le plan n'est repris que s'il correspond
   * encore au choix (plan-link.js). Renvoie l'élément parcours choisi, ou null.
   */
  function compose(st, pick) {
    const route = find('route', pickId('route', pick.route));
    const wx = st.weather;
    if (route) {
      L.startRoute(st, Date.now()); L.apply('route', st, route.data);
      // startRoute abandonne la météo : l'état doit en avoir une pour qui relit le profil aussitôt (météo du parcours enregistré, sinon la précédente, sinon aucune)
      if (!st.weather) st.weather = wx || { enabled: false, source: 'api', startAt: '', snapshot: null, utcOffset: 0, fetchedAt: 0, fetchedFor: '', custom: { baseT: 20, temp: [], rain: [] } };
    }
    const ath = find('athlete', pickId('athlete', pick.athlete));
    if (ath) L.apply('athlete', st, ath.data);
    const bike = pick.bike === 'none' ? null : find('bike', pickId('bike', pick.bike)), outfit = pick.outfit === 'none' ? null : find('outfit', pickId('outfit', pick.outfit));
    if (bike) L.apply('bike', st, bike.data);
    if (outfit) L.apply('outfit', st, outfit.data);
    const pj = C.local || C.project;
    if (pj) {
      if (pj.perf && typeof pj.perf === 'object') st.perf = Object.assign({}, st.perf, pj.perf);
      if (pj.env && typeof pj.env === 'object') st.env = Object.assign({}, st.env, pj.env);
      if (pj.ride && pj.ride.plan && pj.ride.planInfo) { st.ride.plan = pj.ride.plan; st.ride.planInfo = pj.ride.planInfo; if (pj.ride.kit) st.ride.kit = pj.ride.kit; }
    }
    return route;
  }

  PYR.libCache = { PROJECT_ID, localProject, current: projectItem, state: C, load, save, items, find, pickId, profileOf, refresh, store, put, choose, remove, freeName, routeFromGpx, routeFromPoints, compose };
})(globalThis.PYR = globalThis.PYR || {});
