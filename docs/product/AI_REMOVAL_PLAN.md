# Plan: remove generative AI (Mistral) from the active product

Status: **approved by the user on 2026-12-06. R0 done; F5R implemented as a draft PR (2026-12-07), awaiting the
user's iPhone test.** R0 result: both tags exist on `origin`, and both pass `npm run verify` from clean exports
(`teh-naloga4-llm` 331 tests, `walkie-ai-final` 605 tests, 0 failures). Naloga 4 check (D1): the repository has no
record of the submission commit or grading; the user confirmed that the `teh-naloga4-llm` tag is sufficient.
Implementation details: [F5R spec](F5R_DETERMINISTIC_PREPARATION.md).

**Deviations from the inventory below (implementation decisions):**
- `apps/mobile/src/preparation-api.ts` keeps its name, to keep the diff small. It now holds only the forecast client.
- `scripts/dev-session.mjs` keeps filtering `PREPARATION_MODE` and the AI key names. This is a guard against stale
  local values, not a passthrough. Its tests are unchanged.
- `PreparationPreferencesSchema` stays in `packages/shared/src/preparation.ts`, which now holds the deterministic
  rules. No new module was needed.
- The experience selector was removed from the Preparation panel because no rule uses it. The profile still stores
  experience. This is roadmap milestone **F5R** in
[ROADMAP.md](ROADMAP.md). The inventory was taken at `main` @ `2c59588`.

## Goal

Remove every generative-AI path: the Mistral provider, the mock advice generator, `POST /api/hikes/preparation`, the
AI advice UI and stored advice. Keep all deterministic planning and preparation. Then replace AI equipment advice with
transparent, rule-based clothing and packing suggestions.

**Keep unchanged:** routing (Planner, Create, via points), F4 POI discovery and stops, F5 `computeSchedule`, pace
presets, ETAs, `POST /api/hikes/forecast` (hourly Open-Meteo weather at each ETA plus sunrise and sunset),
`deriveWarnings` and `SCHEDULE_WARNING_TEXT`, `availableMinutes`, `StoredForecast` on saved plans, F5S, F5P, F6, gRPC
catalogue, and the F5P/Home/Route Details visual design.

## 1. Preserve the Naloga 4 implementation

Do this before any removal commit. It needs approval because the tags get pushed to `origin`.

