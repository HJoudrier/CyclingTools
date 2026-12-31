/* Virtual Ride 3D Réaliste — les lampes du monde, chacune avec sa raison d'être visible (éclairage motivé, éclairages pratiques) :
   - lampadaires des villages (roadside.lamps, dessinés par le décor) : lanternes à montants projetés au sol, mâts à profil routier ;
   - fenêtres éclairées des maisons (roadside.windows) : panneaux lumineux chauds sur le trottoir ;
   - arches de la course : projecteurs sous la traverse ; à l'arrivée, un plateau à trois points (lumière principale chaude, appoint doux
     en panneau, contre-jour froid) sur des mâts ;
   - phare du joueur (faisceau à coupure) et feux arrière rouges de tout le peloton.
   Allumage par cellule photoélectrique : chaque lampadaire s'allume à sa propre lumière du soir et monte en puissance en quelques secondes ;
   sous l'orage aussi. Les coureurs allument leurs feux au crépuscule, sous la pluie et par temps d'orage ; de jour, seules les diodes se
   voient : le faisceau n'éclaire la route que si la lumière ambiante est faible (`beam`). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { h12js } from './heightfield.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NEAR = 700;            // mâts d'éclairage dessinés jusque-là (m)
const LEDS = 260;
const WINDOW_NITS = 60;      // luminance d'une fenêtre éclairée, rideaux tirés (cd/m²)

/** Matériau des lampes : métal peint, et verre lumineux (aGlow) à la couleur et à la puissance de l'instance (aLit). */
function lampMaterial(engine) {
  const m = new THREE.MeshStandardMaterial({ color: 0x141a18, metalness: 0.55, roughness: 0.42 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; attribute vec3 aLit; attribute vec3 aMove; varying float vGlow; varying vec3 vLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vLit = aLit; gMotion = aMove;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow; varying vec3 vLit;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.54, 0.5), vGlow);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - vGlow; roughnessFactor = mix(roughnessFactor, 0.2, vGlow);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLit * vGlow * vGlow;');
  };
  m.customProgramCacheKey = () => 'lampe-v1';
  engine.prepare(m);
  return m;
}

const glow = (g, k) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); n.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count).fill(k), 1)); return n; };

/** Projecteur sur mât (arrivée) : la tête regarde vers +z, à 7 m. */
function mastGeometry() {
  const parts = [];
  const add = (g, k, x, y, z) => { g.translate(x, y, z); parts.push(glow(g, k)); };
  add(new THREE.CylinderGeometry(0.05, 0.09, 7, 8), 0, 0, 3.5, 0);
  add(new THREE.BoxGeometry(1.1, 0.07, 0.07), 0, 0, 7, 0);
  for (const x of [-0.35, 0.35]) {
    const h = new THREE.BoxGeometry(0.46, 0.34, 0.16).rotateX(0.55); add(h, 0, x, 7.05, 0.1);
    const f = new THREE.PlaneGeometry(0.4, 0.28).rotateX(0.55); add(f, 1, x, 7.05 - 0.043, 0.1 + 0.071);
  }
  return mergeGeometries(parts);
}

/**
 * Part du faisceau des feux qui se voit au sol, d'après la hauteur du soleil (degrés) et l'orage (0 à 1). En plein jour, même couvert, le ciel
 * éclaire la route cent fois plus qu'un phare de vélo ; sous un orage noir, l'équivalent d'un crépuscule vient plus tôt.
 */
export function beamShare(el, storm) {
  const dusk = 3 + 9 * Math.max(0, Math.min(1, (storm - 0.6) / 0.4)), x = Math.max(0, Math.min(1, (dusk - el) / 6));
  return x * x * (3 - 2 * x);
}

