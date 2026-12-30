/* author : Hugo Joudrier-Faure */
/* Wattlas — Rouler, page principale (Compteur/index.html) : tout ce qu'il faut avant de partir, le long d'une ligne (Commun/js/ui/fil.js), comme Pace Your Ride.
 * Après le parcours, l'athlète et le vélo, la ligne se sépare : à gauche ce qu'il faut pour partir (plan, ravitaillement, capteurs), à droite ce qui est facultatif (défi,
 * partie en direct, alertes et écran). Le bouton du bout dit toujours la prochaine chose à faire, jusqu'à « Démarrer la sortie ».
 * Toucher une étape ouvre sa page (#plan, #capteurs… dans l'adresse : le bouton Retour ramène à la ligne). Ce module tient la ligne, les pages et la scène ; leur contenu et
 * l'état viennent de tab-ride.js :
 *   const R = PYR.rouler({ steps, pages: { plan: { title, say, box, shown } }, athletes, next, profile, checkpoints });
 *     steps() : les étapes de la ligne (fil.js) ; pages : le contenu de chacune (box, gardé d'une ouverture à l'autre ; shown() : elle vient de s'ouvrir) ;
 *     athletes() : la page « Choisis ton athlète » (athletes.js) ; next() → { label, hint, run, off, alt: { label, run } } : le bouton du bout ; profile() : le parcours.
 *   R.render() : l'état a changé (render(true) : le choix ou la liste des athlètes aussi) ; R.open(id), R.home() ; R.progress(0 à 1, ou null) : l'avancement du calcul, sur le bouton ; R.notice(nœud ou null) : au-dessus de la ligne ;
 *   R.rest(true) : la sortie commence, la scène s'arrête. */
