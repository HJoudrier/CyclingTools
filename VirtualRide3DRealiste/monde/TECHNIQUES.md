# Techniques graphiques du monde réaliste

Inventaire technique par technique : ce qui est fait, ce qui a un équivalent, ce qui est impossible en WebGL 2 (pas de ray tracing matériel, de calcul, de meshlets ni de dessin indirect) et ce qui n'est pas fait. Le rendu a été vérifié sans carte graphique : **aucun temps GPU n'a été mesuré**.

## Éclairage : illumination globale et lumières locales

Fichiers : `js/gi.js`, `js/gi-glsl.js`, `js/heightfield.js`, `js/lights.js`, `js/lights-units.js`, `js/lights-cluster.js`, `js/lights-sources.js` ; tests `tests/realiste-lumiere.test.js`.

| Technique | État | Où, comment |
|---|---|---|
| Illumination globale (GI) | fait | gi.js : sondes autour de la caméra, relief, arbres et maisons compris |
| GI en temps réel | fait | gi.js : une cascade de sondes recalculée à chaque image |
| GI précalculée | non fait | la GI est dynamique ; rien n'est cuit |
| Cartes d'éclairage | non fait | monde généré et heure variable |
| Sondes lumineuses | fait | gi.js : 3 cascades (4, 16, 64 m) × 4 étages qui suivent le relief |
| Volumes d'irradiance | fait | gi.js : atlas 3D, interpolation trilinéaire |
| DDGI | équivalent | gi.js : rayons par sonde, hystérésis, rebonds ; rayons dans un champ de hauteur, pas de carte de profondeur par sonde |
| Cache de radiance | fait | gi.js : surfaces du champ de hauteur éclairées par tranches (rtLit) |
| GI par surfels | non fait | |
| GI par voxels (VXGI) | non fait | |
| GI hybride de type Lumen | équivalent | sondes (gi.js) + rebond en espace écran (post/sl-*, autre domaine) |
| Éclairage indirect à rebonds multiples | fait | gi-glsl.js : le cache relit les sondes, un rebond de plus par passage |
| Transfert de couleur | fait | couleurs du sol, de la route, des toits et du feuillage (heightfield.js) |
| Éclairage du ciel | fait | rayons qui sortent : carte d'environnement du ciel |
| Occlusion de l'éclairage du ciel | fait | relief, arbres, maisons ; diffus et reflets |
| Harmoniques sphériques (SH) | fait | ordre 1 (4 coefficients), reconstruction non linéaire |
| Éclairage basé sur une image (IBL) | fait | PMREM du ciel calculé (atmosphere.js), occulté par gi.js |
| Environnement HDRI | équivalent | ciel calculé en HDR, pas de photo HDRI |
| Lumière directionnelle | fait | soleil et lune (atmosphere.js), prise en compte par la GI |
| Ponctuelles / spots / rectangulaires | fait | lights.js, `world.lights.add({type: 'point' / 'spot' / 'rect'})` ; aucune ponctuelle nue n'est posée dans le décor |
| Lumières surfaciques LTC | équivalent | lights.js : diffus exact (facteur de forme du polygone) ; spéculaire par point représentatif, sans table LTC |
| Profils IES | fait | lights-units.js : 4 profils paramétriques, pas de lecture de fichier .ies |
| Fonctions de lumière / gobos / masques | fait | phare à coupure, montants de lanterne, volets de projecteur |
| Éclairage par émission | équivalent | verres et vitres émissifs, doublés d'une lumière ; l'émission seule n'éclaire pas |
| Éclairages pratiques | fait | lampadaires, fenêtres, phare, feux arrière |
| Éclairage motivé | fait | chaque lumière a son objet visible |
| Éclairage à trois points, contre-jour, appoint | fait | plateau de l'arrivée, la nuit (lights-sources.js `_race`) |
| Portails lumineux | non fait | pas d'intérieur visité |
| Éclairage direct par clusters | fait | lights-cluster.js : 16 × 9 × 24 blocs |
| Éclairage par tuiles | équivalent | compris dans les blocs |
| Échantillonnage de nombreuses lumières | équivalent | tri par importance, 6 / 12 / 16 par bloc ; pas de tirage aléatoire |
| ReSTIR | non fait | |
| Type MegaLights | non fait | |
| Prévention des fuites de lumière | fait | étages au-dessus du sol, sondes écartées des maisons, décalage le long de la normale |
| Unités physiques | fait | lumens, candelas, lux ; échelle variable selon l'heure (`luxPerUnit`) |
| Température en kelvins | fait | `kelvin(T)` |
| Éclairage selon l'heure | fait | cellule photoélectrique par lampe, crépuscule, nuit, orage |
| BVH, TLAS / BLAS | non fait | champ de hauteur à deux niveaux à la place |
| Ray tracing matériel, requêtes de rayons | impossible | absents de WebGL2 |
| RTGI | équivalent | rayons logiciels des sondes dans le champ de hauteur |
| Path tracing | non fait | |
| Échantillonnage par importance | fait pour les reflets (tirage GGX des normales visibles) ; non fait pour les rayons de la GI | post/sl-trace.js |
| Caustiques RT, translucidité RT | non fait | |

### Coût

| | moyenne | haute | ultra |
|---|---|---|---|
| Sondes par image (une cascade) | 2 304 | 4 096 | 6 400 |
| Rayons par sonde | 20 | 32 | 48 |
| Rayons par image | 46 000 | 131 000 | 307 000 |
| Cache de surface par image (texels) | 512 × 16 | 512 × 32 | 512 × 32 |
| Lumières visibles au plus / par bloc | 96 / 6 | 200 / 12 | 255 / 16 |

