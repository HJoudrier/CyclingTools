/* Virtual Ride 3D Réaliste — miroir des lacs calmes (qualité Ultra). Les reflets calculés dans l'image (js/post/sl-trace.js) ne connaissent que
   ce que la caméra voit : le haut d'une montagne sorti du cadre, l'arrière d'un arbre manquent. Quand un lac calme est dans le champ, la scène
   est donc dessinée une seconde fois, en demi-résolution, depuis la caméra symétrique sous la surface de l'eau ; l'eau y lit son reflet, déformé
   par ses vagues (EAU_MIROIR, js/water-shader.js).
     - Un seul lac à la fois, le plus proche ; rien quand il est loin, hors du champ, gelé ou agité : l'eau reprend alors les reflets dans l'image.
     - Pas de plan de coupe : la terre entre la caméra symétrique et l'eau est vue par-dessous, donc par ses faces cachées, qui ne sont pas dessinées,
       et le plan proche est avancé vers la berge.
     - L'herbe et les petites plantes n'y sont pas ; les ombres sont celles que l'image vient de dessiner.
     - Si la carte graphique peine (résolution dynamique sous 77 %), le miroir s'efface pour une minute au moins. */
import * as THREE from 'three';

const FAR = 900;             // m : au-delà, un lac n'a pas de miroir
const CALM = [4, 6.5];       // m/s de vent : miroir entier, puis plus rien

/** Force du miroir (0 à 1) selon le vent U (m/s), le gel (0–1) et la distance du bord du lac (m). */
export function mirrorStrength(U, ice, dist) {
  const s = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (1 - s(CALM[0], CALM[1], U)) * (1 - s(0.1, 0.4, ice)) * (1 - s(FAR * 0.75, FAR, dist));
}

/** Caméra symétrique de `cam` par rapport au plan d'eau d'altitude y : même champ, image redressée. */
export function mirrorCamera(cam, y, near, out) {
  const e = cam.matrixWorld.elements, x = new THREE.Vector3(e[0], -e[1], e[2]), z = new THREE.Vector3(e[8], -e[9], e[10]), up = new THREE.Vector3().crossVectors(z, x);
  out.matrixAutoUpdate = false; out.matrixWorldAutoUpdate = false;
  out.matrixWorld.makeBasis(x, up, z).setPosition(e[12], 2 * y - e[13], e[14]);
  out.matrix.copy(out.matrixWorld); out.matrixWorldInverse.copy(out.matrixWorld).invert();
  out.fov = cam.fov; out.aspect = cam.aspect; out.near = near; out.far = cam.far;
  out.updateProjectionMatrix();
  return out;
}

const SWAP = ['uProj', 'uInvProj', 'uView', 'uCamWorld', 'uViewProj', 'uViewProjNJ', 'uCamPos', 'uRes', 'uJitter'];

