"""Enregistre les commentateurs de la course : chaque réplique de commentaires/ (lus par js/commentary-lines.js) devient sons/voix/<id>.mp3 (voix de synthèse Gemini 3.8 Flash TTS).
N'enregistre que ce qui manque et retire les fichiers dont la réplique n'existe plus ; --tout refait tout ; --seules id1,id2 : refait ces répliques-là ;
--langue en : les voix anglaises (commentaires/en/, sons/voix/en/) ; --sortie : écrit dans un autre dossier (reprise sans rien repayer, à recopier ensuite) ; --budget : s'arrête à ce montant estimé, en dollars.

Il faut Node, ffmpeg, « pip install numpy » et un projet Google Cloud payant avec l'API aiplatform.googleapis.com. Le jeton d'accès (gcloud auth print-access-token)
est lu dans la variable GOOGLE_JETON ; sans elle, l'appel part sans jeton (un proxy peut l'ajouter). Compter 20 à 30 $ par langue pour tout refaire, réécoute non comprise (relevé en janvier 2027).

    python3 tools/voix.py --projet <identifiant du projet> [--langue en]
"""
import argparse, base64, json, os, pathlib, subprocess, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ICI = pathlib.Path(__file__).resolve().parent.parent
VOIX_DIR = ICI / 'sons' / 'voix'
# langue : (dossier des enregistrements, code de la langue, accent demandé, mots des rôles à remplacer)
LANGUES = {
    'fr': (VOIX_DIR, 'fr-FR', 'French from France', {}),
    'en': (VOIX_DIR / 'en', 'en-GB', 'Standard British English; names of places and riders pronounced as in their own language',
           {'on French TV': 'on British TV', 'French scholar': 'English-speaking scholar', ', in French.': ', in English.'}),
}
LANGUE = ['fr']
CADENCE = 32000
MODELE = 'gemini-3.8-flash-tts'
PRIX_SON, PRIX_TEXTE = 18e-6, 1e-6       # dollars par jeton, ordre de grandeur
# le reporter parle dans une radio de moto
CLAIR = 'highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=140:makeup=2'
RADIO = 'highpass=f=330,lowpass=f=3600,acompressor=threshold=-26dB:ratio=5:attack=3:release=80:makeup=3'
# voix : (nom, rôle donné au modèle, filtres)
VOIX = {
    'meneur': ('Sadachbia', 'Lead commentator of a live cycling race on French TV.', CLAIR),
    'consultante': ('Gacrux', 'Former cycling champion, expert commentator on French TV. Natural, friendly.', CLAIR),
    'savant': ('Achird', 'French scholar in his seventies, a beloved character of a live cycling broadcast. Mature, slightly husky voice, relishes every detail of his stories, twinkle in the eye, a bit theatrical, never solemn for long.', CLAIR),
    'directeur': ('Schedar', 'Cycling team director talking to one rider through the earpiece, in French. Calm, precise, reassuring, dry humour.', CLAIR),
    'equipiere': ('Sulafat', 'Cycling teammate riding alongside, talking to one rider through the earpiece, in French. Warm, energetic, smiling, encouraging.', CLAIR),
    'moto': ('Zubenelgenubi', 'Reporter on a motorbike inside a cycling race, live on French TV. Speaks up over wind and engine.', RADIO),
}

