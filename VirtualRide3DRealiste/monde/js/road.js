/* Virtual Ride 3D Réaliste — la route :
   - RoadPath : l'axe de la route de Bike3D (échantillons tous les ~5 m) lissé par une spline de Catmull-Rom, pour des virages et des
     lacets ronds ; les coureurs et la caméra s'y placent aussi ;
   - la chaussée, par tronçons de 200 m, avec un sommet par mètre : bombée au centre, bords et accotements qui descendent vers le
     terrain, revêtement de chaque portion de PaceYourRide (enrobé, enrobé usé, pavés, chemin blanc, gravier, terre, herbe) à sa largeur ;
   - la matière au pixel est dans mat-road.js, les décalcomanies (réparations, peintures, plaques…) dans decals.js. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { ANIME } from './style.js';
import { ANIME_PAVE, ANIME_WET, animeSolid, paveDefines } from './anime.js';
import { ROAD_VERT_PARS, ROAD_VERT, ROAD_SHADE } from './mat-road.js';
import { ROAD_SHADE_LITE, noiseTexture, solidLit } from './mat-lite.js';
import { matDefines } from './mat-ground.js';
import { decalUniforms, WRAP, CELL } from './decals.js';

/** Revêtements (mêmes identifiants que Bike3D, js/road.js) → couche de texture de la route. */
export const SURFACE_IDS = ['asphalt', 'smooth', 'rough', 'cobbles', 'cobbles_hard', 'gravel_hard', 'gravel_loose', 'dirt', 'wet', 'grass'];
export const SURFACE_INFO = {
  asphalt: { name: trad('Asphalte'), layer: 0, paved: true, shake: 0 },
  smooth: { name: trad('Enrobé neuf'), layer: 0, paved: true, shake: 0, fresh: true },
  rough: { name: trad('Asphalte dégradé'), layer: 1, paved: true, shake: 0.35 },
  cobbles: { name: trad('Pavés'), layer: 2, shake: 1, sector: trad('SECTEUR PAVÉ'), stars: 3 },
  cobbles_hard: { name: trad('Pavés difficiles'), layer: 3, shake: 1.6, sector: trad('SECTEUR PAVÉ'), stars: 5 },
  gravel_hard: { name: trad('Chemin blanc'), layer: 4, shake: 0.4, sector: trad('CHEMIN BLANC'), stars: 2, dust: '#e9e1cc' },
  gravel_loose: { name: trad('Gravier'), layer: 4, shake: 0.7, sector: trad('GRAVIER'), stars: 4, loose: true, dust: '#e3d6b6' },
  dirt: { name: trad('Chemin de terre'), layer: 5, shake: 0.6, sector: trad('CHEMIN DE TERRE'), stars: 3, dust: '#c4a27a' },
  wet: { name: trad('Route mouillée'), layer: 0, paved: true, wet: true, shake: 0 },
  grass: { name: trad('Herbe'), layer: 6, shake: 0.5, sector: trad('HERBE ET SABLE'), stars: 4, dust: '#d8c38e' },
};

/** Axe lissé de la route. route : B3D.Route (x, y, z, n, spacing). */
export class RoadPath {
  constructor(route) {
    this.r = route;
    this.n = route.n;
    this.sp = route.spacing;
    this.length = route.sEnd;
  }

