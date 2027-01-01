/* author : Hugo Joudrier-Faure */
/* Wattlas — ce que disent les deux voix de l'entraînement (le directeur sportif et l'équipière) pendant une séance : choisit le moment et le sujet, la vue 3D
 * choisit la phrase et la joue (VirtualRide3DRealiste/monde/commentaires/entrainement.md ; clés « seance.… » de js/commentary-lines.js).
 *   create({ goal, total })       goal : l'objectif de la séance (seance.js) ; total : sa durée (s)
 *   step(v, events, now, report)  une seconde de séance : v = director.view(), events = ses événements, now = l'heure réelle (s), report() = le bilan
 *   nudge(d, now)                 l'intensité vient d'être changée
 *   end(now)                      la séance s'arrête avant la fin
 *   cue(now)                      ce qu'il y a à dire : { n (numéro), keys (clés dites à la suite ; une liste : l'une d'elles), prio, a (âge, s) } ; n = 0 au début
 * prio : 60 et plus coupe la parole. Module sans DOM (tests/coach-voix.test.js). */
(function (PYR) {
  'use strict';

  const QUIET = 20;                 // s entre deux phrases, sauf pour ce qui ne peut pas attendre
  const OFF = 0.07, OFF_T = 10;     // écart à la cible (part) et durée (s) avant une remarque
  const REMARK = 60;                // s entre deux remarques sur l'allure
  const TIMES = [600, 300, 180, 120, 60];
  const mean = (x) => (x.a + x.b) / 2;
  const isWork = (x) => !x.free && mean(x) >= 0.76;
  const zone = (p) => (p < 0.76 ? 'endurance' : p < 0.91 ? 'tempo' : p < 1.06 ? 'seuil' : p < 1.21 ? 'pma' : p < 1.51 ? 'anaerobie' : 'sprint');

  function create(o) {
    const S = { n: 0, cue: null, at: -1e9, real: -1e9, i: -1, last: null, off: 0, side: 0, offAt: -1e9, was: false, back: 0, good: 0, praised: -1e9, run: 0, miss: 0, drink: 0, eat: 0, half: false, quart: false, bias: 0, biasAt: 0, tip: 0, chatAt: 0 };
    // l'effort libre d'un test se donne à fond, sans cible
    const allOut = (x) => x.free && o.goal === 'test' && x.s >= 120, hard = (x) => isWork(x) || allOut(x), level = (x) => (allOut(x) ? 1 : mean(x));
    let best = null;
    const say = (prio, ...keys) => { if (!best || prio > best.prio) best = { prio, keys: keys.filter(Boolean) }; };

    /** Ce que l'on dit de l'effort qui vient de finir ; null : rien (un effort très court sur trois seulement). */
    function verdict(r, x) {
      if (!r || !r.work) return null;
      const run = S.run, miss = S.miss;
      if (r.ok) { S.run++; S.miss = 0; } else { S.miss++; S.run = 0; }
      if (x.s < 60 && x.rep < x.reps && (r.ok ? x.rep % 3 : S.miss % 2)) return null;
      if (!r.ok) return miss ? 'manque.serie' : 'manque';
      if (miss) return 'rebond';
      return run >= 2 && (run + 1) % 3 === 0 ? 'reussi.serie' : r.ratio < 0.97 ? 'reussi.juste' : 'reussi';
    }

    function open(v, done, was) {
      const x = v.step, p = mean(x);
      S.off = S.back = S.good = 0; S.was = false; S.chatAt = v.clock;
      if (v.ep === 'retour') return say(66, done, 'retour');
      if (v.ep === 'recup' || (x.part === 'off' && !isWork(x))) return !done && !hard(was) ? undefined : say(done ? 65 : 30, done, x.s >= 20 ? (x.s >= 240 ? 'recup.longue' : 'recup.debut') : null);
      if (x.free) return say(64, done, allOut(x) ? 'episode.test' : 'episode.libre');
      if (!isWork(x)) return v.ep === 'depart' ? undefined : say(40, done, ['episode.peloton', 'effort.endurance']);
      const rep = x.reps > 1 && x.part === 'on' ? (x.rep === x.reps ? 'rep.derniere' : x.rep === x.reps - 1 && x.reps > 2 ? 'rep.avant-derniere' : x.rep === 1 ? 'rep.premiere' : x.rep <= 10 ? 'rep.' + x.rep : null) : null;
      // un effort très court : une seule phrase, et pas à chaque fois
      if (x.s < 45) { if (rep === 'rep.derniere' || rep === 'rep.premiere' || x.rep % 2 || x.reps < 4) say(62, rep === 'rep.derniere' ? rep : ['effort.' + zone(p), 'episode.' + v.ep]); return undefined; }
      return say(64, rep, ['effort.' + zone(p), 'episode.' + v.ep]);
    }

    function pace(v) {
      const x = v.step, lat = v.clock - x.t, p = mean(x);
      if (v.free || p < 0.6 || lat < 15 || v.left < 15) return;
      const d = v.pace - 1, side = d > OFF ? 1 : d < -OFF ? -1 : 0;
      S.off = side && side === S.side ? S.off + 1 : side ? 1 : 0; S.side = side;
      S.good = Math.abs(d) <= 0.05 ? S.good + 1 : 0;
      if (S.off >= OFF_T && v.clock - S.offAt > REMARK) { S.offAt = v.clock; S.was = true; say(48, side > 0 ? 'allure.haute' : lat > 0.5 * x.s && p >= 0.88 ? 'dur' : 'allure.basse'); } else if (S.was && S.good >= 8) { S.was = false; say(44, 'allure.retrouvee'); } else if (S.good >= 45 && x.s >= 180 && v.clock - S.praised > 300) { S.praised = v.clock; say(35, 'allure.juste'); }
    }

    function steady(v) {
      const x = v.step, lat = v.clock - x.t, work = hard(x), p = level(x);
      if (v.ep === 'depart') { if (lat === 45 && x.s >= 120) say(40, 'echauffement'); if (x.s >= 180 && v.left === 25) say(50, 'echauffement.fin'); }
      if (x.cad && lat === 22 && x.s >= 60) { if (x.cad < 70) say(42, 'conseil.force'); else if (x.cad >= 100) say(42, 'conseil.velocite'); }
      if (work) {
        // le temps qui reste, compté de plus en plus court
        if (TIMES.includes(v.left) && v.left <= 0.75 * x.s) say(52, 'reste.' + v.left);
        else if ((v.left === 30 && x.s >= 120) || (v.left === 45 && x.s >= 75 && x.s < 120)) say(53, 'reste.' + v.left);
        else if (v.left === 20 && x.s >= 40 && x.s < 75) say(61, 'reste.20');
        else if (v.left === 10 && x.s >= 75) say(61, ['reste.10', 'fin.effort']);
        if (x.s >= 150 && lat === Math.round(x.s / 2)) say(51, x.s >= 300 && p >= 1 ? 'milieu.dur' : 'milieu');
      } else if (v.next && hard(v.next) && v.left === 15 && x.s >= 40) {
        const n = v.next;
        say(55, n.part === 'on' && n.reps > 1 && n.rep === n.reps ? 'prepare.dernier' : n.s >= 480 ? 'prepare.long' : n.s <= 60 ? 'prepare.court' : 'prepare');
      }
      if (x.part === 'off' && !work && x.s >= 60 && lat === Math.round(x.s / 2)) {
        const left = x.reps - x.rep;
        say(36, x.reps >= 4 && x.rep === Math.ceil(x.reps / 2) ? 'rep.moitie' : left >= 2 && left <= 6 && x.rep % 2 === 0 ? 'rep.reste.' + left : 'recup.milieu');
      }
      if (!work && v.total >= 1200) {
        if (!S.half && v.clock >= v.total / 2) { S.half = true; say(37, 'moitie'); } else if (!S.quart && v.clock >= 0.75 * v.total) { S.quart = true; say(37, 'dernier-quart'); }
      }
      // à boire toutes les douze minutes, à manger toutes les quarante-cinq après la première heure
      if (!work && v.clock - S.eat > 2700 && v.clock > 3300 && v.left > 60 && v.total - v.clock > 900) { S.eat = v.clock; say(38, 'conseil.manger'); } else if (!work && v.clock - S.drink > 720 && v.left > 30) { S.drink = v.clock; say(34, 'conseil.boire'); }
      // un long bloc : une présence de temps en temps
      if ((work || !x.free) && v.left > 60 && lat > 60 && v.clock - S.chatAt > (work ? 200 : 260)) { S.chatAt = v.clock; say(28, ['effort.' + zone(p), 'conseil.position', 'effort.' + zone(p), 'conseil.respiration'][S.tip++ % 4]); }
    }

    function step(v, events, now, report) {
      best = null;
      const was = S.last, x = v.step, type = (t) => events.some((e) => e.type === t);
      if (v.done) {
        if (type('fin') && report) {
          const r = report(); verdict(r.results[r.results.length - 1], x);
          say(95, 'fin', o.goal === 'test' ? 'fin.test' : !r.work ? null : r.ok === r.work ? 'fin.parfaite' : r.score >= 0.9 ? 'fin.solide' : 'fin.dure');
        }
      } else if (type('pause')) say(75, 'pause');
      else if (type('resume')) say(75, 'reprise');
      else if (!v.paused) {
        if (v.i !== S.i) {
          const r = was && report ? report().results : []; const d = was ? verdict(r[r.length - 1], was) : null;
          if (S.i < 0) { S.chatAt = v.clock; say(80, 'debut', o.goal ? 'debut.' + o.goal : null); } else open(v, d, was);
          S.i = v.i;
        } else { pace(v); steady(v); }
      }
      if (S.bias && now - S.biasAt > 2) { say(63, S.bias > 0 ? 'intensite.monte' : 'intensite.baisse'); S.bias = 0; }
      S.last = x;
      // trop tôt après la précédente : on se tait (les deux horloges comptent, la course peut être accélérée)
      if (best && (best.prio >= 60 ? now - S.real > 3 : v.clock - S.at >= (best.prio >= 50 ? 9 : QUIET) && now - S.real >= (best.prio >= 50 ? 7 : 15))) {
        S.n++; S.cue = { n: S.n, keys: best.keys.map((k) => (Array.isArray(k) ? k.map((q) => 'seance.' + q) : 'seance.' + k)), prio: best.prio }; S.at = v.clock; S.real = now;
        return S.cue;
      }
      return null;
    }

    return {
      step, state: S,
      /** La séance s'arrête avant la fin. */
      end: (now) => { S.n++; S.cue = { n: S.n, keys: ['seance.fin.interrompue'], prio: 95 }; S.real = now; },
      nudge: (d, now) => { S.bias += d; S.biasAt = now; },
      cue: (now) => (S.cue ? Object.assign({ a: Math.max(0, Math.round((now - S.real) * 10) / 10) }, S.cue) : { n: 0, keys: [], prio: 0, a: 0 }),
    };
  }

  PYR.coachVoix = { create };
})(globalThis.PYR = globalThis.PYR || {});
