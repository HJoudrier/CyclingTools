/* Virtual Ride 3D Réaliste — ombre longue portée du relief : le soir, une montagne à cinq kilomètres met toute la vallée à l'ombre, bien
   au-delà des cartes d'ombres. Le terrain chargé (± 8 km) est dessiné vu de dessus dans une carte d'altitudes ; un calcul en espace carte
   donne ensuite, pour chaque point, l'altitude sous laquelle le soleil est caché (et la largeur de la pénombre). Les matériaux n'ont
   plus qu'une lecture à faire. Refait seulement quand le soleil a tourné, que la caméra s'est éloignée ou que des tuiles sont arrivées. */
import * as THREE from 'three';

const N = 512, HALF = 8000;      // texels ; demi-côté (m)

export const RELIEF_GLSL = /* glsl */`
#ifndef VR_RELIEF
#define VR_RELIEF
uniform sampler2D tShRel;
uniform vec4 uShRel;             // xy : coin (m), z : 1 / côté, w : altitude de référence (m)
// part du soleil laissée par le relief au point wp (monde)
float reliefShadow(vec3 wp) {
  vec2 uv = (wp.xz - uShRel.xy) * uShRel.z;
  vec2 e = min(uv, 1.0 - uv);
  float k = smoothstep(0.0, 0.03, min(e.x, e.y));
  if (k <= 0.0) return 1.0;
  vec2 s = textureLod(tShRel, uv, 0.0).rg;
  return mix(1.0, smoothstep(-s.g, s.g, wp.y - uShRel.w - s.r), k);
}
#endif
`;

const MARCH = /* glsl */`
uniform sampler2D tH;
uniform vec3 uL;                 // vers le soleil (monde)
varying vec2 vUv;
void main() {
  vec2 dir = uL.xz / max(length(uL.xz), 1e-4);
  float slope = uL.y / max(length(uL.xz), 1e-4), H = -2.0e4, w = 4.0;
  for (int i = 0; i < 64; i++) {
    float d = 140.0 * pow(${(HALF * 1.2 / 140).toFixed(2)}, float(i) / 63.0);
    vec2 uv = vUv + dir * d / ${(2 * HALF).toFixed(1)};
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    vec2 h = textureLod(tH, uv, max(log2(d * 0.068 / ${(2 * HALF / N).toFixed(2)}), 0.0)).rg;
    float y = h.r / max(h.g, 1e-3) - d * slope - 5.0;
    if (h.g > 0.5 && y > H) { H = y; w = 3.0 + 0.006 * d; }
  }
  gl_FragColor = vec4(H, w, 0.0, 1.0);
}
`;

export class ReliefShadow {
  constructor(engine) {
    this.engine = engine;
    const rg = { format: THREE.RGFormat };
    this.rtH = engine.target(N, N, Object.assign({ depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }, rg));
    this.rtS = engine.target(N, N, rg);
    this.uniforms = { tShRel: { value: this.rtS.texture }, uShRel: { value: new THREE.Vector4(1e9, 1e9, 1 / (2 * HALF), 0) } };
    this.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 20000);
    this.cam.up.set(0, 0, 1);      // v de la texture = z du monde
    this.y0 = { value: 0 };
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uY0: this.y0 }, side: THREE.DoubleSide,
      vertexShader: 'uniform float uY0; varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y - uY0; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 1.0, 0.0, 1.0); }',
    });
    this.scene = new THREE.Scene();
    this.scene.overrideMaterial = this.mat;
    this.scene.matrixWorldAutoUpdate = false;
    this.march = engine.pass(MARCH, { tH: { value: this.rtH.texture }, uL: { value: new THREE.Vector3() } });
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.count = -1; this.last = 0;
    this.dir = new THREE.Vector3();
  }

  /** dir : vers le soleil ; now : sans attendre (changement de plan). */
  update(dir, now) {
    const E = this.engine, r = E.renderer, pos = E.camera.position;
    const T = E.scene.children.find((o) => o.name === 'terrain');
    if (!T) return;
    let sun = this.dir.angleTo(dir) > 0.004;
    if ((now || performance.now() - this.last > 1500) && (T.children.length !== this.count || Math.hypot(pos.x - this.at.x, pos.z - this.at.z) > 600)) {
      this.last = performance.now();
      this.count = T.children.length;
      this.at.copy(pos);
      this.y0.value = Math.round(pos.y);
      // la caméra regarde vers le bas ; x de l'image = x du monde retourné par « up » : la projection le remet à l'endroit
      const c = this.cam;
      c.position.set(pos.x, pos.y + 10000, pos.z);
      c.lookAt(pos.x, pos.y, pos.z);
      c.left = HALF; c.right = -HALF;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      T.updateMatrixWorld();         // des tuiles tout juste arrivées n'ont encore jamais été dessinées
      this.scene.children = T.children;
      const auto = r.shadowMap.needsUpdate, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), prev = r.getRenderTarget();
      r.shadowMap.needsUpdate = false;
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.rtH);
      r.clear(true, true, false);
      r.render(this.scene, c);
      r.setRenderTarget(prev);
      r.setClearColor(col, al);
      r.shadowMap.needsUpdate = auto;
      this.uniforms.uShRel.value.set(pos.x - HALF, pos.z - HALF, 1 / (2 * HALF), this.y0.value);
      sun = true;
    }
    if (!sun || this.count < 0) return;
    this.dir.copy(dir);
    this.march.uniforms.uL.value.copy(dir);
    E.draw(this.march, this.rtS);
    r.setRenderTarget(null);
  }

  dispose() { this.rtH.dispose(); this.rtS.dispose(); this.mat.dispose(); this.march.dispose(); }
}
