/* Virtual Ride 3D Réaliste — l'objectif du style animé, sur PC (Haute, Ultra) : rayons de lumière peints et flou du fond aux plans télé.
   Le moteur léger ne relit pas la profondeur ; elle n'est résolue que pour les images qui en ont besoin (resolveDepthBuffer), et chaque effet
   tient en une passe réduite, que l'image finale (ANIME_FINAL, js/anime.js) pose elle-même :
     - rayons (un quart de la taille) : un éventail de coups de pinceau partant du soleil. Chaque pinceau garde un seul angle sur toute sa largeur et
       marche vers le soleil en comptant le ciel qu'il croise : les trouées entre les arbres et les crêtes deviennent des traits francs. À l'aube et
       le soir ils sont pleins ; de jour, il faut un écran percé (un sous-bois) pour les faire naître : un ciel ouvert n'en donne aucun ;
     - flou (une demi-taille) : disque ramassé en une fois, d'après la même caméra physique que le moteur complet (photo.js), un peu forcé comme le
       ferait un peintre. Un objet net ne bave jamais sur le fond ; un objet flou, devant, déborde sur ce qui est net.
   Rien n'est calculé quand rien ne se verrait : de nuit, sous les nuages, soleil dans le dos, et avec un objectif court (poursuite, vue cycliste). */
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Force des rayons, et part qui se voit sans écran percé. s : { el (hauteur du soleil, °), over (couche continue), storm, mist (brume du matin) } ; front :
 *  cosinus de l'angle entre le regard et le soleil. */
export function raysFor({ el = 40, over = 0, storm = 0, mist = 0 } = {}, front = 1) {
  const dawn = ss(-1.2, 2.5, el) * (1 - ss(11, 26, el)), day = 0.55 * ss(11, 26, el) * (1 - ss(52, 66, el));
  const k = (dawn * (0.85 + 0.15 * mist) + day) * (1 - Math.max(over, storm * storm)) * ss(0.12, 0.55, front);
  return { k: k < 0.02 ? 0 : k, open: dawn / Math.max(dawn + day, 1e-6) * 0.42 };
}

export const GAIN = 2.6, FLOOR = 0.0028;      // flou forcé ; cercle (part de la hauteur de l'image) en deçà duquel tout reste net

/** Cercle de confusion du style : (a, b) tels que diamètre = a − b / z, en part de la hauteur de l'image ; [0, 0] : image nette. Il naît de zéro au seuil. */
export function paintedCoc([a, b]) { const A = a * GAIN; if (A <= FLOOR) return [0, 0]; const k = (A - FLOOR) / a; return [a * k, b * k]; }

/** Profondeur linéaire (m) d'après le tampon de profondeur ; uDz : (proche, lointain). */
export const PEINT_DEPTH = /* glsl */`
uniform highp sampler2D tDepthL;
uniform vec2 uDz;
float peintZ(float d) { return uDz.x * uDz.y / max(uDz.y - d * (uDz.y - uDz.x), 1e-6); }
// rayon du flou à z mètres, t = (x, y) : x − y / z. Un peintre garde tout son sujet net : ici, des trois quarts aux cinq quarts de la mise au point
float peintCoc(vec2 t, float z) { float c = t.x - t.y / z; return c > 0.0 ? max(c - 0.22 * t.x, 0.0) * 1.28 : 0.8 * min(c + 0.34 * t.x, 0.0); }
`;

