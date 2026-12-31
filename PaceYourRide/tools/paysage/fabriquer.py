#!/usr/bin/env python3
"""Paysage réel d'une étape, d'après les fichiers de telecharger.py : écrit Commun/donnees/paysages/<étape>.json (format : README.md).
   python3 fabriquer.py DOSSIER pr-2026          (pyarrow, shapely, numpy, Pillow ; ≈ 1 min)"""
import io
import json
import math
import os
import re
import sys
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image

from commun import DONNEES, Plan, code, pas_constant, trace

PAS = 5.0                    # m : échantillons du tracé
SORTE = {'maison': 0, 'annexe': 1, 'grange': 2, 'hangar': 3, 'immeuble': 4, 'eglise': 5, 'mairie': 6}
SOL = {'pre': 1, 'foret': 2, 'champ': 3, 'habitat': 4, 'gravier': 5, 'verger': 6, 'friche': 7, 'marais': 8, 'pelouse': 9}
# enseignes : le rang est celui de SHOPS (VirtualRide3DRealiste/monde/js/village-plan.js)
BOUTIQUES = [('bakery', 0), ('patisserie', 0), ('bar', 1), ('pub', 1), ('cafe', 1), ('coffee', 1), ('grocery', 2), ('convenience', 2), ('supermarket', 2),
             ('tobacco', 3), ('newspaper', 3), ('pharmacy', 4), ('restaurant', 5), ('pizza', 5), ('butcher', 6), ('bike', 7), ('bicycle', 7)]


def gauss(a, s):
    r = int(3 * s)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    return np.column_stack([np.convolve(np.pad(c, r, 'edge'), k, 'valid') for c in np.atleast_2d(a.T)]).squeeze()


