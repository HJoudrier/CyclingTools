"""Outils partagés par telecharger.py et fabriquer.py : le tracé d'une étape et le plan local."""
import json
import math
import os

import numpy as np

ICI = os.path.dirname(os.path.abspath(__file__))
DONNEES = os.path.join(ICI, '..', '..', '..', 'Commun', 'donnees')
RAYON = 6371000.0          # le même que Commun/js/monde/route.js
DEG = math.pi / 180


def trace(cle):
    """Tracé codé d'une étape World Tour (Commun/js/jeu/world-tour.js, decode) : [(lat, lon, altitude)…]."""
    s = open(os.path.join(DONNEES, 'world-tour', cle + '.js'), encoding='utf-8').read()
    t = json.loads(s[s.index('] = {') + 4:].rstrip().rstrip(';'))['pts']
    out, a, i = [], [0, 0, 0], 0
    while i < len(t):
        for c in range(3):
            v, m = 0, 1
            while True:
                b = ord(t[i]) - 63
                i += 1
                v += (b & 31) * m
                m *= 32
                if b < 32:
                    break
            a[c] += -(v + 1) // 2 if v % 2 else v // 2
        out.append((a[0] / 1e5, a[1] / 1e5, a[2] / 10))
    return np.array(out)


class Plan:
    """Plan local en mètres : x vers l'est, z vers le sud, comme B3D.Route."""

    def __init__(self, pts):
        self.lat0, self.lon0 = float(pts[:, 0].mean()), float(pts[:, 1].mean())
        self.kz = RAYON * DEG
        self.kx = self.kz * math.cos(self.lat0 * DEG)

    def geo(self, a):
        """[[lon, lat]…] → [[x, z]…]"""
        return np.column_stack([(a[:, 0] - self.lon0) * self.kx, -(a[:, 1] - self.lat0) * self.kz])


def pas_constant(xy, pas):
    """Polyligne rééchantillonnée ; rend les points et l'abscisse de chacun."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
    n = max(2, int(round(d[-1] / pas)) + 1)
    s = np.linspace(0, d[-1], n)
    return np.column_stack([np.interp(s, d, xy[:, 0]), np.interp(s, d, xy[:, 1])]), s


def code(vals):
    """Entiers signés → texte (différences à faire avant), même code que les tracés."""
    out = []
    for v in vals:
        v = int(v)
        v = -2 * v - 1 if v < 0 else 2 * v
        while v >= 32:
            out.append(chr(63 + 32 + (v & 31)))
            v >>= 5
        out.append(chr(63 + v))
    return ''.join(out)
