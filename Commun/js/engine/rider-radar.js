/* author : Hugo Joudrier-Faure */
/* PaceYourRide — le profil d'un athlète en sept « spécialités », pour un graphique en toile d'araignée (accueil) : grimpeur, sprinteur, rouleur,
 * contre-la-montre, courses par étapes, classiques, puncheur. Chaque score (0 à 100) est calculé à partir de ce que le modèle sait de l'athlète :
 *   - physiologie : courbe de puissance record (FTP, puissance sur 1, 5, 20 min, Pmax), puissance critique, W′ ;
 *   - métabolisme (metabo.js, carte athlète) : VO₂max, proportion de fibres lentes, oxydation des lipides, pouvoir tampon ;
 *   - aérodynamique : le CdA du corps (taille, poids) en position route et en position contre-la-montre, d'où les watts par m² de CdA ;
 *   - poids : les watts par kilo (la montée) et la puissance absolue (le plat, le vent).
 * L'échelle dépend de la catégorie de l'athlète (Pro, Élite, 1ʳᵉ à 4ᵉ catégorie, Loisir : DIVISIONS, d'après ses watts par kilo) : un score de 100 est le
 * meilleur d'une catégorie dans cette spécialité, pas du peloton. Les scores sont des repères relatifs (une spécialité n'exclut pas les autres) : un grimpeur léger a un faible score de rouleur, un rouleur lourd un faible score de
 * grimpeur, un leader de grand tour est bon presque partout.
 *   const r = PYR.riderRadar.scores(rider);   // { scores: { climb, sprint, flat, tt, stage, classic, punch }, metrics, best: [ids triés], profile }
 * Pure (testée sous Node) : aucune interface. */
