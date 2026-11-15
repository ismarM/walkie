# Next-phase handoff: navigation architecture and Route Details

Prepared 2026-11-15. Planning only; no next-phase implementation is authorized by
Home finalization. The user approved Home's appearance on a physical iPhone.
Keep that design and the current Domov / Načrtuj pot tabs until an architecture
milestone explicitly approves a navigation change. Do not merge this feature into
main without approval.

## M2A follow-up

The [M2A plan](NAVIGATION_ROUTE_DETAILS_PLAN.md) records the subsequently approved
React Navigation assessment and ownership changes. The extraction/sequence proposal
below is historical: published Route Details must remain separate from generated
Planner results. M2A does not implement Details UI. See its checkpoint record for
actual checks and remaining device evidence.

## Current ownership and invariants (handoff baseline)

- `App.tsx` owns local Home/planner/preparation selection, inputs, original plan,
  plan revision, request versions and map readiness/fitting. The planner mounts
  lazily, then stays mounted; preparation stays mounted for a valid plan revision.
- `HomeScreen` owns catalogue search/filter state. Catalogue facts and endpoint
  presets are in `home-routes.ts`; photographs and licensing are bundled locally.
  Favorites store stable IDs in the app document directory via Expo FileSystem.
- `HikingResults` renders the existing factual results inside the planner. A
  separate Route Details screen and a navigation framework do not yet exist.
- Preparation owns preferences, request/abort/cooldown state and local equipment
  selections/disclosures. Its refreshed context must stay distinct from the
  original plan. Navigation alone must not reset state, invalidate requests or
  trigger generation. Actual input/preference changes retain existing invalidation.

## Proposed sequence for the next approved milestone

1. Read the project/specification documents, Home verification and route-data audit.
   Write a scoped architecture specification before changing routing or dependencies.
2. Decide screen boundaries, route parameters, Back behavior and state lifetime
   before choosing a navigation library. Keep plan/session state above screen
   lifecycles; do not serialize full responses into navigation parameters.
3. Define Home → planner → Route Details → preparation and return behavior,
   retaining the two-tab shell until its replacement is explicitly approved.
   Specify Android Back, hidden-screen accessibility, map readiness/viewport,
   scroll/disclosure retention and request completion on inactive screens.
4. Extract the existing factual results into Route Details with current validated
   data, source labels, partial enrichment, loading/error/retry and fit behavior.
   Preserve Home's approved pixels; do not add unsupported profile/GPS/export UI.
5. Extend existing regression cases for cross-screen state, stale completions,
   real input edits and zero automatic/duplicate AI requests. Run the required
   gates and record native iPhone/Android and accessibility results separately.

## Deferred Planner/Navigation data-quality work

The full evidence is in [HOME_ROUTE_DATA_REVIEW.md](../testing/HOME_ROUTE_DATA_REVIEW.md).

- **Route identity:** two endpoint anchors do not enforce a published approach.
  Collect comparable authoritative traces and actual provider geometry/metadata;
  decide canonical route IDs, waypoint/trace support and validation in an approved
  contract revision. Never imply the shorter Storžič connection follows Škarjev rob.
- **Duration:** ORS time is passed through, with a visible caveat. Validate any
  proposed terrain-aware hiking-time model against authoritative examples before
  changing formulas. Separate provider duration, published estimates and any later
  model; do not hardcode catalogue times into generated routes. Preparation time
  comparisons still inherit ORS limitations and require evaluation too.
- **Elevation:** provider cumulative ascent is mapped correctly, but terrain
  accuracy remains unverified. Compare identical geometries and provider elevation
  datasets/smoothing; do not replace ascent with summit altitude or endpoint delta.
- **Difficulty:** published grades apply only to those approaches. A generated
  connection has no verified grade. Current trail conditions are a separate concern.
- **Navigation:** foreground GPS and its subscription/permission lifecycle require
  their own approved specification; do not add background tracking or turn guidance.

## Remaining device evidence

Visual Home approval does not establish every manual case: cold-start imagery,
force-close favorites persistence, small-screen/large-text layout, VoiceOver,
native scrolling/viewport retention, Android Back and external failure flows
still need explicit recorded outcomes where not already supplied. Expo's blue
gear is its native Tools overlay; hide it through Expo's own menu for clean
captures rather than changing application code or development tools.

Keep API credentials/backend integration, shared contracts, Phase 2B behavior and
the protected environment template intact. No paid Mistral calls, Firebase, gRPC,
new database/authentication, deployment or unrelated phase is implied by this handoff.
