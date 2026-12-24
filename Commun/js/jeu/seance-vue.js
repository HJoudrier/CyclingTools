/* author : Hugo Joudrier-Faure */
/* Wattlas — le dessin d'une séance : une barre par étape, large comme sa durée, haute comme sa puissance, de la couleur de sa zone (seance.js, ZONES). */
(function (PYR) {
  'use strict';

  const Se = PYR.seance, NS = 'http://www.w3.org/2000/svg';
  const el = (n, at) => { const e = document.createElementNS(NS, n); for (const k in at) e.setAttribute(k, at[k]); return e; };

  /** Puissance du haut du dessin : la même pour toutes les séances ordinaires (elles se comparent), plus haute pour les sprints. */
  const topOf = (w) => Math.max(1.25, ...Se.steps(w).map((x) => Math.min(2, Math.max(x.a, x.b)))) * 1.04;

  /** o : { height (unités du dessin), line (trait du seuil), label (texte lu) } ; chaque barre porte data-b (le bloc) et data-i (l'étape). */
  function chart(w, o) {
    o = o || {};
    const T = Se.duration(w), H = o.height || 100, top = topOf(w), W = 1000;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'sv' });
    if (o.label === false) svg.setAttribute('aria-hidden', 'true');
    else { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', o.label || `${w.name} : ${w.blocks.map(Se.describe).join(' ; ')}`); }
    const y = (p) => H - Math.min(1, p / top) * H, gap = T > 0 ? Math.min(1.6, W / Math.max(1, Se.steps(w).length) * 0.12) : 0;
    Se.steps(w).forEach((x, i) => {
      const x0 = x.t / T * W, x1 = (x.t + x.s) / T * W - gap, zone = Se.zoneOf((x.a + x.b) / 2);
      const e = x.free ? el('rect', { x: x0, y: y(0.6), width: Math.max(0.5, x1 - x0), height: H - y(0.6), fill: '#ffffff', 'fill-opacity': 0.35 })
        : el('polygon', { points: `${x0},${H} ${x0},${y(x.a)} ${Math.max(x0 + 0.5, x1)},${y(x.b)} ${Math.max(x0 + 0.5, x1)},${H}`, fill: zone.color });
      e.dataset.b = x.block; e.dataset.i = i;
      svg.append(e);
    });
    if (o.line) svg.append(el('line', { x1: 0, x2: W, y1: y(1), y2: y(1), stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': 1, 'stroke-dasharray': '4 5', 'vector-effect': 'non-scaling-stroke' }));
    return svg;
  }

  PYR.seanceVue = { chart, topOf };
})(globalThis.PYR = globalThis.PYR || {});
