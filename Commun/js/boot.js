/* author : Hugo Joudrier-Faure */
/* PaceYourRide — chargement d'une page des applications : les scripts, dans l'ordre, depuis la racine du site quelle que soit la
 * profondeur de la page, puis le démarrage (Commun/js/app.js, le dernier de la liste).
 * Le site est fait de quatre applications indépendantes qui ne s'échangent leurs données que par Dropbox (Commun/js/core/cloud.js) :
 *   pro       PaceYourRide/   tracé des parcours, athlètes, équipements, pacing optimal (la seule qui écrit la bibliothèque)
 *   jeu3dr    VirtualRide3DRealiste/  le jeu : réglages de la partie, puis la course dans un monde 3D animé ou réaliste (du téléphone au PC : VirtualRide3DRealiste/monde/)
 *   piste     VirtualRide3DRealiste/piste.html  la course dans le vélodrome (keirin, omnium, course aux points…)
 *   compteur  Compteur/       le compteur de la vraie sortie
 *   jouer     Jouer/          l'écran de jeu : parcours, coureur, tenue et vélo, adversaires, style, pédales et réglages ; il ouvre la course du style choisi
 *   editeur   Editeur/        l'éditeur : créer et modifier ses parcours et ses athlètes, ouvert depuis l'accueil et le menu du site
 *   trace     PaceYourRide/parcours.html?editeur=…  la page Parcours de Pace Your Ride, ouverte par l'éditeur sur un parcours de la bibliothèque (Commun/js/ui/route-draft.js)
 *   portail   (racine)        la page d'accueil : les cinq portes (jouer, s'entraîner, éditeur, préparer, rouler)
 * La page dit laquelle elle est avec l'attribut data-app de la balise qui charge ce fichier, en fin de corps :
 *   <script src="../Commun/js/boot.js" data-app="jeu3dr"></script>
 * PYR.root : adresse de la racine du site (avec la barre finale) ; PYR.appId, PYR.appDir : l'application et son dossier ;
 * PYR.storageNs : préfixe des clés du stockage local de l'application (voir Commun/js/core/store.js). */
