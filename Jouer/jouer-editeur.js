/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — créer et modifier sans quitter le jeu : les pages posées par-dessus l'écran, la question avant d'effacer, et l'éditeur d'athlète.
 * L'éditeur de parcours est dans jouer-carte.js. Tout s'enregistre dans la bibliothèque commune (lib-cache.js : put, remove).
 *   const E = PYR.jouerEditeur;
 *   E.page({ cls, title, head, body, foot, dirty, closed }) → la page (<dialog>), avec .quit(force) ;  E.ask(question, oui) → promesse de vrai ou faux ;
 *   E.athlete({ item, done }) ;  E.copy(kind, item), E.erase(kind, item) → promesses ;  E.opened(), E.pad(touche, press) : la manette dans la page du dessus. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, C = PYR.libCache, F = PYR.forge, { h } = D, fmt = U.fmt;
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /* ---------- pages ---------- */

  const top = () => Array.from(document.querySelectorAll('dialog[open]')).pop() || null;
  const opened = () => !!top();
  /** Les messages passent sur la page du dessus : une page ouverte cache tout le reste de l'écran. */
  const host = () => { const t = document.getElementById('toasts'); if (t) (top() || document.body).append(t); };

  /** Une page par-dessus l'écran. dirty() : y a-t-il quelque chose à perdre en fermant ? closed() : une fois fermée. */
  function page({ cls, title, head, body, foot, dirty, closed }) {
    const box = h('dialog', { class: 'page-filtres editeur ' + cls, 'aria-labelledby': 'titre-editeur' }, h('header', null, h('h2', { id: 'titre-editeur' }, title), head || null), body, h('footer', null, foot));
    box.quit = async (force) => { if (box.open && (force || !dirty || !dirty() || await ask('Quitter sans enregistrer ?', 'Quitter'))) box.close(); };
    box.addEventListener('cancel', (e) => { e.preventDefault(); box.quit(); });
    // un second Échap ferme sans prévenir dans certains navigateurs : la touche est prise ici
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.quit(); } });
    box.addEventListener('close', () => { host(); box.remove(); if (closed) closed(); });
    document.body.append(box);
    box.showModal(); host();
    return box;
  }
  function ask(text, yes) {
    return new Promise((answer) => {
      let ok = false;
      const box = h('dialog', { class: 'page-filtres question', 'aria-label': text }, h('p', null, text), h('footer', null, h('button', { type: 'button', class: 'filtre', onclick: () => box.close() }, 'Annuler'), h('button', { type: 'button', class: 'voir', onclick: () => { ok = true; box.close(); } }, yes)));
      box.addEventListener('keydown', (e) => e.stopPropagation());
      box.addEventListener('close', () => { host(); box.remove(); answer(ok); });
      document.body.append(box); box.showModal(); host();
    });
  }
  /** Manette : haut et bas passent d'un réglage à l'autre, gauche et droite règlent un curseur, A valide (press), B ferme. La carte prend ses touches elle-même. */
  function pad(key, press) {
    const box = top(), act = document.activeElement;
    if (act && act.padKey && act.padKey(key)) return;
    if (key === 'B') { if (box.quit) box.quit(); else box.close(); return; }
    if (key === 'A') { press(act); return; }
    if ((key === 'left' || key === 'right') && act && act.type === 'range') { if (key === 'left') act.stepDown(); else act.stepUp(); act.dispatchEvent(new Event('input')); return; }
    const l = Array.from(box.querySelectorAll('button, input, select, [tabindex="0"]')).filter((x) => !x.disabled && x.type !== 'file' && x.offsetParent && !x.closest('.leaflet-pane, .leaflet-control')), i = l.indexOf(act);
    const n = l[U.clamp(i + (key === 'up' || key === 'left' ? -1 : 1), 0, l.length - 1)]; if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---------- la bibliothèque ---------- */

  const plainName = (it) => String(it.name || '').replace(/\s*·\s*projet en cours$/i, '').trim();
  /** Ce qui t'appartient s'enregistre à sa place ; le reste (World Tour, piste, parcours du jeu) devient une copie. */
  const mine = (kind, it) => !!it && (it.id === C.PROJECT_ID || !!PYR.library.find(C.state.lib, kind, it.id));
  function named(kind, name, data) { const d = clone(data); if (kind === 'route') d.route.name = name; else d.rider.name = name; return d; }
  function said(r, text) { D.toast(r.error ? `${text} Dropbox : ${r.error}` : text, r.error ? 'error' : undefined); }
  async function save(kind, item, name, data) {
    const id = mine(kind, item) ? item.id : '', free = C.freeName(kind, name, id), r = await C.put(kind, id, free, named(kind, free, data));
    said(r, `« ${free} » est enregistré.`);
    return r.item;
  }
  async function copy(kind, item) {
    const free = C.freeName(kind, plainName(item)), r = await C.put(kind, '', free, named(kind, free, item.data));
    said(r, `« ${free} » est dans tes ${kind === 'route' ? 'parcours' : 'coureurs'}.`);
    return r.item;
  }
  async function erase(kind, item) {
    if (!await ask(`Supprimer « ${plainName(item)} » de tes ${kind === 'route' ? 'parcours' : 'coureurs'} ?`, 'Supprimer')) return false;
    said(await C.remove(kind, item.id), `« ${plainName(item)} » est supprimé.`);
    return true;
  }

  /* ---------- l'éditeur d'athlète ---------- */

  const segs = (list, now, act) => h('div', { class: 'segments', role: 'group' }, list.map(([v, t]) => h('button', { type: 'button', 'data-v': v, 'aria-pressed': String(v === now()), onclick: (e) => { act(v); for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b.dataset.v === now())); } }, t)));

  /** item : l'athlète à modifier (null : un nouveau) ; done(élément enregistré). */
  function athlete({ item, done, closed }) {
    const own = mine('athlete', item), blank = { name: '', sex: 'm', age: 35, weight: 72, height: 178, avatar: '' };
    let R = item ? clone(item.data.rider) : Object.assign(PYR.library.newAthlete({}).rider, blank), V = F.guess(R), forged = V.exact;
    if (!item) { V = { type: 'stage', level: 25 }; forged = true; }
    if (!R.records) R.records = {};
    const first = JSON.stringify(R), touched = () => JSON.stringify(R) !== first;
    const real = !forged && Object.keys(R.records).length > 0;
    const forge = () => { Object.assign(R, F.make({ sex: R.sex, age: R.age, weight: R.weight, height: R.height, type: V.type, level: V.level })); if (!own) delete R.division; };
    if (!item) forge();

    const number = (k, label, unit, min, max, step) => {
      const i = h('input', { type: 'number', inputmode: step < 1 ? 'decimal' : 'numeric', min, max, step, value: String(R[k] === undefined ? '' : R[k]), onchange: () => { const x = Number(i.value); R[k] = i.value !== '' && Number.isFinite(x) ? U.clamp(step < 1 ? Math.round(x * 10) / 10 : Math.round(x), min, max) : blank[k]; i.value = R[k]; if (k === 'age') delete R.birthDate; if (forged) forge(); show(); } });
      return h('label', { class: 'champ' }, label, h('span', null, i, h('i', null, unit)));
    };
    const name = h('input', { type: 'text', maxlength: 30, value: item ? plainName(item) : '', placeholder: 'Son nom', autocomplete: 'off', 'aria-label': 'Nom', oninput: () => { R.name = name.value.trim(); show(); } });

    const MID = { m: { height: 178, weight: 72 }, f: { height: 167, weight: 59 } };          // tailles et poids proposés, tant qu'on n'y a pas touché
    const size = { height: number('height', 'Taille', 'cm', 120, 230, 1), weight: number('weight', 'Poids', 'kg', 25, 200, 0.1) };

    // photo
    const face = h('span', { class: 'im visage', 'aria-hidden': 'true' }), file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { R.avatar = await PYR.avatar.fromFile(f); show(); } catch (e) { D.toast(e.message || 'Photo illisible.', 'error'); } } });
    const noFace = h('button', { type: 'button', class: 'lien', onclick: () => { R.avatar = ''; show(); } }, 'Retirer'), pickFace = h('button', { type: 'button', class: 'filtre', onclick: () => file.click() });

    // profil et niveau
    const types = h('div', { class: 'cases types', role: 'group', 'aria-label': 'Profil' }, F.IDS.map((t) => h('button', { type: 'button', class: 'filtre', 'data-t': t, onclick: () => { V.type = t; forged = true; forge(); show(); } })));
    const level = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(V.level), 'aria-label': 'Niveau', oninput: () => { V.level = Number(level.value); forged = true; forge(); show(); } }), levelSay = h('output');
    const power = (k, label, unit, step, to) => { const [min, max] = F.LIMITS[k]; const i = h('input', { type: 'range', min, max: to || max, step, 'data-p': k, 'aria-label': label, oninput: () => { forged = false; Object.assign(R, F.powers(R, { [k]: Number(i.value) })); V = Object.assign({}, F.guess(R), { hand: true }); show(i); } }), o = h('output'); return { el: h('label', { class: 'seuil' }, h('span', null, label), o, i), show(a, busy) { const v = k === 'wPrime' ? a.w0 / 1000 : a[k]; if (busy !== i) i.value = v; o.textContent = `${fmt(v, step < 1 ? 1 : 0)} ${unit}`; } }; };
    const powers = [power('ftp', 'Seuil (FTP), tenu une heure', 'W', 1, 500), power('pmax', 'Puissance maximale, une seconde', 'W', 10, 2200), power('wPrime', 'Réserve au-dessus du seuil (W′)', 'kJ', 0.1, 40)];
    const web = h('div', { class: 'toile' }), numbers = h('div', { class: 'chiffres' }), rank = h('p', { class: 'rang' });

    const go = h('button', { type: 'button', class: 'voir', onclick: async () => {
      go.disabled = true;
      try { const it = await save('athlete', item, R.name || C.freeName('athlete', 'Coureur'), { rider: R }); box.quit(true); done(it); } catch (e) { D.toast('Le coureur n’a pas pu être enregistré.', 'error'); go.disabled = false; }
    } }, own || !item ? 'Enregistrer' : 'Enregistrer ma copie');
    const tools = own ? [h('button', { type: 'button', class: 'filtre', onclick: async () => { const it = await copy('athlete', { name: R.name, data: { rider: R } }); box.quit(true); done(it); } }, 'Dupliquer'), h('button', { type: 'button', class: 'filtre', onclick: async () => { if (await erase('athlete', item)) { box.quit(true); done(null); } } }, 'Supprimer')] : [];

    function show(busy) {
      const f = R.sex === 'f';
      face.style.backgroundImage = R.avatar ? `url("${R.avatar}")` : ''; face.textContent = R.avatar ? '' : (R.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      noFace.hidden = !R.avatar; pickFace.textContent = R.avatar ? 'Changer la photo' : 'Ajouter une photo';
      for (const b of types.children) { b.textContent = F.label(b.dataset.t, f ? 'f' : 'm'); b.setAttribute('aria-pressed', String(b.dataset.t === V.type)); }
      if (busy !== level) level.value = V.level;
      const a = PYR.physio.buildAthlete(R), s = PYR.riderRadar.scores(R), m = s.metrics;
      levelSay.textContent = `${V.level} sur 100`;
      for (const p of powers) p.show(a, busy);
      D.clear(web).append(PYR.libPick.radarSvg(s)); web.firstChild.setAttribute('viewBox', '-3 12 246 150');
      rank.textContent = `${PYR.jouerFiltres.division(s.division)}. La toile compare ${f ? 'cette coureuse' : 'ce coureur'} à cette catégorie.`;
      D.clear(numbers).append(...[[fmt(m.ftpKg, 1), 'W/kg'], [fmt(m.ftp), 'W au seuil'], [fmt(m.p5s), 'W sur 5 s']].map(([v, u]) => h('span', null, h('b', null, v), ' ' + u)));
      wipe.hidden = !real || !forged;
    }
    const wipe = h('p', { class: 'note' }, 'Ses records réels seront remplacés par ceux de ce profil.');
    const body = h('div', { class: 'corps' },
      h('div', { class: 'qui' }, h('div', { class: 'photo' }, face, h('div', null, pickFace, noFace, file)), h('label', { class: 'champ' }, 'Nom', name),
        segs([['f', 'Femme'], ['m', 'Homme']], () => (R.sex === 'f' ? 'f' : 'm'), (v) => { R.sex = v; if (!item) for (const k of ['height', 'weight']) { const [a, b] = v === 'f' ? [MID.m[k], MID.f[k]] : [MID.f[k], MID.m[k]]; if (R[k] === a) { R[k] = b; size[k].querySelector('input').value = b; } } if (forged) forge(); show(); }),
        h('div', { class: 'trois' }, number('age', 'Âge', 'ans', 8, 99, 1), size.height, size.weight)),
      h('div', { class: 'force' }, h('h3', null, 'Profil'), types, h('label', { class: 'seuil' }, h('span', null, 'Niveau, du débutant au meilleur du monde'), levelSay, level), wipe,
        h('details', null, h('summary', null, 'Régler ses puissances'), powers.map((p) => p.el))),
      h('div', { class: 'portrait' }, web, numbers, rank));
    const box = page({ cls: 'athlete', title: item ? (own ? 'Modifier le coureur' : 'Ta copie de ' + plainName(item)) : 'Nouveau coureur', body, dirty: touched, closed, foot: [h('button', { type: 'button', class: 'filtre', onclick: () => box.quit() }, 'Annuler'), ...tools, go] });
    show();
    (item ? go : name).focus({ preventScroll: true });
    return box;
  }

  PYR.jouerEditeur = { page, ask, pad, opened, athlete, save, copy, erase, mine, plainName, segs };
})(globalThis.PYR = globalThis.PYR || {});
