# M2C — Details polish and navigation QA

Scope: [approved M2C plan](../design/ROUTE_DETAILS_M2C_PLAN.md). Implemented on
feat/navigation-route-details, preserving the uncommitted M2A/B baseline. HEAD is
still 803d292. No commit, push, environment edit or paid provider request.
Automated verification passed; physical-iPhone visual acceptance remains pending.
The user rejected M2B's appearance; this record does not imply visual approval.

## Subsequent visual approval and finalization

The user subsequently confirmed physical-iPhone visual approval of the current
Route Details presentation and authorized finalizing M2A/B/C, committing and pushing
the feature branch. Preserve its appearance. See [final verification](MILESTONE_2_FINALIZATION.md)
and [development handoff](../design/MILESTONE_2_HANDOFF.md). The pending status and
no-publication notes above/below describe this original checkpoint; this update
supersedes them for finalization. No unconfirmed interaction/accessibility case is
promoted to passed by visual approval.

## Investigation, reproduction and fix

The user's reported 10.4 km / 2 h 4 min / 1162 m and 58.6 km / 11 h 43 min / 3384 m
are observations, not original API request/response evidence available here. No
original endpoints, response geometry or native camera trace accompanied them.
We cannot establish that they were the same planning selection or identify why a
reported route extended into Austria. No live ORS/Mistral call was made to recreate
it, and no provider values/formulas were changed to match a published itinerary.

A deterministic regression reproduced an application-level lifecycle defect:
onMapReady plus a result called fitToCoordinates before a positive native layout.
The previous effect consumed needsFit immediately, so a premature native fit could
leave the initial broad Slovenia viewport without a later layout-triggered retry.
This proves the missing guard/early dispatch, not the native failure in the user's
screenshots. The new test failed before the fix and passed afterward.

Planner now gates fit dispatch on active screen, native readiness, positive visible
layout and an available map ref. Hidden layouts are reset; pending results wait for
return layout before fitting. Explicit Fit requests before readiness remain queued.
Ordinary return to an already fitted plan does not refit, preserving the retained
map's user camera rather than resetting it. Native camera pixels/gestures still
require device verification; the tests assert dispatch timing and retained identity.

No stale-result/new-endpoint mismatch was reproduced. Existing input invalidation,
request-version and duplicate protections pass. Added deterministic short/long
synthetic responses preserve both reported numerical combinations without claiming
real route identity: Cancel leaves existing data; Replace clears the old line/result
before new endpoints are calculated; fit receives the full new geometry, including
a synthetic northern vertex. It is never clipped to Slovenia to hide provider data.

Route ID/revision association remains explicit and unchanged. Manual unsupported
handoff now states that the existing plan is between previous points and is not a
route to the newly browsed destination. Existing confirmation/date/preparation
behavior, stale results and cross-screen requests remain covered by the full suite.

## Visual improvements

- Shorter proportional photographic hero, closer title/region spacing and shared
  safe horizontal insets for header/controls/copy. Existing licensed photo/gradient.
- Compact statistics with difficulty in the same row at ordinary phone width;
  smaller icons/gaps/padding, softer shadow, wrapping for narrow/large-text layouts.
  No missing statistics invented or summit elevation substituted for ascent.
- Visible short description; itinerary/summit/classification detail inside O poti
  in zahtevnosti. One visible trail-condition reminder remains.
- One compact expandable map/waypoint availability row, with separate typed data
  slots ready for future sourced content. No fake map or inert feature button.
- Associated calculated forecasts use start/middle/end spatial assignment from the
  existing shared mobile helper. Three compact cards, missing samples explicitly
  missing; date/daily-max/arrival-time limitation visible. Coordinates and extended
  explanations expand under Podrobnosti napovedi. No current-weather icons/claims.
- Compact AI preview separate from forecast; no duplicate weather. Valid association
  gets the primary Odpri AI pripravo action; otherwise explicit Planner prerequisite.
  No automatic generation or changes to PreparationPanel/checklist/request/cooldown.
- Extended provenance/verification/endpoint-source links collapse into Viri in podatki.
  Full photo title, creator, license, crop notice and clickable original-photo/license
  links stay visible outside the disclosure, preserving the existing attribution.
- Tighter section rhythm and fewer oversized cards. Home/bottom bar/global theme
  remain unchanged. Actual pixel fidelity and native scrolling await screenshots.

## Exact incremental changed files

