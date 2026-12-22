/* Virtual Ride 3D Réaliste — illumination globale en temps réel, par sondes d'irradiance (type DDGI) autour de la caméra.
   Un champ de hauteur (js/heightfield.js : relief, maisons, couvert des arbres, couleurs du sol) sert de monde simplifié. À chaque image :
     1. une tranche des cases de ce champ est éclairée (cache de radiance de surface) : soleil avec son ombre portée, lumières locales
        proches (js/lights.js), et lumière indirecte lue dans les sondes, ce qui ajoute un rebond à chaque passage ;
     2. une cascade de sondes lance ses rayons dans ce champ : ciel (la carte d'environnement, donc le même ciel que partout : nuages,
        pluie, nuit), sol, façades et feuillages déjà éclairés ; le résultat se mêle au passé de la sonde (hystérésis) ;
     3. les 4 groupes d'harmoniques sont recopiés dans l'atlas 3D que lisent tous les matériaux.
   Dans les matériaux (extension `indirect`), l'irradiance des sondes remplace celle de la carte d'environnement jusqu'à ≈ 0,9 km (rampe
   vers l'éclairage d'origine au-delà), et les reflets du ciel sont occultés là où le relief ou les arbres le cachent.
   Contre les fuites de lumière : les étages de sondes suivent le relief (aucune sous terre), une sonde qui tombe dans une maison s'en
   écarte, et la lecture est décalée le long de la normale. Un seul échantillonneur de plus par matériau. */
import * as THREE from 'three';
import { Heightfield, HF_N } from './heightfield.js';
import { GI_READ, GI_INDIRECT, GI_LIT_FRAG, giTraceFrag, GI_CASCADES, GI_LAYERS, GI_SPACING } from './gi-glsl.js';

/** Réglages par niveau de qualité : colonnes par côté, rayons par sonde, tranches du cache de surface. */
const SETTINGS = [{ n: 24, rays: 20, slices: 16 }, { n: 32, rays: 32, slices: 8 }, { n: 40, rays: 48, slices: 8 }];
/** Ordre des cascades mises à jour : la plus proche une image sur deux. */
const ORDER = [0, 1, 0, 2];
const HYST = [0.07, 0.1, 0.1];
const NIGHT_GAIN = 4;
const LEAF = new THREE.Vector3(0.055, 0.085, 0.03), LEAF_AUTUMN = new THREE.Vector3(0.16, 0.085, 0.022);   // part de lumière renvoyée ou transmise par les feuillages

