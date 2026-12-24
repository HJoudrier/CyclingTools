# author : Hugo Joudrier-Faure
"""Épreuves World Tour, 3e partie : météo relevée le jour de chaque étape, aux heures de course, le long du parcours (archives Open-Meteo, CC BY 4.0).
Usage : python3 meteo.py DOSSIER   → DOSSIER/meteo/<étape>.json : {start, off, t0, n, s: […], ele: […], T, rh, p, rain, ws, wd, gust}"""
import json, math, os, sys, time, urllib.request
import numpy as np
from altitudes import cumul, nom

VAR = dict(T='temperature_2m', rh='relative_humidity_2m', p='pressure_msl', rain='precipitation', ws='wind_speed_10m', wd='wind_direction_10m', gust='wind_gusts_10m')
ARRIVEE = dict(tdu=15.25, uae=16.25)     # heure locale habituelle d'arrivée ; ailleurs 17 h
DEPART = dict(quebec='11:00', montreal='10:15')


def depart(e, km):
    if e['depart']: return e['depart'], False
    if e['clm']: return '14:00', True
    if e['course'] in DEPART: return DEPART[e['course']], True
    m = round((ARRIVEE.get(e['course'], 17) - km / 41) * 12) * 5
    return f'{max(m, 570) // 60:02d}:{max(m, 570) % 60:02d}', True


def une(e, t):
    P = np.array(t['pts']); D = cumul(P); L = D[-1]
    k = min(6, max(2, round(L / 35000) + 1))
    S = [L * i / (k - 1) for i in range(k)]
    st = [(round(s), *(round(float(np.interp(s, D, P[:, c])), 4) for c in (0, 1)), round(float(np.interp(s, D, P[:, 2])))) for s in S]
    q = 'latitude=%s&longitude=%s&elevation=%s' % tuple(','.join(str(x[c]) for x in st) for c in (1, 2, 3))
    u = f"https://archive-api.open-meteo.com/v1/archive?{q}&start_date={e['date']}&end_date={e['date']}&hourly={','.join(VAR.values())}&wind_speed_unit=ms&timeformat=unixtime&timezone=auto"
    for essai in range(5):
        try:
            R = json.load(urllib.request.urlopen(u, timeout=30)); break
        except Exception as x:
            err = x; time.sleep(3 + 8 * essai)
    else:
        raise err
    R = R if isinstance(R, list) else [R]
    off = R[0]['utc_offset_seconds']
    h, approx = depart(e, L / 1000)
    y, m, j = map(int, e['date'].split('-'))
    start = int(np.datetime64(f'{y:04d}-{m:02d}-{j:02d}T{h}', 's').astype(int)) - off
    T = R[0]['hourly']['time']
    I = [i for i, x in enumerate(T) if start - 3600 < x <= start + 3600 * (3 if e['clm'] else 10)]
    w = dict(start=start, off=off, t0=T[I[0]], n=len(I), approx=approx, s=[x[0] for x in st], ele=[x[3] for x in st])
    for c, v in VAR.items():
        w[c] = [[r['hourly'][v][i] for i in I] for r in R]
        if any(x is None for r in w[c] for x in r): raise ValueError(f'{nom(e)} : {v} manque')
    return w


if __name__ == '__main__':
    from concurrent.futures import ThreadPoolExecutor
    dos = sys.argv[1]; os.makedirs(dos + '/meteo', exist_ok=True)
    def releve(e):
        f = f'{dos}/meteo/{nom(e)}.json'
        if not e['gpx'] or os.path.exists(f): return 0
        try: w = une(e, json.load(open(f'{dos}/traces/{nom(e)}.json')))
        except Exception as x: print(nom(e), x, flush=True); return 0
        json.dump(w, open(f, 'w')); time.sleep(.3); return 1
    with ThreadPoolExecutor(4) as ex:                        # quatre demandes à la fois au plus : service gratuit
        N = sum(ex.map(releve, json.load(open(dos + '/etapes.json'))))
    print(N, 'relevés ;', len(os.listdir(dos + '/meteo')), 'en tout')
