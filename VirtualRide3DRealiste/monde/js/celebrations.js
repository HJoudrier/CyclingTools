/* Virtual Ride 3D Réaliste — les célébrations du vainqueur : 132 gestes différents, et les déceptions des battus ; tous faits sur le vélo, décrits par des données et animés par
   rider-anim.js (aucun mouvement enregistré). Une célébration est une suite de poses des bras ; le geste passe de l'une à l'autre en souplesse, en
   boucle ou une seule fois, pendant que le buste et la tête accompagnent.
   Repère : le milieu des épaules, buste redressé ; [écart vers l'extérieur, hauteur, avant] en m pour un bras de 66 cm. Un écart négatif passe de l'autre
   côté du corps. Les mains gardent la forme qu'elles ont sur le cintre (à demi fermées) : aucun geste ne dépend des doigts. Sans three.js. */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

/** Poses d'un bras : p (main), h : 1 si elle vise la tête, e : côté du coude [extérieur, haut, avant]. g : la main reste au guidon. c : 1 si p part de la prise de la main au cintre. */
const A = {
  g: null,
  // en l'air
  v: { p: [0.46, 0.5, 0.02] }, vbas: { p: [0.5, 0.36, 0.06] }, vlarge: { p: [0.64, 0.38, 0] }, haut: { p: [0.2, 0.61, 0.02] }, ciel: { p: [0.12, 0.56, 0.2] },
  toit: { p: [0.035, 0.61, 0.06], e: [1, 0.1, 0.3] }, rond: { p: [0.04, 0.48, 0.08], e: [1, 0.25, -0.1], h: 1 }, hautbas: { p: [0.24, 0.42, 0.1] }, arr: { p: [0.34, 0.5, -0.22] },
  // sur les côtés
  croix: { p: [0.78, 0.02, 0.02] }, ailehaut: { p: [0.72, 0.24, -0.04] }, ailebas: { p: [0.68, -0.28, -0.06] }, bas: { p: [0.5, -0.46, -0.04] }, planeur: { p: [0.6, 0.02, -0.38] },
  biceps: { p: [0.42, 0.31, 0], e: [1, -0.1, 0] }, bicepsb: { p: [0.5, 0.16, 0.12], e: [1, -0.3, 0] }, equerre: { p: [0.48, -0.28, 0.06], e: [1, 0.3, 0] }, hanche: { p: [0.27, -0.4, 0.02], e: [1, 0, -0.4] },
  // devant
  avant: { p: [0.18, 0, 0.6] }, avhaut: { p: [0.2, 0.34, 0.47] }, avbas: { p: [0.2, -0.3, 0.44] }, offre: { p: [0.46, 0.02, 0.42] }, offreb: { p: [0.4, -0.22, 0.4] },
  priere: { p: [0.035, -0.02, 0.3], e: [1, -0.5, 0] }, main: { p: [0.035, -0.05, 0.46], e: [0.8, -0.7, 0] }, volant: { p: [0.2, 0.0, 0.42] }, volh: { p: [0.14, 0.12, 0.42] }, volb: { p: [0.14, -0.14, 0.42] },
  poigne: { p: [0.36, -0.1, 0.4], e: [1, 0.2, 0] }, tambh: { p: [0.16, 0.04, 0.42] }, tambb: { p: [0.16, -0.22, 0.42] }, touchx: { p: [0.36, -0.18, 0.42] }, touchi: { p: [0.07, -0.18, 0.42] },
  // au corps
  coeur: { p: [0.02, -0.13, 0.2], e: [1, -0.6, 0] }, croise: { p: [-0.12, -0.08, 0.22], e: [0.8, -0.8, 0.2] }, epaule: { p: [0.2, 0.05, 0.12], e: [1, 0, 0.3] }, autre: { p: [-0.2, 0.02, 0.17], e: [0.7, -0.4, 0.6] },
  ventre: { p: [0.05, -0.32, 0.22], e: [1, -0.4, -0.2] }, col: { p: [0.05, 0.05, 0.19], e: [1, -0.4, 0] }, dos: { p: [0.08, -0.3, -0.22], e: [1, 0, -0.5] },
  berce: { p: [-0.06, -0.2, 0.27], e: [1, -0.5, 0] }, bercb: { p: [-0.02, -0.26, 0.33], e: [1, -0.5, 0] },
  // à la tête
  tempe: { p: [0.15, 0.33, 0.13], e: [1, 0.1, 0.1], h: 1 }, tempeo: { p: [0.42, 0.42, 0.3] }, nuque: { p: [0.08, 0.27, -0.14], e: [1, 0.3, 0], h: 1 }, casque: { p: [0.12, 0.41, 0.06], e: [1, 0.3, 0], h: 1 },
  oreille: { p: [0.18, 0.27, 0.06], e: [1, -0.2, 0], h: 1 }, yeux: { p: [0.05, 0.31, 0.25], e: [1, -0.2, 0], h: 1 }, yeuxo: { p: [0.3, 0.32, 0.22], e: [1, -0.2, 0], h: 1 }, bouche: { p: [0.035, 0.2, 0.26], e: [1, -0.5, 0], h: 1 },
  baiser: { p: [0.3, 0.26, 0.5] }, menton: { p: [0.035, 0.13, 0.25], e: [0.9, -0.7, 0], h: 1 }, front: { p: [0.05, 0.38, 0.22], e: [1, 0, 0.1], h: 1 }, visiere: { p: [0.02, 0.37, 0.27], e: [1, 0.1, 0.1], h: 1 }, joue: { p: [0.12, 0.2, 0.18], e: [0.9, -0.6, 0], h: 1 },
  lunette: { p: [0.05, 0.3, 0.5], h: 1 }, coude: { p: [-0.13, 0.29, 0.26], e: [0.9, 0.3, 0.6], h: 1 },
  // gestes des autres sports, instruments
  garde: { p: [0.1, 0.1, 0.27], e: [0.7, -0.8, 0] }, direct: { p: [0.04, 0.1, 0.6] }, crochet: { p: [-0.06, 0.14, 0.42], e: [1, 0.2, 0] }, upper: { p: [0.08, 0.42, 0.34] },
  corde: { p: [0.12, 0.06, 0.16], e: [1, 0.1, -0.3] }, cordet: { p: [0.36, 0.08, 0.06], e: [1, 0.05, -0.6] }, arc: { p: [0.74, 0.1, 0.14] }, arcv: { p: [0.34, 0.12, 0.56] },
  grimph: { p: [0.07, 0.56, 0.2] }, grimpb: { p: [0.07, 0.1, 0.24], e: [0.8, -0.6, 0] },
  nagea: { p: [0.18, 0.4, 0.42] }, nageb: { p: [0.18, -0.06, 0.6] }, nagec: { p: [0.26, -0.42, 0.18] }, naged: { p: [0.5, 0.14, -0.3] },
  lancea: { p: [0.38, 0.34, -0.32], e: [1, -0.1, -0.2] }, lanceb: { p: [0.2, 0.28, 0.54] }, lassoa: { p: [0.42, 0.52, 0] }, lassob: { p: [0.26, 0.54, 0.2] }, lassoc: { p: [0.1, 0.55, 0] }, lassod: { p: [0.26, 0.54, -0.16] },
  tire: { p: [0.2, -0.12, 0.2], e: [0.7, -0.2, -0.8] }, pousse: { p: [0.24, -0.38, -0.24], e: [0.5, 0.2, -0.8] }, hautd: { p: [-0.28, 0.44, 0.22] }, basd: { p: [-0.26, -0.24, 0.32] }, coted: { p: [-0.34, 0.06, 0.38] }, cotee: { p: [0.42, 0.06, 0.38] },
  manche: { p: [0.6, 0.04, 0.24] }, gratteh: { p: [0.02, -0.18, 0.24], e: [1, -0.1, -0.2] }, gratteb: { p: [0.06, -0.36, 0.22], e: [1, 0, -0.2] }, archeta: { p: [-0.02, 0.14, 0.34], e: [1, 0, 0] }, archetb: { p: [0.42, 0.0, 0.32], e: [1, 0, 0] },
  viol: { p: [0.3, 0.12, 0.46], e: [0.6, -0.9, 0] }, flutea: { p: [0.16, 0.2, 0.28], e: [1, -0.4, 0], h: 1 }, fluteb: { p: [-0.02, 0.2, 0.3], e: [0.8, -0.6, 0.3], h: 1 }, soufa: { p: [0.14, -0.14, 0.32], e: [1, -0.3, 0] }, soufb: { p: [0.42, -0.14, 0.26], e: [1, -0.3, 0] },
  montre: { p: [-0.06, -0.02, 0.32], e: [1, -0.2, 0] }, montrd: { p: [0.02, 0.07, 0.36], e: [1, 0.2, 0] }, ecran: { p: [0.09, 0.2, 0.42] }, hautdr: { p: [0.12, 0.48, 0.34] }, discoh: { p: [0.52, 0.46, 0.1] }, discob: { p: [-0.14, -0.3, 0.22], e: [1, 0, 0] },
  // sur le cintre : levée au-dessus, puis posée ; et le bras qui pend
  frappe: { p: [-0.03, 0.17, -0.07], e: [1, 0.1, -0.2], c: 1 }, claque: { p: [-0.02, 0.27, -0.08], e: [1, 0.2, -0.2], c: 1 }, cintre: { p: [0, 0.012, 0], e: [1, -0.4, -0.2], c: 1 }, ballant: { p: [0.3, -0.55, 0.02], e: [0.7, 0.2, -0.7] },
  moulina: { p: [0.1, 0.06, 0.32], e: [1, -0.2, 0] }, moulinb: { p: [0.1, -0.14, 0.32], e: [1, -0.2, 0] }, zipa: { p: [0.03, 0.03, 0.19], e: [1, -0.5, 0] }, zipb: { p: [0.03, -0.32, 0.23], e: [1, -0.4, 0] },
};

