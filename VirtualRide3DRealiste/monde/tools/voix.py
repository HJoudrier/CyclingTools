"""Enregistre les commentateurs de la course : chaque réplique de commentaires/*.md (lus par js/commentary-lines.js) devient sons/voix/<id>.mp3 (voix de synthèse Supertonic 3).
N'enregistre que ce qui manque et retire les fichiers dont la réplique n'existe plus ; --tout refait tout ; --part 0/4 : une part du travail ;
--seules id1,id2 : refait ces répliques-là.

Il faut Node, ffmpeg, « pip install sherpa-onnx numpy » et le modèle sherpa-onnx-supertonic-3-tts-int8-2026-05-11, à décompresser :
https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

    python3 tools/voix.py --modele <dossier du modèle>
"""
import argparse, json, pathlib, re, subprocess
import numpy as np
import sherpa_onnx as so

ICI = pathlib.Path(__file__).resolve().parent.parent
SORTIE = ICI / 'sons' / 'voix'
CADENCE = 32000
# voix : (numéro, débit posé, débit de l'action, filtres) ; le reporter parle dans une radio de moto
CLAIR = 'highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=140:makeup=2'
RADIO = 'highpass=f=330,lowpass=f=3600,acompressor=threshold=-26dB:ratio=5:attack=3:release=80:makeup=3'
VOIX = {
    'meneur': (5, 1.12, 1.23, CLAIR),
    'consultante': (1, 1.1, 1.14, CLAIR),
    'moto': (7, 1.12, 1.18, RADIO),
}


# noms étrangers écrits comme un commentateur français les dit (mots entiers)
NOMS = {
    'puerto': 'pouerto', 'colle': 'collé', 'coll': 'col', 'Monte': 'Monté', 'muro': 'mouro', 'Poggio': 'Podjio', 'Cipressa': 'Tchipressa', 'Ghisallo': 'Guizallo', 'Civiglio': 'Tchivilio', 'Giau': 'Djaou',
    'Finestre': 'Finestré', 'Falzarego': 'Falzarégo', 'Giovo': 'Djovo', 'Ceneri': 'Tchénéri', 'Pieve': 'Piévé', 'Tolfe': 'Tolfé', 'Sante': 'Santé', 'Angliru': 'Anglirou', 'Mundo': 'Moundo', 'Duque': 'Douqué',
    'Morredero': 'Morédéro', 'Locubín': 'Locoubine', 'Gane': 'Gané', 'Jebel': 'Djebel', 'Hafeet': 'Hafit', 'Willunga': 'Ouilounga', 'Wickham': 'Ouicam', 'Hill': 'Hil', 'Blockhaus': 'Blocaousse', 'Wildhaus': 'Vildaousse',
    'Quérénaing': 'Quérénin', 'Maing': 'Min', 'Haveluy': 'Avelui', 'Wallers': 'Valère',
}


def prononce(texte):
    """Ce que l'on donne au moteur : les noms étrangers selon NOMS et la finale de « -berg » ; et le « s » muet de « plus » (« plus que deux », « plus fort »),
    qu'il fait parfois entendre. Restent « de plus », « en plus » et la liaison (« le plus usant »)."""
    texte = re.sub(r"[\wÀ-ÿ]+", lambda m: NOMS.get(m[0], re.sub(r'berg$', 'bergue', m[0])), texte)
    texte = re.sub(r'\b([Dd])ix-sept\b', r'\1issette', texte)      # sinon il dit « dix, sept »
    return re.sub(r'(?<!\bde )(?<!\ben )\b([Pp])lus\b(?! [aeiouyàâéèêîôû])', r'\1lu', texte)


def charger(d):
    m = so.OfflineTtsSupertonicModelConfig(duration_predictor=f'{d}/duration_predictor.int8.onnx', text_encoder=f'{d}/text_encoder.int8.onnx', vector_estimator=f'{d}/vector_estimator.int8.onnx',
                                           vocoder=f'{d}/vocoder.int8.onnx', tts_json=f'{d}/tts.json', unicode_indexer=f'{d}/unicode_indexer.bin', voice_style=f'{d}/voice.bin')
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=m, num_threads=1)))


def dire(tts, r):
    num, pose, action, filtres = VOIX[r['voice']]
    g = so.GenerationConfig()
    # une phrase courte (un nom, un chiffre) est dite plus posément : elle passe trop vite sinon
    g.sid, g.speed, g.num_steps, g.extra = num, (action if r['hot'] else pose) * (0.88 if len(r['text']) < 48 else 1), 16, {'lang': 'fr'}
    a = tts.generate(prononce(r['text']), g)
    x = np.array(a.samples, '<f4')
    fort = np.flatnonzero(np.abs(x) > 0.01)
    x = x[max(0, fort[0] - 600):fort[-1] + 3000]
    brut = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(a.sample_rate), '-ac', '1', '-i', '-', '-af', f'{filtres},aresample={CADENCE}', '-f', 'f32le', '-'],
                          input=x.astype('<f4').tobytes(), stdout=subprocess.PIPE, check=True).stdout
    y = np.frombuffer(brut, '<f4').copy()
    # même force pour tous : valeur efficace des passages parlés à −18 dBFS, crêtes arrondies
    blocs = np.sqrt(np.convolve(y ** 2, np.ones(640) / 640, 'same'))
    y *= 0.126 / np.sqrt(np.mean(y[blocs > 0.25 * blocs.max()] ** 2))
    y = np.tanh(y * 1.1) / 1.1
    n = 240; y[:n] *= np.linspace(0, 1, n); y[-n:] *= np.linspace(1, 0, n)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(CADENCE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '40k', str(SORTIE / f"{r['id']}.mp3")],
                   input=y.astype('<f4').tobytes(), check=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--modele', required=True, type=pathlib.Path)
    p.add_argument('--seules', default='')
    p.add_argument('--tout', action='store_true')
    p.add_argument('--part', default='0/1')
    a = p.parse_args()
    k, n = map(int, a.part.split('/'))
    url = (ICI / 'js' / 'commentary-lines.js').as_uri()
    lignes = json.loads(subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', f'import {{ allLines, ready }} from "{url}"; await ready; console.log(JSON.stringify(allLines()))'], stdout=subprocess.PIPE, check=True).stdout)
    SORTIE.mkdir(parents=True, exist_ok=True)
    garde = {r['id'] for r in lignes}
    if k == 0:
        for f in SORTIE.glob('*.mp3'):
            if f.stem not in garde:
                f.unlink()
    tts, seules = charger(a.modele), set(filter(None, a.seules.split(',')))
    faits = 0
    for r in lignes[k::n]:
        if r['id'] in seules or a.tout or not (SORTIE / f"{r['id']}.mp3").exists():
            dire(tts, r)
            faits += 1
    print(f'{faits} répliques enregistrées sur {len(lignes[k::n])}')


if __name__ == '__main__':
    main()
