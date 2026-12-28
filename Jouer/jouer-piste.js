/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — le vélodrome : ce que deviennent les choix de l'écran (Jouer/jouer.js) quand la partie est une épreuve de piste. Le parcours donne
 * l'épreuve et sa durée, le coureur peut être un pistard, les adversaires sont à ton niveau ou ceux d'un championnat du monde, et le vélo est celui de la
 * piste : il ne reste que les couleurs. La partie garde ces choix dans `piste` (Commun/js/jeu/partie.js).
 * J : { S, h, set, open, segments, pelotons, sexe, mine, colors, initials, proRow } prêtés par jouer.js. */
(function (PYR) {
  'use strict';

  const P = PYR.partie, Q = PYR.pisteConcours, R = PYR.pisteRegles, K = PYR.pistards, { svg } = PYR.dom, V = PYR.velodrome;

  PYR.jouerPiste = function (J) {
    const { S } = J, cur = () => S.p.piste, E = () => Q.EVENTS[cur().event], put = (patch) => J.set({ piste: Object.assign({}, cur() || {}, patch) });
    const fem = () => P.pisteSex(S.p) === 'f', rider = () => (cur().rider ? K.find(cur().rider) : null);
    const who = () => (fem() ? 'coureuses' : 'coureurs'), n = () => (E().family === 'vitesse' ? E().n : cur().n);
    const laps = (kind, length) => R.lapsOf(kind, length, P.pisteSex(S.p), n());

    /** Vignette d'une épreuve : la piste vue de dessus, et ce qui la distingue au milieu. */
    const MARK = { keirin: '6', tournoi: '18', omnium: '4', points: '5·3·2·1', scratch: '1er', tempo: '+1', elimination: '−1' };
    function art(ev) {
      const q = {}; let d = '';
      for (let i = 0; i <= 80; i++) { V.at(i * V.L / 80, 3.5, q); d += `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.z.toFixed(1)}`; }
      const t = svg('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'piste-marque' }, MARK[ev]);
      return svg('svg', { viewBox: '-68 -38.2 136 76.5', 'aria-hidden': 'true' }, svg('path', { d: d + 'Z', class: 'piste-bois' }), t);
    }

    const TEXT = {
      keirin: () => 'Six tours, la première moitié derrière le derny', tournoi: () => 'Séries, repêchages, demi-finales, finale', omnium: () => 'Scratch, tempo, élimination, course aux points',
      points: () => 'Un sprint tous les dix tours, 20 points par tour pris', scratch: () => 'Le premier sur la ligne gagne', tempo: () => 'Un point au premier de chaque tour', elimination: () => 'Tous les deux tours, le dernier sort',
    };
    const eventRow = (ev, on) => ({ id: 'ev-' + ev, name: Q.EVENTS[ev].name, say: TEXT[ev](), art: () => art(ev), on, act: () => { S.sub = null; J.set({ piste: Object.assign({}, cur() || {}, { event: ev }) }); } });
    /** Durée : la moitié d'un championnat, ou la distance entière. */
    function lengths() {
      const ev = cur().event, L = (x) => (ev === 'omnium' ? Q.OMNIUM.map((k) => laps(k, x === 'champ' ? 'omnium' : 'court')).reduce((a, b) => a + b, 0) : laps(ev, x));
      const min = (t) => Math.max(1, Math.round(t * V.L / 13.6 / 60));
      return [['court', 'Course courte'], ['champ', 'Distance de championnat']].map(([id, name]) => ({ id: 'len-' + id, name, say: `${L(id)} tours, ${min(L(id))} minutes environ`, icon: 'route', on: cur().length === id, act: () => put({ length: id }) }));
    }
    function panelEpreuve(extra) {
      const on = cur(), row = (ev) => eventRow(ev, !!on && on.event === ev), timed = on && E().family === 'endurance' && on.event !== 'elimination';
      return { title: 'Au vélodrome', say: on ? `${E().name}. ${TEXT[on.event]()}.` : 'Une piste en bois de 250 mètres, les tribunes pleines : choisis ton épreuve.', bg: 'velodrome', extra,
        opts: ['keirin', 'tournoi', 'omnium', 'points', 'scratch', 'tempo', 'elimination'].map(row).concat(timed ? [{ head: 'Durée' }, ...lengths()] : []) };
    }

    /** Couleur du pays derrière ses trois lettres blanches : la première qui n'est pas trop claire. */
    const flag = (nat) => K.NATIONS[nat].slice(1, 4).find((c) => { const v = parseInt(c.slice(1), 16); return 0.3 * (v >> 16) + 0.59 * (v >> 8 & 255) + 0.11 * (v & 255) < 165; }) || '#3a3357';
    const say = (it) => `${K.nation(it.pro.nat)}, ${it.pro.typeLabel.toLowerCase()}, ${PYR.util.fmt(it.pro.p5)} W sur 5 s`;
    const row = (it, on) => ({ id: it.id, name: it.name, say: say(it), letters: it.pro.nat, color: flag(it.pro.nat), photo: it.name, on, act: () => { S.sub = null; put({ rider: it.id }); } });
    function panelPistards() {
      const sex = J.sexe(), first = E().family, all = K.all(sex).slice().sort((a, b) => (K.familyOf(b.pro.type) === first) - (K.familyOf(a.pro.type) === first) || b.pro.level - a.pro.level);
      const opts = []; let head = '';
      for (const it of all) { const f = K.familyOf(it.pro.type), t = f === 'vitesse' ? 'Sprint et keirin' : 'Endurance'; if (t !== head) { head = t; opts.push({ head: t }); } opts.push(row(it, cur().rider === it.id)); }
      return { title: 'Choisis un pistard', say: `${all.length} ${sex === 'f' ? 'coureuses' : 'coureurs'} de la piste, avec leur puissance estimée.`, bg: 'velodrome', back: true, extra: J.pelotons, search: 'Chercher un nom ou un pays', opts };
    }
    function panelCoureur() {
      if (S.sub === 'pistards') return panelPistards();
      const it = rider(), a = P.athlete(S.p), mine = J.mine(!it);
      return { title: 'Choisis ton coureur', say: it ? `${it.name}. ${say(it)}.` : 'Ton profil, sur un vélo de piste.', bg: 'velodrome',
        opts: (it ? [row(it, true)] : []).concat(!it && a && a.pro && !mine.some((o) => o.id === a.id) ? [J.proRow(a, true)] : [], mine, [{ id: 'pistards', name: 'Un pistard', say: `${K.RIDERS.length} profils, femmes et hommes`, img: J.IMG('velodrome'), act: () => J.open('coureur', 'pistards') },
          { id: 'new', name: 'Ajouter un coureur', say: 'Ton poids, ta puissance, ta courbe record', icon: 'coureur', href: PYR.root + 'PaceYourRide/bibliotheque.html' }]) };
    }

    function panelRivaux() {
      const c = cur(), sizes = E().family === 'endurance' ? [{ head: 'Au départ' }, ...[[12, 'Une petite course'], [20, 'Le compte d’un championnat'], [24, 'La piste pleine']].map(([x, s]) => ({ id: 'n' + x, name: `${x} ${who()}`, say: s, icon: 'rivaux', on: c.n === x, act: () => put({ n: x }) }))] : [];
      return { title: 'Choisis tes adversaires', say: `${n() - 1} ${who()}, ${c.level === 'monde' ? 'les meilleurs du monde'.replace('meilleurs', fem() ? 'meilleures' : 'meilleurs') : 'à ton niveau'}.`, bg: 'velodrome',
        opts: [{ id: 'toi', name: 'À ton niveau', say: 'Les vrais noms, ramenés à ta puissance', icon: 'coureur', on: c.level === 'toi', act: () => put({ level: 'toi' }) },
          { id: 'monde', name: 'Championnat du monde', say: 'Leur vraie puissance : il faut des jambes', img: J.IMG('velodrome'), on: c.level === 'monde', act: () => put({ level: 'monde' }) }, ...sizes],
        extra: rider() ? null : () => J.h('div', { class: 'rangs' }, J.segments([['Femmes', 'f'], ['Hommes', 'm']].map(([t, x]) => [t, P.pisteSex(S.p) === x, () => put({ sex: x })]))) };
    }

    function panelMateriel(extra) {
      const it = rider();
      return { title: 'Tes couleurs', say: 'Le vélo et la combinaison sont ceux de la piste : pignon fixe, roues pleines, pas de freins.', bg: 'velodrome', kind: 'teintes', opts: it ? [] : J.colors('jersey'),
        empty: it ? `${it.name} porte les couleurs de son pays : ${K.nation(it.pro.nat)}.` : '', extra };
    }

    return { on: () => !!cur(), title: () => E().name, panelEpreuve, panelCoureur, panelRivaux, panelMateriel, rider,
      tile: (k, own) => ({ route: ['Vélodrome', E().name], coureur: rider() ? ['Coureur', rider().name] : own, materiel: ['Couleurs', rider() ? K.nation(rider().pro.nat) : 'Tenue de piste'], rivaux: ['Adversaires', cur().level === 'monde' ? 'Championnat du monde' : 'À ton niveau'] }[k] || own),
      begin: () => J.set({ piste: { event: 'keirin' } }) };
  };
})(globalThis.PYR = globalThis.PYR || {});
