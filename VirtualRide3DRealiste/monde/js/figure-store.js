/* Virtual Ride 3D Réaliste — magasin des figures (js/figures.js) : `prepare` les demande dès que le parcours est connu, `need` attend
   celles dont la suite a besoin, `take` les remet.
   D'abord celles gardées dans le navigateur (IndexedDB) lors d'un lancement précédent ; le fil (figure-worker.js) ne s'ouvre que s'il en manque,
   et les reçoit toutes d'un coup : la page est ensuite trop occupée pour lui répondre. Quand elle a besoin de figures qu'il n'a pas faites,
   elle en fabrique aussi au lieu d'attendre.
   Sans fil, sans stockage ou en cas d'erreur, `take` fabrique : la figure est la même, seul le chargement est plus long. */
import { cook } from './figures.js';
import { VERSION } from './figure-version.js';
import { STYLE } from './style.js';
import { fromArrays, toArrays } from './geo-pack.js';

const DB = 'pyr.realiste.figures', STORE = 'figures', MAX = 40, PATIENCE = 500;      // entrées gardées ; attente (ms) d'un stockage qui ne répond pas
export const LIMIT = { ms: 12000 };      // attente d'une figure en cours dans le fil ; au-delà, la page la fabrique
export const keyOf = (recipe) => `${VERSION}|${STYLE}|${JSON.stringify(recipe)}`;

const jobs = new Map();       // clé → {key, recipe, state ('lue', 'fil', 'prete', 'a faire'), geos, done, end}
let worker = null;

/* ---------- gardées dans le navigateur ---------- */

const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const db = new Promise((ok) => {
  if (typeof indexedDB === 'undefined') { ok(null); return; }
  const t = setTimeout(() => ok(null), PATIENCE), end = (d) => { clearTimeout(t); ok(d); };
  try {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => end(r.result); r.onerror = r.onblocked = () => end(null);
  } catch (e) { end(null); }
});
const store = async (mode) => { const d = await db; return d && d.transaction(STORE, mode).objectStore(STORE); };
async function kept() { try { const s = await store('readonly'); return new Set(s ? await ask(s.getAllKeys()) : []); } catch (e) { return new Set(); } }
async function load(key) { try { const s = await store('readonly'); return (s && await ask(s.get(key))) || null; } catch (e) { return null; } }
async function keep(key, geos) {
  try {
    const s = await store('readwrite');
    if (!s) return;
    const keys = await ask(s.getAllKeys());
    if (keys.length >= MAX) s.clear(); else for (const k of keys) if (!k.startsWith(VERSION + '|')) s.delete(k);      // figures d'une version précédente
    s.put(geos, key);
  } catch (e) { /* stockage plein ou refusé : la figure sera refaite */ }
}

/* ---------- fabriquées dans le fil ---------- */

function finish(job, geos) {
  job.state = geos ? 'prete' : 'a faire'; job.geos = geos; job.end();
  if (worker && ![...jobs.values()].some((j) => j.state === 'fil')) { worker.terminate(); worker = null; }
}

function send(list) {
  for (const j of list) j.state = 'fil';
  const fail = () => { for (const j of [...jobs.values()]) if (j.state === 'fil') finish(j, null); };
  try {
    if (!worker) {
      worker = new Worker(new URL('./figure-worker.js?style=' + STYLE, import.meta.url), { type: 'module' });
      worker.onerror = fail;      // navigateur sans module dans un fil : la page fabriquera
      worker.onmessage = ({ data }) => {
        const j = jobs.get(data.id);
        if (!j || j.state !== 'fil') return;      // la page l'a faite entre-temps
        if (data.error) console.error('figures', data.error); else keep(j.key, data.geos);
        finish(j, data.geos || null);
      };
    }
    worker.postMessage({ jobs: list.map((j) => ({ id: j.key, recipe: j.recipe })) });
  } catch (e) { fail(); }
}

/* ---------- pour la page ---------- */

/** Demande des figures, les plus pressées d'abord ; résout, presque aussitôt, quand le fil a reçu celles qui manquent. */
export async function prepare(recipes) {
  const have = await kept(), miss = [];
  for (const recipe of recipes) {
    const key = keyOf(recipe);
    if (jobs.has(key)) continue;
    const job = { key, recipe, state: 'lue', geos: null };
    job.done = new Promise((r) => { job.end = r; });
    jobs.set(key, job);
    if (have.has(key)) load(key).then((geos) => finish(job, geos)); else miss.push(job);
  }
  if (miss.length) send(miss);
}

/** Attend ces figures. La page prend sa part : par la fin, pendant que le fil continue par le début. */
export async function need(recipes) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 0));      // lit d'abord ce que le fil a fini
    const mine = recipes.map((r) => jobs.get(keyOf(r))).filter(Boolean), left = mine.filter((j) => j.state === 'fil');
    if (left.length < 2) {      // la dernière est sans doute en cours
      let t;
      await Promise.race([Promise.all(mine.map((j) => j.done)), new Promise((r) => { t = setTimeout(r, LIMIT.ms); })]);
      clearTimeout(t);
      return;
    }
    const job = left.pop(), geos = cook(job.recipe).map((g) => g && toArrays(g));
    if (worker) worker.postMessage({ skip: job.key });
    keep(job.key, geos);
    finish(job, geos);
  }
}

/** Une figure demandée qui ne servira plus (l'équipement a encore changé) : le fil passe à la suite. */
export function forget(recipe) {
  const key = keyOf(recipe), job = jobs.get(key);
  if (!job) return;
  jobs.delete(key);
  if (job.state === 'fil' && worker) worker.postMessage({ skip: key });
  finish(job, null);      // seule dans le fil : il s'arrête aussitôt
}

/** Remet les géométries d'une recette (elles appartiennent alors à qui les demande), ou les fabrique. */
export function take(recipe) {
  const key = keyOf(recipe), job = jobs.get(key), geos = job && job.geos;
  if (geos) { jobs.delete(key); return geos.map((g) => g && fromArrays(g)); }
  const made = cook(recipe), list = made.map((g) => g && toArrays(g));
  if (job && job.state === 'fil') { jobs.delete(key); if (worker) worker.postMessage({ skip: key }); }
  keep(key, list);
  return made;
}
