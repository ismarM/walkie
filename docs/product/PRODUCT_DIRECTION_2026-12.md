# Product direction — discovery, community, no generative AI (recorded 2026-12-06)

Status: **superseded by Product Direction 2.0 (same day).** The agreed vision is in the
[project brief](../PROJECT_BRIEF.md), the roadmap is in [ROADMAP.md](ROADMAP.md), and the AI removal plan is in
[AI_REMOVAL_PLAN.md](AI_REMOVAL_PLAN.md). Direction 2.0 changes the priority order: catalogue, GPS navigation and
offline come before community features. This note is kept as the record of the first discussion. Source: the user,
2026-12-06, when approving the F6 merge (PR #20).

## Direction (user's words, summarised)

1. Move Walkie toward **hiking discovery and community**.
2. A **much larger route catalogue** (today: 4 editorial routes, 2 with verified trails).
3. **Public routes** — routes that can be shared and found by other users.
4. **Friends' activities** — seeing what friends hike.
5. **Remove generative AI** (Mistral preparation advice), while **preserving useful planning, weather and scheduling**:
   route planning (Planner, Create, POI stops), F5 schedule/ETAs, hourly weather at ETAs, sunrise/sunset and the
   deterministic warnings, equipment checklist where it is not AI-generated, saved plans, F5P profile, F6 verified trails.

## What exists today that this touches (facts, for the planning discussion)

| Area | Today | Question for planning |
|---|---|---|
| Generative AI | `POST /api/hikes/preparation` (mock or Mistral), `apps/api/src/preparation/*`, `PreparationPanel` advice, stored advice on saved plans, spec 007 | Which parts are AI (advice text, suggestions) vs deterministic (schedule, forecast, warnings, checklist)? `POST /api/hikes/forecast` already provides schedule + hourly weather without AI. How are saved plans with stored advice migrated/displayed? |
| University requirement | `DEVELOPMENT_PLAN.md` Phase F: "Mandatory LLM integration (Naloga 4)", spec 007 | **Conflict to resolve:** removing AI may affect assignment evidence. Keep a frozen tag/branch of the submitted state, or confirm the assignment is closed. |
| Catalogue | 4 bundled `homeRoutes`, gRPC "Poti s spleta" serving the same records; F6 trail pipeline with per-route manual verification | Scaling: sources and licences for many routes (OSM relations in bulk, PZS permission still open), what "verified" means at scale, server-side catalogue/storage instead of bundling, search/filter. |
| Community | Mandatory Firebase sign-in; per-user Firestore `plans`, `favorites`, `profile`; rules deny all cross-user access | Public profiles, friendships/follows, visibility levels (private / friends / public), sharing a plan or route, activity feed, moderation and reporting, blocking, GDPR (consent, deletion — no account-deletion flow exists today), abuse/rate limits, Firestore rules and costs. |
| Activities | No GPS tracking (F7 not authorized); plans are not activities | Is an "activity" a completed planned hike, a manual log, or a GPS track (needs F7 + privacy of home/start locations)? |
| Original scope documents | `PROJECT_BRIEF.md` excludes social networking and AI chatbot | Brief/PRD need a revision once the direction is approved. |

## Constraints to carry forward

- Never fabricate routes, times, weather or community content; keep the provenance rules of F5/F6.
- Privacy by default for any shared data (start locations can reveal homes).
- Keep F6 honesty: published vs measured figures, "verified" never means safe.
- F6 open items remain: D12 walking-time validation, Storžič lidar (D13), Ojstrica (D15), Piramida (D16).
