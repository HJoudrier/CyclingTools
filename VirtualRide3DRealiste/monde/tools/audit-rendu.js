#!/usr/bin/env node
/* author : Hugo Joudrier-Faure */
/* Audit du rendu du monde réaliste (Virtual Ride 3D Réaliste), outil de développement non publié.
 *
 * Charge VirtualRide3DRealiste/monde/index.html dans Chromium (Playwright), instrumente l'API WebGL de l'extérieur (le code du jeu n'est
 * pas touché) et produit, pour chaque combinaison appareil × qualité × scène :
 *   - des captures d'écran (jeu sans compteur ni boutons) et des mesures d'image (luminance, pixels brûlés ou écrasés, netteté) ;
 *   - des mesures du pipeline, par image : appels de dessin, triangles, passes de rendu, lectures GPU, mémoire des textures et des
 *     tampons, échantillons MSAA, extensions demandées, programmes de shader ;
 *   - le verdict de chaque mesure contre les budgets de tools/budgets-rendu.json.
 *
 * LIMITE À GARDER EN TÊTE : sans carte graphique, Chromium rend par logiciel (SwiftShader). Les nombres d'appels, de triangles, de passes
 * et d'octets sont ceux que le jeu envoie réellement au GPU : ils valent pour un téléphone. Les images par seconde, elles, ne valent
 * RIEN en valeur absolue (le processeur fait le travail du GPU) : on ne les compare qu'entre elles. La chauffe, la batterie et la
 * vraie fluidité se vérifient sur l'appareil.
 *
 * Usage : node audit-rendu.js [--out DOSSIER] [--cible telephone|portable|pc] [--profils a,b] [--q a,b|toutes]
 *                             [--scenes jour,contrejour,pluie,nuit|toutes] [--cameras 3] [--echelle 0.5] [--limites mobile] [--coureurs 24] [--style anime]
 *                             [--url http://hote:port] [--attente 5000]
 *        ou : node audit-rendu.js --vitrine [--configs route,chrono,gravel,vtt,ville] [--out DOSSIER]
 *             (le vélo et le cycliste de près, sous 6 angles, et le coût en triangles d'un coureur ; voir aussi audit-modeles.js)
 * Sans --url, il sert lui-même la racine du dépôt. Sans --out, il écrit dans le dossier temporaire du système (jamais dans le dépôt). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const BUDGETS_FILE = path.join(__dirname, 'budgets-rendu.json');
const ENGINE_FILE = path.join(ROOT, 'VirtualRide3DRealiste', 'monde', 'js', 'quality.js');

/* ---------- appareils et scènes ---------- */

