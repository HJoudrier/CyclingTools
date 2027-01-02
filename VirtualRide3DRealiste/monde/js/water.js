/* Virtual Ride 3D Réaliste — eau : les lacs, les mares et les rivières du paysage de Bike3D, dans la passe transparente (l'eau relit
   l'image opaque et sa profondeur). La surface porte un clapot de vagues de Gerstner recalculé à chaque image selon le vent
   (js/water-waves.js), un courant guidé par une carte de flux qui contourne rochers et piles de pont, l'écume des rives, des rapides et
   des vagues de rivage. On voit le fond réfracté, assombri et coloré par l'épaisseur d'eau réelle, avec ses caustiques ; elle reflète
   le paysage (rayons dans l'image) et, à défaut, le ciel. La pluie y fait des ronds ; en hiver elle gèle. Les berges sont mouillées.
   Qualité moyenne : 24 ondes, pas de reflet du paysage ni de caustiques, pas de rive mouillée. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { ANIME_WATER } from './anime.js';
import { NOISE } from './glsl.js';
import { DEPTH_READ } from './gbuffer.js';
import { SAMPLE, GROUND } from './textures.js';
import { SSR_TRACE_GLSL } from './post/sl-trace.js';
import { rng, clapotWaves, clapotSlope, longWaves, planRiver, riverPoint, bakeFlux, fetchSea, FLUX } from './water-waves.js';
import { CLAPOT_L, ECUME_FRAG, clapotFrag, EAU_VERT_PARS, EAU_VERT, eauPars, EAU_NORMAL, EAU_REFLET, EAU_FINAL, EAU_FOND, RIVE_VERT, RIVE_FRAG } from './water-shader.js';
import { tier } from './quality.js';
import { LakeMirror } from './mirror.js';

const LEVELS = [
  { waves: 24, tile: 256, ssr: 0, detail: false, ring: 6, shore: false, rocks: 0.6 },
  { waves: 40, tile: 256, ssr: 24, detail: true, ring: 3.5, shore: true, rocks: 1 },
  { waves: 56, tile: 512, ssr: 40, detail: true, ring: 2.5, shore: true, rocks: 1, mirror: true },
];
const LIGHT = [
  { waves: 16, tile: 128, ssr: 0, detail: false, ring: 9, shore: false, rocks: 0.35, every: 2, flux: 2048 },
  { waves: 24, tile: 256, ssr: 0, detail: false, ring: 6, shore: false, rocks: 0.6 },
];
// style animé, Haute et Ultra : l'eau n'a que deux tons, plus d'ondes n'y changeraient rien ; des liserés d'écume dessinés longent les rives
const PAINTED = [{ ring: 4, rocks: 0.8 }, { ring: 3.5, rocks: 1 }].map((o) => Object.assign({}, LIGHT[1], o, { foam: true }));
/** Réglages de l'eau. Ses reflets lisent la pyramide de profondeur de l'éclairage en espace écran : sans lui, pas de reflets ; les rives, le détail et le miroir des lacs
 *  n'existent que dans le moteur complet. */
function waterLevel(Q) {
  const cfg = tier(Q, LEVELS, LIGHT, PAINTED, { eau: ['waves', 'tile', 'ring', 'rocks', ...(Q.lite ? [] : ['ssr', 'detail', 'shore', 'mirror'])] }), own = Q.own || {};
  return cfg.ssr && own.ecran !== undefined && own.ecran < 2 ? Object.assign({}, cfg, { ssr: 0 }) : cfg;
}
const VISIBLE = 2500;      // m : au-delà, le clapot n'est plus recalculé

function waterMaterial(engine, u, cfg) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, ior: 1.333, depthWrite: false });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + EAU_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + EAU_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (cfg.ssr ? SSR_TRACE_GLSL : '') + eauPars(cfg.ssr, cfg.detail, cfg.mirror) + (cfg.foam ? '#define EAU_TRAITS\n' : ''))
      .replace('#include <normal_fragment_maps>', EAU_NORMAL + (ANIME ? ANIME_WATER : ''))
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + EAU_REFLET)
      .replace('#include <opaque_fragment>', EAU_FINAL + '#include <opaque_fragment>\n' + EAU_FOND);
  };
  m.customProgramCacheKey = () => 'eau-v3|' + cfg.ssr + cfg.detail + !!cfg.foam + !!cfg.mirror;
  engine.prepare(m, { transparent: true });
  return m;
}

