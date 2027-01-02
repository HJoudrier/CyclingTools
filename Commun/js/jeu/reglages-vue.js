/* author : Hugo Joudrier-Faure */
/* Wattlas — les réglages du jeu à l'écran, les mêmes avant la course et pendant (reglages.js : une seule valeur pour les deux).
 * Six vues : Affichage (casque VR, langue, plein écran, style, qualité, caméra, éléments à l'écran), Pilotage, Temps, Son, Partie, propre à chaque page, et Données (la place prise sur
 * cet appareil, core/stockage.js ; le cloud : relier Dropbox, mettre à jour, quitter), la même partout. Commun à l'écran de jeu
 * (Jouer/jouer-reglages.js), à la fenêtre qu'ouvre l'engrenage des autres pages (Commun/js/roue.js) et au menu de la course (menu-course.js), qui n'a pas les deux dernières. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, { h } = D, R = PYR.reglages, P = PYR.partie;
  const VIEWS = [['affichage', trad('Affichage')], ['pilotage', trad('Pilotage')], ['temps', trad('Temps')], ['son', trad('Son')], ['partie', trad('Partie')], ['donnees', trad('Données')]];
  /** Le dessin de chaque onglet, au trait comme les autres icônes : écran, guidon de route, horloge, haut-parleur (celui de la course), drapeau, et le cylindre des bases de données. */
  const ICONS = {
    affichage: ['M3 4h18v12H3z', 'M12 16v4M8 20h8'],
    pilotage: ['M12 4v4M5.5 8h13', 'M5.5 8A3.5 3.5 0 0 0 2 11.5V16a2.5 2.5 0 0 0 5 0', 'M18.5 8a3.5 3.5 0 0 1 3.5 3.5V16a2.5 2.5 0 0 1-5 0'],
    temps: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18', 'M12 7v5l3.5 2'],
    son: ['M4 9v6h4l5 4V5L8 9z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a8 8 0 0 1 0 11'],
    partie: ['M5 21V4', 'M5 4h13l-3 4 3 4H5'],
    donnees: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
  };
  /** Les drapeaux des langues, dessinés : Windows n'affiche pas ceux des polices. [chemin, couleur, épaisseur du trait (0 : plein)]. */
  const FLAGS = {
    fr: [['M0 0h10v20H0z', '#21468b', 0], ['M10 0h10v20H10z', '#fff', 0], ['M20 0h10v20H20z', '#d7263d', 0]],
    en: [['M0 0h30v20H0z', '#1f2f6b', 0], ['M0 0 30 20M30 0 0 20', '#fff', 4], ['M0 0 30 20M30 0 0 20', '#c8102e', 1.6], ['M15 0v20M0 10h30', '#fff', 6.6], ['M15 0v20M0 10h30', '#c8102e', 4]],
  };
  const flag = (l) => D.svg('svg', { viewBox: '0 0 30 20', class: 'drapeau', 'aria-hidden': 'true' }, FLAGS[l].map(([d, c, w]) => D.svg('path', w ? { d, fill: 'none', stroke: c, 'stroke-width': w } : { d, fill: c })));
  const PHONE = '(max-width: 900px), (max-width: 950px) and (max-height: 520px) and (orientation: landscape)';       // le même écran de téléphone que dans la course (hud-piste.js)
  const is = (q) => !!(window.matchMedia && window.matchMedia(q).matches);

  /** x : p() (la partie), set(patch) (la change), vrOk() (faux : aucun casque), render(), tell(texte) (un refus à dire), back() (facultatif : l'adresse où revenir une fois Dropbox relié).
   *  course (pendant la course seulement, menu-course.js) : { keep(id) : ce réglage a-t-il un sens ici ?, now(id) : sa valeur du moment si elle n'est pas celle retenue, did(id, ...valeurs) : l'appliquer aussitôt, more() : lignes en plus }. */
  PYR.reglagesVue = function (x) {
    /** Le plein écran (core/plein.js), quand le navigateur l'a (pas Safari sur iPhone). Échap ou le système le quittent aussi : la ligne suit, et un appui part de l'état réel. */
    const F = PYR.plein, Co = x.course;
    const full = () => (F && F.ok() ? [{ sec: 'affichage', id: 'plein', kind: 'oui', name: trad('Plein écran'), say: trad('Sans les barres du navigateur'), value: F.on(), set: () => (F.on() ? F.exit() : F.enter()) }] : []);
    if (F) F.listen(() => { for (const e of D.$$('.reg[data-o="plein"]')) e.setAttribute('aria-checked', String(F.on())); });
    /** Ce qui vient de la partie, le casque et le style, et entre les deux le plein écran. */
    function own() {
      const no = x.vrOk() === false, p = x.p(), style = P.STYLES[p.style].name;
      return [
        { sec: 'affichage', id: 'vr', kind: 'choix', name: trad('Casque VR'), value: !!p.vr, off: (v) => v && no && !p.vr, list: [[false, trad('Sans casque')], [true, trad('Avec casque VR')]], set: (v) => x.set({ vr: v }),
          say: no ? trad('Aucun casque ici. Ouvre Wattlas dans le navigateur de ton casque (Meta Quest, par exemple).') : Co ? trad('Le monde se recharge avec le moteur du casque ; ensuite, « Passer dans le casque » est ici.') : p.vr ? trad`En style ${style}, en vue cycliste ou en poursuite. Au départ, touche « Mettre le casque ».` : trad('La course se joue sur cet écran.') },
        // son nom dans les deux langues, pour qui ne lit pas celle de la page ; la page se recharge
        { sec: 'affichage', id: 'langue', kind: 'choix', name: 'Langue · Language', say: Co ? trad('Elle change une fois la course quittée') : '', value: Co ? trad.choisie() : trad.langue, list: trad.langues, dessin: flag, set: (l) => (Co ? trad.garder(l) : trad.choisir(l)) },
        ...full(),
        { sec: 'affichage', id: 'style', kind: 'choix', name: 'Style', say: '', value: p.style, list: Object.keys(P.STYLES).map((k) => [k, P.STYLES[k].name]), set: (v) => x.set({ style: v }) }];
    }
    /** Les réglages graphiques détaillés prennent la place des autres lignes d'Affichage, le temps qu'on y est. */
    let fine = false;
    const world = () => { const p = x.p(); return { piste: !!p.piste, style: p.style, vr: !!p.vr }; };
    const door = () => ({ sec: 'affichage', id: 'details', kind: 'geste', name: trad('Réglages graphiques détaillés'), say: fine ? trad('Choisis un préréglage, puis change ce que tu veux.') : trad('Textures, distances, ombres, lumière… un par un'),
      verb: fine ? trad('Retour') : trad('Ouvrir'), act: () => { fine = !fine; x.render(); } });
    const base = () => own().concat(R.list({ ...world(), phone: is(PHONE), touch: is('(pointer: coarse)'), vibrate: typeof navigator.vibrate === 'function', trainer: x.p().source === 'trainer' })).flatMap((it) => (it.id === 'qualite' ? [it, door()] : [it]));
    /** Pendant la course : seulement ce qui y a un sens, à sa valeur du moment ; ce qu'on change s'applique aussitôt. Un titre sans rien dessous s'en va. */
    function race() {
      // le casque et la langue se changent rarement en course : ils passent à la fin d'Affichage
      const b = base(), late = (it) => it.id === 'vr' || it.id === 'langue';
      const l = b.filter((it) => !late(it)).concat(Co.more(), { sec: 'affichage', head: trad('Casque et langue') }, b.filter(late)).filter((it) => it.head || Co.keep(it.id));
      for (const it of l) if (it.set) { const v = Co.now(it.id), set = it.set; if (v !== undefined) it.value = v; it.set = (...a) => { set(...a); Co.did(it.id, ...a); }; }
      return l.filter((it, i) => { if (!it.head) return true; const rest = l.slice(i + 1).filter((o) => o.sec === it.sec); return rest.length > 0 && !rest[0].head; });
    }
    const all = () => (Co ? race() : base());

    /* ---------- Données, sur cet appareil (core/stockage.js) ---------- */

    const T = PYR.stockage, M = { got: null, busy: false }, many = (n, mot) => `${n.toLocaleString(trad.locale)} ${mot}${n > 1 ? 's' : ''}`;
    function device() {
      const m = M.got, wait = trad('Mesure en cours…'), info = (id, name, say, value, lines) => ({ sec: 'donnees', id, kind: 'info', name, say, value, lines });
      const place = !m ? wait : (m.quota ? trad`Le navigateur accorde jusqu’à ${T.size(m.quota)}. ` : '') + (m.kept ? trad('Il n’effacera pas ces données de lui-même.') : m.kept === false ? trad('Il peut effacer ces données si l’appareil manque de place.') : '');
      const l = m && m.local, b = m && m.bases;
      return [
        info('place', trad('Place prise par le site'), place, m && m.usage ? T.size(m.usage) : ''),
        info('local', trad('Stockage local (localStorage)'), !m ? wait : l ? trad`Réglages, dernière partie et connexion Dropbox : ${many(l.count, trad('élément'))}, sur environ 5 Mo possibles.` : trad('Refusé par ce navigateur : les réglages ne sont pas gardés.'), l ? T.size(l.bytes) : ''),
        info('bases', trad('Bases de données (IndexedDB)'), !m ? wait : b ? trad('Tailles approchées, avant que le navigateur ne les compresse.') : trad('Indisponible dans ce navigateur : tout va dans le stockage local.'), b ? T.size(b.reduce((s, x) => s + (x.bytes || 0), 0)) : '',
          b && b.map((x) => [x.say, !x.read ? trad('illisible') : x.count ? `${many(x.count, trad('élément'))} · ${T.size(x.bytes)}` : trad('vide')]))];
    }
    /** Mesure à chaque ouverture de l'onglet, puis complète les lignes déjà à l'écran, sans refaire la page (le défilement et le choix en cours restent). */
    async function measure() {
      if (M.busy) return;
      M.busy = true;
      try { M.got = await T.measure(); } finally { M.busy = false; }
      for (const it of device()) for (const e of D.$$(`.reg[data-info="${it.id}"]`)) e.replaceChildren(...row(it).childNodes);
    }

    /* ---------- Données, dans le cloud : Dropbox (core/cloud.js) ---------- */

    const LIB = 'paceyourride.library.v1';
    /** Met à jour : Pace Your Ride envoie et reçoit (ses pages d'édition, ouvertes sur un projet, envoient seulement) ; les autres applications relisent (lib-cache.js). */
    const sends = () => !PYR.storageNs || PYR.storageNs === 'paceyourride', editing = () => PYR.appId === 'pro';
    async function update() {
      try {
        if (sends()) await PYR.cloud.sync(editing());
        else if (await PYR.libCache.refresh() === 'vide') { x.render(); x.tell(trad('Ton Dropbox ne contient encore rien.')); return; }
        else window.dispatchEvent(new CustomEvent('pyr:kv', { detail: { key: LIB } }));      // la page montre ce qui vient d'arriver
      } catch (e) { /* l'erreur est dans l'état, et sur la ligne */ }
      x.render();
    }
    function dropbox() {
      const st = PYR.cloud.status(), geste = (id, name, say, verb, act, main) => ({ sec: 'donnees', id, kind: 'geste', name, say, verb, act, main, busy: st.busy });
      if (!st.connected) return [geste('relier', trad('Dropbox n’est pas relié'), st.error || trad('Relie ton compte pour retrouver tes parcours et tes coureurs sur tous tes appareils. Sans lui, ils restent sur celui-ci.'), trad('Relier Dropbox'), () => PYR.cloud.login(x.back && x.back()).catch((e) => x.tell(e.message)), true)];
      const when = st.lastSync ? trad`Dernière mise à jour : ${new Date(st.lastSync).toLocaleString(trad.locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : trad('Pas encore mis à jour sur cet appareil.');
      const does = !sends() ? trad('Reprend ce qui vient de tes autres appareils.') : editing() ? trad('Envoie ce que tu as changé ici.') : trad('Envoie et reprend ce qui a changé.');
      return [geste('actualiser', trad('Dropbox est relié'), st.busy ? trad('Échange avec ton Dropbox…') : st.error || `${when} ${does}`, trad('Mettre à jour'), update, true),
        geste('quitter', trad('Quitter Dropbox sur cet appareil'), trad('Tes parcours et tes coureurs restent ici et dans ton Dropbox.'), trad('Quitter'), () => { PYR.cloud.logout(); x.render(); }),
        { sec: 'donnees', id: 'fichiers', kind: 'info', name: trad('Ce que Wattlas range dans ton Dropbox'), say: trad('Dans le dossier de l’application.'), value: '', lines: [[trad('Projet en cours, plan et bibliothèque'), 'paceyourride.json'], [trad('Fonds de carte des parcours'), trad('dossier tiles')]] }];
    }

    /* ---------- Données, le projet de Pace Your Ride (ses pages seulement) : le sortir, le reprendre, repartir de zéro ---------- */

    const again = () => { const go = () => location.reload(); PYR.kv.flush().then(go, go); };
    function project() {
      const st = PYR.appId === 'pro' ? PYR.store : PYR.home && PYR.home.fichier;           // les pages d'édition ont le projet en main ; l'accueil et la bibliothèque, la sauvegarde
      if (!st) return [];
      const geste = (id, name, say, verb, act) => ({ sec: 'donnees', id, kind: 'geste', name, say, verb, act });
      const take = async (f) => { try { st.importProject(JSON.parse(await D.readFile(f))); again(); } catch (e) { x.tell(trad('Import impossible : ') + e.message); } };
      return [{ head: trad('Projet en cours') },
        geste('exporter', trad('Exporter le projet'), trad('Un fichier avec le parcours, l’athlète, le matériel et la météo.'), trad('Exporter'), () => { D.download('projet-wattlas.json', st.exportProject(), 'application/json'); }),
        geste('importer', trad('Importer un projet'), trad('Il remplace le projet en cours. Ta bibliothèque ne change pas.'), trad('Choisir un fichier'), () => { const i = h('input', { type: 'file', accept: '.json,application/json' }); i.addEventListener('change', () => { if (i.files[0]) take(i.files[0]); }); i.click(); }),
        geste('zero', trad('Tout réinitialiser'), trad('Parcours, athlète et matériel du projet repartent de zéro. Ta bibliothèque ne change pas.'), trad('Réinitialiser'), () => { if (confirm(trad('Tout réinitialiser (parcours, portions, cycliste, vélo) ?'))) { st.reset(); again(); } })];
    }

    /** L'inclinaison : sur iPhone, l'autorisation se demande pendant le geste. */
    async function tilt(it, on) {
      const E = window.DeviceOrientationEvent;
      if (on && E && typeof E.requestPermission === 'function') { let ok = false; try { ok = (await E.requestPermission()) === 'granted'; } catch (e) { /* refusée */ } if (!ok) { x.tell(trad('Le téléphone a refusé l’accès au capteur d’inclinaison.')); return; } }
      it.set(on); x.render();
    }

    function row(it) {
      const act = (...a) => { if (it.id === 'inclinaison') { tilt(it, a[0]); return; } it.set(...a); x.render(); };
      const text = h('span', { class: 'quoi' }, h('b', null, it.name), it.say ? h('small', null, it.say) : null);
      if (it.kind === 'oui') return h('button', { type: 'button', class: 'reg oui', role: 'switch', 'aria-checked': String(it.value), 'data-o': it.id, onclick: () => act(!it.value) }, text, h('i', { 'aria-hidden': 'true' }));
      if (it.kind === 'geste') return h('div', { class: 'reg geste', role: 'group', 'aria-label': it.name, 'aria-busy': String(!!it.busy) }, text, h('div', { class: 'pastilles' },
        h('button', { type: 'button', class: it.main ? 'fort' : null, 'data-o': it.id, 'aria-disabled': it.busy ? 'true' : null, onclick: () => { if (!it.busy) it.act(); } }, it.verb)));
      if (it.kind === 'info') return h('div', { class: 'reg info', role: 'group', 'aria-label': it.name, 'data-info': it.id, tabindex: '-1' }, text, it.value ? h('b', { class: 'taille' }, it.value) : null,
        it.lines ? h('dl', null, it.lines.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))) : null);
      const many = it.kind === 'cases';
      return h('div', { class: 'reg' + (it.id.startsWith('cas-') ? ' serre' : ''), role: 'group', 'aria-label': it.name }, text, h('div', { class: 'pastilles' + (many ? ' plusieurs' : '') }, it.list.map(([id, name, lit]) => {
        const on = many ? lit : id === it.value, off = !!(it.off && it.off(id));
        return h('button', { type: 'button', 'data-o': `${it.id}:${id}`, 'aria-pressed': String(on), 'aria-disabled': off ? 'true' : null, onclick: () => { if (off) return; if (many) act(id, !on); else if (!on) act(id); } }, it.dessin ? [it.dessin(id), name] : name);
      })));
    }

    /** Les réglages d'une vue, et les vues qui en ont (« Partie » et « Données » toujours) : { sub (celle à montrer), page (la même, ou ses réglages détaillés : une page de plus à faire défiler), views, list }. */
    function view(want) {
      const l = all(), views = VIEWS.filter(([id]) => (!Co && (id === 'partie' || id === 'donnees')) || l.some((it) => it.sec === id)), sub = views.some(([id]) => id === want) ? want : 'affichage';
      if (sub !== 'affichage') fine = false;
      if (sub === 'donnees') measure();
      return { sub, page: fine ? sub + '-details' : sub, views, list: fine ? [door(), ...R.list({ ...world(), details: true })] : sub === 'donnees' ? [...project(), { head: trad('Sur cet appareil') }, ...device(), { head: 'Cloud' }, ...dropbox()] : l.filter((it) => it.sec === sub) };
    }

    /** Ce que porte le bouton d'une vue : son icône (un décor, le nom reste écrit et lu) et son nom ; ico : celle d'une vue du menu de la course. */
    const tab = (id, name, ico) => [D.svg('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, (ico || ICONS[id]).map((d) => D.svg('path', { d }))), h('span', null, name)];

    /** Clavier et manette : ↑ ↓ d'un réglage à l'autre, ← → dans ses pastilles, sinon d'une vue à l'autre. */
    function move(box, dx, dy, act) {
      const chips = act && act.closest('.pastilles');
      if (dx && chips) { const l = [...chips.children]; l[Math.max(0, Math.min(l.length - 1, l.indexOf(act) + dx))].focus(); return; }
      if (dx) { const l = D.$$('.segments button', box), i = l.findIndex((b) => b.getAttribute('aria-pressed') === 'true'), n = l[(i + dx + l.length) % l.length]; n.focus(); n.click(); return; }
      const rows = D.$$('.segments, :is(.op, .regs) > :is(.reg, a, button)', box), i = rows.findIndex((r) => r.contains(act)), r = rows[i < 0 ? 1 : Math.max(0, Math.min(rows.length - 1, i + dy))];
      if (!r) return;
      (r.matches('a, button') ? r : D.$('[aria-pressed=true]', r) || D.$('button', r) || r).focus();
      r.scrollIntoView({ block: 'nearest' });
    }

    return { view, tab, row, move };
  };
})(globalThis.PYR = globalThis.PYR || {});
