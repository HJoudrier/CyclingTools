/* Virtual Ride 3D Réaliste — sons enregistrés (dossier sons/, origine et licences dans sons/CREDITS.md) : public, animaux, insectes. Chargés une
   fois, au démarrage du son. Ce qui manque (hors ligne) est remplacé par la version calculée quand il y en a une (js/audio-bank.js). */

/** Boucles : durée (s) d'un tour. Le fichier déborde de 0,15 s de chaque côté : le raccord ne dépend pas du silence que le codage MP3 ajoute. */
const LOOPS = { clameur: ['crowd', 8.2], applaudissements: ['claps', 11.7], grillons: ['crickets', 4.2] };
/** Prises de plus pour le public : une autre clameur, une poire, une trompette. */
const CROWD = ['clameur-2', 'klaxon-1', 'trompette-1'];
const LOOP_IN = 0.1;
/** Cris par espèce (js/fauna-rules.js), plus le chien, le coq et le corbeau, que l'on entend sans les voir. */
const CRIES = {
  cow: ['vache-1', 'vache-2', 'vache-3'], sheep: ['mouton-1', 'mouton-2', 'mouton-3'], goat: ['chevre-1'], horse: ['cheval-1'], hen: ['poule-1', 'poule-2'], duck: ['canard-1'],
  wolf: ['loup-1'], boar: ['sanglier-1'], dog: ['chien-1', 'chien-2'], rooster: ['coq-1', 'coq-2'], crow: ['corbeau-1', 'corbeau-2'],
};
const BIRDS = ['oiseau-1', 'oiseau-2', 'oiseau-3', 'oiseau-4', 'oiseau-5'];

/** Tous les fichiers attendus dans sons/ (sans les voix). */
export const FILES = [...Object.keys(LOOPS), 'bravo', ...CROWD, 'chouette-1', ...BIRDS, ...Object.values(CRIES).flat()];

/** Un fichier de sons/ décodé ; rejette s'il manque ou tarde trop. */
export async function fetchBuffer(ctx, name, ms = 12000) {
  const stop = new AbortController(), id = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(new URL(`../sons/${name}.mp3`, import.meta.url), { signal: stop.signal });
    if (!r.ok) throw new Error(`${name} : ${r.status}`);
    const data = await r.arrayBuffer();
    // forme à rappels : la seule que comprennent les anciens Safari
    return await new Promise((ok, no) => { const p = ctx.decodeAudioData(data, ok, no); if (p && p.catch) p.catch(no); });
  } finally { clearTimeout(id); }
}

/** Charge les sons enregistrés ; rend {crowd, claps, crickets, bravo, crowd2, toot, owl, birds, cries} (ce qui manque est absent, les listes sont alors vides). */
export async function loadSounds(ctx) {
  const got = {};
  await Promise.all(FILES.map(async (n) => { try { got[n] = await fetchBuffer(ctx, n); } catch (e) { /* hors ligne : son calculé, ou rien */ } }));
  const B = { birds: BIRDS.map((n) => got[n]).filter(Boolean), cries: {} };
  for (const [n, [key, len]] of Object.entries(LOOPS)) if (got[n]) { got[n].tour = [LOOP_IN, LOOP_IN + len]; B[key] = got[n]; }
  for (const [k, l] of Object.entries(CRIES)) B.cries[k] = l.map((n) => got[n]).filter(Boolean);
  if (got.bravo) B.bravo = got.bravo;
  if (got['clameur-2']) { B.crowd2 = got['clameur-2']; B.crowd2.tour = [0.6, Math.max(4, B.crowd2.duration - 0.2)]; }
  B.toot = [got['klaxon-1'], got['trompette-1']].filter(Boolean);
  if (got['chouette-1']) B.owl = got['chouette-1'];
  return B;
}
