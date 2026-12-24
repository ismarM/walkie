# F6b — Catalogue Trail Planning & Preparation

Status: **rev. 2 (2026-12-08): decisions approved by the user, F6b-0…3 implemented on a draft PR (not merged; iPhone review pending). ETAs are OFF: model v1 failed the independent validation (§8, [F6B_DURATION_VALIDATION](../testing/F6B_DURATION_VALIDATION.md)).**
Verification and iPhone steps: [F6B_VERIFICATION](../testing/F6B_VERIFICATION.md).
Since [UI2](UI2_PRIPRAVA.md) (2026-12-24) a catalogue plan uses the shared "Priprava" screen; the separate trail plan screen is gone. The rules below still apply.
Since [UI4](UI4_VSE_POTI.md) (2026-12-25) the walking time of the validated model is also shown in lists and route details; the file's own `estimate` is still never shown.

### Rev. 2 — what the user decided and what changed
- **Approved:** D1 and D5–D14 as recommended ("with appropriate safeguards for difficult routes, return trips and saved-plan compatibility").
- **D2 changed:** Walkie must **estimate duration automatically** (distance, ascent, descent, terrain, the hiker's pace). **No manual duration entry**, not even as a fallback. Unvalidated numbers are never presented as reliable; estimates are labelled with their uncertainty.
- **D3 changed:** validation uses **published Slovenian times** that were not used for calibration; the sources are found by us. Own field recordings are optional.
- **D4 (as amended by round 3):** the whole-trip total of the model in use (now `walkie-additive` v2: 12 min/km + 12 min/100 m up + 5 min/100 m down, 5-minute steps) is allocated to legs in proportion to each leg's own additive time; original text: whole-trip DIN × 0.75 allocated to legs proportionally (the total does not depend on stops). The user asked that the **validated** model feed ETAs, rest stops, weather along the route and preparation: that stays true, and it is why those parts are switched off until a model passes.
- **If the model fails:** investigate alternatives and report the evidence instead of adding manual entry (done: [§5 of the validation report](../testing/F6B_DURATION_VALIDATION.md)).
- **Outcome:** v1 **failed** narrowly on 40 routes (median −5.1 % vs ±5 %; gentle −15.9 % vs ±15 %). A v2 additive model, frozen on those routes, **passed** on a fresh set of 91 routes (validation report §6c.1) and is the model in use; v1 is retained only in the evidence trail and schema.
- **Implemented from this spec:** §6 contracts, §7.1 model + leg allocation (fail-closed flag), §9 rest stops from key points **and F4 POI candidates** ("Poišči koče in vodne vire ob poti": the one-way line goes to the existing endpoint; only POIs that project onto the line within 75 m can become stops; offline the key points still work), §7.2/D7 measured waypoint elevation passed to Open-Meteo, §7.3/D13 sunrise/sunset card (`POST /api/hikes/daylight`), §10 saved variant, §11 "Spremeni potek", §12 offline behaviour, AC1–AC14 (the development preview switch of the first implementation is removed: timing is on). **D7 spike result (2026-12-08, live Open-Meteo, one request each with and without `elevation`):** Open-Meteo's default is its own grid-cell height, which is badly wrong at alpine points: Krn 1143 m vs 2244 m measured (temperature at noon 3.3 °C vs −1.2 °C), Vršič +93 m, Triglav −70 m. **Decision: pass the measured elevation** (`waypoints[i].elevationMeters`, catalogue trails only; ORS requests are unchanged). **Round 3 (2026-12-08): the frozen additive model `walkie-additive` v2 passed the pre-registered gate on 91 independent routes (median +4.8 %, 84 % within ±25 %; thin margin, see the validation report §6c.1), so ETAs, the weather timeline and time-based packing rules are ON for catalogue trails, with the accuracy stated in the workspace.** v1 (`walkie-din33466`) stays in the schema only so older payloads parse. Nothing from the F6b list is unimplemented.
Builds on: [F6 verified trails](F6_VERIFIED_GPX.md) (§6–§8 already sketched "trail plan mode"; this document supersedes them for catalogue routes),
[F6C catalogue](F6C_CATALOGUE_DISCOVERY.md) (C0–C5 merged), [F5 schedule and forecast](F5_SMART_PREPARATION.md), [F5R deterministic preparation](F5R_DETERMINISTIC_PREPARATION.md),
[F4 stops](F4_POI_STOPS.md), [F2 saved plans](F2_SAVED_PLANS.md). Roadmap: [ROADMAP.md](ROADMAP.md).
Constraints (user, 2026-12-08): no generative AI, no social features, no C6, preserve the F5P design direction, no unnecessary UI complexity, no unvalidated walking
times used for ETAs, compatibility with ORS planning and offline catalogue caching. Implementation approved on 2026-12-08 in focused phases; merge only after the user's iPhone review.

## 1. Goal

A hiker picks a route from the catalogue and uses **its own measured line** to plan the day, prepare for it and save it:

1. "Načrtuj pohod" on catalogue Route Details opens a plan for exactly that line. No ORS routing, ever, for this plan.
2. The hiker chooses a date, a departure time and a pace, optionally "tja in nazaj", and optionally rest stops on the trail.
3. Walkie shows ETAs (when the time model is validated), hourly weather at the ETAs along the route, sunrise/sunset warnings, and the existing deterministic
   packing list with the reasons for each item.
4. The plan is saved with **its own copy of the geometry**, so it reopens the same way even if the catalogue changes or the device is offline.

The honest limits are part of the feature: the route is "Nepregledano" until a person signs its batch; elevation or time can be missing; the time model is not yet validated.

## 2. What exists and what F6b reuses (inspected at `5ecde0e`)

| Piece | Today | F6b |
|---|---|---|
| Catalogue route detail | `RouteDetail`: `[lon, lat, ele]` line (≤ 3993 vertices), elevation profile, key points with distance along the line, measured ascent/descent, difficulty, `holds`, provenance, `contentHash`, `status: unreviewed` | The source of the plan's geometry; copied into the plan |
| Selected route | `SelectedRouteSnapshot` (F5): ordered waypoints (2–10) with time zones, one leg per pair with distance and nullable duration, stats, stops; `geometryOrigin: 'ors' \| 'verified-gpx'`; fingerprint of the exact line. The forecast API and the checklist read **only this snapshot** | Extended additively with a catalogue origin (§6) |
| Schedule | `computeSchedule`: pure, per-leg provider seconds × pace factor (×1.25 / 1.0 / ×0.85), stop breaks, time zones; `no_timing_model` when a leg has no duration | Unchanged; legs get Walkie-model seconds, or `null` while the model is not validated |
| Forecast | `POST /api/hikes/forecast`: Open-Meteo hourly at each waypoint's ETA, sunrise/sunset, freshness; never calls the router | Unchanged endpoint; accepts the new origin; weather points chosen per §7 |
| Checklist | `buildPreparationChecklist` (F5R): fixed rules over ascent, elapsed time, stops, forecast; notes `NO_TIMING`, `NO_ELEVATION`, `NO_FORECAST`, … | Unchanged rules; new origin text in "Viri in omejitve" |
| Stops | F4: breaks (5-minute steps) on intermediate waypoints; POI discovery `POST /api/hikes/pois` on a line ≤ 3993 vertices, ≤ 100 km | Stops projected **onto the trail** without rerouting (§9) |
| Saved plans | `SavedPlanSchema`: `geometrySource: 'openrouteservice'` with ORS `request`/`results`; ≤ 350 000 characters per record; per-account cloud records and local cache | New variant `'catalogue-trail'` (§10); old records parse unchanged |
| Catalogue cache | Device file cache, verified by hash; opened routes work offline | Opening the plan needs only the already-loaded detail; saved plans do not need the cache at all |
| ORS planning | Planner (two points) and Create (via points) | Untouched. "Spremeni potek" converts a trail plan into a Create draft (§11) |
| Walking time | `estimate` (DIN 33466 × 0.75, `provisional: true`) in the catalogue files; **not shown anywhere in the app**; gate `npm run catalogue:validate-duration` with an empty reference set | Used for ETAs only after validation (§8) |

## 3. Principles

1. **One authoritative line.** The plan's geometry is the catalogue line at save time. Nothing is re-routed, simplified further, merged with published figures or replaced silently.
2. **Say what it is.** A catalogue trail plan is "Pot iz kataloga · Nepregledano". The word "preverjena" is reserved for `verified-gpx` / reviewed routes and never appears here.
3. **No invented numbers.** Missing elevation → no ascent, no time. Time model not validated → no ETAs. A missing figure shows a reason, never a substitute.
4. **Conservative guidance.** The packing list keeps its F5R wording ("smernice, ne zagotovilo varnosti"). F6b adds no new packing item, because no evidence-based rule for catalogue difficulty exists.
5. **Deterministic and offline-first.** Geometry, schedule, packing and saving are pure local computation; only the forecast and POI discovery need the network, and both degrade to the existing offline states.
6. **Small surface.** One new workspace, one new saved-plan variant, one additive snapshot field; no new tab, no new endpoint, no new native dependency.

## 4. User flow

1. **Route Details** (catalogue): below the figures and map, one primary button **"Načrtuj pohod"** (it replaces today's line "Priprava na pohod … bosta na voljo v naslednji različici").
   The route must be loaded (Details already requires that), so the button works offline.
2. **Trail plan workspace** ("Načrt pohoda", a screen in the Home stack like Raziskuj; the bottom tabs stay as they are; the existing draft-retention pattern of Create applies):
   - Header: route name, area, "Pot iz kataloga · Nepregledano", difficulty badge, measured distance and ascent (or the reason they are missing).
   - **Kdaj**: date (existing control, local calendar date), departure time, pace (profile seed per F5P, per-hike override).
   - **Pot**: "Samo tja" / "Tja in nazaj" (hidden for loops; hidden when the route has no usable end point). With "tja in nazaj" an optional break at the turn-around.
   - **Postanki** (optional): "Dodaj postanek" lists the route's key points (hut, saddle, lake, …) and F4 POI candidates near the line; a chosen stop gets a break (5-minute steps).
     No more than 7 stops fit (§6.4).
   - **Časovnica**: ETA at start, stops, turn-around and end, with "≈", elapsed time and completion; sunrise/sunset warnings; hourly weather at those points; offline and stale states as in F5.
   - Actions: **Shrani načrt**, **Priprava** (opens the existing Preparation screen with the checklist), **Spremeni potek** (§11).
3. **Preparation**: the existing screen, fed by the new snapshot. Origin line: "Pot iz kataloga (nepregledana), izmerjena črta; čas je ocena" (when timed).
4. **Moje poti**: a saved trail plan shows the same badge and reopens in the workspace with its own geometry.
5. **Home/Raziskuj/Details**: unchanged except the button above and, for saved plans of a route, no new surface.

The screen follows the F5P cards (radii, spacing, forest/leaf accents, overline kickers, one primary action). It is a form plus a result card, not a map editor. A small non-interactive map card shows the line, the stops and the weather points; panning and editing points are not offered.

## 5. Handling of unreviewed routes, holds, missing elevation and missing duration

| Case | Behaviour |
|---|---|
| Route is `unreviewed` (all 118 today) | Non-blocking: the chip "Nepregledano" stays on the workspace, the timeline card, Preparation and Moje poti; the existing explanation text ("sestavljena samodejno … ni nujno varna, odprta ali prehodna") is one tap away. No blocking modal for ordinary routes |
| Route has a **hold** (`road-heavy`, `very-difficult`, `review-flag`) | Planning is allowed, **after one explicit acknowledgement** sheet that names the reason (decision D5). The chip carries the reason; held routes are never suggested by Walkie |
| Elevation missing (5 routes) | Geometry, distance, stops and saving work. No ascent, no profile, no time model → schedule `no_timing_model`; Preparation shows `NO_TIMING` and `NO_ELEVATION` (existing notes). The workspace says why ("Brez izmerjenih višin časa ne računamo") and still offers the date, stops and packing list |
| Time model not validated (today for every route) | Schedule is `no_timing_model`; nothing in the UI shows or implies an ETA; stops and breaks are listed; weather for the timeline is not requested. This is the **shipped state until §8 passes** (D2) |
| Difficulty `unknown` | "Neocenjena", never treated as easy; no packing rule uses difficulty |
| Loop | One-way only; "tja in nazaj" hidden; end ≈ start |
| Route withdrawn or changed in a later catalogue | The saved plan keeps its copy (§10) |
| Catalogue not loaded and the detail never opened | The button is not available; the existing "needs a connection" state applies |

## 6. Domain and contracts (`packages/shared`)

### 6.1 Origin vocabulary

| `geometryOrigin` | Meaning | UI name |
|---|---|---|
| `ors` | ORS calculation through user/preset points | Izračunana povezava (unchanged) |
| `verified-gpx` | F6 verified trail (editorial routes with a bundled trail) | Preverjena trasa (unchanged, not extended here) |
| **`catalogue-osm`** (new) | The catalogue line of a route, unchanged, optionally with its exact reverse for the return | Pot iz kataloga · Nepregledano |

`matchStatus` for `catalogue-osm` is always `not_verified` (never `verified`; an existing refine already forbids `verified` outside `verified-gpx`). The snapshot gains
`catalogue: {routeId, catalogueVersion, relationVersion, contentHash}` (required for `catalogue-osm`, absent otherwise); `publishedRouteId` stays the editorial id (null here).

### 6.2 Snapshot additions (additive)

- `stats.statsSource` gains `'catalogue-geometry'`; refine: `catalogue-osm` ⇔ `catalogue-geometry`.
- `durationModel: {id: 'ors'} | {id: 'walkie-din33466', version: 1, calibration: 0.75} | null` (as proposed in F6 §6.3). `null` with all leg durations `null` while the model is not validated or elevation is missing. `ors` routes carry `{id: 'ors'}`; `catalogue-osm` never carries `ors`.
- The fingerprint input adds the origin, the catalogue `contentHash`, the direction and the model id/version, so changing any of them outdates the schedule, forecast and advice (F5 R8).
- Waypoints: start, optional highest point (§7), stops, optional turn-around, end — between 2 and 10 as today. Legs split the line at those points by distance along the line; leg distances sum to the route distance (existing refine).
- Version: the field is optional with a default, so the forecast request stays at `schemaVersion: 2` if possible; otherwise it moves to 3 with the API deployed first (D12).

### 6.3 The route copy

`CatalogueTrailCopy` = `{routeId, catalogueVersion, contentHash, name, area, homeRegion, difficulty, status, holds, geometry: [lon, lat, ele | null][] (2–3993), profile | null, keyPoints[], stats, provenance (OSM relation + version + snapshot date, licences, attributions), copiedAt}`.
It is the detail record minus fields the plan does not need (checks, description). It is validated by the same Zod schema as the catalogue detail plus bounds.

### 6.4 Limits

- At most 10 waypoints (existing schedule/forecast bound): start + end + turn-around (if any) + highest point (if any) + stops ⇒ **≤ 6 stops** with both optional points, ≤ 8 without.
- Out-and-back sends the **one-way** line to POI discovery (≤ 3993 vertices, < 100 km); the return is derived locally.
- Catalogue routes are 1–35 km, so an out-and-back is ≤ 70 km and well below the 24 h cap for realistic speeds; `exceeds_one_day` still applies.
- Time zone: every catalogue route starts in Slovenia, so waypoints use `Europe/Ljubljana`; a test asserts that every committed route start lies in a point set that resolves to that zone with the API's resolver.

## 7. Timing, weather and the highest point

### 7.1 Model `walkie-additive` v2 (validated, §8; the text below describes v1, which failed, and the mechanism is unchanged: total once, allocated by each leg's own model time)

- Whole-trip time: DIN 33466 (4 km level per hour; 300 m up per hour; 500 m down per hour; larger of horizontal/vertical time plus half the smaller) × the global calibration 0.75 (F6C DC7), rounded to 5 minutes.
  Ascent and descent come from the committed smoothed profile (75 m smoothing, 10 m threshold), the same numbers the catalogue shows.
- **Why proportional allocation:** the DIN combination is not additive, so splitting the route at stops and summing per-leg DIN would change the total depending on where the hiker rests. Instead the **total is computed once for the whole trip**
  (this is what is validated) and then **allocated to legs in proportion to each leg's own DIN time**. Moving a stop never changes the total.
- Out-and-back: the outbound and the return are two trips (ascent and descent swap on the return); total = sum; the turn-around break is separate.
- Pace presets apply on top exactly as in F5 (×1.25 / ×1.0 / ×0.85); breaks are added as today; the result is shown with "≈" and the existing `ESTIMATE_APPROXIMATE` warning.
- No per-route tuning, ever; constants are global and versioned; a change is a new model version (fingerprints change, advice outdates).
- Pure code in `packages/shared`, table-tested; timestamps of anyone's track never enter.

### 7.2 Weather along the route

The forecast is hourly at the ETA of each waypoint (existing). For a hike, the places that matter are the start, the **highest point**, the turn-around and the end. When the measured line has a highest point at least 150 m above both start and end (and it is not already a stop), it
becomes an automatic non-break waypoint "Najvišja točka" so the forecast, the packing rules (lowest/highest temperature) and the sunset checks see the summit, not only the valley. This costs one of the 10 slots.
The temperature at altitude depends on how the provider treats elevation; a small spike checks whether Open-Meteo's own elevation handling is adequate or whether the measured elevation should be passed (D7).

### 7.3 Sunrise/sunset without ETAs (optional, D13)

While the model is not validated there are no ETAs, but the hiker still plans a date and departure time. An optional, small API addition returns **sunrise and sunset at the start for the chosen date** (no timing needed), shown as "Sončni vzhod 06:41 · zahod 16:23" in the workspace so a departure can be chosen sensibly.

## 8. Independent validation of the walking-time estimate (D12)

**Result (2026-12-08): `walkie-din33466` v1 FAILED on the development set; the frozen `walkie-additive` v2 PASSED on a fresh set of 91 routes (thin margin, validation report §6c.1).** — see [F6B_DURATION_VALIDATION](../testing/F6B_DURATION_VALIDATION.md). The protocol below is what was run; the fail-closed record is `packages/shared/src/route-catalogue/duration-validation-record.ts`.

**Rule: no ETA from the catalogue model is shown, stored or used for weather/packing until this section passes.** The mechanism already exists: `evaluateDurationModel` and `npm run catalogue:validate-duration`
with `data/catalogue/validation/duration-reference.json` (empty today). F6b specifies how it gets filled and what "pass" means.

### 8.1 Reference data

| Source | Use | Conditions |
|---|---|---|
| **Own field recordings** (the user and anyone they ask), with consent | Best ground truth: moving time and total time for real routes at known pace and conditions; includes the return | ≥ 12 hikes across gentle and alpine terrain; record start, stops, finish; GPS track kept only as validation data, not published; matched to the catalogue line |
| Published times from **at least two** independent public sources (route descriptions with a stated time and direction) | Breadth | Only routes **not** among the 57 itineraries used to fit the 0.75 factor; facts (a duration) used, text not reproduced; source, URL and licence recorded per row |
| PZS / maPZS signpost times | Most relevant to Slovenia | Only with written permission (open question since F6, no answer on record) |

Excluded: other people's GPS timestamps used as an ETA (F6 §7.1), scraped bulk data, any source with terms that forbid this use.

### 8.2 Protocol (fixed before any number is looked at)

1. The model version, calibration and rounding are frozen in code and recorded in the protocol file; **none of them is changed after seeing the validation result** (no re-fitting on the validation set; a failed model needs a new version and a *new* independent set).
2. Each reference row stores the catalogue route id and version, the direction, the source, its time (total or moving, stated), and the terrain class (gentle or alpine) decided by ascent per km **before** comparison.
3. The model value uses the route's measured distance, ascent and descent from the catalogue (never the source's figures).
4. Criteria (already in `VALIDATION_CRITERIA`, restated): ≥ 30 routes; ≥ 10 gentle and ≥ 10 alpine; ≥ 2 sources; median signed error within ±5 %; ≥ 80 % within ±25 %; each terrain class biased by at most ±15 %.
   F6b adds: a **return-direction subset** of ≥ 8 rows (field recordings) with median error within ±15 %, and a statement of whether stops and breaks were included in the reference time.
5. Result is committed as `docs/testing/F6B_DURATION_VALIDATION.md` (data file + verdict + per-terrain table). The flag `validated` in code is derived from the committed verdict for the **same** model version: a test fails if the code says `validated: true` without a passing record (fail closed).
6. If it fails: the app stays in the no-ETA state; the only option is a documented new model version validated on a **new** independent set (the user-entered duration was ruled out on 2026-12-08).

### 8.4 After a failure (what happened and what is next)

v1 was too fast on gentle, long routes and right on alpine ones (shape error, not scale). Diagnostic candidates (additive swisstopo-type / fitted Naismith-type) looked promising in leave-one-out tests on the 40 development routes but are **not validated**. Next: freeze a v2, then collect ≥ 30 **new** catalogue routes with published times (≥ 2 sources, not in the current set), optionally own field recordings and PZS signpost times, and run the same gate. Turning ETAs on is then a data and record change (`validate-duration -- --write`), not new UI.

### 8.3 What the UI says

Validated: ETAs with "≈" and the fixed note "Ocena iz dolžine, vzpona in spusta izmerjene poti; brez odmorov. Ne upošteva razmer, tehničnih odsekov ali tvoje kondicije." (adapted from F6 §7.4).
Not validated: nothing about time is shown; the workspace states that the time estimate is not available yet.

## 9. Rest stops on the trail

- Candidates: the route's **key points** (hut, saddle, lake, church, viewpoint, … with distance along the line) and F4 POI categories (mountain hut, shelter, drinking water, spring, bench, picnic site) found with the existing endpoint on the one-way line.
- A chosen candidate is **projected onto the line** (nearest point; rejected beyond 75 m) and becomes an intermediate waypoint with a break (5-minute steps, F4 defaults: hut 15, water 5, other 10). The line is split there; **nothing is re-routed**.
- Order is by distance along the line; two stops cannot share a position; the turn-around and the highest point are fixed positions.
- Offline: key points always work; POI discovery shows the existing "needs a connection" coverage state. OSM attribution as in F4.
- This implements F6's deferred "D8 / F6c" for catalogue trails (D6).

## 10. Saved plans

### 10.1 Variant `'catalogue-trail'`

`SavedPlanSchema` becomes a discriminated union on `geometrySource`:
- `'openrouteservice'`: unchanged; every existing record parses and behaves as today (tests with the committed fixtures).
- `'catalogue-trail'`: `trail: CatalogueTrailCopy` (§6.3), `direction: 'one-way' | 'return-same-way'`, `departureDateTime`, `pace`, `plannedStops` (with their position along the line and optional POI provenance),
  `turnAroundBreakMinutes`, `waypointTimeZones`, `durationModel` (or `null`), `scheduleForecast`, `name`, `revision`, `lastModified`. No ORS `request`/`results`.
  `routeId` is the catalogue id (`osm-r…`), so existing "plan for this route" links keep working.

### 10.2 Properties

- **Reopening never re-routes and never changes the geometry.** The copy is what is displayed, timed and sent as a snapshot.
- If the current catalogue has a newer version of the route or no longer lists it: the plan shows "Trasa v katalogu je bila posodobljena {datum}" / "Poti ni več v katalogu" and an explicit **"Uporabi novo različico"** (creates a new revision, outdates schedule and forecast) or "Obdrži"; nothing happens silently (F6 AC15).
- Size: a copy is typically 6–60 KB, at most about 120 KB, well inside the 350 000-character record bound; a schema bound and a test enforce it. The local cache keeps the same record; the cloud record syncs as today.
- Ticked packing items stay per plan id (F5R), not in the record.
- Older app builds that do not know the variant skip such a record instead of crashing (verified by a test of the current parser's failure mode; if it surfaces an error, the rollout is gated, D8).
- Firestore rules: only the payload size bound matters; rules tests run when the bound or fields change.

## 11. "Spremeni potek" and ORS compatibility

- ORS planning (Planner, Create, Details previews for editorial routes) is untouched.
- "Spremeni potek" in the workspace opens Create with the trail's start, the turn-around/stops as via points and the end, after the confirmation
  "Spremembe poteka ustvarijo izračunano povezavo (ORS). Ta ne bo več pot iz kataloga." The result is an `ors` / `not_verified` plan; the trail plan is kept until the hiker saves the variant (F6 §8.3).
- The two worlds never mix in one snapshot: a plan is either `ors` or `catalogue-osm`, and the badge never appears on an ORS plan.
- Editorial routes keep today's behaviour (published figures, ORS preview, "Uredi pot"). Giving the two F6 verified trails the same plan mode is a possible later step, not part of this specification (D1).

## 12. Offline and caching

| Situation | Behaviour |
|---|---|
| Opening the plan | Needs only the already-loaded route detail (so it works offline after Details was open) |
| Geometry, figures, packing list (rule-based), stops from key points, saving | Local; work offline |
| ETAs | Local, pure; available offline once validated |
| Forecast, POI candidates, sunrise/sunset | Online only; existing offline/stale states and ages apply; the last stored forecast of a saved plan is shown with its age |
| Saved plan reopened offline | Fully works from its stored copy; catalogue cache not required |
| Catalogue cache pinning | Routes of saved plans are added to the pinned set so a "new version available" check can compare |

## 13. Edge cases

| Case | Behaviour |
|---|---|
| Departure in the past / far future / outside the 6-day forecast horizon | Existing warnings and `outside_horizon` handling |
| Cross-midnight, sunset before arrival, before sunrise | Existing deterministic warnings, now on the highest point and end |
| Zero or tiny routes | Catalogue minimum is 1 km; the model rounds to 5 minutes with a floor of 5 |
| Highest point is the start or end | No extra waypoint |
| Stop placed at the very start or end | Rejected |
| Turn-around on a loop or on a route without a distinct end | Not offered |
| Account switch during a plan | Existing per-account remount discards the draft |
| Two plans for the same route and date | Allowed (names disambiguate); no merging |
| Catalogue route held after the plan was saved | The plan shows the current hold as a note; it is not deleted |
| Model version changes | Fingerprints change; schedule, forecast and advice outdate with the existing "outdated" states |
| Time zone offset changes (DST) | Existing `TIME_OFFSET_CHANGES` |

## 14. Acceptance criteria (for the implementation phase)

**Contracts and model**
- AC1 The snapshot accepts `catalogue-osm` only with `catalogue-geometry` stats, `not_verified`, a catalogue provenance block and a non-`ors` model; all invalid combinations are rejected (table-driven).
- AC2 The fingerprint changes with origin, content hash, direction, model version and stops, and not with date, time or pace.
- AC3 The duration model matches hand-computed fixtures (flat, climb, descent, mixed, return); the total is **independent of where stops are placed**; deterministic; timestamps never enter.
- AC4 `validated` cannot be true without a committed passing validation record for the same model version (fail-closed test).

**Behaviour**
- AC5 While not validated: no ETA, no timeline weather, no time anywhere; stops, breaks, packing list, saving and reopening work.
- AC6 When validated: date, departure, pace, return, turn-around break, stops produce ETAs, hourly weather at start/highest point/stops/turn-around/end, sunrise/sunset warnings; no ORS request is ever made.
- AC7 Missing elevation: no ascent, profile or time; plan still savable; notes shown; no value invented.
- AC8 Unreviewed chip on every surface; hold acknowledgement for held routes; "preverjena" never appears for a catalogue plan.
- AC9 Stops are projected within 75 m, ordered, bounded (≤ 6/8), never reroute; offline key points work; POI discovery uses the existing endpoint and coverage states.
- AC10 Save/reopen restores the exact geometry, stops, schedule inputs and last forecast; never re-routes; catalogue change shows the explicit update/keep choice; a withdrawn route keeps its plan.
- AC11 Existing ORS saved plans, Planner, Create, Preparation, favourites and editorial Details behave exactly as before (regression suites unchanged).
- AC12 "Spremeni potek" confirms and produces an `ors`/`not_verified` Create draft; the trail plan survives until the variant is saved.
- AC13 Offline: plan creation, packing, saving and reopening work; forecast/POI show the existing offline states.
- AC14 API: forecast accepts the new snapshot, rejects inconsistent ones, makes no routing call, and old clients' ORS snapshots still pass.

**Quality gates**
- AC15 `npm run verify` and `npm run test:rules` pass; no new runtime or native dependency (no new EAS build expected); VoiceOver labels and 320 pt / large-text layouts checked; iPhone review on the EAS development build.

## 15. Decisions requiring approval

| # | Decision | Recommendation | Alternatives |
|---|---|---|---|
| **D1** | Scope | Catalogue routes only; the two F6 verified editorial trails keep today's behaviour for now | Also give the verified editorial trails the same plan mode in the same phase |
| **D2** | ETAs before validation | **None** until §8 passes (the no-timing state ships first) | (B) a user-entered expected duration, clearly "tvoja ocena", feeding the same schedule; (C) provisional labelled ETAs (not recommended; contradicts the standing rule) |
| **D3** | Validation data and effort | Own field recordings (≥ 12 hikes, incl. returns) plus ≥ 2 independent public sources, plus a written request to PZS; protocol of §8 frozen first | Wait for PZS permission; use only public sources (weaker, no returns) |
| **D4** | Leg allocation | Whole-trip DIN × 0.75 allocated to legs in proportion to leg DIN (total independent of stops); out-and-back = two trips | Sum of per-leg DIN (total depends on stops, simpler); a different model |
| **D5** | Held routes | Allow planning after one explicit acknowledgement naming the reason | Block T5/T6 and road-heavy routes until reviewed; or allow without a prompt |
| **D6** | Rest stops | Include on-trail stops (key points + F4 POIs projected onto the line) in F6b | Defer to a later F6c; only turn-around break in F6b |
| **D7** | Highest-point waypoint and weather elevation | Add the automatic "Najvišja točka" waypoint; run a one-day spike on Open-Meteo elevation handling before F6b-2 | No extra waypoint (weather only at start/end/stops) |
| **D8** | Saved-plan variant | Full geometry copy in the plan; explicit update/keep on catalogue changes; roll out with a check that older builds skip the variant safely | Store only the route id + version and re-read the cache (breaks "retains original geometry" and offline) |
| **D9** | Where the screen lives | New "Načrt pohoda" workspace in the Home stack (like Raziskuj), reusing Preparation | Extend the two-point Planner with a trail mode (more UI branching) |
| **D10** | Loops and return | Return toggle hidden for loops; default "Samo tja" | Default to "tja in nazaj" for summits |
| **D11** | "Spremeni potek" | Convert to a Create draft (ORS) with confirmation | Not offered in the first release |
| **D12** | API versioning | Optional snapshot fields with defaults, forecast stays at schemaVersion 2, API deployed before the app | Bump to schemaVersion 3 |
| **D13** | Sunrise/sunset without ETAs | Add the small "daylight at start" API response so a departure can be chosen before the model is validated | No daylight info until ETAs exist |
| **D14** | Time zone | Constant `Europe/Ljubljana` for catalogue routes, asserted by a test | Resolve per waypoint through the API |

## 16. Phases (after approval; each its own checkpoint and PR, none started)

| Phase | Scope | Gate |
|---|---|---|
| **F6b-0 — Validation set** | Choose sources (D3), freeze the protocol, collect field recordings and public references into `duration-reference.json`, run the gate, commit `F6B_DURATION_VALIDATION.md`. Runs in parallel with the rest and **blocks only the ETA switch** | Verdict file |
| **F6b-1 — Contracts and model** | Snapshot origin and fields, `CatalogueTrailCopy`, model with leg allocation (flag fail-closed), builder from a catalogue detail, saved-plan union, fixtures | `verify` |
| **F6b-2 — Workspace and preparation** | "Načrtuj pohod", the workspace, stops on the trail, forecast/schedule/Preparation integration in the no-timing state, hold acknowledgement, daylight card (D13), offline states | iPhone review |
| **F6b-3 — Saving, updates, change-route** | Saved variant, reopen, update/keep flow, withdrawn routes, "Spremeni potek", rollout check for older builds | iPhone review |
| **F6b-4 — Switch on ETAs** | Only if F6b-0 passed: flip `validated`, enable ETAs, weather timeline and time-based packing rules for catalogue plans | iPhone review |

## 17. Risks

| Risk | Mitigation |
|---|---|
| The model fails validation | The product still ships F6b-1…3 (plan, stops, packing, saving); a new model needs a new independent set; user-entered duration (D2 B) as a fallback |
| Few reference hikes | The criteria demand ≥ 30 rows and both terrain classes; an under-filled set returns `insufficient-data`, never "passed" |
| Plan records grow (120 KB each) | Bound enforced; typical 6–60 KB; measure real accounts at F6b-3 |
| 10-waypoint limit squeezes stops | ≤ 6–8 stops, stated in the UI; the line is not split further |
| Open-Meteo elevation at the summit | Spike before F6b-2; fall back to not adding the highest point |
| Older app builds | Variant skipped safely (verified) or rollout gated |
| Users read "plan" as "safe" | Unreviewed chip, conservative guidance text, no verified wording, hold acknowledgement |

## 18. Out of scope

Generative AI; social features; C6 (more areas, photos, release process); GPS navigation and live tracking (F7); offline map tiles (F8); ORS routing changes; new packing rules without evidence; changing the catalogue, its reviews or its holds; deployment of hosting.

## 19. Documentation to update at implementation

`API_CONTRACT.md` (snapshot fields, forecast acceptance), `ARCHITECTURE.md`, `F5_SMART_PREPARATION.md` cross-reference, `F2_SAVED_PLANS.md` (new variant), `NEXT_STEPS.md`, `ROADMAP.md`, `docs/testing/F6B_VERIFICATION.md`, `docs/testing/F6B_DURATION_VALIDATION.md`.
