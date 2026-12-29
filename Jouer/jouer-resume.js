/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — « Ta course », la page principale : tout ce qui est choisi pour la partie, le long d'une ligne verticale à cinq ronds (parcours, coureur,
 * tenue et vélo, adversaires, contrôles). « C'est parti » est au bout de la ligne. Toucher une étape ouvre sa page, d'où « Valider » ou le retour ramène ici.
 *   const Res = PYR.jouerResume({ h, open, vignette, steps }) ; Res.list() → la ligne ;
 *   steps() : [{ id, label, name, say, todo (reste à faire), …image pour vignette }] */
(function (PYR) {
  'use strict';

  PYR.jouerResume = function ({ h, open, vignette, steps }) {
    const step = (s, i) => h('li', { class: s.todo ? 'reste' : null },
      h('button', { type: 'button', class: 'pas', 'data-k': s.id, 'aria-label': `${s.label} : ${[s.name, s.say].filter(Boolean).join(', ')}. Changer`, onclick: () => open(s.id) },
        h('span', { class: 'rond', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'quoi' }, vignette(s), h('span', { class: 'dit' }, h('small', { class: 'sorte' }, s.label), h('b', null, s.name), s.say ? h('small', { class: 'plus' }, s.say) : null))));
    return { list: () => h('ol', { class: 'fil' }, steps().map(step)) };
  };
})(globalThis.PYR = globalThis.PYR || {});