(function (PYR) {
  'use strict';

  const ICO = {
    retour: 'M14 5l-7 7 7 7', route: 'M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5M3.5 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15.5 5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
    velo: 'M2.5 16.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M14.5 16.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M6 16.5 9.5 9H16l-4 7.5H6M9.5 9 12 16.5M16 9l2 7.5M15 6h2.5M8 7h3',
    plan: 'M3 18h4v-6h5v4h4V7h5', gourde: 'M9 3h6v3H9zM8 6h8l1 4-1 3 1 3v4a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-4l1-3-1-3z', capteur: 'M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM8 16a5.7 5.7 0 0 1 0-8M16 8a5.7 5.7 0 0 1 0 8M5 19a9.9 9.9 0 0 1 0-14M19 5a9.9 9.9 0 0 1 0 14',
    defi: 'M6 21V4M6 5h12l-2.5 4L18 13H6', partie: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.4a3.5 3.5 0 0 1 0 6.3M18 14a6.5 6.5 0 0 1 3.5 6', cloche: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', nuage: 'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.75 3.75 0 0 1-.5 7.5z',
  };

  PYR.rouler = function (o) {
    const { $, h, svg, clear } = PYR.dom, body = document.body.classList;
    const S = { tab: '', from: '', inner: false, sig: '', rest: false, next: null };
    const narrow = () => innerWidth <= 700, IDS = ['athlete', ...Object.keys(o.pages)];
    const ico = (k) => svg('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, svg('path', { d: ICO[k] }));

    /* ---------- la ligne ---------- */

    function profileArt(p) {
      if (!p.hasEle && !p.ele) return ico('route');
      const n = 64, a = Array.from({ length: n }, (_, i) => p.ele[Math.round(i * (p.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
      return svg('svg', { viewBox: '0 0 160 90', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { fill: '#ff9566', d: 'M0 90 ' + a.map((e, i) => `L${(160 * i / (n - 1)).toFixed(1)} ${(80 - 62 * (e - lo) / k).toFixed(1)}`).join(' ') + ' L160 90Z' }));
    }
    function vignette(s) {
      const im = h('span', { class: 'im' + (s.face ? ' visage' : '') + (s.clair ? ' clair' : ''), 'aria-hidden': 'true' }, s.route ? profileArt(s.route) : s.icon ? ico(s.icon) : s.img || s.photoSrc ? null : s.letters || null);
      if (s.img || s.photoSrc) im.style.backgroundImage = `url("${s.img || s.photoSrc}")`;
      if (s.photo && PYR.proPhoto) PYR.proPhoto.get(s.photo).then((ph) => { if (ph && ph.src && im.isConnected) { im.style.backgroundImage = `url("${ph.src}")`; im.textContent = ''; } }, () => {});
      return im;
    }
    const Line = PYR.fil({ h, vignette, steps: o.steps, open: (k) => open(k) });
    /** Ce que la ligne montre : elle n'est refaite que si cela change (le GPS donne une position par seconde). */
    const signature = () => JSON.stringify(o.steps(), (k, v) => (k === 'route' && v ? [v.length, v.n, v.up] : v));

    /* ---------- les pages ---------- */

    const Ath = PYR.athletes();
    /** Les contenus des pages fermées restent dans le document : une partie en direct se redessine même quand on ne la regarde pas. */
    const store = h('div', { hidden: true }, Object.values(o.pages).map((p) => p.box));
    $('#rouler').append(store);

    /** again : la page des athlètes est refaite aussi (le choix ou la bibliothèque a changé). */
    function render(again) {
      if (S.rest) return;
      const box = $('#choix'), home = !S.tab, ath = S.tab === 'athlete', was = box.dataset.vue;
      body.toggle('athletes', ath); body.toggle('resume', home); body.toggle('page', !home);
      $('#pj-tete').hidden = home; $('#depart').hidden = !home; $('#avis').hidden = !home || !$('#avis').firstChild;
      if (home) {
        const sig = signature();
        if (was !== '' || sig !== S.sig) {
          const k = S.from || (document.activeElement && document.activeElement.dataset.k); S.from = ''; S.sig = sig;
          empty(box); box.dataset.vue = '';
          box.append(h('div', { class: 'place' }), Line.list());
          const b = k && $(`.pas[data-k="${k}"]`); if (b) b.focus({ preventScroll: true });
        }
        renderNext();
      } else if (ath) {
        if (was !== 'athletes') empty(box);
        if (was !== 'athletes' || again === true) Ath.draw(box, o.athletes());
        if (was !== 'athletes') $('h1', box).focus({ preventScroll: true });
      } else if (was !== S.tab) {
        const p = o.pages[S.tab];
        empty(box); box.dataset.vue = S.tab;
        box.append(h('h1', { tabindex: '-1' }, p.title), h('p', { class: 'dire' }, p.say), p.box);
        p.box.scrollTop = 0;
        if (p.shown) p.shown();
        $('h1', box).focus({ preventScroll: true });
      }
      relief();
    }
    function empty(box) {
      for (const p of Object.values(o.pages)) if (p.box.parentNode === box) store.append(p.box);
      clear(box); box.classList.remove('large');
    }

    /** Le bouton du bout : la prochaine chose à faire. */
    function renderNext() {
      const n = S.next = o.next(), b = $('#go'), alt = $('#autre');
      const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
      set($('#go-nom'), n.label); b.disabled = !!n.off;
      set($('#go-dire'), n.hint || '');
      alt.hidden = !n.alt; if (n.alt) set(alt, n.alt.label);
    }
    function progress(f) { const b = $('#go'); b.classList.toggle('calcul', f !== null); b.style.setProperty('--fait', f === null ? '0%' : Math.round(f * 100) + '%'); }
    function notice(el) { const box = $('#avis'); if (el !== box.firstChild) { clear(box); if (el) box.append(el); } box.hidden = !el || !!S.tab; }

    /* ---------- la scène : le parcours en maquette (route-relief.js) ---------- */

    const R3 = { view: null, box: null, timer: 0, no: false };
    /** La place libre : le vide laissé au-dessus de la ligne sur un téléphone debout, la droite de l'écran sinon. */
    function room() {
      const box = $('#scene').getBoundingClientRect(), v = $('#choix .place'), r = v && v.getBoundingClientRect();
      if (r && r.height) return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
      const x = $('#choix').getBoundingClientRect().right - box.left + 8, y = Math.max(8, $('#rouler').getBoundingClientRect().top - box.top);
      return { x, y, w: Math.max(40, box.width - x - 8), h: box.height - y - 8 };
    }
    function closeRelief() { clearTimeout(R3.timer); if (R3.view) R3.view.destroy(); if (R3.box) R3.box.remove(); Object.assign(R3, { view: null, box: null }); body.remove('maquette'); }
    function relief() {
      const p = !S.rest && !R3.no && (!S.tab || (S.tab !== 'athlete' && S.tab !== 'parcours' && !narrow())) ? o.profile() : null;
      if (!p || !p.ele) { if (R3.box) closeRelief(); return; }
      body.add('maquette');
      if (!R3.box) { R3.box = h('div', { class: 'relief' }); $('#scene').append(R3.box); }
      clearTimeout(R3.timer);
      R3.timer = setTimeout(async () => {
        const box = R3.box, cps = o.checkpoints();
        if (!R3.view) {
          const v = await PYR.routeRelief.mount(box, { region: room, most: () => (innerWidth < 900 ? 4 : 7), lost: () => { R3.no = true; closeRelief(); } });
          if (R3.box !== box || R3.view) { if (v) v.destroy(); return; }
          if (!v) { R3.no = true; closeRelief(); return; }
          R3.view = v;
        }
        const key = ['rouler', p.n, Math.round(p.length), p.lat[0], p.lng[p.n - 1], cps.map((c) => `${c.type}${c.km}`).join()].join('|');
        if (await R3.view.show(key, p, PYR.routeRelief.passages({ data: { checkpoints: cps } }))) { R3.view.state.dirty = true; box.classList.add('vu'); box.classList.toggle('vrai', R3.view.real); }
      }, 60);
    }

    /* ---------- d'une page à l'autre ---------- */

    function open(k) { S.inner = true; location.hash = k; }
    function home() { if (!S.tab) return; if (S.inner) history.back(); else { history.replaceState(null, '', location.pathname + location.search); follow(); } }
    const wanted = () => { const k = location.hash.slice(1); return IDS.includes(k) ? k : /^live=/.test(k) ? 'partie' : ''; };      // un lien d'invitation (#live=…) ouvre la partie
    function follow() {
      const tab = wanted();
      if (!tab) S.inner = false;
      if (tab === S.tab) return;
      S.from = S.tab; S.tab = tab; scrollTo(0, 0);
      render();
    }

    $('#retour').prepend(ico('retour'));
    $('#retour').addEventListener('click', home); $('#valider').addEventListener('click', home);
    $('#go').addEventListener('click', () => { if (S.next && !S.next.off) S.next.run(); });
    $('#autre').addEventListener('click', () => { if (S.next && S.next.alt) S.next.alt.run(); });
    window.addEventListener('hashchange', follow);
    const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) || !!document.querySelector('dialog[open]');
    document.addEventListener('keydown', (e) => {
      if (S.rest || e.defaultPrevented || typing()) return;
      if (e.key === 'Escape' && S.tab) home();
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d && S.tab === 'athlete' && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); Ath.step(d); }
    });
    window.addEventListener('resize', () => { if (R3.view) R3.view.state.dirty = true; if (S.tab === 'athlete') Ath.sync(); if (!S.rest) relief(); });
    S.tab = wanted();

    return { render, open, home, progress, notice, tab: () => S.tab,
      rest(on) { S.rest = on; if (on) closeRelief(); else { S.sig = ''; render(); } } };
  };
})(globalThis.PYR = globalThis.PYR || {});
