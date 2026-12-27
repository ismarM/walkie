# UI2 — One "Priprava" screen

Status: **Approved by the user on 2026-12-24 (weather warnings, "Zemljevid", no sun or cloud symbols, "Shrani" in the bottom bar). Implemented; iPhone check pending. The Planner parts are replaced by [UI6](UI6_NOVA_POT.md).**
Verification: [UI2_VERIFICATION.md](../testing/UI2_VERIFICATION.md).
Baseline: `main` @ `7b58a55`. Design: [3 Načrtuj](../design/openpencil/exports/3-nacrtuj.jpg) ("Priprava" and "Odmori na poti").
Builds on: [F5R checklist rules](F5R_DETERMINISTIC_PREPARATION.md), [F5 schedule and forecast](F5_SMART_PREPARATION.md),
[F6b trail plans](F6B_CATALOGUE_TRAIL_PLANNING.md), [F7 hikes](F7_LIVE_GPS_NAVIGATION.md), [UI1](UI1_MOJE_POTI.md).

## 1. Goal

One screen that answers: when do I leave, what weather will I meet, what do I pack. Today the same panel lives in three
places: a screen behind the Planner, a card inside Create, and a section inside the long trail plan screen.

## 2. Scope

| Part | Today | UI2 |
|---|---|---|
| Planner route | separate preparation screen | "Priprava" |
| Create route | panel inside the editor | button "Priprava" in the editor opens the screen |
| Catalogue route | long "trail plan" screen | "Priprava", with the direction in the schedule card and stops in a sheet |
| Date, time, pace | text fields in the panel | one sheet behind "Spremeni" |
| Breaks | steppers in Create; trail breaks can only be removed | one sheet, "Odmori na poti", for both |
| Rain and wind | values only | amber values and one warning card |
| Plan in "Moje poti" | "Odpri" | "Priprava 6/9" |

Routing, the API, stored plan formats, Firestore rules and hike tracking do not change. No new dependencies.

**Not in UI2**
- "Izvozi" (PDF). It is the next step, and it needs a new dependency and a new development build. The button is not shown until then. (Added in [UI3](UI3_IZVOZ_PDF.md).)
- Merging the Planner and Create, and the daily weather and POI sections under a Planner result ("Nova pot" step).
- Weather symbols for sun and cloud. The API returns only temperature, rain chance and wind (§3.4).
- A calendar view for the date. The design does not draw one (§3.3).

## 3. Behaviour

### 3.1 Navigation
- `preparation` takes the plan it shows: `planner` (with the plan revision, as today), `create`, or `trail` (with the
  route ID). `trailPlan` is removed. Any other parameter is rejected.
- If the plan no longer exists, the app leaves the screen, as today.
- It opens from the Planner result, Create, Route Details and "Moje poti". Back returns to the previous screen.
- In "Moje poti", a card or row opens "Priprava". "…" gains "Uredi pot" for Planner and Create plans.
  Opening still asks before it replaces unfinished work.

### 3.2 Layout, top to bottom
1. Header: back, "Priprava na pohod", plan name, and "Nepregledano" for a catalogue route without a reviewed difficulty.
2. Schedule card: date with "Spremeni", then departure → duration → arrival. Below it, one line with sunset at the finish.
3. Notices that matter now: weather warning (§3.4), then schedule warnings such as arrival after sunset.
4. "Vreme ob poti".
5. "Oprema n/m".
6. "Viri in omejitve", closed. The approximate-time explanation and data sources move here.
7. Bottom bar: "Začni pohod". If the plan is unsaved or changed, "Shrani" stands beside it.

For a catalogue route, the schedule card also has "Smer" (one way or there and back). The notices for a held, withdrawn
or updated route stay above the schedule card. A held route still needs "Razumem, vseeno načrtujem" first.

### 3.3 Schedule and breaks
- "Spremeni" opens a sheet: the next 7 days as buttons, "Drug datum" with a text field, the time, and the pace.
  "Potrdi" applies all of it together. Closing the sheet changes nothing.
- The rules for time zones, clock changes and departures in the past stay as in F5.
- "Razpoložljivi čas" moves into this sheet as an optional field. Its warning stays.
- "Dodaj odmor" opens "Odmori na poti": each intermediate point with its distance, − and + in 5-minute steps (0–240),
  and "Shrani". For a catalogue route the sheet also adds and removes stops, as today, and sets the break at the turning point.
