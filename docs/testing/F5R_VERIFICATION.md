# F5R verification — preparation without AI

Checkpoint: 2026-12-07, branch `feat/f5r-deterministic-preparation` (stacked on `docs/direction-2-0`, PR #21).
Spec: [F5R](../product/F5R_DETERMINISTIC_PREPARATION.md). Status: **Implemented; automated checks pass; iPhone review
passed (user, 2026-12-07); merged (PR #22, `3131b30`).**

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

## Update 2026-12-07 — persistent packing progress, guidance wording

- PR #21 merged into `main` (`1140abc`, CI passed). PR #22 was retargeted to `main` and has `main` merged in.
- **Persistent progress** (spec §4a), plus the conservative-guidance wording and the water label "okoli X L"
  (spec §3).
- `npm run verify`: **exit 0, 494 tests, 0 failures** (43 tooling, 101 API, 81 mobile unit, 184 mobile UI, 85
  shared).
- New tests:
  - `PackingProgress.ui.test.tsx`: 7 tests.
  - `CreateRoute.ui` F5 test: save keeps the ticks, a new draft is empty, reopening restores them.
  - `f5r-packing-progress.test.ts`: 4 tests.
  - F5R-11 (water wording).
  - `Preparation.ui`: guidance assertions.
- Changed expectations (requirement change, documented here):
  - App.ui "Recovery editing the route…": recalculating the same unsaved hike now keeps its ticks (1/6); a
    different route starts empty (`PackingProgress.ui`).
  - The water label changed from "vsaj" to "okoli", and the disclaimer text was updated.
- Harness fix: the cold-start test originally spied on the mocked `AsyncStorage.getItem` and recursed (out of memory);
  it now returns the stored value directly.
- Robustness fix found by tests: the provider tolerates a storage mock or implementation that returns nothing.

## Device testing (iPhone, EAS development build) — passed 2026-12-07

Setup: in this worktree run `npm run device`. It copies missing `.env` files from the main checkout, runs the
preflight, and starts the API, tunnels and Metro, then prints a QR code. Open it with the **Walkie development
build**, not Expo Go. No native module was added, so the installed development build is sufficient.

A. **No AI, guidance wording.**
   1. In "Načrtuj pot", plan any route and tap "Pripravi se na pohod".
   2. Under "Kaj vzeti s seboj", read the line "Previdni predlogi … smernice, ne zagotovilo varnosti…".
   3. Confirm there is no "AI", "UI" or "Mistral" anywhere and no experience selector. Experience stays in Profil.

B. **Missing weather is handled.** Without a departure time:
   1. 6 base items show, with the note "Ura odhoda ni določena… Nastavi uro odhoda…".
   2. "Voda: okoli 1 L" → "Zakaj? +" shows "Groba ocena: …" and "Ob vročini, večjem naporu … vzemi več."

C. **Weather-based items.**
   1. Set a departure (for example tomorrow 08:00) and wait for the forecast.
   2. Applicable items appear (extra layer below 12 °C, waterproof jacket from 30 %, sun protection from 25 °C).
   3. "Zakaj? +" names the value, the place and the time.
   4. Open "Viri in omejitve": the thresholds are listed as guidance.

D. **Persistence across restarts.**
   1. In "Profil → Moje poti", save the plan as "Test A".
   2. Tick "Napolnjen telefon" and "Pohodni čevlji…". It should show 2/N.
   3. Force-quit Walkie (swipe it away) and start it again from the dev build.
   4. Open Test A from Moje poti, then Preparation. Both items are still ticked.

E. **No mixing.**
   1. Plan a different route and save it as "Test B". Its checklist is empty. Tick only "Voda…".
   2. Reopen Test A: phone and boots are ticked, water is not.
   3. Reopen Test B: only water is ticked.

F. **Copy.**
   1. Open Test A and tap "Shrani kot novo kopijo". The copy starts with A's ticks.
   2. Untick one item on the copy, then reopen Test A: it is unchanged.

G. **Ustvari svojo pot.**
   1. Build A→B→C, calculate, tick an item, then tap "Shrani".
   2. Tap "Nov osnutek": the checklist is empty.
   3. Reopen the plan from Moje poti: the tick is back.

H. **Old plans.** A plan saved before F5R (with AI advice) opens with its departure, pace and forecast and an empty
   checklist. Saving it again works.

I. **Delete.** Delete Test B, save a new plan, and confirm it starts empty.

J. **Look and feel.**
   1. Use large text: the checklist card keeps the F5P style (spacing, green progress bar, 48 pt targets).
   2. Turn on airplane mode and reopen Test A: the ticks show and nothing errors.

**Result (2026-12-07):** the user confirmed that F5R passed their iPhone testing on the EAS development build and
approved PR #22 for merge. The approval covers steps A–J as a whole; individual steps were not recorded one by one.
CI ("automated", both runs) passed on the PR head `7b02b6e`. PR #22 was marked ready and merged with a regular
merge commit on 2026-12-07: **`3131b30`** (`main`). Branches and worktrees were kept.