/** Rochers du lit des rivières : roche des textures du sol, sombre et luisante à la ligne d'eau, mousse au sommet des plus gros. */
function rockMaterial(engine, tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tRocA = { value: tex.ground.A }; shader.uniforms.tRocB = { value: tex.ground.B };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEauY; varying vec3 vRoc, vRocN; varying float vSec;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvRocN = normalize(mat3(instanceMatrix) * objectNormal);')
      .replace('#include <project_vertex>', 'vRoc = (instanceMatrix * vec4(transformed, 1.0)).xyz; vSec = vRoc.y - aEauY;\n#include <project_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2DArray tRocA, tRocB; varying vec3 vRoc, vRocN; varying float vSec; vec4 rocB;\n' + SAMPLE + NOISE)
      .replace('#include <map_fragment>', `
        vec3 rw = pow(abs(normalize(vRocN)), vec3(4.0)); rw /= rw.x + rw.y + rw.z;
        vec4 ra = texA(tRocA, vRoc.zy / 2.6, ${GROUND.ROCK}.0) * rw.x + texA(tRocA, vRoc.xz / 2.6, ${GROUND.ROCK}.0) * rw.y + texA(tRocA, vRoc.xy / 2.6, ${GROUND.ROCK}.0) * rw.z;
        rocB = texB(tRocB, vRoc.zy / 2.6, ${GROUND.ROCK}.0) * rw.x + texB(tRocB, vRoc.xz / 2.6, ${GROUND.ROCK}.0) * rw.y + texB(tRocB, vRoc.xy / 2.6, ${GROUND.ROCK}.0) * rw.z;
        float gris = dot(ra.rgb, vec3(0.3, 0.6, 0.1));
        diffuseColor.rgb = mix(vec3(gris), ra.rgb, 0.45) * vec3(0.62, 0.62, 0.60) * (0.75 + 0.5 * vnoise(vRoc.xz * 2.1));
        float mousse = smoothstep(0.25, 0.5, vSec) * smoothstep(0.55, 0.9, normalize(vRocN).y) * smoothstep(0.45, 0.7, vfbm(vRoc.xz * 3.0, 3));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.075, 0.018), 0.8 * mousse);
        float eauR = 1.0 - smoothstep(0.03, 0.22, vSec + 0.08 * vnoise(vRoc.xz * 5.0));
        diffuseColor.rgb *= mix(1.0, 0.42, eauR);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(rocB.z, 0.5, 1.0), 0.22, eauR);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + 0.55 * (viewMatrix * vec4(rocB.x, 0.0, rocB.y, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'rocher-eau-v1';
  return engine.prepare(m);
}

/** Un galet anguleux : sphère de 4 subdivisions cabossée et aplanie par quelques plans de coupe. */
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, rnd = rng(seed), v = new THREE.Vector3(), cuts = [];
  for (let k = 0; k < 7; k++) cuts.push({ n: new THREE.Vector3(rnd() - 0.5, rnd() * 0.7 - 0.2, rnd() - 0.5).normalize(), d: 0.62 + 0.3 * rnd() });
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1 + 0.10 * Math.sin(v.x * 3.1 + ph[0]) * Math.sin(v.z * 2.7 + ph[1]) + 0.05 * Math.sin(v.y * 6.3 + ph[2] + v.x * 4);
    for (const c of cuts) { const t = v.dot(c.n) * r; if (t > c.d) r *= (c.d + (t - c.d) * 0.22) / t; }
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  // sommets partagés (la géométrie de three.js les répète) : normales lissées par direction
  const key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 1e4)).join();
  g.computeVertexNormals();
  const n = g.attributes.normal, sum = new Map();
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) || new THREE.Vector3(); s.x += n.getX(i); s.y += n.getY(i); s.z += n.getZ(i); sum.set(k, s); }
  for (let i = 0; i < p.count; i++) { v.copy(sum.get(key(i))).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  g.deleteAttribute('uv');
  return g;
}

/** Accumulateur de sommets d'une nappe d'eau. */
class Nappe {
  constructor() { this.p = []; this.e = []; this.f = []; this.t = []; this.i = []; }
  v(x, y, z, bord, prof, nature, teinte, fu, fv, u, s, tx, tz) { this.p.push(x, y, z); this.e.push(bord, prof, nature, teinte); this.f.push(fu, fv, u, s); this.t.push(tx, tz); return this.p.length / 3 - 1; }
  mesh(mat, name) {
    const g = new THREE.BufferGeometry(), n = new Float32Array(this.p.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('aEau', new THREE.Float32BufferAttribute(this.e, 4));
    g.setAttribute('aFlu', new THREE.Float32BufferAttribute(this.f, 4));
    g.setAttribute('aTan', new THREE.Float32BufferAttribute(this.t, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name; m.receiveShadow = true; m.renderOrder = 2;
    return m;
  }
}

export class Water {
  constructor(world) {
    this.world = world;
    const W = world, L = world.landscape, E = this.engine = world.engine, cfg = this.cfg = waterLevel(E.Q);
    this.group = new THREE.Group(); this.group.name = 'eau';
    this.bodies = [];           // { x, z, r } : pour savoir si l'eau est assez proche
    this.sources = [];          // points de rivière qui bruissent (sons) : { x, y, z, force }
    this.time = 0;
    const lakes = (L.lakes || []).filter((l) => l.kind !== 'pond'), ponds = (L.lakes || []).filter((l) => l.kind === 'pond'), rivers = L.rivers || [];
    if (!lakes.length && !ponds.length && !rivers.length) { this.empty = true; return; }
    const v4 = () => new THREE.Vector4();
    this.u = {
      tClapot: { value: null }, tFlux: { value: null }, tEcume: { value: null }, uVentE: { value: new THREE.Vector2(1, 0) },
      uTempsE: { value: 0 }, uPente: { value: 0.12 }, uGelE: { value: 0 }, uMoutons: { value: 0 }, uPluieE: { value: 0 }, uCaustique: { value: 0 },
      uRessac: { value: 0.02 }, uLong: { value: [v4(), v4(), v4()] },
    };
    this._buildClapot(cfg);
    if (cfg.mirror && lakes.length) {
      const small = () => [W.grass && W.grass.group, W.veg && W.veg.scatter && W.veg.scatter.group];
      E.mirror = this.mirror = new LakeMirror(E, lakes, small);
      Object.assign(this.u, this.mirror.uniforms);
    }
    this.material = waterMaterial(E, this.u, this.mirror ? cfg : Object.assign({}, cfg, { mirror: false }));
    for (const lk of lakes) this.group.add(this._lake(lk, L, 0));
    if (ponds.length) { const N = new Nappe(); for (const lk of ponds) this._disc(N, lk, L, 1); this.group.add(N.mesh(this.material, 'mares')); }
    if (rivers.length) this._rivers(rivers, L);
    if (cfg.shore) this._shore(lakes.concat(ponds), rivers, L);
    E.addTransparent(this.group);
    E.frameHooks.push((ctx) => this._render(ctx));
  }

  /* ---------------------------------------------------------------- clapot */

  _buildClapot(cfg) {
    const E = this.engine, r = E.renderer, rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    this.rtEcume = E.target(512, 512, Object.assign({ type: THREE.UnsignedByteType }, rep));
    const bake = E.pass(ECUME_FRAG, {});
    E.draw(bake, this.rtEcume); r.setRenderTarget(null); bake.dispose();
    this.u.tEcume.value = this.rtEcume.texture;
    this.rtClapot = E.target(cfg.tile, cfg.tile, Object.assign({ anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()) }, rep));
    this.waves = clapotWaves(cfg.waves, CLAPOT_L, 256, 7321);
    this.ondes = this.waves.map((o) => new THREE.Vector4(o.kx, o.kz, o.a, o.p));
    this.clapotMat = E.pass(clapotFrag(cfg.waves), { uOnde: { value: this.ondes }, uPente: this.u.uPente, tEcume: this.u.tEcume });
    this.u.tClapot.value = this.rtClapot.texture;
  }

  _render() {
    if (this._drawn && (this.near === false || (this.cfg.every && this.engine.frame % this.cfg.every === 0))) return;
    const t = this.time;
    for (let i = 0; i < this.waves.length; i++) { const o = this.waves[i]; this.ondes[i].w = (o.p - o.w * t) % (Math.PI * 2); }
    this.engine.draw(this.clapotMat, this.rtClapot);
    this._drawn = true;
  }

  /* ---------------------------------------------------------------- lacs et mares */

  _lake(lk, L, nature) { const N = new Nappe(); this._disc(N, lk, L, nature); return N.mesh(this.material, 'lac'); }

  // disque au contour du rivage, anneaux serrés près du bord ; il dépasse un peu sous la berge
  _disc(N, lk, L, nature) {
    const step = nature ? 3 : this.cfg.ring, M = Math.max(20, Math.min(320, Math.round(lk.r * 6.6 / step)));
    const teinte = nature ? 0 : (Math.abs(Math.sin(lk.nx * 12.9898 + lk.nz * 78.233)) * 43758.5453) % 1;
    const f = [1.12, 1.06, 1.0];
    for (let d = step * 0.7, r = 1; ; d *= 1.18) { r -= d / lk.r; if (r < 0.12) break; f.push(r); }
    const c = N.v(lk.x, lk.level, lk.z, lk.r, lk.depth + 0.3, nature, teinte, 0, 0, 0, 0, 1, 0), base = c + 1;
    for (let k = 0; k < M; k++) {
      const a = k / M * Math.PI * 2, R = L.lakeRadius(lk, a), ca = Math.cos(a), sa = Math.sin(a);
      for (const q of f) {
        const prof = q <= 1 ? 0.3 + lk.depth * (1 - q * q) : 0.3 - 0.65 * (q - 1) / 0.12;
        N.v(lk.x + ca * R * q, lk.level, lk.z + sa * R * q, R * (1.055 - q), prof, nature, teinte, 0, 0, 0, 0, 1, 0);
      }
    }
    const F = f.length;
    for (let k = 0; k < M; k++) {
      const a = base + k * F, b = base + ((k + 1) % M) * F;
      N.i.push(c, b + F - 1, a + F - 1);
      for (let q = 0; q < F - 1; q++) N.i.push(a + q + 1, b + q + 1, a + q, b + q + 1, b + q, a + q);
    }
    this.bodies.push({ x: lk.x, z: lk.z, r: lk.r * 1.3, lake: !nature });
  }

  /* ---------------------------------------------------------------- rivières */

  _rivers(rivers, L) {
    const W = this.world, path = W.path, sp = W.route.spacing, piers = [], q = {};
    for (const [a, b] of L.bridges || []) { path.sample((a + b) / 2 * sp, q); piers.push({ x: q.x, z: q.z, r: Math.min(1.5, L.roadHalf * 0.5) }); }
    const plans = this.plans = rivers.map((rv, r) => planRiver(rv, (W.seed ^ (0x31a7 + r * 977)) >>> 0, piers));
    const F = bakeFlux(rivers, plans, this.cfg.flux);
    const tex = this.flux = new THREE.DataTexture(F.data, F.w, F.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    this.u.tFlux.value = tex;
    const inst = [];
    rivers.forEach((rv, r) => {
      const P = plans[r], n = rv.x.length, band = F.bands[r];
      // deux nappes au plus proche d'un kilomètre : l'élimination hors champ joue
      for (let i0 = 0; i0 < n - 1; i0 += 40) {
        const N = new Nappe(), i1 = Math.min(n - 1, i0 + 40);
        let prev = null;
        for (let i = i0; i <= i1; i++) {
          const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1);
          let tx = rv.x[ib] - rv.x[ia], tz = rv.z[ib] - rv.z[ia];
          const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          const half = rv.rw[i], row = [];
          for (const f of [-1, -0.8, -0.45, 0, 0.45, 0.8, 1]) {
            const u = f * (half + 1.7), g = u / half;     // le ruban dépasse sous la berge
            const prof = Math.abs(g) <= 1 ? 0.35 + 1.8 * (1 - g * g) : 0.35 - 0.4 * (Math.abs(u) - half);
            const fv = (band.row0 + (Math.max(-1, Math.min(1, g)) * 0.5 + 0.5) * FLUX.ROWS) / F.h;
            row.push(N.v(rv.x[i] - tz * u, rv.wl[i], rv.z[i] + tx * u, half + 1.0 - Math.abs(u), prof, 2, 0, (P.along[i] / band.dx + 0.5) / F.w, fv, u, P.along[i], tx, tz));
          }
          if (prev) for (let k = 0; k < 6; k++) N.i.push(prev[k], prev[k + 1], row[k], prev[k + 1], row[k + 1], row[k]);
          prev = row;
          if (i % 3 === 0) this.sources.push({ x: rv.x[i], y: rv.wl[i], z: rv.z[i], force: 0.25 + 0.75 * P.rapid[i], v: P.speed[i] });
          if (i % 6 === 0) this.bodies.push({ x: rv.x[i], z: rv.z[i], r: 90 });
        }
        this.group.add(N.mesh(this.material, 'rivière'));
      }
      P.rocks.forEach((o, k) => { if (!o.pier && (k * 7919 % 100) / 100 < this.cfg.rocks) inst.push(Object.assign({ rv, P }, o)); });
    });
    this._rocks(inst);
  }

  // rochers du lit : par paquets de 500 m, dans la passe opaque
  _rocks(list) {
    if (!list.length) return;
    this.rocks = new THREE.Group(); this.rocks.name = 'rochers des rivières';
    const mat = rockMaterial(this.engine, this.world.tex), geos = [rockGeometry(11), rockGeometry(23)];
    const packs = new Map();
    for (const o of list) { const k = Math.floor(o.s / 500) + '|' + (o.k < 0.5 ? 0 : 1) + '|' + o.P.len; if (!packs.has(k)) packs.set(k, []); packs.get(k).push(o); }
    const m = new THREE.Matrix4(), p = {}, Y = new THREE.Vector3(0, 1, 0), qt = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [k, L] of packs) {
      const g = geos[+k.split('|')[1]].clone(), mesh = new THREE.InstancedMesh(g, mat, L.length), niv = new Float32Array(L.length);
      L.forEach((o, i) => {
        riverPoint(o.rv, o.P, o.s, o.u, p);
        niv[i] = p.y;
        m.compose(pos.set(p.x, p.y - 0.28 * o.r, p.z), qt.setFromAxisAngle(Y, o.rot), s.set(o.r * 1.15, o.r * o.sy * 1.1, o.r));
        mesh.setMatrixAt(i, m);
      });
      g.setAttribute('aEauY', new THREE.InstancedBufferAttribute(niv, 1));
      mesh.receiveShadow = true; mesh.castShadow = false;
      mesh.computeBoundingSphere();
      this.rocks.add(mesh);
    }
    this.engine.scene.add(this.rocks);
  }

  /* ---------------------------------------------------------------- berges mouillées */

  _shore(lakes, rivers, L) {
    const p = [], niv = [], idx = [];
    const strip = (rows) => { for (let k = 1; k < rows.length; k++) idx.push(rows[k - 1], rows[k], rows[k - 1] + 1, rows[k], rows[k] + 1, rows[k - 1] + 1); };
    const v = (x, y, z, n) => { p.push(x, y, z); niv.push(n); return p.length / 3 - 1; };
    for (const lk of lakes) {
      const M = lk.kind === 'pond' ? 24 : 64, rows = [];
      for (let k = 0; k <= M; k++) {
        const a = k / M * Math.PI * 2, R = L.lakeRadius(lk, a), y = lk.level + 0.38;
        rows.push(v(lk.x + Math.cos(a) * R * 0.98, y, lk.z + Math.sin(a) * R * 0.98, lk.level)); v(lk.x + Math.cos(a) * R * 1.18, y, lk.z + Math.sin(a) * R * 1.18, lk.level);
      }
      strip(rows);
    }
    for (const rv of rivers) for (const side of [-1, 1]) {
      const rows = [], n = rv.x.length;
      for (let i = 0; i < n; i++) {
        const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1);
        let tx = rv.x[ib] - rv.x[ia], tz = rv.z[ib] - rv.z[ia]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const u0 = side * (rv.rw[i] - 0.2), u1 = side * (rv.rw[i] + 2.6), y = rv.wl[i] + 0.38;
        rows.push(v(rv.x[i] - tz * u0, y, rv.z[i] + tx * u0, rv.wl[i])); v(rv.x[i] - tz * u1, y, rv.z[i] + tx * u1, rv.wl[i]);
      }
      strip(rows);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aNiveau', new THREE.Float32BufferAttribute(niv, 1)); g.setIndex(idx);
    const S = this.engine.shared, uniforms = { uRessac: this.u.uRessac };
    for (const k of ['tLinZ', 'uProj', 'uInvProj', 'uView', 'uCamWorld', 'uViewProj', 'uPrevViewProj', 'uCamPos', 'uRes', 'uJitter', 'uFrame', 'uTimeE']) uniforms[k] = S[k];
    const m = new THREE.ShaderMaterial({
      uniforms, vertexShader: RIVE_VERT, fragmentShader: NOISE + DEPTH_READ + RIVE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    });
    this.shore = new THREE.Mesh(g, m); this.shore.name = 'rive mouillée'; this.shore.frustumCulled = false; this.shore.renderOrder = 1;
    this.group.add(this.shore);
  }

  /* ---------------------------------------------------------------- */

  /** Force du vent et ses conséquences sur l'eau (sans allocation : appelé à chaque image). */
  _wind(dt) {
    const A = this.world.atmo, W = this.world.weather, u = this.u;
    const U = A.wind.length(), k = 1 - Math.exp(-dt / 6);
    this.U = this.U === undefined ? U : this.U + (U - this.U) * k;
    if (U > 0.2) { const v = u.uVentE.value; v.set(v.x + (A.wind.x / U - v.x) * k, v.y + (A.wind.y / U - v.y) * k).normalize(); }
    const T = W && W.env ? Number(W.env.T) : NaN;
    const gel = this.world.snowBase > 0 || T < -6 ? 1 : 0;
    u.uGelE.value += (gel - u.uGelE.value) * (this._drawn ? 1 - Math.exp(-dt / 30) : 1);
    const calme = 1 - 0.85 * u.uGelE.value;
    u.uPente.value = clapotSlope(this.U) * calme;
    u.uMoutons.value = Math.max(0, Math.min(1, (this.U - 7.5) / 6)) * calme;
    u.uPluieE.value = A.u.uRain.value;
    if (this.mirror) { this.mirror.wind = this.U + 5 * A.u.uRain.value; this.mirror.ice = u.uGelE.value; }
    u.uRessac.value = 0.35 * fetchSea(this.U, 200).Hs * calme;
    u.uCaustique.value = Math.min(1, A.lightIntensity / 7) * Math.max(0, Math.min(1, A.lightDir.y * 2.2)) * 0.8;
    const L = this.long && Math.abs(this.long.U - this.U) < 0.3 && this.long.d.dot(u.uVentE.value) > 0.995 ? this.long : (this.long = { U: this.U, d: u.uVentE.value.clone(), w: longWaves(this.U, u.uVentE.value.x, u.uVentE.value.y) });
    for (let i = 0; i < 3; i++) { const o = L.w[i]; u.uLong.value[i].set(o.dx * o.k, o.dz * o.k, o.a, (-o.w * this.time) % (Math.PI * 2)); }
  }

  update(dt, camera) {
    if (this.empty) return;
    this.time += dt;
    this.u.uTempsE.value = this.time % 3600;
    this._wind(dt);
    let near = false;
    const c = camera.position;
    for (const b of this.bodies) if (Math.hypot(b.x - c.x, b.z - c.z) < VISIBLE + b.r) { near = true; break; }
    this.near = near;
    this.group.visible = near;
  }

  dispose() {
    if (this.empty) return;
    if (this.mirror) { this.engine.mirror = null; this.mirror.dispose(); }
    this.rtClapot.dispose(); this.rtEcume.dispose(); this.clapotMat.dispose(); this.material.dispose();
    if (this.flux) this.flux.dispose();
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    if (this.rocks) this.rocks.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}
