/* author : Hugo Joudrier-Faure */
/* Wattlas — filtrer et trier les athlètes du carrousel (athletes.js). La barre du choix n'a qu'un bouton « Filtres » : tout se règle dans une page
 * posée par-dessus, à cases à cocher (sexe, discipline, catégorie, profil) et à curseurs (notes minimales de la toile, puissances minimales, poids, âge).
 *   F = blank() : les filtres, sans effet au départ. F.off[groupe] : les cases décochées ; F.min[critère], F.max[critère] : les seuils posés.
 *   match(fiche, F) → le coureur passe-t-il ? ; active(F) → nombre de réglages posés ; sort(lignes, tri) → les lignes triées.
 *   page({ F, tri, rows, done }) ouvre la page ; pill(tri, i, change) → un critère de tri et son sens. match, sort, bounds et active se passent de l'écran (tests/route-relief.test.js).
 * Une fiche : { rider, wt, road, track }, road et track étant ses fiches de route et de piste ; sans l'une ni l'autre, c'est un coureur de la bibliothèque. */
(function (PYR) {
  'use strict';

  const U = PYR.util, division = (d) => d.label.replace(/ \(.*/, '');

  /* ---------- ce qu'on sait d'un coureur ---------- */

  const memo = new WeakMap();
  /** Les notes d'une fiche, calculées une fois par profil (null : profil illisible). */
  function scoresOf(f) {
    let s = memo.get(f.rider);
    if (s === undefined) { try { s = PYR.riderRadar.scores(Object.assign({}, PYR.library.newAthlete().rider, f.rider), { worldTour: !!f.wt }); } catch (e) { s = null; } memo.set(f.rider, s); }
    return s;
  }
  const metric = (k) => (o) => { const s = scoresOf(o.fiche); return s ? s.metrics[k] : null; };
  const note = (id) => (o) => { const s = scoresOf(o.fiche); return s ? s.scores[id] : null; };
  const ageOf = (r) => { const b = U.ageFrom && r.birthDate ? U.ageFrom(r.birthDate) : null; return b !== null ? b : Number(r.age) || null; };

  /** Les critères, pour trier et pour les seuils : nom, valeur d'une ligne (null : inconnue), sens de départ (up : croissant), unité, décimales et pas des curseurs. show : ce que la fiche
   *  n'affiche pas d'elle-même, et qu'elle montre quand on s'en sert. Une note se lit par rapport à la catégorie, comme sur la toile. */
  const SORTS = [
    { id: 'niveau', name: trad('Niveau'), of: (o) => { const p = o.fiche.road || o.fiche.track; return p ? p.pro.level : null; } },
    { id: 'nom', name: trad('Nom'), up: true, of: (o) => o.name },
    { id: 'age', name: trad('Âge'), up: true, of: (o) => ageOf(o.fiche.rider), unit: trad('ans'), step: 1 },
    { id: 'poids', name: trad('Poids'), of: metric('kg'), unit: 'kg', step: 1 },
    { id: 'wkg', name: trad('CP2 en W/kg'), of: metric('cpKg'), unit: 'W/kg', dec: 2, step: 0.1 },
    { id: 'cda', name: trad('CP2 en W/CdA'), of: metric('cpCda'), unit: 'W/CdA', step: 50 },
    { id: 'cp', name: 'CP2', of: metric('cp'), unit: 'W', step: 10 },
    { id: 'wprime', name: 'W′', of: metric('wPrime'), unit: 'kJ', dec: 1, step: 0.5 },
    { id: 'pmax', name: 'Pmax', of: metric('pmax'), unit: 'W', step: 50 },
    { id: 'ftp', name: 'FTP', of: metric('ftp'), unit: 'W', step: 10 },
    { id: 'p5', name: trad('Watts sur 5 s'), of: metric('p5s'), unit: 'W', step: 50, show: trad('sur 5 s') },
    { id: 'p1', name: trad('Watts sur 1 min'), of: metric('p1'), unit: 'W', step: 10, show: trad('sur 1 min') },
    { id: 'p300', name: trad('W/kg sur 5 min'), of: metric('p5Kg'), unit: 'W/kg', dec: 1, step: 0.1, show: trad('sur 5 min') },
    { id: 'categorie', name: trad('Catégorie'), of: (o) => { const s = scoresOf(o.fiche); return s ? s.division.rho : null; } },
  ].concat([['climb', trad('Grimpeur')], ['sprint', 'Sprint'], ['flat', 'Rouleur'], ['tt', trad('Contre-la-montre')], ['stage', trad('Étapes')], ['classic', trad('Classiques')], ['punch', 'Puncheur']].map(([id, name]) => ({ id, name, note: true, step: 5, of: note(id) })));
  const crit = (id) => SORTS.find((x) => x.id === id);
  /** Valeur telle qu'on la lit sur la fiche : un seuil de 6,0 garde celui qui affiche 6,0. */
  const read = (c, o) => { const v = c.of(o); return v === null ? null : Number(v.toFixed(c.dec || 0)); };
  const say = (c, v) => U.fmt(v, c.dec || 0) + (c.unit ? ' ' + c.unit : '');

  /* ---------- filtres ---------- */

  /** Les cases à cocher : une case décochée écarte ceux qui n'ont qu'elle. */
  const GROUPS = [
    { id: 'sexe', name: trad('Sexe'), opts: () => [['f', trad('Femmes')], ['m', trad('Hommes')]] },
    { id: 'discipline', name: 'Discipline', opts: () => [['route', trad('Route')], ['vitesse', trad('Piste : sprint, keirin')], ['endurance', trad('Piste : endurance')]] },
    { id: 'categorie', name: trad('Catégorie'), opts: () => PYR.riderRadar.DIVISIONS.map((d) => [d.id, division(d)]) },
    { id: 'profil', name: trad('Profil'), opts: () => [['grimpeur', trad('Grimpeur')], ['puncheur', 'Puncheur'], ['sprinteur', trad('Sprinteur')], ['rouleur', 'Rouleur'], ['classiques', trad('Classiques')], ['etapes', trad('Courses par étapes')]] },
  ];
  const POWERS = ['wkg', 'ftp', 'p5', 'p1', 'p300'], SPANS = ['poids', 'age'];
  const PROFILE = { climber: 'grimpeur', puncher: 'puncheur', sprinter: 'sprinteur', tt: 'rouleur', domestique: 'rouleur', classic: 'classiques', stage: 'etapes', vitesse: 'sprinteur', finisseur: trad('sprinteur rouleur'), endurance: 'rouleur',
    climb: 'grimpeur', punch: 'puncheur', sprint: 'sprinteur', flat: 'rouleur' };

  const blank = () => ({ off: { sexe: [], discipline: [], categorie: [], profil: [] }, min: {}, max: {} });
  const clear = (F) => Object.assign(F, blank());
  const active = (F) => Object.values(F.off).filter((l) => l.length).length + Object.keys(F.min).length + Object.keys(F.max).length;

  /** Dans quelles cases du groupe ce coureur se range. */
  const boxesOf = {
    sexe: (f) => [f.rider.sex === 'f' ? 'f' : 'm'],
    discipline: (f) => (!f.road && !f.track ? ['route', 'vitesse', 'endurance'] : [f.road && 'route', f.track && PYR.pistards.familyOf(f.track.pro.type)].filter(Boolean)),
    categorie: (f) => { const s = scoresOf(f); return s ? [s.division.id] : []; },
    profil: (f) => { const s = !f.road && !f.track && scoresOf(f); return (s ? [s.best[0]] : [f.road, f.track].filter(Boolean).map((x) => x.pro.type)).flatMap((t) => (PROFILE[t] || '').split(' ')); },
  };
  function match(f, F) {
    for (const g of GROUPS) { const off = F.off[g.id]; if (off.length && !boxesOf[g.id](f).some((x) => !off.includes(x))) return false; }
    const o = { fiche: f };
    for (const id of Object.keys(F.min)) { const v = read(crit(id), o); if (v === null || v < F.min[id]) return false; }
    for (const id of Object.keys(F.max)) { const v = read(crit(id), o); if (v === null || v > F.max[id]) return false; }
    return true;
  }
  /** Les bouts d'un curseur : du plus faible au plus fort des coureurs proposés, au pas près. */
  function bounds(c, rows) {
    if (c.note) return [0, 100];
    const l = rows.map((o) => read(c, o)).filter((v) => v !== null), at = (v, f) => Number((f(Number((v / c.step).toFixed(6))) * c.step).toFixed(c.dec || 0));
    return l.length ? [at(Math.min(...l), Math.floor), at(Math.max(...l), Math.ceil)] : [0, 0];
  }

  /* ---------- tri ---------- */

  /** Trie les lignes list selon tri ([{ by, up }, …] : le deuxième critère départage le premier). Une valeur inconnue passe à la fin dans les deux sens ; sur le niveau, qu'ils
   *  n'ont pas, les coureurs de la bibliothèque restent devant. Les égalités gardent l'ordre reçu, et ce qui n'est pas un coureur reste au bout. */
  function sort(list, tri) {
    const keys = tri.map((t) => Object.assign({}, crit(t.by), { up: !!t.up })).filter((k) => k.of);
    const rows = list.filter((o) => o.fiche).map((o) => ({ o, v: keys.map((k) => k.of(o)) }));
    rows.sort((a, b) => {
      for (let i = 0; i < keys.length; i++) {
        const x = a.v[i], y = b.v[i], none = (x === null) - (y === null);
        if (none) return keys[i].id === 'niveau' ? -none : none;
        const d = x === null ? 0 : typeof x === 'string' ? x.localeCompare(y, trad.langue) : x - y;
        if (d) return keys[i].up ? d : -d;
      }
      return 0;
    });
    return rows.map((r) => r.o).concat(list.filter((o) => !o.fiche));
  }

  /** Un critère de tri (tri[i]) et sa flèche ; le premier est dans la barre, celui qui départage dans la page des filtres. */
  function pill(tri, i, change) {
    const { h } = PYR.dom, t = tri[i];
    const way = h('button', { type: 'button', onclick: () => { t.up = !t.up; show(); change(); } });
    const pick = h('select', { 'aria-label': i ? trad('À égalité, trier ensuite par') : trad('Trier par'), 'data-tri': i, onchange: () => { t.by = pick.value; t.up = !!(crit(t.by) || {}).up; show(); change(); } });
    const put = (to, l) => to.append(...l.map((x) => h('option', { value: x.id }, x.name)));
    if (i) put(pick, [{ id: '', name: trad('Rien') }]);
    put(pick, SORTS.filter((x) => !x.note));
    const g = h('optgroup', { label: trad('Note en') }); put(g, SORTS.filter((x) => x.note)); pick.append(g);
    const box = h('span', { class: 'filtre tri' }, i ? null : trad('Tri'), pick, way);
    function show() {
      pick.value = t.by; way.disabled = !t.by; way.textContent = t.up ? '↑' : '↓';
      way.title = t.up ? trad('Croissant') : trad('Décroissant'); way.setAttribute('aria-label', trad`Ordre ${t.up ? 'croissant' : trad('décroissant')}, à inverser`);
      box.classList.toggle('mis', i ? !!t.by : t.by !== 'niveau' || t.up);
    }
    show();
    return box;
  }

  /* ---------- la page ---------- */

  let shown = null;
  const opened = () => !!(shown && shown.open);

  /** Ouvre une page (dialog) par-dessus l'écran ; done : à appeler quand elle se ferme. */
  function show(box, done) {
    shown = box;
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); shown = null; done(); });
    document.body.append(box);
    box.showModal();
  }
  /** Une page à lire : son titre, son contenu, un bouton pour la fermer. Renvoie la page. */
  function sheet(title, content, done) {
    if (opened()) return;
    const { h } = PYR.dom, end = h('button', { type: 'button', class: 'voir', onclick: () => box.close() }, trad('Fermer'));
    const box = h('dialog', { class: 'page-filtres lecture', 'aria-labelledby': 'titre-lecture' }, h('header', null, h('h2', { id: 'titre-lecture' }, title)), h('div', { class: 'corps', tabindex: '0' }, content), h('footer', null, end));
    show(box, done);
    end.focus({ preventScroll: true });
    return box;
  }

  /** Ouvre la page des filtres. F, tri : l'état, changé sur place ; rows : toutes les lignes de coureurs ; done : à appeler quand elle se ferme. */
  function page({ F, tri, rows, done }) {
    if (opened()) return;
    const { h, clear: empty } = PYR.dom, body = h('div', { class: 'corps' }), see = h('button', { type: 'button', class: 'voir', onclick: () => box.close() }), wipe = h('button', { type: 'button', class: 'filtre', onclick: () => { clear(F); tri[1].by = ''; paint(); see.focus(); } }, trad('Tout effacer'));
    const box = h('dialog', { class: 'page-filtres', 'aria-labelledby': 'titre-filtres' }, h('header', null, h('h2', { id: 'titre-filtres' }, trad('Filtres')), wipe), body, h('footer', null, see));
    const count = () => {
      const n = rows.filter((o) => match(o.fiche, F)).length;
      see.textContent = n ? trad`Voir ${n} athlète${n > 1 ? 's' : ''}` : trad('Aucun athlète : desserre un filtre'); see.classList.toggle('vide', !n);
      wipe.disabled = !active(F) && !tri[1].by;
    };

    function checks(g) {
      const opts = g.opts(), off = F.off[g.id], all = h('button', { type: 'button', class: 'tout', onclick: () => { const on = off.length > 0; off.length = 0; if (!on) off.push(...opts.map(([v]) => v)); show(); count(); } });
      const marks = opts.map(([v, name]) => { const c = h('input', { type: 'checkbox', 'data-v': v, onchange: () => { const i = off.indexOf(v); if (c.checked && i >= 0) off.splice(i, 1); else if (!c.checked && i < 0) off.push(v); show(); count(); } }); return h('label', null, c, name); });
      function show() { for (const m of marks) { const c = m.firstChild; c.checked = !off.includes(c.dataset.v); } all.textContent = off.length ? trad('Tout cocher') : trad('Tout décocher'); }
      show();
      return h('fieldset', { 'data-g': g.id }, h('legend', null, g.name), opts.length > 2 ? all : null, h('div', { class: 'cases' }, marks));
    }
    /** Un critère et son curseur, ou ses deux (au moins, au plus) ; au bout de sa course, un curseur ne filtre plus rien. */
    function slider(id, two) {
      const c = crit(id), [lo, hi] = bounds(c, rows), out = h('output'), ends = two ? ['min', 'max'] : ['min'];
      const at = (k) => (F[k][id] === undefined ? (k === 'min' ? lo : hi) : F[k][id]);
      const put = (k, v) => { if (v === (k === 'min' ? lo : hi)) delete F[k][id]; else F[k][id] = v; };
      const bars = ends.map((k) => h('input', { type: 'range', min: lo, max: hi, step: c.step, value: at(k), 'data-s': id + '-' + k, 'aria-label': `${c.name}, ${k === 'min' ? trad('au moins') : trad('au plus')}`, oninput: (e) => {
        const v = Number(e.target.value); put(k, v);
        if (two && k === 'min' && v > at('max')) put('max', v); else if (two && k === 'max' && v < at('min')) put('min', v);
        show(); count();
      } }));
      function show() {
        bars.forEach((b, i) => { b.value = at(ends[i]); b.setAttribute('aria-valuetext', say(c, at(ends[i]))); });
        const a = F.min[id] !== undefined, z = F.max[id] !== undefined;
        out.textContent = a && z ? trad`${U.fmt(at('min'), c.dec || 0)} à ${say(c, at('max'))}` : a ? trad`${say(c, at('min'))} ou plus` : z ? trad`${say(c, at('max'))} ou moins` : trad('Tous'); row.classList.toggle('mis', a || z);
      }
      const row = h('div', { class: 'seuil' }, h('span', null, c.name), out, bars);
      show();
      return row;
    }
    function paint() {
      empty(body);
      body.append(h('div', null, GROUPS.map(checks)),
        h('div', null, h('fieldset', null, h('legend', null, trad('Notes minimales')), h('p', null, trad('Celles de la toile, sur 100, par rapport à la catégorie de l’athlète.')), SORTS.filter((x) => x.note).map((x) => slider(x.id)))),
        h('div', null, h('fieldset', null, h('legend', null, trad('Puissances minimales')), POWERS.map((id) => slider(id))), h('fieldset', null, h('legend', null, trad('Gabarit et âge')), SPANS.map((id) => slider(id, true))),
          h('fieldset', null, h('legend', null, trad('À égalité, trier ensuite par')), pill(tri, 1, count))));
      count();
    }
    paint();
    show(box, done);
    body.querySelector('input').focus({ preventScroll: true });      // sinon le navigateur prend toute la page défilante, et l'entoure
  }

  /** Manette dans la page : haut et bas passent d'un réglage à l'autre, gauche et droite règlent un curseur, A coche ou valide (press), B ferme. */
  function pad(key, press) {
    const l = Array.from(shown.querySelectorAll('button, input, select')).filter((x) => !x.disabled), act = document.activeElement, i = l.indexOf(act);
    if (key === 'B') { shown.close(); return; }
    if (key === 'A') { press(act); return; }
    if (shown.classList.contains('lecture')) { if (key === 'up' || key === 'down') shown.querySelector('.corps').scrollBy({ top: key === 'up' ? -120 : 120 }); return; }
    if ((key === 'left' || key === 'right') && act && act.type === 'range') { if (key === 'left') act.stepDown(); else act.stepUp(); act.dispatchEvent(new Event('input')); return; }
    const n = l[U.clamp(i + (key === 'up' || key === 'left' ? -1 : 1), 0, l.length - 1)]; n.focus(); n.scrollIntoView({ block: 'nearest' });
  }

  PYR.filtres = { GROUPS, SORTS, POWERS, SPANS, blank, clear, active, match, bounds, sort, pill, page, sheet, opened, pad, scoresOf, division, crit, read, say };
})(globalThis.PYR = globalThis.PYR || {});
