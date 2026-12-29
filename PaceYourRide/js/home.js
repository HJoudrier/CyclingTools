/* author : Hugo Joudrier-Faure */
/* PaceYourRide — le projet en cours et la bibliothèque, pour la page d'accueil de Pace Your Ride (index.html ; sa ligne et ses pages : projet.js) et la page
 * Bibliothèque (bibliotheque.html) : carrousels des parcours et des athlètes, ajout d'un athlète, synchronisation. Lit et écrit la même sauvegarde que
 * l'application (clé de store.js) : choisir un élément ici le recopie dans le projet, que chaque page du site (parcours.html, athlete.html…) retrouve en s'ouvrant. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, L = PYR.library;
  const { $, h } = D;

  const PROJECT_KEY = 'paceyourride.v1';          // même clé que js/core/store.js
  const LIBRARY_KEY = L.STORAGE_KEY;
  const MTIME_KEY = 'paceyourride.v1.mtime';       // date de la dernière modification du projet (js/core/store.js), pour la synchronisation

  /** Pages du site où se modifie chaque rubrique. */
  // (la page d'accueil est à la racine du site : les pages de PaceYourRide sont dans son dossier ; UP : de la page vers la racine)
  const IN_PYR = PYR.appDir === 'PaceYourRide', BASE = IN_PYR ? '' : 'PaceYourRide/', UP = IN_PYR ? '../' : '';
  const PAGE = { route: BASE + 'parcours.html', rider: BASE + 'athlete.html', bike: BASE + 'equipement.html', perf: BASE + 'pacing.html' };

  /** Change de page une fois les écritures dans IndexedDB terminées (kv.js) : la page suivante relit le projet et la bibliothèque. */
  const goTo = (url) => { const go = () => { location.href = url; }; PYR.kv.flush().then(go, go); };

  /** Rubriques du projet : libellé, page (PAGE) où les modifier. */
  const KINDS = [
    { id: 'route', label: 'Parcours', tab: 'route', empty: 'Aucun parcours', emptyHint: 'Trace-en un ou importe un GPX.', pick: 'Choisis le parcours' },
    { id: 'athlete', label: 'Athlète', tab: 'rider', empty: 'Réglages par défaut', emptyHint: 'Profil non renseigné.', pick: "Choisis l'athlète" },
    { id: 'bike', label: 'Vélo', tab: 'bike', empty: 'Réglages par défaut', emptyHint: 'Vélo non renseigné.', pick: 'Choisis le vélo' },
    { id: 'outfit', label: 'Tenue & position', tab: 'bike', focus: 'r-position', empty: 'Réglages par défaut', emptyHint: 'Tenue non renseignée.', pick: 'Choisis la tenue et la position' },
  ];
  const kindOf = (id) => KINDS.find((k) => k.id === id);

  // ---------- Stockage ----------

  function readJSON(key) {
    try { const raw = PYR.kv.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, obj) {
    try { PYR.kv.setItem(key, JSON.stringify(obj)); if (key === LIBRARY_KEY) PYR.cloud.syncSoon(); return true; } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      D.toast(full ? 'Enregistrement impossible : l\'espace de stockage du navigateur est plein (parcours très long ou bibliothèque volumineuse). Supprime des parcours inutiles de ta bibliothèque.' : 'Enregistrement impossible : stockage du navigateur indisponible.', 'error');
      return false;
    }
  }
  /** Le parcours ou l'athlète qu'on vient de choisir devient aussi celui de la partie (écran de jeu, partie.js : '' suit le projet en cours). */
  const play = (kind) => { if (PYR.partie) PYR.partie.write(Object.assign(PYR.partie.read(), kind === 'route' ? { route: '' } : { athlete: '' })); };

  const readProject = () => { const p = readJSON(PROJECT_KEY); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; };
  const readLibrary = () => {
    const lib = L.normalize(readJSON(LIBRARY_KEY));
    for (const P of [PYR.pros, PYR.pistards]) if (P) P.setOverrides(lib.athletes);       // professionnels modifiés et enregistrés dans la bibliothèque
    return lib;
  };
  /** Un élément de la bibliothèque, ou — pour un athlète — un coureur du World Tour (identifiant « pro:nom ») ou un pistard (« piste:nom »). */
  const findItem = (lib, kind, id) => L.find(lib, kind, id) || (kind === 'athlete' ? PYR.pros.find(id) || PYR.pistards.find(id) : null);

  /** Le projet contient-il quelque chose pour cette rubrique ? (sinon les pages utilisent les valeurs par défaut) */
  function hasData(kind, project) {
    if (kind === 'route') return L.routeLength(project) > 0;
    if (kind === 'athlete') return !!project.rider && !!(project.rider.name || project.rider.weight || project.rider.ftp);      // (une tenue seule n'est pas un athlète)
    if (kind === 'outfit') return !!project.rider;
    return !!project.bike;
  }

  /** Nom que le projet en cours donne à la rubrique (parcours, vélo, tenue), ou '' : champ du projet, enregistré et synchronisé avec lui. */
  function projectName(kind, project) {
    if (kind === 'route') return String(project.route && project.route.name || '');
    if (kind === 'bike') return String(project.bike && project.bike.name || '');
    if (kind === 'outfit') return String(project.rider && project.rider.outfitName || '');
    return '';
  }
  /** Donne ce nom à la rubrique du projet (parcours, vélo ou tenue). */
  function setProjectName(kind, project, name) {
    if (kind === 'route' && project.route) project.route.name = name;
    else if (kind === 'bike') project.bike = Object.assign({}, project.bike, { name });
    else if (kind === 'outfit') project.rider = Object.assign({}, project.rider, { outfitName: name });
  }

  /** Résumé du projet en cours pour une rubrique : { title, detail, empty }. */
  function describeCurrent(kind, project) {
    const k = kindOf(kind);
    if (!hasData(kind, project)) return { title: k.empty, detail: k.emptyHint, empty: true };
    const s = L.summary(kind, L.extract(kind, project));
    if (!s) return { title: k.empty, detail: k.emptyHint, empty: true };
    const name = projectName(kind, project);      // un élément nommé : le nom d'abord, puis son résumé
    return Object.assign({ empty: false }, name ? { title: name, detail: [s.title, s.detail].filter(Boolean).join(' · ') } : s);
  }

  /** « Créer un parcours » : le projet repart d'un parcours vide, nommé d'après l'instant du clic, et la page Parcours s'ouvre. */
  function createRoute() {
    const project = readProject();
    if (L.routeLength(project) > 0 && !confirm("Créer un nouveau parcours ? Le parcours du projet en cours sera remplacé : garde-le d'abord dans ta bibliothèque si tu veux le retrouver.")) return;
    L.startRoute(project);
    if (!writeJSON(PROJECT_KEY, project)) return;
    play('route');
    try { localStorage.setItem(MTIME_KEY, String(Date.now())); } catch (e) { /* stockage indisponible */ }
    PYR.cloud.syncSoon();
    goTo(PAGE.route);
  }

  // ---------- Projet en cours ----------

  /** Ce que la page qui l'entoure redessine avec le projet (projet.js : la ligne et la page ouverte), avant les carrousels qu'elle peut contenir. */
  let onProject = null;

  function renderProject() {
    const project = readProject();
    if (onProject) onProject(project);
    renderCarousel(project);
    renderAthleteCarousel(project);
  }

  /** Enregistre le projet modifié, le date et le synchronise. Vrai si c'est fait. */
  function saveProject(project) {
    if (!writeJSON(PROJECT_KEY, project)) return false;
    try { localStorage.setItem(MTIME_KEY, String(Date.now())); } catch (e) { /* stockage indisponible */ }
    PYR.cloud.syncSoon();
    return true;
  }

  // ---------- Ajouter un athlète ----------

  let adlg;

  function openAddAthlete() {
    const f = $('#ath-form');
    f.reset();
    $('#ath-err').hidden = true;
    const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
    $('#ath-birth').max = `${t.getFullYear() - 8}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
    $('#ath-birth').value = `${t.getFullYear() - 35}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;      // 35 ans par défaut, comme la page Athlète
    $('#ath-name').value = L.defaultAthleteName();      // nom par défaut : la date et l'heure de la création
    adlg.showModal();
    $('#ath-name').focus();
    $('#ath-name').select();
  }

  /** Crée l'athlète dans la bibliothèque (le projet en cours ne change pas), puis ouvre le sélecteur dessus pour le choisir si on le souhaite. */
  function addAthlete(e) {
    e.preventDefault();
    const val = (id) => $('#' + id).value;
    const name = val('ath-name').trim() || L.defaultAthleteName();      // champ vidé : le nom par défaut
    const err = $('#ath-err');
    const age = PYR.util.ageFrom(val('ath-birth'));
    const bad = age === null ? 'Renseigne la date de naissance.' : age < 8 || age > 99 ? 'La date de naissance doit correspondre à un âge de 8 à 99 ans.'
      : [['ath-weight', 'poids'], ['ath-height', 'taille'], ['ath-ftp', 'FTP']].map(([id, lbl]) => (val(id) === '' ? `Renseigne le ${lbl}.` : '')).find(Boolean);
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    const lib = readLibrary();
    const it = L.add(lib, 'athlete', name, L.newAthlete({ name, sex: val('ath-sex'), birthDate: val('ath-birth'), weight: val('ath-weight'), height: val('ath-height'), ftp: val('ath-ftp') }));
    if (!writeJSON(LIBRARY_KEY, lib)) return;
    adlg.close();
    D.toast(`« ${it.name} » ajouté à ta bibliothèque.`);
    if (dlg) openWizard(it.id);
    else { const p = readProject(); L.apply('athlete', p, it.data); if (saveProject(p)) { play('athlete'); renderProject(); } }      // Pace Your Ride : il devient l'athlète du projet
  }

  // ---------- Fenêtre : choisir l'athlète qu'on vient d'ajouter (bibliotheque.html) ----------

  /** pick : l'athlète coché ('current' : celui du projet, ou un identifiant de la bibliothèque) ; view : les cartes affichées. */
  const W = { pick: 'current', view: null };
  let dlg;

  function openWizard(pick) {
    W.pick = pick;
    renderWizard();
    if (!dlg.open) dlg.showModal();
  }

  /** Les mêmes cartes que dans les jeux et le compteur (lib-pick.js), avec « Ajouter ». L'athlète du projet en cours est la première. */
  function renderWizard() {
    const project = readProject(), lib = readLibrary(), cur = describeCurrent('athlete', project), body = $('#wiz-body');
    if (W.pick !== 'current' && !findItem(lib, 'athlete', W.pick)) W.pick = 'current';
    if (W.view && W.view.destroy) W.view.destroy();
    D.clear(body);
    // un athlète enregistré sous le nom d'un coureur du World Tour est la version modifiée de ce coureur : il se retrouve dans la catégorie « Coureurs World Tour »
    const list = [{ id: 'current', name: cur.title, savedAt: Number(localStorage.getItem(MTIME_KEY)) || 0, data: L.extract('athlete', project), project: true }]
      .concat(lib.athletes.filter((it) => !(PYR.pros && PYR.pros.idOfName(it.name))));
    const acts = (it) => (it.project ? [] : [
      { label: '✎', title: `Renommer « ${it.name} »`, fn: () => {
        const name = prompt('Nouveau nom :', it.name);
        if (name === null || !name.trim()) return;
        L.rename(lib, 'athlete', it.id, name);
        if (writeJSON(LIBRARY_KEY, lib)) renderWizard();
      } },
      { label: '✕', title: `Retirer « ${it.name} » de la bibliothèque`, fn: () => {
        if (!confirm(`Retirer « ${it.name} » de la bibliothèque ?`)) return;
        L.remove(lib, 'athlete', it.id);
        writeJSON(LIBRARY_KEY, lib);
        if (W.pick === it.id) W.pick = 'current';
        renderWizard();
      } }]);
    const host = h('div');
    body.append(h('p', { class: 'wz-ask' }, "Choisis l'athlète :"), host);
    W.view = PYR.libPick.athletePicker(host, { items: list, pick: W.pick, projectLabel: 'Projet en cours', actions: acts, onPick: (id) => { W.pick = id; W.view.setPick(id); },
      emptyText: 'Aucun athlète : ajoute-en un.', onAdd: openAddAthlete, pros: true, onEdit: editPro, onReset: resetPro });
  }

  /** ✎ sur un coureur du World Tour : il devient l'athlète du projet et la page Athlète s'ouvre pour le modifier (« Enregistrer » le range dans la bibliothèque). */
  function editPro(it) {
    W.pick = it.id;
    if (applySelection()) { dlg.close(); goTo(PAGE.rider); }
  }

  /** ↺ : on retire de la bibliothèque la version modifiée d'un coureur du World Tour, il retrouve son profil d'origine. */
  function resetPro(it) {
    if (!confirm(`Rendre à « ${it.name} » son profil d'origine ? Tes modifications enregistrées dans la bibliothèque seront perdues.`)) return;
    const lib = readLibrary();
    L.remove(lib, 'athlete', it.libId);
    if (writeJSON(LIBRARY_KEY, lib)) { readLibrary(); D.toast(`« ${it.name} » retrouve son profil d'origine.`); renderWizard(); }
  }

  // ---------- Carrousel des parcours (page d'accueil du site) ----------

  let carousel = null;

  /**
   * Carrousel des parcours de la bibliothèque, en vue 2D (le tracé sur la carte) ou 3D, avec distance, D+ et D− : cliquer sur un parcours le met dans le
   * projet en cours (toutes les applications le reprennent). Le projet en cours est la première carte, sauf s'il est déjà dans la bibliothèque.
   */
  function renderCarousel(project) {
    const host = $('#hm-carousel');
    if (!host) return;
    if (carousel) carousel.destroy();
    const lib = readLibrary(), cur = describeCurrent('route', project);
    const data = hasData('route', project) ? L.extract('route', project) : null;
    // le projet est déjà dans la bibliothèque quand un parcours porte son nom et sa longueur (les données du projet ont pu être recalculées depuis)
    const len = data ? L.routeLength(data, true) : 0, pname = projectName('route', project);
    const same = data ? lib.routes.find((it) => it.name === pname && Math.abs(L.routeLength(it.data, true) - len) < 2) : null;
    const items = lib.routes.slice();
    if (data && !same) items.unshift({ id: 'current', name: cur.title, savedAt: Number(localStorage.getItem(MTIME_KEY)) || 0, data, project: true });
    // chaque vignette : modifier (l'éditeur de parcours), dupliquer, supprimer ; « Nouveau parcours » est au-dessus du carrousel
    const isCurrent = (it) => data && (it.id === 'current' || (same && it.id === same.id));
    const edit = (it) => {
      if (it.id !== 'current') {
        const p = readProject(), lib2 = readLibrary(), src = L.find(lib2, 'route', it.id);
        if (!src) return;
        L.apply('route', p, src.data);
        setProjectName('route', p, src.name);
        if (!writeJSON(PROJECT_KEY, p)) return;
        try { localStorage.setItem(MTIME_KEY, String(Date.now())); } catch (e) { /* stockage indisponible */ }
        PYR.cloud.syncSoon();
      }
      goTo(PAGE.route);
    };
    const duplicate = (it) => {
      const l = readLibrary(), taken = new Set(l.routes.map((r) => r.name.toLowerCase()));
      let name = `${it.name} (copie)`;
      for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${it.name} (copie ${k})`;
      const src = it.id === 'current' ? { data: L.extract('route', readProject()) } : L.find(l, 'route', it.id);
      if (!src) return;
      const copy = JSON.parse(JSON.stringify(src.data));
      if (copy.route) copy.route.name = name;
      const added = L.add(l, 'route', name, copy);
      if (writeJSON(LIBRARY_KEY, l)) { D.toast(`« ${added.name} » ajouté à ta bibliothèque.`); renderProject(); }
    };
    const remove = (it) => {
      const cur = isCurrent(it);
      if (!confirm(it.id === 'current' ? `Retirer « ${it.name} » du projet en cours ? Il n'est pas dans ta bibliothèque : il sera perdu.` : `Supprimer « ${it.name} » de ta bibliothèque ?${cur ? ' Il est aussi le parcours choisi : il sera retiré du projet en cours.' : ''}`)) return;
      if (it.id !== 'current') {
        const l = readLibrary();
        L.remove(l, 'route', it.id);
        if (!writeJSON(LIBRARY_KEY, l)) return;
      }
      if (cur) {
        const p = readProject();
        L.startRoute(p);
        if (writeJSON(PROJECT_KEY, p)) { try { localStorage.setItem(MTIME_KEY, String(Date.now())); } catch (e) { /* stockage indisponible */ } PYR.cloud.syncSoon(); }
      }
      renderProject();
    };
    carousel = PYR.libPick.routePicker(host, {
      items, pick: data ? (same ? same.id : 'current') : '', projectLabel: 'Projet en cours', defaultView: '3d',
      actions: (it) => [
        { label: '✎ Modifier', title: `Modifier « ${it.name} » dans l'éditeur de parcours`, fn: () => edit(it) },
        { label: '⧉ Dupliquer', title: `Dupliquer « ${it.name} » dans ta bibliothèque`, fn: () => duplicate(it) },
        { label: '✕ Supprimer', title: `Supprimer « ${it.name} »`, fn: () => remove(it) }],
      extra: [{ label: '＋ Nouveau parcours', title: 'Un parcours vide, à tracer sur la carte (ou à remplir avec un fichier GPX) dans l\'éditeur de parcours', fn: createRoute }],
      onPick: (id) => { if (id !== 'current') chooseRoute(id); },
      emptyText: 'Aucun parcours : crée-en un avec « Nouveau parcours ».',
    });
  }

  // ---------- Carrousel des athlètes (page d'accueil du site) ----------

  let athCarousel = null;

  /** Athlète du projet en cours → identifiant de la carte à cocher : un coureur du World Tour du même nom, un athlète de la bibliothèque du même nom, sinon « current ». */
  function selectedAthleteId(project, lib) {
    if (!hasData('athlete', project)) return '';
    const name = String(project.rider && project.rider.name || '').trim();
    const proId = PYR.pros && PYR.pros.idOfName(name);
    if (proId) return proId;
    const mine = lib.athletes.find((it) => it.name === name || (it.data.rider && it.data.rider.name === name));
    return mine ? mine.id : 'current';
  }

  /** Ce qu'on peut faire d'un athlète (id : 'current', celui du projet, ou celui d'un élément), ici et sur la page « Choisis ton athlète » de l'accueil (projet.js). */
  const itemOf = (id) => {
    if (id !== 'current') return findItem(readLibrary(), 'athlete', id);
    const p = readProject();
    return { id, name: (p.rider && p.rider.name) || 'Athlète', data: L.extract('athlete', p) };
  };
  /** Met l'athlète dans le projet en cours. Vrai si c'est fait. */
  function applyAthlete(id) {
    const p = readProject(), it = id === 'current' ? null : itemOf(id);
    if (id !== 'current') { if (!it) return false; L.apply('athlete', p, it.data); }
    return saveProject(p);
  }
  function chooseAthlete(id) { if (id !== 'current' && applyAthlete(id)) { play('athlete'); renderProject(); } }
  const editAthlete = (it) => { if (applyAthlete(it.id)) goTo(PAGE.rider); };
  function duplicateAthlete(it) {
    const l = readLibrary(), src = itemOf(it.id);
    if (!src) return;
    const taken = new Set(l.athletes.map((a) => a.name.toLowerCase()));
    let name = `${it.name} (copie)`;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${it.name} (copie ${k})`;
    const data = JSON.parse(JSON.stringify(src.data));
    if (data.rider) data.rider.name = name.slice(0, 30);
    const added = L.add(l, 'athlete', name, data);
    if (writeJSON(LIBRARY_KEY, l)) { D.toast(`« ${added.name} » ajouté à ta bibliothèque.`); renderProject(); }
  }
  function removeAthlete(it) {
    if (it.id === 'current') return;
    const lbl = it.edited ? `Rendre à « ${it.name} » son profil d'origine ? Tes modifications seront perdues.` : `Supprimer « ${it.name} » de ta bibliothèque ?`;
    if (!confirm(lbl)) return;
    const l = readLibrary();
    L.remove(l, 'athlete', it.edited ? it.libId : it.id);
    if (writeJSON(LIBRARY_KEY, l)) { readLibrary(); renderProject(); }
  }
  const athleteActions = (it) => [{ label: '✎ Modifier', title: `Modifier « ${it.name} » sur la page Athlète`, fn: () => editAthlete(it) },
    { label: '⧉ Dupliquer', title: `Dupliquer « ${it.name} » dans ta bibliothèque`, fn: () => duplicateAthlete(it) }]
    .concat(it.id === 'current' || (it.pro && !it.edited) ? [] : [{ label: it.edited ? '↺ Rétablir' : '✕ Supprimer', title: it.edited ? `Rendre à « ${it.name} » son profil d'origine` : `Supprimer « ${it.name} »`, fn: () => removeAthlete(it) }]);

  /**
   * Carrousel des athlètes de la page Bibliothèque : « Mes athlètes » (bibliothèque, et athlète du projet s'il n'y est pas) et « Coureurs World Tour » (photo, caractéristiques).
   * Cliquer une carte la met dans le projet en cours ; Modifier ouvre la page Athlète ; Dupliquer range une copie dans la bibliothèque ; Supprimer retire un
   * athlète de la bibliothèque (pour un coureur du World Tour modifié : ↺ Rétablir son profil d'origine).
   */
  function renderAthleteCarousel(project) {
    const host = $('#hm-athlete-car');
    if (!host) return;
    if (athCarousel) athCarousel.destroy();
    const lib = readLibrary(), sel = selectedAthleteId(project, lib);
    const mine = lib.athletes.filter((it) => !(PYR.pros && PYR.pros.idOfName(it.name)));
    if (sel === 'current') {
      const cur = describeCurrent('athlete', project);
      mine.unshift({ id: 'current', name: (project.rider && project.rider.name) || cur.title, savedAt: 0, data: L.extract('athlete', project), project: true });
    }
    athCarousel = PYR.libPick.athleteCarousel(host, {
      mine, pros: true, pick: sel, projectLabel: 'Projet en cours', emptyText: "Aucun athlète : ajoute-en un, ou prends un coureur du World Tour.",
      onAdd: openAddAthlete, onPick: chooseAthlete, actions: athleteActions,
    });
  }

  /** Met le parcours de la bibliothèque dans le projet en cours. */
  function chooseRoute(id) {
    const project = readProject(), it = L.find(readLibrary(), 'route', id);
    if (!it) return;
    L.apply('route', project, it.data);
    setProjectName('route', project, it.name);
    if (writeJSON(PROJECT_KEY, project)) {
      try { localStorage.setItem(MTIME_KEY, String(Date.now())); } catch (e) { /* stockage indisponible */ }
      PYR.cloud.syncSoon();
      play('route');
      renderProject();
    }
  }

  /** Met dans le projet l'athlète choisi dans la fenêtre. */
  function applySelection() {
    const project = readProject(), it = W.pick === 'current' ? null : findItem(readLibrary(), 'athlete', W.pick);
    if (it) L.apply('athlete', project, it.data);
    return saveProject(project);
  }

  // ---------- Synchronisation Dropbox ----------

  let cdlg, seenPulls = 0;

  const when = (t) => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'jamais');

  function renderCloud() {
    if (!cdlg) return;       // (la page d'accueil du site a son propre encadré Dropbox : Commun/js/portail.js)
    const st = PYR.cloud.status();
    const label = $('#hm-cloud-txt'), btn = $('#hm-cloud');
    btn.classList.toggle('is-on', st.connected && !st.error);
    btn.classList.toggle('is-err', !!st.error);
    label.textContent = st.busy ? 'Synchronisation…' : st.error ? 'Synchro en erreur' : st.connected ? 'Synchronisé ' + when(st.lastSync) : 'Synchroniser mes appareils';
    if (!cdlg.open) return;
    const body = $('#cloud-body');
    D.clear(body);
    if (st.error) body.appendChild(h('p', { class: 'wz-warn', role: 'alert' }, st.error));
    const act = (txt, fn, cls) => h('button', { class: 'btn ' + (cls || ''), type: 'button', disabled: st.busy, onclick: fn }, txt);
    const run = (p) => p.catch((e) => D.toast(e.message, 'error'));
    if (st.connected) {
      body.append(
        h('p', null, "Ton projet en cours et ta bibliothèque sont enregistrés dans ton Dropbox (dossier de l'application). Ouvre cette page sur un autre appareil et connecte-toi au même compte pour les retrouver."),
        h('p', { class: 'wz-hint' }, "Dernière synchronisation : " + when(st.lastSync) + ". Elle se fait à l'ouverture de l'accueil et après chaque changement ici ; ce que tu modifies sur les autres pages part à ton prochain passage sur l'accueil. Le plus récent des deux projets l'emporte ; l'ancien est gardé en copie sur l'appareil."),
        h('div', { class: 'modal-actions' }, act('Se déconnecter', () => { PYR.cloud.logout(); }), act('Synchroniser maintenant', () => run(PYR.cloud.sync()), 'primary')));
      return;
    }
    if (st.needsKey) {
      const input = h('input', { type: 'text', 'aria-label': 'App key Dropbox', placeholder: 'App key', value: st.appKey, autocomplete: 'off', spellcheck: 'false' });
      const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(st.redirectUri) : Promise.reject(new Error('indisponible')))
        .then(() => D.toast('Adresse copiée.'), () => D.toast("Copie impossible : sélectionne l'adresse à la main.", 'error'));
      body.append(
        h('p', null, "Pour synchroniser, il te faut une petite application Dropbox à toi (gratuite, deux minutes). Les données restent dans ton Dropbox ; personne d'autre n'y a accès."),
        h('ol', { class: 'cl-steps' },
          h('li', null, 'Sur ', h('a', { href: 'https://www.dropbox.com/developers/apps', target: '_blank', rel: 'noopener' }, 'dropbox.com/developers/apps'), ' : « Create app » › « Scoped access » › « App folder », avec le nom de ton choix.'),
          h('li', null, 'Onglet « Permissions » : coche files.content.read et files.content.write, puis « Submit ».'),
          h('li', null, 'Onglet « Settings », « Redirect URIs » : ajoute exactement cette adresse.', h('code', { class: 'cl-uri' }, st.redirectUri),
            h('button', { class: 'btn ghost', type: 'button', onclick: copy }, 'Copier')),
          h('li', null, 'Recopie ici la « App key » (en haut de la page Settings).')),
        h('div', { class: 'wz-save-row' }, input,
          act('Se connecter à Dropbox', () => { PYR.cloud.setKey(input.value); run(PYR.cloud.login()); }, 'primary')));
    } else {
      body.append(h('p', null, 'Connecte ton compte Dropbox pour retrouver ton projet et ta bibliothèque sur tous tes appareils.'),
        h('div', { class: 'modal-actions' }, act('Se connecter à Dropbox', () => run(PYR.cloud.login()), 'primary')));
    }
  }

  /** Après un changement venu du nuage (autre appareil) : on relit le projet et la bibliothèque. */
  function onCloudChange(st) {
    if (st.pulls !== seenPulls) { seenPulls = st.pulls; renderProject(); D.toast('Projet et bibliothèque mis à jour depuis Dropbox.'); }
    renderCloud();
  }

  function initCloud() {
    cdlg = $('#cloud-dlg');
    if (!cdlg) {
      // page d'accueil du site : portail.js affiche la connexion et en reçoit le retour ; ici on relit le projet et la bibliothèque venus du nuage
      seenPulls = PYR.cloud.status().pulls;
      PYR.cloud.onChange(onCloudChange);
      if (PYR.cloud.status().connected) PYR.cloud.sync();
      return;
    }
    $('#hm-cloud').addEventListener('click', () => { cdlg.showModal(); renderCloud(); });
    $('#cloud-close').addEventListener('click', () => cdlg.close());
    cdlg.addEventListener('click', (e) => { if (e.target === cdlg) cdlg.close(); });
    seenPulls = PYR.cloud.status().pulls;
    PYR.cloud.onChange(onCloudChange);
    renderCloud();
    PYR.cloud.completeLogin().then((r) => {
      if (r === 'connected') D.toast('Dropbox connecté.');
      if (r === 'error') { cdlg.showModal(); renderCloud(); }
      if (PYR.cloud.status().connected) PYR.cloud.sync();
    });
  }

  function init() {
    // un ancien lien de partage pointait sur la page d'ouverture : un défi s'ouvre sur la page Jeu, une invitation sur l'écran de course
    if (/^#defi=/.test(location.hash)) { location.replace(UP + 'VirtualRide3DRealiste/index.html' + location.hash); return; }
    if (/^#live=/.test(location.hash)) { location.replace(UP + 'VirtualRide3DRealiste/course.html' + location.hash); return; }
    dlg = $('#wiz');
    const on = (sel, evt, fn) => { const el = $(sel); if (el) el.addEventListener(evt, fn); };      // (chaque page n'a qu'une partie de ces éléments)
    renderProject();
    adlg = $('#ath-dlg');
    on('#ath-form', 'submit', addAthlete);
    on('#ath-close', 'click', () => adlg.close());
    on('#ath-cancel', 'click', () => adlg.close());
    if (adlg) adlg.addEventListener('click', (e) => { if (e.target === adlg) adlg.close(); });
    on('#wiz-close', 'click', () => dlg.close());
    on('#wiz-next', 'click', () => { if (applySelection()) { dlg.close(); renderProject(); D.toast('Projet mis à jour.'); } });
    if (dlg) dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });      // clic sur le fond
    // une autre page a pu changer le projet pendant que celle-ci était en arrière-plan
    initCloud();
    window.addEventListener('pageshow', (e) => { const go = () => { renderProject(); PYR.cloud.syncSoon(300); }; if (e.persisted) PYR.kv.refresh().then(go, go); else go(); });
    window.addEventListener('pyr:kv', (e) => { const k = e.detail && e.detail.key; if (k === PROJECT_KEY || k === LIBRARY_KEY) renderProject(); });      // une autre page a écrit (kv.js)
  }

  /** Pour projet.js : le projet et la bibliothèque, lus et écrits au même endroit. watch(fn) : fn(projet) à chaque changement, tout de suite aussi. */
  PYR.home = { PAGE, goTo, readProject, saveProject, readLibrary, saveLibrary: (lib) => writeJSON(LIBRARY_KEY, lib), hasData, projectName, setProjectName, itemOf, chooseAthlete, athleteActions, addAthlete: openAddAthlete, render: renderProject, watch(fn) { onProject = fn; renderProject(); } };

  // chargé par Commun/js/boot.js, après le document : le départ est déjà donné
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(globalThis.PYR = globalThis.PYR || {});
