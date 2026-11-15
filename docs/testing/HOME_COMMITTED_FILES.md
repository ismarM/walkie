# Home finalization — exact committed files

Date: 2026-11-15. Branch: `feat/home-screen-redesign`.
Base: `87f527c` (Phase 2B checkpoint and handoff).

## Dependency alignment — `ba0a574`

- `apps/mobile/package.json`
- `package-lock.json`

## Approved Home implementation, regression tests and records

The following files comprise the second finalization commit. Historical Phase 1,
1B and 1C work is preserved together because navigation, card presentation and
regressions share the same files. See the branch log for the final commit ID.

- `apps/api/test/routing.test.ts`
- `apps/mobile/App.tsx`
- `apps/mobile/assets/hero-shade.png`
- `apps/mobile/assets/routes/README.md`
- `apps/mobile/assets/routes/lovrenska-jezera.jpg`
- `apps/mobile/assets/routes/ojstrica.jpg`
- `apps/mobile/assets/routes/piramida.jpg`
- `apps/mobile/assets/routes/storzic.jpg`
- `apps/mobile/src/components/DifficultyBadge.tsx`
- `apps/mobile/src/components/HikingResults.tsx`
- `apps/mobile/src/components/HomeNavigation.tsx`
- `apps/mobile/src/components/HomeRouteCard.tsx`
- `apps/mobile/src/components/RouteSummary.tsx`
- `apps/mobile/src/components/ui.tsx`
- `apps/mobile/src/favorite-storage.ts`
- `apps/mobile/src/favorites.ts`
- `apps/mobile/src/home-routes.ts`
- `apps/mobile/src/planning.ts`
- `apps/mobile/src/screens/HomeScreen.tsx`
- `apps/mobile/src/strings.ts`
- `apps/mobile/src/use-favorites.ts`
- `apps/mobile/test/App.ui.test.tsx`
- `apps/mobile/test/HomeScreen.ui.test.tsx`
- `apps/mobile/test/favorites.test.ts`
- `apps/mobile/test/home-routes.test.ts`
- `apps/mobile/test/planning.test.ts`
- `docs/DEVELOPMENT_PLAN.md`
- `docs/design/HOME_SCREEN_PLAN.md`
- `docs/design/NAVIGATION_ROUTE_DETAILS_HANDOFF.md`
- `docs/design/README.md`
- `docs/testing/HOME_COMMITTED_FILES.md`
- `docs/testing/HOME_ROUTE_DATA_REVIEW.md`
- `docs/testing/UI_REDESIGN.md`

No environment files, credentials, node_modules, exports or build artifacts are included.
