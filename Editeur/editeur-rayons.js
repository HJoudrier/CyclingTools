/* author : Hugo Joudrier-Faure */
/* Wattlas — les deux rangées de l'éditeur, Parcours et Athlètes : un titre, « Nouveau… », « Modèles », et des cartes qui défilent de côté (doigt, molette, flèches à la souris).
 *   PYR.editeurRayon({ id, title, note, neuf, more, cards, pick }) → { el, pose() } ; pose() une fois el dans la page : la rangée reprend sa place, la carte choisie se voit.
 *     neuf, more : { text, act } ; cards : [{ id, name, say, on, art() } ou { …, art(), letters, face, color }] : art() dessine le profil ou la toile, à l'approche de l'écran seulement. */
(function (PYR) {
  'use strict';

  const { h, svg } = PYR.dom, NEAR = '0px 500px', lefts = {}, BARE = '58 30 124 120';          // BARE : la toile cadrée sans ses noms

  /** La toile d'un athlète sans ses noms : illisibles à cette taille, ils sont dans l'aperçu. */
  function web(r, worldTour) {
    const el = PYR.libPick.radarSvg(PYR.riderRadar.scores(Object.assign({}, PYR.library.newAthlete().rider, r), { worldTour }));
    el.setAttribute('viewBox', BARE);
    return el;
  }

  function card(o, pick) {
    const im = o.letters === undefined ? null : h('span', { class: 'im', 'aria-hidden': 'true' }, o.face ? null : o.letters);
    if (im && o.face) im.style.backgroundImage = `url("${o.face}")`;
    if (im && o.color) im.style.backgroundColor = o.color;
    return h('button', { type: 'button', class: 'tuile', 'data-id': o.id, 'aria-pressed': String(!!o.on), onclick: () => pick(o.id) },
      h('span', { class: 'dessin' + (im ? '' : ' vignette-profil'), 'aria-hidden': 'true' }), h('span', { class: 'texte' }, im, h('span', null, h('b', null, o.name), h('small', null, o.say))));
  }

  PYR.editeurRayon = function ({ id, title, note, neuf, more, cards, pick }) {
    const tiles = cards.map((o) => card(o, pick)), smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
    const band = h('div', { class: 'bande', role: 'group', 'aria-label': title }, tiles);
    const arrow = (d, name, cls) => h('button', { type: 'button', class: 'fleche ' + cls, tabindex: '-1', 'aria-label': name, onclick: () => band.scrollBy({ left: d * band.clientWidth * 0.8, behavior: smooth() }) }, svg('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, svg('path', { d: 'M14 5l-7 7 7 7' })));
    const a = arrow(-1, trad('Cartes précédentes'), 'avant'), b = arrow(1, trad('Cartes suivantes'), 'apres');
    const sync = () => { const x = band.scrollLeft, end = band.scrollWidth - band.clientWidth; lefts[id] = x; a.disabled = x < 4; b.disabled = x > end - 4; };
    band.addEventListener('scroll', sync, { passive: true });
    band.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && band.scrollWidth > band.clientWidth) { e.preventDefault(); band.scrollLeft += e.deltaY; } }, { passive: false });
    const el = h('section', { class: 'rayon', 'aria-labelledby': 'rayon-' + id }, h('h2', { id: 'rayon-' + id }, title, note ? h('small', { class: note.length > 4 ? 'long' : null }, note) : null),
      h('button', { type: 'button', class: 'go neuf', 'data-f': 'neuf-' + id, onclick: neuf.act }, h('span', { class: 'plus', 'aria-hidden': 'true' }), h('span', null, neuf.text)),
      h('button', { type: 'button', class: 'filtre voir', 'data-f': 'voir-' + id, 'aria-label': `${more.text}, ${title.toLowerCase()}`, onclick: more.act }, more.text), h('div', { class: 'defile' }, band, a, b));

    return { el,
      pose() {
        const see = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { see.unobserve(e.target); e.target.querySelector('.dessin').append(...[].concat(cards[tiles.indexOf(e.target)].art())); } }, { root: band, rootMargin: NEAR });
        for (const t of tiles) see.observe(t);
        band.scrollLeft = lefts[id] || 0;
        const on = tiles.find((t) => t.getAttribute('aria-pressed') === 'true');
        if (on) { const x = on.offsetLeft, w = band.clientWidth; if (x < band.scrollLeft) band.scrollLeft = x - 4; else if (x + on.offsetWidth > band.scrollLeft + w) band.scrollLeft = x + on.offsetWidth - w + 4; }
        sync();
      },
    };
  };
  Object.assign(PYR.editeurRayon, { web, BARE });
})(globalThis.PYR = globalThis.PYR || {});