/* Suites : « bras de x < 0 | bras de x > 0 », un seul nom : les deux bras ; « > » : pose suivante. T : s par pose ; une : le geste ne se répète pas ;
   buste : inclinaison ajoutée (rad, + vers l'arrière) ; cote : balancement (m) et son rythme ct (s) ; nod : tête (rad, + vers le bas) ; yaw : tête tournée ;
   roue : roue arrière, angle du vélo (rad) ; bond : la roue avant monte et redescend, à ce rythme (s) ; une main au moins tient toujours le cintre (g) ;
   non : la tête va d'un côté à l'autre ; salut : le buste s'incline puis se relève. */
export const CELEBRATIONS = [
  /* --- les classiques --- */
  ['Les bras en V', 'v'],
  ['Les bras au ciel', 'haut', { buste: 0.12, nod: -0.25 }],
  ['Les bras en croix', 'croix', { nod: -0.12 }],
  ['Le grand V', 'vlarge>v', { T: 1.5 }],
  ['Les poings qui pompent', 'hautbas>haut', { T: 0.32 }],
  ['Un poing après l\'autre', 'hautbas|haut>haut|hautbas', { T: 0.4 }],
  ['Le poing levé', 'g|haut', { T: 1 }],
  ['Le poing rageur', 'g|hautbas>g|haut', { T: 0.3, nod: 0.12 }],
  ['Le bras vers le ciel', 'g|ciel', { nod: -0.35 }],
  ['Les mains sur le casque', 'casque', { non: 0.35 }],
  ['Les mains derrière la nuque', 'nuque', { buste: 0.15 }],
  ['Les bras croisés', 'croise', { nod: -0.05, une: 1 }],
  ['Croisés puis en V', 'croise>v', { T: 1.6 }],
  ['Les mains sur les hanches', 'hanche', { nod: -0.1, non: 0.2 }],
  ['Les bras qui s\'ouvrent', 'priere>croix>v', { T: 1.1, une: 1 }],
  /* --- le public --- */
  ['La main sur le cœur', 'g|coeur', { nod: 0.1 }],
  ['Les deux mains sur le cœur', 'coeur', { nod: 0.15 }],
  ['Le cœur au public', 'coeur>offre', { T: 1.1 }],
  ['Le grand cœur', 'rond', { cote: 0.05, ct: 1.4 }],
  ['Le baiser', 'g|bouche>g|baiser', { T: 0.7 }],
  ['Les baisers à la volée', 'bouche|baiser>baiser|bouche', { T: 0.7 }],
  ['Les deux baisers', 'bouche>vlarge', { T: 0.8 }],
  ['Le salut de la main', 'g|vbas>g|v>g|haut>g|v', { T: 0.28 }],
  ['Le salut des deux mains', 'v>haut', { T: 0.4 }],
  ['Les applaudissements', 'main>offre', { T: 0.24 }],
  ['Le grand clap au-dessus de la tête', 'toit>v', { T: 0.45 }],
  ['Applaudir à gauche, à droite', 'coted|cotee>main>cotee|coted>main', { T: 0.45 }],
  ['Je n\'entends rien', 'g|oreille', { yaw: 0.4 }],
  ['Plus fort !', 'oreille', { non: 0.5, buste: -0.1 }],
  ['Oreille d\'un côté, puis de l\'autre', 'oreille|vbas>vbas|oreille', { T: 1.3, non: 0.45 }],
  ['Levez-vous !', 'offreb>avhaut', { T: 0.55 }],
  ['Du calme', 'avant>avbas', { T: 0.6 }],
  ['Bienvenue', 'offre', { buste: 0.08, une: 1 }],
  ['La révérence', 'croix>ventre|croix', { T: 1.4, salut: 0.5 }],
  ['Merci, les mains jointes', 'priere', { salut: 0.35 }],
  ['Les mains jointes au ciel', 'toit', { nod: -0.35 }],
  ['Le chapeau bas', 'g|front>g|discoh>g|avbas', { T: 0.7, salut: 0.25 }],
  ['La ola', 'avbas>avhaut>haut>v', { T: 0.55 }],
  /* --- la fierté --- */
  ['Les biceps', 'biceps'],
  ['Un biceps, puis l\'autre', 'biceps|equerre>equerre|biceps', { T: 0.9 }],
  ['Le culturiste', 'biceps>ventre>hanche', { T: 1.2 }],
  ['Le torse bombé', 'pousse', { buste: 0.2, nod: -0.2 }],
  ['Tambour sur la poitrine', 'coeur|epaule>epaule|coeur', { T: 0.22 }],
  ['Le gorille', 'coeur|biceps>biceps|coeur', { T: 0.3, nod: -0.15 }],
  ['Le maillot tiré vers l\'avant', 'coeur>main>coeur', { T: 0.5, nod: 0.25 }],
  ['Le maillot remonté jusqu\'au col', 'zipb>zipa>zipa', { T: 0.9, nod: 0.12, une: 1 }],
  ['Le maillot refermé, puis le V', 'ventre|zipb>ventre|zipa>v', { T: 1, une: 1 }],
  ['Les épaules époussetées', 'g|autre>g|equerre', { T: 0.35, yaw: -0.4 }],
  ['Les deux épaules époussetées', 'autre|hanche>equerre|hanche>hanche|autre>hanche|equerre', { T: 0.45 }],
  ['La couronne', 'casque>haut>casque', { T: 1.2 }],
  ['Le numéro un', 'g|haut>g|lassob', { T: 0.5 }],
  ['La montre', 'montre|montrd', { nod: 0.4, T: 1 }],
  ['Le salut militaire', 'g|tempe>g|tempe>g|tempeo', { T: 0.8 }],
  ['Le double salut', 'tempe>tempe>tempeo', { T: 0.7 }],
  ['Chut…', 'g|bouche', { non: 0.3 }],
  ['Le penseur', 'ventre|menton', { nod: 0.2, yaw: 0.15 }],
  ['Je n\'y crois pas', 'joue', { non: 0.4 }],
  ['Les mains devant les yeux', 'yeux', { nod: 0.25 }],
  ['Coucou !', 'yeux>yeuxo', { T: 0.9 }],
  ['Le front essuyé', 'g|front>g|tempeo', { T: 0.8, nod: 0.1 }],
  /* --- les animaux, le vol --- */
  ['L\'avion', 'ailehaut|ailebas>ailebas|ailehaut', { T: 1.5, cote: 0.08, ct: 3 }],
  ['L\'oiseau', 'ailehaut>ailebas', { T: 0.45 }],
  ['L\'aigle qui plane', 'ailehaut', { cote: 0.1, ct: 3.6, nod: -0.1 }],
  ['Le planeur', 'planeur', { buste: -0.25, nod: -0.2 }],
  ['Le papillon', 'rond>ailehaut>bas>ailehaut', { T: 0.45 }],
  ['La poule', 'epaule>biceps', { T: 0.25, nod: 0.08 }],
  ['Le crocodile', 'avbas|avhaut>main', { T: 0.5 }],
  ['Le serpent', 'main|ciel>main|avhaut', { T: 0.5, cote: 0.06, ct: 1.1 }],
  ['La trompe de l\'éléphant', 'joue|avbas>joue|avant>joue|avhaut', { T: 0.5 }],
  ['Le superhéros', 'hanche|avhaut', { buste: -0.2, une: 1 }],
  ['Le décollage de la fusée', 'main>priere>toit>vlarge', { T: 0.9, une: 1 }],
  ['L\'hélicoptère', 'g|lassoa>g|lassob>g|lassoc>g|lassod', { T: 0.14 }],
  /* --- les autres sports --- */
  ['L\'archer', 'arc|corde>arc|cordet>arc|bicepsb', { T: 0.9, yaw: -0.6 }],
  ['L\'archer face à la route', 'arcv|corde>arcv|cordet>arcv|bicepsb', { T: 0.9 }],
  ['Le boxeur', 'garde|direct>garde>direct|garde>garde', { T: 0.2 }],
  ['Le crochet du boxeur', 'garde|crochet>garde>garde|upper>garde', { T: 0.28 }],
  ['Le crawl', 'nagea|nagec>nageb|naged>nagec|nagea>naged|nageb', { T: 0.32 }],
  ['La brasse', 'priere>avant>croix>equerre', { T: 0.42 }],
  ['La nage papillon', 'nagea>nageb>nagec>naged', { T: 0.32 }],
  ['Le rameur', 'avant>tire', { T: 0.7, salut: 0.12 }],
  ['Le kayak', 'hautbas|avbas>avbas|hautbas', { T: 0.5, cote: 0.04, ct: 1 }],
  ['Le skieur de fond', 'avant|pousse>pousse|avant', { T: 0.5 }],
  ['Le skieur en descente', 'garde', { buste: -0.45, cote: 0.12, ct: 1.8 }],
  ['Le javelot', 'arcv|lancea>avbas|lanceb', { T: 1, nod: -0.1 }],
  ['Le service au tennis', 'haut|lancea>coeur|lanceb', { T: 0.9, nod: -0.2 }],
  ['Le coup droit', 'volant|naged>volant|cotee>volant|autre', { T: 0.45 }],
  ['Le panier à trois points', 'front>haut>avhaut', { T: 0.6, nod: -0.15 }],
  ['La manchette au volley', 'main>avhaut', { T: 0.45 }],
  ['La batte de baseball', 'autre|epaule>coted|cotee>epaule|autre', { T: 0.6 }],
  ['L\'haltérophile', 'epaule>epaule>haut>haut', { T: 0.6 }],
  ['La corde à grimper', 'grimph|grimpb>grimpb|grimph', { T: 0.5, nod: -0.25 }],
  ['Le tir à la corde', 'avant|tire>tire|avant', { T: 0.45, buste: 0.15 }],
  ['Le lasso', 'hanche|lassoa>hanche|lassob>hanche|lassoc>hanche|lassod', { T: 0.16 }],
  ['Le salut de l\'escrimeur', 'dos|bouche>dos|direct>dos|bas', { T: 0.8 }],
  ['Le surf', 'manche|ailebas', { cote: 0.13, ct: 2.2 }],
  /* --- la musique, la danse --- */
  ['La guitare', 'manche|gratteh>manche|gratteb', { T: 0.2, nod: 0.12 }],
  ['Le violon', 'viol|archeta>viol|archetb', { T: 0.6, yaw: -0.3 }],
  ['La batterie', 'tambh|tambb>tambb|tambh', { T: 0.17, nod: 0.08 }],
  ['Le piano', 'touchx|touchi>touchi|touchx', { T: 0.4, nod: 0.1 }],
  ['La trompette', 'bouche|lunette', { nod: -0.3, cote: 0.05, ct: 1.6 }],
  ['La flûte traversière', 'fluteb|flutea', { yaw: 0.3, cote: 0.04, ct: 2 }],
  ['L\'accordéon', 'soufa>soufb', { T: 0.6, cote: 0.05, ct: 2.4 }],
  ['Le chef d\'orchestre', 'vbas|volh>volh|vbas>offre', { T: 0.45 }],
  ['Le disco', 'hanche|discoh>hanche|discob', { T: 0.42 }],
  ['Le dab', 'coude|vlarge', { nod: 0.4, une: 1 }],
  ['Le dab des deux côtés', 'coude|vlarge>vlarge|coude', { T: 1.1, nod: 0.35 }],
  ['Le moulinet', 'moulina|moulinb>moulinb|moulina', { T: 0.18 }],
  ['La danse des épaules', 'equerre', { cote: 0.1, ct: 0.9 }],
  ['Le robot', 'equerre|biceps>biceps>biceps|equerre>equerre', { T: 0.5 }],
  ['L\'Égyptien', 'montre|equerre>equerre|montre', { T: 0.7, non: 0.3 }],
  ['La vague des bras', 'ailebas|croix>croix|ailehaut>ailehaut|croix>croix|ailebas', { T: 0.3 }],
  /* --- la vie de tous les jours --- */
  ['Le berceau', 'berce|bercb', { cote: 0.09, ct: 1.8, nod: 0.3 }],
  ['La sieste', 'joue|coude', { nod: 0.3, cote: 0.05, ct: 3.4 }],
  ['Le volant', 'volh|volb>volb|volh', { T: 0.6, cote: 0.07, ct: 1.2 }],
  ['La photo', 'ecran', { nod: 0.05, yaw: 0.1 }],
  ['L\'autoportrait', 'hanche|hautdr', { yaw: 0.3, nod: -0.2 }],
  ['La longue-vue', 'yeux|lunette', { non: 0.4 }],
  ['Guetter l\'horizon', 'g|visiere', { non: 0.6 }],
  ['Le marteau', 'main|hautdr>main|volant', { T: 0.35, nod: 0.1 }],
  ['Le tour de magie', 'priere>volh>rond>vlarge', { T: 0.8 }],
  /* --- sur la roue arrière, une main au cintre --- */
  ['La roue arrière, poing levé', 'g|haut', { roue: 0.68 }],
  ['La roue arrière, bras à l\'horizontale', 'croix|g', { roue: 0.72 }],
  ['La roue arrière et le salut au public', 'g|vbas>g|v', { roue: 0.62, T: 0.35 }],
  ['La roue arrière, main sur le cœur', 'g|coeur', { roue: 0.62, nod: 0.1 }],
  ['La roue arrière et le baiser', 'bouche|g>baiser|g', { roue: 0.62, T: 0.8 }],
  ['Le rodéo', 'g|lassoa>g|lassob>g|lassoc>g|lassod', { roue: 0.7, bond: 1.5, T: 0.16 }],
  ['Le cheval cabré', 'front|g>vlarge|g', { roue: 0.85, bond: 2.6, T: 1.3 }],
  ['La roue arrière, l\'oreille tendue', 'g|oreille', { roue: 0.6, yaw: 0.35 }],
  ['La roue arrière au garde-à-vous', 'g|tempe>g|tempe>g|tempeo', { roue: 0.66, T: 0.8 }],
  ['La très grande roue arrière', 'vlarge|g>ailehaut|g', { roue: 0.92, T: 1.4 }],
  ['La roue arrière, main dans le dos', 'g|dos', { roue: 0.7, non: 0.25 }],
  ['La roue arrière et le moulinet du poing', 'hautbas|g>ciel|g>vbas|g', { roue: 0.62, T: 0.24 }],
];

