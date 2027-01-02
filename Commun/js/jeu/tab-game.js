/* author : Hugo Joudrier-Faure */
/* PaceYourRide — mode jeu : le joueur règle la puissance ou choisit une tactique, le cycliste
 * numérique avance sur la carte. Trois situations :
 *   - solo      : contre des coureurs virtuels et/ou le fantôme du plan optimal ;
 *   - défi      : contre les fantômes des autres participants, l'arrivée s'ajoute au classement ;
 *   - direct    : course en temps réel contre d'autres joueurs (départ à l'heure fixée).
 * La course elle-même (aspiration, tactiques, incidents, énergie, coureurs virtuels, passages aux
 * sprints et aux sommets) est simulée par PYR.race ; ce module gère les commandes et l'affichage.
 * Peloton en deux dimensions (règle `peloton`, peloton.js) : grille de départ, position latérale de chacun sur la carte (route
 * dessinée à sa largeur, vélos à l'échelle de près, « Zoom peloton » : touche Z), changement de rang au clavier (← →). */
(function (PYR) {
  'use strict';

  const BIG_FIELD = 12; // au-delà de 12 coureurs, on n'annonce plus tous les évènements des autres
  const PAD_TOP = 1.5;       // × PC : puissance de la gâchette droite à fond (manette, casque)
  const PAD_TURN = 0.2;      // stick gauche au-delà : le joueur prend la trajectoire en main
  const MAX_LEGEND = 8; // au-delà, la légende ne nomme plus les coureurs virtuels
  const LIVE_SEND_MS = 200; // direct : une position envoyée toutes les 200 ms
  const PAINT_3D_MS = 28, HUD_3D_MS = 160; // vue 3D par-dessus la carte : envois à la vue et rafraîchissement du HUD (ms)
  const STEP_BUDGET_MS = 9; // temps maximal passé à simuler entre deux images (gros pelotons à grande vitesse)
  const FWD_TAUS = [5, 15, 60, 300, 1200, 3600]; // durées (s) de la courbe « disponible à partir de maintenant »
  const TTE_HELP = trad('Durée pendant laquelle tu peux encore tenir ta puissance actuelle : le plus petit du temps avant épuisement de W′ et du temps avant d\'être limité par la courbe de puissance record.');
  const TTE_HELP_ARCADE = trad('Durée pendant laquelle tu peux encore tenir ta puissance actuelle, avant épuisement de W′. Au-dessus de ta courbe de puissance record, W′ se vide de plus en plus vite.');
  const tteHelp = () => (G.ctx && G.ctx.softRec ? TTE_HELP_ARCADE : TTE_HELP);
  const U = PYR.util, D = PYR.dom, store = PYR.store, R = PYR.raceData, Race = PYR.race, Tac = PYR.tactics, Fu = PYR.fuel, Pel = PYR.peloton;
  const Cl = PYR.classif, CV = PYR.classifView, Sd = PYR.slowdown, Ro = PYR.rollout;
  const { h, $ } = D;
  const ME_COLOR = '#eb6834';
  /** La couleur du maillot choisie sur l'écran de jeu (en équipe : celle de l'équipe). */
  const myColor = () => store.state.game.jersey || ME_COLOR;
  /** Mode équipe (team-game.js) : le joueur gère une équipe du World Tour et pilote un coureur à la fois (page de choix, étape Équipe). */
  const teamCfg = () => store.state.game.team;
  const coach = () => (G.mode === 'solo' && PYR.coach && PYR.coach.asked() ? PYR.coach : null);   // séance d'entraînement en cours (coach.js)
  const teamOn = () => G.mode === 'solo' && !coach() && !!PYR.teamGame && !!teamCfg() && teamCfg().on === true && PYR.teamGame.normalize(teamCfg()).on;
  const SPRINT_COLOR = '#1d9a4a', KOM_COLOR = '#d62828', FEED_COLOR = '#0a7ea4';

  const G = {
    ready: false, running: false, finished: false, mode: 'solo',
    race: null, me: null, ctx: null, st: null, rules: null, inputs: null,
    closeUp: false,             // « Zoom peloton » : carte au plus près du joueur, vélos à l'échelle
    tilt: null, tiltOn: false,  // téléphone, peloton en 2D : changer de rang en penchant l'appareil (contrôleur d'inclinaison, actif ou non)
    cps: null, seen: new Set(), // points de passage de la course, passages déjà annoncés
    feed: [],                   // zones de ravitaillement (étapes longues, avec l'alimentation)
    cmd: 0, auto: false, usedAuto: false,
    acc: 0, last: 0,
    gaugeMax: 1000,
    ghosts: [],
    liveStart: null, liveTimer: null, lastSent: 0, liveLoop: 0,
    recording: false,
    lastHud: 0, lastAnnounce: 0, lastChart: 0, lastProg: 0, lastSock: 0, renderS: 0,
    lastBoard: 0, boardAll: false, boardDirty: true, // classement de l'étape en direct
    ctab: 'stage', classif: null,                   // onglet des classements ; données des classements points, montagne, passages
    pHist: [], savedHist: [],
    slow: PYR.slowdown.create(), slowed: false, // retour à ×1 et pauses aux évènements (slowdown.js)
    roll: null, after: null, cel: null, back: null, // après la ligne (rollout.js) : arrivés qui roulent, attente des derniers, célébration tirée ; en direct, rangs avant le départ
    chart: null,
    // page de jeu (écran de course), affichée du décompte jusqu'à « Quitter » ; décompte avant le départ en cours, et son minuteur
    inGame: false, counting: false, cdTimer: null,
  };

  function plan() {
    const p = store.plan;
    if (p && !store.planStale) return p;
    return G.savedPlan || null;   // écran de course ouvert depuis une autre page : le plan enregistré avec le projet
  }

  /**
   * Plan optimal enregistré avec le projet (calculé sur la page Pacing optimal, repris par le compteur), s'il correspond encore au
   * parcours, à l'athlète et au vélo, et qu'il part bien du départ : sous la forme du plan de pacing.js (series.s, series.P, n, tFinish).
   */
  function savedPlan() {
    const sp = PYR.planLink ? PYR.planLink.saved(true) : null;   // sous une autre météo, le fantôme reste celui du plan enregistré
    if (!sp || sp.t0 || sp.s[0] > 1) return null;
    return { series: { s: sp.s, P: sp.P }, n: sp.P.length, tFinish: sp.tFinish, saved: true };
  }

  /** Temps (s) auquel le plan passe à la distance s. */
  function planTimeAt(p, s) { return R.traceTimeAt(p.series.s, s, p.tFinish); }

  function liveActive() { return !!(PYR.live && PYR.live.inRace()); }

  /** Comment tu participes (presence.js) : avatar (barre de puissance) ou home-trainer (watts mesurés). Le GPS n'est plus proposé ici : on roule pour de vrai avec le Compteur,
   *  qui rejoint la partie ; un ancien réglage « route » redevient avatar. */
  /** Fréquence cardiaque mesurée par un capteur (game-source.js), null s'il n'y en a pas. */
  const pulseOf = () => (source() === 'trainer' && PYR.gameSource ? PYR.gameSource.pulse() : null);
  function source() { if (teamOn()) return 'avatar'; const k = PYR.presence ? PYR.presence.normKind(store.state.game.source) : 'avatar'; return k === 'road' ? 'avatar' : k; }

  /** Vitesse du temps choisie : ×1 en direct et pour un cycliste réel (home-trainer, route), qui pédale en temps réel. */
  function timeScale() { return G.mode === 'live' || source() !== 'avatar' ? 1 : Number(store.state.game.timeScale) || 1; }

  /** Vent subi par un coureur : {kmh, rot (° : sens où il souffle, 0 = vers l'avant du cycliste), app (km/h, vent apparent), head, side (km/h)} ou null. */
  function windOf(r) {
    const c = r && r.cond;
    if (!c || !Number.isFinite(c.W)) return null;
    const head = c.wh || 0, side = Number.isFinite(c.wcS) ? c.wcS : 0; // > 0 : de face ; > 0 : vient de la droite
    const v = r.st.v;
    return {
      kmh: c.W * 3.6, rot: (Math.atan2(-side, -head) * 180) / Math.PI,
      app: Math.hypot(v + head, side) * 3.6, head: head * 3.6, side: side * 3.6,
    };
  }

  function myName() { return G.team && G.me ? G.me.name : String(store.state.rider.name || '').trim() || trad('Toi'); }
  /** Identifiant du coureur piloté dans la course : « me », ou en mode équipe celui du coureur du moment. */
  const meId = () => (G.team && G.me ? G.me.id : 'me');

  /** Durée du décompte avant le départ (s, réglage du panneau ; 0 : départ immédiat). */
  function countdownSec() { return U.clamp(Math.round(Number(store.state.game.countdown) || 0), 0, 600); }

  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

  /** Durée en toutes lettres : « 45 s », « 1 min 05 s », « 5 min », « 1 h 30 min ». */
  function durLabel(d) {
    if (d < 60) return `${Math.round(d)} s`;
    return U.fmtDuration(d).replace(/ 00 s$/, '').replace(/ 00 min$/, '');
  }

  /** Appelle une fonction de l'écran de course mobile (game-mobile.js), s'il est chargé. */
  function mobile(fn, ...args) {
    const m = PYR.gameMobile;
    if (m && m[fn]) m[fn](...args);
  }

  /** Consigne affichée : la jauge en manuel, la puissance de relais en relais, sinon celle de la tactique. */
  function shownCmd() {
    const me = G.me;
    return !me || me.tac.mode === 'manual' ? G.cmd : me.tac.mode === 'relay' ? me.tac.pull : (me.lastPcmd || 0);
  }

  /** Règles de la course : celles de l'organisateur (direct), du créateur (défi) ou les tiennes. */
  function currentRules() {
    if (G.mode === 'live' && PYR.live) return Race.normRules(PYR.live.rules());
    if (G.mode === 'challenge') return Race.normRules(PYR.challenges.rules());
    const rules = Race.normRules(store.state.game);
    if (coach()) return PYR.coach.rules(rules);
    if (teamOn()) rules.strategy = true;      // les coureurs de l'équipe que tu ne pilotes pas courent avec leur plan (strategy.js)
    return rules;
  }

  /** Points de passage (sprints, sommets, arrivée) : ceux de l'organisateur ou du créateur, sinon ceux choisis sur la page Parcours. */
  function currentCps(course) {
    const given = G.mode === 'live' && PYR.live ? PYR.live.checkpoints() : G.mode === 'challenge' ? PYR.challenges.checkpoints() : null;
    return given ? Cl.normalize(given, course.length) : Cl.fromList(store.state.checkpoints, course);
  }

  /** Zones de ravitaillement (avec l'option alimentation) : celles de l'organisateur ou du créateur, sinon celles de la page Parcours. */
  function currentFeed(course, rules) {
    if (!rules || !rules.fuel) return [];
    const given = G.mode === 'live' && PYR.live ? PYR.live.feedZones() : G.mode === 'challenge' ? PYR.challenges.feedZones() : null;
    return given ? PYR.feed.normalize(given, course.length) : PYR.feed.fromList(store.state.feedZones, course);
  }

  /** Repères du profil : bande de chaque côte classée, ligne des sprints et des sommets. */
  function flagsFor(cps, feed) {
    const flags = cps.filter((c) => c.type !== 'finish').map((c) => (c.type === 'sprint'
      ? { s: c.s, label: 'S', color: SPRINT_COLOR }
      : { s: c.s, from: c.start, label: Cl.catOf(c.cat).short.replace(/ cat\.$|^Cat\. /, ''), color: KOM_COLOR }));
    for (const z of feed || []) flags.push({ s: z.end, from: z.s, label: 'R', color: FEED_COLOR, band: 'rgba(10, 126, 164, 0.22)' });
    return flags;
  }

  /**
   * Coureurs des classements au temps de course t : toi, les coureurs virtuels, les fantômes du défi
   * (seulement les passages déjà « vécus » à t) et les joueurs en direct. [{id, name, splits, s, me}]
   */
  function classRiders(t) {
    const out = [];
    if (!G.race) return out;
    for (const r of G.race.riders) out.push({ id: r.id, name: r.name, splits: r.splits, s: r.st.s, me: r === G.me });
    if (G.mode === 'challenge') {
      for (const g of G.ghosts) {
        if (!g.sp) continue;
        out.push({ id: g.id, name: g.name, splits: g.sp.map((x) => (x !== null && x <= t ? x : null)), s: R.tracePosAt(g.s, t), ghost: true });
      }
    }
    if (G.mode === 'live' && PYR.live) {
      for (const o of PYR.live.opponents()) out.push({ id: 'live-' + o.id, name: o.name, splits: o.splits || [], s: o.s, live: true });
    }
    return out;
  }

  /**
   * Facteur de rafale au temps de course t, lissé sur ~0,3 s d'affichage : à x50, une rafale de 5 s ne dure que
   * 0,1 s à l'écran, on montre donc la moyenne sur la durée écoulée entre deux images plutôt qu'un vent qui clignote.
   */
  function gustNow(t) {
    const gs = G.ctx && G.ctx.gusts;
    if (!gs) return 0;
    const scale = timeScale();
    const w = U.clamp(Math.round(scale * 0.3), 1, 40);
    const t1 = Math.min(gs.length - 1, Math.floor(t));
    let sum = 0, n = 0;
    for (let j = Math.max(0, t1 - w + 1); j <= t1; j++) { sum += gs[j]; n++; }
    return n ? sum / n : 0;
  }

  /** Vent lu par les manches à air au temps de course t : la météo si elle est chargée, sinon les portions de vent saisies. */
  function sockWind(t) {
    const C = G.ctx.course, g = gustNow(t), tmp = {};
    return (s, i) => {
      if (C.weather) {
        const wx = PYR.weather.at(C.weather, s, C.weather.start + t, tmp);
        return { kmh: Math.max(0, wx.ws + (wx.gust - wx.ws) * g) * 3.6, dir: wx.wd };
      }
      if (!Number.isFinite(C.windDir[i])) return null;
      return { kmh: Math.max(0, C.wMean[i] + C.wAmp[i] * g) * 3.6, dir: C.windDir[i] };
    };
  }

  const T = {
    init() {
      if (PYR.steerInput) PYR.steerInput.onAction = (act, extra) => T.padAction(act, extra);
      // page de préparation (téléphone) : les infobulles ne s'affichent pas au toucher, on touche la vignette « Tenable » ou une réserve pour
      // ouvrir une fenêtre qui explique ce qu'elle mesure
      const tap = (el, kind) => {
        if (!el) return;
        el.classList.add('hud-info');
        el.setAttribute('role', 'button'); el.tabIndex = 0;
        el.addEventListener('click', () => T.explain(kind));
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); T.explain(kind); } });
      };
      tap($('#hud-tte').parentElement, 'tte');
      for (const [meter, text, kind] of [['#hud-wbal-meter', '#hud-wbal', 'wbal'], ['#hud-energy-meter', '#hud-energy', 'energy'], ['#hud-hydra-fill', '#hud-hydra', 'hydra']]) {
        tap($(meter).closest('.meter'), kind);
        tap($(text).parentElement, kind);
      }
      G.chart = new PYR.charts.ProfileChart($('#game-chart'), {
        tracks: false,
        follow: true, // le profil suit le cycliste : 30 % de la partie visible derrière lui, 70 % devant (largeur réglée par le zoom)
        anchor: 0.3,
        emptyText: trad('Trace un parcours pour jouer.'),
        onHover: (s) => PYR.map.showHover(s),
      });
      $('#board-all').addEventListener('click', (e) => {
        G.boardAll = !G.boardAll; G.boardDirty = true; G.boardToggled = true;
        e.currentTarget.setAttribute('aria-pressed', String(G.boardAll));
        e.currentTarget.textContent = G.boardAll ? trad('Résumé') : trad('Tous');
        $('#pane-stage').classList.toggle('all', G.boardAll);
        T.renderBoard();
      });
      $('#g-start').addEventListener('click', () => { if (PYR.hud3d && PYR.hud3d.gesture) PYR.hud3d.gesture(); T.start(); });
      $('#g-pause').addEventListener('click', () => T.togglePause());
      // « Recommencer » : depuis la page de jeu, une nouvelle partie repart aussitôt (avec le décompte) ; depuis les réglages, elle attend « Démarrer »
      $('#g-reset').addEventListener('click', () => {
        if (G.mode === 'live' && G.running && !G.finished) return;
        const again = G.inGame;
        T.reset();
        if (again) T.start();
      });
      $('#g-quit').addEventListener('click', () => T.quit());
      $('#g-auto').addEventListener('change', (e) => { if (e.target.checked && T.refuseOrder()) e.target.checked = false; G.auto = e.target.checked && G.mode !== 'live'; if (G.auto) G.usedAuto = true; T.renderHud(true); });
      $('#hud-eat').addEventListener('click', () => T.eat());
      $('#hud-drink').addEventListener('click', () => T.drink());
      $('#hud-feed').addEventListener('click', () => T.feed());
      PYR.weatherFx.attach($('.map-wrap')); // animation de la pluie par-dessus la carte
      T.bindGauge();
      T.buildTactics();
      document.addEventListener('keydown', (e) => T.onKey(e));
      // pendant le décompte, la partie est prête et ne doit plus changer (G.counting), comme une fois partie
      store.on('profile', () => { if (!(G.mode === 'live' && G.liveStart)) T.reset(); });
      store.on('plan', () => { T.renderLegend(); if (!G.running && !G.counting) T.reset(); });
      store.on('challenge', () => { if (!G.running && !G.counting && !G.recording && G.mode !== 'live') T.reset(); });
      store.on('rider', () => { if (!G.running && !G.counting && !G.liveStart) T.reset(); });
      store.on('bike', () => { if (!G.running && !G.counting && !G.liveStart) T.reset(); });
      // le vent, la météo et les revêtements font partie du parcours simulé (et des manches à air affichées)
      ['winds', 'weather', 'surfaces', 'env', 'road', 'checkpoints', 'feedZones'].forEach((e) => store.on(e, () => { if (!G.running && !G.counting && !G.liveStart) T.reset(); }));
      store.on('game', (ev) => {
        if (ev && /^game\.(bots|botLevel|field|events|form|fuel|physio|realism|pullSec|peloton|strategy|team|source)$/.test(ev.path) && !G.running && !G.counting && !G.liveStart) T.reset();
        // course en direct pas encore partie : on peut encore choisir avatar, home-trainer ou route (la partie est réarmée)
        else if (ev && ev.path === 'game.source' && G.liveStart && !G.running) T.armLive(G.liveStart);
      });
      T.renderLegend();
    },

    onShow() {
      PYR.map.setMode('game');
      if (!G.ready) T.reset();
      T.focus(false);
      G.chart.setProfile(store.profile);
      G.chart.surface.request();
      PYR.map.setCheckpoints(G.cps, G.feed);
      PYR.map.setWindsocks(G.ctx ? G.ctx.course : null);
      PYR.map.setRoad(G.ctx && G.rules && G.rules.peloton ? G.ctx.course : null);
      PYR.weatherFx.start();
      T.render(0);
      T.renderHud(true);
      PYR.challenges.render();
      // page de réglages, ou retour sur la page de jeu laissée en changeant d'onglet (la course y est en pause)
      mobile(G.inGame ? 'enter' : 'sync');
    },

    /** Centre la carte sur le cycliste (toujours, ou seulement s'il est hors champ ou la carte trop dézoomée). */
    focus(always) {
      const pos = PYR.map.latLngAt(G.renderS || 0, G.me && G.me.lat ? G.me.lat.y : undefined);
      if (!pos) return;
      const map = PYR.map.map;
      if (always || map.getZoom() < 13 || !map.getBounds().contains(pos)) map.setView(pos, Math.max(map.getZoom(), 14));
    },

    onHide() {
      if (G.counting) T.reset(); // décompte interrompu : la partie reste à lancer
      if (G.running && G.mode !== 'live') T.togglePause();
      if (G.tiltOn) T.setTilt(false); // le capteur ne sert qu'en course
      mobile('leave');
      PYR.map.followSettle();
      $('#game-hud').hidden = true;
      PYR.weatherFx.stop();
      PYR.map.setGameMarkers(null);
      PYR.map.setProgress(null);
      PYR.map.setCheckpoints(null);
      PYR.map.setWindsocks(null);
      PYR.map.setRoad(null);
      PYR.map.setHeadingUp(null); // la carte, partagée avec les autres onglets, reprend sa place et son orientation
      if (G.closeUp) T.toggleCloseUp();
    },

    /** Boussole : nord en haut (vrai) ou carte orientée dans le sens du cycliste (faux, par défaut). */
    setNorthUp(on) {
      store.state.game.northUp = !!on;
      store.save();
      if (G.ready && !G.running) T.render(1); // en pause ou à l'arrivée, la boucle ne redessine pas
      mobile('refresh');
    },

    /** Peloton en 2D : changer de rang (← : dir = −1, → : +1) ; le placement automatique reprend après quelques secondes. */
    nudge(dir) {
      const me = G.me;
      if (!me || !me.lat || G.finished || me.incident) return;
      Pel.nudge(me, dir, me.st.t, G.ctx.course);
    },

    /**
     * Téléphone, peloton en 2D : change de rang en penchant l'appareil à droite ou à gauche (comme ← →). Demande l'accès au capteur
     * d'orientation (iOS : à partir d'un toucher) ; la posture du moment sert de neutralité. Renvoie vrai si le mode est actif.
     */
    async setTilt(on) {
      if (!on) {
        if (G.tiltHandler) window.removeEventListener('deviceorientation', G.tiltHandler);
        G.tiltHandler = null; G.tiltOn = false; G.tilt = null;
        mobile('refresh');
        return false;
      }
      if (G.tiltOn) return true;
      const DOE = window.DeviceOrientationEvent;
      if (!DOE || window.isSecureContext === false) {
        D.toast(trad('Inclinaison indisponible : le capteur d\'orientation demande une page en HTTPS.'), 'error');
        return false;
      }
      if (typeof DOE.requestPermission === 'function') {
        let ok = false;
        try { ok = (await DOE.requestPermission()) === 'granted'; } catch (e) { ok = false; }
        if (!ok) { D.toast(trad('Accès au capteur d\'orientation refusé : autorise-le dans les réglages du navigateur.'), 'error'); return false; }
      }
      const Tilt = PYR.tilt;
      G.tilt = Tilt.create();
      let seen = false;
      G.tiltHandler = (e) => {
        if (e.beta === null || e.beta === undefined || e.gamma === null || e.gamma === undefined) return;
        seen = true;
        const ang = (window.screen && screen.orientation && Number.isFinite(screen.orientation.angle)) ? screen.orientation.angle : Number(window.orientation) || 0;
        const dir = Tilt.feed(G.tilt, Tilt.rollFrom(e.alpha || 0, e.beta, e.gamma, ang), performance.now());
        if (dir && G.running && G.me && G.me.lat && !G.finished) T.nudge(dir);
      };
      window.addEventListener('deviceorientation', G.tiltHandler);
      G.tiltOn = true;
      mobile('refresh');
      setTimeout(() => { if (G.tiltOn && !seen) { T.setTilt(false); D.toast(trad('Pas de capteur d\'inclinaison sur cet appareil.'), 'error'); } }, 2000);
      return true;
    },

    /** Reprend la posture actuelle comme neutralité de l'inclinaison (départ, reprise après une pause). */
    calibrateTilt() {
      if (G.tiltOn && G.tilt) PYR.tilt.recalibrate(G.tilt);
      if (PYR.steerInput) PYR.steerInput.recalibrate();
    },

    /* ---------- Course 3D : trajectoire du coureur piloté (engine/steer.js, jeu/steer-input.js) ---------- */

    /** Trajectoire réglable ici (Course 3D, peloton 2D) : 'auto' (corde), 'wide' (large) ou 'manual'. */
    steerMode() {
      return (G.padSteer || store.state.game.steer) === 'manual' ? 'manual' : 'auto';
    },
    steerable() { return !!(PYR.steerInput && PYR.hud3d && PYR.hud3d.on() && G.me && G.me.lat); },
    /** Trajectoire manuelle, là où elle se règle. */
    manual() { return T.steerable() && T.steerMode() === 'manual'; },

    /**
     * Pilotage manuel : l'effort, les virages et les freins sont au joueur ; son coureur ne prend plus d'ordre. Hors séance (c'est elle qui mène).
     * Les équipiers qu'on ne pilote pas restent en automatique : eux en reçoivent toujours.
     */
    handsOn() { return T.manual() && !coach(); },
    /** Un ordre demandé en pilotage manuel : refusé (vrai), en disant comment en donner (une fois toutes les 6 s au plus). */
    refuseOrder() {
      if (!T.handsOn()) return false;
      const now = performance.now();
      if (!(now - G.refusedAt < 6000)) {
        G.refusedAt = now;
        D.toast(trad('Pilotage manuel : pas d\'ordre à donner, tout est à toi. Pour en donner, repasse en pilotage Auto (menu ☰') + (PYR.gameMobile && PYR.gameMobile.isPhone() ? '' : trad(', touche V ou bouton Y')) + ').');
      }
      return true;
    },
    /** Passage en pilotage manuel : l'ordre en cours et le pilote automatique du plan s'arrêtent, l'effort du moment reste. Vrai s'il y en avait un. */
    dropOrder() {
      const me = G.me, tac = me.tac, t = me.st.t, auto = G.auto, had = tac.mode !== 'manual', burst = tac.mode === 'attack' || tac.mode === 'sprint';
      if (!had && !auto) return false;
      if (auto) { G.auto = false; $('#g-auto').checked = false; }
      if (burst) Tac.afterLine(me, t);                              // l'effort bref ne devient pas l'allure : on reprend celle d'avant
      const w = burst ? tac.cmd : auto || !['manual', 'front', 'relay'].includes(tac.mode) ? me.lastPcmd : tac.mode === 'relay' ? tac.pull : G.cmd;
      G.cmd = Math.round(w > 0 ? w : G.cmd);
      Tac.setMode(me, 'manual', t);
      tac.cmd = G.cmd;
      return true;
    },

    /**
     * Choisit la trajectoire du coureur piloté. En manuel, le temps passe à ×1 (il revient à sa vitesse d'avant au retour en automatique).
     * byPad : prise ou rendue à la manette ou au casque ; elle vaut pour cette course, le réglage du joueur ne change pas.
     */
    setSteer(mode, byPad) {
      const m = mode === 'manual' ? 'manual' : 'auto';
      G.padSteer = byPad ? m : null;
      if (!byPad) store.set('game.steer', m, true);
      if (T.applySteer()) D.toast(trad('Pilotage manuel : ton coureur ne suit plus d\'ordre. Accélère, tourne et freine toi-même.'));
      if (PYR.hud3d) PYR.hud3d.refresh();
    },

    /** Trajectoire manuelle : le temps passe à ×1 pour qu'on puisse piloter (partie seule) ; il revient à sa vitesse d'avant en automatique. */
    steerTime(manual) {
      if (G.mode !== 'solo') return;
      const cur = Number(store.state.game.timeScale) || 1;
      if (manual && cur > 1) {
        G.scaleBeforeSteer = cur;
        store.set('game.timeScale', 1, true);
        PYR.app.refreshBindings();
        D.toast(trad('Pilotage manuel : le temps passe à ×1 pour que tu puisses piloter.'));
      } else if (!manual && G.scaleBeforeSteer) {
        store.set('game.timeScale', G.scaleBeforeSteer, true);
        G.scaleBeforeSteer = 0;
        PYR.app.refreshBindings();
      }
    },

    /** Trajectoire manuelle avec la vue 3D pas encore prête : le départ l'attend. */
    waitView() {
      return T.manual() && !!PYR.view3d && !PYR.view3d.isReady();
    },

    /** Course ouverte par l'écran de jeu (Jouer/) : le décompte attend que le monde soit construit, pour ne pas partir dans le noir. */
    waitWorld() {
      return !!(PYR.partie && PYR.partie.host() && PYR.view3d && !PYR.view3d.isReady());
    },

    /** Auto ↔ manuel (touche V ; bouton Y : padTurn). */
    toggleSteer() { T.setSteer(T.steerMode() === 'manual' ? 'auto' : 'manual'); },

    /** Aide au pilotage en trajectoire manuelle (handling.AIDS) : celle choisie, sinon selon l'appareil (légère sur téléphone, au casque et quand le stick vient de la prendre, aucune sinon). */
    steerAid() {
      const a = store.state.game.steerAid;
      return a || (G.padSteer || PYR.steerInput.vrOn || (PYR.gameMobile && PYR.gameMobile.isPhone()) ? 'light' : 'none');
    },

    /** Aide « Rester sur la route » (game.roadGuard), en trajectoire manuelle : elle freine avant un virage pris trop vite et garde le vélo sur la chaussée. */
    roadGuard: () => store.state.game.roadGuard === true,

    /** Applique le pilotage choisi au coureur piloté (après une nouvelle course ou un changement de coureur). Vrai si un ordre s'arrête. */
    applySteer() {
      if (!T.steerable()) return false;
      const me = G.me, m = T.steerMode(), L = me.lat;
      L.linePref = 'inside';
      L.edgeMax = PYR.steer.HALF_3D;
      if (m === 'manual' && !L.manual) { PYR.steer.init(L); L.stepY = L.y; }
      L.manual = m === 'manual';
      L.guard = L.manual && T.roadGuard();
      if (!L.manual) { PYR.steerInput.keys.left = PYR.steerInput.keys.right = false; PYR.steerInput.keyU = 0; }
      if (L.manual && PYR.gameMobile && PYR.gameMobile.isPhone()) PYR.steerInput.wakeTilt();
      T.steerTime(L.manual);
      G.brakeAcc = 0; G.brakeT = 0;
      return T.handsOn() && !me.finished && T.dropOrder();
    },

    /**
     * Une image (Course 3D) : les commandes du joueur. Le frein est moyenné sur la seconde de course à venir (me.brakeIn, stepOnce), dans
     * les deux trajectoires ; en trajectoire manuelle, la commande fait aussi avancer la position latérale (steer.step) pendant dtSim
     * secondes de course, à la position et à la vitesse affichées.
     */
    steerFrame(dtReal, dtSim) {
      const me = G.me, L = me && me.lat;
      if (!L || !T.steerable()) return;
      const inp = PYR.steerInput.read(dtReal);
      G.steerIn = inp;
      L.hot = false;
      if (me.incident || me.finished || !(dtSim > 0)) return;
      G.brakeAcc = (G.brakeAcc || 0) + inp.brake * dtSim;
      G.brakeT = (G.brakeT || 0) + dtSim;
      if (!L.manual) return;
      const f = Math.min(1, Math.max(0, G.acc));
      const s = me.prevS + (me.st.s - me.prevS) * f, v = (me.prevV || me.st.v) + (me.st.v - (me.prevV || me.st.v)) * f;
      const course = G.ctx.course;
      L.guard = T.roadGuard();
      // la chaussée la plus étroite d'ici à la fin de la seconde
      const edge = L.guard ? Math.min(...[s, me.st.s, s + v].map((x) => PYR.steer.edgeOf(course, x, L.edgeMax))) : 0;
      if (G.race && G.race.rules.grip) {
        // physique des virages (handling.js) : la commande penche le vélo ; lâchée, il file tout droit (selon l'aide)
        const Hd = PYR.handling, k = Hd.kappaAt(course, s), mu = L.mu > 0 ? L.mu : Hd.mu(course, me.cond.i || 0, me.cond, me.setup);
        const auto = Math.max(0, (me.prevV || me.st.v) - me.st.v - inp.brake * (me.ctx.aBrake || 3.5)); // coup de frein imposé (coureur devant)
        Hd.manual(L, dtSim, inp.u, { v, kappa: k, mu, brake: inp.brake * (me.ctx.aBrake || 3.5) * (me.cond.brakeK || 1) + auto, aid: T.steerAid(), edge, kappaAhead: edge ? Hd.kappaAt(course, s + 0.25 * v) : undefined });
        const wall = PYR.steer.edgeOf(course, s, L.edgeMax) + PYR.steer.VERGE;
        if (me.st.t < (L.slowUntil || 0) && Math.abs(L.y) > wall) { L.y = Math.sign(L.y) * wall; if (L.y * L.psi > 0) L.psi = 0; } // sorti de la route : le talus le retient
        L.hot = v * v * Math.abs(k) > Hd.SAFE * mu * Hd.G;
        if (L.fall && !me.staged) { Race.incident(G.race, me, 'crash', 'slide'); me.incident.at -= 1; } // la glissade commence tout de suite
        return;
      }
      PYR.steer.step(L, dtSim, v, PYR.steer.kappaAt(course, s), inp.u, PYR.steer.gripOf(course, me.cond));
      if (edge && Math.abs(L.y) > edge - 0.3) { L.y = Math.sign(L.y) * Math.max(0, edge - 0.3); if (L.y * L.vy > 0) L.vy = 0; L.drift = 0; }
    },

    /**
     * Coéquipier le plus proche devant (dir > 0) ou derrière (dir < 0) le coureur piloté, sur la route (mode équipe) : {r, d (m, > 0 devant)},
     * ou null. Les arrivés ne comptent pas.
     */
    nearRider(dir) {
      if (!G.team || !G.me) return null;
      const s0 = G.me.st.s;
      let best = null, bd = Infinity;
      for (const r of G.team.own) {
        if (r === G.me || r.finished) continue;
        const d = r.st.s - s0;
        if (dir > 0 ? d < 0 : d >= 0) continue;
        if (Math.abs(d) < bd) { bd = Math.abs(d); best = r; }
      }
      return best ? { r: best, d: best.st.s - s0 } : null;
    },

    /** Boucle de secours pendant la VR : si le navigateur suspend les images de la page, la course avance quand même. */
    setVrLoop(on) {
      if (G.vrTimer) { clearInterval(G.vrTimer); G.vrTimer = null; }
      if (!on) {
        T.padHold(null);
        if (G.padSteer) { G.padSteer = null; if (G.race) T.applySteer(); if (PYR.hud3d) PYR.hud3d.refresh(); } // le pilotage réglé avant le casque revient
        return;
      }
      G.vrTimer = setInterval(() => {
        const now = performance.now();
        if (G.running && G.mode !== 'live' && now - (G.lastFrameAt || 0) > 150) T.frame(now, true);
      }, 50);
    },

    /** Annonce dans le casque (js/vr.js, toast) : la page ne s'y voit pas. */
    vrSay(text, sub, ms) { if (PYR.steerInput.vrOn && PYR.view3d) PYR.view3d.command('dire', { text, sub: sub || '', ms: ms || 2500 }); },

    /**
     * Commandes tenues de la manette et du casque, à chaque image : gâchette droite (la puissance monte au-dessus de la consigne, jusqu'à PAD_TOP × PC, tant
     * qu'on appuie), bouton B (dans la roue de celui qui précède, puissance et trajectoire automatiques) et stick gauche (le tourner prend
     * la trajectoire en main). Au relâchement, la consigne ou l'ordre d'avant reprend. Puissance mesurée ou séance : seul le stick compte.
     */
    padFrame() {
      const x = PYR.steerInput && PYR.steerInput.held(), me = G.me;
      if (!me || (!x && !G.hold)) return;
      const mine = !!x && source() === 'avatar' && !coach() && !me.finished, tac = me.tac, burst = () => tac.mode === 'sprint' || tac.mode === 'attack';
      T.padHold(mine && x.wheel ? 'wheel' : mine && x.throttle > 0 && (!burst() || (G.hold && G.hold.kind === 'push')) ? 'push' : null);
      const H = G.hold;
      if (H && H.kind === 'wheel' && tac.mode === 'follow' && !tac.glue) tac.glue = { id: null };  // un sprint pendant qu'on tient B : on revient dans la roue
      if (H && H.kind === 'push' && !burst()) tac.cmd = G.cmd + x.throttle * Math.max(0, PAD_TOP * me.ctx.cp - G.cmd);
      if (x && T.steerable() && !me.finished && !me.lat.manual && !(H && H.kind === 'wheel') && Math.abs(x.u) > PAD_TURN) T.padTurn('manual');
    },

    /** Trajectoire prise en main (stick gauche) ou rendue (bouton Y), à la manette ou au casque. */
    padTurn(mode) {
      if (mode === 'manual' && G.hold) Object.assign(G.hold, { mode: 'manual', shown: G.hold.cmd, auto: false }); // plus d'ordre à reprendre
      T.setSteer(mode, true);
      const [text, sub] = mode === 'manual' ? [trad('Tu tiens la trajectoire'), trad('Y : la rendre à ton coureur')] : [trad('Trajectoire automatique'), trad('Tourne le stick gauche pour la reprendre')];
      if (PYR.steerInput.vrOn) T.vrSay(text, sub); else D.toast(text + '. ' + sub + '.');
    },

    /** Commande tenue (manette, casque) : 'wheel' (B), 'push' (gâchette droite) ou null. La première retient consigne et ordre, la fin les rend. */
    padHold(kind) {
      const me = G.me, H = G.hold;
      if ((H ? H.kind : null) === kind || !me) return;
      const tac = me.tac, t = me.st.t, burst = () => tac.mode === 'sprint' || tac.mode === 'attack';
      if (H) {
        G.hold = null;
        const own = H.kind === 'push' && G.cmd !== H.cmd;          // consigne changée en accélérant : c'est elle qui reste
        const back = own || H.mode === 'manual' ? { mode: 'manual', cmd: G.cmd, on: null } : { mode: H.mode, cmd: H.base, on: H.on };
        if (burst()) tac.resume = back;                            // sprint en cours : on reprendra la suite après lui
        else { Tac.setMode(me, back.mode, t); if (back.on) tac.on = back.on; tac.cmd = back.cmd; }
        if (!own) G.cmd = H.shown;
        if (H.auto && !own) { G.auto = true; $('#g-auto').checked = true; }
        if (H.kind === 'wheel' && T.manual()) { PYR.steer.init(me.lat); me.lat.stepY = me.lat.y; me.lat.manual = true; }
      }
      if (kind) {
        if (burst()) { if (kind === 'push') return; Tac.afterLine(me, t); }
        const shown = G.cmd;
        if (tac.mode !== 'manual' || G.auto) G.cmd = Math.round(me.lastPcmd > 0 ? me.lastPcmd : G.cmd);
        G.hold = { kind, mode: tac.mode, on: tac.on ? Object.assign({}, tac.on) : null, base: tac.cmd, shown, cmd: G.cmd, auto: G.auto };
        if (tac.mode === 'manual' && !G.auto) G.hold.base = G.cmd;
        if (G.auto) { G.auto = false; $('#g-auto').checked = false; }
        Tac.setMode(me, kind === 'wheel' ? 'follow' : 'manual', t);
        tac.cmd = G.cmd;
        if (kind === 'wheel') { tac.glue = { id: null }; if (me.lat) me.lat.manual = false; } // la trajectoire suit la roue, elle aussi
      }
      T.renderTactics();
      if (PYR.hud3d) PYR.hud3d.refresh();
    },

    /** Ce que le compteur du casque dit de la commande : « Dans la roue », l'ordre en cours ou la consigne (W). */
    vrNote() {
      const me = G.me;
      if (!PYR.steerInput || !PYR.steerInput.vrOn || source() !== 'avatar' || me.finished) return undefined;
      const mode = me.tac.mode;
      if (mode === 'sprint' || mode === 'attack') return 'Sprint';
      if (G.hold && G.hold.kind === 'wheel') return me.tac.phase === 'wheel' ? trad('Dans la roue') : trad('Personne devant');
      if (G.auto || (mode !== 'manual' && mode !== 'front')) return trad('Automatique');
      return trad`Consigne ${Math.round(G.cmd)} W`;
    },

    /** Actions de la manette ou des contrôleurs du casque (steer-input.js) ; extra : la source, 'gamepad' ou 'vr' (le nom de la manette pour 'pad-on'). */
    padAction(act, extra) {
      if (act === 'pad-on') { D.toast(trad`🎮 Manette connectée${extra ? ' (' + String(extra).slice(0, 40) + ')' : ''} : stick gauche, tourner ; RT, puissance ; LB et RB, consigne ; B maintenu, dans la roue ; A à répétition, sprint.`); return; }
      if (store.state.ui.tab !== 'game' || !G.ready || !(PYR.hud3d && PYR.hud3d.on())) return;
      if (document.querySelector('dialog[open]')) { if (act === 'menu') PYR.hud3d.menu(); return; }
      const held = G.hold && G.hold.kind === 'wheel';
      if (G.hold && (act === 'front' || act === 'cover' || act === 'relay' || act === 'moveup')) return; // pas d'ordre pendant qu'on tient B ou la gâchette
      if (act === 'menu') PYR.hud3d.menu();
      else if (act === 'steer') { if (!held && T.steerable()) T.padTurn(T.steerMode() === 'manual' ? 'auto' : 'manual'); }
      else if (act === 'camera') { if (PYR.view3d) PYR.view3d.command('camera'); }
      else if (act === 'prev' || act === 'next') { if (G.team) T.nextRider(act === 'prev' ? -1 : 1); }
      else if (act === 'up' || act === 'down') { if (!held) PYR.hud3d.effort(act === 'up' ? 5 : -5); }
      else if (act === 'accel') T.sprintTap();
      else T.act(act);
      PYR.hud3d.refresh();
    },

    /** « Zoom peloton » : la carte au plus près du joueur (vélos à l'échelle), et retour à la vue d'avant. */
    toggleCloseUp() {
      G.closeUp = !G.closeUp;
      const me = G.me;
      PYR.map.closeUp(G.closeUp, G.closeUp && me ? PYR.map.latLngAt(G.renderS || 0, me.lat ? me.lat.y : undefined) : null);
      mobile('refresh');
    },

    renderLegend() {
      const el = $('#game-legend');
      D.clear(el);
      const th = PYR.charts.theme();
      const key = (color, label) => h('span', { class: 'key' }, h('span', { class: 'sw', style: { background: color, borderRadius: '50%', width: '9px', height: '9px' } }), label);
      el.appendChild(key(G.team ? G.me.color : th.s2, G.team ? trad`${G.me.name} (piloté)` : trad('Toi')));
      for (const g of G.ghosts) el.appendChild(key(g.color, g.name));
      const bots = G.race ? G.race.riders.filter((r) => r !== G.me) : [];
      if (bots.length > MAX_LEGEND) el.appendChild(h('span', { class: 'key' }, G.team ? trad`${bots.length} autres ${T.word(2)}` : `${bots.length} ${T.word(2)} ${T.fem() ? trad('virtuelles') : trad('virtuels')}`)); // trop pour les nommer tous
      else for (const r of bots) el.appendChild(key(r.color, r.name));
      if (G.mode === 'live' && PYR.live) for (const o of PYR.live.opponents()) el.appendChild(key(o.color, o.name));
    },

    /** Qui fixe les règles (affiché sous les options de course). */
    renderRulesNote() {
      const note = $('#g-rules-note');
      const r = G.mode === 'solo' ? null : currentRules();
      note.hidden = !r;
      if (!r) return;
      const on = [r.arcade && trad('niveau Arcade'), r.events && 'incidents', r.form && trad('forme du jour'), r.fuel && !r.arcade && 'alimentation', r.physio && trad('modèle physiologique'), r.peloton && trad('peloton en 2D'), r.grip && trad('adhérence en virage'), r.posture && trad('position en course'), r.strategy && trad('stratégies des coureurs virtuels')].filter(Boolean);
      const cl = CV.cpsText(G.cps);
      // défi ou course d'une ancienne version, sans peloton en 2D : ses règles sont figées, les coureurs y roulent en file
      const file = r.peloton ? '' : trad(' Coureurs en file (règle d\'une ancienne version) : ils peuvent s\'y chevaucher.');
      note.textContent = trad`${G.mode === 'live' ? trad('Course en direct : règles fixées par l\'organisateur') : trad('Défi : règles fixées par son créateur')} — ${on.length ? on.join(', ') : trad('sans incidents, forme ni alimentation')}, ${r.pullSec > 0 ? trad`relais de ${r.pullSec} s` : trad('relais sans limite de durée')}, ${cl ? trad('classements : ') + cl : trad('sans classements annexes')}. Pas de coureurs virtuels.${file}`;
    },

    /** Points de passage du parcours (sous les options de course). */
    renderCpsNote() {
      const note = $('#g-cps-note');
      const cps = G.cps;
      const list = cps ? cps.filter((c) => c.type !== 'finish') : [];
      if (!list.length) {
        note.textContent = G.mode === 'solo' && store.profile ? trad('Pas de sprint ni de côte classée : ajoutes-en dans l\'page Parcours (à la main ou automatiquement).') : '';
        note.hidden = !note.textContent;
        return;
      }
      const parts = list.map((c) => trad`${c.name && c.type === 'kom' ? `${c.name}, ` : ''}${c.type === 'kom' ? Cl.shortLabel(c, cps) : Cl.callLabel(c, cps)} au km ${U.fmt(c.s / 1000, 1)}${c.type === 'kom' && Cl.climbText(c) ? ` (${Cl.climbText(c)})` : ''}${c.eur ? trad`, ${CV.euros(c.eur[0])} au premier` : ''}${c.est ? trad(', position estimée') : ''}`);
      note.textContent = trad`Points en jeu : ${parts.join(' · ')}, et à l'arrivée.${G.mode === 'solo' ? trad(' Ils se règlent dans l\'page Parcours.') : ''}`;
      note.hidden = false;
    },

    /** Prépare une nouvelle partie (sans la démarrer). */
    reset() {
      T.cancelCountdown();
      G.inGame = false; // une nouvelle partie se lance depuis la page de réglages
      mobile('leave');
      T.stopLiveTimer();
      G.boardDirty = true;
      if (G.chart) G.chart.zoom.manual = false; // une nouvelle partie : le profil zoomé suit de nouveau le cycliste
      G.running = false; G.finished = false; G.ready = false; G.after = null; G.filmed = false;
      if (T.filming()) PYR.view3d.film.stop();
      if (!(store.plan && !store.planStale)) G.savedPlan = savedPlan();
      G.mode = liveActive() ? 'live' : PYR.challenges && PYR.challenges.isCurrent() ? 'challenge' : 'solo';
      if (G.mode !== 'live') G.liveStart = null;
      const isLive = G.mode === 'live';
      $('#g-start').textContent = trad('Démarrer');
      $('#g-start').disabled = isLive;
      $('#g-pause').disabled = true;
      $('#g-pause').textContent = 'Pause';
      const real = source() !== 'avatar'; // home-trainer ou route : temps réel, ni pilote automatique
      $('#g-speed').disabled = isLive || real;
      $('#g-auto').disabled = isLive || real;
      if (real) { $('#g-auto').checked = false; G.auto = false; }
      $('#g-quit').disabled = isLive; // en direct, on reste sur la page de jeu jusqu'à l'arrivée
      if (isLive) { $('#g-auto').checked = false; G.auto = false; }
      $('#game-result').hidden = true;
      $('#hud-banner').hidden = true;
      PYR.map.setProgress(null);
      if (G.closeUp) T.toggleCloseUp(); // une nouvelle partie repart de la vue d'ensemble
      T.renderRulesNote();
      if (!store.profile) {
        setStatus(trad('Trace un parcours dans l\'page Parcours pour jouer.'));
        G.race = null; G.me = null; G.ctx = null; G.st = null; G.ghosts = []; G.cps = null; G.feed = [];
        G.chart.setFlags(null);
        if (store.state.ui.tab === 'game') { PYR.map.setGameMarkers(null); PYR.map.setCheckpoints(null); PYR.map.setWindsocks(null); PYR.map.setRoad(null); }
        T.renderLegend();
        T.renderCpsNote();
        T.renderClassif();
        mobile('sync');
        return;
      }
      const machine = isLive ? PYR.live.machine() : G.mode === 'challenge' ? PYR.challenges.machine() : null;
      let inputs;
      try { inputs = PYR.simInputs.build(machine); } catch (e) { setStatus(e.message, true); return; }
      G.inputs = inputs;
      G.machineFrom = machine ? machine.from : null;
      const rules = G.rules = currentRules();
      const cps = G.cps = currentCps(inputs.course);
      G.feed = currentFeed(inputs.course, rules);
      G.seen = new Set();
      const seed = (Math.random() * 4294967296) >>> 0;
      const race = G.race = Race.create({ course: inputs.course, rules, seed, gustSeed: inputs.seed, cps, feed: G.feed });
      const form = rules.form ? PYR.physio.drawForm(U.mulberry32(seed ^ 0x9e3779b9)) : null;
      G.cmd = Math.round(inputs.athlete.ftp * 0.75 / 10) * 10;
      // le profil du cycliste (celui de la machine imposée en armes égales) donne sa carte athlète au modèle physiologique
      const riderIn = machine && machine.rider ? machine.rider : store.state.rider;
      const src = source();
      if (PYR.gameSource) PYR.gameSource.prepare(src === 'road' ? inputs.course : null);
      const teamRun = teamOn();
      G.team = null; G.saved = {};
      if (teamRun) {
        // mode équipe : ton équipe et les équipes adverses ; tu pilotes un coureur de la tienne
        G.team = PYR.teamGame.populate(race, { cfg: teamCfg(), rider: store.state.rider, bike: store.state.bike, v0: inputs.v0 });
        G.me = G.team.controlled;
        G.cmd = Math.round(G.me.athlete.ftp * 0.75 / 10) * 10;
      } else G.me = Race.addRider(race, { id: 'me', name: myName(), color: myColor(), human: true, measured: src === 'trainer', driven: src === 'road', setup: inputs.setup, athlete: inputs.athlete, v0: inputs.v0, margin: inputs.margin, form, cmd: G.cmd, gut: Number(store.state.rider.gut) || 0, kit: Fu.normKit(store.state.game.kit), rider: riderIn });
      G.ctx = G.me.ctx; G.st = G.me.st;
      T.applyFollowLimits();
      const nBots = G.mode === 'solo' && !teamRun ? Math.max(coach() ? 12 : 0, Math.min(coach() ? 40 : Race.MAX_BOTS, Math.floor(Number(store.state.game.bots) || 0))) : 0; // une séance a besoin d'acteurs
      if (nBots > 0) {
        Race.addBots(race, { n: nBots, level: store.state.game.botLevel, field: store.state.game.field, rider: store.state.rider, bike: store.state.bike, v0: inputs.v0, colors: Race.palette(PYR.challenges.COLORS, nBots) });
      }
      // peloton en deux dimensions : grille de départ (le joueur au premier rang, les autres derrière, côte à côte) ; en direct,
      // une voie tirée de l'identifiant (les autres joueurs envoient la leur)
      if (rules.peloton) { if (isLive) Pel.place(race, G.me); else Pel.grid(race); }
      race.onEvent = (ev) => T.onRaceEvent(ev);
      if (coach()) { if (G.auto) { G.auto = false; $('#g-auto').checked = false; } PYR.coach.begin(G); }
      G.hold = null; G.padSteer = null; // la trajectoire du réglage, jusqu'à ce que le stick la prenne
      T.applySteer();
      G.acc = 0; G.renderS = 0; G.pHist = []; G.savedHist = []; G.tteKey = null; G.surfKey = undefined;
      G.boostT = 0;
      G.slow = PYR.slowdown.create(); G.slowed = false;
      G.roll = null; G.back = null; G.liveV = null;
      G.cel = Ro.pick(store.state.game.celSeen, Ro.CELEBRATIONS, Math.random);
      G.usedAuto = G.auto;
      G.gaugeMax = PYR.sim.powerTop(G.me.athlete);
      G.lastP = 0; G.lastPcmd = 0;
      // fantômes
      G.ghosts = [];
      const th = PYR.charts.theme();
      const p = plan();
      if (!isLive && p && store.state.game.ghost && !G.team && !coach()) G.ghosts.push({ id: 'plan', name: trad('Plan optimal'), color: th.s1, s: p.series.s, time: p.tFinish });
      if (G.mode === 'challenge') G.ghosts.push(...PYR.challenges.ghosts());
      G.ready = true;
      G.chart.setFlags(flagsFor(cps, G.feed));
      if (store.state.ui.tab === 'game') { PYR.map.setCheckpoints(cps, G.feed); PYR.map.setWindsocks(inputs.course); PYR.map.setRoad(rules.peloton ? inputs.course : null); }
      T.renderZones();
      T.renderLegend();
      T.renderTactics();
      T.renderRulesNote();
      T.renderCpsNote();
      T.renderClassif();
      if (PYR.teamPanel) PYR.teamPanel.build(G.team);
      const formText = form ? trad` Forme du jour : ${form.label} (PC −${U.fmt((1 - form.cpK) * 100, 1)} %, HIE −${U.fmt((1 - form.wK) * 100, 1)} %).` : '';
      if (isLive) setStatus(trad('Course en direct : le départ est donné automatiquement à l\'heure prévue.') + formText);
      else if (G.mode === 'challenge') setStatus((G.ghosts.length ? trad`Défi : ${G.ghosts.length} fantôme${G.ghosts.length > 1 ? 's' : ''} à battre. Ton arrivée sera ajoutée au classement.` : trad('Défi : sois le premier à poser un temps !')) + formText);
      else if (G.team) setStatus(trad`Prêt ! ${G.team.teams[0].name} : ${G.team.own.length} ${T.word(G.team.own.length)} dans un peloton de ${race.riders.length} ; tu pilotes ${G.me.name}. Bascule sur ${T.fem() ? trad('une autre') : trad('un autre')} ${T.word()} en cliquant sa vignette ou avec N (Maj+N : ${T.fem() ? trad('la précédente') : trad('le précédent')}).` + formText);
      else if (nBots) setStatus(trad`Prêt ! ${nBots} ${T.word(nBots)} ${T.fem() ? trad('virtuelle') : trad('virtuel')}${nBots > 1 ? 's' : ''} au départ (${nBots + 1} avec toi) : reste dans les roues, prends des relais, attaque… (touches 1 à 9 et S${rules.peloton ? trad(' ; ← → pour changer de rang, Z pour le zoom peloton') : ''}).` + formText);
      else setStatus((p ? trad('Prêt ! Bats le fantôme de la stratégie optimale.') : trad('Prêt ! (Calcule la stratégie dans l\'page Pacing optimal pour affronter un fantôme.)')) + formText);
      if (store.state.ui.tab === 'game') {
        T.focus(true);
        T.render(0);
        T.renderHud(true);
      }
      T.renderStats();
      mobile('sync');
    },

    /** « Démarrer » : on passe sur la page de jeu, puis la course part au bout du décompte (réglage du panneau). */
    start() {
      if (G.mode === 'live' || G.counting) return;
      if (G.mode === 'challenge' && !String(store.state.rider.name || '').trim()) { askName(() => T.start()); return; }
      const miss = PYR.gameSource && PYR.gameSource.missing();
      if (miss) { setStatus(miss, true); D.toast(miss, 'error'); return; }
      if (!G.ready || G.finished) T.reset();
      if (!G.ready || G.running) return;
      $('#g-start').disabled = true;
      T.enterGame();
      const n = countdownSec();
      if (n > 0 || T.waitView() || T.waitWorld()) T.countdown(n); else T.go(false);
    },

    /** Le départ est donné (counted : après un décompte, « Partez ! » s'affiche une seconde). */
    go(counted) {
      G.running = true;
      T.calibrateTilt();
      G.last = performance.now();
      $('#g-pause').disabled = false;
      setStatus(trad('En route ! Règle la puissance avec la jauge ou les flèches ↑ ↓, ou choisis une tactique (1 à 9).'));
      if (counted) T.flashGo();
      mobile('refresh');
      requestAnimationFrame((t) => T.frame(t));
    },

    /** Décompte de n secondes (temps réel) : la carte et les commandes restent actives, on règle sa puissance ou sa tactique avant le départ. */
    countdown(n) {
      G.counting = true;
      const asked = Date.now();
      let end = asked + n * 1000;
      setStatus(trad('Départ imminent : règle ta puissance (↑ ↓) ou choisis une tactique (1 à 9) avant le top.'));
      const tick = () => {
        G.cdTimer = null;
        if (!G.counting) return;
        if (T.waitWorld() && Date.now() - asked < 120000) { end = Date.now() + n * 1000; G.cdTimer = setTimeout(tick, 200); return; }
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left > 0) { T.showCount(left); G.cdTimer = setTimeout(tick, 100); return; }
        // trajectoire manuelle : on ne part pas sans voir la route (la vue 3D se construit encore ; 30 s au plus)
        if (T.waitView() && Date.now() - end < 30000) { T.showCount('…'); G.cdTimer = setTimeout(tick, 200); return; }
        G.counting = false;
        T.go(true);
      };
      tick();
    },

    /** Arrête le décompte (ou l'affichage de « Partez ! ») et efface le grand chiffre. */
    cancelCountdown() {
      G.counting = false;
      if (G.cdTimer) { clearTimeout(G.cdTimer); G.cdTimer = null; }
      T.showCount(null);
    },

    /** Grand chiffre du décompte au centre de l'écran de course, « Partez ! » (go), ou rien (null). */
    showCount(text, go) {
      const box = $('#game-countdown'), key = text === null ? '' : String(text);
      if (box.dataset.v === key) return;
      box.dataset.v = key;
      D.clear(box);
      box.hidden = !key;
      if (key) box.appendChild(h('span', go ? { class: 'go' } : null, key)); // un nouvel élément à chaque seconde relance l'animation
    },

    flashGo() {
      T.showCount(trad('Partez !'), true);
      G.cdTimer = setTimeout(() => { G.cdTimer = null; if (!G.counting) T.showCount(null); }, 1000);
    },

    /** Page de jeu : l'écran de course remplace la page de réglages (sur téléphone, en plein écran). */
    enterGame() {
      G.inGame = true;
      mobile('enter');
    },

    /**
     * « Quitter » : retour à la page de réglages. Une course partie y reste en pause (« Reprendre » y ramène) ; pas encore partie, elle
     * redevient une partie prête. En direct, la course continue : on ne quitte la page de jeu qu'après l'arrivée.
     */
    /**
     * Écran de course ouvert par « Démarrer » de la page Jeu : la course part aussitôt (décompte compris), sauf en direct ou s'il faut
     * d'abord connecter le home-trainer, le capteur ou le GPS (bouton « Démarrer » une fois prêt).
     */
    autoStart() {
      if (G.mode === 'live' || liveActive() || G.running || G.counting) return;
      const src = source();
      if (src !== 'avatar' && (!PYR.gameSource || PYR.gameSource.missing())) {
        setStatus(src === 'trainer' ? trad('Connecte ton home-trainer ou ton capteur de puissance, puis « Démarrer ».') : trad('Active le GPS, puis « Démarrer ».'));
        return;
      }
      if (!$('#g-start').disabled) T.start();
    },

    quit() {
      if (G.mode === 'live' && !G.finished) return;
      if (G.counting || (!G.finished && G.st && G.st.t === 0 && !G.running)) { T.reset(); return; }
      if (G.after) T.settle();
      if (G.running) T.togglePause();
      G.inGame = false;
      mobile('leave');
    },

    togglePause() {
      if (!G.ready || G.finished || G.mode === 'live' || G.counting) return;
      if (source() === 'road' && G.running) { D.toast(trad('Sur la vraie route, la course ne se met pas en pause : elle suit ta position.')); return; }
      if (G.running) {
        G.running = false;
        PYR.map.followSettle();
        T.render(Math.min(1, G.acc)); // la vue 3D s'arrête aussi
        T.renderHud(true);            // le bouton de vitesse et l'alerte ne gardent pas le compte à rebours d'une pause minutée
        $('#g-pause').textContent = trad('Reprendre');
        setStatus(trad('Pause.'));
        mobile('refresh');
        if (PYR.hud3d) PYR.hud3d.refresh();
      } else {
        G.running = true;
        G.slow.holdUntil = 0;              // reprise voulue : la pause minutée qui restait est finie
        T.calibrateTilt();
        G.last = performance.now();
        $('#g-pause').textContent = 'Pause';
        setStatus('');
        requestAnimationFrame((t) => T.frame(t));
        T.enterGame(); // reprise depuis la page de réglages (après Quitter) : retour sur la page de jeu
      }
    },

    /** Seuls la vue 3D et son HUD sont à l'écran : la carte est couverte, le profil et les tableaux ne se voient que dans le menu. */
    bare() { return !!(PYR.view3d && PYR.view3d.covers() && PYR.hud3d && PYR.hud3d.active() && !PYR.hud3d.menuOpen()); },

    /**
     * L'affichage d'une image de course. Vue 3D par-dessus la carte : elle prolonge elle-même le mouvement entre deux envois (bridge.js), trente par
     * seconde suffisent ; et le HUD superposé ne se rafraîchit que quelques fois par seconde : les limites suivent sa cadence.
     */
    paint(now, frac, ext, hudMs = 90) {
      const over = !!(PYR.view3d && PYR.view3d.covers());
      if (!over || now - (G.lastPaint || 0) > PAINT_3D_MS || now < G.lastPaint) { T.render(frac, ext); G.lastPaint = now; }
      if (now - G.lastHud > (over ? HUD_3D_MS : hudMs)) { T.renderHud(); G.lastHud = now; }
      else if (!over) T.renderLimits(); // limites et durée tenable : à chaque image
    },

    frame(now, noLoop) {
      if (!G.running || G.mode === 'live') return;
      const dt = Math.min(0.25, (now - G.last) / 1000);
      G.last = now;
      G.lastFrameAt = now;
      const next = noLoop ? () => {} : (cb) => requestAnimationFrame(cb);
      const A = G.after;
      if (A) { if (T.afterFrame(now, dt)) next((t) => { if (G.after === A) T.frame(t); }); return; }   // recommencée entre-temps : cette boucle s'arrête
      if (now < G.slow.holdUntil) { // pause de réaction : la course est figée, les commandes restent actives
        T.paint(now, Math.min(1, G.acc));
        next((t) => T.frame(t));
        return;
      }
      T.decayBoost(now);
      T.padFrame();
      const base = timeScale();
      const scale = T.effScale(base);
      if (T.steerable()) T.steerFrame(dt, dt * scale); // Course 3D : frein, et trajectoire manuelle, à chaque image
      G.acc += dt * scale;
      // la simulation ne prend jamais plus de STEP_BUDGET_MS par image : à 180 coureurs et ×50, mieux vaut ralentir un peu le temps de course que saccader l'affichage
      const deadline = performance.now() + STEP_BUDGET_MS;
      let n = 0;
      while (G.acc >= 1 && !G.st.finished && n < 400) {
        T.stepOnce(); G.acc -= 1; n++;
        if (performance.now() > deadline) break;
        if (performance.now() < G.slow.holdUntil) { G.acc = Math.min(G.acc, 0.99); break; } // une pause vient de commencer
        if (T.effScale(base) < scale) { G.acc = Math.min(G.acc, 0.99); break; }       // retour à ×1 : on ne rattrape pas le temps accéléré
      }
      if (G.acc > 2 * scale + 1) G.acc = scale; // retard accumulé : on le laisse tomber plutôt que de le rattraper
      if (G.st.finished) { PYR.map.followSettle(); T.finish(); const A = G.after; next((t) => { if (G.after === A) T.frame(t); }); return; }
      T.paint(now, Math.min(1, G.acc));
      next((t) => T.frame(t));
    },

    /* ---------- course en direct : horloge réelle ---------- */
    /** Arme la partie pour un départ à startLocal (ms, horloge locale). */
    armLive(startLocal) {
      G.liveStart = startLocal;
      T.reset();
      if (!G.ready) return;
      G.liveTimer = setInterval(() => T.liveTick(), 100);
      // une seule boucle d'affichage, même si le départ est réarmé plusieurs fois
      const loop = ++G.liveLoop;
      requestAnimationFrame((t) => T.liveFrame(t, loop));
      T.liveTick();
    },

    stopLiveTimer() {
      if (G.liveTimer) { clearInterval(G.liveTimer); G.liveTimer = null; }
    },

    /** Fin de session en direct : on revient au jeu ordinaire. */
    leaveLive() {
      T.stopLiveTimer();
      G.liveStart = null;
      T.reset();
    },

    liveTick() {
      if (G.mode !== 'live' || !G.ready) return;
      const raceT = (Date.now() - G.liveStart) / 1000;
      if (G.finished) { T.liveAfter(raceT); return; }
      const b = $('#hud-banner');
      if (raceT < 0) {
        const left = Math.ceil(-raceT), n = countdownSec();
        // dernières secondes (durée du décompte réglé) : la page de jeu s'ouvre et le grand chiffre remplace l'alerte
        if (n > 0 && left <= n) {
          if (!G.inGame) T.enterGame();
          b.hidden = true;
          T.showCount(left);
          return;
        }
        b.hidden = false; b.classList.add('info');
        b.textContent = left > 60 ? trad`Départ à ${new Date(G.liveStart).toLocaleTimeString(trad.locale, { hour: '2-digit', minute: '2-digit' })} (dans ${U.fmtClock(left)})` : trad`Départ dans ${left}…`;
        return;
      }
      if (!G.running) {
        G.running = true;
        T.enterGame();
        if (countdownSec() > 0) T.flashGo();
        const miss = PYR.gameSource && PYR.gameSource.missing(); // home-trainer non relié, GPS coupé : on part quand même, à l'arrêt
        if (miss) D.toast(miss, 'error');
        setStatus(trad('C\'est parti ! Règle la puissance avec la jauge ou les flèches ↑ ↓, ou choisis une tactique (1 à 9).'));
      }
      let n = 0;
      while (G.st.t < Math.floor(raceT) && !G.st.finished && n < 3600) { T.stepOnce(); n++; }
      const now = Date.now();
      if (now - G.lastSent >= LIVE_SEND_MS - 20 || G.st.finished) {
        G.lastSent = now;
        const me = G.me;
        // position à l'instant de l'envoi (extrapolée depuis la dernière seconde simulée) et datée du temps de
        // course : les autres la replacent à l'instant présent sans le décalage de la seconde simulée
        const ext = G.st.finished ? 0 : U.clamp(raceT - G.st.t, 0, 1.5);
        PYR.live.sendState({
          t: Math.round((G.st.t + ext) * 100) / 100, s: Math.round(Math.min(G.st.s + G.st.v * ext, G.ctx.course.length) * 100) / 100, v: G.st.v, P: G.lastP || 0,
          w: G.st.wbal / G.ctx.w0, tac: me.tac.mode, ph: me.tac.phase, inc: me.incident ? me.incident.type : null,
          sp: Cl.packSplits(me.splits), // temps de passage aux sprints et aux sommets
          y: me.lat ? Math.round(me.lat.y * 100) / 100 : undefined, // peloton en 2D : position latérale
          k: PYR.presence ? PYR.presence.CODE[source()] : undefined, // avatar, home-trainer ou route
        });
      }
      if (G.st.finished) T.finish();
    },

    liveFrame(now, loop) {
      // on continue d'afficher les adversaires après son arrivée, tant que la course dure
      if (loop !== G.liveLoop || G.mode !== 'live' || !G.ready || !G.liveStart) return;
      const raceT = (Date.now() - G.liveStart) / 1000;
      // la simulation avance par secondes entières : entre deux pas, on prolonge le mouvement à la vitesse
      // courante (position lisse, sans le retard d'une seconde ni les sauts d'un pas à l'autre)
      const dtL = Math.min(0.25, Math.max(0, (now - (G.liveLast || now)) / 1000));
      G.liveLast = now;
      if (G.running && !G.finished && raceT >= 0 && T.steerable()) T.steerFrame(dtL, dtL); // Course 3D : frein, trajectoire manuelle
      if (G.running) { T.decayBoost(now); if (!G.finished && raceT >= 0) T.padFrame(); }
      if (G.finished && G.race) T.paint(now, 1, U.clamp(raceT - G.race.t, 0, 1.5), 150);
      else if (raceT < 0) T.paint(now, 0, undefined, 150);
      else T.paint(now, 1, U.clamp(raceT - G.st.t, 0, 1.5), 150);
      requestAnimationFrame((t) => T.liveFrame(t, loop));
    },

    /** Une seconde de course : les autres joueurs (direct), le pilote automatique, puis la simulation. */
    stepOnce() {
      const me = G.me, race = G.race;
      if (G.mode === 'live' && PYR.live) {
        race.external = PYR.live.opponents(me.st.t).map((o) => ({
          id: 'live-' + o.id, s: o.s, v: o.v, mode: o.mode || 'manual', phase: o.phase || null, stopped: !!o.stopped, finished: o.finished,
          y: Number.isFinite(o.y) ? o.y : undefined, // sans position latérale (ancienne version) : placé par peloton.js
        }));
      }
      // cycliste réel : ses watts mesurés (home-trainer) ou sa position sur la vraie route, pour cette seconde
      const src = source();
      if (src === 'trainer' && PYR.gameSource) {
        me.tac.cmd = PYR.gameSource.power();
        G.cmd = Math.round(me.tac.cmd);
      } else if (src === 'road' && PYR.gameSource) {
        me.drive = PYR.gameSource.drive();
        G.cmd = Math.round(Number.isFinite(me.drive.P) ? me.drive.P : 0);
      }
      const p = plan();
      if (G.auto && p && G.mode !== 'live') {
        if (me.tac.mode !== 'manual') Tac.setMode(me, 'manual', me.st.t);
        me.tac.cmd = p.series.P[Math.min(p.n - 1, Math.floor(planTimeAt(p, me.st.s)))];
        G.cmd = Math.round(me.tac.cmd);
      }
      if (G.auto && G.feed.length) Race.takeFeed(race, me, true); // pilote automatique : musette s'il reste peu de vivres
      if (T.steerable()) { // Course 3D : le frein moyen de la seconde écoulée (dans les deux trajectoires)
        me.brakeIn = G.brakeT > 0 ? G.brakeAcc / G.brakeT : G.steerIn ? G.steerIn.brake : 0;
        G.brakeAcc = 0; G.brakeT = 0;
      }
      if (coach() && PYR.coach.on()) {
        const P = PYR.coach.step(src === 'trainer' ? me.tac.cmd : me.lastP, src === 'avatar');
        if (src === 'avatar') { if (me.tac.mode !== 'manual') Tac.setMode(me, 'manual', me.st.t); me.tac.cmd = P; G.cmd = Math.round(P); }
      }
      Race.step(race);
      T.trackArrivals();
      if (src === 'trainer' && PYR.gameSource) PYR.gameSource.load(me); // pente, vent et abri vers le home-trainer
      G.lastP = me.lastP;
      G.lastPcmd = me.lastPcmd;
      G.pHist.push(me.lastP);
      if (G.pHist.length > 5) G.pHist.shift();
      G.savedHist.push(me.savedW);
      if (G.savedHist.length > 3) G.savedHist.shift();
      T.updateSlow();
      T.watchSurface();
    },

    /**
     * Portion de revêtement où l'on entre : avec les incidents, on annonce le risque de crevaison qu'elle fait courir à tes pneus
     * (pavés, gravier, chemins), quand il dépasse deux fois celui de l'asphalte.
     */
    watchSurface() {
      const me = G.me, C = G.ctx && G.ctx.course;
      if (!me || !C || !C.surf || !G.rules || !G.rules.events || me.driven) return;
      const i = Math.min(C.n - 1, Math.max(0, Math.floor(me.st.s / C.step)));
      const key = C.surf[i] + ':' + C.punctT[i];
      if (key === G.surfKey) return;
      const first = G.surfKey === undefined;
      G.surfKey = key;
      if (first || !C.surf[i]) return;
      const k = Race.punctureRisk(C, i, me.setup);
      if (k < 2) return;
      const surface = PYR.physics.SURFACES[C.surf[i] - 1], tire = PYR.physics.byId(PYR.physics.TIRES, me.setup.tire, 2); // pneus imposés en armes égales
      const every = Math.round(Race.PUNCTURE_KM / k);
      D.toast(trad`${surface.label} : risque de crevaison ×${U.fmt(k, 1)} avec tes pneus (${tire.label.toLowerCase()}), une tous les ${every} km en moyenne${me.setup.sealant ? trad(', dont 60 % colmatées par le liquide') : ''}.`);
    },

    /* ---------- vitesse du temps : choisie par le joueur, retour à ×1 et pauses aux évènements (slowdown.js) ---------- */
    /** Retour à ×1 et pauses actifs : réglés pour ce niveau de réalisme ; jamais en direct, ni pendant une séance (la consigne mène). */
    slowOn() { return G.mode !== 'live' && !coach() && Sd.enabled(store.state.game, !!(G.rules && G.rules.arcade)); },

    /** Vitesse du temps réellement appliquée : ×1 pendant un évènement ou avant un point de passage, sinon celle choisie. */
    effScale(base) { return base > 1 && T.slowOn() && Sd.slowed(G.slow, G.st.t) ? 1 : base; },

    /** Ce que montre le bouton de vitesse : { base (choisie), eff (appliquée), fixed (temps réel imposé), slowed, why, hold (s), paused }. */
    speedState() {
      const base = timeScale(), eff = G.st ? T.effScale(base) : base, hold = G.running ? Sd.holdLeft(G.slow, performance.now()) : 0;
      return { base, eff, fixed: G.mode === 'live' || source() !== 'avatar' || G.finished, slowed: eff < base, why: G.st ? Sd.why(G.slow, G.st.t) || (hold > 0 ? G.slow.why : '') : '',
        hold, paused: G.ready && !G.running && !G.finished && !G.counting };
    },

    /** Le joueur choisit la vitesse du temps : elle s'applique tout de suite, même pendant un ralenti ou une pause (still : sans relancer la course). */
    setSpeed(n, still) {
      if (T.speedState().fixed || !Sd.SPEEDS.includes(n)) return;
      G.scaleBeforeSteer = 0;
      store.set('game.timeScale', n, true);
      PYR.app.refreshBindings();
      T.resumeSpeed();
      if (!still && T.speedState().paused && G.st && G.st.t > 0) T.togglePause();
    },

    /** Fin du ralenti et de la pause minutée : la vitesse choisie reprend. */
    resumeSpeed() {
      Sd.resume(G.slow);
      G.slowed = false;
      if (PYR.hud3d) PYR.hud3d.refresh();
    },

    /** Un cran plus vite (dir 1) ou moins vite (−1). Pendant un ralenti : plus vite le termine, moins vite reste à ×1. */
    stepSpeed(dir) {
      const s = T.speedState();
      if (s.fixed) return;
      if (s.slowed || s.hold > 0) { if (dir > 0) T.resumeSpeed(); else T.setSpeed(1); } else T.setSpeed(Sd.nextSpeed(s.base, dir));
    },

    /** Annonce le passage à ×1 (sauf pendant une pause : l'alerte le dit déjà) et le retour à la vitesse choisie. */
    watchSlow() {
      const s = T.speedState();
      if (s.slowed === G.slowed) return;
      G.slowed = s.slowed;
      if (G.running && !(s.hold > 0)) D.toast(s.slowed ? trad`Vitesse ×1 : ${s.why}` : trad`Vitesse ×${s.base} rétablie`);
    },

    /** Un cas de slowdown.js vient d'arriver : ×1 et pause éventuelle, si le temps est accéléré. */
    slowBy(id) { if (id && timeScale() > 1 && T.slowOn()) Sd.fire(G.slow, store.state.game, id, G.st.t, performance.now()); },

    /** Évènement de course (attaque, chute, crevaison) : le tien, ou celui d'un coureur proche. */
    onSlowEvent(ev) {
      const mine = ev.id === meId();
      if (!mine) {
        const r = G.race && G.race.riders.find((x) => x.id === ev.id);
        if (!r || !G.me || Math.abs(r.st.s - G.me.st.s) > Sd.NEAR) return;
      }
      T.slowBy(Sd.caseOf(ev.type, mine));
    },

    /** À chaque seconde : l'approche d'une ligne, puis les réserves (jamais près d'une ligne : on ne fige pas un sprint). */
    updateSlow() {
      const me = G.me;
      if (!T.slowOn() || !me || G.finished || !G.cps) { G.slow.zone = null; return; }
      Sd.enter(G.slow, store.state.game, G.cps, me.nextCp, me.st.s, performance.now(), timeScale() > 1);
      if (G.slow.zone) return;
      for (const id of Sd.low(G.slow, me.id, me.st.wbal / PYR.sim.w0Of(me.ctx, me.st), me.fuel ? me.fuel.G / me.fuel.G0 : null)) T.slowBy(id);
    },

    /**
     * Dans un gros peloton, les évènements des autres sont trop nombreux pour être tous annoncés :
     * seuls ceux qui se passent près de toi (250 m) le sont, au plus un toutes les 4 s.
     */
    worthAnnouncing(ev) {
      const race = G.race;
      if (!race || race.riders.length <= BIG_FIELD) return true;
      const r = race.riders.find((x) => x.id === ev.id);
      if (!r || !G.me || Math.abs(r.st.s - G.me.st.s) > 250) return false;
      const now = performance.now();
      if (now - G.lastAnnounce < 4000) return false;
      G.lastAnnounce = now;
      return true;
    },

    /** Évènements de course : incidents, attaques des coureurs virtuels. */
    onRaceEvent(ev) {
      const me = ev.id === meId();
      T.onSlowEvent(ev);
      if (!me && !T.worthAnnouncing(ev)) return;
      if (ev.type === 'puncture') D.toast(me ? trad`Crevaison ! Dépannage pendant ${ev.dur} s.` : trad`${ev.name} a crevé.`, me ? 'error' : undefined);
      else if (ev.type === 'crash') {
        const why = { slide: trad('Tu as perdu l\'adhérence : chute !'), verge: trad('Chute sur le bas-côté !'), offroad: trad('Sortie de route : chute !'), pileup: trad('Tu roules sur un coureur tombé : chute !') }[ev.cause] || trad('Chute !');
        D.toast(me ? trad`${why} Tu repars dans ${ev.dur} s, un peu diminué (−${U.fmt(ev.hurt * 100, 0)} %).` : `${ev.name} ${ev.cause === 'slide' ? trad('a glissé dans le virage et est tombé') : trad('est tombé')}.`, me ? 'error' : undefined);
      } else if (ev.type === 'verge' && me) D.toast(trad('Bas-côté ! Reviens sur la route (risque de chute).'), 'error');
      else if (ev.type === 'offroad' && me) D.toast(trad('Sortie de route : tu t\'arrêtes presque. Reviens sur la route.'), 'error');
      else if (ev.type === 'sealed' && me) D.toast(trad('Crevaison colmatée par le liquide préventif : tu continues !'));
      else if (ev.type === 'feed' && me) {
        const bits = [ev.gels ? `${ev.gels} gel${ev.gels > 1 ? 's' : ''}` : '', ev.bars ? trad`${ev.bars} barre${ev.bars > 1 ? 's' : ''}` : '', trad('bidons pleins')].filter(Boolean);
        D.toast(trad`Musette saisie : ${bits.join(', ')}. Tu lèves le pied quelques secondes.`);
      } else if (ev.type === 'feedmiss' && me) D.toast(trad('Zone de ravitaillement manquée !'), 'error');
      else if (ev.type === 'attack' && !me) D.toast(ev.kom ? trad`${ev.name} attaque pour les points du sommet !` : trad`${ev.name} attaque !`);
      else if (ev.type === 'bump' && me) {
        // on arrivait trop vite dans la roue de quelqu'un (on ne le traverse pas) : on a dû freiner
        const now = performance.now();
        if (now - (G.lastBump || 0) > 6000) {
          G.lastBump = now;
          const o = G.race && G.race.riders.find((x) => x.id === ev.other);
          const live = !o && PYR.live && String(ev.other).startsWith('live-') ? PYR.live.opponents().find((x) => 'live-' + x.id === ev.other) : null;
          D.toast(trad`Attention à la roue de ${o ? o.name : live ? live.name : trad('ton voisin')} : coup de frein !`);
        }
      }
    },

    /**
     * Physique des virages : attitude d'un coureur à cette image, pour la vue. {y, h (cap par rapport à la route, rad), b (inclinaison, rad), > 0 à droite ;
     * c : courbure de la route là où il est (1/m), celle du calcul ; fl : au sol, du côté du signe ; out : hors de la chaussée ; roll : il a crevé et se laisse aller vers le bord}. null sans cette règle.
     */
    pose(r, frac, ext) {
      const L = r.lat;
      if (!L || !G.race || !G.race.rules.grip) return null;
      const f = frac === undefined ? 1 : Math.min(1, Math.max(0, frac)), I = r.incident;
      const v = Math.max(0.5, I ? (r.st.s - r.prevS) : r.prevV + (r.st.v - r.prevV) * f);
      let y, h, b;
      if (L.manual && !I) { y = L.y; h = L.psi; b = L.phi; }
      else if (ext !== undefined) { y = L.y + (L.vy1 || 0) * Math.min(1, ext); h = L.psi; b = L.phi; }
      else {
        const p = PYR.handling.hermite(L.prevY, L.vy0 || 0, L.y, L.vy1 || 0, f);
        y = p.y; b = L.phi0 + (L.phi - L.phi0) * f;
        h = Math.asin(Math.max(-0.95, Math.min(0.95, p.vy / v)));
      }
      const s = ext === undefined ? r.prevS + (r.st.s - r.prevS) * f : r.st.s + r.st.v * ext, o = { y, h, b, c: PYR.handling.kappaAt(G.race.course, s) };
      if (I && I.type === 'crash') { if (I.until - r.st.t > 3) o.fl = I.side || 1; o.h = L.psi; o.b = 0; o.c = undefined; } // il se relève trois secondes avant de repartir
      if (I && I.type === 'puncture' && I.slide > 0) o.roll = I.slide;
      if (Math.abs(y) > PYR.steer.edgeOf(G.race.course, r.st.s, PYR.steer.HALF_3D) - 0.35) o.out = true;
      return o;
    },

    /** Positions des autres (fantômes, coureurs virtuels, joueurs en direct) au temps de course t. */
    others(t, frac, ext) {
      const f = frac === undefined ? 1 : frac;
      const out = store.state.game.ghost || G.mode !== 'solo'
        ? G.ghosts.map((g) => ({ id: g.id, name: g.name, color: g.color, s: R.tracePosAt(g.s, t), time: g.time, trace: g.s }))
        : G.ghosts.filter((g) => g.id !== 'plan').map((g) => ({ id: g.id, name: g.name, color: g.color, s: R.tracePosAt(g.s, t), time: g.time, trace: g.s }));
      if (G.race) {
        const L = G.race.course.length;
        for (const r of G.race.riders) {
          if (r === G.me) continue;
          const s = r.finished ? L : Math.min(L, ext === undefined ? r.prevS + (r.st.s - r.prevS) * f : r.st.s + r.st.v * ext);
          const at = T.pose(r, f, ext);
          const y = at ? at.y : r.lat ? (ext === undefined ? r.lat.prevY + (r.lat.y - r.lat.prevY) * f : r.lat.y) : undefined;
          out.push({ roll: Ro.at(G.roll, r.id, f, ext), id: r.id, name: r.name, color: r.color, sex: r.sex, s, y, at, v: r.st.v, P: r.lastP, po: r.posture.id, time: r.finished ? r.time : null, bot: true, stopped: !!r.incident, strat: r.strat || undefined, own: !!r.own });
        }
      }
      if (G.mode === 'live' && PYR.live) {
        const ext2 = G.race && G.race.pelExt;
        for (const o of PYR.live.opponents()) {
          const p = ext2 && ext2.get('live-' + o.id);
          const y = Number.isFinite(o.y) ? o.y : p ? p.y : undefined;
          const icon = o.kind && o.kind !== 'avatar' && PYR.presence ? PYR.presence.ICON[o.kind] + ' ' : '';
          out.push({ roll: Ro.at(G.roll, 'live-' + o.id, f, ext), id: 'live-' + o.id, name: icon + o.name, color: o.color, s: o.s, y, v: o.v, P: o.P, kind: o.kind, time: o.finished ? o.time : null, live: true, stopped: !!o.stopped });
        }
      }
      return out;
    },

    /** frac : avancement entre les deux derniers pas (0 à 1) ; ext (direct) : secondes écoulées depuis le dernier pas, positions prolongées à la vitesse courante. */
    render(frac, ext) {
      const me = G.me;
      if (!me || !G.ctx) return;
      const s = ext === undefined ? Math.min(G.ctx.course.length, me.prevS + (me.st.s - me.prevS) * frac)
        : Math.min(G.ctx.course.length, me.st.s + me.st.v * ext);
      const tNow = Math.max(0, ext === undefined ? me.st.t - 1 + frac : me.st.t + ext);
      const others = T.others(tNow, frac, ext);
      // peloton en 2D : position latérale du joueur, interpolée comme sa position sur la route
      const at = T.pose(me, frac, ext);
      const y = at ? at.y : me.lat ? (ext === undefined && !me.lat.manual ? me.lat.prevY + (me.lat.y - me.lat.prevY) * frac : me.lat.y) : undefined;
      const now = performance.now();
      G.renderS = s;
      if (T.bare() && G.running && (!G.finished || G.after)) { // la vue 3D cache la carte : ni repères, ni caméra, ni profil à tenir à jour
        T.publish3d(s, y, others, tNow, at, frac, ext);
        return;
      }
      PYR.map.setGameMarkers(s, others, y);
      // gros peloton : les repères du profil se redessinent 30 fois par seconde (le dessin de 90 points coûte)
      if (others.length < 20 || (frac >= 1 && ext === undefined) || now - G.lastChart > 33) {
        const th = PYR.charts.theme();
        G.chart.setMarkers(others.map((o) => ({ s: o.s, color: o.color })).concat([{ s, color: th.s2 }]));
        G.lastChart = now;
      }
      if (now - G.lastProg > 250 || (frac >= 1 && ext === undefined)) { PYR.map.setProgress(s); G.lastProg = now; }
      // caméra recalée à chaque image : défilement continu (toujours au « Zoom peloton »)
      // carte tournée dans le sens de la marche (par défaut) pendant la course, tant que la caméra suit ; sinon nord en haut
      const follows = store.state.game.follow || G.closeUp;
      PYR.map.setHeadingUp(G.inGame && follows && !store.state.game.northUp ? s : null);
      if (follows) PYR.map.follow(PYR.map.latLngAt(s, y));
      if (now - G.lastSock > 250) { PYR.map.updateWindsocks(sockWind(tNow)); G.lastSock = now; }
      if (PYR.view3d) T.publish3d(s, y, others, tNow, at, frac, ext);
    },

    /** Équipe d'un coureur : celle qu'il défend dans la course, ou celle du World Tour ; le joueur qui porte le nom d'un pro a la sienne. '' : aucune. */
    squadOf(id) {
      const r = id === meId() ? G.me : G.race.riders.find((x) => x.id === id), Pr = PYR.pros;
      if (!r) return '';
      if (r.teamId || r.proTeamId) return r.teamId || r.proTeamId;
      const pro = r === G.me && Pr ? Pr.find(Pr.idOfName(store.state.rider.name)) : null;
      return pro ? pro.pro.team : '';
    },
    /** Le gagnant est-il de la même équipe que ce coureur ? */
    allied(id) { const first = G.roll && G.roll.list.find((e) => Ro.place(G.roll, e.id) === 1), q = first ? T.squadOf(id) : ''; return !!q && q === T.squadOf(first.id); },

    /** Vue 3D (view3d.js) : la place de chacun à cette image ; la vue lit aussi la météo à la position du joueur. */
    publish3d(s, y, others, t, at, frac, ext) {
      const me = G.me, L = G.ctx.course.length;
      // après la ligne, chacun roule encore puis s'arrête (rollout.js) ; en direct, avant le départ, les autres sont rangés derrière la ligne
      const mine = Ro.at(G.roll, meId(), frac, ext), podium = (id) => { const p = G.roll ? Ro.place(G.roll, id) : 0; return p <= 3 ? p : 0; }, al = (id) => podium(id) > 1 && T.allied(id);
      if (mine) { s = L + mine.d; y = mine.y; at = null; }
      if (G.mode === 'live' && (t <= 0 || !G.back)) G.back = Ro.gridBack(others.filter((o) => o.live), y);
      // Course 3D, mode équipe : réserves des coéquipiers (marqueurs dans la vue) et FC du coureur piloté (respiration), deux fois par seconde
      const nowMs = performance.now();
      if (!G.feel || nowMs - G.feel.at > 500) {
        const fs = me.fuel ? Fu.status(me.fuel) : null;
        const mates = new Map();
        if (G.team) for (const r of G.team.own) mates.set(r.id, { e: r.fuel ? Fu.status(r.fuel).energy : undefined, w: r.st.wbal / Math.max(1, PYR.sim.w0Of(r.ctx, r.st)) });
        G.feel = { at: nowMs, hr: (pulseOf() || {}).bpm || (fs && Number.isFinite(fs.hr) ? fs.hr : undefined), e: fs ? fs.energy : undefined, mates };
      }
      const mate = (id) => G.feel.mates.get(id), sex = G.team ? me.sex : store.state.rider.sex === 'f' ? 'f' : 'm';   // en équipe, celui du coureur piloté
      PYR.view3d.publish({
        course: G.ctx.course, cps: G.cps, feed: G.feed, t, rt: ext === undefined ? G.race.t - 1 + frac : G.race.t + ext,
        k: G.after ? G.after.k : T.effScale(timeScale()),
        run: G.running && !T.filming() && (!!G.after || (!G.finished && performance.now() >= G.slow.holdUntil)),
        cel: G.cel ? G.cel.i : undefined,
        note: T.vrNote(),                                               // casque : la consigne, sur son compteur
        coach: coach() ? PYR.coach.cue() || undefined : undefined,      // ce que disent les voix de l'entraînement
        me: {
          id: meId(), name: myName(), color: G.team ? G.me.color : myColor(), sex, bc: store.state.game.paint || undefined, kit: G.team ? undefined : store.state.game.maillot || undefined, kind: source(), s, y, v: mine ? mine.v : at && at.roll ? at.roll : me.incident ? 0 : me.st.v, P: mine ? 0 : G.lastP, w: me.st.wbal / G.ctx.w0,
          hr: G.feel.hr, e: G.feel.e, own: !!G.team,
          dr: me.draft && me.draft.k > 0 && me.draft.k < 1 ? 1 - me.draft.k : 0, po: me.posture ? me.posture.id : undefined, st: !!me.incident && !(at && at.roll), fin: !!me.finished, ft: me.finished ? me.time : undefined, pl: podium(meId()), al: al(meId()), cp: G.ctx.cp,
          h: at ? at.h : undefined, b: at ? at.b : undefined, c: at ? at.c : undefined, fl: at ? at.fl : undefined,
          free: !mine && ((me.lat && me.lat.manual) || (at && at.out)) ? 1 : 0, // trajectoire manuelle : la vue le laisse aller sur le bas-côté
          // ton vélo et ta tenue en 3D, ceux de la vitrine du magasin
          gear: PYR.gearArt ? PYR.gearArt.gear3d({ rider: Object.assign({}, store.state.rider, { sex }), bike: store.state.bike, picks: store.state.shop || {} }) : undefined,
        },
        others: others.map((o) => {
          // fantôme (plan optimal, défi) : sa vitesse d'après sa trace ; il est arrivé quand son temps est passé
          const ghost = !o.bot && !o.live;
          if (o.roll) return { id: o.id, name: o.name, color: o.color, sex: o.sex, kind: o.bot ? 'bot' : o.kind || 'avatar', s: L + o.roll.d, y: o.roll.y, v: o.roll.v, P: 0, fin: true, ft: o.time, pl: podium(o.id), al: al(o.id), own: o.own && mate(o.id) ? true : undefined };
          if (ghost && t >= o.time) { const g = Ro.ghost(L - R.tracePosAt(o.trace, o.time - 1), t - o.time); return { id: o.id, name: o.name, color: o.color, sex: o.sex, kind: 'ghost', s: L + g.d, v: g.v, P: 0, fin: true }; }
          if (o.live && G.back) { const b = G.back.get(o.id); if (b) o.s -= b * Ro.backAt(o.s); }
          return {
            id: o.id, name: o.name, color: o.color, sex: o.sex, kind: o.bot ? 'bot' : o.live ? o.kind || 'avatar' : 'ghost', s: o.s, y: o.y, P: o.P, po: o.po,
            v: ghost ? (t > 0 ? Math.max(0, R.tracePosAt(o.trace, t + 1) - o.s) : 0) : o.at && o.at.roll ? o.at.roll : o.v, st: o.stopped && !(o.at && o.at.roll), h: o.at ? o.at.h : undefined, b: o.at ? o.at.b : undefined, c: o.at ? o.at.c : undefined, fl: o.at ? o.at.fl : undefined, free: o.at && o.at.out ? 1 : 0,
            fin: ghost ? t >= o.time : o.time !== null && o.time !== undefined,
            own: o.own && mate(o.id) ? true : undefined, e: o.own && mate(o.id) ? mate(o.id).e : undefined, w: o.own && mate(o.id) ? mate(o.id).w : undefined,
          };
        }),
      });
    },

    /** Classement instantané et écart avec l'adversaire le plus proche devant (ou derrière). */
    standings() {
      const st = G.st;
      const t = st.t;
      const rivals = T.others(t);
      if (!rivals.length) return null;
      let ahead = 0, bestAhead = null, bestBehind = null;
      for (const o of rivals) {
        let gap; // > 0 : l'adversaire est devant (secondes)
        if (o.live || o.bot) gap = o.time !== null && o.time !== undefined ? Infinity : (o.s - st.s) / Math.max(1, st.v);
        else gap = t - R.traceTimeAt(o.trace, st.s, o.time);
        if (gap > 0) { ahead++; if (!bestAhead || gap < bestAhead.gap) bestAhead = { o, gap }; }
        else if (!bestBehind || gap > bestBehind.gap) bestBehind = { o, gap };
      }
      return { rank: ahead + 1, total: rivals.length + 1, ahead: bestAhead, behind: bestBehind };
    },

    /**
     * Classement en direct : tous les coureurs (toi compris) dans l'ordre de la course, avec leur écart avec toi en temps
     * et en distance. Écart en temps : d'après leur trace pour un fantôme (le plan, un défi), sinon la distance divisée
     * par la vitesse du poursuivant. Les arrivés sont classés au temps, avant ceux qui roulent encore.
     */
    boardRows() {
      const st = G.st, L = G.ctx.course.length, t = st.t;
      const myFin = st.finished;
      const myS = myFin ? L : G.mode === 'live' && G.renderS !== undefined ? G.renderS : st.s;
      const myV = Math.max(1, st.v);
      const rows = [{ me: true, id: meId(), name: G.team ? G.me.name : trad('Toi'), color: G.team ? G.me.color : PYR.charts.theme().s2, s: myS, v: st.v, fin: myFin, time: myFin ? st.tFinish : null, dt: 0, dd: 0 }];
      for (const o of T.others(t)) {
        const ghost = !o.live && !o.bot;
        const fin = ghost ? o.s >= L - 0.5 : o.time !== null && o.time !== undefined;
        const row = { me: false, id: o.id, name: o.name, color: o.color, s: fin ? L : o.s, v: o.stopped ? 0 : o.v, fin, time: fin ? o.time : null, stopped: !!o.stopped, mate: !!o.own,
          // rôle et objectif du moment d'un coureur virtuel (stratégies)
          info: o.strat && PYR.strategy ? `${PYR.strategy.ROLES[o.strat.role].label} — ${o.strat.label}` : null };
        row.dd = row.s - myS; // > 0 : devant toi (m)
        if (myFin && fin) row.dt = row.time !== null ? st.tFinish - row.time : 0; // > 0 : arrivé avant toi
        else if (myFin) row.dt = -Infinity;                                       // encore en route : derrière toi
        else if (fin) row.dt = t + (L - myS) / myV - (row.time ?? t); // estimé : quand tu passeras la ligne, à ta vitesse, moins son temps
        else if (ghost) row.dt = t - R.traceTimeAt(o.trace, myS, o.time);
        else row.dt = row.dd >= 0 ? row.dd / myV : row.dd / Math.max(1, row.v || myV);
        rows.push(row);
      }
      rows.sort((a, b) => {
        if (a.fin && b.fin) return (a.time ?? 0) - (b.time ?? 0) || (a.me ? -1 : b.me ? 1 : 0);
        if (a.fin !== b.fin) return a.fin ? -1 : 1;
        return b.s - a.s || (a.me ? -1 : b.me ? 1 : 0);
      });
      return rows;
    },

    renderBoard() {
      const box = $('#game-classif'), title = $('#game-classif-title');
      if (!box || (!G.boardDirty && T.bare())) return;
      const nowMs = performance.now();
      if (nowMs - G.lastBoard < 350 && !G.boardDirty && !box.hidden) return; // quelques fois par seconde suffisent
      const rows = G.me && G.st && G.ctx ? T.boardRows() : null;
      const on = !!rows && rows.length >= 2;
      box.hidden = !on; title.hidden = !on;
      if (!on) return;
      if (G.ctab !== 'stage' && T.classTabs().some((x) => x.id === G.ctab)) return; // un autre onglet est affiché
      G.lastBoard = nowMs; G.boardDirty = false;
      const meIdx = rows.findIndex((r) => r.me), lead = rows[0];
      const myFin = rows[meIdx].fin;
      const time = (x) => { const a = Math.abs(x); return a < 60 ? `${U.fmt(a, 1)} s` : U.fmtClock(a); };
      const dist = (x) => { const a = Math.abs(x); return a < 1000 ? `${U.fmt(a, 0)} m` : `${U.fmt(a / 1000, 2)} km`; };
      // résumé : le premier, et l'écart avec lui
      const lead_ = $('#board-lead');
      if (meIdx === 0) {
        const next = rows[1];
        lead_.textContent = next.fin && !rows[0].fin ? '' : trad`Tu mènes${Number.isFinite(next.dt) ? trad` : ${time(next.dt)} · ${dist(next.dd)} d'avance sur ${next.name}` : ''}`;
        if (rows[0].fin) lead_.textContent = trad`Tu as gagné${Number.isFinite(next.dt) ? trad`, ${time(next.dt)} devant ${next.name}` : ''}`;
      } else {
        lead_.textContent = lead.fin ? trad`${lead.name} est arrivé en ${U.fmtClock(lead.time)}`
          : trad`${lead.name} mène : ${time(lead.dt)} · ${dist(lead.dd)} devant toi`;
      }
      // lignes affichées : tous si peu nombreux (ou « Tous »), sinon le podium et ceux qui t'entourent
      const n = rows.length;
      const keep = new Set();
      if (n <= 10 || G.boardAll) rows.forEach((_, i) => keep.add(i));
      else {
        for (let i = 0; i < 3; i++) keep.add(i);
        for (let i = Math.max(0, meIdx - 3); i <= Math.min(n - 1, meIdx + 3); i++) keep.add(i);
      }
      const table = $('#board-table'), sc = $('#board-scroll'), prevTop = sc.scrollTop, toggled = G.boardToggled;
      G.boardToggled = false;
      D.clear(table);
      table.appendChild(h('thead', null, h('tr', null,
        h('th', null, '#'), h('th', null, T.fem() ? trad('Coureuse') : trad('Coureur')), h('th', { class: 'r', title: trad('Écart avec toi en temps') }, trad('Temps')), h('th', { class: 'r', title: trad('Écart avec toi en distance') }, 'Distance'), h('th', { class: 'r' }, 'km/h'))));
      const body = h('tbody');
      let prev = -1;
      rows.forEach((r, i) => {
        if (!keep.has(i)) return;
        if (prev >= 0 && i > prev + 1) body.appendChild(h('tr', { class: 'skip' }, h('td', { colspan: '5' }, trad`… ${i - prev - 1} autre${i - prev - 1 > 1 ? 's' : ''} ${T.word(i - prev - 1)}`)));
        prev = i;
        let tCell, dCell;
        if (r.me) { tCell = '—'; dCell = r.fin ? trad`arrivé ${U.fmtClock(r.time)}` : `km ${U.fmt(r.s / 1000, 2)}`; }
        else {
          const sign = r.dd >= 0 ? '▲' : '▼';
          const cls = r.dd >= 0 ? 'ahead' : 'behind';
          if (r.fin && myFin) { tCell = h('span', { class: r.dt > 0 ? 'ahead' : 'behind' }, `${r.dt > 0 ? '▲' : '▼'} ${time(r.dt)}`); dCell = h('span', { class: 'done' }, trad`arrivé ${U.fmtClock(r.time)}`); }
          else if (r.fin) { tCell = h('span', { class: 'ahead' }, `▲ ${time(r.dt)}`); dCell = h('span', { class: 'done' }, trad`arrivé ${U.fmtClock(r.time)}`); }
          else if (myFin) { tCell = h('span', { class: 'behind' }, trad('▼ en route')); dCell = h('span', { class: 'behind' }, `▼ ${dist(r.dd)}`); }
          else { tCell = h('span', { class: cls }, `${sign} ${time(r.dt)}`); dCell = h('span', { class: cls }, `${sign} ${dist(r.dd)}`); }
        }
        body.appendChild(h('tr', { class: r.me ? 'me' : r.mate ? 'mate' : '' },
          h('td', null, String(i + 1)),
          h('td', { class: 'name', title: r.info ? `${r.name} · ${r.info}` : r.name }, (r.me && PYR.avatar.span(20, r.color)) || h('span', { class: 'dot', style: { '--c': r.color } }), r.name, r.stopped ? ' ⚠' : ''),
          h('td', { class: 'r' }, tCell), h('td', { class: 'r' }, dCell),
          h('td', { class: 'r' }, r.v !== undefined && r.v !== null && !r.fin ? U.fmt(r.v * 3.6, 0) : '–')));
      });
      table.appendChild(body);
      // ta ligne reste visible ; avec « Tous », la liste garde la position où on l'a laissée
      const meRow = body.querySelector('tr.me');
      if (G.boardAll && !toggled) sc.scrollTop = prevTop;
      else if (meRow && sc.scrollHeight > sc.clientHeight) sc.scrollTop = Math.max(0, meRow.offsetTop - (sc.clientHeight - meRow.offsetHeight) / 2);
    },

    renderHud(force) {
      const me = G.me, st = G.st, ctx = G.ctx;
      if (!me || !st || !ctx) return;
      if (G.team && PYR.teamPanel) PYR.teamPanel.update(!!force);
      $('#hud-speed').textContent = U.fmt(st.v * 3.6, 1);
      $('#hud-power').textContent = U.fmt(G.lastP || 0, 0);
      const cond = {};
      PYR.sim.conditions(ctx, Math.min(st.s, ctx.course.length - 1), st.t, cond);
      $('#hud-grade').textContent = U.fmt(cond.grade * 100, 1);
      T.renderWeather(cond);
      $('#hud-time').textContent = U.fmtClock(st.t);
      const gap = $('#hud-gap');
      const sd = st.t > 0 ? T.standings() : null;
      if (sd) {
        const ref = sd.ahead || sd.behind;
        const vs = ref ? (Number.isFinite(ref.gap) ? `${U.fmtDelta(ref.gap)} vs ${ref.o.name}` : trad`${ref.o.name} est arrivé`) : '';
        gap.textContent = `${sd.rank}${trad.rang(sd.rank, false, true)}/${sd.total}${vs ? ' · ' + vs : ''}`;
      } else gap.textContent = '';
      T.renderDraft();
      for (const id of ['#hud-gap', '#hud-draft-sub', '#hud-tte-sub']) { const n = $(id); n.title = n.textContent; } // texte tronqué sur petit écran
      T.renderNext();
      T.renderBoard();
      T.watchCrossings();
      T.watchSlow();
      // W′bal (rapporté au W′ du moment : fringale, blessure, modèle physiologique)
      const w0 = PYR.sim.w0Of(ctx, st);
      const f = U.clamp(st.wbal / w0, 0, 1);
      const fill = $('#hud-wbal-fill');
      fill.style.width = (f * 100).toFixed(1) + '%';
      fill.style.background = levelColor(f);
      $('#hud-wbal').textContent = trad`${U.fmt(f * 100, 0)} % · ${U.fmt(st.wbal / 1000, 1)} kJ${f > 0.5 ? '' : f > 0.2 ? trad(' — attention') : f > 0.05 ? trad(' — presque vide') : trad(' — épuisé')}`;
      T.renderFuel();
      T.renderFeed();
      T.renderTactics();
      const avail = T.computeLimits();
      T.renderTte();
      G.hudx = { grade: cond.grade * 100, sd, avail, wf: f };
      // bannière (hors compte à rebours du direct)
      if (!(G.mode === 'live' && Date.now() < G.liveStart) && !G.finished) {
        let banner = '', info = false;
        const fs = me.fuel ? Fu.status(me.fuel) : null;
        const holdLeft = Sd.holdLeft(G.slow, performance.now());
        if (holdLeft > 0 && G.running) { banner = trad`${G.slow.tip}. Reprise dans ${Math.ceil(holdLeft)} s`; info = true; }
        else if (me.incident) banner = trad`${me.incident.type === 'crash' ? trad('Chute ! Tu repars') : trad('Crevaison ! Dépannage')} dans ${U.fmtClock(me.incident.until - st.t)}`;
        else if (G.auto) { banner = trad('Pilote automatique : le cycliste suit la stratégie optimale'); info = true; }
        else if (st.wbal < 1 && (G.lastPcmd || 0) > ctx.cp * st.capK + 1) banner = trad('W′ épuisé : impossible de dépasser la puissance critique !');
        else if (fs && fs.phys && fs.phys.critical) banner = trad`Coup de chaleur : ${U.fmt(fs.phys.Tc, 1)} °C au noyau, ta commande centrale lâche — ralentis et bois`;
        else if (fs && fs.phys && fs.phys.hypo) banner = trad`Hypoglycémie (${U.fmt(fs.phys.glu, 1)} mmol/L) : mange des glucides rapides (gel, touche M)`;
        else if (fs && fs.bonk) banner = trad('Fringale ! Mange vite (touche M)');
        else if (fs && fs.dehydrated && fs.fluid > 0) banner = trad('Déshydratation : bois (touche B)');
        else if (fs && fs.phys && fs.phys.hypoNa) banner = trad`Natrémie basse (${U.fmt(fs.phys.Na, 0)} mmol/L) : trop d'eau pure, préfère une boisson salée`;
        else if (ctx.softRec && st.over) banner = trad`Au-dessus de ton record sur ${durLabel(st.overD)} (${U.fmt(st.overUse * 100, 0)}\u00a0%) : ta réserve anaérobie se ${(G.lastP || 0) >= ctx.cp * (st.capK > 0 ? st.capK : 1) ? trad`vide ${U.fmt(st.overK, 1)} fois plus` : trad`recharge ${U.fmt(st.overK, 1)} fois moins`} vite`;
        else if (cond.wet > 0.4) banner = trad`Route mouillée : adhérence réduite, risque de chute ×${U.fmt(cond.crashK, 1)}`;
        else if (fs && fs.phys && fs.phys.hot) { banner = trad`Chaleur : ${U.fmt(fs.phys.Tc, 1)} °C au noyau, capacité −${U.fmt((1 - fs.phys.mT * fs.phys.VA_T) * 100, 0)} % — bois (touche B)`; info = true; }
        else if (fs && fs.phys && fs.phys.gutFull) { banner = trad`Estomac chargé : ${U.fmt(fs.phys.gut, 0)} g de glucides en attente, risque d'inconfort digestif`; info = true; }
        else if (!(fs && fs.phys) && cond.heatK < 0.97) { banner = trad`Chaleur : −${U.fmt((1 - cond.heatK) * 100, 0)} % de capacité, pense à boire (touche B)`; info = true; }
        else if (T.inFeedZone()) { banner = trad('Zone de ravitaillement : prends ta musette (touche R)'); info = true; }
        else if (!ctx.softRec && st.capped && avail.capM < avail.capW) banner = T.recordText();
        else if (!ctx.softRec && G.usage.use >= 0.97 && st.t > 5) { banner = trad`Courbe record presque atteinte (${durLabel(G.usage.d)} : ${U.fmt(G.usage.use * 100, 0)} %) : tu vas être limité`; info = true; }
        else if (cond.W > 0.5 && ctx.gusts && ctx.course.wAmp[cond.i] > 0 && cond.W > ctx.course.wMean[cond.i] * 1.25) { banner = trad`Rafale ! ${U.fmt(cond.W * 3.6, 0)} km/h`; info = true; }
        if (coach() && !(holdLeft > 0 && G.running)) banner = '';        // pendant une séance, la consigne seule parle : ni chute ni limite à annoncer
        const b = $('#hud-banner');
        b.hidden = !banner;
        b.textContent = banner;
        b.classList.toggle('info', info);
      }
      if (force || (Math.random() < 0.35 && !T.bare())) T.renderStats();
      if (PYR.gameMobile) PYR.gameMobile.update(T.snapshot());
    },

    /**
     * Instantané du HUD pour l'écran de course mobile (game-mobile.js) : valeurs calculées par renderHud, plus l'état
     * des commandes. null tant que la partie n'est pas prête.
     */
    snapshot() {
      const x = G.hudx, me = G.me, st = G.st, ctx = G.ctx;
      if (!x || !me || !st || !ctx) return null;
      const kc = st.capK > 0 ? st.capK : 1;
      const fs = me.fuel ? Fu.status(me.fuel) : null; const pulse = pulseOf();
      return {
        v: st.v * 3.6, p: G.lastP || 0, capped: !!st.capped, grade: x.grade, t: st.t, s: st.s, rest: Math.max(0, ctx.course.length - st.s),
        rank: x.sd ? x.sd.rank : 0, total: x.sd ? x.sd.total : 0,
        shown: shownCmd(), cap: x.avail.cap, cp: ctx.cp * kc, ftp: me.athlete.ftp,
        max: Math.min(G.gaugeMax, Math.ceil(1.5 * me.athlete.ftp / 10) * 10), // la barre s'arrête à la zone Z6 : au-delà, le sprint
        wf: x.wf, over: !!st.over, wkJ: st.wbal / 1000,
        fuel: fs ? {
          energy: fs.energy, hydration: fs.hydration, gut: fs.gut, fluid: fs.fluid, gutFrac: fs.gutFrac, gutParts: fs.gutParts, split: fs.split,
          stomach: fs.stomach, intestine: fs.intestine, absorbing: fs.absorbing, ceiling: fs.ceiling, trend: fs.trend,
          bonk: fs.bonk, dehydrated: fs.dehydrated, gels: fs.gels, bars: fs.bars,
          phys: fs.phys,             // modèle physiologique (metabo.status), sinon null
          // poches et bidons : contenants (contenu, volume restant), stock par aliment, délais avant de pouvoir remanger ou reboire
          containers: fs.containers, stock: fs.stock,
          eatIn: Math.max(0, Fu.EAT_COOLDOWN - (st.t - me.fuel.lastEat)), drinkIn: Math.max(0, Fu.DRINK_COOLDOWN - (st.t - me.fuel.lastDrink)),
        } : null,
        // durée tenable : les trois limites séparément (W′, courbe de puissance record, fringale), la puissance moyenne sur 5 s et la PC
        tte: G.tteKey && G.tteVal ? { t: G.tteVal.t, by: G.tteVal.by, wprime: G.tteVal.wprime, record: G.tteVal.record, fuel: G.tteVal.fuel } : null,
        ttP: avg(G.pHist), tteHelp: tteHelp(), tteTitle: $('#hud-tte').parentElement.title, gutTitle: $('#hud-energy-meter').title,
        draft: me.incident || st.t === 0 ? 0 : avg(G.savedHist), savedKJ: me.stats.savedJ / 1000,
        // statistiques de l'étape en cours (colonne de gauche sur grand écran)
        avgV: st.s / Math.max(1, st.t) * 3.6, avgP: me.stats.sumP / Math.max(1, st.t), np: me.stats.npCnt ? Race.np(me) : 0,
        workKJ: me.stats.sumP / 1000, shelteredPct: 100 * me.stats.shelteredS / Math.max(1, st.t),
        started: st.t > 0 || G.running, kit: Fu.normKit(store.state.game.kit), // avant le départ, le matériel se prépare
        wMinKJ: Math.max(0, me.stats.wMin) / 1000, pMaxW: me.stats.pMax, pulls: me.tac.pulls || 0,
        formLabel: me.form ? me.form.label : '', machine: G.machineFrom || '',
        mode: G.auto ? 'auto' : me.tac.mode, layers: G.auto ? { follow: false, cover: false, relay: false } : Tac.layersOf(me),
        paused: G.ready && !G.running && !G.finished, finished: G.finished, live: G.mode === 'live',
        fwd: G.fwd || [], usage: G.usage || { use: 0, d: 1 },
        slowed: G.slowed, scale: timeScale(), source: source(),
        boost: me.tac.mode === 'sprint' && me.human ? me.tac.boost || 0 : 0,
        // mode relais : « Passer le relais » (possible en tête du groupe) et durée d'un relais (fixée hors partie solo)
        followW: Number(store.state.game.followW) || 0, followPpr: Number(store.state.game.followPpr) || 100,
        relayW: Number(store.state.game.relayW) || 0, relayPpr: Number(store.state.game.relayPpr) || 100,
        pulling: me.tac.mode === 'relay' && me.tac.phase === 'pull',
        // peloton en 2D : zoom peloton, en bordure (vent de côté, contre le bord, mal abrité)
        // vent au cycliste (conditions de la seconde écoulée) : vitesse du vent, direction où il souffle dans le repère du cycliste
        // (0° : vers l'avant, 180° : vers l'arrière, donc vent de face), vitesse du vent apparent, composantes de face et de côté
        wind: windOf(me), hr: fs && fs.phys ? fs.phys : null,
        hrBpm: pulse ? pulse.bpm : fs && Number.isFinite(fs.hr) ? fs.hr : null, // FC (bpm) : mesurée (capteur cardio), sinon le modèle physiologique, sinon la FC simple (fuel.js)
        hrFrom: pulse ? pulse.from : 'model',
        arcade: !!(G.rules && G.rules.arcade),
        team: G.team ? { i: G.team.own.indexOf(me) + 1, n: G.team.own.length } : null, // mode équipe : place du coureur piloté dans la liste
        northUp: !!store.state.game.northUp, peloton: !!me.lat, closeUp: !!G.closeUp, tiltable: 'DeviceOrientationEvent' in window, tilt: !!G.tiltOn, edge: !!(me.lat && me.draft && me.draft.edge),
        pullSec: G.race ? G.race.rules.pullSec : Number.isFinite(Number(store.state.game.pullSec)) ? Number(store.state.game.pullSec) : 30, pullFixed: G.mode !== 'solo',
      };
    },

    /** Fenêtre d'explication d'une jauge de la page de préparation : tenable, W′, glycogène ou hydratation. */
    explain(kind) {
      const p = (t) => h('p', null, t);
      const now = (t) => h('p', { class: 'hint' }, t);
      const E = {
        tte: [trad('Durée tenable'), [p(tteHelp()), G.ctx && G.ctx.softRec ? p(trad('Deux limites jouent : la réserve W′ (au-dessus de la puissance critique) et le glycogène (fringale). La plus proche fixe la durée affichée.')) : p(trad('Trois limites jouent : la réserve W′ (au-dessus de la puissance critique), la courbe de puissance record (PPR : ce que tu sais produire pour chaque durée) et le glycogène (fringale). La plus proche fixe la durée affichée ; « roue libre » veut dire qu\'aucune ne te limite à cette puissance.')), now(`Maintenant : ${$('#hud-tte').textContent} ${$('#hud-tte-sub').textContent}`.trim())]],
        wbal: [trad('W′ (réserve d\'effort)'), [p(trad('W′ est ta réserve d\'énergie au-dessus de ta puissance critique : elle se vide quand tu roules plus fort que ta puissance critique et se reconstitue quand tu roules en dessous.')), p(trad('À 0 %, tu es à bout : tu ne peux plus tenir qu\'une puissance proche de ta puissance critique.')), now(trad`Maintenant : ${$('#hud-wbal').textContent}`)]],
        energy: [trad('Énergie (glycogène)'), [p(trad('Le glycogène est le carburant stocké dans tes muscles et ton foie. Il baisse avec l\'effort, plus vite quand tu roules fort ; à zéro, c\'est la fringale et ta puissance s\'effondre.')), p(trad('Avec le modèle physiologique, la barre montre le glycogène des muscles (vert) puis celui du foie (jaune pâle). La partie hachurée représente les glucides avalés et pas encore absorbés : dans l\'intestin (vert), ou encore dans l\'estomac (marron) ; manger (gels, barres, boissons) recharge la barre.')), now(trad`Maintenant : ${$('#hud-energy').textContent}`)]],
        hydra: [trad('Hydratation'), [p(trad('L\'hydratation baisse avec la durée et la chaleur ; une fois déshydraté, tu perds en puissance et tu digères moins bien.')), p(trad('Bois régulièrement dans tes bidons ou ton camelback pour la maintenir.')), now(trad`Maintenant : ${$('#hud-hydra').textContent}`)]],
      }[kind];
      if (E) D.modal({ title: E[0], body: E[1], actions: [{ label: trad('Fermer'), primary: true }] });
    },

    /** Limites « W′ > » et « PPR < » du joueur (réglage enregistré, en %) transmises à sa tactique. */
    applyFollowLimits() {
      const me = G.me, g = store.state.game;
      if (!me) return;
      // téléphone : pas de réglages W′ > ni PPR <, donc aucune limite pour « Suivre » (ni pour le relais, voir plus bas)
      const phone = !!(PYR.gameMobile && PYR.gameMobile.isPhone());
      me.tac.wLimit = phone ? 0 : U.clamp(Number(g.followW) || 0, 0, 95) / 100;
      me.tac.pprLimit = phone ? 1 : U.clamp(Number(g.followPpr) || 100, 5, 100) / 100;
      me.tac.relayW = U.clamp(Number(g.relayW) || 0, 0, 95) / 100;
      me.tac.relayPpr = U.clamp(Number(g.relayPpr) || 100, 5, 100) / 100;
      // téléphone : le joueur gère lui-même son effort et reprend le relais en le désactivant puis en le réactivant : ni durée ni limites
      me.tac.relayFree = phone;
    },

    /**
     * Règle une limite en % (clé 'followW', 'followPpr', 'relayW' ou 'relayPpr') en cours de partie : enregistrée sans relancer la
     * partie, appliquée aussitôt.
     */
    setFollowLimit(key, v) {
      const n = Number(v);
      if (!Number.isFinite(n) || !/^(follow|relay)(W|Ppr)$/.test(key)) return;
      store.set('game.' + key, /W$/.test(key) ? U.clamp(Math.round(n), 0, 95) : U.clamp(Math.round(n), 5, 100), true);
      T.applyFollowLimits();
    },

    /** « Passer le relais » : le joueur qui mène se laisse glisser tout de suite. */
    passRelay() {
      const me = G.me;
      if (!me || G.finished || G.auto) return;
      if (Tac.passRelay(me, me.st.t)) { T.renderTactics(); T.renderHud(true); }
    },

    /** Durée d'un relais en cours (s) ; 0 : sans limite de durée. */
    pullSec() {
      const v = G.race ? G.race.rules.pullSec : Number(store.state.game.pullSec);
      return Number.isFinite(v) ? v : 30;
    },

    /**
     * Durée d'un relais (s), réglable en cours de partie solo : elle s'applique tout de suite aux relais de tous les coureurs.
     * Enregistrée sans relancer la partie (le réglage du panneau, lui, la relance quand elle n'a pas commencé).
     */
    setPullSec(v) {
      const n = Number(v);
      if (G.mode !== 'solo' || v === '' || !Number.isFinite(n)) return;
      const sec = n === 0 ? 0 : Math.min(300, Math.max(5, Math.round(n))); // de 5 s à 5 min ; 0 : aucune limite de durée (« inf »)
      store.set('game.pullSec', sec, true);
      if (G.race) G.race.rules.pullSec = sec;
      if (G.rules) G.rules.pullSec = sec;
      const sel = $('#g-pull');
      if (sel) {
        if (![...sel.options].some((o) => Number(o.value) === sec)) { // durée absente de la liste du panneau : on l'y ajoute
          const o = h('option', { value: String(sec) }, sec === 0 ? trad('Sans limite') : sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);
          const after = [...sel.options].find((x) => Number(x.value) > sec);
          sel.insertBefore(o, after || null);
        }
        sel.value = String(sec);
      }
      T.renderTactics();
    },

    /**
     * Limites de puissance du moment : limite de la seconde qui vient (jauge), courbe disponible à partir de maintenant (5 s … 1 h) et
     * part de la courbe record utilisée. Renvoie la limite de la seconde (availablePower).
     */
    computeLimits() {
      const ctx = G.ctx, st = G.st;
      const avail = PYR.sim.availablePower(ctx, st);
      G.capNow = avail.cap;
      T.renderGauge(avail.cap);
      const kcr = st.capK > 0 ? st.capK : 1, mmpR = ctx.mmpAt || ctx.athlete.mmp;
      const fw = PYR.sim.forwardCurve(ctx, st, FWD_TAUS);
      G.fwd = FWD_TAUS.map((tau, i) => ({ tau, P: fw[i], rec: mmpR(tau) * ctx.marginK * kcr }));
      G.usage = PYR.sim.recordUsage(ctx, st);
      return avail;
    },

    /**
     * Rafraîchit tout ce qui dépend des limites : jauge, durée tenable, bandes de la barre, ligne Record. Appelé à chaque image,
     * à chaque modification de la consigne (curseur, boutons, tactiques) et même en pause : la durée tenable suit aussitôt la puissance
     * demandée sans attendre le prochain rafraîchissement du HUD.
     */
    renderLimits() {
      if (!G.me || !G.st || !G.ctx || !G.hudx) return;
      G.hudx.avail = T.computeLimits();
      T.renderTte();
      if (PYR.gameMobile) PYR.gameMobile.update(T.snapshot());
    },

    /** Puissance (W) à laquelle on calcule la durée tenable : la consigne du moment, au plus la limite de la seconde qui vient. */
    tenablePower() {
      const cap = G.capNow === undefined ? Infinity : G.capNow;
      return Math.max(0, Math.min(shownCmd(), cap));
    },

    /**
     * Message de fatigue : la puissance limite et le point de la courbe de puissance record qui la fixe (durée de la fenêtre et
     * record de cette durée, interpolé linéairement entre les deux points voisins de la courbe).
     */
    recordText() {
      const b = PYR.sim.recordBinding(G.ctx, G.st);
      const ahead = G.fwd ? G.fwd.filter((f) => f.tau === 15 || f.tau === 60 || f.tau === 300).map((f) => trad`${durLabel(f.tau)} : ${U.fmt(f.P, 0)} W`).join(', ') : '';
      return trad`Fatigue : puissance limitée à ${U.fmt(b.P, 0)} W par ta courbe record (${durLabel(b.d)}${b.sustain ? trad(', anticipé') : ''} : record ${U.fmt(b.rec, 0)} W)${ahead ? trad` · tenable ${ahead}` : ''}`;
    },

    /** Watts économisés grâce à l'aspiration (dans les roues, ou un peu devant un groupe). */
    renderDraft() {
      const me = G.me, d = me.draft;
      const el = $('#hud-draft'), sub = $('#hud-draft-sub');
      const saved = avg(G.savedHist);
      el.parentElement.classList.toggle('shelter', d.role === 'follow');
      el.parentElement.classList.toggle('edge', !!d.edge && !me.incident);
      if (me.incident || me.st.t === 0) { el.textContent = '–'; sub.textContent = ''; return; }
      if (d.edge) {
        // peloton en 2D, vent de côté : contre le bord sous le vent, sans place dans l'éventail
        el.textContent = `−${U.fmt(saved, 0)} W`;
        sub.textContent = trad`en bordure · abri ${U.fmt(d.R * 100, 0)} %`;
      } else if (d.role === 'follow') {
        const wheel = d.wheel && G.race ? (G.race.riders.find((r) => r.id === d.wheel) || {}).name : null;
        el.textContent = `−${U.fmt(saved, 0)} W`;
        sub.textContent = trad`abri ${U.fmt(d.R * 100, 0)} %${wheel ? ' · ' + wheel : ''}`;
      } else if (d.R > 0.004) {
        el.textContent = `−${U.fmt(saved, 0)} W`;
        sub.textContent = trad('en tête du groupe');
      } else {
        el.textContent = '0 W';
        sub.textContent = trad('seul au vent');
      }
    },

    /**
     * Durée pendant laquelle la puissance actuelle (moyenne sur 5 s) peut encore être tenue : le plus petit du temps avant
     * épuisement de W′ (au-dessus de la PC seulement) et du temps avant d'être limité par la courbe de puissance record
     * (les fenêtres glissantes que le jeu impose, calculées comme la courbe de la page Performance), et de la fringale.
     * Le détail est dans l'info-bulle.
     */
    renderTte() {
      const el = $('#hud-tte'), sub = $('#hud-tte-sub'), card = el.parentElement;
      const P = T.tenablePower();
      if (G.me.incident || P < 30) { el.textContent = '–'; sub.textContent = G.me.st.t ? trad('roue libre') : ''; card.title = tteHelp(); G.tteKey = null; G.tteNow = null; return; }
      // le calcul parcourt les fenêtres de la courbe record : une fois par seconde de jeu et par puissance arrondie suffit
      const key = G.me.st.t + '|' + Math.round(P);
      if (key !== G.tteKey) { G.tteKey = key; G.tteVal = Race.timeToExhaustion(G.me, P); }
      const tte = G.tteVal;
      G.tteNow = tte.t;
      const clock = (t) => (Number.isFinite(t) ? U.fmtClock(t) : '> 6 h');
      el.textContent = clock(tte.t);
      sub.textContent = trad`à ${U.fmt(P, 0)} W${tte.by ? ' · ' + { wprime: 'W′', record: trad('courbe record'), fuel: trad('fringale') }[tte.by] : ''}`;
      card.title = trad`${tteHelp()}\nÀ ${U.fmt(P, 0)} W : épuisement de W′ dans ${clock(tte.wprime)}${G.ctx.softRec ? '' : trad`, limité par la courbe de puissance record dans ${clock(tte.record)}`}`
        + (G.me.fuel ? trad`, fringale dans ${clock(tte.fuel)}` : '') + '.';
    },

    /** Prochain point de passage : sprint, sommet classé (pied puis sommet) ou arrivée. */
    renderNext() {
      const el = $('#hud-next');
      const cps = G.cps, me = G.me;
      const on = !!(cps && Cl.active(cps) && me && !G.finished);
      el.hidden = !on;
      if (!on) return;
      const cp = cps[Math.min(me.nextCp, cps.length - 1)];
      const dist = (d) => (d >= 1000 ? `${U.fmt(d / 1000, 1)} km` : `${Math.max(0, Math.round(d / 10) * 10)} m`);
      let text;
      if (cp.type === 'finish') text = trad`Arrivée dans ${dist(cp.s - me.st.s)}`;
      else if (cp.type === 'sprint') text = trad`${Cl.callLabel(cp, cps)} : ligne dans ${dist(cp.s - me.st.s)}`;
      else if (me.st.s < cp.start) text = trad`${Cl.callLabel(cp, cps)} : pied dans ${dist(cp.start - me.st.s)}, ${Cl.climbText(cp)}`;
      else text = trad`${Cl.callLabel(cp, cps)} : sommet dans ${dist(cp.s - me.st.s)}`;
      if (cp.eur) text += trad`, ${CV.euros(cp.eur[0])} au premier`;
      D.clear(el);
      el.append(CV.cpBadge(cp), h('span', { class: 'txt' }, text));
      el.title = text;
    },

    /**
     * Annonce les passages, dans l'ordre : les tiens (rang, points, écart) et le premier passage d'un
     * adversaire à chaque point. En direct, on attend 2 s que les passages des autres arrivent.
     */
    watchCrossings() {
      const cps = G.cps;
      if (!cps || !Cl.active(cps) || !G.me || !G.st) return;
      const t = G.st.t, lag = G.mode === 'live' ? 2 : 0;
      const riders = classRiders(t);
      const fresh = [];
      for (const r of riders) {
        (r.splits || []).forEach((x, k) => {
          if (x === null || x === undefined || !cps[k] || cps[k].type === 'finish' || x > t - lag) return;
          const key = k + ':' + r.id;
          if (G.seen.has(key)) return;
          G.seen.add(key);
          fresh.push({ r, k, t: x });
        });
      }
      if (!fresh.length) return;
      fresh.sort((a, b) => a.t - b.t);
      const sd = Cl.standings(cps, riders);
      const name = (id) => (riders.find((x) => x.id === id) || {}).name || '?';
      for (const f of fresh) {
        const cp = cps[f.k], label = Cl.callLabel(cp, cps);
        const ps = sd.passages[f.k], p = ps.find((x) => x.id === f.r.id);
        if (!p) continue;
        if (f.r.me) {
          if (riders.length > 1) {
            const behind = p.gap < 0.05 ? trad('juste derrière') : p.gap < 60 ? trad`${U.fmt(p.gap, 1)} s après` : trad`${U.fmtDuration(p.gap)} après`;
            D.toast(p.rank === 1
              ? trad`${label} : tu passes en tête${CV.reward(p) ? ` (+${CV.reward(p)})` : ''} !`
              : trad`${label} : tu passes ${CV.ordinal(p.rank)}${CV.reward(p) ? ` (+${CV.reward(p)})` : cp.hors ? '' : trad(', sans point')}, ${behind} ${name(ps[0].id)}.`);
          } else {
            // seul contre la montre : pointage par rapport au plan optimal
            const pl = plan();
            if (pl && store.state.game.ghost && G.mode === 'solo') {
              const d = f.t - planTimeAt(pl, cp.s);
              D.toast(trad`${label} (km ${U.fmt(cp.s / 1000, 1)}) : ${Math.abs(d) < 0.5 ? trad('dans les temps du') : d < 0 ? trad`${U.fmtDuration(-d)} d'avance sur le` : trad`${U.fmtDuration(d)} de retard sur le`} plan optimal.`);
            }
          }
        } else if (p.rank === 1) {
          D.toast(trad`${name(f.r.id)} passe en tête ${cp.type === 'sprint' ? trad('au sprint') : trad('au sommet')} (${label}${CV.reward(p) ? `, +${CV.reward(p)}` : ''}).`);
        }
      }
    },

    renderFuel() {
      const f = G.me && G.me.fuel;
      $('#hud-fuel').hidden = !f;
      $('#hud-fuel-actions').hidden = !f;
      if (!f) return;
      const s = Fu.status(f);
      const e = $('#hud-energy-fill'), w = $('#hud-hydra-fill');
      // modèle physiologique : glycogène des muscles (vert) puis du foie (jaune pâle) ; sinon un seul stock, de la couleur de son niveau.
      // Hachuré à la suite : glucides dans l'intestin (vert), puis dans l'estomac (marron)
      const sp = s.split, pc = (x) => (U.clamp(x, 0, 1) * 100).toFixed(1) + '%';
      e.style.width = pc(sp ? sp.muscle : s.energy);
      e.style.background = sp ? 'var(--gly-muscle)' : levelColor(s.energy / 0.6);
      $('#hud-energy-liver').style.width = pc(sp ? sp.liver : 0);
      $('#hud-energy-gut').style.width = pc(s.gutParts.intestine);
      $('#hud-energy-stomach').style.width = pc(s.gutParts.stomach);
      const legend = sp ? trad('Vert : glycogène des muscles. Jaune pâle : glycogène du foie. ') : trad('Plein : glycogène. ');
      $('#hud-energy-meter').title = s.gut > 1
        ? trad`${legend}Hachuré : glucides avalés pas encore absorbés — intestin (vert) ${U.fmt(s.intestine, 0)} g, estomac (marron) ${U.fmt(s.stomach, 0)} g. Absorption : ${U.fmt(s.absorbing, 0)} g/h (plafond ${U.fmt(s.ceiling, 0)} g/h).`
        : trad`${legend}Hachuré : glucides avalés, dans l'intestin (vert) et dans l'estomac (marron).`;
      w.style.width = (s.hydration * 100).toFixed(1) + '%';
      w.style.background = levelColor((s.hydration - 0.3) / 0.5);
      // tendance : manger la ralentit (ou l'inverse si l'on roule doucement), sans forcément la faire remonter
      const trend = Math.abs(s.trend) < 0.005 ? '' : trad` · ${s.trend > 0 ? '+' : '−'}${U.fmt(Math.abs(s.trend) * 100, 0)} %/h`;
      $('#hud-energy').textContent = trad`${U.fmt(s.energy * 100, 0)} %${s.gut > 1 ? trad` · +${U.fmt(s.gut, 0)} g à absorber` : ''}${trend}${s.bonk ? trad(' — fringale !') : s.energy < 0.35 ? trad(' — mange !') : ''}`;
      $('#hud-hydra').textContent = trad`${U.fmt(s.hydration * 100, 0)} %${s.dehydrated ? trad(' — bois !') : ''}`;
      $('#hud-eat-count').textContent = trad`${s.gels} gel${s.gels > 1 ? 's' : ''} · ${s.bars} barre${s.bars > 1 ? 's' : ''}`;
      $('#hud-drink-count').textContent = `${U.fmt(s.fluid, 2)} L`;
      $('#hud-eat').disabled = s.gels + s.bars === 0;
      $('#hud-drink').disabled = s.fluid < 0.001;
    },

    /** Puce météo du HUD : température, vent sur le cap (à hauteur de cycliste), pluie. */
    renderWeather(cond) {
      const el = $('#hud-wx');
      const on = !!(G.ctx && G.ctx.course.weather);
      el.hidden = !on;
      // animation de la pluie à la position du cycliste (celle du HUD) ; le vent est montré par les manches à air de la carte
      PYR.weatherFx.setEnabled(store.state.game.fx !== false);
      PYR.weatherFx.update(on && cond.wx ? { ws: cond.wx.ws, wd: cond.wx.wd, gust: cond.wx.gust, rain: cond.wx.rain } : null);
      if (!on) return;
      const wind = Math.abs(cond.wh) < 0.3 ? trad('vent nul') : trad`${U.fmt(Math.abs(cond.wh) * 3.6, 0)} km/h de ${cond.wh > 0 ? trad('face') : trad('dos')}`;
      el.textContent = `${U.fmt(cond.T, 0)} °C · ${wind}${cond.rain >= 0.2 ? trad` · pluie ${U.fmt(cond.rain, 1)} mm/h` : ''}`;
      el.classList.toggle('rain', cond.wet > 0.4);
    },

    /** Zone de ravitaillement où se trouve le cycliste et dont il n'a pas encore pris la musette (indice), sinon -1. */
    openFeedZone() {
      const me = G.me;
      if (!me || !me.fuel || !G.feed.length) return -1;
      const k = PYR.feed.zoneAt(G.feed, me.st.s);
      return k >= 0 && !me.feedTaken.has(k) ? k : -1;
    },

    inFeedZone() { return T.openFeedZone() >= 0; },

    /** Bouton « Ravito » : visible sur les étapes longues, actif dans une zone. */
    renderFeed() {
      const btn = $('#hud-feed'), me = G.me;
      const on = !!(me && me.fuel && G.feed.length && !G.finished);
      btn.hidden = !on;
      if (!on) return;
      const dist = (d) => (d >= 1000 ? `${U.fmt(d / 1000, 1)} km` : `${Math.max(0, Math.round(d / 10) * 10)} m`);
      const here = PYR.feed.zoneAt(G.feed, me.st.s), open = T.openFeedZone() >= 0;
      let sub;
      if (here >= 0) sub = open ? trad`zone ! encore ${dist(G.feed[here].end - me.st.s)}` : trad('musette prise');
      else {
        const k = PYR.feed.nextZone(G.feed, me.st.s);
        sub = k >= 0 ? trad`dans ${dist(G.feed[k].s - me.st.s)}` : ''; // juste la distance jusqu'au prochain ravito, sans compter les zones
      }
      $('#hud-feed-sub').textContent = sub;
      btn.disabled = !open;
      btn.classList.toggle('active', open);
    },

    /** Prend la musette de la zone de ravitaillement où l'on se trouve. */
    feed() {
      const me = G.me;
      if (!me || !me.fuel || G.finished || !G.feed.length) return;
      if (!Race.takeFeed(G.race, me)) {
        const here = PYR.feed.zoneAt(G.feed, me.st.s);
        D.toast(here >= 0 ? trad('Tu as déjà pris la musette de cette zone.') : trad('Pas de zone de ravitaillement ici : surveille le prochain repère « R ».'), 'error');
      }
      T.renderFeed();
      T.renderFuel();
    },

    /**
     * Manger : un aliment précis choisi dans les poches (« gel », « gelglu », « gelplus », « bar », « barmini »), ou, sans argument
     * (touche M), le plus adapté.
     */
    eat(kind) {
      const me = G.me;
      if (!me || !me.fuel || G.finished) return;
      const id = typeof kind === 'string' ? kind : undefined;
      const what = Fu.eat(me.fuel, me.st.t, id, !!id);
      const food = Fu.FOOD_IDS.map((k) => ({ k, f: Fu.FOODS[k] })).find((x) => x.f.label === what);
      if (what && me.fuel.arcade) D.toast(trad`Tu ${food.f.cat === 'gel' ? trad('avales') : trad('manges')} ${food.f.name.toLowerCase()} : ton endurance remonte.`);
      else if (what) {
        const f = food.f, src = f.fructose > 0.2 ? trad('double source') : f.fructose > 0 ? trad('surtout du glucose') : trad('glucose seul');
        D.toast(trad`Tu ${f.cat === 'gel' ? trad('avales') : trad('manges')} ${f.name.toLowerCase()} : ${f.carbs} g de glucides (${src}), la moitié a quitté l'estomac en ≈ ${U.fmt(Fu.halfMinutes(food.k), 0)} min.`);
      } else if (id && !(me.fuel.items[id] > 0)) D.toast(trad('Plus de ') + Fu.FOODS[id].name.toLowerCase() + trad(' dans les poches !'), 'error');
      else D.toast(Fu.count(me.fuel, 'gel') + Fu.count(me.fuel, 'bar') ? trad('Laisse passer un peu de temps avant de remanger.') : trad('Plus rien à manger dans les poches !'), 'error');
      T.renderFuel();
    },

    /** Boire : une gorgée au contenant n° idx (bidon ou camelback), ou, sans argument (touche B), au premier qui n'est pas vide. */
    drink(idx) {
      const me = G.me;
      if (!me || !me.fuel || G.finished) return;
      const i = typeof idx === 'number' ? idx : undefined;
      const used = i !== undefined ? i : me.fuel.bottles.findIndex((b) => b > 0.001); // le contenant auquel on boit
      const q = Fu.drink(me.fuel, me.st.t, i);
      if (q > 0) {
        const c = me.fuel.cont[used];
        D.toast(trad`Tu bois ${U.fmt(q * 1000, 0)} mL${c ? ' (' + Fu.MIXES[c.mix].label.toLowerCase() + ')' : ''}.`);
      } else if (i !== undefined ? !(me.fuel.bottles[i] > 0.001) : Fu.status(me.fuel).fluid < 0.001) D.toast(i !== undefined ? trad('Ce contenant est vide !') : trad('Bidons vides !'), 'error');
      T.renderFuel();
    },

    /**
     * Équipement emporté (contenants et contenus, gels et barres) : enregistré avec le projet ; avant le départ, la partie en cours
     * est rééquipée tout de suite (pas de relance). Prend un morceau de matériel { slots, items } et le fusionne avec l'existant.
     */
    setKit(part) {
      const cur = Fu.normKit(store.state.game.kit);
      const next = Fu.normKit({ slots: part.slots || cur.slots, items: Object.assign({}, cur.items, part.items) });
      store.set('game.kit', next, true);
      const me = G.me;
      if (me && me.fuel && G.st && G.st.t === 0 && !G.running && !G.finished) {
        const was = me.fuel; // même corps : niveau Arcade, FC, carte du modèle physiologique
        me.fuel = Fu.create(me.setup.mRider, Object.assign({}, next, {
          gutTraining: Number(store.state.rider.gut) || 0, arcade: was.arcade, hrRest: was.hrRest, hrMax: was.hrMax,
          physio: was.phy ? was.phy.card : undefined,
        }));
        T.renderFuel();
        T.renderHud(true);
      }
      return next;
    },

    /* ---------- tactiques ---------- */
    buildTactics() {
      const box = $('#hud-tactic-buttons');
      D.clear(box);
      for (const m of Tac.MODES) {
        if (m.id === 'attack') continue; // attaque et sprint ne font qu'un : un seul bouton (touches 6 et 7)
        const title = m.id === 'sprint' ? trad('Sprint (touches 6 et 7) : appuie plusieurs fois pour monter et maintenir l\'effort') : trad`${m.label} (touche ${m.key})`;
        const b = h('button', { type: 'button', 'data-mode': m.id, 'aria-pressed': 'false', title },
          h('kbd', null, m.id === 'sprint' ? '6·7' : m.key.toUpperCase()), m.id === 'sprint' ? 'Sprint' : m.label, h('small'));
        b.addEventListener('click', () => { T.setTactic(m.id); b.blur(); });
        box.appendChild(b);
      }
    },

    renderTactics() {
      const me = G.me;
      const chip = $('#hud-tactic');
      if (!me) { chip.textContent = ''; return; }
      const tac = me.tac;
      const lay = Tac.layersOf(me); // suivre, suivre les attaques et relais peuvent être actifs ensemble
      for (const b of $('#hud-tactic-buttons').children) {
        const id = b.dataset.mode;
        b.setAttribute('aria-pressed', String(!G.auto && (id in lay ? lay[id] : tac.mode === id)));
        const P = Tac.steadyPower(me, id);
        const small = b.querySelector('small');
        small.textContent = P !== null ? `${U.fmt(P, 0)} W` : id === 'relay' && lay.relay ? `${U.fmt(tac.pull, 0)} W` : '';
      }
      chip.textContent = G.auto ? trad('Pilote automatique') : tac.mode === 'manual' ? trad`Manuel · ${U.fmt(G.cmd, 0)} W` : Tac.describe(me, G.rules || {});
    },

    /**
     * Appui sur « Sprint » (attaque et sprint réunis) : chaque appui monte la consigne de 20 % de l'écart entre le haut de la zone
     * PMA et le record de puissance le plus élevé ; sans nouvel appui elle retombe (decayBoost). Le simulateur plafonne ensuite
     * la consigne (W′, courbe de puissance record) : on ne peut pas dépasser ce que le cycliste peut produire.
     */
    sprintTap() {
      const me = G.me;
      if (!me || G.finished || !G.running || source() !== 'avatar' || coach()) return;
      if (G.auto) { G.auto = false; $('#g-auto').checked = false; }
      if (G.hold && G.hold.kind === 'push' && me.tac.mode === 'manual') me.tac.cmd = G.cmd; // gâchette droite tenue : après le sprint, la consigne
      const line = Tac.lineFor(me, G.cps, 'sprint') ?? Tac.lineFor(me, G.cps, 'attack');
      Tac.sprintTap(me, me.st.t, line);
      if (!G.sprintHinted) {
        G.sprintHinted = true;
        D.toast(trad('Tapote Accélérer (touche 7, bouton A) pour monter et garder l\'effort au-dessus de ta consigne : il retombe dès que tu arrêtes.'), undefined, 6000);
      }
      T.renderTactics();
      if (G.ctx) T.renderGauge(PYR.sim.availablePower(G.ctx, G.st).cap);
      T.renderLimits();
    },

    /** Fait retomber l'effort « sprint » avec le temps réel écoulé (hors pause de réaction), puis rend la main à la tactique d'avant. */
    decayBoost(now) {
      const me = G.me;
      if (!me || me.tac.mode !== 'sprint' || !me.human) { G.boostT = now; return; }
      const dt = Math.min(0.5, Math.max(0, (now - (G.boostT || now)) / 1000));
      G.boostT = now;
      if (Tac.decayBoost(me, dt)) {
        if (me.tac.mode === 'manual') G.cmd = Math.round(me.tac.cmd || G.cmd);
        T.renderTactics();
      }
    },

    /** Choisit une tactique ; la même touche une seconde fois rend la main (mode manuel). */
    setTactic(mode) {
      const me = G.me;
      if (!me || G.finished || source() !== 'avatar') return;
      if (mode === 'attack' || mode === 'sprint') { T.sprintTap(); return; }
      if (T.refuseOrder()) return;
      if (G.auto) { G.auto = false; $('#g-auto').checked = false; }
      const t = me.st.t;
      if (mode === 'follow' || mode === 'relay' || mode === 'cover') {
        // « Suivre », « Suivre les attaques » et « Relais » s'activent chacun à leur tour, indépendamment ; la dernière coupée rend la main
        const wasOn = Tac.layersOf(me);
        if (!(wasOn.follow || wasOn.cover || wasOn.relay)) me.tac.cmd = me.tac.mode === 'manual' ? G.cmd : Math.round(me.lastPcmd || G.cmd);
        const on = Tac.toggleLayer(me, mode, t);
        if (!(on.follow || on.cover || on.relay)) {
          G.cmd = Math.round(me.lastPcmd || G.cmd);
          me.tac.cmd = G.cmd;
        } else if (mode === 'relay' && on.relay) G.cmd = Math.round(me.tac.pull);
      } else if (me.tac.mode === mode && mode !== 'attack' && mode !== 'sprint') {
        G.cmd = Math.round(me.lastPcmd || G.cmd);
        Tac.setMode(me, 'manual', t);
        me.tac.cmd = G.cmd;
      } else {
        // sprint à l'approche d'une ligne, attaque dans une côte classée : l'effort vise la ligne
        Tac.setMode(me, mode, t, Tac.lineFor(me, G.cps, mode));
        if (mode === 'relay') G.cmd = Math.round(me.tac.pull);
      }
      T.renderTactics();
      if (G.ctx) T.renderGauge(PYR.sim.availablePower(G.ctx, G.st).cap);
      T.renderLimits();
    },

    renderZones() {
      const box = $('#gauge-zones');
      D.clear(box);
      const ftp = G.me ? G.me.athlete.ftp : 250;
      let lo = 0;
      PYR.physio.ZONES.forEach((z, i) => {
        const hi = Math.min(G.gaugeMax, z.max === Infinity ? G.gaugeMax : z.max * ftp);
        if (hi <= lo) return;
        box.appendChild(h('div', { style: { left: (lo / G.gaugeMax * 100) + '%', width: ((hi - lo) / G.gaugeMax * 100) + '%', background: PYR.map.HEAT[i] }, title: `${z.id} ${z.label}` }));
        lo = hi;
      });
    },

    renderGauge(cap) {
      const pct = (v) => (U.clamp(v, 0, G.gaugeMax) / G.gaugeMax * 100) + '%';
      const me = G.me;
      const shown = shownCmd();
      $('#gauge-fill').style.width = pct(G.lastP || 0);
      $('#gauge-handle').style.left = pct(shown);
      $('#gauge-max').style.left = pct(cap);
      $('#gauge-cp').style.left = pct(G.ctx ? G.ctx.cp * (G.st.capK > 0 ? G.st.capK : 1) : 0);
      $('#gauge-value').textContent = String(Math.round(shown));
      $('#gauge').setAttribute('aria-valuenow', String(Math.round(shown)));
      $('#gauge').setAttribute('aria-valuemax', String(G.gaugeMax));
    },

    /** Réglage à la jauge : reprise en main (ou puissance de relais si on est en mode relais). */
    setCmd(v) {
      if (coach()) { if (Math.round(v) !== G.cmd) PYR.coach.nudge(v - G.cmd); return; }
      if (source() !== 'avatar') return; // home-trainer ou route : la puissance est mesurée
      if (G.auto) { G.auto = false; $('#g-auto').checked = false; }
      G.cmd = U.clamp(Math.round(v), 0, G.gaugeMax);
      const me = G.me;
      if (me) {
        if (me.tac.mode === 'relay') me.tac.pull = G.cmd;
        else if (me.tac.mode === 'cover' && !Tac.layersOf(me).follow) me.tac.cmd = G.cmd; // « Suivre les attaques » seul : la jauge règle la puissance de base
        else if (me.tac.mode !== 'manual' && me.tac.mode !== 'front') Tac.setMode(me, 'manual', me.st.t); // « Rouler en tête » : la jauge règle l'allure de tête
        me.tac.cmd = G.cmd;
      }
      T.renderTactics();
      if (G.ctx) T.renderGauge(PYR.sim.availablePower(G.ctx, G.st).cap);
      T.renderLimits(); // durée tenable et bandes suivent aussitôt la consigne, même en pause
    },

    /* ---------- Course 3D (hud3d.js) : effort en % de la PC et actions de chaque coureur de l'équipe ---------- */

    /** Consigne du coureur r en % de sa PC, ou null quand sa tactique règle la puissance (roues, suivre les attaques, attaque…). */
    pctOf(r) {
      r = r || G.me;
      if (!r || !r.ctx || !(r.ctx.cp > 0)) return null;
      const cp = r.ctx.cp, tac = r.tac;
      if (r === G.me) {
        if (G.auto || source() !== 'avatar') return null;
        if (tac.mode === 'manual' || tac.mode === 'front') return 100 * G.cmd / cp;
        if (tac.mode === 'relay') return 100 * (tac.pull || G.cmd) / cp;
        if (tac.mode === 'cover' && !Tac.layersOf(r).follow) return 100 * (tac.cmd || 0) / cp;
        return null;
      }
      if (!r.order) return null;
      if (r.order.mode === 'manual' || r.order.mode === 'front') return 100 * (tac.cmd || 0) / cp;
      if (r.order.mode === 'relay') return 100 * (tac.pull || tac.cmd || 0) / cp;
      return null;
    },

    /** Puissance produite par r pendant la seconde écoulée, en % de sa PC. */
    pctNow(r) {
      r = r || G.me;
      return r && r.ctx && r.ctx.cp > 0 ? 100 * (r.lastP || 0) / r.ctx.cp : 0;
    },

    /**
     * Effort de r à pct % de sa PC (crans de 5 %, de 0 à 150 %). Coureur piloté : la jauge (setCmd). Équipier : un ordre (race.giveOrder),
     * l'allure libre, ou l'allure de « Rouler en tête » ou du relais s'il en a reçu l'ordre.
     */
    setPct(pct, r) {
      r = r || G.me;
      if (!r || !r.ctx || G.finished) return;
      const p = U.clamp(Math.round(pct / 5) * 5, 0, 150);
      if (r === G.me) { T.setCmd(p / 100 * r.ctx.cp); return; }
      if (!G.team || !r.own || r.human || r.finished) return;
      const m = r.order && ['manual', 'front', 'relay'].includes(r.order.mode) ? r.order.mode : 'manual';
      Race.giveOrder(G.race, r, { mode: m, pct: p });
    },

    /**
     * Action de la vignette d'un coureur : 'moveup', 'attack', 'cover', 'sprint', 'front', 'relay', 'follow', 'eat', et pour un équipier
     * 'auto' (rendre à la stratégie). Coureur piloté : sa tactique (la même action une seconde fois rend la main à la jauge) ; équipier :
     * un ordre (la même action une seconde fois le rend à la stratégie).
     */
    act(action, r) {
      r = r || G.me;
      if (!r || !G.ready || G.finished || r.finished) return;
      if (action === 'eat') { if (r === G.me) T.eat(); else T.eatFor(r); return; }
      if (coach()) return;                                  // pas de tactique pendant une séance
      if (r !== G.me) {
        if (!G.team || !r.own || r.human) return;
        if (action === 'auto' || (r.order && r.order.mode === action && !r.order.once)) Race.clearOrder(G.race, r);
        else Race.giveOrder(G.race, r, { mode: action });
        return;
      }
      if (source() !== 'avatar' || action === 'auto' || T.refuseOrder()) return;
      const me = r, t = me.st.t, was = me.tac.mode;
      if (G.auto) { G.auto = false; $('#g-auto').checked = false; }
      const barW = was === 'manual' || was === 'front' ? G.cmd : Math.round(me.lastPcmd || G.cmd); // effort de la barre avant l'action
      const toManual = () => { G.cmd = barW; Tac.setMode(me, 'manual', t); me.tac.cmd = G.cmd; };
      if (action === 'attack' || action === 'sprint') {
        if (was === action) Tac.afterLine(me, t); // une seconde fois : on arrête l'effort, la tactique d'avant reprend
        else {
          Tac.setMode(me, action, t, Tac.lineFor(me, G.cps, action));
          if (action === 'sprint') me.tac.oneShot = true; // un seul appui : à fond jusqu'à la ligne (35 s au plus)
        }
      } else if (['follow', 'cover', 'relay', 'moveup', 'front'].includes(action)) {
        const lay = Tac.layersOf(me);
        const active = action === 'relay' ? lay.relay : action === 'cover' ? lay.cover : action === 'follow' ? was === 'follow' && !lay.cover && !lay.relay : was === action;
        if (active) toManual();
        else {
          const pull = me.tac.pull;
          Tac.setMode(me, action, t);
          me.tac.cmd = barW; // allure de « Rouler en tête », puissance de base de « Suivre les attaques »
          if (action === 'relay') { me.tac.pull = was === 'manual' || was === 'front' ? barW : pull > 0 ? pull : me.tac.pull; G.cmd = Math.round(me.tac.pull); }
          if (action === 'front') { // depuis une tactique automatique (roues…), la tête se prend à 95 % de la PC ; sinon à l'effort de la barre
            G.cmd = was === 'manual' || was === 'front' ? barW : Math.round(0.95 * me.ctx.cp);
            me.tac.cmd = G.cmd;
          }
        }
      } else return;
      T.renderTactics();
      if (G.ctx) T.renderGauge(PYR.sim.availablePower(G.ctx, G.st).cap);
      T.renderLimits();
    },

    /** Un équipier mange (vignette, Course 3D). */
    eatFor(r) {
      if (!r || !r.fuel) return;
      const what = Fu.eat(r.fuel, r.st.t);
      if (what) D.toast(trad`${r.name} mange : ${what}.`);
      else D.toast(Fu.count(r.fuel, 'gel') + Fu.count(r.fuel, 'bar') ? trad`${r.name} a mangé il y a moins de ${Fu.EAT_COOLDOWN} s.` : trad`${r.name} n'a plus rien à manger.`, 'error');
    },

    bindGauge() {
      const track = $('#gauge-track'), gauge = $('#gauge');
      let drag = false;
      const pick = (e) => {
        const r = track.getBoundingClientRect();
        T.setCmd((e.clientX - r.left) / r.width * G.gaugeMax);
      };
      gauge.addEventListener('pointerdown', (e) => { drag = true; gauge.setPointerCapture(e.pointerId); pick(e); e.preventDefault(); });
      gauge.addEventListener('pointermove', (e) => { if (drag) pick(e); });
      gauge.addEventListener('pointerup', () => { drag = false; });
      gauge.addEventListener('pointercancel', () => { drag = false; });
      gauge.addEventListener('wheel', (e) => { e.preventDefault(); T.setCmd(G.cmd + (e.deltaY < 0 ? 10 : -10)); }, { passive: false });
    },

    onKey(e) {
      if (store.state.ui.tab !== 'game' || document.querySelector('dialog[open]')) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if ((tag === 'input' || tag === 'select' || tag === 'textarea') && e.target.id !== 'gauge') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Course 3D : le HUD superposé prend d'abord ses touches (effort en % de la PC, actions, menu, Échap)
      if (PYR.hud3d && PYR.hud3d.on() && PYR.hud3d.onKey(e)) { e.preventDefault(); return; }
      let handled = true;
      const mode = Tac.MODES.find((m) => m.key === e.key.toLowerCase());
      if (e.key === 'ArrowUp') T.setCmd(G.cmd + (e.shiftKey ? 50 : 10));
      else if (e.key === 'ArrowDown') T.setCmd(G.cmd - (e.shiftKey ? 50 : 10));
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && G.me && G.me.lat) T.nudge(e.key === 'ArrowLeft' ? -1 : 1);
      else if ((e.key === 'z' || e.key === 'Z') && G.ready) T.toggleCloseUp();
      else if ((e.key === 'n' || e.key === 'N') && G.team) T.nextRider(e.shiftKey ? -1 : 1);
      else if (e.key === 'PageUp') T.setCmd(G.cmd + 50);
      else if (e.key === 'PageDown') T.setCmd(G.cmd - 50);
      else if (e.key === '0') T.setCmd(0);
      else if (mode) T.setTactic(mode.id);
      else if (e.key === 'm' || e.key === 'M') T.eat();
      else if (e.key === 'b' || e.key === 'B') T.drink();
      else if (e.key === 'r' || e.key === 'R') T.feed();
      else if (e.key === ' ') {
        if (G.mode === 'live') return;
        if (!G.running && !G.finished && G.st && G.st.t === 0) T.start(); else T.togglePause();
      } else if ((e.key === 'a' || e.key === 'A') && G.mode !== 'live') {
        const c = $('#g-auto'); c.checked = !c.checked && !T.refuseOrder(); G.auto = c.checked; if (G.auto) G.usedAuto = true;
      } else handled = false;
      if (handled) e.preventDefault();
    },

    renderStats() {
      const el = $('#game-stats');
      D.clear(el);
      const me = G.me, st = G.st;
      if (!me || !st || !G.ctx) return;
      const S = me.stats;
      const L = G.ctx.course.length;
      const t = Math.max(1, st.t);
      el.appendChild(D.stat('Distance', U.fmt(Math.min(st.s, L) / 1000, 2), 'km'));
      el.appendChild(D.stat(trad('Reste'), U.fmt(Math.max(0, L - st.s) / 1000, 2), 'km'));
      el.appendChild(D.stat(trad('Vitesse moy.'), U.fmt(st.s / t * 3.6, 1), 'km/h'));
      el.appendChild(D.stat(trad('Puissance moy.'), U.fmt(S.sumP / t, 0), 'W'));
      el.appendChild(D.stat('NP', S.npCnt ? U.fmt(Race.np(me), 0) : '–', 'W'));
      el.appendChild(D.stat(trad('Travail'), U.fmt(S.sumP / 1000, 0), 'kJ'));
      el.appendChild(D.stat(trad('W′ mini'), U.fmt(Math.max(0, S.wMin) / 1000, 1), 'kJ'));
      el.appendChild(D.stat(trad('P max'), U.fmt(S.pMax, 0), 'W'));
      if (G.race && (G.race.riders.length > 1 || G.race.external.length)) {
        el.appendChild(D.stat(trad('Économisé (aspiration)'), U.fmt(S.savedJ / 1000, 0), 'kJ'));
        el.appendChild(D.stat(trad('Temps abrité'), U.fmt(100 * S.shelteredS / t, 0), '%'));
        if (me.tac.pulls) el.appendChild(D.stat(trad('Relais pris'), String(me.tac.pulls)));
      }
      if (me.form) el.appendChild(D.stat(trad('Forme du jour'), me.form.label));
      if (G.machineFrom) el.appendChild(D.stat('Machine', G.machineFrom));
      const ph = me.fuel && me.fuel.phy ? Fu.status(me.fuel).phys : null;
      if (ph) {
        el.appendChild(D.stat('PC effective', trad`${U.fmt(ph.CP2e, 0)} W · ${U.fmt(ph.cpK * 100, 0)} %`));
        el.appendChild(D.stat(trad('Glycogène I · II · foie'), `${U.fmt(ph.gI * 100, 0)} · ${U.fmt(ph.gII * 100, 0)} · ${U.fmt(ph.gL * 100, 0)}`, '%'));
        el.appendChild(D.stat(trad('Glycémie'), U.fmt(ph.glu, 1), 'mmol/L'));
        el.appendChild(D.stat(trad('Température centrale'), U.fmt(ph.Tc, 1), '°C'));
        el.appendChild(D.stat(trad('FC estimée'), U.fmt(ph.HR, 0), 'bpm'));
        el.appendChild(D.stat(trad('Lipides · glucides'), `${U.fmt(ph.fat, 0)} · ${U.fmt(ph.cho, 0)}`, 'g/h'));
        el.appendChild(D.stat(trad('Sueur'), `${U.fmt(ph.SR, 1)} L/h · Na⁺ ${U.fmt(ph.Na, 0)}`));
      }
      T.renderClassif();
    },

    /** Classements annexes : leaders, passages (et classements complets après l'arrivée). */
    /** Onglets disponibles : l'étape (toujours), puis points, montagne et passages quand des sprints ou des côtes sont en jeu. */
    classTabs() {
      const tabs = [{ id: 'stage', label: trad('Étape') }];
      const cps = G.cps;
      if (cps && Cl.active(cps)) {
        tabs.push({ id: 'points', label: 'Points', jersey: 'green' });
        if (cps.some((c) => c.type === 'kom')) tabs.push({ id: 'kom', label: trad('Montagne'), jersey: 'kom' });
        if (Cl.hasPurse(cps)) tabs.push({ id: 'primes', label: trad('Primes') });
        tabs.push({ id: 'passages', label: trad('Passages') });
      }
      return tabs;
    },

    showClassTab(id) {
      const tabs = T.classTabs();
      G.ctab = tabs.some((x) => x.id === id) ? id : 'stage';
      for (const b of document.querySelectorAll('#classif-tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === G.ctab));
      for (const p of document.querySelectorAll('#game-classif .classif-pane')) p.hidden = p.dataset.pane !== G.ctab;
      if (G.ctab === 'stage') { G.boardDirty = true; T.renderBoard(); }
    },

    /** Classements points, montagne et passages (recalculés à chaque passage) et leurs onglets. */
    renderClassif() {
      const cps = G.cps;
      const riders = G.me && cps && Cl.active(cps) ? classRiders(G.finished ? Infinity : G.st.t) : [];
      const active = riders.length > 1;
      const tabs = T.classTabs().filter((x) => x.id === 'stage' || active);
      const bar = $('#classif-tabs');
      D.clear(bar);
      for (const tb of tabs) {
        bar.appendChild(h('button', { type: 'button', role: 'tab', 'data-tab': tb.id, 'aria-selected': String(tb.id === G.ctab), onclick: () => T.showClassTab(tb.id) },
          tb.jersey ? CV.jersey(tb.jersey) : null, tb.label));
      }
      bar.hidden = tabs.length < 2;
      if (!tabs.some((x) => x.id === G.ctab)) G.ctab = 'stage';
      const leads = $('#classif-leads'), pPoints = $('#pane-points'), pKom = $('#pane-kom'), pPass = $('#pane-passages'), pEur = $('#pane-primes');
      D.clear(pEur); D.clear(leads); D.clear(pPoints); D.clear(pKom); D.clear(pPass);
      if (active) {
        const sd = Cl.standings(cps, riders);
        const names = new Map(riders.map((r) => [r.id, r.name]));
        const name = (id) => names.get(id) || '?';
        leads.appendChild(CV.leaders(cps, sd, name, meId()));
        // dossard de combativité (stratégies des coureurs virtuels) : le plus offensif jusqu'ici
        const fight = G.race && G.race.strat && PYR.strategy ? PYR.strategy.combativity(G.race)[0] : null;
        if (fight) leads.appendChild(h('div', { class: 'classif-lead' }, h('span', null, trad('🔥 Combativité : ')), h('strong', null, name(fight.id))));
        pPoints.appendChild(CV.table(sd.points, name, meId(), 'green'));
        if (cps.some((c) => c.type === 'kom')) pKom.appendChild(CV.table(sd.kom, name, meId(), 'kom'));
        if (Cl.hasPurse(cps)) pEur.appendChild(CV.table(sd.gains, name, meId(), 'eur'));
        pPass.appendChild(CV.passages(cps, sd, name, meId()));
      }
      for (const p of document.querySelectorAll('#game-classif .classif-pane')) p.hidden = p.dataset.pane !== G.ctab;
    },

    /** Résultat de la partie (sert au classement du défi ou de la course en direct). */
    entry() {
      const me = G.me, st = G.st, time = st.tFinish;
      const name = String(store.state.rider.name || '').trim() || trad('Cycliste anonyme');
      return {
        id: U.uid() + U.uid(), name, time, date: new Date().toISOString(), auto: G.usedAuto,
        avgP: Math.round(me.stats.sumP / time), np: Math.round(Race.np(me)),
        rider: { weight: G.inputs.setup.mRider, ftp: Math.round(G.inputs.athlete.ftp) },
        rules: { arcade: G.rules.arcade, events: G.rules.events, form: G.rules.form, fuel: G.rules.fuel, physio: G.rules.physio },
        s: me.trace.s.slice(), P: me.trace.P.slice(),
        sp: Cl.packSplits(me.splits), // temps de passage aux sprints, aux sommets et à l'arrivée
      };
    },

    /**
     * Le coureur piloté a passé la ligne ; on reste sur lui. Son temps est enregistré tout de suite ; la course continue à l'écran (afterFrame) :
     * il célèbre, s'arrête plus loin, et les autres finissent. Les résultats de tous viennent à la fin (settle).
     */
    finish() {
      if (G.finished) return;
      G.finished = true; G.running = true;
      const me = G.me, st = G.st;
      G.after = { k: 1, slot: null, at: performance.now() };
      if (!G.roll) T.trackArrivals();
      G.slow.holdUntil = 0;
      if (G.cel) store.set('game.celSeen', G.cel.seen, true);
      T.renderHud(true);
      $('#g-start').disabled = true;
      $('#g-pause').disabled = true;
      $('#g-quit').disabled = false;
      const b = $('#hud-banner');
      b.hidden = false; b.textContent = trad`Arrivée : ${U.fmtClock(st.tFinish)}`; b.classList.add('info');
      setStatus(trad('Arrivée ! La course continue jusqu\'au dernier.'));
      if (G.team) {                              // classement par équipes et résultats de tous : à la fin
        // on reste sur lui : c'est au joueur de prendre un équipier, par le menu du coureur (switchRider)
        if (G.team.own.some((r) => !r.finished)) D.toast(trad`${me.name} est arrivé. Pour piloter un équipier encore en course, touche son nom en haut de l'écran.`);
        return;
      }
      const time = st.tFinish;
      const entry = T.entry();
      const S = me.stats;
      const box = $('#game-result');
      D.clear(box);
      box.appendChild(h('h4', null, trad`Arrivée en ${U.fmtDuration(time)} !`));
      box.appendChild(h('div', null, trad`Vitesse moyenne ${U.fmt(G.ctx.course.length / time * 3.6, 1)} km/h · puissance moyenne ${U.fmt(S.sumP / time, 0)} W · W′ mini ${U.fmt(Math.max(0, S.wMin) / 1000, 1)} kJ.`));
      const extra = [];
      if (S.savedJ > 1000) extra.push(trad`aspiration : ${U.fmt(S.savedJ / 1000, 0)} kJ économisés, abrité ${U.fmt(100 * S.shelteredS / time, 0)} % du temps`);
      if (me.tac.pulls) extra.push(trad`${me.tac.pulls} relais pris`);
      if (me.fuel) extra.push(trad`${U.fmt(me.fuel.eatenG, 0)} g de glucides mangés, ${U.fmt(me.fuel.drunkL, 2)} L bus`);
      const inc = S.incidents.filter((ev) => ev.type === 'puncture' || ev.type === 'crash');
      if (inc.length) extra.push(inc.map((ev) => (ev.type === 'crash' ? trad('chute') : trad('crevaison')) + trad` au km ${U.fmt(me.trace.s[Math.min(ev.t, me.trace.s.length - 1)] / 1000, 1)}`).join(', '));
      if (extra.length) box.appendChild(h('div', { class: 'hint', style: { marginTop: '4px' } }, extra.join(' · ') + '.'));
      if (coach()) PYR.coach.finish(box);
      if (G.mode === 'challenge') {
        let ch;
        G.recording = true; // le résultat reste affiché : pas de nouvelle partie à l'ajout au classement
        try { ch = PYR.challenges.addEntry(entry); } finally { G.recording = false; }
        if (ch) {
          const rank = ch.entries.slice().sort((a, b) => a.time - b.time).findIndex((e) => e.id === entry.id) + 1;
          box.appendChild(h('div', { style: { marginTop: '6px' } }, trad`Classement du défi « ${ch.title} » : ${rank}ᵉ sur ${ch.entries.length}.`));
          const cl = PYR.challenges.classif(ch);
          if (cl) {
            const won = cl.sd.gains.find((y) => y.id === entry.id);
            const place = (list, label) => { const x = list.find((y) => y.id === entry.id); return x ? trad`${label} : ${CV.ordinal(x.rank)} (${CV.pts(x.pts)})` : trad`${label} : aucun point`; };
            box.appendChild(h('div', null, [place(cl.sd.points, 'points'), cl.cps.some((c) => c.type === 'kom') ? place(cl.sd.kom, trad('montagne')) : null, won ? trad`primes : ${CV.euros(won.eur)}` : null].filter(Boolean).join(' · ') + '.'));
          }
          box.appendChild(h('div', { class: 'toolbar' }, h('button', { class: 'btn primary', onclick: () => document.querySelector('#challenge-box .btn.primary') && document.querySelector('#challenge-box .btn.primary').click() }, trad('Partager le défi'))));
        }
      } else if (G.mode === 'live') {
        PYR.live.finish(entry);
        box.appendChild(h('div', { style: { marginTop: '6px' } }, trad('Ton temps est envoyé aux autres joueurs. Le classement s\'affiche dans « Course en direct ».')));
      } else {
        if (G.race.riders.length > 1) { G.after.slot = h('div'); box.appendChild(G.after.slot); }
        const p = plan();
        if (p && G.race.riders.length === 1) {
          const d = time - p.tFinish;
          box.appendChild(h('div', { style: { marginTop: '6px' } },
            d > 0.5 ? trad`Le plan optimal a été plus rapide de ${U.fmtDuration(d)}. Essaie de pousser davantage dans les montées et le vent de face, et de récupérer dans les descentes !`
              : trad`Bravo : tu as égalé ou battu le plan optimal (${U.fmtDelta(d)}) !`));
        }
      }
    },

    /* ---------- après la ligne : la course continue jusqu'au dernier (rollout.js) ---------- */
    /** Une seconde de plus pour ceux qui ont fini, et ceux qui viennent de passer la ligne les rejoignent. */
    trackArrivals() {
      const race = G.race, L = race.course.length, rivals = G.mode === 'live' && PYR.live ? PYR.live.opponents(race.t) : [];
      if (G.roll) Ro.step(G.roll);
      const add = (id, o) => {
        if (!G.roll) G.roll = Ro.create(race.riders.length + rivals.length, PYR.peloton.halfWidth(race.course, L));
        Ro.add(G.roll, Object.assign({ id }, o));
      };
      const fresh = race.riders.filter((r) => r.finished && !(G.roll && G.roll.by.has(r.id))).sort((a, b) => a.time - b.time);
      for (const r of fresh) add(r.id, { v: r.st.v, y: r.lat ? r.lat.y : undefined, time: r.time, d: r.st.v * U.clamp(race.t - r.time, 0, 1), prev: r.prevS - L });
      for (const o of rivals) {
        const id = 'live-' + o.id, seen = G.liveV || (G.liveV = new Map());
        if (!o.finished) { if (o.v > 1) seen.set(id, o.v); } else if (!(G.roll && G.roll.by.has(id))) add(id, { v: seen.get(id) || 8, y: o.y, time: o.time, d: 0 });
      }
    },

    /** Une seconde de course, une fois le joueur arrivé. */
    afterStep() { Race.step(G.race); T.trackArrivals(); },

    /** Où en est l'attente : { in (arrivés), total, next (s avant le prochain, Infinity : plus personne), k (vitesse du temps) }. */
    afterInfo() {
      const L = G.race.course.length, rs = G.race.riders, rivals = G.mode === 'live' && PYR.live ? PYR.live.opponents() : [];
      let next = Infinity, got = 0;
      for (const o of rs.map((r) => ({ done: r.finished, s: r.st.s, v: r.st.v })).concat(rivals.map((o) => ({ done: o.finished, s: o.s, v: o.v })))) {
        if (o.done) got++; else next = Math.min(next, (L - o.s) / Math.max(5, o.v || 0));
      }
      return { in: got, total: rs.length + rivals.length, next, k: G.after ? G.after.k : 1 };
    },

    /** En équipe, un équipier encore en course est repris pendant l'attente : la course se rejoue avec lui, jusqu'à son arrivée. */
    resume() {
      G.after = null; G.finished = false; G.running = true;
      G.acc = Math.min(G.acc, 0.99);
      $('#g-pause').disabled = false;
      $('#hud-banner').hidden = true;
      setStatus('');
      G.last = performance.now();
      requestAnimationFrame((t) => T.frame(t));  // la boucle de l'attente s'arrête d'elle-même (frame)
    },

    /** Vitesse du temps du moment : les creux passent vite, les arrivées à ×1 ; ×1 aussi pendant qu'on choisit un équipier. */
    afterPace() {
      if (G.team && PYR.hud3d && PYR.hud3d.choosing()) return 1;
      const x = T.afterInfo(), R = G.roll;
      return Ro.pace({ me: Ro.parked(R, meId()), next: x.next, since: R.t - R.last, rolling: Ro.rolling(R), live: G.mode === 'live' });
    },

    /** Une image de l'attente ; renvoie vrai tant qu'elle dure. */
    afterFrame(now, dt) {
      const A = G.after, end = performance.now() + STEP_BUDGET_MS;
      if (T.film()) { A.k = 1; T.paint(now, Math.min(1, G.acc)); return true; }      // la course attend la fin du film
      A.k = T.afterPace();
      G.acc += dt * A.k;
      while (G.acc >= 1) {
        T.afterStep(); G.acc -= 1;
        if (T.afterPace() < A.k || performance.now() > end) { G.acc = Math.min(G.acc, 0.99); break; }   // un coureur approche : on ne rattrape pas
      }
      if (!T.film() && T.afterDone()) { T.settle(); return false; }      // arrivé dernier : le film d'abord, puis le résultat
      T.paint(now, Math.min(1, G.acc));
      return true;
    },

    /** La vue 3D rejoue-t-elle l'arrivée ? */
    filming() { const v = PYR.view3d; return !!(v && v.film && v.film.on); },

    /** Le film de l'arrivée, une fois par course : quand le joueur s'est arrêté (en équipe, quand tous ses coureurs sont arrivés). Renvoie vrai tant qu'il passe. */
    film() {
      const v = PYR.view3d;
      if (!v || !v.film || !v.on) return false;
      if (!G.filmed && Ro.parked(G.roll, meId()) && (!G.team || G.team.own.every((r) => r.finished)) && T.afterInfo().total > 1) { G.filmed = true; v.film.play(); }
      return v.film.on;
    },
    skipFilm() { if (T.filming()) PYR.view3d.film.stop(); },

    /** Tout le monde est arrivé et s'est arrêté (ou, au bout d'une heure de course, plus personne n'arrivera). */
    afterDone() {
      const R = G.roll, since = R.t - R.last;
      if (!Ro.parked(R, meId())) return false;
      return (T.afterInfo().next === Infinity ? !Ro.rolling(R) || since > 25 : G.mode !== 'live' && since > 3600);
    },

    /** En direct : l'heure est la même pour tous, la suite avance avec elle. Elle continue derrière les résultats. */
    liveAfter(raceT) {
      for (let n = 0; G.race && G.race.t < Math.floor(raceT) && n < 3600; n++) T.afterStep();
      if (G.after && !T.film() && T.afterDone()) T.settle();
    },

    /** Fin de l'attente (le dernier est arrivé, ou « Voir le résultat ») : les autres finissent aussitôt et les résultats s'ouvrent. */
    settle() {
      const A = G.after;
      if (!A) return;
      T.skipFilm();
      G.after = null; G.running = false;
      if (G.mode !== 'live') {
        for (let n = 0; n < 6 * 3600 && G.race.riders.some((r) => !r.finished); n++) T.afterStep();
        for (let n = 0; n < 90 && Ro.rolling(G.roll); n++) T.trackArrivals();   // chacun à sa place derrière la fenêtre des résultats
      }
      const box = $('#game-result');
      if (G.team) {
        // mode équipe : classement par équipes et résultats de tous les coureurs
        D.clear(box);
        PYR.teamPanel.result(box);
        T.renderRaceResults(box);
      } else if (A.slot) T.renderRaceResults(A.slot);
      box.hidden = false;
      T.render(1);
      T.renderHud(true);
      mobile('finished');
      $('#g-start').disabled = G.mode === 'live';
      $('#g-start').textContent = trad('Rejouer');
      setStatus(G.team ? trad('Course terminée !') : trad('Arrivée !'));
      T.renderStats();
    },

    /** Course de femmes : tous les coureurs de la partie en sont. */
    fem() { return !!G.race && G.race.riders.length > 0 && G.race.riders.every((r) => r.sex === 'f'); },
    /** « coureur » ou « coureuse », au pluriel à partir de deux. */
    word(n) { return (T.fem() ? trad('coureuse') : trad('coureur')) + (n > 1 ? 's' : ''); },

    /** Classement final contre les coureurs virtuels (on les laisse finir leur course), avec points et montagne. */
    renderRaceResults(box) {
      Race.runToEnd(G.race);
      const res = Race.results(G.race);
      const rank = res.indexOf(G.me) + 1;
      const best = res[0].finished ? res[0].time : NaN;
      if (!G.team) box.appendChild(h('div', { style: { marginTop: '6px', fontWeight: '650' } }, rank === 1 ? trad`Victoire ! Tu gagnes devant ${res.length - 1} ${T.word(res.length - 1)} ${T.fem() ? trad('virtuelle') : trad('virtuel')}${res.length > 2 ? 's' : ''}.` : trad`Tu termines ${rank}ᵉ sur ${res.length}.`));
      const cps = G.cps, act = Cl.active(cps), hasKom = act && cps.some((c) => c.type === 'kom'), paid = act && Cl.hasPurse(cps);
      const sd = act ? Race.standings(G.race) : null;
      const worn = sd ? CV.holders(sd, true) : new Map();
      const ptsOf = (list, id) => { const x = list.find((y) => y.id === id); return x ? String(x.pts) : '–'; };
      const won = (id) => { const x = sd.gains.find((y) => y.id === id); return x ? CV.euros(x.eur) : '–'; };
      const tb = h('tbody');
      res.forEach((r, i) => {
        tb.appendChild(h('tr', { class: r === G.me ? 'me' : r.own ? 'mate' : '' },
          h('td', null, String(i + 1)),
          h('td', null, (r === G.me && !G.team && PYR.avatar.span(20, r.color)) || h('span', { class: 'dot', style: { background: r.color } }), r === G.me && !G.team ? trad`${r.name} (toi)` : r.teamId ? `${r.name} · ${r.teamId}` : r.name, ' ', ...CV.jerseysOf(worn, r.id)),
          h('td', null, r.finished ? U.fmtClock(r.time) : trad('abandon')),
          h('td', null, r.finished && i > 0 ? U.fmtDelta(r.time - best) : '–'),
          act ? h('td', null, ptsOf(sd.points, r.id)) : null,
          hasKom ? h('td', null, ptsOf(sd.kom, r.id)) : null,
          paid ? h('td', null, won(r.id)) : null));
      });
      const head = ['#', trad('Cycliste'), trad('Temps'), trad('Écart')].concat(act ? ['Points'] : [], hasKom ? [trad('Montagne')] : [], paid ? [trad('Primes')] : []);
      box.appendChild(CV.scrollable(h('div', { class: 'table-wrap' }, h('table', { class: 'simple num leaderboard race-results' },
        h('thead', null, h('tr', null, ...head.map((x) => h('th', null, x)))), tb)), res.length));
      T.render(1);
    },

    /* ---------- mode équipe : basculer d'un coureur de l'équipe à l'autre ---------- */

    /** Passe le pilotage au coureur d'identifiant id (de ton équipe, encore en course) ; le précédent reprend son plan. Renvoie vrai si on a basculé. */
    switchRider(id) {
      const race = G.race;
      if (!G.team || !race || !G.ready) return false;
      const r = race.riders.find((x) => x.id === id && x.own);
      if (!r || r === G.me) return false;
      if (r.finished) { D.toast(trad`${r.name} est déjà arrivé.`); return false; }
      T.padHold(null);
      if (G.after) T.resume();
      // ce qu'on affichait pour celui qu'on quitte (courbe de puissance, moyennes lissées) est gardé pour son retour
      G.saved[G.me.id] = { pHist: G.pHist, savedHist: G.savedHist, cmd: G.cmd };
      // Course 3D : celui qu'on quitte garde sa tactique et son effort (ordre), celui qu'on prend reprend son ordre en cours
      const keep = !!(PYR.hud3d && PYR.hud3d.on()), ord = keep && r.order && !r.order.once ? Object.assign({}, r.order) : null;
      if (G.me.lat) { G.me.lat.manual = false; G.me.lat.linePref = null; G.me.brakeIn = 0; } // l'équipier quitté repasse en trajectoire automatique
      PYR.teamGame.switchTo(race, id, { keep });
      G.me = r; G.ctx = r.ctx; G.st = r.st;
      const sv = G.saved[id];
      G.pHist = sv ? sv.pHist : []; G.savedHist = sv ? sv.savedHist : [];
      G.cmd = Math.round(r.lastP || r.athlete.ftp * 0.75);
      if (ord) {
        if (Number.isFinite(ord.pct)) G.cmd = Math.round(ord.pct / 100 * r.ctx.cp);
        Tac.setMode(r, ord.mode, r.st.t);
        if (ord.mode === 'relay') r.tac.pull = G.cmd;
      }
      r.tac.cmd = G.cmd;
      G.tteKey = null; G.tteVal = null; G.surfKey = undefined; G.boostT = 0;
      G.lastP = r.lastP; G.lastPcmd = r.lastPcmd;
      G.gaugeMax = PYR.sim.powerTop(r.athlete);
      G.auto = false; $('#g-auto').checked = false;
      T.applySteer();
      T.applyFollowLimits();
      T.renderZones();
      T.renderTactics();
      G.boardDirty = true;
      T.focus(true);
      T.render(1);
      T.renderHud(true);
      mobile('sync');
      return true;
    },

    /** Coureur suivant (dir = 1) ou précédent (−1) de ton équipe encore en course. */
    nextRider(dir) {
      if (!G.team || !G.me) return false;
      const own = G.team.own, n = own.length, i = own.indexOf(G.me);
      for (let k = 1; k <= n; k++) {
        const r = own[(i + (dir < 0 ? -k : k) + 2 * n) % n];
        if (r !== G.me && !r.finished) return T.switchRider(r.id);
      }
      return false;
    },


    get state() { return G; },
  };

  /** Couleur d'une jauge selon son niveau (1 = plein). */
  function levelColor(f) {
    return f > 0.5 ? 'var(--good)' : f > 0.2 ? 'var(--warning)' : f > 0.05 ? 'var(--serious)' : 'var(--critical)';
  }

  /** Demande le nom du cycliste (affiché au classement du défi et chez les adversaires). */
  function askName(then) {
    const inp = h('input', { type: 'text', maxlength: '30', autocomplete: 'nickname', placeholder: trad('Ton nom ou pseudo'), 'aria-label': trad('Ton nom') });
    const m = D.modal({
      title: trad('Qui roule ?'),
      body: [h('p', { class: 'hint' }, trad('Ton nom apparaîtra dans le classement du défi et sur la carte de tes adversaires.')), h('div', { class: 'field' }, inp)],
      actions: [
        { label: trad('Annuler') },
        {
          label: trad('C\'est parti'), primary: true, onClick: () => {
            const name = inp.value.trim();
            if (!name) { inp.focus(); return false; }
            store.set('rider.name', name);
            PYR.app.refreshBindings();
            setTimeout(then, 0);
            return true;
          },
        },
      ],
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); m.el.querySelector('.modal-actions .btn.primary').click(); } });
    inp.focus();
  }

  function setStatus(text, error) {
    const el = $('#game-status');
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }

  T.source = source;
  PYR.tabGame = T;
})(globalThis.PYR = globalThis.PYR || {});
