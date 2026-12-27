# F3 — "Ustvari svojo pot" / Planner 2.0

> **UI6 (2026-12-27):** "Ustvari svojo pot" and the Planner are now one screen, "Nova pot". It calculates by itself, a new point becomes the **end** of the route
> (this document puts it before the end), and round routes are allowed. The saved format and the API for `via` still apply. See [UI6_NOVA_POT](UI6_NOVA_POT.md).

Status: **approved by the user on 2026-11-24** (decisions 1–4 as recommended; decision 5
changed: via points get dedicated 3D markers).
Branch: `feat/f3-planner` (from `origin/main` @ `f3e4507`).

Sources: blueprint V3 §3C, §4, §4A, §7 (F3 row); route-builder roadmap §2, §3, §8 (F3);
`docs/product/F2_SAVED_PLANS.md`. Product decision: sign-in is mandatory — every
guest-mode mention in the blueprint is void.

## 1. Goal

A distinct, standalone **"Ustvari svojo pot"** screen where a signed-in user composes
a route from an ordered list of points (start, 0–8 via points, finish), calculates it
with the same routing engine as the existing Planner, inspects it in 3D, returns,
edits and saves it as a Moje poti plan — with no unnecessary recalculation.

## 2. Scope

In scope:

1. **Entry points:** a "Ustvari svojo pot" button on Home and in Moje poti.
2. **Create screen** (new, `createRoute` navigation destination):
   - Map tap adds a point: 1st tap = start, 2nd = finish, further taps insert a via
     point before the finish. Max 10 points (start + 8 via + finish).
   - Ordered point list: role derived from position (first = Izhodišče, last = Cilj,
     others = Vmesna točka N). Per point: move up / move down (accessible buttons,
     no drag gesture library), remove. "Počisti vse" with confirmation.
   - Actions: **Izračunaj pot**, **Prekliči izračun** while loading, **Poskusi znova**
     after an error, **Razveljavi spremembe** (restore the points of the last
     successful calculation), **Ogled v 3D**, **Shrani** / **Shrani kot kopijo**.
   - Result summary: total distance, ORS walking estimate, ascent, and per-leg
     distance/duration (A→B, B→C …) with the existing ORS caveat texts.
3. **One routing engine:** extend `POST /api/hikes/plan` with optional `via` points
   (backward compatible). The Create screen and the existing Planner call the same
   mobile API client (`requestPlan`) and the same backend router (`createRouter`).
4. **Domain logic outside UI:** a pure `route-draft` module (ordered points, atomic
   commands `addPoint`, `movePoint`, `removePoint`, `clear`, `revert`; input
   fingerprint; stale/current detection) plus a `useRouteDraft` hook that owns
   requests, cancellation and stale-response protection. The hook lives at app level
   (like `usePlanningSession`), so the draft survives navigation.
5. **State continuity:** create → calculate → 3D → Back → edit → save.
   - Navigation (3D, Back, Moje poti, Profile) never invalidates or recalculates.
   - Editing points marks the result **stale**: the previous line stays visible as
     "Prejšnji izračun — ne ustreza več točkam", Save and 3D use only a current result.
   - If the points return to the exact fingerprint of the last calculation (via
     Razveljavi or manual re-edit), the stored result is current again — no request.
   - A failed or cancelled recalculation keeps the previous result and points.
   - Late responses from superseded requests are discarded.
6. **Saving through the F2 model** (`SavedPlan`, same Firestore collection/outbox):
   - `orderedWaypoints` = all points in order; `request` gains optional `via`.
   - New optional field `editor: 'planner' | 'create'` (absent = `planner`) decides
     which screen Moje poti opens. `geometrySource` stays `openrouteservice`.
   - First save: new ID, revision 1. Saving after editing an opened plan: same ID,
     `revision + 1`. "Shrani kot kopijo": new ID, revision 1.
   - Existing F2 two-point plans remain valid unchanged (no data migration needed;
     the schema change is additive). Opening them still uses the existing Planner.
   - Opening a `create` plan from Moje poti restores points + result without a
     routing call; replacing an unsaved/modified draft asks for confirmation.
7. **3D:** `navigationPreview` gets params `{source: 'createRoute'}` and shows exactly
   the draft's current result (same geometry and statistics). Only one native map is
   mounted at a time: the Create map unmounts while inactive (its camera region is
   kept in a ref and restored), and the Planner map is also suspended while Create
   is active. 3D shows numbered markers for every via point (see decision 5).
8. **Slovenian states:** empty ("Kam želiš hoditi? Dotakni se zemljevida …"), loading,
   cancelled, ROUTE_NOT_FOUND, timeout, offline/network, invalid response,
   configuration error, stale result, save pending sync / offline save / conflict
   (reusing F2 sync messages).

