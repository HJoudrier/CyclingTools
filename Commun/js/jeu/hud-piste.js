/* author : Hugo Joudrier-Faure */
/* Wattlas — piste : l'écran posé sur le vélodrome 3D (VirtualRide3DRealiste/piste.html). Mêmes compteurs et mêmes lettres que la route (css/hud3d.css), avec ce
 * que demande la piste :
 *   - en haut au centre, la piste vue de dessus : un point par coureur, le tien en couleur, et au milieu le tour, puis ce qui vient (sprint, derny, élimination) ;
 *   - en haut à gauche, ta place, tes points, tes tours d'avance ; sur grand écran, les premiers dessous. La place ouvre le classement ;
 *   - en bas à droite, l'effort (arc de 0 à 150 % de la PC) et, au milieu, Sprint, à tapoter comme Accélérer sur la route ;
 *   - en bas à gauche, l'anaérobie (W′) et, au milieu, un manche : à gauche descendre, à droite monter, d'autant plus vite qu'on le pousse ; le bouton du dessus rend la ligne au coureur (« Ligne auto ») ;
 *   - en bas au centre : cadence (pignon fixe), puissance et abri, vitesse ;
 *   - en haut à droite, la vitesse du temps, l'action en cours, la caméra (cam-menu.js), le menu.
 * Entre deux courses et à la fin : une carte de résultats. Le contrôleur est piste-jeu.js (T). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, U = PYR.util, { h, svg, $ } = D, V = PYR.velodrome, Y = PYR.pisteSuivi;
  const PCT_MAX = 150, HALF = 128, MID = 78, RAY = 65;
  const H = {}, E = {}, S = { pop: null, phone: false, at: 0, full: false, dots: new Map() };
  let T = null;

  const ICON = {
    menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'], fast: ['M4 6l7 6-7 6z', 'M13 6l7 6-7 6z'], pause: ['M8 5v14', 'M16 5v14'], minus: ['M5 12h14'], plus: ['M5 12h14', 'M12 5v14'], left: ['M15 6l-6 6 6 6'], right: ['M9 6l6 6-6 6'],
    heart: ['M12 21s-7.5-4.6-9.5-9.3C1 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z'], bolt: ['M13 2 4 14h7l-1 8 9-12h-7z'], speed: ['M5.6 18.4a9 9 0 1 1 12.8 0', 'M12 13l4-4'], tour: ['M20 12a8 8 0 1 1-3-6.2', 'M20 3v4h-4'], flag: ['M5 21V4', 'M5 4h12l-3 4 3 4H5'], line: ['M4 16c0-7 4-10 8-10s8 3 8 10', 'M8 16c0-4 2-6 4-6s4 2 4 6'],
    tilt: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M3 9l2 3-2 3', 'M21 9l-2 3 2 3'], son: ['M4 9v6h4l5 4V5L8 9z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a8 8 0 0 1 0 11'], muet: ['M4 9v6h4l5 4V5L8 9z', 'M17 10l4 4', 'M21 10l-4 4'],
    vr: ['M3 8h18v9h-6l-2-3h-2l-2 3H3z'], reg: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M15 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4', 'M9 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4'], full: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'], home: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5'],
    rotate: ['M4 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z', 'M16 3a5 5 0 0 1 5 5', 'M19 8l2 0 0-2'], roue: ['M3 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M15 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0', 'M6 12l6-5 6 5'], remonter: ['M6 13l6-6 6 6', 'M6 19l6-6 6 6'], rouler: ['M4 12h12', 'm11 6 6 6-6 6', 'M21 4v16'],
  };
  /** Actions proposées : dans piste-tactique.js (MODES), avec leur touche et ce qu'elles font. */
  const ACTIONS = [
    { id: 'roue', key: '8', name: trad('Dans les roues'), help: trad('À l’abri, dans la roue de celui de devant'), ico: 'roue' },
    { id: 'remonter', key: 'U', name: trad('Remonter en tête'), help: trad('Par l’extérieur, jusqu’aux premières places'), ico: 'remonter' },
    { id: 'attaque', key: '6', name: trad('Attaquer'), help: trad('Un effort violent, puis tenir pour prendre un tour'), ico: 'bolt' },
    { id: 'sprint', key: '7', name: trad('Sprinter'), help: trad('À fond, tant qu’il reste de l’anaérobie'), ico: 'flag' },
    { id: 'seuil', key: '4', name: trad('Rouler au seuil'), help: trad('100 % de ta puissance critique'), ico: 'rouler' },
    { id: 'recup', key: '1', name: trad('Récupérer'), help: trad('Laisser filer pour recharger l’anaérobie'), ico: 'tour' },
  ];
  const SHORT = { recup: trad('Récupérer'), endurance: 'Endurance', tempo: 'Tempo', seuil: trad('Seuil'), pma: trad('Au-dessus'), attaque: trad('Attaque'), sprint: 'Sprint', roue: trad('Dans les roues'), remonter: trad('Remonter'), manuel: trad('Allure libre') };

  /* ---------- outils ---------- */
  const icon = (name) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'h3-ico' }, ICON[name].map((d) => svg('path', { d })));
  const btn = (cls, title, kids, onclick) => h('button', { class: cls, type: 'button', title, 'aria-label': title, onclick }, ...kids);
  const txt = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const fmt = (x, d) => (Number.isFinite(x) ? U.fmt(x, d || 0) : '–');
  const angleOf = (pct) => -HALF + U.clamp(pct / PCT_MAX, 0, 1) * 2 * HALF, CP_AT = angleOf(100);
  const pt = (r, a) => { const t = (a - 90) * Math.PI / 180; return `${(MID + r * Math.cos(t)).toFixed(2)} ${(MID + r * Math.sin(t)).toFixed(2)}`; };
  const arc = (a, b, cls) => svg('path', { d: `M${pt(RAY, a)}A${RAY} ${RAY} 0 ${Math.abs(b - a) > 180 ? 1 : 0} ${b > a ? 1 : 0} ${pt(RAY, b)}`, class: cls, pathLength: 100 });
  const fill = (p, part) => { const v = `${(U.clamp(part, 0, 1) * 100).toFixed(1)} 200`; if (p.getAttribute('stroke-dasharray') !== v) p.setAttribute('stroke-dasharray', v); };
  const ring = (...kids) => svg('svg', { viewBox: '0 0 156 156', 'aria-hidden': 'true', class: 'h3-ring' }, ...kids);
  const kbd = (k) => (k && !S.phone ? h('kbd', null, k) : null);
  const tag = (label, on) => h('span', { class: 'h3-tag' + (on ? ' on' : '') }, label);
  const row = (ico, label, right, onclick, title) => h('button', { class: 'h3-row', type: 'button', title: title || label, onclick }, icon(ico), h('span', null, label), right || null);
  /** Le manche de la hauteur : la boule suit le doigt de gauche à droite et revient au milieu quand on lâche. on(u) : −1 à 1, null au relâchement. */
  function stick(on) {
    const ball = h('span', { class: 'hp-boule' }), word = h('span', { class: 'hp-mot' }, trad('Hauteur'));
    const el = h('div', { class: 'hp-manche', role: 'slider', tabindex: '0', 'aria-label': trad('Hauteur sur la piste : à gauche descendre, à droite monter (flèches gauche et droite)'), 'aria-valuemin': '-100', 'aria-valuemax': '100', 'aria-valuenow': '0', title: trad('Pousse à gauche pour descendre vers la corde, à droite pour monter vers la balustrade (← →)') }, icon('left'), icon('right'), ball, word);
    let id = null, shown = 0;
    const show = (u) => { if (Math.abs(u - shown) < 0.01 && u !== 0) return; shown = u; el.style.setProperty('--u', u.toFixed(2)); el.classList.toggle('on', id !== null || Math.abs(u) > 0.15); txt(word, u > 0.15 ? trad('Monter') : u < -0.15 ? trad('Descendre') : trad('Hauteur')); el.setAttribute('aria-valuenow', String(Math.round(u * 100))); };
    const pick = (e) => { const b = el.getBoundingClientRect(), u = U.clamp((e.clientX - b.left - b.width / 2) / (b.width * 0.32), -1, 1); on(u); show(u); };
    const end = (e) => { if (id === null || e.pointerId !== id) return; id = null; on(null); show(0); };
    el.addEventListener('pointerdown', (e) => { if (id !== null || e.button > 0) return; if (e.cancelable) e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* pointeur déjà parti */ } pick(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) pick(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return { el, follow: (u) => { if (id === null) show(u); } };     // clavier, manette ou téléphone incliné : la boule montre leur commande
  }

  /* ---------- construction ---------- */

  function buildOval() {
    const path = (hh) => { let d = ''; const q = {}; for (let i = 0; i <= 100; i++) { V.at(i * V.L / 100, hh, q); d += `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.z.toFixed(1)}`; } return d + 'Z'; };
    const a = V.at(0, -0.6, {}), b = V.at(0, V.WIDTH, {});
    E.dots = svg('g', {});
    E.lapN = h('b'); E.lapX = h('span'); E.next = h('p');
    E.oval = h('div', { class: 'hp-ovale' }, svg('svg', { viewBox: '-61 -34 122 68', 'aria-hidden': 'true' }, svg('path', { d: path(V.WIDTH / 2), class: 'hp-piste' }), svg('path', { d: path(0), class: 'hp-corde' }), svg('path', { d: `M${a.x} ${a.z}L${b.x} ${b.z}`, class: 'hp-ligne' }), E.dots),
      h('div', { class: 'hp-tour', role: 'status' }, h('div', null, E.lapN, E.lapX), E.next));
  }

  function buildDials() {
    E.low = arc(-HALF, CP_AT - 1.4, 'h3-a-low'); E.high = arc(CP_AT + 1.4, HALF, 'h3-a-high');
    E.needle = svg('g', { class: 'h3-needle' }, svg('path', { d: `M${pt(57, 0)}L${pt(74, 0)}` }), svg('path', { d: `M${pt(57, 0)}L${pt(74, 0)}` }));
    const hit = arc(-HALF, HALF, 'h3-a-hit');
    E.slider = h('div', { class: 'h3-slider', role: 'slider', tabindex: '0', 'aria-label': trad('Effort (% de la puissance critique)'), 'aria-valuemin': '0', 'aria-valuemax': String(PCT_MAX), title: trad('Ton effort, en % de ta puissance critique : touche ou glisse sur l’arc') },
      ring(arc(-HALF, HALF, 'h3-a-back'), arc(-HALF, CP_AT - 1.4, 'h3-a-off'), arc(CP_AT + 1.4, HALF, 'h3-a-off h3-a-red'), E.low, E.high, svg('path', { d: `M${pt(56, CP_AT)}L${pt(75, CP_AT)}`, class: 'h3-a-cp' }), E.needle, hit));
    let drag = false, last = 0;
    const pick = (e, first) => { const b = E.slider.getBoundingClientRect(), a = Math.atan2(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY) * 180 / Math.PI, p = Math.round((U.clamp(a, -HALF, HALF) + HALF) / (2 * HALF) * PCT_MAX / 5) * 5; if (!first && Math.abs(p - last) > 75) return; last = p; T.setPct(p); H.update(true); };
    hit.addEventListener('pointerdown', (e) => { drag = true; hit.setPointerCapture(e.pointerId); pick(e, true); e.preventDefault(); });
    hit.addEventListener('pointermove', (e) => { if (drag) pick(e); });
    for (const t of ['pointerup', 'pointercancel']) hit.addEventListener(t, () => { drag = false; });
    E.slider.addEventListener('wheel', (e) => { e.preventDefault(); T.nudge(e.deltaY < 0 ? 5 : -5); }, { passive: false });
    E.sprintHint = h('small');
    E.sprint = h('button', { class: 'h3-core h3-accel', type: 'button', title: trad('Sprint : tapote à répétition (touche 7) ; l’effort retombe quand tu arrêtes') }, h('span', { class: 'h3-core-ico' }, icon('flag')), h('span', { class: 'h3-core-txt' }, 'SPRINT'), E.sprintHint);
    E.sprint.addEventListener('pointerdown', (e) => { if (e.cancelable) e.preventDefault(); T.tap(); });
    E.sprint.addEventListener('click', (e) => { if (e.detail === 0) T.tap(); });      // touche Entrée : pas de pointerdown
    E.sprint.addEventListener('contextmenu', (e) => e.preventDefault());
    E.pct = h('b', { class: 'h3-pct' });
    E.dialR = h('div', { class: 'h3-dial h3-dial-r' }, E.slider, E.sprint, btn('h3-step h3-minus', trad('Effort −5 %'), [icon('minus')], () => T.nudge(-5)), btn('h3-step h3-plus', trad('Effort +5 %'), [icon('plus')], () => T.nudge(5)), E.pct);
    // à gauche : l'anaérobie autour, la hauteur au milieu
    E.ana = arc(-HALF, HALF, 'h3-a-ana'); E.anaPct = h('b');
    E.stick = stick((u) => PYR.steerInput.setStick(u));
    E.auto = btn('hp-auto', trad('Ligne auto : le coureur choisit sa hauteur (touche V)'), [icon('line'), h('span', null, trad('Ligne auto'))], () => { T.setAuto(!T.auto()); H.update(true); });
    E.dialL = h('div', { class: 'h3-dial h3-dial-l' }, ring(arc(-HALF, HALF, 'h3-a-back'), arc(-HALF, HALF, 'h3-a-off'), E.ana), E.stick.el, E.auto, h('div', { class: 'h3-ress' }, h('div', { class: 'h3-res h3-res-ana', title: trad('Anaérobie (W′) : elle se vide au-dessus de 100 % et se recharge en dessous') }, E.anaPct)));
  }

  function build() {
    buildOval(); buildDials();
    const info = (id, title, ico, unit, cls) => h('div', { class: 'h3-info ' + (cls || ''), title }, h('span', { class: 'h3-val' }, icon(ico), E[id] = h('b', null, '–')), h('span', { class: 'h3-unit' }, ...unit));
    E.draft = h('span', { class: 'h3-draft', title: trad('Part de l’air que t’épargne l’abri des autres') });
    E.infos = h('div', { class: 'h3-infos' }, h('div', { class: 'h3-infos-row' }, info('rpm', trad('Cadence : le pignon est fixe, elle suit la vitesse'), 'tour', [trad('tr/min')]), info('hr', trad('Fréquence cardiaque, mesurée par ton capteur'), 'heart', ['bpm'], 'h3-w-hr'), info('power', trad('Puissance'), 'bolt', ['W', E.draft], 'h3-w-power'), info('v', trad('Vitesse'), 'speed', ['km/h'])));
    E.hrBox = E.hr.closest('.h3-info'); E.hrBox.hidden = true; E.hrBox.querySelector('svg').classList.add('h3-heart');
    E.rankN = h('b'); E.rankT = h('span'); E.pts = h('div', { class: 'hp-pts' }); E.top = h('ol', { class: 'h3-rank-list hp-top', 'aria-hidden': 'true' });
    E.pos = btn('h3-pos h3-opener', trad('Ta place : le classement'), [E.rankN, E.rankT], () => H.toggle('rank'));
    E.tl = h('div', { class: 'h3-tl' }, h('div', { class: 'h3-tlrow' }, E.pos, E.pts), E.top);
    E.spdIco = h('span', { class: 'h3-spd-ico' }); E.spdN = h('b'); E.spdWhy = h('span', { class: 'h3-spd-why' });
    E.spd = btn('h3-tool h3-spd h3-opener', trad('Vitesse du temps'), [E.spdIco, E.spdN, E.spdWhy], () => { if (T.speed().slowed) { H.toggle(null); T.resume(); } else H.toggle('time'); });
    E.actIco = h('span', { class: 'h3-spd-ico' }); E.actTxt = h('span');
    E.act = btn('h3-tool hp-act h3-opener', trad('Ce que fait ton coureur'), [E.actIco, E.actTxt], () => H.toggle('acts'));
    E.menuBtn = btn('h3-tool h3-opener', 'Menu', [icon('menu')], () => H.toggle('menu'));
    E.cam = PYR.camMenu.button(() => H.toggle('cam'));
    const pop = (id, label) => h('div', { class: `h3-pop h3-pop-${id}`, hidden: true, role: 'dialog', 'aria-label': label });
    E.pops = { rank: pop('rank', trad('Classement')), acts: pop('acts', 'Actions'), cam: pop('cam', trad('Caméra')), menu: pop('menu', 'Menu'), time: pop('time', trad('Vitesse du temps')) };
    E.openers = { rank: E.pos, acts: E.act, cam: E.cam, menu: E.menuBtn, time: E.spd };
    E.afterTxt = h('span', { role: 'status' });
    E.after = h('div', { class: 'h3-after', hidden: true }, E.afterTxt, E.afterGo = btn('h3-after-go', '', [trad('Voir le résultat')], () => (T.filming() ? T.skipFilm() : T.settle())));
    E.rotate = h('div', { class: 'h3-rotate' }, icon('rotate'), h('p', null, trad('Tourne ton téléphone : la course se joue en paysage.')));
    E.root = h('div', { class: 'h3 hp', hidden: true }, h('div', { class: 'h3-shade', 'aria-hidden': 'true' }), E.after, E.infos, E.dialL, E.dialR, E.oval, E.tl, ...Object.values(E.pops), h('div', { class: 'h3-tools' }, E.spd, E.act, E.cam, E.menuBtn), E.rotate);
    E.fort = h('div', { class: 'hp-fort', role: 'status' });
    E.side = h('div', { class: 'h3-side hp-side' }, $('#toasts'));
    E.card = h('div', { class: 'hp-carte', hidden: true });
    $('#vue').append(E.side, E.root, E.fort, E.card);
    document.addEventListener('pointerdown', (e) => { if (S.pop && !e.target.closest('.h3-pop, .h3-opener')) H.toggle(null); H.gesture(); }, true);
    PYR.plein.listen(() => { if (S.pop === 'menu') renderMenu(); });
    const mq = window.matchMedia('(max-width: 900px), (max-width: 950px) and (max-height: 520px) and (orientation: landscape)');
    const fit = () => { S.phone = mq.matches; txt(E.sprintHint, S.phone || window.matchMedia('(pointer: coarse)').matches ? trad('tapote !') : trad('touche 7')); document.body.dataset.race = E.root.dataset.mode = S.phone ? 'phone' : 'wide'; H.update(true); };
    if (mq.addEventListener) mq.addEventListener('change', fit); else mq.addListener(fit);
    fit();
    if (S.phone) PYR.steerInput.wakeTilt();
  }

  /* ---------- listes ---------- */

  H.toggle = function (which) {
    S.pop = which && S.pop !== which ? which : null;
    if (S.pop && !H.cardOpen()) H.closeCard();   // la présentation laisse la place à la liste
    for (const id of Object.keys(E.pops)) { E.pops[id].hidden = S.pop !== id; E.openers[id].setAttribute('aria-expanded', String(S.pop === id)); }
    if (S.pop === 'acts') buildActs(); else if (S.pop === 'menu') renderMenu(); else if (S.pop === 'cam') H.cam(); else if (S.pop === 'time') buildTime(); else if (S.pop === 'rank') renderRank();
  };
  /** La vue a changé de caméra, de réglage ou de verrou. */
  H.cam = function () {
    if (!E.cam) return;
    PYR.camMenu.mark(E.cam, PYR.view3d.cam || PYR.camMenu.EMPTY);
    if (S.pop === 'cam') PYR.camMenu.fill(E.pops.cam, PYR.view3d, S.phone, () => H.toggle(null));
  };
  function buildActs() {
    const box = D.clear(E.pops.acts), m = T.mode();
    for (const a of ACTIONS) { const b = row(a.ico, a.name, kbd(a.key), () => { H.toggle(null); T.act(a.id); }, a.help); b.setAttribute('aria-pressed', String(m === a.id)); box.append(b); }
  }
  function renderMenu() {
    const box = D.clear(E.pops.menu), go = (f) => () => { H.toggle(null); f(); }, I = PYR.steerInput, W = PYR.view3d;
    box.append(row(T.speed().paused ? 'fast' : 'pause', T.speed().paused ? trad('Reprendre') : 'Pause', kbd(trad('Espace')), go(T.pause)));
    if (S.phone) box.append(row('tilt', trad('Incliner le téléphone'), tag(I.tiltOn ? trad('Oui') : trad('Non'), I.tiltOn), async () => { const ok = await I.keepTilt(!I.tiltOn); if (!ok && !I.tiltOn) D.toast(trad('Gyroscope indisponible (capteur absent ou permission refusée).'), 'error'); if (S.pop === 'menu') renderMenu(); }, trad('Monter et descendre en inclinant le téléphone')));
    box.append(row(W.sound ? 'son' : 'muet', trad('Son'), tag(W.sound ? trad('Oui') : trad('Non'), W.sound), () => { W.toggleSound(); renderMenu(); }));
    if (W.vrSupported()) box.append(row('vr', trad('Casque VR'), null, go(W.enterVR)));
    if (PYR.plein.ok()) box.append(row('full', PYR.plein.on() ? trad('Quitter le plein écran') : trad('Plein écran'), null, go(() => { if (PYR.plein.on()) PYR.plein.exit(); else PYR.plein.enter().then((ok) => { if (ok && S.phone) PYR.plein.lock(); }); })));
    box.append(row('reg', trad('Pause et réglages'), kbd(trad('Échap')), go(() => H.menu()), trad('Tous les réglages du jeu, sans quitter la course')), row('home', trad('Menu principal'), null, go(() => T.quit()), trad('« Ta course » : épreuve, coureur, adversaires ; la course s’arrête')));
  }
  function buildTime() {
    const box = D.clear(E.pops.time), s = T.speed();
    const pick = (label, on, title, f) => h('button', { class: 'h3-tag', type: 'button', title, 'aria-label': title, 'aria-pressed': String(on), onclick: () => { H.toggle(null); f(); } }, label);
    box.append(h('div', { class: 'h3-speeds hp-speeds' }, pick(s.paused ? trad('Reprendre') : 'Pause', s.paused, s.paused ? trad('Reprendre la course') : trad('Mettre en pause (Espace)'), T.pause), ...T.SPEEDS.map((n) => pick(`×${n}`, !s.paused && s.base === n, n === 1 ? trad('Temps réel') : trad`Temps accéléré ${n} fois`, () => T.setSpeed(n)))),
      row('fast', trad('Ralentir quand ça compte'), tag(s.calm ? trad('Oui') : trad('Non'), s.calm), () => { T.setCalm(!s.calm); buildTime(); }, trad('Retour à ×1 avant un sprint, à la sortie du derny, à l’arrivée ou quand on attaque')));
  }
  const dot = (r) => h('i', { class: 'h3-dot', style: { background: r.dot || r.color } });
  const value = (x) => (x.r.out ? 'sorti' + (x.r.sex === 'f' ? 'e' : '') : [x.pts !== null ? String(x.pts) : '', x.laps ? Y.lapsText(x.laps) : ''].filter(Boolean).join(' · '));
  const item = (x, name) => h('li', { class: x.r.human ? 'mine' : null }, h('span', { class: 'h3-r' }, String(x.rank)), dot(x.r), h('span', { class: 'h3-n' }, name), h('span', { class: 'h3-g' }, value(x)));
  function renderRank() {
    const box = E.pops.rank, top = box.scrollTop, k = Y.ranks(T.race());
    D.clear(box).append(h('div', { class: 'h3-pophead' }, `${T.title()} · ${Y.nb(k.length, k[0].r.sex === 'f' ? trad('coureuse') : trad('coureur'))}`), h('ol', { class: 'h3-rank-list hp-liste' }, k.map((x) => item(x, x.r.human ? trad('Toi') : `${x.r.name} ${x.r.nat}`))));
    box.scrollTop = top;
  }

  /* ---------- affichage ---------- */

  function renderOval(race) {
    const b = Y.board(race), p = T.part(), q = {}, seen = new Set();
    txt(E.lapN, race.over ? trad('Arrivée') : trad`Tour ${b.lap}`); txt(E.lapX, race.over ? '' : ` / ${b.laps}`); txt(E.next, race.over ? '' : b.next);
    E.oval.classList.toggle('cloche', b.bell);
    const put = (r, cls) => {
      if (r.gone) return;
      let c = S.dots.get(r.id);
      if (!c || c.r !== r) { if (c) c.el.remove(); c = { r, el: svg('circle', { r: cls === 'moi' ? 3.1 : 2.2, class: cls, fill: r.human ? null : r.dot || r.color }) }; if (cls === 'moi') E.dots.append(c.el); else E.dots.prepend(c.el); S.dots.set(r.id, c); }
      seen.add(r.id); const s0 = r.ps === undefined ? r.s : r.ps; V.at(s0 + (r.s - s0) * p, r.h, q); c.el.setAttribute('cx', q.x.toFixed(1)); c.el.setAttribute('cy', q.z.toFixed(1));
      if (r.out) c.el.classList.add('sorti');
    };
    for (const r of race.riders) put(r, r.human ? 'moi' : '');
    if (race.derny && race.derny.on) put(race.derny, 'derny');
    for (const [id, c] of S.dots) if (!seen.has(id)) { c.el.remove(); S.dots.delete(id); }
  }

  let topKey = '';
  function render() {
    const race = T.race(), me = T.me(), rk = Y.ranks(race), mine = rk.find((x) => x.r === me), f = me.sex === 'f';
    if (E.rankN.dataset.p !== String(mine.rank)) { E.rankN.dataset.p = String(mine.rank); D.clear(E.rankN).append(String(mine.rank), h('sup', null, trad.rang(mine.rank, f))); }
    txt(E.rankT, `/ ${rk.length}`);
    txt(E.pts, [mine.pts !== null ? Y.nb(mine.pts, 'pt') : '', Y.lapsText(mine.laps)].filter(Boolean).join(' · '));
    if (!S.phone) {
      const list = rk.slice(0, 5); if (mine.rank > 5) list.push(mine);
      const key = list.map((x) => x.r.id + x.rank + value(x)).join();
      if (key !== topKey) { topKey = key; D.clear(E.top).append(...list.map((x) => item(x, x.r.human ? trad('Toi') : `${Y.short(x.r)} ${x.r.nat}`))); }
    }
    const p = T.pulse(); E.hrBox.hidden = !p; txt(E.hr, p && p.bpm ? fmt(p.bpm) : '–');
    txt(E.rpm, fmt(me.rpm)); txt(E.power, fmt(me.P)); E.power.classList.toggle('long', me.P >= 999.5); txt(E.v, fmt(me.v * 3.6, 1));
    E.draft.hidden = me.R < 0.05; txt(E.draft, trad`abri ${fmt(me.R * 100)} %`);
    const cur = me.P / me.cp * 100, set = T.pct(), val = set === null ? cur : set;
    fill(E.low, val / 100); fill(E.high, (val - 100) / (PCT_MAX - 100)); E.needle.setAttribute('transform', `rotate(${angleOf(cur).toFixed(1)} ${MID} ${MID})`);
    txt(E.pct, trad`${fmt(val)} %`); E.pct.classList.toggle('high', val > 100); E.slider.setAttribute('aria-valuenow', String(Math.round(val)));
    E.sprint.dataset.sprint = String(T.sprinting()); E.dialR.classList.toggle('mesure', !!me.measured);
    const wk = U.clamp(me.w / me.w0, 0, 1); fill(E.ana, wk); txt(E.anaPct, trad`${fmt(wk * 100)} %`); E.dialL.classList.toggle('bas', wk < 0.2);
    E.auto.setAttribute('aria-pressed', String(T.auto()));
    // en haut à droite
    const m = T.mode(), a = ACTIONS.find((x) => x.id === m);
    if (E.act.dataset.act !== m) { E.act.dataset.act = m; D.clear(E.actIco).append(icon(a ? a.ico : 'rouler')); }
    E.act.hidden = !!me.measured; txt(E.actTxt, SHORT[m]);
    const s = T.speed(), ico = s.paused ? 'pause' : 'fast';
    E.spd.hidden = s.fixed; if (E.spd.dataset.ico !== ico) { E.spd.dataset.ico = ico; D.clear(E.spdIco).append(icon(ico)); }
    txt(E.spdN, s.paused ? 'Pause' : `×${s.now}`); txt(E.spdWhy, s.slowed ? s.why : ''); E.spd.classList.toggle('auto', s.slowed);
    // une fois arrivé ou éliminé : on regarde la fin
    const done = !PYR.pisteRegles.racing(me) && E.card.hidden, film = T.filming(), go = film ? trad('Passer le film') : trad('Voir le résultat');
    E.root.toggleAttribute('data-film', film); E.afterTxt.hidden = film;
    if (film && S.pop) H.toggle(S.pop);
    if (E.afterGo.textContent !== go) { E.afterGo.textContent = go; E.afterGo.title = film ? trad('Couper le film de l’arrivée') : trad('Finir la course tout de suite et voir le résultat'); E.afterGo.setAttribute('aria-label', go); }
    E.after.hidden = !done; E.root.toggleAttribute('data-after', !PYR.pisteRegles.racing(me));
    if (done) { const left = PYR.pisteRegles.active(race).length; txt(E.afterTxt, race.over ? trad('Course terminée') : trad`Encore ${left} en course${s.now > 1 ? trad`, temps ×${s.now}` : ''}`); }
    if (S.pop === 'rank') renderRank();
  }
  let ovalAt = 0;
  H.update = function (force) {
    if (!T || !T.race() || !E.root || E.root.hidden) return;
    const now = performance.now();
    if (force || now - ovalAt > 45) { ovalAt = now; renderOval(T.race()); E.stick.follow(T.me().ctl.u || 0); }
    if (!force && now - S.at < 150) return;
    S.at = now; render();
  };

  /** Message fort, en grand en haut au centre ; les autres dans la colonne de gauche. */
  let fortT = 0;
  H.say = function (m) {
    if (!E.card.hidden) return;                 // la présentation de la course dit déjà ce qu'il faut
    if (m.kind !== 'fort') { D.toast(m.sub ? trad`${m.text} : ${m.sub}` : m.text, null, 4500); return; }
    D.clear(E.fort).append(h('b', null, m.text), m.sub ? h('span', null, m.sub) : '');
    E.fort.classList.add('vu'); clearTimeout(fortT); fortT = setTimeout(() => E.fort.classList.remove('vu'), 3200);
  };
  H.show = function () { E.root.hidden = false; S.dots.forEach((c) => c.el.remove()); S.dots.clear(); topKey = ''; H.update(true); };

  /* ---------- cartes ---------- */

  /** Avant une course : son nom, sa règle, et les commandes la première fois. */
  H.intro = function (o) {
    const keys = S.phone ? [trad('À gauche, pousse le manche : à droite pour monter, à gauche pour descendre.'), trad('À droite, règle ton effort sur l’arc ; tapote Sprint pour accélérer.')] : [trad('← → : descendre, monter'), trad('↑ ↓ : effort'), trad('7 à tapoter : sprint'), trad('8 : dans les roues'), trad('F : retenir'), trad('C : caméra'), trad('Espace : pause')];
    E.card.className = 'hp-carte hp-intro';
    D.clear(E.card).append(h('div', null, o.over ? h('p', null, o.over) : '', h('h2', null, o.title), h('p', null, o.say), o.help ? h('ul', { class: S.phone ? null : 'hp-touches' }, keys.map((k) => h('li', null, k))) : ''));
    E.card.hidden = false;
  };
  H.closeCard = function () { E.card.hidden = true; };

  /** Résultat. o : {title, say, cols: [en-têtes], rows: [{rank, name, nat, me, cells}], buttons: [[texte, action, principal]]}. */
  H.result = function (o) {
    H.toggle(null);
    E.card.className = 'hp-carte hp-fin';
    const rows = o.rows.map((r) => h('tr', { class: r.me ? 'moi' : null }, h('td', null, String(r.rank)), h('td', null, r.name, r.nat ? h('small', null, ' ' + r.nat) : ''), r.cells.map((c) => h('td', null, c))));
    const list = h('div', { class: 'hp-table', tabindex: '0' }, h('table', null, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, ''), o.cols.map((c) => h('th', null, c)))), h('tbody', null, rows)));
    const bs = o.buttons.map(([t, f, main]) => h('button', { type: 'button', class: main ? 'go' : 'hp-second', onclick: f }, t));
    D.clear(E.card).append(h('div', { role: 'dialog', 'aria-label': trad('Résultat') }, h('h2', null, o.title), h('p', null, o.say), list, h('div', { class: 'hp-suite' }, bs)));
    E.card.hidden = false;
    const mine = $('.moi', list); if (mine) list.scrollTop = Math.max(0, mine.offsetTop - list.clientHeight / 2);
    if (bs[0]) bs[0].focus({ preventScroll: true });
  };
  H.cardOpen = () => !E.card.hidden && E.card.classList.contains('hp-fin');

  /* ---------- plein écran, menu, réglages du monde ---------- */

  function autoFull() { if (!S.phone || S.full || PYR.plein.on()) return; PYR.plein.enter().then((ok) => { if (ok) { S.full = true; PYR.plein.lock(); } }); }
  H.gesture = () => { autoFull(); if (S.phone) PYR.steerInput.wakeTilt(); };
  /** « Pause et réglages » : menu-course.js, le même que sur la route. */
  const M = PYR.menuCourse({
    part: () => ({ piste: T.part0().piste, source: T.part0().source }),
    keep: (id) => !(id === 'vitesse' || id === 'ralentir') || T.part0().source !== 'trainer', now: () => undefined,
    did(id, v) { if (id === 'vitesse') T.setSpeed(v, true); else if (id === 'ralentir') T.setCalm(v); H.update(true); },
    title: () => trad('Pause et réglages'), main: () => trad('Valider et reprendre la course'), panes: () => [], onTab() {}, onOpen() {}, onClose() { H.update(true); },
    links: () => [[trad('Recommencer'), () => { T.restart(); T.hold(false); }], [trad('Menu principal'), T.quit]],
    paused: () => !!T.race() && T.speed().paused, pause() { const was = T.speed().paused; T.hold(true); return !was && T.speed().paused; }, resume: () => T.hold(false),
  });
  H.benchDone = () => M.bench();
  H.on = () => true;
  /** Téléphone debout : l'écran demande de le tourner, la course attend. */
  H.upright = () => S.phone && window.innerHeight > window.innerWidth;
  /** Échap, bouton Menu ou « Retour » du téléphone : la pause et les réglages. */
  H.menu = function () { if (document.body.hasAttribute('data-h3-monde')) { M.bench(); return; } if (M.isOpen) { M.leave(false); return; } if (H.cardOpen()) return; if (S.pop) { H.toggle(null); return; } M.open(); };
  H.init = function (jeu) { T = jeu; build(); };
  H.ACTIONS = ACTIONS;
  PYR.hud3d = H;                     // même nom que l'écran de la route : l'écran de jeu (Jouer/) s'adresse aux deux de la même façon
})(globalThis.PYR = globalThis.PYR || {});
