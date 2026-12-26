/* Virtual Ride 3D Réaliste — texte des commentateurs. Trois voix : M le meneur (raconte la course), C la consultante (ancienne coureuse : elle
   analyse), R le reporter à moto (au contact des coureurs, dans une radio). Une réplique : « M! texte » (le point d'exclamation : ton de l'action).
   Une phrase enregistrée par réplique (sons/voix/<id>.mp3) : après un changement ici, relancer tools/voix.py, qui n'enregistre que ce qui manque.
   Sous une clé, plusieurs échanges au choix, chacun d'une ou plusieurs répliques ; js/commentary-core.js choisit la clé selon la course. */

const VOICES = { M: 'meneur', C: 'consultante', R: 'moto' };

/** Écarts annoncés (s de course) et façon de les dire. */
export const GAPS = [[15, 'quinze secondes'], [30, 'trente secondes'], [45, 'quarante-cinq secondes'], [60, 'une minute'], [90, 'une minute trente'], [120, 'deux minutes'], [180, 'trois minutes'], [240, 'quatre minutes'],
  [300, 'cinq minutes'], [360, 'six minutes'], [480, 'huit minutes'], [600, 'dix minutes'], [720, 'douze minutes'], [900, 'quinze minutes'], [1200, 'vingt minutes']];
/** Distances restantes annoncées (km). */
export const KMS = [[100, 'cent'], [75, 'soixante-quinze'], [50, 'cinquante'], [40, 'quarante'], [30, 'trente'], [25, 'vingt-cinq'], [20, 'vingt'], [15, 'quinze'], [10, 'dix'], [5, 'cinq'], [3, 'trois'], [2, 'deux']];
/** Nombres de coureurs dits en toutes lettres dans une attaque ou un renfort ; au-delà : « n ». */
export const COUNTS = [[2, 'deux'], [3, 'trois'], [4, 'quatre'], [5, 'cinq'], [6, 'six'], [7, 'sept'], [8, 'huit']];

