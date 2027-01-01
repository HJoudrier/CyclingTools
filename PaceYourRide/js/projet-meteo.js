/* author : Hugo Joudrier-Faure */
/* Pace Your Ride, étape Météo (index.html#meteo) : l'air calme, un temps tout prêt, les prévisions du jour et de l'heure du départ, ou un temps réglé à la main ; et ce que
 * ce temps change sur le parcours (où le vent est de face, et le temps gagné ou perdu à puissance égale). Écrit la météo du projet dans la forme que lisent les pages
 * d'édition (store.js, tab-weather.js) : la stratégie, le jeu et le compteur la reprennent. Portions de température, de pluie ou de vent : page Parcours. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, L = PYR.library, Ph = PYR.physics, We = PYR.weather;
  const ICONS = { [trad('Beau temps')]: 'soleil', [trad('Canicule')]: 'chaud', [trad('Grand vent')]: 'vent', [trad('Pluie')]: 'pluie', [trad('Orage')]: 'orage', [trad('Froid')]: 'froid' };
  const fmt = (x, d) => U.fmt(x, d || 0);

  /** Temps de parcours (s) et vent relatif, à puissance constante (85 % de la FTP) ; sans météo (w nul) : air calme à tempC. */
  function ride(profile, setup, ftp, w, tempC) {
    const n = 160, out = [];
    let t = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * (profile.n - 1) / n), b = Math.max(a + 1, Math.floor((i + 1) * (profile.n - 1) / n)), m = (a + b) >> 1, len = (b - a) * profile.step, e = profile.ele ? profile.ele[m] : 0;
      const grade = profile.ele ? U.clamp((profile.ele[b] - profile.ele[a]) / len, -0.25, 0.25) : 0;
      let rho = Ph.airDensity(e, tempC), head = 0, cross = 0, k = 1, crr = 1, vmax = 80 / 3.6;
      if (w) {
        const x = We.at(w, m * profile.step, w.start + t), T = x.T - 0.0065 * (e - x.ele), fx = We.roadEffects(x.wet, T, x.rh, x.gust);
        const rel = (x.wd - U.bearing(profile.lat[a], profile.lng[a], profile.lat[b], profile.lng[b])) * Math.PI / 180;
        rho = Ph.airDensityHumid(e, T, x.rh, x.p); head = x.ws * We.WIND_K * Math.cos(rel); cross = x.ws * We.WIND_K * Math.sin(rel);
        k = We.heatFactor(T, x.rh); crr = fx.crrK; vmax *= fx.vlimK;
      }
      t += len / Math.max(1, Math.min(vmax, Ph.steadySpeed(setup, 0.85 * ftp * k, grade, crr, rho, head, cross)));
      out.push({ lat: profile.lat[a], lng: profile.lng[a], head, len });
    }
    out.push({ lat: profile.lat[profile.n - 1], lng: profile.lng[profile.n - 1], head: 0, len: 0 });
    return { t, pts: out };
  }

  PYR.projetMeteo = function (o) {
    const { S, H, h, svg, ico, link, vignette } = o;
    const M = { busy: false, bad: '', api: null, draft: null };      // api : les dernières prévisions, gardées le temps de la visite quand on essaie un autre temps
    const wx = () => S.p.weather || {}, custom = (w) => w.source === 'custom';
    const key = (startAt) => { const pr = o.profile(); return pr ? We.freshKey(pr, startAt) : ''; };
    /** Prévisions encore valables : même parcours, même départ ; celles du jour de la course viennent avec le parcours, sans date. */
    const fresh = (w) => !!(w.snapshot && !custom(w) && (!w.fetchedFor || w.fetchedFor === key(w.startAt)));
    const dayOf = (w) => !!(w.snapshot && !custom(w) && !w.fetchedFor);
    const when = (at) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(at || '')); return m ? trad`${m[3]}/${m[2]}/${m[1]} à ${+m[4]} h ${m[5]}` : ''; };
    const local = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const tomorrow = () => { const d = new Date(Date.now() + 86400000); d.setHours(9, 0, 0, 0); return local(d); };
    const portions = () => { const c = wx().custom || {}; return [c.temp, c.rain, S.p.winds].reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0); };
    const mild = () => { const T = Number(S.p.env && S.p.env.temperature); return Number.isFinite(T) ? T : 20; };

    const base = (c) => { const a = We.everywhere(c); return { baseT: Number.isFinite(Number(c && c.baseT)) ? Number(c.baseT) : 20, baseRain: a.rain, baseWind: a.wind || { dir: 225, speed: 0, gust: 0 } }; };
    const same = (a, b) => a.baseT === b.baseT && a.baseRain === b.baseRain && a.baseWind.speed === b.baseWind.speed && (!a.baseWind.speed || (a.baseWind.dir === b.baseWind.dir && a.baseWind.gust === b.baseWind.gust));
    const preset = (w) => (custom(w) && !portions() ? We.SKIES.find(([, k]) => same(base(w.custom), k)) : null);

    /** La météo du projet : { on, name, say, icon, old (prévisions à reprendre) }. */
    function sky() {
      const w = wx();
      if (!w.enabled || !(w.snapshot || custom(w))) return { on: false, name: trad('Air calme'), say: trad`Ni vent ni pluie, ${fmt(mild())} °C`, icon: 'calme' };
      if (custom(w)) { const t = L.sky(S.p), p = preset(w); return { on: true, name: p ? p[0] : trad('Réglée à la main'), say: t ? t.text.replace(/^./, (c) => c.toUpperCase()) : '', icon: p ? ICONS[p[0]] : 'nuage' }; }
      if (dayOf(w)) return { on: true, name: trad('Le jour de la course'), say: trad('Relevée sur le parcours'), icon: 'date' };
      if (!fresh(w)) return { on: false, old: true, name: trad('Prévisions à reprendre'), say: trad('Ton parcours a changé depuis'), icon: 'nuage' };
      return { on: true, name: trad('Prévisions'), say: when(w.startAt) ? trad`Départ le ${when(w.startAt)}` : trad('Départ non précisé'), icon: 'nuage' };
    }

    function save(patch, id) {
      const p = H.readProject(), old = p.weather || {};
      if (old.snapshot && !custom(old)) M.api = old;
      p.weather = Object.assign({ source: 'api', startAt: '', snapshot: null, utcOffset: 0, fetchedAt: 0, fetchedFor: '', custom: { baseT: 20, temp: [], rain: [] } }, old, patch);
      M.bad = ''; M.draft = null;
      if (id) o.focus(id);
      if (H.saveProject(p)) H.render();
    }
    /** Un temps partout pareil ; son instantané est construit sur le tracé par les pages qui calculent (tab-weather.js, syncCustom). */
    function useSky(k, id) {
      const c = Object.assign({ temp: [], rain: [] }, wx().custom, { baseT: k.baseT });
      if (k.baseRain > 0) c.baseRain = k.baseRain; else delete c.baseRain;
      if (k.baseWind.speed > 0) c.baseWind = Object.assign({}, k.baseWind); else delete c.baseWind;
      save({ enabled: true, source: 'custom', custom: c, snapshot: null, fetchedAt: 0, fetchedFor: '' }, id);
    }
    const useApi = (w, id) => save({ enabled: true, source: 'api', startAt: w.startAt, snapshot: w.snapshot, utcOffset: w.utcOffset || 0, fetchedAt: w.fetchedAt || 0, fetchedFor: w.fetchedFor || '' }, id);

    async function forecast(startAt) {
      const pr = o.profile();
      if (M.busy || !pr) return;
      if (!startAt) { M.bad = trad('Indique le jour et l’heure du départ.'); H.render(); return; }
      M.busy = true; M.bad = ''; M.date = startAt; o.focus('previsions'); H.render();
      try {
        const r = await PYR.services.fetchWeather(We.stationsFor(pr), startAt);
        M.busy = false;
        useApi({ startAt, snapshot: r.snapshot, utcOffset: r.utcOffset, fetchedAt: Date.now(), fetchedFor: key(startAt) }, 'previsions');
      } catch (e) {
        M.busy = false; M.bad = /^(Les prévisions|Open-Meteo ne|Pas de|Indique|Forecasts do|Open-Meteo does|No forecast|(First )?[Ss]et the)/.test(e.message || '') ? e.message : trad('Prévisions indisponibles pour l’instant. Vérifie ta connexion, puis réessaie.');
        o.focus('previsions'); H.render();
      }
    }

    /* ---------- ce que ce temps change ---------- */

    /** L'instantané à lire sur le parcours : celui des prévisions, ou celui du temps réglé à la main. */
    function snapshot(k) {
      const w = wx(), pr = o.profile();
      if (!pr) return null;
      if (k) return We.fromCustom(pr, Object.assign({}, w.custom, k), S.p.winds, {});
      if (!w.enabled) return null;
      return custom(w) ? We.fromCustom(pr, w.custom, S.p.winds, {}) : fresh(w) ? w.snapshot : null;
    }
    /** Le tracé vu de dessus, coloré par le vent. */
    function mapOf(pts, snap) {
      const k = Math.cos(pts[0].lat * Math.PI / 180), X = pts.map((p) => p.lng * k), Y = pts.map((p) => -p.lat), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, ht = Math.max(...Y) - y0, z = 84 / Math.max(w, ht, 1e-9);
      const at = (i) => `${(8 + (84 - w * z) / 2 + (X[i] - x0) * z).toFixed(1)} ${(8 + (84 - ht * z) / 2 + (Y[i] - y0) * z).toFixed(1)}`, parts = [];
      const col = (v) => (v > 0.7 ? 'face' : v < -0.7 ? 'dos' : 'cote');
      for (let i = 0; i < pts.length - 1; i++) { const c = snap ? col(pts[i].head) : 'cote', last = parts[parts.length - 1]; if (last && last.c === c) last.d += ` L${at(i + 1)}`; else parts.push({ c, d: `M${at(i)} L${at(i + 1)}` }); }
      return h('div', { class: 'plan-vent' }, svg('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': trad('Ton parcours vu de dessus, coloré selon le vent') }, ...parts.map((p) => svg('path', { d: p.d, class: p.c }))));
    }
    /** Le vent au départ : sa flèche (vers où il souffle), sa vitesse, sa provenance. */
    function windOf(snap) {
      const x = snap && We.at(snap, 0, snap.start);
      return x && x.ws >= 0.5 ? h('p', { class: 'souffle', title: trad('Au départ, à hauteur de cycliste') }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', style: `transform:rotate(${Math.round(x.wd + 180)}deg)` }, svg('path', { d: 'M12 3l6 9h-4v9h-4v-9H6z' })), `${fmt(x.ws * We.WIND_K * 3.6)} km/h, vent ${We.FROM[Math.round(x.wd / 45) % 8][1]}`) : null;
    }
    function effect(k) {
      const pr = o.profile();
      if (!pr) return h('section', { class: 'bloc effet', id: 'effet' }, h('p', null, trad('Choisis un parcours pour voir ce que la météo y change.')), h('button', { type: 'button', class: 'second', onclick: () => o.open('parcours') }, trad('Choisir un parcours')));
      const st = o.full(S.p), setup = o.setupOf(st), ftp = Number(st.rider.ftp) || 200, snap = snapshot(k), calm = ride(pr, setup, ftp, null, mild()), r = snap ? ride(pr, setup, ftp, snap, mild()) : calm;
      const d = Math.round((r.t - calm.t) / 5) * 5, L0 = r.pts.reduce((a, p) => a + p.len, 0), part = (f) => Math.round(100 * r.pts.reduce((a, p) => a + (f(p.head) ? p.len : 0), 0) / L0), face = part((v) => v > 0.7), dos = part((v) => v < -0.7);
      const big = !snap ? trad('Air calme') : Math.abs(d) < 5 ? trad('Presque rien') : `${d > 0 ? '+' : '−'} ${U.fmtDuration(Math.abs(d))}`;
      return h('section', { class: 'bloc effet', id: 'effet', 'aria-label': trad('Ce que la météo change') }, mapOf(r.pts, snap),
        h('div', { role: 'status' }, h('strong', null, big), h('p', null, snap ? trad`environ, par rapport à l’air calme à ${fmt(mild())} °C, à puissance égale.` : trad`${fmt(mild())} °C, ni vent ni pluie : rien ne te pousse, rien ne te retient.`),
          windOf(snap), face + dos > 0 ? h('p', { class: 'vents' }, h('span', { class: 'face' }, trad`Vent de face ${face} %`), h('span', { class: 'dos' }, trad`Vent de dos ${dos} %`)) : null));
    }
    function preview(k) { const el = document.getElementById('effet'); if (el) el.replaceWith(effect(k)); }

    /* ---------- la page ---------- */

    function tile(t) {
      return h('button', { type: 'button', 'data-o': t.id, 'aria-pressed': String(!!t.on), onclick: t.act }, vignette({ icon: t.icon }), h('span', null, h('b', null, t.name), h('small', null, t.say)));
    }
    function forecastBox() {
      const w = wx(), pr = o.profile(), on = !!w.enabled && !custom(w) && !dayOf(w) && fresh(w), old = !!w.enabled && !custom(w) && !!w.snapshot && !fresh(w);
      const back = !on && M.api && M.api.fetchedFor && M.api.fetchedFor === key(M.api.startAt) ? M.api : !on && w.snapshot && w.fetchedFor && fresh(w) ? w : null;
      const input = h('input', { type: 'datetime-local', id: 'depart', value: M.date || w.startAt || tomorrow(), min: '1940-01-02T00:00', max: local(new Date(Date.now() + 15 * 86400000)), disabled: !pr, onchange: () => { M.date = input.value; if (on) forecast(input.value); } });
      const go = () => { if (back && back.startAt === input.value) useApi(back, 'previsions'); else forecast(input.value); };
      return h('form', { class: 'bloc' + (on ? ' mis' : ''), onsubmit: (e) => { e.preventDefault(); go(); } },
        h('b', null, on ? trad('Les prévisions, utilisées') : trad('Les prévisions')), h('p', null, trad('Vent, pluie et température heure par heure, là où tu passes. Une date passée donne le temps qu’il a fait.')),
        h('div', { class: 'ligne' }, h('label', { class: 'champ', for: 'depart' }, h('span', null, trad('Départ, heure du lieu')), input), h('button', { type: 'submit', class: on ? 'second' : 'blanc', 'data-o': 'previsions', disabled: !pr }, M.busy ? trad('Un instant…') : on ? trad('Actualiser') : back ? trad('Utiliser') : trad('Prendre les prévisions'))),
        M.bad ? h('p', { class: 'rappel', role: 'alert' }, M.bad) : old ? h('p', { class: 'rappel' }, trad('Ton parcours a changé depuis ces prévisions : reprends-les.')) : null);
    }
    function handBox() {
      const w = wx(), k = Object.assign({}, M.draft || base(w.custom)), on = !!w.enabled && custom(w) && !preset(w), n = portions();
      const slider = (id, text, val, a, b, step, say, set) => {
        const out = h('output', { for: id }, say(val));
        const el = h('input', { type: 'range', id, 'data-o': id, min: a, max: b, step, value: Math.min(b, Math.max(a, val)), 'aria-valuetext': say(val), oninput: () => { set(Number(el.value)); out.textContent = say(Number(el.value)); el.setAttribute('aria-valuetext', out.textContent); M.draft = k; preview(k); }, onchange: () => { set(Number(el.value)); useSky(k, id); } });
        return h('label', { class: 'glisse', for: id }, h('span', null, text), out, el);
      };
      const gust = (v) => (v >= 15 ? Math.round(v * 1.5) : v);
      const rain = (v) => (v <= 0 ? trad('aucune') : `${v < 1 ? trad('bruine') : v < 3 ? trad('faible') : v < 7 ? trad('soutenue') : trad('forte')}, ${fmt(v, 1)} mm/h`);
      const cell = (i) => { const [deg, text] = We.FROM[i]; return h('button', { type: 'button', 'data-o': 'vent-' + deg, 'aria-pressed': String(k.baseWind.speed > 0 && Math.round(k.baseWind.dir / 45) % 8 === i), 'aria-label': trad`Vent ${text}`, onclick: () => { const speed = k.baseWind.speed || 20; useSky(Object.assign(k, { baseWind: { dir: deg, speed, gust: k.baseWind.speed ? k.baseWind.gust : gust(speed) } }), 'vent-' + deg); } }, We.compass(deg)); };
      return h('section', { class: 'bloc' + (on ? ' mis' : ''), 'aria-label': trad('Régler le temps à la main') }, h('b', null, on ? trad('Ton réglage, utilisé') : trad('Ou règle-le toi-même')),
        slider('m-temp', trad('Température'), k.baseT, -10, 45, 1, (v) => `${fmt(v)} °C`, (v) => { k.baseT = v; }),
        slider('m-pluie', trad('Pluie'), k.baseRain, 0, 15, 0.5, rain, (v) => { k.baseRain = v; }),
        slider('m-vent', trad('Vent'), k.baseWind.speed, 0, 80, 1, (v) => (v ? `${fmt(v)} km/h` : trad('aucun')), (v) => { k.baseWind = { dir: k.baseWind.dir, speed: v, gust: gust(v) }; }),
        h('div', { class: 'rose', role: 'group', 'aria-label': trad('D’où vient le vent') }, h('span', null, trad('Il vient du')), ...[0, 1, 2, 3, 4, 5, 6, 7].map(cell)),
        n ? h('p', null, trad`${n} portion${n > 1 ? 's' : ''} du parcours ${n > 1 ? trad('ont') : trad('a')} déjà un autre temps.`) : null,
        link(n ? trad('Modifier ces portions sur la carte') : trad('Un autre temps par endroits, sur la carte'), `${H.PAGE.route}#meteo`));
    }
    function page() {
      const w = wx(), now = sky(), day = dayOf(w) ? w : M.api && dayOf(M.api) ? M.api : null, p = preset(w);
      const tiles = [{ id: 'calme', name: trad('Air calme'), say: trad`Ni vent ni pluie, ${fmt(mild())} °C`, icon: 'calme', on: !now.on && !now.old, act: () => save({ enabled: false }, 'calme') }];
      if (day) tiles.push({ id: 'jour', name: trad('Le jour de la course'), say: trad('Relevée sur le parcours'), icon: 'date', on: now.on && dayOf(w), act: () => useApi(day, 'jour') });
      for (const [name, k] of We.SKIES) tiles.push({ id: 'ciel-' + name, name, say: `${k.baseT} °C, ${k.baseRain ? trad`pluie, vent ${k.baseWind.speed} km/h` : trad`vent ${k.baseWind.speed} km/h`}`, icon: ICONS[name], on: !!w.enabled && p && p[0] === name, act: () => useSky(k, 'ciel-' + name) });
      const fx = effect(M.draft), list = [h('div', { class: 'ciels' }, tiles.map(tile)), forecastBox(), handBox()];
      return { title: trad('La météo'), kind: 'meteo', extra: o.low() ? null : fx, list: o.low() ? [fx, ...list] : list };
    }

    return { sky, page };
  };
  PYR.projetMeteo.ride = ride;      // testé dans tests/weather.test.js
})(globalThis.PYR = globalThis.PYR || {});
