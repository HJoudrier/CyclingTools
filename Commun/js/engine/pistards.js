/* author : Hugo Joudrier-Faure */
/* Wattlas — les pistards : coureurs des championnats du monde sur piste 2025 (keirin, course aux points, omnium), et leur équipe nationale.
 *
 * Les noms et les pays viennent des résultats publiés (Wikipédia). Les puissances ne sont PAS des mesures : comme pour le World Tour (pros.js), chaque profil est
 * estimé d'après le type de coureur, son poids et un niveau de 0 à 100 tiré de ses résultats ; quand la taille, le poids ou l'année de naissance ne sont pas
 * connus (champs vides), ce sont ceux du type. Ordres de grandeur : 22 à 25 W/kg de Pmax et 1 100 à 1 250 W sur 30 s chez les sprinteurs mondiaux, 5,5 à
 * 6,2 W/kg de puissance critique chez les poursuiteurs et coureurs d'omnium.
 * Un pistard qui court aussi au World Tour (Tarling, Wiebes…) reste une seule personne : son corps et ses puissances sont ceux de pros.js, relevés là où ses
 * résultats sur piste valent mieux. Un pistard modifié et enregistré
 * dans la bibliothèque sous le même nom remplace son profil d'origine.
 * phys(rider) donne ce que demande piste-course.js : puissances, masse, prise au vent en combinaison, développement. Sans DOM. */
