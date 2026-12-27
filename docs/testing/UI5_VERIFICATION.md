# UI5 route details verification (2026-12-27)

Specification: [UI5_PODROBNOSTI_POTI.md](../product/UI5_PODROBNOSTI_POTI.md). Status: automated checks pass; **iPhone check pending**.
The screen has not been seen on a device yet. No new EAS build is needed for UI5 itself ("Izvozi" from UI3 still needs one).

## Commands run (branch `feat/podrobnosti-poti`)

The steps of `npm run verify` were run separately, some at the same time.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `printmap:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 436 passed (430 before) |
| `@walkie/api` tests | 125 passed (unchanged) |
| mobile unit tests | 208 passed (204 before) |
| mobile UI tests | 293 passed (298 before), run in two halves |
| `npx expo install --check` | up to date |
| `npx expo export` for Android and iOS | both bundles built |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | not run: no `apps/mobile/.env` and no tunnel URL in this worktree; `npm run device` provides both |

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `route-info.test.ts` (all 122 routes), `RouteDetailsScreen.ui`, `CatalogueMobile.ui`, `Catalogue.ui` (gRPC) |
| AC2 | `route-info.test.ts`, `RouteDetailsScreen.ui`, `CatalogueMobile.ui` |
| AC3 | `ui5-route-details.test.ts` (list, plan, hike), `route-info.test.ts` (details equal the list), `HomeScreen.ui`, `TrailPlan.ui`, `Export.ui` |
| AC4 | `ui5-route-details.test.ts` (the exact line), `App.ui`, `TrailPlan.ui` (nothing online) |
| AC5 | `TrailPlan.ui` (save, find, reopen, start), `Export.ui`, `export-pages.test.ts`; old saved plans: the unchanged tests of `SavedPlans.ui`, `MyRoutes.ui` |
| AC6 | `trails:check`; `f6-trails.test.ts` |
| AC7 | `App.ui` (Piramida: apply, resume, question, cancel, replace; Ojstrica: manual) |
| AC8 | `route-info.test.ts` (texts, checks and links of all 122 routes), `RouteDetailsScreen.ui`, `CatalogueMobile.ui` |
| AC9 | `CatalogueMobile.ui`, `CatalogueApp.ui`, `Catalogue.ui` |
| AC10 | `NavigationPreview.ui`, `RouteDetailsScreen.ui`, `CatalogueApp.ui`; the exact scroll position is **iPhone pending** |
| AC11 | `RouteDetailsScreen.ui` (the button is outside the scrolling part, figures stack, touch targets); look and VoiceOver are **iPhone pending** |

## Heights for Storžič

Source: GURS DMV 5 m (CC BY 4.0), 257 samples on the committed line, read from the sheets of the catalogue build. Summit 2,130 m (published 2,132 m),
ascent 1,010 m (published 1,015 m), largest step 19.2 m (limit 50 m). `trails:check` rebuilds both trails from the committed files and they are the same.
The line of Lovrenška jezera and its figures did not change.

Prepared map data: eight new tiles in `catalogue/print-map` for the two trails, made from the same OpenStreetMap extract. No existing tile changed.

## Changed test expectations

Each follows a change in the specification.

| Test file | Change | Spec |
|---|---|---|
| `f6-trails.test.ts` | Storžič has verified heights. The rule "no heights, nothing derived from them" is now tested with a pending copy of its config | 4 |
| `ui4-listed-routes.test.ts`, `discover-data.test.ts`, `HomeScreen.ui`, `Discover.ui`, `MyRoutes.ui` | Storžič 3,5 km · 1.010 m · 2 h 45 min and Lovrenška jezera 10,2 km · 4 h 10 min instead of the published figures | 4 |
| `RouteDetailsScreen.ui` | Rewritten for the shared screen. Removed with their parts: weather and equipment on details (5 tests), "own calculation" on the map (1 test) | 2, 3 |
| `VerifiedTrailDetails.ui` | Removed; what it tested is now in `RouteDetailsScreen.ui` and `route-info.test.ts`. "Walkie shows no time for a trail" no longer applies | 3, 4 |
| `CatalogueMobile.ui` (details) | Key points, checks and links are in the sheet; without a connection the name and figures stay visible | 3.2, 3.5 |
| `CatalogueApp.ui` | The same, for a route not opened before | 3.5 |
| `App.ui` | "Uredi pot" is "Načrtuj pohod"; tests of the Planner's sourced points use Piramida, because Lovrenška jezera and Storžič open "Priprava". No tab bar on details. "Priprava" opened from details is tested with the verified trails | 3.1, 3.3 |
| `NavigationPreview.ui`, `catalogue-data.test.ts` | One 3D button; 3D shows Walkie's time for verified trails and catalogue routes | 3.1, 4 |
| `catalogue-data.test.ts` | Descent and highest point are in the sheet, not among the figures. The removed `itineraryOf` is replaced by the direction line (`route-info.test.ts`) | 3.1, 3.2 |
| `route-details.test.ts` | Removed: "associated plan" (1 test), which only fed weather and equipment on details | 2 |
| `RouteFigures.ui` | The details map no longer shows the user's own calculation, so it is not one of the compared surfaces | 2 |
| `Catalogue.ui`, `TrailPlan.ui`, `planner-entry.ts` | New names of buttons and parts only; helpers go back from details first | 3.1 |

## Found while building

- The 3D view of catalogue routes still said that the time "is not checked yet", although lists and details show it since UI4. It now shows the same time.
- "Neocenjeno" on the difficulty label is now "Neocenjena" everywhere, as in the filters.
- The space for the status bar was added twice above the photo. It is now added once.

## Known limits

- "Preverjena trasa" means a comparison with the published description and OpenStreetMap, not a walk on the ground. Nobody has walked these lines for Walkie.
- Walkie's time for the two trails differs from the published one: Lovrenška jezera +35 min, Storžič −20 min. The published time is in the sheet.
- Piramida needs a connection for its map, because its line is calculated.
- `STATUS_LABEL`, `routeTitleLine`, `queryCatalogue` and `nearby` are still used only by their own tests.

## iPhone steps (`npm run device`, the current development build is enough)

1. Home → Lovrenška jezera: photo, three figures, direction, "Preverjena trasa". Tap the label: it explains itself. Tap again: it closes.
2. Scroll to the end: "Načrtuj pohod" stays at the bottom and covers nothing. There is no tab bar.
3. "3D": the same line and time. Back: the same place on the screen.
4. "Opis, viri in licence": read it, open one link, share the route, close it with ✕ and by tapping beside it.
5. "Načrtuj pohod" → "Priprava" with 4 h 10 min. Save it, find it in Moje poti with "Preverjena trasa", open it again.
6. The same for Storžič (2 h 45 min), in airplane mode.
7. Piramida: "Izračunana povezava" under the map, "Načrtuj pohod" opens the Planner. Ojstrica: no map, a sentence.
8. "Vse poti" → a catalogue route: "Nepregledano", map, height profile. One of the held routes: the warning with the reason.
9. Airplane mode → a catalogue route you have not opened: name and figures, "Poskusi znova". Turn the connection on and tap it.
10. Profil → "Poti s spleta" → a route: loads, and Back returns to the list.
11. Largest text size and VoiceOver on details and in the sheet.
