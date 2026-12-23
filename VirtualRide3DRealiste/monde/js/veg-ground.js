/* Virtual Ride 3D Réaliste — ce que l'herbe sait du sol. Deux textures suivent la caméra :
   - la carte du sol : les tuiles fines du terrain, dessinées vues de dessus par la carte graphique avec le shader du sol lui-même
     (js/mat-ground.js) ; elle donne l'altitude, la densité et la hauteur d'herbe, la couleur exacte du sol (l'herbe s'y raccorde sans
     limite visible) et la normale. Redessinée quand la caméra a avancé, ou quand une tuile arrive ;
   - la carte des passages : l'air poussé par les coureurs couche l'herbe un instant, les pieds du public l'écrasent. Un petit calcul par
     image, où l'état précédent se relève peu à peu. */
import * as THREE from 'three';
import { GROUND_SHADE } from './mat-ground.js';
import { grassHeight } from './veg-rules.js';

const VERT = /* glsl */`
attribute vec4 aW0;
attribute vec4 aW1;
attribute vec3 aTint;
attribute vec3 aGeo;
attribute vec4 aVeg;          // hauteur d'herbe (m), distance à la route (m), sous l'eau, densité propre au couvert
uniform vec4 uMapV;           // coin (x, z), côté (m), altitude de référence
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec4 vW0;
varying vec4 vW1;
varying vec3 vTint;
varying vec2 vLoc;
varying vec2 vMUv;
varying float vCav;
flat varying float vStripe;
flat varying float vMLayer;
varying vec4 vVeg;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWPos = w.xyz; vWNorm = normal; vW0 = aW0; vW1 = aW1; vTint = aTint; vStripe = aGeo.x; vCav = aGeo.y; vMLayer = -1.0;
  vLoc = position.xz + mod(modelMatrix[3].xz, 480.0); vMUv = vec2(0.5); vVeg = aVeg;
  // vu de dessus ; la profondeur garde le point le plus haut (les jupes des tuiles restent dessous)
  gl_Position = vec4((w.xz - uMapV.xy) / uMapV.z * 2.0 - 1.0, clamp((uMapV.w - w.y) / 2000.0, -0.99, 0.99), 1.0);
}`;
const FRAG = /* glsl */`
precision highp float;
precision highp sampler2DArray;
uniform vec4 uMapV;
uniform float uHalfV;
varying vec4 vVeg;
layout(location = 1) out vec4 oCol;
layout(location = 2) out vec4 oNor;
#include <common>
${GROUND_SHADE}
void main() {
  groundShade();
  float road = vVeg.y - uHalfV, soil = clamp(vW0.w * 1.4 + vW1.x + vW1.y + vW1.z + vW1.w * 0.7, 0.0, 1.0);
  float dens = clamp(vW0.x * 1.15 + vW0.y * 0.95 + vW0.z * 0.30, 0.0, 1.0) * (1.0 - soil * 0.85) * vVeg.w;
  // la bordure n'est pas une ligne : touffes qui avancent plus ou moins sur les graviers
  float n = vnoise(vWPos.xz * 1.7) * 0.6 + vnoise(vWPos.xz * 0.45) * 0.7;
  dens *= smoothstep(0.25, 0.95, road - 0.45 * n) * (1.0 - smoothstep(0.2, 0.6, vVeg.z));
  gl_FragColor = vec4(vWPos.y - uMapV.w, dens, vVeg.x, vW0.y / max(0.05, vW0.x + vW0.y));
  oCol = vec4(gAlb, clamp(vW0.z * 1.3, 0.0, 1.0));
  oNor = vec4(normalize(vWNorm).xz * 0.5 + 0.5, clamp(road / 8.0, 0.0, 1.0), 1.0);
}`;

