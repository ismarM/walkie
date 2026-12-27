# Walkie – API Contract

Status: Implemented v1 contract with shared types and runtime validation. Real
routing (002) and weather/POI enrichment (003) are implemented; device/live-provider
acceptance remains pending. See the [milestone status](DEVELOPMENT_PLAN.md).
F6 verified trails (read-only) add **no endpoint and no contract change**: trails are bundled in `packages/shared`
and the gRPC catalogue wire form is unchanged ([F6 spec](product/F6_VERIFIED_GPX.md) §16).
**F5R (2026-12-07, draft PR): `POST /api/hikes/preparation` and all AI contracts are removed**; see
[F5R contract changes](#f5r--preparation-without-ai-2026-12-07). Sections below that describe the preparation
endpoint, Mistral or `PREPARATION_MODE` are historical (preserved at tag `walkie-ai-final`).

Base path: `/api`

## 1. Health Check

### GET /api/health

Successful response (HTTP 200):

```json
{
  "status": "ok"
}
```

This endpoint confirms that the backend is running. It does not guarantee that third-party services are available.

## 2. Plan a Hike

### POST /api/hikes/plan

Request:

```json
{
  "start": {
    "latitude": 46.53,
    "longitude": 15.60
  },
  "end": {
    "latitude": 46.52,
    "longitude": 15.59
  },
  "date": "2026-11-05"
}
```

### Validation

- `start` and `end` are required.
- Latitude must be between -90 and 90.
- Longitude must be between -180 and 180.
- Coordinates must be finite numbers.
- Start and end must not be identical, unless the route has a point in between (see F3 below).
- `date` must be a valid ISO calendar date in YYYY-MM-DD format.
- Unsupported forecast dates must not produce fabricated weather values.
- Route availability is determined by the routing provider.

### Intermediate points (F3, optional, backward compatible)

The request may include `"via": [{"latitude": …, "longitude": …}, …]` with 0–8 points.
ORS receives `[start, ...via, end]` in that order. Validation additionally requires
that no two **consecutive** points (start, via…, end) are identical; non-consecutive
revisits are allowed, so a round route may end at its start over a point in between. Requests without `via` behave exactly as before.

When ORS returns per-segment data, `route.legs` is present:

```json
"legs": [
  {"distanceMeters": 1500, "durationSeconds": 1200, "startIndex": 0, "endIndex": 2},
  {"distanceMeters": 2500, "durationSeconds": 2000, "startIndex": 2, "endIndex": 4}
]
```

One leg per pair of consecutive requested points, taken from ORS `segments`, with
`startIndex`/`endIndex` from ORS `way_points` (indices into `geometry.coordinates`).
Legs are contiguous and cover the whole geometry. With `via` points, missing or
inconsistent segment data is rejected as `503 ROUTING_UNAVAILABLE`; legs are never
synthesized. Weather and POI enrichment use the returned geometry as before.

### Route only (UI6, optional, backward compatible)

`"routeOnly": true` skips the daily weather and points of interest. No Open-Meteo or Overpass request is made, and both sections are
`unavailable` with an empty list. `false` or no field behaves exactly as before; any other value is `400 INVALID_REQUEST`. "Nova pot" uses it,
because it recalculates after every change and shows neither section. The field is never stored in a saved plan. An older server ignores it.

Errors: `404 ROUTE_NOT_FOUND`, `503 ROUTING_UNAVAILABLE` and, since UI6, `429 ROUTING_RATE_LIMITED` when openrouteservice itself answers 429
(too many routes in a minute). Before UI6 that case was `503 ROUTING_UNAVAILABLE`.

Historical: the former `POST /api/hikes/preparation` accepted only two-point hikes (removed in F5R).

### Successful Response (HTTP 200)

The following is a **mock schema example**, not a real hiking route.

```json
{
  "route": {
    "distanceMeters": 5200,
    "durationSeconds": 7200,
    "elevationGainMeters": null,
    "geometry": {
      "type": "LineString",
      "coordinates": [
        [15.60, 46.53],
        [15.59, 46.52]
      ]
    }
  },
  "weather": {
    "status": "available",
    "samples": [
      {
        "latitude": 46.525,
        "longitude": 15.595,
        "date": "2026-11-05",
        "temperatureC": 8,
        "precipitationProbability": 30,
        "windSpeedKmh": 12
      }
    ]
  },
  "pointsOfInterest": {
    "status": "available",
    "items": [
      {
        "id": "osm-node-123",
        "name": "Example Viewpoint",
        "type": "viewpoint",
        "latitude": 46.526,
        "longitude": 15.596
      }
    ]
  },
  "warnings": []
}
```

### Route

Required fields:

- `distanceMeters`: number
- `durationSeconds`: number
- `geometry.type`: `"LineString"`
- `geometry.coordinates`: array of `[longitude, latitude]`

Optional information:

- `elevationGainMeters`: number or null

### Weather

`status` must be one of:
- `available`
- `unavailable`

`samples` is an array of normalized weather observations or forecasts.

If weather information cannot be retrieved or the requested date is unsupported:

```json
{
  "status": "unavailable",
  "samples": []
}
```

### Points of Interest

`status` must be one of:
- `available`
- `unavailable`

`items` is an array.

An empty array with `status: "available"` means the query succeeded but no relevant POIs were found.

### Warnings

Warning generation is planned; current responses contain `warnings: []`. The
following illustrates the future warning shape, not an activated rule:

```json
{
  "code": "RAIN_POSSIBLE",
  "severity": "info",
  "message": "Rain is possible."
}
```

Warning codes and thresholds must be specified and tested before activation.

Do not create warnings from unavailable information.

## 2a. Points of interest along a route (F4)

### POST /api/hikes/pois

On-demand discovery of OpenStreetMap candidates along a calculated line
(spec: [F4_POI_STOPS.md](product/F4_POI_STOPS.md)). Unauthenticated like `/api/hikes/plan`.

Request (own 192 kB body limit): `{"geometry": {"type": "LineString", "coordinates": [[lon, lat], …]}, "includeOptional": false}`
— 2..3993 vertices, every vertex inside lat 45.2–47.1 / lon 13.2–16.8 (Slovenia + buffer),
no other fields. Invalid input → `400 INVALID_REQUEST`.

Response 200: `status` `complete | partial | unavailable`, `reason`
(`null` only when complete; `too_long | provider_error | timeout | invalid_response | too_many_results`),
`coverage {coveredMeters, totalMeters, chunks, coveredChunks}`, `corridorMeters` (300),
`retrievedAt`, `source: "openstreetmap"`, `attribution: "© OpenStreetMap contributors"`,
`queryVersion`, `items[]` sorted by `alongRouteMeters`. Item: `id` (`osm-<type>-<id>`),
`osmType`, `osmId`, `category` (`mountain_hut | wilderness_hut | shelter | viewpoint |
drinking_water | spring | bench | picnic_site`; the last two only with `includeOptional`),
`name` (OSM name or `null`, never invented), `latitude`, `longitude`,
`locationKind` (`node` or `area_centre` — a way/relation centre, not an entrance),
`distanceFromRouteMeters`, `alongRouteMeters`, optional `shelterType`, `elevationMeters`.

`complete` with no items means the query succeeded and found nothing. Provider failures
never produce 4xx/5xx. The line is split into chunks of ≤500 vertices that share their
boundary vertex, at most 8 (so >500 vertices no longer disables discovery). Requests run
one after another, with a 30 s limit per chunk and a 40 s overall deadline; routes >100 km
are `unavailable/too_long`. Complete results are cached for 1 h (at most 50 entries).
Overpass requests send a Walkie `User-Agent`, because the public instance rejects
anonymous clients with HTTP 406. Server setting `OVERPASS_URL` (HTTPS only, optional)
selects the Overpass instance; the default is `overpass-api.de`.
Proximity does not mean verified access, open/staffed huts or drinking-water quality.

Saved plans (`SavedPlan.plannedStops`) may contain stops on intermediate points of
Create plans: `{id, waypointIndex, breakMinutes (0–240, step 5), label, source: user | openstreetmap, poi?}`.
Records from before F4 (`plannedStops: []`) remain valid unchanged.

## 3. Error Response

All API errors use:

```json
{
  "error": {
    "code": "ROUTE_NOT_FOUND",
    "message": "No hiking route was found."
  }
}
```

### Error Codes

| Code | Meaning |
|---|---|
| INVALID_REQUEST | The request is malformed or fails validation |
| ROUTE_NOT_FOUND | The routing provider found no suitable route |
| ROUTING_UNAVAILABLE | The routing provider is unavailable |
| INTERNAL_ERROR | Unexpected backend error |

Use appropriate HTTP status codes.

Do not expose internal stack traces, API keys, or third-party credentials.

## 4. Partial Availability

Weather and POI data are supplementary.

When a route is valid but weather or POI retrieval fails:

- Return HTTP 200 with the valid route.
- Set the affected section's status to `unavailable`.
- Return an empty array for the affected section.
- Display an informative message in the mobile UI.

Do not treat a successful but empty POI response as a service failure.

## 5. Shared Types

Shared TypeScript types and runtime validation schemas are implemented in
[packages/shared](../packages/shared/src/index.ts) for:

- GeoPoint
- HikePlanRequest
- RouteGeometry
- PlannedRoute
- WeatherSample
- WeatherResult
- PointOfInterest
- PointsOfInterestResult
- HikingWarning
- HikePlanResponse
- ApiError

Shared runtime validation schemas are used at API boundaries.

## 6. Coordinate Conventions

Application coordinates:

```text
{ latitude, longitude }
```

GeoJSON coordinates:

```text
[longitude, latitude]
```

Conversion must be tested.

## 7. Development Fixtures

Historically, Specification 001 used development fixtures to demonstrate the
mobile/backend connection. Specification 002 replaced that endpoint behavior;
fixtures are now test-only.

Fixtures must be clearly identified as mock data.

Production responses must never silently substitute mock results for failed external API calls.

## 8. Contract Changes

Changes to required fields, names, or response structure must update:

1. This document.
2. Shared TypeScript types.
3. Validation schemas.
4. API tests.
5. Mobile API client code.

### Specification 002 routing behavior

Specification 002 replaces Specification 001's development-only fixture behavior.
The endpoint calls openrouteservice in every environment and does not return the
development-mock header. Missing ORS_API_KEY returns HTTP 503 / ROUTING_UNAVAILABLE.
No failed provider request is replaced with synthetic data.

At the 002 checkpoint, successful responses retained the v1 shape with unavailable
weather/POIs and empty arrays. Specification 003 supersedes those enrichment
placeholders as described below; warnings still remain empty.

HTTP mapping: invalid requests 400, explicit provider route/point-not-found 404,
provider failures or missing configuration 503, unexpected internal errors 500.
All use the documented error envelope.

The old fixture is retained solely for automated tests. Shared vocabulary remains
mountain_hut, drinking_water, shelter, viewpoint, with info/warning severities.

### Specification 003 enrichment behavior

003 supersedes 002's unavailable-only weather and POI sections. Shared response
shapes remain unchanged. Weather samples contain daily maximum temperature,
precipitation probability and wind speed for the selected Europe/Ljubljana date;
their coordinates identify requested route samples, not provider grid centers.
Forecasts support today through six days ahead. Unsupported dates still produce
routes and POIs, with unavailable weather. Failed sample coverage makes the whole
weather section unavailable. No unavailable values are replaced with zero.

POIs use a 500m route corridor; routes exceeding 500 vertices or 100km return
unavailable POIs without an Overpass call. Successful empty queries are available
with empty items. Node coordinates and way/relation centers are markers, not
verified entrances. No opening-hours or drinking-water safety claims are made.

After routing, both enrichments run independently in parallel with eight-second
end-to-end deadlines. Either failure preserves HTTP 200 and the route. Warnings
remain empty. The mobile deadline is now 35 seconds (superseding the original 25-second
enrichment budget; see the route-preview fix below).

### Specification 007 preparation integration (Steps 1–5) — historical, removed in F5R

The approved [preparation contract](../specs/007-ai-hiking-preparation/contract.md)
is implemented in [shared preparation schemas](../packages/shared/src/preparation.ts).
The separate `POST /api/hikes/preparation` endpoint, mock service, injectable
Mistral adapter and Slovenian Expo preparation panel are implemented. Existing
planning behavior is unchanged. Automated verification and pending device/live
acceptance are recorded in the existing [007 verification record](../specs/007-ai-hiking-preparation/verification.md).

Shared exports include strict request, context, suggestions and response schemas,
inferred TypeScript types, structural suggestions JSON Schema and the validating
`PreparationDto.fromUnknown` / `fromJson` factories with wire-only `toJSON`.
Unspecified preferences are required nullable fields, not omitted properties.
The response requires backend-owned `source: 'mock' | 'mistral'`; provenance is
excluded from request and model content. Context/envelope validation checks
forecast dates/coordinate uniqueness, POI subset counts and references, unavailable
weather and exact ordered notices. DTO validation covers suggestions only.

The shared error vocabulary additionally includes `PREPARATION_RATE_LIMITED`,
`PREPARATION_INVALID_RESPONSE`, `PREPARATION_UNAVAILABLE` and `PREPARATION_TIMEOUT`.
Their HTTP status mappings are defined in the approved contract and implemented
by the preparation service. The mobile client uses a separate 45-second deadline
(including response body), validates the shared response and actual DTO, and
rejects mismatched request IDs, endpoints, dates or preferences. The planning
client uses a 35-second deadline. Localized errors and explicit retry leave
the original plan intact; Retry-After guides a bounded manual retry cooldown.

Mode is backend-only: default/disabled returns safe 503; explicit mock is allowed
only for exact NODE_ENV=development or test, and production rejects mock before
retrieval. Mobile cannot set mode/model/source. Explicit `PREPARATION_MODE=mistral`
with a nonblank backend-only `MISTRAL_API_KEY` now wires the existing Mistral adapter
into Express. Missing credentials return safe 503 before retrieval. Key presence
alone never enables generation. Only an explicit preparation request invokes the
provider; startup, health checks, planning and input edits do not generate suggestions.
No automatic retries or model/region/mock fallbacks are used. The adapter's recorded
single technical preflight does not establish
full language, factual quality or feature acceptance. Mock output always carries
its synthetic demonstration heading/notice. Native/device and real-plan acceptance
is partial: the user confirmed successful real Mistral generation in Expo Go on
an iPhone, correct source/structured sections, visible original plan/refreshed
context and readable Slovenian. Failure/retry, stale-response and revised-prompt
device checks remain pending; no schema proves language or factual correctness.

For the existing Cloudflare + Expo/ngrok phone workflow, run from the repository
root: `PREPARATION_MODE=mistral npm run dev -- --tunnel`. The launcher reads the
existing private backend configuration without environment-file edits, and strips
provider credentials and mode from Cloudflare/Expo children. Starting the workflow
does not request generation. Billable preparation testing requires explicit user
approval before pressing the preparation button; Step 5 implementation verification
uses mocked provider responses only.

## Static catalogue files — F6C C2

The route catalogue is **not a query API.** It is a set of versioned, read-only JSON files. The app downloads the
index once, then searches, filters, sorts and ranks **on the device**; no request carries a query, a location or a
profile answer. Design: [F6C spec](product/F6C_CATALOGUE_DISCOVERY.md) §7–§9, hosting: [CATALOGUE_HOSTING.md](CATALOGUE_HOSTING.md).
The gRPC catalogue above is unchanged and independent of these files.

```
{base}/manifest.json                       the only mutable file
{base}/<version>/index.json                all route summaries + a SHA-256 for every detail file
{base}/<version>/routes/<id>.json          one route: line, elevation profile, key points, provenance, checks
{base}/<version>/report.json               build report (funnel, rejection reasons); not used by the app
{base}/<version>/catalogue.geojson         the ODbL derived-database export (application/geo+json); not used by the app
```

`{base}` is `/catalogue/v1` on the development API, or any static origin in production. `<version>` is
`YYYY-MM-DD.N` (OSM snapshot date and release revision). `<id>` matches `[a-z0-9-]{1,64}`.

| File | Schema (`@walkie/shared`) | Cache-Control | Integrity |
|---|---|---|---|
| `manifest.json` | `ManifestSchema` | `public, max-age=300, must-revalidate`, ETag | none (trust anchor; fetch over HTTPS) |
| `<version>/index.json` | `CatalogueIndexSchema` | `public, max-age=31536000, immutable`, ETag | `manifest.files.index.sha256` and `.bytes` |
| `<version>/routes/<id>.json` | `RouteDetailSchema` | `public, max-age=31536000, immutable`, ETag | `index.details[<id>].sha256` and `.bytes` |

Only `GET` and `HEAD` are accepted (others return 405). The dev API answers `404` with the usual
`{error: {code: "INVALID_REQUEST"}}` envelope for anything else: directory listings, review sheets, unknown ids,
other versions and path traversal. It answers 404 as well when no catalogue is installed
(`WALKIE_CATALOGUE_DIR` overrides the directory; by default `catalogue/` is found from the working directory upwards).

**Client rules** (implemented once in `packages/shared/src/route-catalogue/client.ts`, which the app's data layer wraps in C3):
1. Fetch `manifest.json` on start and on pull-to-refresh. Timeouts: manifest 10 s, index 30 s, detail 10 s.
2. If `catalogueVersion` or the index hash differs from the cached one, download the index, check its size and SHA-256
   against the manifest and validate it with the schema. Only then store it, and only then switch the manifest pointer.
   A failed or partial update changes nothing.
3. Never accept an older `catalogueVersion` than the one held (rollback protection).
4. Keep the previous version's index as a fallback; remove versions older than that.
5. Open a route: cache first (key `id@version`); otherwise download, check against `index.details[id]`, validate, cache.
   Details are kept within a 10 MB budget by least-recently-used eviction; favourites and saved-plan routes are pinned.
6. Offline: the cached index and every previously opened route keep working and are labelled "stale" with the date of the
   last successful check. A route never opened before says it needs a connection. An older cached copy of a route is
   shown, labelled outdated, if the newer version cannot be fetched.
7. A file that fails validation or its hash is ignored and never stored. Route ids from users (favourites) are
   checked against `[a-z0-9-]{1,64}` before they reach a URL.

**Summary fields the app relies on beyond the figures:** `status` (`unreviewed` for every route today; the app shows "Nepregledano" and never
"verified" for it), `difficulty` (OSM `sac_scale` or `unknown`), `homeRegion`, and `holds`: a list of cautions (`road-heavy`, `very-difficult`,
`review-flag`) that keep a route out of ordinary recommendations until a person reviews it. A held route stays searchable and openable and says why.
`estimate` (provisional walking time) is present in the files but **the app does not show it** until it is validated on independent routes.

**Compatibility.** `format: 1` is the file format. Adding optional fields keeps it; any breaking change moves to
`/catalogue/v2/` while v1 stays online for installed apps. Routes keep their `osm-r<relation id>` id across releases;
a route that disappears is reported by the app as "no longer in the catalogue" (favourites and saved plans keep their data).
Existing app contracts (`/api/hikes/*`, `/api/places/search`, gRPC, favourites, saved plans) are unchanged.

## Catalogue RPC service — M3B

Alongside REST, the API serves binary gRPC-Web at
`/walkie.spike.v1.CatalogueSpikeService/{method}`. The namespace is retained from the
verified iPhone spike for client compatibility. See the [active protobuf](../packages/shared/proto/walkie/spike/v1/catalogue.proto)
and [M3B specification](../specs/008-grpc-catalogue/M3B.md). This is gRPC-Web, not
native HTTP/2 gRPC or a REST-to-gRPC bridge. Existing REST contracts are unchanged.

- `ListRoutes({})`: all sourced catalogue records in canonical order.
- `GetRouteDetails({route_id})`: one sourced record and geometry/waypoint objects
  with `reason: "not-sourced"`; no published GPS/waypoint data is invented.
- `SearchRoutes({query})`: all matches in canonical order; normalized AND terms
  match name, region and itinerary, case/accent-insensitively. Empty matches all.
- `StreamRoutes({query})`: the same matches as separate protobuf response messages,
  with sequence starting at 1, then successful terminal status. No simulated delays.

Queries must be strings of at most 200 Unicode code points after trimming. Route
IDs must match `[a-z0-9-]{1,64}` without normalization; malformed/missing IDs return
INVALID_ARGUMENT and unknown well-formed IDs return NOT_FOUND. Absent numeric facts
remain absent, absent preset remains null in domain adapters; provenance is retained.
Request messages are limited to 2 KiB, response messages to 64 KiB. Oversized messages return
RESOURCE_EXHAUSTED; malformed protobuf bytes return Connect's INTERNAL decode error.
Decoded invalid fields return INVALID_ARGUMENT. Unexpected domain/server failures
return sanitized INTERNAL. Cancellation/deadlines propagate, and failed/truncated
streams do not become successful arrays. Mobile client default deadline is 10 seconds.
The server drains shutdown requests for at most five seconds before closing sockets.

All methods are implemented and covered over binary HTTP and exposed by explicit
actions in the real mobile catalogue/Details flow. The user confirms main iPhone
functionality. The temporary panel was removed in M3D after regression migration.
See the [final assignment guide](../specs/008-grpc-catalogue/spec.md); instructor
acceptance of gRPC-Web remains an outstanding clarification.

## Route-preview provider migration — 2026-11-17

The user-authorized route-preview repair migrates the retired
`api.openrouteservice.org/v2/directions` endpoint to
`api.heigit.org/openrouteservice/v2/directions`, following the
[official ORS migration notice](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912).
The existing backend key and request/response contracts remain valid.

Real Lovrenška routing took 15.7 seconds on the replacement endpoint. The routing
deadline is therefore 20 seconds, replacing Specification 002's 10 seconds.
The mobile deadline is 35 seconds, replacing Specification 003's 25 seconds,
to cover routing plus the unchanged parallel eight-second enrichment budget and
transport overhead. Requests remain bounded, without automatic retry or fake
geometry. Error envelopes and network/timeout messages remain unchanged.


### F5 smart preparation (exact-route snapshot, hourly forecast)

Full contract: [F5_SMART_PREPARATION.md](product/F5_SMART_PREPARATION.md) §4. Summary:

- `POST /api/hikes/plan` response gains the additive optional `waypointTimeZones` (IANA zone per ordered
  point, resolved offline from coordinates; omitted when any point cannot be resolved).
- `POST /api/hikes/forecast` (free, no AI, no router): `{schemaVersion: 2, requestId, route, schedule}` →
  `{schemaVersion: 2, requestId, routeFingerprint, scheduleFingerprint, waypointTimeZones, schedule, weather, retrievedAt}`.
  `route` is the selected-route snapshot (no geometry; ≤ 16 KB), `schedule` is
  `{departureDateTime: ISO-with-offset | null, pace: 'relaxed'|'standard'|'brisk'|null}`.
  `weather` is hourly per waypoint at the estimated arrival (`available | partial | unavailable`) with
  sunrise/sunset, retrieval time and a 0…+6 day horizon per point in its own zone; never zero-filled.
- **F6b additive snapshot fields** (forecast stays at `schemaVersion: 2`; deploy the API before the app): `route.geometryOrigin` may be `'catalogue-osm'`
  (a catalogue trail's own line; always `matchStatus: 'not_verified'`, `stats.statsSource: 'catalogue-geometry'`), with a required
  `route.catalogue: {routeId, catalogueVersion, relationVersion, contentHash, direction}` and an optional `route.durationModel`
  (`{id:'ors'}`, `{id:'walkie-additive', version, minutesPerKm, minutesPerAscent100, minutesPerDescent100}` (the validated v2) or the retired `{id:'walkie-din33466', version, calibration}` (v1, parse-only); `null`/absent when leg durations are `null`). Durations need a named model;
  catalogue routes never carry `ors`; other origins never carry `catalogue` or the Walkie model. Snapshots without these fields parse as before.
  The endpoint still never calls a router. Saved plans on a catalogue line are a separate payload shape (`geometrySource: 'catalogue-trail'`) in the same
  plans collection; the ORS `SavedPlan` parser rejects it, so builds that predate F6b show "Nepodprta različica načrta".
- **F6b additions (additive):** `route.waypoints[i].elevationMeters` (optional, −100…3000, catalogue trails only): when present the forecast sends it to Open-Meteo as `elevation`, otherwise Open-Meteo's coarse grid height is used (unchanged for ORS routes).
  `POST /api/hikes/daylight` `{latitude, longitude, date}` (Slovenia bounds, date within today…+6 in Europe/Ljubljana) → `{date, timeZone:'Europe/Ljubljana', sunrise, sunset, retrievedAt, source:'open-meteo'}`; `400 INVALID_REQUEST`, `503 FORECAST_UNAVAILABLE` (no provider value, no answer). It needs no walking-time model.
- `POST /api/hikes/preparation` is now `schemaVersion: 2`: the same request plus `preferences`, the same
  forecast fields plus `source`, `suggestions` (summary, equipment, tips, weatherConsiderations, stopNotes,
  warnings, limitations — no coordinates or route fields) and `noticeCodes`. Explicit tap only; mock or
  configured Mistral; the v1 recalculating request is rejected (`INVALID_REQUEST`).
- New error code `FORECAST_UNAVAILABLE` (forecast endpoint only). Missing weather inside a successful answer
  is `weather.status`, not an error.

### F5S place search (`POST /api/places/search`)

Additive; no existing endpoint changed. Schemas: `PlaceSearchRequestSchema`, `PlaceSearchResponseSchema`, `PlaceCandidateSchema` in
`packages/shared/src/places.ts`. Full rules: [F5S spec](product/LOCATION_SEARCH.md).

- Request (≤ 1 KB JSON): `query` (3–80 chars after trimming, no control characters), optional `focus` `{latitude, longitude}` (bias only; invalid
  values are ignored), `limit` 1–10 (default 8), optional `kinds` (`peak|hut|trailhead|pass|lake|place|address`), `includeRemote` (default true),
  `forceRemote` (default false). Unknown fields are rejected.
- Response: `results[]` (`id`, `name`, `kind`, `latitude`, `longitude`, `context|null`, `elevationMeters|null`, `source: gazetteer|ors`,
  `attribution: osm|ors`; all inside Slovenia plus buffer), `coverage` (`complete | partial | local_only`), `unavailable[]`
  (`{provider:'ors', reason: timeout|rate_limited|upstream|disabled}`), `attributions[]`. A provider failure is **200 + `partial`**; an empty list
  with `partial` means "could not check everything".
- Errors: `400 INVALID_REQUEST`, `413` (body too large), `429 PLACES_RATE_LIMITED` (+ `Retry-After`; 60/min per client), `503 PLACES_UNAVAILABLE`.
- Remote provider: ORS Pelias `api.heigit.org/pelias/v1/autocomplete`, 4 s deadline, results cached in memory for 1 h, guard 40/min and 1 500/day.
  Queries and coordinates are never logged. `SavedPlan` gained optional `waypointLabels` (`PointLabel | null` per waypoint, display only).

### UI3 map for the exported plan (`POST /api/hikes/map-area`)

Additive. Schemas: `MapAreaRequestSchema`, `MapAreaResponseSchema` in `packages/shared/src/print-map/contract.ts`. Full rules: [UI3 spec](product/UI3_IZVOZ_PDF.md).

- Request (≤ 1 KB JSON): `west`, `south`, `east`, `north` (degrees, inside Slovenia plus buffer, each side ≥ 0.002°), `width`, `height`
  (100–2400 px, at most 3.6 million pixels), `features` (whether roads and paths are needed). Unknown fields are rejected. The route, plan
  name and points are never sent.
- Response: `relief` (`{png: base64, contourMeters, labels}` or `null`), `features` (`lines`, `areas`, `points` from OpenStreetMap, packed as whole
  numbers of 0.00001°, or `null`), `names[]` (peaks, huts, passes, lakes from the bundled gazetteer).
- `null` means "not available", never "nothing there". Features are all or nothing: one missing tile gives `null`. Provider failures are
  **200** with `null` parts. `features` is also `null` when it was not asked for.
- Errors: `400 INVALID_REQUEST`, `413`, `429 MAP_RATE_LIMITED` (+ `Retry-After`; 30/min per client).
- Sources: Terrain Tiles on AWS for heights; `catalogue/print-map` for catalogue routes; Overpass (`OVERPASS_URL`, tried in turn, 25 s in total) elsewhere.

## F5P hiker profile — 2026-12-06

No HTTP or gRPC contract change. The profile is stored by the mobile client directly in Firestore
(`users/{uid}/profile/hiker`, schema `HikerProfileSchema` in `packages/shared/src/hiker-profile.ts`, validated by
`firestore.rules`). The only effects on API requests: the existing Preparation `preferences.experience` may be
pre-filled from the profile, and place search may receive the home region's seat-town coordinates as the
existing optional `focus` while the map is untouched. No identifiers or other profile data are sent.

## F5R — preparation without AI (2026-12-07)

Draft PR, not merged before the user's iPhone review. Specification: [F5R](product/F5R_DETERMINISTIC_PREPARATION.md).

- **Removed:** `POST /api/hikes/preparation` (now `404 INVALID_REQUEST` like any unknown endpoint), the preparation
  request/response/suggestions schemas, `PreparationDto`, notice codes and the error codes
  `PREPARATION_INVALID_RESPONSE`, `PREPARATION_UNAVAILABLE` and `PREPARATION_TIMEOUT`. `PREPARATION_MODE` and
  `MISTRAL_API_KEY` are no longer read.
- **Renamed:** the forecast rate limit (30 requests per minute per process) answers `429 FORECAST_RATE_LIMITED` with
  `Retry-After`. `PREPARATION_RATE_LIMITED` stays in `ApiErrorSchema` only so that the mobile client can read it from
  an API that has not been updated.
- **Unchanged:** `POST /api/hikes/forecast` request and response, and `/api/hikes/plan`, `/api/hikes/pois`,
  `/api/places/search` and the gRPC catalogue.
- **Saved plans:** the optional `preparation` field is no longer part of `SavedPlanSchema`. Older records that still
  contain it parse, and the field is dropped on the next save.
- **Clothing and packing:** computed on the device by the pure, shared `buildPreparationChecklist`
  (`packages/shared/src/preparation.ts`) from the route snapshot, the schedule and the current forecast. No network
  call is made.