/** Déceptions du 2ᵉ et du 3ᵉ, battus par un coureur d'une autre équipe : tête basse et mâchoires serrées (rider-anim.js). Même écriture ; leurs numéros suivent ceux des célébrations. */
export const DECEPTIONS = [
  ['Le poing qui tape le cintre', 'g|frappe>g|cintre>g|frappe>g|cintre>g|frappe>g|cintre>g|frappe>g|cintre>g|cintre>g|cintre>g|cintre>g|cintre', { T: 0.2, buste: -0.38, nod: 0.3 }],
  ['La main qui claque le cintre', 'claque|g>cintre|g>cintre|g>claque|g>cintre|g>cintre|g>cintre|g>cintre|g', { T: 0.38, buste: -0.3, nod: 0.25, non: 0.15 }],
  ['La tête qui dit non', 'g', { buste: -0.4, nod: 0.22, non: 0.5 }],
  ['Le bras jeté de dépit', 'g|hautbas>g|bas>g|bas>g|cintre>g|cintre>g|cintre', { T: 0.42, buste: -0.25, nod: 0.2, yaw: -0.2 }],
  ['La tête basse', 'g', { buste: -0.5, nod: 0.5 }],
  ['La main sur le casque', 'casque|g', { buste: -0.25, nod: 0.3, non: 0.22 }],
  ['Le visage dans la main', 'g|yeux', { buste: -0.3, nod: 0.4 }],
  ['Les bras ballants', 'ballant', { buste: -0.12, nod: 0.45, non: 0.12 }],
  ['Le visage dans les deux mains', 'yeux>yeux>front', { T: 1.1, buste: -0.22, nod: 0.45 }],
  ['Le front essuyé, vidé', 'front|g>front|g>cintre|g>cintre|g', { T: 0.9, buste: -0.35, nod: 0.35 }],
];

