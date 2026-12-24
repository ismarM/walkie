# UI4 "Vse poti" verification (2026-12-25)

Specification: [UI4_VSE_POTI.md](../product/UI4_VSE_POTI.md). Status: automated checks pass; **iPhone check pending**.
The screens have not been seen on a device yet. No new EAS build is needed for UI4 itself ("Izvozi" from UI3 still needs one).

## Commands run (branch `feat/vse-poti`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `printmap:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 430 passed (425 before UI4: 11 new, 6 removed with the collections and the regional list) |
| `@walkie/api` tests | 125 passed (unchanged) |
| mobile unit tests | 204 passed (206 before) |
| mobile UI tests | 298 passed (302 before), run in two halves |
| `npx expo install --check` | up to date |
| `npx expo export` for Android and iOS | both bundles built |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | not run: no `apps/mobile/.env` and no tunnel URL in this worktree; `npm run device` provides both |

There are fewer tests because the parts they tested are gone. All of them are listed below.

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `ui4-listed-routes.test.ts`, `Discover.ui` |
| AC2 | `HomeScreen.ui`, `Discover.ui` (the search field gets the focus only from Home's search), `CatalogueApp.ui`, `MyRoutes.ui`. The test proves the focus call, not the keyboard: **iPhone pending** |
| AC3 | `ui4-listed-routes.test.ts`, `discover-data.test.ts`, `Discover.ui`, `HomeScreen.ui` |
| AC4 | `ui4-listed-routes.test.ts` |
| AC5 | `ui4-listed-routes.test.ts`, `Discover.ui` |
| AC6 | `ui4-listed-routes.test.ts`, `Discover.ui` |
| AC7 | `ui4-listed-routes.test.ts`, `Discover.ui`, `DiscoverMap.ui`, `CatalogueMobile.ui` (Home) |
| AC8 | `DiscoverMap.ui` (only after the tap, once; order; every failure). "Sends nothing" is by construction: the position goes only into the function that sorts on the phone |
| AC9 | `DiscoverMap.ui` |
| AC10 | `CatalogueApp.ui`, `DiscoverMap.ui`; the exact list position is **iPhone pending** |
| AC11 | `Discover.ui`, `DiscoverMap.ui` |
| AC12 | `HomeScreen.ui`, `CatalogueMobile.ui`, `MyRoutes.ui` |
| AC13 | `Catalogue.ui` |
| AC14 | **iPhone pending** |

## Changed test expectations

Each follows a change in the specification.

| Test file | Change | Spec |
|---|---|---|
| `Discover.ui` | Rewritten: 122 routes, the filter sheet, no "Razvrsti" menu, walking time shown | 3.1–3.4, 3.7 |
| `DiscoverMap.ui` | Rewritten: lines on the map, the list row instead of the preview card, no radius, no "suggested" mark on pins | 3.5, 3.6 |
| `CatalogueApp.ui` | The two "Raziskuj" journeys now use "Vse poti" from Home | 3, 4 |
| `CatalogueMobile.ui` | Home shows catalogue routes only in "Predlogi zate". Removed: search on Home, "Prikaži vse", the offline note on Home, the saved list on Home. Search and offline are tested in `Discover.ui`, saved and withdrawn routes in `MyRoutes.ui` | 4 |
| `HomeScreen.ui` | Search opens "Vse poti"; suggestion cards replace the regional cards; the sources list is gone (credits stay in the route details) | 4 |
| `Onboarding.ui` | Removed: the "Prilagodi predloge sebi" entry on Home. It is in Profil | 4 |
| `App.ui` | The search that must survive is the one in "Vse poti"; the last part of Home is "Predlogi zate" | 3, 4 |
| `MyRoutes.ui` | "Najdi pot" opens "Vse poti"; new test for the next plan on Home | 4, 5 |
| `Catalogue.ui` | The gRPC screen opens from Profil and its button returns there | 2 |
| `CreateRoute.ui`, `CreateRoutePoi.ui`, `PlaceSearch.ui`, `planner-entry.ts` | The Create screen is opened from "Moje poti" → "+ Nova pot", not from Home. Nothing else changed | 2 |
| `discover-data.test.ts` | Four filter groups, one search preset. Removed with their features: collection presets, radius, destination, loops, region | 3.4, 3.5 |
| `f6c-collections.test.ts` | Removed with the collections (5 tests) | 4 |
| `f5p-profile.test.ts` | Removed with the regional section on Home (1 test and the assertions for its two helpers) | 4 |

## Found while building

- Without the button on Home, "Ustvari svojo pot" could not be reached once the Planner had been used: "+ Nova pot" returns to the planner used last.
  The Planner now always shows the button. Before, it showed only "Nadaljuj osnutek" when a draft existed. This was not in the approved text.
- A hidden screen stays in memory, so its keyboard could stay up over the next one. "Vse poti" now closes the keyboard when it is left.

## Known limits

- The time is an estimate. On 91 routes 84 % of the times were within ±25 % ([check](F6B_DURATION_VALIDATION.md)).
- Ojstrica has no start point in the app, so it is not on the map and has no distance in "Blizu mene".
- The older functions `queryCatalogue`, `nearby` and `routeTitleLine` are now used only by their own tests. They can go when the route details screens are joined.

## iPhone steps (`npm run device`, the current development build is enough)

1. Home: the search field, the next plan (or none), one large route, "Predlogi zate". Scroll the suggestions sideways.
2. Tap the search field: "Vse poti" opens with the keyboard up. Go back: the keyboard is gone. "Vse poti" on Home opens it without the keyboard.
3. Search "krn", "KRN" and "storzic". Tap a route and come back: the search and the place in the list are the same.
4. "Filtri" → Pohorje and 5–10 km: the button says "Pokaži 12 poti". Close with ✕: nothing changed. Do it again and apply.
5. Remove one filter with its ✕. Choose filters that match nothing: the button says "Ni poti".
6. End of the list → "Pokaži": 15 more routes, each with a reason.
7. "Blizu mene": allow, then again with the location denied in Settings.
8. "Zemljevid": zoom from all of Slovenia to one area. The lines appear, and the map stays smooth. Tap a pin, then its row, then Back: the same map and pin.
9. Airplane mode → restart the app → "Vse poti": the saved routes with a date.
10. Moje poti → "Najdi pot"; Profil → "Poti s spleta"; Načrt → "Ustvari svojo pot".
11. Largest text size and VoiceOver on Home, "Vse poti" and the filter sheet.
