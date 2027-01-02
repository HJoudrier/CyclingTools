#!/usr/bin/env node
/* author : Hugo Joudrier-Faure */
/* Images des maillots d'équipe de « Tenue » (Commun/img/materiel/maillots/<code>.webp) : le devant et les manches, à plat, découpés dans la planche que
 * porte le coureur en 3D (js/team-kits.js), sur fond transparent. À relancer quand un maillot change ou s'ajoute (Commun/js/engine/maillots.js) :
 *   node VirtualRide3DRealiste/monde/tools/images-maillots.js [--seul MOLTENI,ONCE] [--out dossier] [--planche fichier.png]
 * --planche : tous les maillots sur une seule image, pour les vérifier d'un coup d'œil. Il faut Playwright et Chromium. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..', '..'), A = {};
process.argv.slice(2).forEach((a, i, L) => { if (a.startsWith('--')) A[a.slice(2)] = L[i + 1]; });
const OUT = path.resolve(A.out || path.join(ROOT, 'Commun/img/materiel/maillots')), SIZE = [300, 225];
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' };

/** Dans la page : un maillot à plat, en image WebP. */
function draw(code, W, H) {
  const { drawKit, KIT, KITS } = window.K, n = 1024, S = document.createElement('canvas'); S.width = S.height = n; drawKit(S.getContext('2d'), n, code);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), px = n / KIT.SPAN, k = H / 0.66, X = (x) => W / 2 + x * k, Y = (v) => H - (v + 0.045) * k;
  g.imageSmoothingQuality = 'high'; g.lineJoin = 'round';
  // la coupe, en mètres : ourlet, flancs, emmanchures, épaules, encolure
  const body = () => { g.beginPath(); g.moveTo(X(-0.165), Y(0)); g.quadraticCurveTo(X(0), Y(-0.02), X(0.165), Y(0)); g.quadraticCurveTo(X(0.158), Y(0.2), X(0.18), Y(0.39)); g.quadraticCurveTo(X(0.165), Y(0.47), X(0.172), Y(0.525)); g.lineTo(X(0.062), Y(0.565)); g.quadraticCurveTo(X(0), Y(0.5), X(-0.062), Y(0.565)); g.lineTo(X(-0.172), Y(0.525)); g.quadraticCurveTo(X(-0.165), Y(0.47), X(-0.18), Y(0.39)); g.quadraticCurveTo(X(-0.158), Y(0.2), X(-0.165), Y(0)); g.closePath(); };
  const shade = (x0, x1, a) => { const G = g.createLinearGradient(x0, 0, x1, 0); G.addColorStop(0, `rgba(0,0,0,${a})`); G.addColorStop(0.3, 'rgba(0,0,0,0)'); G.addColorStop(0.45, 'rgba(255,255,255,.1)'); G.addColorStop(0.7, 'rgba(0,0,0,0)'); G.addColorStop(1, `rgba(0,0,0,${a})`); return G; };
  const low = KIT.LOW * n, arm = low + 0.27 * px;
  for (const s of [-1, 1]) {                  // manches, penchées, sous le buste
    g.save(); g.translate(X(s * 0.168), Y(0.5)); g.rotate(-s * 0.62);
    const w = 0.15 * k, h = 0.245 * k; g.beginPath(); g.moveTo(-w * 0.52, -h * 0.12); g.lineTo(w * 0.52, -h * 0.12); g.lineTo(w * 0.44, h * 0.93); g.quadraticCurveTo(0, h * 0.98, -w * 0.44, h * 0.93); g.closePath(); g.save(); g.clip();
    const sx = n / 2 / KIT.ARM; g.drawImage(S, n / 4 - 0.085 * sx, arm - 0.26 * px, 0.17 * sx, 0.265 * px, -w / 2, -h * 0.12, w, h * 1.08);
    g.fillStyle = shade(-w / 2, w / 2, 0.3); g.fillRect(-w, -h, 2 * w, 3 * h); g.restore(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; g.stroke(); g.restore();
  }
  g.save(); body(); g.clip();
  const top = KIT.TOP * px; g.fillStyle = KITS[code].main; g.fillRect(0, 0, W, H);
  g.drawImage(S, n / 4 - 0.2 * px, 0, 0.4 * px, top + 0.03 * px, X(-0.2), Y(0.55), 0.4 * k, 0.58 * k);
  g.fillStyle = shade(X(-0.18), X(0.18), 0.28); g.fillRect(0, 0, W, H); g.restore();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; body(); g.stroke();
  g.beginPath(); g.moveTo(X(-0.062), Y(0.565)); g.quadraticCurveTo(X(0), Y(0.5), X(0.062), Y(0.565)); g.quadraticCurveTo(X(0), Y(0.59), X(-0.062), Y(0.565)); g.closePath(); g.fillStyle = 'rgba(12,13,16,.85)'; g.fill();
  g.beginPath(); g.moveTo(X(-0.062), Y(0.565)); g.quadraticCurveTo(X(0), Y(0.5), X(0.062), Y(0.565)); g.strokeStyle = KITS[code].collar; g.lineWidth = 0.016 * k; g.stroke();
  return c.toDataURL('image/webp', 0.86);
}

(async () => {
  const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>maillots</title>'); return; } if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
  await new Promise((ok) => server.listen(0, ok));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => { console.error('page :', e.message); process.exitCode = 1; });
  await page.goto(base);
  const three = fs.readdirSync(path.join(ROOT, 'VirtualRide3DRealiste/monde')).filter((f) => f.endsWith('.html')).map((f) => /"three"\s*:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'VirtualRide3DRealiste/monde', f), 'utf8'))).find(Boolean)[1];
  await page.evaluate((u) => { const s = document.createElement('script'); s.type = 'importmap'; s.textContent = JSON.stringify({ imports: { three: u } }); document.head.append(s); }, new URL(three, base + 'VirtualRide3DRealiste/monde/').href);
  await page.evaluate(async (u) => { window.K = await import(u); }, base + 'VirtualRide3DRealiste/monde/js/team-kits.js');
  const all = await page.evaluate(() => Object.keys(window.K.KITS)), codes = A.seul ? A.seul.split(',') : all;
  fs.mkdirSync(OUT, { recursive: true });
  const shots = []; let sum = 0;
  for (const code of codes) { const url = await page.evaluate(`(${draw})(${JSON.stringify(code)}, ${SIZE[0]}, ${SIZE[1]})`), b = Buffer.from(url.split(',')[1], 'base64'); sum += b.length; fs.writeFileSync(path.join(OUT, code + '.webp'), b); shots.push([code, url]); }
  console.log(`${codes.length} maillots, ${Math.round(sum / 1024)} Ko, dans ${OUT}`);
  if (A.planche) { await page.evaluate((L) => { document.body.style.cssText = 'margin:8px;background:#5a6270;color:#fff;font:12px sans-serif;display:grid;grid-template-columns:repeat(8,1fr);gap:6px'; for (const [c, u] of L) { const d = document.createElement('div'); d.innerHTML = `<img src="${u}" style="width:100%"><br>${c}`; document.body.append(d); } }, shots); await page.screenshot({ path: A.planche, fullPage: true }); }
  await browser.close(); server.close();
})();
