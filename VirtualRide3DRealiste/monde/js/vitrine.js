/* Virtual Ride 3D Réaliste — vitrine (vitrine.html) : le vélo et le cycliste réalistes, équipés comme ils rouleront dans la course,
   pédalent sur place dans un studio photo (fond uni de la couleur de la page, éclairage doux de studio, ombre au sol). On tourne
   autour en glissant (souris ou doigt), on s'approche à la molette ou en pinçant, un double-clic revient à la vue de départ ; sans
   geste, la caméra tourne doucement. Protocole (magasin : PaceYourRide/js/tab-shop.js ; réglages : Commun/js/jeu/gear-edit.js) :
     PaceYourRide → vitrine : gear {gear, color, bikeColor, name, body, bg, dark, rider, shift, dist} ; run {on}
       body [taille (cm), poids (kg), type] : le gabarit du cycliste (rider-build.js)
       shift [x, y] : le cycliste décalé d'une part de l'image (vers la droite, vers le haut), à côté du texte de l'écran de jeu (Jouer/)
     vitrine → PaceYourRide : hello {view: 'showroom'} ; status {state: 'ready'}
   Elle partage le fil de l'écran qui la contient : pour ne jamais le bloquer, le corps du cycliste se fabrique dans un autre fil (figure-store.js) et les
   programmes de la carte graphique se compilent avant la première image. Le modèle d'avant reste à l'écran tant que le nouveau n'est pas prêt.
   Style : style=anime dans l'adresse la peint comme la course en Animé (coureur à facettes, couleurs franches) ; sans lui, elle est réaliste.
   Ouverte seule, elle lit l'équipement dans l'adresse : vitrine.html?frame=tt&wheels=disc&position=tt_pro&helmet=tt&sex=f…
   Pour contrôler les modèles : v (m/s ; 3,5 : on voit les rayons), P (W, 150 : bouche fermée), pose (standing, tuck, victoire, boire), avance (secondes de simulation avant l'image), pluie (0 à 1), et
   detoure=1 (fond transparent, sans sol : tools/images-materiel.js), planche=lacet/tangage/distance/x/y/z;… : plusieurs vues côte à côte (angles en rad, point visé en m), figées. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Riders, figuresFor } from './riders.js';
import { prepare, need, forget } from './figure-store.js';
import { prepareShaders } from './perf.js';
import { settings } from './quality.js';
import { ANIME } from './style.js';
import { ANIME_GLSL, animeObject, animeU, animeExpose, setPalette } from './anime.js';

const V = 1;
const TARGET = new THREE.Vector3(0, 0.95, 0.02);
let FAR = 6;      // recul le plus grand (m)
const HOME = { yaw: -1.08, pitch: 0.18, dist: 3.1 };
const $ = (id) => document.getElementById(id);

const S = {
  running: true, yaw: HOME.yaw, pitch: HOME.pitch, dist: HOME.dist, idle: 0, got: false, announce: false,
  color: '#eb6834', bikeColor: '', gear: { frame: 'alu', wheels: 'alu' }, rider: true, shift: [0, 0],
};

const canvas = $('view'), CUT = /[?&]detoure=1/.test(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: CUT, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = ANIME ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.debug.checkShaderErrors = false;      // lire leurs erreurs attendrait la fin de chaque compilation
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;
// lumière principale de studio (boîte à lumière au-dessus, de trois quarts) et contre-jour
const key = new THREE.DirectionalLight('#fff6ea', 2.6);
key.position.set(ANIME ? -1.5 : 2.2, 4.2, 2.6);      // en deux tons francs, le côté vu d'abord doit être éclairé
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.target.position.set(0, 0.7, 0.03);
key.shadow.camera.left = -1.4; key.shadow.camera.right = 1.4; key.shadow.camera.top = 1.4; key.shadow.camera.bottom = -1.4; key.shadow.camera.near = 1; key.shadow.camera.far = 9;
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.003; key.shadow.radius = 3;      // un décalage plus grand décollerait l'ombre des pneus
scene.add(key, key.target);
const rim = new THREE.DirectionalLight('#dfe8ff', 1.4);
rim.position.set(-2.5, 2.2, -3);
scene.add(rim);
// sol et fond (cyclorama) : la couleur de la page
const floorMat = new THREE.MeshStandardMaterial({ color: '#e6e6e4', roughness: 0.92 });
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), floorMat);
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
floor.visible = !CUT;
scene.add(floor);
// ombre de contact : le sol s'assombrit là où chaque pneu le touche (entraxe : bike.js, frameLayout), sans quoi le vélo semblerait flotter
if (!ANIME && !CUT) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, k] of [[0, 0.62], [0.25, 0.36], [0.6, 0.1], [1, 0]]) r.addColorStop(at, `rgba(0, 0, 0, ${k})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
  for (const z of [-0.5, 0.57]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.46), mat); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.001, z); scene.add(m); }
}
// style animé : l'éclairage peint de la course (anime.js, animeObject), en plein jour, avec l'ombre de la lumière du studio. Ici ni air, ni lampes
// de rue, ni ombres en cascade : ce que ce code attend du moteur de la course est remplacé par son équivalent d'ici.
const STUDIO_GLSL = /* glsl */`
uniform vec3 uLightDir;
const vec3 vAirT = vec3(1.0); const vec4 vAirL = vec4(0.0, 0.0, 0.0, 1.0); const float uLtN = 0.0;
vec3 anLamps(vec3 P, vec3 N) { return vec3(0.0); }
float csmShadow(vec3 P, vec3 N, vec3 fn, float k) {
  #if NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow d = directionalLightShadows[0];
  return getShadow(directionalShadowMap[0], d.shadowMapSize, d.shadowIntensity, d.shadowBias, d.shadowRadius, vDirectionalShadowCoord[0]);
  #else
  return 1.0;
  #endif
}
vec3 liteEnc(vec3 c) {      // fin de l'image, comme en course (ANIME_FINAL) : couleurs un peu soutenues, hautes lumières adoucies, sRGB
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.16), 0.0);
  c = mix(c, 1.0 - 0.18 * exp(-(c - 0.82) / 0.18), step(0.82, c));
  return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;
const uLightDir = { value: key.position.clone().normalize() };
function paint(mat, opts = {}) {
  const own = mat.onBeforeCompile, ownKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, r) => {
    own.call(mat, shader, r);
    Object.assign(shader.uniforms, animeU, { uLightDir });
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', animeObject(opts.lit) + '\n#include <lights_physical_fragment>')
      .replace(/void main\(\)\s*{/, ANIME_GLSL + STUDIO_GLSL + '$&');
  };
  mat.customProgramCacheKey = () => ownKey.call(mat) + '|peint' + JSON.stringify(opts.lit || '');
  return mat;
}
if (ANIME) { setPalette({ el: 42 }); animeExpose(1); const mats = new Set(); scene.traverse((o) => { if (o.isMesh) mats.add(o.material); }); mats.forEach((m) => paint(m)); }

// le cycliste, avec le rendu des coureurs (riders.js) sur une « route » immobile
const engine = { renderer, scene, camera, Q: settings('haute'), prepare: ANIME ? paint : (m) => m, csm: null };
const world = {
  engine, atmo: { u: { uWet: { value: 0 } } },
  path: { sample: (s, o) => Object.assign(o || {}, { x: 0, y: -0.04, z: 0, tx: 0, tz: 1, rx: 1, rz: 0, grade: 0, curv: 0 }) },
  terrain: { heightAt: () => 0 }, halfAt: () => 3,
};
let riders = null, gearKey = '', asked = null, warm = false;      // asked : corps en fabrication ; warm : programmes compilés, on peut dessiner

/** Équipe le cycliste. `then` : appelée quand l'équipement est en place (jamais, si un autre l'a remplacé entre-temps). */
async function setGear(g, then) {
  const gear = Object.assign({ frame: 'alu', wheels: 'alu' }, g || {});
  const key2 = JSON.stringify(gear);
  if (key2 === gearKey) { if (then && warm && !asked) then(); return; }
  gearKey = key2;
  const [body] = figuresFor(engine.Q, gear).riders;
  if (asked) forget(asked);
  asked = body;
  await prepare([body]);
  if (gearKey === key2) await need([body]);
  if (gearKey !== key2) return;
  asked = null;
  if (riders) riders.setGear(gear);
  else {
    riders = new Riders(world, { me: { gear }, noBots: true });
    pose(0);
    const shade = new THREE.WebGLRenderTarget(4, 4);
    await prepareShaders(engine, shade);
    shade.dispose();
    // sans cette extension, rien ne dit quand la carte a fini : on lui laisse le temps, au lieu de l'attendre au premier dessin
    if (!renderer.extensions.has('KHR_parallel_shader_compile')) await new Promise((ok) => setTimeout(ok, 1500));
    warm = true;
    if (gearKey !== key2) return;
  }
  if (then) then();
}

function setBg(hex, dark) {
  const c = new THREE.Color(hex);
  scene.background = CUT ? null : c;
  document.body.style.background = hex;
  document.body.classList.toggle('dark', !!dark);
  floorMat.color.copy(c).offsetHSL(0, 0, dark ? 0.04 : -0.05);
}

function setRider(v) { S.rider = !!v; $('btn-rider').setAttribute('aria-pressed', String(S.rider)); }

/* ---------------------------------------------------------------- caméra en orbite */

function placeCamera() {
  const d = S.dist;
  camera.position.set(TARGET.x + Math.sin(S.yaw) * Math.cos(S.pitch) * d, TARGET.y + Math.sin(S.pitch) * d, TARGET.z + Math.cos(S.yaw) * Math.cos(S.pitch) * d);
  camera.lookAt(TARGET);
}

function bindInput() {
  let drag = null, pinch = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: S.yaw, pitch: S.pitch }; canvas.classList.add('drag'); canvas.setPointerCapture(e.pointerId); S.idle = 0; $('hint').classList.add('off'); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || pinch) return;
    S.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
    S.pitch = Math.max(-0.05, Math.min(1.2, drag.pitch + (e.clientY - drag.y) * 0.006));
    S.idle = 0;
  });
  const end = () => { drag = null; canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); S.dist = Math.max(1.3, Math.min(FAR, S.dist * (1 + Math.sign(e.deltaY) * 0.1))); S.idle = 0; }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) { pinch = null; return; }
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    if (pinch) S.dist = Math.max(1.3, Math.min(FAR, pinch.dist * pinch.d / d));
    else pinch = { d, dist: S.dist };
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { pinch = null; });
  canvas.addEventListener('dblclick', () => { S.yaw = HOME.yaw; S.pitch = HOME.pitch; S.dist = HOME.dist; S.idle = 0; });
  $('btn-reset').addEventListener('click', () => { S.yaw = HOME.yaw; S.pitch = HOME.pitch; S.dist = HOME.dist; });
  $('btn-rider').addEventListener('click', () => setRider(!S.rider));
}

function resize() {
  const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (S.shift[0] || S.shift[1]) camera.setViewOffset(w, h, -S.shift[0] * w, S.shift[1] * h, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

/* ---------------------------------------------------------------- messages */

const host = window.parent !== window ? window.parent : window.opener;
function post(msg) { if (!host) return; try { host.postMessage(Object.assign({ pyr3d: V }, msg), '*'); } catch (e) { /* fenêtre fermée */ } }
window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.pyr3d !== V || typeof m.type !== 'string') return;
  if (host && e.source !== host) return;
  if (m.type === 'gear') {
    S.got = true;
    if (typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color)) S.color = m.color;
    if (typeof m.bikeColor === 'string') S.bikeColor = /^#[0-9a-f]{6}$/i.test(m.bikeColor) ? m.bikeColor : '';
    if (Array.isArray(m.shift) && m.shift.length === 2 && m.shift.every((x) => Math.abs(x) <= 0.5) && String(m.shift) !== String(S.shift)) { S.shift = m.shift; resize(); }
    if (typeof m.dist === 'number' && !S.near) { S.near = true; HOME.dist = S.dist = Math.max(1.3, Math.min(14, m.dist)); FAR = Math.max(FAR, S.dist); }
    if (typeof m.bg === 'string' && /^#[0-9a-f]{6}$/i.test(m.bg)) setBg(m.bg, !!m.dark);
    if (typeof m.name === 'string') S.name = m.name;
    S.body = Array.isArray(m.body) ? m.body : undefined;
    if (typeof m.rider === 'boolean') setRider(m.rider);
    setGear(m.gear || {}, () => { S.announce = true; });
  } else if (m.type === 'run') {
    S.running = m.on !== false;
    lastT = performance.now();
  }
});

/* ---------------------------------------------------------------- démarrage */

const q = new URLSearchParams(location.search);
if (q.get('color')) S.color = q.get('color');
if (q.get('corps')) S.body = q.get('corps').split(',');      // &corps=194,82,sprinter
setBg(q.get('bg') || '#ebebea', q.get('dark') === '1');
if (q.get('rider') === '0') setRider(false);
if (q.get('nu')) document.body.classList.add('nu');      // sans boutons ni aide, dans l'écran de jeu
const fromUrl = {};
for (const k of ['frame', 'wheels', 'tire', 'position', 'helmet', 'clothing', 'glasses', 'socks', 'shoes', 'sex']) if (q.get(k)) fromUrl[k] = q.get(k);
setGear(Object.keys(fromUrl).length || !host ? Object.assign({ frame: 'alu', wheels: 'alu' }, fromUrl) : S.gear);
bindInput();
window.addEventListener('resize', resize);
resize();
if (host) { const hello = () => { if (!S.got) { post({ type: 'hello', view: 'showroom' }); setTimeout(hello, 1000); } }; hello(); }

const ME = { id: q.get('id') || 'me', name: q.get('nom') || 'Toi', color: S.color, kind: 'avatar', s: 0, lat: 0, v: +(q.get('v') || 3.5), P: +(q.get('P') || 150), cp: 280, standing: q.get('pose') === 'standing', tuck: q.get('pose') === 'tuck', pos: q.get('pos') || undefined };
const SHEET = (q.get('planche') || '').split(';').filter(Boolean).map((t) => t.split('/').map(Number));
let skip = +(q.get('avance') || 0), frozen = false;
world.atmo.u.uWet.value = +(q.get('pluie') || 0);
if (q.get('pose') === 'victoire') world.route = { sEnd: 20 };      // &cel=numéro : la célébration (js/celebrations.js)
if (q.get('pose') === 'boire') { world.points = { feeds: [{ s0: -1, s1: 1 }] }; }

// planche de vues : l'écran découpé en cases
function sheet() {
  const n = SHEET.length, w = canvas.clientWidth, h = canvas.clientHeight, cols = Math.ceil(Math.sqrt(n * h / w * 1.4)) || 1, rows = Math.ceil(n / cols), cw = w / cols, ch = h / rows;
  renderer.setScissorTest(true);
  SHEET.forEach(([yaw, pitch, d, x = TARGET.x, y = TARGET.y, z = TARGET.z], i) => {
    const left = (i % cols) * cw, bottom = h - (Math.floor(i / cols) + 1) * ch;
    renderer.setViewport(left, bottom, cw, ch); renderer.setScissor(left, bottom, cw, ch);
    camera.aspect = cw / ch; camera.near = 0.02; camera.updateProjectionMatrix();
    camera.position.set(x + Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(x, y, z);
    renderer.render(scene, camera);
  });
  renderer.setScissorTest(false);
}

window.VITRINE = { ME, S, camera, renderer, scene, get riders() { return riders; }, equip: (gear) => new Promise((ok) => setGear(gear, ok)), pose };      // outils de contrôle des modèles (tools/)
/** Le cycliste à ses couleurs, dt secondes plus tard. */
function pose(dt) {
  riders.set([ME], 'me');
  if (q.has('cel')) riders.cel = +q.get('cel');
  if (S.name) ME.name = S.name;
  ME.color = S.color; ME.body = S.body; ME.bikeColor = S.bikeColor || undefined;
  riders.update(dt, camera);
  // vélo seul : le corps (tous niveaux de détail) caché
  for (const M of riders.models.values()) for (const b of [M.fine, M.mid, M.coarse]) if (b) b.mesh.visible = S.rider;
}
let lastT = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!S.running || !warm) return;
  S.idle += dt;
  if (S.idle > 4) S.yaw += dt * 0.12;
  placeCamera();
  // instant choisi : la simulation avance d'un coup, puis se fige
  while (skip > 0) { riders.set([ME], 'me'); riders.update(1 / 60, camera); skip -= 1 / 60; if (skip <= 0) frozen = SHEET.length > 0; }
  pose(frozen ? 0 : dt);
  if (SHEET.length) sheet(); else renderer.render(scene, camera);
  if (S.announce) { S.announce = false; post({ type: 'status', state: 'ready' }); }
});
