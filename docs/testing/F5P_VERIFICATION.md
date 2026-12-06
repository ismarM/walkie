# F5P — Personalized Onboarding & Hiker Profile: verification record

Date: 2026-12-06 · Branch `feat/f5p-onboarding` (from `main` @ `b6fcb97`) · Specification
[F5P_ONBOARDING.md](../product/F5P_ONBOARDING.md) (rev. 2) · Status: **implemented and merged (PR #18, `main` @ `c381dfd`, 2026-12-06)** after the user's iPhone review. Environment: Linux, Node 24.22.2.

## Automated checks (all executed for this record)

| Command | Result |
|---|---|
| `npm run verify` (gRPC codegen check, typecheck all workspaces, dev-script tests, all workspace tests, API build) | **exit 0**. Dev scripts 43/43, API 168/168, mobile unit 102/102, mobile UI 21 suites / 212 tests, shared 65/65 |
| `npm run test:rules` (Firestore emulator, demo project, never production) | **2/2 pass** (existing plans/favorites test + new F5P profile test) |
| `npx expo install --check` (apps/mobile) | Dependencies are up to date (no dependency added) |

New tests:
- `packages/shared/test/f5p-profile.test.ts` (14): strict schema, tolerant read, status never regresses, D4
  seeds, plan pace independent of the profile, length bands, ranking (empty profile = editorial order, reasons,
  beginner demotion, unknown difficulty never "easy", abroad), region matching, search-focus rule.
- `test/firestore.test.mjs` F5P case: owner CRUD; other user / unauthenticated denied; wrong doc id; 15 invalid
  writes (extra/missing keys, enums, > 3 or unknown areas, types, foreign fields such as e-mail) denied.
- `apps/mobile/test/Onboarding.ui.test.tsx` (16): existing record → app; no record → welcome; skip; full flow
  with back, abroad answer, area cap and Done; skip midway; read error and hanging read never block (4 s
  limit) and a late "missing" does not pop onboarding; failed save → pending → retry; cache-first and newer
  remote; per-account isolation; invalid remote doc; Home personal featured route and reasons; region and
  no-match fallbacks; quiet Home entry; Profile single-question edit and reset; new-plan pace/experience seed;
  saved plans keep their pace; untouched vs touched sessions.

All external services are mocked in automated tests (Firestore boundary `profile/cloud.ts`, AsyncStorage).
One assertion in a new test was corrected while writing it (expected save calls 3 → 2: one failed attempt
plus one retry, as specified); no existing test was changed. A first full run failed 3 gRPC catalogue tests
because route tags had been added to `HomeRoute`; the tags were moved to `ROUTE_PROFILE_TAGS` so the published
record and wire form are unchanged — the gRPC tests were not modified.

## Not verified here

- Production Firestore rules: **deployed 2026-12-06 at the user's approval** —
  `npx firebase deploy --only firestore:rules --project walkie-9094e --non-interactive` compiled and released
  `firestore.rules` from `feat/f5p-onboarding` (plans/favorites rules unchanged, profile block added). The live
  rules were not exercised by automated tests (emulator only); the iPhone review covers them.
- Physical iPhone: visual design, VoiceOver, Dynamic Type, real Firestore sync across devices, offline launch.
- No new native module: the existing F5S development build should suffice (not yet confirmed on device).

## Merge record (2026-12-06)

- User iPhone review: F5P "looks and works great"; design approved; merge approved. The checklist below was reviewed
  as a whole, not recorded case by case, so its rows stay `pending` as individual evidence.
- Firestore rules diff vs `main`: +25 lines, 0 deletions (profile block only); the plans/favorites block is
  unchanged and still denies the profile path. `npm run test:rules` 2/2 re-run before merge.
- `firebase deploy --only firestore:rules --project walkie-9094e` re-run before merge (user-approved): compiled,
  CLI reported the live rules already identical, release succeeded.
- CI on head `05a3c83`: both `automated` checks passed; merged as `c381dfd` (regular merge commit). The repository has no
  branch protection to configure required checks.

## iPhone checklist (to record results)

| # | Case | Result |
|---|---|---|
| 1 | Existing account first launch after update → welcome once; skip → Home; relaunch → no onboarding | pending |
| 2 | Full flow; Done shows suggestions; Home featured route + reason; "V tvoji regiji" | pending |
| 3 | Region Pomurska → general-recommendation notes | pending |
| 4 | "Živim zunaj Slovenije" → Profile shows "Zunaj Slovenije", no region section change | pending |
| 5 | Profile: edit tempo → new Planner/Create plan starts with it; reopened saved plan keeps its own pace | pending |
| 6 | Search in a fresh Planner/Create (map untouched) favours the home region; after panning it follows the map | pending |
| 7 | Airplane mode launch with a saved profile → app opens; edit → "Shranjeno na tej napravi…" → syncs online | pending |
| 8 | Sign out / other account → separate profile and onboarding | pending |
| 9 | VoiceOver + largest text on onboarding and Profile | pending |
