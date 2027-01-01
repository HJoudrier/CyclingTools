/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — la salle autour de la piste : gradins (rangées de niveau, dont le bord suit la balustrade : plus de rangs le long des lignes
   droites que dans les virages), allées, bandeau lumineux, murs, toit, poutres et rampes de projecteurs, drapeaux et cube d'affichage au centre. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { strip, at, drawn, named, canvasTexture, fit, FONT } from './velodrome-track.js';
import { StandCrowd } from './velodrome-crowd.js';

export const WALK = 1.25, DEEP = 0.8, STEP = 0.42, ROWS = 18, FLOOR0 = 1.5;     // coursive derrière la balustrade, profondeur et hauteur d'un rang, rangs, niveau du premier
export const RIM = FLOOR0 + ROWS * STEP;                                         // niveau du haut des gradins (m), le même partout
const V = () => globalThis.PYR.velodrome;
/** Niveau (m) du haut de la piste, donc de la coursive, à l'abscisse s. */
export const rimAt = (s) => V().WIDTH * Math.sin(V().slope(s));
/** Distance (m) de la balustrade au bord avant du rang k ; plus petite que WALK : ce rang n'existe pas là. */
export const rowAt = (s, k) => WALK + (FLOOR0 + k * STEP - rimAt(s)) * DEEP / STEP;

const CONCRETE = /* glsl */`
{
  // marches claires, sièges de couleur entre deux allées ; plus sombre en montant, où la lumière de la piste n'arrive plus
  float row = floor((vTrkW.y - ${FLOOR0.toFixed(2)}) / ${STEP.toFixed(2)} + 0.5), up = clamp((vTrkW.y - 1.0) / 9.0, 0.0, 1.0);
  float ais = abs(fract(vTrk.x / 15.625) - 0.5) * 15.625, stair = smoothstep(7.2, 7.25, ais);
  vec3 seat = mix(vec3(0.050, 0.130, 0.360), vec3(0.55, 0.42, 0.06), step(0.8, vh1(floor(vTrk.x / 15.625) + 7.0)));
  diffuseColor.rgb = mix(seat * (0.8 + 0.4 * vh1(floor(vTrk.x / 0.5) + row * 13.0)), vec3(0.30, 0.30, 0.32), stair) * mix(0.75, 0.35, up);
  hRough = 0.8;
}
`;

export class Hall {
  /** o : {lod, fans : [[couleur, couleur, couleur], …] des pays présents} */
  constructor(world, group, o) {
    this.world = world; this.engine = world.engine; this.group = group; this.lod = o.lod; this.t = 0; this.board = null;
    this.fans = o.fans && o.fans.length ? o.fans : [['#1c3f94', '#f4f4f1', '#d3122a']];
    this._stands(); this._shell(); this._flags(); this._screens();
  }

  _add(g, m, o = {}) { const x = new THREE.Mesh(g, m); x.castShadow = false; x.receiveShadow = !!o.shadow; x.matrixAutoUpdate = false; if (o.off) { x.matrixAutoUpdate = true; } this.group.add(x); return x; }

