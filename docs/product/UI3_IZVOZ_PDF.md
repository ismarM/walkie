# UI3 — "Izvozi": the plan as an A4 PDF

Status: **Approved 2026-12-24 (second version, with roads and paths). Implemented on `feat/izvoz-pdf`; iPhone and print check pending.**
Verification: [UI3_VERIFICATION](../testing/UI3_VERIFICATION.md).
Baseline: `main` @ `1452b3d`. Design: [3 Načrtuj](../design/openpencil/exports/3-nacrtuj.jpg) ("Izvozi načrt" and the A4 page).
Covers FR-10 in the [PRD](../PRD.md) and M6 in the [development plan](../DEVELOPMENT_PLAN.md). Builds on [UI2](UI2_PRIPRAVA.md).

## 1. Goal

A printout that still helps when the phone is empty or has no signal: **a reader who has only the paper can see where to
go at every junction**, when to be where, and what to pack.

## 2. Scope

| Part | UI3 |
|---|---|
| "Priprava" | "Izvozi" in the bottom bar, for all three plan kinds, saved or not |
| "Izvozi načrt" screen | preview of the page, three switches, "Shrani ali deli PDF" |
| PDF | A4: one plan page, then the detailed map on one or more pages |
| API | one new endpoint that returns the map of an area: relief, roads, paths, signposts, names |
| Catalogue | map data for all 118 routes, prepared in advance |

**Not in UI3:** GPX export, export of completed hikes, written turn-by-turn directions, offline maps in the app (F8).

## 3. The map

### 3.1 Why not a picture of the map in the app

