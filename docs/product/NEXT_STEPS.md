# Walkie — Handoff for the next agent

Last updated: 2026-11-24, F3 implemented on `feat/f3-planner` (draft PR, awaiting iPhone review).

## Current state

- **F1** (mandatory Firebase sign-in, Google Sign-In, email/password, Profile) — merged (PR #7).
- **F2** (Saved plans "Moje poti" + favorites sync) — merged (PR #9) at the
  user's explicit request. Automated checks passed (`npm run verify`, rules
  emulator tests, `npx expo install --check`, Android/iOS export). See
  `docs/product/F2_SAVED_PLANS.md` for design, verification and Firebase setup.
- Firestore: `(default)` database, `europe-west3` (Frankfurt), Standard edition,
  owner-only rules published and pinned in `firebase.json`.

## Product decision that overrides the blueprint

Sign-in is **mandatory**; there is no guest mode. Ignore guest-mode mentions in
`WALKIE_PRODUCT_BLUEPRINT_V3.md` (F1 and F3 sections).

## Open items carried over from F2

1. Physical iPhone acceptance of F2 was **not** recorded before merge. Before or
   at the start of F3, run the F2 checklist on device (save → kill app → reopen;
   open/edit/delete; favorites migration prompt and account switching; restore on
   a second device). Fix regressions on a separate branch.
2. Known F2 limitations: the existing two-point planner is reused; departure time
   and breaks are stored but not editable in UI; concurrent-edit conflicts are
   kept locally (plans can be saved as a copy).

## Next milestone: F3 — "Ustvari svojo pot" / Planner 2.0

Read first: `AGENTS.md`, `docs/` core docs, blueprint section 3C and section 7
(F3 row), `docs/product/WALKIE_ROUTE_BUILDER_ROADMAP.md`, `docs/ROUTE_PLANNING.md`.

Scope (from blueprint):
- Standalone "create route" screen: start/end point, intermediate waypoints,
  reordering, shared routing engine with the existing planner.
- Correct state continuity: create → compute → view in 3D → back → edit → save
  without unnecessary recomputation.
- 2D/3D preview; saving goes through the F2 saved-plan model (bump plan version,
  keep geometry source and ordered waypoints).

Out of scope for F3: POI/huts (F4), schedule/ETA/weather/gear (F5), GPS
navigation (F7), paid Mistral calls, backend auth endpoints.

Process: new branch `feat/f3-planner` from `origin/main`, write a short F3 spec
with acceptance criteria and get user approval first, add tests, run
`npm run verify` and `npx expo install --check`, open a draft PR, and wait for
the user's iPhone review. Use the development build (not Expo Go) as described in
`docs/testing/DEVICE_RUN.md`, and run `npm run mobile:check` before asking the
user to test on the iPhone. Tell the user if a new native
dependency requires a new EAS development build.

## F3 status (2026-11-24)

Implemented on `feat/f3-planner` per `docs/product/F3_PLANNER.md` (approved spec).
Automated checks pass; iPhone checks M1–M5 and the F2 device checklist are still open.
Do not merge before the user's iPhone review.
