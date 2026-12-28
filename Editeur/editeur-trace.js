/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — le tracé d'un parcours en cours d'édition : points de passage, tronçons, et ce qui est posé dessus (sprints, côtes, secteurs).
 *   const T = PYR.editeurTrace.create(data, { route, fill, changed, warn });   // data : un parcours de la bibliothèque, ou null pour un nouveau
 *   T.add(p), T.split(p), T.move(i, p), T.drop(i), T.close(), T.reverse(), T.cut(m, 'avant' | 'apres'), T.clear(), T.marks(fn), T.undo(), T.redo()
 *   T.wps, T.legs, T.list (ce qui est posé), T.pending, T.profile() ; T.data(nom) → ce que la bibliothèque range (même format que la page Parcours).
 * Un parcours déjà tracé garde sa route au mètre près : un point posé dessus coupe un tronçon sans le recalculer, et déplacer un point ne recalcule que les
 * deux tronçons voisins. Ce qui est posé sur le parcours suit : le bas d'une côte reste au bas de la côte quand la route s'allonge avant elle.
 * L'état S n'est jamais changé sur place (annuler : reprendre l'ancien) ; seul un tronçon reçoit sa route quand elle arrive, même s'il n'est plus affiché.
 * Sans DOM (tests/editeur-trace.test.js) ; route et fill : services.route et services.completeElevations. */
(function (PYR) {
  'use strict';

  const U = PYR.util, L = PYR.library, KEYS = ['surfaces', 'checkpoints', 'feedZones', 'winds'];
  const hav = (a, b) => U.haversine(a[0], a[1], b[0], b[1]), clone = (x) => JSON.parse(JSON.stringify(x)), r3 = (x) => Math.round(x * 1000) / 1000;
  const lengthOf = (c) => { let d = 0; for (let i = 1; i < c.length; i++) d += hav(c[i - 1], c[i]); return d; };
  let uid = 0;
  const wp = (p, on) => ({ id: ++uid, lat: +p.lat, lng: +p.lng, on: !!on });      // on : posé sur une route qui passait déjà là
  const legOf = (coords, mode) => ({ coords, mode, len: coords ? lengthOf(coords) : 0 });

  /** Une trace connue, découpée en trente tronçons au plus : ses points de passage sont ses grands virages. */
  function fromPoints(points) {
    const pts = U.thinCoords(points.filter((p, i) => i === 0 || hav(points[i - 1], p) > 0.5));
    let tol = 150, idx = PYR.services.simplifyIdx(pts, tol);
    while (idx.length > 30) { tol *= 1.5; idx = PYR.services.simplifyIdx(pts, tol); }
    return { wps: idx.map((i) => wp({ lat: pts[i][0], lng: pts[i][1] }, true)), legs: idx.slice(1).map((i, k) => legOf(pts.slice(idx[k], i + 1).map((c) => c.slice()), 'gpx')) };
  }

  /** Distance (m) de chaque point de passage au départ. */
  function bounds(S) { const at = new Map(); let d = 0; S.wps.forEach((w, i) => { at.set(w.id, d); if (S.legs[i]) d += S.legs[i].len; }); return at; }

  /** Ce qui est posé, chaque distance (km) passée par f (null : cet endroit n'existe plus). Un secteur dont il ne reste rien disparaît. */
  function shift(marks, f, end) {
    const out = {}, km = (x) => { const y = f(x * 1000); return y === null ? null : r3(y / 1000); };
    for (const k of KEYS) {
      out[k] = (marks[k] || []).map((it) => {
        if (it.km !== undefined) { const top = km(it.km), foot = it.startKm === undefined ? undefined : km(it.startKm); return top === null || !(top > 0) ? null : Object.assign({}, it, { km: top }, foot === undefined ? {} : { startKm: foot === null ? 0 : Math.min(foot, top) }); }
        const a = km(it.startKm), b = km(it.endKm), from = a === null ? 0 : a, to = b === null ? end / 1000 : b;
        return (a === null && b === null) || Math.abs(to - from) < 0.05 ? null : Object.assign({}, it, { startKm: Math.min(from, to), endKm: Math.max(from, to) });
      }).filter(Boolean).sort((p, q) => (p.km === undefined ? p.startKm - q.startKm : p.km - q.km));
    }
    return out;
  }
  /** Passage des anciennes distances aux nouvelles, d'après les points de passage qui existent encore ; avant le premier ou après le dernier : null. */
  function follow(old, now) {
    const ids = Array.from(old.keys()).filter((id) => now.has(id)), a = ids.map((id) => old.get(id)), b = ids.map((id) => now.get(id));
    return (m) => {
      if (!ids.length || m < a[0] - 1 || m > a[a.length - 1] + 1) return null;
      let i = 0; while (i < a.length - 2 && m > a[i + 1]) i++;
      if (a.length < 2) return b[0];
      const span = a[i + 1] - a[i];
      return b[i] + (b[i + 1] - b[i]) * (span > 0 ? U.clamp((m - a[i]) / span, 0, 1) : 0);
    };
  }

  function create(data, { route, fill, changed, warn }) {
    const src = data ? clone(data) : {}, r = src.route || {}, whole = Array.isArray(r.legs) && r.legs.length > 1 && (r.waypoints || []).length === r.legs.length + 1 && r.legs.every((l) => l && Array.isArray(l.coords) && l.coords.length > 1);
    const pts = L.routeChains(src).flatMap((c, i) => (i ? c.slice(1) : c));
    const start = whole ? { wps: r.waypoints.map((p) => wp(p)), legs: r.legs.map((l) => legOf(l.coords, l.mode || 'gpx')) } : pts.length > 1 ? fromPoints(pts) : { wps: [], legs: [] };
    const marks = {}; for (const k of KEYS) marks[k] = Array.isArray(src[k]) ? src[k] : [];
    let S = Object.assign(start, { marks, geo: 0 }), past = [], next = [], pending = 0, geo = 0, memo = null, mode = r.mode || 'fastbike';
    S.at = bounds(S);
    const born = r.fiction ? new Set(S.wps.map((w) => w.id)) : null;           // lieu inventé (parcours du jeu) : il le reste tant qu'un de ses points est là

    const set = (s) => { S = Object.assign({}, S, s); memo = null; };
    const commit = (s, track) => { past.push(S); if (past.length > 60) past.shift(); next = []; set(Object.assign({}, s, track ? { geo: ++geo } : {})); settle(); changed(); };
    /** Toutes les routes sont là : ce qui est posé suit le nouveau tracé. */
    function settle() {
      if (S.legs.some((l) => !l.coords)) return;
      const now = bounds(S), same = now.size === S.at.size && Array.from(now).every(([id, m]) => S.at.get(id) === m);
      if (!same) set({ marks: S.at.size ? shift(S.marks, follow(S.at, now), length()) : S.marks, at: now });
    }
    function leg(a, b, m) {
      const l = { coords: null, mode: m || mode, len: 0 };
      pending++;
      (async () => {
        const res = await route({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, l.mode === 'gpx' ? 'fastbike' : l.mode);
        let c = res.coords;
        if (c.some((p) => p[2] === null || p[2] === undefined)) {
          if (res.mode === 'straight' || res.fallback) c = PYR.services.densify(c, 40);
          try { await fill(c); } catch (e) { warn('altitude'); }
        }
        if (res.fallback === 'straight') warn('route');
        l.mode = res.mode; l.coords = c; l.len = lengthOf(c);
      })().catch(() => { l.mode = 'straight'; l.coords = [[a.lat, a.lng, null], [b.lat, b.lng, null]]; l.len = lengthOf(l.coords); warn('route'); })
        .finally(() => { pending--; memo = null; settle(); changed(); });
      return l;
    }
    const length = () => S.legs.reduce((d, l) => d + l.len, 0);

    /** Point de la route le plus proche de p : { leg, k (sommet avant lui), at: [lat, lng, alt], d (écart, m) }. */
    function near(p) {
      const kx = Math.cos(p.lat * Math.PI / 180); let best = null;
      S.legs.forEach((l, i) => { const c = l.coords; if (!c) return;
        for (let k = 0; k < c.length - 1; k++) {
          const ax = (c[k][1] - p.lng) * kx, ay = c[k][0] - p.lat, bx = (c[k + 1][1] - p.lng) * kx, by = c[k + 1][0] - p.lat, dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, t = q > 0 ? U.clamp(-(ax * dx + ay * dy) / q, 0, 1) : 0, e = Math.hypot(ax + dx * t, ay + dy * t);
          if (!best || e < best.e) best = { e, leg: i, k, at: mix(c[k], c[k + 1], t) };
        } });
      if (best) best.d = hav([p.lat, p.lng], best.at);
      return best;
    }
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] === null || b[2] === null || a[2] === undefined || b[2] === undefined ? null : a[2] + (b[2] - a[2]) * t];
    /** Le même, à la distance m du départ. */
    function place(m) {
      let d = 0;
      for (let i = 0; i < S.legs.length; i++) { const c = S.legs[i].coords || []; for (let k = 0; k < c.length - 1; k++) { const e = hav(c[k], c[k + 1]); if (d + e >= m && e > 0) return { leg: i, k, at: mix(c[k], c[k + 1], (m - d) / e) }; d += e; } }
      return null;
    }
    const halves = (x) => { const l = S.legs[x.leg]; return [legOf(l.coords.slice(0, x.k + 1).concat([x.at]), l.mode), legOf([x.at.slice()].concat(l.coords.slice(x.k + 1)), l.mode)]; };

    const T = {
      get wps() { return S.wps; }, get legs() { return S.legs; }, get list() { return S.marks; }, get pending() { return pending; }, get length() { return length(); },
      get canUndo() { return past.length > 0; }, get canRedo() { return next.length > 0; }, get mode() { return mode; }, set mode(m) { mode = m; },
      near, place,

      add(p) { const w = wp(p), last = S.wps[S.wps.length - 1]; commit({ wps: S.wps.concat([w]), legs: last ? S.legs.concat([leg(last, w)]) : [] }, true); },
      close() { if (S.wps.length > 1) T.add(S.wps[0]); },
      /** Pose un point sur la route, sans la changer. */
      split(p) {
        const x = near(p); if (!x) return -1;
        const legs = S.legs.slice(), wps = S.wps.slice(); legs.splice(x.leg, 1, ...halves(x)); wps.splice(x.leg + 1, 0, wp({ lat: x.at[0], lng: x.at[1] }, true));
        commit({ wps, legs }); return x.leg + 1;
      },
      move(i, p) {
        const wps = S.wps.slice(), legs = S.legs.slice(); wps[i] = Object.assign({}, wps[i], { lat: +p.lat, lng: +p.lng, on: false });
        if (i > 0) legs[i - 1] = leg(wps[i - 1], wps[i], legs[i - 1].mode);
        if (i < wps.length - 1) legs[i] = leg(wps[i], wps[i + 1], legs[i].mode);
        commit({ wps, legs }, true);
      },
      /** Retire un point ; s'il était posé sur la route, elle ne change pas. */
      drop(i) {
        const wps = S.wps.slice(), legs = S.legs.slice(), [w] = wps.splice(i, 1);
        if (i === 0) legs.shift(); else if (i === wps.length) legs.pop();
        else { const [a, b] = [legs[i - 1], legs[i]], keep = w.on && a.coords && b.coords; legs.splice(i - 1, 2, keep ? legOf(a.coords.concat(b.coords.slice(1)), a.mode) : leg(wps[i - 1], wps[i], a.mode)); }
        commit({ wps, legs }, true);
      },
      clear() { commit({ wps: [], legs: [], marks: shift({}, () => null, 0) }, true); },
      reverse() {
        const end = length(), koms = S.marks.checkpoints.some((c) => c.type === 'kom');
        const marks = shift(Object.assign({}, S.marks, { checkpoints: S.marks.checkpoints.filter((c) => c.type !== 'kom') }), (m) => end - m, end);
        const s = { wps: S.wps.slice().reverse(), legs: S.legs.slice().reverse().map((l) => legOf(l.coords.slice().reverse(), l.mode)), marks };
        s.at = bounds(s); commit(s, true);
        if (koms) { set({ marks: Object.assign({}, S.marks, { checkpoints: S.marks.checkpoints.concat(climbs()).sort((a, b) => a.km - b.km) }) }); changed(); }      // une montée à l'envers est une descente : on cherche celles de ce sens
      },
      /** Le parcours commence (« avant » : on retire ce qui précède) ou finit (« apres ») à la distance m. */
      cut(m, side) {
        const x = place(m); if (!x) return;
        const [a, b] = halves(x), w = wp({ lat: x.at[0], lng: x.at[1] }, true), from = side === 'avant', end = from ? length() - m : m;
        const s = from ? { wps: [w].concat(S.wps.slice(x.leg + 1)), legs: [b].concat(S.legs.slice(x.leg + 1)) } : { wps: S.wps.slice(0, x.leg + 1).concat([w]), legs: S.legs.slice(0, x.leg).concat([a]) };
        s.marks = shift(S.marks, (d) => (from ? (d < m ? null : d - m) : d > m ? null : d), end); s.at = bounds(s);
        commit(s, true);
      },
      /** Remplace le tracé par une trace connue. */
      load(points) { const s = fromPoints(points); s.marks = shift({}, () => null, 0); s.at = bounds(s); commit(s, true); },
      /** Change ce qui est posé : fn reçoit une copie des listes. */
      marks(fn) { const m = clone(S.marks); fn(m); m.checkpoints.sort((a, b) => a.km - b.km); m.surfaces.sort((a, b) => a.startKm - b.startKm); commit({ marks: m }); },
      climbs,
      undo() { if (past.length) { next.push(S); S = past.pop(); memo = null; settle(); changed(); } },
      redo() { if (next.length) { past.push(S); S = next.pop(); memo = null; settle(); changed(); } },

      profile() { if (memo === null) memo = S.legs.length && S.legs.every((l) => l.coords) ? { p: L.routeProfile(T.data('')) } : { p: null }; return memo.p; },
      data(name) {
        const at = (w) => ({ lat: Math.round(w.lat * 1e6) / 1e6, lng: Math.round(w.lng * 1e6) / 1e6 });
        const out = Object.assign({ route: { name, mode, fixed: null, waypoints: S.wps.map(at), legs: S.legs.map((l, i) => ({ from: at(S.wps[i]), to: at(S.wps[i + 1]), mode: l.mode, coords: l.coords, status: l.coords ? 'ok' : 'pending', eleMissing: !!l.coords && l.coords.some((c) => c[2] === null || c[2] === undefined) })) } }, S.marks);
        if (born && S.wps.some((w) => born.has(w.id))) out.route.fiction = true;
        if (src.road !== undefined) out.road = src.road;
        if (src.weather && S.geo === 0) out.weather = src.weather;          // la météo relevée vaut pour ce tracé, pas pour un autre
        return out;
      },
    };
    /** Les côtes classées qui ne sont pas encore posées. */
    function climbs() {
      const p = T.profile(), out = []; if (!p || !p.ele) return out;
      const taken = S.marks.checkpoints.filter((c) => c.type === 'kom').map((c) => ({ start: (c.startKm === undefined ? c.km - 1 : c.startKm) * 1000, end: c.km * 1000 }));
      for (let c; out.length < 12 && (c = PYR.classif.nextClimb(p.ele, p.step, taken));) { taken.push({ start: c.start, end: c.s }); out.push(...PYR.classif.toItems([c])); }
      return out;
    }
    return T;
  }

  PYR.editeurTrace = { create };
})(globalThis.PYR = globalThis.PYR || {});
