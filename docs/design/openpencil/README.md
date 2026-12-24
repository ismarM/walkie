# Walkie app design (OpenPencil)

`Walkie.fig` holds the simplified design of the app's main flow: 25 screens and the
printed A4 plan. Open it in OpenPencil. `exports/` has one image per flow and
`assets/` has the images used in the file. The user approved this direction on
2026-12-24.

This is a design, not a milestone specification. Each feature still needs its own
approved specification before implementation.

| Flow | Screens |
|---|---|
| [1 Vstop](exports/1-vstop.jpg) | Welcome, e-mail sign-in, walking preferences |
| [2 Odkrij](exports/2-odkrij.jpg) | Home, all routes (list and map), filters, route details, 3D view |
| [3 Načrtuj](exports/3-nacrtuj.jpg) | New route, place search, breaks, preparation, PDF export, printed A4 |
| [4 Hodi](exports/4-hodi.jpg) | Start hike, active hike, possibly off route, summary |
| [5 Moje](exports/5-moje.jpg) | Plans, completed hikes, saved routes, profile |
| [6 Posebna stanja](exports/6-posebna-stanja.jpg) | No plans, no connection, location off |

## What it merges

- Onboarding (6 steps) becomes one screen that can be skipped.
- Home search, Discover and Catalogue become one "Vse poti" (list or map).
- Planner and Create route become one "Nova pot" that calculates by itself.
  Requests must be debounced because of the openrouteservice quota.
- The three Route Details variants become one.
- Trail plan and Preparation become one "Priprava".
- Saved plans, hike history and favourites become "Moje poti" with three tabs.

## Notes for implementation

- Weather, dates, hike history and the "Ana Novak" profile are example data.
  They must never become production data.
- Catalogue routes without a reviewed difficulty must show "Nepregledano".
- A weather warning appears at a 60 % or higher chance of rain, or wind of 50 km/h or
  more (user decision, 2026-12-24).
- Not implemented yet: PDF export, weather warnings, yearly statistics, manual hike
  entry, account deletion and the privacy page.
- Not drawn: sign-up and password reset forms, manual hike form, date picker,
  privacy and sources pages.
- Inter stands in for the iOS system font.

## Image credits

The photographs are resized copies of the ones in `apps/mobile/assets/routes`, and
are cropped in the design and exports. Sources and full details are in
[that folder's README](../../../apps/mobile/assets/routes/README.md).

| File | Creator and work | License |
|---|---|---|
| `photo-lovrenska-jezera.jpg` | Mojpe, [Lovrenška jezera 2](https://commons.wikimedia.org/wiki/File:Lovren%C5%A1ka_jezera_2.jpg) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `photo-storzic.jpg` | JakobZ, [Storzhich Kalshki greben](https://commons.wikimedia.org/wiki/File:Storzhich_Kalshki_greben.jpg) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `photo-ojstrica.jpg` | Luka Peternel, [Lake Bled from Ojstrica](https://commons.wikimedia.org/wiki/File:Lake-Bled-from-Ojstrica-2021-Luka-Peternel.jpg) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `photo-piramida.jpg` | Jernej Furman, [Vineyard at Piramida Hill](https://commons.wikimedia.org/wiki/File:Vineyard_at_Piramida_Hill_in_Maribor_Slovenia.jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |

Route lines: © OpenStreetMap contributors (ODbL). Relief: EU-DEM, Copernicus;
Mapzen Terrain Tiles.
