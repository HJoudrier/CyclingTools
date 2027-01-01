/* author : Hugo Joudrier-Faure */
/* PaceYourRide — affichage des classements annexes (mode jeu, défis, course en direct) :
 * maillots, pastilles des points de passage, tableau des passages, classements par points et de la montagne. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, Cl = PYR.classif;
  const { h } = D;

  const JERSEYS = {
    yellow: trad('Maillot jaune : en tête de la course'),
    green: trad('Maillot vert : premier du classement par points'),
    kom: trad('Maillot à pois : meilleur grimpeur'),
  };

  const ordinal = (r) => r + trad.rang(r, false, true);
  const pts = (n) => `${n} pt${n > 1 ? 's' : ''}`;
  const euros = (n) => `${U.fmt(n, 0)}\u00a0€`;
  /** Ce que rapporte un passage : « 20 pts, 1 500 € » ('' s'il ne rapporte rien ; une prime inconnue n'est pas dite). */
  const reward = (p) => [p.pts ? pts(p.pts) : '', p.eur ? euros(p.eur) : ''].filter(Boolean).join(', ');
  /** Écart de passage : au dixième sous 10 s, puis en minutes. */
  const gapText = (g) => (g < 0.05 ? '' : g < 10 ? `+${U.fmt(g, 1)} s` : U.fmtDelta(g));

  /** Pastille de maillot. */
  function jersey(kind) {
    return h('span', { class: 'jersey ' + kind, title: JERSEYS[kind], role: 'img', 'aria-label': JERSEYS[kind] });
  }

  /** Pastille d'un point de passage : S (sprint), 4…1 ou HC (côte), A (arrivée). */
  function cpBadge(cp) {
    const text = cp.hors ? '€' : cp.type === 'sprint' ? 'S' : cp.type === 'kom' ? (cp.cat === 'hc' ? 'HC' : cp.cat) : 'A';
    return h('span', { class: 'cp-badge ' + cp.type + (cp.hors ? ' hors' : ''), 'aria-hidden': 'true' }, text);
  }

  /** Maillots portés : id → ['yellow', 'green', 'kom'] (le jaune au premier du général, si demandé). */
  function holders(sd, withYellow) {
    const m = new Map();
    const add = (id, k) => { if (!m.has(id)) m.set(id, []); m.get(id).push(k); };
    if (withYellow && sd.general.length) add(sd.general[0].id, 'yellow');
    if (sd.points.length) add(sd.points[0].id, 'green');
    if (sd.kom.length) add(sd.kom[0].id, 'kom');
    return m;
  }

  /** Pastilles des maillots d'un coureur. */
  function jerseysOf(map, id) { return (map.get(id) || []).map(jersey); }

  /** Leaders des classements par points et de la montagne, et ta place. name(id) → nom. */
  function leaders(cps, sd, name, meId) {
    const part = (list, kind, label, say = (x) => pts(x.pts)) => {
      const lead = list[0], me = list.find((x) => x.id === meId);
      return h('div', { class: 'classif-lead' }, kind ? jersey(kind) : null, h('span', null, trad`${label} : `),
        lead ? h('strong', null, `${name(lead.id)}, ${say(lead)}`) : h('span', { class: 'muted' }, trad('personne pour l\'instant')),
        me && me !== lead ? h('span', { class: 'muted' }, trad` · toi ${ordinal(me.rank)}, ${say(me)}`) : null);
    };
    return h('div', { class: 'classif-leads' },
      part(sd.points, 'green', 'Points'),
      cps.some((c) => c.type === 'kom') ? part(sd.kom, 'kom', trad('Montagne')) : null,
      Cl.hasPurse(cps) ? part(sd.gains, null, trad('Primes'), (x) => euros(x.eur)) : null);
  }

  /** Sous le nom court d'un point : son vrai nom, et si sa position est estimée. */
  function sub(cp) {
    const t = [cp.hors || cp.type === 'finish' ? '' : cp.name, cp.est ? trad('position estimée') : ''].filter(Boolean).join(', ');
    return t ? h('small', { class: 'cp-sub' }, t) : null;
  }

  /**
   * Points de passage d'un parcours, avant la course : où ils sont, ce qu'ils rapportent aux premiers (points et primes de la vraie course).
   * Une prime inconnue n'est pas affichée ; une position estimée est signalée.
   */
  function sheet(cps) {
    const paid = Cl.hasPurse(cps), first = (l, unit) => l.slice(0, 3).map((x) => U.fmt(x, 0)).join(' / ') + (l.length > 3 ? '…' : '') + '\u00a0' + unit;
    const tb = h('tbody', null, ...cps.map((cp) => h('tr', { title: Cl.longLabel(cp, cps) },
      h('td', null, cpBadge(cp), ' ', cp.type === 'finish' ? trad('Arrivée') : cp.name || Cl.shortLabel(cp, cps),
        h('small', { class: 'cp-sub' }, [cp.type === 'kom' ? `${Cl.catOf(cp.cat).name}, ${Cl.climbText(cp)}` : cp.hors ? trad('sprint à part') : cp.type === 'sprint' ? trad('sprint intermédiaire') : '', cp.est ? trad('position estimée') : ''].filter(Boolean).join(', '))),
      h('td', null, U.fmt(cp.s / 1000, 1)),
      h('td', null, cp.hors ? trad('sans points') : first(Cl.scale(cp), 'pts'), paid ? h('small', { class: 'cp-sub' }, cp.eur ? first(cp.eur, '€') : '–') : null))));
    return h('div', { class: 'table-wrap' }, h('table', { class: 'simple num classif-table cp-sheet' },
      h('thead', null, h('tr', null, ...[trad('Sprints et côtes'), 'km', paid ? trad('Points et primes') : 'Points'].map((x) => h('th', null, x)))), tb));
  }

  /**
   * Tableau des passages : pour chaque point, le premier passé puis ton rang, ton écart et tes points
   * (ou, sans « toi », le deuxième et son écart).
   */
  function passages(cps, sd, name, meId) {
    const withMe = meId !== undefined && meId !== null;
    const tb = h('tbody'), won = (p) => (p && reward(p) ? h('small', { class: 'cp-sub' }, reward(p)) : null);
    cps.forEach((cp, k) => {
      const ps = sd.passages[k], first = ps[0];
      const other = withMe ? ps.find((p) => p.id === meId) : ps[1];
      const cell = other ? [withMe ? ordinal(other.rank) : name(other.id), gapText(other.gap)].filter(Boolean).join(' · ') : '–';
      tb.appendChild(h('tr', { title: Cl.longLabel(cp, cps) + (cp.type === 'kom' ? trad(' : ') + Cl.climbText(cp) : '') },
        h('td', null, cpBadge(cp), ' ', Cl.shortLabel(cp, cps), sub(cp)),
        h('td', null, U.fmt(cp.s / 1000, 1)),
        h('td', null, first ? name(first.id) : '–', won(first)),
        h('td', null, cell, withMe ? won(other) : null)));
    });
    return h('div', { class: 'table-wrap' }, h('table', { class: 'simple num classif-table' },
      h('thead', null, h('tr', null, ...['Point', 'km', trad('En tête'), withMe ? trad('Toi') : ordinal(2)].map((x) => h('th', null, x)))), tb));
  }

  /** Classement complet (points ou montagne ; kind 'eur' : les primes gagnées, sans maillot). */
  function table(list, name, meId, kind) {
    const paid = kind === 'eur';
    if (!list.length) return h('p', { class: 'hint' }, paid ? trad('Aucune prime gagnée.') : trad('Aucun point marqué.'));
    const tb = h('tbody');
    for (const x of list) {
      tb.appendChild(h('tr', { class: x.id === meId ? 'me' : '' },
        h('td', null, String(x.rank)),
        h('td', null, x.rank === 1 && !paid ? jersey(kind) : null, name(x.id), x.id === meId ? trad(' (toi)') : ''),
        h('td', null, paid ? euros(x.eur) : String(x.pts))));
    }
    return scrollable(h('div', { class: 'table-wrap' }, h('table', { class: 'simple num leaderboard' },
      h('thead', null, h('tr', null, ...['#', trad('Cycliste'), paid ? trad('Primes') : 'Points'].map((x) => h('th', null, x)))), tb)), list.length);
  }

  /** Longue liste (gros peloton) : le tableau défile dans son cadre ; la ligne « toi » est amenée en vue. */
  function scrollable(wrap, rows) {
    if (rows <= 12) return wrap;
    wrap.classList.add('scroll');
    requestAnimationFrame(() => {
      const me = wrap.querySelector('tr.me');
      if (me && me.offsetTop > wrap.clientHeight - 40) wrap.scrollTop = me.offsetTop - wrap.clientHeight / 2;
    });
    return wrap;
  }

  /**
   * Bloc complet : leaders, passages et, si demandé, les classements détaillés.
   * opts : {name(id), meId (facultatif), full}
   */
  function block(cps, sd, opts) {
    const wrap = h('div', { class: 'classif' });
    wrap.appendChild(leaders(cps, sd, opts.name, opts.meId));
    wrap.appendChild(passages(cps, sd, opts.name, opts.meId));
    if (opts.full) {
      wrap.appendChild(h('h4', null, jersey('green'), trad(' Classement par points')));
      wrap.appendChild(table(sd.points, opts.name, opts.meId, 'green'));
      if (cps.some((c) => c.type === 'kom')) {
        wrap.appendChild(h('h4', null, jersey('kom'), trad(' Grand prix de la montagne')));
        wrap.appendChild(table(sd.kom, opts.name, opts.meId, 'kom'));
      }
      if (Cl.hasPurse(cps)) {
        wrap.appendChild(h('h4', null, trad('Primes gagnées')));
        wrap.appendChild(table(sd.gains, opts.name, opts.meId, 'eur'));
      }
    }
    return wrap;
  }

  /** Points de passage réellement placés sur le parcours : « 1 sprint, 2 côtes » ('' s'il n'y en a pas). */
  function cpsText(cps) {
    if (!cps) return '';
    const ns = cps.filter((c) => c.type === 'sprint').length, nk = cps.filter((c) => c.type === 'kom').length;
    return [ns && `${ns} sprint${ns > 1 ? 's' : ''}`, nk && trad`${nk} côte${nk > 1 ? 's' : ''}`].filter(Boolean).join(', ');
  }

  PYR.classifView = { scrollable, ordinal, pts, euros, reward, gapText, jersey, cpBadge, holders, jerseysOf, leaders, passages, sheet, table, block, cpsText };
})(globalThis.PYR = globalThis.PYR || {});
