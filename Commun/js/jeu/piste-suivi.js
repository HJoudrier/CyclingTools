/* author : Hugo Joudrier-Faure */
/* Wattlas — piste : ce que l'écran de course dit de la course. Le tableau (tours restants, prochain sprint), les messages, la chaleur du public,
 * le moment de revenir au temps réel, les places qui célèbrent et l'image envoyée au monde 3D. Lit la course (engine/piste-*.js), ne la change pas. Sans DOM. */
(function (PYR) {
  'use strict';

  const V = PYR.velodrome, L = V.L, R = PYR.pisteRegles, C = PYR.pisteCourse;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const nb = (n, one, many) => `${n} ${n > 1 ? many || one + 's' : one}`;
  const ORD = (n, f) => n + trad.rang(n, f);

  const lead = (race) => { let b = null; for (const r of race.riders) if (R.racing(r) && (!b || r.d > b.d)) b = r; return b; };
  /** Mètres de la tête de course jusqu'à la fin du tour n. */
  const toLap = (race, n) => { const a = lead(race); return a ? n * L - a.d : 0; };
  /** Nom court : le nom de famille ; « toi » pour le joueur (cap : en tête de phrase). */
  function short(r, cap) { if (!r) return ''; if (r.human) return cap ? trad('Toi') : trad('toi'); const w = String(r.name).split(' '); return w.length > 1 ? w.slice(1).join(' ') : w[0]; }

  /* ---------- le tableau ---------- */

  /** {title, lap, laps, left, next, bell} : le tour en cours et ce qui vient. */
  function board(race) {
    const Q = race.rules, lap = Math.max(0, Q.lap), left = Math.max(0, Q.laps - lap), K = R.KINDS[Q.kind], o = { title: K.name, lap: Math.min(Q.laps, lap + 1), laps: Q.laps, left, bell: false, next: '' };
    if (race.over) { o.next = trad('Course terminée'); o.left = 0; return o; }
    if (!Q.started && Q.kind !== 'keirin') { o.lap = 0; o.next = trad('Tour lancé, départ à la ligne'); return o; }
    if (!Number.isNaN(Q.tWin)) { o.left = 0; o.next = trad('Arrivée'); return o; }
    o.bell = left === 1;
    if (Q.kind === 'keirin') {
      const D = race.derny, n = D && D.on ? Math.max(1, Math.ceil((R.DERNY.laps * L - D.s) / L)) : 0;
      o.next = n ? trad`Derny à ${Math.round(D.v * 3.6)} km/h, il sort dans ${nb(n, trad('tour'))}` : left === 1 ? trad('Dernier tour') : trad`Encore ${nb(left, trad('tour'))}`;
    } else if (Q.kind === 'elimination') {
      const n = Q.elim - lap; o.lap = lap + 1; o.next = Q.left === 2 ? (n <= 1 ? trad('Dernier tour') : trad('Finale à deux')) : n <= 1 ? trad('Le dernier sort à ce passage') : trad`Élimination dans ${nb(n, trad('tour'))}`;
      o.bell = n === 1; o.left = Math.max(0, 2 * (Q.left - 1) - (2 - n)); o.laps = lap + o.left;
    } else if (Q.kind === 'points') {
      const n = R.nextSprint(Q) - lap, last = R.nextSprint(Q) === Q.laps; o.next = n <= 1 ? (last ? trad('Dernier sprint, points doublés') : trad('Sprint à ce passage')) : trad`Sprint dans ${nb(n, trad('tour'))}`; o.bell = n === 1;
    } else if (Q.kind === 'tempo') o.next = left === 1 ? trad('Dernier tour') : lap < 4 ? trad`Points dans ${nb(5 - lap, trad('tour'))}` : trad('Un point à chaque tour');
    else o.next = left === 1 ? trad('Dernier tour') : trad`Encore ${nb(left, trad('tour'))}`;
    return o;
  }

  /* ---------- le temps et le public ---------- */

  /** Faut-il revenir à ×1 ? La raison, ou ''. attack : instant de la dernière attaque. */
  function calm(race, me, attack) {
    const Q = race.rules;
    if (race.over || !me || !R.racing(me)) return '';
    if (Q.kind === 'keirin') return !race.derny.on || race.derny.s > R.DERNY.laps * L - 60 ? trad('le derny sort') : '';
    if (!Q.started) return '';
    if (Q.kind === 'elimination') {
      if (Q.left <= 4) return 'finale';
      const order = R.active(race).sort((a, b) => b.d - a.d);
      return toLap(race, Q.elim) < 1.1 * L && order.indexOf(me) >= order.length - 5 ? trad('élimination') : '';
    }
    const n = Q.kind === 'points' ? R.nextSprint(Q) : Q.laps;
    if (toLap(race, n) < 2 * L) return n === Q.laps ? trad('arrivée') : 'sprint';
    return race.t - attack < 8 ? 'attaque' : '';
  }

  /** Chaleur du public, de 0 à 1. */
  function excite(race, me) {
    const Q = race.rules;
    if (!Number.isNaN(Q.tWin)) return clamp(1 - (race.t - Q.tWin - 6) / 40, 0.35, 1);
    const near = (n, k) => clamp(1 - toLap(race, n) / (k * L), 0, 1);
    let x = 0.25;
    if (Q.kind === 'keirin') x = race.derny.on ? 0.3 + 0.35 * clamp(race.derny.s / (R.DERNY.laps * L), 0, 1) : 0.65 + 0.35 * near(Q.laps, 2);
    else if (!Q.started) x = 0.35;
    else if (Q.kind === 'elimination') x = 0.3 + 0.4 * near(Q.elim, 1) + (Q.left <= 4 ? 0.25 : 0);
    else { x = 0.3 + 0.7 * near(Q.laps, 2); if (Q.kind === 'points') x = Math.max(x, 0.3 + 0.5 * near(R.nextSprint(Q), 1.2)); if (Q.kind === 'tempo') x += 0.1; }
    const f = Q.field;
    if (me && f && Q.gain && Q.started && me.d - f.head > 40) x += 0.15;                       // le joueur est échappé : la salle le porte
    return clamp(x, 0, 1);
  }

  /* ---------- places ---------- */

  /** Places qui se fêtent, connues à cet instant : {id: 1 à 3}. Aux points et au tempo, il faut le dernier sprint ; ailleurs, l'ordre à la ligne. */
  function places(race) {
    const Q = race.rules, out = {};
    if (Number.isNaN(Q.tWin)) return out;
    if (Q.kind === 'points' || Q.kind === 'scratch' || Q.kind === 'tempo') { const sp = Q.sprints.find((x) => x.lap === Q.laps); if (!race.over && (Q.kind === 'scratch' ? race.t < Q.tWin + 1.5 : !sp || !sp.done)) return out; }
    R.standing(race).slice(0, 3).forEach((r, i) => { if (!Number.isNaN(r.fin)) out[r.id] = i + 1; });
    return out;
  }
  /** Classement du moment : [{r, rank, pts, laps}]. */
  function ranks(race) {
    const Q = race.rules, pts = Q.kind === 'points' || Q.kind === 'tempo';
    return R.standing(race).map((r, i) => ({ r, rank: i + 1, pts: pts ? r.pts : null, laps: Q.gain ? r.taken - r.lost : 0 }));
  }
  const lapsText = (n) => (n ? `${n > 0 ? '+' : '−'}${nb(Math.abs(n), trad('tour'))}` : '');

  /* ---------- commentateurs ---------- */

  /** La victoire se joue-t-elle au tableau, et non sur la ligne ? Aux points toujours ; au scratch, quand un autre que le premier arrivé (id) a pris un tour. */
  const onBoard = (race, id) => race.rules.kind === 'points' || race.rules.kind === 'tempo' || (race.rules.kind === 'scratch' && !!id && R.standing(race)[0].id !== id);
  /** Le fait que l'on envoie aux commentateurs (VirtualRide3DRealiste/monde/js/commentary-piste.js) pour un évènement e. */
  function fact(race, e, me) {
    const Q = race.rules, who = race.riders.find((r) => r.id === e.id), f = { what: e.type, kind: Q.kind, mine: e.id === me.id };
    if (e.type === 'tour' || e.type === 'elimination') f.left = e.left;
    else if (e.type === 'cloche') f.why = e.why;
    else if (e.type === 'sprint') { f.mine = e.order[0] === me.id; f.last = e.lap === Q.laps; }
    else if (e.type === 'arrivee') {
      f.rank = e.rank; f.nat = who.nat; f.board = onBoard(race, Q.order[0]);
      f.alone = e.rank === 1 && !R.active(race).some((r) => who.d - r.d < 30 && who.d > r.d);
    } else if (e.type === 'fin') {
      const top = R.standing(race), a = top[0], i = top.indexOf(me);
      f.board = onBoard(race, Q.order[0]); f.nat = a.nat; f.me = i + 1; f.pair = !!a.nat && a.nat !== 'AIN' && top.slice(1, 3).some((r) => r.nat === a.nat);
    }
    return f;
  }

  /* ---------- messages ---------- */

  /** Parmi les quatre derniers encore en course. */
  const inTail = (race, r) => { const o = R.active(race).sort((a, b) => b.d - a.d); return o.length > 4 && o.indexOf(r) >= o.length - 4; };
  /** Ce que dit un évènement : {text, sub, kind ('' | 'fort')}, ou null. */
  function say(race, e, me) {
    const by = (id) => race.riders.find((r) => r.id === id), Q = race.rules, fem = (r) => r && r.sex === 'f';
    if (e.type === 'depart') return { text: trad('Départ !'), sub: Q.kind === 'elimination' ? trad('Tous les deux tours, le dernier sort') : nb(Q.laps, trad('tour')), kind: 'fort' };
    if (e.type === 'derny') return { text: trad('Le derny sort'), sub: trad('Trois tours, tout est permis'), kind: 'fort' };
    if (e.type === 'cloche') return e.why === 'dernier' ? { text: trad('La cloche : dernier tour !'), sub: '', kind: 'fort' } : e.why === 'sprint' ? { text: trad('La cloche : sprint au prochain passage'), sub: '', kind: 'fort' }
      : me && R.racing(me) && inTail(race, me) ? { text: trad('Tu es en queue : remonte !'), sub: trad('Le dernier sort au prochain passage'), kind: 'fort' } : me && R.racing(me) ? { text: trad('La cloche : le dernier sort au prochain passage'), sub: '', kind: '' } : null;
    if (e.type === 'sprint') {
      if (Q.kind === 'tempo') return me && e.order[0] === me.id ? { text: trad('Un point pour toi'), sub: trad`${me.pts} au total`, kind: '' } : null;
      const t = e.order.slice(0, e.pts.length).map((id, i) => `${short(by(id))} ${e.pts[i]}`).join(', ');
      return { text: `Sprint ${e.n}`, sub: t, kind: '' };
    }
    if (e.type === 'tour-pris') { const r = by(e.id); return r === me ? { text: trad('Tu prends un tour !'), sub: Q.kind === 'scratch' ? '' : '+20 points', kind: 'fort' } : { text: trad`${short(r, true)} prend un tour`, sub: '', kind: '' }; }
    if (e.type === 'tour-perdu') { const r = by(e.id); return r === me ? { text: trad('Tu perds un tour'), sub: Q.kind === 'scratch' ? '' : '−20 points', kind: 'fort' } : null; }
    if (e.type === 'elimination') { const r = by(e.id), f = fem(r); return r === me ? { text: trad`Tu es éliminé${f ? 'e' : ''}`, sub: trad`${ORD(r.out.place, f)} de la course`, kind: 'fort' } : { text: trad`${short(r, true)} est éliminé${f ? 'e' : ''}`, sub: trad`${e.left} en course`, kind: '' }; }
    if (e.type === 'sortie' && e.why === 'tours') return by(e.id) === me ? { text: trad('Trois tours perdus : ta course s’arrête'), sub: '', kind: 'fort' } : null;
    if (e.type === 'attaque') { const r = by(e.id); return r && r !== me && me && R.racing(me) ? { text: trad`${short(r, true)} attaque`, sub: '', kind: '' } : null; }
    if (e.type === 'arrivee' && me && e.id === me.id) return { text: trad`Tu passes la ligne ${ORD(e.rank, fem(me))}`, sub: '', kind: '' };
    if (e.type === 'arrivee' && e.rank === 1) return { text: trad`${by(e.id).name} passe la ligne en tête`, sub: '', kind: '' };
    return null;
  }

  /* ---------- image pour le monde 3D ---------- */

  const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
  /**
   * Message « frame ». part : fraction (0 à 1) du dernier quart de seconde déjà montrée : on montre la course avec un quart de seconde de retard, sans à-coup.
   * o : {race, part, k (vitesse du temps), run, me (id suivi), title, intro, cel, excite, kit (maillot d'équipe du joueur)}.
   */
  function frame(o) {
    const race = o.race, p = clamp(o.part, 0, 1), list = [], pl = places(race), b = board(race), rk = ranks(race);
    const add = (r, x) => {
      const s0 = r.ps === undefined ? r.s : r.ps, h0 = r.ph === undefined ? r.h : r.ph;
      list.push(Object.assign({ id: r.id, s: r3(s0 + (r.s - s0) * p), vs: r3((r.s - s0) / C.DT), h: r3(h0 + (r.h - h0) * p), vh: r3((r.h - h0) / C.DT), v: r2(r.v) }, x));
    };
    for (const r of race.riders) {
      if (r.gone) continue;
      const fin = !Number.isNaN(r.fin), x = { name: r.name, color: r.color, nat: r.nat, sex: r.sex, kind: r.human ? 'avatar' : 'bot', P: Math.round(r.P), w: r2(r.w / r.w0), dr: r2(r.R), cp: Math.round(r.cp), num: r.num, po: fin || r.out ? 'tops' : r.v > 7 && r.P > Math.max(1.75 * r.cp, 0.5 * r.pmax) ? 'sprint' : 'drops' };
      if (r.human && o.kit) x.kit = o.kit;
      if (fin) { x.fin = true; x.ft = r3(r.fin); if (pl[r.id]) x.pl = pl[r.id]; if (x.pl > 1 && r.nat && r.nat === rk[0].r.nat) x.al = 1; }      // al : le gagnant est de son pays
      add(r, x);
    }
    const D = race.derny;
    if (D && !D.gone) add(D, { name: 'Derny', color: '#1b1c20', nat: '', sex: 'm', kind: 'derny', P: 120, po: 'tops' });
    const mine = rk.find((x) => x.r.id === o.me) || rk[0], pts = rk.some((x) => x.pts !== null);
    const piste = { title: o.title || b.title, left: b.left, bell: b.bell, next: b.next, excite: r2(o.excite), rows: rk.slice(0, 7).map((x) => [x.rank, x.r.name, x.r.color, x.pts === null ? lapsText(x.laps) : x.pts]),
      rank: mine.rank, total: race.riders.length, dash: [pts ? nb(mine.pts, 'point') : mine.laps ? lapsText(mine.laps) : '', b.next.length > 22 ? '' : b.next] };
    if (o.intro) piste.intro = true;
    if (!Number.isNaN(race.rules.tWin)) piste.party = r2(clamp(1 - (race.t - race.rules.tWin) / 25, 0, 1));
    const m = { type: 'frame', t: r2(race.t), rt: r3(race.t - C.DT * (1 - p)), k: o.k, run: !!o.run, me: String(o.me), riders: list, piste };
    if (Number.isInteger(o.cel)) m.cel = o.cel;
    return m;
  }
  /** À appeler avant chaque quart de seconde : d'où part chacun. */
  function mark(race) { for (const r of race.riders) { r.ps = r.s; r.ph = r.h; } if (race.derny) { race.derny.ps = race.derny.s; race.derny.ph = race.derny.h; } }

  /** Charge d'un home trainer : air, abri, roulement alourdi par le virage, et la pente que l'on monte ou descend en changeant de hauteur. */
  function load(r) {
    const s0 = r.ps === undefined ? r.s : r.ps, h0 = r.ph === undefined ? r.h : r.ph, ds = r.s - s0;
    const g = ds > 0.5 ? (V.height(r.s, r.h) - V.height(s0, h0)) / ds * 100 : 0;
    return { grade: clamp(g, -10, 12), wind: 0, crr: C.CRR, cw: clamp(0.5 * C.RHO * r.cda * (1 - r.R), 0, 2.54) };
  }

  PYR.pisteSuivi = { fact, lead, toLap, short, ORD, nb, board, calm, excite, places, ranks, lapsText, say, frame, mark, load };
})(globalThis.PYR = globalThis.PYR || {});