Out of scope (unchanged from the brief): POI/huts/stops and break durations (F4),
departure time/ETA/weather/gear/AI and preparation for multi-point plans (F5),
GPS (F7), paid Mistral calls, authenticated backend endpoints, redesign of existing
screens, place search/geocoding, drag-to-reorder, GPX import, `.env` changes,
new native dependencies.

## 3. Contract changes

`HikePlanRequest` (shared, additive):

```ts
{ start: GeoPoint; end: GeoPoint; date: CalendarDate; via?: GeoPoint[] } // via: 0..8
```

Validation: at most 8 via points; no two **consecutive** points (start, ...via, end)
may be identical; start ≠ end unchanged. Body limit (16 kB) unchanged.

`PlannedRoute` (shared, additive): optional
`legs?: {distanceMeters, durationSeconds, startIndex, endIndex}[]` derived from ORS
`segments` and `way_points`. Validated: `legs.length === points − 1`, indices
contiguous, increasing and within the geometry, finite non-negative values. If ORS
returns inconsistent segment data the request fails as `ROUTING_UNAVAILABLE`
(`invalid_response`) — legs are never synthesized. Weather/POI enrichment and the
preparation endpoint are unchanged.

`SavedPlan` (shared, additive): `orderedWaypoints` 2..10 and must equal
`[start, ...via, end]`; optional `editor`. `plannedStops` stays empty.

`docs/API_CONTRACT.md` is updated accordingly.

## 4. Decisions requiring approval

1. **Separate draft state for Create** (recommended). The Create screen has its own
   `useRouteDraft` instance; the existing Planner keeps `usePlanningSession`
   untouched. Both share the API client, backend router and pure point/fingerprint
   helpers. Creating a route therefore never erases the Planner's current selection.
   Alternative: migrate the Planner onto the same draft hook — this rewrites an
   existing screen, which the brief excludes.
2. **No "Priprava" for Create plans in F3** (recommended). The current preparation
   endpoint recalculates start→end only and would ignore via points. Instead the
   Create screen shows "Priprava za poti z vmesnimi točkami bo na voljo v naslednji
   fazi." Alternative: add `via` to the preparation request (touches the AI/Mistral
   boundary, closer to F5).
3. **Date:** Create uses today's local date for the routing request (needed by the
   existing contract); there is no date picker in F3. A reopened saved plan keeps its
   stored date for recalculation. Date selection belongs to F5.
4. **Shared plans store:** `useRecords(uid, 'plans')` is lifted into one app-level
   provider used by Moje poti and Create. Two independent instances would each hold
   their own in-memory state and could overwrite each other's AsyncStorage outbox.
   This is a small refactor of how Moje poti obtains its store; its UI and behaviour
   are unchanged.
5. **3D markers (user decision):** 3D shows dedicated numbered via-point markers in
   addition to the start/finish pins, positioned at the user's ordered points. They
   are passed from the draft; the 3D screen never infers them from the geometry.

## 5. Acceptance criteria

Automated (mocked ORS/fetch, no network):

- AC1 API: `via` absent → ORS receives exactly `[start, end]` (regression).
  A→B→C sends `[A, B, C]`; reordered A→C→B sends `[A, C, B]`; legs map to the
  correct ORS segments and `way_points`.
- AC2 API: >8 via, identical consecutive points, invalid coordinates → 400
  `INVALID_REQUEST`; inconsistent ORS segments → 503 `ROUTING_UNAVAILABLE`.
- AC3 Shared: old F2 two-point saved plans still parse; multi-point plans parse;
  waypoints ≠ `[start, ...via, end]` is rejected; >10 points rejected.
- AC4 Draft domain: add/move/remove/clear/revert produce the correct order and roles;
  fingerprint changes on any coordinate/order change and returns to the original
  after revert; stale detection is correct.
- AC5 Session: navigation to 3D and back performs zero additional requests; editing
  then reverting performs zero requests; a superseded response is ignored; cancel
  and failure keep the previous result; double tap starts one request.
- AC6 Save: first save → revision 1; edit + save → same ID revision 2; copy → new ID
  revision 1; Save is disabled while the result is stale or missing.
- AC7 Moje poti: a `create` plan opens the Create screen with its points and result
  and makes no routing call; a legacy plan still opens the Planner.
- AC8b 3D: the Create preview renders one numbered marker per via point; the Planner
  and catalogue previews render none.
- AC8 UI states: empty, loading, cancel, each error message, stale banner — all in
  Slovenian; reorder buttons have accessibility labels and are disabled at list ends.
- `npm run verify`, `npm run test:rules`, `cd apps/mobile && npx expo install --check`
  pass.

