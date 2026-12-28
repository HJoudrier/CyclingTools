/* author : Hugo Joudrier-Faure */
/* Wattlas — géométrie d'un tracé en cours d'édition, sans DOM : retrouver un endroit sur la route, la couper sans la recalculer, et faire suivre ce qui est
 * posé dessus (sprints, côtes, ravitaillements, revêtements, vent, température, pluie) quand elle change. Le modèle de tracé (ui/route-model.js) s'en sert.
 *   legs : [{ coords: [[lat, lng, altitude]…] }…], un tronçon entre deux points de passage ; marks : { surfaces: [{ startKm, endKm }], checkpoints: [{ km, startKm }]… }
 *   lengthOf(coords), total(legs) ; near(legs, { lat, lng }), place(legs, m) → { leg, k, at: [lat, lng, altitude] } ; halves(coords, endroit) → deux moitiés ;
 *   bounds(points, legs, id) → Map(id du point → distance au départ) ; follow(avant, après) → distance d'avant → distance d'après (null : l'endroit n'existe plus) ;
 *   shift(marks, f, fin, finAvant) → les mêmes choses, à leur nouvelle place. (tests : tests/trace.test.js) */
(function (PYR) {
  'use strict';

  const U = PYR.util;
  const hav = (a, b) => U.haversine(a[0], a[1], b[0], b[1]), r3 = (x) => Math.round(x * 1000) / 1000;
  const MIN = 0.05;          // km : ce qu'il reste d'une portion en dessous disparaît
  const known = new WeakMap();

  /** Longueur (m) d'une suite de points, calculée une fois. */
  function lengthOf(c) {
    if (!c) return 0;
    if (known.has(c)) return known.get(c);
    let d = 0;
    for (let i = 1; i < c.length; i++) d += hav(c[i - 1], c[i]);
    known.set(c, d);
    return d;
  }
  const total = (legs) => legs.reduce((d, l) => d + lengthOf(l.coords), 0);

  const none = (x) => x === null || x === undefined;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, none(a[2]) || none(b[2]) ? null : a[2] + (b[2] - a[2]) * t];

  /** Point de la route le plus proche de p : { leg, k (sommet avant lui), at, d (écart, m) }, ou null sans route. */
  function near(legs, p) {
    const kx = Math.cos(p.lat * Math.PI / 180);
    let best = null;
    legs.forEach((l, i) => {
      const c = l.coords || [];
      for (let k = 0; k < c.length - 1; k++) {
        const ax = (c[k][1] - p.lng) * kx, ay = c[k][0] - p.lat, dx = (c[k + 1][1] - c[k][1]) * kx, dy = c[k + 1][0] - c[k][0], q = dx * dx + dy * dy;
        const t = q > 0 ? U.clamp(-(ax * dx + ay * dy) / q, 0, 1) : 0, e = Math.hypot(ax + dx * t, ay + dy * t);
        if (!best || e < best.e) best = { e, leg: i, k, at: mix(c[k], c[k + 1], t) };
      }
    });
    if (best) best.d = hav([p.lat, p.lng], best.at);
    return best;
  }
  /** Le même, à la distance m du départ. */
  function place(legs, m) {
    let d = 0;
    for (let i = 0; i < legs.length; i++) {
      const c = legs[i].coords || [];
      for (let k = 0; k < c.length - 1; k++) {
        const e = hav(c[k], c[k + 1]);
        if (d + e >= m && e > 0) return { leg: i, k, at: mix(c[k], c[k + 1], (m - d) / e) };
        d += e;
      }
    }
    return null;
  }
  /** Les points d'un tronçon de part et d'autre d'un endroit : la route ne change pas. */
  const halves = (coords, x) => [coords.slice(0, x.k + 1).concat([x.at]), [x.at.slice()].concat(coords.slice(x.k + 1))];

  /** Distance (m) de chaque point de passage au départ. */
  function bounds(points, legs, id) {
    const at = new Map();
    let d = 0;
    points.forEach((w, i) => { at.set(id(w), d); if (legs[i]) d += lengthOf(legs[i].coords); });
    return at;
  }
  /** Passage des anciennes distances aux nouvelles, d'après les points de passage qui existent encore ; avant le premier ou après le dernier : null. */
  function follow(old, now) {
    const ids = Array.from(old.keys()).filter((id) => now.has(id)), a = ids.map((id) => old.get(id)), b = ids.map((id) => now.get(id));
    return (m) => {
      if (!ids.length || m < a[0] - 1 || m > a[a.length - 1] + 1) return null;
      if (a.length < 2) return b[0];
      let i = 0;
      while (i < a.length - 2 && m > a[i + 1]) i++;
      const span = a[i + 1] - a[i];
      return b[i] + (b[i + 1] - b[i]) * (span > 0 ? U.clamp((m - a[i]) / span, 0, 1) : 0);
    };
  }

  /** Ce qui est posé, chaque distance passée par f. Une portion dont il ne reste rien disparaît ; celle qui couvrait tout le parcours (long de `was` m) le couvre encore. */
  function shift(marks, f, end, was) {
    const out = {}, km = (x) => { const y = f(x * 1000); return y === null ? null : r3(y / 1000); };
    const moved = (it) => {
      if (it.km !== undefined) {
        const top = km(it.km), foot = it.startKm === undefined ? undefined : km(it.startKm);
        return top === null || !(top > 0) ? null : Object.assign({}, it, { km: top }, foot === undefined ? {} : { startKm: foot === null ? 0 : Math.min(foot, top) });
      }
      if (was && it.startKm < MIN && it.endKm > was / 1000 - MIN) return Object.assign({}, it, { startKm: 0, endKm: r3(end / 1000) });
      const a = km(it.startKm), b = km(it.endKm), from = a === null ? 0 : a, to = b === null ? end / 1000 : b;
      return (a === null && b === null) || Math.abs(to - from) < MIN ? null : Object.assign({}, it, { startKm: r3(Math.min(from, to)), endKm: r3(Math.max(from, to)) });
    };
    // l'ordre d'une liste de portions compte : là où deux se chevauchent, la dernière l'emporte
    for (const k of Object.keys(marks)) out[k] = (marks[k] || []).map(moved).filter(Boolean);
    return out;
  }

  PYR.trace = { lengthOf, total, near, place, halves, bounds, follow, shift };
})(globalThis.PYR = globalThis.PYR || {});
