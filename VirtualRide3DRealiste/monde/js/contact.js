/* Virtual Ride 3D Réaliste — ombre de contact peinte (moteur léger : tout le style animé, téléphone, console portable). Le moteur complet calcule
   la sienne en espace écran (js/post/sl-ao.js) ; ici, ni passe, ni programme, ni appel de dessin de plus : le sol s'assombrit lui-même.
   - Sous les pneus : la place des coureurs les plus proches, en uniformes ; la route en tire une tache courte et nette sous chaque pneu (une
     quinzaine de centimètres de part et d'autre de l'appui), presque rien entre les deux. Toujours juste, même quand l'ombre du soleil est trop grossière pour toucher la roue, ou absente (nuages, nuit, sous-bois).
   - Au pied des arbres, des rochers, des maisons et des murets : une petite carte vue de dessus (un octet par case de 30 cm) autour du regard,
     redessinée par le processeur quand la caméra a avancé de quelques mètres ; le terrain et les trottoirs la lisent une fois. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { tier } from './quality.js';

export const CELL = 0.3;                 // m : case de la carte
const STEP = 6, AHEAD = 0.55;            // m : avance de la caméra avant de redessiner ; part de la demi-carte dont le centre est poussé vers le regard
const NONE = 1e7;                        // place d'un coureur absent

/** Paliers : coureurs suivis, cases de la carte. light : téléphone, console portable ; paint : style animé en Haute, en Ultra. */
export const LEVELS = { light: [{ n: 4, size: 192 }, { n: 6, size: 256 }], paint: [{ n: 10, size: 256 }, { n: 12, size: 320 }] };
const levelOf = (Q) => tier(Q, [null, null, null], LEVELS.light, LEVELS.paint);

// part de lumière laissée par une ombre de force k. Style animé : un ton franc au bord presque net, qui tire vers le violet comme les autres ombres
const KEEP = ANIME ? '1.0 - mix(k, smoothstep(0.16, 0.36, k) * 0.85, 0.65) * vec3(0.72, 0.70, 0.56)' : 'vec3(1.0 - 0.74 * k)';

/** roueSol(P) : part de lumière que laissent les roues au point P de la route (monde). */
export const wheelGlsl = (n) => /* glsl */`
uniform vec4 uRoue[${n}];     // milieu des deux appuis (x, z), puis demi-vecteur de l'arrière vers l'avant
vec3 roueSol(vec3 P) {
  float k = 0.0;
  for (int i = 0; i < ${n}; i++) {
    vec2 q = P.xz - uRoue[i].xy; if (dot(q, q) > 0.9) continue;
    float L = length(uRoue[i].zw); vec2 t = uRoue[i].zw / L;
    float a = abs(dot(q, t)), c = q.x * t.y - q.y * t.x, e = a - L, o = max(e, 0.0); c *= c;
    k = max(k, max(0.95 * exp(-e * e * 130.0 - c * 1500.0), 0.74 * exp(-e * e * 34.0 - c * 190.0)) + 0.06 * exp(-o * o * 60.0 - c * 60.0));
  }
  k = min(k, 1.0); return ${KEEP};
}
`;

/** piedSol(P) : la même chose au pied des arbres, des rochers et des murs, lue dans la carte. */
export const FOOT_GLSL = /* glsl */`
uniform sampler2D uPied;
uniform vec3 uPiedR;          // coin de la carte (x, z), inverse de son côté
vec3 piedSol(vec3 P) {
  vec2 u = (P.xz - uPiedR.xy) * uPiedR.z, d = abs(u - 0.5);
  float f = 1.0 - smoothstep(0.40, 0.49, max(d.x, d.y));
  if (f <= 0.0) return vec3(1.0);
  float k = textureLod(uPied, u, 0.0).r * f; return ${KEEP};
}
`;

/** Carte vue de dessus : n × n cases, coin (x0, z0) ; les taches se recouvrent sans s'additionner. */
export class FootMap {
  constructor(n) { this.n = n; this.data = new Uint8Array(n * n); this.x0 = this.z0 = 0; }
  /** Vide la carte et la centre sur (x, z), calée sur ses cases : rien ne tremble d'un dessin au suivant. */
  center(x, z) { const h = this.n / 2; this.x0 = (Math.round(x / CELL) - h) * CELL; this.z0 = (Math.round(z / CELL) - h) * CELL; this.data.fill(0); }
  near(x, z, r) { const S = this.n * CELL; return x + r > this.x0 && x - r < this.x0 + S && z + r > this.z0 && z - r < this.z0 + S; }
  // f(x, z) : force au centre d'une case, 0 à 1
  _paint(x, z, r, f) {
    const n = this.n, D = this.data, a = Math.max(0, Math.floor((x - r - this.x0) / CELL)), b = Math.min(n - 1, Math.floor((x + r - this.x0) / CELL)), c = Math.max(0, Math.floor((z - r - this.z0) / CELL)), d = Math.min(n - 1, Math.floor((z + r - this.z0) / CELL));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const v = f(this.x0 + (i + 0.5) * CELL - x, this.z0 + (j + 0.5) * CELL - z) * 255; if (v > D[j * n + i]) D[j * n + i] = v;
    }
  }
  /** Tache ronde de rayon r. */
  disc(x, z, r, k) { if (this.near(x, z, r)) this._paint(x, z, r, (dx, dz) => { const q = 1 - (dx * dx + dz * dz) / (r * r); return q > 0 ? k * q * q * (3 - 2 * q) : 0; }); }
  /** Pied d'un bâtiment : boîte centrée en (x, z), axe (nx, nz) vers la façade, demi-largeur hw, demi-profondeur hd ; sombre le long du mur. */
  box(x, z, nx, nz, hw, hd, k, soft = 1) {
    const r = Math.hypot(hw, hd) + soft; if (!this.near(x, z, r)) return;
    this._paint(x, z, r, (dx, dz) => {
      const a = Math.abs(dx * nz - dz * nx) - hw, b = Math.abs(dx * nx + dz * nz) - hd, e = a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b), q = 1 - (e > 0 ? e : -2 * e) / soft;
      return q > 0 ? k * q * q * (3 - 2 * q) : 0;
    });
  }
}

