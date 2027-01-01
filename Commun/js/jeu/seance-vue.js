/* author : Hugo Joudrier-Faure */
/* Wattlas — le dessin d'une séance : une barre par étape, large comme sa durée, haute comme sa puissance, de la couleur de sa zone (seance.js, ZONES). */
(function (PYR) {
  'use strict';

  const Se = PYR.seance, NS = 'http://www.w3.org/2000/svg';
  const el = (n, at) => { const e = document.createElementNS(NS, n); for (const k in at) e.setAttribute(k, at[k]); return e; };

  /** Puissance du haut du dessin : la même pour toutes les séances ordinaires (elles se comparent), plus haute pour les sprints. */
  const topOf = (w) => Math.max(1.25, ...Se.steps(w).map((x) => Math.min(2, Math.max(x.a, x.b)))) * 1.04;

  /** Hauteur de la réserve W′ sur le dessin (part de la hauteur) : pleine juste sous le haut, vide en bas. */
  const wbalY = (f) => Math.min(1, Math.max(0, f)) * 0.94;
  /** Tracé de W′ (seance.js, wbal) : un point toutes les quelques secondes, plus chaque changement d'étape, où sont les creux et les sommets. */
  function wbalPath(w, wb, W, H) {
    const T = Se.duration(w), step = Math.max(1, Math.round(T / 900)), at = new Set([0, wb.until, wb.at]);
    for (let t = 0; t < wb.until; t += step) at.add(t);
    for (const x of Se.steps(w)) if (x.t < wb.until) at.add(x.t);
    return 'M' + [...at].sort((a, b) => a - b).map((t) => `${(t / T * W).toFixed(2)},${(H - wbalY(wb.s[t]) * H).toFixed(2)}`).join('L');
  }

  /** o : { height (unités du dessin), line (trait du seuil), label (texte lu), wbal (réserve W′ à superposer) } ; chaque barre porte data-b (le bloc) et data-i (l'étape). */
  function chart(w, o) {
    o = o || {};
    const T = Se.duration(w), H = o.height || 100, top = topOf(w), W = 1000;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'sv' });
    if (o.label === false) svg.setAttribute('aria-hidden', 'true');
    else { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', o.label || trad`${w.name} : ${w.blocks.map(Se.describe).join(trad(' ; '))}`); }
    const y = (p) => H - Math.min(1, p / top) * H, gap = T > 0 ? Math.min(1.6, W / Math.max(1, Se.steps(w).length) * 0.12) : 0;
    const thin = [];                                   // un sprint de quelques secondes reste visible : largeur minimale, dessiné par-dessus ses voisins
    Se.steps(w).forEach((x, i) => {
      const x0 = x.t / T * W, full = x.s / T * W, hard = !x.free && full < 4 && x.part === 'on', x1 = x0 + (hard ? 4 : Math.max(0.5, full - Math.min(gap, full * 0.3))), zone = Se.zoneOf((x.a + x.b) / 2);
      const e = x.free ? el('rect', { x: x0, y: y(0.6), width: x1 - x0, height: H - y(0.6), fill: '#ffffff', 'fill-opacity': 0.35 })
        : el('polygon', { points: `${x0},${H} ${x0},${y(x.a)} ${x1},${y(x.b)} ${x1},${H}`, fill: zone.color });
      e.dataset.b = x.block; e.dataset.i = i;
      if (hard) thin.push(e); else svg.append(e);
    });
    svg.append(...thin);
    if (o.line) svg.append(el('line', { x1: 0, x2: W, y1: y(1), y2: y(1), stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 1, 'stroke-dasharray': '4 5', 'vector-effect': 'non-scaling-stroke' }));
    if (o.wbal && o.wbal.until > 0) {
      const d = wbalPath(w, o.wbal, W, H), at = { d, fill: 'none', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none' };
      svg.append(el('path', Object.assign({ class: 'wb-ombre', stroke: '#181428', 'stroke-width': 6 }, at)), el('path', Object.assign({ class: 'wb', stroke: '#fff', 'stroke-width': 2.5 }, at)));
    }
    return svg;
  }

  PYR.seanceVue = { chart, topOf, wbalY };
})(globalThis.PYR = globalThis.PYR || {});
