/* Virtual Ride 3D Réaliste — texte des commentateurs, lu dans commentaires/*.md (format : commentaires/LISEZMOI.md). Quatre voix : M le meneur
   (raconte la course), C la consultante (ancienne coureuse : elle analyse), R le reporter à moto (au contact des coureurs, dans une radio).
   D le directeur sportif et E l'équipière parlent au joueur pendant une séance d'entraînement (commentaires/entrainement.md).
   S le savant (histoire et géographie des lieux traversés, commentaires/culture/). Une phrase enregistrée par réplique (sons/voix/<id>.mp3) : après un changement de texte, relancer tools/voix.py, qui n'enregistre que ce qui
   manque. En anglais : commentaires/en/ (mêmes fichiers, mêmes clés) et sons/voix/en/. SCENES et PLACES se remplissent quand `ready` est tenue ; sans les fichiers (hors ligne), elles restent vides et personne ne parle. */

import { trad } from './langue.js';
import { readSpots, keyOf, meets } from './commentary-places.js';

const EN = trad.langue === 'en';

const VOICES = { M: 'meneur', C: 'consultante', R: 'moto', S: 'savant', D: 'directeur', E: 'equipiere' };
const BASE = '../commentaires/', DIR = EN ? BASE + 'en/' : BASE;
/** Dossier des enregistrements de la langue affichée, dans sons/. */
export const VOIX = EN ? 'voix/en/' : 'voix/';
const TEXTS = ['course.md', 'parcours.md', 'piste.md'], TALES = 'lieux-recits.md', WOMEN = 'feminin.md';
const TABLES = ['lieux-paves-et-monts.md', 'lieux-classiques.md', 'lieux-grands-tours.md', 'lieux-courses-par-etapes.md'];
/** Fichiers dont dépendent les répliques (dans commentaires/). */
export const FILES = [...TEXTS, TALES, WOMEN, ...TABLES];

/* ---------- nombres en toutes lettres ---------- */
const ONES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function enWords(n) {
  if (n < 20) return EN_ONES[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + EN_ONES[n % 10] : '');
  const r = n % (n < 1000 ? 100 : 1000), head = n < 1000 ? `${EN_ONES[Math.floor(n / 100)]} hundred` : `${enWords(Math.floor(n / 1000))} thousand`;
  return head + (r ? (r < 100 ? ' and ' : ' ') + enWords(r) : '');
}

