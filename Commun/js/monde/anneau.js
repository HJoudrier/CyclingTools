/* author : Hugo Joudrier-Faure */
/* Bike3D — vélodrome en plein air où finit un parcours relevé (Roubaix) : la forme de la piste, la route qui y entre par le bord haut et ses
   tours, le talus qui la porte. Donnée : « piste » des fichiers de Commun/donnees/paysages/ (format : PaceYourRide/tools/paysage/README.md).
   Repère : u, mètres le long de la corde (le bas de la piste) dans le sens de la course, on tourne à gauche ; e, mètres vers l'extérieur, à plat :
     e < 0 : bande plate puis pelouse ; 0 à W : la piste, relevée ; W à W + T : terrasse au niveau du bord haut ; au-delà : le talus redescend.
   Partagé par la page et par les fils du terrain : ni DOM ni three.js. */
(function (root) {
  'use strict';
  const B3D = root.B3D = root.B3D || {};
  const DEG = Math.PI / 180;
  const AXE = 2;             // m de la corde : l'axe de la route sur la piste ; le peloton l'encadre
  const TERRASSE = 5;        // m : du bord haut au talus
  const PLAT = 3.4;          // m : bande plate en bas de la piste, avant la pelouse
  const VIRAGE = 8;          // m : rayon du virage des coureurs qui débouchent sur la piste
  const RAMPE = 28;          // m : la rue d'accès monte au bord haut
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // moyenne gaussienne d'une boucle
  function loop(a, s) {
    const n = a.length, r = Math.ceil(3 * s), w = [], out = new Float64Array(n); let t = 0;
    for (let k = -r; k <= r; k++) t += w[k + r] = Math.exp(-0.5 * (k / s) ** 2);
    for (let i = 0; i < n; i++) { let v = 0; for (let k = -r; k <= r; k++) v += a[(i + k + 2 * n) % n] * w[k + r]; out[i] = v / t; }
    return out;
  }

  class Anneau {
    /** d : la donnée ; X, Z : passage du plan du fichier à celui du parcours. */
    constructor(d, X, Z) {
      const m = d.corde.length / 2, P = (i, c) => { const k = ((i % m) + m) % m; return c ? Z(d.corde[k * 2 + 1]) : X(d.corde[k * 2]); };
      const cr = (i, t, c) => { const a = P(i - 1, c), b = P(i, c), e = P(i + 1, c), f = P(i + 2, c); return 0.5 * (2 * b + (e - a) * t + (2 * a - 5 * b + 4 * e - f) * t * t + (3 * b - a - 3 * e + f) * t * t * t); };
      // points serrés, puis un par mètre environ
      const px = [], pz = [], cum = [0];
      for (let i = 0; i < m; i++) for (let k = 0; k < 16; k++) { px.push(cr(i, k / 16, 0)); pz.push(cr(i, k / 16, 1)); }
      px.push(px[0]); pz.push(pz[0]);
      for (let i = 1; i < px.length; i++) cum.push(cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]));
      const L = this.L = cum[cum.length - 1], n = this.n = Math.round(L), st = this.step = L / n;
      this.x = new Float64Array(n); this.z = new Float64Array(n); this.tx = new Float64Array(n); this.tz = new Float64Array(n);
      for (let i = 0, j = 0; i < n; i++) { while (cum[j + 1] < i * st) j++; const t = (i * st - cum[j]) / (cum[j + 1] - cum[j]); this.x[i] = px[j] + (px[j + 1] - px[j]) * t; this.z[i] = pz[j] + (pz[j + 1] - pz[j]) * t; }
      const turn = new Float64Array(n);
      for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n, dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz); this.tx[i] = dx / l; this.tz[i] = dz / l; }
      for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n; turn[i] = Math.asin(clamp(this.tz[a] * this.tx[b] - this.tx[a] * this.tz[b], -1, 1)) / (2 * st); }
      // le relevé suit la courbure, lissée : il monte avant le virage et finit de descendre après
      const k = loop(turn, 13), top = Math.max(...k), [b0, b1] = d.releve;
      this.pente = loop(Array.from(k, (v) => Math.tan((b0 + (b1 - b0) * smooth(0.2, 0.75, v / top)) * DEG)), 5);
      this.W = d.large; this.T = TERRASSE; this.PLAT = PLAT; this.AXE = AXE; this.y0 = 0; this.nom = d.nom;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < n; i++) { x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]); z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]); }
      this.box = { x0, x1, z0, z1 }; this._f = {}; this._g = {};
      this.acces = d.acces.map(([x, z]) => [X(x), Z(z)]); this.arrivee = d.arrivee && [X(d.arrivee[0]), Z(d.arrivee[1])];
      if (d.tribune) { const [x, z, nx, nz, w, p, h] = d.tribune; this.tribune = { x: X(x), z: Z(z), nx, nz, w, d: p, h }; }
    }

    /** Point (u, e) : x, z, sens de la course (tx, tz), vers l'extérieur (rx, rz) ; y : hauteur de la piste (altitude). */
    at(u, e = 0, o = {}) {
      const n = this.n, f = (((u / this.step) % n) + n) % n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f), mix = (a) => a[i] + (a[j] - a[i]) * t;
      let tx = mix(this.tx), tz = mix(this.tz); const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      o.tx = tx; o.tz = tz; o.rx = -tz; o.rz = tx; o.x = mix(this.x) - tz * e; o.z = mix(this.z) + tx * e; o.y = this.y0 + this.haut(u, e);
      return o;
    }
    /** Hauteur (m) au-dessus de la bande plate. */
    haut(u, e) { if (e <= 0) return 0; const n = this.n, f = (((u / this.step) % n) + n) % n, i = Math.floor(f) % n; return Math.min(e, this.W) * (this.pente[i] + (this.pente[(i + 1) % n] - this.pente[i]) * (f - Math.floor(f))); }

    /** (x, z) dans le repère de la piste : { u, e }, ou null à plus de far m. */
    find(x, z, far = 45, o = this._f) {
      const b = this.box; if (x < b.x0 - far || x > b.x1 + far || z < b.z0 - far || z > b.z1 + far) return null;
      const n = this.n, X = this.x, Z = this.z; let best = 1e18, at = 0;
      for (let i = 0; i < n; i += 8) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < best) { best = d; at = i; } }
      const c = at; for (let k = c - 7; k < c + 8; k++) { const i = (k + n) % n, d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < best) { best = d; at = i; } }
      const s = clamp((x - X[at]) * this.tx[at] + (z - Z[at]) * this.tz[at], -this.step, this.step), u = at * this.step + s, p = this.at(u, 0, this._g);
      o.u = u; o.e = (x - p.x) * p.rx + (z - p.z) * p.rz;
      return o.e > far ? null : o;
    }

    /** Sur la piste, sa bande plate, la terrasse (à m près) ou la pelouse du centre ? */
    covers(x, z, m = 0) { const q = this.find(x, z, this.W + this.T + m + 1); return !!q && q.e < this.W + this.T + m; }
    /** Altitude de ce qui est construit en (x, z) : bande plate, piste, terrasse ; NaN ailleurs. */
    top(x, z) { const q = this.find(x, z, this.W + this.T + 1); return q && q.e > -PLAT && q.e < this.W + this.T ? this.y0 + this.haut(q.u, q.e) : NaN; }
    /** Talus : altitude à e m de la corde, au-delà de la terrasse, quand le terrain est à h. */
    talus(u, e, h, long = 3 + 2.6 * Math.abs(this.y0 + this.haut(u, this.W) - h)) { const y = this.y0 + this.haut(u, this.W), a = this.W + this.T; return y + (h - y) * smooth(a, a + long, e); }

    /** Terrain sous le vélodrome et autour : o vient de Landscape.sample ; i0 : premier échantillon de route sur la piste. */
    ground(x, z, o, i0) {
      o.ring = 0;
      const q = this.find(x, z, 45); if (!q) return;
      const { W, T } = this, e = q.e;
      if (e < -0.2) { o.h = this.y0 - 0.07; o.ring = e < -PLAT - 0.7 ? 1 : 2; return; }
      // sous la piste et la terrasse, dessinées à part : assez bas pour qu'une maille de 2 m ne perce pas
      if (e < W + T - 0.5) { o.h = this.y0 - 0.25 + this.haut(q.u, e < W + 1 ? Math.max(0, e - 1.3) * (W - 0.3) / W : W); o.ring = 2; return; }
      const onto = o.roadI >= 0 && o.roadI < i0 ? 1 - smooth(4.5, 10, o.roadD) : 0, y = this.talus(q.u, e, o.h) - 0.12 * (1 - smooth(W + T, W + T + 6, e));
      o.h = y + (o.h - y) * onto; if (e < W + T + 3 && onto < 0.5) o.ring = 1;
    }

    /**
     * Fin du parcours sur la piste : le tracé (échantillons x, z, y) suit la rue d'accès, passe le bord haut, tourne à droite et descend vers la
     * corde, puis fait le tour entamé et un tour entier. Rend { x, z, y, ia (premier point changé) }, ou null si le parcours ne finit pas là.
     */
    pose(x, z, y) {
      const n = x.length, end = this.find(x[n - 1], z[n - 1], 20), { W, T } = this; if (!end || end.e < -15) return null;
      let i = n - 1, sum = 0, m = 0;
      for (let q; i > 0 && (q = this.find(x[i], z[i], W + T + 6)); i--) if (q.e > -15) { sum += y[i]; m++; } else return null;
      if (i < 20) return null;
      this.y0 = sum / m - 0.35;
      const F = this.arrivee ? this.find(...this.arrivee, 40, {}) : { u: end.u }, A = this.acces[0], B = this.acces[this.acces.length - 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / l, dz = (B[1] - A[1]) / l;
      // la rue coupe l'axe des coureurs en C ; ils tournent en arc, de S à E
      let C = [B[0], B[1]]; for (let k = 0; k < 12; k++) { const q = this.find(C[0], C[1], 60, {}); if (!q) return null; C = [C[0] + dx * (q.e - AXE), C[1] + dz * (q.e - AXE)]; }
      const uc = this.find(C[0], C[1], 60, {}).u, c = this.at(uc, AXE), ang = Math.acos(clamp(dx * c.tx + dz * c.tz, -1, 1)), tl = VIRAGE * Math.tan(Math.min(1.2, ang / 2)), S = [C[0] - dx * tl, C[1] - dz * tl], E = this.at(uc + tl, AXE), hd = 4 / 3 * Math.tan(ang / 4) * VIRAGE;
      const ox = [], oz = [], oy = [], put = (a, b, h) => { ox.push(a); oz.push(b); oy.push(h); };
      const along = (a, b) => (a - S[0]) * dx + (b - S[1]) * dz, high = (a, b, h) => { const q = this.find(a, b, 44); return !q ? h : q.e < W + T ? this.y0 + this.haut(q.u, q.e) : this.talus(q.u, q.e, h, RAMPE); };
      let ia = -1;
      for (let k = 0; k < n; k++) {
        let a = x[k], b = z[k]; const s = along(a, b);
        if (k > i || (k > i - 12 && s > -2)) break;
        if (k > i - 12 && s > -40) { const w = smooth(-34, -16, s), off = (a - S[0]) * -dz + (b - S[1]) * dx; a += dz * off * w; b -= dx * off * w; }
        const h = k > i - 20 ? high(a, b, y[k]) : y[k]; if (ia < 0 && (a !== x[k] || b !== z[k] || h !== y[k])) ia = k;
        put(a, b, h);
      }
      const e0 = [ox[ox.length - 1], oz[oz.length - 1]], y1 = y[i];
      for (let k = 1, m0 = Math.max(1, Math.round(Math.hypot(S[0] - e0[0], S[1] - e0[1]))); k <= m0; k++) { const a = e0[0] + (S[0] - e0[0]) * k / m0, b = e0[1] + (S[1] - e0[1]) * k / m0; put(a, b, high(a, b, y1)); }
      for (let k = 1; k < 14; k++) { const t = k / 14, r = 1 - t, f = (j, d, g) => r * r * r * S[j] + 3 * r * r * t * (S[j] + d * hd) + 3 * r * t * t * ((j ? E.z : E.x) - g * hd) + t * t * t * (j ? E.z : E.x), a = f(0, dx, E.tx), b = f(1, dz, E.tz); put(a, b, high(a, b, y1)); }
      const u0 = uc + tl, u1 = u0 + (((F.u - u0) % this.L) + this.L) % this.L + this.L, N = Math.ceil(u1 - u0);
      for (let k = 0; k <= N; k++) { const p = this.at(u0 + (u1 - u0) * k / N, AXE); put(p.x, p.z, p.y); }
      this.fin = ((u1 % this.L) + this.L) % this.L; this.entree = uc;
      return { x: ox, z: oz, y: oy, ia: ia < 0 ? i : ia };
    }

    /** Prolongement après la ligne, tous les sp m : les coureurs roulent encore. */
    suite(X, Z, Y, from, sp) {
      let u = this.fin; const p = {}, q = {};
      for (let i = from; i < X.length; i++) { this.at(u, AXE, p); this.at(u + sp, AXE, q); u += sp * sp / Math.hypot(q.x - p.x, q.z - p.z); this.at(u, AXE, p); X[i] = p.x; Z[i] = p.z; Y[i] = p.y; }
    }
  }

  B3D.Anneau = Anneau;
})(typeof window !== 'undefined' ? window : globalThis);