  _stands() {
    const E = this.engine, n = this.lod ? 250 : 160, L = V().L, top = V().WIDTH, m = drawn(E, CONCRETE, null, { id: 'gradins', mat: { side: THREE.DoubleSide } });
    const p = {}, pt = (s, d, y) => { const q = V().at(s, top, p); return [q.x + q.rx * d, y === null ? q.y : y, q.z + q.rz * d]; };
    // coursive, puis chaque rang : contremarche et giron, repliés sur la coursive là où le rang n'existe pas
    this._add(named(strip(n, [(s) => pt(s, 0.12, null), (s) => pt(s, WALK, null)])), m, { shadow: true });
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= ROWS; k++) {
      const y = FLOOR0 + k * STEP, b = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const s = i / n * L, d0 = Math.max(WALK, rowAt(s, k)), d1 = k === ROWS ? d0 + 2.6 : Math.max(WALK, rowAt(s, k + 1)), on = rowAt(s, k) > WALK, yy = d1 > WALK ? y : rimAt(s), low = on ? y - STEP : Math.min(y, rimAt(s));
        for (const [d, h] of [[d0, d1 > WALK ? low : yy], [d0, yy], [d1, yy]]) { const q = pt(s, d, h); pos.push(...q); uv.push(s, k); }
        if (i < n) for (const c of [0, 1]) { const a = b + i * 3 + c; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const flat = g.toNonIndexed(); flat.computeVertexNormals(); this._add(named(flat), m);
    // une place tous les 52 cm, sauf dans les allées ; les supporters d'un même pays sont groupés
    const seats = []; let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const gap = this.lod ? 0.52 : 0.62, miss = 0.05;
    for (let k = 0; k < ROWS; k++) {
      const y = FLOOR0 + k * STEP;
      let w = 0;
      for (let s = 0; s < L; s += 0.1) {
        const d = rowAt(s, k); if (d < WALK) { w = gap; continue; }
        w += 0.1 * (1 + V().curv(s) * (V().offset(s, top) + d)); if (w < gap) continue; w = 0;
        const block = s / 15.625, ais = Math.abs(block - Math.floor(block) - 0.5) * 15.625; if (ais > 7.0) continue;
        if (rnd() < miss) continue;
        const q = V().at(s, top, p), dd = d + 0.42, b = Math.floor(block), h = (b * 7 + (k > 8 ? 5 : 0)) % 11;
        seats.push({ x: q.x + q.rx * dd, y, z: q.z + q.rz * dd, yaw: Math.atan2(-q.rx, -q.rz), s, fan: h < 6 ? this.fans[(b * 3 + (k > 8 ? 1 : 0)) % this.fans.length] : null, light: 1.0 - 0.58 * (k / ROWS) });
      }
    }
    this.crowd = new StandCrowd(E, this.group, seats, this.lod);
  }

  /** Vrais personnages : à la balustrade, tout autour, et au centre (entraîneurs, commissaires, photographes). */
  people() {
    const L = [], p = {}, step = [1.5, 0.95, 0.66][this.lod];
    let i = 0;
    for (let s = 0; s < V().L; s += step, i++) {
      const q = V().at(s + ((i * 37) % 11) * 0.02, V().WIDTH, p), d = 0.42 + ((i * 53) % 7) * 0.05;
      L.push({ x: q.x + q.rx * d, y: q.y, z: q.z + q.rz * d, gy: q.y, yaw: Math.atan2(-q.rx, -q.rz) + 0.25 * Math.sin(i * 12.9), up: i % 10 < 7, few: true, flat: true });      // flat : pas d'ombre jetée sur la piste
    }
    for (let k = 0; k < 34; k++) {
      const s = (k * 61.7) % V().L, q = V().at(s, -V().AZUR - 6.1 - (k * 7) % 4, p);
      L.push({ x: q.x, y: 0, z: q.z, gy: 0, yaw: Math.atan2(q.rx, q.rz) + 0.8 * Math.sin(k * 3.7), up: k % 5 === 0, few: true });
    }
    return L;
  }

  _shell() {
    const E = this.engine, n = 90, top = V().WIDTH, m = drawn(E, `{ float y = vTrkW.y; diffuseColor.rgb = mix(vec3(0.050, 0.055, 0.075), vec3(0.020, 0.022, 0.030), smoothstep(${(RIM + 1).toFixed(1)}, 15.0, y)); hRough = 0.85; }`, null, { id: 'murs', mat: { side: THREE.DoubleSide } });
    const back = (s) => rowAt(s, ROWS) + 2.6, pt = (s, d, y) => { const q = V().at(s, top, this._p || (this._p = {})); return [q.x + q.rx * d, y, q.z + q.rz * d]; };
    this._add(named(strip(n, [(s) => pt(s, back(s), RIM - 0.2), (s) => pt(s, back(s), 16.2)])), m);
    this._add(named(strip(n, [(s) => { const q = pt(s, back(s), 0); return [q[0] * 0.02, 20.5, q[2] * 0.02]; }, (s) => { const q = pt(s, back(s), 0); return [q[0] * 0.6, 19.3, q[2] * 0.6]; }, (s) => pt(s, back(s), 16.2)])), m);
    // bandeau lumineux au-dessus du dernier rang
    this.ribbon = canvasTexture(2048, 64, (g, w, h) => this._ribbon(g, w, h, trad('WATTLAS  ·  CHAMPIONNATS SUR PISTE  ·  ALLEZ, ALLEZ, ALLEZ !  ·  ')), { tex: { wrapS: THREE.RepeatWrapping } });
    const led = E.prepareUnlit(new THREE.MeshBasicMaterial({ map: this.ribbon, side: THREE.DoubleSide })); led.color.setScalar(2.4); this.led = led;
    const g = strip(n, [(s) => [...pt(s, back(s) - 0.1, RIM + 1.9), 0], (s) => [...pt(s, back(s) - 0.1, RIM + 2.8), 1]]); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, -uv.getX(i) / 50);
    this._add(g, led);
    // poutres du toit, d'un bord à l'autre, et longerons
    const beam = drawn(E, '{ diffuseColor.rgb = vec3(0.10, 0.105, 0.125); hRough = 0.6; }', null, { id: 'poutres' }), B = new THREE.BoxGeometry(1, 1, 1), I = [], M = new THREE.Matrix4(), q = new THREE.Quaternion();
    const bar = (x, y, z, sx, sy, sz) => I.push(M.clone().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
    for (let x = -56; x <= 56; x += 14) { const w = 42 * Math.sqrt(Math.max(0.05, 1 - (x / 68) ** 2)); bar(x, 17.4, 0, 0.35, 1.5, w * 2); bar(x, 15.9, 0, 0.18, 0.18, w * 1.9); }
    for (const z of [-24, -9, 9, 24]) bar(0, 15.9, z, 112, 0.3, 0.3);
    const beams = new THREE.InstancedMesh(B, beam, I.length); I.forEach((x, i) => beams.setMatrixAt(i, x)); beams.frustumCulled = false; this.group.add(beams);
    named(B.setAttribute('uv', B.attributes.uv));
    // rampes de projecteurs : des panneaux très clairs, que le halo de l'image fait briller
    const lampM = this.lampM = E.prepareUnlit(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.8) })), lamp = new THREE.BoxGeometry(2.6, 0.14, 0.55), P = [];
    for (const z of [-24, -9, 9, 24]) for (let x = -49; x <= 49; x += 7) if (Math.hypot(x / 60, z / 40) < 0.98) P.push([x, 15.55, z]);
    const lamps = new THREE.InstancedMesh(lamp, lampM, P.length); P.forEach((c, i) => lamps.setMatrixAt(i, M.makeTranslation(...c))); lamps.frustumCulled = false; this.group.add(lamps);
  }

  _ribbon(g, w, h, t) { g.fillStyle = '#04102e'; g.fillRect(0, 0, w, h); fit(g, t, w / 2, h / 2 + 3, 40, w, '#ffe27a', 800); }

  /** Drapeaux des pays, pendus au toit au-dessus de la piste. */
  _flags() {
    const F = this.fans, n = Math.min(16, Math.max(8, F.length)), c = canvasTexture(64 * n, 96, (g, w, h) => { for (let i = 0; i < n; i++) { const f = F[i % F.length]; for (let k = 0; k < 3; k++) { g.fillStyle = f[k]; g.fillRect(i * 64 + k * 21.34, 0, 22, h); } } });
    c.generateMipmaps = false; c.minFilter = THREE.LinearFilter;
    const pos = [], uv = [], idx = [], quad = (x, y, z, i, dx, dz) => { const b = pos.length / 3, hw = 1.35, hh = 2; for (const [a, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(x + dx * hw * a, y + (v - 1) * hh * 2 + 0.5, z + dz * hw * a); uv.push((i + (a + 1) / 2 * 0.98 + 0.01) / n, v); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    let k = 0; for (let x = -49; x <= 49; x += 7) for (const z of [-17, 17]) quad(x, 15.4, z, k++ % n, 1, 0);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: c, side: THREE.DoubleSide, roughness: 0.9 }); this.engine.prepare(m, { air: true, lit: {} }); this._add(g, m);
  }

  /** Cube d'affichage au-dessus du centre et compte-tours au bord de la piste : redessinés quand leur contenu change (show). */
  _screens() {
    const E = this.engine, big = this.lod ? [1024, 576] : [512, 288];
    this.tex = canvasTexture(...big, (g, w, h) => { g.fillStyle = '#050a18'; g.fillRect(0, 0, w, h); }, {});
    const m = E.prepareUnlit(new THREE.MeshBasicMaterial({ map: this.tex })); m.color.setScalar(1.7);
    const frame = drawn(E, '{ diffuseColor.rgb = vec3(0.03, 0.032, 0.04); hRough = 0.5; }', null, { id: 'cadre' });
    const W = 9.6, H = 5.4, y = 11.4;
    const box = new THREE.Mesh(named(new THREE.BoxGeometry(W + 0.2, H + 0.7, W * 0.62 + 0.2)), frame); box.position.set(0, y, 0); this.group.add(box);
    for (let i = 0; i < 4; i++) { const w = i % 2 ? W * 0.62 : W, s = new THREE.Mesh(new THREE.PlaneGeometry(w, i % 2 ? w * 0.5625 : H), m), a = i * Math.PI / 2, r = (i % 2 ? W : W * 0.62) / 2 + 0.13; s.position.set(Math.sin(a) * r, y, Math.cos(a) * r); s.rotation.y = a; this.group.add(s); }
    const C = new THREE.Mesh(named(new THREE.CylinderGeometry(0.05, 0.05, 5, 6)), frame); C.position.set(0, 16.5, 0); this.group.add(C);
    // compte-tours et cloche, sur la zone de sécurité, un peu après la ligne
    const q = V().at(3, -V().AZUR - 2.6, {}), post = new THREE.Group(); post.position.set(q.x, 0, q.z); post.rotation.y = Math.atan2(-q.tx * 0.75 + q.rx * 0.66, -q.tz * 0.75 + q.rz * 0.66); this.group.add(post);
    this.lapTex = canvasTexture(256, 256, (g, w, h) => { g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, w, h); });
    const lm = E.prepareUnlit(new THREE.MeshBasicMaterial({ map: this.lapTex })); lm.color.setScalar(1.5);
    const put = (geo, mat, x, yy, z, cast) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, yy, z); o.castShadow = !!cast; post.add(o); return o; };
    put(named(new THREE.BoxGeometry(1.0, 1.0, 0.12)), frame, 0, 1.75, 0, true); put(new THREE.PlaneGeometry(0.92, 0.92), lm, 0, 1.75, 0.065); put(named(new THREE.CylinderGeometry(0.035, 0.05, 1.3, 8)), frame, 0, 0.65, 0, true);
    const brass = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.83, 0.56, 0.17), metalness: 1, roughness: 0.22 }); E.prepare(brass, { air: true, lit: {} });
    this.bell = put(new THREE.LatheGeometry([[0.0, 0.0], [0.05, 0.0], [0.09, -0.04], [0.11, -0.14], [0.13, -0.21], [0.17, -0.25], [0.165, -0.255], [0.11, -0.2]].map(([a, b]) => new THREE.Vector2(a, b)), 24), brass, 0.85, 1.75, 0, true);
    brass.side = THREE.DoubleSide;
    put(named(new THREE.CylinderGeometry(0.025, 0.035, 1.85, 8)), frame, 1.08, 0.92, 0, true); put(named(new THREE.BoxGeometry(0.34, 0.05, 0.05)), frame, 0.94, 1.8, 0);
    this.swing = 0;
  }

  /** B : {title, left (tours restants), next, bell, rows : [[place, nom, couleur, valeur], …], foot} ; dessiné seulement s'il change. */
  show(B) {
    const key = JSON.stringify(B); if (key === this.board) return; this.board = key;
    const { g, w, h } = this.tex.userData, k = w / 1024;
    g.save(); g.scale(k, k); g.fillStyle = '#050a18'; g.fillRect(0, 0, 1024, 576);
    g.fillStyle = B.bell ? '#d3122a' : '#0f2f86'; g.fillRect(0, 0, 1024, 92); fit(g, String(B.title || 'WATTLAS').toUpperCase(), 34, 50, 52, B.left > 0 ? 700 : 950, '#fff', 900, 'left');
    if (B.left > 0) fit(g, B.left === 1 ? trad('DERNIER TOUR') : B.left + trad(' TOURS'), 996, 50, 50, 250, '#ffe27a', 900, 'right');
    const R = (B.rows || []).slice(0, 7);
    R.forEach((r, i) => {
      const y = 134 + i * 57; g.fillStyle = i % 2 ? '#0a1432' : '#0d1a42'; g.fillRect(20, y - 25, 984, 52);
      fit(g, String(r[0]), 62, y + 3, 40, 70, '#ffe27a'); g.fillStyle = r[2] || '#888'; g.fillRect(108, y - 17, 34, 36); fit(g, String(r[1]), 160, y + 3, 38, 610, '#fff', 800, 'left'); fit(g, String(r[3] === undefined ? '' : r[3]), 988, y + 3, 40, 200, '#fff', 900, 'right');
    });
    if (B.next) fit(g, B.next, 512, 551, 34, 960, '#9fe8ff', 700);
    g.restore(); this.tex.needsUpdate = true;
    if (B.left !== this._left) {
      this._left = B.left; const c = this.lapTex.userData; c.g.fillStyle = '#0a0a0c'; c.g.fillRect(0, 0, 256, 256); fit(c.g, B.left > 0 ? String(B.left) : '–', 128, 140, 210, 236, '#ffb21a'); this.lapTex.needsUpdate = true;
    }
  }

  ring() { this.swing = 1; }

  update(dt, camera, S) {
    this.t += dt;
    this.crowd.update(dt, camera, S.excite, S.focus);
    this.ribbon.offset.x = (this.ribbon.offset.x + dt * (0.02 + 0.08 * S.excite)) % 1;
    this.swing = Math.max(0, this.swing - dt / 6); this.bell.rotation.x = 0.7 * this.swing * Math.sin(this.t * 13);
    const d = 0.15 + 0.85 * S.dim; this.lampM.color.setRGB(9 * d, 8.6 * d, 7.8 * d);
  }

  dispose() { this.crowd.dispose(); }
}
export { FONT };
