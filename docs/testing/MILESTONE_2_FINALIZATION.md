# UI Milestone 2 — final verification and delivery

The user reviewed M2C on a physical iPhone and explicitly approved the current
Route Details visual presentation. Home's previously approved appearance is also
preserved. The user authorized finalizing M2A/B/C, scoped commits and pushing only
feat/navigation-route-details to origin. No merge to main is authorized/performed.
This UI milestone is distinct from historical route-planning specification 002.

Status: implementation complete; final automated verification passed; physical
visual approval confirmed. Unreported device interactions/accessibility remain
pending. Do not label the whole product or all manual acceptance cases Verified.
Earlier phase reports retain their historical stop/no-publication instructions;
this finalization approval supersedes those restrictions for these commits/push.

## Complete diff review and scope

Reviewed tracked modifications plus all new application/test/documentation files
against parent 803d292 on feat/home-screen-redesign. Included typed React Navigation
StackRouter/retained host, shared favorites, shell planning session, published
Details and explicit confirmed Planner handoff, associated calculated forecast/AI
context, compact approved UI, positive-layout fit guard and regression coverage.

No application file was edited during finalization: hashes captured at the start
match the approved working tree before staging. Home style/assets, Details design,
backend/shared API contracts, Mistral behavior and provider formulas are preserved.
Only @react-navigation/native/@react-navigation/routers and their locked JS
transitives were added by M2A; no extra native configuration or finalization dependency.

Staged file review excludes temporary logs/scripts, .env files, credentials,
node_modules, dist/build/native exports and unrelated university assignments.
All generated verification output lives outside the repository or remains ignored.
apps/api/.env.example matches 803d292 byte-for-byte. No Firebase, gRPC, GPS,
new database/authentication or additional redesign is included. No paid calls.

## Final commands and actual results

Executed in this finalization turn on Linux / Node v24.22.2:

- npm run verify — passed. 30 dev-tool + 187 backend + 66 mobile unit + 136 mobile
  UI (four suites) + 41 shared = **460 tests passed**, zero failures/skips. Strict
  workspace typechecks and backend build passed in this gate.
- npm run typecheck — separately passed for API, mobile and shared.
- From apps/mobile: npx expo install --check — passed, dependencies up to date.
- From apps/mobile: CI=1 npx expo export --platform android --platform ios
  --output-dir /tmp/walkie-m2-release-export — passed, both platform bundles and
  existing licensed photo/shade/topographic assets included.
- git diff --check and git diff --cached --check — passed.
- git diff --exit-code 803d292 -- apps/api/.env.example and byte comparison — passed.
- Scope/credential-pattern/staged-artifact check — passed for the staged implementation
  files. This is a scoped review, not a claim of arbitrary repository secret absence.

External API/provider behavior is mocked/injected in automated tests. Exports and
map native-boundary tests do not prove native map pixels, gestures or accessibility.
No live ORS/weather/POI/Mistral call was made for finalization. No remote CI outcome
is inferred from local verification; feature-push outcome is confirmed separately
in the delivery response after comparing the remote branch SHA.

## Acceptance boundaries and unresolved issues

- Confirmed: user approval of current Route Details visual presentation after a
  physical-iPhone review. Preserve Home and Details. Device/OS/Expo versions and
  exhaustive interactions were not separately confirmed in the final instruction.
- Pending: native map layout/fit/viewport/gesture checks, full Cancel/Replace/Back
  interaction matrix, force-close favorites persistence, large text, VoiceOver,
  TalkBack and Android smoke acceptance, unless individually recorded elsewhere.
  Existing synthetic/automated checks remain evidence only of their tested scope.
- Published identity: catalogue facts/grades apply to a sourced named approach.
  Two endpoint presets cannot enforce that itinerary, even when distance/ascent
  happen to match. A generated ORS connection is never promoted to a published trace.
