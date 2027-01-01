/* Virtual Ride 3D Réaliste — cellules de l'atlas des panneaux : signalisation routière française générique, enseignes, bâches et banderoles
   de course (slogans inventés, aucune marque). Dessinées une fois au chargement ; une cellule = { u0, v0, u1, v1, ratio }. */
import { trad } from './langue.js';
import { Atlas } from './build-material.js';

const INK = '#161616', RED = '#b8151c', BLUE = '#124a96', PAPER = '#efeee8';

// triangle de danger : fond clair, bord rouge, pictogramme draw(ctx) dans un repère de 100 × 100
const danger = (draw) => (c, w, h) => {
  c.scale(w / 100, h / 100); const tri = (k) => { c.beginPath(); c.moveTo(50, 8 + k * 1.15); c.lineTo(95 - k, 88 - k * 0.55); c.lineTo(5 + k, 88 - k * 0.55); c.closePath(); };
  c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = PAPER; c.fillStyle = PAPER; tri(0); c.fill(); c.stroke(); c.fillStyle = c.strokeStyle = RED; c.lineWidth = 5; tri(2); c.fill(); c.stroke(); c.fillStyle = PAPER; tri(15); c.fill();
  c.fillStyle = c.strokeStyle = INK; draw(c);
};
const bend = (s) => danger((c) => { c.save(); c.translate(50, 0); c.scale(s, 1); c.lineWidth = 7; c.lineCap = 'butt'; c.beginPath(); c.moveTo(-6, 78); c.lineTo(-6, 62); c.quadraticCurveTo(-6, 52, 4, 48); c.stroke(); c.beginPath(); c.moveTo(1, 38); c.lineTo(17, 42); c.lineTo(8, 57); c.closePath(); c.fill(); c.restore(); });