const WAKE = 256, WAKE_M = 72, STAMPS = 32;
const WAKE_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tPrev;
uniform vec4 uShift;                 // décalage de la fenêtre (uv), relèvement de l'image : air, pas
uniform vec4 uStamp[${STAMPS}];      // x, z (m, dans la fenêtre), poussée de l'air, écrasement
uniform vec4 uDirS[${STAMPS}];       // direction de marche, rayon (m)
uniform int uCount;
void main() {
  vec2 q = vUv + uShift.xy;
  vec4 p = q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? vec4(0.0) : texture2D(tPrev, q);
  p.xy *= uShift.z; p.z *= uShift.w;
  vec2 P = vUv * ${WAKE_M.toFixed(1)};
  for (int i = 0; i < ${STAMPS}; i++) {
    if (i >= uCount) break;
    vec2 d = P - uStamp[i].xy; float l = length(d), r = uDirS[i].z;
    if (l > r) continue;
    float k = 1.0 - l / r; k = k * k * (3.0 - 2.0 * k);
    // l'air s'écarte du coureur et suit sa marche
    vec2 push = (d / max(l, 0.15) * 0.8 + uDirS[i].xy * 0.7) * uStamp[i].z * k;
    if (dot(push, push) > dot(p.xy, p.xy)) p.xy = push;
    p.z = max(p.z, uStamp[i].w * smoothstep(0.0, 0.5, k));
  }
  gl_FragColor = p;
}`;

export class VegGround {
  /** size : côté de la carte (m), px : pixels. */
  constructor(world, size, px) {
    this.world = world; this.size = size; this.px = px;
    const E = this.engine = world.engine, U = world.terrain.material;
    this.rt = new THREE.WebGLRenderTarget(px, px, { count: 3, type: THREE.FloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rt.textures[1].type = THREE.HalfFloatType; this.rt.textures[2].type = THREE.UnsignedByteType;
    this.rt.textures[0].minFilter = this.rt.textures[0].magFilter = THREE.NearestFilter;   // hauteurs : interpolées par le shader de l'herbe
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.cam = new THREE.PerspectiveCamera();
    this.meshes = new Map();
    this.map = new THREE.Vector4(1e9, 1e9, size, 0);
    // mêmes réglages que le sol visible
    const L = world.landscape, u = world.atmo.u, C = (h) => new THREE.Color(h);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending,
      uniforms: {
        uMapV: { value: this.map }, uHalfV: { value: L.roadHalf }, uGA: { value: world.tex.ground.A }, uGB: { value: world.tex.ground.B }, uMacro: { value: world.terrain.macro },
        uSunDirG: u.uLightDir, uWet: u.uWet, uSnow: u.uSnow, uRainT: u.uRain, uTimeT: u.uTime, uTree: { value: L.P.treeLine }, uSnowLine: { value: L.P.snowLine }, uForestFar: { value: 1e5 },
        uRowDir: { value: new THREE.Vector2(L.bio.rowDir[0], L.bio.rowDir[1]) }, uVineRow: { value: C('#2f4a1c') }, uLavender: { value: C('#5d4a8c') },
      },
    });
    this.names = []; for (const [k, v] of Object.entries(window.B3D.Landscape.COVER)) this.names[v] = k;
    this.tile = (ev, slot) => { if (slot.level === 0) { if (ev === 'add') this._add(slot); else this._remove(slot); } };
    world.terrain.onTile(this.tile);
    this.dirty = false; this.wet = -1;
    // passages
    const w = () => E.target(WAKE, WAKE);
    this.wake = [w(), w()]; this.wakeO = new THREE.Vector2(1e9, 1e9);
    this.stamp = Array.from({ length: STAMPS }, () => new THREE.Vector4()); this.sdir = Array.from({ length: STAMPS }, () => new THREE.Vector4());
    this.wakeMat = E.pass(WAKE_FRAG, { tPrev: { value: null }, uShift: { value: new THREE.Vector4() }, uStamp: { value: this.stamp }, uDirS: { value: this.sdir }, uCount: { value: 0 } });
    this._q = {};
    /** Uniformes à joindre à un matériau qui lit ces cartes. */
    this.uniforms = { tVGH: { value: this.rt.textures[0] }, tVGC: { value: this.rt.textures[1] }, tVGN: { value: this.rt.textures[2] }, uMapV: { value: this.map }, tWake: { value: this.wake[0].texture }, uWakeO: { value: new THREE.Vector3(0, 0, WAKE_M) } };
  }

  _add(slot) {
    const d = slot.data, src = slot.mesh.geometry, n = src.attributes.position.count, V = d.seg + 1, veg = new Float32Array(n * 4), half = this.world.landscape.roadHalf;
    for (let k = 0; k < V * V; k++) {
      const c = this.names[d.cover[k]];
      veg[k * 4] = grassHeight(c, d.roadD[k] - half, d.H[k]); veg[k * 4 + 1] = Math.min(50, d.roadD[k]); veg[k * 4 + 2] = d.under[k] ? 1 : 0;
      veg[k * 4 + 3] = c === 'SHOULDER' ? 1.9 : c === 'BED' || c === 'SAND' || c === 'SNOW' ? 0 : c === 'ROCK' ? 0.5 : 1;
    }
    // la géométrie partage les tampons du terrain : seul aVeg est neuf
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'aW0', 'aW1', 'aTint', 'aGeo']) g.setAttribute(k, src.attributes[k]);
    g.setAttribute('aVeg', new THREE.BufferAttribute(veg, 4)); g.setIndex(src.index);
    g.setDrawRange(0, (V - 1) * (V - 1) * 6);
    g.boundingSphere = src.boundingSphere;
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix.copy(slot.mesh.matrix); m.matrixWorld.copy(slot.mesh.matrix);
    m.userData = { x: d.x0, z: d.z0, s: d.size };
    this.meshes.set(slot, m); this.scene.add(m); this.dirty = true;
  }

  _remove(slot) {
    const m = this.meshes.get(slot); if (!m) return;
    this.scene.remove(m); this.meshes.delete(slot);
    // ne libère que ce qui n'appartient pas au terrain
    for (const k of ['position', 'normal', 'aW0', 'aW1', 'aTint', 'aGeo']) m.geometry.deleteAttribute(k);
    m.geometry.setIndex(null); m.geometry.dispose();
  }

  update(dt, camera) {
    const p = camera.position, S = this.size, M = this.map, st = S / this.px, u = this.world.atmo.u;
    const cx = M.x + S / 2, cz = M.y + S / 2, far = Math.max(Math.abs(p.x - cx), Math.abs(p.z - cz)), wet = u.uWet.value + u.uSnow.value * 2;
    this.wait = (this.wait || 0) - dt;
    if (far > 6 || (this.dirty && this.wait < 0) || Math.abs(wet - this.wet) > 0.04) {
      const gh = this.world.terrain.heightAt(p.x, p.z);
      this.wet = wet; this.dirty = false; this.wait = 0.4;
      // coin calé sur les pixels : la carte ne frémit pas quand elle avance
      M.set(Math.round((p.x - S / 2) / st) * st, Math.round((p.z - S / 2) / st) * st, S, gh === null ? p.y : Math.round(gh));
      for (const m of this.meshes.values()) { const d = m.userData; m.visible = d.x < M.x + S && d.x + d.s > M.x && d.z < M.y + S && d.z + d.s > M.y; }
      this.cam.position.set(M.x + S / 2, M.w + 60, M.y + S / 2); this.cam.updateMatrixWorld();
      const r = this.engine.renderer, old = r.getRenderTarget(), auto = r.autoClear, cl = r.getClearAlpha();
      r.autoClear = true; r.setClearAlpha(0); r.setRenderTarget(this.rt); r.render(this.scene, this.cam);
      r.setClearAlpha(cl); r.autoClear = auto; r.setRenderTarget(old);
    }
    if (this.world.Q.lite !== 1) this._wake(dt, p);   // sur téléphone, l'herbe ne garde pas la trace des passages
  }

  // coureurs et public proches ; aucune allocation
  _wake(dt, p) {
    const W = this.world, st = WAKE_M / WAKE, ox = Math.round((p.x - WAKE_M / 2) / st) * st, oz = Math.round((p.z - WAKE_M / 2) / st) * st, m = this.wakeMat.uniforms, O = this.wakeO, q = this._q;
    let n = 0;
    const list = W.riders && W.riders.list;
    if (list) for (let i = 0; i < list.length && n < STAMPS; i++) {
      const o = list[i]; W.path.sample(o.s, q);
      const x = q.x + q.rx * (o.lat || 0) - ox, z = q.z + q.rz * (o.lat || 0) - oz;
      if (x < -4 || z < -4 || x > WAKE_M + 4 || z > WAKE_M + 4) continue;
      const v = Math.min(1, Math.max(0, o.v || 0) / 14);
      this.stamp[n].set(x, z, 0.9 * v, 0); this.sdir[n++].set(q.tx, q.tz, 2.2 + 1.8 * v, 0);
    }
    const crowd = W.roadside && W.roadside.crowd;
    if (crowd) for (let i = 0; i < crowd.length && n < STAMPS; i++) {
      const c = crowd[i], x = c.x - ox, z = c.z - oz;
      if (x < 0 || z < 0 || x > WAKE_M || z > WAKE_M) continue;
      this.stamp[n].set(x, z, 0.35, 1); this.sdir[n++].set(0, 0, 0.7, 0);
    }
    m.uCount.value = n;
    m.uShift.value.set((ox - O.x) / WAKE_M, (oz - O.y) / WAKE_M, Math.exp(-dt * 1.7), Math.exp(-dt * 0.12));
    O.set(ox, oz);
    this.wake.reverse();
    m.tPrev.value = this.wake[1].texture;
    this.engine.draw(this.wakeMat, this.wake[0]);
    this.uniforms.tWake.value = this.wake[0].texture; this.uniforms.uWakeO.value.set(ox, oz, WAKE_M);
  }

  dispose() {
    for (const s of [...this.meshes.keys()]) this._remove(s);
    this.rt.dispose(); this.mat.dispose(); for (const w of this.wake) w.dispose(); this.wakeMat.dispose();
  }
}
