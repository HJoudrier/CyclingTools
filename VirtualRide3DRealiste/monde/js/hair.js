/* Virtual Ride 3D Réaliste — cheveux en mèches : la queue de cheval qui sort du casque (une masse pleine et lisse, couverte de fines
   mèches en tubes effilés, ombrées par rider-shading.js : Kajiya et Kay) et son mouvement secondaire. Une chaîne de deux segments (intégration de Verlet, longueurs
   fixes) suit la tête avec retard : pesanteur, vent de la course, secousses de la danseuse, appui sur la nuque ; elle donne deux os de plus
   que les mèches suivent. */
import * as THREE from '../vendor/three/three.module.min.js';
import { B, REGION, boneFrame } from './body.js';
import { headFrame } from './rider-head.js';
import { V, ss } from './rider-sdf.js';

const LEN = 0.115;                       // m, chaque segment
const X = V(1, 0, 0);

/** Chaîne au repos (pose de référence) : attache sous le casque, milieu, pointe. */
export function ponytailRest(J, M) {
  const { at } = headFrame(J, M), a = at(0, -0.036, -0.094);
  const d1 = at(0, -0.075, -0.17).sub(a).normalize(), b = a.clone().addScaledVector(d1, LEN);
  const d2 = at(0, -0.3, -0.24).sub(b).normalize();
  return [a, b, b.clone().addScaledVector(d2, LEN)];
}

