/* author : Hugo Joudrier-Faure */
/* Wattlas — la page « Choisis ton athlète », la même dans l'écran de jeu (Jouer/) et dans Pace Your Ride : un titre, une barre (filtres, recherche, tri, et un bouton propre à la page),
 * puis un carrousel de fiches. Une fiche : la photo, le nom, l'équipe et la catégorie ; l'âge, la taille et le poids ; la toile des sept spécialités ; CP2, W′ et Pmax ; CP2 en W/kg
 * et en W/CdA ; CP1 et FTP (engine/rider-radar.js, facts). La fiche du milieu est en avant ; on fait défiler au doigt, à la molette, avec les flèches ; toucher une fiche choisit l'athlète.
 * Une fiche n'est remplie qu'en approchant du milieu : des centaines de toiles d'un coup figeraient un téléphone. Couleurs et tailles : Commun/css/fiches.css.
 *   const A = PYR.athletes(); A.draw(boite, { rows, pick(id), say, tool }) dessine la page, ou la redessine sans perdre sa place ; A.step(±1), A.focus(), A.sync() : le carrousel.
 *     say : la phrase sous le titre (sans elle, l'athlète choisi) ; tool : { text, on, act }, le dernier bouton de la barre.
 *   PYR.athletes.rows({ lib, project, id, piste }) → les lignes : tes athlètes d'abord, puis la route et la piste mêlées, des plus forts aux moins forts.
 *     lib : ceux de la bibliothèque ; project : celui du projet en cours, ou null ; id : celui qui est choisi (null : aucun) ; piste : au vélodrome, ceux de la piste passent devant.
 *   PYR.carrousel(fill) : la mécanique seule (défilement, fiche du milieu, remplissage), partagée avec les parcours (jouer-parcours.js) ; fill(fiche) la remplit.
 *   PYR.watchPhoto(el, nom) : la photo d'un professionnel, demandée seulement quand el est à l'écran. */