const LIST = CELEBRATIONS.concat(DECEPTIONS).map(([name, keys, o]) => {
  const pair = (k) => { const [l, r = l] = k.split('|'); return [A[l], A[r]]; };
  return Object.assign({ T: 1, buste: 0, cote: 0, ct: 2, nod: 0, yaw: 0, non: 0, salut: 0, une: 0, roue: 0, bond: 0 }, o, { name, keys: keys.split('>').map(pair) });
});
/** Gestes sobres du 2ᵉ et du 3ᵉ. */
export const SOBER = ['Le poing levé', 'Le bras vers le ciel', 'Le salut de la main', 'La main sur le cœur', 'Le salut militaire', 'Le poing rageur'].map((n) => LIST.findIndex((c) => c.name === n));

/** Vrai : le numéro i est une déception. */
export const isSad = (i) => i >= CELEBRATIONS.length;
/**
 * Geste du 2ᵉ ou du 3ᵉ (pl) : sobre et content si le vainqueur est de son équipe (ally), déçu sinon. seed : change d'une course à l'autre. Le 2ᵉ et le 3ᵉ
 * piochent chacun dans leur moitié de la liste : jamais le même geste côte à côte.
 */
export function podiumGesture(ally, pl, seed) {
  const n = ally ? SOBER.length : DECEPTIONS.length, i = 2 * ((seed >>> 0) % (n >> 1)) + (pl === 3 ? 1 : 0);
  return ally ? SOBER[i] : CELEBRATIONS.length + i;
}

