/* author : Hugo Joudrier-Faure */
/* Wattlas — la page Parcours ouverte depuis l'Éditeur. Une seule page trace les parcours (PaceYourRide/parcours.html), avec les mêmes outils :
 *   - depuis Pace Your Ride, elle travaille sur le parcours du projet en cours ;
 *   - depuis l'Éditeur (adresse ?editeur=<id>), sur un parcours de la bibliothèque, dans un brouillon à part : le projet en cours n'est pas touché.
 * L'Éditeur écrit le brouillon puis ouvre la page : PYR.routeDraft.begin({ item, from }) → l'adresse (item : null pour un nouveau ; from : [lat, lng], où ouvrir la carte).
 * La page (boot.js, application « trace ») : open() reprend le brouillon, ready() pose le retour vers l'Éditeur, save() enregistre le parcours à sa place dans la
 * bibliothèque (un parcours du jeu ou du World Tour devient une copie). Quitter sans avoir enregistré pose la question. */
(function (PYR) {
  'use strict';

  const L = PYR.library, C = PYR.libCache, NS = PYR.storageNs || 'paceyourride.jouer', STATE = NS + '.v1', META = NS + '.brouillon', MIN = 500;       // m : plus court, ce n'est pas une course
  const read = (k) => { try { return JSON.parse(PYR.kv.getItem(k)) || null; } catch (e) { return null; } };
  const plain = (n) => String(n || '').replace(/\s*·\s*(?:projet en cours|current project)$/i, '').trim();
  const mine = (id) => !!id && (id === C.PROJECT_ID || !!L.find(C.state.lib, 'route', id));
  const address = (id) => `PaceYourRide/parcours.html?editeur=${encodeURIComponent(id || '')}`;

  /** Prépare le brouillon : le parcours choisi, ou un parcours vide. Renvoie l'adresse de la page. */
  function begin({ item, from }) {
    const old = read(STATE), ui = (old && old.ui) || {}, st = { version: 1, ui: { tab: 'route', center: !item && from ? from : null, zoom: !item && from ? 13 : null } };
    for (const k of ['baseLayer', 'poi', 'chartH']) if (ui[k] !== undefined) st.ui[k] = ui[k];
    L.startRoute(st);
    st.route.name = '';
    if (item) {
      L.apply('route', st, item.data);
      st.route.name = plain(item.name);
      if (item.demo) st.route.fiction = true;
    }
    PYR.kv.setItem(STATE, JSON.stringify(st));
    PYR.kv.setItem(META, JSON.stringify({ id: item ? item.id : '', name: st.route.name, dirty: false }));
    return PYR.root + address(item ? item.id : '');
  }

  /* ---------- sur la page Parcours ---------- */

  const D = { on: PYR.appId === 'trace', begin, open, ready, save, touch, get dirty() { return dirty(); } };
  let meta = null, saved = null, leaving = false, busy = false;

  /** Ce qui distingue l'état affiché de celui enregistré. */
  function sign() {
    const st = PYR.store.state, w = st.weather;
    return JSON.stringify([PYR.routeModel.stamp, st.route.name.trim(), w.enabled && w.source === 'custom']);
  }
  const dirty = () => !!saved && (meta.dirty || sign() !== saved);
  /** Quelque chose a changé : le bouton le dit, et le brouillon s'en souvient si la page est rechargée. */
  function touch() {
    const b = document.getElementById('btn-save-lib'), on = dirty();
    if (b) { b.classList.toggle('primary', on || (!!meta.id && !mine(meta.id))); b.textContent = !mine(meta.id) && meta.id ? trad('Enregistrer ma copie') : on || !meta.id ? trad('Enregistrer') : trad('Enregistré'); }
    if (on && !meta.kept) { meta.kept = true; PYR.kv.setItem(META, JSON.stringify(Object.assign({}, meta, { dirty: true }))); }
  }

  /** Avant la carte : le brouillon de l'adresse. Adresse ouverte sans passer par l'Éditeur : le parcours est relu dans la bibliothèque. */
  function open() {
    const id = new URLSearchParams(location.search).get('editeur') || '';
    C.load();
    meta = read(META);
    if (!meta || meta.id !== id) { begin({ item: id ? C.find('route', id) : null }); PYR.store.load(); meta = read(META); }
    PYR.store.state.ui.tab = 'route';
    PYR.routeModel.refine();
    // la charte du jeu : le bouton qui enregistre en bas, les couleurs de pente de la maquette
    const h = PYR.dom.h, legend = document.getElementById('grade-legend');
    document.getElementById('draft-foot').append(document.getElementById('btn-save-lib'));
    legend.append(...PYR.charts.gameGrades().map((c) => h('span', null, h('u', { style: { background: c.color } }), c.label)));
  }

  function ready() {
    PYR.routeModel.watch();
    saved = sign();
    links();
    for (const e of ['route-geometry', 'route-history', 'profile', 'weather', 'route-name']) PYR.store.on(e, touch);
    touch();
    // quitter la page par un de ses liens : on demande d'abord ; par le navigateur (retour, onglet fermé), il pose sa propre question
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('.topbar a[href], .pied-editeur a[href], .page-reglages a[href]');
      if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || !dirty()) return;
      e.preventDefault();
      ask(a);
    });
    addEventListener('beforeunload', (e) => { if (dirty() && !leaving) { e.preventDefault(); e.returnValue = ''; } });
  }
  const home = () => `${PYR.root}Editeur/index.html${mine(meta.id) ? '?choix=' + encodeURIComponent(meta.id) : ''}#parcours`;
  function links() {
    for (const a of document.querySelectorAll('[data-retour]')) a.href = home();
    document.querySelector('[data-athletes]').href = `${PYR.root}Editeur/index.html#athletes`;
  }
  function go(a) { leaving = true; location.href = a.href; }

  function ask(a) {
    const h = PYR.dom.h, box = h('dialog', { class: 'question-trace', 'aria-label': trad('Enregistrer ce parcours ?') }, h('p', null, trad('Ce parcours a changé. Veux-tu l’enregistrer ?')),
      h('div', null, h('button', { type: 'button', class: 'btn primary', onclick: async () => { box.close(); if (await save()) go(a); } }, trad('Enregistrer')),
        h('button', { type: 'button', class: 'btn', onclick: () => { box.close(); go(a); } }, trad('Quitter sans enregistrer')), h('button', { type: 'button', class: 'btn ghost', onclick: () => box.close() }, trad('Rester'))));
    box.addEventListener('close', () => box.remove());
    document.body.append(box);
    box.showModal();
  }

  /** Enregistre le parcours. Renvoie vrai si c'est fait. */
  async function save() {
    const S = PYR.store, T = PYR.dom, r = S.state.route;
    if (busy) return false;
    if (PYR.routeModel.pending) { T.toast(trad('La route se calcule encore : réessaie dans un instant.'), 'error'); return false; }
    if (!S.profile || S.profile.length < MIN) { T.toast(S.profile ? trad`Trace au moins ${MIN} m.` : trad('Aucun parcours à enregistrer'), 'error'); return false; }
    busy = true;
    try {
      const own = mine(meta.id) ? meta.id : '', name = C.freeName('route', r.name.trim() || meta.name || L.defaultRouteName(), own), at = PYR.routeModel.stamp;
      r.name = name;
      const res = await C.put('route', own, name, L.extract('route', JSON.parse(S.exportProject())));
      meta = { id: res.item.id, name, dirty: false };
      PYR.kv.setItem(META, JSON.stringify(meta));
      history.replaceState(history.state, '', PYR.root + address(meta.id) + location.hash);
      links();
      if (PYR.routeModel.stamp === at) saved = sign();
      S.save(); S.emit('route-name'); touch();
      T.toast(res.error ? trad`« ${name} » est enregistré. Dropbox : ${res.error}` : trad`« ${name} » est enregistré dans tes parcours.`, res.error ? 'error' : undefined);
      return true;
    } catch (e) { T.toast(trad('Le parcours n’a pas pu être enregistré.'), 'error'); return false; } finally { busy = false; }
  }

  /** La page se recharge elle-même (import d'un parcours complet) : le brouillon continue. */
  D.reload = () => { leaving = true; PYR.kv.setItem(META, JSON.stringify(Object.assign({}, meta, { dirty: true }))); };

  PYR.routeDraft = D;
})(globalThis.PYR = globalThis.PYR || {});
