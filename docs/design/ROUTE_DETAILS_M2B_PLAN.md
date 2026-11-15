# M2B — published Route Details

Date: 2026-11-15. User-authorized implementation; stop for screenshots before M2C.
M2A is approved subject to physical-device smoke testing, which remains pending.

## Scope and data

Preserve M2A StackRouter/retained sessions, two controls, favorites owner and Home
pixels. Selecting a Home card now opens routeDetails({routeId}) without any input
edit or request. Details resolves only stable catalogue IDs; unknown IDs produce
an unavailable screen with Back. Same-screen different IDs update route parameters
without duplicate history. Home tab remains selected on Details.

Use only existing published metadata, known missing facts, bundled licensed photos
and difficulty provenance. Published geometry and ordered waypoints are explicitly
unavailable for every current entry. Dedicated availability components reserve
those areas for future verified data; never render generated ORS geometry there.
No mockup statistics, route tags, weather icons, ratings, reviews or current weather.

The screen uses a forest header, a large bounded photograph with the existing
hero-shade asset, floating Back/favorite controls, title/region, compact wrapping
metric strip, primary Planner action, description, itinerary, availability cards
and source/license links. Narrow widths/large text stack cards. No new dependencies.

## Planner handoff and association

- Browsing and Back preserve all session state and Home search/filter/scroll.
- Explicit supported-preset handoff preserves the date and applies endpoints using
  the existing invalidation boundary. Existing nonempty draft/result/pending work
  requires confirmation; Cancel changes nothing. Confirmation checks the current
  session revision/inputs to avoid accepting a stale replacement.
- Matching selected preset resumes Planner without invalidation, including pending
  work/preparation. Manual endpoint edits clear the published association.
- Unsupported presets open manual Planner with an explanation and retain inputs,
  plan, preparation and current requests. The notice is not a plan association.
- Associated calculated data requires the explicitly selected catalogue ID, a valid
  plan revision and matching current/planned inputs/date. Never infer identity from
  matching destination/geometry/length. Date/input edits invalidate this association
  until a new valid plan exists; manual edits clear the catalogue reference.
- Associated forecasts are labelled for the calculated connection, selected date,
  daily maxima, sample coordinates and Open-Meteo. They are not current weather,
  arrival-time forecasts or proof of the published itinerary. Missing weather stays
  unavailable. No fetch on Details entry.
- AI opens only the associated valid preparation revision. Without one, its action
  leads through the same explicit Planner handoff. No automatic generation. Ensure
  Planner is in history before direct associated Preparation so Back returns there.

## Specification corrections for existing tests

Home actions previously labelled “Načrtuj: …” and immediately opened presets.
They now use “Podrobnosti: …” and open Details. Existing preset integration tests
must explicitly press “Odpri v načrtovalniku”, confirming replacement where needed,
then retain all previous coordinate/date/provider/stale-result assertions. Standalone
Home tests keep the same callback-ID and behavior assertions with corrected labels.
The type-only M2A Details contract is now mounted; change its rejection assertion to
validated parameter round-tripping. Unknown/malformed destinations still fail.

## Acceptance cases before coding

- B1 route-details.test.ts: four stable IDs resolve exactly; unknown, non-string,
  inherited-object names rejected; missing distance/ascent/difficulty remain absent.
- B2 RouteDetailsScreen.ui.test.tsx: hero, published stats/difficulty, itinerary,
  missing geometry/waypoints, photo failure, unknown route and source-link failure;
  no generated geometry/POI timeline or unsupported controls. Narrow/large text props
  plus physical iPhone D1/D2 below.
- B3 App.ui.test.tsx: Home -> Details -> Back retains search/favorites/filter and
  leaves inputs/revision/pending results/preparation intact; zero automatic calls.
- B4 App.ui.test.tsx and route-details.test.ts: explicit preset application, date
  retention, replacement Cancel/Confirm, matching-preset resume, manual handoff with
  existing plan retained, stale-confirmation handling.
- B5 App.ui.test.tsx and RouteDetailsScreen.ui.test.tsx: shared hearts with persisted
  save/error/retry; associated calculated forecast distinct from published facts;
  mismatched route/revision/inputs cannot enable AI or expose another plan's weather.
- B6 navigation.test.ts/App.ui.test.tsx: Details params, duplicate prevention, Back
  through Preparation/Planner/Details/Home, including hardware Back; original stale
  success/error/finally/abort/cooldown tests remain, with explicit new handoff steps.
- B7 required gates: npm run verify, separate typecheck, Expo dependency compatibility,
  Android/iOS exports, git diff --check and protected env-template comparison.

D1 pending iPhone: matched-width screenshots of Home unchanged and Details top/full
scroll for Storžič and sparse Ojstrica; hero crop/gradient, stats, controls, spacing,
safe areas, footer reachability, 320/375-point layouts and large text.
D2 pending iPhone: VoiceOver order/labels, hidden screen exclusion, Back and tabs,
favorite save/restart, confirmation Cancel/Replace/date retention, native map viewport
and retained preparation checklist/request. No billable AI call for review.
D3 pending Android: hardware Back chain, TalkBack, native map/touch/viewport retention.

Record actual results and exact incremental M2B file list in
../testing/ROUTE_DETAILS_M2B.md. Keep prior uncommitted M2A work intact. No commit,
push, environment/API/prompt change, Firebase, gRPC, GPS or M2C polish.
