#!/bin/bash
# Fabrique le film de présentation, de bout en bout ou étape par étape (voir LISEZMOI.md).
#   bash film.sh [ecrans|plans|fonds|calque|son|montage]     sans rien : tout, dans cet ordre
set -euo pipefail
cd "$(dirname "$0")"
ecrans() { node ecrans.js; }
plans() { node tourner.js; }
fonds() { # fonds flous derrière les écrans : une image tirée d'un plan
  mkdir -p travail/fonds
  for p in survol alpes femmes yeux danseuse profil; do ffmpeg -v error -y -ss 1.5 -i "travail/plans/$p.mp4" -frames:v 1 -vf scale=640:-1 -q:v 3 "travail/fonds/$p.jpg"; done
}
calque() { node calque.js 30 3; }
son() { python3 musique.py; python3 son.py; }
montage() { python3 montage.py final; }
for e in ${@:-ecrans plans fonds calque son montage}; do
  case $e in ecrans|plans|fonds|calque|son|montage) echo "== $e"; "$e";; *) echo "étape inconnue : $e" >&2; exit 1;; esac
done
