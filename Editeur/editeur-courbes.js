/* author : Hugo Joudrier-Faure */
/* Wattlas, éditeur — les courbes d'un athlète : puissance record selon la durée ; glucides et lipides, fibres musculaires et cœur selon la puissance.
 *   const K = PYR.editeurCourbes;
 *   K.LIST : [{ id, view (famille d'editeur-valeurs.js), title }] ;  K.data(id, rider) → ce qui se trace, sans DOM (tests/editeur-courbes.test.js) ;
 *   K.chart(id) → { el, show(rider) } : la courbe à la taille de sa place. Le doigt, la souris ou les flèches lisent les valeurs ; « Voir les chiffres » les donne en tableau.
 * Tout vient des modèles du jeu : physio.js (courbe record) et metabo.js (substrateCurve, athlète frais à 20 °C). */
(function (PYR) {
  'use strict';

  const U = PYR.util, A = PYR.editeurValeurs, M = PYR.metabo, fmt = U.fmt;
  const E_FAT = 39.4, E_CHO = 16.5;                                    // kJ/g (metabo.js)
  // vérifiées sur le fond #181428, daltonismes compris, dans cet ordre
  const BLUE = '#338ced', ORANGE = '#e76624', GREEN = '#00a888', YELLOW = '#d28e05', PINK = '#e24d8b';
  const LIST = [
    { id: 'records', view: 'puissance', title: trad('Puissance record selon la durée') },
    { id: 'fibres', view: 'coeur', title: trad('Muscles au travail selon la puissance') },
    { id: 'coeur', view: 'coeur', title: trad('Fréquence cardiaque selon la puissance') },
    { id: 'energie', view: 'digestion', title: trad('Glucides et lipides brûlés selon la puissance') },
  ];

  /** Graduations rondes de 0 à max, au plus n intervalles ; la dernière est au-dessus de max. */
  function ticks(max, n) {
    const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw - 1e-9), out = [];
    for (let v = 0; v < max + step - 1e-9; v += step) out.push(Math.round(v * 100) / 100);
    return out;
  }
  const zoneName = (P, ftp) => { const t = PYR.physio.ZONES[PYR.physio.zoneIndex(P, ftp)].label; return t === t.toUpperCase() ? t : t.toLowerCase(); };          // « tempo », mais « PMA »

  function records(rider) {
    const a = PYR.physio.buildAthlete(rider), w = Number(rider.weight) || 72, l = A.records(rider), top = Math.max(a.mmp(1), ...l.map((x) => x.v)), pts = [];
    for (let i = 0, n = 90; i <= n; i++) { const d = Math.pow(18000, i / n); pts.push([d, a.mmp(d)]); }
    return {
      x: { min: 1, max: 18000, log: true, ticks: [[1, '1 s'], [5, '5 s'], [15, '15 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min'], [3600, '1 h'], [18000, '5 h']], name: trad('Durée') }, y: { unit: 'W', max: top },
      series: [{ name: trad('Puissance record'), color: ORANGE, pts, wash: true }], dots: PYR.forge.modelled(rider) ? [] : l.filter((x) => x.given).map((x) => [x.d, a.mmp(x.d)]), marks: [], levels: [{ y: a.cp, label: trad`Puissance critique ${fmt(a.cp)} W`, under: true }],
      stops: l.map((x) => x.d), at: (d) => { const x = l.find((y) => y.d === d); return { head: x.name, rows: [[`${fmt(x.v)} W`, x.given ? 'record' : trad('estimée'), ORANGE], [`${fmt(x.v / w, 1)} W/kg`, trad('par kilo')]] }; },
      say: PYR.forge.modelled(rider) || !l.some((x) => x.given) ? trad('Les efforts courts occupent plus de place que les longs, pour bien les voir.') : trad('Les points sont ses records ; entre eux, la courbe est estimée.'),
      table: { head: [trad('Durée'), trad('Puissance (W)'), 'W/kg'], rows: l.map((x) => [x.name, fmt(x.v), fmt(x.v / w, 1)]) },
    };
  }

  /** Ce qui est commun aux courbes selon la puissance : de 0 à top watts, lues de 5 en 5. */
  function byPower(rider, top) {
    const a = PYR.physio.buildAthlete(rider), c = M.card(rider, a), max = Math.max(50, top(c)), read = (P) => M.substrateCurve(c, [P])[0], n = 80;
    const q = M.substrateCurve(c, Array.from({ length: n + 1 }, (_, i) => max * i / n)), stops = [], line = (f) => q.map((x) => [x.P, f(x)]);
    for (let P = 0; P <= max + 1e-9; P += 5) stops.push(P);
    const step = max > 320 ? 50 : 25, rows = []; for (let P = step; P <= max; P += step) rows.push(P);
    const xs = ticks(max, 6).filter((v) => v <= max);
    return { a, c, q, line, read, rows, base: { x: { min: 0, max, ticks: xs.map((v, i) => [v, i === xs.length - 1 ? `${fmt(v)} W` : fmt(v)]), name: trad('Puissance') }, stops, dots: [], levels: [], marks: [{ x: c.CP1, label: trad('SV1'), full: trad`Premier seuil ${fmt(c.CP1)} W` }, { x: c.CP2, label: trad('PC'), full: trad`Puissance critique ${fmt(c.CP2)} W` }].filter((m) => m.x < max * 0.995) } };
  }
  const wide = (c) => Math.ceil(c.CP2 * 1.25 / 10) * 10;
  const fatShare = (q) => 100 * q.fat * E_FAT / Math.max(1e-9, q.fat * E_FAT + q.cho * E_CHO), burnt = (q) => (q.fat * E_FAT + q.cho * E_CHO) / 4.184;          // % de l'énergie ; kcal/h

  function energie(rider) {
    const { a, c, q, line, read, rows, base } = byPower(rider, wide), caps = PYR.fuel.caps(rider.gut).mix, best = q.reduce((b, x) => (x.fat > b.fat ? x : b)), cross = q.find((x) => x.P > 0 && fatShare(x) <= 50);
    return Object.assign(base, {
      y: { unit: 'g/h', max: Math.max(caps, ...q.map((x) => x.cho)) },
      series: [{ name: trad('Glucides'), color: ORANGE, pts: line((x) => x.cho) }, { name: trad('Lipides'), color: BLUE, pts: line((x) => x.fat) }], dots: [[best.P, best.fat, BLUE]], levels: [{ y: caps, label: trad`Absorbés au plus ${fmt(caps)} g/h` }],
      best: best.P, cross: cross ? cross.P : null,
      at: (P) => { const x = read(P); return { head: `${fmt(P)} W, ${zoneName(P, a.ftp)}`, rows: [[`${fmt(x.cho)} g/h`, trad('glucides'), ORANGE], [`${fmt(x.fat)} g/h`, 'lipides', BLUE], [trad`${fmt(fatShare(x))} %`, trad('de l’énergie vient des lipides')], [`${fmt(burnt(x))} kcal/h`, trad('dépensées')]] }; },
      say: trad`Il brûle le plus de lipides vers ${fmt(best.P)} W (${fmt(best.fat)} g/h).${cross && cross.P > c.CP2 * 0.1 ? trad` Au-delà de ${fmt(cross.P)} W, l’énergie vient surtout des glucides.` : ''} Au-dessus du trait pointillé, il en brûle plus qu’il ne peut en absorber : ses réserves baissent.`,
      table: { head: [trad('Puissance'), trad('Glucides (g/h)'), trad('Lipides (g/h)'), trad('Part des lipides'), trad('Dépense (kcal/h)')], rows: rows.map((P) => { const x = read(P); return [`${fmt(P)} W`, fmt(x.cho), fmt(x.fat), trad`${fmt(fatShare(x))} %`, fmt(burnt(x))]; }) },
    });
  }

  function fibres(rider) {
    const { line, read, rows, base, a } = byPower(rider, wide), PARTS = [[trad('Fibres lentes'), BLUE, (x) => x.pI], [trad('Fibres rapides'), ORANGE, (x) => x.pIIa], [trad('Fibres très rapides'), GREEN, (x) => x.pIIx], [trad('Réserve W′'), YELLOW, (x) => Math.max(0, x.P - x.pI - x.pIIa - x.pIIx)]];
    const sum = (n) => (x) => PARTS.slice(0, n).reduce((s, p) => s + p[2](x), 0), pct = (v, P) => (P ? trad`${fmt(v)} W (${fmt(100 * v / P)} %)` : '0 W');
    return Object.assign(base, {
      y: { unit: 'W', max: base.x.max }, stacked: true, series: PARTS.map(([name, color], i) => ({ name, color, pts: line(sum(i + 1)), base: line(sum(i)).map((p) => p[1]) })),
      at: (P) => { const x = read(P); return { head: `${fmt(P)} W, ${zoneName(P, a.ftp)}`, rows: PARTS.map(([name, color, f]) => [pct(f(x), P), name.toLowerCase().replace('w′', 'W′'), color]) }; },
      say: trad('Ce que chaque type de fibres fournit. Au-dessus de la puissance critique (PC), le reste est pris sur la réserve.'),
      table: { head: [trad('Puissance'), trad('Lentes (W)'), trad('Rapides (W)'), trad('Très rapides (W)'), trad('Réserve (W)')], rows: rows.map((P) => { const x = read(P); return [`${fmt(P)} W`, ...PARTS.map((p) => fmt(p[2](x)))]; }) },
    });
  }

  function coeur(rider) {
    const { c, line, read, rows, base, a } = byPower(rider, (k) => k.CP2);
    return Object.assign(base, {
      y: { unit: 'bpm', max: c.HRmax }, series: [{ name: trad('Fréquence cardiaque'), color: PINK, pts: line((x) => x.HR) }], levels: [{ y: c.HRmax, label: trad`Maximale ${fmt(c.HRmax)} bpm` }],
      at: (P) => { const x = read(P); return { head: `${fmt(P)} W, ${zoneName(P, a.ftp)}`, rows: [[`${fmt(x.HR)} bpm`, trad('cœur'), PINK], [`${fmt(x.VO2, 1)} L/min`, trad('oxygène consommé')], [trad`${fmt(100 * x.GE, 1)} %`, trad('de rendement')]] }; },
      say: trad('À allure stable, frais, jusqu’à la puissance critique. Au-dessus, le cœur monte vers son maximum.'),
      table: { head: [trad('Puissance'), trad('Cœur (bpm)'), trad('Oxygène (L/min)'), trad('Rendement')], rows: rows.map((P) => { const x = read(P); return [`${fmt(P)} W`, fmt(x.HR), fmt(x.VO2, 1), trad`${fmt(100 * x.GE, 1)} %`]; }) },
    });
  }

  const MAKE = { records, fibres, coeur, energie };
  const data = (id, rider) => MAKE[id](rider);

  /* ---------- le dessin ---------- */

  function chart(id) {
    const D = PYR.dom, { h, svg } = D, about = LIST.find((x) => x.id === id), plot = h('div', { class: 'trace' }), tip = h('div', { class: 'lecture eteint' }), say = h('p'), foot = h('div', { class: 'dit' }, say), legend = h('ul', { class: 'legende' });
    const table = h('table'), more = h('details', { ontoggle: () => { if (more.open) fill(); } }, h('summary', null, trad('Voir les chiffres')), h('div', { class: 'tableau' }, table));
    const el = h('figure', { class: 'courbe', 'data-courbe': id }, h('figcaption', null, about.title), legend, plot, foot, more);
    let S = null, W = 0, H = 0, at = null, cursor = null, X = null, Y = null, box = null;
    const watch = new ResizeObserver(() => { if (S && plot.clientWidth && (plot.clientWidth !== W || plot.clientHeight !== H)) draw(); });
    watch.observe(plot);

    function draw() {
      W = plot.clientWidth; H = plot.clientHeight; if (!W || !H) return;
      const under = W < 440 && H > 190; el.classList.toggle('dessous-lu', under);          // petite courbe : la lecture se fait dessous, elle cacherait le tracé
      const ys = ticks(S.y.max, H < 190 ? 3 : 4), top = ys[ys.length - 1], L = 46, R = 12, T = 20, B = 26, x = S.x;
      X = (v) => L + (W - L - R) * (x.log ? Math.log(v / x.min) / Math.log(x.max / x.min) : (v - x.min) / (x.max - x.min)); Y = (v) => T + (H - T - B) * (1 - v / top); box = { L, R, T, B };
      const path = (pts, back) => 'M' + pts.map(([a, b]) => `${X(a).toFixed(1)} ${Y(b).toFixed(1)}`).join('L') + (back ? 'L' + back.map(([a, b]) => `${X(a).toFixed(1)} ${Y(b).toFixed(1)}`).reverse().join('L') + 'Z' : '');
      const g = svg('svg', { width: W, height: H, tabindex: 0, role: 'img', 'aria-label': trad`${about.title}. ${S.say} Flèches gauche et droite pour lire les valeurs.` });
      const text = (a, b, t, cls, anchor) => { const e = svg('text', { x: a, y: b, class: cls, 'text-anchor': anchor || 'start' }); e.textContent = t; g.append(e); return e; };
      ys.forEach((v, i) => { g.append(svg('path', { class: 'grille', d: `M${L} ${Math.round(Y(v)) + 0.5}H${W - R}` })); text(L - 7, Y(v) + 4, fmt(v), 'gradue', 'end'); if (i === ys.length - 1) text(L - 7, Y(v) - 9, S.y.unit, 'gradue', 'end'); });
      let end = -1e9; const last = x.ticks.length - 1, wide = (t) => t.length * 7.4;
      const right = X(x.ticks[last][0]) + (X(x.ticks[last][0]) > W - 24 ? 0 : wide(x.ticks[last][1]) / 2) - wide(x.ticks[last][1]);
      x.ticks.forEach(([v, t], i) => { const p = X(v), a = i === last && p > W - 24 ? 'end' : 'middle', from = a === 'end' ? p - wide(t) : p - wide(t) / 2; if (i !== last && (from < end + 8 || p + wide(t) / 2 > right - 8)) return; end = from + wide(t); text(p, H - 7, t, 'gradue', a); });
      for (const s of S.series) {
        if (S.stacked) g.append(svg('path', { class: 'aire', fill: s.color, d: path(s.pts, s.pts.map(([a], i) => [a, s.base[i]])) }));
        else { if (s.wash) g.append(svg('path', { fill: s.color, opacity: 0.12, d: path(s.pts, s.pts.map(([a]) => [a, 0])) })); }
      }
      for (const m of S.marks) { const p = Math.round(X(m.x)) + 0.5; g.append(svg('path', { class: 'repere', d: `M${p} ${T}V${H - B}` })); text(p, T - 6, m.label, 'nom', 'middle'); }
      for (const l of S.levels) g.append(svg('path', { class: 'repere', d: `M${L} ${Math.round(Y(l.y)) + 0.5}H${W - R}` }));
      if (!S.stacked) for (const s of S.series) g.append(svg('path', { class: 'ligne-courbe', stroke: s.color, d: path(s.pts) }));
      for (const l of S.levels) text(L + 6, Y(l.y) + (l.under || Y(l.y) < T + 20 ? 16 : -6), l.label, 'nom');
      for (const [a, b, c] of S.dots) g.append(svg('circle', { cx: X(a), cy: Y(b), r: 4.5, fill: c || S.series[0].color, class: 'point' }));
      cursor = svg('path', { class: 'curseur-courbe' }); g.append(cursor);
      g.addEventListener('pointermove', follow); g.addEventListener('pointerdown', follow); g.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') read(null); }); g.addEventListener('blur', () => read(null));
      g.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = S.stops.length, i = at === null ? (d > 0 ? -1 : n) : S.stops.indexOf(at); read(S.stops[U.clamp(i + d * (n > 40 ? 2 : 1), 0, n - 1)]); });
      const had = plot.contains(document.activeElement); D.clear(plot).append(g); (under ? foot : plot).append(tip); if (had) g.focus({ preventScroll: true });
      if (at === null) { tell(S.stops[S.stops.length >> 1]); read(null); }          // la place de la lecture est gardée d'avance
      else read(S.stops.reduce((b, v) => (Math.abs(v - at) < Math.abs(b - at) ? v : b)));
    }
    function follow(e) { const px = e.clientX - plot.getBoundingClientRect().left; read(S.stops.reduce((b, v) => (Math.abs(X(v) - px) < Math.abs(X(b) - px) ? v : b))); }
    function read(v) {
      at = v; tip.classList.toggle('eteint', v === null); el.classList.toggle('lue', v !== null); cursor.setAttribute('d', v === null ? 'M0 0' : `M${Math.round(X(v)) + 0.5} ${box.T}V${H - box.B}`); if (v === null) return;
      tell(v);
      const w = tip.offsetWidth, p = X(v); tip.style.left = `${Math.max(0, Math.min(W - w, p + 14 + w > W ? p - w - 14 : p + 14))}px`; tip.style.top = `${box.T + 4}px`;
    }
    function tell(v) {
      const r = S.at(v); D.clear(tip).append(h('strong', null, r.head), ...r.rows.map(([value, name, color]) => h('div', null, h('i', color ? { style: { background: color } } : null), h('b', null, value), ' ' + name)));
    }
    function fill() { D.clear(table).append(h('thead', null, h('tr', null, S.table.head.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', null, S.table.rows.map(([a, ...r]) => h('tr', null, h('th', { scope: 'row' }, a), r.map((t) => h('td', null, t)))))); }
    function show(rider) {
      S = data(id, rider); say.textContent = S.say;
      legend.hidden = S.series.length < 2; D.clear(legend).append(...S.series.map((s) => h('li', null, h('i', { class: S.stacked ? 'carre' : null, style: { background: s.color } }), s.name)), ...(S.marks.length && S.series.length > 1 ? S.marks.map((m) => h('li', null, h('b', null, m.label), ' ' + m.full.toLowerCase().replace(/ w$/, ' W'))) : []));
      if (more.open) fill();
      draw();
    }
    return { el, id, show };
  }

  PYR.editeurCourbes = { LIST, data, ticks, chart };
})(globalThis.PYR = globalThis.PYR || {});
