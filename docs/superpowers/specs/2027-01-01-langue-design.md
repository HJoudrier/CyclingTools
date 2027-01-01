# Wattlas en anglais — conception

**Demande** : une version anglaise pour l'international (boutons, explications, documentation, phrases des commentateurs), et le choix de la langue par un petit drapeau dans les réglages. Français et anglais pour l'instant ; les voix anglaises s'enregistreront plus tard.

## Choix

| Piste | Pour | Contre |
| --- | --- | --- |
| **Le français reste dans le code, `trad` le traduit par un dictionnaire** (retenue) | le code reste lisible ; un texte oublié s'affiche en français au lieu d'une clé ; les tests listent ce qui manque | une phrase française modifiée demande sa nouvelle traduction |
| Des clés abstraites (`reglages.titre`) et un fichier par langue | l'usage courant des grands projets | 4 900 textes à déplacer hors du code, illisible sans le fichier français |
| Un second jeu de pages en anglais | aucun mécanisme | tout en double |

La documentation, elle, est faite de longs textes sans logique commune avec l'application : deux pages écrites (`.html` et `.en.html`), de même structure.

## Ce qui est fait

- `Commun/js/core/langue.js`, chargé en premier dans `<head>` : `trad('…')`, `` trad`…${x}…` ``, `trad.page()` pour le HTML, `trad.rang`, `trad.locale`, `trad.virgule`. Le dictionnaire `Commun/langues/en.js` n'est chargé qu'en anglais.
- Langue : celle choisie (`localStorage`, `wattlas.langue`), sinon celle du navigateur (français, ou anglais pour tout le reste). Une page écrite dans une seule langue (`data-langue` sur `<html>`) garde la sienne.
- Changer de langue recharge la page ; sur une page de documentation, elle ouvre l'autre version.
- Commentateurs : `monde/commentaires/en/`, mêmes fichiers, mêmes situations et mêmes identifiants de course. `sons/voix/langues.json` dit quelles langues ont des voix : sans elles, les commentateurs se taisent.
- Tests : `tests/langues.test.js` (dictionnaire complet et sans reste, valeurs et balises gardées, structure des commentaires et de la documentation, français oublié).

## Ajouter une langue

Une entrée dans `LANGUES` et `LOCALE` (`langue.js`), son dictionnaire, ses commentaires, son drapeau (`reglages-vue.js`), ses pages de documentation ; `trad.rang`, `trad.adresse` et la ponctuation (`ponct`) sont à généraliser, car ils ne connaissent que le français et l'anglais.
