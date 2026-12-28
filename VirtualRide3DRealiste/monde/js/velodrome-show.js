/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le spectacle : ardeur du public d'après la course, présentation des coureurs dans la pénombre, faisceaux qui balaient la salle,
   confettis pour le vainqueur, flashs dans les tribunes, moto du keirin. Le pilote (js/bridge-piste.js) règle : excite (0 à 1), pack {x, z}, intro, party. */
import * as THREE from 'three';
import { drawn, named } from './velodrome-track.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BITS = 700;

export class Show {
  constructor(world) {
    this.world = world; const E = this.engine = world.engine;
    this.excite = 0.25; this.pack = null; this.intro = false; this.party = 0; this.dim = 1; this.t = 0; this.pulse = 0;
    this.lod = world.lod; this.group = world.group;
    this._beams(); this._flashes(); this._confetti();
    this._S = { excite: 0.2, focus: null, dim: 1 };
  }

  /** Faisceaux : cônes additifs, sans éclairer (la vraie lumière reste celle des rampes) ; ils s'effacent quand la salle est au jeu. */
  _beams() {
    const n = [6, 8, 12][this.lod], g = new THREE.CylinderGeometry(0.16, 1.9, 1, 14, 1, true); g.translate(0, -0.5, 0);
    const m = this.beamM = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } },
      vertexShader: 'attribute vec3 iC; varying float vY; varying vec3 vC, vN, vV; void main() { vY = -position.y; vC = iC; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vV = -p.xyz; vN = mat3(modelViewMatrix) * mat3(instanceMatrix) * vec3(position.x, 0.0, position.z); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uK; varying float vY; varying vec3 vC, vN, vV; void main() { float e = abs(dot(normalize(vN), normalize(vV))); float a = uK * pow(e, 2.2) * pow(1.0 - vY, 1.3) * smoothstep(0.0, 0.02, vY); gl_FragColor = vec4(vC * a, a); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const M = this.beams = new THREE.InstancedMesh(g, m, n), C = new Float32Array(n * 3), pal = [[1, 0.92, 0.75], [0.45, 0.65, 1], [1, 0.78, 0.3], [0.6, 0.85, 1]];
    for (let i = 0; i < n; i++) C.set(pal[i % 4], i * 3);
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 3)); M.frustumCulled = false;
    this.engine.addTransparent(M); this.group.add(M);
    this.src = Array.from({ length: n }, (_, i) => new THREE.Vector3((((i >> 1) + 0.5) / (n / 2) - 0.5) * 84, 15.2, i & 1 ? 13 : -13));
  }

  /** Flashs des téléphones : quelques points très brefs dans les gradins. */
  _flashes() {
    const N = 90, P = new Float32Array(N * 3), S = new Float32Array(N);
    const seats = this.world.hall.crowd.spots || [];
    for (let i = 0; i < N; i++) { const q = seats.length ? seats[(i * 7919) % seats.length] : [0, 5, 30]; P.set([q[0], q[1] + 1.5, q[2]], i * 3); S[i] = (i * 0.618034) % 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1));
    const m = this.flashM = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uK: { value: 0 }, uH: { value: 700 } },
      vertexShader: 'attribute float aS; uniform float uT, uK, uH; varying float vA; void main() { float p = floor(uT * 1.7 + aS * 13.0), r = fract(sin(p * 12.9 + aS * 311.0) * 4375.5), u = fract(uT * 1.7 + aS * 13.0); vA = step(1.0 - uK, r) * (1.0 - smoothstep(0.0, 0.10, u)); vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = vA > 0.0 ? clamp(uH * 0.5 / -q.z, 2.0, 60.0) : 0.0; }',
      fragmentShader: 'varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; float a = vA * exp(-dot(c, c) * 26.0); gl_FragColor = vec4(vec3(5.0, 5.2, 5.6) * a, a); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const o = new THREE.Points(g, m); o.frustumCulled = false; this.engine.addTransparent(o); this.group.add(o);
  }

  _confetti() {
    const g = new THREE.PlaneGeometry(0.05, 0.03), m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 }); this.engine.prepare(m, { air: true, lit: {} });
    const o = this.conf = new THREE.InstancedMesh(g, m, this.lod ? BITS : BITS / 2); o.visible = false; o.frustumCulled = false; o.castShadow = false;
    const c = new THREE.Color(), L = ['#ffd21f', '#e2182f', '#1f6fe0', '#ffffff', '#12b36a', '#ff7ab8'];
    this.bits = Array.from({ length: o.instanceMatrix.count }, (_, i) => { o.setColorAt(i, c.set(L[i % L.length])); return { p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), a: Math.random() * 6, w: 4 + Math.random() * 9, on: false }; });
    this.group.add(o);
  }

  /** Canons à confettis autour d'un point. */
  burst(x, y, z) {
    this.conf.visible = true; this.confT = 9;
    for (const b of this.bits) { const a = Math.random() * 6.283, r = 3 + Math.random() * 4; b.p.set(x + Math.cos(a) * r, y + 0.5, z + Math.sin(a) * r); b.v.set(-Math.cos(a) * 1.5 + (Math.random() - 0.5) * 4, 6 + Math.random() * 7, -Math.sin(a) * 1.5 + (Math.random() - 0.5) * 4); b.on = true; }
  }

  /** Bouffée d'enthousiasme (attaque, élimination…) : s'ajoute puis retombe. */
  cheer(k) { this.pulse = Math.max(this.pulse, k); }

  /** Moto du keirin : carénage, réservoir et moteur posés sur le vélo de son pilote (matrice du coureur). */
  derny(state) {
    if (!state) { if (this.moto) this.moto.visible = false; return; }
    if (!this.moto) this._moto();
    this.moto.visible = true; this.moto.matrix.copy(state.M); this.moto.matrixWorldNeedsUpdate = true;
  }
  _moto() {
    const G = this.moto = new THREE.Group(); G.matrixAutoUpdate = false;
    const mk = (c, r, k) => drawn(this.engine, `{ diffuseColor.rgb = vec3(${c}); hRough = ${r}; }`, null, { id: 'derny' + k });
    const red = mk('0.62, 0.03, 0.03', 0.22, 0), dark = mk('0.03, 0.03, 0.035', 0.5, 1), metal = mk('0.42, 0.42, 0.45', 0.3, 2);
    const put = (g, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(named(g), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; G.add(o); return o; };
    const tank = put(new THREE.CapsuleGeometry(0.105, 0.34, 6, 16), red, 0, 0.80, 0.14, Math.PI / 2 - 0.05); tank.scale.set(0.95, 1, 1.1);
    put(new THREE.BoxGeometry(0.15, 0.26, 0.24), dark, 0, 0.46, 0.13); for (let i = 0; i < 5; i++) put(new THREE.BoxGeometry(0.2, 0.012, 0.2), metal, 0, 0.56 + i * 0.026, 0.15);
    put(new THREE.CylinderGeometry(0.028, 0.034, 0.62, 12), metal, -0.11, 0.33, -0.2, Math.PI / 2);
    put(new THREE.BoxGeometry(0.17, 0.05, 0.34), dark, 0, 0.93, -0.33);
    // carénage arrière et plaque : ce que voient les coureurs
    put(new THREE.CapsuleGeometry(0.1, 0.2, 4, 12), red, 0, 0.78, -0.6, Math.PI / 2 + 0.3);
    put(new THREE.BoxGeometry(0.3, 0.2, 0.012), mk('0.93, 0.80, 0.10', 0.5, 3), 0, 0.62, -0.78, -0.15);
    for (const x of [-0.09, 0.09]) put(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), metal, x, 0.6, -0.62, 0.5);
    this.group.add(G);
  }

  update(dt, camera) {
    this.t += dt; const W = this.world, S = this._S;
    this.pulse = Math.max(0, this.pulse - dt * 0.22);
    // jamais tout à fait calme : la salle respire
    S.excite = clamp(Math.max(this.excite, this.pulse, this.party) + 0.05 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.11), 0, 1);
    S.focus = this.pack ? { x: this.pack.x, z: this.pack.z, r: 26, k: clamp(0.25 + 0.5 * S.excite, 0, 0.7) } : null;
    this.dim = this.intro ? 0.22 : this.party > 0.5 ? 0.8 : 1; S.dim = W.atmo.dim;
    W.hall.update(dt, camera, S);
    // faisceaux
    const want = this.intro ? 0.42 : this.party > 0.5 ? 0.22 : 0, u = this.beamM.uniforms.uK; u.value += (want - u.value) * (1 - Math.exp(-dt * 1.6));
    this.beams.visible = u.value > 0.004;
    if (this.beams.visible) for (let i = 0; i < this.src.length; i++) {
      const p = this.src[i], a = this.t * (0.35 + 0.05 * (i % 3)) + i * 1.9, foc = i % 3 === 0 && this.pack;
      _t.set(foc ? this.pack.x : 38 * Math.sin(a), 0, foc ? this.pack.z : 20 * Math.sin(a * 1.37 + 1)).sub(p); const l = _t.length();
      _q.setFromUnitVectors(_down, _t.divideScalar(l)); this.beams.setMatrixAt(i, _m.compose(p, _q, _s.set(1, l, 1)));
    }
    if (this.beams.visible) this.beams.instanceMatrix.needsUpdate = true;
    this.flashM.uniforms.uT.value = this.t % 1000; this.flashM.uniforms.uK.value = this.intro ? 0.14 : 0.01 + 0.12 * S.excite * S.excite; this.flashM.uniforms.uH.value = this.engine.H || 700;
    // confettis
    if (this.conf.visible) {
      this.confT -= dt; const n = this.bits.length; let any = this.confT > 0;
      for (let i = 0; i < n; i++) {
        const b = this.bits[i];
        if (b.on) { b.v.y -= 9.8 * dt; b.v.multiplyScalar(Math.exp(-dt * 2.2)); b.v.y = Math.max(b.v.y, -1.1); b.p.addScaledVector(b.v, dt); b.p.x += Math.sin(this.t * 3 + b.a) * 0.3 * dt; b.a += b.w * dt; if (b.p.y < 0.03) b.on = false; }
        _e.set(b.a, b.a * 0.7, 0); this.conf.setMatrixAt(i, _m.compose(b.p, _q.setFromEuler(_e), _s.setScalar(this.confT > 0 ? 1 : 0)));
      }
      this.conf.instanceMatrix.needsUpdate = true; if (!any) this.conf.visible = false;
    }
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _t = new THREE.Vector3(), _e = new THREE.Euler(), _down = new THREE.Vector3(0, -1, 0);
