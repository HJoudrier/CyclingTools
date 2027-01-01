/* Virtual Ride 3D Réaliste — moteur léger, pour téléphone et console portable (qualités « mobile » et « portable »). Même interface que le
   moteur complet (js/engine.js), mais une image tient en quelques passes, ce que demandent les cartes graphiques à tuiles :
     1. ombres : quelques petites cascades, les lointaines rarement refaites ;
     2. la scène entière en UNE passe, multi-échantillonnée : objets opaques, ciel (en dernier : il ne coûte que là où il se voit), puis
        eau, pluie et particules. Chaque matériau calcule sa brume et l'ombre des nuages, applique l'exposition et code sa lumière ;
     3. un halo (une image réduite et ses niveaux), et la mesure de l'image ;
     4. l'image finale : décodage, halo, vignettage, étalonnage (la même table de couleurs que le moteur complet), netteté, tramage.
   Pas de G-buffer, de profondeur relue, ni d'historique : ni reflets d'écran, ni occlusion ou lumière indirecte en espace écran, ni
   accumulation temporelle, ni flou. La cible est en RGB10_A2, un format entier de 4 octets que tout appareil WebGL 2 sait
   multi-échantillonner : la luminance exposée c y est rangée sous la forme √(c / (1 + c)), sans palier visible jusqu'à 60 fois le blanc.
   L'exposition est calculée d'après le ciel (exposureFor), puis corrigée d'après l'image (EYE_FRAG). */
import * as THREE from 'three';
import { Engine } from './engine.js';
import { SKY_LOOKUP, CLOUDS_GLSL, FOG_GLSL } from './atmosphere.js';
import { DEPTH_READ } from './gbuffer.js';
import { Grade, GRADE_GLSL } from './post/grade.js';
import { PhotoCamera, NITS } from './post/photo.js';
import { ScaleGovernor } from './post/dynres.js';
import { settings } from './quality.js';
import { ANIME } from './style.js';
import { ANIME_FAST, ANIME_FINAL, animeExpose, skyNow, finalU } from './anime.js';
import { PaintedLens, PEINT_FINAL } from './post/peint.js';
import { ENV_LITE, LIGHT_LITE, objectLit } from './mat-lite.js';
import { RELIEF_GLSL } from './shadow-relief.js';
import { Multiview } from './multiview.js';

/** Plus grande luminance exposée représentable. */
export const LMAX = 64;

/** Codage d'une luminance exposée dans [0, 1], et l'inverse (mêmes formules que le GLSL ci-dessous). */
export const encodeL = (c) => { const x = Math.min(Math.max(c, 0), LMAX); return Math.sqrt(x / (1 + x)); };
export const decodeL = (e) => { const q = e * e; return q / Math.max(1 - q, 1 / (1 + LMAX)); };

export const ENCODE_GLSL = /* glsl */`
#ifndef VR_ENCODE
#define VR_ENCODE
uniform float uExpoL;    // exposition (luminance de scène → image exposée)
vec3 liteEnc(vec3 c) { c = clamp(c * uExpoL, 0.0, ${LMAX}.0); return sqrt(c / (1.0 + c)); }
#endif
`;
const DECODE_GLSL = `vec3 liteDec(vec3 e) { vec3 q = e * e; return q / max(1.0 - q, vec3(${(1 / (1 + LMAX)).toFixed(6)})); }\n`;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const LUM = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** Luminance moyenne d'une image de paysage sous cette lumière, calée sur les mesures du moteur complet (de l'aube à la nuit, par beau temps,
 *  sous les nuages et sous la pluie). s : { sun (éclairement direct face au soleil), y (hauteur du soleil, sinus), sky (luminance du ciel),
 *  cover (couverture nuageuse, 0 à 1) }. Le soleil rasant éclaire peu une image faite de versants, d'arbres et de leurs ombres. */
export function meanLuminance(s) {
  const y = Math.max(s.y, 0), shade = 1 - 0.65 * smooth(0.52, 0.72, s.cover || 0);
  return 0.045 * s.sun * shade * Math.pow(y, 1.3) + 0.07 * Math.pow(Math.max(s.sky, 0), 1.5) + 2e-4;
}

