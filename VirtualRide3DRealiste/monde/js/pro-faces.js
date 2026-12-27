/* Virtual Ride 3D Réaliste — visages des coureurs du World Tour. Chaque ligne décrit un coureur par des proportions et des couleurs, relevées
   sur sa photo libre de Wikimedia Commons (aucune photo n'est gardée ici) ; le modèle de visage (rider-shading.js, faceMove) s'y déforme.
     nom | 16 traits (dixièmes, dans l'ordre de faceTraits) | peau | cheveux | iris | barbe | sourcils
   Barbe : 0 rasé, 1 joues et menton, 2 moustache, 3 bouc et moustache, suivi de sa densité (15 : barbe de densité 0,5). Sourcils : épaisseur,
   en dixièmes. Un coureur absent de la liste garde un visage tiré de son identité. */
const LIST = `
`;

/** Clé d'un nom : sans accents, sans signes, en minuscules. */
export const faceKey = (name) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

const pack = (hex) => parseInt(hex, 16);
let map = null;
function table() {
  if (map) return map;
  map = new Map();
  for (const line of LIST.trim().split('\n').filter(Boolean)) {
    const [name, traits, skin, hair, iris, beard, brow] = line.split('|');
    const t = traits.trim().split(/\s+/).map((v) => v / 10), b = +beard;
    map.set(faceKey(name), { name, face: t, skin: '#' + skin, look: [pack(hair), b ? Math.floor(b / 10) + Math.min(0.95, (b % 10) / 10) : -1, pack(iris), brow / 10] });
  }
  return map;
}
/** Visage d'un coureur du World Tour d'après son nom : { face (16 traits), skin (#rrggbb), look [cheveux, barbe, iris, sourcils] }, ou null. */
export const proFace = (name) => table().get(faceKey(name)) || null;
export const proNames = () => [...table().values()].map((x) => x.name);
