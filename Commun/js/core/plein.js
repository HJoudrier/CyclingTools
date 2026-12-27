/* author : Hugo Joudrier-Faure */
/* Wattlas — le plein écran, commun à l'accueil, à l'écran de jeu et à la course. Un navigateur le retire dès qu'on change de page : l'accueil ouvre donc le
 * jeu dans un cadre (portail.js), qui ouvre lui-même la course dans un autre. Le plein écran est toujours celui de la page qui contient les autres (top),
 * et chacune peut le demander, le quitter ou savoir s'il est là. Safari sur iPhone n'en a pas pour une page (ok() est faux) : il faut l'ajouter à l'écran d'accueil.
 * Les encoches (env(safe-area-inset-*)) ne sont connues que de la page du dessus : elles sont recopiées dans --sat, --sar, --sab et --sal. */
(function (PYR) {
  'use strict';

  /** La fenêtre du site qui contient les autres (soi-même sans cadre ; un cadre d'un autre site ne compte pas). */
  function top() {
    let w = window;
    try { while (w.parent !== w && w.parent.document && w.parent.PYR) w = w.parent; } catch (e) { /* un autre site */ }
    return w;
  }
  const doc = () => top().document;
  const ok = () => typeof document !== 'undefined' && !!(doc().fullscreenEnabled && doc().documentElement.requestFullscreen);
  const on = () => typeof document !== 'undefined' && !!(document.fullscreenElement || doc().fullscreenElement);
  /** Demande le plein écran, à appeler pendant un geste. Renvoie vrai s'il est là. */
  async function enter() {
    if (on()) return true;
    if (!ok()) return false;
    try { await doc().documentElement.requestFullscreen({ navigationUI: 'hide' }); return true; } catch (e) { return false; }
  }
  function exit() { for (const d of [document, doc()]) if (d.fullscreenElement) { d.exitFullscreen().catch(() => {}); return; } }
  /** Tient l'écran en paysage (plein écran seulement, sur les appareils qui le permettent). */
  function lock() { try { const o = top().screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* refusé */ } }
  function unlock() { try { top().screen.orientation.unlock(); } catch (e) { /* pas tenue */ } }
  /** Appelle f à chaque entrée et sortie, tant que cette page est là. */
  function listen(f) {
    const d = doc();
    document.addEventListener('fullscreenchange', f);
    if (d !== document) { d.addEventListener('fullscreenchange', f); window.addEventListener('pagehide', () => d.removeEventListener('fullscreenchange', f)); }
  }

  /** Dans un cadre : les encoches de l'écran, mesurées dans la page du dessus. */
  function insets() {
    const w = top();
    if (w === window) return;
    const p = w.document.createElement('div');
    p.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    w.document.body.append(p);
    const c = w.getComputedStyle(p);
    for (const [k, v] of [['--sat', c.paddingTop], ['--sar', c.paddingRight], ['--sab', c.paddingBottom], ['--sal', c.paddingLeft]]) document.documentElement.style.setProperty(k, v);
    p.remove();
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined' && window.parent && window.parent !== window) { insets(); window.addEventListener('resize', insets); }

  PYR.plein = { top, ok, on, enter, exit, lock, unlock, listen };
})(globalThis.PYR = globalThis.PYR || {});
