/* author : Hugo Joudrier-Faure */
/* Wattlas — maillots d'équipe que le joueur peut porter : les équipes du World Tour d'aujourd'hui (pros.js) et celles d'hier, toutes dans la même
 * liste : chacun porte celui qu'il veut.
 * Ici, le nom, les années et la couleur ; le dessin en 3D est dans VirtualRide3DRealiste/monde/js/team-kits.js (aujourd'hui) et team-kits-retro.js
 * (hier), l'image de l'écran de choix dans Commun/img/materiel/maillots/<code>.webp (monde/tools/images-maillots.js).
 * Années : celles où ce nom a couru ; couleurs et motifs à l'œil, sans logo (sources : VirtualRide3DRealiste/monde/TECHNIQUES.md). */
(function (PYR) {
  'use strict';

  /** Équipes d'hier, de la plus ancienne à la plus récente : code | nom | années | couleur. */
  const PAST = `
MOLTENI|Molteni|1958 – 1976|#e07a2c
PEUGEOT|Peugeot-BP-Michelin|1963 – 1986|#e4e4e0
FAEMA|Faema|1968 – 1970|#c8202c
BROOKLYN|Brooklyn|1973 – 1977|#23479c
RALEIGH|TI-Raleigh|1974 – 1983|#d3202c
RENAULT|Renault-Elf-Gitane|1978 – 1985|#f4c51c
KELME|Kelme|1980 – 2006|#1f8f4c
VIECLAIRE|La Vie Claire|1984 – 1991|#e0342c
CARRERA|Carrera Jeans|1984 – 1996|#2f55a8
ZVET|Z|1987 – 1992|#6fa8e0
ONCE|ONCE|1989 – 2003|#f7d417
TELEKOM|Team Telekom|1991 – 2003|#e2077a
MAPEI|Mapei|1993 – 2002|#3a63c0
RABOBANK|Rabobank|1996 – 2012|#ef7a1f
SAECO|Saeco|1996 – 2004|#d8171f
USPOSTAL|US Postal Service|1996 – 2004|#20386e
MERCATONE|Mercatone Uno|1997 – 2003|#f6d21f
EUSKALTEL|Euskaltel-Euskadi|1998 – 2013|#f26a1b
PHONAK|Phonak|2000 – 2006|#b7cf2a
CSC|CSC|2001 – 2008|#c81a26
LIQUIGAS|Liquigas|2005 – 2012|#7fc241
BMC|BMC Racing Team|2007 – 2018|#d21f26
AGDEUX|AG2R La Mondiale|2008 – 2020|#58b4dc
CERVELO|Cervélo TestTeam|2009 – 2010|#2a2b30
SKY|Team Sky|2010 – 2019|#1d1f24
HIGHROAD|HTC-Highroad|2011|#eceae2
EUROPCAR|Europcar|2011 – 2015|#1f7a3c
LULULEMON|Specialized-lululemon|2012 – 2014|#33343a
ORICAAIS|Orica-AIS|2012 – 2016|#1f4a8c
RABOLIV|Rabo-Liv|2012 – 2016|#f0832b
BOELS|Boels-Dolmans|2013 – 2020|#f0701e
WIGGLE|Wiggle High5|2016 – 2018|#f58220
SUNWEB|Team Sunweb|2017 – 2020|#e6e5e1
WAOWDEALS|WaowDeals|2018|#37b64a
MITCHELTON|Mitchelton-Scott|2018 – 2020|#f2d51c
BIGLA|Bigla|2019|#25b3b0
CCCLIV|CCC-Liv|2019 – 2020|#f2601c
TREKSEGA|Trek-Segafredo|2019 – 2022|#3f78c4
JUMBO|Jumbo-Visma|2019 – 2023|#f6c60d
SDWORX|SD Worx|2021 – 2022|#7a2a6e
`.trim().split('\n').map((l) => { const [code, name, years, color] = l.split('|'); return { code, name, years, color, past: true }; });

  const bare = (s) => s.replace(/ \((?:femmes|women)\)$/, '');
  /** Équipes de pros.js qui portent exactement le maillot d'une autre de la même maison : une seule suffit dans la liste. */
  const SAME = { LTW: 'LTK', TVW: 'TVL', PPW: 'TPP', UXW: 'UXM' };
  let memo = null;
  /** Les équipes d'aujourd'hui, par ordre alphabétique : celles de pros.js, sous le même code. */
  function now() {
    const Pr = PYR.pros; if (!Pr) return [];
    if (!memo) memo = Object.keys(Pr.TEAMS).map((code) => ({ code, name: bare(Pr.TEAMS[code]), years: '', color: Pr.TEAM_COLORS[code].toLowerCase(), past: false })).sort((a, b) => a.name.localeCompare(b.name));
    return memo;
  }
  const all = () => now().concat(PAST);
  /** Maillots à proposer, d'hier ou d'aujourd'hui. */
  const list = (past) => (past ? PAST : now().filter((x) => !SAME[x.code]));
  const find = (code) => (code && all().find((x) => x.code === code)) || null;
  /** Le code, s'il existe, sinon ''. */
  const valid = (code) => (typeof code === 'string' && find(code) ? code : '');
  const color = (code) => { const x = find(code); return x ? x.color : ''; };
  const image = (code) => `${PYR.root || ''}Commun/img/materiel/maillots/${code}.webp`;

  PYR.maillots = { PAST, list, find, valid, color, image, all };
})(globalThis.PYR = globalThis.PYR || {});
