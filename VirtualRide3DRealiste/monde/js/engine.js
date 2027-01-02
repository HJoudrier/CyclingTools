/* Virtual Ride 3D Réaliste — moteur de rendu (WebGL 2, HDR en demi-flottants). Une image, dans l'ordre :
     1. ombres en cascade (CSM) ;
     2. passe opaque (calque 0) : couleur HDR et G-buffer (js/gbuffer.js : normale, rugosité, vitesse, couleur de base), sans
        multi-échantillonnage : une image décalée d'une fraction de pixel à chaque fois, l'étape 7 en fait la moyenne ;
     3. profondeur linéaire ;
     4. éclairage en espace écran (js/post/screenlight.js : occlusion ambiante, lumière indirecte, reflets, ombres de contact) ;
     5. composition : cet éclairage, l'ombre des nuages, puis la perspective atmosphérique (brouillard) ;
     6. passe transparente (calque 1 : eau, pluie, particules), qui peut lire l'image opaque et la profondeur ;
     7. accumulation temporelle et changement d'échelle (js/post/temporal.js), exposition ;
     8. objectif et étalonnage (js/post/lens.js : flou de mouvement, profondeur de champ, halo, courbe de tons, couleurs), puis l'écran.
   Conventions : l'image est en luminance de scène jusqu'à l'étape 7, puis exposée (gris moyen ≈ 0,18). `ctx` (contexte de l'image) porte
   les textures et les matrices d'une passe à l'autre ; `shared` les uniformes communs. Qualités : moyenne, haute (défaut), ultra. La
   résolution de rendu (W × H) est une part de celle de la sortie (outW × outH) : renderScale de la qualité, fois l'échelle dynamique
   (js/post/dynres.js) qui suit le temps de la carte graphique pour tenir 60 images par seconde. */
import * as THREE from 'three';
import { SKY_LOOKUP, CLOUDS_GLSL, FOG_GLSL } from './atmosphere.js';
import { KIND, GBUFFER_READ, DEPTH_READ, patchLit, patchUnlit } from './gbuffer.js';
import { setupShadows } from './shadows.js';
import { SurfaceRegistry } from './surface.js';
import { ScreenLight } from './post/screenlight.js';
import { Temporal } from './post/temporal.js';
import { Lens } from './post/lens.js';
import { DynamicResolution, ScaleGovernor } from './post/dynres.js';
import { QUALITY, settings } from './quality.js';

export { QUALITY };

/** Calques de rendu : passe opaque (défaut), passe transparente. */
export const LAYER = { OPAQUE: 0, TRANSPARENT: 1 };

const FS_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const LINZ_FRAG = /* glsl */`
uniform sampler2D tDepth;
uniform float uNear, uFar;
varying vec2 vUv;
void main() {
  float z = texture2D(tDepth, vUv).x;
  gl_FragColor = vec4(z > 0.9999999 ? 1.0e5 : uNear * uFar / (uFar - z * (uFar - uNear)), 0.0, 0.0, 1.0);
}
`;

const COMPOSITE_FRAG = GBUFFER_READ + DEPTH_READ + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL + /* glsl */`
#ifndef SL
uniform sampler2D tColor;
varying vec2 vUv;
#endif
uniform float uDebug;
//REMONTEE
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  float z = linZ(vUv);
  // éclairage en espace écran (js/post/sl-resolve.js), remonté ici même : occlusion ambiante ; ombre de contact ; lumière indirecte à
  // ajouter (déjà × couleur de base) ; correction des reflets à ajouter (reflet trouvé − reflet du ciel, déjà pondéré)
  float sAO = 1.0, sK = 1.0;
  vec3 sGI = vec3(0.0), sRefl = vec3(0.0);
  #ifdef SL
  slResolve(sAO, sK, sGI, sRefl);
  #endif
  if (z < SKY_Z) {
    vec3 wp = worldPos(vUv, z);
    float dist = length(wp - uCamPos);
    // un miroir (vitre, chrome) n'est pas assombri par l'occlusion : ce qui lui cache le ciel se voit dans son reflet
    float mir = gMetal(vUv) * (1.0 - smoothstep(0.06, 0.25, gRoughness(vUv)));
    c *= mix(1.0, sAO, (1.0 - smoothstep(150.0, 600.0, dist)) * (1.0 - mir)) * sK;
    c = max(c + sGI + sRefl, vec3(0.0));
    c *= cloudShadow(wp);
    c = applyFog(c, uCamPos, wp, vUv);
  }
  if (uDebug > 0.5) {
    if (uDebug < 1.5) c = vec3(fract(z / 100.0), z / 3000.0, z / 30000.0);
    else if (uDebug < 2.5) c = vec3(sAO);
    else if (uDebug < 3.5) c = gNormalView(vUv) * 0.5 + 0.5;
    else if (uDebug < 4.5) c = vec3(gRoughness(vUv), gMetal(vUv), float(gKind(vUv)) / 3.0);
    else if (uDebug < 5.5) c = vec3(abs(texture2D(tVelocity, vUv).xy) * 20.0, 0.0);
    else if (uDebug < 6.5) c = gBaseColor(vUv);
    else if (uDebug < 7.5) c = sGI;
    else if (uDebug < 8.5) c = abs(sRefl);
    else c = vec3(sK);
  }
  if (c != c) c = vec3(0.0);
  gl_FragColor = vec4(min(c, vec3(6.0e4)), 1.0);
}
`;