const RAYS_FRAG = PEINT_DEPTH + /* glsl */`
uniform vec2 uSunUv;
uniform float uAspect, uOpen;
varying vec2 vUv;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// part de ciel d'un pinceau : k : son rang sur n autour du soleil, r : distance du pixel au soleil (en hauteurs d'image)
float brush(float k, float n, float r) {
  float a = (k + 0.5) / n * 6.2831853 - 3.14159265; vec2 d = vec2(cos(a) / uAspect, sin(a)), p = uSunUv + d * r;      // le pixel ramené sur l'axe de son pinceau
  // du pixel vers le soleil, sans sortir de l'image
  vec2 t = mix(p / d, (p - 1.0) / d, step(d, vec2(0.0))); float m = min(min(r, 1.1), max(min(t.x, t.y), 0.0)), s = 0.0;
  for (int i = 0; i < STEPS; i++) s += step(0.9999995, textureLod(tDepthL, clamp(p - d * m * (float(i) + 0.75) / float(STEPS), 0.002, 0.998), 0.0).r);
  s /= float(STEPS);
  return mix(smoothstep(0.10, 0.90, 4.0 * s * (1.0 - s)), s, uOpen) * exp(-1.1 * m) * (0.62 + 0.38 * h1(k + n));
}
float fan(float a, float n, float r) {
  a = (a + 3.14159265) / 6.2831853 * n; float k = floor(a - 0.5), f = smoothstep(0.30, 0.70, a - 0.5 - k);      // bord du pinceau : net, mais sans escalier
  return mix(brush(mod(k, n), n, r), brush(mod(k + 1.0, n), n, r), f);
}
void main() {
  vec2 v = (vUv - uSunUv) * vec2(uAspect, 1.0); float r = length(v), a = atan(v.y, v.x);
  gl_FragColor = vec4(0.6 * fan(a, 64.0, r) + 0.4 * fan(a, 150.0, r));
}
`;

