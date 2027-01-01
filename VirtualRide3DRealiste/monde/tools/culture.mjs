/* Les lieux du savant (commentaires/culture/*.md). Lancé à la main, avec le réseau pour --etape et --verifier (fr.wikipedia.org : une demande à la fois, espacées).
     node tools/culture.mjs                        refait commentaires/culture/index.json (cadre géographique de chaque fichier)
     node tools/culture.mjs --etape tdf-2025-16    articles de Wikipédia le long du parcours : kilomètre, distance à la route, longueur
     node tools/culture.mjs --article "Titre"      texte d'un article (pour écrire à partir de lui)
     node tools/culture.mjs --verifier [fichier]   les années et les nombres dits figurent-ils dans la source ? */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSpots, frame, numbersIn } from '../js/commentary-places.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, '..', 'commentaires', 'culture'), DATA = path.join(HERE, '..', '..', '..', 'Commun', 'donnees', 'world-tour');
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const RAD = Math.PI / 180;

async function wiki(params, host = 'fr.wikipedia.org') {
  const u = `https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  for (let k = 0; k < 6; k++) {
    const r = await fetch(u, { headers: { 'User-Agent': 'places-reader/1.0 (offline notes)' } });
    if (r.ok) { const j = await r.json(); if (!j.error) { await wait(1200); return j; } if (j.error.code !== 'maxlag') throw new Error(j.error.info); }
    else if (r.status !== 429 && r.status < 500) throw new Error(`Wikipédia : ${r.status}`);
    await wait(Math.max(10, Number(r.headers.get('retry-after')) || 0) * 1000 * (k + 1));
  }
  throw new Error('Wikipédia ne répond pas');
}

/** Texte brut d'un article. */
export async function article(title, host) {
  const p = (await wiki({ action: 'query', prop: 'extracts', explaintext: '1', redirects: '1', titles: title }, host)).query.pages[0];
  return p.extract || '';
}

function track(id) {
  const g = { PYR: {} }, text = fs.readFileSync(path.join(DATA, id + '.js'), 'utf8');
  new Function('PYR', text)(g.PYR);
  // même codage que Commun/js/jeu/world-tour.js : écarts de latitude, longitude, altitude
  const src = fs.readFileSync(path.join(HERE, '..', '..', '..', 'Commun', 'js', 'jeu', 'world-tour.js'), 'utf8'), a = src.indexOf('function decode('), b = src.indexOf('function cumul(');
  const pts = new Function(src.slice(a, b).replace(/\/\*[\s\S]*$/, '') + '\nreturn decode;')()(g.PYR.wtData[id].pts);
  let d = 0; return pts.map((p, i) => { if (i) { const q = pts[i - 1]; d += 6371 * RAD * Math.hypot(p[0] - q[0], (p[1] - q[1]) * Math.cos(p[0] * RAD)); } return { lat: p[0], lon: p[1], km: d }; });
}

/** Articles à moins de 6 km de la route : kilomètre, distance, coordonnées, longueur de l'article (les plus longs ont le plus à raconter). */
async function stage(id) {
  const T = track(id), end = T.at(-1).km, seen = new Map();
  for (let km = 0; km < end + 9; km += 14) {
    const c = T.reduce((a, b) => (Math.abs(b.km - km) < Math.abs(a.km - km) ? b : a));
    const q = (await wiki({ action: 'query', generator: 'geosearch', ggscoord: `${c.lat}|${c.lon}`, ggsradius: '10000', ggslimit: '500', prop: 'info|coordinates', colimit: '500' })).query;
    for (const g of (q && q.pages) || []) {
      if (seen.has(g.title) || !g.coordinates) continue;
      const { lat, lon } = g.coordinates[0]; let best = null;
      for (const t of T) { const e = 111.19 * Math.hypot(t.lat - lat, (t.lon - lon) * Math.cos(t.lat * RAD)); if (!best || e < best.e) best = { e, km: t.km }; }
      seen.set(g.title, { title: g.title, lat, lon, kb: g.length / 1000, ...best });
    }
  }
  console.log(`${id} : ${end.toFixed(1)} km`);
  for (const s of [...seen.values()].filter((x) => x.e < 6).sort((a, b) => a.km - b.km)) console.log(`${s.km.toFixed(0).padStart(4)} km  à ${s.e.toFixed(1)} km  ${s.lat.toFixed(4)} ${s.lon.toFixed(4)}  ${s.kb.toFixed(0).padStart(3)} ko  ${s.title}`);
}

const files = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort() : []);
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

async function check(only) {
  let bad = 0;
  for (const f of files().filter((x) => !only || x === only)) for (const p of readSpots(read(f))) {
    let text = '';
    for (const u of p.sources) { const url = new URL(u); text += ' ' + await article(decodeURIComponent(url.pathname.replace('/wiki/', '')).replace(/_/g, ' '), url.hostname); }
    const have = new Set((text.replace(/(\d)[\s\u00a0\u202f](?=\d{3}\b)/g, '$1').match(/\d+/g) || []).map(Number));
    for (const ex of p.list) for (const raw of ex) for (const n of numbersIn(raw)) if (!have.has(n)) { bad++; console.log(`${f} · ${p.name} : ${n} n'est pas écrit en chiffres dans la source\n    ${raw}`); }
  }
  console.log(bad ? `${bad} nombre(s) à vérifier à la main` : 'tous les nombres dits sont dans les sources');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, arg] = process.argv.slice(2);
  if (what === '--etape') await stage(arg);
  else if (what === '--article') console.log(await article(arg));
  else if (what === '--verifier') await check(arg);
  else { const index = Object.fromEntries(files().map((f) => [f, frame(readSpots(read(f)))])); fs.writeFileSync(path.join(DIR, 'index.json'), JSON.stringify(index, null, 1) + '\n'); console.log(Object.keys(index).length + ' fichier(s) dans l\'index'); }
}