Manual, on the iPhone (EAS development build, per `docs/testing/DEVICE_RUN.md`):

- M1 Home → Ustvari svojo pot → tap A, B, C → Izračunaj → route passes through B.
- M2 Ogled v 3D → statistics equal the Create summary, numbered via markers visible → Back → points, result and
  map position unchanged, no loading indicator.
- M3 Move C above B → result marked stale → Razveljavi → result current again with
  no loading indicator → move again → Izračunaj → new route.
- M4 Shrani → kill app → reopen → Moje poti → open → same points and statistics,
  no calculation → edit → Shrani → revision increases.
- M5 Airplane mode → Izračunaj → offline message, previous result kept.

## 6. Planned files

- `packages/shared/src/contracts.ts`, `saved-plan.ts` (+ tests)
- `apps/api/src/routing/ors.ts`, `app.ts` (+ tests)
- `apps/mobile/src/route-draft.ts` (pure domain), `use-route-draft.ts` (hook)
- `apps/mobile/src/screens/CreateRouteScreen.tsx` (new)
- `apps/mobile/src/saved/PlansStoreProvider.tsx` (lifted store), small wiring in
  `SavedPlansScreen.tsx`, `App.tsx`, `navigation.ts`, `WalkieNavigator.tsx`,
  `HomeScreen.tsx` (entry button), `api.ts` (`via`, abort signal), `strings.ts`
- Tests in `apps/mobile/test/` and `apps/api/test/`
- `docs/API_CONTRACT.md`, this file (verification record)

No new dependencies. No native changes → no new EAS development build expected.

## 7. Implementation notes

- `docs/API_CONTRACT.md` documents `via` and `route.legs`.
- Saved-plan schema change is additive: F2 records parse unchanged; a client from
  before F3 shows a Create plan in Moje poti as "Nepodprta različica načrta".
- The Create draft is keyed to the signed-in account (remounted on account switch).
- Moje poti and Create share one `PlansStoreProvider`; the Moje poti UI is unchanged
  apart from a "Ustvari svojo pot" entry and a "N točk" label on Create plans.
- Home gets one "Ustvari svojo pot" button; the bottom bar highlights Domov on Create.

## 8. Checkpoint — 2026-11-24 (Linux, automated; iPhone acceptance pending)

| Command | Result |
|---|---|
| `npm run verify` | pass — grpc check, typecheck (all workspaces), dev scripts 36/36, API 210/210, mobile unit 80/80, mobile UI 171/171, shared 50/50, API build |
| `npm run test:rules` | pass (1/1; logged `PERMISSION_DENIED` lines are expected denials) |
| `cd apps/mobile && npx expo install --check` | "Dependencies are up to date" |
| `EXPO_PUBLIC_API_URL=http://localhost:3000 npm run mobile:check` | FAIL in this worktree: `apps/mobile/.env` sign-in variables missing, no backend running (no `apps/api/.env`). Must be rerun with the tunnel URL on the device-run machine. |

New tests: `apps/api/test/f3-via-routing.test.ts`, `packages/shared/test/f3-contracts.test.ts`,
F3 cases in `packages/shared/test/saved-plan.test.ts`, `apps/mobile/test/route-draft.test.ts`,
`apps/mobile/test/CreateRoute.ui.test.tsx`, F3 case in `apps/mobile/test/navigation.test.ts`.
Harness change: `SavedPlans.ui.test.tsx` now provides the store via `PlansStoreProvider`
(same UID, assertions unchanged).

No new dependencies and no native configuration changes → the existing EAS
development build is sufficient.

## Device checkpoint — 2026-11-24 (iPhone, EAS development build)

- Session started with the new one-command launcher `npm run device` (see
  `docs/testing/DEVICE_RUN.md`): `.env` files copied from the main checkout,
  `EXPO_PUBLIC_API_URL=<tunnel> npm run mobile:check` → "Mobile preflight passed",
  QR pointed at the HTTPS Metro tunnel, Metro reported `packager-status:running`.
- The user tested on the iPhone and reported that it works ("Super dela") and
  asked for the merge. Individual results for M1–M5 were not itemized; a regression
  seen later in any of M1–M5 should be treated as an F3 bug.
- Launcher fixes found during this run (in PR #11): Expo dev-client sessions now
  receive public `EXPO_PUBLIC_*` sign-in values despite `EXPO_NO_DOTENV`, and the
  tunnel-mode QR waits for the HTTPS Metro tunnel instead of a LAN URL.
- `npm run verify` after the launcher change: dev scripts 41/41, API 210/210,
  mobile unit 80/80, mobile UI 171/171, shared 50/50, typecheck and build pass.
