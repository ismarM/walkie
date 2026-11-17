# Specification 002 – Route Planning

## Status and prerequisites

Status: Implemented; automated verification recorded, detailed device and
live-provider acceptance pending. See [verification evidence](verification.md).
M1 device acceptance is not complete; use the current checklist in
[TESTING.md](../../docs/TESTING.md), not historical foundation setup commands.

The scope below records M2 behavior. Implemented Specification 003 supersedes its
unavailable-only weather/POI sections and 15-second mobile deadline with real
enrichment and a 25-second deadline. Other M2 requirements remain applicable.
See the [current roadmap](../../docs/DEVELOPMENT_PLAN.md) for priorities.

## Goal

Let Android and iOS users select two map points and a hiking date, request a real
openrouteservice hiking route, and view its geometry and statistics.

## Current route-preview repair — 2026-11-17

The user-authorized repair supersedes the historical endpoint and deadline values
below: ORS uses `api.heigit.org/openrouteservice/v2/directions`, routing has a
20-second deadline and mobile has 35 seconds. All validation, error contracts and
no-fallback rules remain unchanged. See [API contract](../../docs/API_CONTRACT.md#route-preview-provider-migration--2026-11-17).

## Scope

- One planning screen with a map initially centered on Slovenia.
- Explicit Start / Destination selection controls: tapping the map replaces the
  currently selected endpoint. Distinct labeled markers and coordinate summaries.
- Editable YYYY-MM-DD date, initially the device's local calendar date.
- Plan button enabled only for distinct valid endpoints and a valid calendar date.
- Loading, initial empty, successful, and retryable error states.
- Real backend routing adapter, shared validation, and mocked automated tests.

Weather, POIs, warning rules, place search/geocoding, GPS, navigation, export,
LLM, authentication, persistence, and deployment are outside this milestone.

## Mobile behavior

Use an Expo-compatible native map library. The intended dependency is
`react-native-maps`, for map selection, markers, and polylines; verify current
Expo compatibility and native configuration in official documentation before
installation. Preserve the map provider's visible attribution. Record any
platform-specific map credentials or development-build requirements in the guide.

Location permission is unnecessary for manual map selection. Do not request it.
Show field validation before sending requests. Date validation uses the shared
calendar schema; do not introduce a weather forecast horizon at this stage.

Draw the returned route by explicitly converting GeoJSON longitude/latitude pairs
to map coordinates. Fit the complete route with padding once map layout is ready,
and provide a Fit route control. Display distance in km, estimated duration in
minutes, and elevation gain in meters or Unavailable.

Changing either endpoint or date invalidates the displayed plan. Cancel or ignore
requests whose input has been replaced so stale responses cannot overwrite the
current selection. Prevent duplicate submissions and bound client request time.
Network/service errors preserve inputs and allow retry. Keep networking and
coordinate transformations outside UI components.

## Backend and contract

Retain `POST /api/hikes/plan` and existing shared request/response shapes.
Validate all requests before calling any external service. Place integration
logic in `apps/api/src/routing/`, separate from Express handlers, with injectable
fetch for tests. Validate external responses before normalization.

Use a fixed HTTPS openrouteservice directions endpoint with the `foot-hiking`
profile and GeoJSON output. Verify the current official API reference before
implementation. Send start/end as longitude/latitude; request elevation when
supported, normalize elevation gain when present, otherwise return null. Retain
only longitude/latitude in shared geometry if the provider includes altitude.
Preserve provider distance in meters and duration in seconds without fabrication.

Read `ORS_API_KEY` exclusively from backend environment variables. Document a
placeholder in `.env.example`; never log credentials or raw provider responses.
Use a 10-second upstream timeout, with no automatic retry in this milestone.
The mobile request timeout must exceed this deadline (for example 15 seconds).

Map failures to the existing error envelope:

- Invalid user request: HTTP 400 / INVALID_REQUEST, no provider call.
- Explicit provider no-route result: HTTP 404 / ROUTE_NOT_FOUND.
- Missing credentials, authentication/quota failure, upstream timeout, network
  error, invalid provider JSON/schema, or other provider failure:
  HTTP 503 / ROUTING_UNAVAILABLE with a safe actionable message.
- Unexpected internal failure: HTTP 500 / INTERNAL_ERROR.

Confirm provider error codes from official documentation; do not classify every
upstream 4xx or empty/malformed payload as a confirmed no-route result.

Successful real-route responses return unavailable weather and POIs with empty
arrays, and an empty warnings array. The mobile UI explains that these services
are not integrated yet. Provider attribution must be displayed as required by
the provider's current terms.

The primary endpoint switches to real routing in every environment. Remove the
development fixture path from this endpoint and update tests and documentation;
mock fixtures remain available only through injected test doubles. There is no
automatic synthetic fallback, including when the key is absent. The mobile client
must no longer require the development-mock header or label real routes synthetic.
Document this intentional replacement of Specification 001 fixture behavior in
`docs/API_CONTRACT.md` during implementation.

## Acceptance criteria

1. Users can select and replace both endpoints, distinguished on the map.
2. Invalid dates and identical endpoints prevent requests on client and server.
3. A valid request produces a provider-calculated foot-hiking route.
4. The whole polyline is visible using Fit route, with accurate normalized units.
5. Missing elevation is shown as unavailable; no data is invented.
6. Service failures and no-route results produce useful errors and allow retry.
7. Changing inputs cannot leave an old route presented as the current plan.
8. Private credentials never enter mobile bundles or API error responses.
9. Mocked tests and all workspace type checks pass.
10. Android and iOS manual verification results are recorded honestly, with any
    unavailable platform checks explicitly pending.

## Verification and completion

Test provider request construction, coordinate order, elevation handling, invalid
payloads, no-route codes, timeout, authentication/quota errors, and network errors
using injected responses. Test API validation without provider calls and the
complete success/error envelopes. Update mobile client tests for real responses,
timeout/error handling, and stale-result handling where implemented in pure logic.

Run `npm run typecheck`, `npm test`, `npm run build:api`, Expo dependency checks,
and native bundle exports. Record actual commands/results in `verification.md`.
Manually verify selection, date editing, loading, route fit, retry, unavailable
backend, and stale-input behavior on supported devices. A live route check needs
a privately configured ORS key; automated tests must not use a live provider.
Do not mark unperformed device or live-provider checks as passed.

Update the API contract and development guide alongside implementation. Keep
`naloga1`, `naloga2`, and `naloga3` unchanged. Do not begin M3 in this milestone.

## Mandatory checkpoint verification

Follow [the testing policy](../../docs/TESTING.md) at every checkpoint. Map each acceptance criterion to a named
test or explicit manual case before implementation; record actual results using
the checkpoint template. A failed or pending required check prevents acceptance.
Never weaken assertions to match implementation output. For 001, fixture-only
criteria are historical and explicitly superseded by 002 real routing.