export class Sources {
  constructor(world, lights) {
    this.world = world; this.lights = lights; this.engine = world.engine;
    this.fixed = [];          // lampes fixes : { l (lumière), kind, seuil, on }
    this.built = false;
    this.lit = 0;             // feux des coureurs (0 à 1)
    this.beam = 0;            // part du faisceau visible au sol : 0 de jour, 1 la nuit
    this._at = new THREE.Vector3(1e9, 0, 0);
    this._q = {}; this._m = new THREE.Matrix4(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._r = new THREE.Quaternion(); this._p = V(0, 0, 0); this._s = V(1, 1, 1); this._t = V(0, 0, 0);
    this.riders = new Map();  // feux par coureur
  }

  _mesh(geo, n, shadow) {
    const m = new THREE.InstancedMesh(geo, this.mat, n);
    geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aMove', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.engine.scene.add(m);
    return m;
  }

  _build() {
    this.built = true;
    this.mat = lampMaterial(this.engine);
    this.masts = [];
    const R = this.world.roadside;
    for (const p of R.lamps) this._street(p, R.decor.site.ground(p.x, p.z));
    R.windows.forEach((w, i) => this._window(w, i));
    this._race();
    if (this.masts.length) this.mastMesh = this._mesh(mastGeometry(), this.masts.length, true);
    const led = glow(new THREE.BoxGeometry(0.034, 0.05, 0.02), 1);
    this.ledMesh = this._mesh(led, LEDS, false);
  }

  // un lampadaire : lanterne de rue (4 m, montants projetés au sol, un peu de lumière sur les façades) ou mât routier (7 m, tête à diodes blanc chaud)
  _street(p, ground) {
    const mast = p.y - ground > 5, h = h12js(Math.round(p.x) & 1023, Math.round(p.z) & 1023), k = mast ? 0.35 : 0.1;
    const l = this.lights.add({
      type: 'spot', position: V(p.x, p.y - 0.12, p.z), direction: V(p.dx * k, -1, p.dz * k), up: V(p.dx, 0, p.dz), kelvin: mast ? 3000 : p.kelvin, lumens: mast ? 7500 : 4200,
      angle: 1.4, soft: 0.35, ies: mast ? 'route' : 'lanterne', gobo: mast ? null : 'montants', radius: mast ? 0.2 : 0.3, range: mast ? 42 : 30, on: 0,
    });
    this.fixed.push({ l, kind: 'rue', h, on: 0 });
  }

  // une fenêtre éclairée : panneau de la taille de la vitre, sur le trottoir
  _window(w, i) {
    const l = this.lights.add({ type: 'rect', position: V(w.x + w.nx * 0.05, w.y, w.z + w.nz * 0.05), direction: V(w.nx, 0, w.nz), width: w.w, height: w.h, lumens: WINDOW_NITS * Math.PI * w.w * w.h, kelvin: w.kelvin, range: 11, on: 0 });
    this.fixed.push({ l, kind: 'fenetre', h: h12js(i % 1013, 7), on: 0 });
  }

  // arches : deux projecteurs sous la traverse ; arrivée : trois points
  _race() {
    const W = this.world, P = W.points || { sprints: [], koms: [], feeds: [] }, q = this._q, end = W.toS(W.pyrLen);
    const arches = [W.toS(0), end, ...P.sprints, ...P.koms.map((k) => k.s1), ...P.feeds.map((z) => z.s0)];
    if (W.pyrLen > 1500) arches.push(W.toS(W.pyrLen - 1000));
    const lit = [];      // un circuit ramène le même sprint à chaque tour : une seule arche (js/roadside.js)
    for (const s of arches) {
      W.path.sample(s, q);
      const { x, z } = q; if (lit.some((p) => Math.hypot(p.x - x, p.z - z) < 12)) continue;
      lit.push({ x, z });
      const half = W.halfAt(s) + 0.8, f = V(q.tx, 0, q.tz).normalize(), r = V(q.rx, 0, q.rz);
      for (const side of [-1, 1]) {
        const l = this.lights.add({
          type: 'spot', position: V(q.x, q.y + 4.95, q.z).addScaledVector(r, side * half * 0.5), direction: V(0, -1, 0).addScaledVector(f, -0.35).addScaledVector(r, side * 0.12), up: f.clone(),
          kelvin: 4000, lumens: 2600, angle: 0.85, soft: 0.5, ies: 'projecteur', gobo: 'volets', radius: 0.15, range: 26, on: 0,
        });
        this.fixed.push({ l, kind: 'course', h: 0.5, on: 0 });
      }
    }
    // plateau de l'arrivée : la caméra des photographes est devant, les coureurs arrivent vers elle
    W.path.sample(end, q);
    const c = V(q.x, q.y + 1, q.z), f = V(q.tx, 0, q.tz).normalize(), r = V(q.rx, 0, q.rz), half = W.halfAt(end);
    const spot = (along, side, o) => {
      const base = c.clone().addScaledVector(f, along).addScaledVector(r, side * (half + 3.2)), gy = W.anneau ? W.anneau.ground(base.x, base.z) : q.y + (q.grade || 0) * along - 0.1;
      const pos = V(base.x, gy + 7, base.z), d = c.clone().sub(pos).normalize();
      const l = this.lights.add(Object.assign({ position: pos, direction: d, up: V(0, 1, 0), on: 0 }, o));
      this.fixed.push({ l, kind: 'course', h: 0.5, on: 0 });
      this.masts.push({ x: base.x, y: gy, z: base.z, yaw: Math.atan2(d.x, d.z), lamp: this.fixed[this.fixed.length - 1] });
    };
    spot(13, -1, { type: 'spot', kelvin: 3200, lumens: 16000, angle: 0.5, soft: 0.6, ies: 'projecteur', radius: 0.3, range: 60 });     // principale
    spot(11, 1, { type: 'rect', kelvin: 4800, lumens: 7000, width: 1.2, height: 0.8, range: 32 });                                     // appoint doux
    spot(-12, 1, { type: 'spot', kelvin: 7000, lumens: 13000, angle: 0.5, soft: 0.6, ies: 'projecteur', radius: 0.3, range: 60 });     // contre-jour
  }

  update(dt, camera) {
    const W = this.world;
    if (!this.built) { if (!W.roadside || !W.path) return; this._build(); }
    const A = W.atmo, el = Math.asin(A.sunDir.y) * 180 / Math.PI, dark = A.cur.storm > 0.7, wet = A.u.uRain.value > 0.1 || dark;
    this.level = Math.max(1, Math.min(6, 6 * Math.sqrt(0.02 + A.night)));   // luminance des verres (unités de scène) : pleine la nuit
    const jump = this._el === undefined || Math.abs(el - this._el) > 2;   // heure changée d'un coup : pas d'allumage progressif
    this._el = el;
    let changed = false;
    for (const f of this.fixed) {
      // seuil propre à chaque lampe : entre 1° au-dessus et 3° au-dessous de l'horizon ; les fenêtres suivent la nuit
      const t = f.kind === 'fenetre' ? A.night : el < 1 - 4 * f.h || dark ? 1 : 0;
      if (f.on === t) continue;
      f.on = jump ? t : f.on + Math.sign(t - f.on) * Math.min(Math.abs(t - f.on), dt / (2 + 3 * f.h));
      f.l.on = f.on * f.on; changed = true;
    }
    if (changed || camera.position.distanceToSquared(this._at) > 1600 || this._lv !== this.level) {
      this._at.copy(camera.position); this._lv = this.level;
      this._place(this.mastMesh, this.masts, camera.position);
    }
    const want = el < 3 || wet ? 1 : 0;
    this.beam = beamShare(el, A.cur.storm);
    this.lit += Math.sign(want - this.lit) * Math.min(Math.abs(want - this.lit), jump ? 1 : dt);
  }

  _place(mesh, list, cam) {
    if (!mesh) return;
    const lit = mesh.geometry.attributes.aLit;
    let n = 0;
    for (const p of list) {
      if (Math.hypot(p.x - cam.x, p.z - cam.z) > NEAR) continue;
      this._e.set(0, p.yaw, 0);
      mesh.setMatrixAt(n, this._m.compose(this._p.set(p.x, p.y, p.z), this._r.setFromEuler(this._e), this._s));
      const l = p.lamp.l, k = this.level * l.on;
      lit.setXYZ(n, l.color[0] * k, l.color[1] * k, l.color[2] * k);
      n++;
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; lit.needsUpdate = true;
  }

  // diode n, à (0, y, z) dans le repère du vélo `mat` ; renvoie sa position dans le monde
  _led(n, mat, y, z, r, g, b) {
    const M = this.ledMesh, p = this._t.set(0, y, z).applyMatrix4(mat), a = M.instanceMatrix.array;
    M.setMatrixAt(n, mat);
    a[n * 16 + 12] = p.x; a[n * 16 + 13] = p.y; a[n * 16 + 14] = p.z;
    M.geometry.attributes.aLit.setXYZ(n, r, g, b);
    return p;
  }

  // phare du joueur et feux arrière du peloton, calculés après la pose des vélos (js/riders.js), juste avant l'image
  placeRiders() {
    const W = this.world, R = W.riders, M = this.ledMesh;
    if (!R || !M) return;
    if (R.lamp && R.lamp.visible) R.lamp.visible = false;   // l'ancien phare (SpotLight) laisse la place
    let n = 0;
    const seen = this._seen = (this._seen || 0) + 1;
    if (this.lit > 0) {
      const lit = M.geometry.attributes.aLit, move = M.geometry.attributes.aMove, cam = this.engine.camera.position;
      for (const o of R.list || []) {
        if (n + 2 > LEDS) break;
        const a = R.state.get(o.id), me = o.id === R.meId;
        if (!a || a.age < 0) continue;            // pas encore posé
        const mat = a.M;                          // pose exacte du vélo de cette image (roulis et balancement compris)
        if (Math.hypot(mat.elements[12] - cam.x, mat.elements[14] - cam.z) > 500) continue;
        let e = this.riders.get(o.id);
        if (!e) {
          e = { tail: this.lights.add({ type: 'spot', color: [2.9, 0.52, 0.12], lumens: 1.2, angle: 1.57, soft: 0.3, ies: 'feu', radius: 0.15, range: 7, gi: false }), head: null, prev: V(0, 0, 0), age: 0 };
          if (me) e.head = this.lights.add({ type: 'spot', kelvin: 4800, lumens: 700, angle: 0.52, soft: 0.8, gobo: 'phare', radius: 0.12, range: 75, gi: false });
          this.riders.set(o.id, e);
        }
        const k = this.level * this.lit;
        // feu arrière sous la selle ; son déplacement depuis l'image précédente sert de vecteur de mouvement aux deux diodes du vélo
        const p = this._led(n, mat, 0.86, -0.29, 3.2 * k, 0.05 * k, 0.03 * k), old = e.age === seen - 1;
        move.setXYZ(n++, old ? p.x - e.prev.x : 0, old ? p.y - e.prev.y : 0, old ? p.z - e.prev.z : 0);
        e.prev.copy(p); e.tail.position.copy(p);
        e.tail.direction.set(0, -0.12, -1).transformDirection(mat); e.tail.position.addScaledVector(e.tail.direction, 0.05); e.tail.on = this.lit * this.beam;
        if (e.head) {
          e.head.position.copy(this._led(n, mat, 0.85, 0.56, 2 * k, 2 * k, 2 * k));
          move.setXYZ(n, move.getX(n - 1), move.getY(n - 1), move.getZ(n - 1)); n++;
          e.head.direction.set(0, -0.085, 1).transformDirection(mat); e.head.up.set(0, 1, 0).transformDirection(mat); e.head.on = this.lit * this.beam;
        }
        e.age = seen;
      }
      lit.needsUpdate = move.needsUpdate = M.instanceMatrix.needsUpdate = true;
    }
    M.count = n;
    for (const [id, e] of this.riders) if (e.age !== seen) {
      // coureur parti ou feux éteints
      e.tail.on = 0; if (e.head) e.head.on = 0;
      if (this.lit > 0) { e.tail.remove(); if (e.head) e.head.remove(); this.riders.delete(id); }
    }
  }

  dispose() {
    for (const m of [this.mastMesh, this.ledMesh]) if (m) { m.geometry.dispose(); m.dispose(); }
    if (this.mat) this.mat.dispose();
  }
}