  /** Point à l'abscisse s (m, abscisse étendue de Bike3D) : x, y, z, tangente (tx, ty, tz), droite (rx, rz), pente, i. */
  sample(s, out) {
    out = out || {};
    const R = this.r, n = this.n, sp = this.sp;
    let f = s / sp;
    if (f < 0) f = 0;
    if (f > n - 1.0001) f = n - 1.0001;
    const i = Math.floor(f), t = f - i;
    const i0 = Math.max(0, i - 1), i1 = i, i2 = i + 1, i3 = Math.min(n - 1, i + 2);
    const cr = (a, b, c, d) => {
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    };
    const dcr = (a, b, c, d) => {
      const t2 = t * t;
      return 0.5 * ((-a + c) + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (-a + 3 * b - 3 * c + d) * t2);
    };
    const X = R.x, Y = R.y, Z = R.z;
    out.x = cr(X[i0], X[i1], X[i2], X[i3]);
    out.z = cr(Z[i0], Z[i1], Z[i2], Z[i3]);
    out.y = Y[i1] + (Y[i2] - Y[i1]) * t;     // l'altitude reste linéaire (déjà lissée par Bike3D)
    let tx = dcr(X[i0], X[i1], X[i2], X[i3]), tz = dcr(Z[i0], Z[i1], Z[i2], Z[i3]);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    out.tx = tx; out.tz = tz;
    out.rx = -tz; out.rz = tx;
    out.grade = R.grade[i1] + (R.grade[i2] - R.grade[i1]) * t;
    out.ty = out.grade / Math.sqrt(1 + out.grade * out.grade);
    out.curv = R.curv[i1] + (R.curv[i2] - R.curv[i1]) * t;
    out.i = i; out.t = t;
    return out;
  }
}

