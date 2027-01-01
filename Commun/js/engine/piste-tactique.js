/* author : Hugo Joudrier-Faure */
/* Wattlas — piste : ce que veulent les coureurs. Chaque quart de seconde, think() donne à chacun une puissance et une hauteur visée.
 *
 * Adversaires, selon l'épreuve :
 *   - peloton : en file à la corde, celui qui mène relaie un demi à un tour et demi, monte, laisse passer la file et reprend la dernière roue ;
 *   - avant un sprint, ceux qui le veulent remontent par l'extérieur, puis lancent d'autant plus loin qu'il leur reste du W′ ;
 *   - attaque pour un tour : partie de haut, un effort violent, puis une allure tenue à deux ou trois en se relayant ; le peloton laisse faire, puis chasse ;
 *   - élimination : ne jamais être le dernier de la file au passage de la ligne ;
 *   - keirin : trois façons de courir (en tête et de loin, dans la roue, de l'arrière au dernier moment).
 * Joueur : l'effort choisi (ctl.mode) et, si la ligne automatique est mise, la hauteur : dans la roue, par-dessus pour doubler, à la corde une fois passé.
 * Sans DOM. */
(function (PYR) {
  'use strict';

  const V = PYR.velodrome, C = PYR.pisteCourse, L = V.L;
  const LOW = 0.35;                      // m : la ligne de celui qui mène, au-dessus de la corde
  const PASS = 0.78;                     // m de planches de plus que celui que l'on double
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  /** Efforts proposés au joueur : part de la puissance critique (0 : particulier). */
  const MODES = {
    recup: { name: trad('Récupérer'), k: 0.5 }, endurance: { name: 'Endurance', k: 0.75 }, tempo: { name: 'Tempo', k: 0.9 }, seuil: { name: trad('Seuil'), k: 1 }, pma: { name: trad('PMA'), k: 1.22 },
    attaque: { name: trad('Attaquer'), k: 0 }, sprint: { name: 'Sprint', k: 0 }, roue: { name: trad('Dans les roues'), k: 0 }, remonter: { name: trad('Remonter en tête'), k: 0 }, manuel: { name: trad('Puissance libre'), k: 0 },
  };

  /* ---------- outils ---------- */

  /** Le coureur (ou le derny) juste devant dans la même file, à moins de far mètres : {r, gap}. band : planches d'écart admises. */
  const aside = (o) => (o.human ? o.ctl.mode === 'recup' && o.h > 1.2 : !!o.ai && o.ai.mode === 'releve');
  function front(race, r, far, band) {
    let best = null, bd = far + C.BIKE;
    for (const o of race.riders) {
      if (o === r || o.gone || o.h < -0.4 || Math.abs(o.h - r.h) > band || (aside(o) && Math.abs(o.h - r.h) > 0.45)) continue;
      const d = C.rel(r, o);
      if (d > 0.9 && d < bd) { bd = d; best = o; }
    }
    const D = race.derny;
    if (D && D.on && D.s - r.s < bd) { best = D; bd = D.s - r.s; }
    return best ? { r: best, gap: bd - C.BIKE } : null;
  }

  /** Puissance pour rouler à la vitesse v (rejointe en tau secondes) ; négative : retenir les pédales. */
  function toSpeed(r, v, tau) { return C.powerFor(r, r.v, clamp((v - r.v) / tau, -1.5, 1.6)); }
  function push(r, P) { r.cmd.P = Math.max(0, P); r.cmd.retain = P < 0 ? clamp(-P * C.ETA / Math.max(1, r.mEff * r.v), 0, 1) : 0; }
  /** Rester dans la roue de w, à g mètres. max : puissance que l'on accepte d'y mettre. */
  function onWheel(r, w, g, max) {
    const v = w.r.v + clamp((w.gap - g) * 0.55, -1.6, 2.2);
    push(r, Math.min(toSpeed(r, v, 0.7), max));
  }
  /** La même chose sans s'énerver : à l'allure du peloton (v0), on laisse vivre un petit écart plutôt que de relancer à chaque fois. */
  function inFile(r, w, g, v0, max) {
    const e = w.gap - g, v = 0.55 * w.r.v + 0.45 * Math.min(Math.max(v0, w.r.v - 0.8), w.r.v + 0.8) + clamp(e * (e < 0 ? 0.8 : 0.3), -1.6, 1.6);
    push(r, Math.min(toSpeed(r, v, e < 0 ? 0.6 : 1.1), max));
  }

  /** La hauteur la plus basse où rien de plus lent ne barre le passage sur `look` mètres. */
  function lane(race, r, look, base) {
    const near = [];
    for (const o of race.riders) {
      if (o === r || o.gone || o.h < -0.4) continue;
      const d = C.rel(r, o);
      if (d > -C.GAP && d < look && (d < C.GAP || o.v < r.v - 0.15)) near.push(o.h);
    }
    let h = base;
    for (let i = 0; i < 6; i++) { const b = near.filter((x) => Math.abs(x - h) < C.SIDE + 0.03); if (!b.length) break; h = Math.max.apply(null, b) + PASS; }
    return Math.min(h, C.H_MAX);
  }
  /** Doubler : plus on va vite par rapport à ceux de devant, plus on s'écarte tôt. */
  function passLine(race, r, base) {
    const w = front(race, r, 25, 0.7), dv = w ? Math.max(0, r.v - w.r.v) : 0;
    return lane(race, r, w && dv > 0.2 ? clamp(2.2 + dv * 1.6, 2.5, 14) : C.GAP, base === undefined ? LOW : base);
  }
  /** La roue de devant lâche-t-elle ? Un trou s'est ouvert devant elle, et elle ne le bouche pas. */
  function slipping(race, w) {
    if (!w || w.r.derny || w.r.h > 1.5) return false;
    const n = front(race, w.r, 30, 1.2);
    return !!n && !n.r.derny && n.gap > 4 && w.r.v < n.r.v + 0.2;
  }
  const wk = (r) => r.w / r.w0;
  const all = (r) => C.available(r);

  /** Effort d'attaque : violent dix secondes, puis au-dessus de la puissance critique tant qu'il reste du W′. */
  const attackP = (r, t) => (t < 9 ? Math.min(all(r), r.cp * 2.3) : r.cp * (1.02 + 0.42 * wk(r)));

  /* ---------- le joueur ---------- */

  /** Sprint tapoté, comme « Accélérer » sur la route (tactics.js, sprintTap) : part de l'écart gagnée à chaque appui, délai toléré entre deux appuis, retour à rien (s réelles). */
  const TAP = { STEP: 0.2, GRACE: 0.15, RELEASE: 1 };
  /** Un appui : l'effort monte d'un cran, de la PMA vers le sprint maximal. Un sprint à fond, demandé dans les actions, n'y gagne rien. */
  function tap(r) {
    const c = r.ctl;
    if (c.mode === 'sprint' && !(c.boost >= 0)) return;
    c.boost = c.from = Math.min(1, (c.mode === 'sprint' ? c.boost : 0) + TAP.STEP); c.idle = 0; c.mode = 'sprint';
  }
  /** dt secondes réelles ont passé : sans nouvel appui l'effort retombe. Vrai quand il n'en reste rien. */
  function cool(r, dt) {
    const c = r.ctl;
    if (c.mode !== 'sprint' || !(c.boost >= 0)) return false;
    c.idle += dt;
    if (c.idle > TAP.GRACE) c.boost = Math.max(0, c.from * (1 - (c.idle - TAP.GRACE) / (TAP.RELEASE - TAP.GRACE)));
    return c.boost <= 0;
  }
  function sprintP(r) { const lo = MODES.pma.k * r.cp, b = r.ctl.boost; return b >= 0 ? Math.min(all(r), lo + b * Math.max(0, r.pmax - lo)) : all(r); }

  /**
   * « Dans les roues », en tête du groupe : un relais comme les autres, puis on monte, on laisse passer la file et on reprend la dernière roue.
   * Vrai pendant qu'on laisse passer. Pas à l'élimination (la queue y est mortelle) ni quand un sprint approche : là, on garde la tête.
   */
  function handOver(race, r) {
    const c = r.ctl, R = race.rules, g = r.g, n = g ? g.riders.length : 1, end = race.nextLap ? race.nextLap * L - r.d : 1e9;
    if (c.mode !== 'roue' || !c.auto || r.measured || !R || !R.started || R.kind === 'keirin' || R.kind === 'elimination') { c.lead = c.off = NaN; return false; }
    if (c.off >= 0) { if (n > 1 && r.idx < n - 1 && race.t - c.off < 14) return true; c.off = NaN; }
    if (r.pos || n < 2) { c.lead = NaN; return false; }
    if (!(c.lead >= 0)) c.lead = race.t;
    if (race.t - c.lead > 13 / race.k && end > 250) { c.off = race.t; c.lead = NaN; return true; }
    return false;
  }

  function human(race, r) {
    const c = r.ctl, m = MODES[c.mode] || MODES.manuel, free = race.derny && race.derny.on;
    if (handOver(race, r)) {
      push(r, r.h < 1.1 ? r.cp * 0.9 : Math.min(toSpeed(r, race.fieldV - 1.3, 1.6), r.cp * 0.8)); r.cmd.hT = lane(race, r, C.GAP, 1.7);
      if (c.brake > 0) { r.cmd.P = 0; r.cmd.retain = c.brake; }
      r.want = r.cmd.P; return;
    }
    let P;
    if (r.measured) P = c.P;
    else if (c.mode === 'manuel') P = c.P;
    else if (c.mode === 'sprint') P = sprintP(r);
    else if (c.mode === 'attaque') { if (!(c.since >= 0)) c.since = race.t; P = attackP(r, race.t - c.since); } else if (c.mode === 'roue' || c.mode === 'remonter') P = NaN;
    else P = m.k * r.cp;
    if (c.mode !== 'attaque') c.since = NaN;
    let wheel = null;
    if (Number.isNaN(P)) {
      wheel = front(race, r, 45, 1.1);
      const head = !r.pos && !free, by = !head && !free && (c.mode === 'remonter' || slipping(race, wheel));
      if (head) { P = r.cp * (c.mode === 'remonter' ? 1 : 0.92); wheel = null; }
      else if (by) { P = Math.min(Math.max(0, toSpeed(r, (r.g ? r.g.lead.v : r.v) + 1.9, 0.9)), all(r) * 0.8); wheel = null; }
      else if (wheel) { onWheel(r, wheel, 0.35, all(r)); P = r.cmd.retain ? 0 : r.cmd.P; } else P = r.cp * 0.8;
    }
    if (!wheel || r.measured) { r.cmd.P = Math.max(0, P); r.cmd.retain = 0; }
    if (c.brake > 0) { r.cmd.P = r.measured ? r.cmd.P : 0; r.cmd.retain = c.brake; }
    // ligne automatique
    if (free) r.cmd.hT = LOW;
    else if (wheel) r.cmd.hT = lane(race, r, C.GAP, Math.max(LOW, Math.min(wheel.r.h, 1.2)));
    else r.cmd.hT = passLine(race, r);
    r.want = r.cmd.P;
  }

  /* ---------- après la course ---------- */

  function rollOut(race, r) {
    const t = race.t - (r.out ? r.out.t : r.fin);
    if (r.out) {
      // éliminé : il laisse passer, ralentit en haut, puis rejoint le plat du centre quand la voie est libre
      push(r, t < 3 ? r.cp * 0.35 : toSpeed(r, Math.max(6.5, 9.5 * race.k), 2.5));
      r.cmd.hT = 5.2;
      if (Number.isNaN(r.out.leave)) {
        const clear = !race.riders.some((o) => { if (o === r || o.gone || o.h > r.h) return false; const d = C.rel(r, o); return d > -45 && d < 10; });
        if (t > 14 && clear && V.slope(r.s) < 0.3) r.out.leave = race.t;
      } else {
        r.cmd.hT = -2.2; push(r, toSpeed(r, 3.5, 3));
        if (r.h < -1.6 && r.v < 4.5) r.gone = true;
      }
      return;
    }
    // arrivé : on se relève, on monte un peu, et la vitesse tombe en deux tours
    push(r, t < 1.5 ? r.cp * 0.6 : toSpeed(r, Math.max(8.2 * Math.max(0.8, race.k), r.v - 0.55), 1));
    r.cmd.hT = lane(race, r, 8, t < 2 ? r.h : 1.1 + (r.num % 5) * 0.75);
  }

  /* ---------- le peloton ---------- */

  function init(race) {
    const kind = race.rules.kind;
    for (const r of race.riders) {
      const a = r.ai = { mode: 'file', since: 0, dur: 0, want: 0, rnd: race.rnd, courtesy: race.rnd(), next: 0, spent: 0 };
      // au keirin, ceux du fond du train doivent faire la course de loin ; ceux de devant peuvent attendre
      if (kind === 'keirin') { const x = race.rnd(), back = race.riders.indexOf(r) / Math.max(1, race.riders.length - 1), t = 0.1 + 0.36 * back; a.style = x < t ? 'tete' : x < t + 0.55 - 0.3 * back ? 'roue' : 'arriere'; a.go = keirinGo(race, a.style, r), a.react = 0; }
    }
    race.mood = { pace: 0.94, t: 0, chase: 0, care: -1 };
  }
  const set = (race, r, mode) => { r.ai.mode = mode; r.ai.since = race.t; };

  /** Distance de l'arrivée (m) où un coureur de keirin lance son effort. */
  function keirinGo(race, style, r) {
    const x = race.rnd() + race.rnd();
    return (style === 'tete' ? 350 + 80 * x : style === 'roue' ? 165 + 45 * x : 215 + 55 * x) * (1.12 - 0.24 * r.sprint);
  }

  function keirin(race, r) {
    const a = r.ai, R = race.rules, D = race.derny, togo = R.laps * L - r.d, lead = race.leadD - r.d;
    const w = front(race, r, 30, 1.2);
    if (D && D.on) { onWheel(r, w || { r: D, gap: 9 }, 0.45, all(r)); r.cmd.hT = LOW; return; }
    const ahead = race.riders.filter((o) => o !== r && o.d > r.d + 0.5).length;
    // la tête s'en va et la roue de devant ne suit pas : on n'attend plus
    if (togo < 430 && togo > a.go && w && w.r.v < race.leadV - 0.25 && race.leadD - w.r.d > 3.2 && a.react < race.t) a.go = togo;
    // quelqu'un passe au-dessus à grande vitesse : on saute dans sa roue ou on accélère pour garder sa place
    const threat = race.riders.some((o) => o !== r && o.v > r.v + 0.7 && C.rel(o, r) > -3 && C.rel(o, r) < 7 && o.h > r.h);
    if (a.mode !== 'sprint') {
      if (togo < a.go || (togo < 420 && threat && race.rnd() < 0.16) || (togo < 330 && lead > 6)) set(race, r, 'sprint');
      else if (a.mode === 'file' && a.style === 'tete' && ahead > 0 && togo < 700) set(race, r, 'remonte');
      else if (a.mode === 'file' && a.style === 'roue' && ahead > 2 && togo < 560 && race.rnd() < 0.03) set(race, r, 'remonte');
      else if (a.mode === 'file' && a.style === 'arriere' && ahead > 3 && togo < 470 && race.rnd() < 0.02) set(race, r, 'remonte');
    }
    if (a.mode === 'sprint') {
      // dans une roue rapide, on garde l'abri et un peu de recul ; puis on prend son élan dans l'aspiration et on déboîte au dernier moment
      const hold = w && w.gap < 4 && togo > a.go && w.r.v > r.v - 0.6;
      if (hold) { onWheel(r, w, 1.2, all(r)); r.cmd.hT = Math.max(LOW, w.r.h); } else { push(r, all(r)); r.cmd.hT = passLine(race, r); }
      return;
    }
    if (a.mode === 'remonte') {
      const v = (race.leadV || r.v) + 2.2;
      push(r, Math.min(toSpeed(r, v, 0.8), all(r) * 0.85)); r.cmd.hT = passLine(race, r);
      if (!ahead || (r.h < 0.6 && a.style !== 'tete' && race.t - a.since > 2.5) || race.t - a.since > 9) set(race, r, 'file');
      return;
    }
    if (!ahead) {
      // en tête sans vouloir y être : il roule juste ce qu'il faut, de plus en plus vite
      const v = (14 + 2.6 * clamp((750 - togo) / 450, 0, 1) + (a.style === 'tete' ? 0.5 : 0)) * race.k;
      push(r, Math.min(toSpeed(r, v, 1.5), all(r))); r.cmd.hT = lane(race, r, C.GAP, a.style === 'tete' ? LOW : 0.7);
    } else { if (w) onWheel(r, w, 0.45, all(r)); else push(r, r.cp); r.cmd.hT = lane(race, r, C.GAP, w ? Math.max(LOW, Math.min(w.r.h, 1.5)) : LOW); }
  }

  /** Envie de disputer le sprint n° k (0 à 1). */
  function wish(race, r, last) {
    if (last) return 1;
    const R = race.rules, x = race.rnd();
    if (R.kind === 'tempo') return x < 0.05 + 0.16 * r.sprint * wk(r) ? 1 : 0;
    return x < 0.10 + 0.42 * r.sprint * wk(r) + (r.pts > 0 && r.pts < 25 ? 0.08 : 0) ? 1 : 0;
  }

  function bunch(race, r) {
    const a = r.ai, R = race.rules, g = r.g, isField = g === R.field, n = g ? g.riders.length : 1, pos = r.pos, M = race.mood;
    const spr = race.nextLap, toSprint = spr ? spr * L - r.d : 1e9, last = spr === R.laps, neutral = !R.started;
    const w = front(race, r, 30, 1.2), t = race.t - a.since, top = all(r);
    const toField = R.field && !isField ? r.d - R.field.tail : 0;      // > 0 : échappé, < 0 : lâché

    // décisions, une fois par seconde environ
    if (race.t >= a.next && !neutral) {
      a.next = race.t + 0.8 + 0.5 * race.rnd();
      if (a.lapWish !== spr && toSprint < (R.kind === 'tempo' ? 330 : 560)) { a.lapWish = spr; a.want = R.kind === 'elimination' ? 0 : wish(race, r, last); a.go = R.kind === 'tempo' ? 60 + 60 * race.rnd() : 130 + 130 * race.rnd() * (0.5 + wk(r)) + (last ? 30 : 0); }
      if (isField && a.mode === 'file') {
        if (R.kind === 'elimination') {
          const danger = pos / Math.max(1, n - 1);
          if (toSprint < 330 && toSprint > 60 && danger > 0.55 && race.rnd() < 0.5) set(race, r, 'remonte');
        } else if (a.want && toSprint < 520 && toSprint > 150 && pos > 3 && race.rnd() < 0.45) set(race, r, 'remonte');
        else if (R.gain && race.t > 45 && toSprint > 300 && wk(r) > 0.72 && R.laps * L - r.d > 1400 && race.broken < 5 && race.rnd() < 0.003 * (0.5 + 2 * r.aggr) * (race.broken ? 1.6 : 1)) { set(race, r, 'attaque'); a.want = 0; PYR.pisteRegles.emit(race, 'attaque', { id: r.id }); }
      }
    }
    if (R.kind === 'elimination' && isField && toSprint < (R.left <= 2 ? 150 + 90 * a.courtesy : 95) && toSprint > 0 && (R.left <= 3 || pos >= n - 4) && !neutral) a.mode = 'sprint';
    else if (a.want && toSprint < a.go && toSprint > 0 && (pos < 9 || last) && a.mode !== 'attaque') { if (a.mode !== 'sprint') set(race, r, 'sprint'); }
    if (a.mode === 'sprint' && (toSprint > 600 || toSprint < 0 || (R.kind === 'elimination' && toSprint > 250))) { a.want = 0; set(race, r, w && w.gap < 3 ? 'file' : 'releve'); }

    if (neutral) {
      if (!pos) push(r, toSpeed(r, 11.2 * race.k, 2)); else if (w) onWheel(r, w, 0.5, top); else push(r, r.cp * 0.8);
      r.cmd.hT = LOW; return;
    }
    if (a.mode === 'sprint') { push(r, top); r.cmd.hT = passLine(race, r); return; }
    if (a.mode === 'remonte') {
      push(r, Math.min(toSpeed(r, race.fieldV + 1.7, 1), top, r.cp * 2)); r.cmd.hT = passLine(race, r);
      if (pos <= 1 || t > 14) set(race, r, 'file');
      return;
    }
    if (a.mode === 'attaque') {
      if (toField < -2 || wk(r) < 0.06 || (t > 25 && toField < 12)) set(race, r, toField > 25 ? 'echappe' : 'releve');
      else if (t > 14 && toField > 20) set(race, r, 'echappe');
      push(r, attackP(r, t)); r.cmd.hT = t < 3 ? passLine(race, r, Math.max(r.h, 1.6)) : passLine(race, r); return;
    }
    if (a.mode === 'releve') {
      // il monte et laisse passer la file
      push(r, r.h < 1.1 ? r.cp * 0.9 : Math.min(toSpeed(r, race.fieldV - 1.3, 1.6), r.cp * 0.8)); r.cmd.hT = lane(race, r, C.GAP, 1.7);
      if (n < 2 || r.idx >= n - 1 || t > 14) set(race, r, 'file');
      return;
    }
    if (a.mode === 'echappe' && isField) set(race, r, 'file');
    // en file
    if (pos === 0 || !w || (w.gap > 12 && pos === 0)) {
      if (a.mode !== 'mene') { if (a.mode !== 'echappe' || n > 1) set(race, r, 'mene'); a.dur = (isField ? (9 + 14 * race.rnd()) * (M.chase > 0.1 ? 0.6 : 1) : 7 + 6 * race.rnd()) / race.k; }
      let P;
      if (isField) {
        P = r.cp * (M.pace + M.chase * (0.4 + 0.6 * wk(r))) * (R.kind === 'elimination' ? 1.04 : 1) * (R.kind === 'tempo' ? 1.03 : 1);
        if (last && toSprint < 900) P *= 1 + 0.18 * (1 - toSprint / 900);
      } else if (toField > 0) P = r.cp * (1.0 + 0.26 * wk(r)); else P = r.cp * (0.86 + 0.3 * wk(r));                       // échappé ; lâché
      push(r, Math.min(P, top)); r.cmd.hT = passLine(race, r);
      if (n > 1 && a.mode === 'mene' && race.t - a.since > a.dur && toSprint > 90) set(race, r, 'releve');
      return;
    }
    if (a.mode === 'mene') set(race, r, 'file');
    if (wk(r) > 0.3 && slipping(race, w)) { push(r, Math.min(Math.max(0, toSpeed(r, g.lead.v + 1.4, 1)), top, r.cp * 1.9)); r.cmd.hT = passLine(race, r); return; }
    // quelqu'un veut entrer devant : les plus courtois lui font une place
    const merging = a.courtesy > 0.45 && race.riders.some((o) => o !== r && !o.gone && o.h > r.h + 0.4 && o.h < r.h + 1.3 && o.cmd.hT < o.h - 0.3 && C.rel(r, o) > 0.2 && C.rel(r, o) < 2.6);
    inFile(r, w, merging ? 2.4 : 0.4 + 0.3 * a.courtesy, g.lead.v, Math.min(top, r.cp * (w.gap > 5 ? 1.7 : 1.35)));
    r.cmd.hT = lane(race, r, C.GAP, w.r.derny ? LOW : clamp(w.r.h > 1.5 ? LOW : w.r.h, LOW, 1.3));
  }

  /* ---------- à chaque quart de seconde ---------- */

  function context(race) {
    const R = race.rules, gs = R.groups || PYR.pisteRegles.groups(race);
    race.leadD = -1e9; race.leadV = 0; race.broken = 0;
    for (const r of race.riders) { r.g = null; if (!r.out && Number.isNaN(r.fin) && r.d > race.leadD) { race.leadD = r.d; race.leadV = r.v; } }
    for (const g of gs) {
      // qui s'écarte après son relais ne compte plus dans la file : le suivant mène déjà
      let i = 0; g.lead = null;
      g.riders.forEach((r, q) => { r.g = g; r.idx = q; if (aside(r) && g.riders.length > 1) r.pos = g.riders.length; else { r.pos = i++; g.lead = g.lead || r; } });
      g.lead = g.lead || g.riders[0];
      if (R.field && g !== R.field && g.tail > R.field.head) race.broken += g.riders.length;
    }
    const f = R.field || gs[0];
    race.fieldV = f && f.riders.length ? f.riders.reduce((s, r) => s + r.v, 0) / f.riders.length : 0;
    race.nextLap = PYR.pisteRegles.nextSprint(R);
    // humeur du peloton : il se promène, chasse quand une échappée approche du tour, se calme après
    const M = race.mood;
        // une échappée se forme : le peloton la laisse aller, ou non ; à ceux qui ont déjà un tour, on ne fait plus de cadeau
    const away = f ? gs.filter((g) => g !== f && g.tail > f.head) : [], far = away.length ? away[0].head - f.head : 0;
    if (far < 30) M.care = -1; else if (M.care < 0) M.care = race.rnd() < 0.45 && !away.some((g) => g.riders.some((r) => r.taken)) ? 0.15 : 0.6 + 0.4 * race.rnd();
    M.chase = M.care > 0 ? 0.36 * M.care * clamp((far - 30) / 110, 0, 1) : 0;
    if (race.t >= M.t) {
      M.t = race.t + 12 + 14 * race.rnd();
      M.pace = 0.8 + 0.22 * race.rnd();
    }
  }

  function think(race) {
    const R = race.rules;
    if (!R) return;
    if (!race.mood) init(race);
    context(race);
    for (const r of race.riders) {
      if (r.gone) continue;
      if (r.out || !Number.isNaN(r.fin)) rollOut(race, r);
      else if (r.human) human(race, r);
      else if (R.kind === 'keirin') keirin(race, r);
      else bunch(race, r);
    }
  }

  PYR.pisteTactique = { MODES, LOW, TAP, tap, cool, think, init, front, lane, attackP };
})(globalThis.PYR = globalThis.PYR || {});
