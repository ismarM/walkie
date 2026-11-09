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

See [verification.md](verification.md) for historical commands and results. Network
failure handling was verified by client tests and a stopped-backend check; loading
and error rendering still require device checks. Use the current checklist in
[TESTING.md](../../docs/TESTING.md); foundation setup commands are historical.

Current status: Implemented, with detailed device and user acceptance pending.
The original “002 has not started” checkpoint is historical: 002 and 003 are now
implemented, and 002 supersedes mock behavior. See the
[current roadmap](../../docs/DEVELOPMENT_PLAN.md).

## Required tests at each checkpoint

Historical completion above is retained; current behavior follows 002 where noted.
Use ../../docs/TESTING.md and the checkpoint template for actual evidence.

1. Repository/specification review: review required documents and conflicts;
   `git diff --check`; verify assignment directories have no changes.
2. Workspace setup: `npm ci --include=dev`, `npm run typecheck`, Expo dependency check.
3. Backend: `npm run test -w @walkie/api`; assert health, validation, bounded bodies
   and safe errors. Fixture behavior is superseded by 002, not silently re-tested
   as if it were still active.
4. Shared contracts: `npm run test -w @walkie/shared`; assert dates, coordinate
   ranges/order, and response invariants.
5. Mobile: `npm run test -w @walkie/mobile`; test real screen states and client
   errors; manually check native rendering/connectivity using current 002 setup.
6. Verification: `npm run verify`, Expo compatibility check, both native exports,
   and the explicitly recorded device checklist. Pending platform checks stay pending.
7. Documentation: verify commands, links, and reported results against executed
   checks. Do not rewrite historical reports as though new results occurred then.