export const nameOf = (i) => (LIST[i] ? LIST[i].name : '');
export const byName = (name) => LIST.findIndex((c) => c.name === name);

/**
 * Roue arrière de la célébration i à t secondes : angle voulu du vélo (rad), 0 si elle n'en a pas. v : allure (m/s). À l'arrêt (le gagnant refait son
 * geste), pas d'élan pour la tenir : la roue avant se lève moins haut et retombe.
 */
export function wheelie(i, t, v = 10) {
  const C = LIST[i] || LIST[0], up = (T) => 0.5 - 0.5 * Math.cos(2 * Math.PI * Math.max(0, t) / T);
  if (!C.roue) return 0;
  if (v < 2.5) return 0.4 * up(1.7);
  return C.bond ? C.roue * (0.3 + 0.7 * up(C.bond)) : C.roue + 0.03 * Math.sin(2.1 * t) + 0.02 * Math.sin(3.7 * t);
}

/** La célébration i se fait-elle sur la roue arrière ? */
export const isWheelie = (i) => Number.isInteger(i) && i < CELEBRATIONS.length && !!(LIST[i] && LIST[i].roue);

/** Côté de la seule main restée au cintre : 1 (x > 0), −1 (x < 0), ou 0 (les deux, ou aucune). */
export const heldSide = (i) => { const [l, r] = (LIST[i] || LIST[0]).keys[0]; return !l === !r ? 0 : l ? 1 : -1; };

