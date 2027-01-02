/* Virtual Ride 3D Réaliste — le bord de la route : villages, ouvrages et décor de course, à partir du paysage partagé (villages, ponts,
   côtés en surplomb de Bike3D) et de la graine du monde ; tout est déterministe.
   - villages : plan (js/village-plan.js), construction et flux (js/village-build.js, js/build-stream.js) ;
   - paysage réel (paysage.real) : bâtiments relevés, rues traversées (js/village-real.js) ;
   - glissières et ponts de pierre, par tronçons ; bornes kilométriques (distance restante) ;
   - course : arches de départ, d'arrivée, des sprints, des sommets classés, du ravitaillement et du dernier kilomètre, barrières.
   Ce que lisent les autres systèmes :
     crowd      [{x, y, z, yaw, up, gy?, few?}]           public (few : petit groupe isolé), confié aux coureurs (js/riders.js) ;
     lamps      [{x, y, z, dx, dz, kelvin}]               lampadaires : centre du verre, direction de la route (js/lights-sources.js) ;
     windows    [{x, y, z, nx, nz, w, h, kelvin}]         fenêtres éclairées la nuit, côté rue (js/lights-sources.js) ;
     footprints [{x, z, yaw, hw, hd, top}]                emprises des bâtiments (js/heightfield.js) ;
     chimneys   [{x, y, z}]                               bouches des cheminées (js/vfx.js) ;
     decor      { site, signs, stream, batch, plans }     outils partagés avec js/props.js. */
import * as THREE from 'three';
import { bakeBuildTextures } from './build-textures.js';
import { buildMaterial } from './build-material.js';
import { makeSigns } from './props-signs.js';
import { Stream } from './build-stream.js';
import { PropBatch } from './props-batch.js';
import { Site, planVillage, litWindows, footprint } from './village-plan.js';
import { buildVillage } from './village-build.js';
import { RealTown, planStreet, buildStreet, streetLights } from './village-real.js';
import { rail, bridge, stand } from './build-lines.js';
import './slopes.js';
import { OpenTrack } from './anneau.js';
import { M, KINDS, hash2 } from './build-kit.js';
import { truss } from './props-kit.js';
import { chimneyTops } from './build-house.js';
import { tier } from './quality.js';

const ARCH = {
  depart: [0.52, 0.03, 0.035], arrivee: null, sprint: [0.02, 0.24, 0.07], kom: [0.62, 0.61, 0.58], feed: [0.56, 0.19, 0.02], flamme: [0.52, 0.02, 0.025],
};

/** m : l'arche de départ est juste devant la roue du premier rang (la course compte depuis le pédalier). */
const START_LINE = 1.6;