const S = {
  depart: [['M! C\'est parti ! Le peloton s\'élance sous les applaudissements du public !'], ['M! Et voilà, la course est lancée ! Bonjour à toutes et à tous, et bienvenue au bord de la route.']],
  'depart.avis': [['C Bonjour à tous. Ça va être une belle bagarre aujourd\'hui, je le sens.'], ['C Il faudra bien se placer d\'entrée. Personne ne veut se faire piéger dès les premiers kilomètres.'], ['R Bonjour ! Je suis sur la moto, juste derrière les coureurs. L\'ambiance est formidable ici !']],
  'depart.seul': [['M! C\'est parti ! Bonjour à toutes et à tous, on va suivre cet effort kilomètre par kilomètre.', 'C Le plus important, c\'est de ne pas partir trop vite. Il faut trouver son rythme.']],

  'attaque.1': [['M! Attaque en tête du peloton ! Un coureur s\'en va tout seul !'], ['M! Et ça part ! Un coureur vient de fausser compagnie au peloton !']],
  'attaque.n': [['M! Attaque en tête du peloton ! Tout un groupe est en train de sortir !']],
  'attaque.loin': [['C Ça me paraît un peu loin de l\'arrivée, mais c\'est l\'occasion de montrer le maillot.'], ['C C\'est courageux, mais la route est encore longue. Derrière, personne ne s\'affole.'], ['C Le peloton va sûrement laisser filer. Ce n\'est pas encore le moment de paniquer.'], ['R Je suis à leur hauteur avec la moto : ça appuie très fort sur les pédales !']],
  'attaque.milieu': [['C C\'est bien joué. Derrière, personne ne veut prendre la poursuite à son compte.'], ['C Le moment est bien choisi. Tout le monde venait de lever le pied.'], ['R Ça se retourne pour voir les dégâts. Il y a déjà un vrai trou !']],
  'attaque.fin': [['C! Là, c\'est pour la gagne ! À cette distance de l\'arrivée, il ne faut surtout pas les laisser partir.'], ['C! C\'est maintenant que la course se joue !']],
  'attaque.col': [['C Dans la pente, c\'est le terrain idéal pour faire la différence.'], ['C En montée, l\'abri ne compte presque plus. C\'est la force des jambes qui parle.']],

  'renfort.n': [['M! Du renfort en tête ! Un vrai groupe est en train de se former devant !']],
  seul: [['M! Il lâche ses compagnons d\'échappée ! Le voilà seul en tête de la course !', 'C Il a senti qu\'il était le plus fort. Maintenant, il faut tenir.']],

  'ecart.grand.avis': [['C On dirait que c\'est peut-être le bon coup.'], ['C Le peloton a laissé filer, et ça pourrait lui coûter très cher.'], ['C Avec une telle avance, ils peuvent commencer à y croire.']],
  'ecart.monte.avis': [['C L\'entente est bonne devant. Tout le monde passe ses relais.'], ['C Derrière, on se regarde. Et pendant ce temps, l\'écart se creuse.'], ['R Ça tourne parfaitement dans ce groupe. Les relais sont courts et réguliers.']],
  'ecart.monte.seul': [['C Tout seul face au vent, quel effort ! Il ne faut pas se mettre dans le rouge.'], ['R Il est couché sur son vélo, les yeux fixés sur la route. Il ne se retourne même pas.']],
  'ecart.baisse.avis': [['C Le peloton a mis en route. Et quand il roule comme ça, c\'est impitoyable.'], ['C Les jambes commencent à être lourdes, là-devant.'], ['R À l\'avant du peloton, ça roule très vite. On sent que la poursuite est organisée.']],
  'ecart.baisse.fin': [['C! Ça va se jouer à rien ! Quel suspense !'], ['C! Ils voient les échappés au bout de la ligne droite. Ça, ça donne des ailes !']],

  repris: [['M C\'est terminé pour l\'échappée : le peloton a fait la jonction.'], ['M! Regroupement en tête de la course ! Tout est à refaire !']],
  'repris.avis': [['C Ils auront bien montré le maillot. Chapeau pour l\'effort.'], ['C On repart de zéro. Et c\'est souvent à ce moment-là que ça contre-attaque.'], ['C C\'est cruel, mais le peloton est toujours plus fort que quelques coureurs.']],

  cassure: [['M! Cassure dans le peloton ! Un groupe est en train de perdre le contact !'], ['R! Ça craque à l\'arrière ! Plusieurs coureurs n\'arrivent plus à suivre le rythme !']],
  'cassure.avis': [['C Il faut réagir tout de suite. Dans deux minutes, ce sera trop tard.'], ['C C\'est l\'usure qui parle. Le rythme est élevé depuis un bon moment.'], ['C Quand on est mal placé, on le paie toujours.']],

  'col.pied.0': [['M On arrive au pied de la grande difficulté du jour : un col classé hors catégorie !']],
  'col.pied.1': [['M Voici le pied de ce col de première catégorie. Un très gros morceau !']],
  'col.pied.2': [['M La route s\'élève : c\'est le début d\'une ascension de deuxième catégorie.']],
  'col.pied.3': [['M Début de la montée, classée en troisième catégorie.']],
  'col.pied.4': [['M Une petite côte de quatrième catégorie se présente devant les coureurs.']],
  'col.dur.avis': [['C C\'est ici qu\'on va voir qui a vraiment les jambes. Il faut monter à son rythme, sans exploser.'], ['C Les grimpeurs attendaient ce moment-là. Pour les autres, il va falloir serrer les dents.']],
  'col.facile.avis': [['C Rien d\'insurmontable, mais ça peut donner des idées à certains.'], ['C Attention quand même : c\'est dans ces petites bosses que ça casse, quand on est fatigué.']],
  'col.approche': [['M Plus qu\'un kilomètre avant le sommet.', 'C Le dernier kilomètre est toujours le plus long, croyez-moi.'], ['R On aperçoit le sommet, là-haut. Il y a du monde sur le bord de la route !']],
  'col.sommet': [['M! Ça bascule au sommet ! La tête de la course en a fini avec cette ascension !'], ['M! Et voilà le sommet !']],
  'col.sommet.avis': [['C Attention à la descente, maintenant. On ferme le maillot, on boit, et on reste concentré.'], ['C C\'est le moment de manger quelque chose. On récupère, mais on ne se relâche pas.']],
  pente: [['R La pente dépasse les dix pour cent ici. On les voit zigzaguer pour garder de la vitesse.'], ['M Regardez cette pente ! Les coureurs sont presque à l\'arrêt.']],

  'sprint.approche': [['M Le sprint intermédiaire est dans un kilomètre.', 'C Il y a des points à prendre. Les sprinteurs vont remonter.']],
  'sprint.passage': [['M! Et c\'est passé au sprint intermédiaire ! De beaux points pour le classement !']],
  ravito: [['M Zone de ravitaillement. Les coureurs attrapent leur musette au vol.', 'C Un moment à ne pas rater. Sans manger, on ne va pas au bout.']],
  paves: [['M! Attention, secteur pavé ! Ça va secouer !', 'C Il faut rester devant, les mains souples, et garder de la vitesse.'], ['R! On entre dans les pavés ! Ça tremble de partout, même sur la moto !']],
  gravier: [['M On quitte le bitume pour les chemins. La poussière se lève.', 'C Là, c\'est du pilotage. Et il faut prier pour ne pas crever.']],
  pluie: [['M La pluie fait son apparition sur la course.', 'C Ça change tout. La route devient glissante, il va falloir être prudent dans les virages.'], ['R Il commence à pleuvoir ici. Les coureurs réclament leur imperméable.']],
  orage: [['M! L\'orage éclate au-dessus des coureurs ! Quelles conditions !']],
  neige: [['M! Incroyable, voilà la neige ! Les conditions deviennent dantesques !']],
  eclaircie: [['M Le ciel se dégage enfin. Voilà qui va faire du bien au moral.']],
  vent: [['C Le vent souffle fort. Attention aux bordures, il faut absolument rester à l\'abri.'], ['R Le vent nous secoue sur la moto. Je n\'aimerais pas être à leur place !']],
  chute: [['M! Oh là là, une chute ! Un coureur est au sol !'], ['R! Chute ! Il y a un coureur à terre, juste devant nous !']],
  'chute.avis': [['C Espérons qu\'il n\'y a rien de grave. Le voilà qui cherche son vélo.'], ['C Ça va tellement vite. Un instant d\'inattention, et c\'est la chute.']],
  arret: [['M Un coureur est arrêté sur le bord de la route. Sans doute un ennui mécanique.', 'C C\'est rageant. Il va laisser beaucoup d\'énergie pour revenir.']],

  mi: [['M Nous sommes à la mi-course.', 'C C\'est maintenant qu\'il faut penser à bien s\'alimenter. La deuxième moitié, c\'est là que tout se joue.']],
  'km.avis': [['C La tension monte d\'un cran. Chacun cherche à se placer.'], ['C À ce stade de la course, chaque effort inutile se paie comptant.']],
  flamme: [['M! La flamme rouge ! Dernier kilomètre !']],
  'flamme.groupe': [['C! Il faut trouver la bonne roue, et surtout ne pas lancer trop tôt !']],
  'flamme.seul': [['C! Il doit tout donner, maintenant ! Il ne faut plus se retourner !']],
  'final.groupe': [['M! Le sprint est lancé ! C\'est du coude à coude !'], ['M! Ça frotte, ça se déboîte ! Qui va l\'emporter ?']],
  'final.seul': [['M! Il aperçoit la ligne ! Il va le faire !'], ['M! Plus que quelques mètres d\'effort ! Le public l\'encourage !']],
  'arrivee.sprint': [['M! Et c\'est fini ! Quelle arrivée, il fallait bien une photo pour les départager !'], ['M! La ligne est franchie ! Quel sprint, mais quel sprint !']],
  'arrivee.seul': [['M! C\'est gagné ! Il lève les bras, tout seul sur la ligne ! Quelle victoire !']],
  'arrivee.avis': [['C Quel numéro ! On s\'en souviendra longtemps, de celle-là.'], ['C C\'était le plus fort aujourd\'hui, il n\'y a rien à redire.']],

  'joueur.attaque': [['C Et regardez qui est dans le coup : c\'est le coureur que nous suivons depuis le départ !'], ['R! Notre coureur est là ! Il est bien dans l\'échappée !']],
  'joueur.lache': [['M Le coureur que nous suivons est en difficulté. Il vient de perdre la roue du peloton.', 'C Il ne faut pas paniquer. On revient petit à petit, sans se mettre dans le rouge.']],
  'joueur.chute': [['M! Oh non ! C\'est notre coureur qui est à terre !', 'C Il se relève, c\'est l\'essentiel. Allez, on remonte sur le vélo !']],
  'joueur.1': [['C! Et c\'est notre coureur qui s\'impose ! Quelle victoire, c\'est magnifique !'], ['C! Il l\'a fait ! Notre coureur gagne la course, quelle démonstration !']],
  'joueur.2': [['M! Notre coureur prend une superbe deuxième place !', 'C Si près de la victoire ! Il aura des regrets, mais quelle course.']],
  'joueur.3': [['M! Et notre coureur monte sur le podium ! Troisième place !', 'C C\'est une très belle performance. Il a couru juste.']],
  'joueur.10': [['M Notre coureur passe la ligne dans les dix premiers.', 'C Il peut être content de sa journée. Il a toujours été dans le bon wagon.']],
  'joueur.fin': [['M Et notre coureur en termine à son tour, sous les applaudissements.', 'C Aller au bout, c\'est déjà une victoire. Bravo à lui.']],
  'seul.fin': [['M! C\'est terminé ! La ligne est franchie, bravo !', 'C Un bel effort, mené avec beaucoup de régularité.']],

  // quand il ne se passe rien
  'calme.peloton': [
    ['M Le peloton roule groupé pour le moment.', 'C Tout le monde s\'observe. C\'est la partie d\'échecs avant la bagarre.'],
    ['C Regardez comme ils s\'abritent. Dans les roues, on économise presque un tiers de ses forces.'],
    ['R Ça discute dans le peloton. On sent que personne ne veut se découvrir.'],
    ['M Une équipe a pris la tête du peloton et imprime le tempo.', 'C C\'est un travail de l\'ombre, mais sans ces coureurs-là, il n\'y a pas de victoire.'],
    ['C Le secret, c\'est le placement. Dans les vingt premiers, on évite presque tous les ennuis.'],
    ['R Je remonte le long du peloton avec la moto. Quelle impression de vitesse !'],
  ],
  'calme.echappee': [
    ['M L\'échappée poursuit son effort, en tête de la course.', 'C Il faut une sacrée volonté pour rouler devant comme ça toute la journée.'],
    ['R Je suis avec les hommes de tête. Les visages sont marqués, mais ça roule toujours.'],
    ['C En échappée, il faut collaborer sans se griller. Tout l\'art est là.'],
    ['M Le peloton garde l\'échappée à distance.', 'C Il joue avec le feu. Un écart, ça ne se referme pas toujours.'],
  ],
  'calme.montee': [
    ['C En montée, tout se joue au rapport entre la puissance et le poids.'],
    ['R On n\'entend plus que les chaînes et le public. L\'effort est terrible.'],
    ['M La route continue de s\'élever.', 'C Le mot d\'ordre, c\'est la régularité. Celui qui part trop vite le paiera plus haut.'],
    ['C Certains montent assis, d\'autres en danseuse. Chacun son style, mais la pente est la même pour tous.'],
  ],
  'calme.descente': [
    ['R Ça descend très vite ! J\'ai du mal à les suivre avec la moto !'],
    ['C Dans la descente, le regard doit porter loin devant. Le vélo va là où l\'on regarde.'],
    ['M Quelle vitesse dans cette descente !', 'C On récupère un peu les jambes, mais pas la tête.'],
  ],
  'calme.village': [['M Les coureurs traversent un village en fête.', 'C C\'est la magie de ce sport : la course passe devant les maisons des gens.'], ['R Attention aux virages et au mobilier urbain, dans la traversée du village.']],
  'calme.public': [['M Quelle ambiance au bord de la route ! Le public est venu en nombre !'], ['R On ne s\'entend plus ici ! Écoutez-moi ce public !'], ['C Quand le public vous pousse comme ça, on oublie la douleur.']],
  'calme.route': [
    ['M Quel magnifique paysage !', 'C Les coureurs, eux, ne voient que la roue de devant.'],
    ['C Il faut boire régulièrement, une gorgée toutes les dix minutes. Quand on a soif, il est déjà trop tard.'],
    ['M Les kilomètres défilent, et la fatigue commence à se faire sentir.'],
    ['C Pédaler rond, rester souple, garder les épaules relâchées. C\'est la base.'],
    ['M Restez avec nous. La course peut basculer à tout moment.'],
  ],
  'animaux.cow': [['M Et regardez ces vaches ! Elles sont aux premières loges !', 'C Elles n\'ont pas l\'air très impressionnées par la moyenne horaire.']],
  'animaux.sheep': [['M Un troupeau de moutons au bord de la route. Voilà un autre peloton !', 'C Et celui-là roule bien groupé !']],
  'animaux.goat': [['R Il y a des chèvres au bord de la route. Voilà de vraies grimpeuses !']],
  'animaux.horse': [['M Des chevaux galopent le long de la course ! Quelle image superbe !']],
  'legende.trex': [['R! Mais... C\'est un dinosaure ! Un vrai dinosaure ! Accélérez !', 'C En trente ans de vélo, je n\'avais encore jamais vu ça.']],
  'legende.dragon': [['M! Un dragon au-dessus de la course ! Mais ce n\'était pas prévu au programme !', 'C Voilà une bonne raison de ne pas traîner en queue de peloton.']],
  'legende.unicorn': [['R Une licorne au bord de la route... Je crois que je dois boire un peu d\'eau.']],
};