| Source | Result |
|---|---|
| Apple Maps (the app's map on iPhone) | Not usable. The [Apple agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/), Attachment 6, 2.3 and 2.5, forbids derivative works and allows storage only "on a temporary and limited basis" |
| OpenStreetMap standard tiles | Not usable. The [tile policy](https://operations.osmfoundation.org/policies/tiles/) forbids offline use |
| Terrain Tiles (Mapzen, on AWS) | Usable with [credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Heights for the relief and contour lines |
| OpenStreetMap **data** (not its ready-made tiles) | Usable under the [ODbL](https://www.openstreetmap.org/copyright) with credits. Roads, paths, signposts, water, forest, buildings |

So Walkie draws its own map from the last two.

It is a drawn picture with credits. It does not change the "unverified" status in
[F8](F8_DATA_SOURCES.md), which is about handing out the tiles themselves for offline use.

### 3.2 What it shows

![Sample made from the real catalogue route Drežnica – Krn](../design/pdf-map-sample.jpg)

- **The planned route** as a wide, see-through band with direction arrows, a mark at every kilometre and the numbered points of the plan. The path under it stays visible. Points at the same place share one mark ("1/4").
- **Everything the route meets:** roads, tracks, marked hiking trails and other paths, each with its own line style, so every mapped junction can be recognised.
- **Things to check your position by:** signposts, huts, peaks, passes, streams, lakes, buildings, forest edge, cliffs, village names, contour lines with heights.
- **Useful near the route:** parking and drinking water or springs.
- A legend, a scale bar, the contour interval and the credits. North is up.
- Names that would overlap are left out; the route, its marks and signposts win. Business names are not shown.
- "Markirana pot" means the path belongs to a hiking route in OpenStreetMap. The page says the map can be incomplete or out of date.

### 3.3 Scale and pages

- The detailed map is never smaller than **1:25,000** (1 cm = 250 m), the usual scale for hiking maps.
- If the route does not fit on one page at that scale, it continues on the next one. Pages overlap, are numbered, and show where the next one starts. A page may be landscape.
- Measured with the 118 catalogue routes: 101 need one map page, 16 need two, 1 needs three.
- Limit: six map pages. A longer route uses a smaller scale and the page says so.

### 3.4 Where the data comes from

| Route | Source |
|---|---|
| Catalogue | Prepared by a script and stored with the catalogue, so it does not depend on another server. 4.5 MB for all routes ([details](../../catalogue/print-map/README.md)) |
| Own route or changed plan | The API asks Overpass, as it already does for points of interest, tries the configured servers in turn and keeps the result in memory |

On 2026-12-24 four of five public Overpass servers failed while the sample was made. For own routes this will happen sometimes.

### 3.5 When something is missing

- **Roads and paths cannot be loaded:** the screen says "Poti in cest ni bilo mogoče naložiti" and offers "Poskusi znova". Export is still possible, but the page then says in a clear box: "Na zemljevidu ni drugih poti in cest. Ni dovolj za orientacijo."
- **Relief cannot be loaded:** roads and paths are still drawn, on a plain background, and the page says "Zemljevid brez reliefa".
- Nothing is ever drawn that is not in the data.

## 4. The pages

Page 1, top to bottom:

1. Plan name, area if known, date and departure, Walkie logo. A catalogue route without a reviewed difficulty shows "Nepregledano". A held route also shows its warning.
2. A small map of the whole route.
3. Distance, ascent, walking time with breaks, and highest point.
4. Timeline: number, time, point, height, break. Beside it the height profile.
5. "Oprema": the same list as on "Priprava", with empty boxes to tick by hand.
6. "Časi so ocene. Pot se lahko razlikuje od poti na terenu. V sili pokliči 112." Then the export date and credits.

After it: the detailed map pages (3.3), each with the plan name, legend, scale and credits.

Rules:
- The page uses `preparePlan`, like the screen, so times and gear cannot differ.
- Unknown values are left out, never estimated. The profile, point heights and highest point exist only for catalogue routes with measured heights.
- Without a departure there are no clock times. Without a time model there is no duration.
- There is no weather on the page, as in the design, because a forecast goes out of date. If the gear list used one, the page names Open-Meteo and the forecast's time.
- Ten points, the longest gear list and long names must still fit on page 1.

## 5. The app

- **"Izvozi" in "Priprava"** stands left of "Začni pohod". While "Shrani" is also shown, "Izvozi" becomes a small icon button in the same place.
  A held route needs "Razumem, vseeno načrtujem" first, as today.
- **Switches:** "Višinski profil", "Časovnica in postanki", "Seznam opreme". All on at first. The detailed map is always included. A switch without data is not shown.
- **"Shrani ali deli PDF"** makes the file and opens the phone's share menu: Files, Mail, AirPrint and others.
  The file name is "Walkie – <plan name>.pdf". Walkie does not keep a copy.
- Closing the share menu is not an error. If making the PDF fails, the screen says so and offers another try.
- The preview shows exactly the pages that go into the PDF. Its content can also be read with VoiceOver.

## 6. API: `POST /api/hikes/map-area`

- Request: the map's bounding box and picture size. **The route, name and plan are not sent.**
- Response: the relief picture, contour interval, simplified lines and areas from OpenStreetMap, signposts and names, credits. Relief and roads each say whether they are available.
- The app draws the lines and the route over the relief, so the route itself stays on the phone.
- Limits: Slovenia with a margin, a maximum area, tile count and answer size, fixed picture sizes, timeouts, a request limit and a small memory cache.
- Node's built-in `zlib` reads and writes the pictures, so the API gets no new dependency. Checked with real tiles on 2026-12-24.

## 7. New packages and build

| Package (version for Expo SDK 58) | Why |
|---|---|
| `expo-print` 58.0.x | makes the PDF from the page |
| `expo-sharing` 58.0.x | opens the share menu |
| `react-native-webview` 14.0.1 | shows the preview from the same page, so the layout exists only once |

They contain native code, so **a new iPhone development build is needed**. In an older build the app must keep working;
"Izvozi" is then hidden.

## 8. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | "Izvozi" opens for all three plan kinds, saved or not; Back returns; hidden in a build without the packages | UI |
| AC2 | The whole route and all points lie inside the map for short, long, north–south, loop and return routes | unit |
| AC3 | Times, distances and gear equal "Priprava"; missing data is left out | unit |
| AC4 | Switches change the page; one without data is not shown | unit, UI |
| AC5 | Without roads or without relief the export still works, and the screen and page say so as in 3.5 | unit, UI |
| AC6 | Plan and place names cannot inject HTML into the page | unit |
| AC7 | API: validation, limits, timeout, broken tile, cache; the route is not in the request | API |
| AC8 | Credits, "Nepregledano", held-route warning and the safety line are on the page and cannot be switched off | unit |
| AC9 | Longest content fits on page 1 | iPhone |
| AC10 | The PDF opens in airplane mode and prints readably | iPhone |
| AC11 | Roads, tracks, marked trails, other paths and signposts are drawn in different styles and explained in the legend; the route does not hide the path under it | unit |
| AC12 | Map pages are 1:25,000 or larger up to the limit, overlap, and together contain the whole route | unit |
| AC13 | All catalogue routes have map data, and their export makes no Overpass call | catalogue check, API |
| AC14 | A person who does not know the route can say at each junction, from the paper alone, which way to go | iPhone, print |

## 9. Order of work

1. Map data: reading OpenStreetMap data, the script for the catalogue, the relief and the endpoint (AC7, AC13).
2. The pages as pure functions: map pages, drawing, content (AC2–AC4, AC6, AC8, AC11, AC12).
3. Packages, the "Izvozi načrt" screen and the button (AC1, AC5).
4. `npm run verify`, new development build, iPhone and print check (AC9, AC10, AC14).
