/* Virtual Ride 3D Réaliste — l'objectif et la pellicule : reçoit ctx.tColor (outW × outH, linéaire, exposée) et dessine l'écran. Dans
   l'ordre de la lumière : profondeur de champ (dof.js), flou de mouvement (motion.js), halo (bloom.js) et soleil dans l'objectif
   (flare.js), puis en une seule passe : distorsion (caméra embarquée), aberration chromatique, vignettage naturel en cos⁴, exposition
   locale (local.js), étalonnage et courbe de tons (grade.js), grain et tramage. Tout suit la caméra physique (engine.photo). La qualité
   moyenne garde le halo, le soleil, l'étalonnage, le vignettage et le grain. */
import { EXPOSURE_GLSL } from './exposure.js';
import { Bloom } from './bloom.js';
import { DepthOfField } from './dof.js';
import { MotionBlur } from './motion.js';
import { Grade, GRADE_GLSL } from './grade.js';
import { LocalExposure, LOCAL_GLSL, LOCAL_SIZE } from './local.js';
import { SunFlare, FLARE_GLSL } from './flare.js';
import { SENSOR_H } from './photo.js';
import { Planche } from './planche.js';

const FINAL_FRAG = EXPOSURE_GLSL + GRADE_GLSL + FLARE_GLSL + /* glsl */`
#ifdef FULL
${LOCAL_GLSL}
#endif
uniform sampler2D tColor, tBloom;
uniform float uTimeE, uDistort, uTan, uAspect, uIso, uBloom;
uniform vec3 uWhite;
varying vec2 vUv;
uint pcg(uint v) { v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d) * 2.0;   // 0 au centre, 1 dans les coins
  vec2 uv = vUv;
#ifdef FULL
  if (uDistort > 0.0) uv = 0.5 + d * (1.0 + uDistort * r2) / (1.0 + uDistort);
  // aberration chromatique latérale : nulle au centre, moins d'un pixel et demi dans les coins (1080p)
  vec2 ca = d * r2 * 0.0011;
  vec3 c = vec3(textureLod(tColor, uv + ca, 0.0).r, textureLod(tColor, uv, 0.0).g, textureLod(tColor, uv - ca, 0.0).b);
#else
  vec3 c = textureLod(tColor, uv, 0.0).rgb;
#endif
  c = mix(c, textureLod(tBloom, uv, 0.0).rgb, uBloom);
#ifdef FULL
  c *= localGain(c, uv);
#endif
  c += sunFlare(uv);
  // vignettage naturel d'un objectif : cos⁴ de l'angle de champ, corrigé en partie par la caméra
  float t2 = dot(d * vec2(uAspect, 1.0), d * vec2(uAspect, 1.0)) * 4.0 * uTan * uTan;
  c *= mix(1.0, 1.0 / ((1.0 + t2) * (1.0 + t2)), 0.35) * (1.0 - 0.10 * r2 * r2);
  c = grade(max(c * uWhite, 0.0));
  // grain : plus fort quand la sensibilité monte, dans les demi-teintes, absent des noirs et des blancs ; puis tramage triangulaire
  uvec2 q = uvec2(gl_FragCoord.xy);
  uint h = pcg(q.x + pcg(q.y + pcg(uint(uTimeE * 60.0))));
  float n1 = float(h & 0xffffu) / 65535.0, n2 = float(h >> 16u) / 65535.0, tri = n1 + n2 - 1.0;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  float iso = uIso * exp2(-exposureEV());
  c += tri * (0.006 * (1.0 + 0.3 * clamp(log2(iso / 6.0), 0.0, 5.0)) * 4.0 * l * (1.0 - l) + 1.0 / 255.0);
  gl_FragColor = vec4(c, 1.0);
}
`;

export class Lens {
  constructor(engine) {
    const own = engine.Q.own || {};
    this.engine = engine; this.fond = own.flouFond !== 0; this.vitesse = own.flouVitesse !== 0;      // flous que le joueur peut couper
    const full = engine.Q.level >= 1, expo = engine.temporal.exposure;
    // petites images calculées au même moment, chacune dans sa zone : mesures de l'image nette, puis étages flous du halo
    const mesures = this.mesures = full ? new Planche(engine, ['tuiles', 'local', 'soleil', 'proche']) : null;
    this.flous = new Planche(engine, [...Array.from({ length: Bloom.levels(engine) - 2 }, (_, i) => 'halo' + (i + 2)), full ? 'local' : 'soleil']);
    this.bloom = new Bloom(engine, this.flous);
    this.grade = new Grade(engine);
    this.flare = new SunFlare(engine, mesures || this.flous);
    if (full) {
      this.dof = new DepthOfField(engine, mesures);
      this.motion = new MotionBlur(engine, engine.temporal.rt.textures[1], mesures);
      this.local = new LocalExposure(engine, expo, mesures, this.flous);
    }
    this.final = engine.pass(FINAL_FRAG, Object.assign({
      tColor: { value: null }, tBloom: { value: this.bloom.texture }, tGrade: { value: this.grade.texture },
      uDistort: { value: 0 }, uTan: { value: 0.5 }, uAspect: { value: 1.78 }, uIso: { value: 1 }, uBloom: { value: 0.045 }, uWhite: { value: engine.white },
    }, full ? this.local.uniforms : {}, expo.uniforms, this.flare.uniforms), full ? { defines: { FULL: 1 } } : {});
  }

  setSize(outW, outH) {
    this.flous.setSize(Object.assign(this.bloom.setSize(outW, outH), this.local ? { local: LOCAL_SIZE } : { soleil: [1, 1] }));
    if (this.mesures) {
      this.mesures.setSize({ tuiles: this.motion.setSize(outW, outH), proche: this.dof.setSize(outW, outH), local: LOCAL_SIZE, soleil: [1, 1] });
    }
    this.flare.seen = false;   // sa planche est neuve : la visibilité du soleil n'a plus de passé
    this.final.uniforms.uAspect.value = outW / outH;
  }

  render(ctx) {
    const E = this.engine, P = E.photo, u = this.final.uniforms;
    this.grade.update(ctx.dt, ctx.cut);
    let tex = ctx.tColor;
    if (this.mesures) {
      if (this.fond) this.dof.start(tex, P);
      if (this.dof.active) this.mesures.draw(this.dof.tile, 'proche');
      if (this.vitesse) this.mesures.draw(this.motion.tile, 'tuiles');
      this.mesures.draw(this.local.coef, 'local');
      this.flare.render(ctx.tColor, ctx.cut);
    }
    if (this.dof) {
      if (this.dof.active) tex = this.dof.finish(tex);
      if (this.vitesse && !ctx.cut) tex = this.motion.render(tex);
    }
    this.bloom.start(tex);
    this.bloom.reduce();
    if (this.local) this.flous.draw(this.local.smooth, 'local'); else this.flare.render(ctx.tColor, ctx.cut);
    this.bloom.finish();
    u.tColor.value = tex;
    u.uDistort.value = P.distort;
    u.uTan.value = SENSOR_H / (2 * P.focal);
    u.uIso.value = P.iso(0);
    E.draw(this.final, null);
  }
}
