/* author : Hugo Joudrier-Faure */
/* Wattlas — piste : le jeu dans le vélodrome (VirtualRide3DRealiste/piste.html). Fait avancer la course (engine/piste-course.js, un quart de seconde à la fois),
 * lit les commandes, envoie les images au monde 3D et enchaîne les courses d'un omnium ou d'un tournoi (engine/piste-concours.js).
 *   - deux commandes : l'effort (arc, ↑ ↓, actions, home trainer) et la hauteur (← →, boutons, manette, inclinaison, manettes VR). Sans y toucher, le coureur
 *     tient la ligne tout seul (« Ligne auto », touche V) ; dès qu'on dirige, il suit la main ;
 *   - la vitesse du temps revient à ×1 quand ça compte (piste-suivi.js, calm) ; sur home trainer, le temps est toujours réel ;
 *   - après la ligne, on reste sur son coureur : célébration, tours pour ralentir ; une fois tout le monde arrivé, le film de l'arrivée (film.js), puis le résultat.
 * PYR.view3d : la vue 3D de cette page, avec les mêmes noms que celle de la route (l'écran de jeu s'en sert : isReady, vrSupported, enterVR). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, P = PYR.partie, V = PYR.velodrome, C = PYR.pisteCourse, R = PYR.pisteRegles, Q = PYR.pisteConcours, Y = PYR.pisteSuivi, Tac = PYR.pisteTactique, I = PYR.steerInput, H = PYR.hud3d;
  const SPEEDS = [1, 2, 5, 10], KEY = 'paceyourride.piste.v1', MUTE = 'pyr.view3d.muet', INTRO = 6;
  const G = { p: null, seed: 1, field: null, M: null, race: null, me: null, sex: 'm', acc: 0, last: 0, base: 1, paused: false, why: '', resumed: '', attack: -1e9, before: 'roue', pct: null, intro: 0, end: 0, closed: false, cel: null, sentAt: 0, trainAt: 0, vr: false, over: 0 };
  let Sx = PYR.sensors, power = null;

  /* ---------- ce qui est retenu ---------- */
  const memo = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  const save = (patch) => { Object.assign(memo, patch); try { localStorage.setItem(KEY, JSON.stringify(memo)); } catch (e) { /* stockage indisponible */ } };
  if (SPEEDS.includes(memo.speed)) G.base = memo.speed;          // la dernière vitesse choisie, ici ou avant la course (reglages.js)

  /* ---------- la vue 3D ---------- */
  const W = { el: null, ready: false, loading: false, world: {}, vr: false, cam: null, course: null, frame: null, sound: (() => { try { return localStorage.getItem(MUTE) !== '1'; } catch (e) { return true; } })() };
  const post = (m) => { if (W.el && W.el.contentWindow) W.el.contentWindow.postMessage(Object.assign({ pyr3d: 1 }, m), '*'); };
  const film = PYR.arrivalFilm((on) => post({ type: 'cmd', cmd: 'film', on }));
  const viewUrl = () => `${PYR.root}VirtualRide3DRealiste/monde/index.html?pyr&piste=1${G.p.vr ? '&vr=1' : ''}`;
  function openView() {
    W.el = D.h('iframe', { class: 'v3d-frame', title: trad('Le vélodrome en 3D'), src: viewUrl(), allow: 'autoplay; fullscreen; xr-spatial-tracking; gamepad' });
    D.$('#vue').prepend(W.el);
  }
  function courseMessage() {
    const N = PYR.pistards.NATIONS, nations = {}, me = G.field.me;
    for (const x of G.field.list) if (x.nat) nations[x.nat] = N[x.nat];
    const fans = Object.values(nations).map((n) => n.slice(1, 4));
    return { type: 'course', piste: true, key: 'piste-' + G.seed, name: G.M.name, seed: G.seed, sex: G.sex, cp: Math.round(me.phys.cp), nations, fans, me: { name: me.name, color: me.color, gear: P.pisteGear(G.p) } };
  }
  function onMessage(e) {
    const m = e.data;
    if (!m || m.pyr3d !== 1 || !W.el || e.source !== W.el.contentWindow) return;
    if (m.type === 'hello') { W.loading = W.ready = false; if (W.course) { post(W.course); if (W.frame) post(W.frame); } post({ type: 'cmd', cmd: 'sound', on: W.sound }); }
    else if (m.type === 'status') { if (W.loading) return; W.vr = !!m.vr; W.world = { bench: !!m.bench, real: false }; W.cam = PYR.camMenu.read(m); H.cam(); if (m.state === 'error' && m.text) D.toast(trad`Vue 3D : ${String(m.text).slice(0, 160)}`, 'error'); if ((m.state === 'ready' || m.state === 'error') && !W.ready) { W.ready = true; begin(); } }
    else if (m.type === 'toast' && typeof m.text === 'string') D.toast(m.sub ? `${m.text.slice(0, 120)} · ${String(m.sub).slice(0, 160)}` : m.text.slice(0, 120), null, 2200);
    else if (m.type === 'celebration') D.toast(trad`Célébration : ${String(m.text).slice(0, 80)}`, null, 4000);
    else if (m.type === 'film') film.message(m);
    else if (m.type === 'settings' && !m.open) H.benchDone();
    else if (m.type === 'key' && typeof m.key === 'string' && m.key.length <= 20) T.onKey({ key: m.key, code: String(m.code || ''), shiftKey: !!m.shift, ctrlKey: !!m.ctrl, altKey: !!m.alt, metaKey: !!m.meta, target: document.body, preventDefault() {} });
    else if (m.type === 'keyup' && typeof m.key === 'string') I.key(m.key, String(m.code || ''), false);
    else if (m.type === 'pad') I.padState(m);
    else if (m.type === 'touch') H.gesture();
    else if (m.type === 'vr') { G.vr = I.vrOn = !!m.on; if (m.on && G.helmet) { G.helmet = false; G.paused = false; G.last = performance.now(); } }
  }
  PYR.view3d = {
    on: true, isReady: () => W.ready, vrSupported: () => W.vr, enterVR: () => post({ type: 'cmd', cmd: 'vr' }), command: (cmd, x) => post(Object.assign({ type: 'cmd', cmd }, x || {})), get cam() { return W.cam; }, get world() { return W.world; }, get sound() { return W.sound; },
    /** Recharge le monde : style, qualité, moteur du casque (menu-course.js). La course attend. */
    reload() { G.p.vr = P.read().vr; W.loading = true; W.ready = W.vr = false; W.world = {}; W.el.contentWindow.location.replace(viewUrl()); },
    toggleSound() { W.sound = !W.sound; try { if (W.sound) localStorage.removeItem(MUTE); else localStorage.setItem(MUTE, '1'); } catch (e) { /* stockage indisponible */ } post({ type: 'cmd', cmd: 'sound', on: W.sound }); },
  };
  function wakeSound() { if (!W.sound || !W.el) return; try { const A = W.el.contentWindow.VR3R; if (A && A.driver && A.driver.wakeSound) A.driver.wakeSound(); } catch (e) { /* vue pas encore là */ } }

  /* ---------- les courses ---------- */

  /** Nouveau tirage : les engagés, l'enchaînement. */
  function setup() {
    const q = G.p.piste, me = P.pisteMe(G.p);
    G.sex = P.pisteSex(G.p); G.kit = me.maillot || '';
    const f = Q.field({ event: q.event, sex: G.sex, level: q.level, n: q.n, seed: G.seed, me });
    G.field = { list: f.list, me: f.list[0], k: f.k };
    G.M = Q.concours({ event: q.event, length: q.length, sex: G.sex, list: f.list, k: f.k, seed: G.seed });
  }
  /** La course suivante ; faux s'il n'y en a plus. */
  function next() {
    const race = G.M.next();
    if (!race) return false;
    Object.assign(G, { race, me: race.riders.find((r) => r.human), acc: 0, attack: -1e9, before: 'roue', pct: null, intro: INTRO, end: 0, closed: false, paused: false, why: '', resumed: '', over: 0, filmed: false, hold: null });
    race.onEvent = onEvent;
    G.me.ctl.mode = 'roue'; G.me.ctl.auto = true;
    const Ro = PYR.rollout; G.cel = Ro.pick(memo.seen, Ro.CELEBRATIONS, Math.random);
    Y.mark(race); I.release(); I.recalibrate();
    H.show();
    const rules = race.rules, say = { keirin: trad('Six tours. Personne ne double le derny ; il sort à trois tours de la fin.'), points: trad`${rules.laps} tours. Un sprint tous les dix tours : 5, 3, 2, 1 points, le double au dernier. Un tour pris : 20 points.`, scratch: trad`${rules.laps} tours. Le premier sur la ligne gagne, sauf si un autre a pris un tour.`,
      tempo: trad`${rules.laps} tours. Dès le cinquième, un point au premier de chaque tour. Un tour pris : 20 points.`, elimination: trad('Tous les deux tours, le dernier dont la roue arrière passe la ligne quitte la course.') }[rules.kind];
    const [head, name] = G.M.title.split(/ ?: /);
    H.intro({ title: name ? name.replace(/^./, (x) => x.toUpperCase()) : head, over: name ? head.replace(/ (\d) \/ (\d)/, trad(', course $1 sur $2')) : '', say, help: !memo.help });
    save({ help: 1 });
    if (G.vr) post({ type: 'cmd', cmd: 'dire', text: G.M.title, sub: say, ms: 5000 });
    post({ type: 'cmd', cmd: 'piste', ev: 'ola' });
    tell({ what: 'presente', kind: rules.kind, step: G.M.event === 'omnium' ? G.M.step : 0 });
    return true;
  }
  let started = false;
  /** Le monde est prêt : la course part. */
  function begin() {
    if (started) return;
    started = true; next(); G.last = performance.now();
    if (G.p.vr && W.vr) { G.helmet = true; G.paused = true; }        // casque choisi : la course attend qu'il soit sur la tête (ou que l'on touche Reprendre)
  }

  /** Un fait pour les commentateurs. */
  const tell = (fait) => post({ type: 'cmd', cmd: 'piste', ev: 'fait', fait });

  function onEvent(e) {
    const race = G.race, me = G.me, c = (ev, k) => post({ type: 'cmd', cmd: 'piste', ev, k });
    if (G.closed) return;
    if (!G.skip || e.type === 'arrivee' || e.type === 'fin') tell(Y.fact(race, e, me));
    if (e.type === 'attaque') { if (race.t - G.attack > 90) G.attack = race.t; c('clameur', 0.4); }      // une salve d'attaques ne ramène à ×1 qu'une fois
    else if (e.type === 'cloche') c('cloche', e.why === 'dernier' ? 1 : 0.7);
    else if (e.type === 'sprint' && race.rules.kind === 'points') c('clameur', 0.7);
    else if (e.type === 'derny') c('clameur', 0.8);
    else if (e.type === 'tour-pris') c('clameur', 0.6);
    else if (e.type === 'arrivee' && e.rank === 1) c(e.id === me.id ? 'confettis' : 'clameur', 1);
    if (e.type === 'arrivee' && e.id === me.id) G.end = 0;
    if (G.skip) return;
    const m = Y.say(race, e, me);
    if (m) { H.say(m); if (G.vr) post({ type: 'cmd', cmd: 'dire', text: m.text, sub: m.sub, ms: 3000 }); }
  }

  /* ---------- le temps ---------- */

  /** Vitesse du temps du moment : {now, base, slowed, why, paused, fixed, calm}. */
  function speed() {
    const fixed = G.p.source === 'trainer', on = memo.calm !== 0, race = G.race, racing = race && R.racing(G.me);
    if (!race) return { now: 1, base: 1, slowed: false, why: '', paused: false, fixed, calm: on };
    if (race.over || G.intro > 0) return { now: 1, base: G.base, slowed: false, why: '', paused: G.paused, fixed, calm: on };
    if (!racing) { const wait = race.t - (G.me.out ? G.me.out.t : G.me.fin) > 12; return { now: wait ? Math.max(G.base, 4) : 1, base: G.base, slowed: false, why: '', paused: G.paused, fixed: true, calm: on }; }   // les derniers arrivent plus vite, une fois la célébration passée
    if (fixed) return { now: 1, base: 1, slowed: false, why: '', paused: G.paused, fixed, calm: on };
    const why = on && G.base > 1 ? Y.calm(race, G.me, G.attack) : '';
    if (why !== G.why) { G.why = why; if (why !== G.resumed) G.resumed = ''; }
    const slowed = !!why && G.resumed !== why;
    return { now: slowed ? 1 : G.base, base: G.base, slowed, why, paused: G.paused, fixed, calm: on };
  }

  function step() { Y.mark(G.race); C.step(G.race); }

  /* ---------- commandes tenues, à la manette et au casque (steer-input.js, held) ---------- */
  const PAD_TOP = 150;          // % de la puissance critique : gâchette droite à fond
  const vrSay = (text, sub, ms) => { if (G.vr) post({ type: 'cmd', cmd: 'dire', text, sub: sub || '', ms: ms || 2500 }); };
  /** Gâchette droite : la puissance monte au-dessus de la consigne tant qu'on appuie. B : dans la roue, ligne automatique. Relâchés : ce qu'on faisait avant reprend. */
  function padFrame() {
    const x = I.held(), me = G.me, c = me.ctl;
    if (!x && !G.hold) return;
    const mine = !!x && !me.measured && R.racing(me) && !H.cardOpen(), sprint = c.mode === 'sprint';
    padHold(mine && x.wheel ? 'wheel' : mine && x.throttle > 0 && (!sprint || (G.hold && G.hold.kind === 'push')) ? 'push' : null);
    if (G.hold && G.hold.kind === 'push' && c.mode === 'manuel') c.P = Math.max(G.pct, G.pct + x.throttle * (PAD_TOP - G.pct)) / 100 * me.cp;
  }
  /** Consigne de départ (%) quand on quitte « Dans les roues » : la puissance y varie sans cesse, et tombe à zéro derrière une roue qui ralentit. */
  const PAD_BASE = 80;
  const padBase = () => { const p = T.pct(); return p === null ? Math.max(PAD_BASE, Math.round(G.me.P / G.me.cp * 20) * 5) : Math.round(p); };
  function padHold(kind) {
    const me = G.me, c = me.ctl, h = G.hold;
    if ((h ? h.kind : null) === kind) return;
    if (h) {
      G.hold = null;
      const own = h.kind === 'push' && G.pct !== h.pct, mode = own ? 'manuel' : h.mode;      // consigne changée en accélérant : elle reste
      if (!own) G.pct = h.was;
      if (mode === 'manuel') c.P = G.pct / 100 * me.cp;
      if (c.mode !== 'sprint') c.mode = mode;
      G.before = mode;
      if (h.kind === 'wheel') c.auto = h.auto;
    }
    if (kind) {
      const mode = c.mode === 'sprint' ? G.before : c.mode, was = G.pct;
      if (kind === 'push') { G.pct = padBase(); c.P = G.pct / 100 * me.cp; }
      G.hold = { kind, mode, was, pct: G.pct, auto: c.auto };
      c.boost = NaN; c.mode = G.before = kind === 'wheel' ? 'roue' : 'manuel';
      if (kind === 'wheel') c.auto = true;
    }
    H.update(true);
  }
  /** Ce que le compteur du casque dit de la commande. */
  function vrNote() {
    const me = G.me, c = me.ctl;
    if (!G.vr || me.measured || !R.racing(me)) return undefined;
    return c.mode === 'sprint' ? 'Sprint' : c.mode === 'manuel' ? trad`Consigne ${Math.round(G.pct / 100 * me.cp)} W` : Tac.MODES[c.mode].name;
  }

  function tick(now) {
    const dt = Math.min(0.25, Math.max(0, (now - G.last) / 1000));
    G.last = now;
    const race = G.race;
    if (!race) return;
    const c = I.read(dt), r = G.me, s = speed();
    r.ctl.u = c.u; r.ctl.brake = c.brake;
    padFrame();
    if (!G.paused && Tac.cool(r, dt)) { r.ctl.mode = G.before; H.update(true); }
    if (r.ctl.auto && !(G.hold && G.hold.kind === 'wheel') && (Math.abs(c.u) > 0.2 || (I.stick !== null && c.u)) && R.racing(r)) { r.ctl.auto = false; vrSay(trad('Tu tiens la ligne'), trad('Y : la rendre à ton coureur')); if (!memo.main) { save({ main: 1 }); D.toast(H.ACTIONS && document.body.dataset.race === 'phone' ? trad('Tu tiens la ligne. « Ligne auto » la rend à ton coureur.') : trad('Tu tiens la ligne. La touche V la rend à ton coureur.'), null, 5000); } }
    if (r.measured) { const w = power ? power.at(Date.now()) : 0; r.ctl.P = w === null ? 0 : w; }
    if (!G.paused && (G.vr || !H.upright())) {
      if (G.intro > 0) { G.intro -= dt; if (G.intro <= 0) H.closeCard(); }
      G.acc += dt * s.now;
      let n = 0;
      while (G.acc >= C.DT && n++ < 40) { G.acc -= C.DT; step(); }
      if (n >= 40) G.acc = 0;
      if (race.over && !G.closed) { G.over += dt; if (!G.filmed && G.over > (r.fin > 0 && race.t - r.fin < 11 ? 7 : 2)) { G.filmed = true; film.play(); } if (G.filmed && !film.on) finish(); }
    }
    if (now - G.sentAt > 30) {
      G.sentAt = now;
      // sorti de la piste (éliminé) : on suit la tête de la course
      const seen = r.gone ? Y.lead(race) || race.riders.find((x) => !x.gone) || r : r;
      W.frame = Y.frame({ race, part: G.acc / C.DT, k: s.now, run: !G.paused, me: seen.id, title: G.M.title, intro: G.intro > 1.5, cel: G.cel && G.cel.i, kit: G.kit, excite: Y.excite(race, r) });
      const note = vrNote(); if (note) W.frame.note = note;
      post(W.frame);
    }
    if (r.measured && now - G.trainAt > 1000 && Sx.trainer && Sx.trainer.state === 'on') { G.trainAt = now; Sx.trainer.set(Y.load(r)); }
    H.update();
  }

  /* ---------- fin d'une course ---------- */

  /** Le résultat sans attendre : la fin se joue d'un coup. */
  function settle() { G.skip = true; for (let i = 0; i < 9000 && !G.race.over; i++) step(); G.skip = false; if (!G.closed) finish(); }

  function finish() {
    const race = G.race, me = G.me, M = G.M, q = G.p.piste, f = G.sex === 'f';
    G.closed = true; G.intro = 0; film.stop();
    if (G.cel) save({ seen: G.cel.seen });
    M.close();
    const rk = Y.ranks(race), mine = rk.find((x) => x.r === me), kind = race.rules.kind, win = race.rules.tWin;
    const where = mine.rank === 1 ? (M.event === 'omnium' && !M.done ? trad('Tu gagnes cette course') : trad('Victoire !')) : trad`Tu finis ${Y.ORD(mine.rank, f)}`;
    const clock = (x) => (x.r.out ? (x.r.out.why === 'tours' ? trad('arrêt') : trad('éliminé') + (f ? 'e' : '')) : x.rank === 1 ? PYR.util.fmtClock(Math.round(x.r.fin)) : x.laps < 0 ? Y.lapsText(x.laps) : `+${PYR.util.fmt(Math.max(0, x.r.fin - win), 2)} s`);
    let title = where, say, cols, rows, buttons;
    const st = me.stats, mean = st.n ? st.sumP / st.n : 0, info = trad`${Math.round(mean)} W de moyenne, ${Math.round(st.pMax)} W au plus fort, ${PYR.util.fmt(st.vMax * 3.6, 1)} km/h de pointe.`;
    if (M.event === 'omnium') {
      const at = M.standing.findIndex((x) => x.id === 'me') + 1;
      if (M.done) title = at === 1 ? trad('Tu gagnes l’omnium !') : trad`Omnium : ${Y.ORD(at, f)}`;
      say = M.done ? info : trad`${Y.ORD(at, f).replace(/^./, (x) => x.toUpperCase())} au général après ${Y.nb(M.step, 'course')}. ${info}`;
      cols = ['Scratch', 'Tempo', trad('Élim.'), 'Points'].slice(0, M.step).concat('Total');
      rows = M.standing.map((x, i) => ({ rank: i + 1, name: x.name, nat: x.nat, me: x.id === 'me', cells: x.detail.map(String).concat(String(x.pts)) }));
      if (!M.done) buttons = [[trad`Course suivante : ${R.KINDS[Q.OMNIUM[M.step]].name.toLowerCase()}`, go, true]];
    } else {
      const pts = kind === 'points' || kind === 'tempo';
      say = M.event === 'tournoi' && M.after ? `${M.after} ${info}` : info;
      cols = pts ? [trad('Tours'), 'Points'] : [kind === 'elimination' ? '' : trad('Temps')];
      rows = rk.map((x) => ({ rank: x.rank, name: x.r.name, nat: x.r.nat, me: x.r === me, cells: pts ? [x.r.out ? trad('arrêt') : Y.lapsText(x.laps), String(x.pts)] : [kind === 'elimination' ? (x.r.out ? trad('éliminé') + (f ? 'e' : '') : x.rank === 1 ? trad('vainqueur') : '') : clock(x)] }));
      if (M.event === 'tournoi' && !M.done) buttons = [[trad('Tour suivant'), go, true]];
    }
    if (!buttons) buttons = [[M.event === 'tournoi' || M.event === 'omnium' ? trad('Recommencer') : trad('Refaire une course'), restart, true], [trad('Changer d’épreuve'), quit]];
    else buttons.push([trad('Quitter'), quit]);
    H.closeCard();
    G.cardAt = performance.now();
    H.result({ title, say: `${G.M.title}. ${say}`, cols, rows, buttons, event: q.event });
    if (G.vr) post({ type: 'cmd', cmd: 'dire', text: title, sub: trad`Appuie sur A : ${buttons[0][0].toLowerCase()}`, ms: 20000 });
  }
  /** Course suivante de l'omnium ou du tournoi. */
  function go() { H.closeCard(); if (!next()) { D.toast(trad('Le concours est terminé.')); restart(); } }
  function restart() { G.seed = 1 + Math.floor(Math.random() * 1e6); H.closeCard(); setup(); const key = W.course && W.course.key; W.course = Object.assign(courseMessage(), { key }); next(); }
  /** Rend la main à l'écran de jeu, « Ta course ». */
  function quit() {
    const host = P.host();
    I.release();
    if (host) host.quit('jeu'); else location.href = PYR.root + 'Jouer/index.html';
  }

  /* ---------- commandes ---------- */

  const T = {
    filming: () => film.on, skipFilm: () => film.stop(),
    SPEEDS, part0: () => G.p, race: () => G.race, me: () => G.me, title: () => G.M.title, part: () => G.acc / C.DT, speed, settle, restart, quit,
    mode: () => G.me.ctl.mode, auto: () => G.me.ctl.auto, sprinting: () => G.me.ctl.mode === 'sprint', pct: () => (G.me.ctl.mode === 'manuel' ? G.pct : Tac.MODES[G.me.ctl.mode].k ? Tac.MODES[G.me.ctl.mode].k * 100 : null),
    /** Lance une action ; la même une deuxième fois : retour dans les roues. */
    act(id) { const c = G.me.ctl; if (!Tac.MODES[id]) return; c.boost = NaN; c.mode = id === c.mode && id !== 'roue' ? 'roue' : id; if (id !== 'sprint') G.before = c.mode; H.update(true); },
    /** Un appui sur Sprint : l'effort monte d'un cran, puis retombe dès qu'on arrête et l'effort d'avant reprend (piste-tactique.js, tap et cool). */
    tap() {
      const c = G.me.ctl, on = c.mode === 'sprint';
      if (!on) {
        G.before = c.mode === 'attaque' ? 'seuil' : c.mode;
        if (G.race.derny && G.race.derny.on && G.warned !== G.race) { G.warned = G.race; D.toast(trad('On ne double pas le derny : garde tes forces.'), null, 2500); }
        else if (!memo.tap) { save({ tap: 1 }); D.toast(trad`Tapote Sprint${document.body.dataset.race === 'phone' ? '' : trad(' (touche 7)')} pour monter et garder l’effort : il retombe dès que tu arrêtes.`, null, 6000); }
      }
      Tac.tap(G.me); H.update(true);
    },
    setPct(p) { G.pct = PYR.util.clamp(p, 0, 150); G.me.ctl.mode = 'manuel'; G.me.ctl.P = G.pct / 100 * G.me.cp; G.before = 'manuel'; },
    nudge(d) { const now = T.pct(); T.setPct(Math.round((now === null ? G.me.P / G.me.cp * 100 : now) / 5) * 5 + d); H.update(true); },
    setAuto(on) { G.me.ctl.auto = on; },
    /** Fréquence cardiaque mesurée (sensors.js) ; null sans capteur : la piste n'en estime pas. */
    pulse: () => (G.me && G.me.measured ? Sx.pulse() : null),
    /** still : sans relancer la course. */
    setSpeed(n, still) { G.base = n; save({ speed: n }); G.resumed = ''; if (!still) G.paused = false; }, resume() { G.resumed = G.why; }, setCalm(on) { save({ calm: on ? 1 : 0 }); },
    pause() { if (G.closed) return; G.paused = !G.paused; G.last = performance.now(); if (!G.paused) I.recalibrate(); I.release(); H.update(true); }, hold(on) { if (G.race && !G.closed && G.paused !== on) T.pause(); },
    onKey(e) {
      if (!G.race || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key, up = k.toUpperCase();
      if (H.cardOpen()) return;
      if (I.key(k, e.code, true)) { e.preventDefault(); return; }
      if (k === 'Escape' && film.on) film.stop();
      else if (k === 'Escape') H.menu();
      else if (k === ' ') T.pause();
      else if (up === 'C') PYR.view3d.command('camera');
      else if (up === 'V') { T.setAuto(!T.auto()); D.toast(T.auto() ? trad('Ligne auto') : trad('Tu tiens la ligne')); H.update(true); }
      else if (up === 'P') H.toggle('rank');
      else if (k === '+' || k === '=') T.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(G.base) + 1)]);
      else if (k === '-') T.setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(G.base) - 1)]);
      else if (G.me.measured) return;
      else if (k === 'ArrowUp' || k === 'ArrowDown') T.nudge((k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 25 : 5));
      else if ({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }[k]) T.act(['recup', 'endurance', 'tempo', 'seuil', 'pma'][k - 1]);
      else if (k === '6') T.act('attaque'); else if (k === '7' || up === 'S') { if (!e.repeat) T.tap(); } else if (k === '8') T.act('roue'); else if (up === 'U') T.act('remonter');
      else return;
      e.preventDefault();
    },
  };
  /** Manette et manettes VR (steer-input.js, PAD_ACTIONS) : mêmes commandes que sur la route. On ne mange pas, et on ne change pas de coureur. */
  const PAD = { accel: () => T.tap(), up: () => padNudge(5), down: () => padNudge(-5), front: () => T.act('seuil'), cover: () => T.act('attaque'), relay: () => T.act('recup'), moveup: () => T.act('remonter'),
    steer: () => { T.setAuto(!T.auto()); vrSay(T.auto() ? trad('Ligne auto') : trad('Tu tiens la ligne')); H.update(true); }, camera: () => PYR.view3d.command('camera'), menu: () => H.menu(),
    prev: () => T.setSpeed(SPEEDS[(SPEEDS.indexOf(G.base) + 1) % SPEEDS.length]),        // bouton View : la vitesse du temps suivante
    'pad-on': () => D.toast(trad('Manette : stick gauche, monter ou descendre ; RT, puissance ; LB et RB, consigne ; B maintenu, dans la roue ; A à répétition, sprint ; LT, retenir.'), null, 6000) };
  const padNudge = (d) => { T.setPct(padBase()); T.nudge(d); };
  const EFFORT = new Set(['moveup', 'front', 'cover', 'accel', 'relay', 'up', 'down']), FREE = new Set(['accel', 'camera', 'menu', 'prev', 'pad-on']);
  function onAction(act) {
    if (!G.race || !PAD[act]) return;
    // A valide la carte affichée ; il se tapote pour sprinter : les derniers appuis du sprint ne valident pas le résultat
    if (document.querySelector('dialog[open]')) { if (act === 'menu') H.menu(); return; }
    if (H.cardOpen()) { if (act === 'accel' && !(performance.now() - G.cardAt < 1500)) { const b = D.$('.hp-carte .go'); if (b) b.click(); } return; }
    if (G.me.measured && EFFORT.has(act)) return;
    if (G.hold && !FREE.has(act) && !(G.hold.kind === 'push' && (act === 'up' || act === 'down' || act === 'steer'))) return;     // B tenu : tout est automatique ; gâchette tenue : pas d'ordre
    PAD[act]();
  }

  /* ---------- démarrage ---------- */

  function init() {
    PYR.libCache.load();
    G.p = P.read(); if (!G.p.piste) G.p = P.normalize(Object.assign({}, G.p, { piste: {} }));
    const seed = Number(new URLSearchParams(location.search).get('graine')); G.seed = seed > 0 ? seed >>> 0 : 1 + Math.floor(Math.random() * 1e6);
    H.init(T);
    if (G.p.source === 'trainer') {
      const host = P.host(); Sx = (host && host.sensors) || Sx; power = PYR.presence.createPowerFeed();
      const lost = (s) => { if (s === 'lost') D.toast(trad('Home trainer perdu : relie-le depuis l’écran de jeu.'), 'error'); if (s === 'on' && Sx.power.device) Sx.trainer.attach(Sx.power.device).catch(() => {}); };
      Sx.power.listen((v, ts) => { if (v && Number.isFinite(v.w)) power.push(v.w, ts || Date.now()); }, lost);
    }
    setup();
    W.course = courseMessage();
    window.addEventListener('message', onMessage);
    I.onAction = onAction;
    openView();
    document.addEventListener('keydown', T.onKey);
    for (const t of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(t, wakeSound, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && !G.vr) T.hold(true); });
    const loop = (now) => { tick(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    setInterval(() => { const now = performance.now(); if (now - G.last > (G.vr ? 24 : 120) && (!document.hidden || G.vr)) tick(now); }, 25);      // au casque, le navigateur peut suspendre les images de la page
  }

  PYR.pisteJeu = T; T.state = G;
  init();
})(globalThis.PYR = globalThis.PYR || {});