export class Roadside {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, L = this.L = world.landscape, route = this.route = world.route;
    this.path = world.path;
    this.group = new THREE.Group(); this.group.name = 'bord de route'; E.scene.add(this.group);
    this.crowd = []; this.lamps = []; this.windows = []; this.footprints = []; this.chimneys = [];
    this.textures = bakeBuildTextures(E.renderer, (world.Q.own && world.Q.own.facades) || tier(world.Q, [512, 1024, 1024], [256, 512]));
    const signs = makeSigns(), o = { textures: this.textures, atlas: signs.texture, u: world.atmo.u, contact: world.contact };
    const slopes = new globalThis.VRSlopes(route, L);      // le sol tel que le terrain le dessine : rien ne se pose sur un relief que les versants ont retaillé
    const site = new Site({ L, route, path: world.path, halfAt: (s) => world.halfAt(s), ground: (x, z) => slopes.ground(x, z) });
    this.decor = { site, signs, plans: [], stream: new Stream(E, this.group, buildMaterial(E, o), world.budget), batch: new PropBatch(E, buildMaterial(E, o), signs) };
    if (L.real) this.town = new RealTown(L.real, site, this.decor.stream, signs);
    if (route.piste) world.anneau = new OpenTrack(world, this);      // arrivée sur un vélodrome en plein air
    for (const v of L.villages || []) this._village(v);
    this._lines();
    this._race();
    this.crowdPlaced = false;
  }

  _village(v) {
    const { site, stream, batch, signs, plans } = this.decor, P = v.real ? planStreet(site, v, this.L.real) : planVillage(site, v);
    plans.push(P);
    if (v.real) buildStreet(stream, batch, site, P); else buildVillage(stream, batch, site, P, signs);
    for (const c of P.crowd) this.crowd.push(c);
    const kelvin = (v.seed >>> 3) % 2 === 0 ? 2100 : v.style === 'sud' ? 2700 : 3000;      // un village sur deux a gardé ses lampes au sodium
    for (const l of P.lamps) {
      const dx = Math.sin(l.yaw), dz = Math.cos(l.yaw), mast = l.t === 'mast';
      this.lamps.push(mast ? { x: l.x + dx * 1.42, y: l.y + 6.92, z: l.z + dz * 1.42, dx, dz, kelvin } : { x: l.x, y: l.y + 3.8, z: l.z, dx, dz, kelvin });
    }
    if (v.real) { const o = streetLights(P, site, this.L.real); this.windows.push(...o.windows); this.chimneys.push(...o.chimneys); return; }
    for (const l of P.lots) { this.windows.push(...litWindows(l)); this.footprints.push(footprint(l)); this.chimneys.push(...chimneyTops(l)); }
    this.footprints.push(footprint(P.church));
  }

  /** Emprises des bâtiments autour d'un point (200 m) ; sans relevé, toutes. */
  around(x, z) {
    const real = this.L.real; if (!real) return this.footprints;
    const k = Math.floor(x / 32) + ',' + Math.floor(z / 32); if (this._ak !== k) { this._ak = k; this._al = real.around(x, z, 200); }
    return this._al;
  }

  // suites d'échantillons marqués, hors reprises du même tronçon
  _runs(mask, side) {
    const out = [], { n, dup, ties, spacing } = this.route, S = this.decor.site; let a = -1;
    const cut = (i) => { if (!ties.has(i)) return false; const p = S.at(i * spacing, side * (S.half + 0.75)); return S.onRoad(p.x, p.z); };      // une route débouche là
    for (let i = 0; i <= n; i++) if (i < n && mask[i] && !dup[i] && !cut(i)) { if (a < 0) a = i; } else if (a >= 0) { out.push([a, i - 1]); a = -1; }
    return out;
  }

  /** Découpe [s0, s1] en tronçons d'environ len m et déclare un îlot par tronçon. part(g, a, b). */
  _split(s0, s1, len, o, part) {
    const n = Math.max(1, Math.round((s1 - s0) / len)), S = this.decor.site;
    for (let k = 0; k < n; k++) { const a = s0 + (s1 - s0) * k / n, b = s0 + (s1 - s0) * (k + 1) / n, p = S.at((a + b) / 2, 0); this.decor.stream.add(Object.assign({ x: p.x, y: p.y, z: p.z, r: (b - a) / 2 + 6, parts: [(g) => part(g, a, b)] }, o)); }
  }

  _lines() {
    const { L, route } = this, sp = route.spacing, S = this.decor.site;
    for (const [mask, side] of [[L.railL, -1], [L.railR, 1]]) for (const [a, b] of this._runs(mask, side)) if (b > a) this._split(a * sp, b * sp, 90, { near: 22, far: 420 }, (g, u, v) => rail(g, S, side, u, v));
    for (const [a, b] of L.bridges || []) if (!S.again((a + b) / 2 * sp)) { const p = S.at((a + b) / 2 * sp, 0); this.decor.stream.add({ x: p.x, y: p.y - 4, z: p.z, r: (b - a) * sp / 2 + 5, parts: [(g) => bridge(g, S, a * sp, b * sp)], near: 60, far: 1800 }); }
    // bornes kilométriques : pierre blanche à tête jaune, côté droit, distance restante
    const W = this.world, A = this.decor.signs;
    for (let d = 1000; d < W.pyrLen - 200; d += 1000) {
      const s = W.toS(W.pyrLen - d), p = S.at(s, W.halfAt(s) + 1.1), cell = A.km(d / 1000); if (S.onRoad(p.x, p.z)) continue;
      this.decor.stream.add({ x: p.x, y: p.y, z: p.z, r: 1, near: 45, far: 200, parts: [(g) => {
        stand(g, p, p.y - 0.1); g.turn(-0.5 * Math.PI * 0.5); g.color([0.60, 0.59, 0.55]).mat(0.7).masks(0.6, 0.2, 0.6, 0.3); g.box(0, -0.2, 0, 0.42, 0.72, 0.24, 0.03, 'bt');
        g.color([0.62, 0.42, 0.03]).mat(0.5).masks(0.2, 0, 0.6); const n = 8, pts = []; for (let k = 0; k <= n; k++) { const a = Math.PI * k / n; pts.push([Math.cos(a) * 0.21, 0.52 + Math.sin(a) * 0.21]); }
        for (let k = 0; k < n; k++) { const [x0, y0] = pts[k], [x1, y1] = pts[k + 1]; g.quad([x0, y0, 0.12], [x0, y0, -0.12], [x1, y1, -0.12], [x1, y1, 0.12]); g.tri3([0, 0.52, 0.12], [x0, y0, 0.12], [x1, y1, 0.12]); g.tri3([0, 0.52, -0.12], [x1, y1, -0.12], [x0, y0, -0.12]); }
        g.masks(); g.sign(cell, [-0.16, 0.14, 0.123], [0.16, 0.14, 0.123], [-0.16, 0.46, 0.123]); g.pop();
      }] });
    }
  }

  // arche gonflable (deux jambes, traverse, haubans lestés) ou portique d'arrivée en treillis ; o : { cell, color }
  _arch(s, key) {
    if (!this._fresh('arches', s, 12)) return;
    const S = this.decor.site, W = this.world, A = W.anneau && key === 'arrivee' ? W.anneau.gate() : null, p = A ? A.p : S.at(s, 0), half = A ? A.half : W.halfAt(s) + 0.95, cell = this.decor.signs.arches[key], col = ARCH[key];
    this.decor.stream.add({ x: p.x, y: p.y + 3, z: p.z, r: half + 3, near: 70, far: 900, parts: [(g) => {
      g.push().place(p.x, p.y, p.z, -p.tx, -p.tz);          // face aux coureurs qui arrivent
      const banner = (w, y, z) => { const h = w / cell.ratio; for (const k of [1, -1]) g.sign(cell, [-k * w / 2, y, k * z], [k * w / 2, y, k * z], [-k * w / 2, y + h, k * z], 0.5); return h; };
      if (!col) {
        M.galva(g, 1.1); for (const x of [-1, 1]) { for (const z of [-0.7, 0.7]) truss(g, [x * (half + 0.5), 0, z], [x * (half + 0.5), 6.6, z], 0.17); g.color([0.10, 0.10, 0.11]).mat(0.7); g.box(x * (half + 0.5), -0.1, 0, 1.3, 0.35, 2.3, 0.03); M.galva(g, 1.1); }
        const w = 2 * half + 1.4; for (const z of [-0.7, 0.7]) truss(g, [-w / 2, 6.4, z], [w / 2, 6.4, z], 0.17);
        const h = w / cell.ratio; g.color([0.02, 0.022, 0.025]).mat(0.6); g.box(0, 5.55, 0, w, h + 0.5, 1.72, 0.03, ''); banner(w - 0.3, 5.75, 0.875);
        // habillage des montants et afficheur du chrono
        for (const x of [-1, 1]) { g.color([0.40, 0.03, 0.035]).mat(0.65); g.box(x * (half + 0.5), 0.3, 0, 0.62, 5.2, 1.72, 0.02, ''); }
        g.color([0.015, 0.015, 0.016]).mat(0.35); g.box(0, 5.02, 0.62, 2.1, 0.5, 0.18, 0.02, ''); g.color([1.0, 0.30, 0.05]).mat(0.3, 0, -1, KINDS.LAMP).masks(0, 1); for (let k = 0; k < 4; k++) for (const [x, y, a, b] of [[0, 0.36, 0.2, 0.03], [0, 0.07, 0.2, 0.03], [-0.1, 0.08, 0.03, 0.3], [0.1, 0.08, 0.03, 0.3]]) g.box(-0.72 + k * 0.42 + (k > 1 ? 0.16 : 0) + x, 5.03 + y, 0.715, a, b, 0.01, 0); g.masks();
      } else {
        const r = 0.52, H = 5.35, pts = [[-half, 0], [-half, 1.4], [-half, 2.8], [-half, 4.1], [-half + 0.22, 4.75], [-half + 0.8, 5.25], [-half + 1.6, H], [0, H], [half - 1.6, H], [half - 0.8, 5.25], [half - 0.22, 4.75], [half, 4.1], [half, 2.8], [half, 1.4], [half, 0]], fine = [];
        for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < (g.lod ? 1 : 4); j++) { const t = j / 4; fine.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, 0]); } fine.push([half, 0, 0]);
        // boudins : léger resserrement aux coutures
        const n = fine.length - 1; g.color(col).mat(0.42).masks(0.12); g.tube(fine, (t) => r * (g.lod ? 1 : 1 - 0.035 * (Math.round(t * n) % 4 === 0)), 18, false); g.masks();
        g.color([0.03, 0.03, 0.032]).mat(0.7); for (const x of [-half, half]) g.cyl(x, -0.12, 0, r + 0.16, r + 0.06, 0.24, 14);
        const w = 2 * half - 2.6, h = w / cell.ratio; g.color([0.05, 0.05, 0.055]).mat(0.7); g.box(0, H - h / 2 - 0.03, 0, w + 0.06, h + 0.06, 2 * r + 0.06, 0.01, ''); banner(w, H - h / 2, r + 0.04);
        g.color([0.5, 0.5, 0.48]); for (const x of [-1, 1]) for (const z of [-1, 1]) { g.wire([x * (half + 0.3), 4.2, z * 0.3], [x * (half + 1.3), 0.25, z * 2.4], 0.03, 0.006, 3); g.color([0.42, 0.40, 0.34]).mat(0.9); g.ball(x * (half + 1.3), 0.14, z * 2.4, 0.24, 0.16, 0.18, 8); }
      }
      g.pop();
    }] });
  }

  // le public ne se tient ni dans le vide ni derrière une glissière
  _open(s, side) { const L = this.L, i = Math.max(0, Math.min(this.route.n - 1, Math.round(s / this.route.spacing))); return !(side < 0 ? L.railL : L.railR)[i] && !L.bridgeMask[i]; }

  /** Un spectateur tient-il là ? Sol à moins de 90 cm de la chaussée et pente de moins de 33° ; p.y prend la hauteur du sol. */
  _stand(p) {
    const S = this.decor.site, h = S.ground(p.x, p.z), e = 0.5, real = this.L && this.L.real; if (real && real.batiAt(p.x, p.z, 0.35)) return false;
    if (Math.abs(h - p.y) > 0.9 || Math.hypot(S.ground(p.x + e, p.z) - h, S.ground(p.x, p.z + e) - h) > 0.65 * e) return false;
    p.y = h; return true;
  }

  /** Premier de sa sorte (key) à cet endroit ? Un circuit ramène à chaque tour le même sommet, le même sprint. */
  _fresh(key, s, r) {
    const p = this.decor.site.at(s, 0), all = this._seen || (this._seen = {}), l = all[key] || (all[key] = []);
    if (l.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < r)) return false;
    l.push(p); return true;
  }

  _race() {
    const W = this.world, P = W.points, S = this.decor.site, end = W.toS(W.pyrLen), seed = W.seed;
    this._arch(end, 'arrivee'); this._arch(W.toS(0) + START_LINE, 'depart');
    for (const s of P.sprints) this._arch(s, 'sprint');
    for (const k of P.koms) this._arch(k.s1, 'kom');
    for (const z of P.feeds) this._arch(z.s0, 'feed');
    if (W.pyrLen > 1500) this._arch(W.toS(W.pyrLen - 1000), 'flamme');
    // barrières : dernier kilomètre et 200 m autour des sprints ; bâches par séries près de la ligne, barreaux nus plus loin
    // sur un circuit, une série en croise une autre, ou repasse sur elle-même : une seule file, ouverte là où une route débouche
    const rows = new Map(), cell = (x, z) => Math.floor(x / 2) + ',' + Math.floor(z / 2); let nth = 0;
    const taken = (p) => {
      for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) for (const q of rows.get(cell(p.x + a, p.z + b)) || []) if (nth - q.k > 3 && Math.hypot(q.x - p.x, q.z - p.z) < 1.7) return true;
      const c = cell(p.x, p.z), l = rows.get(c), o = { x: p.x, z: p.z, k: nth }; if (l) l.push(o); else rows.set(c, [o]);
      return false;
    };
    const barriers = (a, b, line) => {
      let k = 0; nth += 10;
      for (let s = a; s < b; s += 2.32, k++, nth++) for (const side of [-1, 1]) {
        const p = S.at(s + 1.16, side * (W.halfAt(s) + 0.62)), q = S.at(s + 2.16, side * (W.halfAt(s) + 0.62)), slope = Math.atan(q.y - p.y) * side, d = Math.abs(line - s), set = Math.floor(k / 6), t = d < 160 || hash2(set, seed + side) < 0.35 ? ['barrierTarp', 'barrierTarp2', 'barrierTarp3'][Math.floor(hash2(set + 7, seed + side) * 3)] : 'barrier';
        if (taken(p)) continue;
        if (![-1.1, 0, 1.1].some((e) => S.onRoad(p.x + p.tx * e, p.z + p.tz * e))) this.decor.batch.add({ t, x: p.x, y: p.y - 0.01, z: p.z, yaw: Math.atan2(p.nx, p.nz), roll: -slope });
        if (this._open(s, side)) for (let j = 0; j < 2; j++) { const h = hash2(k * 4 + j * 2 + (side > 0 ? 1 : 0), seed + Math.round(line)); if (d > 300 && h > 0.7) continue; const c = S.at(s + 0.4 + 1.5 * hash2(k, j + seed), side * (W.halfAt(s) + 1.15 + j * 0.65)); if (this._stand(c)) this.crowd.push({ x: c.x, y: c.y, z: c.z, yaw: Math.atan2(c.nx, c.nz) + (h - 0.5) * 0.6, up: (h * 13) % 1 < 0.4 }); }
      }
    };
    barriers(W.toS(Math.max(0, W.pyrLen - 1000)), W.anneau ? W.route.piste.s0 - 3 : Math.min(end + 28, W.route.n * W.route.spacing - 4), end);
    for (const s of P.sprints) barriers(s - 200, s + 20, s);
    // public au sommet des côtes classées : par grappes, dense sur les deux derniers kilomètres des grands cols
    for (const k of P.koms) {
      if (!this._fresh('sommets', k.s1, 25)) continue;
      const big = k.cat <= 1;
      for (let s = Math.max(k.s0, k.s1 - (big ? 2000 : 600)), j = 0; s < k.s1; s += big ? 1.1 : 2.6, j++) {
        const h = hash2(j, seed + 31), side = h < 0.5 ? -1 : 1, near = 1 - (k.s1 - s) / (big ? 2000 : 600);
        if (hash2(Math.floor(s / 14), seed + side) > 0.35 + 0.6 * near || !this._open(s, side)) continue;
        const p = S.at(s, side * (W.halfAt(s) + 0.6 + 2.2 * hash2(j, seed + 32) ** 2)); if (this._stand(p)) this.crowd.push({ x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.nx, p.nz) + (hash2(j, seed + 33) - 0.5) * 0.8, up: hash2(j, seed + 34) < 0.35 });
      }
    }
    this._fans();
    this.crowd = this.crowd.filter((c) => !S.onRoad(c.x, c.z));
  }

  // public de campagne : des groupes de deux à douze le long de tout le parcours, plus serrés dans les virages, les côtes et près des villages
  _fans() {
    const W = this.world, R = this.route, L = this.L, S = this.decor.site, sp = R.spacing, end = W.toS(W.pyrLen) - 1000, out = [], h = (i, k) => hash2(i, W.seed + 733 + k);
    const y = (s) => R.y[Math.max(0, Math.min(R.n - 1, Math.round(s / sp)))], a0 = {}, a1 = {};
    for (let i = 0, s = W.toS(0) + 60; s < end; i++, s += 55) {
      W.path.sample(s - 22, a0); W.path.sample(s + 22, a1);
      if (S.again(s)) continue;
      const v = L.villageW ? L.villageW[Math.min(R.n - 1, Math.round(s / sp))] : 0; if (v > 0.6) continue;      // le village a déjà le sien
      const bend = Math.acos(Math.max(-1, Math.min(1, a0.tx * a1.tx + a0.tz * a1.tz))), climb = Math.max(0, (y(s + 60) - y(s - 60)) / 120);
      const p = 0.30 + Math.min(0.42, bend * 0.38) + Math.min(0.28, climb * 3.5) + 0.3 * (v > 0 ? 1 : 0); if (h(i, 0) > p) continue;
      // à l'extérieur du virage quand il y en a un ; en face si le terrain ne s'y prête pas
      const cross = a0.tx * a1.tz - a0.tz * a1.tx, side0 = bend > 0.25 ? (cross > 0 ? -1 : 1) : h(i, 1) < 0.5 ? -1 : 1, ok = (d) => this._open(s, d) && this._stand(S.at(s, d * (W.halfAt(s) + 1.3))), side = ok(side0) ? side0 : -side0, n = 2 + Math.floor((4 + 8 * Math.min(1, bend + climb * 5)) * h(i, 2) ** 1.4);
      for (let k = 0; k < n; k++) {
        const r = (j) => hash2(i * 32 + k, W.seed + 751 + j), u = s + (k - (n - 1) / 2) * 0.85 + 0.5 * (r(0) - 0.5), c = this._open(u, side) ? S.at(u, side * (W.halfAt(u) + 0.95 + 1.5 * r(1) ** 2)) : null;
        if (c && this._stand(c)) out.push({ x: c.x, y: c.y, z: c.z, yaw: Math.atan2(c.nx, c.nz) + (r(2) - 0.5) * 0.9, up: r(3) < 0.4, few: true });
      }
    }
    // rien à ajouter là où il y a déjà foule : barrières, sommets et villages
    const cell = (x, z) => Math.floor(x / 25) + ',' + Math.floor(z / 25), taken = new Set(); for (const c of this.crowd) taken.add(cell(c.x, c.z));
    this.fans = 0; for (const c of out) if (!taken.has(cell(c.x, c.z))) { this.crowd.push(c); this.fans++; }
  }

  update(dt, camera) {
    if (this.town) this.town.update(camera.position);
    this.decor.stream.update(camera);
    // le public est confié aux coureurs (même rendu des corps) une fois ceux-ci prêts
    if (!this.crowdPlaced && this.world.riders && this.world.riders.addCrowd) { this.crowdPlaced = true; this.world.riders.addCrowd(this.crowd); }
  }

  dispose() { this.decor.stream.dispose(); this.decor.batch.dispose(); this.textures.dispose(); this.decor.signs.texture.dispose(); }
}