function roadMaterial(world, uniforms) {
  const { engine, tex } = world, u = world.atmo.u;
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.defines = Object.assign(m.defines || {}, matDefines(engine.Q.level), ANIME ? paveDefines(engine.Q.paint) : null);
  const lite = engine.Q.lite > 0, contact = world.contact;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uRA: { value: tex.road.A }, uRB: { value: tex.road.B }, uGA: { value: tex.ground.A }, uGB: { value: tex.ground.B },
      uSunDirG: u.uLightDir, uWet: u.uWet, uSnow: u.uSnow, uTimeR: u.uTime, uRainR: u.uRain,
    }, uniforms, lite ? { uNz: { value: noiseTexture() } } : null, contact ? contact.u : null);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + ROAD_VERT_PARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + ROAD_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (lite ? ROAD_SHADE_LITE + (contact ? contact.glsl.wheels : '') : ROAD_SHADE))
      .replace('#include <map_fragment>', '#include <map_fragment>\nroadShade();' + (contact ? '\nrAlb *= roueSol(vRP);' : '') + '\ndiffuseColor.rgb = rAlb;' + (lite ? ANIME ? animeSolid('rAlb', 'rNorm', ANIME_WET, ANIME_PAVE) : solidLit('rAlb', 'rNorm', 'rRough', 'rMetal', 'rAO', 'rSun') : ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = rMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(rNorm, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= rSun; reflectedLight.directSpecular *= rSun;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= rAO; reflectedLight.indirectSpecular *= rAO * rAO;');
  };
  m.customProgramCacheKey = () => (lite ? 'road-lite' : 'road-v2');
  engine.prepare(m, { air: true, flat: true });
  return m;
}

/** Profil en travers de la chaussée, demi-largeur h : [décalage (m), hauteur (m) par rapport à son bord], de gauche à droite ; bombée au
 *  centre, accotements qui descendent. */
export function roadProfile(h) {
  const cr = Math.min(0.06, 0.02 * h);
  return [
    [-(h + 1.2), -0.15], [-(h + 0.45), -0.05], [-h, 0], [-h * 0.55, cr * 0.7], [0, cr],
    [h * 0.55, cr * 0.7], [h, 0], [h + 0.45, -0.05], [h + 1.2, -0.15],
  ];
}

/** Hauteur de la chaussée (m, par rapport à son bord) à lat mètres de l'axe : ce qui roule dessus se pose là. */
export function roadRise(lat, h) {
  const P = roadProfile(h);
  if (lat <= P[0][0]) return P[0][1];
  for (let k = 1; k < P.length; k++) if (lat <= P[k][0]) { const [a, y0] = P[k - 1], [b, y1] = P[k]; return y0 + (y1 - y0) * (lat - a) / (b - a); }
  return P[P.length - 1][1];
}

/**
 * Carrefours : là où le parcours croise, rejoint ou quitte une route qu'il emprunte ailleurs (route.ties), les chaussées n'en font qu'une.
 * Le premier passage a la priorité : il reste entier ; les suivants s'arrêtent à son bord et s'y raccordent en hauteur.
 */
export class Junctions {
  /** halfAt(i) : demi-largeur de la chaussée à l'échantillon i. */
  constructor(route, halfAt) { this.r = route; this.halfAt = halfAt; this._p = {}; }

  /** Un autre passage est-il lié à l'échantillon i ? */
  at(i) { const t = this.r.ties; return !!t && t.has(i); }

  /** Point le plus proche de (x, z) sur la chaussée dessinée du passage qui longe l'échantillon c : { d, y, h }, d infini s'il n'y en a pas. */
  _near(c, x, z) {
    const { x: X, y: Y, z: Z, n, dup } = this.r, o = this._p; o.d = Infinity;
    for (let j = Math.max(0, c - 4), e = Math.min(n - 1, c + 4); j < e; j++) {
      const bx = X[j + 1] - X[j], bz = Z[j + 1] - Z[j], t = clamp(((x - X[j]) * bx + (z - Z[j]) * bz) / (bx * bx + bz * bz || 1e-9), 0, 1), d = Math.hypot(X[j] + bx * t - x, Z[j] + bz * t - z);
      const m = t > 0.5 ? j + 1 : j;
      if (d < o.d && !dup[m]) { o.d = d; o.y = Y[j] + (Y[j + 1] - Y[j]) * t; o.h = this.halfAt(m); }
    }
    return o;
  }

  /**
   * En (x, z), sur le passage de l'échantillon i, dont la chaussée est à y + rise (y : l'axe) :
   * rise corrigé pour rejoindre les passages prioritaires ; over, under : mètres à l'intérieur de la chaussée d'un passage prioritaire,
   * d'un passage qui cède (négatif : en dehors).
   */
  sample(i, x, z, y, rise, out = {}) {
    out.rise = rise; out.over = out.under = -9;
    const list = this.r.ties && this.r.ties.get(i);
    if (!list) return out;
    for (let k = list.length - 1; k >= 0; k--) {        // le premier passage a le dernier mot
      const p = this._near(list[k], x, z), into = Math.max(-9, p.h - p.d);
      if (p.d === Infinity) continue;
      if (list[k] > i) { out.under = Math.max(out.under, into); continue; }
      out.over = Math.max(out.over, into);
      const w = 1 - clamp((-into - 0.3) / 3.7, 0, 1);
      if (w > 0) out.rise += (p.y - y + Math.max(0, roadRise(p.d, p.h)) + Math.min(0, rise) - out.rise) * w * w * (3 - 2 * w);
    }
    return out;
  }
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Construit la chaussée : un maillage par tronçon de 200 m (les tronçons hors de vue ne sont pas dessinés). */
export function buildRoad(world) {
  const { engine, landscape: L, route, path } = world;
  const group = new THREE.Group();
  group.name = 'route';
  const decals = decalUniforms(world);
  const mat = roadMaterial(world, decals.uniforms);
  const step = 1.0;
  const CH = 200;
  const half0 = L.roadHalf;
  const sp = route.spacing;
  const q = {};
  // largeur et revêtement à chaque échantillon de Bike3D (bridge.onLandscape les a posés : L.surf, L.surfHalf)
  const halfAt = (i) => (L.bridgeMask[i] || !L.surfHalf ? half0 : L.surfHalf[i]);
  const surfAt = (i) => (L.surf ? L.surf[i] : 0);
  // axe continu dans les virages serrés (rayon < 180 m sur les 60 m qui viennent ou qui précèdent)
  const n = route.n;
  const cont = new Uint8Array(n);
  const reach = Math.ceil(60 / sp);
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(n - 1, i + reach); k++) c = Math.max(c, Math.abs(route.curv[k]));
    cont[i] = c > 1 / 180 ? 1 : 0;
  }
  const J = world.junctions, jn = {};
  const last = (route.n - 1) * sp;      // jusqu'au bout du prolongement : après l'arrivée, les coureurs roulent encore puis s'arrêtent dessus
  const NP = 9, far = [];      // paliers légers : tronçons lointains, aux sections plus espacées
  for (let s0 = 0; s0 < last; s0 += CH) {
    const s1 = Math.min(last, s0 + CH);
    const rows = Math.ceil((s1 - s0) / step) + 1;
    const pos = [], nor = [], uv = [], road = [], join = [], idx = [], v0 = Math.floor(s0 / WRAP) * WRAP;   // abscisse repliée : précise en fin de long parcours
    const rowsOK = new Uint8Array(rows);
    let ox = 0, oz = 0, oy = 0, first = true, vcount = 0, prevOK = false;
    for (let r = 0; r < rows; r++) {
      const s = Math.min(s1, s0 + r * step);
      path.sample(s, q);
      const i = Math.min(n - 1, Math.round(s / sp));
      const dup = route.dup[i];
      if (first) { ox = q.x; oy = q.y; oz = q.z; first = false; }
      const h = halfAt(i), P = roadProfile(h);
      const base = vcount, meet = J && J.at(i);
      for (let k = 0; k < NP; k++) {
        const [lat, dy] = P[k], x = q.x + q.rx * lat, z = q.z + q.rz * lat;
        if (meet) J.sample(i, x, z, q.y, dy, jn);
        pos.push(x - ox, q.y + 0.04 + (meet ? jn.rise : dy) - oy, z - oz);
        join.push(meet ? jn.over : -9, meet ? jn.under : -9);
        nor.push(0, 1, 0);
        uv.push(lat, s - v0);
        road.push(surfAt(i), h, cont[i], s / CELL);
        vcount++;
      }
      const ok = !dup && !(route.piste && s > route.piste.s0);      // la piste d'un vélodrome a son propre maillage (js/anneau.js)
      if (r > 0 && ok && prevOK) {
        rowsOK[r] = 1;
        for (let k = 0; k < NP - 1; k++) {
          const a = base - NP + k, b = a + 1, c = base + k, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      prevOK = ok;
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 4));
    g.setAttribute('aJoin', new THREE.Float32BufferAttribute(join, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    if (engine.Q.lite) mesh.renderOrder = 40;   // après ce qui roule dessus, avant le terrain (js/terrain.js)
    mesh.position.set(ox, oy, oz);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    if (engine.Q.lite) {
      const lod = (n) => {
        const out = [];
        for (let r = 0; r < rows - 1; r += n) {
          const e = Math.min(rows - 1, r + n);
          let ok = 1; for (let k = r + 1; k <= e; k++) ok &= rowsOK[k];
          // section interrompue (route parcourue deux fois) : les mailles fines
          for (let r0 = r; r0 < e; r0 += ok ? n : 1) if (ok || rowsOK[r0 + 1]) for (const k of n > 6 ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7]) {
            const w = n > 6 ? 2 : 1, a = r0 * NP + k, c = (ok ? e : r0 + 1) * NP + k; out.push(a, a + w, c, a + w, c + w, c);
          }
        }
        return new (vcount > 65535 ? THREE.Uint32BufferAttribute : THREE.Uint16BufferAttribute)(out, 1);
      };
      far.push({ g, c: g.boundingSphere.center.clone().add(mesh.position), r: g.boundingSphere.radius, i: [g.index, lod(4), lod(12)], at: 0 });
    }
  }
  engine.scene.add(group);
  /** Choix de la finesse des tronçons d'après leur distance (rien à faire hors des paliers légers). */
  const update = (p) => { for (const f of far) { const d = f.c.distanceTo(p) - f.r, k = d < 90 ? 0 : d < 420 ? 1 : 2; if (k !== f.at) { f.at = k; f.g.setIndex(f.i[k]); } } };
  return { group, material: mat, decals: decals.count, update, dispose() { for (const u of Object.values(decals.uniforms)) if (u.value && u.value.isTexture) u.value.dispose(); } };
}
