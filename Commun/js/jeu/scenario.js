/* author : Hugo Joudrier-Faure */
/* Wattlas — le scénario : une séance d'entraînement devient une course. À partir des blocs et d'une graine, write() choisit un épisode pour chaque étape (suivre
 * une attaque, tenir l'écart, monter au train, prendre son relais, passer un mur, sprinter, finir un col dans la foule…), puis dessine le parcours qui va avec :
 * la pente monte où l'effort monte, et la longueur de chaque morceau est celle que ce coureur parcourt en tenant la cible (une seconde de séance, une seconde
 * de route). La même séance et la même graine donnent toujours la même course.
 *
 * direct() mène ensuite la course, une seconde à la fois : l'étape en cours et sa cible, la place de chaque adversaire autour du joueur, l'écart, qui se creuse ou
 * se referme selon les watts réellement produits, et le verdict de l'épisode. Le temps de la séance fait foi : si le joueur ne tient pas exactement la cible,
 * `gain` corrige sa vitesse de quelques pour cent (sim.js) pour que la pente annoncée arrive bien avec le bloc.
 * Module sans DOM (tests/scenario.test.js). */
(function (PYR) {
  'use strict';

  const Se = PYR.seance, U = PYR.util;
  const G = 9.81, RHO = 1.2, ETA = 0.97, STEP = 10;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  /**
   * Épisodes : t (titre), say (consigne, {a} : un adversaire, {b} : un autre), grade [de, à] (pente), draft (abri moyen du joueur), lacets (route de col).
   * ok, ko : ce qu'on annonce à la fin selon ce que le joueur a tenu.
   */
  const EPS = {
    depart: { t: trad('Départ fictif'), say: trad('Le peloton se met en route. Échauffe-toi bien à l\'abri.'), grade: [0, 0.008], draft: 0.5 },
    peloton: { t: trad('Dans le peloton'), say: trad('Rien ne sert de forcer : reste dans les roues.'), grade: [-0.012, 0.016], draft: 0.5 },
    recup: { t: trad('On souffle'), say: trad('Ça se relève. Récupère dans les roues.'), grade: [-0.022, -0.002], draft: 0.68, ok: '', ko: '' },
    relais: { t: trad('Prends ton relais'), say: trad('Avec {a} et {b}, l\'échappée tourne. Régulier, sans à-coups.'), grade: [0, 0.01], draft: 0.93, ok: trad('Beau relais : l\'écart augmente.'), ko: trad('L\'échappée te trouve un peu juste.') },
    ecart: { t: trad('Tiens l\'écart'), say: trad('Le peloton s\'organise derrière. Tant que tu tiens la cible, il ne revient pas.'), grade: [0.002, 0.022], draft: 0.66, gap: 'behind', ok: trad('Le peloton renonce.'), ko: trad('Le peloton a repris du terrain.') },
    train: { t: trad('Montée au train'), say: trad('{a} imprime le rythme. Garde la roue : derrière, ça lâche un par un.'), grade: [0.05, 0.075], draft: 0.62, lacets: true, gap: 'ahead', ok: trad('Tu es resté dans le bon groupe.'), ko: trad('Tu as perdu le contact par moments.') },
    attaque: { t: trad('Suis l\'attaque'), say: trad('{a} est sorti ! Prends la roue et ne la lâche pas.'), grade: [0.045, 0.07], draft: 0.77, gap: 'ahead', ok: trad('Tu as répondu à {a}.'), ko: trad('{a} t\'a pris quelques longueurs.') },
    trou: { t: trad('Bouche le trou'), say: trad('Un groupe est parti avec {a}. Reviens dessus avant la fin du bloc.'), grade: [0, 0.018], draft: 1, gap: 'ahead', ok: trad('Jonction faite.'), ko: trad('Il manquait quelques mètres.') },
    mur: { t: trad('Le mur'), say: trad('Court et raide. Reste au contact de {a} jusqu\'en haut.'), grade: [0.085, 0.115], draft: 0.8, gap: 'ahead', ok: trad('Le mur est avalé.'), ko: trad('Le mur t\'a coûté quelques mètres.') },
    contre: { t: trad('À toi d\'attaquer'), say: trad('Personne ne réagit : pars maintenant, et creuse.'), grade: [0.015, 0.04], draft: 1, gap: 'behind', ok: trad('Tu as fait le trou !'), ko: trad('Ils sont revenus dans ta roue.') },
    sprint: { t: 'Sprint', say: trad('La pancarte approche. Lance-toi, à fond jusqu\'à la ligne !'), grade: [0, 0.004], draft: 0.78, gap: 'ahead', ok: trad('Tu passes en tête à la pancarte !'), ko: trad('{a} te devance à la pancarte.') },
    sommet: { t: trad('Arrivée au sommet'), say: trad('Les derniers lacets, la foule, et {a} qui accélère. Tiens jusqu\'à la banderole !'), grade: [0.06, 0.088], draft: 0.7, lacets: true, gap: 'ahead', ok: trad('Tu gagnes au sommet !'), ko: trad('{a} s\'impose au sommet, tu termines tout près.') },
    libre: { t: trad('À toi de jouer'), say: trad('Pas de cible : roule à la sensation, le plus régulier possible.'), grade: [0.008, 0.02], draft: 0.6 },
    retour: { t: trad('Retour au calme'), say: trad('C\'est fait. Tourne les jambes, les autres te félicitent.'), grade: [-0.02, 0.002], draft: 0.68, ok: '', ko: '' },
  };

  /* ---------- écriture : quel épisode pour quelle étape ---------- */

  function choose(list, rnd, goal) {
    const mean = (x) => (x.a + x.b) / 2, out = [];
    // le sommet de la course : le dernier vrai effort d'au moins trois minutes (une séance de fond n'en a pas)
    let top = -1;
    list.forEach((x, i) => { if (x.s >= 180 && (x.free || mean(x) >= 0.85)) top = i; });
    const flip = {};
    /** Deux idées pour le même effort : on alterne d'un bloc (ou d'une répétition courte) à l'autre, en partant d'un tirage. */
    const turn = (key, a, b) => { if (flip[key] === undefined) flip[key] = rnd() < 0.5 ? 0 : 1; return flip[key]++ % 2 ? a : b; };
    list.forEach((x, i) => {
      const p = mean(x), last = i === list.length - 1;
      let id;
      if (x.free) id = 'libre';
      else if (i === top) id = 'sommet';
      else if (x.k === 'cool' || (last && p < 0.66)) id = 'retour';
      else if (x.k === 'warm' || (i === 0 && p < 0.76)) id = 'depart';
      else if ((p < 0.6 && x.part !== 'on') || (x.part === 'off' && p < 0.7)) id = 'recup';
      else if (p < 0.76) id = 'peloton';
      else if (x.part === 'off' || (x.cad && x.cad < 70 && p < 1.06) || (goal === 'col' && p > 0.85 && p < 1.06)) id = 'train';    // force à petite cadence, séance de col : ça monte
      else if (p < 0.88) id = turn('t' + x.block, 'relais', 'ecart');
      else if (p <= 1.055) id = x.s < 240 ? 'relais' : turn('s', 'ecart', 'train');
      else if (p <= 1.27) id = x.s >= 150 ? turn('v' + x.block, 'attaque', 'trou') : x.s >= 45 ? turn('w' + x.block, 'mur', 'attaque') : 'attaque';
      else if (x.s > 20 && p < 1.7) id = turn('a' + x.block, 'contre', 'mur');
      else id = x.s <= 20 && p < 1.7 ? 'attaque' : 'sprint';
      // au milieu d'une répétition à bascules (dessus, dessous), on reste dans la même histoire
      if (x.part === 'on' && p < 1.12 && list[i + 1] && mean(list[i + 1]) >= 0.8 && id !== 'sommet') id = 'relais';
      out.push(id);
    });
    return out;
  }

  /* ---------- parcours ---------- */

  /** Pente (part) où cette puissance donne au moins v m/s : un petit gabarit ou un petit seuil ne se retrouve pas à 7 km/h dans un col. */
  const steepest = (P, m, v) => ETA * P / (m * G * v) - 0.005;

  /**
   * Écrit la course. o : { ftp (W), mass (kg, coureur et vélo), cda, crr, seed }.
   * Renvoie { seance, seed, list (étapes, avec ep, s0, s1), sched (distance prévue à chaque seconde, m), length, points [[lat, lng, altitude]], checkpoints, total }.
   */
  function write(seance, o) {
    const seed = (Number(o && o.seed) >>> 0) || 1, rnd = U.mulberry32(seed), ftp = o.ftp > 0 ? o.ftp : 200, m = o.mass > 0 ? o.mass : 82, cda = o.cda > 0 ? o.cda : 0.34, crr = o.crr > 0 ? o.crr : 0.0045;
    const list = Se.steps(seance), eps = choose(list, rnd, seance.goal), total = list.reduce((t, x) => t + x.s, 0);
    const sched = new Float32Array(total + 1), alt = [300 + Math.round(rnd() * 500)], heads = [0];
    let s = 0, v = 0.5, g = 0, ds = 0, y = alt[0], from = 0;
    // le tracé : un cap général qui se promène, des courbes larges ; des lacets quand un col est assez long
    const T = { axis: 0, aim: 0, turn: 0, left: 0, side: rnd() < 0.5 ? 1 : -1, hairpin: false };
    let head = 0;
    const bend = (lacets, room) => {
      if (T.left > 0) { T.left -= STEP; head += T.turn; return; }
      if (lacets && room > 420) {
        if (!T.hairpin) { T.side = -T.side; T.turn = (T.axis + T.side * 78 - head) / 15; T.left = 150; T.hairpin = true; }     // épingle, sur 150 m
        else { const len = 260 + rnd() * 260; T.turn = (rnd() - 0.5) * 14 / (len / STEP); T.left = len; T.hairpin = false; }
      } else {
        T.hairpin = false; T.axis = clamp(T.axis + (rnd() - 0.5) * 30, -50, 50);
        const len = 180 + rnd() * 380, to = T.axis + (rnd() - 0.5) * 70;
        T.turn = clamp((to - head) / (len / STEP), -2.6, 2.6); T.left = len;                                                     // rayon de 220 m au moins
      }
      T.left -= STEP; head += T.turn;
    };
    list.forEach((x, i) => {
      const id = eps[i], E = EPS[id], P0 = Se.powerIn(x, x.t + x.s / 2) * ftp;
      let lo = E.grade[0] + (E.grade[1] - E.grade[0]) * rnd(), hi = lo;
      const wave = rnd() * 6.28, amp = (E.grade[1] - E.grade[0]) * 0.35, cap = steepest(P0, m, id === 'mur' ? 2.6 : 3.3);
      if (E.grade[0] < 0 && x.s > 420) hi = lo = 0.002;                                 // longue étape facile : ça ondule, ça ne descend pas sans fin
      x.ep = id; x.s0 = s; x.grade = 0;
      const a0 = y, sa = s;
      for (let j = 0; j < x.s; j++) {
        const P = Se.powerIn(x, x.t + j) * ftp, room = (x.s - j) * v;
        let want = lo + amp * Math.sin(s / (E.lacets ? 260 : 420) * 3.1 + wave);
        if (want > 0.02) want = Math.min(want, Math.max(0.012, cap));
        g += clamp(want - g, -0.0035, 0.0035);                                          // la pente change en quelques secondes, sans marche
        const F = ETA * P / Math.max(v, 2) - 0.5 * RHO * cda * E.draft * v * v - m * G * (g + crr);
        v = clamp(v + F / (m * 1.02), 1.2, 17);
        s += v; y += g * v; ds += v;
        while (ds >= STEP) { ds -= STEP; bend(E.lacets, room); heads.push(head); alt.push(y - g * ds); }
        sched[++from] = s;
      }
      x.s1 = s; x.grade = s > sa ? (y - a0) / (s - sa) : 0;
    });
    // quelques dizaines de mètres après la dernière seconde : la séance se termine avant la ligne
    const run = 70; for (let k = 0; k < Math.ceil((run + ds) / STEP); k++) { bend(false, 0); heads.push(head); y += 0.02; alt.push(y); }
    return { seance, seed, ftp, list, sched, total, length: s + run, points: draw(alt, heads, rnd), checkpoints: marks(list, sched) };
  }

  /** Le tracé en coordonnées : quelque part dans les Alpes, le Jura ou le Massif central. */
  function draw(alt, heads, rnd) {
    const homes = [[45.06, 6.42], [46.4, 5.9], [45.1, 2.8], [44.2, 5.3], [42.9, 0.1]], o = homes[Math.floor(rnd() * homes.length)], north = rnd() * 360, D = Math.PI / 180;
    const kz = 6371000 * D, kx = kz * Math.cos(o[0] * D), pts = [];
    let x = 0, z = 0;
    for (let i = 0; i < alt.length; i++) {
      if (i) { const h = (north + heads[i]) * D; x += Math.sin(h) * STEP; z += Math.cos(h) * STEP; }
      pts.push([o[0] + z / kz, o[1] + x / kx, alt[i]]);
    }
    return pts;
  }

  /** Sprints et sommets annoncés sur la route : la pancarte des sprints (trois au plus), le grand col de la séance (c'est lui qui a la foule), les côtes. */
  function marks(list) {
    const out = [], km = (s) => Math.round(s) / 1000;
    const sp = list.filter((x) => x.ep === 'sprint'), keep = sp.length <= 3 ? sp : [sp[0], sp[Math.floor(sp.length / 2)], sp[sp.length - 1]];
    for (const x of keep) { x.mark = true; out.push({ id: 'sc-s' + x.t, type: 'sprint', km: km(x.s1) }); }
    for (const x of list) {
      if (x.ep !== 'sommet' && !(x.ep === 'train' && x.s >= 480)) continue;
      // le pied : le début de la montée d'un seul tenant qui finit là
      let i = list.indexOf(x), foot = x; while (i > 0 && EPS[list[i - 1].ep].grade[0] >= 0.04) foot = list[--i];
      out.push({ id: 'sc-k' + x.t, type: 'kom', km: km(x.s1), startKm: km(foot.s0), cat: x.ep === 'sommet' ? 'hc' : x.s1 - foot.s0 > 4000 ? '2' : '3' });
    }
    return out.sort((a, b) => a.km - b.km);
  }

  /** Le récit, une ligne par bloc de la séance : [{ t, s, eps, title, n }] (n : nombre de répétitions). */
  function story(sc) {
    const out = [];
    for (const x of sc.list) {
      const p = out[out.length - 1];
      if (p && p.block === x.block) { p.s += x.s; p.n = Math.max(p.n, x.reps); if (x.ep !== 'recup' && !p.eps.includes(x.ep)) p.eps.push(x.ep); } else out.push({ t: x.t, s: x.s, eps: [x.ep], n: x.reps || 1, block: x.block });
    }
    for (const p of out) p.title = p.eps.slice(0, 2).map((e, i) => (i ? EPS[e].t.charAt(0).toLowerCase() + EPS[e].t.slice(1) : EPS[e].t)).join(', ');
    return out;
  }

  /* ---------- mise en scène ---------- */

  const LANES = [-1.5, 0.1, 1.5, -0.7, 0.8];
  const GRACE = 6;                                       // s : le temps de se mettre à la cible avant d'être jugé

  /**
   * Mène la course. bots : [{ id, name }] ; bias : intensité choisie (1 = la séance telle quelle).
   * tick({ s, v, P, y }) une fois par seconde, avant le pas de course ; renvoie { gain, bots: [{ s, v, y, P }] } et met à jour l'état lisible (view()).
   */
  function direct(sc, bots, opts) {
    const n = bots.length, R = Math.min(5, n), rnd = U.mulberry32((sc.seed ^ 0x51ed270b) >>> 0);
    const S = { clock: 0, i: -1, bias: opts && opts.bias > 0 ? opts.bias : 1, paused: false, idle: 0, done: false, gain: 1, lost: 0, gap: 0, last: [], lead: 0, msg: null, results: [], sum: 0, sumT: 0, hit: 0, pace: 0, n4: 0, n4c: 0, p30: [] };
    const st = bots.map((b, i) => ({ ds: -3 - i * 1.2, v: 0, y: LANES[i % 5], s: 0, on: false }));
    const cur = () => sc.list[S.i] || sc.list[0];
    const name = (k) => (bots[(S.lead + k) % Math.max(1, R)] || { name: trad('le peloton') }).name;
    const fill = (txt) => String(txt || '').replace('{a}', name(0)).replace('{b}', name(1));
    const events = [];

    function open(i) {
      const p = S.i >= 0 ? cur() : null;
      if (p) close(p);
      S.i = i;
      const x = cur(), E = EPS[x.ep];
      if (R > 1 && x.ep !== 'recup') S.lead = (S.lead + 1 + Math.floor(rnd() * (R - 1))) % R;
      S.lost = 0; S.gap = 0; S.sum = 0; S.sumT = 0; S.inT = 0; S.t0 = S.clock;
      S.say = x.txt && x.rep <= 1 ? x.txt : fill(E.say);
      events.push({ type: 'episode', ep: x.ep, title: E.t, say: S.say });
    }
    function close(x) {
      const E = EPS[x.ep], r = S.sumT > 0 ? S.sum / S.sumT : 0, ok = r >= 0.95;
      const rec = { i: S.i, ep: x.ep, title: E.t, ratio: r, ok, work: !x.free && (x.a + x.b) / 2 >= 0.76, inZone: S.sumT > 0 ? S.inT / S.sumT : 0 };
      S.results.push(rec);
      const txt = fill(ok ? E.ok : E.ko);
      if (txt && rec.work && S.sumT > 0) events.push({ type: 'verdict', ok, ep: x.ep, txt });
    }

    /** Écart voulu (m, > 0 devant le joueur) et voie de l'adversaire k dans l'épisode. */
    function place(k, x, f, me) {
      const rival = k < R, o = (k - S.lead + R) % Math.max(1, R), j = rival ? o : k, row = Math.floor(j / 3), lane = LANES[(j * 2 + row) % 5];
      const pack = (ahead) => ({ d: (ahead - row) * 2.7 - (j % 3) * 0.55, y: lane, v: 3.2 });
      const wait = (d) => ({ d: d - (k - R) / 3 * 2.4, y: lane, v: 2.6 });
      const tail = (i) => ({ d: -2.6 * i, y: me.y, v: 2.6 });
      const L = S.lost;
      switch (x.ep) {
        case 'depart': case 'peloton': case 'recup': case 'libre': case 'retour': return pack(x.ep === 'libre' ? 1 : 2);
        case 'relais': {
          if (!rival) return wait(-S.gapB);
          const turn = Math.floor((S.clock - S.t0) / 25) % (R + 1), pos = (o + turn) % (R + 1);             // la file tourne ; le joueur y a sa place
          const mine = (R + turn) % (R + 1), front = x.part === 'on' ? 0 : mine;
          const q = x.part === 'on' ? o + 1 : pos; return { d: (front - q) * 2.6, y: me.y + (q === R ? 0.8 : 0), v: 1.6 };
        }
        case 'ecart': case 'contre': if (rival && x.ep === 'ecart' && o < 3) return o === 0 ? { d: 2.6, y: me.y, v: 2 } : tail(o); return rival && x.ep === 'ecart' ? wait(-S.gapB) : { d: -S.gapB - row * 2.4, y: lane, v: 3.4 };
        case 'train': case 'sommet': {
          const dropped = !rival && f > 0.12 + 0.6 * ((k - R + 1) / Math.max(1, n - R));                     // derrière, ça lâche un par un
          if (!rival) return dropped ? { d: -45 - (k - R) * 5, y: lane, v: 1.6 } : { d: -5 - (k - R) / 2 * 2.5, y: lane, v: 2.4 };
          if (x.ep === 'sommet' && f > 0.72) {
            const win = S.pace >= 0.97, last = f > 0.9;
            if (o === 0) return { d: last && win ? -4 : 7 + L, y: me.y + 0.9, v: 2.6 };
            return { d: -5 - o * 5 * (f - 0.72) / 0.28, y: lane, v: 1.8 };
          }
          return o < 2 ? { d: 2.6 * (2 - o) + L, y: me.y, v: 2.2 } : tail(o - 1);
        }
        case 'attaque': case 'mur': {
          const jump = x.ep === 'attaque' ? 15 * Math.max(0, 1 - f / 0.35) : 4 * Math.max(0, 1 - f / 0.6);
          if (rival && o < 2) return { d: 2.7 + o * 2.6 + jump + L, y: me.y + (jump > 3 ? 0.9 : 0), v: 4.5 };
          return { d: rival ? -4 - o * 2.4 : -14 - 45 * f - (k - R) / 3 * 2.4, y: lane, v: 2.4 };
        }
        case 'trou': return rival ? { d: S.gapA * (1 - f) + 3 + o * 2.4 + L, y: lane, v: 6 } : { d: -8 - 30 * f - (k - R) / 3 * 2.4, y: lane, v: 2.4 };
        case 'sprint': {
          const win = S.pace >= 0.93;
          if (rival && o < 3) return { d: (win ? 5 - 9 * f - o * 1.6 : 6 - o * 2) + L * 0.4, y: [1.1, -1.1, 0.2][o] + (Math.abs([1.1, -1.1, 0.2][o] - me.y) < 0.6 ? 0.9 : 0), v: 3.5 };
          return { d: -6 - row * 2.6, y: lane, v: 3 };
        }
        default: return pack(2);
      }
    }

    function tick(me) {
      if (S.i < 0) open(0);
      let x = cur();
      const free = x.free, target = free ? 0 : Se.powerIn(x, S.clock) * sc.ftp * S.bias;
      const P = Math.max(0, me.P || 0);
      S.last.push(P); if (S.last.length > 5) S.last.shift();
      const p5 = S.last.reduce((a, b) => a + b, 0) / S.last.length, lat = S.clock - x.t;
      // plus un watt depuis six secondes : la séance attend
      S.idle = P < 15 ? S.idle + 1 : 0;
      const was = S.paused; S.paused = !S.done && S.idle >= 6 && S.clock > 0;
      if (S.paused !== was) events.push({ type: S.paused ? 'pause' : 'resume' });
      S.target = target;
      S.pace = free ? 1 : target > 0 ? p5 / target : 0;
      if (!S.paused && !S.done) {
        S.p30.push(P); if (S.p30.length > 30) S.p30.shift();
        if (S.p30.length === 30) { S.n4 += (S.p30.reduce((a, b) => a + b, 0) / 30) ** 4; S.n4c++; }
        if (lat >= Math.min(GRACE, x.s / 3) && !free) { S.sum += Math.min(1.25, P / target); S.sumT++; if (Math.abs(p5 / target - 1) <= 0.07) S.inT++; }
      }
      // l'écart : la différence de vitesse que donneraient les watts réels à la place de la cible
      const E = EPS[x.ep], r = clamp(S.pace, 0.5, 1.25) - 1, dead = Math.abs(r) < 0.03 ? 0 : r - Math.sign(r) * 0.03, dv = me.v * dead * (x.grade > 0.03 ? 0.85 : 0.42);
      const f = clamp((lat + 1) / x.s, 0, 1);
      if (lat >= GRACE && !S.paused) S.lost = clamp(S.lost - dv - (S.lost > 0 && dead >= 0 ? 0.25 : 0), 0, 90);
      if (lat === 0) {
        S.gapA = clamp(x.s * 0.55, 25, 160);                                             // le groupe à reprendre
        S.gapB = x.ep === 'contre' ? 3 : Math.max(S.gapB || 0, x.ep === 'ecart' ? 60 : 90);
      } else if (!S.paused) S.gapB = clamp((S.gapB || 0) + (lat >= GRACE ? dv : 0) + (x.ep === 'contre' ? (dead >= 0 ? 0.9 : 0.3) : dead >= 0 ? 0.12 : 0), 6, 400);
      // vitesse corrigée pour rester dans le parcours prévu à cette seconde
      const e = sc.sched[Math.min(sc.total, S.clock)] - me.s, want = S.done ? 1 : clamp(1 + 0.05 * e / Math.max(3, me.v), 0.72, 1.4);
      S.gain += clamp(want - S.gain, -0.04, 0.04);

      // adversaires : chacun rejoint sa place avec de l'inertie, sans jamais passer à travers le joueur
      const out = [];
      for (let k = 0; k < n; k++) {
        const b = st[k], q = place(k, x, f, me);
        if (!b.on) { b.on = true; b.s = Number.isFinite(me.bots && me.bots[k]) ? me.bots[k] : me.s - 3 - k; b.v = 0; }
        const ds = b.s - me.s; let d = q.d;
        if (Math.abs(q.y - me.y) < 0.65 && Math.abs(d) < 2.3) d = d >= 0 ? 2.3 : -2.3;
        const rel = clamp((d - ds) * 0.22, -q.v, q.v) + (d - ds > 40 ? 1.2 : 0), aim = Math.max(S.paused && me.v < 1 ? 0 : 0.5, me.v + rel);
        b.v = Math.max(0, b.v + clamp(aim - b.v, -2.2, 1.8));
        b.y += clamp(q.y - b.y, -0.45, 0.45) * 0.6;
        // à la même hauteur et dans la même voie que le joueur : on se décale
        if (Math.abs(b.y - me.y) < 0.66 && Math.abs(ds) < 2.3) b.y = me.y + ((b.y >= me.y && me.y < 1.2) || me.y < -1.2 ? 0.75 : -0.75);
        b.y = clamp(b.y, -2, 2);
        b.s += b.v;
        out.push({ s: b.s, v: b.v, y: b.y, P: Math.max(0, (target || sc.ftp * 0.7) * clamp(1 + rel * 0.12, 0.3, 1.5)) });
      }
      S.ds = out.map((b) => b.s - me.s - me.v);

      if (!S.paused && !S.done) {
        S.clock++;
        if (S.clock >= sc.total) { S.done = true; close(x); events.push({ type: 'fin' }); }
        else { const j = Se.indexAt(sc.list, S.clock); if (j !== S.i) open(j); }
      }
      return { gain: S.gain, bots: out };
    }

    /** Ce que l'écran affiche. */
    function view() {
      const x = cur(), E = EPS[x.ep], left = Math.max(0, x.t + x.s - S.clock), nx = sc.list[S.i + 1] || null;
      let gap = null;
      const v = Math.max(3, S.v || 8);
      if (E.gap === 'behind' && S.gapB) gap = { who: trad('Avance'), m: S.gapB };
      else if (E.gap === 'ahead') { const m = x.ep === 'trou' ? S.gapA * (1 - clamp((S.clock - x.t) / x.s, 0, 1)) + S.lost : S.lost; gap = { who: x.ep === 'trou' ? trad('Retard') : trad('Roue'), m: Math.max(0, m) }; }
      if (gap) gap.s = gap.m / v;
      return { clock: S.clock, total: sc.total, i: S.i, step: x, ep: x.ep, title: E.t, say: S.say, left, target: S.target || Se.powerIn(x, S.clock) * sc.ftp * S.bias * (x.free ? 0 : 1), free: x.free, pace: S.pace, next: nx, paused: S.paused, done: S.done, gap, bias: S.bias, results: S.results };
    }
    /** Bilan : part du travail tenue, TSS réel, épisodes réussis. */
    function report() {
      const w = S.results.filter((r) => r.work), np = S.n4c ? (S.n4 / S.n4c) ** 0.25 : 0, x = np / sc.ftp;
      return { seconds: S.clock, total: sc.total, done: S.done, np, IF: x, tss: S.clock / 36 * x * x, work: w.length, ok: w.filter((r) => r.ok).length, score: w.length ? w.reduce((t, r) => t + Math.min(1, r.ratio), 0) / w.length : S.done ? 1 : 0, results: S.results };
    }
    return {
      tick, view, report, state: S,
      take: () => events.splice(0),
      setBias: (b) => { S.bias = clamp(Math.round(b * 100) / 100, 0.7, 1.2); return S.bias; },
      speed: (v) => { S.v = v; },
    };
  }

  /**
   * Branche la mise en scène sur une course (race.js) : les adversaires cessent de décider seuls et roulent où l'épisode les place ; le joueur garde ses watts.
   * Renvoie la fonction à appeler juste avant chaque pas de course, avec la puissance de la seconde écoulée.
   */
  function attach(race, me, dir) {
    const others = race.riders.filter((r) => r !== me);
    for (const r of others) { r.driven = true; r.order = { mode: 'scenario' }; if (r.lat) r.lat.manual = true; }
    me.staged = true;
    const start = others.map((r) => r.st.s);
    return (P) => {
      dir.speed(me.st.v);
      const o = dir.tick({ s: me.st.s, v: me.st.v, P, y: me.lat ? me.lat.y : 0, bots: start });
      me.gain = o.gain;
      others.forEach((r, k) => { const b = o.bots[k]; r.drive = b; if (r.lat) r.lat.y = b.y; });
    };
  }

  PYR.scenario = { EPISODES: EPS, write, story, direct, attach };
})(globalThis.PYR = globalThis.PYR || {});
