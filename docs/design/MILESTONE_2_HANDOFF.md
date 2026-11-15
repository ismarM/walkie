# Development handoff after UI Milestone 2

The user approved the current M2C Route Details appearance on a physical iPhone
and authorized finalization of M2A/B/C on feat/navigation-route-details. Preserve
both approved Home and Details designs. Main has not been merged. Final evidence
and the complete file manifest are in ../testing/MILESTONE_2_FINALIZATION.md.
This UI milestone is separate from historical specification 002 (backend routing).

## Current boundaries

Home -> published Details(routeId) -> Planner -> Preparation(planRevision).
React Navigation 7 StackRouter owns history; retained presentation preserves Home,
lazy Planner/map and valid-revision Preparation independently of popped routes.
App owns usePlanningSession above navigation; FavoritesProvider is the single local
favorites owner. IDs/revisions belong in route params, not responses/controllers.
Ordinary navigation does not invalidate, fetch, abort or generate. Actual input
edits/replanning still invalidate; Preparation's refreshed context never overwrites
the original plan. Preserve duplicate/stale-response/cooldown protections.

Details only presents existing sourced catalogue facts. Explicit preset handoff
preserves date and confirms replacement of existing inputs. Matching presets resume;
unsupported presets explain manual planning and retain previous work. Associated
forecast/AI context requires the explicit catalogue selection and matching completed
plan snapshot/revision. Published geometry/waypoints remain unavailable.

Planner fitting requires active screen, native readiness, positive visible layout
and map ref. Hidden new results retain pending fit; ordinary return avoids resetting
the fitted viewport. Native device behavior remains a separate acceptance check.

## Recommended next work — scope/specification first, no implementation implied

1. Record outstanding iPhone/Android interaction and accessibility cases from the
   M2C checklist. Visual approval alone does not pass those tests. Preserve approved
   pixels while correcting any independently reproduced behavior defects.
2. Resolve route-data questions before offering exact published itineraries or GPS.
   Obtain authoritative comparable GPX/traces and permission/provenance, define
   canonical itinerary/approach IDs, trace/waypoint validation and API evolution.
   Two endpoint anchors do not enforce a named approach (notably Škarjev rob).
3. Investigate hiking-time realism with matched geometries and authoritative
   examples. ORS duration remains a provider estimate; do not replace it with
   catalogue times, arbitrary multipliers or a new unvalidated formula. Preparation
   time comparisons also inherit this limitation. Elevation accuracy needs matched
   traces/provider elevation evidence; summit altitude is not cumulative ascent.
4. For another Austria/long-route observation, capture requested start/end/date,
   selection/revision transitions, returned geometry/metrics and native camera
   lifecycle without credentials. The reported rounded short/long figures do not
   establish identical selections. Current tests are synthetic, not live replays.
   The pre-layout fit defect was fixed but not proven to explain that observation.
5. Choose and approve the next bounded milestone only after its scope/data contracts
   are written. Firebase/profile/auth, gRPC, GPS/3D and offline/export each require
   their own approved specification; no new placeholder actions are needed now.

No new provider or paid Mistral request is authorized by this handoff. Keep backend
credentials/contracts and apps/api/.env.example intact. No merge to main without
approval. Check the branch's final commits before basing future work; main remains
older than this feature branch.