/** Exposition pour une luminance moyenne, selon la règle de l'exposition automatique (js/post/exposure.js) : { k (facteur), key (gris moyen
 *  visé dans l'image exposée : plus bas la nuit, qui doit rester la nuit) }. La nuit est un demi-diaphragme plus claire que sur grand écran :
 *  un téléphone se regarde rarement dans le noir. */
export function exposureFor(L) {
  const ev = Math.max(9.2, Math.min(18, Math.log2(L * NITS * 8))), key = (0.085 + 0.095 * smooth(9.5, 13.5, ev)) * (1.55 - 0.55 * smooth(9.2, 11.5, ev));
  return { k: key * NITS * 8 * Math.pow(2, -ev), key: key * Math.min(1, L * NITS * 8 / Math.pow(2, 9.2)) };
}

/** Lecture de la scène : une image, ou la couche d'un œil (js/multiview.js). */
const SRC_GLSL = /* glsl */`
#ifdef MV_SRC
uniform sampler2DArray tSrc;
uniform float uEye;
#define SRC(p) texture(tSrc, vec3(p, uEye))
#define SRC0(p) textureLod(tSrc, vec3(p, uEye), 0.0)
#else
uniform sampler2D tSrc;
#define SRC(p) texture(tSrc, p)
#define SRC0(p) textureLod(tSrc, p, 0.0)
#endif
`;

const BLOOM_FRAG = /* glsl */`
${SRC_GLSL}
uniform vec2 uTexel;
varying vec2 vUv;
${DECODE_GLSL}
void main() {
  vec3 s = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 o = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    vec3 c = min(liteDec(SRC0(vUv + o * uTexel).rgb), vec3(24.0));
    float k = (2.0 - abs(o.x)) * (2.0 - abs(o.y)) / (1.0 + 0.5 * max(c.r, max(c.g, c.b)));
    s += c * k; w += k;
  }
  gl_FragColor = vec4(s / w, 1.0);
}
`;

/* Passe finale. Ce qui varie lentement dans l'image (halo large, vignettage, accommodation) est calculé aux sommets d'une grille de 24 × 24 et
   non en chaque point : c'était, avec la netteté, la moitié des lectures de la passe la plus chère sur un téléphone. */
const FINAL_VERT = /* glsl */`
uniform sampler2D tHalo, tEye;
uniform vec2 uTexel;
uniform vec3 uWhite;
uniform float uAspect, uVig;
varying vec2 vUv;
varying vec3 vWide, vGain;
varying vec4 vNS, vEW;      // les quatre voisins : connus avant le calcul du point, la puce les lit d'avance
void main() {
  vNS = uv.xyxy + vec4(0.0, uTexel.y, 0.0, -uTexel.y); vEW = uv.xyxy + vec4(uTexel.x, 0.0, -uTexel.x, 0.0);
  vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0);
  // halo large : quatre lectures d'un niveau réduit, assez écartées pour que ses carrés ne se voient pas
  vec2 o = uTexel * 24.0;
  vWide = 0.02 * 0.25 * (textureLod(tHalo, uv + o * vec2(1.0, 0.35), 2.6).rgb + textureLod(tHalo, uv + o * vec2(-0.35, 1.0), 2.6).rgb + textureLod(tHalo, uv - o * vec2(1.0, 0.35), 2.6).rgb + textureLod(tHalo, uv - o * vec2(-0.35, 1.0), 2.6).rgb);
  vGain = uWhite * (textureLod(tEye, vec2(0.5), 0.0).r * 4.0 * (1.0 - uVig * smoothstep(0.35, 1.15, length((uv - 0.5) * vec2(uAspect, 1.0)))));
}
`;
const FINAL_FRAG = GRADE_GLSL + (ANIME ? ANIME_FAST + '#ifdef PEINT\n' + PEINT_FINAL + '#endif\n' : '') + /* glsl */`
${SRC_GLSL}
uniform sampler2D tHalo;
uniform vec2 uTexel;
uniform float uFrameN, uSharp;
varying vec2 vUv;
varying vec3 vWide, vGain;
varying vec4 vNS, vEW;
${DECODE_GLSL}
void main() {
  // netteté dans l'espace codé (perceptif), bornée par les voisins : pas de liseré
  mediump vec3 e = SRC(vUv).rgb;
  mediump vec3 n = SRC(vNS.xy).rgb, s = SRC(vNS.zw).rgb;
  mediump vec3 a = SRC(vEW.xy).rgb, b = SRC(vEW.zw).rgb;
  mediump vec3 lo = min(min(n, s), min(a, b)), hi = max(max(n, s), max(a, b));
  e = clamp(e + (e - 0.25 * (n + s + a + b)) * uSharp, min(lo, e), max(hi, e));
${ANIME ? ANIME_FINAL : '  vec3 c = grade(max((0.95 * liteDec(e) + 0.03 * texture(tHalo, vUv).rgb + vWide) * vGain, 0.0));'}
  float h = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrameN, 64.0), vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (h - 0.5) / 255.0, 1.0);
}
`;

