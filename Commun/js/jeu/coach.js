/* author : Hugo Joudrier-Faure */
/* Wattlas — la séance pendant la course : relie le scénario (scenario.js) à l'écran de course (tab-game.js) et affiche la consigne par-dessus la vue.
 *   compose(state, partie)  écrit le parcours de la séance dans l'état, à la place d'un parcours de la bibliothèque
 *   begin(G)                branche la mise en scène sur la course qui vient d'être construite
 *   step(P)                 une seconde : cible, adversaires ; renvoie la puissance de l'avatar (sans home trainer, il suit la séance tout seul)
 *   target()                puissance à imposer au home trainer (mode ERG), 0 s'il doit suivre la pente
 *   cue()                   ce que les voix de l'entraînement ont à dire (coach-voix.js), joué par la vue 3D ; null sans séance
 *   finish(box)             bilan, rangé dans le journal
 * Sans séance dans la partie, rien de tout cela n'est actif. */
(function (PYR) {
  'use strict';

  const D = PYR.dom, U = PYR.util, Se = PYR.seance, X = PYR.scenario, J = PYR.journal;
  const { h } = D;
  const E = {};                                          // éléments de l'affichage
  let me = null, sc = null, dir = null, tick = null, part = null, saved = false, beep = -1, msgT = 0, vox = null;

  const real = () => performance.now() / 1000;
  const on = () => !!(sc && dir);
  /** La partie en cours porte-t-elle une séance ? (avant même que la course soit construite) */
  const asked = () => !!sc;
  const host = () => (PYR.partie && PYR.partie.host()) || null;
  const Sx = () => (host() && host().sensors) || PYR.sensors;

  function compose(st, partie) {
    sc = null; dir = null; tick = null; vox = null;
    const s = partie && partie.seance, w = s && Se.normalize(s.w);
    document.body.toggleAttribute('data-seance', !!w);
    if (!w) return null;
    part = s;
    const setup = PYR.physics.buildSetup(st.rider, st.bike), ath = PYR.physio.buildAthlete(st.rider);
    sc = X.write(w, { ftp: ath.ftp, mass: setup.mass, cda: setup.cda, crr: setup.crr, seed: s.seed });
    const data = PYR.libCache.routeFromPoints(w.name, sc.points);
    data.checkpoints = sc.checkpoints;
    PYR.library.startRoute(st, Date.now());
    PYR.library.apply('route', st, data);
    if (!st.weather) st.weather = { enabled: false, source: 'api', startAt: '', snapshot: null, utcOffset: 0, fetchedAt: 0, fetchedFor: '', custom: { baseT: 20, temp: [], rain: [] } };
    return { id: 'seance', name: w.name, savedAt: 0, data };
  }
  /** Le vent d'une séance reste léger : la cible ne doit pas dépendre d'une rafale. */
  function calm(snap) {
    for (const k of ['ws', 'gust']) if (snap && Array.isArray(snap[k])) snap[k] = snap[k].map((r) => (Array.isArray(r) ? r.map((x) => x * 0.35) : r * 0.35));
  }
  // niveau Arcade dans tous les styles : seuls comptent l'effort et la fréquence cardiaque, ni chaleur, ni incident
  const rules = (r) => Object.assign(r, { arcade: true, events: false, strategy: false, form: false, fuel: true, physio: false, draft: true, peloton: true, grip: true }); // course mise en scène (scenario.attach) : on n'y tombe pas

  function begin(G) {
    if (!sc) return;
    dir = X.direct(sc, G.race.riders.filter((r) => r !== G.me).map((r) => ({ id: r.id, name: r.name })), { bias: part.bias });
    me = G.me;
    tick = X.attach(G.race, me, dir);
    saved = false; beep = -1;
    vox = PYR.coachVoix ? PYR.coachVoix.create({ goal: sc.seance.goal }) : null;
    build(); render(true);
  }

  /** Une seconde de course. avatar : pas de home trainer, le coureur vise la cible lui-même. */
  function step(P, avatar) {
    tick(P);
    const f = me && me.fuel; if (f) f.G = Math.max(f.G, 0.4 * f.G0);      // une séance ne finit pas en fringale
    const v = dir.view();
    const ev = dir.take();
    for (const e of ev) announce(e);
    if (vox) vox.step(v, ev, real(), () => dir.report());
    // trois bips avant un effort, deux avant une récupération
    const nx = v.next;
    if (nx && !v.paused && v.left <= 3 && beep !== v.clock) { beep = v.clock; const up = nx.a > v.step.b; sound([{ f: up ? 880 : 520, d: 90 }]); }
    render();
    if (!avatar) return 0;
    return v.done ? sc.ftp * 0.5 : v.free ? sc.ftp * 0.9 * v.bias : v.target;
  }
  const cue = () => (on() && vox ? vox.cue(real()) : null);
  const target = () => { if (!on() || part.erg === false) return 0; const v = dir.view(); return v.done || v.free || v.paused ? 0 : Math.round(v.target); };
  function sound(list) { try { Sx().alerts.tones(list, 0.18); } catch (e) { /* sans son */ } }

  function announce(e) {
    if (e.type === 'episode') { msg(e.title, e.say, ''); if (dir.state.i > 0) sound([{ f: 660, d: 110 }, { f: 990, d: 160 }]); } else if (e.type === 'verdict') { pend = { ok: e.ok, txt: e.txt }; } else if (e.type === 'pause') msg(trad('Séance en pause'), trad('Recommence à pédaler : elle repart où tu l\'as laissée.'), 'ko');
    else if (e.type === 'resume') msg(trad('C\'est reparti'), '', '');
    else if (e.type === 'fin') { msg(trad('Séance terminée'), trad('Roule jusqu\'à la ligne, tranquillement.'), 'ok'); sound([{ f: 660, d: 140 }, { f: 880, d: 140 }, { f: 1175, d: 300 }]); save(); }
  }
  let pend = null;
  /** Grand message au milieu : le nouvel épisode, avec le verdict de celui qui vient de finir. */
  function msg(title, say, cls) {
    if (!E.msg) return;
    D.clear(E.msg);
    if (pend) E.msg.append(h('p', { class: 'co-verdict ' + (pend.ok ? 'ok' : 'ko') }, pend.txt));
    pend = null;
    E.msg.append(h('strong', { class: cls }, title), say ? h('p', null, say) : '');
    E.msg.hidden = false; E.msg.classList.remove('vu'); void E.msg.offsetWidth; E.msg.classList.add('vu');
    clearTimeout(msgT); msgT = setTimeout(() => { E.msg.hidden = true; }, 5200);
  }

  /** ↑ ↓ : l'intensité de la séance, par pas de 1 %. */
  function nudge(d) {
    if (!on()) return;
    part.bias = dir.setBias(dir.state.bias + (d > 0 ? 0.01 : -0.01));
    if (vox) vox.nudge(d > 0 ? 1 : -1, real());
    render(true);
  }

  /* ---------- affichage ---------- */

  const clock = (s) => { const x = Math.max(0, Math.round(s)), m = Math.floor(x / 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` : `${m}:${String(x % 60).padStart(2, '0')}`; };

  function build() {
    if (!document.getElementById('co-css')) document.head.append(h('link', { id: 'co-css', rel: 'stylesheet', href: PYR.root + 'Commun/css/coach.css' }));
    if (E.root) E.root.remove(); if (E.msg) E.msg.remove(); if (E.bar) E.bar.remove();
    E.title = h('strong', { class: 'co-t' }); E.rep = h('span', { class: 'co-rep' }); E.w = h('b'); E.left = h('b'); E.say = h('p', { class: 'co-say' }); E.gap = h('p', { class: 'co-gap' });
    E.needle = h('i'); E.gauge = h('div', { class: 'co-gauge', 'aria-hidden': 'true' }, h('u'), E.needle); E.next = h('p', { class: 'co-next' }); E.bias = h('span');
    E.root = h('section', { class: 'co', 'aria-label': trad('Séance') },
      h('header', null, E.title, E.rep),
      h('div', { class: 'co-big' }, h('div', null, h('small', null, trad('Cible')), h('span', null, E.w, ' W')), h('div', null, h('small', null, trad('Reste')), E.left)),
      E.gauge, E.gap, E.say, E.next,
      h('div', { class: 'co-bias' }, h('button', { type: 'button', 'aria-label': trad('Baisser l\'intensité'), onclick: () => nudge(-1) }, '−'), E.bias, h('button', { type: 'button', 'aria-label': trad('Monter l\'intensité'), onclick: () => nudge(1) }, '+')));
    E.msg = h('div', { class: 'co-msg', role: 'status', hidden: true });
    E.cur = h('i', { class: 'co-cur' }); E.tot = h('span', { class: 'co-tot' });
    E.bar = h('div', { class: 'co-bar' }, h('div', null, PYR.seanceVue.chart(sc.seance, { height: 40, label: false }), E.cur), E.tot);
    document.querySelector('.map-wrap').append(E.root, E.bar);
    (document.querySelector('.h3-side') || document.querySelector('.map-wrap')).prepend(E.msg);   // sur le côté, avec les autres messages
  }

  function render() {
    if (!on() || !E.root) return;
    const v = dir.view(), z = Se.zoneOf(v.target / sc.ftp), t = (x, y) => { if (x.textContent !== y) x.textContent = y; };
    t(E.title, v.paused ? trad('En pause') : v.done ? trad('Terminé') : v.title);
    t(E.rep, v.step.reps ? `${v.step.rep}/${v.step.reps}` : '');
    t(E.w, v.free || v.done ? trad('libre') : String(Math.round(v.target)));
    t(E.left, clock(v.left)); t(E.say, v.say || '');
    t(E.gap, v.gap && !v.done ? (v.gap.who === 'Roue' ? (v.gap.m < 3 ? trad('Dans la roue') : trad`${Math.round(v.gap.m)} m de retard`) : trad`${v.gap.who} : ${v.gap.m < 60 ? Math.round(v.gap.m) + ' m' : clock(v.gap.s)}`) : '');
    E.gap.className = 'co-gap' + (v.gap && v.gap.who === 'Roue' && v.gap.m > 12 ? ' ko' : '');
    // aiguille : ± 25 % autour de la cible ; la zone claire fait ± 5 %
    const r = v.free || !v.target ? 1 : v.pace, off = U.clamp((r - 1) / 0.25, -1, 1);
    E.needle.style.left = 50 + off * 48 + '%';
    E.gauge.hidden = v.free || v.done; E.gauge.dataset.s = Math.abs(r - 1) <= 0.05 ? 'ok' : r < 1 ? 'bas' : 'haut';
    E.root.style.setProperty('--z', v.free ? '#fff' : z.color);
    const n = v.next;
    t(E.next, n ? trad`Ensuite : ${X.EPISODES[n.ep].t.charAt(0).toLowerCase() + X.EPISODES[n.ep].t.slice(1)}, ${n.free ? '' : Math.round(Se.powerIn(n, n.t) * sc.ftp * v.bias) + ' W, '}${Se.fmt(n.s)}` : trad('Dernier bloc'));
    t(E.bias, trad`${Math.round(v.bias * 100)} %`);
    E.cur.style.left = v.clock / v.total * 100 + '%';
    t(E.tot, clock(v.total - v.clock));
  }

  /* ---------- fin ---------- */

  function save() {
    if (saved || !on()) return;
    const r = dir.report();
    if (r.seconds < 300) return;                         // moins de cinq minutes : un essai, pas une séance
    saved = true;
    J.add({ id: part.w.id || '', name: sc.seance.name, goal: sc.seance.goal, plan: part.plan || '', s: r.seconds, total: r.total, tss: r.tss, np: r.np, score: r.score, ok: r.ok, work: r.work, done: r.done });
  }
  /** Bilan sous le résultat de la course. */
  function finish(box) {
    if (!on()) return;
    save();
    const r = dir.report(), w = r.results.filter((x) => x.work);
    if (vox && !r.done) vox.end(real());
    box.append(h('h4', { style: { marginTop: '14px' } }, r.done ? trad('Séance terminée') : trad('Séance interrompue')),
      h('p', null, trad`${Se.fmt(r.seconds)} · charge ${Math.round(r.tss)} · puissance normalisée ${Math.round(r.np)} W${w.length ? trad` · efforts tenus : ${r.ok} sur ${w.length}` : ''}`));
    if (w.length) box.append(h('ol', { class: 'co-list' }, w.map((x) => h('li', { class: x.ok ? 'ok' : 'ko' }, h('span', null, x.title), h('b', null, trad`${Math.round(x.ratio * 100)} % de la cible`)))));
    [E.root, E.msg, E.bar].forEach((x) => x && (x.hidden = true));
  }
  if (typeof window !== 'undefined') window.addEventListener('pagehide', save);

  PYR.coach = { on, asked, compose, calm, rules, begin, step, cue, target, nudge, save, finish, scenario: () => sc, director: () => dir };
})(globalThis.PYR = globalThis.PYR || {});