const PROFILS = {
  'telephone-paysage': { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'telephone-portrait': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'portable': { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: true },
  'pc': { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
};

/** Les scènes couvrent les conditions de lumière les plus exigeantes pour un rendu photo-réaliste. */
const SCENES = {
  jour: { params: 'hour=10.5&doy=196&demo=marmottes&cam=chase', nuit: false, note: 'plein jour, été, montagne : exposition, ombres, végétation, horizon' },
  contrejour: { params: 'hour=19.4&doy=196&demo=marmottes&cam=chase', nuit: false, note: 'soleil bas dans l\'axe : halo, brouillard coloré, ombres longues, banding du ciel' },
  pluie: { params: 'hour=15&doy=250&wx=pluie&demo=campagne&cam=chase', nuit: false, note: 'chaussée mouillée, pluie, ciel couvert : reflets, particules' },
  nuit: { params: 'hour=23.5&doy=196&demo=campagne&cam=chase', nuit: true, note: 'nuit : phare, lune, fenêtres, bruit de l\'exposition automatique' },
};

/* ---------- budgets et verdicts (logique pure, testée dans tests/audit-rendu.test.js) ---------- */

/** Octets par pixel des formats internes WebGL 2 courants (valeurs numériques de l'API). */
const FORMAT_BYTES = {
  0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1, /* RGBA, RGB, LUMINANCE, LUMINANCE_ALPHA, ALPHA */
  0x8058: 4, 0x8051: 3, 0x8229: 1, 0x822B: 2, 0x8C43: 4, 0x8C41: 3, /* RGBA8, RGB8, R8, RG8, SRGB8_ALPHA8, SRGB8 */
  0x881A: 8, 0x881B: 6, 0x822D: 2, 0x822F: 4, 0x8814: 16, 0x8815: 12, 0x822E: 4, 0x8230: 8, /* RGBA16F, RGB16F, R16F, RG16F, RGBA32F, RGB32F, R32F, RG32F */
  0x8C3A: 4, 0x8059: 4, 0x8D62: 2, /* R11F_G11F_B10F, RGB10_A2, RGB565 */
  0x81A5: 2, 0x81A6: 3, 0x81A7: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 5, /* DEPTH16, DEPTH24, DEPTH32 (composante), DEPTH32F, DEPTH24_STENCIL8, DEPTH32F_STENCIL8 */
  0x8D48: 1, 0x8D40: 0, /* STENCIL_INDEX8 */
  0x8D7C: 4, 0x8D8E: 4, 0x8D70: 4, 0x8236: 4, 0x8D7B: 8, 0x8D7A: 4, /* RGBA8UI, RGBA8I, RGBA32UI et assimilés (approximation) */
};
const FORMAT_FLOAT = new Set([0x881A, 0x881B, 0x822D, 0x822F, 0x8814, 0x8815, 0x822E, 0x8230, 0x8C3A]);
const bytesPerPixel = (fmt) => (FORMAT_BYTES[fmt] != null ? FORMAT_BYTES[fmt] : 4);

/** Octets d'une texture : niveaux définis (liste { w, h, d, fmt }) ; `mipGenere` ajoute la chaîne de mips complète sous le niveau 0. */
function textureBytes(levels, mipGenere) {
  let total = 0;
  let base = 0;
  let mips = false;
  for (const lv of levels) {
    const b = lv.w * lv.h * (lv.d || 1) * bytesPerPixel(lv.fmt);
    total += b;
    if (lv.level === 0) base += b; else mips = true;
  }
  if (mipGenere && !mips) total = Math.round(base * 4 / 3);
  return total;
}

function loadBudgets(file) { return JSON.parse(fs.readFileSync(file || BUDGETS_FILE, 'utf8')); }

/** Compare les mesures d'une scène aux limites d'une cible. Rend [{ cle, valeur, limite, statut: 'ok' | 'depasse' | 'info' }]. */
function evaluate(m, cible) {
  const L = cible.limites;
  const out = [];
  const add = (cle, valeur, limite, unite, pourquoi) => {
    out.push({ cle, valeur, limite, unite, pourquoi: pourquoi || '', statut: limite == null ? 'info' : (valeur <= limite ? 'ok' : 'depasse') });
  };
  const g = m.gl;
  add('appels_de_dessin_par_image', Math.round(g.drawsPerFrame), L.appels_de_dessin_par_image.max, '', L.appels_de_dessin_par_image.pourquoi);
  add('triangles_par_image', Math.round(g.trisPerFrame), L.triangles_par_image.max, '', L.triangles_par_image.pourquoi);
  add('passes_de_rendu_par_image', +g.passesPerFrame.toFixed(1), L.passes_de_rendu_par_image.max, '', L.passes_de_rendu_par_image.pourquoi);
  add('lectures_gpu_par_image', +g.readPixelsPerFrame.toFixed(2), L.lectures_gpu_par_image.max, '', L.lectures_gpu_par_image.pourquoi);
  add('memoire_textures_et_tampons_mo', Math.round(g.memoryMB), L.memoire_textures_et_tampons_mo.max, 'Mo', L.memoire_textures_et_tampons_mo.pourquoi);
  add('plus_grande_texture_px', g.maxTexDim, L.plus_grande_texture_px.max, 'px', L.plus_grande_texture_px.pourquoi);
  add('echantillons_msaa_max', g.msaaMax, L.echantillons_msaa_max.max, '×', L.echantillons_msaa_max.pourquoi);
  add('pixels_internes_mpx', +m.nativeMpx.toFixed(2), L.pixels_internes_mpx.max, 'Mpx', L.pixels_internes_mpx.pourquoi);
  add('programmes_shader', g.programs, L.programmes_shader.max, '', L.programmes_shader.pourquoi);
  // interdits
  if (cible.interdits) {
    const msaaFlottant = g.msaa.filter((r) => r.samples > 1 && r.float);
    if (cible.interdits.tampon_couleur_flottant_multi_echantillonne) {
      out.push({ cle: 'tampon_couleur_flottant_multi_echantillonne', valeur: msaaFlottant.length, limite: 0, unite: '', pourquoi: cible.interdits.tampon_couleur_flottant_multi_echantillonne, statut: msaaFlottant.length ? 'depasse' : 'ok' });
    }
    const risque = (cible.interdits.extensions_a_risque || []).filter((e) => g.extensions.includes(e));
    if ((cible.interdits.extensions_a_risque || []).length) {
      out.push({ cle: 'extensions_a_risque', valeur: risque.join(', ') || 'aucune', limite: 'aucune', unite: '', pourquoi: 'extensions mal ou pas prises en charge sur une partie des mobiles', statut: risque.length ? 'depasse' : 'ok' });
    }
  }
  return out;
}

/** Alertes sur les mesures d'image (voir budgets.images). */
function evaluateImage(img, scene, B) {
  const I = B.images;
  const out = [];
  const nuit = scene === 'nuit' || (I.luminance_moyenne.sauf_scenes || []).includes(scene);
  if (!nuit && img.lumaMean < I.luminance_moyenne.min) out.push('image sombre (luminance moyenne ' + img.lumaMean.toFixed(2) + ')');
  if (!nuit && img.lumaMean > I.luminance_moyenne.max) out.push('image claire (luminance moyenne ' + img.lumaMean.toFixed(2) + ')');
  if (img.clipped > I.part_de_pixels_brules_max) out.push((img.clipped * 100).toFixed(1) + ' % de pixels brûlés');
  if (!nuit && img.crushed > I.part_de_pixels_ecrases_max) out.push((img.crushed * 100).toFixed(1) + ' % de pixels écrasés dans le noir');
  if (!nuit && img.sharp < I.nettete_min) out.push('image floue (netteté ' + img.sharp.toFixed(1) + ')');
  return out;
}

/** Qualités déclarées par le moteur (les paliers existants : on ne les suppose pas). */
function listQualities(src) {
  const text = src != null ? src : fs.readFileSync(ENGINE_FILE, 'utf8');
  const m = text.match(/export const QUALITY = \{([\s\S]*?)\n\};/);
  if (!m) return [];
  return [...m[1].matchAll(/^\s{2}(\w+):\s*\{/gm)].map((x) => x[1]);
}

/* ---------- instrumentation WebGL (exécutée dans la page, avant le jeu) ---------- */

function glProbe(limitsMobile) {
  const W = window;
  const S = W.__gl = {
    frames: 0, draws: 0, tris: 0, binds: 0, reads: 0, programs: new Set(), ext: new Set(), msaa: [], vp: new Map(),
    live: new Set(), unit: 0, bound: new Map(), rb: null, rbs: new Set(), fb: null,
  };
  const raf = W.requestAnimationFrame.bind(W);
  W.requestAnimationFrame = (cb) => raf((t) => { S.frames++; cb(t); });
  const FLOAT = new Set([0x881A, 0x881B, 0x822D, 0x822F, 0x8814, 0x8815, 0x822E, 0x8230, 0x8C3A]);
  const MOBILE = { 0x0D33: 4096, 0x84E8: 4096, 0x8D57: 4, 0x8872: 16, 0x8B4C: 16, 0x8DFB: 256, 0x8DFD: 224, 0x8DFC: 15 };
  const MOBILE_NO_EXT = new Set(['EXT_float_blend', 'OES_texture_float_linear', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb']);
  for (const proto of [W.WebGL2RenderingContext && W.WebGL2RenderingContext.prototype, W.WebGLRenderingContext && W.WebGLRenderingContext.prototype]) {
    if (!proto) continue;
    const wrap = (name, fn) => { const o = proto[name]; if (typeof o !== 'function') return; proto[name] = function (...a) { fn.call(this, a); return o.apply(this, a); }; };
    const tris = (mode, n, inst) => { S.draws++; if (mode === 4) S.tris += (n / 3) * (inst || 1); else if (mode === 5 || mode === 6) S.tris += Math.max(0, n - 2) * (inst || 1); };
    wrap('drawArrays', (a) => tris(a[0], a[2]));
    wrap('drawElements', (a) => tris(a[0], a[1]));
    wrap('drawArraysInstanced', (a) => tris(a[0], a[2], a[3]));
    wrap('drawElementsInstanced', (a) => tris(a[0], a[1], a[4]));
    wrap('drawRangeElements', (a) => tris(a[0], a[3]));
    wrap('bindFramebuffer', (a) => { if (S.fb !== a[1]) S.binds++; S.fb = a[1]; });
    wrap('readPixels', () => { S.reads++; });
    wrap('viewport', (a) => { const k = a[2] + '×' + a[3]; S.vp.set(k, (S.vp.get(k) || 0) + 1); });
    wrap('linkProgram', (a) => { S.programs.add(a[0]); });
    wrap('activeTexture', (a) => { S.unit = a[0] - 0x84C0; });
    wrap('bindTexture', (a) => { S.bound.set(S.unit + ':' + a[0], a[1]); });
    const lv = (tex, target, level, w, h, d, fmt) => { if (!tex) return; (tex.__lv = tex.__lv || new Map()).set(target + ':' + level, { level, w, h, d, fmt }); S.live.add(tex); };
    const cur = (target) => S.bound.get(S.unit + ':' + target);
    wrap('texImage2D', (a) => {
      const t = cur(a[0]); const big = a.length >= 9;
      const src = big ? null : a[5];
      lv(t, a[0], a[1], big ? a[3] : (src && (src.width || src.videoWidth || src.naturalWidth)) || 0, big ? a[4] : (src && (src.height || src.videoHeight || src.naturalHeight)) || 0, 1, a[2]);
    });
    wrap('texImage3D', (a) => lv(cur(a[0]), a[0], a[1], a[3], a[4], a[5], a[2]));
    wrap('texStorage2D', (a) => { const t = cur(a[0]); if (!t) return; for (let l = 0; l < a[1]; l++) lv(t, a[0], l, Math.max(1, a[3] >> l), Math.max(1, a[4] >> l), 1, a[2]); });
    wrap('texStorage3D', (a) => { const t = cur(a[0]); if (!t) return; for (let l = 0; l < a[1]; l++) lv(t, a[0], l, Math.max(1, a[3] >> l), Math.max(1, a[4] >> l), a[5], a[2]); });
    wrap('generateMipmap', (a) => { const t = cur(a[0]); if (t) t.__gen = true; });
    wrap('deleteTexture', (a) => { S.live.delete(a[0]); });
    wrap('bindRenderbuffer', (a) => { S.rb = a[1]; });
    wrap('deleteRenderbuffer', (a) => { S.rbs.delete(a[0]); });
    wrap('renderbufferStorage', (a) => { if (S.rb) { S.rb.__s = { samples: 0, fmt: a[1], w: a[2], h: a[3] }; S.rbs.add(S.rb); } });
    wrap('renderbufferStorageMultisample', (a) => {
      if (!S.rb) return;
      S.rb.__s = { samples: a[1], fmt: a[2], w: a[3], h: a[4] }; S.rbs.add(S.rb);
      S.msaa.push({ samples: a[1], fmt: a[2], w: a[3], h: a[4], float: FLOAT.has(a[2]) });
    });
    const getExt = proto.getExtension;
    proto.getExtension = function (n) { S.ext.add(n); if (limitsMobile && MOBILE_NO_EXT.has(n)) return null; return getExt.call(this, n); };
    if (limitsMobile) {
      const gp = proto.getParameter;
      proto.getParameter = function (p) { return Object.prototype.hasOwnProperty.call(MOBILE, p) ? Math.min(MOBILE[p], gp.call(this, p)) : gp.call(this, p); };
    }
  }
}

/** Remet en une photo les compteurs de la page (appelée avant et après la fenêtre de mesure). */
function glSnapshot() {
  const S = window.__gl;
  const levels = [];
  for (const t of S.live) levels.push({ gen: !!t.__gen, lv: [...(t.__lv || new Map()).values()] });
  const rbs = [...S.rbs].map((r) => r.__s).filter(Boolean);
  const vp = [...S.vp.entries()];
  return { frames: S.frames, draws: S.draws, tris: S.tris, binds: S.binds, reads: S.reads, programs: S.programs.size, ext: [...S.ext], msaa: S.msaa.slice(-12), levels, rbs, vp };
}

/** Résolutions des passes pendant la fenêtre de mesure seule (les rendus du chargement, nombreux et petits, sont écartés). */
function viewportsDelta(va, vb) {
  const prev = new Map(va);
  return vb.map(([k, c]) => [k, c - (prev.get(k) || 0)]).filter(([, c]) => c > 0).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, c]) => k + ' (' + c + ')');
}

/** Réduit deux photos en mesures par image. */
function reduceGl(a, b) {
  const n = Math.max(1, b.frames - a.frames);
  const FLOAT = FORMAT_FLOAT;
  let texBytes = 0; let maxTex = 0;
  for (const t of b.levels) {
    texBytes += textureBytes(t.lv, t.gen);
    for (const l of t.lv) maxTex = Math.max(maxTex, l.w, l.h);
  }
  let rbBytes = 0;
  for (const r of b.rbs) { rbBytes += r.w * r.h * bytesPerPixel(r.fmt) * Math.max(1, r.samples); maxTex = Math.max(maxTex, r.w, r.h); }
  const vus = new Set();
  const msaa = [];
  for (const r of b.msaa) {
    const k = r.samples + '/' + r.fmt + '/' + r.w + '/' + r.h;
    if (!vus.has(k)) { vus.add(k); msaa.push({ samples: r.samples, fmt: '0x' + r.fmt.toString(16), w: r.w, h: r.h, float: FLOAT.has(r.fmt) }); }
  }
  return {
    framesMeasured: n,
    drawsPerFrame: (b.draws - a.draws) / n,
    trisPerFrame: (b.tris - a.tris) / n,
    passesPerFrame: (b.binds - a.binds) / n,
    readPixelsPerFrame: (b.reads - a.reads) / n,
    programs: b.programs,
    lourdes: b.levels.map((t) => { const l = t.lv[0] || {}; return { mo: +(textureBytes(t.lv, t.gen) / 1048576).toFixed(1), taille: [l.w, l.h, l.d].filter((x) => x > 1).join('×'), fmt: '0x' + (l.fmt || 0).toString(16) }; }).sort((x, y) => y.mo - x.mo).slice(0, 24),
    memoryMB: (texBytes + rbBytes) / 1048576,
    textureMB: texBytes / 1048576,
    bufferMB: rbBytes / 1048576,
    textureCount: b.levels.length,
    maxTexDim: maxTex,
    msaa,
    msaaMax: msaa.reduce((m, r) => Math.max(m, r.samples), 0),
    extensions: b.ext.sort(),
    viewports: viewportsDelta(a.vp, b.vp),
  };
}

/* ---------- mesures d'image (exécutées dans une page vierge) ---------- */

async function imageMetrics(page, png) {
  return page.evaluate(async (b64) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
    const k = Math.min(1, 640 / bmp.width);
    const w = Math.max(8, Math.round(bmp.width * k)); const h = Math.max(8, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    const N = w * h; const Y = new Float32Array(N);
    let sum = 0; let r = 0; let g = 0; let bl = 0; let sat = 0; let clip = 0; let crush = 0;
    const hist = new Uint32Array(256);
    for (let i = 0; i < N; i++) {
      const R = d[i * 4] / 255; const G = d[i * 4 + 1] / 255; const B = d[i * 4 + 2] / 255;
      const y = 0.2126 * R + 0.7152 * G + 0.0722 * B; Y[i] = y; sum += y; r += R; g += G; bl += B;
      const mx = Math.max(R, G, B); const mn = Math.min(R, G, B); sat += mx > 0 ? (mx - mn) / mx : 0;
      if (y >= 0.98) clip++; if (y <= 0.02) crush++;
      hist[Math.min(255, Math.round(y * 255))]++;
    }
    const pct = (p) => { let a = 0; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= p * N) return i / 255; } return 1; };
    let lap = 0; let lap2 = 0; let cnt = 0;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const v = 4 * Y[j * w + i] - Y[j * w + i - 1] - Y[j * w + i + 1] - Y[(j - 1) * w + i] - Y[(j + 1) * w + i];
      lap += v; lap2 += v * v; cnt++;
    }
    const lapVar = (lap2 / cnt - (lap / cnt) ** 2) * 1e4;
    return { lumaMean: sum / N, lumaP1: pct(0.01), lumaP99: pct(0.99), clipped: clip / N, crushed: crush / N, saturation: sat / N, rgb: [r / N, g / N, bl / N], sharp: lapVar };
  }, png.toString('base64'));
}

