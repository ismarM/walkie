# Walkie – Product Requirements Document

> **Historical MVP PRD.** Product scope is now set by the [project brief](PROJECT_BRIEF.md) (Direction 2.0) and the
> [roadmap](product/ROADMAP.md). Each new milestone has its own specification under `docs/product/`. FR-07
> recommendations are to be deterministic rules (F5R), not generative AI.

## 1. Scope

Walkie consists of a React Native mobile client and a Node.js integration backend.

The project is divided into a core MVP and two planned extensions: foreground GPS navigation and PDF export.

## 2. Core Functional Requirements

### FR-01: Select Locations

The user can select a starting point and a destination on the map.

Acceptance criteria:
- Both locations are represented by valid latitude and longitude values.
- The user can replace either selected location.
- Planning is disabled until both locations are selected.
- The map visually distinguishes the start and destination.

### FR-02: Select Hiking Date

The user can choose the date of the hike.

Acceptance criteria:
- Dates use the YYYY-MM-DD format.
- The application validates the selected date.
- Unsupported weather forecast dates are handled without inventing data.

### FR-03: Calculate Hiking Route

The backend calculates a route using openrouteservice with the `foot-hiking` profile.

Required information:
- Route geometry
- Distance in meters
- Estimated duration in seconds
- Elevation gain when available

Acceptance criteria:
- A successful request returns a valid route.
- The application handles missing or unavailable routes.
- The API key remains on the backend.
- Route geometry follows GeoJSON coordinate conventions.

### FR-04: Display Route

The mobile application displays the route using a map.

Acceptance criteria:
- Route polyline is visible.
- Start and end markers are visible.
- Users can zoom and pan.
- The map can fit the entire route.
- The interface displays distance and estimated duration.

### FR-05: Weather Integration

The backend retrieves weather forecasts from Open-Meteo for representative points along the route.

Relevant data:
- Temperature
- Precipitation probability
- Wind speed
- Forecast date or time

Acceptance criteria:
- Available weather information is displayed.
- Unsupported forecast dates are reported.
- Missing weather data does not prevent route display.
- Weather information is identified as a forecast.

### FR-06: Points of Interest

The backend retrieves relevant objects from OpenStreetMap through Overpass.

Supported categories:
- Mountain huts
- Drinking water
- Shelters
- Viewpoints

Acceptance criteria:
- POIs can be displayed as map markers.
- POIs are associated with the planned route.
- Names and available metadata are displayed.
- Missing or unavailable POI data does not prevent route display.

### FR-07: Recommendations and Warnings

The application presents basic informational warnings based on available weather data.

Acceptance criteria:
- Warning rules and thresholds are documented and tested.
- Missing data does not trigger fabricated warnings.
- Warnings never claim that a route is guaranteed safe.

### FR-08: Hiking Plan Summary

The final plan displays:
- Route map
- Start and destination
- Distance
- Estimated duration
- Elevation information when available
- Weather information
- Points of interest
- Informational warnings

## 3. Navigation Extension Requirements

### FR-09: Foreground GPS Navigation

After planning a route, users can start a hiking session.

Acceptance criteria:
- "Start Hike" requests foreground location permission.
- The user's current position updates while the application is foregrounded.
- The planned route remains visible.
- The user can recenter the map.
- "End Hike" stops the location subscription.
- Permission denial and unavailable GPS are handled gracefully.
- The application does not claim to support background tracking.

Out of scope:
- Automatic rerouting
- Voice guidance
- Off-route alerting in the initial navigation implementation
- Background tracking

## 4. Export Extension Requirements

### FR-10: PDF Map Export

After planning a route, users can export a PDF.

Acceptance criteria:
- The PDF includes a readable map with the complete planned route.
- Start and destination are visible.
- Distance and estimated duration are displayed.
- Source attribution is preserved.
- The PDF can be saved or shared.
- The exported document can be viewed without internet after saving.
- The application handles unavailable map imagery gracefully.

### FR-11: GPX Export (Optional)

Users may export the planned route as a GPX file.

Acceptance criteria:
- Exported coordinates follow the GPX format.
- The file can be opened in a compatible GPX viewer.
- No internet connection is needed to read the saved GPX file.

## 5. Non-Functional Requirements

### Quality

- TypeScript strict mode
- Consistent shared API contracts
- Input validation
- Graceful error handling
- Loading and empty states
- Unit tests for data transformations
- Tests for important API behavior

### Security

- No secrets in mobile application code
- Secrets stored in backend environment variables
- No committed `.env` files containing credentials
- Validate all user-provided coordinates and dates
- Apply timeouts and bounded queries to external requests

### Performance

- Avoid unnecessary API calls
- Use appropriate request timeouts
- Apply caching where safe and necessary
- Limit Overpass query regions and complexity
- Avoid excessive foreground GPS updates

### Accessibility

- Readable text
- Clear button labels
- Touch-friendly controls
- Clear feedback for errors and loading

## 6. Testing Requirements

- Type checking must pass.
- Unit tests must not depend on live third-party APIs.
- Mock or fixture-based integration tests are required.
- Main mobile workflows must be verified manually on a supported device.
- GPS and PDF features require device-level verification.

## 7. Definition of Done

A feature is complete when:
- Its acceptance criteria are satisfied.
- Relevant tests pass.
- Type checking passes.
- Errors are handled.
- Documentation is updated.
- No unrelated features were introduced.

## Checkpoint evidence

Every acceptance criterion must have a named automated test or explicit manual
case, as mapped in [docs/TESTING.md](TESTING.md). Failures must be fixed against
the approved behavior; assertions must not be weakened to match current code.
Record actual results at every checkpoint and keep pending device/live-service
checks distinct from passing mocked tests. Future FR-05 through FR-11 require
these tests when implemented; documenting their test plan does not implement them.
