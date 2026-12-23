/* Virtual Ride 3D Réaliste — proportions du visage des coureurs, partagées par les formes (rider-head.js) et le shader (rider-shading.js).
   Repère de la tête : u vers le haut depuis les yeux, f vers l'avant (m). Repères d'un visage moyen : 64 mm entre les pupilles, un œil de
   27 mm, le bas du nez 48 mm sous les yeux, la bouche à 71, le menton à 116 ; nez large de 33 mm, bouche de 48, mâchoire de 112.
   Trois styles, choisis par ?visage= : naturel, doux (traits ronds, grands yeux), affirme (mâchoire et sourcils marqués). */
export const STYLES = {
  naturel: { eye: 0.0152, eyeF: 0.0634, noseW: 1, noseF: 0, jaw: 1, chin: 1, cheek: 1, lips: 1.06, brow: 1, browU: 0, iris: 0.44, beard: 0.45 },
  doux: { eye: 0.0194, eyeF: 0.0596, noseW: 0.8, noseF: -0.006, jaw: 0.86, chin: 0.84, cheek: 1.22, lips: 1.22, brow: 0.8, browU: 0.0035, iris: 0.5, beard: 0 },
  affirme: { eye: 0.0146, eyeF: 0.0633, noseW: 1.08, noseF: 0.003, jaw: 1.26, chin: 1.3, cheek: 0.88, lips: 0.96, brow: 1.65, browU: -0.002, iris: 0.42, beard: 1.2 },
};
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('visage');
export const FACE_STYLE = asked in STYLES ? asked : 'naturel';
export const FACE = STYLES[FACE_STYLE];
