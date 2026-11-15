# Walkie – Smart Hiking Assistant

Walkie is a mobile application for planning and following hiking routes in Slovenia.

The application combines route planning, weather forecasts, and nearby points of interest into a single hiking experience.

## Features

### Implemented (specifications 001–003)

- Select starting and destination points on a map
- Select a hiking date
- Calculate a hiking route
- Display the route on an interactive map
- View route distance, duration, and available elevation data
- Check weather forecasts along the route
- Discover nearby mountain huts, viewpoints, shelters, and drinking water

### Catalogue RPC (specification 008)

Explicit online catalogue load, search, details and server streaming are implemented.
See the [TEH Assignment 5 guide and demonstration](specs/008-grpc-catalogue/spec.md).
The transport is binary gRPC-Web; instructor protocol acceptance remains unconfirmed.

### Planned functionality

- Generate basic informational weather warnings
- Add the mandatory Naloga 4 LLM integration (scope and provider pending)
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

The mobile application uses the Walkie REST API for planning/preparation and binary
gRPC-Web for its explicit online catalogue actions.

The backend integrates third-party services and returns normalized data to the mobile application.

External API keys are stored on the backend.

## Repository Structure

- `apps/mobile/` – Expo mobile application
- `apps/api/` – Express integration backend
- `packages/shared/` – Shared TypeScript contracts and validation
- `docs/` – Project documentation
- `specs/` – Feature specifications and implementation tasks
- `naloga1/` – XML and JSON assignment
- `naloga2/` – Web parser assignment
- `naloga3/` – Open data assignment

## Documentation

| Document | Responsibility |
|---|---|
| [README](README.md) | Project entry point, current status and navigation |
| [Project Brief](docs/PROJECT_BRIEF.md) | Vision and scope |
| [Product Requirements](docs/PRD.md) | Functional and nonfunctional requirements |
| [Architecture](docs/ARCHITECTURE.md) | Architecture and data flow |
| [Development Plan](docs/DEVELOPMENT_PLAN.md) | Authoritative roadmap, milestone status and priorities |
| [API Contract](docs/API_CONTRACT.md) | Request, response and error contracts |
| [Testing](docs/TESTING.md) | Testing strategy and checkpoint gates |
| [Design references](docs/design/README.md) | Design references and future UI rules |
| [Specifications](specs/) | Draft or approved feature scope, tasks and verification evidence |
| [Agent Instructions](AGENTS.md) | Repository working rules |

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

## Development Status

Specifications 001–003 are **Implemented**, with passing automated checks recorded;
formal device/live-provider acceptance remains pending. The user's successful
phone report is partial confirmation, not completion of all acceptance cases.
003 manual checks D1–D5 remain pending. See the [milestone status and roadmap](docs/DEVELOPMENT_PLAN.md).
Weather warning generation, navigation, exports and LLM integration remain planned.

Use the [route planning guide](docs/ROUTE_PLANNING.md) for current setup. The
[foundation guide](docs/FOUNDATION.md) is historical Specification 001 setup;
its mock endpoint and installation instructions do not describe the current app.

## University assignments

`nalogaN/` directories hold university-specific evidence, separate from the mobile
application. Their data-processing work relates to Walkie's hiking and destination
context; these deliverables are not current mobile integrations. Status below
records implementation presence, not instructor acceptance.

| Assignment | Status | Existing deliverable / relationship to Walkie |
|---|---|---|
| Naloga 1 — XML/JSON processing | Implemented | [Parser](naloga1/src/index.ts), [XML](naloga1/filtrirano.xml) and [JSON](naloga1/filtrirano.json): linked and filtered trail, weather and POI data |
| Naloga 2 — Mountain data parsing | Implemented | [Guide](naloga2/README.md) and [dataset](naloga2/data/mountain_peaks.json): Slovenian mountain destination data |
| Naloga 3 — Dynamic SURS/PC-Axis integration | Implemented | [Guide](naloga3/README.md): tourism statistics, including mountain municipalities; not hiking conditions |
| Naloga 4 — LLM integration | Mandatory; planned, not implemented | No approved implementation scope or provider; see [Phase F](docs/DEVELOPMENT_PLAN.md#phase-f--mandatory-llm-integration-naloga-4) |
| Naloga 5 — gRPC catalogue | Implemented; user-confirmed iPhone demo, final verification recorded separately | [Assignment guide, four RPC methods and demonstration](specs/008-grpc-catalogue/spec.md); binary gRPC-Web, instructor protocol acceptance pending |

Naloga 4 requires dynamic retrieval from an LLM provider, prompts built from user
input or changing context (not static prompts only), structured JSON output,
deserialization and programmatic processing through an appropriate model/schema,
and meaningful display/use in the application. Submission is on GitHub within one
week after the exercise presentation; the exact deadline is unknown.

The proposed feature is an AI hiking preparation assistant using the selected
route, date, optional user preferences and real route/weather/POI context. This is
not approved implementation scope. Confirm with the instructor whether Expo/React
Native satisfies “spletna aplikacija”; scope, provider and deadline also remain open.
No LLM specification or `naloga4/` deliverable exists yet.

## Safety

Walkie is an informational hiking assistant and does not guarantee route safety, GPS accuracy, or weather conditions.

Always follow official trail markings and local safety recommendations.

## Verification

Run `npm run verify` from the repository root for type checks, all tests (including
mobile screen tests), and the backend build. See [Testing and checkpoint gates](docs/TESTING.md)
for specification mappings and required manual/device checks. Automated CI runs
on pushes and pull requests; green mocked tests alone do not accept a milestone.
