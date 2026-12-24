// author : Hugo Joudrier-Faure
/* Données et réglages communs aux trois maquettes de la nouvelle application (doc/maquettes-app). Chaque proposition dessine ces choix à sa façon. */
const ICO = {
  route: '<path d="M2 19 8 8l4 6 4-9 6 14z"/>', coureur: '<circle cx="5" cy="17" r="3.6"/><circle cx="19" cy="17" r="3.6"/><path d="M5 17l4-7h6l4 7M9 10l4 7 2-7M8 8h3M14 7h3"/>',
  rivaux: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M15 14c4 0 7 2 7 6"/>', style: '<path d="M4 20c0-3 2-4 4-4 1 2 0 4-4 4zM9 15 19 4l2 2L11 17z"/>',
  vr: '<path d="M3 8h18v9h-6l-2-3h-2l-2 3H3z"/>', pedales: '<path d="M4 20h16M7 20l2-6h6l2 6"/><circle cx="12" cy="9" r="5"/>', go: '<path d="M7 4l13 8-13 8z"/>', plan: '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/>', compteur: '<path d="M4 18a9 9 0 1 1 16 0M12 14l4-5"/>',
};
const ico = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;
const ALT = {
  hc: [720, 722, 724, 726, 730, 735, 739, 754, 770, 786, 804, 824, 845, 863, 882, 903, 924, 941, 961, 982, 1002, 1020, 1040, 1061, 1078, 1099, 1119, 1137, 1157, 1178, 1199, 1215, 1236, 1257, 1274, 1294, 1315, 1334, 1353, 1373, 1394, 1411, 1432, 1452, 1471, 1490, 1510, 1531, 1547, 1567, 1587, 1606, 1623, 1643, 1661, 1660, 1648, 1634, 1623, 1612, 1601],
  marmottes: [1320, 1321, 1323, 1325, 1326, 1328, 1330, 1332, 1334, 1336, 1338, 1341, 1345, 1352, 1359, 1366, 1374, 1384, 1393, 1404, 1416, 1427, 1437, 1448, 1459, 1470, 1481, 1492, 1503, 1514, 1524, 1535, 1547, 1557, 1568, 1578, 1587, 1596, 1605, 1614, 1626, 1636, 1643, 1649, 1649, 1645, 1638, 1630, 1622, 1612, 1603, 1595, 1586, 1578, 1571, 1564, 1558, 1552, 1548, 1544, 1540],
  campagne: [210, 211, 213, 214, 216, 217, 220, 224, 227, 230, 230, 228, 225, 222, 222, 222, 222, 222, 222, 223, 228, 232, 237, 242, 248, 254, 260, 257, 253, 249, 244, 241, 239, 237, 236, 236, 238, 240, 242, 244, 246, 248, 246, 242, 239, 236, 235, 238, 240, 243, 246, 246, 244, 241, 238, 238, 238, 238, 238, 238, 238],
};
const CHOIX = {
  route: { titre: 'Parcours', quoi: 'Choisis ton parcours', liste: [
    { nom: 'Col hors catégorie', dit: '13,1 km, 941 m à grimper', img: 'col', alt: 'hc', km: '13,1', dp: '941' },
    { nom: 'Col des Marmottes', dit: '7,7 km, 329 m à grimper', img: 'marmottes', alt: 'marmottes', km: '7,7', dp: '329' },
    { nom: 'Balade en campagne', dit: '8,3 km, presque plat', img: 'campagne', alt: 'campagne', km: '8,3', dp: '85' }] },
  coureur: { titre: 'Coureur', quoi: 'Choisis ton coureur', liste: [
    { nom: 'Toi', dit: '72 kg, 250 W au seuil', img: 'heros' }, { nom: 'Une équipe entière', dit: 'Tu passes d’un coureur à l’autre', img: 'peloton' }, { nom: 'Une star du World Tour', dit: '249 profils', img: 'marmottes' }] },
  rivaux: { titre: 'Adversaires', quoi: 'Choisis tes adversaires', liste: [
    { nom: 'Peloton de 40', dit: 'De ton niveau', img: 'peloton' }, { nom: 'Les stars du World Tour', dit: '89 coureurs, plus forts que toi', img: 'col' }, { nom: 'Personne', dit: 'Seul avec le paysage', img: 'heros' }] },
  style: { titre: 'Style', quoi: 'Choisis le style visuel', liste: [
    { nom: 'Animé', dit: 'Le plus fluide au téléphone', img: 'campagne' }, { nom: 'Réaliste', dit: 'Lumière et matières physiques', img: 'realiste' }, { nom: 'Cartoon', dit: 'Fonctionne avec un casque VR', img: 'cartoon' }] },
  pedales: { titre: 'Pédales', quoi: 'Comment roules-tu ?', liste: [
    { nom: 'Home trainer', dit: 'La pente règle la résistance', img: 'heros' }, { nom: 'Écran et boutons', dit: 'Tu doses la puissance au pouce', img: 'marmottes' }] },
  vr: { titre: 'Casque VR', quoi: 'Avec un casque VR ?', liste: [{ nom: 'Sans casque', dit: 'Sur cet écran', img: 'col' }, { nom: 'Avec casque VR', dit: 'Style Cartoon pour l’instant', img: 'cartoon' }] },
};
const E = { route: 0, coureur: 0, rivaux: 0, style: 0, pedales: 0, vr: 0 };
const pris = (k) => CHOIX[k].liste[E[k]];
/** Un choix ; le casque VR impose le style Cartoon, et un autre style enlève le casque. */
function choisir(k, i) { E[k] = i; if (k === 'vr' && i === 1) E.style = 2; if (k === 'style' && i !== 2) E.vr = 0; }
/** Ligne de profil (points « x,y ») d'un parcours dans un cadre w × h, le bas à y = h. */
function ligne(alt, w, h, haut = 0.92) { const a = ALT[alt], lo = Math.min(...a), k = Math.max(...a) - lo; return a.map((v, i) => [w * i / (a.length - 1), h - h * haut * Math.max(0.03, (v - lo) / Math.max(k, 110))]); }
const pts = (P) => P.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
/** Affiche l'accueil ou l'écran de jeu selon l'adresse (#accueil, sinon le jeu) et redessine à chaque choix. */
function monter(vues) {
  const dessine = () => { const v = location.hash === '#accueil' ? 'accueil' : 'jouer'; document.body.className = v; document.body.innerHTML = vues[v](); vues.apres && vues.apres(v); };
  addEventListener('hashchange', dessine); addEventListener('resize', dessine);
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { if (b.dataset.i !== undefined) choisir(b.dataset.k, +b.dataset.i); vues.ouvre = b.dataset.k; dessine(); const f = document.querySelector(`[data-k="${b.dataset.k}"]${b.dataset.i !== undefined ? `[data-i="${b.dataset.i}"]` : ''}`); f && f.focus({ preventScroll: true }); } });
  dessine();
}