| Proposed tag | Commit | What it preserves |
|---|---|---|
| `teh-naloga4-llm` | `1c7b066` "feat(007): activate Mistral AI hiking preparation" (2026-11-10) | Specification 007 as implemented for the TEH assignment: provider adapter, dynamic prompt, JSON schema, `PreparationDto` deserialization, mobile display |
| `walkie-ai-final` | `2c59588` (current `main`, PR #20 merge) | The last product state with AI: F5 v2 exact-route preparation on top of F1–F6 |

- Use annotated tags. The message records the purpose, the spec path (`specs/007-ai-hiking-preparation/`), and how to
  run the code: `PREPARATION_MODE=mock` needs no key, while `PREPARATION_MODE=mistral` needs `MISTRAL_API_KEY` in
  `apps/api/.env`.
- Commands, after approval:
  `git tag -a teh-naloga4-llm 1c7b066 -m "…"`, `git tag -a walkie-ai-final 2c59588 -m "…"`, then
  `git push origin teh-naloga4-llm walkie-ai-final`.
- Reproducibility check: run `git worktree add` on each tag in a temporary directory, then
  `npm ci --include=dev && npm run verify` (or the scripts present at that commit), then remove the temporary
  worktree. Record the result in the F5R verification record.
- Tags are not moved or deleted afterwards. The spec 007 documents stay in `specs/` as historical evidence and are
  marked "retired from the active product; see tag".

## 2. Inventory of affected code

### API (`apps/api`)

| Item | Action |
|---|---|
| `src/preparation/provider.ts` (Mistral fetch adapter, `api.eu.mistral.ai`), `prompt.ts`, `context.ts`, `mock.ts`, `service.ts` | Delete. `PreparationError` is also used by `forecast/service.ts`, so move a `ForecastError` into `src/forecast/` first. |
| `src/app.ts` lines 9–10 and 35–44 | Remove the preparation route, the Mistral wiring and `preparationOptions`. Keep `/api/hikes/forecast` and its rate limit (30 per minute) and clock injection. |
| `test/preparation-provider.test.ts` | Delete. |
| `test/f5-forecast.test.ts`, `test/fixtures-f5.ts` | Keep. Remove only the preparation cases and fixtures. No assertion on forecast behaviour is weakened. |
| Environment variables `PREPARATION_MODE`, `MISTRAL_API_KEY` | No longer read. They are not in `.env.example`. Users remove them from their local `apps/api/.env` themselves; the agent does not edit `.env`. |
| npm dependencies | **None to remove.** Mistral is called with plain `fetch`, and there is no SDK package. |

### Shared (`packages/shared`)

| Item | Action |
|---|---|
| `src/preparation.ts`: request, context, suggestions, JSON schema, response, `PreparationDto`, `checkSuggestionsAgainstContext`, `expectedNoticeCodes` | Delete. Move `PreparationPreferencesSchema` (experience and `availableMinutes`, still used by warnings, the F5P profile and the plan seed) to a neutral module such as `src/plan-preferences.ts`. |
| `src/hiker-profile.ts` | Import `ExperienceSchema` from the new module. The profile wire format does not change. |
| `src/saved-plan.ts`, `StoredPreparationSchema` with `source: 'mock' \| 'mistral'` | Remove from the schema. `SavedPlanSchema` is a non-strict `z.object`, so old records that contain `preparation` keep parsing, and the field is dropped on the next save. See decision D3. |
| `src/contracts.ts`, `ApiErrorSchema` codes `PREPARATION_*` | Remove `PREPARATION_INVALID_RESPONSE`, `PREPARATION_UNAVAILABLE` and `PREPARATION_TIMEOUT`. Rename `PREPARATION_RATE_LIMITED` to `FORECAST_RATE_LIMITED` (forecast is the only remaining user). For compatibility, the mobile client also accepts the old code from an older API. |
| `test/f5-forecast-preparation.test.ts` | Split it. Keep the forecast and schedule tests and delete the preparation tests. |

### Mobile (`apps/mobile`)

| Item | Action |
|---|---|
| `src/PreparationPanel.tsx` | Keep the panel: it owns schedule, pace, departure, forecast and warnings. Remove the advice state, the "Pripravi/Osveži AI priporočila" button, the cooldown, the AI safety text and stored-advice handling. F5R-b later adds the deterministic checklist here. |
| `src/components/PreparationContent.tsx`, `src/preparation-presentation.ts` | Delete the AI advice rendering. `PreparationDetails` ("Viri in omejitve") mixes AI limitations with source notes, so rewrite it to keep only the forecast, route and pace source notes. |
| `src/preparation-api.ts` | Keep `requestForecast` and rename the module to `forecast-api.ts`. Delete `requestPreparation` and the AI error messages. |
| `src/plan-schedule.ts` | Remove `preparation`, `adviceOutdatedReasons`, `preferencesFingerprint` and the advice parts of `OutdatedReason`. Keep forecast currency. |
| `src/components/CalculatedRouteContext.tsx` lines 42–44, `src/strings.ts:187` | Change the copy: "Odpri AI pripravo" becomes "Odpri pripravo", and remove the AI wording. |
| Comments in `use-route-draft.ts`, `use-planning-session.ts`, `use-route-preview.ts`, `route-details-demo.ts`, `favorites.ts`, `RouteDetailsScreen.tsx` | Remove the AI references from the comments. |
| Navigation: `preparation` screen (`App.tsx`, `navigation.ts`, `WalkieNavigator.tsx`, `HomeNavigation.tsx`) | Keep it. The screen still shows schedule, weather and warnings, and the route name stays `preparation`. |
| Tests: `Preparation.ui.test.tsx`, `preparation-api.test.ts`, `preparation-presentation.test.ts`, `preparation-fixtures.ts`, `plan-schedule.test.ts`, plus AI cases in `App.ui.test.tsx`, `CreateRoute*.ui.test.tsx`, `RouteDetailsScreen.ui.test.tsx`, `NavigationPreview.ui.test.tsx`, `navigation.test.ts`, `PlaceSearch.ui.test.tsx`, `RouteFigures.ui.test.tsx` | Delete the tests for AI behaviour. Keep or adapt the tests for forecast, schedule, warnings and navigation. Add a test that a legacy saved plan containing `preparation` still opens. |

### Scripts and configuration

| Item | Action |
|---|---|
| `scripts/dev-session.mjs` lines 11 and 17 | Remove the `PREPARATION_MODE` passthrough. Keep `MISTRAL` and the other AI key names in the secret filter as a defensive guard, so a stray key never reaches the mobile bundle. |
| `scripts/test/dev-session.test.mjs` | Adjust the `PREPARATION_MODE` cases. |
| `.github/workflows/verify.yml` | No AI step exists, so no change. |
| Firestore rules | Plans are stored as validated serialized payloads, and the rules do not mention preparation, so no change and no redeploy. |

### Documentation

| Document | Action |
|---|---|
| `docs/API_CONTRACT.md` | Remove the `/api/hikes/preparation` section and the Spec 007 integration notes. Document the forecast error codes. |
| `docs/ARCHITECTURE.md` | Update the F5 paragraph and the providers list, which currently say "optional Mistral". |
| `docs/product/F5_SMART_PREPARATION.md`, `docs/testing/F5_VERIFICATION.md` | Mark the AI parts as retired in F5R and point to the tag. |
| `docs/DEVELOPMENT_PLAN.md` Phase F, `README.md` Naloga 4 row | Change to "Implemented (spec 007); preserved at tag `teh-naloga4-llm`; retired from the product". |
| `docs/ROUTE_PLANNING.md`, `docs/testing/DEVICE_RUN.md`, `docs/TESTING.md`, `docs/auth/F1_SETUP.md` | Remove the `PREPARATION_MODE` and Mistral setup steps. |
| `specs/007-ai-hiking-preparation/*` | Keep as history and add a "retired" banner. |
| Historical checkpoint records (`docs/testing/*`, `docs/design/*`) | Leave unchanged. They are evidence of their time. |

## 3. Sequence (F5R, one feature PR with the deterministic rules)

1. R0 tags pushed and verified (§1).
2. Shared: extract preferences and forecast error codes, then delete `preparation.ts` and `StoredPreparationSchema`.
3. API: extract `ForecastError`, then delete `src/preparation/` and the route.
4. Mobile: strip advice from the panel and state, update copy, rename the forecast client.
5. Scripts and documentation as in §2.
6. Verify: `npm run verify`, `npm run test:rules`. Run
   `grep -riE 'mistral|PREPARATION_MODE|requestPreparation|StoredPreparation'` and expect hits only in history, specs
   and the secret filter. Then an iPhone check: plan, forecast, save, reopen an old plan that has stored advice, all
   with no AI environment variables.

The deterministic clothing and packing checklist ships in the same PR (user decision). See the
[roadmap](ROADMAP.md#f5r--preparation-without-ai).

## 4. Risks

- **Assignment evidence.** Removing AI from `main` could affect Naloga 4 grading if the instructor checks `main`.
  The R0 tag mitigates this. Confirm that the assignment is graded or closed (decision D1).
- **Saved plans with stored advice.** The advice disappears from the UI and is dropped on the next save. An older dev
  build that is still installed could re-add it, which is harmless because it is ignored.
- **No feature gap.** Removal and the deterministic checklist ship together in one PR.

## 5. Recorded decisions (2026-12-06)

- **D1.** Before AI is removed, check the Naloga 4 submission requirements and evidence. If grading still depends on
  `main`, stop and report.
- **D2.** Tags approved: `teh-naloga4-llm` → `1c7b066` and `walkie-ai-final` → `2c59588`, pushed to `origin`.
- **D3.** Existing saved plans remain compatible. Stored advice is ignored and dropped on the next save.
- **D4.** One feature PR, opened as a draft and not merged before the user's iPhone test.
- **D5.** Rename to `FORECAST_RATE_LIMITED`, with the mobile client still accepting the old code.
