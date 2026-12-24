/* Virtual Ride 3D Réaliste — répartition des lumières par blocs de la vue (« clustered forward ») : l'écran est découpé en 16 × 9 tuiles
   et 24 tranches de profondeur exponentielles ; chaque bloc reçoit la liste des lumières dont la sphère d'influence le touche, 16 au plus.
   Quand il y en a davantage, on garde les plus utiles : intensité / distance² au centre du bloc (échantillonnage par importance,
   déterministe donc sans bruit). La liste d'un bloc tient dans un texel RGBA32UI : 16 numéros d'un octet (0 : fin). Fonctions pures. */
export const TILES_X = 16, TILES_Y = 9, SLICES = 24, PER_CLUSTER = 16;
export const Z_NEAR = 1, Z_FAR = 260;
const NT = TILES_X * TILES_Y, LOGZ = SLICES / Math.log2(Z_FAR / Z_NEAR);

/** Tranche de la profondeur z (m) ; SLICES et plus : hors de la grille. */
export const sliceOf = (z) => Math.floor(Math.log2(Math.max(z, Z_NEAR) / Z_NEAR) * LOGZ);
export const sliceZ = (s) => (s <= 0 ? 0 : Z_NEAR * Math.pow(2, s / LOGZ));
export const Z_SCALE = LOGZ;

export class Clusters {
  constructor() {
    this.data = new Uint32Array(NT * SLICES * 4);
    this.bytes = new Uint8Array(this.data.buffer);
    this.count = new Uint8Array(NT * SLICES);
    this.weight = new Float32Array(NT * SLICES * PER_CLUSTER);
    this.dropped = 0;
  }

  /**
   * Remplit les listes. L : tableau plat, 5 nombres par lumière (centre x, y, z en repère de vue — z négatif devant —, rayon, intensité) ;
   * n : nombre (≤ 255) ; px, py : cotangentes de la projection (éléments [0][0] et [1][1]) ;
   * ox, oy : décalage de l'image, pour un œil de casque, dont la vue n'est pas centrée.
   */
  build(L, n, px, py, cap = PER_CLUSTER, ox = 0, oy = 0) {
    const { bytes, count, weight } = this;
    this.data.fill(0); count.fill(0);
    this.dropped = 0;
    for (let i = 0; i < n; i++) {
      const x = L[i * 5], y = L[i * 5 + 1], z = -L[i * 5 + 2], R = L[i * 5 + 3], I = L[i * 5 + 4];
      if (z + R < 0 || z - R > Z_FAR) continue;
      const s0 = z - R <= 0 ? 0 : sliceOf(z - R), s1 = Math.min(SLICES - 1, sliceOf(z + R));
      for (let s = s0; s <= s1; s++) {
        const za = Math.max(sliceZ(s), 0.05), zb = sliceZ(s + 1), zc = z < za ? za : z > zb ? zb : z, r2 = R * R - (z - zc) * (z - zc);
        if (r2 <= 0) continue;
        const r = Math.sqrt(r2), xa = x - r, xb = x + r, ya = y - r, yb = y + r;
        // bornes à l'écran sur toute la tranche (une demi-tuile pour 1 = bord), un peu élargies pour la gigue
        const u0 = xa * px / (xa < 0 ? za : zb) + ox, u1 = xb * px / (xb > 0 ? za : zb) + ox, v0 = ya * py / (ya < 0 ? za : zb) + oy, v1 = yb * py / (yb > 0 ? za : zb) + oy;
        const i0 = Math.max(0, Math.floor((u0 * 0.5 + 0.498) * TILES_X)), i1 = Math.min(TILES_X - 1, Math.floor((u1 * 0.5 + 0.502) * TILES_X));
        const j0 = Math.max(0, Math.floor((v0 * 0.5 + 0.498) * TILES_Y)), j1 = Math.min(TILES_Y - 1, Math.floor((v1 * 0.5 + 0.502) * TILES_Y));
        const zm = (za + zb) * 0.5;
        for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
          const c = s * NT + j * TILES_X + k, m = count[c];
          const cx = ((k + 0.5) / TILES_X * 2 - 1 - ox) * zm / px - x, cy = ((j + 0.5) / TILES_Y * 2 - 1 - oy) * zm / py - y, cz = zm - z;
          const w = I / Math.max(1, cx * cx + cy * cy + cz * cz);
          if (m < cap) { bytes[c * 16 + m] = i + 1; weight[c * PER_CLUSTER + m] = w; count[c] = m + 1; continue; }
          // bloc plein : la moins utile laisse sa place
          let q = 0;
          for (let t = 1; t < cap; t++) if (weight[c * PER_CLUSTER + t] < weight[c * PER_CLUSTER + q]) q = t;
          if (w > weight[c * PER_CLUSTER + q]) { bytes[c * 16 + q] = i + 1; weight[c * PER_CLUSTER + q] = w; }
          this.dropped++;
        }
      }
    }
  }
}
