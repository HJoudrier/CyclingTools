/* author : Hugo Joudrier-Faure */
/* Wattlas — un athlète à partir d'un profil (grimpeur, sprinteur…) et d'un niveau de 0 à 100 : ses puissances, sa courbe record et sa carte physiologique.
 * Les profils sont ceux des coureurs du World Tour (pros.js, TYPES) : 100 est le meilleur du monde dans ce profil. En dessous, tout ne baisse pas pareil :
 * l'endurance suit le niveau, la réserve W′ un peu moins, la VO₂max encore moins, et le sprint deux fois moins (un amateur sprinte à 1 100 W, un pro à 1 700 W).
 *   const F = PYR.forge;
 *   F.make({ sex, age, weight, height, type, level }) → les champs d'un `rider` : ftp, cp, wPrime, pmax, records, physio, gut ;
 *   F.remake(rider, was, now) → make(now), sans perdre ce qui a été réglé à la main depuis make(was) ;  F.tune(rider, champ, valeur) → une seule puissance changée ;
 *   F.powers(rider, { ftp, wPrime, pmax }) → les mêmes puissances posées à la main ;  F.guess(rider) → { type, level, exact } ;  F.label(type, sexe).
 * Pure (tests/forge.test.js). */
(function (PYR) {
  'use strict';

  const P = PYR.pros;
  const LOW = 0.34;                                            // part des watts par kilo du meilleur au niveau 0 (≈ 2 W/kg : quelqu'un qui débute)
  const IDS = ['climber', 'puncher', 'stage', 'classic', 'tt', 'sprinter', 'domestique'];
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), r1 = (x) => Math.round(x * 10) / 10;
  const typeOf = (type, sex) => (sex === 'f' ? P.womenType(type) : P.TYPES[type]);
  const label = (type, sex) => (type === 'domestique' ? (sex === 'f' ? trad('Équipière') : trad('Équipier')) : type === 'tt' ? (sex === 'f' ? trad('Rouleuse') : 'Rouleur') : typeOf(type, sex).label);
  const share = (level) => LOW + (1 - LOW) * clamp(Number(level) || 0, 0, 100) / 100;

  /** Courbe record tirée des quatre nombres du modèle. */
  function records(cp, wPrime, pmax, ftp) {
    const f = P.curve(cp, wPrime * 1000, pmax, ftp), out = {};
    for (const d of P.DURATIONS) out[d] = Math.round(f(d));
    return out;
  }

  function make(o) {
    const ty = typeOf(o.type, o.sex), w = Number(o.weight), k = share(o.level), burst = Math.pow(k, 0.5), pro = clamp((k - 0.82) / 0.18, 0, 1);
    const cp = Math.round(ty.cp[1] * k * w), pmax = Math.round(ty.pm[1] * burst * w), wPrime = r1(ty.wp[1] * Math.pow(k, 0.85) * w), ftp = Math.round(cp * ty.ftp), physio = {};
    for (const x of P.PHYSIO_KEYS) physio[x] = '';
    const mid = (r) => r[0] + (r[1] - r[0]) * pro;
    Object.assign(physio, { cp1: Math.round(cp * ty.cp1), vo2max: r1(ty.vo2[1] * Math.pow(k, 0.6)), fI: Math.round(mid(ty.fI)), hrRest: Math.round(ty.hr[1] + (ty.hr[0] - ty.hr[1]) * pro + (1 - k) * 24),
      hrMax: Math.round(208 - 0.7 * (Number(o.age) || 35)), buffer: Math.round(mid(ty.buf) * 100) / 100 });
    return { ftp, cp, wPrime, pmax, records: records(cp, wPrime, pmax, ftp), physio, gut: k > 0.85 ? 1 : 0 };
  }

  const none = (v) => v === '' || v === null || v === undefined;
  /** Comme make(now), en gardant de la carte physiologique ce que le profil ne fixe pas, et ce qui a été réglé à la main depuis make(was) (null : le profil remplace ce qu'il fixe, sauf les fréquences cardiaques, qui se mesurent). */
  function remake(rider, was, now) {
    const m = make(now), p = was ? make(was) : null, old = rider.physio || {};
    for (const k of P.PHYSIO_KEYS) if (none(m.physio[k]) ? !none(old[k]) : p ? String(none(old[k]) ? '' : old[k]) !== String(p.physio[k]) : (k === 'hrRest' || k === 'hrMax') && !none(old[k])) m.physio[k] = none(old[k]) ? '' : old[k];
    if (p && Number(rider.gut) !== p.gut) m.gut = Number(rider.gut) || 0;
    return m;
  }

  /** Limites des puissances réglées à la main. */
  const LIMITS = { ftp: [50, 600], wPrime: [3, 50], pmax: [200, 2600] };
  /** Puissances posées à la main : celles qui manquent gardent la valeur du coureur. La puissance maximale reste au-dessus du seuil. */
  function powers(rider, set) {
    const a = PYR.physio.buildAthlete(rider), v = (k, d) => (Number(set[k]) > 0 ? clamp(Number(set[k]), ...LIMITS[k]) : d);
    const ftp = Math.round(v('ftp', a.ftp)), cp = Math.round(a.cp * ftp / a.ftp), wPrime = r1(v('wPrime', a.w0 / 1000)), pmax = Math.round(Math.max(v('pmax', a.pmax), cp * 1.3));
    const physio = Object.assign({}, rider.physio);
    if (Number(physio.cp1) > 0) physio.cp1 = Math.round(physio.cp1 * ftp / a.ftp);
    if (Number(physio.vo2max) > 0) physio.vo2max = r1(physio.vo2max * Math.pow(ftp / a.ftp, 0.6));
    return { ftp, cp, wPrime, pmax, records: records(cp, wPrime, pmax, ftp), physio };
  }

  /** Vrai quand la courbe record est celle des quatre nombres du modèle, et non des efforts réels. */
  function modelled(rider) {
    if (![rider.cp, rider.wPrime, rider.pmax, rider.ftp].every((x) => Number(x) > 0) || !rider.records) return false;
    const m = records(Number(rider.cp), Number(rider.wPrime), Number(rider.pmax), Number(rider.ftp)), l = Object.keys(m);
    return l.length === Object.keys(rider.records).length && l.every((d) => Math.abs(m[d] - rider.records[d]) <= 1);
  }
  /** Change une puissance (ftp, cp, wPrime ou pmax ; '' : estimée d'après les records). Une courbe du modèle se redessine, des records réels ne bougent pas ;
   *  avec une courbe du modèle, le reste de l'endurance suit la FTP. */
  function tune(rider, key, value) {
    const live = modelled(rider);
    if (none(value) || !live) return { [key]: value };
    if (key === 'ftp') return powers(rider, { ftp: value });
    const r = Object.assign({}, rider, { [key]: value }); r.pmax = Math.max(Number(r.pmax), Math.round(Number(r.cp) * 1.1));
    return { [key]: r[key], pmax: r.pmax, records: records(Number(r.cp), Number(r.wPrime), r.pmax, Number(r.ftp)) };
  }
  /** Les records que donnent les puissances du coureur (saisies ou estimées). */
  function recordsOf(rider) { const a = PYR.physio.buildAthlete(rider); return records(a.cp, a.w0 / 1000, Math.max(a.pmax, a.cp * 1.1), a.ftp); }

  /** Le profil et le niveau qui ressemblent le plus à ce coureur ; exact : il en sort vraiment (ses puissances se recalculent sans rien perdre). */
  function guess(rider) {
    const a = PYR.physio.buildAthlete(rider), w = Number(rider.weight) || 72, slow = Number(rider.physio && rider.physio.fI);
    let best = null;
    for (const type of IDS) {
      const ty = typeOf(type, rider.sex), k = clamp(a.cp / w / ty.cp[1], LOW, 1), level = Math.round((k - LOW) / (1 - LOW) * 100), m = make(Object.assign({}, rider, { weight: w, type, level }));
      const gap = Math.abs(Math.log(a.pmax / m.pmax)) + Math.abs(Math.log(a.w0 / 1000 / m.wPrime)) + (slow > 0 ? Math.abs(slow - m.physio.fI) / 50 : 0);
      const exact = ['ftp', 'cp', 'wPrime', 'pmax'].every((x) => Number(rider[x]) === m[x]) && JSON.stringify(rider.records) === JSON.stringify(m.records);
      if (!best || exact || (!best.exact && gap < best.gap)) best = { type, level, exact, gap };
    }
    return best;
  }

  PYR.forge = { IDS, LIMITS, label, make, remake, powers, modelled, tune, recordsOf, guess };
})(globalThis.PYR = globalThis.PYR || {});
