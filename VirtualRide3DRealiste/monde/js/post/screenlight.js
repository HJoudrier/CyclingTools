/* Virtual Ride 3D Réaliste — éclairage en espace écran, entre la passe opaque et la composition. render(ctx) remplit :
     ctx.tAO      (r)   : occlusion ambiante ;
     ctx.tContact (r)   : ombre de contact du soleil ;
     ctx.tGI      (rgb) : lumière indirecte à ajouter, déjà multipliée par la couleur de base ;
     ctx.tSSR     (rgb) : correction des reflets à ajouter (reflet trouvé − reflet du ciel, pondéré par Fresnel et la confiance).
   Entrées : ctx.shared (profondeur linéaire, normales, vitesse, couleur de base, matrices), engine.rtScene.texture (couleur opaque ;
   alpha : part de lumière directe, écrite par l'extension de surface ci-dessous).
   Enchaînement (demi-résolution sauf la dernière) :
     copie du G-buffer (sl-common) → occlusion et lumière indirecte (sl-ao) → accumulation, filtre à trous (sl-denoise)
     → pyramide de profondeur → reflets (sl-ssr) → accumulation, lissage → remontée, ombres de contact, répartition (sl-resolve).
   Qualité moyenne : occlusion seule. shared.tHiZ et shared.uHiZMax (pyramide, haute et ultra) servent aussi aux passes suivantes (eau). */
import * as THREE from 'three';
import { HALF_FRAG, HIZ0_FRAG, HIZN_FRAG } from './sl-common.js';
import { AO_FRAG } from './sl-ao.js';
import { AO_TEMPORAL_FRAG, ATROUS_FRAG, SSR_TEMPORAL_FRAG, SSR_BLUR_FRAG } from './sl-denoise.js';
import { SSR_FRAG } from './sl-ssr.js';
import { RESOLVE_FRAG } from './sl-resolve.js';
import { blueNoiseTexture } from './sl-noise.js';

