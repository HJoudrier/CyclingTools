/* author : Hugo Joudrier-Faure */
/* PaceYourRide — état de l'application, persistance (localStorage) et bus d'événements. */
(function (PYR) {
  'use strict';

  // chaque application (PaceYourRide, VirtualRide3DRealiste, Compteur) a son propre projet dans le stockage local : PYR.storageNs, posé par Commun/js/boot.js
  // (PaceYourRide garde les clés historiques 'paceyourride.v1…'). Les applications ne s'échangent leurs données que par Dropbox (cloud.js).
  const NS = PYR.storageNs || 'paceyourride';
  const KEY = NS + '.v1';
  const MTIME_KEY = NS + '.v1.mtime';   // date de la dernière modification du projet : la synchronisation (Commun/js/core/cloud.js) garde le plus récent
  /** Réglages sans effet sur la physique : un événement à part, pour ne pas invalider le plan ni relancer le jeu. */
  const EVENT_OF = { 'rider.name': 'name', 'perf.formRef': 'formref' };
  /** Réglages de la page Équipements rangés dans `rider` : position sur le vélo et tenue. */
  const EQUIPMENT_KEYS = ['position', 'helmet', 'clothing', 'glasses', 'socks', 'shave', 'outfitName'];
  /** Champs de la carte athlète du modèle physiologique (metabo.js), tous vides (estimés) par défaut. */
  const PHYSIO_KEYS = ['cp1', 'vo2max', 'hrRest', 'hrMax', 'fI', 'mfo', 'fatmax', 'glyMuscle', 'glyLiver', 'glyFill', 'sweatMax', 'sweatNa', 'tcrit', 'heatAcc', 'altAcc', 'buffer', 'cafHalf'];
  function physioDefaults() { const o = {}; for (const k of PHYSIO_KEYS) o[k] = ''; return o; }

  const defaults = () => ({
    version: 1,
    route: { waypoints: [], legs: [], mode: 'fastbike', fixed: null, name: '' },
    surfaces: [],
    winds: [],
    feedZones: [],     // zones de ravitaillement [{id, startKm, endKm}] (page Parcours)
    checkpoints: [],   // points en jeu : sprints intermédiaires, côtes classées et barème de l'arrivée [{id, type, km, startKm, cat, pts, name, est, eur, hors}] (page Parcours)
    road: { width: 6 }, // largeur de route par défaut (m), hors portions de revêtement : place du peloton dans le mode jeu (page Parcours)
    rider: {
      name: '', avatar: '',    // avatar : photo carrée en adresse data: (Commun/js/core/avatar.js), '' sans photo
      sex: 'm', birthDate: '', age: 35, weight: 72, height: 178, position: 'hoods_bent', helmet: 'road', clothing: 'fitted',
      glasses: 'sport', socks: 'classic', shave: 'none',
      outfitName: '',          // nom de la tenue et position (pour la retrouver dans la bibliothèque de l'accueil)
      gut: 0,                  // intestin : 0 non entraîné, 0.5 habitué, 1 très entraîné (absorption des glucides en course)
      ftp: 250, cp: '', wPrime: '', pmax: '', records: {},
      division: '',      // catégorie de l'athlète pour le graphique en toile d'araignée : '' = d'après ses watts par kilo, ou 'pro', 'elite', 'cat1' … 'cat4', 'leisure' (page Athlète)
      cdaRoad: '', cdaSprint: '', cdaTT: '',   // CdA du corps seul (m²), sans vélo ni tenue : route, sprint, contre-la-montre ; '' = estimé d'après la taille et le poids (physics.bodyCda)
      // carte athlète du modèle physiologique (metabo.js FIELDS) : '' = valeur estimée d'après le profil
      physio: physioDefaults(),
    },
    bike: {
      name: '',                // nom du vélo (pour le retrouver dans la bibliothèque de l'accueil)
      weight: 8.5, load: 1.5, frame: 'road', wheels: 'low', cdaAdjust: 0, cdaOverride: '',
      tire: 'road', crrCustom: 0.004, drivetrain: 'clean', effCustom: 97, wheelMass: 2.2, spinMaxKmh: 65, shoes: 'road',
    },
    env: { temperature: 20 },
    // météo : heure de départ locale, prévisions récupérées (instantané figé), pour quoi elles ont été récupérées
    // source : 'api' (prévisions Open-Meteo) ou 'custom' (portions saisies à la main : `custom`, plus les portions de vent `winds`) ;
    // dans les deux cas `snapshot` est l'instantané que lisent les simulations
    weather: { enabled: false, source: 'api', startAt: '', snapshot: null, utcOffset: 0, fetchedAt: 0, fetchedFor: '',
      custom: { baseT: 20, temp: [], rain: [] } },
    perf: { startSpeedKmh: 0, cornering: 'normal', vmaxKmh: 80, formPct: 100, formRef: 'athlete', algo: 'hybrid', // algorithme par défaut : hybride (analytique + descente de gradient, on garde le meilleur)
      physio: false },        // stratégie vérifiée sur le modèle physiologique (metabo.js) : désactivée par défaut
    game: {
      timeScale: 5, ghost: true, follow: true,
      celSeen: [],             // célébrations de victoire déjà tirées (rollout.js, pick) : pas deux fois la même tant que toutes n'ont pas été vues
      countdown: 5,            // décompte avant le départ (s, temps réel ; 0 : aucun), affiché sur l'écran de course
      bots: 3, botLevel: 'equal', field: '', events: true, form: true, fuel: true, pullSec: 30,
      // niveau de réalisme : 'arcade' (effort, endurance = glycogène, effort court = W′ ; ni chaleur, ni hydratation ; dépasser la courbe record use le W′ plus vite)
      // ou 'simulation' (le modèle complet, selon les options ci-dessous)
      realism: 'simulation',
      // Course 3D : trajectoire du coureur piloté : 'auto' (pilote automatique, à la corde) ou 'manual'
      // (le joueur la pilote : flèches, manette, gyroscope, contrôleurs VR ; il freine lui-même), voir engine/steer.js
      steer: 'auto',
      steerAid: '',            // aide au pilotage en trajectoire manuelle : 'none', 'light', 'full' (handling.AIDS) ; '' : selon l'appareil (légère sur téléphone, aucune sinon)
      roadGuard: false,        // aide « Rester sur la route », en trajectoire manuelle : freine avant les virages pris trop vite, garde le vélo sur la chaussée
      team: { on: false, team: '', riders: [], plans: {}, opp: 9, size: 8, field: '' }, // mode équipe : l'équipe du World Tour que le joueur gère, ses coureurs et leurs plans (team-game.js)
      strategy: true,         // stratégies des coureurs virtuels : rôles, objectifs, et équipes en mode équipe (strategy.js) ; sans elles, les coureurs d'avant
      source: 'avatar',        // présence dans la course (presence.js) : avatar ou home-trainer (watts mesurés)
      trainerSim: true,        // home-trainer FTMS : il reçoit la pente, le vent et l'abri du peloton
      northUp: false,          // carte : nord en haut (boussole) ; sinon elle suit l'orientation du cycliste, comme le compteur
      peloton: true,           // peloton en deux dimensions : coureurs côte à côte sur la largeur de la route, éventails (peloton.js) ; toujours vrai
      grip: true,              // physique des virages : inclinaison, adhérence des pneus, glissades (handling.js) ; toujours vraie, les défis et directs déjà créés gardent leur règle
      posture: true,           // position en course : relevé, bras fléchis, mains en bas… et son effet sur l'air (posture.js) ; toujours vraie, même remarque
      physio: true,            // modèle physiologique (avec l'alimentation) : glycogène par fibres, glycémie, chaleur, eau, fatigue, caféine
      fx: true,                // animations météo sur la carte (pluie, battement des manches à air)
      pick: { route: '', athlete: '', bike: '', outfit: '' },   // jeux : éléments de la bibliothèque choisis (identifiants ; '' : réglages par défaut, ou le premier proposé)
      jersey: '', paint: '',   // couleurs du maillot et du cadre du joueur ('' : celles d'origine)
      maillot: '',             // maillot d'équipe porté par le joueur (engine/maillots.js ; '' : une couleur unie)
      gearEdit: {},            // matériel modifié sur la vue 3D (catégorie du catalogue, ou 'position' → article), repris après chaque choix (gear-edit.js)
      weatherMode: 'random',   // jeux : météo 'random' (aléatoire évolutive) ou 'date' (celle d'un jour et d'une heure)
      weatherSeed: 0,          // jeux : graine du temps aléatoire
      // limites en « Dans les roues » / « Suivre les attaques » (en %) : on se laisse décrocher plutôt que de passer sous ce W′ (0 : aucune limite)
      // ou de dépasser cette part de la courbe de puissance record (100 : aucune limite)
      followW: 0, followPpr: 100,
      // matériel emporté avec l'option « Alimentation et hydratation » : contenu de chaque emplacement (bidons 1 à 3, camelback ; vide = pas de contenant :
      // eau, hypo, iso, hyper) et nombre de chaque aliment dans les poches (voir fuel.js)
      kit: { slots: ['iso', 'iso', '', ''], items: { gel: 3, gelglu: 0, gelplus: 0, bar: 2, barmini: 0 } },
      // mêmes limites pour mener un relais : on laisse le relais dès qu'elles sont atteintes
      relayW: 0, relayPpr: 100,
      // vitesse du temps : retour à ×1 ou pause aux évènements (slowdown.js : slowArcade et slowSim, puis un choix, une durée et une pause par cas)
      ...(PYR.slowdown ? PYR.slowdown.defaults() : {}),
    },
    // compteur (Compteur/index.html) : plan de puissance suivi (compact, voir ride.js ; il voyage avec le projet exporté vers le téléphone), matériel emporté,
    // réglages des alertes et du recalcul automatique, mode démo
    ride: {
      plan: null, planInfo: null,
      kit: { slots: ['iso', 'iso', '', ''], items: { gel: 3, gelglu: 0, gelplus: 0, bar: 2, barmini: 0 } },
      cfg: { auto: true, sens: 'normal', gapTau: 8, sound: true, vibrate: true, voice: false, lookahead: 10, altAlpha: 0.3, powerAvg: 3, weatherMin: 15, mapProfile: true, mixed: false, physio: true,
        view: 'map', powerView: 'gauge', baseMap: 'osm' },       // compteur : dernière vue regardée (map, pow, body, mix) ; consigne de la vue Puissance (gauge : jauge, dial : cadran)
      demo: { speed: 5, bias: 0 },
    },
    shop: {},                // magasin : article acheté par catégorie (cadre, roues…)
    challenges: {},          // défis en différé (id → défi)
    challengesAdopted: false, // ceux des anciens jeux (carte 2D, cartoon) ont été repris
    activeChallenge: null,
    // chartH : hauteurs de graphiques réglées par l'utilisateur, en px — « graphique » ou « graphique:panneau » → hauteur
    // curveScale / curveYScale : échelle des durées / des puissances de la courbe de puissance record (page Athlète) : 'log' ou 'lin'
    // poi : surcouches de la carte cochées (water, bakery, cafe : points d'eau, boulangeries, cafés)
    ui: { tab: 'route', baseLayer: null, poi: { water: false, bakery: false, cafe: false }, center: null, zoom: null, shopPage: 'bike', chartH: {}, curveScale: 'log', curveYScale: 'log',
      // page Athlète : sortie simulée du modèle physiologique (durée h, intensité % CP2, glucides g/h, boisson mL/h, sodium mmol/L,
      // température °C, humidité %, soleil W/m², altitude m, caféine mg/kg)
      physSim: { h: 4, pct: 70, cho: 60, fluid: 500, na: 20, T: 20, rh: 50, sun: 300, alt: 200, caf: 0 },
      // magasin : le vélo en 3D (vitrine du monde 3D) ou en photos
      shopView: '3d',
      // éléments du HUD superposé à la vue 3D (Commun/js/jeu/hud3d.js), chacun désactivable dans le menu (Échap)
      hud3d: { redEdge: true, vibe: true, hr: true, power: true, draft: true, speed: true, grade: true, togo: true, dials: true, rank: true, time: false, point: false, wx: false, banner: true },
      // distance affichée en bas du HUD : restante ('rest') ou parcourue ('done') ; un toucher dessus passe de l'une à l'autre
      hudDist: 'rest' },
  });

  const listeners = Object.create(null);

  const store = {
    state: defaults(),
    profile: null,   // profil du parcours (dérivé du tracé, non persisté)
    plan: null,      // stratégie optimale calculée (non persistée)
    planStale: false,

    on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    emit(evt, data) {
      for (const fn of listeners[evt] || []) {
        try { fn(data); } catch (e) { console.error(`[${evt}]`, e); }
      }
    },

    get(path) {
      return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), this.state);
    },

    /** Modifie une valeur (« rider.age ») puis notifie la section (« rider ») et sauvegarde. */
    set(path, value, silent) {
      const keys = path.split('.');
      let o = this.state;
      for (let i = 0; i < keys.length - 1; i++) {
        if (!o[keys[i]] || typeof o[keys[i]] !== 'object') o[keys[i]] = {};   // ex. carte athlète absente d'un athlète d'une ancienne bibliothèque
        o = o[keys[i]];
      }
      o[keys[keys.length - 1]] = value;
      if (path === 'rider.birthDate') syncAge(this.state.rider);
      if (!silent) this.emit(EVENT_OF[path] || keys[0], { path, value });
      this.save();
    },

    save: PYR.util.debounce(function () { store.saveNow(); }, 400),

    saveNow() {
      try {
        const json = JSON.stringify(serialize(this.state));
        if (PYR.kv.getItem(KEY) !== json) localStorage.setItem(MTIME_KEY, String(Date.now()));     // une écriture sans changement (ouverture de l'éditeur) ne rajeunit pas le projet
        PYR.kv.setItem(KEY, json);
        if (PYR.appId === 'pro' && PYR.cloud) PYR.cloud.pushSoon();     // les jeux et le compteur le lisent dans Dropbox
      } catch (e) {
        console.warn('Sauvegarde locale impossible', e);
        const now = Date.now();
        if (PYR.dom && PYR.dom.toast && now - (this._warnedAt || 0) > 60000) {      // au plus un message par minute
          this._warnedAt = now;
          PYR.dom.toast(e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014) ? trad('Sauvegarde impossible : l\'espace de stockage du navigateur est plein (parcours très long ?).') : trad('Sauvegarde locale impossible.'), 'error');
        }
      }
    },

    load() {
      try {
        const raw = PYR.kv.getItem(KEY);
        if (raw) this.state = sanitize(merge(defaults(), upgrade(JSON.parse(raw))));
      } catch (e) {
        console.warn('Lecture de la sauvegarde impossible', e);
        this.state = defaults();
      }
      if (PYR.appId === 'jeu3dr') adoptChallenges(this.state);
    },

    reset() {
      this.state = defaults();
      this.plan = null;
      try { PYR.kv.removeItem(KEY); localStorage.removeItem(MTIME_KEY); } catch (e) { /* stockage indisponible */ }
    },

    exportProject() {
      return JSON.stringify(Object.assign({ app: 'PaceYourRide', exportedAt: new Date().toISOString() }, serialize(this.state)));
    },

    importProject(obj) {
      if (!obj || typeof obj !== 'object' || !obj.route) throw new Error(trad('Fichier de projet invalide'));
      this.state = sanitize(merge(defaults(), upgrade(obj)));
      this.plan = null;
      this.saveNow();
    },

    /** Parcours complet lu d'un fichier (GPX enrichi, Commun/js/core/route-file.js) : il remplace le tracé, les sprints et les côtes, les ravitaillements,
     *  les revêtements, le vent, la météo et la largeur de route du projet (ce qui manque repart des valeurs par défaut), champs vérifiés comme
     *  à l'ouverture ; le cycliste, l'équipement et les réglages sont conservés. */
    importRoute(data) {
      if (!data || typeof data !== 'object' || !data.route) throw new Error(trad('Fichier de parcours invalide'));
      const s = serialize(this.state);
      PYR.library.startRoute(s);
      PYR.library.apply('route', s, data);
      this.state = sanitize(merge(defaults(), upgrade(s)));
      this.plan = null;
      this.saveNow();
    },

    /** Profil du cycliste seul (identité, morphologie, intestin, seuils, records) : un petit fichier à garder ou à échanger. La tenue et la position (page Équipements) n'en font pas partie. */
    exportRider() {
      const rider = cleanRider(this.state.rider);
      for (const k of EQUIPMENT_KEYS) delete rider[k];
      return JSON.stringify({ app: 'PaceYourRide', kind: 'rider', version: 1, exportedAt: new Date().toISOString(), rider });
    },

    /** Charge un profil exporté (ou le cycliste d'un projet complet) : champs vérifiés, le reste du projet est conservé, tenue et position comprises. Renvoie le profil retenu. */
    importRider(obj) {
      const src = obj && typeof obj === 'object' && obj.rider && typeof obj.rider === 'object' ? obj.rider : null;
      if (!src || obj.kind === 'challenge') throw new Error(trad('Fichier de profil invalide'));
      const rider = cleanRider(src);
      for (const k of EQUIPMENT_KEYS) { if (this.state.rider[k] === undefined) delete rider[k]; else rider[k] = this.state.rider[k]; }
      this.state.rider = rider;
      this.plan = null;
      this.emit('rider', { path: 'rider' });
      this.saveNow();
      return this.state.rider;
    },
  };

  /** Défis lancés dans les anciens jeux (carte 2D, cartoon) : repris une fois, sans toucher à leurs sauvegardes. */
  function adoptChallenges(state) {
    if (state.challengesAdopted) return;
    state.challengesAdopted = true;
    for (const ns of ['paceyourride.jeu3d', 'paceyourride.jeu2d']) {
      try {
        const old = (JSON.parse(PYR.kv.getItem(ns + '.v1')) || {}).challenges || {};
        for (const id of Object.keys(old)) if (!Object.prototype.hasOwnProperty.call(state.challenges, id)) state.challenges[id] = old[id];
      } catch (e) { /* pas de partie de ce jeu, ou illisible */ }
    }
  }

  /** Sauvegarde d'avant la « forme » : l'ancienne marge de sécurité (%) devient une forme de 100 − marge. Et le retour à ×1 d'avant le choix par évènement. */
  function upgrade(obj) {
    const p = obj && obj.perf;
    if (p && typeof p === 'object' && p.formPct === undefined && p.marginPct !== undefined) p.formPct = 100 - (Number(p.marginPct) || 0);
    if (obj && obj.game && PYR.slowdown) PYR.slowdown.upgrade(obj.game);
    return obj;
  }

  /** L'âge se déduit de la date de naissance (recalculé à chaque ouverture) ; une date invalide est abandonnée, l'âge gardé. */
  function syncAge(rider) {
    if (!rider) return;
    const a = PYR.util.ageFrom(rider.birthDate);
    if (a === null) { rider.birthDate = ''; return; }
    rider.age = Math.min(99, Math.max(8, a));
  }

  /** Profil d'un fichier importé : chaque champ est vérifié (bornes des champs de l'onglet, identifiants connus), sinon il garde sa valeur par défaut. */
  function cleanRider(src) {
    const r = defaults().rider;
    const num = (v, min, max, dflt, int) => {
      if (v === '' || v === null || v === undefined || !Number.isFinite(Number(v))) return dflt;
      const x = Math.min(max, Math.max(min, Number(v)));
      return int ? Math.round(x) : Math.round(x * 100) / 100;
    };
    const pick = (v, list, dflt) => (Array.isArray(list) && list.some((o) => o.id === v) ? v : dflt);
    const Ph = PYR.physics || {};
    r.name = typeof src.name === 'string' ? src.name.slice(0, 30) : '';
    r.avatar = PYR.avatar ? PYR.avatar.clean(src.avatar) : '';
    r.sex = src.sex === 'f' ? 'f' : 'm';
    r.birthDate = PYR.util.ageFrom(src.birthDate) !== null ? String(src.birthDate) : '';
    r.age = num(src.age, 8, 99, r.age, true);
    syncAge(r);
    r.weight = num(src.weight, 25, 200, r.weight);
    r.height = num(src.height, 120, 230, r.height, true);
    r.position = pick(src.position, Ph.POSITIONS, r.position);
    r.helmet = pick(src.helmet, Ph.HELMETS, r.helmet);
    r.clothing = pick(src.clothing, Ph.CLOTHING, r.clothing);
    r.glasses = pick(src.glasses, Ph.GLASSES, r.glasses);
    r.socks = pick(src.socks, Ph.SOCKS, r.socks);
    r.shave = pick(src.shave, Ph.SHAVE, r.shave);
    r.gut = num(src.gut, 0, 1, 0);
    if (PYR.fuel) {
      const lv = PYR.fuel.GUT_LEVELS.map((l) => l.value);   // un niveau proposé : le plus proche
      r.gut = lv.reduce((best, x) => (Math.abs(x - r.gut) < Math.abs(best - r.gut) ? x : best), lv[0]);
    }
    r.ftp = num(src.ftp, 50, 600, r.ftp, true);
    r.cp = num(src.cp, 50, 600, '', true);
    r.wPrime = num(src.wPrime, 2, 60, '');
    r.pmax = num(src.pmax, 100, 3000, '', true);
    const cda = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null && Number(v) > 0.05 && Number(v) < 1 ? Math.round(Number(v) * 1000) / 1000 : '');
    r.division = ['pro', 'elite', 'cat1', 'cat2', 'cat3', 'cat4', 'leisure'].includes(src.division) ? src.division : '';
    r.cdaRoad = cda(src.cdaRoad); r.cdaSprint = cda(src.cdaSprint); r.cdaTT = cda(src.cdaTT);
    const durations = PYR.physio ? PYR.physio.DURATIONS : null;
    if (src.records && typeof src.records === 'object') {
      for (const k of Object.keys(src.records)) {
        const d = Number(k), p = Number(src.records[k]);
        if (p >= 10 && p <= 3000 && Number.isFinite(d) && (!durations || durations.includes(d))) r.records[d] = Math.round(p);
      }
    }
    r.physio = cleanPhysio(src.physio);
    return r;
  }

  /** Carte athlète du modèle physiologique : chaque champ connu, borné à ses limites (metabo.FIELDS), sinon vide (estimé). */
  function cleanPhysio(src) {
    const out = physioDefaults();
    if (!src || typeof src !== 'object') return out;
    const F = PYR.metabo ? PYR.metabo.FIELD : null;
    for (const k of PHYSIO_KEYS) {
      const v = src[k];
      if (v === '' || v === null || v === undefined || !Number.isFinite(Number(v))) continue;
      const f = F && F[k];
      out[k] = f ? Math.min(f.max, Math.max(f.min, Number(v))) : Number(v);
    }
    return out;
  }

  /** Instantané météo relu de la sauvegarde ou d'un projet importé : vérifié, sinon abandonné. */
  function sanitize(state) {
    state.ui.chartH = cleanChartH(state.ui.chartH);
    // le mode jeu roule toujours en peloton 2D : deux coureurs ne s'y chevauchent jamais (l'ancienne option « en file » les superposait)
    state.game.peloton = true;
    state.game.grip = true;
    state.game.posture = true;
    if (!['', 'none', 'light', 'full'].includes(state.game.steerAid)) state.game.steerAid = '';
    state.game.roadGuard = state.game.roadGuard === true;
    if (state.game.source === 'road') state.game.source = 'avatar';
    if (state.game.steer === 'wide') state.game.steer = 'auto';            // Course 3D : la trajectoire « large » n'est plus proposée      // le GPS n'est plus proposé dans les jeux : le Compteur rejoint la partie
    if (state.perf.formRef !== 'form') state.perf.formRef = 'athlete';
    syncAge(state.rider);
    state.checkpoints = cleanCheckpoints(state.checkpoints);
    state.feedZones = cleanFeedZones(state.feedZones);
    cleanRide(state.ride);
    const w = state.weather;
    if (w) {
      if (w.source !== 'custom') w.source = 'api';
      w.custom = cleanCustomWeather(w.custom);
    }
    if (w && w.snapshot) {
      if (typeof w.snapshot.off !== 'number') w.snapshot.off = Number(w.utcOffset) || 0; // sauvegarde d'avant l'ajout du décalage horaire
      w.snapshot = PYR.weather ? PYR.weather.normalize(w.snapshot) : null;
      if (!w.snapshot) { w.fetchedAt = 0; w.fetchedFor = ''; }
    }
    return state;
  }

  /** Portions de température et de pluie de la météo personnalisée : champs vérifiés et bornés, éléments invalides abandonnés. */
  function cleanCustomWeather(src) {
    const c = src && typeof src === 'object' ? src : {};
    const km = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) <= 2000 ? Math.round(Number(x) * 100) / 100 : null);
    const list = (arr, field, min, max, dflt) => {
      const out = [];
      for (const it of Array.isArray(arr) ? arr.slice(0, 1000) : []) {      // garde-fou contre des données corrompues, pas une limite d'usage
        if (!it || typeof it !== 'object') continue;
        let a = km(it.startKm), b = km(it.endKm);
        if (a === null || b === null) continue;
        if (b < a) [a, b] = [b, a];
        const v = Number.isFinite(Number(it[field])) && it[field] !== '' ? Math.min(max, Math.max(min, Number(it[field]))) : dflt;
        out.push({ id: String(it.id || PYR.util.uid()).slice(0, 20), startKm: a, endKm: b, [field]: Math.round(v * 10) / 10 });
      }
      return out;
    };
    const baseT = Number.isFinite(Number(c.baseT)) && c.baseT !== '' ? Math.min(45, Math.max(-20, Number(c.baseT))) : 20;
    const out = { baseT, temp: list(c.temp, 'T', -30, 55, 20), rain: list(c.rain, 'rain', 0, 100, 1) };
    const all = PYR.weather ? PYR.weather.everywhere(c) : { rain: 0, wind: null };
    if (all.rain > 0) out.baseRain = all.rain;
    if (all.wind) out.baseWind = all.wind;
    return out;
  }

  /** Page « Sortie » d'une sauvegarde ou d'un projet importé : plan, matériel et réglages vérifiés. */
  function cleanRide(r) {
    const p = r.plan;
    if (p && !(Array.isArray(p.s) && Array.isArray(p.P) && Array.isArray(p.w) && p.s.length > 1 && p.s.length <= 60000 && p.P.length === p.s.length - 1 && p.w.length === p.s.length
      && Number.isFinite(p.tF) && Number.isFinite(p.L))) { r.plan = null; r.planInfo = null; }
    if (PYR.fuel) r.kit = PYR.fuel.normKit(r.kit);
    const c = r.cfg;
    c.auto = !!c.auto; c.sound = !!c.sound; c.vibrate = !!c.vibrate; c.voice = !!c.voice;
    if (!['low', 'normal', 'high'].includes(c.sens)) c.sens = 'normal';
    c.gapTau = Math.min(30, Math.max(3, Number(c.gapTau) || 8));
    c.lookahead = Math.min(30, Math.max(0, Number(c.lookahead) || 0));
    c.powerAvg = Math.min(60, Math.max(1, Math.round(Number(c.powerAvg) || 3)));
    c.weatherMin = [5, 15, 30, 60].includes(Number(c.weatherMin)) ? Number(c.weatherMin) : 15;      // période de mise à jour de la météo pendant la sortie (min)
    c.baseMap = typeof c.baseMap === 'string' && c.baseMap ? c.baseMap : 'osm';      // fond de carte du compteur (identifiant de map.js) : OpenStreetMap par défaut
    c.mapProfile = c.mapProfile !== false; c.mixed = !!c.mixed; c.physio = c.physio !== false;
    delete c.map; delete c.mapRotate; delete c.mapSize;      // anciens réglages : la carte est toujours affichée, orientée dans le sens de la marche
    c.altAlpha = c.altAlpha === undefined ? 0.3 : Math.min(1, Math.max(0, Number(c.altAlpha) || 0));
    r.demo.speed = [1, 5, 10, 20, 50].includes(Number(r.demo.speed)) ? Number(r.demo.speed) : 5;
    r.demo.bias = Math.min(40, Math.max(-40, Number(r.demo.bias) || 0));
  }

  /** Hauteurs de graphiques d'une sauvegarde ou d'un projet importé : clés et valeurs vérifiées (30 à 900 px). */
  function cleanChartH(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    for (const k of Object.keys(obj).slice(0, 40)) {
      const v = Number(obj[k]);
      if (/^[a-z][a-z0-9]{0,15}(:[a-z0-9]{1,15})?$/.test(k) && Number.isFinite(v)) out[k] = Math.round(Math.min(900, Math.max(30, v)));
    }
    return out;
  }

  /** Sprints et côtes d'une sauvegarde ou d'un projet importé : champs vérifiés, éléments invalides abandonnés. */
  function cleanCheckpoints(list) {
    const km = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Math.round(Number(x) * 1000) / 1000 : null);
    const out = [];
    for (const it of Array.isArray(list) ? list.slice(0, 60) : []) {
      if (!it || (it.type !== 'sprint' && it.type !== 'kom' && it.type !== 'finish') || km(it.km) === null || km(it.km) === 0) continue;
      const cp = { id: String(it.id || PYR.util.uid()).slice(0, 20), type: it.type, km: km(it.km) };
      if (it.type === 'kom') {
        cp.startKm = Math.min(km(it.startKm) || 0, cp.km);
        cp.cat = PYR.classif && PYR.classif.catOf(it.cat) ? String(it.cat) : '4';
      }
      const pts = PYR.classif ? PYR.classif.cleanPts(it.pts) : null;
      if (pts) cp.pts = pts;
      if (PYR.classif) PYR.classif.extras(cp, it);
      out.push(cp);
    }
    return out;
  }

  /** Zones de ravitaillement d'une sauvegarde ou d'un projet importé : vérifiées (début avant fin), les invalides sont abandonnées. */
  function cleanFeedZones(list) {
    const km = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Math.round(Number(x) * 1000) / 1000 : null);
    const out = [];
    for (const it of Array.isArray(list) ? list.slice(0, 60) : []) {
      if (!it) continue;
      const a = km(it.startKm), b = km(it.endKm);
      if (a === null || b === null || b - a < 0.05) continue;
      out.push({ id: String(it.id || PYR.util.uid()).slice(0, 20), startKm: a, endKm: b });
    }
    return out;
  }

  /** Arrondit les coordonnées pour alléger la sauvegarde. */
  function serialize(state) {
    const s = JSON.parse(JSON.stringify(Object.assign({}, state, { route: undefined })));
    s.route = {
      mode: state.route.mode,
      name: String(state.route.name || '').slice(0, 60),
      fixed: state.route.fixed || null,
      waypoints: state.route.waypoints.map((w) => ({ lat: +w.lat.toFixed(6), lng: +w.lng.toFixed(6) })),
      legs: state.route.legs.map((l) => ({
        mode: l.mode,
        coords: l.coords ? PYR.util.thinCoords(l.coords).map((c) => [+c[0].toFixed(6), +c[1].toFixed(6), c[2] === null || c[2] === undefined ? null : +(+c[2]).toFixed(1)]) : null,
      })),
    };
    if (state.route.fiction) s.route.fiction = true;      // lieu inventé (parcours du jeu) : pas de carte réelle sous lui
    return s;
  }

  /** Fusion récursive : les clés inconnues de la sauvegarde sont ignorées, les manquantes gardent leur défaut. */
  function merge(base, src) {
    if (!src || typeof src !== 'object') return base;
    for (const k of Object.keys(base)) {
      if (!(k in src)) continue;
      const b = base[k], v = src[k];
      if (Array.isArray(b)) base[k] = Array.isArray(v) ? v : b;
      else if (b && typeof b === 'object') base[k] = merge(b, v);
      else base[k] = v;
    }
    // objets « ouverts » (records de puissance, défis)
    if (src.records && typeof src.records === 'object' && base.records) base.records = Object.assign({}, src.records);
    if (src.challenges && typeof src.challenges === 'object' && base.challenges) base.challenges = Object.assign({}, src.challenges);
    if (src.shop && typeof src.shop === 'object' && base.shop) base.shop = Object.assign({}, src.shop);
    if (src.chartH && typeof src.chartH === 'object' && base.chartH) base.chartH = Object.assign({}, src.chartH);
    if ('fixed' in base && src.fixed && typeof src.fixed === 'object') base.fixed = src.fixed;
    if ('fixed' in base && src.fiction === true) base.fiction = true;
    // météo du parcours : le vent et la pluie de partout ne sont écrits que s'il y en a
    if ('baseT' in base) for (const k of ['baseRain', 'baseWind']) if (src[k] !== undefined) base[k] = src[k];
    return base;
  }

  PYR.store = store;
})(globalThis.PYR = globalThis.PYR || {});
