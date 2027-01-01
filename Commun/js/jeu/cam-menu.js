/* author : Hugo Joudrier-Faure */
/* Wattlas — la caméra dans la course : le bouton à la petite caméra et sa liste, les mêmes sur la route (hud3d.js) et sur la piste (hud-piste.js).
 *   - la liste des caméras de la vue 3D (c'est elle qui les annonce : route et vélodrome n'ont pas les mêmes) ;
 *   - « Verrouiller l'angle » : plus aucun geste sur la vue ne bouge la caméra ; un petit cadenas le rappelle sur le bouton ;
 *   - « Recentrer » : la caméra choisie reprend son plan d'origine.
 * Les gestes eux-mêmes (un doigt : l'angle ; deux doigts ou la molette : la distance) sont dans VirtualRide3DRealiste/monde/js/camera-hand.js. */
(function (PYR) {
  'use strict';

  const D = PYR.dom || {}, h = (...a) => D.h(...a), svg = (...a) => D.svg(...a);
  const CAM = ['M4 7h3l2-3h6l2 3h3v12H4z', 'M12 10a3 3 0 1 0 0 6 3 3 0 1 0 0-6'];
  const LOCK = ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'], CENTER = ['M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6', 'M12 3v3', 'M12 18v3', 'M3 12h3', 'M18 12h3'];
  const icon = (paths, cls) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'h3-ico ' + (cls || '') }, paths.map((d) => svg('path', { d })));
  const EMPTY = { list: [], id: '', locked: false, moved: false };

  /** Ce que dit la vue de sa caméra (message « status ») : {list: [{id, name}], id, locked, moved}. */
  function read(m) {
    const list = (Array.isArray(m.cams) ? m.cams : []).filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string').slice(0, 12).map((c) => ({ id: c.id, name: c.name.slice(0, 40) }));
    return { list, id: String(m.camId || ''), locked: !!m.camLock, moved: !!m.camMoved };
  }

  /** Le bouton, avec la petite caméra. */
  function button(onclick) {
    return h('button', { class: 'h3-tool h3-opener h3-cam', type: 'button', onclick }, icon(CAM), icon(LOCK, 'h3-cam-lock'));
  }
  function mark(btn, c) {
    const t = c.locked ? trad('Caméra (angle verrouillé)') : trad('Caméra : choisir la vue, verrouiller son angle');
    btn.classList.toggle('locked', c.locked);
    if (btn.title !== t) { btn.title = t; btn.setAttribute('aria-label', t); }
  }

  /** Remplit la liste. V : la vue (command, cam) ; phone : sans rappel des touches ; close : ferme la liste. */
  function fill(box, V, phone, close) {
    const c = V.cam || EMPTY, tag = (on) => h('span', { class: 'h3-tag' + (on ? ' on' : '') }, on ? trad('Oui') : trad('Non'));
    const row = (ico, label, right, onclick, title) => h('button', { class: 'h3-row', type: 'button', title: title || label, onclick }, icon(ico), h('span', null, label), right || null);
    const again = document.activeElement && box.contains(document.activeElement) ? [...box.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    const lock = row(LOCK, trad('Verrouiller l’angle'), tag(c.locked), () => V.command('camlock', { on: !c.locked }), trad('Les gestes sur la vue ne bougent plus la caméra'));
    const back = row(CENTER, trad('Recentrer'), null, () => { V.command('camreset'); close(); }, trad('Revenir à l’angle et à la distance d’origine de cette caméra'));
    back.disabled = !c.moved;
    D.clear(box).append(
      h('div', { class: 'h3-cams' }, c.list.map((x) => h('button', { class: 'h3-row', type: 'button', 'aria-pressed': String(x.id === c.id), onclick: () => { V.command('camera', { id: x.id }); close(); } }, h('span', null, x.name)))),
      lock, back,
      h('p', { class: 'h3-cam-aide' }, c.locked ? trad('Angle verrouillé : les gestes sur la vue sont sans effet.') : phone ? trad('Sur la vue : un doigt, l’angle ; deux, la distance.') : trad('Glisse sur la vue pour tourner la caméra ; molette pour la distance. Touche C : caméra suivante.')));
    if (again >= 0) { const b = box.querySelectorAll('button')[again]; if (b) b.focus(); }
  }

  PYR.camMenu = { read, button, mark, fill, EMPTY };
})(globalThis.PYR = globalThis.PYR || {});
