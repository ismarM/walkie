# F6b verification (2026-12-08)

Status: **implemented on a draft PR, not merged. Awaiting the user's iPhone review.** ETAs are off by design (model v1 failed validation).

## Commands run (branch `feat/f6b-trail-planning`)

| Command | Result |
|---|---|
| `npm run verify` (grpc, trails, `catalogue:check`, typecheck, dev-tooling, all workspace tests, API build) | pass: tooling 43, API 117, mobile unit 98, mobile UI 232, shared 234 (see PR for the final counts) |
| `npm run catalogue:validate-duration` | exits 1 on purpose: verdict **failed** (v1), recorded in the fail-closed record |
| `npm run test:rules` | not run: no Firestore field or rule changed (the plan is a new JSON payload inside the existing record bound) |

## What changed

- **Shared:** snapshot origin `catalogue-osm`, stats source `catalogue-geometry`, `catalogue` block and `durationModel` (additive, optional); `trail-plan.ts` (model, leg allocation, projection, highest point, builder); `saved-trail-plan.ts` (saved variant); validation record.
- **API:** no code change. Forecast already validates the shared snapshot; tests prove it accepts catalogue snapshots, never routes, and rejects inconsistent ones.
- **Mobile:** "Načrtuj pohod" on catalogue Details, new screen "Načrt pohoda", Preparation panel handles the no-timing state, saved catalogue plans in Moje poti, "Spremeni potek" into a Create draft.
- **Data:** `data/catalogue/validation/` (research rows, assembled reference set), `scripts/catalogue/build-duration-reference.ts`.

## Acceptance criteria

| AC | Status |
|---|---|
| AC1–AC3 contracts, fingerprint, model fixtures, total independent of stops | automated (shared tests) |
| AC4 fail-closed validation record | automated; the record says `failed` |
| AC5 no time while not validated | automated (UI + shared + API) |
| AC6 ETAs when validated | automated with the model forced on (shared, API) and via the development preview switch (UI); **not available to users** |
| AC7 missing elevation | automated |
| AC8 unreviewed chip, hold acknowledgement, never "verified" | automated |
| AC9 stops: projection within 75 m, ordering, bounds | automated for key points; **F4 POI candidates not wired** |
| AC10 save/reopen/update/keep/withdrawn | automated |
| AC11 ORS, favourites, editorial Details unchanged | existing suites pass unchanged |
| AC12 "Spremeni potek" | confirmation + Create draft built in the app; the conversion itself is exercised on the device (not unit-tested end to end) |
| AC13 offline | automated (saved plan reopens with the catalogue offline) |
| AC14 API | automated |
| AC15 verify, no new dependency, VoiceOver and 320 pt review | verify passes; no new dependency; device review pending |

## iPhone steps (EAS development build, `npm run device`)

1. Home → Raziskuj → open any route → Details. Below the chips there is **Načrtuj pohod**. Open it.
2. The screen shows "Nepregledano" and "Pot iz kataloga". It says the time is not available yet and why. There is no arrival time, no weather timeline. The clothing/packing list is there.
3. Add a stop from "Dodaj postanek" (key points such as a hut or saddle), remove it, try "Tja in nazaj" on a non-loop route (distance doubles, turn-around break appears). A loop route offers no return.
4. Open a route with a warning (road-heavy or very difficult): you must tap "Razumem, vseeno načrtujem" first.
5. Save ("Shrani pohod"), open Moje poti: the plan is listed as "Pot iz kataloga · Nepregledano". Turn on aeroplane mode and reopen it: it works from its stored copy.
6. "Spremeni potek" asks for confirmation and opens Create with the trail's start, stops and end as an ORS draft.
7. **Development builds only:** switch on "Razvojni predogled časa (NI POTRJEN)". A red-labelled banner appears and the departure/timeline UI works so you can judge the ETA experience; the numbers are NOT validated. Release builds cannot show this switch.
8. Existing flows (Planner, Create, favourites, the four editorial routes, saved ORS plans) behave as before.

Individual iPhone cases are not marked as passed here; they need the user's confirmation.

## Known limitations

- No ETAs, weather along the route or time-based packing advice for catalogue trails until a model passes validation (blocker; see the validation report).
- F4 POI candidates as stops and the D13 daylight card are not implemented; the D7 Open-Meteo elevation spike is untested.
- The 40 reference routes come from 2 areas; most references are hribi.net (and mirrors); overlap with the 57 itineraries used to fit 0.75 cannot be excluded because that list was not kept.
