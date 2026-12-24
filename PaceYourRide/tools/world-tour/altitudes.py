# author : Hugo Joudrier-Faure
"""Épreuves World Tour, 2e partie : tracé simplifié de chaque étape et altitudes relues sur le relief public « Terrain Tiles » (AWS).
Usage : python3 altitudes.py DOSSIER [filtre]   → DOSSIER/traces/<course>-<année>-<étape>.json : {km, pts: [[lat, lng, alt]…], dplus}
Les altitudes des fichiers d'origine ne servent qu'au contrôle."""
import io, json, math, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

PAS, Z = 25.0, 13                       # m entre deux relevés ; zoom des tuiles (≈ 13 m par pixel à 45° de latitude)
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{}/{}/{}.png'

TOURS = {'tdu-2025-6': 20}              # le fichier ne contient qu'un tour du circuit


def lire(f):
    s = open(f, errors='replace').read()
    if '<kml' in s[:400]:
        c = max(re.findall(r'(?s)<coordinates>(.*?)</coordinates>', s), key=len)
        P = [tuple(map(float, x.split(','))) for x in c.split()]
        P = [(p[1], p[0], p[2] if len(p) > 2 else math.nan) for p in P]
    else:
        P = []
        for a, corps in re.findall(r'(?s)<(?:trkpt|rtept)([^>]*?)(?:/>|>(.*?)</(?:trkpt|rtept)>)', s):
            e = re.search(r'<ele>\s*(-?[\d.]+)', corps or '')
            P.append((float(re.search(r'lat="([-\d.]+)', a)[1]), float(re.search(r'lon="([-\d.]+)', a)[1]), float(e[1]) if e else math.nan))
    return np.array(P)


def cumul(P):
    la, lo = np.radians(P[:, 0]), np.radians(P[:, 1])
    d = 6371008.8 * np.hypot(np.diff(la), np.diff(lo) * np.cos((la[1:] + la[:-1]) / 2))
    return np.concatenate([[0], np.cumsum(d)])


def pixel(lat, lng):
    n = 256 * 2 ** Z
    r = np.radians(lat)
    return (lng + 180) / 360 * n - .5, (1 - np.arcsinh(np.tan(r)) / math.pi) / 2 * n - .5


def tuile(t):
    x, y = t
    for k in range(4):
        try:
            a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(URL.format(Z, x, y), timeout=20).read())).convert('RGB')).astype(np.float32)
            return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        except Exception as e:
            time.sleep(1 + k)
    raise RuntimeError(f'tuile {t} illisible')