# ton selon la situation (début de la clé de SCENES, le plus long l'emporte) : (réplique ordinaire, réplique d'action « ! »)
TONS = {
    '': ('Lively, natural, engaged in the race.', 'Excited, energetic, voice rising.'),
    'depart': ('Warm, welcoming, looking forward to the race.', 'Joyful, big opening energy, voice rising.'),
    'attaque': ('Sharp, interested analysis, slight smile.', 'Sudden excitement, voice rising.'),
    'attaque.loin': ('Calm analysis, slight smile, doubtful.', 'Impressed, then urgent.'),
    'attaque.fin': ('Tense, urgent.', 'Urgent, thrilled, this is the winning move.'),
    'renfort': ('Lively, interested.', 'Excited, voice rising.'),
    'seul': ('Admiring, focused.', 'Thrilled, admiring, voice rising.'),
    'ecart': ('Factual but lively, tension underneath.', 'Breathless suspense, urgent.'),
    'ecart.mot': ('Expert explaining with a smile, a little wry.', 'Tense.'),
    'ecart.zone.fin': ('Tense, weighing the chances.', 'Breathless suspense, urgent.'),
    'ecart.stable': ('Factual, calm, a little intrigued.', 'Tense.'),
    'contre': ('Interested, sharp analysis.', 'Sudden excitement, voice rising.'),
    'repris': ('Compassionate, a little disappointed for them.', 'Excited, the race starts again.'),
    'cassure': ('Concerned, urgent advice.', 'Alarmed, urgent.'),
    'col': ('Anticipation, respect for the climb.', 'Impressed, epic, voice rising.'),
    'pente': ('Impressed by the steepness.', 'Amazed, voice strained by the effort.'),
    'pente.moyenne': ('Clear, informative, lively.', 'Impressed.'),
    'sprint': ('Interested, building anticipation.', 'Fast, excited, sprint finish.'),
    'ravito': ('Relaxed, friendly.', 'Lively.'),
    'paves': ('Serious, focused advice.', 'Alert, urgent, bracing for the cobbles.'),
    'gravier': ('Focused, a little worried.', 'Alert, urgent.'),
    'pluie': ('Worried about the slippery road.', 'Alarmed.'),
    'orage': ('Worried, impressed.', 'Startled, dramatic.'),
    'neige': ('Astonished, worried.', 'Stunned, dramatic.'),
    'eclaircie': ('Relieved, cheerful.', 'Joyful.'),
    'vent': ('Alert, serious advice.', 'Urgent.'),
    'chute': ('Worried, caring, sober.', 'Shocked, worried, breath caught.'),
    'arret': ('Sorry for the rider, compassionate.', 'Worried.'),
    'km': ('Tension building.', 'Excited, tension rising.'),
    'flamme': ('Tense, thrilled.', 'Very excited, urgent, the final kilometre.'),
    'final': ('Breathless.', 'Shouting with excitement, breathless, final metres of the race.'),
    'arrivee': ('Moved, admiring, smiling.', 'Explosive joy, shouting, victory.'),
    'arrivee.ecart': ('Clear, satisfied, admiring.', 'Impressed.'),
    'arrivee.photo': ('Captivated, suspense.', 'Shouting in disbelief, extreme suspense.'),
    'arrivee.decu': ('Compassionate, sad for the loser.', 'Moved.'),
    'film': ('Admiring, savouring the replay.', 'Admiring, excited.'),
    'joueur': ('Warm, encouraging, on the rider\'s side.', 'Thrilled, proud, voice rising.'),
    'joueur.lache': ('Worried, encouraging.', 'Worried, urgent.'),
    'joueur.chute': ('Caring, relieved, encouraging.', 'Shocked, worried, breath caught.'),
    'calme': ('Relaxed, friendly chat, slight smile.', 'Lively.'),
    'calme.savoir': ('Storyteller, passionate about cycling history, smiling.', 'Passionate.'),
    'calme.echappee': ('Admiring the effort.', 'Excited.'),
    'calme.seul': ('Admiring a lone effort, quiet intensity.', 'Thrilled.'),
    'calme.chasse': ('Suspense, playful, tension underneath.', 'Excited.'),
    'calme.poursuivants': ('Analytical, a little sympathetic.', 'Excited.'),
    'calme.montee': ('Admiring, feeling the effort.', 'Excited.'),
    'calme.descente': ('Thrilled by the speed.', 'Excited, voice raised.'),
    'calme.public': ('Delighted by the crowd.', 'Joyful, voice raised.'),
    'calme.route': ('Enchanted by the scenery.', 'Amazed.'),
    'calme.fin': ('Tension building.', 'Excited.'),
    'calme.pluie': ('Sympathising with the riders in the rain.', 'Alert.'),
    'animaux': ('Amused, playful, holding back a laugh.', 'Amazed, laughing.'),
    'legende': ('Deadpan disbelief, amused.', 'Panicked and amazed, shouting.'),
    'lieu': ('Storyteller savouring the anecdote, smiling, mischievous on the last sentence.', 'Delighted.'),
    'lieu.grave': ('Storyteller, calm and respectful, sober on the last sentences.', 'Sober.'),
    'savant.lance': ('Affectionate teasing, smiling.', 'Amused.'),
    'savant.apres': ('Amused, affectionate teasing.', 'Amused.'),
    'coureur': ('Knows this rider well, affectionate, amused, lively.', 'Lively.'),
    'coureur.tete': ('Naming a rider in the breakaway, lively, interested.', 'Excited.'),
    'coureur.avec': ('Naming another rider in the breakaway, lively.', 'Excited.'),
    'coureur.victoire': ('Joyful.', 'Explosive joy, shouting, victory.'),
    'seance': ('Supportive, confident.', 'Urgent, galvanising.'),
    'seance.debut': ('Welcoming, confident.', 'Energetic.'),
    'seance.effort': ('Steady, supportive, during a hard effort.', 'Urgent, galvanising.'),
    'seance.milieu': ('Supportive, close, quiet intensity.', 'Urgent.'),
    'seance.dur': ('Warm, caring, quiet intensity.', 'Urgent, caring.'),
    'seance.episode': ('Lively.', 'Urgent, galvanising, voice rising.'),
    'seance.recup': ('Relaxed, soft, satisfied.', 'Relieved.'),
    'seance.reussi': ('Proud, smiling.', 'Joyful.'),
    'seance.manque': ('Kind, constructive, never disappointed.', 'Encouraging.'),
    'seance.conseil': ('Friendly practical advice.', 'Lively.'),
    'seance.fin': ('Warm, satisfied, proud of the rider.', 'Joyful.'),
    'seance.fin.effort': ('Urgent.', 'Urgent, galvanising, final seconds of the effort.'),
    'programme': ('Presenting the day ahead, enthusiastic.', 'Enthusiastic.'),
    'annonce': ('Announcing what is coming, anticipation.', 'Excited.'),
    'longueur': ('Clear, informative, lively.', 'Impressed.'),
    'denivele': ('Clear, informative, lively.', 'Impressed.'),
    'montee': ('Expert explaining the climb, lively.', 'Impressed.'),
    'descente': ('Expert warning about the descent, lively.', 'Thrilled.'),
    'secteur': ('Informative, focused.', 'Dramatic, impressed.'),
    'secteur.fin': ('Relieved.', 'Relieved.'),
    'recit': ('Storyteller, passionate, respect for a legendary place.', 'Epic, voice rising.'),
    'pied': ('Anticipation, tension building.', 'Epic, voice rising.'),
    'phare': ('Epic anticipation, respect for a legendary place.', 'Epic, voice rising.'),
    'piste': ('Lively, in a packed velodrome.', 'Very excited, packed velodrome, voice rising.'),
    'piste.regle': ('Clear, friendly explanation, lively.', 'Lively.'),
    'piste.calme': ('Friendly expert chat, slight smile.', 'Lively.'),
    'piste.elimine': ('Sorry for the rider.', 'Dramatic, merciless verdict.'),
    'piste.joueur': ('Warm, encouraging, on the rider\'s side.', 'Thrilled, proud, voice rising.'),
    'piste.joueur.elimine': ('Compassionate, encouraging.', 'Dismayed, disappointed.'),
    'piste.arrivee': ('Admiring, smiling.', 'Explosive joy, shouting, victory.'),
    'piste.pays': ('Joyful.', 'Explosive joy, celebrating the victory.'),
}


