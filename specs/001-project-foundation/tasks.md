# Specification 001 – Tasks

## Task 1: Inspect Repository

- [x] Read all project documentation.
- [x] Inspect existing repository structure.
- [x] Identify conflicts or missing requirements.
- [x] Confirm that previous assignments will remain untouched.

## Task 2: Initialize Workspace

- [x] Choose and document a simple workspace configuration.
- [x] Create apps/mobile.
- [x] Create apps/api.
- [x] Create packages/shared.
- [x] Update .gitignore.
- [x] Create example environment configuration.

## Task 3: Backend Foundation

- [x] Initialize Express with TypeScript.
- [x] Implement GET /api/health.
- [x] Implement development-only mock plan endpoint.
- [x] Add request validation.
- [x] Add centralized error handling.
- [x] Add backend tests.

## Task 4: Shared Contracts

- [x] Create shared API types.
- [x] Ensure mobile and backend use the same types.
- [x] Verify coordinate conventions.
- [x] Add contract tests where appropriate.

## Task 5: Mobile Foundation

- [x] Initialize Expo with TypeScript.
- [x] Create the initial screen.
- [x] Configure backend URL.
- [x] Implement API client.
- [x] Add loading and error states.
- [x] Display the development mock response.

## Task 6: Verification

- [x] Run backend type checks.
- [x] Run mobile type checks.
- [x] Run relevant tests.
- [x] Verify health endpoint.
- [ ] Verify mobile-to-backend communication on a supported device or emulator (real HTTP client check passes; device check pending).
- [x] Verify the app handles network failures.

## Task 7: Documentation

- [x] Document installation steps.
- [x] Document development commands.
- [x] Document environment configuration.
- [x] Record test results and limitations.
- [x] Report completion to the user.

## Final Rule

Do not implement routing, weather, POIs, navigation, or PDF export as part of Specification 001.

## Execution notes

See [verification.md](verification.md) for commands and results. Network failure handling is verified by client tests and a stopped-backend check; loading/error rendering still requires the device checklist in `docs/FOUNDATION.md`. This milestone is awaiting device acceptance and user review; Specification 002 has not started.
