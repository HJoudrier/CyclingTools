/* Virtual Ride 3D Réaliste — précipitations, air et état du sol :
   - pluie : des traînées fines autour de la caméra, dans la direction de la vitesse des gouttes vue du coureur (on roule dans la pluie :
     elle vient de face) ; chacune réfracte l'image derrière elle, prend la lumière du ciel et celle du phare la nuit ;
   - neige : des flocons de tailles variées qui tombent en tourbillonnant, emportés par les rafales ;
   - rideaux : au-delà, la pluie et la neige lointaines sont des nappes plein écran, coupées par la profondeur de la scène ;
   - air (js/sky-air.js) : poussières et pollens dans les rayons du soleil, air qui ondule au-dessus du sol chaud ; brume du matin et
     altitude du fond de vallée pour js/atmosphere.js ;
   - sol : la route et les prés se mouillent sous la pluie (sombres et brillants, flaques, ondes des gouttes) puis sèchent en
     quelques minutes ; la neige blanchit peu à peu les prés, les arbres et les bords de route, puis fond.
   Avec PaceYourRide, la pluie (mm/h), la température, l'humidité et la chaussée mouillée viennent de la météo de la course ; seule, la vue
   suit le temps choisi (paramètre wx de l'adresse). */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { animeU } from './anime.js';
import { NOISE } from './glsl.js';
import { DEPTH_READ } from './gbuffer.js';
import { SKY_LOOKUP } from './sky-lut.js';
import { WIND_GLSL } from './atmosphere.js';
import { Air } from './sky-air.js';
import { tier } from './quality.js';

const BOX = new THREE.Vector3(30, 16, 30);
const COUNT = [9000, 22000, 42000], LIGHT = [3500, 7000], PAINTED = [[2200, 4200], [5000, 6500]];   // PAINTED : style animé (Mobile et Portable, puis Haute et Ultra), moins de gouttes, plus longues

const LAMP = /* glsl */`
uniform vec3 uLampP, uLampD, uLampC;
// lumière du phare reçue au point p
vec3 lampAt(vec3 p) {
  vec3 l = p - uLampP; float d2 = dot(l, l) + 0.3;
  return uLampC * smoothstep(0.88, 0.99, dot(l / sqrt(d2), uLampD)) / d2;
}
`;

const VERT = NOISE + WIND_GLSL + LAMP + /* glsl */`
attribute vec4 aSeed;        // position dans la boîte (0..1), rang
uniform vec3 uCamP, uBox, uDrift, uVelRel;
uniform float uTimeP, uSnowMode, uAmount, uPx, uShutter;
varying float vA, vRnd;
varying vec2 vQ;
varying vec3 vLamp;
void main() {
  float rnd = fract(aSeed.w * 97.31);
  vec3 p = aSeed.xyz * uBox;
  // chute et dérive au vent, puis repli dans la boîte qui suit la caméra
  p += uDrift * (0.8 + 0.4 * rnd);
  if (uSnowMode > 0.5) {
    vec3 w = vec3(sin(uTimeP * (1.0 + rnd) + aSeed.w * 400.0), 0.4 * sin(uTimeP * 1.7 + rnd * 60.0), cos(uTimeP * (0.8 + rnd) + aSeed.w * 300.0));
    p += w * (0.3 + 0.8 * uGust.z);
  }
  vec3 c = uCamP - uBox * 0.5;
  p = c + mod(p - c, uBox);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float z = -mv.z;
  vec3 streak = (viewMatrix * vec4(uVelRel * (0.8 + 0.4 * rnd) * uShutter, 0.0)).xyz;
  float w;
  if (uSnowMode > 0.5) {
    w = mix(0.0045, 0.012, rnd * rnd)${ANIME ? ' * 1.7' : ''};
    float seen = max(w, 0.8 * uPx * z);
    vA = min(1.0, w / seen * 1.2);
    streak += vec3(0.0, 1.0, 0.0) * 1e-5;
    vec2 dir = normalize(streak.xy), side = vec2(-dir.y, dir.x);
    mv.xy += side * position.x * 2.0 * seen + dir * position.y * (2.0 * seen + length(streak.xy));
  } else {
    // goutte de 1 à 2 mm : jamais plus fine qu'un tiers de pixel, mais d'autant plus transparente
    w = ${ANIME ? 'mix(0.0016, 0.0036, rnd)' : 'mix(0.0007, 0.0014, rnd)'};
    float seen = max(w, ${ANIME ? '0.55' : '0.34'} * uPx * z);
    vA = pow(w / seen, 0.7);
    vec2 side = normalize(vec2(-streak.y, streak.x) + 1e-6);
    mv.xyz += vec3(side * position.x * 2.0 * seen, 0.0) + streak * position.y;
  }
  vQ = position.xy; vRnd = rnd;
  vA *= smoothstep(0.35, 1.3, z) * (1.0 - smoothstep(9.0, 15.0, z));
  vLamp = lampAt(p);
  gl_Position = projectionMatrix * mv;
  // assez de gouttes pour l'intensité demandée : les autres disparaissent
  if (aSeed.w > uAmount || z < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */`
