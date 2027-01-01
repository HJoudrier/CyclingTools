/* author : Hugo Joudrier-Faure */
/* Wattlas — Course 3D : l'écran de course en plein écran. La vue 3D remplit la fenêtre, sans entête ni panneau latéral ; le HUD posé dessus
 * laisse libres la route et l'horizon. La même disposition sur téléphone (en paysage) et sur ordinateur :
 *   - en bas au centre, sans cadre : pente, FC, puissance en grand (et watts d'abri), vitesse, distance ;
 *   - en bas à droite, le compteur d'effort : l'arc va de 0 à 150 % de la PC (trait blanc à 100 %, orange au-delà), − et + à ses deux bouts et,
 *     au milieu, Accélérer, à tapoter ; il devient Sprint à moins de 400 m d'une ligne ;
 *   - en bas à gauche, le compteur des réserves : aérobie (glycogène) en vert, anaérobie (W′) en rouge ; leurs valeurs en bas, dans l'ouverture ; au
 *     milieu, en pilotage automatique, l'action en cours, qui ouvre la liste des ordres (le pilote freine tout seul ; la touche F reste active) ; en
 *     pilotage manuel, Freiner : l'effort, les virages et les freins sont au joueur, son coureur ne prend plus d'ordre (tab-game.js, handsOn) ;
 *   - en haut à gauche, ta place (elle ouvre le classement) et, en équipe, le coureur piloté : ◀ ▶ vers le coéquipier le plus proche, son nom
 *     ouvre l'équipe (piloter un autre coureur, lui donner un ordre) ;
 *   - en haut à droite, la vitesse du temps (×1 à ×50 ; pendant un ralenti ou une pause automatique, un toucher reprend la vitesse choisie, sinon il
 *     ouvre la liste des vitesses et des évènements qui ralentissent), la petite caméra (choisir la vue, verrouiller son angle : cam-menu.js) et ☰, le menu déroulant (trajectoire, son…).
 * Alertes et messages dans une colonne à gauche, jamais au milieu. Chaque élément se masque (menu, onglet « Affichage » ; réglage ui.hud3d).
 * Échap ouvre le menu complet : reprendre, profil de l'étape, classements, affichage, recommencer, quitter.
 * game-mobile.js garde la machine d'états de l'écran de course (enter, leave, sync, téléphone ou grand écran) et délègue ici le montage et
 * l'affichage ; la logique reste dans tab-game.js (setPct, act, togglePause, switchRider). Actif sur les écrans de course en 3D
 * (VirtualRide3DRealiste/course.html : body data-hud="overlay").
 * Course ouverte par l'écran de jeu (Jouer/, dans un cadre) : le plein écran est celui de l'écran de jeu, et « Quitter » lui rend la main.
 * Trajectoire (menu ☰, touche V) : automatique (à la corde) ou manuelle (← → et F, manette, gyroscope, contrôleurs VR : jeu/steer-input.js).
 * Sensations (réglables dans l'onglet Affichage) : sur téléphone, le bord de l'écran rougit et bat au rythme du cœur quand
 * l'anaérobie se vide, et le téléphone vibre (battements, bas-côté, chute, coup de frein). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, U = PYR.util, store = PYR.store, { $, h } = D;
  const Fu = PYR.fuel, Sim = PYR.sim, Tac = PYR.tactics, Steer = PYR.steer, Sd = PYR.slowdown;

  const PCT_MAX = 150, PCT_STEP = 5;            // effort : de 0 à 150 % de la PC, par crans de 5 %
  const PRESETS = [55, 75, 90, 100, 120];        // touches 1 à 5 : récupération, endurance, tempo, seuil, au-dessus
  const UPDATE_MS = 150, RANK_MS = 500;
  const SVG = 'http://www.w3.org/2000/svg';

  /** Éléments du HUD qu'on peut masquer et sensations (onglet « Affichage » du menu, et « Réglages » de l'écran de jeu) : reglages.js. */
  const { WIDGETS, FEEL } = PYR.reglages;
  const EDGE_FROM = 0.4, VIBE_FROM = 0.2; // anaérobie (W′) : le bord rougit sous 40 %, le téléphone bat sous 20 %

  /** Actions d'un coureur, avec leur touche pour le coureur piloté et leur dessin (tracés d'une icône 24 × 24). */
  const ACTIONS = [
    { id: 'moveup', key: 'U', label: trad('Remonter en tête'), help: trad('Remonter vite aux premières places, par l\'extérieur du groupe (exposé au vent), puis rester dans les roues'), d: ['M6 13l6-6 6 6', 'M6 19l6-6 6 6'] },
    { id: 'attack', key: '6', label: trad('Attaquer'), help: trad('Attaquer : une accélération, puis un effort tenu une minute (jusqu\'au sommet dans une côte classée)'), d: ['M13 2 4 14h7l-1 8 9-12h-7z'] },
    { id: 'cover', key: 'S', label: trad('Suivre les attaques'), help: trad('Rester aux premières places et sauter dans la roue de ceux qui attaquent'), d: ['M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16', 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6', 'M12 1v4M12 19v4M1 12h4M19 12h4'] },
    { id: 'sprint', key: '', label: trad('Sprinter'), help: trad('Un seul appui : à fond jusqu\'à la ligne si elle est proche (35 s au plus). Pour doser, tapote Accélérer (touche 7)'), d: ['M5 21V4', 'M5 4h12l-3 4 3 4H5'] },
    { id: 'front', key: 'T', label: trad('Rouler en tête'), help: trad('Remonter en tête du groupe et mener à l\'effort réglé, sans relais'), d: ['M4 12h12', 'm11 6 6 6-6 6', 'M21 4v16'] },
    { id: 'relay', key: '9', label: trad('Prendre le relais'), help: trad('Relayer : mener le groupe à son tour (à l\'effort réglé), puis se laisser glisser'), d: ['M20 12a8 8 0 0 1-14 5.3', 'M4 12a8 8 0 0 1 14-5.3', 'M18 3v4h-4', 'M6 21v-4h4'] },
    { id: 'follow', key: '8', label: trad('Dans les roues'), help: trad('Rester abrité au cœur du groupe en dépensant le moins possible : garder son élan, prendre les places qui se libèrent devant'), d: ['M3 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M15 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M6 17l4-8h5l3 8', 'M10 9 8 5h3'] },
    { id: 'eat', key: 'M', label: trad('Manger'), help: trad('Manger un gel ou une barre : l\'endurance remonte'), d: ['M12 7c-3-2-7 0-7 5s3 9 7 9 7-4 7-9-4-7-7-5z', 'M12 7c0-2 1-4 3-4'] },
  ];
  /** Nom court de l'action en cours, au milieu du compteur de gauche (tactics.brief). */
  const SHORT = { manual: trad('Allure libre'), strat: trad('Stratégie'), moveup: trad('Remonter'), attack: trad('Attaque'), cover: trad('Suivre'), sprint: 'Sprint', front: trad('En tête'), relay: trad('Relais'), follow: trad('Dans les roues') };
  const ICON = {
    menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
    auto: ['M5 20 12 4l7 16', 'M8 14h8'],
    fast: ['M4 6l7 6-7 6z', 'M13 6l7 6-7 6z'], pause: ['M8 5v14', 'M16 5v14'],
    minus: ['M5 12h14'], plus: ['M5 12h14', 'M12 5v14'],
    brake: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18', 'M8 12h8'],
    tilt: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M3 9l2 3-2 3', 'M21 9l-2 3 2 3'],
    team: ['M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8', 'M2 21v-1a6 6 0 0 1 12 0v1', 'M16 3.5a4 4 0 0 1 0 7.5', 'M22 21v-1a6 6 0 0 0-4-5.6'],
    left: ['M15 6l-6 6 6 6'], right: ['M9 6l6 6-6 6'],
    bolt: ['M13 2 4 14h7l-1 8 9-12h-7z'],
    grade: ['M3 19 21 19 21 7z'],
    speed: ['M5.6 18.4a9 9 0 1 1 12.8 0', 'M12 13l4-4'],
    route: ['M6 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5', 'M18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5', 'M8.5 18.5H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5'],
    up: ['M6 15l6-6 6 6'],
    flag: ['M5 21V4', 'M5 4h12l-3 4 3 4H5'],
    son: ['M4 9v6h4l5 4V5L8 9z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a8 8 0 0 1 0 11'],
    muet: ['M4 9v6h4l5 4V5L8 9z', 'M17 10l4 4', 'M21 10l-4 4'],
    win: ['M4 8h11v11H4z', 'M9 8V4h11v11h-5'],
    ranks: ['M5 20v-6h4v6', 'M10 20V8h4v12', 'M15 20v-9h4v9'],
    reg: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M15 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4', 'M9 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4'],
    gear: ['M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6', 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1'], home: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5'],
    accel: ['M5 13l7-7 7 7', 'M5 20l7-7 7 7'],
    // radio d'équipe : un casque à micro (les consignes du directeur sportif)
    radio: ['M4 14v-2a8 8 0 0 1 16 0v2', 'M4 14a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2', 'M20 14a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2', 'M18 16v1a4 4 0 0 1-4 4h-2'],
    full: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
    unfull: ['M9 4v5H4', 'M15 4v5h5', 'M9 20v-5H4', 'M15 20v-5h5'],
    alert: ['M12 3 2 20h20z', 'M12 10v4', 'M12 17v.5'],
    rotate: ['M4 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z', 'M16 3a5 5 0 0 1 5 5', 'M19 8l2 0 0-2'],
  };
  const HEART = 'M12 21s-7.5-4.6-9.5-9.3C1 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z';
  /** Trajectoire du coureur piloté : automatique (à la corde) ou manuelle. */
  const STEERS = [
    { id: 'auto', label: 'Auto', help: trad('Pilote automatique : il prend les virages à la corde, s\'écarte pour remonter, évite les chutes et freine pour toi ; tu lui donnes des ordres') },
    { id: 'manual', label: trad('Manuelle'), help: trad('Tout est à toi, sans ordre à donner. Tu accélères, tu pilotes : ← → (stick gauche, inclinaison du téléphone, contrôleurs VR) et tu freines (F, gâchette gauche, bouton Frein). Trop vite en virage ou hors de la route : chute probable') },
  ];

  const H = {};
  const S = { mode: null, key: '', me: null, at: 0, rankAt: 0, menu: null, pausedByMenu: false, parked: [], pos: new Map(), pop: null, prof: false, profOf: null, profCps: null, actsFor: null, fsDone: false, steerWarn: '',
    feel: { wf: 1, hr: 0, zone: 'road', v: 0, crash: false }, beatAt: 0, rumbleAt: 0, beat: 0, vibeTimer: null };
  const E = {};                                  // éléments construits par build()
  let T = null, G = null;

  const on = () => PYR.appId === 'jeu3dr' && document.body.dataset.hud === 'overlay';
  H.on = on;

  /* ---------- outils ---------- */
  const node = (tag, attrs) => { const el = document.createElementNS(SVG, tag); for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k]); return el; };
  function icon(paths, cls) {
    const s = node('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'h3-ico' + (cls ? ' ' + cls : '') });
    for (const d of paths) s.appendChild(node('path', { d }));
    return s;
  }
  /** Bouton ; title sert aussi de nom lu par un lecteur d'écran. */
  const btn = (cls, title, kids, onclick) => h('button', { class: cls, type: 'button', title, 'aria-label': title, onclick }, ...kids);
  /** Change un texte seulement s'il a changé : six mises à jour par seconde, sans mise en page inutile. */
  const txt = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const tint = (el, color) => { if (color) el.style.setProperty('--tc', color); return el; };
  const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  const fmt = (x, d) => (Number.isFinite(x) ? U.fmt(x, d) : '–');
  const snap5 = (p) => U.clamp(Math.round(p / PCT_STEP) * PCT_STEP, 0, PCT_MAX);
  const prefs = () => Object.assign({}, store.state.ui.hud3d || {});
  const riders = () => (G && G.team ? G.team.own : G && G.me ? [G.me] : []);

  function photo(el, name) {
    if (!PYR.proPhoto || !G || !G.team) return;
    PYR.proPhoto.get(name).then((ph) => { if (ph && ph.src && el.isConnected) { el.style.backgroundImage = `url("${ph.src}")`; el.textContent = ''; } }, () => {});
  }

  /** Déplace un élément de la page (profil, classements, résultat) dans le menu, et le remet à sa place ensuite. */
  function park(el, target) {
    if (!el || !target) return;
    const ph = document.createComment('hud3d');
    el.parentNode.insertBefore(ph, el);
    S.parked.push({ el, ph });
    target.appendChild(el);
  }
  function unpark() {
    while (S.parked.length) {
      const { el, ph } = S.parked.pop();
      if (ph.parentNode) { ph.parentNode.insertBefore(el, ph); ph.remove(); }
    }
    if (G && G.chart) G.chart.surface.request();
  }

  /* ---------- les compteurs : un arc de 256°, ouvert en bas (repère de 156 unités, centre 78, rayon 65) ---------- */
  const HALF = 128, MID = 78, RAY = 65, GAP = 1.4;                     // GAP : demi-écart (°) de part et d'autre du trait des 100 %
  const angleOf = (pct) => -HALF + U.clamp(pct / PCT_MAX, 0, 1) * 2 * HALF;
  const CP_AT = angleOf(100);
  const SPLIT = -HALF + 2 * HALF * 2 / 3;                              // réserves : aérobie 2/3 de l'arc, anaérobie 1/3
  const at = (r, a) => { const t = (a - 90) * Math.PI / 180; return `${(MID + r * Math.cos(t)).toFixed(2)} ${(MID + r * Math.sin(t)).toFixed(2)}`; };
  /** Arc de l'angle a à l'angle b (0 : en haut, dans le sens des aiguilles). pathLength 100 : fillArc le remplit d'une part donnée. */
  const arc = (a, b, cls) => node('path', { d: `M${at(RAY, a)}A${RAY} ${RAY} 0 ${Math.abs(b - a) > 180 ? 1 : 0} ${b > a ? 1 : 0} ${at(RAY, b)}`, class: cls, pathLength: 100 });
  const fillArc = (p, part) => { const v = `${(U.clamp(part, 0, 1) * 100).toFixed(1)} 200`; if (p.getAttribute('stroke-dasharray') !== v) p.setAttribute('stroke-dasharray', v); };
  const ring = (...kids) => { const s = node('svg', { viewBox: '0 0 156 156', 'aria-hidden': 'true', class: 'h3-ring' }); s.append(...kids); return s; };

  function buildDials() {
    // à droite, l'effort : consigne (jaune, orange au-delà de 100 %), puissance produite (aiguille), zone sensible au doigt
    E.arcLow = arc(-HALF, CP_AT - GAP, 'h3-a-low'); E.arcHigh = arc(CP_AT + GAP, HALF, 'h3-a-high');
    E.needle = node('g', { class: 'h3-needle' });
    E.needle.append(node('path', { d: `M${at(57, 0)}L${at(74, 0)}` }), node('path', { d: `M${at(57, 0)}L${at(74, 0)}` }));
    const hit = arc(-HALF, HALF, 'h3-a-hit');
    E.slider = h('div', { class: 'h3-slider', role: 'slider', tabindex: '0', 'aria-label': trad('Effort (% de la puissance critique)'), 'aria-valuemin': '0', 'aria-valuemax': String(PCT_MAX), title: trad('Ton effort, en % de ta puissance critique : glisse sur l\'arc, molette, ↑ ↓') },
      ring(arc(-HALF, HALF, 'h3-a-back'), arc(-HALF, CP_AT - GAP, 'h3-a-off'), arc(CP_AT + GAP, HALF, 'h3-a-off h3-a-red'), E.arcLow, E.arcHigh, node('path', { d: `M${at(56, CP_AT)}L${at(75, CP_AT)}`, class: 'h3-a-cp' }), E.needle, hit));
    bindRing(E.slider, hit);
    E.accelIco = h('span', { class: 'h3-core-ico' }); E.accelTxt = h('span', { class: 'h3-core-txt' }); E.accelHint = h('small');
    E.accel = h('button', { class: 'h3-core h3-accel', type: 'button', title: trad('Accélérer : tapote à répétition (touche 7) ; l\'effort retombe quand tu arrêtes') }, E.accelIco, E.accelTxt, E.accelHint);
    const tap = () => { T.sprintTap(); update(true); };
    E.accel.addEventListener('pointerdown', (e) => { if (e.cancelable) e.preventDefault(); tap(); });
    E.accel.addEventListener('click', (e) => { if (e.detail === 0) tap(); });   // touche Entrée : pas de pointerdown
    E.pct = h('b', { class: 'h3-pct' }, '–');
    E.dialR = h('div', { class: 'h3-dial h3-dial-r h3-w-dials' }, E.slider, E.accel,
      btn('h3-step h3-minus', trad('Effort −5 %'), [icon(ICON.minus)], () => nudge(G.me, -PCT_STEP)), btn('h3-step h3-plus', trad('Effort +5 %'), [icon(ICON.plus)], () => nudge(G.me, PCT_STEP)), E.pct);
    // à gauche, les réserves : l'aérobie sur les deux tiers de l'arc, l'anaérobie sur le dernier ; chacune se vide vers son bout du bas
    E.aer = arc(-HALF, SPLIT - 2, 'h3-a-aer'); E.ana = arc(HALF, SPLIT + 2, 'h3-a-ana'); E.aerOff = arc(-HALF, SPLIT - 2, 'h3-a-off');
    const defs = node('defs', {}), pat = node('pattern', { id: 'h3-over', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.append(node('rect', { width: 6, height: 6, fill: '#e5484d' }), node('rect', { width: 3, height: 6, fill: '#ffb14d' }));
    defs.append(pat);
    E.brakeHint = h('small');
    E.brake = h('button', { class: 'h3-core h3-brake', type: 'button', title: trad('Freiner : maintiens appuyé (touche F, gâchette gauche)') }, h('span', { class: 'h3-core-ico' }, icon(ICON.brake)), h('span', { class: 'h3-core-txt' }, trad('FREINER')), E.brakeHint);
    const brake = (on) => (e) => {
      if (e.cancelable) e.preventDefault();
      if (on && !E.brake.classList.contains('on')) vibrate(20);
      PYR.steerInput.setBrakeButton(on); E.brake.classList.toggle('on', on);
    };
    E.brake.addEventListener('pointerdown', brake(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) E.brake.addEventListener(ev, brake(false));
    E.aerPct = h('b'); E.anaPct = h('b');
    E.aerBox = h('div', { class: 'h3-res h3-res-aer', title: trad('Aérobie : le glycogène (endurance). Il baisse avec l\'effort ; à vide, c\'est la fringale. Manger le recharge.') }, E.aerPct);
    E.anaBox = h('div', { class: 'h3-res h3-res-ana', title: trad('Anaérobie : la réserve W′. Elle se vide au-dessus de 100 % de la puissance critique et se recharge en dessous.') }, E.anaPct);
    // en pilotage automatique, Freiner ne sert pas : sa place montre l'action en cours, et ce qu'il en reste ; un toucher ouvre la liste des ordres
    E.nowIco = h('span', { class: 'h3-core-ico' }); E.nowTxt = h('span', { class: 'h3-core-txt' }); E.nowX = h('small');
    E.now = h('button', { class: 'h3-core h3-now h3-opener', type: 'button', 'aria-expanded': 'false', title: trad('Donne un ordre à ton coureur'), onclick: openActs }, E.nowIco, E.nowTxt, E.nowX);
    E.dialL = h('div', { class: 'h3-dial h3-dial-l h3-w-dials' }, ring(defs, arc(-HALF, HALF, 'h3-a-back'), E.aerOff, arc(HALF, SPLIT + 2, 'h3-a-off'), E.aer, E.ana), E.brake, E.now, h('div', { class: 'h3-ress' }, E.aerBox, E.anaBox));
  }

  /** L'arc d'effort : toucher ou glisser (crans de 5 %), molette, flèches au clavier quand il a le focus. */
  function bindRing(slider, hit) {
    let drag = false, last = 0;
    const pick = (e, first) => {
      const b = slider.getBoundingClientRect();
      const a = Math.atan2(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY) * 180 / Math.PI;
      const p = snap5((U.clamp(a, -HALF, HALF) + HALF) / (2 * HALF) * PCT_MAX);
      if (!first && Math.abs(p - last) > PCT_MAX / 2) return;            // le doigt est passé par le bas, dans l'ouverture : pas de saut de 0 à 150 %
      last = p;
      T.setPct(p, G.me);
      update(true);
    };
    hit.addEventListener('pointerdown', (e) => { drag = true; hit.setPointerCapture(e.pointerId); pick(e, true); e.preventDefault(); });
    hit.addEventListener('pointermove', (e) => { if (drag) pick(e); });
    for (const ev of ['pointerup', 'pointercancel']) hit.addEventListener(ev, () => { drag = false; });
    slider.addEventListener('wheel', (e) => { e.preventDefault(); nudge(G.me, e.deltaY < 0 ? PCT_STEP : -PCT_STEP); }, { passive: false });
    slider.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      nudge(G.me, d * (e.shiftKey ? 5 : 1) * PCT_STEP);
    });
  }

  /* ---------- construction ---------- */
  const HR_TITLE = { model: trad('Fréquence cardiaque, estimée d\'après ton effort'), cardio: trad('Fréquence cardiaque, mesurée par ton capteur'), trainer: trad('Fréquence cardiaque, mesurée et relayée par ton home trainer') };
  function build() {
    // en bas au centre, sans cadre : pente, FC, puissance en grand, vitesse, distance ; la pente ouvre le profil, la distance change de sens
    const info = (id, title, ico, unit, onclick) => {
      const v = E[id] = h('b', null, '–'), cls = `h3-info h3-w-${id}`;
      const kids = [h('span', { class: 'h3-val' }, ico, v, id === 'grade' ? h('small', null, '%') : null), h('span', { class: 'h3-unit' }, ...unit)];
      return onclick ? btn(cls + ' h3-tap', title, kids, onclick) : h('div', { class: cls, title }, ...kids);
    };
    E.heart = icon([HEART], 'h3-heart');
    E.draft = h('span', { class: 'h3-draft h3-w-draft', title: trad('Watts que tu n\'as pas à dépenser grâce à l\'abri des autres coureurs') });
    E.togoIco = h('span', { class: 'h3-togo-ico' }); E.togoUnit = h('span');
    E.gradeBtn = info('grade', trad('Pente à ta position : afficher ou masquer le profil d\'élévation'), icon(ICON.grade), [trad('pente'), icon(ICON.up, 'h3-more-ico')], () => toggleProfile());
    E.togoBtn = info('togo', 'Distance', E.togoIco, [E.togoUnit], () => { store.set('ui.hudDist', distDone() ? 'rest' : 'done'); update(true); });
    E.prof = h('div', { class: 'h3-prof h3-w-grade', hidden: true, role: 'img', 'aria-label': trad('Profil d\'élévation du parcours') });
    E.infos = h('div', { class: 'h3-infos' }, h('div', { class: 'h3-infos-row' }, E.gradeBtn, info('hr', HR_TITLE.model, E.heart, ['bpm']),
      info('power', trad('Puissance'), icon(ICON.bolt, 'h3-bolt'), ['W', E.draft]), info('speed', trad('Vitesse'), icon(ICON.speed), ['km/h']), E.togoBtn));
    buildDials();
    // en haut à gauche : la place ; en équipe, le coureur piloté ; en option, temps, prochain point, météo
    E.rankN = h('b'); E.rankT = h('span');
    E.posBtn = btn('h3-pos h3-w-rank h3-opener', trad('Ta place : le classement de l\'étape'), [E.rankN, E.rankT], () => togglePop('rank'));
    const near = (dir) => () => { const n = T.nearRider(dir); if (n) T.switchRider(n.r.id); update(true); };
    E.prev = btn('h3-nav', trad('Coéquipier le plus proche derrière'), [icon(ICON.left)], near(-1));
    E.next = btn('h3-nav', trad('Coéquipier le plus proche devant'), [icon(ICON.right)], near(1));
    E.meName = h('span');
    E.teamBtn = btn('h3-teambtn h3-opener', trad('Ton équipe : piloter un autre coureur, donner un ordre'), [icon(ICON.team), E.meName], () => togglePop('team'));
    E.team = h('div', { class: 'h3-team', hidden: true }, E.prev, E.teamBtn, E.next);
    E.time = h('span', { class: 'h3-w-time', title: trad('Temps de course') }); E.point = h('span', { class: 'h3-w-point', title: trad('Prochain point de passage : sprint intermédiaire, sommet classé ou arrivée') });
    E.wx = h('span', { class: 'h3-w-wx', title: trad('Météo à ta position : température, vent sur ton cap, pluie') });
    E.tl = h('div', { class: 'h3-tl' }, h('div', { class: 'h3-tlrow' }, E.posBtn, E.team), h('div', { class: 'h3-more' }, E.time, E.point, E.wx));
    // en haut à droite : la vitesse du temps, la caméra et le menu déroulant
    E.menuBtn = btn('h3-tool h3-opener', 'Menu', [icon(ICON.menu)], () => togglePop('menu'));
    E.speedIco = h('span', { class: 'h3-spd-ico' }); E.speedN = h('b'); E.speedWhy = h('span', { class: 'h3-spd-why' });
    E.spd = btn('h3-tool h3-spd h3-opener', trad('Vitesse du temps'), [E.speedIco, E.speedN, E.speedWhy], () => {
      const s = T.speedState();
      if (!s.paused && (s.slowed || s.hold > 0)) { togglePop(null); T.resumeSpeed(); } else togglePop('time');
    });
    E.cam = PYR.camMenu.button(() => togglePop('cam'));
    E.tools = h('div', { class: 'h3-tools' }, E.spd, E.cam, E.menuBtn);
    // après ton arrivée : les arrivés, le prochain, la vitesse du temps, et le résultat sans attendre
    E.afterTxt = h('span', { role: 'status' });
    E.after = h('div', { class: 'h3-after', hidden: true }, E.afterTxt, E.afterGo = btn('h3-after-go', '', [trad('Voir le résultat')], () => (T.filming() ? T.skipFilm() : T.settle())));
    // les listes (une seule ouverte à la fois)
    const pop = (id, label) => h('div', { class: `h3-pop h3-pop-${id}`, hidden: true, role: 'dialog', 'aria-label': label });
    E.pops = { rank: pop('rank', trad('Classement de l\'étape')), team: pop('team', trad('Ton équipe')), acts: pop('acts', 'Actions'), cam: pop('cam', trad('Caméra')), menu: pop('menu', 'Menu'), time: pop('time', trad('Vitesse du temps')) };
    E.openers = { rank: E.posBtn, team: E.teamBtn, acts: E.now, cam: E.cam, menu: E.menuBtn, time: E.spd };
    E.edge = h('div', { class: 'h3-edge', 'aria-hidden': 'true' });
    E.rotate = h('div', { class: 'h3-rotate' }, icon(ICON.rotate), h('p', null, trad('Tourne ton téléphone : la course se joue en paysage.')));
    E.root = h('div', { class: 'h3', hidden: true }, E.edge, h('div', { class: 'h3-shade', 'aria-hidden': 'true' }), E.prof, E.after, E.infos, E.dialL, E.dialR, E.tl, ...Object.values(E.pops), E.tools, E.rotate);
    // tous les messages (alerte, infobulles, demandes d'accès, consignes de séance) dans une colonne sur le côté : rien au milieu de la route
    E.warn = h('div', { class: 'h3-warn', role: 'alert', hidden: true });
    E.side = h('div', { class: 'h3-side' }, E.warn, $('#live-requests'), $('#hud-banner'), $('#toasts'));
    $('.map-wrap').append(E.side, E.root);
    PYR.plein.listen(renderFull);
    // un toucher ailleurs ferme la liste ouverte ; sur téléphone, le premier toucher demande le plein écran et le paysage
    document.addEventListener('pointerdown', (e) => {
      if (!S.mode) return;
      if (S.pop && !e.target.closest('.h3-pop, .h3-opener')) togglePop(null);
      if (!e.target.closest('.h3-fsrow')) autoFullscreen();
    }, true);
  }

  /* ---------- plein écran (téléphone) ----------
   * Le navigateur ne l'accorde que pendant un geste : on le demande à chaque toucher (HUD, vue 3D : message « touch » de la vue, Démarrer)
   * tant qu'il n'a jamais réussi ; ensuite, si le joueur en sort, il y revient par le menu ☰. Sur iPhone, Safari n'a pas de plein écran
   * pour une page : on l'obtient en ajoutant Course 3D à l'écran d'accueil (manifeste, display: fullscreen). */
  const Pl = PYR.plein, fsOk = () => Pl.ok(), fsOn = () => Pl.on();   // celui de l'accueil ou de l'écran de jeu qui contient la course (plein.js)
  function enterFullscreen() {
    if (fsOn()) { Pl.lock(); return; }
    Pl.enter().then((ok) => { if (ok) { S.fsDone = true; Pl.lock(); renderFull(); } });
  }
  /** Plein écran demandé tout seul : à chaque geste sur téléphone, jusqu'au premier succès. */
  function autoFullscreen() {
    if (S.mode !== 'phone' || S.fsDone || fsOn()) return;
    enterFullscreen();
  }
  function toggleFullscreen() {
    if (!fsOk()) {
      D.toast(trad('Sur iPhone, le plein écran passe par l\'écran d\'accueil : Partager → « Sur l\'écran d\'accueil », puis ouvre Course 3D depuis son icône.'), undefined, 8000);
      return;
    }
    if (fsOn()) Pl.exit(); else enterFullscreen();
  }
  function renderFull() {
    const on = fsOn();
    if (S.pop === 'menu') renderMenu();
    if (PYR.view3d && PYR.view3d.command) PYR.view3d.command('fs', { on: on || S.fsDone });
  }

  /* ---------- les listes : classement, équipe, actions, menu ---------- */
  /** Ouvre une liste ('rank', 'team', 'acts', 'cam', 'menu', 'time') ; null ou celle qui est ouverte : ferme. */
  function togglePop(which) {
    S.pop = which && S.pop !== which ? which : null;
    if (S.pop !== 'acts') S.actsFor = null;
    for (const id of Object.keys(E.pops)) {
      E.pops[id].hidden = S.pop !== id;
      E.openers[id].setAttribute('aria-expanded', String(S.pop === id && !(id === 'acts' && S.actsFor)));   // les ordres d'un équipier s'ouvrent depuis l'équipe
    }
    if (S.pop === 'acts') buildActs();
    else if (S.pop === 'team') buildTeam();
    else if (S.pop === 'menu') renderMenu();
    else if (S.pop === 'cam') renderCam();
    else if (S.pop === 'time') buildTime();
    if (S.pop) { S.rankAt = 0; update(true); }
  }

  /** La vue a changé de caméra, de réglage ou de verrou : le bouton et la liste suivent. */
  function renderCam() {
    const V = PYR.view3d;
    if (!E.cam || !V) return;
    PYR.camMenu.mark(E.cam, V.cam || PYR.camMenu.EMPTY);
    if (S.pop === 'cam') PYR.camMenu.fill(E.pops.cam, V, S.mode === 'phone', () => togglePop(null));
  }

  /** La liste des ordres du coureur piloté, juste au-dessus du compteur de gauche (pilotage automatique). */
  function openActs() {
    const same = S.pop === 'acts' && !S.actsFor;
    if (S.pop) togglePop(null);
    if (!same && !T.handsOn()) togglePop('acts');
  }

  /** Une ligne de liste : icône, nom, et à droite la touche ou l'état. */
  const row = (paths, label, right, onclick, title) => h('button', { class: 'h3-row', type: 'button', title: title || label, onclick }, icon(paths), h('span', null, label), right || null);
  const kbd = (k) => (k && S.mode !== 'phone' ? h('kbd', null, k) : null);

  /** L'action id est-elle en cours pour r ? (équipier : seulement sur ordre) */
  function doing(id, r) {
    if (r !== G.me && !r.order) return false;
    const mode = r.tac.mode, lay = Tac.layersOf(r);
    return id === 'relay' ? lay.relay : id === 'cover' ? lay.cover : id === 'follow' ? mode === 'follow' && !lay.cover && !lay.relay : id === mode;
  }

  /** La liste des actions du coureur piloté, ou d'un équipier (S.actsFor : des ordres, son effort, et le retour à sa stratégie). */
  function buildActs() {
    const box = E.pops.acts, r = S.actsFor || G.me, mate = r !== G.me;
    D.clear(box);
    box.classList.toggle('mate', mate);             // sous le nom du coureur, à la place de la liste de l'équipe
    box.classList.toggle('near', !mate);            // juste au-dessus du compteur de gauche
    E.actsHead = h('span');
    E.actBtns = new Map();
    E.matePct = null;
    if (mate) {
      E.matePct = h('b'); E.mateAuto = h('button', { class: 'h3-tag', type: 'button', title: trad('Le rendre à la stratégie de son rôle'), onclick: () => { T.act('auto', r); togglePop(null); } }, 'Auto');
      box.append(h('div', { class: 'h3-pophead' }, E.actsHead, E.mateAuto,
        btn('h3-mini', trad('Effort −5 %'), [icon(ICON.minus)], () => nudge(r, -PCT_STEP)), E.matePct, btn('h3-mini', trad('Effort +5 %'), [icon(ICON.plus)], () => nudge(r, PCT_STEP))));
    } else if (S.mode !== 'phone') box.append(h('div', { class: 'h3-pophead' }, E.actsHead));
    for (const a of ACTIONS) {
      const b = row(a.d, a.label, mate ? null : kbd(a.key), () => { T.act(a.id, r); togglePop(null); }, a.help);
      E.actBtns.set(a.id, b);
      box.append(b);
    }
  }
  function renderActs() {
    const r = S.actsFor || G.me;
    if (S.actsFor ? r === G.me || r.finished : T.handsOn()) { togglePop(null); return; }
    for (const [id, b] of E.actBtns) {
      b.setAttribute('aria-pressed', String(doing(id, r)));
      b.disabled = !!r.finished || (id === 'eat' && !r.fuel);
      if (id === 'eat' && r.fuel) txt(b.children[1], trad`Manger (${Fu.count(r.fuel, 'gel') + Fu.count(r.fuel, 'bar')})`);
    }
    if (E.matePct) {
      const set = T.pctOf(r);
      txt(E.actsHead, r.name);
      txt(E.matePct, trad`${fmt(set === null ? T.pctNow(r) : set, 0)} %`);
      E.mateAuto.setAttribute('aria-pressed', String(!r.order));
    } else txt(E.actsHead, G.auto ? trad('Pilote automatique') : r.tac.mode === 'manual' ? trad`${SHORT.manual} : tu règles l'effort` : Tac.describe(r, G.rules || {}));
  }

  /** L'équipe : toucher un coureur le pilote ; le casque lui donne un ordre. */
  function buildTeam() {
    const box = E.pops.team;
    D.clear(box);
    E.mates = [];
    box.append(h('div', { class: 'h3-pophead' }, (T.fem() ? trad('Touche une coureuse pour la piloter') : trad('Touche un coureur pour le piloter')) + (G.finished ? '' : trad(', le casque pour lui donner un ordre'))));
    for (const r of G.team ? G.team.own : []) {
      const ph = tint(h('span', { class: 'tg-photo h3-photo' }, initials(r.name)), r.color || G.team.teams[0].color);
      const m = { r, sub: h('small'), aer: h('i', { class: 'e' }), ana: h('i', { class: 'w' }) };
      m.el = h('button', { class: 'h3-rider', type: 'button', onclick: () => { T.switchRider(r.id); togglePop(null); update(true); } },
        ph, h('span', { class: 'h3-rn' }, h('strong', null, r.name), m.sub), h('span', { class: 'h3-minibars', title: trad('Aérobie (vert) et anaérobie (rouge)') }, m.aer, m.ana));
      m.order = btn('h3-order', trad`Donner un ordre à ${r.name}`, [icon(ICON.radio)], () => { togglePop(null); S.actsFor = r; togglePop('acts'); });
      box.append(h('div', { class: 'h3-mate' }, m.el, m.order));
      photo(ph, r.name);
      E.mates.push(m);
    }
  }
  function renderTeam() {
    for (const m of E.mates) {
      const r = m.r, me = r === G.me, p = S.pos.get(r.id), d = r.st.s - G.me.st.s;
      const what = r.finished ? trad`arrivé en ${U.fmtClock(r.time)}` : r.incident ? (r.incident.type === 'crash' ? trad('chute !') : trad('crevaison !')) : r.order ? trad`ordre : ${Tac.LABELS[r.order.mode] || r.order.mode}` : me ? trad('piloté') : r.strat ? r.strat.label : '';
      txt(m.sub, [p ? p + trad.rang(p, false, true) : '', me || r.finished ? '' : `${d < 0 ? '−' : '+'}${fmt(Math.abs(d), 0)} m`, what].filter(Boolean).join(' · '));
      m.aer.style.width = (r.fuel ? U.clamp(Fu.status(r.fuel).energy, 0, 1) * 100 : 0).toFixed(0) + '%';
      m.ana.style.width = (U.clamp(r.st.wbal / Math.max(1, Sim.w0Of(r.ctx, r.st)), 0, 1) * 100).toFixed(0) + '%';
      m.el.classList.toggle('on', me);
      m.el.disabled = !!r.finished;
      m.order.hidden = me || !!r.finished || G.finished;
    }
  }

  /** Le menu déroulant : la trajectoire, la vue, le son, et l'accès au menu complet (qui met en pause). */
  function renderMenu() {
    const box = E.pops.menu, phone = S.mode === 'phone', V = PYR.view3d, go = (fn) => () => { togglePop(null); fn(); };
    const tag = (label, on) => h('span', { class: 'h3-tag' + (on ? ' on' : '') }, label);
    const manual = T.steerMode() === 'manual', seance = document.body.hasAttribute('data-seance');
    D.clear(box);
    if (T.steerable() && !seance) {
      box.append(row(ICON.auto, trad('Pilotage'), tag(manual ? trad('Manuel') : 'Auto', !manual), () => { T.toggleSteer(); renderMenu(); update(true); },
        trad('Pilotage (touche V). Auto : le pilote prend les virages à la corde, s\'écarte pour remonter, évite les chutes et freine pour toi ; tu donnes des ordres. Manuel : tu accélères, tu diriges (← →, manette, gyroscope) et tu freines')));
      if (phone && manual) box.append(row(ICON.tilt, trad('Incliner le téléphone'), tag(PYR.steerInput.tiltOn ? trad('Oui') : trad('Non'), PYR.steerInput.tiltOn), async () => {
        const ok = await PYR.steerInput.keepTilt(!PYR.steerInput.tiltOn);
        if (!ok && !PYR.steerInput.tiltOn) D.toast(trad('Gyroscope indisponible (capteur absent ou permission refusée).'), 'error');
        if (S.pop === 'menu') renderMenu();
      }));
    }
    if (manual && T.steerable() && !seance) box.append(row(ICON.route, trad('Rester sur la route'), tag(T.roadGuard() ? trad('Oui') : trad('Non'), T.roadGuard()), () => { store.set('game.roadGuard', !T.roadGuard(), true); renderMenu(); update(true); },
      trad('Freine tout seul avant un virage pris trop vite, et garde le vélo sur la chaussée')));
    // en pilotage manuel, la liste des ordres n'est plus là : manger se fait d'ici (ou touche M)
    if (T.handsOn() && G.me && G.me.fuel && !G.finished) {
      const eat = ACTIONS.find((a) => a.id === 'eat');
      box.append(row(eat.d, `${eat.label} (${Fu.count(G.me.fuel, 'gel') + Fu.count(G.me.fuel, 'bar')})`, kbd(eat.key), go(() => T.act('eat', G.me)), eat.help));
    }
    if (V) {
      box.append(row(V.sound ? ICON.son : ICON.muet, trad('Son'), tag(V.sound ? trad('Oui') : trad('Non'), V.sound), () => { V.toggleSound(); renderMenu(); }));
      if (!phone) box.append(row(ICON.win, trad('Vue dans une autre fenêtre'), null, go(V.openWindow), trad('La vue 3D sur un second écran, ou un téléviseur devant le home-trainer')));
    }
    if (phone) { const f = row(fsOn() ? ICON.unfull : ICON.full, fsOn() ? trad('Quitter le plein écran') : trad('Plein écran'), null, go(toggleFullscreen)); f.classList.add('h3-fsrow'); box.append(f); }
    box.append(row(ICON.ranks, trad('Profil et classements'), kbd('P'), go(() => H.menu('profile'))));
    box.append(row(ICON.reg, trad('Pause et réglages'), kbd(trad('Échap')), go(() => H.menu())));
    box.append(row(ICON.gear, trad('Tous les réglages'), null, go(() => quitTo('reglages')), trad('La page des réglages du jeu ; la course s’arrête')),
      row(ICON.home, trad('Menu principal'), null, go(() => quitTo('jouer')), trad('« Ta course » : parcours, coureur, adversaires ; la course s’arrête')));
  }

  /* ---------- vitesse du temps ---------- */
  /** La liste du bouton de vitesse : pause et vitesses, puis ce que fait chaque évènement (rien, ×1, pause). */
  function buildTime() {
    const box = E.pops.time, s = T.speedState(), g = store.state.game, key = G.rules && G.rules.arcade ? 'slowArcade' : 'slowSim', on = !!g[key];
    const top = box.scrollTop;
    D.clear(box);
    const pick = (label, pressed, title, fn) => h('button', { class: 'h3-tag', type: 'button', title, 'aria-label': title, 'aria-pressed': String(pressed), onclick: fn }, label);
    box.append(h('div', { class: 'h3-speeds' },
      pick(s.paused ? trad('Reprendre') : 'Pause', s.paused, s.paused ? trad('Reprendre la course') : trad('Mettre la course en pause (Espace)'), () => { togglePop(null); T.togglePause(); update(true); }),
      ...Sd.SPEEDS.map((n) => pick(`×${n}`, !s.paused && s.base === n, n === 1 ? trad('Temps réel') : trad`Temps accéléré ${n} fois`, () => { togglePop(null); T.setSpeed(n); update(true); }))));
    if (document.body.hasAttribute('data-seance')) return;       // une séance ne ralentit pas toute seule
    const tag = (label, lit) => h('span', { class: 'h3-tag' + (lit ? ' on' : '') }, label);
    box.append(row(ICON.fast, trad('Ralentir aux évènements'), tag(on ? trad('Oui') : trad('Non'), on), () => { store.set('game.' + key, !on, true); buildTime(); update(true); },
      trad('Quand le temps est accéléré : retour à ×1 ou pause quand il se passe quelque chose')));
    if (on) for (const c of Sd.CASES) {
      const i = Sd.ACTS.findIndex((a) => a.id === Sd.setting(g, c.id).act), next = Sd.ACTS[(i + 1) % Sd.ACTS.length];
      const r = h('button', { class: 'h3-row', type: 'button', title: trad`${c.label} : passer à « ${next.label} »`, onclick: () => { store.set(`game.${c.key}Mode`, next.id, true); buildTime(); } },
        h('span', null, c.label), tag(Sd.ACTS[i].label, i > 0));
      box.append(r);
    }
    box.scrollTop = top;
  }

  /** Le bouton de vitesse : la vitesse choisie ; pendant un ralenti « ×1 · attaque », pendant une pause minutée les secondes qui restent. */
  function renderAfter() {
    const on = !!G.after;
    E.after.hidden = !on;
    E.root.toggleAttribute('data-after', on);
    const film = on && T.filming(), go = film ? trad('Passer le film') : trad('Voir le résultat');
    E.root.toggleAttribute('data-film', film);
    if (!on) return;
    if (S.pop === 'acts' || (film && S.pop)) togglePop(null);
    if (E.afterGo.textContent !== go) { E.afterGo.textContent = go; E.afterGo.title = film ? trad('Couper le film de l’arrivée') : trad('Finir la course tout de suite et ouvrir le résultat'); E.afterGo.setAttribute('aria-label', go); }
    E.afterTxt.hidden = film;
    const x = T.afterInfo(), k = Math.round(x.k), left = x.total - x.in;
    txt(E.afterTxt, x.total < 2 ? trad('Arrivée !') : [trad`${x.in} ${x.in > 1 ? trad('arrivés') : trad('arrivé')} sur ${x.total}`, left && x.next < 3600 ? trad`prochain dans ${U.fmtClock(Math.max(0, Math.round(x.next)))}` : '', k > 1 ? trad`temps ×${k}` : ''].filter(Boolean).join(' · '));
  }

  function renderSpeed() {
    const s = T.speedState(), hold = s.hold > 0, auto = !s.paused && (hold || s.slowed);
    E.spd.hidden = s.fixed;
    if (s.fixed) { if (S.pop === 'time') togglePop(null); return; }
    const ico = hold || s.paused ? 'pause' : 'fast';
    if (E.spd.dataset.ico !== ico) { E.spd.dataset.ico = ico; D.clear(E.speedIco); E.speedIco.append(icon(ICON[ico])); }
    txt(E.speedN, hold ? `${Math.ceil(s.hold)} s` : s.paused ? 'Pause' : `×${s.eff}`);
    txt(E.speedWhy, auto ? s.why : '');
    E.spd.classList.toggle('auto', auto);
    const t = auto ? trad`${s.why} : reprendre à ×${s.base}` : s.paused ? trad('Course en pause : reprendre ou changer la vitesse du temps') : trad`Vitesse du temps ×${s.base} : la changer${S.mode === 'phone' ? '' : trad(' (touches + et −)')}`;
    if (E.spd.title !== t) { E.spd.title = t; E.spd.setAttribute('aria-label', t); }
  }

  /* ---------- affichage ---------- */
  /** Distance affichée en bas : parcourue ('done') ou restante (par défaut) ; le choix est gardé (ui.hudDist). */
  const distDone = () => store.state.ui.hudDist === 'done';

  /* ---------- profil d'élévation, en haut de l'écran (la pente l'ouvre et le ferme) ---------- */
  const PROF_BARS = 90, PROF_BASE = 90, PROF_TOP = 8, PROF_SPAN = 80; // tranches colorées ; bas et haut de la courbe (sur 100) ; écart d'altitude minimal (m) : un parcours plat reste plat
  /** Dessin du profil : altitudes régulières ele (pas step, longueur L) → courbe en % du cadre, tranches de même pente, dénivelé positif cumulé. */
  function profileShape(ele, step, L) {
    const n = ele.length, up = new Float32Array(n);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, ele[i]); hi = Math.max(hi, ele[i]); if (i) up[i] = up[i - 1] + Math.max(0, ele[i] - ele[i - 1]); }
    const span = Math.max(PROF_SPAN, hi - lo);
    const at = (a, s) => { const x = U.clamp(s / step, 0, n - 1), i = Math.min(n - 2, Math.floor(x)); return n < 2 ? a[0] : a[i] + (a[i + 1] - a[i]) * (x - i); };
    const y = (e) => PROF_BASE - (PROF_BASE - PROF_TOP) * (e - lo) / span;
    const eleAt = (s) => at(ele, s), p = (s) => `${(s / L * 100).toFixed(2)} ${y(eleAt(s)).toFixed(2)}`;
    const bars = [], line = [p(0)];
    for (let k = 0; k < PROF_BARS; k++) {
      const a = L * k / PROF_BARS, m = L * (k + 0.5) / PROF_BARS, b = L * (k + 1) / PROF_BARS, color = PYR.charts.gradeColor((eleAt(b) - eleAt(a)) / (b - a));
      const last = bars[bars.length - 1];
      if (last && last.color === color) { last.pts.push(p(m), p(b)); last.b = b; } else bars.push({ a, b, color, pts: [p(a), p(m), p(b)] });
      line.push(p(m), p(b));
    }
    return { L, eleAt, y: (s) => y(eleAt(s)), upLeft: (s) => Math.max(0, up[n - 1] - at(up, s)), line: 'M' + line.join('L'),
      bars: bars.map((x) => ({ color: x.color, d: `M${(x.a / L * 100).toFixed(2)} 100L${x.pts.join('L')}L${(x.b / L * 100).toFixed(2)} 100Z` })) };
  }
  H.profileShape = profileShape;

  function toggleProfile() { S.prof = !S.prof; update(true); }

  function buildProfile(c) {
    const P = E.profShape = profileShape(c.ele, c.step, c.length), svg = node('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    for (const x of P.bars) svg.append(node('path', { d: x.d, fill: x.color }));
    // la partie déjà parcourue s'assombrit, sous la courbe seulement
    const clip = node('clipPath', { id: 'h3-prof-clip' }); clip.append(node('path', { d: P.line + 'V100H0Z' }));
    E.profDone = node('path', { d: '', class: 'h3-prof-done', 'clip-path': 'url(#h3-prof-clip)' });
    svg.append(clip, E.profDone, node('path', { d: P.line, class: 'h3-prof-line' }));
    E.profAlt = h('b'); E.profUp = h('b'); E.profDot = h('i', { class: 'h3-prof-dot' });
    // sprints et sommets classés : un trait, et leur nom s'il y a la place
    const marks = [];
    let free = -1;
    for (const cp of (G.cps || []).filter((x) => x.type !== 'finish')) {
      const x = cp.s / P.L * 100, name = cp.hors ? '€' : cp.type === 'sprint' ? 'S' : PYR.classif.catOf(cp.cat).short.replace(/ cat\.$|^Cat\. /, '');
      const m = h('span', { class: 'h3-prof-mark ' + cp.type }, x >= free && x < 97 ? h('em', null, name) : null);
      m.style.left = x.toFixed(2) + '%';
      if (x >= free) free = x + 7;
      marks.push(m);
    }
    D.clear(E.prof);
    E.prof.append(h('div', { class: 'h3-prof-head' }, h('span', null, h('span', { class: 'h3-long' }, trad('Altitude ')), h('span', { class: 'h3-short' }, trad('Alt. ')), E.profAlt), h('span', null, 'D+ ', h('span', { class: 'h3-long' }, trad('restant ')), E.profUp)), h('div', { class: 'h3-prof-box' }, svg, ...marks, E.profDot));
  }

  function renderProfile(s) {
    const c = G.ctx && G.ctx.course, open = S.prof && !!c && c.length > 0;
    if (E.prof.hidden !== !open) { E.prof.hidden = !open; E.root.toggleAttribute('data-prof', open); }
    if (E.gradeBtn.getAttribute('aria-expanded') !== String(open)) E.gradeBtn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    if (S.profOf !== c.ele || S.profCps !== G.cps) { S.profOf = c.ele; S.profCps = G.cps; buildProfile(c); }
    const P = E.profShape, at = U.clamp(s.s, 0, P.L), x = (at / P.L * 100).toFixed(2);
    txt(E.profAlt, `${fmt(P.eleAt(at), 0)} m`);
    txt(E.profUp, `${fmt(P.upLeft(at), 0)} m`);
    if (E.profX !== x || !E.profDot.style.left) {
      E.profX = x;
      E.profDone.setAttribute('d', `M0 0H${x}V100H0Z`);
      E.profDot.style.left = x + '%'; E.profDot.style.top = P.y(at).toFixed(2) + '%';
    }
  }

  function renderInfos(s) {
    txt(E.hr, Number.isFinite(s.hrBpm) ? fmt(s.hrBpm, 0) : '–');
    const said = HR_TITLE[s.hrFrom] || HR_TITLE.model, cell = E.hr.closest('.h3-info');
    if (cell.title !== said) cell.title = said;
    txt(E.power, fmt(s.p, 0));
    E.power.classList.toggle('cap', !!s.capped);
    E.power.classList.toggle('long', s.p >= 999.5);
    txt(E.speed, fmt(s.v, 1));
    txt(E.grade, fmt(s.grade, 1).replace('-', '−'));
    const done = distDone(), dist = done ? s.s : s.rest;
    txt(E.togo, fmt(dist / 1000, dist < 99950 ? 1 : 0));
    if (E.togoBtn.dataset.done !== String(done)) {
      E.togoBtn.dataset.done = String(done);
      D.clear(E.togoIco); E.togoIco.append(icon(done ? ICON.route : ICON.flag));
      D.clear(E.togoUnit); E.togoUnit.append('km ', h('span', { class: 'h3-long' }, done ? trad('parcourus') : trad('restants')), h('span', { class: 'h3-short' }, done ? trad('faits') : trad('rest.')));
      E.togoBtn.title = done ? trad('Distance parcourue : afficher la distance restante') : trad('Distance restante : afficher la distance parcourue');
      E.togoBtn.setAttribute('aria-label', E.togoBtn.title);
    }
    renderProfile(s);
    const dr = Number(s.draft) || 0;
    E.draft.hidden = dr < 3;
    if (dr >= 3) txt(E.draft, trad`abri −${fmt(dr, 0)}`);
    txt(E.time, U.fmtClock(s.t));
    // le cœur bat à la FC ; sur téléphone, le bord de l'écran rougit quand l'anaérobie passe sous 40 % et bat avec lui
    const me = G.me, hr = Number.isFinite(s.hrBpm) && s.hrBpm > 30 ? s.hrBpm : 0, beat = hr ? 60 / hr : 0;
    if (Math.abs(beat - S.beat) > 0.03 * Math.max(beat, 0.1)) { S.beat = beat; E.root.style.setProperty('--beat', (beat || 1).toFixed(3) + 's'); }
    E.heart.classList.toggle('beat', !!hr && !me.incident);
    const red = S.mode === 'phone' && feelOn('redEdge') && !me.finished ? U.clamp((EDGE_FROM - s.wf) / EDGE_FROM, 0, 1) : 0;
    E.edge.style.setProperty('--edge', red.toFixed(2));
    E.edge.classList.toggle('on', red > 0.02);
    // pour les vibrations (vibeTick)
    const L = T.steerable() ? me.lat : null, crash = !!(me.incident && me.incident.type === 'crash');
    S.feel.wf = s.wf; S.feel.hr = hr; S.feel.v = s.v;
    S.feel.zone = L && L.manual ? Steer.zone(L.y, Steer.edgeOf(G.ctx.course, me.st.s, L.edgeMax)) : 'road';
    if (crash && !S.feel.crash) vibrate([220, 80, 320]);
    S.feel.crash = crash;
  }

  /** Une ligne est-elle assez proche pour que chaque appui la vise (sprint intermédiaire, sommet classé, arrivée) ? */
  const nearLine = (s) => !G.finished && ((s.rest > 0 && s.rest <= Tac.SPRINT_REACH) || Tac.lineFor(G.me, G.cps, 'sprint') !== null);

  function renderDials(s) {
    // effort : la consigne remplit l'arc (ce que tu produis pendant une accélération ou une tactique), l'aiguille montre ce que tu produis
    const set = T.pctOf(G.me), cur = T.pctNow(G.me), val = set === null || s.boost > 0 ? cur : set;
    fillArc(E.arcLow, val / 100);
    fillArc(E.arcHigh, (val - 100) / (PCT_MAX - 100));
    E.needle.setAttribute('transform', `rotate(${angleOf(cur).toFixed(1)} ${MID} ${MID})`);
    txt(E.pct, trad`${fmt(val, 0)} %`);
    E.pct.classList.toggle('high', val > 100);
    E.slider.setAttribute('aria-valuenow', String(Math.round(val)));
    const sprint = nearLine(s);
    if (E.accel.dataset.sprint !== String(sprint)) {
      E.accel.dataset.sprint = String(sprint);
      D.clear(E.accelIco); E.accelIco.append(icon(sprint ? ICON.flag : ICON.accel));
      E.accelTxt.textContent = sprint ? 'SPRINT' : trad('ACCÉLÉRER');
    }
    // réserves
    const aer = s.fuel ? s.fuel.energy : null;
    for (const el of [E.aer, E.aerOff]) el.style.display = aer === null ? 'none' : '';
    E.aerBox.hidden = aer === null;
    if (aer !== null) { fillArc(E.aer, aer); txt(E.aerPct, trad`${fmt(U.clamp(aer, 0, 1) * 100, 0)} %`); }
    fillArc(E.ana, s.wf);
    txt(E.anaPct, trad`${fmt(U.clamp(s.wf, 0, 1) * 100, 0)} %`);
    E.dialL.classList.toggle('low', aer !== null && aer < 0.2);
    E.dialL.classList.toggle('over', !!s.over);
    // pilotage manuel : le disque freine ; automatique : il montre l'action en cours et ouvre les ordres (renderTop)
    const manual = T.manual();
    if (!manual && E.brake.classList.contains('on')) { E.brake.classList.remove('on'); PYR.steerInput.setBrakeButton(false); }
    E.dialL.classList.toggle('manual', manual);
  }

  function renderTop(s) {
    const team = !!G.team, me = G.me, p = S.pos.get(me.id) || s.rank;
    E.posBtn.hidden = !(p && s.total > 1);
    if (!E.posBtn.hidden) { if (E.rankN.dataset.p !== String(p)) { E.rankN.dataset.p = String(p); D.clear(E.rankN); E.rankN.append(String(p), h('sup', null, trad.rang(p, T.fem()))); } txt(E.rankT, `/ ${s.total}`); }
    E.team.hidden = !team;
    E.root.toggleAttribute('data-team', team);
    E.side.classList.toggle('team', team);
    if (team) {
      txt(E.meName, String(me.name).split(/\s+/)[0]);
      for (const [b, dir, where] of [[E.prev, -1, trad('derrière')], [E.next, 1, trad('devant')]]) {
        const n = T.nearRider(dir), t = n ? trad`${n.r.name}, ${fmt(Math.abs(n.d), 0)} m ${where} : piloter` : trad`Pas de coéquipier ${where}`;
        b.disabled = !n;
        if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); }
      }
    }
    // au milieu du compteur des réserves, en pilotage automatique : l'action en cours, avec le temps ou la distance qui restent
    const b = Tac.brief(me, G.rules || {}), doingNow = !me.incident && !G.auto ? ACTIONS.find((a) => a.id === b.id) : null;
    const name = me.incident ? (me.incident.type === 'crash' ? trad('Chute !') : trad('Crevaison !')) : G.auto ? trad('Pilote auto') : SHORT[b.id], left = me.incident || G.auto ? '' : b.left;
    const ico = doingNow ? doingNow.id : me.incident ? 'incident' : 'radio';
    if (E.now.dataset.act !== ico) {
      E.now.dataset.act = ico;
      D.clear(E.nowIco); E.nowIco.append(icon(doingNow ? doingNow.d : me.incident ? ICON.alert : ICON.radio));
    }
    txt(E.nowTxt, name || trad('Allure libre'));
    txt(E.nowX, left);
  }

  /* ---------- sensations : vibrations (navigator.vibrate : Android ; rien sur iPhone) ---------- */
  const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const feelOn = (id) => prefs()[id] !== false;
  function vibrate(pattern) {
    if (S.mode !== 'phone' || !canVibrate() || !feelOn('vibe')) return;
    try { navigator.vibrate(pattern); } catch (e) { /* refusé (pas encore de geste sur la page) */ }
  }
  /** Toutes les 50 ms, sur téléphone : battement de cœur (anaérobie sous 20 %), grondement sur le bas-côté ou hors de la route. */
  function vibeTick() {
    if (S.mode !== 'phone' || !G || !G.running || G.finished || document.hidden) return;
    const f = S.feel, now = performance.now();
    if (f.zone !== 'road' && f.v > 7 && now >= S.rumbleAt) { vibrate(f.zone === 'out' ? 60 : 35); S.rumbleAt = now + (f.zone === 'out' ? 140 : 200); return; }
    if (f.wf < VIBE_FROM && f.hr > 0 && now >= S.beatAt) { vibrate([22, 110, 14]); S.beatAt = now + 60000 / f.hr; }
  }

  function nudge(r, d) {
    const cur = T.pctOf(r);
    T.setPct(snap5((cur === null ? T.pctNow(r) : cur) + d), r);
    update(true);
  }

  /** Applique les éléments masqués (ui.hud3d) : attribut lu par hud3d.css, y compris pour l'alerte (#hud-banner) hors du HUD. */
  function applyPrefs() {
    const p = prefs();
    document.body.dataset.h3Off = WIDGETS.filter((w) => p[w.id] === false).map((w) => w.id).join(' ');
  }

  function update(force) {
    if (!S.mode || !G || !G.me || !G.st) return;
    const now = performance.now();
    if (!force && now - S.at < UPDATE_MS) return;
    S.at = now;
    const s = T.snapshot();
    mirror(E.point, $('#hud-next'));
    mirror(E.wx, $('#hud-wx'));
    const pr = prefs();
    const more = pr.time !== false || (pr.point !== false && !E.point.hidden) || (pr.wx !== false && !E.wx.hidden);
    E.side.classList.toggle('low', more);
    E.root.toggleAttribute('data-more', more);
    renderSteer();
    renderSpeed();
    renderAfter();
    if (!s) return;
    const key = riders().map((r) => r.id).join('|') + '#' + (G.race ? G.race.seed : '');
    if (key !== S.key) { S.key = key; S.pos.clear(); S.actsFor = null; if (S.pop) togglePop(null); }   // nouvelle course, autre équipe
    if ((G.team || S.pop === 'rank') && now - S.rankAt > RANK_MS) { S.rankAt = now; renderRank(); }
    else if (!G.team && S.pos.size) S.pos.clear();
    renderInfos(s);
    renderDials(s);
    renderTop(s);
    if (S.pop === 'acts') renderActs();
    else if (S.pop === 'team') renderTeam();
  }

  /** Trajectoire manuelle : l'alerte de bas-côté, de glissade et de virage trop rapide, avec les autres messages. */
  function renderSteer() {
    const me = G.me, L = T.steerable() ? me.lat : null;
    let warn = '';
    if (L && L.manual && !me.incident) {
      const zn = Steer.zone(L.y, Steer.edgeOf(G.ctx.course, me.st.s, L.edgeMax));
      if (zn !== 'road') warn = zn === 'verge' ? trad('Bas-côté : reviens sur la route !') : trad('Hors de la route !');
      else if (L.slip > 0.05) warn = trad('Ça glisse : redresse le vélo et lâche les freins !');
      else if (!L.guard && (L.hot || Math.abs(L.drift || 0) > 0.3)) warn = trad('Trop vite pour le virage : freine !');
    }
    const helps = !warn && L && L.manual && L.guard && !me.incident && me.st.braking && !(G.steerIn && G.steerIn.brake > 0) && !(me.cond.vCap < me.st.v + 0.5);
    if (helps) warn = trad('L’aide freine pour le virage');
    E.warn.classList.toggle('calme', !!helps);
    E.warn.hidden = !warn;
    if (warn) txt(E.warn, warn);
  }

  /** Recopie une puce de tab-game.js (prochain point, météo) : texte et visibilité. */
  function mirror(el, src) {
    const show = !!src && !src.hidden && !!src.textContent.trim();
    el.hidden = !show;
    if (show && el.textContent !== src.textContent) el.textContent = src.textContent;
  }

  /** Classement de l'étape : les cinq premiers (trois sur téléphone), puis toi (et tes équipiers en mode équipe), avec l'écart sur la tête. */
  function renderRank() {
    const rows = T.boardRows ? T.boardRows() : [];
    S.pos = new Map(rows.map((x, i) => [x.me ? G.me.id : x.id, i + 1]));
    if (S.pop !== 'rank') return;
    const box = E.pops.rank, list = h('ol', { class: 'h3-rank-list' });
    D.clear(box);
    box.append(h('div', { class: 'h3-pophead' }, trad`Étape · ${rows.length} ${T.word(rows.length)}`), list);
    if (!rows.length) return;
    const lead = rows[0], mine = new Set(riders().map((r) => r.id)), isMine = (x) => x.me || mine.has(x.id);
    const gapOf = (x) => {
      if (x === lead) return lead.fin ? U.fmtClock(lead.time) : trad('tête');
      if (x.fin && lead.fin) return '+' + U.fmtClock(Math.max(0, x.time - lead.time));
      if (x.fin) return U.fmtClock(x.time);
      return '+' + U.fmtClock(Math.max(0, lead.dt - x.dt));
    };
    const show = new Set(rows.slice(0, S.mode === 'phone' ? 3 : 5));
    for (const x of rows) if (isMine(x)) show.add(x);
    let prev = -1;
    rows.forEach((x, i) => {
      if (!show.has(x)) return;
      if (prev >= 0 && i > prev + 1) list.appendChild(h('li', { class: 'h3-gap', 'aria-hidden': 'true' }, '…'));
      prev = i;
      list.appendChild(h('li', { class: isMine(x) ? 'mine' : null, value: String(i + 1) },
        h('span', { class: 'h3-r' }, String(i + 1)), tint(h('i', { class: 'h3-dot' }), x.color), h('span', { class: 'h3-n' }, x.me && !G.team ? trad('Toi') : x.name), h('span', { class: 'h3-g' }, gapOf(x))));
    });
  }

  /* ---------- menu (Échap) ---------- */
  /** Ouvre le menu sur l'onglet tab ('race', 'profile', 'classif', 'display', 'result'). La course est mise en pause, sauf en direct. */
  H.menu = function (tab) {
    if (!S.mode) return;
    if (S.pop) togglePop(null);
    if (S.menu && !S.menu.closed) { S.menu.close(); return; }
    S.pausedByMenu = false;
    if (G.running && !G.finished && G.mode !== 'live') { T.togglePause(); S.pausedByMenu = true; }
    const tabs = [
      { id: 'race', label: trad('Course') }, { id: 'profile', label: trad('Profil') }, { id: 'classif', label: trad('Classements') }, { id: 'display', label: trad('Affichage') },
    ];
    if (G.finished && !G.after) tabs.unshift({ id: 'result', label: trad('Résultat') });
    const seg = h('div', { class: 'seg-control h3-tabs', role: 'tablist' });
    const body = h('div', { class: 'h3-menu-body' });
    const panes = {};
    const open = (id) => {
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.tab === id));
      for (const k of Object.keys(panes)) panes[k].hidden = k !== id;
      if (id === 'profile' && G.chart) { // toute l'étape (la largeur choisie au zoom revient à la fermeture du menu)
        const z = G.chart.zoom;
        if (S.span === undefined) S.span = z.userSpan;
        z.manual = false; z.userSpan = 1; z.ensureVisible(z.lastF);
        setTimeout(() => G.chart.surface.request(), 30);
      }
    };
    for (const t of tabs) seg.appendChild(h('button', { type: 'button', role: 'tab', 'data-tab': t.id, onclick: () => open(t.id) }, t.label));
    panes.race = paneRace();
    panes.profile = h('div', { class: 'h3-pane h3-pane-profile' });
    panes.classif = h('div', { class: 'h3-pane' });
    panes.display = paneDisplay();
    if (G.finished && !G.after) panes.result = h('div', { class: 'h3-pane' });
    for (const k of Object.keys(panes)) body.appendChild(panes[k]);
    // le profil de l'étape (le graphique de la page, qui suit le coureur) et les classements viennent dans le menu le temps qu'il est ouvert
    park($('.bottom-view[data-view="game"]'), panes.profile);
    park($('#game-classif'), panes.classif);
    if (panes.result) park($('#game-result'), panes.result);
    const actions = [];
    if (G.mode !== 'live') actions.push({ label: trad('Recommencer'), onClick: () => { T.reset(); T.start(); } });
    actions.push({ label: trad('Tous les réglages'), onClick: () => quitTo('reglages') });
    actions.push({ label: trad('Menu principal'), onClick: () => quitTo('jouer') });
    actions.push({ label: trad('Accueil'), onClick: () => quitTo('home') });
    actions.push({ label: G.finished ? trad('Fermer') : trad('Reprendre'), primary: true });
    S.menu = D.modal({
      title: G.after ? trad('Menu (la course continue)') : G.finished ? trad('Arrivée') : G.mode === 'live' ? trad('Menu (la course continue)') : 'Pause',
      body: [seg, body], actions, wide: true,
      onClose: () => {
        if (S.span !== undefined && G.chart) { const z = G.chart.zoom; z.userSpan = S.span; z.ensureVisible(z.lastF); }
        S.span = undefined;
        unpark();
        S.menu = null;
        if (S.pausedByMenu && !G.running && !G.finished) T.togglePause();
        S.pausedByMenu = false;
        update(true);
      },
    });
    S.menu.el.classList.add('h3-menu');
    // le profil et les classements ne sont pas tenus à jour tant qu'ils sont cachés (tab-game.js, bare)
    G.boardDirty = true;
    if (G.me && G.st && G.ctx && !G.finished) T.renderHud(true);
    open(tab || (G.finished && !G.after ? 'result' : 'race'));
  };

  function quitTo(page) {
    S.pausedByMenu = false; // on part : pas de reprise
    PYR.app.go(page);
  }

  /** Onglet « Course » : où l'on en est, et les touches. */
  function paneRace() {
    const s = T.snapshot();
    const lines = [];
    if (s) {
      lines.push(h('p', null, trad`${fmt(s.s / 1000, 1)} km parcourus, ${fmt(s.rest / 1000, 1)} km avant l'arrivée · ${U.fmtClock(s.t)} de course`));
      if (s.rank && s.total) lines.push(h('p', null, trad`${s.rank}ᵉ sur ${s.total}`));
    }
    const rules = G.rules || {};
    lines.push(h('p', { class: 'hint' }, rules.arcade
      ? trad('Niveau Arcade : l\'effort, l\'endurance (glycogène) et l\'effort court (W′) ; ni chaleur, ni hydratation. Au-dessus de ta courbe de puissance record, le W′ se vide plus vite et se recharge moins vite : 2 fois à 5 % de dépassement, 4 fois à 10 %, 5 fois au plus.')
      : trad('Niveau Simulation : le modèle complet des réglages de la partie.')));
    const k = (keys, what) => h('div', null, ...keys.map((x) => h('kbd', null, x)), ' ', what);
    // en pilotage manuel, ton coureur ne prend plus d'ordre : ni leurs touches, ni leurs boutons
    const orders = !T.handsOn(), isOrder = (id) => id !== 'eat' && ACTIONS.some((a) => a.id === id);
    if (!orders) lines.push(h('p', { class: 'hint' }, trad('Pilotage manuel : l\'effort, les virages et les freins sont à toi. Pour donner des ordres à ton coureur, repasse le pilotage en Auto (menu ☰') + (S.mode === 'phone' ? '' : trad(', touche V ou bouton Y')) + ').'));
    if (S.mode !== 'phone') lines.push(h('div', { class: 'keys h3-keys' },
      k(['↑', '↓'], trad('effort ±5 % (Maj : ±25 %)')), k(['1', '…', '5'], trad('effort 55, 75, 90, 100, 120 %')), k(['0'], trad('roue libre')),
      ...(orders ? [k(['U'], trad('remonter en tête')), k(['6'], trad('attaquer')), k(['S'], trad('suivre les attaques')), k(['T'], trad('rouler en tête')), k(['9'], trad('relais')), k(['8'], trad('dans les roues'))] : []),
      k(['7'], trad('accélérer (tapote)')), k(['M'], trad('manger')),
      G.team ? k(['N'], trad('coureur suivant')) : null, k(['C'], trad('caméra')), k(['H'], trad('masquer le HUD')), k(['P'], trad('profil')),
      k(['V'], trad('pilotage auto (ordres) ↔ manuel')), k(['←', '→'], trad('piloter (manuelle) ou changer de rang')), k(['F'], trad('freiner')),
      k(['+', '−'], trad('vitesse du temps')), k([trad('Espace')], 'pause'), k([trad('Échap')], 'menu')));
    if (S.mode !== 'phone') lines.push(h('div', { class: 'h3-padkeys' }, h('h4', null, trad('Manette')), h('p', { class: 'hint' }, trad('Stick gauche : tourner · gâchette gauche : freiner · gâchette droite : puissance · B maintenu : dans la roue · stick droit ↑ ↓ : consigne · ') + PYR.steerInput.PAD_ACTIONS.filter((a) => orders || !isOrder(a.act)).map((a) => a.label).join(' · '))));
    return h('div', { class: 'h3-pane' }, ...lines);
  }

  /** Réglages du monde réaliste (style, qualité graphique, banc d'essai) : ils s'ouvrent dans la vue, le HUD s'efface ; fermés, on retrouve le menu. */
  H.worldSettings = function (on) {
    if (!!on === document.body.hasAttribute('data-h3-monde')) return;
    document.body.toggleAttribute('data-h3-monde', on);
    if (on) {
      const paused = S.pausedByMenu;
      S.pausedByMenu = false;                       // la course reste en pause pendant le réglage
      if (S.menu && !S.menu.closed) S.menu.close();
      S.worldPaused = paused;
      PYR.view3d.command('settings', { on: true });
    } else {
      PYR.view3d.command('settings', { on: false });
      H.menu('display');
      S.pausedByMenu = S.pausedByMenu || !!S.worldPaused;
      S.worldPaused = false;
    }
  };

  /** Onglet « Affichage » : une case par élément du HUD. */
  function paneDisplay() {
    const p = prefs();
    const box = h('div', { class: 'field checks h3-display' });
    for (const w of WIDGETS) {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = p[w.id] !== false;
      cb.addEventListener('change', () => {
        const next = Object.assign(prefs(), { [w.id]: cb.checked });
        store.set('ui.hud3d', next, true);
        applyPrefs();
        update(true);
      });
      box.appendChild(h('label', null, cb, ' ', w.label));
    }
    const feel = h('div', { class: 'field checks h3-display' });
    for (const w of FEEL) {
      if (w.id === 'vibe' && !canVibrate()) continue; // iPhone : pas de vibrations depuis une page web
      const cb = h('input', { type: 'checkbox' });
      cb.checked = p[w.id] !== false;
      cb.addEventListener('change', () => { store.set('ui.hud3d', Object.assign(prefs(), { [w.id]: cb.checked }), true); update(true); });
      feel.appendChild(h('label', null, cb, ' ', w.label));
    }
    // aide au pilotage (trajectoire manuelle)
    const aids = PYR.handling.AIDS, sel = h('select', { class: 'h3-aid', 'aria-label': trad('Aide au pilotage') }, aids.map((a) => h('option', { value: a.id }, a.label)));
    const help = h('p', { class: 'hint' });
    const showAid = () => { sel.value = T.steerAid(); help.textContent = (aids.find((a) => a.id === sel.value) || aids[0]).help + '.'; };
    sel.addEventListener('change', () => { store.set('game.steerAid', sel.value, true); showAid(); });
    showAid();
    const aid = h('div', { class: 'field' }, h('label', null, trad('Aide au pilotage (trajectoire manuelle) '), sel), help);
    const keep = h('input', { type: 'checkbox' });
    keep.checked = T.roadGuard();
    keep.addEventListener('change', () => { store.set('game.roadGuard', keep.checked, true); update(true); });
    aid.append(h('label', { class: 'h3-garde' }, keep, trad(' Rester sur la route : freine tout seul avant un virage pris trop vite, et garde le vélo sur la chaussée')));
    // réalité virtuelle : le casque se lance d'ici (la vue n'a plus de bouton VR)
    const vr = PYR.view3d && PYR.view3d.vrSupported()
      ? h('button', { class: 'btn primary h3-vr-go', type: 'button', onclick: () => { if (S.menu && !S.menu.closed) S.menu.close(); PYR.view3d.enterVR(); } }, trad('🥽 Passer dans le casque'))
      : h('p', { class: 'hint h3-vr-none' }, trad('Aucun casque de réalité virtuelle prêt. Sur ordinateur, choisis « Avec casque VR » avant de lancer la partie (écran de jeu, Réglages, Affichage) ; sinon, ouvre Wattlas dans le navigateur du casque (Meta Quest, par exemple).'));
    const gfx = h('button', { class: 'btn h3-gfx', type: 'button', onclick: () => H.worldSettings(true) }, trad('Style et qualité graphique'));
    return h('div', { class: 'h3-pane' }, gfx, h('p', { class: 'hint' }, trad('Les éléments affichés par-dessus la vue 3D. La touche H masque ou affiche tout le HUD.')), box,
      h('h4', { class: 'h3-feel-head' }, 'Sensations'), feel, aid,
      h('h4', { class: 'h3-feel-head' }, trad('Réalité virtuelle')), vr);
  }

  /* ---------- clavier (tab-game.onKey le passe ici d'abord ; vrai si la touche est prise) ---------- */
  H.onKey = function (e) {
    if (!S.mode) return false;
    const k = e.key, kl = k.length === 1 ? k.toLowerCase() : k;
    const me = G.me;
    if (k === 'Escape' && T.filming()) { T.skipFilm(); return true; }
    if (k === 'Escape' && S.pop) { togglePop(null); return true; }
    if (k === 'Escape') { if (document.body.hasAttribute('data-h3-monde')) H.worldSettings(false); else H.menu(); return true; }
    if (kl === 'h') { document.body.toggleAttribute('data-h3-hidden'); return true; }
    if (kl === 'p') { H.menu('profile'); return true; }
    if (kl === 'c') { if (PYR.view3d) PYR.view3d.command('camera'); return true; }
    if (!me) return false;
    if (k === '+' || k === '=' || k === '-') { T.stepSpeed(k === '-' ? -1 : 1); if (S.pop === 'time') buildTime(); update(true); return true; }
    // trajectoire : V bascule automatique ↔ manuelle ; en manuelle, ← → et F se tiennent enfoncées (le relâchement : steer-input.js)
    if (T.steerable()) {
      if (kl === 'v') { T.toggleSteer(); update(true); return true; }
      if (kl === 'f' || (T.steerMode() === 'manual' && (k === 'ArrowLeft' || k === 'ArrowRight'))) { PYR.steerInput.key(k, e.code, true); return true; }
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') { nudge(me, (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 25 : PCT_STEP)); return true; }
    if (k === 'PageUp' || k === 'PageDown') { nudge(me, (k === 'PageUp' ? 25 : -25)); return true; }
    if (k === '0') { T.setPct(0, me); update(true); return true; }
    const n = '12345'.indexOf(k);
    if (n >= 0) { T.setPct(PRESETS[n], me); update(true); return true; }
    // 7 : Accélérer, à appuis répétés (l'effort monte au-delà de la consigne, puis retombe sans appui)
    if (k === '7') { T.sprintTap(); update(true); return true; }
    const a = ACTIONS.find((x) => x.key && x.key.toLowerCase() === kl);
    if (a) { T.act(a.id, me); update(true); return true; }
    return false;
  };

  /* ---------- montage (game-mobile.js) ---------- */
  H.mount = function (mode) {
    S.mode = mode;
    S.actsFor = null;
    E.root.dataset.mode = mode;
    E.root.hidden = false;
    const touch = mode === 'phone' || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    E.accelHint.textContent = touch ? trad('tapote !') : trad('touche 7');
    E.brakeHint.textContent = touch ? trad('maintiens') : trad('touche F');
    applyPrefs();
    togglePop(null);
    clearInterval(S.vibeTimer);
    S.vibeTimer = mode === 'phone' && canVibrate() ? setInterval(vibeTick, 50) : null;
    update(true);
  };

  H.unmount = function () {
    if (S.menu && !S.menu.closed) S.menu.close();
    S.mode = null;
    togglePop(null);
    E.root.hidden = true;
    clearInterval(S.vibeTimer); S.vibeTimer = null;
    document.body.removeAttribute('data-h3-hidden');
  };
  /** Un geste (toucher dans la vue 3D, Démarrer) : il ferme la liste ouverte ; sur téléphone, c'est l'occasion de passer en plein écran. */
  H.gesture = () => { if (S.pop) togglePop(null); autoFullscreen(); if (T.manual()) PYR.steerInput.wakeTilt(); };

  /** Le HUD est à l'écran ; son menu (profil de l'étape, classements) est ouvert. */
  H.active = () => !!S.mode;
  H.menuOpen = () => !!S.menu && !S.menu.closed;

  H.update = (s) => update(false);
  /** Effort du coureur piloté ±d % (manette). */
  H.effort = (d) => { if (S.mode && G.me) nudge(G.me, d); };
  H.refresh = () => update(true);

  /** Arrivée : le menu s'ouvre sur le résultat (Rejouer, Quitter). */
  /** Vrai pendant que le joueur choisit un coureur de son équipe. */
  H.choosing = () => S.pop === 'team';

  H.finished = function () {
    update(true);              // le bandeau de l'attente s'en va
    if (S.menu && !S.menu.closed) S.menu.close();
    setTimeout(() => H.menu('result'), 400);
  };

  /** Liens de la carte de départ (avant la course, sans entête : retour à la page de choix ou à l'accueil). */
  function lobbyLinks() {
    const panel = $('.side .panel[data-panel="game"]');
    if (!panel || panel.querySelector('.h3-lobby-nav')) return;
    const root = PYR.root || '../';
    panel.prepend(h('nav', { class: 'h3-lobby-nav', 'aria-label': 'Navigation' },
      h('a', { class: 'btn ghost small', href: root + 'Jouer/index.html' }, trad('← Écran de jeu')),
      h('a', { class: 'btn ghost small', href: root + 'index.html' }, trad('Accueil'))));
  }

  H.init = function () {
    if (!on() || E.root) return;
    T = PYR.tabGame;
    G = T.state;
    build();
    lobbyLinks();
    applyPrefs();
  };

  H.STEERS = STEERS;
  H.WIDGETS = WIDGETS;
  H.ACTIONS = ACTIONS;
  H.PCT_MAX = PCT_MAX;
  H.PCT_STEP = PCT_STEP;
  H.PRESETS = PRESETS;
  H.cam = renderCam;
  PYR.hud3d = H;
})(globalThis.PYR = globalThis.PYR || {});