/** Tête de la pose de référence, par rapport au milieu des épaules (buste redressé). */
const HEAD = [0, 0.245, 0.085];
/** Mains à leur prise, par défaut. */
const BAR = [[-0.2, -0.38, 0.4], [0.2, -0.38, 0.4]];
/** Volumes que les mains contournent : tête casquée (autour de `head`), buste. [centre, demi-axes] */
const HEAD_R = [0.115, 0.165, 0.155], TRUNK_C = [0, -0.24, 0], TRUNK_R = [0.2, 0.3, 0.165];
const REACH = 0.625;

function outOf(p, c, r) {
  const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], n = Math.hypot(x, y, z);
  if (n >= 1) return;
  if (n < 1e-3) { p[2] = c[2] + r[2]; return; }
  p[0] = c[0] + x / n * r[0]; p[1] = c[1] + y / n * r[1]; p[2] = c[2] + z / n * r[2];
}

/**
 * Le geste i à t secondes de son début. o : {head [x, y, z] (tête du modèle, repère des épaules), size (longueur du bras / 66 cm), half (demi-largeur des
 * épaules), bar ([[x, y, z], idem] : les mains à leur prise, au cintre)}. Renvoie {arms: [{p, e, h (1 : la main vise la tête)} | null (au guidon), idem], pitch (rad), side (m), nod, yaw, roue (vrai : sur la roue arrière)}.
 */