for (const [n, w] of COUNTS) {
  S['attaque.' + n] = [[`M! Attaque de ${w} coureurs en tête du peloton !`], [`M! Et ça sort ! ${w[0].toUpperCase() + w.slice(1)} coureurs faussent compagnie au peloton !`]];
  S['renfort.' + n] = [[`M! Du renfort devant ! Ils sont maintenant ${w} en tête de la course !`]];
}
for (const [n, w] of GAPS) {
  S[`ecart.plus.${n}`] = [[`M L'échappée compte maintenant ${w} d'avance.`], [`R Nouveau pointage : ${w} d'avance pour la tête de la course.`]];
  S[`ecart.moins.${n}`] = [[`M L'écart se réduit : plus ${/^une/.test(w) ? 'qu\'' : 'que '}${w} entre l'échappée et le peloton.`]];
}
for (const [n, w] of KMS) S['km.' + n] = [[`M${n <= 3 ? '!' : ''} Il reste ${w} kilomètres à parcourir${n <= 3 ? ' !' : '.'}`]];

/** Identifiant d'une réplique : sa voix et l'empreinte de son texte (nom du fichier enregistré). */
export function idOf(raw) {
  let x = 2166136261;
  for (let i = 0; i < raw.length; i++) { x ^= raw.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
  return raw[0].toLowerCase() + x.toString(36);
}
const parse = (raw) => { const m = /^([MCR])(!?) (.+)$/.exec(raw); if (!m) throw new Error('réplique mal écrite : ' + raw); return { id: idOf(raw), voice: VOICES[m[1]], hot: !!m[2], text: m[3] }; };

/** Clé → échanges → répliques {id, voice, hot, text}. */
export const SCENES = Object.fromEntries(Object.entries(S).map(([k, list]) => [k, list.map((ex) => ex.map(parse))]));

/** Toutes les répliques, une fois chacune (enregistrement, essais). */
export function allLines() { const o = new Map(); for (const l of Object.values(SCENES)) for (const ex of l) for (const r of ex) o.set(r.id, r); return [...o.values()]; }
