/* Virtual Ride 3D Réaliste — les deux yeux du casque en une seule passe (OVR_multiview2). La carte graphique reçoit la scène une fois et la dessine
   dans deux couches d'une même texture : moitié moins d'appels de dessin, de tris et de tuiles à ouvrir.
     - Tout l'éclairage se calcule dans le repère de la tête : ombres, lampes, brume et matières n'ont pas à connaître l'œil. Seule la place à l'écran en
       dépend, et toutes les places du projet passent par `projectionMatrix` : ce mot devient, dans les shaders de cette passe, la matrice
       « tête → image de l'œil » (`eyeMatrix`). Aucune matière n'a de version à elle ; les reflets sont ceux que verrait un œil au milieu du front.
     - three.js choisit le programme d'un matériau d'après l'espace de couleur de la cible : la cible en porte un à elle, linéaire comme l'autre, et
       chaque matériau garde ainsi ses deux programmes. Le texte est retouché au moment où le pilote le reçoit (`eyeSource`).
     - Les programmes se compilent pendant que le casque est encore servi par deux passes ; au moindre refus du pilote, il le reste.
   L'antialiasage d'une cible à deux couches demande l'extension OCULUS_multiview (navigateur des Quest et Pico) : sans elle, deux passes nettes valent
   mieux qu'une passe en escalier. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { setAsideEmpty } from './perf.js';

const SPACE = 'mv-lineaire';

/** Texte d'un shader pour cette passe. vertex : shader de sommets (sinon de pixels). */
export function eyeSource(src, vertex) {
  if (!src.startsWith('#version 300 es')) return src;
  const cut = src.indexOf('\n') + 1, head = src.slice(0, cut), body = src.slice(cut);
  if (!vertex) return head + '#define MULTIVIEW\n' + body;
  // les #extension viennent avant tout le reste ; la déclaration des vues, après eux
  const lines = body.split('\n'); let at = 0; lines.forEach((l, i) => { if (/^\s*#extension/.test(l)) at = i + 1; });
  lines.splice(at, 0, 'layout(num_views = 2) in;', 'layout(std140) uniform MvEyes { highp mat4 mvEye[2]; };', '#define MULTIVIEW', '#define projectionMatrix mvEye[gl_ViewID_OVR]');
  return head + '#extension GL_OVR_multiview2 : require\n' + lines.join('\n').replace(/^\s*uniform (highp )?mat4 projectionMatrix;\s*$/m, '');
}

const _m = new THREE.Matrix4();
/** Repère de la tête → image d'un œil. head, eye : caméras à jour ; le calcul se fait en double précision, loin de l'origine compris. */
export function eyeMatrix(head, eye, out = new THREE.Matrix4()) { return out.multiplyMatrices(eye.projectionMatrix, _m.multiplyMatrices(eye.matrixWorldInverse, head.matrixWorld)); }

/** Ce que ce navigateur permet : 'net' (antialiasage), 'brut' (sans), ou '' (pas de multiview). */
export function multiviewLevel(gl) {
  if (!gl.getExtension('OVR_multiview2')) return '';
  const o = gl.getExtension('OCULUS_multiview');
  return o && o.framebufferTextureMultisampleMultiviewOVR ? 'net' : 'brut';
}

export class Multiview {
  /** engine : moteur léger ; force : accepte une passe sans antialiasage (essais). null si le navigateur ne sait pas faire. */
  static make(engine, force) { const l = multiviewLevel(engine.gl); return l === 'net' || (l && force) ? new Multiview(engine, l) : null; }

  constructor(engine, level) {
    this.engine = engine; this.level = level;
    this.state = 'off';                                    // off → build → on, ou lost (refusé par le pilote : deux passes jusqu'à la fin)
    const S = THREE.ColorManagement.spaces;
    if (!S[SPACE]) THREE.ColorManagement.define({ [SPACE]: Object.assign({}, S[THREE.LinearSRGBColorSpace]) });
    const rt = this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
    rt.isXRRenderTarget = true; rt.texture.colorSpace = SPACE;
    /** Les deux couches, pour le halo et l'image finale (sampler2DArray). */
    this.texture = new THREE.ExternalTexture(null); this.texture.isDataArrayTexture = true;
    this.eyes = new Float32Array(32);
    this.pose = new THREE.Matrix4();
    const gl = engine.gl, send = gl.shaderSource;
    gl.shaderSource = (s, src) => send.call(gl, s, engine.renderer.getRenderTarget() === rt ? eyeSource(src, gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER) : src);
  }

  get on() { return this.state === 'on'; }

  /** Taille d'un œil. */
  setSize(w, h) {
    if (this.w === w && this.h === h && this.fb) return;
    this.w = w; this.h = h;
    if (this.state === 'on' || this.state === 'build') this._target();
  }

  _target() {
    const E = this.engine, gl = E.gl, r = E.renderer, { w, h } = this, ovr = gl.getExtension('OVR_multiview2'), ms = gl.getExtension('OCULUS_multiview'), samples = this.level === 'net' ? E.Q.msaa : 0;
    this._free();
    const tex = (format, filter) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, w, h, 2);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, filter);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.color = tex(gl.RGB10_A2, gl.LINEAR); this.depth = tex(gl.DEPTH_COMPONENT24, gl.NEAREST);
    const fb = this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    for (const [at, t] of [[gl.COLOR_ATTACHMENT0, this.color], [gl.DEPTH_ATTACHMENT, this.depth]]) {
      if (samples > 1) ms.framebufferTextureMultisampleMultiviewOVR(gl.FRAMEBUFFER, at, t, 0, samples, 0, 2);
      else ovr.framebufferTextureMultiviewOVR(gl.FRAMEBUFFER, at, t, 0, 0, 2);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (!this.ubo) { this.ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferData(gl.UNIFORM_BUFFER, 128, gl.DYNAMIC_DRAW); }
    r.resetState();                                        // three.js ne sait rien de ce qui vient d'être lié
    this.rt.setSize(w, h); this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h);
    r.setRenderTargetFramebuffer(this.rt, fb);
    this.texture.sourceTexture = this.color;
    if (!ok) this._lose('cible refusée');
  }

  _free() { const gl = this.engine.gl; if (this.fb) { gl.deleteFramebuffer(this.fb); gl.deleteTexture(this.color); gl.deleteTexture(this.depth); this.fb = null; } }

  _lose(why) { console.warn(trad('Casque : une passe par œil (') + why + ')'); this.stop(); this.state = 'lost'; }

  /** Entrée dans le casque : prépare la cible et lance la compilation ; `ready` dira quand s'en servir. */
  start(w, h) {
    if (this.state === 'lost') return;
    this.w = w; this.h = h; this.state = 'build';
    this._target();
    if (this.state !== 'build') return;
    const E = this.engine, r = E.renderer, was = r.getRenderTarget();
    const restore = setAsideEmpty(E.scene);
    r.setRenderTarget(this.rt); r.compile(E.scene, E.camera); r.setRenderTarget(was);
    restore();
    this.wait = 0;
  }

  /** À chaque image : la passe unique est-elle prête ? */
  ready() {
    if (this.state !== 'build') return this.state === 'on';
    if (this.wait++ % 10) return false;
    const gl = this.engine.gl, all = this.engine.renderer.info.programs, L = all.filter((p) => p.cacheKey.includes(SPACE)), fails = (p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS);
    if (!L.length || !L.every((p) => p.isReady())) return false;
    // un maillage de réserve, jamais dessiné (instances sans couleur…), a un programme fautif à une vue aussi : seul compte ce que cette passe abîme
    const bad = L.find((p) => { if (!fails(p)) return false; const k = p.cacheKey.replace(SPACE, THREE.LinearSRGBColorSpace), one = all.find((q) => q.cacheKey === k); return !one || !fails(one); });
    if (bad) { this._lose(trad('shader refusé, ') + [bad.program, ...(gl.getAttachedShaders(bad.program) || [])].map((x, i) => (i ? gl.getShaderInfoLog(x) : gl.getProgramInfoLog(x)) || '').join(' ').slice(0, 300)); return false; }
    this.state = 'on'; this.first = true;
    this.engine.rtScene.dispose();                         // la cible à une couche ne sert plus : sa mémoire est rendue
    return true;
  }

  /** Sortie du casque. */
  stop() { if (this.state !== 'lost') this.state = 'off'; this._free(); }

  /** Dessine la scène pour les deux yeux ; shadows : la cible des ombres, posée d'emblée (js/lite.js). Rend faux si le pilote a refusé. */
  draw(scene, head, eyes, shadows) {
    const E = this.engine, gl = E.gl, r = E.renderer;
    for (let i = 0; i < 2; i++) eyeMatrix(head, eyes[i].cam, this.pose).toArray(this.eyes, i * 16);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.eyes);
    if (this.first) while (gl.getError()) { /* erreurs d'avant */ }
    r.setRenderTarget(shadows || this.rt);
    r.render(scene, head);
    if (this.first) { this.first = false; const e = gl.getError(); if (e) { this._lose('erreur ' + e); return false; } }
    // la profondeur n'est jamais relue : inutile de la sortir des tuiles
    r.setRenderTarget(this.rt); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    return true;
  }
}
