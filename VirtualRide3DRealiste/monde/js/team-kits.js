/* Virtual Ride 3D Réaliste — tenues des équipes du World Tour. Chaque équipe a sa planche (devant, dos, manche, cuissard), dessinée une fois par
   le navigateur dans une couche de texture, que la matière des coureurs lit au pixel (rider-shading.js, kitAt). Les couleurs et les motifs
   visent la saison 2025, à l'œil (sources : TECHNIQUES.md) ; le nom de l'équipe est écrit en lettres simples : aucun logo n'est recopié.
   Seules les équipes présentes occupent la carte graphique. La planche se dessine en mètres, comme on taille un tissu :
     devant et dos : x de gauche à droite pour qui regarde (0 au milieu), v en hauteur depuis l'ourlet (0,3 la poitrine, 0,5 les épaules) ;
     manche : x autour du bras (0 à l'extérieur), v de -0,24 (l'épaule) à 0 (l'ourlet) ; cuissard : de même, v de -0,32 à 0. */
import * as THREE from 'three';
import { retroKits } from './team-kits-retro.js';

/** Mètres couverts par le côté d'une planche ; haut du buste ; manches et cuissards plus bas ; tour de bras et de cuisse. */
export const KIT = { SPAN: 0.88, TOP: 0.55, LOW: 0.64, ARM: 0.36, LEG: 0.5, SWATCH: 0.965 };

const WHITE = '#f4f4f1', BLACK = '#111214';

