/* author : Hugo Joudrier-Faure */
/* Wattlas — les réglages graphiques détaillés du monde 3D : ce qui se règle, les choix, et la valeur de chaque qualité, qui sert de préréglage. Un seul catalogue
 * pour les menus (reglages.js) et pour le monde 3D (VirtualRide3DRealiste/monde/js/quality.js, qui applique). Sans DOM.
 *   - une valeur est un nombre : une mesure (pixels, mètres, images par seconde), ou le rang d'une qualité (0 Mobile … 4 Ultra) dont le système prend les réglages ;
 *   - on n'enregistre que ce qui s'écarte du préréglage : { on (en service), own: { identifiant: valeur } } sous la clé KEY. */
(function (PYR) {
  'use strict';

  const KEY = 'pyr.realiste.details', RANKS = ['mobile', 'portable', 'moyenne', 'haute', 'ultra'];
  const LEVELS = [[0, 'Minimum'], [1, trad('Basse')], [2, trad('Moyenne')], [3, trad('Haute')], [4, 'Ultra']], SAME = [0, 1, 2, 3, 4], LOW = [0, 1, 1, 1, 1];
  const unit = (l, f) => l.map((n) => [n, f(n)]), px = (...l) => unit(l, (n) => `${n} px`), times = (...l) => unit(l, (n) => `×${n}`), YES = [[0, trad('Non')], [1, trad('Oui')]];

  const GROUPS = [['image', 'Image'], ['textures', 'Textures'], ['distances', trad('Distances d’affichage')], ['densite', trad('Modèles et densité')], ['ombres', trad('Ombres')], ['lumiere', trad('Lumière, ciel et eau')], ['effets', trad('Effets avancés')]];
  const COST = { m: trad('mémoire'), g: trad('carte graphique'), p: trad('processeur') };

  /** g : groupe ; cost : ce que la ligne demande surtout ; list : ses choix ([valeur, nom]) ; at : sa valeur pour chaque qualité ; peint : la même avec le moteur peint (style animé,
   *  ou vélodrome), s'il diffère ; listPeint ; route : sans objet au vélodrome ; need : 'leger' ou 'complet' (moteur), 'haute' (moteur complet, à partir de Haute). */
  const ITEMS = [
    { id: 'resolution', g: 'image', cost: 'gm', name: trad('Résolution de l’image'), say: trad('Jamais plus fine que ton écran.'), list: [[0, trad('Selon la qualité')], [720, '720p'], [900, '900p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']], at: [0, 0, 0, 0, 0] },
    { id: 'lissage', g: 'image', cost: 'gm', name: trad('Lissage des contours'), say: '', list: times(2, 4, 8), at: [2, 2, 2, 2, 2], peint: [2, 2, 4, 4, 4], need: 'leger' },
    { id: 'cadence', g: 'image', cost: 'g', name: trad('Images par seconde visées'), say: trad('Avec la résolution adaptative, l’image perd un peu de finesse pour les tenir.'), list: unit([30, 45, 60, 120], String), at: [45, 60, 60, 60, 60] },

    { id: 'sol', g: 'textures', cost: 'm', name: trad('Sol et route'), say: '', list: px(512, 1024), at: [512, 1024, 1024, 1024, 1024], route: true },
    { id: 'facades', g: 'textures', cost: 'm', name: trad('Bâtiments'), say: '', list: px(256, 512, 1024), at: [256, 512, 512, 1024, 1024], peint: [256, 512, 512, 512, 512], route: true },
    { id: 'feuillages', g: 'textures', cost: 'm', name: trad('Arbres et plantes'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'maillots', g: 'textures', cost: 'm', name: trad('Maillots'), say: '', list: px(256, 512), at: [256, 512, 512, 512, 512] },
    { id: 'biais', g: 'textures', cost: 'g', name: trad('Netteté au loin'), say: trad('Pour la route et les murs vus de biais.'), list: times(1, 2, 4, 8), at: [2, 8, 8, 8, 8] },

    { id: 'proches', g: 'distances', cost: 'gp', name: trad('Détails proches'), say: trad('Jusqu’où les arbres, les coureurs et le public ont leur modèle complet.'), list: LEVELS, at: SAME },
    { id: 'moyens', g: 'distances', cost: 'gp', name: trad('Détails moyens'), say: trad('Jusqu’où ils gardent un modèle simplifié.'), list: LEVELS, at: SAME },
    { id: 'lointains', g: 'distances', cost: 'g', name: trad('Détails lointains'), say: trad('Jusqu’où les arbres restent en volume, avant de n’être qu’une image.'), list: LEVELS, at: SAME, route: true },
    { id: 'relief', g: 'distances', cost: 'mp', name: 'Relief', say: trad('La finesse du terrain autour de la route, et jusqu’à l’horizon.'), list: LEVELS, at: SAME, route: true },
    { id: 'herbe', g: 'distances', cost: 'g', name: trad('Herbe'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'batiments', g: 'distances', cost: 'gp', name: trad('Bâtiments et mobilier'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'public', g: 'distances', cost: 'gp', name: trad('Public'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'animaux', g: 'distances', cost: 'gp', name: trad('Animaux'), say: '', list: LEVELS, at: SAME, peint: LOW, route: true },

    { id: 'coureurs', g: 'densite', cost: 'gm', name: trad('Modèles des coureurs'), say: '', list: LEVELS.slice(2), lite: [[0, trad('Simples')], [1, trad('Détaillés')]], at: SAME, peint: LOW },
    { id: 'foule', g: 'densite', cost: 'gp', name: trad('Public'), say: trad('Combien de monde au bord de la route, et donc combien de bruit. « Maximum » : l’appareil n’éclaircit plus la foule au loin.'), list: [[0, trad('Personne')], [25, trad('Clairsemé')], [50, trad('Moyen')], [100, trad('Foule')], [200, trad('Maximum')]], at: [100, 100, 100, 100, 100], route: true },
    { id: 'herbeDense', g: 'densite', cost: 'g', name: trad('Herbe'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'arbres', g: 'densite', cost: 'gm', name: trad('Arbres et buissons'), say: '', list: LEVELS, at: SAME, peint: LOW, route: true },
    { id: 'plantes', g: 'densite', cost: 'gp', name: trad('Plantes, cailloux et bois mort'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'pluie', g: 'densite', cost: 'g', name: trad('Pluie, neige et poussières de l’air'), say: '', list: LEVELS, at: SAME, route: true },
    { id: 'projections', g: 'densite', cost: 'gp', name: trad('Poussière et eau soulevées par les roues'), say: '', list: LEVELS, at: SAME, route: true },

    { id: 'ombreFine', g: 'ombres', cost: 'mg', name: trad('Finesse'), say: '', list: [[1024, trad('Basse')], [1536, trad('Moyenne')], [2048, trad('Haute')], [2560, 'Ultra']], at: [1024, 1536, 1536, 2048, 2048], peint: [1024, 1536, 1536, 2048, 2560] },
    { id: 'ombreLoin', g: 'ombres', cost: 'gp', name: 'Distance', say: '', list: unit([90, 200, 260, 320, 450, 800, 1300], (n) => `${n} m`), at: [90, 200, 450, 800, 1300], peint: [90, 200, 200, 260, 320] },
    { id: 'ombreDouce', g: 'ombres', cost: 'g', name: trad('Douceur des bords'), say: '', list: [[4, trad('Nets')], [6, trad('Normaux')], [16, trad('Doux')], [22, trad('Très doux')]], at: [4, 6, 6, 16, 22], peint: [4, 6, 6, 4, 4] },

    { id: 'lampes', g: 'lumiere', cost: 'gp', name: trad('Lampes et phares'), say: trad('Combien s’allument ensemble, la nuit et au vélodrome.'), list: LEVELS, at: SAME },
    { id: 'nuages', g: 'lumiere', cost: 'gm', name: trad('Ciel et nuages'), say: '', list: LEVELS, listPeint: [[0, trad('Basse')], [3, trad('Haute')]], at: SAME, peint: [0, 0, 3, 3, 3], route: true },
    { id: 'eau', g: 'lumiere', cost: 'g', name: trad('Eau'), say: trad('Vagues, rives et rochers.'), list: LEVELS, at: SAME, route: true },

    { id: 'ecran', g: 'effets', cost: 'gm', name: trad('Ombres de contact, lumière indirecte et reflets'), say: trad('Un même calcul les donne tous les trois.'), list: [[0, trad('Aucun')], [1, trad('Ombres de contact seules')], [2, trad('Les trois')], [3, trad('Les trois, plus fins')]], at: [0, 0, 1, 2, 3], need: 'complet' },
    { id: 'flouVitesse', g: 'effets', cost: 'g', name: trad('Flou de mouvement'), say: '', list: YES, at: [0, 0, 0, 1, 1], need: 'haute' },
    { id: 'flouFond', g: 'effets', cost: 'g', name: trad('Flou de l’arrière-plan'), say: '', list: YES, at: [0, 0, 0, 1, 1], need: 'haute' },
  ];
  const BY = Object.fromEntries(ITEMS.map((it) => [it.id, it]));

  /* ---------- la qualité conseillée ---------- */

  /** Puces graphiques des consoles portables (Steam Deck, ROG Ally, Legion Go…). */
  const HANDHELD = /van ?gogh|sephiroth|custom gpu (0405|0932)|radeon\s*(\(tm\))?\s*(740m|760m|780m|880m|890m)|ryzen z[12]/i;
  /** Navigateurs des casques autonomes (Meta Quest, Pico…) : la puce d'un téléphone, et deux images à dessiner. */
  const HEADSET = /OculusBrowser|\bQuest\b|PicoBrowser|\bVR\b/i;
  /** Navigateur d'une console de salon : la machine est puissante, mais une application n'y a qu'environ 1 Go de mémoire, quelques cœurs partagés et
   *  une part de la carte graphique (Microsoft, « System resources for UWP apps and games on Xbox »). La qualité Haute en demande davantage : le
   *  monde mettait très longtemps à se construire, puis la vue s'arrêtait. */
  const CONSOLE = /\bXbox\b|PlayStation/i;

  /** Qualité conseillée. d : { ua (navigateur), touch (points de contact), gpu (nom de la carte graphique, s'il est donné) }. */
  function autoQuality(d = {}) {
    const ua = d.ua || '', touch = d.touch || 0;
    if (HEADSET.test(ua) || CONSOLE.test(ua)) return 'mobile';
    if (/iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua)) || /Windows Phone|Nintendo/.test(ua)) return 'mobile';
    // un iPad se présente comme un Mac, mais aucun Mac n'a d'écran tactile
    if (/iPad|Android/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'portable';
    if (touch > 1 && HANDHELD.test(d.gpu || '')) return 'portable';
    return 'haute';
  }

  /* ---------- le catalogue pour une partie ---------- */

  /** o : { quality (le préréglage), style ('anime' ou non), piste (vélodrome), vr (au casque) } → ce qui décide des choix : rang, moteur léger ou complet, peint ou non. */
  function context(o) {
    const peint = o.style === 'anime' || !!o.piste;
    let rank = Math.max(0, RANKS.indexOf(o.quality));
    if (o.vr && !peint && rank > 1) rank = 1;      // au casque, le moteur léger (headsetQuality, quality.js)
    return { rank, peint, piste: !!o.piste, lite: peint || rank < 2 };
  }
  const shown = (it, c) => !(it.route && c.piste);
  /** Ce qui manque au moteur pour cette ligne : '' (rien), 'leger', 'complet' ou 'haute'. */
  const lacks = (it, c) => (!it.need || (it.need === 'leger' ? c.lite : !c.lite && (it.need !== 'haute' || c.rank > 2)) ? '' : it.need);
  const choices = (it, c) => (c.peint && it.listPeint) || (c.lite && it.lite) || it.list;
  const preset = (it, c) => ((c.peint && it.peint) || it.at)[c.rank];

  /** Les réglages qui comptent vraiment : connus, possibles avec ce moteur, et différents du préréglage ; null s'il n'y en a pas. */
  function clean(own, c) {
    const out = {};
    for (const id of Object.keys(own || {})) {
      const it = Object.hasOwn(BY, id) ? BY[id] : null, v = own[id];
      if (it && shown(it, c) && !lacks(it, c) && v !== preset(it, c) && choices(it, c).some(([x]) => x === v)) out[id] = v;
    }
    return Object.keys(out).length ? out : null;
  }

  /** Ce qui est enregistré : { on, own }. */
  function read(raw) {
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { /* illisible : rien */ }
    const own = o && typeof o.own === 'object' && o.own && !Array.isArray(o.own) ? o.own : {};
    return { on: !!(o && o.on === true && Object.keys(own).length), own };
  }

  PYR.graphismes = { KEY, RANKS, GROUPS, COST, ITEMS, autoQuality, context, shown, lacks, choices, preset, clean, read };
})(globalThis.PYR = globalThis.PYR || {});
