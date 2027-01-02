/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — « Réglages », l'engrenage du haut : les vues et leurs lignes sont dans Commun/js/jeu/reglages-vue.js, communes à toutes les pages ; ici, leur
 * place dans l'écran de jeu, et la vue « Partie » (météo, départ, direct). */
(function (PYR) {
  'use strict';

  const D = PYR.dom;

  /** x : S, h, set (change la partie), open, render, segments, partie() (les entrées de la vue « Partie »), bg() (le fond). */
  PYR.jouerReglages = function (x) {
    const { S, h } = x, V = PYR.reglagesVue({ p: () => S.p, set: x.set, vrOk: () => S.vrOk, render: x.render, tell: (t) => D.toast(t, 'error'), back: () => PYR.root + 'Jouer/index.html?ouvre=reglages&vue=donnees' });
    const SAY = { partie: trad('Météo, règles et course en direct.'), donnees: trad('Ce que Wattlas garde sur cet appareil et dans ton cloud.') };

    function panel() {
      const { sub, page, views, list } = V.view(S.sub);
      return { title: trad('Réglages'), say: SAY[sub] || trad('Les mêmes que dans le menu de la course.'), bg: x.bg(), vue: page, kind: 'reglages',
        extra: () => { const s = x.segments(views.map(([id, name]) => [V.tab(id, name), id === sub, () => x.open('reglages', id)])); views.forEach(([id], i) => { s.children[i].dataset.o = 'vue:' + id; }); return h('div', { class: 'rangs' }, s); },
        opts: sub === 'partie' ? x.partie() : list.map((it) => (it.head ? it : { reg: it, id: it.id, name: it.name, say: it.say })) };
    }

    return { panel, row: V.row, move: (dx, dy, act) => V.move(D.$('#choix'), dx, dy, act) };
  };
})(globalThis.PYR = globalThis.PYR || {});
