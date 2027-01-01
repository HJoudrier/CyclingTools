/* author : Hugo Joudrier-Faure */
/* PaceYourRide — modèle du tracé : points de passage, tronçons routés, profil altimétrique, annuler et rétablir.
 * Une route connue est gardée au mètre près : un point posé dessus la coupe sans la recalculer, et déplacer un point ne recalcule que ses deux tronçons.
 * Ce qui est posé sur le parcours (sprints, côtes, ravitaillements, revêtements, vent, température, pluie) suit la route quand elle change (engine/trace.js). */
(function (PYR) {
  'use strict';

  const U = PYR.util, S = PYR.services, store = PYR.store, G = PYR.trace;
  const { completeElevations, interpolateMissing } = S;
  const STEP = 10;          // pas du profil (m)
  const MAX_HISTORY = 60;

  const history = [];      // états d'avant chaque modification (Annuler)
  const future = [];       // états annulés (Rétablir), vidés à la modification suivante
  let pending = 0;
  let status = { text: '', error: false };

  let uid = 0, stamp = 0, stamps = 0;      // stamp : numéro de l'état affiché ; annuler puis rétablir retrouve le même
  let track = null;        // place des points de passage avant la modification en cours : de quoi faire suivre ce qui est posé, une fois la route calculée
  let noted = null, notedAt = 0, watching = false;     // ce qui est posé, tel qu'il était après le dernier changement (JSON), pour l'annuler lui aussi

  const route = () => store.state.route;
  const ll = (p) => ({ lat: +p.lat, lng: +p.lng });
  const idOf = (w) => w.id || (w.id = ++uid);          // les points gardent leur identité quand on les déplace (jamais enregistrée)
  const complete = () => !route().fixed && route().legs.length > 0 && route().legs.every((l) => l.coords && l.coords.length > 1);
  const bounds = () => G.bounds(route().waypoints, route().legs, idOf);

  /* ---------- ce qui est posé sur le parcours ---------- */

  const LISTS = ['surfaces', 'winds', 'feedZones', 'checkpoints'];
  const custom = () => (store.state.weather && store.state.weather.custom) || {};
  /** Tout ce qui est posé, plus la largeur de la route et le temps qu'il y fait : ce qu'annuler et rétablir reprennent. */
  function marks() {
    const st = store.state, o = {};
    for (const k of LISTS) o[k] = st[k];
    o.road = st.road; o.custom = custom();
    o.sky = !!(st.weather && st.weather.enabled && st.weather.source === 'custom');
    return JSON.stringify(o);
  }
  function putMarks(json) {
    const st = store.state, o = JSON.parse(json);
    for (const k of LISTS) st[k] = o[k] || [];
    if (o.road) st.road = o.road;
    if (st.weather) {
      st.weather.custom = o.custom;
      if (st.weather.source === 'custom') st.weather.enabled = o.sky;
      staleWeather();
    }
    noted = marks();
  }
  /** La météo écrite pour ce parcours se refait sur le nouveau tracé ; celle relevée le jour d'une course ne valait que pour l'ancien. */
  function staleWeather() {
    const w = store.state.weather;
    if (!w || !w.snapshot) return;
    if (w.source === 'custom') w.fetchedFor = '';
    else if (!w.fetchedFor) { w.snapshot = null; w.enabled = false; }
  }
  const dayWeather = () => { const w = store.state.weather; return w && w.source === 'api' && w.snapshot && !w.fetchedFor ? w.snapshot : null; };
  /** Passe chaque distance par f ; end : la nouvelle longueur (m), was : l'ancienne. */
  function moveMarks(f, end, was) {
    const st = store.state, c = custom(), lists = { temp: c.temp || [], rain: c.rain || [] };
    for (const k of LISTS) lists[k] = st[k] || [];
    const out = G.shift(lists, f, end, was);
    for (const k of LISTS) st[k] = out[k].sort((a, b) => (k === 'checkpoints' ? a.km - b.km : k === 'feedZones' ? a.startKm - b.startKm : 0));
    if (c.temp) c.temp = out.temp;
    if (c.rain) c.rain = out.rain;
    staleWeather();
  }
  /** La route est là : ce qui est posé suit le nouveau tracé. */
  function settle() {
    if (!track) return;
    const now = bounds(), same = Array.from(track).every(([id, m]) => now.has(id) && Math.abs(now.get(id) - m) < 0.5) && Math.abs(Math.max(...track.values()) - Math.max(...now.values())) < 0.5;
    if (!same) moveMarks(G.follow(track, now), G.total(route().legs), Math.max(...track.values()));
    track = null;
    noted = marks();
  }

  function setStatus(text, error) {
    status = { text, error: !!error };
    store.emit('route-status', status);
  }

  const current = () => ({ waypoints: route().waypoints.slice(), legs: route().legs.slice(), fixed: route().fixed || null, name: route().name, fiction: !!route().fiction, marks: marks(), track, day: dayWeather(), stamp });

  function push(h) {
    history.push(h);
    if (history.length > MAX_HISTORY) history.shift();
    future.length = 0;
    stamp = ++stamps;
  }
  function snapshot() {
    push(current());
    notedAt = 0;
    if (!track && complete()) track = bounds();
  }
  /** Quelque chose a été posé, réglé ou retiré : cela s'annule aussi. Une même retouche (l'aiguille du vent qu'on tourne) ne compte qu'une fois. */
  function note() {
    if (noted === null) return;
    const now = marks();
    if (now === noted) return;
    if (Date.now() - notedAt > 700) push(Object.assign(current(), { marks: noted }));
    else stamp = ++stamps;
    notedAt = Date.now(); noted = now;
    store.emit('route-history');
  }

  /** Revient à l'état h (annuler ou rétablir) ; un parcours effacé retrouve aussi son nom. */
  function restoreState(h) {
    route().waypoints = h.waypoints;
    route().legs = h.legs;
    route().fixed = h.fixed || null;
    if (!route().name && h.name) route().name = h.name;
    if (h.fiction) route().fiction = true; else delete route().fiction;
    track = h.track; stamp = h.stamp;
    if (h.marks !== marks()) putMarks(h.marks);
    if (h.day && store.state.weather.source === 'api') Object.assign(store.state.weather, { snapshot: h.day, enabled: true });
    notedAt = 0;
    computeMissing();
    changed();
  }

  /** Remplace le tracé par une suite de points [lat, lng, ele] (géométrie conservée, points de passage simplifiés). */
  function buildFromPoints(points) {
    const pts = U.thinCoords(points.filter((p, i, a) => i === 0 || U.haversine(a[i - 1][0], a[i - 1][1], p[0], p[1]) > 0.5));      // un point tous les 10 m au plus (le moteur rééchantillonne à 10 m)
    let tol = 150, idx = S.simplifyIdx(pts, tol);
    while (idx.length > 30) { tol *= 1.5; idx = S.simplifyIdx(pts, tol); }
    const r = route();
    r.waypoints = idx.map((i) => ({ lat: pts[i][0], lng: pts[i][1] }));
    r.legs = [];
    for (let k = 0; k < idx.length - 1; k++) {
      r.legs.push({ from: r.waypoints[k], to: r.waypoints[k + 1], mode: 'gpx', coords: pts.slice(idx[k], idx[k + 1] + 1).map((c) => c.slice()), status: 'ok' });
    }
  }

  /**
   * Un parcours de défi est « figé » (profil canonique, identique chez tous les joueurs).
   * Toute modification le transforme d'abord en tracé ordinaire modifiable.
   */
  function unlockFixed() {
    const r = route();
    if (!r.fixed) return false;
    const p = PYR.raceData.geometryProfile(r.fixed);
    const pts = [];
    for (let i = 0; i < p.n; i++) pts.push([p.lat[i], p.lng[i], p.ele[i]]);
    r.fixed = null;
    buildFromPoints(pts);
    track = bounds();
    return true;
  }

  function newLeg(from, to, mode) {
    return { from: ll(from), to: ll(to), mode: mode || route().mode, coords: null, status: 'pending' };
  }

  /** Calcule (asynchrone) un tronçon, puis le remplace dans la liste s'il y est toujours. */
  function computeLeg(leg) {
    pending++;
    refreshStatus();
    (async () => {
      let res;
      if (leg.mode === 'gpx' && leg.coords) res = { coords: leg.coords.map((c) => c.slice()), mode: 'gpx' };
      else res = await S.route(leg.from, leg.to, leg.mode === 'gpx' ? route().mode : leg.mode);
      let coords = res.coords;
      let eleError = null;
      if (coords.some((c) => c[2] === null || c[2] === undefined)) {
        if (res.mode === 'straight' || res.fallback) coords = S.densify(coords, 40);
        try { await completeElevations(coords); } catch (e) { eleError = e; }
      }
      const legs = route().legs;
      const idx = legs.indexOf(leg);
      if (idx < 0) return;
      legs[idx] = Object.assign({}, leg, {
        coords,
        mode: res.fallback === 'straight' ? 'straight' : leg.mode,
        status: 'ok',
        eleMissing: !!eleError || coords.some((c) => c[2] === null || c[2] === undefined),
      });
      if (res.fallback === 'straight') PYR.dom.toast(trad('Itinéraire introuvable (service indisponible ?) : tronçon tracé en ligne droite.'), 'error');
      else if (res.fallback === 'osrm') PYR.dom.toast(trad('BRouter indisponible : tronçon calculé avec OSRM.'));
      if (eleError) PYR.dom.toast(trad('Altitude indisponible pour une partie du parcours (service Open-Meteo injoignable).'), 'error');
      store.emit('route-geometry');
    })().catch((e) => {
      console.error(e);
      setStatus(trad('Erreur de calcul du tronçon : ') + e.message, true);
    }).finally(() => {
      pending--;
      refreshStatus();
      if (pending === 0) rebuildProfile();
    });
  }

  function refreshStatus() {
    if (pending > 0) setStatus(trad`Calcul de l'itinéraire et de l'altitude… (${pending} tronçon${pending > 1 ? 's' : ''})`);
    else if (!status.error) setStatus('');
  }

  /** Relance le calcul des tronçons sans géométrie (après annulation notamment). */
  function computeMissing() {
    const { legs, waypoints } = route();
    legs.forEach((leg, i) => {
      if (leg.coords || leg.status === 'computing') return;
      if (!leg.from && waypoints[i + 1]) Object.assign(leg, { from: ll(waypoints[i]), to: ll(waypoints[i + 1]) });      // tronçon relu d'une sauvegarde
      computeLeg(leg);
    });
  }

  function changed() {
    store.emit('route-geometry');
    store.save();
    if (pending === 0) rebuildProfile();
  }

  const M = {
    STEP,
    get status() { return status; },
    get pending() { return pending; },
    get stamp() { return stamp; },

    add(p) {
      snapshot();
      unlockFixed();
      const wps = route().waypoints;
      if (!wps.length && !route().name) route().name = PYR.library.defaultRouteName();      // nouveau parcours : nommé d'après sa date de création
      wps.push(ll(p));
      if (wps.length >= 2) {
        const leg = newLeg(wps[wps.length - 2], wps[wps.length - 1]);
        route().legs.push(leg);
        computeLeg(leg);
      }
      changed();
    },

    /** Insère un point sur le tronçon legIndex (entre les points legIndex et legIndex+1). */
    insert(legIndex, p) {
      snapshot();
      if (unlockFixed()) legIndex = M.nearestLeg(p);
      if (legIndex < 0) return;
      const wps = route().waypoints, legs = route().legs;
      const old = legs[legIndex];
      // un tronçon déjà tracé est coupé là où on le touche : la route ne change que si on déplace ce point
      const x = old && old.coords ? G.near([old], p) : null;
      if (x) {
        const w = { lat: x.at[0], lng: x.at[1], on: true }, [a, b] = G.halves(old.coords, x);
        wps.splice(legIndex + 1, 0, w);
        legs.splice(legIndex, 1, Object.assign({}, old, { from: ll(wps[legIndex]), to: ll(w), coords: a }), Object.assign({}, old, { from: ll(w), to: ll(wps[legIndex + 2]), coords: b }));
        changed();
        return;
      }
      wps.splice(legIndex + 1, 0, ll(p));
      const mode = old && old.mode !== 'gpx' ? old.mode : route().mode;
      const l1 = newLeg(wps[legIndex], wps[legIndex + 1], mode), l2 = newLeg(wps[legIndex + 1], wps[legIndex + 2], mode);
      legs.splice(legIndex, 1, l1, l2);
      computeLeg(l1); computeLeg(l2);
      changed();
    },

    move(i, p) {
      snapshot();
      if (unlockFixed()) i = i === 0 ? 0 : route().waypoints.length - 1;
      const wps = route().waypoints, legs = route().legs;
      wps[i] = Object.assign(ll(p), { id: idOf(wps[i]) });
      if (i > 0) { const l = newLeg(wps[i - 1], wps[i], legs[i - 1].mode === 'gpx' ? route().mode : legs[i - 1].mode); legs[i - 1] = l; computeLeg(l); }
      if (i < wps.length - 1) { const l = newLeg(wps[i], wps[i + 1], legs[i].mode === 'gpx' ? route().mode : legs[i].mode); legs[i] = l; computeLeg(l); }
      changed();
    },

    remove(i) {
      snapshot();
      if (unlockFixed()) i = i === 0 ? 0 : route().waypoints.length - 1;
      const wps = route().waypoints, legs = route().legs;
      if (wps.length <= 1) { wps.length = 0; legs.length = 0; changed(); return; }
      if (i === 0) { wps.shift(); legs.shift(); }
      else if (i === wps.length - 1) { wps.pop(); legs.pop(); }
      else {
        const mode = legs[i - 1].mode === 'gpx' ? route().mode : legs[i - 1].mode, [w] = wps.splice(i, 1), [a, b] = [legs[i - 1], legs[i]];
        if (w.on && a.coords && b.coords) legs.splice(i - 1, 2, Object.assign({}, a, { to: ll(wps[i]), coords: a.coords.concat(b.coords.slice(1)) }));      // posé sur la route : elle reste
        else {
          const l = newLeg(wps[i - 1], wps[i], mode);
          legs.splice(i - 1, 2, l);
          computeLeg(l);
        }
      }
      changed();
    },

    clear() {
      if (!route().waypoints.length && !route().fixed) return;
      snapshot();
      route().fixed = null;
      route().name = '';
      delete route().fiction;
      route().waypoints.length = 0;
      route().legs.length = 0;
      drop();
      setStatus('');
      changed();
    },

    undo() {
      const h = history.pop();
      if (!h) { PYR.dom.toast(trad('Rien à annuler')); return; }
      future.push(current());
      restoreState(h);
    },

    redo() {
      const h = future.pop();
      if (!h) { PYR.dom.toast(trad('Rien à rétablir')); return; }
      history.push(current());
      restoreState(h);
    },

    get canUndo() { return history.length > 0; },
    get canRedo() { return future.length > 0; },

    loop() {
      const wps = route().waypoints;
      if (wps.length < 2) return;
      M.add(Object.assign({}, wps[0]));
    },

    reverse() {
      const r = route();
      if (r.waypoints.length < 2) return;
      snapshot();
      unlockFixed();
      const end = complete() ? G.total(r.legs) : 0, koms = end > 0 && store.state.checkpoints.some((c) => c.type === 'kom');
      r.waypoints = r.waypoints.slice().reverse();
      r.legs = r.legs.slice().reverse().map((l) => Object.assign({}, l, {
        from: l.to, to: l.from, coords: l.coords ? l.coords.slice().reverse() : null,
      }));
      if (end > 0) {
        if (koms) store.state.checkpoints = store.state.checkpoints.filter((c) => c.type !== 'kom');
        moveMarks((m) => end - m, end, end);
        track = null; noted = marks();
      }
      computeMissing();
      changed();
      if (koms && store.profile) {      // une montée à l'envers est une descente : on classe celles de ce sens
        store.state.checkpoints = store.state.checkpoints.concat(climbs()).sort((a, b) => a.km - b.km);
        noted = marks();
        store.emit('checkpoints'); store.save();
      }
    },

    /** Le parcours commence à a et finit à b (m) : ce qui dépasse est retiré, avec ce qui y était posé. */
    keep(a, b) {
      if (pending || !(b - a >= 100) || (!complete() && !route().fixed)) return false;
      snapshot();
      unlockFixed();
      const r = route(), end = G.total(r.legs);
      const on = (x) => ({ lat: x.at[0], lng: x.at[1], on: true });
      if (b < end - 1) {
        const x = G.place(r.legs, b), l = r.legs[x.leg], w = on(x);
        r.waypoints = r.waypoints.slice(0, x.leg + 1).concat([w]);
        r.legs = r.legs.slice(0, x.leg).concat([Object.assign({}, l, { to: ll(w), coords: G.halves(l.coords, x)[0] })]);
        moveMarks((m) => (m > b ? null : m), b, end);
      }
      if (a > 1) {
        const x = G.place(r.legs, a), l = r.legs[x.leg], w = on(x), len = Math.min(b, end);
        r.waypoints = [w].concat(r.waypoints.slice(x.leg + 1));
        r.legs = [Object.assign({}, l, { from: ll(w), coords: G.halves(l.coords, x)[1] })].concat(r.legs.slice(x.leg + 1));
        moveMarks((m) => (m < a ? null : m - a), len - a, len);
      }
      track = null; noted = marks();
      changed();
      return true;
    },

    /** Une route faite d'un seul long tronçon (fichier GPX, étape d'une course) reçoit des points de passage à ses grands virages : on peut alors la reprendre par morceaux. */
    refine() {
      const l = route().legs;
      if (complete() && l.length === 1 && (!l[0].mode || l[0].mode === 'gpx') && G.lengthOf(l[0].coords) > 500) buildFromPoints(l[0].coords);
    },

    /** Page Parcours : à partir de maintenant, ce qu'on pose, règle ou retire s'annule comme le tracé. */
    watch() {
      noted = marks();
      if (watching) return;
      watching = true;
      for (const e of ['surfaces', 'winds', 'feedZones', 'checkpoints', 'road', 'weather']) store.on(e, note);
    },

    setMode(mode) { route().mode = mode; store.save(); },

    /** Remplace le tracé par une trace GPX (géométrie conservée, points de passage simplifiés). */
    importGpx(parsed) {
      snapshot();
      const r = route();
      r.fixed = null;
      delete r.fiction;
      drop();
      r.name = String(parsed.name || '').trim().slice(0, 60) || PYR.library.defaultRouteName();
      buildFromPoints(parsed.points);
      if (!parsed.hasEle) {
        // altitude absente du fichier : on la demande au service
        r.legs = r.legs.map((l) => Object.assign({}, l, { coords: l.coords.map((c) => [c[0], c[1], null]), status: 'pending' }));
        r.legs.forEach(computeLeg);
      }
      changed();
    },

    /** Indice du tronçon le plus proche d'un point (pour l'insertion). */
    nearestLeg(p) {
      let best = -1, bestD = Infinity;
      route().legs.forEach((leg, i) => {
        const c = leg.coords || [[leg.from.lat, leg.from.lng], [leg.to.lat, leg.to.lng]];
        for (let k = 0; k < c.length; k++) {
          const d = U.haversine(p.lat, p.lng, c[k][0], c[k][1]);
          if (d < bestD) { bestD = d; best = i; }
        }
      });
      return best;
    },

    /** Charge un parcours canonique (défi, course en direct) : il ne sera pas re-lissé. */
    setFixed(geometry) {
      snapshot();
      const r = route();
      const p = PYR.raceData.geometryProfile(geometry);
      if (!r.name) r.name = PYR.library.defaultRouteName();
      r.fixed = { n: geometry.n, step: geometry.step, lat: geometry.lat.slice(), lng: geometry.lng.slice(), ele: geometry.ele.slice() };
      r.waypoints = [{ lat: p.lat[0], lng: p.lng[0] }, { lat: p.lat[p.n - 1], lng: p.lng[p.n - 1] }];
      r.legs = [];
      setStatus('');
      changed();
    },

    get isFixed() { return !!route().fixed; },

    computeMissing,
    rebuildProfile,
    interpolateMissing,
  };

  /** Un autre tracé : rien de ce qui était posé sur l'ancien n'y a sa place (annuler le rend). */
  function drop() {
    moveMarks(() => null, 0, 0);
    track = null; noted = marks();
  }

  /** Les côtes du parcours qui ne sont pas encore classées, de la plus dure à la moins dure. */
  function climbs() {
    const p = store.profile, out = [], taken = store.state.checkpoints.filter((c) => c.type === 'kom').map((c) => ({ start: c.startKm * 1000, end: c.km * 1000 }));
    for (let c; out.length < 12 && (c = PYR.classif.nextClimb(p.ele, p.step, taken));) { taken.push({ start: c.start, end: c.s }); out.push(...PYR.classif.toItems([c])); }
    return out;
  }

  /** Concatène les tronçons, rééchantillonne tous les ~10 m, lisse l'altitude, calcule les statistiques. */
  function rebuildProfile() {
    const fixed = route().fixed;
    if (fixed) {
      const p = PYR.raceData.geometryProfile(fixed);
      store.profile = Object.assign(p, { eleRaw: p.ele, eleMissing: false, fixed: true }, profileStats(p.ele, p.step, p.n));
      store.emit('profile', store.profile);
      return;
    }
    const legs = route().legs;
    if (!legs.length || legs.some((l) => !l.coords || l.coords.length < 2)) {
      store.profile = null;
      store.emit('profile', null);
      return;
    }
    settle();
    const pts = [];
    legs.forEach((l, k) => {
      for (let i = k === 0 ? 0 : 1; i < l.coords.length; i++) pts.push(l.coords[i]);
    });
    // distances cumulées (on supprime les points confondus)
    const lat = [], lng = [], ele = [], dist = [];
    let d = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) {
        const dd = U.haversine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (dd < 0.05) continue;
        d += dd;
      }
      lat.push(pts[i][0]); lng.push(pts[i][1]); ele.push(pts[i][2]); dist.push(d);
    }
    const L = d;
    if (L < 30) {
      store.profile = null;
      store.emit('profile', null);
      return;
    }
    const tmp = lat.map((_, i) => [lat[i], lng[i], ele[i]]);
    const hasEle = interpolateMissing(tmp);
    const eleMissing = !hasEle || legs.some((l) => l.eleMissing);

    const n = Math.round(L / STEP) + 1;
    const step = L / (n - 1);
    const pLat = new Float64Array(n), pLng = new Float64Array(n), raw = new Float32Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const x = i * step;
      while (j < dist.length - 2 && dist[j + 1] < x) j++;
      const span = dist[j + 1] - dist[j];
      const t = span > 0 ? U.clamp((x - dist[j]) / span, 0, 1) : 0;
      pLat[i] = tmp[j][0] + (tmp[j + 1][0] - tmp[j][0]) * t;
      pLng[i] = tmp[j][1] + (tmp[j + 1][1] - tmp[j][1]) * t;
      raw[i] = hasEle ? tmp[j][2] + (tmp[j + 1][2] - tmp[j][2]) * t : 0;
    }
    const smooth = movingAverage(movingAverage(raw, 3), 3);
    store.profile = Object.assign({ n, step, length: L, lat: pLat, lng: pLng, ele: smooth, eleRaw: raw, eleMissing }, profileStats(smooth, step, n));
    store.emit('profile', store.profile);
  }

  /** Statistiques de dénivelé et montées principales. */
  function profileStats(ele, step, n) {
    let up = 0, down = 0, emin = Infinity, emax = -Infinity, gmax = -Infinity, gmin = Infinity;
    for (let i = 0; i < n; i++) {
      if (i > 0) { const de = ele[i] - ele[i - 1]; if (de > 0) up += de; else down -= de; }
      if (ele[i] < emin) emin = ele[i];
      if (ele[i] > emax) emax = ele[i];
    }
    const w = Math.max(1, Math.round(100 / step));
    for (let i = 0; i + w < n; i += 1) {
      const g = (ele[i + w] - ele[i]) / (w * step);
      if (g > gmax) gmax = g;
      if (g < gmin) gmin = g;
    }
    const L = step * (n - 1);
    return {
      stats: { length: L, up, down, emin, emax, gmax: n > w ? gmax : 0, gmin: n > w ? gmin : 0, waypoints: route().waypoints.length },
      climbs: PYR.classif.findClimbs(ele, step), // avec leur catégorie (grand prix de la montagne)
    };
  }

  /** Moyenne glissante centrée (demi-largeur h points). */
  function movingAverage(a, h) {
    const n = a.length, out = new Float32Array(n), pre = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + a[i];
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h);
      out[i] = (pre[hi + 1] - pre[lo]) / (hi - lo + 1);
    }
    return out;
  }

  PYR.routeModel = M;
})(globalThis.PYR = globalThis.PYR || {});