const BLUR_FRAG = PEINT_DEPTH + /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uCoc;          // rayon du flou (hauteurs d'image) = x − y / z ; négatif : devant la mise au point
uniform float uAspect, uMaxR, uPxR;      // plus grand rayon ; un pixel de sortie (hauteurs d'image)
varying vec2 vUv;
vec3 dec(vec3 e) { vec3 q = e * e; return q / max(1.0 - q, vec3(0.0154)); }
float coc(vec2 uv) { return clamp(peintCoc(uCoc, peintZ(textureLod(tDepthL, uv, 0.0).r)), -uMaxR, uMaxR); }
void main() {
  float c0 = coc(vUv), wb = 1e-3, wn = 0.0, cover = 0.0; vec3 s0 = min(dec(textureLod(tSrc, vUv, 0.0).rgb), vec3(8.0)), sb = s0 * 1e-3, sn = vec3(0.0);
  if (c0 > uPxR) { sb += s0; wb += 1.0; }
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * uMaxR, a = float(i) * 2.3999632;
    vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r; float c = coc(uv), on = smoothstep(r - 1.5 * uPxR, r + uPxR, abs(c));
    if (on <= 0.0) continue;
    vec3 s = min(dec(textureLod(tSrc, uv, 0.0).rgb), vec3(8.0)); on *= 1.0 + 0.6 * max(s.r, max(s.g, s.b));      // un reflet dessine son disque
    if (c > 0.0) { if (c0 > uPxR) on *= smoothstep(r - 1.5 * uPxR, r + uPxR, c0 + 0.35 * uMaxR * step(c, c0)); sb += s * on; wb += on; }
    else { on *= smoothstep(0.4 * uPxR, 1.4 * uPxR, -c); if (on <= 0.0) continue; sn += s * on; wn += on; cover += min(on, 1.0) * uMaxR * uMaxR / max(c * c, uPxR * uPxR); }
  }
  cover = clamp(1.4 * cover / float(TAPS), 0.0, 1.0); vec3 n = sn / max(wn, 1e-3);
  gl_FragColor = vec4(c0 > uPxR ? mix(sb / wb, n, cover) : cover > 0.01 ? n : sb / wb, cover);
}
`;

/** Lecture des deux effets par l'image finale : c, couleur décodée du pixel vUv. */
export const PEINT_FINAL = PEINT_DEPTH + /* glsl */`
uniform sampler2D tRays, tFlou;
uniform vec3 uRayC;
uniform vec4 uFlou;           // (x, y) : rayon du flou = x − y / z ; z : un pixel (hauteurs d'image) ; w : actif
vec3 peint(vec3 c, vec2 uv) {
  if (uFlou.w + uRayC.r < 1e-4) return c;
  float z = peintZ(texture(tDepthL, uv).r);
  if (uFlou.w > 0.5) { vec4 f = texture(tFlou, uv); c = mix(c, f.rgb, max(smoothstep(0.7 * uFlou.z, 2.2 * uFlou.z, abs(peintCoc(uFlou.xy, z))), f.a)); }
  // la lumière se pose sur le lointain et sur l'ombre ; le coureur, tout près, reste net et contrasté
  c += uRayC * (texture(tRays, uv).r * mix(0.25, 1.0, smoothstep(4.0, 55.0, z)) * (1.0 - 0.6 * min(dot(c, vec3(0.3, 0.6, 0.1)), 1.0)));
  return c;
}
`;

const _v = new THREE.Vector3(), _d = new THREE.Vector3();

export class PaintedLens {
  constructor(engine) {
    const E = this.engine = engine, best = E.Q.paint > 1, v2 = () => ({ value: new THREE.Vector2() });
    const D = this.depth = E.rtScene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.rtRays = E.target(4, 4, { type: THREE.UnsignedByteType, format: THREE.RedFormat }); this.rtFlou = E.target(4, 4);
    this.uDz = v2();
    this.rays = E.pass(RAYS_FRAG, { tDepthL: { value: D }, uDz: this.uDz, uSunUv: v2(), uAspect: { value: 1 }, uOpen: { value: 0 } }, { defines: { STEPS: best ? 16 : 11 } });
    this.blur = E.pass(BLUR_FRAG, { tDepthL: { value: D }, uDz: this.uDz, tSrc: { value: E.rtScene.texture }, uCoc: v2(), uAspect: { value: 1 }, uMaxR: { value: 0 }, uPxR: { value: 1 } }, { defines: { TAPS: best ? 44 : 28 } });
    /** Uniformes de l'image finale. */
    this.u = { tDepthL: { value: D }, uDz: this.uDz, tRays: { value: this.rtRays.texture }, tFlou: { value: this.rtFlou.texture }, uRayC: { value: new THREE.Vector3() }, uFlou: { value: new THREE.Vector4() } };
  }

  setSize(W, H) {
    this.rtRays.setSize(Math.max(2, W >> 2), Math.max(2, H >> 2)); this.rtFlou.setSize(Math.max(2, W >> 1), Math.max(2, H >> 1));
    this.rays.uniforms.uAspect.value = this.blur.uniforms.uAspect.value = W / H; this.blur.uniforms.uPxR.value = 2 / H; this.u.uFlou.value.z = 1 / H;
  }

  /** Avant la scène : ce que cette image demande. sky : { el, over, storm, mist, glow } (js/anime.js) ; sun : direction du soleil. */
  prepare(cam, sky, sun, photo) {
    const f = cam.getWorldDirection(_d), R = sky ? raysFor(sky, f.dot(sun)) : { k: 0, open: 0 }, [a, b] = paintedCoc(photo.cocTerms());
    this.k = R.k; this.on = a > 0;
    this.uDz.value.set(cam.near, cam.far);
    if (R.k) {
      _v.copy(sun).multiplyScalar(1e4).add(cam.getWorldPosition(this._p || (this._p = new THREE.Vector3()))).project(cam);
      this.rays.uniforms.uSunUv.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5); this.rays.uniforms.uOpen.value = R.open;
      this.u.uRayC.value.fromArray(sky.glow).multiplyScalar(0.78 * R.k);
    } else this.u.uRayC.value.set(0, 0, 0);
    this.u.uFlou.value.x = a / 2; this.u.uFlou.value.y = b / 2; this.u.uFlou.value.w = this.on ? 1 : 0;
    if (this.on) { const B = this.blur.uniforms; B.uCoc.value.set(a / 2, b / 2); B.uMaxR.value = clamp(a / 2 * 1.6, 4 * B.uPxR.value / 2, 0.03); }
    this.engine.rtScene.resolveDepthBuffer = this.on || this.k > 0;
  }

  /** Casque, ou aucun effet : l'image finale n'y touche pas. */
  off() { this.k = 0; this.on = false; this.u.uRayC.value.set(0, 0, 0); this.u.uFlou.value.w = 0; this.engine.rtScene.resolveDepthBuffer = false; }

  /** Après la scène : une passe par effet présent. */
  draw() { const E = this.engine; if (this.k) E.draw(this.rays, this.rtRays); if (this.on) E.draw(this.blur, this.rtFlou); }
}
