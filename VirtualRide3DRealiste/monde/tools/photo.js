#!/usr/bin/env node
/* Captures rapides du monde réaliste (développement) : charge le monde UNE fois, puis prend plusieurs photos en changeant de caméra,
 * d'heure, de temps ou de lieu sans recharger. Rendu logiciel (SwiftShader) : lent, à petite taille.
 *   node photo.js --out dossier [--url "q=haute&demo=marmottes&at=600&n=8"] [--taille 640x360] [--vitrine "frame=aero"] \
 *                 --prises "nom:cam=chase,hour=10,wx=soleil,at=900,frames=8,debug=3,js=expression;nom2:cam=rider,hour=21"
 * debug : 1 profondeur, 2 occlusion, 3 normales, 4 rugosité/métal/nature, 5 vitesse, 6 couleur de base, 7 GI, 8 SSR, 9 contact.
 * js : exécuté dans la page avant la photo (A = l'application, E = le moteur, W = le monde), sa valeur est affichée ; pas de « ; » ni de « , » dedans.
 *   Utile : E.probe(E.rtLinZ) lit un pixel d'une cible.
 * Au plus --places (2) navigateurs à la fois sur la machine (verrou dans /tmp/vr3r-photo) : les autres attendent leur tour.
 * Sort en erreur si la console signale une erreur (shader, WebGL). */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const A = {};
process.argv.slice(2).forEach((a, i, L) => { if (a.startsWith('--')) A[a.slice(2)] = L[i + 1] && !L[i + 1].startsWith('--') ? L[i + 1] : true; });
const OUT = path.resolve(A.out || '.');
const [VW, VH] = String(A.taille || '640x360').split('x').map(Number);
const PLACES = +A.places || 2, LOCKS = '/tmp/vr3r-photo';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/xml', '.png': 'image/png' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lock() {
  fs.mkdirSync(LOCKS, { recursive: true });
  for (let first = true; ; first = false) {
    for (let k = 0; k < PLACES; k++) {
      const f = path.join(LOCKS, String(k));
      try { process.kill(+fs.readFileSync(f, 'utf8'), 0); continue; } catch (e) { if (e.code === 'ESRCH') try { fs.unlinkSync(f); } catch (x) { /* déjà pris */ } }
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); process.on('exit', () => { try { fs.unlinkSync(f); } catch (e) { /* rien */ } }); return; } catch (e) { /* pris entre-temps */ }
    }
    if (first) console.log('en attente d\'une place…');
    await sleep(500);
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await lock();
  const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
  const srv = http.createServer((q, s) => {
    const p = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0])));
    fs.readFile(p, (e, b) => { s.writeHead(e || !p.startsWith(ROOT) ? 404 : 200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); s.end(e ? '' : b); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = new Map();
  const bye = async (code) => { await browser.close(); srv.close(); process.exit(code); };
  try {
    const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
    const note = (t) => { if (!/favicon|GPU stall/.test(t)) errs.set(t.slice(0, 1500), (errs.get(t.slice(0, 1500)) || 0) + 1); };
    page.on('console', (m) => { if (m.type() === 'error' || /INVALID_|THREE\.WebGL.*(rror|Shader)|GL_/.test(m.text())) note(m.text()); });
    page.on('pageerror', (e) => note(String(e.stack || e)));
    const base = `http://127.0.0.1:${srv.address().port}/VirtualRide3DRealiste/monde/`;
    if (A.vitrine) {
      await page.goto(base + 'vitrine.html?' + (A.vitrine === true ? '' : A.vitrine));
      await sleep(+A.attente || 15000);
      await page.screenshot({ path: path.join(OUT, 'vitrine.png'), timeout: 120000 });
      console.log(T(), path.join(OUT, 'vitrine.png'));
    } else {
      await page.goto(base + 'index.html?capture=1&scale=1&' + (A.url || 'q=haute&n=8'));
      const ok = await Promise.race([
        page.waitForFunction(() => window.VR3R && window.VR3R.ready, null, { timeout: 280000, polling: 500 }).then(() => true),
        page.waitForSelector('#loading.error', { timeout: 280000 }).then(() => false),
      ]);
      if (!ok) { note('chargement : ' + await page.textContent('#ld-text')); throw new Error('chargement impossible'); }
      console.log('chargé en', T());
      for (const prise of String(A.prises || 'vue:cam=chase').split(';').filter(Boolean)) {
        const i = prise.indexOf(':'), nom = i < 0 ? prise : prise.slice(0, i);
        const o = Object.fromEntries((i < 0 ? '' : prise.slice(i + 1)).split(',').filter(Boolean).map((x) => { const k = x.indexOf('='); return [x.slice(0, k), x.slice(k + 1)]; }));
        const res = await page.evaluate(async (o) => {
          const A = window.VR3R, E = A.engine, W = A.world;
          if (o.hour) W.atmo.setTime(+o.hour);
          if (o.wx) { W.atmo.setWeather(o.wx, true); if (W.weather) { const p = /pluie|orage/.test(o.wx), n = o.wx === 'neige'; W.weather.rain = p ? (o.wx === 'orage' ? 0.9 : 0.55) : n ? 0.45 : 0; W.weather.wet = p ? 1 : 0; W.weather.snow = n ? 1 : 0; } }
          if (o.cam) A.director.set(o.cam);
          if (o.at) { const d = W.route.sStart + (+o.at) - A.driver.me.s; for (const r of A.driver.riders) r.s += d; A.director.cut = true; }
          E.lens && E.cut !== undefined && (E.cut = true);
          E.compositeMat.uniforms.uDebug.value = +(o.debug || 0);
          let val; if (o.js) val = await (0, eval)('(A, E, W) => (' + o.js + ')')(A, E, W);
          if (o.at || o.cam) for (let k = 0; k < 400; k++) { A.director.update(1 / 60, A.driver.focus()); W.update(1 / 60, E.camera); const p = W.terrain.pendingNear(E.camera.position, 600); if (p.total && !p.left) break; await new Promise((r) => setTimeout(r, 50)); }
          const t = performance.now(), n = +(o.frames || 8);
          const png = A.capture(n, 1 / 30);
          const px = new Uint8Array(4); E.gl.readPixels(0, 0, 1, 1, E.gl.RGBA, E.gl.UNSIGNED_BYTE, px);
          return { val: o.js === undefined ? undefined : JSON.stringify(val), png, ms: Math.round((performance.now() - t) / n), stats: E.stats() };
        }, o);
        const f = path.join(OUT, nom + '.png');
        fs.writeFileSync(f, Buffer.from(res.png.split(',')[1], 'base64'));
        console.log(T(), f, `${res.ms} ms/image`, `${res.stats.calls} appels`, (res.stats.tris / 1e6).toFixed(2) + ' M triangles', `${res.stats.w}×${res.stats.h}`, res.val === undefined ? '' : '→ ' + res.val);
      }
    }
  } catch (e) { note(String(e.stack || e)); }
  for (const [t, n] of errs) console.log(`ERREUR ×${n} : ${t}`);
  await bye(errs.size ? 1 : 0);
})();
