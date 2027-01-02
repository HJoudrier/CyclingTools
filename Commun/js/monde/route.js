/* Bike3D — conversion d'un tracé GPX en route 3D exploitable (rééchantillonnage, lissage, requêtes spatiales). */
(function (root) {
  'use strict';
  const B3D = root.B3D = root.B3D || {};
  const { clamp } = B3D.util;

  const EARTH_R = 6371000;
  const DEG = Math.PI / 180;
  const EXT_LEN = 250; // prolongement virtuel de la route avant le départ et après l'arrivée (m)
  const CELL = 20; // taille des cellules de la grille spatiale des segments
  const COARSE_STEP = 4; // un échantillon grossier tous les 4 échantillons
  const COARSE_CELL = 100;
  // passages multiples au même endroit (tours de circuit, aller-retour, rond-point pris dans plusieurs sens)
  const MERGE = 8; // m : deux passages parallèles plus proches que cela suivent la même chaussée
  const TIE = 12; // m : autour d'une rencontre, deux passages plus proches que cela sont à la même altitude
  const FIRST = 8; // passages de référence en un même endroit : les tours suivants se calent sur les premiers
  const APART = 30; // m de parcours au moins entre deux points pour qu'il s'agisse de deux passages

  function gaussianSmooth(src, sigma) {
    const n = src.length;
    if (sigma <= 0 || n < 3) return Float64Array.from(src);
    const r = Math.ceil(sigma * 3);
    const w = new Float64Array(2 * r + 1);
    for (let k = -r; k <= r; k++) w[k + r] = Math.exp(-(k * k) / (2 * sigma * sigma));
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, ws = 0;
      for (let k = -r; k <= r; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        s += src[j] * w[k + r];
        ws += w[k + r];
      }
      out[i] = s / ws;
    }
    return out;
  }

  function medianFilter(src, half) {
    const n = src.length;
    const out = new Float64Array(n);
    const buf = [];
    for (let i = 0; i < n; i++) {
      buf.length = 0;
      for (let k = -half; k <= half; k++) buf.push(src[clamp(i + k, 0, n - 1)]);
      buf.sort((a, b) => a - b);
      out[i] = buf[half];
    }
    return out;
  }

  // Rééchantillonne une polyligne (x,z,y) à pas constant, avec la distance du parcours ds à chaque point. Renvoie aussi le pas exact.
  function resample(xs, zs, ys, step, ds) {
    const n = xs.length;
    const cum = new Float64Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    const total = cum[n - 1];
    const count = Math.max(2, Math.round(total / step));
    const sp = total / count;
    const ox = new Float64Array(count + 1), oz = new Float64Array(count + 1), oy = new Float64Array(count + 1), od = new Float64Array(count + 1);
    let j = 0;
    for (let k = 0; k <= count; k++) {
      const s = Math.min(k * sp, total);
      while (j < n - 2 && cum[j + 1] < s) j++;
      const segLen = cum[j + 1] - cum[j];
      const f = segLen > 1e-9 ? (s - cum[j]) / segLen : 0;
      ox[k] = xs[j] + (xs[j + 1] - xs[j]) * f;
      oz[k] = zs[j] + (zs[j + 1] - zs[j]) * f;
      oy[k] = ys[j] + (ys[j + 1] - ys[j]) * f;
      od[k] = ds[j] + (ds[j + 1] - ds[j]) * f;
    }
    return { x: ox, z: oz, y: oy, d: od, spacing: sp, total };
  }

  // Distances d'un tracé dont la fin passe sur une piste (anneau.js, pose) : inchangées jusqu'au premier point retracé, puis réparties sur ce qui suit.
  function tailDist(p, d) {
    const n = p.x.length, out = new Float64Array(n), ia = Math.min(p.ia, n - 1), cum = new Float64Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
    for (let i = 0; i < n; i++) out[i] = i <= ia ? d[i] : d[ia] + (d[d.length - 1] - d[ia]) * (cum[i] - cum[ia]) / (cum[n - 1] - cum[ia] || 1);
    return out;
  }

  // Dénivelé (m) toléré entre deux passages d'une même route, séparés de arc m de parcours : la dérive de l'altimètre grandit avec le
  // temps. Au-delà, ce sont deux routes (lacets, pont routier) ; un croisement franc, où rien d'autre ne les réunit, tolère moins.
  const sameLevel = (arc, along) => 1.5 + Math.min(along ? 6.5 : 2.5, arc * 0.01);

  // Index des segments d'une polyligne, par cellules de CELL m ; most : nombre de passages gardés par cellule, les premiers.
  function gridOf(X, Z, most) {
    const map = new Map(), count = new Map();
    for (let i = 0; i < X.length - 1; i++) {
      const cx1 = Math.floor(Math.max(X[i], X[i + 1]) / CELL), cz1 = Math.floor(Math.max(Z[i], Z[i + 1]) / CELL);
      for (let cx = Math.floor(Math.min(X[i], X[i + 1]) / CELL); cx <= cx1; cx++) {
        for (let cz = Math.floor(Math.min(Z[i], Z[i + 1]) / CELL); cz <= cz1; cz++) {
          const k = Route.key(cx, cz), arr = map.get(k);
          if (!arr) { map.set(k, [i]); continue; }
          if (most && i - arr[arr.length - 1] > 3) {
            const c = (count.get(k) || 1) + 1;
            if (c > most) continue;
            count.set(k, c);
          }
          arr.push(i);
        }
      }
    }
    return map;
  }

  // Les autres passages à moins de reach m du point i : pour chacun, son point le plus proche {j, t, d, x, z}.
  function passes(cells, X, Z, sp, i, reach) {
    const px = X[i], pz = Z[i], apart = Math.ceil(APART / sp), r2 = reach * reach, hits = [];
    const cx1 = Math.floor((px + reach) / CELL), cz1 = Math.floor((pz + reach) / CELL);
    for (let cx = Math.floor((px - reach) / CELL); cx <= cx1; cx++) {
      for (let cz = Math.floor((pz - reach) / CELL); cz <= cz1; cz++) {
        const arr = cells.get(Route.key(cx, cz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const j = arr[k];
          if (j > i - apart && j < i + apart) continue;
          const ax = X[j], az = Z[j], bx = X[j + 1] - ax, bz = Z[j + 1] - az;
          let t = ((px - ax) * bx + (pz - az) * bz) / (bx * bx + bz * bz || 1e-9);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const x = ax + bx * t, z = az + bz * t, d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (d2 < r2) hits.push({ j, t, d: Math.sqrt(d2), x, z });
        }
      }
    }
    if (hits.length < 2) return hits;
    hits.sort((a, b) => a.j - b.j);
    const out = [];
    let prev = -1e9;
    for (const h of hits) {
      if (h.j - prev > 3) out.push(h);
      else if (h.d < out[out.length - 1].d) out[out.length - 1] = h;
      prev = h.j;
    }
    return out;
  }

  /**
   * Réunit les passages qui suivent la même route : la trace GPS s'en écarte de quelques mètres à chaque tour, et le lissage arrondit un
   * rond-point autrement selon la sortie prise. Chaque point rejoint le milieu des passages parallèles voisins, jusqu'à ce que tous
   * partagent le même axe ; là où ils se séparent, l'écart s'ouvre en douceur. Rend null si le parcours ne repasse nulle part.
   */
  function mergePasses(x, z, y, sp) {
    const n = x.length, X = Float64Array.from(x), Z = Float64Array.from(z);
    let todo = null;
    for (let turn = 0; turn < 10; turn++) {
      const cells = gridOf(X, Z, FIRST), dx = new Float64Array(n), dz = new Float64Array(n), next = [];
      for (let q = 0, m = todo ? todo.length : n; q < m; q++) {
        const i = todo ? todo[q] : q, near = passes(cells, X, Z, sp, i, turn ? MERGE : MERGE * 2);
        if (!todo && near.length) next.push(i);
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = X[b] - X[a], tz = Z[b] - Z[a], tl = Math.hypot(tx, tz) || 1;
        let w = 1, sx = 0, sz = 0;
        for (const h of near) {
          if (h.d >= MERGE || Math.abs(y[h.j] + (y[h.j + 1] - y[h.j]) * h.t - y[i]) > sameLevel(Math.abs(i - h.j) * sp, true)) continue;
          const ux = X[h.j + 1] - X[h.j], uz = Z[h.j + 1] - Z[h.j];
          const c = Math.abs(ux * tx + uz * tz) / (tl * (Math.hypot(ux, uz) || 1)), f = 1 - (h.d / MERGE) ** 2;
          const k = f * f * B3D.util.smoothstep(0.6, 0.85, c);
          w += k; sx += k * (h.x - X[i]); sz += k * (h.z - Z[i]);
        }
        dx[i] = sx / w; dz[i] = sz / w;
      }
      if (!todo) { if (!next.length || (!dx.some(Boolean) && !dz.some(Boolean))) return null; todo = next; } // rien à réunir : tracé inchangé
      // le déplacement est lissé le long de la route (pas de cassure à l'entrée du tronc commun) ; les derniers tours rapprochent au plus juste
      const mx = turn < 7 ? gaussianSmooth(dx, 2) : dx, mz = turn < 7 ? gaussianSmooth(dz, 2) : dz;
      for (let i = 0; i < n; i++) { X[i] += mx[i]; Z[i] += mz[i]; }
    }
    return { x: X, z: Z };
  }

  class Route {
    // opts.real : paysage réel (landscape.js) ; s'il a une piste, le parcours finit dessus (anneau.js)
    // opts.length : longueur (m) que la course donne à ce parcours ; ses points sont alors à intervalle régulier (course.js)
    constructor(data, opts = {}) {
      this.name = data.name || trad('Parcours sans nom');
      const pts = data.points;
      const step = opts.step || 5;

      // --- Projection équirectangulaire locale (mètres). x = est, z = -nord.
      let lat0 = 0, lon0 = 0;
      for (const p of pts) { lat0 += p.lat; lon0 += p.lon; }
      lat0 /= pts.length; lon0 /= pts.length;
      this.lat0 = lat0; this.lon0 = lon0;
      this.kx = Math.cos(lat0 * DEG) * EARTH_R * DEG;
      this.kz = EARTH_R * DEG;

      // --- Altitudes manquantes
      const eles = pts.map((p) => p.ele);
      const known = eles.filter((e) => e !== null).length;
      this.syntheticElevation = known < pts.length * 0.5;
      if (this.syntheticElevation) {
        // Pas (assez) d'altitudes : on invente un relief doux.
        const noise = new B3D.util.Noise2D(1234);
        let d = 0;
        for (let i = 0; i < pts.length; i++) {
          if (i > 0) {
            d += Math.hypot((pts[i].lon - pts[i - 1].lon) * this.kx, (pts[i].lat - pts[i - 1].lat) * this.kz);
          }
          eles[i] = 180 + 35 * noise.fbm(d / 2500, 0.5, 3);
        }
      } else {
        // Interpolation linéaire des trous.
        let last = -1;
        for (let i = 0; i < eles.length; i++) {
          if (eles[i] === null) continue;
          if (last === -1) { for (let k = 0; k < i; k++) eles[k] = eles[i]; }
          else if (i - last > 1) {
            for (let k = last + 1; k < i; k++) eles[k] = eles[last] + (eles[i] - eles[last]) * (k - last) / (i - last);
          }
          last = i;
        }
        for (let k = last + 1; k < eles.length; k++) eles[k] = eles[last];
      }

      // --- Projection + suppression des doublons
      const xs = [], zs = [], ys = [], ds = [], even = opts.length > 0 ? opts.length / (pts.length - 1) : 0;
      for (let i = 0; i < pts.length; i++) {
        const x = (pts[i].lon - lon0) * this.kx;
        const z = -(pts[i].lat - lat0) * this.kz;
        const gap = xs.length ? Math.hypot(x - xs[xs.length - 1], z - zs[zs.length - 1]) : 0;
        if (xs.length && gap < 1.0) continue;
        ds.push(even ? i * even : xs.length ? ds[ds.length - 1] + gap : 0);
        xs.push(x); zs.push(z); ys.push(eles[i]);
      }
      if (xs.length < 2) throw new Error(trad('Le tracé est trop court.'));

      // --- Rééchantillonnage, lissage du tracé (bruit GPS) puis de l'altitude
      let r = resample(xs, zs, ys, step, ds);
      if (r.total < 300) throw new Error(trad('Le parcours est trop court (moins de 300 m).'));
      const sx = gaussianSmooth(r.x, 2.2), sz = gaussianSmooth(r.z, 2.2);
      r = resample(sx, sz, r.y, step, r.d);
      let ey = medianFilter(r.y, 3);
      ey = gaussianSmooth(ey, 30 / r.spacing);
      const one = mergePasses(r.x, r.z, ey, r.spacing);
      if (one) { r = resample(one.x, one.z, ey, step, r.d); ey = r.y; }
      const D = opts.real, ring = D && D.piste && B3D.Anneau ? new B3D.Anneau(D.piste, (x) => x * this.kx / D.kx + (D.lon0 - lon0) * this.kx, (z) => z * this.kz / D.kz - (D.lat0 - lat0) * this.kz) : null, posed = ring && ring.pose(r.x, r.z, ey);
      const lead = posed ? Math.max(0, posed.ia - 4) * r.spacing : 0;
      if (posed) { r = resample(posed.x, posed.z, posed.y, step, tailDist(posed, r.d)); ey = r.y; }

      // --- Prolongements virtuels au départ et à l'arrivée (route plate et droite)
      const sp = r.spacing;
      const nExt = Math.round(EXT_LEN / sp);
      const nCore = r.x.length;
      const n = nCore + 2 * nExt;
      const X = new Float64Array(n), Z = new Float64Array(n), Y = new Float64Array(n);
      const k0 = Math.min(6, nCore - 1);
      let dx0 = r.x[0] - r.x[k0], dz0 = r.z[0] - r.z[k0];
      let l0 = Math.hypot(dx0, dz0) || 1; dx0 /= l0; dz0 /= l0;
      let dx1 = r.x[nCore - 1] - r.x[nCore - 1 - k0], dz1 = r.z[nCore - 1] - r.z[nCore - 1 - k0];
      let l1 = Math.hypot(dx1, dz1) || 1; dx1 /= l1; dz1 /= l1;
      for (let i = 0; i < nExt; i++) {
        const k = nExt - i;
        X[i] = r.x[0] + dx0 * sp * k;
        Z[i] = r.z[0] + dz0 * sp * k;
        Y[i] = ey[0];
      }
      for (let i = 0; i < nCore; i++) { X[nExt + i] = r.x[i]; Z[nExt + i] = r.z[i]; Y[nExt + i] = ey[i]; }
      for (let i = 0; i < nExt; i++) {
        const k = i + 1;
        X[nExt + nCore + i] = r.x[nCore - 1] + dx1 * sp * k;
        Z[nExt + nCore + i] = r.z[nCore - 1] + dz1 * sp * k;
        Y[nExt + nCore + i] = ey[nCore - 1];
      }
      if (posed) ring.suite(X, Z, Y, nExt + nCore, sp);
      else if (one) this._extendOnRoad(X, Z, Y, nExt, nCore, sp);
      // Raccord doux de l'altitude dans les prolongements
      const Ys = gaussianSmooth(Y, 3);
      for (let i = nExt; i < nExt + nCore; i++) Ys[i] = Y[i];

      this.n = n;
      this.spacing = sp;
      this.x = X; this.z = Z; this.y = Ys;
      // distance du parcours à chaque échantillon : lissée, la route est plus courte que lui dans les lacets, et pas ailleurs
      this.dist = gaussianSmooth(r.d, 4); this.dist[0] = r.d[0]; this.dist[nCore - 1] = r.d[nCore - 1];
      this.sStart = nExt * sp;
      this.sEnd = (nExt + nCore - 1) * sp;
      this.length = this.sEnd - this.sStart;
      this.iStart = nExt;
      this.iEnd = nExt + nCore - 1;

      // piste d'arrivée : ring, ia (premier échantillon retracé), i0 (premier sur la piste ou sa terrasse), s0 (son abscisse)
      this.piste = null;
      if (posed) { let i0 = this.iEnd; while (i0 > 0 && ring.covers(X[i0 - 1], Z[i0 - 1], -0.6)) i0--; this.piste = { ring, i0, s0: i0 * sp, ia: nExt + Math.floor(lead / sp) }; }

      this._buildSpatialIndex();
      this._tiePasses();
      this._computeDerived();
      this._computeStats();
      this._computeOverlaps();
      this._detectClimbs();
    }

    _computeDerived() {
      const n = this.n, X = this.x, Z = this.z, Y = this.y, sp = this.spacing;
      this.tx = new Float64Array(n);
      this.tz = new Float64Array(n);
      this.grade = new Float64Array(n);
      this.curv = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        let dx = X[b] - X[a], dz = Z[b] - Z[a];
        const l = Math.hypot(dx, dz) || 1;
        this.tx[i] = dx / l; this.tz[i] = dz / l;
        const ga = Math.max(0, i - 4), gb = Math.min(n - 1, i + 4);
        this.grade[i] = (Y[gb] - Y[ga]) / ((gb - ga) * sp || 1);
      }
      const head = new Float64Array(n);
      for (let i = 0; i < n; i++) head[i] = Math.atan2(this.tx[i], this.tz[i]);
      const curv = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
        let d = head[b] - head[a];
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        curv[i] = d / ((b - a) * sp || 1);
      }
      this.curv = gaussianSmooth(curv, 3);
    }

    _computeStats() {
      let gain = 0, loss = 0, mn = Infinity, mx = -Infinity, maxGrade = -Infinity;
      for (let i = this.iStart; i <= this.iEnd; i++) {
        const e = this.y[i];
        if (e < mn) mn = e;
        if (e > mx) mx = e;
        if (i > this.iStart) {
          const d = e - this.y[i - 1];
          if (d > 0) gain += d; else loss -= d;
        }
        if (this.grade[i] > maxGrade) maxGrade = this.grade[i];
      }
      this.stats = { length: this.length, gain, loss, minEle: mn, maxEle: mx, maxGrade };
      let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
      for (let i = 0; i < this.n; i++) {
        bx0 = Math.min(bx0, this.x[i]); bx1 = Math.max(bx1, this.x[i]);
        bz0 = Math.min(bz0, this.z[i]); bz1 = Math.max(bz1, this.z[i]);
      }
      this.bbox = { x0: bx0, x1: bx1, z0: bz0, z1: bz1 };
    }

    static key(cx, cz) { return (cx + 32768) * 65536 + (cz + 32768); }

    _buildSpatialIndex() {
      const n = this.n;
      this.cells = gridOf(this.x, this.z);

      // Échantillons grossiers (pour le champ d'altitude de base du paysage)
      const cmap = new Map();
      const idx = [];
      for (let i = 0; i < n; i += COARSE_STEP) idx.push(i);
      if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
      this.coarse = Int32Array.from(idx);
      for (const i of this.coarse) {
        const k = Route.key(Math.floor(this.x[i] / COARSE_CELL), Math.floor(this.z[i] / COARSE_CELL));
        let arr = cmap.get(k);
        if (!arr) { arr = []; cmap.set(k, arr); }
        arr.push(i);
      }
      this.coarseCells = cmap;
      this.coarseCell = COARSE_CELL;
    }

    // Départ ou arrivée sur une route que le parcours emprunte ailleurs (circuit) : le prolongement la suit au lieu de partir tout droit.
    _extendOnRoad(X, Z, Y, nExt, nCore, sp) {
      const lo = nExt, hi = nExt + nCore - 1;
      const follow = (e, out) => {
        const ox = X[e] - X[e - out], oz = Z[e] - Z[e - out], ol = Math.hypot(ox, oz) || 1;
        let best = -1, bd = 1.5;
        for (let j = lo + 1; j < hi; j++) {
          if (Math.abs(j - e) * sp < 300) continue;
          const d = Math.hypot(X[j] - X[e], Z[j] - Z[e]) - sp / 2;
          if (d < bd && Math.abs(Y[j] - Y[e]) < 8) { bd = d; best = j; }
        }
        if (best < 0) return;
        const c = ((X[best + 1] - X[best - 1]) * ox + (Z[best + 1] - Z[best - 1]) * oz) / (ol * 2 * sp);
        if (Math.abs(c) < 0.8) return;
        const way = c > 0 ? 1 : -1;
        // le premier point du prolongement tombe à un pas du bout, quel que soit le calage de l'autre passage
        let j = best, x = X[e], z = Z[e];
        const at = (p) => { const i = Math.floor(p), t = p - i; return [X[i] + (X[i + 1] - X[i]) * t, Z[i] + (Z[i + 1] - Z[i]) * t]; };
        const gap = ((X[best] - x) * ox + (Z[best] - z) * oz) / ol / sp;
        for (let k = 1; k <= nExt; k++) {
          const p = best + way * (k - gap), i = e + out * k;
          if (p > lo && p < hi - 1) { [x, z] = at(p); X[i] = x; Z[i] = z; Y[i] = Y[Math.round(p)]; j = i; continue; }
          X[i] = 2 * X[i - out] - X[i - 2 * out]; Z[i] = 2 * Z[i - out] - Z[i - 2 * out]; Y[i] = Y[j];
        }
      };
      follow(hi, 1);
      follow(lo, -1);
    }

    /**
     * Même altitude pour tous les passages au même endroit. Deux passages se rencontrent quand leurs axes se touchent au même niveau
     * (sameLevel) ; ils restent liés de proche en proche tant qu'ils sont à moins de TIE m, ce qui met à plat toute la largeur d'un carrefour.
     * D'abord un compromis entre tous, étalé le long de la route (un anneau qui se referme ne rattrape pas son écart en dix mètres) ; puis
     * chaque passage prend exactement l'altitude des précédents. Entre deux rencontres, la correction s'éteint en pente douce.
     * this.ties : Map échantillon → échantillons des autres passages liés (dans les deux sens).
     */
    _tiePasses() {
      const n = this.n, X = this.x, Z = this.z, Y = this.y, sp = this.spacing, near = new Array(n), cells = gridOf(X, Z, FIRST), own = this.piste ? this.piste.ia : n;      // la piste a déjà ses hauteurs
      this.ties = new Map();
      let any = false;
      for (let i = 0; i < n; i++) {
        const list = near[i] = i < own ? passes(cells, X, Z, sp, i, TIE).filter((h) => h.j < own) : [];
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = X[b] - X[a], tz = Z[b] - Z[a], tl = Math.hypot(tx, tz) || 1;
        for (const h of list) {
          if (h.d >= sp / 2 + 0.1) continue;
          const c = Math.abs((X[h.j + 1] - X[h.j]) * tx + (Z[h.j + 1] - Z[h.j]) * tz) / (tl * sp);
          if (c > 0.8 && h.d > 1.5) continue;
          h.on = Math.abs(Y[h.j] + (Y[h.j + 1] - Y[h.j]) * h.t - Y[i]) < sameLevel(Math.abs(i - h.j) * sp, c > 0.6);
          any = any || h.on;
        }
      }
      if (!any) return;
      const spread = (i, from) => { for (const h of near[i]) if (!h.on && near[from].some((g) => g.on && Math.abs(g.j - h.j) <= 3)) h.on = true; };
      for (let i = 1; i < n; i++) if (near[i].length) spread(i, i - 1);
      for (let i = n - 2; i >= 0; i--) if (near[i].length) spread(i, i + 1);
      const link = (i, j) => { const l = this.ties.get(i); if (!l) this.ties.set(i, [j]); else if (!l.includes(j)) l.push(j); };
      const all = [], later = [], before = new Array(n);
      for (let i = 0; i < n; i++) {
        const l = near[i] = near[i].filter((h) => h.on);
        if (!l.length) continue;
        all.push(i);
        before[i] = l.filter((h) => h.j < i);
        if (before[i].length) later.push(i);
        for (const h of l) { const j = h.t > 0.5 ? h.j + 1 : h.j; link(i, j); link(j, i); }
      }
      for (const l of this.ties.values()) l.sort((a, b) => a - b);

      // altitude (corrigée de c) des passages de list, moins celle de i ; own : poids de i lui-même. Un passage confondu l'emporte sur
      // une branche à dix mètres.
      const level = (list, i, c, own) => {
        let w = own, v = own * (Y[i] + c[i]);
        for (const h of list) {
          const k = (1.02 - h.d / TIE) ** 2 / (0.25 + h.d * h.d);
          w += k; v += k * (Y[h.j] + c[h.j] + (Y[h.j + 1] + c[h.j + 1] - Y[h.j] - c[h.j]) * h.t);
        }
        return v / w - Y[i];
      };
      // hors des points at, c est interpolé de l'un à l'autre, ou s'éteint quand ils sont loin
      const ramp = (v) => Math.max(60, Math.min(400, Math.abs(v) * 50)) / sp, ease = (t) => (t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));
      const fill = (at, c) => {
        for (let k = 0; k <= at.length; k++) {
          const a = k ? at[k - 1] : -1, b = k < at.length ? at[k] : n;
          if (b - a < 2) continue;
          const ca = a < 0 ? 0 : c[a], cb = b === n ? 0 : c[b], ra = ramp(ca), rb = ramp(cb), close = a >= 0 && b < n && ra + rb > b - a;
          for (let i = a + 1; i < b; i++) c[i] = close ? cb + (ca - cb) * ease((i - a) / (b - a)) : ca * ease((i - a) / ra) + cb * ease((b - i) / rb);
        }
      };
      let c = new Float64Array(n);
      for (let turn = 0; turn < 16; turn++) {
        const next = Float64Array.from(c);
        for (const i of all) next[i] = level(near[i], i, c, 4);
        fill(all, next);
        c = gaussianSmooth(next, 3);
      }
      for (let i = 0; i < n; i++) Y[i] += c[i];
      // l'autre passage peut être corrigé à son tour, d'où les reprises
      c = new Float64Array(n);
      for (let turn = 0; turn < 40; turn++) {
        let worst = 0;
        for (const i of later) {
          const v = level(before[i], i, c, 0);
          worst = Math.max(worst, Math.abs(v - c[i]));
          c[i] = v;
        }
        fill(later, c);
        if (worst < 1e-3) break;
      }
      for (let i = 0; i < n; i++) Y[i] += c[i];
    }

    // Repère les échantillons qui repassent sur une portion déjà parcourue (aller-retour, boucle) :
    // la chaussée et les glissières n'y sont dessinées qu'une fois.
    _computeOverlaps() {
      const X = this.x, Z = this.z, Y = this.y;
      this.dup = new Uint8Array(this.n);
      if (this.piste) for (let i = this.piste.i0 + Math.ceil((this.piste.ring.L + 40) / this.spacing); i < this.n; i++) this.dup[i] = 1;      // deuxième tour
      for (const [i, list] of this.ties) {
        for (const c of list) {
          for (let j = Math.max(0, c - 2); j < c + 2 && j < i - 4; j++) {
            const bx = X[j + 1] - X[j], bz = Z[j + 1] - Z[j];
            let t = ((X[i] - X[j]) * bx + (Z[i] - Z[j]) * bz) / (bx * bx + bz * bz || 1e-9);
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            if (Math.abs(bx * this.tx[i] + bz * this.tz[i]) < 0.985 * Math.hypot(bx, bz)) continue; // à plus de 10°, la route croise ou bifurque
            if (Math.hypot(X[j] + bx * t - X[i], Z[j] + bz * t - Z[i]) < 0.5 && Math.abs(Y[j] + (Y[j + 1] - Y[j]) * t - Y[i]) < 0.3) this.dup[i] = 1;
          }
        }
      }
    }

    // Segment le plus proche dans un rayon donné. out = {i, t, d, side, y}
    nearest(x, z, maxR, out) {
      out = out || {};
      out.d = Infinity; out.i = -1;
      const rc = Math.ceil(maxR / CELL);
      const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
      const X = this.x, Z = this.z;
      for (let cx = cx0 - rc; cx <= cx0 + rc; cx++) {
        for (let cz = cz0 - rc; cz <= cz0 + rc; cz++) {
          const arr = this.cells.get(Route.key(cx, cz));
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const i = arr[k];
            const ax = X[i], az = Z[i];
            const bx = X[i + 1] - ax, bz = Z[i + 1] - az;
            const l2 = bx * bx + bz * bz || 1e-9;
            let t = ((x - ax) * bx + (z - az) * bz) / l2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const px = ax + bx * t - x, pz = az + bz * t - z;
            const d = Math.sqrt(px * px + pz * pz);
            if (d < out.d) {
              out.d = d; out.i = i; out.t = t;
              out.side = (bx * (z - az) - bz * (x - ax)) > 0 ? 1 : -1; // +1 = à droite
            }
          }
        }
      }
      if (out.i >= 0) {
        out.y = this.y[out.i] + (this.y[out.i + 1] - this.y[out.i]) * out.t;
        out.s = (out.i + out.t) * this.spacing;
      }
      return out;
    }

    // Index "large" : chaque segment est inscrit dans toutes les cellules à moins de WIDE_MARGIN,
    // une seule cellule suffit alors pour connaître tous les segments proches d'un point.
    _buildWideIndex() {
      const map = new Map();
      const C = Route.WIDE_CELL, M = Route.WIDE_MARGIN;
      for (let i = 0; i < this.n - 1; i++) {
        if (this.dup[i] && this.dup[i + 1]) continue; // déjà là, au même endroit : dix tours ne font qu'une branche
        const x0 = Math.min(this.x[i], this.x[i + 1]) - M, x1 = Math.max(this.x[i], this.x[i + 1]) + M;
        const z0 = Math.min(this.z[i], this.z[i + 1]) - M, z1 = Math.max(this.z[i], this.z[i + 1]) + M;
        for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) {
          for (let cz = Math.floor(z0 / C); cz <= Math.floor(z1 / C); cz++) {
            const k = Route.key(cx, cz);
            let arr = map.get(k);
            if (!arr) { arr = []; map.set(k, arr); }
            arr.push(i);
          }
        }
      }
      this.wide = map;
    }

    // Branches de route proches (par tronçons de ~80 m) : pour aplanir le terrain sous chaque passage.
    // Remplit out.d[], out.y[], out.i[] et renvoie le nombre de branches (rayon max = WIDE_MARGIN).
    branches(x, z, maxR, out) {
      if (!this.wide) this._buildWideIndex();
      const arr = this.wide.get(Route.key(Math.floor(x / Route.WIDE_CELL), Math.floor(z / Route.WIDE_CELL)));
      if (!arr) return 0;
      const X = this.x, Z = this.z, Y = this.y;
      let count = 0;
      for (let k = 0; k < arr.length; k++) {
        const i = arr[k];
        const ax = X[i], az = Z[i];
        const bx = X[i + 1] - ax, bz = Z[i + 1] - az;
        const l2 = bx * bx + bz * bz || 1e-9;
        let t = ((x - ax) * bx + (z - az) * bz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + bx * t - x, pz = az + bz * t - z;
        const d = Math.sqrt(px * px + pz * pz);
        if (d > maxR) continue;
        const bucket = i >> 4;
        let slot = -1;
        for (let q = 0; q < count; q++) {
          if (Math.abs(out.b[q] - bucket) <= 1) { slot = q; break; }
        }
        if (slot === -1) {
          if (count < out.b.length) slot = count++;
          else {
            // plus de place : la branche la plus éloignée cède la sienne
            slot = 0;
            for (let q = 1; q < count; q++) if (out.d[q] > out.d[slot]) slot = q;
            if (out.d[slot] <= d) continue;
          }
          out.b[slot] = bucket; out.d[slot] = Infinity;
        }
        if (d < out.d[slot]) {
          out.d[slot] = d;
          out.i[slot] = i;
          out.y[slot] = Y[i] + (Y[i + 1] - Y[i]) * t;
        }
      }
      return count;
    }

    // Échantillonne la route à l'abscisse curviligne s (coordonnées étendues).
    sample(s, out) {
      out = out || {};
      const sp = this.spacing;
      let f = s / sp;
      if (f < 0) f = 0;
      if (f > this.n - 1.0001) f = this.n - 1.0001;
      const i = Math.floor(f);
      const t = f - i;
      const j = i + 1;
      out.i = i; out.t = t;
      out.x = this.x[i] + (this.x[j] - this.x[i]) * t;
      out.z = this.z[i] + (this.z[j] - this.z[i]) * t;
      out.y = this.y[i] + (this.y[j] - this.y[i]) * t;
      let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * t;
      let tz = this.tz[i] + (this.tz[j] - this.tz[i]) * t;
      const l = Math.hypot(tx, tz) || 1;
      out.tx = tx / l; out.tz = tz / l;
      out.rx = -out.tz; out.rz = out.tx; // vecteur "droite"
      out.grade = this.grade[i] + (this.grade[j] - this.grade[i]) * t;
      out.curv = this.curv[i] + (this.curv[j] - this.curv[i]) * t;
      return out;
    }

    // Distance jouable (0 = départ) -> abscisse étendue, et inversement : mètres de la route dessinée.
    toS(d) { return this.sStart + d; }
    // Distance du parcours, celle de la course -> abscisse étendue : au même endroit de la route, virage pour virage.
    sAt(d) {
      const D = this.dist;
      let a = 0, b = D.length - 1;
      if (d <= D[0]) return this.sStart;
      if (d >= D[b]) return this.sEnd;
      while (b - a > 1) { const m = (a + b) >> 1; if (D[m] <= d) a = m; else b = m; }
      return this.sStart + (a + (d - D[a]) / (D[b] - D[a] || 1)) * this.spacing;
    }
    toD(s) { return s - this.sStart; }

    lonLatOf(x, z) {
      return { lon: this.lon0 + x / this.kx, lat: this.lat0 - z / this.kz };
    }

    _detectClimbs() {
      const step = 50;
      const m = Math.floor(this.length / step) + 1;
      const e = new Float64Array(m);
      const tmp = {};
      for (let k = 0; k < m; k++) e[k] = this.sample(this.sStart + Math.min(k * step, this.length), tmp).y;
      const climbs = [];
      let i = 0;
      while (i < m - 1) {
        while (i < m - 1 && e[i + 1] <= e[i]) i++;
        const start = i;
        let maxI = i, j = i;
        while (j < m - 1) {
          j++;
          if (e[j] > e[maxI]) maxI = j;
          const g = e[maxI] - e[start];
          if (e[maxI] - e[j] > Math.max(25, g * 0.2)) break;
        }
        // le pied de la montée est là où la pente devient réelle (plus de 2 % sur 200 m), pas au bout du faux plat
        let foot = start;
        while (foot < maxI - 4 && (e[foot + 4] - e[foot]) / (4 * step) < 0.02) foot++;
        const gain = e[maxI] - e[foot];
        const len = (maxI - foot) * step;
        if (gain >= 50 && len >= 500 && gain / len >= 0.03) {
          const avg = gain / len;
          const score = len * avg * 100;
          let cat = 4;
          if (score >= 80000) cat = 0; else if (score >= 64000) cat = 1; else if (score >= 32000) cat = 2; else if (score >= 16000) cat = 3;
          let maxG = 0;
          for (let q = foot; q < maxI; q++) maxG = Math.max(maxG, (e[q + 1] - e[q]) / step);
          climbs.push({
            d0: foot * step, d1: maxI * step, gain, length: len, avg, maxGrade: maxG, cat,
            summitEle: e[maxI]
          });
        }
        i = Math.max(maxI, start + 1);
      }
      this.climbs = climbs;
    }
  }

  Route.WIDE_CELL = 32;
  Route.WIDE_MARGIN = 72;

  B3D.Route = Route;
})(typeof window !== 'undefined' ? window : globalThis);
