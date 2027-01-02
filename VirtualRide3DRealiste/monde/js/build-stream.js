/* Virtual Ride 3D Réaliste — flux du décor construit : les villages et les abords sont découpés en îlots ; chaque îlot n'est construit que
   lorsque la caméra approche, une pièce par image, puis oublié quand elle s'éloigne.
   - Près : une seule géométrie porte le niveau 0 (relief complet) puis le niveau 1 ; l'image et chaque cascade d'ombre choisissent leur
     plage d'indices (drawRange), donc un seul appel de dessin par îlot et par vue.
   - Plus loin : le niveau 1 seul. Au-delà : rien, sauf le bloc fusionné du village entier (niveau 2, HLOD), construit au chargement.
   L'élimination hors champ est celle de three.js (sphère englobante de l'îlot) ; pour les ombres, chaque îlot ne va que dans les cascades
   où son ombre peut se voir (js/shadows.js, mask). */
import * as THREE from 'three';
import { Geo } from './build-kit.js';
import { tier } from './quality.js';

/** Portées par niveau de qualité : k multiplie la distance de passage au niveau 0, far les distances d'affichage. */
const TABLE = [{ k: 0.5, far: 0.75, ms: 3 }, { k: 1, far: 1, ms: 3 }, { k: 1.6, far: 1.35, ms: 4 }];
const LIGHT = [{ k: 0, far: 0.5, ms: 2, flat: true }, { k: 0.42, far: 0.7, ms: 3, flat: true }];   // flat : ombres portées au niveau 1, même de près
const PAINTED = [{ k: 0.8, far: 1, ms: 3, flat: true }, { k: 1.2, far: 1.35, ms: 4, flat: true }];     // style animé, Haute et Ultra
const DROP = 130;            // m : au-delà de la portée du niveau 0, avant d'oublier sa géométrie
const COARSE = 60;           // m : demi-côté d'une cascade à partir duquel l'ombre se contente du niveau 1

export class Stream {
  constructor(engine, group, mat, budget) {
    this.budget = budget;   // temps de construction partagé avec la végétation (js/perf.js)
    this.engine = engine; this.group = group; this.mat = mat; this.T = tier(engine.Q, TABLE, LIGHT, PAINTED, { batiments: ['k', 'far'] });
    this.chunks = []; this.job = null; this.at = new THREE.Vector3(1e9, 0, 0); this._g = new Geo(1 << 16);
    engine.csm.onCascade.push((i) => { for (const c of this.chunks) if (c.cast !== false && c.mesh.visible) { const g = c.mesh.geometry.boundingSphere; c.mesh.castShadow = !g || (engine.csm.mask(c.x + g.center.x, c.y + g.center.y, c.z + g.center.z, g.radius) >> i & 1) === 1; } });
  }

  /**
   * Déclare un îlot : { x, y, z, r (rayon, m), parts : [(g) => …] (repère du monde), near (niveau 0 à moins de, m), far (affiché à moins de),
   * ref : { x, z, r } (distance mesurée à cet objet : tout un village bascule d'un bloc), min (caché plus près que), level (niveau unique, construit
   * tout de suite), coarse (niveau 2 seul, construit à l'approche), cast (ombre portée) }.
   */
  add(c) {
    const T = this.T;
    c.near = (c.near || 0) * T.k; c.far = c.level === 2 || c.coarse ? c.far : c.far * T.far; if (c.min) c.min *= T.far;
    c.state = -1; c.on = false; c.g1 = null; c.g0 = null; c.n0 = 0; c.n1 = 0; c.detail = false;
    const m = c.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    m.position.set(c.x, c.y, c.z); m.updateMatrixWorld(); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    m.castShadow = c.cast !== false; m.receiveShadow = true; m.visible = false;
    m.onBeforeShadow = (r, o, cam, sc, geo) => { if (c.n0) { if (T.flat || sc.right > COARSE || !c.detail) geo.setDrawRange(c.n0, c.n1); else geo.setDrawRange(0, c.n0); } };
    m.onAfterShadow = (r, o, cam, sc, geo) => { if (c.n0) this._range(c, geo); };
    this.group.add(m);
    this.chunks.push(c);
    if (c.level === 2) { this._finish(c, this._run(c, 2), 1); c.state = 1; }
    return c;
  }

  /** Oublie un îlot. */
  remove(c) {
    const i = this.chunks.indexOf(c); if (i < 0) return; this.chunks.splice(i, 1); this.group.remove(c.mesh);
    if (this.job && this.job.c === c) this.job = null; if (this.next && this.next.c === c) this.next = null;
    for (const g of new Set([c.mesh.geometry, c.g0, c.g1])) if (g) g.dispose();
  }

