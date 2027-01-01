#!/usr/bin/env node
// Photographie les écrans de l'application montrés dans le film -> travail/ecrans/
//   node ecrans.js [rivaux,trainer,plan,strategie,etape,carte,velo,avatar]    (sans rien : tous, deux à la fois)
// « carte » a besoin d'Internet : fond OpenStreetMap et calcul d'itinéraire (BRouter).
// Si un écran change de place, ses positions de curseur sont à reprendre dans film.html (ECR) et carte.js.
'use strict';
const fs = require('fs'), { chromium } = require('playwright'), { servir, TRAVAIL } = require('./serveur.js');
const DIR = TRAVAIL + '/ecrans/'; for (const d of ['wt', 'carte', 'velo', 'avatar']) fs.mkdirSync(DIR + d, { recursive: true });
let U, B;
const bouton = (p, t) => p.locator(`button:has-text("${t}")`).first();
const exact = (p, t) => p.locator(`button:text-is("${t}"),[role=tab]:text-is("${t}")`).first();
async function page(echelle = 2) { const p = await (await B.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: echelle })).newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200))); return p; }
const photo = (p, n) => p.screenshot({ path: `${DIR}${n}.png` });
async function jouer(p, t = 6000) { await p.goto(U + 'Jouer/index.html'); await p.waitForTimeout(t); }

