/* Virtual Ride 3D Réaliste — mesure et tenue du temps d'image.
   - Budget : les constructions qui suivent la caméra (végétation d'une tuile, plantes d'une case, maisons d'un îlot) se partagent quelques
     millisecondes par image, au lieu de tomber toutes sur la même ; un travail reporté trop longtemps passe quand même.
   - prepareShaders : compile tous les programmes pendant le chargement, en parallèle (KHR_parallel_shader_compile), y compris ceux des objets
     encore invisibles (pluie, neige, feux) et des ombres : pas d'à-coup à leur première apparition.
   - Profiler (stats=1 ou case du menu) : temps de la carte graphique, temps du processeur, appels et triangles de chaque passe. Le temps de
     la carte graphique vient de EXT_disjoint_timer_query_webgl2 (Chrome, Edge) ; ailleurs, seul celui du processeur est affiché. Le
     profileur ne fait qu'entourer les étapes du moteur : débranché, il ne coûte rien.
   - bench (bench=1 ou bouton du menu, moteur léger) : temps d'une image figée quand on en retire chaque partie. */
import { trad } from './langue.js';
import { readDevice } from './quality.js';
import { Mesh, Scene, FrontSide, BackSide, DoubleSide } from 'three';

export class Budget {
  /** ms : temps par image laissé aux constructions ; patience : images d'attente au plus avant de passer outre. */
  constructor(ms = 4, patience = 6) { this.ms = ms; this.patience = patience; this.left = ms; this.late = new Map(); this.open = true; }

  /** Début d'image. open : tout faire sans compter (chargement, changement de plan). */
  begin(open) { this.open = !!open; this.left = this.ms; }

  /** Le travail `id` peut-il avancer dans cette image ? */
  ready(id) {
    if (this.open || this.left > 0) { this.late.set(id, 0); return true; }
    const n = (this.late.get(id) || 0) + 1;
    this.late.set(id, n > this.patience ? 0 : n);
    return n > this.patience;
  }

  /** Temps passé par un travail commencé à t0 (performance.now()). */
  spent(t0) { this.left -= performance.now() - t0; }
}

/** Met de côté les maillages encore vides : sans les attributs de leur forme finale, leur programme ne servirait à rien. Rend la fonction qui les remet. */
export function setAsideEmpty(scene) {
  const empty = [];
  scene.traverse((o) => { if (o.material && o.geometry && !o.geometry.attributes.position && !o.isPoints) { empty.push([o, o.material]); o.material = null; } });
  return () => { for (const [o, m] of empty) o.material = m; };
}

/** Compile les programmes de toute la scène sans bloquer ; résout quand la carte graphique les a prêts. shade : une cible quelconque, quand la scène se dessine
 *  droit à l'écran (vitrine.js) : les programmes des ombres, eux, écrivent toujours dans une texture, et leurs couleurs de sortie en dépendent. */
export function prepareShaders(engine, shade) {
  const r = engine.renderer, S = engine.scene, cam = engine.camera, jobs = [];
  // sans l'extension, la compilation reste au pilote : rien à attendre
  const go = r.extensions.has('KHR_parallel_shader_compile') ? (s, c) => jobs.push(r.compileAsync(s, c)) : (s, c) => { r.compile(s, c); };
  const restore = setAsideEmpty(S);
  go(S, cam);
  // ombres : mêmes objets, avec leur matériau de profondeur
  const swap = [], back = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };
  S.traverse((o) => { if (o.castShadow && o.customDepthMaterial && o.material) {
    // réglé comme le fera la carte d'ombre de three.js (face opposée, découpe) : sinon le programme serait à recompiler à la première image
    const m = o.material, d = o.customDepthMaterial;
    d.side = m.shadowSide !== null ? m.shadowSide : back[m.side]; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest; d.map = m.map;
    swap.push([o, m]); o.material = d;
  } else if (o.material) { swap.push([o, o.material]); o.material = null; } });
  if (shade) r.setRenderTarget(shade);
  go(S, cam);
  if (shade) r.setRenderTarget(null);
  for (const [o, m] of swap) o.material = m;
  restore();
  // passes plein écran du moteur et des systèmes (engine.passMats) : un triangle chacune, dans une scène à part
  if (engine.passMats) {
    const T = new Scene();
    for (const m of engine.passMats) T.add(new Mesh(engine._fsMesh.geometry, m));
    go(T, engine.fsCam);
  }
  return Promise.all(jobs);
}

