/* Virtual Ride 3D Réaliste — corps rigides simples : les bidons jetés par les coureurs. Un bidon est un cylindre que deux sphères de contact
   (fond et goulot) font rebondir, frotter et rouler sur le sol ; quelques corps à la fois, calculés sur le processeur à pas fixe, sans
   allocation. La simulation (Rigid) ne dépend pas de l'affichage : testée sous Node. */
import * as THREE from 'three';

const G = 9.81, DT = 1 / 120;

export class Rigid {
  /** half : demi-distance entre les deux sphères (m) ; r : leur rayon (m). */
  constructor(half = 0.065, r = 0.036) {
    this.half = half; this.r = r;
    this.p = new THREE.Vector3(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.q = new THREE.Quaternion();
    this.prev = new THREE.Vector3();
    this.on = false; this.t = 0; this.acc = 0; this.hit = 0; this.repos = 0;
    this._a = new THREE.Vector3(); this._c = new THREE.Vector3(); this._u = new THREE.Vector3(); this._j = new THREE.Vector3(); this._dq = new THREE.Quaternion();
  }

  launch(x, y, z, vx, vy, vz, wx, wy, wz) {
    this.p.set(x, y, z); this.prev.copy(this.p); this.v.set(vx, vy, vz); this.w.set(wx, wy, wz);
    this.q.set(wx + 0.3, wy, wz + 0.7, 1).normalize();
    this.on = true; this.t = 0; this.acc = 0; this.repos = 0;
  }

  /** Avance de dt ; ground(x, z) : hauteur du sol. Renvoie la vitesse du choc le plus fort (0 : aucun). */
  step(dt, ground) {
    this.hit = 0;
    this.prev.copy(this.p);
    this.t += dt; this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= DT) { this.acc -= DT; if (this.repos < 0.6) this._sub(ground); }
    return this.hit;
  }

  _sub(ground) {
    const { p, v, w, q, _a: a, _c: c, _u: u, _j: j } = this;
    v.y -= G * DT;
    p.addScaledVector(v, DT);
    // inertie d'une capsule, prise isotrope ; masse 1
    const I = 0.5 * this.half * this.half + 0.4 * this.r * this.r;
    for (let e = -1; e <= 1; e += 2) {
      a.set(0, this.half * e, 0).applyQuaternion(q);
      const h = ground(p.x + a.x, p.z + a.z), pen = h + this.r - (p.y + a.y);
      if (pen <= 0) continue;
      p.y += pen;
      c.set(a.x, a.y - this.r, a.z);
      u.crossVectors(w, c).add(v);                       // vitesse du point de contact
      const vn = u.y;
      if (vn < 0) {
        const k = 1 + (c.x * c.x + c.z * c.z) / I, rest = vn < -0.6 ? 0.42 : 0, jn = -(1 + rest) * vn / k;
        const vt = Math.hypot(u.x, u.z), kt = 1 + (c.y * c.y) / I, jt = vt > 1e-4 ? Math.min(0.45 * jn, vt / kt) / vt : 0;
        j.set(-u.x * jt, jn, -u.z * jt);
        v.add(j);
        w.addScaledVector(c.cross(j), 1 / I);
        this.hit = Math.max(this.hit, -vn);
      }
      w.multiplyScalar(1 - 1.4 * DT); v.x *= 1 - 0.5 * DT; v.z *= 1 - 0.5 * DT;
    }
    const wl = w.length();
    if (wl > 40) w.multiplyScalar(40 / wl);
    this._dq.set(w.x * DT * 0.5, w.y * DT * 0.5, w.z * DT * 0.5, 0).multiply(q);
    q.set(q.x + this._dq.x, q.y + this._dq.y, q.z + this._dq.z, q.w + this._dq.w).normalize();
    this.repos = v.lengthSq() + wl * wl * I < 0.004 ? this.repos + DT : 0;
  }
}

const MAX = 10;

/** Les bidons à l'écran : un maillage instancié dans la passe opaque (ombres, reflets), avec leur vitesse pour le flou de mouvement. */
export class Debris {
  constructor(world) {
    this.world = world;
    this.list = Array.from({ length: MAX }, () => new Rigid());
    this.next = 0;
    const P = (x, y) => new THREE.Vector2(x, y);
    const g = new THREE.LatheGeometry([P(0, -0.1), P(0.034, -0.1), P(0.0365, -0.095), P(0.0365, 0.0), P(0.033, 0.012), P(0.033, 0.03), P(0.0365, 0.042), P(0.0365, 0.066), P(0.031, 0.074), P(0.031, 0.086), P(0.012, 0.09), P(0.011, 0.104), P(0, 0.105)], 18);
    this.vel = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    g.setAttribute('aDep', this.vel);
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.3 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aDep; varying float vHaut;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHaut = position.y; gMotion = aDep;');
      // bouchon et tétine noirs, bande blanche sur le corps
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHaut;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vHaut > 0.07 ? vec3(0.02) : abs(vHaut + 0.05) < 0.022 ? vec3(0.8) : diffuseColor.rgb;');
    };
    m.customProgramCacheKey = () => 'bidon-v1';
    world.engine.prepare(m);
    this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.mesh.name = 'bidons'; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.vel.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    world.engine.scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(1, 1, 1); this._z = new THREE.Matrix4().makeScale(0, 0, 0);
    this._col = new THREE.Color();
    this.roadY = 0;
    this.ground = (x, z) => { const h = world.terrain.heightAt(x, z); return h === null ? this.roadY : Math.max(h, Math.abs(h - this.roadY) < 0.4 ? this.roadY : h); };
  }

  launch(x, y, z, vx, vy, vz, color, roadY, rnd) {
    const i = this.next; this.next = (i + 1) % MAX;
    this.roadY = roadY;
    this.list[i].launch(x, y, z, vx, vy, vz, (rnd() - 0.5) * 24, (rnd() - 0.5) * 8, (rnd() - 0.5) * 24);
    this.mesh.setColorAt(i, this._col.set(color)); this.mesh.instanceColor.needsUpdate = true;
  }

  /** onHit(corps, vitesse du choc) : poussière et bruit. */
  update(dt, camera, onHit) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const b = this.list[i];
      if (b.on && (b.t > 40 || b.p.distanceToSquared(camera.position) > 160 * 160)) b.on = false;
      if (!b.on) { this.mesh.setMatrixAt(i, this._z); continue; }
      any = true;
      const h = b.step(dt, this.ground);
      if (h > 1 && onHit) onHit(b, h);
      this.mesh.setMatrixAt(i, this._m.compose(b.p, b.q, this._s));
      this.vel.setXYZ(i, b.p.x - b.prev.x, b.p.y - b.prev.y, b.p.z - b.prev.z);
    }
    this.mesh.visible = any;
    if (any) { this.mesh.instanceMatrix.needsUpdate = true; this.vel.needsUpdate = true; }
  }
}