Relative to the M2B working tree at the start of this task:

- apps/mobile/src/screens/PlannerScreen.tsx
- apps/mobile/src/screens/RouteDetailsScreen.tsx
- apps/mobile/src/components/CalculatedRouteContext.tsx
- apps/mobile/src/components/PublishedRouteAvailability.tsx
- apps/mobile/test/App.ui.test.tsx
- apps/mobile/test/RouteDetailsScreen.ui.test.tsx
- docs/DEVELOPMENT_PLAN.md
- docs/design/README.md
- docs/design/ROUTE_DETAILS_M2C_PLAN.md (new)
- docs/testing/ROUTE_DETAILS_M2C.md (new, this record)

No dependency, API, navigation architecture, Home, photo-byte or environment changes.
Earlier uncommitted M2A/B changes are preserved and remain in git status separately.

## Verification and test corrections

Environment: Linux, Node v24.22.2. Tests mock providers and native boundaries.

- npm run verify: passed; 30 dev-tool + 187 backend + 66 mobile unit + 136 mobile UI
  (four suites) + 41 shared = **460 passed**, zero failed/skipped; strict workspace
  types and backend build passed.
- npm run typecheck: separately passed across all three workspaces.
- From apps/mobile, npx expo install --check: passed, dependencies up to date.
- From apps/mobile, CI=1 npx expo export --platform android --platform ios
  --output-dir /tmp/walkie-m2c-final-export: passed for both platforms.
- git diff --check: passed.
- git diff --exit-code HEAD -- apps/api/.env.example: passed; protected template
  unchanged relative to the parent and original baseline.

Focused before/after test: npm run test:ui -w @walkie/mobile --
--testNamePattern='M2C C1' failed on the old premature dispatch and passed after the
fix. Filtered-out tests in that diagnostic run were not disabled; the final full
gate ran all cases without skips.

Test harness changes explicitly model positive native map layout in existing
mountReady/readiness/return helpers. Old result, geometry, coordinates and fit-count
assertions remain. Moving secondary Details content into approved disclosures means
existing assertions now expand them first; source/value/license assertions remain.
No snapshots weakened, tests deleted or provider expected values changed.

New cases cover zero/positive layout, hidden completion/return fitting, no refit on
ordinary tab return, short/long results across replacement, normal compact strip,
collapsed technical text with visible legal credits, missing middle forecast, complete
three spatial samples and no repeated weather in the AI preview. Existing 002/003/007,
M2A and M2B request/association/favorite/Back/preparation regressions all pass.

## Remaining differences and pending review

The mockup is aspirational. There is still no published GPX map, waypoint timeline,
elevation profile, offline download, review/rating, avatar, GPS/3D screen or four-tab
bar. Missing data is compact, not fabricated. Real published figures/photographs
remain different from the mockup examples. Two tabs and the real Planner action
are deliberate scope adaptations. No Firebase/gRPC or provider calculation changes.

Pending physical-device cases (not established by exports or native doubles):

1. iPhone screenshots: Home unchanged, Storžič Details hero/strip/action and full
   collapsed page, sparse Ojstrica, associated complete/missing weather. Record
   device/iOS/Expo version, logical width and font size; hide Expo Tools through
   Expo's menu for clean screenshots. Check image crop/gradient/metric row/scroll length.
2. Small iPhone and large text: strip wrapping, scalable labels, source links,
   disclosure controls, safe insets, fixed bottom bar and reachable footer.
3. VoiceOver: logical reading order, heart selected/busy/error state, expandable
   state, hidden-screen focus/touches and photo/license accessibility.
4. Native map: readiness/layout ordering, pending result while Details is open,
   return/full-route fit, pan/zoom then tab return without camera reset. Record
   original start/end/date, generated response geometry and platform for any remaining
   long/Austria route issue; matching rounded statistics do not establish identity.
5. Cancel versus Replace and manual handoff: retained plan clear to the user,
   date unchanged, old line disappears on actual input change, no stale response.
6. Preparation/favorites: retained preferences/checklist/disclosures/cooldown and
   pending request; no automatic generation. Use mocked/previously approved test
   context; no paid Mistral call for visual review. Verify favorite persistence on restart.
7. Android hardware Back/TalkBack and native map behavior require separate smoke tests.

Stop for another iPhone screenshot review. Visual acceptance remains the user's
next decision, not a claim inferred from the automated gate.
