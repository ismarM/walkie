# F6b verification (2026-12-08)

Status: **user iPhone review 2026-12-08: "F6b works as expected"; merge approved (PR #29 spec, then PR #30).** Automatic ETAs stay enabled with their uncertainty disclosures (model v2, thin validation margin; see Known limitations).

## Commands run (branch `feat/f6b-trail-planning`)

| Command | Result |
|---|---|
| `npm run verify` (grpc, trails, `catalogue:check`, typecheck, dev-tooling, all workspace tests, API build) | pass: tooling 43, API 116, mobile unit 98, mobile UI 235, shared 245 |
| `npm run catalogue:validate-duration` | exits 1 on purpose: verdict **failed** (v1), recorded in the fail-closed record |
| `npm run catalogue:validate-duration -- --fresh --model walkie-additive` | exit 0: **validated** (91 routes); recorded in the fail-closed record |
| `npm run catalogue:validate-duration` (v1, development set) | exit 1: failed (history) |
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
2. The screen shows "Nepregledano" and "Pot iz kataloga", then **Ocena časa je približna** with the measured accuracy ("8 od 10 primerov znotraj ±25 %, okoli +5 % počasnejša, večinoma en vir"). Under it: the packing list, "Nastavi uro odhoda" and the "Približna ocena" disclosure.
2a. Set a departure (date within 6 days, time): a timeline with "prihod ≈" at each stop, the automatic "Najvišja točka" and (with a connection) hourly weather per point appear; packing advice reacts to the times and temperatures. All times carry "≈". There is no field to type a duration anywhere.
2b. Under the stops, tap **Poišči koče in vodne vire ob poti**: points from OpenStreetMap within 75 m of the line are listed with "© OpenStreetMap contributors"; adding one gives a stop with the F4 break (hut 15 min). In aeroplane mode the button reports the failure and the key points still work.
2c. **Dnevna svetloba na začetku** shows "Sončni vzhod … · zahod …" for today and the next 6 days (online only; offline it says so). It works although there is no time estimate.
3. Add a stop from "Dodaj postanek" (key points such as a hut or saddle), remove it, try "Tja in nazaj" on a non-loop route (distance doubles, turn-around break appears). A loop route offers no return.
4. Open a route with a warning (road-heavy or very difficult): you must tap "Razumem, vseeno načrtujem" first.
5. Save ("Shrani pohod"), open Moje poti: the plan is listed as "Pot iz kataloga · Nepregledano". Turn on aeroplane mode and reopen it: it works from its stored copy.
6. "Spremeni potek" asks for confirmation and opens Create with the trail's start, stops and end as an ORS draft.
7. Try "Tja in nazaj" with a departure: outbound and return ETAs, the turn-around break, and a longer total. Move a stop: the total stays the same, the legs shift.
8. Existing flows (Planner, Create, favourites, the four editorial routes, saved ORS plans) behave as before.

The user approved F6b as a whole after testing on the iPhone ("works as expected"). Individual cases above were not recorded one by one and are not marked as passed individually.

## Known limitations

- The time model passed the pre-registered gate on 91 routes with a **thin margin** (median +4.8 % against ±5 %; 80 of 91 routes from one source family; on the 75 new pool routes alone the median is +5.6 %). The app states its accuracy; see the validation report §6c.1.
- D7: measured elevation is sent for catalogue-trail waypoints, but there is no forecast to see it while ETAs are off (covered by an API test and a live spike, not on the device).
- The 40 reference routes come from 2 areas; most references are hribi.net (and mirrors); overlap with the 57 itineraries used to fit 0.75 cannot be excluded because that list was not kept.

## Follow-up (tracked separately, not blocking the merge)

- Additional independent validation: at least 30 more routes from sources other than the hribi.net family (PZS signpost times with permission, tourism boards, own recordings), then re-run the same gate on the union. Any v3 model needs a third untouched set.
- Extend the validation pool south of ~46.0° N once a terrain model for that area is available.
- To switch ETAs off, change the verdict in `duration-validation-record.ts`; the UI already shows the no-time state.
