# F5 — Smart Hiking Preparation: verification record

Date: 2026-12-06 · Branch `feat/f5-smart-preparation` (from `origin/main` @ `5e9376d`) · PR #15 **merged** after the user's iPhone review ("works as expected"). Per-case device results (incl. AC-T6 Hermes `Intl` zones, cross-zone display) were not recorded individually.
Specification: [F5_SMART_PREPARATION.md](../product/F5_SMART_PREPARATION.md) (rev. 3).
Environment: Linux, Node 24.22.2. No live provider, device, or paid Mistral call was made.

## Commands executed (all on this branch)

| Command | Result |
|---|---|
| `npm install --include=dev` (after adding `@photostructure/tz-lookup` to `apps/api`) | OK |
| `npm run verify` (`grpc:check`, `typecheck`, `test:dev`, `test`, `build:api`) | exit 0 — dev scripts 43/43, API 153/153, mobile unit 94/94, mobile Jest 183/183 (19 suites), shared 51/51, `dist/server.js` built |
| `npm run test:rules` | exit 0 — 1/1 (Firestore rules untouched) |
| `npm run mobile:check` | **not run** (needs a live tunnel URL; `npm run device` runs it) |

## What the automated tests prove (and do not)

They mock Open-Meteo, Mistral, ORS and the native map. They prove contracts, state rules, schedule
arithmetic, invalidation rules and screen behaviour. They do **not** prove iPhone rendering, Hermes `Intl`
time-zone behaviour (AC-T6), live Open-Meteo output, live Mistral output, or live ORS legs.

## Acceptance coverage (F5 spec §12)

| AC | Where |
|---|---|
| S1–S4 schedule (example 08:00 → 09:00/09:20/10:05; breaks; pace; midnight; unavailable reasons; two-point legs) | `packages/shared/test/f5-schedule.test.ts` |
| P1 pace presets ×1.25/1.0/0.85, `resolvePace` | shared test; `Preparation.ui.test.tsx`; `CreateRoute.ui.test.tsx` (F5) |
| R1 no router in preparation/forecast; echo of fingerprints | `apps/api/test/f5-forecast.test.ts`, `preparation-provider.test.ts` |
| R2 identical figures on every surface for one route and pace | `apps/mobile/test/RouteFigures.ui.test.tsx` |
| R3/R4 published vs calculated stay separate; fingerprint excludes date/time/pace/breaks | shared tests; existing Details tests (`Čas po viru`) |
| R5 GPX-like route without timing → `no_timing_model`, stops still listed | shared + `Preparation.ui.test.tsx` |
| A1–A3 validation, no route fields in advice, context contains selected stops only, prompt v4 | shared + API tests |
| T1–T5 destination zones, per-waypoint cross-zone display, DST gap/fold, horizon in destination zone, resolver | shared, API and UI tests (device zone is irrelevant by construction) |
| T6 Hermes `Intl.DateTimeFormat` with `timeZone` on iPhone/Android | **UNVERIFIED — device check required** |
| W1–W7 hourly weather, freshness/stale (180 min), outdated matrix, saved-plan round-trip, warnings, F4 stops | shared, API, mobile unit and UI tests |
| UX1–UX3 first view, ≤3 warnings, approximate disclosure, states | `Preparation.ui.test.tsx` (layout/visual quality is device-only) |
| Q2 one live Open-Meteo check and an iPhone run | **PENDING (user review)** |

## Tests changed because the specification changed (not weakened)

The F5 spec retires parts of the v1 preparation (POI list, daily maxima, "primerjava podatkov" box,
"Osveženo za pripravo" technical context, recalculating request). Replaced, with the new behaviour covered
in `Preparation.ui.test.tsx` / `f5-forecast.test.ts` / shared tests:

- API: `preparation-context`, `preparation-contract`, `preparation-prompt`, `preparation-service` tests
  (v1 context/prompt/service) → `f5-forecast.test.ts` (context v4, prompt v4, service, forecast, weather,
  resolver); `preparation-provider.test.ts` kept (adapter cases unchanged) and its app-level cases migrated.
  Plan-response tests now include the additive `waypointTimeZones`.
- Shared: `preparation.test.ts` → `f5-schedule.test.ts`, `f5-forecast-preparation.test.ts`;
  "F3 decision 2: preparation accepts only two-point hikes" superseded (v1 hike request is now rejected;
  via routes use the snapshot).
- Mobile `App.ui.test.tsx`: removed eight tests of the retired v1 content (daily maxima labels, POI
  unavailable/empty/truncated notices, time-comparison box, technical-context box, rich-fixture fact
  duplication); changed "advice clears on edit" tests to the approved behaviour "advice stays visible and is
  marked outdated with a reason" (plus checklist reset on a new request); request-shape assertions now
  expect the v2 snapshot request without geometry; the label "Ocena časa ORS" → "Predviden čas hoje".
- `preparation-api.test.ts` / `preparation-fixtures.ts` migrated to v2.

## Known limitations

- Hourly forecast is at waypoints/ETAs only; nothing between points. Daylight uses Open-Meteo sunrise/sunset only.
- Pace factors are approximate, unvalidated product assumptions (approved); ORS durations can be far too short on
  steep routes (e.g. Storžič 2.4 km / 1016 m ascent in ~1 h 7 min).
- Planner date edits still invalidate the Planner plan (open question O1, unchanged).
- Border accuracy of the offline zone resolver is approximate near zone borders; an unresolved point makes the
  schedule explicitly unavailable.
- F5P (profile/onboarding) and GPX timing are not implemented (separate milestones).

## iPhone test steps

1. In this worktree: `npm install --include=dev`; make sure `apps/api/.env` has `ORS_API_KEY` and
   `apps/mobile/.env` has the Firebase variables (copy from the main checkout; never print them).
2. `npm run device` (starts API + tunnels + Metro, runs the preflight, prints the QR for the EAS development build).
   For AI in mock mode start the API with `PREPARATION_MODE=mock` (Mistral only with your explicit approval).
3. Ustvari svojo pot → tap start, a via point and finish → *Izračunaj pot* → optionally *Poišči točke ob poti*
   and add a stop with a break.
4. In *Priprava na pohod*: *Nastavi uro odhoda* → date + time (e.g. tomorrow 08:00) → check the timeline
   and finish time, then change a break with the stepper (times shift, no routing) and the pace chips.
5. Forecast appears per point (age is shown); *Osveži napoved* refreshes; try airplane mode (timeline stays, error is explicit).
6. *Pripravi AI priporočila* (mock): equipment checklist, stop notes, outdated notice after changing pace/break.
7. Save → *Moje poti* → reopen: departure, pace, forecast and advice are restored with no routing and no silent refresh.
8. Planner/Details: calculate a route and compare *Predviden čas hoje* in Planner, Details map card, 3D and preparation
   (they must match); published "Čas po viru" stays separate.
9. Device clock/zone: change the iPhone zone and confirm the times stay in the hike's local time; also record whether
   times render at all (Hermes `Intl` time zones, AC-T6).
