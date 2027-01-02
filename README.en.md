# Wattlas

[Français](README.md) · **English**

Wattlas brings together cycling applications that run entirely in the browser: **plan** the fastest way to ride a course, **race** it in 3D, **train** on it and **ride** it for real with your phone on the handlebar.

It is a web application made of **nothing but HTML, CSS and JavaScript**: no server, no build step. This page is a summary; the French [README](README.md) goes into every screen and module in detail. The full guide and the scientific documentation exist in English:

- [`documentation.en.html`](documentation.en.html): user guide, mechanical model, power signature and limiters, coupled physiological model, race simulation, optimisation algorithms, ride tracking, with diagrams, pseudo-code and references;
- [`DocModelePhysioCycliste.en.html`](DocModelePhysioCycliste.en.html): the report on the physiological model, with interactive figures and a stage simulator.

## What you can do

1. **Draw a route** on a map by adding waypoints, and see its climbing;
2. set **surface sections** (road friction) and **wind sections** (direction, speed, steady or gusting);
3. describe **the rider**: record power curve (1 s → 300 min), thresholds (CP1, CP2, W′, Pmax, FTP), age, weight, height, position, and the **athlete card** used by the **physiological model**;
4. describe **the bike**, or fit it out in the **shop**;
5. calculate the **best possible performance**: the power to produce **each second** to finish the course in the least time;
6. **race**: drive a digital cyclist's power and manage the effort, with drafting, tactics, virtual riders, feeding, form on the day, incidents, intermediate sprints and climbs;
7. **race with friends, with no server to host**: delayed challenges against ghosts, or live races joined with a QR code;
8. **follow the plan on a real ride**: the computer reads GPS and a Bluetooth power meter, shows the power to hold, and recalculates the plan when you drift from it;
9. **see the race in 3D and meet in the same world**: avatars, riders on a smart trainer and riders on the real road.

## Getting started

- On Windows: double-click `lancer.bat` (it serves the repository root with Python and opens the home page).
- Or serve **the repository root** yourself:

  ```sh
  python3 -m http.server 8000   # then http://localhost:8000
  ```

Opening the pages with a double-click (`file://`) works in Chrome and Edge but not always in Firefox, and Dropbox sync needs `http://localhost` or HTTPS.

Everything is saved automatically in the browser (IndexedDB). Dropbox sync is optional and links the applications across your devices.

## Applications

| Folder | Application | Role |
| --- | --- | --- |
| `index.html` | **Home** | the five doors: Play, Train, Editor, Pace Your Ride, Ride |
| `Jouer/` | **Play** | the full-screen game menu: course, rider or team, opponents, smart trainer, settings |
| `Entrainer/` | **Train** | smart trainer workouts that turn into races; library, editor, plans, ZWO, FIT, MRC and ERG files |
| `Editeur/` | **Editor** | create and edit routes and athletes, from scratch or from a template |
| `PaceYourRide/` | **Pace Your Ride** | routes, athletes, equipment and optimal pacing |
| `VirtualRide3DRealiste/` | **3D Race** | the race in an animated or realistic 3D world, from phone to PC and VR headset |
| `Compteur/` | **Ride** | the bike computer for the real ride |
| `Commun/` | shared code | calculation engine, state and storage, shared interface, languages, styles, libraries |
| `VirtualRideUnity/` | native 3D Race (in preparation) | the future Unity game for PC and Meta Quest |

## Languages

The application is available in **French** and **English**. Choose with the flag in **Settings** (the cog) → **Display**. On the first visit it follows the browser: French for a browser in French, otherwise English.

Picture quality is also in **Settings** → **Display**: five presets, from Mobile to Ultra, and **Detailed graphics settings** to set resolution, textures, draw distances, density, shadows, light and effects one by one.

- French is written in the code; every visible text goes through `trad` (`Commun/js/core/langue.js`) and its translation is in `Commun/langues/en.js`.
- The 3D Race commentators' lines are in `VirtualRide3DRealiste/monde/commentaires/` (French) and `commentaires/en/` (English). The English voices are not recorded yet, so the English commentators stay silent; see that folder's `LISEZMOI.md` (in French).
- Each documentation page has its French version (`.html`) and its English version (`.en.html`).
- `tests/langues.test.js` lists any text that has no translation.

## Tests

```sh
npm test
```

Node ≥ 18, no dependency. Without Node, serve the folder and open `http://localhost:8000/tests/browser.html`.

## Online services used (free, no key)

| Use | Service | Fallback |
| --- | --- | --- |
| Cycling routes (with elevation) | [BRouter](https://brouter.de) | OSRM bike, then a straight line |
| Elevation | [Open-Meteo Elevation API](https://open-meteo.com/en/docs/elevation-api) | interpolated profile + warning |
| Weather | [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | wind and temperature typed in by hand |
| Place search | [Photon](https://photon.komoot.io) | Nominatim |
| Map backgrounds | OpenStreetMap, CARTO, CyclOSM, OpenTopoMap, IGN, Esri | — |
| 3D relief (3D routes) | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | flat route |

## Limits

- The model remains a simplification: no variation of CdA with wind angle, and the coefficients marked “tuned” in the physiological report have not yet been fitted to real data.
- The optimal strategy is that of a solo time trial: it ignores drafting, incidents and form on the day.
- Default values (positions, tyres, surfaces…) are orders of magnitude from the literature; replacing them with your own measurements improves accuracy.

## Credits

Sounds of the 3D Race: [`VirtualRide3DRealiste/monde/sons/CREDITS.md`](VirtualRide3DRealiste/monde/sons/CREDITS.md). Typefaces: [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Sofia Sans](https://github.com/lettersoup/Sofia-Sans) (SIL Open Font License). Real landscapes: [Overture Maps](https://overturemaps.org/), largely © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, derived database under the [ODbL](https://opendatacommons.org/licenses/odbl/).
