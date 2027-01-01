// moteur de tournage, dans la page : plans décrits par des fonctions du temps
window.FILM = (() => {
  let A, E, W, P, AN, CEL, def, t = 0, cutN = 0, list = [], H;
  const a = {}, ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const mix = (p, q, k) => Array.isArray(p) ? p.map((v, i) => v + (q[i] - v) * k) : p + (q - p) * k;
  const noise = (t, s) => (Math.sin(t * 1.13 + s * 1.7) + Math.sin(t * 1.87 + s * 2.3) * .7 + Math.sin(t * 3.17 + s * 4.1) * .4) / 2.1;
  const rnd = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const TEAMS = ['#1f5fbf', '#d8262f', '#f2c230', '#1d8a4f', '#262626', '#e8e4dc', '#7a2a8c', '#0b9bb8', '#e0559a', '#2fb3a0'];
  // point du monde, tracé lissé pour que la caméra ne saute pas
  const at = (s, lat, up) => { let x = 0, y = 0, z = 0; const ds = H ? [0] : [-4, -2, 0, 2, 4]; for (const d of ds) { const q = H ? H.at(s, lat, a) : P.sample(s + d, a), l = H ? 0 : lat; x += q.x + q.rx * l; y += q.y; z += q.z + q.rz * l; } const n = ds.length; return [x / n, y / n + up, z / n]; };
  const api = { ss, mix, noise, rnd, TEAMS, at,
    /** peloton : n coureurs, cols de front */
    bunch(n, { cols = 5, row = 1.95, gap = .66, seed = 7, lat0 = 0, names = null, sex = 'm', ds0 = 0, P: pw = 260, pos = 'aero', jitter = 1 } = {}) {
      const R = rnd(seed), L = [];
      for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), c = i % cols, w = cols - 1;
        L.push({ id: 'p' + seed + '_' + i, name: names ? names[i % names.length] : 'Coureur ' + i, color: TEAMS[Math.floor(R() * TEAMS.length)], kind: 'bot', sex, k: R() * 50, j: jitter,
          ds: ds0 - r * row - (c % 2) * row * .45 + (R() - .5) * .35, l0: lat0 + (c - w / 2) * gap + (R() - .5) * .12, P: pw * (.9 + .2 * R()), cp: 290, pos }); }
      return L; },
    me: (o) => Object.assign({ id: 'me', name: 'Toi', color: '#ff6a1a', bikeColor: '#15161a', kind: 'avatar', ds: 0, l0: 0, k: 3, j: .5, P: 300, cp: 300, pos: 'aero', sex: 'm' }, o),
    async init() {
      A = window.VR3R; E = A.engine; W = A.world; P = W.path; H = W.hall ? PYR.velodrome : null;
      AN = await import('/VirtualRide3DRealiste/monde/js/anime.js'); CEL = await import('/VirtualRide3DRealiste/monde/js/celebrations.js');
      api.W = W; api.byName = CEL.byName; api.sEnd = W.route ? W.route.sEnd : 0; api.sStart = W.route ? W.route.sStart : 0;
      A.driver.frame = () => {}; A.driver.focus = () => api.foc; A.director.update = (dt) => api.camera(dt);
      if (A.sound) A.sound.update = () => {}; A.feel.update = () => {};
      E.autoScale = false; if (W.fauna && W.fauna.setCreatures) W.fauna.setCreatures(false);
      // contour lumineux et reflets plus francs, pour le film
      const wrap = (u, f) => { const v = u.value, s0 = v.__proto__.set.bind(v); v.set = (x, y, z) => { const m = H ? [1, 1, 1] : f(); return s0(x * m[0], y * m[1], z * m[2]); }; };
      const warm = () => (def && def.warm !== undefined ? def.warm : 1), W3 = (r, g, b) => () => { const k = warm(); return [1 + (r - 1) * k, 1 + (g - 1) * k, 1 + (b - 1) * k]; };
      wrap(AN.animeU.uAnRim, () => { const k = (def && def.rim) || 1.9; return [k * 1.08, k * .96, k * .74]; });
      wrap(AN.animeU.uAnSun, W3(1.17, 1.0, .74)); wrap(AN.animeU.uAnGlow, W3(1.1, .98, .78)); wrap(AN.animeU.uAnHaz, W3(1.1, .99, .9)); wrap(AN.skyU.uAnLow, W3(1.12, 1.0, .86));
      if (W.surf) {} return { len: W.pyrLen, sStart: api.sStart, sEnd: api.sEnd };
    },
    riders(dt) {
      for (const r of list) {
        const p = def.move ? def.move(r, t, api) || {} : {};
        const s0 = r.s, j = r.j, ds = r.ds + (p.ds || 0) + .22 * j * noise(t * .55, r.k), lat = r.l0 + (p.lat || 0) + .10 * j * noise(t * .9, r.k + 9);
        r.s = def.base(t) + ds; r.v = dt > 0 && s0 !== undefined ? Math.max(.1, (r.s - s0) / dt) : def.v0 || 11;
        if (H) { r.h = Math.max(.15, lat); r.lat = H.offset(r.s, r.h); const lean = api.lean(r.s, r.h, r.v); r.bank = lean; r.hdg = 0; r.down = 0; r.downSide = 1; } else r.lat = lat;
        r.pos = p.pos || r.pos0 || r.pos; if (!r.pos0) r.pos0 = r.pos; r.P = p.P !== undefined ? p.P : r.P; r.standing = r.pos === 'stand'; r.tuck = r.pos === 'tuck';
        r.toLine = p.toLine === undefined ? 1e9 : p.toLine; r.fin = false; r.pl = p.pl || 0;
      }
      A.riders.cel = def.cel ? CEL.byName(def.cel) : 0;
      A.riders.set(list, 'me', dt);
      const m = list.find((r) => r.id === (def.star || 'me')) || list[0];
      api.foc = { s: m.s, lat: m.lat, v: m.v, head: 1.5, stand: 0, shake: 0 }; api.star = m;
    },
    camera(dt) {
      const c = def.cam(t, api), cam = E.camera, ph = A.director.photo || E.photo;
      const p = c.abs || at(...c.c), l = c.labs || at(...c.l);
      const g = H ? -99 : A.director.ground(p[0], p[2]); if (p[1] < g + .35) p[1] = g + .35;
      if (def.smooth) { const k = 1 - Math.exp(-dt * def.smooth); if (cutN > 0 || !api.sp) { api.sp = p.slice(); api.sl = l.slice(); } else { for (let i = 0; i < 3; i++) { api.sp[i] += (p[i] - api.sp[i]) * k; api.sl[i] += (l[i] - api.sl[i]) * k; } } cam.position.set(...api.sp); cam.up.set(0, 1, 0); cam.lookAt(...api.sl); }
      else { cam.position.set(...p); cam.up.set(0, 1, 0); cam.lookAt(...l); }
      const q = c.shake === undefined ? .35 : c.shake, K = 22 / c.mm + .25;
      cam.rotateX(.004 * q * K * noise(t * 5, 1) + .0016 * q * K * noise(t * 17, 4)); cam.rotateY(.004 * q * K * noise(t * 4.3, 2)); cam.rotateZ((c.roll || 0) + .004 * q * K * noise(t * 3.7, 3));
      const fov = 2 * Math.atan(20.25 / (2 * c.mm)) * 180 / Math.PI;
      cam.fov = fov; cam.near = c.near || .2; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      if (ph) { ph.focal = c.mm; ph.aperture = c.f || 5.6; ph.shutter = 1 / 240; ph.distort = 0; ph.focus = c.focus || Math.hypot(...cam.position.toArray().map((v, i) => v - at(api.star.s, H ? api.star.h : api.star.lat, 1)[i])); }
      if (cutN > 0) { cutN--; E.cut = true; A.director.cut = false; if (W.cut) W.cut(); }
      return def.mode || 'chase';
    },
    async load(d) { api.base = d.base;
      def = d; t = -1.6; if (H) { const v = await import('/VirtualRide3DRealiste/monde/js/velodrome.js'); api.lean = v.leanOf; }
      if (!H) { if (d.hour !== undefined) W.atmo.setTime(d.hour); W.atmo.setWeather(d.wx || 'soleil', true); W.weather.rain = 0; W.weather.wet = d.wet || 0; W.weather.snow = 0; }
      list = d.cast(api); for (const r of list) r.s = undefined; A.riders.state.clear(); cutN = 3; api.sp = null;
      if (d.extra) d.extra(api);
      for (let i = 0; i < 24; i++) { api.riders(1 / 15); t += 1 / 15; A.riders.update(1 / 15, E.camera); }
      t = 0; api.riders(0);
      const t0 = performance.now();
      if (!H) for (let k = 0; k < 500 && performance.now() - t0 < 45000; k++) { api.camera(1 / 60); W.update(1 / 60, E.camera); const p = W.terrain.pendingNear(E.camera.position, d.near || 900); if (k > 6 && p.total && !p.left) break; await new Promise((r) => setTimeout(r, 40)); }
      if (W.atmo.settle) { W.atmo.updateEnv(); W.atmo.settle(); }
      cutN = 3; for (let i = 0; i < 3; i++) api.step(1 / 300);
      t = 0; return Math.round(performance.now() - t0);
    },
    step(dt) { t += dt; api.riders(dt); api.camera(dt); A.riders.cameraMode = def.mode || 'chase'; W.mood(api.foc.s); W.update(dt, E.camera); E.render(dt); },
    lite(dt) { t += dt; api.riders(dt); api.camera(dt); W.update(dt, E.camera); },
    frame(dt, q) { api.step(dt); return E.renderer.domElement.toDataURL('image/jpeg', q || .94); },
  };
  return api;
})();
