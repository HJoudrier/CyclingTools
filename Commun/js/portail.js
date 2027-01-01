/* author : Hugo Joudrier-Faure */
/* Wattlas — l'accueil (index.html, racine du site) : la porte « Jouer » rappelle la dernière partie et ouvre le jeu en plein écran. Dropbox se relie dans les réglages (l'engrenage). La même page sert d'adresse
 * de retour à la connexion Dropbox, la seule à déclarer dans la console de l'application Dropbox : elle enregistre la connexion puis renvoie à la page d'où
 * l'on est parti (cloud.js completeLogin). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, { $ } = D;

  /** La dernière partie, en une phrase : « Reprends où tu en étais : Col hors catégorie, contre 40 coureurs, en style Animé. » */
  function renderPartie() {
    const box = $('#po-partie'), P = PYR.partie;
    if (!box || !P.known()) return;
    PYR.libCache.load();
    const p = P.read(), r = P.route(p), t = p.team.on ? PYR.pros.TEAMS[p.team.team] : '';
    const against = t ? trad`avec ${t}` : p.bots ? trad`contre ${p.bots} coureur${p.bots > 1 ? 's' : ''}` : trad('seul sur la route');
    box.textContent = trad`Reprends où tu en étais : ${r.name.replace(/ · (?:projet en cours|current project)$/, '')}, ${against}, en style ${P.STYLES[p.style].name}.`;
  }

  /* ---------- le jeu, dans la page ---------- */

  const J = { frame: null };
  const DEDANS = /^(Jouer|VirtualRide3DRealiste)\//;             // les pages du jeu : l'écran de jeu, les réglages, la course
  const chemin = (href) => (href.startsWith(PYR.root) ? href.slice(PYR.root.length).replace(/[?#].*$/, '') : null);

  /** « Jouer » : le plein écran dès ce geste. Il se perdrait en changeant de page : le jeu s'ouvre donc ici, dans un cadre. Sans plein écran (iPhone), le lien ordinaire. */
  function jouer(e) {
    if (J.frame || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !PYR.plein.ok()) return;
    e.preventDefault();
    PYR.plein.enter();
    const f = J.frame = D.h('iframe', { class: 'jeu', title: trad('Le jeu'), src: e.currentTarget.href, allow: 'autoplay; fullscreen; bluetooth; xr-spatial-tracking; gamepad; gyroscope; accelerometer; screen-wake-lock; clipboard-write; vibrate' });
    f.addEventListener('load', suivre);
    document.body.append(f);
    document.body.classList.add('en-jeu');
    for (const x of document.querySelectorAll('.haut, .portes')) x.inert = true;
    history.pushState({ jeu: 1 }, '');
  }
  /** Une page s'est ouverte dans le cadre : celles du jeu y restent, l'accueil le referme, les autres prennent toute la fenêtre. */
  function suivre() {
    const f = J.frame, w = f && f.contentWindow;
    if (!w || w.location.href === 'about:blank' || partir(w.location.href)) return;
    f.focus();
    document.title = w.document.title;
    w.document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && !a.target && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.defaultPrevented && !a.hasAttribute('download') && partir(a.href)) e.preventDefault();
    });
  }
  function partir(href) {
    const p = chemin(href);
    if (p !== null && DEDANS.test(p)) return false;
    if (!/^https?:/.test(href)) return false;
    fermer();
    if (p !== '' && p !== 'index.html') location.href = href;
    return true;
  }
  /** Retour à l'accueil : le cadre s'en va, avec le plein écran. */
  function fermer() {
    if (!J.frame) return;
    J.frame.remove(); J.frame = null;
    PYR.plein.exit(); PYR.plein.unlock();
    document.body.classList.remove('en-jeu');
    for (const x of document.querySelectorAll('.haut, .portes')) x.inert = false;
    document.title = 'Wattlas';
    if (history.state && history.state.jeu) history.replaceState(null, '');
    PYR.kv.refresh().then(renderPartie, renderPartie);
    $('#po-jouer').focus({ preventScroll: true });
  }

  /** Un ancien lien de partage pointait ici : un défi s'ouvre sur les réglages de la course, une invitation sur son écran de course. */
  function oldLinks() {
    if (/^#defi=/.test(location.hash)) location.replace(PYR.root + 'VirtualRide3DRealiste/index.html' + location.hash);
    else if (/^#live=/.test(location.hash)) location.replace(PYR.root + 'VirtualRide3DRealiste/course.html' + location.hash);
  }

  function init() {
    oldLinks();
    renderPartie();
    if ($('#po-jouer')) {
      $('#po-jouer').addEventListener('click', jouer);
      window.addEventListener('popstate', () => { if (J.frame && !(history.state && history.state.jeu)) fermer(); });
      if (history.state && history.state.jeu) history.replaceState(null, '');   // page rechargée pendant une partie
    }
    window.addEventListener('pageshow', (e) => { if (e.persisted) renderPartie(); });
    window.addEventListener('wattlas:reglages', renderPartie);
    PYR.cloud.completeLogin().then((r) => { if (r === 'error') D.toast(PYR.cloud.status().error || trad('Connexion impossible.'), 'error'); });
  }

  PYR.accueil = { fermer };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis.PYR = globalThis.PYR || {});
