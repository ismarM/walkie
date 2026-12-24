# UI1 "Moje poti" verification (2026-12-24)

Specification: [UI1_MOJE_POTI.md](../product/UI1_MOJE_POTI.md). Status: automated checks pass; **iPhone check pending**.

## Commands run (branch `feat/moje-poti`)

The steps of `npm run verify` were run separately, some at the same time, with the same result as one run.

| Command | Result |
|---|---|
| `grpc:check`, `trails:check`, `catalogue:check`, `typecheck`, `build:api` | pass |
| `test:dev` | 43 passed |
| `@walkie/shared` tests | 410 passed |
| `@walkie/api` tests | 116 passed |
| mobile unit tests | 190 passed |
| mobile UI tests | 272 passed (258 before UI1) |
| `npm run test:rules` | not run: no Firestore field or rule changed |
| `npm run mobile:check` | fails in this worktree: no `apps/mobile/.env` and no tunnel URL; `npm run device` provides both |

## Acceptance criteria

| # | Evidence |
|---|---|
| AC1 | `navigation.test.ts`, `MyRoutes.ui` (tab, "Nova pot", kept tab, Profile), `App.ui` |
| AC2 | `ui1-my-routes.test.ts` (dated, undated, past, same day, midnight in Ljubljana), `MyRoutes.ui` |
| AC3 | `MyRoutes.ui` (open, start, delete, confirmations), `CreateRoute.ui`, `TrailPlan.ui` |
| AC4 | `ui1-my-routes.test.ts`, `MyRoutes.ui` |
| AC5 | `Hike.ui` (open, delete one, delete all), `MyRoutes.ui` |
| AC6 | `MyRoutes.ui` |
| AC7 | `SavedPlans.ui`, `SavedPlansEditing.ui`, `PackingProgress.ui` (moved to the Planner's save card) |
| AC8 | `MyRoutes.ui` (loading, empty, offline, conflict, unreadable copy, failed hike read) |
| AC9 | `ui1-my-routes.test.ts`, `MyRoutes.ui` (records seeded in the stored F2 and F7 formats) |

## Changed expectations

Only where the specification changes the behaviour:
- Tests reach the Planner through Details or "Poti" → "Nova pot" (`test/planner-entry.ts`), because the middle tab opens "Moje poti".
- Revision numbers are no longer shown in the list. The tests read them from the store or from the Planner and Create.
- Android Back from the first Planner visit passes through Details, because that visit starts there.

## Small changes beyond the list in the specification

- Back in Raziskuj returns to the previous screen ("Moje poti" or Home) instead of always Home.
- "Poskusi znova" also reads the on-device copy again after a failed read. Before, only restarting the app did.
- An empty list appears only after the account was read at least once, so a new phone does not claim there are no plans.

## iPhone steps (`npm run device`, EAS development build)

1. Tap "Poti". Check the next hike card, the order of the other plans, and the route drawings.
2. Open a plan, then use "…" to start a hike (cancel it) and to delete a test plan.
3. In the Planner, calculate a route and save it. Change the name, then try "Shrani spremembe" and "Shrani kot kopijo".
4. "Opravljeni": check the totals, open a hike, change the year if there is more than one.
5. "Shranjene": open a route, go back, remove one with the heart.
6. Turn on airplane mode, wait up to a minute, check the message and "Poskusi znova".
7. Set the largest text size and check that nothing is cut off. With VoiceOver, check the tabs, "…" and the heart.