/** Prépare l'atlas d'un monde : cellules communes, plus sign(…) à la demande pour les textes propres au parcours. */
export function makeSigns() {
  const T = new Atlas(2048), A = { atlas: T, texture: T.texture };
  // grandes bandes
  A.tarps = [T.text('b1', 660, 290, ['ALLEZ ALLEZ ALLEZ'], { bg: '#d9a514', fg: '#1a1a1a', weight: 900 }), T.text('b2', 660, 290, [trad('VIVE LE VÉLO')], { bg: '#a5161c', fg: '#f3efe6', weight: 900 }), T.text('b3', 660, 290, ['TOUR DES PROVINCES', trad('course cycliste amateur')], { bg: '#123a6e', fg: '#f0ede4', weight: 800 })];
  A.podium = T.text('pod', 700, 234, ['TOUR DES PROVINCES', 'PODIUM'], { bg: '#123a6e', fg: '#f0ede4', fgs: ['#f0ede4', '#e0ad1c'], weight: 800 });
  A.finish = T.text('fin', 960, 103, [trad('TOUR DES PROVINCES  ·  ARRIVÉE')], { bg: '#a5161c', fg: '#f3efe6', weight: 800 });
  A.arches = {
    depart: T.text('a0', 900, 124, [trad('DÉPART')], { bg: PAPER, fg: RED, weight: 900 }), arrivee: T.text('a1', 900, 124, [trad('ARRIVÉE')], { bg: '#16181b', fg: '#f3f1ea', weight: 900 }),
    sprint: T.text('a2', 900, 124, ['SPRINT'], { bg: '#137a3a', fg: '#f3f1ea', weight: 900 }), kom: T.text('a3', 900, 124, [trad('GRAND PRIX DE LA MONTAGNE')], { bg: PAPER, fg: '#141414', dots: '#d3343b', plate: PAPER, weight: 900 }),
    feed: T.text('a4', 900, 124, [trad('ZONE DE RAVITAILLEMENT')], { bg: '#c96a12', fg: '#f7f3ea', weight: 900 }), flamme: T.text('a5', 900, 124, [trad('DERNIER KILOMÈTRE')], { bg: RED, fg: '#f7f3ea', weight: 900 }),
  };
  A.shops = {}; A.shop = (t) => A.shops[t] || (A.shops[t] = T.text('s' + t, 480, 74, [t], { bg: 'rgba(0,0,0,0)', fg: '#ead9ad', font: 'Georgia, "DejaVu Serif", "Times New Roman", serif', size: 0.95 }));
  A.mairie = T.text('mairie', 560, 74, ['MAIRIE'], { bg: '#8d8574', fg: '#1d1a15', font: 'Georgia, "DejaVu Serif", serif' });
  A.team = T.text('team', 340, 76, ['ASSISTANCE COURSE'], { bg: '#d9a514', fg: INK, weight: 800 });
  // petites cellules
  A.number = (n) => T.text('n' + n, 60, 45, [String(n)], { bg: '#123c84', fg: '#f4f4f0', border: '#f4f4f0', bw: 0.07, round: 6 });
  A.memorial = T.text('mem', 160, 140, ['À NOS', 'MORTS'], { bg: '#8c8a84', fg: '#8a6d1f', even: true, font: 'Georgia, "DejaVu Serif", serif' });
  A.menu = T.add('menu', 104, 164, (c, w, h) => { c.fillStyle = '#1d2220'; c.fillRect(0, 0, w, h); c.fillStyle = '#e6e2d6'; c.textAlign = 'center'; c.font = 'italic 700 22px Georgia, serif'; c.fillText('Menu', w / 2, 28); c.font = '15px Georgia, serif'; ['tarte du jour', 'plat du col', 'fromages', 'café noir'].forEach((t, k) => c.fillText(t, w / 2, 58 + k * 22, w - 12)); c.font = '700 20px Georgia, serif'; c.fillText('14 €', w / 2, 152); });
  A.board = T.text('board', 100, 124, ['Messe', 'dimanche', '10 h 30'], { bg: '#e2dcc8', fg: '#2a2620', even: true, font: 'Georgia, "DejaVu Serif", serif' });
  A.bendR = T.add('vd', 116, 116, bend(1)); A.bendL = T.add('vg', 116, 116, bend(-1));
  A.slope = (p) => T.add('pente' + p, 116, 116, danger((c) => { c.beginPath(); c.moveTo(20, 82); c.lineTo(80, 82); c.lineTo(80, 60); c.closePath(); c.fill(); c.font = '700 20px Arial, sans-serif'; c.textAlign = 'center'; c.fillText(p + '%', 47, 62); }));
  A.chevron = T.add('chev', 116, 116, (c, w, h) => { c.fillStyle = BLUE; c.fillRect(0, 0, w, h); c.fillStyle = PAPER; c.beginPath(); for (const [x, y] of [[0.2, 0.08], [0.55, 0.08], [0.86, 0.5], [0.55, 0.92], [0.2, 0.92], [0.5, 0.5]]) c.lineTo(w * x, h * y); c.closePath(); c.fill(); });
  A.limit = T.add('l50', 116, 116, (c, w, h) => { c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 2, 0, 6.3); c.fillStyle = RED; c.fill(); c.beginPath(); c.arc(w / 2, h / 2, w * 0.36, 0, 6.3); c.fillStyle = PAPER; c.fill(); c.fillStyle = INK; c.font = `700 ${h * 0.42}px "Arial Narrow", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('50', w / 2, h * 0.53); });
  A.back = T.add('dos', 32, 32, (c, w, h) => { c.fillStyle = '#82868a'; c.fillRect(-2, -2, w + 4, h + 4); });
  A.town = (name, out) => T.text((out ? 'x' : 'e') + name, 400, 100, [name], { bg: PAPER, fg: INK, border: RED, bw: 0.07, round: 10, slash: out ? RED : null });
  A.road = (t) => T.text('d' + t, 104, 44, [t], { bg: '#d8ad14', fg: INK, border: INK, bw: 0.04, round: 5 });
  A.col = (name, alt) => T.text('c' + name, 340, 196, [name, trad('altitude ') + alt + ' m'], { bg: '#e9e4d2', fg: '#3a2413', border: '#5a3a1e', bw: 0.035, round: 8, font: 'Georgia, "DejaVu Serif", serif' });
  A.km = (n) => T.text('k' + n, 58, 58, [String(n), 'km'], { bg: PAPER, fg: INK, size: 0.9 });
  A.place = (t) => T.text('p' + t, 250, 62, [t], { bg: '#d9d2bd', fg: '#3a2413', border: '#5a3a1e', bw: 0.05, round: 6 });
  return A;
}