export class LakeMirror {
  /** lakes : [{x, z, r, level}] ; hidden : () → objets à ne pas dessiner dans le miroir. */
  constructor(engine, lakes, hidden) {
    const E = this.engine = engine;
    this.lakes = lakes; this.hidden = hidden;
    this.cam = new THREE.PerspectiveCamera(); this.rest = 0; this.on = false;
    const depth = new THREE.DepthTexture(4, 4); depth.type = THREE.UnsignedIntType;
    this.rtScene = E.target(4, 4, { depthBuffer: true, depthTexture: depth });
    this.rtZ = E.target(4, 4, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt = E.target(4, 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    /** tMiroir : le reflet ; uMiroirVP : monde → image du miroir ; uMiroir : altitude du lac (m), force. */
    this.uniforms = { tMiroir: { value: this.rt.texture }, uMiroirVP: { value: new THREE.Matrix4() }, uMiroir: { value: new THREE.Vector2(0, 0) } };
    this._f = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere(); this._keep = {};
    for (const k of SWAP) this._keep[k] = E.shared[k].value.clone();
  }

  /** Le lac à refléter, ou null ; règle la force du miroir. */
  _choose(cam) {
    const E = this.engine, p = cam.position;
    if (E.scale < 0.77) this.rest = 60;
    this._f.setFromProjectionMatrix(this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let best = null, bd = FAR;
    for (const l of this.lakes) {
      const d = Math.max(0, Math.hypot(l.x - p.x, l.z - p.z) - l.r * 1.12);
      if (d >= bd || p.y < l.level + 0.3) continue;
      this._s.center.set(l.x, l.level, l.z); this._s.radius = l.r * 1.12;
      if (this._f.intersectsSphere(this._s)) { best = l; bd = d; }
    }
    this.dist = bd;
    const k = best && this.rest <= 0 ? mirrorStrength(this.wind || 0, this.ice || 0, bd) : 0;
    this.uniforms.uMiroir.value.set(best ? best.level : -1e6, k);
    return k > 0.01 ? best : null;
  }

  /** Appelé par le moteur, entre la composition et la passe transparente : les ombres de l'image sont prêtes. */
  render(ctx) {
    const E = this.engine, r = E.renderer, S = E.shared, main = E.camera;
    this.rest -= ctx.dt;
    const lake = this._choose(main);
    this.on = !!lake;
    if (!lake) return;
    const W = Math.max(2, ctx.W >> 1), H = Math.max(2, ctx.H >> 1);
    if (this.rt.width !== W || this.rt.height !== H) for (const t of [this.rtScene, this.rtZ, this.rt]) t.setSize(W, H);
    const cam = mirrorCamera(main, lake.level, Math.max(0.3, this.dist * 0.5), this.cam), K = this._keep, off = this.hidden().filter((o) => o && o.visible);
    for (const k of SWAP) K[k].copy(S[k].value);
    const near = S.uNear.value, far = S.uFar.value, lz = S.tLinZ.value, frox = E.fogUniforms.uFrox.value, fz = frox.z, cu = E.compositeMat.uniforms, src = cu.tColor.value, dz = E.linZMat.uniforms.tDepth;
    const use = (c) => { E.camera = c; if (E.csm) E.csm.eye(c); for (const f of E.frameHooks) if (f.perEye) f(ctx); };
    S.uProj.value.copy(cam.projectionMatrix); S.uInvProj.value.copy(cam.projectionMatrixInverse);
    S.uView.value.copy(cam.matrixWorldInverse); S.uCamWorld.value.copy(cam.matrixWorld);
    S.uViewProj.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); S.uViewProjNJ.value.copy(S.uViewProj.value);
    S.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); S.uRes.value.set(W, H); S.uJitter.value.set(0, 0);
    S.uNear.value = cam.near; S.uFar.value = cam.far;
    this.uniforms.uMiroirVP.value.copy(S.uViewProj.value);
    use(cam);
    for (const o of off) o.visible = false;
    cam.layers.set(0);
    r.shadowMap.needsUpdate = false;
    r.setRenderTarget(this.rtScene); r.setClearColor(0x000000, 0); r.clear(true, true, false);
    r.render(E.scene, cam);
    for (const o of off) o.visible = true;
    // profondeur, brume et ombre des nuages : la même composition que l'image, sans l'éclairage en espace écran ni la brume en volume
    const depth = dz.value;
    dz.value = this.rtScene.depthTexture; E.draw(E.linZMat, this.rtZ); dz.value = depth;
    S.tLinZ.value = this.rtZ.texture; cu.tColor.value = this.rtScene.texture; frox.z = 0;
    const was = ['uAOOn', 'uGIOn', 'uSSROn', 'uContactOn', 'uDebug'].map((k) => { const v = cu[k].value; cu[k].value = 0; return [k, v]; });
    E.draw(E.compositeMat, this.rt);
    for (const [k, v] of was) cu[k].value = v;
    S.tLinZ.value = lz; cu.tColor.value = src; frox.z = fz;
    for (const k of SWAP) S[k].value.copy(K[k]);
    S.uNear.value = near; S.uFar.value = far;
    use(main);
  }

  dispose() {
    this.rtScene.depthTexture.dispose();
    for (const t of [this.rtScene, this.rtZ, this.rt]) t.dispose();
  }
}
