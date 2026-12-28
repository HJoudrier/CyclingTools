/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — l'éditeur de parcours : on touche la carte, la route se trace en suivant les rues ; dessous, le profil et un curseur pour y poser
 * un sprint, une côte, un secteur pavé, ou faire commencer et finir le parcours là. Le tracé lui-même est dans jouer-trace.js (sans DOM).
 *   PYR.jouerCarte.open({ item, from, done, closed })   // item : le parcours à modifier (null : un nouveau) ; from : où ouvrir la carte ; done(élément enregistré)
 * Au clavier et à la manette : la carte se déplace avec les flèches, Entrée ou A pose un point sous la croix du milieu, B en sort. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, S = PYR.services, E = PYR.jouerEditeur, L = globalThis.L, { h, svg, $ } = D, fmt = U.fmt;
  const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const MAPS = [
    ['Plan', 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 20, attribution: OSM + ' &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>' }],
    ['Relief', 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxZoom: 17, attribution: OSM + ', SRTM, <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a>' }],
    ['Photo', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagerie &copy; Esri' }],
  ];
  const WAYS = [['fastbike', 'Route'], ['lowtraffic', 'Peu de trafic'], ['trekking', 'Gravel'], ['straight', 'Tout droit']];
  const SURF = [['cobbles', 'Pavés'], ['cobbles_hard', 'Pavés difficiles'], ['gravel_hard', 'Gravier'], ['dirt', 'Terre'], ['rough', 'Route abîmée']];
  const CATS = [['4', '4ᵉ catégorie'], ['3', '3ᵉ catégorie'], ['2', '2ᵉ catégorie'], ['1', '1ʳᵉ catégorie'], ['hc', 'Hors catégorie']];
  const MIN = 500;                                     // plus court, ce n'est pas une course
  const css = (g) => `rgb(${PYR.routeThumb.gradeColor(g).map((c) => Math.round(255 * c)).join(',')})`;
  const icon = (d) => svg('svg', { class: 'ico', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d }));
  const I = { undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', here: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 7a5 5 0 100 10 5 5 0 000-10z', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5' };

  /** Portions du profil d'une même couleur de pente : [de, à, couleur], lissées sur 200 m. */
  function slopes(p) {
    const out = [], w = Math.max(1, Math.round(100 / p.step));
    for (let i = 0; i < p.n - 1; i++) {
      const a = Math.max(0, i - w), b = Math.min(p.n - 1, i + w), c = css(p.ele ? (p.ele[b] - p.ele[a]) / ((b - a) * p.step) : 0), last = out[out.length - 1];
      if (last && last[2] === c) last[1] = i + 1; else out.push([i, i + 1, c]);
    }
    return out;
  }
  /** Des portions fines sont fondues : la pente change de couleur, pas la route qui scintille. */
  const merged = (list, n) => list.reduce((o, s) => { const l = o[o.length - 1]; if (l && s[1] - s[0] < n) l[1] = s[1]; else o.push(s.slice()); return o; }, []);

  function open({ item, from, done, closed }) {
    const own = E.mine('route', item), name = h('input', { type: 'text', class: 'nom', maxlength: 60, value: item ? E.plainName(item) : '', placeholder: 'Nom du parcours', autocomplete: 'off', 'aria-label': 'Nom du parcours', oninput: () => { named = true; } });
    let named = false, map = null, cursor = -1, base = 0, tiles = null, drawn = null, dot = null, warned = 0;
    const T = PYR.jouerTrace.create(item ? (item.demo ? Object.assign({}, item.data, { route: Object.assign({}, item.data.route, { fiction: true }) }) : item.data) : null, { route: S.route, fill: S.completeElevations, changed: () => refresh(), warn: (w) => { if (Date.now() - warned < 4000) return; warned = Date.now(); D.toast(w === 'route' ? 'Le calcul de la route ne répond pas : ce tronçon est tracé tout droit.' : 'Altitude indisponible : une partie du parcours sera plate.', 'error'); } });

    /* ---------- la page ---------- */

    const canvas = h('div', { class: 'plan', tabindex: 0, role: 'application', 'aria-label': 'Carte : les flèches la déplacent, Entrée pose un point au milieu' }), cross = h('i', { class: 'croix', 'aria-hidden': 'true' });
    const tool = (k, label, act) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: act }, icon(I[k]));
    const undo = tool('undo', 'Annuler', () => T.undo()), redo = tool('redo', 'Rétablir', () => T.redo());
    const bar = h('div', { class: 'outils' }, undo, redo, tool('fit', 'Voir tout le parcours', () => fit()), tool('here', 'Autour de moi', locate), tool('layers', 'Changer de fond : plan, relief, photo', () => layer((base + 1) % MAPS.length)));
    const tip = h('p', { class: 'astuce', 'aria-live': 'polite' }), found = h('div', { class: 'trouves' });
    const where = h('input', { type: 'search', placeholder: 'Ville, col, adresse', 'aria-label': 'Chercher un lieu', enterkeyhint: 'search' });
    const find = h('form', { class: 'lieu', onsubmit: search }, where, h('button', { type: 'submit', class: 'filtre' }, 'Chercher'));
    const ways = E.segs(WAYS, () => T.mode, (m) => { T.mode = m; });
    const btn = (text, act, cls) => h('button', { type: 'button', class: 'filtre' + (cls || ''), onclick: act }, text);
    const gpx = h('input', { type: 'file', accept: '.gpx,application/gpx+xml', hidden: true, onchange: () => { const f = gpx.files[0]; gpx.value = ''; if (f) importGpx(f); } });
    const loop = btn('Fermer la boucle', () => T.close()), back = btn('Inverser le sens', () => T.reverse()), wipe = btn('Tout effacer', async () => { if (await E.ask('Effacer tout le tracé ?', 'Effacer')) T.clear(); });
    const range = h('input', { type: 'range', min: 0, max: 1000, step: 1, value: '0', 'aria-label': 'Endroit du parcours', oninput: () => { cursor = Number(range.value) / 1000 * T.length; point(); } });
    const graph = svg('svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }), strip = h('div', { class: 'profil' }, graph, range), sum = h('p', { class: 'bilan', 'aria-live': 'polite' });
    const at = h('h3'), put = h('div', { class: 'cases' },
      btn('Sprint', () => T.marks((m) => { m.checkpoints.push({ id: U.uid(), type: 'sprint', km: km(cursor) }); })), btn('Sommet de côte', summit),
      btn('Secteur pavé', () => T.marks((m) => { const a = Math.min(cursor, Math.max(0, T.length - 1000)); m.surfaces.push({ id: U.uid(), startKm: km(a), endKm: km(Math.min(T.length, a + 1000)), surface: 'cobbles', factor: 2.2 }); })),
      btn('Commencer ici', () => { T.cut(cursor, 'avant'); cursor = 0; point(); }), btn('Finir ici', () => { T.cut(cursor, 'apres'); cursor = T.length; point(); }));
    const climbs = btn('Trouver les côtes', () => { const c = T.climbs(); if (c.length) T.marks((m) => { m.checkpoints.push(...c); }); else D.toast('Aucune autre côte à classer sur ce parcours.'); });
    const list = h('div', { class: 'poses' }), placed = h('section', null, h('h3', null, 'Sur le parcours'), list, climbs), here = h('section', { class: 'ici' }, at, put);
    const body = h('div', { class: 'corps' }, h('section', null, find, found), h('section', null, h('h3', null, 'La route suit'), ways, h('div', { class: 'cases' }, loop, back, btn('Ouvrir un GPX', () => gpx.click()), wipe, gpx)), here, placed);
    const go = h('button', { type: 'button', class: 'voir', onclick: async () => {
      if (T.pending || T.length < MIN) return;
      go.disabled = true;
      try { const it = await E.save('route', item, name.value.trim() || PYR.library.defaultRouteName(), T.data('')); box.quit(true); done(it); } catch (e) { D.toast('Le parcours n’a pas pu être enregistré.', 'error'); refresh(); }
    } });
    const box = E.page({ cls: 'carte-page', title: item ? (own ? 'Modifier le parcours' : 'Ta copie') : 'Nouveau parcours', head: name, body: h('div', { class: 'atelier' }, h('div', { class: 'scene' }, canvas, cross, bar, tip), h('div', { class: 'dessous' }, sum, strip), body), foot: [btn('Annuler', () => box.quit()), go],
      dirty: () => named || T.canUndo, closed: () => { if (map) map.remove(); map = null; if (closed) closed(); } });

    /* ---------- la carte ---------- */

    map = L.map(canvas, { zoomControl: false, zoomSnap: 0.5, keyboard: true, attributionControl: true });
    map.attributionControl.setPrefix(false);
    const roads = L.layerGroup().addTo(map), signs = L.layerGroup().addTo(map), pins = L.layerGroup().addTo(map);
    function layer(i) { base = i; const old = tiles; tiles = L.tileLayer(MAPS[i][1], Object.assign({ crossOrigin: true }, MAPS[i][2])).addTo(map); tiles.bringToBack(); if (old) old.remove(); canvas.classList.toggle('sombre', i === 2); }
    layer(0);
    const line = () => T.legs.flatMap((l) => (l.coords || []).map((c) => [c[0], c[1]]));
    function fit() { const l = line().concat(T.wps.map((w) => [w.lat, w.lng])); if (l.length > 1) map.fitBounds(L.latLngBounds(l), { padding: [36, 36], maxZoom: 16, animate: false }); else if (l.length) map.setView(l[0], 14); }
    map.setView(from || [46.6, 2.5], from ? 13 : 6); if (T.wps.length) fit();
    map.on('click', (e) => T.add(e.latlng));
    const pan = (key) => { const d = { left: [-90, 0], right: [90, 0], up: [0, -90], down: [0, 90] }[key]; if (d) map.panBy(d); return !!d; };
    canvas.addEventListener('keydown', (e) => { if (e.target === canvas && e.key === 'Enter') { e.preventDefault(); T.add(map.getCenter()); } });
    canvas.padKey = (key) => { if (key === 'A') T.add(map.getCenter()); else if (key === 'B') name.focus(); else return pan(key); return true; };

    const pin = (cls, size) => L.divIcon({ className: 'epingle ' + cls, iconSize: [size, size], html: '<i></i>' });
    /** Un point de passage : on le glisse, ou on le touche pour ce qu'il propose. */
    function waypoint(w, i, n) {
      const cls = i === 0 ? 'depart' : i === n - 1 ? 'arrivee' : 'passage', label = i === 0 ? 'Départ' : i === n - 1 ? 'Arrivée' : `Point ${i}`;
      const m = L.marker([w.lat, w.lng], { icon: pin(cls, 40), draggable: true, title: label, alt: label, zIndexOffset: i === 0 || i === n - 1 ? 500 : 0 }).addTo(pins);
      m.on('dragend', () => T.move(i, m.getLatLng()));
      const act = (text, fn) => h('button', { type: 'button', class: 'filtre', onclick: () => { map.closePopup(); fn(); } }, text);
      m.bindPopup(() => h('div', { class: 'bulle' }, h('b', null, label), i === 0 && n > 1 ? act('Fermer la boucle', () => T.close()) : null, act('Supprimer ce point', () => T.drop(i))), { closeButton: false, minWidth: 176, offset: [0, -6] });
    }
    function draw() {
      const shown = drawn; drawn = { wps: T.wps, legs: T.legs, ready: T.legs.filter((l) => l.coords).length };
      if (shown && shown.wps === drawn.wps && shown.legs === drawn.legs && shown.ready === drawn.ready) return;
      roads.clearLayers(); pins.clearLayers();
      const p = T.profile(), all = line();
      if (all.length) L.polyline(all, { color: '#181428', weight: 9, opacity: 0.9, interactive: false }).addTo(roads);
      if (p) for (const [a, b, c] of merged(slopes(p), 12)) L.polyline(Array.from({ length: b - a + 1 }, (_, k) => [p.lat[a + k], p.lng[a + k]]), { color: c, weight: 5, lineCap: 'butt', interactive: false }).addTo(roads);
      T.legs.forEach((l, i) => { if (!l.coords) L.polyline([[T.wps[i].lat, T.wps[i].lng], [T.wps[i + 1].lat, T.wps[i + 1].lng]], { color: '#fc5b0c', weight: 4, dashArray: '4 10', interactive: false }).addTo(roads); });
      if (all.length) L.polyline(all, { weight: 24, opacity: 0, bubblingMouseEvents: false }).on('click', (e) => { L.DomEvent.stop(e); T.split(e.latlng); }).addTo(roads);
      T.wps.forEach((w, i) => waypoint(w, i, T.wps.length));
    }

    /* ---------- le profil et ce qui est posé ---------- */

    const km = (m) => Math.round(m) / 1000, place = (p, m) => { const i = U.clamp(Math.round(m / p.step), 0, p.n - 1); return [p.lat[i], p.lng[i]]; };
    function profile(p) {
      D.clear(graph); signs.clearLayers();
      if (!p) return;
      let lo = 0, up = 1; if (p.ele) { lo = Math.min(...p.ele); up = Math.max(Math.max(...p.ele) - lo, 60); }
      const X = (i) => (i / (p.n - 1) * 1000).toFixed(1), Y = (i) => (88 - (p.ele ? (p.ele[i] - lo) / up : 0) * 72).toFixed(1), jump = Math.max(1, Math.floor(p.n / 800));
      for (const [a, b, c] of merged(slopes(p), Math.max(3, Math.round(p.n / 220)))) { let d = `M${X(a)} 100L${X(a)} ${Y(a)}`; for (let i = a + jump; i < b; i += jump) d += `L${X(i)} ${Y(i)}`; graph.append(svg('path', { d: `${d}L${X(b)} ${Y(b)}L${X(b)} 100Z`, fill: c })); }
      const T1000 = p.length / 1000;
      for (const s of T.list.surfaces) {
        graph.append(svg('rect', { x: s.startKm / T1000 * 1000, width: Math.max(3, (s.endKm - s.startKm) / T1000 * 1000), y: 92, height: 8, class: 'pave' }));
        const a = Math.round(s.startKm * 1000 / p.step), b = Math.min(p.n - 1, Math.round(s.endKm * 1000 / p.step)); if (b > a) L.polyline(Array.from({ length: b - a + 1 }, (_, k) => [p.lat[a + k], p.lng[a + k]]), { color: '#fff', weight: 5, dashArray: '2 8', interactive: false }).addTo(signs);
      }
      for (const c of T.list.checkpoints) {
        graph.append(svg('path', { d: `M${c.km / T1000 * 1000} 8V100`, class: c.type }));
        L.marker(place(p, c.km * 1000), { interactive: false, icon: L.divIcon({ className: 'panneau ' + c.type, iconSize: [0, 0], html: `<span>${c.type === 'sprint' ? 'Sprint' : (CATS.find((x) => x[0] === String(c.cat)) || CATS[0])[1].replace(' catégorie', '').replace('Hors', 'HC')}</span>` }) }).addTo(signs);
      }
    }
    /** Le curseur du profil, et le même endroit sur la carte. */
    function point() {
      const p = T.profile(); if (dot) { dot.remove(); dot = null; }
      here.hidden = strip.hidden = !p; if (!p) return;
      if (cursor < 0) cursor = p.length / 2;
      cursor = Math.min(cursor, p.length); range.value = String(Math.round(cursor / p.length * 1000));
      const i = U.clamp(Math.round(cursor / p.step), 0, p.n - 1), w = Math.max(1, Math.round(50 / p.step)), a = Math.max(0, i - w), b = Math.min(p.n - 1, i + w), g = p.ele ? (p.ele[b] - p.ele[a]) / ((b - a) * p.step) * 100 : 0;
      at.textContent = `Au km ${fmt(cursor / 1000, 1)}` + (p.ele ? ` : ${fmt(p.ele[i])} m, ${g < -0.5 ? 'descente' : 'pente'} à ${fmt(Math.abs(g), 0)} %` : '');
      range.setAttribute('aria-valuetext', at.textContent);
      const inside = cursor > 100 && cursor < p.length - 100; Array.from(put.children).forEach((x, k) => { x.disabled = k === 0 ? !inside : k === 1 ? cursor < 100 : k > 2 ? !inside || (k === 3 ? p.length - cursor : cursor) < MIN : false; });
      if (map) dot = L.marker(place(p, cursor), { icon: pin('curseur', 22), interactive: false, zIndexOffset: 900 }).addTo(map);
    }
    /** La côte dont le sommet est ici : son pied est celui de la montée qui y mène, sinon un kilomètre plus bas. */
    function summit() {
      const p = T.profile(), c = p.ele ? PYR.classif.findClimbs(p.ele, p.step).find((x) => x.start < cursor - 200 && x.end > cursor - 300) : null, foot = c ? c.start : Math.max(0, cursor - 1000), alt = (m) => p.ele[U.clamp(Math.round(m / p.step), 0, p.n - 1)];
      const cat = p.ele ? PYR.classif.catFor(cursor - foot, Math.max(0, alt(cursor) - alt(foot)), alt(cursor)).cat : null;
      T.marks((m) => { m.checkpoints.push({ id: U.uid(), type: 'kom', km: km(cursor), startKm: km(foot), cat: cat || '4' }); });
    }
    function rows() {
      D.clear(list);
      const edit = (id, fn) => T.marks((m) => { for (const k of ['checkpoints', 'surfaces']) { const i = m[k].findIndex((x) => x.id === id); if (i >= 0) fn(m[k][i], m[k], i); } });
      const num = (it, k, label, lo, hi) => h('label', null, label, h('input', { type: 'number', inputmode: 'decimal', step: 0.1, value: String(Math.round(it[k] * 100) / 100), onchange: (e) => { const v = Number(e.target.value); edit(it.id, (x) => { x[k] = U.clamp(Number.isFinite(v) ? v : it[k], lo, hi); }); } }), ' km');
      const pick = (it, k, opts, label) => { const s = h('select', { 'aria-label': label, onchange: () => edit(it.id, (x) => { x[k] = s.value; if (k === 'surface') { const f = PYR.physics.SURFACES.find((q) => q.id === s.value); if (f && f.f) x.factor = f.f; } }) }, (opts.some((o) => o[0] === String(it[k])) ? opts : opts.concat([[String(it[k]), 'Autre']])).map(([v, t]) => h('option', { value: v }, t))); s.value = String(it[k]); return s; };
      const drop = (it, what) => h('button', { type: 'button', class: 'lien', 'aria-label': `Retirer ${what}`, onclick: () => edit(it.id, (x, all, i) => all.splice(i, 1)) }, 'Retirer'), end = T.length / 1000;
      for (const c of T.list.checkpoints) list.append(c.type === 'sprint' ? h('div', { class: 'pose' }, h('b', null, 'Sprint'), num(c, 'km', 'au', 0.1, end), drop(c, 'ce sprint'))
        : h('div', { class: 'pose' }, h('input', { type: 'text', maxlength: 40, value: c.name || '', placeholder: 'Nom de la côte', 'aria-label': 'Nom de la côte', onchange: (e) => edit(c.id, (x) => { x.name = e.target.value.trim(); }) }), pick(c, 'cat', CATS, 'Catégorie'), num(c, 'km', 'sommet au', 0.1, end), drop(c, 'cette côte')));
      for (const s of T.list.surfaces) list.append(h('div', { class: 'pose' }, pick(s, 'surface', SURF, 'Revêtement'), num(s, 'startKm', 'du', 0, Math.max(0, s.endKm - 0.1)), num(s, 'endKm', 'au', s.startKm + 0.1, end), drop(s, 'ce secteur')));
      if (!list.firstChild) list.append(h('p', null, 'Rien pour l’instant. Place le curseur sous la carte, puis ajoute un sprint, une côte ou un secteur.'));
    }

    /* ---------- actions ---------- */

    async function search(e) {
      e.preventDefault(); const q = where.value.trim(); if (!q) return;
      D.clear(found).append(h('p', null, 'Recherche…'));
      let l = []; try { l = await S.geocode(q); } catch (x) { if (map) D.clear(found).append(h('p', null, 'La recherche ne répond pas : vérifie ta connexion.')); return; }
      if (!map) return;
      D.clear(found).append(...(l.length ? l.slice(0, 5).map((r) => h('button', { type: 'button', onclick: () => { map.setView([r.lat, r.lng], 14); D.clear(found); canvas.focus({ preventScroll: true }); } }, h('b', null, r.label), r.sub ? h('small', null, r.sub) : null)) : [h('p', null, 'Aucun lieu de ce nom.')]));
    }
    function locate() {
      if (!navigator.geolocation) { D.toast('La position n’est pas disponible sur cet appareil.', 'error'); return; }
      navigator.geolocation.getCurrentPosition((g) => { if (map) map.setView([g.coords.latitude, g.coords.longitude], 14); }, () => D.toast('Position refusée ou introuvable. Cherche plutôt ta ville.', 'error'), { timeout: 10000, maximumAge: 60000 });
    }
    async function importGpx(f) {
      try {
        const g = S.parseGpx(await D.readFile(f)), pts = g.points;
        if (T.wps.length && !await E.ask('Remplacer le tracé par ce fichier ?', 'Remplacer')) return;
        if (!g.hasEle) { D.toast('Pas d’altitude dans ce fichier : je la cherche…'); try { await S.completeElevations(pts); } catch (e) { D.toast('Altitude indisponible : le parcours sera plat.', 'error'); } }
        if (!map) return;
        T.load(pts); if (!name.value.trim() && g.name) { name.value = g.name.slice(0, 60); } fit();
      } catch (e) { D.toast(e.message || 'Fichier GPX illisible.', 'error'); }
    }
    function refresh() {
      if (!map) return;
      const p = T.profile(), n = T.wps.length, short = p && T.length < MIN;
      draw(); profile(p); point(); rows();
      undo.disabled = !T.canUndo; redo.disabled = !T.canRedo; loop.disabled = n < 2; back.disabled = !p; wipe.disabled = !n; climbs.hidden = !p || !p.ele; placed.hidden = !p;
      tip.textContent = n === 0 ? 'Touche la carte pour poser le départ.' : n === 1 ? 'Touche le point suivant : la route se trace toute seule.' : n === 2 && !T.pending && !item ? 'Continue, ou touche la route pour y ajouter un point à déplacer.' : ''; tip.hidden = !tip.textContent;
      sum.textContent = T.pending ? 'La route se calcule…' : p ? `${fmt(p.length / 1000, 1)} km` + (p.ele ? `, ${fmt(PYR.library.routeAscent(T.data('')))} m à grimper` : ', sans altitude') : '';
      go.disabled = !p || !!T.pending || short; go.textContent = T.pending ? 'La route se calcule…' : short || !p ? `Trace au moins ${MIN} m` : own || !item ? 'Enregistrer' : 'Enregistrer ma copie';
      box.classList.toggle('vide', !p);
    }
    refresh();
    new ResizeObserver(() => { if (map) map.invalidateSize({ pan: false }); }).observe(canvas);
    canvas.focus({ preventScroll: true });
    return { box, trace: T, get map() { return map; } };
  }

  PYR.jouerCarte = { open };
})(globalThis.PYR = globalThis.PYR || {});
