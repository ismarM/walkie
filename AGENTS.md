# Walkie – AI Agent Instructions

## Project

Walkie is a mobile hiking planner and basic hiking navigation assistant for Slovenia.

The project uses:
- React Native + Expo + TypeScript
- Node.js + Express + TypeScript
- openrouteservice
- Open-Meteo
- OpenStreetMap / Overpass

## Required Reading

Before making changes, read:

1. `docs/PROJECT_BRIEF.md`
2. `docs/PRD.md`
3. `docs/ARCHITECTURE.md`
4. `docs/API_CONTRACT.md`
5. `docs/DEVELOPMENT_PLAN.md`
6. The specification for the active milestone

## Repository Rules

- Do not modify `naloga1`, `naloga2`, or `naloga3` unless explicitly instructed.
- Keep mobile and backend code separate.
- Store shared contracts in `packages/shared`.
- Do not create unrelated applications or features.
- Do not introduce databases or authentication without approval.
- Never commit API keys, credentials, or local `.env` secrets.
- Do not commit `node_modules` or build artifacts.

## Implementation Rules

1. Read the relevant specification before coding.
2. Inspect existing code before making changes.
3. Prepare a concise implementation plan.
4. Work on one milestone at a time.
5. Implement only approved functionality.
6. Prefer small, reviewable changes.
7. Validate all external inputs.
8. Handle external service errors.
9. Do not fabricate route, weather, or POI data.
10. Keep API integration logic outside UI components.
11. Use shared types and consistent naming.
12. Use TypeScript strict mode.
13. Write code and documentation in English.
14. Do not add dependencies without explaining their purpose.
15. Do not perform destructive Git operations.
16. Do not push to remote repositories without explicit approval.

## Local Environment and Device Runs

Every git worktree has its own `node_modules` and its own ignored `.env` files.
A fresh worktree or a freshly pulled branch is NOT ready to run.

- After creating a worktree, switching branches, or pulling changes to
  `package-lock.json`, run `npm install --include=dev` in the repository root.
- `apps/mobile/.env` must contain the public Firebase/Google sign-in variables
  listed in `docs/auth/F1_SETUP.md`; `apps/api/.env` must contain `ORS_API_KEY`.
  Never print, commit or invent these values. If they are missing, tell the user
  which variable names are missing and where to copy them from; do not edit
  `.env` files unless the user explicitly allows it.
- Before telling the user to test on the iPhone, run
  `EXPO_PUBLIC_API_URL=<tunnel-url> npm run mobile:check` and report its result.
  It checks Node, stale `node_modules`, sign-in configuration (names only) and
  backend health through the given URL.
- Device testing uses the EAS development build, never Expo Go / root `npm run dev`.
  See `docs/testing/DEVICE_RUN.md`.
  The one-command path is `npm run device` (copies missing .env files from the main
  checkout, runs the preflight, starts API + tunnels + Metro and prints the QR).

## Testing

- Follow `docs/TESTING.md` and record verification at every checkpoint.
- Derive assertions from approved specifications; fix implementation failures rather than weakening, skipping, or deleting tests.
- Change expected behavior only with a documented specification correction or approved requirement change; explain harness fixes without weakening assertions.

- Add tests for business logic and transformations.
- Mock external API calls in automated tests.
- Run available type checks and tests.
- Report which commands were executed.
- Never claim a test passed unless it actually passed.

## Mobile Requirements

- Follow the Expo-supported dependency versions.
- Handle loading, empty, and error states.
- Do not expose private API credentials.
- Respect location permissions.
- Stop foreground GPS tracking when navigation ends.
- Background tracking only as specified and approved in `docs/product/F7_LIVE_GPS_NAVIGATION.md` (active hike only, never silent). Nothing else may track in the background.

## API Requirements

- Use documented request and response contracts.
- Validate all API inputs.
- Use timeouts on external requests.
- Preserve GeoJSON coordinate order.
- Support partial availability of weather and POI data.
- Do not silently replace failed API results with fake data.

## Map Export Requirements

- Verify map snapshot behavior on supported platforms.
- Respect map provider attribution and licensing.
- Confirm the complete route is visible before export.
- Do not treat a screenshot as offline interactive navigation.

## Workflow

For each task:

1. Read the specification and related documentation.
2. Identify the files that need changes.
3. Implement the smallest working solution.
4. Add or update tests.
5. Run verification commands.
6. Summarize changes and remaining issues.

## Definition of Done

A task is complete only when:
- Acceptance criteria are satisfied.
- Type checking passes.
- Relevant tests pass.
- Existing functionality remains intact.
- Changes are documented when needed.

## Agent Response Format

At the end of a task, report:

- Implemented changes
- Files changed
- Tests executed and their results
- Known limitations
- Remaining work
- Decisions requiring user approval

If a requirement is ambiguous or conflicts with another document, explain the conflict and request a decision rather than inventing new requirements.