export class Contact {
  /** Rend null pour le moteur complet, qui n'en a pas besoin. */
  static make(world) { const L = levelOf(world.Q); return L ? new Contact(world, L) : null; }

  constructor(world, L) {
    this.world = world; this.n = L.n; this.map = new FootMap(L.size); this.rev = -1; this.x = this.z = 1e9;
    const t = this.tex = new THREE.DataTexture(this.map.data, L.size, L.size, THREE.RedFormat, THREE.UnsignedByteType);
    Object.assign(t, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true });
    this.u = { uRoue: { value: Array.from({ length: L.n }, () => new THREE.Vector4(NONE, NONE, 0, 1)) }, uPied: { value: t }, uPiedR: { value: new THREE.Vector3(0, 0, 1 / (L.size * CELL)) } };
    this.glsl = { wheels: wheelGlsl(L.n), foot: FOOT_GLSL };
    this._d = new Float32Array(L.n); this._f = new THREE.Vector3();
  }

  /* ---- sous les pneus : begin(), puis wheels() par coureur, puis end() ; les plus proches gagnent */
  begin() { this._d.fill(1e9); this._k = 0; }
  /** d : distance ; (x, z) : milieu des appuis ; (dx, dz) : demi-vecteur de l'arrière vers l'avant. */
  wheels(d, x, z, dx, dz) {
    const D = this._d, U = this.u.uRoue.value, n = this.n; if (d >= D[n - 1]) return;
    let i = n - 1; const v = U[i];
    for (; i > 0 && D[i - 1] > d; i--) { D[i] = D[i - 1]; U[i] = U[i - 1]; }
    D[i] = d; U[i] = v.set(x, z, dx, dz); this._k = Math.min(n, this._k + 1);
  }
  end() { const U = this.u.uRoue.value; for (let i = this._k; i < this.n; i++) U[i].set(NONE, NONE, 0, 1); }

  /* ---- au pied du décor */
  update(dt, camera) {
    const W = this.world, V = W.veg, half = this.map.n * CELL / 2, f = camera.getWorldDirection(this._f), l = Math.hypot(f.x, f.z) || 1, k = Math.min(1, l * 1.5) * AHEAD * half / l;
    const x = camera.position.x + f.x * k, z = camera.position.z + f.z * k, rev = V ? V.rev : 0;
    if (rev === this.rev && Math.hypot(x - this.x, z - this.z) < STEP) return;
    this.rev = rev; this.x = x; this.z = z; this._draw(x, z);
  }

  _draw(x, z) {
    const M = this.map, W = this.world, half = M.n * CELL * 0.71 + 3; M.center(x, z);
    if (W.veg) W.veg.feet(x, z, half, (tx, tz, r, k) => M.disc(tx, tz, r, k));
    const D = W.roadside && W.roadside.decor;
    if (D && W.landscape.real) for (const b of W.landscape.real.around(x, z, half + 30)) if (!b.pts) M.box(b.x, b.z, b.nx, b.nz, b.hw, b.hd, 0.95);
    if (D) for (const P of D.plans) {
      for (const b of P.lots) M.box(b.x - b.nx * b.d / 2, b.z - b.nz * b.d / 2, b.nx, b.nz, b.w / 2, b.d / 2, 0.95);
      const c = P.church; if (c && c.w) M.box(c.x - c.nx * c.d / 2, c.z - c.nz * c.d / 2, c.nx, c.nz, c.w / 2, c.d / 2, 0.95);
      for (const w of P.walls) {
        const s = D.site, lat = w.side * w.lat, m = s.at((w.s0 + w.s1) / 2, lat); if (!M.near(m.x, m.z, (w.s1 - w.s0) / 2 + 2)) continue;
        for (const [u, v] of [[w.s0, Math.min(w.gate[0], w.s1)], [Math.max(w.gate[1], w.s0), w.s1]]) for (let a = u; a < v - 0.05; a += 4) {
          const p = s.at(a, lat), px = p.x, pz = p.z, q = s.at(Math.min(v, a + 4), lat), dx = q.x - px, dz = q.z - pz, L = Math.hypot(dx, dz); if (L > 0.05) M.box(px + dx / 2, pz + dz / 2, dz / L, -dx / L, L / 2, 0.15, w.kind === 'picket' ? 0.45 : 0.85, 0.8);
        }
      }
    }
    this.u.uPiedR.value.set(M.x0, M.z0, 1 / (M.n * CELL)); this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); }
}
