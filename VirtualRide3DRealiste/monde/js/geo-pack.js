/* Virtual Ride 3D Réaliste — géométries en tableaux : réunir, ranger, transmettre à un autre fil ou garder dans le navigateur
   (js/figures.js, js/figure-store.js). Module sans DOM. */
import * as THREE from '../vendor/three/three.module.min.js';

/** Géométries à mêmes attributs réunies en une seule. */
export function joinGeometries(list) {
  const out = new THREE.BufferGeometry(), n = list.reduce((s, g) => s + g.attributes.position.count, 0);
  for (const name of Object.keys(list[0].attributes)) {
    const a = list[0].attributes[name], all = new a.array.constructor(n * a.itemSize);
    let at = 0;
    for (const g of list) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, a.itemSize, a.normalized));
  }
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(list.reduce((s, g) => s + g.index.count, 0));
  let at = 0, base = 0;
  for (const g of list) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx[at++] = I[i] + base; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/**
 * Attributs flottants rangés en entiers de 16 bits (8 pour les numéros d'os) quand leurs valeurs le permettent : la moitié de la mémoire à lire
 * par sommet, ce qui compte sur un téléphone. Les positions restent en flottants, les
 * couleurs aussi (à quatre composantes, three.js les croirait transparentes). Les valeurs lues par le shader sont les mêmes à 1/32 767 près.
 */
export function packGeometry(g) {
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === 'position' || name === 'color' || !(a.array instanceof Float32Array)) continue;
    let lo = Infinity, hi = -Infinity, whole = true;
    for (const v of a.array) { if (v < lo) lo = v; if (v > hi) hi = v; if (v !== Math.floor(v)) whole = false; }
    const byte = whole && lo >= 0 && hi <= 255, s = a.itemSize, w = byte || s > 2 ? 4 : 2;   // sommets alignés sur 4 octets
    if (!byte && (lo < -1 || hi > 1)) continue;
    const Type = byte ? Uint8Array : lo < 0 ? Int16Array : Uint16Array, k = byte ? 1 : lo < 0 ? 32767 : 65535, n = a.count, out = new Type(n * w);
    for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) out[i * w + j] = Math.round(a.array[i * s + j] * k);
    g.setAttribute(name, new THREE.BufferAttribute(out, w, !byte));
  }
  return g;
}

/** Géométrie → tableaux simples (postMessage, IndexedDB) ; les tampons à transférer s'ajoutent à `move`. */
export function toArrays(g, move) {
  const o = { a: {}, i: g.index ? g.index.array : null, s: null, b: null };
  for (const [name, a] of Object.entries(g.attributes)) { o.a[name] = [a.array, a.itemSize, a.normalized]; if (move) move.push(a.array.buffer); }
  if (o.i && move) move.push(o.i.buffer);
  if (g.boundingSphere) o.s = [...g.boundingSphere.center.toArray(), g.boundingSphere.radius];
  if (g.boundingBox) o.b = [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()];
  if (g.userData.height) o.h = g.userData.height;
  return o;
}

export function fromArrays(o) {
  const g = new THREE.BufferGeometry();
  for (const [name, [array, size, normalized]] of Object.entries(o.a)) g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
  if (o.i) g.setIndex(new THREE.BufferAttribute(o.i, 1));
  if (o.s) g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(o.s), o.s[3]);
  if (o.b) g.boundingBox = new THREE.Box3(new THREE.Vector3().fromArray(o.b), new THREE.Vector3().fromArray(o.b, 3));
  if (o.h) g.userData.height = o.h;
  return g;
}
