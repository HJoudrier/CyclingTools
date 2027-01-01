/* author : Hugo Joudrier-Faure */
/* Wattlas — les séances livrées avec l'application, par famille et de la plus facile à la plus dure (le plan d'entraînement monte dans cet ordre).
 * Puissances en part du seuil. Module sans DOM (tests/seance.test.js). */
(function (PYR) {
  'use strict';

  const W = (min, a, b) => ({ k: 'warm', s: min * 60, a: a || 0.45, b: b || 0.75 });
  const C = (min, a, b) => ({ k: 'cool', s: min * 60, a: a || 0.6, b: b || 0.4 });
  const S = (min, a, txt, cad) => ({ k: 'steady', s: Math.round(min * 60), a, txt, cad });
  const R = (n, min, a, min2, b, txt, cad) => ({ k: 'reps', n, s: Math.round(min * 60), a, s2: Math.round(min2 * 60), b, txt, cad });
  const N = 0.5;                                      // 30 secondes

  const LIST = [
    // récupération
    ['decrassage', 'recup', trad('Décrassage'), trad('Tourner les jambes sans forcer, le lendemain d\'un gros jour.'), [W(5, 0.4, 0.5), S(20, 0.5, trad('Souple, sans jamais forcer'), 95), C(5, 0.5, 0.4)]],
    ['recuperation', 'recup', trad('Récupération active'), trad('Trois quarts d\'heure faciles avec quelques accélérations de cadence.'), [W(8, 0.4, 0.52), R(5, 1, 0.58, 4, 0.5, trad('Vélocité : la cadence monte, pas la puissance'), 110), C(7, 0.5, 0.4)]],
    // endurance
    ['fond-60', 'endurance', trad('Fond, une heure'), trad('La base de tout : une allure où l\'on peut parler.'), [W(8, 0.45, 0.65), S(45, 0.66, trad('Tu dois pouvoir parler')), C(7)]],
    ['vallonne', 'endurance', trad('Endurance vallonnée'), trad('De l\'endurance avec des bosses passées un peu plus fort.'), [W(8, 0.45, 0.65), R(5, 4, 0.8, 7, 0.63, trad('La bosse se passe assis, sans se mettre dans le rouge')), C(7)]],
    ['fond-90', 'endurance', trad('Fond, une heure et demie'), trad('Plus long, même allure : les jambes apprennent à durer.'), [W(10, 0.45, 0.65), S(35, 0.66), S(35, 0.69, trad('Un cran au-dessus, toujours à l\'aise')), C(10)]],
    ['ep2i', 'endurance', trad('EP2I, sprints de 7 secondes'), trad('Intervalles intensifs : une sortie en Z2, et un sprint très court toutes les quatre à cinq minutes.'), [W(12, 0.45, 0.68), R(10, 7 / 60, 2, 4.5, 0.67, trad('À fond sept secondes, puis tout de suite en Z2')), C(8)]],
    ['fond-120', 'endurance', trad('Fond, deux heures'), trad('La longue sortie de la semaine.'), [W(10, 0.45, 0.65), S(50, 0.66), S(30, 0.7), R(4, 0.5, 1.1, 4.5, 0.65, trad('Réveil des jambes')), C(10)]],
    ['force', 'endurance', trad('Force en côte'), trad('Gros braquet, petite cadence : de la force sans aller au seuil.'), [W(12), R(5, 5, 0.82, 4, 0.55, trad('Assis, gros braquet, haut du corps immobile'), 55), C(8)]],
    // tempo
    ['tempo-2x12', 'tempo', 'Tempo 2 × 12', trad('Première marche au-dessus de l\'endurance.'), [W(10), R(2, 12, 0.82, 5, 0.55, trad('Régulier, souffle profond')), C(8)]],
    ['tempo-3x12', 'tempo', 'Tempo 3 × 12', trad('Trois longs relais à allure soutenue.'), [W(10), R(3, 12, 0.84, 4, 0.55, trad('Tu mènes l\'allure, sans à-coups')), C(8)]],
    ['tempo-2x25', 'tempo', 'Tempo 2 × 25', trad('L\'allure d\'une échappée au long cours.'), [W(12), R(2, 25, 0.85, 6, 0.55, trad('L\'écart se fait sur la durée')), C(10)]],
    // sous le seuil
    ['sweet-3x8', 'sweet', trad('Sous le seuil 3 × 8'), trad('Presque le seuil, beaucoup moins de fatigue.'), [W(12), R(3, 8, 0.9, 4, 0.55, trad('Dur mais tenable')), C(8)]],
    ['sweet-3x12', 'sweet', trad('Sous le seuil 3 × 12'), trad('Le meilleur rapport entre progrès et fatigue.'), [W(12), R(3, 12, 0.9, 5, 0.55, trad('Dur mais tenable')), C(9)]],
    ['sweet-2x20', 'sweet', trad('Sous le seuil 2 × 20'), trad('Deux longues montées au train.'), [W(12), R(2, 20, 0.91, 6, 0.55, trad('Trouve ton rythme dans les deux premières minutes')), C(10)]],
    ['sweet-3x20', 'sweet', trad('Sous le seuil 3 × 20'), trad('Une heure de travail : du solide.'), [W(12), R(3, 20, 0.91, 5, 0.55, trad('Mange et bois avant la deuxième')), C(10)]],
    // seuil
    ['seuil-4x5', 'seuil', trad('Seuil 4 × 5'), trad('Entrée au seuil, par petits morceaux.'), [W(15), R(4, 5, 0.98, 4, 0.55, trad('Au seuil : juste au bord')), C(8)]],
    ['seuil-3x10', 'seuil', trad('Seuil 3 × 10'), trad('La séance de référence pour relever son seuil.'), [W(15), R(3, 10, 0.98, 5, 0.55, trad('Au seuil : juste au bord')), C(8)]],
    ['bascules', 'seuil', trad('Bascules autour du seuil'), trad('Dessus, dessous : apprendre à digérer les changements de rythme.'), [W(14), R(4, 1, 1.07, 2, 0.93, trad('Relais appuyé, puis tu restes dans la roue')), S(5, 0.55), R(4, 1, 1.07, 2, 0.93), S(5, 0.55), R(4, 1, 1.07, 2, 0.93), C(9)]],
    ['seuil-4x8', 'seuil', trad('Seuil 4 × 8'), trad('Un peu au-dessus du seuil : exigeant.'), [W(15), R(4, 8, 1.02, 4, 0.55, trad('Reste régulier jusqu\'au bout')), C(9)]],
    ['seuil-2x20', 'seuil', trad('Seuil 2 × 20'), trad('Le grand classique du rouleur.'), [W(15), R(2, 20, 0.98, 8, 0.55, trad('Les cinq premières minutes doivent sembler faciles')), C(9)]],
    // PMA
    ['30-30', 'pma', '30/30', trad('Trente secondes fort, trente faciles : on accumule du temps près de la PMA.'), [W(15), R(8, N, 1.18, N, 0.5, trad('Vite en place, puis tu lâches')), S(5, 0.5), R(8, N, 1.18, N, 0.5), C(9)]],
    ['pma-5x3', 'pma', trad('PMA 5 × 3'), trad('Des attaques de trois minutes, avec le temps de récupérer.'), [W(15), R(5, 3, 1.13, 3, 0.5, trad('Suis l\'attaque, ne la dépasse pas')), C(9)]],
    ['40-20', 'pma', '40/20', trad('Moins de repos que d\'effort : trois séries.'), [W(15), R(8, 40 / 60, 1.18, 20 / 60, 0.5, trad('Le repos est court : souffle')), S(5, 0.5), R(8, 40 / 60, 1.18, 20 / 60, 0.5), S(5, 0.5), R(8, 40 / 60, 1.18, 20 / 60, 0.5), C(8)]],
    ['ronnestad', 'pma', trad('30/15 de Rønnestad'), trad('Trois séries de treize efforts de trente secondes, quinze de repos : le protocole étudié en Norvège.'), [W(15), R(13, N, 1.18, N / 2, 0.59, trad('La même puissance jusqu\'au treizième')), S(3, 0.5), R(13, N, 1.18, N / 2, 0.59), S(3, 0.5), R(13, N, 1.18, N / 2, 0.59), C(10)]],
    ['pma-5x4', 'pma', trad('PMA 5 × 4'), trad('La séance qui fait le plus progresser la PMA, et l\'une des plus dures.'), [W(15), R(5, 4, 1.11, 4, 0.5, trad('Les deux dernières minutes comptent double')), C(10)]],
    ['pma-6x4', 'pma', trad('PMA 6 × 4'), trad('Une répétition de plus.'), [W(15), R(6, 4, 1.11, 3.5, 0.5, trad('Garde la même puissance du premier au dernier')), C(10)]],
    // anaérobie
    ['minute-6', 'anaerobie', trad('Six contres d\'une minute'), trad('Pour sortir du peloton et ne pas être repris.'), [W(15), R(6, 1, 1.32, 3, 0.5, trad('Pars fort, tiens')), C(9)]],
    ['tabata', 'anaerobie', trad('Vingt-dix'), trad('Vingt secondes à fond, dix de repos, deux séries de huit.'), [W(15), R(8, 20 / 60, 1.45, 10 / 60, 0.5, trad('Tout de suite à la puissance')), S(8, 0.5), R(8, 20 / 60, 1.45, 10 / 60, 0.5), C(9)]],
    ['minute-9', 'anaerobie', trad('Neuf contres de 45 secondes'), trad('Répéter des accélérations sans se vider.'), [W(15), R(9, 0.75, 1.42, 2.75, 0.5, trad('Relance debout, puis assis')), C(9)]],
    // sprint
    ['sprints-6', 'sprint', trad('Six sprints de dix secondes'), trad('De la vitesse pure, avec une vraie récupération.'), [W(15), R(6, 10 / 60, 2, 170 / 60, 0.55, trad('Debout, à fond jusqu\'à la ligne'), 110), C(10)]],
    ['sprints-8', 'sprint', trad('Huit sprints de quinze secondes'), trad('Pancarte après pancarte.'), [W(15), R(8, 0.25, 1.85, 2.75, 0.55, trad('Lance-toi dans la roue, puis déboîte'), 110), C(10)]],
    ['departs', 'sprint', trad('Départs arrêtés en force'), trad('Huit départs presque à l\'arrêt, gros braquet : la force sur les pédales.'), [W(15), R(8, 10 / 60, 1.6, 230 / 60, 0.55, trad('Presque arrêté, gros braquet : assis, puis debout'), 50), C(10)]],
    ['sprint-fatigue', 'sprint', trad('Sprints sur fond de fatigue'), trad('Sprinter quand les jambes sont déjà lourdes, comme à l\'arrivée.'), [W(12), S(15, 0.86, trad('L\'allure du final')), R(3, 0.25, 1.85, 2.75, 0.6), S(10, 0.9), R(3, 0.25, 1.85, 2.75, 0.6), C(9)]],
    // cols
    ['col-train', 'col', trad('Un col au train'), trad('Vingt-cinq minutes de montée régulière et une arrivée au sommet.'), [W(12), S(8, 0.7, trad('La vallée, bien placé')), S(20, 0.9, trad('Au train : on compte les coureurs qui décrochent')), S(5, 1.0, trad('Le dernier kilomètre, dans la foule')), C(10)]],
    ['col-attaques', 'col', trad('Le col des attaques'), trad('Une montée au tempo coupée d\'attaques à suivre.'), [W(12), S(6, 0.7), R(5, 1, 1.18, 4, 0.86, trad('Ça attaque : prends la roue')), S(4, 1.05, trad('Les derniers lacets, à fond')), C(10)]],
    ['deux-cols', 'col', trad('Deux cols et une descente'), trad('L\'étape de montagne en une heure et demie.'), [W(12), S(20, 0.88, trad('Premier col, au train')), S(10, 0.5, trad('Descente : mange et bois')), S(18, 0.92, trad('Deuxième col')), S(6, 1.02, trad('La sélection, dans la foule')), C(12)]],
    // course
    ['echappee', 'course', trad('L\'échappée'), trad('Sortir, collaborer, tenir l\'écart jusqu\'au bout.'), [W(12), R(3, 1, 1.25, 1, 0.65, trad('Il faut sortir du peloton')), S(15, 0.85, trad('L\'écart se creuse, chacun son relais')), S(12, 0.92, trad('Le peloton revient : tiens')), S(3, 1.08), R(1, 0.25, 1.8, 2, 0.5), C(8)]],
    ['classique', 'course', trad('La classique aux murs'), trad('Des murs courts et raides, et le vent entre les deux.'), [W(14), R(4, 2, 1.15, 5, 0.68, trad('Le mur : reste assis le plus longtemps possible')), S(10, 0.86, trad('Poursuite sur le plat')), R(3, 1, 1.35, 3, 0.62), C(9)]],
    ['chrono', 'course', trad('Contre la montre'), trad('Trente minutes seul face au vent.'), [W(18, 0.45, 0.9), S(4, 0.5), S(10, 0.95, trad('Pars dessous')), S(15, 0.99, trad('Cale-toi')), S(5, 1.05, trad('Tout ce qui reste')), C(8)]],
    // tests
    ['test-20', 'test', trad('Test de 20 minutes'), trad('Pour mesurer ton seuil : 95 % de la moyenne des vingt minutes.'), [W(15), R(3, 1, 1.05, 1, 0.5, trad('Réveil')), S(5, 0.5), S(5, 1.1, trad('Vide un peu le réservoir')), S(10, 0.5), { k: 'free', s: 1200, txt: trad('Vingt minutes, le plus fort possible et le plus régulier') }, C(10)]],
    ['test-rampe', 'test', trad('Test par paliers'), trad('La puissance monte toutes les minutes : continue tant que tu peux.'), [W(10, 0.4, 0.5), S(1, 0.5), S(1, 0.56), S(1, 0.62), S(1, 0.68), S(1, 0.74), S(1, 0.8), S(1, 0.86), S(1, 0.92), S(1, 0.98), S(1, 1.04), S(1, 1.1), S(1, 1.16), S(1, 1.22), S(1, 1.28), S(1, 1.34), S(1, 1.4), C(10, 0.5, 0.4)]],
  ].map(([id, goal, name, note, blocks]) => Object.assign(PYR.seance.normalize({ id: 'base:' + id, goal, name, note, blocks }), { base: true }));

  PYR.seancesBase = { LIST, find: (id) => LIST.find((w) => w.id === id) || null, of: (goal) => LIST.filter((w) => w.goal === goal) };
})(globalThis.PYR = globalThis.PYR || {});