/** full : tout l'éclairage en espace écran (0 : occlusion, et ombre de contact courte, dans une seule sortie).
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
  constructor(engine) {
    const E = this.engine = engine, T = this.T = TABLE[E.Q.level], S = E.shared;
    this.on = !!E.Q.ao;
    if (!this.on) return;
    S.tHiZ = { value: null }; S.uHiZMax = { value: 0 };
    const N = THREE.NearestFilter, near = { minFilter: N, magFilter: N }, val = (v) => ({ value: v });
    this.rtG = [0, 1].map(() => E.target(4, 4, near));
    const mrt = (o) => E.target(4, 4, Object.assign({ count: 2 }, near, o));
    this.rtRaw = mrt(); this.rtAcc = [0, 1].map(() => mrt());
    this.rtF = [0, 1, 2, 3].map(() => E.target(4, 4, near));
    this.i = 0;
    // uniformes communs aux passes en demi-résolution
    const C = this.common = {
      tG: val(null), tGPrev: val(null), uHO: val(new THREE.Vector2()), uHOPrev: val(new THREE.Vector2()), uHalf: val(new THREE.Vector2(2, 2)),
      uPrevCamWorld: val(new THREE.Matrix4()), uReset: val(1), tNoise: val(blueNoiseTexture()), tColor: val(E.rtScene.texture),
      uLumRef: val(0.5), uGiMax: val(20), uSunV: val(new THREE.Vector3()), tEnv: val(null), uEnvTexel: val(new THREE.Vector4(1, 1, 7, 0)),
    };
    const P = (f, u, d) => E.pass(f, Object.assign({}, C, u), { defines: d || {} });
    this.half = P(HALF_FRAG);
    this.ao = P(AO_FRAG, { uRadius: val(T.radius) }, { SLICES: T.slices, STEPS: T.steps, GI: T.full });
    this.aoT = P(AO_TEMPORAL_FRAG, { tRaw: val(this.rtRaw.textures[0]), tRaw1: val(this.rtRaw.textures[1]), tHist: val(null), tHist1: val(null), uMaxN: val(T.maxN) });
    this.atrous = P(ATROUS_FRAG, { tIn: val(null), tAux: val(null), uStep: val(1), uVarK: val(2.5) });
    this.resolve = P(RESOLVE_FRAG, { tAOd: val(null), tAux: val(null), tSSRd: val(null) }, { FULL: T.full, CONTACT: T.contact || 1 });
    const U8 = { type: THREE.UnsignedByteType, format: THREE.RedFormat };
    if (!T.full) { this.rtOut = E.target(4, 4, U8); return; }
    const o = this.rtOut = E.target(4, 4, { count: 4 });
    Object.assign(o.textures[0], U8); Object.assign(o.textures[1], U8);
    this.rtHiZ = E.target(4, 4, Object.assign({ type: THREE.FloatType, format: THREE.RedFormat }, near, { minFilter: THREE.NearestMipmapNearestFilter }));
    this.rtHiZ.texture.mipmaps = new Array(HIZ_LEVELS).fill(null);
    this.rtHiZTmp = E.target(4, 4, Object.assign({ type: THREE.FloatType, format: THREE.RedFormat }, near));
    S.tHiZ.value = this.rtHiZ.texture;
    this.hiz0 = P(HIZ0_FRAG);
    this.hizN = P(HIZN_FRAG, { tHiZ: S.tHiZ, uLevel: val(0) });
    this.rtSRaw = mrt(); this.rtSAcc = [0, 1].map(() => mrt()); this.rtSOut = [0, 1].map(() => E.target(4, 4, near));
    this.ssr = P(SSR_FRAG, {}, { STEPS: T.ssr });
    this.ssrT = P(SSR_TEMPORAL_FRAG, { tRaw: val(this.rtSRaw.textures[0]), tRaw1: val(this.rtSRaw.textures[1]), tHist: val(null), tHist1: val(null), uMaxN: val(T.ssrN) });
    this.ssrB = P(SSR_BLUR_FRAG, { tIn: val(null), tAux: val(null) });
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
    this.rtOut.setSize(W, H);
    if (this.rtHiZ) {
      for (const rt of [this.rtSRaw, ...this.rtSAcc, ...this.rtSOut]) rt.setSize(w, h);
      this.rtHiZ.setSize(w, h);
      this.rtHiZTmp.setSize(w >> 1, h >> 1);
      this.hizLevels = Math.min(HIZ_LEVELS, Math.floor(Math.log2(Math.max(4, Math.min(w, h)))));
      this.engine.shared.uHiZMax.value = this.hizLevels - 1;
    }
    this._reset = true;
  }

  // pyramide de profondeur : chaque niveau est calculé dans une cible à part, d'après le précédent, puis copié à sa place
  // (WebGL interdit d'écrire un niveau d'une texture qu'on lit)
  _pyramid(r) {
    const E = this.engine, gl = E.gl, T2 = gl.TEXTURE_2D, w = this.rtHiZ.width, h = this.rtHiZ.height, tmp = this.rtHiZTmp;
    E.draw(this.hiz0, this.rtHiZ);
    const t = r.properties.get(this.rtHiZ.texture).__webglTexture;
    r.state.bindTexture(T2, t);
    gl.texParameteri(T2, gl.TEXTURE_MAX_LEVEL, this.hizLevels - 1);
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
      const m = this.resolve, on = gi && /GiSample/.test(gi.pars);
      m.fragmentShader = on ? '#define SL_PROBES\n' + RESOLVE_FRAG.replace('//PROBES', () => gi.pars) : RESOLVE_FRAG;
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
    E.draw(this.half, this.rtG[k]);
    C.tG.value = this.rtG[k].texture; C.tGPrev.value = this.rtG[p].texture;
    // occlusion et lumière indirecte ; la première passe du filtre sert d'historique à l'image suivante
    E.draw(this.ao, this.rtRaw);
    const at = this.aoT.uniforms, au = this.atrous.uniforms, acc = this.rtAcc[k];
    at.tHist.value = this.rtF[p].texture; at.tHist1.value = this.rtAcc[p].textures[1];
    E.draw(this.aoT, acc);
    au.tAux.value = acc.textures[1];
    let src = acc.textures[0];
    for (let n = 0; n < T.atrous; n++) {
      const dst = this.rtF[n === 0 ? k : 2 + (n & 1)];   // rtF[k] : historique ; puis rtF[3], rtF[2]
      au.tIn.value = src; au.uStep.value = 1 << n;
      E.draw(this.atrous, dst);
      src = dst.texture;
    }
    const ru = this.resolve.uniforms;
    ru.tAOd.value = src; ru.tAux.value = acc.textures[1];
    if (T.full) {
      this._pyramid(ctx.renderer);
      E.draw(this.ssr, this.rtSRaw);
      const st = this.ssrT.uniforms, sb = this.ssrB.uniforms, sa = this.rtSAcc[k];
      st.tHist.value = this.rtSOut[p].texture; st.tHist1.value = this.rtSAcc[p].textures[1];
      E.draw(this.ssrT, sa);
      sb.tIn.value = sa.textures[0]; sb.tAux.value = sa.textures[1];
      E.draw(this.ssrB, this.rtSOut[k]);
      ru.tSSRd.value = this.rtSOut[k].texture;
    }
    E.draw(this.resolve, this.rtOut);
    ctx.tAO = this.rtOut.textures[0];
    if (T.full) { ctx.tContact = this.rtOut.textures[1]; ctx.tGI = this.rtOut.textures[2]; ctx.tSSR = this.rtOut.textures[3]; }
    C.uPrevCamWorld.value.copy(E.shared.uCamWorld.value);
    this.i = p;
  }
}
