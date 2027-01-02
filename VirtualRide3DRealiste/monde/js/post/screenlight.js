/* Virtual Ride 3D Réaliste — éclairage en espace écran, entre la passe opaque et la composition. render(ctx) calcule, en demi-résolution,
   l'occlusion ambiante, la lumière indirecte et les reflets ; `composite` est la passe de composition du moteur (engine.js), qui les
   remonte en pleine résolution et les applique elle-même (sl-resolve.js).
   Entrées : ctx.shared (profondeur linéaire, normales, vitesse, couleur de base, matrices), engine.rtScene.texture (couleur opaque ;
   alpha : part de lumière directe, écrite par l'extension de surface ci-dessous).
   Enchaînement ; l'occlusion et les reflets, indépendants l'un de l'autre, avancent ensemble, une étape par passe :
     copie du G-buffer et niveau 0 de la pyramide de profondeur (sl-common) → pyramide → occlusion et lumière indirecte (sl-ao) + reflets
     (sl-ssr) → leurs accumulations → premier filtre à trous + lissage des reflets (sl-denoise) → filtres à trous suivants (occlusion).
   Qualité moyenne : occlusion seule. shared.tHiZ et shared.uHiZMax (pyramide, haute et ultra) servent aussi aux passes suivantes (eau). */
import * as THREE from 'three';
import { HALF_FRAG, HIZN_FRAG } from './sl-common.js';
import { AO_FRAG } from './sl-ao.js';
import { AO_TEMPORAL_FRAG, AO_SSR_TEMPORAL_FRAG, ATROUS_FRAG, ATROUS_SSR_FRAG } from './sl-denoise.js';
import { AO_SSR_FRAG } from './sl-ssr.js';
import { RESOLVE_GLSL } from './sl-resolve.js';
import { blueNoiseTexture } from './sl-noise.js';

/** full : tout l'éclairage en espace écran (0 : occlusion, et ombre de contact courte).
 *  slices, steps : tranches et pas par côté de la recherche d'horizon ; radius (m) ; atrous : passes du filtre ; ssr : pas Hi-Z ; contact : pas. */
const TABLE = [
  { full: 0, slices: 1, steps: 4, radius: 2.0, atrous: 2, maxN: 16, contact: 6 },
  { full: 1, slices: 1, steps: 7, radius: 4.0, atrous: 3, maxN: 24, ssr: 40, ssrN: 14, contact: 10 },
  { full: 1, slices: 2, steps: 9, radius: 5.0, atrous: 3, maxN: 32, ssr: 64, ssrN: 20, contact: 16 },
];
const HIZ_LEVELS = 7;
const HO = [[0, 0], [1, 1], [1, 0], [0, 1]];

/** Extension de tous les matériaux éclairés : part de lumière directe dans l'alpha, vernis visible des reflets, anticrénelage spéculaire. */
const SURFACE = {
  id: 'sl',
  pars: 'float slDirect = 1.0;',
  // reflets scintillants : la variance de la normale dans le pixel élargit le lobe (Tokuyoshi et Kaplanyan, 2019)
  normal: `vec3 slX = dFdx(normal), slY = dFdy(normal);
    float slK = min(0.32 * (dot(slX, slX) + dot(slY, slY)), 0.18), slA = roughnessFactor * roughnessFactor;
    roughnessFactor = sqrt(sqrt(slA * slA + slK));`,
  final: `vec3 slD = reflectedLight.directDiffuse + reflectedLight.directSpecular;
    #ifdef USE_CLEARCOAT
    slD += clearcoatSpecularDirect * material.clearcoat;
    // le vernis est une surface lisse par-dessus la peinture : c'est lui que les reflets en espace écran doivent suivre
    if (metalnessFactor < 0.5) roughnessFactor = mix(roughnessFactor, material.clearcoatRoughness, smoothstep(0.2, 0.8, material.clearcoat));
    #endif
    const vec3 slW = vec3(0.2126, 0.7152, 0.0722);
    slDirect = clamp(dot(slD, slW) / max(dot(outgoingLight, slW), 1e-6), 0.0, 1.0);`,
};
let patched = false;
function patchOpaque() {
  if (patched) return;
  patched = true;
  THREE.ShaderChunk.opaque_fragment += '\n#if defined( OPAQUE ) && defined( USE_CSM )\n\tgl_FragColor.a = slDirect;\n#endif\n';
}