export function celebrate(i, t, o = {}) {
  const C = LIST[i] || LIST[0], n = C.keys.length, u = Math.max(0, t) / C.T, half = o.half || 0.178, size = o.size || 1, head = o.head || HEAD, bar = o.bar || BAR;
  const last = C.une ? Math.min(n - 1, Math.floor(u)) : Math.floor(u), k = n > 1 ? smooth((u - last) / (n > 2 || C.T > 0.6 ? 0.7 : 1)) : 1;
  const a = C.keys[C.une ? Math.max(0, last - 1) : (last + n - 1) % n], b = C.keys[last % n], from = last === 0 ? b : a, w = 2 * Math.PI * t / C.ct;
  const arms = [0, 1].map((s) => {
    const p0 = from[s], p1 = b[s];
    if (!p0 || !p1) return null;
    const sx = s ? 1 : -1, p = [0, 0, 0], e = [0, 0, 0], E0 = p0.e || [1, -0.2, -0.12], E1 = p1.e || [1, -0.2, -0.12], hw = (p0.h || 0) + ((p1.h || 0) - (p0.h || 0)) * k;
    for (let q = 0; q < 3; q++) {
      // une pose du cintre se compte depuis la prise de la main (sx : le côté du bras)
      const at = (P) => P.p[q] * size + (P.c ? bar[s][q] * (q ? 1 : sx) : 0), u0 = at(p0);
      p[q] = u0 + (at(p1) - u0) * k + (head[q] - HEAD[q] * size) * hw; e[q] = E0[q] + (E1[q] - E0[q]) * k;
    }
    p[0] *= sx; e[0] *= sx;
    outOf(p, [head[0], head[1] + 0.03, head[2]], HEAD_R); outOf(p, TRUNK_C, TRUNK_R);
    // jamais plus loin que le bras (au cintre, la prise est toujours à portée)
    if (p0.c && p1.c) return { p, e, h: 0 };
    const dx = p[0] - sx * half, l = Math.hypot(dx, p[1], p[2]), m = REACH * size;
    if (l > m) { p[0] = sx * half + dx * m / l; p[1] *= m / l; p[2] *= m / l; }
    return { p, e, h: hw };
  });
  const turn = Math.sin(2 * Math.PI * t / 2.6), bow = C.salut * Math.max(0, Math.sin(2 * Math.PI * t / 2.8 - 0.6));
  return { arms, pitch: C.buste - bow, side: C.cote * Math.sin(w), nod: C.nod + 0.5 * bow, yaw: C.yaw + C.non * turn, roue: C.roue > 0 };
}
