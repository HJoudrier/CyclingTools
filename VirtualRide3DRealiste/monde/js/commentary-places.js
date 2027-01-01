/* Virtual Ride 3D Réaliste — les lieux du savant (calcul pur, testé sous Node) : lit commentaires/culture/*.md, et trouve sur le parcours les passages
   à portée de chaque lieu. Format : commentaires/LISEZMOI.md. */
import { sections } from './commentary-lines.js';

const RAD = Math.PI / 180, DEG = 111195;       // m par degré de latitude
/** Rayon (m) à partir duquel une fiche parle d'une région, et non d'un lieu. */
export const REGION = 8000;

/** Fiches d'un fichier : [{name, lat, lon, r (m), grave, sources, list (échanges bruts)}]. */
export function readSpots(md) {
  const at = new Map(); let name = null;
  for (const l of md.split(/\r?\n/)) {
    if (l.startsWith('## ')) name = l.slice(3).trim();
    else if (name && l.startsWith('> ')) {
      const m = /^> (-?\d+\.\d+) (-?\d+\.\d+)(?: · (\d+(?:\.\d+)?) km)?( · grave)?((?: · \[[^\]]+\]\(https:\/\/[^)\s]+\))+)$/.exec(l.trim());
      if (!m) throw new Error('fiche mal écrite : ' + name + ' ' + l);
      at.set(name, { name, lat: +m[1], lon: +m[2], r: 1000 * (m[3] || 3), grave: !!m[4], sources: [...m[5].matchAll(/\((https:[^)]+)\)/g)].map((x) => x[1]) });
    }
  }
  return sections(md).map(([n, list]) => { if (!at.has(n)) throw new Error('fiche sans coordonnées : ' + n); return { ...at.get(n), list }; });
}

/** Cadre [sud, ouest, nord, est] où l'un des lieux est à portée. */
export function frame(spots) {
  const B = [90, 180, -90, -180], k = (x) => Math.round(x * 1000) / 1000;
  for (const p of spots) { const a = p.r / DEG, o = a / Math.cos(p.lat * RAD); B[0] = Math.min(B[0], p.lat - a); B[1] = Math.min(B[1], p.lon - o); B[2] = Math.max(B[2], p.lat + a); B[3] = Math.max(B[3], p.lon + o); }
  return B.map(k);
}
export const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
/** Cadre du parcours ; pts : [{lat, lon}]. */
export const frameOf = (pts) => pts.reduce((B, p) => [Math.min(B[0], p.lat), Math.min(B[1], p.lon), Math.max(B[2], p.lat), Math.max(B[3], p.lon)], [90, 180, -90, -180]);

/** Passages du parcours (js/commentary-course.js, profile) à portée des lieux, dans l'ordre : [{key, region, grave, s0, s1}] ; S : indice du profil → abscisse du monde. */
export function passages(P, spots, S) {
  const out = [];
  for (const p of spots) {
    const c = Math.cos(p.lat * RAD); let i0 = -1;
    for (let i = 0; i <= P.n; i++) {
      const on = i < P.n && DEG * Math.hypot(P.lat[i] - p.lat, (P.lon[i] - p.lon) * c) <= p.r;
      if (on && i0 < 0) i0 = i;
      else if (!on && i0 >= 0) { out.push({ key: keyOf(p), region: p.r >= REGION, grave: p.grave, s0: S(i0), s1: S(i - 1) }); i0 = -1; }
    }
  }
  return out.sort((a, b) => a.s0 - b.s0);
}
export const keyOf = (p) => (p.grave ? 'lieu.grave|' : 'lieu|') + p.name;

/* ---------- nombres dits en toutes lettres (vérification des sources) ---------- */
const N = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
/** Nombres de 13 et plus écrits en toutes lettres dans une phrase (« mille trois cent trente-six » → 1336). */
export function numbersIn(text) {
  const out = []; let total = 0, part = 0, on = false;
  const end = () => { if (on && total + part > 12) out.push(total + part); total = part = 0; on = false; };
  for (const w of text.toLowerCase().replace(/([.,;:!?»])/g, ' | ').split(/[\s\-'’«]+/)) {
    if (w === 'mille') { total += (part || 1) * 1000; part = 0; on = true; }
    else if (w === 'cent' || w === 'cents') { part = (part || 1) * 100; on = true; }
    else if ((w === 'vingt' || w === 'vingts') && part % 100 === 4) { part += 76; on = true; }
    else if (w in N) { if (!((w === 'un' || w === 'une') && !on)) { part += N[w]; on = true; } else end(); }
    else if (w !== 'et' || !on) end();
  }
  end(); return out;
}