export class ScreenLight {
  /** composite(chunk, uniformes, constantes) : fabrique la passe de composition (engine.js) avec la remontée de cet éclairage. */
  constructor(engine, composite) {
    const E = this.engine = engine, T = this.T = TABLE[E.Q.own && E.Q.own.ecran ? E.Q.own.ecran - 1 : E.Q.level], S = E.shared;
    this.on = !!E.Q.ao;
    if (!this.on) return;
    S.tHiZ = { value: null }; S.uHiZMax = { value: 0 };
    const N = THREE.NearestFilter, near = { minFilter: N, magFilter: N }, val = (v) => ({ value: v });
    const Z = { type: THREE.FloatType, format: THREE.RedFormat }, full = T.full, mrt = (n) => E.target(4, 4, Object.assign({ count: n }, near));
    // haute et ultra : la deuxième moitié des sorties est celle des reflets
    this.rtG = [0, 1].map(() => { const t = mrt(full ? 2 : 1); if (full) Object.assign(t.textures[1], Z); return t; });
    this.rtRaw = mrt(full ? 4 : 2); this.rtAcc = [0, 1].map(() => mrt(full ? 4 : 2));
    this.rtF = [0, 1, 2, 3].map((k) => mrt(full && k < 2 ? 2 : 1));
    this.i = 0;
    // uniformes communs aux passes en demi-résolution
    const C = this.common = {
      tG: val(null), tGPrev: val(null), uHO: val(new THREE.Vector2()), uHOPrev: val(new THREE.Vector2()), uHalf: val(new THREE.Vector2(2, 2)),
      uPrevCamWorld: val(new THREE.Matrix4()), uReset: val(1), tNoise: val(blueNoiseTexture()), tColor: val(E.rtScene.texture),
      uLumRef: val(0.5), uGiMax: val(20), uSunV: val(new THREE.Vector3()), tEnv: val(null), uEnvTexel: val(new THREE.Vector4(1, 1, 7, 0)),
    };
    const P = (f, u, d) => E.pass(f, Object.assign({}, C, u), { defines: d || {} });
    const raw = this.rtRaw.textures;
    this.half = P(HALF_FRAG, {}, { FULL: full });
    this.trace = P(full ? AO_SSR_FRAG : AO_FRAG, { uRadius: val(T.radius) }, { SLICES: T.slices, STEPS: T.steps, GI: full, SSR_STEPS: T.ssr || 1 });
    this.accum = P(full ? AO_SSR_TEMPORAL_FRAG : AO_TEMPORAL_FRAG, { tRaw: val(raw[0]), tRaw1: val(raw[1]), tHist: val(null), tHist1: val(null), uMaxN: val(T.maxN),
      tSRaw: val(raw[2] || null), tSRaw1: val(raw[3] || null), tSHist: val(null), tSHist1: val(null), uSMaxN: val(T.ssrN || 1) });
    this.atrous = P(ATROUS_FRAG, { tIn: val(null), tAux: val(null), uStep: val(1), uVarK: val(2.5) });
    // composition : seules les entrées qu'elle ne partage pas avec le moteur sont à elle
    this.composite = composite(RESOLVE_GLSL, Object.assign({}, C, { tAOd: val(null), tAux: val(null), tSSRd: val(null) }), { FULL: full, CONTACT: T.contact || 1 });
    this._frag = this.composite.fragmentShader;
    if (!full) return;
    this.filter1 = P(ATROUS_SSR_FRAG, { tIn: val(null), tAux: val(null), uStep: val(1), uVarK: val(2.5), tSIn: val(null), tSAux: val(null) });
    this.rtHiZ = E.target(4, 4, Object.assign({}, Z, near, { minFilter: THREE.NearestMipmapNearestFilter }));
    this.rtHiZ.texture.mipmaps = new Array(HIZ_LEVELS).fill(null);
    this.rtHiZTmp = E.target(4, 4, Object.assign({}, Z, near));
    S.tHiZ.value = this.rtHiZ.texture;
    this.hizN = P(HIZN_FRAG, { tHiZ: S.tHiZ, uLevel: val(0) });
  }

  /** Extension des matériaux : à enregistrer avant que le premier ne soit compilé (js/shadows.js, à chaque monde). */
  extendSurface() {
    if (!this.on) return;
    patchOpaque();
    if (!this.engine.surface.list.includes(SURFACE)) this.engine.surface.add(SURFACE);
  }

  setSize(W, H) {
    if (!this.on) return;
    const w = Math.ceil(W / 2), h = Math.ceil(H / 2);
    this.common.uHalf.value.set(w, h);
    for (const rt of [...this.rtG, this.rtRaw, ...this.rtAcc, ...this.rtF]) rt.setSize(w, h);
    if (this.rtHiZ) {
      this.rtHiZ.setSize(w, h);
      this.rtHiZTmp.setSize(w >> 1, h >> 1);
      this.hizLevels = Math.min(HIZ_LEVELS, Math.floor(Math.log2(Math.max(4, Math.min(w, h)))));
      this.engine.shared.uHiZMax.value = this.hizLevels - 1;
    }
    this._reset = true;
  }

