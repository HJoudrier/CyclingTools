/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le vélodrome : la salle, sa lumière et sa piste, derrière la même interface que js/world.js, pour que coureurs, public,
   casque, sensations et son s'en servent sans rien savoir d'autre. Une abscisse s n'a pas de fin (elle compte les tours) ; « lat » est l'écart horizontal à la
   ligne noire, vers l'extérieur ; la hauteur suit le relevé (Commun/js/engine/velodrome.js). */
import { trad } from './langue.js';
import * as THREE from 'three';
import { setTon } from './tons.js';
import { HallAtmosphere } from './hall-atmosphere.js';
import { Lights } from './lights.js';
import { Contact } from './contact.js';
import { Budget } from './perf.js';
import { buildTrack } from './velodrome-track.js';
import { Hall } from './velodrome-hall.js';
import { Show } from './velodrome-show.js';

const T = () => globalThis.PYR.velodrome;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Hauteur h (m de planches) d'un écart horizontal lat, à l'abscisse s. */
export function plankOf(s, lat) { const c = Math.cos(T().slope(s)), x = lat + T().BLACK * c; return x > 0 ? x / c : x; }

/** Inclinaison (rad, < 0 : à gauche) d'un vélo à la vitesse v : celle de l'équilibre, sans s'écarter de la perpendiculaire aux planches de plus que ne tient un boyau. */
export function leanOf(s, h, v) {
  const V = T(), k = V.curv(s) / V.ratio(s, h), a = Math.atan(v * v * k / 9.81), b = h > 0 ? V.slope(s) : 0;
  return -clamp(a, Math.max(0, b - 0.38), b + 0.42);
}

export class Velodrome {
  constructor(engine, course, opts = {}) {
    this.engine = engine; this.Q = engine.Q; this.course = course; this.opts = opts;
    this.loading = true; this.ready = false; this.hall = null;
    this.budget = new Budget([3, 4]); this.systems = [];
    this.seed = (course.seed >>> 0) % 1000000 || 1;
    this.tex = {}; this.points = { sprints: [], koms: [], feeds: [] }; this.sectors = [];
    this.pyrLen = 1e9; this.half = 3;
    this.lod = engine.Q.lite === 1 ? 0 : engine.Q.paint ? 2 : 1;
    this._q = {};
    this.path = { sample: (s, o) => { o = T().at(s, T().BLACK, o || {}); o.y = 0; o.grade = 0; o.ty = 0; o.i = 0; o.t = 0; return o; } };
    // le sol de la salle : piste, plateau, coursive ; tout est là d'avance
    this.terrain = { heightAt: (x, z) => this.floorAt(x, z), fineTile: () => true, levels: [], pendingNear: () => ({ total: 1, left: 0 }), update() {} };
  }

  async build() {
    const E = this.engine, prog = this.opts.onProgress || (() => {}), wait = () => new Promise((r) => requestAnimationFrame(r));
    prog(0.05, trad('Lumières de la salle…')); await wait();
    E.setupShadows();
    this.atmo = new HallAtmosphere(E); E.attachAtmosphere(this.atmo);
    this.lights = this.add(new Lights(this));
    this.group = new THREE.Group(); this.group.name = 'vélodrome'; E.scene.add(this.group);
    prog(0.12, trad('Piste en bois…')); await wait();
    this.contact = Contact.make(this);
    this.group.add(buildTrack(E, this.lod, this.contact));
    prog(0.2, trad('Tribunes et public…')); await wait();
    this.hall = new Hall(this, this.group, { lod: this.lod, fans: this.course.fans });
    this.show = this.add(new Show(this));
    this.ready = true;
    return this;
  }

  add(s) { this.systems.push(s); return s; }
  turn(o) {
    const E = this.engine;
    if (E.Q.lite !== 1 || this.loading || E.cut || !this._taken || (o._late = (o._late || 0) + 1) > 3) { this._taken = true; o._late = 0; return true; }
    return false;
  }

  toS(d) { return d; }
  toRide(d) { return d; }
  halfAt() { return this.half; }
  surfaceAt() { return 'asphalt'; }
  surfaceName() { return trad('Bois'); }

  /** Hauteur des planches à (s, lat), moins les 4 cm que les coureurs ajoutent à toute route. */
  roadLift(s, lat) { return T().height(s, plankOf(s, lat)) - 0.036; }
  /** Pente du vélo : le relevé qui monte et descend à l'entrée et à la sortie des virages, et la montée dans les planches (hdg : cap, > 0 vers le haut). */
  gradeAt(s, lat, hdg = 0) {
    const h = plankOf(s, lat);
    return (T().height(s + 0.5, h) - T().height(s - 0.5, h)) / T().ratio(s, h) + (h > 0 ? Math.sin(T().slope(s)) * Math.sin(hdg) : 0);
  }

  /** Abscisse et écart d'un point du sol. */
  locate(x, z) {
    let best = 0, bd = 1e9; const q = this._q;
    for (let s = 0; s < 250; s += 6.25) { T().at(s, 0.2, q); const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    for (let k = 0; k < 4; k++) { T().at(best, 0.2, q); best += (x - q.x) * q.tx + (z - q.z) * q.tz; }
    T().at(best, 0.2, q);
    return { s: T().mod(best, 250), lat: (x - q.x) * q.rx + (z - q.z) * q.rz };
  }
  floorAt(x, z) {
    const p = this.locate(x, z), h = plankOf(p.s, p.lat);
    return h > 0 ? T().height(p.s, Math.min(h, T().WIDTH)) : 0;
  }

  mood() { setTon(''); }                                 // une salle garde ses propres couleurs

  update(dt, camera) {
    if (!this.ready) return;
    this._taken = false;
    const A = this.atmo, csm = this.engine.csm;
    A.dim += ((this.show ? this.show.dim : 1) - A.dim) * (1 - Math.exp(-dt * 2));
    A.update(dt, camera);
    if (csm) { csm.lightDirection.copy(A.lightDir).negate(); for (const l of csm.lights) { l.color.copy(A.lightColor); l.intensity = A.lightIntensity; } csm.aim(); }
    this.engine.scene.environmentIntensity = A.envIntensity;
    this.budget.begin(this.loading || this.engine.cut);
    for (const s of this.systems) s.update(dt, camera);
  }

  dispose() {
    const E = this.engine;
    this.ready = false;
    for (const s of this.systems) if (s.dispose) s.dispose();
    if (this.hall) this.hall.dispose();
    if (this.atmo) this.atmo.dispose();
    if (E.csm) { E.csm.dispose(); E.csm = null; }
    for (const o of E.scene.children.slice()) {
      if (o === E.camera) continue;
      o.traverse((x) => {
        if (x.geometry) x.geometry.dispose();
        for (const m of [].concat(x.material || [])) { for (const k in m) if (m[k] && m[k].isTexture && k !== 'envMap') m[k].dispose(); m.dispose(); }
        if (x.isInstancedMesh) x.dispose();
      });
      E.scene.remove(o);
    }
    E.scene.environment = null; E.surface.list.length = 0; E.frameHooks.length = 0;
  }
}
