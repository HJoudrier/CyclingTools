/* author : Hugo Joudrier-Faure */
/* Wattlas — l'engrenage de la bannière, le même sur toutes les pages (bouton data-reglages) : il ouvre les réglages du jeu par-dessus la page, sans la quitter. Ajouté par
 * boot.js aux pages qui ont le bouton ; documentation.html, sans application, le charge seule. Au premier toucher, il va chercher ce que la page n'a pas déjà.
 * Les réglages sont ceux de l'écran de jeu et du menu de la course (jeu/reglages.js, jeu/reglages-vue.js) ; l'écran de jeu, lui, les montre dans son propre panneau. */
(function (PYR) {
  'use strict';

  const ROOT = new URL('../..', document.currentScript.src).href;
  const NEED = [['kv', 'core/kv.js'], ['util', 'core/util.js'], ['dom', 'core/dom.js'], ['plein', 'core/plein.js'], ['library', 'core/library.js'], ['cloud', 'core/cloud.js'], ['stockage', 'core/stockage.js'], ['slowdown', 'engine/slowdown.js'], ['handling', 'engine/handling.js'], ['partie', 'jeu/partie.js'], ['graphismes', 'jeu/graphismes.js'], ['reglages', 'jeu/reglages.js'], ['reglagesVue', 'jeu/reglages-vue.js']];
  const S = { ready: null, box: null, sub: 'affichage', vrOk: null, refus: '' };

  const add = (tag, attrs) => new Promise((ok, no) => { const e = Object.assign(document.createElement(tag), attrs); e.onload = ok; e.onerror = () => { e.remove(); no(new Error(trad('fichier absent'))); }; document.head.append(e); });
  /** Les scripts qui manquent, dans l'ordre, et la feuille de style ; en cas d'échec, le prochain toucher réessaie. */
  async function load() {
    const css = document.querySelector('link[href$="css/reglages.css"]') ? null : add('link', { rel: 'stylesheet', href: ROOT + 'Commun/css/reglages.css' });
    PYR.root = PYR.root || ROOT;                                                    // une page sans application : Dropbox renvoie à l'accueil du site
    for (const [name, file] of NEED) if (!PYR[name]) await add('script', { src: ROOT + 'Commun/js/' + file });
    await Promise.all([css, PYR.kv.ready]);
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { S.vrOk = ok; render(); }, () => { S.vrOk = false; render(); });
    else S.vrOk = false;
    PYR.cloud.onChange(() => { if (S.sub === 'donnees') render(); });
    const said = () => window.dispatchEvent(new Event('wattlas:reglages'));          // la page peut en parler (la phrase de l'accueil)
    S.vue = PYR.reglagesVue({ p: () => PYR.partie.read(), vrOk: () => S.vrOk, tell: (t) => { S.refus = t; render(); },
      set: (patch) => { PYR.partie.write(PYR.partie.choose(PYR.partie.read(), patch)); }, render: () => { S.refus = ''; render(); said(); } });
  }

  /** La vue « Partie » : ce qui se règle ailleurs, à un toucher. */
  function links() {
    const { h } = PYR.dom, setup = 'VirtualRide3DRealiste/index.html';
    return [
      PYR.partie.read().piste || location.href.startsWith(ROOT + setup) ? null : [trad('Météo, départ et règles'), trad('Temps, décompte, alimentation, aides'), setup],
      [trad('Course en direct'), trad('En créer une, ou en rejoindre une, depuis l’écran de jeu'), 'Jouer/index.html?ouvre=reglages&vue=partie'],
      PYR.appId === 'portail' ? null : [trad('Menu principal de Wattlas'), trad('Jouer, S’entraîner, Éditeur, Pace Your Ride'), 'index.html'],
    ].filter(Boolean).map(([name, say, to]) => h('a', { class: 'lien', href: ROOT + to, 'data-o': name }, h('span', null, h('b', null, name), h('small', null, say)), icon('M9 5l7 7-7 7')));
  }
  const icon = (d) => { const { svg } = PYR.dom; return svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d })); };

  function render() {
    const box = S.box;
    if (!box || !box.open) return;
    const { h, $, $$, clear } = PYR.dom, { sub, page, views, list } = S.vue.view(S.sub), old = $('.regs', box), top = old && old.dataset.vue === page ? old.scrollTop : 0, act = document.activeElement, keep = box.contains(act) ? act.dataset.o : '';
    const regs = h('div', { class: 'regs', 'data-vue': page }, sub === 'partie' ? links() : list.map((it) => (it.head ? h('h3', null, it.head) : S.vue.row(it))));
    clear(box);
    box.append(h('header', null, h('h2', { id: 'reglages-titre' }, trad('Réglages')), h('button', { type: 'button', class: 'fermer', 'aria-label': trad('Fermer'), title: trad('Fermer'), 'data-o': 'fermer', onclick: () => box.close() }, icon('M6 6l12 12M18 6 6 18'))),
      h('p', { class: 'dit' + (S.refus ? ' refus' : ''), role: 'status' }, S.refus || (sub === 'donnees' ? trad('Ce que Wattlas garde sur cet appareil et dans ton cloud.') : trad('Ceux du jeu, gardés sur cet appareil. Les mêmes que dans le menu de la course.'))),
      h('div', { class: 'rangs' }, h('div', { class: 'segments', role: 'group', 'aria-label': trad('Vues des réglages') }, views.map(([id, name]) => h('button', { type: 'button', 'data-o': 'vue:' + id, 'aria-pressed': String(id === sub), onclick: () => { S.sub = id; S.refus = ''; render(); } }, S.vue.tab(id, name))))),
      regs);
    regs.scrollTop = top;
    const again = $$('[data-o]', box).find((e) => e.dataset.o === (keep || 'vue:' + sub));
    if (again) again.focus({ preventScroll: true });
  }

  function build() {
    const box = S.box = PYR.dom.h('dialog', { class: 'page-reglages', 'aria-labelledby': 'reglages-titre' });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });          // à côté de la fenêtre
    // les flèches vont d'un réglage à l'autre ; les raccourcis de la page dessous n'entendent rien
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (d) { e.preventDefault(); S.vue.move(box, d[0], d[1], document.activeElement); }
    });
    document.body.append(box);
  }

  async function open(btn) {
    if (S.box && S.box.open) return;
    btn.setAttribute('aria-busy', 'true');
    try { await (S.ready = S.ready || load()); } catch (e) { S.ready = null; location.href = ROOT + 'Jouer/index.html?ouvre=reglages'; return; } finally { btn.removeAttribute('aria-busy'); }
    if (!S.box) build();
    if (S.box.open) return;
    S.refus = '';
    S.box.showModal();
    render();
  }

  for (const b of document.querySelectorAll('[data-reglages]')) b.addEventListener('click', () => open(b));
})(globalThis.PYR = globalThis.PYR || {});
