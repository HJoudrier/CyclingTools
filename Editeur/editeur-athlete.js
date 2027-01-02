/* author : Hugo Joudrier-Faure */
/* Wattlas, éditeur — les pages posées par-dessus l'écran, la question avant d'effacer, l'enregistrement dans la bibliothèque, et la page d'un athlète.
 * Un parcours s'ouvre sur la page Parcours (ui/route-draft.js). Tout s'enregistre dans la bibliothèque commune (lib-cache.js : put, remove).
 *   const E = PYR.editeurAthlete;
 *   E.page({ cls, title, head, body, foot, dirty, closed }) → la page (<dialog>), avec .quit(force) ;  E.ask(question, oui) → promesse de vrai ou faux ;
 *   E.athlete({ item, done }) : le profil et le niveau, puis toutes les valeurs par famille (editeur-valeurs.js) ;  E.copy(kind, item), E.erase(kind, item) → promesses. */
(function (PYR) {
  'use strict';

  const U = PYR.util, D = PYR.dom, C = PYR.libCache, F = PYR.forge, A = PYR.editeurValeurs, K = PYR.editeurCourbes, { h } = D, fmt = U.fmt;
  const clone = (x) => JSON.parse(JSON.stringify(x)), division = (d) => d.label.replace(/ \(.*/, '');

  /* ---------- pages ---------- */

  const top = () => Array.from(document.querySelectorAll('dialog[open]')).pop() || null;
  /** Les messages passent sur la page du dessus : une page ouverte cache tout le reste de l'écran. */
  const host = () => { const t = document.getElementById('toasts'); if (t) (top() || document.body).append(t); };

  /** Une page par-dessus l'écran. dirty() : y a-t-il quelque chose à perdre en fermant ? closed() : une fois fermée. */
  function page({ cls, title, head, body, foot, dirty, closed }) {
    const box = h('dialog', { class: 'page-filtres editeur ' + cls, 'aria-labelledby': 'titre-editeur' }, h('header', null, h('h2', { id: 'titre-editeur' }, title), head || null), body, h('footer', null, foot));
    box.quit = async (force) => { if (box.open && (force || !dirty || !dirty() || await ask(trad('Quitter sans enregistrer ?'), trad('Quitter')))) box.close(); };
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
      const box = h('dialog', { class: 'page-filtres question', 'aria-label': text }, h('p', null, text), h('footer', null, h('button', { type: 'button', class: 'filtre', onclick: () => box.close() }, trad('Annuler')), h('button', { type: 'button', class: 'voir', onclick: () => { ok = true; box.close(); } }, yes)));
      box.addEventListener('keydown', (e) => e.stopPropagation());
      box.addEventListener('close', () => { host(); box.remove(); answer(ok); });
      document.body.append(box); box.showModal(); host();
    });
  }
  /* ---------- la bibliothèque ---------- */

  const plainName = (it) => String(it.name || '').replace(/\s*·\s*(?:projet en cours|current project)$/i, '').trim();
  /** Ce qui t'appartient s'enregistre à sa place ; le reste (World Tour, piste, parcours du jeu) devient une copie. */
  const mine = (kind, it) => !!it && (it.id === C.PROJECT_ID || !!PYR.library.find(C.state.lib, kind, it.id));
  function named(kind, name, data) { const d = clone(data); if (kind === 'route') d.route.name = name; else d.rider.name = name; return d; }
  function said(r, text) { D.toast(r.error ? trad`${text} Dropbox : ${r.error}` : text, r.error ? 'error' : undefined); }
  async function save(kind, item, name, data) {
    const id = mine(kind, item) ? item.id : '', free = C.freeName(kind, name, id), r = await C.put(kind, id, free, named(kind, free, data));
    said(r, trad`« ${free} » est enregistré.`);
    return r.item;
  }
  async function copy(kind, item) {
    const free = C.freeName(kind, plainName(item)), r = await C.put(kind, '', free, named(kind, free, item.data));
    said(r, trad`« ${free} » est dans tes ${kind === 'route' ? trad('parcours', 'pluriel') : trad('athlètes')}.`);
    return r.item;
  }
  async function erase(kind, item) {
    if (!await ask(trad`Supprimer « ${plainName(item)} » de tes ${kind === 'route' ? trad('parcours', 'pluriel') : trad('athlètes')} ?`, trad('Supprimer'))) return false;
    said(await C.remove(kind, item.id), trad`« ${plainName(item)} » est supprimé.`);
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
    let real = !forged && Object.keys(R.records).length > 0 && !F.modelled(R);          // des records mesurés, ou tapés ici
    const now = () => ({ sex: R.sex, age: R.age, weight: R.weight, height: R.height, type: V.type, level: V.level }), kept = new Set();          // kept : ce qui a été réglé ici, que le profil ne reprend pas
    let base = forged ? now() : null;
    const forge = () => {
      const m = F.remake(R, base, base = now());
      for (const k of kept) if (k in m) m[k] = R[k]; else if (A.BY[k] && A.BY[k].physio) m.physio[k] = R.physio[k];
      Object.assign(R, m); if (!own && !kept.has('division')) delete R.division;
    };
    if (!item) forge();
    const first = JSON.stringify(R), touched = () => JSON.stringify(R) !== first;
    /** Une puissance posée à la main : le profil et le niveau ne font plus que lui ressembler. */
    const byHand = (set) => { Object.assign(R, set); forged = false; base = null; V = F.guess(R); };
    function put(id, v) {
      const f = A.BY[id], set = A.write(R, id, v);
      if (f.view === 'puissance' && !f.physio) byHand(set);
      else { Object.assign(R, set); if (id === 'weight' || id === 'height') { if (forged) forge(); } else kept.add(id); }
      show();
    }

    const number = (k, label, unit, min, max, step) => {
      const i = h('input', { type: 'number', inputmode: step < 1 ? 'decimal' : 'numeric', min, max, step, value: String(R[k] === undefined ? '' : R[k]), onchange: () => { const x = Number(i.value); R[k] = i.value !== '' && Number.isFinite(x) ? U.clamp(step < 1 ? Math.round(x * 10) / 10 : Math.round(x), min, max) : blank[k]; i.value = R[k]; if (k === 'age') delete R.birthDate; if (forged) forge(); show(); } });
      return h('label', { class: 'champ' }, label, h('span', null, i, h('i', null, unit)));
    };
    const name = h('input', { type: 'text', maxlength: 30, value: item ? plainName(item) : '', placeholder: trad('Son nom'), autocomplete: 'off', 'aria-label': trad('Nom'), oninput: () => { R.name = name.value.trim(); show(); } });

    const MID = { m: { height: 178, weight: 72 }, f: { height: 167, weight: 59 } };          // tailles et poids proposés, tant qu'on n'y a pas touché
    const size = { age: number('age', trad('Âge'), trad('ans'), 8, 99, 1), height: number('height', trad('Taille'), 'cm', 120, 230, 1), weight: number('weight', trad('Poids'), 'kg', 25, 200, 0.1) };

    // photo
    const face = h('span', { class: 'im visage', 'aria-hidden': 'true' }), file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { R.avatar = await PYR.avatar.fromFile(f); show(); } catch (e) { D.toast(e.message || trad('Photo illisible.'), 'error'); } } });
    const noFace = h('button', { type: 'button', class: 'lien', onclick: () => { R.avatar = ''; show(); } }, trad('Retirer')), pickFace = h('button', { type: 'button', class: 'filtre', onclick: () => file.click() });

    // profil et niveau
    const types = h('div', { class: 'cases types', role: 'group', 'aria-label': trad('Profil') }, F.IDS.map((t) => h('button', { type: 'button', class: 'filtre', 'data-t': t, onclick: () => { V.type = t; forged = true; forge(); show(); } })));
    const level = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(V.level), 'aria-label': trad('Niveau'), oninput: () => { V.level = Number(level.value); forged = true; forge(); show(); } }), levelSay = h('output');
    const group = h('select', { 'aria-label': trad('Catégorie'), onchange: () => { R.division = group.value; kept.add('division'); show(); } }, h('option', { value: '' }), PYR.riderRadar.DIVISIONS.map((d) => h('option', { value: d.id }, d.label)));

    // toutes les valeurs, par famille
    const cells = {}, marks = [];
    const cell = (f, set) => {
      let typed = false;
      const back = h('button', { type: 'button', class: 'lien', 'aria-label': trad`${f.name} : ${f.undo ? trad('effacer ce record') : trad('revenir à l’estimation')}`, onclick: () => { set(''); (i || back).focus(); } }, f.undo || trad('Estimer')), guess = h('em', null, trad('Estimé'));
      const i = f.list ? null : h('input', { type: 'number', inputmode: f.step < 1 ? 'decimal' : 'numeric', min: f.min, max: f.max, step: 'any', 'aria-label': `${f.name}${f.unit ? ', ' + f.unit : ''}`, oninput: () => { typed = true; }, onchange: () => { typed = false; set(i.value); }, onblur: () => { if (typed) { typed = false; set(i.value); } } });          // retaper la valeur estimée la fixe
      const pick = f.list && h('div', { class: 'segments', role: 'group', 'aria-label': f.name }, f.list.map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => set(v) }, t)));
      const sure = A.SURE.includes(f.id), el = h('div', { class: 'valeur' }, h('div', { class: 'nom-valeur' }, h('b', null, f.name), sure ? null : [guess, back]), i ? h('span', { class: 'saisie' }, i, h('i', null, f.unit)) : pick, f.say ? h('small', null, f.say) : null);
      return { el, show(v, given) { el.classList.toggle('devine', !given); guess.hidden = given; back.hidden = !given; if (i) i.value = v; else for (const b of pick.children) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === v)); } };
    };
    const curves = K.LIST.map((c) => Object.assign(K.chart(c.id), { view: c.view })), draw = () => { for (const c of curves) if (c.view === view) c.show(R); };          // seules les courbes à l'écran se redessinent
    const family = (v) => h('section', { class: 'famille', 'data-vue': v.id, role: 'tabpanel', 'aria-labelledby': 'onglet-' + v.id }, curves.some((c) => c.view === v.id) ? h('div', { class: 'courbes' }, curves.filter((c) => c.view === v.id).map((c) => c.el)) : null, h('div', { class: 'valeurs' }, A.FIELDS.filter((f) => f.view === v.id).map((f) => (cells[f.id] = cell(f, (x) => put(f.id, x))).el)), v.id === 'puissance' ? records : null);
    const redraw = h('button', { type: 'button', class: 'filtre', onclick: () => { byHand({ records: F.recordsOf(R) }); real = false; show(); } }, trad('Recalculer d’après ses puissances')), clear = h('button', { type: 'button', class: 'filtre', onclick: () => { byHand({ records: {} }); real = false; show(); } }, trad('Tout effacer'));
    const records = h('div', { class: 'records' }, h('h3', null, trad('Records par durée')), h('p', null, trad('La meilleure puissance tenue sur chaque durée. Une durée sans record est estimée d’après les autres.')),
      h('div', { class: 'valeurs' }, A.records(R).map((x) => { const c = cell({ id: x.d, name: x.name, unit: 'W', min: 10, max: 3000, step: 1, undo: trad('Effacer') }, (v) => { byHand(A.setRecord(R, x.d, v)); real = true; show(); }); marks.push(c); return c.el; })), h('div', { class: 'gestes' }, redraw, clear));
    const VIEWS = [{ id: 'profil', name: trad('Profil') }, ...A.VIEWS];
    let view = 'profil';
    const tabs = h('div', { class: 'onglets', role: 'tablist', 'aria-label': trad('Valeurs de l’athlète'), onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); tab(VIEWS[(VIEWS.findIndex((v) => v.id === view) + d + VIEWS.length) % VIEWS.length].id, true); } }, VIEWS.map((v) => h('button', { type: 'button', role: 'tab', id: 'onglet-' + v.id, 'data-v': v.id, onclick: () => tab(v.id) }, v.name)));
    function tab(id, focus) {
      view = id; body.dataset.vue = id; body.scrollTop = 0;
      for (const b of tabs.children) { const on = b.dataset.v === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) { b.scrollIntoView({ block: 'nearest', inline: 'center' }); if (focus) b.focus(); } }
      for (const s of body.querySelectorAll('.famille')) s.hidden = s.dataset.vue !== id;
      draw();
    }
    const web = h('div', { class: 'toile' }), numbers = h('div', { class: 'chiffres' }), rank = h('p', { class: 'rang' });

    const go = h('button', { type: 'button', class: 'voir', onclick: async () => {
      go.disabled = true;
      try { const it = await save('athlete', item, R.name || C.freeName('athlete', trad('Athlète')), { rider: R }); box.quit(true); done(it); } catch (e) { D.toast(trad('L’athlète n’a pas pu être enregistré.'), 'error'); go.disabled = false; }
    } }, own || !item ? trad('Enregistrer') : trad('Enregistrer ma copie'));
    const tools = own ? [h('button', { type: 'button', class: 'filtre', onclick: async () => { const it = await copy('athlete', { name: R.name, data: { rider: R } }); box.quit(true); done(it); } }, trad('Dupliquer')), h('button', { type: 'button', class: 'filtre', onclick: async () => { if (await erase('athlete', item)) { box.quit(true); done(null); } } }, trad('Supprimer'))] : [];

    function show(busy) {
      const f = R.sex === 'f';
      face.style.backgroundImage = R.avatar ? `url("${R.avatar}")` : ''; face.textContent = R.avatar ? '' : (R.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      noFace.hidden = !R.avatar; pickFace.textContent = R.avatar ? trad('Changer la photo') : trad('Ajouter une photo');
      for (const b of types.children) { b.textContent = F.label(b.dataset.t, f ? 'f' : 'm'); b.setAttribute('aria-pressed', String(b.dataset.t === V.type)); }
      if (busy !== level) level.value = V.level;
      const s = PYR.riderRadar.scores(R), m = s.metrics, all = A.read(R);
      levelSay.textContent = trad`${V.level} sur 100`;
      for (const f of A.FIELDS) cells[f.id].show(all[f.id].v, all[f.id].given);
      A.records(R).forEach((x, n) => marks[n].show(x.v, x.given)); clear.disabled = !Object.keys(R.records).length; redraw.disabled = F.modelled(R);
      for (const k of ['height', 'weight', 'age']) if (document.activeElement !== size[k].querySelector('input')) size[k].querySelector('input').value = R[k];
      group.options[0].textContent = trad`D’après ses puissances (${division(PYR.riderRadar.scores(Object.assign({}, R, { division: '' })).division).toLowerCase()})`; group.value = R.division || '';
      D.clear(web).append(PYR.libPick.radarSvg(s)); web.firstChild.setAttribute('viewBox', '-3 12 246 150');
      rank.textContent = trad`${division(s.division)}. La toile compare cet athlète à cette catégorie.`;
      D.clear(numbers).append(...[[fmt(m.ftpKg, 1), 'W/kg'], [fmt(m.ftp), trad('W au seuil')], [fmt(m.p5s), trad('W sur 5 s')]].map(([v, u]) => h('span', null, h('b', null, v), ' ' + u)));
      wipe.hidden = !real || !forged;
      draw();
    }
    const wipe = h('p', { class: 'note' }, trad('Ses records seront remplacés par ceux de ce profil.'));
    const body = h('div', { class: 'corps' },
      h('div', { class: 'qui' }, h('div', { class: 'photo' }, face, h('div', null, pickFace, noFace, file)), h('label', { class: 'champ' }, trad('Nom'), name),
        segs([['f', trad('Femme')], ['m', trad('Homme')]], () => (R.sex === 'f' ? 'f' : 'm'), (v) => { R.sex = v; if (!item) for (const k of ['height', 'weight']) { const [a, b] = v === 'f' ? [MID.m[k], MID.f[k]] : [MID.f[k], MID.m[k]]; if (R[k] === a) { R[k] = b; size[k].querySelector('input').value = b; } } if (forged) forge(); show(); }),
        h('div', { class: 'trois' }, size.age, size.height, size.weight)),
      h('div', { class: 'force' }, h('h3', null, trad('Profil')), types, h('label', { class: 'seuil' }, h('span', null, trad('Niveau, du débutant au meilleur du monde')), levelSay, level), wipe,
        h('label', { class: 'champ' }, trad('Catégorie'), group)),
      A.VIEWS.map(family),
      h('div', { class: 'portrait' }, web, numbers, rank));
    const box = page({ cls: 'athlete', title: item ? (own ? trad('Modifier l’athlète') : trad('Ta copie de ') + plainName(item)) : trad('Nouvel athlète'), body: [tabs, body], dirty: touched, closed, foot: [h('button', { type: 'button', class: 'filtre', onclick: () => box.quit() }, trad('Annuler')), ...tools, go] });
    show(); tab('profil');
    (item ? go : name).focus({ preventScroll: true });
    return box;
  }

  PYR.editeurAthlete = { page, ask, athlete, save, copy, erase, mine, plainName, segs };
})(globalThis.PYR = globalThis.PYR || {});
