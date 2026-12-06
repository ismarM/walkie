# F5 — Smart Hiking Preparation (schedule, ETA, weather, equipment, AI)

> **F5R (2026-12-07): the AI parts of this specification are retired.** `POST /api/hikes/preparation`, Mistral,
> `PREPARATION_MODE`, stored advice and AI notices were removed; the schedule, ETAs, pace, hourly forecast, warnings
> and saved forecasts below remain in force. Clothing and packing now follow fixed rules:
> [F5R spec](F5R_DETERMINISTIC_PREPARATION.md). The AI implementation is preserved at tag `walkie-ai-final`.

Status: **APPROVED (rev. 3, 2026-12-06), IMPLEMENTED and MERGED (PR #15, 2026-12-06) after the user's iPhone review ("works as expected").**
See the [verification record](../testing/F5_VERIFICATION.md) for what remains unrecorded.
Baseline: `origin/main` @ `5e9376d` (PR #13, F4, merged). Rev. 3 records the approvals below, changes
cross-time-zone routes from "unsupported" to **supported** (§4.2), and lists spec corrections found
during implementation (§13). Remaining unresolved items: none blocking.

Approvals (user, 2026-12-06): D3 pace factors Relaxed ×1.25 / Standard ×1.0 / Brisk ×0.85, all ETAs labelled
approximate; D4 offline coordinate→IANA resolver on the backend after a size/licence check
(**`@photostructure/tz-lookup` 11.8.0: 88 KB unpacked, CC0-1.0, no dependencies**; far smaller than
`geo-tz`, 74 MB); cross-time-zone routes are NOT disabled — each waypoint is shown in its own local time;
D1–D2, D5–D11 and the 180-minute forecast freshness threshold as proposed.

Sources: blueprint V3 §C2, §4, §4A, §7; route-builder roadmap §5–§8;
[F2](F2_SAVED_PLANS.md), [F3](F3_PLANNER.md), [F4](F4_POI_STOPS.md),
`docs/testing/HOME_ROUTE_DATA_REVIEW.md`, `docs/API_CONTRACT.md`, `docs/ARCHITECTURE.md`.
Carried over from F4: sign-in is mandatory; no `/api/v2` namespace; no server snapshot
registry; no database.

## Product decisions (user, 2026-12-06) and where they land

| # | Decision | Spec section |
|---|---|---|
| P1 | One authoritative route (ORS or verified GPX) for Details, Planner, Builder, 3D, schedule, AI; never equalize estimates of different routes/sources | §0.3, §4.1, D10 |
| P2 | AI never calculates routes; advice only, from the exact plan/stops/schedule/weather | §4.5, §4.7, D7 |
| P3 | Timezone from the hike's location, schedules shown in each waypoint's local time, DST-correct, unambiguous timestamps, cross-zone routes supported | §4.2, D4 |
| P4 | Approximate, clearly labelled pace presets with per-hike adjustment | §4.3, D3 |
| P5 | Onboarding questionnaire is a **separate later milestone** (F5P); not implemented in F5 | §9, D11 |
| P6 | Keep hourly weather, selected stops, equipment, saved AI; show freshness; invalidate outdated advice | §4.6, §6, D2, D6 |
| P7 | Simple UX; safety info accessible but not cluttered; visual design open | §3, AC-UX |

## 0. Audit of the existing code (facts)

### 0.1 Preparation recalculates the route
`preparation/service.ts` calls `route(parsed.data.hike)` — a **new ORS request** from
start/end/date — then rebuilds weather and POIs for that new line. The schema rejects `via`,
so the Create screen shows only "Priprava … bo na voljo v naslednji fazi" (`strings.ts:72`).
ORS results can change over time (graph updates), so advice can describe a line the user is
not looking at. Preparation also uses its own POI list (old `createPois`, 4 categories,
500-vertex/100 km limit), not the user's F4 stops, and daily-maximum weather at start /
middle / end (`sampleRoute`). Existing limits to respect: request ≤ 2 KB, context ≤ 12 KB,
prompt ≤ 24 KB, AI answer ≤ 16 KB, response ≤ 32 KB; 6 req/min, 100/day, one in flight;
`PREPARATION_MODE=mock|mistral`; deadlines 10/8/20/40 s; mobile timeout 45 s.

### 0.2 Saved plans and drafts
`SavedPlanSchema` already has nullable `departureDateTime` (never set by any UI),
`plannedStops[]` (index, 5-minute `breakMinutes` ≤ 240, label, OSM provenance),
`orderedWaypoints`, `request`, `results` (weather stored as historical), `revision`.
F3 `route.legs[]` = per-leg distance/duration, contiguous, one per consecutive point pair
(optional on two-point routes). The Create draft has no date or time control: `date` is
"today" at creation and **`draftFingerprint` includes the date**, so a date change would
reroute. No time model, break totals only displayed, `hikingTimeAdvice` ignores breaks.

### 0.3 Route-data discrepancies found (P1)

| ID | Observation (evidence) | Cause | Resolution in F5 |
|---|---|---|---|
| X1 | Storžič: published 3.59 km / 3 h 05 / 1015 m vs calculated 2.43 km / 1 h 07 / 1016 m. Lovrenška: published 10.42 km / 3 h 35 / 1050 m vs calculated 10.4 km / 2 h 04 / 1162 m (`HOME_ROUTE_DATA_REVIEW.md`, blueprint §3). | Published = text of a third-party itinerary (`catalogue.ts`, no geometry). Calculated = ORS `foot-hiking` between two preset anchors; the itinerary geometry is never sent (`ors.ts`). **They are different routes from different sources**, not a bug. | Never reconcile numerically. Separate vocabularies (R3), explicit `matchStatus: 'not_verified'` while the geometry is ORS (R4). Only verified GPX (F6) can change that. |
| X2 | Same ORS duration appears as "Ocena časa ORS" (`RouteSummary`), "Trajanje ~" (3D, `NavigationPreviewScreen`) and "≈" (Details map card, `RouteDetailsSections`). | Three call sites format `plan.route.durationSeconds` independently. | One shared selector and one label vocabulary (R3). |
| X3 | Details → "Priprava" and Planner → "Priprava" re-run ORS inside the AI call. | §0.1. | Exact-route snapshot, no router in the preparation path (D1, D7). |
| X4 | Three POI sources for one route: Planner markers (old `createPois`), F4 candidates/stops, preparation POIs. | Historical layering. | Schedule, weather and AI use **only selected F4 stops** (R6). Legacy markers stay a labelled, separate feature. |
| X5 | Plan-time weather (3 daily-max samples in `/plan`) vs forecast for the schedule (hourly). | Different features and ages. | One forecast per (route fingerprint, schedule); daily maxima only when no departure is set; each labelled with kind and age (R7). |
| X6 | "Today" and default date use the **device** calendar (`localCalendarDate`); forecast horizon uses a hard-coded `Europe/Ljubljana` (`supportsForecast`); `RouteStopsPanel` formats times in device zone. | No timezone model. | Destination time zone everywhere (§4.2). |
| X7 | 3D draws the plan geometry and its statistics come from the same `plan.route`. | — (correct today) | Keep; make explicit as R5. |
| X8 | Geometry coordinates are 2-D; per-leg ascent is unavailable (only total `ascent`). | `CoordinateSchema` drops elevation. | Pace works on provider leg durations only; no per-leg ascent model in F5. |

### 0.4 Document conflict
Roadmap §6 proposes `/api/v2/…` with a server-held snapshot; F4's approved decision rules
both out. D1 resolves it with a stateless snapshot.

## 1. Goal

For the route the user is looking at, the user can choose when they leave, see estimated
arrival times (breaks included, in the hike's local time), see the weather around those
times, and optionally get AI preparation advice — all derived from **that exact route**.
Nothing in F5 creates, modifies or recalculates a route; schedule, weather and AI never call
ORS.

## 2. Scope

In: departure date/time; destination time zone; pace presets (per hike); schedule/ETA;
hourly weather at ETAs + sunrise/sunset + freshness; deterministic warnings; the
`SelectedRoute` model shared by all surfaces; exact-route forecast and preparation endpoints
(replacing the recalculating one); AI context/prompt v4; saved-plan integration; retirement
of legacy preparation; Slovenian UI.

Out: onboarding/questionnaire/profile storage (F5P); GPX import and timing model (F6); GPS
(F7); offline weather (F8); multi-day itineraries; weather between waypoints; terrain pace
models; automatic paid AI; any database; any visual redesign.

## 3. User flows and UX contract (P7)

The designer has full freedom over layout, visuals and motion. Behavioural constraints:

1. **First view answers three questions without opening anything:** *what is my route*
   (name or start → end, distance), *how long will it take* (one estimated time: walking +
   planned breaks; plus finish time once departure is set), *what is my next action* (one
   primary action: "Nastavi uro odhoda" → "Osveži napoved" / "Pripravi nasvete" → none).
2. **Departure → timeline.** Choosing a departure time yields the full timeline instantly,
   offline; forecast follows when loaded; AI only on explicit tap.
3. **Editing** a break, departure or pace updates all times immediately; forecast refreshes;
   AI advice becomes visibly outdated (reason shown) until re-requested.
4. **Saved plan** reopens from stored data with zero routing/AI calls, showing forecast and
   advice ages.
5. **No departure yet:** only true facts (route stats, daily-max forecast as today) and the
   prompt to set a time. No ETAs, no invented default time.
6. **Safety information stays reachable and relevant, not noisy:** at most **three** ranked
   warnings in the primary view (order: after sunset / before sunrise; time budget exceeded;
   forecast unavailable or outside horizon; crosses midnight; others), the rest in one
   disclosure. Next to the finish time an "approximate" mark opens a short explanation that
   estimates may be too short on steep or demanding routes and are not guarantees. A fixed
   AI/advice disclaimer is shown with any advice.
7. **Technical detail lives in one "Podrobnosti" disclosure:** provider baseline vs
   pace-adjusted time, sources and versions, retrieval times, time zone. Fingerprints and IDs
   are never shown.
8. Every new surface has idle, loading (cancellable), success, partial, unavailable/error
   (inputs retained) and outdated states; large-font layouts keep times untruncated; state is
   not conveyed by colour alone; changed totals are announced via a live region.

## 4. Domain and contracts (`packages/shared`)

### 4.1 `SelectedRoute` — one authoritative route (P1, D10)

```ts
SelectedRoute = {
  fingerprint: string,                     // routeFingerprint(): exact line + legs + ordered points
  geometryOrigin: 'ors' | 'verified-gpx',  // 'verified-gpx' reserved for F6; F5 only produces 'ors'
  publishedRouteId: string | null,         // the catalogue entry this was calculated/planned for
  matchStatus: 'not_applicable' | 'not_verified' | 'verified',   // see R4
  waypoints: {latitude, longitude, timeZone: string | null}[],   // 2..10; role derived from position; IANA zone per point (§4.2)
  legs: {distanceMeters, durationSeconds | null}[],              // n-1
  stats: {distanceMeters, elevationGainMeters: number|null,
          providerDurationSeconds: number|null,                  // null = no timing model (GPX)
          statsSource: 'ors' | 'gpx-geometry'},
  stops: PlannedStop-derived[],            // F4 stops only (label, breakMinutes, category, poiId)
}
```
Rules:
- **R1** Geometry and statistics come from the **same provider**. ORS supplies geometry,
  distance, duration and ascent. A verified GPX supplies geometry; distance/ascent are
  derived from that geometry and duration is `null` until F6 approves a timing model.
- **R2** Published catalogue facts (`PublishedRoute`) are a descriptive reference. They are
  never mixed into `SelectedRoute.stats`, the schedule or the AI context, and never rescaled
  to match any calculation.
- **R3 One vocabulary, one selector.** Every surface (Details calculated section, Planner,
  Builder, 3D, schedule, AI) obtains distance, ascent and duration from the shared
  `routeFigures(selectedRoute, pace)`. Labels: **"Predviden čas hoje"** = pace-adjusted
  provider estimate (equals the provider estimate at default pace); **"Ocena poti (ORS)"** =
  the unadjusted baseline, shown only in "Podrobnosti"; **"Po viru: <name>"** = published
  value. No other duration labels.
- **R4** While `geometryOrigin = 'ors'` and `publishedRouteId` is set, `matchStatus` is
  `not_verified` and the UI says the calculated connection may not follow the described
  route (existing wording kept/clarified). `verified` is possible only for a verified GPX of
  that published route (F6). Published and calculated numbers may differ; that is expected
  and is never "fixed" by scaling.
- **R5** Display, 3D, schedule and AI never trigger an ORS request. 3D draws the selected
  geometry with the selected statistics.
- **R6** Schedule, weather and AI use only the selected F4 stops; retained or rejected
  candidates and the legacy POI list never enter them.
- **R7** One forecast per (route fingerprint, schedule) wherever weather appears; without a
  departure the existing daily-maximum forecast remains, labelled as such.
- **R8** A new calculation (even of the same endpoints) yields a new fingerprint, so all
  derived schedule/weather/AI data become outdated. Saved geometry is never silently
  replaced.

`routeFingerprint()` is a pure, non-cryptographic 64-bit hash (no dependency) over canonical
JSON of full geometry coordinates, leg boundaries/durations and ordered waypoints. It is an
identity check, not a security mechanism. **Date, time, pace, breaks and time zone are not
part of route identity** (this changes `draftFingerprint`, which currently includes the date).

### 4.2 Destination time zones (P3, D4) — per waypoint, cross-zone routes supported

- The **IANA zone of every waypoint is determined from its coordinates** (never from the device,
  account or home region) by an offline server-side resolver (`@photostructure/tz-lookup`).
  `/api/hikes/plan` gains the additive optional `waypointTimeZones: string[]` (one zone per ordered
  point, all-or-nothing); the app keeps it on the plan (`SavedPlan.waypointTimeZones`, also
  readable from `results.waypointTimeZones`). The forecast/preparation request carries the zones per
  waypoint; the server re-resolves them and rejects a mismatch (`INVALID_REQUEST`).
- **Cross-zone routes are not disabled.** The departure is entered in the start point's local time. All
  instants are absolute; every waypoint's arrival is formatted in **that waypoint's own zone** with that
  zone's offset at that instant, so a route crossing a zone border (or a clock change) shows correct local
  times and an exact elapsed time. Rows whose zone differs from the start's show the zone name. A
  `TIME_OFFSET_CHANGES` info warning is added when the offset changes along the route.
- If a zone cannot be resolved (older saved plan opened offline, resolver failure) the schedule is
  `unavailable: time_zone_unknown` with an explicit message; the app **never falls back to the device
  zone or to a hard-coded country**. Online, the forecast endpoint resolves it (also with no departure)
  and the next save stores it.
- If the device's offset differs, the departure form shows a note that all times are in the hike's
  local time. "Today" and the default departure date use the start zone; the forecast horizon
  (today…+6) is evaluated **per point in that point's own zone**.
- **Unambiguous timestamps:** the canonical departure is `departureDateTime` — ISO 8601 with offset —
  stored with the zones; its offset must equal the start zone's real offset at that instant. A local time
  in a DST gap is rejected; in a DST fold the earlier occurrence is chosen, its offset is stored and the
  user is told. Open-Meteo requests pass each point's resolved `timezone`; sunrise/sunset are in it.
- Platform gate: `Intl.DateTimeFormat` with `timeZone` must be verified on the iOS and Android runtimes
  (Hermes) before relying on it (AC-T6) — **not verifiable in the Jest/Node environment; see the
  verification record.**

### 4.3 Pace (P4, D3) — approximate, per hike, profile-ready

```ts
PacePreset = 'relaxed' | 'standard' | 'brisk'
PACE_MODEL = {version: 'f5-1', validated: false,
              factors: {relaxed: 1.25, standard: 1.0, brisk: 0.85}}   // values: D3
resolvePace({perHike, profileDefault}) = perHike ?? profileDefault ?? 'standard'
```
- Labels (Slovenian, indicative): "Počasen — približno +25 % časa", "Običajen — po oceni
  poti", "Hiter — približno −15 % časa", with the fixed note *"Približna prilagoditev ocene
  poti; ne temelji na vaši izmerjeni hitrosti."* No accuracy claim, no "safe pace".
- The factor multiplies **only the selected route's own provider leg durations**
  (`walking_i = factor × providerDuration_i`). Published durations and other routes' estimates
  are never used or scaled. With `providerDurationSeconds = null` (GPX) the schedule is
  `unavailable: no_timing_model`; stops/breaks are still listed.
- **Per-hike adjustment:** the plan stores an optional override (`SavedPlan.pace`); absent
  means "follow default". Changing it never reroutes. `profileDefault` is a typed input that
  is always `undefined` in F5; the Profile/onboarding source arrives with F5P (D11), so F5
  needs no migration later.
- The estimate may be too short on steep or demanding routes (X1 shows provider durations
  well below published ones); presets do not claim to fix that — see UX item 6.

### 4.4 Pure schedule function (single source of truth)

`computeSchedule(route, inputs) → HikeSchedule | {status: 'unavailable', reason}` in
`packages/shared`, used by mobile (live UI) and API (verification, AI context). No clock, no
I/O. For ordered points P0…Pn: `arrival(Pi) = departure(Pi−1) + factor × leg_i`;
`departure(Pi) = arrival(Pi) + break(Pi)` for intermediate points; completion = `arrival(Pn)`;
no destination break in completion; a via point without a stop has break 0 and still gets an
ETA. Two-point routes without `legs` use one leg equal to the route totals.

```ts
ScheduleInputs = {departureDateTime: ISO-with-offset | null, pace: PacePreset | null /* null = default */}
HikeSchedule = {
  timeZone, departure: ISO, pace: PacePreset, factor: number,
  points: {index, role, label, arrival: ISO|null, departure: ISO,
           walkingSecondsFromPrevious, breakMinutes}[],
  totals: {providerWalkingSeconds, adjustedWalkingSeconds, breakSeconds, elapsedSeconds},
  completion: ISO, crossesMidnight: boolean, fingerprint: string,
}
```
`unavailable` reasons: `no_departure`, `time_zone_unknown`, `invalid_departure` (offset does not fit
the start zone), `no_timing_model`, `invalid_legs`, `zero_duration`, `exceeds_one_day` (> 24 h elapsed, D9).
A nonexistent local departure (DST gap) is rejected by the entry form before a schedule exists. Never a fallback to published or straight-line times.

### 4.5 Endpoints — no ORS, no AI routing (P2, D1, D7)

Both are stateless, never call ORS, never use a database. **The preparation service no
longer receives a router** (compile-time guarantee, AC-R1).

1. `POST /api/hikes/forecast` — free, deterministic, no AI.
   Request `{schemaVersion: 2, requestId, route: SelectedRouteSnapshot, schedule: ScheduleInputs}`;
   `SelectedRouteSnapshot` = fingerprint, waypoints, legs, stats (with `statsSource`), timeZone,
   stops — **no full geometry** (request ≈ 3–6 KB, limit 8 KB).
   Response `{schemaVersion: 2, requestId, routeFingerprint, scheduleFingerprint, timeZone,
   schedule, weather: ScheduleWeather, warnings, retrievedAt}`.
2. `POST /api/hikes/preparation` `schemaVersion: 2` — same plus `preferences`; returns the
   forecast fields **and** `suggestions`. `schemaVersion: 1` (recalculating, two-point) is
   removed from the app and rejected by the server (`INVALID_REQUEST`) once unused.

Validation: strict schemas; `legs.length = waypoints.length − 1`; leg sums equal totals
(±1 m/±1 s); stops on intermediate indices once each; text bounds; break step 5 min;
`timeZone` must equal the server-resolved zone of the start point (and §4.2 rules); departure
offset must be valid for the zone at that instant. Plausibility bounds only (the server
cannot prove ORS origin; data is flagged device-supplied). The server recomputes schedule and
fingerprints **from the request**; client-claimed ETAs are never accepted. Mobile discards a
response whose fingerprints differ from the current inputs or whose schedule differs from its
own `computeSchedule`. Client text (labels, OSM names) is untrusted prompt data.

### 4.6 Weather (hourly, with freshness) (P6, D2)

```ts
ScheduleWeather =
 | {status: 'unavailable', reason: 'no_schedule'|'outside_horizon'|'provider_error', points: []}
 | {status: 'available'|'partial', source: 'open-meteo', retrievedAt: ISO, granularity: 'hourly',
    points: {pointIndex, at: ISO, hour: ISO, temperatureC, precipitationProbability, windSpeedKmh}[],
    daily: {date, sunrise: ISO, sunset: ISO}[], weatherFingerprint: string}
```
- One batched Open-Meteo request: `hourly=temperature_2m,precipitation_probability,
  wind_speed_10m`, `daily=sunrise,sunset`, `timezone=<resolved>`, touched dates only, 8 s.
- Hour used = arrival hour rounded to nearest, at that point's own coordinates; labelled
  "napoved ob prihodu", never "weather during the leg".
- Horizon today…+6 **in the destination zone**; each point is checked on its own date
  (midnight crossings can yield `partial`). Failure → `unavailable`; never zeros, never daily
  values presented as hourly.
- **Freshness:** `retrievedAt` is always shown as an age ("pred 20 min"). After
  `FORECAST_STALE_AFTER_MINUTES = 180` (tunable assumption) it is flagged "starejša napoved —
  osveži". Opening a saved plan never refreshes silently.
- `weatherFingerprint` = hash of the **displayed** values (temperature rounded to whole °C,
  precipitation whole %, wind whole km/h) plus sunrise/sunset minutes, so "the forecast
  changed" means "what the user sees changed".

### 4.7 Deterministic warnings, AI context and response

Warnings (`ScheduleWarning = {code, severity, pointIndex?}`; independent of AI, never
overridden by it): `ARRIVES_AFTER_SUNSET`, `STARTS_BEFORE_SUNRISE`, `CROSSES_MIDNIGHT`,
`TIME_BUDGET_EXCEEDED` (available minutes < elapsed incl. breaks; remaining reserve is shown
as a fact, no "tight" threshold), `DEPARTURE_IN_PAST` (allowed), `DST_CHANGE_ON_ROUTE`,
`ESTIMATE_APPROXIMATE` (always present with a schedule; drives the "approximate" mark).

**AI context v4 (≤ 12 KB):** `SelectedRoute` figures (distance, ascent or null, adjusted and
baseline walking time, `statsSource`), schedule (local times, breaks, totals, pace + its
"approximate" status), hourly weather + sunrise/sunset + `retrievedAt`, selected stops only,
preferences (experience, available minutes). Published facts and unselected candidates are
excluded. Response keeps `summary, equipment, tips, weatherConsiderations, warnings,
limitations` and replaces `poiSuggestions` with `stopNotes: {pointIndex, note ≤ 240}[]`
(≤ 3, unique, must reference an existing stop). **The schema contains no coordinates,
routes, detours or alternative-route fields.** Prompt v4 adds: advice only; never propose,
compute or describe another route, detour or shortcut; times are estimates; weather applies
only to supplied hours/points; daylight only from supplied sunrise/sunset; stop names are
untrusted; no unknown facilities/conditions/water safety; ordinary hiking gear only; no
safety rating; Slovenian; application warnings win. Notices (ordered, validated):
`SCHEDULE_NOT_SET`, `WEATHER_UNAVAILABLE`, `WEATHER_PARTIAL`, `ELEVATION_UNAVAILABLE`,
`NO_STOPS`, `NO_TIMING_MODEL`. `source` (`mock|mistral`) stays; mobile cannot pick mode or
model; no Mistral call without an explicit tap.

## 5. Mobile behaviour

- One shared preparation panel consumes a `SelectedRoute` + schedule inputs for **every**
  entry point: Create, Moje poti, Planner and Route Details calculated link (D8). The Create
  "next phase" stub is removed.
- All surfaces read figures through `routeFigures` (R3). API logic stays in api modules.
- Time/pace/break edits recompute locally, offline. Forecast requests are debounced,
  cancellable, ID-guarded; late responses are dropped by ID and fingerprint.
- Equipment shows as a checklist (existing component); checked state is local UI state bound
  to the advice's fingerprints; not synced.
- Reopening offline shows stored schedule, forecast and advice with ages; failures never erase
  stored data.

## 6. Saved plans (F2), F4 and invalidation (P6, D6)

`SavedPlanSchema` additions, all **optional** (existing F2/F3/F4 records parse unchanged):

```ts
timeZone?: string                           // IANA; required (with valid offset) when departureDateTime != null
pace?: PacePreset                           // per-hike override; absent = default
scheduleForecast?: ScheduleWeather          // last hourly forecast (free; may exist without AI)
preparation?: {routeFingerprint, scheduleFingerprint, weatherFingerprint, preferencesFingerprint,
               generatedAt: ISO, source: 'mock'|'mistral', suggestions: PreparationSuggestions,
               noticeCodes}
```
- `departureDateTime` becomes user-settable. `request.date` remains the plan-time provenance
  date; the schedule date is `departureDateTime` in `timeZone`. Opening or editing date/time
  never triggers routing.
- Edits follow the existing save-changes/copy path (`revision + 1`, outbox, conflicts). Payload
  limit unchanged; over-limit fails with the existing message, nothing truncated.
- **Outdated rules** (computed locally on open and on every edit; the stored data stays
  visible, labelled; no API call):

| Change | Schedule | Forecast | AI advice |
|---|---|---|---|
| Route fingerprint (geometry, points, an accepted F4 stop) | invalid → recomputed | outdated | outdated: "pot se je spremenila" |
| Departure, pace, break minutes | recomputed | outdated (different hours) | outdated: "časovnica se je spremenila" |
| Forecast refreshed and `weatherFingerprint` differs from the one the advice used | — | replaced | outdated: "napoved se je spremenila" |
| Experience / available minutes | — | — | outdated: "nastavitve so se spremenile" |
| Time passes | — | "starejša" label after the freshness threshold | shows its own age; not auto-invalidated |

  Each outdated state carries a reason code (`route|schedule|weather|preferences`) shown in
  plain language. Re-request is always explicit.
- F4: a pure break-minutes edit changes the schedule fingerprint only; adding/removing a stop
  through the F4 flow creates a new route and fingerprint. Unselected candidates never reach
  schedule, weather or AI (R6).

## 7. Edge cases

1. No departure → UX item 5; plans with `departureDateTime: null` keep working.
2. Device zone differs from the hike zone (including a user abroad) → destination time, small
   note; "today"/horizon in destination zone.
3. Zone unresolved or GPX without timing → named unavailable reasons; a route crossing a zone border is
   supported and shown per waypoint.
4. DST gap/fold and clock change during the hike (e.g. 2027-03-28, 2027-10-31 in Slovenia).
5. Midnight crossing; > 24 h elapsed; zero breaks; 8 × 240 min breaks.
6. Missing/invalid legs, zero duration, NaN/negative/over-bound input → unavailable, never a
   number.
7. Date beyond today+6 or in the past → ETAs computed, weather unavailable/partial; past
   departure allowed with warning.
8. Weather partial; provider/network/Mistral failure → schedule stays, inputs retained,
   explicit retry, no synthetic data.
9. Stale async responses (user edited while loading) discarded by ID and fingerprint.
10. Rate limit/cooldown/unset mode/oversize context → existing error codes.
11. Account switch/sign-out: nothing from another account is shown (data lives in the owning
    user's plan record).
12. Prompt injection via stop labels → treated as data.
13. Loop routes and repeated visits: times per point index, never per coordinate.
14. A published route calculated via ORS: numbers differ from the published ones by design (R4).
15. `availableMinutes` is compared with elapsed time (walking **+ breaks**) — correction to
    `hikingTimeAdvice`/`preparationTimeMessage`.
16. The same endpoints recalculated later by ORS give a different line → new fingerprint, old
    advice outdated, saved geometry untouched (R8).

## 8. Error vocabulary

Reuse `INVALID_REQUEST`, `PREPARATION_RATE_LIMITED`, `PREPARATION_UNAVAILABLE`,
`PREPARATION_TIMEOUT`, `PREPARATION_INVALID_RESPONSE`; add `FORECAST_UNAVAILABLE` (forecast
endpoint only). A missing forecast inside a successful schedule response is
`weather.status`, not an error. No provider bodies, keys, request bodies or context in errors
or logs.

## 9. Roadmap dependencies

```
F2 saved plans ─┐
F3 legs ────────┼─► F5 (this spec) ─┬─► F5P hiker profile + onboarding questionnaire (separate)
F4 stops ───────┘                   ├─► F6 verified GPX (needs SelectedRoute + timing-model decision)
                                    ├─► F7 GPS (needs SelectedRoute, schedule, timeZone)
                                    └─► F8 offline (needs stored schedule/forecast/advice + ages)
```
- **F5P — Hiker profile and onboarding (planned, not in F5).** Short skippable questionnaire:
  home region (informational only — **never** used for time zones), hiking experience (same
  enum as preparation), pace preset (same `PacePreset`). All editable in Profile. Needs: a
  Firestore profile document + rules, Profile UI, a first-run flow, its own specification and
  approval. F5 leaves only two seams: `resolvePace({perHike, profileDefault})` and the
  existing `preferences.experience` request field. F5 adds no profile storage, no
  questionnaire, no first-run screens.
- **F6** gets: `geometryOrigin: 'verified-gpx'`, `statsSource: 'gpx-geometry'`,
  `providerDurationSeconds: null` handling, `matchStatus: 'verified'`; a timing model for GPX
  (e.g. a documented distance/ascent heuristic, clearly labelled approximate) is an F6
  decision. Published durations never substitute for it.
- **F7** uses the schedule for progress against plan; actual pauses are not planned breaks.
- **Docs to sync after approval** (not edited by this revision): blueprint V3 §7 F5/F5P rows,
  route-builder roadmap F5/§6 (remove `/api/v2` proposal), `NEXT_STEPS.md`, `API_CONTRACT.md`.

## 10. Decisions

Product decisions P1–P7 and D1–D11 are approved (see the header); this section records them.

- **D1 — Exact route boundary:** stateless client snapshot (no full geometry) + fingerprint;
  server never calls ORS. Retained; strengthened by R1–R8 (P1) and a no-router guarantee (P2).
- **D2 — Hourly weather:** retained; adds freshness age, 180-minute stale flag (tunable
  assumption), `weatherFingerprint` for advice invalidation.
- **D3 — Pace (APPROVED):** presets `relaxed 1.25 / standard 1.0 / brisk 0.85`, labelled
  approximate and unvalidated, per-hike override, profile-ready. No reserve-minutes control, no
  free multiplier. All ETAs are labelled approximate.
- **D4 — Destination time zone (APPROVED):** zones from hike coordinates, per waypoint, stored on the
  plan, never device/home/hard-coded, resolved offline on the backend with `@photostructure/tz-lookup`
  (88 KB, CC0-1.0, no dependencies). Cross-zone routes are supported (§4.2), not disabled.
- **D5 — Departure default:** none; ETAs appear after the user picks a time; default date is
  "today" in the destination zone. Retained.
- **D6 — Persist advice and forecast:** retained; optional saved fields; outdated reasons
  and table in §6.
- **D7 — Endpoints and AI:** free `/forecast` + AI `/preparation` v2; explicit tap only; AI
  has no router and no route-related output fields. Retained, strengthened.
- **D8 — Reach:** all entry points use the shared `SelectedRoute` panel; legacy v1 retired;
  route identity excludes date/time. Retained.
- **D9 — Day limit:** schedule unavailable above 24 h elapsed. Retained.
- **D10 — One authoritative route and vocabulary (new):** `SelectedRoute`, `routeFigures`,
  fixed label vocabulary, `matchStatus`; published vs calculated shown side by side with
  source labels and never reconciled. Covers X1–X8.
- **D11 — F5P milestone placement (new):** planned as a separate milestone after F5 and
  independent of F6/F7; F5 contains no onboarding code.

Two non-blocking implementation-plan questions: should the two-point Planner stop
invalidating its plan on date change in F5 or a follow-up; and exact Slovenian copy.

## 11. Dependencies and planned work (after approval)

Depends on F2 (schema/sync), F3 (`legs`), F4 (stops, breaks) and the existing
ORS/Open-Meteo/Mistral integrations. **One new dependency: the approved D4 resolver (`@photostructure/tz-lookup`, API workspace only).**
No new environment variables. Coordinates and times go to Open-Meteo (and Mistral on explicit
request) with no user identifiers; request bodies are not logged.

Indicative files: `packages/shared/src/{selected-route,schedule,time-zone,pace,preparation,saved-plan,contracts}.ts`;
`apps/api/src/{timezone/,forecast/,preparation/*,routing/ors.ts (timeZone on /plan),app.ts}`;
`apps/mobile/src/{route-figures.ts,PreparationPanel.tsx,preparation-api.ts,route-draft.ts,use-route-draft.ts,schedule-presentation.ts,screens/{CreateRoute,Planner,RouteDetails,NavigationPreview}Screen.tsx,saved/*,strings.ts}`.
Existing preparation tests migrate to v2 with unchanged intent (never weakened).

Slices (one reviewable change each): (1) shared schedule, fingerprint, time zone, pace + tests;
(2) `SelectedRoute`/`routeFigures` and vocabulary across existing surfaces (no new features);
(3) timeZone on `/plan` + forecast endpoint + hourly weather; (4) preparation v2 + prompt v4;
(5) schedule UI on Create; (6) saved-plan persistence + invalidation; (7) Planner/Details reuse,
retire v1.

## 12. Acceptance criteria (testable)

**Schedule (pure)**
- AC-S1 Depart 08:00, legs 60 + 45 min, 20-min break at the via point, `standard`: via
  arrival 09:00, leaves 09:20, completes 10:05; walking 1 h 45, breaks 20 min, elapsed 2 h 5.
- AC-S2 +10 min on a break shifts all later arrivals by exactly 10 min with **zero**
  ORS/forecast calls; route fingerprint unchanged, schedule fingerprint changed.
- AC-S3 Midnight crossing flags `crossesMidnight`; > 24 h, missing legs, zero duration,
  NaN/negative/over-bound input → `unavailable` with its reason, never a number.
- AC-S4 Two-point route without `legs` uses one leg from totals.

**Authoritative route (P1)**
- AC-R1 The preparation and forecast service factories take **no router**; an injected
  throwing router elsewhere is never reached; responses echo the request's route fingerprint.
- AC-R2 For one fixture route, Details (calculated section), Planner, Builder, 3D, schedule and
  AI context produce identical distance, ascent, and walking-time strings/values from
  `routeFigures`; only the documented labels appear (X2 regression).
- AC-R3 Published figures appear only with a "Po viru" label, are absent from schedule and AI
  context, and are never rescaled; Storžič and Lovrenška fixtures keep their different published
  and calculated figures side by side, `matchStatus = not_verified`.
- AC-R4 `routeFingerprint` is stable for the same line, changes with any vertex/leg/order change
  and does not change with date, time, pace, breaks or time zone.
- AC-R5 `verified-gpx` fixture with `providerDurationSeconds: null` yields
  `unavailable: no_timing_model` yet still lists stops and breaks; no published time is used.

**AI never calculates routes (P2)**
- AC-A1 Request validation: tampered leg sums/count, out-of-bounds coordinates, bad stop
  indices, mismatched time zone, oversize, unknown fields → 400 `INVALID_REQUEST`; `via` plans
  are accepted.
- AC-A2 Response schema has no coordinate/route/detour fields; adversarial fixtures (stop label
  asking for a better route or a different path, injected JSON) cannot change schema, notices or
  stops; `stopNotes` reference existing stops once.
- AC-A3 Context v4 contains selected stops only, schedule and hourly weather, ≤ 12 KB with 8
  stops, prompt ≤ 24 KB; no Mistral call without an explicit request; mock works offline.

**Time zones (P3)**
- AC-T1 With the device zone mocked to `America/New_York`, a Slovenian hike departing 08:00 local
  on 2027-07-10 resolves to `…T08:00:00+02:00` (06:00Z); on 2027-01-15 to `+01:00` (07:00Z); all
  displayed times are destination-local with the zone note shown.
- AC-T2 A resolver test for a non-Slovenian coordinate returns that location's zone (not
  `Europe/Ljubljana`); an unresolvable point → `time_zone_unknown`, no device/hard-coded
  fallback; a cross-zone fixture is **supported**: every waypoint shows its own local time with an
  absolute instant, a client zone that disagrees with the coordinates → 400.
- AC-T3 DST: `2027-03-28T02:30` Europe/Ljubljana rejected (`dst_gap`); `2027-10-31T02:30`
  resolved to the earlier occurrence `+02:00`; hikes spanning each change give correct absolute
  elapsed time; generic gap case `2027-03-14T02:30` America/Denver rejected.
- AC-T4 "Today", default date and the 0…+6 horizon use the destination zone (device date and
  destination date disagree in the fixture); Open-Meteo calls carry the resolved `timezone`.
- AC-T5 Stored `departureDateTime` must carry an offset valid for `timeZone` at that instant;
  schedule instants are ISO with offset; round-trip through local store/cloud mapper is lossless.
- AC-T6 `Intl.DateTimeFormat` with explicit `timeZone` verified on iPhone and Android runtime
  (recorded); otherwise F5 does not ship the schedule on that platform.

**Pace (P4)**
- AC-P1 `standard` equals the provider durations exactly; `relaxed`/`brisk` multiply every leg by
  the approved factor; changing pace never calls ORS; a per-hike override persists and
  `resolvePace` returns override ▸ profile default ▸ `standard`.
- AC-P2 Pace labels carry the "approximate / not measured" note; no copy claims accuracy or a
  safe pace. No profile storage, questionnaire or first-run code exists in F5 (P5): a repo
  check finds no new onboarding screens or profile documents.

**Weather, freshness, advice, saved plans (P6)**
- AC-W1 Hourly values are those of the hour nearest each ETA at that point (mocked Open-Meteo);
  sunrise/sunset per touched date; horizon and per-point `partial`; failure/malformed/timeout →
  `unavailable` with schedule intact; no zeros.
- AC-W2 Forecast age is displayed; stale flag appears after the threshold; opening a saved plan
  makes no network call; refresh is explicit.
- AC-W3 Outdated matrix of §6 is covered row by row (route, departure/pace/break, forecast
  change via `weatherFingerprint`, preferences, time passing); each shows its reason; stored data
  stays visible.
- AC-W4 Old F2/F3/F4 plans parse unchanged; a plan with departure, `timeZone`, pace, forecast and
  advice round-trips through store and cloud mapper; over-limit save fails with the existing
  message and loses nothing.
- AC-W5 Warnings (`ARRIVES_AFTER_SUNSET`, `CROSSES_MIDNIGHT`, `TIME_BUDGET_EXCEEDED` with breaks
  included) are deterministic and not removable by AI output.
- AC-W6 Accepting an F4 stop yields a new route fingerprint and invalidates schedule results and
  advice; retained candidates never appear in schedule, weather or AI.
- AC-W7 Equipment checklist renders with and without weather/stops, shows source and disclaimer;
  no safety-rating text.

**UX (P7)**
- AC-UX1 The first view shows route identity, one estimated time (walking + breaks) with finish
  time when set, and exactly one primary next action; fingerprints/IDs/versions never appear.
- AC-UX2 At most three warnings are visible by default in documented priority order, the rest in
  one disclosure; the "approximate estimate" explanation is reachable in one tap; provider
  baseline, sources and retrieval times are inside "Podrobnosti".
- AC-UX3 Every new surface has idle/loading/success/partial/error/outdated states (UI tests);
  unmount/cancel aborts requests; large-font layouts keep times untruncated.

**Quality gates**
- AC-Q1 `npm run verify`, `npm run test:rules`, `npm run mobile:check` pass with no skipped or
  weakened tests; commands and results recorded in `docs/testing/`.
- AC-Q2 One bounded live Open-Meteo check and one iPhone run of the main flows (set time → timeline
  → forecast → advice → save → reopen) recorded; provider outage → retry later, never fabricate.
  Live paid Mistral generation requires separate explicit approval.


## 13. Spec corrections found during implementation (2026-12-06)

1. Cross-zone routes are supported (user decision after rev. 2); `crosses_time_zones` was removed.
   `SelectedRoute.timeZone` became per-waypoint `waypoints[].timeZone`; the plan response carries
   `waypointTimeZones`.
2. Leg sums must match the route totals within max(1, 0.1 %) rather than ±1 m / ±1 s: provider totals and
   segment sums differ by rounding. A snapshot that fails this is **not built** (no schedule/panel), never
   adjusted.
3. Warnings are a pure function of schedule + forecast + preferences + clock and are computed on the
   device; the endpoints return schedule and weather only. `ESTIMATE_APPROXIMATE` is shown as the
   "Približna ocena" disclosure rather than in the warning list. Added `TIME_OFFSET_CHANGES`.
4. Weather requests are one Open-Meteo call per point (each in its own zone), nearest hour wins, ties go to
   the earlier hour; points that cannot be read are omitted (`partial`), never zero-filled. Sunrise/sunset
   are per point and per local date.
5. Forecast request accepts waypoints without zones and no departure (zone resolution only, e.g. older
   saved plans); response `waypointTimeZones` is then the server's resolution. Responses are flat
   (`routeFingerprint`, `scheduleFingerprint`, `waypointTimeZones`, `schedule`, `weather`, `retrievedAt`
   [+ `source`, `suggestions`, `noticeCodes` for preparation]); preparation does not echo its context.
6. Stored forecast is `{routeFingerprint, scheduleFingerprint, weather}`; stored advice carries
   route/schedule/weather/preferences fingerprints (§6). The device uses its own locally computed schedule
   fingerprint when storing, and verifies the server's schedule equals its own computation.
7. AI preparation is allowed without a departure (notice `SCHEDULE_NOT_SET`, no time or hourly-weather
   claims); only the schedule and hourly forecast need a departure.
8. v1 behaviour retired: POI list, daily maxima, "primerjava podatkov" box and "Osveženo za pripravo" in the
   preparation result (replaced by the schedule/forecast/warnings/stop notes above). Existing UI tests that
   asserted those were replaced by tests of the new behaviour (see the verification record); the F3
   "preparation accepts only two-point hikes" test was superseded (D1/D8).
9. Planner date edits still invalidate the Planner plan (open question O1, deliberately unchanged); the
   schedule date/time lives in the departure, not in the route identity.
