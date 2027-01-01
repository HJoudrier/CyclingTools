/* author : Hugo Joudrier-Faure */
/* PaceYourRide — mode équipe : le joueur ne choisit pas un coureur mais une équipe World Tour (pros.js) et les coureurs de l'équipe qui prennent
 * le départ ; les autres équipes participent aussi, avec leurs meilleurs coureurs. Le joueur pilote un coureur à la fois et peut basculer de
 * l'un à l'autre (« takeControl » / « releaseControl », race.js) ; les coureurs de son équipe qu'il ne pilote pas courent avec les stratégies
 * (strategy.js) selon leur **plan** : un rôle choisi avant le départ (leader, sprinteur, grimpeur, baroudeur, rouleur, équipier, protecteur,
 * lanceur, poisson pilote, gruppetto), modifiable en course.
 *
 * Configuration (store.state.game.team) : { on, team ('UAE'…), riders ([id 'pro:nom']), plans ({id: rôle}), opp (équipes adverses), size (coureurs
 * par équipe adverse), field (peloton : 'f' femmes, 'm' hommes, 'x' mixte ; '' : celui de l'équipe) }. Tout est pur (aucun accès au DOM) ; la course est construite sur une course déjà créée (race.create) avec la règle `strategy`. */
(function (PYR) {
  'use strict';

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  const MAX_OWN = 9;          // coureurs d'une équipe dans la course (la règle du Tour : 8 ; 9 pour les anciens grands tours)
  const MIN_SIZE = 4, MAX_SIZE = 9;
  const MAX_TEAMS = 20;       // équipes au départ, au plus
  const MAX_FIELD = MAX_TEAMS * MAX_SIZE;   // 180 coureurs : vingt équipes de neuf

  /** Plans qu'on peut donner à un coureur de son équipe : le rôle de la stratégie, avec ce qu'il implique. */
  const ROLE_CHOICES = [
    { id: 'captain', label: 'Leader', info: trad('Chef de file : les équipiers roulent pour lui, il s\'économise jusqu\'au moment clé.') },
    { id: 'sprinter', label: trad('Sprinteur'), info: trad('Se place pour le sprint, profite du train et du poisson pilote.') },
    { id: 'climber', label: trad('Grimpeur'), info: trad('Vise les points de la montagne et la victoire dans les côtes.') },
    { id: 'baroudeur', label: trad('Baroudeur'), info: trad('Attaque, saute dans les échappées, vise la combativité.') },
    { id: 'rouleur', label: 'Rouleur', info: trad('Mène à fond par vent de côté (bordures), contrôle les échappées.') },
    { id: 'domestique', label: trad('Équipier'), info: trad('Roule pour le leader : le place, mène, contrôle, se sacrifie.') },
    { id: 'protector', label: trad('Protecteur'), info: trad('Reste autour du leader, l\'abrite du vent, l\'attend s\'il a crevé.') },
    { id: 'leadout', label: trad('Lanceur'), info: trad('Fait le train : mène à fond un tronçon avant le sprint, puis s\'écarte.') },
    { id: 'pilot', label: trad('Poisson pilote'), info: trad('Précède le sprinteur et le conduit vers l\'avant du peloton.') },
    { id: 'gruppetto', label: 'Gruppetto', info: trad('S\'économise : roule à son rythme, sans mission.') },
  ];
  const ROLE_IDS = ROLE_CHOICES.map((r) => r.id);
  const LEADER_ROLES = ['captain', 'sprinter', 'climber'];     // un coureur de ces rôles est le chef de file de l'équipe
  const AMBITION = { captain: 'win', sprinter: 'sprint', climber: 'kom', baroudeur: 'break' };

  const roleLabel = (id) => (ROLE_CHOICES.find((r) => r.id === id) || {}).label || id;

  /* ---------- effectifs ---------- */

  /** Équipes du World Tour : [{id, name, color, sex, riders (éléments de pros.js, du meilleur au moins bon)}], dans l'ordre de la liste ; sex ('m' ou 'f') :
   *  celles d'un seul peloton. */
  function teams(sex) {
    const Pr = PYR.pros, byTeam = new Map();
    for (const it of Pr.all(sex)) {
      if (!byTeam.has(it.pro.team)) byTeam.set(it.pro.team, []);
      byTeam.get(it.pro.team).push(it);
    }
    return Object.keys(Pr.TEAMS).filter((k) => byTeam.has(k)).map((k) => ({
      id: k, name: Pr.TEAMS[k], color: Pr.TEAM_COLORS[k] || '#6f6d66', sex: Pr.teamSex(k),
      riders: byTeam.get(k).slice().sort((a, b) => b.pro.level - a.pro.level || b.pro.wkg - a.pro.wkg),
    }));
  }

  const findTeam = (id) => teams().find((t) => t.id === id) || null;

  /** Équipes d'un peloton ('f', 'm' ou 'x') sans celle du joueur, tirées au hasard ; mixte : une équipe de femmes, une d'hommes, à tour de rôle. */
  function draw(field, own, rnd) {
    const mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    if (field !== 'x') return mix(teams(field).filter((x) => x.id !== own));
    const first = own && PYR.pros.teamSex(own) === 'f' ? 'm' : 'f';
    const [a, b] = [first, first === 'f' ? 'm' : 'f'].map((s) => mix(teams(s).filter((x) => x.id !== own))), out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
    return out;
  }

  /** Équipes adverses possibles pour une équipe, dans ce peloton : vingt équipes au départ, au plus. */
  function maxOpp(field, team) {
    const all = teams(field === 'x' ? undefined : field);
    return Math.min(MAX_TEAMS - 1, all.length - (all.some((x) => x.id === team) ? 1 : 0));
  }

  /**
   * Équipes entières pour un joueur seul (race.addBots, « worldtour-teams ») : n coureurs au plus, neuf par équipe, leurs meilleurs. Si le joueur (me :
   * son nom) est un coureur de ce peloton, son équipe est au départ, sans lui. Renvoie [{team, items}].
   */
  function squads(field, n, me, rnd) {
    const id = PYR.pros.idOfName(me), own = id ? PYR.pros.find(id).pro.team : '', mine = own && (field === 'x' || PYR.pros.teamSex(own) === field) ? findTeam(own) : null, out = [];
    for (const t of (mine ? [mine] : []).concat(draw(field, mine ? own : '', rnd)).slice(0, MAX_TEAMS)) {
      const items = t.riders.filter((x) => x.name !== me).slice(0, Math.min(n, t === mine ? MAX_SIZE - 1 : MAX_SIZE));
      if (items.length) out.push({ team: t, items });
      n -= items.length;
    }
    return out;
  }

  /** Les partants d'une équipe portés à n : ceux déjà choisis, complétés (ou réduits) dans l'ordre de l'effectif. */
  function lineup(cfg, n) {
    const t = findTeam(cfg.team);
    if (!t) return [];
    const now = normalize(cfg).riders.slice(0, n), more = defaultSelection(t.id, MAX_OWN).filter((id) => !now.includes(id));
    const keep = new Set(now.concat(more.slice(0, n - now.length)));
    return t.riders.map((x) => x.id).filter((id) => keep.has(id));
  }

  /** Coureurs retenus par défaut : un leader, un sprinteur, des grimpeurs et des équipiers (au mieux), n au plus. */
  function defaultSelection(teamId, n) {
    const t = findTeam(teamId);
    if (!t) return [];
    const want = clamp(n || 8, 1, MAX_OWN), out = [], take = (it) => { if (it && !out.includes(it) && out.length < want) out.push(it); };
    const best = (types) => t.riders.find((x) => !out.includes(x) && types.includes(x.pro.type));
    take(t.riders[0]);
    take(best(['sprinter']));
    take(best(['stage', 'climber']));
    take(best(['classic', 'puncher']));
    take(best(['tt']));
    for (const it of t.riders) take(it);
    return out.map((x) => x.id);
  }

  /* ---------- plans ---------- */

  const TYPE_ROLE = { stage: 'captain', climber: 'climber', classic: 'captain', puncher: 'captain', sprinter: 'sprinter', tt: 'captain', domestique: 'captain' };

  /**
   * Plans par défaut d'une équipe : le meilleur est le leader (d'après son type) ; derrière un sprinteur, un poisson pilote et des lanceurs (les
   * rouleurs, puncheurs et classiques) ; derrière un autre leader, un protecteur (le meilleur équipier), un baroudeur et des équipiers.
   * items : éléments de pros.js. Renvoie {id: rôle}.
   */
  function defaultPlans(items) {
    const list = items.slice().sort((a, b) => b.pro.level - a.pro.level || b.pro.wkg - a.pro.wkg), plans = {};
    if (!list.length) return plans;
    const lead = list[0];
    plans[lead.id] = TYPE_ROLE[lead.pro.type] || 'captain';
    const rest = list.slice(1), free = () => rest.filter((x) => !plans[x.id]);
    const first = (types) => free().find((x) => types.includes(x.pro.type));
    if (plans[lead.id] === 'sprinter') {
      if (rest.length >= 5) { const p = first(['classic', 'puncher', 'sprinter']) || free()[0]; if (p) plans[p.id] = 'pilot'; }
      const nLo = clamp(Math.floor((free().length + 1) / 2), 1, 3);
      for (let k = 0; k < nLo && free().length > 1; k++) { const x = first(['tt', 'classic', 'puncher', 'domestique']) || free()[0]; plans[x.id] = 'leadout'; }
    } else {
      const p = first(['domestique', 'tt']) || free()[free().length - 1];
      if (p) plans[p.id] = 'protector';
      const b = first(['classic', 'puncher']);
      if (b && free().length > 1) plans[b.id] = 'baroudeur';
      const sp = first(['sprinter']);
      if (sp) plans[sp.id] = 'rouleur';            // un sprinteur dans une équipe de leader : il mène, il ne lance pas
      for (const x of free().filter((y) => y.pro.type === 'tt')) plans[x.id] = 'rouleur';
    }
    for (const x of rest) if (!plans[x.id]) plans[x.id] = 'domestique';
    return plans;
  }

  /** Description d'équipe pour la stratégie ({ambition, leader, riders}) : le chef de file est le premier de la liste au rôle de leader. */
  function layoutFor(ids, plans) {
    const role = (id) => (ROLE_IDS.includes(plans[id]) ? plans[id] : 'domestique');
    const leader = ids.find((id) => LEADER_ROLES.includes(role(id))) || ids.find((id) => role(id) === 'baroudeur') || ids[0];
    return { ambition: AMBITION[role(leader)] || 'win', leader, riders: ids.map((id) => ({ id, role: role(id) })) };
  }

  /* ---------- configuration ---------- */

  /** Configuration vérifiée : équipe connue, coureurs de cette équipe (dans l'ordre de la liste), plans valides, nombre d'équipes adverses. */
  function normalize(cfg) {
    cfg = cfg || {};
    const t = findTeam(cfg.team), field = ['f', 'm', 'x'].includes(cfg.field) ? cfg.field : '', top = maxOpp(PYR.pros.fieldOf(field, PYR.pros.teamSex(cfg.team)), t && t.id);
    const out = { on: !!cfg.on && !!t, team: t ? t.id : '', riders: [], plans: {}, field, opp: clamp(Math.floor(Number(cfg.opp)), 0, top), size: clamp(Math.floor(Number(cfg.size)), MIN_SIZE, MAX_SIZE) };
    if (!Number.isFinite(Number(cfg.opp))) out.opp = Math.min(9, top);
    if (!Number.isFinite(Number(cfg.size))) out.size = 8;
    if (!t) return out;
    const valid = new Set(t.riders.map((x) => x.id));
    out.riders = (Array.isArray(cfg.riders) ? cfg.riders : []).filter((id, i, a) => valid.has(id) && a.indexOf(id) === i).slice(0, MAX_OWN);
    if (!out.riders.length) out.riders = defaultSelection(t.id, 8);
    const items = out.riders.map((id) => t.riders.find((x) => x.id === id));
    const def = defaultPlans(items);
    const given = cfg.plans && typeof cfg.plans === 'object' ? cfg.plans : {};
    for (const id of out.riders) out.plans[id] = ROLE_IDS.includes(given[id]) ? given[id] : def[id];
    // l'opposition ne dépasse pas la taille maximale du peloton
    while (out.opp > 0 && out.riders.length + out.opp * out.size > MAX_FIELD) out.opp--;
    return out;
  }

  /* ---------- course ---------- */

  /**
   * Remplit une course (race.create) : l'équipe du joueur, puis les équipes adverses tirées au hasard (graine de la course), chacune avec ses
   * meilleurs coureurs et une ambition adaptée au parcours. opts : {cfg (voir normalize), rider (kit : position, casque…), bike, v0, controlled (id du coureur piloté)}.
   * Les coureurs sont des coureurs virtuels (stratégies) ; celui qui est piloté passe sous le contrôle du joueur. Renvoie
   * {teams: [{index, id, name, color, sex, own, ids}], own: [coureurs], controlled}.
   */
  function populate(race, opts) {
    const Race = PYR.race, Strat = PYR.strategy, Pr = PYR.pros;
    const cfg = normalize(Object.assign({}, opts.cfg, { on: true }));
    const mine = findTeam(cfg.team);
    if (!mine) throw new Error(trad('Équipe inconnue : ') + cfg.team);
    const rnd = PYR.util.mulberry32((race.seed ^ 0x6a09e667) >>> 0), phyRnd = PYR.util.mulberry32((race.seed ^ 0x51ed270b) >>> 0);
    // équipes adverses : tirage de la graine dans le peloton choisi, puis leurs meilleurs coureurs
    const others = draw(Pr.fieldOf(cfg.field, mine.sex), mine.id, rnd);
    const field = [{ team: mine, own: true, items: cfg.riders.map((id) => mine.riders.find((x) => x.id === id)), plans: cfg.plans }];
    for (const t of others.slice(0, cfg.opp)) {
      const items = t.riders.slice(0, cfg.size);
      if (items.length >= 2) field.push({ team: t, own: false, items });
    }
    const info = [], layout = { teams: [], solo: [] };
    field.forEach((f, index) => {
      const ids = [];
      for (const it of f.items) {
        const r = Race.addPro(race, it, { rider: opts.rider, bike: opts.bike, v0: opts.v0, id: it.id, color: f.team.color, bot: { teamId: f.team.id } }, race.rnd, phyRnd);
        r.teamId = f.team.id; r.teamName = f.team.name; r.teamIndex = index; r.own = f.own;
        ids.push(it.id);
      }
      info.push({ index, id: f.team.id, name: f.team.name, color: f.team.color, sex: f.team.sex, own: f.own, ids });
      // l'équipe du joueur suit les plans qu'il a choisis ; les autres choisissent le leur d'après le parcours et leurs coureurs (strategy.js)
      layout.teams.push(f.own ? layoutFor(ids, f.plans) : { auto: ids });
    });
    Strat.init(race, layout);
    const own = info[0].ids.map((id) => race.riders.find((r) => r.id === id));
    const pick = own.find((r) => r.id === opts.controlled) || own.find((r) => r.id === layout.teams[0].leader) || own[0];
    Race.takeControl(race, pick);
    race.teamGame = { teams: info, cfg, mine: mine.id };
    return { teams: info, own, controlled: pick };
  }

  /** Passe le pilotage à un autre coureur de l'équipe (le précédent reprend son plan de coureur virtuel). Renvoie le coureur piloté, ou null. */
  function switchTo(race, id, opts) {
    const tg = race.teamGame, Race = PYR.race;
    if (!tg) return null;
    const r = race.riders.find((x) => x.id === id && x.own);
    if (!r) return null;
    if (r.human) return r;
    // keep (Course 3D) : celui qu'on quitte garde sa tactique et son effort, sous forme d'ordre (race.giveOrder)
    for (const o of race.riders) if (o.own && o.human) Race.releaseControl(race, o, !!(opts && opts.keep));
    r.order = null; // le coureur qu'on pilote n'obéit plus qu'au joueur
    return Race.takeControl(race, r);
  }

  /** Coureur piloté actuellement. */
  const controlled = (race) => race.riders.find((r) => r.own && r.human) || null;

  /** Donne un autre plan (rôle) à un coureur de l'équipe du joueur, en course : l'équipe est reformée avec les nouveaux rôles. */
  function setPlan(race, id, role) {
    const tg = race.teamGame;
    if (!tg || !ROLE_IDS.includes(role)) return false;
    const mine = tg.teams[0];
    if (!mine.ids.includes(id)) return false;
    tg.cfg.plans[id] = role;
    PYR.strategy.setTeamRoles(race, 0, layoutFor(mine.ids, tg.cfg.plans));
    return true;
  }

  /** Plan (rôle) d'un coureur de l'équipe du joueur. */
  const planOf = (race, id) => (race.teamGame ? race.teamGame.cfg.plans[id] || null : null);

  /**
   * Classement par équipes : somme des temps de leurs trois premiers arrivés (comme au Tour). Les équipes qui n'ont pas trois arrivés ne sont
   * pas classées au temps : elles suivent, rangées par nombre d'arrivés puis par distance moyenne parcourue de leurs trois premiers.
   * Renvoie [{id, name, color, own, time (s, ou null), finished, rank}].
   */
  function teamStandings(race) {
    const tg = race.teamGame;
    if (!tg) return [];
    const L = race.course.length;
    const rows = tg.teams.map((t) => {
      const rs = t.ids.map((id) => race.riders.find((r) => r.id === id)).filter(Boolean);
      const fin = rs.filter((r) => r.finished).map((r) => r.time).sort((a, b) => a - b);
      const dist = rs.map((r) => (r.finished ? L : r.st.s)).sort((a, b) => b - a).slice(0, 3);
      return { id: t.id, name: t.name, color: t.color, own: t.own, finished: fin.length, time: fin.length >= 3 ? fin[0] + fin[1] + fin[2] : null, dist: dist.reduce((s, x) => s + x, 0) };
    });
    rows.sort((a, b) => {
      if (a.time !== null && b.time !== null) return a.time - b.time;
      if (a.time !== null) return -1;
      if (b.time !== null) return 1;
      return b.finished - a.finished || b.dist - a.dist;
    });
    rows.forEach((r, i) => { r.rank = i + 1; delete r.dist; });
    return rows;
  }

  PYR.teamGame = {
    MAX_OWN, MIN_SIZE, MAX_SIZE, MAX_TEAMS, MAX_FIELD, maxOpp, squads, lineup, ROLE_CHOICES, ROLE_IDS, LEADER_ROLES,
    roleLabel, teams, findTeam, defaultSelection, defaultPlans, layoutFor, normalize, populate, switchTo, controlled, setPlan, planOf, teamStandings,
  };
})(globalThis.PYR = globalThis.PYR || {});
