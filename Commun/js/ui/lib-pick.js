/* author : Hugo Joudrier-Faure */
/* PaceYourRide — choisir un parcours dans la bibliothèque, de la même façon dans Pace Your Ride et dans Rouler : un carrousel (le tracé sur la carte en 2D ou une vue 3D,
 * distance, D+, D−, et le profil des cartes de Jouer : route-profil.js) ; l'ajout d'un parcours (fichier GPX) ou d'un athlète (formulaire), et la toile d'un athlète.
 * Les fonctions dessinent à partir d'une liste d'éléments {id, name, savedAt, data, project?} (library.js) et rendent la main par des rappels ;
 * elles ne touchent ni au stockage ni à Dropbox (voir lib-cache.js pour les jeux et le compteur, home.js pour PaceYourRide). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, L = PYR.library;
  const { h, $$ } = D;

  const fmt = (x, d) => (Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0)).toLocaleString('fr-FR');

  const profiles = new Map();
  function profileOf(it) {
    const key = it.id + '@' + it.savedAt + '@' + (it.project ? JSON.stringify(it.data.route && it.data.route.name) : '');
    if (!profiles.has(key)) profiles.set(key, L.routeProfile(it.data));
    return profiles.get(key);
  }

  /**
   * Position du défilement d'un carrousel, par élément hôte : un carrousel redessiné (autre élément choisi, passage 2D / 3D) reprend là où l'autre
   * en était, sans repartir du début ni défiler jusqu'à l'élément choisi.
   */
  const SCROLL = new WeakMap();

  /** Place le défilement tout de suite (sans l'animation ni l'accroche au bord des cartes, le temps du geste). */
  function jump(track, left) {
    const sb = track.style.scrollBehavior, ss = track.style.scrollSnapType;
    track.style.scrollBehavior = 'auto'; track.style.scrollSnapType = 'none';
    track.scrollLeft = left;
    requestAnimationFrame(() => { track.style.scrollBehavior = sb; track.style.scrollSnapType = ss; });
  }

  /**
   * Met un carrousel en place : à la position qu'il avait avant son redessin (memo de l'hôte) tant que l'élément choisi y reste visible, sinon
   * l'élément choisi au centre ; à la première fois, l'élément choisi au centre (ou le début). Renvoie faux si le carrousel n'a pas encore de taille.
   */
  function settle(track, key, sel) {
    if (!track.clientWidth) return false;
    const saved = SCROLL.get(key);
    const centerOf = (el) => el.offsetLeft - track.offsetLeft - (track.clientWidth - el.clientWidth) / 2;
    let left;
    if (saved !== undefined) {
      left = saved;
      if (sel) {
        const a = sel.offsetLeft - track.offsetLeft;
        if (a + sel.clientWidth < saved || a > saved + track.clientWidth) left = centerOf(sel);      // le choix a changé ailleurs : on le montre
      }
    } else left = sel ? centerOf(sel) : 0;
    left = Math.max(0, Math.min(left, track.scrollWidth - track.clientWidth));
    if (Math.abs(track.scrollLeft - left) > 1) jump(track, left);
    SCROLL.set(key, left);
    return true;
  }

  /**
   * Carrousel de parcours dans `host`. o : {items, pick (identifiant choisi), view ('2d' : le tracé sur la carte ; '3d' : une vue 3D), onPick(id),
   * projectLabel, emptyText}. Renvoie {destroy, setPick(id)}.
   */
  function routeCarousel(host, o) {
    D.clear(host);
    const views = [];
    const list = o.items.map((it) => ({ it, p: profileOf(it) })).filter((x) => x.p);
    const is3d = o.view === '3d';
    const track = h('div', { class: 'gs-track', tabindex: '0', role: 'listbox', 'aria-label': 'Parcours' });
    const prev = h('button', { class: 'gs-arrow', type: 'button', 'aria-label': 'Parcours précédent', onclick: () => track.scrollBy({ left: -track.clientWidth * 0.8 }) }, '‹');
    const next = h('button', { class: 'gs-arrow', type: 'button', 'aria-label': 'Parcours suivant', onclick: () => track.scrollBy({ left: track.clientWidth * 0.8 }) }, '›');
    const arrows = () => { prev.disabled = track.scrollLeft <= 4; next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4; };
    const key = o.scrollKey || host;
    track.addEventListener('scroll', PYR.util.debounce(arrows, 80));
    track.addEventListener('scroll', () => SCROLL.set(key, track.scrollLeft));
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); } });
    for (const { it, p } of list) {
      const vis = is3d ? h('canvas', { 'aria-hidden': 'true' }) : h('div', { class: 'gs-map', 'aria-hidden': 'true' });
      const stat = (cls, label, value) => h('span', { class: cls }, h('small', null, label), h('b', null, value));
      const on = it.id === o.pick;
      const card = h('div', { class: 'gs-route', role: 'option', tabindex: '-1', 'aria-selected': String(on), dataset: { id: it.id },
        'aria-label': `${it.name}, ${fmt(p.length / 1000, 1)} km, D+ ${fmt(p.up)} m, D− ${fmt(p.down)} m` },
      vis,
      h('div', { class: 'gs-route-info' },
        h('span', { class: 'gs-route-name', title: it.name }, it.name),
        h('div', { class: 'gs-route-stats' },
          stat('', 'Distance', fmt(p.length / 1000, 1) + ' km'),
          stat('up', 'D+', p.hasEle ? '▲ ' + fmt(p.up) + ' m' : '—'),
          stat('down', 'D−', p.hasEle ? '▼ ' + fmt(p.down) + ' m' : '—')),
        h('div', { class: 'gs-route-stats gs-route-alt' },
          stat('', 'Altitude min', p.hasEle ? fmt(Math.min.apply(null, p.ele)) + ' m' : '—'),
          stat('', 'Altitude max', p.hasEle ? fmt(Math.max.apply(null, p.ele)) + ' m' : '—')),
        it.project ? h('span', { class: 'gs-route-tag' }, o.projectLabel || 'Projet en cours de Plan') : null),
      p.hasEle ? h('div', { class: 'gs-profile vignette-profil', 'aria-hidden': 'true' }, PYR.routeProfil.art(it, p)) : null);
      card.addEventListener('click', () => { if (vis.dataset.dragged === '1') { vis.dataset.dragged = ''; return; } o.onPick(it.id); });
      track.appendChild(card);
      views.push(is3d ? PYR.routeThumb.mount(vis, p) : PYR.routeThumb.mountMap(vis, p));
    }
    host.append(h('div', { class: 'gs-car' }, prev, track, next));
    if (list.length && PYR.mapTile) host.append(h('p', { class: 'gs-attr' }, 'Fond de carte : ' + PYR.mapTile.attribution));
    if (!list.length) host.appendChild(h('p', { class: 'hint gs-empty' }, o.emptyText || 'Aucun parcours pour le moment.'));
    // le carrousel n'est pas toujours affiché quand on le remplit (fenêtre fermée) : on le place dès qu'il a une taille
    const place = () => { settle(track, key, track.querySelector('[aria-selected="true"]')); arrows(); };
    place();
    setTimeout(place, 60);
    return {
      destroy() { for (const v of views) v.destroy(); },
      setPick(id) {
        $$('.gs-route', track).forEach((c) => c.setAttribute('aria-selected', String(c.dataset.id === id)));
      },
    };
  }

  /**
   * Toile d'araignée des sept spécialités d'un athlète (rider-radar.js) : anneaux à 25, 50, 75 et 100, un axe par spécialité, la surface des scores (par rapport à la
   * catégorie de l'athlète : Pro, Élite, 1ʳᵉ catégorie…), et en pointillés la moyenne de sa catégorie. r : résultat de riderRadar.scores. opts.w : largeur du dessin (viewBox 240 × 178).
   */
  function radarSvg(r) {
    const NS = 'http://www.w3.org/2000/svg', Wd = 240, Hh = 178, cx = Wd / 2, cy = 92, R = 58, RL = 70;
    const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
    const cats = PYR.riderRadar.CATEGORIES, n = cats.length;
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const pt = (i, v, rr) => [cx + Math.cos(ang(i)) * (rr || R) * v / 100, cy + Math.sin(ang(i)) * (rr || R) * v / 100];
    const poly = (vals) => vals.map((v, i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
    const svg = el('svg', { class: 'gs-radar', viewBox: `0 0 ${Wd} ${Hh}`, role: 'img', 'aria-label': 'Forces et faiblesses : ' + cats.map((c) => `${c.label} ${r.scores[c.id]}`).join(', ') });
    for (const ring of [25, 50, 75, 100]) el('polygon', { points: poly(cats.map(() => ring)), class: 'gr-ring' + (ring === 100 ? ' gr-out' : '') }, svg);
    cats.forEach((c, i) => { const [x, y] = pt(i, 100); el('line', { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1), class: 'gr-axis' }, svg); });
    el('polygon', { points: poly(cats.map((c) => PYR.riderRadar.REF[c.id])), class: 'gr-ref' }, svg).appendChild(Object.assign(document.createElementNS(NS, 'title'), { textContent: 'Moyenne de la catégorie' }));
    el('polygon', { points: poly(cats.map((c) => r.scores[c.id])), class: 'gr-area' }, svg);
    cats.forEach((c, i) => {
      const [x, y] = pt(i, r.scores[c.id]), top = r.best[0] === c.id;
      const dot = el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: top ? 3.6 : 2.4, class: 'gr-dot' + (top ? ' gr-top' : '') }, svg);
      dot.appendChild(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${c.label} : ${r.scores[c.id]} / 100 — ${c.info}` }));
      const [lx, ly] = pt(i, 100, RL), a = Math.cos(ang(i));
      const t = el('text', { x: lx.toFixed(1), y: (ly + 3).toFixed(1), class: 'gr-lbl' + (top ? ' gr-top' : ''), 'text-anchor': Math.abs(a) < 0.2 ? 'middle' : a > 0 ? 'start' : 'end' }, svg);
      t.textContent = c.short + ' ';
      el('tspan', { class: 'gr-val' }, t).textContent = String(r.scores[c.id]);
    });
    return svg;
  }

  /** Ouvre le sélecteur de fichier GPX ; rappelle fn({name, data, hasEle}) avec le parcours lu (lib-cache.js routeFromGpx), ou affiche l'erreur. */
  function chooseGpx(fn) {
    const input = h('input', { type: 'file', accept: '.gpx,application/gpx+xml,text/xml', hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      input.remove();
      if (!f) return;
      try {
        const r = PYR.libCache.routeFromGpx(await D.readFile(f));
        if (!r.name) r.name = String(f.name || '').replace(/\.(pyr-parcours\.)?gpx$/i, '').slice(0, 60) || L.defaultRouteName();
        r.data.route.name = r.name;
        fn(r);
      } catch (e) { D.toast('Parcours illisible : ' + e.message, 'error', 6000); }
    });
    document.body.appendChild(input);
    input.click();
  }

  /** Fenêtre « Ajouter un athlète » : rappelle fn({name, data}) avec l'athlète (library.js newAthlete) quand on valide. */
  function athleteDialog(fn) {
    const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
    const day = (y) => `${t.getFullYear() - y}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
    const inp = (id, label, attrs) => h('div', { class: 'field' }, h('label', { for: id }, label), h('input', Object.assign({ id }, attrs)));
    const err = h('p', { class: 'wz-warn', role: 'alert', hidden: true });
    const name = inp('lp-name', 'Nom', { type: 'text', maxlength: '30', autocomplete: 'off', value: L.defaultAthleteName() });
    const sex = h('select', { id: 'lp-sex' }, h('option', { value: 'm' }, 'Homme'), h('option', { value: 'f' }, 'Femme'));
    const val = (id) => dlg.querySelector('#' + id).value;
    const form = h('form', { method: 'dialog', novalidate: true, class: 'gs-dlg-form',
      onsubmit: (e) => {
        e.preventDefault();
        const nm = val('lp-name').trim() || L.defaultAthleteName(), age = PYR.util.ageFrom(val('lp-birth'));
        const bad = age === null ? 'Renseigne la date de naissance.' : age < 8 || age > 99 ? 'La date de naissance doit correspondre à un âge de 8 à 99 ans.'
          : [['lp-weight', 'poids'], ['lp-height', 'taille'], ['lp-ftp', 'FTP']].map(([id, l]) => (val(id) === '' ? `Renseigne le ${l}.` : '')).find(Boolean);
        if (bad) { err.textContent = bad; err.hidden = false; return; }
        dlg.close();
        fn({ name: nm, data: L.newAthlete({ name: nm, sex: val('lp-sex'), birthDate: val('lp-birth'), weight: val('lp-weight'), height: val('lp-height'), ftp: val('lp-ftp') }) });
      } },
    h('h3', null, 'Ajouter un athlète'),
    name,
    h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'lp-sex' }, 'Sexe (références de niveau)'), sex), inp('lp-birth', 'Date de naissance', { type: 'date', min: '1900-01-01', max: day(8), value: day(35) })),
    h('div', { class: 'grid3' }, inp('lp-weight', 'Poids (kg)', { type: 'number', min: '25', max: '200', step: '0.1', value: '72' }), inp('lp-height', 'Taille (cm)', { type: 'number', min: '120', max: '230', step: '1', value: '178' }), inp('lp-ftp', 'FTP (W)', { type: 'number', min: '50', max: '600', step: '1', value: '250' })),
    h('p', { class: 'hint' }, 'La puissance critique, le W′ et la courbe de puissance record se règlent ensuite dans Plan (page Athlète).'),
    err,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Annuler'), h('button', { class: 'btn primary', type: 'submit' }, 'Ajouter à ma bibliothèque')));
    const dlg = h('dialog', { class: 'modal gs-dlg', 'aria-label': 'Ajouter un athlète' }, form);
    dlg.addEventListener('close', () => dlg.remove());
    document.body.appendChild(dlg);
    dlg.showModal();
    const n = dlg.querySelector('#lp-name');
    n.focus(); n.select();
  }

  /* ---------- les sélecteurs complets : les mêmes dans PaceYourRide, Virtual Ride 2D, Virtual Ride 3D et le compteur ---------- */

  const VIEW_KEY = (PYR.storageNs || 'paceyourride') + '.pickview';
  /** Vue des parcours choisie ('2d' : le tracé sur la carte ; '3d' : une vue 3D), gardée pour l'application ; `dflt` tant qu'on n'a pas choisi. */
  function viewPref(dflt) {
    let v = null;
    try { v = localStorage.getItem(VIEW_KEY); } catch (e) { /* stockage indisponible */ }
    return v === '3d' || v === '2d' ? v : (dflt === '3d' ? '3d' : '2d');
  }

  /**
   * Sélecteur de parcours : une barre (« Ajouter un parcours », bascule 2D / 3D) puis le carrousel (routeCarousel).
   * o : routeCarousel + {onAdd (ajout d'un fichier GPX), defaultView ('2d' | '3d')}.
   * Renvoie {destroy, setPick(id)}.
   */
  function routePicker(host, o) {
    D.clear(host);
    let view = viewPref(o.defaultView), car = null, pick = o.pick;
    const area = h('div', { class: 'gs-route-area' });
    const seg = h('div', { class: 'seg-control gs-view', role: 'radiogroup', 'aria-label': 'Vue des parcours' },
      ['2d', '3d'].map((v) => h('button', { type: 'button', role: 'radio', dataset: { view: v }, 'aria-pressed': String(v === view),
        title: v === '2d' ? 'Le tracé sur le fond de carte' : 'Le tracé en 3D, posé à son altitude : glisse pour le faire tourner', onclick: () => setView(v) }, v === '2d' ? '2D' : '3D')));
    const bar = h('div', { class: 'gs-add' },
      o.onAdd ? h('button', { class: 'btn', type: 'button', title: 'Ajouter un parcours à ta bibliothèque : un fichier GPX, ou un parcours complet exporté par Wattlas', onclick: o.onAdd }, '＋ Ajouter un parcours (GPX)') : null,
      seg);
    host.append(bar, area);
    function draw() {
      if (car) car.destroy();
      car = routeCarousel(area, Object.assign({}, o, { pick, view, scrollKey: host, onPick: (id) => { pick = id; o.onPick(id); } }));
    }
    function setView(v) {
      if (v === view) return;
      view = v;
      try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* stockage indisponible */ }
      $$('[data-view]', seg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
      draw();
    }
    draw();
    return { destroy() { if (car) car.destroy(); }, setPick(id) { pick = id; if (car) car.setPick(id); } };
  }

  PYR.libPick = { radarSvg, routeCarousel, routePicker, viewPref, chooseGpx, athleteDialog, profileOf };
})(globalThis.PYR = globalThis.PYR || {});
