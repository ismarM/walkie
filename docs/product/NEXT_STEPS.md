# Walkie: current status and next steps

Snapshot checked 2026-12-06 (updated after F6 PR #20). F4 (PR #13), F5 (PR #15) and F5S (PR #17, `b6fcb97`) and F5P (PR #18, `main` @ `c381dfd`) are merged.
Architecture: [current code map](../ARCHITECTURE.md).
Startup/troubleshooting: [device runbook](../testing/DEVICE_RUN.md).
Current evidence: [stabilization record](../testing/STABILIZATION_2026-12-06.md).

## Implemented versus merged versus verified

| Work | Implementation / Git status | Verification limits |
|---|---|---|
| F1 mandatory Firebase sign-in | Merged, PR #7 | Native Google/email flows exist; older device records are partial, not universal platform acceptance. No guest mode. |
| F2 saved plans + favorites sync | Merged, PR #9 | Local outbox/Firestore and automated tests exist. Full kill/reopen, second-device and account-switch checklist remains separately tracked. |
| Development preflight | Merged, PR #10 | Health checks prove API connectivity, not ORS availability or device rendering. |
| F3 ordered route builder | Merged, PR #11 | User previously reported iPhone operation. Uses v1 `/api/hikes/plan` with optional `via` and returned `legs`. |
| F2 wrong-plan editing fix | **Merged**, PR #12 | Included in current F4 branch; historical “unmerged because CI fails” note is obsolete. |
| Expo SDK 58 patch alignment | **Merged**, PR #14 | Included in F4. User reports installing a new iOS EAS development build. |
| F4 candidates, detour proposals, stops/breaks | Implemented; user-approved for PR #13 merge, subject to CI. See the PR for live merge state. | Final local gates pass. The iPhone planning connection and candidate-retention result are confirmed; individual unrecorded device cases remain distinct from that approval. |
| F5 schedule, ETA, hourly weather, exact-route preparation | **Merged, PR #15; user iPhone review: works as expected.** See [F5 spec](F5_SMART_PREPARATION.md) and [verification](../testing/F5_VERIFICATION.md). | Automated tests mock Open-Meteo, Mistral and the native map; iPhone/Hermes `Intl` time-zone behaviour, live Open-Meteo and live Mistral are unverified. |
| F5S location search (peaks, huts, places, addresses; optional "my location"; waypoint names) | **Merged, PR #17 (`b6fcb97`); user iPhone review: works as expected.** See [F5S spec](LOCATION_SEARCH.md) and [verification](../testing/LOCATION_SEARCH_VERIFICATION.md). | Provider spikes S1–S3 run live and recorded; automated tests mock ORS and `expo-location`. Requires the EAS development build that includes native `expo-location`. Individual device cases were approved as a whole, not recorded one by one. |
| F5P profile + onboarding (home region, areas, experience, pace, hike length; personalized Home; profile pace for new plans) | **Merged, PR #18 (`c381dfd`); user iPhone review: "looks and works great", design approved.** See [F5P spec](F5P_ONBOARDING.md) and [verification](../testing/F5P_VERIFICATION.md). | `npm run verify`, emulator rules tests and CI passed; Firestore mocked in app tests. Production Firestore rules with the profile block deployed 2026-12-06 (user-approved, redeployed before merge). Individual device cases were approved as a whole, not recorded one by one. The F5P onboarding/Profile design direction is to be preserved by the planned Walkie-wide UI/UX work. |
| F6 verified trails (read-only display: Lovrenška full, Storžič geometry-only) | **Merged, PR #20 (user-approved, regular merge commit), CI passed.** iPhone verification not confirmed. See [F6 spec](F6_VERIFIED_GPX.md) §15–16 and [verification](../testing/F6_VERIFICATION.md). | `npm run verify` passes; device review pending. Trail ETAs (spec F6b) are now enabled by the v2 model (D12 gate passed, thin margin); Storžič elevation on GURS lidar (D13); Ojstrica/Piramida on D15/D16. |
| R0 Naloga 4 preservation | **Done 2026-12-06.** Tags `teh-naloga4-llm` → `1c7b066` and `walkie-ai-final` → `2c59588` pushed. Each passes `npm run verify` from a clean export (331 and 605 tests). | The user confirmed the tag is sufficient for Naloga 4 grading. |
| F5R preparation without AI | **Merged, PR #22 (`3131b30`, 2026-12-07) after the user's iPhone review passed.** Mistral, the AI endpoint and AI UI are removed. Deterministic clothing and packing checklist with reasons. See [F5R spec](F5R_DETERMINISTIC_PREPARATION.md) and [verification](../testing/F5R_VERIFICATION.md). | Persistent per-plan packing progress and conservative-guidance wording added 2026-12-07. `npm run verify` passes (494 tests). Device steps A–J approved as a whole. |
| F7 live GPS hiking navigation | **Merged: F7-1 domain PR #33 (`612b9d9`), F7-2/F7-3 foreground navigation PR #35 (`3eeea7a`), F7-4 background tracking PR #36 (`f58e6d5`, still development-gated), F7-5 hardening PR #37.** User iPhone approval 2026-12-10: tested F7 including background tracking, everything tested works as expected (overall approval; individual cases not itemised). See [spec](F7_LIVE_GPS_NAVIGATION.md) §17c and [verification](../testing/F7_5_HARDENING.md). | Automated: shared, mobile unit and jest suites pass in `npm run verify` and CI. Not measured: battery %/h, fix rates, relaunch after kill. Production readiness merged (PR #38, `a4099d3`): unused `fetch` background mode removed from all builds, truthful permission texts, two-switch gate; **background tracking stays disabled in production** pending measurements, App Review/privacy work and the user's approval ([checklist](../testing/F7_PRODUCTION_READINESS.md)). F7-0 spike PR #32 closed as archived/unverified, branch preserved. |
| F8 offline maps and offline 3D navigation | **Specification rev. 2 (PR #39, merged as the planning baseline): fully offline interactive 3D hiking navigation with a 2D fallback is a requirement; architecture undecided until the F8-0 feasibility spike.** See [spec](F8_OFFLINE_MAPS.md). | Nothing implemented. Next step: the F8-0 spike (throwaway branch, iPhone, airplane mode) which decides engine, data sources and budgets; then F8-1 domain. |
| Product Direction 2.0 | **Approved 2026-12-06 (vision, roadmap, AI removal plan). R0 done, F5R merged (`3131b30`); F6C C0–C3 merged (118 unreviewed routes, static distribution, mobile integration `8c89652`, iPhone-approved); C4 Home & Discover merged (`47d8bda`); C5 map exploration merged (`5ecde0e`, iPhone-reviewed). F6b catalogue trail planning merged 2026-12-08 (PR #29 spec, PR #30; iPhone-approved; automatic ETAs on with model v2, thin validation margin, uncertainty disclosed; extra independent validation tracked separately). F7 (live GPS navigation) merged 2026-12-10, see the F7 row.** Walkie is a complete hiking companion: discover, plan, prepare, navigate, save. Social features come later. Priority: R0 Naloga 4 tag → F5R preparation without AI → F6C catalogue → F7 GPS → F8 offline. See [brief](../PROJECT_BRIEF.md), [roadmap](ROADMAP.md) and [AI removal plan](AI_REMOVAL_PLAN.md). | Naloga 4 is preserved by tag (user: "the tag is enough"). F5R iPhone review passed 2026-12-07. F6C: see [spec](F6C_CATALOGUE_DISCOVERY.md) and [C0 study](../testing/F6C_SOURCE_STUDY.md). |

“Implemented” means code exists. “Merged” means included in main. “Tested” must
name its actual automated/live/device evidence. None alone implies full acceptance.
Older M1–M7 and UI M2/M3 labels describe earlier tracks; use F1–F7 for the current
product sequence. The original brief/PRD's no-auth/no-database statements are
superseded by approved F1/F2.

## Git snapshot at stabilization start

- Worktree: `/home/ismarm/.t3/worktrees/walkie/t3-2f9cccef`.
- Branch: `feat/f4-poi-stops`; HEAD and its origin tracking ref: `141afcf`.
- `origin/main`: `aa7e304`; included in this branch (0 behind, 4 ahead).
- PR #13 is draft/open; its two reported automated checks are successful at that
  head. This does not cover subsequent uncommitted stabilization edits.
- Pre-existing local files: root `eas.json` is intent-to-add, root `app.json` is
  untracked. They were left untouched. Canonical Expo/EAS config is in
  `apps/mobile`. These local files must be reviewed separately before inclusion.
- This section is the historical starting snapshot. The user subsequently approved
  the iPhone result and authorized committing/pushing the completed changes and
  merging PR #13 after successful CI. See the finalization record below.

## Immediate work

1. The iPhone failure was reproduced: SDK 58 development dotenv HMR replaced the
   launcher API origin with an old tunnel from mobile `.env`. A Babel correction
   now inlines the launcher API origin; `.env` stays untouched.
2. Verify the corrected bundle on the iPhone, correlating request IDs with backend
   logs and confirming map/statistics plus a via recalculation. A matching iPhone
   request/response now returns 200; complete UI/via and both-screen acceptance
   remain pending. A fresh backend probe records Overpass HTTP 502; POIs correctly
   degrade without invalidating the route.
3. Complete F4's iPhone cases: discover actual OSM candidates, proposal accept /
   reject / undo, break/save/reopen, offline retention. See [F4 spec](F4_POI_STOPS.md).
4. The user has now approved the iPhone result and authorized PR #13 finalization
   and merge after CI passes. No F5 work. Individual unrecorded cases above remain
   regression checks, not missing F4 implementation.

Decisions still outside this task: adding/changing an Overpass mirror in private
configuration (up to three HTTPS instances supported; default remains
`overpass-api.de`) and any future v2 API/snapshot registry. No `.env` edit is
made for stabilization.


## Finalization authorization

User approval on 2026-12-06 supersedes the earlier draft/no-merge instruction.
Update existing PR #13 rather than creating a duplicate. Final local verification:
`npm run verify` (600 tests plus types/protobuf/build), `npm run test:rules` (1/1),
Expo compatibility and mobile preflight passed. The PR's live CI must pass before
merge. No Co-Authored-By attribution is requested or added. Root `app.json` and
`eas.json` remain local and excluded; canonical configuration is in `apps/mobile`.
