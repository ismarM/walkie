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

## Development Status

Specification 001 foundation is implemented. Device acceptance remains required.

See [Foundation development guide](docs/FOUNDATION.md) for installation, configuration, checks, and scope.

The university assignments are separate from the main mobile application implementation.

## Safety

Walkie is an informational hiking assistant and does not guarantee route safety, GPS accuracy, or weather conditions.

Always follow official trail markings and local safety recommendations.

Specification 002 route planning is implemented; see [Route planning guide](docs/ROUTE_PLANNING.md) for current setup and pending acceptance. The foundation guide describes the previous mock milestone.
