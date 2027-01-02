/* Virtual Ride 3D Réaliste — l'air par beau temps :
   - poussières et pollens en suspension : quelques milliers de grains autour de la caméra, portés par les rafales, qui ne brillent que
     dans le soleil (ombres en cascade et relief) et surtout à contre-jour ;
   - ondulation thermique : au ras du sol, loin devant, l'air chaud dévie la lumière ; une passe redessine l'image opaque légèrement
     déformée, seulement quand il fait chaud et que le soleil est haut. */
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { DEPTH_READ } from './gbuffer.js';
import { SHADOW_GLSL } from './shadows.js';
import { WIND_GLSL } from './atmosphere.js';
import { tier } from './quality.js';

const COUNT = [700, 2200, 4000], LIGHT = [240, 500];

const DUST_VERT = NOISE + WIND_GLSL + SHADOW_GLSL + /* glsl */`
uniform vec3 uCamPos, uLightDir, uLightColor, uDriftA;
uniform vec2 uRes;
uniform float uTimeA, uDust;
varying vec4 vC;
void main() {
  const vec3 BOX = vec3(26.0, 7.0, 26.0);
  float rnd = fract(position.x * 71.7 + position.z * 13.1);
  vec3 p = position * BOX + uDriftA * (0.6 + 0.8 * rnd);
  p += vec3(sin(uTimeA * 0.7 + rnd * 50.0), sin(uTimeA * 0.5 + rnd * 91.0) * 0.6, cos(uTimeA * 0.6 + rnd * 37.0)) * 0.35;
  vec3 c = uCamPos - BOX * vec3(0.5, 0.42, 0.5);
  p = c + mod(p - c, BOX);
  p.y += windGust(p.xz) * 0.6;
  vec3 v = p - uCamPos; float d = length(v);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float cs = dot(v / d, uLightDir), g = 0.76;
  float ph = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * cs, 1.5)) + 0.035;
  float px = mix(0.0006, 0.0022, rnd * rnd) * projectionMatrix[1][1] * uRes.y * 0.5 / max(d, 0.1), size = clamp(px, 1.4, 7.0);
  float a = min(1.0, px * px / (size * size)) * smoothstep(0.5, 1.6, d) * smoothstep(12.0, 6.0, d) * uDust;
  a *= a > 0.0 ? reliefShadow(p) * csmShadowFast(mv.xyz) : 0.0;
  vC = vec4(uLightColor * vec3(1.0, 0.96, 0.86) * ph * 3.0, a);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size;
  if (a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const DUST_FRAG = /* glsl */`
varying vec4 vC;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(1.0, 0.2, r));
}
`;

const HEAT_FRAG = NOISE + DEPTH_READ + /* glsl */`
uniform sampler2D tOpaque;
uniform float uHeat;
varying vec2 vUv;
void main() {
  vec3 rd = normalize(worldPos(vUv, 1.0) - uCamPos);
  // rayons rasants seulement : ils traversent longtemps l'air chaud du sol
  float graze = exp(-max(-rd.y - 0.004, 0.0) * 55.0) * exp(-max(rd.y, 0.0) * 130.0);
  float z = linZ(vUv), s = uHeat * graze * smoothstep(45.0, 260.0, min(z, 2000.0));
  if (s < 0.03) discard;
  float az = atan(rd.x, -rd.z);
  vec2 q = vec2(az * 420.0, rd.y * 900.0 - uTimeE * 2.6);
  vec2 o = vec2(vnoise(q) - 0.5, vnoise(q * vec2(0.6, 1.3) + 31.0) - 0.5) + 0.5 * vec2(vnoise(q * 2.3 + 7.0) - 0.5, vnoise(q * 2.1 + 57.0) - 0.5);
  o *= s * vec2(0.0017, 0.0036) * vec2(uRes.y / uRes.x, 1.0) * uProj[1][1] * 0.55;
  // ne pas ramener un objet proche dans le lointain
  if (linZ(vUv + o) < min(z, 2000.0) * 0.5) o = vec2(0.0);
  gl_FragColor = vec4(textureLod(tOpaque, vUv + o, 0.0).rgb, 1.0);
}
`;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Air {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, u = world.atmo.u, n = tier(world.Q, COUNT, LIGHT, null, { pluie: true });
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.U = { uTimeA: { value: 0 }, uDust: { value: 0 }, uDriftA: { value: new THREE.Vector3() }, uHeat: { value: 0 } };
    const dust = this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: Object.assign({ uLightDir: u.uLightDir, uLightColor: u.uLightColor, uGust: u.uGust }, E.shared, E.csm.uniforms, this.U), defines: { CSM_CASCADES: E.csm.cascades },
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    dust.renderOrder = 9;
    const heat = this.heat = world.Q.level > 0 ? new THREE.Mesh(E._fsMesh.geometry, E.pass(HEAT_FRAG, this.U, { transparent: true })) : null;
    if (heat) heat.renderOrder = -20;    // avant toute autre transparence : elle repart de l'image opaque
    for (const m of [dust, heat]) if (m) { m.frustumCulled = false; m.visible = false; E.addTransparent(m); }
  }

  /** T : température (°C) ; rain, wet : 0 à 1. */
  update(dt, camera, T, rain, wet) {
    const A = this.world.atmo, U = this.U, sy = A.sunDir.y, dry = (1 - Math.min(1, rain * 5)) * (1 - wet), clear = 1 - smooth(0.7, 0.92, A.cur.cover);
    U.uTimeA.value += dt;
    U.uDriftA.value.x += A.wind.x * 0.35 * dt; U.uDriftA.value.z += A.wind.y * 0.35 * dt; U.uDriftA.value.y -= 0.03 * dt;
    // grains : plus nombreux au printemps et en été, absents l'hiver et par temps humide
    U.uDust.value = dry * clear * smooth(-0.02, 0.08, sy) * smooth(4, 16, T);
    this.dust.visible = U.uDust.value > 0.02;
    // air chaud : soleil haut, sol sec, plus de 23 °C, peu de vent
    U.uHeat.value = dry * clear * smooth(22, 32, T) * smooth(0.45, 0.8, sy) * (1 - 0.6 * smooth(4, 10, A.wind.length()));
    if (this.heat) this.heat.visible = U.uHeat.value > 0.05;
  }

  dispose() { this.dust.geometry.dispose(); this.dust.material.dispose(); if (this.heat) this.heat.material.dispose(); }
}
