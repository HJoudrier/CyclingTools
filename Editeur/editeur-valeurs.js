/* author : Hugo Joudrier-Faure */
/* Wattlas, éditeur — toutes les valeurs d'un athlète, rangées par famille : ce que la page d'un athlète montre et modifie, et ce que l'aperçu affiche.
 *   const A = PYR.editeurValeurs;
 *   A.VIEWS : les familles ({ id, name }) ;  A.FIELDS : les valeurs ({ id, view, name, say, unit, min, max, step, list }) ;
 *   A.read(rider) → { id: { v, given } } (given : posée par toi ; sinon estimée d'après le reste) ;  A.write(rider, id, valeur ou '') → ce qui change dans `rider` ;
 *   A.records(rider) → [{ d, name, v, given }] ;  A.setRecord(rider, d, watts ou '') → ce qui change ;  A.show(champ, valeur) → « 176 W ».
 * Les bornes et les estimations sont celles des modèles (metabo.js, physio.js, physics.js). Sans DOM (tests/editeur-valeurs.test.js). */
(function (PYR) {
  'use strict';

  const M = PYR.metabo, U = PYR.util, F = PYR.forge;
  const VIEWS = [{ id: 'puissance', name: trad('Puissance') }, { id: 'coeur', name: trad('Cœur et muscles') }, { id: 'digestion', name: 'Digestion' }, { id: 'chaleur', name: trad('Chaleur et altitude') }, { id: 'aero', name: trad('Aérodynamisme') }];
  const POWER = ['ftp', 'cp', 'wPrime', 'pmax'], CDA = { cdaRoad: 'road', cdaSprint: 'sprint', cdaTT: 'tt' }, SURE = ['ftp', 'weight', 'height', 'gut'];          // SURE : jamais estimées
  const r = (view, id, name, unit, min, max, step, say, more) => Object.assign({ id, view, name, unit, min, max, step, say }, more);
  /** Une valeur de la carte physiologique : ses bornes viennent du modèle. */
  const p = (view, id, name, say, unit) => { const f = M.FIELD[id]; return { id, view, name, say, unit: unit || f.unit, min: f.min, max: f.max, step: f.step, physio: true }; };

  const FIELDS = [
    r('puissance', 'ftp', trad('Seuil (FTP)'), 'W', 50, 600, 1, trad('Ce que l’athlète tient une heure.')),
    r('puissance', 'cp', trad('Puissance critique (PC)'), 'W', 50, 600, 1, trad('Au-dessus, la réserve se vide ; en dessous, elle se remplit.')),
    r('puissance', 'wPrime', trad('Réserve (W′)'), 'kJ', 2, 60, 0.1, trad('Le travail possible au-dessus de la puissance critique.')),
    r('puissance', 'pmax', trad('Puissance maximale'), 'W', 100, 3000, 5, trad('Le pic d’un sprint, sur une seconde.')),
    p('puissance', 'cp1', trad('Premier seuil (SV1)'), trad('Au-dessus, les fibres rapides travaillent et se fatiguent.')),
    p('coeur', 'hrRest', trad('Fréquence cardiaque de repos'), trad('Au réveil, allongé.')),
    p('coeur', 'hrMax', trad('Fréquence cardiaque maximale'), trad('Elle baisse avec l’âge.')),
    p('coeur', 'vo2max', 'VO₂max', trad('L’oxygène que le corps peut consommer.')),
    p('coeur', 'fI', trad('Fibres musculaires lentes'), trad('Beaucoup : endurant. Peu : explosif.')),
    p('coeur', 'buffer', trad('Résistance à l’acidité'), trad('Plus de 1 : il tient mieux les efforts de une à cinq minutes.')),
    p('coeur', 'glyMuscle', trad('Glycogène des muscles'), trad('Le sucre stocké dans les jambes.')),
    r('digestion', 'gut', trad('Intestin en course'), '', 0, 1, 0.5, trad('Les glucides absorbés par heure : 90 g sans entraînement, 120 g très entraîné.'), { list: PYR.fuel.GUT_LEVELS.map((l) => [l.value, l.label]) }),
    p('digestion', 'glyLiver', trad('Glycogène du foie'), trad('Il tient la glycémie ; vide, c’est la fringale.')),
    p('digestion', 'glyFill', trad('Réserves au départ'), trad('90 % après un bon repas la veille.')),
    p('digestion', 'mfo', trad('Graisses brûlées au plus'), trad('Plus il en brûle, plus il épargne son sucre.')),
    p('digestion', 'fatmax', trad('Allure où il en brûle le plus'), trad('En part du premier seuil.'), trad('% du SV1')),
    p('digestion', 'cafHalf', trad('Demi-vie de la caféine'), trad('Le temps pour en éliminer la moitié.')),
    p('chaleur', 'sweatMax', trad('Sueur au plus'), trad('Elle refroidit, mais il faut la boire.')),
    p('chaleur', 'sweatNa', trad('Sel dans la sueur'), trad('Beaucoup : il lui faut du sodium en course.')),
    p('chaleur', 'tcrit', trad('Température critique'), trad('Au-delà, la puissance s’effondre.')),
    p('chaleur', 'heatAcc', trad('Habitude de la chaleur'), trad('100 % après deux semaines au chaud.')),
    p('chaleur', 'altAcc', trad('Habitude de l’altitude'), trad('100 % après plusieurs semaines en altitude.')),
    r('aero', 'weight', trad('Poids'), 'kg', 25, 200, 0.1, trad('Il compte en montée, et un peu dans l’air.')),
    r('aero', 'height', trad('Taille'), 'cm', 120, 230, 1, trad('Avec le poids, elle donne la surface face au vent.')),
    r('aero', 'cdaRoad', trad('CdA sur route'), 'm²', 0.1, 0.8, 0.001, trad('Le corps seul, mains en bas du guidon.')),
    r('aero', 'cdaSprint', trad('CdA au sprint'), 'm²', 0.1, 0.8, 0.001, trad('Le corps seul, debout sur les pédales.')),
    r('aero', 'cdaTT', trad('CdA en contre-la-montre'), 'm²', 0.1, 0.8, 0.001, trad('Le corps seul, sur les prolongateurs.')),
  ];
  const BY = Object.fromEntries(FIELDS.map((f) => [f.id, f]));
  const none = (v) => v === '' || v === null || v === undefined || !Number.isFinite(Number(v));
  const digits = (f) => (f.step < 0.01 ? 3 : f.step < 0.1 ? 2 : f.step < 1 ? 1 : 0);
  const tidy = (f, v) => { const k = Math.pow(10, digits(f)); return Math.round(Math.min(f.max, Math.max(f.min, Number(v))) * k) / k; };
  const show = (f, v) => (f.list ? (f.list.find(([x]) => x === v) || f.list[0])[1] : `${U.fmt(v, Number.isInteger(v) ? 0 : digits(f))} ${f.unit}`);

  function read(rider) {
    const a = PYR.physio.buildAthlete(rider), card = M.card(rider, a), c = PYR.physics.bodyCda(rider), own = { ftp: a.ftp, cp: a.cp, wPrime: a.w0 / 1000, pmax: a.pmax }, out = {};
    for (const f of FIELDS) {
      const raw = f.physio ? (rider.physio || {})[f.id] : rider[f.id];
      const v = f.physio ? card.values[f.id] : f.id in own ? own[f.id] : f.id in CDA ? c[CDA[f.id]] : Number(raw) || (f.id === 'gut' ? 0 : f.id === 'weight' ? 72 : 178);
      out[f.id] = { v: tidy(f, v), given: SURE.includes(f.id) || (!none(raw) && Number(raw) > (f.min > 0 ? 0 : -1)) };
    }
    return out;
  }
  function write(rider, id, value) {
    const f = BY[id], v = none(value) ? (SURE.includes(id) ? read(rider)[id].v : '') : tidy(f, value);
    if (f.physio) return { physio: Object.assign({}, rider.physio, { [id]: v }) };
    return POWER.includes(id) ? F.tune(rider, id, v) : { [id]: v };
  }

  const span = (d) => (d < 60 ? `${d} s` : d < 3600 ? `${U.fmt(d / 60, d % 60 ? 1 : 0)} min` : `${Math.floor(d / 3600)} h${d % 3600 ? ' ' + (d % 3600) / 60 : ''}`);
  function records(rider) {
    const a = PYR.physio.buildAthlete(rider), own = rider.records || {};
    return PYR.physio.DURATIONS.map((d) => { const given = Number(own[d]) > 0; return { d, name: span(d), v: given ? Number(own[d]) : Math.round(a.mmp(d)), given }; });
  }
  function setRecord(rider, d, value) {
    const l = Object.assign({}, rider.records);
    if (none(value) || Number(value) < 10) delete l[d]; else l[d] = Math.round(Math.min(3000, Number(value)));
    return { records: l };
  }

  PYR.editeurValeurs = { VIEWS, FIELDS, BY, SURE, digits, show, read, write, records, setRecord };
})(globalThis.PYR = globalThis.PYR || {});