class Atelier:
    def __init__(self, dossier, cle):
        self.d, self.cle = dossier, cle
        t = trace(cle)
        self.plan = Plan(t)
        q, _ = pas_constant(self.plan.geo(t[:, [1, 0]]), PAS)
        q, self.s = pas_constant(gauss(q, 2.2), PAS)
        self.q, self.n = q, len(q)
        g = np.gradient(q, axis=0)
        self.tan = g / np.maximum(1e-9, np.hypot(*g.T))[:, None]
        self.arbre = shapely.STRtree(shapely.points(q))
        self.ligne = shapely.linestrings(q)
        self.troncons = shapely.STRtree([shapely.linestrings(q[i:i + 41]) for i in range(0, len(q) - 1, 40)])
        self.bande = lambda m: shapely.simplify(shapely.buffer(shapely.simplify(self.ligne, 5), m), 5)

    def lire(self, nom, marge):
        """Objets à moins de marge m du tracé, en mètres, recalés s'il y a lieu."""
        T = pq.read_table(os.path.join(self.d, nom + '.parquet'))
        g = shapely.transform(shapely.from_wkb(T['geometry'].to_numpy(zero_copy_only=False)), self.plan.geo)
        ok = np.zeros(len(g), bool)
        ok[self.troncons.query(g, predicate='dwithin', distance=marge)[0]] = True
        L = T.drop_columns(['geometry']).filter(ok).to_pylist()
        g = g[ok]
        if hasattr(self, 'ecart'):
            g = shapely.transform(g, self.recaler)
        return L, g

    # ---------------------------------------------------------------- recalage

    def caler(self):
        """Le tracé passe à quelques mètres de la vraie rue : écart mesuré tous les 5 m, puis tout le paysage est glissé d'autant."""
        L, g = self.lire('segment', 60)
        vues = [k for k, r in enumerate(L) if r['subtype'] == 'road' and r['class'] not in ('footway', 'steps', 'cycleway', 'motorway', 'pedestrian', 'bridleway')]
        A, B = [], []
        for k in vues:
            c = shapely.get_coordinates(g[k])
            A.append(c[:-1])
            B.append(c[1:])
        A, B = np.vstack(A), np.vstack(B)
        arbre = shapely.STRtree(shapely.linestrings(np.stack([A, B], 1)))
        ip, js = arbre.query(shapely.points(self.q), predicate='dwithin', distance=22)
        d = B[js] - A[js]
        l2 = np.maximum(1e-6, (d ** 2).sum(1))
        u = np.clip(((self.q[ip] - A[js]) * d).sum(1) / l2, 0, 1)
        v = A[js] + d * u[:, None] - self.q[ip]
        t = self.tan[ip]
        droit = np.abs((d * t).sum(1)) / np.sqrt(l2) > 0.88
        lat = v[:, 0] * -t[:, 1] + v[:, 1] * t[:, 0]
        cote = np.full(self.n, np.nan)
        for i, x in zip(ip[droit], lat[droit]):
            if not abs(x) >= abs(cote[i]):
                cote[i] = x
        bon = ~np.isnan(cote)
        c = np.interp(np.arange(self.n), np.flatnonzero(bon), cote[bon])
        W = 12
        c = np.median(np.lib.stride_tricks.sliding_window_view(np.pad(c, W, 'edge'), 2 * W + 1), 1)
        c = gauss(c[:, None], 6)
        self.ecart = -np.column_stack([-self.tan[:, 1], self.tan[:, 0]]) * c[:, None]
        reste = np.abs(cote[bon] - c[bon])
        print(f'recalage : rue trouvée sur {bon.mean():.0%} du tracé, écart médian {np.median(np.abs(cote[bon])):.1f} m (95 % : {np.percentile(np.abs(cote[bon]), 95):.1f} m), après : {np.median(reste):.1f} m ({np.percentile(reste, 95):.1f} m)')

    def recaler(self, a):
        i = self.arbre.nearest(shapely.points(a))
        d = np.hypot(*(a - self.q[i]).T)
        return a + self.ecart[i] * np.clip((700 - d) / 500, 0, 1)[:, None]

    # ---------------------------------------------------------------- bâtiments

    def visibles(self, g, dist):
        """Ce qu'un coureur voit : profil d'horizon tous les 25 m du parcours, par demi-degré ; 25 m de grâce derrière le premier rang."""
        N, c, vu = 720, shapely.get_coordinates(shapely.centroid(g)), dist < 40
        P, own = shapely.get_coordinates(g, return_index=True)
        arbre = shapely.STRtree(shapely.points(c))
        obs = self.q[::5]
        io, ib = arbre.query(shapely.points(obs), predicate='dwithin', distance=420)
        deb = np.searchsorted(own, np.arange(len(g) + 1))
        for k, b in enumerate(np.split(ib, np.searchsorted(io, np.arange(1, len(obs))))):
            if not len(b):
                continue
            nb = deb[b + 1] - deb[b]
            ix = np.repeat(deb[b] - np.r_[0, np.cumsum(nb)[:-1]], nb) + np.arange(nb.sum())
            v, w = P[ix] - obs[k], c[b] - obs[k]
            r = np.hypot(*v.T)
            a0 = np.arctan2(w[:, 1], w[:, 0])
            da = np.arctan2(v[:, 1], v[:, 0]) - np.repeat(a0, nb)
            da = (da + math.pi) % (2 * math.pi) - math.pi
            cut = np.r_[0, np.cumsum(nb)[:-1]]
            lo, hi, z = np.minimum.reduceat(da, cut) + a0, np.maximum.reduceat(da, cut) + a0, np.minimum.reduceat(r, cut)
            i0 = np.round(lo * N / (2 * math.pi)).astype(int)
            m = np.clip(np.round(hi * N / (2 * math.pi)).astype(int) - i0 + 1, 1, N)
            bins = (np.repeat(i0 - np.r_[0, np.cumsum(m)[:-1]], m) + np.arange(m.sum())) % N
            H = np.full(N, 1e9)
            zz = np.repeat(z, m)
            np.minimum.at(H, bins, zz)
            vu[b[np.repeat(np.arange(len(b)), m)[zz <= H[bins] + 25]]] = True
        return vu

    @staticmethod
    def rectangles(p):
        """Découpe d'une emprise en rectangles de même orientation : [(cx, cz, angle, w, d)…], ou None si elle ne s'y prête pas."""
        c = shapely.get_coordinates(shapely.get_exterior_ring(p))
        e = np.diff(c, axis=0)
        l = np.hypot(*e.T)
        a4 = np.arctan2(e[:, 1], e[:, 0]) * 4
        a = math.atan2((l ** 2 * np.sin(a4)).sum(), (l ** 2 * np.cos(a4)).sum()) / 4
        R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
        q = c @ R
        x0, z0, x1, z1 = q[:, 0].min(), q[:, 1].min(), q[:, 0].max(), q[:, 1].max()
        aire = shapely.area(p)
        if aire / max(1e-6, (x1 - x0) * (z1 - z0)) > 0.86:
            k = math.sqrt(aire / ((x1 - x0) * (z1 - z0)))
            m = R @ [(x0 + x1) / 2, (z0 + z1) / 2]
            return [(m[0], m[1], a, (x1 - x0) * k, (z1 - z0) * k)]

        def bornes(v):
            v, out = np.sort(v), []
            for x in v:
                if out and x - out[-1][-1] < 0.9:
                    out[-1].append(x)
                else:
                    out.append([x])
            return np.array([np.mean(o) for o in out])
        X, Z = bornes(q[:, 0]), bornes(q[:, 1])
        if len(X) * len(Z) > 900 or len(X) < 2 or len(Z) < 2:
            return None
        cx, cz = np.meshgrid((X[1:] + X[:-1]) / 2, (Z[1:] + Z[:-1]) / 2, indexing='ij')
        t = shapely.make_valid(shapely.polygons(q))
        ins = shapely.contains_xy(t, cx.ravel(), cz.ravel()).reshape(cx.shape)
        out, reste = [], ins.copy()
        while reste.any() and len(out) < 6:
            best = None
            for i in range(len(X) - 1):
                for j in range(len(Z) - 1):
                    if not reste[i, j]:
                        continue
                    jm = len(Z) - 1
                    for i2 in range(i, len(X) - 1):
                        jj = j
                        while jj < jm and reste[i2, jj]:
                            jj += 1
                        jm = jj
                        if jm == j:
                            break
                        s = (X[i2 + 1] - X[i]) * (Z[jm] - Z[j])
                        if best is None or s > best[0]:
                            best = (s, i, i2 + 1, j, jm)
            s, i, i2, j, jm = best
            if s < max(6, 0.04 * aire):
                break
            reste[i:i2, j:jm] = False
            out.append((X[i], Z[j], X[i2], Z[jm]))
        if not out:
            return None
        u = shapely.union_all(shapely.box(*np.array(out).T))
        if shapely.area(shapely.intersection(u, t)) / shapely.area(shapely.union(u, t)) < 0.84:
            return None
        return [(*(R @ [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2]), a, o[2] - o[0], o[3] - o[1]) for o in out]

    def batiments(self, sols):
        L, g = self.lire('building', 420)
        g = np.array([max(x.geoms, key=lambda y: y.area) if x.geom_type == 'MultiPolygon' else x for x in g], dtype=object)
        aire = shapely.area(g)
        dist = shapely.distance(g, shapely.points(self.q[self.arbre.nearest(shapely.centroid(g))]))
        garde = self.visibles(g, dist) & (aire > np.where(dist < 60, 9, 18))
        print(f'bâtiments : {len(g)} à moins de 420 m, {garde.sum()} visibles de la route')
        L, g, aire, dist = [L[i] for i in np.flatnonzero(garde)], g[garde], aire[garde], dist[garde]
        c = shapely.get_coordinates(shapely.centroid(g))
        # zone (habitat, ferme, industrie) et densité du bâti, pour ce que la source ne dit pas
        zone = np.zeros(len(g), int)
        for num, liste in ((1, sols['ferme']), (2, sols['industrie'])):
            if len(liste):
                ib, _ = shapely.STRtree(liste).query(shapely.points(c), predicate='intersects')
                zone[ib] = num
        arbre = shapely.STRtree(g)
        ia, ib = arbre.query(g, predicate='dwithin', distance=0.6)
        voisins = [[] for _ in g]
        for a, b in zip(ia, ib):
            if a != b and aire[b] > 25:
                voisins[a].append(b)
        ia, ib = arbre.query(shapely.points(c), predicate='dwithin', distance=70)
        dense = np.bincount(ia, weights=np.minimum(aire[ib], 600), minlength=len(g)) / (math.pi * 70 ** 2)
        # rue la plus proche : la façade la regarde
        S, sg = self.lire('segment', 480)
        rues = [x for r, x in zip(S, sg) if r['subtype'] == 'road' and r['class'] not in ('footway', 'steps', 'path', 'track', 'cycleway', 'motorway')]
        rues.append(shapely.simplify(self.ligne, 0.5))
        P, sr = shapely.get_coordinates(np.array(rues, dtype=object), return_index=True)
        suite = np.flatnonzero(np.diff(sr) == 0)
        E = shapely.linestrings(np.stack([P[suite], P[suite + 1]], 1))
        te = shapely.STRtree(E)
        # commerces : le lieu tombe dans le bâtiment, ou à moins de 8 m
        M, mg = self.lire('place', 60)
        enseigne = {}
        im, ib = arbre.query(mg, predicate='dwithin', distance=8)
        dm = shapely.distance(mg[im], g[ib])
        for k in np.argsort(dm):
            cat = f"{M[im[k]]['basic_category']} {(M[im[k]]['taxonomy'] or {}).get('primary')}"
            n = next((v for m, v in BOUTIQUES if m in cat), None)
            if n is not None and dist[ib[k]] < 22 and ib[k] not in enseigne:
                enseigne[ib[k]] = n
        rects, blocs, bilan = [], [], Counter()
        for k in range(len(g)):
            r, nom = L[k], ((L[k].get('names') or {}).get('primary') or '')
            cl, st, h = r['class'] or '', r['subtype'] or '', r['height'] or 0
            hz = (int(abs(c[k, 0] * 73.1 + c[k, 1] * 31.7)) % 1000) / 1000        # hasard stable
            if cl in ('church', 'cathedral', 'chapel') or re.match(r'(Église|Cathédrale|Basilique|Collégiale)\b', nom):
                sorte = 'eglise' if aire[k] > 120 else 'annexe'
            elif re.match(r'(Mairie|Hôtel de [Vv]ille)\b', nom):
                sorte = 'mairie'
            elif cl in ('apartments', 'dormitory'):
                sorte = 'immeuble'
            elif cl in ('barn', 'farm_auxiliary', 'stable', 'cowshed') or st == 'agricultural' or zone[k] == 1 and aire[k] > 140:
                sorte = 'grange' if aire[k] < 420 else 'hangar'
            elif st in ('industrial', 'commercial') or cl in ('retail', 'warehouse', 'hangar', 'supermarket') or zone[k] == 2 and aire[k] > 130 or aire[k] > 750:
                sorte = 'hangar' if not (aire[k] > 750 and dense[k] > 0.3 and zone[k] != 2) else 'immeuble'
            elif cl in ('garage', 'garages', 'shed', 'service', 'roof', 'carport') or aire[k] < 34:
                sorte = 'annexe'
            else:
                sorte = 'immeuble' if h > 12 else 'maison'
            serre = len(voisins[k]) >= 1
            # niveaux : la hauteur connue, sinon la densité (rue de ville, coron, pavillon)
            if h > 2:
                niv = max(1, round((h - 0.6) / 2.75))
            elif sorte == 'immeuble':
                niv = 3 + int(hz * 3)
            elif sorte == 'mairie':
                niv = 2
            else:
                niv = 3 if dense[k] > 0.42 and serre and hz < 0.35 else 2 if serre and (dense[k] > 0.2 or hz < 0.45) or hz < 0.28 else 1
            niv = min(niv, 7)
            haut = h if h > 2 else {'annexe': 2.5, 'grange': 5.2, 'hangar': 5.5 + 3 * hz}.get(sorte, 0)
            R = self.rectangles(g[k])
            if R is None or sorte == 'eglise' and len(R) > 1:
                if sorte in ('eglise', 'annexe') or aire[k] < 90:
                    m = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g[k]))
                    u, v = m[1] - m[0], m[2] - m[1]
                    lu, lv = np.hypot(*u), np.hypot(*v)
                    f = math.sqrt(aire[k] / max(1, lu * lv)) if sorte != 'eglise' else 0.9
                    R = [(*m[:4].mean(0), math.atan2(u[1], u[0]), lu * f, lv * f)]
                else:
                    p = shapely.get_coordinates(shapely.get_exterior_ring(shapely.orient_polygons(shapely.simplify(g[k], 0.5))))[:-1]
                    blocs.append((self.arbre.nearest(shapely.points(c[k])), p, SORTE[sorte], niv, haut))
                    bilan['bloc'] += 1
                    continue
            R.sort(key=lambda q: -q[3] * q[4])
            for j, (x, z, a, w, d) in enumerate(R):
                if min(w, d) < 1.8:
                    continue
                # quatre façades possibles : celle qui regarde la rue la plus proche
                best, e = None, E[te.nearest(shapely.points(x, z))] if j == 0 else e
                for t in range(4):
                    an = a + t * math.pi / 2
                    nx, nz, dd = math.cos(an), math.sin(an), (w if t % 2 == 0 else d) / 2
                    ds = shapely.distance(e, shapely.points(x + nx * dd, z + nz * dd))
                    if best is None or ds < best[0]:
                        best = (ds, an, (d, w) if t % 2 == 0 else (w, d))
                _, an, (la, pr) = best
                if sorte == 'eglise' and la > pr:           # la nef suit le grand axe
                    an, la, pr = an + math.pi / 2, pr, la
                # mitoyens : un voisin touche-t-il le mur de gauche ou de droite ?
                nx, nz, mit = math.cos(an), math.sin(an), 0
                if voisins[k] or len(R) > 1:
                    for bit, s in ((1, -1), (2, 1)):
                        q = shapely.points(x + nz * s * (la / 2 + 0.7), z - nx * s * (la / 2 + 0.7))
                        if any(shapely.intersects(g[v], q) for v in voisins[k]) or len(R) > 1 and shapely.intersects(g[k], q):
                            mit |= bit
                n = max(1, niv - (1 if j and niv > 1 and hz < 0.5 else 0))
                rects.append((self.arbre.nearest(shapely.points(x, z)), x, z, an, la, pr, SORTE[sorte], n, mit, haut, enseigne.get(k, -1) if j == 0 and sorte == 'maison' else -1))
                bilan[sorte] += 1
        print('formes :', dict(bilan), f'; {len(enseigne)} commerces')
        rects.sort(key=lambda r: r[0])
        blocs.sort(key=lambda r: r[0])
        v, px, pz = [], 0, 0
        for _, x, z, an, la, pr, so, n, mit, haut, en in rects:
            X, Z = round(x * 10), round(z * 10)
            v += [X - px, Z - pz, round((an / (2 * math.pi) % 1) * 1024) % 1024, round(la * 10), round(pr * 10), so + 8 * (n + 8 * mit), round(haut * 2), en + 1]
            px, pz = X, Z
        w, px, pz = [], 0, 0
        for _, p, so, n, haut in blocs:
            w += [len(p), so + 8 * n, round(haut * 2)]
            for x, z in np.round(p * 10).astype(int):
                w += [x - px, z - pz]
                px, pz = x, z
        return {'nb': [len(rects), len(blocs)], 'rects': code(v), 'blocs': code(w)}, rects

    # ---------------------------------------------------------------- sols, eaux, rues, arbres

    def sols(self):
        U, ug = self.lire('land_use', 900)
        N, ng = self.lire('land', 900)
        nature = {'meadow': 'pre', 'farmland': 'champ', 'grass': 'pelouse', 'residential': 'habitat', 'pitch': 'pelouse', 'farmyard': 'gravier', 'school': 'habitat', 'industrial': 'gravier',
                  'park': 'pelouse', 'cemetery': 'pelouse', 'retail': 'gravier', 'playground': 'pelouse', 'allotments': 'habitat', 'garden': 'pelouse', 'village_green': 'pelouse', 'commercial': 'gravier',
                  'orchard': 'verger', 'recreation_ground': 'pelouse', 'brownfield': 'friche', 'railway': 'gravier', 'plaza': 'gravier', 'pedestrian': 'gravier', 'construction': 'gravier',
                  'wood': 'foret', 'forest': 'foret', 'grassland': 'pre', 'scrub': 'friche', 'heath': 'friche', 'wetland': 'marais', 'shrub': 'friche'}
        bande, L, special = self.bande(850), [], {'ferme': [], 'industrie': []}
        shapely.prepare(bande)
        for r, x in list(zip(U, ug)) + list(zip(N, ng)):
            if 'Polygon' not in x.geom_type:
                continue
            if r['class'] == 'farmyard':
                special['ferme'].append(x)
            if r['class'] in ('industrial', 'retail', 'commercial', 'works'):
                special['industrie'].append(x)
            k = nature.get(r['class'])
            if not k:
                continue
            if not shapely.contains_properly(bande, x):
                x = shapely.intersection(shapely.make_valid(x), bande)
            for y in shapely.get_parts(shapely.simplify(x, 1.5)):
                if y.geom_type == 'Polygon' and y.area > 150:
                    L.append((y.area, SOL[k], y))
        L.sort(key=lambda q: q[0])
        v, px, pz = [], 0, 0
        for _, k, y in L:                              # du plus petit au plus grand : le premier qui contient le point l'emporte
            tours = [shapely.get_coordinates(t)[:-1] for t in shapely.get_rings(y)]
            v += [k, len(tours)]
            for t in tours:
                v.append(len(t))
                for x, z in np.round(t * 2).astype(int):
                    v += [x - px, z - pz]
                    px, pz = x, z
        print(f'sols : {len(L)} parcelles')
        self.nature = (N, ng)
        return {'nb': len(L), 'pts': code(v)}, {k: np.array(x, dtype=object) for k, x in special.items()}

    def lignes(self, liste, pas):
        """[(valeur, [[x, z]…])…] → texte ; valeur : largeur en décimètres."""
        v, px, pz = [], 0, 0
        for val, c in liste:
            v += [val, len(c)]
            for x, z in np.round(c / pas).astype(int):
                v += [x - px, z - pz]
                px, pz = x, z
        return {'nb': len(liste), 'pas': pas, 'pts': code(v)}

    def rues(self):
        L, g = self.lire('segment', 300)
        large = {'motorway': 110, 'trunk': 90, 'primary': 70, 'secondary': 65, 'tertiary': 60, 'residential': 52, 'unclassified': 48, 'living_street': 45, 'unknown': 40, 'service': 36, 'track': 28}
        bande, out = self.bande(300), []
        for r, x in zip(L, g):
            if r['subtype'] != 'road' or r['class'] not in large:
                continue
            for y in shapely.get_parts(shapely.intersection(shapely.simplify(x, 0.6), bande)):
                if y.geom_type != 'LineString' or y.length < 12:
                    continue
                c, _ = pas_constant(shapely.get_coordinates(y), 10)
                i = self.arbre.nearest(shapely.points(c))
                if np.mean(np.hypot(*(c - self.q[i]).T) < 5) > 0.75:          # la route de la course elle-même
                    continue
                out.append((large[r['class']] + (1 if r['class'] == 'track' else 0), shapely.get_coordinates(y)))
        print(f'rues voisines : {len(out)}')
        return self.lignes(out, 0.5)

    def eaux(self):
        L, g = self.lire('water', 700)
        plans = [(r, x) for r, x in zip(L, g) if 'Polygon' in x.geom_type]
        surfaces = np.array([shapely.make_valid(x) for _, x in plans], dtype=object)
        arbre, bande, rivieres, lacs = shapely.STRtree(surfaces), self.bande(550), [], []
        fil = [(r, x) for r, x in zip(L, g) if 'Line' in x.geom_type and r['class'] in ('river', 'canal')]
        joints = {}
        for r, x in fil:
            joints.setdefault(((r['names'] or {}).get('primary') or r['id'], r['class']), []).append(x)
        pris = set()
        for (nom, cl), xs in joints.items():
            u = shapely.intersection(shapely.line_merge(shapely.union_all(xs)), bande)
            for y in shapely.get_parts(u):
                if y.geom_type != 'LineString' or y.length < 150:
                    continue
                m = shapely.line_interpolate_point(y, np.linspace(0.1, 0.9, 9), normalized=True)
                ds = arbre.query(m, predicate='intersects')
                pris.update(ds[1].tolist())
                lg = [2 * shapely.distance(m[a], shapely.boundary(surfaces[b])) for a, b in zip(*ds)]
                l = float(np.median(lg)) if len(lg) >= 4 else (18 if cl == 'canal' else 7)
                c, _ = pas_constant(shapely.get_coordinates(y), 20)
                rivieres.append((round(np.clip(l, 4, 60) * 10), c))
        for k, (r, x) in enumerate(plans):
            a = shapely.area(x)
            if k in pris or a < 500 or r['class'] in ('river', 'canal', 'stream', 'swimming_pool', 'wastewater'):
                continue
            c, ray = shapely.get_coordinates(shapely.centroid(x))[0], math.sqrt(a / math.pi)
            gene = 4 * math.pi * a / max(1, shapely.length(x)) ** 2           # très allongé : ce n'est pas un étang rond
            if gene > 0.35 and np.hypot(*(c - self.q[self.arbre.nearest(shapely.points(c))])) > ray * 1.7 + 14:
                lacs.append([round(float(c[0])), round(float(c[1])), round(ray)])
        print(f'eaux : {len(rivieres)} cours d’eau, {len(lacs)} étangs')
        return self.lignes(rivieres, 0.5), lacs

    def arbres(self):
        N, ng = self.nature
        out = []
        for r, x in zip(N, ng):
            if r['class'] == 'tree' and x.geom_type == 'Point':
                out.append(shapely.get_coordinates(x)[0])
            elif r['class'] == 'tree_row' and 'Line' in x.geom_type:
                for y in shapely.get_parts(x):
                    out += list(pas_constant(shapely.get_coordinates(y), 9)[0])
        p = np.array(out)
        i = self.arbre.nearest(shapely.points(p))
        ok = np.hypot(*(p - self.q[i]).T) < 700
        p = np.round(p[ok][np.argsort(i[ok], kind='stable')] * 2).astype(int)
        print(f'arbres isolés et alignements : {len(p)}')
        return {'nb': len(p), 'pts': code(np.diff(p, axis=0, prepend=0).ravel())}

    # ---------------------------------------------------------------- relief

    def relief(self):
        """Altitudes du relief public (Terrain Tiles, zoom 12) aux nœuds de carrés de 640 m, tous les 80 m, à moins de 1 100 m du tracé."""
        Z, C, PASR = 12, 640, 80
        p, cache = self.plan, {}
        carres = sorted({(int(a), int(b)) for d in np.array(np.meshgrid([-1100, 0, 1100], [-1100, 0, 1100])).reshape(2, -1).T for a, b in np.floor((self.q[::20] + d) / C)})
        gx = (np.arange(8) * PASR)
        X = np.array([[a * C + x, b * C + z] for a, b in carres for z in gx for x in gx], float)
        lon, lat = X[:, 0] / p.kx + p.lon0, p.lat0 - X[:, 1] / p.kz
        n = 256 * 2 ** Z
        u, v = (lon + 180) / 360 * n - 0.5, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - 0.5
        coin = {(int(a) >> 8, int(b) >> 8) for i in (0, 1) for j in (0, 1) for a, b in zip(np.floor(u).astype(int) + i, np.floor(v).astype(int) + j)}

        def tuile(t):
            with urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{t[0]}/{t[1]}.png', timeout=40) as f:
                a = np.asarray(Image.open(io.BytesIO(f.read())).convert('RGB')).astype(float)
            return t, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        with ThreadPoolExecutor(8) as ex:
            cache = dict(ex.map(tuile, coin))
        h = np.zeros(len(X))
        iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
        fu, fv = u - iu, v - iv
        for i, j, w in ((0, 0, (1 - fu) * (1 - fv)), (1, 0, fu * (1 - fv)), (0, 1, (1 - fu) * fv), (1, 1, fu * fv)):
            h += w * np.array([cache[(a >> 8, b >> 8)][b & 255, a & 255] for a, b in zip(iu + i, iv + j)])
        q = np.round(h * 2).astype(int)
        print(f'relief : {len(carres)} carrés, de {h.min():.0f} à {h.max():.0f} m')
        return {'cote': C, 'pas': PASR, 'nb': len(carres), 'cases': code(np.diff(np.array(carres), axis=0, prepend=0).ravel()), 'alt': code(np.diff(q, prepend=0))}

    # ---------------------------------------------------------------- lieux traversés

    def lieux(self, rects):
        """Traversées : là où la route est bordée de maisons ; elles portent le nom du hameau tout proche, sinon de la commune."""
        L, g = self.lire('division', 400)
        hameaux = [(r['names']['primary'], shapely.get_coordinates(x)[0]) for r, x in zip(L, g) if r['class'] in ('hamlet', 'village') and x.geom_type == 'Point' and r['names']]
        L, g = self.lire('division_area', 0.1)
        communes = sorted((shapely.area(x), r['names']['primary'], x) for r, x in zip(L, g) if r['subtype'] in ('locality', 'localadmin') and r['names'])

        def nom_de(i):
            for n, p in hameaux:
                if np.hypot(*(p - self.q[i])) < 300:
                    return n
            m = shapely.points(self.q[i])
            return next((n for _, n, x in communes if shapely.intersects(x, m)), 'Village')
        pres = np.array([r[0] for r in rects if np.hypot(*(np.array(r[1:3]) - self.q[r[0]])) < 32 and r[4] * r[5] > 40])
        w = int(75 / PAS)
        nb = np.convolve(np.bincount(pres, minlength=self.n), np.ones(2 * w + 1), 'same')
        dedans = nb >= 5
        out, a = [], -1
        for i in range(self.n + 1):
            if i < self.n and dedans[i]:
                a = i if a < 0 else a
            elif a >= 0:
                if out and (a - out[-1][1]) * PAS < 260:
                    out[-1][1] = i - 1
                elif (i - a) * PAS >= 130:
                    out.append([a, i - 1])
                a = -1
        res = []
        for a, b in out:
            # une longue traversée peut réunir plusieurs communes : le nom change en route
            deb, nom0 = a, None
            for i in range(a, b + 1, 20):
                nom = nom_de(i)
                if nom0 is None:
                    nom0 = nom
                elif nom != nom0 and (i - deb) * PAS > 400 and (b - i) * PAS > 400:
                    res.append([nom0, deb, i - 8])
                    deb, nom0 = i + 8, nom
            res.append([nom0, deb, b])
        print(f'traversées : {len(res)} —', ', '.join(r[0] for r in res[:200]))
        return [[n] + [int(round(v)) for v in (*self.q[a], *self.q[(a + b) // 2], *self.q[b])] for n, a, b in res]

    # ---------------------------------------------------------------- vélodrome d'arrivée

    def piste(self):
        """Piste en plein air où le parcours finit : corde lissée dans le sens de la course (on tourne à gauche), largeur, rue d'accès, tribune.
        None s'il n'y en a pas. Le relevé des virages (31°, Rouleur) est publié, celui des lignes droites estimé ; la ligne est au bout de la tribune."""
        fin = shapely.points(*self.q[-1])
        glisse = lambda g, d: shapely.transform(g, lambda a: a + d)
        lire = lambda nom: (lambda T: (T.drop_columns(['geometry']).to_pylist(), shapely.transform(shapely.from_wkb(T['geometry'].to_numpy(zero_copy_only=False)), self.plan.geo)))(pq.read_table(os.path.join(self.d, nom + '.parquet')))
        L, g = lire('land_use')
        k = [i for i, r in enumerate(L) if r['class'] == 'track' and 'lodrome' in ((r.get('names') or {}).get('primary') or '')
             and g[i].geom_type == 'Polygon' and len(g[i].interiors) == 1 and shapely.distance(g[i], fin) < 15]
        if not k:
            return None
        anneau = g[k[0]]
        # rue qui bute sur le bord haut de la piste, au plus près du tracé qui entre
        R, h = lire('segment')
        dehors = shapely.Polygon(anneau.exterior)
        best = None
        for r, x in zip(R, h):
            if r['class'] not in ('service', 'residential', 'unclassified') or not x.dwithin(dehors, 0.5):
                continue
            c = shapely.get_coordinates(x)
            c = c if shapely.distance(shapely.points(c[-1]), dehors) < shapely.distance(shapely.points(c[0]), dehors) else c[::-1]
            d = np.hypot(*(self.q[-260:-60] - c[-1]).T).min()
            if best is None or d < best[0]:
                best = (d, c)
        acces = best[1]
        d = (self.recaler(acces[-2:]) - acces[-2:]).mean(0)          # un seul glissement : la piste garde sa forme
        c = shapely.get_coordinates(anneau.interiors[0])
        if (c[:-1, 0] * c[1:, 1] - c[1:, 0] * c[:-1, 1]).sum() > 0:
            c = c[::-1]
        c, s = pas_constant(c, 1)
        n, k = len(c) - 1, np.exp(-0.5 * (np.arange(-20, 21) / 5) ** 2)
        c = np.column_stack([np.convolve(np.r_[a[-20:], a, a[:20]], k / k.sum(), 'valid') for a in c[:-1].T])
        large = float(np.median(shapely.distance(shapely.points(c), anneau.exterior)))
        B, b = lire('building')
        t = [i for i, r in enumerate(B) if r['class'] == 'grandstand' and shapely.distance(b[i], anneau) < 6]
        out = {'nom': 'Vélodrome André-Pétrieux', 'corde': [round(float(v), 2) for v in (c[::4] + d).ravel()], 'large': round(large, 2), 'releve': [10, 31],
               'acces': [[round(float(v), 2) for v in p + d] for p in acces]}
        if t:
            q = shapely.get_coordinates(shapely.minimum_rotated_rectangle(b[t[0]]))[:4]
            q = q if np.hypot(*(q[1] - q[0])) > np.hypot(*(q[2] - q[1])) else np.roll(q, 1, 0)
            m = q.mean(0)
            v = c[np.hypot(*(c - m).T).argmin()] - m                # la façade regarde la piste
            nn = (q[2] - q[1]) / np.hypot(*(q[2] - q[1]))
            nn = nn if nn @ v > 0 else -nn
            w = float(np.hypot(*(q[1] - q[0])))
            j = np.hypot(*(c - m).T).argmin()
            sens = c[(j + 8) % n] - c[j - 8]
            a = np.array([nn[1], -nn[0]])
            a = a if a @ sens > 0 else -a
            out['tribune'] = [round(float(x), 3) for x in (*(m + d), *nn, w, np.hypot(*(q[2] - q[1])), B[t[0]]['height'] or 7)]
            out['arrivee'] = [round(float(x), 2) for x in m + d + a * (w / 2 + 3.1)]
        print(f'piste : corde {s[-1]:.0f} m, largeur {large:.1f} m, rue à {best[0]:.0f} m du tracé, tribune {out.get("tribune")}')
        return out


def main(dossier, cle):
    A = Atelier(dossier, cle)
    A.caler()
    sols, special = A.sols()
    bati, rects = A.batiments(special)
    rivieres, lacs = A.eaux()
    out = {'v': 1, 'id': cle, 'source': 'Overture Maps Foundation, OpenStreetMap (ODbL) ; relief : Terrain Tiles',
           'lat0': A.plan.lat0, 'lon0': A.plan.lon0, 'kx': A.plan.kx, 'kz': A.plan.kz,
           'lieux': A.lieux(rects), 'bati': bati, 'sols': sols, 'rues': A.rues(), 'rivieres': rivieres, 'lacs': lacs, 'arbres': A.arbres(), 'relief': A.relief()}
    piste = A.piste()
    if piste:
        out['piste'] = piste
    f = os.path.join(DONNEES, 'paysages', cle + '.json')
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with open(f, 'w', encoding='utf-8') as s:
        json.dump(out, s, ensure_ascii=False, separators=(',', ':'))
    print({k: len(json.dumps(v)) // 1000 for k, v in out.items()}, 'ko ;', os.path.getsize(f) // 1000, 'ko')


if __name__ == '__main__':
    for c in sys.argv[2:]:
        main(sys.argv[1], c)