- Passes : 2 plein écran de petite taille par image (cache, lancer), plus 16 copies de texture. Après un saut (heure changée, téléportation) : 4 tours complets sur une image.
- Appels de dessin : 2 au plus (diodes, mâts de l'arrivée), plus l'ombre des mâts. Triangles : négligeables.
- Échantillonneurs par matériau : + 3 (sondes, lumières, blocs). Maximum relevé : 14 en moyenne, 15 en ultra.
- Processeur : champ de hauteur rempli en 1,5 ms par image au plus, blocs de lumières refaits à chaque image.
- Temps sur une vraie carte graphique : non mesuré (rendu logiciel seulement).

## Ombres, occlusion, reflets, débruitage

Fichiers dans `VirtualRide3DRealiste/monde/js/`. « Impossible » : WebGL 2 n'expose ni ray tracing matériel ni BVH.

| Technique | État | Fichier, raison |
|---|---|---|
| Cartes d'ombres | fait (un atlas pour toutes les cascades, 2 lectures par matériau au lieu d'une carte par cascade) | shadows.js |
| Ombres en cascade (CSM) | fait (3 ou 4 cascades stabilisées, la première serrée sur le sujet filmé) | shadows.js |
| Fondu entre cascades | fait | shadows.js |
| Cartes d'ombres virtuelles | équivalent partiel (première cascade à 0,7 cm par texel autour du sujet) ; pas de pages virtuelles | shadows.js |
| PCF | fait (disque de Vogel fixe de 6, 16 ou 22 prises, sans grain) | shadows.js |
| PCSS | fait en haute et ultra | shadows.js |
| Ombres de contact | fait (rayon court dans la profondeur) ; en moyenne, 6 pas, jusqu'à 45 m, avec l'occlusion ; appliquée dans la passe de composition | post/sl-resolve.js |
| Ombres en espace écran | fait (même passe que les ombres de contact) | post/sl-resolve.js |
| Ombres par champs de distance | non fait (pas de champ de distance du décor) ; au loin : ombre du relief jusqu'à 8 km | shadow-relief.js |
| Ombres de capsule | non fait (les coureurs ont leur vraie ombre et l'occlusion) | — |
| Ombres tracées par rayons | impossible en matériel ; équivalents : rayons dans la carte d'altitudes et dans la profondeur | shadow-relief.js, post/sl-resolve.js |
| Biais / biais de pente | fait (en mètres, plan du récepteur, normale, courbure de la surface) | shadows.js |
| Occlusion ambiante (AO) | fait | post/sl-ao.js |
| SSAO | remplacé par GTAO | post/sl-ao.js |
| HBAO+ | remplacé par GTAO | post/sl-ao.js |
| GTAO | fait (masque de visibilité de 32 secteurs, multi-rebond) | post/sl-ao.js, post/sl-resolve.js |
| Occlusion basée sur l'horizon | fait (même passe) | post/sl-ao.js |
| RTAO | impossible en matériel | — |
| AO par champs de distance | non fait | — |
| AO précalculée | faite pour la végétation seulement (dans son atlas) | veg-atlas.js |
| Occlusion spéculaire | fait (cône de visibilité, plancher de Lagarde) | post/sl-resolve.js |
| Micro-ombres | équivalent (ombres de contact) | post/sl-resolve.js |
| Normales inclinées | fait en haute et ultra | post/sl-ao.js, post/sl-resolve.js |
| SSGI | fait en haute et ultra, débruitée | post/sl-ao.js, post/sl-denoise.js |
| SSR | fait en haute et ultra | post/sl-ssr.js |
| SSR Hi-Z | fait (40 ou 64 pas) | post/sl-trace.js |
| SSR stochastique | fait (tirage GGX des normales visibles) | post/sl-ssr.js |
| Reflets brillants | fait jusqu'à une rugosité de 0,55 | post/sl-ssr.js |
| Reflets hybrides | équivalent (écran, puis ciel atténué par l'occlusion) | post/sl-resolve.js |
| Sondes de réflexion | ciel seulement (carte d'environnement filtrée) ; pas de sondes locales | atmosphere.js |
| Captures de réflexion | ciel seulement, recalculé selon l'heure et le temps | atmosphere.js |
| Cubemaps corrigées par parallaxe | non fait (pas de sonde locale) | — |
| Reflets planaires | fait en ultra, sur les lacs calmes : le lac visible le plus proche, à moins de 900 m, vent sous 6,5 m/s, sans glace ; image à demi-résolution, floutée selon les rides de l'eau. Ailleurs, et pour la route, la SSR | mirror.js, water-shader.js (EAU_MIROIR) |
| Reflets RT, ombres RT | impossible en matériel | — |
| Fresnel | fait (matériaux et SSR) | post/sl-common.js |
| Reflets spéculaires | fait (GGX de three.js, vernis pris en compte par la SSR) | post/screenlight.js |
| Anticrénelage spéculaire | fait (variance de la normale) | post/screenlight.js |
| Débruitage, SVGF | fait (accumulation temporelle, variance, filtre à trous, rejet des valeurs isolées) | post/sl-denoise.js |
| Débruitage type NRD | équivalent pour les reflets (point virtuel, flou selon la rugosité et l'âge) | post/sl-denoise.js |
| Bruit bleu | fait (64 × 64, void and cluster) | post/sl-noise.js |

### Coût par niveau

| | moyenne | haute | ultra |
|---|---|---|---|
| Atlas d'ombres | 3072² (75 Mo) | 4096² (134 Mo) | 4096² (134 Mo) |
| Cascades, cadence (images) | 3 : 1, 1, 3 | 4 : 1, 1, 2, 4 | 4 : 1, 1, 2, 3 |
| Lectures d'ombre par pixel et cascade (recherche + filtre) | 6 | 8 + 16 | 14 + 22 |
| Occlusion (demi-résolution) | 1 tranche × 4 pas, 2 m | 1 × 7, 4 m | 2 × 9, 5 m |
| Passes à trous | 2 | 3 | 3 |
| SSGI, SSR | non | oui | oui |
| Ombres de contact | 6 pas, moins de 45 m | oui | oui |
| Miroir des lacs calmes | non | non | oui |
| Dessin des ombres, mesuré par image (vue de poursuite) | 184 appels, 2,3 M triangles | 312 appels, 5,4 M | 400 appels, 10,0 M |

Non mesuré : le temps sur une vraie carte graphique (les captures passent par un rendu logiciel, dont les durées ne veulent rien dire).

## Matériaux, terrain et route

Fichiers dans `VirtualRide3DRealiste/monde/js/`. « Impossible » : WebGL 2 n'expose pas la fonction.

| Technique | État | Fichier, raison |
|---|---|---|
| PBR, métal/rugosité | fait (MeshStandardMaterial de three.js, matière calculée au pixel) | mat-ground.js, mat-road.js |
| Albédo, normales, rugosité, hauteur, occlusion | fait (9 sols, 7 chaussées, 8 écorces et murs, calculés au chargement) | textures.js |
| Normales de détail, textures de détail | fait (deux échelles sur la roche, carte de relief par tuile au loin) | mat-ground.js, terrain-worker.js |
| Compensation énergétique, BRDF GGX | fait par three.js (table DFG) | — |
| POM avec auto-ombrage | fait en haute et ultra : pavés, chemins, enrobé dégradé, roche proche ; en moyenne, les pavés seulement, à moins de 6 m. Rangs de lavande : relief calculé dans les trois niveaux. L'enrobé sain n'en a pas (relief < 5 mm) | mat-road.js, mat-ground.js |
| Tesselation | impossible (pas d'étage de tesselation) ; équivalent : maille du terrain en 3 niveaux | terrain.js |
| Déplacement, micro-déplacement | équivalent : relief calculé dans les sommets du terrain (maille de 2 m), POM en dessous | terrain-worker.js |
| Triplanaire | équivalent : biplanaire (2 plans au lieu de 3, moins de lectures) sur roche et éboulis | mat-ground.js |
| Matériaux à couches, mélange de matériaux | fait (9 couches, 3 lues au plus par pixel, 2 en moyenne) | mat-ground.js |
| Mélange des couleurs de sommets | fait (poids des couches et teinte par sommet) | terrain-worker.js |
| Mélange selon la hauteur | fait | mat-ground.js, mat-road.js |
| Atlas | fait pour les décalcomanies ; ailleurs, tableaux de textures | decals.js, textures.js |
| Feuilles de bordure (trim sheets) | non fait (bords de chaussée et marquages calculés au pixel) | — |
| Textures répétables | fait (bruits périodiques) | textures.js, glsl.js |
| Anti-répétition, texturation stochastique | fait (pavage hexagonal) ; portée 70 / 260 / 400 m | mat-ground.js |
| Décalcomanies | fait, déterministes : reprises d'enrobé, fissures colmatées, huile, freinages, regards, passages piétons, lignes, encouragements peints | decals.js |
| Décalcomanies différées | équivalent : listes par tranche de 8 m lues dans le shader de la route (clustered), avant l'éclairage | decals.js |
| Décalcomanies sur maillage | non fait (l'équivalent ci-dessus évite tri et scintillement) | — |
| Usure des arêtes, patine, crasse | fait (bords d'enrobé rongés, peinture usée, traces de roues, poussière) | mat-road.js |
| Courbure | fait (tirée des mipmaps de hauteur pour les textures, creux et bosses pour le terrain) | textures.js, terrain-worker.js |
| Humidité, flaques | fait (film, flaques à niveau, ondes de gouttes, séchage par les traces) | mat-road.js, mat-ground.js, glsl.js |
| Neige | fait (accumulation selon pente et relief, traces dégagées sur la route, neige éternelle) | mat-ground.js, mat-road.js |
| Mousse, vieillissement | fait (roche humide, écorces, âges d'enrobé) | mat-ground.js, textures.js |
| Matériaux procéduraux | fait (aucun fichier image) | textures.js |
| Mélange des terrains, couches de paysage | fait | mat-ground.js |
| Sculpture du terrain | équivalent : érosion calculée (ravines, crêtes, strates) loin de la route ; pentes bornées, vires et contreforts sur les parois à partir de l'accotement ; pas d'outil de sculpture | terrain-worker.js |
| Texturation virtuelle (et en temps réel) | équivalent partiel : cartes de relief par tuile, dont les couches sont prêtées aux tuiles chargées ; pas de pages virtuelles | terrain.js |
| Mipmapping | fait (mips calculés, variance des normales reportée dans la rugosité, dite Toksvig) | textures.js |
| Streaming de textures | équivalent partiel : seules les cartes de relief suivent les tuiles ; les autres textures tiennent en mémoire | terrain.js |
| Génération de routes | fait (maillage le long du tracé partagé) | road.js |
| Outils de spline | équivalent : courbe lissée dans le code, pas d'éditeur | road.js |
| LOD du terrain, streaming | fait (tuiles de 128, 512 et 2 048 m, calculées dans des fils séparés, jupes aux jonctions, murs autour des tuiles plus fines ; les mailles de 512 et 2 048 m sont abaissées sous la route) | terrain.js, terrain-worker.js |

### Coût

| | Moyenne | Haute | Ultra |
|---|---|---|---|
| Passes ajoutées par image | 0 | 0 | 0 |
| Échantillonneurs actifs, route (dont 6 pour la matière) | non compté | 14 sur 16 | 14 sur 16 |
| Échantillonneurs actifs, terrain (dont 3 pour la matière) | non compté | 11 sur 16 | 11 sur 16 |
| Couches de sol lues par pixel, au plus | 2 | 3 | 3 |
| Portée du pavage hexagonal | 70 m | 260 m | 400 m |
| Parallaxe | pavés, moins de 6 m | moins de 16 m | moins de 16 m |
| Côté des textures de sol et de route | 1024 | 1024 | 1024 |
| Mémoire des textures de sol et de route (calculée : 2 tableaux RGBA8 avec mips) | 180 Mo environ | 180 Mo environ | 180 Mo environ |

Échantillonneurs comptés dans les programmes compilés (`getActiveUniform`). Lectures par pixel, estimées d'après le code : enrobé sain 2 à 6, bord fatigué 2 à 6 de plus, accotement 4 à 12, parallaxe 6 à 19 de plus de près ; sol 2 à 18, roche 4 à 8 (10 à 14 de plus en parallaxe). Les décalcomanies n'ajoutent ni appel de dessin ni triangle. Images par seconde non mesurées (rendu logiciel).

## Atmosphère, ciel et météo

| Technique | Statut | Précision | Fichier (monde/js) |
|---|---|---|---|
| Soleil et ciel physiques | fait | Tables de transmittance, diffusion multiple et ciel vu (Hillaire 2020) ; disque assombri au bord, aplati à l'horizon | sky-lut.js, sky-dome.js |
| HDRI | équivalent | Aucun fichier image : le ciel calculé (nuages compris) est converti en carte d'environnement PMREM, refaite au plus toutes les 2 s, au moins toutes les 10 s | atmosphere.js |
| Atmosphère physique, Rayleigh, Mie, ozone | fait | Terre sphérique : ombre de la Terre et ceinture de Vénus au crépuscule. Gain artistique au crépuscule (jusqu'à ×3,2) | sky-lut.js |
| Perspective aérienne | fait | Extinction différente en rouge, vert et bleu, diffusion à la couleur du ciel visé | atmosphere.js (FOG_GLSL) |
| Brouillard en hauteur, exponentiel en hauteur | fait | Intégrale analytique le long du rayon, rapportée au fond de vallée ; plafond de nuages sur les sommets par temps couvert | atmosphere.js |
| Brume de vallée du matin | fait | Nappes au fond de vallée au lever du jour, d'après l'humidité de la course (valeur fixe sans météo) | froxels.js, atmosphere.js |
| Brouillard volumétrique, par froxels | fait (haute, ultra) | 128×72×48 ou 160×90×64, jusqu'à 420 m, reprojection temporelle ; analytique seul en moyenne | froxels.js |
| Rayons divins | fait (haute, ultra) | Froxels ombrés par les cascades, le relief lointain et les nuages ; phare du vélo dans la brume | froxels.js |
| Rayons crépusculaires (nuages) | fait | Dans le ciel seulement : l'air sous les nuages diffuse moins que sous les trouées ; effet discret | clouds.js |
| Nuages volumétriques | fait | Lancer de rayons, bruits 3D Perlin-Worley et Worley ; cumulus, stratus, nimbostratus, cumulonimbus ; Beer-Powder, double Henyey-Greenstein, diffusion multiple approchée. Panorama refait en 16 images, accumulé. Les cirrus sont une couche 2D | clouds.js |
| Ombres des nuages | fait | Carte d'ombre intégrée dans la même densité ; appliquée à la composition, pas à la lumière directe seule | clouds.js, atmosphere.js |
| Dôme céleste | fait | | sky-dome.js |
| Champ d'étoiles | fait | Étoiles brillantes à leur place (coordonnées approchées), 5 000 autres tirées au sort, couleurs, scintillement, rotation sidérale ; Voie lactée procédurale | sky-stars.js, astro.js |
| Clair de lune | fait | Phase, mers procédurales, lumière cendrée, halo dans l'air et les nuages ; éclairement augmenté par rapport au réel | sky-dome.js, atmosphere.js |
| Système météorologique | fait | Six temps, transitions douces, orage avec éclairs ramifiés et lueur dans les nuages, sol mouillé et neige | atmosphere.js, weather.js |
| Particules de pluie et de neige | fait | Gouttes qui réfractent l'image, éclairées par le ciel et le phare, inclinées par la vitesse ; rideaux et voiles lointains en plein écran | weather.js |
| Système de vent | fait en partie | Rafales cohérentes (uGust, WIND_GLSL) lues par la pluie, la neige, les poussières et la brume ; l'herbe et les arbres gardent leur propre onde, avec la même direction et la même force | atmosphere.js |
| Poussière, brume | fait | Grains visibles seulement au soleil (ombres), surtout à contre-jour | sky-air.js |
| Ondulation thermique | fait (haute, ultra) | Au ras du sol au-delà de 45 m, soleil haut et plus de 22 °C ; pas de mirage | sky-air.js |
| Éclairage selon l'heure de la journée | fait | Couleur et force du soleil, relais de la lune, ciel couvert gris neutre jusque dans la carte d'environnement | atmosphere.js |

### Coût (compté dans le code, pas mesuré sur une vraie carte graphique)

| | moyenne | haute | ultra |
|---|---|---|---|
| Panorama des nuages | 1024×320 | 2048×640 | 3072×896 |
| Pixels de nuages par image, pas au plus | 20 000, 28 | 82 000, 48 | 172 000, 72 |
| Ombre des nuages (refaite au besoin) | 192² | 256² | 384² |
| Bruit 3D de forme (au chargement) | 64³ | 96³ | 128³ |
| Froxels : 2 passes par image | aucun | 1024×432 | 1280×720 |
| Gouttes ou flocons au plus | 9 000 | 22 000 | 42 000 |
| Poussières | 700 | 2 200 | 4 000 |

- Appels en plus : étoiles 1 ; pluie ou neige 2 ; poussières 1 ; ondulation 1 (plein écran).
- Tables du ciel (192×128, deux passes) : seulement quand le soleil a tourné d'environ 0,001 rad.
- Échantillonneurs : fogUniforms() en a 3 (1 auparavant), dans la composition et les matériaux transparents. Aucun ajouté aux matériaux opaques.
- Changement brusque d'heure ou de temps : tout le panorama est refait en une image (à-coup possible).

## Eau, effets, sensations, audio

Fichiers dans /home/user/CyclingTools/VirtualRide3DRealiste/monde/js/ sauf mention contraire.

### Techniques

| Technique | État | Fichier et précision |
|---|---|---|
| Océan FFT | non fait | Inutile ici : sur un lac de quelques centaines de mètres, le vent lève 3 à 10 cm de clapot (calcul de fetch JONSWAP, `water-waves.js`, testé). Une somme de 24/40/56 ondes de Gerstner dans une tuile de 8 m donne le même spectre |
| Vagues de Gerstner | fait | `water-waves.js`, `water-shader.js` : clapot de la tuile + 3 vagues longues qui déplacent le maillage des lacs |
| Caustiques | fait | haute et ultra ; déterminant de la réfraction des vagues, sur le fond vu à travers l'eau, sous le soleil seulement |
| Brouillard sous-marin | équivalent | absorption et lumière diffusée par l'épaisseur d'eau traversée ; la caméra ne plonge jamais |
| Réfraction | fait | image opaque décalée selon la normale et l'épaisseur |
| Écume | fait | berges, rochers, piles, rapides, moutons par vent fort |
| Vagues de rivage | fait | trains qui avancent vers la berge, ressac de la ligne d'eau |
| Cartes de flux | fait | `bakeFlux` : vitesse selon la pente, contournement des rochers et des piles (rivières) |
| Couleur selon la profondeur | fait | Beer-Lambert par canal ; lac, mare et rivière distincts |
| Reflets de l'eau | fait | haute 24 pas / ultra 40 pas en espace écran, repli sur la carte d'environnement ; moyenne : carte d'environnement seule |
| Surfaces mouillées | fait | bande mouillée des rives (haute, ultra), rochers mouillés ; la route mouillée relève des matériaux |
| Ondulations de pluie | fait | impacts par maille, près de la caméra |
| Lacs gelés l'hiver | fait | glace, neige soufflée, fissures |
| Systèmes de particules | fait | `vfx.js`, `vfx-presets.js` |
| Particules GPU | fait | sans état : écrites à la naissance, trajectoire calculée dans le shader de sommets |
| Effets de type Niagara | équivalent | tables de natures et de recettes ; pas d'éditeur graphique |
| Textures flipbook | fait | planche de 64 vignettes fondues entre elles |
| Particules douces | fait | fondu selon la profondeur, ombre portée reçue, brouillard |
| Simulation de fluides | équivalent | Navier-Stokes 2D sur GPU au chargement, rejoué par les particules ; pas de fluide interactif en cours de jeu |
| Fumée / feu | fait / non fait | fumée des fumigènes et des cheminées ; pas de feu, aucun n'a sa place sur le parcours |
| Destruction, fracturation | non fait | rien ne se casse dans une course sur route |
| Corps rigides | fait | `vfx-debris.js` : bidons (rebond, roulement, repos), testé |
| Physique des véhicules | non fait | la vitesse et la position viennent de PaceYourRide ; les simuler ici les contredirait |
| Corps souples | non fait | rien à l'écran ne le demande (tissu : voir coureurs) |
| Débris | fait | gravillons avec rebonds analytiques, boue, bidons |
| Effets d'impact | fait | choc du bidon, étincelles rares sur gros pavés, éclaboussure de flaque |
| Effets en espace écran | équivalent | réfraction et reflets de l'eau ; les gouttes sur l'objectif relèvent de l'image |
| Arrêt sur impact | non fait | figer l'image fausserait la vitesse affichée d'une course réelle |
| Tolérance après une chute (coyote time) | non fait | pas de saut dans le jeu |
| Tampon des entrées | fait | `input.js` : relevé à 4 ms, appui bref conservé 0,25 s environ, testé |
| Retours visuels et sonores (« juice ») | fait | `feel.js` : sprint, freinage, dépassement, sommet, col, arrivée, changement de revêtement |
| Haptique | fait, non essayé sur matériel | manette (moteurs, gâchettes si disponibles) et téléphone |
| Commandes réactives | fait | courbe de gâchette, zone morte, appuis relevés hors de l'image |
| Courbes d'interpolation | fait | `feel-core.js` |
| Audio spatial | équivalent | `audio-dsp.js` (`hear`) : côté, distance et relief donnent un niveau, un panoramique et un filtre. Pas de HRTF : trop lourd pour un téléphone |
| Charge du fil audio | fait | mesurée hors ligne sur un cœur à 2,1 GHz : 15 à 17 % avant, 2 à 3 % maintenant. Au-delà de ce que l'appareil peut donner, le navigateur ne sort **plus aucun son** pendant des secondes sans le signaler : avant, avec 20 % d'un cœur pour 21,6 % demandés, 73 % de silence et des trous de 6 s. Boucles à la demande (`Loop` : 13 au plus, 40 permanentes avant), réglages envoyés seulement s'ils changent, filtres réglés par pas ; `overrun` repère le retard de l'horloge audio et allège (réverbération, puis peloton, eau et insectes) |
| Occlusion / obstruction | fait | relief seulement (8 sondages) : atténuation et passe-bas ; les bâtiments ne masquent pas |
| Zones de réverbération, convolution | fait | 4 réponses synthétisées : vallée, village, forêt, pont ; rien en terrain ouvert, un seul convolueur ailleurs |
| Ambisonie | non fait | le lit d'ambiance (feuillage, insectes) est mono ; quatre sources spatialisées coûtaient plus qu'elles n'apportaient |
| Audio procédural | fait | `audio-bank.js` : vélo, cœur, vent, pluie, eau, sonnailles, tonnerre, supporters (mains, sifflets, cornes de brume) |
| Ambiance sans boucle (synthèse par grains) | fait | `audio-crowd.js` : passages de 2 à 6 s tirés au hasard dans plusieurs prises, fondus l'un dans l'autre ; ressemblance maximale avec soi-même sur une minute : 2 %, contre 88 % pour les boucles |
| Sons enregistrés | fait | `audio-files.js` : public, animaux, insectes, 29 fichiers (0,6 Mo) ; public, oiseaux et grillons sont calculés si le chargement échoue |
| Commentaires de la course | fait | `commentary*.js` : 2 747 répliques (dont 350 au féminin, pour les courses de femmes : `commentaires/feminin.md`), trois voix de synthèse (38 Mo, chargées à la demande : quelques dizaines de ko par intervention) ; l'ambiance baisse d'un tiers pendant qu'elles parlent, pas pendant leur chargement |
| Description du parcours | fait | `commentary-course.js` : profil au pas de 25 m, 621 lieux reconnus à leurs coordonnées, pentes, régularité et virages mesurés sur le tracé ; calcul unique à l'ouverture (moins de 30 ms par étape) |
| Mixage dynamique | fait | 6 bus, atténuation sous le public, le tonnerre et les commentateurs, ambiance remontée (jusqu'à 14 dB) quand elle devient trop basse, micro gardé près de la course dans les plans éloignés, un compresseur-limiteur |
| Détection de la surface des pas | équivalent | son des pneus selon 10 revêtements et l'eau au sol |
| Effet Doppler | fait | peloton (hauteur et cliquets) |
| Paysages sonores | fait | oiseaux, grillons, cigales, chouette, sonnailles, feuillage selon heure, saison, altitude, temps |

### Coût

| | moyenne | haute | ultra |
|---|---|---|---|
| Eau, maillage total du parcours marmottes (appels / triangles, avant tri par la vue) | 8 / 5 500 | 9 / 10 700 | 9 / 15 300 |
| Rochers d'eau (idem) | 12 / 25 500 | 12 / 41 000 | 12 / 41 000 |
| Passe des vagues par image | 1 en 256² | 1 en 256² | 1 en 512² |
| Particules : 1 appel, 2 triangles chacune, maximum | 1 536 | 4 096 | 8 192 |
| Échantillonneurs actifs de l'eau | 14 | 15 | 15 |
| Échantillonneurs actifs des particules / rochers | 7 / 9 | 7 / 10 | 7 / 10 |

Les échantillonneurs sont comptés dans les programmes compilés. Le temps GPU n'est pas mesuré : la machine d'essai n'a pas de carte graphique.
Audio : banque calculée en 0,4 à 0,7 s au premier démarrage du son, par morceaux ; mise à jour 0,8 à 1,6 ms par appel en moyenne,
pointes de 11 à 17 ms, première mise à jour 26 ms (processeur de la machine d'essai, chargé).

### Rendu audio hors ligne (OfflineAudioContext, 28 s, qualité haute)

| Passage | Niveau moyen (dBFS) | Crête (dBFS) |
|---|---|---|
| Asphalte | −23 à −27 | −6,8 |
| Gros pavés | −16 | −4,1 |
| Gravier meuble | −20 à −24 | −3,3 |
| Roue libre | −24 à −36 | −7,2 |
| Sprint | −20 à −32 | −7,4 |
| Public | −18 à −22 | −5,5 |
| Pluie et orage | −14 à −19 | −3,2 |
| Arrivée | −13 à −14 | −2,8 |

Aucune seconde muette ni saturée. Le timbre n'a été écouté par personne.

## Végétation et couverture du sol — techniques et coût

| Technique | État | Fichier (VirtualRide3DRealiste/monde/js) |
|---|---|---|
| Animation du vent, rafales cohérentes arbres / herbe / ombres | fait | veg-material.js (GUST, TREE_WIND), grass.js, impostor.js |
| Vent sur les sommets | fait | veg-material.js, grass.js |
| Pivot Painter (tronc, branche, rameau, feuille) | équivalent : pivots dans les attributs de sommets (aPiv, aMat), pas en texture | foliage.js, veg-material.js |
| Instanciation de l'herbe | fait : carrés de 4 m, 3 ou 4 niveaux imbriqués, élimination hors champ par carré | grass.js |
| Interaction avec l'herbe | fait dans le code (souffle des coureurs, public qui écrase) ; effet non contrôlé isolément en capture | veg-ground.js |
| Raccord de l'herbe à la couleur du sol | fait : carte du sol dessinée avec le shader du terrain | veg-ground.js |
| Imposteurs d'arbres, imposteurs octaédriques | fait : 6 × 6 vues (demi-octaèdre), normale et profondeur, trois vues avec parallaxe de près | impostor.js |
| Panneaux | fait : imposteurs à une vue au loin | impostor.js |
| Translucidité, rétroéclairage des feuilles | fait : dans RE_Direct, donc coupée par l'ombre du soleil | veg-material.js |
| Ombrage du feuillage double face | fait | veg-material.js |
| Alpha-to-coverage, couverture conservée dans les mipmaps | fait ; rameaux lointains en couverture proportionnelle | veg-material.js, veg-atlas.js |
| Transition LOD tramée | fait : chaque arbre a son seuil, trame sur 3 % de la distance, motif variable d'une image à l'autre ; aucun tramage dans le moteur léger (voir plus bas) | veg-material.js (LODFADE, DITHER) |
| Répartition procédurale, règles de biome, PCG | fait : déterministe (graine + position), colonies par espèce | veg-rules.js, vegetation.js, scatter.js |
| Couverture végétale au sol, rochers et débris | fait | scatter.js, veg-rocks.js, vegetation.js |
| LOD, simplification des maillages | fait : 3 modèles par essence + imposteur (tirage stable des rameaux, surface conservée) | foliage.js |
| HLOD | fait : bosquets entiers en un imposteur sur l'horizon | vegetation.js (_clumps, _horizon) |
| Instanciation, maillages instanciés hiérarchiques | fait / équivalent : cellules de 32 m triées par distance, listes recopiées | vegetation.js |
| Détails de silhouette | fait | foliage.js |
| Élimination par tronc de vue et selon la distance | fait | vegetation.js, scatter.js, grass.js |

### Coût mesuré (vue de poursuite, démo par défaut ; appels / milliers de triangles, passe visible)

| | moyenne | haute | ultra |
|---|---|---|---|
| Arbres et arbustes (3 niveaux) | 47 / 318 | 59 / 636 | 68 / 1024 |
| Imposteurs | 32 / 48 | 51 / 115 | 77 / 175 |
| Plantes et pierres du sol | 9 / 105 | 9 / 573 | 9 / 1323 |
| Herbe | 3 / 122 | 4 / 1257 | 4 / 2455 |
| **Total** | **91 / 593** | **123 / 2581** | **158 / 4977** |
| Ombres des modèles, par cascade (hors imposteurs, pierres, bois) | 23 / 75 | 35 / 341 | 41 / 678 |

Moyenne : mesure prise avant les derniers réglages (accotement, éclat des feuilles), qui ne changent pas le nombre de triangles.

Passes ajoutées : carte des passages (256 × 256, à chaque image tant que la caméra est près du sol) ; carte du sol (256 / 512 / 768 pixels, 3 cibles),
redessinée tous les 6 m environ ou à l'arrivée d'une tuile.
Échantillonneurs propres : modèles et plantes 4, imposteurs 2, pierres 2, herbe 4.
Mémoire des imposteurs (calculée, non mesurée) : environ 120 Mo en moyenne, 220 Mo en haute, 340 Mo en ultra.

## Décor construit et création du monde — techniques et coût

Fichiers dans /home/user/CyclingTools/VirtualRide3DRealiste/monde/js.

| Technique | État | Fichier |
|---|---|---|
| Kitbashing | fait : tout est assemblé à partir de pièces (boîtes, profils, tubes, volets, fenêtres, menuiseries) | build-kit.js, build-house.js, props-kit.js |
| Ressources modulaires | fait : trois styles de village (montagne, sud, nord), environ 36 pièces de mobilier | build-house.js, props-kit.js |
| Biseautage, chanfrein | fait : boîtes à arêtes rabattues | build-kit.js (box) |
| Normales pondérées | fait | build-kit.js |
| Groupes de lissage | équivalent : normales écrites sommet par sommet, arêtes vives dédoublées | build-kit.js |
| Détails de silhouette | fait : débords, rives de tuiles, cheminées, lucarnes, génoises, chevrons | build-house.js |
| Feuilles de bordure (trim sheets) | équivalent : 12 matières en tableau de textures et moulures en vraie géométrie, pas de feuille dépliée | build-textures.js |
| Usure des arêtes, masques de crasse, coulures, mousse | fait : masques portés par les sommets, déchiquetés par du bruit | build-material.js |
| Intérieurs suggérés derrière les vitres (interior mapping) | fait | build-material.js |
| LOD | fait : 3 niveaux pour les bâtiments, 2 pour le mobilier ; bascule nette, sans fondu | build-stream.js, props-batch.js |
| HLOD | fait : village entier fusionné en une géométrie, visible jusqu'à l'horizon | village-build.js |
| Instanciation | fait : tout le mobilier dans un seul lot | props-batch.js |
| Maillages instanciés hiérarchiques | équivalent : réduction par distance, puis tri par vue | props-batch.js |
| Élimination par tronc de vue | fait, pour la caméra et pour chaque cascade d'ombre | props-batch.js ; sphères des îlots pour build-stream.js |
| Élimination selon la distance | fait : portée par pièce et par qualité | props-kit.js, build-stream.js |
| Élimination par occlusion | non fait : au plus 82 appels au total, une requête par îlot coûterait plus qu'elle ne rend | — |
| Streaming de monde | fait : îlots construits par tranches de 3 à 4 ms, oubliés en s'éloignant | build-stream.js |
| Partitionnement du monde | fait : îlots de 34 m par côté de rue, 60 m pour les ouvrages en ligne | village-build.js |
| PCG | fait : règles lisant le paysage, déterministes selon la graine | village-plan.js, props.js |
| Couches de données | équivalent : village, course (arches, barrières, public), abords sont des règles séparées ; pas de couches activables en jeu | roadside.js, props.js |
| Instances de niveau | équivalent : le plan de village est un gabarit rejoué à chaque lieu avec sa graine et son style | village-plan.js |
| Outils de spline | fait : profils extrudés le long de la route (trottoirs, glissières, ponts, murets, haies, clôtures, lignes électriques) | build-lines.js |
| Mise en scène de l'environnement | fait : entrée aérée, cœur dense, place comme seul vide | village-plan.js |
| Narration environnementale | fait : ferme et tracteur, coupe de bois, belvédère, campement de col, aire d'arrivée | props.js |
| Composition, lignes directrices | fait : clocher dans l'axe, trottoirs, égouts des toits, guirlandes et poteaux vers le point de fuite | village-plan.js, props.js |
| Lisibilité des silhouettes | fait : église plus haute que tout, toits par style | village-plan.js, build-church.js |
| Repères d'échelle, encombrement, accessoires | fait | props-kit.js, village-plan.js |
| Regroupement des appels de dessin | fait : un matériau pour tout le décor, une géométrie par îlot, multi-dessin pour le mobilier | build-material.js, props-batch.js |
| Géométrie virtuelle type Nanite | impossible en WebGL 2 (ni calcul ni atomiques) ; remplacée par LOD et HLOD | — |
| Meshlets | impossible : pas de mesh shader dans le navigateur | — |
| Rendu piloté par le GPU | impossible en WebGL 2 : sélection faite par le processeur | — |
| Dessin indirect | impossible en WebGL 2 ; équivalent : multi-dessin (WEBGL_multi_draw) | props-batch.js |

### Coût du décor (calculé hors navigateur, ombres exclues)

Pire point relevé sur chaque parcours, avec un tronc de vue simplifié. Budget : 1,2 M de triangles et 150 appels en haute.

| Parcours | moyenne (k triangles / appels) | haute | ultra |
|---|---|---|---|
| Col des Marmottes | 303 / 44 | 398 / 47 | 478 / 57 |
| Col hors catégorie | 322 / 57 | 413 / 71 | 544 / 82 |
| Balade en campagne | 318 / 52 | 410 / 56 | 455 / 63 |

Les maxima de triangles et d'appels ne tombent pas au même endroit.

Construction en roulant (simulée sous Node) : 0,12 ms par image en moyenne ; pointe vers 20 ms ; 20 à 26 images sur 5 195 dépassent 8 ms.
Mémoire des géométries : au plus 35 Mo. Échantillonneurs propres au matériau : 3.
Temps GPU réel : non mesuré (rendu logiciel sur cette machine).

### Contrôles

- Captures en moyenne (hors catégorie), haute (Marmottes, deux séries) et ultra (campagne) : aucune erreur de console.
- Rayon englobant NaN : absent de ces quatre séries ; test sur maisons, église, mobilier, ouvrages en ligne. Contrôle des îlots des trois parcours sous Node : 0 sur 1 174.
- tests/realiste*.test.js au vert, dont 7 pour le décor.
- lamps et windows lus par lights-sources.js ; footprints par heightfield.js ; chimneys par vfx.js.
- Appels de la scène entière, ombres comprises, tous systèmes : 266 à 416 en moyenne, 508 à 647 en haute, 757 à 1 092 en ultra.

## Coureurs et vélos — techniques et coût

### Techniques (fichiers dans `VirtualRide3DRealiste/monde/js/`)

| Technique | État | Fichier |
|---|---|---|
| Animation squelettique | fait (15 os + 2 de cheveux, texture d'os) | riders.js, body.js |
| Control rig | équivalent (rig calculé par code) | rider-anim.js |
| IK | fait (bras, jambes) | body.js |
| IK du corps entier | équivalent (bassin ajusté aux jambes, épaules au geste) | body.js, rider-anim.js |
| IK des pieds | fait sur les pédales ; public posé sans IK | body.js |
| Motion matching | non fait (aucune capture de mouvement) | — |
| Mélange d'animations | fait | rider-anim.js |
| Espaces de mélange | équivalent (poses pondérées par effort, vitesse et pente) | rider-anim.js |
| Machines à états | fait (8 états) | rider-anim.js |
| Mouvement de racine | non fait (la position vient de la course) | — |
| Déformation du mouvement | équivalent (gestes recalés sur la bouche, le bidon et le cintre) | rider-anim.js |
| Animation procédurale | fait | rider-anim.js, rider-crowd.js |
| Animation additive | fait (balancement, souffle, regard, corrections du guidon) | rider-anim.js |
| Ragdoll | non fait (pas de chute dans le jeu) | — |
| Animation physique | équivalent (ressorts amortis) | rider-anim.js |
| Simulation de vêtements | équivalent (ondes et plis selon le vent et la pose) | cloth.js, rider-shading.js |
| Cheveux | fait (Kajiya-Kay) | rider-shading.js, hair.js |
| Cheveux en mèches | fait pour la queue de cheval, de près | hair.js |
| Animation faciale | fait (bouche, paupières, regard, plissement) | rider-anim.js, rider-shading.js |
| Formes de fusion | équivalent (déplacements calculés au sommet) | rider-shading.js |
| Ombrage des yeux | fait | rider-shading.js, rider-head.js |
| Ombrage de la peau | fait | rider-shading.js |
| Mouvements secondaires | fait (queue de cheval, tissu, épaules) | hair.js, rider-anim.js |
| Retargeting | équivalent (mêmes poses de public, deux morphologies) | rider-crowd.js |
| Vernis | fait | rider-bike.js, rider-shading.js |
| Anisotropie | fait (lumière directe ; carbone et alu en haute/ultra) | rider-bike.js |
| Sheen | fait | rider-shading.js |
| Iridescence | équivalent (couche mince analytique) | rider-shading.js |
| SSS | fait (enveloppement par canal selon la courbure) | rider-shading.js |
| SSS en espace écran | non fait | — |
| Translucidité | équivalent (drapeaux, cheveux à contre-jour) | cloth.js, rider-shading.js |
| Transmission | non fait (verres miroités opaques) | — |
| Biseautage | fait (vélo de près) | bike.js |
| Normales pondérées | équivalent (normales analytiques) | bike.js, body.js |
| Groupes de lissage | équivalent (arêtes dédoublées) | bike.js |
| Écrasement et étirement | équivalent (tassement du corps, thorax) | rider-anim.js |
| Anticipation | fait | rider-anim.js |
| Prolongement du mouvement | fait | rider-anim.js |
| Annulation d'animation | fait (l'effort interrompt le geste de boire) | rider-anim.js |
| Lisibilité des silhouettes | fait (blocs de couleur, motifs) | rider-shading.js, riders.js |

Vecteurs de mouvement (`gMotion`) écrits pour corps, vélos, roues et drapeaux, avec `KIND.CHARACTER`.

- Bords de la tenue (col, manches, cuissard, chaussettes, gants) : les poids de zone portent la distance au bord ; ligne lissée au pixel par dérivée, ourlet replié et piqûre (body.js, rider-shading.js).
- Rayons : géométrie jusqu'à 5 m/s environ, puis éventails de flou tournant avec la roue, presque transparents (rider-bike.js).
- En danseuse, le corps reste vertical au-dessus des roues et le vélo passe d'un côté à l'autre, à l'opposé de la jambe qui pousse ; les épaules suivent le vélo de 10 %, le bassin de 30 % (rider-anim.js, `poseRider`).
- Bouche fermée sous 50 % d'effort, entrouverte ensuite, ouverte au-delà de 75 % environ (rider-anim.js).
- Vitrine : sans WebGL 2, un message et l'état `error` pour la page hôte (vitrine.html) ; sa construction sans cascades est gardée par tests/realiste-coureurs.test.js.

### Coût (7 coureurs à l'écran)

| | moyenne | haute | ultra |
|---|---|---|---|
| Appels, passe principale | 16 | 18 | 16 |
| Triangles, passe principale (selon la distance des voisins) | 378 k | 464 à 580 k | 635 k |
| Corps du joueur (+ vélo 30 k) | 61 k | 76 k | 84 k |
| Corps des voisins détaillés | 44 k | 50 k | 58 k |
| Voisins détaillés visés | 3 | 8 | 14 |

- À multiplier par les cascades d'ombre. Aucune passe ajoutée. 2 textures par matériau de corps ; vélo : la même paire.
- Calcul d'une pose : environ 0,024 ms par coureur, mesuré sous Node avant les dernières retouches. Le nombre d'images par seconde sur RTX 3060 n'est pas mesuré.
- Le corps du joueur dépasse un peu 80 k en ultra. Le public ajoute au plus 12 appels : 8 pour les corps, 4 seulement si les deux niveaux de détail et les drapeaux sont affichés ensemble.

## Image finale, anticrénelage et caméras

| Technique | Statut | Précision | Fichier (monde/js) |
|---|---|---|---|
| HDR (rendu à grande dynamique) | fait | Tampons en demi-flottants jusqu'à la dernière passe ; sortie écran 8 bits sRGB tramée, pas de sortie HDR | engine.js, post/lens.js |
| Mappage tonal | fait | Courbe AgX dans une table 3D | post/grade.js |
| ACES | équivalent | AgX à la place : ACES fait virer l'orange et durcit les ombres | post/grade.js |
| AgX | fait | | post/grade.js |
| Courbe tonale cinématographique | fait | Pied et épaule de la courbe AgX, contraste propre à chaque ambiance | post/grade.js |
| Étalonnage | fait | Huit ambiances (matin, midi, soir, nuit, couvert, pluie, orage, neige) mêlées sans rupture | post/grade.js |
| Couleurs de l'épreuve | fait | Les 36 épreuves du World Tour ont chacune les leurs (Roubaix froide et terreuse, Giro doré…), réchauffées dans le dernier huitième de la course (2 à 10 km) ; posées sur l'ambiance de l'heure, sans la remplacer. Réaliste : la même table d'étalonnage, refaite une fois sur cinquante au long du final ; animé : la palette et la saturation. Rien de plus par image. Parcours personnel : image inchangée ; `ton=pr` dans l'adresse pour l'essayer | tons.js, post/grade.js, anime.js |
| LUT | fait | 32 × 32 × 32, calculée par la carte graphique ; aucun fichier | post/grade.js |
| Balance des blancs | fait | En kelvins, adaptation de Bradford | post/grade.js |
| Exposition automatique | fait | Histogramme de 64 classes sur la carte graphique, moyenne écrêtée, adaptation asymétrique, immédiate à une coupe | post/exposure.js |
| EV100 | fait | Exposition exprimée et bornée en EV100 (9,2 à 18) ; la cible baisse au crépuscule pour que la nuit reste sombre ; l'œil accoutumé à l'obscurité relève les seules ombres, dans la table d'étalonnage | post/exposure.js, post/photo.js |
| Exposition locale | fait (haute, ultra) | Filtre guidé 128 × 72 ; corrige un tiers de l'écart au-delà d'un diaphragme et demi | post/local.js |
| Bloom | fait | Six étages (cinq en moyenne) en quatre passes, sans seuil, énergie répartie (4,5 %) | post/bloom.js |
| Reflets de lentille | fait | Voile, étoile et fantômes, seulement si le soleil est visible (masquage mesuré sur la profondeur) | post/flare.js |
| Effets anamorphiques | fait en partie | Traînée horizontale du soleil ; pas de bokeh ovale ni d'image étirée | post/flare.js |
| Profondeur de champ | fait (haute, ultra) | Lentille mince, demi-résolution, avant-plan et arrière-plan séparés | post/dof.js |
| Bokeh | fait (haute, ultra) | 42 ou 70 lectures ; disque rond à grande ouverture, polygone à huit lames diaphragme fermé | post/dof.js |
| Flou de mouvement, par objet | fait (haute, ultra) | Vitesse de chaque pixel et durée d'obturation réelle, tuiles de 32 pixels, 18 ou 24 lectures au plus | post/motion.js |
| Aberration chromatique | fait (haute, ultra) | Moins d'un pixel et demi dans les coins en 1080p | post/lens.js |
| Vignettage | fait | Loi en cos⁴, corrigée en partie, d'après la focale | post/lens.js |
| Grain | fait | Discret, monte avec la sensibilité calculée ; tramage triangulaire | post/lens.js |
| Distorsion de l'objectif | fait (haute, ultra) | Vue cycliste seulement | post/lens.js |
| Netteté | fait | RCAS, adaptée au contraste local | post/taa.js |
| Caméra physique | fait | Focale, ouverture, obturation, mise au point ; elles règlent flou, mouvement et grain. La luminosité, elle, vient de l'exposition automatique | post/photo.js |
| Caméra cinéma, distance focale et capteur | fait | Capteur 36 × 20,25 mm, focales de 12,5 à 135 mm, une optique par caméra | post/photo.js, cameras.js |
| Secousses de caméra et de l'écran | fait | Revêtement (continu) et chocs, bruit lisse ; tremblement de l'opérateur | cameras.js, camkit.js |
| Retard et lissage de la caméra | fait | Ressorts critiques, dans le repère de la route | camkit.js, cameras.js |
| Anticipation de la caméra | fait | Le regard entre dans le virage avant le coureur, plus loin quand la vitesse monte | cameras.js |
| TAA | fait | Catmull-Rom, boîte de variance YCoCg, rejet par la profondeur et par la vitesse ; version allégée en moyenne | post/taa.js, post/temporal.js |
| TSR | équivalent | Super-résolution temporelle propre au jeu, historique à la résolution de sortie ; ce n'est pas celle d'Unreal | post/taa.js |
| FSR | équivalent | Seule la passe RCAS de FSR 1 est reprise ; ni FSR 2, ni FSR 3 | post/taa.js |
| DLSS | impossible | Bibliothèque native réservée à certaines cartes, inaccessible au navigateur ; remplacé par la super-résolution temporelle | post/taa.js |
| XeSS | impossible | Idem | post/taa.js |
| MSAA | non fait | Essayé puis retiré : il moyennait les vitesses du G-buffer et laissait des points sur les bords en mouvement | engine.js |
| FXAA | non fait | Sans intérêt après l'accumulation temporelle | |
| SMAA | non fait | Idem | |
| Reprojection temporelle | fait | Pixels, ciel et zones découvertes | post/taa.js |
| Gigue | fait | Halton (2, 3), 8 positions par pixel de sortie, jusqu'à 32 | post/temporal.js |
| Vecteurs de mouvement | fait | Par pixel ; absents pour l'eau et les particules, dont l'historique est écourté | gbuffer.js |
| Résolution dynamique | fait | Six paliers de 100 à 50 %, d'après le temps réel de la carte graphique (Chrome, Edge), sinon l'intervalle entre les images | post/dynres.js |
| Génération d'images | impossible | Le navigateur ne laisse pas décider de l'instant d'affichage d'une image intercalée | |
| Composition | fait | Poursuite décentrée, moto TV aux deux tiers avec le vide devant le coureur, place choisie pour que personne ne le masque | cameras.js |
| Lignes directrices | fait | La poursuite se décale pour que la ligne de la route parte vers l'horizon | cameras.js |
| Scénarisation des couleurs | fait | Une ambiance par heure et par temps | post/grade.js |
| Hiérarchie des valeurs | fait en partie | Contraste par ambiance, exposition locale, fond flou au téléobjectif ; rien ne met le sujet en valeur dans l'éclairage | post/grade.js, post/local.js, cameras.js |

### Coût par qualité (passes et lectures ; aucun temps mesuré sur une vraie carte graphique)

| Étape | Moyenne | Haute | Ultra |
|---|---|---|---|
| Résolution de rendu (avant résolution dynamique) | 77 % | 100 % | 100 % |
| Exposition : réduction, histogramme, adaptation | oui | oui | oui |
| Accumulation temporelle | 9 voisins, historique bilinéaire, filtre large sur les roues | 9 voisins, Catmull-Rom, profondeur et vitesse | comme haute |
| RCAS | oui | oui | oui |
| Profondeur de champ | non | 42 lectures en demi-résolution, rien si tout est net | 70 lectures |
| Flou de mouvement | non | 3 à 18 lectures ; une seule sur une tuile immobile | 3 à 24 |
| Halo | 5 étages depuis le quart | 6 étages depuis la moitié | 6 étages |
| Exposition locale | non | 128 × 72 | 128 × 72 |
| Passe finale | sans distorsion ni aberration | complète | complète |
| Table des couleurs | seulement quand l'ambiance change | idem | idem |

## Performances

Fichiers dans /home/user/CyclingTools/VirtualRide3DRealiste/monde/js/.
Mesures à 1920 × 1080, échelle 100 %, parcours « marmottes », moyennes sur 12 images. La machine d'essai n'a pas de carte graphique :
appels, triangles, passes et octets sont exacts ; **aucun temps de carte graphique n'a été mesuré**, et aucune fluidité n'est garantie par ces chiffres.

### Avant / après

| Qualité, lieu | Appels | Triangles (M) | dont ombres (M) | Passes |
|---|---|---|---|---|
| Moyenne, montagne | 403 → 336 | 3,69 → 2,21 | 2,24 → 0,91 | 32 → 32 |
| Moyenne, village | 424 → 357 | 5,30 → 2,81 | → 1,30 | 32 → 32 |
| Moyenne, arrivée | 373 → 315 | 13,70 → 4,17 | 9,36 → 2,03 | 34 → 34 |
| Haute, montagne | 580 → 462 | 9,09 → 5,09 | 5,04 → 1,34 | 55 → 55 |
| Haute, village | 600 → 483 | 10,67 → 5,79 | 6,61 → 2,11 | 50 → 50 |
| Haute, arrivée | 526 → 421 | 18,62 → 6,54 | 12,32 → 2,34 | 52 → 52 |
| Ultra, montagne | 694 → 523 | 15,93 → 8,56 | 8,77 → 1,79 | 55 → 55 |
| Ultra, village | 733 → 578 | 17,02 → 9,02 | 10,18 → 2,43 | 50 → 50 |
| Ultra, arrivée | 671 → 536 | 24,05 → 9,75 | 15,39 → 3,03 | 52 → 52 |

| Mémoire (textures + tampons, Mo) | Avant | Après | Plus grande texture |
|---|---|---|---|
| Moyenne | 624 + 77 à 112 | 627 + 67 à 94 | 3 072 |
| Haute | 1 194 + 111 à 150 | 1 222 + 105 à 138 | 4 096 |
| Ultra | 2 071 + 147 à 192 | 1 428 + 138 à 177 | 6 144 → 4 096 |

Les « avant » comptent ici les niveaux réduits des imposteurs, que la première version de la sonde oubliait (+29, +53 et +82 Mo) : cette
correction est calculée, pas remesurée. Entre les deux relevés, le travail sur l'image a ajouté deux cibles plein écran (+32 Mo en haute et ultra).

Budget PC (1 500 appels, 12 M triangles, 30 passes, 2 048 Mo, 4 096 px) : tenu partout **sauf les passes** au moment de ce relevé
(32 à 34 en moyenne, 50 à 55 en haute et ultra) ; depuis leur fusion, voir plus bas. **Visée de 1 Go en haute non atteinte** : environ 1,33 à 1,36 Go.

Pointes du processeur, 700 images en roulant en haute (valeurs relatives, machine lente) : mise à jour du monde 5,9 → 4,6 ms en moyenne,
77,7 → 25,3 ms au pire ; création d'une tuile d'arbres 47 ms d'un bloc, désormais par tranches d'environ 2 ms.
Audit officiel (tools/audit-rendu.js, cible pc, scène de jour, une caméra, échelle 0,2) en moyenne et haute : tout est tenu sauf les passes
(33,3 et 55 pour 30). Ultra n'a pas été passée à cet audit : un premier essai à échelle 0,5 a dépassé le délai d'une capture.

Fuites : monde reconstruit trois fois dans la même page, mêmes géométries, textures, programmes et octets dès la première reconstruction (moyenne et haute ; ultra non essayée).

### Fusion des passes (moteur complet)

« Passe » veut dire ici changement de cible, ce que compte l'audit. Relevé sur le parcours « marmottes », même image avant et après.

| Qualité | Avant | Après |
|---|---|---|
| Moyenne | 32 à 34 | 24 à 26 |
| Haute et ultra | 50 à 55 | 30 à 35 |

Le nombre varie avec les calculs des systèmes (ombres du relief, sondes, nuages) et la profondeur de champ. Deux exécutions de l'ancien code
diffèrent déjà un peu (l'herbe et les arbres n'arrivent pas dans le même ordre) : l'écart entre ancien et nouveau code est du même ordre, sans
dérive de couleur ni de luminosité.

| Ce qui a changé | Passes gagnées (haute) | Fichier |
|---|---|---|
| Occlusion et reflets de l'écran avancent ensemble : recherche, accumulation, premier filtre | 3 | post/sl-ssr.js, post/sl-denoise.js |
| Niveau 0 de la pyramide de profondeur écrit avec la copie du G-buffer | 1 | post/sl-common.js |
| Remontée de l'éclairage de l'écran faite par la composition : quatre textures plein écran en moins | 1 | post/sl-resolve.js, engine.js |
| Image composée directement là où dessine la passe transparente ; copie sur place pour tOpaque | 1 | engine.js |
| Histogramme de l'exposition tenu dans un tableau du shader d'adaptation | 1 | post/exposure.js |
| Vitesse du flou de mouvement écrite par la passe de netteté | 1 | post/temporal.js, post/motion.js |
| Tuiles du flou de mouvement et de la profondeur de champ : maximum et voisines d'un coup | 2 | post/motion.js, post/dof.js |
| Exposition locale : deux passes au lieu de quatre | 2 | post/local.js |
| Halo : étages 2 à 5 dans une seule cible, remontée en une passe | 7 | post/bloom.js |
| Petites images calculées au même moment rangées dans une « planche » (tuiles, exposition locale, soleil, étages du halo) | 2 à 4 | post/planche.js |

Les calculs sont les mêmes, sauf le halo : ses noyaux gaussiens ont la largeur de l'ancienne chaîne, étage par étage (à 12 % près, contrôlé par
`tests/realiste-passes.test.js`, qui borne aussi le nombre de passes). Il lit un peu plus de texels qu'avant (environ 11 par pixel de sortie au
lieu de 7). **Le temps gagné n'a pas été mesuré** : il faut une vraie carte graphique.

### Techniques

| Technique | Statut | Précision | Fichier |
|---|---|---|---|
| Budget d'images | fait | Constructions partagées en 3, 4 ou 5 ms par image, sans attente sans fin | perf.js, world.js |
| Profilage du GPU | fait, non vérifié sur une vraie carte | Requêtes TIME_ELAPSED par passe, `stats=1` ; sans l'extension, temps processeur, appels et triangles | perf.js |
| Regroupement des appels de dessin | fait | Instances et BatchedMesh (végétation, coureurs, public, mobilier) | vegetation.js, riders.js, props-batch.js |
| Calcul asynchrone | impossible | Pas de file de calcul en WebGL 2 ; le relief est calculé dans un worker | terrain-worker.js |
| Mise en cache des shaders | équivalent | Clés de programme partagées ; le cache sur disque est celui du navigateur | engine.js |
| Précompilation des PSO | équivalent | Programmes compilés pendant le chargement, ombres et passes plein écran comprises, en parallèle si le pilote le permet | perf.js, engine.js, main.js |
| Ombrage à taux variable | impossible | Aucune extension WebGL ; éclairage en espace écran en demi-résolution à la place | post/screenlight.js |
| Réduction du surdessin | fait en partie | Opaque avant transparent, feuillage découpé sans transparence, herbe et arbres allégés avec la distance ; pas de passe de profondeur préalable | grass.js, vegetation.js |
| Streaming de mémoire | fait | Tuiles de relief, d'arbres et îlots chargés puis libérés ; textures toutes en mémoire | terrain.js, build-stream.js |
| Rendu sans liaison | impossible | Tableaux de textures à la place | textures.js |
| Graphe de rendu | non fait | Ordre des passes écrit à la main ; un graphe permettrait de réutiliser des cibles | engine.js |
| Élimination par occlusion | non fait | En montagne et sur route ouverte, peu d'objets sont cachés ; les requêtes arrivent une image trop tard | |
| Occlusion Hi-Z | non fait | Relire la pyramide sur le processeur bloquerait l'image ; la pyramide existante sert aux reflets | post/screenlight.js |
| Élimination par tronc de vue | fait | Vue, et chaque cascade d'ombre séparément | shadows.js |
| Élimination selon la distance | fait | Par famille d'objets ; une ombre plus petite qu'un texel n'est pas dessinée | shadows.js, scatter.js |
| Streaming du monde | fait | Construction étalée sur plusieurs images | vegetation.js, build-stream.js |
| Rendu piloté par le GPU | impossible | Ni shader de calcul ni tampon de stockage | |
| Dessin indirect | impossible | `WEBGL_multi_draw` réduit les appels, la liste reste faite par le processeur | props-batch.js |
| Meshlets | impossible | Pas de mesh shaders | |
| HLOD | fait | Bosquets, imposteurs, îlots de village simplifiés | vegetation.js, impostor.js, build-stream.js |
| Résolution dynamique | fait | Voir « Image finale » | post/dynres.js |

### Pistes restantes

- Passes : 30 à 35 en haute, dont une dizaine pour la scène, les ombres et les systèmes (ciel, brume, sondes, eau). Aller plus bas demande de retirer un calcul, donc un choix d'image.
- Mémoire en haute : 304 Mo de cibles en demi-flottants. Le format R11G11B10F en gagnerait une partie, au risque de paliers dans le ciel ;
  un partage des cibles entre étapes éviterait ce risque. Imposteurs : 210 Mo.

### Changements visibles, voulus

- Imposteurs : occultation du ciel, ombre des rameaux et transmission alignées sur les arbres proches. Teinte moyenne d'une forêt vue
  d'hélicoptère : 107/129/109 contre 106/127/114 pour la même forêt toute en géométrie. Définition d'origine conservée (160 px en ultra).
  Les étages de branches restent un peu moins marqués que sur le modèle complet.
- Bord de route : arbres, glissière, talus, maisons, public et lampadaires sur la visée comptés pendant toute la durée du plan ; sans place dégagée, la moto TV prend le
  relais (20 places sur 74 au dernier relevé, dont aucune à cause des maisons ou du public). Six points contrôlés à l'image.
- Neige de jour : la bande claire n'était pas le phare mais la neige laissée sur l'axe de la route ; elle est maintenant en plaques.
  Le faisceau des feux est par ailleurs éteint de jour (vérifié à midi sous la neige).

## Moteur léger : téléphones et consoles portables

Fichiers : `js/lite.js` (passes), `js/mat-lite.js` (calculs au pixel), `js/quality.js` (choix et réglages), `js/simplify.js` (corps allégés), et une table `LIGHT` en tête de chaque système.

**Principe.** La carte graphique d'un téléphone dessine par tuiles : ce qui coûte, c'est de changer de cible, de relire une image et de remplir des tampons larges. Le moteur léger dessine donc la scène entière en **une passe**, et chaque matériau fait lui-même ce que le moteur complet fait en plusieurs passes plein écran.

| Moteur complet | Moteur léger |
| --- | --- |
| cible HDR flottante et G-buffer | une cible entière RGB10_A2 multi-échantillonnée ; la lumière exposée c y est rangée sous la forme √(c / (1 + c)) |
| brouillard, ombre des nuages et exposition en passes plein écran | calculés dans chaque matériau |
| accumulation temporelle | multi-échantillonnage × 2, découpe des feuillages adoucie par la couverture |
| illumination globale par sondes | lumière du ciel, tirée de son image filtrée selon la rugosité |
| exposition mesurée sur l'image | exposition calculée d'après le ciel, corrigée par une petite mesure ; nuit un demi-diaphragme plus claire |
| halo en plusieurs niveaux, objectif complet | un halo, vignettage, la même table d'étalonnage |
| silhouettes par grille grossière | corps d'origine allégé par fusion d'arêtes : 640 triangles pour un spectateur lointain, membres compris |

**Calculs au pixel.** Un premier essai sur un vrai téléphone (15 i/s à 1429 × 644, processeur occupé 9 ms seulement) a montré que la carte graphique était la limite. En rendu logiciel, le sol prenait la moitié de l'image. Depuis (`js/mat-lite.js`) :

- **bruits** lus dans une texture de 256 × 256, trois ou quatre à la fois, au lieu d'être calculés ; pour le sol, trois lectures remplacent une vingtaine de bruits ;
- **sol** : deux couches et une normale, sans pavage hexagonal ; les coordonnées ondulent lentement pour casser les répétitions. **Route** : une lecture du grain ;
- **ambiance** : une lecture dans une carte octaédrique de 16 × 16 tirée du ciel ; la carte d'environnement ne sert plus qu'à ce qui brille ;
- **reflets** par des formules courtes ; coureurs et vélos sans liseré de tissu ni vernis séparés ;
- **ombres** : quatre prises dans la première cascade, deux ensuite ; **brume** : une seule intégrale, rien au ras de la caméra ;
- **ordre** : la route puis le sol sont dessinés après le reste, donc seulement là où rien ne les cache ; les coureurs hors du champ ne sont pas dessinés.

Temps de l'image en rendu logiciel, 844 × 390, parcours de démonstration : 1 957 → 666 ms en vue cycliste, 2 589 → 825 ms en poursuite. Sur l'Adreno 643, aucun gain visible : 15 puis 16 i/s.

**Ombres noires.** Sur ce téléphone (Adreno 643), l'enrobé neuf et l'écorce des feuillus étaient noirs à l'ombre et gris sans grain au soleil, mais pas l'enrobé usé. Une première explication (l'occlusion à zéro) était fausse : une seconde capture montre les bandes peintes et l'enrobé usé bien éclairés au même endroit. C'est la couleur de la première couche de chaque tableau de textures qui vaut zéro ; en la forçant à zéro en émulation, on retrouve la même image. Pourquoi cette carte graphique la perd n'est pas établi. Chaque couche est donc relue après le calcul et refaite si elle manque (`bake`, `js/textures.js`) : telle quelle, puis avec un shader propre à cette couche, puis d'une teinte unie. Avec `stats=1`, la ligne « textures refaites » donne la famille, la couche et le nombre d'essais (`road 0:2`).

**Scintillement et résolution.** Écart à une image de référence suréchantillonnée, d'une image à l'autre, pendant que la caméra avance : 7,0 à 100 %, 10,7 à 67 %, 12,2 à 50 % (parcours « campagne », vue cycliste ; même tendance dans un peloton). Ni la netteté ni quatre échantillons par pixel n'y changent rien : ce sont les feuillages, l'herbe et les silhouettes. La résolution adaptative ne descend donc plus sous 59 % sur les paliers légers, et une remontée qui n'a pas tenu n'est retentée que bien plus tard, car chaque changement se voit. La passe finale est dessinée au plus à la taille de la scène : deux fois plus grande, elle n'ajoutait pas de détail et pesait d'autant plus que la résolution baissait.

**Ce que l'Adreno 643 a mesuré** (premier banc d'essai, peloton, 731 × 1259, 0,59 M de triangles) : 86 ms pour l'image entière, 54,5 à 50 % de résolution et 56 à 10 %. Plus de la moitié du temps ne dépend donc pas des pixels. Coureurs, végétation et terrain y coûtent chacun environ 0,08 ms par millier de triangles vus ; les ombres presque rien (mesure bruitée à ± 10 ms). D'où, en Mobile seulement : corps et vélos allégés par fusion d'arêtes (13 000 triangles pour le joueur au lieu de 28 700), sommets compactés en entiers de 16 bits (`packGeometry`, `js/riders.js`), rochers détaillés jusqu'à 19 m au lieu de 67, arbres simplifiés plus tôt. Même vue de peloton : 700 000 → 548 000 triangles les images où les ombres lointaines sont refaites. La résolution adaptative revient à 100 % si la baisser ne fait pas gagner 12 % de temps. Le gain sur l'appareil reste à mesurer. Un changement de résolution vide aussi la texture du halo : elle est refaite dans la même image (`haloLost`, `js/lite.js`), sinon un éclair apparaissait une fois sur deux.

**Deuxième mesure sur l'Adreno 643** (géométrie allégée, images enchaînées, 731 × 1259, 0,32 M de triangles) : 53,4 ms pour l'image entière, 25,9 à 50 %, 18,3 à 10 %, 5,7 sans les pixels. Les triangles et le processeur ne comptent presque plus ; ce sont les pixels. Passe finale 9,9 ms, coureurs 8,9, végétation 5,3, terrain 4,1, lissage des bords 3,9. D'où, en Mobile : halo large, vignettage et accommodation calculés aux sommets d'une grille de 24 × 24 dans la passe finale (8 lectures par point au lieu de 13, `FINAL_VERT`, `js/lite.js`, Portable compris) ; matière des coureurs et des vélos sans bruits ni relief, invisibles quand un point couvre 3 à 5 mm (`flatNoise`, `js/rider-shading.js`) ; pas de tampon de profondeur pour la page elle-même. Le gain sur l'appareil reste à mesurer.

**Troisième mesure sur l'Adreno 643** (forêt, paysage, 1425 × 646, 0,59 M de triangles) : 77,4 ms pour l'image entière, 8,8 sans les pixels. Les matières comptent pour 62,5 ms : feuillage 47,2, route 18,6, coureurs 3,7, terrain 1,8 (les gains ne s'additionnent pas). Sur téléphone seulement, le feuillage, l'herbe et la route calculent donc la brume, l'ombre des nuages et celle du relief aux sommets (`prepare`, option `air`) ; le feuillage reçoit deux prises d'ombre au lieu de quatre, sans fondu entre cascades, et n'a plus de carte de relief ni de filtrage anisotrope ; ailleurs, le filtrage anisotrope passe de huit à deux. Les arbres sont dessinés du plus proche au plus lointain, avant la route et le sol, pour les deux versions légères. Le banc mesure aussi le coût des ombres reçues (`VR_NOSH`).

**Quatrième mesure sur l'Adreno 643** (peloton, 731 × 1259, 0,38 M de triangles) : 40,9 ms pour l'image entière (53,4 à la deuxième mesure, même taille), 24,0 à 50 %, 7,3 sans les pixels. Matières : route 17,0, coureurs 14,6, ombres reçues 14,4. Depuis, une ombre se lit deux fois au lieu de quatre partout où les deux premières prises sont d'accord, c'est-à-dire hors du bord des ombres.

**Cinquième mesure sur l'Adreno 643** (paysage, 1425 × 646, 0,51 M de triangles) : 47,3 ms pour l'image entière, 23,7 à 50 %, 6,2 sans les pixels. Matières : végétation 16,9, terrain 13,5, route 10,5, coureurs 6,5. Sur téléphone seulement :
- les feuilles reçoivent toute leur lumière aux sommets (`LEAF_VERT`, mat-lite.js) : soleil, ombre reçue, ciel, lumière qui les traverse, brume ; au pixel, une lecture de l'atlas et trois produits. Leurs normales sont gonflées et sans relief à ce palier : l'image est la même. Les arbres lointains ont le même calcul, au pixel mais en quelques produits ;
- le sol et la route sont éclairés par une vingtaine de lignes (`solidLit`) à la place de la chaîne de three.js, et leurs couleurs et leurs poids sont calculés en demi-précision (`half`, glsl.js), que ces puces traitent deux par deux ; positions, distances et coordonnées de texture restent entières. Vérifié en arrondissant ici chaque variable à 16 bits : écart moyen d'un niveau sur 255 au plus ;
- la brume et l'ombre des nuages et du relief sont calculées aux sommets pour tous les objets opaques ; une matière tout à fait mate ne lit qu'une fois la carte d'ambiance.
Près d'une lampe (`uLtN`), la nuit, l'éclairage complet revient. Aucun programme de plus.

**Sixième mesure sur l'Adreno 643** (portrait, 731 × 1259, 0,57 M de triangles) : 34,0 ms pour l'image entière (40,9 à la quatrième mesure, même taille, 0,38 M de triangles), 38,3 à la fin, téléphone chaud ; 18,3 à 50 %, 6,6 sans les pixels. Le terrain ne se mesure plus ; restent les coureurs (10,7, dont 8,3 de matière), la passe finale (7,6), le ciel (4,8) et le bord de route (4,7). Depuis :
- coureurs, vélos, murets et rochers ont aussi leur éclairage court (`objectLit`, mat-lite.js ; option `lit` de `prepare`) : la peau garde sa diffusion par canal, l'ombre reçue la même lecture ; les cheveux et les abords d'une lampe gardent l'éclairage complet ;
- la passe finale lit ses cinq points et le halo à des coordonnées calculées aux sommets : la puce les lit d'avance ;
- le ciel ne calcule qu'une fois sa case dans les tables, et la brume seulement sous 30°.

**Vélos lointains, cintre et bras vus du casque.** Le vélo lointain, qui sert aussi à l'ombre, est dessiné tel que construit : l'allègement gardait les roues, plus rondes, et effaçait le cadre. La section du haut du cintre est transportée de point en point (`tube`, bike.js) : projetée depuis l'axe du vélo, presque parallèle au tube, elle tournait d'un quart de tour entre deux points et l'étranglait. En vue cycliste, la limite proche de l'objectif (34 cm) coupait les bras en lanières : leur profondeur y est ramenée juste au-delà, et le haut des bras sort par le bas de l'image, le buste restant caché.

**Casques, roues et contact avec la route.** Dans les versions légères, les aérations tombaient sous la maille du casque, qui en sortait cabossé : le casque y est plein (sauf ceux de ville et de chrono, qui gardent leur forme), et sa coque est lue le long de rayons partis de son centre (`helmetMesh`), avec un bord lisse. L'allègement du corps n'y touche plus (`simplify`, `keep`). Pneus et jantes ont plus de facettes sur le tour (72, 36 et 24 au lieu de 48, 24 et 12 sur téléphone) et moins dans le profil. Dans toutes les versions, les coureurs se posent sur la chaussée bombée (`world.roadLift`) : ils étaient à la hauteur de son bord, et les roues s'enfonçaient de 6 cm au milieu.

**Mains sur le cintre.** Une seule forme de main servait partout : paume vers le bas, dans le prolongement de l'avant-bras, à côté du cintre. C'est maintenant le guidon qui place et oriente la main (`gripFrames`, bike.js : poignet, dos de la main, direction des doigts), et l'avant-bras rejoint le poignet, qui se plie. Trois prises, chacune avec ses doigts (`GRIPS`, rider-hands.js) : en haut du cintre, la main à plat dessus, le pouce le long du tube ; sur les cocottes, la paume tournée vers l'intérieur, l'index et le majeur le long du levier de frein, les deux autres doigts refermés dessous ; au creux du cintre, le poing fermé, paume vers l'intérieur. Quand un coureur change de prise (sprint, descente, montée), sa main passe d'un repère à l'autre (`mixGrip`, rider-anim.js) ; elle garde ses doigts, ceux de sa position principale : au creux du cintre pendant un sprint, l'index et le majeur restent tendus près du levier. Bras levé ou bidon en main, elle suit l'avant-bras. En Mobile, la maille des mains du joueur est plus fine (9 mm au lieu de 12), à nombre de triangles égal, et le peloton a des mains en bloc de la même forme : la maille y est trop grosse pour des doigts séparés.

**Visages.** La maille du corps (1 à 4 cm dans les versions légères) effaçait le nez, la bouche et les lunettes, plus minces qu'elle ; et comme des lunettes étaient prévues, les yeux n'étaient pas dessinés non plus. La tête a maintenant sa propre maille (`faceMesh`, js/rider-head.js) : le même champ de distance, lu dans des directions serrées aux yeux, au nez, aux lèvres et aux oreilles, jusqu'au col ; celle du corps s'arrête dessous (`inFace`). Lunettes, yeux et cheveux de la nuque et des tempes sont des mailles dessinées. Elles traversent l'allègement sans changer (`userData.keep`). Deux coureurs virtuels sur cinq roulent sans lunettes, avec la même géométrie : le sommet réduit à un point ce que le coureur ne porte pas (aucun programme ni appel de plus). Chaque coureur a ses propres traits, tirés de son identité (`faceTraits`, js/rider-shading.js) : maigreur des joues, pommettes et lèvres, longueur et largeur du nez, écart et taille des yeux, mâchoire, menton, arcades. Le sommet se déplace (`faceMove`) et sa normale suit (`faceNormal`) : un seul modèle pour tout le peloton, le même visage à toutes les distances. Sur PC, les coureurs éloignés ont la même tête et le même casque plein (les aérations, plus fines que leur maille, le déchiraient).

**Bras et coudes.** Le coude partait vers l'extérieur (6 cm hors du cintre, mains au creux) et l'avant-bras gonflait d'un coup sous un coude étroit : le bras semblait déboîté. Le coude plie maintenant vers le bas, dans le plan de l'épaule et de la main (`elbowPole`, js/rider-arm.js), comme un coureur qui se fait petit face au vent. La forme (`armForms`) suit une seule ligne : biceps 4,7 cm de rayon, coude 3,7, avant-bras 3,9 au plus gros, poignet 2,6 ; le long supinateur part du bras, au-dessus du coude, et relie les deux. Au plus près, il reste 6 cm entre le coude et le genou. L'avant-bras est fait de deux fuseaux qui commencent au coude : d'un seul tenant, il se prolongeait de 7,7 cm derrière lui, et le coude sortait de 2,5 cm derrière la ligne du bras dès que la position de départ le pliait (mains au creux du cintre, prolongateurs). Plié à n'importe quel angle, le coude reste maintenant dans cette ligne.

**Longueur des membres.** Elle est la même dans toutes les positions : bras 33,3 cm et avant-bras 25,7 cm pour un coureur de 1,80 m (31,2 et 24,2 pour une coureuse de 1,74 m), soit les proportions de Drillis et Contini (18,6 % et 14,6 % de la taille). Avant-bras posés ou en prolongateurs, le coude était fixé sur l'appui : le bras s'étirait jusqu'à 43 cm et l'avant-bras tombait à 17. Le coude est maintenant à une longueur d'avant-bras du poignet, juste derrière l'appui, et le buste s'incline pour que l'épaule soit à une longueur de bras du coude (`plan`, js/bike.js). En mouvement, les coudes restent sur les appuis et les épaules tournent autour ; une main hors de portée (le bidon) fait pencher le buste au lieu d'allonger le bras (`lean`, js/rider-anim.js). Contrôlé par tests/posture.test.js.

**Épaules et torse.** Le bras s'accrochait au thorax par un raccord de 3 cm et l'épaule restait fixe : bras levés, il semblait collé au buste, avec un angle dur à l'aisselle, et le coude se pinçait bras en croix. Le torse est maintenant en V (`vee`, `morphology`, body.js : ce que le haut du buste gagne de chaque côté), avec le grand dorsal et les omoplates : 35,4 cm de large sous les bras au lieu de 31,3, et 26,3 à la taille au lieu de 25,8 (coureur). Les omoplates restent à plat : de profil, le dos est un seul arc, sans bosse. Deux os de plus, `clavL` et `clavR`, portent l'omoplate et le deltoïde : ils tournent de la moitié du chemin du thorax au bras. Une main libre fait bouger l'épaule (`joints`) : elle monte et se rapproche du cou bras levé, recule bras levé ou écarté (au milieu de l'épaisseur du buste, au lieu de l'avant), avance bras croisé ; au guidon, elle reste en place. Pendant une célébration, le dos se redresse (`round`), et un seul bras levé ouvre le buste de son côté. Le bras va de sa direction de repos à la nouvelle par le plus court chemin, puis présente le biceps du côté où le coude plie (`armSkin`) ; l'avant-bras prend la moitié du tour de la main. Le public suit les mêmes règles. Coût : huit textels de plus par coureur dans la texture des os, à chaque image.

**Maillot tendu.** Le maillot suivait chaque creux du corps, comme une peau : 18 mm de creux sous la poitrine d'un coureur, 26 chez une coureuse, et un bourrelet rond sous le col. Un tissu élastique passe tout droit d'un relief à l'autre. Une forme tend maintenant le tissu de la poitrine au ventre, une autre du col à la poitrine, et la poitrine elle-même se fond et s'aplatit ; il reste 3 à 6 mm. La tension dépend de la tenue (`TENSION`, body.js) : entière en combinaison et en maillot aéro, un peu moindre en maillot ajusté ; le maillot ample pend un peu plus bas sous le ventre. Contrôlé par tests/realiste-coureurs.test.js.

**Base du cou.** Le cou est plus fin (11,3 cm de large pour un coureur, 10,5 pour une coureuse, au lieu de 12,3 et 11,8) et s'évase moins au col. Devant, le maillot passe du col à la pointe de l'épaule par-dessus le creux de la clavicule : le centre ne ressort plus. Bras levés, l'omoplate pivote autour de l'épaule, ce qui abaissait la peau du côté du cou : un dôme entouré de deux plis. Un os de plus de chaque côté, le trapèze (`trapL`, `trapR`, body.js), monte avec l'épaule sans pivoter et entraîne la peau peu à peu, du cou à l'épaule (`skinPart`).

**Proportions du visage.** Le visage suit les repères d'un adulte : 64 mm entre les pupilles, le bas du nez 48 mm sous les yeux, la bouche à 71, le menton à 116. Avant, le nez descendait jusqu'à la lèvre, large et percé de narines noires, sur une bouche haute ; les sourcils étaient des traits droits et les yeux des billes. Le tour de la bouche est un seul arrondi, du nez au menton ; les sourcils s'affinent vers la tempe ; les lèvres ont un contour et des commissures ; les paupières ont la couleur de la peau ; les traits propres à chaque coureur (`faceMove`) varient moins.

**Visages des coureurs du World Tour** (`js/pro-faces.js`, `faceMove` dans `js/rider-shading.js`). Un même modèle de tête se déforme selon 16 traits : maigreur, longueur, largeur et bosse du nez, écart et taille des yeux, mâchoire, menton, arcades, longueur et largeur du bas du visage, pommettes, lèvres, largeur de la bouche, hauteur des sourcils, oreilles décollées. S'y ajoutent la peau, les cheveux, l'iris, l'épaisseur des sourcils et la barbe (joues et menton, moustache, ou bouc et moustache, avec sa densité). Le coureur est reconnu à son nom ; les autres gardent un visage tiré de leur identité. Le calcul se fait dans le nuanceur de sommets et lit 4 textels de plus par coureur : la maille et le nombre de dessins ne changent pas. En animé, les mêmes traits déforment la tête à facettes.

**D'où viennent ces nombres.** Des photos libres de Wikimedia Commons (celles des articles de Wikipédia), dont seules des proportions ont été tirées : aucune photo n'est dans le dépôt. Un détecteur de repères (MediaPipe, 478 points) lit chaque photo, le visage est ramené de face et à la même taille ; le même détecteur lit la tête du jeu avec chaque trait poussé à ses deux bouts, ce qui donne l'effet de chacun, et les moindres carrés trouvent les traits qui reproduisent l'écart au visage moyen, une fois retiré l'effet du sourire. Les valeurs sont bornées en douceur (± 1,24). Cheveux, yeux, peau, barbe et oreilles ont été relevés à l'œil. Derrière des lunettes ou de profil, la mesure est moins sûre et les traits sont ramenés vers la moyenne ; cinq coureurs n'ont pas de traits mesurés (pas de photo, ou ajoutés depuis) et gardent un visage tiré de leur identité. C'est une ressemblance de proportions et de couleurs, pas un portrait. La tête de base a été recalée sur la moyenne de ces coureurs : yeux un peu plus proches, sourcils plus bas, bouche plus large, menton plus long.

**Visages des coureuses.** Même méthode, avec leurs propres photos : 160 des 177 coureuses ont leurs traits, les autres (sans photo libre, ou casquées de profil) un visage tiré de leur identité. Leurs traits sont comptés à partir du visage moyen des femmes, et l'écart entre les deux moyennes, mesuré lui aussi (`FACE_F`, `js/rider-shading.js`), s'ajoute à toute coureuse, professionnelle ou non : yeux plus grands, mâchoire, menton et nez plus fins, bas du visage plus court, sourcils plus hauts. Arcades, bosse du nez et lèvres sont réglées à l'œil. Sourcils plus fins, lèvres un peu plus colorées, pas de barbe ; la queue-de-cheval prend la couleur des cheveux.

**Tenues des équipes du World Tour** (`js/team-kits.js`, `kitJersey` dans `js/rider-shading.js`). Chaque équipe a une planche carrée de 88 cm : devant, dos, manche et cuissard, dessinés en mètres dans un canevas (aplats, dégradés, ondes, lettres), puis copiés dans une couche de texture. Le pixel d'un coureur lit la couche de son équipe à ses coordonnées de matière (`aLoc`), au niveau de détail qui correspond à sa taille à l'écran : une seule lecture, le même coût que les anciens motifs. Seules les équipes présentes sont dessinées et gardées : 1,4 Mo chacune (0,35 Mo sur téléphone, planche de 256 points au lieu de 512). Plis, coutures, poches, dossards, sueur et pluie se posent par-dessus.

Une couture ne peut pas suivre le bord du buste et du bras dans la maille : il change de triangle en triangle, en dents de scie. Le corps garde donc, à chaque sommet, la distance à l'emmanchure (`aFx.z`, une ligne à 88 mm de l'axe du bras), et le pixel coupe là où elle s'annule ; le col suit de même la distance au bord de la peau.

Couleurs et motifs visent la saison 2025, à l'œil, donc proches et non exacts : dix équipes d'après des photos libres de 2025 ou 2026 (UAE, Bora, Lidl-Trek, Alpecin, Decathlon, EF, Cofidis, Israel, Picnic, Astana), les autres d'après des photos de 2022 à 2024 ou de mémoire (INEOS, Jayco, Bahrain, Movistar surtout). Chez les femmes, treize équipes d'après des photos de 2025, Human Powered Health d'après une photo de 2024, AG Insurance-Soudal de mémoire ; Lidl-Trek, Visma, Picnic et Uno-X portent le dessin des hommes, EF aussi, avec un autre nom ; le nom de l'équipe est écrit en lettres simples et aucun logo n'est recopié. L'équipe se lit d'après le nom du coureur (`proTeam`). Un joueur garde la couleur qu'il a choisie, sauf si c'est celle de l'équipe de son coureur : il en porte alors la tenue.

**Maillots d'hier** (`js/team-kits-retro.js`, liste dans `Commun/js/engine/maillots.js`). Le joueur peut aussi porter le maillot de n'importe quelle équipe, d'aujourd'hui ou d'hier : le message de course donne son code (`kit`), qui passe avant l'équipe lue d'après le nom ; les coureurs virtuels n'en portent jamais un d'hier. Une équipe a changé de dessin au fil des ans : la planche vise le plus connu, à l'œil, donc proche et non exact. Telekom, Carrera, Z et HTC-Highroad d'après des photos libres de Wikimedia Commons ; Peugeot (damier), Brooklyn (bannière étoilée), Molteni (orange et bande foncée), Mercatone Uno (jaune et celeste), Specialized-lululemon et Cervélo (noir et blanc), Boels-Dolmans et Wiggle High5 (orange et noir), Rabo-Liv (blanc et orange), WaowDeals (vert vif), Mitchelton-Scott (noir et jaune), Trek-Segafredo (marine et bleus clairs), Bigla 2019 (noir et turquoise), Sunweb (bandes noires sur blanc), SD Worx 2021 (violet et rouge) d'après des descriptions de presse ; les autres de mémoire. Les années sont celles où le nom a couru.

**Banc d'essai sur l'appareil.** Les téléphones ne donnent pas le temps de la carte graphique. Le bouton « Mesurer la carte graphique » du menu (ou `bench=1` dans l'adresse) fige le monde, enchaîne des images comme en course et affiche la durée sans les pixels, sans rien dessiner, avec des matières unies, et le temps gagné en retirant chaque partie : ombres, passe finale, lissage des bords, végétation, coureurs, etc. (`bench`, `js/perf.js`). Le rendu logiciel des outils ne prédit pas ces temps : un gain de trois fois mesuré en émulation n'a rien changé sur l'Adreno 643.

**Coût mesuré** (`tools/audit-rendu.js --limites mobile`, qui coupe les extensions et bride les limites comme un téléphone ; 20 coureurs, parcours « marmottes »). Les budgets sont dans `tools/budgets-rendu.json`.

| | Budget téléphone | Mobile, jour | pluie | nuit | Budget portable | Portable, jour |
| --- | --- | --- | --- | --- | --- | --- |
| Appels de dessin | 250 | 193 | 160 | 162 | 500 | 283 |
| Triangles | 600 000 | 568 000 | 490 000 | 496 000 | 2 000 000 | 1 788 000 |
| Passes | 8 | 8 | 7 | 7 | 14 | 11 |
| Textures et tampons | 256 Mo | 235 Mo | 235 Mo | 236 Mo | 768 Mo | 464 Mo |
| Programmes | 80 | 80 | 80 | 80 | 120 | 79 |

Aux endroits les plus chargés du parcours « campagne », en Mobile : village 519 000 triangles, arrivée avec public 566 000. Dans la scène à contre-jour en portrait, l'audit relève 9 passes : à moins d'une image par seconde (rendu logiciel), les mises à jour espacées dans le temps tombent toutes à chaque image. Au pas de temps de 1/30 s, la même scène en demande 7 à 8, 7,3 en moyenne.

**Pas vérifié** : la cadence sur un vrai téléphone depuis cet allègement, aucun essai sur une vraie console portable. Les appels, triangles, passes et octets sont exacts ; la chauffe et la batterie ne sont pas connues. La mémoire et les programmes de shader sont proches du budget : ajouter un matériau en Mobile demande d'en retirer un.

**Niveaux de détail sans tramage.** Le moteur complet mélange deux niveaux par un motif de pixels que l'accumulation temporelle lisse. Le moteur léger n'a pas d'accumulation : le même motif scintillerait. Il change donc de niveau autrement.

- Cycliste : un seul corps à la fois, jamais deux superposés. Le corps détaillé est gardé plus longtemps tant qu'il est à l'écran (`pickLod`, riders.js).
- Arbre : les rameaux poussent ou se retirent un à un, le bois change d'un coup ; la photo de l'arbre est entière avant que le modèle ne se retire (`lodPart`, veg-material.js).
- Rocher : relais net entre deux finesses, puis rétrécissement à la limite d'affichage (veg-rocks.js).

**Route dégagée.** Arbres, rochers, foin et bosquets lointains sont placés d'après leur distance exacte au tracé. Un houppier haut (au-dessus de 4 m) peut avancer de 2,5 m au plus sur la chaussée, les autres s'arrêtent au bord (`roadFit`, vegetation.js). Quand une tuile fine arrive ou s'en va, les arbres et les rochers de la tuile moyenne sont reposés sur le sol affiché (`_reseat`).

## Style « animé »

Une option de rendu (menu ⚙️, ou `style=anime` dans l'adresse) qui garde le parcours, le relief, les coureurs, leurs poses, les caméras, la météo et toutes les optimisations du moteur léger, et remplace la lumière physique par une palette. Le style est lu au chargement (`js/style.js`) et les shaders sont écrits pour lui seul : en réaliste, aucun shader ni maillage ne change (vérifié : mêmes sources, au caractère près). Il passe toujours par le moteur léger ; en Moyenne, Haute et Ultra, avec plus de pixels, un MSAA ×4 et des distances plus longues (`settings`, `js/quality.js`).

- **Palette** (`paletteFor`, `js/anime.js`) : cinq hauteurs de soleil, de la nuit au plein jour, et quatre ciels fermés (couvert, pluie, orage, neige), mélangés en continu d'après l'heure et le temps du moment. Lumière, ambiance, brume, lueur, ciel, quatre tons de nuage. Elle est donnée en couleurs d'écran et divisée par l'exposition : les phares, les feux et les fenêtres gardent leur lumière physique.
- **Éclairage** : ambiance froide, plus un soleil chaud coupé net entre l'ombre et la lumière ; un éclat franc sur les objets. La brume est calculée aux sommets, prend la couleur du ciel et reste dans les vallées.
- **Contour lumineux** (`anRim`, `js/anime.js`) : un trait de 2 cm au bord de la silhouette, du côté du soleil, fort quand le soleil est derrière le sujet et absent quand il est dans le dos de la caméra ; un tiers de sa force à l'ombre. Sa couleur suit l'heure et le temps (`rim` dans la palette : doré quand le soleil est bas, presque blanc en plein jour, bleu sous la lune, presque rien sous un ciel fermé). Plein sur les coureurs, 0,55 sur les vélos, 0,3 sur le public et les animaux, 0,12 sur le décor. La largeur vient de la normale lisse et de sa variation sur un pixel : aucune passe ni lecture de texture en plus.
- **Sol et route** : aucune texture de matière. Des plaques de deux ou trois tons découpées dans la carte des bruits ; lignes blanches au pinceau (bord ondulé, poils secs), pavés d'un ton par pierre, bombés par la lumière. Sous la pluie, la route renvoie le ciel de l'horizon en longues nappes, avec des ronds de gouttes. L'eau a deux tons, un reflet du ciel et les traits clairs du vent.
- **Végétation** : trois tons par feuillage, un écart par rameau ; les verts se rapprochent, les fleurs, l'automne et la neige gardent leur couleur.
- **Arbres** (`PAINTED`, `js/vegetation.js`) : modèles détaillés plus loin qu'en réaliste (66 m en Mobile, 110 en Portable, 160 sur PC, 210 en Ultra), puis des images de 128 à 192 pixels par arbre, dont le contour est redécoupé en pointes quand on les agrandit (`js/impostor.js`). Sur téléphone, la distance des modèles se raccourcit en douceur quand les arbres visibles dépassent 95 000 triangles (`reach`). La mémoire vient des textures de sol et de route, moitié moins grandes : ce style n'en montre pas le grain.
- **Ciel** (`js/anime-sky.js`) : 46 cumulus de 38 boules, ou des nappes trouées à l'horizon, peints dans un panorama qui ne contient que des tons ; le dôme les colore, si bien que l'aube ou l'orage ne demandent pas de le refaire. Le dôme ne prend que la rotation de la caméra (sa position a une image de retard : elle ferait sauter le ciel). Il est repeint par tranches, une par image, quand le temps change ou que le soleil a tourné, puis fondu en 14 s. Les nuages volumétriques, la carte d'environnement et la mesure de l'image ne sont plus calculés (l'ombre des nuages au sol, si : des taches à bord net, lues dans la carte du temps, sans le volume de bruit).
- **Coureurs à facettes** (`js/rider-facets.js`) : le corps est simplifié par fusion d'arêtes (quadriques) à moins de 4 500 triangles, un ton par facette ; bords ouverts et limites entre peau et tenue conservés, devant du visage dessiné sur sa propre grille.
- **Paliers du PC** (`tier(…, PAINTED)`, `js/quality.js`) : Moyenne garde les réglages de Portable, avec plus de pixels et des arbres plus loin ; Haute et Ultra ont les leurs, système par système.

| | Moyenne | Haute | Ultra |
|---|---|---|---|
| Herbe | comme Portable | 100 m, brins larges et peu nombreux | 135 m |
| Voisins détaillés | comme Portable | 8 | 14 |
| Ombres : carte, cascades | comme Portable | 2048, 3 | 2560, 4 |
| Lampes, au plus | comme Portable | 96 | 200 |
| Particules, au plus | comme Portable | 2 048 | 3 072 |
| Gouttes ou flocons, au plus (Mobile : 2 200) | 4 200 | 5 000 | 6 500 |
| Traits d'écume au bord de l'eau | non | oui | oui |
| Relief des pavés (parallaxe) | non, arrondi par la lumière | moins de 8 m | moins de 12 m |

- **Pavés bombés** (`paveTop`, `js/anime.js`) : la forme d'une pierre vient d'une formule, sans texture. À toutes les qualités, trois tons par pierre (côté du soleil, dessus, côté opposé), plus marqués quand le soleil est bas, discrets à l'ombre. **Visibles jusqu'à 160 m** (`PAVE_VIEW`, contraste entier jusqu'à 56 m), à toutes les qualités : dès qu'une pierre passerait sous la taille d'un pixel, le dessin en regroupe deux, quatre, huit…, en long et en large séparément, avec un fondu d'un groupement à l'autre. La pierre garde donc quelques pixels à l'écran, sans scintiller. Avant, le dessin s'effaçait à une dizaine de mètres de la caméra. En Haute (9 pas, 8 m) et en Ultra (12 pas, 12 m), une parallaxe calculée dans la même formule : les pierres cachent les joints et leur font de l'ombre.
- **Traits de vitesse** (`fastLines`, `js/anime.js` ; `speedLines`, `js/feel-core.js`) : au sprint, ou en descente à partir de 50 km/h, à plein vers 80 ; sur les bords de l'image seulement, caméras poursuite et vue du coureur. Coupés dans le casque, sans « Secousses et vibrations » ou si l'appareil demande moins de mouvement.
- **Ombre de contact peinte** (`js/contact.js`) : elle vaut pour tout le moteur léger (animé, téléphone, console portable, vélodrome), le moteur complet calcule la sienne. Le sol s'assombrit lui-même : ni passe, ni programme, ni appel de dessin en plus. Sous les pneus, la route reçoit la place des coureurs les plus proches (4 sur téléphone, 6 en Portable, 10 en Haute, 12 en Ultra) et en tire une tache compacte sous chaque pneu (une quinzaine de centimètres de part et d'autre de l'appui) ; une seule sous la roue arrière pendant une roue arrière, aucune après une chute. Au pied des arbres, des buissons, des rochers, des maisons et des murets, une carte vue de dessus (30 cm par case, 58 à 96 m de côté, 37 à 102 Ko), redessinée par le processeur tous les 6 m, est lue une fois par le terrain et les trottoirs. En animé, un ton violet au bord presque net ; en réaliste, une ombre neutre et fondue.
- **Rayons de lumière peints** (`js/post/peint.js`, Haute et Ultra) : un éventail de coups de pinceau part du soleil. Chaque pinceau garde un seul angle et compte le ciel qu'il croise en marchant vers le soleil (11 pas en Haute, 16 en Ultra) ; les trouées entre les arbres et les crêtes deviennent des traits francs. Pleins à l'aube et le soir, ils demandent de jour un écran percé, comme un sous-bois. Aucun la nuit, sous les nuages ou soleil dans le dos. Une passe au quart de la taille, seulement quand ils se voient.
- **Flou du fond aux plans télé** (`js/post/peint.js`, Haute et Ultra) : même caméra physique que le moteur complet (`js/post/photo.js`), un peu forcée. Tout le groupe suivi reste net (des trois quarts aux cinq quarts de la mise au point), le fond et ce qui passe tout près de l'objectif fondent. Un objet net ne bave pas sur le fond. Une passe à demi-taille (28 lectures en Haute, 44 en Ultra), jamais en poursuite ni en vue cycliste. La profondeur n'est résolue que pour les images qui portent l'un des deux effets ; ni l'un ni l'autre en Mobile, en Portable et dans le casque.
- **Pluie, neige, particules** : moins de gouttes, plus longues et tracées ; flocons plus gros ; bouffées en deux tons à bord net.

**Mesuré** (rendu logiciel, `tools/audit-rendu.js --style anime`) : dans les budgets du téléphone. Scintillement en mouvement (dérivée seconde de la luminance, 560 × 260, caméras poursuite et moto TV, à 100 % et 70 % de résolution) : 16 à 29 % de moins qu'en réaliste. Sur un vrai téléphone (Adreno 643, 1425 × 646) : 22,2 ms par image, avant les arbres plus détaillés et les animaux ; pas remesuré depuis.

## Animaux et public

Dans les deux styles et à tous les paliers.

- **Troupeaux** (`js/fauna-rules.js`, `js/fauna.js`) : vaches, moutons, chèvres, chevaux. Une place est essayée de chaque côté de la route tous les 120 m, près de la route et plus loin, d'après la graine du monde : tous les joueurs d'une course voient les mêmes troupeaux. Il faut un pré, un alpage ou un champ nu, une pente que l'espèce accepte, et que le relief ne le cache pas depuis la route (les arbres ne sont pas comptés). L'espèce dépend de l'altitude, de la région et de la pente. Quatre fois moins de troupeaux dans la neige.
- **Gestes** : une bête broute, marche, regarde passer la course ou reste couchée ; un cheval sur deux environ galope quelques secondes avec les coureurs. Ces gestes sont tirés au hasard : ils diffèrent d'un joueur à l'autre.
- **Animaux sauvages et basse-cour** (`planWild`, `js/fauna-wild.js`) : poules, canards et oies près des villages et de l'eau (des canards nagent aussi sur les lacs) ; cerfs, biches, sangliers, renards, loups, ours et pandas en lisière ; bouquetins dans la pente ; kangourous dans les prés. Cerfs, biches, renards, sangliers et bouquetins s'écartent à l'approche de la course ; loups et kangourous courent un moment avec elle. Personne n'est placé en plein bois, où les branches cachent tout, ni dans un bâtiment.
- **Créatures** : une tous les 2 km environ, chacune à son tour, la même pour tous. Tyrannosaure (chaque pas fait trembler la caméra selon la distance, lève de la poussière et résonne) et diplodocus vivent à une cinquantaine de mètres de la route au moins, sur un territoire de 38 m de rayon, sans rien savoir de la course ; licornes, et un dragon de 21 m d'envergure qui vole à 90 m devant la course et crache le feu 3 s sur 9. Les secousses suivent le réglage « Secousses et vibrations » et la préférence système « moins d'animations ». Réglage « Créatures fantastiques » pour les masquer.
- **Flamme** : 18 ou 34 bouffées opaques dans le même maillage et le même matériau que les bêtes (partie 5 du vertex shader), donc aucun programme de plus.
- **Écureuils** : toutes les 14 à 36 s, un écureuil traverse l'herbe et grimpe à un tronc nu proche de la route, en spirale et par à-coups. Pas dans une forêt de sapins, dont les branches cachent le tronc.
- **Oiseaux** : rapaces en cercles et bande de choucas au-dessus de la route, 190 m devant ; toutes les 20 à 50 s, des passereaux ou un faucon volent une douzaine de secondes à côté du joueur. Ni la nuit, ni sous la pluie, l'orage ou la neige qui tombe ; les écureuils non plus.
- **Corps** (`js/fauna-shapes.js`) : anneaux enfilés sur le dos, le cou et les pattes, deux finesses par espèce. Un matériau et un matériau d'ombre pour tous ; pattes, cou, queue et ailes sont articulés dans le vertex shader ; un lot instancié par espèce et par finesse. En réaliste Mobile, les bêtes n'ont pas d'ombre portée (budget de programmes).
- **Son** : les sonnailles viennent des troupeaux visibles.
- **Public** (`js/roadside-crowd.js`) : trois à cinq rangs derrière les barrières, une haie dense aux sommets, et des groupes de deux à une trentaine de personnes des deux côtés, tout le long du parcours, plus nombreux dans les virages, les montées, près des villages et de la ligne. Environ 9 000 à 10 000 personnes sur une étape (1 800 avant). Quatre finesses de corps, jusqu'à 210 triangles au loin, et une limite de corps à la fois : au-delà, les plus lointains s'éclaircissent. En Mobile, sur la montée la plus chargée mesurée : 0,66 million de triangles, 0,59 avant. Réglage détaillé « Public » (`foule`) : de personne au maximum ; le bruit de la foule suit le nombre de gens présents.

**Mesuré** (rendu logiciel) : aux abords des créatures, 2 à 11 appels et au plus 17 000 triangles de plus que sans aucun animal, moins de 0,6 ms de calcul. Avant leur ajout : animaux et oiseaux, 0,1 ms de calcul et 5 000 à 28 000 triangles par image en Mobile. Scènes de l'audit (Mobile et Portable) dans les budgets. Aux endroits les plus chargés du parcours « campagne », la limite de 600 000 triangles du Mobile est dépassée : sprint avec public 687 000 (661 000 avant ces ajouts), derniers 600 m 620 000 (591 000). Le temps d'image sur un vrai téléphone reste à mesurer.
