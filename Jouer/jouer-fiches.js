/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — les coureurs en carrousel : une fiche par coureur (photo, équipe, catégorie, toile d'araignée des sept spécialités, chiffres).
 * La fiche du milieu est en avant ; on fait défiler au doigt, à la molette, avec les flèches de l'écran, du clavier ou de la manette ; toucher une fiche
 * choisit le coureur. Une fiche n'est remplie qu'en approchant du milieu : 252 toiles d'un coup figeraient un téléphone.
 *   const F = PYR.jouerFiches({ h, watchPhoto, used });     // used() : les critères qui servent au tri ou aux filtres
 * Tous les coureurs sont dans le même carrousel, ceux de la route comme ceux de la piste ; jouer-filtres.js les filtre et les trie.
 * PYR.carrousel(fill) : la mécanique seule (défilement, fiche du milieu, remplissage), partagée avec les parcours (jouer-parcours.js) ; fill(fiche) la remplit.
 *   F.card(o) → bouton (o : ligne de l'écran de jeu, avec fiche: { rider, wt, who, tag, road, track }) ; F.start(op, garder) ; F.step(±1) → la fiche suivante, focalisée. */
(function (PYR) {
  'use strict';

  const U = PYR.util, FT = PYR.jouerFiltres, NEAR = 5;

  /** Un carrousel : { start(el, left), step(±1), focus(), reveal(), sync() }. Les fiches sont les enfants de el qui ont un data-o. */
  PYR.carrousel = function (fill) {
    let op = null, cards = [], mid = -1;

    const center = (c) => c.offsetLeft - op.offsetLeft + c.offsetWidth / 2;
    /** La fiche du milieu, et le remplissage de celles qui s'en approchent. */
    function sync() {
      if (!op) return;
      if (!cards.length) { for (const f of op.parentNode.querySelectorAll('.fleche')) f.disabled = true; return; }
      const x = op.scrollLeft + op.clientWidth / 2, w = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1; let i = U.clamp(Math.round((x - center(cards[0])) / w), 0, cards.length - 1);
      while (cards[i + 1] && Math.abs(center(cards[i + 1]) - x) < Math.abs(center(cards[i]) - x)) i++;
      while (cards[i - 1] && Math.abs(center(cards[i - 1]) - x) < Math.abs(center(cards[i]) - x)) i--;
      for (let k = Math.max(0, i - NEAR); k <= Math.min(cards.length - 1, i + NEAR); k++) fill(cards[k]);
      if (i !== mid) { if (cards[mid]) cards[mid].classList.remove('milieu'); cards[i].classList.add('milieu'); mid = i; }
      const [a, b] = op.parentNode.querySelectorAll('.fleche'); if (a) { a.disabled = i === 0; b.disabled = i === cards.length - 1; }
    }
    function go(i, soft) { if (cards[i]) op.scrollTo({ left: center(cards[i]) - op.clientWidth / 2, behavior: soft && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' }); }

    return {
      /** Le carrousel vient d'être posé : on le remet où il était (left), ou sur le coureur choisi. */
      start(el, left) {
        op = el; cards = Array.from(op.children).filter((c) => c.dataset.o !== undefined); mid = -1;
        const on = cards.findIndex((c) => c.getAttribute('aria-pressed') === 'true');
        if (left >= 0) op.scrollLeft = left; else go(on >= 0 ? on : cards.length > 1 && cards[0].classList.contains('neuf') ? 1 : 0);          // la carte « Nouveau » n'est jamais celle qu'on montre d'abord
        let wait = 0;
        op.onscroll = () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; sync(); }); };
        op.onwheel = (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); op.scrollLeft += e.deltaY; } };
        // à la souris : on tire le carrousel ; un glissé n'est pas un choix
        let drag = null;
        op.onpointerdown = (e) => { if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: op.scrollLeft, far: false }; };
        op.onpointermove = (e) => { if (!drag || !(e.buttons & 1)) { drag = null; return; } const d = e.clientX - drag.x; if (Math.abs(d) > 6) { drag.far = true; op.classList.add('tire'); } if (drag.far) op.scrollLeft = drag.left - d; };
        op.onpointerup = op.onpointerleave = () => { if (drag && drag.far) { op.classList.remove('tire'); const c = cards.find((x) => x.matches(':hover')); if (c) { c.dataset.glisse = '1'; setTimeout(() => { delete c.dataset.glisse; }, 60); } } drag = null; };
        sync();
      },
      /** La fiche choisie glisse au milieu. */
      reveal() { const i = cards.findIndex((c) => c.getAttribute('aria-pressed') === 'true'); if (i >= 0) go(i, true); },
      focus() { if (cards[mid]) cards[mid].focus({ preventScroll: true }); },
      step(d) { const i = U.clamp(mid + d, 0, cards.length - 1); go(i, true); if (cards[i]) cards[i].focus({ preventScroll: true }); },
      sync,
    };
  };

  PYR.jouerFiches = function (J) {
    const { h } = J, todo = new WeakMap();

    /** Le contenu d'une fiche. */
    function fill(b) {
      const o = todo.get(b); if (!o) return;
      todo.delete(b);
      const f = o.fiche, im = h('span', { class: 'im visage', 'aria-hidden': 'true' }, o.photoSrc ? null : o.letters);
      if (o.photoSrc) im.style.backgroundImage = `url("${o.photoSrc}")`;
      if (o.color) im.style.backgroundColor = o.color;
      if (o.photo) J.watchPhoto(im, o.photo);
      const s = FT.scoresOf(f), m = s && s.metrics;
      const by = J.used(), more = FT.SORTS.filter((c) => c.show && by.includes(c.id) && FT.read(c, o) !== null).map((c) => FT.say(c, FT.read(c, o)) + (c.show === true ? '' : ' ' + c.show)), num = (v, u, k) => h('span', { class: by.includes(k) ? 'mis' : '' }, h('b', null, v), ' ' + u);
      b.append(h('span', { class: 'tete' }, im, h('span', null, h('b', { class: 'nom' }, o.name), h('small', null, f.who), s ? h('small', { class: 'niveau' }, [f.tag, FT.division(s.division), ...more].filter(Boolean).join(' · ')) : null)));
      const web = s && PYR.libPick.radarSvg(s); if (web) web.setAttribute('viewBox', '-3 12 246 150');      // cadré au plus près de ses noms
      if (s) b.append(h('span', { class: 'toile' }, web), h('span', { class: 'chiffres' }, num(U.fmt(m.kg), 'kg', 'poids'), num(U.fmt(m.ftpKg, 1), 'W/kg', 'wkg'), num(U.fmt(m.p5s), 'W sur 5 s', 'p5')));
    }

    function card(o) {
      const b = h('button', { type: 'button', class: 'fiche', 'data-o': o.id, 'aria-label': `${o.name}, ${o.fiche.who}`, 'aria-pressed': String(!!o.on), onclick: () => { if (b.dataset.glisse) return; o.act(); } });
      todo.set(b, o);
      return b;
    }

    return Object.assign({ card }, PYR.carrousel(fill));
  };
})(globalThis.PYR = globalThis.PYR || {});
