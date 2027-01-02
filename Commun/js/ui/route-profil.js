/* author : Hugo Joudrier-Faure */
/* Wattlas — le profil d'un parcours en vignette, le même sur les cartes de l'écran de jeu (Jouer/jouer-parcours.js), de Pace Your Ride et de Rouler (lib-pick.js) :
 * une surface pleine, de la couleur du relief, avec une pastille par sprint (S) et par côte classée (4 à 1, HC), à sa place. Couleurs et tailles : .vignette-profil, Commun/css/pieces.css.
 *   PYR.routeProfil.art(it, pr) → le dessin d'un parcours de la bibliothèque (pr : son profil, library.routeProfile) ; trace(a, color, from, ms) : le même, à partir de hauteurs. */
(function (PYR) {
  'use strict';

  /** Couleur d'un profil selon le genre du parcours. */
  const TONES = { plat: '#8fd6a0', vallonne: '#ffd27a', montagne: '#ff9466', chrono: '#a3c6ff' };
  const GAP = 0.082, SOUS = 0.62;          // place d'une pastille ; hauteur du profil quand il a des pastilles au-dessus de lui

  /** Surface d'un profil (altitudes de 0 à 1) entre les parts x0 et x1 du parcours, dans une boîte w × h. */
  function area(a, x0, x1, w, h) {
    const n = a.length - 1, at = (x) => { const i = Math.min(n - 1, Math.floor(x * n)), k = x * n - i; return a[i] + (a[i + 1] - a[i]) * k; }, y = (x) => (h - 3 - (h - 9) * at(x)).toFixed(1), X = (x) => (w * x).toFixed(1);
    let d = `M${X(x0)} ${h}L${X(x0)} ${y(x0)}`;
    for (let i = 0; i <= n; i++) if (i / n > x0 && i / n < x1) d += `L${X(i / n)} ${y(i / n)}`;
    return `${d}L${X(x1)} ${y(x1)}L${X(x1)} ${h}Z`;
  }
  /** Écarte des pastilles (0 à 1, dans l'ordre) d'au moins gap, sans sortir de la carte : chacune reste au plus près de sa place. */
  function spread(xs, gap) {
    const out = [], g = Math.min(gap, xs.length ? 1 / xs.length : 1);
    for (const x of xs) out.push(Math.max(x, out.length ? out[out.length - 1] + g : g / 2));
    for (let i = out.length - 1, max = 1 - g / 2; i >= 0; i--, max = out[i + 1] - g) out[i] = Math.min(out[i], max);
    return out;
  }
  const box = (kids) => PYR.dom.svg('svg', { viewBox: '0 0 160 60', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...kids);

  /** Le profil entier, ou null sans altitudes ; from (0 à 1) : ce qui est avant ne se court pas, en gris ; ms : ses sprints et ses côtes [{ kind, x }], une pastille chacun, reliée à sa place ; gap : l'écart laissé entre elles, en part de la largeur (un grand dessin en demande moins). */
  function trace(a, color, from, ms, gap = GAP) {
    const { h, svg } = PYR.dom;
    if (!a || a.length < 2) return null;
    if (ms && ms.length) {
      const low = a.map((v) => v * SOUS), at = spread(ms.map((m) => m.x), gap), past = (m) => (m.x < from ? ' passe' : ''), n = a.length - 1;
      const y = (x) => { const i = Math.min(n - 1, Math.floor(x * n)); return 57 - 51 * (low[i] + (low[i + 1] - low[i]) * (x * n - i)); };
      const v = trace(low, color, from);
      ms.forEach((m, i) => v.append(svg('path', { d: `M${(160 * at[i]).toFixed(1)} 9L${(160 * m.x).toFixed(1)} ${y(m.x).toFixed(1)}`, class: 'tige' + past(m) })));
      return [v].concat(ms.map((m, i) => h('i', { class: `repere ${m.kind === 's' ? 'sprint' : 'kom'}${past(m)}`, style: { left: (100 * at[i]).toFixed(1) + '%' } }, m.kind === 's' ? 'S' : m.kind.toUpperCase())));
    }
    return box([from > 0 ? svg('path', { d: area(a, 0, from, 160, 60), class: 'passe' }) : null, svg('path', { d: area(a, from || 0, 1, 160, 60), fill: color }), from > 0 ? svg('path', { d: `M${160 * from} 0V60`, class: 'coupe' }) : null].filter(Boolean));
  }

  /** Les altitudes d'un profil en n hauteurs de 0 à 1 (64 d'habitude) ; un parcours presque plat reste bas. */
  function heights(pr, n = 64) {
    if (!pr || !pr.ele) return null;
    const a = Array.from({ length: n }, (_, i) => pr.ele[Math.round(i * (pr.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
    return a.map((e) => (e - lo) / k);
  }
  /** Sprints et côtes d'un parcours : ceux qu'on y a placés ; sans côte placée, celles que le jeu trouve dans son profil, comme sur la maquette. */
  function marks(it, pr) {
    if (!pr) return [];
    const L = pr.length / 1000, ms = (it.data.checkpoints || []).filter((c) => (c.type === 'sprint' && !c.hors) || c.type === 'kom').map((c) => ({ kind: c.type === 'sprint' ? 's' : c.cat, x: Math.min(1, c.km / L) }));
    if (!ms.some((m) => m.kind !== 's')) for (const c of PYR.classif.findClimbs(pr.ele, pr.step || pr.length / (pr.n - 1))) if (c.cat) ms.push({ kind: c.cat, x: Math.min(1, c.end / pr.length) });
    return ms.sort((a, b) => a.x - b.x).slice(0, 12);
  }
  /** Le genre d'un parcours, d'après ce qu'il grimpe par kilomètre : 'plat', 'vallonne' ou 'montagne'. */
  function kind(it, pr) {
    if (it.demo) return { 'demo:hc': 'montagne', 'demo:col': 'vallonne', 'demo:campagne': 'plat' }[it.id];
    const up = PYR.library.routeAscent(it.data), km = (pr ? pr.length : PYR.library.routeLength(it.data)) / 1000, k = up ? up / Math.max(1, km) : 0;
    return k > 28 ? 'montagne' : k > 12 ? 'vallonne' : 'plat';
  }
  const tone = (it, pr) => TONES[kind(it, pr)] || TONES.plat;
  const art = (it, pr) => trace(heights(pr), tone(it, pr), 0, marks(it, pr));

  PYR.routeProfil = { TONES, box, area, spread, trace, heights, marks, kind, tone, art };
})(globalThis.PYR = globalThis.PYR || {});
