# UI5 — one route details screen

Status: **Approved 2026-12-27, with Walkie's times for the two verified trails. Merged as #51 (`efe084c`); iPhone check pending.**
Verification and iPhone steps: [UI5_VERIFICATION](../testing/UI5_VERIFICATION.md).
Baseline: `main` @ `c4c7f2f`. Design: [2 Odkrij](../design/openpencil/exports/2-odkrij.jpg) (fifth screen), approved 2026-12-24.
Builds on: [F6 verified trails](F6_VERIFIED_GPX.md), [F6b trail plans](F6B_CATALOGUE_TRAIL_PLANNING.md), [UI2](UI2_PRIPRAVA.md), [UI4](UI4_VSE_POTI.md).

## 1. Goal

Every route opens the same short screen with one button, "Načrtuj pohod". The plan uses **the line and figures that the screen shows**.

Today there are three screens. On the two photo routes with a verified trail, the screen shows the trail, but "Uredi pot" calculates a different
line between two points, with a different length and time.

## 2. Scope

| Part | Today | UI5 |
|---|---|---|
| Screens | photo route, catalogue route, "Poti s spleta" (gRPC) | one screen, three sources of data |
| Buttons | "Uredi pot", "Vreme in priprava", "Ogled v 3D", "Načrtuj pohod" … | "Načrtuj pohod" at the bottom, "3D" on the map |
| Lovrenška jezera, Storžič | planned as a new calculation | planned on their verified trail in "Priprava", also without a connection |
| Storžič | no measured ascent, profile or walking time | gets them (section 4) |
| Descriptions, checks, sources | on the page, in several folding parts | behind "Opis, viri in licence" |
| Weather and equipment on details | shown for a calculated plan | removed; they are in "Priprava" |

No change to the API, catalogue route files, the format of saved plans, Firestore rules or gRPC. No new packages and **no new iPhone build**.

**Not in UI5:** the 3D view itself, "Nova pot", new routes, and a verified trail for Ojstrica or Piramida.

## 3. The screen

### 3.1 Top to bottom
1. Photo, or the green header with contour lines for a route without one. Back, heart, name, area and difficulty. Without a difficulty: "Neocenjena".
2. **Razdalja · Vzpon · Čas hoje.** An unknown value is left out.
3. One line with the direction: "V eno smer · Lovrenc na Pohorju → Lovrenška jezera", or "Krožna pot".
4. One label: "Nepregledano" on every catalogue route, "Preverjena trasa" on a photo route with a verified trail. A tap on it explains what it means.
5. For the 15 held routes, the warning with the reason.
6. Map with the line and "3D". Under it the height profile with the lowest and highest point.
7. "Opis, viri in licence".
8. "Načrtuj pohod", always visible at the bottom. The tab bar is hidden on this screen, as in the design.

The design image has no parts 3–5. They stay because the time is one way and because nobody has checked the catalogue routes.

### 3.2 "Opis, viri in licence"
A sheet with: description, points along the way, start, figures from the published description, difficulty source, what was checked,
route, height and photo sources with their licences, and "Deli pot". Everything that is on today's screens is here.
The photo's author and licence, and the map data credit, also stay visible on the screen itself.

### 3.3 "Načrtuj pohod"

| Route | Opens |
|---|---|
| Catalogue route | "Priprava" on its line, as today |
| Lovrenška jezera, Storžič | **new:** "Priprava" on the verified trail |
| Piramida | the Planner with the two sourced points, as "Uredi pot" does today |
| Ojstrica | the Planner without points, as today; the screen says why |

- "Spremeni potek" in "Priprava" still makes a new calculation for those who want another way.
- Old saved plans for these routes open and work as before.
- "Priprava", "Moje poti" and the PDF say "Preverjena trasa" for these two, not "Nepregledano".

### 3.4 Map for Piramida and Ojstrica
Piramida shows an automatic calculation, labelled "Izračunana povezava", as today. Its figures at the top stay the published ones.
Ojstrica has no known start point, so there is no map, only a sentence.

### 3.5 Special states
- **Catalogue route still loading, or not opened before and offline:** name, figures and warnings come from the list at once. The map says that it is
  loading, or that a connection is needed, with "Poskusi znova". "Načrtuj pohod" waits for the route.
- **Withdrawn route or invalid data:** a message and Back.
- **"Poti s spleta":** loading, cancel, retry and "Odpri shranjeni opis" work as today.

## 4. Same figures everywhere

- For the two routes with a verified trail, the list, Home, details, "Priprava" and the PDF show the **measured** figures and Walkie's time.
  The published figures are in "Opis, viri in licence". Ojstrica and Piramida keep their published figures.
- **This changes UI4**, where all photo routes kept the published time:

| Route | Published | With UI5 |
|---|---|---|
| Lovrenška jezera | 10,4 km · 1.050 m · 3 h 35 min | 10,2 km · 1.053 m · 4 h 10 min |
| Storžič | 3,6 km · 1.015 m · 3 h 5 min | 3,5 km · 1.010 m · 2 h 45 min |

- **Storžič gets heights** from the official GURS 5 m model, which the catalogue already uses. The earlier 25 m model put the summit 66–77 m too low.
  Tested on 2026-12-27: summit 2,130 m (published 2,132 m), ascent 0.5 % below the published one, all checks pass. This closes F6 decision D13 for Storžič
  without the 1 m lidar.
- The printed map gets prepared roads and paths for both trails, so "Izvozi" does not depend on Overpass there.

## 5. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | All 122 routes and the gRPC routes open the same screen with the parts in 3.1; unknown values are left out | unit, UI |
| AC2 | "Nepregledano" is on every catalogue route, "Preverjena trasa" only on the two verified ones; held routes show the reason | unit, UI |
| AC3 | Length, ascent and time are the same in the list, on Home, in details, in "Priprava" and in the PDF, for every route with its own line | unit, UI |
| AC4 | "Načrtuj pohod" on Lovrenška jezera and Storžič plans exactly the verified line, with no route request, also offline | unit, UI |
| AC5 | Such a plan can be saved, reopened, exported and started; old saved plans still open | unit, UI |
| AC6 | Storžič passes every trail check with the new heights; the build repeats exactly | `trails:check` |
| AC7 | Piramida and Ojstrica open the Planner as today, with the same question before a plan is replaced | UI |
| AC8 | All descriptions, checks, sources and licences of the old screens are in the sheet and their links work; photo and map credits are visible without it | UI |
| AC9 | States in 3.5; figures are visible before a catalogue route has loaded | UI |
| AC10 | 3D shows the same line; only one native map runs at a time; Back returns to the same place | UI, iPhone |
| AC11 | "Načrtuj pohod" never covers content; large text, small screen and VoiceOver work | UI, iPhone |

## 6. Order of work

1. Heights for Storžič, and both trails as plannable lines with the same figures everywhere (AC3–AC6).
2. The shared screen and the sheet for the three sources.
3. "Načrtuj pohod", special states, prepared map data.
4. Remove the three old screens and the sample parts that no screen uses (demo reviews, weather and equipment).
5. `npm run verify` and the verification record, then the iPhone check.

Existing tests change only where this specification changes the behaviour. Each such change is listed in the verification record.
