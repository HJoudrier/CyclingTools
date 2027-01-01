/* author : Hugo Joudrier-Faure */
/* Wattlas — un parcours en maquette 3D (écran de jeu) : un morceau de terrain en relief, la route posée dessus et colorée selon la pente, le départ,
 * l'arrivée et les côtes. Elle tourne doucement ; un doigt la tourne et l'incline, deux doigts ou la molette la rapprochent.
 *   const v = PYR.routeRelief.mount(box, { region: () => ({ x, y, w, h }) });     // null sans WebGL (promesse) ; region : la place libre dans box (px)
 *   v.show(key, profile, { fiction, climbs: [{ km, name, cat }], sprints: [{ km, name }], from });     // sans climbs : les côtes trouvées dans le profil ; from (m) : on ne court que la suite, le début est gris
 *    v.fit();  v.destroy();
 * Relief : le vrai, lu dans les tuiles d'altitude Terrarium (Terrain Tiles, AWS), ou inventé autour des altitudes de la route (parcours du jeu, sans réseau).
 * Dans les deux cas le terrain est ramené à l'altitude de la route le long de celle-ci : elle repose toujours dessus.
 * Le calcul (frame, trace, invent, settle, paint) est sans DOM. Repère : x vers l'est, z vers le sud, en mètres depuis le milieu du cadre. */
