/* Tests des maillots des équipes du World Tour (VirtualRide3DRealiste/monde/js/team-kits.js) : chaque équipe et chaque coureur a le sien, la
 * planche se dessine sans erreur, et la couture des manches passe hors des triangles à cheval sur le buste et le bras. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const { PYR } = require('./helpers.js');

/** Contexte de canevas qui note les textes et refuse un nombre ou une couleur invalides. */
function fakeContext() {
  const texts = [], colors = [], ok = (L) => L.forEach((v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), 'nombre invalide'); });
  const g = { texts, colors, measureText: (t) => ({ width: t.length * 60 }), createLinearGradient: (...L) => { ok(L); return { addColorStop(v, c) { assert.ok(v >= 0 && v <= 1, 'dégradé'); colors.push(c); } }; }, fillText(t) { texts.push(t); }, getImageData: (x, y, w, h) => ({ data: new Uint8Array(w * h * 4).fill(texts.length) }) };
  for (const k of ['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'rect', 'clip', 'fill', 'stroke', 'fillRect', 'clearRect', 'translate', 'scale']) g[k] = (...L) => ok(L);
  Object.defineProperty(g, 'fillStyle', { set(c) { if (typeof c === 'string') colors.push(c); } });
  Object.defineProperty(g, 'strokeStyle', { set(c) { colors.push(c); } });
  return g;
}

test('maillots : une tenue par équipe, à la couleur de l\'équipe dans le jeu', async () => {
  const { KITS, drawKit } = await imp('team-kits.js');
  assert.deepEqual(Object.keys(KITS).sort(), Object.keys(PYR.pros.TEAMS).sort());
  for (const [code, K] of Object.entries(KITS)) {
    assert.equal(K.color, PYR.pros.TEAM_COLORS[code].toLowerCase(), code);
    const g = fakeContext(); drawKit(g, 512, code);
    assert.ok(g.texts.length >= 4, code + ' : nom devant, au dos, sur la manche ou la cuisse');
    for (const c of g.colors.concat(K.main, K.accent, K.helmet, K.collar, K.shorts, K.bike)) assert.match(c, /^#([0-9a-f]{6}|[0-9a-f]{8})$/i, code + ' ' + c);
    const team = PYR.pros.TEAMS[code].toUpperCase().replace(/[^A-ZÉ0-9]/g, '');
    for (const t of g.texts) assert.ok(team.includes(t.replace(/[^A-ZÉ0-9]/g, '')), `${code} : « ${t} » n'est pas dans le nom de l'équipe`);
  }
});

test('maillots : chaque coureur du World Tour porte celui de son équipe', async () => {
  const { proTeam } = await imp('pro-faces.js');
  for (const r of PYR.pros.RIDERS) assert.equal(proTeam(r.name), r.team, r.name);
  assert.equal(proTeam('Toi'), ''); assert.equal(proTeam(undefined), '');
});

test('maillots : seules les équipes présentes sont dessinées, sans refaire les autres', async (t) => {
  const { KitSheets } = await imp('team-kits.js'), g = fakeContext();
  globalThis.document = { createElement: () => ({ getContext: () => g }) }; t.after(() => { delete globalThis.document; });
  const S = new KitSheets(16);
  assert.equal(S.layer('UAE'), 0); assert.equal(S.layer('LOT'), 1); assert.equal(S.layer('UAE'), 0);
  S.build(); const one = S.u.value, first = S.data.slice(0, 16 * 16 * 4); assert.equal(one.image.depth, 2);
  S.build(); assert.equal(S.u.value, one, 'rien de nouveau : même texture');
  S.layer('EFE'); S.build(); assert.equal(S.u.value.image.depth, 3); assert.deepEqual(S.data.slice(0, 16 * 16 * 4), first);
  S.dispose();
});

test('maillots : la couture des manches est lisse, au-delà des triangles à cheval sur le buste et le bras', async () => {
  const B = await imp('body.js'), K = await imp('bike.js');
  for (const sex of ['m', 'f']) {
    const L = K.frameLayout('aero'), m = B.morphology(sex), J = B.restJoints(K.plan(L, 'hoods', false, m), L.BB, m);
    const g = B.buildBody(J, { helmet: 'road', clothing: 'fitted', glasses: 'sport', socks: 'classic', shoes: 'road', sex }, 0.021), A = g.attributes, I = g.index.array;
    let n = 0, bad = 0, chest = 0;
    for (let t = 0; t < I.length; t += 3) {
      const T = [I[t], I[t + 1], I[t + 2]], c = T.map((i) => A.aLoc.getW(i));
      if (c.includes(0) && c.includes(2)) { n++; if (T.some((i) => A.aFx.getZ(i) > 0)) bad++; }
    }
    for (let i = 0; i < A.position.count; i++) if (A.aRegW.getX(i) > 0.9 && A.aLoc.getW(i) === 0 && Math.abs(A.aRef.getX(i)) < 0.07) { assert.ok(A.aFx.getZ(i) > 0, 'le milieu du buste est hors des manches'); chest++; }
    assert.ok(n > 40 && chest > 40); assert.ok(bad / n < 0.05, `${bad} triangles sur ${n} dépassent la couture`);
  }
});

test('visages : ceux des coureuses partent du visage moyen des femmes, sans barbe', async () => {
  const { proFace } = await imp('pro-faces.js'), { FACE_F, FACE_N } = await imp('rider-shading.js'); assert.equal(FACE_F.length, FACE_N);
  const W = PYR.pros.RIDERS.filter((r) => r.sex === 'f'), own = W.map((r) => proFace(r.name)).filter(Boolean); assert.ok(own.length >= 150, own.length + ' visages');
  for (const f of own) { assert.equal(f.face.length, FACE_N); assert.ok(f.face.every((v) => Math.abs(v) <= 1.3), f.name); assert.equal(f.look[1], -1, f.name + ' : barbe'); }
});
