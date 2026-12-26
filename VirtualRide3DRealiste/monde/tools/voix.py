"""Enregistre les commentateurs de la course : chaque réplique de js/commentary-lines.js devient sons/voix/<id>.mp3 (voix de synthèse Piper).
N'enregistre que ce qui manque et retire les fichiers dont la réplique n'existe plus ; --tout refait tout ; --part 0/4 : une part du travail.

Il faut Node, ffmpeg, « pip install piper-tts numpy » et les trois voix (dossiers vits-piper-fr_FR-*), à décompresser dans le dossier --voix :
https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

    python3 tools/voix.py --voix <dossier>
"""
import argparse, json, pathlib, subprocess
import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

ICI = pathlib.Path(__file__).resolve().parent.parent
SORTIE = ICI / 'sons' / 'voix'
CADENCE = 24000
# voix : (modèle, locuteur, hauteur, débit posé, débit de l'action, filtres) ; le reporter parle dans une radio de moto
CLAIR = 'highpass=f=80,equalizer=f=3200:t=q:w=1:g=3,acompressor=threshold=-22dB:ratio=3:attack=6:release=120:makeup=2'
RADIO = 'highpass=f=330,lowpass=f=3400,equalizer=f=1700:t=q:w=1:g=4,acompressor=threshold=-28dB:ratio=6:attack=3:release=80:makeup=4'
VOIX = {
    'meneur': ('tom-medium', None, 1.0, 0.95, 0.86, CLAIR),
    'consultante': ('siwis-medium', None, 1.0, 1.0, 0.92, CLAIR),
    'moto': ('upmc-medium', 1, 1.0, 1.0, 0.94, RADIO),
}


def dire(modele, r):
    _, loc, haut, pose, action, filtres = VOIX[r['voice']]
    v = modele(r['voice'])
    # dans l'action, la voix monte un peu et va plus vite
    haut *= 1.07 if r['hot'] else 1.0
    cfg = SynthesisConfig(speaker_id=loc, length_scale=(action if r['hot'] else pose) * haut, noise_scale=0.8 if r['hot'] else 0.667)
    x = np.concatenate([c.audio_float_array for c in v.synthesize(r['text'], cfg)])
    fort = np.flatnonzero(np.abs(x) > 0.012)
    x = x[max(0, fort[0] - 400):fort[-1] + 1600]
    cadence = v.config.sample_rate
    brut = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(round(cadence * haut)), '-ac', '1', '-i', '-', '-af', f'{filtres},aresample={CADENCE}', '-f', 'f32le', '-'],
                          input=x.astype('<f4').tobytes(), stdout=subprocess.PIPE, check=True).stdout
    y = np.frombuffer(brut, '<f4').copy()
    # même force pour tous : valeur efficace des passages parlés à −18 dBFS, crêtes arrondies
    blocs = np.sqrt(np.convolve(y ** 2, np.ones(480) / 480, 'same'))
    y *= 0.126 / np.sqrt(np.mean(y[blocs > 0.25 * blocs.max()] ** 2))
    y = np.tanh(y * 1.1) / 1.1
    n = 240; y[:n] *= np.linspace(0, 1, n); y[-n:] *= np.linspace(1, 0, n)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(CADENCE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '40k', str(SORTIE / f"{r['id']}.mp3")],
                   input=y.astype('<f4').tobytes(), check=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--voix', required=True, type=pathlib.Path)
    p.add_argument('--tout', action='store_true')
    p.add_argument('--part', default='0/1')
    a = p.parse_args()
    k, n = map(int, a.part.split('/'))
    url = (ICI / 'js' / 'commentary-lines.js').as_uri()
    lignes = json.loads(subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', f'import {{ allLines }} from "{url}"; console.log(JSON.stringify(allLines()))'], stdout=subprocess.PIPE, check=True).stdout)
    SORTIE.mkdir(parents=True, exist_ok=True)
    garde = {r['id'] for r in lignes}
    if k == 0:
        for f in SORTIE.glob('*.mp3'):
            if f.stem not in garde:
                f.unlink()
    prets = {}

    def modele(nom):
        if nom not in prets:
            m = VOIX[nom][0]
            prets[nom] = PiperVoice.load(a.voix / f'vits-piper-fr_FR-{m}' / f'fr_FR-{m}.onnx')
        return prets[nom]

    faits = 0
    for r in lignes[k::n]:
        if a.tout or not (SORTIE / f"{r['id']}.mp3").exists():
            dire(modele, r)
            faits += 1
    print(f'{faits} répliques enregistrées sur {len(lignes[k::n])}')


if __name__ == '__main__':
    main()
