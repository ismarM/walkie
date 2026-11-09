# Specification 001 – Project Foundation

Status: Implemented; automated verification recorded, detailed device acceptance
pending. See [verification evidence](verification.md) and the
[current roadmap](../../docs/DEVELOPMENT_PLAN.md).

The scope below is historical foundation scope. Specification 002 superseded its
mock endpoint and screen behavior; do not restore those behaviors. Later routing,
weather and POI integrations do not retroactively complete 001's manual acceptance.

## Goal

Create the initial Walkie application structure and establish communication between the Expo mobile app and the Express backend.

## Scope

Implement:
- Expo mobile application
- Express TypeScript backend
- Shared TypeScript contracts
- Basic health endpoint
- Development-only mock hiking plan
- Basic mobile screen
- Mobile-to-backend communication
- Type checking and test setup

## Out of Scope

Do not implement:
- Real route calculations
- Weather API integration
- Overpass integration
- GPS tracking
- PDF export
- Authentication
- Database
- Cloud deployment

## Technical Requirements

### Mobile

- React Native with Expo
- TypeScript strict mode
- One basic screen
- Button to request a development hiking plan
- Loading, success, and error states
- Configurable backend URL

### Backend

- Node.js
- Express
- TypeScript strict mode
- GET /api/health
- POST /api/hikes/plan with development fixture
- Request validation
- Consistent JSON responses

The fixture must be clearly identified as mock data and must not be silently used as a production fallback.

### Shared

Create shared TypeScript types corresponding to the approved API contract.

Choose a compatible workspace setup without introducing unnecessary tooling.

## Acceptance Criteria

1. The mobile application starts successfully.
2. The backend starts successfully.
3. GET /api/health returns HTTP 200.
4. The mobile app can communicate with the backend.
5. The mobile app can display a mock hiking plan.
6. Loading and failure states work.
7. TypeScript checks pass.
8. Relevant tests pass.
9. No real external API keys are required.
10. Existing assignment directories remain unchanged.

## Verification

- Run backend type checks.
- Run mobile type checks.
- Run backend tests.
- Start the backend.
- Start the Expo application.
- Verify connectivity on a supported device or emulator.
- Verify the app handles an unavailable backend.

## Completion Report

The agent must document:
- Files created or modified
- Verification commands
- Test results
- Known limitations
- Any unresolved decisions

## Completion Boundary

Do not begin Specification 002 until this milestone is reviewed and approved.

## Mandatory checkpoint verification

Follow [the testing policy](../../docs/TESTING.md) at every checkpoint. Map each acceptance criterion to a named
test or explicit manual case before implementation; record actual results using
the checkpoint template. A failed or pending required check prevents acceptance.
Never weaken assertions to match implementation output. For 001, fixture-only
criteria are historical and explicitly superseded by 002 real routing.
