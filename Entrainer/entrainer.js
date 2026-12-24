/* author : Hugo Joudrier-Faure */
/* Wattlas — S'entraîner (Entrainer/index.html), trois vues :
 *   Séances   les séances livrées et celles du cycliste ; à droite, la séance choisie, la course qu'elle deviendra, l'export et le départ
 *   Mon plan  un objectif, une date, des heures : macro-cycles, micro-cycles et séances de chaque jour (engine/plan-entrainement.js)
 *   Éditeur   les blocs se règlent sur le dessin (tirer une barre vers le haut ou vers la droite) ou aux boutons
 * « C'est parti » met la séance dans la partie (jeu/partie.js) et ouvre l'écran de jeu sur le choix des pédales. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, C = PYR.libCache, L = PYR.library, P = PYR.partie, Se = PYR.seance, Base = PYR.seancesBase, X = PYR.scenario, V = PYR.seanceVue, Pl = PYR.planEntrainement, J = PYR.journal;
  const { $, $$, h } = D;
  const SEEN = 'paceyourride.entrainer.v1';
  const today = () => J.day(Date.now());
  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const S = { v: 'seances', goal: '', sel: 'base:sweet-3x12', open: false, planKey: '', seed: 1 + Math.floor(Math.random() * 1e6), week: -1, form: null, ed: null, hist: [], at: 0 };

  /* ---------- données ---------- */

  const mine = () => C.items('workout').map((it) => Object.assign(Se.normalize(it.data) || {}, { id: it.id, name: it.name, mine: true })).filter((w) => w.blocks);
  const all = () => mine().concat(Base.LIST);
  const find = (id) => all().find((w) => w.id === id) || null;
  function ftp() { const a = P.athlete(P.read()), f = a && a.data.rider ? Number(a.data.rider.ftp) : 0; return f > 0 ? Math.round(f) : 250; }
  function riderName() { const a = P.athlete(P.read()); return a && a.data.rider && a.data.rider.name || ''; }

  /** Range un élément (séance ou plan) : remplace celui d'identifiant id, sinon en ajoute un ; puis Dropbox s'il est relié. */
  function keep(kind, id, name, data) {
    let it = id ? L.find(C.state.lib, kind, id) : null;
    if (it) { it.data = JSON.parse(JSON.stringify(data)); it.name = String(name).slice(0, 60); it.savedAt = Math.max(Date.now(), it.savedAt + 1); } else it = L.add(C.state.lib, kind, name, data);
    commit();
    return it;
  }
  function drop(kind, id) { L.remove(C.state.lib, kind, id); commit(); }
  function commit() {
    C.state.memo = {}; C.save();
    if (PYR.cloud.status().connected) PYR.cloud.saveLibrary(C.state.lib).then((lib) => { C.state.lib = lib; C.state.memo = {}; C.save(); }, () => {});
  }
  const planItem = () => C.items('plan')[0] || null;

  /* ---------- petits outils ---------- */

  const stat = (w) => { const s = Se.stats(w); return `${Se.fmt(s.s)}, charge ${Math.round(s.tss)}`; };
  const btn = (txt, act, cls) => h('button', { type: 'button', class: cls || 'b', onclick: act }, txt);
  function save(blob, name) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  function exporter(w) {
    const box = h('div', { class: 'menu', role: 'group', 'aria-label': 'Formats', hidden: true }, Object.keys(Se.FORMATS).map((k) => { const F = Se.FORMATS[k]; return btn([h('b', null, F.name), h('small', null, F.say)], () => { save(new Blob([F.make(w, ftp())], { type: F.mime }), Se.fileName(w, k)); box.hidden = true; }, 'fmt'); }));
    const b = h('button', { type: 'button', class: 'b', 'aria-expanded': 'false', onclick: () => { box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); } }, 'Exporter');
    return h('div', { class: 'exp' }, b, box);
  }

  function start(w, planKey) {
    let source = {};
    try { if (!localStorage.getItem(SEEN)) { source = { source: 'trainer' }; localStorage.setItem(SEEN, '1'); } } catch (e) { /* stockage indisponible */ }
    const p = P.read(), clean = Se.normalize(w);
    P.write(P.choose(p, Object.assign(source, { seance: { w: clean, seed: S.seed, erg: p.seance ? p.seance.erg : true, plan: planKey || '' } })));
    PYR.kv.flush().catch(() => {}).then(() => { location.href = PYR.root + 'Jouer/index.html?ouvre=pedales'; });
  }

  /* ---------- séances ---------- */

  function viewSeances() {
    const goals = Object.keys(Se.GOALS).filter((g) => all().some((w) => w.goal === g)), own = mine();
    const list = h('div', { class: 'liste' });
    const row = (w) => h('button', { type: 'button', class: 'ligne', 'data-id': w.id, 'aria-pressed': String(w.id === S.sel), onclick: () => { S.sel = w.id; S.planKey = ''; S.open = true; render(); } },
      h('span', { class: 'mini', 'aria-hidden': 'true' }, V.chart(w, { height: 60, label: false })), h('span', null, h('b', null, w.name), h('small', null, stat(w))));
    const put = (title, l) => { if (l.length) list.append(h('h2', null, title), ...l.map(row)); };
    if (S.goal === 'mine') put('Mes séances', own);
    else { put('Mes séances', S.goal ? own.filter((w) => w.goal === S.goal) : own); for (const g of goals) if (!S.goal || S.goal === g) put(Se.GOALS[g], Base.of(g)); }
    const chip = (id, name) => h('button', { type: 'button', 'aria-pressed': String(S.goal === id), onclick: () => { S.goal = id; render(); } }, name);
    const w = find(S.sel) || S.adhoc || Base.LIST[0];
    return h('div', { class: 'deux' + (S.open ? ' ouvert' : '') },
      h('section', { class: 'gauche', 'aria-label': 'Bibliothèque de séances' },
        h('div', { class: 'puces', role: 'group', 'aria-label': 'Famille' }, chip('', 'Toutes'), own.length ? chip('mine', 'Les miennes') : null, goals.map((g) => chip(g, Se.GOALS[g]))),
        list,
        h('div', { class: 'pied' }, btn('Nouvelle séance', () => edit(null)), btn('Ouvrir un fichier', () => $('#fichier').click()))),
      detail(w));
  }

  /** La séance choisie : son dessin, la course qu'elle deviendra, et ce qu'on peut en faire. */
  function detail(w) {
    const st = Se.stats(w, ftp()), F = ftp(), sc = X.write(w, { ftp: F, mass: 82, seed: S.seed }), up = sc.points.reduce((t, p, i) => (i && p[2] > sc.points[i - 1][2] ? t + p[2] - sc.points[i - 1][2] : t), 0);
    const plan = S.planKey ? S.planKey.split('|')[1] : '';
    return h('section', { class: 'droite', 'aria-label': w.name },
      btn('Retour aux séances', () => { S.open = false; render(); }, 'b retour'),
      h('div', { class: 'tete' }, h('h1', null, w.name), w.note ? h('p', null, w.note) : null, plan ? h('p', { class: 'pl' }, `Prévue ${longDate(plan)} dans ton plan.`) : null),
      h('div', { class: 'dessin' }, V.chart(w, { height: 200, line: true }), h('span', { class: 'trait', style: { bottom: 100 / V.topOf(w) + '%' } }, `${F} W`)),
      h('p', { class: 'chiffres' }, h('b', null, Se.fmt(st.s)), h('span', null, `charge ${Math.round(st.tss)}`), h('span', null, `intensité ${Math.round(st.IF * 100)} %`), h('span', null, `${Math.round(sc.length / 1000)} km, ${Math.round(up / 10) * 10} m à grimper`)),
      h('div', { class: 'colonnes' },
        h('div', null, h('h2', null, 'Les blocs'), h('ol', { class: 'blocs' }, w.blocks.map((b) => h('li', { style: { '--z': Se.zoneOf(b.k === 'free' ? 0.6 : b.k === 'steady' || b.k === 'reps' ? b.a : (b.a + b.b) / 2).color } }, Se.describe(b))))),
        h('div', null, h('h2', null, 'La course'), h('ol', { class: 'recit' }, X.story(sc).map((e) => h('li', null, h('time', null, Se.fmt(e.t)), h('span', null, e.title, e.n > 1 ? ` × ${e.n}` : '')))), btn('Autre scénario', () => { S.seed = 1 + Math.floor(Math.random() * 1e6); render(); }, 'b fin'))),
      h('div', { class: 'actes' },
        h('button', { type: 'button', class: 'go', onclick: () => start(w, S.planKey) }, 'C’est parti'),
        btn(w.mine ? 'Modifier' : 'Copier et modifier', () => edit(w)), exporter(w),
        w.mine ? btn('Supprimer', () => { if (confirm(`Supprimer « ${w.name} » ?`)) { drop('workout', w.id); S.sel = Base.LIST[0].id; S.open = false; render(); } }) : null));
  }

  /* ---------- plan ---------- */

  const DATE = { weekday: 'long', day: 'numeric', month: 'long' };
  const longDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', DATE);
  const shortDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const hours = (m) => `${String(Math.round(m / 6) / 10).replace('.', ',')} h`;

  function viewPlan() {
    const it = planItem();
    if (!it || S.form) return planForm(it);
    const plan = Pl.build(it.data), now = Pl.weekAt(plan, today()), i = S.week >= 0 ? Math.min(S.week, plan.weeks.length - 1) : Math.max(0, now < 0 && today() > plan.p.start ? plan.weeks.length - 1 : now);
    const w = plan.weeks[i], G = Pl.GOALS[plan.p.goal], f = plan.phases.find((x) => x.id === w.phase), done = (d) => J.doneOf(it.id + '|' + d);
    return h('div', { class: 'plan' },
      h('div', { class: 'tete' }, h('h1', null, G.name), h('p', null, `${plan.p.weeks} semaines, ${hours(plan.p.hours * 60)} par semaine${plan.p.event ? `, objectif ${longDate(plan.p.event)}` : ''}.`), h('div', { class: 'btns' }, btn('Changer le plan', () => { S.form = Object.assign({}, plan.p); render(); }), btn('Supprimer', () => { if (confirm('Supprimer ce plan ? Les séances faites restent dans le journal.')) { drop('plan', it.id); render(); } }))),
      weeksChart(plan, i, now, (k) => { S.week = k; render(); }),
      h('section', { class: 'semaine' },
        h('div', { class: 'sem-tete' }, h('h2', null, `Semaine ${i + 1}`), h('p', null, h('b', null, f.name), w.easy ? ', semaine allégée. Le corps assimile : ne la saute pas.' : `, ${w.step ? `charge ${w.step} du micro-cycle ${w.micro}. ` : ''}${f.say}`), h('p', null, `Du ${shortDate(w.start)} au ${shortDate(Pl.addDays(w.start, 6))} : ${hours(w.minutes)}, charge ${w.tss}`)),
        h('div', { class: 'jours' }, w.days.map((d) => {
          if (d.event) return h('div', { class: 'jour but' }, h('b', null, longDate(d.date)), h('strong', null, 'Le jour J'), h('small', null, G.name));
          const ok = done(d.date), t = d.date === today();
          return h('button', { type: 'button', class: 'jour' + (ok ? ' fait' : '') + (t ? ' auj' : ''), onclick: () => { S.adhoc = d.w; S.sel = Base.find(d.w.id) && !d.w.cut ? d.w.id : ''; S.planKey = it.id + '|' + d.date; S.open = true; S.v = 'seances'; render(); } },
            h('b', null, t ? 'Aujourd’hui' : longDate(d.date)), h('span', { class: 'mini', 'aria-hidden': 'true' }, V.chart(d.w, { height: 60, label: false })), h('strong', null, d.w.name), h('small', null, ok ? `Faite, ${Math.round(ok.score * 100)} % tenus` : `${Se.fmt(Se.duration(d.w))}${d.key ? ', séance clé' : d.long ? ', sortie longue' : ''}`));
        }))));
  }

  /** Les semaines du plan : une barre par semaine, de la couleur de son macro-cycle, creuse quand elle est allégée. */
  function weeksChart(plan, cur, now, pick) {
    const max = Math.max(...plan.weeks.map((w) => w.minutes), 1);
    const col = (w) => h(pick ? 'button' : 'span', { type: pick ? 'button' : null, class: 'sm' + (w.easy ? ' al' : '') + (w.i === now ? ' now' : ''), style: { '--z': Pl.PHASES[w.phase].color, '--h': w.minutes / max * 100 + '%' }, 'aria-pressed': pick ? String(w.i === cur) : null, 'aria-label': `Semaine ${w.i + 1}, ${Pl.PHASES[w.phase].name}${w.easy ? ', allégée' : ''}, ${hours(w.minutes)}`, onclick: pick ? () => pick(w.i) : null }, h('i'), h('span', null, String(w.i + 1)));
    let k = 0;
    return h('div', { class: 'macro', role: 'group', 'aria-label': 'Semaines du plan' }, plan.phases.map((f) => { const l = plan.weeks.slice(k, k += f.weeks); return h('div', { class: 'phase', style: { flex: f.weeks, '--z': f.color } }, h('div', { class: 'sms' }, l.map(col)), h('b', null, f.name)); }));
  }

  function planForm(it) {
    const f = S.form || (S.form0 = S.form0 || Pl.normalize({ goal: 'col', weeks: 12, hours: 6, start: today() })), p = Pl.normalize(f, today()), plan = Pl.build(p);
    const set = (x) => { S.form = Object.assign({}, p, x); if (!it) S.form0 = S.form; render(); };
    const step = (label, val, dn, up) => h('div', { class: 'pas' }, h('span', null, label), h('div', null, btn('−', dn), h('output', null, val), btn('+', up)));
    return h('div', { class: 'deux ouvert forme' },
      h('section', { class: 'gauche', 'aria-label': 'Objectif' }, h('h1', null, 'Quel est ton objectif ?'),
        h('div', { class: 'liste' }, Object.keys(Pl.GOALS).map((g) => h('button', { type: 'button', class: 'ligne nu', 'aria-pressed': String(p.goal === g), onclick: () => set({ goal: g }) }, h('span', null, h('b', null, Pl.GOALS[g].name), h('small', null, Pl.GOALS[g].say)))))),
      h('section', { class: 'droite', 'aria-label': 'Réglages du plan' },
        h('div', { class: 'reglages' },
          h('label', { class: 'pas' }, h('span', null, 'Date de l’objectif, si tu en as une'), h('input', { type: 'date', value: p.event, min: Pl.addDays(p.start, 21), max: Pl.addDays(p.start, 24 * 7 - 1), onchange: (e) => set({ event: e.target.value, weeks: p.weeks }) })),
          step('Durée du plan', `${p.weeks} semaines`, () => set({ weeks: p.weeks - 1, event: '' }), () => set({ weeks: p.weeks + 1, event: '' })),
          step('Temps par semaine', hours(p.hours * 60), () => set({ hours: p.hours - 0.5 }), () => set({ hours: p.hours + 0.5 })),
          h('div', { class: 'pas large' }, h('span', null, 'Jours où tu peux rouler'), h('div', { class: 'puces', role: 'group' }, Pl.DAYS.map((d, k) => h('button', { type: 'button', 'aria-label': d, 'aria-pressed': String(p.days.includes(k)), onclick: () => { const l = p.days.includes(k) ? p.days.filter((x) => x !== k) : p.days.concat(k); if (l.length < 2) D.toast('Garde au moins deux jours.'); else set({ days: l }); } }, d.slice(0, 3))))),
          h('div', { class: 'pas large' }, h('span', null, 'Rythme des micro-cycles'), h('div', { class: 'puces', role: 'group' }, [[3, '3 semaines de charge, 1 allégée'], [2, '2 semaines de charge, 1 allégée']].map(([n, t]) => h('button', { type: 'button', 'aria-pressed': String(p.load === n), onclick: () => set({ load: n }) }, t))))),
        h('div', { class: 'apercu' }, weeksChart(plan, -1, -1, null)),
        h('p', { class: 'chiffres' }, h('span', null, `Du ${shortDate(p.start)} au ${shortDate(Pl.addDays(p.start, p.weeks * 7 - 1))}`), h('span', null, `${Math.round(plan.minutes / 60)} heures en tout`)),
        h('div', { class: 'actes' }, h('button', { type: 'button', class: 'go', onclick: () => { keep('plan', it && it.id, Pl.GOALS[p.goal].name, p); S.form = null; S.form0 = null; S.week = -1; render(); D.toast('Ton plan est prêt.'); } }, it ? 'Mettre à jour' : 'Créer mon plan'), it ? btn('Annuler', () => { S.form = null; render(); }) : null)));
  }

  /* ---------- éditeur ---------- */

  const NEW = {
    steady: ['Continu', { k: 'steady', s: 600, a: 0.75 }], reps: ['Intervalles', { k: 'reps', n: 5, s: 180, a: 1.1, s2: 180, b: 0.5 }], ramp: ['Rampe', { k: 'ramp', s: 600, a: 0.6, b: 1 }],
    sprint: ['Sprints', { k: 'reps', n: 6, s: 10, a: 2, s2: 170, b: 0.55 }], rest: ['Récupération', { k: 'steady', s: 300, a: 0.5 }], free: ['Libre', { k: 'free', s: 300 }], warm: ['Échauffement', { k: 'warm', s: 600, a: 0.45, b: 0.75 }], cool: ['Retour au calme', { k: 'cool', s: 480, a: 0.6, b: 0.4 }],
  };
  const KIND = { steady: 'Continu', reps: 'Intervalles', ramp: 'Rampe', free: 'Libre', warm: 'Échauffement', cool: 'Retour au calme' };
  const blank = () => ({ name: 'Ma séance', goal: '', blocks: [NEW.warm[1], NEW.reps[1], NEW.cool[1]].map((b) => Object.assign({}, b)) });
  const copy = (x) => JSON.parse(JSON.stringify(x));

  function edit(w) {
    S.ed = w ? { id: w.mine ? w.id : '', name: w.mine || w.fresh ? w.name : w.name + ' (la mienne)', note: w.note || '', blocks: copy(w.blocks) } : Object.assign({ id: '', note: '' }, blank());
    S.hist = []; S.at = Math.max(0, S.ed.blocks.findIndex((b) => b.k !== 'warm')); S.v = 'editeur'; render();
  }
  /** Avant chaque changement : l'état d'avant, pour « Annuler » (les pas répétés sur la même valeur n'en font qu'un). */
  function remember(tag) { if (tag && S.tag === tag && Date.now() - S.tagT < 1200) { S.tagT = Date.now(); return; } S.tag = tag || ''; S.tagT = Date.now(); S.hist.push(JSON.stringify({ b: S.ed.blocks, at: S.at })); if (S.hist.length > 60) S.hist.shift(); }
  function change(patch, tag) { remember(tag); Object.assign(S.ed.blocks[S.at], patch); fix(); render(); }
  function fix() { const n = Se.normalize(S.ed); if (n) S.ed.blocks = n.blocks; }

  function viewEditeur() {
    if (!S.ed) { S.ed = Object.assign({ id: '', note: '' }, blank()); S.at = 1; }
    const E = S.ed, w = Se.normalize(E), F = ftp(), st = Se.stats(w, F);
    S.at = clamp(S.at, 0, E.blocks.length - 1);
    const b = E.blocks[S.at];
    const chart = V.chart(w, { height: 260, line: true, label: `${w.name} : ${w.blocks.map(Se.describe).join(' ; ')}` });
    $$('[data-b]', chart).forEach((x) => x.classList.toggle('sel', Number(x.dataset.b) === S.at));
    drag(chart);
    const zone = (p) => { const z = Se.zoneOf(p); return `${Math.round(p * F)} W, ${z.name.toLowerCase()}`; };
    const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    /** Un réglage : − valeur + ; la valeur s'écrit aussi au clavier. */
    const field = (label, key, kind, unit) => {
      const v = b[key] || 0, d = kind === 't' ? (v < 60 ? 5 : v < 300 ? 15 : 60) : kind === 'p' ? 0.01 : kind === 'c' ? 5 : 1;
      const lo = { t: 5, p: 0.2, n: 1, c: 0 }[kind], put = (x) => { if (Number.isFinite(x)) change({ [key]: kind === 'c' && x < 30 ? 0 : Math.max(lo, x) }, key + S.at); else render(); };
      const show = kind === 't' ? mmss(v) : kind === 'p' ? String(Math.round(v * 100)) : kind === 'c' && !v ? 'libre' : String(v);
      const read = (s) => { const x = String(s).replace(',', '.').trim(); if (kind === 't') { const m = /^(\d+)\s*[:']\s*(\d{0,2})/.exec(x); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : /s$/.test(x) ? parseFloat(x) : parseFloat(x) * 60; } return kind === 'p' ? parseFloat(x) / 100 : parseFloat(x); };
      const down = kind === 't' && v > 5 && v - d < 5 ? 5 : v - d, id = 'f-' + key;
      return h('div', { class: 'pas' }, h('label', { for: id }, label, kind === 'p' ? h('small', null, zone(v)) : unit ? h('small', null, unit) : null),
        h('div', null, h('button', { type: 'button', class: 'b', 'data-f': key + '-', 'aria-label': `${label}, moins`, onclick: () => put(kind === 'c' && !v ? 0 : down) }, '−'), h('input', { id, type: 'text', inputmode: kind === 't' ? 'text' : 'decimal', value: show, 'data-f': key, onchange: (e) => { if (e.target.value !== show) put(read(e.target.value)); } }), h('button', { type: 'button', class: 'b', 'data-f': key + '+', 'aria-label': `${label}, plus`, onclick: () => put(kind === 'c' && !v ? 90 : v + d) }, '+')));
    };
    const T = b.k === 'reps' ? [field('Répétitions', 'n', 'n'), field('Effort', 's', 't', 'min:s'), field('Puissance de l’effort, %', 'a', 'p'), field('Récupération', 's2', 't', 'min:s'), field('Puissance de la récupération, %', 'b', 'p'), field('Cadence', 'cad', 'c', 'tr/min')]
      : b.k === 'steady' ? [field('Durée', 's', 't', 'min:s'), field('Puissance, %', 'a', 'p'), field('Cadence', 'cad', 'c', 'tr/min')]
        : b.k === 'free' ? [field('Durée', 's', 't', 'min:s')] : [field('Durée', 's', 't', 'min:s'), field('De, %', 'a', 'p'), field('À, %', 'b', 'p'), field('Cadence', 'cad', 'c', 'tr/min')];
    const act = (fn) => () => { remember(); fn(E.blocks); fix(); render(); };
    const move = (d) => act((l) => { const [x] = l.splice(S.at, 1); S.at = clamp(S.at + d, 0, l.length); l.splice(S.at, 0, x); });
    return h('div', { class: 'edit' },
      h('div', { class: 'ed-tete' }, h('input', { class: 'nom', type: 'text', 'aria-label': 'Nom de la séance', maxlength: 60, value: E.name, oninput: (e) => { E.name = e.target.value; } }), h('p', { class: 'chiffres' }, h('b', null, Se.fmt(st.s)), h('span', null, `charge ${Math.round(st.tss)}`), h('span', null, `intensité ${Math.round(st.IF * 100)} %`)),
        h('div', { class: 'btns' }, h('button', { type: 'button', class: 'b', disabled: !S.hist.length, onclick: undo }, 'Annuler'), btn('Ouvrir un fichier', () => $('#fichier').click()), btn('Repartir de zéro', () => { remember(); E.blocks = blank().blocks; E.id = ''; E.name = 'Ma séance'; render(); }))),
      h('div', { class: 'dessin grand' }, chart, h('span', { class: 'trait', style: { bottom: 100 / V.topOf(w) + '%' } }, `${F} W`)),
      h('p', { class: 'aide' }, 'Touche un bloc pour le régler. Tire-le vers le haut pour plus de watts, son bord droit pour plus de temps.'),
      h('div', { class: 'ajout', role: 'group', 'aria-label': 'Ajouter un bloc' }, h('span', null, 'Ajouter'), Object.keys(NEW).map((k) => btn(NEW[k][0], act((l) => { const at = k === 'warm' ? 0 : k === 'cool' ? l.length : l[S.at] && l[S.at].k === 'cool' ? S.at : S.at + 1; l.splice(at, 0, Object.assign({}, NEW[k][1])); S.at = at; })))),
      h('section', { class: 'bloc', 'aria-label': 'Bloc choisi' },
        h('div', { class: 'bloc-tete' }, h('h2', null, `Bloc ${S.at + 1} sur ${E.blocks.length} : ${KIND[b.k].toLowerCase()}`), h('div', { class: 'btns' }, h('button', { type: 'button', class: 'b', disabled: S.at === 0, onclick: move(-1) }, 'Avant'), h('button', { type: 'button', class: 'b', disabled: S.at === E.blocks.length - 1, onclick: move(1) }, 'Après'), btn('Dupliquer', act((l) => { l.splice(S.at + 1, 0, copy(l[S.at])); S.at++; })), h('button', { type: 'button', class: 'b', disabled: E.blocks.length < 2, onclick: act((l) => { l.splice(S.at, 1); S.at = Math.max(0, S.at - 1); }) }, 'Supprimer'))),
        h('div', { class: 'champs' }, T, h('div', { class: 'pas large' }, h('label', { for: 'f-txt' }, 'Consigne affichée en course'), h('input', { id: 'f-txt', type: 'text', maxlength: 140, value: b.txt || '', placeholder: 'Facultatif', onchange: (e) => change({ txt: e.target.value }) })))),
      h('div', { class: 'actes' }, h('button', { type: 'button', class: 'go', onclick: () => { const n = Se.normalize(E); start(n); } }, 'C’est parti'), btn('Enregistrer', () => { const n = Se.normalize(E); n.goal = Se.goalOf(n); delete n.id; const it = keep('workout', E.id, n.name, n); E.id = it.id; S.sel = it.id; D.toast('Séance enregistrée.'); render(); }), exporter(w)));
  }
  function undo() { const p = S.hist.pop(); if (!p) return; const x = JSON.parse(p); S.ed.blocks = x.b; S.at = x.at; S.tag = ''; render(); }

  /** Régler un bloc sur le dessin : vers le haut pour la puissance, par le bord droit pour la durée. */
  function drag(svg) {
    let g = null;
    svg.addEventListener('pointerdown', (e) => {
      // l'étape et ses bords se lisent dans la durée (le cadre d'un élément compte aussi son contour) ; le trait entre deux blocs appartient à celui de gauche
      const box = svg.getBoundingClientRect(), steps = Se.steps(S.ed), T = Se.duration(S.ed), px = (t) => t / T * box.width, at = e.clientX - box.left;
      let n = steps.findIndex((x) => at < px(x.t + x.s)); if (n < 0) n = steps.length - 1;
      if (n > 0 && at - px(steps[n].t) < 7 && px(steps[n].s) > 14) n--;
      const st = steps[n], i = st.block, wide = px(st.s), b = S.ed.blocks[i];
      const edge = px(st.t + st.s) - at < clamp(wide * 0.25, 5, 16), ramp = b.k === 'warm' || b.k === 'cool' || b.k === 'ramp';
      const pk = b.k === 'free' ? '' : st.part === 'off' || (ramp && at > px(st.t) + wide / 2) ? 'b' : 'a', sk = st.part === 'off' ? 's2' : 's';
      g = { i, x: e.clientX, y: e.clientY, edge, pk, sk, p0: b[pk], s0: b[sk], perPx: T / box.width, pPx: V.topOf(S.ed) / box.height, mode: '', moved: false };
      S.at = i; e.preventDefault(); if (e.pointerId !== undefined) S.ptr = e.pointerId;
      const mv = (q) => {
        const dx = q.clientX - g.x, dy = q.clientY - g.y;
        if (!g.mode) { if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return; g.mode = g.edge && Math.abs(dx) > Math.abs(dy) ? 's' : 'p'; remember(); }
        if (g.mode === 's') { const s = g.s0 + dx * g.perPx, k = g.s0 < 60 ? 5 : 30; S.ed.blocks[g.i][g.sk] = Math.max(5, Math.round(s / k) * k); } else if (g.pk) S.ed.blocks[g.i][g.pk] = clamp(Math.round((g.p0 - dy * g.pPx) * 100) / 100, 0.2, 2.5);
        cancelAnimationFrame(S.raf); S.raf = requestAnimationFrame(redraw);
      };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); cancelAnimationFrame(S.raf); fix(); g = null; render(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    // pendant le geste : seul le dessin change, l'échelle reste celle du départ du geste
    const redraw = () => { const fresh = V.chart(Se.normalize(S.ed), { height: 260, line: true }); $$('[data-b]', fresh).forEach((x) => x.classList.toggle('sel', Number(x.dataset.b) === S.at)); while (svg.firstChild) svg.firstChild.remove(); svg.append(...Array.from(fresh.childNodes)); const c = $('.edit .chiffres b'); if (c) c.textContent = Se.fmt(Se.duration(S.ed)); };
  }

  async function openFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const w = Se.parse(f.name, new Uint8Array(await f.arrayBuffer()), ftp()); w.fresh = true; edit(w); D.toast(`« ${w.name} » est ouverte. Enregistre-la pour la garder.`); } catch (err) { D.toast(err.message, 'error', 7000); }
  }

  /* ---------- affichage ---------- */

  const VIEWS = { seances: viewSeances, plan: viewPlan, editeur: viewEditeur };
  function render() {
    const box = $('#vue'), act = document.activeElement, f = act && act.dataset && act.dataset.f, tops = $$('.liste, .droite, .edit, .plan', box).map((x) => [x.className.split(' ')[0], x.scrollTop]), same = box.dataset.v === S.v + (S.v === 'seances' ? S.sel + S.planKey : ''), sameView = (box.dataset.v || '').startsWith(S.v);
    D.clear(box); box.append(VIEWS[S.v]());
    box.dataset.v = S.v + (S.v === 'seances' ? S.sel + S.planKey : '');
    if (sameView) for (const [c, y] of tops) { const x = $('.' + c, box); if (x && (same || c === 'liste')) x.scrollTop = y; }
    else { const on = $('.ligne[aria-pressed=true]', box), l = $('.liste', box); if (on && l) l.scrollTop = Math.max(0, on.offsetTop - l.offsetTop - l.clientHeight / 3); }
    if (f) { const x = $$('[data-f]', box).find((y) => y.dataset.f === f); if (x) x.focus({ preventScroll: true }); }
    $$('#onglets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S.v)));
    const hash = S.v === 'seances' ? '' : '#' + S.v; if (location.hash !== hash) history.replaceState(null, '', location.pathname + hash);
  }

  function init() {
    C.load();
    const v = location.hash.slice(1); if (VIEWS[v]) S.v = v;
    const p = P.read(); if (p.seance && p.seance.w.id && find(p.seance.w.id)) S.sel = p.seance.w.id;
    $$('#onglets button').forEach((b) => b.addEventListener('click', () => { S.v = b.dataset.v; S.open = false; S.form = null; if (S.v === 'seances' && !S.sel) { S.sel = Base.LIST[0].id; S.planKey = ''; } render(); }));
    $('#fichier').addEventListener('change', openFile);
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) openFile({ target: { files: e.dataTransfer.files, value: '' } }); });
    document.addEventListener('keydown', (e) => { if (S.v === 'editeur' && (e.ctrlKey || e.metaKey) && e.key === 'z' && e.target.tagName !== 'INPUT') { e.preventDefault(); undo(); } else if (e.key === 'Escape' && S.open && S.v === 'seances') { S.open = false; render(); } });
    addEventListener('hashchange', () => { const x = location.hash.slice(1); if (VIEWS[x] && x !== S.v) { S.v = x; render(); } });
    addEventListener('pageshow', (e) => { if (e.persisted) { C.load(); render(); } });
    if (PYR.cloud.status().connected) C.refresh().then(render, () => {});
    render();
  }

  PYR.entrainer = { _state: S, edit, render, riderName };
  init();
})(globalThis.PYR = globalThis.PYR || {});
