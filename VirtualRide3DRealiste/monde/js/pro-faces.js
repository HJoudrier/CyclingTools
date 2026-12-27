/* Virtual Ride 3D Réaliste — visages des coureurs du World Tour. Chaque ligne décrit un coureur par des proportions et des couleurs, relevées
   sur sa photo libre de Wikimedia Commons (aucune photo n'est gardée ici) ; le modèle de visage (rider-shading.js, faceMove) s'y déforme.
     nom | 16 traits (dixièmes, dans l'ordre de faceTraits) | peau | cheveux | iris | barbe | sourcils
   Les coureurs sont rangés par équipe (@code, celui de Commun/js/engine/pros.js), qui donne leur maillot (team-kits.js).
   Barbe : 0 rasé, 1 joues et menton, 2 moustache, 3 bouc et moustache, suivi de sa densité (15 : barbe de densité 0,5). Sourcils : épaisseur,
   en dixièmes. Un nom seul, ou absent de la liste, garde un visage tiré de son identité. */
const LIST = `
@UAE
Tadej Pogačar|5 -6 2 10 -10 -6 -10 -2 5 10 -1 0 -8 -10 5 0|e4b191|80633f|5f86a6|0|-2
João Almeida|6 2 -9 -6 10 -6 -7 6 -7 -9 2 0 6 -3 1 0|dba383|1c1613|4a2c18|13|6
Adam Yates|4 -5 3 -1 -8 3 -9 0 4 3 -4 0 -7 -3 7 0|dba383|33241a|4a2c18|16|0
Jay Vine|5 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0|dba383|5a4330|5f86a6|12|0
Isaac del Toro|0 -6 0 0 -5 4 -10 3 -12 -12 0 0 2 12 0 0|b97f5c|1c1613|4a2c18|0|3
Brandon McNulty|10 10 0 0 4 -7 -2 0 0 -6 4 0 11 -8 0 0|cf9571|33241a|75593a|13|0
Marc Hirschi|7 8 2 -5 2 -11 6 2 2 5 -6 0 5 -10 -9 0|e4b191|33241a|76878f|13|2
Jhonatan Narváez|10 10 0 0 8 0 -10 2 3 5 11 0 0 -9 0 0|b97f5c|1c1613|4a2c18|22|2
Tim Wellens|8 -4 2 -3 11 7 6 2 8 10 -4 0 -2 -8 -1 0|dba383|33241a|75593a|13|2
Marc Soler|2 3 -4 3 0 6 -4 3 2 -10 11 4 6 10 -3 0|cf9571|33241a|4a2c18|12|3
Pavel Sivakov|8 10 0 0 10 10 -5 0 -12 -9 -2 0 -2 0 0 0|e4b191|80633f|5f86a6|0|0
Nils Politt|9 2 1 -2 6 7 6 3 4 8 1 0 3 4 -4 0|cf9571|33241a|75593a|12|3
Florian Vermeersch|2 -4 6 -4 -1 -3 6 0 -3 -4 3 0 8 10 -2 0|dba383|80633f|76878f|12|0
Pascal Ackermann|0 1 -5 -10 -3 -4 -1 -4 -2 -1 -9 0 -8 1 8 0|e4b191|ab8c5a|76878f|0|-4
Jan Christen|9 2 1 12 -3 -1 3 6 -5 3 -1 0 1 1 -2 0|cf9571|1c1613|75593a|12|6
Domen Novak|1 6 -1 -11 -11 2 7 -3 2 -1 -12 0 -1 10 -7 6|e4b191|5a4330|5f86a6|0|-3
Felix Großschartner|10 8 0 0 9 8 2 0 -7 6 2 0 -4 -8 0 0|dba383|5a4330|5f86a6|13|0
Mikkel Bjerg|5 8 -8 -12 -9 5 -7 1 -1 5 -10 0 -7 7 -7 0|dba383|5a4330|66744c|11|1
Rui Oliveira|0 -6 -5 5 -9 1 -2 6 -8 -3 -6 0 -7 5 11 0|cf9571|5a4330|4a2c18|0|6
Vegard Stake Laengen|4 -4 -9 -9 0 -12 -8 3 -6 -10 8 0 11 6 -4 0|e4b191|33241a|75593a|12|3
Sebastian Molano|4 -3 -7 -3 -12 9 3 8 0 6 -11 0 -4 8 5 0|b97f5c|1c1613|4a2c18|12|8
Matteo Trentin|3 -5 -7 -6 0 -10 -12 -2 4 -1 10 0 -8 -2 -6 0|dba383|80633f|5f86a6|33|-2
@TVL
Jonas Vingegaard|3 -6 -5 -1 -6 -6 -3 -4 0 5 1 0 -4 -4 3 0|dba383|ab8c5a|5f86a6|0|-4
Wout van Aert|0 -6 -9 -3 -12 -5 -12 4 -8 -11 -10 0 -9 11 11 0|dba383|33241a|4a2c18|12|4
Sepp Kuss|2 -6 5 -2 -9 -6 6 2 -4 7 -8 0 -5 2 -1 0|dba383|5a4330|4a2c18|12|2
Simon Yates|9 4 5 2 4 0 -11 1 11 0 9 0 3 -10 -10 0|dba383|33241a|4a2c18|13|1
Matteo Jorgenson|10 2 1 11 2 -4 -10 -6 9 9 11 0 9 -11 5 0|e4b191|ab8c5a|5f86a6|0|-6
Cian Uijtdebroeks|5 0 0 0 0 0 0 3 0 0 0 0 0 0 0 0|dba383|1c1613|4a2c18|0|3
Olav Kooij|8 0 0 0 5 9 6 0 -12 -4 -5 0 3 -2 0 0|e4b191|80633f|5f86a6|0|0
Christophe Laporte|5 -6 1 -11 -2 -5 -11 4 11 8 0 0 -6 -6 0 5|cf9571|33241a|4a2c18|32|4
Dylan van Baarle|3 -6 -5 2 -4 -7 -5 -4 -3 3 1 0 -5 -8 2 0|dba383|ab8c5a|5f86a6|22|-4
Victor Campenaerts|4 2 3 -3 -4 11 1 4 -1 5 -10 0 -7 0 2 0|dba383|33241a|5f86a6|23|4
Tiesj Benoot|4 -5 -2 3 3 5 -3 3 5 2 -3 0 -1 -4 4 0|dba383|33241a|66744c|13|3
Jan Tratnik|1 -6 1 6 -3 3 -7 1 7 5 -3 0 -3 -9 9 0|e4b191|5a4330|5f86a6|14|1
Wilco Kelderman|10 9 2 10 11 -6 3 -8 3 5 8 0 6 -7 -6 0|dba383|ab8c5a|66744c|0|-8
Edoardo Affini|3 -1 -7 -7 9 2 -8 5 -7 -5 2 4 -4 -5 3 0|cf9571|1c1613|76878f|12|5
Timo Kielich|5 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0|dba383|80633f|5f86a6|0|0
Bart Lemmen|1 -2 0 0 -12 -10 -6 0 -2 9 -6 0 -9 2 0 0|cf9571|80633f|5f86a6|12|0
@SOQ
Remco Evenepoel|2 7 1 -5 -3 5 9 2 -4 1 -9 0 -3 10 2 0|dba383|80633f|75593a|12|2
Tim Merlier|2 -4 -5 0 -5 -2 -3 -2 -3 0 2 0 -2 1 2 0|e4b191|80633f|76878f|0|-2
Mikel Landa|3 -1 7 10 0 0 5 10 11 4 10 6 6 10 -11 0|cf9571|1c1613|4a2c18|13|10
Julian Alaphilippe|10 6 3 2 5 0 -9 6 4 7 5 0 4 -11 -11 0|cf9571|1c1613|4a2c18|36|6
Paul Magnier|0 2 -1 -7 4 11 12 0 0 2 -10 0 5 10 8 0|dba383|33241a|75593a|0|0
Yves Lampaert|8 5 2 9 7 4 0 4 -11 -7 2 0 -1 1 4 0|e4b191|33241a|5f86a6|11|4
Kasper Asgreen|0 -4 8 4 -10 7 8 2 -5 8 -11 0 -11 8 10 0|dba383|33241a|5f86a6|15|2
Jan Hirt|10 -4 0 0 4 0 7 0 8 4 7 0 9 2 0 0|dba383|5a4330|5f86a6|0|0
Ilan Van Wilder|10 7 -4 3 -1 9 2 0 1 8 -5 0 5 0 -10 0|dba383|5a4330|66744c|0|0
Gianni Moscon|4 6 11 6 4 5 3 7 11 9 -6 0 -6 -8 1 0|dba383|1c1613|75593a|13|7
Mauri Vansevenant|10 10 8 -8 10 -11 2 -1 8 2 7 0 10 -4 -11 0|dba383|80633f|75593a|12|-1
Tim Declercq|1 -6 -6 -3 -7 -2 -10 0 -7 -11 -1 0 -3 12 0 0|dba383|95502a|5f86a6|16|0
Mattia Cattaneo|8 2 3 12 2 5 0 4 11 4 -2 0 2 -3 11 0|dba383|1c1613|4a2c18|12|4
James Knox|6 -4 -6 6 -9 -3 -1 1 -1 4 3 0 5 5 6 0|dba383|5a4330|75593a|12|1
Casper Pedersen|1 -6 -10 0 -5 2 -11 -3 -6 -6 10 0 -5 5 6 0|dba383|ab8c5a|5f86a6|12|-3
@RBH
Primož Roglič|3 -3 -10 -2 -1 2 -8 3 -9 -7 2 4 -2 -4 11 0|dba383|1c1613|75593a|11|3
Florian Lipowitz|8 -1 11 11 -3 7 2 2 10 11 1 0 -6 -9 8 8|dba383|33241a|66744c|0|2
Jai Hindley|10 11 0 0 8 0 7 2 -10 -3 6 0 11 -6 0 0|cf9571|5a4330|75593a|12|2
Aleksandr Vlasov|9 -2 0 0 8 6 -4 0 -9 -2 3 0 4 -7 0 0|dba383|5a4330|76878f|12|0
Daniel Felipe Martínez|9 3 0 0 11 11 4 5 -8 -7 3 0 8 7 0 0|b97f5c|1c1613|4a2c18|37|5
Jordi Meeus|7 2 -1 -10 11 7 4 -1 6 8 -4 0 1 -10 -6 0|dba383|5a4330|75593a|15|-1
Danny van Poppel|3 -5 -1 4 -6 -6 -2 0 2 -2 4 0 5 3 1 3|dba383|5a4330|5f86a6|12|0
Sam Welsford|3 -4 -10 -3 10 -3 -4 0 2 -4 3 0 6 -9 3 0|cf9571|33241a|5f86a6|26|0
Laurence Pithie|4 -6 4 6 -9 3 8 2 11 12 -11 0 -4 -5 0 0|dba383|5a4330|66744c|11|2
Maximilian Schachmann|2 3 -6 -8 3 5 -1 4 -6 1 -5 0 -9 5 7 0|dba383|5a4330|75593a|14|4
Nico Denz|5 5 -1 7 0 10 4 1 -4 8 -9 0 -9 -4 5 0|dba383|33241a|76878f|35|1
Ryan Mullen|5 2 11 4 -6 -8 9 -4 11 8 -6 0 6 6 -7 6|e4b191|5a4330|76878f|0|-4
Matteo Sobrero|5 0 0 0 0 0 0 2 0 0 0 0 0 0 0 0|cf9571|33241a|4a2c18|12|2
Lennard Kämna|3 4 -3 1 -6 -11 -3 -2 -1 -6 0 0 5 2 6 0|e4b191|ab8c5a|5f86a6|0|-2
Giovanni Aleotti|6 6 3 -2 -4 3 1 8 -3 -7 -5 0 7 1 -7 0|dba383|5a4330|66744c|12|8
Bob Jungels|0 -6 -6 -9 -8 -5 -9 3 -5 -5 1 0 -3 -4 5 4|cf9571|33241a|4a2c18|0|3
Marco Haller|8 8 0 0 -2 4 10 2 8 7 -3 0 3 0 0 0|cf9571|5a4330|4a2c18|13|2
@IGD
Egan Bernal|9 6 10 12 -7 10 8 3 12 12 -7 0 -3 -3 2 0|b97f5c|1c1613|4a2c18|0|3
Thymen Arensman|2 -6 5 9 -4 0 0 0 4 0 4 0 5 -5 6 5|dba383|5a4330|76878f|0|0
Carlos Rodríguez|1 7 0 -6 3 -12 1 5 2 -8 -7 0 0 10 -5 3|dba383|33241a|4a2c18|12|5
Filippo Ganna|5 9 -10 -10 7 8 2 4 -6 -4 -9 0 2 0 -9 0|cf9571|1c1613|4a2c18|14|4
Geraint Thomas|3 6 -10 -6 4 -4 -7 3 -8 -6 0 4 -6 2 4 0|dba383|33241a|75593a|0|3
Josh Tarling|4 8 -2 -3 -3 -8 -3 4 -4 -4 6 0 4 4 1 5|cf9571|33241a|75593a|0|4
Tobias Foss|3 4 5 -11 -3 10 11 -4 -7 6 -12 0 -7 10 6 0|e4b191|ab8c5a|5f86a6|0|-4
Ethan Hayter|7 7 5 7 4 7 9 -3 -8 -5 -3 0 6 8 5 4|dba383|5a4330|76878f|11|-3
Michał Kwiatkowski|5 8 -8 9 0 -5 -4 3 8 0 5 0 7 -7 -1 0|dba383|33241a|5f86a6|12|3
Magnus Sheffield|3 -4 -10 -7 -1 -5 -9 4 -9 -6 6 0 -4 1 7 0|dba383|33241a|4a2c18|0|4
Ben Turner|6 3 3 2 7 8 -7 0 0 0 9 0 -6 5 3 6|dba383|5a4330|76878f|0|0
Laurens De Plus|7 -3 2 -4 0 6 0 0 10 5 -6 0 -1 1 4 0|dba383|80633f|75593a|0|0
Connor Swift|5 -4 -3 6 -2 0 -3 -4 -3 2 2 0 0 -3 1 5|dba383|95502a|66744c|0|-4
@LTK
Mads Pedersen|4 0 -5 2 -7 0 2 1 -5 -3 -9 0 -2 6 2 5|dba383|33241a|5f86a6|0|1
Jonathan Milan|7 -2 6 1 -1 8 6 0 9 9 4 0 4 -1 -4 0|dba383|5a4330|76878f|12|0
Juan Ayuso|2 9 -9 -6 -12 -12 -11 10 -2 -10 -4 0 8 3 -3 0|cf9571|1c1613|4a2c18|11|10
Giulio Ciccone|6 10 10 -5 -4 -10 1 6 2 1 -8 4 -3 -2 -8 0|cf9571|33241a|4a2c18|0|6
Mattias Skjelmose|9 -1 0 0 5 7 1 0 4 10 2 0 -7 -7 0 0|e4b191|80633f|5f86a6|12|0
Jasper Stuyven|2 -3 -2 -9 -5 -2 -2 4 -8 -6 -6 0 -2 6 1 0|dba383|33241a|5f86a6|12|4
Tao Geoghegan Hart|8 7 0 0 -2 1 6 -2 -1 2 -1 0 3 -1 0 0|e4b191|95502a|5f86a6|14|-2
Quinn Simmons|5 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0|dba383|95502a|5f86a6|18|0
Toms Skujiņš|2 5 -3 -2 -1 -7 -6 0 -10 -8 6 0 8 -8 -5 0|dba383|80633f|76878f|12|0
Edward Theuns|7 -2 -3 6 -4 -1 1 2 5 9 -4 0 -4 -6 -3 0|cf9571|33241a|76878f|12|2
Mathias Vacek|0 -4 -11 -10 -8 5 -7 5 -10 -7 -6 0 -4 -3 11 0|dba383|33241a|5f86a6|11|5
Carlos Verona|7 4 -8 -11 9 -8 -7 4 -4 -9 3 0 5 -4 -3 0|cf9571|33241a|4a2c18|12|4
Jacopo Mosca|0 -6 3 5 -1 -10 3 1 -7 -3 -8 0 -4 -1 8 0|dba383|80633f|75593a|12|1
Simone Consonni|3 6 -6 -4 8 7 4 2 -11 -4 2 0 -7 10 11 0|cf9571|1c1613|4a2c18|14|2
@ADC
Mathieu van der Poel|1 -6 0 0 -11 -11 1 2 -12 -10 -11 0 -2 -11 0 0|cf9571|5a4330|5f86a6|12|2
Jasper Philipsen|6 -6 4 9 6 -11 5 3 10 8 3 0 5 -9 1 3|dba383|33241a|76878f|11|3
Kaden Groves|3 -6 -2 0 6 -6 -10 0 8 4 8 0 -8 -9 6 0|dba383|5a4330|5f86a6|12|0
Silvan Dillier|7 8 -9 8 8 1 -11 7 -4 -9 11 0 3 -4 -8 0|dba383|33241a|76878f|12|7
Gianni Vermeersch|7 -1 6 0 -2 1 3 2 1 -4 0 0 9 1 -8 0|dba383|5a4330|75593a|13|2
Søren Kragh Andersen|4 -3 -9 -5 0 -1 -10 -2 -8 -3 10 0 -2 0 0 0|dba383|5a4330|5f86a6|0|-2
Xandro Meurisse|9 4 7 11 -8 7 2 -2 9 7 0 0 4 9 -1 0|dba383|ab8c5a|76878f|13|-2
Quinten Hermans|11 12 0 4 11 -4 6 -1 -5 -4 9 0 11 7 -7 0|dba383|5a4330|75593a|0|-1
Edward Planckaert|5 4 -3 -10 4 -10 -7 0 -2 -8 4 0 7 -5 0 0|dba383|5a4330|5f86a6|11|0
Stefano Oldani|5 4 11 6 -5 9 10 6 8 -1 -5 0 7 11 -2 0|dba383|33241a|4a2c18|0|6
Michael Gogl|8 -6 11 12 7 5 5 3 11 2 6 0 11 -5 0 0|dba383|33241a|75593a|0|3
Timothy Dupont|10 11 4 -11 7 12 5 0 0 8 -11 0 -8 -1 -2 0|dba383|77716a|5f86a6|14|0
Oscar Riesebeek|2 -5 -11 -7 -3 -5 -11 -5 -11 -11 5 0 1 11 6 0|dba383|80633f|5f86a6|0|-5
Robert Stannard|6 -6 1 3 7 -3 -8 5 -7 1 8 0 -6 -5 9 0|dba383|33241a|76878f|33|5
@DAT
Paul Seixas|2 9 -4 -12 9 3 6 5 3 3 -8 0 -3 1 -2 0|cf9571|5a4330|75593a|0|5
Felix Gall|8 7 9 6 -2 8 6 -3 4 11 -4 0 -6 -1 -7 0|dba383|80633f|76878f|12|-3
Ben O'Connor|8 -2 8 6 -2 10 1 4 9 9 -3 0 -2 -6 5 0|dba383|33241a|75593a|12|4
Bruno Armirail|7 3 10 7 0 8 10 3 12 10 -8 0 0 6 -1 0|dba383|33241a|4a2c18|12|3
Aurélien Paret-Peintre|2 4 -7 -2 -4 -12 2 6 -3 -9 3 0 11 6 6 0|dba383|33241a|76878f|11|6
Oliver Naesen|2 -4 -3 -3 -1 -4 2 3 -8 -5 4 0 4 9 4 0|cf9571|1c1613|76878f|12|3
Dorian Godon|9 5 3 -6 10 -1 3 -5 2 -6 -3 0 7 5 -7 0|dba383|95502a|75593a|27|-5
Sam Bennett|6 -1 0 -3 5 5 -1 -3 -1 -1 3 0 -2 3 -3 0|dba383|33241a|5f86a6|13|-3
Clément Berthet|2 -6 -5 10 -11 3 -6 3 -5 7 -8 0 -11 -3 8 0|dba383|33241a|76878f|13|3
Callum Scotson|10 10 -8 -12 7 6 -2 -2 -8 -8 3 0 10 -4 -7 0|dba383|95502a|5f86a6|0|-2
Nicolas Prodhomme|1 -6 5 1 -8 -5 -2 2 6 9 -10 0 -10 -8 2 0|cf9571|5a4330|5f86a6|12|2
Jaakko Hänninen|7 0 3 6 -3 -8 -2 -7 6 10 3 0 -1 -7 -5 0|e4b191|ab8c5a|5f86a6|0|-7
@GFC
Romain Grégoire|0 -6 -9 7 -9 0 -5 5 -11 -1 -4 0 -4 -6 11 0|cf9571|33241a|75593a|0|5
Stefan Küng|1 3 -7 -11 11 9 -5 -3 6 -4 7 0 -6 8 3 0|dba383|5a4330|76878f|0|-3
David Gaudu|2 -6 -2 9 0 -4 0 4 -3 -1 2 0 6 -7 7 0|dba383|1c1613|4a2c18|12|4
Valentin Madouas|9 11 0 0 -7 0 12 2 1 10 -11 0 7 -10 0 0|dba383|5a4330|5f86a6|0|2
Paul Penhoët|6 -1 4 -5 -1 -8 1 5 0 -5 -2 0 6 5 3 0|dba383|33241a|76878f|12|5
Arnaud Démare|4 1 -3 0 -3 -1 -8 0 -4 -1 9 0 -6 8 -8 0|dba383|5a4330|5f86a6|12|0
Quentin Pacher|2 -6 -6 7 1 -7 -9 3 2 -6 10 0 4 2 -1 0|dba383|5a4330|76878f|18|3
Lewis Askey|9 8 -11 -4 9 4 -8 -7 -7 -6 6 0 7 -7 -6 0|e4b191|cbb27e|5f86a6|0|-7
Rudy Molard|5 5 -7 -2 9 -9 2 5 -7 -7 9 0 9 1 -5 0|cf9571|33241a|4a2c18|0|5
Jake Stewart|3 -5 -4 -6 8 3 -2 -3 -10 -5 -2 0 -2 2 10 0|e4b191|cbb27e|5f86a6|0|-3
Laurent Pichon|1 6 9 -2 -9 3 9 -2 6 -1 -9 0 6 9 -5 0|cf9571|33241a|4a2c18|12|-2
@EFE
Richard Carapaz|8 3 8 3 10 2 5 4 8 4 9 0 6 -7 -8 0|9a6644|1c1613|4a2c18|0|4
Ben Healy|8 3 -1 8 2 -8 -11 8 7 0 10 0 0 -9 5 0|dba383|1c1613|4a2c18|14|8
Neilson Powless|2 -6 -1 6 4 2 -8 2 -1 3 3 0 -7 -9 11 0|dba383|5a4330|5f86a6|0|2
Alberto Bettiol|0 -6 -8 -1 -3 -4 -11 4 -5 -10 4 0 -4 5 7 0|cf9571|1c1613|4a2c18|15|4
Michael Valgren|7 -4 -11 -5 12 -1 -11 -6 -8 -10 10 0 5 -9 11 0|dba383|ab8c5a|5f86a6|12|-6
Magnus Cort|4 2 11 -1 10 6 11 -4 11 11 -7 0 -7 7 -4 0|dba383|95502a|5f86a6|28|-4
Hugh Carthy|9 9 0 0 12 0 0 0 -9 -11 2 0 9 7 0 5|e4b191|33241a|5f86a6|0|0
Mikkel Honoré|6 1 0 6 3 -6 -4 1 2 -6 1 0 -1 8 -3 0|e4b191|80633f|76878f|0|1
Archie Ryan|2 -4 -2 -4 -5 4 1 1 -6 3 -2 0 -1 -3 4 0|e4b191|5a4330|5f86a6|0|1
Marijn van den Berg|7 -6 -9 -5 9 -10 -6 7 -11 -7 -2 0 -4 -2 3 0|dba383|33241a|4a2c18|11|7
Andrea Piccolo|2 9 -6 -12 -6 2 -2 2 -6 -4 -10 0 -2 5 6 0|cf9571|33241a|75593a|0|2
Jefferson Cepeda
Rúben Guerreiro
@MOV
Enric Mas|11 5 5 -9 9 -6 -9 5 -6 7 9 0 6 -4 -10 0|dba383|33241a|75593a|0|5
Iván Romeo|5 7 5 9 -2 -3 9 3 -2 0 7 0 6 12 -6 0|dba383|33241a|76878f|0|3
Pablo Castrillo|7 -2 -4 -6 7 4 -1 5 -1 2 2 0 2 -2 -1 0|dba383|33241a|4a2c18|12|5
Einer Rubio|3 -6 0 0 -6 -11 -3 2 8 5 10 0 9 -8 0 0|b97f5c|1c1613|4a2c18|0|2
Nairo Quintana|2 -4 -6 3 -1 -9 -4 1 4 -2 2 0 7 -5 -1 0|9a6644|1c1613|4a2c18|0|1
Oier Lazkano|5 0 0 0 0 0 0 3 0 0 0 0 0 0 0 0|cf9571|1c1613|4a2c18|13|3
Will Barta|4 -2 -10 -6 -6 -9 -11 -1 -5 -7 0 0 -2 -8 4 5|dba383|80633f|5f86a6|0|-1
Iván García Cortina|3 8 -6 -7 -4 -1 -6 4 7 -8 -2 0 8 4 -9 0|dba383|5a4330|75593a|0|4
Fernando Gaviria|8 7 -5 -3 10 3 1 6 -9 -6 4 0 7 0 -3 0|b97f5c|1c1613|4a2c18|17|6
Jon Barrenetxea|1 -2 -7 -7 -8 8 -3 6 -8 -3 -9 0 -8 -4 11 0|cf9571|1c1613|4a2c18|25|6
Lorenzo Milesi|2 -6 -1 8 -1 -2 4 2 -6 5 -3 0 -2 -7 9 0|cf9571|33241a|5f86a6|13|2
Davide Formolo|1 -6 -7 -5 3 -10 -9 3 -6 -10 5 4 4 -9 11 0|cf9571|1c1613|75593a|13|3
Sebastián Mora|6 4 -6 -2 0 -7 6 8 -4 -2 -6 0 1 12 -6 0|dba383|1c1613|4a2c18|13|8
@JAY
Michael Matthews|10 8 4 0 2 1 4 4 5 6 -3 0 8 -11 -5 0|cf9571|1c1613|4a2c18|16|4
Eddie Dunbar|9 -2 0 0 12 12 -3 0 -12 0 1 0 -5 1 0 0|e4b191|5a4330|5f86a6|0|0
Luke Plapp|8 6 -8 -8 6 -4 2 1 -3 -2 3 0 8 2 -11 0|dba383|ab8c5a|66744c|0|1
Dylan Groenewegen|4 -6 -3 2 8 -1 -3 1 -9 -7 4 0 3 -4 9 0|dba383|33241a|5f86a6|13|1
Mauro Schmid|3 8 -5 -9 -5 10 10 3 -10 2 -12 0 -10 12 12 0|cf9571|5a4330|76878f|0|3
Filippo Zana|4 6 -6 -1 -2 3 -3 1 2 2 -6 0 -3 -3 2 0|dba383|5a4330|75593a|15|1
Lucas Hamilton|7 -4 9 11 -4 -10 0 -1 10 8 5 0 3 1 -4 0|dba383|5a4330|5f86a6|11|-1
Chris Harper|6 5 3 -5 1 11 6 2 -1 6 -10 0 -7 10 -7 0|cf9571|33241a|4a2c18|13|2
Luka Mezgec|7 -2 5 -5 9 0 2 1 -4 -4 -4 0 -2 9 -8 0|dba383|77716a|4a2c18|14|1
Elmar Reinders|4 -6 9 4 0 -1 3 -1 4 1 -5 0 -4 9 3 0|dba383|5a4330|5f86a6|12|-1
Christopher Juul-Jensen|3 -4 -11 -10 0 9 -7 -1 -2 6 -9 0 -9 -4 11 0|dba383|80633f|5f86a6|12|-1
Kelland O'Brien|6 -6 2 -7 3 8 2 -1 7 8 0 0 0 0 1 0|dba383|80633f|5f86a6|0|-1
@ICW
Biniam Girmay|6 -6 -6 3 0 0 -10 1 -2 -1 4 0 2 -10 4 0|74462b|1c1613|4a2c18|14|1
Louis Meintjes|7 -6 9 -1 7 2 7 -1 11 10 -7 0 -6 4 2 0|dba383|5a4330|76878f|0|-1
Georg Zimmermann|10 6 0 0 -5 -1 0 0 8 11 7 0 -2 -9 0 5|dba383|33241a|5f86a6|0|0
Alexey Lutsenko|4 -6 -7 -5 -2 -9 -10 -2 -8 -2 4 0 -6 -1 7 4|e4b191|33241a|5f86a6|0|-2
Lorenzo Rota|5 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0|cf9571|33241a|4a2c18|12|0
Laurenz Rex|3 2 7 8 1 5 7 2 7 8 -2 0 0 -1 2 0|e4b191|5a4330|5f86a6|12|2
Gerben Thijssen|0 -6 -7 -7 -1 0 -8 1 -3 -4 7 0 -10 11 8 0|dba383|5a4330|75593a|0|1
Mike Teunissen|9 7 2 -5 12 11 0 2 7 4 5 0 1 -6 -9 0|dba383|33241a|5f86a6|13|2
Taco van der Hoorn|5 -6 6 5 0 8 6 -4 10 10 -3 0 3 -8 -2 0|dba383|80633f|5f86a6|15|-4
Andrea Pasqualon|1 -5 6 -4 3 1 10 3 3 -2 -7 0 2 10 4 0|cf9571|33241a|66744c|12|3
Dries De Bondt|3 -6 -5 4 1 0 -9 5 7 -5 6 0 0 -1 -1 0|dba383|33241a|76878f|12|5
Simone Velasco|5 0 0 0 0 0 0 3 0 0 0 0 0 0 0 0|cf9571|1c1613|4a2c18|12|3
@COF
Guillaume Martin|7 -4 -2 4 6 -5 -6 5 -3 -8 4 0 8 -4 -9 0|dba383|33241a|4a2c18|12|5
Emanuel Buchmann|10 4 -5 11 -3 5 -5 2 -4 5 3 0 1 -8 -6 0|dba383|33241a|4a2c18|12|2
Ion Izagirre|6 -1 8 6 -1 6 3 6 11 11 -5 0 -5 -6 -2 0|dba383|1c1613|4a2c18|33|6
Axel Zingle|7 6 0 0 9 1 -9 0 -9 -11 -1 0 4 7 0 0|cf9571|5a4330|75593a|0|0
Bryan Coquard|0 -6 -9 -8 -5 -9 -11 5 2 -2 12 0 -8 5 -4 0|cf9571|33241a|76878f|0|5
Dylan Teuns|2 -6 8 3 -8 -6 -2 1 7 4 4 0 -7 11 -3 0|dba383|33241a|5f86a6|11|1
Benjamin Thomas|2 -1 -5 5 -8 0 -7 7 -5 -7 -3 0 -3 1 6 4|cf9571|1c1613|4a2c18|14|7
Alexandre Delettre|1 -6 -1 2 3 -4 -11 4 -7 -7 12 0 -5 -5 -1 0|dba383|1c1613|76878f|13|4
Jesús Herrada|0 -6 -11 1 -11 -11 -12 4 -2 -12 0 0 -3 11 6 0|cf9571|1c1613|4a2c18|17|4
Victor Lafay|4 8 3 0 5 5 3 6 -9 -6 3 0 4 7 2 0|dba383|33241a|76878f|12|6
Max Walscheid|5 -6 6 -9 5 -7 -7 4 6 -3 5 0 -4 10 2 0|dba383|33241a|75593a|12|4
@IPT
Derek Gee|8 1 -11 0 4 -1 -11 1 -6 -5 11 0 3 1 -10 0|dba383|5a4330|75593a|12|1
Michael Woods|5 9 -3 -10 6 12 4 0 1 6 -8 0 -7 3 1 0|dba383|95502a|75593a|13|0
Krists Neilands|9 6 3 7 -9 -6 -9 1 10 11 4 0 -9 -10 5 5|e4b191|5a4330|76878f|0|1
Corbin Strong|2 1 -11 -5 -3 -3 -10 -4 -8 -6 4 0 -2 1 -1 0|dba383|80633f|75593a|11|-4
Ethan Vernon|7 -1 -9 10 -5 -2 -9 6 -6 -5 6 0 3 -4 6 0|dba383|33241a|4a2c18|13|6
Mads Würtz Schmidt|1 -6 -4 -7 -9 8 8 -6 -3 9 -9 0 -10 10 2 5|dba383|cbb27e|5f86a6|0|-6
Joseph Blackmore|4 -4 -8 1 4 -8 -9 3 -3 -5 10 0 3 -10 2 0|e4b191|33241a|76878f|0|3
Jonas Rutsch|8 -5 -2 -4 11 -4 -11 3 -5 -8 11 0 0 -6 7 0|dba383|5a4330|5f86a6|13|3
Guillaume Boivin|6 -4 -2 6 9 -9 2 1 1 -6 1 0 7 0 -10 0|cf9571|5a4330|5f86a6|14|1
Hugo Houle|0 -6 -3 -4 -9 -3 0 2 2 3 -8 0 -6 -6 9 0|dba383|5a4330|75593a|15|2
@UXM
Jonas Abrahamsen|0 -1 -7 6 -6 2 -5 0 -5 -3 2 0 1 0 8 0|e4b191|33241a|5f86a6|0|0
Tobias Halland Johannessen|1 -4 -7 -4 5 7 -5 -4 0 -1 6 0 -9 6 8 0|dba383|ab8c5a|5f86a6|0|-4
Søren Wærenskjold|9 9 0 0 8 11 9 -2 1 7 -3 0 6 -10 0 0|dba383|80633f|5f86a6|0|-2
Alexander Kristoff|2 -6 -7 -2 8 -11 -4 -5 -5 -6 6 0 1 -8 0 0|dba383|80633f|5f86a6|11|-5
Andreas Leknessund|0 -6 -4 0 -10 -5 -3 -5 -1 6 -2 0 -7 -4 8 0|e4b191|cbb27e|5f86a6|0|-5
Rasmus Tiller|0 -4 -5 -9 3 2 0 1 -5 1 -8 0 -7 7 8 0|e4b191|5a4330|76878f|13|1
Markus Hoelgaard|6 3 8 1 6 -10 -2 1 4 -9 -4 0 6 6 -7 4|dba383|5a4330|75593a|0|1
Anders Halland Johannessen|5 0 0 0 0 0 0 -4 0 0 0 0 0 0 0 0|dba383|ab8c5a|5f86a6|0|-4
Embret Svestad-Bårdseng|5 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0|e4b191|80633f|5f86a6|0|0
@TPP
John Degenkolb
Oscar Onley|1 -3 2 -8 -8 0 2 0 -10 7 -11 0 -10 1 0 0|cf9571|5a4330|75593a|0|0
Max Poole|7 -6 11 8 -11 -3 10 0 11 10 -8 0 9 2 -7 0|dba383|5a4330|66744c|0|0
Frank van den Broek|4 -1 0 0 6 4 4 0 -8 -6 0 0 3 6 0 4|e4b191|5a4330|5f86a6|0|0
Tobias Lund Andresen|9 0 11 4 9 12 10 0 8 11 0 0 -3 5 -9 0|dba383|80633f|75593a|0|0
Warren Barguil|2 -6 10 3 -11 -7 7 1 11 12 -1 0 -5 -8 -8 0|b97f5c|33241a|75593a|11|1
Pavel Bittner|0 -6 -7 -6 -7 3 -8 5 -6 1 -9 0 -10 -1 12 0|dba383|33241a|76878f|11|5
Timo Roosen|7 -6 9 -4 6 6 3 4 11 9 -9 0 -4 -4 0 0|cf9571|33241a|76878f|23|4
Niklas Märkl|2 5 -1 -1 4 0 -8 4 1 -5 1 0 1 -5 -4 0|dba383|33241a|5f86a6|11|4
@TBV
Antonio Tiberi|7 -6 -4 12 -6 -10 -3 4 7 0 1 0 9 -1 -6 0|dba383|33241a|66744c|11|4
Lenny Martinez|8 7 -10 5 10 1 -4 7 -11 -6 11 0 9 2 6 0|dba383|33241a|76878f|0|7
Santiago Buitrago|8 -4 2 3 -3 -2 -2 4 1 7 0 0 -1 -7 4 0|cf9571|1c1613|4a2c18|22|4
Phil Bauhaus|8 -4 -10 -12 11 11 5 0 -5 -4 -7 0 8 6 -9 0|dba383|33241a|4a2c18|0|0
Matej Mohorič|9 7 -5 -6 6 10 -10 3 -4 -2 10 0 3 -5 -8 0|dba383|5a4330|75593a|0|3
Jack Haig|3 -4 -2 1 -7 -8 8 -1 -3 6 -8 0 -3 -1 8 0|cf9571|95502a|66744c|11|-1
Damiano Caruso|5 2 7 -1 8 -1 9 0 -2 -4 -2 0 6 6 -5 0|dba383|5a4330|5f86a6|14|0
Pello Bilbao|8 12 7 -3 -5 -5 -3 3 0 -3 -4 0 0 5 -11 0|dba383|1c1613|75593a|12|3
Fred Wright|4 -6 2 -8 10 8 4 -1 7 5 -9 0 -8 0 9 0|e4b191|80633f|5f86a6|14|-1
Sergio Higuita|5 -6 8 12 -11 -6 8 6 3 11 -11 0 -5 -4 2 0|b97f5c|1c1613|4a2c18|0|6
Edoardo Zambanini|9 9 8 9 11 -4 1 9 11 -2 6 0 8 -2 -10 0|dba383|1c1613|4a2c18|0|9
@XDS
Harold Tejada|2 -6 5 11 -8 -1 4 7 4 3 -7 0 0 8 4 0|b97f5c|1c1613|4a2c18|0|7
Christian Scaroni|6 6 3 -4 3 -6 7 5 1 -1 -5 0 8 -1 -9 0|cf9571|33241a|4a2c18|0|5
Clément Champoussin|6 -2 0 0 6 4 1 2 -9 -3 0 0 4 -6 0 0|dba383|5a4330|76878f|14|2
Wout Poels|6 7 10 7 9 8 2 7 2 6 1 0 -7 -1 -8 0|cf9571|1c1613|4a2c18|14|7
Michele Gazzoli|7 -6 4 -5 10 -3 5 4 -3 -8 2 0 8 7 0 0|cf9571|1c1613|4a2c18|0|4
Cees Bol|0 -6 -8 -9 -6 5 -4 -3 -10 -3 -9 0 -6 0 10 0|dba383|ab8c5a|5f86a6|11|-3
Davide Ballerini|4 -6 -5 1 -1 9 8 1 6 5 -7 0 1 0 5 0|cf9571|33241a|76878f|13|1
Lorenzo Fortunato|5 0 0 0 0 0 0 2 0 0 0 0 0 0 0 0|dba383|33241a|4a2c18|0|2
Yevgeniy Fedorov|8 9 5 -3 -2 -10 -9 0 11 10 9 0 -2 -10 -7 0|e4b191|5a4330|5f86a6|11|0
@LOT
Alec Segaert
Jenno Berckmoes
Arnaud De Lie|7 -4 -8 4 -6 -10 -1 2 4 7 -1 0 -2 1 -7 0|dba383|33241a|76878f|12|2
Maxim Van Gils|1 -6 8 6 -10 1 -2 -4 12 12 -1 0 -6 -10 9 0|dba383|95502a|76878f|0|-4
Lennert Van Eetvelt|7 11 0 0 12 10 -5 0 -12 -11 9 0 9 5 0 0|dba383|80633f|5f86a6|11|0
Brent Van Moer|0 -5 -3 3 -6 -6 -3 1 -9 -5 -9 0 -4 0 10 0|dba383|33241a|66744c|11|1
Jasper De Buyst|0 -6 -1 1 -9 1 -10 -1 -9 -6 11 0 -8 4 2 0|dba383|80633f|75593a|0|-1
Milan Menten|10 3 8 11 10 2 5 -2 5 8 8 0 8 -8 -10 0|dba383|95502a|4a2c18|12|-2
Andreas Kron|4 4 8 -11 -6 -3 6 -3 -1 4 -9 0 0 8 -11 0|cf9571|ab8c5a|5f86a6|0|-3
@SDW
Lotte Kopecky|7 -3 -7 6 3 -5 -7 0 -4 0 7 0 7 -3 -3 0|dba383|33241a|75593a|0|2
Lorena Wiebes|2 -4 -2 3 -6 1 -8 0 1 1 4 0 -5 -7 4 0|dba383|ab8c5a|5f86a6|0|-3
Anna van der Breggen|3 -1 3 -5 -2 -5 1 0 -5 -6 0 0 6 8 3 0|e4b191|95502a|76878f|0|-5
Mischa Bredewold|8 6 0 0 8 -7 1 0 0 -5 0 0 10 2 0 0|dba383|80633f|5f86a6|0|0
Blanka Vas|3 -6 -7 4 -3 -8 -10 0 -2 -10 6 0 7 6 -5 0|e4b191|1c1613|4a2c18|0|3
Femke Gerritse|1 -6 -8 -4 -5 0 -6 0 -6 -8 -3 0 -5 4 8 0|dba383|33241a|4a2c18|0|2
Marta Lach|0 -6 7 -10 -11 4 10 0 5 11 -12 0 -12 11 8 0|dba383|5a4330|5f86a6|0|1
Femke Markus|2 -6 3 0 1 6 -4 0 8 0 -1 0 -5 4 7 0|e4b191|80633f|5f86a6|0|-1
Mikayla Harvey|10 6 -3 10 10 -6 -1 0 4 9 11 0 11 -12 -6 0|dba383|ab8c5a|75593a|0|-3
Barbara Guarischi|6 6 4 3 1 4 5 0 -2 1 -4 0 -2 1 -2 0|dba383|cbb27e|5f86a6|0|1
Elena Cecchini|3 -6 0 0 -4 3 0 0 3 -2 -2 0 2 -1 0 0|cf9571|ab8c5a|75593a|0|0
Marie Schreiber|6 3 2 1 -11 2 9 0 2 10 -8 0 0 6 -8 0|dba383|5a4330|66744c|0|2
@FDW
Demi Vollering|1 -6 -2 2 -2 -7 -3 0 -4 -5 -8 0 -7 8 3 0|dba383|ab8c5a|5f86a6|0|0
Juliette Labous|4 1 -10 -9 3 -4 -11 0 -9 -8 8 0 6 -3 -1 0|e4b191|33241a|76878f|0|1
Elise Chabbey|6 -3 -5 1 7 6 -8 0 6 3 6 0 -4 -5 -3 0|dba383|5a4330|66744c|0|1
Évita Muzic|5 -3 2 1 3 -9 -2 0 -8 -5 9 0 6 5 -5 0|e4b191|5a4330|75593a|0|0
Ally Wollaston
Amber Kraak|9 -1 0 0 11 6 10 0 0 2 -1 0 10 -8 0 0|dba383|ab8c5a|5f86a6|0|0
Vittoria Guazzini|4 6 -7 -1 -3 -2 -1 0 4 -7 -2 0 2 8 2 0|dba383|1c1613|4a2c18|0|2
Célia Gery|4 -5 -9 -5 -4 6 -3 0 -6 -5 -6 0 -4 5 0 0|dba383|5a4330|75593a|0|1
Loes Adegeest|3 -3 0 0 0 8 1 0 -4 -6 -11 0 -1 7 0 0|cf9571|5a4330|75593a|0|0
Léa Curinier|9 -6 -10 9 -7 -7 -4 0 -8 -4 6 0 11 2 -6 0|dba383|1c1613|4a2c18|0|4
Marie Le Net|4 7 5 8 -9 -8 3 0 4 3 4 0 6 2 -9 0|e4b191|5a4330|5f86a6|0|1
Jade Wiel|3 -2 6 3 -11 -7 8 0 8 9 -10 0 -2 -2 -3 0|e4b191|33241a|75593a|0|2
@LTW
Elisa Balsamo
Niamh Fisher-Black|4 3 2 3 -4 -1 8 0 11 6 -4 0 9 6 -9 0|dba383|5a4330|5f86a6|0|-1
Gaia Realini
Riejanne Markus
Anna Henderson
Shirin van Anrooij|5 -6 7 -2 -11 -3 -10 0 10 8 -4 0 -6 -11 2 0|e4b191|33241a|76878f|0|1
Isabella Holmgren|2 -6 1 2 -8 -2 1 0 0 3 -3 0 -3 0 3 0|dba383|80633f|5f86a6|0|-2
Ellen van Dijk|1 -6 -6 5 5 9 8 0 5 -2 9 0 -3 11 -8 0|e4b191|95502a|5f86a6|0|-1
Emma Norsgaard|5 -6 1 -5 6 3 -2 0 4 6 -1 0 -5 -4 -3 0|dba383|80633f|5f86a6|0|1
Lucinda Brand|7 2 8 7 -4 -1 4 0 11 8 -3 0 -3 5 -9 0|dba383|33241a|75593a|0|2
Lizzie Deignan|5 9 -1 -9 4 -1 9 0 -4 -2 -4 0 1 8 -3 0|cf9571|33241a|75593a|0|1
Amanda Spratt|5 5 -9 -11 5 -7 -2 0 7 -6 -4 0 10 0 -11 0|dba383|33241a|66744c|0|-1
@UAW
Elisa Longo Borghini|1 -6 -9 -11 2 6 -2 0 -7 -4 -6 0 -6 -2 -1 0|dba383|5a4330|75593a|0|0
Silvia Persico|3 5 -2 -4 6 -8 -6 0 -6 -7 11 0 8 7 -8 0|e4b191|80633f|75593a|0|-1
Maëva Squiban|1 -4 -4 -4 -1 1 7 0 0 3 -6 0 -10 8 9 0|e4b191|80633f|5f86a6|0|-3
Lara Gillespie|5 1 -9 -9 -1 1 -10 0 -4 1 3 0 -11 7 10 0|e4b191|ab8c5a|5f86a6|0|-2
Karlijn Swinkels|6 -4 3 5 -6 -1 8 0 3 7 -4 0 3 -7 3 0|dba383|5a4330|5f86a6|0|0
Brodie Chapman|4 -6 0 8 -3 -11 1 0 11 0 6 0 11 -4 -10 0|dba383|5a4330|75593a|0|1
Dominika Włodarczyk|1 -5 -10 -10 2 1 -9 0 -9 -8 3 0 -6 -2 6 0|dba383|1c1613|66744c|0|3
Eleonora Camilla Gasparrini|5 3 3 7 3 1 -5 0 -5 -7 7 0 0 3 3 0|cf9571|1c1613|4a2c18|0|3
Erica Magnaldi|4 -2 5 4 -9 2 10 0 6 3 -8 0 3 11 -1 0|cf9571|33241a|76878f|0|3
Greta Marturano|3 -6 -8 -7 3 -7 -7 0 -6 -6 7 0 7 -7 6 0|dba383|33241a|4a2c18|0|3
Elynor Bäckstedt|3 4 -10 2 -8 -10 -10 0 -3 -8 4 0 3 1 4 0|e4b191|ab8c5a|5f86a6|0|-2
@CSR
Katarzyna Niewiadoma|3 -1 -6 -8 -10 -3 6 0 -3 4 -7 0 0 -2 2 0|e4b191|ab8c5a|5f86a6|0|-2
Chloé Dygert|2 -4 -3 -6 2 9 2 0 -5 -6 -7 0 -4 7 7 0|e4b191|33241a|76878f|0|2
Antonia Niedermaier|4 1 -6 -5 -8 -11 -5 0 -3 -8 -3 0 10 -1 -1 0|e4b191|80633f|5f86a6|0|-2
Neve Bradbury|3 8 -7 -11 -6 4 8 0 -9 -1 -9 0 -1 10 4 0|dba383|33241a|75593a|0|3
Chiara Consonni|1 3 4 -8 -4 -5 3 0 -3 -3 0 0 -5 10 8 0|e4b191|ab8c5a|75593a|0|3
Zoe Bäckstedt|8 5 -7 6 8 3 -10 0 -8 -7 10 0 5 -7 -3 0|e4b191|ab8c5a|5f86a6|0|-3
Cecilie Uttrup Ludwig|5 -6 2 7 3 2 2 0 9 4 6 0 10 -6 7 0|e4b191|80633f|5f86a6|0|-3
Ricarda Bauernfeind|9 8 3 7 11 -1 5 0 -4 4 7 0 0 -9 5 0|cf9571|33241a|75593a|0|3
Soraya Paladin|5 8 1 -1 1 -1 9 0 -4 -3 -6 0 7 3 -6 0|dba383|33241a|4a2c18|0|3
Agnieszka Skalniak-Sójka
Maike van der Duin|4 2 4 5 -7 -8 -6 0 -4 -6 0 0 2 0 3 0|e4b191|ab8c5a|76878f|0|-3
Tiffany Cromwell|8 -6 0 11 0 -7 -3 0 8 3 7 0 11 -10 -10 0|dba383|ab8c5a|5f86a6|0|-3
@TVW
Pauline Ferrand-Prévot|7 0 0 0 7 9 3 0 0 2 0 0 5 6 0 0|dba383|80633f|5f86a6|0|0
Marianne Vos|2 0 1 -3 -1 -8 -1 0 -2 -2 1 0 0 7 -3 0|dba383|33241a|76878f|0|0
Marion Bunel|0 -6 -10 -11 -5 -1 -8 0 -9 -9 -9 0 3 -7 9 0|dba383|5a4330|76878f|0|0
Fem van Empel|10 5 0 0 11 10 11 0 0 6 4 0 11 -4 0 0|e4b191|80633f|5f86a6|0|0
Femke de Vries|8 2 -3 -5 4 7 -3 0 -4 0 -5 0 -6 0 -3 0|dba383|80633f|5f86a6|0|0
Viktória Chladoňová|2 8 5 -11 -5 0 4 0 -1 -1 -8 0 -10 10 5 0|dba383|95502a|75593a|0|-2
Linda Riedmann|2 10 -1 -8 0 5 8 0 -6 -1 -8 0 -7 7 -2 0|cf9571|95502a|75593a|0|-3
Martina Fidanza|1 7 7 -7 -11 -2 9 0 2 -1 -10 0 -4 11 9 0|e4b191|1c1613|4a2c18|0|4
Nienke Veenhoven|4 0 8 -3 -6 5 11 0 11 11 -6 0 -4 2 6 0|e4b191|95502a|5f86a6|0|-4
Imogen Wolff|10 10 -10 8 11 -7 -1 0 -8 -7 11 0 11 -4 4 0|e4b191|95502a|5f86a6|0|-4
Eva van Agt
Margaux Vigie|6 -6 -5 0 0 -8 -4 0 -1 -5 7 0 10 6 -6 0|dba383|33241a|75593a|0|3
@MOW
Marlen Reusser|5 0 -10 -9 5 3 -7 0 -9 -5 -2 0 -1 -4 1 0|e4b191|5a4330|5f86a6|0|-1
Liane Lippert|1 -5 8 -2 -11 8 8 0 10 10 -10 0 -11 10 10 0|dba383|33241a|5f86a6|0|1
Cat Ferguson|3 4 5 3 -7 2 6 0 -5 0 0 0 2 5 3 0|dba383|ab8c5a|75593a|0|1
Mareille Meijering|1 -2 -11 -5 4 1 -3 0 -9 -9 -3 0 -1 5 5 0|e4b191|ab8c5a|5f86a6|0|-3
Arlenis Sierra|9 10 0 0 10 5 1 0 4 -4 8 0 12 -2 0 0|b97f5c|1c1613|4a2c18|0|0
Floortje Mackaij|8 4 5 1 7 9 -4 0 7 7 4 0 -6 -9 -7 0|e4b191|ab8c5a|5f86a6|0|-3
Olivia Baril|7 3 6 -9 4 7 5 0 -7 -2 -6 0 -6 10 -5 0|e4b191|33241a|75593a|0|2
Claire Steels|9 0 10 0 10 8 6 0 8 10 10 0 -4 -1 -5 0|dba383|80633f|5f86a6|0|0
Paula Patiño|4 9 -3 -4 2 -3 2 0 -2 -4 -2 0 2 1 0 0|b97f5c|1c1613|4a2c18|0|3
Carys Lloyd|2 0 10 -5 5 8 11 0 3 -1 0 0 5 10 2 0|e4b191|80633f|5f86a6|0|0
Aude Biannic|9 2 8 0 1 0 8 0 8 4 2 0 10 3 -3 0|dba383|5a4330|75593a|0|0
@AGW
Kimberley Le Court|5 4 -5 -8 3 -1 -6 0 -3 -1 5 0 -3 -2 -4 0|cf9571|33241a|75593a|0|2
Sarah Gigante|8 3 4 9 10 -1 3 0 -1 3 10 0 1 1 -7 0|dba383|80633f|5f86a6|0|0
Justine Ghekiere|9 4 0 0 9 -4 11 0 -5 7 10 0 11 -1 0 0|dba383|ab8c5a|5f86a6|0|0
Urška Žigart|0 -6 -5 -4 -10 3 -10 0 -5 -8 -6 0 -10 3 10 0|dba383|5a4330|5f86a6|0|1
Ashleigh Moolman-Pasio|3 -6 5 0 -5 -10 9 0 -1 1 -5 0 10 0 6 0|cf9571|33241a|75593a|0|2
Lore De Schepper|8 -5 -9 -11 5 4 -11 0 -5 -5 1 0 -5 0 2 0|e4b191|ab8c5a|5f86a6|0|-4
Ilse Pluimers|7 -1 -1 -10 6 -1 -3 0 7 5 -1 0 -1 -8 -6 0|e4b191|80633f|5f86a6|0|-1
Gladys Verhulst-Wild|5 -6 -5 5 -6 1 -2 0 -6 -9 1 0 10 11 -8 0|e4b191|80633f|5f86a6|0|-2
Mireia Benito|10 8 -1 -5 8 -5 -3 0 7 -1 8 0 11 -7 -9 0|cf9571|1c1613|66744c|0|2
Alexandra Manly|5 -5 -2 11 -1 -6 -6 0 8 6 6 0 -3 -10 9 0|e4b191|5a4330|5f86a6|0|-2
Julie Van de Velde|8 6 6 4 10 11 10 0 3 6 2 0 6 3 -8 0|dba383|5a4330|5f86a6|0|1
@LAW
Mavi García
Monica Trinca Colonel|6 -4 -10 -3 9 -7 -10 0 -5 -7 9 0 2 -5 1 0|dba383|80633f|75593a|0|0
Letizia Paternoster|5 6 -2 0 -5 4 5 0 -6 -6 -5 0 7 10 7 0|dba383|ab8c5a|5f86a6|0|4
Ruby Roseman-Gannon|5 -6 7 11 3 -11 -3 0 11 2 10 0 11 -10 -8 0|dba383|ab8c5a|5f86a6|0|-2
Silke Smulders
Georgia Baker|4 -6 -7 -6 6 -9 -11 0 -2 -11 11 0 11 -2 1 0|dba383|80633f|75593a|0|2
Amber Pate|6 -2 0 0 3 11 -4 0 -8 -5 -7 0 2 -7 0 0|dba383|ab8c5a|5f86a6|0|-2
Ella Wyllie|5 0 0 0 1 11 5 0 -5 3 -6 0 -1 -4 0 0|cf9571|33241a|75593a|0|0
Jeanne Korevaar|3 -6 -5 -1 4 8 -1 0 -5 1 1 0 -2 -2 -4 0|dba383|ab8c5a|5f86a6|0|0
Quinty Ton
@FEW
Puck Pieterse|1 2 0 0 2 8 10 0 -3 5 7 0 -3 10 6 0|e4b191|95502a|5f86a6|0|-6
Pauliena Rooijakkers|8 -2 0 0 9 4 -1 0 -2 -6 10 0 10 0 0 0|dba383|5a4330|5f86a6|0|0
Yara Kastelijn|8 0 -5 0 11 -6 -10 0 -5 -10 11 0 11 -1 -8 0|e4b191|5a4330|75593a|0|2
Christina Schweinberger|6 1 -1 -4 -5 -2 6 0 10 6 -7 0 9 -6 -5 0|dba383|5a4330|75593a|0|1
Julie De Wilde|2 -6 -8 6 -3 3 2 0 3 4 -5 0 1 -4 6 0|dba383|80633f|5f86a6|0|-1
Ceylin del Carmen Alvarado|1 -6 7 10 -9 -8 2 0 9 9 -4 0 -7 -7 8 0|b97f5c|1c1613|4a2c18|0|2
Sara Casasola|1 -6 -6 -8 -8 -3 -9 0 -6 -8 -2 0 -5 7 4 0|dba383|5a4330|75593a|0|2
Carina Schrempf|4 -1 -3 5 3 -1 -7 0 5 1 6 0 2 -9 3 0|e4b191|80633f|5f86a6|0|-3
Flora Perkins|1 -3 0 -7 -6 -1 -4 0 3 -6 -5 0 0 -3 6 0|e4b191|95502a|5f86a6|0|-4
Millie Couzens|9 -3 6 10 4 10 -2 0 10 9 3 0 5 -11 -9 0|dba383|33241a|76878f|0|3
Evy Kuijpers|1 -6 11 -1 -7 -1 7 0 12 11 -5 0 -11 0 2 0|e4b191|ab8c5a|5f86a6|0|-4
@PPW
Charlotte Kool|7 -6 3 8 9 2 -8 0 9 7 3 0 -1 -11 -3 0|dba383|33241a|75593a|0|2
Pfeiffer Georgi|4 1 -2 -3 1 -2 -4 0 -2 -2 4 0 0 -4 -4 0|e4b191|33241a|76878f|0|0
Franziska Koch|7 0 4 -6 11 8 -7 0 11 6 2 0 -9 -9 -8 0|dba383|80633f|5f86a6|0|0
Megan Jastrab|7 9 -9 0 -3 -10 -6 0 -5 -4 4 0 3 0 5 0|e4b191|cbb27e|5f86a6|0|-5
Marta Cavalli|7 -6 10 1 0 6 5 0 11 10 1 0 3 -10 -9 0|dba383|5a4330|76878f|0|2
Nienke Vinke|6 -6 -8 10 2 -6 -10 0 0 0 11 0 0 -5 -1 0|e4b191|33241a|76878f|0|1
Eleonora Ciabocco|6 -6 9 11 -4 3 0 0 10 8 5 0 3 -10 -5 0|e4b191|33241a|76878f|0|1
Rachele Barbieri|7 5 -8 6 8 0 -6 0 -10 -8 10 0 9 -3 -6 0|dba383|33241a|76878f|0|3
Juliana Londoño|1 -1 -10 -2 -6 -6 -5 0 -4 -8 -1 0 4 5 6 0|9a6644|1c1613|4a2c18|0|3
Francesca Barale|9 -3 5 9 10 9 6 0 9 8 5 0 2 -2 0 0|e4b191|1c1613|75593a|0|4
Josie Nelson|3 2 4 -4 -8 6 -2 0 -2 -2 1 0 -1 7 9 0|e4b191|5a4330|4a2c18|0|2
@UXW
Linda Zanetti|1 -6 2 -5 -7 5 -8 0 8 4 -9 0 -11 -6 7 0|dba383|33241a|5f86a6|0|3
Anniina Ahtosalo|3 5 -9 -12 10 9 0 0 -9 -3 -8 0 -10 10 10 0|e4b191|cbb27e|5f86a6|0|-4
Rebecca Koerner|1 -6 4 5 -4 -12 -5 0 -8 -7 -3 0 1 0 6 0|e4b191|5a4330|76878f|0|0
Mie Bjørndal Ottestad|1 -6 -3 7 -10 -11 2 0 2 -6 -3 0 10 6 -3 0|e4b191|ab8c5a|5f86a6|0|-3
Katrine Aalerud|4 -4 2 2 -4 10 10 0 5 10 -11 0 -9 -5 1 0|dba383|ab8c5a|5f86a6|0|-4
Maria Giulia Confalonieri|5 8 8 -3 -6 4 7 0 3 1 -1 0 6 8 -9 0|dba383|33241a|75593a|0|1
Susanne Andersen|1 -6 7 1 -10 7 3 0 8 6 -9 0 -10 1 10 0|e4b191|ab8c5a|5f86a6|0|-3
Anouska Koster|4 2 -7 -2 -7 -7 -6 0 4 6 4 0 -5 -7 -2 0|e4b191|33241a|75593a|0|1
Teuntje Beekhuis|10 11 -6 8 10 4 5 0 -6 -4 10 0 11 1 -8 0|e4b191|5a4330|5f86a6|0|0
Elinor Barker|6 4 4 2 7 1 -8 0 -5 -8 9 0 6 -8 6 0|e4b191|5a4330|5f86a6|0|0
Simone Boilard|9 6 -3 10 0 -8 -5 0 -1 4 7 0 1 -7 9 0|e4b191|5a4330|75593a|0|1
@HPW
Ruth Edwards|2 -6 3 0 -3 3 6 0 9 9 -11 0 -12 -2 6 0|e4b191|5a4330|5f86a6|0|0
Thalita de Jong
Barbara Malcotti|6 6 1 -6 1 -9 -7 0 0 -5 2 0 5 -4 -9 0|cf9571|33241a|75593a|0|2
Mona Mitterwallner|8 6 0 0 -3 0 9 0 -2 7 -1 0 2 -4 0 0|dba383|80633f|5f86a6|0|0
Kathrin Schweinberger|9 10 -7 -4 -1 -10 -3 0 -7 -4 5 0 10 2 0 0|e4b191|5a4330|75593a|0|1
Daria Pikulik|8 7 -8 1 10 7 -5 0 -11 -9 11 0 10 -5 -3 0|e4b191|ab8c5a|5f86a6|0|1
Maggie Coles-Lyster|7 3 -2 9 -10 2 6 0 3 7 -2 0 7 -2 5 0|dba383|33241a|76878f|0|1
Katia Ragusa|6 2 -7 2 0 -5 7 0 -5 -2 -3 0 4 8 -6 0|dba383|33241a|76878f|0|3
Marit Raaijmakers|6 9 -1 1 -5 1 -5 0 -1 -4 -2 0 -5 0 -1 0|dba383|ab8c5a|5f86a6|0|0
Silvia Zanardi|2 3 -5 -8 -10 -1 8 0 3 -1 -10 0 -7 11 4 0|cf9571|5a4330|75593a|0|3
Lily Williams|8 7 -2 -6 11 4 4 0 -3 -1 2 0 0 -1 -7 0|dba383|ab8c5a|5f86a6|0|-3
@CTC
Franziska Brauße|2 3 -1 -11 -7 3 2 0 4 -5 -11 0 -8 11 4 0|e4b191|ab8c5a|5f86a6|0|-5
Sarah Van Dam|5 -3 -7 -7 -1 -9 -9 0 -8 -5 0 0 0 -7 3 0|e4b191|80633f|66744c|0|2
Marta Jaskulska
Sandra Alonso|1 -6 1 -10 4 10 0 0 3 -8 -8 0 -1 10 10 0|cf9571|1c1613|4a2c18|0|4
Sara Fiorin|6 1 0 3 -2 -1 4 0 -11 -4 2 0 4 4 -2 0|dba383|5a4330|75593a|0|0
Elena Hartmann
Dilyxine Miermont|2 -6 -8 -2 -4 -7 -11 0 -3 -6 8 0 -2 -8 1 0|dba383|1c1613|75593a|0|3
Daniek Hengeveld|7 -6 -2 6 7 4 -5 0 7 7 7 0 -6 -9 2 0|e4b191|5a4330|5f86a6|0|0
Kristýna Burlová|8 6 -1 4 -4 -5 5 0 -9 -7 4 0 10 10 0 0|dba383|80633f|5f86a6|0|-3
Fariba Hashimi|5 3 1 -8 6 0 -2 0 -3 -6 0 0 -2 2 -1 0|cf9571|1c1613|4a2c18|0|4
@RLW
Tamara Dronova-Balabolina|1 -3 -1 2 -10 -9 2 0 8 -3 -6 0 8 7 -9 0|cf9571|5a4330|75593a|0|1
Petra Stiasny|1 -6 -6 -2 -3 -6 -8 0 -11 -10 6 0 2 8 6 0|dba383|ab8c5a|5f86a6|0|-4
Elena Pirrone|10 11 0 0 11 1 3 0 -6 -8 6 0 12 6 0 0|dba383|80633f|5f86a6|0|0
Sylvie Swinkels|7 -4 -3 2 3 4 -7 0 -3 4 5 0 -4 -9 10 0|dba383|33241a|5f86a6|0|2
Morgane Coston|6 -4 1 -4 8 7 3 0 8 6 3 0 -2 -5 -4 0|dba383|5a4330|75593a|0|1
Mia Griffin|8 11 -5 8 3 -9 -4 0 -10 -10 8 0 11 2 -5 0|e4b191|80633f|5f86a6|0|-1
Antri Christoforou|8 8 -6 2 2 -5 2 0 4 2 -2 0 9 -6 -7 0|cf9571|33241a|4a2c18|0|4
Giorgia Vettorello
Kaja Rysz
@EFW
Kristen Faulkner|3 -3 0 4 -4 -3 -10 0 10 -2 9 0 10 -7 -10 0|cf9571|80633f|75593a|0|0
Cédrine Kerbaol|9 5 7 11 2 4 4 0 10 7 -2 0 -2 -2 1 0|dba383|80633f|5f86a6|0|1
Noemi Rüegg|1 -6 11 6 -11 8 11 0 7 11 -12 0 -11 2 9 0|dba383|80633f|5f86a6|0|1
Magdeleine Vallieres|4 -6 9 10 -7 9 7 0 11 11 -8 0 -11 1 3 0|e4b191|80633f|5f86a6|0|-1
Kim Cadzow
Letizia Borghesi|3 -6 0 10 -3 -1 8 0 4 5 -2 0 10 -8 8 0|dba383|5a4330|66744c|0|3
Alison Jackson|2 -6 -6 -10 1 -3 -6 0 0 -3 -5 0 -2 -5 3 0|dba383|5a4330|66744c|0|0
Veronica Ewers|9 4 6 8 6 -9 -5 0 8 -2 9 0 11 1 -11 0|e4b191|ab8c5a|5f86a6|0|-3
Sarah Roy
Nina Berton|9 -6 10 11 6 -1 9 0 4 5 1 0 7 7 -4 0|e4b191|80633f|5f86a6|0|0
Babette van der Wolf|9 -5 0 0 -4 -3 8 0 1 10 5 0 5 -3 0 0|e4b191|ab8c5a|5f86a6|0|0
`;

