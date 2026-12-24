/* author : Hugo Joudrier-Faure */
/* Wattlas — le journal des séances faites (sur cet appareil) : ce que la course enregistre à la fin d'une séance, et ce que le plan coche. */
(function (PYR) {
  'use strict';

  const KEY = 'paceyourride.journal.v1', MAX = 500;
  const r1 = (x) => Math.round((Number(x) || 0) * 10) / 10;
  function list() { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a.filter((x) => x && Number(x.t) > 0) : []; } catch (e) { return []; } }
  const day = (t) => { const d = new Date(t), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  function add(x, now) {
    const t = now || Date.now(), it = Object.assign({}, x, { t, day: day(t), tss: r1(x.tss), np: Math.round(x.np || 0), score: Math.round((x.score || 0) * 100) / 100 });
    try { localStorage.setItem(KEY, JSON.stringify([it].concat(list()).slice(0, MAX))); } catch (e) { /* stockage indisponible */ }
    return it;
  }
  function remove(t) { try { localStorage.setItem(KEY, JSON.stringify(list().filter((x) => x.t !== t))); } catch (e) { /* stockage indisponible */ } }
  /** Une séance du plan est faite si elle a été roulée depuis le plan, à 80 % au moins de sa durée. */
  const doneOf = (planKey) => list().find((x) => x.plan === planKey && x.s >= 0.8 * x.total) || null;

  PYR.journal = { KEY, list, add, remove, doneOf, day };
})(globalThis.PYR = globalThis.PYR || {});
