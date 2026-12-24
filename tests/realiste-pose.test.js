/* Virtual Ride 3D Réaliste — ce qui borde la route repose sur le sol : clôtures et murets, glissières au bord d'un à-pic. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);

test('clôtures : seul le plus long passage qui tient au sol est posé', async () => {
  const { holds } = await imp('props.js');
  assert.deepEqual(holds(() => 0.2, 0, 45), [0, 45], 'pré régulier : tronçon entier');
  const ravin = holds((s) => (s > 12 && s < 18 ? null : -0.3), 0, 45);
  assert.ok(ravin[0] >= 18 && ravin[1] === 45, 'un ravin coupe le tronçon');
  const saut = holds((s) => (s < 30 ? 0 : -2.4), 0, 45);
  assert.ok(saut[0] === 0 && saut[1] < 30, 'une marche coupe le tronçon');
  const rien = holds(() => null, 0, 45); assert.equal(rien[0], rien[1]);
});

test('glissières : un mur porte les poteaux jusqu\'au sol là où l\'accotement tombe, et seulement là', async () => {
  const { rail } = await imp('build-lines.js'), { Geo } = await imp('build-kit.js');
  const run = (drop, side) => {
    const S = { half: 3, at: (s, lat) => ({ s, lat, x: lat, y: 100, z: s, tx: 0, tz: 1, nx: lat < 0 ? 1 : -1, nz: 0 }), ground: (x, z) => (Math.abs(x) > 3.5 && z > 20 && z < 40 ? 100 - drop : 99.9) };
    const g = new Geo(1 << 12); g.lod = 1; rail(g, S, side, 0, 60);
    let low = 1e9; for (let i = 0; i < g.nv; i++) if (g.pos[i * 3 + 2] > 22 && g.pos[i * 3 + 2] < 38) low = Math.min(low, g.pos[i * 3 + 1]);
    return { nv: g.nv, low };
  };
  for (const side of [-1, 1]) {
    const flat = run(0.1, side), deep = run(7, side);
    assert.ok(deep.low < 93, `le mur atteint le fond (${deep.low})`);
    assert.ok(flat.low > 99 && deep.nv > flat.nv, 'rien de plus sur un accotement plat');
  }
});