/* ---------- serveur statique minimal ---------- */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.normalize(path.join(ROOT, decodeURIComponent(req.url.split('?')[0])));
      if (!p.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(p, (e, buf) => {
        if (e) { res.writeHead(404); res.end('404'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
        res.end(buf);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + srv.address().port }));
  });
}


/* ---------- la vitrine : le vélo et le cycliste de près, sous plusieurs angles (sans toucher au jeu : souris et molette) ---------- */

/** Équipements photographiés : un par famille de vélo ; la première est aussi photographiée en cycliste (f). */
const VITRINE_CONFIGS = {
  route: { q: 'frame=aero&wheels=c65&tire=road&position=hoods_bent&helmet=aero&clothing=fitted&glasses=sport&shoes=carbon&sex=m', sexes: ['m', 'f'] },
  chrono: { q: 'frame=tt&wheels=disc&tire=race&position=tt_pro&helmet=tt&clothing=skinsuit_tt&glasses=shield&shoes=aero&sex=m', sexes: ['m'] },
  gravel: { q: 'frame=gravel&wheels=gravel&tire=gravel&position=drops&helmet=road&clothing=fitted&glasses=sport&shoes=mtb&sex=m', sexes: ['m'] },
  vtt: { q: 'frame=mtb&wheels=alu&tire=mtb&position=upright&helmet=city&clothing=loose&glasses=none&shoes=mtb&sex=m', sexes: ['m'] },
  ville: { q: 'frame=city&wheels=alu&tire=training&position=upright&helmet=city&clothing=loose&glasses=none&shoes=flat&sex=m', sexes: ['m'] },
};
/* repère de la vitrine : yaw 0 = de face, π/2 = de profil, π = de dos ; la vue de départ est (yaw -1,08 ; pitch 0,18 ; distance 3,1) */
const VITRINE_VUES = {
  'trois-quarts': { yaw: -1.08, pitch: 0.18, zoom: 0 },
  profil: { yaw: Math.PI / 2, pitch: 0.1, zoom: 0 },
  face: { yaw: 0, pitch: 0.1, zoom: 0 },
  dos: { yaw: Math.PI, pitch: 0.1, zoom: 0 },
  'haut-trois-quarts': { yaw: -1.08, pitch: 0.18, zoom: 6 },
  'haut-profil': { yaw: Math.PI / 2, pitch: 0.05, zoom: 6 },
};