def relief(lat, lng, ex):
    """Altitudes bilinéaires aux points demandés."""
    X, Y = pixel(lat, lng)
    x0, y0 = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy, z = X - x0, Y - y0, np.zeros(len(X))
    coins = [(0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)]
    ids = sorted({(a, b) for i, j, _ in coins for a, b in zip((x0 + i) // 256, (y0 + j) // 256)})
    for deb in range(0, len(ids), 96):
        lot = ids[deb:deb + 96]
        for t, a in zip(lot, ex.map(tuile, lot)):
            for i, j, w in coins:
                m = ((x0 + i) // 256 == t[0]) & ((y0 + j) // 256 == t[1])
                z[m] += w[m] * a[(y0[m] + j) % 256, (x0[m] + i) % 256]
    return z


def lisser(z, pente=.2):
    """Relief → route : ponts, tunnels et versants bruités. Ouverture et fermeture (creux ou bosse de moins de 400 m qu'aucune route ne suivrait),
    pente bornée, puis moyenne en cloche de 90 m d'écart type."""
    n = len(z)
    def glisse(a, r, f):
        b = np.pad(a, r, mode='edge')
        return f(np.lib.stride_tricks.sliding_window_view(b, 2 * r + 1), axis=1)
    z = glisse(z, 2, np.median)
    # enveloppes de pente bornée : la moyenne de la plus basse au-dessus et de la plus haute au-dessous
    q = pente * PAS
    haut, bas = z.copy(), z.copy()
    for i in range(1, n): haut[i] = max(haut[i], haut[i - 1] - q); bas[i] = min(bas[i], bas[i - 1] + q)
    for i in range(n - 2, -1, -1): haut[i] = max(haut[i], haut[i + 1] - q); bas[i] = min(bas[i], bas[i + 1] + q)
    z = (haut + bas) / 2
    r = 11
    g = np.exp(-.5 * (np.arange(-r, r + 1) * PAS / 90) ** 2); g /= g.sum()
    return np.convolve(np.pad(z, r, mode='reflect', reflect_type='odd'), g, 'valid') if n > r + 1 else z


def montee(z, seuil=3.0):
    """Dénivelé positif en ignorant les ondulations de moins de `seuil` mètres."""
    s, bas, haut, monte = 0.0, z[0], z[0], True
    for v in z:
        if monte:
            if v > haut: haut = v
            elif haut - v > seuil: s += haut - bas; monte, bas = False, v
        else:
            if v < bas: bas = v
            elif v - bas > seuil: monte, haut = True, v
    return s + (haut - bas if monte else 0)


def garder(P, D, tol, ecart):
    """Indices gardés : écart latéral ≤ tol m (Douglas-Peucker), au moins un point tous les `ecart` m."""
    k = math.cos(math.radians(P[:, 0].mean()))
    X = np.c_[P[:, 1] * k, P[:, 0]] * 111195
    ok = np.zeros(len(P), bool); ok[[0, -1]] = True
    pile = [(0, len(P) - 1)]
    while pile:
        a, b = pile.pop()
        if b - a < 2: continue
        v = X[b] - X[a]; L = np.hypot(*v); w = X[a + 1:b] - X[a]
        t = np.clip(w @ v / (L * L), 0, 1) if L > 0 else np.zeros(len(w))
        e = np.hypot(*(w - t[:, None] * v).T); i = int(e.argmax())
        if e[i] > tol: i += a + 1; ok[i] = True; pile += [(a, i), (i, b)]
    out, last = [0], 0
    I = np.flatnonzero(ok)
    for a, b in zip(I, I[1:]):
        m = int((D[b] - D[a]) // ecart)
        out += [int(np.searchsorted(D, D[a] + (D[b] - D[a]) * (q + 1) / (m + 1))) for q in range(m)] + [int(b)]
    return sorted(set(out))


def etape(e, dos, ex):
    P = lire(f"{dos}/gpx/{e['gpx'][0]}")
    P = P[np.concatenate([[True], cumul(P)[1:] > cumul(P)[:-1] + .5])]
    P = np.concatenate([P] + [P[1:]] * (TOURS.get(nom(e), 1) - 1))
    D = cumul(P); L = D[-1]
    n = int(L // PAS) + 1
    S = np.linspace(0, L, n)
    lat, lng = np.interp(S, D, P[:, 0]), np.interp(S, D, P[:, 1])
    z = relief(lat, lng, ex)
    ref = np.interp(S, D[~np.isnan(P[:, 2])], P[~np.isnan(P[:, 2]), 2]) if (~np.isnan(P[:, 2])).sum() > len(P) / 2 else None
    if ref is not None:                 # tunnels, ponts et galeries : le relief n'est pas la route, on relie les deux bouts
        faux = np.abs(z - ref - np.median(z - ref)) > 18
        faux = np.convolve(faux, np.ones(7), 'same') > 0
        if 0 < faux.sum() < .5 * n: z = np.interp(S, S[~faux], z[~faux])
    z = lisser(z)
    Q = np.c_[lat, lng]
    # les sommets du tracé d'origine comptent plus que les points réguliers : on simplifie la réunion des deux
    T = np.concatenate([S, D[1:-1]]); o = np.argsort(T, kind='stable'); T = T[o]
    R = np.c_[np.interp(T, D, P[:, 0]), np.interp(T, D, P[:, 1])]
    tol = 3.0
    while True:
        k = garder(R, T, tol, max(120, L / 1700))
        if len(k) <= 2900: break
        tol *= 1.4
    pts = [[round(float(R[i, 0]), 5), round(float(R[i, 1]), 5), round(float(np.interp(T[i], S, z)), 1)] for i in k]
    c = dict(ecart=round(float(np.median(np.abs(ref - z))), 1), pire=round(float(np.abs(ref - z).max())), dref=round(montee(ref))) if ref is not None else {}
    return dict(km=round(L / 1000, 2), pts=pts, dplus=round(montee(z)), haut=round(float(z.max())), tol=round(tol, 1), controle=c)


nom = lambda e: f"{e['course']}-{e['an']}" + (f"-{e['n']}" if e['n'] is not None else '')

if __name__ == '__main__':
    dos, filtre = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '.'
    os.makedirs(dos + '/traces', exist_ok=True)
    with ThreadPoolExecutor(24) as ex:
        for e in json.load(open(dos + '/etapes.json')):
            f = f'{dos}/traces/{nom(e)}.json'
            if not e['gpx'] or not re.search(filtre, nom(e)) or (os.path.exists(f) and '--refaire' not in sys.argv): continue
            t = time.time(); r = etape(e, dos, ex)
            json.dump(r, open(f, 'w'))
            print(nom(e), 'annoncé', e['km'], 'tracé', r['km'], 'D+', r['dplus'], r['controle'], len(r['pts']), 'pts tol', r['tol'], f'{time.time() - t:.0f}s', flush=True)