const SCENES = {
  async rivaux() { const p = await page(); await jouer(p); await bouton(p, 'Adversaires').click(); await p.waitForTimeout(3000); await photo(p, 'rivaux_a'); await bouton(p, 'Le peloton du World Tour').click(); await p.waitForTimeout(3000); await photo(p, 'rivaux_b'); },
  async trainer() { const p = await page(); await jouer(p); await bouton(p, 'Contrôles').click(); await p.waitForTimeout(3000); await photo(p, 'trainer_a'); await bouton(p, 'Home trainer').click(); await p.waitForTimeout(3000); await photo(p, 'trainer_b'); },
  async plan() { // le plan d'entraînement, puis l'éditeur de séance dont les blocs montent cran par cran
    const p = await page(); await p.goto(U + 'Entrainer/index.html#plan'); await p.waitForTimeout(5000); await photo(p, 'plan_a');
    await p.locator('text=Passer un grand col').first().click(); await p.waitForTimeout(800); await bouton(p, 'Créer mon plan').click(); await p.waitForTimeout(3000); await photo(p, 'plan_b');
    await bouton(p, 'Éditeur').click(); await p.waitForTimeout(2500); await photo(p, 'plan_e0');
    const plus = p.locator('button:text-is("+")'); for (let k = 1; k <= 8; k++) { await plus.nth(k <= 3 ? 0 : 2).click(); await p.waitForTimeout(350); await photo(p, 'plan_e' + k); } },
  async strategie() { // avant, pendant et après le calcul
    const p = await page(); await jouer(p, 3500); await p.evaluate(() => { const P = window.PYR; P.kv.setItem('paceyourride.v1', JSON.stringify(P.partie.demo('hc').data)); }); await p.waitForTimeout(600);
    await p.goto(U + 'PaceYourRide/pacing.html'); await p.waitForTimeout(4000); await photo(p, 'pacing_a'); await p.locator('#btn-optimize').click();
    for (let i = 0; i < 8; i++) { await p.waitForTimeout(700); await photo(p, 'pac_c' + i); }
    await p.waitForFunction(() => !/en cours/.test(document.querySelector('#btn-optimize').innerText), null, { timeout: 180000 }); await p.waitForTimeout(2500); await photo(p, 'pac_fin'); },
  async etape() { // maquette d'une étape du World Tour qui tourne : 90 images, horloge de la page tenue à la main
    const p = await page(1.5); await p.clock.install(); await jouer(p, 3500); await bouton(p, 'Parcours').click(); await p.waitForTimeout(1200); await p.locator('text=World Tour').first().click(); await p.waitForTimeout(1500);
    await p.locator('input').first().fill('Tour de France, étape 20'); await p.waitForTimeout(1500); await bouton(p, 'étape 20').click(); await p.waitForTimeout(4000); await p.clock.pauseAt(new Date(Date.now() + 3600e3));
    for (let i = 0; i < 90; i++) { await p.clock.runFor(67); await p.screenshot({ path: `${DIR}wt/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 93 }); } },
  async carte() { // du Bourg-d'Oisans à l'Alpe d'Huez, point par point
    const p = await page(); p.on('requestfailed', (r) => console.log('refusé', r.url().slice(0, 90)));
    await p.addInitScript(() => { let L; Object.defineProperty(window, 'L', { configurable: true, get: () => L, set: (v) => { L = v; if (v && v.Map && v.Map.addInitHook) v.Map.addInitHook(function () { window.__map = this; }); } }); });
    await p.goto(U + 'PaceYourRide/parcours.html'); await p.waitForTimeout(3500); await p.evaluate(() => window.__map.setView([45.073, 6.05], 13, { animate: false })); await p.waitForTimeout(4000); await photo(p, 'carte/0');
    const P = [[45.0553, 6.0303], [45.0655, 6.0395], [45.0790, 6.0545], [45.0865, 6.0600], [45.0925, 6.0690]];
    for (let i = 0; i < P.length; i++) {
      const q = await p.evaluate((x) => { const c = window.__map.latLngToContainerPoint(x), r = window.__map.getContainer().getBoundingClientRect(); return [c.x + r.left, c.y + r.top]; }, P[i]);
      await p.mouse.move(...q); await p.mouse.click(...q); await p.waitForTimeout(900); await p.waitForFunction(() => !/Calcul de l'itinéraire/.test(document.body.innerText)); await p.waitForTimeout(700); await p.mouse.move(700, 690); await p.waitForTimeout(200); await photo(p, 'carte/' + (i + 1));
    }
    await p.evaluate(() => { const t = [...document.querySelectorAll('h1,h2,input')].find((e) => /Parcours du/.test(e.value || e.innerText)); if (!t) return; if ('value' in t) { t.value = "Mon Alpe d'Huez"; for (const e of ['input', 'change']) t.dispatchEvent(new Event(e, { bubbles: true })); } else t.textContent = "Mon Alpe d'Huez"; });
    await p.waitForTimeout(4500); await photo(p, 'carte/fin'); await bouton(p, '2D + 3D').click(); await p.waitForTimeout(9000); await photo(p, 'carte/3d'); },
  async velo() { // cadre aéro, jantes de 80 mm, couleur
    const p = await page(1.5); let n = 0; const clic = async (l, w = 1500) => { await l.scrollIntoViewIfNeeded(); await l.click(); await p.mouse.move(1590, 890); await p.waitForTimeout(w); await photo(p, 'velo/' + n++); };
    await jouer(p, 5000); await bouton(p, 'Tenue et vélo').click(); await p.waitForTimeout(2000); await exact(p, 'Vélo').click(); await p.waitForTimeout(1500); await exact(p, 'Cadre').click(); await p.waitForTimeout(2500); await photo(p, 'velo/' + n++);
    await clic(bouton(p, 'Carbone Aéro'), 3000); await clic(exact(p, 'Roues')); const r = bouton(p, 'Carbone 80 mm'); await r.scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await photo(p, 'velo/' + n++); await clic(r, 3000); await clic(exact(p, 'Couleur')); await clic(bouton(p, 'Orange'), 3000); },
  async avatar() { // la fiche d'un athlète remplie champ par champ
    const p = await page(1.5); let n = 0; const suite = () => photo(p, 'avatar/' + n++);
    const clic = async (l, w = 1500) => { await l.scrollIntoViewIfNeeded(); await l.click(); await p.mouse.move(1590, 890); await p.waitForTimeout(w); await suite(); };
    const taper = async (i, v) => { const l = p.locator('input:visible').nth(i); await l.scrollIntoViewIfNeeded(); await l.click(); await l.fill(String(v)); await l.press('Tab'); await p.waitForTimeout(700); await suite(); };
    await p.goto(U + 'Editeur/index.html#athletes'); await p.waitForTimeout(3000); await bouton(p, 'Nouvel athlète').click(); await p.waitForTimeout(2000); await suite();
    await taper(0, 'Mon avatar'); await taper(1, 32); await taper(3, 66); // nom, âge, poids
    await clic(exact(p, 'Puissance')); await taper(0, 295); await taper(6, 930); await taper(12, 410); // seuil, 5 s, 2 min
    await clic(exact(p, 'Cœur et muscles')); await taper(0, 46); await taper(1, 189); await taper(2, 63); // repos, maximum, VO₂max
    await clic(exact(p, 'Profil')); await clic(p.locator('button:text-is("Enregistrer")').last(), 3000); },
};
(async () => {
  const L = process.argv[2] ? process.argv[2].split(',') : Object.keys(SCENES); let echecs = 0;
  const site = await servir(); U = site.url; B = await chromium.launch();
  await Promise.all([0, 1].map(async () => { for (let n; (n = L.shift());) try { if (!SCENES[n]) throw new Error('écran inconnu'); await SCENES[n](); console.log(n, 'fait'); } catch (e) { echecs++; console.error(n, ':', String(e).slice(0, 300)); } }));
  await B.close(); site.fermer(); process.exit(echecs ? 1 : 0);
})();