(function (PYR) {
  'use strict';

  const U = PYR.util, FT = PYR.filtres, NEAR = 5;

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
        if (left >= 0) op.scrollLeft = left; else go(on >= 0 ? on : Math.max(0, cards.findIndex((c) => c.getAttribute('aria-disabled') !== 'true')));      // rien de choisi : la première carte qu'on peut choisir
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

  let seen = null;
  PYR.watchPhoto = function (el, name) {
    if (!PYR.proPhoto || typeof IntersectionObserver === 'undefined') return;
    if (!seen) seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); PYR.proPhoto.get(e.target.dataset.nom).then((ph) => { if (ph && ph.src && e.target.isConnected) { e.target.style.backgroundImage = `url("${ph.src}")`; e.target.textContent = ''; } }, () => {}); } });
    el.dataset.nom = name; seen.observe(el);
  };

  /* ---------- les lignes ---------- */

  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const bare = (name) => String(name || '').replace(/( · )?(?:projet en cours|current project)$/, '').trim();
  /** Couleur du pays derrière ses trois lettres blanches : la première qui n'est pas trop claire. */
  const flag = (nat) => PYR.pistards.NATIONS[nat].slice(1, 4).find((c) => { const v = parseInt(c.slice(1), 16); return 0.3 * (v >> 16) + 0.59 * (v >> 8 & 255) + 0.11 * (v & 255) < 165; }) || '#3a3357';

  /** Le professionnel qui porte ce nom, route ou piste, ou null : la version modifiée d'un professionnel se range sous son nom dans la bibliothèque. */
  function known(name) {
    const Pr = PYR.pros, K = PYR.pistards, id = Pr && Pr.idOfName(name);
    if (id) return Pr.find(id);
    const k = K && name ? K.find('piste:' + K.slug(name)) : null;
    return k && k.road ? Pr.find(k.road) : k;
  }
  /** Un athlète en une phrase. */
  function say(it) {
    const r = (it && it.data.rider) || {}, w = Number(r.weight), f = Number(r.ftp);
    if (it && it.piste) return trad`${PYR.pistards.nation(it.pro.nat)}, ${it.pro.typeLabel.toLowerCase()}, ${U.fmt(it.pro.p5, 0)} W sur 5 s`;
    if (it && it.pro) return trad`${PYR.pros.TEAMS[it.pro.team] || ''}, ${it.pro.typeLabel.toLowerCase()}, ${U.fmt(f / w, 1)} W par kilo au seuil`;
    return [w ? U.fmt(w, w % 1 ? 1 : 0) + ' kg' : '', f ? U.fmt(f, 0) + trad(' W au seuil') : ''].filter(Boolean).join(', ') || trad('Profil à compléter dans Pace Your Ride');
  }
  /** La ligne d'un pistard, celle d'un coureur du World Tour (k : sa fiche de pistard, s'il court aussi sur piste ; au vélodrome, c'est elle qui compte), celle d'un athlète à soi. */
  const trackRow = (it) => ({ id: it.id, name: it.name, say: say(it), letters: it.pro.nat, color: flag(it.pro.nat), photo: it.name, edited: it.edited, fiche: { rider: it.data.rider, who: trad`${PYR.pistards.nation(it.pro.nat)} · Piste, ${it.pro.typeLabel.toLowerCase()}`, track: it } });
  const roadRow = (it, k, piste) => ({ id: it.id, name: it.name, say: say(it), letters: initials(it.name), color: PYR.pros.TEAM_COLORS[it.pro.team], photo: it.name, edited: it.edited,
    fiche: { rider: (k && piste ? k : it).data.rider, wt: true, who: `${PYR.pros.TEAMS[it.pro.team] || ''} · ${it.pro.typeLabel}${k ? trad(', route et piste') : ''}`, road: it, track: k } });
  const ownRow = (it) => ({ id: it.id, name: bare(it.name) || trad('Athlète sans nom'), say: say(it), photoSrc: it.data.rider && it.data.rider.avatar, letters: initials(bare(it.name)), fiche: { rider: it.data.rider || {}, who: trad('Ton athlète') } });
  const DEFAULT = {};

  function rows({ lib, project, id, piste }) {
    const K = PYR.pistards, alias = {}, mine = [];
    for (const it of lib) { const p = known(it.name); if (p) alias[it.id] = p.id; else mine.push(ownRow(it)); }
    if (project) {
      const n = bare(project.name), p = known(n), same = lib.find((x) => n && (x.name === n || (x.data.rider && x.data.rider.name === n)));
      if (p) alias[project.id] = p.id; else if (same) alias[project.id] = same.id; else mine.unshift(ownRow(project));
    }
    if (!mine.length && !project) mine.push({ id: '', name: trad('Toi'), say: trad('72 kg, 250 W au seuil'), letters: trad('Toi'), fiche: { rider: DEFAULT, who: trad('Profil par défaut') } });
    const pros = PYR.pros.all().map((it) => ({ p: it.pro, k: K.twin(it.id), it }));
    for (const k of K.all()) if (k.road) alias[k.id] = k.road; else pros.push({ p: k.pro, k });
    const first = (x) => (piste && x.k ? 1 : 0), on = id in alias ? alias[id] : id;
    pros.sort((a, b) => first(b) - first(a) || b.p.level - a.p.level || b.p.wkg - a.p.wkg);
    return mine.concat(pros.map(({ it, k }) => (it ? roadRow(it, k, piste) : trackRow(k)))).map((o) => Object.assign(o, { on: o.id === on }));
  }

  /* ---------- la page ---------- */

  const VUE = 'athletes';
  const ICO = 'M14 5l-7 7 7 7';

  PYR.athletes = function () {
    const { $, h, svg, clear } = PYR.dom, todo = new WeakMap();
    // les filtres et le tri restent d'une ouverture à l'autre ; tri : le premier critère, et celui qui départage
    const Fil = FT.blank(), Tri = [{ by: 'niveau', up: false }, { by: '', up: false }];
    const used = () => Tri.map((x) => x.by).concat(Object.keys(Fil.min), Object.keys(Fil.max));
    let q = '', on = null, last = null, again = null;          // last, again : la page affichée, et sa liste à refaire depuis le choix

    /** Le contenu d'une fiche. Ce qui sert au tri ou à un filtre est en couleur, et s'ajoute à la catégorie si la fiche ne le montre pas. */
    function fill(b) {
      const o = todo.get(b); if (!o) return;
      todo.delete(b);
      const f = o.fiche, im = h('span', { class: 'im visage', 'aria-hidden': 'true' }, o.photoSrc ? null : o.letters);
      if (o.photoSrc) im.style.backgroundImage = `url("${o.photoSrc}")`;
      if (o.color) { im.style.backgroundColor = o.color; im.style.borderColor = o.color; }
      if (o.photo) { PYR.watchPhoto(im, o.photo); im.title = trad('Photo : Wikipédia / Wikimedia Commons'); }
      const s = FT.scoresOf(f), by = used(), facts = s ? PYR.riderRadar.facts(Object.assign({}, PYR.library.newAthlete().rider, f.rider), s.metrics) : [];
      const more = FT.SORTS.filter((c) => c.show && by.includes(c.id) && FT.read(c, o) !== null).map((c) => `${FT.say(c, FT.read(c, o))} ${c.show}`);
      const rank = (l) => h('span', { class: 'rang' }, l.map(([k, name, v]) => h('span', { class: by.includes(k) ? 'mis' : '' }, h('small', null, name), h('b', null, v))));
      const web = s && PYR.libPick.radarSvg(s); if (web) web.setAttribute('viewBox', '-3 12 246 150');      // cadré au plus près de ses noms
      b.append(h('span', { class: 'dedans' },
        h('span', { class: 'tete' }, im, h('span', null, h('b', { class: 'nom' }, o.name, o.edited ? h('i', { title: trad('Profil modifié, gardé dans ta bibliothèque') }, trad(' modifié')) : null), h('small', { class: 'who' }, f.who.replace(' · ', '\u00a0· ')),
          s ? h('small', { class: 'cat' }, h('span', { class: 'niveau niveau-' + s.division.id }, FT.division(s.division)), more.join(' · ')) : null)),
        s ? [rank(facts[0]), h('span', { class: 'toile' }, web), h('span', { class: 'puissances' }, facts.slice(1).map(rank))] : null));
      if (s) b.setAttribute('aria-label', [`${o.name}, ${f.who}, ${FT.division(s.division)}`].concat(facts.flat().map(([, name, v]) => `${name} ${v}`)).join(', '));
    }
    const Car = PYR.carrousel(fill);

    function card(o, pick) {
      const b = h('button', { type: 'button', class: 'fiche', 'data-o': o.id, 'aria-label': `${o.name}, ${o.fiche.who}`, 'aria-pressed': String(!!o.on), onclick: () => { if (!b.dataset.glisse) pick(o.id); } });
      todo.set(b, o);
      return b;
    }

    function draw(box, v) {
      const old = box.dataset.vue === VUE && $('.carrousel', box), left = old ? old.scrollLeft : -1, act = old && box.contains(document.activeElement) ? document.activeElement : null, keep = act && act.dataset.o, typing = act && act.matches('.cherche');
      if (!old) { q = ''; on = null; }
      clear(box); box.dataset.vue = VUE; box.classList.add('large');
      const now = v.rows.find((o) => o.on), op = h('div', { class: 'op carrousel', role: 'group', 'aria-label': trad('Athlètes') });
      const list = (x = -1) => {
        const fit = v.rows.filter((o) => FT.match(o.fiche, Fil)), w = plain(q);
        find.placeholder = trad`Nom, équipe (${fit.length})`;
        const l = FT.sort(fit, Tri).filter((o) => !w || plain(`${o.name} ${o.say}`).includes(w));
        clear(op); op.append(...l.map((o) => card(o, v.pick)));
        if (!l.length) op.append(h('div', { class: 'rien' }, h('p', null, trad('Aucun athlète ne correspond.')), h('button', { type: 'button', class: 'filtre', onclick: () => { FT.clear(Fil); q = ''; draw(box, v); } }, trad('Tout afficher'))));
        Car.start(op, x);
      };
      const find = h('input', { class: 'cherche', type: 'search', autocomplete: 'off', 'aria-label': trad('Chercher un athlète par son nom ou son équipe'), value: q, oninput: () => { q = find.value; list(); } });
      const n = FT.active(Fil), filters = h('button', { type: 'button', class: 'filtre ouvre' + (n ? ' mis' : ''), 'aria-haspopup': 'dialog', onclick: () => FT.page({ F: Fil, tri: Tri, rows: v.rows, done: () => { draw(box, last || v); again(); $('.ouvre', box).focus({ preventScroll: true }); } }) }, trad('Filtres'), n ? h('b', { 'aria-label': trad`${n} réglages` }, n) : null);
      const arrow = (d, name, cls) => h('button', { type: 'button', class: 'fleche ' + cls, 'aria-label': name, onclick: () => Car.step(d) }, svg('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, svg('path', { d: ICO })));
      box.append(h('h1', { tabindex: '-1' }, trad('Choisis ton athlète')), h('p', { class: 'dire' }, v.say || (now ? `${now.name}. ${now.say}.` : trad('Touche une fiche pour choisir.'))),
        h('div', { class: 'rangs filtres' }, filters, find, FT.pill(Tri, 0, () => list(0)), v.tool ? h('button', { type: 'button', class: 'filtre outil' + (v.tool.on ? ' mis' : ''), onclick: v.tool.act }, v.tool.text) : null),
        op, arrow(-1, trad('Athlète précédent'), 'avant'), arrow(1, trad('Athlète suivant'), 'apres'), PYR.proPhoto ? h('p', { class: 'credit' }, PYR.proPhoto.credit) : null);
      last = v; again = list;
      list(left);
      if (old && now && now.id !== on) Car.reveal();          // le nouveau choix vient au milieu
      on = now ? now.id : null;
      if (typing) { find.focus({ preventScroll: true }); find.setSelectionRange(q.length, q.length); }
      else if (keep !== undefined && keep !== null) { const c = Array.from(op.children).find((x) => x.dataset.o === keep); if (c) c.focus({ preventScroll: true }); }
      return op;
    }

    return Object.assign({ draw }, Car);
  };
  Object.assign(PYR.athletes, { rows, say, known, trackRow });
})(globalThis.PYR = globalThis.PYR || {});