/** Clé d'un nom : sans accents, sans signes, en minuscules. */
export const faceKey = (name) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

const pack = (hex) => parseInt(hex, 16);
let map = null, teams = null;
function table() {
  if (map) return map;
  map = new Map(); teams = new Map();
  let team = '';
  for (const line of LIST.trim().split('\n').filter(Boolean)) {
    if (line[0] === '@') { team = line.slice(1); continue; }
    const [name, traits, skin, hair, iris, beard, brow] = line.split('|');
    teams.set(faceKey(name), team);
    if (!traits) continue;
    const t = traits.trim().split(/\s+/).map((v) => v / 10), b = +beard;
    map.set(faceKey(name), { name, face: t, skin: '#' + skin, look: [pack(hair), b ? Math.floor(b / 10) + Math.min(0.95, (b % 10) / 10) : -1, pack(iris), brow / 10] });
  }
  return map;
}
/** Visage d'un coureur du World Tour d'après son nom : { face (16 traits), skin (#rrggbb), look [cheveux, barbe, iris, sourcils] }, ou null. */
export const proFace = (name) => table().get(faceKey(name)) || null;
/** Équipe d'un coureur du World Tour d'après son nom (code de pros.js), ou ''. */
export const proTeam = (name) => (table(), teams.get(faceKey(name)) || '');
export const proNames = () => [...table().values()].map((x) => x.name);