- Hiking duration: ORS time is passed through as a labelled provider estimate and
  may be optimistic for mountain terrain. Published times are separate estimates.
  No calibrated hiking-time model is approved; preparation time comparisons inherit
  provider limitations. Elevation accuracy also needs matched-geometry evidence;
  summit altitude/endpoint delta must not replace cumulative ascent.
- GPX/waypoints: no verified published full geometry or ordered waypoint dataset
  exists in the current catalogue. Source/licensing, canonical identity and runtime
  validation need an approved contract before map/timeline/offline/GPS features.
- Austria observation: 10.4 km / 2 h 4 min / 1162 m versus 58.6 km / 11 h 43 min /
  3384 m were user-reported rounded figures, without original requested endpoints,
  response geometry or native camera trace. Different valid selections remain a
  possibility; no same-selection stale-result defect was reproduced. The proven
  premature fit-dispatch guard defect was fixed, but is not proven to explain the
  Austria geometry. Collect request/input/revision/geometry evidence without secrets
  for further investigation; do not clamp geometry or alter ORS statistics.

## Commit manifest

Implementation commit: `28477226e3c5f95511a48db767d7460c93259951`

Title: feat(mobile): complete navigation and published route details

Files (23):

- `apps/mobile/App.tsx`
- `apps/mobile/package.json`
- `apps/mobile/src/FavoritesProvider.tsx`
- `apps/mobile/src/WalkieNavigator.tsx`
- `apps/mobile/src/components/CalculatedRouteContext.tsx`
- `apps/mobile/src/components/HomeNavigation.tsx`
- `apps/mobile/src/components/HomeRouteCard.tsx`
- `apps/mobile/src/components/PublishedRouteAvailability.tsx`
- `apps/mobile/src/components/ScreenHost.tsx`
- `apps/mobile/src/navigation.ts`
- `apps/mobile/src/route-details.ts`
- `apps/mobile/src/route-photos.ts`
- `apps/mobile/src/screens/HomeScreen.tsx`
- `apps/mobile/src/screens/PlannerScreen.tsx`
- `apps/mobile/src/screens/RouteDetailsScreen.tsx`
- `apps/mobile/src/use-planning-session.ts`
- `apps/mobile/test/App.ui.test.tsx`
- `apps/mobile/test/FavoritesProvider.ui.test.tsx`
- `apps/mobile/test/HomeScreen.ui.test.tsx`
- `apps/mobile/test/RouteDetailsScreen.ui.test.tsx`
- `apps/mobile/test/navigation.test.ts`
- `apps/mobile/test/route-details.test.ts`
- `package-lock.json`

Documentation is committed immediately afterward as a separate scoped commit:
`docs: finalize milestone 2 verification and development handoff`.
Its exact hash is reported in the delivery response (a commit cannot contain its
own hash). Files (12):

- `docs/ARCHITECTURE.md`
- `docs/DEVELOPMENT_PLAN.md`
- `docs/design/MILESTONE_2_HANDOFF.md`
- `docs/design/NAVIGATION_ROUTE_DETAILS_HANDOFF.md`
- `docs/design/NAVIGATION_ROUTE_DETAILS_PLAN.md`
- `docs/design/README.md`
- `docs/design/ROUTE_DETAILS_M2B_PLAN.md`
- `docs/design/ROUTE_DETAILS_M2C_PLAN.md`
- `docs/testing/MILESTONE_2_FINALIZATION.md`
- `docs/testing/NAVIGATION_ROUTE_DETAILS.md`
- `docs/testing/ROUTE_DETAILS_M2B.md`
- `docs/testing/ROUTE_DETAILS_M2C.md`

## Next milestone

Read [the concise handoff](../design/MILESTONE_2_HANDOFF.md). It records ownership,
request/map invariants, outstanding device/data evidence and specification-first
next-work options. It implements no future milestone. Keep the feature branch as
the current baseline; main remains older until a separately authorized merge.
