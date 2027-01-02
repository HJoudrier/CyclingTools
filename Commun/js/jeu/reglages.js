/* author : Hugo Joudrier-Faure */
/* Wattlas — les réglages du jeu, communs au menu d'avant course (reglages-vue.js : écran de jeu, et engrenage de toutes les pages) et au menu « Pause et réglages » de la course (menu-course.js).
 * Une seule valeur par réglage, là où la course la lit déjà : changée d'un côté, elle l'est de l'autre.
 *   - état du jeu de la route (store.js, clé JEU du stockage) : éléments de l'écran, sensations, pilotage, vitesse du temps, ralentis ;
 *   - mémoire de la piste (piste-jeu.js, clé PISTE) : vitesse du temps, ralentis ;
 *   - petites valeurs de l'appareil (KEYS) : qualité, résolution, créatures, sons, secousses, caméra, inclinaison.
 * Avant la course, store.js n'est pas chargé : get et set lisent et écrivent son enregistrement ; pendant la course, c'est lui qui écrit, et adopt()
 * reprend ce qu'il a changé quand la course se ferme. Le style, le casque VR et le reste de la partie sont dans partie.js. Sans DOM. */
(function (PYR) {
  'use strict';

  const JEU = 'paceyourride.jeu3dr.v1', PISTE = 'paceyourride.piste.v1';
  const KEYS = { quality: 'pyr.realiste.qualite', limit: 'pyr.realiste.plafond', details: 'pyr.realiste.details', scale: 'pyr.realiste.resolution', stats: 'pyr.realiste.images', creatures: 'pyr.realiste.creatures', voices: 'pyr.realiste.commentaires', coach: 'pyr.realiste.entrainement', shake: 'pyr.realiste.sensations',
    mute: 'pyr.view3d.muet', tilt: 'pyr.inclinaison', camRoute: 'pyr.camera.route', camPiste: 'pyr.camera.piste' };

  /** Éléments du HUD qu'on peut masquer, dans l'ordre du menu. court : nom sur une pastille ; off : masqué d'office (store.js, ui.hud3d). */
  const WIDGETS = [
    { id: 'hr', court: trad('Cœur'), label: trad('Fréquence cardiaque') }, { id: 'power', court: trad('Puissance'), label: trad('Puissance') }, { id: 'draft', court: trad('Abri'), label: trad('Abri (watts économisés)') },
    { id: 'speed', court: trad('Vitesse'), label: trad('Vitesse') }, { id: 'grade', court: trad('Pente'), label: trad('Pente') }, { id: 'togo', court: 'Distance', label: trad('Distance (parcourue ou restante)') },
    { id: 'dials', court: trad('Compteurs du bas'), label: trad('Compteurs du bas (effort, réserves, Accélérer, Freiner)') }, { id: 'rank', court: trad('Ta place'), label: trad('Ta place dans la course') },
    { id: 'time', court: trad('Temps de course'), label: trad('Temps de course'), off: true }, { id: 'point', court: trad('Prochain point'), label: trad('Prochain point (sprint, sommet, arrivée)'), off: true }, { id: 'wx', court: trad('Météo'), label: trad('Météo à ta position'), off: true },
    { id: 'banner', court: trad('Alertes'), label: trad('Alertes de course (fringale, chute, W′ épuisé…)') },
  ];
  /** Sensations : actives par défaut. */
  const FEEL = [
    { id: 'redEdge', court: trad('Bord rouge à bout de souffle'), label: trad('Bord de l\'écran rouge qui bat au rythme du cœur quand l\'anaérobie se vide (téléphone)') },
    { id: 'vibe', court: trad('Vibrations du téléphone'), label: trad('Vibrations (téléphone Android : battements, bas-côté, chute, freinage)') },
  ];
  /** Qualités du monde 3D (VirtualRide3DRealiste/monde/js/quality.js) ; '' : celle qui convient à l'appareil. */
  const QUALITY = [['', trad('Selon l’appareil')], ['mobile', 'Mobile'], ['portable', trad('Portable')], ['moyenne', trad('Moyenne')], ['haute', trad('Haute')], ['ultra', 'Ultra']];
  /** Caméras de la route (cameras.js) et du vélodrome (velodrome-camera.js). */
  const CAMERAS = {
    route: [['chase', trad('Poursuite')], ['tv', trad('Moto TV')], ['heli', trad('Hélicoptère')], ['rider', trad('Vue cycliste')], ['roadside', trad('Bord de route')], ['drone', 'Drone'], ['auto', trad('Réalisation automatique')]],
    piste: [['chase', trad('Poursuite')], ['infield', trad('Centre de la piste')], ['stands', trad('Tribunes')], ['tv', trad('De face')], ['cable', trad('Caméra volante')], ['rider', trad('Vue cycliste')], ['auto', trad('Réalisation automatique')]],
  };
  const PISTE_SPEEDS = [1, 2, 5, 10];

  /* ---------- lecture et écriture ---------- */

  const text = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const keep = (key, v) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch (e) { /* stockage indisponible */ } };
  const parse = (s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
  /** Case à cocher de l'appareil : '1' ou '0', def tant qu'on n'y a pas touché. */
  const flag = (key, def) => { const v = text(key); return v === null ? def : v === '1'; };

  /** La page a elle-même le jeu de la route ouvert (VirtualRide3DRealiste/) : c'est son état qui fait foi, et lui qui écrit. */
  const live = () => (PYR.store && PYR.storageNs + '.v1' === JEU ? PYR.store : null);
  let memo = { raw: null, obj: {} };
  /** L'enregistrement du jeu de la route ; relu seulement s'il a changé (il contient tout le parcours). */
  function jeu() {
    const raw = PYR.kv.getItem(JEU);
    if (raw !== memo.raw) memo = { raw, obj: parse(raw) };
    return memo.obj;
  }
  function get(path, def) {
    const v = path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), live() ? live().state : jeu());
    return v === undefined || v === null ? def : v;
  }
  function set(path, value) {
    if (live()) { live().set(path, value); return; }
    const keys = path.split('.'), last = keys.pop(), root = jeu();
    let o = root;
    for (const k of keys) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
    o[last] = value;
    memo.raw = JSON.stringify(root);
    try { PYR.kv.setItem(JEU, memo.raw); } catch (e) { /* stockage plein ou indisponible */ }
  }
  const pisteGet = () => parse(text(PISTE));
  const pisteSet = (patch) => keep(PISTE, JSON.stringify(Object.assign(pisteGet(), patch)));

  /** La course se ferme (W : le PYR de sa page) : ses derniers changements reviennent ici sans attendre leur écriture sur le disque. */
  function adopt(W) {
    if (!W || !W.store || !W.kv) return;
    W.store.saveNow();
    const raw = W.kv.getItem(JEU);
    if (raw) PYR.kv.setItem(JEU, raw);
  }

  /* ---------- la qualité du monde 3D, et ses réglages détaillés (graphismes.js) ---------- */

  let phone = null;
  /** Ce que cet appareil prend de lui-même. Le nom de la carte graphique ne sert qu'aux consoles portables, à écran tactile : inutile d'ouvrir un contexte ailleurs. */
  function device() {
    if (phone) return phone;
    const N = globalThis.navigator || {}, d = { ua: N.userAgent || '', touch: N.maxTouchPoints || 0, gpu: '' };
    if (d.touch > 1 && globalThis.document) try {
      const gl = document.createElement('canvas').getContext('webgl2'), x = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (gl) d.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      const lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    } catch (e) { /* nom masqué */ }
    return phone = PYR.graphismes.autoQuality(d);
  }

  /** o : { style, piste, vr }. custom : des réglages détaillés en service ; aside : mis de côté après un chargement qui n'a pas abouti ; kept : il y en a, en service ou non. */
  function graphics(o) {
    const Gr = PYR.graphismes, saved = text(KEYS.quality) || '', limit = text(KEYS.limit), d = Gr.read(text(KEYS.details)), known = Gr.RANKS.includes(saved) ? saved : device();
    const c = Gr.context({ quality: known, style: o.style, piste: o.piste, vr: o.vr });
    return { saved, c, d, custom: d.on && !limit, aside: d.on && !!limit, kept: Object.keys(d.own).length > 0 };
  }
  const details = (on, own) => { keep(KEYS.details, Object.keys(own).length ? JSON.stringify({ on, own }) : null); keep(KEYS.limit, null); };

  function quality(o) {
    const g = graphics(o), name = (QUALITY.find(([id]) => id === g.saved) || QUALITY[0])[1];
    return { sec: 'affichage', id: 'qualite', kind: 'choix', graph: true, name: trad('Qualité graphique'), value: g.custom ? 'perso' : g.saved, list: g.kept ? QUALITY.concat([['perso', trad('Personnalisée')]]) : QUALITY,
      say: g.aside ? trad('Tes réglages détaillés sont de côté : le dernier chargement n’a pas abouti. Allège-les, ou choisis « Personnalisée » pour réessayer.') : g.custom ? trad`Tes réglages détaillés, à partir de : ${name}.`
        : trad('Mobile et Portable pour un téléphone ou une console ; les autres pour une carte graphique.'),
      set(v) { if (v !== 'perso') keep(KEYS.quality, v || null); details(v === 'perso', g.d.own); } };
  }

  /** Les réglages détaillés : un titre par groupe, puis une ligne par réglage. En changer un part de la qualité en cours, sauf si des réglages personnels sont déjà en service. */
  function graphicsList(o) {
    const Gr = PYR.graphismes, g = graphics(o), L = [], own = g.custom || g.aside ? g.d.own : {};
    const WHY = { leger: trad('Seulement avec le moteur léger : Mobile, Portable ou style Animé.'), complet: trad('Demande le style Réaliste et au moins la qualité Moyenne.'), haute: trad('Demande le style Réaliste et au moins la qualité Haute.') };
    for (const [gid, label] of Gr.GROUPS) {
      const items = Gr.ITEMS.filter((it) => it.g === gid && Gr.shown(it, g.c));
      if (items.length) L.push({ sec: 'affichage', graph: true, head: label });
      for (const it of items) {
        const lacks = Gr.lacks(it, g.c), list = Gr.choices(it, g.c), base = Gr.preset(it, g.c), mine = own[it.id], cost = trad`Demande surtout : ${[...it.cost].map((k) => Gr.COST[k]).join(', ')}.`;
        L.push({ sec: 'affichage', graph: true, id: 'g-' + it.id, kind: 'choix', name: it.name, say: lacks ? WHY[lacks] : it.say ? `${it.say} ${cost}` : cost, list, value: lacks ? null : list.some(([v]) => v === mine) ? mine : base, off: lacks ? () => true : undefined,
          set(v) { const next = Object.assign({}, own); if (v === base) delete next[it.id]; else next[it.id] = v; details(true, next); } });
      }
    }
    return L;
  }

  /* ---------- la liste ---------- */

  /**
   * Les réglages, avant la course et pendant. o : { details (les réglages graphiques détaillés, à la place des autres), style, vr, piste (vélodrome), phone (écran de téléphone), touch (écran tactile), vibrate (l'appareil vibre), trainer (home trainer) }.
   * Chacun : { sec: 'affichage' | 'pilotage' | 'temps' | 'son', id, name, say, kind: 'oui' (value, set(bool)) | 'choix' (list: [[id, nom]], value, set(id))
   * | 'cases' (list: [[id, nom, actif]], set(id, bool)) }, ou un titre { sec, head }.
   */
  function list(o) {
    if (o.details) return [quality(o), ...graphicsList(o)];
    const L = [], piste = !!o.piste, road = !piste;
    const oui = (sec, id, name, say, value, f) => L.push({ sec, id, kind: 'oui', name, say, value: !!value, set: f });
    const choix = (sec, id, name, say, value, opts, f) => L.push({ sec, id, kind: 'choix', name, say, value, list: opts, set: f });
    const box = (sec, id, name, say, key, def) => oui(sec, id, name, say, flag(key, def), (v) => keep(key, v ? '1' : '0'));
    const head = (sec, t) => L.push({ sec, head: t });
    const cases = (sec, id, name, items) => L.push({ sec, id, kind: 'cases', name, list: items.map((w) => [w.id, w.court, !!get('ui.hud3d.' + w.id, !w.off)]), set: (k, v) => set('ui.hud3d.' + k, !!v) });

    // affichage
    L.push(quality(o));
    box('affichage', 'resolution', trad('Résolution adaptative'), trad('Baisse un peu la finesse quand l’image ralentit'), KEYS.scale, true);
    box('affichage', 'images', trad('Images par seconde'), trad('Affichées dans un coin de la vue'), KEYS.stats, false);
    if (road) box('affichage', 'creatures', trad('Créatures fantastiques'), trad('Dinosaures, licornes, dragon'), KEYS.creatures, true);
    head('affichage', trad('Caméra'));
    const camKey = piste ? KEYS.camPiste : KEYS.camRoute, cam = parse(text(camKey)), cams = CAMERAS[piste ? 'piste' : 'route'];
    choix('affichage', 'camera', trad('Caméra'), '', cams.some((c) => c[0] === cam.cam) ? cam.cam : 'chase', cams, (v) => keep(camKey, JSON.stringify(Object.assign(parse(text(camKey)), { cam: v }))));
    oui('affichage', 'verrou', trad('Verrouiller l’angle'), trad('Les gestes sur la vue ne bougent plus la caméra'), cam.lock, (v) => keep(camKey, JSON.stringify(Object.assign(parse(text(camKey)), { lock: v }))));
    if (road) {
      head('affichage', trad('À l’écran pendant la course'));
      cases('affichage', 'elements', trad('Éléments affichés'), WIDGETS);
      choix('affichage', 'distance', 'Distance', '', get('ui.hudDist', 'rest') === 'done' ? 'done' : 'rest', [['rest', trad('Restante')], ['done', trad('Parcourue')]], (v) => set('ui.hudDist', v));
    }
    head('affichage', 'Sensations');
    if (road) cases('affichage', 'sensations', trad('Sur le téléphone'), FEEL.filter((f) => f.id !== 'vibe' || o.vibrate));
    box('affichage', 'secousses', trad('Secousses et vibrations'), trad('De la caméra et de la manette'), KEYS.shake, true);

    // pilotage
    if (road) {
      const steer = get('game.steer', 'auto') === 'manual' ? 'manual' : 'auto', aid = get('game.steerAid', '') || (o.phone ? 'light' : 'none'), A = PYR.handling.AIDS;
      choix('pilotage', 'trajectoire', trad('Trajectoire'), steer === 'manual' ? trad('Tu accélères, tu pilotes et tu freines ; le temps reste à ×1') : trad('Le pilote prend les virages et freine pour toi ; tu donnes des ordres'), steer, [['auto', trad('Automatique')], ['manual', trad('Manuelle')]], (v) => set('game.steer', v));
      choix('pilotage', 'aide', trad('Aide au pilotage'), trad`${(A.find((a) => a.id === aid) || A[0]).help}. Pour la trajectoire manuelle.`, aid, A.map((a) => [a.id, a.label]), (v) => set('game.steerAid', v));
      oui('pilotage', 'garde', trad('Rester sur la route'), trad('Freine tout seul avant un virage pris trop vite, et garde le vélo sur la chaussée. Pour la trajectoire manuelle.'), get('game.roadGuard', false) === true, (v) => set('game.roadGuard', v));
    }
    if (o.phone && o.touch) oui('pilotage', 'inclinaison', trad('Incliner le téléphone'), piste ? trad('Pour monter et descendre sur la piste') : trad('Pour diriger, en trajectoire manuelle'), tilt(), (v) => tilt(v));

    // vitesse du temps
    const slow = PYR.slowdown, speeds = (l) => l.map((n) => [n, `×${n}`]), near = (n, l) => (l.includes(n) ? n : l[0]);
    const real = o.trainer ? trad('Sur home trainer, le temps reste réel') : '';
    if (piste) {
      const m = pisteGet();
      choix('temps', 'vitesse', trad('Vitesse du temps'), real, near(m.speed, PISTE_SPEEDS), speeds(PISTE_SPEEDS), (v) => pisteSet({ speed: v }));
      oui('temps', 'ralentir', trad('Ralentir quand ça compte'), trad('Retour à ×1 avant un sprint, à la sortie du derny, à l’arrivée ou quand on attaque'), m.calm !== 0, (v) => pisteSet({ calm: v ? 1 : 0 }));
    } else {
      const g = get('game', {}), arcade = g.realism === 'arcade', key = arcade ? 'slowArcade' : 'slowSim', on = g[key] === undefined ? slow.defaults()[key] : !!g[key];
      choix('temps', 'vitesse', trad('Vitesse du temps'), real, near(Number(get('game.timeScale', 5)), slow.SPEEDS), speeds(slow.SPEEDS), (v) => set('game.timeScale', v));
      oui('temps', 'ralentir', trad('Ralentir aux évènements'), trad('Quand le temps est accéléré : retour à ×1, ou pause'), on, (v) => set('game.' + key, v));
      if (on) for (const c of slow.CASES) choix('temps', 'cas-' + c.id, c.label, '', slow.setting(Object.assign(slow.defaults(), g), c.id).act, slow.ACTS.map((a) => [a.id, a.label]), (v) => set(`game.${c.key}Mode`, v));
    }

    // son
    oui('son', 'son', trad('Son'), trad('La course, le public, la nature'), text(KEYS.mute) !== '1', (v) => keep(KEYS.mute, v ? null : '1'));
    box('son', 'voix', trad('Commentateurs'), trad('Les voix qui racontent la course'), KEYS.voices, true);
    if (road) box('son', 'coach', trad('Voix de l’entraînement'), trad('Les consignes, pendant une séance'), KEYS.coach, true);
    return L;
  }

  /** Diriger en inclinant le téléphone : le choix retenu sur cet appareil ; avec v, il change. */
  function tilt(v) { if (v !== undefined) keep(KEYS.tilt, v ? '1' : null); return text(KEYS.tilt) === '1'; }

  PYR.reglages = { JEU, PISTE, KEYS, WIDGETS, FEEL, QUALITY, CAMERAS, PISTE_SPEEDS, get, set, list, adopt, tilt };
})(globalThis.PYR = globalThis.PYR || {});