(function () {
  'use strict';

  trad.page();   // la page en anglais, si c'est la langue choisie (Commun/js/core/langue.js, chargé dans <head>)

  const ENGINE = [
    'Commun/vendor/leaflet/leaflet.js',
    // moteur (aussi chargé par les tests Node : tests/helpers.js)
    'Commun/js/core/util.js', 'Commun/js/engine/physio.js', 'Commun/js/engine/benchmarks.js', 'Commun/js/engine/physics.js', 'Commun/js/engine/weather.js', 'Commun/js/engine/course.js',
    'Commun/js/engine/sim.js', 'Commun/js/engine/optimizer.js', 'Commun/js/engine/gradient.js', 'Commun/js/engine/draft.js', 'Commun/js/engine/steer.js', 'Commun/js/engine/handling.js', 'Commun/js/engine/peloton.js', 'Commun/js/engine/posture.js', 'Commun/js/engine/tilt.js',
    'Commun/js/engine/metabo.js', 'Commun/js/engine/rider-radar.js', 'Commun/js/engine/fuel.js', 'Commun/js/engine/classif.js', 'Commun/js/engine/feed.js', 'Commun/js/engine/tactics.js', 'Commun/js/engine/strategy.js',
    'Commun/js/engine/slowdown.js', 'Commun/js/engine/rollout.js', 'Commun/js/engine/race.js', 'Commun/js/engine/catalog.js', 'Commun/js/engine/gear-kit.js', 'Commun/js/engine/pros.js', 'Commun/js/engine/maillots.js', 'Commun/js/engine/team-game.js', 'Commun/js/engine/plan-gpx.js', 'Commun/js/engine/plan-workout.js',
    'Commun/js/engine/activity.js', 'Commun/js/engine/nutrition.js', 'Commun/js/engine/ride.js', 'Commun/js/engine/ride-mixed.js', 'Commun/js/engine/activity-export.js',
    'Commun/js/engine/replay.js', 'Commun/js/engine/history.js', 'Commun/js/engine/nav.js', 'Commun/js/engine/presence.js',
    // état, stockage, échanges
    'Commun/js/core/dom.js', 'Commun/js/core/plein.js', 'Commun/js/core/avatar.js', 'Commun/js/core/codec.js', 'Commun/js/core/zip.js', 'Commun/js/core/race-data.js', 'Commun/js/core/store.js',
    'Commun/js/core/library.js', 'Commun/js/core/cloud.js', 'Commun/js/core/lib-cache.js', 'Commun/js/core/route-file.js', 'Commun/js/core/surface-osm.js',
  ];

  // interface commune aux applications : carte, graphiques, météo, capteurs, calcul des entrées de simulation, plan enregistré
  const SHARED_UI = [
    'Commun/js/ui/services.js', 'Commun/js/engine/trace.js', 'Commun/js/ui/route-model.js', 'Commun/js/ui/charts.js', 'Commun/js/ui/chart-config.js', 'Commun/js/ui/map-poi.js', 'Commun/js/ui/map.js',
    'Commun/js/ui/classif-view.js', 'Commun/js/ui/tab-weather.js', 'Commun/js/ui/weather-fx.js', 'Commun/js/ui/sensors.js', 'Commun/js/ui/gear-art.js',
    'Commun/js/ui/sim-inputs.js', 'Commun/js/ui/plan-link.js', 'Commun/js/ui/map-tile.js', 'Commun/js/ui/route-thumb.js', 'Commun/js/ui/pro-photo.js', 'Commun/js/ui/route-profil.js', 'Commun/js/ui/lib-pick.js',
  ];

  // entraînement : la séance, les séances livrées, le journal, le scénario qui en fait une course et le dessin en barres
  const TRAIN = ['Commun/js/engine/seance.js', 'Commun/js/engine/seances-base.js', 'Commun/js/engine/journal.js', 'Commun/js/jeu/scenario.js', 'Commun/js/jeu/seance-vue.js'];

  // la course : la page de réglages et l'écran de jeu plein écran (commandes de la trajectoire manuelle : steer-input.js ; HUD superposé : hud3d.js)
  const GAME_UI = [
    'Commun/vendor/qrcode-generator/qrcode.js', 'Commun/js/monde/demo-routes.js', ...TRAIN, 'Commun/js/jeu/world-tour.js', 'Commun/js/engine/pistards.js', 'Commun/js/jeu/partie.js', 'Commun/js/jeu/coach-voix.js', 'Commun/js/jeu/coach.js',
    'Commun/js/jeu/film.js', 'Commun/js/jeu/view3d.js', 'Commun/js/jeu/game-source.js', 'Commun/js/jeu/gear-edit.js', 'Commun/js/jeu/game-setup.js', 'Commun/js/jeu/team-setup.js', 'Commun/js/jeu/team-panel.js', 'Commun/js/jeu/tab-game.js', 'Commun/js/jeu/game-mobile.js',
    'Commun/js/jeu/challenges.js', 'Commun/js/jeu/qr.js', 'Commun/js/jeu/relay.js', 'Commun/js/jeu/live.js', 'Commun/js/jeu/graphismes.js', 'Commun/js/jeu/reglages.js', 'Commun/js/jeu/steer-input.js', 'Commun/js/jeu/cam-menu.js', 'Commun/js/jeu/reglages-vue.js', 'Commun/js/jeu/menu-course.js', 'Commun/js/jeu/hud3d.js',
  ];

  // la piste : géométrie, course, règles, tactique, pistards, omnium et tournoi (tests : tests/piste.js)
  const PISTE = ['velodrome', 'piste-course', 'piste-regles', 'piste-tactique', 'pistards', 'piste-concours'].map((f) => `Commun/js/engine/${f}.js`);

  // pages légères : la bibliothèque, les coureurs du World Tour, les vignettes et Dropbox, sans le moteur de course
  const BASE = ['Commun/vendor/leaflet/leaflet.js', 'Commun/js/core/util.js', 'Commun/js/engine/physics.js', 'Commun/js/engine/classif.js', 'Commun/js/engine/physio.js', 'Commun/js/engine/benchmarks.js',
    'Commun/js/engine/catalog.js', 'Commun/js/engine/metabo.js', 'Commun/js/engine/pros.js', 'Commun/js/engine/maillots.js', 'Commun/js/engine/rider-radar.js', 'Commun/js/core/dom.js', 'Commun/js/core/plein.js', 'Commun/js/core/avatar.js', 'Commun/js/core/library.js', 'Commun/js/core/cloud.js', 'Commun/js/core/lib-cache.js', 'Commun/js/core/route-file.js',
    'Commun/js/ui/services.js', 'Commun/js/ui/map-tile.js', 'Commun/js/ui/route-thumb.js', 'Commun/js/ui/pro-photo.js', 'Commun/js/ui/route-profil.js', 'Commun/js/ui/lib-pick.js'];
  // scripts de l'accueil de Pace Your Ride (choix du parcours et de l'athlète ; projet en cours ; Dropbox)
  const HOME = BASE.concat(['Commun/js/engine/pistards.js', 'Commun/js/monde/demo-routes.js', 'Commun/js/jeu/partie.js', 'PaceYourRide/js/home.js']);

  const TRACE = ['Commun/js/ui/velo.js', 'PaceYourRide/js/route3d.js', 'PaceYourRide/js/tab-route.js'];      // la page Parcours

  const APPS = {
    pro: {
      dir: 'PaceYourRide', ns: 'paceyourride',
      scripts: ENGINE.concat(SHARED_UI, [
        ...TRACE, 'PaceYourRide/js/rider-physio.js', 'PaceYourRide/js/tab-rider.js', 'PaceYourRide/js/rider-import.js', 'PaceYourRide/js/tab-bike.js',
        'PaceYourRide/js/calibration.js', 'PaceYourRide/js/tab-shop.js', 'PaceYourRide/js/tab-perf.js']),
    },
    trace: { dir: 'PaceYourRide', ns: 'paceyourride.jouer', scripts: ENGINE.concat(SHARED_UI, ['Commun/js/monde/demo-routes.js', 'Commun/js/jeu/partie.js', 'Commun/js/ui/route-draft.js', ...TRACE]) },
    jeu3dr: { dir: 'VirtualRide3DRealiste', ns: 'paceyourride.jeu3dr', scripts: ENGINE.concat(SHARED_UI, GAME_UI) },
    // la course sur piste (VirtualRide3DRealiste/piste.html) : son contrôleur et son écran, sans la carte ni le moteur de la route
    piste: { dir: 'VirtualRide3DRealiste', ns: 'paceyourride.jeu3dr', light: true, scripts: BASE.concat(['Commun/js/engine/gear-kit.js', 'Commun/js/engine/presence.js', 'Commun/js/ui/sensors.js', 'Commun/js/monde/demo-routes.js', 'Commun/js/engine/draft.js', 'Commun/js/engine/peloton.js',
      'Commun/js/engine/rollout.js', 'Commun/js/engine/steer.js', 'Commun/js/engine/tilt.js', ...PISTE, 'Commun/js/jeu/partie.js', 'Commun/js/jeu/graphismes.js', 'Commun/js/jeu/reglages.js', 'Commun/js/jeu/steer-input.js', 'Commun/js/jeu/cam-menu.js', 'Commun/js/jeu/reglages-vue.js', 'Commun/js/jeu/menu-course.js', 'Commun/js/jeu/film.js', 'Commun/js/jeu/piste-suivi.js', 'Commun/js/jeu/hud-piste.js', 'Commun/js/jeu/piste-jeu.js']) },
    // l'écran de jeu (Jouer/) : le choix de la partie, commun à tous les styles, et la course ouverte dedans
    jouer: { dir: 'Jouer', ns: 'paceyourride.jouer', light: true, scripts: BASE.concat(['Commun/js/engine/gear-kit.js', 'Commun/js/ui/gear-art.js', 'Commun/js/engine/team-game.js', 'Commun/js/engine/presence.js', ...PISTE, 'Commun/js/ui/classif-view.js', 'Commun/js/ui/sensors.js', 'Commun/js/monde/demo-routes.js', ...TRAIN, 'Commun/donnees/world-tour/index.js', 'Commun/donnees/world-tour/femmes.js', 'Commun/js/jeu/world-tour.js', 'Commun/js/engine/slowdown.js', 'Commun/js/engine/handling.js', 'Commun/js/jeu/partie.js', 'Commun/js/jeu/graphismes.js', 'Commun/js/jeu/reglages.js', 'Commun/js/core/stockage.js', 'Commun/js/jeu/reglages-vue.js', 'Commun/js/ui/velo.js', 'Commun/js/ui/route-relief.js', 'Commun/js/ui/athletes-filtres.js', 'Commun/js/ui/athletes.js', 'Jouer/jouer-parcours.js', 'Commun/js/ui/fil.js', 'Jouer/jouer-piste.js', 'Jouer/jouer-reglages.js', 'Jouer/jouer.js']) },
    // l'éditeur (Editeur/) : créer, modifier, dupliquer, supprimer ses parcours et ses athlètes ; les modèles du jeu et du World Tour servent de point de départ
    editeur: { dir: 'Editeur', ns: 'paceyourride.jouer', light: true, scripts: BASE.concat(['Commun/js/engine/pistards.js', 'Commun/js/monde/demo-routes.js', 'Commun/donnees/world-tour/index.js', 'Commun/donnees/world-tour/femmes.js', 'Commun/js/jeu/world-tour.js', 'Commun/js/jeu/partie.js', 'Commun/js/ui/route-relief.js', 'Commun/js/engine/fuel.js', 'Commun/js/engine/forge.js', 'Editeur/editeur-valeurs.js', 'Editeur/editeur-courbes.js', 'Editeur/editeur-athlete.js', 'Commun/js/ui/route-draft.js', 'Editeur/editeur-rayons.js', 'Editeur/editeur.js']) },
    // la page S'entraîner (Entrainer/) : séances, éditeur, plan ; « C'est parti » ouvre l'écran de jeu avec la séance choisie
    entrainer: { dir: 'Entrainer', ns: 'paceyourride.jouer', light: true, scripts: BASE.concat(['Commun/js/engine/plan-workout.js', 'Commun/js/monde/demo-routes.js', ...TRAIN, 'Commun/js/engine/plan-entrainement.js', 'Commun/js/engine/seances-science.js', 'Commun/js/engine/pistards.js', 'Commun/js/jeu/world-tour.js', 'Commun/js/jeu/partie.js', 'Entrainer/entrainer.js']) },
    compteur: { dir: 'Compteur', ns: 'paceyourride.compteur', scripts: ENGINE.concat(SHARED_UI, ['Commun/vendor/qrcode-generator/qrcode.js', 'Commun/js/jeu/challenges.js', 'Commun/js/jeu/qr.js', 'Commun/js/jeu/relay.js', 'Commun/js/jeu/live.js',
      'Commun/js/engine/pistards.js', 'Commun/js/ui/route-relief.js', 'Commun/js/ui/athletes-filtres.js', 'Commun/js/ui/athletes.js', 'Commun/js/ui/fil.js', 'Compteur/js/rouler.js', 'Compteur/js/tab-ride.js']) },
    // accueil de PaceYourRide : le projet en cours, le matériel, la météo, la stratégie et la bibliothèque (pas de Commun/js/app.js)
    'pro-home': { dir: 'PaceYourRide', ns: 'paceyourride', light: true, scripts: HOME.concat(['Commun/js/engine/gear-kit.js', 'Commun/js/engine/activity.js', 'Commun/js/ui/gear-art.js', 'Commun/js/ui/velo.js', 'Commun/js/ui/route-relief.js', 'Commun/js/ui/athletes-filtres.js', 'Commun/js/ui/athletes.js', 'Commun/js/ui/fil.js', 'Commun/js/engine/weather.js', 'PaceYourRide/js/projet-meteo.js', 'PaceYourRide/js/projet.js']) },
    // la page d'accueil du site (racine) : les cinq portes, et le retour de la connexion Dropbox (portail.js)
    portail: { dir: '', ns: 'paceyourride', light: true, scripts: BASE.concat(['Commun/js/monde/demo-routes.js', 'Commun/js/jeu/world-tour.js', 'Commun/js/jeu/partie.js', 'Commun/js/portail.js']) },
  };

  const self = document.currentScript;
  // la page Parcours est la même pour Pace Your Ride et pour l'éditeur : l'adresse dit sur quel parcours elle travaille
  const name = self.dataset.app === 'pro' && new URLSearchParams(location.search).has('editeur') ? 'trace' : self.dataset.app;
  const app = APPS[name] || APPS.pro;
  const PYR = globalThis.PYR = globalThis.PYR || {};
  PYR.root = new URL('../..', self.src).href;   // ce fichier est dans Commun/js/
  PYR.appId = name in APPS ? name : 'pro';
  PYR.appDir = app.dir;
  PYR.storageNs = app.ns;

  // l'engrenage de la bannière : les réglages du jeu, ouverts sur place (roue.js va chercher ce qui manque à la page)
  const list = app.scripts.concat(app.light ? [] : ['Commun/js/app.js'], document.querySelector('[data-reglages]') ? ['Commun/js/roue.js'] : []);

  /** Message du démarrage : affiché tout de suite, avant que la page ait ses propres scripts. buttons : [[texte, action]]. Renvoie de quoi le retirer. */
  function notice(text, buttons) {
    const box = document.getElementById('toasts'), t = document.createElement('div');
    t.className = 'toast error'; t.setAttribute('role', 'alert'); t.textContent = text;
    const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px';
    for (const [label, act] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = act; b.style.cssText = 'min-height:44px;padding:0 16px;border:0;border-radius:10px;background:#181428;color:#fff;font:inherit;font-weight:700;cursor:pointer'; row.append(b); }
    t.append(row); (box || document.body).append(t);
    return () => t.remove();
  }

  /* Juste après une publication, le cache du navigateur peut mêler d'anciens et de nouveaux fichiers, et la page reste vide. Si un script échoue au
   * démarrage, on redemande donc tous les fichiers au serveur et on recharge, une seule fois ; si l'échec revient, on montre l'erreur. */
  const RETRY = 'wattlas.relance:' + location.pathname;
  const mark = (v) => { try { if (v === undefined) return sessionStorage.getItem(RETRY); if (v) sessionStorage.setItem(RETRY, v); else sessionStorage.removeItem(RETRY); } catch (e) { /* stockage refusé */ } return v === undefined ? 'refusé' : v; };
  async function refetch() {
    const urls = [location.href.split('#')[0], self.src, PYR.root + 'Commun/js/core/kv.js'].concat(list.map((s) => PYR.root + s), Array.from(document.querySelectorAll('link[rel=stylesheet]'), (l) => l.href));
    const got = await Promise.all(urls.map((u) => fetch(u, { cache: 'reload' }).then((r) => r.ok && r.arrayBuffer().then(() => true))));
    if (got.includes(false)) throw new Error(trad('fichier absent'));
    location.reload();
  }
  let failure = '';
  const onError = (e) => { if (!failure && (e.filename || '').startsWith(PYR.root)) failure = e.message; };
  function settled() {
    window.removeEventListener('error', onError);
    if (!failure) { mark(''); return; }
    const tell = () => notice(trad`La page n'a pas pu démarrer (${failure}). Vérifie ta connexion, puis recharge.`, [[trad('Recharger'), () => { mark(''); refetch().catch(() => location.reload()); }]]);
    if (mark()) { tell(); return; }
    mark('1');
    refetch().catch(tell);
  }

  // insérés dynamiquement, les scripts se téléchargent ensemble mais s'exécutent dans l'ordre de la liste (async = false)
  function start() {
    let left = list.length;
    const one = () => { left -= 1; if (!left) settled(); };
    window.addEventListener('error', onError);
    for (const src of list) {
      const el = document.createElement('script');
      el.src = PYR.root + src;
      el.async = false;
      el.onload = one;
      el.onerror = () => {
        failure = failure || trad`${src} est introuvable`;
        console.error(`Impossible de charger ${src} : la page doit être servie depuis la racine du site (python3 -m http.server).`);
        one();
      };
      document.body.appendChild(el);
    }
  }

  // le stockage des données volumineuses (IndexedDB, Commun/js/core/kv.js) est chargé en premier : le reste de la page le lit de façon synchrone
  // dans son cache, qu'il faut donc avoir rempli avant. S'il échoue, les données restent dans localStorage.
  const gate = document.createElement('script');
  gate.src = PYR.root + 'Commun/js/core/kv.js';
  gate.onload = () => {
    // un autre onglet peut garder la base occupée : la page attendrait sans rien montrer. Elle démarre seule dès que la base se libère.
    let clear = () => {};
    const late = setTimeout(() => {
      clear = notice(trad('Tes données mettent du temps à s’ouvrir : un autre onglet Wattlas les occupe sans doute. Ferme les autres onglets, cette page s’ouvrira toute seule. Rien n’est effacé.'),
        [[trad('Recharger'), () => location.reload()], [trad('Ouvrir sans mes données'), () => PYR.kv.skip()]]);
    }, 5000);
    const go = () => { clearTimeout(late); clear(); start(); };
    Promise.resolve(PYR.kv && PYR.kv.ready).then(go, go);
  };
  gate.onerror = start;
  document.body.appendChild(gate);
})();