/** Triangle plein écran partagé par toutes les passes. */
const FS_GEO = new THREE.BufferGeometry();
FS_GEO.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
FS_GEO.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

export class Engine {
  constructor(canvas, qualityName, own) {
    this.canvas = canvas;
    this.qName = QUALITY[qualityName] ? qualityName : 'haute';
    this.Q = settings(this.qName, undefined, undefined, own);
    // partie au casque : contexte créé d'emblée sur la carte graphique du casque, sinon le passage en VR peut le faire perdre (js/vr.js). three.js
    // reprend le contexte déjà ouvert sur la toile : mêmes options que les siennes, ci-dessous
    if (navigator.xr && /[?&]vr=1(&|$)/.test(location.search)) canvas.getContext('webgl2', { xrCompatible: true, alpha: true, antialias: false, depth: !this.Q.lite, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]capture/.test(location.search) });
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: !this.Q.lite, powerPreference: 'high-performance', stencil: false, alpha: false, preserveDrawingBuffer: /[?&]capture/.test(location.search) });
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.LinearSRGBColorSpace;   // la conversion sRGB est faite par la dernière passe
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;                    // une seule fois par image, avant la passe opaque
    r.info.autoReset = false;
    this.gl = r.getContext();
    this._blur();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.2, 30000);
    this.camera.position.set(0, 2, 5);
    this.scene.add(this.camera);
    this.surface = new SurfaceRegistry();
    this.frameHooks = [];      // fonctions (ctx) appelées avant la passe opaque : calculs GPU d'un système (sondes, froxels, simulations)
    this.mirror = null;        // miroir des lacs, posé par js/water.js
    this.scale = 1;            // échelle de résolution (adaptative)
    this.autoScale = true;
    this.time = 0; this.frame = 0;
    this.exposureComp = 1;
    this.manualExposure = 0;
    this.white = new THREE.Color(1, 1, 1);
    this.cut = true;           // changement de plan : l'historique temporel est oublié
    this._fpsAcc = 0; this._fpsN = 0; this.fps = 60;
    this.dynres = new DynamicResolution(this.gl);
    if (this.Q.fps && !this.Q.lite) this.dynres.gov = new ScaleGovernor(1000 / this.Q.fps);
    const M = () => ({ value: new THREE.Matrix4() }), T = () => ({ value: null });
    /** Uniformes communs à toutes les passes (à passer tels quels : leurs valeurs suivent l'image). */
    this.shared = {
      uProj: M(), uInvProj: M(), uView: M(), uCamWorld: M(), uViewProj: M(), uViewProjNJ: M(), uPrevViewProj: M(),
      uCamPos: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(4, 4) }, uJitter: { value: new THREE.Vector2() },
      uFrame: { value: 0 }, uTimeE: { value: 0 }, uDt: { value: 1 / 60 }, uNear: { value: 0.2 }, uFar: { value: 30000 },
      tLinZ: T(), tNormal: T(), tVelocity: T(), tAlbedo: T(), tOpaque: T(), tAdapt: T(),
    };
    /** Contexte de l'image : ce que les passes se transmettent. */
    this.ctx = { engine: this, renderer: r, camera: this.camera, shared: this.shared, W: 4, H: 4, outW: 4, outH: 4, dt: 1 / 60, frame: 0, cut: true };
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._fsMesh = new THREE.Mesh(FS_GEO, null); this._fsMesh.frustumCulled = false;
    this._fsScene = new THREE.Scene(); this._fsScene.add(this._fsMesh); this._fsScene.matrixWorldAutoUpdate = false;
    this.passMats = new Set();   // passes plein écran, compilées pendant le chargement (js/perf.js)
    this._buildTargets();
    this._buildPasses();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Filtrage des textures vues de biais (anisotrope) : huit lectures par accès sur ordinateur, deux au plus sur un téléphone, ou ce que le joueur a choisi. */
  _blur() {
    const C = this.renderer.capabilities, own = this.Q.own || {}, top = own.biais || (this.Q.lite === 1 ? 2 : 0);
    if (top) { const most = Math.min(top, C.getMaxAnisotropy()); C.getMaxAnisotropy = () => most; }
  }

  /** Matériau d'une passe plein écran : vUv en entrée, uniformes communs (shared) déjà branchés. */
  pass(fragmentShader, uniforms, opts) {
    const m = new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({}, this.shared, uniforms), vertexShader: FS_VERT, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending }, opts));
    this.passMats.add(m); m.addEventListener('dispose', () => this.passMats.delete(m));
    return m;
  }

  /** Dessine une passe plein écran dans une cible (null : l'écran). */
  draw(mat, target, level) {
    const r = this.renderer, auto = r.autoClear;
    r.autoClear = false;   // la cible garde sa profondeur (rtHDR partage celle de la scène)
    this._fsMesh.material = mat;
    r.setRenderTarget(target, 0, level || 0);
    if (!target) r.setViewport(0, 0, this.outW, this.outH);
    r.render(this._fsScene, this.fsCam);
    r.autoClear = auto;
  }

  /** Cible de rendu HDR (demi-flottants, sans profondeur) aux options près. */
  target(w, h, opts) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, opts));
  }

  /** Ombres du soleil (ou de la lune) : js/shadows.js. */
  setupShadows() { this.csm = setupShadows(this); return this.csm; }

  /**
   * Prépare un matériau éclairé : ombres en cascade, extensions communes (surface), G-buffer, en gardant sa propre modification du shader.
   * opts.kind : KIND (SOLID par défaut) ; opts.transparent : passe transparente (pas de G-buffer, brouillard appliqué dans le shader) —
   * l'objet doit alors être mis sur le calque LAYER.TRANSPARENT (engine.addTransparent).
   */
  prepare(mat, opts = {}) {
    const own = mat.onBeforeCompile, ownKey = mat.customProgramCacheKey;
    if (this.csm) this.csm.setupMaterial(mat);
    const csmHook = this.csm ? mat.onBeforeCompile : null;
    const kind = opts.kind === undefined ? KIND.SOLID : opts.kind;
    mat.userData.prepared = true;
    mat.onBeforeCompile = (shader, renderer) => {
      if (csmHook) csmHook.call(mat, shader, renderer);
      if (own && own !== csmHook) own.call(mat, shader, renderer);
      shader.uniforms.uCamWorldG = this.shared.uCamWorld;
      this.surface.patch(shader);
      if (opts.transparent) this._patchFog(shader); else patchLit(shader, this.shared, kind);
    };
    mat.customProgramCacheKey = () => ownKey.call(mat) + '|' + this.surface.key() + '|' + (opts.transparent ? 't' : kind);
    return mat;
  }

  /** Prépare un matériau sans éclairage de la passe opaque (ciel) : il écrit un G-buffer neutre. */
  prepareUnlit(mat) {
    const own = mat.onBeforeCompile;
    mat.userData.prepared = true;
    mat.onBeforeCompile = (shader, renderer) => { if (own) own.call(mat, shader, renderer); patchUnlit(shader); };
    return mat;
  }

  /** Ajoute un objet à la passe transparente (eau, particules, vitres) : dessiné après la composition, sans multi-échantillonnage. */
  addTransparent(obj) {
    obj.traverse((o) => o.layers.set(LAYER.TRANSPARENT));
    if (!obj.parent) this.scene.add(obj);
    return obj;
  }

  _patchFog(shader) {
    Object.assign(shader.uniforms, this.shared, this.fogUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DEPTH_READ + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL)
      .replace('#include <opaque_fragment>', 'outgoingLight *= cloudShadow(gWorldPos); outgoingLight = applyFog(outgoingLight, uCamPos, gWorldPos, gl_FragCoord.xy / uRes);\n#include <opaque_fragment>');
  }

  _buildTargets() {
    const depth = new THREE.DepthTexture(4, 4);
    depth.type = THREE.UnsignedIntType;
    const rt = this.rtScene = new THREE.WebGLRenderTarget(4, 4, { count: 4, type: THREE.HalfFloatType, depthTexture: depth, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const [c, n, v, a] = rt.textures;
    c.name = 'couleur'; n.name = 'normale'; v.name = 'vitesse'; a.name = 'albedo';
    n.type = 'UNSIGNED_INT_2_10_10_10_REV';   // sans constante three.js : le nom WebGL est repris tel quel
    n.internalFormat = 'RGB10_A2';
    v.format = THREE.RGFormat;
    a.type = THREE.UnsignedByteType;
    for (const t of [n, v, a]) { t.minFilter = t.magFilter = THREE.NearestFilter; }
    this.rtLinZ = this.target(4, 4, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtOpaque = this.target(4, 4);
    // la passe transparente dessine sur l'image composée, avec la profondeur de la scène
    this.rtHDR = this.target(4, 4, { depthBuffer: true, depthTexture: depth });
    const S = this.shared;
    S.tLinZ.value = this.rtLinZ.texture; S.tNormal.value = n; S.tVelocity.value = v; S.tAlbedo.value = a; S.tOpaque.value = this.rtOpaque.texture;
  }

  _buildPasses() {
    this.linZMat = this.pass(LINZ_FRAG, { tDepth: { value: this.rtScene.depthTexture } });
    this.composites = [];
    this.screenLight = new ScreenLight(this, (chunk, uniforms, defines) => this.composite(chunk, uniforms, defines));
    this.compositeMat = this.screenLight.composite || this.composite();
    this.temporal = new Temporal(this);
    this.lens = new Lens(this);
  }

  /** Passe de composition : occlusion, lumière indirecte et reflets de l'écran si `chunk` les calcule (screenlight.js), ombre des nuages, brume. */
  composite(chunk, uniforms, defines) {
    const m = this.pass(chunk ? COMPOSITE_FRAG.replace('//REMONTEE', () => chunk) : COMPOSITE_FRAG,
      Object.assign({ tColor: { value: this.rtScene.texture }, uDebug: { value: 0 } }, uniforms, this.fogUniforms), { defines: Object.assign(chunk ? { SL: 1 } : {}, defines) });
    this.composites.push(m);
    return m;
  }

  /** Raccorde les uniformes de l'atmosphère (ciel, nuages, brouillard) au post-traitement et aux matériaux transparents. */
  attachAtmosphere(atmo) {
    this.atmo = atmo;
    this.ctx.atmo = atmo;
    this.fogUniforms = atmo.fogUniforms();
    for (const m of this.composites) { Object.assign(m.uniforms, this.fogUniforms); m.needsUpdate = true; }
    this.scene.add(atmo.dome);
  }

  resize() {
    const w = Math.max(2, this.canvas.clientWidth || window.innerWidth), h = Math.max(2, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.Q.maxDpr, Math.sqrt((this.Q.maxPx || Infinity) / (w * h)));
    this.cssW = w; this.cssH = h;
    this.outW = Math.round(w * dpr); this.outH = Math.round(h * dpr);
    this.renderer.setSize(this.outW, this.outH, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._applyScale(true);
  }

  _applyScale(force) {
    const k = this.scale * this.Q.renderScale;
    const W = Math.max(2, Math.round(this.outW * k)), H = Math.max(2, Math.round(this.outH * k));
    if (!force && W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.shared.uRes.value.set(W, H);
    this.rtScene.setSize(W, H);
    this.rtLinZ.setSize(W, H);
    this.rtOpaque.setSize(W, H);
    this.rtHDR.setSize(W, H);
    Object.assign(this.ctx, { W, H, outW: this.outW, outH: this.outH });
    this.screenLight.setSize(W, H);
    this.temporal.setSize(W, H, this.outW, this.outH);
    this.lens.setSize(this.outW, this.outH);
    if (this.csm) this.csm.updateFrustums();
    // l'historique de l'accumulation est à la résolution de sortie : un changement d'échelle le garde (pas de saut à l'image)
    if (force) this.cut = true;
  }

  _camera(dt) {
    const cam = this.camera, S = this.shared;
    cam.updateMatrixWorld();
    cam.clearViewOffset();
    // projection sans gigue : vitesse à l'écran et reprojection
    S.uPrevViewProj.value.copy(S.uViewProjNJ.value);
    S.uViewProjNJ.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.cut) S.uPrevViewProj.value.copy(S.uViewProjNJ.value);
    const j = this.temporal.jitter(this.frame, S.uJitter.value);   // en pixels de rendu, -0,5 à 0,5
    if (j) {
      const e = cam.projectionMatrix.elements;
      S.uJitter.value.set(S.uJitter.value.x * 2 / this.W, S.uJitter.value.y * 2 / this.H);
      // clip.xy décalé de gigue·w, et w = -z
      e[8] -= S.uJitter.value.x; e[9] -= S.uJitter.value.y;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    } else S.uJitter.value.set(0, 0);
    S.uProj.value.copy(cam.projectionMatrix);
    S.uInvProj.value.copy(cam.projectionMatrixInverse);
    S.uView.value.copy(cam.matrixWorldInverse);
    S.uCamWorld.value.copy(cam.matrixWorld);
    S.uViewProj.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    S.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    S.uNear.value = cam.near; S.uFar.value = cam.far;
    S.uFrame.value = this.frame; S.uTimeE.value = this.time; S.uDt.value = dt;
  }

  /** Une image ; dt en secondes réelles. */
  render(dt) {
    const r = this.renderer, cam = this.camera, ctx = this.ctx, scene = this.scene;
    this.time += dt;
    r.info.reset();
    if (this.autoScale) this.dynres.begin();
    if (this.csm) this.csm.update();
    this._camera(dt);
    ctx.dt = dt; ctx.frame = this.frame; ctx.cut = this.cut;
    for (const f of this.frameHooks) f(ctx);
    // ombres et passe opaque
    r.shadowMap.needsUpdate = true;
    cam.layers.set(LAYER.OPAQUE);
    r.setRenderTarget(this.rtScene);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(scene, cam);
    this.draw(this.linZMat, this.rtLinZ);
    // éclairage en espace écran et composition
    this.screenLight.render(ctx);
    // composée là où la passe transparente continuera ; ses matériaux en lisent une copie (tOpaque), prise sans changer de cible
    r.initRenderTarget(this.rtOpaque);
    this.draw(this.compositeMat, this.rtHDR);
    r.state.bindTexture(this.gl.TEXTURE_2D, r.properties.get(this.rtOpaque.texture).__webglTexture);
    this.gl.copyTexSubImage2D(this.gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.W, this.H);
    if (this.mirror) this.mirror.render(ctx);      // miroir d'un lac calme (js/mirror.js, Ultra)
    // passe transparente : lit tOpaque et tLinZ, teste la profondeur de la scène
    cam.layers.set(LAYER.TRANSPARENT);
    r.setRenderTarget(this.rtHDR);
    const auto = r.autoClear; r.autoClear = false;
    r.render(scene, cam);
    r.autoClear = auto;
    cam.layers.set(LAYER.OPAQUE);
    // accumulation temporelle, exposition, objectif
    ctx.tColor = this.rtHDR.texture;
    ctx.tColor = this.temporal.render(ctx);
    this.lens.render(ctx);
    this.dynres.end();
    // projection sans gigue pour le reste du jeu (caméras, élimination)
    cam.updateProjectionMatrix();
    this.cut = false;
    this.frame++;
    this._trackFps(dt);
  }

  /** Mise au point : valeur (RGBA flottante) d'une cible au point uv, ou de la sortie `i` d'une cible multiple. */
  probe(rt, u = 0.5, v = 0.5, i = 0) {
    const b = rt.textures[i].type === THREE.FloatType ? new Float32Array(4) : new Uint16Array(4);
    this.renderer.readRenderTargetPixels(rt, Math.floor(u * rt.width), Math.floor(v * rt.height), 1, 1, b, undefined, i);
    return b instanceof Uint16Array ? Array.from(b, THREE.DataUtils.fromHalfFloat) : Array.from(b);
  }

  /** Résolution automatique : la couper rend la pleine résolution, la remettre reprend les mesures à zéro. */
  setAutoScale(on) {
    this.autoScale = !!on;
    this.dynres.gov.reset();
    this.scale = 1;
    this._applyScale();
  }

  // images par seconde (affichage), et résolution dynamique
  _trackFps(dt) {
    this._fpsAcc += dt; this._fpsN++;
    if (this._fpsAcc >= 1) { this.fps = this._fpsN / this._fpsAcc; this._fpsAcc = 0; this._fpsN = 0; }
    if (!this.autoScale) return;
    const s = this.dynres.update(dt);
    if (s) { this.scale = s; this._applyScale(); }
  }

  stats() {
    const i = this.renderer.info;
    return { fps: Math.round(this.fps), calls: i.render.calls, tris: i.render.triangles, scale: this.scale, w: this.W, h: this.H, outW: this.outW, outH: this.outH };
  }
}

export { KIND, GBUFFER_READ, DEPTH_READ };
