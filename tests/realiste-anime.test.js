/* author : Hugo Joudrier-Faure */
/* Tests du style « animé » de Virtual Ride 3D Réaliste : choix du style, palette qui suit l'heure et le temps, réglages sur PC, ciel peint
 * et coureurs à facettes. Ce fichier charge les modules dans ce style ; les autres tests les chargent dans le style réaliste. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = async (f) => {
  const keep = [globalThis.location, globalThis.document];
  globalThis.location = { search: '?style=anime' }; globalThis.document = { documentElement: { dataset: { styles: '' } } };
  try { await import(pathToFileURL(path.join(MONDE, 'style.js')).href); } finally { [globalThis.location, globalThis.document] = keep; }
  return import(pathToFileURL(path.join(MONDE, f)).href);
};

test('animé : l\'adresse passe avant le choix enregistré ; sans choix ou avec une valeur inconnue, le réaliste', async () => {
  const { chooseStyle, ANIME, STYLES } = await imp('style.js');
  assert.equal(ANIME, true);
  assert.deepEqual(Object.keys(STYLES), ['realiste', 'anime']);
  assert.equal(chooseStyle('realiste', 'anime'), 'realiste');
  assert.equal(chooseStyle(null, 'anime'), 'anime');
  for (const x of [null, '', 'cartoon', 'toString']) assert.equal(chooseStyle(x, x), 'realiste');
});

test('animé : sur PC le moteur léger prend le relais avec plus de pixels ; Mobile et Portable gardent leurs réglages', async () => {
  const { QUALITY, settings, tier } = await imp('quality.js');
  for (const q of ['mobile', 'portable']) assert.equal(settings(q, true), QUALITY[q]);
  for (const q of Object.keys(QUALITY)) assert.equal(settings(q, false), QUALITY[q], 'le réaliste ne change pas');
  let px = QUALITY.portable.maxPx;
  for (const q of ['moyenne', 'haute', 'ultra']) {
    const S = settings(q, true);
    assert.ok(S.lite === 2 && S.msaa === 4 && S.fps === 60 && S.maxPx > px, q); px = S.maxPx;
    assert.equal(tier(S, ['m', 'h', 'u'], ['tel', 'por']), 'por');
    assert.equal(tier(S, ['m', 'h', 'u'], ['tel', 'por'], ['H', 'U']), { moyenne: 'por', haute: 'H', ultra: 'U' }[q], 'Haute et Ultra ont leurs réglages');
    assert.ok(!QUALITY[q].lite, 'la qualité d\'origine n\'est pas modifiée');
  }
  assert.equal(settings('inconnue', true), undefined);
  assert.equal(tier(QUALITY.haute, ['m', 'h', 'u'], ['tel', 'por'], ['H', 'U']), 'h', 'le réaliste ne lit pas les réglages peints');
  assert.equal(tier(QUALITY.portable, ['m', 'h', 'u'], ['tel', 'por'], ['H', 'U']), 'por');
});

const flat = (p) => [p.sun, p.rim, p.amb, p.haze, p.glow, p.top, p.low, p.gap, ...p.cl].flat();
const lum = (c) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];

test('animé : la palette glisse sans à-coup de la nuit au plein jour, et du beau temps à l\'orage', async () => {
  const { paletteFor } = await imp('anime.js');
  const smooth = (at, a, b, n) => {
    let last = flat(paletteFor(at(a)));
    for (let i = 1; i <= n; i++) {
      const p = paletteFor(at(a + (b - a) * i / n)), v = flat(p);
      v.forEach((x, k) => { assert.ok(Number.isFinite(x) && x >= 0 && x <= 1.5); assert.ok(Math.abs(x - last[k]) < 0.05, `saut de ${Math.abs(x - last[k]).toFixed(3)} à ${(a + (b - a) * i / n).toFixed(2)}`); });
      assert.ok(p.k > 1e-4 && p.k < 2e-3); last = v;
    }
  };
  smooth((el) => ({ el, moon: 0.8 }), -30, 75, 1050);
  smooth((over) => ({ el: 40, over, storm: over }), 0, 1, 100);
  smooth((snow) => ({ el: 20, over: 1, storm: 0.3, snow }), 0, 1, 60);
});

test('animé : la lumière s\'éteint quand la lune prend la place du soleil ; nuit, orage, neige et éclair ont leur clarté', async () => {
  const { paletteFor } = await imp('anime.js');
  assert.ok(lum(paletteFor({ el: -1.7, moon: 1 }).sun) < 1e-6, 'pas d\'ombre qui saute d\'un astre à l\'autre');
  assert.equal(lum(paletteFor({ el: -20, moon: 0 }).sun), 0, 'nuit sans lune');
  assert.ok(lum(paletteFor({ el: -20, moon: 1 }).sun) > 0.05);
  const day = paletteFor({ el: 40 }), night = paletteFor({ el: -20 }), storm = paletteFor({ el: 40, over: 0.7, storm: 1 }), snow = paletteFor({ el: 40, over: 1, storm: 0.3, snow: 1 });
  assert.ok(lum(night.amb) < 0.35 * lum(day.amb) && night.night > 0.9 && day.night === 0);
  assert.ok(lum(storm.haze) < lum(snow.haze) && lum(storm.sun) < 0.2 * lum(day.sun));
  assert.ok(night.amb[2] > night.amb[0], 'la nuit est bleue');
  assert.ok(lum(paletteFor({ el: 40, over: 0.7, storm: 1, flash: 1 }).amb) > 2 * lum(storm.amb));
});

test('animé : le contour lumineux est doré quand le soleil est bas, presque blanc à midi, bleu sous la lune, presque nul sous la pluie', async () => {
  const { paletteFor, animeObject } = await imp('anime.js');
  const low = paletteFor({ el: 4 }).rim, noon = paletteFor({ el: 50 }).rim, moon = paletteFor({ el: -20, moon: 1 }).rim;
  assert.ok(low[0] > 1.4 * low[2], `doré : ${low}`);
  assert.ok(noon[0] < 1.25 * noon[2] && lum(noon) > 0.9, `presque blanc : ${noon}`);
  assert.ok(moon[2] > 1.5 * moon[0] && lum(moon) > 0.2, `bleu : ${moon}`);
  assert.equal(lum(paletteFor({ el: -20, moon: 0 }).rim), 0, 'rien sans lune');
  for (const s of [{ el: 40, over: 1, storm: 0.5 }, { el: 40, over: 1, storm: 1 }]) assert.ok(lum(paletteFor(s).rim) < 0.1 * lum(noon), 'ciel fermé');
  assert.ok(lum(paletteFor({ el: -1.7, moon: 1 }).rim) < 1e-6, 'éteint quand la lune prend la place du soleil');
  // chaque matière a sa force ; le décor, une force légère par défaut
  assert.ok(animeObject({ rim: '1.0' }).includes('* (1.0))') && animeObject().includes('* (0.12))'));
});

test('animé : le ciel n\'est repeint que si le temps change ; les nappes viennent avec le ciel couvert', async () => {
  const { AnimeSky } = await imp('anime-sky.js'), { WEATHER } = await imp('atmosphere.js');
  const P = Object.fromEntries(Object.entries(WEATHER).map(([k, w]) => [k, AnimeSky.plan(w)]));
  assert.deepEqual(Object.entries(P).filter(([, p]) => p.shut).map(([k]) => k), ['couvert', 'pluie', 'orage', 'neige']);
  assert.ok(P.nuageux.cov > P.soleil.cov, 'plus de cumulus par temps nuageux');
  // une image à la fois : un premier ciel entier, puis plus rien tant que rien ne change, puis une tranche par image et un fondu
  const T = await import('three'); let n = 0;
  const E = { Q: { lite: 1 }, target: (w, h) => ({ width: w, height: h, texture: {}, scissor: { set() {} }, dispose() {} }), pass: (f, u) => ({ uniforms: u, dispose() {} }), draw: () => { n++; }, prepareUnlit: (m) => m };
  const u = { uSun: { value: 0 }, uMoon: { value: 0 }, uMoonPhase: { value: 0 }, uSkyRot: { value: 0 } }, S = new AnimeSky(E, u), sun = new T.Vector3(0.5, 0.8, 0).normalize();
  assert.ok(S.rt[0].width <= 2048, 'limite des textures sur téléphone');
  S.update(0, WEATHER.soleil, sun, 3, true, 1); const full = n; assert.ok(full > 8);
  for (let i = 0; i < 200; i++) S.update(1 / 30, WEATHER.soleil, sun, 3, false, 1);
  assert.equal(n, full);
  S.update(1 / 30, WEATHER.orage, sun, 3, false, 1);
  for (let i = 0; i < 1000; i++) { const a = n; S.update(1 / 30, WEATHER.orage, sun, 3, false, 1); assert.ok(n - a <= 1); }
  assert.ok(n === 2 * full && S.have.shut === 1 && S.u.uAnMix.value.x === 0);
});

test('animé : le coureur à facettes a peu de triangles et garde sa taille, ses pièces, ses matières et son visage', async () => {
  const { facets, FACETS } = await imp('rider-facets.js'), B = await imp('body.js'), { standing } = await imp('rider-crowd.js');
  assert.ok(FACETS.face.cols.length === 10 && FACETS.face.rows.length === 13);
  const G = { frame: 'aero', wheels: 'c65', position: 'hoods', helmet: 'road', clothing: 'fitted', glasses: 'none', socks: 'classic', shoes: 'carbon', solid: true, face: true };
  const box = (g) => { g.computeBoundingBox(); return [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()]; };
  const regions = (g) => new Set(Array.from(g.index.array, (v) => Math.round(g.attributes.aRef.getW(v))));
  // arêtes bordées par plus de deux triangles, arêtes ouvertes
  const edges = (g) => { const E = new Map(), I = g.index.array; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], e = Math.min(a, b) * 1e6 + Math.max(a, b); E.set(e, (E.get(e) || 0) + 1); } const C = [...E.values()]; return { over: C.filter((c) => c > 2).length, open: C.filter((c) => c === 1).length }; };
  for (const [gear, want] of [[G, FACETS.tris], [{ ...G, sex: 'f', glasses: 'sport' }, FACETS.mid]]) {
    const src = B.buildBody(standing(0.185), gear, FACETS.body), g = facets(src, want), n = g.attributes.position.count, nt = g.index.count / 3;
    assert.ok(nt < 4500 && nt < 0.5 * src.index.count / 3, nt + ' triangles au lieu de ' + src.index.count / 3);
    assert.ok(g.index.array.every((v) => v < n));
    for (const [k, a] of Object.entries(g.attributes)) assert.ok(a.count === n && a.array.every(Number.isFinite), k);
    assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(src.attributes).sort());
    const a = box(src), b = box(g); a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 0.015, 'même encombrement'));
    assert.deepEqual(regions(g), regions(src), 'aucune pièce ne disparaît');
    const s = edges(src), e = edges(g); assert.ok(e.over <= s.over && e.open <= s.open, 'pas de trou ni de pli ajouté');
  }
});

test('animé : le ciel ne suit que la rotation de la caméra', async () => {
  // le dôme est posé sur la caméra juste avant le dessin : sa matrice a une image de retard, et tout décalage ferait sauter le ciel
  const { DOME_VERT } = await imp('anime-sky.js');
  assert.match(DOME_VERT, /projectionMatrix\s*\*\s*mat4\(mat3\(viewMatrix\)\)/);
  assert.doesNotMatch(DOME_VERT, /modelViewMatrix|modelMatrix/);
});

test('animé : arbres détaillés plus loin à chaque palier, imposteurs plus nets', async () => {
  const { PAINTED } = await imp('vegetation.js');
  assert.equal(PAINTED.length, 4, 'mobile, portable, PC, PC en Ultra');
  PAINTED.forEach((p, i) => {
    assert.ok(p.lod[0] < p.lod[1] && p.lod[1] < p.lod[2] && p.imp >= 128 && p.impN <= p.imp);
    if (i) assert.ok(p.lod.every((d, k) => d > PAINTED[i - 1].lod[k]) && p.imp > PAINTED[i - 1].imp);
  });
});

test('animé : dans un bois très dense, la portée des arbres détaillés se raccourcit, puis revient', async () => {
  const { reach } = await imp('vegetation.js');
  // triangles à peu près proportionnels à la surface couverte
  let k = 1; for (let i = 0; i < 200; i++) k = reach(k, 200000 * k * k, 95000);
  assert.ok(200000 * k * k <= 95000 && k > 0.55); const low = k;
  assert.equal(reach(k, 200000 * k * k, 95000), k, 'sans va-et-vient');
  for (let i = 0; i < 200; i++) k = reach(k, 20000 * k * k, 95000);
  assert.equal(k, 1); assert.ok(low < 1);
  assert.equal(reach(0.7, 1e9, undefined), 1, 'sans budget : la portée du palier');
});

test('animé : chaque système lourd a ses réglages Haute et Ultra', async () => {
  const fs = require('fs'), read = (f) => fs.readFileSync(path.join(MONDE, f), 'utf8');
  for (const f of ['grass', 'scatter', 'props-batch', 'build-stream', 'rider-crowd', 'lights', 'riders', 'shadows', 'vfx', 'water', 'weather']) assert.match(read(f + '.js'), /tier\([^;]*PAINTED/, f);
});

test('animé : traits de vitesse au sprint et en descente seulement, sans saut', async () => {
  const { speedLines } = await imp('feel-core.js');
  assert.equal(speedLines(0, false, 0), 0);
  assert.equal(speedLines(11, false, 0.6), 0, 'à 40 km/h sur le plat, rien');
  assert.ok(speedLines(15, true, 1) > 0.3, 'sprint');
  let last = 0;
  for (let v = 10; v <= 30; v += 0.25) { const k = speedLines(v, false, 0); assert.ok(k >= last && k <= 1 && k - last < 0.12); last = k; }
  assert.equal(last, 1);
});

test('animé : les traits de vitesse laissent le milieu de l\'image libre', async () => {
  const { ANIME_FAST, ANIME_FINAL } = await imp('anime.js');
  assert.match(ANIME_FAST, /fastLines/); assert.match(ANIME_FINAL, /if \(uFast > 0\.01\)/);
});

test('animé : les pavés se voient loin devant, à toutes les qualités', async () => {
  const { ANIME_ROAD } = await imp('anime.js');
  const view = +/#define PAVE_VIEW ([\d.]+)/.exec(ANIME_ROAD)[1];
  assert.ok(view >= 120, 'portée du dessin : ' + view + ' m');
  assert.ok(ANIME_ROAD.indexOf('#define PAVE_VIEW') > ANIME_ROAD.indexOf('#endif'), 'portée hors des réglages par qualité');
  // la règle du shader : à toute distance, la pierre dessinée couvre au moins deux pixels
  const src = /clamp\(log2\(max\(fp \/ ([\d.]+), 1\.0\)\), 0\.0, ([\d.]+)\)/.exec(ANIME_ROAD), n0 = +src[1], top = +src[2];
  const f = 554 / (2 * Math.tan(27.5 * Math.PI / 180)), h = 2.4;      // image d'un téléphone, caméra de poursuite
  for (let d = 4; d <= view; d += 4) {
    const fp = d * d / (h * f) / 0.12, lv = Math.min(top, Math.max(0, Math.log2(Math.max(fp / n0, 1))));
    assert.ok(fp / 2 ** Math.floor(lv) <= 0.5, `à ${d} m : ${(fp / 2 ** Math.floor(lv)).toFixed(2)} pierre par pixel`);
  }
});

test('animé : pavés bombés par formule, sans texture ; vrai relief en Haute et Ultra seulement', async () => {
  const { paveDefines, ANIME_ROAD, ANIME_PAVE } = await imp('anime.js');
  assert.equal(paveDefines(undefined).PAVE_STEPS, 0, 'Mobile et Portable');
  assert.equal(paveDefines(0).PAVE_STEPS, 0, 'Moyenne');
  const [h, u] = [paveDefines(1), paveDefines(2)];
  assert.ok(h.PAVE_STEPS > 0 && u.PAVE_STEPS > h.PAVE_STEPS && +u.PAVE_FAR > +h.PAVE_FAR && +u.PAVE_FAR <= 16);
  const from = ANIME_ROAD.indexOf('if (stones) {'), to = ANIME_ROAD.indexOf('else if (!paved', from), pave = ANIME_ROAD.slice(from, to);
  assert.ok(from > 0 && to > from);
  assert.doesNotMatch(pave, /texture|\bnz\(|vnoise/, 'aucune lecture de texture');
  assert.match(ANIME_PAVE, /rBomb/);
});

test('animé : la vitrine (tenue et vélo) se peint comme la course quand son adresse le demande, et reste réaliste sinon', () => {
  const src = (f) => require('fs').readFileSync(path.join(__dirname, '..', f), 'utf8'), V = src('VirtualRide3DRealiste/monde/js/vitrine.js'), page = src('VirtualRide3DRealiste/monde/vitrine.html');
  assert.ok(page.includes("if (/[?&]style=/.test(location.search)) document.documentElement.dataset.styles = '';"));
  assert.doesNotMatch(page, /<html[^>]*data-styles/, 'le magasin de Pace Your Ride garde sa vitrine réaliste');
  assert.match(V, /prepare: ANIME \? paint/);
  // chaque nom que l'éclairage peint attend du moteur de la course a son équivalent dans la vitrine
  for (const n of ['uLightDir', 'vAirT', 'vAirL', 'uLtN', 'anLamps', 'csmShadow', 'liteEnc']) assert.match(V, new RegExp('(float|vec3|vec4) ' + n + '\\b'), n);
  assert.ok(src('Jouer/jouer.js').includes('${SHOWROOM}&style=${S.p.style}'), 'écran de jeu');
  const G = src('Commun/js/jeu/gear-edit.js');
  assert.ok(G.includes("STYLE = () => (PYR.partie ? PYR.partie.read().style : '')") && G.includes("(STYLE() ? '?style=' + STYLE() : '')"), 'page de réglages');
});
