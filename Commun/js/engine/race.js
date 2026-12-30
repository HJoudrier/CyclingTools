/* author : Hugo Joudrier-Faure */
/* PaceYourRide — course à plusieurs : le joueur, des coureurs virtuels et, en direct, les autres
 * joueurs (positions reçues du réseau). Chaque seconde, pour chaque coureur simulé ici :
 *   1. aspiration, d'après les positions de tous au début de la seconde (avec la règle `peloton` : en deux dimensions,
 *      puis placement latéral de chacun pour la seconde à venir, cf. peloton.js) ;
 *   2. incidents éventuels (crevaison, chute) ;
 *   3. capacité du moment (fringale, déshydratation, blessure ; avec le modèle physiologique, la signature effective de metabo.js :
 *      glycogène, fatigue des fibres, chaleur, eau, altitude, commande centrale) ;
 *   4. tactique → consigne de puissance ;
 *   5. pas de simulation (W′, courbe record, mécanique ; en peloton, sans traverser le coureur devant dans sa voie), énergie et statistiques ;
 *   6. passages aux sprints, aux sommets et à l'arrivée (temps interpolé dans la seconde). */
(function (PYR) {
  'use strict';

  const Steer = PYR.steer, Hd = PYR.handling;
  const Sim = PYR.sim, Feed = PYR.feed, Dr = PYR.draft, Pel = PYR.peloton, Pos = PYR.posture, Tac = PYR.tactics, Strat = PYR.strategy, Fu = PYR.fuel, Ph = PYR.physio, Cl = PYR.classif;

  // peloton : positions latérales et aspiration en deux dimensions (peloton.js) ; sans elle, tout le monde roule dans l'axe (une file)
  const RULES = { arcade: false, events: false, form: false, fuel: false, physio: false, pullSec: 30, sprints: 0, kom: false, draft: true, peloton: false, strategy: false, grip: false, posture: false };
  // modèle physiologique : la courbe record ne limite que les efforts de 20 min au plus, la durabilité vient de la couche lente
  const PHYSIO_REC_MAX = 1200;
  const PUNCTURE_KM = 250;  // une crevaison tous les 250 km en moyenne (asphalte, pneus route) ; revêtement et pneus la modulent
  const CORNER_ERR = 0.0015; // physique des virages : part des virages serrés abordés trop vite par un coureur virtuel (sec, seul), avant facteurs de risque
  const CRASH_KM = 600;     // une chute tous les 600 km en moyenne, avant facteurs de risque
  // 179 coureurs virtuels au plus : avec le joueur, un peloton de 180 (vingt équipes de neuf)
  const BOT_NAMES = [
    'Léa', 'Hugo', 'Inès', 'Tom', 'Jade', 'Noé', 'Lina',
    'Louis', 'Emma', 'Jules', 'Chloé', 'Adam', 'Manon', 'Gabriel', 'Camille', 'Raphaël', 'Zoé', 'Arthur', 'Sarah',
    'Lucas', 'Alice', 'Nathan', 'Clara', 'Théo', 'Anna', 'Maxime', 'Julie', 'Antoine', 'Elsa', 'Paul', 'Margaux',
    'Victor', 'Eva', 'Enzo', 'Louise', 'Baptiste', 'Romane', 'Axel', 'Maëlle', 'Clément', 'Océane', 'Mathis', 'Lola',
    'Quentin', 'Nina', 'Simon', 'Léna', 'Romain', 'Axelle', 'Samuel', 'Agathe', 'Yanis', 'Mila', 'Ethan', 'Salomé',
    'Valentin', 'Anaïs', 'Étienne', 'Pauline', 'Martin', 'Juliette', 'Kevin', 'Lou', 'Bastien', 'Mélanie', 'Florian', 'Capucine',
    'Dylan', 'Rose', 'Alexis', 'Éloïse', 'Thomas', 'Charlotte', 'Matteo', 'Apolline', 'Pierre', 'Maya', 'Benoît', 'Iris',
    'Sacha', 'Cécile', 'Damien', 'Noémie', 'Gaspard', 'Ambre', 'Léon', 'Violette', 'Marius', 'Sofia',
    'Hélène', 'Bruno', 'Justine', 'Cyril', 'Solène', 'David', 'Élodie', 'Denis', 'Fanny', 'Émile', 'Gaëlle', 'Félix',
    'Hortense', 'Franck', 'Ingrid', 'Gaël', 'Jeanne', 'Georges', 'Karine', 'Gilles', 'Laura', 'Guillaume', 'Lucie', 'Henri',
    'Marion', 'Hervé', 'Morgane', 'Ivan', 'Nadia', 'Jérôme', 'Odile', 'Joël', 'Ophélie', 'Jonas', 'Perrine', 'Julien',
    'Rachel', 'Karim', 'Sabrina', 'Laurent', 'Sandra', 'Loïc', 'Sonia', 'Ludovic', 'Stella', 'Malo', 'Suzanne', 'Marc',
    'Sylvie', 'Mehdi', 'Tess', 'Michel', 'Thaïs', 'Milan', 'Valérie', 'Nicolas', 'Vanessa', 'Olivier', 'Victoire', 'Oscar',
    'Yasmine', 'Pascal', 'Adèle', 'Patrick', 'Alix', 'Philippe', 'Barbara', 'Rémi', 'Béatrice', 'Renaud', 'Carla', 'Robin',
    'Céline', 'Sébastien', 'Claire', 'Serge', 'Coralie', 'Stéphane', 'Daphné', 'Tanguy', 'Diane', 'Tristan', 'Elsa-Marie', 'Ulysse',
    'Estelle', 'Vincent', 'Fatou', 'William', 'Flora', 'Yann',
  ];
  const MAX_BOTS = BOT_NAMES.length;
  const BOT_LEVELS = { weaker: 0.9, equal: 1, stronger: 1.07 };
  const SOLO = { R: 0, k: 1, role: 'solo', gapAhead: Infinity, gapBehind: Infinity, wheel: null, chain: 0, group: 0, groupSize: 1, rank: 0 };

  /**
   * n couleurs distinctes : les couleurs de base d'abord, puis des teintes réparties (angle d'or) qui évitent
   * l'orange du joueur.
   */
  function palette(base, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      if (i < base.length) { out.push(base[i]); continue; }
      let hue = ((i - base.length) * 137.508 + 200) % 360;
      if (hue > 5 && hue < 40) hue += 40; // l'orange est celui du joueur
      out.push(`hsl(${Math.round(hue)}, ${62 + (i % 3) * 8}%, ${44 + (i % 2) * 8}%)`);
    }
    return out;
  }

  /** Durée d'un relais (s) : 30 par défaut, de 5 à 300, et 0 pour « sans limite de durée ». */
  function pullSecOf(v) {
    if (v === undefined || v === null || v === '' || !Number.isFinite(Number(v))) return 30;
    const n = Number(v);
    return n === 0 ? 0 : n > 0 ? Math.min(300, Math.max(5, Math.round(n))) : 5;
  }

  /** Règles de course normalisées (sprints : nombre de sprints intermédiaires ; kom : grand prix de la montagne). */
  function normRules(x) {
    x = x || {};
    // niveau Arcade (réglage game.realism, ou règle arcade d'un défi ou d'une course en direct) : seuls comptent l'intensité de l'effort,
    // le glycogène (endurance) et le W′ (effort court) ; ni chaleur, ni hydratation ; dépasser la courbe de puissance record coûte du W′ (fuel.js, sim.js)
    const arcade = x.arcade === true || x.realism === 'arcade';
    return {
      arcade,
      // durée d'un relais : de 5 à 300 s, 30 s par défaut ; 0 = aucune limite de durée (affichée « inf » dans l'interface)
      events: !!x.events, form: !!x.form, fuel: arcade || !!x.fuel, pullSec: pullSecOf(x.pullSec),
      // modèle physiologique (metabo.js) : il remplace l'énergie et l'hydratation simplifiées, avec l'alimentation seulement (jamais en Arcade)
      physio: !arcade && !!x.physio && !!x.fuel,
      sprints: Math.min(Cl.MAX_SPRINTS, Math.max(0, Math.floor(Number(x.sprints) || 0))), kom: !!x.kom,
      draft: x.draft !== false,   // aspiration : désactivée (false) pour les défis contre des coureurs virtuels en sortie réelle
      peloton: x.peloton === true && x.draft !== false, // seulement demandé explicitement : les anciens défis et courses restent en file
      // stratégies des coureurs virtuels (strategy.js) : équipes, rôles, objectifs ; explicite aussi, les anciens défis gardent leurs coureurs d'avant
      strategy: x.strategy === true,
      // physique des virages (handling.js) : inclinaison, adhérence, glissades ; explicite aussi, avec le peloton en 2D
      grip: x.grip === true && x.peloton === true && x.draft !== false,
      // position en course (posture.js) : se coucher freine un peu moins, se relever un peu plus ; explicite aussi, les anciens défis gardent leurs temps
      posture: x.posture === true,
    };
  }

  /** opts : {course, rules, seed, gustSeed, cps (points de passage, cf. classif.js)} */
  function create(opts) {
    const seed = (opts.seed >>> 0) || 1;
    return {
      course: opts.course,
      rules: normRules(Object.assign({}, RULES, opts.rules)),
      seed,
      rnd: PYR.util.mulberry32(seed),
      gustSeed: opts.gustSeed,
      cps: Array.isArray(opts.cps) && opts.cps.length ? opts.cps : Cl.normalize([], opts.course.length),
      feed: Array.isArray(opts.feed) ? opts.feed : [], // zones de ravitaillement (cf. feed.js)
      riders: [],     // coureurs simulés localement
      external: [],   // autres joueurs (course en direct) : {id, s, v, mode, phase, stopped, finished}
      events: [],     // journal : crevaisons, chutes, attaques, passages, arrivées
      pending: [],    // passages de la seconde en cours (annoncés dans l'ordre, une fois tout le monde avancé)
      onEvent: null,
      t: 0,
    };
  }

  /** FC de repos et maximale du profil (carte athlète du modèle physiologique, sinon 208 − 0,7 × âge) : la FC simple de fuel.js s'y règle. */
  function hrOf(rider) {
    const p = (rider && rider.physio) || {}, age = Number(rider && rider.age) > 0 ? Number(rider.age) : 35;
    return {
      hrRest: Number(p.hrRest) > 0 ? Number(p.hrRest) : 55,
      hrMax: Number(p.hrMax) > 0 ? Number(p.hrMax) : Math.round(208 - 0.7 * age),
    };
  }

  /** Le modèle physiologique est-il joué dans cette course ? */
  const physioOn = (race) => !!(race.rules.physio && race.rules.fuel && PYR.metabo);

  /**
   * Ajoute un coureur simulé.
   * o : {id, name, color, human, bot (personnalité), setup, athlete, v0, margin, form, kit, gut (entraînement de l'intestin, 0–1),
   *      rider (profil du cycliste : poids, taille, âge, sexe, carte athlète `physio`), physio (carte athlète déjà calculée, metabo.card),
   *      physioOpts (état de départ du modèle physiologique, metabo.create),
   *      measured (puissance mesurée : home-trainer ou capteur, donnée chaque seconde par r.tac.cmd, sans plafond du simulateur),
   *      driven (cycliste sur la vraie route : position mesurée, donnée chaque seconde par r.drive = {s, v, P}, cf. sim.drive)}
   * Un cycliste réel (measured ou driven) n'a pas d'incident tiré au sort ; sur la route, il n'est pas non plus abrité (il roule pour de vrai).
   */
  function addRider(race, o) {
    const athlete = o.form ? Ph.scaleAthlete(o.athlete, o.form.cpK, o.form.wK) : o.athlete;
    const phy = physioOn(race), arcade = !!race.rules.arcade;
    // Arcade : la courbe de puissance record ne limite rien ; la dépasser vide le W′ plus vite et le recharge moins vite (sim.js, overRecord)
    const ctx = Sim.createContext(race.course, o.setup, athlete, arcade
      ? { margin: o.margin || 0, seed: race.gustSeed, smoothRec: true, softRec: true }
      : { margin: o.margin || 0, seed: race.gustSeed, smoothRec: true, recMax: phy ? PHYSIO_REC_MAX : 0 });
    const st = Sim.initState(ctx, o.v0 || 0);
    st.capK = 1;
    // carte athlète à l'échelle du coureur du jour (forme, marge) : la PC et le W′ du simulateur sont ceux du modèle
    let card = null;
    if (phy) {
      const base = o.physio || PYR.metabo.card(o.rider || { weight: o.setup.mRider }, o.athlete);
      card = PYR.metabo.scaleCard(base, ctx.cp / base.CP2, ctx.w0 / 1000 / base.Wp);
    }
    const r = {
      id: o.id, name: o.name, color: o.color, sex: o.rider && o.rider.sex === 'f' ? 'f' : 'm', human: !!o.human, bot: o.bot || null,
      body: PYR.physics.bodyShape(o.rider, o.type),   // taille, poids et type : son corps dans la vue 3D
      measured: !!o.measured, driven: !!o.driven, drive: null,
      setup: o.setup, athlete, form: o.form || null, ctx, st, cond: {},
      fuel: race.rules.fuel ? Fu.create(o.setup.mRider, Object.assign({}, o.kit, { gutTraining: o.gut, physio: card, physioOpts: o.physioOpts, arcade }, hrOf(o.rider))) : null,
      penv: phy ? {} : null,  // environnement du modèle physiologique (réutilisé chaque seconde)
      tac: { mode: o.bot ? 'follow' : 'manual', cmd: o.cmd || 0, pull: 0, phase: null, since: 0, phaseT: 0, pulls: 0, target: null },
      posture: Pos.create(o.id), draft: SOLO, savedW: 0, injuryK: 1, incident: null,
      stats: { sumP: 0, pMax: 0, wMin: ctx.w0, np4: 0, npCnt: 0, p30: [], savedJ: 0, shelteredS: 0, incidents: [] },
      trace: { s: [0], P: [] },
      splits: race.cps.map(() => null), nextCp: 0, // temps de passage à chaque point, prochain point à franchir
      prevS: 0, prevV: st.v, lastP: 0, lastPcmd: 0,
      feedTaken: new Set(), feedUntil: -1, feedIn: -1, // zones où l'on a pris sa musette, fin du ralentissement, zone du moment
      finished: false, time: NaN,
    };
    r.lat = race.rules.peloton ? Pel.state(r) : null; // position latérale (peloton en deux dimensions)
    race.riders.push(r);
    return r;
  }

  /**
   * Coureurs virtuels, construits à partir du profil du joueur.
   * opts : {n, level ('weaker' | 'equal' | 'stronger' | 'mixed' | 'worldtour' | 'worldtour-top' | 'worldtour-teams'), rider, bike, v0, colors,
   *  field (peloton du World Tour : 'f' femmes, 'm' hommes, 'x' mixte ; sans lui, celui du joueur),
   *  sizes (vrai : chacun sa taille, autour de celle du joueur ; elle compte dans sa prise au vent. Le jeu le demande ; sinon tous ont celle du joueur)}.
   * Niveau « worldtour » : de vrais coureurs du World Tour tirés au hasard (graine de la course), « worldtour-top » : les meilleurs de la liste,
   * « worldtour-teams » : des équipes entières de neuf, qui courent en équipe (la sienne d'abord quand le joueur est l'un de ces coureurs) ;
   * chacun avec son profil physiologique (pros.js) et son goût des sprints et des côtes d'après son type de coureur.
   */
  function addBots(race, opts) {
    if (/^worldtour/.test(opts.level) && PYR.pros) return addPros(race, opts);
    const rnd = race.rnd, out = [];
    // goûts pour les sprints et les sommets : tirage à part, pour ne pas décaler les autres tirages
    const taste = PYR.util.mulberry32((race.seed ^ 0x2545f491) >>> 0);
    const gutRnd = PYR.util.mulberry32((race.seed ^ 0x7f4a7c15) >>> 0); // entraînement de l'intestin : tirage à part aussi
    const phyRnd = PYR.util.mulberry32((race.seed ^ 0x51ed270b) >>> 0); // carte athlète (modèle physiologique) : tirage à part
    const tallRnd = PYR.util.mulberry32((race.seed ^ 0x1b873593) >>> 0); // taille : tirage à part
    const w0 = Number(opts.rider.weight) || 72, h0 = Number(opts.rider.height) || 178;
    const n = Math.max(0, Math.min(MAX_BOTS, opts.n | 0));
    for (let i = 0; i < n; i++) {
      const lvl = opts.level === 'mixed' ? 0.9 + 0.18 * (n > 1 ? i / (n - 1) : 0.5) : (BOT_LEVELS[opts.level] || 1);
      const f = lvl * (opts.levelK > 0 ? opts.levelK : 1) * (0.97 + 0.06 * rnd());   // levelK : étalonnage du niveau « égal » (ride-mixed.js)
      const mass = w0 * (0.92 + 0.16 * rnd());
      // opts.sizes : chacun sa taille ; les plus lourds sont plus grands, avec un écart propre à chacun (± 3 %) : la corpulence reste proche de celle du joueur
      const tall = h0 * (1 + 0.5 * (mass / w0 - 1) + 0.03 * (2 * tallRnd() - 1));
      const height = opts.sizes ? Math.round(PYR.util.clamp(tall, Math.min(h0, 130), Math.max(h0, 215))) : opts.rider.height;   // 130 à 215 cm : ce que la vue sait dessiner (rider-build.js)
      const rider = Object.assign({}, opts.rider, { name: BOT_NAMES[i], weight: Math.round(mass * 10) / 10, height });
      const setup = PYR.physics.buildSetup(rider, opts.bike);
      // même profil de puissance que le joueur, à l'échelle du niveau et du poids
      const massK = Math.pow(mass / w0, 0.6);
      const athlete = Ph.scaleAthlete(Ph.buildAthlete(opts.rider), f * massK, f * massK);
      const light = 3 * (1 - mass / w0); // les légers grimpent, les lourds sprintent
      // modèle physiologique : chacun sa carte athlète, autour de celle du joueur (fibres, lipides, glycogène, sueur)
      const physio = physioOn(race) ? botCard(rider, athlete, phyRnd) : null;
      out.push(addRider(race, {
        id: 'bot' + (i + 1), name: BOT_NAMES[i], color: opts.colors ? opts.colors[i % opts.colors.length] : '#6f6d66',
        bot: {
          aggr: 0.1 + 0.35 * rnd(), team: 0.2 + 0.8 * rnd(), level: f,
          sprint: PYR.util.clamp(0.3 + 0.55 * taste() - light, 0, 1), climb: PYR.util.clamp(0.3 + 0.55 * taste() + light, 0, 1),
        },
        setup, athlete, v0: opts.v0 || 0, form: race.rules.form ? Ph.drawForm(rnd) : null,
        gut: [0, 0.5, 1][Math.floor(gutRnd() * 3)], rider, physio,
      }));
    }
    return out;
  }

  /** Matériel du joueur qu'on garde pour un coureur du World Tour (position, casque, tenue : son corps vient de son profil). */
  const KIT = ['position', 'helmet', 'clothing', 'glasses', 'socks', 'shave'];

  /** Un coureur virtuel du World Tour (it : élément de pros.js) ; opts : {rider, bike, v0, id, name, color, bot (préférences à ajouter)}. */
  function addPro(race, it, opts, rnd, phyRnd) {
    const Pr = PYR.pros, ty = Pr.TYPES[it.pro.type];
    const kit = {};
    for (const k of KIT) if (opts.rider && opts.rider[k] !== undefined) kit[k] = opts.rider[k];
    const rider = Object.assign({}, it.data.rider, kit);
    const athlete = Ph.buildAthlete(rider);
    const setup = PYR.physics.buildSetup(rider, opts.bike);
    const physio = physioOn(race) ? botCard(rider, athlete, phyRnd) : null;
    return addRider(race, {
      id: opts.id, name: it.name, color: opts.color || '#6f6d66',
      bot: Object.assign({
        aggr: 0.1 + 0.35 * rnd() + (it.pro.level > 85 ? 0.1 : 0), team: 0.2 + 0.8 * rnd(), level: 1, pro: it.id, proTeam: Pr.TEAMS[it.pro.team], proTeamId: it.pro.team,
        sprint: PYR.util.clamp(ty.sprint + 0.1 * (rnd() - 0.5), 0, 1), climb: PYR.util.clamp(ty.climb + 0.1 * (rnd() - 0.5), 0, 1),
      }, opts.bot || {}),
      setup, athlete, v0: opts.v0 || 0, form: race.rules.form ? Ph.drawForm(rnd) : null, gut: rider.gut, rider, physio, type: it.pro.type,
    });
  }

  /** Coureurs virtuels du World Tour (voir addBots) : leur morphologie et leur puissance sont celles de pros.js, le vélo celui du joueur. */
  function addPros(race, opts) {
    const rnd = race.rnd, out = [], Pr = PYR.pros;
    const proRnd = PYR.util.mulberry32((race.seed ^ 0x3c6ef372) >>> 0);   // tirage à part, pour ne pas décaler les autres
    const phyRnd = PYR.util.mulberry32((race.seed ^ 0x51ed270b) >>> 0);
    const me = String(opts.rider && opts.rider.name || '').trim();
    const field = Pr.fieldOf(opts.field, opts.rider && opts.rider.sex);   // femmes, hommes ou mixte ; sans choix, le peloton du joueur
    let pool = Pr.all(field === 'x' ? undefined : field).filter((x) => x.name !== me);   // pas deux fois le même coureur quand le joueur en est un
    const squads = opts.level === 'worldtour-teams' && PYR.teamGame ? PYR.teamGame.squads(field, Math.max(0, Math.min(MAX_BOTS, opts.n | 0)), me, proRnd) : null;
    if (squads) pool = squads.flatMap((t) => t.items);
    else if (field === 'x') pool = mixedPool(pool, opts.level === 'worldtour-top' ? null : proRnd);
    else if (opts.level === 'worldtour-top') pool = pool.slice().sort((a, b) => b.pro.level - a.pro.level || b.pro.wkg - a.pro.wkg);
    else for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(proRnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const n = Math.max(0, Math.min(MAX_BOTS, pool.length, opts.n | 0));
    for (let i = 0; i < n; i++) {
      const r = addPro(race, pool[i], { rider: opts.rider, bike: opts.bike, v0: opts.v0, id: 'bot' + (i + 1), color: squads ? Pr.TEAM_COLORS[pool[i].pro.team] : opts.colors ? opts.colors[i % opts.colors.length] : '#6f6d66' }, rnd, phyRnd);
      if (squads) { r.teamId = pool[i].pro.team; r.teamName = Pr.TEAMS[r.teamId]; }
      out.push(r);
    }
    // des équipes entières courent en équipe : chacune choisit son ambition et ses rôles d'après le parcours
    if (squads && race.rules.strategy) Strat.init(race, { teams: squads.map((t) => ({ auto: out.filter((r) => r.teamId === t.team.id).map((r) => r.id) })).filter((t) => t.auto.length), solo: [] });
    return out;
  }

  /** Peloton mixte : autant de femmes que d'hommes, en alternance ; au hasard avec un tirage, sinon les meilleurs de chaque peloton. */
  function mixedPool(list, rnd) {
    const [f, m] = ['f', 'm'].map((s) => {
      const l = list.filter((x) => PYR.pros.teamSex(x.pro.team) === s);
      if (!rnd) return l.sort((a, b) => b.pro.level - a.pro.level || b.pro.wkg - a.pro.wkg);
      for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
      return l;
    });
    const out = [];
    for (let i = 0; i < Math.max(f.length, m.length); i++) { if (f[i]) out.push(f[i]); if (m[i]) out.push(m[i]); }
    return out;
  }

  /** Carte athlète d'un coureur virtuel : celle de son profil, avec des fibres, des lipides, du glycogène et une sueur bien à lui. */
  function botCard(rider, athlete, rnd) {
    const Mx = PYR.metabo;
    const d = Mx.card(rider, athlete).values, F = Mx.FIELD;
    const lim = (k, v) => PYR.util.clamp(v, F[k].min, F[k].max);
    const physio = Object.assign({}, rider.physio, {
      fI: Math.round(lim('fI', d.fI + 14 * (rnd() - 0.5))),
      mfo: Math.round(lim('mfo', d.mfo * (0.85 + 0.3 * rnd())) * 100) / 100,
      glyMuscle: Math.round(lim('glyMuscle', d.glyMuscle * (0.9 + 0.2 * rnd()))),
      sweatMax: Math.round(lim('sweatMax', d.sweatMax * (0.85 + 0.3 * rnd())) * 10) / 10,
      sweatNa: Math.round(lim('sweatNa', 25 + 45 * rnd())),
    });
    return Mx.card(Object.assign({}, rider, { physio }), athlete);
  }

  function log(race, r, type, data) {
    const ev = Object.assign({ t: r.st.t, id: r.id, name: r.name, type }, data || {});
    race.events.push(ev);
    if (r.stats) r.stats.incidents.push(ev);
    if (race.onEvent) race.onEvent(ev);
    return ev;
  }

  /**
   * Risque de crevaison dans la cellule i, par rapport à un pneu route standard sur l'asphalte : celui du revêtement (pavés, gravier,
   * chemins : 2,5 à 8 fois plus) × la résistance du pneu sur ce terrain (setup.punctT : route, pavés, gravier, chemins).
   */
  function punctureRisk(C, i, setup) {
    const surf = C.punctR ? C.punctR[i] : 1;
    const tire = setup.punctT ? setup.punctT[C.punctT ? C.punctT[i] : 0] : setup.puncture || 1;
    return surf * tire;
  }

  /** Tirage des incidents pour la seconde à venir. */
  function maybeIncident(race, r, d) {
    const st = r.st, c = r.cond, C = race.course, i = c.i;
    const km = st.v / 1000;
    if (!(km > 0.0005)) return;
    const pP = km / PUNCTURE_KM * punctureRisk(C, i, r.setup) * (c.punctK || 1);
    let risk = (C.crashR ? C.crashR[i] : 1) * (c.crashK || 1); // route mouillée, rafales, verglas (météo)
    if (race.rules.grip) risk = Math.sqrt(risk);                // physique des virages : une part de ces chutes est maintenant une vraie glissade (tyres)
    if (st.v > 15) risk *= 2;                                   // plus de 54 km/h
    if (!race.rules.grip && c.vlim < 16 && st.v > c.vlim - 1.5) risk *= 3; // virage pris à la limite (avec la physique des virages, c'est le pneu qui décide)
    if (d.role === 'follow' && d.gapAhead < 0.8) risk *= 1.5;   // collé à la roue
    if (r.tac.mode === 'sprint' && d.groupSize > 1) risk *= 2;  // sprint en groupe
    if (race.rules.strategy && d.groupSize >= 12) risk *= Strat.depthRisk(d.rank, d.groupSize); // gros groupe : plus de chutes au fond qu'à l'avant
    const pC = km / CRASH_KM * risk;
    const u = race.rnd();
    if (u < pP) {
      if (r.setup.sealant && race.rnd() < 0.6) { log(race, r, 'sealed'); return; }
      incident(race, r, 'puncture');
    } else if (u < pP + pC) incident(race, r, 'crash');
  }

  /** Déclenche un incident : crevaison (arrêt 25–50 s) ou chute (arrêt 15–45 s, W′ entamé, blessure). */
  function incident(race, r, type, cause) {
    const st = r.st;
    if (type === 'puncture') {
      const dur = Math.round(25 + 25 * race.rnd());
      r.incident = { type, until: st.t + dur, dur };
      if (race.rules.grip) r.incident.slide = st.v; // il finit sur son élan, vers le bord
      return log(race, r, type, { dur });
    }
    const dur = Math.round(15 + 30 * race.rnd());
    const hurt = 0.01 + 0.04 * race.rnd();
    r.incident = { type: 'crash', until: st.t + dur, dur, hurt, cause: cause || null };
    if (race.rules.grip && r.lat) Object.assign(r.incident, { slide: st.v, at: st.t, side: (r.lat.phi || r.lat.psi || r.lat.y || 1) > 0 ? 1 : -1 }); // il glisse, couché du côté où il penchait
    r.injuryK *= 1 - hurt;
    st.wbal *= 0.6;
    if (r.lat) { r.lat.vy = 0; r.lat.err = 0; r.lat.fall = false; r.lat.slip = 0; }
    // cause : 'slide' (perte d'adhérence, handling.js), 'verge' (bas-côté), 'offroad' (sortie de route), 'pileup' (sur un coureur tombé) — trajectoire manuelle, steer.js
    return log(race, r, 'crash', cause ? { dur, hurt, cause } : { dur, hurt });
  }

  /**
   * Vue de la course au début de la seconde : positions de tous et aspiration. En peloton, chaque entrée a aussi sa position
   * latérale y, le lacet du vent apparent tb et la roue visée tw ; les autres joueurs sans position latérale (ancienne version)
   * sont placés ici (pelLocal).
   */
  function snapshot(race) {
    const field = [], pel = race.rules.peloton && race.rules.draft !== false;
    for (const r of race.riders) {
      const e = {
        id: r.id, s: r.st.s, v: r.st.v, a: r.st.v - r.prevV, mode: r.tac.mode, phase: r.tac.phase,
        stopped: !!r.incident, finished: r.finished, wc: r.cond.wc || 0,
      };
      if (pel && r.lat) { r.lat.tb = Pel.yaw(r); e.y = r.lat.y; e.tb = r.lat.tb; e.tw = r.tac.wheel || null; e.ref = r; }
      field.push(e);
    }
    for (const e of race.external) {
      if (pel && (e.pelLocal || !Number.isFinite(e.y))) {
        const p = race.pelExt && race.pelExt.get(e.id);
        e.y = p ? p.y : 0;
        e.pelLocal = true;
      }
      field.push(e);
    }
    // sans aspiration : aucun abri (tous en SOLO, k = 1) ; les tactiques de groupe ne se déclenchent alors pas
    const active = race.rules.draft === false ? null : field.filter((x) => !x.stopped && !x.finished);
    const info = !active ? new Map() : pel ? Pel.field(active, race.course) : Dr.field(active);
    return { field, info, t: race.t };
  }

  /**
   * Prend la musette de la zone de ravitaillement où se trouve le coureur (une fois par zone) : bidons
   * pleins, gels et barres, puis on roule au ralenti quelques secondes. Renvoie ce qui a été ajouté
   * {gels, bars, liters, zone}, ou null (pas de zone, déjà pris, arrêté, sans alimentation).
   * onlyIfLow : seulement s'il reste peu de vivres.
   */
  function takeFeed(race, r, onlyIfLow) {
    if (!r.fuel || r.incident || r.finished) return null;
    const k = Feed.zoneAt(race.feed, r.st.s);
    if (k < 0 || r.feedTaken.has(k)) return null;
    if (onlyIfLow && !Fu.runningLow(r.fuel)) return null;
    r.feedTaken.add(k);
    r.feedUntil = r.st.t + Feed.GRAB_TIME;
    const got = Fu.resupply(r.fuel);
    log(race, r, 'feed', Object.assign({ zone: k }, got));
    return Object.assign({ zone: k }, got);
  }

  /** Zone de ravitaillement : les coureurs virtuels prennent leur musette s'il leur reste peu de vivres ; on note les zones manquées. */
  function feedZone(race, r) {
    const k = Feed.zoneAt(race.feed, r.st.s);
    if (r.feedIn >= 0 && k !== r.feedIn && !r.feedTaken.has(r.feedIn) && r.human && r.fuel) log(race, r, 'feedmiss', { zone: r.feedIn });
    r.feedIn = k;
    if (k >= 0 && r.bot) takeFeed(race, r, true);
  }

  function stepRider(race, r, view) {
    const st = r.st, ctx = r.ctx, c = r.cond, S = r.stats;
    Sim.conditions(ctx, Math.min(st.s, race.course.length - 0.01), st.t, c);
    if (r.lat) Pel.applyLine(race.course, r); // peloton : la trajectoire (corde ou large) change le chemin parcouru et la vitesse en virage
    const d = view.info.get(r.id) || SOLO;
    if (r.incident && st.t >= r.incident.until) {
      log(race, r, 'restart', { of: r.incident.type });
      r.incident = null;
      if (race.rules.grip && r.lat) {
        // physique des virages : on repart droit, de là où l'on est ; le joueur qui pilote, sur la chaussée (le pilote automatique, lui, y revient en roulant)
        const L = r.lat, e = Math.max(0.3, Steer.edgeOf(race.course, st.s, Steer.HALF_3D) - 0.35) + (L.manual ? 0 : 1.6);
        if (!L.manual) L.slowUntil = st.t + 4;
        L.y = Math.min(e, Math.max(-e, L.y)); L.stepY = L.y; L.psi = L.phi = L.phi0 = L.vy0 = L.vy1 = L.slip = 0; L.fall = false;
      } else if (r.lat && r.lat.manual) { // trajectoire manuelle : on repart sur la chaussée, au bord
        const e = Steer.edgeOf(race.course, st.s, r.lat.edgeMax); r.lat.y = (r.lat.y >= 0 ? 1 : -1) * Math.max(0, e - 0.3); r.lat.vy = 0; r.lat.stepY = r.lat.y; }
    }
    if (!r.incident && race.rules.events && st.t > 5 && !r.measured && !r.driven) maybeIncident(race, r, d);
    if (race.rules.grip && r.lat && r.lat.fall) { // le pneu a lâché pendant la seconde (peloton.ride, ou l'image du joueur)
      if (!r.incident && !r.staged && !r.driven) incident(race, r, 'crash', 'slide');
      r.lat.fall = false; r.lat.slip = 0;
    }
    r.draft = r.incident || r.driven ? SOLO : d;
    // position sur le vélo, d'après l'effort de la seconde écoulée ; elle se voit toujours, et compte dans l'air si la règle le dit
    if (!r.incident) Pos.step(r.posture, { P: r.lastP, cp: ctx.cp * (st.capK > 0 ? st.capK : 1), v: st.v, grade: c.grade, dr: 1 - r.draft.k, sprint: r.tac.mode === 'sprint' }, 1);
    c.cdaK = r.draft.k * (race.rules.posture ? Pos.cda(r.posture.id, r.setup) : 1);
    c.stopped = !!r.incident;
    // trajectoire : manuelle (le frein du joueur, pas de freinage automatique ; roulement ×3 hors de la chaussée), ou large (Course 3D)
    const man = !!(r.lat && r.lat.manual && !r.incident && !r.driven);
    c.manual = man && !r.lat.guard;   // aide « Rester sur la route » (lat.guard) : le freinage automatique avant les virages, comme en trajectoire automatique
    c.brakeIn = r.human && !r.incident ? Math.min(1, Math.max(0, Number(r.brakeIn) || 0)) : 0; // le frein du joueur (Course 3D : bouton Freiner, F)
    c.vlimMul = 1;
    c.vLimArr = null;
    if (race.rules.grip && r.lat && !r.driven) tyres(race, r, c, d, man);
    if (r.lat && !man && !r.driven && st.t < (r.lat.slowUntil || 0)) c.vCap = Math.min(c.vCap, 8 / 3.6);
    if (man) {
      if (!r.lat.guard && Steer.zone(r.lat.y, Steer.edgeOf(race.course, st.s, r.lat.edgeMax)) !== 'road') c.crr *= 3;
      if (st.t < (r.lat.slowUntil || 0)) c.vCap = Math.min(c.vCap, 8 / 3.6);
    } else if (r.lat && r.lat.linePref === 'wide' && !race.rules.grip) {
      // à l'extérieur du virage, le rayon est plus grand : on y passe un peu plus vite (le chemin est plus long, pathFactor)
      const k = Math.abs(Steer.kappaAt(race.course, st.s)), hw = Pel.halfWidth(race.course, st.s);
      if (k > 0 && Number.isFinite(hw)) c.vlimMul = Math.sqrt(1 + hw * k);
    }
    if (r.penv && r.fuel && r.fuel.phy) {
      // modèle physiologique : signature effective (la chaleur agit par les températures du noyau et de la peau, pas par la météo)
      st.capK = r.injuryK * Fu.factor(r.fuel);
      st.wK = r.injuryK * Fu.wFactor(r.fuel);
    } else if (race.rules.arcade) st.capK = r.injuryK * (r.fuel ? Fu.factor(r.fuel) : 1); // Arcade : ni chaleur ni froid, seulement la fringale
    else st.capK = r.injuryK * (r.fuel ? Fu.factor(r.fuel) : 1) * (c.heatK || 1); // chaleur et grand froid (météo)

    let Pcmd = 0;
    if (!c.stopped) {
      // un ordre du joueur (mode équipe, Course 3D : giveOrder) suspend les décisions du coureur virtuel tant qu'il dure
      if (r.bot && !r.order) { if (race.rules.strategy) Strat.think(r, view, race); else Tac.think(r, view, race); }
      // cycliste réel : ses watts mesurés (home-trainer) ; sur la route, ceux de son capteur
      Pcmd = r.driven ? (r.drive && Number.isFinite(r.drive.P) ? r.drive.P : 0) : r.measured ? Math.max(0, Number(r.tac.cmd) || 0) : Tac.command(r, view, race.rules);
      if (race.feed.length) {
        feedZone(race, r);
        if (st.t < r.feedUntil) c.vCap = Math.min(c.vCap, Feed.GRAB_SPEED); // on lève le pied pour saisir la musette
      }
      if (r.lat && !r.driven) Pcmd = Pel.guard(race, r, view, Pcmd); // peloton : pas à travers le coureur devant dans sa voie
    }
    r.prevS = st.s;
    r.prevV = st.v;
    const v0 = st.v, s0 = st.s, t0 = st.t;
    c.raw = r.measured;
    c.gain = r.gain || 1;
    const P = r.driven ? Sim.drive(ctx, st, r.drive, c) : Sim.step(ctx, st, Pcmd, c);
    if (r.incident && r.incident.slide > 0) slide(race, r, c);
    // peloton en 2D : on ne traverse personne, on ne finit pas la seconde dans la roue de celui de devant (contrainte stricte)
    if (r.lat) {
      const hit = Pel.resolve(race, r, view);
      if (hit && r.human && hit.dv > 1.2 && race.onEvent) race.onEvent({ t: st.t, id: r.id, name: r.name, type: 'bump', other: hit.id });
    }
    crossings(race, r, s0, t0);
    if (!r.incident && (man || (race.rules.grip && race.rules.events && r.lat && !r.driven && !r.measured))) offRoad(race, r, s0, man);
    // ligne du sprint ou du sommet franchie : l'effort s'arrête là
    if (r.tac.target !== null && r.tac.target !== undefined && st.s >= r.tac.target) Tac.afterLine(r, st.t);
    if (r.fuel) {
      // modèle physiologique : température et humidité de l'air, vent relatif, abri, soleil, altitude ; sinon sueur d'après la température ressentie
      const env = r.penv ? PYR.metabo.envOf(race.course, c, st, c.stopped ? 0 : 1 - (r.draft.k > 0 ? r.draft.k : 1), r.penv) : undefined;
      Fu.step(r.fuel, P, ctx.cp * r.injuryK, c.Tapp, env);
      if (r.bot) Fu.autoFeed(r.fuel, st.t);
    }
    // watts économisés grâce à l'abri, à la vitesse moyenne de la seconde
    r.savedW = c.stopped ? 0 : r.draft.R * Dr.aeroPower(r.setup, c, 0.5 * (v0 + st.v));
    S.savedJ += r.savedW;
    if (r.draft.role === 'follow') S.shelteredS++;
    S.sumP += P;
    if (P > S.pMax) S.pMax = P;
    if (st.wbal < S.wMin) S.wMin = st.wbal;
    S.p30.push(P);
    if (S.p30.length > 30) S.p30.shift();
    if (S.p30.length === 30) { let m = 0; for (const x of S.p30) m += x; m /= 30; S.np4 += m * m * m * m; S.npCnt++; }
    r.trace.s.push(Math.min(st.s, race.course.length));
    r.trace.P.push(P);
    r.lastP = P;
    r.lastPcmd = Pcmd;
    // ordre ponctuel (attaquer, sprinter) terminé : l'ordre d'avant reprend, sinon le coureur revient à sa stratégie
    if (r.order && r.order.once && r.tac.mode !== r.order.mode) {
      const prev = r.order.prev;
      r.order = null;
      r.tac.nextThink = 0;
      if (prev) giveOrder(race, r, prev);
    }
    if (st.finished && !r.finished) {
      r.finished = true;
      r.time = st.tFinish;
      log(race, r, 'finish', { time: r.time });
    }
  }

  /**
   * Trajectoire manuelle (steer.js) : conséquences de la position du joueur après la seconde. Sur le bas-côté, un risque de chute qui
   * monte avec la vitesse ; hors de la route, la chute est probable (sinon on s'arrête presque au bord du bas-côté) ; sur un coureur tombé,
   * la chute aussi. Indépendant de l'option « Incidents » : c'est le pilotage du joueur.
   */
  function offRoad(race, r, s0, man) {
    const L = r.lat, st = r.st, v = st.v;
    // en trajectoire automatique, on ne quitte la chaussée qu'en ratant un virage (10 cm de tolérance)
    const edge = Steer.edgeOf(race.course, st.s, L.edgeMax) + (man ? 0 : 0.1), zn = Steer.zone(L.y, edge);
    // un coureur tombé sur la trajectoire de la seconde
    if (man && !r.staged) for (const o of race.riders) {
      if (o === r || !o.incident || !o.lat || o.finished) continue;
      if (o.st.s < s0 - 1 || o.st.s > st.s + 0.5) continue;
      // au début ou à la fin de la seconde (le coureur tombé glisse vers le bord, le joueur se déplace)
      const py = Number.isFinite(L.prevY) ? L.prevY : L.y, oy0 = Number.isFinite(o.lat.prevY) ? o.lat.prevY : o.lat.y;
      if (Math.min(Math.abs(o.lat.y - L.y), Math.abs(oy0 - py), Math.abs(oy0 - L.y), Math.abs(o.lat.y - py)) > 0.6) continue;
      if (race.rnd() < Steer.pileupRisk(v)) { incident(race, r, 'crash', 'pileup'); return; }
    }
    if (man && L.guard && zn !== 'road') { L.y = Math.sign(L.y) * edge; L.vy = 0; if (L.y * L.psi > 0) L.psi = 0; L.offT = 0; return; }   // la route s'est rétrécie : l'aide y garde le vélo
    if (zn === 'road') { L.offT = 0; return; }
    if (zn === 'verge') {
      if (!r.staged && race.rnd() < Steer.vergeRisk(v)) { incident(race, r, 'crash', 'verge'); return; }
      if (!L.offT) log(race, r, 'verge', {});
      L.offT = (L.offT || 0) + 1;
      return;
    }
    const again = race.rules.grip && st.t < (L.slowUntil || 0);   // déjà sorti : il insiste au pas contre le talus, ce n'est pas une nouvelle sortie
    if (!again && !r.staged && race.rnd() < Steer.exitRisk(v)) { incident(race, r, 'crash', 'offroad'); return; }
    // sortie sans chute : on s'arrête presque, au bout du bas-côté
    L.y = (L.y >= 0 ? 1 : -1) * (edge + Steer.VERGE);
    L.vy = 0; L.psi = 0; L.vy1 = 0;
    L.slowUntil = st.t + 3;
    if (!again) log(race, r, 'offroad', {});
  }

  /**
   * Physique des virages : ce que les pneus permettent ici et maintenant (adhérence, vitesse de passage, freinage), et, avec les incidents, l'erreur
   * d'un coureur qui se trompe de vitesse à l'entrée d'un virage : il arrive trop vite, élargit, et tombe s'il en demande trop.
   */
  function tyres(race, r, c, d, man) {
    const L = r.lat, C = race.course, i = c.i, st = r.st;
    const verge = man && !L.guard && Steer.zone(L.y, Steer.edgeOf(C, st.s, L.edgeMax)) !== 'road';
    L.mu = Hd.mu(C, i, c, r.setup, verge);
    const dry = Hd.mu(C, i, null, null), k = Math.min(1, L.mu / dry);
    c.vLimArr = Hd.speedLimit(C);
    c.vlim = c.vLimArr[i];
    c.vlimMul = Math.sqrt(k);
    c.brakeK = Math.min(c.brakeK, 0.64 * L.mu * Hd.G / (r.ctx.aBrake || 3.5));
    if (man || !race.rules.events || r.measured || r.staged || r.incident) { L.err = 0; return; }
    const cw = Math.abs(Pel.cornerAhead(C, st.s, st.v));
    if (cw < 0.05) { L.turn = false; L.err = 0; } else if (cw > 0.5 && !L.turn) {
      L.turn = true;
      const rnd = race.gripRnd || (race.gripRnd = PYR.util.mulberry32((race.seed ^ 0x3c6ef372) >>> 0));
      let p = CORNER_ERR * (c.crashK || 1) * (C.crashR ? C.crashR[i] : 1);
      if (race.rules.strategy && d.groupSize >= 12) p *= Strat.depthRisk(d.rank, d.groupSize); // au fond d'un gros groupe, on voit le virage trop tard
      const u = rnd(), x = 1.05 + 0.75 * rnd();
      if (u < p) L.err = x;                                 // part de l'adhérence que demandera le virage
    }
    if (L.err) {
      // vitesse à laquelle il croit pouvoir passer : celle qui demande err × l'adhérence au plus serré du virage
      let km = 1e-4, va = Infinity;
      for (let j = i, e = Math.min(C.n - 1, i + Math.ceil(5 * Math.max(4, st.v) / C.step)); j <= e; j++) { const q = Math.abs(C.kappa[j]); if (q > km) { km = q; va = c.vLimArr[j]; } }
      if (va < Infinity) c.vlimMul = Math.max(c.vlimMul, Math.sqrt(L.err * L.mu * Hd.G / km) / va);
    }
  }

  /**
   * Physique des virages : la seconde d'un coureur arrêté qui a encore de l'élan. Tombé, il glisse tout droit (la route tourne sous lui) en freinant sur
   * le bitume ; crevé, il se laisse aller jusqu'au bord. La glissade ne franchit pas la ligne d'arrivée.
   */
  function slide(race, r, c) {
    const I = r.incident, st = r.st, L = r.lat, C = race.course, v0 = I.slide, crash = I.type === 'crash';
    const v1 = Math.max(0, v0 - (crash ? 0.65 * (L && L.mu > 0 ? L.mu : 0.8) * Hd.G : 2)), t = v1 > 0 ? 1 : v0 / Math.max(0.1, v0 - v1), ds = 0.5 * (v0 + v1) * Math.min(1, t);
    const s1 = Math.max(st.s, Math.min(C.length - 1, st.s + ds * (L ? Math.cos(L.psi) : 1)));
    if (crash && L && I.at < st.t - 1) {                    // la seconde de la chute a déjà son déplacement de côté (peloton.ride)
      L.psi = Math.min(1.2, Math.max(-1.2, L.psi - Hd.kappaAt(C, st.s) * (s1 - st.s)));
      const e = Steer.edgeOf(C, st.s, Steer.HALF_3D) + Steer.VERGE;
      L.y = Math.min(e, Math.max(-e, L.y + ds * Math.sin(L.psi)));
      L.vy1 = v1 * Math.sin(L.psi); L.stepY = L.y;
    }
    st.s = s1;
    I.slide = v1 > 0.2 ? v1 : 0;
  }

  /** Points de passage franchis pendant la seconde [t0, t0 + 1] (temps interpolé, comme l'arrivée). */
  function crossings(race, r, s0, t0) {
    const cps = race.cps, st = r.st, L = race.course.length;
    while (r.nextCp < cps.length) {
      const k = r.nextCp, cp = cps[k];
      let t;
      if (cp.s >= L) {
        if (!st.finished) return;
        t = st.tFinish;
      } else {
        if (st.s < cp.s) return;
        t = t0 + (st.s > s0 ? (cp.s - s0) / (st.s - s0) : 1);
      }
      r.splits[k] = t;
      r.nextCp = k + 1;
      if (cp.type !== 'finish') race.pending.push({ r, k, t });
    }
  }

  /** Avance la course d'une seconde (tous les coureurs simulés localement). */
  function step(race) {
    const view = snapshot(race);
    if (race.rules.strategy) Strat.tick(race, view); // équipes, situation de course, combativité (une fois par seconde)
    let order = race.riders;
    if (race.rules.peloton && race.rules.draft !== false) {
      Pel.steer(race, view); // placement latéral pour la seconde à venir
      // d'avant en arrière : le garde-fou connaît alors où sera, à la fin de la seconde, le coureur qui roule devant dans sa voie
      order = race.riders.slice().sort((a, b) => b.st.s - a.st.s || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
    }
    for (const r of order) if (!r.finished) stepRider(race, r, view);
    if (race.pending.length) {
      // passages de la seconde, dans l'ordre où ils ont eu lieu
      race.pending.sort((a, b) => a.t - b.t);
      for (const p of race.pending) log(race, p.r, 'cp', { cp: p.k, at: p.t });
      race.pending.length = 0;
    }
    race.t++;
  }

  /**
   * Prend la main sur un coureur virtuel (mode équipe) : ses préférences de coureur virtuel sont mises de côté (r.botProfile), il n'est plus
   * décidé par la stratégie mais piloté par le joueur (tactique « dans les roues » au départ, puissance reprise à celle de la seconde écoulée).
   */
  function takeControl(race, r) {
    if (r.human) return r;
    r.botProfile = r.bot;
    r.bot = null;
    r.human = true;
    Tac.setMode(r, 'follow', r.st.t);
    r.tac.cmd = Math.round(r.lastP || 0);
    r.tac.chase = undefined;
    if (r.lat) { r.lat.roam = false; r.lat.mode = 'hold'; } // le joueur garde la voie qu'il choisit : le peloton ne le fait plus « flotter »
    return r;
  }

  /**
   * Rend un coureur piloté à la stratégie (il reprend son plan et sa tactique de coureur virtuel). Avec `keep` (Course 3D), il garde plutôt
   * sa tactique et son effort du moment, sous forme d'ordre (giveOrder) : le joueur qui passe à un autre coureur ne change rien à celui-ci.
   */
  function releaseControl(race, r, keep) {
    if (!r.human || !r.botProfile) return r;
    const mode = r.tac.mode, cmd = r.tac.cmd;
    r.bot = r.botProfile;
    r.botProfile = null;
    r.human = false;
    r.tac.nextThink = 0;
    if (r.lat) r.lat.roam = true;
    Tac.setMode(r, 'follow', r.st.t);
    if (keep) {
      const m = mode === 'attack' || mode === 'sprint' ? 'follow' : ORDER_MODES.includes(mode) ? mode : 'manual';
      // l'effort ne compte que pour l'allure libre, « Rouler en tête » et le relais (sa puissance de tête)
      const w = m === 'relay' ? r.tac.pull : cmd;
      const pct = PCT_MODES.includes(m) && r.ctx.cp > 0 && Number(w) > 0 ? 100 * Number(w) / r.ctx.cp : null;
      giveOrder(race, r, { mode: m, pct });
    }
    return r;
  }

  /**
   * Ordres du joueur à un coureur virtuel de son équipe (mode équipe, Course 3D) : une tactique (ORDER_MODES : allure libre, dans les
   * roues, suivre les attaques, relais, remonter en tête, rouler en tête, attaquer, sprinter) et un effort en % de sa PC (pct, la jauge
   * de sa vignette : allure libre, rouler en tête, relais). L'ordre suspend la stratégie du coureur ; attaquer et sprinter sont ponctuels :
   * une fois l'effort fini, l'ordre d'avant reprend (ou la stratégie). Renvoie l'ordre, ou null si le coureur ne peut pas en recevoir.
   */
  const ORDER_MODES = ['manual', 'follow', 'cover', 'relay', 'moveup', 'front', 'attack', 'sprint'];
  const PCT_MODES = ['manual', 'front', 'relay'];   // ordres dont l'effort (pct) règle la puissance
  const FRONT_PCT = 95;                             // « Rouler en tête » sans effort donné : 95 % de la PC
  function giveOrder(race, r, o) {
    if (!r || r.human || !r.bot || r.finished) return null;
    o = o || {};
    const t = r.st.t, mode = ORDER_MODES.includes(o.mode) ? o.mode : 'manual';
    const once = mode === 'attack' || mode === 'sprint';
    let pct = Number.isFinite(o.pct) ? Math.min(200, Math.max(0, o.pct)) : r.order && Number.isFinite(r.order.pct) ? r.order.pct : null;
    if (mode === 'front' && !(pct > 0)) pct = FRONT_PCT;
    const prev = once ? (r.order && !r.order.once ? r.order : r.order && r.order.prev) || null : null;
    if (pct !== null) r.tac.cmd = pct / 100 * r.ctx.cp;
    else if (mode === 'manual') r.tac.cmd = Math.round(r.lastP || 0);
    if (mode !== r.tac.mode || once) Tac.setMode(r, mode, t, once ? Tac.lineFor(r, race.cps, mode) : undefined);
    if (mode === 'relay' && pct !== null) r.tac.pull = r.tac.cmd;
    r.order = { mode, pct, once, prev };
    r.tac.nextThink = 0;
    return r.order;
  }

  /** Lève l'ordre du joueur : le coureur virtuel reprend sa stratégie (son rôle dans l'équipe) dès la seconde suivante. */
  function clearOrder(race, r) {
    if (!r || !r.order) return r;
    r.order = null;
    r.tac.nextThink = 0;
    if (r.bot) Tac.setMode(r, 'follow', r.st.t);
    return r;
  }

  /** Termine la course des coureurs encore en route (ex. : les virtuels après l'arrivée du joueur). */
  function runToEnd(race, maxT) {
    const limit = maxT || race.t + 6 * 3600;
    while (race.t < limit && race.riders.some((r) => !r.finished)) step(race);
  }

  /** Classement : arrivés par temps, puis les autres par distance parcourue. */
  function results(race) {
    return race.riders.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.time - b.time;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.st.s - a.st.s;
    });
  }

  /**
   * Durée tenable à la puissance P : le plus petit du temps avant épuisement de W′, du temps avant d'être limité par la
   * courbe de puissance record (les fenêtres glissantes que le limiteur impose, calculées comme la courbe « temps avant
   * épuisement » de la page Performance) et de la fringale. Les règles de l'optimiseur sur la durée totale (moyenne et NP
   * depuis le départ) ne comptent pas ici : le jeu ne les impose pas, et un sprint au départ les ferait dépasser pour la
   * suite de la course. Renvoie {t, by, wprime, record, fuel} : les trois durées séparément (Infinity si rien ne limite)
   * en plus du plus petit.
   */
  function timeToExhaustion(r, P) {
    const tte = Sim.timeToExhaustion(r.ctx, r.st, P);
    let fuel = Infinity;
    if (r.fuel) {
      const tb = Fu.timeToBonk(r.fuel, P, r.ctx.cp * r.injuryK);
      if (tb <= 6 * 3600) fuel = tb;
    }
    if (fuel < tte.t) return Object.assign({}, tte, { t: fuel, by: 'fuel', fuel });
    return Object.assign({}, tte, { fuel });
  }

  function np(r) {
    const S = r.stats;
    return S.npCnt ? Math.pow(S.np4 / S.npCnt, 0.25) : (r.st.t ? S.sumP / r.st.t : 0);
  }

  /** Classements (points, montagne, passages, général) des coureurs simulés localement. */
  function standings(race) {
    return Cl.standings(race.cps, race.riders.map((r) => ({ id: r.id, splits: r.splits, s: r.st.s })));
  }

  PYR.race = { RULES, PUNCTURE_KM, punctureRisk, takeFeed, BOT_NAMES, MAX_BOTS, palette, normRules, create, addRider, addBots, addPro, takeControl, releaseControl, ORDER_MODES, giveOrder, clearOrder, incident, snapshot, step, runToEnd, results, standings, timeToExhaustion, np };
})(globalThis.PYR = globalThis.PYR || {});
