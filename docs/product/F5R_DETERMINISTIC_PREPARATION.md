# F5R — Preparation without AI (deterministic clothing and packing)

Status: **Implemented; iPhone review passed (user, 2026-12-07); MERGED, PR #22, `main` @ `3131b30`.** Plan: [AI removal plan](AI_REMOVAL_PLAN.md). Roadmap: [ROADMAP.md](ROADMAP.md).
Verification: [F5R_VERIFICATION.md](../testing/F5R_VERIFICATION.md).

## 1. Goal

Remove generative AI (Mistral) from Walkie and replace AI equipment advice with a checklist built from fixed,
tested rules. Every item says why it is on the list. The same route, schedule and forecast always give the same list.

The Naloga 4 implementation is preserved at tags `teh-naloga4-llm` (`1c7b066`) and `walkie-ai-final` (`2c59588`).
Both were verified with `npm run verify` from clean exports before removal. The user confirmed that the tag is
sufficient evidence for the assignment.

## 2. Scope

Removed:
- `POST /api/hikes/preparation` (it now answers 404 like any unknown endpoint).
- `apps/api/src/preparation/*`: Mistral adapter, prompt, context, mock generator, usage guard.
- Shared AI contracts: request, context, suggestions, JSON schema, response, `PreparationDto`, notice codes.
- Stored advice on saved plans (`StoredPreparationSchema`).
- The mobile AI request, AI advice rendering, cooldown and outdated-advice state.
- All AI wording in the UI.

Kept unchanged: routing, F4 stops and breaks, F5 schedule, ETAs and pace, `POST /api/hikes/forecast` (hourly weather
at each ETA, sunrise and sunset), deterministic warnings, the available-time budget, saved forecasts, saved plans, the
Preparation screen and its navigation, F5S, F5P, F6, gRPC. The F5P design direction is preserved: the checklist
reuses the existing checklist card design (progress bar, checkboxes, "Zakaj?" reasons).

Packing progress persists (added 2026-12-07, §4a). Not in scope: syncing ticks across devices, and per-hiker
customisation of the rules.

## 3. Rules (`packages/shared/src/preparation.ts`, `PREPARATION_RULES`)

The thresholds are **deliberately conservative guidance on what to consider packing. They are not safety
requirements and guarantee nothing** (user decision, 2026-12-07). The app says so in two places:
- The card shows "Previdni predlogi … smernice, ne zagotovilo varnosti. Prilagodi jih sebi in razmeram."
- "Viri in omejitve" lists the key thresholds and says they are guidance, not requirements.

Water is labelled "Voda: okoli X L" (a rough estimate, not "at least"). It always carries the reason "Ob vročini,
večjem naporu ali brez možnosti dolivanja vzemi več."

Inputs: the selected route snapshot (ascent, stops, walking estimate), the computed schedule, and the forecast that is
current for exactly this route and schedule. Weather is used only from a real forecast. It is never guessed from the
season or date.

| Item | Group | Rule | Reason shown |
|---|---|---|---|
| Hiking boots | Clothing | always | basic equipment |
| Shell | Clothing | always. Label becomes "Nepremočljiva jakna" at ≥ 30 % precipitation. Wind ≥ 30 km/h adds a reason. | quick mountain weather changes, plus % or km/h with the place and time |
| Warm layer | Clothing | lowest forecast < 12 °C ("Dodatna topla plast"); < 5 °C ("Topla plast") | lowest °C with the place and time |
| Hat and gloves | Clothing | lowest forecast < 5 °C | same |
| Sun protection | Clothing | highest forecast ≥ 25 °C | highest °C with the place and time |
| Rain cover and dry spare clothes | Clothing | precipitation ≥ 60 % | % with the place and time |
| Spare shirt | Clothing | ascent ≥ 600 m | ascent in m |
| Water ("okoli X L") | Gear | walking hours × 0.5 L/h (0.75 L/h when ≥ 25 °C), rounded up to 0.5 L, at least 1 L. 1 L when the time is unknown. | "Groba ocena: hours × rate", plus "take more" in heat, with effort, or without refills |
| Food | Gear | "Obrok in prigrizki" when elapsed time incl. breaks ≥ 4 h, otherwise "Prigrizek" | elapsed time |
| First aid | Gear | always | basic equipment |
| Phone | Gear | always; adds a power bank when elapsed time is ≥ 6 h | 112, elapsed time |
| Map (added by UI2, rule ID `map`) | Gear | always | basic equipment; the in-app map may not work offline |
| Headlamp | Gear | departure before sunrise, or finish later than 60 min before sunset (own date, end point or start point) | departure or arrival time vs sunrise or sunset |
| Hiking poles (recommended) | Gear | ascent ≥ 800 m | ascent in m |

Since [UI2](UI2_PRIPRAVA.md) (2026-12-24) the card is one flat list with shorter labels ("Pohodni čevlji", "Vetrovka",
"Topla plast", "Prva pomoč"). The full wording is behind the info button, and the card says "Previdni predlogi, ne
zagotovilo varnosti." Limits and reasons did not change.

