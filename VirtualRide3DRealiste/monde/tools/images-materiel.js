#!/usr/bin/env node
/* author : Hugo Joudrier-Faure */
/* Images des articles de « Tenue et vélo » (Commun/img/materiel/<style>/<catégorie>-<article>[-f].webp), prises sur le modèle 3D de la vitrine, sur fond
 * transparent. L'écran de jeu les montre aussitôt, pendant que la vue 3D se prépare (Jouer/jouer.js ; adresses : ui/gear-art.js, thumb).
 * À relancer après un changement du catalogue, des vélos ou de la tenue :
 *   node VirtualRide3DRealiste/monde/tools/images-materiel.js [--seul helmet,wheels] [--style realiste] [--sexe m] [--out dossier]
 * Il faut Playwright et Chromium. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..', '..'), A = {};
process.argv.slice(2).forEach((a, i, L) => { if (a.startsWith('--')) A[a.slice(2)] = L[i + 1]; });
for (const f of ['core/langue', 'core/util', 'engine/physics', 'engine/catalog', 'engine/gear-kit', 'ui/gear-art']) require(path.join(ROOT, 'Commun/js', f + '.js'));
const { gearKit: Kit, gearArt: Art } = globalThis.PYR;
const OUT = path.resolve(A.out || path.join(ROOT, 'Commun/img/materiel')), SIZE = [480, 360];

// prise de vue : lacet, tangage (rad), recul (m), point visé (m) ; parts : pièces du vélo à garder ; nu : sans cycliste
const VIEWS = {
  frame: { at: [-1.4, 0.06, 2.62, 0, 0.5, 0.03], nu: true },
  wheels: { at: [-1.3, 0.05, 1.42, 0, 0.34, 0.57], nu: true, parts: ['front'] },
  disc: { at: [-1.3, 0.05, 1.42, 0, 0.34, -0.5], nu: true, parts: ['rear'] },      // la roue pleine est à l'arrière
  tires: { at: [-0.95, 0.42, 0.62, 0, 0.6, 0.6], nu: true, parts: ['front'] },
  position: { at: [-1.57, 0.04, 3.6, 0, 0.84, 0.03] },
  helmet: { at: [-1.2, 0.1, 0.84, 0, 1.41, 0.42] },
  glasses: { at: [-0.62, 0.02, 0.8, 0, 1.4, 0.42] },
  kit: { at: [-1.95, 0.14, 2.3, 0, 1.08, 0.08] },
  suit: { at: [-1.95, 0.14, 2.3, 0, 1.08, 0.08] },
  socks: { at: [-1.75, 0.12, 0.95, -0.1, 0.36, -0.2] },
  shoes: { at: [-1.75, 0.16, 0.66, -0.1, 0.31, -0.25] },
  piste: { at: [-1.4, 0.05, 3.45, 0, 0.82, 0.03] },
};

/** Les photos à prendre : {file, view, gear}. */
function shots() {
  const list = [], keep = A.seul && A.seul.split(',');
  for (const style of A.style ? [A.style] : ['realiste', 'anime']) for (const sex of A.sexe ? [A.sexe] : ['m', 'f']) {
    const add = (cat, id, gear) => {
      if ((keep && !keep.includes(cat)) || (sex === 'f' && !Art.WORN.includes(cat))) return;
      list.push({ style, file: path.relative('Commun/img/materiel', Art.thumb(cat, id, { style, sex })), view: VIEWS[cat === 'wheels' && id === 'disc' ? 'disc' : cat], gear });
    };
    for (const part of Kit.PARTS) for (const o of Kit.options(part)) {
      const st = Kit.base(); st.rider.sex = sex;
      if (/^tt/.test(o.id) && o.cat === 'position') Kit.equip(st, { cat: 'frame', id: 'tt' });
      Kit.equip(st, o);
      add(o.cat, o.id, Art.gear3d({ rider: st.rider, bike: st.bike, picks: st.shop }));
    }
    add('piste', 'tenue', { frame: 'piste', wheels: 'piste', tire: 'race', position: 'drops', helmet: 'aero', clothing: 'skinsuit', glasses: 'sport', socks: 'aero', shoes: 'aero', sex });
  }
  return list;
}

/** Dans la page : équipe, cadre, dessine, et rend l'image. */
async function snap({ gear, view, size }) {
  const X = window.VITRINE, { renderer: R, camera: C, ME } = X, [yaw, pitch, d, x, y, z] = view.at;
  await X.equip(gear);
  const M = [...X.riders.models.values()].pop();
  X.S.running = false; X.S.rider = !view.nu; ME.v = 0; ME.P = 0;
  C.position.set(x + Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, z + Math.cos(yaw) * Math.cos(pitch) * d);
  C.lookAt(x, y, z); C.aspect = size[0] / size[1]; C.near = 0.02; C.clearViewOffset(); C.updateProjectionMatrix();
  X.riders.state.clear();      // même instant pour tous : sinon il regarderait parfois ailleurs
  for (let i = 0; i < 30; i++) X.pose(1 / 60);
  const parts = ['bike', 'front', 'rear', 'crank'], was = parts.map((k) => M[k].mesh.visible);
  if (view.parts) for (const k of parts) if (!view.parts.includes(k)) M[k].mesh.visible = false;
  R.setPixelRatio(1); R.setSize(size[0] * 2, size[1] * 2, false);
  R.setClearColor(0, 0); R.render(X.scene, C);
  const half = document.createElement('canvas'); [half.width, half.height] = size;
  const g = half.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(R.domElement, 0, 0, size[0], size[1]);
  parts.forEach((k, i) => { M[k].mesh.visible = was[i]; });
  return half.toDataURL('image/webp', 0.78);
}

(async () => {
  const srv = http.createServer((q, s) => {
    const p = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0])));
    fs.readFile(p, (e, b) => { s.writeHead(e || !p.startsWith(ROOT) ? 404 : 200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }[path.extname(p)] || 'application/octet-stream' }); s.end(e ? '' : b); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const todo = shots(), all = todo.length, bad = [];
  let bytes = 0;
  const work = async (style) => {
    const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
    page.on('pageerror', (e) => bad.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/VirtualRide3DRealiste/monde/vitrine.html?nu=1&detoure=1&v=0&P=0${style === 'anime' ? '&style=anime' : ''}`);
    await page.waitForFunction(() => window.VITRINE && window.VITRINE.riders, null, { timeout: 60000 });
    for (;;) {
      const i = todo.findIndex((x) => x.style === style);
      if (i < 0) break;
      const [job] = todo.splice(i, 1), url = await page.evaluate(snap, { gear: job.gear, view: job.view, size: SIZE }), to = path.join(OUT, job.file), b = Buffer.from(url.split(',')[1], 'base64');
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, b); bytes += b.length;
    }
    await page.close();
  };
  await Promise.all(['realiste', 'anime'].flatMap((s) => (todo.some((x) => x.style === s) ? [work(s), work(s)] : [])));
  await browser.close(); srv.close();
  console.log(`${all} images, ${Math.round(bytes / 1024)} Ko, dans ${OUT}`);
  if (bad.length) { console.error([...new Set(bad)].join('\n')); process.exit(1); }
})();
