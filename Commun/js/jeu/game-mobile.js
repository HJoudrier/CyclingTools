/* author : Hugo Joudrier-Faure */
/* PaceYourRide — écran de course : la machine d'états. Le jeu a deux pages : les réglages de la partie, puis, dès « Démarrer » (décompte compris) et jusqu'à
 * « Quitter », l'écran de course en plein écran. Ce module dit lequel s'affiche, et sur quel appareil (body[data-race] : « phone » ou « wide ») ; ce qu'on y voit
 * — la vue 3D et le HUD posé dessus — est l'affaire de hud3d.js et de view3d.js. tab-game.js l'appelle à l'entrée, à la sortie, à l'arrivée et à chaque
 * instantané du HUD (T.snapshot()). */
(function (PYR) {
  'use strict';

  /** Même découpage que la mise en page mobile de style.css : portrait, ou téléphone en paysage. */
  const PHONE = '(max-width: 900px), (max-width: 950px) and (max-height: 520px) and (orientation: landscape)';

  const store = PYR.store;
  const M = {};
  let TG = null, G = null;   // PYR.tabGame et son état
  let mq = null;
  let mode = null;           // écran de course affiché : null, 'phone' ou 'wide'
  let inRace = false;        // une course est en cours, ou vient de se terminer

  /** La carte et le profil, cachés sous la vue 3D, changent de taille avec la mise en page. */
  function afterLayoutChange() {
    setTimeout(() => {
      PYR.map.map.invalidateSize();
      if (G && G.chart) G.chart.surface.request();
      M.refresh();
    }, 60);
  }

  function mount() {
    document.body.dataset.race = mode;
    PYR.hud3d.mount(mode);
    window.scrollTo(0, 0);
    afterLayoutChange();
  }

  function unmount() {
    PYR.hud3d.unmount();
    delete document.body.dataset.race;
    PYR.map.followOffset = null;
    afterLayoutChange();
  }

  /** Recalcule l'écran voulu : celui de la course, une partie prête, du décompte jusqu'à « Quitter » (M.enter / M.leave) ; sinon la page de réglages seule. */
  M.sync = function () {
    const ready = store.state.ui.tab === 'game' && !!G && G.ready;
    const want = !ready || !inRace ? null : mq && mq.matches ? 'phone' : 'wide';
    if (want === mode) return;
    if (mode) unmount();
    mode = want;
    if (mode) mount();
    if (PYR.view3d) PYR.view3d.setStage(!!mode); // la vue 3D ne recouvre la page que pendant la course
    TG.applyFollowLimits(); // le relais est libre (sans durée ni limites) sur téléphone
    // téléphone : le profil d’élévation n’a ni boutons ni déplacement, seulement le zoom à deux doigts, centré sur le coureur
    if (G && G.chart) G.chart.zoom.setLock(mode === 'phone', 0.5);
  };

  /** Décompte, course, arrivée. */
  M.enter = function () {
    inRace = true;
    M.sync();
    M.refresh();
  };

  /** Retour à la page de réglages (Quitter, nouvelle partie, changement de page). */
  M.leave = function () {
    inRace = false;
    M.sync();
  };

  M.finished = () => PYR.hud3d.finished();
  M.active = () => mode !== null;
  M.isPhone = () => mode === 'phone';
  M.update = (s) => { if (mode && s) PYR.hud3d.update(s); };
  /** Relit l'instantané du jeu (après une action de l'écran, sans attendre le prochain HUD). */
  M.refresh = () => { if (mode && TG) M.update(TG.snapshot()); };

  M.init = function () {
    TG = PYR.tabGame;
    G = TG.state;
    PYR.hud3d.init();
    if (!window.matchMedia) return;
    mq = window.matchMedia(PHONE);
    const onChange = () => M.sync();
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  };

  PYR.gameMobile = M;
})(globalThis.PYR = globalThis.PYR || {});
