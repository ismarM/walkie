# Walkie roadmap — Product Direction 2.0

Status: **approved by the user on 2026-12-06** (Direction 2.0 and this order). R0 and F5R are done (F5R merged
2026-12-07, PR #22, `3131b30`). F6C C0 (research), C1 (catalogue pipeline, 118 routes, all `unreviewed`) and C2 (static distribution) are merged
([spec rev. 5](F6C_CATALOGUE_DISCOVERY.md)); C3 (mobile integration, PR #26, `8c89652`) is merged after the user's iPhone approval; C4 (Home & Discover, PR #27, `47d8bda`) is merged on the user's approval; C5 (map exploration, PR #28, `5ecde0e`) is merged after the user's iPhone review; F6b (PR #29 spec, PR #30 implementation) is merged after the user's iPhone approval on 2026-12-08 (plan, stops, saving; ETAs on, model v2 validated on 91 fresh routes with a thin margin; [spec](F6B_CATALOGUE_TRAIL_PLANNING.md), [verification](../testing/F6B_VERIFICATION.md)); F7 specification approved 2026-12-08 ([F7 spec](F7_LIVE_GPS_NAVIGATION.md), rev. 2: background tracking and local track retention approved; F7-0 feasibility spike first); C6 is not started and each still needs its own approval. Vision and principles are in
the [project brief](../PROJECT_BRIEF.md). The 2026-12-06 direction note
[PRODUCT_DIRECTION_2026-12.md](PRODUCT_DIRECTION_2026-12.md) is superseded by this file and the brief. The older
F0–F9 plan ([route-builder roadmap](WALKIE_ROUTE_BUILDER_ROADMAP.md), [blueprint V3](WALKIE_PRODUCT_BLUEPRINT_V3.md))
remains the historical record for F1–F6.

Priority order set by the user: **remove AI → catalogue expansion → live GPS navigation → offline → (history,
3D navigation) → social.** Every milestone keeps the F5P visual design direction and the approved Home and Route
Details presentation.

## Baseline (main @ `2c59588`)

Merged: F1 sign-in, F2 saved plans and favorites, F3 Create, F4 POI stops, F5 schedule, hourly weather and AI
preparation, F5S location search, F5P profile and onboarding, F6 read-only verified trails (Lovrenška, Storžič). Open
F6 items: D12 walking-time validation, D13 Storžič lidar, D15 Ojstrica, D16 Piramida, and iPhone verification of F6.

## Milestones

| # | Milestone | Pillar | Depends on | Summary |
|---|---|---|---|---|
| **R0** | Preserve Naloga 4 (Git tag) | — | — | Annotated tag(s) on the LLM implementation, created before any removal. See [removal plan §1](AI_REMOVAL_PLAN.md#1-preserve-the-naloga-4-implementation). |
| **F5R** | Preparation without AI | Prepare | R0 | Remove Mistral, mock advice and `/api/hikes/preparation`. Add deterministic clothing and packing rules with stated reasons. Keep schedule, weather, warnings and saved forecasts. |
| **F6C** | Catalogue expansion | Discover | F6 pipeline | Many more sourced routes, backend catalogue storage, search and filters, profile-based ranking |
| **F6b** | Catalogue trail planning & preparation | Plan | D12 validation | Plan, prepare and save a hike on a catalogue route's own line; ETAs only after independent validation. **Merged 2026-12-08 (PR #29, #30) after the user's iPhone approval; ETAs on with the v2 model that passed independent validation ([report](../testing/F6B_DURATION_VALIDATION.md)); v2 additive model frozen, then validated on 91 fresh routes (thin margin): ETAs, weather and time-based packing are ON; F4 POI stops, D13 daylight card and D7 elevation implemented** |
| **F7** | Live GPS navigation (foreground) | Navigate | F5R, verified/planned geometry | Start, follow and end a hike with position, progress and off-route indication |
| **F8** | Offline maps and offline 3D navigation | Navigate | F7 | Offline map and terrain pack for a saved hike, interactive 3D navigation with 2D fallback, no-signal behaviour, storage management (F8-0 spike decides the architecture) |
| **F9** | Completed hikes and history | Save | F7 (F2 for a manual log) | Completed-hike records, personal history and statistics, private by default |
| **F10** | 3D terrain navigation | Navigate | F7, F8 | Scope absorbed by F8; placeholder for later 3D extras |
| **S1–S4** | Social | Share | F9, privacy spec | Public routes, friends and following, shared activities, feed. Planning only for now. |

### R0 — Preserve Naloga 4
Create the tags before any AI code is removed. Pushing them needs separate approval. Done when the tag(s) exist on
`origin` and a clean checkout of each tag passes `npm ci && npm run verify`, or its historical equivalent at that
commit.

### F5R — Preparation without AI
Follows the [AI removal plan](AI_REMOVAL_PLAN.md). **One feature PR (user decision)**, opened as a draft and not
merged before the user's iPhone test. It contains:
1. **Removal.** Delete the AI provider, prompt, mock, endpoint, contracts, UI and tests. Keep the forecast path.
   Old saved plans keep parsing.
2. **Deterministic preparation.** A pure, shared rule engine (`packages/shared`) for clothing and packing.
   Inputs: hourly weather at each ETA (temperature, precipitation probability, wind), sunrise and sunset, duration,
   elevation gain, planned stops and their POI categories, and profile experience. Each item lists its rule ID and the
   triggering fact. Rules, thresholds and wording are defined in the F5R specification, which is written as part of the F5R PR.

Acceptance (outline): no Mistral variable, dependency, endpoint or UI copy remains. Planning, forecast, saving and
reopening work with no AI configuration. Each rule has boundary tests. Missing weather produces a stated "unavailable"
note, never a guessed item.

### F6C — Catalogue expansion
Direction (user decision): **a scalable OpenStreetMap-based catalogue of curated, properly sourced routes.** OSM
hiking relations are the primary source under ODbL, with attribution and a share-alike review. PZS data is used only
with written permission. Not started. Open questions for its specification:
- What "verified" means at scale (automated checks plus sampled review).
- Moving from bundled `homeRoutes` to a backend catalogue: storage and the gRPC/REST surface.
- Search, filters (region, length, ascent, difficulty, season) and ranking from the F5P profile.

Acceptance (outline): every route records source, licence and retrieval date. No figure is invented, and measured and
published figures stay apart. The Home and Route Details designs are preserved.

### F7 — Live GPS navigation (foreground)
**Status 2026-12-10: merged (PRs #33 `612b9d9`, #35 `3eeea7a`, #36 `f58e6d5`, #37 `1bd9683`) after the user's overall iPhone approval; production-readiness PR #38 (`a4099d3`) merged. Background tracking stays OFF in production (development-background profile only) until the release requirements in [F7_PRODUCTION_READINESS.md](../testing/F7_PRODUCTION_READINESS.md) are met and the user approves.**
Specification: [F7_LIVE_GPS_NAVIGATION.md](F7_LIVE_GPS_NAVIGATION.md) (approved rev. 2; phases F7-0…F7-6, all merged). The outline below is the historical scope; background tracking of an active hike is in scope (D1) and development-gated in production. Scope: explicit foreground permission, start, pause and end, position on the
planned or verified geometry, progress and remaining distance, ETA drift, an off-route indicator, accuracy display,
and interruption recovery that never silently restarts tracking. Subscriptions stop when the hike ends. Acceptance was a field test on a physical iPhone (overall approval 2026-12-10); Android was not tested.

### F8 — Offline maps and fully offline 3D navigation
Specification: [F8_OFFLINE_MAPS.md](F8_OFFLINE_MAPS.md) (rev. 2, merged as the planning baseline; its decisions D1–D12 remain open until F8-0; **no F8 implementation has started**). **User requirement 2026-12-10: fully offline, interactive 3D hiking navigation, with an offline 2D fallback.** The architecture (3D/2D engines, terrain and imagery sources, distribution model) is **undecided until the F8-0 feasibility spike** on the user's iPhone. The offline map provider decision (deferred to F8 by the user) is part of that spike: licensed sources only, attribution, storage limits. The offline pack contains the
route geometry, elevation profile, stops, the last forecast with its timestamp, and the checklist. Defined no-signal
behaviour, deferred sync on reconnect with no duplicates or cross-account data, battery and storage controls. A
map export or screenshot is never presented as offline navigation.

### F9 — Completed hikes and history
An activity is either a finished F7 hike (track plus summary) or a manual "completed" mark on a saved plan. Records
are private by default. Defining "activity" and track retention are decisions for this milestone.

### F10 — 3D terrain navigation (scope absorbed by F8)
The live 3D navigation view is now an F8 requirement (see F8 above and [F8 spec](F8_OFFLINE_MAPS.md) D11). F10 remains only as a placeholder for later 3D extras. The 3D view stays a visual aid, not a safety tool; F7 remains the single source of truth for position and progress.

### S1–S4 — Social (after F7–F9)
Needs a separate privacy and community specification covering visibility levels (private, friends, public),
friend or follow model, sharing, feed, moderation, reporting and blocking, account deletion and GDPR (no
account-deletion flow exists today), Firestore rules, cost and abuse limits, and masking of home and start locations.
No social work starts before that specification is approved.

## Cross-cutting rules (unchanged)

One approved milestone at a time. Specification first, with acceptance mapped to tests (see
[TESTING.md](../TESTING.md)). `npm run verify` and iPhone review at every checkpoint. No fabricated data. External
calls get timeouts and partial availability. No new dependency without an explanation. No push or merge without
approval.

## Recorded decisions (2026-12-06)

1. Roadmap and order approved: R0 → F5R → F6C → F7 → F8 → F9 → F10 → social. F6b stays blocked on D12 and is
   scheduled once D12 is resolved.
2. R0: both tags, `teh-naloga4-llm` → `1c7b066` and `walkie-ai-final` → `2c59588`.
3. F5R ships as one feature PR. It is a draft until the user's iPhone test, and it may only proceed once the Naloga 4
   grading dependency is cleared ([removal plan §4](AI_REMOVAL_PLAN.md#4-risks)).
4. Existing saved plans stay compatible. The forecast error code is renamed with backward compatibility.
5. F6C: OSM-based, curated, properly sourced. PZS data only with permission. Not started.
6. Offline map provider: decided in F8.