/** Pinceau d'une partie de la planche, en mètres ; w : demi-largeur ; flip : l'axe v y monte (buste), il descend le long d'une manche. */
function brush(g, w, flip) {
  const box = (x0, v0, x1, v1, c) => { g.fillStyle = c; g.fillRect(x0, v0, x1 - x0, v1 - v0); };
  const poly = (P, c) => { g.fillStyle = c; g.beginPath(); P.forEach(([x, v], i) => (i ? g.lineTo(x, v) : g.moveTo(x, v))); g.closePath(); g.fill(); };
  const B = {
    fill: (c) => box(-w, -1, w, 1, c),
    /** Dégradé de bas en haut : [[v, couleur], …]. */
    grad(S) { const a = S[0][0], b = S[S.length - 1][0], G = g.createLinearGradient(0, a, 0, b); for (const [v, c] of S) G.addColorStop((v - a) / (b - a), c); g.fillStyle = G; g.fillRect(-w, -1, 2 * w, 2); },
    band: (v0, v1, c) => box(-w, v0, w, v1, c),
    box, poly,
    /** La même forme à gauche et à droite. */
    pair(P, c) { poly(P, c); poly(P.map(([x, v]) => [-x, v]), c); },
    /** Flancs, à partir de x. */
    side(x, c, v0 = -1, v1 = 1) { box(x, v0, w, v1, c); box(-w, v0, -x, v1, c); },
    /** Lignes ondulées : du bas v0 au haut v1, tous les pas, d'épaisseur e. */
    waves(v0, v1, pas, e, c, amp = 0.006, len = 0.09, tilt = 0) {
      g.strokeStyle = c; g.lineWidth = e;
      for (let v = v0, k = 0; v < v1; v += pas, k++) { g.beginPath(); for (let x = -w; x <= w + 0.01; x += 0.01) { const y = v + tilt * Math.abs(x) + amp * Math.sin(x / len * 6.283 + k * 0.7); if (x === -w) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    },
    rings(x, v, r0, r1, pas, e, c) { g.strokeStyle = c; g.lineWidth = e; for (let r = r0; r <= r1; r += pas) { g.beginPath(); g.arc(x, v, r, 0, 6.2832); g.stroke(); } },
    /** Mouchetis régulier d'une édition à l'autre (tirage fixe). */
    specks(n, r, c, v0, v1, seed = 7) { let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; g.fillStyle = c; for (let i = 0; i < n; i++) { g.beginPath(); g.arc((R() * 2 - 1) * w, v0 + R() * (v1 - v0), r * (0.3 + R()), 0, 6.2832); g.fill(); } },
    /** Lettres simples : v, milieu de la ligne ; h, hauteur des capitales ; max, largeur la plus grande. */
    text(t, v, h, c, { max = 0.21, x = 0, italic = false } = {}) {
      g.save(); g.translate(x, v); g.scale(1, flip); g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${italic ? 'italic ' : ''}900 100px "Helvetica Neue", Arial, sans-serif`;
      const k = h / 72; g.scale(Math.min(k, max / Math.max(1, g.measureText(t).width)), k); g.fillText(t, 0, 5); g.restore();
    },
  };
  return B;
}

// nom sur la poitrine, dans le haut du dos et sur la cuisse
const names = (big, small, c, c2 = c, top = '', c3 = c) => ({
  front(b) { b.text(big, 0.3, 0.032, c); if (small) b.text(small, 0.258, 0.018, c2, { max: 0.17 }); if (top) b.text(top, 0.342, 0.018, c3, { max: 0.14 }); },
  back(b) { b.text(big, 0.292, 0.032, c, { max: 0.19 }); if (small) b.text(small, 0.246, 0.018, c2, { max: 0.16 }); if (top) b.text(top, 0.336, 0.018, c3, { max: 0.14 }); },
});

/** Tenues : color, la couleur de l'équipe dans le jeu (TEAM_COLORS de pros.js) ; main, la couleur dominante ; accent, celle des détails ; helmet, bike [cadre, liseré], shorts, collar ; torso dessine le devant et le dos
 *  (d : dos), sleeve la manche, leg le cuissard ; name, le nom porté. */
export const KITS = {
  UAE: { color: '#c8102e', main: WHITE, accent: '#c8102e', helmet: WHITE, bike: ['#15161a', '#e9e9e6'], shorts: BLACK, collar: WHITE, legText: ['UAE', WHITE], name: names('UAE', 'TEAM EMIRATES', BLACK, '#c8102e'),
    torso(b) { b.fill(WHITE); b.waves(-0.05, 0.6, 0.012, 0.0011, '#d3d5d6', 0.0015, 0.05); b.side(0.085, '#c8102e', 0.13, 0.2); b.side(0.118, '#0b7a45', 0.13, 0.2); b.band(0.125, 0.13, '#1c1d20'); b.band(0.2, 0.205, '#1c1d20'); },
    sleeve(b) { b.fill(WHITE); b.waves(-0.3, 0, 0.012, 0.0011, '#d3d5d6', 0.0015, 0.05); b.band(-0.06, -0.035, '#c8102e'); b.band(-0.035, -0.015, WHITE); b.band(-0.015, 0.02, '#0b7a45'); } },
  TVL: { color: '#e8b900', main: '#ffcc00', accent: '#17181b', helmet: '#ffcc00', bike: ['#17181b', '#ffcc00'], shorts: BLACK, collar: '#17181b', legText: ['VISMA', '#ffcc00'], name: names('VISMA', 'LEASE A BIKE', BLACK),
    torso(b, d) { b.grad([[0, '#f2b200'], [0.18, '#ffcc00'], [0.6, '#ffd21f']]); b.pair([[0.3, 0.6], [0.115, 0.6], [0.115, 0.44], [0.145, 0.345], [0.3, 0.3]], '#17181b'); if (!d) b.pair([[0.3, 0.292], [0.143, 0.334], [0.138, 0.328], [0.3, 0.278]], WHITE); for (let i = 0; i < 7; i++) b.pair([[0.3, 0.02 + i * 0.03], [0.12 - i * 0.004, 0.0 + i * 0.03], [0.3, 0.006 + i * 0.03]], '#17181b'); },
    sleeve(b) { b.fill('#17181b'); b.band(-0.05, -0.02, '#ffcc00'); b.text('VISMA', -0.11, 0.02, '#ffcc00', { max: 0.1 }); } },
  SOQ: { color: '#1b4fa0', main: '#1f5cc4', accent: WHITE, helmet: '#1f5cc4', bike: ['#0f1c3c', '#1f6fe0'], shorts: '#0d1836', collar: '#1f5cc4', legText: ['SOUDAL', WHITE], name: { front(b) { b.box(-0.09, 0.278, 0.09, 0.322, '#d3122a'); b.text('SOUDAL', 0.3, 0.03, WHITE, { max: 0.16 }); b.text('QUICK-STEP', 0.255, 0.019, '#12306e', { max: 0.15 }); }, back(b) { b.box(-0.09, 0.27, 0.09, 0.314, '#d3122a'); b.text('SOUDAL', 0.292, 0.03, WHITE, { max: 0.16 }); b.text('QUICK-STEP', 0.244, 0.019, '#12306e', { max: 0.15 }); } },
    torso(b) { b.grad([[0, '#12306e'], [0.1, '#1f5cc4'], [0.17, '#8db4ec'], [0.21, WHITE], [0.35, WHITE], [0.385, '#8db4ec'], [0.43, '#2a6fe0'], [0.55, '#1f5cc4']]); b.waves(0.11, 0.21, 0.014, 0.004, '#f4f4f199', 0, 1, 0.3); b.waves(0.3, 0.4, 0.014, 0.004, '#2a6fe066', 0, 1, 0.3); },
    sleeve(b) { b.fill('#1f5cc4'); b.band(-0.045, -0.022, WHITE); b.band(-0.018, -0.008, '#d3122a'); b.text('QUICK-STEP', -0.1, 0.017, WHITE, { max: 0.11 }); } },
  RBH: { color: '#1d2d50', main: WHITE, accent: '#142a63', helmet: '#142a63', bike: ['#10204a', '#d9152c'], shorts: '#101a38', collar: WHITE, legText: ['BORA', WHITE], name: names('BORA', 'HANSGROHE', '#142a63', '#0d7a63', 'RED BULL', '#d9152c'),
    torso(b) { b.fill(WHITE); for (let i = 0; i < 9; i++) b.waves(0.012 + i * 0.02, 0.013 + i * 0.02, 1, 0.0085 - i * 0.0008, '#1d3f9c', 0, 1, 0.1); for (let i = 0; i < 2; i++) b.waves(0.385 + i * 0.022, 0.386 + i * 0.022, 1, 0.0018, '#1d3f9c', 0, 1, 0.1); b.pair([[0.3, 0.6], [0.17, 0.6], [0.155, 0.42], [0.142, 0.2], [0.13, 0], [0.3, 0]], '#1d3f9c');},
    sleeve(b) { b.fill('#1d3f9c'); b.band(-0.05, -0.022, '#d9152c'); b.band(-0.022, 0.02, '#142a63'); b.text('BORA', -0.115, 0.022, WHITE, { max: 0.09 }); } },
  IGD: { color: '#f0502a', main: '#f0502a', accent: '#13203f', helmet: WHITE, bike: ['#141519', '#f0502a'], shorts: '#13203f', collar: '#13203f', legText: ['INEOS', WHITE], name: names('INEOS', 'GRENADIERS', '#13203f'),
    torso(b) { b.grad([[0, '#c9281f'], [0.13, '#f0502a'], [0.22, '#f79a72'], [0.255, WHITE], [0.35, WHITE], [0.42, '#f79a72'], [0.5, '#f0502a']]); b.waves(0.02, 0.2, 0.018, 0.0014, '#ffffff66', 0.004, 0.2, 0.15); },
    sleeve(b) { b.fill('#f0502a'); b.band(-0.03, 0.02, '#13203f'); b.text('INEOS', -0.1, 0.02, WHITE, { max: 0.1 }); } },
  LTK: { color: '#c8102e', main: '#e2182f', accent: '#ffd400', helmet: '#e2182f', bike: ['#c40f26', '#1d49a6'], shorts: '#17479c', collar: '#17479c', legText: ['TREK', WHITE], name: names('LIDL', 'TREK', WHITE),
    torso(b) { b.fill('#e2182f'); b.pair([[0, 0.2], [0.3, 0.29], [0.3, 0.262], [0, 0.182]], '#ffd400'); b.poly([[-0.3, 0.262], [0, 0.182], [0.3, 0.262], [0.3, -1], [-0.3, -1]], '#1a4fae'); },
    sleeve(b) { b.fill('#1a4fae'); b.band(-0.27, -0.125, '#e2182f'); b.band(-0.125, -0.115, '#ffd400'); b.band(-0.034, 0.02, '#ffd400'); b.text('LIDL', -0.075, 0.022, WHITE, { max: 0.09 }); } },
  ADC: { color: '#1e5aa8', main: '#1f58c6', accent: '#e0182d', helmet: '#1f58c6', bike: ['#12275c', '#dfe6f2'], shorts: '#101c3c', collar: '#13245a', legText: ['ALPECIN', WHITE], name: { front(b) { b.box(-0.082, 0.272, 0.082, 0.322, WHITE); b.box(-0.078, 0.276, 0.078, 0.318, '#e0182d'); b.text('ALPECIN', 0.297, 0.024, WHITE, { max: 0.135 }); b.text('DECEUNINCK', 0.246, 0.017, WHITE, { max: 0.15 }); }, back(b) { b.box(-0.082, 0.267, 0.082, 0.317, WHITE); b.box(-0.078, 0.271, 0.078, 0.313, '#e0182d'); b.text('ALPECIN', 0.292, 0.024, WHITE, { max: 0.135 }); b.text('DECEUNINCK', 0.24, 0.017, WHITE, { max: 0.15 }); } },
    torso(b) { b.grad([[0, '#141d4e'], [0.1, '#1a3f9e'], [0.28, '#2368e2'], [0.44, '#1a3f9e'], [0.55, '#141d4e']]); b.specks(260, 0.0014, '#8fb4f5', 0.02, 0.5); },
    sleeve(b) { b.grad([[-0.12, '#1a3f9e'], [-0.07, '#2368e2'], [0, '#141d4e']]); b.specks(90, 0.0014, '#8fb4f5', -0.24, 0); b.text('ALPECIN', -0.09, 0.02, WHITE, { max: 0.11 }); } },
  DAT: { color: '#4fb8a8', main: '#3b5fd0', accent: '#8fe6c4', helmet: '#8fe6c4', bike: ['#1b2a5e', '#8fe6c4'], shorts: '#121a3a', collar: '#8fe6c4', legText: ['DECATHLON', '#8fe6c4'], name: names('DECATHLON', 'AG2R LA MONDIALE', WHITE),
    torso(b) { b.grad([[0, '#3a2fa4'], [0.2, '#3b5fd0'], [0.4, '#4f8fe6'], [0.55, '#79d6d2']]); b.waves(0.02, 0.5, 0.013, 0.0009, '#9fc4ff', 0.004, 0.3, -0.25); b.pair([[0.3, 0.6], [0.14, 0.6], [0.135, 0.42], [0.16, 0.28], [0.3, 0.2]], '#8fe6c4'); },
    sleeve(b) { b.grad([[-0.24, '#8fe6c4'], [-0.05, '#a9f0d6'], [0, '#5cc7c9']]); b.text('DECATHLON', -0.1, 0.018, '#1b2a5e', { max: 0.12 }); } },
  GFC: { color: '#0b57a4', main: '#1552a8', accent: WHITE, helmet: WHITE, bike: ['#e9ebee', '#1552a8'], shorts: '#0d1a3e', collar: '#d3122a', legText: ['GROUPAMA', WHITE], name: names('GROUPAMA', 'FDJ', WHITE),
    torso(b) { b.fill('#1552a8'); b.poly([[-0.3, 0.6], [0.3, 0.6], [0.3, 0.36], [0, 0.345], [-0.3, 0.36]], '#0d1a3e'); b.pair([[0, 0.213], [0.3, 0.228], [0.3, 0.212], [0, 0.197]], WHITE); b.pair([[0, 0.194], [0.3, 0.209], [0.3, 0.196], [0, 0.181]], '#d3122a'); b.poly([[-0.3, 0.19], [0, 0.175], [0.3, 0.19], [0.3, -1], [-0.3, -1]], '#0d1a3e'); },
    sleeve(b) { b.fill('#0d1a3e'); b.band(-0.05, -0.036, WHITE); b.band(-0.034, -0.02, '#d3122a'); b.band(-0.02, 0.02, '#1552a8'); b.text('FDJ', -0.11, 0.024, WHITE, { max: 0.08 }); } },
  EFE: { color: '#e0509a', main: '#ee4fa4', accent: WHITE, helmet: '#ee4fa4', bike: ['#ee4fa4', '#17181b'], shorts: BLACK, collar: '#ee4fa4', legText: ['EF', '#ee4fa4'], name: names('EF', 'EDUCATION', WHITE),
    torso(b) { b.fill('#ee4fa4'); b.waves(-0.02, 0.21, 0.0105, 0.0022, '#ffc3e2', 0.007, 0.13); b.rings(-0.15, 0.44, 0.02, 0.14, 0.0105, 0.0022, '#ffc3e2'); b.rings(0.16, 0.42, 0.02, 0.13, 0.0105, 0.0022, '#ffc3e2'); b.box(-0.09, 0.225, 0.09, 0.35, '#ee4fa4'); },
    sleeve(b) { b.fill('#ee4fa4'); b.waves(-0.26, -0.03, 0.0105, 0.0022, '#ffc3e2', 0.007, 0.12); b.band(-0.022, 0.02, '#17181b'); } },
  MOV: { color: '#2a5db0', main: '#0d62c8', accent: '#9be4f5', helmet: WHITE, bike: ['#0c2350', '#e9ebee'], shorts: '#0b1b40', collar: '#0b2a66', legText: ['MOVISTAR', WHITE], name: names('MOVISTAR', 'TEAM', WHITE),
    torso(b) { b.grad([[0, '#36b6e8'], [0.16, '#1583dc'], [0.34, '#0d50b0'], [0.55, '#0b2a66']]); for (let i = 0; i < 5; i++) b.pair([[0, 0.03 + i * 0.032], [0.3, 0.13 + i * 0.032], [0.3, 0.126 + i * 0.032 + i * 0.001], [0, 0.026 + i * 0.032]], '#9be4f5'); },
    sleeve(b) { b.grad([[-0.13, '#0b2a66'], [0, '#1583dc']]); b.band(-0.03, -0.018, '#9be4f5'); b.text('MOVISTAR', -0.1, 0.019, WHITE, { max: 0.11 }); } },
  JAY: { color: '#00968f', main: '#2fb5c4', accent: '#3c2f8f', helmet: WHITE, bike: ['#e6e8ec', '#3c2f8f'], shorts: '#161a3c', collar: WHITE, legText: ['JAYCO', '#7fe0e6'], name: names('JAYCO', 'ALULA', '#1c1a4a'),
    torso(b) { b.grad([[0, '#3c2f8f'], [0.12, '#3f62c8'], [0.21, '#2fb5c4'], [0.3, '#a9e8e6'], [0.4, WHITE], [0.55, WHITE]]); b.waves(0.02, 0.2, 0.02, 0.003, '#7fe0e6', 0.008, 0.16, 0.3); },
    sleeve(b) { b.grad([[-0.24, WHITE], [-0.14, WHITE], [-0.06, '#2fb5c4'], [0, '#3c2f8f']]); b.text('ALULA', -0.14, 0.019, '#3c2f8f', { max: 0.09 }); } },
  ICW: { color: '#b8bf00', main: '#d7ee1d', accent: '#13307c', helmet: '#d7ee1d', bike: ['#17308a', '#d7ee1d'], shorts: '#11224f', collar: '#13307c', legText: ['WANTY', '#d7ee1d'], name: names('INTERMARCHÉ', 'WANTY', '#d3122a', '#13307c'),
    torso(b, d) { const s = d ? -1 : 1; b.fill(WHITE); b.poly([[-0.3 * s, 0.6], [-0.02 * s, 0.6], [-0.115 * s, 0.32], [-0.07 * s, -0.1], [-0.3 * s, -0.1]], '#d7ee1d'); b.poly([[0.3 * s, 0.6], [0.03 * s, 0.6], [0.118 * s, 0.33], [0.085 * s, -0.1], [0.3 * s, -0.1]], '#13307c'); },
    sleeve(b) { b.fill('#d7ee1d'); b.band(-0.035, 0.02, '#13307c'); b.text('WANTY', -0.1, 0.021, '#13307c', { max: 0.1 }); } },
  COF: { color: '#c8102e', main: '#d3142b', accent: '#ffd400', helmet: WHITE, bike: ['#e9e9e6', '#d3142b'], shorts: '#15182a', collar: '#d3142b', legText: ['COFIDIS', WHITE], name: names('COFIDIS', '', WHITE),
    torso(b) { b.fill('#d3142b'); b.pair([[0.3, 0.3], [0.13, 0.36], [0.1, 0.6], [0.3, 0.6]], '#ffd400'); b.band(-1, 0.025, '#9d0e20'); },
    sleeve(b) { b.fill('#ffd400'); b.band(-0.032, 0.02, '#d3142b'); b.text('COFIDIS', -0.1, 0.021, '#d3142b', { max: 0.11 }); } },
  IPT: { color: '#1f8fc6', main: '#2b7be0', accent: WHITE, helmet: '#2b6fdc', bike: ['#10182f', '#35b3f0'], shorts: '#13204a', collar: '#10182f', legText: ['PREMIER TECH', WHITE], name: names('ISRAEL', 'PREMIER TECH', WHITE),
    torso(b) { b.grad([[0, '#45c4f5'], [0.1, '#2b8fe8'], [0.2, '#2456b8'], [0.3, '#152c66'], [0.4, '#10182f'], [0.55, '#10182f']]); b.waves(0.02, 0.2, 0.02, 0.0012, '#8fdcff', 0, 1, 0.5); },
    sleeve(b) { b.grad([[-0.24, WHITE], [-0.08, WHITE], [0, '#45c4f5']]); b.text('ISRAEL', -0.12, 0.021, '#152c66', { max: 0.1 }); } },
  UXM: { color: '#ffd21a', main: '#ffd21a', accent: '#e4122f', helmet: '#e4122f', bike: ['#e4122f', '#ffd21a'], shorts: '#1a1c22', collar: '#e4122f', legText: ['UNO-X', '#ffd21a'], name: names('UNO-X', 'MOBILITY', '#c40f28'),
    torso(b) { b.fill('#ffd21a'); b.poly([[-0.3, 0.6], [0.3, 0.6], [0.3, 0.35], [0, 0.35], [-0.3, 0.35]], '#e4122f'); b.band(0.338, 0.344, WHITE); b.side(0.13, '#e4122f', -1, 0.2); },
    sleeve(b) { b.fill('#e4122f'); b.band(-0.045, -0.038, WHITE); b.band(-0.034, 0.02, '#ffd21a'); b.text('UNO-X', -0.11, 0.022, WHITE, { max: 0.1 }); } },
  TPP: { color: '#ff7a1c', main: '#2a2f86', accent: '#ff7a1c', helmet: '#4b3aa0', bike: ['#23286f', '#ff7a1c'], shorts: '#161b44', collar: '#23286f', legText: ['PICNIC', '#ff7a1c'], name: { front(b) { b.box(-0.105, 0.27, -0.022, 0.335, '#f0442a'); b.text('PICNIC', 0.302, 0.02, WHITE, { max: 0.07, x: -0.0635 }); b.box(0.022, 0.27, 0.105, 0.335, '#ff7a1c'); b.text('POSTNL', 0.302, 0.02, WHITE, { max: 0.07, x: 0.0635 }); }, back(b) { b.box(-0.105, 0.262, -0.005, 0.322, '#f0442a'); b.text('PICNIC', 0.292, 0.022, WHITE, { max: 0.082, x: -0.055 }); b.box(0.005, 0.262, 0.105, 0.322, '#ff7a1c'); b.text('POSTNL', 0.292, 0.022, WHITE, { max: 0.082, x: 0.055 }); } },
    torso(b, d) { b.grad([[0, '#3557b8'], [0.3, '#2a3a98'], [0.55, '#2a2468']]); if (!d) { b.pair([[0.0045, 0.4], [0.02, 0.4], [0.02, 0.03], [0.0045, 0.03]], '#ff7a1c'); b.pair([[0.0045, 0.4], [0.05, 0.4], [0.05, 0.37], [0.0045, 0.37]], '#ff7a1c'); } else b.box(-0.02, 0.33, 0.02, 0.5, '#ff7a1c'); },
    sleeve(b) { b.grad([[-0.13, '#2a2468'], [0, '#3557b8']]); b.band(-0.03, -0.004, '#f0442a'); b.box(-0.04, -0.13, 0.04, -0.075, '#f0442a'); b.text('PICNIC', -0.1025, 0.018, WHITE, { max: 0.066 }); } },
  TBV: { color: '#d81e2a', main: '#e2331f', accent: '#ffb21a', helmet: '#16244f', bike: ['#16244f', '#e2331f'], shorts: '#101a3a', collar: '#16244f', legText: ['BAHRAIN', WHITE], name: names('BAHRAIN', 'VICTORIOUS', WHITE, '#ffcf6b'),
    torso(b) { b.grad([[0, '#ff9a1c'], [0.1, '#f0531f'], [0.2, '#d1202a'], [0.3, '#4a1c48'], [0.38, '#16244f'], [0.55, '#101a3a']]); for (let i = 0; i < 7; i++) { const x = -0.27 + i * 0.09; b.poly([[x, 0.1], [x + 0.045, 0.165], [x + 0.09, 0.1], [x + 0.045, 0.12]], '#ffb21a'); } },
    sleeve(b) { b.grad([[-0.13, '#16244f'], [-0.09, '#4a1c48'], [-0.045, '#d1202a'], [0, '#ff9a1c']]); b.text('BAHRAIN', -0.13, 0.019, WHITE, { max: 0.11 }); } },
  XDS: { color: '#4aaed8', main: '#35c3cf', accent: '#ffd93a', helmet: '#16305c', bike: ['#12335e', '#35c3cf'], shorts: '#12274f', collar: '#35c3cf', legText: ['ASTANA', '#35c3cf'], name: names('XDS', 'ASTANA', WHITE),
    torso(b) { b.grad([[0, '#1a9fb4'], [0.25, '#35c3cf'], [0.55, '#56dbe0']]); b.waves(0, 0.5, 0.01, 0.0011, '#8cecec', 0.005, 0.1, -0.2); b.pair([[0.3, 0.6], [0.125, 0.6], [0.14, 0.42], [0.17, 0.33], [0.3, 0.3]], '#8fe08a'); b.pair([[0.3, 0.6], [0.15, 0.6], [0.17, 0.46], [0.3, 0.38]], '#ffd93a'); },
    sleeve(b) { b.grad([[-0.15, '#ffd93a'], [-0.12, '#8fe08a'], [-0.08, '#35c3cf'], [0, '#1a9fb4']]); b.waves(-0.2, 0, 0.01, 0.0011, '#c6f7f2', 0.005, 0.1); b.text('ASTANA', -0.09, 0.02, WHITE, { max: 0.11 }); } },
  LOT: { color: '#d6001c', main: '#e0101f', accent: BLACK, helmet: WHITE, bike: ['#17181b', '#e0101f'], shorts: BLACK, collar: '#e0101f', legText: ['LOTTO', WHITE], name: { front(b) { b.text('LOTTO', 0.29, 0.046, WHITE, { max: 0.2 }); }, back(b) { b.text('LOTTO', 0.28, 0.046, WHITE, { max: 0.18 }); } },
    torso(b) { b.grad([[0, '#8f0914'], [0.16, '#e0101f'], [0.55, '#e0101f']]); b.pair([[0.3, 0.34], [0.12, 0.05], [0.1, -0.1], [0.3, -0.1]], '#17181b'); b.pair([[0.3, 0.352], [0.115, 0.054], [0.12, 0.05], [0.3, 0.34]], WHITE); },
    sleeve(b) { b.grad([[-0.13, '#e0101f'], [-0.05, '#6d0a12'], [0, '#17181b']]); b.band(-0.03, -0.018, WHITE); b.text('LOTTO', -0.1, 0.022, WHITE, { max: 0.1 }); } },
};

/** Équipes féminines. Quand les femmes courent dans le maillot des hommes de la même maison, c'est le même dessin. */
Object.assign(KITS, {
  LTW: KITS.LTK, TVW: KITS.TVL, PPW: KITS.TPP, UXW: KITS.UXM,
  EFW: { ...KITS.EFE, name: names('EF', 'OATLY', WHITE) },
  SDW: { color: '#d8232f', main: '#e2252f', accent: WHITE, helmet: WHITE, bike: ['#e9ebee', '#e2252f'], shorts: '#1c2138', collar: '#1c2138', legText: ['SD WORX', WHITE], name: names('SD WORX', 'PROTIME', WHITE),
    torso(b) { b.grad([[0, '#8d1230'], [0.14, '#d01f2c'], [0.4, '#ee2f35'], [0.55, '#f0453c']]); b.waves(0.01, 0.2, 0.017, 0.0012, '#ff7d6b66', 0.004, 0.24, 0.2); b.side(0.135, '#1c2138', -1, 0.24); },
    sleeve(b) { b.fill('#ea2b33'); b.band(-0.03, 0.02, '#1c2138'); b.text('SD WORX', -0.1, 0.021, WHITE, { max: 0.11 }); } },
  FDW: { color: '#2b4fc0', main: '#1d2f8c', accent: '#e8324a', helmet: BLACK, bike: ['#17181b', '#3b63e6'], shorts: BLACK, collar: '#12142c', legText: ['SUEZ', WHITE], name: names('FDJ', 'SUEZ', WHITE),
    torso(b) { b.grad([[0, '#e8324a'], [0.06, '#8a2f9e'], [0.14, '#2f55de'], [0.24, '#1d2f8c'], [0.34, '#12142c'], [0.55, '#12142c']]); for (let i = 0; i < 6; i++) b.pair([[0.3, 0.05 + i * 0.045], [0.06 + i * 0.012, 0.1 + i * 0.03], [0.3, 0.075 + i * 0.045]], i % 2 ? '#3f6cf255' : '#c43a8a55'); },
    sleeve(b) { b.grad([[-0.24, '#12142c'], [-0.12, '#1d2f8c'], [-0.05, '#2f55de'], [0, '#e8324a']]); b.text('SUEZ', -0.12, 0.022, WHITE, { max: 0.09 }); } },
  UAW: { color: '#ef7d2f', main: WHITE, accent: '#ef7d2f', helmet: WHITE, bike: ['#e9ebee', '#4a3f8c'], shorts: '#14162a', collar: WHITE, legText: ['ADQ', WHITE], name: { front(b) { b.text('UAE', 0.322, 0.034, BLACK, { max: 0.13 }); b.text('ADQ', 0.268, 0.034, BLACK, { max: 0.13 }); }, back(b) { b.text('UAE', 0.312, 0.034, BLACK, { max: 0.13 }); b.text('ADQ', 0.26, 0.034, BLACK, { max: 0.13 }); } },
    torso(b) { b.grad([[0, '#1d2050'], [0.08, '#3a3a8c'], [0.17, '#a9a6d2'], [0.215, WHITE], [0.55, WHITE]]); b.pair([[0, 0.236], [0.3, 0.25], [0.3, 0.33], [0, 0.306]], '#f58a3c'); b.box(-0.075, 0.236, 0.075, 0.345, WHITE); b.pair([[0.075, 0.24], [0.3, 0.25], [0.3, 0.262], [0.075, 0.252]], '#d9482f'); },
    sleeve(b) { b.grad([[-0.24, WHITE], [-0.1, WHITE], [-0.03, '#a9a6d2'], [0, '#3a3a8c']]); b.band(-0.075, -0.06, '#f58a3c'); b.text('UAE', -0.13, 0.024, BLACK, { max: 0.08 }); } },
  CSR: { color: '#ff5a86', main: '#ee4a6c', accent: '#46b8f0', helmet: '#5b3fb8', bike: ['#17275c', '#ee4a6c'], shorts: '#18243f', collar: '#ee4a6c', legText: ['CANYON', WHITE], name: names('CANYON', 'SRAM', WHITE, WHITE, 'ZONDACRYPTO'),
    torso(b) { b.grad([[0, '#2b57c8'], [0.1, '#7a4fc0'], [0.2, '#ee4a6c'], [0.55, '#f0526a']]); const C = ['#46b8f0', '#7de8c0', '#2f55de', '#b8f07a', '#ff9ab0']; for (let i = 0; i < 26; i++) { const a = i / 26 * 6.2832, r0 = 0.035 + (i * 7 % 5) * 0.012, r1 = 0.12 + (i * 11 % 7) * 0.018, x = 0.075, v = 0.16; const at = (r, e) => [x + r * Math.cos(a + e), v + r * Math.sin(a + e)]; b.poly([at(r0, 0), at(r1, 0.035), at(r1 * 1.08, 0), at(r1, -0.035)], C[i % 5]); } b.box(-0.1, 0.236, 0.1, 0.362, '#e9446a'); },
    sleeve(b) { b.grad([[-0.24, '#f0526a'], [-0.1, '#ee4a6c'], [-0.04, '#5b57d0'], [0, '#2b57c8']]); b.specks(60, 0.004, '#46b8f0', -0.09, 0, 5); b.text('CANYON', -0.12, 0.019, WHITE, { max: 0.11 }); } },
  MOW: { color: '#2a5db0', main: WHITE, accent: '#58b7ea', helmet: WHITE, bike: ['#e9ebee', '#0c2350'], shorts: '#111a2e', collar: WHITE, legText: ['MOVISTAR', WHITE], name: names('MOVISTAR', 'TEAM', '#0b2a66', '#1583dc'),
    torso(b) { b.fill(WHITE); b.poly([[-0.3, 0.19], [0, 0.222], [0.3, 0.19], [0.3, -1], [-0.3, -1]], '#0f1f45'); b.pair([[0, 0.23], [0.3, 0.198], [0.3, 0.182], [0, 0.214]], '#58b7ea'); for (let i = 0; i < 4; i++) b.pair([[0, 0.06 + i * 0.03], [0.3, 0.03 + i * 0.03], [0.3, 0.027 + i * 0.03], [0, 0.057 + i * 0.03]], '#1583dc'); },
    sleeve(b) { b.fill(WHITE); b.band(-0.062, 0.02, '#58b7ea'); b.band(-0.02, 0.02, '#0f1f45'); b.text('MOVISTAR', -0.12, 0.018, '#0b2a66', { max: 0.11 }); } },
  AGW: { color: '#1b6fd0', main: '#2a78dc', accent: WHITE, helmet: WHITE, bike: ['#12204c', '#5fc0f0'], shorts: '#131c40', collar: '#131c40', legText: ['SOUDAL', WHITE], name: { front(b) { b.text('AG', 0.322, 0.04, WHITE, { max: 0.09 }); b.text('INSURANCE', 0.279, 0.018, WHITE, { max: 0.15 }); b.box(-0.07, 0.212, 0.07, 0.246, '#d3122a'); b.text('SOUDAL', 0.229, 0.022, WHITE, { max: 0.12 }); }, back(b) { b.text('AG', 0.318, 0.04, WHITE, { max: 0.09 }); b.text('INSURANCE', 0.276, 0.018, WHITE, { max: 0.15 }); b.box(-0.07, 0.21, 0.07, 0.244, '#d3122a'); b.text('SOUDAL', 0.227, 0.022, WHITE, { max: 0.12 }); } },
    torso(b) { b.grad([[0, '#8fd8f4'], [0.09, '#4aa4ec'], [0.22, '#2a66d2'], [0.36, '#1d2f7c'], [0.55, '#131c40']]); b.waves(0.01, 0.17, 0.02, 0.0016, '#ffffff77', 0.007, 0.2, 0.25); },
    sleeve(b) { b.grad([[-0.24, '#131c40'], [-0.12, '#2a66d2'], [0, '#8fd8f4']]); b.text('SOUDAL', -0.11, 0.021, WHITE, { max: 0.11 }); } },
  FEW: { color: '#e8432a', main: '#ec4a2c', accent: BLACK, helmet: WHITE, bike: ['#17181b', '#ec4a2c'], shorts: BLACK, collar: '#ec4a2c', legText: ['FENIX', WHITE], name: names('FENIX', 'DECEUNINCK', WHITE),
    torso(b) { b.grad([[0, '#c8321c'], [0.2, '#ec4a2c'], [0.55, '#f2603a']]); b.pair([[0.3, 0.27], [0.135, 0.12], [0.1, -0.1], [0.3, -0.1]], '#17181b'); b.pair([[0.3, 0.284], [0.128, 0.126], [0.135, 0.12], [0.3, 0.27]], WHITE); },
    sleeve(b) { b.fill('#ec4a2c'); b.band(-0.035, 0.02, '#17181b'); b.band(-0.043, -0.035, WHITE); b.text('FENIX', -0.11, 0.023, WHITE, { max: 0.1 }); } },
  LAW: { color: '#7a2fb0', main: '#6b2a9c', accent: '#d9a6f5', helmet: '#22232a', bike: ['#2a1a40', '#b45ae0'], shorts: '#6d6a68', collar: '#1b1424', legText: ['ALULA', WHITE], name: names('LIV', 'ALULA', WHITE, WHITE, 'JAYCO'),
    torso(b) { b.grad([[0, '#1b1424'], [0.14, '#4a1c70'], [0.3, '#7a30b2'], [0.44, '#4a1c70'], [0.55, '#1b1424']]); for (let i = 0; i < 13; i++) { const x = 0.012 + i * 0.022, k = (i * 5 % 4) * 0.03; b.pair([[x, 0.02 + k], [x + 0.008, 0.02 + k], [x + 0.008, 0.17 + k], [x, 0.17 + k]], i % 2 ? '#b45ae066' : '#1b142488'); } },
    sleeve(b) { b.grad([[-0.24, '#1b1424'], [-0.12, '#7a30b2'], [0, '#2a1638']]); b.text('JAYCO', -0.115, 0.022, WHITE, { max: 0.1 }); } },
  HPW: { color: '#a8305e', main: '#e2553c', accent: '#4a2a7c', helmet: WHITE, bike: ['#e9ebee', '#a8305e'], shorts: '#1d2036', collar: '#3a2468', legText: ['HEALTH', WHITE], name: names('HUMAN', 'POWERED', WHITE, WHITE),
    torso(b) { b.grad([[0, '#3a2468'], [0.12, '#8a2c74'], [0.24, '#e2433e'], [0.4, '#f0643c'], [0.55, '#4a2a7c']]); for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) { const x = -0.29 + i * 0.066 + (j % 2) * 0.033, v = 0.03 + j * 0.03; b.poly([[x, v], [x + 0.024, v + 0.012], [x + 0.036, v + 0.004], [x + 0.014, v - 0.004]], j % 3 ? '#ffffffaa' : '#ffb0a088'); } },
    sleeve(b) { b.grad([[-0.24, '#4a2a7c'], [-0.12, '#e2433e'], [0, '#3a2468']]); b.text('HEALTH', -0.11, 0.021, WHITE, { max: 0.1 }); } },
  CTC: { color: '#1f62b8', main: '#1d62c4', accent: '#d4202c', helmet: '#d4202c', bike: ['#d4202c', '#1d62c4'], shorts: '#131c38', collar: '#d4202c', legText: ['CERATIZIT', WHITE], name: names('CERATIZIT', 'PRO CYCLING', WHITE),
    torso(b) { b.fill('#1d62c4'); for (let i = 0; i < 12; i++) b.pair([[0, 0.0 + i * 0.04], [0.3, 0.12 + i * 0.04], [0.3, 0.124 + i * 0.04], [0, 0.004 + i * 0.04]], '#174f9f'); b.pair([[0.3, 0.6], [0.1, 0.6], [0.12, 0.42], [0.152, 0.3], [0.3, 0.26]], '#d4202c'); },
    sleeve(b) { b.fill('#d4202c'); b.band(-0.03, 0.02, '#1d62c4'); b.text('CERATIZIT', -0.11, 0.019, WHITE, { max: 0.12 }); } },
  RLW: { color: '#a81c2a', main: '#b01e2c', accent: '#2450b4', helmet: WHITE, bike: ['#17181b', '#b01e2c'], shorts: '#161c38', collar: '#8a1420', legText: ['ROLAND', WHITE], name: { front(b) { b.poly([[-0.1, 0.27], [0.1, 0.284], [0.1, 0.33], [-0.1, 0.316]], '#2450b4'); b.text('ROLAND', 0.3, 0.028, WHITE, { max: 0.17 }); b.text('LE DÉVOLUY', 0.246, 0.017, WHITE, { max: 0.15 }); }, back(b) { b.poly([[-0.1, 0.266], [0.1, 0.266], [0.1, 0.316], [-0.1, 0.316]], '#2450b4'); b.text('ROLAND', 0.291, 0.028, WHITE, { max: 0.17 }); b.text('LE DÉVOLUY', 0.242, 0.017, WHITE, { max: 0.15 }); } },
    torso(b) { b.grad([[0, '#7a121d'], [0.25, '#b01e2c'], [0.55, '#b8232f']]); b.waves(0, 0.5, 0.022, 0.0016, '#8a142088', 0.01, 0.14); b.side(0.14, '#161c38', -1, 0.26); },
    sleeve(b) { b.fill('#b01e2c'); b.band(-0.035, 0.02, '#161c38'); b.text('ROLAND', -0.11, 0.021, WHITE, { max: 0.11 }); } },
});

/** Équipes d'hier : seul le joueur peut les porter (Commun/js/engine/maillots.js). */
Object.assign(KITS, retroKits({ names, WHITE, BLACK }));

/** Maillot national d'une course sur piste, rangé dans KITS sous « N:FRA » : c = [nom, dominante, détail, troisième couleur]. */
export function addNation(code, c) {
  const key = 'N:' + code, dark = (x) => { const v = parseInt(String(x).slice(1), 16); return (0.299 * (v >> 16) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) < 140; };
  if (KITS[key] || !Array.isArray(c)) return key;
  const [, A, B, C, label = code] = c, ink = dark(A) ? WHITE : BLACK, h = [...code].reduce((n, x) => n * 31 + x.charCodeAt(0), 7) % 3;
  KITS[key] = {
    color: A, main: A, accent: B, helmet: h === 1 ? WHITE : A, bike: ['#17181b', A], shorts: dark(A) ? A : BLACK, collar: B, legText: [label, dark(A) ? WHITE : '#ffffff'],
    name: { front(b) { b.text(label, 0.31, 0.05, ink, { max: 0.17 }); }, back(b) { b.text(label, 0.31, 0.05, ink, { max: 0.17 }); } },
    torso(b) {
      b.fill(A);
      if (h === 0) { b.pair([[0, 0.17], [0.3, 0.27], [0.3, 0.225], [0, 0.125]], B); b.pair([[0, 0.125], [0.3, 0.225], [0.3, 0.195], [0, 0.095]], C); }
      else if (h === 1) { b.band(0.19, 0.225, B); b.band(0.165, 0.19, C); b.side(0.13, B, -1, 0.165); }
      else { b.side(0.105, B); b.side(0.13, C); b.band(0.215, 0.226, B); }
    },
    sleeve(b) { b.fill(h === 2 ? B : A); b.band(-0.075, -0.045, h === 2 ? A : B); b.band(-0.045, -0.02, C); },
    leg(b) { b.band(-0.045, -0.02, B); b.band(-0.02, 0, C); },
  };
  return key;
}

/** Planche d'une équipe dans g (canevas carré de n points). */
export function drawKit(g, n, code) {
  const K = KITS[code], px = n / KIT.SPAN, H = n / 2;
  /** Une partie : rectangle de la planche (points), origine, échelle en largeur (points par mètre), sens de v, puis le dessin en mètres. */
  const part = (x0, y0, w, h, ox, oy, sx, dir, fn) => { g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.translate(ox, oy); g.scale(sx, dir * px); fn(brush(g, 0.3, dir)); g.restore(); };
  g.clearRect(0, 0, n, n);
  const chest = KIT.TOP * px, low = KIT.LOW * n, foot = KIT.SWATCH * n - 2;
  part(0, 0, H, low, H / 2, chest, px, -1, (b) => { K.torso(b, false); g.translate(0, 0.025); K.name.front(b); });
  part(H, 0, H, low, H * 1.5, chest, px, -1, (b) => { K.torso(b, true); K.name.back(b); });
  part(0, low, H, foot - low, H / 2, low + 0.27 * px, H / KIT.ARM, 1, (b) => K.sleeve(b));
  part(H, low, H, n - low, H * 1.5, n, H / KIT.LEG, 1, (b) => { b.fill(K.shorts); if (K.leg) K.leg(b); b.text(K.legText[0], -0.1, 0.026, K.legText[1], { max: 0.12 }); });
  g.fillStyle = K.collar; g.fillRect(0, foot, H / 2, n - foot);
  g.fillStyle = K.shorts; g.fillRect(H / 2, foot, H / 2, n - foot);
}

/** Les planches des équipes présentes, une par couche. */
export class KitSheets {
  constructor(size) {
    this.size = size; this.codes = []; this.dirty = false;
    this.empty = this._texture(new Uint8Array(4), 1, 1); this.u = { value: this.empty };
  }
  _texture(data, n, layers) {
    const t = new THREE.DataArrayTexture(data, n, n, layers);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  /** Couche d'une équipe ; elle est dessinée au prochain build(). */
  layer(code) {
    let i = this.codes.indexOf(code);
    if (i < 0) { i = this.codes.push(code) - 1; this.dirty = true; }
    return i;
  }
  build() {
    if (!this.dirty) return;
    this.dirty = false;
    const n = this.size, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true }), old = this.data, data = new Uint8Array(n * n * 4 * this.codes.length), done = old ? old.length : 0;
    if (old) data.set(old);
    for (let i = done / (n * n * 4); i < this.codes.length; i++) { drawKit(g, n, this.codes[i]); data.set(g.getImageData(0, 0, n, n).data, i * n * n * 4); }
    const t = this._texture(data, n, this.codes.length);
    this.data = data; if (this.u.value !== this.empty) this.u.value.dispose();
    this.u.value = t;
  }
  dispose() { this.u.value.dispose(); this.empty.dispose(); this.data = null; }
}
