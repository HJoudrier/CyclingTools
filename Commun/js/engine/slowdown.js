/* author : Hugo Joudrier-Faure */
/* PaceYourRide — la vitesse du temps en course (mode jeu) : ses valeurs, et le retour à ×1 ou la pause aux évènements. Sans DOM, testable.
 * Chaque cas a un choix (slow…Mode) : 'off' (rien), 'x1' (le temps repasse à ×1) ou 'pause' (la course se fige quelques secondes réelles,
 * slow…Pause, puis reste un moment à ×1) :
 *   - évènements (attaque proche, ta chute, ta crevaison, incident d'un autre, effort court ou endurance presque vide) : ×1 pendant les N
 *     secondes de course qui suivent ;
 *   - points de passage (sprint intermédiaire qui offre encore des points, côte classée, arrivée) : ×1 sur les N derniers mètres avant la
 *     ligne (pour une côte classée : avant le sommet, pas dès le pied de la côte).
 * Les réglages sont dans store.state.game ; slowArcade et slowSim activent l'ensemble à chaque niveau de réalisme. */
(function (PYR) {
  'use strict';

  const SPEEDS = [1, 2, 5, 10, 20, 50];
  const ACTS = [{ id: 'off', label: trad('Rien') }, { id: 'x1', label: '×1' }, { id: 'pause', label: 'Pause' }];
  const PAUSE = 5;                       // s réelles : durée d'une pause par défaut
  const NEAR = 250;                      // m : au-delà, l'évènement d'un autre coureur ne compte pas
  const GAP = 300;                       // s de course entre deux ralentis pour les évènements des autres (attaque, incident)
  // réserves : seuil de l'alerte, et niveau à retrouver avant une nouvelle alerte
  const LOW = { wbal: { at: 0.2, again: 0.5 }, energy: { at: 0.2, again: 0.35 } };

  /** Cas réglables : clé du réglage, libellé, unité de la durée ou de la distance, raison affichée, choix et valeur par défaut. */
  const CASES = [
    { id: 'attack', key: 'slowAttack', label: trad('Attaque proche'), unit: 's', why: trad('attaque'), act: 'x1', value: 60 },
    { id: 'crash', key: 'slowCrash', label: trad('Ta chute'), unit: 's', why: trad('chute'), act: 'pause', value: 60 },
    { id: 'puncture', key: 'slowPuncture', label: trad('Ta crevaison'), unit: 's', why: trad('crevaison'), act: 'pause', value: 60 },
    { id: 'wbal', key: 'slowWbal', label: trad('Effort court presque vide'), unit: 's', why: trad('effort court'), tip: trad('Effort court presque vide : lève le pied'), act: 'pause', value: 30 },
    { id: 'energy', key: 'slowEnergy', label: trad('Endurance basse'), unit: 's', why: 'endurance', tip: trad('Endurance basse : mange'), act: 'pause', value: 30 },
    { id: 'other', key: 'slowOther', label: trad('Incident d\'un autre'), unit: 's', why: 'incident', act: 'off', value: 60 },
    { id: 'sprint', key: 'slowSprint', label: trad('Sprint intermédiaire'), unit: 'm', why: 'sprint', act: 'x1', value: 1000 },
    { id: 'kom', key: 'slowKom', label: trad('Côte classée'), unit: 'm', why: trad('sommet'), act: 'x1', value: 1000 },
    { id: 'finish', key: 'slowFinish', label: trad('Arrivée'), unit: 'm', why: trad('arrivée'), act: 'x1', value: 1000 },
  ];
  const BY_ID = Object.fromEntries(CASES.map((c) => [c.id, c]));
  const tipOf = (id) => BY_ID[id].tip || trad`Pause : ${BY_ID[id].why}`;   // message pendant la pause
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

  /** Réglages par défaut (store.js). */
  function defaults() {
    const d = { slowArcade: true, slowSim: false };
    for (const c of CASES) { d[c.key] = c.value; d[c.key + 'Mode'] = c.act; d[c.key + 'Pause'] = PAUSE; }
    return d;
  }

  /**
   * Réglages d'une sauvegarde d'avant le choix par évènement (slowOn, des durées et des pauses à 0 pour « non ») : s'ils étaient activés, ils
   * le restent, avec le même effet ; sinon les nouveaux choix par défaut s'appliquent. Modifie et renvoie game.
   */
  function upgrade(game) {
    if (!game || typeof game !== 'object' || game.slowOn === undefined) return game;
    const on = !!game.slowOn;
    delete game.slowOn;
    if (on) {
      game.slowSim = true;
      if (game.slowOther === undefined) { game.slowOther = game.slowCrash; game.slowOtherPause = game.slowCrashPause; }
    }
    for (const c of CASES) {
      const value = num(game[c.key]), pause = num(game[c.key + 'Pause']);
      if (on && game[c.key] !== undefined) game[c.key + 'Mode'] = pause ? 'pause' : value ? 'x1' : 'off';
      if (!pause) delete game[c.key + 'Pause'];
      if (!value && !pause) delete game[c.key];
    }
    return game;
  }

  /** Retour à ×1 et pauses activés à ce niveau de réalisme ? */
  const enabled = (game, arcade) => !!(game && game[arcade ? 'slowArcade' : 'slowSim']);

  /** Réglages d'un cas : { act, value (secondes ou mètres), pause (secondes) }, ou null s'il n'existe pas. */
  function setting(game, id) {
    const c = BY_ID[id];
    if (!c || !game) return null;
    const m = game[c.key + 'Mode'];
    return { act: ACTS.some((a) => a.id === m) ? m : c.act, value: num(game[c.key]), pause: num(game[c.key + 'Pause']) };
  }

  /** Évènement de course (type de PYR.race) → cas réglable, selon qu'il t'arrive (mine) ou non ; null s'il n'est pas concerné. */
  function caseOf(type, mine) {
    if (type === 'attack') return 'attack';
    if (type !== 'crash' && type !== 'puncture') return null;
    return mine ? type : 'other';
  }

  /** Ce que fait un évènement : { dur (secondes de course à ×1), pause (secondes réelles) }, ou null s'il ne change rien. */
  function eventSpec(game, id) {
    const s = BY_ID[id] && BY_ID[id].unit === 's' ? setting(game, id) : null;
    if (!s || s.act === 'off') return null;
    const pause = s.act === 'pause' ? s.pause : 0;
    return s.value > 0 || pause > 0 ? { dur: s.value, pause } : null;
  }

  /**
   * Zone de ralentissement où se trouve le cycliste à la distance s, parmi les points de passage pas encore franchis
   * (à partir de nextCp) : { k, kind, pause } ou null. Un sprint intermédiaire ne compte que s'il offre encore des points.
   */
  function zoneFor(cps, nextCp, s, game) {
    if (!cps) return null;
    for (let k = Math.max(0, nextCp || 0); k < cps.length; k++) {
      const cp = cps[k], st = setting(game, cp.type);
      if (!st || st.act === 'off' || !(st.value > 0)) continue;
      if (cp.type === 'sprint' && !(PYR.classif && PYR.classif.pointsFor(cp, 1) > 0)) continue;
      const from = cp.s - st.value; // la ligne d'un sprint, d'un sommet ou de l'arrivée : N mètres avant
      if (s >= from && s < cp.s) return { k, kind: cp.type, pause: st.act === 'pause' ? st.pause : 0 };
    }
    return null;
  }

  /* ---------- le déroulé d'une partie ---------- */

  /** État d'une partie : fin du ralenti (temps de course), fin de la pause (ms réelles), zone en cours et zone écartée par le joueur. */
  const create = () => ({ until: 0, why: '', holdUntil: 0, tip: '', zone: null, seen: new Set(), skip: -1, last: {}, mem: null, memOf: null });

  /** Un évènement (cas id) à l'instant t de la course ; vrai s'il ralentit ou fige la course. */
  function fire(S, game, id, t, now) {
    const spec = eventSpec(game, id);
    if (!spec) return false;
    const crowd = id === 'attack' || id === 'other';
    if (crowd && t < (S.last[id] === undefined ? -Infinity : S.last[id] + GAP)) return false;
    S.last[id] = t + spec.dur;
    if (t + spec.dur >= S.until || spec.pause > 0) S.why = BY_ID[id].why;
    S.until = Math.max(S.until, t + spec.dur);
    if (spec.pause > 0) { S.holdUntil = Math.max(S.holdUntil, now + spec.pause * 1000); S.tip = tipOf(id); }
    return true;
  }

  /** À chaque seconde de course : la zone où l'on roule ; sa pause ne vient qu'à l'entrée, et seulement si le temps est accéléré (fast). */
  function enter(S, game, cps, nextCp, s, now, fast) {
    const z = S.zone = zoneFor(cps, nextCp, s, game);
    if (!z || S.seen.has(z.k)) return;
    S.seen.add(z.k);
    if (fast && z.pause > 0) { S.holdUntil = Math.max(S.holdUntil, now + z.pause * 1000); S.tip = tipOf(z.kind); }
  }

  const inZone = (S) => !!S.zone && S.zone.k !== S.skip;
  /** Le temps est-il ramené à ×1 à l'instant t de la course ? */
  const slowed = (S, t) => inZone(S) || t < S.until;
  const why = (S, t) => (inZone(S) ? BY_ID[S.zone.kind].why : slowed(S, t) ? S.why : '');
  /** Secondes réelles qui restent à la pause (0 : pas de pause). */
  const holdLeft = (S, now) => Math.max(0, S.holdUntil - now) / 1000;

  /** Le joueur reprend sa vitesse : fin de la pause et du ralenti ; la ligne qu'il approche ne ralentit plus. */
  function resume(S) {
    S.until = 0; S.holdUntil = 0;
    if (S.zone) S.skip = S.zone.k;
  }

  /**
   * Réserves du coureur piloté (parts de 0 à 1 ; energy null sans alimentation) → cas qui viennent de passer sous leur seuil. Une alerte ne
   * revient qu'après une vraie recharge ; un coureur déjà bas quand on en prend la main n'en donne pas.
   */
  function low(S, id, wf, energy) {
    const v = { wbal: wf, energy }, out = [];
    if (S.memOf !== id) { S.memOf = id; S.mem = {}; }
    for (const k of Object.keys(LOW)) {
      if (!Number.isFinite(v[k])) continue;
      if (S.mem[k] === undefined) S.mem[k] = v[k] >= LOW[k].at;
      if (S.mem[k] && v[k] < LOW[k].at) { S.mem[k] = false; out.push(k); } else if (v[k] >= LOW[k].again) S.mem[k] = true;
    }
    return out;
  }

  /** Vitesse suivante (dir 1) ou précédente (dir −1) de la liste. */
  function nextSpeed(cur, dir) {
    return dir > 0 ? SPEEDS.find((x) => x > cur) || SPEEDS[SPEEDS.length - 1] : SPEEDS.slice().reverse().find((x) => x < cur) || SPEEDS[0];
  }

  PYR.slowdown = { SPEEDS, ACTS, CASES, NEAR, defaults, upgrade, enabled, setting, caseOf, eventSpec, zoneFor, create, fire, enter, slowed, why, holdLeft, resume, low, nextSpeed };
})(globalThis.PYR = globalThis.PYR || {});
