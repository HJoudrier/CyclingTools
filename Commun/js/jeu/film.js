/* author : Hugo Joudrier-Faure */
/* Wattlas — le film de l'arrivée, côté jeu : le demander à la vue 3D (monde/js/arrival-film.js), savoir s'il passe encore, le couper. La vue répond par un message
 * « film » (on : vrai quand il commence, faux quand il finit ou qu'elle n'a rien à montrer) ; sans réponse, on n'attend pas.
 *   F = PYR.arrivalFilm(send) ; F.play() ; F.on ; F.stop() ; F.message(m) */
(function (PYR) {
  'use strict';

  const ANSWER = 1500, LONGEST = 60000;       // ms : attente de la réponse ; garde-fou si la vue se tait
  /** send(on) : envoie la commande à la vue ; clock : ms. */
  PYR.arrivalFilm = function (send, clock = () => performance.now()) {
    let at = null, runs = false;
    return {
      play() { at = clock(); runs = false; send(true); },
      stop() { if (at !== null) { at = null; send(false); } },
      message(m) { if (at === null) return; if (m.on) runs = true; else at = null; },
      get on() { return at !== null && clock() - at < (runs ? LONGEST : ANSWER); },
    };
  };
})(globalThis.PYR = globalThis.PYR || {});
