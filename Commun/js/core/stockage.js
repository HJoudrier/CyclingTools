/* author : Hugo Joudrier-Faure */
/* Wattlas — ce que le site garde sur cet appareil, mesuré pour l'onglet « Données » des réglages (jeu/reglages-vue.js) : le stockage local (localStorage), chaque
 * base IndexedDB, et la place que le navigateur accorde. Lecture seule : rien n'est écrit, et une base qui n'existe pas encore n'est pas créée. */
(function (PYR) {
  'use strict';

  /** Les bases du site : [nom, ce qu'elle garde]. Qui les remplit : core/kv.js, ui/map-tile.js, ui/pro-photo.js, et figure-store.js (la course en 3D). */
  const BASES = [['pyr-kv', trad('Projet, bibliothèque et sorties')], ['paceyourride-tiles', trad('Fonds de carte')], ['paceyourride-photos', trad('Photos des coureurs')], ['pyr.realiste.figures', trad('Figures 3D de la course')]];
  const PATIENCE = 4000;                                        // attente (ms) d'une base qu'un autre onglet garde occupée

  /** Poids approché d'une valeur, en octets. */
  function weight(v) {
    if (typeof v === 'string') return v.length;
    if (typeof v === 'number') return 8;
    if (!v || typeof v !== 'object') return 1;
    if (typeof v.byteLength === 'number') return v.byteLength;
    if (typeof Blob !== 'undefined' && v instanceof Blob) return v.size;
    let n = 0;
    if (Array.isArray(v)) for (const x of v) n += weight(x); else for (const k of Object.keys(v)) n += k.length + weight(v[k]);
    return n;
  }

  /** Une base : { count, bytes } ; à zéro si elle n'existe pas encore, null si elle ne se laisse pas lire. */
  function base(idb, name) {
    return new Promise((done) => {
      const out = { count: 0, bytes: 0 }, late = setTimeout(() => done(null), PATIENCE);
      let absent = false, d = null;
      const end = (v) => { clearTimeout(late); if (d) d.close(); done(v); };
      try {
        const r = idb.open(name);
        r.onupgradeneeded = () => { absent = true; r.transaction.abort(); };       // l'ouvrir la créerait vide, et sa vraie page n'y trouverait plus ses tables
        r.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); end(absent ? out : null); };
        r.onsuccess = () => {
          d = r.result;
          try {
            const names = Array.from(d.objectStoreNames);
            if (!names.length) { end(out); return; }
            const t = d.transaction(names, 'readonly');
            t.oncomplete = () => end(out); t.onerror = t.onabort = () => end(null);
            for (const s of names) t.objectStore(s).openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out.count++; out.bytes += String(c.key).length + weight(c.value); c.continue(); } };
          } catch (e) { end(null); }
        };
      } catch (e) { end(null); }
    });
  }

  /** Le stockage local : { count, bytes }, ou null s'il est refusé. */
  function local() {
    try {
      const s = localStorage, out = { count: s.length, bytes: 0 };
      for (let i = 0; i < s.length; i++) { const k = s.key(i); out.bytes += k.length + (s.getItem(k) || '').length; }
      return out;
    } catch (e) { return null; }
  }

  /** Tout : { local, bases ([{ name, say, count, bytes } ou read: false], null sans IndexedDB), usage, quota (octets, 0 si le navigateur ne le dit pas), kept (true : jamais effacé tout seul ; null : inconnu) }. */
  async function measure() {
    const m = globalThis.navigator && navigator.storage, idb = globalThis.indexedDB;
    const [est, kept, bases] = await Promise.all([
      m && m.estimate ? m.estimate().catch(() => null) : null, m && m.persisted ? m.persisted().catch(() => null) : null,
      idb ? Promise.all(BASES.map(async ([name, say]) => { const b = await base(idb, name); return Object.assign({ name, say, read: !!b }, b); })) : null]);
    return { local: local(), bases, usage: (est && est.usage) || 0, quota: (est && est.quota) || 0, kept };
  }

  /** « 12 Ko », « 3,4 Mo ». */
  function size(n) {
    const [d, u] = n >= 1e9 ? [1e9, trad('Go')] : n >= 1e6 ? [1e6, trad('Mo')] : n >= 1e3 ? [1e3, trad('Ko')] : [1, n > 1 ? trad('octets') : trad('octet')], v = n / d;
    return v.toLocaleString(trad.locale, { maximumFractionDigits: d > 1e3 && v < 100 ? 1 : 0 }) + '\u00a0' + u;
  }

  PYR.stockage = { measure, size, weight, BASES };
})(globalThis.PYR = globalThis.PYR || {});
