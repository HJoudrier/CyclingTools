/* author : Hugo Joudrier-Faure */
/* PaceYourRide — le projet en cours et la bibliothèque, pour la page d'accueil de Pace Your Ride (index.html ; sa ligne et ses pages : projet.js) : carrousel des parcours,
 * athlètes, synchronisation. Lit et écrit la même sauvegarde que l'application (clé de store.js) : choisir un élément ici le recopie dans le projet, que chaque page
 * du site (athlete.html, pacing.html…) retrouve en s'ouvrant. Les parcours se créent, se modifient et se suppriment dans l'Éditeur (Editeur/). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, L = PYR.library;
  const { $, h } = D;

  const PROJECT_KEY = 'paceyourride.v1';          // même clé que js/core/store.js
  const LIBRARY_KEY = L.STORAGE_KEY;
  const MTIME_KEY = 'paceyourride.v1.mtime';       // date de la dernière modification du projet (js/core/store.js), pour la synchronisation

  /** Pages où se modifie chaque rubrique, et l'Éditeur, où se tracent les parcours. */
  const PAGE = { rider: 'athlete.html', bike: 'equipement.html', perf: 'pacing.html' }, EDITOR = '../Editeur/index.html#parcours';

  /** Change de page une fois les écritures dans IndexedDB terminées (kv.js) : la page suivante relit le projet et la bibliothèque. */
  const goTo = (url) => { const go = () => { location.href = url; }; PYR.kv.flush().then(go, go); };

  // ---------- Stockage ----------

  function readJSON(key) {
    try { const raw = PYR.kv.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, obj) {
    try { PYR.kv.setItem(key, JSON.stringify(obj)); if (key === LIBRARY_KEY) PYR.cloud.syncSoon(); return true; } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      D.toast(full ? trad('Enregistrement impossible : l\'espace de stockage du navigateur est plein (parcours très long ou bibliothèque volumineuse). Supprime des parcours inutiles dans l\'Éditeur.') : trad('Enregistrement impossible : stockage du navigateur indisponible.'), 'error');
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
  /** Un athlète de la bibliothèque, un coureur du World Tour (identifiant « pro:nom ») ou un pistard (« piste:nom »). */
  const findAthlete = (lib, id) => L.find(lib, 'athlete', id) || PYR.pros.find(id) || PYR.pistards.find(id);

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

  // ---------- Projet en cours ----------

  /** Ce que la page qui l'entoure redessine avec le projet (projet.js : la ligne et la page ouverte), avant les carrousels qu'elle peut contenir. */
  let onProject = null;

  function renderProject() {
    const project = readProject();
    if (onProject) onProject(project);
    renderCarousel(project);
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

  /** Crée l'athlète dans la bibliothèque, et il devient celui du projet. */
  function addAthlete(e) {
    e.preventDefault();
    const val = (id) => $('#' + id).value;
    const name = val('ath-name').trim() || L.defaultAthleteName();      // champ vidé : le nom par défaut
    const err = $('#ath-err');
    const age = PYR.util.ageFrom(val('ath-birth'));
    const bad = age === null ? trad('Renseigne la date de naissance.') : age < 8 || age > 99 ? trad('La date de naissance doit correspondre à un âge de 8 à 99 ans.')
      : [['ath-weight', 'poids'], ['ath-height', 'taille'], ['ath-ftp', 'FTP']].map(([id, lbl]) => (val(id) === '' ? trad`Renseigne le ${lbl}.` : '')).find(Boolean);
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    const lib = readLibrary();
    const it = L.add(lib, 'athlete', name, L.newAthlete({ name, sex: val('ath-sex'), birthDate: val('ath-birth'), weight: val('ath-weight'), height: val('ath-height'), ftp: val('ath-ftp') }));
    if (!writeJSON(LIBRARY_KEY, lib)) return;
    adlg.close();
    D.toast(trad`« ${it.name} » ajouté à ta bibliothèque.`);
    const p = readProject(); L.apply('athlete', p, it.data); if (saveProject(p)) { play('athlete'); renderProject(); }
  }

  // ---------- Carrousel des parcours ----------

  let carousel = null;

  /**
   * Carrousel des parcours de la bibliothèque, en vue 2D (le tracé sur la carte) ou 3D, avec distance, D+, D− et profil : cliquer sur un parcours le met dans le
   * projet en cours (toutes les applications le reprennent). Le projet en cours est la première carte, sauf s'il est déjà dans la bibliothèque.
   * On ne fait que choisir : ajouter, modifier ou supprimer un parcours se fait dans l'Éditeur.
   */
  function renderCarousel(project) {
    const host = $('#hm-carousel');
    if (!host) return;
    if (carousel) carousel.destroy();
    const lib = readLibrary(), data = hasData('route', project) ? L.extract('route', project) : null;
    // le projet est déjà dans la bibliothèque quand un parcours porte son nom et sa longueur (les données du projet ont pu être recalculées depuis)
    const len = data ? L.routeLength(data, true) : 0, pname = projectName('route', project);
    const same = data ? lib.routes.find((it) => it.name === pname && Math.abs(L.routeLength(it.data, true) - len) < 2) : null;
    const items = lib.routes.slice();
    if (data && !same) items.unshift({ id: 'current', name: pname || L.summary('route', data).title, savedAt: Number(localStorage.getItem(MTIME_KEY)) || 0, data, project: true });
    carousel = PYR.libPick.routePicker(host, {
      items, pick: data ? (same ? same.id : 'current') : '', projectLabel: trad('Projet en cours'), defaultView: '3d',
      onPick: (id) => { if (id !== 'current') chooseRoute(id); },
      emptyText: [trad('Aucun parcours pour le moment. '), h('a', { href: EDITOR }, trad('Trace ou importe le premier dans l’Éditeur')), '.'],
    });
  }

  // ---------- Athlètes ----------

  /** Ce qu'on peut faire d'un athlète (id : 'current', celui du projet, ou celui d'un élément) sur la page « Choisis ton athlète » (projet.js). */
  const itemOf = (id) => {
    if (id !== 'current') return findAthlete(readLibrary(), id);
    const p = readProject();
    return { id, name: (p.rider && p.rider.name) || trad('Athlète'), data: L.extract('athlete', p) };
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
    let name = trad`${it.name} (copie)`;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = trad`${it.name} (copie ${k})`;
    const data = JSON.parse(JSON.stringify(src.data));
    if (data.rider) data.rider.name = name.slice(0, 30);
    const added = L.add(l, 'athlete', name, data);
    if (writeJSON(LIBRARY_KEY, l)) { D.toast(trad`« ${added.name} » ajouté à ta bibliothèque.`); renderProject(); }
  }
  function removeAthlete(it) {
    if (it.id === 'current') return;
    const lbl = it.edited ? trad`Rendre à « ${it.name} » son profil d'origine ? Tes modifications seront perdues.` : trad`Supprimer « ${it.name} » de ta bibliothèque ?`;
    if (!confirm(lbl)) return;
    const l = readLibrary();
    L.remove(l, 'athlete', it.edited ? it.libId : it.id);
    if (writeJSON(LIBRARY_KEY, l)) { readLibrary(); renderProject(); }
  }
  const athleteActions = (it) => [{ label: trad('✎ Modifier'), title: trad`Modifier « ${it.name} » sur la page Athlète`, fn: () => editAthlete(it) },
    { label: trad('⧉ Dupliquer'), title: trad`Dupliquer « ${it.name} » dans ta bibliothèque`, fn: () => duplicateAthlete(it) }]
    .concat(it.id === 'current' || (it.pro && !it.edited) ? [] : [{ label: it.edited ? trad('↺ Rétablir') : trad('✕ Supprimer'), title: it.edited ? trad`Rendre à « ${it.name} » son profil d'origine` : trad`Supprimer « ${it.name} »`, fn: () => removeAthlete(it) }]);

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

  // ---------- Synchronisation Dropbox ----------

  let seenPulls = 0;

  /** Après un changement venu du nuage (autre appareil) : on relit le projet et la bibliothèque. */
  function onCloudChange(st) {
    if (st.pulls !== seenPulls) { seenPulls = st.pulls; renderProject(); D.toast(trad('Projet et bibliothèque mis à jour depuis Dropbox.')); }
  }

  /** Dropbox se relie et se quitte dans les réglages (jeu/reglages-vue.js, « Données ») ; ici, on relit le projet et la bibliothèque qui en viennent. */
  function initCloud() {
    seenPulls = PYR.cloud.status().pulls;
    PYR.cloud.onChange(onCloudChange);
    if (PYR.cloud.status().connected) PYR.cloud.sync();
  }

  function init() {
    // un ancien lien de partage pointait sur la page d'ouverture : un défi s'ouvre sur la page Jeu, une invitation sur l'écran de course
    if (/^#defi=/.test(location.hash)) { location.replace('../VirtualRide3DRealiste/index.html' + location.hash); return; }
    if (/^#live=/.test(location.hash)) { location.replace('../VirtualRide3DRealiste/course.html' + location.hash); return; }
    const on = (sel, evt, fn) => { const el = $(sel); if (el) el.addEventListener(evt, fn); };      // (chaque page n'a qu'une partie de ces éléments)
    renderProject();
    adlg = $('#ath-dlg');
    on('#ath-form', 'submit', addAthlete);
    on('#ath-close', 'click', () => adlg.close());
    on('#ath-cancel', 'click', () => adlg.close());
    if (adlg) adlg.addEventListener('click', (e) => { if (e.target === adlg) adlg.close(); });
    // une autre page a pu changer le projet pendant que celle-ci était en arrière-plan
    initCloud();
    window.addEventListener('pageshow', (e) => { const go = () => { renderProject(); PYR.cloud.syncSoon(300); }; if (e.persisted) PYR.kv.refresh().then(go, go); else go(); });
    window.addEventListener('pyr:kv', (e) => { const k = e.detail && e.detail.key; if (k === PROJECT_KEY || k === LIBRARY_KEY) renderProject(); });      // une autre page a écrit (kv.js)
  }

  /** Le projet en fichier, pour les réglages (jeu/reglages-vue.js) : les mêmes gestes, et le même fichier, que store.js sur les pages d'édition. */
  const fichier = {
    exportProject: () => JSON.stringify(Object.assign({ app: 'PaceYourRide', exportedAt: new Date().toISOString() }, readProject())),
    importProject(obj) {
      if (!obj || typeof obj !== 'object' || !obj.route) throw new Error(trad('Fichier de projet invalide'));
      const p = Object.assign({}, obj); delete p.app; delete p.exportedAt;
      if (!saveProject(p)) throw new Error(trad('enregistrement refusé'));
    },
    reset() { try { PYR.kv.removeItem(PROJECT_KEY); localStorage.removeItem(MTIME_KEY); } catch (e) { /* stockage indisponible */ } },
  };

  /** Pour projet.js : le projet et la bibliothèque, lus et écrits au même endroit. watch(fn) : fn(projet) à chaque changement, tout de suite aussi. */
  PYR.home = { PAGE, fichier, goTo, readProject, saveProject, readLibrary, saveLibrary: (lib) => writeJSON(LIBRARY_KEY, lib), hasData, projectName, setProjectName, itemOf, chooseAthlete, athleteActions, addAthlete: openAddAthlete, render: renderProject, watch(fn) { onProject = fn; renderProject(); } };

  // chargé par Commun/js/boot.js, après le document : le départ est déjà donné
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(globalThis.PYR = globalThis.PYR || {});