  // pyramide de profondeur, d'après la copie du G-buffer qui vient d'être dessinée (niveau 0 : sa deuxième sortie) : chaque niveau est
  // calculé dans une cible à part, d'après le précédent, puis copié à sa place (WebGL interdit d'écrire un niveau d'une texture qu'on lit)
  _pyramid(r) {
    const E = this.engine, gl = E.gl, T2 = gl.TEXTURE_2D, w = this.rtHiZ.width, h = this.rtHiZ.height, tmp = this.rtHiZTmp;
    const t = r.properties.get(this.rtHiZ.texture).__webglTexture;
    r.state.bindTexture(T2, t);
    gl.texParameteri(T2, gl.TEXTURE_MAX_LEVEL, this.hizLevels - 1);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.copyTexSubImage2D(T2, 0, 0, 0, 0, 0, w, h);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    for (let l = 1; l < this.hizLevels; l++) {
      this.hizN.uniforms.uLevel.value = l - 1;
      tmp.viewport.set(0, 0, w >> l, h >> l);
      E.draw(this.hizN, tmp);
      r.state.bindTexture(T2, t);
      gl.copyTexSubImage2D(T2, l, 0, 0, 0, 0, w >> l, h >> l);
    }
  }

  // carte du ciel et sondes : mêmes sources de lumière indirecte que les matériaux
  _environment() {
    const E = this.engine, e = E.scene.environment, C = this.common;
    C.tEnv.value = e;
    if (e && e.image) { const h = e.image.height, m = Math.log2(h) - 2; C.uEnvTexel.value.set(1 / (3 * Math.max(Math.pow(2, m), 112)), 1 / h, m, E.scene.environmentIntensity); }
    else C.uEnvTexel.value.w = 0;
    // sondes d'irradiance (extension « gi » des matériaux) : la passe finale lit les mêmes
    const gi = E.surface.list.find((x) => x.id === 'gi');
    if (this.T.full && gi !== this._gi) {
      this._gi = gi;
      const m = this.composite, on = gi && /GiSample/.test(gi.pars);
      m.fragmentShader = on ? '#define SL_PROBES\n' + this._frag.replace('//PROBES', () => gi.pars) : this._frag;
      if (on) Object.assign(m.uniforms, gi.uniforms);
      m.needsUpdate = true;
    }
  }

  render(ctx) {
    if (!this.on) return;
    const E = this.engine, C = this.common, T = this.T, k = this.i, p = 1 - k;
    // image en cours : k ; précédente : p
    C.uHOPrev.value.copy(C.uHO.value);
    C.uHO.value.set(...HO[ctx.frame & 3]);
    C.uReset.value = ctx.cut || this._reset ? 1 : 0;
    this._reset = false;
    const atmo = ctx.atmo, L = atmo ? atmo.lightIntensity : 1;
    C.uLumRef.value = 0.06 * L + 0.001;
    C.uGiMax.value = 3 * L + 0.05;
    if (atmo) C.uSunV.value.copy(atmo.lightDir).transformDirection(ctx.camera.matrixWorldInverse);
    this._environment();
    if (T.full) ctx.renderer.initRenderTarget(this.rtHiZ);
    E.draw(this.half, this.rtG[k]);
    C.tG.value = this.rtG[k].texture; C.tGPrev.value = this.rtG[p].texture;
    if (T.full) this._pyramid(ctx.renderer);
    // recherche d'horizon et reflets, puis accumulation ; la première passe du filtre sert d'historique à l'image suivante
    E.draw(this.trace, this.rtRaw);
    const at = this.accum.uniforms, au = this.atrous.uniforms, cu = this.composite.uniforms, acc = this.rtAcc[k].textures, old = this.rtAcc[p].textures, hist = this.rtF[p].textures;
    at.tHist.value = hist[0]; at.tHist1.value = old[1];
    if (T.full) { at.tSHist.value = hist[1]; at.tSHist1.value = old[3]; }
    E.draw(this.accum, this.rtAcc[k]);
    au.tAux.value = cu.tAux.value = acc[1];
    let src = acc[0];
    for (let n = 0; n < T.atrous; n++) {
      const dst = this.rtF[n === 0 ? k : 2 + (n & 1)];   // rtF[k] : historique ; puis rtF[3], rtF[2]
      if (n === 0 && T.full) {
        const f = this.filter1.uniforms;
        f.tIn.value = src; f.tAux.value = acc[1]; f.tSIn.value = acc[2]; f.tSAux.value = acc[3];
        E.draw(this.filter1, dst);
        cu.tSSRd.value = dst.textures[1];
      } else {
        au.tIn.value = src; au.uStep.value = 1 << n;
        E.draw(this.atrous, dst);
      }
      src = dst.textures[0];
    }
    cu.tAOd.value = src;
    C.uPrevCamWorld.value.copy(E.shared.uCamWorld.value);
    this.i = p;
  }
}
