# Specification 003 – Weather and points of interest

Status: Implemented and committed in `78a6139`; policies approved by user instruction
“start”. Automated verification is recorded in [verification.md](verification.md);
manual cases [D1–D5](test-cases.md#manual-cases-all-pending) and final acceptance
remain pending. Informal phone confirmation does not complete these cases.
Checkpoint statements about committing or the next milestone in verification.md
are historical; current priorities are in the [roadmap](../../docs/DEVELOPMENT_PLAN.md).

## Current route-preview repair — 2026-11-17

The user-authorized repair supersedes the historical endpoint and deadline values
below: ORS uses `api.heigit.org/openrouteservice/v2/directions`, routing has a
20-second deadline and mobile has 35 seconds. All validation, error contracts and
no-fallback rules remain unchanged. See [API contract](../../docs/API_CONTRACT.md#route-preview-provider-migration--2026-11-17).

## Scope and prerequisites

Enrich the existing real route with Open-Meteo forecasts and OpenStreetMap POIs
through Overpass. Preserve route selection, validation, fitting, retry and stale
request protection. No dependencies, authentication or persistence are planned.
002's successful phone run is partial evidence only; its detailed Android/iOS
checklist remains pending. Writing this specification does not accept 002.

The user approved the choices below. Before coding, verify request
parameters and response semantics against official provider documentation and
record sources. Do not infer provider availability from mocked tests.

## Approved behavior

### Forecasts

Select the first route coordinate, the coordinate at half cumulative geodesic
route length, and the last coordinate. The midpoint is an existing vertex nearest
the halfway distance (earlier vertex wins ties). Deduplicate identical points,
preserve route order, and explicitly convert GeoJSON longitude/latitude order.
For a zero-length geometry use its distinct coordinates only.

Use daily Open-Meteo forecasts for the selected Slovenia calendar date with
Europe/Ljubljana timezone, Celsius and km/h: temperature_2m_max,
precipitation_probability_max and wind_speed_10m_max. Label these as daily maxima
and forecasts, not conditions at a departure time. Keep the existing shared fields
and return the selected date and requested sample coordinates.

Support today through today + 6 calendar days inclusive, computed in
Europe/Ljubljana using an injectable clock. Past and later dates still allow a
route and POIs; return unavailable weather without calling Open-Meteo. A valid
calendar date remains valid planning input regardless of forecast availability.

Validate JSON structure, matching daily date, finite temperatures, probability
0–100 and nonnegative wind speed. Missing/null fields are unavailable, never zero.
All selected samples must succeed for weather to be available; otherwise return
unavailable with an empty array. This deliberately avoids silently presenting
incomplete route coverage. Use no synthetic values or automatic retries.

### Points of interest

Query all route vertices as a polyline corridor of 500 meters. Bound requests:
maximum 500 vertices and maximum route distance 100 km; return unavailable POIs
without a provider call when either bound is exceeded. Do not simplify a long
route and silently omit areas. Route display remains available.

Use one fixed HTTPS Overpass endpoint and a POST request; never interpolate
unvalidated user text. Request node, way and relation centers and tags for:
- tourism=alpine_hut -> mountain_hut
- amenity=drinking_water -> drinking_water
- amenity=shelter -> shelter
- tourism=viewpoint -> viewpoint

When multiple tags match, use the order above. Preserve OSM names, otherwise use
a category label. IDs are osm-{element type}-{id}; deduplicate by ID. Use node
coordinates or way/relation centers. Validate coordinates and filter centers to
within 500 meters of the actual polyline. Centers approximate large objects;
these markers do not establish entrance location, opening hours or water safety.

Require a valid elements array, recognized element types and valid IDs/coordinates
for relevant entries. Malformed relevant entries invalidate the section; unrelated
categories may be ignored. Detect provider error/remark payloads as unavailable.
Reject more than 1,000 returned elements rather than silently truncate. An empty
successful query returns available with an empty items array. Preserve provider
order after deduplication. Display OpenStreetMap contributor attribution.

### Integration and UI

After routing succeeds, start weather and POIs independently in parallel.
Routing failure makes no enrichment calls. Each adapter has an eight-second
end-to-end deadline including body consumption and safe unavailable results for
HTTP, network, timeout, JSON and schema failures. No provider error details or
credentials reach the UI. Increase the mobile deadline from 15 to 25 seconds
for the sequential routing (10s) plus parallel enrichment (8s) budget.

Keep HTTP 200 and the unchanged route when either or both enrichments fail.
Keep warnings empty until the next milestone. Integration logic belongs outside
Express handlers and UI components; inject fetch and clock for deterministic tests.

Display sample locations, selected date, daily maximum temperature, precipitation
probability and wind speed with units. Show separate unavailable messages and
explain unsupported forecast dates. Show available-but-empty POIs distinctly.
Render labeled category markers and names alongside existing endpoints/polyline.
Keep fitting based on the full route. Input changes clear all enrichment with the
plan, and stale responses cannot restore old markers or forecasts.

## Acceptance and verification

Every criterion and failure case is mapped in test-cases.md. Required gates are
npm run verify, Expo dependency compatibility and Android/iOS exports, followed by
recorded live-provider and supported-device cases. Pending checks prevent final
acceptance. No warning rules, hike-summary redesign, LLM suggestions, navigation
or exports are implemented here. Summary/warnings remain planned; LLM
suggestions require a separate specification using actual hike context. Follow the
roadmap priority rule for mandatory Naloga 4 before nonessential UI polish.
