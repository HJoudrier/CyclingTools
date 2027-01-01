/* author : Hugo Joudrier-Faure */
/* Wattlas — l'éditeur (Editeur/index.html), ouvert depuis l'accueil et le menu du site : mes parcours et mes athlètes, à créer, modifier, dupliquer ou supprimer.
 * À gauche la liste, à droite ce qu'on a choisi : la maquette et le profil d'un parcours, la toile et les puissances d'un athlète. « Modèles » : les parcours du jeu,
 * les étapes du World Tour, ses coureurs et les pistards, dont on modifie une copie. Tout va dans la bibliothèque commune : le jeu, Pace Your Ride et le compteur le retrouvent.
 * Un athlète se règle dans une page posée par-dessus (editeur-athlete.js) ; un parcours s'ouvre sur la page Parcours, la même que celle de Pace Your Ride
 * (PaceYourRide/parcours.html?editeur=…, Commun/js/ui/route-draft.js). Adresse : #parcours, #athletes ; ?choix=<id> : l'élément à montrer. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, U = PYR.util, C = PYR.libCache, L = PYR.library, E = PYR.editeurAthlete, WT = PYR.worldTour, K = PYR.pistards, A = PYR.editeurValeurs, CV = PYR.editeurCourbes, { h, svg, $, $$ } = D, fmt = U.fmt;
  const VIEWS = {
    parcours: { kind: 'route', mine: trad('Mes parcours'), neuf: trad('Nouveau parcours'), none: trad('Aucun parcours à toi pour l’instant.'), start: trad('Trace ton premier parcours'), how: trad('Touche la carte : la route se dessine en suivant les rues, avec son altitude. Règle ensuite sa largeur, ses revêtements et sa météo. Tu peux aussi importer un fichier GPX, ou partir d’un modèle.'), search: trad('Chercher un parcours') },
    athletes: { kind: 'athlete', mine: trad('Mes athlètes'), neuf: trad('Nouvel athlète'), none: trad('Aucun athlète à toi pour l’instant.'), start: trad('Crée ton premier athlète'), how: trad('Son nom, son poids, un profil et un niveau suffisent. Tu peux aussi partir d’un coureur du World Tour ou d’un pistard.'), search: trad('Chercher un athlète') },
  };
  const TONES = { plat: '#8fce7a', vallonne: '#ffd23f', montagne: '#ff8a4a' }, WEB = '-14 12 268 150';          // WEB : la toile, cadrée au plus près de ses noms
  const S = { v: 'parcours', from: 'miens', year: 0, q: '', sel: { parcours: '', athletes: '' }, item: null, open: false, busy: '' };
  const V = () => VIEWS[S.v], route = () => S.v === 'parcours';

  /* ---------- la liste ---------- */

  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  /** Profil en vignette : des hauteurs de 0 à 1. */
  function heights(a, color) {
    if (!a || a.length < 2) return null;
    const d = a.map((e, i) => `L${(160 * i / (a.length - 1)).toFixed(1)} ${(54 - 46 * e).toFixed(1)}`).join('');
    return svg('svg', { viewBox: '0 0 160 60', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: `M0 60${d}L160 60Z`, fill: color }));
  }
  function info(it) {
    const pr = C.profileOf(it), up = L.routeAscent(it.data), km = pr ? pr.length / 1000 : L.routeLength(it.data) / 1000, k = up ? up / Math.max(1, km) : 0;
    return { pr, tone: TONES[k > 28 ? 'montagne' : k > 12 ? 'vallonne' : 'plat'], say: `${fmt(km, 1)} km` + (up === null ? '' : trad`, ${fmt(up)} m à grimper`) };
  }
  function sampled(pr, n) {
    if (!pr || !pr.ele) return null;
    const a = Array.from({ length: n }, (_, i) => pr.ele[Math.round(i * (pr.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
    return a.map((e) => (e - lo) / k);
  }

  const routeRow = (it) => ({ id: it.id, name: E.plainName(it), say: info(it).say, art: () => heights(sampled(info(it).pr, 64), info(it).tone) });
  const riderRow = (it, who, look) => Object.assign({ id: it.id, name: E.plainName(it) || trad('Sans nom'), say: who, letters: initials(it.name), face: it.data.rider.avatar }, look);
  const stageRow = (y, r, e) => ({ id: 'wt:' + WT.stageKey(y, r, e), name: e.n === null ? r.nom : `${WT.stageNo(e)}${e.v ? trad(' : ') + e.v : ''}`, find: `${r.nom} ${y} ${r.pays}`, say: `${e.n === null ? WT.day(e.d) + ', ' : ''}${WT.size(e)}`, art: () => heights(WT.spark(e), TONES[e.t] || TONES.plat) });
  const powers = (r) => trad`${fmt(r.ftp / r.weight, 1)} W/kg au seuil`;

  /** Les lignes de la liste : { head } ou { id, name, say, find, art | letters }. */
  function rows() {
    if (S.from === 'miens') return C.items(V().kind).map((it) => (route() ? routeRow(it) : riderRow(it, `${fmt(it.data.rider.weight)} kg, ${powers(it.data.rider)}`)));
    if (route()) {
      const out = [{ head: trad('Parcours du jeu') }, ...PYR.partie.demos().map(routeRow)];
      for (const r of WT.races(S.year)) { const l = r.etapes.filter(WT.playable); if (l.length) out.push({ head: `${r.nom} ${S.year}` }, ...l.map((e) => stageRow(S.year, r, e))); }
      return out;
    }
    const road = PYR.pros.all().filter((it) => !it.edited), track = K.all().filter((it) => !it.road && !it.edited);
    return [{ head: 'World Tour' }, ...road.map((it) => riderRow(it, `${PYR.pros.TEAMS[it.pro.team] || ''}, ${powers(it.data.rider)}`, { color: PYR.pros.TEAM_COLORS[it.pro.team] })),
      { head: trad('Piste') }, ...track.map((it) => riderRow(it, `${K.nation(it.pro.nat)}, ${it.pro.typeLabel.toLowerCase()}`))];
  }

  function line(o) {
    if (o.head) return h('h2', null, o.head);
    const im = h('span', { class: 'im', 'aria-hidden': 'true' }, o.art ? o.art() : o.face ? null : o.letters);
    if (o.face) im.style.backgroundImage = `url("${o.face}")`; if (o.color) im.style.backgroundColor = o.color;
    return h('button', { type: 'button', class: 'ligne' + (o.art ? '' : ' tete'), 'data-id': o.id, 'aria-pressed': String(o.id === S.sel[S.v]), onclick: () => pick(o.id) }, im, h('span', null, h('b', null, o.name), h('small', null, S.busy === o.id ? trad('Lecture du parcours…') : o.say)));
  }
  function fill(box) {
    const q = plain(S.q), all = rows(), l = q ? all.filter((o) => !o.head && plain(`${o.name} ${o.say} ${o.find || ''}`).includes(q)) : all;
    D.clear(box).append(...l.map(line));
    if (!l.length) box.append(h('p', null, q ? trad('Rien à ce nom.') : V().none));
  }

  function left() {
    const list = h('div', { class: 'liste' }), seg = (l) => h('div', { class: 'segments', role: 'group' }, l.map(([t, on, act]) => h('button', { type: 'button', 'data-f': t, 'aria-pressed': String(on), onclick: act }, t))), from = (x) => () => { S.from = x; S.q = ''; render(); };
    const search = h('input', { type: 'search', class: 'cherche', 'data-f': 'cherche', placeholder: V().search, 'aria-label': V().search, value: S.q, oninput: () => { S.q = search.value; fill(list); } });
    fill(list);
    return h('section', { class: 'gauche', 'aria-label': V().mine }, h('button', { type: 'button', class: 'go', 'data-f': 'neuf', onclick: () => edit(null) }, h('span', { class: 'plus', 'aria-hidden': 'true' }), V().neuf),
      seg([[V().mine, S.from === 'miens', from('miens')], [trad('Modèles'), S.from === 'modeles', from('modeles')]]),
      S.from === 'modeles' || C.items(V().kind).length > 8 ? h('div', { class: 'tri-liste' }, S.from === 'modeles' && route() && WT.seasons().length > 1 ? seg(WT.seasons().map((y) => [String(y), y === S.year, () => { S.year = y; render(); }])) : null, search) : null, list);
  }

  /* ---------- ce qu'on a choisi ---------- */

  const action = (text, act, main) => h('button', { type: 'button', class: main ? 'go' : 'filtre', 'data-f': text, onclick: act }, text);
  function actions(it) {
    const k = V().kind, own = E.mine(k, it);
    return h('div', { class: 'actions' }, action(own ? trad('Modifier') : trad('Modifier une copie'), () => edit(it), true), action(own ? trad('Dupliquer') : trad('Copier dans ') + V().mine.toLowerCase(), async () => settle(await E.copy(k, it))),
      own ? action(trad('Supprimer'), async () => { if (await E.erase(k, it)) settle(null); }) : null);
  }
  const back = () => h('button', { type: 'button', class: 'retour', 'data-f': 'retour', onclick: () => { S.open = false; render(); } }, '‹ ' + (S.from === 'miens' ? V().mine : trad('Modèles')));
  const many = (n, one, more) => (n ? `${n} ${n > 1 ? more : one}` : '');

  function routePane(it) {
    const i = info(it), cp = it.data.checkpoints || [], has = (t) => cp.filter((c) => c.type === t).length;
    const wx = L.sky(it.data), extra = [many(has('sprint'), 'sprint', 'sprints'), many(has('kom'), trad('côte classée'), trad('côtes classées')), many((it.data.surfaces || []).length, trad('portion de route particulière'), trad('portions de route particulières'))].filter(Boolean).join(', ');
    return [h('h1', null, E.plainName(it)), h('p', null, [i.say, extra, wx && trad('Météo : ') + wx.text.replace(trad('la météo du'), trad('celle du'))].filter(Boolean).join('. ') + '.'), M.no ? null : stage(), h('div', { class: 'coupe' }, heights(sampled(i.pr, 320), i.tone)), actions(it)];
  }

  /** Toutes les valeurs de l'athlète, par famille ; ≈ devant celles qui sont estimées. */
  function everything(r) {
    const v = A.read(r), row = (name, text, given) => h('div', { class: given ? null : 'devine' }, h('dt', null, name), h('dd', null, given ? text : '≈ ' + text));
    const part = (name, rows) => h('section', null, h('h2', null, name), h('dl', null, rows));
    const curves = CV.LIST.map((c) => { const k = CV.chart(c.id); k.show(r); return k.el; });          // elles se tracent en arrivant à l'écran
    return h('div', { class: 'tout' }, h('div', { class: 'courbes' }, curves), h('p', null, trad('Le signe ≈ marque une valeur estimée d’après les autres.')), A.VIEWS.map((w) => part(w.name, A.FIELDS.filter((f) => f.view === w.id).map((f) => row(f.name, A.show(f, v[f.id].v), v[f.id].given)))),
      part(trad('Records par durée'), A.records(r).map((x) => row(x.name, `${fmt(x.v)} W`, x.given))));
  }
  function riderPane(it) {
    const r = Object.assign({}, L.newAthlete().rider, it.data.rider), wt = !!it.pro && !it.pro.nat, s = PYR.riderRadar.scores(r, { worldTour: wt }), m = s.metrics, web = PYR.libPick.radarSvg(s), im = h('span', { class: 'im', 'aria-hidden': 'true' }, r.avatar ? null : initials(it.name));
    web.setAttribute('viewBox', WEB);
    if (r.avatar) im.style.backgroundImage = `url("${r.avatar}")`;
    else if (it.pro && PYR.proPhoto) PYR.proPhoto.get(it.name).then((ph) => { if (ph && ph.src && im.isConnected) { im.style.backgroundImage = `url("${ph.src}")`; im.textContent = ''; } }, () => {});
    const num = (v, t) => h('span', null, h('b', null, v), t);
    return [h('div', { class: 'fiche-tete' }, im, h('div', null, h('h1', null, E.plainName(it) || trad('Sans nom')), h('p', null, `${s.division.label.replace(/ \(.*/, '')}. ${r.sex === 'f' ? trad('Femme') : trad('Homme')}, ${fmt(r.height)} cm, ${fmt(m.kg, 1)} kg.`))),
      h('div', { class: 'fiche-corps', tabindex: 0, role: 'region', 'aria-label': trad('Ses valeurs') }, h('div', { class: 'bilan-athlete' }, web, h('div', { class: 'nombres' }, num(`${fmt(m.ftp)} W`, trad('au seuil, une heure')), num(`${fmt(m.ftpKg, 1)} W/kg`, trad('au seuil')), num(`${fmt(m.p5s)} W`, trad('sur 5 secondes')), num(`${fmt(m.wPrime, 1)} kJ`, trad('au-dessus du seuil')))), everything(r)), actions(it)];
  }

  function right() {
    if (!S.item) return h('section', { class: 'droite vide' }, back(), h('h1', null, V().start), h('p', null, V().how), h('div', { class: 'actions' }, action(V().neuf, () => edit(null), true), action(trad('Partir d’un modèle'), () => { S.from = 'modeles'; S.open = false; render(); })));
    return h('section', { class: 'droite' }, back(), route() ? routePane(S.item) : riderPane(S.item));
  }

  /* ---------- la maquette ---------- */

  const M = { box: null, view: null, no: false, turn: 0, wait: false };
  /** Le cadre de la maquette passe d'un affichage à l'autre : la vue 3D ne se refait pas à chaque choix. */
  const stage = () => (M.box = M.box || h('div', { class: 'vue', role: 'img', 'aria-label': trad('Le parcours en relief') }));
  function closeRelief() { M.turn++; M.wait = false; if (M.view) M.view.destroy(); M.view = M.box = null; }
  /** Montre le parcours choisi en relief ; la carte graphique est rendue quand il n'est plus à l'écran, ou pendant qu'on le modifie. */
  async function relief() {
    const it = S.item, box = M.box, pr = !M.no && box && box.offsetParent && it && C.profileOf(it);
    if (!pr) { if (M.view || M.wait) closeRelief(); return; }
    if (!M.view) {
      if (M.wait) return;
      const turn = ++M.turn; M.wait = true;
      const v = await PYR.routeRelief.mount(box, { region: () => ({ x: 0, y: 0, w: box.clientWidth, h: box.clientHeight }), most: () => (innerWidth < 900 ? 3 : 6), lost: () => { M.no = true; closeRelief(); } });
      if (turn !== M.turn) { if (v) v.destroy(); return; }
      M.wait = false;
      if (!v) { M.no = true; box.hidden = true; return; }
      M.view = v; relief(); return;
    }
    M.view.fit();
    M.view.show(`${it.id}|${it.savedAt || 0}|${pr.n}`, pr, Object.assign({ fiction: !!(it.demo || it.data.route.fiction) }, PYR.routeRelief.passages(it)));
  }

  /* ---------- actions ---------- */

  /** Une étape du World Tour se lit à la demande, sans prendre la place de celle de la partie. */
  async function pick(id) {
    if (id.startsWith('wt:') && !WT.item(id)) {
      S.busy = id; fill($('.liste'));
      try { await WT.load(id.slice(3), true); } catch (e) { D.toast(e.message, 'error'); }
      if (S.busy !== id) return;
      S.busy = '';
      if (!WT.item(id)) { fill($('.liste')); return; }
    }
    S.busy = ''; S.sel[S.v] = id; S.open = true; render();
  }
  /** Après un enregistrement ou une suppression : on retrouve l'élément dans la liste. */
  function settle(it) { S.from = 'miens'; S.q = ''; S.sel[S.v] = it ? it.id : ''; S.open = !!it; render(); }

  function edit(it) {
    const closed = () => { render(); if (document.activeElement === document.body) { const b = $('.droite .go') || $('.gauche .go'); if (b) b.focus({ preventScroll: true }); } };
    closeRelief();
    if (!route()) { E.athlete({ item: it, done: settle, closed }); return; }
    const near = (it ? [] : C.items('route')).map((x) => L.routeChains(x.data)[0]).find((c) => c && c.length);          // la carte s'ouvre là où tu roules
    location.href = PYR.routeDraft.begin({ item: it, from: near && [near[0][0], near[0][1]] });
  }

  /* ---------- affichage ---------- */

  function render() {
    const box = $('#vue'), act = document.activeElement, f = act && act.dataset && (act.dataset.f || act.dataset.id), y = $('.liste') ? $('.liste').scrollTop : 0, key = [S.v, S.from, S.year].join(), same = box.dataset.v === key, id = S.sel[S.v];
    S.item = (id && (id.startsWith('wt:') ? WT.item(id) : C.find(V().kind, id))) || (S.from === 'miens' ? C.items(V().kind)[0] : null) || null;
    S.sel[S.v] = S.item ? S.item.id : '';
    D.clear(box).append(h('div', { class: 'deux' + (S.open ? ' ouvert' : '') }, left(), right()));
    box.dataset.v = key;
    const list = $('.liste'), on = $('.ligne[aria-pressed=true]');
    if (same) list.scrollTop = y;
    if (on) on.scrollIntoView({ block: 'nearest' });
    if (f) { const x = $$('[data-f], [data-id]', box).find((b) => (b.dataset.f || b.dataset.id) === f && b.offsetParent) || (S.open ? $('.retour') : null); if (x) x.focus({ preventScroll: true }); }
    for (const b of $$('#onglets button')) b.setAttribute('aria-pressed', String(b.dataset.v === S.v));
    if (location.hash !== '#' + S.v) history.replaceState(null, '', '#' + S.v);
    relief();
  }
  function show(v) { if (!VIEWS[v] || v === S.v) return; S.v = v; S.from = 'miens'; S.q = ''; S.open = false; render(); }

  function init() {
    C.load();
    S.year = Math.max(0, ...WT.seasons());
    const v = location.hash.slice(1), choice = new URLSearchParams(location.search).get('choix'); if (VIEWS[v]) S.v = v;
    if (choice && C.find(V().kind, choice)) { S.sel[S.v] = choice; S.open = true; }          // retour de la page Parcours
    for (const b of $$('#onglets button')) b.addEventListener('click', () => show(b.dataset.v));
    const busy = () => !!document.querySelector('dialog[open]'), reread = () => { C.load(); if (!busy()) render(); };
    addEventListener('hashchange', () => { if (!busy()) show(location.hash.slice(1)); });
    addEventListener('resize', () => { if (M.view) M.view.fit(); else if (!busy()) relief(); });
    addEventListener('pageshow', (e) => { if (e.persisted) PYR.kv.refresh().then(reread, reread); });
    addEventListener('pyr:kv', (e) => { const k = e.detail && e.detail.key; if (k === 'paceyourride.v1' || k === 'paceyourride.library.v1') reread(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.open && !busy() && $('.retour').offsetParent) $('.retour').click(); });
    render();
    if (PYR.cloud.status().connected) C.refresh().then(reread, () => {});
  }

  PYR.editeur = { _state: S, render, pick };
  init();
})(globalThis.PYR = globalThis.PYR || {});
