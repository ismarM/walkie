# UI4 — "Vse poti": one place to find a route, and a simpler Home

Status: **Approved 2026-12-25. Merged as #50 (`c4c7f2f`); iPhone check pending.**
Verification: [UI4_VERIFICATION](../testing/UI4_VERIFICATION.md).
Baseline: `main` @ `04b678a`. Design: [2 Odkrij](../design/openpencil/exports/2-odkrij.jpg) (first four screens), approved 2026-12-24.
Builds on: [F6c catalogue](F6C_CATALOGUE_DISCOVERY.md), [F5P profile](F5P_ONBOARDING.md), [UI1](UI1_MOJE_POTI.md), [UI2](UI2_PRIPRAVA.md).

## 1. Goal

There is one list of routes and one search. Today there are four places to look: search on Home, "Prikaži vse" on Home,
"Raziskuj", and "Poti s spleta". Each finds different routes.

## 2. Scope

| Part | Today | UI4 |
|---|---|---|
| Search on Home | searches there, with its own result list | opens "Vse poti" with the keyboard up |
| "Raziskuj" | 118 catalogue routes; the 4 photo routes are missing | becomes "Vse poti" with all 122 |
| Filters | open inside the page, 7 groups | a sheet with 4 groups and a button that shows the count |
| List / map | switch above the filters | one round button at the bottom |
| Home | many sections, one below the other | next hike, one large route, "Predlogi zate" |
| "Priljubljene" on Home | filter | removed; it is "Moje poti" → "Shranjene" since UI1 |
| "Ustvari svojo pot" on Home | button | removed; it is "Moje poti" → "+ Nova pot" |
| "Poti s spleta" (gRPC) | button in Home's lists | moves to the bottom of "Profil", otherwise unchanged |

No change to the API, catalogue files, stored data, Firestore rules or gRPC. No new packages and **no new iPhone build**.

**Not in UI4:** one shared route details screen (three exist today), the 3D view, "Nova pot", and more routes or areas.

## 3. "Vse poti"

### 3.1 Top
- Back, the search field ("Pot, vrh ali kraj"), then "Filtri", "Blizu mene" and one removable chip per active filter.
- Search ignores case and č/š/ž, as today, and also finds the 4 photo routes. It works without a connection.

