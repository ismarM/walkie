# UI3 "Izvozi" verification (2026-12-24)

Specification: [UI3_IZVOZ_PDF.md](../product/UI3_IZVOZ_PDF.md). Status: automated checks pass; **iPhone and paper check pending**.
The screen has not been seen on a device yet. It needs a **new EAS development build** (three packages with native code).

## Commands run (branch `feat/izvoz-pdf`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `printmap:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 425 passed (417 before UI3) |
| `@walkie/api` tests | 125 passed (116 before) |
| mobile unit tests | 206 passed (193 before) |
| mobile UI tests | 302 passed (292 before), run in two halves |
| `npx expo install --check` | up to date |
| `npx expo export` for Android and iOS | both bundles built |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | not run: no `apps/mobile/.env` and no tunnel URL in this worktree; `npm run device` provides both |

## Real pages

The real page code and real map data were printed to PDF on Linux with WebKitGTK, the same engine family as on the iPhone but not the same version:

| Route | Pages | Note |
|---|---|---|
| Drežnica – Krn | 2 | map 1:20,000 |
| Stara Fužina – Koča pri Triglavskih jezerih | 3 | one landscape and one portrait map page |
| Log – Mangart, there and back | 3 | held route, shared mark "1/3" |

A4, no empty extra pages. Loading the maps took 2–4 s, drawing under 0.1 s, and the page is 1–3 MB. No Overpass request was made.

A live request for an area without prepared data (Brežice), one server at a time: `overpass.openstreetmap.fr` answered in 1.7 s with all
features; `overpass-api.de` could not be reached; `overpass.private.coffee` and `overpass.kumi.systems` answered 504. In these cases the relief still
arrived and the roads were reported as missing.

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `Export.ui` (Planner, Create, catalogue; saved and unsaved; close; hidden without packages, line or acknowledgement). The Android Back button is not tested |
| AC2 | `ui3-print-map.test.ts` (page layouts), `export-pages.test.ts` (route and points inside the maps, shared marks) |
| AC3 | `export-pages.test.ts` (times, gear, unknown values left out) |
| AC4 | `export-pages.test.ts`, `Export.ui` (also: switches load nothing again) |
| AC5 | `export-pages.test.ts`, `Export.ui` (roads, relief or both missing; retry asks only for what is missing) |
| AC6 | `export-pages.test.ts` (names with tags and quotes; no scripts, nothing loaded from elsewhere) |
| AC7 | `print-map.test.ts`; `Export.ui` checks what the app sends |
| AC8 | `export-pages.test.ts`, `Export.ui` |
| AC9 | `export-pages.test.ts` (ten points, 18 long gear items, long names); **iPhone pending** |
| AC10 | **iPhone and printer pending** |
| AC11 | `export-pages.test.ts` |
| AC12 | `ui3-print-map.test.ts` |
| AC13 | `printmap:check`, `print-map.test.ts` |
| AC14 | **person with the printed page pending** |

## Known limits

- **Own routes depend on public Overpass servers**, which often fail. Listing up to three in `OVERPASS_URL` (`apps/api/.env`) helps.
  List only servers with worldwide data: `overpass.osm.ch` has only Switzerland and answers with nothing, which counts as a failure.
- The map is as good as OpenStreetMap: paths that nobody has mapped are missing. The page says so.
- The preview needs a connection for the maps. A PDF that was already made does not.

## iPhone steps (new EAS development build, then `npm run device`)

1. Catalogue route → "Načrtuj pohod" → set a departure → "Izvozi". The preview shows the plan and the map pages. Zoom in.
2. Turn each switch off and on. Only that part changes.
3. "Shrani ali deli PDF" → Save to Files. The name is "Walkie – <plan>.pdf". Close the share menu once without choosing: no error.
4. Airplane mode → open the saved PDF. All pages and the map are there.
5. A route with several stops and a long name: nothing is cut off or overlaps on page 1.
6. Your own route from "Ustvari svojo pot" → "Izvozi". If roads are missing, there is a message and "Poskusi znova".
7. A held route: "Izvozi" appears only after "Razumem, vseeno načrtujem", and the warning is on the page.
8. Print the PDF at 100 %. Measure the scale bar with a ruler: at 1:25,000, 1 km is 4 cm.
9. Give the paper to somebody who does not know the route. At each junction they say which way to go.
10. Largest text size and VoiceOver on the "Izvozi načrt" screen.