export class GI {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, S = this.S = SETTINGS[E.Q.level], u = world.atmo.u;
    this.hf = new Heightfield(world);
    const N = S.n;
    // atlas des sondes
    this.atlas = new THREE.Data3DTexture(new Uint16Array(N * N * GI_CASCADES * 4 * GI_LAYERS * 4), N, N, GI_CASCADES * 4 * GI_LAYERS);
    Object.assign(this.atlas, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, needsUpdate: true });
    E.renderer.initTexture(this.atlas);
    const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    this.read = { tGi: { value: this.atlas }, uGiC: { value: V4(GI_CASCADES) }, uGiN: { value: N }, uGiOn: { value: 0 } };
    GI_SPACING.forEach((s, c) => { this.read.uGiC.value[c].set(1e9, 1e9, s, 0); });
    E.surface.add({ id: 'gi', uniforms: this.read, pars: GI_READ, indirect: GI_INDIRECT });
    // cache de radiance de surface : même disposition que le champ de hauteur
    this.rtLit = E.target(HF_N * 2, HF_N, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.litU = Object.assign({ uLightDir: u.uLightDir, uLightColor: u.uLightColor, uWet: u.uWet, uSnow: u.uSnow, uGiL: { value: V4(16) }, uGiLc: { value: V4(16) }, uGiLn: { value: 0 } }, this.hf.uniforms, this.read);
    this.lit = E.pass(GI_LIT_FRAG, this.litU);
    this.rtTrace = E.target(N * GI_LAYERS, N, { count: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.traceU = Object.assign({
      uLightDir: u.uLightDir, uLightColor: u.uLightColor, tEnv: { value: null }, tLit: { value: this.rtLit.texture }, uEnvI: { value: 1 }, uHyst: { value: 1 }, uSeed: { value: 0 },
      uCas: { value: 0 }, uWinO: { value: new THREE.Vector4() }, uLeaf: { value: LEAF.clone() },
    }, this.hf.uniforms, this.read);
    this.trace = null;
    this.win = GI_SPACING.map(() => ({ x: 1e8, z: 1e8 }));
    this.slice = 0; this.turn = 0; this.seed = 0;
    this.last = { dir: new THREE.Vector3(), I: 0, env: null, jump: 9 };
    this.cold = true;      // tout est à refaire (départ, téléportation)
    this.warm = 0;         // lumière qui a sauté : tours complets restant à faire, un par image
    this.hook = (ctx) => this.compute(ctx);
    E.frameHooks.push(this.hook);
  }

  update(dt, camera) {
    if (!this.world.terrain) return;
    this.hf.update(camera.position, this.cold ? 12 : 1.5);
    this.last.jump += dt;
  }

  /** Calcul de l'image : tranche du cache de surface, puis une cascade ; tout d'un coup au départ ou après une téléportation ; quatre tours
   *  complets, un par image, quand l'heure ou le temps a sauté. */
  compute() {
    const E = this.engine, env = E.scene.environment, A = this.world.atmo, cam = E.camera.position, L = this.last;
    if (!env || !this.world.terrain) return;
    this._traceMaterial(env);
    // lumière changée d'un coup (heure réglée) ; le passage du soleil à la lune, presque noir, se fait par l'hystérésis
    const jump = (L.dir.dot(A.lightDir) < 0.998 && A.lightIntensity > 0.1) || Math.abs(Math.log((A.lightIntensity + 0.1) / (L.I + 0.1))) > 0.4;
    if (jump) L.jump = 0;
    const w0 = this.win[0], far = Math.hypot(cam.x / GI_SPACING[0] - w0.x - this.S.n / 2, cam.z / GI_SPACING[0] - w0.z - this.S.n / 2) > this.S.n / 2;
    if (jump || far || (env !== L.env && L.jump < 4)) { if (far || E.cut) this.cold = true; else this.warm = 4; }
    L.dir.copy(A.lightDir); L.I = A.lightIntensity; L.env = env;
    const u = A.u, au = u.uAutumn ? u.uAutumn.value : 0;
    this.traceU.uLeaf.value.copy(LEAF).lerp(LEAF_AUTUMN, au * 0.6);
    // la nuit, œil accoutumé à l'obscurité : la lumière du ciel nocturne est renforcée, assez pour lire la route et les silhouettes
    this.traceU.uEnvI.value = A.envIntensity * (1 + NIGHT_GAIN * A.night);
    this.litU.uGiLn.value = this.world.lights ? this.world.lights.nearest(cam, this.litU.uGiL.value, this.litU.uGiLc.value) : 0;
    if (this.cold) {
      this.hf.update(cam, 1e9);
      for (const w of this.win) w.x = w.z = 1e8;
      for (let it = 0; it < 4; it++) {
        this._round(it);
        this.read.uGiOn.value = 1;
      }
      this.cold = false; this.warm = 0;
      return;
    }
    if (this.warm) {
      if (this.warm === 4) for (const w of this.win) w.x = w.z = 1e8;
      this._round(4 - this.warm--);
      return;
    }
    const h = HF_N / this.S.slices;
    this._light(this.slice * h, h);
    this.slice = (this.slice + 1) % this.S.slices;
    const c = ORDER[this.turn];
    this.turn = (this.turn + 1) % ORDER.length;
    this._cascade(c, HYST[c]);
  }

  // tour complet : tout le cache de surface, puis les trois cascades ; `it` tours déjà faits
  _round(it) {
    this._light(0, HF_N);
    for (let c = 0; c < GI_CASCADES; c++) this._cascade(c, 1 / (it + 1));
  }

  _traceMaterial(env) {
    const mip = Math.round(Math.log2(env.image.height)) - 2;
    if (!this.trace || this.trace.mip !== mip) {
      if (this.trace) this.trace.dispose();
      this.trace = this.engine.pass(giTraceFrag(this.S.rays, mip), this.traceU);
      this.trace.mip = mip;
    }
    this.traceU.tEnv.value = env;
  }

  _light(y, h) {
    const rt = this.rtLit;
    rt.scissorTest = true;
    rt.scissor.set(0, y, HF_N * 2, h);
    this.engine.draw(this.lit, rt);
    this.hf.sent();
  }

  _cascade(c, hyst) {
    const E = this.engine, N = this.S.n, sp = GI_SPACING[c], cam = E.camera.position, w = this.win[c], U = this.traceU, C = this.read.uGiC.value[c];
    const ox = Math.round(cam.x / sp) - N / 2, oz = Math.round(cam.z / sp) - N / 2;
    U.uWinO.value.set(ox, oz, w.x, w.z);
    w.x = ox; w.z = oz;
    C.set((ox + N / 2) * sp, (oz + N / 2) * sp, sp, Math.round(cam.y));
    U.uCas.value = c; U.uHyst.value = hyst;
    this.seed = (this.seed + 0.61803398875) % 1;
    U.uSeed.value = this.seed;
    E.draw(this.trace, this.rtTrace);
    // recopie des 4 groupes × 4 étages dans l'atlas (la cible du lancer est encore attachée en lecture)
    const gl = E.gl, r = E.renderer;
    r.state.activeTexture(gl.TEXTURE0);
    r.state.bindTexture(gl.TEXTURE_3D, r.properties.get(this.atlas).__webglTexture);
    for (let g = 0; g < 4; g++) {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + g);
      for (let k = 0; k < GI_LAYERS; k++) gl.copyTexSubImage3D(gl.TEXTURE_3D, 0, 0, 0, (c * 4 + g) * GI_LAYERS + k, k * N, 0, N, N);
    }
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
  }

  dispose() {
    this.hf.dispose(); this.atlas.dispose(); this.rtLit.dispose(); this.rtTrace.dispose(); this.lit.dispose();
    if (this.trace) this.trace.dispose();
  }
}
