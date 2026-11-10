# Walkie – API Contract

Status: Implemented v1 contract with shared types and runtime validation. Real
routing (002) and weather/POI enrichment (003) are implemented; device/live-provider
acceptance remains pending. See the [milestone status](DEVELOPMENT_PLAN.md).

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
- Start and end must not be identical.
- `date` must be a valid ISO calendar date in YYYY-MM-DD format.
- Unsupported forecast dates must not produce fabricated weather values.
- Route availability is determined by the routing provider.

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
remain empty. The mobile deadline is now 25 seconds (replacing 002's 15 seconds).

### Specification 007 preparation integration (Steps 1–5)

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
client retains its 25-second deadline. Localized errors and explicit retry leave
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
