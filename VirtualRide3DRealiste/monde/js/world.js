/* Virtual Ride 3D Réaliste — le monde autour d'un parcours : il reprend le tracé et le paysage de Bike3D (B3D.Route, B3D.Landscape,
   même graine : tous les joueurs d'une course en direct ont le même monde), les revêtements
   et les points de passage de PaceYourRide, puis construit le rendu réaliste : atmosphère, terrain, route, eau, végétation, villages,
   bord de route. update(dt, caméra) fait vivre le tout (tuiles, ciel, météo). */
import { trad } from './langue.js';
import * as THREE from 'three';
import { Atmosphere } from './atmosphere.js';
import { Terrain } from './terrain.js';
import { RoadPath, Junctions, buildRoad, roadRise, SURFACE_IDS, SURFACE_INFO } from './road.js';
import { bakeAll } from './textures.js';
import { GI } from './gi.js';
import { Lights } from './lights.js';
import { Budget } from './perf.js';
import { doyOfAmbiance, season } from './astro.js';
import { Contact } from './contact.js';
import { tier } from './quality.js';
import { ANIME } from './style.js';
import { setTon, finalPart } from './tons.js';

const B3D_BASE = new URL('../../../Commun/js/monde/', import.meta.url).href;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

export class World {
  /**
   * course : {name, points: [{lat, lon, ele}], seed, length (m, PaceYourRide), surfaces: [{s, end, kind, w}], roadW, cps, feed}
   * opts : {doy, hour, onProgress(f, text)}
   */
  constructor(engine, course, opts = {}) {
    this.engine = engine;
    this.Q = engine.Q;
    this.course = course;
    this.loading = true;   // jusqu'à la première image : les constructions ne sont pas étalées
    this.opts = opts;
    this.budget = new Budget(tier(engine.Q, [3, 4, 5], [2, 3]));   // temps par image laissé aux constructions (js/perf.js)
    this.systems = [];     // systèmes : { update(dt, camera), dispose?() }
  }

  async build() {
    const B3D = window.B3D, E = this.engine, c = this.course, prog = this.opts.onProgress || (() => {});
    window.THREE = window.THREE || THREE;   // Bike3D se sert de THREE.Color (palettes)
    prog(0.02, trad('Tracé du parcours…'));
    await frame();
    const real = await this._real();
    const route = this.route = new B3D.Route({ name: String(c.name || trad('Parcours')).slice(0, 80), points: c.points }, { real, length: num(c.length, 0) });
    const seed = (num(c.seed, 1234) >>> 0) % 1000000;
    this.seed = seed;
    prog(0.06, trad('Relief, rivières et villages…'));
    await frame();
    const amb = this.opts.amb || (real ? B3D.Reel.SAISON[real.id.replace(/-.*/, '')] : undefined);
    const L = this.landscape = new B3D.Landscape(route, seed, { amb, real });
    this.pyrLen = num(c.length, 0) > 0 ? c.length : route.dist[route.dist.length - 1];
    this._applySurfaces(c);
    this.path = new RoadPath(route);
    this.junctions = new Junctions(route, (i) => (L.bridgeMask[i] ? L.roadHalf : L.surfHalf[i]));
    this.sectors = this._sectors();
    // saison : la date de la course si elle est connue, sinon celle de l'ambiance tirée par Bike3D
    this.doy = num(this.opts.doy, doyOfAmbiance(L.amb.id));
    this.season = season(this.doy, route.lat0);
    prog(0.1, trad('Textures (enrobé, herbe, roche…)'));
    await frame();
    // style animé : le sol et la route sont peints sans ces textures, qui ne servent plus qu'aux pierres et au lit des rivières ; la place va aux arbres (js/impostor.js)
    const big = (this.Q.own && this.Q.own.sol) || (this.Q.lite === 1 ? 512 : 1024);
    this.tex = bakeAll(E.renderer, big, null, ANIME ? big / 2 : big);
    E.setupShadows();
    this.atmo = new Atmosphere(E, { lat: route.lat0, lon: route.lon0, doy: this.doy, hour: num(this.opts.hour, 10.5) });
    E.attachAtmosphere(this.atmo);
    // éclairage commun à tous les matériaux : enregistré avant que le premier ne soit compilé
    if (!this.Q.lite) this.gi = this.add(new GI(this));
    this.lights = this.add(new Lights(this));
    // un paysage d'hiver (ambiance de Bike3D) en saison froide : la neige reste au sol
    this.snowBase = this.season.snowy > 0.5 && L.amb.id === 'hiver' ? 0.85 : 0;
    this.atmo.u.uSnow.value = this.snowBase;
    this.contact = Contact.make(this); if (this.contact) this.add(this.contact);      // avant les matières du sol, qui la lisent
    prog(0.14, trad('Terrain…'));
    this.terrain = new Terrain({
      engine: E, Q: this.Q, tex: this.tex, atmo: this.atmo, landscape: L, route, contact: this.contact,
      workerInit: { base: B3D_BASE, name: route.name, points: c.points, seed, amb, real, dry: this.season.dry * (route.lat0 < 46 ? 1 : 0.6), margin: Math.max(6000, this.Q.terrain[2] + 2500), surfHalf: L.surfHalf, paint: ANIME },
    });
    await this.terrain.start();
    prog(0.3, trad('Route…'));
    await frame();
    this.road = buildRoad(this);
    this.ready = true;
    return this;
  }