(function (PYR) {
  'use strict';

  const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';     // altitude = R × 256 + V + B / 256 − 32768
  const DEM_TILES = 3, DEM_ZOOM = 13, DEM_WAIT = 6000;
  const FINE = 384;               // mailles du relief sur le grand côté ; le modèle affiché en garde une sur deux
  const ROAD = 900;               // points de la route
  const DEG = Math.PI / 180, M = 111320;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- calcul ---------- */

  /** Cadre du parcours : { lat0, lng0, kx, w, d (m), nx, nz (mailles fines, paires), cell (m) }. */
  function frame(p) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < p.n; i++) { a = Math.min(a, p.lat[i]); b = Math.max(b, p.lat[i]); c = Math.min(c, p.lng[i]); d = Math.max(d, p.lng[i]); }
    const lat0 = (a + b) / 2, lng0 = (c + d) / 2, kx = Math.cos(lat0 * DEG) * M, w0 = (d - c) * kx, d0 = (b - a) * M, ext = Math.max(w0, d0, 400);
    const w = Math.max(w0, 0.45 * ext) + 0.3 * ext, dd = Math.max(d0, 0.45 * ext) + 0.3 * ext, cell = Math.max(w, dd) / FINE;
    const nx = 2 * Math.round(w / cell / 2), nz = 2 * Math.round(dd / cell / 2);
    return { lat0, lng0, kx, w: nx * cell, d: nz * cell, nx, nz, cell };
  }

  /** La route à pas régulier : x, z (m dans le cadre), alt (m), grade (pente lissée), step (m), n. */
  function trace(p, F) {
    const X = new Float64Array(p.n), Z = new Float64Array(p.n), S = new Float64Array(p.n);
    for (let i = 0; i < p.n; i++) {
      X[i] = (p.lng[i] - F.lng0) * F.kx; Z[i] = -(p.lat[i] - F.lat0) * M;
      if (i) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    }
    const L = S[p.n - 1], n = clamp(Math.round(L / 15), 60, ROAD), step = L / (n - 1), R = { n, step, length: L, x: new Float64Array(n), z: new Float64Array(n), alt: new Float64Array(n), grade: new Float64Array(n) };
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * step;
      while (j < p.n - 2 && S[j + 1] < s) j++;
      const k = clamp((s - S[j]) / Math.max(1e-6, S[j + 1] - S[j]), 0, 1);
      R.x[i] = lerp(X[j], X[j + 1], k); R.z[i] = lerp(Z[j], Z[j + 1], k); R.alt[i] = p.ele ? lerp(p.ele[j], p.ele[j + 1], k) : 0;
    }
    const half = Math.max(1, Math.round(Math.max(120, L * 0.006) / step));
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - half), b = Math.min(n - 1, i + half); R.grade[i] = (R.alt[b] - R.alt[a]) / ((b - a) * step); }
    return R;
  }

  /** Bruit de valeur lissé, de −1 à 1. */
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const r = (p, q) => { let t = Math.imul(p, 374761393) ^ Math.imul(q, 668265263); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 2147483648 - 1; };
    return lerp(lerp(r(i, j), r(i + 1, j), a), lerp(r(i, j + 1), r(i + 1, j + 1), a), b);
  }
  function fbm(x, y, n) { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * noise(x, y); x = x * 2.03 + 17.3; y = y * 2.03 - 9.1; a *= 0.5; } return s; }

  /** Altitude lue dans une grille à (i, j), entre ses mailles. */
  function at(h, nx, nz, i, j) {
    const x = clamp(i, 0, nx), z = clamp(j, 0, nz), a = Math.min(nx - 1, Math.floor(x)), b = Math.min(nz - 1, Math.floor(z)), u = x - a, v = z - b, w = nx + 1, k = b * w + a;
    return lerp(lerp(h[k], h[k + 1], u), lerp(h[k + w], h[k + w + 1], u), v);
  }

  /** Relief inventé : les altitudes de la route étendues alentour, puis des crêtes qui grandissent en s'en éloignant, à la mesure du dénivelé. */
  function invent(F, R) {
    const Q = 6, cx = F.nx / Q | 0, cz = F.nz / Q | 0, base = new Float32Array((cx + 1) * (cz + 1)), far = new Float32Array(base.length), ext = Math.max(F.w, F.d), st = Math.max(1, Math.round(R.n / 260));
    let lo = Infinity, hi = -Infinity;
    for (const e of R.alt) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
    const soft = (0.02 * ext) ** 2;
    for (let j = 0, k = 0; j <= cz; j++) for (let i = 0; i <= cx; i++, k++) {
      const x = (i / cx - 0.5) * F.w, z = (j / cz - 0.5) * F.d; let s = 0, w = 0, m = Infinity;
      for (let q = 0; q < R.n; q += st) { const d = (R.x[q] - x) ** 2 + (R.z[q] - z) ** 2, g = 1 / ((d + soft) * (d + soft)); s += g * R.alt[q]; w += g; if (d < m) m = d; }
      base[k] = s / w; far[k] = Math.sqrt(m) / ext;
    }
    const h = new Float32Array((F.nx + 1) * (F.nz + 1)), amp = clamp((hi - lo) * 0.4, 12, 520), f = 5 / ext, seed = (R.alt[0] * 7 + R.length) % 1000;
    for (let j = 0, k = 0; j <= F.nz; j++) for (let i = 0; i <= F.nx; i++, k++) {
      const u = i / F.nx * cx, v = j / F.nz * cz, x = i * F.cell * f + seed, z = j * F.cell * f, d = at(far, cx, cz, u, v);
      const ridge = 1 - 2 * Math.abs(fbm(x, z, 5)) * 1.6, hill = fbm(x * 0.6 + 40, z * 0.6, 3);
      h[k] = Math.max(1, at(base, cx, cz, u, v) + amp * smooth(0.015, 0.3, d) * (0.75 * ridge + 0.9 * hill - 0.1) + amp * 0.05 * fbm(x * 5, z * 5, 2));
    }
    return h;
  }

  /** Ramène le terrain à la route le long de celle-ci. */
  function settle(h, F, R) {
    const w = F.nx + 1, sum = new Float32Array(h.length), wt = new Float32Array(h.length), r = 5, sub = Math.max(1, Math.ceil(R.step / F.cell));
    for (let q = 0; q < R.n - 1; q++) for (let s = 0; s < sub; s++) {
      const t = s / sub, gx = lerp(R.x[q], R.x[q + 1], t) / F.cell + F.nx / 2, gz = lerp(R.z[q], R.z[q + 1], t) / F.cell + F.nz / 2, e = lerp(R.alt[q], R.alt[q + 1], t);
      for (let j = Math.max(0, Math.ceil(gz - r)); j <= Math.min(F.nz, gz + r); j++) for (let i = Math.max(0, Math.ceil(gx - r)); i <= Math.min(F.nx, gx + r); i++) {
        const d = ((i - gx) ** 2 + (j - gz) ** 2) / (r * r); if (d >= 1) continue;
        const g = (1 - d) ** 3 * 6 / sub; sum[j * w + i] += g * e; wt[j * w + i] += g;
      }
    }
    for (let k = 0; k < h.length; k++) if (wt[k]) { const a = Math.min(1, wt[k]); h[k] = lerp(h[k], sum[k] / wt[k], a); }
    return h;
  }

  /** Adoucit le relief : sur un très long parcours, chaque crête agrandie deviendrait une aiguille. */
  function soften(h, F, times) {
    const w = F.nx + 1, t = new Float32Array(h.length);
    for (let q = 0; q < times; q++) {
      for (let k = 0, j = 0; j <= F.nz; j++) for (let i = 0; i <= F.nx; i++, k++) t[k] = (h[i ? k - 1 : k] + 2 * h[k] + h[i < F.nx ? k + 1 : k]) / 4;
      for (let k = 0, j = 0; j <= F.nz; j++) for (let i = 0; i <= F.nx; i++, k++) h[k] = (t[j ? k - w : k] + 2 * t[k] + t[j < F.nz ? k + w : k]) / 4;
    }
    return h;
  }

  /** Relief agrandi pour qu'il se voie : les sommets au huitième environ du grand côté, de ×1 à ×8. */
  function exaggerate(F, range) { return clamp(0.125 * Math.max(F.w, F.d) / Math.max(1, range), 1, 8); }

  const TONES = [[0, [112, 158, 82]], [500, [132, 166, 88]], [1100, [116, 148, 80]], [1700, [150, 156, 98]], [2200, [168, 158, 122]], [2700, [186, 180, 168]], [3100, [240, 244, 248]]];
  /** Peinture du terrain, ombrage compris : prés, bois, alpages, roche et neige selon l'altitude et la pente. Remplit out (RVBA, (nx + 1) × (nz + 1)). */
  function paint(h, F, ex, real, out) {
    const w = F.nx + 1, k2 = ex / (2 * F.cell), sx = -0.55, sy = 0.68, sz = -0.48;
    for (let j = 0, k = 0; j <= F.nz; j++) for (let i = 0; i <= F.nx; i++, k++) {
      const l = h[i ? k - 1 : k], r = h[i < F.nx ? k + 1 : k], u = h[j ? k - w : k], d = h[j < F.nz ? k + w : k], gx = (r - l) * k2, gz = (d - u) * k2, e = h[k], slope = Math.hypot(r - l, d - u) / (2 * F.cell);
      const n = fbm(i / 23, j / 23, 3), a = e + 160 * n;
      let q = 0; while (q < TONES.length - 2 && a > TONES[q + 1][0]) q++;
      const t = clamp((a - TONES[q][0]) / (TONES[q + 1][0] - TONES[q][0]), 0, 1), A = TONES[q][1], B = TONES[q + 1][1];
      const wood = smooth(-0.12, 0.42, fbm(i / 17 + 60, j / 17, 4) + slope * 0.3) * (1 - smooth(1650, 2050, a)) * 0.75, rock = smooth(0.42, 0.85, slope) * smooth(900, 1700, e), sea = real && e <= 0.5 ? 1 : 0;
      const light = clamp(0.45 + 0.8 * Math.max(0, (-gx * sx + sy - gz * sz) / Math.sqrt(1 + gx * gx + gz * gz)), 0, 1.25);
      for (let c = 0; c < 3; c++) {
        let v = lerp(A[c], B[c], t); v = lerp(v, [54, 98, 58][c], wood); v = lerp(v, [146, 140, 134][c], rock);
        out[4 * k + c] = sea ? [92, 148, 190][c] : v * light;
      }
      out[4 * k + 3] = 255;
    }
    return out;
  }

  const merc = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * DEG / 2)) / (2 * Math.PI);
  /** Tuiles d'altitude du cadre : le zoom le plus fin qui tient dans 3 × 3. */
  function tiles(F) {
    const x0 = (F.lng0 - F.w / 2 / F.kx + 180) / 360, x1 = (F.lng0 + F.w / 2 / F.kx + 180) / 360, y0 = merc(F.lat0 + F.d / 2 / M), y1 = merc(F.lat0 - F.d / 2 / M);
    for (let z = DEM_ZOOM; ; z--) {
      const n = 2 ** z, a = Math.floor(x0 * n), b = Math.floor(y0 * n), nx = Math.floor(x1 * n) - a + 1, ny = Math.floor(y1 * n) - b + 1;
      if (z === 0 || (nx <= DEM_TILES && ny <= DEM_TILES)) return { z, a, b, nx, ny, n };
    }
  }

  /** Couleur de la route au point i (rouge, vert, bleu, 0 à 1) : la pente, ou du gris avant le départ (from, m) d'une course raccourcie. */
  const GREY = [0.42, 0.43, 0.48];
  const roadColor = (R, i, from) => (from > 0 && i * R.step < from ? GREY : PYR.routeThumb.gradeColor(R.grade[i]));

  PYR.routeRelief = { frame, trace, invent, soften, settle, exaggerate, paint, tiles, at, mount, roadColor, marks, passages, GREY };

  /* ---------- le vrai relief ---------- */

  const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('tuile')); i.src = src; });
  async function survey(F) {
    const t = tiles(F), cv = document.createElement('canvas'), W = cv.width = t.nx * 256, H = cv.height = t.ny * 256, g = cv.getContext('2d', { willReadFrequently: true }), jobs = [];
    for (let j = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) jobs.push(picture(DEM_URL.replace('{z}', t.z).replace('{x}', ((t.a + i) % t.n + t.n) % t.n).replace('{y}', t.b + j)).then((im) => g.drawImage(im, i * 256, j * 256)));
    await Promise.race([Promise.all(jobs), new Promise((ok, no) => { setTimeout(() => no(new Error(trad('délai'))), DEM_WAIT); })]);
    const px = g.getImageData(0, 0, W, H).data, alt = new Float32Array(W * H), h = new Float32Array((F.nx + 1) * (F.nz + 1));
    for (let k = 0; k < alt.length; k++) alt[k] = Math.max(0, px[4 * k] * 256 + px[4 * k + 1] + px[4 * k + 2] / 256 - 32768);
    for (let j = 0, k = 0; j <= F.nz; j++) {
      const y = (merc(F.lat0 + (F.nz / 2 - j) * F.cell / M) * t.n - t.b) * 256 - 0.5;
      for (let i = 0; i <= F.nx; i++, k++) h[k] = at(alt, W - 1, H - 1, ((F.lng0 + (i - F.nx / 2) * F.cell / F.kx + 180) / 360 * t.n - t.a) * 256 - 0.5, y);
    }
    return h;
  }

  /* ---------- la vue ---------- */

  const kept = new Map();       // les derniers terrains calculés : revenir à un parcours ne redemande rien
  async function ground(key, p, fiction) {
    if (kept.has(key)) return kept.get(key);
    const F = frame(p), R = trace(p, F);
    let h = null, real = false;
    if (!fiction && p.hasEle !== false) try { h = await survey(F); real = true; } catch (e) { h = null; }
    if (!h) h = invent(F, R);
    if (real) soften(h, F, F.cell > 220 ? 5 : F.cell > 90 ? 3 : 1);
    settle(h, F, R);
    let lo = Infinity, hi = -Infinity;
    for (const e of h) { if (e < lo) lo = e; if (e > hi) hi = e; }
    const G = { F, R, h, lo, hi, ex: exaggerate(F, hi - lo), real };
    if (real || fiction) { kept.set(key, G); if (kept.size > 6) kept.delete(kept.keys().next().value); }
    return G;
  }

  function model(T, G, rad) {
    const { F, R, h, lo, ex } = G, K = 10 / Math.max(F.w, F.d), nx = F.nx / 2, nz = F.nz / 2, w = nx + 1, y = (e) => (e - lo) * K * ex, root = new T.Group();
    // le terrain, une maille fine sur deux
    const H = new Float32Array(w * (nz + 1)), pos = new Float32Array(H.length * 3), uv = new Float32Array(H.length * 2), idx = new Uint32Array(nx * nz * 6);
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) {
      H[k] = h[2 * j * (F.nx + 1) + 2 * i];
      pos[3 * k] = (2 * i - nx) * F.cell * K; pos[3 * k + 1] = y(H[k]); pos[3 * k + 2] = (2 * j - nz) * F.cell * K; uv[2 * k] = (2 * i + 0.5) / (F.nx + 1); uv[2 * k + 1] = (2 * j + 0.5) / (F.nz + 1);
    }
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * w + i; idx.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], k); k += 6; }
    const geo = (p, i, more) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); for (const [n, v, s] of more || []) g.setAttribute(n, new T.BufferAttribute(v, s)); g.setIndex(new T.BufferAttribute(i, 1)); return g; };
    const cv = document.createElement('canvas'); cv.width = F.nx + 1; cv.height = F.nz + 1;
    const c2 = cv.getContext('2d'), im = c2.createImageData(cv.width, cv.height); paint(h, F, ex * 0.8, G.real, im.data); c2.putImageData(im, 0, 0);
    const tex = new T.CanvasTexture(cv); tex.flipY = false; tex.anisotropy = 4; if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
    root.add(new T.Mesh(geo(pos, idx, [['uv', uv, 2]]), new T.MeshBasicMaterial({ map: tex })));
    // le socle de terre
    const edge = [], deep = -0.35;
    for (let i = 0; i <= nx; i++) edge.push(i); for (let j = 1; j <= nz; j++) edge.push(j * w + nx); for (let i = nx - 1; i >= 0; i--) edge.push(nz * w + i); for (let j = nz - 1; j >= 0; j--) edge.push(j * w);
    const sp = new Float32Array(edge.length * 6), sc = new Float32Array(edge.length * 6), si = new Uint32Array((edge.length - 1) * 6);
    edge.forEach((k, i) => { sp.set([pos[3 * k], pos[3 * k + 1], pos[3 * k + 2], pos[3 * k], deep, pos[3 * k + 2]], i * 6); sc.set([0.36, 0.24, 0.17, 0.13, 0.09, 0.09], i * 6); if (i) { const a = 2 * i - 2; si.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], (i - 1) * 6); } });
    root.add(new T.Mesh(geo(sp, si, [['color', sc, 3]]), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
    // la route (rad : sa demi-largeur) : un liseré blanc, et dessus la couleur de la pente ; derrière une montagne, on la devine
    const pt = (i) => [R.x[i] * K, y(at(H, nx, nz, (R.x[i] / F.cell + F.nx / 2) / 2, (R.z[i] / F.cell + F.nz / 2) / 2)), R.z[i] * K], P = Array.from({ length: R.n }, (_, i) => pt(i)), C = new T.Color();
    const band = (r, tall, up, color) => {
      const SIDE = 7, bp = new Float32Array(R.n * SIDE * 3), bc = new Float32Array(bp.length), bi = new Uint32Array((R.n - 1) * (SIDE - 1) * 6);
      for (let i = 0; i < R.n; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(R.n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / l, sz = (b[0] - a[0]) / l, c = color(i);
        for (let s = 0; s < SIDE; s++) { const g = Math.PI * s / (SIDE - 1), o = Math.cos(g) * r; bp.set([P[i][0] + sx * o, P[i][1] + up + Math.sin(g) * tall, P[i][2] + sz * o], (i * SIDE + s) * 3); bc.set(c, (i * SIDE + s) * 3); }
      }
      for (let i = 0, k = 0; i < R.n - 1; i++) for (let s = 0; s < SIDE - 1; s++) { const a = i * SIDE + s; bi.set([a, a + 1, a + SIDE, a + 1, a + SIDE + 1, a + SIDE], k); k += 6; }
      return geo(bp, bi, [['color', bc, 3]]);
    };
    const top = band(rad, rad, 0.03, () => [1, 1, 1]), rim = band(rad * 1.75, rad * 0.5, 0.012, () => [1, 1, 1]);
    root.add(new T.Mesh(rim, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })), new T.Mesh(top, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
    const ghost = new T.Mesh(top, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: 0.4, depthWrite: false, depthFunc: T.GreaterDepth })); ghost.renderOrder = 2;
    root.add(ghost);
    /** Une boule par sprint (verte) ou côte (blanche à cœur rouge), même quand son nom n'a pas la place de s'afficher. */
    const pins = new T.Group(); root.add(pins);
    function pin(ms) {
      pins.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); pins.clear();
      for (const m of ms) if (/cote|sprint/.test(m.cls)) {
        const past = /passe/.test(m.cls), s = /sprint/.test(m.cls), dot = (r, up, color) => { const b = new T.Mesh(new T.SphereGeometry(r, 14, 10), new T.MeshBasicMaterial({ color })); b.position.set(P[m.i][0], P[m.i][1] + up, P[m.i][2]); pins.add(b); };
        dot(0.1, 0.07, past ? 0x8b8996 : s ? TINT.s : TINT.kom); if (!s && !past) dot(0.078, 0.105, 0xd62828);
      }
    }
    /** Colorie la route pour un départ à `from` mètres. */
    function cut(from) {
      for (const [g, of] of [[top, (i) => roadColor(R, i, from)], [rim, (i) => (from > 0 && i * R.step < from ? [0.72, 0.73, 0.78] : [1, 1, 1])]]) {
        const a = g.attributes.color, SIDE = a.count / R.n;
        for (let i = 0; i < R.n; i++) { const c = of(i); C.setRGB(c[0], c[1], c[2]); if (T.SRGBColorSpace && C.convertSRGBToLinear) C.convertSRGBToLinear(); for (let k = 0; k < SIDE; k++) a.setXYZ(i * SIDE + k, C.r, C.g, C.b); }
        a.needsUpdate = true;
      }
    }
    return { root, tex, P, cut, pin, G, w: F.w * K, d: F.d * K, h: y(G.hi) };
  }

  /** Passages d'un parcours pour la maquette : { climbs, sprints, bare }. Une étape d'une course par étapes n'a que ses vraies côtes, même s'il n'y en a pas ; ailleurs, sans côte placée, celles du profil (null) ; bare : une course d'un jour ne classe pas ses côtes, elles restent sans pastille. */
  function passages(it) {
    const cps = it.data.checkpoints || [], climbs = cps.filter((c) => c.type === 'kom'), sprints = cps.filter((c) => c.type === 'sprint' && !c.hors), x = it.wt && PYR.worldTour.lookup(it.wt.key);
    const tour = !!x && PYR.worldTour.isTour(x.race);
    return { climbs: climbs.length || tour ? climbs : null, sprints, bare: !!it.wt && !tour && !climbs.length };
  }

  /** Drapeau planté au point (3, 45) : à damier pour l'arrivée, un fanion vert triangulaire pour le départ. */
  function flagSvg(kind) {
    const COLS = 6, ROWS = 4, cw = 28 / COLS, rh = 20 / ROWS, wave = (c) => 1.6 * Math.sin(c / COLS * Math.PI * 1.7), pt = (c, r) => `${(3 + c * cw).toFixed(1)} ${(3 + r * rh + wave(c)).toFixed(1)}`;
    const line = (r, back) => { const l = Array.from({ length: COLS + 1 }, (_, c) => pt(c, r)); return (back ? l.reverse() : l).join('L'); };
    let dark = '';
    if (kind === 'fin') for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if ((c + r) % 2 === 0) dark += `M${pt(c, r)}L${pt(c + 1, r)}L${pt(c + 1, r + 1)}L${pt(c, r + 1)}Z`;
    return `<svg viewBox="0 0 34 46" aria-hidden="true"><path class="hampe" d="M3 2V45"/><path class="toile ${kind}" d="${kind === 'fin' ? `M${line(0)}L${line(ROWS, true)}Z` : 'M3 3Q17 6 31 13Q17 20 3 23Z'}"/>${dark ? `<path class="damier" d="${dark}"/>` : ''}</svg>`;
  }

  /** Ce qui est posé sur la maquette, le plus important d'abord : arrivée et départ (flag : un drapeau, sans texte), puis les côtes les plus dures et les sprints ; tag : la pastille (S, 4 à 1, HC) ; from (m) : ton départ, et ce qui est avant passe à la fin, en gris. */
  const RANK = { hc: 0, 1: 1, s: 1.5, 2: 2, 3: 3, 4: 4 }, TINT = { s: 0x1d9a4a, kom: 0xffffff };
  function marks(G, given, from = 0, sprints = []) {
    const { R } = G, climbs = given || PYR.classif.findClimbs(R.alt, R.step).filter((c) => c.cat).map((c) => ({ km: c.end / 1000, cat: c.cat })), last = R.n - 1, at_ = (km) => clamp(Math.round(km * 1000 / R.step), 0, last), m = (i) => `${PYR.util.fmt(R.alt[i])} m`, out = [];
    out.push({ i: last, name: trad('Arrivée'), flag: 'fin', cls: 'drapeau' }, { i: at_(from / 1000), name: from > 0 ? trad('Ton départ') : trad('Départ'), flag: 'debut', cls: 'drapeau' });
    for (const c of climbs.concat(sprints.map((s) => Object.assign({}, s, { cat: 's' }))).sort((a, b) => RANK[a.cat] - RANK[b.cat])) {
      const i = at_(c.km), s = c.cat === 's', tag = s ? 'S' : String(c.cat).toUpperCase();
      if (i >= last * 0.985) { if (!s && !out[0].tag) out[0].tag = tag; continue; }          // un sommet à l'arrivée : sa pastille se met sous le drapeau
      out.push({ i, tag, name: c.name || (s ? 'Sprint' : PYR.classif.catOf(c.cat).name.replace(/^h/, 'H')), say: s ? `sprint, km ${PYR.util.fmt(c.km)}` : m(i), cls: (s ? 'sprint' : 'cote') + (i * R.step < from ? ' passe' : '') });
    }
    if (from > 0) { out.sort((a, b) => /passe/.test(a.cls) - /passe/.test(b.cls)); out.push({ i: 0, name: trad('Départ de la course'), flag: 'debut', cls: 'drapeau passe' }); }
    return out;
  }

  /** Pose la maquette dans box ; rien (null) sans WebGL. */
  async function mount(box, o) {
    const T = await PYR.routeThumb.loadThree();
    if (!T) return null;
    let gl;
    try { gl = new T.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return null; }
    gl.setClearColor(0, 0); gl.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const el = gl.domElement, names = document.createElement('div'), scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.5, 400), v3 = new T.Vector3(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    names.className = 'relief-noms'; el.className = 'relief-vue'; box.append(el, names);
    const V = { now: null, key: '', az: 0.5, el: 0.62, zoom: 1, hold: 0, up: 1, raf: 0, last: 0, dead: false, dirty: true }, fingers = new Map();

    /** Le départ choisi : la route grise avant lui, les noms, sans refaire le terrain. */
    function start() {
      const N = V.now, from = (V.x.from || 0) * N.G.R.length / N.km;
      if (N.from === from) return;
      N.from = from; N.cut(from); names.replaceChildren(); N.marks = marks(N.G, V.x.climbs, from, V.x.sprints); if (V.x.bare) for (const m of N.marks) m.tag = ''; N.pin(N.marks); V.dirty = true;
      for (const m of N.marks) {
        const s = m.el = document.createElement('span'), t = m.tag ? document.createElement('em') : ''; s.className = m.cls; names.append(s);
        if (t) { t.className = 'repere ' + (m.tag === 'S' ? 'sprint' : 'kom'); t.textContent = m.tag; }
        if (m.flag) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', m.name); s.innerHTML = flagSvg(m.flag); s.append(t); continue; }
        const b = document.createElement('b'), i = document.createElement('small'); b.append(t, m.name); i.textContent = m.say; s.append(b, i);
      }
    }
    const drop = () => { if (!V.now) return; scene.remove(V.now.root); V.now.root.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); V.now.tex.dispose(); V.now = null; names.replaceChildren(); };
    function look() {
      const W = box.clientWidth, H = box.clientHeight, r = o.region(), N = V.now;
      if (!W || !H || !N || r.w < 40 || r.h < 40) return false;
      const half = Math.tan(cam.fov * DEG / 2), ty = half * r.h / H, tx = half * r.w / H, diag = Math.hypot(N.w, N.d) / 2;
      const dist = Math.max(diag * 0.9 / tx, (diag * Math.sin(V.el) * 0.92 + N.h * 0.5) / ty) / V.zoom + diag * 0.45, up = N.h * 0.3;
      cam.aspect = W / H; cam.setViewOffset(W, H, W / 2 - (r.x + r.w / 2), H / 2 - (r.y + r.h / 2), W, H);
      cam.position.set(Math.sin(V.az) * Math.cos(V.el) * dist, up + Math.sin(V.el) * dist, Math.cos(V.az) * Math.cos(V.el) * dist); cam.lookAt(0, up, 0); cam.updateMatrixWorld();
      return true;
    }
    /** Au-dessus de leur point, sans se toucher ni sortir de la place libre : le départ et l'arrivée, par leur drapeau, puis la pastille de chaque sprint et de chaque côte (au bout d'une tige s'il le faut), puis leurs noms, les plus importants d'abord. */
    function label() {
      const W = box.clientWidth, H = box.clientHeight, r = o.region(), used = new Map(), all = V.now.marks, touch = (m, b) => [...used].some(([n, u]) => n !== m && b[0] < u[2] + 3 && b[2] > u[0] - 3 && b[1] < u[3] + 2 && b[3] > u[1] - 2),
        free = (b) => b[0] > r.x - 8 && b[2] < r.x + r.w + 8 && b[1] > r.y - 6 && b[3] < r.y + r.h + 8;
      const place = (m, short, lift = 0) => {
        const k = short ? 'court' : 'long', d = m[k] || (m.el.classList.toggle('court', short), m[k] = [m.el.offsetWidth, m.el.offsetHeight]), up = (short ? 9 : 14) + lift;
        const b = [m.x - d[0] / 2, m.y - d[1] - up, m.x + d[0] / 2, m.y - 4 - lift];
        if (!free(b) || touch(m, b)) return false;
        used.set(m, b); m.short = short; m.up = up;
        return true;
      };
      /** Un drapeau a le pied sur son point et flotte à droite, ou à gauche s'il gêne. Rend sa place : la toile, et la pastille qu'elle abrite ; le bas de la hampe ne gêne personne. */
      const cloth = (m, left) => {
        const w = m.w || (m.w = m.el.offsetWidth), t = m.h || (m.h = m.el.offsetHeight), foot = w * 3 / 34, x = left ? m.x - w + foot : m.x - foot, y = m.y - t;
        return { left, at: [x, y], b: [x, y, x + w, m.tag ? m.y : y + t * 0.55] };
      };
      const plant = (m, q) => { used.set(m, q.b); m.left = q.left; m.at = q.at; }, sides = (m) => [cloth(m, false), cloth(m, true)].filter((q) => free(q.b));
      /** Arrivée et départ, toujours là tous les deux : trop proches, ils se tournent le dos. */
      const pair = (a, z) => {
        const p = sides(a)[0], q = p && (used.set(a, p.b), sides(z).find((s) => !touch(z, s.b)));
        if (p && q) { plant(a, p); plant(z, q); return; }
        used.clear();
        for (const [m, left] of [[a, a.x < z.x], [z, a.x >= z.x]]) { const s = cloth(m, left), o = sides(m); if (free(s.b)) plant(m, s); else if (o.length) plant(m, o[0]); }
      };
      for (const m of all) { const p = V.now.P[m.i]; v3.set(p[0], (p[1] + (m.flag ? 0.05 : 0.12)) * V.up, p[2]).project(cam); m.x = (v3.x + 1) / 2 * W; m.y = (1 - v3.y) / 2 * H; }
      pair(all[0], all[1]);
      for (const m of all) if (m.tag && !m.flag) [0, 14, 28, 42, 56, 70].some((lift) => place(m, true, lift));
      for (const m of all) if (m.flag && /passe/.test(m.cls)) { const q = sides(m).find((s) => !touch(m, s.b)); if (q) plant(m, q); }
      let full = 0;
      for (const m of all) if (!m.flag && full < o.most() && place(m, false)) full++;
      for (const m of all) {
        const b = used.get(m), at = m.flag ? m.at : b; m.el.classList.toggle('vu', !!b); if (!b) continue;
        if (m.flag) m.el.classList.toggle('gauche', m.left); else { m.el.classList.toggle('court', m.short); m.el.style.setProperty('--tige', m.up + 'px'); }
        m.el.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
      }
    }
    function draw(t) {
      V.raf = requestAnimationFrame(draw);
      if (t - V.last < 30 || !V.now) return;
      const dt = Math.min(0.1, (t - V.last) / 1000); V.last = t;
      if (V.up < 1) { V.rise = Math.min(1, V.rise + dt / 0.8); V.up = Math.max(0.02, 1 - (1 - V.rise) ** 3); V.now.root.scale.y = V.up; V.dirty = true; }
      if (fingers.size) V.hold = 6; else if (V.hold > 0) V.hold -= dt; else if (!calm) { V.az += dt * 0.13; V.dirty = true; }
      if (!V.dirty || !look()) return;
      V.dirty = false; gl.render(scene, cam); label();
    }

    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch (err) { /* doigt déjà levé */ } });
    el.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId); if (!f) return;
      if (fingers.size === 2) { const a = spread(); f.x = e.clientX; f.y = e.clientY; V.zoom = clamp(V.zoom * spread() / Math.max(1, a), 0.7, 4); } else if (fingers.size === 1) { V.az -= (e.clientX - f.x) * 0.008; V.el = clamp(V.el + (e.clientY - f.y) * 0.006, 0.2, 1.45); f.x = e.clientX; f.y = e.clientY; }
      V.dirty = true;
    });
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => fingers.delete(e.pointerId));
    el.addEventListener('wheel', (e) => { e.preventDefault(); V.zoom = clamp(V.zoom * Math.exp(-e.deltaY * 0.0012), 0.7, 4); V.hold = 6; V.dirty = true; }, { passive: false });
    const fit = () => { gl.setSize(box.clientWidth, box.clientHeight, false); V.dirty = true; };
    const lost = () => { if (!V.dead && o.lost) o.lost(); };
    el.addEventListener('webglcontextlost', lost);
    fit(); V.raf = requestAnimationFrame(draw);

    return {
      /** Montre un parcours ; l'ancien reste en place tant que le terrain du nouveau se prépare. Renvoie vrai si c'est bien lui qui est affiché. */
      async show(key, p, x) {
        V.x = x;
        if (key === V.key) { if (V.now) start(); return !!V.now; }
        V.key = key;
        const G = await ground(key, p, x.fiction);
        if (V.dead || V.key !== key) return false;
        drop();
        V.now = model(T, G, clamp(34 / o.region().w, 0.05, 0.11)); V.now.real = G.real; V.now.km = p.length || G.R.length; start();
        scene.add(V.now.root); V.zoom = 1; V.el = 0.62; V.rise = 0; V.up = calm ? 1 : 0.02; V.now.root.scale.y = V.up; V.dirty = true;
        return true;
      },
      fit, get real() { return !!(V.now && V.now.real); }, get state() { return V; },
      destroy() { V.dead = true; cancelAnimationFrame(V.raf); drop(); gl.dispose(); gl.forceContextLoss(); el.remove(); names.remove(); },
    };
  }
})(globalThis.PYR = globalThis.PYR || {});