  _range(c, geo) { if (c.detail) geo.setDrawRange(0, c.n0); else geo.setDrawRange(c.n0, c.n1); }

  // écrit toutes les pièces d'un îlot à un niveau, d'une traite
  _run(c, lod) { const g = this._g; g.nv = g.ni = 0; g.lod = lod; for (const p of c.parts) p(g); return g; }

  // range la géométrie écrite dans g ; n0 : indices du niveau 0, placés avant ceux du niveau 1
  _finish(c, g, level, n0) {
    const geo = g.build(c), m = c.mesh;
    if (m.geometry !== c.g1) m.geometry.dispose();
    if (level === 0) { c.g0 = geo; c.n0 = n0; c.n1 = g.ni - n0; this._range(c, geo); } else c.g1 = geo;
    m.geometry = geo; c.state = level;
  }

  // construction immédiate (chargement, saut de caméra) : la construction en cours, qui partage l'atelier, est reprise plus tard
  _all(c, level) {
    this.job = null;
    const g = this._run(c, c.coarse ? 2 : level); if (level === 1) return this._finish(c, g, 1);
    const n0 = g.ni; g.lod = 1; for (const p of c.parts) p(g);
    this._finish(c, g, 0, n0);
  }

  _dist(c, p) { const o = c.ref || c; return Math.max(0, Math.hypot(o.x - p.x, o.z - p.z) - o.r); }

  update(camera) {
    const p = camera.position, jump = p.distanceToSquared(this.at) > 90 * 90;
    if (jump || p.distanceToSquared(this.at) > 9) {
      this.at.copy(p);
      let best = null, bd = 1e9, want = 0;
      for (const c of this.chunks) {
        const d = this._dist(c, p), own = c.ref ? Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - c.r) : d, h = c.on ? 10 : 0;
        c.on = d < c.far + h && d >= (c.min || 0) - (c.on ? 0 : -h);
        c.mesh.visible = c.on && c.state >= 0;
        if (c.level === 2) continue;
        if (c.state === 0) {
          const near = own < c.near + (c.detail ? 4 : 0);
          if (near !== c.detail) { c.detail = near; this._range(c, c.g0); }
          if (own > c.near + DROP) { c.mesh.geometry = c.g1; c.g0.dispose(); c.g0 = null; c.n0 = 0; c.state = 1; c.detail = false; }
        }
        if (d > c.far + 500 && c.state === 1) { c.g1.dispose(); c.g1 = null; c.mesh.geometry = new THREE.BufferGeometry(); c.mesh.visible = false; c.state = -1; }
        // ce qui manque : le niveau 1 avant l'affichage, le niveau 0 avant d'y être
        const lv = c.state < 0 && d < c.far + 90 && !(c.coarse && d < c.min - 60) ? 1 : c.state === 1 && c.near && own < c.near + 70 ? 0 : -1;
        if (lv < 0) continue;
        if (jump && (lv === 1 ? d < c.far && !(c.coarse && d < c.min) : own < c.near + 5)) { this._all(c, lv); if (lv === 1 && c.near && own < c.near + 5) this._all(c, 0); c.detail = own < c.near; if (c.state === 0) this._range(c, c.g0); c.mesh.visible = c.on; continue; }
        const pr = lv ? own - 60 : own; if (pr < bd) { bd = pr; best = c; want = lv; }
      }
      this.next = best ? { c: best, level: want } : null;
    }
    this._work();
  }

  // avance la construction en cours, au plus quelques millisecondes par image
  _work() {
    if (!this.job) {
      if (!this.next || this.next.c.state === this.next.level) return;
      this.job = { c: this.next.c, level: this.next.level, pass: this.next.level, i: 0, n0: 0, g: this._g };
      this.next = null; this._g.nv = this._g.ni = 0;
    }
    const B = this.budget; if (B && !B.ready('maisons')) return;
    const J = this.job, c = J.c, g = J.g, t = performance.now();
    do {
      if (J.i < c.parts.length) { g.lod = c.coarse ? 2 : J.pass; c.parts[J.i++](g); } else if (J.pass === 0) { J.n0 = g.ni; J.pass = 1; J.i = 0; }
      else { this._finish(c, g, J.level, J.n0); this.job = null; c.mesh.visible = c.on; this.at.x += 4; break; }
    } while (performance.now() - t < this.T.ms);
    if (B) B.spent(t);
  }

  dispose() { for (const c of this.chunks) { c.mesh.geometry.dispose(); if (c.g1) c.g1.dispose(); } }
}