const TARGET = 1000 / 60;

export class Profiler {
  constructor(engine) {
    this.engine = engine;
    this.ext = engine.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.rows = new Map();        // passe → { gpu, cpu (ms, lissés), calls, tris }
    this.free = []; this.wait = []; this.cur = null; this.name = '';
    this.total = 0;               // dernière image entièrement mesurée (ms)
    this.on = false; this._undo = [];
  }

  /** Branche ou débranche les mesures sur les étapes du moteur. */
  set(on) {
    if (on === this.on) return;
    this.on = on;
    if (!on) { for (const f of this._undo) f(); this._undo.length = 0; this.rows.clear(); return; }
    const E = this.engine, P = this;
    const wrap = (o, k, before, after) => {
      if (!o || typeof o[k] !== 'function') return;
      const own = Object.prototype.hasOwnProperty.call(o, k), f = o[k];
      o[k] = function (...a) { if (before) before(); const x = f.apply(this, a); if (after) after(); return x; };
      this._undo.push(() => { if (own) o[k] = f; else delete o[k]; });
    };
    const mark = (n) => () => P._mark(n);
    wrap(E, 'render', () => P._begin(), () => P._end());
    let shadows = false;
    wrap(E.renderer.shadowMap, 'render', () => { shadows = E.renderer.shadowMap.needsUpdate; if (shadows) P._mark('ombres'); }, () => { if (shadows) P._mark('scène'); });
    wrap(E.screenLight, 'render', mark(trad('lumière écran')), mark('composition, eau, particules'));
    wrap(E.temporal, 'render', mark('accumulation'), null);
    wrap(E.lens, 'render', mark('objectif'), null);
    // deux mesures ne peuvent pas s'emboîter : la résolution dynamique lit la somme des passes
    const D = E.dynres;
    if (this.ext && D && D.gov) {
      const old = { begin: D.begin, end: D.end, update: D.update };
      D.begin = D.end = () => {};
      D.update = (dt) => { const ms = P.total; P.total = 0; if (!ms) return null; D.ms = ms; return D.gov.update(ms, dt, false); };
      this._undo.push(() => { for (const k in old) delete D[k]; });
    }
  }

  _begin() { this._frame = { n: 0, ms: 0, last: false }; this._mark('ciel, sondes, brume'); }

  _end() { this._mark(null); this._frame.last = true; this._collect(); }