/** Entier de 0 à 99999 en toutes lettres, dans la langue affichée. */
export function words(n) {
  if (EN) return enWords(n);
  if (n < 20) return ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10), u = n - 10 * (t === 7 || t === 9 ? t - 1 : t);
    return !u ? TENS[t] + (t === 8 ? 's' : '') : TENS[t] + (t < 8 && (u === 1 || u === 11) ? ' et ' : '-') + ONES[u];
  }
  const big = (q, one, r) => (q > 1 ? words(q) + ' ' : '') + one + (r ? ' ' + words(r) : '');
  if (n < 1000) return big(Math.floor(n / 100), 'cent' + (n >= 200 && n % 100 === 0 ? 's' : ''), n % 100);
  return big(Math.floor(n / 1000), 'mille', n % 1000);
}
const s = (n) => (n >= 2 ? 's' : '');
const metres = (m) => `${words(m)} mètre${s(m)}`;
const kilometres = (k) => { const e = Math.floor(k), h = k - e >= 0.4; return `${words(e)} kilomètre${s(e)}${h ? ' et demi' : ''}`; };
const plural = (n, one) => `${words(n)} ${one}${n === 1 ? '' : 's'}`;
const enKm = (k) => { const e = Math.floor(k), t = Math.round((k - e) * 10); return t === 5 ? (e ? `${words(e)} and a half kilometres` : 'half a kilometre') : t ? `${words(e)} point ${words(t)} kilometres` : plural(e, 'kilometre'); };
const FORMS = EN ? {
  nombre: words,
  m: (n) => plural(n, 'metre'),
  km: (n) => enKm(n >= 200 ? n / 1000 : n),
  long: (n) => (n < 1000 ? plural(n, 'metre') : enKm(n / 1000)),
  pct: (n) => `${words(Math.floor(n))}${n % 1 ? ' point five' : ''} per cent`,
  duree: (n) => { const m = Math.floor(n / 60), r = n % 60; return m ? (r === 30 && m > 1 ? `${words(m)} and a half minutes` : plural(m, 'minute') + (r ? ' ' + words(r) : '')) : plural(r, 'second'); },
} : {
  nombre: words,
  m: metres,
  km: (n) => (n >= 200 ? kilometres(n / 1000) : kilometres(n)),
  long: (n) => (n < 1000 ? metres(n) : n % 1000 === 0 || n % 1000 === 500 ? kilometres(n / 1000) : `${kilometres(Math.floor(n / 1000))} ${words(n % 1000)}`),
  pct: (n) => `${words(Math.floor(n))}${n % 1 ? ' virgule cinq' : ''} pour cent`,
  duree: (n) => { const m = Math.floor(n / 60), r = n % 60; return m ? `${m === 1 ? 'une' : words(m)} minute${s(m)}${r ? ' ' + words(r) : ''}` : `${words(r)} secondes`; },
};
const cap = (x) => x[0].toUpperCase() + x.slice(1);
/** {n:forme} (majuscule : {n:Forme}) et {lieu} / {Lieu} remplacés ; « que une » devient « qu'une », « de une » « d'une ». */
function fill(text, n, place) {
  const t = text.replace(/\{n:([A-Za-z]+)\}/g, (_, f) => { const g = FORMS[f.toLowerCase()]; if (!g) throw new Error('forme inconnue : ' + f); const w = g(n); return f[0] === f[0].toUpperCase() ? cap(w) : w; })
    .replace(/\{lieu\}/g, place).replace(/\{Lieu\}/g, () => cap(place));
  return EN ? t : t.replace(/\b(qu|d)e (?=une? )/g, '$1\'');
}

