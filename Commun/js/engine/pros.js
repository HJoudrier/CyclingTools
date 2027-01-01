/* author : Hugo Joudrier-Faure */
/* PaceYourRide — coureurs professionnels du World Tour : profils physiologiques prêts à jouer (catégorie « Coureurs World Tour » des athlètes).
 *
 * Ce ne sont PAS des mesures : les données de puissance des professionnels ne sont pas publiques. Chaque profil est une estimation
 * cohérente, construite à partir de quatre informations par coureur — taille, poids, type de coureur et niveau (0–100, d'après son palmarès
 * et sa place dans le peloton) — et des ordres de grandeur publiés (Valenzuela et al. 2022 : 20 min entre 5,5 et 6,6 W/kg chez 144 pros
 * WorldTour ; Pmax de 1 500 à 2 000 W chez les sprinteurs ; VO₂max de 75 à 88 mL/min/kg chez les grimpeurs et leaders de grands tours).
 * Effectifs : saisons 2025–2026, de mémoire, partiels (les leaders, les équipiers connus) ; la liste est facile à compléter (PROS ci-dessous).
 *
 * Les coureuses (WOMEN) : les quinze équipes du Women's World Tour 2025 et EF Education-Oatly, invitée d'office à toutes les épreuves ; effectifs
 * et années de naissance d'après Wikipédia (juillet 2025), niveaux de 0 à 100 dans le peloton féminin. Leurs plages de puissance sont celles des
 * hommes multipliées par FEMALE : les rapports femmes / hommes des seuils publiés (benchmarks.js, « classe mondiale »). Le
 * joueur choisit son peloton (fieldOf) : femmes, hommes ou mixte ; sans choix, celui de son coureur ou de son équipe.
 *
 * Types de coureur (TYPES) : chaque type fixe des plages de PC (W/kg), de Pmax (W/kg), de W′ (kJ/kg), de VO₂max, de fibres lentes et de pouvoir
 * tampon ; le niveau place le coureur dans la plage. Les grimpeurs ont la meilleure PC par kilo et peu de masse ; les rouleurs et chronomen
 * sont lourds, grands et puissants en valeur absolue (bon rapport W/CdA) ; les sprinteurs et coureurs de classiques ont une grosse Pmax et
 * un grand W′ ; les leaders de courses par étapes ont le meilleur compromis PC / W′. Une petite variation individuelle (±1,5 %), tirée
 * du nom, évite que deux coureurs de même niveau soient identiques.
 *
 * Chaque profil : { rider } au format des athlètes de la bibliothèque (library.js), plus pro : { team, type, … } pour l'affichage. */
