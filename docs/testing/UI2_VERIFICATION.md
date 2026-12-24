# UI2 "Priprava" verification (2026-12-24)

Specification: [UI2_PRIPRAVA.md](../product/UI2_PRIPRAVA.md). Status: automated checks pass; **iPhone check pending**.
The new screen has not been seen on a device or simulator yet.

## Commands run (branch `feat/priprava`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 417 passed (410 before UI2) |
| `@walkie/api` tests | 116 passed |
| mobile unit tests | 193 passed (190 before) |
| mobile UI tests | 292 passed (272 before), run in two halves |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | fails in this worktree: no `apps/mobile/.env` and no tunnel URL; `npm run device` provides both |

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `navigation.test.ts` (three kinds, rejected parameters), `MyRoutes.ui` (all kinds open and go back), `App.ui` (removed plan) |
| AC2 | `CreateRoute.ui`, `CreateRoutePoi.ui`, `TrailPlan.ui`: the functions of the old panels, reached through "Priprava" |
| AC3 | `Preparation.ui` (all or nothing, time zones, clock change, past date, typed times) |
| AC4 | `CreateRoute.ui`, `TrailPlan.ui` (stop and turning-point breaks move the arrival), `App.ui` (Planner has no break button) |
| AC5 | `ui2-preparation.test.ts` (59/60 %, 49/50 km/h, rounding, partial, missing), `Preparation.ui` (outdated) |
| AC6 | `Preparation.ui` (colour, spoken text, warning card, calm weather) |
| AC7 | `f5r-checklist.test.ts`, `f5r-packing-progress.test.ts`, `ui2-preparation.test.ts` |
| AC8 | `ui2-preparation.test.ts`, `MyRoutes.ui` (each kind, with and without a forecast, no API request) |
| AC9 | `TrailPlan.ui` (unreviewed, held, withdrawn, updated, no time model, no heights) |
| AC10 | `MyRoutes.ui` (change, save, start for each kind), `SavedPlans.ui`, `SavedPlansEditing.ui`, `PackingProgress.ui` |
| AC11 | `ui2-preparation.test.ts`, `MyRoutes.ui` (plans seeded in the stored format) |

## Changed expectations

Only where the specification changes the behaviour:
- Tests set the departure, pace and breaks through the sheets (`test/preparation-actions.ts`).
- The basic checklist has 7 items instead of 6 ("Zemljevid"), with short labels, no groups and no progress bar.
- Times read "8.00" instead of "08:00" on this screen. The whole schedule is checked through its spoken sentence.
- A plan opens in "Priprava". Its editor is behind "…" → "Uredi pot".
- "Priprava" opened from Details goes back to Details. Before, it went to the Planner.
- The fixture in `CreateRoutePoi.ui` now has legs that add up to the total, as the selected route has always required.

## Problems found and fixed

- **A departure could be lost.** A catalogue plan saved before any forecast had loaded (for example offline) lost its
  departure without a message. The route's own time zone is now used. Test: `TrailPlan.ui`. The problem is older than UI2.
- Opening a catalogue plan crashed when no API URL was set. `getRoute` now reports an error instead. Also older than UI2.
- A failed time zone lookup said "poskusi znova" but had no button. It has one now.

## Small changes beyond the list in the specification

- Preparation texts use the informal "ti", like the rest of the app.
- The break buttons in the Create editor are gone. The editor shows the break as text, and "Odmori na poti" changes it.
- "Preimenuj ali shrani kopijo" appears on a saved plan without changes, so copies stay possible.

## Known limits

- The available time is not stored with a plan, as before.
- A refreshed forecast counts as a change, so "Shrani" appears. The plan card counts items from the stored forecast.

## iPhone steps (`npm run device`, EAS development build)

1. "Poti" → "Priprava n/m" on the next hike. The number must match "Oprema". Tick an item, go back, check the new number.
2. "Spremeni": choose a day, time and pace, then close with ✕. Nothing may change. Repeat with "Potrdi".
3. Planner: calculate a route → "Pripravi se na pohod". There is no "Dodaj odmor". "Shrani", then the button disappears.
4. "Ustvari svojo pot" with a middle point → "Priprava" → "Dodaj odmor". The arrival moves by the break.
5. A catalogue route → "Načrtuj pohod". Try "Tja in nazaj", add a stop, and set the break at the turning point.
6. Set a departure in the next days. Check the weather rows, the source time, and amber values if rain or wind is high.
7. Airplane mode: open a saved plan. The forecast and its age stay. "Osveži" gives a clear error.
8. Type in the time and name fields. The keyboard must not cover the field or the button.
9. Largest text size and VoiceOver: weather rows read as one sentence, and sheets close with the escape gesture.
10. "Začni pohod" from each kind, then cancel.