  // fin de la passe en cours, début de la suivante
  _mark(name) {
    const gl = this.engine.gl, i = this.engine.renderer.info.render, now = performance.now();
    if (this.name) {
      const r = this._row(this.name);
      r.cpu += (now - this._t - r.cpu) * 0.1; r.calls = i.calls - this._c; r.tris = i.triangles - this._n;
      if (this.cur) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push({ q: this.cur, name: this.name, frame: this._frame }); this._frame.n++; this.cur = null; }
    }
    this.name = name; this._t = now; this._c = i.calls; this._n = i.triangles;
    if (name === 'ciel, sondes, brume') this._c = this._n = 0;   // le moteur remet les compteurs à zéro au début de l'image
    if (name && this.ext && this.wait.length < 40) { this.cur = this.free.pop() || gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.cur); }
  }

  _row(n) { let r = this.rows.get(n); if (!r) this.rows.set(n, r = { gpu: 0, cpu: 0, calls: 0, tris: 0 }); return r; }

  // résultats arrivés (quelques images plus tard), sans jamais attendre la carte graphique
  _collect() {
    const gl = this.engine.gl;
    while (this.wait.length && gl.getQueryParameter(this.wait[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const w = this.wait.shift(), ok = !gl.getParameter(this.ext.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(w.q, gl.QUERY_RESULT) / 1e6;
      this.free.push(w.q);
      if (ok) { const r = this._row(w.name); r.gpu += (ms - r.gpu) * 0.1; w.frame.ms += ms; }
      if (--w.frame.n === 0 && w.frame.last) this.total = this.shown = w.frame.ms;
    }
  }

  /** Tableau à afficher : une ligne par passe. */
  text() {
    const m = this.engine.renderer.info, f = (x) => x.toFixed(1).padStart(5), L = [];
    let g = 0, c = 0;
    for (const [n, r] of this.rows) { g += r.gpu; c += r.cpu; L.push(`${f(r.gpu)} ${f(r.cpu)} ${String(r.calls).padStart(5)} ${(r.tris / 1e6).toFixed(2).padStart(6)}  ${n}`); }
    if (this.gpu === undefined) this.gpu = readDevice(this.engine.renderer.getContext()).gpu;
    const share = this.ext ? trad`carte graphique ${g.toFixed(1)} ms, ${Math.round(g / TARGET * 100)} % du budget de 60 i/s` : trad('temps de la carte graphique non mesurable ici');
    return trad`${share}\n  GPU   CPU appels M tri\n${L.join('\n')}\n${f(g)} ${f(c)}  total\n${m.memory.textures} textures · ${m.memory.geometries} géométries · ${m.programs.length} programmes${this.gpu ? '\n' + this.gpu : ''}`;
  }
}

/**
 * Banc d'essai, à lancer sur l'appareil lui-même : durée de l'image figée, puis ce que l'on gagne en retirant chaque partie. Les images
 * s'enchaînent comme en course (la carte graphique reste à pleine cadence, le processeur prépare la suivante pendant ce temps) et l'on attend la
 * dernière jusqu'au bout, par la lecture d'un pixel : cela mesure la carte graphique là où EXT_disjoint_timer_query_webgl2 manque (téléphones).
 * L'image entière est remesurée avant et après chaque partie : un téléphone ralentit en chauffant ; l'écart entre les deux donne l'incertitude. Moteur léger seulement. say(texte) : avancement ; n : images par mesure
 * (multiple de six : les ombres lointaines, le halo et l'exposition ne reviennent pas à chaque image) ; résout avec le tableau.
 */
export async function bench(E, say = () => {}, n = 12) {
  const r = E.renderer, gl = r.getContext(), px = new Uint8Array(4), keep = { auto: E.autoScale, scale: E.scale }, rows = [];
  const scale = (s) => { E.scale = s; E._applyScale(); };
  const finish = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const time = async (name) => {
    say(trad`mesure : ${name}…`);
    await new Promise((f) => setTimeout(f, 20));
    for (let i = 0; i < 3; i++) E.render(1 / 30);
    finish();
    const t = performance.now(); let c = 0;
    for (let i = 0; i < n; i++) { const t1 = performance.now(); E.render(1 / 30); c += performance.now() - t1; }
    finish();
    return { ms: (performance.now() - t) / n, cpu: c / n };
  };
  const f1 = (x) => x.toFixed(1).padStart(6);
  let ref = null, first = null;
  const drift = [];
  // une mesure, encadrée par celles de l'image entière
  const row = async (name, on, off) => {
    on(); let t; try { t = await time(name); } finally { off(); }
    const old = ref; ref = await time(trad('image entière'));
    drift.push(Math.abs(ref.ms - old.ms) / 2);
    rows.push([name, (old.ms + ref.ms) / 2 - t.ms]);
    return t.ms;
  };
  const DRAWS = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'];
  try {
    E.autoScale = false; scale(1);
    ref = first = await time(trad('image entière'));
    const W = E.W, H = E.H, info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const half = await row('', () => scale(0.5), () => scale(1)), tiny = await row('', () => scale(0.1), () => scale(1));
    const bare = await row('', () => { for (const k of DRAWS) gl[k] = () => {}; }, () => { for (const k of DRAWS) delete gl[k]; });
    const verts = await row('', () => gl.enable(gl.RASTERIZER_DISCARD), () => gl.disable(gl.RASTERIZER_DISCARD));
    rows.length = 0;
    const draw = E.draw, S = r.shadowMap, shadows = S.render, samples = E.rtScene.samples, msaa = (k) => { E.rtScene.samples = k; E.rtScene.dispose(); };
    await row('ombres', () => { S.render = () => r.setRenderTarget(E.rtScene); }, () => { S.render = shadows; });
    await row(trad('passe finale'), () => { E.draw = function (p, rt) { if (rt) draw.call(this, p, rt); }; }, () => { delete E.draw; });
    await row(trad('lissage des bords'), () => msaa(0), () => msaa(samples));
    const groups = new Map();
    E.scene.traverseVisible((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine)) return;
      let name = '';
      for (let p = o; p && p.parent; p = p.parent) { if (p === E.atmo.dome) { name = 'ciel'; break; } if (p.name) name = p.name; }
      name = name.split('/')[0] || 'divers';
      if (name.startsWith('ombres')) return;   // porteurs d'ombre, hors de la vue
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(o);
    });
    for (const [name, L] of groups) await row(name, () => { for (const o of L) o.visible = false; }, () => { for (const o of L) o.visible = true; });
    const gone = rows.slice();
    // matière seule : les mêmes formes, d'une couleur unie (le reste de l'écart avec « en retirant » : sommets et remplissage)
    const flat = [], all = [];
    for (const [name, L] of [...[...groups].filter(([k]) => /^(coureurs|végétation|terrain|route|herbe)$/.test(k)), [trad('ombres reçues'), null], ['toutes', null]]) {
      const mats = new Set((L || [...groups.values()].flat()).map((o) => o.material).filter((m) => m && m.userData && m.userData.prepared && m.isMeshStandardMaterial));
      if (!mats.size) continue;
      const key = name === 'ombres reçues' ? 'VR_NOSH' : 'VR_FLAT', set = (on) => { for (const m of mats) { if (on) m.defines[key] = 1; else delete m.defines[key]; m.needsUpdate = true; } };
      rows.length = 0;
      await row(trad`matière ${name}`, () => { set(true); E.render(1 / 30); finish(); }, () => { set(false); E.render(1 / 30); finish(); });
      (name === 'toutes' ? all : flat).push([name, rows[0][1]]);
    }
    rows.length = 0; rows.push(...gone); flat.sort((a, b) => b[1] - a[1]);
    const again = await time(trad('image entière')), doubt = drift.sort((a, b) => a - b)[drift.length >> 1];
    rows.sort((a, b) => b[1] - a[1]);
    return trad`BANC D'ESSAI ${W}×${H} · ${info.calls} appels · ${(info.tris / 1e6).toFixed(2)} M tri\n${f1(first.ms)} ms image entière (à la fin : ${f1(again.ms).trim()})\n${f1(half)} ms à 50 % · ${f1(tiny).trim()} ms à 10 %\n`
      + trad`${f1(verts)} ms sans les pixels\n${f1(bare)} ms sans rien dessiner (processeur ${f1(first.cpu).trim()})\ngain en retirant (± ${f1(doubt).trim()}) :\n${rows.map(([k, v]) => `${f1(v)}  ${k}`).join('\n')}\ngain sans leur matière (toutes : ${f1(all.length ? all[0][1] : 0).trim()}) :\n${flat.filter(([, v]) => Math.abs(v) >= 1).map(([k, v]) => `${v.toFixed(1)} ${k}`).reduce((t, x, i) => t + (!i ? '' : i % 2 ? ' · ' : '\n') + x, '')}`;
  } finally { scale(keep.scale); if (keep.auto) E.setAutoScale(true); }
}
