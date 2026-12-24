/* author : Hugo Joudrier-Faure */
/* Wattlas — l'accueil (index.html, racine du site) : la porte « Jouer » rappelle la dernière partie, et le bouton relie Dropbox. La même page sert d'adresse
 * de retour à la connexion Dropbox, la seule à déclarer dans la console de l'application Dropbox : elle enregistre la connexion puis renvoie à la page d'où
 * l'on est parti (cloud.js completeLogin). La page « Mes parcours et mes coureurs » (PaceYourRide/bibliotheque.html) reprend le bouton Dropbox et son état. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, { $ } = D;

  function render() {
    const st = PYR.cloud.status(), txt = $('#po-cloud-txt'), btn = $('#po-cloud-btn');
    if (txt) {
      txt.textContent = st.connected
        ? 'Dropbox : connecté' + (st.lastSync ? ' (dernière lecture ' + new Date(st.lastSync).toLocaleString('fr-FR') + ').' : '.')
        : 'Dropbox : non connecté. Connecte-toi une fois pour retrouver tes parcours et tes coureurs sur tous tes appareils.';
      btn.className = st.connected ? 'btn' : 'btn primary';
    }
    btn.textContent = st.connected ? 'Se déconnecter de Dropbox' : 'Relier Dropbox';
    btn.onclick = () => (st.connected ? PYR.cloud.logout() : PYR.cloud.login().catch((e) => D.toast(e.message, 'error')));
  }

  /** La dernière partie, en une phrase : « Reprends où tu en étais : Col hors catégorie, contre 40 coureurs, en style Animé. » */
  function renderPartie() {
    const box = $('#po-partie'), P = PYR.partie;
    if (!box || !P.known()) return;
    PYR.libCache.load();
    const p = P.read(), r = P.route(p), t = p.team.on ? PYR.pros.TEAMS[p.team.team] : '';
    const against = t ? `avec ${t}` : p.bots ? `contre ${p.bots} coureur${p.bots > 1 ? 's' : ''}` : 'seul sur la route';
    box.textContent = `Reprends où tu en étais : ${r.name.replace(/ · projet en cours$/, '')}, ${against}, ${p.map ? 'sur la carte' : 'en style ' + P.STYLES[p.style].name}.`;
  }

  /** Un ancien lien de partage pointait ici : un défi s'ouvre sur les réglages de la course 2D, une invitation sur son écran de course. */
  function oldLinks() {
    if (/^#defi=/.test(location.hash)) location.replace(PYR.root + 'VirtualRide2D/index.html' + location.hash);
    else if (/^#live=/.test(location.hash)) location.replace(PYR.root + 'VirtualRide2D/course.html' + location.hash);
  }

  function init() {
    oldLinks();
    PYR.cloud.onChange(render);
    render();
    renderPartie();
    window.addEventListener('pageshow', (e) => { if (e.persisted) renderPartie(); });
    PYR.cloud.completeLogin().then((r) => { if (r === 'error') D.toast(PYR.cloud.status().error || 'Connexion impossible.', 'error'); render(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis.PYR = globalThis.PYR || {});
