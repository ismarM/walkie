# F5R verification — preparation without AI

Checkpoint: 2026-12-07, branch `feat/f5r-deterministic-preparation` (stacked on `docs/direction-2-0`, PR #21).
Spec: [F5R](../product/F5R_DETERMINISTIC_PREPARATION.md). Status: **Implemented; automated checks pass; iPhone review
pending. Must not be merged before the user's device test.**

## R0 — Naloga 4 preservation (before any removal)

| Check | Result |
|---|---|
| Tags created (annotated) | `teh-naloga4-llm` → `1c7b066` ("feat(007): activate Mistral AI hiking preparation"), `walkie-ai-final` → `2c59588` (PR #20 merge, main before F5R) |
| Intended states | Both commits contain `apps/api/src/preparation/{provider,prompt,context,mock,service}.ts`. `1c7b066` is an ancestor of `main`. |
| Reproducibility | `git archive <tag>` into an empty temp directory, then `npm ci --include=dev && npm run verify` on Node 24.22.2 (matches `.nvmrc`). **`teh-naloga4-llm`: exit 0, 331 tests, 0 failures**, the same count recorded in spec 007's verification. **`walkie-ai-final`: exit 0, 605 tests, 0 failures** (43 tooling, 168 API, 102 mobile unit, 219 mobile UI, 73 shared). Temp directories removed afterwards. |
| Pushed | `git push origin teh-naloga4-llm walkie-ai-final`; `git ls-remote` confirms both tags and their peeled commits. |
| Naloga 4 grading (D1) | The repository has no record of the submission commit or grading (README: "submission on GitHub … exact deadline unknown"). The user was asked and answered: **the tag is enough**. |

## Automated checks (F5R branch)

Baseline on the same branch before any change: `npm run verify` exit 0, 605 tests, 0 failures.

| Command | Result |
|---|---|
| `npm run verify` (grpc:check, trails:check, typecheck in three workspaces, dev-script tests, all workspace tests, API build) | **exit 0. 482 tests, 0 failures:** 43 tooling, 101 API, 81 mobile unit, 177 mobile UI, 80 shared |
| `EXPO_NO_DOTENV=1 npx expo install --check` (apps/mobile) | **passed**: "Dependencies are up to date" |
| `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios` (temp output dir, removed afterwards) | **passed** for both platforms |
| `git grep -iE "PREPARATION_MODE\|mistral\|requestPreparation\|StoredPreparation\|PreparationDto" -- apps packages scripts` | Only the dev-launcher secret filter, comments that record the removal, and tests asserting absence or legacy compatibility |
| `npm run test:rules` | Not run. Firestore rules and the stored record format for rules are unchanged. |
| `EXPO_PUBLIC_API_URL=<unreachable> npm run mobile:check` | Node OK and dependencies OK. **FAIL:** this worktree has no `apps/mobile/.env` (sign-in names missing) and no backend was running. Expected; `npm run device` copies the `.env` files from the main checkout and starts the backend. |

The test count change (605 → 482) is from removing tests whose subject no longer exists: the AI provider, prompt,
mock, usage guard, AI request transport, advice rendering, generation, pending/late advice, cooldown, and advice
deduplication. Tests of behaviour that still exists were kept or adapted to the deterministic checklist:
navigation, retained state, ticks and reasons across tabs and back, accessibility targets, forecast transport bounds
and errors, and legacy saved plans. New tests:
- `packages/shared/test/f5r-checklist.test.ts`: 10 rule and boundary tests.
- API: endpoint removed (404 even with former AI variables set); `FORECAST_RATE_LIMITED` with `Retry-After`.
- Mobile: no AI request is exported; legacy error-code mapping; legacy plan with stored AI advice reopens and is not
  re-saved.
- `Preparation.ui`: checklist follows the forecast, outdating, reasons and ticks, no AI wording.

No assertion about remaining behaviour was weakened. Two expectations changed with an approved requirement
change, both recorded in the F5R spec:
- Shared AC-W4 now asserts that legacy `preparation` is dropped (D3) instead of round-tripped.
- The Route Details button copy is "Odpri pripravo" instead of "Odpri AI pripravo".

One fixture fix: in `f5r-checklist.test.ts`, the base route had no stop at the via point, while the place-name case
needed one.

## Device testing (iPhone, EAS development build) — pending, required before merge

1. In this worktree: `npm run device`. It copies missing `.env` files from the main checkout, runs the preflight,
   then starts the API, tunnels and Metro and prints the QR. Open the QR with the Walkie development build, not
   Expo Go. No new native module was added, so the existing development build is sufficient.
2. **Plan → Preparation:** plan any route, then open "Pripravi se na pohod".
   - Without a departure, the checklist shows 6 base items and the note "Ura odhoda ni določena…".
   - Nowhere is there an "AI" button or the words "AI", "UI" or "Mistral".
3. **Set a departure** (for example tomorrow 08:00). After the forecast loads, weather items appear when they apply
   (warm layer below 12 °C, waterproof jacket from 30 % precipitation, sun protection from 25 °C). Tap "Zakaj? +" on
   an item: the reason names the value, the place and the time.
4. **Ticks:** tick two items, go to Home and back, and to the Planner and back. The ticks and the progress
   ("2/N pripravljeno") stay.
5. **Change a break or the pace** in Create: weather items disappear briefly with the note "Napoved za to časovnico
   še ni naložena…", then return once the new forecast loads.
6. **Long or steep route** (for example Storžič): spare shirt (≥ 600 m ascent), poles (≥ 800 m), and meal or power
   bank by duration.
7. **Legacy plan:** open a plan in "Moje poti" that was saved earlier with AI advice. It opens with its departure,
   pace and forecast, and no advice is shown. Save it again: it still opens.
8. **Route Details** (calculated route): the button reads "Odpri pripravo" and opens the same screen.
9. Check large text and the F5P visual style of the checklist card: spacing, the green progress bar, and 48 pt tap
   targets.

Record the result here, or approve on the PR. Merge only after this review.
