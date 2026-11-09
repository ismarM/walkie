# Walkie – Smart Hiking Assistant

Walkie is a mobile application for planning and following hiking routes in Slovenia.

The application combines route planning, weather forecasts, and nearby points of interest into a single hiking experience.

## Features

### Core MVP

- Select starting and destination points on a map
- Select a hiking date
- Calculate a hiking route
- Display the route on an interactive map
- View route distance, duration, and available elevation data
- Check weather forecasts along the route
- Discover nearby mountain huts, viewpoints, shelters, and drinking water
- Receive basic informational weather warnings

### Planned Extensions

- Follow a planned route using foreground GPS tracking
- Display the user's current position on the route
- Start and stop a hiking session
- Export a route map as a PDF
- Export routes in GPX format

The initial version will not include offline interactive maps, voice-guided navigation, user accounts, or background GPS tracking.

## Technology Stack

**Mobile**
- React Native
- Expo
- TypeScript
- react-native-maps

**Backend**
- Node.js
- Express
- TypeScript

**External Services**
- openrouteservice – hiking routes
- Open-Meteo – weather forecasts
- OpenStreetMap / Overpass – points of interest

## Architecture

The mobile application communicates with the Walkie REST API.

The backend integrates third-party services and returns normalized data to the mobile application.

External API keys are stored on the backend.

## Repository Structure

- `apps/mobile/` – Expo mobile foundation
- `apps/api/` – Express backend foundation
- `packages/shared/` – Shared TypeScript contracts and validation
- `docs/` – Project documentation
- `specs/` – Feature specifications and implementation tasks
- `naloga1/` – XML and JSON assignment
- `naloga2/` – Web parser assignment
- `naloga3/` – Open data assignment

## Documentation

- [Project Brief](docs/PROJECT_BRIEF.md)
- [Product Requirements](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
- [Agent Instructions](AGENTS.md)

## Running on your phone

Use Node **24.22.2** (`nvm install` and `nvm use`), run `npm ci --include=dev`,
and configure the private backend key in `apps/api/.env`.
With cloudflared and Expo's ngrok helper available, run **`npm run dev`**.
It starts the API, creates the Cloudflare API tunnel, and starts Expo's ngrok tunnel
with the fresh API URL automatically. Scan the QR; no mobile URL editing is needed.
Ctrl+C stops the session. `npm run dev:check` checks the active session's API.
Occupied API/Expo ports are handled automatically by selecting available ports.

See the [development setup guide](docs/ROUTE_PLANNING.md) for prerequisites,
troubleshooting and optional direct LAN/simulator modes.

Route planning, weather forecasts and POIs are implemented. Warnings, navigation,
PDF export and LLM remain planned. The user confirmed the phone setup works; full manual
acceptance on Android and iOS remains outstanding.

## Development Status

Specifications 001, 002 and 003 are implemented. Detailed device acceptance remains required.

See the [route planning guide](docs/ROUTE_PLANNING.md) for current installation and configuration. The [foundation guide](docs/FOUNDATION.md) records the earlier mock milestone.

The university assignments are separate from the main mobile application implementation.

## Safety

Walkie is an informational hiking assistant and does not guarantee route safety, GPS accuracy, or weather conditions.

Always follow official trail markings and local safety recommendations.

Specification 002 route planning is implemented; see [Route planning guide](docs/ROUTE_PLANNING.md) for current setup and pending acceptance. The foundation guide describes the previous mock milestone.

## Verification

Run `npm run verify` from the repository root for type checks, all tests (including
mobile screen tests), and the backend build. See [Testing and checkpoint gates](docs/TESTING.md)
for specification mappings and required manual/device checks. Automated CI runs
on pushes and pull requests; green mocked tests alone do not accept a milestone.