(function (PYR) {
  'use strict';

  /** Pays : nom, puis couleurs du maillot [dominante, détail, troisième]. Aucun logo, aucun écusson. */
  const NATIONS = {
    NED: [trad('Pays-Bas'), '#ff6a13', '#f4f4f1', '#1c3f94'], GBR: [trad('Grande-Bretagne'), '#16244f', '#d5152c', '#f4f4f1'], AUS: [trad('Australie'), '#0f6b46', '#ffcf1a', '#f4f4f1'],
    FRA: ['France', '#1f3fa6', '#f4f4f1', '#e1132c'], GER: [trad('Allemagne'), '#f4f4f1', '#17181b', '#d8121e'], JPN: [trad('Japon'), '#f4f4f1', '#c8102e', '#17213f'],
    ITA: [trad('Italie'), '#1c74d6', '#f4f4f1', '#0b8a4b'], BEL: [trad('Belgique'), '#7db9e8', '#17181b', '#ffcf1a'], ESP: [trad('Espagne'), '#c8102e', '#ffc61a', '#14224a'],
    DEN: [trad('Danemark'), '#c8102e', '#f4f4f1', '#17181b'], NZL: [trad('Nouvelle-Zélande'), '#141517', '#f4f4f1', '#8a8d93'], CAN: ['Canada', '#d5152c', '#f4f4f1', '#17181b'],
    USA: [trad('États-Unis'), '#14224a', '#d5152c', '#f4f4f1'], POL: [trad('Pologne'), '#f4f4f1', '#d5152c', '#d5152c'], CZE: [trad('Tchéquie'), '#d5152c', '#f4f4f1', '#1c3f94'],
    SUI: [trad('Suisse'), '#d5152c', '#f4f4f1', '#f4f4f1'], AUT: [trad('Autriche'), '#f4f4f1', '#d5152c', '#d5152c'], POR: ['Portugal', '#b3122a', '#0b7a45', '#ffcf1a'],
    COL: [trad('Colombie'), '#ffd21a', '#1c3f94', '#c8102e'], TTO: [trad('Trinité-et-Tobago'), '#d5152c', '#17181b', '#f4f4f1'], UKR: ['Ukraine', '#ffd21a', '#1d6fd0', '#1d6fd0'],
    KOR: [trad('Corée du Sud'), '#f4f4f1', '#1c3f94', '#d5152c'], ISR: [trad('Israël'), '#f4f4f1', '#1d6fd0', '#1d6fd0'], LTU: [trad('Lituanie'), '#ffd21a', '#0b7a45', '#c8102e'],
    SVK: [trad('Slovaquie'), '#1c3f94', '#f4f4f1', '#d5152c'], HUN: [trad('Hongrie'), '#c8102e', '#f4f4f1', '#0b7a45'], MEX: [trad('Mexique'), '#0b7a45', '#f4f4f1', '#c8102e'],
    VEN: ['Venezuela', '#8c1230', '#ffd21a', '#1c3f94'], CHI: [trad('Chili'), '#d5152c', '#1c3f94', '#f4f4f1'], ARG: [trad('Argentine'), '#7db9e8', '#f4f4f1', '#17213f'],
    NOR: [trad('Norvège'), '#c8102e', '#14224a', '#f4f4f1'], IRL: [trad('Irlande'), '#0b8a4b', '#f4f4f1', '#ff8a1a'], EGY: [trad('Égypte'), '#17181b', '#c8102e', '#f4f4f1'],
    MAS: [trad('Malaisie'), '#ffd21a', '#17181b', '#17181b'], AIN: [trad('Athlètes neutres'), '#f4f4f1', '#b9bcc2', '#b9bcc2'],
  };

  /** Plages [niveau 0, niveau 100] des hommes ; mêmes clés que pros.js. taste : goût du sprint ; ht, wt : taille et poids quand ils manquent. */
  const TYPES = {
    vitesse: { label: 'Sprint', labelF: 'Sprint', cp: [3.9, 4.6], pm: [20.0, 25.0], wp: [0.250, 0.310], cp1: 0.68, ftp: 0.94, vo2: [58, 66], fI: [34, 42], hr: [44, 54], buf: [1.2, 1.35], taste: 1, ht: 181, wt: 89, cad: 132 },
    endurance: { label: 'Endurance', labelF: 'Endurance', cp: [5.25, 6.1], pm: [15.5, 20.0], wp: [0.260, 0.330], cp1: 0.76, ftp: 0.955, vo2: [72, 82], fI: [50, 58], hr: [38, 48], buf: [1.05, 1.2], taste: 0.45, ht: 183, wt: 75, cad: 118 },
    finisseur: { label: trad('Endurance, bon sprint'), labelF: trad('Endurance, bon sprint'), cp: [5.1, 5.9], pm: [18.0, 22.5], wp: [0.290, 0.360], cp1: 0.73, ftp: 0.95, vo2: [70, 80], fI: [45, 53], hr: [40, 50], buf: [1.1, 1.25], taste: 0.85, ht: 181, wt: 76, cad: 122 },
  };
  const T = { v: 'vitesse', e: 'endurance', f: 'finisseur' };
  const FEM = { ht: 0.925, wt: { vitesse: 0.79, endurance: 0.81, finisseur: 0.8 } };

  /** pays | nom | année de naissance | taille | poids | type (v vitesse, e endurance, f endurance et sprint) | niveau. */
  const MEN = `
NED|Harrie Lavreysen|1997|181|91|v|100
NED|Jeffrey Hoogland|1993|187|93|v|94
NED|Tijmen van Loon||||v|72
GBR|Matthew Richardson|1999|183|88|v|97
GBR|Harry Ledingham-Horn||||v|80
AUS|Leigh Hoffman|2000||88|v|88
AUS|Daniel Barber||||v|74
COL|Kevin Quintero|1998|180|90|v|84
COL|Cristian Ortega||||v|70
COL|Santiago Ramírez||||v|66
JPN|Kaiya Ota|1999|176|86|v|90
JPN|Shinji Nakano|1999||86|v|80
JPN|Kento Yamasaki|1992|183|92|v|76
JPN|Minato Nakaishi||||v|70
TTO|Nicholas Paul|1998|182|85|v|86
TTO|Njisane Phillip|1991||85|v|64
ISR|Mikhail Iakovlev|2000|188|96|v|84
FRA|Sébastien Vigier|1997|180|86|v|80
FRA|Tom Derache||||v|72
AIN|Nikita Kiriltsev||||v|78
UKR|Bohdan Danylchuk||||v|74
NZL|Sam Dakin||||v|74
POL|Mateusz Rudyk|1995|173|87|v|80
GER|Maximilian Dörnbach|1995|184|88|v|72
GER|Luca Spiegel||||v|70
CZE|Martin Čechman||||v|72
CAN|Nick Wammes|1999||88|v|72
CAN|Ryan Dodyk||||v|66
KOR|Choi Tae-ho||||v|62
LTU|Vasilijus Lendel||||v|66
LTU|Laurynas Vinskas||||v|58
ITA|Stefano Moro||||v|60
BEL|Lowie Nulens||||v|58
CHI|Camilo Palacios||||v|54
EGY|Mahmoud Elimbabi||||v|44
ARG|Lucas Vilar||||v|60
JPN|Kazushige Kuboki|1989|180|73|f|92
BEL|Lindsay De Vylder|1995|178|73|f|92
ESP|Albert Torres|1990|180|72|e|92
POR|Iúri Leitão|1998|175|72|f|90
DEN|Niklas Larsen|1997|183|79|e|88
NED|Yoeri Havik|1991|180|76|f|88
NED|Philip Heijnen||||e|80
GER|Moritz Augenstein|1997|180|74|f|86
GER|Roger Kluge|1986|192|83|e|84
GBR|Joshua Tarling|2004|194|78|e|92
GBR|Matthew Bostock|1997||73|f|80
FRA|Clément Petit||||e|72
FRA|Oscar Nilsson-Julien|2001|||e|82
ITA|Elia Viviani|1989|178|69|f|92
ITA|Simone Consonni|1994|176|69|f|86
ITA|Juan David Sierra||||f|74
BEL|Jasper De Buyst|1993|182|74|f|84
NZL|Campbell Stewart|1998|184|75|f|86
NZL|Tom Sexton|1998|181|73|e|76
AUS|Oliver Bleddyn|2002|||e|80
AUS|Conor Leahy|1999||74|e|78
USA|Ashlin Barry|2007||71|f|78
USA|Peter Moore||||e|76
CAN|Dylan Bibic|2003|176|70|f|88
CAN|Mathias Guillemette||||e|72
CZE|Adam Křenek||||e|68
CZE|Matyáš Koblížek||||e|64
AUT|Raphael Kokas||||e|66
AUT|Maximilian Schmidbauer||||e|66
DEN|Tobias Hansen|2002||80|e|82
JPN|Naoki Kojima||||e|72
MEX|Fernando Nava||||e|70
MEX|Ricardo Peña||||e|58
ESP|Xavier Cañellas|1997|||f|72
SUI|Alex Vogel|1999||77|e|72
SUI|Noah Bögli||||e|64
POL|Filip Prokopyszyn||||f|68
POR|João Matias|1991|||f|66
CHI|Jacob Decar||||e|52
CHI|Diego Rojas||||e|56
SVK|Martin Chren||||f|52
HUN|Bertold Drijver||||e|58
VEN|Clever Martínez||||f|58
TTO|Akil Campbell|1996||77|f|54
`;
  const WOMEN = `
GBR|Emma Finucane|2002|168|69|v|98
GBR|Lauren Bell||||v|78
NED|Hetty van de Wouw|1998|174|75|v|95
NED|Steffie van der Peet|1999||72|v|82
NED|Kimberly Kalee||||v|68
JPN|Mina Sato|1998|163|67|v|93
JPN|Haruka Nakazawa||||v|66
JPN|Aki Sakai||||v|60
GER|Lea Friedrich|2000|177|76|v|90
GER|Alessa-Catriona Pröpster|2001||71|v|76
NZL|Ellesse Andrews|1999|180|78|v|92
COL|Stefany Cuadrado||||v|86
COL|Juliana Gaviria|1991|||v|58
AUS|Alessia McCaig||||v|78
AUS|Liliya Tatarinoff||||v|66
AIN|Alina Lysenko|2003|||v|84
AIN|Iana Burlakova||||v|74
CAN|Lauriane Genest|1998|170|70|v|82
CAN|Sarah Orban||||v|66
FRA|Mathilde Gros|1999|172|71|v|84
ITA|Miriam Vece|1997|163|64|v|74
UKR|Alla Biletska||||v|68
POL|Nikola Sibiak||||v|66
POL|Marlena Karwacka|1997|||v|62
USA|McKenna McKee||||v|62
USA|Kayla Hankins||||v|58
ESP|Helena Casas|1988|||v|62
MEX|Yuli Verdugo|1997|||v|66
CZE|Veronika Jaborníková||||v|60
TTO|Makaira Wallace||||v|56
MAS|Nurul Izzah Izzati Mohd Asri|2003|||v|60
CHI|Paula Molina||||v|48
EGY|Shahd Mohamed||||v|42
NED|Lorena Wiebes|1999|171|60|f|99
NED|Lisa van Belle|1999|||e|76
DEN|Amalie Dideriksen|1996|175|66|f|90
NOR|Anita Stenberg|1992|171|64|e|86
IRL|Lara Gillespie|2001|||f|88
MEX|Yareli Acevedo|2001|||e|88
FRA|Marion Borras|1997|174|64|e|86
FRA|Victoire Berteau|2000|172|62|e|82
GBR|Anna Morris|1995|173|63|e|90
GBR|Jessica Roberts|1999|||f|80
NZL|Bryony Botha|1997|178|68|e|88
NZL|Samantha Donnelly||||f|76
BEL|Shari Bossuyt|2000|170|62|f|84
BEL|Katrijn De Clercq|2002|||f|74
GER|Lea Lin Teutenberg|1999|||e|76
GER|Messane Bräutigam||||f|72
ITA|Vittoria Guazzini|2000|170|64|e|88
ITA|Federica Venturelli|2005|||e|80
AUS|Maeve Plouffe|1999|175|64|e|84
AUS|Alexandra Manly|1996|170|60|e|84
USA|Megan Jastrab|2002|||f|80
USA|Bethany Ingram||||e|66
CAN|Lily Plante||||e|70
CAN|Ngaire Barraclough||||e|64
CZE|Petra Ševčíková|2000|||f|78
CZE|Barbora Němcová||||e|64
POL|Olga Wankiewicz||||f|68
POL|Patrycja Lorkowska||||e|62
JPN|Tsuyaka Uchino|1995|||e|78
JPN|Yumi Kajihara|1997|155|56|f|82
ESP|Eva Anguela||||f|72
ESP|Isabella Escalera||||e|58
LTU|Olivija Baleišytė|1998|||f|74
LTU|Akvilė Gedraitytė||||f|58
SVK|Alžbeta Bačíková|1990|||e|64
SUI|Aline Seitz|1997|||f|74
CHI|Scarlet Cortes||||f|60
CHI|Marlen Rojas||||e|54
AIN|Valeriya Valgonen||||f|70
EGY|Ebtissam Mohamed||||f|40
`;

  const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const lerp = (r, t) => r[0] + (r[1] - r[0]) * t;
  const round = (x, d) => { const k = Math.pow(10, d || 0); return Math.round(x * k) / k; };
  function noise(text, salt) {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  }

  const read = (text, sex) => text.trim().split('\n').map((line) => {
    const [nat, name, born, height, weight, t, level] = line.split('|'), type = T[t], ty = TYPES[type], f = sex === 'f';
    return {
      nat, name, sex, type, level: +level, id: 'piste:' + slug(name), known: !!(height && weight), born: +born || 0,
      height: +height || Math.round(ty.ht * (f ? FEM.ht : 1) + 3 * noise(name, 11)), weight: +weight || Math.round(ty.wt * (f ? FEM.wt[type] : 1) + 3 * noise(name, 12)),
    };
  });
  const RIDERS = read(MEN, 'm').concat(read(WOMEN, 'f'));

  /** Le coureur du World Tour qui est la même personne, ou null. */
  const ALIAS = { 'joshua-tarling': 'pro:josh-tarling' };
  const roadOf = (r) => { const P = PYR.pros; return P ? P.find(ALIAS[r.id.slice(6)] || 'pro:' + r.id.slice(6)) : null; };

  const DURATIONS = [1, 5, 10, 15, 30, 45, 60, 120, 180, 240, 300, 600, 900, 1200, 1800, 3600, 7200, 14400];
  function build(r) {
    const ty = TYPES[r.type], F = PYR.pros.FEMALE, g = r.sex === 'f', t = r.level / 100, w = r.weight, nz = (s) => noise(r.name, s);
    const k = (x) => (g ? F[x] : 1);
    // les sprinteuses perdent moins de Pmax sur les hommes que les routières
    const cp = Math.round(lerp(ty.cp, t) * k('cp') * (1 + 0.012 * nz(1)) * w), pmax = Math.round(lerp(ty.pm, t) * (g ? 0.83 : 1) * (1 + 0.02 * nz(2)) * w / 10) * 10;
    const wPrime = round(lerp(ty.wp, t) * (g ? 0.82 : 1) * (1 + 0.04 * nz(3)) * w, 1), ftp = Math.round(cp * ty.ftp), tau = wPrime * 1000 / (pmax - cp);
    const curve = (d) => (d <= 1200 ? cp + wPrime * 1000 / (d + tau) : ftp * Math.pow(d / 3600, -0.09)), records = {};
    for (const d of DURATIONS) records[d] = Math.round(curve(d));
    const age = r.born ? Math.max(18, new Date().getFullYear() - r.born) : 26;
    return { name: r.name, avatar: '', sex: r.sex, birthDate: '', age, weight: w, height: r.height, gut: 1, ftp, cp, wPrime, pmax, records,
      physio: { cp1: Math.round(cp * ty.cp1), vo2max: round(lerp(ty.vo2, t) * (g ? F.vo2 : 1), 1), fI: Math.round(lerp(ty.fI, t)), hrRest: Math.round(lerp(ty.hr, 1 - t) + (g ? F.hr : 0)), hrMax: Math.round(208 - 0.7 * age + 4 * nz(7)), buffer: round(lerp(ty.buf, t), 2) } };
  }

  /** Coureur du World Tour : son profil route, et le meilleur des deux pour chaque puissance. */
  function merge(road, r) {
    const b = build(Object.assign({}, r, { weight: road.weight, height: road.height })), out = Object.assign({}, road, { name: r.name, records: Object.assign({}, road.records) });
    for (const k of ['cp', 'pmax', 'wPrime', 'ftp']) out[k] = Math.max(Number(road[k]) || 0, b[k]);
    for (const d of DURATIONS) out.records[d] = Math.max(Number(out.records[d]) || 0, b.records[d]);
    return out;
  }

  const cache = new Map();
  let overrides = new Map();
  /** Pistards modifiés par l'utilisateur : les athlètes de la bibliothèque qui portent leur nom (même principe que pros.setOverrides). */
  function setOverrides(list) {
    const next = new Map();
    for (const it of list || []) {
      if (!it || !it.data || !it.data.rider || typeof it.name !== 'string') continue;
      const id = 'piste:' + slug(it.name);
      if (RIDERS.some((r) => r.id === id) && (!next.has(id) || it.savedAt > next.get(id).savedAt)) next.set(id, it);
    }
    overrides = next; cache.clear();
  }

  /** Élément « athlète » : {id, name, data: {rider}, pro (type, niveau, pays), piste: true}, comme ceux de pros.js. */
  function item(r) {
    if (!cache.has(r.id)) {
      const ty = TYPES[r.type], ov = overrides.get(r.id), road = ov ? null : roadOf(r), rider = ov ? ov.data.rider : road ? merge(road.data.rider, r) : build(r);
      cache.set(r.id, { id: r.id, name: r.name, savedAt: ov ? ov.savedAt : 0, data: { rider }, edited: !!ov, libId: ov ? ov.id : '', piste: true, road: road ? road.id : '',
        pro: { nat: r.nat, team: r.nat, teamName: NATIONS[r.nat][0], sex: r.sex, type: r.type, typeLabel: ty.label, level: r.level, wkg: round((Number(rider.cp) || Number(rider.ftp)) / rider.weight, 2), p5: Math.round((rider.records && rider.records[5]) || rider.pmax || 0) } });
    }
    return cache.get(r.id);
  }
  /** Pistards ; sex 'm' ou 'f' ; family 'vitesse' (keirin) ou 'endurance' (les autres épreuves). Du plus fort au moins fort. */
  const familyOf = (type) => (type === 'vitesse' ? 'vitesse' : 'endurance');
  const all = (sex, family) => RIDERS.filter((r) => (!sex || r.sex === sex) && (!family || familyOf(r.type) === family)).sort((a, b) => b.level - a.level).map(item);
  const find = (id) => { const r = RIDERS.find((x) => x.id === id); return r ? item(r) : null; };
  const has = (id) => RIDERS.some((r) => r.id === id);
  /** Le pistard qui est aussi ce coureur du World Tour ('pro:…'), ou null. */
  const twin = (id) => { const r = /^pro:/.test(id) ? RIDERS.find((x) => (ALIAS[x.id.slice(6)] || 'pro:' + x.id.slice(6)) === id) : null; return r ? item(r) : null; };

  /* ---------- ce que demande la course ---------- */

  /** Tenue et vélo de piste, donnés par l'épreuve. */
  const WEAR = { position: 'forearms', helmet: 'aero', clothing: 'skinsuit', glasses: 'shield', socks: 'aero', shave: 'legs' };
  const BIKE = { weight: 7.4, load: 0, frame: 'aero', wheels: 'disc', tire: 'race', drivetrain: 'clean', wheelMass: 2.0 };

  /** Paramètres de piste-course.js pour un profil d'athlète ; type : TYPES, d'après le profil s'il manque. */
  function phys(rider, type) {
    const a = PYR.physio.buildAthlete(rider), S = PYR.physics.buildSetup(Object.assign({}, rider, WEAR), BIKE);
    const pmax = Math.max(a.cp * 1.8, Number(rider.pmax) > 0 ? Number(rider.pmax) : a.mmp(1) * 1.04), kg = S.mRider;
    const ty = TYPES[type] ? type : pmax / kg > 20 && pmax / a.cp > 4.4 ? 'vitesse' : pmax / a.cp > 3.5 ? 'finisseur' : 'endurance';
    return { cp: a.cp, w0: a.w0, pmax, recF: a.recF, mass: S.mass + 1, cda: S.cda, cad: TYPES[ty].cad, sprint: TYPES[ty].taste, type: ty };
  }

  /** Vitesse (m/s) d'un homme des championnats du monde, seul à sa puissance critique : l'allure 1, au keirin et dans les courses de peloton. */
  const REF = { vitesse: 13.4, endurance: 14.3 };
  /** Allure d'un coureur : 1 pour un homme des championnats du monde de la même famille d'épreuves. */
  const paceOf = (p, family) => PYR.pisteCourse.speedAt(p, p.cp) / REF[family || 'endurance'];

  PYR.pistards = { NATIONS, TYPES, RIDERS, WEAR, BIKE, REF, slug, all, find, has, twin, item, setOverrides, familyOf, phys, paceOf, nation: (c) => (NATIONS[c] ? NATIONS[c][0] : '') };
})(globalThis.PYR = globalThis.PYR || {});
