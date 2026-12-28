/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — les coureurs en carrousel : une fiche par coureur (photo, équipe, catégorie, toile d'araignée des sept spécialités, chiffres).
 * La fiche du milieu est en avant ; on fait défiler au doigt, à la molette, avec les flèches de l'écran, du clavier ou de la manette ; toucher une fiche
 * choisit le coureur. Une fiche n'est remplie qu'en approchant du milieu : 252 toiles d'un coup figeraient un téléphone.
 *   const F = PYR.jouerFiches({ h, ico, watchPhoto });
 * Tous les coureurs sont dans le même carrousel, ceux de la route comme ceux de la piste ; des filtres le réduisent (FILTERS, match), un tri à deux critères l'ordonne (SORTS, sort).
 *   F.card(o) → bouton (o : ligne de l'écran de jeu, avec fiche: { rider, wt, wkg, who, tag, road, track }) ; F.start(op, garder) ; F.step(±1) → la fiche suivante, focalisée. */
(function (PYR) {
  'use strict';

  const U = PYR.util, NEAR = 5;

  /* ---------- filtres ---------- */

  const division = (d) => d.label.replace(/ \(.*/, ''), DIV = () => PYR.riderRadar.DIVISIONS.map((d) => [d.id, division(d)]);
  /** Les filtres du choix : identifiant, nom, ce qui s'affiche sans filtre, valeurs. */
  const FILTERS = [
    { id: 'sexe', name: 'Femmes ou hommes', all: 'Sexe : tous', opts: () => [['f', 'Femmes'], ['m', 'Hommes']] },
    { id: 'discipline', name: 'Discipline', all: 'Discipline : toutes', opts: () => [['route', 'Route'], ['piste', 'Piste'], ['vitesse', 'Piste : sprint, keirin'], ['endurance', 'Piste : endurance']] },
    { id: 'categorie', name: 'Catégorie', all: 'Catégorie : toutes', opts: DIV },
    { id: 'profil', name: 'Profil', all: 'Profil : tous', opts: () => [['grimpeur', 'Grimpeur'], ['puncheur', 'Puncheur'], ['sprinteur', 'Sprinteur'], ['rouleur', 'Rouleur'], ['classiques', 'Classiques'], ['etapes', 'Courses par étapes']] },
  ];
  const PROFILE = { climber: 'grimpeur', puncher: 'puncheur', sprinter: 'sprinteur', tt: 'rouleur', domestique: 'rouleur', classic: 'classiques', stage: 'etapes', vitesse: 'sprinteur', finisseur: 'sprinteur rouleur', endurance: 'rouleur',
    climb: 'grimpeur', punch: 'puncheur', sprint: 'sprinteur', flat: 'rouleur' };

  const memo = new WeakMap();
  /** Les notes d'une fiche, calculées une fois par profil (null : profil illisible). */
  function scoresOf(f) {
    let s = memo.get(f.rider);
    if (s === undefined) { try { s = PYR.riderRadar.scores(Object.assign({}, PYR.library.newAthlete().rider, f.rider), { worldTour: !!f.wt }); } catch (e) { s = null; } memo.set(f.rider, s); }
    return s;
  }
  /** Ce coureur passe-t-il les filtres F ({ sexe, discipline, categorie, profil }, '' : tous) ? f : { rider, wt, road, track }, road et track étant ses fiches de route et de piste ; sans
   *  l'une ni l'autre, c'est un coureur de la bibliothèque : il roule partout, et son profil est celui de sa toile. */
  function match(f, F) {
    const mine = !f.road && !f.track, s = (F.categorie || (F.profil && mine)) && scoresOf(f);
    if (F.sexe && (f.rider.sex === 'f' ? 'f' : 'm') !== F.sexe) return false;
    if (F.discipline && !mine && !(F.discipline === 'route' ? f.road : f.track && (F.discipline === 'piste' || PYR.pistards.familyOf(f.track.pro.type) === F.discipline))) return false;
    if (F.categorie && !(s && s.division.id === F.categorie)) return false;
    if (F.profil && !(mine ? [s && s.best[0]] : [f.road, f.track].filter(Boolean).map((x) => x.pro.type)).some((t) => (PROFILE[t] || '').split(' ').includes(F.profil))) return false;
    return true;
  }

  /* ---------- tri ---------- */

  const metric = (k) => (o) => { const s = scoresOf(o.fiche); return s ? s.metrics[k] : null; };
  const note = (id) => (o) => { const s = scoresOf(o.fiche); return s ? s.scores[id] : null; };
  const ageOf = (r) => { const b = U.ageFrom && r.birthDate ? U.ageFrom(r.birthDate) : null; return b !== null ? b : Number(r.age) || null; };
  /** Les critères : identifiant, nom, valeur d'une ligne (null : inconnue), sens de départ (up : croissant). Une note de spécialité se lit par rapport à la catégorie, comme sur la toile. */
  const SORTS = [
    { id: 'niveau', name: 'Niveau', of: (o) => { const p = o.fiche.road || o.fiche.track; return p ? p.pro.level : null; } },
    { id: 'nom', name: 'Nom', up: true, of: (o) => o.name },
    { id: 'age', name: 'Âge', up: true, of: (o) => ageOf(o.fiche.rider) },
    { id: 'poids', name: 'Poids', of: metric('kg') },
    { id: 'wkg', name: 'W/kg', of: (o) => o.fiche.wkg || metric('ftpKg')(o) },
    { id: 'p5', name: 'W sur 5 s', of: metric('p5s') },
    { id: 'categorie', name: 'Catégorie', of: (o) => { const s = scoresOf(o.fiche); return s ? s.division.rho : null; } },
  ].concat([['climb', 'Grimpeur'], ['sprint', 'Sprint'], ['flat', 'Rouleur'], ['tt', 'Contre-la-montre'], ['stage', 'Étapes'], ['classic', 'Classiques'], ['punch', 'Puncheur']].map(([id, name]) => ({ id, name, note: true, of: note(id) })));

  /** Trie les lignes list selon tri ([{ by, up }, …] : le deuxième critère départage le premier). Une valeur inconnue passe à la fin dans les deux sens ; sur le niveau, qu'ils
   *  n'ont pas, les coureurs de la bibliothèque restent devant. Les égalités gardent l'ordre reçu, et ce qui n'est pas un coureur reste au bout. */
  function sort(list, tri) {
    const keys = tri.map((t) => Object.assign({}, SORTS.find((x) => x.id === t.by), { up: !!t.up })).filter((k) => k.of);
    const rows = list.filter((o) => o.fiche).map((o) => ({ o, v: keys.map((k) => k.of(o)) }));
    rows.sort((a, b) => {
      for (let i = 0; i < keys.length; i++) {
        const x = a.v[i], y = b.v[i], none = (x === null) - (y === null);
        if (none) return keys[i].id === 'niveau' ? -none : none;
        const d = x === null ? 0 : typeof x === 'string' ? x.localeCompare(y, 'fr') : x - y;
        if (d) return keys[i].up ? d : -d;
      }
      return 0;
    });
    return rows.map((r) => r.o).concat(list.filter((o) => !o.fiche));
  }

  PYR.jouerFiches = function (J) {
    const { h } = J, todo = new WeakMap();
    let op = null, cards = [], mid = -1, tri = [];

    /** Le contenu d'une fiche. */
    function fill(b) {
      const o = todo.get(b); if (!o) return;
      todo.delete(b);
      const f = o.fiche, r = Object.assign({}, PYR.library.newAthlete().rider, f.rider), im = h('span', { class: 'im visage', 'aria-hidden': 'true' }, o.photoSrc ? null : o.letters);
      if (o.photoSrc) im.style.backgroundImage = `url("${o.photoSrc}")`;
      if (o.color) im.style.backgroundColor = o.color;
      if (o.photo) J.watchPhoto(im, o.photo);
      const s = scoresOf(f), a = s && PYR.physio.buildAthlete(r);
      const by = tri.map((t) => t.by), old = by.includes('age') && ageOf(r), kg = Number(r.weight) || 72, num = (v, u, k) => h('span', { class: by.includes(k) ? 'mis' : '' }, h('b', null, v), ' ' + u);
      b.append(h('span', { class: 'tete' }, im, h('span', null, h('b', { class: 'nom' }, o.name), h('small', null, f.who), s ? h('small', { class: 'niveau' }, [f.tag, division(s.division), old && old + ' ans'].filter(Boolean).join(' · ')) : null)));
      const web = s && PYR.libPick.radarSvg(s); if (web) web.setAttribute('viewBox', '-3 12 246 150');      // cadré au plus près de ses noms
      if (s) b.append(h('span', { class: 'toile' }, web), h('span', { class: 'chiffres' }, num(U.fmt(kg), 'kg', 'poids'), num(U.fmt(f.wkg || a.ftp / kg, 1), 'W/kg', 'wkg'), num(U.fmt(a.mmp(5)), 'W sur 5 s', 'p5')));
    }

    function card(o) {
      const b = h('button', { type: 'button', class: 'fiche', 'data-o': o.id, 'aria-label': `${o.name}, ${o.fiche.who}`, 'aria-pressed': String(!!o.on), onclick: () => { if (b.dataset.glisse) return; o.act(); } });
      todo.set(b, o);
      return b;
    }

    const center = (c) => c.offsetLeft - op.offsetLeft + c.offsetWidth / 2;
    /** La fiche du milieu, et le remplissage de celles qui s'en approchent. */
    function sync() {
      if (!op) return;
      if (!cards.length) { for (const f of op.parentNode.querySelectorAll('.fleche')) f.disabled = true; return; }
      const x = op.scrollLeft + op.clientWidth / 2, w = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1, i = U.clamp(Math.round((x - center(cards[0])) / w), 0, cards.length - 1);
      for (let k = Math.max(0, i - NEAR); k <= Math.min(cards.length - 1, i + NEAR); k++) fill(cards[k]);
      if (i !== mid) { if (cards[mid]) cards[mid].classList.remove('milieu'); cards[i].classList.add('milieu'); mid = i; }
      const [a, b] = op.parentNode.querySelectorAll('.fleche'); if (a) { a.disabled = i === 0; b.disabled = i === cards.length - 1; }
    }
    function go(i, soft) { if (cards[i]) op.scrollTo({ left: center(cards[i]) - op.clientWidth / 2, behavior: soft && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' }); }

    return {
      card, match,
      /** Le carrousel vient d'être posé : on le remet où il était (left), ou sur le coureur choisi. */
      start(el, left) {
        op = el; cards = Array.from(op.children).filter((c) => c.dataset.o !== undefined); mid = -1;
        if (left >= 0) op.scrollLeft = left; else go(Math.max(0, cards.findIndex((c) => c.getAttribute('aria-pressed') === 'true')));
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
      /** La rangée des filtres : F, l'état ; change, à appeler quand l'un bouge. */
      bar(F, change) {
        return FILTERS.map((x) => {
          const b = h('select', { class: 'filtre', 'aria-label': x.name, 'data-f': x.id, onchange: () => { F[x.id] = b.value; b.classList.toggle('mis', !!b.value); change(); } },
            [['', x.all], ...x.opts()].map(([v, t]) => { const e = h('option', { value: v }, t); e.selected = v === (F[x.id] || ''); return e; }));
          b.classList.toggle('mis', !!F[x.id]);
          return b;
        });
      },
      /** Le tri : T, deux critères ({ by, up }) ; le deuxième se montre quand on a touché au premier. */
      sorter(T, change) {
        tri = T;
        const boxes = T.map((t, i) => {
          const way = h('button', { type: 'button', onclick: () => { t.up = !t.up; show(); change(); } });
          const pick = h('select', { 'aria-label': i ? 'Puis trier par' : 'Trier par', 'data-tri': i, onchange: () => { t.by = pick.value; t.up = !!(SORTS.find((x) => x.id === t.by) || {}).up; show(); change(); } });
          const put = (to, l) => to.append(...l.map((x) => h('option', { value: x.id }, x.name)));
          if (i) put(pick, [{ id: '', name: 'rien' }]);
          put(pick, SORTS.filter((x) => !x.note));
          const g = h('optgroup', { label: 'Note en' }); put(g, SORTS.filter((x) => x.note)); pick.append(g);
          return h('span', { class: 'filtre tri' }, i ? 'Puis' : 'Tri', pick, way);
        });
        function show() {
          boxes.forEach((b, i) => {
            const t = T[i], [pick, way] = [b.querySelector('select'), b.querySelector('button')];
            pick.value = t.by; way.disabled = !t.by; way.textContent = t.up ? '↑' : '↓';
            way.title = t.up ? 'Croissant' : 'Décroissant'; way.setAttribute('aria-label', `Ordre ${t.up ? 'croissant' : 'décroissant'}, à inverser`);
          });
          const plain = T[0].by === 'niveau' && !T[0].up;
          if (plain) T[1].by = '';
          boxes[0].classList.toggle('mis', !plain); boxes[1].classList.toggle('mis', !!T[1].by); boxes[1].hidden = plain;
        }
        show();
        return boxes;
      },
      focus() { if (cards[mid]) cards[mid].focus({ preventScroll: true }); },
      step(d) { const i = U.clamp(mid + d, 0, cards.length - 1); go(i, true); if (cards[i]) cards[i].focus({ preventScroll: true }); },
      sync,
    };
  };
  Object.assign(PYR.jouerFiches, { FILTERS, match, SORTS, sort });
})(globalThis.PYR = globalThis.PYR || {});
