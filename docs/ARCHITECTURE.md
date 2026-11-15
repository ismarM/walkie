# Walkie – System Architecture

## 1. Overview

Walkie uses a mobile client and a dedicated integration backend.

```text
React Native Mobile App
          |
          | HTTPS / REST / JSON
          v
    Walkie Backend
     Node.js + Express
          |
    +-----+------+------+
    |            |      |
openrouteservice |   Overpass API
             Open-Meteo
```

## 2. Repository Architecture

```text
apps/
  mobile/          React Native + Expo application
  api/             Express backend

packages/
  shared/          Shared TypeScript contracts
```

The existing university assignment directories must remain separate from the production application.

## 3. Mobile Application Responsibilities

The mobile application is responsible for:

- Rendering screens
- Selecting map locations
- Selecting hiking dates
- Requesting hiking plans
- Displaying routes and POIs
- Showing weather and warnings
- Managing loading and error states
- Managing foreground GPS tracking
- Exporting maps and route files

The mobile application must not communicate directly with services that require private backend credentials.

## 4. Backend Responsibilities

The backend is responsible for:

- Validating requests
- Calculating routes through openrouteservice
- Retrieving weather information through Open-Meteo
- Retrieving nearby POIs through Overpass
- Normalizing third-party responses
- Generating informational warnings
- Returning consistent JSON responses

## 5. External Service Modules

Separate backend adapters should be created for:

- `routing` – openrouteservice
- `weather` – Open-Meteo
- `pois` – Overpass API

External service code must be isolated from Express route handlers.

External responses must be validated before normalization.

## 6. Route Planning Flow

1. The user selects two points and a date.
2. The mobile app sends a request to the Walkie backend.
3. The backend validates the request.
4. The backend calculates the hiking route.
5. If routing succeeds, the backend requests weather and POI information.
6. The backend normalizes the results.
7. The backend generates available informational warnings.
8. The mobile app displays the result.

A routing failure prevents the plan from being created.

A weather or POI failure must not invalidate an otherwise successful route.

## 7. Coordinates

Internal geographic points use:

```text
latitude: number
longitude: number
```

GeoJSON route geometry uses:

```text
[longitude, latitude]
```

Coordinate conversion must be explicit and tested.

## 8. Navigation Architecture

Foreground GPS tracking runs on the mobile device.

The navigation feature uses:
- Expo Location
- The existing route geometry
- Foreground location permissions
- A location subscription

Navigation does not require a continuous connection to the Walkie backend.

However, live map imagery may require internet access.

The initial navigation implementation must not provide background tracking or automatic rerouting.

## 9. PDF Export Architecture

PDF export is performed by the mobile application.

Potential components:
- React Native map snapshot
- expo-print
- expo-sharing

The implementation must be tested on Android and iOS.

A valid PDF must not be generated until the route image is ready and the complete route is visible.

Map data attribution and provider restrictions must be respected.

If the map provider does not permit the required export, an appropriately licensed alternative must be evaluated before implementation.

## 10. Data Persistence

No database is required for the initial MVP.

The application can maintain the active hiking plan in memory.

Persistent accounts, saved routes, and hiking history are outside the current scope.

## 11. Testing Architecture

- Unit tests for validation and transformations
- Mocked external API responses
- Backend integration tests
- Mobile component tests where practical
- Manual device testing for maps, GPS, and PDF export

Automated tests must not require live openrouteservice, Open-Meteo, or Overpass connections.

## 12. API Configuration

The backend reads secrets from environment variables.

Create an `.env.example` file with placeholder values.

Never commit actual API keys.

## 13. Dependency Policy

Use compatible Expo-supported versions of native libraries.

Do not install unrelated libraries or introduce additional frameworks without a documented reason.

## UI navigation and session ownership — M2A

React Navigation 7 owns screen history through its built-in StackRouter and
NavigationContainer. The approved two-control bottom bar selects Home/Planner
roots. A retained session host preserves Planner's native map and revision-keyed
Preparation even when their navigation entries are popped. No custom routing
reducer or Expo Router is introduced. Transitions remain immediate.

