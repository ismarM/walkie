# UI6 "Nova pot" verification (2026-12-27)

Specification: [UI6_NOVA_POT.md](../product/UI6_NOVA_POT.md). Status: automated checks pass; **iPhone check pending**.
The screen has not been seen on a device yet, and no real openrouteservice request was made from it. No new EAS build is needed for UI6 itself
("Izvozi" from UI3 still needs one).

## Commands run (branch `feat/nova-pot`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `printmap:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 437 passed (436 before) |
| `@walkie/api` tests | 127 passed (125 before) |
| mobile unit tests | 213 passed (208 before) |
| mobile UI tests | 292 passed (293 before), run in two halves |
| `npx expo install --check` | up to date |
| `npx expo export` for Android and iOS | both bundles built |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | not run: no `apps/mobile/.env` and no tunnel URL in this worktree; `npm run device` provides both |

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `App.ui` (Piramida, Ojstrica, "Spremeni potek"), `MyRoutes.ui` ("+ Nova pot", "Uredi pot"), `navigation.test.ts` (the old destinations are rejected) |
| AC2 | `new-route-map.test.ts` (times), `NewRoute.ui`, `App.ui`, `PlaceSearch.ui` |
| AC3 | `new-route-map.test.ts`, `NewRoute.ui` (three seconds, late answer, kept results), `App.ui` (no automatic repeat) |
| AC4 | `NewRoute.ui`, `App.ui`, `route-draft.test.ts` (no saved plan from a stale result) |
| AC5 | `route-draft.test.ts`, `route-stops.test.ts` (a line that passes twice), `NewRoute.ui` (tap on the line, round route, undo) |
| AC6 | `route-stops.test.ts`, `NewRoute.ui` (VoiceOver actions, dragging), `NewRoutePoi.ui` (break moves with its stop); the feel of dragging is **iPhone pending** |
| AC7 | `NewRoutePoi.ui` |
| AC8 | `route-draft.test.ts`, `SavedPlans.ui`, `SavedPlansEditing.ui`, `MyRoutes.ui`, `NewRoute.ui` |
| AC9 | `SavedPlansEditing.ui` (changed and deleted on another device) |
| AC10 | `App.ui` (question, cancel, replace, a late answer to the question), `MyRoutes.ui`, `NewRoute.ui` |
| AC11 | API tests for `routeOnly` and `ROUTING_RATE_LIMITED`, `api.test.ts` |
| AC12 | `App.ui`, `NewRoute.ui`, `PlaceSearch.ui` |
| AC13 | `App.ui` (one map, touch targets, text scaling); small screen, large text and keyboard are **iPhone pending** |

## Changed test expectations

Each follows a change in the specification.

| Test file | Change | Spec |
|---|---|---|
| `CreateRoute.ui` → `NewRoute.ui`, `CreateRoutePoi.ui` → `NewRoutePoi.ui`, `planner-entry.ts` → `new-route-actions.ts` | Renamed. No "Izračunaj pot"; the calculation starts by itself. "Razveljavi spremembe" (back to the last calculation) is "Razveljavi" (one step). "Ob poti" is a sheet | 3, 4 |
| `App.ui` | The Planner tests use "Nova pot". Figures are one button that opens "O izračunu". The question before replacing work has one text. A dashed line and disabled "Naprej" replace the text about an outdated result | 3, 4, 5 |
| `PlaceSearch.ui`, `place-draft.test.ts`, `route-draft.test.ts` | A new point is the end, not a point before the end. Role buttons are replaced by "Premakni pred prejšnji cilj" and "Zamenjaj" | 3.2 |
| `SavedPlans.ui`, `SavedPlansEditing.ui`, `my-routes-harness.tsx` | Saving, conflicts and copies are tested in "Priprava" with the real session. An old Planner plan can get a third point | 5 |
| `MyRoutes.ui`, `navigation.test.ts` | Both kinds of plan open the same screen. `planner`, `createRoute` and the plan revision in `preparation` are gone. Saved work is replaced without a question | 5 |
| `api.test.ts` | The app sends `routeOnly: true`; new error text | 4 |
| `f3-contracts.test.ts`, `f3-via-routing.test.ts` | Added: a round route (A → B → A) is accepted | 3.2 |
| `RouteFigures.ui`, `NavigationPreview.ui`, `PackingProgress.ui`, `Export.ui`, `Catalogue.ui`, `TrailPlan.ui`, `Onboarding.ui`, `Preparation.ui` | The same checks on the new screen or session; new names only | 2 |

Removed, because the function was removed (section 2 of the specification):

| Removed tests | Why |
|---|---|
| 003 U1 and U2, Phase 1 P1-D, Phase 2A (daily weather and points of interest under a Planner result), `routeWeatherSamples` | The Planner result cards are gone; hourly weather is tested in "Priprava", huts and water in `NewRoutePoi.ui` |
| Planner date field (part of 002 AC1 and AC7, Home H5) | The day is chosen in "Priprava" |
| Planner endpoint buttons (part of P1-B) and map hint (`mapSelectionHint`) | Tapping needs no chosen role |
| "Nadaljuj osnutek" in the Planner | There is one unfinished work |
| `plannerHandoff`, `planningSelectionKey` | Replaced by the one question, tested in `App.ui` |

M2A A3 (two calls in one moment make one request) is now in `NewRoute.ui`.

## Found while building

- The API refused every route that ends where it starts, although `API_CONTRACT.md` allows it. Now only equal neighbours are refused.
- "Priprava" cannot be opened when the lengths of the parts do not add up to the whole route. The screen now says so instead of only blocking "Naprej".
- "Spremeni potek" replaced unfinished work without a question. It now asks.

## Known limits

- The app and the server have to be updated together: an older server refuses round routes and ignores `routeOnly`.
- The limit of one calculation every 3 seconds is for one phone. Many users at once can still reach the shared openrouteservice limit; the app then says to
  try again in a minute.
- Unfinished work is lost when the app is closed, as before.
- When the map shows a whole country, a tap within a few kilometres of a pin opens that pin. Zooming in solves it.
- `homeRoutePreset` in `home-routes.ts` is used only by its own test, as before UI6.

## iPhone steps (`npm run device`, the current development build is enough)

1. Moje poti → "+ Nova pot": a map with only the search and one sentence. There is no tab bar.
2. Tap a start and an end near a path. After about a second the line and "Razdalja · Vzpon · Čas hoje" appear without a button.
3. Tap a third place: it is the new end (3). Was that what you expected?
4. Tap the line → "Vmesna točka". Then "Razveljavi" twice: each tap takes back one change.
5. Drag a point by its handle to another place in the list. The list must not scroll at the same time. Then do the same with "Premakni gor".
6. Round route: tap the pin of point 1 → "Dodaj kot nov cilj". The route returns to the start.
7. Search "Triglav" or a hut: the keyboard covers no result you need. Choose one: "Dodano" with "Premakni pred prejšnji cilj".
8. "Moja lokacija": the permission question appears only now.
9. "Ob poti": find a hut, look at the added distance, accept, then "Razveljavi".
10. "Naprej" → "Priprava" → save. Moje poti → "Uredi pot": the line is there at once. Change a point, save again: still one plan.
11. Open an old plan from "Načrtovalnik" and one from "Ustvari svojo pot", if you have them.
12. With unfinished work open Piramida → "Načrtuj pohod": one question; "Prekliči" keeps your points.
13. Airplane mode: move a point → "Ni povezave", the old line is dashed. Turn the connection on → "Poskusi znova".
14. Largest text size with 5 points: "Naprej" stays visible, the list scrolls. VoiceOver: read the points and move one with its actions.
