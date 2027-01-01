/* author : Hugo Joudrier-Faure */
/* Les tests qui lisent le code source cherchent le texte français tel qu'on le voit : sansTrad retire l'enveloppe trad('…') et trad`…` (Commun/js/core/langue.js). */
'use strict';
require('../Commun/js/core/langue.js');
module.exports = (src) => src.replace(/\btrad\(('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")(?:, '[^']*')?\)/g, '$1').replace(/\btrad`/g, '`');
