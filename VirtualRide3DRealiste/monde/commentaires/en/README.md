# The commentators' texts, in English

Everything the commentators of the 3D Race say in English is here, and the game reads these files directly. Each file matches the French file of the same name in the folder above: same sections, same number of lines, same voices, same race tags. The full format is explained in French in [LISEZMOI.md](../LISEZMOI.md); this page sums it up.

| File | Content |
|---|---|
| [`course.md`](course.md) | the race: attacks, gaps, sprints, weather, crashes, finish, animals, quiet moments |
| [`piste.md`](piste.md) | the velodrome |
| [`parcours.md`](parcours.md) | the road ahead: programme of the day, announcements, lengths, gradients, profiles, descents |
| [`lieux-paves-et-monts.md`](lieux-paves-et-monts.md), [`lieux-classiques.md`](lieux-classiques.md), [`lieux-grands-tours.md`](lieux-grands-tours.md), [`lieux-courses-par-etapes.md`](lieux-courses-par-etapes.md) | tables of climbs and sectors |
| [`lieux-recits.md`](lieux-recits.md) | stories about famous places |
| [`culture/`](culture/) | what the scholar says about the towns and regions crossed (one file per region) |
| [`coureurs.md`](coureurs.md) | the World Tour riders by name |
| [`entrainement.md`](entrainement.md) | encouragement during a training session, by two other voices |
| [`feminin.md`](feminin.md) | nothing to replace in English |

## Writing a line

```
## attaque.loin
- C One line: one possible exchange.
- M! First line of another exchange.
  C The rest of the same exchange, on a line indented by two spaces.
```

- The `##` heading says when the sentence is used. These headings are identifiers: they stay in French, as do those of `culture/`. Only the names of places in `lieux-*.md` are translated, in the table and in `lieux-recits.md` alike.
- `M` lead commentator, `C` analyst (a former champion), `R` reporter on the motorbike, `S` scholar (only in `culture/`), `D` team director and `E` teammate (only in `entrainement.md`). A `!` after the letter: the tone of the action.
- British spelling, numbers in words, and nothing that says whether the riders are men or women, except in the story of a named rider.
- A story about one particular race carries its tag and is only told during that race: `- [tdf] M …`.
- Numbers: `{n:nombre}` (twelve), `{n:km}` (two and a half kilometres), `{n:m}` (six hundred metres), `{n:long}` (one point three kilometres), `{n:pct}` (seven point five per cent), `{n:duree}` (one minute thirty). With a capital (`{n:Km}`), the sentence starts with that number.
- Kinds of place: `climb`, `cobbled climb`, `cobbles`, `track`.

## After a change

A change in French must be made here too: `npm test` compares the two languages. A new or modified sentence has no voice yet, and the game skips it. To record what is missing, from `monde/`:

```bash
python3 tools/voix.py --projet <Google Cloud project> --langue en
```