/** Place la caméra de la vitrine : double-clic (vue de départ), glisser (yaw, pitch), molette (zoom). Rend les pixels de glissement. */
function geste(vue) {
  return { dx: (-1.08 - vue.yaw) / 0.008, dy: (vue.pitch - 0.18) / 0.006, molette: vue.zoom };
}

async function auditVitrine(browser, base, out, A) {
  const noms = A.configs ? String(A.configs).split(',') : Object.keys(VITRINE_CONFIGS);
  for (const n of noms) if (!VITRINE_CONFIGS[n]) { console.error('Équipement inconnu : ' + n + ' (' + Object.keys(VITRINE_CONFIGS).join(', ') + ')'); process.exit(2); }
  const res = [];
  for (const nom of noms) for (const sexe of VITRINE_CONFIGS[nom].sexes) {
    const q = VITRINE_CONFIGS[nom].q.replace(/sex=m/, 'sex=' + sexe);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(`(${glProbe.toString()})(false)`);
    const page = await ctx.newPage();
    const messages = [];
    page.on('console', (m) => { if (m.type() === 'error') messages.push(m.text().slice(0, 240)); });
    page.on('pageerror', (e) => messages.push('exception : ' + String(e.message).slice(0, 240)));
    const cout = {};
    for (const rider of [1, 0]) {   // avec puis sans le cycliste : la différence est le coût du corps
      await page.goto(base + '/VirtualRide3DRealiste/monde/vitrine.html?' + q + '&rider=' + rider, { waitUntil: 'load' });
      await page.waitForTimeout(4500);
      const a = await page.evaluate(glSnapshot); await page.waitForTimeout(2500); const b = await page.evaluate(glSnapshot);
      const g = reduceGl(a, b);
      cout[rider ? 'avec' : 'sans'] = { appels: g.drawsPerFrame, triangles: g.trisPerFrame };
    }
    await page.goto(base + '/VirtualRide3DRealiste/monde/vitrine.html?' + q, { waitUntil: 'load' });
    await page.waitForTimeout(4500);
    const shots = [];
    const box = await page.locator('#view').boundingBox();
    for (const [vn, vue] of Object.entries(VITRINE_VUES)) {
      const g = geste(vue);
      await page.mouse.dblclick(box.x + 640, box.y + 400);
      const x0 = box.x + 700, y0 = box.y + 300;
      await page.mouse.move(x0, y0); await page.mouse.down();
      await page.mouse.move(x0 + g.dx, y0 + g.dy, { steps: 8 }); await page.mouse.up();
      for (let i = 0; i < g.molette; i++) await page.mouse.wheel(0, -100);
      await page.waitForTimeout(900);
      await page.addStyleTag({ content: '.tools,.hint{visibility:hidden!important}' });
      const file = path.join(out, ['vitrine', nom, sexe, vn].join('_') + '.png');
      fs.writeFileSync(file, await page.screenshot());
      shots.push({ vue: vn, fichier: file });
    }
    res.push({ equipement: nom, sexe, url: q, cout: { avec_cycliste: cout.avec, velo_seul: cout.sans, cycliste_seul: { appels: cout.avec.appels - cout.sans.appels, triangles: cout.avec.triangles - cout.sans.triangles } }, captures: shots, messages });
    await ctx.close();
  }
  return res;
}

