# Walkie — Handoff for the next agent

Last updated: 2026-12-06 — F4 implemented on `feat/f4-poi-stops` (draft PR, awaiting iPhone review); F2 editing fix in PR #12.

## Current state

- **F1** (mandatory Firebase sign-in, Google Sign-In, email/password, Profile) — merged (PR #7).
- **F2** (Saved plans "Moje poti" + favorites sync, Firestore `europe-west3`) — merged (PR #9).
- **Dev preflight** (`npm run mobile:check`) — merged (PR #10).
- **F3** ("Ustvari svojo pot" / Planner 2.0) — merged (PR #11). Spec, decisions and
  verification: `docs/product/F3_PLANNER.md`. User reported it working on the iPhone.
  - `POST /api/hikes/plan` accepts optional `via` (≤8) and returns validated
    `route.legs` (see `docs/API_CONTRACT.md`).
  - Pure domain `apps/mobile/src/route-draft.ts`, session `use-route-draft.ts`,
    screen `screens/CreateRouteScreen.tsx`, shared `saved/PlansStoreProvider.tsx`.
  - `SavedPlan` is additive: 2..10 `orderedWaypoints`, `editor: 'create'`.
  - Preparation (AI/weather/gear) still accepts only two-point hikes; that is F5.
- **One-command device run:** `npm run device` from the repository root of any
  worktree (copies missing `.env` from the main checkout, preflight, API + tunnels +
  Metro, prints the QR and writes `.expo/walkie-dev-client-qr.png`).

## Product decisions that override older documents

- Sign-in is **mandatory**; there is no guest mode. Ignore guest-mode mentions in
  `WALKIE_PRODUCT_BLUEPRINT_V3.md` and `WALKIE_ROUTE_BUILDER_ROADMAP.md`.
- F3 kept `/api/hikes/plan` (v1, extended with `via`) instead of the roadmap's
  proposed `/api/v2/routes/calculate` and server snapshot registry. Do not introduce
  v2 endpoints or a snapshot registry without asking the user.

## Open items

1. **F2 editing bug:** fixed on `fix/f2-editing-state` (PR #12). Not merged because CI's
   `expo install --check` fails on `main` too, after new Expo SDK 58 patch releases.
   Whether to upgrade Expo is your decision (it may need a new EAS dev build).
1b. **F4:** see `docs/product/F4_POI_STOPS.md` §11–12. Pending: iPhone review, one
   complete live Overpass run, and a choice of Overpass instance (`OVERPASS_URL`).
2. F2 device checklist (save → kill app → reopen; favorites migration; account
   switch; second device) has not been itemized on device.
3. Known F3 limitations: date is always today (date picker is F5); reorder via
   up/down buttons only; clients older than F3 show Create plans as unsupported.

## Next milestone: F4 — Koče, POI in postanki

Read first: `AGENTS.md`, core `docs/`, blueprint V3 §3 C1, §4A (`RouteStop`,
`RoutePOI`, rules 1–4) and §7 (F4 row), roadmap §4 "Geometry-based discovery" and
"Add a candidate without claiming accessibility", roadmap §8 F4, and
`docs/product/F3_PLANNER.md`. Inspect `apps/api/src/enrichment.ts` (`createPois`,
current Overpass query, 500-vertex skip) before designing.

Expected scope (to be confirmed in a spec):
- On-demand discovery of real candidates along the current calculated geometry
  (huts, wilderness huts, shelters, viewpoints, water; benches optional), with
  source, location kind and corridor distance; complete / partial / unavailable /
  empty are distinct states.
- Candidates stay separate from selected stops. "Dodaj kot postanek" inserts the
  point into the F3 ordered points, recalculates through the same router and shows
  the distance/time/ascent delta with accept/undo; a failed detour keeps the old plan.
- Planned break duration per stop stored in the saved plan (`plannedStops`, schema
  migration from the F3 shape); no ETA/schedule yet (F5).
- Never present proximity as verified access, open status or potable water.

Out of scope for F4: departure time/ETA/weather/gear/AI (F5), GPX (F6), GPS (F7),
paid Mistral calls, authenticated backend endpoints, redesign of existing screens.

Process: branch `feat/f4-poi-stops` from `origin/main`, `npm install --include=dev`,
write `docs/product/F4_POI_STOPS.md` with acceptance criteria and get user approval
before coding, mock Overpass/ORS in tests, run `npm run verify`,
`npm run test:rules`, `cd apps/mobile && npx expo install --check`, then
`npm run device` and report the `mobile:check` result before asking for the iPhone
test. Open a draft PR; merge only after the user's iPhone review. No
Co-Authored-By lines in commits.
