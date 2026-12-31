/* Bike3D — paysage réel d'un parcours : bâtiments, sols, rues, eaux, arbres et relief relevés autour du tracé (Commun/donnees/paysages/, fabriqués
   par PaceYourRide/tools/paysage : format dans son README.md). landscape.js s'en sert à la place de ses tirages. Script partagé par la page
   et par les fils du terrain (terrain-worker.js) : ni DOM ni three.js. */
(function (root) {
  'use strict';
  const B3D = root.B3D = root.B3D || {};
  const key = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
  const CS = 64, CR = 32, CB = 64;       // m : cases des sols, des rues, des bâtiments

  /** Étapes dont on a le paysage. */
  const DISPO = ['pr-2025', 'pr-2026'];
  /** Saison de chaque épreuve (ambiances.js) : celle du paysage quand la partie n'a pas la météo du jour de course. */
  const SAISON = { pr: 'printemps' };
  const KIND = { MAISON: 0, ANNEXE: 1, GRANGE: 2, HANGAR: 3, IMMEUBLE: 4, EGLISE: 5, MAIRIE: 6 };
  const SOL = { PRE: 1, FORET: 2, CHAMP: 3, HABITAT: 4, GRAVIER: 5, VERGER: 6, FRICHE: 7, MARAIS: 8, PELOUSE: 9 };

  // lecteur d'entiers signés (cinq bits par caractère, comme les tracés de world-tour.js)
  function reader(txt) {
    let i = 0;
    return () => {
      let v = 0, m = 1, b;
      do { b = txt.charCodeAt(i++) - 63; v += (b & 31) * m; m *= 32; } while (b >= 32);
      return v % 2 ? -(v + 1) / 2 : v / 2;
    };
  }

  class Reel {
    /** data : le fichier ; route : B3D.Route, dont le plan local sert de repère ; reach : ce qui est plus loin (m) d'un bord du parcours est ignoré ; half : demi-chaussée du jeu (m). */
    constructor(data, route, half = 3, reach = 1500) {
      this.data = data; this.route = route; this.half = half; this.id = data.id;
      const sx = this.sx = route.kx / data.kx, sz = this.sz = route.kz / data.kz;
      this.ox = (data.lon0 - route.lon0) * route.kx; this.oz = -(data.lat0 - route.lat0) * route.kz;
      const b = route.bbox;
      const pi = route.piste; this.ring = pi ? pi.ring : null;      // vélodrome d'arrivée : ni rue, ni bâtiment, ni arbre dessus
      this.box = { x0: b.x0 - reach, x1: b.x1 + reach, z0: b.z0 - reach, z1: b.z1 + reach };
      this.X = (x) => x * sx + this.ox; this.Z = (z) => z * sz + this.oz;
      this._relief(data.relief); this._sols(data.sols); this._rues(data.rues); this._bati(data.bati);
      this.places = data.lieux.map((l) => ({ name: l[0], a: [this.X(l[1]), this.Z(l[2])], c: [this.X(l[3]), this.Z(l[4])], b: [this.X(l[5]), this.Z(l[6])] }));
      this.lakes = data.lacs.map((l) => ({ x: this.X(l[0]), z: this.Z(l[1]), r: l[2] })).filter((l) => this.near(l.x, l.z));
      this.rivers = this._lines(data.rivieres).filter((r) => r.pts.some((p) => this.near(p[0], p[1])));
    }

    near(x, z) { const b = this.box; return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1; }

    /* ---------- relief : carrés de nœuds ---------- */

    _relief(r) {
      const C = reader(r.cases), A = reader(r.alt), n = this.rn = Math.round(r.cote / r.pas), m = this.rel = new Map();
      this.rp = r.pas;
      let cx = 0, cz = 0, h = 0;
      for (let k = 0; k < r.nb; k++) {
        cx += C(); cz += C();
        const a = new Float32Array(n * n);
        for (let i = 0; i < a.length; i++) { h += A(); a[i] = h / 2; }
        m.set(key(cx, cz), a);
      }
    }
    _node(i, j) { const n = this.rn, a = this.rel.get(key(Math.floor(i / n), Math.floor(j / n))); return a ? a[(((j % n) + n) % n) * n + (((i % n) + n) % n)] : NaN; }
    /** Altitude du relief public (m), NaN hors de la bande relevée. */
    alt(x, z) {
      const u = (x - this.ox) / this.sx / this.rp, v = (z - this.oz) / this.sz / this.rp, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      return (this._node(i, j) * (1 - a) + this._node(i + 1, j) * a) * (1 - b) + (this._node(i, j + 1) * (1 - a) + this._node(i + 1, j + 1) * a) * b;
    }

    /* ---------- sols : polygones, du plus petit au plus grand ---------- */

    _sols(s) {
      const R = reader(s.pts), map = this.sol = new Map();
      this.polys = [];
      let px = 0, pz = 0;
      for (let k = 0; k < s.nb; k++) {
        const kind = R(), rings = [];
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let q = R(); q > 0; q--) {
          const n = R(), a = new Float32Array(n * 2);
          for (let i = 0; i < n; i++) {
            px += R(); pz += R();
            const x = this.X(px / 2), z = this.Z(pz / 2); a[i * 2] = x; a[i * 2 + 1] = z;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
          }
          rings.push(a);
        }
        const b = this.box; if (x1 < b.x0 || x0 > b.x1 || z1 < b.z0 || z0 > b.z1) continue;
        const id = this.polys.length, edge = new Set();
        this.polys.push({ kind, rings });
        // cases traversées par le contour : il faudra regarder de près ; les autres sont toutes dedans ou toutes dehors
        for (const a of rings) for (let i = 0, n = a.length / 2; i < n; i++) {
          const j = (i + 1) % n, ax = a[i * 2], az = a[i * 2 + 1], dx = a[j * 2] - ax, dz = a[j * 2 + 1] - az, m = Math.ceil(Math.hypot(dx, dz) / CS) || 1;
          for (let t = 0; t < m; t++) {
            const xa = ax + dx * t / m, xb = ax + dx * (t + 1) / m, za = az + dz * t / m, zb = az + dz * (t + 1) / m;
            for (let cx = Math.floor(Math.min(xa, xb) / CS); cx <= Math.floor(Math.max(xa, xb) / CS); cx++) for (let cz = Math.floor(Math.min(za, zb) / CS); cz <= Math.floor(Math.max(za, zb) / CS); cz++) edge.add(key(cx, cz));
          }
        }
        for (let cx = Math.floor(x0 / CS); cx <= Math.floor(x1 / CS); cx++) for (let cz = Math.floor(z0 / CS); cz <= Math.floor(z1 / CS); cz++) {
          const c = key(cx, cz), on = edge.has(c); if (!on && !inside(rings, (cx + 0.5) * CS, (cz + 0.5) * CS)) continue;
          const l = map.get(c); if (!l) map.set(c, [on ? id : -1 - id]); else if (l[l.length - 1] >= 0) l.push(on ? id : -1 - id);      // une case pleine cache les plus grands
        }
      }
    }
    /** Nature du sol (SOL), 0 : inconnue. */
    solAt(x, z) {
      const l = this.sol.get(key(Math.floor(x / CS), Math.floor(z / CS)));
      if (l) for (const q of l) { if (q < 0) return this.polys[-1 - q].kind; if (inside(this.polys[q].rings, x, z)) return this.polys[q].kind; }
      return 0;
    }

    /* ---------- lignes ---------- */

    _lines(s) {
      const R = reader(s.pts), out = [];
      let px = 0, pz = 0;
      for (let k = 0; k < s.nb; k++) {
        const v = R(), n = R(), pts = [];
        for (let i = 0; i < n; i++) { px += R(); pz += R(); pts.push([this.X(px * s.pas), this.Z(pz * s.pas)]); }
        out.push({ w: v / 10, v, pts });
      }
      return out;
    }

    // vélodrome d'arrivée : les rues s'arrêtent au pied de son talus, les bâtiments relevés dessus (sa tribune) sont dessinés avec lui
    _clear(lines) {
      const O = this.ring; if (!O) return lines;
      const out = [];
      for (const l of lines) {
        if (!l.pts.some((p, i) => { const q = l.pts[i + 1] || p; for (let k = 0; k <= 4; k++) if (O.find(p[0] + (q[0] - p[0]) * k / 4, p[1] + (q[1] - p[1]) * k / 4, 60)) return true; return false; })) { out.push(l); continue; }
        const e = Math.floor(l.v / 2) / 10 + 0.4; let run = [];
        const end = () => { if (run.length > 1) out.push({ w: l.w, v: l.v, pts: run }); run = []; };
        for (let i = 0; i < l.pts.length - 1; i++) {
          const [ax, az] = l.pts[i], [bx, bz] = l.pts[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 6) || 1;
          for (let k = i ? 1 : 0; k <= n; k++) { const p = [ax + (bx - ax) * k / n, az + (bz - az) * k / n]; if (O.covers(p[0], p[1], e)) end(); else run.push(p); }
        }
        end();
      }
      return out;
    }
    _onRing(b) {
      const O = this.ring, t = O.tribune; if (!O.find(b.x, b.z, 80, {})) return false;
      const P = b.pts || [[0, 0], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]].map(([i, j]) => [b.x + b.nz * i * b.hw + b.nx * j * b.hd, b.z - b.nx * i * b.hw + b.nz * j * b.hd]);
      return P.some(([x, z]) => O.covers(x, z, -0.5) || (t && Math.abs((x - t.x) * t.nz - (z - t.z) * t.nx) < t.w / 2 - 1 && Math.abs((x - t.x) * t.nx + (z - t.z) * t.nz) < t.d / 2 - 1));
    }

    _rues(s) {
      const map = this.rue = new Map(), S = [];
      for (const { v, pts } of this._clear(this._lines(s))) for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; if (!this.near(ax, az)) continue;
        const h = Math.floor(v / 2) / 10, id = S.length / 6; S.push(ax, az, bx - ax, bz - az, h, v % 2);      // largeur impaire : un chemin de terre
        const m = Math.ceil(Math.hypot(bx - ax, bz - az) / CR) || 1, e = h + 1;
        let last = -1;
        for (let t = 0; t < m; t++) {
          const xa = ax + (bx - ax) * t / m, xb = ax + (bx - ax) * (t + 1) / m, za = az + (bz - az) * t / m, zb = az + (bz - az) * (t + 1) / m;
          for (let cx = Math.floor((Math.min(xa, xb) - e) / CR); cx <= Math.floor((Math.max(xa, xb) + e) / CR); cx++) for (let cz = Math.floor((Math.min(za, zb) - e) / CR); cz <= Math.floor((Math.max(za, zb) + e) / CR); cz++) {
            const c = key(cx, cz), l = map.get(c); if (!l) map.set(c, [id]); else if (l[l.length - 1] !== id) l.push(id);
          }
        }
      }
      this.seg = Float32Array.from(S);
    }
    /** Tronçons droits des rues voisines ; les longs sont coupés tous les 60 m. */
    segments() {
      const S = this.seg, out = [];
      for (let o = 0; o < S.length; o += 6) { const n = Math.ceil(Math.hypot(S[o + 2], S[o + 3]) / 60) || 1; for (let k = 0; k < n; k++) out.push({ x: S[o] + S[o + 2] * k / n, z: S[o + 1] + S[o + 3] * k / n, dx: S[o + 2] / n, dz: S[o + 3] / n, h: S[o + 4], dirt: !!S[o + 5] }); }
      return out;
    }
    /** Sur une rue voisine ? 0 : non, 1 : goudron, 2 : chemin de terre ; e : marge (m). */
    rueAt(x, z, e = 0) {
      const l = this.rue.get(key(Math.floor(x / CR), Math.floor(z / CR))), S = this.seg;
      let best = 0;
      if (l) for (const k of l) {
        const o = k * 6, dx = S[o + 2], dz = S[o + 3], ux = x - S[o], uz = z - S[o + 1], t = Math.max(0, Math.min(1, (ux * dx + uz * dz) / (dx * dx + dz * dz || 1))), h = S[o + 4] + e;
        if ((ux - dx * t) ** 2 + (uz - dz * t) ** 2 < h * h) { if (!S[o + 5]) return 1; best = 2; }
      }
      return best;
    }

    /* ---------- bâtiments ---------- */

    _bati(s) {
      const R = reader(s.rects), T = reader(s.blocs), B = this.batis = [], map = this.bat = new Map(), own = this.own = new Map();
      let px = 0, pz = 0;
      const put = (b) => {
        if (!this.near(b.x, b.z)) return;
        b.r = Math.hypot(b.w, b.d) / 2; b.yaw = Math.atan2(b.nx, b.nz); b.hw = b.w / 2; b.hd = b.d / 2;
        if ((this.ring && this._onRing(b)) || !this._settle(b)) return;
        b.id = B.length; B.push(b);
        const o = key(Math.floor(b.x / CB), Math.floor(b.z / CB)), lo = own.get(o); if (lo) lo.push(b); else own.set(o, [b]);
        for (let cx = Math.floor((b.x - b.r - 4) / CB); cx <= Math.floor((b.x + b.r + 4) / CB); cx++) for (let cz = Math.floor((b.z - b.r - 4) / CB); cz <= Math.floor((b.z + b.r + 4) / CB); cz++) { const c = key(cx, cz), l = map.get(c); if (l) l.push(b); else map.set(c, [b]); }
      };
      for (let k = 0; k < s.nb[0]; k++) {
        px += R(); pz += R();
        const a = R() / 1024 * Math.PI * 2, w = R() / 10, d = R() / 10, f = R(), h = R() / 2, shop = R() - 1;
        put({ x: this.X(px / 10), z: this.Z(pz / 10), nx: Math.cos(a), nz: Math.sin(a), w, d, kind: f & 7, floors: (f >> 3) & 7, party: f >> 6, h, shop });      // party : 1 mur gauche mitoyen, 2 mur droit
      }
      px = pz = 0;
      for (let k = 0; k < s.nb[1]; k++) {
        const n = T(), f = T(), h = T() / 2, pts = [];
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let i = 0; i < n; i++) { px += T(); pz += T(); const x = this.X(px / 10), z = this.Z(pz / 10); pts.push([x, z]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        put({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, nx: 0, nz: 1, w: x1 - x0, d: z1 - z0, kind: f & 7, floors: f >> 3, party: 0, h, shop: -1, pts });
      }
    }
    // La route du jeu est plus large que certaines rues : un mur trop près de l'axe recule, un bâtiment en travers disparaît. b.ri : échantillon de
    // route devant lequel il se trouve (−1 : loin), b.rd : distance de son mur le plus proche à l'axe, b.side : son côté.
    _settle(b) {
      const R = this.route, q = this._q || (this._q = {});
      b.ri = -1; b.rd = 1e9; b.side = 0;
      if (R.nearest(b.x, b.z, b.r + 24, q).i < 0) return true;
      const near = () => {
        b.rd = 1e9; b.ri = -1;
        const P = b.pts || [[-1, 1], [-0.33, 1], [0.33, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0]].map(([i, j]) => [b.x + b.nz * i * b.hw + b.nx * j * b.hd, b.z - b.nx * i * b.hw + b.nz * j * b.hd]);
        for (const p of P) { R.nearest(p[0], p[1], 24, q); if (q.i >= 0 && q.d < b.rd) { b.rd = q.d; b.ri = q.i; } }
      };
      near(); if (b.ri < 0) return true;
      const rx = -R.tz[b.ri], rz = R.tx[b.ri], lat = (b.x - R.x[b.ri]) * rx + (b.z - R.z[b.ri]) * rz;
      b.side = lat < 0 ? -1 : 1;
      const lack = this.half + 0.9 - b.rd; if (lack <= 0) return true;
      if (lack > 3.2) return false;
      const dx = rx * b.side * lack, dz = rz * b.side * lack;
      b.x += dx; b.z += dz; if (b.pts) for (const p of b.pts) { p[0] += dx; p[1] += dz; }
      near(); return b.rd > this.half + 0.5;
    }
    /** Hauteur du toit au-dessus du sol (m), estimée quand elle n'est pas relevée. */
    static hauteur(b) { return b.h || (b.kind === KIND.EGLISE ? 13 : b.kind === KIND.ANNEXE ? 3 : b.kind === KIND.HANGAR ? 7 : Math.max(1, b.floors) * 2.75 + (b.kind === KIND.IMMEUBLE ? 0.8 : 3)); }
    /** Bâtiments dont le centre est à moins de r m environ (par cases de 64 m), chacun une fois. */
    around(x, z, r) {
      const out = [];
      for (let cx = Math.floor((x - r) / CB); cx <= Math.floor((x + r) / CB); cx++) for (let cz = Math.floor((z - r) / CB); cz <= Math.floor((z + r) / CB); cz++) { const l = this.own.get(key(cx, cz)); if (l) for (const b of l) out.push(b); }
      return out;
    }
    /** Bâtiments qui bordent la route entre les échantillons i0 et i1. */
    along(i0, i1) {
      if (!this.bord) { const m = this.bord = new Map(); for (const b of this.batis) if (b.ri >= 0) { const k = b.ri >> 6, l = m.get(k); if (l) l.push(b); else m.set(k, [b]); } }
      const out = [];
      for (let k = i0 >> 6; k <= i1 >> 6; k++) for (const b of this.bord.get(k) || []) if (b.ri >= i0 && b.ri <= i1) out.push(b);
      return out;
    }
    /** Le bâtiment qui couvre ce point, ou dont un mur est à moins de e m (4 au plus), sinon null. */
    batiAt(x, z, e = 0) {
      const l = this.bat.get(key(Math.floor(x / CB), Math.floor(z / CB)));
      if (l) for (const b of l) {
        const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > (b.r + e) * (b.r + e)) continue;
        if (Math.abs(dx * b.nz - dz * b.nx) < b.w / 2 + e && Math.abs(dx * b.nx + dz * b.nz) < b.d / 2 + e && (!b.pts || e > 0 || inside(b.flat || (b.flat = [Float32Array.from(b.pts.flat())]), x, z))) return b;
      }
      return null;
    }

    /** Arbres isolés et alignements du carré [x0, x0 + size[ × [z0, z0 + size[. */
    treesIn(x0, z0, size) {
      if (!this.arb) {
        const R = reader(this.data.arbres.pts), m = this.arb = new Map(); let px = 0, pz = 0;
        for (let k = 0; k < this.data.arbres.nb; k++) { px += R(); pz += R(); const p = [this.X(px / 2), this.Z(pz / 2)], c = key(Math.floor(p[0] / 128), Math.floor(p[1] / 128)), l = m.get(c); if (l) l.push(p); else m.set(c, [p]); }
      }
      const out = [];
      for (let cx = Math.floor(x0 / 128); cx * 128 < x0 + size; cx++) for (let cz = Math.floor(z0 / 128); cz * 128 < z0 + size; cz++) for (const p of this.arb.get(key(cx, cz)) || []) if (p[0] >= x0 && p[0] < x0 + size && p[1] >= z0 && p[1] < z0 + size && !(this.ring && this.ring.covers(p[0], p[1], 1.5))) out.push(p);
      return out;
    }
  }

  // point dans un polygone à trous (règle pair-impair)
  function inside(rings, x, z) {
    let on = false;
    for (const a of rings) for (let i = 0, n = a.length, j = n - 2; i < n; j = i, i += 2) {
      const zi = a[i + 1], zj = a[j + 1];
      if ((zi > z) !== (zj > z) && x < (a[j] - a[i]) * (z - zi) / (zj - zi) + a[i]) on = !on;
    }
    return on;
  }

  Object.assign(Reel, { DISPO, SAISON, KIND, SOL });
  B3D.Reel = Reel;
})(typeof window !== 'undefined' ? window : globalThis);