(function (PYR) {
  'use strict';

  /** Types de coureur. Plages [niveau 0, niveau 100]. cp : PC en W/kg ; pm : Pmax en W/kg ; wp : W′ en kJ/kg ; vo2 : mL/min/kg ; fI : % fibres lentes ;
   *  sprint, climb : goût des sprints et des côtes (0–1, pour les coureurs virtuels) ; buf : pouvoir tampon ; cp1 : CP1 / PC ; hr : FC de repos ; ftp : FTP / PC. */
  const TYPES = {
    climber: { sprint: 0.25, climb: 0.95, label: trad('Grimpeur'), info: trad('Meilleur rapport W/kg : poids plume, grosse PC, W′ modeste.'),
      cp: [5.5, 6.7], pm: [14.5, 18.0], wp: [0.235, 0.290], vo2: [76, 87], fI: [62, 70], buf: [0.90, 1.00], cp1: 0.80, hr: [36, 44], ftp: 0.965 },
    stage: { sprint: 0.4, climb: 0.85, label: trad('Courses par étapes'), info: trad('Leader de grand tour : PC très haute, bon W′ et récupération, grimpe et chrono.'),
      cp: [5.7, 6.9], pm: [16.0, 21.0], wp: [0.260, 0.320], vo2: [76, 88], fI: [58, 66], buf: [1.00, 1.10], cp1: 0.78, hr: [34, 44], ftp: 0.965 },
    tt: { sprint: 0.4, climb: 0.45, label: trad('Rouleur / chrono'), info: trad('Grand et lourd, très puissant en valeur absolue : le meilleur rapport W/CdA du peloton.'),
      cp: [5.0, 6.2], pm: [15.0, 19.5], wp: [0.250, 0.300], vo2: [72, 80], fI: [55, 62], buf: [0.90, 1.00], cp1: 0.80, hr: [38, 48], ftp: 0.965 },
    classic: { sprint: 0.7, climb: 0.5, label: trad('Classiques'), info: trad('Puissance explosive et endurance : grosse Pmax, grand W′, relances à répétition.'),
      cp: [5.3, 6.4], pm: [18.0, 24.0], wp: [0.300, 0.380], vo2: [72, 84], fI: [48, 56], buf: [1.10, 1.25], cp1: 0.74, hr: [38, 48], ftp: 0.955 },
    puncher: { sprint: 0.6, climb: 0.7, label: 'Puncheur', info: trad('Efforts de 30 s à 5 min dans les bosses : fort W′, bonne Pmax, PC correcte.'),
      cp: [5.4, 6.5], pm: [17.0, 21.0], wp: [0.300, 0.360], vo2: [74, 84], fI: [50, 58], buf: [1.10, 1.20], cp1: 0.75, hr: [36, 46], ftp: 0.955 },
    sprinter: { sprint: 0.95, climb: 0.2, label: trad('Sprinteur'), info: trad('Pmax et W′ énormes, PC plus basse : se joue sur les 10 dernières secondes.'),
      cp: [4.9, 5.7], pm: [20.0, 25.0], wp: [0.320, 0.400], vo2: [68, 76], fI: [42, 50], buf: [1.15, 1.30], cp1: 0.70, hr: [42, 52], ftp: 0.95 },
    domestique: { sprint: 0.4, climb: 0.45, label: trad('Équipier / rouleur'), info: trad('Passeur et rouleur au service du leader : bonne endurance, PC solide, Pmax moyenne.'),
      cp: [5.0, 6.0], pm: [15.0, 18.0], wp: [0.240, 0.300], vo2: [72, 80], fI: [55, 62], buf: [0.95, 1.05], cp1: 0.78, hr: [40, 50], ftp: 0.96 },
  };

  /** Rapport femmes / hommes de chaque plage de TYPES : PC, Pmax, W′, VO₂max, pouvoir tampon ; hr : battements de plus au repos. */
  const FEMALE = { cp: 0.887, pm: 0.773, wp: 0.75, vo2: 0.87, buf: 0.95, hr: 3 };

  /** Équipes (nom court → nom complet) ; celles des femmes finissent par W, sauf Canyon et Ceratizit, qui n'ont pas d'équipe masculine. */
  const TEAMS = {
    UAE: 'UAE Team Emirates XRG', TVL: 'Visma | Lease a Bike', SOQ: 'Soudal Quick-Step', RBH: 'Red Bull - BORA - hansgrohe', IGD: 'INEOS Grenadiers',
    LTK: 'Lidl-Trek', ADC: 'Alpecin-Deceuninck', DAT: 'Decathlon AG2R La Mondiale', GFC: 'Groupama-FDJ', EFE: 'EF Education-EasyPost',
    MOV: 'Movistar Team', JAY: 'Team Jayco AlUla', ICW: 'Intermarché-Wanty', COF: 'Cofidis', IPT: 'Israel-Premier Tech', UXM: 'Uno-X Mobility',
    TPP: 'Picnic PostNL', TBV: 'Bahrain Victorious', XDS: 'XDS Astana', LOT: 'Lotto',
    SDW: 'SD Worx-Protime', FDW: 'FDJ-Suez', LTW: trad('Lidl-Trek (femmes)'), UAW: 'UAE Team ADQ', CSR: 'Canyon//SRAM zondacrypto', TVW: trad('Visma | Lease a Bike (femmes)'),
    MOW: trad('Movistar Team (femmes)'), AGW: 'AG Insurance-Soudal', EFW: 'EF Education-Oatly', FEW: 'Fenix-Deceuninck', PPW: trad('Picnic PostNL (femmes)'), LAW: 'Liv AlUla Jayco',
    HPW: 'Human Powered Health', UXW: trad('Uno-X Mobility (femmes)'), CTC: 'Ceratizit Pro Cycling', RLW: 'Roland Le Dévoluy',
  };

  /** Couleur de chaque équipe, tirée de son maillot (en 3D : VirtualRide3DRealiste/monde/js/team-kits.js) : anneau des cartes de coureur et fond sans photo. */
  const TEAM_COLORS = {
    UAE: '#c8102e', TVL: '#e8b900', SOQ: '#1b4fa0', RBH: '#1d2d50', IGD: '#f0502a', LTK: '#c8102e', ADC: '#1e5aa8', DAT: '#4fb8a8', GFC: '#0b57a4', EFE: '#e0509a',
    MOV: '#2a5db0', JAY: '#00968f', ICW: '#b8bf00', COF: '#c8102e', IPT: '#1f8fc6', UXM: '#ffd21a', TPP: '#ff7a1c', TBV: '#d81e2a', XDS: '#4aaed8', LOT: '#d6001c',
    SDW: '#d8232f', FDW: '#2b4fc0', LTW: '#c8102e', UAW: '#ef7d2f', CSR: '#ff5a86', TVW: '#e8b900', MOW: '#2a5db0', AGW: '#1b6fd0', EFW: '#e0509a', FEW: '#e8432a',
    PPW: '#ff7a1c', LAW: '#7a2fb0', HPW: '#a8305e', UXW: '#ffd21a', CTC: '#1f62b8', RLW: '#a81c2a',
  };

  const LABEL_F = { climber: trad('Grimpeuse'), tt: trad('Rouleuse / chrono'), puncher: trad('Puncheuse'), sprinter: trad('Sprinteuse'), domestique: trad('Équipière / rouleuse') };

  const T = { c: 'climber', s: 'stage', t: 'tt', k: 'classic', p: 'puncher', v: 'sprinter', d: 'domestique' };

  /** Coureurs : équipe | nom | année de naissance | taille cm | poids kg | type (c grimpeur, s étapes, t rouleur-chrono, k classiques, p puncheur,
   *  v sprinteur, d équipier) | niveau 0–100. */
  const PROS = `
UAE|Tadej Pogačar|1998|176|66|s|100
UAE|João Almeida|1998|175|65|s|88
UAE|Adam Yates|1992|173|59|c|84
UAE|Jay Vine|1995|175|63|c|82
UAE|Isaac del Toro|2003|175|66|s|84
UAE|Brandon McNulty|1998|189|69|t|82
UAE|Marc Hirschi|1998|174|64|p|82
UAE|Jhonatan Narváez|1997|176|66|k|74
UAE|Tim Wellens|1991|183|70|p|72
UAE|Marc Soler|1993|177|66|c|68
UAE|Pavel Sivakov|1997|182|70|s|66
UAE|Nils Politt|1994|192|82|k|68
UAE|Florian Vermeersch|1999|193|80|k|72
UAE|Pascal Ackermann|1994|182|79|v|74
UAE|Jan Christen|2004|180|66|s|74
UAE|Domen Novak|1995|176|62|c|62
UAE|Felix Großschartner|1991|184|70|c|64
UAE|Mikkel Bjerg|1998|183|77|t|78
UAE|Rui Oliveira|1996|184|76|t|62
UAE|Vegard Stake Laengen|1989|184|76|d|55
UAE|Sebastian Molano|1994|183|77|v|58
UAE|Matteo Trentin|1989|180|72|k|62
TVL|Jonas Vingegaard|1996|175|60|s|98
TVL|Wout van Aert|1994|190|78|k|94
TVL|Sepp Kuss|1994|182|63|c|86
TVL|Simon Yates|1992|172|60|s|86
TVL|Matteo Jorgenson|1999|188|73|s|86
TVL|Cian Uijtdebroeks|2003|178|65|s|76
TVL|Olav Kooij|2001|177|74|v|86
TVL|Christophe Laporte|1992|177|70|k|70
TVL|Dylan van Baarle|1992|187|78|k|62
TVL|Victor Campenaerts|1991|181|71|t|78
TVL|Tiesj Benoot|1994|181|72|k|66
TVL|Jan Tratnik|1990|181|70|d|64
TVL|Wilco Kelderman|1991|188|73|s|62
TVL|Edoardo Affini|1996|188|75|t|66
TVL|Timo Kielich|2002|188|74|d|56
TVL|Bart Lemmen|2000|181|71|d|56
SOQ|Remco Evenepoel|2000|171|61|s|97
SOQ|Tim Merlier|1992|186|78|v|88
SOQ|Mikel Landa|1989|173|61|c|78
SOQ|Julian Alaphilippe|1992|173|62|p|82
SOQ|Paul Magnier|2004|183|76|v|80
SOQ|Yves Lampaert|1991|182|78|k|68
SOQ|Kasper Asgreen|1995|190|80|k|74
SOQ|Jan Hirt|1991|183|66|c|66
SOQ|Ilan Van Wilder|2000|176|62|c|74
SOQ|Gianni Moscon|1994|180|75|k|58
SOQ|Mauri Vansevenant|1999|179|59|c|64
SOQ|Tim Declercq|1989|188|82|d|58
SOQ|Mattia Cattaneo|1990|177|65|d|60
SOQ|James Knox|1995|177|61|c|66
SOQ|Casper Pedersen|1996|185|78|d|58
RBH|Primož Roglič|1989|177|65|s|96
RBH|Florian Lipowitz|2000|190|70|s|80
RBH|Jai Hindley|1996|183|65|s|82
RBH|Aleksandr Vlasov|1996|184|71|s|80
RBH|Daniel Felipe Martínez|1996|171|62|s|82
RBH|Jordi Meeus|1998|187|78|v|76
RBH|Danny van Poppel|1993|180|70|v|62
RBH|Sam Welsford|1996|177|76|v|80
RBH|Laurence Pithie|2002|184|73|k|72
RBH|Maximilian Schachmann|1994|181|68|p|70
RBH|Nico Denz|1994|181|72|d|62
RBH|Ryan Mullen|1994|185|75|t|62
RBH|Matteo Sobrero|1997|190|78|t|74
RBH|Lennard Kämna|1996|183|65|c|74
RBH|Giovanni Aleotti|1999|181|65|s|62
RBH|Bob Jungels|1992|186|74|t|62
RBH|Marco Haller|1991|184|76|d|50
IGD|Egan Bernal|1997|175|60|c|78
IGD|Thymen Arensman|1999|187|70|s|78
IGD|Carlos Rodríguez|2001|172|59|s|82
IGD|Filippo Ganna|1996|193|82|t|95
IGD|Geraint Thomas|1986|183|72|s|70
IGD|Josh Tarling|2004|192|77|t|88
IGD|Tobias Foss|1997|189|76|t|80
IGD|Ethan Hayter|1998|177|70|t|76
IGD|Michał Kwiatkowski|1990|176|70|k|66
IGD|Magnus Sheffield|2002|177|68|k|72
IGD|Ben Turner|1999|183|76|k|64
IGD|Laurens De Plus|1995|180|66|c|58
IGD|Connor Swift|1995|180|70|d|55
LTK|Mads Pedersen|1995|180|76|k|92
LTK|Jonathan Milan|2000|194|82|v|92
LTK|Juan Ayuso|2002|183|70|s|86
LTK|Giulio Ciccone|1994|178|58|c|82
LTK|Mattias Skjelmose|2000|187|70|s|78
LTK|Jasper Stuyven|1992|180|72|k|74
LTK|Tao Geoghegan Hart|1995|188|69|s|66
LTK|Quinn Simmons|2001|188|74|k|64
LTK|Toms Skujiņš|1991|180|68|c|62
LTK|Edward Theuns|1991|180|73|k|58
LTK|Mathias Vacek|2002|186|75|t|64
LTK|Carlos Verona|1992|176|62|c|58
LTK|Jacopo Mosca|1993|183|73|d|52
LTK|Simone Consonni|1995|178|70|d|50
ADC|Mathieu van der Poel|1995|184|78|k|98
ADC|Jasper Philipsen|1998|176|74|v|92
ADC|Kaden Groves|1998|183|74|v|78
ADC|Silvan Dillier|1990|182|73|d|66
ADC|Gianni Vermeersch|1992|184|75|k|62
ADC|Søren Kragh Andersen|1994|190|80|t|62
ADC|Xandro Meurisse|1992|180|64|c|55
ADC|Quinten Hermans|1995|181|71|k|56
ADC|Edward Planckaert|1995|181|72|k|58
ADC|Stefano Oldani|1998|183|73|k|56
ADC|Michael Gogl|1993|188|77|d|54
ADC|Timothy Dupont|1987|180|73|v|52
ADC|Oscar Riesebeek|1992|182|72|k|56
ADC|Robert Stannard|1998|188|74|d|54
DAT|Paul Seixas|2006|184|65|s|76
DAT|Felix Gall|1998|184|64|s|76
DAT|Ben O'Connor|1995|174|62|s|78
DAT|Bruno Armirail|1994|182|68|t|66
DAT|Aurélien Paret-Peintre|1996|178|62|c|70
DAT|Oliver Naesen|1990|183|75|k|62
DAT|Dorian Godon|1996|176|68|p|70
DAT|Sam Bennett|1990|176|72|v|66
DAT|Clément Berthet|1998|172|60|c|62
DAT|Callum Scotson|1996|182|70|d|56
DAT|Nicolas Prodhomme|1997|177|63|c|56
DAT|Jaakko Hänninen|1999|184|70|d|56
GFC|Romain Grégoire|2003|175|66|p|82
GFC|Stefan Küng|1993|193|83|t|88
GFC|David Gaudu|1996|171|60|c|76
GFC|Valentin Madouas|1996|183|72|k|66
GFC|Paul Penhoët|2002|182|75|v|66
GFC|Arnaud Démare|1991|177|74|v|72
GFC|Quentin Pacher|1992|182|68|p|58
GFC|Lewis Askey|2001|187|72|k|60
GFC|Rudy Molard|1989|175|63|c|58
GFC|Jake Stewart|1999|180|74|v|62
GFC|Laurent Pichon|1986|181|73|d|50
EFE|Richard Carapaz|1993|169|62|s|84
EFE|Ben Healy|2000|175|65|p|88
EFE|Neilson Powless|1996|182|70|k|74
EFE|Alberto Bettiol|1993|181|72|k|74
EFE|Michael Valgren|1992|188|78|k|62
EFE|Magnus Cort|1993|181|72|p|74
EFE|Hugh Carthy|1994|193|69|c|74
EFE|Jefferson Cepeda|1996|168|60|c|66
EFE|Mikkel Honoré|1997|187|70|s|62
EFE|Archie Ryan|2002|178|62|c|70
EFE|Rúben Guerreiro|1994|173|60|c|58
EFE|Marijn van den Berg|1999|187|74|k|56
EFE|Andrea Piccolo|2001|172|60|c|60
MOV|Enric Mas|1995|181|62|s|78
MOV|Iván Romeo|2003|179|65|s|74
MOV|Pablo Castrillo|2001|172|60|c|70
MOV|Einer Rubio|1998|170|58|c|66
MOV|Nairo Quintana|1990|167|58|c|70
MOV|Oier Lazkano|1999|185|71|k|74
MOV|Will Barta|1996|183|68|d|62
MOV|Iván García Cortina|1995|182|75|k|66
MOV|Fernando Gaviria|1994|177|74|v|68
MOV|Jon Barrenetxea|2000|172|62|p|62
MOV|Lorenzo Milesi|2000|189|74|t|62
MOV|Davide Formolo|1992|177|64|c|62
MOV|Sebastián Mora|1988|181|75|d|48
JAY|Michael Matthews|1990|180|74|p|74
JAY|Eddie Dunbar|1996|180|64|c|76
JAY|Luke Plapp|2000|183|70|t|78
JAY|Dylan Groenewegen|1993|181|78|v|82
JAY|Mauro Schmid|2000|181|70|k|70
JAY|Filippo Zana|1999|172|63|c|68
JAY|Lucas Hamilton|1996|179|62|c|62
JAY|Chris Harper|1995|176|62|c|62
JAY|Luka Mezgec|1988|183|78|v|58
JAY|Elmar Reinders|1993|191|82|d|52
JAY|Christopher Juul-Jensen|1989|184|75|d|52
JAY|Kelland O'Brien|2001|182|75|t|62
ICW|Biniam Girmay|2000|177|70|v|84
ICW|Louis Meintjes|1992|168|58|c|66
ICW|Georg Zimmermann|1997|187|70|k|68
ICW|Alexey Lutsenko|1992|175|66|p|74
ICW|Lorenzo Rota|1995|180|68|k|58
ICW|Laurenz Rex|2000|186|73|k|62
ICW|Gerben Thijssen|1998|180|73|v|66
ICW|Mike Teunissen|1992|181|70|v|62
ICW|Taco van der Hoorn|1993|185|72|d|50
ICW|Andrea Pasqualon|1988|179|71|k|56
ICW|Dries De Bondt|1991|188|77|d|56
ICW|Simone Velasco|1995|173|63|p|58
COF|Guillaume Martin|1993|172|60|c|64
COF|Emanuel Buchmann|1992|183|64|c|66
COF|Ion Izagirre|1989|172|62|c|64
COF|Axel Zingle|1999|183|72|k|66
COF|Bryan Coquard|1992|173|68|v|62
COF|Dylan Teuns|1992|182|72|p|72
COF|Benjamin Thomas|1995|180|72|t|70
COF|Alexandre Delettre|1999|177|68|p|62
COF|Jesús Herrada|1990|175|65|d|60
COF|Victor Lafay|1996|176|66|p|66
COF|Max Walscheid|1993|188|82|v|56
IPT|Derek Gee|1997|186|74|s|70
IPT|Michael Woods|1986|175|63|c|72
IPT|Krists Neilands|1994|181|66|p|64
IPT|Corbin Strong|2000|180|72|v|74
IPT|Ethan Vernon|2000|181|71|t|72
IPT|Mads Würtz Schmidt|1996|188|79|d|60
IPT|Joseph Blackmore|1999|178|62|c|62
IPT|Jonas Rutsch|1998|187|76|k|60
IPT|Guillaume Boivin|1989|180|72|d|50
IPT|Hugo Houle|1990|177|67|d|52
UXM|Jonas Abrahamsen|1996|185|74|k|66
UXM|Tobias Halland Johannessen|2000|182|65|s|74
UXM|Søren Wærenskjold|2000|193|83|t|84
UXM|Alexander Kristoff|1987|181|78|v|60
UXM|Andreas Leknessund|1999|186|72|s|66
UXM|Rasmus Tiller|1996|183|71|k|62
UXM|Markus Hoelgaard|1994|183|74|v|60
UXM|Anders Halland Johannessen|2000|186|75|k|60
UXM|Embret Svestad-Bårdseng|2000|186|74|d|56
TPP|Oscar Onley|2002|181|62|s|78
TPP|Max Poole|2003|182|68|s|70
TPP|Frank van den Broek|2001|184|70|s|64
TPP|Tobias Lund Andresen|2002|187|78|v|64
TPP|Warren Barguil|1992|182|62|c|62
TPP|Pavel Bittner|2003|188|78|v|56
TPP|Timo Roosen|1992|182|75|v|52
TPP|Niklas Märkl|1999|190|78|d|54
TPP|John Degenkolb|1989|180|77|k|62
TBV|Antonio Tiberi|2001|181|63|s|76
TBV|Lenny Martinez|2003|172|58|c|74
TBV|Santiago Buitrago|1999|178|60|c|68
TBV|Phil Bauhaus|1994|187|79|v|68
TBV|Matej Mohorič|1994|186|75|k|74
TBV|Jack Haig|1993|180|63|c|66
TBV|Damiano Caruso|1987|181|66|c|66
TBV|Pello Bilbao|1990|171|60|s|66
TBV|Fred Wright|1999|188|74|k|70
TBV|Sergio Higuita|1997|169|59|c|66
TBV|Edoardo Zambanini|2000|181|69|d|54
XDS|Harold Tejada|1997|170|58|c|66
XDS|Christian Scaroni|1997|180|66|p|64
XDS|Clément Champoussin|1998|178|62|c|66
XDS|Wout Poels|1987|184|66|c|66
XDS|Michele Gazzoli|2001|183|72|v|66
XDS|Cees Bol|1995|188|80|v|66
XDS|Davide Ballerini|1994|182|75|k|62
XDS|Lorenzo Fortunato|1996|178|62|c|62
XDS|Yevgeniy Fedorov|2000|183|71|d|56
LOT|Arnaud De Lie|2002|180|72|v|82
LOT|Maxim Van Gils|1999|181|66|p|74
LOT|Lennert Van Eetvelt|2001|180|64|s|70
LOT|Brent Van Moer|1998|181|71|k|66
LOT|Jasper De Buyst|1993|182|74|v|58
LOT|Milan Menten|2000|188|75|k|58
LOT|Andreas Kron|1998|179|66|p|64
LOT|Alec Segaert|2003|188|79|t|68
LOT|Jenno Berckmoes|2001|177|61|p|66
`;

  /** Coureuses, dans le même format. */
  const WOMEN = `
SDW|Lotte Kopecky|1995|171|66|k|95
SDW|Lorena Wiebes|1999|171|60|v|100
SDW|Anna van der Breggen|1990|168|56|s|90
SDW|Mischa Bredewold|2000|181|59|p|78
SDW|Blanka Vas|2001|163|56|p|77
SDW|Femke Gerritse|2001|172|59|k|70
SDW|Marta Lach|1997|166|57|k|68
SDW|Femke Markus|1996|176|66|t|64
SDW|Mikayla Harvey|1998|171|55|c|62
SDW|Barbara Guarischi|1990|165|58|v|62
SDW|Elena Cecchini|1992|166|56|d|60
SDW|Marie Schreiber|2003|165|54|k|58
FDW|Demi Vollering|1996|172|57|s|100
FDW|Juliette Labous|1998|165|54|s|82
FDW|Elise Chabbey|1993|166|55|p|77
FDW|Évita Muzic|1999|162|50|c|80
FDW|Ally Wollaston|2001|170|61|v|82
FDW|Amber Kraak|1994|163|52|t|72
FDW|Vittoria Guazzini|2000|170|64|t|74
FDW|Célia Gery|2006|168|55|p|64
FDW|Loes Adegeest|1996|172|60|t|66
FDW|Léa Curinier|2001|170|53|p|62
FDW|Marie Le Net|2000|170|62|k|62
FDW|Jade Wiel|2000|163|56|k|62
LTW|Elisa Balsamo|1998|170|58|v|88
LTW|Niamh Fisher-Black|2000|160|51|c|82
LTW|Gaia Realini|2001|150|42|c|80
LTW|Riejanne Markus|1994|181|61|s|80
LTW|Anna Henderson|1998|170|60|t|78
LTW|Shirin van Anrooij|2002|172|57|k|78
LTW|Isabella Holmgren|2005|165|51|c|74
LTW|Ellen van Dijk|1987|182|74|t|74
LTW|Emma Norsgaard|1999|172|66|v|70
LTW|Lucinda Brand|1989|168|58|k|68
LTW|Lizzie Deignan|1988|168|57|k|64
LTW|Amanda Spratt|1987|161|55|c|64
UAW|Elisa Longo Borghini|1991|170|59|s|95
UAW|Silvia Persico|1997|164|53|k|76
UAW|Maëva Squiban|2002|166|54|p|77
UAW|Lara Gillespie|2001|170|63|v|76
UAW|Karlijn Swinkels|1998|170|60|p|74
UAW|Brodie Chapman|1991|172|58|t|72
UAW|Dominika Włodarczyk|2001|172|52|c|72
UAW|Eleonora Camilla Gasparrini|2002|166|57|v|70
UAW|Erica Magnaldi|1992|161|45|c|68
UAW|Greta Marturano|1998|165|51|c|60
UAW|Elynor Bäckstedt|2001|175|66|d|58
CSR|Katarzyna Niewiadoma|1994|169|49|s|93
CSR|Chloé Dygert|1997|178|66|t|84
CSR|Antonia Niedermaier|2003|163|52|s|78
CSR|Neve Bradbury|2002|165|50|c|77
CSR|Chiara Consonni|1999|165|59|v|76
CSR|Zoe Bäckstedt|2004|176|68|t|76
CSR|Cecilie Uttrup Ludwig|1995|168|54|c|72
CSR|Ricarda Bauernfeind|2000|166|52|c|66
CSR|Soraya Paladin|1993|166|59|p|64
CSR|Agnieszka Skalniak-Sójka|1997|170|61|t|62
CSR|Maike van der Duin|2001|174|66|v|60
CSR|Tiffany Cromwell|1988|166|50|d|54
TVW|Pauline Ferrand-Prévot|1992|165|51|c|98
TVW|Marianne Vos|1987|168|58|k|90
TVW|Marion Bunel|2004|166|50|c|74
TVW|Fem van Empel|2002|173|58|k|76
TVW|Femke de Vries|1994|170|55|c|68
TVW|Viktória Chladoňová|2006|168|54|c|66
TVW|Linda Riedmann|2003|170|58|p|64
TVW|Martina Fidanza|1999|170|60|v|68
TVW|Nienke Veenhoven|2004|175|65|v|64
TVW|Imogen Wolff|2006|170|60|k|60
TVW|Eva van Agt|1997|178|65|d|58
TVW|Margaux Vigie|1995|171|58|d|54
MOW|Marlen Reusser|1991|180|66|s|94
MOW|Liane Lippert|1998|168|56|p|80
MOW|Cat Ferguson|2006|166|55|k|78
MOW|Mareille Meijering|1995|163|54|c|70
MOW|Arlenis Sierra|1992|163|57|v|62
MOW|Floortje Mackaij|1995|170|59|k|60
MOW|Olivia Baril|1997|165|53|p|62
MOW|Claire Steels|1986|163|51|c|60
MOW|Paula Patiño|1997|158|48|c|60
MOW|Carys Lloyd|2006|168|59|v|60
MOW|Aude Biannic|1991|168|59|d|54
AGW|Kimberley Le Court|1996|168|56|p|86
AGW|Sarah Gigante|2000|163|50|c|86
AGW|Justine Ghekiere|1996|163|52|c|74
AGW|Urška Žigart|1996|164|50|c|70
AGW|Ashleigh Moolman-Pasio|1985|162|52|c|70
AGW|Lore De Schepper|2005|168|53|c|58
AGW|Ilse Pluimers|2002|173|63|k|62
AGW|Gladys Verhulst-Wild|1997|164|58|v|62
AGW|Mireia Benito|1996|170|58|t|60
AGW|Alexandra Manly|1996|163|53|k|58
AGW|Julie Van de Velde|1993|170|58|t|58
LAW|Mavi García|1984|173|53|c|78
LAW|Monica Trinca Colonel|1999|167|53|s|76
LAW|Letizia Paternoster|1999|164|53|v|72
LAW|Ruby Roseman-Gannon|1998|167|57|p|72
LAW|Silke Smulders|2001|163|51|c|68
LAW|Georgia Baker|1994|179|66|v|64
LAW|Amber Pate|1995|172|62|t|64
LAW|Ella Wyllie|2002|168|54|c|62
LAW|Jeanne Korevaar|1996|178|59|d|58
LAW|Quinty Ton|1998|172|61|d|54
FEW|Puck Pieterse|2002|168|58|p|88
FEW|Pauliena Rooijakkers|1993|171|58|c|78
FEW|Yara Kastelijn|1997|164|52|c|74
FEW|Christina Schweinberger|1996|170|60|t|68
FEW|Julie De Wilde|2002|180|62|v|66
FEW|Ceylin del Carmen Alvarado|1998|167|56|k|64
FEW|Sara Casasola|1999|163|53|k|60
FEW|Carina Schrempf|1994|170|61|k|60
FEW|Flora Perkins|2003|161|58|p|58
FEW|Millie Couzens|2003|172|58|v|56
FEW|Evy Kuijpers|1995|168|59|d|54
PPW|Charlotte Kool|1999|175|66|v|86
PPW|Pfeiffer Georgi|2000|173|60|k|80
PPW|Franziska Koch|2000|174|62|k|76
PPW|Megan Jastrab|2002|165|58|v|68
PPW|Marta Cavalli|1998|167|53|c|66
PPW|Nienke Vinke|2004|170|55|c|66
PPW|Eleonora Ciabocco|2004|165|53|p|66
PPW|Rachele Barbieri|1997|167|55|v|66
PPW|Juliana Londoño|2005|160|49|s|60
PPW|Francesca Barale|2003|165|53|c|62
PPW|Josie Nelson|2002|168|58|k|60
UXW|Linda Zanetti|2002|160|60|v|68
UXW|Anniina Ahtosalo|2003|166|60|v|68
UXW|Rebecca Koerner|2000|176|66|t|66
UXW|Mie Bjørndal Ottestad|1997|172|58|s|66
UXW|Katrine Aalerud|1994|168|54|c|66
UXW|Maria Giulia Confalonieri|1993|168|55|v|64
UXW|Susanne Andersen|1998|170|60|v|60
UXW|Anouska Koster|1993|165|56|k|58
UXW|Teuntje Beekhuis|1995|178|66|d|56
UXW|Elinor Barker|1994|163|56|d|54
UXW|Simone Boilard|2000|165|55|p|56
HPW|Ruth Edwards|1993|175|60|t|70
HPW|Thalita de Jong|1993|167|56|k|70
HPW|Barbara Malcotti|2000|165|52|c|66
HPW|Mona Mitterwallner|2002|158|51|c|62
HPW|Kathrin Schweinberger|1996|166|58|v|62
HPW|Daria Pikulik|1997|165|54|v|64
HPW|Maggie Coles-Lyster|1999|170|63|v|60
HPW|Katia Ragusa|1997|165|54|k|60
HPW|Marit Raaijmakers|1999|172|60|d|56
HPW|Silvia Zanardi|2000|165|56|k|56
HPW|Lily Williams|1994|173|61|d|54
CTC|Franziska Brauße|1998|167|60|t|68
CTC|Sarah Van Dam|2001|162|58|k|68
CTC|Marta Jaskulska|2000|173|62|t|60
CTC|Sandra Alonso|1998|163|55|v|60
CTC|Sara Fiorin|2003|165|59|v|60
CTC|Elena Hartmann|1990|172|60|t|58
CTC|Dilyxine Miermont|2000|165|54|p|56
CTC|Daniek Hengeveld|2002|176|66|v|56
CTC|Kristýna Burlová|2002|168|58|k|54
CTC|Fariba Hashimi|2003|162|52|c|52
RLW|Tamara Dronova-Balabolina|1993|165|55|t|60
RLW|Petra Stiasny|2001|160|43|c|62
RLW|Elena Pirrone|1999|163|54|t|56
RLW|Sylvie Swinkels|2000|174|62|v|54
RLW|Morgane Coston|1990|167|54|c|54
RLW|Mia Griffin|1998|173|65|v|54
RLW|Antri Christoforou|1992|166|53|k|52
RLW|Giorgia Vettorello|2000|168|56|d|50
RLW|Kaja Rysz|1999|170|60|d|48
EFW|Kristen Faulkner|1992|172|59|k|84
EFW|Cédrine Kerbaol|2001|166|57|s|82
EFW|Noemi Rüegg|2001|168|56|p|82
EFW|Magdeleine Vallieres|2001|165|52|c|80
EFW|Kim Cadzow|2001|174|57|s|74
EFW|Letizia Borghesi|1998|168|57|k|72
EFW|Alison Jackson|1988|168|59|k|66
EFW|Veronica Ewers|1994|163|48|c|66
EFW|Sarah Roy|1986|172|64|v|60
EFW|Nina Berton|2001|165|52|c|58
EFW|Babette van der Wolf|2004|172|62|v|56
`;

  const DURATIONS = [1, 5, 10, 15, 30, 45, 60, 120, 180, 240, 300, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 9000, 10800, 14400, 18000];
  const PHYSIO_KEYS = ['cp1', 'vo2max', 'hrRest', 'hrMax', 'fI', 'mfo', 'fatmax', 'glyMuscle', 'glyLiver', 'glyFill', 'sweatMax', 'sweatNa', 'tcrit', 'heatAcc', 'altAcc', 'buffer', 'cafHalf'];

  const lerp = (r, t) => r[0] + (r[1] - r[0]) * t;
  const round = (x, d) => { const k = Math.pow(10, d || 0); return Math.round(x * k) / k; };

  /** Nombre pseudo-aléatoire stable dans [−1, 1] tiré d'un texte (individualité d'un coureur). */
  function noise(text, salt) {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  }

  const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /** Courbe de puissance (W) à une durée d (s) : PC + W′ / (d + τ) jusqu'à 20 min (τ = W′ / (Pmax − PC), donc Pmax à 0 s), puis la fatigue
   *  ramène à la FTP à 60 min et à ~85 % de celle-ci à 5 h. */
  function curve(cp, wPrimeJ, pmax, ftp) {
    const tau = wPrimeJ / Math.max(1, pmax - cp);
    const model = (d) => cp + wPrimeJ / (d + tau);
    const p1200 = model(1200);
    return (d) => {
      if (d <= 1200) return model(d);
      if (d <= 3600) return p1200 * Math.pow(d / 1200, Math.log(ftp / p1200) / Math.log(3));
      return ftp * Math.pow(d / 3600, -0.09);
    };
  }

  /** Un type de coureur aux plages des femmes. */
  function womenType(type) {
    const ty = TYPES[type], out = Object.assign({}, ty, { label: LABEL_F[type] || ty.label });
    for (const k of ['cp', 'pm', 'wp', 'vo2', 'buf']) out[k] = ty[k].map((v) => v * FEMALE[k]);
    out.hr = ty.hr.map((v) => v + FEMALE.hr);
    return out;
  }

  /** Profil physiologique d'un coureur { name, team, born, height, weight, type, level } → { rider, pro } (format de la bibliothèque, library.js). */
  function build(r, now) {
    const f0 = r.sex === 'f', ty = f0 ? womenType(r.type) : TYPES[r.type], t = Math.max(0, Math.min(1, r.level / 100)), w = r.weight;
    const nz = (s) => noise(r.name, s);
    const cpKg = lerp(ty.cp, t) * (1 + 0.012 * nz(1));
    const cp = Math.round(cpKg * w);
    const pmax = Math.round(lerp(ty.pm, t) * (1 + 0.025 * nz(2)) * w / 10) * 10;
    const wPrime = round(lerp(ty.wp, t) * (1 + 0.04 * nz(3)) * w, 1);       // kJ
    const ftp = Math.round(cp * ty.ftp);
    const f = curve(cp, wPrime * 1000, pmax, ftp);
    const records = {};
    for (const d of DURATIONS) records[d] = Math.round(f(d));
    const p5 = f(300);
    const age = Math.max(18, (now ? new Date(now).getFullYear() : new Date().getFullYear()) - r.born);
    const physio = {};
    for (const k of PHYSIO_KEYS) physio[k] = '';
    Object.assign(physio, {
      cp1: Math.round(cp * ty.cp1),
      vo2max: round(lerp(ty.vo2, t) + 1.2 * nz(4), 1),
      fI: Math.round(lerp(ty.fI, t) + 2 * nz(5)),
      hrRest: Math.round(lerp(ty.hr, 1 - t) + 1.5 * nz(6)),
      hrMax: Math.round(208 - 0.7 * age + 4 * nz(7)),
      buffer: round(lerp(ty.buf, t), 2),
      glyFill: 95,
    });
    return {
      rider: {
        name: r.name, avatar: '', sex: f0 ? 'f' : 'm', birthDate: '', age, weight: w, height: r.height,
        gut: 1,                       // les professionnels s'entraînent à absorber 90 à 120 g de glucides par heure
        ftp, cp, wPrime, pmax, records, physio,
      },
      pro: { team: r.team, teamName: TEAMS[r.team], sex: f0 ? 'f' : 'm', type: r.type, typeLabel: ty.label, level: r.level, p5: Math.round(p5), wkg: round(cp / w, 2) },
    };
  }

  /** Coureurs bruts, dans l'ordre des équipes : les hommes, puis les femmes. */
  const read = (text, sex) => text.trim().split('\n').map((line) => {
    const [team, name, born, height, weight, type, level] = line.split('|');
    return { team, name, sex, born: +born, height: +height, weight: +weight, type: T[type], level: +level, id: 'pro:' + slug(name) };
  });
  const RIDERS = read(PROS, 'm').concat(read(WOMEN, 'f'));

  /** Sexe d'une équipe ('m' ou 'f') ; les hommes pour une équipe inconnue. */
  const womenTeams = new Set(RIDERS.filter((r) => r.sex === 'f').map((r) => r.team));
  const teamSex = (team) => (womenTeams.has(team) ? 'f' : 'm');

  /** Peloton d'une course : 'f' (femmes), 'm' (hommes) ou 'x' (mixte) ; sans choix, celui du sexe donné. */
  const fieldOf = (field, sex) => (field === 'f' || field === 'm' || field === 'x' ? field : sex === 'f' ? 'f' : 'm');

  const cache = new Map();
  let overrides = new Map();          // 'pro:nom' → élément de la bibliothèque qui remplace le profil d'origine (le coureur modifié et enregistré)

  /**
   * Coureurs modifiés par l'utilisateur : un athlète de la bibliothèque (library.js) qui porte le nom d'un coureur du World Tour remplace son profil
   * d'origine (on ouvre le coureur sur la page Athlète, on le modifie, puis « Enregistrer » le range dans la bibliothèque sous le même nom).
   * À appeler avec la liste des athlètes de la bibliothèque à chaque lecture de celle-ci ; sans modification, tout reste d'origine.
   */
  function setOverrides(list) {
    const next = new Map();
    for (const it of list || []) {
      if (!it || !it.data || !it.data.rider || typeof it.name !== 'string') continue;
      const id = 'pro:' + slug(it.name);
      if (RIDERS.some((r) => r.id === id) && (!next.has(id) || it.savedAt > next.get(id).savedAt)) next.set(id, it);
    }
    const same = next.size === overrides.size && Array.from(next).every(([k, v]) => overrides.get(k) && overrides.get(k).savedAt === v.savedAt && overrides.get(k).id === v.id);
    if (same) return;
    overrides = next;
    cache.clear();
  }

  /** Élément « athlète » de la bibliothèque pour un coureur : { id ('pro:nom'), name, savedAt, data ({ rider }), pro, edited, libId }. */
  function item(r) {
    if (!cache.has(r.id)) {
      const b = build(r), ov = overrides.get(r.id);
      if (ov) {
        const rider = ov.data.rider;
        cache.set(r.id, { id: r.id, name: r.name, savedAt: ov.savedAt, data: { rider }, edited: true, libId: ov.id,
          pro: Object.assign({}, b.pro, { wkg: round((Number(rider.cp) || Number(rider.ftp) || 0) / (Number(rider.weight) || 72), 2), p5: Math.round(PYR.physio && PYR.physio.buildAthlete ? PYR.physio.buildAthlete(rider).mmp(300) : b.pro.p5) }) });
      } else cache.set(r.id, { id: r.id, name: r.name, savedAt: 0, data: { rider: b.rider }, pro: b.pro });
    }
    return cache.get(r.id);
  }

  /** Les coureurs (éléments de bibliothèque), triés par équipe puis par niveau décroissant ; sex : 'm' ou 'f', tous sans lui. */
  const all = (sex) => (sex ? RIDERS.filter((r) => r.sex === sex) : RIDERS).map(item);
  const find = (id) => { const r = RIDERS.find((x) => x.id === id); return r ? item(r) : null; };
  const has = (id) => RIDERS.some((x) => x.id === id);
  /** Identifiant « pro:nom » du coureur du World Tour qui porte ce nom, ou '' (insensible aux accents et à la casse). */
  const idOfName = (name) => { const id = 'pro:' + slug(String(name || '')); return has(id) ? id : ''; };

  /** Rapport FTP / CdA (W/m²) en position route, avec le CdA du corps seul (physics.bodyCda : taille, poids, ou valeur saisie). */
  function wattsPerCdA(it) {
    const r = it.data.rider, P = PYR.physics;
    const cda = P && P.bodyCda ? P.bodyCda(r).road : 0.92 * 0.335;
    return round(r.ftp / cda, 0);
  }

  PYR.pros = { TYPES, womenType, curve, DURATIONS, PHYSIO_KEYS, FEMALE, TEAMS, TEAM_COLORS, teamSex, fieldOf, RIDERS, build, item, all, find, has, idOfName, setOverrides, wattsPerCdA };
})(globalThis.PYR = globalThis.PYR || {});