uniform sampler2D tOpaque;
uniform vec2 uRes;
uniform vec3 uColP, uSunP;
uniform float uSnowMode, uOpacity;
varying float vA, vRnd;
varying vec2 vQ;
varying vec3 vLamp;
void main() {
  if (uSnowMode > 0.5) {
    vec2 q = vQ * 2.0;
    float r = length(q), a = ${ANIME ? 'smoothstep(1.0, 0.72, r)' : 'smoothstep(1.0, 0.35, r + 0.18 * sin(atan(q.y, q.x) * 6.0 + vRnd * 20.0))'};
    gl_FragColor = vec4(uColP + uSunP * 0.4 + vLamp * 0.8, a * vA * uOpacity);
  } else {
    ${ANIME ? '// coup de pinceau : fin en haut, plein en bas, d\'un seul ton\n    float x = vQ.x * 2.0, a = smoothstep(1.0, 0.7, abs(x) / (0.25 + 0.75 * (vQ.y + 0.5))) * smoothstep(0.5, 0.46, abs(vQ.y));' : 'float x = vQ.x * 2.0, a = (1.0 - x * x) * smoothstep(0.5, 0.15, abs(vQ.y));'}
    // une goutte est une petite lentille : elle montre, retourné, le paysage derrière elle, surtout le ciel
    vec2 uv = clamp(gl_FragCoord.xy / uRes + vec2(-x * 0.05, 0.10 + 0.10 * vRnd), vec2(0.002), vec2(0.998));
    #ifdef VR_LITE
    vec3 c = uColP * 1.15 + vLamp * 1.6;
    #else
    vec3 c = min(textureLod(tOpaque, uv, 0.0).rgb, vec3(8.0)) * 0.75 + uColP * 0.45 + vLamp * 1.6;
    #endif
    gl_FragColor = vec4(c, a * vA * uOpacity);
  }
}
`;

/** Plein écran ; le regard se tire de la matrice de projection, qui dépend de l'œil dans le casque (js/multiview.js). */
const CURTAIN_VERT = /* glsl */`
uniform mat4 uCamWorld;
varying vec2 vUv;
varying vec3 vRay;
void main() {
  vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0);
  mat4 M = projectionMatrix;
  vRay = mat3(uCamWorld) * (inverse(mat3(M[0].xyw, M[1].xyw, M[2].xyw)) * vec3(position.xy, 1.0));
}
`;

/* Pluie et neige lointaines : trois nappes de traînées (ou de flocons) à 16, 34 et 70 m, et de grands voiles à 250 et 900 m. */
const CURTAIN_FRAG = NOISE + DEPTH_READ + SKY_LOOKUP + /* glsl */`
uniform vec3 uColP, uDrift, uVelRel;${ANIME ? '\nuniform vec3 uAnHaz;' : ''}
uniform float uSnowMode, uAmount, uSunE, uTimeP, uPx;
varying vec2 vUv;
varying vec3 vRay;
void main() {
  vec3 rd = normalize(vRay);
  float z = linZ(vUv), hz = max(length(rd.xz), 0.05), dist = z >= SKY_Z ? 1e5 : z / max(-(uView * vec4(rd, 0.0)).z, 0.1);
  float az = atan(rd.x, -rd.z), tn = rd.y / hz, a = 0.0;
  // inclinaison apparente des traînées : vitesse vue du coureur, de côté
  vec2 lat = vec2(cos(az), sin(az));
  float lean = clamp(dot(uVelRel.xz, lat) / max(-uVelRel.y, 1.0), -1.5, 1.5);
  float fade = smoothstep(1.3, 0.5, abs(tn));
  for (int i = 0; i < 3; i++) {
    float r = 16.0 * pow(2.1, float(i)), vis = smoothstep(r * 0.8, r * 1.1, dist * hz);
    if (vis <= 0.0) continue;
    float y = tn * r + uCamPos.y, x = az * r - lean * (tn * r);
    if (uSnowMode > 0.5) {
      float cell = max(0.42, r * uPx * 9.0);
      vec2 p = vec2(x + dot(uDrift.xz, lat) + 0.4 * sin(uTimeP * 0.7 + y * 0.6), y - uDrift.y * 0.9) / cell, id = floor(p), f = fract(p) - 0.5;
      vec2 o = (h22(id + float(i) * 71.0) - 0.5) * 0.7;
      float s = max(0.011 / cell, 0.75 * uPx * r / cell);
      a += vis * smoothstep(s, s * 0.3, length(f - o)) * step(h12(id + 9.1), uAmount) * min(1.0, 0.02 / (s * cell)) * 0.8;
    } else {
      float w = max(0.05, r * uPx * 1.6), col = floor(x / w), rnd = h11(col + float(i) * 191.0);
      float ph = (y + uTimeP * 8.5 * (0.85 + 0.3 * rnd)) / 1.9 + rnd * 53.0, k = floor(ph);
      float on = step(h12(vec2(col, k) + float(i) * 31.0), uAmount * 0.55), t = fract(ph), xx = fract(x / w) - 0.5;
      a += vis * on * smoothstep(0.0, 0.12, t) * smoothstep(0.34, 0.2, t) * max(0.0, 1.0 - 9.0 * xx * xx) * 0.10;
    }
  }
  a *= fade;
  // voiles : averses qui passent au loin, plus denses par endroits
  float veil = 0.0;
  for (int i = 0; i < 2; i++) {
    float r = i == 0 ? 250.0 : 900.0;
    vec2 q = vec2(az * r + dot(uDrift.xz, lat) * 0.6 - lean * tn * r, tn * r * 0.16 + uTimeP * 0.4) / (r * 0.16);
    float n = smoothstep(0.42, 0.85, vnoise(q) * 0.65 + vnoise(q * vec2(3.1, 0.9) + 5.0) * 0.35);
    veil += n * smoothstep(r * 0.7, r * 1.3, dist * hz) * 0.17;
  }
  veil *= uAmount * exp(-max(tn, 0.0) * 5.0) * smoothstep(-0.35, -0.02, tn);
  vec3 far = ${ANIME ? 'uAnHaz * 1.1; veil *= 0.6' : 'skyLut(vec3(rd.x, 0.04, rd.z)) * uSunE'};
  float A = a + veil * (1.0 - a);
  if (A < 0.003) discard;
  gl_FragColor = vec4((uColP * a + far * veil * (1.0 - a)) / A, min(A, 0.9));
}
`;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Température (°C) plausible par beau temps quand la course ne la donne pas : saison, latitude, heure, altitude. */
export function fairTemperature(doy, lat, alt, sunY) {
  const s = Math.cos(2 * Math.PI * ((lat < 0 ? doy + 182.6 : doy) - 205) / 365.25), l = Math.min(1, Math.abs(lat) / 60);
  return 28 - 14 * l + (3 + 10 * l) * s + 10 * Math.max(0, sunY) - 6.5 * Math.max(0, alt) / 1000;
}

export class Weather {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, A = world.atmo;
    this.count = tier(world.Q, COUNT, ANIME ? PAINTED[0] : LIGHT, PAINTED[1], { pluie: true });
    this.u = A.u;
    this.wet = 0; this.snow = this.u.uSnow.value; this.rain = 0;
    this.env = null;
    this.raceK = 1;            // vitesse du temps de la course (js/bridge.js) : le sol sèche et la neige tombe à ce rythme
    const quad = new THREE.PlaneGeometry(1, 1, 1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    const seeds = new Float32Array(this.count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    const V = () => ({ value: new THREE.Vector3() }), F = (v) => ({ value: v }), C = () => ({ value: new THREE.Color(0, 0, 0) });
    this.uniforms = Object.assign({}, E.shared, {
      uCamP: V(), uBox: { value: BOX }, uDrift: V(), uVelRel: V(), uTimeP: F(0), uShutter: F(1 / 45), uPx: F(0.001),
      uSnowMode: F(0), uAmount: F(0), uColP: C(), uSunP: C(), uOpacity: F(0.35), uGust: this.u.uGust,
      uLampP: V(), uLampD: V(), uLampC: C(), uSkyLut: this.u.uSkyLut, uSunE: this.u.uSunE, uAnHaz: animeU.uAnHaz,
    });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    this.mesh.renderOrder = 11;
    this.curtain = new THREE.Mesh(E._fsMesh.geometry, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: CURTAIN_VERT, fragmentShader: CURTAIN_FRAG, transparent: true, depthWrite: false, depthTest: false,
    }));
    this.curtain.renderOrder = 10;
    for (const m of [this.mesh, this.curtain]) { m.frustumCulled = false; m.visible = false; E.addTransparent(m); }
    this.air = new Air(world);
    this._prev = new THREE.Vector3(); this._vel = new THREE.Vector3(); this._ring = 0; this._low = [];
  }

  /** Conditions de PaceYourRide : {rain (mm/h), T (°C), wet (0–1), rh (%)} ; now : sans transition. */
  setEnv(env, now) {
    this.env = env || null;
    if (now && env) {
      const r = Number(env.rain) || 0;
      this.rain = Math.min(1, r / 6);
      this.wet = Math.max(Number(env.wet) || 0, r > 0.1 ? 0.8 : 0);
    }
  }

  /** Altitude du fond de vallée autour de la caméra : un point du relief par image, le plus bas des 24 derniers. */
  _valley(cam) {
    const k = this._ring++ % 24, a = k * 2.4, r = 250 + 1500 * ((k * 0.618) % 1), T = this.world.terrain;
    const h = T && T.heightAt ? T.heightAt(cam.x + Math.cos(a) * r, cam.z + Math.sin(a) * r) : null;
    this._low[k] = Number.isFinite(h) ? h : null;
    let m = Infinity;
    for (const v of this._low) if (v !== null && v < m) m = v;
    return m < Infinity ? m : null;
  }

  update(dt, camera) {
    const A = this.world.atmo, u = this.u, env = this.env, cam = camera.position;
    // pluie et neige : d'après la course, ou d'après le temps affiché
    let rainT, snowing;
    if (env && Number.isFinite(env.rain)) {
      rainT = Math.min(1, env.rain / 6);
      snowing = rainT > 0.02 && (Number(env.T) <= 1 || A.state === 'neige');
    } else {
      rainT = A.state === 'orage' ? 0.9 : A.state === 'pluie' ? 0.55 : A.state === 'neige' ? 0.45 : 0;
      snowing = A.state === 'neige';
    }
    this.rain += (rainT - this.rain) * (1 - Math.exp(-dt / 8));
    // chaussée : mouillée vite sous la pluie, sèche en quelques minutes (plus vite au soleil)
    const rd = dt * Math.max(1, Math.min(60, Number(this.raceK) || 1));
    const wetT = env && Number.isFinite(env.wet) ? Math.max(env.wet, this.rain > 0.05 && !snowing ? 0.85 : 0) : (this.rain > 0.05 && !snowing ? 1 : 0);
    const kWet = wetT > this.wet ? rd / 20 : rd / (A.state === 'soleil' ? 180 : 320);
    this.wet += (wetT - this.wet) * Math.min(1, kWet);
    if (snowing) this.snow = Math.min(1, this.snow + rd / 70 * (0.3 + this.rain));
    else this.snow = Math.max(0, this.snow - rd / 400 * (Number(env && env.T) > 4 ? 2 : 1));
    u.uWet.value = this.wet;
    u.uRain.value = snowing ? 0 : this.rain;
    u.uSnow.value = Math.max(this.snow, this.world.snowBase || 0);
    // vallée, humidité du matin, phare : pour la brume
    A.valley = this._valley(cam);
    A.mistK = env && Number.isFinite(env.rh) ? smooth(60, 96, env.rh) : 0.75;
    const lamp = A.lamp = (this.world.riders && this.world.riders.lamp) || null;
    // vitesse de la caméra, lissée (un changement de plan ne compte pas)
    const v = this._vel, U = this.uniforms;
    const dx = cam.x - this._prev.x, dy = cam.y - this._prev.y, dz = cam.z - this._prev.z, k = 1 - Math.exp(-dt * 6);
    if (dt > 0 && dx * dx + dy * dy + dz * dz < 1600 * dt * dt) { v.x += (dx / dt - v.x) * k; v.y += (dy / dt - v.y) * k; v.z += (dz / dt - v.z) * k; }
    this._prev.copy(cam);
    this.air.update(dt, camera, env && Number.isFinite(env.T) ? env.T : fairTemperature(A.doy, A.lat, cam.y, A.sunDir.y), this.rain, this.wet);

    // particules
    const amount = this.rain;
    this.engine.temporal.snowfall = snowing && amount > 0.01 ? 1 : 0;
    this.mesh.visible = this.curtain.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    U.uTimeP.value += dt;
    U.uCamP.value.copy(cam);
    const w = A.wind, gust = 0.55 + 0.6 * u.uGust.value.z, fall = snowing ? 1.15 : 8.5;
    U.uDrift.value.x += w.x * gust * dt; U.uDrift.value.z += w.y * gust * dt; U.uDrift.value.y -= fall * dt;
    U.uVelRel.value.set(w.x * gust - v.x, -fall - v.y, w.y * gust - v.z);
    U.uSnowMode.value = snowing ? 1 : 0;
    U.uAmount.value = Math.min(1, amount * 1.1);
    U.uShutter.value = snowing ? 1 / 120 : ANIME ? 1 / 24 : 1 / 42;
    U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / this.engine.H;
    // les gouttes renvoient la lumière du ciel (gris), les flocons en renvoient plus
    U.uColP.value.copy(u.uCloudAmb.value).multiplyScalar(snowing ? 1.5 : 1.15).addScalar(u.uFlash.value * 1.5);
    if (ANIME) U.uColP.value.setFromVector3(animeU.uAnHaz.value).multiplyScalar(snowing ? 1.6 : 2.1);      // style animé : la couleur de la brume, plus claire qu'elle
    U.uSunP.value.copy(u.uLightColor.value).multiplyScalar(0.3);
    U.uOpacity.value = snowing ? 0.95 : (0.36 + 0.14 * amount) * (ANIME ? 1.7 : 1);
    const on = lamp && lamp.intensity > 0.5;
    U.uLampC.value.setScalar(on ? lamp.intensity * 0.05 : 0);
    if (on) { lamp.getWorldPosition(U.uLampP.value); lamp.target.getWorldPosition(U.uLampD.value).sub(U.uLampP.value).normalize(); }
    // la brume de pluie dans le brouillard
    u.uFogDensity.value += 0.00032 * amount * (snowing ? 2.0 : 1);
  }

  dispose() {
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.curtain.material.dispose();
    this.air.dispose();
    this.world.atmo.dispose();
  }
}