/* Accommodation : l'exposition calculée ignore l'ombre d'un nuage ou d'une forêt ; une moyenne de l'image (en luminance logarithmique, le
   haut du cadre comptant peu), lissée dans le temps dans une texture 1 × 1, corrige l'image finale de moins de deux diaphragmes. */
const EYE_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform float uKey, uMix;    // gris moyen visé ; part de la nouvelle mesure
void main() {
  float s = 0.0, w = 0.0;
  for (int i = 0; i < 48; i++) {
    vec2 uv = (vec2(float(i % 8), float(i / 8)) + 0.5) / vec2(8.0, 6.0), d = uv - vec2(0.5, 0.38);
    float k = 0.15 + exp(-dot(d, d) * 7.0);
    s += k * log2(clamp(dot(textureLod(tSrc, uv, 2.0).rgb, vec3(0.2126, 0.7152, 0.0722)), 2.0e-3, 4.0)); w += k;
  }
  gl_FragColor = vec4(clamp(uKey / exp2(s / w), 0.55, 3.5) / 4.0, 0.0, 0.0, uMix);
}
`;

/* Téléphone : brume, ombre des nuages et ombre du relief varient lentement ; elles sont calculées aux
   sommets (prepare, option air ; leaf : feuillage ; flat : sol et route, sans courbure ni ombre propre) et seulement interpolées au pixel. vAirT : transmission de l'air × ombre des nuages ; vAirL : lumière de l'air,
   puis part du soleil que le relief laisse passer. */
const AIR_VARY = 'varying vec3 vAirT; varying vec4 vAirL;\n';
const AIR_VERT = /* glsl */`
{ vec3 aP = (uCamWorldG * mvPosition).xyz, aT, aL; fogAir(uCamPos, aP, aT, aL); ${ANIME ? 'vAirT = aT; vAirL = vec4(aL, reliefShadow(aP) * mix(1.0, cloudShadow(aP), 0.8));' : 'vAirT = aT * cloudShadow(aP); vAirL = vec4(aL, reliefShadow(aP));'} }
`;

/** Codage ajouté à la fin d'un shader, selon la façon dont le matériau se mêle à l'image. */
function encodeTail(mat) {
  const custom = mat.blending === THREE.CustomBlending;
  if (custom && mat.blendSrc === THREE.ZeroFactor) return '';                                                    // multiplie l'image : pas une lumière
  if (custom && mat.blendDst === THREE.OneMinusSrcAlphaFactor && mat.blendSrc === THREE.OneFactor)               // couleur prémultipliée
    return 'gl_FragColor.rgb = liteEnc(gl_FragColor.rgb / max(gl_FragColor.a, 1.0e-4)) * gl_FragColor.a;';
  return 'gl_FragColor.rgb = liteEnc(gl_FragColor.rgb);';
}

/**
 * three.js demande d'office le filtrage des textures flottantes, que bien des téléphones n'ont pas. On le refuse partout aux paliers légers :
 * une texture qui en dépendrait se verrait sur l'ordinateur du développeur, pas seulement sur le téléphone d'un joueur.
 */
function portableContext(canvas) {
  canvas.getContext = function (...a) {
    delete canvas.getContext;
    const gl = canvas.getContext(...a);
    if (gl) { const ext = gl.getExtension; gl.getExtension = (n) => (n === 'OES_texture_float_linear' || n === 'EXT_float_blend' ? null : ext.call(gl, n)); }
    return gl;
  };
  return canvas;
}

export class LiteEngine extends Engine {
  constructor(canvas, name) {
    super(portableContext(canvas), name);
    this.fast = 0;                                                 // traits de vitesse du style animé, 0 à 1 (js/feel.js)
    this.stereo = null;                                            // casque : voir setStereo
    this.dynres.gov = new ScaleGovernor(1000 / this.Q.fps, 0.59);   // plus bas, feuillages et rayons scintillent trop
    // un processeur graphique de téléphone paie chaque changement de cible : l'atlas des ombres est posé d'emblée, la cible de la scène
    // ne l'est qu'une fois les ombres dessinées (three.js revient d'ordinaire à la scène entre les deux)
    // filtrage anisotrope : huit lectures par accès sur ordinateur, deux au plus sur un téléphone
    if (this.Q.lite === 1) { const C = this.renderer.capabilities, most = Math.min(2, C.getMaxAnisotropy()); C.getMaxAnisotropy = () => most; }
    const S = this.renderer.shadowMap, shadows = S.render;
    S.render = (lights, scene, camera) => {
      shadows.call(S, lights, scene, camera);
      if (scene === this.scene && this.csm && this.renderer.getRenderTarget() === this.csm.atlas) this.renderer.setRenderTarget(this._both ? this.mv.rt : this.rtScene);
    };
  }

  _buildTargets() {
    this.shared.uExpoL = { value: 1 };
    this.shared.tAmb = { value: null };   // carte d'ambiance (js/atmosphere.js)
    const rt = this.rtScene = new THREE.WebGLRenderTarget(4, 4, { samples: this.Q.msaa, depthBuffer: true, resolveDepthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.type = 'UNSIGNED_INT_2_10_10_10_REV';   // sans constante three.js : le nom WebGL est repris tel quel
    rt.texture.internalFormat = 'RGB10_A2';
    this.rtHalo = this.target(4, 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rtEye = this.target(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  }

  _buildPasses() {
    this.photo = new PhotoCamera();
    this.temporal = { jitter: () => false, snowfall: 0 };   // réglé par weather.js ; sans effet ici
    this.grade = new Grade(this);
    this.compositeMat = { uniforms: { uDebug: { value: 0 } } };   // les outils de mise au point la cherchent
    const T = () => ({ value: new THREE.Vector2() });
    this.peint = ANIME && this.Q.paint ? new PaintedLens(this) : null;      // rayons peints et flou du fond : Haute et Ultra du style animé
    this.halo = this.pass(BLOOM_FRAG, { tSrc: { value: this.rtScene.texture }, uTexel: T() });
    this.eye = this.pass(EYE_FRAG, { tSrc: { value: this.rtHalo.texture }, uKey: { value: 0.18 }, uMix: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.finalMat = this.pass(FINAL_FRAG, {
      tSrc: { value: this.rtScene.texture }, tHalo: { value: this.rtHalo.texture }, tGrade: { value: this.grade.texture }, tEye: { value: this.rtEye.texture },
      uTexel: T(), uWhite: { value: this.white }, uAspect: { value: 1.78 }, uVig: { value: 0.28 }, uFrameN: { value: 0 }, uSharp: { value: 0.35 }, uFast: { value: 0 }, ...(ANIME && finalU), ...(this.peint && this.peint.u),
    }, { vertexShader: FINAL_VERT, defines: this.peint ? { PEINT: 1 } : {} });
    this.grid = new THREE.PlaneGeometry(2, 2, 24, 24).deleteAttribute('normal');   // mêmes attributs que le triangle de prepareShaders : un seul programme
  }

  attachAtmosphere(atmo) {
    this.atmo = atmo; this.ctx.atmo = atmo;
    this.fogUniforms = atmo.fogUniforms();
    atmo.dome.traverse((o) => { o.renderOrder += 100; });   // ciel après les objets opaques : seulement là où rien ne le cache
    this.scene.add(atmo.dome);
  }

  prepare(mat, opts = {}) {
    const own = mat.onBeforeCompile, ownKey = mat.customProgramCacheKey;
    if (this.csm) this.csm.setupMaterial(mat);
    const csmHook = this.csm ? mat.onBeforeCompile : null;
    mat.userData.prepared = true;
    const air = ANIME || (opts.air && this.Q.lite === 1), lit = ANIME ? !opts.leaf && !opts.flat : opts.lit;      // style animé : toute matière passe par l'éclairage peint
    mat.defines = Object.assign(mat.defines || {}, { VR_LITE: 1 }, air ? { VR_AIR: 1 } : {}, air && opts.leaf ? { VR_LEAF: 1 } : {}, air && opts.flat ? { VR_FLATS: 1 } : {});
    mat.onBeforeCompile = (shader, renderer) => {
      if (csmHook) csmHook.call(mat, shader, renderer);
      if (own && own !== csmHook) own.call(mat, shader, renderer);
      Object.assign(shader.uniforms, this.shared, this.fogUniforms);
      shader.uniforms.uCamWorldG = this.shared.uCamWorld;
      this.surface.patch(shader);
      // `gMotion` (déplacement d'un sommet animé) ne sert qu'au moteur complet
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvec3 gMotion = vec3(0.0);' + (air ? '\nuniform mat4 uCamWorldG;\n' + DEPTH_READ + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL + RELIEF_GLSL + AIR_VARY : ''));
      if (air) shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + AIR_VERT);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + (air ? AIR_VARY : '') + DEPTH_READ + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL + ENCODE_GLSL)
        .replace('#include <envmap_physical_pars_fragment>', ENV_LITE)
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT_LITE)
        .replace('#include <lights_physical_fragment>', (air && lit ? objectLit(opts.lit) : '') + '\n#include <lights_physical_fragment>')
        .replace('#include <opaque_fragment>', (air ? 'outgoingLight = outgoingLight * vAirT + vAirL.rgb;' : 'outgoingLight *= cloudShadow(gWorldPos); outgoingLight = applyFog(outgoingLight, uCamPos, gWorldPos, gl_FragCoord.xy / uRes);') + '\n#include <opaque_fragment>')
        .replace(/}\s*$/, encodeTail(mat) + '\n}')
        // banc d'essai (js/perf.js) : la même forme d'une couleur unie, pour savoir ce que coûte sa matière
        .replace(/void main\(\)\s*{/, '$&\n#ifdef VR_FLAT\ngl_FragColor = vec4(0.3, 0.3, 0.3, 1.0); return;\n#endif\n');
    };
    mat.customProgramCacheKey = () => ownKey.call(mat) + '|' + this.surface.key() + '|lite' + (opts.transparent ? 't' : '');
    return mat;
  }

  prepareUnlit(mat) {
    mat.userData.prepared = true;
    const own = mat.onBeforeCompile;
    mat.defines = Object.assign(mat.defines || {}, { VR_LITE: 1 });
    mat.onBeforeCompile = (shader, renderer) => {
      if (own) own.call(mat, shader, renderer);
      shader.uniforms.uExpoL = this.shared.uExpoL;
      shader.fragmentShader = ENCODE_GLSL + shader.fragmentShader.replace(/}\s*$/, encodeTail(mat) + '\n}');
    };
    return mat;
  }

  addTransparent(obj) {
    obj.traverse((o) => {
      const m = o.material;
      if (m && m.isShaderMaterial && !m.userData.prepared) {
        m.userData.prepared = true;
        m.defines = Object.assign(m.defines || {}, { VR_LITE: 1 });
        m.uniforms.uExpoL = this.shared.uExpoL;
        m.fragmentShader = ENCODE_GLSL + m.fragmentShader.replace(/}\s*$/, encodeTail(m) + '\n}');
        m.needsUpdate = true;
      }
    });
    return super.addTransparent(obj);
  }

  resize() {
    if (this.stereo) return;      // le casque impose sa taille
    const w = Math.max(2, this.canvas.clientWidth || window.innerWidth), h = Math.max(2, this.canvas.clientHeight || window.innerHeight);
    // l'écran d'un téléphone a bien plus de points qu'il n'en faut : la sortie est plafonnée comme la scène, le navigateur l'étire (plus de
    // points dans la passe finale n'ajoutent aucun détail, et elle coûte alors autant que la scène quand la résolution baisse)
    const dpr = Math.min(window.devicePixelRatio || 1, this.Q.maxDpr, Math.sqrt(this.Q.maxPx / (w * h)));
    this.cssW = w; this.cssH = h;
    this.outW = Math.round(w * dpr); this.outH = Math.round(h * dpr);
    this.renderer.setSize(this.outW, this.outH, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._applyScale(true);
  }

  _applyScale(force) {
    const k = this.scale * Math.min(1, Math.sqrt((this.stereo ? this.stereo.px : this.Q.maxPx) / (this.outW * this.outH)));
    const W = Math.max(2, Math.round(this.outW * k)), H = Math.max(2, Math.round(this.outH * k));
    if (!force && W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.shared.uRes.value.set(W, H);
    this.rtScene.setSize(W, H);
    this.rtHalo.setSize(Math.max(2, W >> 2), Math.max(2, H >> 2));
    if (this.peint) this.peint.setSize(W, H);
    if (this.mv && this.stereo) this.mv.setSize(W, H);
    this.haloLost = true;   // taille changée : contenu perdu, à refaire dès cette image (sinon un éclair sombre)
    this.halo.uniforms.uTexel.value.set(1.5 / W, 1.5 / H);
    this.finalMat.uniforms.uTexel.value.set(1 / W, 1 / H);
    this.finalMat.uniforms.uAspect.value = W / H;
    Object.assign(this.ctx, { W, H, outW: this.outW, outH: this.outH });
    if (this.csm) this.csm.updateFrustums();
    if (force) this.cut = true;
  }

  /** Exposition de l'image à venir, d'après le ciel ; elle s'adapte en une demi-seconde, tout de suite à un changement de plan. */
  _expose(dt) {
    const A = this.atmo;
    let k = this.manualExposure > 0 ? this.manualExposure : 1;
    if (!(this.manualExposure > 0) && A) {
      const x = exposureFor(meanLuminance({ sun: LUM(A.lightColor) * A.lightIntensity, y: A.lightDir.y, sky: LUM(A.u.uCloudAmb.value), cover: A.cur && A.cur.cover }));
      k = x.k;
      this.eye.uniforms.uKey.value = x.key;
      const old = this._expo;
      if (old && !this.cut) k = old * Math.pow(k / old, 1 - Math.exp(-dt * 2));
      this._expo = k;
    }
    this.shared.uExpoL.value = k * this.exposureComp;
    if (ANIME) animeExpose(this.shared.uExpoL.value);
  }

  render(dt) {
    const r = this.renderer, cam = this.camera, ctx = this.ctx;
    this.time += dt;
    r.info.reset();
    if (this.autoScale) this.dynres.begin();
    if (this.csm) this.csm.update();
    this._camera(dt);
    ctx.dt = dt; ctx.frame = this.frame; ctx.cut = this.cut;
    for (const f of this.frameHooks) if (!(this.stereo && f.perEye)) f(ctx);
    this._expose(dt);
    if (!ANIME) this.grade.update(dt, this.cut);
    if (this.stereo) { this._stereo(dt); return; }
    if (this.peint) { if (this.atmo) this.peint.prepare(cam, skyNow(), this.atmo.sunDir || this.atmo.lightDir, this.photo); else this.peint.off(); }
    // toute la scène en une passe (les ombres sont dessinées juste avant par three.js)
    r.shadowMap.needsUpdate = true;
    cam.layers.enable(0); cam.layers.enable(1);
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.csm ? this.csm.atlas : this.rtScene);
    r.render(this.scene, cam);
    if (this.peint) this.peint.draw();
    // halo et mesure de l'image : une image sur deux et une sur six ; à cette échelle, le retard ne se voit pas
    if (ctx.cut || this.haloLost || this.frame % 2 === 0) { this.draw(this.halo, this.rtHalo); this.haloLost = false; }
    this._eyeT = (this._eyeT || 0) + dt;
    if (!ANIME && (ctx.cut || this.frame % 6 === 0)) {
      this.eye.uniforms.uMix.value = ctx.cut ? 1 : 1 - Math.exp(-this._eyeT * 1.6);
      this._eyeT = 0;
      this.draw(this.eye, this.rtEye);
    }
    this.finalMat.uniforms.uFrameN.value = this.frame;
    this.finalMat.uniforms.uFast.value = this.fast;
    const M = this._fsMesh, tri = M.geometry;
    M.geometry = this.grid; this.draw(this.finalMat, null); M.geometry = tri;
    this.dynres.end();
    this.cut = false;
    this.frame++;
    this._trackFps(dt);
  }

  /** Casque (js/vr.js) : s = { w, h, px (taille du rendu d'un œil et son plafond), rate (images par seconde), view (VRView), safe (mode prudent : sans antialiasage) } ;
   *  null : retour à l'écran. */
  setStereo(s) {
    const was = this.stereo;
    this.stereo = s;
    if (s && this.peint) this.peint.off();
    this.finalMat.uniforms.uFast.value = 0;                 // pas de traits de vitesse dans un casque : ils gêneraient le regard
    this.finalMat.uniforms.uVig.value = s ? 0 : 0.28;      // assombrir les coins de chaque œil se verrait au milieu de l'image
    if (s) {
      // le navigateur du Quest peut se figer quand s'ajoutent antialiasage, ombres refaites à chaque image et relectures de la carte graphique
      // (défaut signalé à Meta) : au casque, pas de mesure de temps, la cadence fait foi
      if (!was) { this.dynres.end(); this.dynres.blind = true; }
      if (!was && s.safe) { this.rtScene.samples = 0; this.rtScene.dispose(); }
      // un Quest 3 tient 55 à 65 images par seconde sur 72 quelle que soit la résolution, et le casque comble l'écart : on ne vise donc que 48,
      // et jamais moins de 77 %, car une image floue se voit bien plus dans un casque
      if (!was) { this._screen = this.dynres.gov; this.dynres.gov = new ScaleGovernor(1000 / 48, 0.77); this.scale = 1; }
      this.outW = s.w; this.outH = s.h;
      this._applyScale(true);
      if (!was) this._startMultiview();
    } else if (was) {
      if (this.mv) this.mv.stop();
      this.dynres.blind = false;
      if (this.rtScene.samples !== this.Q.msaa) { this.rtScene.samples = this.Q.msaa; this.rtScene.dispose(); }
      this.dynres.gov = this._screen; this.dynres.gov.reset(); this.scale = 1;
      this.renderer.setRenderTarget(null);
      this.resize();
    }
  }

  /** Les deux yeux en une passe, si le navigateur sait faire (js/multiview.js) ; seulement avec mv=1 dans l'adresse : jamais essayée
   *  sur un vrai casque, elle compile une trentaine de programmes de plus à l'entrée, pendant que le casque attend sa première image. */
  _startMultiview() {
    const q = globalThis.location ? new URLSearchParams(location.search).get('mv') : null;
    if (this.mv === undefined) {
      this.mv = q === '1' ? Multiview.make(this, true) : null;
      if (this.mv) {
        // halo et image finale : les mêmes, qui lisent une couche. Uniformes partagés : un réglage vaut pour les deux
        const two = (m, frag, opts) => { const c = this.pass(frag, {}, Object.assign({ defines: { MV_SRC: 1 } }, opts)); Object.assign(c.uniforms, m.uniforms, { tSrc: { value: this.mv.texture }, uEye: { value: 0 } }); return c; };
        this.halo2 = two(this.halo, BLOOM_FRAG); this.final2 = two(this.finalMat, FINAL_FRAG, { vertexShader: FINAL_VERT });
      }
    }
    if (this.mv) this.mv.start(this.W, this.H);
  }

  /** Casque : dessine la scène des deux yeux d'un coup, avec les ombres ; faux : à faire œil par œil. */
  _bothEyes() {
    const M = this.mv, V = this.stereo.view, r = this.renderer;
    if (!M || V.eyes.length !== 2 || !M.ready()) return false;
    this.camera.layers.enable(0); this.camera.layers.enable(1);
    r.shadowMap.needsUpdate = true;
    for (const f of this.frameHooks) if (f.perEye) f(this.ctx);      // une seule fois, pour la tête
    this._both = true; const ok = M.draw(this.scene, this.camera, V.eyes, this.csm && this.csm.atlas); this._both = false;
    return ok;
  }

  /** La même image pour chaque œil : ombres, exposition et systèmes sont communs, la scène et l'image finale sont dessinées deux fois. */
  _stereo(dt) {
    const r = this.renderer, ctx = this.ctx, S = this.shared, V = this.stereo.view, M = this._fsMesh, tri = M.geometry, head = this.camera;
    r.setClearColor(0x000000, 0);
    this._eyeT = (this._eyeT || 0) + dt;
    this.finalMat.uniforms.uFrameN.value = this.frame;
    const both = this._bothEyes(), halo = both ? this.halo2 : this.halo, last = both ? this.final2 : this.finalMat;
    V.eyes.forEach((eye, i) => {
      const cam = eye.cam;
      if (both) halo.uniforms.uEye.value = last.uniforms.uEye.value = i;
      else {
        this.camera = cam;                                    // les systèmes « par œil » (lumières) lisent la caméra du moteur
        S.uProj.value.copy(cam.projectionMatrix); S.uInvProj.value.copy(cam.projectionMatrixInverse);
        S.uView.value.copy(cam.matrixWorldInverse); S.uCamWorld.value.copy(cam.matrixWorld);
        S.uViewProjNJ.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); S.uViewProj.value.copy(S.uViewProjNJ.value);
        S.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
        if (this.csm) this.csm.eye(cam);
        for (const f of this.frameHooks) if (f.perEye) f(ctx);
        cam.layers.enable(0); cam.layers.enable(1);
        r.shadowMap.needsUpdate = i === 0;
        r.setRenderTarget(i === 0 && this.csm ? this.csm.atlas : this.rtScene);
        r.render(this.scene, cam);
      }
      if (V.check) V.check('scène');
      this.draw(halo, this.rtHalo);
      if (V.check) V.check('halo');
      if (i === 0 && !ANIME && (ctx.cut || this.frame % 6 === 0)) {
        this.eye.uniforms.uMix.value = ctx.cut ? 1 : 1 - Math.exp(-this._eyeT * 1.6);
        this._eyeT = 0;
        this.draw(this.eye, this.rtEye);
      }
      const T = V.target, q = eye.rect;
      T.viewport.set(q.x, q.y, q.width, q.height);
      M.geometry = this.grid; this.draw(last, T); M.geometry = tri;
      if (V.check) V.check('image finale');
      // compteur et annonces : après l'image finale, ni exposés ni étalonnés
      const auto = r.autoClear; r.autoClear = false;
      r.render(V.scene, cam);
      if (V.check) V.check('compteur');
      r.autoClear = auto;
    });
    this.camera = head;
    this.haloLost = false;
    this.dynres.end();
    this.cut = false;
    this.frame++;
    this._trackFps(dt);
  }
}

/** Le moteur de cette qualité. */
export function createEngine(canvas, name) {
  const q = settings(name);
  return q && q.lite ? new LiteEngine(canvas, name) : new Engine(canvas, name);
}
