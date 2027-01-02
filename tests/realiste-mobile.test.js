/* author : Hugo Joudrier-Faure */
/* Tests des qualités « Mobile » et « Portable » de Virtual Ride 3D Réaliste : choix selon l'appareil, réglages par palier, codage de la
 * lumière, exposition calculée, et moteur léger interchangeable avec le moteur complet. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  tab: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  xbox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0',
};
const CASES = [
  ['iPhone', { ua: UA.iphone, touch: 5, gpu: 'Apple GPU' }, 'mobile'],
  ['Pixel', { ua: UA.pixel, touch: 5, gpu: 'ANGLE (ARM, Mali-G710, OpenGL ES 3.2)' }, 'mobile'],
  ['tablette Android', { ua: UA.tab, touch: 10, gpu: 'Adreno (TM) 740' }, 'portable'],
  ['iPad, qui se présente comme un Mac', { ua: UA.mac, touch: 5, gpu: 'Apple GPU' }, 'portable'],
  ['Steam Deck', { ua: UA.linux, touch: 10, gpu: 'ANGLE (AMD, AMD Custom GPU 0405 (radeonsi, vangogh), OpenGL 4.6)' }, 'portable'],
  ['ROG Ally', { ua: UA.win, touch: 10, gpu: 'ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'portable'],
  ['Mac', { ua: UA.mac, touch: 0, gpu: 'Apple M3' }, 'haute'],
  ['PC', { ua: UA.win, touch: 0, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' }, 'haute'],
  ['PC à écran tactile', { ua: UA.win, touch: 10, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)' }, 'haute'],
  ['Xbox', { ua: UA.xbox, touch: 0, gpu: '' }, 'mobile'],
  ['appareil muet', {}, 'haute'],
];

test('mobile : la qualité de départ suit l\'appareil', async () => {
  const { autoQuality } = await imp('quality.js');
  for (const [name, d, want] of CASES) assert.equal(autoQuality(d), want, name);
});

test('mobile : l\'adresse, puis le choix enregistré, passent avant l\'appareil ; une valeur inconnue est ignorée', async () => {
  const { chooseQuality } = await imp('quality.js');
  const d = CASES[0][1];
  assert.equal(chooseQuality('ultra', 'moyenne', d), 'ultra');
  assert.equal(chooseQuality(null, 'moyenne', d), 'moyenne');
  assert.equal(chooseQuality('fantaisie', 'disparue', d), 'mobile');
  assert.equal(chooseQuality('toString', 'constructor', d), 'mobile');
  assert.equal(chooseQuality(null, null, d), 'mobile');
});

test('chargement mort en route : la qualité baisse d\'un cran, jusqu\'à Mobile, et un nouveau choix du joueur lève la limite', async () => {
  const { openTry, lower, capped, LIMIT_KEY, TRY_KEY } = await imp('quality.js');
  assert.deepEqual(['ultra', 'haute', 'moyenne', 'portable', 'mobile'].map(lower), ['portable', 'portable', 'portable', 'mobile', null]);
  assert.equal(capped('haute', 'portable'), 'portable'); assert.equal(capped('mobile', 'portable'), 'mobile'); assert.equal(capped('haute', null), 'haute'); assert.equal(capped('haute', 'fantaisie'), 'haute');
  const m = new Map(), box = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  // un chargement qui aboutit ne laisse rien
  let t = openTry(box); assert.equal(t.died, null); t.start('haute'); assert.equal(m.get(TRY_KEY), 'haute'); t.done(); assert.equal(m.size, 0);
  // la page meurt : personne n'appelle done ; au chargement suivant, un cran plus bas
  t.start('haute'); t = openTry(box); assert.equal(t.died, 'haute'); assert.equal(m.get(LIMIT_KEY), 'portable'); assert.equal(m.has(TRY_KEY), false);
  // l'appareil reprend la carte graphique pendant le chargement : tout de suite un cran plus bas, tant qu'il en reste un
  t.start('portable'); assert.equal(t.lost(), true); assert.equal(m.get(LIMIT_KEY), 'mobile'); t.done(); t = openTry(box); assert.equal(t.died, 'portable', 'la page rechargée sait pourquoi'); t.start('mobile'); assert.equal(t.lost(), false);
  // une fois la course lancée, une interruption ne dit rien de la qualité
  t.start('haute'); t.done(); assert.equal(t.lost(), false);
  // sans stockage, rien ne casse
  const none = openTry(null); none.start('haute'); assert.equal(none.lost(), false); none.done();
  // le choix du joueur, dans la course comme avant, lève la limite
  const { readFileSync } = require('node:fs'), { join } = require('node:path'), R = (f) => readFileSync(join(__dirname, '..', f), 'utf8');
  assert.ok(R('Commun/js/jeu/reglages.js').includes(`'${LIMIT_KEY}'`)); assert.match(R('VirtualRide3DRealiste/monde/js/main.js'), /removeItem\(LIMIT_KEY\)/);
});

test('mobile : tier() prend les réglages du palier, et ceux de la qualité ailleurs', async () => {
  const { QUALITY } = await imp('engine.js'), { tier } = await imp('quality.js');
  const T = ['m', 'h', 'u'], L = ['tel', 'por'];
  assert.deepEqual(Object.keys(QUALITY), ['mobile', 'portable', 'moyenne', 'haute', 'ultra']);
  assert.deepEqual(Object.values(QUALITY).map((q) => tier(q, T, L)), ['tel', 'por', 'm', 'h', 'u']);
  assert.ok(!QUALITY.moyenne.lite && !QUALITY.haute.lite && !QUALITY.ultra.lite);
});

test('mobile : le codage de la lumière dans la cible à 10 bits est réversible, croissant et borné', async () => {
  const { encodeL, decodeL, LMAX } = await imp('lite.js');
  let last = -1;
  for (const c of [0, 1e-4, 0.002, 0.05, 0.18, 1, 4, 20, 60]) {
    const e = encodeL(c);
    assert.ok(e > last && e < 1, `codage croissant et sous 1 (${c})`); last = e;
    assert.ok(Math.abs(decodeL(e) - c) <= 1e-6 + c * 1e-6, `aller-retour (${c})`);
  }
  assert.equal(encodeL(LMAX * 100), encodeL(LMAX), 'au-delà : borné');
  assert.equal(encodeL(-1), 0);
  // un pas de 10 bits autour du gris moyen : moins de 1,5 % de la luminance, sous le seuil de visibilité une fois tramé
  const q = Math.round(encodeL(0.18) * 1023) / 1023;
  assert.ok((decodeL(q + 1 / 1023) - decodeL(q)) / 0.18 < 0.015);
});

test('mobile : l\'exposition calculée suit les mesures du moteur complet, du plein jour à la nuit', async () => {
  const { meanLuminance, exposureFor } = await imp('lite.js');
  // luminance moyenne mesurée, éclairement direct, hauteur du soleil (sinus), ciel, couverture
  const M = [[0.0262, 3.23, 0.145, 0.2347, 0.52], [0.2101, 6.2, 0.684, 0.3836, 0.52], [0.2237, 6.47, 0.889, 0.44, 0.52], [0.0285, 3.8, 0.184, 0.2456, 0.52],
    [0.0043, 0.43, 0.026, 0.1936, 0.52], [0.0003, 0, -0.3, 0.0015, 0.52], [0.0831, 6.4, 0.835, 0.4252, 0.72], [0.0336, 0.287, 0.835, 0.4844, 0.96], [0.0305, 0.285, 0.835, 0.4019, 0.98]];
  for (const [want, sun, y, sky, cover] of M) {
    const gap = Math.log2(exposureFor(meanLuminance({ sun, y, sky, cover })).k / exposureFor(want).k);
    assert.ok(Math.abs(gap) < 0.7, `écart de ${gap.toFixed(2)} diaphragme pour ${want}`);
  }
  const night = exposureFor(meanLuminance({ sun: 0, y: -1, sky: 0 })), noon = exposureFor(meanLuminance({ sun: 6.5, y: 0.9, sky: 0.44, cover: 0 }));
  assert.ok(night.k > noon.k && Number.isFinite(night.k), 'on ouvre la nuit, sans excès');
  assert.ok(night.key < noon.key, 'et la nuit reste sombre à l\'image');
});

test('mobile : le moteur léger offre tout ce que le reste du monde demande au moteur', async () => {
  const { LiteEngine } = await imp('lite.js'), { Engine } = await imp('engine.js');
  assert.ok(LiteEngine.prototype instanceof Engine);
  // les étapes qui créent les cibles et les passes du moteur complet doivent toutes être remplacées : sinon, un téléphone les paierait
  for (const k of ['_buildTargets', '_buildPasses', 'attachAtmosphere', 'prepare', 'prepareUnlit', 'addTransparent', 'resize', '_applyScale', 'render']) {
    assert.ok(Object.hasOwn(Engine.prototype, k), `${k} existe dans le moteur complet`);
    assert.ok(Object.hasOwn(LiteEngine.prototype, k), `${k} est propre au moteur léger`);
  }
});

test('mobile : les systèmes du monde ont tous un réglage par palier léger', async () => {
  const fs = require('fs');
  for (const f of ['shadows', 'clouds', 'lights', 'water', 'vfx', 'weather', 'sky-air', 'vegetation', 'grass', 'scatter', 'terrain', 'riders', 'rider-crowd', 'build-stream', 'props-batch', 'fauna']) {
    const src = fs.readFileSync(path.join(MONDE, f + '.js'), 'utf8'), m = src.match(/LIGHT = (\[[\s\S]*?\]);/);
    assert.ok(m, `${f}.js : table LIGHT`);
    assert.equal(new Function('return ' + m[1])().length, 2, `${f}.js : un réglage pour « mobile », un pour « portable »`);
  }
});

test('mobile : les corps allégés gardent tous leurs membres', async () => {
  const B = await imp('body.js'), { standing, LIGHT_BODY } = await imp('rider-crowd.js'), { simplify } = await imp('simplify.js');
  const LIMBS = [['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'], ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR']];
  const J = standing(0.172), gear = { helmet: 'none', glasses: 'none', clothing: 'casual', trousers: true, socks: 'short', shoes: 'flat', sex: 'f', hair: 'long' };
  // arêtes qui ne bordent pas exactement deux triangles
  const holes = (g) => {
    const E = new Map(), I = g.index.array;
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], e = Math.min(a, b) * 1e6 + Math.max(a, b); E.set(e, (E.get(e) || 0) + 1); }
    return [...E.values()].filter((c) => c !== 2).length;
  };
  const base = B.buildBody(J, gear, LIGHT_BODY[0].h);
  for (const want of LIGHT_BODY[0].tris) {
    const g = simplify(base, want), p = g.attributes.position, n = g.index.count / 3;
    assert.ok(n <= want && n > want * 0.95, `${n} triangles pour ${want} demandés`);
    assert.deepEqual(Object.keys(g.attributes), Object.keys(base.attributes), 'os, zones et matières suivent');
    assert.ok(holes(g) <= holes(base), 'aucun trou ajouté');
    for (const [a, b] of LIMBS) for (let t = 0.1; t < 1; t += 0.2) {
      const q = J[a].clone().lerp(J[b], t); let d = 9;
      for (let i = 0; i < p.count; i++) d = Math.min(d, Math.hypot(p.getX(i) - q.x, p.getY(i) - q.y, p.getZ(i) - q.z));
      assert.ok(d < 0.11, `${want} triangles : ${a}–${b} manque (surface à ${d.toFixed(3)} m)`);
    }
  }
});

test('mobile : le halo est refait dès que la résolution change, sans attendre son tour', async () => {
  const { LiteEngine } = await imp('lite.js'), any = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 1 : any(), set: () => true, apply: () => any() });
  const drawn = [], E = new Proxy({ frame: 1, scale: 1, outW: 800, outH: 400, Q: { maxPx: 1e6 }, W: 0, H: 0, ctx: {}, frameHooks: [], cut: false, csm: null, stereo: null, halo: { uniforms: any() }, draw: (m) => drawn.push(m), _applyScale: LiteEngine.prototype._applyScale },
    { get: (t, k) => k in t ? t[k] : k === 'haloLost' ? undefined : any() });
  const halo = (frame) => { drawn.length = 0; E.frame = frame; LiteEngine.prototype.render.call(E, 1 / 30); return drawn.includes(E.halo); };
  assert.equal(halo(1), false, 'une image sur deux en temps normal');
  E.scale = 0.67; E._applyScale();
  assert.equal(halo(1), true, 'taille changée : refait tout de suite');
  assert.equal(halo(1), false, 'puis retour au rythme normal');
});

test('mobile : la matière des coureurs ne calcule ni bruits ni relief au pixel ; Portable et ordinateur les gardent', async () => {
  const { bodyMaterial } = await imp('rider-shading.js'), { bikeMaterial } = await imp('rider-bike.js');
  const code = (make, lite) => {
    const m = make({ Q: { level: 0, lite }, prepare: () => {} }), sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <normal_pars_fragment>\n#include <normal_fragment_maps>' };
    m.onBeforeCompile(sh); return sh.fragmentShader;
  };
  for (const make of [(E) => bodyMaterial(E, {}, {}, 0).material, (E) => bikeMaterial(E, {}).material]) {
    const tel = code(make, 1);
    assert.match(tel, /#define vnoise3\(p\) 0\.5/); assert.match(tel, /#undef vnoise3/, 'les autres matières de la page gardent leurs bruits');
    assert.doesNotMatch(tel, /normal = bumpN/);
    assert.ok(tel.indexOf('float vnoise3(vec3 p)') < tel.indexOf('#define vnoise3'), 'la fonction est écrite avant d’être remplacée');
    for (const lite of [undefined, 2]) { const c = code(make, lite); assert.match(c, /normal = bumpN/); assert.doesNotMatch(c, /#define vnoise3/); }
  }
});

test('mobile : les sommets compactés gardent leurs valeurs', async () => {
  const { packGeometry } = await imp('geo-pack.js'), { buildBike } = await imp('bike.js'), THREE = await import(pathToFileURL(path.join(MONDE, '../vendor/three/three.module.min.js')).href);
  const g = buildBike({ frame: 'aero', wheels: 'c65' }, 2).static, src = {}; for (const k in g.attributes) src[k] = g.attributes[k];
  g.setAttribute('aSkinI', src.aSkinI = new THREE.Float32BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 4 }, (_, i) => i % 24), 4));
  const bytes = () => Object.values(g.attributes).reduce((s, a) => s + a.itemSize * a.array.BYTES_PER_ELEMENT, 0), before = bytes();
  packGeometry(g);
  assert.ok(bytes() < before * 0.85, `${before} puis ${bytes()} octets par sommet`);
  assert.equal(g.attributes.color.itemSize, 3, 'quatre composantes feraient croire à des couleurs transparentes');
  for (const k in src) for (let i = 0; i < src[k].count; i += 7) for (let j = 0; j < src[k].itemSize; j++) assert.ok(Math.abs(g.attributes[k].getComponent(i, j) - src[k].getComponent(i, j)) < 2e-5, k);
  for (const a of Object.values(g.attributes)) assert.equal(a.itemSize * a.array.BYTES_PER_ELEMENT % 4, 0, 'aligné sur 4 octets');
});

test('mobile : les bruits lus en texture valent ceux qui étaient calculés (moyenne, étendue, périodicité)', async () => {
  const { noiseData, CELLS } = await imp('mat-lite.js'), n = 256, d = noiseData();
  for (let c = 0; c < 4; c++) {
    let s = 0, lo = 255, hi = 0, edge = 0, inner = 0;
    const at = (i, j) => d[(j * n + i) * 4 + c];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) { const v = at(i, j); s += v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      edge += Math.abs(at(0, j) - at(n - 1, j)); inner += Math.abs(at(128, j) - at(127, j));
    }
    assert.ok(Math.abs(s / (n * n) - 127.5) < 22, 'moyenne du canal ' + c);
    assert.ok(lo < 50 && hi > 205, 'étendue du canal ' + c);
    assert.ok(edge / n < 2.5 * 255 * CELLS[c] / n, 'raccord du canal ' + c);
  }
});

test('mobile : le sol et la route légers se passent des calculs lourds, ceux des ordinateurs les gardent', async () => {
  const G = await imp('mat-ground.js'), R = await imp('mat-road.js'), L = await imp('mat-lite.js');
  const main = (s, f) => s.slice(s.lastIndexOf('void ' + f + '()'));
  const ground = main(G.GROUND_SHADE_LITE, 'groundShade'), road = main(L.ROAD_SHADE_LITE, 'roadShade');
  for (const s of [ground, road]) {
    assert.ok(!/hexSample\(|pomTrace\(|vnoise3\(|layerFlat\(/.test(s));
    assert.ok(/\bnz\(/.test(s));
    assert.ok(!/undefined|\[object|\$\{/.test(s));
  }
  assert.ok(!/\bvnoise\(/.test(road));
  assert.ok(/layerFlat\(/.test(main(G.GROUND_SHADE, 'groundShade')) && !/\bnz\(/.test(G.GROUND_SHADE));
  assert.ok(/hexSample\(/.test(main(R.ROAD_SHADE, 'roadShade')) && !/\bnv\(/.test(R.ROAD_SHADE));
});

test('textures : une valeur invalide ne peut pas noircir une matière', async () => {
  const fs = require('fs'), s = fs.readFileSync(path.join(MONDE, 'textures.js'), 'utf8');
  assert.ok(!/dh \* dh \+ sq\(r \* uTile\)/.test(s));       // carré d'une distance de quelques millimètres : nul en demi-précision
  assert.ok(/ao > 0\.1 \? min\(ao, 1\.0\) : 1\.0/.test(s));
});

test('mobile : aucun fondu tramé à l\'écran dans le moteur léger (rien ne le lisserait, il scintille)', async () => {
  const { DITHER, LODFADE } = await imp('veg-material.js'), { FADE } = await imp('rider-shading.js');
  const lite = (src) => { const m = src.match(/#ifdef VR_LITE\n([\s\S]*?)#(?:else|endif)/); assert.ok(m, 'branche légère présente'); return m[1]; };
  for (const src of [DITHER, FADE]) assert.ok(!/gl_FragCoord|52\.98/.test(lite(src)));
  assert.match(lite(DITHER), /bool vegFade\([^)]*\) \{ return false; \}/);
  assert.match(LODFADE, /float lodPart/);
});

test('mobile : brume et ombres lentes aux sommets, feuillage sans relief ; rien de cela hors du téléphone', async () => {
  const fs = require('fs'), src = (f) => fs.readFileSync(path.join(MONDE, f), 'utf8'), lite = src('lite.js');
  assert.match(lite, /const air = ANIME \|\| \(opts\.air && this\.Q\.lite === 1\), lit = ANIME \? [^:;]+ : opts\.lit;/, 'en réaliste : téléphone seulement');
  assert.equal((await imp('style.js')).ANIME, false, 'ce fichier vérifie le style réaliste');
  assert.match(lite, /air \? 'outgoingLight = outgoingLight \* vAirT \+ vAirL\.rgb;' : 'outgoingLight \*= cloudShadow\(gWorldPos\); outgoingLight = applyFog/);
  for (const f of ['road.js', 'grass.js', 'impostor.js', 'veg-material.js']) assert.match(src(f), /prepare\(m, \{[^}]*air: true/, f);
  assert.ok(!/VR_LEAF|VR_AIR/.test(src('engine.js') + src('surface.js')), 'le moteur complet ne définit pas ces raccourcis');
  // chaque raccourci garde sa version complète
  const { FOG_GLSL } = await imp('atmosphere.js'), sh = src('shadows.js');
  assert.match(FOG_GLSL, /return fogAir\(cam, wp, T, L\) \? c \* T \+ L : c;/);
  assert.equal((sh.match(/float csmShadow\(vec3 vp/g) || []).length, 2);
  assert.match(src('impostor.js'), /#define SHADE0 0\n#define SHADE1 3/);
});

test('mobile : les arbres sont dessinés du plus proche au plus lointain, avant la route et le sol', () => {
  const fs = require('fs'), s = fs.readFileSync(path.join(MONDE, 'vegetation.js'), 'utf8');
  assert.match(s, /Q\.lite\) m\.draw\.forEach\(\(d, i\) => \{ d\.renderOrder = 1 \+ i; \}\)/);
  assert.match(s, /Q\.lite\) cellMesh\.mesh\.renderOrder = 4 \+ slot\.level/);
  assert.match(s, /Q\.lite\) e\.mesh\.renderOrder = 6/);
});

test('route : ce qui roule se pose sur le bombement de la chaussée, exactement comme son maillage', async () => {
  const { roadRise, roadProfile } = await imp('road.js');
  assert.ok(Math.abs(roadRise(0, 3.2) - 0.06) < 1e-9, 'au milieu : 6 cm au-dessus du bord');
  for (const h of [1.5, 2.5, 3.2, 4]) {
    for (const [lat, y] of roadProfile(h)) assert.ok(Math.abs(roadRise(lat, h) - y) < 1e-9);
    assert.ok(Math.abs(roadRise(h, h)) < 1e-9 && Math.abs(roadRise(0.7, h) - roadRise(-0.7, h)) < 1e-9);
    for (let l = -h - 2; l < h + 2; l += 0.05) assert.ok(Math.abs(roadRise(l + 0.05, h) - roadRise(l, h)) < 0.008, 'sans marche');
  }
  const fs = require('fs');
  for (const f of ['riders.js', 'vfx.js']) assert.match(fs.readFileSync(path.join(MONDE, f), 'utf8'), /y = q\.y \+ 0\.04 \+ \(W\.roadLift \? W\.roadLift\(o\.s, lat\) : 0\)/, f);
});

test('mobile : casque plein et lisse, que l’allègement ne cabosse pas ; les aérations restent sur ordinateur', async () => {
  const B = await imp('body.js'), K = await imp('bike.js'), { helmetMesh, helmetRim, headFrame, headgear } = await imp('rider-head.js'), { simplify } = await imp('simplify.js');
  const M = B.morphology('m'), { standing } = await imp('rider-crowd.js'), J = standing(0.185), HF = headFrame(J, M);
  const G = K.normGear({ frame: 'aero', position: 'hoods', clothing: 'fitted', helmet: 'road', sex: 'm' }), wear = { solid: true, ...G };
  const shell = headgear(HF, M, wear, true).find((a) => a.part === 'helmet').shell;
  assert.ok(shell && !headgear(HF, M, G, true).find((a) => a.part === 'helmet').shell);
  assert.ok(!headgear(HF, M, { ...wear, helmet: 'city' }, true).find((a) => a.part === 'helmet').shell, 'le casque de ville garde sa visière');
  const segs = 20, rings = 4, h = helmetMesh(HF, shell, segs, rings), rows = rings + 4;
  for (const a of [h.pos, h.nor, h.loc]) assert.ok(a.every(Number.isFinite));
  for (let s = 0; s <= segs; s++) {
    for (let k = 0; k <= rings; k++) { const i = (s * rows + k) * 3; assert.ok(Math.abs(shell(h.pos[i], h.pos[i + 1], h.pos[i + 2])) < 1e-3, 'sur la coque'); }
    const e = (s * rows + rings) * 4; assert.ok(Math.abs(h.loc[e + 1] - helmetRim(h.loc[e + 2])) < 1e-4, 'le bord suit sa ligne');
  }
  // le casque traverse l'allègement sans perdre un triangle
  const R = B.REGION.HELMET, count = (g) => { let n = 0; for (let i = 0; i < g.index.count; i++) if (g.attributes.aRef.getW(g.index.getX(i)) === R) n++; return n / 3; };
  const body = B.buildBody(J, wear, 0.039), low = simplify(body, 1500, (g, i) => g.attributes.aRef.getW(i) === R);
  assert.equal(count(low), count(body));
  assert.ok(low.index.count / 3 <= 1500);
});

test('mobile : des roues plus rondes, sans un budget de triangles qui s’envole', async () => {
  const { buildBike } = await imp('bike.js'), G = { frame: 'aero', wheels: 'c65' };
  // plus grand creux entre deux sommets de la bande de roulement, par rapport au cercle
  const flat = (g) => { const p = g.attributes.position, A = []; let R = 0; for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getY(i), p.getZ(i))); for (let i = 0; i < p.count; i++) if (Math.hypot(p.getY(i), p.getZ(i)) > R - 1e-4) A.push(Math.atan2(p.getZ(i), p.getY(i))); A.sort((a, b) => a - b); let m = 0; for (let i = 1; i < A.length; i++) m = Math.max(m, A[i] - A[i - 1]); return R * (1 - Math.cos(m / 2)); };
  const tri = (g) => g.index.count / 3;
  for (const [low, thin, max] of [[0, true, 0.0005], [1, true, 0.0015]]) {
    const old = buildBike(G, low, { thin, parts: true }), now = buildBike(G, low, { thin, parts: true, round: true });
    assert.ok(flat(now.front) < max && flat(now.front) < flat(old.front) * 0.5, `${flat(old.front)} puis ${flat(now.front)} m`);
    if (!low) assert.ok(tri(now.front) <= tri(old.front));
  }
  const far = buildBike(G, 2, { round: true });
  assert.ok(far.wheels[1] > far.wheels[0] && far.wheels[1] < far.static.attributes.position.count);
  assert.equal(tri(buildBike(G).front), tri(buildBike(G, 0, { round: false }).front), 'ordinateur : inchangé');
});

test('mobile : deux lectures d’ombre suffisent quand elles sont d’accord, quatre au bord des ombres', () => {
  const s = require('fs').readFileSync(path.join(MONDE, 'shadows.js'), 'utf8'), a = s.indexOf('// moteur léger : au bord des ombres'), tap = s.slice(a, s.indexOf('#else', a));
  assert.ok(a > 0);
  assert.match(tap, /for \(int k = 0; k < 2; k\+\+\)[\s\S]*if \(i > 0 \|\| s < 0\.002 \|\| s > 1\.998\) return s \* 0\.5;[\s\S]*for \(int k = 2; k < 4; k\+\+\)[\s\S]*return s \* 0\.25;/);
});

test('démonstration : aucun coureur ne saute, ne recule ni n’en traverse un autre', async () => {
  const keep = [globalThis.window, globalThis.location, Math.random];
  let seed = 12345; Math.random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  globalThis.window = { addEventListener() {} }; globalThis.location = { search: '' };
  try {
    const { Demo, behind } = await imp('demo.js');
    assert.equal(behind(1.9, 10), 10); assert.ok(behind(1, 10) < 10 && behind(4, 10) > 10 && behind(0, 1) > 0);
    for (const grade of [() => 0, (s) => 0.05 * Math.sin(s / 150), () => 0.07]) for (const dt of [1 / 60, 1 / 15]) {
      const W = { route: { sStart: 0, sEnd: 1e6 }, path: { sample(s, q) { q.grade = grade(s); return q; } }, halfAt: () => 3.2 }, d = new Demo({});
      d.world = W; d._spawn(20, 600);
      let touch = 0; const N = Math.round(180 / dt);
      for (let f = 0; f < N; f++) {
        const was = d.riders.map((r) => r.s); d.frame(dt);
        d.riders.forEach((r, i) => { assert.ok(r.s > was[i], 'jamais en arrière'); assert.ok(Math.abs(r.s - was[i] - r.v * dt) < 1e-6, 'avance de sa vitesse, sans saut'); });
        for (const a of d.riders) for (const b of d.riders) if (a !== b && a.s >= b.s && a.s - b.s < 1.4 && Math.abs(a.lat - b.lat) < 0.35) touch++;
      }
      assert.ok(touch / N < 0.05, `chevauchements par image : ${touch / N}`);
      const S = d.riders.map((r) => r.s - d.me.s); assert.ok(Math.max(...S) - Math.min(...S) < 60, 'le peloton reste groupé');
    }
  } finally { [globalThis.window, globalThis.location, Math.random] = keep; if (keep[0] === undefined) delete globalThis.window; if (keep[1] === undefined) delete globalThis.location; }
});

test('course : une image en retard ne fait pas reculer un coureur ; une reprise le replace directement', async () => {
  const { follow } = await imp('bridge.js');
  assert.equal(follow(100, 99.4, 0.04), 100);
  assert.ok(follow(100, 101, 0.04) > 100 && follow(100, 101, 0.04) < 101);
  assert.equal(follow(100, 20, 0.04), 20); assert.equal(follow(100, 900, 0.04), 900);
  assert.ok(follow(100, 90, 0.04) < 100, 'un vrai recul du jeu est suivi');
  // images reçues irrégulièrement à 36 km/h : la position affichée avance toujours
  let a = 0, sent = 0, at = 0; for (let k = 1; k < 600; k++) { const t = k / 24; if (k % 7 !== 3 && k % 11 !== 5) { at = t; sent = 10 * t - (k % 5) * 0.08; } const n = follow(a, sent + 10 * Math.min(0.3, t - at), 1 / 24); assert.ok(n >= a); a = n; }
  assert.ok(Math.abs(a - 10 * 599 / 24) < 3);
});

test('visage des coureurs : nez, yeux ou lunettes et cheveux restent sur tous les modèles, même allégés', async () => {
  const { simplify } = await imp('simplify.js'), H = await imp('rider-head.js'), B = await imp('body.js'), { standing } = await imp('rider-crowd.js');
  const G = { frame: 'aero', wheels: 'c65', position: 'hoods', helmet: 'road', clothing: 'fitted', glasses: 'sport', socks: 'classic', shoes: 'carbon', sex: 'm', solid: true, face: true };
  const M = B.morphology('m'), J = standing(0.185), HF = H.headFrame(J, M), R = B.REGION;
  const count = (g, k) => { let n = 0; for (let t = 0; t < g.index.count; t += 3) if (g.attributes.aRef.getW(g.index.getX(t)) === k) n++; return n; };
  for (const [gear, h, eyes] of [[{ ...G, mixed: true }, 0.039, true], [G, 0.026, false], [{ ...G, glasses: 'none' }, 0.039, true]]) {
    const g = B.buildBody(J, gear, h), K = g.userData.keep; let kept = 0; for (let t = 0; t < g.index.count; t += 3) if (K[g.index.getX(t)]) kept++;
    const s = simplify(g, 1500 + kept, (q, i) => q.attributes.aRef.getW(i) === R.HELMET || !!K[i]);
    assert.ok(kept < 2400, `peu de triangles : ${kept}`);
    assert.equal(count(s, R.EYE) > 0, eyes); assert.equal(count(s, R.LENS) > 0, gear.glasses !== 'none'); assert.ok(count(s, R.HAIR) > 40);
    // le nez dépasse des joues, et la peau du visage a des sommets à la bouche et aux yeux
    const P = g.attributes.position, loc = g.attributes.aLoc; let nose = 0, cheek = 0, mouth = 0;
    for (let i = 0; i < P.count; i++) { if (!K[i] || Math.abs(loc.getW(i) - 1) > 0.01) continue; const x = Math.abs(loc.getX(i)), u = loc.getY(i), f = loc.getZ(i); if (x < 0.004 && u < -0.03 && u > -0.056) nose = Math.max(nose, f); if (x > 0.03 && x < 0.05 && u < -0.03 && u > -0.056) cheek = Math.max(cheek, f); if (u < -0.066 && u > -0.08 && f > 0.08) mouth++; }
    assert.ok(nose - cheek > 0.02, `nez ${nose}, joue ${cheek}`); assert.ok(mouth >= 3);
  }
  // la maille du corps s'arrête sous celle de la tête, jamais au-delà
  assert.equal(H.inFace(0, 0, 0.09), true); assert.equal(H.inFace(0, -0.2, 0.05), false); assert.equal(H.inFace(0, -0.1, -0.2), false);
  assert.equal(H.inFace(0, 0.09, 0.02, true), false);
  assert.ok(HF.hs > 0.8);
});

test('traits du visage : propres à chaque coureur, stables, et dans les bornes prévues', async () => {
  const { faceTraits, FACE_N, ST, COL, ROW_W } = await imp('rider-shading.js');
  assert.ok(ST.face + FACE_N === ST.look && ST.look + 4 <= ROW_W * 4 - COL.STATE * 4, 'les traits, puis les couleurs, tiennent dans la ligne du coureur');
  const all = Array.from({ length: 128 }, (_, i) => faceTraits((i * 2654435761) >>> 0));
  assert.deepEqual(faceTraits(12345), faceTraits(12345));
  for (const t of all) { assert.equal(t.length, FACE_N); t.forEach((v, i) => assert.ok(v >= (i ? -1 : 0) && v <= 1)); }
  for (let i = 0; i < 8; i++) { const v = all.map((t) => t[i]); assert.ok(Math.min(...v) < (i ? -0.8 : 0.1) && Math.max(...v) > (i ? 0.8 : 0.9), `trait ${i} : d'un extrême à l'autre`); }
  let near = 9; for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) near = Math.min(near, Math.hypot(...all[a].map((v, i) => v - all[b][i])));
  assert.ok(near > 0.25, `deux coureurs trop semblables : ${near}`);
});

test('visages du World Tour : chaque ligne tient dans les bornes, chaque coureur connu est retrouvé à son nom', async () => {
  const { proFace, proNames, faceKey } = await imp('pro-faces.js'), { FACE_N } = await imp('rider-shading.js');
  const P = {}; for (const f of ['core/util.js', 'engine/pros.js']) new Function('globalThis', fs.readFileSync(path.join(__dirname, '..', 'Commun/js', f), 'utf8'))(P);
  const names = proNames(), pros = new Set(P.PYR.pros.RIDERS.map((r) => r.name));
  assert.ok(names.length >= 240, `${names.length} visages`); assert.equal(new Set(names.map(faceKey)).size, names.length, 'un seul visage par nom');
  for (const n of names) {
    assert.ok(pros.has(n), `${n} court au World Tour`);
    const f = proFace(n); assert.equal(f.face.length, FACE_N, n);
    f.face.forEach((v, i) => assert.ok(Number.isFinite(v) && v >= (i ? -1.3 : 0) && v <= 1.3, `${n}, trait ${i} : ${v}`));
    assert.match(f.skin, /^#[0-9a-f]{6}$/, n); const [hair, beard, iris, brow] = f.look;
    assert.ok(hair > 0 && hair < 2 ** 24 && iris > 0 && iris < 2 ** 24 && Math.abs(brow) <= 1, n); assert.ok(beard === -1 || (beard > 1 && beard < 4), `${n}, barbe ${beard}`);
  }
  assert.equal(proFace('tadej pogačar'), proFace('Tadej Pogacar')); assert.equal(proFace('Toi'), null); assert.equal(proFace(undefined), null);
});

test('mains sur le cintre : à plat en haut, tournées vers l\'intérieur sur les cocottes et au creux, le tube dans la main, deux doigts sur le levier', async () => {
  const K = await imp('bike.js'), B = await imp('body.js'), H = await imp('rider-hands.js'), THREE = await import(pathToFileURL(path.join(MONDE, '../vendor/three/three.module.min.js')).href);
  const V = (x, y, z) => new THREE.Vector3(x, y, z), seg = (p, a, b) => { const d = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq())); return p.distanceTo(a.clone().addScaledVector(d, t)); };
  for (const frame of ['aero', 'gravel', 'endurance']) for (const sex of ['m', 'f']) for (const grip of ['tops', 'hoods', 'drops']) {
    const L = K.frameLayout(frame), M = B.morphology(sex), P = K.plan(L, grip, false, M), J = B.joints(P, 0, L.BB, M), { by, bz, w, fl } = L.cockpit, name = `${frame} ${sex} ${grip}`;
    for (const [s, sx, i] of [['L', -1, 0], ['R', 1, 1]]) {
      const h = H.handFrame(J['wr' + s], J['hd' + s], J['hx' + s], sx), forms = H.handForms(h, J.grip, true), F = forms.fingers;
      // côté de la paume : vers le bas en haut du cintre, vers le vélo ailleurs ; l'auriculaire du côté extérieur ou en bas
      if (grip === 'tops') { assert.ok(h.u.y > 0.95, name + ' : main à plat'); assert.ok(h.o.x * sx > 0.9, name); } else { assert.ok(h.u.x * sx > 0.8, name + ' : paume vers l\'intérieur'); assert.ok(h.o.y < -0.7, name + ' : pouce en haut'); }
      // le tube tenu ne traverse pas la main : il passe entre la paume et les doigts
      const tube = K.barPath(L.cockpit, sx); let near = 9, at = null;
      if (grip === 'hoods') { at = V(sx * (w + fl * 0.15), by + 0.027, bz + 0.086); near = 0; } else for (const p of tube) { const d = p.distanceTo(h.at(0, 0.078, -0.03)); if (d < near) { near = d; at = p; } }
      assert.ok(near < 0.03, `${name} : cintre à ${near} m du creux de la main`);
      const palm = h.at(0, 0.062, 0), gap = -at.clone().sub(palm).dot(h.u); assert.ok(gap > 0.018 && gap < 0.045, `${name} : cintre à ${gap} m sous la paume`);
      const x = Math.abs(palm.x); assert.ok(grip === 'tops' ? x > 0.1 && x < 0.19 : x > 0.19 && x < 0.3, `${name} : main à ${x} m du milieu`);
      // doigts : refermés derrière le tube, ou le long du levier
      const lever = [V(sx * (w + fl * 0.15), by + 0.028, bz + 0.128), V(sx * (w + fl * 0.22), by - 0.004, bz + 0.143), V(sx * (w + fl * 0.32), by - 0.045, bz + 0.139), V(sx * (w + fl * 0.42), by - 0.085, bz + 0.126)];
      const toLever = (p) => Math.min(...[0, 1, 2].map((k) => seg(p, lever[k], lever[k + 1])));
      if (grip === 'hoods') { for (const f of F.slice(0, 2)) for (const p of f.slice(2)) assert.ok(toLever(p) < 0.034 && toLever(p) > 0.009, `${name} : doigt à ${toLever(p)} m du levier`); }
      if (grip === 'drops') for (const f of F.slice(0, 4)) assert.ok(f[3].clone().sub(palm).dot(h.u) < -0.045 && f[3].clone().sub(palm).dot(h.f) < 0.02, name + ' : poing fermé');
      if (grip === 'tops') for (const f of F.slice(0, 4)) assert.ok(f[1].clone().sub(palm).dot(h.u) > -0.012, name + ' : doigts à plat');
      // le poignet se plie de moins de 50°, le bras n'est ni tendu ni étiré
      assert.ok(J['wr' + s].clone().sub(J['el' + s]).angleTo(h.f) < 0.87, name + ' : poignet');
      assert.ok(Math.abs(J['wr' + s].distanceTo(J['el' + s]) - (M.foreArm - K.WRIST)) < 1e-6 && J['sh' + s].distanceTo(J['wr' + s]) < M.upperArm + M.foreArm - K.WRIST - 0.005, name + ' : bras');
    }
  }
});

test('mains en mouvement : du creux du cintre à la cocotte, la main reste rigide et tournée comme la prise ; bras levé, elle suit l\'avant-bras', async () => {
  const K = await imp('bike.js'), { mixGrip } = await imp('rider-anim.js'), B = await imp('body.js'), L = K.frameLayout('aero'), M = B.morphology('m');
  const P = K.plan(L, 'hoods', false, M); assert.equal(P.drops.length, 2);
  for (const k of [0, 0.3, 0.7, 1]) {
    const g = P.grips.map((q, i) => mixGrip({ W: q.W.clone(), q: q.q.clone(), k: q.k }, P.drops[i], k)), J = B.joints({ ...P, grips: g }, 0, L.BB, M);
    for (const [s, i] of [['L', 0], ['R', 1]]) { assert.ok(J['wr' + s].distanceTo(g[i].W) < 1e-9); assert.ok(Math.abs(J['wr' + s].distanceTo(J['hd' + s]) - 0.1) < 1e-9); }
  }
  const up = P.shoulder.clone(); up.y += 0.45; up.x += 0.3; const J = B.joints({ ...P, hands: [P.hands[0], up], free: [0, 1] }, 0, L.BB, M);
  assert.ok(J.wrR.clone().sub(J.elR).angleTo(J.hdR.clone().sub(J.wrR)) < 1e-3, 'main dans le prolongement du bras');
  assert.ok(J.wrL.distanceTo(P.grips[0].W) < 1e-9);
});

test('visages : proportions réelles, joues pleines, traits dans l\'ordre', async () => {
  const H = await imp('rider-head.js'), B = await imp('body.js'), K = await imp('bike.js'), { evalGroup } = await imp('rider-sdf.js');
  const L = K.frameLayout('aero');
  assert.ok(H.EYE.x * 2 > 0.058 && H.EYE.x * 2 < 0.068, 'écart des pupilles');
  for (const [sex, name] of [['m', 'coureur'], ['f', 'coureuse']]) {
    const M = B.morphology(sex), J = B.joints(K.plan(L, 'hoods', false, M), 0, L.BB, M), HF = H.headFrame(J, M);
    const forms = H.headForms(HF, M, J, 'solid'), d = (x, u, f) => { const p = HF.at(x, u, f); return evalGroup(forms, p.x, p.y, p.z); };
    const last = (f) => { let a = 0; for (let t = 0; t < 0.15; t += 0.0005) if (f(t) < 0) a = t; return a; };
    const front = (x, u) => last((t) => d(x, u, t)), side = (u, f) => last((t) => d(t, u, f));
    const nose = front(0, -0.04), brow = front(0, 0.0215), lip = front(0, -0.0665), chin = front(0, -0.1), eye = front(H.EYE.x, 0);
    assert.ok(nose - lip > 0.006 && nose - lip < 0.024, `${name} : nez ${nose}, lèvre ${lip}`);
    assert.ok(lip - chin > -0.003 && lip - chin < 0.014, `${name} : lèvre ${lip}, menton ${chin}`);
    assert.ok(brow > eye + 0.003, name + ' : œil sous l\'arcade');
    const globe = H.EYE.f + H.EYE.r; assert.ok(globe > eye && globe - eye < 0.012, `${name} : œil ni enfoui ni exorbité (${globe - eye})`);
    // de la pommette à la mâchoire, le visage se resserre sans creux : la joue ne passe jamais sous la corde
    const bone = side(-0.022, 0.03), cheek = side(-0.05, 0.03), jaw = side(-0.078, 0.03);
    assert.ok(bone > cheek && cheek > jaw && cheek > (bone + jaw) / 2 - 0.001, `${name} : joue creusée ${bone} ${cheek} ${jaw}`);
    assert.ok(bone * 2 > 0.12 && bone * 2 < 0.155, `${name} : largeur ${bone * 2}`);
  }
});

test('bras : coude dans l\'axe du cintre et plié vers le bas, un profil sans renflement sous le coude', async () => {
  const { armForms } = await imp('rider-arm.js'), B = await imp('body.js'), K = await imp('bike.js'), { evalGroup } = await imp('rider-sdf.js');
  const L = K.frameLayout('aero');
  for (const sex of ['m', 'f']) for (const pos of ['hoods', 'drops', 'tops']) {
    const name = `${sex} ${pos}`, M = B.morphology(sex), P = K.plan(L, pos, false, M), J = B.joints(P, 0, L.BB, M), { shR: sh, elR: el, wrR: wr } = J;
    assert.ok(Math.abs(J.elL.x + el.x) < 1e-9, name + ' : symétrique');
    // écart du coude à la ligne qui va de l'épaule à la main, vu de face
    const k = (sh.y - el.y) / (sh.y - wr.y), line = sh.x + (wr.x - sh.x) * k, lo = Math.min(sh.x, wr.x), hi = Math.max(sh.x, wr.x);
    assert.ok(el.x > lo - 1e-3 && el.x < hi + 1e-3, `${name} : coude à ${el.x}, entre ${lo} et ${hi}`);
    assert.ok(Math.abs(el.x - line) < 0.045, `${name} : coude écarté de ${el.x - line} m`);
    assert.ok(el.y < sh.y + (wr.y - sh.y) * (el.z - sh.z) / (wr.z - sh.z), name + ' : plié vers le bas');
    // demi-largeur, de côté, le long du bras
    const dU = el.clone().sub(sh).normalize(), dF = wr.clone().sub(el).normalize(), bend = dF.clone().addScaledVector(dU, -dF.dot(dU)).normalize(), F = armForms(sh, el, wr, 1, bend, M);
    const wide = (a, b, t) => { const d = b.clone().sub(a).normalize(), o = a.clone().lerp(b, t), x = sh.clone().set(1, 0, 0).addScaledVector(d, -d.x).normalize(); let s = 0; for (const e of [-1, 1]) { let r = 0; while (r < 0.1 && evalGroup(F, o.x + x.x * r * e, o.y + x.y * r * e, o.z + x.z * r * e) < 0) r += 0.0005; s += r / 2; } return s; };
    const biceps = wide(sh, el, 0.5), elbow = wide(sh, el, 1), fore = Math.max(...[0.1, 0.2, 0.3, 0.4].map((t) => wide(el, wr, t))), wrist = wide(el, wr, 1);
    assert.ok(biceps > fore && fore > elbow - 0.001 && fore < elbow * 1.12 + 0.001 && wrist < elbow * 0.85, `${name} : biceps ${biceps}, coude ${elbow}, avant-bras ${fore}, poignet ${wrist}`);
  }
});

test('coude : plié, il reste dans la ligne du bras ; l’avant-bras ne ressort pas derrière, dans toutes les positions', async () => {
  const { armForms } = await imp('rider-arm.js'), B = await imp('body.js'), K = await imp('bike.js'), { evalGroup } = await imp('rider-sdf.js');
  for (const frame of ['aero', 'tt']) for (const sex of ['m', 'f']) for (const pos of ['hoods', 'drops', 'tops', 'aero', 'neutral', 'forearms', 'tt', 'tt_pro']) {
    const L = K.frameLayout(frame), M = B.morphology(sex), { shR: sh, elR: el, wrR: wr } = B.joints(K.plan(L, pos, false, M), 0, L.BB, M);
    const dU = el.clone().sub(sh).normalize(), dF = wr.clone().sub(el).normalize(), bend = dF.clone().addScaledVector(dU, -dF.dot(dU)).normalize(), F = armForms(sh, el, wr, 1, bend, M);
    // recul (mm) de la peau derrière l'axe du bras, à s mètres du coude : lu de l'extérieur vers l'axe, une bosse détachée compterait aussi
    const back = (s) => { const o = el.clone().addScaledVector(dU, s); let r = 0.12; while (r > 0 && evalGroup(F, o.x - bend.x * r, o.y - bend.y * r, o.z - bend.z * r) > 0) r -= 0.0005; return r * 1000; };
    const arm = back(-0.1), at = [-0.08, -0.06, -0.05, -0.04, -0.03, -0.02, -0.01, 0, 0.01, 0.02].map(back);
    assert.ok(Math.max(...at) < arm + 2, `${frame} ${sex} ${pos} : bras ${arm.toFixed(0)} mm, puis vers le coude ${at.map((x) => x.toFixed(0)).join(' ')}`);
  }
});

test('vélo lointain et son ombre : le cadre, la fourche, le guidon et la selle restent entre les roues', async () => {
  const src = require('fs').readFileSync(path.join(MONDE, 'riders.js'), 'utf8');
  assert.doesNotMatch(src, /simplify\(far\.static, [^,()]+\)|far\.static = /, 'jamais allégé à l\'aveugle, sans dire quoi garder : ses roues prendraient tous les triangles');
  const { buildBike } = await imp('bike.js'), { speckBike } = await imp('riders.js');
  // surface (cm²) hors des roues et des moyeux, et au guidon : le vélo des coureurs éloignés la garde, à un dixième près
  const area = (g, L) => {
    const P = g.attributes.position, I = g.index, v = (k) => [P.getX(k), P.getY(k), P.getZ(k)], o = [0, 0];
    for (let i = 0; i < I.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => v(I.getX(i + k))), u = a.map((q, j) => b[j] - q), w = a.map((q, j) => c[j] - q), m = a.map((q, j) => (q + b[j] + c[j]) / 3);
      const S = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) * 5e3;
      if (Math.min(...[L.frontAxle, L.rearAxle].map((x) => Math.hypot(m[1] - x.y, m[2] - x.z))) > 0.37) o[0] += S;
      if (m[1] > L.cockpit.by - 0.02 && Math.abs(m[0]) > 0.15) o[1] += S;
    }
    return o;
  };
  for (const frame of ['aero', 'climber', 'allroad', 'gravel', 'tt']) {
    const far = buildBike({ frame, wheels: 'c65' }, 2, { round: true }), L = far.layout, P = far.static.attributes.position; let fork = 0, bar = 0, saddle = 0, tube = 0;
    assert.ok(far.static.index.count / 3 < 3500, 'reste léger');
    const speck = speckBike(far, 2000), full = area(far.static, L), kept = area(speck, L);
    assert.ok(speck.index.count / 3 <= 2000, `${frame} : vélo éloigné allégé`);
    full.forEach((q, i) => assert.ok(kept[i] > 0.9 * q, `${frame} : ${['cadre', 'guidon'][i]} de ${q.toFixed(0)} à ${kept[i].toFixed(0)} cm²`));
    for (let i = 0; i < P.count; i++) {
      const x = Math.abs(P.getX(i)), y = P.getY(i), z = P.getZ(i), d = Math.hypot(y - L.frontAxle.y, z - L.frontAxle.z);
      if (x > 0.036 && x < 0.075 && d > 0.09 && d < 0.3) fork++;
      if (y > L.cockpit.by - 0.02 && x > 0.15) bar++; if (y > L.saddle.y - 0.05 && Math.abs(z - L.saddle.z) < 0.15) saddle++; if (x < 0.05 && Math.hypot(y - L.BB.y, z - L.BB.z) < 0.08) tube++;
    }
    assert.ok(fork > 4 && bar > 4 && saddle > 4 && tube > 4, `${frame} : fourche ${fork}, guidon ${bar}, selle ${saddle}, boîtier ${tube}`);
  }
});

test('cintre : aucun étranglement, du milieu au bout, sur tous les cadres', async () => {
  const { buildBike, barPath } = await imp('bike.js');
  for (const frame of ['aero', 'climber', 'allroad', 'gravel']) for (const [low, thin] of [[0, false], [0, true], [1, true]]) {
    const b = buildBike({ frame, wheels: 'c45' }, low, { thin, parts: true }), g = b.static, P = g.attributes.position, I = g.index, pts = barPath(b.layout.cockpit, 1), A = P.array;
    // rayon mesuré autour de l'axe du cintre : du milieu d'un tronçon, dans 12 directions, première facette rencontrée
    const hit = (o, d) => { let best = 1; for (let t = 0; t < I.count; t += 3) { const [i, j, k] = [I.getX(t) * 3, I.getX(t + 1) * 3, I.getX(t + 2) * 3], e1 = [0, 1, 2].map((q) => A[j + q] - A[i + q]), e2 = [0, 1, 2].map((q) => A[k + q] - A[i + q]), s = [0, 1, 2].map((q) => o[q] - A[i + q]); if (Math.abs(s[0]) > 0.15 || Math.abs(s[1]) > 0.1 || Math.abs(s[2]) > 0.1) continue; const X = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], D = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], p = X(d, e2), det = D(e1, p); if (Math.abs(det) < 1e-14) continue; const u = D(s, p) / det, q = X(s, e1), v = D(d, q) / det, r = D(e2, q) / det; if (u >= 0 && v >= 0 && u + v <= 1 && r > 0 && r < best) best = r; } return best; };
    for (let i = 1; i < 14; i++) {
      const o = pts[i].clone().lerp(pts[i + 1], 0.5), dir = pts[i + 1].clone().sub(pts[i]).normalize(), u = o.clone().set(0, 1, 0).addScaledVector(dir, -dir.y).normalize(), w = u.clone().cross(dir);
      let wide = 0; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 6, d = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)); wide = Math.max(wide, hit(o.toArray(), d.toArray()) + hit(o.toArray(), d.clone().negate().toArray())); }
      assert.ok(wide > (low ? 0.0145 : 0.0175), `${frame} ${low} ${thin} : cintre large de ${(wide * 1000).toFixed(1)} mm au point ${i}`);
    }
  }
});

test('demi-précision : les couleurs et les poids seulement, jamais les positions ni les coordonnées de texture', async () => {
  const { half, halfTex } = await imp('glsl.js');
  assert.equal(half('vec3 P = vP, V = c - P; float a = f(b, c), d = 1.0;\nfloat g(vec2 p) { return 0.0; }', 'P'), 'vec3 P = vP, V = c - P; mediump float a = f(b, c), d = 1.0;\nfloat g(vec2 p) { return 0.0; }');
  assert.equal(half('float x = min(P, 1.0), w[9];', 'P'), 'mediump float x = min(P, 1.0), w[9];', 'un nom lu dans une expression ne compte pas');
  assert.match(halfTex('uniform sampler2DArray t; vec4 texA(sampler2DArray t, vec2 uv) { vec4 a = b; }'), /uniform mediump sampler2DArray t; mediump vec4 texA\(mediump sampler2DArray t, vec2 uv\) \{ mediump vec4 a/);
  const { GROUND_SHADE_LITE, GROUND_SHADE } = await imp('mat-ground.js'), { ROAD_SHADE_LITE } = await imp('mat-lite.js');
  assert.doesNotMatch(GROUND_SHADE, /mediump/, 'le moteur complet reste en pleine précision');
  for (const s of [GROUND_SHADE_LITE, ROAD_SHADE_LITE]) {
    assert.ok(s.match(/mediump (float|vec)/g).length > 25);
    for (const m of s.matchAll(/mediump (?:float|vec[234]) ([^;{}]*);/g)) assert.doesNotMatch(m[1], /^(P|Q|dist|fuv|uv|vRUV|u|px|dpx|dpy|g1|g2)\b/, m[1]);
  }
});

test('téléphone : feuillage éclairé aux sommets, sol et route par un éclairage court ; l\'éclairage complet revient près d\'une lampe', async () => {
  const src = (f) => require('fs').readFileSync(path.join(MONDE, f), 'utf8'), { LEAF_VERT, solidLit } = await imp('mat-lite.js'), { SHADOW_LEAF } = await imp('shadows.js');
  assert.match(LEAF_VERT, /void leafLight\(/); assert.match(SHADOW_LEAF, /float leafShadow\(vec3 vp\)/);
  assert.match(src('veg-material.js'), /if \(vegLeaf && uLtN < 0\.5\)/); assert.match(src('impostor.js'), /#ifdef VR_LEAF\s+if \(\$\{ANIME \? 'true' : 'uLtN < 0\.5'\}\)/);
  const s = solidLit('gAlb', 'gNorm', 'gRough', '0.0', 'gAO', 'gSun');
  assert.match(s, /#ifdef VR_AIR\s+if \(uLtN < 0\.5\)/); assert.doesNotMatch(s, /\bA_[A-Z]\b/, 'tous les noms sont remplacés');
  for (const f of ['terrain.js', 'road.js']) assert.match(src(f), /air: true, flat: true/);
});

test('téléphone : coureurs, vélos, murets et rochers par un éclairage court ; cheveux et abords d\'une lampe gardent le leur', async () => {
  const src = (f) => require('fs').readFileSync(path.join(MONDE, f), 'utf8'), { objectLit } = await imp('mat-lite.js');
  const s = objectLit({ ao: 'AO', spec: 'SP', skip: 'HAIR' });
  assert.match(s, /if \(uLtN < 0\.5 && !\(HAIR\)\)/); assert.match(s, /aoD = AO, sp = SP;/); assert.doesNotMatch(s, /\$\{|undefined/);
  assert.match(s, /if \(receiveShadow\)/); assert.match(s, /totalEmissiveRadiance/);
  for (const f of ['rider-bike.js', 'rider-shading.js', 'build-material.js', 'veg-rocks.js']) assert.match(src(f), /air: true, lit: /, f);
  assert.match(src('rider-shading.js'), /skip: 'bKind == 2'/);
  assert.match(src('lite.js'), /air && lit \? objectLit\(opts\.lit\) : ''/);
});

test('passe finale : lectures aux coordonnées préparées par le vertex shader', () => {
  const s = require('fs').readFileSync(path.join(MONDE, 'lite.js'), 'utf8'), frag = s.slice(s.indexOf('const FINAL_FRAG'), s.indexOf('const EYE_FRAG'));
  // SRC(p) : la lecture simple de la scène, hors du casque à deux yeux en une passe (js/multiview.js)
  assert.match(s, /#else\nuniform sampler2D tSrc;\n#define SRC\(p\) texture\(tSrc, p\)\n/);
  assert.equal((frag.match(/(SRC\(|texture\(tHalo, )v(Uv|NS\.xy|NS\.zw|EW\.xy|EW\.zw)\)/g) || []).length, 6);
  assert.equal((frag.match(/SRC0?\(|texture\(t(Src|Halo)/g) || []).length, 6, 'aucune autre lecture');
  assert.doesNotMatch(frag, /textureLod\(t(Src|Halo)/);
});

test('téléphone : la pose des coureurs éloignés attend une à quatre images de plus, jamais celle des proches', async () => {
  const { paceOf } = await imp('riders.js'), pace = [9, 22, 40, 70];
  assert.deepEqual([3, 9, 10, 30, 50, 200].map((d) => paceOf(d, pace)), [1, 1, 2, 3, 4, 5]);
  assert.deepEqual([10, 139, 141].map((d) => paceOf(d)), [1, 1, 3], 'ordinateur : inchangé');
});

test('téléphone : une seule liste lourde refaite par image, sans qu\'aucune attende plus de trois images', async () => {
  const { World } = await imp('world.js'), W = (lite) => ({ engine: { Q: { lite }, cut: false }, loading: false, _taken: false });
  const frame = (w, L) => { w._taken = false; return L.map((o) => World.prototype.turn.call(w, o)); };
  const w = W(1), L = [{}, {}, {}], wait = [0, 0, 0];
  for (let i = 0; i < 12; i++) {
    const got = frame(w, L);
    got.forEach((g, k) => { wait[k] = g ? 0 : wait[k] + 1; assert.ok(wait[k] <= 3, `liste ${k} : ${wait[k]} images d'attente`); });
    assert.ok(got.filter(Boolean).length <= (i % 4 === 3 ? 3 : 1), 'image ' + i);
  }
  w.engine.cut = true; assert.deepEqual(frame(w, L), [true, true, true], 'changement de plan : tout de suite');
  assert.deepEqual(frame(W(2), L), [true, true, true], 'Portable : inchangé');
  assert.deepEqual(frame(W(undefined), L), [true, true, true], 'ordinateur : inchangé');
});

test('téléphone : les photos d\'arbres ne lisent leur relief que là où il reste de l\'arbre', () => {
  const src = require('fs').readFileSync(path.join(MONDE, 'impostor.js'), 'utf8'), cut = src.indexOf('if (al < 0.03) discard;');
  const single = src.indexOf('#else\n        vec2 cI; vec4 f;');
  assert.ok(single > 0 && cut > single);
  assert.doesNotMatch(src.slice(single, cut), /uIN, impUv|IMP_N\(/);
  assert.match(src.slice(cut), /#ifndef IMP_BLEND[\s\S]*iN = IMP_N/);
});

test('silhouette d’un coureur : la nuque et le casque restent entiers, on ne voit pas au travers de la tête', async () => {
  const F = await imp('figures.js'), { QUALITY } = await imp('quality.js'), { figuresFor } = await imp('riders.js'), { REGION } = await imp('body.js');
  const recipes = figuresFor(QUALITY.mobile, {}).riders.filter((r) => !r.me);
  assert.ok(recipes.length);
  for (const r of recipes) {
    const body = F.cook(r)[2], low = F.silhouette(body, 1300), part = (g, k) => { let n = 0; for (let t = 0; t < g.index.count; t += 3) if (Math.round(g.attributes.aRef.getW(g.index.getX(t))) === k) n++; return n; };
    assert.ok(low.index.count <= body.index.count * 0.62, `bien plus légère : ${low.index.count / 3} triangles sur ${body.index.count / 3}`);
    for (const k of ['HELMET', 'HAIR']) assert.equal(part(low, REGION[k]), part(body, REGION[k]), k);
    // vue de dos et de trois quarts : chaque rayon qui touche la tête du modèle d'origine touche aussi celle de la silhouette
    const P = body.attributes.position; let top = -1e9, tz = 0; for (let i = 0; i < P.count; i++) if (P.getY(i) > top) { top = P.getY(i); tz = P.getZ(i); }
    for (const a of [0, 0.5, -0.5]) {
      const X = Math.cos(a), Z = Math.sin(a), N = 60, S = 0.3;      // plan de l'image : (x, z) tourné de a, et y
      const fill = (g) => {
        const Q = g.attributes.position, I = g.index.array, on = new Uint8Array(N * N);
        for (let t = 0; t < I.length; t += 3) {
          const [A, B, C] = [0, 1, 2].map((k) => { const i = I[t + k]; return [((Q.getX(i) * X + (Q.getZ(i) - tz) * Z) / S + 0.5) * N, (top - Q.getY(i)) / S * N]; });
          const d = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(d) < 1e-9) continue;
          for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))); y < Math.min(N, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))); x < Math.min(N, Math.max(A[0], B[0], C[0])); x++) {
            const u = ((x + 0.5 - A[0]) * (C[1] - A[1]) - (y + 0.5 - A[1]) * (C[0] - A[0])) / d, v = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (B[1] - A[1]) * (x + 0.5 - A[0])) / d;
            if (u >= 0 && v >= 0 && u + v <= 1) on[y * N + x] = 1;
          }
        }
        return on;
      };
      const full = fill(body), got = fill(low); let all = 0, miss = 0;
      // trous seulement : à un centimètre et plus du contour, qui peut s'amincir un peu
      const inside = (x, y) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!full[(y + j) * N + x + i]) return false; return true; };
      for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) if (inside(x, y)) { all++; if (!got[y * N + x]) miss++; }
      assert.ok(all > 1000 && miss <= all * 0.002, `de ${a} rad : ${miss} trous sur ${all}`);
    }
  }
});

test('avant-bras : du coude au poignet il s’affine sans se pincer, sur le modèle de près comme sur les modèles allégés', async () => {
  const F = await imp('figures.js'), B = await imp('body.js'), K = await imp('bike.js'), { QUALITY } = await imp('quality.js'), { figuresFor } = await imp('riders.js');
  const at = [0.3, 0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
  // plus petite épaisseur (mm) de chaque coupe du maillage, en travers de l'avant-bras droit
  const slices = (g, J) => {
    const P = g.attributes.position, I = g.index.array, si = g.attributes.aSkinI, sw = g.attributes.aSkinW, bones = ['uarmR', 'farmR', 'handR'].map((b) => B.B[b]), arm = new Uint8Array(P.count), v = J.elR.clone();
    for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (bones.includes(si.getComponent(i, k))) w += sw.getComponent(i, k); arm[i] = w > 0.5 ? 1 : 0; }
    const d = J.wrR.clone().sub(J.elR), L = d.length(); d.normalize(); const a = v.clone().set(1, 0, 0).addScaledVector(d, -d.x).normalize(), b = a.clone().cross(d);
    return at.map((t) => {
      const c = J.elR.clone().addScaledVector(d, t * L), cut = [], h = (i) => v.fromBufferAttribute(P, i).sub(c).dot(d);
      for (let q = 0; q < I.length; q += 3) {
        if (!arm[I[q]] || !arm[I[q + 1]] || !arm[I[q + 2]]) continue;
        for (let k = 0; k < 3; k++) { const i = I[q + k], j = I[q + (k + 1) % 3], hi = h(i), hj = h(j); if (hi * hj >= 0) continue; const p = v.clone().fromBufferAttribute(P, i).lerp(v.clone().fromBufferAttribute(P, j), hi / (hi - hj)).sub(c); if (p.length() < 0.075) cut.push([p.dot(a), p.dot(b)]); }
      }
      let thin = 1; for (let k = 0; k < 12; k++) { const x = Math.cos(k * Math.PI / 12), y = Math.sin(k * Math.PI / 12), e = cut.map((p) => p[0] * x + p[1] * y); thin = Math.min(thin, Math.max(...e) - Math.min(...e)); }
      return Math.round(thin * 1000);
    });
  };
  for (const q of ['mobile', 'portable']) for (const sex of ['m', 'f']) for (const r of figuresFor(QUALITY[q], { sex }).riders) {
    const M = B.morphology(r.gear.sex), L = K.frameLayout(r.gear.frame), J = B.restJoints(K.plan(L, r.gear.position, false, M), L.BB, M), [fine, mid, far] = F.cook(r);
    for (const [name, g, least] of [['de près', fine, 44], ['moyen', mid, 43], ['lointain', r.me ? null : far, 40], ['silhouette', r.me || q !== 'mobile' ? null : F.silhouette(far, 1300), 36]]) {
      if (!g) continue;
      const w = slices(g, J), id = `${q} ${sex} ${r.me ? 'joueur' : 'voisin'} ${name} : ${w.join(' ')} mm`;
      assert.ok(Math.min(...w) >= least, id);
      // pas de creux : aucune coupe nettement plus mince que toutes celles qui la suivent
      for (let k = 0; k < w.length - 2; k++) assert.ok(w[k] > Math.max(...w.slice(k + 1)) * 0.86, id);
    }
  }
});

test('allègement : les ourlets (cuissard, manches, chaussettes) restent droits, jusqu’à la silhouette', async () => {
  const F = await imp('figures.js'), B = await imp('body.js'), K = await imp('bike.js'), { QUALITY } = await imp('quality.js'), { figuresFor } = await imp('riders.js'), R = B.REGION;
  for (const sex of ['m', 'f']) {
    const r = figuresFor(QUALITY.mobile, { sex }).riders.find((q) => !q.me), M = B.morphology(sex), L = K.frameLayout(r.gear.frame), J = B.restJoints(K.plan(L, r.gear.position, false, M), L.BB, M), [, mid, far] = F.cook(r);
    for (const [name, g, most] of [['moyen', mid, 0.02], ['lointain', far, 0.02], ['silhouette', F.silhouette(far, 1300), 0.03]]) {
      // l'ourlet se dessine là où les poids du tissu et de la peau s'égalent (aRegW) : étendue de cette ligne le long de la cuisse droite
      const P = g.attributes.position, W = g.attributes.aRegW, ref = g.attributes.aRef, I = g.index.array, d = J.knR.clone().sub(J.hipR).normalize(), v = d.clone(), u = d.clone(), at = [];
      for (let q = 0; q < I.length; q += 3) for (let k = 0; k < 3; k++) {
        const i = I[q + k], j = I[q + (k + 1) % 3]; if (![i, j].every((n) => [R.SHORTS, R.SKIN].includes(Math.round(ref.getW(n))))) continue;
        const a = W.getY(i) - W.getZ(i), b = W.getY(j) - W.getZ(j); if (a * b >= 0) continue;
        v.fromBufferAttribute(P, i).lerp(u.fromBufferAttribute(P, j), a / (a - b)); if (v.x > 0) at.push(v.sub(J.hipR).dot(d));
      }
      assert.ok(at.length > 4, name); at.sort((a, b) => a - b);
      assert.ok(at[at.length - 1] - at[0] < most, `${sex} ${name} : ourlet étalé sur ${((at[at.length - 1] - at[0]) * 1000).toFixed(0)} mm`);
    }
  }
});
