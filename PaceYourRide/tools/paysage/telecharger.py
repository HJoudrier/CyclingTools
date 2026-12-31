#!/usr/bin/env python3
"""Overture Maps autour d'une étape : bâtiments, sols, eaux, rues, lieux et communes, en fichiers Parquet dans le dossier de travail.
   python3 telecharger.py DOSSIER pr-2026 [pr-2025…]          (pyarrow, shapely, numpy ; ≈ 1 min)"""
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.fs as fs
import pyarrow.parquet as pq

from commun import Plan, pas_constant, trace

VERSION = '2026-12-16.0'
BASE = ['id', 'geometry', 'names', 'subtype', 'class']
JEUX = [      # thème, distance au tracé (m), colonnes
    ('buildings/type=building', 420, BASE + ['height', 'num_floors']),
    ('base/type=land_use', 1500, BASE), ('base/type=land', 1500, BASE), ('base/type=water', 1500, BASE),
    ('base/type=infrastructure', 500, BASE + ['height']), ('transportation/type=segment', 500, BASE),
    ('places/type=place', 300, ['id', 'geometry', 'basic_category', 'taxonomy']), ('divisions/type=division', 2500, BASE),
    ('divisions/type=division_area', 0, BASE),
]


def carres(cles, marge):
    """Rectangles (lon, lat) de 1,5 km de tracé, élargis de marge m."""
    out = []
    for cle in cles:
        t = trace(cle)
        p = Plan(t)
        q, _ = pas_constant(t[:, [1, 0]] * [p.kx, p.kz], 100)
        for i in range(0, len(q) - 1, 15):
            a, b = q[i:i + 16].min(0) - marge, q[i:i + 16].max(0) + marge
            out.append([a[0] / p.kx, a[1] / p.kz, b[0] / p.kx, b[1] / p.kz])
    return np.array(out)


def essai(f):
    for t in range(5):
        try:
            return f()
        except OSError:
            if t == 4:
                raise
            time.sleep(2 ** t)


def lire(s3, chemin, B, cols):
    f = essai(lambda: pq.ParquetFile(chemin, filesystem=s3))
    noms = [f.metadata.schema.column(i).path for i in range(f.metadata.num_columns)]
    ix, out = [noms.index('bbox.' + q) for q in ('xmin', 'ymin', 'xmax', 'ymax')], []
    for g in range(f.metadata.num_row_groups):
        st = [f.metadata.row_group(g).column(i).statistics for i in ix]
        if not ((B[:, 0] <= st[2].max) & (B[:, 2] >= st[0].min) & (B[:, 1] <= st[3].max) & (B[:, 3] >= st[1].min)).any():
            continue
        b = essai(lambda: f.read_row_group(g, columns=['bbox']))['bbox'].combine_chunks()
        v = [np.asarray(b.field(q)) for q in ('xmin', 'ymin', 'xmax', 'ymax')]
        m = np.zeros(len(v[0]), bool)
        for q in B:
            m |= (v[0] <= q[2]) & (v[2] >= q[0]) & (v[1] <= q[3]) & (v[3] >= q[1])
        if m.any():
            out.append(essai(lambda: f.read_row_group(g, columns=[c for c in cols if c in f.schema_arrow.names])).filter(pa.array(m)))
    return out


if __name__ == '__main__':
    dossier, cles = sys.argv[1], [a for a in sys.argv[2:] if not a.startswith('--')]
    seuls = [a[2:] for a in sys.argv[2:] if a.startswith('--')]      # --place : ce thème seulement
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
    for theme, marge, cols in JEUX:
        if seuls and not any(theme.endswith('=' + a) for a in seuls):
            continue
        B, t0 = carres(cles, marge), time.time()
        liste = [f.path for f in s3.get_file_info(fs.FileSelector(f'overturemaps-us-west-2/release/{VERSION}/theme={theme}')) if f.size]
        with ThreadPoolExecutor(12) as ex:
            T = pa.concat_tables([t for r in ex.map(lambda p: lire(s3, p, B, cols), liste) for t in r], promote_options='permissive')
        pq.write_table(T, os.path.join(dossier, theme.split('type=')[1] + '.parquet'))
        print(theme, T.num_rows, f'{time.time() - t0:.0f} s', flush=True)
