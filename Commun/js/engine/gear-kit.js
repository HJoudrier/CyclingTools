/* author : Hugo Joudrier-Faure */
/* Wattlas — le matériel d'une partie : les parties qu'on peut changer (tenue, vélo), les articles du catalogue qui y vont, et leur montage dans des
 * réglages { rider, bike, shop }. Partagé par l'écran de jeu (Jouer/jouer.js, choix « Tenue et vélo ») et la page de réglages (jeu/gear-edit.js).
 * `items` garde les choix : catégorie du catalogue (ou 'position') → article. Module sans DOM (tests/gear-kit.test.js). */
(function (PYR) {
  'use strict';

  const Cat = PYR.catalog, Ph = PYR.physics;

  /** `cats` : catégories du catalogue qui mènent à la partie (la tenue : maillot et cuissard, puis combinaisons) ; `of` : sa rubrique sur l'écran de jeu. */
  const PARTS = [
    { id: 'frame', label: trad('Cadre'), cats: ['frame'], of: 'velo' },
    { id: 'wheels', label: trad('Roues'), cats: ['wheels'], of: 'velo' },
    { id: 'tires', label: trad('Pneus'), cats: ['tires'], of: 'velo' },
    { id: 'position', label: 'Position', position: true, of: 'tenue' },
    { id: 'helmet', label: trad('Casque'), cats: ['helmet'], of: 'tenue' },
    { id: 'glasses', label: trad('Lunettes'), cats: ['glasses'], of: 'tenue' },
    { id: 'clothing', label: trad('Tenue'), cats: ['kit', 'suit'], of: 'tenue' },
    { id: 'socks', label: trad('Chaussettes'), cats: ['socks'], of: 'tenue' },
    { id: 'shoes', label: trad('Chaussures'), cats: ['shoes'], of: 'tenue' },
  ];
  const BIKE_CATS = ['frame', 'wheels', 'tires', 'drivetrain'];

  /** Couleurs du maillot (et du casque) et du cadre. La première est celle d'origine. */
  const JERSEYS = [['#eb6834', 'Orange'], ['#d62839', trad('Rouge')], ['#f2c230', trad('Jaune')], ['#2f9e58', trad('Vert')], ['#1d9ab0', 'Turquoise'], ['#2563c9', trad('Bleu')], ['#1c2a57', trad('Bleu nuit')], ['#7a3fb0', trad('Violet')], ['#e25a9c', trad('Rose')], ['#e9e9e6', trad('Blanc')], ['#26282d', trad('Noir')]];
  const PAINTS = [['#22252b', trad('Noir')], ['#e9e9e6', trad('Blanc')], ['#d62839', trad('Rouge')], ['#eb6834', 'Orange'], ['#f2c230', trad('Jaune')], ['#2f9e58', trad('Vert')], ['#1d9ab0', 'Turquoise'], ['#2563c9', trad('Bleu')], ['#7a3fb0', trad('Violet')], ['#e25a9c', trad('Rose')], ['#8b9098', trad('Gris')]];

  /** Le matériel d'un cycliste sans tenue ni vélo enregistrés : celui de départ des applications (core/store.js, defaults). */
  const base = () => ({
    rider: { position: 'hoods_bent', helmet: 'road', clothing: 'fitted', glasses: 'sport', socks: 'classic', shave: 'none' },
    bike: { weight: 8.5, load: 1.5, frame: 'road', wheels: 'low', tire: 'road', crrCustom: 0.004, drivetrain: 'clean', effCustom: 97, wheelMass: 2.2, spinMaxKmh: 65, shoes: 'road' },
    shop: {},
  });

  const shop = (st) => (st.shop && typeof st.shop === 'object' ? st.shop : (st.shop = {}));

  /** Article monté dans une catégorie : celui choisi (s'il correspond encore aux réglages) ou le seul qui corresponde. */
  function mounted(st, cat) {
    const id = shop(st)[cat];
    if (id && Cat.isMounted(cat, id, st.rider, st.bike)) return id;
    const match = Cat.ITEMS[cat].filter((it) => Cat.isMounted(cat, it.id, st.rider, st.bike));
    return match.length === 1 || (match.length && !id) ? match[0].id : null;
  }

  /** Articles proposés pour une partie, dans l'ordre : [{cat, id, name, desc, mass}]. */
  function options(part) {
    if (part.position) return Ph.POSITIONS.map((p) => ({ cat: 'position', id: p.id, name: p.label, desc: trad`Aérodynamisme : ×${String(p.factor).replace('.', ',')} (plus c'est bas, plus c'est rapide).` }));
    const out = [];
    for (const cat of part.cats) for (const it of Cat.ITEMS[cat]) out.push({ cat, id: it.id, name: it.name, desc: it.desc || '', mass: it.mass });
    return out;
  }
  const isOn = (st, o) => (o.cat === 'position' ? st.rider.position === o.id : mounted(st, o.cat) === o.id);

  /** Monte un article (comme l'achat du magasin) : réglages du vélo et du cycliste, masse des roues et pneus comprise. */
  function equip(st, o) {
    if (o.cat === 'position') { st.rider.position = o.id; return; }
    const sel = shop(st), p = Cat.patchFor(o.cat, o.id, st.rider, st.bike, sel);
    Object.assign(st.rider, p.rider);
    Object.assign(st.bike, p.bike);
    sel[o.cat] = o.id;
    for (const c of Cat.CATEGORIES) if (Cat.rivals(o.cat, c.id)) delete sel[c.id];     // une combinaison remplace le maillot et le cuissard
  }

  /** Les choix `items`, l'article o en plus : une combinaison vide la place du maillot, et inversement. */
  function withItem(items, o) {
    const n = Object.assign({}, items, { [o.cat]: o.id });
    if (o.cat !== 'position') for (const c of Cat.CATEGORIES) if (Cat.rivals(o.cat, c.id)) delete n[c.id];
    return n;
  }

  /** Remonte tous les choix gardés ; un article qui n'existe plus est oublié. */
  function apply(st, items) {
    for (const cat of Object.keys(items)) {
      const o = cat === 'position' ? options(PARTS[3]).find((x) => x.id === items[cat]) : Cat.ITEMS[cat] && Cat.get(cat, items[cat]) ? { cat, id: items[cat] } : null;
      if (o) equip(st, o); else delete items[cat];
    }
    return st;
  }

  /** Les choix sans ceux du vélo ('bike') ou de la tenue ('outfit'). */
  const without = (items, kind) => Object.fromEntries(Object.entries(items).filter(([cat]) => (kind === 'bike') !== BIKE_CATS.includes(cat)));

  PYR.gearKit = { PARTS, BIKE_CATS, JERSEYS, PAINTS, base, mounted, options, isOn, equip, withItem, apply, without };
})(globalThis.PYR = globalThis.PYR || {});