/* ---------- répliques ---------- */
const hash = (raw) => { let x = 2166136261; for (let i = 0; i < raw.length; i++) { x ^= raw.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; };
/** Identifiant d'une réplique : sa voix et l'empreinte de son texte (nom du fichier enregistré). */
export const idOf = (raw) => raw[0].toLowerCase() + hash(raw).toString(36);
const parse = (raw) => { const m = /^([MCRSDE])(!?) (.+)$/.exec(raw); if (!m) throw new Error('réplique mal écrite : ' + raw); return { id: idOf(raw), voice: VOICES[m[1]], hot: !!m[2], text: m[3] }; };

/** Sections d'un fichier : [titre, échanges (listes de répliques brutes ; races : les épreuves auxquelles l'échange est réservé, « - [tdf giro] M … »)]. */
export function sections(md) {
  const out = []; let m;
  for (const l of md.split(/\r?\n/)) {
    if (l.startsWith('## ')) out.push([l.slice(3).trim(), []]);
    else if (out.length && (m = /^- (?:\[([a-z0-9 ]+)\] )?([MCRSDE]!? .*)$/.exec(l))) { const ex = [m[2].trim()]; if (m[1]) ex.races = m[1].trim().split(/\s+/); out[out.length - 1][1].push(ex); }
    else if (/^ {2}[MCRSDE]!? /.test(l) && out.length && out[out.length - 1][1].length) out[out.length - 1][1].at(-1).push(l.trim());
  }
  return out;
}

const KINDS = { climb: 'montée', 'cobbled climb': 'montée pavée', cobbles: 'pavés', track: 'chemin' };
/** Tableaux de lieux : [{name, kind (montee | paves | chemin), paved, len (m), avg, max (%), stars, a, b ([lat, lon])}]. */
export function readPlaces(md) {
  const out = [];
  for (const l of md.split(/\r?\n/)) {
    const c = l.split('|').map((x) => x.trim());
    if (c.length !== 10 || !/^\d/.test(c[3])) continue;
    const pt = (x) => x.split(/\s+/).map(Number), k = KINDS[c[2]] || c[2];
    out.push({ name: c[1], kind: k.startsWith('montée') ? 'montee' : k === 'chemin' ? 'chemin' : 'paves', paved: k === 'montée pavée', len: +c[3], avg: +c[4] || null, max: +c[5] || null, stars: +c[6] || 0, a: pt(c[7]), b: pt(c[8]) });
  }
  return out;
}

/** Lieux dont le nom est redit au pied, et ceux que l'on annonce dès le départ. */
const notable = (p) => p.told || p.stars >= 4 || (p.kind === 'montee' && p.len * (p.avg || 0) >= 30000);
const major = (p) => p.stars >= 5 || (p.kind === 'montee' && p.len * (p.avg || 0) >= (p.told ? 50000 : 80000)) || (p.told && (p.paved || (p.avg || 0) > 8 || p.kind === 'chemin'));

/** Remplit scenes, places et women (identifiant d'une réplique → la même, dite dans une course de femmes) à partir des fichiers {nom: texte}. */
export function build(files, scenes, places, women) {
  const pairs = new Map(sections(files[WOMEN]).flatMap(([, list]) => list));
  const add = (key, ex, n, place) => {
    const lines = ex.map((raw) => {
      const say = (x) => parse(fill(x, n, place)), r = say(raw);
      if (pairs.has(raw)) women.set(r.id, say(pairs.get(raw)));
      return r;
    });
    if (ex.races) lines.races = ex.races;
    (scenes[key] || (scenes[key] = [])).push(lines);
  };
  const forms = {};
  for (const f of TEXTS) for (const [title, list] of sections(files[f])) {
    const [key, vals] = title.split(' — n = ');
    if (key.startsWith('lieu.')) { forms[key.slice(5)] = list; continue; }
    if (!vals) { for (const ex of list) add(key, ex); continue; }
    for (const v of vals.trim().split(/\s+/)) for (const ex of list) add(key.replace('{n}', v), ex, +v);
  }
  const tales = new Map(sections(files[TALES]));
  for (const [name, list] of tales) for (const ex of list) add('recit|' + name, ex);
  for (const f of TABLES) for (const p of readPlaces(files[f])) {
    p.told = tales.has(p.name); p.notable = notable(p); p.major = major(p);
    places.push(p);
    // une formule par lieu, toujours la même : une seule phrase à enregistrer
    const say = (what) => { const key = `${what}|${p.name}`; if (scenes[key]) return; const L = forms[`${what}.${p.kind === 'montee' ? 'montee' : 'secteur'}`]; add(key, L[hash(p.name) % L.length], 0, p.name); };
    say('annonce'); if (p.notable) say('pied'); if (p.major) say('phare');
  }
}

/** Clé → échanges → répliques {id, voice, hot, text} ; ex.races : les seules épreuves où l'échange se dit. */
export const SCENES = {};
/** Échanges de la clé que l'on peut dire pendant l'épreuve race (« tdf », « pr »… ; '' : un autre parcours) : pas d'anecdote sur une autre course. */
export const scenesFor = (key, race) => (SCENES[key] || []).filter((ex) => !ex.races || ex.races.includes(race));
/** Lieux connus (cols, côtes, secteurs). */
export const PLACES = [];
/** Répliques au féminin : identifiant de la réplique ordinaire → celle d'une course de femmes. */
export const FEMININE = new Map();

/** Valeurs n pour lesquelles il existe une clé « prefix.n », dans l'ordre croissant. */
const known = new Map();
export function valuesOf(prefix) {
  if (!known.has(prefix)) { const L = Object.keys(SCENES).filter((k) => k.startsWith(prefix + '.')).map((k) => Number(k.slice(prefix.length + 1))).filter(Number.isFinite).sort((a, b) => a - b); if (!L.length) return L; known.set(prefix, L); }
  return known.get(prefix);
}
/** Clé « prefix.n » dont la valeur est la plus proche de v, à tol près (part de v) ; null si aucune ne convient. */
export function near(prefix, v, tol = 0.08) {
  let best = null;
  for (const n of valuesOf(prefix)) if (best === null || Math.abs(n - v) < Math.abs(best - v)) best = n;
  return best !== null && Math.abs(best - v) <= tol * v + 1e-9 ? `${prefix}.${best}` : null;
}

/* ---------- les lieux du savant : seuls les fichiers que le parcours touche sont lus ---------- */
const read = (f, dir = DIR) => (node ? import('node:fs/promises').then((fs) => fs.readFile(new URL(dir + f, import.meta.url), 'utf8'))
  : fetch(new URL(dir + f, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${f} : ${r.status}`); return r.text(); }));
const CULTURE = new Map();
/** Fiches des lieux [{name, lat, lon, r, grave…}] à portée du cadre [sud, ouest, nord, est] (sans cadre : toutes) ; leurs phrases entrent dans SCENES. */
export async function loadCulture(box) {
  const index = JSON.parse(await read('culture/index.json', BASE)), out = [];
  for (const f of Object.keys(index)) {
    if (box && !meets(box, index[f])) continue;
    if (!CULTURE.has(f)) {
      const spots = readSpots(await read('culture/' + f));
      for (const p of spots) SCENES[keyOf(p)] = p.list.map((ex) => { const lines = ex.map(parse); if (ex.races) lines.races = ex.races; return lines; });
      CULTURE.set(f, spots);
    }
    out.push(...CULTURE.get(f));
  }
  return out;
}

/* ---------- les coureurs par leur nom (commentaires/coureurs.md) : lus quand une course en a besoin ---------- */
let riders = null;
/** Coureurs connus : Map nom → nombre d'histoires (les plus titrés en ont plusieurs) ; leurs phrases entrent dans SCENES : « coureur|Nom » (son histoire), « coureur.tete|Nom », « coureur.avec|Nom », « coureur.victoire|Nom ». */
export function loadRiders() {
  return riders || (riders = read('coureurs.md').then((md) => {
    const names = new Map();
    for (const [title, list] of sections(md)) {
      const [, name, what] = /^(.+?)(\.(?:tete|avec|victoire))?$/.exec(title); if (!what) names.set(name, list.length);
      SCENES[`coureur${what || ''}|${name}`] = list.map((ex) => { const lines = ex.map(parse); if (ex.races) lines.races = ex.races; return lines; });
    }
    return names;
  }, (e) => { riders = null; throw e; }));
}

/* ---------- les voix de l'entraînement (commentaires/entrainement.md) : lues quand une séance commence ---------- */
let coach = null;
/** Leurs phrases entrent dans SCENES, clés « seance.… » ; rend true. */
export function loadCoach() {
  return coach || (coach = read('entrainement.md').then((md) => {
    for (const [title, list] of sections(md)) {
      const [key, vals] = title.split(' — n = ');
      for (const v of vals ? vals.trim().split(/\s+/) : [0]) SCENES['seance.' + key.replace('{n}', v)] = list.map((ex) => ex.map((raw) => parse(fill(raw, +v))));
    }
    return true;
  }, (e) => { coach = null; throw e; }));
}

const node = typeof process !== 'undefined' && process.versions && process.versions.node && typeof document === 'undefined';
async function load() {
  const files = {};
  await Promise.all(FILES.map(async (f) => { files[f] = await read(f); }));
  build(files, SCENES, PLACES, FEMININE);
}
/** Tenue quand les textes sont lus (true) ou introuvables (false). */
export const ready = load().then(() => true, (e) => { if (node) throw e; console.warn('Commentaires indisponibles :', e.message); return false; });

/** La langue affichée a-t-elle ses voix ? (sons/voix/langues.json, tenu à jour par tools/voix.py) */
export const recorded = () => (EN ? read('langues.json', '../sons/voix/').then((t) => JSON.parse(t).includes('en'), () => false) : Promise.resolve(true));

/** Toutes les répliques, une fois chacune (enregistrement, essais). */
export function allLines() { const o = new Map(); for (const l of Object.values(SCENES)) for (const ex of l) for (const r of ex) o.set(r.id, r); for (const r of FEMININE.values()) o.set(r.id, r); return [...o.values()]; }