### 3.2 List
- One row: route line (or photo), name, `7,0 km · ↑ 140 m · ≈ 1 h 50 min`, "Nepregledano", heart. A tap opens the details.
- **"Nepregledano" stays on every catalogue row.** The design image leaves it out, but its notes require it.
- Values that are not known are left out: 5 catalogue routes have no measured height, so no ascent and no time.
- **Walking time is new in the list.** It was hidden while the estimate was unchecked. The current model passed its
  [check](../testing/F6B_DURATION_VALIDATION.md) on 91 routes, though narrowly (84 % of the times within ±25 %), and "Priprava" already uses it. The time is for the standard pace, one way (whole loop for a loop).
  Photo routes keep their published time. (Changed by [UI5](UI5_PODROBNOSTI_POTI.md): the two with a verified trail show measured figures and Walkie's time.)
- One line above the list: "Razdalje in časi so ocene v eno smer, pri krožnih poteh za cel krog."
- The reasons for a suggestion ("V tvoji regiji") stay on Home and are removed from the list.
- **Held routes** (15, for example with a T5–T6 section) are not listed at first, as today. Search finds them. The end of the list says
  "15 poti ne predlagamo" with "Pokaži". Such a row says why.

### 3.3 Order
Best match first when searching, nearest first with "Blizu mene", otherwise the order that fits the profile. The "Razvrsti" menu is removed.

### 3.4 "Filtri"
- **Območje**, **Dolžina** and **Zahtevnost** from the design, and also **Vzpon**. Several areas and difficulties can be chosen, one length and one ascent.
- Zahtevnost also has **"Neocenjena"**. Of the 103 catalogue routes listed at first, 55 have no difficulty in OpenStreetMap and only 4 are "Lahka".
- "Pokaži 12 poti" changes with every tap. With no match it says "Ni poti" and is disabled. "Počisti" clears the sheet.
- Closing with ✕, the background or Back changes nothing, as in the sheets of "Priprava".
- If a length or ascent filter hides routes because a value is unknown, the list says how many.
- Removed: destination type, only loops, "V moji regiji", and the radius for "Blizu mene".

### 3.5 "Blizu mene"
- Asks for the location only after the tap, once, and only on the phone. It is not stored or sent, as today.
- It sorts by straight-line distance to the start. A row shows "12 km od tebe". Routes farther away are not hidden.
- A photo route without a known start point comes last, without a distance.
- Without permission, with location off or outside Slovenia, the screen says why. "Odpri nastavitve" is offered when it helps.

### 3.6 Map
- The same results as the list. A button at the bottom changes between "Zemljevid" and "Seznam".
- Pins at the start points, in groups with a number when zoomed out. **New: the lines of routes that are not in a group are drawn too**, so
  after choosing an area it looks as in the design. The selected route is darker and thicker.
- A tap on a pin shows the same row as in the list. A tap on the row opens the details.
- A route without a known start point (Ojstrica) is not on the map, and the map says so.
- It stays the phone's own map; the drawn relief in the design is an illustration.
- Coming back from the details keeps the search, filters, list position, map view and selected route.

### 3.7 Special states
- **Loading:** the photo routes are shown at once, with a loading message under them.
- **Offline with a saved catalogue:** everything works, with "Prikazujem shranjene poti · posodobljeno …".
- **Offline without one:** the photo routes, then "Ni povezave" and "Poskusi znova".
- **No result:** "Ni najdenih poti." and "Počisti vse".

## 4. Home

1. Walkie and the search field.
2. The active hike if there is one, otherwise the next plan (name, day and time). A tap opens it. Without either there is no card.
3. One large photo route, the best match for the profile.
4. "Predlogi zate" with "Vse poti": a row that scrolls sideways, first the other photo routes, then up to 6 catalogue routes that fit the profile.
   Catalogue cards show the route line and "Nepregledano".

Removed: regional section, "Raziskuj" block with areas, "Za tebe iz kataloga", the collections, "Prilagodi predloge sebi" (it is in Profil) and the
sources list. Photo credits and licences stay on each photo route's details screen.

## 5. Other changes

- "Najdi pot" in "Moje poti" opens "Vse poti".
- Catalogue details show the walking time too. The text "Čas hoje še ne prikazujemo" is no longer true and is removed.
- **Added while building (not in the approved text):** the Planner always shows "Ustvari svojo pot" (or "Nadaljuj osnutek"). Without the
  button on Home the Create screen could not be reached after the Planner was used.
- One shared function makes one kind of list item from both sources, so the list, map, Home and "Shranjene" show the same figures.

## 6. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | All 122 routes can be found by name; č/š/ž and case do not matter | unit, UI |
| AC2 | Home search, "Vse poti" and "Najdi pot" open the same screen; Back returns | UI |
| AC3 | Rows: correct figures, unknown values left out, "Nepregledano" on every catalogue route | unit, UI |
| AC4 | The time equals the walking time "Priprava" shows for the same route, one way at the standard pace | unit |
| AC5 | Each filter and combination gives the right routes; the button's count equals the list; closing changes nothing | unit, UI |
| AC6 | Routes hidden because of an unknown value are counted on the screen | unit, UI |
| AC7 | Held routes appear only through search or "Pokaži", always with the reason, and never on Home | unit, UI |
| AC8 | "Blizu mene": asks only after the tap, sorts by distance, explains every failure, sends nothing | UI |
| AC9 | Map and list hold the same routes, except those without a start point, which are named | UI |
| AC10 | Coming back from the details keeps search, filters, list position and map view | UI, iPhone |
| AC11 | Loading, offline with and without a saved catalogue, and no result look as in 3.7 | UI |
| AC12 | Home shows only the four parts in section 4; the next plan is the same as in "Moje poti" | UI |
| AC13 | "Poti s spleta" opens from Profil and all four gRPC actions still work | UI |
| AC14 | The map moves smoothly with all lines visible; large text and VoiceOver work | iPhone |

## 7. Order of work

1. Shared list items, search, filters, order and time (AC1, AC3–AC7).
2. "Vse poti": list, filter sheet, "Blizu mene" and special states.
3. Map with lines.
4. Home, Profil and the other changes; remove the old parts.
5. `npm run verify` and the verification record, then the iPhone check.

Existing tests of "Raziskuj" and Home change only where this specification changes the behaviour. Each such change is listed in the verification record.
