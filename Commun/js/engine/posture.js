/* author : Hugo Joudrier-Faure */
/* PaceYourRide — position en course : comment le coureur se tient sur son vélo, seconde après seconde, d'après son effort, sa vitesse, la pente
 * et l'abri. Sans DOM ni temps réel (testé dans Node).
 *
 *   relax   buste relevé (mains en haut du cintre, ou sur les cocottes bras tendus) : on roule tranquille, à l'abri du peloton ;
 *   hoods   mains sur les cocottes, position de base ;
 *   aero    mains sur les cocottes, bras fléchis à 90°, dos bas : ça roule vite et ça va durer (effort solitaire, échappée, relais) ;
 *   drops   mains en bas du cintre : descente, ou très grande vitesse avec beaucoup de puissance ;
 *   tuck    recroquevillé, sans pédaler, dans une descente rapide ;
 *   stand   en danseuse, dans une côte raide à bloc ;
 *   sprint  hors selle, ramassé : mains en bas, dos à plat, poitrine et tête juste au-dessus du cintre.
 *
 * L'aérodynamisme suit : la position choisie dans la tenue vaut pour « bras fléchis » (facteur 1) ; se relever freine un peu plus, se coucher un
 * peu moins. Les écarts sont volontairement modestes (un tiers à la moitié de ceux d'une soufflerie) : un petit avantage, pas une autre course.
 */
(function (PYR) {
  'use strict';

  /** Facteur de CdA (vélo compris) de chaque position ; le même pour le joueur et les coureurs virtuels. */
  const CDA = { relax: 1.05, hoods: 1.02, aero: 1, drops: 0.95, tuck: 0.92, stand: 1.05, sprint: 0.95 };
  const IDS = Object.keys(CDA);
  /** Secondes pendant lesquelles une position doit rester la bonne avant qu'on la prenne : on ne se couche ni ne se relève à la moindre hésitation. */
  const WAIT = { relax: 7, hoods: 3, aero: 5, drops: 1, tuck: 1, stand: 1, sprint: 0 };
  const TAU = 6;            // s : lissage de l'effort
  const FAST = 8.9;         // m/s (32 km/h) : au-dessous, se coucher ne sert presque à rien
  const CALM = 6.9;         // m/s (25 km/h) : seul au vent, on ne se relève qu'à petite allure
  const SLACK = 0.92;       // une position prise se garde jusqu'à 8 % sous le seuil qui l'a fait prendre

  /** Hachage d'un identifiant (0 à 1) : chacun réagit à son heure, un peloton ne se relève pas comme un seul homme. */
  function seedOf(id) {
    let h = 2166136261;
    for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }

  /** État neuf d'un coureur ; id : pour son temps de réaction. */
  const create = (id) => ({ id: 'hoods', rel: NaN, want: 'hoods', since: 0, lag: 3 * seedOf(id) });

  /**
   * Position qui convient à cet instant. x : { P (W), cp (puissance critique du jour, W), v (m/s), grade, dr (abri, 0 à 1), sprint (il sprinte) } ;
   * rel : effort lissé (part de la puissance critique) ; cur : position actuelle.
   */
  function choose(x, rel, cur) {
    const v = x.v, g = x.grade || 0, dr = x.dr || 0, now = x.P / x.cp;
    const at = (id, seuil) => (cur === id ? seuil * SLACK : seuil);
    if (v > at('sprint', 7) && ((now > at('sprint', 1.9) && x.P > at('sprint', 480)) || (x.sprint && now > at('sprint', 1.4)))) return 'sprint';
    // descente : mains en bas ; sans pédaler à grande vitesse, on se recroqueville
    if (g < -0.02 && v > at('tuck', 13.5) && now < 0.15) return 'tuck';
    if (g < -at('drops', 0.025) && v > at('drops', 11)) return 'drops';
    if (g > at('stand', 0.06) && v < 8.5 && now > at('stand', 0.95)) return 'stand';
    // très vite, très fort
    if (v > at('drops', 12.5) && rel > at('drops', 1.12)) return 'drops';
    // vite et longtemps : au vent dès l'allure de fond, dans les roues seulement si ça roule fort
    if (v > at('aero', FAST) && rel > at('aero', dr < 0.12 ? 0.62 : 0.85)) return 'aero';
    // tranquille : dans les roues, ou à petite allure
    if (rel < (cur === 'relax' ? 0.68 : 0.6) && (dr > 0.1 || v < CALM) && g > -0.02) return 'relax';
    return 'hoods';
  }

  /** Avance l'état de dt secondes ; renvoie la position tenue. */
  function step(p, x, dt) {
    const cp = x.cp > 0 ? x.cp : 250, P = x.P > 0 ? x.P : 0, now = P / cp;
    p.rel = Number.isFinite(p.rel) ? p.rel + (now - p.rel) * (1 - Math.exp(-dt / TAU)) : now;
    const id = choose({ P, cp, v: x.v > 0 ? x.v : 0, grade: x.grade, dr: x.dr, sprint: x.sprint }, p.rel, p.id);
    if (id === p.id) { p.want = id; p.since = 0; return p.id; }
    if (id !== p.want) { p.want = id; p.since = 0; }
    p.since += dt;
    const wait = WAIT[id];
    if (p.since >= wait + (wait > 2 ? p.lag : 0)) { p.id = id; p.since = 0; }
    return p.id;
  }

  /**
   * Facteur de CdA d'une position, pour un matériel donné (setup de buildSetup) : les prolongateurs gardent leur position (seul se lever la défait) ;
   * un guidon sans creux n'a pas de « mains en bas » ; qui a déjà choisi les mains en bas du cintre n'y gagne rien de plus.
   */
  function cda(id, setup) {
    const k = CDA[id] || 1, pos = setup && setup.pos;
    if (pos === 'forearms' || pos === 'tt' || pos === 'tt_pro') return id === 'stand' || id === 'sprint' ? 1.05 : 1;
    if (setup && setup.drops === false) return Math.max(id === 'tuck' ? 0.96 : 1, k);
    if (pos === 'drops') return Math.max(id === 'tuck' ? 0.97 : 1, k);
    return k;
  }

  PYR.posture = { CDA, IDS, WAIT, create, choose, step, cda };
})(globalThis.PYR = globalThis.PYR || {});