  /** Paysage réel de l'épreuve (Commun/donnees/paysages/), s'il a été relevé ; sans lui, le paysage est tiré de la graine. */
  async _real() {
    const id = this.opts.paysage; if (!window.B3D.Reel || !window.B3D.Reel.DISPO.includes(id)) return null;
    try { const r = await fetch(new URL('../../../Commun/donnees/paysages/' + id + '.json', import.meta.url)); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { console.warn(trad('Paysage réel indisponible : ') + (e.message || e)); return null; }
  }

  /** Revêtements et largeurs de PaceYourRide sur les échantillons de la route. */
  _applySurfaces(c) {
    const L = this.landscape, route = this.route, n = route.n, sp = route.spacing;
    const hw = (w, d) => clamp(num(w, d * 2) / 2, 0.9, L.roadHalf);
    const def = hw(c.roadW, L.roadHalf);
    L.surf = new Uint8Array(n);
    L.surfHalf = new Float32Array(n).fill(def);
    for (const p of Array.isArray(c.surfaces) ? c.surfaces : []) {
      const k = p ? SURFACE_IDS.indexOf(p.kind) : -1;
      if (k < 0 || !(num(p.end, 0) > num(p.s, 0))) continue;
      const a = this.toS(p.s), b = this.toS(p.end), h = hw(p.w, def);
      for (let i = Math.max(0, Math.floor(a / sp) - 1); i < n && (i + 0.5) * sp < b; i++) {
        if ((i + 0.5) * sp < a) continue;
        L.surf[i] = k; L.surfHalf[i] = h;
      }
    }
    if (route.piste) for (let i = route.piste.i0 - 1; i < n; i++) { L.surf[i] = 0; L.surfHalf[i] = route.piste.ring.W - route.piste.ring.AXE - 0.4; }      // vélodrome : béton
    const cps = Array.isArray(c.cps) ? c.cps : [];
    const cat = (x) => (x === 'hc' ? 0 : clamp(parseInt(x, 10) || 4, 1, 4));
    this.points = {
      sprints: cps.filter((x) => x && x.type === 'sprint').map((x) => this.toS(num(x.s, 0))),
      koms: cps.filter((x) => x && x.type === 'kom').map((x) => ({ s0: this.toS(num(x.start, num(x.s, 0) - 1000)), s1: this.toS(num(x.s, 0)), cat: cat(x.cat) })),
      feeds: (Array.isArray(c.feed) ? c.feed : []).filter((z) => z && z.end > z.s).map((z) => ({ s0: this.toS(z.s), s1: this.toS(z.end) })),
    };
  }

  /** Secteurs pavés et chemins de plus de 80 m : numérotés à rebours jusqu'à l'arrivée (« secteur pavé n°3 »). */
  _sectors() {
    const L = this.landscape, route = this.route, n = route.n, sp = route.spacing, out = [];
    let a = -1, k = 0;
    for (let i = 0; i <= n; i++) {
      const id = i < n ? SURFACE_IDS[L.surf[i]] : null;
      const info = id && SURFACE_INFO[id];
      const kk = info && info.sector ? L.surf[i] : -1;
      if (a >= 0 && kk !== k) {
        const s0 = a * sp, s1 = i * sp;
        if (s1 - s0 > 80) { const inf = SURFACE_INFO[SURFACE_IDS[k]]; out.push({ s0, s1, k, title: inf.sector, name: inf.name, stars: inf.stars, icon: inf.sector === trad('SECTEUR PAVÉ') ? '🧱' : inf.sector === trad('HERBE ET SABLE') ? '🌾' : '🪨' }); }
        a = -1;
      }
      if (a < 0 && kk >= 0) { a = i; k = kk; }
    }
    out.forEach((x, j) => { x.n = out.length - j; });
    return out;
  }

  surfaceName(id) { return (SURFACE_INFO[id] || SURFACE_INFO.asphalt).name; }

  /** Abscisse de la route dessinée (m) d'une distance de la course : au même endroit du parcours, pour que chacun penche dans le virage qu'on voit. */
  toS(d) { return this.route.sAt(clamp(d, 0, this.pyrLen)); }

  /** Le même, pour un coureur : aussi derrière la ligne de départ (d négatif : la grille) et après l'arrivée, sur la route prolongée aux deux bouts. */
  toRide(d) {
    const in_ = clamp(d, 0, this.pyrLen), sp = this.route.spacing || 1;
    return clamp(this.toS(in_) + d - in_, sp, (this.route.n - 2) * sp);
  }

  /** Demi-largeur de la chaussée à l'abscisse s. */
  halfAt(s) {
    const L = this.landscape, i = clamp(Math.round(s / this.route.spacing), 0, this.route.n - 1);
    return L.bridgeMask[i] ? L.roadHalf : L.surfHalf[i];
  }

  /** Hauteur (m) de la chaussée bombée au-dessus de son bord, à lat mètres de l'axe : interpolée d'un mètre à l'autre, comme le maillage ;
   *  dans un carrefour, celle de la chaussée qui y est dessinée. */
  roadLift(s, lat) {
    if (this.anneau && s > this.route.piste.s0 - 12) { const v = this.anneau.lift(s, lat); if (v === v) return v; }
    const a = Math.floor(s), y = roadRise(lat, this.halfAt(a)), rise = y + (roadRise(lat, this.halfAt(a + 1)) - y) * (s - a);
    const i = clamp(Math.round(s / this.route.spacing), 0, this.route.n - 1);
    if (!this.junctions.at(i)) return rise;
    const q = this.path.sample(s, this._jq || (this._jq = {}));
    return this.junctions.sample(i, q.x + q.rx * lat, q.z + q.rz * lat, q.y, rise, this._jo || (this._jo = {})).rise;
  }

  /** Revêtement (identifiant) à l'abscisse s. */
  surfaceAt(s) {
    const i = clamp(Math.round(s / this.route.spacing), 0, this.route.n - 1);
    return SURFACE_IDS[this.landscape.surf[i]] || 'asphalt';
  }

  add(system) { this.systems.push(system); return system; }

  /**
   * Téléphone : une seule liste lourde refaite par image (arbres, plantes, public) ; les autres attendent la suivante, trois images au plus. o : qui
   * demande. Les listes ont quelques mètres de marge, l'attente ne se voit pas ; tout de suite pendant le chargement et aux changements de plan.
   */
  turn(o) {
    const E = this.engine;
    if (E.Q.lite !== 1 || this.loading || E.cut || !this._taken || (o._late = (o._late || 0) + 1) > 3) { this._taken = true; o._late = 0; return true; }
    return false;
  }

  /** Couleurs de l'épreuve (opts.epreuve, js/tons.js) pour un coureur suivi à l'abscisse s ; à appeler avant `update`. */
  mood(s) { const e = this.opts.epreuve; setTon(e, e ? finalPart(this.route.sEnd - s, this.pyrLen) : 0); }

  update(dt, camera) {
    if (!this.ready) return;
    this._taken = false;
    const A = this.atmo;
    A.update(dt, camera);
    // la lumière des ombres en cascade suit le soleil (ou la lune)
    const csm = this.engine.csm;
    if (csm) {
      csm.lightDirection.copy(A.lightDir).negate();
      for (const l of csm.lights) { l.color.copy(A.lightColor); l.intensity = A.lightIntensity; }
      csm.aim();
    }
    this.engine.scene.environmentIntensity = A.envIntensity;
    this.budget.begin(this.loading || this.engine.cut);
    this.terrain.update(camera.position); this.road.update(camera.position);
    for (const s of this.systems) s.update(dt, camera);
  }

  /** Tout ce que ce monde a créé sur la carte graphique est rendu (changement de parcours). */
  dispose() {
    const E = this.engine;
    this.ready = false;
    if (this.terrain) this.terrain.dispose();
    for (const s of this.systems) if (s.dispose) s.dispose();
    if (this.road) this.road.dispose();
    if (this.atmo) this.atmo.dispose();
    if (this.tex) for (const t of Object.values(this.tex)) for (const rt of t.rts) rt.dispose();
    if (E.csm) { E.csm.dispose(); E.csm = null; }
    // le reste : géométries, matériaux et textures de matériau des objets encore dans la scène
    for (const o of E.scene.children.slice()) {
      if (o === E.camera) continue;
      o.traverse((x) => {
        if (x.geometry) x.geometry.dispose();
        for (const m of [].concat(x.material || [], x.customDepthMaterial || [])) { for (const k in m) if (m[k] && m[k].isTexture && k !== 'envMap') m[k].dispose(); m.dispose(); }
        if (x.isInstancedMesh || (x.isBatchedMesh && x._matricesTexture)) x.dispose();
      });
      E.scene.remove(o);
    }
    E.scene.environment = null;
    E.surface.list.length = 0; E.frameHooks.length = 0;
  }
}

function frame() { return new Promise((r) => requestAnimationFrame(() => r())); }
