# Walkie – Development Plan

## Development Strategy

Build Walkie incrementally using specification-driven development.

Each milestone must have:
- A written specification
- Implementation tasks
- Acceptance criteria
- Tests or verification steps
- A completion report

Do not implement future milestones before their dependencies are working.

## M0 – Project Specifications

Goal: Establish a clear development foundation.

Tasks:
- Review the project brief.
- Review the product requirements.
- Review the architecture.
- Review the API contract.
- Review agent instructions.
- Identify unresolved decisions.

Done when all core documents are consistent and approved.

## M1 – Project Foundation

Goal: Make the mobile application communicate with the backend.

Tasks:
- Create the Expo mobile project.
- Create the Express TypeScript backend.
- Configure shared TypeScript contracts.
- Add the health endpoint.
- Add a development-only mock hiking plan endpoint.
- Create a basic mobile screen.
- Connect the mobile app to the backend.
- Configure type checking and testing.

Done when a mobile device can fetch and display a valid mock response from the local backend.

## M2 – Route Planning

Goal: Calculate and display real hiking routes.

Tasks:
- Add location selection on the map.
- Add hiking date selection.
- Integrate openrouteservice.
- Normalize route data.
- Draw the route polyline.
- Display route distance and duration.
- Handle routing errors.

Done when a real route can be calculated and displayed on the mobile map.

## M3 – Weather and POI Integration

Goal: Enrich hiking routes with contextual information.

Tasks:
- Integrate Open-Meteo.
- Select representative weather sampling points.
- Integrate Overpass.
- Retrieve nearby POIs.
- Normalize external responses.
- Handle partial service failures.

Done when the route includes available weather information and nearby POIs.

## M4 – Complete Core MVP

Goal: Deliver a working hiking planner.

Tasks:
- Implement documented weather warning rules.
- Build the hiking plan summary.
- Improve loading and error states.
- Add integration tests.
- Verify the main user journey.

Done when users can plan and review a hiking trip from start to finish.

## M5 – Foreground GPS Navigation

Goal: Help users visually follow a planned route.

Tasks:
- Implement foreground location permissions.
- Implement Start Hike and End Hike.
- Display current GPS position.
- Update the position while the application is open.
- Allow recentering.
- Handle unavailable or inaccurate GPS.
- Stop location subscriptions correctly.

Done when foreground navigation works on a physical device.

## M6 – Map Export

Goal: Let users save and print the planned hiking route.

Tasks:
- Verify map image export capabilities and licensing.
- Capture the complete route.
- Generate a readable PDF.
- Include route information and attribution.
- Support saving and sharing.
- Test Android and iOS export.
- Add GPX export if time permits.

Done when the saved PDF contains the complete route and can be opened without internet access.

## M7 – Final Verification

Goal: Prepare a stable demonstration.

Tasks:
- Run automated tests.
- Check TypeScript errors.
- Verify mobile/backend communication.
- Test external service failures.
- Test navigation lifecycle.
- Test exported files.
- Review documentation.

## General Rules

- Complete one milestone at a time.
- Do not add functionality outside the approved scope.
- Use mocked API responses in automated tests.
- Do not hide failed checks.
- Prefer working vertical slices over large unfinished implementations.
- Keep `naloga1`, `naloga2`, and `naloga3` unchanged.

## Mandatory checkpoint verification

Follow [the testing policy](TESTING.md) at every checkpoint. Map each acceptance criterion to a named
test or explicit manual case before implementation; record actual results using
the checkpoint template. A failed or pending required check prevents acceptance.
Never weaken assertions to match implementation output. For 001, fixture-only
criteria are historical and explicitly superseded by 002 real routing.