def ton(r):
    cle = r['scene'].replace('|', '.')
    while cle and cle not in TONS:
        cle = cle.rpartition('.')[0]
    return TONS[cle][1 if r['hot'] else 0]


COACH = 'lively and clear, short natural pauses'
DEBIT = ['very fast, tight delivery, no pauses between sentences']
CONTEUR = 'lively but unhurried storyteller, short natural pauses'


def fiche(r):
    """Le texte est séparé des consignes par des titres : sinon le modèle les lit à voix haute."""
    role, (_, _, accent, mots) = VOIX[r['voice']][1], LANGUES[LANGUE[0]]
    for a, b in mots.items():
        role = role.replace(a, b)
    return (f"# AUDIO PROFILE\n{role}\n\n## DIRECTOR'S NOTES\nStyle: {ton(r)}\nPace: {CONTEUR if r['voice'] == 'savant' else COACH if r['voice'] in ('directeur', 'equipiere') else DEBIT[0]}, no added words or sounds.\n"
            f"Accent: {accent}.\n\n#### TRANSCRIPT\n{r['text']}")


def lignes():
    """Toutes les répliques, avec la première situation où chacune sert (celle de la réplique ordinaire pour sa version au féminin)."""
    url = (ICI / 'js' / 'commentary-lines.js').as_uri()
    js = f'''import {{ allLines, ready, loadCulture, loadRiders, loadCoach, SCENES, FEMININE }} from "{url}"; await ready; await loadCulture(); await loadRiders(); await loadCoach(); const s = new Map();
      for (const [k, l] of Object.entries(SCENES)) for (const ex of l) for (const r of ex) if (!s.has(r.id)) s.set(r.id, k);
      for (const [id, r] of FEMININE) if (!s.has(r.id)) s.set(r.id, s.get(id) || "");
      console.log(JSON.stringify(allLines().map((r) => ({{ ...r, scene: s.get(r.id) }}))));'''
    return json.loads(subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', js], stdout=subprocess.PIPE, check=True, env={**os.environ, 'WATTLAS_LANGUE': LANGUE[0]}).stdout)


class Refus(Exception):
    """Google refuse l'accès ou la demande : inutile d'insister."""


arret, verrou, depense = threading.Event(), threading.Lock(), [0.0]


def demander(projet, r):
    """Une prise : son brut du modèle, ou None s'il n'a rien rendu."""
    corps = {'contents': [{'role': 'user', 'parts': [{'text': fiche(r)}]}],
             'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {'languageCode': LANGUES[LANGUE[0]][1], 'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': VOIX[r['voice']][0]}}}}}
    tete = {'Content-Type': 'application/json'}
    if os.environ.get('GOOGLE_JETON'):
        tete['Authorization'] = 'Bearer ' + os.environ['GOOGLE_JETON']
    url = f'https://aiplatform.googleapis.com/v1beta1/projects/{projet}/locations/global/publishers/google/models/{MODELE}:generateContent'
    for k in range(6):
        if arret.is_set():
            raise Refus('arrêt')
        try:
            with urllib.request.urlopen(urllib.request.Request(url, json.dumps(corps).encode(), tete), timeout=60) as f:
                rep = json.load(f)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                arret.set()
                raise Refus(f'HTTP {e.code} {e.read()[:400].decode(errors="replace")}')
            attente = 10 * (k + 1)        # trop de demandes, ou panne passagère
        except (OSError, ValueError):
            attente = 5 * (k + 1)
        arret.wait(attente)
    else:
        return None
    u = rep.get('usageMetadata', {})
    with verrou:
        depense[0] += u.get('candidatesTokenCount', 0) * PRIX_SON + u.get('promptTokenCount', 0) * PRIX_TEXTE
    for p in ((rep.get('candidates') or [{}])[0].get('content') or {}).get('parts') or []:
        if 'inlineData' in p:
            return base64.b64decode(p['inlineData']['data']), p['inlineData']['mimeType']
    return None


def finir(son, genre, filtres):
    """Filtres, même force pour tous (valeur efficace des passages parlés à −18 dBFS, crêtes arrondies), silences des bords retirés."""
    brut = [] if son[:4] == b'RIFF' else ['-f', 's16le', '-ar', genre.split('rate=')[1].split(';')[0] if 'rate=' in genre else '24000', '-ac', '1']
    y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', *brut, '-i', '-', '-af', f'{filtres},aresample={CADENCE}', '-ac', '1', '-f', 'f32le', '-'], input=son, stdout=subprocess.PIPE, check=True).stdout, '<f4').copy()
    if not len(y) or np.abs(y).max() < 0.005:
        return None
    blocs = np.sqrt(np.convolve(y ** 2, np.ones(640) / 640, 'same'))
    y *= 0.126 / np.sqrt(np.mean(y[blocs > 0.25 * blocs.max()] ** 2))
    fort = np.flatnonzero(np.abs(y) > 0.01)
    y = np.tanh(y[max(0, fort[0] - 600):fort[-1] + 3000] * 1.1) / 1.1
    n = 240; y[:n] *= np.linspace(0, 1, n); y[-n:] *= np.linspace(1, 0, n)
    return y


def dire(projet, r, sortie):
    """Enregistre une réplique ; une prise trop courte (mots avalés) ou trop longue (phrase dite deux fois, consigne lue, silence) est refaite, deux fois au plus, et la moins mauvaise gardée."""
    n, prises = len(r['text']), []
    long = n / 11.5 + 1.5 if r['voice'] == 'savant' else n / 12.5 + 1.2 if r['voice'] in ('directeur', 'equipiere') else n / 18 + 1
    for _ in range(3):
        p = demander(projet, r)
        y = finir(*p, VOIX[r['voice']][2]) if p else None
        if y is None:
            continue
        d = len(y) / CADENCE
        prises.append((max(n / 30 - d, d - long, 0), len(prises), y))
        if prises[-1][0] == 0:
            break
    if not prises:
        return None
    ecart, _, y = min(prises, key=lambda p: p[:2])
    f = sortie / f"{r['id']}.mp3"
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(CADENCE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '40k', '-f', 'mp3', str(f) + '.tmp'],
                   input=y.astype('<f4').tobytes(), check=True)
    os.replace(str(f) + '.tmp', f)       # jamais de fichier à moitié écrit
    return len(y) / CADENCE, ecart


def langues():
    """sons/voix/langues.json : les langues qui ont des voix ; le jeu n'en demande pas d'autres."""
    L = [c for c, (d, *_) in LANGUES.items() if next(d.glob('*.mp3'), None)]
    (VOIX_DIR / 'langues.json').write_text(json.dumps(L) + '\n')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--projet', required=True)
    p.add_argument('--langue', choices=list(LANGUES), default='fr')
    p.add_argument('--sortie', type=pathlib.Path)
    p.add_argument('--seules', default='')
    p.add_argument('--tout', action='store_true')
    p.add_argument('--net', action='store_true', help='un peu moins vite, mieux articulé : pour refaire une réplique où des mots sont mangés')
    p.add_argument('--budget', type=float, default=6)
    p.add_argument('--ensemble', type=int, default=6, help='demandes en même temps')
    a = p.parse_args()
    if a.net:
        DEBIT[0] = 'fast but crisp, every word clearly articulated, said once'
    LANGUE[0] = a.langue
    maison = LANGUES[a.langue][0]
    a.sortie = a.sortie or maison
    L = lignes()
    a.sortie.mkdir(parents=True, exist_ok=True)
    if a.sortie == maison:
        garde = {r['id'] for r in L}
        for f in maison.glob('*.mp3'):
            if f.stem not in garde:
                f.unlink()
    seules = set(filter(None, a.seules.split(',')))
    faire = [r for r in L if (r['id'] in seules if seules else a.tout or not (a.sortie / f"{r['id']}.mp3").exists())]
    fait, son, rates, t0 = 0, 0.0, [], time.time()

    def un(r):
        if arret.is_set():
            return None
        if depense[0] >= a.budget:
            arret.set()
            print(f'budget de {a.budget} $ atteint', flush=True)
            return None
        try:
            return dire(a.projet, r, a.sortie)
        except Refus as e:
            if str(e) != 'arrêt':
                print('Google refuse :', e, flush=True)
            return None

    if faire and un(faire[0]) is None:    # une seule demande d'abord : un accès refusé s'arrête ici
        raise SystemExit('première réplique impossible, rien d\'autre n\'est demandé')
    with ThreadPoolExecutor(a.ensemble) as ex:
        for r, d in zip(faire[1:], ex.map(un, faire[1:])):
            if d is None or d[1]:
                rates.append(r['id'])
            if d:
                fait += 1; son += d[0]
                if fait % 100 == 0:
                    print(f'{fait}/{len(faire)} · {time.time() - t0:.0f} s · {son / 60:.0f} min de son · {depense[0]:.2f} $', flush=True)
    langues()
    print(f'{fait + bool(faire)} répliques enregistrées sur {len(faire)}, environ {depense[0]:.2f} $ ; manquantes ou de durée douteuse : {",".join(rates) or "aucune"}')


if __name__ == '__main__':
    main()