Notes are shown instead of guessing:
- `NO_DEPARTURE`: no departure is set.
- `NO_FORECAST`: the forecast for this timeline is not loaded yet.
- `WEATHER_UNAVAILABLE`: the forecast is unavailable.
- `WEATHER_PARTIAL`: only some points are known; known values are used.
- `NO_TIMING`: there is no timing model.
- `NO_ELEVATION`: the ascent is unknown.

The "Viri in omejitve" disclosure states that the list follows fixed rules, is not a safety instruction, and that no AI
is used.

The profile's experience level is not used by any rule. There is no evidence-based rule for it, so the experience
selector was removed from the Preparation panel; the profile still stores it. The available-time field stays because
it drives the deterministic `TIME_BUDGET_EXCEEDED` warning.

## 4. Compatibility

- **Saved plans (D3).** `SavedPlanSchema` is non-strict, so plans saved with AI advice (`preparation`, source `mock`
  or `mistral`) still parse and open. The field is stripped on read and is not written back on the next save.
  Firestore rules are unchanged.
- **Error code (D5).** The forecast rate limit (30 per minute) now answers `FORECAST_RATE_LIMITED` with `Retry-After`.
  The mobile client also accepts `PREPARATION_RATE_LIMITED` from a not-yet-updated API.
- **Environment.** `PREPARATION_MODE` and `MISTRAL_API_KEY` are no longer read. The dev launcher still filters these
  names out of the public Expo and tunnel environment, as a guard against stale local `.env` values. No `.env` file
  was changed.

## 4a. Packing progress (persistent)

- **What is stored:** the ticked rule IDs (`CHECKLIST_ITEM_IDS`) per saved plan, per account, on this device. The
  key is `walkie-packing-v1:<uid>` in AsyncStorage, and the store keeps at most 200 plans (most recently used).
  It is **not** stored in the saved plan, so ticking never bumps a plan revision or causes editing or sync conflicts,
  and Firestore is unchanged.
- **Unsaved plan:** ticks live in its session only.
  - Saving (Moje poti or "Ustvari svojo pot") binds the ticks shown to the new plan ID.
  - "Shrani kot kopijo" gives the copy its own progress; the original keeps its own.
- **Opening a saved plan** restores its own ticks.
  - Selecting a different route, a new draft, or another plan starts with that plan's ticks (empty if none).
  - Recalculating the same hike (for example another date) keeps the ticks.
- **Cold start:** a plan opened before the stored progress has loaded adopts it, unless the user already ticked.
- **Robustness:** damaged storage is ignored entry by entry, and an unreadable store starts empty without blocking
  the checklist. Deleting a saved plan removes its progress.
- **Visibility:** ticks of items that currently do not apply (for example hat and gloves after the forecast
  warmed) are remembered but not counted.
- **Code:** `apps/mobile/src/packing-progress.tsx` (provider) and `packages/shared/src/packing-progress.ts` (pure
  parse, prune and set helpers); session wiring in `usePlanSchedule` (`setPacked`, `bindPlan`, `restore`).

## 5. Acceptance mapping

| # | Criterion | Evidence |
|---|---|---|
| A1 | No AI endpoint, provider, contract, UI copy or dependency remains | `f5-forecast.test.ts` "F5R: the AI preparation endpoint is gone (404)…", `preparation-api.test.ts` "F5R: the mobile API exposes no AI preparation request", `App.ui` / `Preparation.ui` no-AI-text assertions, grep in the verification record. No npm dependency existed. |
| A2 | Planning, forecast, saving and reopening work without AI configuration | Existing F3/F4/F5 suites unchanged and passing; forecast test with AI variables set |
| A3 | Each rule has boundary tests and states its trigger | `packages/shared/test/f5r-checklist.test.ts` F5R-1 … F5R-10 |
| A4 | Missing data gives a note, never a guessed item | F5R-9, F5R-10, `Preparation.ui` AC-UX1, AC-W3 and GPX cases |
| A5 | Legacy saved plans stay compatible | shared AC-W4 (legacy `mock`, `mistral` and unknown source), mobile `plan-schedule.test.ts` legacy reopen and re-save |
| A6 | Error code renamed with compatibility | API "F5R D5" test, mobile "F5R D5" mapping test |
| A7 | Preparation screen, timeline, weather, warnings and navigation are kept | `Preparation.ui`, `App.ui` and `RouteDetailsScreen.ui` suites |
| A8 | Ticks survive restarts and reopening saved plans and never mix plans | `PackingProgress.ui` (restart, per-plan isolation, save binding, copy, cold start, damaged storage, accounts, different route, delete), `CreateRoute.ui` F5 save → new draft → reopen, shared `f5r-packing-progress.test.ts` |
| A9 | Thresholds are presented as conservative guidance; water as a rough estimate | shared F5R-P4 and F5R-11, `PackingProgress.ui` guidance, `Preparation.ui` disclaimer |
| A10 | iPhone review | **Pending:** the user's device test before merge |
