/* author : Hugo Joudrier-Faure */
/* Wattlas — la ligne : tout ce qui est choisi, le long d'une ligne verticale à ronds numérotés ; le bouton du départ est au bout. Toucher une étape ouvre sa page.
 * « Ta course » de l'écran de jeu (Jouer/jouer.js) et Pace Your Ride (PaceYourRide/js/projet.js) ; feuille Commun/css/fil.css.
 *   PYR.fil({ h, open, vignette, steps }).list() → la ligne ;
 *   steps() : [{ id, label, name, say, todo (reste à faire), libre (facultatif, pas utilisé), …image pour vignette }]
 *   (une étape qui réunit plusieurs choix les liste dans parts : [{ label, name, say }], à la place de name et say)
 *   ou, là où la ligne se sépare en deux avant de se rejoindre : { voies: [{ label, steps }, { label, steps, prise (utilisée : son trait est plein) }] } */
(function (PYR) {
  'use strict';

  PYR.fil = function ({ h, open, vignette, steps }) {
    let n = 0;
    const parts = (s) => s.parts || [s];
    const step = (s) => h('li', { class: s.todo ? 'reste' : s.libre ? 'libre' : null },
      h('button', { type: 'button', class: 'pas', 'data-k': s.id, 'aria-label': trad`${s.label} : ${parts(s).map((p) => [p === s ? '' : p.label, p.name, p.say].filter(Boolean).join(', ')).join(trad(' ; '))}. Changer`, onclick: () => open(s.id) },
        h('span', { class: 'rond', 'aria-hidden': 'true' }, String(n += 1)),
        h('span', { class: 'quoi' }, vignette(s), h('span', { class: 'dit' }, parts(s).map((p) => [h('small', { class: 'sorte' }, p.label), h('b', null, p.name), p.say ? h('small', { class: 'plus' }, p.say) : null]).flat()))));
    const fork = (f) => h('li', { class: 'fourche' + (f.voies[1].prise ? ' prise' : '') }, f.voies.map((v) => h('div', { class: 'voie', role: 'group', 'aria-label': v.label }, h('p', null, v.label), h('ol', { class: 'fil' }, v.steps.map(step)))));
    return { list: () => { n = 0; return h('ol', { class: 'fil' }, steps().map((s) => (s.voies ? fork(s) : step(s)))); } };
  };
})(globalThis.PYR = globalThis.PYR || {});
