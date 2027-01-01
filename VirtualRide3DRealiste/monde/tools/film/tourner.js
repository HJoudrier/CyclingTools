#!/usr/bin/env node
// Filme les plans qui manquent : un studio par monde, plusieurs à la fois ; un plan fait (travail/plans/<nom>.ok) n'est pas refait.
//   node tourner.js                      tous les plans du montage
//   node tourner.js sprint ligne         ceux-là seulement
//   options : --studios 3   --taille 1600x900   --images 0.1,0.5,0.9 (photos d'essai dans travail/essai, au lieu du film)
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const { TRAVAIL } = require('./serveur.js');
const A = {}, noms = [];
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) A[a.slice(2)] = process.argv[++i]; else noms.push(a); }
const lire = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const PLANS = new Function('const module={exports:{}};' + lire('coureurs.js') + lire('plans.js') + ';return module.exports')();
const ESSAI = TRAVAIL + '/essai', SORTIE = TRAVAIL + '/plans', taille = A.taille || (A.images ? '960x540' : '1600x900');
fs.mkdirSync(ESSAI, { recursive: true }); fs.mkdirSync(SORTIE, { recursive: true });
const voulus = noms.length ? noms : Object.keys(PLANS).filter((p) => p !== 'victoire');
for (const p of voulus) if (!PLANS[p]) { console.error('plan inconnu : ' + p); process.exit(1); }
const faire = voulus.filter((p) => A.images || !fs.existsSync(`${SORTIE}/${p}.ok`));
// un lot par monde ; les gros lots sont coupés pour occuper tous les studios
const N = +(A.studios || 3), lots = [], parMonde = new Map();
for (const p of faire) { const m = PLANS[p].world; if (!parMonde.has(m)) parMonde.set(m, []); parMonde.get(m).push(p); }
const max = Math.max(4, Math.ceil(faire.length / N));
for (const [monde, L] of parMonde) while (L.length) lots.push({ monde, plans: L.splice(0, max) });
lots.sort((a, b) => b.plans.length - a.plans.length);

const studios = new Set();
const demander = (port, q) => new Promise((ok, ko) => http.get({ host: '127.0.0.1', port, path: '/?' + new URLSearchParams(q) }, (r) => { let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => ok(s)); }).on('error', ko));
const ouvrir = (monde, port) => new Promise((ok, ko) => {
  const s = spawn('node', [path.join(__dirname, 'studio.js'), ESSAI, '--monde', monde, '--port', port], { stdio: ['ignore', 'pipe', 'inherit'] }); studios.add(s);
  s.stdout.on('data', (d) => { d = String(d); if (/^pret/m.test(d)) ok(s); if (/^(ERR|CON)/m.test(d)) console.log(d.trim()); });
  s.on('exit', () => { studios.delete(s); ko(new Error('studio fermé : ' + monde)); });
});
let echecs = 0;
async function equipe(port) {
  for (let lot; (lot = lots.shift());) {
    const s = await ouvrir(lot.monde, port);
    for (const p of lot.plans) {
      const q = { plans: p, taille }; if (A.images) q.images = A.images; else q.fps = PLANS[p].fps || 30;
      const r = await demander(port, q);
      if (/ERREUR/.test(r)) { echecs++; console.error(p + ' : ' + r); continue; }
      if (!A.images) {
        fs.renameSync(`${ESSAI}/${p}.mp4`, `${SORTIE}/${p}.mp4`);
        if (p === 'yeux') execFileSync('python3', [path.join(__dirname, 'eclat.py')], { stdio: 'inherit' }); // éclat blanc à effacer
        fs.writeFileSync(`${SORTIE}/${p}.ok`, '');
      }
      console.log(p, r.trim().replace(/\s+/g, ' '));
    }
    s.removeAllListeners('exit'); const fin = new Promise((r) => s.once('exit', r)); s.kill('SIGKILL'); await fin; studios.delete(s);
  }
}
process.on('exit', () => studios.forEach((s) => s.kill('SIGKILL')));
for (const e of ['SIGINT', 'SIGTERM']) process.on(e, () => process.exit(130));
Promise.all([...Array(Math.min(N, lots.length))].map((_, i) => equipe(String(9101 + i)))).then(() => process.exit(echecs ? 1 : 0), (e) => { console.error(e.message); process.exit(1); });