(function (PYR) {
  'use strict';

  /** Spécialités, dans l'ordre des branches du graphique (en partant du haut, dans le sens des aiguilles d'une montre). */
  const CATEGORIES = [
    { id: 'climb', label: trad('Grimpeur'), short: trad('Grimpeur'), info: trad('Watts par kilo à 5 min, 20 min et 1 h, VO₂max.') },
    { id: 'sprint', label: trad('Sprinteur'), short: 'Sprint', info: trad('Puissance sur 5, 15 et 30 s, sur 1 min (approche du sprint), W′, fibres rapides.') },
    { id: 'flat', label: 'Rouleur', short: 'Rouleur', info: trad('Puissance absolue et watts par m² de CdA en position route, endurance.') },
    { id: 'tt', label: trad('Contre-la-montre'), short: trad('CLM'), info: trad('Watts par m² de CdA en position chrono, puissance à 20–60 min.') },
    { id: 'stage', label: trad('Courses par étapes'), short: trad('Étapes'), info: trad('Montée, chrono et récupération : fibres lentes, lipides, VO₂max.') },
    { id: 'classic', label: trad('Classiques'), short: trad('Classiques'), info: trad('Puissance absolue, Pmax, W′, aérodynamisme, endurance.') },
    { id: 'punch', label: 'Puncheur', short: 'Puncheur', info: trad('Efforts de 1 à 5 min : puissance par kilo, W′, pouvoir tampon.') },
  ];

  const STRETCH_LO = 30, STRETCH_HI = 98;
  /** Score moyen du peloton World Tour (pros.js) dans chaque spécialité : la spécialité d'un athlète est celle où il s'en détache le plus. */
  const REF = { climb: 61, sprint: 59, flat: 66, tt: 61, stage: 60, classic: 62, punch: 65 };
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  /**
   * Catégories de niveau (du plus haut au plus bas), avec le rapport minimal de l'athlète au niveau « classe mondiale » de Coggan et Allen
   * (benchmarks.js : 60 % de la FTP et 40 % de la puissance sur 5 min, rapportées au poids ; ni le sprint ni la durée d'un effort ne comptent : la catégorie est un niveau d'endurance et de PMA) et le facteur rho par lequel on réduit les échelles du graphique
   * (le centre de la catégorie rapporté à celui du peloton World Tour, dont les échelles sont celles du code ci-dessous). Les seuils prolongent ceux de
   * Coggan : « exceptionnel » (pro continental, élite nationale) ≈ 0,91, « excellent » (catégorie 1) ≈ 0,82, « très bon » (catégorie 2) ≈ 0,735…
   */
  const DIVISIONS = [
    { id: 'pro', label: 'Pro (World Tour)', full: 'Pro World Tour', short: 'Pro', min: 0.91, rho: 1.0 },
    { id: 'elite', label: trad('Élite'), full: trad('Élite nationale / pro continental'), short: trad('Élite'), min: 0.85, rho: 0.92 },
    { id: 'cat1', full: trad('1ʳᵉ catégorie'), label: trad('1ʳᵉ catégorie'), short: trad('1ʳᵉ cat.'), min: 0.78, rho: 0.85 },
    { id: 'cat2', full: trad('2ᵉ catégorie'), label: trad('2ᵉ catégorie'), short: trad('2ᵉ cat.'), min: 0.70, rho: 0.77 },
    { id: 'cat3', full: trad('3ᵉ catégorie'), label: trad('3ᵉ catégorie'), short: trad('3ᵉ cat.'), min: 0.61, rho: 0.68 },
    { id: 'cat4', full: trad('4ᵉ catégorie (cyclosportif)'), label: trad('4ᵉ catégorie'), short: trad('4ᵉ cat.'), min: 0.52, rho: 0.59 },
    { id: 'leisure', label: trad('Loisir'), full: trad('Loisir'), short: trad('Loisir'), min: 0, rho: 0.47 },
  ];

  /** x ramené de [lo, hi] à [0, 100]. */
  const sc = (x, lo, hi) => 100 * clamp((x - lo) / (hi - lo), 0, 1);
  /** Moyenne pondérée de [poids, score]. */
  const mix = (...parts) => { let w = 0, s = 0; for (const [k, v] of parts) { w += k; s += k * v; } return s / w; };

  /** Rapport femmes / hommes de chaque mesure dans le peloton World Tour (pros.js) : les échelles des scores sont celles des hommes, une femme y est lue parmi les femmes. */
  const FEMALE = { ftp: 0.718, ftpKg: 0.878, p20: 0.714, p20Kg: 0.873, p5Kg: 0.862, p1Kg: 0.830, p1: 0.678, p30s: 0.665, p15s: 0.654, p5s: 0.644, pmax: 0.638, pmaxKg: 0.781,
    wPrime: 0.619, wPrimeKg: 0.759, vo2: 0.863, slow: 0.984, buffer: 0.957, wCdaRoad: 0.803, wCdaTT: 0.803, wCdaSprint: 0.733 };
  /** Les mesures d'une femme, ramenées à l'échelle des hommes. */
  const among = (rider, m) => (rider && rider.sex === 'f' ? Object.assign({}, m, Object.fromEntries(Object.keys(FEMALE).map((k) => [k, m[k] / FEMALE[k]]))) : m);

  /** Mesures dont les scores sont tirés (voir en tête de fichier). */
  function metrics(rider) {
    const r = rider || {};
    const kg = Number(r.weight) > 0 ? Number(r.weight) : 72;
    const a = PYR.physio.buildAthlete(r);
    let card = null;
    try { card = PYR.metabo ? PYR.metabo.card(r, a).values : null; } catch (e) { card = null; }
    const m = {
      kg,
      ftp: a.ftp, ftpKg: a.ftp / kg,
      p20: a.mmp(1200), p20Kg: a.mmp(1200) / kg,
      p5Kg: a.mmp(300) / kg, p1Kg: a.mmp(60) / kg, p1: a.mmp(60), p30s: a.mmp(30), p15s: a.mmp(15), p5s: a.mmp(5),
      pmax: a.pmax, pmaxKg: a.pmax / kg,
      wPrime: a.w0 / 1000, wPrimeKg: a.w0 / 1000 / kg,
      cp: a.cp, cpKg: a.cp / kg, cp1: Math.min(0.95 * a.cp, card ? card.cp1 : 0.75 * a.cp),
      vo2: card ? card.vo2max : 0, slow: card ? card.fI : 55, buffer: card ? card.buffer : 1,
    };
    // CdA du corps seul (taille, poids ; ou valeurs saisies sur la page Athlète), sans vélo ni tenue : route, sprint (hors selle) et chrono
    const c = PYR.physics.bodyCda(r);
    m.cdaRoad = c.road; m.cdaSprint = c.sprint; m.cdaTT = c.tt;
    m.cpCda = a.cp / m.cdaRoad;                // ce que montre la fiche
    m.wCdaRoad = a.ftp / m.cdaRoad; m.wCdaTT = a.ftp / m.cdaTT;
    m.wCdaSprint = m.p15s / m.cdaSprint;       // la puissance sur 15 s par m² de CdA : à puissance égale, un petit gabarit sprinte plus vite
    return m;
  }

  /**
   * Les valeurs écrites sur la fiche d'un athlète, rang par rang : [[clé, nom, valeur], …]. Le gabarit va au-dessus de la toile, les puissances dessous. m : metrics(rider).
   * CP1 : le premier seuil (saisi, sinon estimé) ; CP2 : la puissance critique, en watts, par kilo et par m² de CdA (corps seul, position route).
   */
  function facts(rider, m) {
    const f = PYR.util.fmt, born = PYR.util.ageFrom(rider.birthDate), age = born !== null ? born : Number(rider.age) || 0, cm = Number(rider.height) || 0;
    return [
      [['age', trad('Âge'), age ? trad`${age} ans` : '—'], [trad('taille'), trad('Taille'), cm ? `${f(cm, 0)} cm` : '—'], [trad('poids'), trad('Poids'), `${f(m.kg, m.kg % 1 ? 1 : 0)} kg`]],
      [['cp', 'CP2', `${f(m.cp, 0)} W`], ['wprime', 'W′', `${f(m.wPrime, 1)} kJ`], ['pmax', 'Pmax', `${f(m.pmax, 0)} W`]],
      [['wkg', 'CP2', `${f(m.cpKg, 2)} W/kg`], ['cda', 'CP2', `${f(m.cpCda, 0)} W/CdA`]],
      [['cp1', 'CP1', `${f(m.cp1, 0)} W`], ['ftp', 'FTP', `${f(m.ftp, 0)} W`]],
    ];
  }

  /**
   * Catégorie de l'athlète d'après ses watts par kilo (FTP et 5 min) rapportés aux seuils « classe mondiale » de benchmarks.js (selon son
   * sexe). Renvoie { division (une entrée de DIVISIONS), ratio }.
   */
  function division(rider, m) {
    m = m || metrics(rider);
    const B = PYR.bench, sex = rider && rider.sex === 'f' ? 'f' : 'm';
    let ratio;
    if (B && B.thresholds) {
      const t = (e) => B.thresholds(sex, e)[0];
      ratio = 0.6 * (m.ftpKg / t('ftp')) + 0.4 * (m.p5Kg / t('p300'));
    } else ratio = m.ftpKg / (sex === 'f' ? 5.36 : 6.04);
    return { division: DIVISIONS.find((d) => ratio >= d.min) || DIVISIONS[DIVISIONS.length - 1], ratio };
  }

  /**
   * Scores de l'athlète (0–100) dans chaque spécialité, par rapport à sa catégorie et à son sexe : les échelles sont celles du peloton World Tour réduites du facteur
   * de la catégorie (division), pour que le graphique montre les forces et les faiblesses d'un coureur parmi ses pairs, pas son niveau absolu.
   * rider : le profil au format de la bibliothèque (poids, taille, FTP, records, carte physio…). rider.division : catégorie choisie sur la page Athlète (identifiant de DIVISIONS ; vide : automatique) ; opts.worldTour : coureur du World Tour (catégorie Pro,
   * quelle que soit sa puissance, sauf catégorie choisie). Renvoie { scores, division, chosen (vrai si la catégorie vient du profil), auto (la catégorie des watts par kilo), ratio, metrics, best (identifiants triés de la spécialité qui se détache le plus de la
   * moyenne à la moins marquée), profile (libellé de la première) }.
   */
  function scores(rider, opts) {
    const raw = metrics(rider), m = among(rider, raw);
    const d = division(rider, raw);
    // catégorie : celle choisie sur la page Athlète (rider.division), sinon Pro pour un coureur du World Tour, sinon celle que donnent les watts par kilo
    const chosen = DIVISIONS.find((x) => x.id === (rider && rider.division));
    const div = chosen || (opts && opts.worldTour ? DIVISIONS[0] : d.division);
    const k = div.rho, kv = Math.pow(k, 0.6);
    // échelles du peloton pro (5ᵉ centile moins une marge, 95ᵉ centile) ramenées à la catégorie : puissances × k, VO₂max × k^0,6 ; les fibres lentes et le
    // pouvoir tampon sont des qualités de l'athlète, pas de son niveau : leurs échelles ne changent pas
    const S = (x, lo, hi) => sc(x, lo * k, hi * k);
    const V = (x, lo, hi) => sc(x, lo * kv, hi * kv);
    // la puissance de sprint dépend moins de la catégorie que celle d'endurance (un amateur sprinte à 1 100–1 400 W, un pro à 1 500–2 000 W) : k^0,45
    const ks = Math.pow(k, 0.45), Q = (x, lo, hi) => sc(x, lo * ks, hi * ks);
    // endurance : fibres lentes (la fatigue d'une longue étape, la récupération d'un jour à l'autre) et VO₂max
    const endurance = mix([0.7, sc(m.slow, 34, 70)], [0.3, V(m.vo2, 65, 87)]);
    const climb = mix([0.5, S(m.ftpKg, 3.8, 6.6)], [0.25, S(m.p5Kg, 5.1, 7.8)], [0.15, S(m.p20Kg, 4.4, 7.1)], [0.1, V(m.vo2, 57, 87)]);
    // sprint : de la pointe (5 s) au sprint long (15, 30 s) et à la séquence d'approche (1 min : rouler vite pour se placer) ; la Pmax d'une seconde n'y compte plus.
    // La puissance sur 15 s par m² de CdA en position sprint s'y ajoute : à puissance égale, un petit gabarit sprinte plus vite qu'un grand
    const sprint = mix([0.18, Q(m.p5s, 258, 1615)], [0.22, Q(m.p15s, 300, 1302)], [0.16, Q(m.p30s, 321, 1052)], [0.12, Q(m.p1, 333, 824)], [0.20, Q(m.wCdaSprint, 1464, 3649)], [0.04, Q(m.wPrime, 0, 30)], [0.08, sc(100 - m.slow, 5, 54)]);
    const flat = mix([0.4, S(m.wCdaRoad, 965, 1462)], [0.3, S(m.ftp, 140, 465)], [0.15, S(m.p20, 120, 505)], [0.15, endurance]);
    const tt = mix([0.55, S(m.wCdaTT, 1200, 1817)], [0.2, S(m.ftp, 140, 465)], [0.15, S(m.p20Kg, 4.4, 7.1)], [0.1, endurance]);
    const stage = mix([0.4, climb], [0.2, tt], [0.25, endurance], [0.15, S(m.ftpKg, 3.8, 6.6)]);
    const classic = mix([0.25, S(m.ftp, 140, 465)], [0.2, Q(m.pmax, 300, 1900)], [0.15, Q(m.wPrime, 0, 30)], [0.2, S(m.wCdaRoad, 965, 1462)], [0.2, endurance]);
    const punch = mix([0.25, S(m.p1Kg, 6.0, 10.7)], [0.35, S(m.p5Kg, 5.1, 7.8)], [0.2, Q(m.wPrimeKg, 0.05, 0.39)], [0.1, sc(m.buffer, 0.7, 1.29)], [0.1, Q(m.pmaxKg, 8, 24.4)]);
    const out = { climb, sprint, flat, tt, stage, classic, punch };
    // le peloton occupe le haut de l'échelle ; on étire de 30 à 98 vers 0 à 100 pour que les forces et les faiblesses d'un athlète se voient
    for (const id of Object.keys(out)) out[id] = Math.round(clamp((out[id] - STRETCH_LO) / (STRETCH_HI - STRETCH_LO), 0, 1) * 100);
    const best = CATEGORIES.map((c) => c.id).sort((x, y) => (out[y] - REF[y]) - (out[x] - REF[x]));
    return { scores: out, division: div, chosen: !!chosen, auto: d.division, ratio: d.ratio, metrics: raw, best, profile: CATEGORIES.find((c) => c.id === best[0]).label };
  }

  PYR.riderRadar = { facts, CATEGORIES, DIVISIONS, REF, scores, division, metrics, sc };
})(globalThis.PYR = globalThis.PYR || {});
