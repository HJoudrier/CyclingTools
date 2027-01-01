/* author : Hugo Joudrier-Faure */
/* PaceYourRide — compteur (Compteur/index.html, téléphone) : suivre le plan de puissance optimal pendant une vraie sortie, avec un capteur de
 * puissance Bluetooth et le GPS du téléphone.
 *
 * La page affiche l'avance ou le retard sur le plan (position lissée sur quelques secondes), la puissance à tenir sur le tronçon en
 * cours, les réserves (W′, glycogène, hydratation) et les rappels d'alimentation. Quand on s'écarte du plan (écart de temps, consigne non
 * respectée, W′ qui s'éloigne de celui du plan), le plan du reste du parcours est recalculé depuis l'état réel : le passé est figé
 * (Commun/js/engine/ride.js, optimizer.js avec `start`).
 * La logique est dans Commun/js/engine/ride.js et nutrition.js ; ce module ne fait que relier les capteurs, l'état et l'affichage. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, store = PYR.store, R = PYR.ride, Fu = PYR.fuel, Nu = PYR.nutrition, Sx = PYR.sensors;
  const { h, $ } = D;

  const SESSION_KEY = 'paceyourride.compteur.session.v1';
  const SAVE_EVERY = 15;                    // s : sauvegarde de la sortie en cours
  const SPEEDS = [1, 5, 10, 20, 50];        // vitesses du mode démo
  const KEEP_MS = 90000;                    // ms : mesures des capteurs gardées en attendant leur seconde
  const MIXES = [['', trad('Aucun')], ['water', trad('Eau')], ['hypo', trad('Hypotonique')], ['iso', trad('Énergétique')], ['hyper', trad('Hypertonique')]];
  const SLOT_LABEL = [trad('Bidon 1'), trad('Bidon 2'), trad('Bidon 3'), trad('Camelback')];
  const FOOD_LABEL = { gel: trad('Gel double source'), gelglu: trad('Gel glucose'), gelplus: trad('Gel haute dose'), gelcaf: trad('Gel caféiné'), bar: trad('Barre'), barmini: trad('Mini-barre') };
  const SENS_LABEL = { low: trad('Faible'), normal: trad('Normale'), high: trad('Forte') };
  /** Fonds de carte proposés dans les réglages (ceux de la page Parcours) et fond choisi pour le compteur (OpenStreetMap par défaut). */
  const baseOptions = () => PYR.map.baseSpecs.map((b) => [b.id, b.label]);
  const baseMapId = () => { const id = cfg().baseMap; return PYR.map.baseSpecs.some((b) => b.id === id) ? id : 'osm'; };
  /** Le fond choisi s'applique aussitôt à la carte de la sortie (passager : le fond de la page Parcours n'est pas modifié) et à celle de la préparation. */
  function setBaseMap(id) {
    store.set('ride.cfg.baseMap', id);
    if (run.mapOn && PYR.map.setBase) PYR.map.setBase(baseMapId(), { temp: true });
    if (V.mapCard && !V.mapCard.hidden) renderPrepMap();
  }
  const POWER_VIEWS =[['gauge', trad('Jauge (ligne et intervalle)')], ['dial', trad('Cadran')]];

  const V = {};                             // éléments du DOM
  const run = {
    mode: 'prep',                           // 'prep' | 'live' | 'done'
    plan: null, planRes: null, adopted: null, base: null, baseFp: '',
    sess: null, coach: null, nut: null, timer: null,
    demo: null, demoWall: 0, demoSpeed: 5,
    replayAct: null, replayName: '', replayInfo: null,   // sortie enregistrée à rejouer dans le mode démo (GPX, TCX, FIT)
    power: [], fix: [], hrs: [], cads: [],  // mesures des capteurs, datées
    panels: new Set(),                      // panneaux de capteurs affichés (page de démarrage, menu de la sortie)
    mapOn: false, mapHome: null, turns: [], mapRaf: 0,   // carte de la sortie (attachMap)
    mix: null, mixTab: 'course', mixSig: '',                                           // défi contre des coureurs virtuels (ride-mixed.js)
    lastFix: null, powerOn: false, hrOn: false, gpsOn: false, gpsErr: '',
    paused: false, replanning: false, lastSave: 0, lastRender: 0,
    profNear: true, profPts: null,
    al: { seg: -1, over: null, under: null, last: 0, eat: null, drink: null, wbal: false, gps: false, pwr: false },
    busy: false, segPlan: null, nutKey: '',
  };

  const setTxt = (el, s) => { if (el && el._t !== s) { el.textContent = s; el._t = s; } };
  const setAttr = (el, k, v) => { if (el && el.getAttribute(k) !== String(v)) el.setAttribute(k, v); };
  const cfg = () => store.state.ride.cfg;
  const hmm = (sec) => U.fmtClock(sec);
  const km = (m, d = 1) => U.fmt(m / 1000, d);
  const gapText = (sec) => (Math.abs(sec) < 1 ? '0:00' : hmm(Math.abs(sec)));

  /* ---------- empreinte des réglages d'un plan (Commun/js/ui/plan-link.js) ---------- */
  const fingerprint = () => PYR.planLink.fingerprint();

  /* ---------- entrées de l'optimiseur ---------- */
  function buildBase() {
    const base = PYR.simInputs.build(undefined, { plan: true });
    return base;
  }

  const refIsForm = (margin) => PYR.planLink.refIsForm(margin);
  const planRef = (athlete, margin, w) => PYR.planLink.planRef(athlete, margin, w);
  /** Athlète suivi pendant la sortie (W′bal de la jauge, temps tenable). */
  function sessionAthlete(base) {
    if (!refIsForm(base.margin)) return base.athlete;
    const k = 1 - base.margin;
    return PYR.physio.scaleAthlete(base.athlete, k, k);
  }

  /** Entrées de la sortie : la météo est lue à l'heure réelle (départ + temps écoulé), pas à l'heure prévue au départ. */
  function sessionBase(startMs) {
    const base = buildBase();
    const w = base.course.weather;
    if (w) base.course = Object.assign({}, base.course, { weather: Object.assign({}, w, { start: Math.floor(startMs / 1000) }) });
    base.athleteFresh = PYR.physio.buildAthlete(store.state.rider);   // sans la chaleur moyenne du plan (modèle physiologique)
    return base;
  }

  /**
   * Carte athlète du modèle physiologique pour la sortie (réglage « Modèle physiologique », activé par défaut) : celle du profil, à
   * l'échelle de la forme quand la sortie se lit sur le profil ajusté. null sans le modèle.
   */
  function physioCard(base) {
    if (!PYR.metabo || cfg().physio === false) return null;
    const c = PYR.metabo.card(store.state.rider, base.athleteFresh || PYR.physio.buildAthlete(store.state.rider));
    const k = refIsForm(base.margin) ? 1 - base.margin : 1;
    return k === 1 ? c : PYR.metabo.scaleCard(c, k, k);
  }

  /* ======================================================================
   * Plan
   * ====================================================================== */
  function loadStoredPlan() {
    const r = store.state.ride;
    run.plan = r.plan ? R.unpackPlan(r.plan) : null;
    if (!run.plan) run.planRes = null;
  }

  function savePlan(plan, source) {
    run.plan = plan;
    PYR.planLink.save(plan, source);
  }

  /** Le plan calculé sur la page Pacing optimal, s'il est à jour, devient celui de la sortie. */
  function adoptPerfPlan(force) {
    const res = store.plan;
    if (!res || store.planStale || !store.profile || (!force && run.adopted === res)) return false;
    run.adopted = res;
    savePlan(R.planFromResult(res, res.inputs ? res.inputs.length : store.profile.length, planRef(res.athlete, res.margin)), 'perf');
    return true;
  }

  async function computePlan() {
    if (run.busy) return;
    let inputs;
    try { inputs = buildBase(); } catch (e) { D.toast(e.message, 'error'); return; }
    const algo = store.state.perf.algo;
    inputs.algo = algo === 'analytic' || algo === 'gradient' || algo === 'hybrid' ? algo : 'analytic';
    run.busy = true;
    V.planBtn.disabled = true; V.planProg.hidden = false;
    const seen = (f) => { V.planFill.style.width = Math.round(f * 100) + '%'; V.R.progress(f); };
    seen(0.02);
    setTxt(V.planBtn, trad('Calcul en cours…'));
    renderPrep();
    await U.sleep(20);
    try {
      const res = await PYR.optimizer.optimize(inputs, (f) => seen(Math.max(0.02, f)));
      if (!res.ok) { D.toast(res.error, 'error'); return; }
      savePlan(R.planFromResult(res, inputs.course.length, planRef(inputs.athlete, inputs.margin)), 'ride');
      D.toast(trad`Plan calculé en ${U.fmt(res.elapsedMs / 1000, 1)} s : ${U.fmtDuration(res.tFinish)}.`);
    } catch (e) {
      console.error(e);
      D.toast(trad('Erreur pendant le calcul : ') + e.message, 'error');
    } finally {
      run.busy = false; V.planBtn.disabled = false; V.R.progress(null);
      setTimeout(() => { V.planProg.hidden = true; }, 400);
      renderPrep();
    }
  }

  /* ======================================================================
   * Préparation
   * ====================================================================== */
  const card = (title, ...kids) => h('div', { class: 'rd-card' }, title ? h('h3', null, title) : null, ...kids);
  const rowEl = (label, ...kids) => h('div', { class: 'rd-row' }, h('span', { class: 'rd-lbl' }, label), h('span', { class: 'rd-ctl' }, ...kids));

  function selectEl(options, value, onChange) {
    const s = h('select', null, ...options.map(([v, l]) => h('option', { value: v }, l)));
    s.value = String(value);
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }
  function checkEl(label, value, onChange) {
    const c = h('input', { type: 'checkbox' });
    c.checked = !!value;
    c.addEventListener('change', () => onChange(c.checked));
    return h('label', { class: 'rd-check' }, c, label);
  }
  /**
   * Curseur avec sa valeur affichée à côté. L'étiquette suit le doigt (« input ») ; on.input(v) est appelée pendant le glissement,
   * on.change(v) quand on relâche (ou après une touche du clavier).
   */
  function sliderEl(value, min, max, step, fmt, on) {
    const r = h('input', { type: 'range', min, max, step, 'aria-label': trad('Durée de la moyenne (s)') });
    r.value = value;
    const lbl = h('span', { class: 'val' }, fmt(Number(value)));
    r.addEventListener('input', () => { lbl.textContent = fmt(Number(r.value)); if (on.input) on.input(Number(r.value)); });
    r.addEventListener('change', () => on.change(Number(r.value)));
    return h('span', { class: 'rd-slider' }, r, lbl);
  }
  function numEl(value, min, max, step, onChange) {
    const n = h('input', { type: 'number', min, max, step, inputmode: 'numeric' });
    n.value = value;
    n.addEventListener('change', () => { const v = Math.min(max, Math.max(min, Number(n.value) || 0)); n.value = v; onChange(v); });
    return n;
  }

  /**
   * Champ de la forme du plan (% de capacités) : même réglage que « Forme » de la page Pacing optimal, changer
   * l'un change l'autre. after(v) est appelée avec la nouvelle valeur.
   */
  function marginEl(after) {
    const n = h('input', { type: 'number', min: 10, max: 300, step: 1, inputmode: 'decimal', 'aria-label': trad('Forme du plan (% de mes capacités)') });
    n.value = store.state.perf.formPct;
    n.addEventListener('change', () => {
      const v = Math.min(300, Math.max(10, Number(n.value) || 100));
      n.value = v;
      store.set('perf.formPct', v);
      document.querySelectorAll('[data-bind="perf.formPct"]').forEach((o) => { o.value = v; });
      if (after) after(v);
    });
    return n;
  }

  /** Un bloc d'une page de la préparation. */
  const bloc = (title, ...kids) => h('section', { class: 'bloc' }, title ? h('b', { class: 'rl-titre' }, title) : null, ...kids);
  /** Quitte la page une fois tout enregistré : la suivante relit le projet et la bibliothèque. */
  const goTo = (path) => { store.saveNow(); const go = () => { location.href = (PYR.root || '') + path; }; PYR.kv.flush().then(go, go); };
  const linkTo = (text, path) => h('a', { class: 'detail', href: (PYR.root || '') + path, onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); goTo(path); } }, text, h('span', { 'aria-hidden': 'true' }, ' ›'));
  const figure = (label) => { const v = h('b'); return { el: h('div', null, h('small', null, label), v), v }; };
  const demoOn = () => V.demoChk.querySelector('input').checked;
  function setDemo(on) { V.demoChk.querySelector('input').checked = on; V.demoOpts.hidden = !on; renderPrep(); }

  /** Les pages de la préparation : leur contenu, gardé d'une ouverture à l'autre. La ligne, les pages et la scène : rouler.js. */
  function buildPrep() {
    const rs = store.state.ride, c = rs.cfg, page = (cls, ...kids) => h('div', { class: 'op ' + cls }, ...kids);

    // une sortie interrompue : au-dessus de la ligne
    V.resumeTxt = h('p', null);
    V.resume = h('div', { class: 'bloc mis rl-reprise', role: 'status' }, h('div', null, h('b', { class: 'rl-titre' }, trad('Une sortie t’attend')), V.resumeTxt),
      h('div', { class: 'rd-btns' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => resumeSession() }, trad('Reprendre')),
        h('button', { class: 'btn', type: 'button', onclick: () => D.modal({ title: trad('Abandonner cette sortie ?'), body: [h('p', null, trad('Ce qui a été enregistré sera effacé.'))], actions: [{ label: trad('La garder') }, { label: trad('Abandonner'), primary: true, onClick: () => { clearSaved(); renderPrep(); } }] }) }, trad('Abandonner'))));

    // ---------- parcours : ceux de la bibliothèque, puis celui qui est choisi, avec ses sprints et ses côtes classées
    V.pickRoutes = h('div', { class: 'gs-pick-routes' });
    V.routeLine = h('p', { class: 'rappel', hidden: true }, trad('Tu es dans une partie : le parcours est le sien. Quitte la partie pour en changer.'));
    V.pmapBox = h('div', { class: 'rd-pmap' });
    V.mapCard = h('div', { class: 'rd-pblock' }, V.pmapBox);
    V.pprof = h('canvas', { class: 'rd-pprof', role: 'img', 'aria-label': trad('Profil du parcours, avec ses sprints et ses côtes classées') });
    V.pprofAuto = h('button', { class: 'btn', type: 'button', onclick: () => autoCheckpoints() }, trad('Placer sprints et côtes'));
    V.upLine = h('p', { class: 'rd-line' });
    V.pprofCard = h('div', { class: 'rd-pblock' }, V.upLine, V.pprof, h('div', { class: 'rd-btns' }, V.pprofAuto));
    V.routeCard = h('section', { class: 'bloc rl-choisi', 'aria-label': trad('Le parcours choisi') }, V.pprofCard, V.mapCard);
    V.cloudLine = h('p', { class: 'rd-note' });
    V.cloudBtn = h('button', { class: 'btn', type: 'button', onclick: () => cloudAction() }, trad('Actualiser'));
    V.cloudCard = h('section', { class: 'bloc rl-nuage' }, V.cloudLine, V.cloudBtn);
    const parcours = page('large', V.routeLine, V.pickRoutes, V.routeCard, h('div', { class: 'ligne' }, linkTo(trad('Modifier mes parcours'), 'Editeur/index.html#parcours')), V.cloudCard);

    // ---------- vélo et tenue
    const velo = V.gear = page('sobre');

    // ---------- plan
    V.fTime = figure(trad('Temps')); V.fSpeed = figure(trad('Vitesse')); V.fPow = figure(trad('Puissance'));
    V.planStats = h('div', { class: 'rl-chiffres' }, V.fTime.el, V.fSpeed.el, V.fPow.el);
    V.planLine = h('p', null, trad('Pas encore de plan. Il donne la puissance à tenir sur chaque tronçon pour aller au bout le plus vite possible.'));
    V.planWarn = h('p', { class: 'rappel', hidden: true });
    V.planBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => computePlan() }, trad('Calculer le plan'));
    V.perfBtn = h('button', { class: 'btn', type: 'button', onclick: () => { adoptPerfPlan(true); renderPrep(); D.toast(trad('Plan repris.')); } }, trad('Reprendre le plan de la page Stratégie'));
    V.planFill = h('div', { class: 'progress-fill' });
    V.planProg = h('div', { class: 'progress', hidden: true }, V.planFill);
    V.segTable = h('table', { class: 'rd-table' });
    V.segDetails = h('details', { class: 'rd-details' }, h('summary', null, trad('Voir les tronçons du plan')), h('div', { class: 'rd-scroll-x' }, V.segTable));
    V.margin = marginEl();
    V.formRef = selectEl([['athlete', trad('Profil de l\'athlète à 100 %')], ['form', trad('Profil ajusté à la forme')]], store.state.perf.formRef, (v) => store.set('perf.formRef', v));
    V.formRefRow = rowEl(trad('W′bal et temps tenable sur'), V.formRef);
    V.formRefRow.hidden = true;
    const plan = page('sobre',
      bloc(null, V.planStats, V.planLine, V.planWarn, h('div', { class: 'rd-btns' }, V.planBtn, V.perfBtn), V.planProg),
      bloc(trad('Ta forme du jour'), h('p', { class: 'rd-note' }, trad('100 % : tout ce dont ton profil te dit capable. Baisse-la pour garder de la marge.')), rowEl(trad('Part de mes capacités'), h('span', { class: 'rd-inline' }, V.margin, trad(' %'))), V.formRefRow),
      V.segDetails, linkTo(trad('Régler la stratégie au détail'), 'PaceYourRide/pacing.html'));

    // ---------- défi contre des coureurs virtuels : réglages du mode jeu (nombre, niveau) et points de passage du parcours
    V.mixSum = h('p', null);
    V.mixWarn = h('p', { class: 'rappel', hidden: true });
    V.mixAuto = h('button', { class: 'btn', type: 'button', onclick: () => autoCheckpoints() }, trad('Placer sprints et côtes'));
    const defi = page('sobre', bloc(null, checkEl(trad('Rouler contre des coureurs virtuels'), c.mixed, (v) => { store.set('ride.cfg.mixed', v); renderPrep(); }),
      h('p', { class: 'rd-note' }, trad('Ils partent quand tu franchis la ligne. Tu vois ton classement et leur position sur la carte ; personne n\'abrite personne.')), V.mixSum, V.mixWarn, h('div', { class: 'rd-btns' }, V.mixAuto)));

    // ---------- capteurs
    V.sens = sensorPanel();
    V.sens.keep = true;
    V.pwrNote = Sx.power.supported
      ? h('details', { class: 'rd-details' }, h('summary', null, trad('Mon capteur n\'apparaît pas')), h('ul', { class: 'rl-liste' },
        h('li', null, trad('Réveille-le : quelques tours de pédale.')), h('li', null, trad('Coupe-le sur ton autre compteur : il ne se connecte qu\'à un appareil à la fois.')),
        h('li', null, trad('« Autre appareil… » liste tout ce qui émet en Bluetooth.')), h('li', null, trad('L\'ANT+ n\'est pas accessible depuis un navigateur ; la plupart des capteurs parlent aussi le Bluetooth.'))))
      : h('p', { class: 'rd-note' }, trad('Ce navigateur n\'a pas de Bluetooth : la puissance sera estimée d\'après la vitesse et la pente (moins précis). Sur iPhone, le navigateur Bluefy permet le Bluetooth ; sur Android, Chrome.'));
    const dm = rs.demo;
    V.demoChk = checkEl(trad('Un cycliste simulé roule à ta place'), false, setDemo);
    V.replayFile = h('input', { type: 'file', accept: '.gpx,.tcx,.fit,application/gpx+xml,application/xml,text/xml,application/octet-stream', hidden: true, onchange: onReplayFile });
    V.replayPick = h('button', { class: 'btn', type: 'button', onclick: () => V.replayFile.click() }, trad('Choisir une sortie…'));
    V.replayClear = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { run.replayAct = null; run.replayName = ''; run.replayInfo = null; renderReplay(); renderPrep(); } }, trad('Retirer'));
    V.replaySt = h('p', { class: 'rd-note' });
    V.biasRow = rowEl(trad('Il suit la consigne à'), h('span', { class: 'rd-inline' }, numEl(dm.bias, -40, 40, 1, (v) => store.set('ride.demo.bias', v)), trad(' % près')));
    V.demoOpts = h('div', { class: 'rd-demo-opts', hidden: true },
      rowEl(trad('Vitesse du temps'), selectEl(SPEEDS.map((x) => [x, '×' + x]), dm.speed, (v) => store.set('ride.demo.speed', Number(v)))), V.biasRow,
      rowEl(trad('Rejouer une sortie enregistrée'), V.replayPick, V.replayClear, V.replayFile), V.replaySt);
    renderReplay();
    const capteurs = page('sobre',
      bloc(null, V.sens.gps), bloc(null, ...V.sens.pwr, V.pwrNote, V.sens.avg, V.sens.alt), bloc(null, ...V.sens.hr),
      bloc(trad('Mode démo'), V.demoChk, V.demoOpts));

    // ---------- ravitaillement
    V.kitBox = h('div', { class: 'rd-kit' });
    V.nutSum = h('div', { class: 'rd-nutsum' });
    V.nutList = h('ol', { class: 'rd-events' });
    const ravito = page('sobre', bloc(trad('Ce qu\'il te faut'), V.nutSum, h('details', { class: 'rd-details' }, h('summary', null, trad('Voir le calendrier prévu')), V.nutList)), bloc(trad('Ce que tu emportes'), V.kitBox));

    // ---------- alertes et écran
    const ecran = page('sobre',
      bloc(trad('Alertes'),
        checkEl(trad('Bips'), c.sound, (v) => { store.set('ride.cfg.sound', v); if (v) Sx.alerts.unlock(); renderPrep(); }),
        checkEl('Vibrations', c.vibrate, (v) => { store.set('ride.cfg.vibrate', v); renderPrep(); }),
        checkEl(trad('Voix'), c.voice, (v) => { store.set('ride.cfg.voice', v); if (v) { Sx.alerts.unlock(); Sx.alerts.speak(trad('Voix activée')); } renderPrep(); }),
        rowEl(trad('Annoncer un changement de consigne'), selectEl([[0, trad('jamais')], [5, trad('5 s avant')], [10, trad('10 s avant')], [15, trad('15 s avant')], [20, trad('20 s avant')]], c.lookahead, (v) => store.set('ride.cfg.lookahead', Number(v))))),
      bloc(trad('Plan en route'),
        checkEl(trad('Recalculer le plan automatiquement'), c.auto, (v) => { store.set('ride.cfg.auto', v); renderPrep(); }),
        rowEl(trad('Sensibilité du recalcul'), selectEl(Object.entries(SENS_LABEL), c.sens, (v) => store.set('ride.cfg.sens', v))),
        rowEl(trad('Lissage de l\'écart'), selectEl([[5, '5 s'], [8, '8 s'], [12, '12 s'], [20, '20 s']], c.gapTau, (v) => store.set('ride.cfg.gapTau', Number(v)))),
        rowEl(trad('Mises à jour météo'), selectEl([[5, trad('toutes les 5 min')], [15, trad('toutes les 15 min')], [30, trad('toutes les 30 min')], [60, trad('toutes les 60 min')]], c.weatherMin, (v) => { store.set('ride.cfg.weatherMin', Number(v)); })),
        // réserves du modèle physiologique (carte athlète de la page Athlète) : glycogène par fibres, glycémie, température, eau, FC prévue
        checkEl(trad('Modèle physiologique (carte athlète)'), c.physio !== false, (v) => store.set('ride.cfg.physio', v))),
      bloc(trad('Écran'),
        rowEl(trad('Consigne de puissance'), selectEl(POWER_VIEWS, c.powerView === 'dial' ? 'dial' : 'gauge', (v) => store.set('ride.cfg.powerView', v))),
        rowEl(trad('Fond de carte'), selectEl(baseOptions(), baseMapId(), (v) => setBaseMap(v))),
        checkEl(trad('Profil d\'élévation sur la carte'), c.mapProfile, (v) => store.set('ride.cfg.mapProfile', v))));

    // ---------- partie en direct (live.js remplit #live-box)
    V.liveBox = h('div', { id: 'live-box' });
    const partie = page('sobre', h('section', { class: 'bloc' }, V.liveBox));

    V.R = PYR.rouler({
      steps, next: nextStep, profile: () => store.profile, checkpoints: () => store.state.checkpoints || [], athletes: athletePage,
      pages: {
        parcours: { title: trad('Choisis ton parcours'), say: trad('Celui que tu vas rouler.'), box: parcours, shown: () => { renderRoutes(); renderPrepMap(); renderPrepProfile(); } },
        velo: { title: trad('Ton vélo et ta tenue'), say: trad('Ils comptent dans le plan : poids, pneus et prise à l’air.'), box: velo },
        plan: { title: trad('Ton plan'), say: trad('La puissance à tenir, tronçon par tronçon.'), box: plan },
        ravito: { title: trad('Ton ravitaillement'), say: trad('Le compteur te dit quand manger et quand boire.'), box: ravito },
        capteurs: { title: trad('Tes capteurs'), say: trad('Le GPS suffit pour partir. Un capteur de puissance rend tout plus précis.'), box: capteurs, shown: () => renderSensors() },
        defi: { title: trad('Un défi'), say: trad('Des coureurs de ton niveau, sur la même route que toi.'), box: defi },
        partie: { title: trad('Une partie en direct'), say: trad('Roule en même temps que d’autres joueurs, chacun chez soi ou dehors.'), box: partie },
        ecran: { title: trad('Alertes et écran'), say: trad('Ce que le compteur te dit, et comment.'), box: ecran },
      },
    });
    buildKit();
  }

  /* ---------- la ligne : ce qui est prêt, ce qui manque ---------- */

  const Kit = PYR.gearKit;
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  const bare = (n) => String(n || '').replace(/( · )?(?:projet en cours|current project)$/, '').trim();
  const many = (n, one) => `${n} ${one}${n > 1 ? 's' : ''}`;
  const planState = () => {
    const plan = run.plan, p = store.profile, info = store.state.ride.planInfo;
    if (!plan) return 'none';
    if (p && Math.abs(plan.length - p.length) > 50) return 'autre';
    return info && info.fp !== fingerprint() ? 'vieux' : 'ok';
  };
  const planFigures = (plan) => { const dur = plan.tFinish - plan.t0; return { time: U.fmtDuration(dur), speed: `${U.fmt(plan.length / Math.max(1, dur) * 3.6, 1)} km/h`, pow: `${U.fmt(plan.P.length ? plan.P.reduce((a, b) => a + b, 0) / plan.P.length : 0)} W` }; };

  const STEP = {
    parcours() {
      const p = store.profile, st = store.state;
      if (!p) return { label: trad('Parcours'), name: trad('Aucun parcours'), say: trad('À choisir pour partir'), icon: 'route', todo: true };
      return { label: trad('Parcours'), name: (st.route && st.route.name) || trad('Parcours sans nom'), say: trad`${km(p.length)} km, ${U.fmt((p.stats || {}).up || 0)} m à grimper` + (inGame() ? trad(', celui de la partie') : ''), route: p };
    },
    athlete() {
      const r = store.state.rider, on = !!chosen('athlete'), name = on ? r.name || trad('Athlète sans nom') : trad('Profil par défaut');
      return { label: trad('Athlète'), name, say: trad`${U.fmt(Number(r.weight) || 72, Number(r.weight) % 1 ? 1 : 0)} kg, ${U.fmt(Number(r.ftp) || 250)} W au seuil`, letters: on ? initials(name) : trad('Toi'), photoSrc: r.avatar, photo: !r.avatar && PYR.athletes.known(name) ? name : '', face: true, todo: !on };
    },
    velo() {
      const st = store.state, frame = Kit.PARTS.find((x) => x.id === 'frame'), o = Kit.options(frame).find((x) => Kit.isOn(st, x));
      const of = (kind) => { const pick = pickOf()[kind], it = pick === 'none' ? null : LC.find(kind, LC.pickId(kind, pick)); return it ? bare(it.name) : ''; };
      return { label: trad('Vélo et tenue'), name: of('bike') || (o ? o.name : trad('Vélo par défaut')), say: [`${U.fmt(Number(st.bike.weight) || 0, 1)} kg`, of('outfit')].filter(Boolean).join(', '),
        img: o ? PYR.gearArt.thumb(o.cat, o.id, { sex: st.rider.sex }) : '', icon: o ? '' : 'velo', clair: !!o };
    },
    plan() {
      const state = planState();
      if (state === 'none') return { label: 'Plan', name: run.busy ? trad('Calcul en cours…') : trad('À calculer'), say: trad('La puissance à tenir'), icon: 'plan', todo: true };
      const f = planFigures(run.plan);
      return { label: 'Plan', name: state === 'ok' ? f.time : trad('À recalculer'), say: state === 'ok' ? `${f.speed}, ${f.pow}` : trad('Quelque chose a changé depuis'), icon: 'plan', todo: state !== 'ok' };
    },
    ravito() {
      const k = store.state.ride.kit, drinks = k.slots.filter(Boolean).length, foods = Object.values(k.items).reduce((a, b) => a + (Number(b) || 0), 0), nut = run.plan && run.nutPreview;
      const say = `${many(drinks, trad('bidon'))}, ${many(foods, trad('ravito'))}`;
      return { label: trad('Ravitaillement'), name: !nut ? trad('Ce que tu emportes') : nut.mode === 'none' ? trad('De l’eau suffit') : trad`${nut.carbsPerH} g par heure`, say: say + (nut && nut.warnings.length ? trad(' : il en manque') : ''), icon: 'gourde', todo: !!(nut && nut.warnings.length) };
    },
    capteurs() {
      const pw = Sx.power.state === 'on', demo = demoOn();
      return { label: trad('Capteurs'), name: demo ? trad('Mode démo') : run.gpsOn ? run.lastFix ? trad('GPS actif') : trad('GPS : recherche…') : trad('GPS coupé'), say: demo ? trad('Rien n’est mesuré') : pw ? Sx.power.name || trad('Puissance connectée') : trad('Puissance estimée'), icon: 'capteur', todo: !demo && !run.gpsOn };
    },
    defi() { const on = !!cfg().mixed, n = botCount(); return { label: trad('Défi'), name: on ? many(n, trad('adversaire')) : trad('Sans adversaire'), say: on ? trad('Virtuels, sur ta route') : trad('Coureurs virtuels'), icon: 'defi', libre: !on }; },
    partie() { const on = inGame(); return { label: trad('Partie en direct'), name: on ? trad('Partie rejointe') : trad('Tu roules seul'), say: on ? trad('Départ avec les autres') : trad('Avec d’autres joueurs'), icon: 'partie', libre: !on }; },
    ecran() { const c = cfg(), l = [c.sound && trad('bips'), c.vibrate && trad('vibrations'), c.voice && trad('voix')].filter(Boolean).join(', '); return { label: trad('Alertes et écran'), name: l ? l[0].toUpperCase() + l.slice(1) : trad('Silencieux'), say: c.auto ? trad('Plan recalculé en route') : trad('Plan figé'), icon: 'cloche' }; },
  };
  function steps() {
    const of = (k) => Object.assign(STEP[k](), { id: k });
    return [of('parcours'), of('athlete'), of('velo'), { voies: [{ label: trad('Pour partir'), steps: ['plan', 'ravito', 'capteurs'].map(of) }, { label: trad('Si tu veux'), steps: ['defi', 'partie', 'ecran'].map(of), prise: !!cfg().mixed || inGame() }] }];
  }

  /** Le bouton du bout de la ligne : la prochaine chose à faire, et pourquoi. */
  function nextStep() {
    const p = store.profile, state = planState(), demo = demoOn();
    if (!p) return { label: trad('Choisir un parcours'), hint: trad('Il en faut un pour calculer ton plan et te guider.'), run: () => V.R.open('parcours') };
    if (run.busy) return { label: trad('Calcul du plan…'), hint: trad('Quelques secondes.'), off: true, run() {} };
    if (state === 'none' || state === 'autre') return { label: trad('Calculer le plan'), hint: state === 'autre' ? trad('Le plan enregistré est celui d’un autre parcours.') : trad('La puissance à tenir du départ à l’arrivée.'), run: () => computePlan() };
    if (!demo && !run.gpsOn && !run.lastFix) return { label: trad('Activer le GPS'), hint: run.gpsErr ? trad`GPS : ${run.gpsErr}.` : trad('Il te situe sur le parcours.'), run: () => toggleGps(), alt: { label: trad('Essayer en démo'), run: () => setDemo(true) } };
    const old = state === 'vieux' ? trad('Le plan date d’avant tes derniers changements. ') : '';
    return { label: trad('Démarrer la sortie'), run: () => startLive(), alt: old ? { label: trad('Recalculer le plan'), run: () => computePlan() } : demo ? { label: trad('Quitter la démo'), run: () => setDemo(false) } : null,
      hint: old || (demo ? (run.replayAct ? trad`Démo : la sortie « ${run.replayName} » est rejouée.` : trad('Démo : un cycliste simulé suit la consigne.'))
        : Sx.power.state === 'on' ? trad('GPS et capteur de puissance prêts.') : trad('Sans capteur, la puissance est estimée d’après ta vitesse et la pente.')) };
  }

  function buildKit() {
    const rs = store.state.ride;
    D.clear(V.kitBox);
    // 'kit' : le plan de la page Pacing optimal vérifié sur le modèle physiologique dépend du matériel emporté
    const save = () => { store.save(); renderPrep(); store.emit('kit'); };
    SLOT_LABEL.forEach((lbl, i) => {
      V.kitBox.append(rowEl(lbl, selectEl(MIXES, rs.kit.slots[i] || '', (v) => { rs.kit.slots[i] = v; save(); })));
    });
    const foods = h('div', { class: 'rd-foods' });
    for (const k of Fu.FOOD_IDS) {
      foods.append(h('label', { class: 'rd-food' }, h('span', null, `${FOOD_LABEL[k]} (${Fu.FOODS[k].carbs} g)`), numEl(rs.kit.items[k] || 0, 0, 6, 1, (v) => { rs.kit.items[k] = v; save(); })));
    }
    V.kitBox.append(h('div', { class: 'rd-sep' }), foods);
  }

  function renderPrep() {
    if (run.mode !== 'prep') return;
    const p = store.profile, rs = store.state.ride;
    adoptPerfPlan(false);
    if (!run.plan) loadStoredPlan();
    // parcours
    V.routeCard.hidden = !p;
    V.routeLine.hidden = !inGame(); V.pickRoutes.hidden = inGame();
    if (p) { const st = p.stats || {}; setTxt(V.upLine, trad`${km(p.length)} km, ${U.fmt(st.up || 0)} m de montée, ${U.fmt(st.down || 0)} m de descente`); }
    const plan = run.plan;
    if (document.activeElement !== V.margin) V.margin.value = store.state.perf.formPct;   // modifiée sur la page Pacing optimal
    V.formRef.value = store.state.perf.formRef;
    V.formRefRow.hidden = Number(store.state.perf.formPct) === 100;                        // sans effet à 100 % de forme
    V.planBtn.disabled = !p || run.busy;
    V.perfBtn.hidden = !(store.plan && !store.planStale);
    setTxt(V.planBtn, run.busy ? trad('Calcul en cours…') : plan ? trad('Recalculer le plan') : trad('Calculer le plan'));
    V.planStats.hidden = V.segDetails.hidden = !plan; V.planLine.hidden = !!plan;
    const state = planState();
    V.planWarn.hidden = state === 'none' || state === 'ok';
    setTxt(V.planWarn, state === 'autre' ? trad('Ce plan est celui d\'un autre parcours : recalcule-le.') : trad('Le parcours, le cycliste ou le vélo ont changé depuis le calcul : recalcule le plan.'));
    if (plan) {
      const f = planFigures(plan);
      setTxt(V.fTime.v, f.time); setTxt(V.fSpeed.v, f.speed); setTxt(V.fPow.v, f.pow);
      renderSegTable(plan);
    } else D.clear(V.segTable);
    renderCloud();
    V.cloudCard.hidden = inGame();
    if (V.R.tab() === 'parcours') { renderPrepMap(); renderPrepProfile(); }
    // défi contre des coureurs virtuels
    renderMixPrep();
    // capteurs
    renderSensors();
    renderNutrition();
    renderResume();
    V.R.render();
  }

  /* ---------- parcours et athlète : la bibliothèque de PaceYourRide, lue dans Dropbox (lib-cache.js), propre à cette application ---------- */
  const LC = PYR.libCache;
  const pickOf = () => { const G = store.state.game; if (!G.pick || typeof G.pick !== 'object') G.pick = { route: '', athlete: '', bike: '', outfit: '' }; return G.pick; };
  let pickViews = [];

  function renderCloud() {
    const st = PYR.cloud.status(), c = LC.state, n = (k) => c.lib[PYR.library.KINDS[k].list].length;
    const when = c.pulledAt ? new Date(c.pulledAt).toLocaleString(trad.locale, { dateStyle: 'short', timeStyle: 'short' }) : '';
    setTxt(V.cloudLine, run.cloudBusy ? trad('Échange avec Dropbox…') : run.cloudMsg ? run.cloudMsg
      : !st.connected ? trad('Relie Dropbox pour retrouver ici les parcours et les athlètes de tes autres appareils.')
        : trad`Dropbox connecté · ${n('route')} parcours, ${n('athlete')} athlète${n('athlete') > 1 ? 's' : ''}${when ? trad(' · lu le ') + when : ''}`);
    V.cloudBtn.disabled = !!run.cloudBusy;
    setTxt(V.cloudBtn, st.connected ? trad('Actualiser') : trad('Relier Dropbox'));
  }

  const chosen = (kind) => LC.find(kind, LC.pickId(kind, LC.PROJECT_ID));

  /** Le parcours choisi parmi ceux qu'on propose : celui du projet en cours, ou le même dans la bibliothèque (nom et longueur). */
  function routePick(list) {
    const cur = chosen('route'), len = (it) => PYR.library.routeLength(it.data, true);
    if (!cur) return '';
    const same = list.find((x) => x.id === cur.id) || list.find((x) => x.name === bare(cur.name) && Math.abs(len(x) - len(cur)) < 2);
    return same ? same.id : '';
  }
  /** Le carrousel des parcours de la bibliothèque : il n'est fait que sur sa page, il dessine une carte par parcours. */
  function renderRoutes() {
    for (const v of pickViews) v.destroy();
    pickViews = [];
    if (V.R.tab() !== 'parcours' || inGame()) return;
    const list = LC.items('route');
    pickViews = [PYR.libPick.routePicker(V.pickRoutes, { items: list, pick: routePick(list), projectLabel: trad('Projet en cours'),
      onPick: (id) => { if (choose('route', id)) pickViews[0].setPick(id); }, emptyText: [trad('Aucun parcours pour le moment. '), linkTo(trad('Trace ou importe le premier dans l’Éditeur'), 'Editeur/index.html#parcours')] })];
  }
  /** Un choix fait ici vaut pour tout Wattlas : il entre dans le projet en cours, comme sur Pace Your Ride. */
  function choose(kind, id) {
    if (inGame()) { D.toast(trad('Tu es dans une partie : quitte-la pour changer.')); return false; }
    if (!LC.choose(kind, id)) return false;
    composeSelection(); renderPickers(); renderPrep(); V.R.render(true);
    return true;
  }
  function athletePage() {
    const cur = LC.current('athlete');
    return { rows: PYR.athletes.rows({ lib: LC.state.lib.athletes, project: cur, id: cur ? cur.id : '' }), pick: (id) => { if (id) choose('athlete', id); },
      tool: { text: trad('Créer ou modifier'), on: false, act: () => goTo('PaceYourRide/index.html#athlete') } };
  }

  /** La page du vélo et de la tenue : ceux de la bibliothèque. */
  function renderPickers() {
    const pick = pickOf(), row = (kind, id, name, say, on) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => pickItem(kind, id) }, h('span', null, h('b', null, name), say ? h('small', null, say) : null));
    const list = (kind) => {
      const now = pick[kind] === 'none' ? 'none' : LC.pickId(kind, pick[kind]) || 'none';
      return LC.items(kind).map((it) => { const s = PYR.library.summary(kind, it.data) || {}; const name = bare(it.name); return row(kind, it.id, name || trad('Projet en cours'), [it.project && name ? trad('Projet en cours') : '', s.title, s.detail].filter(Boolean).join(', '), it.id === now); })
        .concat(row(kind, 'none', trad('Réglages par défaut'), kind === 'bike' ? trad('Un vélo de route en aluminium') : trad('Maillot et cuissard, mains sur les cocottes'), now === 'none'));
    };
    D.clear(V.gear);
    V.gear.append(h('h2', null, trad('Vélo')), ...list('bike'), h('h2', null, trad('Tenue et position')), ...list('outfit'), linkTo(trad('Changer mon matériel dans Pace Your Ride'), 'PaceYourRide/index.html#velo'));
  }

  /** Recopie le choix dans l'état du compteur (les réglages propres au téléphone, alertes et mode démo, sont gardés), puis recharge le plan enregistré. */
  function composeSelection() {
    if (run.mode !== 'prep' || inGame()) return;      // dans une partie, le parcours est celui de la partie
    const keep = { cfg: store.state.ride.cfg, demo: store.state.ride.demo, plan: store.state.ride.plan, info: store.state.ride.planInfo };
    const pick = Object.assign({}, pickOf(), { route: LC.PROJECT_ID, athlete: LC.PROJECT_ID });
    if (!LC.compose(store.state, pick)) return;
    store.state.ride.cfg = keep.cfg; store.state.ride.demo = keep.demo;
    PYR.routeModel.computeMissing();
    PYR.routeModel.rebuildProfile();
    // un plan calculé ici pour ce même choix vaut mieux que celui du projet de PaceYourRide
    if (keep.plan && keep.info && keep.info.fp === PYR.planLink.fingerprint()) { store.state.ride.plan = keep.plan; store.state.ride.planInfo = keep.info; }
    run.plan = null; run.base = null; run.segPlan = null;
    loadStoredPlan();
    store.save();
  }

  function pickItem(kind, id) {
    pickOf()[kind] = id;
    composeSelection();
    renderPickers(); renderCloud(); renderPrep();
  }

  function cloudAction() {
    if (!PYR.cloud.status().connected) { PYR.cloud.login().catch((e) => D.toast(e.message, 'error')); return; }
    pullFromCloud(true);
  }

  /** Lit la bibliothèque dans Dropbox. À l'ouverture (force faux), le choix est recomposé si la bibliothèque a changé. */
  async function pullFromCloud(force) {
    if (run.cloudBusy || run.mode !== 'prep' || !PYR.cloud.status().connected) return;
    run.cloudBusy = true; run.cloudMsg = ''; renderCloud();
    try {
      const r = await LC.refresh();
      if (r === 'vide') run.cloudMsg = trad('Ton Dropbox ne contient encore rien : ajoute un parcours ici, ou ouvre Pace Your Ride.');
      else if (force) D.toast(trad('Bibliothèque lue dans Dropbox.'));
    } catch (e) { run.cloudMsg = e.message; if (force) D.toast(e.message, 'error'); }
    run.cloudBusy = false;
    composeSelection();
    renderPickers(); renderRoutes(); renderCloud(); renderPrep(); V.R.render(true);
  }

  /* ---------- partie Virtual Ride rejointe avec le GPS (live.js) ---------- */

  const inGame = () => !!(PYR.live && PYR.live.session && PYR.live.session.race);

  /**
   * Le Compteur rejoint une partie d'un jeu Virtual Ride (il ne l'organise pas) : le parcours de la partie remplace celui du compteur, on fait la sortie
   * pour de vrai, et la position donnée par le GPS (le cycliste « sur la vraie route »), la puissance du capteur et la vitesse sont envoyées aux autres joueurs.
   * live.js appelle armLive à chaque heure de départ donnée, leaveLive quand on quitte la partie.
   */
  PYR.liveHost = {
    joinOnly: true,
    armLive(local) {
      const first = !run.live;
      run.live = Object.assign(run.live || { trace: { s: [], P: [] }, last: 0, done: false }, { startAt: local });
      if (run.mode !== 'prep') return;
      if (first) {
        run.plan = null; run.base = null; run.segPlan = null;
        loadStoredPlan();
        D.toast(trad('Partie rejointe : le parcours de la partie est chargé. Calcule ton plan puis démarre ta sortie à l\'heure du départ.'), undefined, 7000);
      }
      renderPrep();
      if ((!run.plan || PYR.planLink.isStale()) && !run.busy && store.profile) computePlan();
    },
    leaveLive() {
      run.live = null;
      if (V.liveBar) V.liveBar.hidden = true;
      if (run.mode === 'prep') renderPrep();
    },
  };

  /** Chaque demi-seconde de la sortie : la position, la vitesse et la puissance partent vers les autres joueurs ; chaque seconde de course est gardée pour l'arrivée. */
  function liveTick(sess, g) {
    const L = run.live;
    if (!L || !g || !PYR.live.inRace()) return;
    const now = Date.now(), raceT = (now - L.startAt) / 1000, tr = L.trace;
    const k = Math.floor(raceT);
    if (k >= 0) {
      if (!tr.s.length) for (let i = 0; i < k; i++) { tr.s.push(0); tr.P.push(0); }     // avant le départ de la sortie : au départ, sans puissance
      while (tr.s.length <= k) { tr.s.push(g.s); tr.P.push(Math.round(g.p3)); }
    }
    if (now - L.last >= 500) {
      L.last = now;
      PYR.live.sendState({ t: raceT, s: g.s, v: Math.max(0, g.v), P: Math.round(g.p3), w: U.clamp(g.wbalFrac, 0, 1), tac: 'manual', k: PYR.presence.CODE.road });
    }
    renderLiveBar(g);
  }

  /** Où je suis dans la partie : mon rang, et le joueur juste devant et juste derrière avec l'écart en mètres. */
  function renderLiveBar(g) {
    const opp = PYR.live.opponents().filter((o) => !o.finished || o.s > 0);
    if (!opp.length) { V.liveBar.hidden = true; return; }
    const ahead = opp.filter((o) => o.s > g.s).sort((a, b) => a.s - b.s)[0], behind = opp.filter((o) => o.s <= g.s).sort((a, b) => b.s - a.s)[0];
    const rank = 1 + opp.filter((o) => o.s > g.s).length;
    const txt = trad`Course · ${PYR.classifView.ordinal(rank)} sur ${opp.length + 1}` + (ahead ? trad` · devant : ${ahead.name} +${distTxt(ahead.s - g.s)}` : '') + (behind ? trad` · derrière : ${behind.name} −${distTxt(g.s - behind.s)}` : '');
    V.liveBar.hidden = false;
    setTxt(V.liveBar, txt);
  }

  /** Arrivée de la sortie sur le parcours de la partie : le temps et la trace sont envoyés (classement final de tous les joueurs). */
  function liveFinish(sess) {
    const L = run.live;
    if (!L || L.done || !PYR.live.inRace() || sess.s < sess.course.length - 25) return;
    L.done = true;
    const t = Math.max(1, Math.round((Date.now() - L.startAt) / 1000)), tr = L.trace;
    while (tr.s.length <= t) { tr.s.push(sess.course.length); tr.P.push(0); }
    PYR.live.finish({ time: t, s: tr.s.slice(0, t + 1), P: tr.P.slice(0, t + 1) });
  }

  /* ---------- parcours en intégralité et profil, avant le départ ---------- */
  const CP_TEXT = (c) => (c.type === 'sprint' ? 'S' : c.cat === 'hc' ? 'HC' : String(c.cat));

  /** Sprints et côtes classées du parcours (sans l'arrivée). */
  function prepCps() {
    const cps = mixCps();
    return cps ? cps.filter((c) => c.type === 'sprint' || c.type === 'kom') : [];
  }

  /** Carte annexe (sans lien avec celle de la page Parcours) : tout le tracé, départ, arrivée, sprints et côtes. Aucune interaction, pour ne pas gêner le défilement. */
  function renderPrepMap() {
    const p = store.profile;
    V.mapCard.hidden = !p;
    if (!p) return;
    const spec = PYR.map.baseSpecs.find((b) => b.id === baseMapId()) || PYR.map.baseSpecs[0];
    if (!run.pmap) {
      run.pmap = L.map(V.pmapBox, { zoomControl: false, dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false, keyboard: false, tap: false, zoomSnap: 0.25 });
      run.pmapLayers = L.layerGroup().addTo(run.pmap);
      run.pmapSig = '';
    }
    if (run.pmapBase !== spec.id) {
      if (run.pmapTiles) run.pmap.removeLayer(run.pmapTiles);
      run.pmapTiles = L.tileLayer(spec.url, { maxZoom: spec.maxZoom, subdomains: spec.subdomains || 'abc', attribution: spec.attribution, crossOrigin: true }).addTo(run.pmap);
      run.pmapBase = spec.id;
    }
    const cps = prepCps();
    const sig = [Math.round(p.length), p.n, p.lat[0].toFixed(4), p.lng[p.n - 1].toFixed(4), cps.map((c) => c.type + Math.round(c.s)).join(',')].join('|');
    const map = run.pmap;
    map.invalidateSize({ animate: false });
    if (sig === run.pmapSig && run.pmapW === V.pmapBox.clientWidth) return;
    run.pmapSig = sig; run.pmapW = V.pmapBox.clientWidth;
    const g = run.pmapLayers;
    g.clearLayers();
    const pts = [], stride = Math.max(1, Math.floor(p.n / 600));
    for (let i = 0; i < p.n; i += stride) pts.push([p.lat[i], p.lng[i]]);
    pts.push([p.lat[p.n - 1], p.lng[p.n - 1]]);
    g.addLayer(L.polyline(pts, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }));
    g.addLayer(L.polyline(pts, { color: '#2a78d6', weight: 4.5, opacity: 1, interactive: false }));
    const icon = (cls, txt, size) => L.divIcon({ className: '', html: `<div class="${cls}">${txt}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    g.addLayer(L.marker(pts[0], { icon: icon('wp-icon wp-start', 'D', 24), interactive: false, keyboard: false, zIndexOffset: 500 }));
    g.addLayer(L.marker(pts[pts.length - 1], { icon: icon('wp-icon wp-end', 'A', 24), interactive: false, keyboard: false, zIndexOffset: 500 }));
    for (const c of cps) {
      const ll = PYR.map.latLngAt(c.s);
      if (ll) g.addLayer(L.marker(ll, { icon: icon('cp-icon ' + c.type, CP_TEXT(c), 24), interactive: false, keyboard: false, zIndexOffset: 600 }));
    }
    map.fitBounds(L.latLngBounds(pts), { padding: [26, 26], animate: false });
  }

  function renderPrepProfile() {
    const p = store.profile;
    V.pprofCard.hidden = !p;
    if (!p) return;
    const cps = prepCps();
    V.pprofAuto.parentNode.hidden = cps.length > 0;
    drawPrepProfile(cps);
  }

  /** Profil du parcours entier : sommets des côtes classées (zone rouge sous la courbe et pastille de catégorie) et sprints (trait vert et « S »). */
  function drawPrepProfile(cps) {
    const cv = V.pprof, p = store.profile;
    if (!p || !cv.isConnected) return;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, hgt = cv.clientHeight;
    if (!w || !hgt) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    const css = getComputedStyle(document.documentElement), col = (k, d) => css.getPropertyValue(k).trim() || d;
    const ink2 = col('--ink-2', '#555'), border = col('--border', '#ddd'), accent = col('--accent', '#2a78d6');
    const L0 = p.length, left = 40, right = 8, top = 24, bot = hgt - 18, pw = w - left - right;
    const eleAt = (m) => p.ele[U.clamp(Math.round(m / p.step), 0, p.n - 1)];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.n; i++) { const e = p.ele[i]; if (e < lo) lo = e; if (e > hi) hi = e; }
    const pad = Math.max(10, (hi - lo) * 0.1);
    lo = Math.floor((lo - pad) / 10) * 10; hi = Math.ceil((hi + pad) / 10) * 10;
    if (hi - lo < 40) hi = lo + 40;
    const X = (m) => left + m / L0 * pw, Y = (e) => bot - (e - lo) / (hi - lo) * (bot - top);
    const cols = Math.max(40, Math.min(p.n - 1, Math.floor(pw)));
    const curve = () => { for (let i = 0; i <= cols; i++) { const m = L0 * i / cols; if (i) ctx.lineTo(X(m), Y(eleAt(m))); else ctx.moveTo(X(m), Y(eleAt(m))); } };
    // repères : altitude (haut, bas) et kilomètres
    ctx.font = '11px "Sofia Sans", system-ui, sans-serif'; ctx.fillStyle = ink2; ctx.strokeStyle = border; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const e of [hi, lo]) { ctx.beginPath(); ctx.moveTo(left, Y(e) + 0.5); ctx.lineTo(w - right, Y(e) + 0.5); ctx.stroke(); ctx.fillText(Math.round(e) + ' m', left - 4, Math.min(hgt - 20, Math.max(8, Y(e)))); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const km = L0 / 1000, steps = [1, 2, 5, 10, 20, 25, 50, 100], want = Math.max(3, Math.floor(pw / 70));
    const stepKm = steps.find((s) => km / s <= want) || 100;
    for (let k = 0; k * stepKm <= km; k++) ctx.fillText(k * stepKm + (k === 0 ? ' km' : ''), Math.min(w - 12, Math.max(left + 8, X(k * stepKm * 1000))), hgt - 4);
    // surface sous la courbe, puis dénivelé des côtes classées en rouge
    ctx.beginPath(); curve(); ctx.lineTo(X(L0), bot); ctx.lineTo(X(0), bot); ctx.closePath();
    ctx.fillStyle = accent; ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1;
    for (const c of cps) {
      if (c.type !== 'kom') continue;
      const a = Math.max(0, c.start || 0), n = Math.max(8, Math.round((c.s - a) / L0 * cols));
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const m = a + (c.s - a) * i / n; if (i) ctx.lineTo(X(m), Y(eleAt(m))); else ctx.moveTo(X(m), Y(eleAt(m))); }
      ctx.lineTo(X(c.s), bot); ctx.lineTo(X(a), bot); ctx.closePath();
      ctx.fillStyle = '#d62828'; ctx.globalAlpha = 0.38; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.beginPath(); curve(); ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    // sprints et sommets : trait vertical jusqu'à la courbe et pastille au-dessus
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const c of cps) {
      const x = X(c.s), yc = Y(eleAt(c.s)), kom = c.type === 'kom', color = kom ? '#d62828' : '#1d9a4a', by = Math.max(11, yc - 15);
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, yc); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, by, 9, 0, Math.PI * 2); ctx.fillStyle = kom ? '#fff' : color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = kom ? color : '#fff'; ctx.stroke();
      ctx.fillStyle = kom ? color : '#fff'; ctx.font = '700 10px "Sofia Sans", system-ui, sans-serif'; ctx.fillText(CP_TEXT(c), x, by + 0.5);
    }
  }

  /* ---------- défi contre des coureurs virtuels : réglages ---------- */
  const LEVEL_TXT = { weaker: trad('plus faible que toi'), equal: trad('de ton niveau'), stronger: trad('plus forts que toi'), mixed: trad('de niveaux variés'), worldtour: trad('du World Tour'), 'worldtour-top': trad('stars du World Tour'), 'worldtour-teams': trad('du World Tour, en équipes') };

  /** Points de passage du défi : ceux de la page Parcours (sprints, côtes classées) et l'arrivée. */
  function mixCps() {
    const p = store.profile;
    return p ? PYR.classif.fromList(store.state.checkpoints, p) : null;
  }

  const botCount = () => Math.max(0, Math.min(PYR.race.MAX_BOTS, Math.floor(Number(store.state.game.bots) || 0)));

  function renderMixPrep() {
    const on = !!cfg().mixed, g = store.state.game;
    V.mixSum.hidden = V.mixWarn.hidden = !on;
    V.mixAuto.parentNode.hidden = !on;
    if (!on) return;
    const n = botCount(), cps = mixCps(), txt = cps ? PYR.classifView.cpsText(cps) : '';
    setTxt(V.mixSum, trad`${n} coureur${n > 1 ? 's' : ''} virtuel${n > 1 ? 's' : ''}, ${LEVEL_TXT[g.botLevel] || LEVEL_TXT.equal} (réglages du mode jeu)${txt ? ' · ' + txt : ''}.`);
    const warn = !n ? trad('Aucun coureur virtuel : règle leur nombre dans le mode jeu.') : cps && !PYR.classif.active(cps) ? trad('Pas de sprint ni de côte classée sur ce parcours : seule l\'arrivée compte.') : '';
    V.mixWarn.hidden = !warn;
    setTxt(V.mixWarn, warn);
    V.mixAuto.hidden = !(cps && !PYR.classif.active(cps));
  }

  /** Place des sprints et des côtes classées sur le parcours (comme la page Parcours) quand il n'y en a pas. */
  function autoCheckpoints() {
    const p = store.profile;
    if (!p) return;
    const found = PYR.classif.toItems(PYR.classif.build(p, { sprints: 2, kom: true }));
    if (!found.length) { D.toast(trad('Aucun sprint ni côte classée possible sur ce parcours.'), 'error'); return; }
    store.state.checkpoints = found;
    store.state.checkpoints.sort((a, b) => a.km - b.km);
    store.emit('checkpoints');
    store.save();
    D.toast(trad`${PYR.classifView.cpsText(PYR.classif.fromList(found, p))} placé(s).`);
    renderPrep();
  }

  const BLE_STATE = { on: trad('connecté'), connecting: trad('connexion…'), reconnecting: trad('reconnexion…'), lost: trad('perdu'), off: trad('non connecté') };

  /**
   * Panneau des capteurs (GPS, puissance, cardio) : lignes à placer dans la page de démarrage et dans le menu de la sortie. Tous les
   * panneaux ouverts sont tenus à jour par renderSensors. on.alpha(α) : appelée quand on change la part de l'altitude mesurée ; on.avg(n) :
   * quand on change la durée de la moyenne de la puissance affichée.
   * Renvoie { gps, pwr: [lignes], avg (puissance affichée), alt (réglage de l'estimation, masqué quand un capteur de puissance est connecté),
   * hr: [lignes], refresh }.
   */
  function sensorPanel(on) {
    on = on || {};
    const avg = rowEl(trad('Puissance affichée'), sliderEl(cfg().powerAvg, 1, 60, 1, (v) => (v === 1 ? trad('instantanée') : trad`moy. ${v} s`), {
      input: (v) => { if (on.avg) on.avg(v); },
      change: (v) => { store.set('ride.cfg.powerAvg', v); if (on.avg) on.avg(v); },
    }));
    avg.title = trad('Valeur de la vignette Puissance du bandeau : de la puissance instantanée (1 s) à la moyenne sur 60 s.');
    const gpsBtn = h('button', { class: 'btn', type: 'button', onclick: () => toggleGps() }, trad('Activer le GPS'));
    const gpsSt = h('span', { class: 'rd-st' });
    const pwrBtn = h('button', { class: 'btn', type: 'button', onclick: () => connectPower('service') }, trad('Connecter'));
    const pwrAny = h('button', { class: 'btn ghost', type: 'button', onclick: () => connectPower('any') }, trad('Autre appareil…'));
    const pwrRec = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => reconnectKnown('power') }, trad('Reconnecter'));
    const pwrSt = h('div', { class: 'rd-st rd-live-st' });
    const hrBtn = h('button', { class: 'btn', type: 'button', onclick: () => connectHr('service') }, trad('Connecter'));
    const hrRec = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => reconnectKnown('hr') }, trad('Reconnecter'));
    const hrSt = h('div', { class: 'rd-st rd-live-st' });
    const alt = h('div', { class: 'rd-alt' },
      rowEl(trad('Sans capteur : part de l\'altitude mesurée'), h('span', { class: 'rd-inline' }, numEl(Math.round(cfg().altAlpha * 100), 0, 100, 10, (v) => {
        store.set('ride.cfg.altAlpha', v / 100);
        if (on.alpha) on.alpha(v / 100);
      }), trad(' %'))),
      h('p', { class: 'rd-note' }, trad('Sans capteur, la puissance est estimée d\'après la vitesse, la météo et la pente. Cette part de la dénivelée vient des altitudes mesurées par le GPS (bruitées), le reste de l\'altitude corrigée du parcours. 0 % : le parcours seul.')));
    const P = {
      gps: rowEl('GPS', gpsBtn, gpsSt),
      pwr: [rowEl(trad('Puissance'), pwrRec, pwrBtn, pwrAny), pwrSt],
      avg, alt,
      hr: [rowEl(trad('Cardio (facultatif)'), hrRec, hrBtn), hrSt],
      refresh() {
        gpsBtn.textContent = run.gpsOn ? trad('Couper') : trad('Activer le GPS');
        let g = run.gpsErr ? run.gpsErr : run.gpsOn ? trad('recherche du signal…') : trad('inactif');
        if (run.lastFix && run.gpsOn) {
          g = `±${Math.round(run.lastFix.acc)} m`;
          const near = nearStart(run.lastFix);
          if (run.mode === 'prep' && near !== null) g += near < 200 ? trad(' · au départ') : trad` · à ${km(near)} km du départ`;
        }
        setTxt(gpsSt, g);
        const Pw = Sx.power, H = Sx.hr, now = Date.now();
        alt.hidden = Pw.state === 'on';
        pwrBtn.textContent = Pw.state === 'on' ? trad('Déconnecter') : trad('Connecter');
        pwrAny.hidden = Pw.state === 'on' || !Pw.supported;
        pwrBtn.hidden = !Pw.supported;
        pwrRec.hidden = !(Pw.canReconnect && Pw.state === 'off');
        if (Pw.known) pwrRec.textContent = trad('Reconnecter ') + (Pw.known.name || '');
        let t = Pw.supported ? BLE_STATE[Pw.state] : trad('non disponible');
        if (Pw.state === 'on') {
          t = `${Pw.name || trad('connecté')} · ${Pw.profile ? Pw.profile.replace(/^un /, '') : ''}`;
          const l = Pw.last;
          if (!l) t += trad(' · en attente de mesure (pédale quelques tours)');
          else {
            const age = (now - l.ts) / 1000, v = l.v;
            t += Number.isFinite(v.w) ? ` · ${Math.round(v.w)} W` : trad(' · pas de puissance dans ce profil');
            if (Number.isFinite(v.cad) && v.cad > 0) t += trad` · ${Math.round(v.cad)} tr/min`;
            t += age > 4 ? trad` · silencieux depuis ${Math.round(age)} s` : '';
          }
        } else if (Pw.error) t += ' · ' + Pw.error;
        setTxt(pwrSt, t);
        hrBtn.textContent = H.state === 'on' ? trad('Déconnecter') : trad('Connecter');
        hrBtn.hidden = !H.supported;
        hrRec.hidden = !(H.canReconnect && H.state === 'off');
        if (H.known) hrRec.textContent = trad('Reconnecter ') + (H.known.name || '');
        let th = H.supported ? BLE_STATE[H.state] : trad('non disponible');
        if (H.state === 'on') th = `${H.name || trad('connecté')}${H.last && H.last.v && H.last.v.hr ? ' · ' + Math.round(H.last.v.hr) + ' bpm' : ''}`;
        else if (H.error) th += ' · ' + H.error;
        setTxt(hrSt, th);
      },
    };
    run.panels.add(P);
    P.refresh();
    return P;
  }

  /** Remet à jour tous les panneaux de capteurs ouverts (page de démarrage, menu de la sortie). */
  function renderSensors() {
    for (const P of run.panels) {
      if (!P.keep && !P.gps.isConnected) { run.panels.delete(P); continue; }
      P.refresh();
    }
  }
  /** Un capteur a changé : la page de démarrage se redessine, sinon seuls les panneaux de capteurs. */
  const sensorsChanged = () => { if (run.mode === 'prep') renderPrep(); else renderSensors(); };

  function renderSegTable(plan) {
    if (run.segPlan === plan) return;
    run.segPlan = plan;
    let course = null;
    try { course = (run.base || (run.base = buildBase())).course; } catch (e) { /* pas de parcours */ }
    D.clear(V.segTable);
    V.segTable.append(h('thead', null, h('tr', null, ...['N°', 'Km', trad('Puissance'), trad('Pente'), trad('Durée')].map((x) => h('th', null, x)))));
    const body = h('tbody');
    R.segments(plan, course).forEach((g, i) => body.append(h('tr', null, h('td', null, i + 1), h('td', null, `${km(g.a)} → ${km(g.b)}`),
      h('td', null, `${Math.round(g.P / 5) * 5} W`), h('td', null, trad`${U.fmt(g.grade * 100, 1)} %`), h('td', null, hmm(g.t1 - g.t0)))));
    V.segTable.append(body);
  }

  /** Distance (m) entre la position et le départ du parcours (null sans parcours). */
  function nearStart(fix) {
    const p = store.profile;
    if (!p) return null;
    return U.haversine(fix.lat, fix.lng, p.lat[0], p.lng[0]);
  }

  /** Plan d'alimentation d'après le plan de puissance et le matériel. */
  function nutritionFor(plan) {
    const st = store.state, rider = st.rider;
    const base = run.base;
    const cp = base ? base.athlete.cp : (Number(rider.cp) || Number(rider.ftp) || 250);
    const ftp = base ? base.athlete.ftp : (Number(rider.ftp) || 250);
    return Nu.planNutrition({
      P: plan.P, dur: plan.tFinish - plan.t0, mass: Number(rider.weight) || 72, cp, ftp,
      tempC: Number(st.env.temperature), gut: Number(rider.gut) || 0, kit: st.ride.kit,
    });
  }

  function renderNutrition() {
    if (!V.nutSum) return;
    const key = run.plan ? `${run.plan.tFinish}|${run.plan.n}|${JSON.stringify(store.state.ride.kit)}|${store.state.rider.weight}|${store.state.rider.gut}` : '';
    if (key === run.nutKey && V.nutSum.firstChild) return;
    run.nutKey = key;
    D.clear(V.nutSum); D.clear(V.nutList);
    if (!run.plan) { V.nutSum.append(h('p', { class: 'rd-note' }, trad('Le plan d\'alimentation apparaît dès qu\'il y a un plan de puissance.'))); return; }
    const nut = nutritionFor(run.plan);
    run.nutPreview = nut;
    const L = (x, d = 1) => U.fmt(x, d);
    V.nutSum.append(
      h('p', { class: 'rd-line' }, nut.mode === 'none' ? trad('Sortie courte : de l\'eau suffit, pas de glucides à prévoir.')
        : trad`Visé : ${nut.carbsPerH} g de glucides par heure · ${L(nut.fluidPerH)} L de boisson par heure`),
      h('p', { class: 'rd-line' }, trad`À prendre : ${nut.need.gels} gel${nut.need.gels > 1 ? 's' : ''}, ${nut.need.bars} barre${nut.need.bars > 1 ? 's' : ''}, ${L(nut.need.liters)} L en gorgées de rappel. `
        + trad`Emporté : ${nut.have.gels} gel${nut.have.gels > 1 ? 's' : ''}, ${nut.have.bars} barre${nut.have.bars > 1 ? 's' : ''}, ${L(nut.have.liters)} L.`),
      h('p', { class: 'rd-line' }, trad`Prévision avec ce plan : glycogène au plus bas à ${Math.round(nut.sim.minG * 100)} %, perte d'eau de ${L(nut.sim.lossPct)} % du poids à l'arrivée.`));
    for (const w of nut.warnings) V.nutSum.append(h('p', { class: 'rd-warn' }, w));
    const names = { gel: 'gel', gelglu: trad('gel glucose'), gelplus: trad('gel haute dose'), bar: trad('barre'), barmini: trad('mini-barre'), drink: trad('boire') };
    for (const e of nut.events) V.nutList.append(h('li', null, `${hmm(e.t)} · ${e.type === 'drink' ? trad('boire une gorgée') : trad('manger : ') + (names[e.kind] || e.kind)}`));
  }

  /* ======================================================================
   * Capteurs
   * ====================================================================== */
  function onFix(f) {
    run.lastFix = f;
    run.fix.push(f);
    const lim = Date.now() - KEEP_MS;
    while (run.fix.length && run.fix[0].ts < lim) run.fix.shift();
    run.gpsErr = '';
    if (run.mode === 'prep' && !run.renderSoon) { run.renderSoon = setTimeout(() => { run.renderSoon = 0; renderPrep(); }, 1000); }
  }

  function toggleGps() {
    if (run.gpsOn) { Sx.gps.stop(); run.gpsOn = false; run.lastFix = null; sensorsChanged(); return; }
    Sx.alerts.unlock();
    run.gpsOn = Sx.gps.start(onFix, (e) => {
      run.gpsErr = e.code === 1 ? trad('autorisation refusée') : e.message || trad('signal perdu');
      if (e.code === 1) run.gpsOn = false;
      sensorsChanged();
    });
    sensorsChanged();
  }

  /** Mesures du capteur de puissance : puissance (si le profil en donne), cadence, et fréquence cardiaque d'un home-trainer. */
  const onPower = (v, ts) => {
    if (Number.isFinite(v.w)) { run.power.push({ ts, w: v.w }); trim(run.power); }
    if (Number.isFinite(v.cad)) { run.cads.push({ ts, w: v.cad }); trim(run.cads); }
    if (Number.isFinite(v.hr) && v.hr > 0 && Sx.hr.state !== 'on') { run.hrs.push({ ts, w: v.hr }); trim(run.hrs); }
  };
  const onPowerState = (s) => { run.powerOn = s === 'on'; sensorsChanged(); };
  const onHr = (v, ts) => { if (Number.isFinite(v.hr) && v.hr > 0) { run.hrs.push({ ts, w: v.hr }); trim(run.hrs); } };
  const onHrState = (s) => { run.hrOn = s === 'on'; sensorsChanged(); };

  async function connectPower(mode) {
    if (Sx.power.state === 'on') { Sx.power.disconnect(); run.powerOn = false; sensorsChanged(); return; }
    try { await Sx.power.connect(mode, onPower, onPowerState); } catch (e) { if (e.name !== 'NotFoundError') D.toast(trad('Capteur de puissance : ') + e.message, 'error'); }
    sensorsChanged();
  }

  async function connectHr(mode) {
    if (Sx.hr.state === 'on') { Sx.hr.disconnect(); run.hrOn = false; sensorsChanged(); return; }
    try { await Sx.hr.connect(mode, onHr, onHrState); } catch (e) { if (e.name !== 'NotFoundError') D.toast(trad('Ceinture cardio : ') + e.message, 'error'); }
    sensorsChanged();
  }

  /** Reconnexion à l'appareil déjà autorisé, sans liste de choix (après un rechargement de la page, ou à l'ouverture du compteur). */
  async function reconnectKnown(kind) {
    const dev = kind === 'power' ? Sx.power : Sx.hr;
    try { await (kind === 'power' ? dev.reconnect(onPower, onPowerState) : dev.reconnect(onHr, onHrState)); }
    catch (e) { D.toast((kind === 'power' ? trad('Capteur de puissance : ') : trad('Ceinture cardio : ')) + e.message, 'error'); }
    sensorsChanged();
  }

  function trim(list) { const lim = Date.now() - KEEP_MS; while (list.length && list[0].ts < lim) list.shift(); }
  const meanIn = (list, a, b) => { let s = 0, n = 0; for (const x of list) if (x.ts >= a && x.ts < b) { s += x.w; n++; } return n ? s / n : undefined; };
  const lastIn = (list, a, b) => { let r = null; for (const x of list) if (x.ts >= a && x.ts < b) r = x; return r; };

  /* ======================================================================
   * Sortie en cours
   * ====================================================================== */
  function alertsOn() { return run.mode === 'live' && !run.paused; }

  function notify(kind, text, urgent) {
    const c = cfg(), now = Date.now();
    if (!alertsOn()) return;
    if (!urgent && now - run.al.last < 4000) return;
    run.al.last = now;
    const pat = Sx.alerts.PATTERNS[kind] || Sx.alerts.PATTERNS.info;
    if (c.sound) Sx.alerts.tones(pat.tones);
    if (c.vibrate) Sx.alerts.vibrate(pat.vib);
    if (c.voice && text) Sx.alerts.speak(text);
    if (text) setBanner(text, kind);
  }

  let bannerTimer = 0;
  function setBanner(text, kind) {
    if (!V.banner) return;
    V.banner.textContent = text;
    V.banner.dataset.kind = kind || 'info';
    V.banner.hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { V.banner.hidden = true; }, 6000);
  }

  /* ---------- mode démo : rejouer une sortie enregistrée ---------- */

  /** Texte de l'état : fichier chargé, durée, puissance, part du parcours couverte. */
  function renderReplay() {
    const info = run.replayInfo;
    V.replayClear.hidden = !run.replayAct;
    V.biasRow.hidden = !!run.replayAct;
    setTxt(V.replaySt, !run.replayAct
      ? trad('Sans fichier, un cycliste simulé suit la consigne. Avec un fichier GPX, TCX ou FIT d\'une sortie faite sur ce même parcours, ses positions, sa vitesse, sa puissance et son cœur sont rejoués à la place.')
      : `${run.replayName}${info ? trad` : ${U.fmtClock(info.duration)} sur le parcours, ${info.hasPower ? trad`puissance moyenne ${U.fmt(info.avgPower, 0)} W` : trad('sans puissance (elle sera estimée)')}${info.hasHr ? trad(', cœur') : ''}${info.hasCad ? ', cadence' : ''}.` : trad(' (sera vérifiée au départ).')}`);
  }

  async function onReplayFile(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let act, info = null;
    try {
      act = PYR.replay.load(await f.arrayBuffer());
      let base = null;
      try { base = buildBase(); } catch (err) { /* pas de parcours ou de plan : la vérification aura lieu au départ */ }
      if (base) info = PYR.replay.create({ activity: act, course: base.course }).info;
    } catch (err) {
      D.toast(trad('Sortie refusée : ') + err.message, 'error');
      return;
    }
    run.replayAct = act; run.replayName = f.name; run.replayInfo = info;
    renderReplay();
    renderPrep();
  }

  async function startLive() {
    if (run.mode !== 'prep' || !run.plan) return;
    Sx.alerts.unlock();
    const demo = V.demoChk.querySelector('input').checked;
    const startMs = Date.now();
    let base;
    try { base = sessionBase(startMs); } catch (e) { D.toast(e.message, 'error'); return; }
    const st = store.state, rider = st.rider;
    let demoRider = null;
    if (demo) {
      try {
        demoRider = run.replayAct ? PYR.replay.create({ activity: run.replayAct, course: base.course })
          : R.createDemo({ course: base.course, setup: base.setup, athlete: sessionAthlete(base), seed: startMs % 9973, bias: st.ride.demo.bias / 100 });
      } catch (e) { D.toast(e.message, 'error'); return; }
    }
    run.base = base;
    clearSaved();
    const sess = R.createSession({
      course: base.course, setup: base.setup, athlete: sessionAthlete(base), mass: Number(rider.weight) || 72, kit: st.ride.kit, gut: Number(rider.gut) || 0,
      tempC: Number(st.env.temperature), startMs, cfg: st.ride.cfg, physio: physioCard(base),
    });
    sess.setPlan(run.plan, trad('plan initial'));
    run.sess = sess;
    run.nut = nutritionFor(run.plan);
    run.coach = Nu.createCoach(run.nut);
    run.demo = demoRider;
    run.demoSpeed = st.ride.demo.speed;
    run.demoWall = startMs;
    run.power.length = 0; run.hrs.length = 0; run.cads.length = 0;
    run.mix = cfg().mixed && store.profile ? createMix(base, (Math.random() * 4294967296) >>> 0) : null;
    if (run.mix && !run.mix.n) run.mix = null;                   // aucun coureur virtuel : pas de défi
    run.fc0 = null;
    enterLive();
  }

  /** Défi contre des coureurs virtuels : réglages du mode jeu (nombre, niveau), points de passage de la page Parcours, graine tirée au départ. */
  function mixOptions(base, n) {
    const st = store.state;
    return { course: base.course, gustSeed: base.seed, rider: st.rider, bike: st.bike, colors: PYR.race.palette(PYR.challenges.COLORS, n) };
  }
  function createMix(base, seed) {
    const st = store.state, n = Math.max(0, Math.min(PYR.race.MAX_BOTS, Math.floor(Number(st.game.bots) || 0)));
    // niveau « égal » étalonné sur le temps du plan du cycliste (ce qu'il peut faire de mieux) : « de ton niveau » est alors vrai
    const target = run.plan ? run.plan.tFinish - run.plan.t0 : 0;
    return PYR.rideMixed.create(Object.assign(mixOptions(base, n), { cps: mixCps(), rules: {}, seed, n, level: st.game.botLevel, targetTime: target }));
  }

  /* ---------- défi contre des coureurs virtuels : pendant la sortie ---------- */
  const MIX_BUDGET_MS = 6;                     // ms de calcul des coureurs virtuels par tour d'horloge
  const ME_COLOR = '#eb6834';

  /** Un tour d'horloge du défi : départ, coureurs virtuels, passages aux sprints et aux sommets (annonces). */
  function mixTick(sess) {
    const m = run.mix;
    if (!m) return;
    const Cl = PYR.classif, CV = PYR.classifView;
    for (const e of PYR.rideMixed.update(m, sess, MIX_BUDGET_MS)) {
      const gap = e.gap > 0.05 ? ` (${CV.gapText(e.gap)})` : e.gap < -0.05 ? trad` (${U.fmt(-e.gap, 0)} s d'avance)` : '';
      notify('info', trad`${Cl.shortLabel(e.point, m.cps)} : ${CV.ordinal(e.rank)}${gap}${e.pts ? ' · ' + CV.pts(e.pts) : ''}`, true);
    }
  }

  const gapTxt = (s) => (s < 60 ? `${Math.round(s)} s` : hmm(s));
  const distTxt = (m) => (Math.abs(m) < 1000 ? `${Math.round(Math.abs(m) / 10) * 10} m` : `${U.fmt(Math.abs(m) / 1000, 1)} km`);

  /** Lignes du classement affichées : les premiers, et ceux qui entourent le cycliste (gros peloton). */
  function mixRows(rows) {
    if (rows.length <= 9) return rows;
    const i = rows.findIndex((r) => r.me), keep = new Set([0, 1, rows.length - 1]);
    for (let k = i - 3; k <= i + 3; k++) if (k >= 0 && k < rows.length) keep.add(k);
    return rows.filter((r, k) => keep.has(k));
  }

  /** Carte de classement, pastille de place du bandeau et classements annexes (4 fois par seconde au plus). */
  function renderMix() {
    const m = run.mix, sess = run.sess;
    V.mix.hidden = V.chRank.hidden = !m;
    if (!m) return;
    const Mx = PYR.rideMixed, CV = PYR.classifView, started = m.t0 !== null;
    const rows = Mx.board(m, sess, sess.t), me = rows.find((r) => r.me);
    const act = PYR.classif.active(m.cps), hasKom = m.cps.some((c) => c.type === 'kom');
    setTxt(V.chRank, started ? `${CV.ordinal(me.rank)}/${rows.length}` : trad('départ'));
    setTxt(V.mixHead, started ? trad`Tu es ${CV.ordinal(me.rank)} sur ${rows.length}` : trad('Les coureurs partent quand tu franchis la ligne de départ'));
    V.mixTabs.hidden = !act;
    V.mixTabBtn.kom.hidden = !hasKom;
    if (!act && run.mixTab !== 'course') run.mixTab = 'course';
    for (const k of ['course', 'points', 'kom']) V.mixTabBtn[k].setAttribute('aria-pressed', String(run.mixTab === k));
    if (run.mixTab === 'course') {
      const shown = mixRows(rows);
      const sig = 'c|' + shown.map((r) => `${r.id}:${r.rank}:${started ? Math.round(r.dt) : 0}:${Math.round(r.dm / 10)}`).join('|');
      if (run.mixSig === sig) return;
      run.mixSig = sig;
      D.clear(V.mixBody);
      const tb = h('tbody');
      for (const r of shown) {
        const rel = r.me || !started ? null : r.dt > 0 ? 'ahead' : 'behind';
        tb.appendChild(h('tr', { class: r.me ? 'me' : '' },
          h('td', null, String(r.rank)),
          h('td', null, h('span', { class: 'dot', style: { background: r.color || ME_COLOR } }), r.name),
          h('td', { class: 'g ' + (rel || '') }, rel ? `${rel === 'ahead' ? '▲' : '▼'} ${gapTxt(Math.abs(r.dt))}` : ''),
          h('td', { class: 'd' }, rel ? distTxt(r.dm) : '')));
      }
      V.mixBody.appendChild(h('table', { class: 'rd-mix-table' }, tb));
    } else {
      const key = `${run.mixTab}|${sess.t}|${m.splits.filter((x) => x !== null).length}`;
      if (run.mixSig === key) return;
      run.mixSig = key;
      const sd = Mx.standings(m, sess), nm = Mx.names(m), name = (id) => (nm.get(id) ? nm.get(id).name : id);
      D.clear(V.mixBody);
      V.mixBody.appendChild(CV.table(run.mixTab === 'kom' ? sd.kom : sd.points, name, 'me', run.mixTab === 'kom' ? 'kom' : 'green'));
    }
  }

  function enterLive() {
    run.mode = 'live'; run.paused = false; run.replanning = false;
    run.al = { seg: -1, over: null, under: null, last: 0, eat: null, drink: null, wbal: false, gps: false, pwr: false };
    run.profPts = null;
    run.wxBusy = false; run.wxNextT = run.sess.t + cfg().weatherMin * 60;      // prochaine mise à jour de la météo (instant de la sortie, s)
    run.stats = null; buildUpCum();
    run.fc = null; run.fcJob = null; run.fcMarks = null; run.fcT = -1e9; run.fcDirty = false;
    setMode('live');
    run.view = -1; run.dotSig = ''; run.headH = 0;
    setView(Math.max(0, viewList().indexOf(cfg().view)), true);        // la dernière vue regardée
    Sx.wake.request();
    if (!run.demo && !run.gpsOn) toggleGps();
    clearInterval(run.timer);
    run.timer = setInterval(tick, 250);
    tick();
  }

  /** Les mesures de la seconde k de la sortie (réelles ou simulées). */
  function inputsFor(sess, k) {
    if (run.demo && run.demo.replay) {
      const out = run.demo.step();
      const estimate = out.power === undefined && out.fix ? sess.estimate(out.fix.speed) : undefined;     // sortie sans puissance : estimée comme sans capteur
      return { power: out.power, hr: out.hr, cad: out.cad, fix: out.fix, estimate, done: out.done };
    }
    if (run.demo) {
      const g = sess.guidance();
      const out = run.demo.step(g ? g.target : 0);
      return { power: out.power, fix: out.fix, hr: undefined, done: out.done };
    }
    const a = sess.startMs + k * 1000, b = a + 1000;
    const f0 = lastIn(run.fix, a, b);
    const f = f0 ? Object.assign({}, f0, { age: (b - f0.ts) / 1000 }) : null;   // le point date d'avant la fin de la seconde
    const power = meanIn(run.power, a, b);
    const hr = meanIn(run.hrs, a, b);
    const cad = meanIn(run.cads, a, b);
    let estimate;
    if (power === undefined && !run.powerOn) estimate = sess.estimate(f && Number.isFinite(f.speed) ? f.speed : undefined);
    return { power, hr, cad, sensorOn: run.powerOn, fix: f, estimate };
  }

  function tick() {
    const sess = run.sess;
    if (!sess || run.mode !== 'live') return;
    const now = Date.now();
    let due;
    if (run.demo) {
      if (run.replanning) run.demoWall += now - (run.lastTick || now);      // le temps simulé attend le recalcul
      due = Math.floor((now - run.demoWall) / 1000 * run.demoSpeed);
    } else due = Math.floor((now - sess.startMs) / 1000);
    run.lastTick = now;
    let guard = 0;
    while (sess.t < due && !sess.finished && guard++ < 900) {
      const inp = inputsFor(sess, sess.t);
      sess.step(inp);
      if (inp.done && !sess.finished) sess.finished = true;
      const rq = sess.takeReplanRequest();
      if (rq && !run.paused) replan(rq.reason);
    }
    weatherTick(sess);
    coachTick();
    forecastTick(sess);
    mixTick(sess);
    const g = sess.guidance();
    if (g) { alertsTick(g); render(g); liveTick(sess, g); }
    if (sess.t - run.lastSave >= SAVE_EVERY) saveSession();
    if (sess.finished) finish();
  }

  /* ---------- mise à jour de la météo pendant la sortie ---------- */
  const WX_RETRY_S = 120;                      // s : nouvel essai après un échec (réseau coupé)

  /** La météo se rafraîchit toutes les cfg.weatherMin minutes, seulement si elle est utilisée par le parcours ; chaque mise à jour recalcule le plan. */
  function weatherTick(sess) {
    const course = run.base && run.base.course;
    if (!course || !course.weather || course.weather.custom || run.wxBusy || run.replanning || run.paused || sess.finished) return;
    if (!(sess.t >= run.wxNextT) || sess.course.length - sess.s < 400) return;     // près de l'arrivée, plus de recalcul
    refreshWeather(sess);
  }

  async function refreshWeather(sess) {
    run.wxBusy = true;
    try {
      const course = run.base.course, We = PYR.weather, startEpoch = Math.floor(sess.startMs / 1000);
      // prévisions aux mêmes points du tracé, autour de l'heure de départ réelle de la sortie
      const res = await PYR.services.fetchWeather(course.weather.stations, We.epochToLocal(startEpoch, course.weather.off));
      if (run.sess !== sess || run.mode !== 'live') return;
      const w = We.normalize(Object.assign({}, res.snapshot, { start: startEpoch }));
      if (!w) throw new Error(trad('prévisions invalides'));
      course.weather = w;                                      // le parcours est partagé avec la séance, le recalcul et les coureurs virtuels
      for (let k = 0; k < w.stations.length && !course.hasGusts; k++) for (let i = 0; i < w.n; i++) if (w.gust[k][i] > w.ws[k][i] + 0.3) { course.hasGusts = true; break; }
      sess.weatherChanged();
      run.wxNextT = sess.t + cfg().weatherMin * 60;
      await replan(trad('météo mise à jour'));
    } catch (e) {
      console.warn('Mise à jour de la météo impossible', e);
      run.wxNextT = sess.t + WX_RETRY_S;
      D.toast(trad('Météo indisponible : nouvel essai dans 2 min.'), 'error');
    } finally {
      run.wxBusy = false;
    }
  }

  /** Recalcul du plan du reste du parcours, depuis l'état réel. */
  async function replan(reason) {
    const sess = run.sess;
    if (!sess || run.replanning || sess.finished) return;
    if (sess.course.length - sess.s < 400) { D.toast(trad('Trop près de l\'arrivée pour recalculer.')); return; }
    run.replanning = true; sess.replanning = true;
    setBanner(trad('Recalcul du plan : ') + reason + '…', 'plan');
    const t0 = Date.now();
    try {
      const wScale = refIsForm(run.base.margin) ? 1 : 1 - run.base.margin;
      const input = sess.replanInput(run.base, wScale);
      const res = await PYR.optimizer.optimize(input);
      if (run.sess !== sess || run.mode !== 'live') return;
      if (!res.ok) { D.toast(trad('Recalcul impossible : ') + res.error, 'error'); return; }
      const before = sess.plan.tFinish;
      sess.setPlan(R.planFromResult(res, run.base.course.length, planRef(input.athlete, run.base.margin, input.start.wbal / wScale)), reason);
      const d = sess.plan.tFinish - before;
      notify('plan', trad`Plan mis à jour : arrivée ${hmm(sess.plan.tFinish)}`, true);
      setBanner(trad`Plan mis à jour (${reason}) : arrivée ${hmm(sess.plan.tFinish)}${Math.abs(d) >= 1 ? ' (' + U.fmtDelta(d) + ')' : ''}`, 'plan');
      run.lastReplanMs = Date.now() - t0;
      run.fcJob = null; run.fcDirty = true;                       // la prévision des réserves suit le nouveau plan
      saveSession();
    } catch (e) {
      console.error(e);
      D.toast(trad('Erreur de recalcul : ') + e.message, 'error');
    } finally {
      run.replanning = false; sess.replanning = false;
    }
  }

  /* ---------- alimentation en cours de sortie ---------- */
  function coachTick() {
    const sess = run.sess;
    if (!sess || !run.coach) return null;
    const g = sess.guidance();
    if (!g) return null;
    const plan = sess.plan, ftp = sess.athlete.ftp;
    const k = Math.max(0, Math.floor(sess.t - plan.t0));
    let easy = false;
    if (plan.P.length) {
      let s = 0, n = 0;
      for (let i = k; i < Math.min(plan.P.length, k + 300); i++) { s += plan.P[i]; n++; }
      easy = n > 0 && s / n < 0.75 * ftp;
    }
    const f = sess.fuel, st = g.fuelStatus;
    run.rem = run.coach.update(sess.t, {
      P3: g.p10, cp: sess.athlete.cp, G: g.energy, lossPct: g.lossPct, remaining: g.remainPlanT, easy, stock: { gels: st.gels, bars: st.bars },
    });
    return run.rem;
  }

  function takeFood(kind) {
    const sess = run.sess;
    if (!sess || !kind) return;
    const label = sess.eat(kind);
    if (label) { run.coach.taken('eat', sess.t); run.al.eat = null; run.fcDirty = true; D.toast(trad('Noté : ') + label); coachTick(); render(sess.guidance()); }
  }
  function takeDrink(idx) {
    const sess = run.sess;
    if (!sess) return;
    const q = sess.drink(idx);
    if (q > 0) { run.coach.taken('drink', sess.t); run.al.drink = null; run.fcDirty = true; D.toast(trad`Noté : ${U.fmt(q * 1000)} mL`); coachTick(); render(sess.guidance()); }
    else D.toast(trad('Plus rien à boire dans ce contenant.'), 'error');
  }

  /* ---------- alertes ---------- */
  function alertsTick(g) {
    if (!alertsOn()) return;
    const A = run.al, c = cfg(), t = g.t;
    // changement de consigne à venir
    if (c.lookahead > 0 && g.next && g.segTimeLeft <= c.lookahead && A.seg !== g.segIndex && g.segTimeLeft > 0.5) {
      A.seg = g.segIndex;
      const to = Math.round(g.next.P / 5) * 5, d = to - g.target;
      if (Math.abs(d) >= 10) notify(d > 0 ? 'up' : 'down', to < 15 ? trad('Roue libre') : `${d > 0 ? trad('Plus fort') : trad('Relâche')}, ${to} watts`);
    }
    // consigne non respectée depuis 10 s (trop fort) ou 15 s (trop faible), puis au plus toutes les 45 s / 60 s
    A.over = g.cue === 'way_over' ? (A.over === null ? t : A.over) : null;
    A.under = g.cue === 'way_under' && g.target >= 80 ? (A.under === null ? t : A.under) : null;
    if (A.over !== null && t - A.over >= 10 && t - (A.tOver === undefined ? -99 : A.tOver) > 45) { A.tOver = t; notify('down', trad('Trop fort, relâche un peu')); }
    if (A.under !== null && t - A.under >= 15 && t - (A.tUnder === undefined ? -99 : A.tUnder) > 60) { A.tUnder = t; notify('up', trad('Plus fort pour tenir le plan')); }
    // W′ presque vide
    if (g.wbalFrac < 0.12 && g.p3 > run.sess.athlete.cp && !A.wbal) { A.wbal = true; notify('warn', trad('Attention, W prime presque vide'), true); }
    if (g.wbalFrac > 0.3) A.wbal = false;
    // capteurs
    if (g.gpsLost && !A.gps) { A.gps = true; notify('warn', trad('Signal GPS perdu'), true); }
    if (!g.gpsLost) A.gps = false;
    if (g.powerLost && !A.pwr && !run.demo) { A.pwr = true; notify('warn', trad('Capteur de puissance perdu'), true); }
    if (!g.powerLost) A.pwr = false;
    // alimentation
    const r = run.rem;
    if (r) {
      for (const [key, lbl, say] of [['eat', trad('Manger'), trad('Pense à manger')], ['drink', trad('Boire'), trad('Pense à boire')]]) {
        const x = r[key];
        if (!x || x.deferred || x.inS > 0) { if (!x || x.inS > 0) A[key] = null; continue; }
        if (A[key] === null || t - A[key] >= 120) { A[key] = t; notify('eat', x.empty ? trad('Plus rien à manger') : say, x.urgent); }
      }
    }
  }

  /* ======================================================================
   * Affichage de la sortie : un en-tête fixe (écart au plan, capteurs, puis vitesse · puissance · FC) et des vues entre lesquelles on
   * balaie l'écran — carte, puissance cible, corps et sortie, classement du défi —, nommées dans une barre d'onglets. Thème sombre.
   * ====================================================================== */
  const VIEWS = [['map', trad('Carte')], ['pow', trad('Puissance')], ['body', trad('Corps')], ['mix', trad('Course')]];
  const viewList = () => VIEWS.filter(([k]) => k !== 'mix' || !!run.mix).map(([k]) => k);
  const viewName = () => viewList()[run.view] || 'map';
  const viewOn = (k) => run.mode === 'live' && viewName() === k;
  const round5 = (p) => Math.round(p / 5) * 5;
  const svgOf = (html) => { const b = document.createElement('span'); b.innerHTML = html; return b.firstChild; };

  const icon = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    retour: icon('M14 5l-7 7 7 7'), menu: icon('M5 12h.01M12 12h.01M19 12h.01'), relief: icon('M2 19 9 7l4 6 3-4 6 10z'),
    gps: icon('M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'), pwr: icon('M13 2 5 14h6l-1 8 8-12h-6z'), hr: icon('M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z'),
    map: icon('M3 6l6-2.5 6 2.5 6-2.5V18l-6 2.5L9 18l-6 2.5zM9 3.5V18M15 6v14.5'), pow: icon('M4 17a8.5 8.5 0 1 1 16 0M12 15l4-5'), body: icon('M3 12h4l2.5-6 4 12 2.5-6h5'), mix: icon('M4 20v-6h5v6M9.5 20V8h5v12M15 20v-8h5v8M3 20h18'),
    eat: icon('M8 3h8l1 3-1 1v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V7L7 6zM8 10h8M8 16h8'), drink: icon('M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z'),
  };

  function buildLive() {
    V.live = h('section', { class: 'rd-live rd-dark', hidden: true });
    V.banner = h('div', { class: 'rd-banner', hidden: true });

    // ---------- en-tête : écart au plan, rappel d'alimentation, capteurs, menu ; puis vitesse, puissance, FC
    V.gapLbl = h('span', { class: 'l' });
    V.gapVal = h('b', { class: 'num' });
    V.gap = h('span', { class: 'rd-gap', 'data-state': 'even' }, V.gapLbl, V.gapVal);
    V.nutPill = h('button', { class: 'rd-nutpill', type: 'button', hidden: true, title: trad('Poches : manger ou boire'), onclick: () => togglePockets() });
    const sensor = (k, name) => { const el = h('span', { class: 'rd-capt' }, svgOf(ICON[k])); el._name = name; return el; };
    V.chGps = sensor('gps', 'GPS'); V.chPwr = sensor('pwr', trad('Puissance')); V.chHr = sensor('hr', trad('Cœur'));
    V.sensBtn = h('button', { class: 'rd-capts', type: 'button', onclick: () => openMenu() }, V.chGps, V.chPwr, V.chHr);
    V.chPlan = h('span', { class: 'rd-chip plan', hidden: true }, trad('Recalcul…'));
    V.chRank = h('span', { class: 'rd-chip rank', hidden: true, title: trad('Ta place parmi les coureurs virtuels') });
    V.menuBtn = h('button', { class: 'rd-icon', type: 'button', 'aria-label': trad('Réglages et actions'), onclick: () => openMenu() }, svgOf(ICON.menu));
    V.status = h('div', { class: 'rd-status' }, V.gap, V.nutPill, h('span', { class: 'rd-chips' }, V.chRank, V.chPlan, V.sensBtn), V.menuBtn);
    // ce qui ne va pas, écrit en toutes lettres : hors du tracé, signal perdu, sortie en pause (toucher : reprendre)
    V.etat = h('button', { class: 'rd-etat', type: 'button', hidden: true, onclick: () => { if (run.paused) togglePause(); else openMenu(); } });
    const tile = (cls, label) => {
      const val = h('div', { class: 'v num' }), sub = h('div', { class: 's' });
      return { el: h('div', { class: 'rd-tile ' + cls }, h('div', { class: 'l' }, label[0], h('i', null, label[1])), val, sub), val, sub };
    };
    V.hSpeed = tile('speed', [trad('Vitesse'), 'km/h']); V.hPow = tile('pow', [trad('Puissance'), 'W']); V.hHr = tile('hr', [trad('Cœur'), 'bpm']);
    V.hud = h('div', { class: 'rd-hud' }, V.hSpeed.el, V.hPow.el, V.hHr.el);
    V.liveBar = h('div', { class: 'rd-livebar', hidden: true });
    V.head = h('header', { class: 'rd-head' }, V.status, V.hud, V.etat, V.liveBar);

    // ---------- vue Carte : l'élément #map de la page y est déplacé le temps de la sortie (attachMap)
    V.mTurnArrow = h('span', { class: 'a' }); V.mTurnTxt = h('span', { class: 't' });
    V.mapTurn = h('div', { class: 'rd-map-turn', hidden: true }, V.mTurnArrow, V.mTurnTxt);
    V.mapNorth = h('div', { class: 'rd-map-north', hidden: true, title: trad('Nord') }, h('span', { class: 'ar' }), h('span', { class: 'n' }, 'N'));
    V.mapAttr = h('div', { class: 'rd-map-attr' });     // l'attribution de Leaflet, quand la carte tourne (la sienne est alors hors de la vue)
    V.mapProf = h('canvas', { class: 'rd-map-prof', hidden: true, onclick: () => { run.profNear = !run.profNear; if (run.sess) drawProfile(run.sess.guidance()); } });
    V.profBtn = h('button', { class: 'rd-mbtn rd-prof-btn', type: 'button', 'aria-label': trad('Profil d\'élévation'), title: trad('Afficher ou masquer le profil d\'élévation'),
      onclick: () => { store.set('ride.cfg.mapProfile', !cfg().mapProfile); if (run.sess) render(run.sess.guidance()); } },
    svgOf(ICON.relief));
    V.segT = h('b', { class: 'num' }); V.segN = h('span');
    V.segLeft = h('div', { class: 'rd-segpill', title: trad('Temps et distance restants sur le tronçon, puis la consigne suivante') }, V.segT, V.segN);
    V.mapBox = h('div', { class: 'rd-map', hidden: true }, V.mapTurn, V.mapNorth, V.mapAttr, V.segLeft, V.profBtn, V.mapProf);
    V.mapView = h('div', { class: 'rd-view map' }, V.mapBox);

    // ---------- vue Puissance : consigne au centre (jauge ou cadran, au choix), fin du tronçon, frise des tronçons à venir
    V.segLine = h('div', { class: 'rd-segline' });
    V.gTgt = h('div', { class: 'rd-tgt num' });
    V.gCur = h('span', { class: 'rd-cur num' });
    V.gZone = h('span', { class: 'rd-zone' });
    V.gBand = h('div', { class: 'band' }); V.gMark = h('div', { class: 'mk' });
    V.gLo = h('span', { class: 'num' }); V.gBandTxt = h('span', { class: 'b num' }); V.gHi = h('span', { class: 'num' });
    V.gaugeBox = h('div', { class: 'rd-gaugebox' },
      h('div', { class: 'rd-tgt-lbl' }, trad('Cible')), V.gTgt, h('div', { class: 'rd-cur-row' }, V.gCur, V.gZone),
      h('div', { class: 'rd-gauge' }, V.gBand, V.gMark),
      h('div', { class: 'rd-gauge-l' }, V.gLo, h('span', null, trad('trop faible')), V.gBandTxt, h('span', null, trad('trop fort')), V.gHi));
    V.dialBox = buildDial();
    V.center = h('div', { class: 'rd-card rd-pw-center', 'data-cue': 'ok', role: 'button', tabindex: '0', title: trad('Toucher : jauge ou cadran'),
      onclick: () => togglePowerView(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePowerView(); } } }, V.gaugeBox, V.dialBox);
    V.cdT = h('div', { class: 'v num' }); V.cdS = h('div', { class: 's' });
    V.nxL = h('div', { class: 'l' }); V.nxP = h('span'); V.nxA = h('span', { class: 'ar' }); V.nxS = h('div', { class: 's' });
    V.nx = h('div', { class: 'c nx' }, V.nxL, h('div', { class: 'v num' }, V.nxP, V.nxA), V.nxS);
    V.cd = h('div', { class: 'rd-cd' }, h('div', { class: 'c' }, h('div', { class: 'l' }, trad('Fin du tronçon')), V.cdT, V.cdS), V.nx);
    V.est = h('div', { class: 'rd-est', hidden: true });
    V.frise = h('canvas', { class: 'rd-frise' });
    V.friseCard = h('div', { class: 'rd-card rd-frise-card' }, h('div', { class: 'rd-lbl0' }, h('span', null, trad('Les 25 prochaines minutes')), h('span', null, trad('tronçons du plan'))), V.frise);
    V.pow = h('div', { class: 'rd-view pow' }, V.segLine, V.center, V.cd, V.est, V.friseCard);

    // ---------- vue Corps et sortie
    const reserve = (name, cls) => {
      const fill = h('div', { class: 'fill' }), tick = h('div', { class: 'tick', hidden: true });
      const val = h('span', { class: 'val' }), sub = h('span', { class: 'sub' });
      const el = h('div', { class: 'rd-res-row ' + (cls || '') }, h('span', { class: 'nm' }, name), h('div', { class: 'track' }, fill, tick), val, sub);
      return { el, fill, tick, val, sub };
    };
    V.rW = reserve('W′', 'big');
    V.cpNow = h('span', { class: 'rd-cpnow', hidden: true });     // modèle physiologique : puissance critique du moment ; son info-bulle détaille l'état du corps
    V.tenable = h('div', { class: 'rd-tenable' });
    V.wCard = h('div', { class: 'rd-card rd-wcard' }, h('div', { class: 'rd-lbl0' }, h('span', null, trad('Réserve anaérobie')), V.cpNow), V.rW.el, V.tenable);
    V.resCv = h('canvas', { class: 'rd-rescv' });
    V.lgG = h('span'); V.lgH = h('span');
    V.resCard = h('div', { class: 'rd-card rd-rescard' },
      h('div', { class: 'rd-lbl0' }, h('span', null, trad('Glycogène et hydratation jusqu\'à l\'arrivée')), h('span', null, '%')), V.resCv,
      h('div', { class: 'rd-legend' }, h('span', { class: 'gly' }, h('i'), V.lgG), h('span', { class: 'hyd' }, h('i'), V.lgH),
        h('span', { class: 'key' }, trad('— roulé · – – prévu · ··· prévu au départ'))));
    V.rT = reserve(trad('Chaleur interne'), 'thin');      // modèle physiologique : température centrale, de 37 à 40 °C
    V.tCard = h('div', { class: 'rd-card rd-tcard', hidden: true }, V.rT.el);
    const stat = (label) => {
      const v = h('div', { class: 'v num' }), s = h('div', { class: 's' });
      return { el: h('div', { class: 'rd-stat' }, h('div', { class: 'l' }, label), v, s), v, s };
    };
    V.sTime = stat(trad('Temps')); V.sDist = stat('Distance'); V.sUp = stat('D+');
    V.sAvg = stat(trad('Moyenne')); V.sNp = stat(trad('Normalisée')); V.sWork = stat(trad('Travail'));
    V.stats = h('div', { class: 'rd-card rd-stats' }, h('div', { class: 'rd-lbl0' }, h('span', null, trad('Sortie en cours'))),
      h('div', { class: 'rd-stat-grid' }, V.sTime.el, V.sDist.el, V.sUp.el, V.sAvg.el, V.sNp.el, V.sWork.el));
    // rappels : manger, boire
    const slot = (ic, name) => {
      const txt = h('span', { class: 'txt' }), btn = h('button', { class: 'btn', type: 'button' }, trad('Pris'));
      const el = h('div', { class: 'rd-nut-item', 'data-state': 'later' }, h('span', { class: 'ic' }, svgOf(ICON[ic])), h('span', { class: 'nm' }, name), txt, btn);
      return { el, txt, btn };
    };
    V.nEat = slot('eat', trad('Manger')); V.nDrink = slot('drink', trad('Boire'));
    V.nEat.btn.addEventListener('click', () => { const r = run.rem && run.rem.eat; takeFood(r && r.kind ? r.kind : defaultFood()); });
    V.nDrink.btn.addEventListener('click', () => takeDrink());
    V.stock = h('div', { class: 'rd-stock' });
    V.nutQuick = h('div', { class: 'rd-quick' },
      h('button', { class: 'btn', type: 'button', onclick: () => takeFood('gel') }, '+ Gel'),
      h('button', { class: 'btn', type: 'button', onclick: () => takeFood('bar') }, trad('+ Barre')),
      h('button', { class: 'btn', type: 'button', onclick: () => takeDrink() }, trad('+ Gorgée')),
      h('button', { class: 'btn', type: 'button', onclick: () => openFood() }, trad('Autre…')));
    V.nut = h('div', { class: 'rd-card rd-nut' }, V.nEat.el, V.nDrink.el, V.nutQuick, V.stock);
    V.body = h('div', { class: 'rd-view body' }, V.wCard, V.resCard, V.tCard, V.stats, V.nut);

    // ---------- vue Classement (défi contre des coureurs virtuels)
    V.mixHead = h('div', { class: 'rd-mix-head' });
    V.mixTabBtn = {};
    for (const [k, label] of [['course', trad('Course')], ['points', 'Points'], ['kom', trad('Montagne')]]) {
      V.mixTabBtn[k] = h('button', { class: 'rd-mbtn', type: 'button', onclick: () => { run.mixTab = k; run.mixSig = ''; if (run.sess) renderMix(); } }, label);
    }
    V.mixTabs = h('div', { class: 'rd-mix-tabs', hidden: true }, V.mixTabBtn.course, V.mixTabBtn.points, V.mixTabBtn.kom);
    V.mixBody = h('div', { class: 'rd-mix-body' });
    V.mix = h('div', { class: 'rd-card rd-mix', hidden: true }, h('h3', null, trad('Classement')), V.mixHead, V.mixTabs, V.mixBody);
    V.mixView = h('div', { class: 'rd-view mixv', hidden: true }, V.mix);

    // ---------- vues, onglets, poches
    V.pager = h('div', { class: 'rd-pager' }, V.mapView, V.pow, V.body, V.mixView);
    V.pager.addEventListener('scroll', onPagerScroll, { passive: true });
    V.dots = h('nav', { class: 'rd-dots', 'aria-label': trad('Vues du compteur') });
    V.pockets = h('div', { class: 'rd-pockets', hidden: true, role: 'dialog', 'aria-label': trad('Poches') });   // aliments et boissons (renderPockets)
    V.live.append(V.head, V.pager, V.dots, V.pockets, V.banner);
  }

  /** Cadran (au choix avec la jauge) : arc de 240°, bande de la cible ± tolérance, repère de la puissance des 3 dernières secondes. */
  function buildDial() {
    const box = h('div', { class: 'rd-dialbox' });
    const svg = svgOf('<svg class="rd-dial" viewBox="0 0 280 280" aria-hidden="true"><path class="trk"/><path class="lo"/><path class="hi"/><path class="band"/>'
      + '<g class="ticks"></g><circle class="mk" r="14"/><circle class="mk2" r="6"/></svg>');
    V.dSvg = { trk: svg.querySelector('.trk'), lo: svg.querySelector('.lo'), hi: svg.querySelector('.hi'), band: svg.querySelector('.band'),
      ticks: svg.querySelector('.ticks'), mk: svg.querySelector('.mk'), mk2: svg.querySelector('.mk2') };
    V.dTgt = h('div', { class: 't num' }); V.dCur = h('div', { class: 'c num' }); V.dZone = h('div', { class: 'rd-zone' });
    box.append(svg, h('div', { class: 'ctr' }, h('div', { class: 'rd-tgt-lbl' }, trad('Cible')), V.dTgt, V.dCur), V.dZone);
    return box;
  }

  const defaultFood = () => {
    const st = run.sess ? Fu.status(run.sess.fuel) : null;
    return st && st.gels > 0 ? 'gel' : 'bar';
  };

  function togglePause() {
    run.paused = !run.paused;
    V.live.classList.toggle('paused', run.paused);
    if (run.sess) { run.sess.cfg.auto = run.paused ? false : cfg().auto; render(run.sess.guidance()); }
  }

  function confirmEnd() {
    D.modal({
      title: trad('Terminer la sortie ?'), body: [h('p', null, trad('L\'enregistrement s\'arrête. Tu pourras exporter la trace en GPX.'))],
      actions: [{ label: trad('Continuer') }, { label: trad('Terminer'), primary: true, onClick: () => { finish(true); } }],
    });
  }

  function togglePowerView() {
    store.set('ride.cfg.powerView', cfg().powerView === 'dial' ? 'gauge' : 'dial');
    if (run.sess) render(run.sess.guidance());
  }

  /* ---------- navigation entre les vues ---------- */
  function onPagerScroll() {
    if (run.pgRaf) return;
    run.pgRaf = requestAnimationFrame(() => {
      run.pgRaf = 0;
      const w = V.pager.clientWidth;
      if (w > 0) setView(Math.round(V.pager.scrollLeft / w));
    });
  }

  /** Vue i (dans viewList) ; scroll : 'smooth' ou true (instantané) pour y amener le défilement. */
  function setView(i, scroll) {
    const list = viewList();
    i = U.clamp(Math.round(i) || 0, 0, list.length - 1);
    const changed = i !== run.view;
    run.view = i;
    if (scroll && V.pager.clientWidth) V.pager.scrollTo({ left: i * V.pager.clientWidth, behavior: scroll === 'smooth' ? 'smooth' : 'auto' });
    renderDots();
    if (!changed) return;
    V.live.dataset.view = list[i];
    if (cfg().view !== list[i]) store.set('ride.cfg.view', list[i]);
    if (run.sess && run.mode === 'live') {
      if (list[i] === 'map' && run.mapOn) { run.mapKey = null; PYR.map.map.invalidateSize({ animate: false }); }
      render(run.sess.guidance());
    }
  }

  function renderDots() {
    const list = viewList(), sig = list.join(',') + '|' + run.view;
    V.mixView.hidden = !run.mix;
    if (run.dotSig === sig) return;
    run.dotSig = sig;
    D.clear(V.dots);
    list.forEach((k, i) => V.dots.append(h('button', {
      class: 'dot', type: 'button', 'aria-current': i === run.view ? 'page' : 'false', onclick: () => setView(i, 'smooth'),
    }, svgOf(ICON[k]), h('span', null, (VIEWS.find((x) => x[0] === k) || [k, k])[1]))));
  }

  /** Mise à jour de l'écran (4 fois par seconde au plus) : l'en-tête toujours, puis la vue visible. */
  function render(g) {
    if (!g || run.mode !== 'live') return;
    renderHead(g);
    renderDots();
    const v = viewName();
    if (v === 'pow') renderPower(g);
    if (v === 'body') renderBody(g);
    renderNut(g);
    renderMix();
    mapTick(g);
    if (v === 'map') drawProfile(g);
  }

  function renderHead(g) {
    const sess = run.sess;
    const sensor = (el, ok, say) => { setAttr(el, 'data-ok', ok); el._say = trad`${el._name} : ${say}`; };
    sensor(V.chGps, g.offCourse ? 'off' : g.gpsLost ? 'no' : run.demo || run.lastFix ? 'yes' : 'no', g.offCourse ? trad('hors du tracé') : g.gpsLost || !(run.demo || run.lastFix) ? trad('pas de signal') : trad('reçu'));
    sensor(V.chPwr, run.demo || run.powerOn ? 'yes' : g.powerEstimated ? 'est' : 'no', run.demo || run.powerOn ? trad('mesurée') : g.powerEstimated ? trad('estimée') : trad('aucune'));
    const hrIn = run.hrOn || (run.demo && run.demo.replay && sess.hr > 0);
    sensor(V.chHr, hrIn ? 'yes' : 'none', hrIn ? trad('mesuré') : trad('pas de ceinture'));
    setAttr(V.sensBtn, 'aria-label', trad`Capteurs. ${V.chGps._say}. ${V.chPwr._say}. ${V.chHr._say}`);
    const bad = run.paused ? trad('En pause : toucher pour reprendre') : g.offCourse ? trad('Hors du tracé') : g.gpsLost ? trad('Signal GPS perdu') : '';
    V.etat.hidden = !bad; setTxt(V.etat, bad); setAttr(V.etat, 'data-k', run.paused ? 'pause' : 'alerte');
    V.chPlan.hidden = !run.replanning;
    // vitesse, et celle du tronçon dans le plan
    setTxt(V.hSpeed.val, U.fmt(g.v * 3.6, 1));
    setTxt(V.hSpeed.sub, g.seg ? trad`cible ${U.fmt(g.seg.kmh, 1)}` : '');
    // puissance : la vignette prend la couleur de la consigne
    const tg = g.target;
    setAttr(V.hPow.el, 'data-cue', g.cue);
    setTxt(V.hPow.val, Math.round(g.pDisp) + '');
    const way = { under: '▲ ', way_under: '▲ ', over: '▼ ', way_over: '▼ ' }[g.cue] || '';      // monter ou relâcher : la couleur ne le dit pas seule
    setTxt(V.hPow.sub, tg < 15 ? trad('roue libre') : trad`${way}cible ${tg}`);
    setAttr(V.hPow.el, 'title', g.pDispN === 1 ? trad('Puissance instantanée (W)') : trad`Puissance moyenne sur ${g.pDispN} s (W)`);
    // FC : ceinture, ou cœur de la sortie rejouée ; modèle physiologique : FC prévue
    const hr = hrIn && sess.hr > 0 ? Math.round(sess.hr) : 0;
    const ph = g.fuelStatus && g.fuelStatus.phys, hf = ph && ph.hrFit;
    setTxt(V.hHr.val, hr ? hr + '' : '–');
    setTxt(V.hHr.sub, hr ? (ph ? trad`prévue ${Math.round(ph.HR)}` : trad('mesurée')) : ph ? trad`prévue ${Math.round(ph.HR)}` : run.hrOn ? trad('en attente') : trad('sans ceinture'));
    setAttr(V.hHr.el, 'title', hf ? trad`FC prévue par le modèle physiologique, recalé sur ta FC depuis ${hmm(hf.n)}.` : '');
    // écart au plan
    const gap = g.gap, state = Math.abs(gap) < 3 ? 'even' : gap > 0 ? 'ahead' : 'behind';
    setAttr(V.gap, 'data-state', state);
    setTxt(V.gapLbl, state === 'even' ? trad('dans le plan') : state === 'ahead' ? trad('en avance') : trad('en retard'));
    setTxt(V.gapVal, (state === 'even' ? '±' : state === 'ahead' ? '+' : '−') + gapText(gap));
    const m = Math.round(g.gapM);
    setAttr(V.gap, 'title', trad`${m >= 0 ? '+' : '−'}${Math.abs(m)} m · arrivée ${hmm(g.finishProj)}${Math.abs(g.finishDelta0) >= 1 ? trad` (${U.fmtDelta(g.finishDelta0)} sur le plan de départ)` : ''}`);
    // hauteur de l'en-tête : les vues se placent dessous, la carte passe dessous
    const hh = V.head.offsetHeight;
    if (hh && hh !== run.headH) { run.headH = hh; V.live.style.setProperty('--head-h', hh + 'px'); document.body.style.setProperty('--tete-sortie', hh + 'px'); }
  }

  function renderPower(g) {
    setTxt(V.segLine, g.seg ? trad`Tronçon ${g.segIndex + 1}/${g.segCount} · km ${km(g.seg.a)} → ${km(g.seg.b)} · pente ${U.fmt(g.grade * 100, 1)} %` : '');
    const dial = cfg().powerView === 'dial', tg = g.target, coast = tg < 15;
    V.center.classList.toggle('dial', dial);
    setAttr(V.center, 'data-cue', g.cue);
    // plage affichée : la cible ± 30 % (roue libre : 0 à 150 W) ; la bande est le tube de la consigne
    const lo = coast ? 0 : Math.floor(tg * 0.7 / 10) * 10, hi = coast ? 150 : Math.ceil(tg * 1.3 / 10) * 10;
    const bLo = coast ? 0 : g.band[0], bHi = coast ? 40 : g.band[1], p = g.p3;
    const zone = (g.zonePct === null ? '–' : Math.round(g.zonePct * 100) + trad(' %')) + trad(' dans la cible') + (g.cad > 0 ? trad` · ${Math.round(g.cad)} tr/min` : '');
    const tgtTxt = coast ? trad('Roue libre') : tg + '';
    if (!dial) {
      const f = (x) => U.clamp((x - lo) / (hi - lo), 0, 1) * 100;
      setTxt(V.gTgt, tgtTxt); V.gTgt.classList.toggle('word', coast);
      setTxt(V.gCur, Math.round(p) + ' W'); setTxt(V.gZone, zone);
      V.gBand.style.left = f(bLo).toFixed(1) + '%'; V.gBand.style.width = (f(bHi) - f(bLo)).toFixed(1) + '%';
      V.gMark.style.left = f(p).toFixed(1) + '%';
      setTxt(V.gLo, lo + ''); setTxt(V.gHi, hi + ''); setTxt(V.gBandTxt, `${Math.round(bLo)} – ${Math.round(bHi)}`);
    } else {
      setTxt(V.dTgt, tgtTxt); V.dTgt.classList.toggle('word', coast);
      setTxt(V.dCur, Math.round(p) + ' W'); setTxt(V.dZone, zone);
      updateDial(lo, hi, bLo, bHi, p, tg);
    }
    // fin du tronçon et consigne suivante
    setTxt(V.cdT, g.seg ? hmm(g.segTimeLeft) : '–');
    setTxt(V.cdS, g.seg ? distTxt(g.toSegEnd) : '');
    if (g.next) {
      const to = round5(g.next.P), d = to - tg;
      setTxt(V.nxL, trad`Ensuite · ${hmm(g.next.t1 - g.next.t0)}`);
      setTxt(V.nxP, to < 15 ? trad('Roue libre') : to + ' W'); setTxt(V.nxA, d >= 10 ? '▲' : d <= -10 ? '▼' : '');
      setTxt(V.nxS, trad`pente ${U.fmt(g.next.grade * 100, 1)} %`);
      V.nx.style.setProperty('--zc', ZONE_FILL[PYR.physio.zoneIndex(g.next.P, run.sess.athlete.ftp)]);
    } else { setTxt(V.nxL, trad('Ensuite')); setTxt(V.nxP, trad('Arrivée')); setTxt(V.nxA, ''); setTxt(V.nxS, trad('dernier tronçon')); V.nx.style.removeProperty('--zc'); }
    // sans capteur : la puissance estimée sur 30 s
    const e = g.powerEstimated ? g.est30 : null;
    V.est.hidden = !e;
    if (e) {
      const pct = Math.round(e.alpha * 100), dh = (x) => (x >= 0 ? '+' : '−') + U.fmt(Math.abs(x), 1) + ' m';
      setTxt(V.est, trad`Puissance estimée sur ${e.n} s : ${Math.round(e.P)} W`);
      V.est.title = trad`Bilan d'énergie sur ${e.n} s d'après la vitesse, la météo et la dénivelée ${dh(e.dh)} : ${pct} % altitude mesurée`
        + (Number.isFinite(e.dhMeas) ? ` (${dh(e.dhMeas)})` : trad(' (pas de mesure)')) + trad`, ${100 - pct} % tracé (${dh(e.dhCourse)}).` + (g.altForced ? trad(' Hors parcours : l\'altitude du tracé ne compte plus.') : '');
    }
    drawFrise(g);
  }

  /** Cadran : les arcs ne sont redessinés que si la plage ou la bande changent ; le repère suit la puissance. */
  function updateDial(lo, hi, bLo, bHi, p, tg) {
    const R0 = 112, cx = 140, cy = 140, a0 = 150, sweep = 240;
    const ang = (v) => (a0 + U.clamp((v - lo) / (hi - lo), 0, 1) * sweep) * Math.PI / 180;
    const pt = (v, r) => [cx + r * Math.cos(ang(v)), cy + r * Math.sin(ang(v))];
    const arc = (v0, v1, r) => {
      const [x0, y0] = pt(v0, r), [x1, y1] = pt(v1, r), large = ang(v1) - ang(v0) > Math.PI ? 1 : 0;
      return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    };
    const key = `${lo}|${hi}|${Math.round(bLo)}|${Math.round(bHi)}`;
    if (key !== run.dialKey) {
      run.dialKey = key;
      const S = V.dSvg;
      S.trk.setAttribute('d', arc(lo, hi, R0)); S.lo.setAttribute('d', arc(lo, bLo, R0)); S.hi.setAttribute('d', arc(bHi, hi, R0));
      S.band.setAttribute('d', arc(bLo, Math.max(bHi, bLo + 0.5), R0));
      let t = '';
      for (let i = 0; i <= 8; i++) {
        const v = lo + (hi - lo) * i / 8, [x0, y0] = pt(v, R0 + 14), [x1, y1] = pt(v, R0 + 22);
        t += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}"/>`;
      }
      for (const v of [lo, tg >= 15 ? tg : (lo + hi) / 2, hi]) {
        const [x, y] = pt(v, R0 - 30);
        t += `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${Math.round(v)}</text>`;
      }
      S.ticks.innerHTML = t;
    }
    const [mx, my] = pt(p, R0);
    for (const c of [V.dSvg.mk, V.dSvg.mk2]) { c.setAttribute('cx', mx.toFixed(1)); c.setAttribute('cy', my.toFixed(1)); }
  }

  function renderBody(g) {
    const sess = run.sess;
    const pct = (x) => Math.round(U.clamp(x, 0, 1) * 100);
    const signed = (x) => Math.round(x * 100);                    // négatif : le profil de l'athlète est dépassé
    // W′ et puissance critique du moment
    V.rW.fill.style.width = pct(g.wbalFrac) + '%';
    V.rW.tick.hidden = false; V.rW.tick.style.left = pct(g.wbalPlanFrac) + '%';
    setTxt(V.rW.val, signed(g.wbalFrac) + trad(' %')); setTxt(V.rW.sub, trad`plan ${signed(g.wbalPlanFrac)} %`);
    setAttr(V.rW.el, 'data-lvl', g.wbalFrac < 0 ? 'neg' : g.wbalFrac < 0.15 ? 'low' : g.wbalFrac < 0.4 ? 'mid' : 'ok');
    const te = g.tenable;
    setTxt(V.tenable, te && Number.isFinite(te.t) ? trad`À ${Math.round(g.p3)} W, tu tiens encore ${hmm(te.t)}${te.by === 'wprime' ? ' (W′)' : trad(' (courbe record)')}` : g.p3 > 20 ? trad`À ${Math.round(g.p3)} W, tu peux tenir jusqu'à l'arrivée` : '');
    const gs = g.fuelStatus, ph = gs && gs.phys, hf = ph && ph.hrFit;
    V.cpNow.hidden = !ph;
    if (ph) {
      setTxt(V.cpNow, trad`PC actuelle ${Math.round(ph.CP2e)} W · ${Math.round(ph.cpK * 100)} %`);
      const hr = (run.hrOn || (run.demo && run.demo.replay)) && sess.hr > 0 ? Math.round(sess.hr) : 0, dHr = hr ? hr - Math.round(ph.HR) : 0;
      const sg = (x, d, u) => `${x >= 0 ? '+' : '−'}${U.fmt(Math.abs(x), d)} ${u}`;
      V.cpNow.title = trad`Modèle physiologique : puissance critique du moment ${Math.round(ph.CP2e)} W (${Math.round(ph.cpK * 100)} % de la fraîche), glycémie ${U.fmt(ph.glu, 1)} mmol/L, `
        + trad`glycogène des fibres lentes / rapides / du foie ${Math.round(ph.gI * 100)} / ${Math.round(ph.gII * 100)} / ${Math.round(ph.gL * 100)} %, FC prévue ${Math.round(ph.HR)}`
        + trad`${hr ? trad` (mesurée ${hr}, ${dHr >= 0 ? '+' : '−'}${Math.abs(dHr)})` : ''}, natrémie ${Math.round(ph.Na)} mmol/L.`
        + (hf ? trad`\nRecalé sur ta FC depuis ${hmm(hf.n)} (filtre de Kalman) : FC de repos ${Math.round(hf.HRrest)} bpm (${sg(hf.dRest, 0, 'bpm')}), FC max ${Math.round(hf.HRmax)} bpm (${sg(hf.dMax, 0, 'bpm')}),`
          + trad` chaleur que la météo ne voit pas ${sg(hf.Q, 0, 'W')} ; incertitude sur le noyau ± ${U.fmt(hf.sdTc, 1)} °C.` : '');
      setAttr(V.cpNow, 'data-warn', ph.hypo || ph.hypoNa || ph.critical ? '1' : '');
    }
    // glycogène et hydratation : valeurs du moment dans la légende du graphique
    const tb = g.timeToBonk;
    setTxt(V.lgG, trad`Glycogène ${pct(g.energy)} % · ${g.bonk ? trad('fringale !') : tb < 5400 ? trad`fringale dans ${hmm(tb)}` : trad`${g.trend >= 0 ? '+' : '−'}${U.fmt(Math.abs(g.trend) * 100, 0)} %/h`}`);
    const sp = gs && gs.split;
    setAttr(V.lgG.parentNode, 'title', (sp ? trad`Muscles ${pct(sp.muscle)} %, foie ${pct(sp.liver)} %. ` : '')
      + (gs && gs.gut > 1 ? trad`Glucides avalés pas encore absorbés : ${Math.round(gs.gut)} g (absorption ${Math.round(gs.absorbing)} g/h).` : ''));
    setTxt(V.lgH, trad`Hydratation ${pct(g.hydration)} % · −${U.fmt(g.lossPct, 1)} % du poids`);
    // chaleur interne (modèle physiologique) : barre fine de 37 à 40 °C
    V.tCard.hidden = !ph;
    if (ph) {
      V.rT.fill.style.width = pct((ph.Tc - 37) / 3) + '%';
      setTxt(V.rT.val, U.fmt(ph.Tc, 1) + ' °C');
      setTxt(V.rT.sub, ph.critical ? trad('trop chaud !') : ph.hot ? trad('ralentis, bois') : trad`sueur ${U.fmt(ph.SR, 1)} L/h`);
      setAttr(V.rT.el, 'data-lvl', ph.Tc >= 39.5 ? 'low' : ph.Tc >= 38.8 ? 'mid' : 'ok');
      setAttr(V.rT.el, 'title', (hf ? trad('Température centrale du modèle, recalée sur la fréquence cardiaque mesurée (filtre de Kalman)') : trad('Température centrale prévue par le modèle (sans ceinture cardio, rien ne la recale)'))
        + trad` ; sueur ${U.fmt(ph.SR, 1)} L/h.`);
    }
    // statistiques de la sortie
    const st = updateStats(sess), n = sess.t;
    setTxt(V.sTime.v, hmm(g.t)); setTxt(V.sTime.s, trad`reste ${hmm(g.remainPlanT)}`);
    setTxt(V.sDist.v, km(g.s) + ' km'); setTxt(V.sDist.s, trad`reste ${km(g.remaining)} km`);
    const up = upAt(g.s);
    setTxt(V.sUp.v, U.fmt(up) + ' m'); setTxt(V.sUp.s, trad`reste ${U.fmt(Math.max(0, run.upTot - up))} m`);
    setTxt(V.sAvg.v, n ? Math.round(st.work / n) + ' W' : '–'); setTxt(V.sAvg.s, n ? `${U.fmt(st.work / n / Math.max(1, sess.mass), 1)} W/kg` : '');
    const np = st.cnt ? Math.pow(st.s4 / st.cnt, 0.25) : 0, ftp = sess.athlete.ftp;
    setTxt(V.sNp.v, np ? Math.round(np) + ' W' : '–'); setTxt(V.sNp.s, np && ftp ? `IF ${U.fmt(np / ftp, 2)}` : '');
    setTxt(V.sWork.v, U.fmt(st.work / 1000) + ' kJ'); setTxt(V.sWork.s, gs ? trad`${Math.round(sess.fuel.burned)} g de glucides` : '');
    drawReserves(g);
  }

  /** Puissance moyenne, normalisée (moyenne glissante sur 30 s à la puissance 4, comme le bilan) et travail : cumulés seconde après seconde. */
  function updateStats(sess) {
    const S = run.stats || (run.stats = { k: 0, work: 0, acc: 0, s4: 0, cnt: 0 });
    const P = sess.Pk;
    for (; S.k < sess.t; S.k++) {
      const k = S.k, p = P[k];
      S.work += p; S.acc += p;
      if (k >= 30) S.acc -= P[k - 30];
      if (k >= 29) { const m = S.acc / 30; S.s4 += m * m * m * m; S.cnt++; }
    }
    return S;
  }

  /** Dénivelé positif cumulé du parcours (profil de la page), pour le D+ roulé et restant. */
  function buildUpCum() {
    const p = store.profile;
    if (!p) { run.upCum = null; run.upTot = 0; return; }
    const c = new Float32Array(p.n);
    for (let i = 1; i < p.n; i++) c[i] = c[i - 1] + Math.max(0, p.ele[i] - p.ele[i - 1]);
    run.upCum = c; run.upStep = p.step; run.upTot = c[p.n - 1];
  }
  const upAt = (s) => (run.upCum ? run.upCum[U.clamp(Math.floor(s / run.upStep), 0, run.upCum.length - 1)] : 0);

  function renderNut(g) {
    const r = run.rem || coachTick();
    const show = (it, x, noun) => {
      if (!x) { setAttr(it.el, 'data-state', 'off'); setTxt(it.txt, trad('plus utile avant l\'arrivée')); return; }
      const st = x.inS <= 0 ? (x.urgent ? 'urgent' : 'due') : x.inS < 120 ? 'soon' : 'later';
      setAttr(it.el, 'data-state', x.deferred ? 'soon' : st);
      setTxt(it.txt, x.empty ? trad('plus rien dans les poches') : x.deferred ? trad('après cet effort') : x.inS <= 0 ? (x.urgent ? trad('maintenant !') : trad`maintenant${noun ? trad(' : ') + noun : ''}`) : trad`dans ${hmm(x.inS)}${noun ? ' · ' + noun : ''}`);
    };
    const lbl = (k) => (k === 'gel' ? trad('un gel') : k === 'bar' ? trad('une barre') : '');
    show(V.nEat, r && r.eat, r && r.eat && !r.eat.empty ? lbl(r.eat.kind) : '');
    show(V.nDrink, r && r.drink, '');
    // l'heure de manger ou de boire : une pastille dans l'en-tête, sur toutes les vues ; elle ouvre les poches
    const due = (x) => (x && !x.deferred && x.inS <= 0 ? (x.urgent ? 2 : 1) : 0);
    const dEat = due(r && r.eat), dDrink = due(r && r.drink), need = Math.max(dEat, dDrink);
    V.nutPill.hidden = !need;
    setTxt(V.nutPill, dEat && dDrink ? trad('Manger, boire') : dEat ? trad('Manger') : trad('Boire'));
    setAttr(V.nutPill, 'data-urgent', need === 2 ? '1' : '');
    renderPockets(g);
    const st = g.fuelStatus;
    setTxt(V.stock, trad`${st.gels} gel${st.gels > 1 ? 's' : ''} · ${st.bars} barre${st.bars > 1 ? 's' : ''} · ${U.fmt(st.fluid, 1)} L`
      + (st.gut > 1 ? trad` · ${Math.round(st.gut)} g en cours d'absorption (${Math.round(st.absorbing)} g/h)` : ''));
  }

  /* ---------- prévision des réserves jusqu'à l'arrivée (ride.js, forecastJob) ---------- */
  const FC_EVERY = 60, FC_BUDGET = 2500, FC_STEP = 30;

  /**
   * Prises à venir pour la prévision : manger et boire au rythme du plan d'alimentation, à partir des prochains rappels du coach (qui se
   * calent sur ce qui a vraiment été pris), tant qu'il en reste dans les poches. dt : secondes d'ici.
   */
  function forecastEvents(sess) {
    const nut = run.nut, r = run.rem, ev = [];
    if (!nut || !r || !sess.plan) return ev;
    const remaining = sess.plan.tFinish - sess.plan.tAt(sess.s);
    if (r.eat && !r.eat.empty && nut.food.everyS > 0) {
      const stock = Object.assign({}, sess.fuel.items);
      for (let dt = Math.max(0, r.eat.inS); dt < remaining - Nu.NO_FOOD_LAST; dt += nut.food.everyS) {
        const kind = Nu.pickFood(stock, false);
        if (!kind) break;
        ev.push({ dt, type: 'eat', kind });
      }
    }
    if (r.drink && nut.drink.everyS > 0) for (let dt = Math.max(0, r.drink.inS); dt < remaining; dt += nut.drink.everyS) ev.push({ dt, type: 'drink' });
    return ev;
  }

  /** Relance la prévision toutes les FC_EVERY s de sortie (ou aussitôt après une prise, un recalcul, la météo), par tranches de FC_BUDGET s. */
  function forecastTick(sess) {
    if (!sess.plan || run.replanning) return;
    if (!run.fcJob && (run.fcDirty || sess.t - run.fcT >= FC_EVERY)) {
      run.fcDirty = false; run.fcT = sess.t;
      run.fcEv = forecastEvents(sess);
      run.fcJob = sess.forecastJob(run.fcEv, FC_STEP);
    }
    const job = run.fcJob;
    if (!job || !job.run(FC_BUDGET)) return;
    run.fcJob = null;
    run.fc = job.out;
    // pastilles des prises (manger) le long de la prévision
    const plan = sess.plan, t0 = plan.tAt(job.s);
    run.fcMarks = run.fcEv.filter((e) => e.type === 'eat').map((e) => ({ s: plan.sAt(t0 + e.dt), kind: e.kind }));
    if (!run.fc0) run.fc0 = { s: job.out.s.slice(), G: job.out.G.slice(), hyd: job.out.hyd.slice() };   // prévu au départ : la première prévision
  }

  /* ---------- dessins de la vue Puissance et de la vue Corps ---------- */
  /** Canevas à la taille affichée (densité de l'écran comprise) : { ctx, w, h }, ou null s'il n'est pas visible. */
  function fitCanvas(cv) {
    if (!cv.isConnected) return null;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, hgt = cv.clientHeight;
    if (!w || !hgt) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    return { ctx, w, h: hgt };
  }

  /** Couleurs du thème de la sortie (sombre), lues sur l'élément de la sortie. */
  function liveColors() {
    const css = getComputedStyle(V.live), c = (k, d) => css.getPropertyValue(k).trim() || d;
    return {
      ink: c('--ink', '#fff'), ink2: c('--ink-2', '#c3c2b7'), border: c('--border-strong', 'rgba(255,255,255,0.24)'), surface: c('--surface', '#1a1a19'),
      good: c('--rd-good', '#2fc42f'), warn: c('--rd-warn', '#f2b327'), bad: c('--rd-bad', '#ee5a5a'), badBg: c('--rd-bad-bg', 'rgba(238,90,90,0.22)'),
      low: c('--rd-low', '#4a96f0'), gly: c('--gly-muscle', '#34c05a'), past: c('--surface-2', '#232321'),
    };
  }

  const FRISE_MIN = 25;            // min de tronçons à venir dans la frise
  const FRISE_PAST = 120;          // s au plus de la part déjà roulée du tronçon en cours

  /** Frise des tronçons à venir (histogramme) : largeur = durée prévue, hauteur = puissance, couleur = zone ; ligne de la PC. */
  function drawFrise(g) {
    const c = fitCanvas(V.frise), sess = run.sess, segs = sess.segs;
    if (!c || !segs.length || g.segIndex < 0) return;
    const { ctx, w, h: hgt } = c, ftp = sess.athlete.ftp, cp = sess.athlete.cp, col = liveColors();
    const dur = (sg) => (sg.b - sg.a) / Math.max(1, sg.kmh / 3.6);
    const cur = segs[g.segIndex];
    const past = Math.min(FRISE_PAST, Math.max(0, dur(cur) - g.segTimeLeft));
    const horizon = FRISE_MIN * 60 + past;
    const bars = [{ d: past, P: cur.P, done: true }, { d: g.segTimeLeft, P: cur.P }];
    for (let i = g.segIndex + 1, t = past + g.segTimeLeft; i < segs.length && t < horizon; i++) { const d = dur(segs[i]); bars.push({ d, P: segs[i].P }); t += d; }
    let pmax = cp * 1.25;
    for (const b of bars) pmax = Math.max(pmax, b.P * 1.1);
    const top = 16, bot = hgt - 16, X = (t) => t / horizon * w, Y = (p) => bot - Math.max(0, p) / pmax * (bot - top);
    ctx.font = '700 12px "Sofia Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    let t = 0, lastLbl = -99;
    for (const b of bars) {
      if (t >= horizon) break;
      const d = Math.min(b.d, horizon - t), x0 = X(t), x1 = X(t + d);
      if (x1 - x0 > 0.5) {
        const y = Math.min(bot - 3, Y(b.P));
        ctx.fillStyle = b.done ? col.past : ZONE_FILL[PYR.physio.zoneIndex(b.P, ftp)];
        ctx.fillRect(x0 + 0.75, y, Math.max(1, x1 - x0 - 1.5), bot - y);
        if (!b.done && x1 - x0 > 22 && x0 - lastLbl > 24) { ctx.fillStyle = col.ink; ctx.fillText(b.P < 15 ? 'RL' : round5(b.P) + '', (x0 + x1) / 2, y - 2); lastLbl = x0; }
      }
      t += d;
    }
    // puissance critique
    const yc = Y(cp);
    ctx.strokeStyle = col.ink2; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(0, yc); ctx.lineTo(w, yc); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.font = '700 12px "Sofia Sans", system-ui, sans-serif';
    ctx.lineWidth = 3; ctx.strokeStyle = col.surface; ctx.strokeText(trad('PC'), w - 2, yc + 2); ctx.fillStyle = col.ink2; ctx.fillText(trad('PC'), w - 2, yc + 2);
    // maintenant
    const nx = X(past);
    ctx.strokeStyle = col.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(nx, top - 2); ctx.lineTo(nx, bot + 1); ctx.stroke();
    ctx.fillStyle = col.ink; ctx.beginPath(); ctx.moveTo(nx - 5, top - 8); ctx.lineTo(nx + 5, top - 8); ctx.lineTo(nx, top - 2); ctx.closePath(); ctx.fill();
    // graduations : toutes les 5 ou 10 min
    ctx.font = '12px "Sofia Sans", system-ui, sans-serif'; ctx.fillStyle = col.ink2; ctx.textBaseline = 'alphabetic';
    const every = w < 420 && FRISE_MIN > 20 ? 10 : 5;                 // étroit : une sur deux, pour qu'elles ne se touchent pas
    for (let m = 0; m <= FRISE_MIN; m += every) {
      const x = X(past + m * 60);
      ctx.textAlign = m === 0 ? (x < 20 ? 'left' : 'center') : x > w - 24 ? 'right' : 'center';
      ctx.fillText(m === 0 ? trad('maint.') : `+${m} min`, Math.min(w - 1, x), hgt - 3);
    }
  }

  /**
   * Glycogène et hydratation, du départ à l'arrivée (km) : roulé (trait plein, enregistré par la séance), prévu jusqu'à l'arrivée (tirets,
   * prévision avec les prises à venir, pastilles G et B), prévu au départ (pointillé) ; zone de fringale sous 20 %.
   */
  function drawReserves(g) {
    const c = fitCanvas(V.resCv), sess = run.sess;
    if (!c) return;
    const { ctx, w, h: hgt } = c, L = sess.course.length, col = liveColors();
    const left = 28, right = 8, top = 10, bot = hgt - 16;
    const X = (s) => left + U.clamp(s / L, 0, 1) * (w - left - right), Y = (f) => bot - U.clamp(f, 0, 1) * (bot - top);
    // fringale, grille et axes
    ctx.fillStyle = col.badBg; ctx.fillRect(left, Y(0.2), w - left - right, bot - Y(0.2));
    ctx.font = '700 12px "Sofia Sans", system-ui, sans-serif'; ctx.fillStyle = col.bad; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(trad('fringale'), left + 4, bot - 4);
    ctx.strokeStyle = col.border; ctx.lineWidth = 1;
    ctx.font = '12px "Sofia Sans", system-ui, sans-serif'; ctx.fillStyle = col.ink2; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const f of [0, 0.5, 1]) { ctx.beginPath(); ctx.moveTo(left, Y(f)); ctx.lineTo(w - right, Y(f)); ctx.stroke(); ctx.fillText(Math.round(f * 100) + '', left - 4, Y(f)); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const stepKm = L > 120000 ? 50 : L > 50000 ? 25 : L > 20000 ? 10 : 5;
    for (let k = 0; k * 1000 <= L; k += stepKm) {
      const x = X(k * 1000);
      ctx.textAlign = x > w - 30 ? 'right' : 'center';
      ctx.fillText(String(k), x, hgt - 3);
    }
    ctx.textAlign = 'right'; ctx.fillText('km', w - right, hgt - 3);
    const path = (S, F, n, color, width, dash) => {
      if (n < 2) return;
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath();
      for (let i = 0; i < n; i++) { const x = X(S[i]), y = Y(F[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke(); ctx.setLineDash([]);
    };
    // prévu au départ
    const f0 = run.fc0;
    if (f0) { ctx.globalAlpha = 0.6; path(f0.s, f0.hyd, f0.s.length, col.low, 1.2, [1.5, 3]); path(f0.s, f0.G, f0.s.length, col.gly, 1.2, [1.5, 3]); ctx.globalAlpha = 1; }
    // roulé : un point toutes les quelques secondes
    const tr = sess.track(), n = tr.n, stp = Math.max(1, Math.floor(n / 400)), m = Math.floor((n - 1) / stp) + 1;
    if (n > 1) {
      const S = new Float32Array(m), G = new Float32Array(m), Hh = new Float32Array(m);
      for (let i = 0, k = 0; i < m; i++, k = Math.min(n - 1, k + stp)) { S[i] = tr.s[k]; G[i] = tr.gStock[k] / tr.g0; Hh[i] = tr.hydration[k]; }
      S[m - 1] = tr.s[n - 1]; G[m - 1] = tr.gStock[n - 1] / tr.g0; Hh[m - 1] = tr.hydration[n - 1];
      path(S, Hh, m, col.low, 2.5); path(S, G, m, col.gly, 3);
    }
    // prévu jusqu'à l'arrivée, et les prises
    const fc = run.fc;
    if (fc) {
      path(fc.s, fc.hyd, fc.s.length, col.low, 2, [6, 4]); path(fc.s, fc.G, fc.s.length, col.gly, 2.5, [6, 4]);
      const at = (s) => { let i = 1; while (i < fc.s.length - 1 && fc.s[i] < s) i++; const a = fc.s[i - 1], b = fc.s[i], q = b > a ? U.clamp((s - a) / (b - a), 0, 1) : 0; return fc.G[i - 1] + (fc.G[i] - fc.G[i - 1]) * q; };
      ctx.font = '800 12px "Sofia Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const mk of run.fcMarks || []) {
        if (mk.s < g.s || mk.s > L) continue;
        const x = X(mk.s), y = Math.max(top + 8, Y(at(mk.s)) - 12);
        ctx.fillStyle = col.warn; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#000'; ctx.fillText(Fu.FOODS[mk.kind] && Fu.FOODS[mk.kind].cat === 'bar' ? 'B' : 'G', x, y + 0.5);
      }
      const last = fc.s.length - 1;
      ctx.font = '800 12px "Sofia Sans", system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const yG = Y(fc.G[last]), yH = Y(fc.hyd[last]), lab = (y, other) => Math.max(top + 12, Math.abs(y - other) < 13 && y <= other ? Math.min(y, other - 13) : y - 3);
      ctx.fillStyle = col.gly; ctx.fillText(Math.round(fc.G[last] * 100) + trad(' %'), w - right - 2, lab(yG, yH));
      ctx.fillStyle = col.low; ctx.fillText(Math.round(fc.hyd[last] * 100) + trad(' %'), w - right - 2, lab(yH, yG));
    }
    // maintenant
    const x = X(g.s);
    ctx.strokeStyle = col.ink; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bot); ctx.stroke(); ctx.globalAlpha = 1;
    for (const [f, cl] of [[g.hydration, col.low], [g.energy, col.gly]]) { ctx.fillStyle = cl; ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, Y(f), 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }

  /* ---------- profil ---------- */
  const ZONE_FILL = ['#8ec5f2', '#7fd48a', '#f1d95a', '#f4a24c', '#ee6a5a', '#c4509a', '#8c52c9'];

  function profileColumns(course) {
    if (run.profPts && run.profPts.course === course) return run.profPts;
    const n = 400, ele = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) ele[i] = PYR.course.eleAt(course, course.length * i / n);
    run.profPts = { course, n, ele };
    return run.profPts;
  }

  /** Profil d'élévation par-dessus la carte (bouton ⛰ de la vue Carte, réglage « Profil d'élévation sur la carte »). */
  function drawProfile(g) {
    if (!V.mapProf.hidden) drawProfileOn(V.mapProf, g, null);
  }

  function drawProfileOn(cv, g, cap) {
    if (!cv.isConnected) return;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, hgt = cv.clientHeight;
    if (!w || !hgt) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    const sess = run.sess, course = sess.course, L = course.length, s = g.s;
    const near = run.profNear;
    let a = near ? Math.max(0, s - 800) : 0, b = near ? Math.min(L, Math.max(a + 3000, s + 5200)) : L;
    if (b - a < 3000) a = Math.max(0, b - 3000);
    const cols = Math.max(40, Math.min(220, Math.floor(w / 3)));
    const el = new Float32Array(cols + 1);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= cols; i++) { const e = PYR.course.eleAt(course, a + (b - a) * i / cols); el[i] = e; if (e < lo) lo = e; if (e > hi) hi = e; }
    const pad = Math.max(8, (hi - lo) * 0.15);
    lo -= pad; hi += pad;
    const top = 14, bot = hgt - 14, X = (m) => (m - a) / (b - a) * w, Y = (e) => bot - (e - lo) / (hi - lo) * (bot - top);
    const ftp = sess.athlete.ftp;
    const segs = sess.segs;
    // remplissage : couleur de la zone de puissance cible pour ce qui reste à rouler, gris pour le passé
    let si = 0;
    for (let i = 0; i < cols; i++) {
      const m = a + (b - a) * (i + 0.5) / cols;
      let fill;
      if (m < s) fill = 'rgba(128,128,128,0.28)';
      else {
        while (si < segs.length - 1 && m >= segs[si].b) si++;
        const sg = segs[Math.min(si, segs.length - 1)];
        fill = sg ? ZONE_FILL[PYR.physio.zoneIndex(sg.P, ftp)] + 'cc' : 'rgba(128,128,128,0.2)';
      }
      ctx.fillStyle = fill;
      const x0 = X(a + (b - a) * i / cols), x1 = X(a + (b - a) * (i + 1) / cols) + 0.6;
      const yy = Y((el[i] + el[i + 1]) / 2);
      ctx.fillRect(x0, yy, x1 - x0, bot - yy);
    }
    const css = getComputedStyle(V.live);
    const ink = css.getPropertyValue('--ink').trim() || '#000', ink2 = css.getPropertyValue('--ink-2').trim() || '#555';
    ctx.strokeStyle = ink2; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i <= cols; i++) { const x = X(a + (b - a) * i / cols), y = Y(el[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    // limites de tronçons (mode proche) et étiquettes de puissance
    ctx.font = '12px "Sofia Sans", system-ui, sans-serif'; ctx.textBaseline = 'top';
    if (near) {
      ctx.fillStyle = ink; ctx.strokeStyle = 'rgba(128,128,128,0.5)'; ctx.lineWidth = 1;
      let lastX = -99;
      for (const sg of segs) {
        if (sg.a < s - 50 || sg.a > b) continue;
        const x = X(Math.max(sg.a, a));
        ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bot); ctx.stroke();
        if (x - lastX > 34) { ctx.fillText(Math.round(sg.P / 5) * 5 + '', Math.min(w - 26, x + 3), 1); lastX = x; }
      }
    }
    // défi : lignes des sprints et des sommets, puis les coureurs virtuels
    if (run.mix) {
      ctx.lineWidth = 2; ctx.font = '700 12px "Sofia Sans", system-ui, sans-serif'; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
      for (const cp of run.mix.cps) {
        if (cp.type === 'finish' || cp.s < a || cp.s > b) continue;
        const x = X(cp.s), col = cp.type === 'sprint' ? '#1d9a4a' : '#d62828';
        ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(x, top + 8); ctx.lineTo(x, bot); ctx.stroke();
        ctx.fillStyle = col; ctx.fillText(cp.type === 'sprint' ? 'S' : cp.cat === 'hc' ? 'HC' : cp.cat, x, top - 2);
      }
      ctx.textAlign = 'start';
      for (const o of PYR.rideMixed.positions(run.mix, sess.t)) {
        if (o.s < a || o.s > b) continue;
        ctx.fillStyle = o.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(X(o.s), Y(PYR.course.eleAt(course, o.s)), 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // position
    const px = X(s);
    ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, top - 4); ctx.lineTo(px, bot); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(px, Y(PYR.course.eleAt(course, s)), 5, 0, Math.PI * 2); ctx.fill();
    if (cap) setTxt(cap, near ? trad`km ${km(a)} → ${km(b)} · touche pour voir tout le parcours` : trad('Parcours entier · touche pour zoomer autour de toi'));
  }

  /* ---------- carte ---------- */
  /** La carte suit toujours la position du coureur : aucune interaction (un doigt posé sur la carte ne bloque pas le défilement de la page). */
  function lockMap() {
    const map = PYR.map.map;
    for (const k of ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard']) if (map[k]) map[k].disable();
  }

  /** La carte de la page vient s'installer dans l'écran de la sortie. */
  function attachMap() {
    const M = PYR.map, p = store.profile;
    if (run.mapOn || !p || !M.map) return;
    run.mapOn = true;
    run.mapHome = { parent: M.map.getContainer().parentNode, view: [M.map.getCenter(), M.map.getZoom()] };
    V.mapBox.hidden = false;
    V.mapBox.insertBefore(M.map.getContainer(), V.mapBox.firstChild);
    // fond choisi dans les réglages du compteur (OpenStreetMap par défaut) le temps de la sortie, sans changer le fond de la page Parcours (rendu par detachMap)
    run.baseBefore = M.baseId();
    M.setBase(baseMapId(), { temp: true });
    M.setMode('plain');
    M.map.invalidateSize();
    run.turns = PYR.nav.turns(p);
    if (run.mix && PYR.classif.active(run.mix.cps)) M.setCheckpoints(run.mix.cps, []);   // sprints et côtes classées du défi
    run.segFor = null;
    run.segLayer = L.layerGroup().addTo(M.map);               // tronçons du plan, sous le tracé roulé (drawSegLayer)
    run.turnLayer = L.layerGroup().addTo(M.map);
    for (const t of run.turns) {
      const ll = M.latLngAt(t.s);
      if (ll) run.turnLayer.addLayer(L.circleMarker(ll, { radius: 5, color: '#fff', weight: 2, fillColor: '#222', fillOpacity: 1, interactive: false, renderer: M.renderer }));
    }
    // manche à air à côté du cycliste : dans la carte (elle tourne avec elle), contre-tournée par --rot pour rester à droite du point (voir ride.css)
    const sockSvg = '<svg class="wsock-sv" viewBox="-24 -24 48 48" aria-hidden="true"><path d="M-6 0 L6 0 L4.6 -7.5 L-4.6 -7.5 Z" fill="#fff"/><path d="M-4.6 -7.5 L4.6 -7.5 L3.3 -14.5 L-3.3 -14.5 Z" fill="#eb6834"/>'
      + '<path d="M-3.3 -14.5 L3.3 -14.5 L2 -21 L-2 -21 Z" fill="#fff"/><path d="M-6 0 L6 0 L4.6 -7.5 L3.3 -14.5 L2 -21 L-2 -21 L-3.3 -14.5 L-4.6 -7.5 Z" fill="none" stroke="#333" stroke-width="1" stroke-linejoin="round"/>'
      + '<circle r="3.4" fill="#333" stroke="#fff" stroke-width="1.2"/></svg>';
    run.sockEl = h('div', { class: 'wsock', hidden: true }); run.sockEl.innerHTML = sockSvg + '<div class="wsock-t"><b></b><span></span></div>';
    run.sock = L.marker([0, 0], { icon: L.divIcon({ className: '', html: run.sockEl, iconSize: [0, 0], iconAnchor: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 950 });
    run.turnLayer.addLayer(run.sock);
    run.sockTxt = '';
    run.turnNow = L.circleMarker([0, 0], { radius: 10, color: '#fff', weight: 3, fillColor: '#eb6834', fillOpacity: 1, interactive: false, renderer: M.renderer });
    run.mapZoom = 0; run.mapZoomAt = 0; run.mapTurnS = null; run.mapAngle = null; run.mapKey = null;
    run.mapS = null; run.mapT = null; run.mapOff = null; run.mapDimAt = 0; run.mapMoveAt = 0; run.mapEma = 0; run.progLine = null;
    D.clear(V.mapAttr);
    lockMap();
    mapTick(run.sess.guidance());
  }

  /** La carte retourne à sa place dans la page (autre onglet, fin de la sortie, carte masquée). */
  function detachMap() {
    if (!run.mapOn) return;
    const M = PYR.map, home = run.mapHome;
    run.mapOn = false;
    const map = M.map;
    for (const k of ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard']) if (map[k]) map[k].enable();
    V.mapBox.classList.remove('rot');
    V.mapNorth.hidden = true;
    const st = map.getContainer().style;                         // la carte reprend sa place et son orientation d'origine
    st.right = st.bottom = st.width = st.height = st.left = st.top = st.transform = '';
    run.mapKey = null;
    stopMapLoop();
    M.layers.progress.clearLayers(); run.progLine = null;
    M.setGameMarkers(null);
    if (run.mix) { M.setCheckpoints(null); store.emit('checkpoints'); }      // la page Parcours redessine ses propres points de passage
    if (run.turnLayer) { run.turnLayer.remove(); run.turnLayer = null; }
    if (run.turnNow) { run.turnNow.remove(); run.turnNow = null; }
    if (run.segLayer) { run.segLayer.remove(); run.segLayer = null; run.segFor = null; }
    if (run.baseBefore) M.setBase(run.baseBefore, { temp: true });
    run.baseBefore = null;
    run.sock = null; run.sockEl = null;
    if (home && home.parent) home.parent.insertBefore(map.getContainer(), home.parent.firstChild);
    V.mapBox.hidden = true;
    togglePockets(false);
    M.setMode('grade');
    map.invalidateSize();
    if (home && home.view) map.setView(home.view[0], home.view[1], { animate: false });   // la vue de la page Parcours est rendue telle qu'elle était
  }

  /** Une mise à jour de la carte (appelée par render, 4 fois par seconde au plus). */
  function mapTick(g) {
    const c = cfg(), M = PYR.map;
    const visible = document.body.dataset.tab === 'ride';
    const want = visible && !!store.profile;
    if (want && !run.mapOn) attachMap();
    else if (!want && run.mapOn) detachMap();
    const prof = want && c.mapProfile;
    V.mapProf.hidden = !prof;
    V.mapBox.classList.toggle('has-prof', prof);
    setAttr(V.profBtn, 'aria-pressed', String(!!c.mapProfile));
    // fin du tronçon (temps, distance) et consigne suivante
    V.segLeft.hidden = !g.seg;
    if (g.seg) {
      setTxt(V.segT, `${hmm(g.segTimeLeft)} · ${distTxt(g.toSegEnd)}`);
      setTxt(V.segN, trad`fin du tronçon, puis ${g.next ? (g.next.P < 15 ? trad('roue libre') : round5(g.next.P) + ' W') : trad('l\'arrivée')}`);
    }
    // la carte passe sous l'en-tête et sous les pastilles du bas : le cycliste est placé dans la partie visible (mapFrame)
    run.mapPad = { top: run.headH || 0, bottom: (prof ? 84 : 0) + (V.dots.offsetWidth > V.dots.offsetHeight ? V.dots.offsetHeight : 0) + 64 };
    if (!run.mapOn) return;
    const map = M.map, now = Date.now();
    if (run.segFor !== run.sess.segs) drawSegLayer();
    updateProgress(g.s);
    // la position n'est connue qu'une fois par seconde : la boucle d'animation (mapFrame) l'extrapole entre deux mises à jour
    run.mapT = { s: g.s, v: g.v, t: g.t, at: performance.now() };
    if (run.mapS === null) run.mapS = g.s;
    M.setGameMarkers(run.mapS, mixOthers(g.t));
    updateSock(run.mapS, g.t);
    // prochain virage : marqueur, texte, et niveau de zoom
    const t = PYR.nav.nextTurn(run.turns, g.s), dist = t ? t.s - g.s : Infinity;
    if (t && run.mapTurnS !== t.s) {
      run.mapTurnS = t.s;
      run.turnNow.setLatLng(M.latLngAt(t.s));
      if (!run.turnLayer.hasLayer(run.turnNow)) run.turnLayer.addLayer(run.turnNow);
    } else if (!t && run.mapTurnS !== null) { run.mapTurnS = null; run.turnLayer.removeLayer(run.turnNow); }
    V.mapTurn.hidden = !(t && dist < 800);
    if (t && dist < 800) {
      const d = PYR.nav.describe(t);
      setTxt(V.mTurnArrow, d.arrow);
      setTxt(V.mTurnTxt, `${dist < 20 ? trad('maintenant') : (dist < 100 ? Math.round(dist / 5) * 5 : Math.round(dist / 10) * 10) + ' m'} · ${d.text}`);
    }
    // zoom : plus près à l'approche d'un virage (au plus une fois par 4 s, sauf pour se rapprocher du virage) ; le zoom est animé par Leaflet
    const z = Math.min(map.getMaxZoom(), PYR.nav.zoomFor(dist, g.v));
    if (z !== run.mapZoom && (z > run.mapZoom || now - run.mapZoomAt > 4000)) {
      const first = run.mapZoom === 0;                          // le premier niveau s'applique d'un coup, les suivants sont animés
      run.mapZoom = z; run.mapZoomAt = now;
      map.setZoomAround(M.latLngAt(run.mapS), z, { animate: !first });
    }
    if (viewOn('map')) startMapLoop(); else stopMapLoop();      // la carte ne s'anime que sur sa vue
  }

  /** Tronçons du plan sur la carte : chacun à la couleur de sa zone de puissance, un point à chaque limite et la consigne à son début. */
  function drawSegLayer() {
    const M = PYR.map, p = store.profile, sess = run.sess, g = run.segLayer;
    run.segFor = sess.segs;
    if (!g || !p) return;
    g.clearLayers();
    const ftp = sess.athlete.ftp;
    for (const sg of sess.segs) {
      const i0 = U.clamp(Math.floor(sg.a / p.step), 0, p.n - 1), i1 = U.clamp(Math.ceil(sg.b / p.step), 0, p.n - 1);
      const pts = [];
      for (let i = i0; i <= i1; i++) pts.push([p.lat[i], p.lng[i]]);
      if (pts.length < 2) continue;
      g.addLayer(L.polyline(pts, { color: ZONE_FILL[PYR.physio.zoneIndex(sg.P, ftp)], weight: 7, opacity: 0.95, renderer: M.renderer, interactive: false }));
      const pos = M.latLngAt(sg.a);
      if (!pos) continue;
      g.addLayer(L.circleMarker(pos, { radius: 4, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1, renderer: M.renderer, interactive: false }));
      const lbl = h('b', null, sg.P < 15 ? 'RL' : String(round5(sg.P)));
      g.addLayer(L.marker(pos, { icon: L.divIcon({ className: 'seg-icon', html: lbl, iconSize: [0, 0], iconAnchor: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 300 }));
    }
  }

  /**
   * Vent à la distance s et à l'instant t de la sortie : { ws (m/s), from (° d'où il vient) }, ou null sans vent.
   * Météo du parcours quand elle est utilisée, sinon les portions de vent saisies à la main.
   */
  function windAt(s, t) {
    const C = run.sess.course;
    const i = Math.max(0, Math.min(C.n - 1, Math.floor(s / C.step)));
    let ws, from;
    if (C.weather) { const o = PYR.weather.at(C.weather, s, C.weather.start + t, run.wx || (run.wx = {})); ws = o.ws; from = o.wd; }
    else { ws = C.wMean[i]; from = C.windDir[i]; }
    if (!(ws > 0.2) || !Number.isFinite(from)) return null;
    return { ws, from };
  }

  /** Manche à air : posée à côté du cycliste, pointée vers où le vent va (dans le repère de l'écran) ; texte : vitesse du vent (km/h). */
  function updateSock(s, t) {
    const mk = run.sock, el = run.sockEl;
    if (!mk || !el) return;
    const w = windAt(s, t);
    if (el.hidden !== !w) el.hidden = !w;
    if (!w) return;
    mk.setLatLng(PYR.map.latLngAt(s));
    const toward = (w.from + 180) % 360, screen = toward - (run.mapAngle || 0);
    el.style.setProperty('--wsa', screen.toFixed(1) + 'deg');
    const kmh = Math.round(w.ws * 3.6), key = kmh + '|' + Math.round(w.from);
    if (key === run.sockTxt) return;
    run.sockTxt = key;
    el.querySelector('b').textContent = String(kmh);
    el.querySelector('span').textContent = 'km/h';
    el.title = trad`Vent de ${PYR.weather.compass(w.from)} : ${kmh} km/h`;
  }

  /** Coureurs virtuels à l'instant t (fractionnaire) de la sortie, pour la carte ; recalculés au plus tous les 100 ms en gros peloton. */
  function mixOthers(t) {
    const m = run.mix;
    if (!m) return [];
    const now = performance.now();
    if (m.n > 12 && run.mapOthers && now - run.mapOthersAt < 100) return run.mapOthers;
    run.mapOthersAt = now;
    return (run.mapOthers = PYR.rideMixed.positions(m, t));
  }

  /** Tracé déjà roulé : la polyligne s'allonge, au lieu d'être reconstruite. */
  function updateProgress(s) {
    const p = store.profile, M = PYR.map;
    if (!run.progLine) {
      run.progLine = L.polyline([], { color: '#eb6834', weight: 8, opacity: 1, renderer: M.renderer, interactive: false }).addTo(M.layers.progress);
      run.progIdx = -1;
    }
    const i1 = Math.min(p.n - 1, Math.floor(s / p.step));
    for (let i = run.progIdx + 1; i <= i1; i++) run.progLine.addLatLng([p.lat[i], p.lng[i]]);
    if (i1 > run.progIdx) run.progIdx = i1;
  }

  /* Animation de la carte : requestAnimationFrame à cadence adaptative. Entre deux positions (1 par seconde), le cycliste est extrapolé à sa
   * vitesse ; l'angle suit le cap avec une constante de temps (indépendante de la cadence) ; la caméra se déplace au sous-pixel. Le pas de
   * rafraîchissement dépend de la vitesse visible (pixels par seconde à ce zoom, degrés par seconde de la rotation) et du temps que
   * prend une image sur cet appareil : image à chaque rafraîchissement d'écran quand ça bouge, 8 images par seconde à l'arrêt. */
  const FRAME_MIN = 16, FRAME_MAX = 125;
  function startMapLoop() {
    if (run.mapRaf || !run.mapOn) return;
    run.mapLast = performance.now(); run.mapInterval = FRAME_MIN;
    run.mapRaf = requestAnimationFrame(mapFrame);
  }
  function stopMapLoop() { if (run.mapRaf) cancelAnimationFrame(run.mapRaf); run.mapRaf = 0; }

  function mapFrame(now) {
    run.mapRaf = 0;
    if (!run.mapOn || !run.mapT || !viewOn('map')) return;
    run.mapRaf = requestAnimationFrame(mapFrame);
    const dtMs = now - run.mapLast;
    if (dtMs < run.mapInterval - 4) return;                       // cadence adaptative : on saute cette image
    run.mapLast = now;
    const t0 = performance.now(), dt = Math.min(0.25, dtMs / 1000);
    const M = PYR.map, map = M.map, p = store.profile, T = run.mapT;
    if (map._animatingZoom) return;                               // pendant le zoom animé, Leaflet déplace lui-même la carte
    // position : extrapolée depuis la dernière mesure, puis lissée (les corrections d'une mesure à l'autre s'absorbent)
    const pred = Math.min(p.length, T.s + T.v * Math.min(1.5, (t0 - T.at) / 1000));
    const prevS = run.mapS;
    run.mapS += (pred - run.mapS) * (1 - Math.exp(-dt / 0.25));
    // cap : celui de la route un peu en avance (la carte tourne avant le virage), avec une constante de temps de 0,3 s
    const ahead = PYR.nav.bearingAt(p, Math.min(p.length, run.mapS + 25));
    const prevA = run.mapAngle === null ? ahead : run.mapAngle;
    run.mapAngle = prevA + (((ahead - prevA + 540) % 360) - 180) * (1 - Math.exp(-dt / 0.3));
    layoutMap(run.mapAngle);
    // caméra : le cycliste est placé en arrière du centre de la partie visible (entre l'en-tête et les pastilles du bas), dans le sens de
    // la marche, pour voir plus de route devant lui
    const pad = run.mapPad || { top: 0, bottom: 0 }, visH = Math.max(120, (run.mapH || 300) - pad.top - pad.bottom);
    const hd = run.mapAngle * Math.PI / 180, k = (pad.top - pad.bottom) / 2 + 0.22 * Math.min(run.mapW || 300, visH);
    const want = { x: -Math.sin(hd) * k, y: Math.cos(hd) * k }, off = run.mapOff || (run.mapOff = { x: want.x, y: want.y });
    const e = 1 - Math.exp(-dt / 0.4);
    off.x += (want.x - off.x) * e; off.y += (want.y - off.y) * e;
    const ll = M.latLngAt(run.mapS);
    const moved = panCamera(map, ll, off);
    M.setGameMarkers(run.mapS, mixOthers(T.t + Math.min(1.2, (t0 - T.at) / 1000)));
    updateSock(run.mapS, T.t + Math.min(1.2, (t0 - T.at) / 1000));
    // la carte « settle » (tuiles, tracé) toutes les 0,5 s de déplacement continu, et à l'arrêt
    if (moved) { if (!run.mapMoveAt) run.mapMoveAt = now; else if (now - run.mapMoveAt > 500) { run.mapMoveAt = 0; map.fire('moveend'); } }
    else if (run.mapMoveAt) { run.mapMoveAt = 0; map.fire('moveend'); }
    // prochain pas : vitesse visible en pixels par seconde (zoom, latitude) et en degrés par seconde
    const mpp = 156543.03 * Math.cos(ll[0] * Math.PI / 180) / Math.pow(2, map.getZoom());
    const pxS = Math.abs(run.mapS - prevS) / Math.max(dt, 1e-3) / mpp, degS = Math.abs(run.mapAngle - prevA) / Math.max(dt, 1e-3);
    const visual = Math.max(pxS, 4 * degS), work = performance.now() - t0;
    run.mapEma = (run.mapEma || work) * 0.9 + work * 0.1;
    run.mapInterval = Math.min(FRAME_MAX, Math.max(FRAME_MIN, 1000 / Math.max(8, visual), 2.2 * run.mapEma));
  }

  /** Déplace la carte pour que le point soit à `off` du centre, au sous-pixel. Renvoie true si la carte a bougé. */
  function panCamera(map, ll, off) {
    const size = map.getSize();
    if (typeof map._rawPanBy !== 'function' || typeof map._getMapPanePos !== 'function') {   // volet interne indisponible : pas entier
      const c = map.latLngToContainerPoint(ll), dx = Math.round(c.x - size.x / 2 - off.x), dy = Math.round(c.y - size.y / 2 - off.y);
      if (!dx && !dy) return false;
      map.panBy([dx, dy], { animate: false });
      return true;
    }
    const p = map.project(ll), o = map.getPixelOrigin(), pane = map._getMapPanePos();
    const dx = p.x - o.x + pane.x - (size.x / 2 + off.x), dy = p.y - o.y + pane.y - (size.y / 2 + off.y);
    if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02) return false;
    if (Math.abs(dx) > size.x || Math.abs(dy) > size.y) { map.panBy([dx, dy], { animate: false }); return true; }   // très loin : déplacement complet
    map._rawPanBy(L.point(dx, dy));
    map.fire('move');
    return true;
  }

  /**
   * Orientation de la carte : angle (° , cap vers le haut de l'écran) ou null pour nord en haut. L'élément carte, tourné, est agrandi
   * jusqu'à sa diagonale et centré : aucun coin vide n'apparaît. Les interactions Leaflet ne sont pas corrigées de la rotation, d'où
   * la carte droite en mode libre.
   */
  function layoutMap(angle) {
    const el = PYR.map.map.getContainer(), box = V.mapBox, rot = angle !== null;
    const nowMs = performance.now();
    if (!run.mapDimAt || nowMs - run.mapDimAt > 500) { run.mapDimAt = nowMs; run.mapW = box.clientWidth; run.mapH = box.clientHeight; }   // mesures : pas à chaque image
    const w = run.mapW, h2 = run.mapH, key = rot ? w + 'x' + h2 : '';
    if (box.classList.contains('rot') !== rot) box.classList.toggle('rot', rot);
    if (V.mapNorth.hidden === rot) V.mapNorth.hidden = !rot;
    if (rot) {
      V.mapNorth.style.transform = `rotate(${-angle}deg)`;
      if (!V.mapAttr.firstChild) V.mapAttr.innerHTML = PYR.map.map.attributionControl.getContainer().innerHTML;
    }
    if (run.mapKey !== key) {
      run.mapKey = key;
      const s = el.style;
      if (rot) {
        const D = Math.ceil(Math.hypot(w, h2));
        s.right = s.bottom = 'auto'; s.width = s.height = D + 'px'; s.left = (w - D) / 2 + 'px'; s.top = (h2 - D) / 2 + 'px';
      } else { s.right = s.bottom = s.width = s.height = s.left = s.top = s.transform = ''; }
      PYR.map.map.invalidateSize({ animate: false });
    }
    if (rot) el.style.transform = `rotate(${-angle}deg)`;
    el.style.setProperty('--rot', rot ? `${angle}deg` : '0deg');    // les étiquettes et pastilles des marqueurs se contre-tournent (voir ride.css)
  }

  /* ---------- menu et feuilles ---------- */
  function openMenu() {
    const sess = run.sess;
    if (!sess) return;
    const c = cfg();
    const log = sess.planLog.map((p) => h('li', null, trad`${hmm(p.t)} · km ${km(p.s)} · ${p.reason} → arrivée ${hmm(p.tFinish)}`));
    const sp = sensorPanel({   // les deux réglages s'appliquent aussitôt
      alpha: (a) => { sess.cfg.altAlpha = a; render(sess.guidance()); },
      avg: (n) => { sess.cfg.powerAvg = n; render(sess.guidance()); },
    });
    const act = (label, cls, fn) => h('button', { class: 'btn ' + cls, type: 'button', onclick: () => { dlg.close(); fn(); } }, label);
    const dlg = D.modal({
      title: trad('Sortie'), wide: true,
      body: [
        h('div', { class: 'rd-btns' },
          act(run.paused ? trad('Reprendre') : 'Pause', '', () => togglePause()),
          act(trad('Recalculer le plan'), '', () => replan(trad('à la demande'))),
          act(trad('Terminer'), 'danger', () => confirmEnd())),
        h('p', { class: 'rd-note' }, run.paused ? trad('En pause : alertes et recalculs automatiques suspendus.') : trad('Pause : suspend les alertes et les recalculs automatiques.')),
        rowEl(trad('Mises à jour météo'), selectEl([[5, trad('toutes les 5 min')], [15, trad('toutes les 15 min')], [30, trad('toutes les 30 min')], [60, trad('toutes les 60 min')]], c.weatherMin, (v) => { store.set('ride.cfg.weatherMin', Number(v)); if (run.wxNextT !== undefined) run.wxNextT = sess.t + Number(v) * 60; })),
        h('div', { class: 'rd-checks' },
          checkEl(trad('Recalcul automatique'), c.auto && !run.paused, (v) => { store.set('ride.cfg.auto', v); sess.cfg.auto = v; }),
          checkEl(trad('Bips'), c.sound, (v) => { store.set('ride.cfg.sound', v); if (v) Sx.alerts.unlock(); }),
          checkEl('Vibrations', c.vibrate, (v) => store.set('ride.cfg.vibrate', v)),
          checkEl(trad('Voix'), c.voice, (v) => { store.set('ride.cfg.voice', v); if (v) Sx.alerts.unlock(); })),
        h('div', { class: 'rd-checks' },
          checkEl(trad('Profil d\'élévation sur la carte'), c.mapProfile, (v) => { store.set('ride.cfg.mapProfile', v); render(sess.guidance()); }),
          ),
        rowEl(trad('Consigne (vue Puissance)'), selectEl(POWER_VIEWS, c.powerView === 'dial' ? 'dial' : 'gauge', (v) => { store.set('ride.cfg.powerView', v); render(sess.guidance()); })),
        rowEl(trad('Fond de carte'), selectEl(baseOptions(), baseMapId(), (v) => setBaseMap(v))),
        rowEl(trad('Sensibilité'), selectEl(Object.entries(SENS_LABEL), c.sens, (v) => { store.set('ride.cfg.sens', v); sess.cfg.sens = v; })),
        rowEl(trad('Lissage de l\'écart'), selectEl([[5, '5 s'], [8, '8 s'], [12, '12 s'], [20, '20 s']], c.gapTau, (v) => { store.set('ride.cfg.gapTau', Number(v)); sess.cfg.gapTau = Number(v); })),
        rowEl(trad('Forme du plan (% de mes capacités)'), h('span', { class: 'rd-inline' }, (() => {
          const m = marginEl((v) => {
            if (run.base) run.base.margin = 1 - v / 100;                    // les recalculs de la sortie repartent de cette base
            dlg.close();
            replan(trad`forme à ${v} %`);
          });
          m.disabled = store.state.perf.formRef === 'form';                 // W′bal suit le profil ajusté au départ : la forme est figée pendant la sortie
          return m;
        })(), trad(' %'))),
        h('p', { class: 'rd-note' }, store.state.perf.formRef === 'form'
          ? trad('W′bal suit le profil ajusté à la forme du départ : pour la changer en cours de sortie, choisis le profil de l\'athlète à 100 % dans la préparation.')
          : trad('Changer la forme recalcule aussitôt le plan du reste du parcours ; W′bal reste lu sur le profil de l\'athlète à 100 %.')),
        h('h4', null, trad('Capteurs')),
        sp.gps, ...sp.pwr, sp.avg, sp.alt, ...sp.hr,
        h('h4', null, trad('Plans successifs')), h('ol', { class: 'rd-events' }, ...log),
        run.demo ? h('div', null, h('h4', null, run.demo.replay ? trad('Mode démo : sortie rejouée') : trad('Mode démo')),
          h('div', { class: 'rd-btns' },
            run.demo.replay ? null : h('button', { class: 'btn', type: 'button', onclick: () => { run.demo.mood(-0.25, 120); D.toast(trad('Coup de mou : −25 % pendant 2 min.')); } }, trad('Coup de mou')),
            run.demo.replay ? null : h('button', { class: 'btn', type: 'button', onclick: () => { run.demo.mood(0.3, 60); D.toast(trad('Attaque : +30 % pendant 1 min.')); } }, trad('Attaque')),
            h('button', { class: 'btn', type: 'button', onclick: () => { Sx.alerts.unlock(); notify('eat', trad('Test des alertes'), true); } }, trad('Tester les alertes'))),
          rowEl(trad('Vitesse du temps'), selectEl(SPEEDS.map((x) => [x, '×' + x]), run.demoSpeed, (v) => {
            const now = Date.now(), el = (now - run.demoWall) / 1000 * run.demoSpeed;
            run.demoSpeed = Number(v); run.demoWall = now - el / run.demoSpeed * 1000;   // le temps écoulé ne saute pas
          }))) : null,
      ],
      actions: [{ label: trad('Fermer') }],
    });
    return dlg;
  }

  /* ---------- poches sur la carte ---------- */
  function togglePockets(open) {
    const on = open === undefined ? V.pockets.hidden : open;
    if (on && run.mode !== 'live') return;
    V.pockets.hidden = !on;
    run.pkSig = '';
    clearTimeout(run.pkTimer);
    document.removeEventListener('pointerdown', pocketsOutside, true);
    if (on) { armPockets(); document.addEventListener('pointerdown', pocketsOutside, true); }
    if (on && run.sess) renderPockets(run.sess.guidance());
  }

  const POCKETS_MS = 15000;                    // les poches se referment seules après ce délai sans prise
  function armPockets() { clearTimeout(run.pkTimer); run.pkTimer = setTimeout(() => togglePockets(false), POCKETS_MS); }
  /** Un toucher hors de la vignette la ferme (la pastille « Manger / Boire » de l'en-tête, elle, l'ouvre et la ferme par son propre clic). */
  function pocketsOutside(e) {
    if (V.pockets.contains(e.target) || V.nutPill.contains(e.target)) return;
    togglePockets(false);
  }

  /** Liste des aliments et boissons des poches : un clic mange ou boit une gorgée. Reconstruite seulement quand son contenu change. */
  function renderPockets(g) {
    if (V.pockets.hidden || !run.sess) return;
    const st = g.fuelStatus, r = run.rem;
    const foods = Fu.FOOD_IDS.filter((k) => st.stock[k] > 0);
    const sig = JSON.stringify([foods.map((k) => st.stock[k]), st.containers.map((c) => Math.round(c.vol * 1000)), r && r.eat ? [r.eat.kind, r.eat.inS <= 0] : 0, r && r.drink ? r.drink.inS <= 0 : 0]);
    if (run.pkSig === sig) return;
    run.pkSig = sig;
    const item = (cls, label, sub, fn, disabled) => h('button', { class: 'rd-pk-item ' + cls, type: 'button', disabled: !!disabled, onclick: fn }, h('span', { class: 'nm' }, label), h('span', { class: 'q' }, sub));
    const eatNow = r && r.eat && !r.eat.deferred && r.eat.inS <= 0 ? r.eat.kind : null;
    const list = [h('div', { class: 'rd-pk-sec first' }, trad('Manger'))];
    if (!foods.length) list.push(h('div', { class: 'rd-pk-none' }, trad('Plus rien à manger dans les poches.')));
    for (const k of foods) list.push(item(eatNow === k ? 'rec' : '', FOOD_LABEL[k], '× ' + st.stock[k], () => { armPockets(); takeFood(k); }));
    list.push(h('div', { class: 'rd-pk-sec' }, trad('Boire une gorgée')));
    const drinkNow = r && r.drink && !r.drink.deferred && r.drink.inS <= 0;
    if (!st.containers.length) list.push(h('div', { class: 'rd-pk-none' }, trad('Aucun bidon emporté.')));
    st.containers.forEach((c) => list.push(item(drinkNow && c.vol >= 0.001 ? 'rec' : '', `${SLOT_LABEL[Fu.SLOTS.indexOf(c.type) >= 0 ? c.i : 0] || c.type} · ${(Fu.MIXES[c.mix] || {}).label || c.mix}`, `${U.fmt(c.vol, 2)} L`,
      () => { armPockets(); takeDrink(c.i); }, c.vol < 0.001)));
    D.clear(V.pockets);
    V.pockets.append(...list);
  }

  function openFood() {
    const sess = run.sess;
    if (!sess) return;
    const f = sess.fuel, st = Fu.status(f);
    const body = [h('h4', null, trad('Manger'))];
    const foods = h('div', { class: 'rd-btns wrap' });
    for (const k of Fu.FOOD_IDS) foods.append(h('button', { class: 'btn', type: 'button', onclick: () => { takeFood(k); dlg.close(); } }, `${FOOD_LABEL[k]} (${st.stock[k]})`));
    body.push(foods, h('h4', null, trad('Boire une gorgée')));
    const cs = h('div', { class: 'rd-btns wrap' });
    st.containers.forEach((c) => cs.append(h('button', { class: 'btn', type: 'button', disabled: c.vol < 0.001, onclick: () => { takeDrink(c.i); dlg.close(); } },
      `${SLOT_LABEL[Fu.SLOTS.indexOf(c.type) >= 0 ? c.i : 0] || c.type} · ${(Fu.MIXES[c.mix] || {}).label || c.mix} · ${U.fmt(c.vol, 2)} L`)));
    body.push(cs, h('h4', null, trad('Ravitaillement')), h('div', { class: 'rd-btns wrap' },
      h('button', { class: 'btn', type: 'button', onclick: () => { sess.refill(); D.toast(trad('Bidons remplis.')); dlg.close(); } }, trad('Remplir les bidons')),
      h('button', { class: 'btn', type: 'button', onclick: () => { sess.addFood('gel', 1); D.toast(trad('+1 gel dans les poches')); dlg.close(); } }, trad('+1 gel reçu')),
      h('button', { class: 'btn', type: 'button', onclick: () => { sess.addFood('bar', 1); D.toast(trad('+1 barre dans les poches')); dlg.close(); } }, trad('+1 barre reçue'))));
    const dlg = D.modal({ title: trad('Alimentation'), wide: true, body, actions: [{ label: trad('Fermer') }] });
  }

  /* ======================================================================
   * Fin, sauvegarde, reprise
   * ====================================================================== */
  function saveSession() {
    const sess = run.sess;
    if (!sess) return;
    run.lastSave = sess.t;
    try {
      PYR.kv.setItem(SESSION_KEY, JSON.stringify({
        session: sess.pack(), coach: { lastEat: run.coach.lastEat, lastDrink: run.coach.lastDrink }, demo: !!run.demo, savedAt: Date.now(),
        mix: run.mix ? PYR.rideMixed.pack(run.mix) : null,
        fc0: run.fc0 ? { s: Array.from(run.fc0.s, (x) => Math.round(x)), G: Array.from(run.fc0.G, (x) => Math.round(x * 1000) / 1000), hyd: Array.from(run.fc0.hyd, (x) => Math.round(x * 1000) / 1000) } : null,
      }));
    } catch (e) { console.warn('Sauvegarde de la sortie impossible', e); }
  }
  function readSaved() { try { const r = PYR.kv.getItem(SESSION_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function clearSaved() { try { PYR.kv.removeItem(SESSION_KEY); } catch (e) { /* rien */ } }

  function renderResume() {
    const d = readSaved();
    const on = !!(d && d.session && !d.demo && run.mode === 'prep');
    V.R.notice(on ? V.resume : null);
    if (on) setTxt(V.resumeTxt, trad`Interrompue à ${hmm(d.session.t)} (${km(d.session.S[0] !== undefined ? d.session.S.reduce((a, b) => a + b, 0) / 10 : 0)} km), enregistrée à ${new Date(d.savedAt).toLocaleTimeString(trad.locale, { hour: '2-digit', minute: '2-digit' })}.`);
  }

  function resumeSession() {
    const d = readSaved();
    if (!d || !d.session) return;
    let base;
    try { base = sessionBase(d.session.startMs); } catch (e) { D.toast(e.message, 'error'); return; }
    const st = store.state, rider = st.rider;
    const sess = R.createSession({
      course: base.course, setup: base.setup, athlete: sessionAthlete(base), mass: Number(rider.weight) || 72, kit: d.session.kit, gut: d.session.gut || 0,
      tempC: Number(st.env.temperature), startMs: d.session.startMs, cfg: Object.assign({}, st.ride.cfg), physio: physioCard(base),
    });
    if (!sess.restore(d.session)) { D.toast(trad('Sortie illisible.'), 'error'); return; }
    if (!sess.plan) { D.toast(trad('Plan introuvable dans la sauvegarde.'), 'error'); return; }
    run.base = base; run.sess = sess; run.demo = null;
    run.plan = sess.plan0 || sess.plan;
    run.nut = Nu.planNutrition({
      P: run.plan.P, dur: run.plan.tFinish - run.plan.t0, mass: sess.mass, cp: base.athlete.cp, ftp: base.athlete.ftp, tempC: sess.tempC, gut: d.session.gut || 0, kit: d.session.kit,
    });
    run.coach = Nu.createCoach(run.nut);
    run.coach.restore(d.coach);
    run.mix = d.mix ? PYR.rideMixed.unpack(d.mix, mixOptions(base, d.mix.n)) : null;   // les coureurs virtuels sont rattrapés en quelques tours d'horloge
    const f0 = d.fc0;
    run.fc0 = f0 && Array.isArray(f0.s) && f0.s.length > 1 ? { s: Float32Array.from(f0.s), G: Float32Array.from(f0.G), hyd: Float32Array.from(f0.hyd) } : null;
    run.power.length = 0; run.fix.length = 0; run.cads.length = 0;
    if (!run.gpsOn) toggleGps();
    // les capteurs connus se reconnectent tout seuls, sans liste de choix (si le navigateur le permet)
    if (Sx.power.canReconnect && Sx.power.state === 'off') reconnectKnown('power');
    if (Sx.hr.canReconnect && Sx.hr.state === 'off') reconnectKnown('hr');
    enterLive();
  }

  /** Fin de la sortie : écran de bilan et export. */
  function finish(manual) {
    const sess = run.sess;
    if (!sess || run.mode !== 'live') return;
    clearInterval(run.timer); run.timer = null;
    liveFinish(sess);
    detachMap();
    Sx.wake.release();
    if (run.gpsOn) { Sx.gps.stop(); run.gpsOn = false; run.lastFix = null; }
    clearSaved();
    mixTick(sess);                                               // dernier passage (arrivée) du cycliste
    if (!manual && !run.mix) notify('info', trad('Arrivée. Bien joué !'), true);   // avec le défi, l'annonce de l'arrivée donne la place
    run.mode = 'done';
    buildDone();
    setMode('done');
    if (run.mix) finishMix();
  }

  /** Bilan du défi : les coureurs virtuels finissent leur course (par petites tranches de calcul), puis les classements s'affichent. */
  function finishMix() {
    const m = run.mix, sess = run.sess;
    const step = () => {
      if (run.mix !== m || run.mode !== 'done') return;
      const done = PYR.rideMixed.finishAll(m, 25);
      PYR.rideMixed.update(m, sess, 0);
      if (!done) { setTimeout(step, 0); return; }
      renderDoneMix();
    };
    step();
  }

  function renderDoneMix() {
    const m = run.mix, sess = run.sess;
    if (!m || !V.doneMix) return;
    const Mx = PYR.rideMixed, CV = PYR.classifView, nm = Mx.names(m), name = (id) => (nm.get(id) ? nm.get(id).name : id);
    const sd = Mx.standings(m, sess), me = sd.general.find((x) => x.id === 'me');
    D.clear(V.doneMix);
    const tb = h('tbody');
    for (const x of sd.general) {
      tb.appendChild(h('tr', { class: x.id === 'me' ? 'me' : '' },
        h('td', null, String(x.rank)), h('td', null, h('span', { class: 'dot', style: { background: (nm.get(x.id) && nm.get(x.id).color) || ME_COLOR } }), name(x.id)),
        h('td', null, x.time !== null ? hmm(x.time) : '–')));
    }
    V.doneMix.append(
      h('h3', null, trad`Défi : tu termines ${CV.ordinal(me ? me.rank : 0)} sur ${sd.general.length}`),
      CV.scrollable(h('div', { class: 'table-wrap' }, h('table', { class: 'simple num leaderboard' }, h('thead', null, h('tr', null, ...['#', trad('Cycliste'), trad('Temps')].map((x) => h('th', null, x)))), tb)), sd.general.length),
      PYR.classif.active(m.cps) ? CV.block(m.cps, sd, { name, meId: 'me', full: true }) : null);
  }

  function buildDone() {
    const sess = run.sess, T = sess.track(), n = T.n;
    D.clear(V.done);
    let work = 0, np = 0;
    for (let k = 0; k < n; k++) work += T.P[k];
    if (n >= 30) {
      let acc = 0, s4 = 0, cnt = 0;
      for (let k = 0; k < n; k++) { acc += T.P[k]; if (k >= 30) acc -= T.P[k - 30]; if (k >= 29) { const m = acc / 30; s4 += m * m * m * m; cnt++; } }
      np = Math.pow(s4 / cnt, 0.25);
    }
    const g = sess.guidance();
    const tile = (l, v) => D.stat(l, v);
    const plan0 = sess.plan0;
    const wmin = (() => { let w = sess.athlete.w0, mn = w; for (let k = 0; k < n; k++) { w = PYR.physio.wbalStep(w, T.P[k], sess.athlete.cp, sess.athlete.w0, 1, sess.athlete.recF); if (w < mn) mn = w; } return mn; })();
    const done = sess.s >= sess.course.length - 50;
    V.done.append(h('div', { class: 'rd-card' },
      h('h3', null, done ? trad('Sortie terminée') : trad('Sortie arrêtée')),
      h('div', { class: 'stats' },
        tile(trad('Temps'), hmm(n)), tile('Distance', km(sess.s) + ' km'),
        tile(trad('Plan de départ'), plan0 ? hmm(plan0.tFinish) : '–'), tile(trad('Écart'), plan0 && done ? U.fmtDelta(n - plan0.tFinish) : '–'),
        tile(trad('Puissance moy.'), n ? Math.round(work / n) + ' W' : '–'), tile(trad('Puissance norm.'), np ? Math.round(np) + ' W' : '–'),
        tile(trad('W′ minimal'), Math.round(wmin / sess.athlete.w0 * 100) + trad(' %')), tile(trad('Glycogène final'), g ? Math.round(g.energy * 100) + trad(' %') : '–'),
        tile(trad('Recalculs'), Math.max(0, sess.planLog.length - 1) + ''), tile(trad('Prises'), sess.intakes.length + ''),
        ...(g && g.fuelStatus && g.fuelStatus.phys ? [
          tile(trad('Temp. centrale max'), U.fmt(g.fuelStatus.phys.maxTc, 1) + ' °C'), tile(trad('Glycémie min.'), U.fmt(g.fuelStatus.phys.minGlu, 1) + ' mmol/L'),
          tile(trad('Sueur'), U.fmt(g.fuelStatus.phys.sweatL, 1) + ' L'), tile(trad('Glucides brûlés'), Math.round(g.fuelStatus.phys.choTot) + ' g'),
          tile('PC effective finale', Math.round(g.fuelStatus.phys.cpK * 100) + trad(' %')),
          // recalage par la FC : FC de repos et max apprises, à reporter dans la carte athlète (page Athlète) si elles se confirment
          ...(g.fuelStatus.phys.hrFit && g.fuelStatus.phys.hrFit.n >= 600 ? [tile(trad('FC repos / max recalées'), `${Math.round(g.fuelStatus.phys.hrFit.HRrest)} / ${Math.round(g.fuelStatus.phys.hrFit.HRmax)} bpm`)] : [])] : [])),
      h('h4', null, trad('Enregistrer l\'activité')),
      h('p', { class: 'rd-note' }, trad('Un point par seconde : position, altitude, distance, vitesse, puissance, cardio, cadence, W′bal et glycogène dépensé (cardio et cadence s\'ils étaient mesurés).')),
      h('div', { class: 'rd-btns' }, ...PYR.activityExport.FORMATS.map((fm, i) => h('button', { class: 'btn' + (i === 0 ? ' primary' : ''), type: 'button', title: fm.hint, onclick: () => exportActivity(fm.id) }, fm.label))),
      h('ul', { class: 'rd-export-hints' }, ...PYR.activityExport.FORMATS.map((fm) => h('li', null, h('strong', null, fm.label), trad(' : ') + fm.hint))),
      h('div', { class: 'rd-btns' },
        h('button', { class: 'btn', type: 'button', onclick: () => newRide() }, trad('Nouvelle sortie')))));
    V.doneMix = h('div', { class: 'rd-card rd-done-mix', hidden: !run.mix }, h('p', { class: 'rd-note' }, trad('Calcul des arrivées des coureurs virtuels…')));
    V.done.append(V.doneMix);
  }

  /** Enregistre l'activité dans l'un des formats d'activity-export.js (FIT, TCX, GPX, CSV). */
  function exportActivity(id) {
    const sess = run.sess;
    if (!sess) return;
    if (sess.t < 2) { D.toast(trad('Sortie trop courte pour être enregistrée.'), 'error'); return; }
    try {
      const out = PYR.activityExport.build(sess, id, trad`Sortie du ${new Date(sess.startMs).toLocaleDateString(trad.locale)}`);
      D.download(out.filename, new Blob([out.data], { type: out.mime }), out.mime);
    } catch (e) {
      console.error(e);
      D.toast(trad('Export impossible : ') + e.message, 'error');
    }
  }

  /* ======================================================================
   * Page
   * ====================================================================== */
  function setMode(m) {
    V.live.hidden = m !== 'live'; V.done.hidden = m !== 'done';
    document.body.dataset.ride = m;                              // « prep » : la ligne (rouler.js) ; sinon la sortie ou son bilan, plein écran
    V.R.rest(m !== 'prep');
    V.scroll.scrollTop = 0;
  }
  /** Du bilan à la ligne. */
  function newRide() { run.mode = 'prep'; run.sess = null; run.demo = null; run.mix = null; setMode('prep'); renderPrep(); }

  function build() {
    const root = $('#ride');
    D.clear(root);
    V.root = root;
    V.top = h('header', { class: 'rd-top' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => newRide() }, svgOf(ICON.retour), trad('Rouler')));
    buildPrep(); buildLive();
    V.done = h('section', { class: 'rd-done', hidden: true });
    V.col = h('div', { class: 'rd-col' }, V.live, V.done);
    V.scroll = h('div', { class: 'rd-scroll' }, V.col);
    root.append(V.top, V.scroll);
  }

  const T = {
    init() {
      const rs = store.state.ride;
      if (!rs) return;
      build();
      PYR.cloud.onChange(() => { if (run.mode === 'prep') renderCloud(); });
      LC.load();
      composeSelection();
      renderPickers(); renderCloud();
      pullFromCloud(false);                                       // la bibliothèque est relue dans Dropbox à l'ouverture
      // le parcours, l'athlète et le vélo se créent et se modifient sur d'autres pages : on les relit au retour sur celle-ci
      const again = () => { if (run.mode !== 'prep') return; LC.load(); composeSelection(); renderPickers(); renderRoutes(); renderCloud(); renderPrep(); V.R.render(true); };
      window.addEventListener('pageshow', (e) => { if (e.persisted && run.mode === 'prep') PYR.kv.refresh().then(again, again); });
      window.addEventListener('pyr:kv', (e) => { if (e.detail && e.detail.key === 'paceyourride.library.v1') again(); });      // relue depuis les réglages, ou écrite par une autre page
      ['profile', 'rider', 'bike', 'env', 'perf', 'weather', 'surfaces', 'winds'].forEach((e) => store.on(e, () => { if (run.mode === 'prep' && document.body.dataset.tab === 'ride') renderPrep(); }));
      // la référence de W′bal est inscrite dans le plan : un plan repris de la page Pacing optimal est repris à nouveau, les autres sont signalés périmés (empreinte)
      store.on('formref', () => {
        if (run.mode !== 'prep') return;
        const info = store.state.ride.planInfo;
        if (info && info.source === 'perf' && store.plan && !store.planStale) adoptPerfPlan(true);
        if (document.body.dataset.tab === 'ride') renderPrep();
      });
      window.addEventListener('pagehide', () => { if (run.mode === 'live') saveSession(); });
      // flèches gauche et droite : vue précédente ou suivante
      document.addEventListener('keydown', (e) => {
        if (run.mode !== 'live' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.target.closest('input, select, textarea, .modal')) return;
        e.preventDefault();
        setView(run.view + (e.key === 'ArrowRight' ? 1 : -1), 'smooth');
      });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && run.mode === 'live') saveSession(); });
      window.addEventListener('resize', () => {
        if (run.mode === 'live' && run.sess) { setView(run.view, true); render(run.sess.guidance()); }
        else if (run.mode === 'prep' && document.body.dataset.tab === 'ride') renderPrep();
      });
    },
    onShow() {
      clearInterval(run.bleTimer);
      run.bleTimer = setInterval(() => { if (document.body.dataset.tab === 'ride') renderSensors(); }, 1000);
      if (run.mode === 'prep') { run.base = null; run.segPlan = null; loadStoredPlan(); renderPrep(); }
      else if (run.mode === 'live' && run.sess) render(run.sess.guidance());
      document.body.dataset.ride = run.mode;
    },
    onHide() { detachMap(); /* la sortie continue en arrière-plan ; la carte retourne à la page */ },
    /** Le plan de la page Pacing optimal devient celui de la sortie (appelé par tab-perf.js dès qu'il est calculé). */
    adoptPerfPlan,
    /** Plan enregistré avec le projet, s'il correspond encore au parcours, à l'athlète et au vélo (fantôme du jeu sur une autre page). */
    savedPlan() {
      return PYR.planLink.saved();
    },
    /** Pour les tests de l'interface : accès à l'état. */
    _run: run,
  };

  PYR.tabRide = T;
})(globalThis.PYR = globalThis.PYR || {});
