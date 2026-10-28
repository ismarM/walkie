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
