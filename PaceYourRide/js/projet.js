/* author : Hugo Joudrier-Faure */
/* Pace Your Ride, page d'accueil (index.html) : tout ce dont la stratégie a besoin, le long d'une ligne (Commun/js/ui/fil.js), comme « Ta course » dans l'écran de jeu.
 * Après l'athlète et le parcours, la ligne se sépare : à gauche on choisit le matériel (vélo, tenue, position), dont le CdA et les frottements se déduisent ; à droite on
 * les estime, d'après une vraie sortie ou à la main, et la valeur remplace alors celle du matériel. Elle se rejoint sur la météo, puis « Calculer la stratégie ».
 * Toucher une étape ouvre sa page (#velo, #cda… dans l'adresse : le bouton Retour ramène à la ligne). Le projet et la bibliothèque sont lus et écrits par home.js. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, L = PYR.library, Ph = PYR.physics, U = PYR.util, Kit = PYR.gearKit, Art = PYR.gearArt, A = PYR.activity, H = PYR.home, P = PYR.partie;
  const { $, h, svg } = D;
  const PAGES = ['athlete', 'parcours', 'velo', 'tenue', 'position', 'cda', 'meteo'];
  const OUTFIT = ['position', 'helmet', 'clothing', 'glasses', 'socks', 'shave', 'outfitName'];
  const S = { p: {}, tab: '', part: {}, from: '', cda: '', crr: '' };
  const fmt = (x, d) => U.fmt(x, d || 0), clone = (o) => JSON.parse(JSON.stringify(o)), initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase();
  const m2 = (x) => `${fmt(x, 3)} m²`, narrow = () => innerWidth <= 700, low = () => innerHeight <= 520;

  /* ---------- le projet, complété des réglages par défaut ---------- */

  function full(p) {
    const b = Kit.base();
    return clone({ rider: Object.assign({}, L.newAthlete().rider, b.rider, p.rider), bike: Object.assign({ cdaAdjust: 0, cdaOverride: '' }, b.bike, p.bike), shop: p.shop && typeof p.shop === 'object' ? p.shop : {} });
  }
  const setupOf = (st) => Ph.buildSetup(st.rider, st.bike);
  /** Écrit dans le projet le matériel de st ; l'athlète n'est pas touché. */
  function saveGear(st, extra) {
    const p = H.readProject();
    p.bike = st.bike; p.shop = st.shop; p.rider = Object.assign({}, p.rider, Object.fromEntries(OUTFIT.filter((k) => st.rider[k] !== undefined).map((k) => [k, st.rider[k]])), extra);
    if (H.saveProject(p)) H.render();
  }
  /** Change des réglages du vélo (CdA et Crr mesurés, chaîne). */
  function setBike(patch) { const st = full(H.readProject()); Object.assign(st.bike, patch); saveGear(st); }
  const measured = { cda: (st) => Number(st.bike.cdaOverride) > 0, crr: (st) => st.bike.tire === 'custom' };
  const label = (list, id) => (list.find((x) => x.id === id) || { label: '' }).label;
  const cut = (s) => String(s).split(/\s*[(—]\s*/)[0];

  /** L'article monté dans une partie du matériel, ou null (un réglage à soi, fait sur la page Équipement). */
  const partOf = (id) => Kit.PARTS.find((x) => x.id === id);
  const mounted = (st, id) => Kit.options(partOf(id)).find((o) => Kit.isOn(st, o)) || null;
  const thumb = (o, st) => Art.thumb(o.cat, o.id, { style: P.read().style, sex: st.rider.sex });

  /* ---------- la ligne ---------- */

  const STEP = {
    parcours() {
      const data = L.extract('route', S.p), pr = profile();
      if (!pr) return { label: 'Parcours', name: 'Aucun parcours', say: 'À choisir pour calculer', icon: 'route', todo: true };
      return { label: 'Parcours', name: H.projectName('route', S.p) || 'Parcours sans nom', say: `${fmt(pr.length / 1000, 1)} km` + (pr.hasEle ? `, ${fmt(L.routeAscent(data) || pr.up)} m à grimper` : ', sans altitude'), art: () => profileArt(pr) };
    },
    athlete() {
      const on = H.hasData('athlete', S.p), r = full(S.p).rider, name = on ? r.name || 'Athlète sans nom' : 'Profil par défaut';
      return { label: 'Athlète', name, say: `${fmt(r.weight, r.weight % 1 ? 1 : 0)} kg, ${fmt(r.ftp)} W au seuil`, letters: on ? initials(name) : 'Toi', photoSrc: r.avatar, photo: !r.avatar && PYR.athletes.known(name) ? name : '', face: true, todo: !on };
    },
    velo() { const st = full(S.p), o = mounted(st, 'frame'), w = mounted(st, 'wheels'); return { label: 'Vélo', name: st.bike.name || (o ? o.name : cut(label(Ph.FRAMES, st.bike.frame))), say: [st.bike.name && o ? o.name : w ? w.name : cut(label(Ph.WHEELS, st.bike.wheels)), `${fmt(st.bike.weight, 1)} kg`].join(', '), img: thumb(o || Kit.options(partOf('frame'))[0], st), clair: true }; },
    tenue() { const st = full(S.p), o = mounted(st, 'clothing'), c = mounted(st, 'helmet'); return { label: 'Tenue', name: st.rider.outfitName || (o ? o.name : cut(label(Ph.CLOTHING, st.rider.clothing))), say: c ? (/^casque/i.test(c.name) ? c.name : `Casque ${c.name.toLowerCase()}`) : cut(label(Ph.HELMETS, st.rider.helmet)), img: thumb(o || Kit.options(partOf('clothing'))[0], st), clair: true }; },
    position() { const st = full(S.p), o = mounted(st, 'position'), [name, ...rest] = (o ? o.name : 'À toi').split(/,\s*|\s*\(/); return { label: 'Position', name, say: rest.join(', ').replace(/\)$/, '').replace(/^./, (c) => c.toUpperCase()), img: o ? thumb(o, st) : '', clair: true }; },
    cda() {
      const st = full(S.p), s = setupOf(st), a = measured.crr(st), b = measured.cda(st);
      return { label: 'Frottements et CdA', libre: !a && !b, parts: [{ label: 'Frottements', name: fmt(s.crr, 4), say: a ? 'Crr estimé, remplace celui des pneus' : 'Crr déduit de tes pneus' }, { label: 'CdA', name: m2(s.cda), say: b ? 'Estimé, remplace celui du matériel' : 'Déduit de ton matériel' }] };
    },
    meteo() { const w = sky(); return { label: 'Météo', name: w.name, say: w.say, icon: w.on ? 'nuage' : 'calme' }; },
  };
  const steps = () => {
    const of = (k) => Object.assign(STEP[k](), { id: k }), st = full(S.p);
    return [of('athlete'), of('parcours'), { voies: [{ label: 'Tu choisis', steps: ['velo', 'tenue', 'position'].map(of) }, { label: 'Tu estimes', steps: [of('cda')], prise: measured.cda(st) || measured.crr(st) }] }, of('meteo')];
  };

  const ICO = { route: 'M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5M3.5 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15.5 5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0', retour: 'M14 5l-7 7 7 7', nuage: 'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.75 3.75 0 0 1-.5 7.5z', calme: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0' };
  const ico = (k) => svg('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, svg('path', { d: ICO[k] }));
  /** Profil du parcours du projet, gardé tant que le parcours ne change pas. */
  const PR = { key: '', pr: null };
  function profile() {
    const key = JSON.stringify([S.p.route, S.p.checkpoints]);
    if (key !== PR.key) { PR.key = key; PR.pr = L.routeProfile(S.p); PR.rev = (PR.rev || 0) + 1; }
    return PR.pr;
  }
  function profileArt(pr) {
    if (!pr.ele) return ico('nuage');
    const n = 64, a = Array.from({ length: n }, (_, i) => pr.ele[Math.round(i * (pr.n - 1) / (n - 1))]), lo = Math.min(...a), k = Math.max(Math.max(...a) - lo, 60);
    return svg('svg', { viewBox: '0 0 160 90', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { fill: '#ff9566', d: 'M0 90 ' + a.map((e, i) => `L${(160 * i / (n - 1)).toFixed(1)} ${(80 - 62 * (e - lo) / k).toFixed(1)}`).join(' ') + ' L160 90Z' }));
  }
  /** L'image d'une étape ou d'un article ; rien pour une valeur. */
  function vignette(o) {
    if (!o.img && !o.art && !o.icon && !o.letters) return null;
    const im = h('span', { class: 'im' + (o.face ? ' visage' : '') + (o.clair ? ' clair' : ''), 'aria-hidden': 'true' }, o.icon ? ico(o.icon) : o.art ? o.art() : o.photoSrc ? null : o.letters || null);
    if (o.img || o.photoSrc) im.style.backgroundImage = `url("${o.img || o.photoSrc}")`;
    if (o.photo && PYR.proPhoto) PYR.proPhoto.get(o.photo).then((ph) => { if (ph && ph.src && im.isConnected) { im.style.backgroundImage = `url("${ph.src}")`; im.textContent = ''; } }, () => {});
    return im;
  }
  const Line = PYR.fil({ h, vignette, steps, open: (k) => open(k) });

  /* ---------- vélo, tenue, position ---------- */

  /** Ce qu'un article change, par rapport à ce qui est monté : l'air, le roulement, la masse. */
  function gain(st, o) {
    const now = setupOf(st), t = clone(st);
    Kit.equip(t, o);
    const s = setupOf(t), sign = (x, d) => (x > 0 ? '+' : '−') + fmt(Math.abs(x), d), air = s.cdaEstimated - now.cdaEstimated, kg = s.mass - now.mass;
    return [Math.abs(air) >= 0.0005 ? `CdA ${sign(air, 3)} m²` : '', Math.abs(s.crr - now.crr) >= 0.00005 ? `Crr ${fmt(s.crr, 4)}` : '', Math.abs(kg) >= 0.05 ? `${sign(kg, 1)} kg` : ''].filter(Boolean).join(', ') || 'Rien de plus, rien de moins';
  }
  const row = (o) => {
    const b = h('button', { type: 'button', 'data-o': o.id, 'aria-pressed': String(!!o.on), onclick: () => { S.focus = o.id; o.act(); } }, vignette(o), h('span', null, h('b', null, o.name), o.say ? h('small', null, o.say) : null));
    return b;
  };
  const articles = (part, st) => Kit.options(part).map((o) => ({ id: `${o.cat}-${o.id}`, name: o.name, say: Kit.isOn(st, o) ? 'Ton choix' : gain(st, o), img: thumb(o, st), on: Kit.isOn(st, o), act: () => { const t = full(H.readProject()); Kit.equip(t, o); saveGear(t); } }));

  /** « Mes vélos », « Mes tenues » : ceux de la bibliothèque, à monter, renommer ou retirer ; et ranger celui du projet. */
  function mine(kind) {
    const lib = H.readLibrary(), list = lib[L.KINDS[kind].list], now = H.projectName(kind, S.p), what = kind === 'bike' ? 'ce vélo' : 'cette tenue';
    const keep = (r) => { if (H.saveLibrary(lib)) { if (r) D.toast(r); H.render(); } };
    const name = h('input', { type: 'text', maxlength: '60', 'aria-label': 'Nom à donner', placeholder: kind === 'bike' ? 'Mon vélo' : 'Ma tenue', value: now });
    const save = () => {
      const n = name.value.trim() || name.placeholder, p = H.readProject(), st = full(p), data = L.extract(kind, st);
      let r = L.save(lib, kind, n, data);
      if (r.exists) { if (!confirm(`« ${r.exists.name} » existe déjà dans ta bibliothèque. Veux-tu vraiment l'écraser ?`)) return; r = L.save(lib, kind, n, data, Date.now(), true); }
      p.bike = st.bike; p.shop = st.shop; H.setProjectName(kind, p, r.item.name);
      if (H.saveProject(p)) keep(`« ${r.item.name} » ${r.replaced ? 'mis à jour dans' : 'enregistré dans'} ta bibliothèque.`);
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    return list.map((it) => {
      const s = L.summary(kind, it.data) || { title: '', detail: '' };
      return h('div', { class: 'mien' }, row({ id: it.id, name: it.name, say: [s.title, s.detail].filter(Boolean).join(', '), on: it.name === now, act: () => { const p = H.readProject(); L.apply(kind, p, it.data); H.setProjectName(kind, p, it.name); if (H.saveProject(p)) H.render(); } }),
        h('button', { type: 'button', class: 'geste', 'aria-label': `Renommer « ${it.name} »`, title: 'Renommer', onclick: () => { const n = prompt('Nouveau nom :', it.name); if (n && n.trim()) { L.rename(lib, kind, it.id, n); keep(); } } }, '✎'),
        h('button', { type: 'button', class: 'geste', 'aria-label': `Retirer « ${it.name} » de la bibliothèque`, title: 'Retirer de la bibliothèque', onclick: () => { if (confirm(`Retirer « ${it.name} » de la bibliothèque ?`)) { L.remove(lib, kind, it.id); keep(); } } }, '✕'));
    }).concat(h('div', { class: 'bloc' }, h('p', null, list.length ? `Range aussi ${what} :` : `Range ${what} pour ${kind === 'bike' ? 'le' : 'la'} retrouver ici :`), h('div', { class: 'ligne' }, name, h('button', { type: 'button', class: 'blanc', onclick: save }, 'Enregistrer'))));
  }
  /** Rappel sur les pages du matériel : un CdA ou un Crr estimé l'emporte sur elles. */
  function override(st, what) {
    if (!measured[what](st)) return null;
    return h('p', { class: 'rappel' }, what === 'cda' ? `Ton CdA estimé (${m2(setupOf(st).cda)}) remplace celui de ce matériel : ces choix ne changent plus l’air. ` : `Ton Crr estimé (${fmt(setupOf(st).crr, 4)}) remplace celui de tes pneus. `, h('button', { type: 'button', onclick: () => back(what) }, 'Revenir au matériel'));
  }
  /** Rendre la main au matériel dans st : sans CdA mesuré ; avec les pneus d'avant, s'ils sont connus. La valeur quittée reste proposée sur la page des estimations. */
  const release = {
    cda(st) { if (measured.cda(st)) S.cda = String(st.bike.cdaOverride); st.bike.cdaOverride = ''; },
    crr(st) { if (!measured.crr(st)) return; S.crr = String(st.bike.crrCustom || ''); st.bike.tire = 'road'; const o = Kit.options(partOf('tires')).find((x) => x.id === st.shop.tires); if (o) Kit.equip(st, o); },
  };
  function back(...what) { const st = full(H.readProject()); for (const k of what) release[k](st); saveGear(st); }
  function gearPage(k) {
    const st = full(S.p), of = { velo: ['frame', 'wheels', 'tires'], tenue: ['clothing', 'helmet', 'glasses', 'socks', 'shoes'], position: ['position'] }[k];
    const tabs = of.map((id) => ({ id, label: id === 'clothing' ? 'Coupe' : partOf(id).label, part: partOf(id) })).concat(k === 'position' ? [] : [{ id: 'biblio', label: k === 'velo' ? 'Mes vélos' : 'Mes tenues' }]), tab = tabs.find((t) => t.id === S.part[k]) || tabs[0], s = setupOf(st);
    return { title: { velo: 'Ton vélo', tenue: 'Ta tenue', position: 'Ta position' }[k], say: `Avec ce matériel : CdA ${m2(s.cdaEstimated)}, ${fmt(s.mass, 1)} kg en tout.`, kind: tab.part ? 'articles' : 'sobre', list: [override(st, 'cda'), k === 'velo' && tab.id === 'tires' ? override(st, 'crr') : null].concat(tab.part ? articles(tab.part, st).map(row) : mine(k === 'velo' ? 'bike' : 'outfit'),
      link(k === 'velo' ? 'Poids, charge et braquet au détail' : k === 'tenue' ? 'Pilosité et réglages au détail' : 'Voir ce qui compte dans le CdA', `${H.PAGE.bike}#${k === 'velo' ? 'velo' : 'tenue'}`)),
      extra: tabs.length > 1 ? h('div', { class: 'puces', role: 'group', 'aria-label': 'Partie à changer' }, tabs.map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tab), onclick: () => { S.part[k] = t.id; S.top = 0; render(); } }, t.label))) : null };
  }
  const link = (text, href) => h('a', { class: 'detail', href, onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); H.goTo(href); } }, text, h('span', { 'aria-hidden': 'true' }, ' ›'));

  /* ---------- frottements et CdA : estimés ---------- */

  /** La sortie qui sert à estimer, et ce qui a été saisi avec elle ; gardés d'une visite de la page à l'autre. */
  const M = { file: '', act: null, bad: '', res: null, mode: 'both', wind: '0', dir: '0', temp: '15', mass: '' };
  const n0 = (s) => Number(String(s).replace(',', '.')) || 0;
  async function readRide(f) {
    if (!f) return;
    Object.assign(M, { file: f.name, act: null, bad: '', res: null });
    try {
      M.act = A.parse(await D.readFile(f));
      const miss = [M.act.hasTime ? '' : 'l’heure', M.act.hasEle ? '' : 'l’altitude', M.act.hasPower ? '' : 'la puissance'].filter(Boolean);
      if (miss.length) M.bad = `Il manque ${miss.join(' et ')} dans ce fichier. Prends une sortie enregistrée avec un capteur de puissance.`; else A.prepare(M.act, { windKmh: 0, windDir: 0, tempC: 15 });
    } catch (e) { M.act = null; M.bad = e.message; }
    render();
  }
  function estimate() {
    const o = { windKmh: Math.max(0, n0(M.wind)), windDir: ((n0(M.dir) % 360) + 360) % 360, tempC: M.temp === '' ? 15 : n0(M.temp), mass: Math.max(0, n0(M.mass)), mode: M.mode };
    try { M.res = A.fit(A.prepare(M.act, o), setupOf(full(S.p)), { mode: o.mode, mass: o.mass, windKmh: o.windKmh }); M.bad = M.res.ok ? '' : M.res.error; if (!M.res.ok) M.res = null; } catch (e) { M.res = null; M.bad = e.message; }
    render();
    const el = $('#resultat'); if (el) el.scrollIntoView({ block: 'nearest' });
  }
  function useRide(what) {
    const patch = {};
    if (what !== 'crr') patch.cdaOverride = +M.res.cda.toFixed(3);
    if (what !== 'cda') Object.assign(patch, { tire: 'custom', crrCustom: +M.res.crr.toFixed(4) });
    setBike(patch);
    D.toast(what === 'both' ? 'CdA et frottements repris de ta sortie.' : what === 'cda' ? 'CdA repris de ta sortie.' : 'Frottements repris de ta sortie.');
  }
  const field = (text, key, o) => h('label', { class: 'champ' }, h('span', null, text), h('input', Object.assign({ type: 'text', inputmode: 'decimal', value: M[key], oninput: (e) => { M[key] = e.target.value; if (M.res) { M.res = null; const r = $('#resultat'); if (r) r.remove(); } } }, o)));
  function rideBox() {
    const s = setupOf(full(S.p)), pm = (v, se, d) => fmt(v, d) + (Number.isFinite(se) ? ` ± ${fmt(se, d)}` : ''), r = M.res, use = (what, text, main) => h('button', { type: 'button', class: main ? 'blanc' : 'second', onclick: () => useRide(what) }, text);
    const file = h('input', { type: 'file', id: 'sortie', accept: '.gpx,.tcx,application/gpx+xml,application/xml,text/xml', class: 'cache', onchange: (e) => readRide(e.target.files[0]) });
    return h('section', { class: 'bloc', 'aria-label': 'Estimer d’après une sortie' },
      h('b', null, 'D’après une sortie'), h('p', null, 'Un fichier GPX ou TCX avec la puissance, l’heure et l’altitude. Il est lu sur ton appareil, rien n’est envoyé.'),
      h('div', { class: 'ligne' }, file, h('label', { class: M.act ? 'second' : 'blanc', for: 'sortie' }, M.act ? 'Changer de fichier' : 'Choisir un fichier'), M.file ? h('span', { class: 'nom' }, M.file) : null),
      M.bad ? h('p', { class: 'rappel', role: 'alert' }, M.bad) : null,
      M.act && M.act.hasPower && M.act.hasEle && M.act.hasTime ? [
        h('div', { class: 'segments', role: 'group', 'aria-label': 'Ce qu’on estime' }, [['both', 'Les deux'], ['crr', 'Frottements'], ['cda', 'CdA']].map(([m, t]) => h('button', { type: 'button', 'aria-pressed': String(M.mode === m), onclick: () => { M.mode = m; M.res = null; render(); } }, t))),
        h('div', { class: 'champs' }, field('Vent à 10 m (km/h)', 'wind'), field('Il vient de (°, 0 = nord)', 'dir'), field('Température (°C)', 'temp'), field('Masse totale (kg)', 'mass', { placeholder: fmt(s.mass, 1) })),
        h('button', { type: 'button', class: r ? 'second' : 'blanc', onclick: estimate }, 'Estimer')] : null,
      r ? h('div', { id: 'resultat', class: 'resultat', role: 'status' },
        h('dl', null, r.mode !== 'crr' ? [h('dt', null, 'CdA'), h('dd', null, `${pm(r.cda, r.seCda, 3)} m²`)] : null, r.mode !== 'cda' ? [h('dt', null, 'Frottements (Crr)'), h('dd', null, pm(r.crr, r.seCrr, 4))] : null, h('dt', null, 'Écart avec ta puissance'), h('dd', null, `${fmt(r.rmse, 1)} W`)),
        r.warnings.length ? h('ul', null, r.warnings.map((w) => h('li', null, w))) : null,
        h('div', { class: 'ligne' }, r.mode === 'both' ? [use('both', 'Utiliser les deux', true), use('crr', 'Les frottements'), use('cda', 'Le CdA')] : use(r.mode, r.mode === 'cda' ? 'Utiliser ce CdA' : 'Utiliser ces frottements', true))) : null,
      link('Voir les courbes de la sortie', `${H.PAGE.bike}#calibrer`));
  }
  /** Saisir les valeurs à la main ; une case vide rend la main au matériel. */
  function typed(st, own) {
    const on = measured.cda(st) || measured.crr(st), txt = (x) => String(x || '').replace('.', ',');
    const box = (k, text, now, hint) => h('label', { class: 'champ' }, h('span', null, text), h('input', { type: 'text', inputmode: 'decimal', id: 'valeur-' + k, value: txt(measured[k](st) ? now : on ? '' : S[k]), placeholder: hint }));
    const use = (e) => {
      e.preventDefault();
      const t = full(H.readProject());
      for (const [k, lo, hi, d] of [['crr', 0.001, 0.03, 2], ['cda', 0.12, 0.8, 1]]) {
        const el = $('#valeur-' + k), x = n0(el.value);
        if (!el.value.trim()) { release[k](t); S[k] = ''; continue; }
        if (!(x >= lo && x <= hi)) { D.toast(`${k === 'cda' ? 'CdA' : 'Frottements'} : donne une valeur entre ${fmt(lo, k === 'cda' ? 2 : 3)} et ${fmt(hi, d)}.`, 'error'); el.focus(); return; }
        Object.assign(t.bike, k === 'cda' ? { cdaOverride: x } : { tire: 'custom', crrCustom: x });
      }
      saveGear(t);
    };
    return h('form', { class: 'bloc' + (on ? ' mis' : ''), onsubmit: use }, h('b', null, on ? 'Tes valeurs, utilisées' : 'Des valeurs que tu connais'), h('div', { class: 'champs' }, box('crr', 'Frottements (Crr)', st.bike.crrCustom, fmt(own.crr, 4)), box('cda', 'CdA (m²)', st.bike.cdaOverride, fmt(own.cda, 3))),
      h('p', null, 'Une case vide garde la valeur de ton matériel.'), h('button', { type: 'submit', class: 'blanc' }, 'Utiliser'));
  }
  /** Où partent les watts, sur le plat, à une vitesse d'exemple. */
  function split(st) {
    const s = setupOf(st), v = 35 / 3.6, rho = Ph.airDensity(200, 20), all = Ph.steadyPower(s, v, 0, 1, rho, 0, 0), roll = s.mass * 9.80665 * s.crr * v, chain = all * (1 - s.eta);
    return h('div', { class: 'bloc bilan' }, h('b', null, `${fmt(all)} W pour rouler à 35 km/h sur le plat`), h('dl', null, h('dt', null, 'Air'), h('dd', null, `${fmt(all - roll - chain)} W`), h('dt', null, 'Pneus'), h('dd', null, `${fmt(roll)} W`), h('dt', null, 'Chaîne'), h('dd', null, `${fmt(chain)} W`)));
  }
  function valuePage() {
    const st = full(S.p), on = measured.cda(st) || measured.crr(st), t = clone(st), keep = [S.cda, S.crr];
    release.cda(t); release.crr(t); [S.cda, S.crr] = keep;
    const own = setupOf(t);
    return { title: 'Tes frottements et ton CdA', say: 'Ce qui te freine : tes pneus et ta chaîne, et ta prise à l’air. Plus c’est petit, plus tu vas vite.', kind: 'sobre',
      list: [split(st), row({ id: 'materiel', name: 'D’après ton matériel', say: `Crr ${fmt(own.crr, 4)}, CdA ${m2(own.cda)}`, on: !on, act: () => { if (on) back('cda', 'crr'); } }), typed(st, own), rideBox(), h('h2', null, 'La chaîne')]
        .concat(Ph.DRIVETRAINS.filter((x) => x.eff !== null || x.id === st.bike.drivetrain).map((x) => row({ id: x.id, name: x.label, say: `${fmt((x.eff || st.bike.effCustom / 100) * 100, 1)} % de ta puissance arrive à la roue`, on: x.id === st.bike.drivetrain, act: () => setBike({ drivetrain: x.id }) }))) };
  }

  /* ---------- météo ---------- */

  function sky() {
    const w = S.p.weather;
    if (!w || !w.enabled || !(w.snapshot || w.source === 'custom')) return { on: false, name: 'Air calme', say: 'Ni vent ni pluie' };
    if (w.source === 'custom') { const t = L.sky(S.p); return { on: true, name: 'Météo du parcours', say: t ? t.text.replace(/^./, (c) => c.toUpperCase()) : '' }; }
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(String(w.startAt || ''));
    return { on: true, name: 'Prévisions', say: m ? `Départ le ${m[3]}/${m[2]}/${m[1]} à ${m[4]}` : 'Départ non précisé' };
  }
  function weatherPage() {
    const now = sky(), w = S.p.weather || {}, has = w.snapshot || (w.source === 'custom' && L.sky(Object.assign({}, S.p, { weather: Object.assign({}, w, { enabled: true }) })));
    const set = (on) => { const p = H.readProject(); p.weather = Object.assign({}, p.weather, { enabled: on }); if (H.saveProject(p)) H.render(); }, name = w.source === 'custom' ? 'Météo du parcours' : 'Prévisions';
    return { title: 'La météo', say: 'Le vent, la pluie et la chaleur changent ta vitesse et ton effort.', kind: 'sobre', list: [row({ id: 'calme', name: 'Air calme', say: 'Ni vent ni pluie', on: !now.on, act: () => set(false) }), has ? row({ id: 'meteo', name, say: now.on ? now.say : 'Déjà prête pour ce parcours', on: now.on, act: () => set(true) }) : null,
      link('Prévisions, pour le jour et l’heure du départ', `${H.PAGE.perf}?focus=w-start-perf`), link('Écrire la météo du parcours à la main', `${H.PAGE.route}#meteo`)] };
  }

  /* ---------- athlète : la même page que dans l'écran de jeu (athletes.js) ---------- */

  const Ath = PYR.athletes();
  function athletePage() {
    const rows = PYR.athletes.rows({ lib: H.readLibrary().athletes, project: H.hasData('athlete', S.p) ? H.itemOf('current') : null, id: H.hasData('athlete', S.p) ? 'current' : '' });
    return { rows, pick: (id) => { if (id) H.chooseAthlete(id); }, tool: { text: 'Créer ou modifier', on: false, act: () => gestures(rows.find((o) => o.on)) } };
  }
  /** Créer un athlète, modifier, dupliquer ou retirer celui qui est choisi. */
  function gestures(o) {
    const it = o && o.id && H.itemOf(o.id), go = (url) => () => H.goTo(url), list = [['Nouvel athlète', 'Son nom, son gabarit et sa FTP', H.addAthlete]];
    if (it) for (const a of H.athleteActions(it)) list.push([a.label.replace(/^\S+ /, '') + ` « ${it.name} »`, { M: 'Son profil complet, sur la page Athlète', D: 'Une copie dans ta bibliothèque', S: 'Il quitte ta bibliothèque', R: 'Son profil d’origine revient' }[a.label.split(' ')[1][0]], a.fn]);
    list.push(['Importer mes sorties', 'Pour lire tes records de puissance', go(`${H.PAGE.rider}#importer`)]);
    const box = PYR.filtres.sheet('Créer ou modifier', h('div', { class: 'gestes' }, list.map(([t, s, fn]) => h('button', { type: 'button', onclick: () => { box.close(); fn(); } }, h('b', null, t), h('small', null, s)))), () => { const b = $('.outil'); if (b) b.focus({ preventScroll: true }); });
  }

  /* ---------- la scène, derrière : le parcours en maquette, ou le cycliste équipé ---------- */

  /** La place libre : le vide laissé au-dessus de la ligne sur un téléphone debout, la droite de l'écran sinon. */
  function room() {
    const box = $('#scene').getBoundingClientRect(), v = $('#choix .place'), r = v && v.getBoundingClientRect();
    if (r && r.height) return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
    const x = $('#choix').getBoundingClientRect().right - box.left + 8;
    const y = Math.max(8, $('#projet').getBoundingClientRect().top - box.top);          // sous l'en-tête
    return { x, y, w: Math.max(40, box.width - x - 8), h: box.height - y - 8 };
  }
  const R3 = { view: null, box: null, timer: 0, no: false };
  function closeRelief() { clearTimeout(R3.timer); if (R3.view) R3.view.destroy(); if (R3.box) R3.box.remove(); Object.assign(R3, { view: null, box: null }); document.body.classList.remove('maquette'); }
  function relief() {
    const pr = (!S.tab || (S.tab === 'meteo' && !narrow())) && !R3.no ? profile() : null;
    if (!pr || !pr.ele) { if (R3.box) closeRelief(); return; }
    document.body.classList.add('maquette');
    if (!R3.box) { R3.box = h('div', { class: 'relief' }); $('#scene').append(R3.box); }
    clearTimeout(R3.timer);
    R3.timer = setTimeout(async () => {
      const box = R3.box, rev = PR.rev;
      if (!R3.view) {
        const v = await PYR.routeRelief.mount(box, { region: room, most: () => (innerWidth < 900 ? 4 : 7), lost: () => { R3.no = true; closeRelief(); } });
        if (R3.box !== box || R3.view) { if (v) v.destroy(); return; }
        if (!v) { R3.no = true; closeRelief(); return; }
        R3.view = v;
      }
      if (await R3.view.show(`projet|${rev}`, pr, PYR.routeRelief.passages({ data: { checkpoints: S.p.checkpoints || [] } }))) { R3.view.state.dirty = true; box.classList.add('vu'); box.classList.toggle('vrai', R3.view.real); }
    }, 60);
  }

  const V3 = { box: null, still: null, frame: null, ready: false, sent: '', timer: 0 };
  function closeRider() { clearTimeout(V3.timer); if (V3.box) V3.box.remove(); Object.assign(V3, { box: null, still: null, frame: null, ready: false, sent: '' }); }
  /** Le cycliste en 3D avec le matériel du projet, comme dans l'écran de jeu ; l'image de l'article choisi tient sa place pendant qu'il se prépare. */
  function rider() {
    const on = ['velo', 'tenue', 'position'].includes(S.tab) || (S.tab === 'cda' && !narrow());
    document.body.classList.toggle('vitrine', on);
    if (!on) { if (V3.box) closeRider(); return; }
    const st = full(S.p), part = partOf(S.part[S.tab]) || partOf({ velo: 'frame', tenue: 'clothing' }[S.tab] || 'position'), o = mounted(st, part.id) || Kit.options(part)[0];
    if (!V3.box) {
      V3.still = h('img', { alt: '' }); V3.box = h('div', { class: 'cycliste' }, V3.still); $('#scene').append(V3.box);
      V3.timer = setTimeout(() => { V3.frame = h('iframe', { src: `${PYR.root}VirtualRide3DRealiste/monde/vitrine.html?nu=1&style=${P.read().style}`, title: 'Ton cycliste et son vélo en 3D : glisse pour tourner autour', tabindex: '-1' }); V3.box.append(V3.frame); }, 250);
    }
    if (!V3.box.classList.contains('vu')) V3.still.src = thumb(o, st);
    if (!V3.ready) return;
    const tall = narrow() && !low(), g = P.read().gear, msg = { pyr3d: 1, type: 'gear', name: String(st.rider.name || ''), gear: Art.gear3d({ rider: st.rider, bike: st.bike, picks: st.shop }), color: g.jersey || Kit.JERSEYS[0][0], bikeColor: g.paint, bg: '#4a5568', dark: true, shift: tall ? [0, 0.32] : low() ? [0.22, 0.09] : [0.2, 0.03], dist: tall ? 10 : 4.3 }, key = JSON.stringify(msg);
    if (key !== V3.sent) { V3.sent = key; V3.frame.contentWindow.postMessage(msg, '*'); }
  }
  function onRider(e) {
    const m = e.data;
    if (!m || m.pyr3d !== 1 || !V3.frame || e.source !== V3.frame.contentWindow) return;
    if (m.type === 'hello') { V3.ready = true; V3.sent = ''; rider(); }
    else if (m.type === 'status' && m.state === 'ready') V3.box.classList.add('vu');
    else if (m.type === 'status' && m.state === 'error') { V3.frame.remove(); V3.frame = null; V3.ready = false; V3.box.classList.remove('vu'); rider(); }
  }

  /* ---------- affichage ---------- */

  const PAGE = {
    parcours: () => ({ title: 'Choisis ton parcours', hosts: 'hm-carousel', links: [['Modifier ce parcours', H.PAGE.route], ['Ma bibliothèque', `${PYR.root}PaceYourRide/bibliotheque.html`]] }),
    athlete: athletePage, velo: () => gearPage('velo'), tenue: () => gearPage('tenue'), position: () => gearPage('position'), cda: valuePage, meteo: weatherPage,
  };

  function render() {
    const box = $('#choix'), home = !S.tab, body = document.body.classList, ath = S.tab === 'athlete';
    body.toggle('athletes', ath); if (!ath) box.classList.remove('large');
    body.toggle('resume', home); body.toggle('page', !home);
    $('#pj-tete').hidden = home; $('#hm-plan').hidden = !home;
    if (home) {
      const k = S.from || (document.activeElement && document.activeElement.dataset.k); S.from = '';
      D.clear(box); box.dataset.vue = '';
      box.append(h('div', { class: 'place' }), h('h1', { id: 'hm-titre' }, 'Pace Your Ride'), Line.list());
      const b = k && $(`.pas[data-k="${k}"]`); if (b) b.focus({ preventScroll: true });
    } else if (ath) {
      const first = box.dataset.vue !== 'athletes';
      Ath.draw(box, PAGE.athlete());
      if (first) $('#choix h1').focus({ preventScroll: true });
    } else {
      const v = PAGE[S.tab](), same = box.dataset.vue === S.tab, list = $('#choix .op'), top = same && list ? (S.top === 0 ? 0 : list.scrollTop) : 0, chips = same && $('#choix .puces'), left = chips ? chips.scrollLeft : 0;
      S.top = null;
      if (same && v.hosts) return;          // un carrousel ouvert se redessine seul (home.js)
      D.clear(box); box.dataset.vue = S.tab;
      box.append(...[h('h1', { id: 'hm-titre', tabindex: '-1' }, v.title), v.say ? h('p', { class: 'dire' }, v.say) : null, v.extra,
        v.hosts ? h('div', { class: 'op large' }, h('div', { class: 'hm-carousel', id: v.hosts, 'aria-live': 'polite' }), h('div', { class: 'ligne' }, v.links.map(([t, u]) => link(t, u)))) : h('div', { class: `op ${v.kind}` }, v.list)].filter(Boolean));
      const now = $('#choix .op'), p2 = $('#choix .puces'); if (now) now.scrollTop = top; if (p2) p2.scrollLeft = left;
      const f = S.focus && box.querySelector(`[data-o="${CSS.escape(S.focus)}"]`); S.focus = '';
      if (f) f.focus({ preventScroll: true }); else if (!same) $('#hm-titre').focus({ preventScroll: true });
    }
    relief(); rider();
  }

  /** Ouvre la page d'une étape : elle a son adresse, le bouton Retour ramène à la ligne. */
  function open(k) { S.inner = true; location.hash = k; }
  function home() { if (S.inner) history.back(); else { history.replaceState(null, '', location.pathname + location.search); follow(); } }
  function follow() {
    const k = location.hash.slice(1), tab = PAGES.includes(k) ? k : '';
    if (!tab) S.inner = false;
    if (tab === S.tab) return;
    S.from = S.tab; S.tab = tab; S.top = 0; scrollTo(0, 0);
    H.render();
  }
  function plan() {
    if (!profile()) { D.toast('Choisis d’abord un parcours.'); open('parcours'); return; }
    H.goTo(H.PAGE.perf + '?do=optimize');
  }

  $('#retour').prepend(ico('retour'));
  $('#retour').addEventListener('click', home); $('#valider').addEventListener('click', home); $('#hm-plan').addEventListener('click', plan);
  window.addEventListener('hashchange', follow); window.addEventListener('message', onRider);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.tab && !e.defaultPrevented && !document.querySelector('dialog[open]') && document.activeElement.tagName !== 'INPUT') home(); });
  // les flèches font défiler les athlètes, comme dans l'écran de jeu
  document.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || S.tab !== 'athlete' || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') || /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return; e.preventDefault(); Ath.step(d); });
  window.addEventListener('resize', () => { if (R3.view) R3.view.state.dirty = true; rider(); if (S.tab === 'athlete') Ath.sync(); });
  S.tab = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : '';
  H.watch((p) => { S.p = p; render(); });

  PYR.projet = { open, steps, _state: S, _ride: M };
})(globalThis.PYR = globalThis.PYR || {});