/* ---------- exécution ---------- */

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { o[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
  return o;
}

async function main() {
  const A = parseArgs(process.argv.slice(2));
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { console.error('Playwright est introuvable (require("playwright")). Voir l\'environnement de la session.'); process.exit(2); }
  const B = loadBudgets();
  const cibleNom = A.cible || 'telephone';
  const cible = B.cibles[cibleNom];
  if (!cible) { console.error('Cible inconnue : ' + cibleNom + ' (' + Object.keys(B.cibles).join(', ') + ')'); process.exit(2); }
  const tiers = listQualities();
  const qualites = !A.q || A.q === 'toutes' ? tiers : String(A.q).split(',');
  for (const q of qualites) if (!tiers.includes(q)) { console.error('Qualité inconnue : ' + q + ' (' + tiers.join(', ') + ')'); process.exit(2); }
  const profils = String(A.profils || (cibleNom === 'telephone' ? 'telephone-paysage' : cibleNom === 'portable' ? 'portable' : 'pc')).split(',');
  for (const p of profils) if (!PROFILS[p]) { console.error('Profil inconnu : ' + p + ' (' + Object.keys(PROFILS).join(', ') + ')'); process.exit(2); }
  const scenes = !A.scenes ? ['jour'] : A.scenes === 'toutes' ? Object.keys(SCENES) : String(A.scenes).split(',');
  for (const s of scenes) if (!SCENES[s]) { console.error('Scène inconnue : ' + s + ' (' + Object.keys(SCENES).join(', ') + ')'); process.exit(2); }
  const nCam = Math.max(1, +(A.cameras || 3));
  const echelle = A.echelle ? +A.echelle : 0.5;
  const attente = +(A.attente || 5000);
  const out = A.out && A.out !== true ? path.resolve(A.out) : fs.mkdtempSync(path.join(os.tmpdir(), 'audit-rendu-'));
  fs.mkdirSync(out, { recursive: true });
  if (out.startsWith(ROOT + path.sep)) console.error('Attention : le dossier de sortie est dans le dépôt ; préfère le dossier temporaire de la session.');

  let base = A.url; let srv = null;
  if (!base) { const s = await serve(); base = s.base; srv = s.srv; }
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (A.vitrine) {
    try {
      const v = await auditVitrine(browser, base, out, A);
      fs.writeFileSync(path.join(out, 'rapport-vitrine.json'), JSON.stringify({ date: new Date().toISOString(), avertissement: 'Vitrine : studio neutre, éclairage et ombres propres à la vitrine (pas ceux de la course). Le cycliste pédale en continu : la phase du pédalier varie d\'une capture à l\'autre.', resultats: v }, null, 2));
      const L = ['Dossier : ' + out, 'Vitrine : le modèle seul, sous 6 angles (3/4, profil, face, dos, et deux vues rapprochées).'];
      for (const r of v) {
        L.push('', '## ' + r.equipement + ' · ' + r.sexe);
        L.push('  coût par image (ombre portée de la vitrine comprise) : cycliste seul ' + Math.round(r.cout.cycliste_seul.triangles) + ' triangles / ' + Math.round(r.cout.cycliste_seul.appels) + ' appels ; vélo seul ' + Math.round(r.cout.velo_seul.triangles) + ' triangles / ' + Math.round(r.cout.velo_seul.appels) + ' appels');
        for (const c of r.captures) L.push('  ' + c.vue + ' : ' + c.fichier);
        if (r.messages.length) L.push('  console : ' + r.messages.slice(0, 4).join(' || '));
      }
      console.log(L.join('\n'));
      fs.writeFileSync(path.join(out, 'synthese-vitrine.txt'), L.join('\n'));
    } finally { await browser.close(); if (srv) srv.close(); }
    return;
  }
  const results = [];
  const aide = await (await browser.newContext()).newPage(); // page vierge pour mesurer les images
  try {
    for (const prof of profils) for (const q of qualites) for (const sc of scenes) {
      const ctx = await browser.newContext(PROFILS[prof]);
      await ctx.addInitScript(`(${glProbe.toString()})(${A.limites === 'mobile'})`);
      const page = await ctx.newPage();
      const messages = [];
      page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver Message/.test(m.text()))) messages.push(m.type() + ' : ' + m.text().slice(0, 240)); });
      page.on('pageerror', (e) => messages.push('exception : ' + String(e.message).slice(0, 240)));
      const url = base + '/VirtualRide3DRealiste/monde/index.html?' + SCENES[sc].params + '&q=' + q + '&stats=1&scale=' + echelle + (A.coureurs ? '&n=' + (+A.coureurs) : '') + (A.style ? '&style=' + A.style : '');
      const t0 = Date.now();
      await page.goto(url, { waitUntil: 'load' });
      let charge = true;
      try { await page.waitForSelector('#loading.done', { timeout: 240000 }); } catch (e) { charge = false; }
      const loadMs = Date.now() - t0;
      const renderer = await page.evaluate(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); if (!g) return 'pas de WebGL 2'; const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); });
      if (!charge) {
        const txt = await page.evaluate(() => (document.getElementById('ld-text') || {}).textContent || '');
        results.push({ profil: prof, qualite: q, scene: sc, echec: 'le monde ne s\'est pas chargé : ' + txt, messages });
        await ctx.close();
        continue;
      }
      await page.waitForTimeout(attente);
      const a = await page.evaluate(glSnapshot);
      await page.waitForTimeout(attente);
      const b = await page.evaluate(glSnapshot);
      const gl = reduceGl(a, b);
      const stats = await page.evaluate(() => (document.getElementById('stats') || {}).textContent || '');
      const sm = stats.match(/(\d+) i\/s · (\d+)×(\d+) \((\d+) %\)/);
      const scale = sm ? +sm[4] / 100 : echelle;
      const sw = sm ? +sm[2] : 0; const sh = sm ? +sm[3] : 0;
      const nativeMpx = sm ? (sw / scale) * (sh / scale) / 1e6 : 0;
      const shots = [];
      for (let c = 0; c < nCam; c++) {
        if (c > 0) { await page.keyboard.press('c'); await page.waitForTimeout(1500); }
        await page.evaluate(() => document.body.classList.add('__shot'));
        await page.addStyleTag({ content: '.__shot #stats,.__shot .tools,.__shot .toast,.__shot .menu{visibility:hidden!important}' });
        const png = await page.screenshot();
        await page.evaluate(() => document.body.classList.remove('__shot'));
        const file = path.join(out, [prof, q, sc, 'cam' + c].join('_') + '.png');
        fs.writeFileSync(file, png);
        const img = await imageMetrics(aide, png);
        shots.push({ camera: c, fichier: file, image: img, alertes: evaluateImage(img, sc, B) });
      }
      const m = { profil: prof, qualite: q, scene: sc, url, rendu: renderer, chargementMs: loadMs, stats: { texte: stats.replace(/\n/g, ' | '), fps: sm ? +sm[1] : null, echelle: scale, largeur: sw, hauteur: sh }, nativeMpx, gl, messages };
      m.verdict = evaluate(m, cible);
      m.captures = shots;
      results.push(m);
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (srv) srv.close();
  }
  const rapport = { date: new Date().toISOString(), cible: cibleNom, libelleCible: cible.libelle, limitesMobile: A.limites === 'mobile', echelleRendu: echelle,
    avertissement: 'Rendu logiciel (SwiftShader) : les images par seconde ne sont pas celles d\'un appareil ; appels, triangles, passes et octets le sont.', resultats: results };
  fs.writeFileSync(path.join(out, 'rapport.json'), JSON.stringify(rapport, null, 2));
  // synthèse lisible
  const lines = [];
  lines.push('Cible : ' + cibleNom + ' — ' + cible.libelle + (A.limites === 'mobile' ? ' (limites matérielles de mobile émulées)' : ''));
  lines.push('Dossier : ' + out);
  for (const r of results) {
    lines.push('');
    lines.push('## ' + r.profil + ' · qualité ' + r.qualite + ' · scène ' + r.scene);
    if (r.echec) { lines.push('  ÉCHEC : ' + r.echec); continue; }
    lines.push('  GPU : ' + r.rendu + ' · chargement ' + (r.chargementMs / 1000).toFixed(0) + ' s (indicatif) · ' + r.stats.texte);
    for (const v of r.verdict) lines.push('  ' + (v.statut === 'ok' ? '✔' : v.statut === 'depasse' ? '✘' : '·') + ' ' + v.cle + ' : ' + v.valeur + (v.unite ? ' ' + v.unite : '') + (v.limite != null ? ' (limite ' + v.limite + ')' : ''));
    lines.push('  textures ' + r.gl.textureMB.toFixed(0) + ' Mo (' + r.gl.textureCount + ') + tampons ' + r.gl.bufferMB.toFixed(0) + ' Mo · MSAA ' + (r.gl.msaa.length ? r.gl.msaa.map((x) => x.samples + '× ' + x.fmt + (x.float ? ' flottant' : '')).join(', ') : 'aucun') + ' · résolutions de passe (fenêtre de mesure) : ' + r.gl.viewports.slice(0, 5).join(', '));
    lines.push('  extensions : ' + r.gl.extensions.join(', '));
    for (const c of r.captures) lines.push('  capture ' + c.camera + ' : ' + c.fichier + ' · luminance ' + c.image.lumaMean.toFixed(2) + ' (p1 ' + c.image.lumaP1.toFixed(2) + ', p99 ' + c.image.lumaP99.toFixed(2) + ') · brûlés ' + (c.image.clipped * 100).toFixed(1) + ' % · écrasés ' + (c.image.crushed * 100).toFixed(1) + ' % · netteté ' + c.image.sharp.toFixed(1) + (c.alertes.length ? ' ⚠ ' + c.alertes.join('; ') : ''));
    if (r.messages.length) lines.push('  console : ' + r.messages.slice(0, 6).join(' || '));
  }
  console.log(lines.join('\n'));
  fs.writeFileSync(path.join(out, 'synthese.txt'), lines.join('\n'));
}

module.exports = { PROFILS, SCENES, VITRINE_CONFIGS, VITRINE_VUES, geste, FORMAT_BYTES, bytesPerPixel, textureBytes, loadBudgets, evaluate, evaluateImage, listQualities, reduceGl };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