/** Mèches (attributs du corps : body.js) à fusionner au corps vu de près ; strands : leur nombre. hairCol : premier os de la chaîne. */
export function ponytailGeometry(J, M, hairCol, strands = 90) {
  const [a, b, c] = ponytailRest(J, M);
  const curve = new THREE.QuadraticBezierCurve3(a, b.clone().lerp(a, 0.1).add(V(0, 0.014, 0)), c.clone());
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const pos = [], nor = [], si = [], sw = [], ref = [], loc = [], index = [], N = 9, S = 3;
  // rayon de la chevelure le long de la queue : serrée dans l'élastique, un renflement doux, une pointe effilée
  const girth = (t) => 0.0085 + 0.0135 * ss(0.02, 0.26, t) * (1 - ss(0.4, 1.02, t)) - 0.0062 * ss(0.62, 1.02, t);
  const weights = (t) => { const w2 = ss(0.35, 0.65, t), w0 = 1 - ss(0, 0.12, t); return [w0, (1 - w2) * (1 - w0), w2, 0]; };
  // masse : un seul tube, sous les mèches ; sa coordonnée de matière tourne autour (reflets en long)
  const RN = 13, RS = 11;
  for (let k = 0; k <= RN; k++) {
    const t = k / RN * 0.97, p = curve.getPoint(t), T = curve.getTangent(t), v = new THREE.Vector3().crossVectors(T, X).normalize(), R = girth(t) * (k === RN ? 0.15 : 0.9);
    for (let q = 0; q <= RS; q++) {
      const c = q / RS * Math.PI * 2, n = X.clone().multiplyScalar(Math.cos(c)).addScaledVector(v, Math.sin(c)), o = p.clone().addScaledVector(X, Math.cos(c) * R * 1.15).addScaledVector(v, Math.sin(c) * R);
      pos.push(o.x, o.y, o.z); nor.push(n.x, n.y, n.z); si.push(B.head, hairCol, hairCol + 1, 0); sw.push(...weights(t));
      ref.push(0.5, p.y, 3 + 0.05 * Math.abs(Math.sin(c / 2 * 3)), REGION.HAIR); loc.push(T.x, T.y, T.z, 30 + Math.min(0.96, t));
      if (k < RN && q < RS) { const a0 = k * (RS + 1) + q, b0 = a0 + RS + 1; index.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
    }
  }
  for (let s = 0; s < strands; s++) {
    // départ serré dans l'élastique, renflement, puis pointe effilée ; quelques mèches folles
    const an = rnd(s, 1) * Math.PI * 2, rr = 0.8 + 0.24 * rnd(s, 2), len = 0.84 + 0.2 * rnd(s, 3), wild = rnd(s, 4) > 0.93 ? 1.25 : 1, w = 0.0011 + 0.0011 * rnd(s, 5);
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const t = k / N * len, p = curve.getPoint(Math.min(1, t)), T = curve.getTangent(Math.min(1, t));
      const u = X.clone(), v = new THREE.Vector3().crossVectors(T, u).normalize();
      const R = girth(t) * rr * (1 + (wild - 1) * t);
      const tw = an + 0.5 * t * (rnd(s, 6) - 0.5) + 0.1 * Math.sin(t * 7 + s);
      pts.push(p.addScaledVector(u, Math.cos(tw) * R * 1.15).addScaledVector(v, Math.sin(tw) * R));
    }
    const base = pos.length / 3;
    for (let k = 0; k <= N; k++) {
      const T = pts[Math.min(N, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize();
      const u = new THREE.Vector3().crossVectors(T, X).normalize(), v = new THREE.Vector3().crossVectors(T, u), t = k / N, r = w * (1 - 0.8 * t * t) * (k === 0 ? 0.7 : 1);
      // poids : la tête à l'attache, le premier segment, puis le second
      for (let q = 0; q < S; q++) {
        const c0 = Math.cos(q / S * 6.2832), s0 = Math.sin(q / S * 6.2832), n = u.clone().multiplyScalar(c0).addScaledVector(v, s0), p = pts[k].clone().addScaledVector(n, r);
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
        si.push(B.head, hairCol, hairCol + 1, 0); sw.push(...weights(t));
        ref.push(rnd(s, 7), p.y, rnd(s, 8), REGION.HAIR); loc.push(T.x, T.y, T.z, 30 + Math.min(0.96, t));
      }
    }
    for (let k = 0; k < N; k++) for (let q = 0; q < S; q++) { const a0 = base + k * S + q, a1 = base + k * S + (q + 1) % S; index.push(a0, a1, a0 + S, a1, a1 + S, a0 + S); }
  }
  // élastique
  const e = pos.length / 3, el = new THREE.TorusGeometry(0.0105, 0.004, 6, 14), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), curve.getTangent(0.04)), ec = curve.getPoint(0.04);
  const ep = el.attributes.position, en = el.attributes.normal, v = V(0, 0, 0);
  for (let i = 0; i < ep.count; i++) {
    v.fromBufferAttribute(ep, i).applyQuaternion(q).add(ec); pos.push(v.x, v.y, v.z); ref.push(v.x, v.y, v.z, REGION.STRAP);
    v.fromBufferAttribute(en, i).applyQuaternion(q); nor.push(v.x, v.y, v.z);
    si.push(B.head, 0, 0, 0); sw.push(1, 0, 0, 0); loc.push(0, 0, 0, 10);
  }
  for (const i of el.index.array) index.push(e + i);
  const g = new THREE.BufferGeometry(), n = pos.length / 3, F = (arr, k) => new THREE.Float32BufferAttribute(arr, k);
  g.setAttribute('position', F(pos, 3)); g.setAttribute('normal', F(nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', F(sw, 4));
  g.setAttribute('aRegW', F(new Float32Array(n * 4), 4)); g.setAttribute('aRef', F(ref, 4)); g.setAttribute('aLoc', F(loc, 4));
  const fx = new Float32Array(n * 4); for (let i = 0; i < n; i++) fx[i * 4] = 0.85;
  g.setAttribute('aFx', F(fx, 4));
  g.setIndex(index);
  return g;
}

/** Inverses des repères de repos des deux os de la chaîne. */
export function ponytailInverse(rest) {
  return [boneFrame(rest[0], rest[1], X, new THREE.Matrix4()).invert(), boneFrame(rest[1], rest[2], X, new THREE.Matrix4()).invert()];
}

const _d = V(0, 0, 0), _t = V(0, 0, 0), _g = V(0, 0, 0);
/** Mouvement de la chaîne d'un coureur, dans le repère de son vélo (l'avant : +z). */
export class Ponytail {
  constructor() { this.p = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]; this.q = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]; this.init = false; }

  /** root : attache actuelle ; dir : direction de repos portée par la tête ; v : vitesse (m/s) ; lean : inclinaison (rad) ; t : temps (s) ;
   *  back, dorsal : un point du haut du dos et sa normale (la queue repose sur le maillot, elle ne le traverse pas). */
  step(dt, root, dir, v, lean, t, back, dorsal) {
    const P = this.p, Q = this.q;
    if (!this.init || dt > 0.2 || P[0].distanceToSquared(root) > 0.25) {
      P[0].copy(root); P[1].copy(root).addScaledVector(dir, LEN); P[2].copy(P[1]).addScaledVector(dir, LEN);
      for (let i = 0; i < 3; i++) Q[i].copy(P[i]);
      this.init = true;
    }
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    // pesanteur dans le repère incliné ; vent relatif : il soulève et rejette la queue vers l'arrière, avec des tourbillons derrière la tête
    _g.set(9.81 * Math.sin(lean), -9.81 * Math.cos(lean), 0);
    const drag = 0.115 * v * v;
    for (let s = 0; s < n; s++) {
      for (let i = 1; i < 3; i++) {
        _t.copy(P[i]);
        _d.copy(P[i]).sub(Q[i]).multiplyScalar(Math.exp(-h * (5 + 0.25 * v)));
        P[i].add(_d);
        const gust = 0.35 + 0.65 * Math.sin(t * 9.7 + i * 1.9) * Math.sin(t * 5.3 + i);
        P[i].x += (_g.x + drag * 0.35 * Math.sin(t * 11.3 + i * 2.1)) * h * h;
        P[i].y += (_g.y + drag * 0.32 * gust) * h * h;
        P[i].z += (_g.z - drag) * h * h;
        Q[i].copy(_t);
      }
      P[0].lerp(root, (1 / (n - s)));
      // raideur de l'attache, longueurs, nuque et dos (un plan derrière le cou)
      P[1].lerp(_t.copy(P[0]).addScaledVector(dir, LEN), 0.12);
      for (let k = 0; k < 3; k++) for (let i = 1; i < 3; i++) { _d.copy(P[i]).sub(P[i - 1]).setLength(LEN); P[i].copy(P[i - 1]).add(_d); }
      for (let i = 1; i < 3; i++) { const d = _d.copy(P[i]).sub(back).dot(dorsal); if (d < 0.022) P[i].addScaledVector(dorsal, 0.022 - d); }
    }
    return P;
  }
}
