/* author : Hugo Joudrier-Faure */
/* Les épreuves World Tour de 2025 et 2026 : calendriers (Commun/donnees/world-tour/index.js, et femmes.js pour les épreuves féminines) et étapes (un fichier par étape, lu quand on la choisit).
 * Une étape devient un parcours comme les autres ({ id: 'wt:tdf-2025-16', name, data, wt }) : tracé, secteurs pavés ou de terre, sprints, côtes classées
 * et météo relevée le jour de la course, aux heures de course. L'étape choisie est gardée sur l'appareil : l'écran de course la retrouve sans rien charger.
 * « wt:tdf-2025-16@20 » : les vingt derniers kilomètres seulement.
 *
 * Les fichiers de données sont fabriqués par PaceYourRide/tools/world-tour (sources et méthode dans son README.md).
 * Sans page (Node) : tout sauf load(). */
(function (PYR) {
  'use strict';

  const KEY = 'paceyourride.wt.v1', DIR = 'Commun/donnees/world-tour/';
  const VITESSE = 41 / 3.6;                          // m/s : allure moyenne d'une course, pour l'heure de passage au départ d'un final
  const FINALS = [50, 20];                           // km : finals proposés
  const MOIS = [trad('janvier'), trad('février'), trad('mars'), trad('avril'), trad('mai'), trad('juin'), trad('juillet'), trad('août'), trad('septembre'), trad('octobre'), trad('novembre'), trad('décembre')];
  const TYPES = { plat: trad('plate'), vallonne: trad('vallonnée'), montagne: trad('de montagne') };
  const FIELDS = ['T', 'rh', 'p', 'rain', 'ws', 'wd', 'gust'];

  /* ---------- calendrier ---------- */

  const seasons = () => (PYR.wtIndex ? Object.keys(PYR.wtIndex.saisons).map(Number).sort() : []);
  /** Les épreuves d'une saison ; women : celles des femmes (leur identifiant est celui des hommes suivi de « f », et elles portent f: 1). */
  const races = (year, women) => (PYR.wtIndex && ((women ? PYR.wtIndex.femmes : PYR.wtIndex.saisons) || {})[year]) || [];
  const everyRace = (year) => races(year).concat(races(year, true));
  const race = (year, id) => everyRace(year).find((r) => r.id === id) || null;
  const stageKey = (year, r, e) => `${r.id}-${year}` + (e.n === null ? '' : `-${e.n}`);
  /** Une étape se joue quand on a son tracé (elle porte alors un petit profil). */
  const playable = (e) => !!e.p;
  const isTour = (r) => r.etapes.length > 1 || r.de !== r.a;

  let byKey = null;
  /** { year, race, stage } d'une clé « tdf-2025-16 », ou null. */
  function lookup(key) {
    if (!byKey && PYR.wtIndex) {
      byKey = new Map();
      for (const y of seasons()) for (const r of everyRace(y)) for (const e of r.etapes) byKey.set(stageKey(y, r, e), { year: y, race: r, stage: e });
    }
    return (byKey && byKey.get(key)) || null;
  }

  const day = (iso, year) => { const [y, m, d] = iso.split('-').map(Number); return (d === 1 && trad.langue === 'fr' ? '1er' : d) + ' ' + MOIS[m - 1] + (year ? ' ' + y : ''); };
  /** « 5 au 27 juillet », « 9 mai au 1er juin », « 22 mars ». */
  function dates(r) {
    if (r.de === r.a) return day(r.de);
    return r.de.slice(5, 7) === r.a.slice(5, 7) ? trad`${day(r.de).split(' ')[0]} au ${day(r.a)}` : trad`${day(r.de)} au ${day(r.a)}`;
  }
  const kind = (e) => (e.c === 'eq' ? trad('contre-la-montre par équipes') : e.c ? trad('contre-la-montre') : e.t ? trad`étape ${TYPES[e.t]}` : '');
  const stageNo = (e) => (e.n === null ? '' : e.n === 0 ? 'Prologue' : trad`Étape ${e.n}`);
  const nb = (x) => String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, trad.langue === 'fr' ? ' ' : ',');
  /** Météo en bref : « 27 à 34 °C, sec, vent 15 km/h ». */
  function sky(e) {
    if (!e.w) return '';
    const [lo, hi, mm, wind] = e.w;
    return (lo === hi ? `${hi} °C` : trad`${lo} à ${hi} °C`) + ', ' + (mm < 0.2 ? trad('sec') : mm < 1.5 ? trad('quelques gouttes') : mm < 6 ? trad('pluie') : trad('forte pluie')) + trad`, vent ${wind} km/h`;
  }
  const size = (e) => `${trad.virgule(Math.round(e.km * 10) / 10)} km` + (e.up ? trad`, ${nb(e.up)} m à grimper` : '');
  /** Altitudes relatives (0 à 1) du petit profil de l'index. */
  /** Sprints et côtes d'une étape, pour sa carte : [{ kind: 's' | 'hc' | '1'…'4', x (0 à 1) }], sans lire son fichier (champ q du calendrier, écrit par tools/world-tour/reperes.js). */
  const marks = (e) => String(e.q || '').split(' ').filter(Boolean).map((t) => ({ kind: t[0] === 'h' ? 'hc' : t[0], x: Number(t.slice(1)) / 1000 }));
  /** Le contraire de marks, d'après le fichier de l'étape ; les lignes à part, sans points, n'y sont pas. */
  function pack(raw, info) {
    const d = cumul(decode(raw.pts)), L = d[d.length - 1] / 1000;
    return build(raw, info).data.checkpoints.filter((c) => c.type !== 'finish' && !c.hors).map((c) => (c.type === 'sprint' ? 's' : c.cat[0]) + Math.round(1000 * Math.min(1, c.km / L))).join(' ');
  }
  const spark = (e) => Array.from(e.p || '', (c) => (c === ']' ? 44 : c.charCodeAt(0) - 48) / 62);

  /* ---------- lecture d'une étape ---------- */

  /** Tracé codé (différences en 1e-5 degré et en décimètres) → [[lat, lng, altitude]…]. */
  function decode(txt) {
    const out = [], a = [0, 0, 0];
    for (let i = 0; i < txt.length;) {
      for (let c = 0; c < 3; c++) {
        let v = 0, m = 1, b;
        do { b = txt.charCodeAt(i++) - 63; v += (b & 31) * m; m *= 32; } while (b >= 32);
        a[c] += v % 2 ? -(v + 1) / 2 : v / 2;
      }
      out.push([a[0] / 1e5, a[1] / 1e5, a[2] / 10]);
    }
    return out;
  }

  const rad = Math.PI / 180;
  function cumul(pts) {
    const d = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], x = (b[1] - a[1]) * rad * Math.cos((a[0] + b[0]) / 2 * rad), y = (b[0] - a[0]) * rad;
      d.push(d[i - 1] + 6371008.8 * Math.sqrt(x * x + y * y));
    }
    return d;
  }
  function pointAt(pts, d, s) {
    let a = 0, b = d.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (d[m] <= s) a = m; else b = m; }
    const k = d[b] > d[a] ? Math.max(0, Math.min(1, (s - d[a]) / (d[b] - d[a]))) : 0;
    return [0, 1, 2].map((c) => pts[a][c] + (pts[b][c] - pts[a][c]) * k);
  }

  /** Côtes et sprints placés par le jeu quand on n'a pas trouvé ceux de la course : les huit côtes les plus dures au plus, `ns` sprints sur du plat. « est » : position estimée. */
  function guess(pts, d, koms, ns) {
    if (!PYR.classif) return [];
    const L = d[d.length - 1], step = 25, n = Math.floor(L / step) + 1, ele = Array.from({ length: n }, (_, i) => pointAt(pts, d, i * step)[2]), all = PYR.classif.findClimbs(ele, step);
    return (koms ? all.filter((c) => c.cat).sort((a, b) => b.fiets - a.fiets).slice(0, 8).map((c) => ({ type: 'kom', km: c.end / 1000, startKm: c.start / 1000, cat: c.cat, est: true })) : [])
      .concat(PYR.classif.placeSprints(ele, step, all, ns).map((s) => ({ type: 'sprint', km: s / 1000, est: true })));
  }

  /**
   * Lignes d'une étape. raw.cotes : [[nom, pied, sommet, catégorie, 1 si la position est estimée, points, primes]…] (vide : pas de côte classée ce jour-là) ;
   * raw.sprints : [km | [km, nom, 1 si estimée, genre]…] ; raw.bar : barèmes de la course, points (p) et primes en euros (e), par genre de ligne :
   * s (sprint), rb (sprint qui ne compte pas pour les points), f (arrivée), hc, 1, 2, 3, 4. Ce qui manque reste inconnu : le barème du jeu, et aucune prime.
   */
  function linesOf(raw, info, pts, d) {
    const bar = raw.bar || {}, tour = !info.stage.c && info.race && isTour(info.race);
    const give = (c, b, p, e) => { if (p || (b && b.p)) c.pts = p || b.p; if (e || (b && b.e)) c.eur = e || b.e; return c; };
    const koms = (raw.cotes || []).map((c) => { const cat = String(c[3]).toLowerCase(), o = { type: 'kom', name: c[0], km: c[2], startKm: c[1], cat }; if (c[4]) o.est = true; return give(o, bar[cat], c[5], c[6]); });
    const sprints = (raw.sprints || []).map((x) => {
      const [km, name, est, k] = Array.isArray(x) ? x : [x], o = { type: 'sprint', km };
      if (name) o.name = name;
      if (est) o.est = true;
      if (k === 'rb') o.hors = true;
      return give(o, bar[k || 's']);
    });
    const more = tour && (!raw.cotes || !raw.sprints) ? guess(pts, d, !raw.cotes, raw.sprints ? 0 : raw.ns || 1).map((c) => give(c, bar[c.type === 'kom' ? c.cat : 's'])) : [];
    return koms.concat(sprints, more);
  }

  /** Relevé météo d'une étape → météo d'un parcours (state.weather), pour le tracé qui commence à `from` m. */
  function weatherOf(wx, pts, d, from) {
    const L = d[d.length - 1], S = wx.s, keep = S.map((s, k) => k).filter((k) => S[k] > from + 500), st = [], cols = {};
    for (const f of FIELDS) cols[f] = [];
    const add = (s, row) => { const p = pointAt(pts, d, Math.min(L, s)); st.push({ s: Math.round(s - from), lat: p[0], lng: p[1], ele: Math.round(p[2]) }); for (const f of FIELDS) cols[f].push(row(f)); };
    const b = Math.max(1, S.findIndex((s) => s > from)), a = b - 1, k = (from - S[a]) / (S[b] - S[a]);
    add(from, (f) => wx[f][a].map((x, h) => (f === 'wd' ? (k < 0.5 ? x : wx[f][b][h]) : x + (wx[f][b][h] - x) * k)));
    for (const q of keep) add(S[q], (f) => wx[f][q].slice());
    const start = wx.start + Math.round(from / VITESSE / 300) * 300;
    const snapshot = Object.assign({ v: 1, start, off: wx.off, t0: wx.t0, n: wx.n, stations: st }, cols);
    return { enabled: true, source: 'api', startAt: new Date((start + wx.off) * 1000).toISOString().slice(0, 16), snapshot, utcOffset: wx.off, fetchedAt: 0, fetchedFor: '', custom: { baseT: 20, temp: [], rain: [] } };
  }

  /** Parcours complet d'une étape, ou de ses `final` derniers kilomètres. `raw` : contenu du fichier de l'étape. */
  function build(raw, info, final) {
    const all = decode(raw.pts), D = cumul(all), L = D[D.length - 1];
    const from = final && final * 1000 < L - 1000 ? L - final * 1000 : 0, r3 = (x) => Math.round(x * 1000) / 1000;
    const pts = from ? [pointAt(all, D, from)].concat(all.filter((p, i) => D[i] > from + 1)) : all;
    const km0 = from / 1000, km = (L - from) / 1000;
    const cps = linesOf(raw, info, all, D)
      .filter((c) => c.km > km0 + 0.2 && c.km <= L / 1000 + 0.05).sort((a, b) => a.km - b.km)
      .map((c, i) => Object.assign({ id: 'wt' + i }, c, { km: r3(Math.min(km, c.km - km0)) }, c.type === 'kom' ? { startKm: r3(Math.max(0, c.startKm - km0)) } : {}));
    const f = raw.bar && raw.bar.f;
    if (f) cps.push(Object.assign({ id: 'wtf', type: 'finish', km: r3(km) }, f.p ? { pts: f.p } : {}, f.e ? { eur: f.e } : {}));
    const surfaces = (raw.secteurs || []).filter((s) => s[1] > km0 + 0.05).map((s) => ({ id: 'wt' + s[0], startKm: r3(Math.max(0, s[0] - km0)), endKm: r3(Math.min(km, s[1] - km0)), surface: s[2] }));
    const name = title(info) + (from ? trad`, ${final} derniers km` : '');
    const data = Object.assign(PYR.libCache ? PYR.libCache.routeFromPoints(name, pts) : { route: { name, points: pts } }, { surfaces, checkpoints: cps });
    if (raw.wx) data.weather = weatherOf(raw.wx, all, D, from);
    return { id: `wt:${raw.id}` + (from ? `@${final}` : ''), name, savedAt: 0, data, wt: { key: raw.id, final: from ? final : 0, approx: !!(raw.wx && raw.wx.approx) } };
  }

  /** « Tour de France 2025, étape 16 : Montpellier – Mont Ventoux », « Paris – Roubaix 2025 ». */
  function title(info) {
    const { race: r, year, stage: e } = info;
    return `${r.nom} ${year}` + (e.n === null ? '' : `, ${stageNo(e).toLowerCase()}` + (e.v ? trad` : ${e.v}` : ''));
  }

  /* ---------- étape choisie, gardée sur l'appareil ---------- */

  let kept = null;                                   // fichier de la dernière étape lue
  function saved() {
    if (kept) return kept;
    try { kept = JSON.parse(localStorage.getItem(KEY)); } catch (e) { kept = null; }
    return kept;
  }
  function keep(raw) {
    const info = lookup(raw.id);
    kept = Object.assign({}, raw, info ? { info: { year: info.year, race: Object.assign({ id: info.race.id, nom: info.race.nom, de: info.race.de, a: info.race.a, etapes: [] }, info.race.f ? { f: 1 } : {}), stage: info.stage } } : {});
    memo = {};
    try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) { /* stockage plein ou indisponible : l'étape vaut pour cette page */ }
    return kept;
  }

  let memo = {};
  const parse = (id) => { const m = /^wt:([a-z0-9]+-\d{4}(?:-\d+)?)(?:@(\d+))?$/.exec(String(id || '')); return m ? { key: m[1], final: Number(m[2]) || 0 } : null; };
  /** Le parcours d'un identifiant « wt:… », s'il est l'étape gardée (ou déjà lue dans cette page) ; sinon null. */
  function item(id) {
    const q = parse(id);
    if (!q) return null;
    const raw = (PYR.wtData && PYR.wtData[q.key]) || saved();
    if (!raw || raw.id !== q.key || typeof raw.pts !== 'string') return null;
    if (!memo[id]) {
      const info = lookup(q.key) || raw.info;
      if (!info) return null;
      memo[id] = build(raw, info, q.final);
    }
    return memo[id];
  }

  /** Le même parcours, même si son nom a été enregistré dans l'autre langue : ses majuscules et ses chiffres ne changent pas. */
  const memeNom = (a, b) => a === b || [a, b].map((x) => String(x || '').replace(/[^A-ZÀ-Ý0-9]/g, '')).every((x, i, l) => x && x === l[0]);

  /** Vrai si la partie en cours est une épreuve courue avec sa météo : le paysage prend la saison de ce jour-là (view3d.js). */
  function onRaceDay() {
    const p = PYR.partie && PYR.partie.read(), it = p && p.wx !== 'jeu' && item(p.route), r = PYR.store && PYR.store.state && PYR.store.state.route;
    return !!(it && r && memeNom(r.name, it.name));
  }

  /** Épreuve de la partie en cours (« pr », « tdf »…), avec sa météo ou non : la vue 3D lui donne ses couleurs ; '' : un autre parcours. */
  const raceId = () => stageId().replace(/-\d{4}(-\d+)?$/, '');
  /** La même avec son année et son étape (« pr-2026 », « tdf-2025-16 ») : la vue 3D y cherche le paysage réel (Commun/donnees/paysages/). */
  function stageId() {
    const p = PYR.partie && PYR.partie.read(), q = p && parse(p.route), it = q && item(p.route), r = PYR.store && PYR.store.state && PYR.store.state.route;
    return it && r && memeNom(r.name, it.name) ? q.key : '';
  }

  /** L'étape gardée sur l'appareil peut dater d'avant une mise à jour du site : relit son fichier. Renvoie vrai s'il a changé (promesse) ; sans réseau, rien ne bouge. */
  async function refresh(key) {
    const k = saved();
    if (!k || k.id !== key || (PYR.wtData && PYR.wtData[key])) return false;
    const old = JSON.stringify(k);
    try { await read(key); } catch (e) { return false; }
    keep(PYR.wtData[key]);
    return JSON.stringify(PYR.wtData[key]) !== old;
  }

  const wait = {};
  /** Lit le fichier d'une étape et la garde sur l'appareil (look : la regarder sans la choisir, celle de la partie reste gardée). Renvoie l'identifiant du parcours (promesse). */
  function load(key, look) {
    const have = PYR.wtData && PYR.wtData[key], k = saved();
    if (have || (k && k.id === key)) { if (have && !look) keep(have); return Promise.resolve('wt:' + key); }
    return read(key).then(() => { if (!look) keep(PYR.wtData[key]); return 'wt:' + key; });
  }
  /** Le fichier d'une étape, lu une seule fois (promesse). */
  function read(key) {
    if (!wait[key]) {
      wait[key] = new Promise((ok, no) => {
        const s = document.createElement('script');
        s.src = PYR.root + DIR + key + '.js';
        s.onload = () => { const raw = PYR.wtData && PYR.wtData[key]; if (raw) ok(raw); else no(new Error(trad("Le fichier de l'étape est illisible."))); };
        s.onerror = () => { delete wait[key]; s.remove(); no(new Error(trad("L'étape n'a pas pu être lue : vérifie ta connexion."))); };
        document.head.appendChild(s);
      });
    }
    return wait[key];
  }

  PYR.worldTour = { KEY, DIR, FINALS, MOIS, seasons, races, everyRace, race, stageKey, lookup, playable, isTour, day, dates, kind, stageNo, sky, size, spark, marks, pack, title, decode, build, item, load, refresh, keep, parse, onRaceDay, raceId, stageId };
})(globalThis.PYR = globalThis.PYR || {});
