/* author : Hugo Joudrier-Faure */
/* Épreuves World Tour, 6e et dernière partie : les sprints et les côtes de chaque étape dans les calendriers (index.js, et femmes.js), pour les cartes de l'écran de jeu,
 * qui montrent toutes les étapes sans lire leurs fichiers. Ce sont ceux du jeu (world-tour.js, build), positions estimées comprises.
 * Usage : node reperes.js [SORTIE]   (SORTIE : Commun/donnees/world-tour, déjà rempli par ecrire.py et passages.py)
 * Champ « q » d'une étape : « s383 h490 2653 » = un genre (s sprint, h hors catégorie, 1 à 4) puis la position en millièmes du parcours. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '../../..'), DIR = path.resolve(process.argv[2] || path.join(ROOT, 'Commun/donnees/world-tour'));
for (const f of ['core/langue.js', 'core/util.js', 'engine/classif.js', 'jeu/world-tour.js']) require(path.join(ROOT, 'Commun/js', f));
const FILES = ['index.js', 'femmes.js'].map((f) => path.join(DIR, f));
for (const f of FILES) require(f);
const PYR = globalThis.PYR, WT = PYR.worldTour;
for (const women of [false, true]) {
  const FILE = FILES[Number(women)], list = [];
  for (const y of WT.seasons()) for (const r of WT.races(y, women)) for (const e of r.etapes) if (WT.playable(e)) list.push({ year: y, race: r, stage: e });
  let i = 0, n = 0;
  const text = fs.readFileSync(FILE, 'utf8').replace(/("p":"(?:[^"\\]|\\.)*")(?:,"q":"[^"]*")?/g, (all, p) => {
    const x = list[i++], key = WT.stageKey(x.year, x.race, x.stage);
    if (JSON.parse(`{${p}}`).p !== x.stage.p) throw new Error('calendrier lu dans le désordre : ' + key);
    require(path.join(DIR, key + '.js'));
    const q = WT.pack(PYR.wtData[key], x); n += q ? 1 : 0;
    return p + (q ? `,"q":"${q}"` : '');
  });
  if (i !== list.length) throw new Error(`${i} étapes lues sur ${list.length}`);
  fs.writeFileSync(FILE, text);
  console.log(`${women ? 'Femmes' : 'Hommes'} : ${n} étapes avec des sprints ou des côtes, sur ${list.length}`);
}