Planning inputs/results/request ownership live in usePlanningSession above the
navigator. PlannerScreen owns its retained native map ref/readiness/fitting.
Preparation's existing local state is retained independently of route membership;
only plan invalidation/replanning disposes its revision boundary. FavoritesProvider
owns the single device-local favorites store for Home and future Details.

Published Route Details is distinct from generated Planner results. Its routeId
contract was reserved in M2A and is implemented by M2B. Future 3D navigation,
Firebase accounts and gRPC need their own approved specifications. See the
[M2A design and acceptance mapping](design/NAVIGATION_ROUTE_DETAILS_PLAN.md) and
[checkpoint evidence](testing/NAVIGATION_ROUTE_DETAILS.md).

## Published Route Details — M2B

Home selections open routeDetails({routeId}) without editing planning state.
RouteDetailsScreen resolves the local catalogue through route-details.ts and shares
favorites and licensed imagery with Home. Published geometry/waypoints remain
explicitly unavailable. Generated ORS geometry/POIs are never shown as published
traces or ordered itinerary points. No new backend/shared wire contract is needed.

Planner handoff is explicit. Supported presets validate coordinates, preserve the
entered date and require native confirmation before replacing nonempty input/plan
state. A matching selected preset resumes the same session; unsupported presets
open manual planning with a notice and preserve existing work. Confirmation verifies
its captured selection against the current revision/inputs and active Details ID.

Only an explicitly associated completed plan with matching route ID, input snapshot
and valid revision can expose calculated forecasts or open Preparation. Forecasts
retain their date, sample coordinates, daily-maximum semantics and Open-Meteo source.
Preparation navigation is explicit and never generates. See the [M2B scope and test
mapping](design/ROUTE_DETAILS_M2B_PLAN.md) and [checkpoint](testing/ROUTE_DETAILS_M2B.md).

## Catalogue RPC — M3B

The existing API origin also serves binary gRPC-Web using Connect's Express adapter.
`apps/api/src/catalogue/service.ts` owns validation, lookup and search without
transport imports; `transport.ts` maps protobuf/domain records and safe RPC errors.
The authoritative sourced records/search live in `packages/shared/src/catalogue.ts`;
Home continues to use that same bundled module immediately. Licensed assets stay
mobile-local. No catalogue database, parallel record set or new provider is added.

The four-method protobuf is [here](../packages/shared/proto/walkie/spike/v1/catalogue.proto).
Its historical spike namespace is retained for compatibility. Generated source is
checked for drift by `npm run grpc:check`, included in `npm run verify` and therefore
existing CI. The mobile catalogue uses Connect-ES with expo/fetch through the
same Cloudflare API tunnel; the user confirms successful physical-iPhone
four-method catalogue functionality. M3D finalization is authorized. Planning/preparation REST, session and
navigation ownership remain unchanged. [M3B scope](../specs/008-grpc-catalogue/M3B.md).

## Mobile catalogue — M3C (main iPhone functionality user-confirmed)

Expanded Home lists link to a retained Poti s spleta destination. All remote calls
are explicit: load, submitted search, progressive load, and online-card selection
for details. Bundled Home remains the offline default. Catalogue adapters own
binary gRPC-Web/expo-fetch; a request hook owns aborts, duplicate in-flight guards,
obsolete-response protection and background/hidden-screen cleanup. Navigation carries
only route ID and an optional server-source discriminator. Validated remote Details
use the existing presentation; local data is shown after remote failure only through
an explicit labelled choice. Planner/Preparation sessions are independent and retain
their previous ownership. [Files, tests and device checklist](../specs/008-grpc-catalogue/M3C.md).

M3D removes the temporary feasibility panel/flag after user confirmation, migrating
its regressions to CatalogueRegression.ui.test.tsx. [TEH submission guide](../specs/008-grpc-catalogue/spec.md).
Instructor acceptance of gRPC-Web remains unconfirmed; no native HTTP/2 gRPC claim.