- A Planner route has only a start and a finish, so it has no "Dodaj odmor".
- Without a departure, the card says "Izberi dan in uro" and shows the walking time only.
- A route without a validated time model shows no departure, arrival or weather, and says why. Sunrise and sunset stay available.

### 3.4 Weather
- Each row shows arrival time, place, elevation, °C, rain chance and wind. Elevation appears only where it was measured
  (catalogue routes). It is never estimated.
- **Rain of 60 % or more, or wind of 50 km/h or more,** is amber and has a warning icon and text, not only colour.
  The number shown decides, so a displayed 60 % always counts.
- One warning card names the first affected point for rain and the windiest point for wind, for example
  "Možen dež okoli 11.20 (65 %)" and "Močan veter na cilju (55 km/h)".
- Other rows have a drop icon from 30 % rain and a wind icon from 30 km/h (the F5R limits). Otherwise there is no symbol.
- No warning card never reads as "safe". With a partial forecast, the section says how many points are known.
- Source and time stay visible: "Open-Meteo ob 9.38". Rules for old and outdated forecasts, "Osveži", and no automatic
  refresh on opening stay as in F5. An outdated forecast gives no warnings.
- For a date beyond the forecast: "Napoved bo na voljo približno 6 dni pred pohodom."

### 3.5 Checklist
- One flat list in the order of the F5R rules. A tap ticks an item. An info button shows why it is on the list.
- One new item, **"Zemljevid"**, is on every list, as in the approved design. This adds the rule ID `map` to F5R.
- Labels become shorter, as in the design. The full text moves behind the info button. Limits and reasons do not change.
- The line "Previdni predlogi, ne zagotovilo varnosti." stays under the list.
- Ticks stay on this device and follow the saved plan, as today.

### 3.6 "Priprava n/m" in "Moje poti"
- The number is computed on the device from the stored plan, its stored forecast and the ticks. No network request.
- It must equal the number on the "Priprava" screen for the same plan. If it cannot be computed, the button says "Priprava".

### 3.7 Saving
- Changes are saved only with "Shrani". The rules of F2, F3 and F6b for copies, conflicts and deleted plans do not change.
- An unsaved plan can still start a hike, as in F7.

### 3.8 Loading, error and offline states
A failed forecast keeps the schedule, checklist and inputs, and offers "Poskusi znova". Offline, a saved plan opens with
its stored forecast and that forecast's age. Nothing is invented for missing values.

### 3.9 Accessibility
Targets are at least 48 pt. Ticks use the `checkbox` role. Each weather row reads as one sentence, including "opozorilo"
where it applies. Sheets can be closed without a gesture. Text wraps at 200 % size.

## 4. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | All three plan kinds open the same screen; Back, invalid parameters and a removed plan follow §3.1 | navigation, App UI |
| AC2 | The old panels in Create and the trail plan screen are gone, and every function they had is reachable | UI |
| AC3 | The schedule sheet applies all changes or none; time zone, clock-change and past-date cases still pass | UI, existing tests |
| AC4 | Breaks change arrival times for Create and catalogue routes; limits hold; the Planner has no break button | unit, UI |
| AC5 | Warnings at 59/60 % and 49/50 km/h, rounding, partial, missing and outdated forecasts | unit |
| AC6 | Amber values also have an icon and text; no warning card for calm weather; no wording that promises safety | UI |
| AC7 | "Zemljevid" is on every list; other F5R rules give the same items as before; old ticks load | unit |
| AC8 | "Priprava n/m" equals the screen's number for every plan kind, with and without a forecast, with no request | unit, UI |
| AC9 | "Nepregledano", held, withdrawn, updated and no-time-model cases behave as in F6b | existing tests, moved |
| AC10 | Saving, conflicts and starting a hike behave as today for all three kinds | existing tests, moved |
| AC11 | Existing stored plans open without migration | unit |

Tests that reach preparation through the old panels change their path, because this specification moves it. Their other
assertions stay, except the texts and layout that §3 changes.

## 5. Order of work

1. Pure functions: weather warnings, the "Zemljevid" rule, and the count for a stored plan (AC5, AC7, AC8).
2. The new screen for the Planner, then Create (AC1–AC4, AC6).
3. Catalogue routes, and removal of the trail plan screen (AC2, AC9, AC10).
4. "Priprava n/m" in "Moje poti" (AC8, AC11), then `npm run verify` and an iPhone check with `npm run device`.
