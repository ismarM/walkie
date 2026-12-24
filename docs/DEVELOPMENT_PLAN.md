# Walkie – Development Plan

## Current checkpoint — 2026-12-07 (R0 done, F5R draft PR)

R0: Naloga 4 is preserved at tags `teh-naloga4-llm` and `walkie-ai-final`, both re-verified, and the user confirmed
that the tag is sufficient. F5R removes generative AI and adds the deterministic clothing and packing checklist in one
draft PR. It must not be merged before the user's iPhone test. F6C is not started. See
[F5R spec](product/F5R_DETERMINISTIC_PREPARATION.md) and [verification](testing/F5R_VERIFICATION.md).

## Previous checkpoint — 2026-12-06 (Product Direction 2.0, planning only)

The user agreed Product Direction 2.0: Walkie is a complete hiking companion that helps users discover, plan, prepare
for, navigate and save their hikes. Generative AI is to be removed, and deterministic clothing and packing rules
replace it. Catalogue expansion, live GPS and offline come before social features. The F5P design direction is kept.
The user approved the [brief](PROJECT_BRIEF.md), the [roadmap](product/ROADMAP.md) and the
[AI removal plan](product/AI_REMOVAL_PLAN.md). R0 (Naloga 4 tags) and F5R (one draft PR, no merge before the iPhone
test) are authorized. F6C is not started. The Phase F (Naloga 4) conflict is handled by the R0 tags and by checking
that grading no longer depends on `main` before removal.
The M0–M7 and phase sections below are historical.

## Previous checkpoint — 2026-12-06 (F6 verified trails, read-only)

F6 verified-trail display (Lovrenška full, Storžič geometry-only) is **merged via PR #20** after passing CI, at the user's
approval; iPhone verification was not confirmed. D12 (walking-time rule) must be validated before trail ETAs/planning
(spec F6b), which are not authorized. **No next milestone is started.** The user's new direction — discovery and
community, a much larger catalogue, public routes, friends' activities, and removing generative AI while keeping planning,
weather and scheduling — is recorded in [product direction](product/PRODUCT_DIRECTION_2026-12.md) for the next planning
discussion. It conflicts with Phase F (mandatory LLM, Naloga 4) below; resolve before any AI removal. See [F6 spec](product/F6_VERIFIED_GPX.md)
and [verification](testing/F6_VERIFICATION.md).

## Previous checkpoint — 2026-12-06 (updated after F5P)

F4 (#13), F5 (#15), F5S location search (#17, `b6fcb97`) and F5P hiker profile + onboarding
(#18, `main` @ `c381dfd`) are merged after the user's iPhone reviews
([F5P spec](product/F5P_ONBOARDING.md), [verification](testing/F5P_VERIFICATION.md)). No next milestone is started:
the user is planning the Walkie-wide UI/UX work separately and wants the F5P design direction preserved.
The paragraph below is the earlier stabilization checkpoint, kept as history.


Stabilization is active. F1–F3, the F2 editing fix (#12) and Expo patches (#14)
are merged. F4 is implemented; the user approved its iPhone result and authorized
PR #13 finalization/merge after successful CI. The stale API origin is fixed and
a correlated device request returns 200. Unrecorded per-case device checks remain
separate from that approval. No F5 work is in progress. Use
[current status](product/NEXT_STEPS.md), [actual architecture](ARCHITECTURE.md)
and [stabilization evidence](testing/STABILIZATION_2026-12-06.md). The older
milestone/UI sections below are historical records, not current work authorization.

## Current UI status — Milestone 2 finalization

The user reviewed M2C on a physical iPhone and approved the current Route Details
visual presentation. Preserve it and Home. M2A/B/C implementation is authorized
for final verification, scoped commits and pushing feat/navigation-route-details
only; no merge into main. Final evidence: [Milestone 2 record](testing/MILESTONE_2_FINALIZATION.md).
Next-work guidance: [handoff](design/MILESTONE_2_HANDOFF.md). Device interactions,
accessibility and unresolved route-data questions remain distinct from visual
approval. Older checkpoint authorization/status statements below are historical.

## Previous UI checkpoint — M2C

The user rejected M2B visual acceptance and authorized navigation QA followed by
compact Details polish. Scope: [M2C plan](design/ROUTE_DETAILS_M2C_PLAN.md).
Evidence and pending screenshots: [M2C checkpoint](testing/ROUTE_DETAILS_M2C.md).
Retain M2A/B state, Home and API/provider behavior. No commit, push, billable calls
or future integrations. Stop for physical-iPhone screenshot review.

## Previous UI checkpoint — M2B, 2026-11-15

The user approved M2A subject to successful device smoke testing (still pending),
and authorized functional published Route Details only. Preserve its React
Navigation/retained sessions and Home design. Scope, handoff behavior and regression
mapping: [M2B plan](design/ROUTE_DETAILS_M2B_PLAN.md). Actual evidence and screenshot
checklist: [M2B record](testing/ROUTE_DETAILS_M2B.md). Stop for physical-iPhone
screenshot review before M2C. No commits, pushes, paid requests or future integration.

## Previous UI checkpoint — M2A, 2026-11-15

Home's physical-iPhone visual design is approved at `803d292`. The user authorized
M2A navigation architecture only on `feat/navigation-route-details`, based on
`feat/home-screen-redesign`. React Navigation feasibility/decision, ownership,
scope and acceptance are in [the M2A plan](design/NAVIGATION_ROUTE_DETAILS_PLAN.md).
Implementation and automated verification are recorded [separately](testing/NAVIGATION_ROUTE_DETAILS.md).
Stop for M2A review before M2B Route Details UI; M2C is a separate visual/device
checkpoint. This overrides historical Home-only authorization and older proposed
screen sequencing below, without accepting unperformed device checks. No commits,
pushes, billable Mistral calls, Firebase, gRPC or GPS are authorized.

## Development Strategy

Build Walkie incrementally using specification-driven development.

Each milestone must have:
- A written specification
- Implementation tasks
- Acceptance criteria
- Tests or verification steps
- A completion report

Implement only approved scope after its essential dependencies are working. Phase
letters below group work; they are not a strictly chronological implementation order
or new specification IDs. Work on one approved milestone at a time.

## Specification lifecycle and current milestone status

Use these status terms consistently:

- **Draft**: scope proposed, awaiting approval.
- **Approved**: scope authorized for implementation.
- **In progress**: authorized implementation underway.
- **Implemented**: scoped implementation exists; required verification may remain.
- **Verified**: all required automated, device and live-provider checks have recorded passing evidence.
- **Accepted**: verified scope explicitly accepted by the user; never inferred from a commit or green mocked tests.

Report passing automated checks separately when the overall status is Implemented.
Historical task checkboxes and verification reports remain evidence of their original
checkpoint, including failures and superseded behavior.

| Milestone / tracked specification | Current status | Recorded evidence and outstanding checks |
|---|---|---|
| M1 / [001 foundation](../specs/001-project-foundation/spec.md) | Implemented | [Evidence](../specs/001-project-foundation/verification.md): type checks, tests, backend build and native exports passed. Detailed device acceptance remains pending; mock endpoint/screen behavior superseded by 002. |
| M2 / [002 route planning](../specs/002-route-planning/spec.md) | Implemented | [Evidence](../specs/002-route-planning/verification.md): mocked routing, contracts/client/screen tests, types, build and native exports passed. Detailed Android/iOS and live-route checks remain pending; 003 supersedes unavailable-only enrichment and the 15-second client deadline. |
| M3 / [003 weather and POIs](../specs/003-weather-and-pois/spec.md) | Implemented | Committed in `78a6139`. [Evidence](../specs/003-weather-and-pois/verification.md): 62 application tests, types and build passed; native compatibility/exports recorded. [D1–D5](../specs/003-weather-and-pois/test-cases.md#manual-cases-all-pending) remain pending, including 002 checks and live Open-Meteo/Overpass checks. |
| [007 AI preparation](../specs/007-ai-hiking-preparation/spec.md) | Implemented | Commit `1c7b066`; [verification](../specs/007-ai-hiking-preparation/verification.md) records 331 passing tests and partial user-confirmed real-Mistral iPhone acceptance. Revised-prompt grounding, device failure/race cases and Android acceptance remain pending. |

No tracked milestone is declared fully Verified or Accepted. The user's report that
existing functionality displays on a phone is partial confirmation, without all
named manual cases or per-platform results. No recorded live-provider acceptance
is inferred from health checks or automated mocks.

## Roadmap phases and priorities

### Current screen-by-screen sequence — approved 2026-11-13

Continue from checkpoint `87f527c` (`4d9cd48` implementation plus handoff), rather
than main's older Phase 2A code. The new scoped sequence is:

1. Home Screen: approved for implementation; match the Home reference closely,
   expose genuine/source-attributed routes, functional local search and working
   Home/planner navigation. Physical-iPhone screenshot acceptance remains pending.
2. Route Planner: future map/planning interactions and visual polish.
3. Route Details: future dedicated statistics/weather/POI experience.
4. AI Hiking Preparation: future final visual/interaction polish.
5. gRPC integration: future TEH assignment specification and implementation.
6. Final polish: accessibility, responsiveness and consistency.

Implement, test and visually review one phase before starting the next. Only
Home is authorized now; retain the existing planner/results/preparation screens
and API/provider behavior. The older phase descriptions below retain historical
scope/evidence; the current Home approval supersedes their stop/no-Home/no-tabs
instructions for Home only. See the [Home plan](design/HOME_SCREEN_PLAN.md),
[design scope](design/README.md#home-screen--approved-2026-11-13) and
[actual verification](testing/UI_REDESIGN.md). No commit, push, main merge or
billable Mistral request is authorized in this session.

### Phase A — Repository clarity

Align documentation and milestone status, establish the specification lifecycle,
and index university assignment evidence. This first pass addresses high-impact
status and roadmap inconsistencies; remaining document alignment is follow-up work.
The [README document index](../README.md#documentation) defines document ownership.

### Phase B — Development environment

Retain the existing API + Cloudflare + Expo/ngrok tunnel workflow via `npm run dev`;
use the [current setup guide](ROUTE_PLANNING.md). Basic Linux startup, health checks,
occupied-port recovery and shutdown have [recorded verification](testing/DEV_ENVIRONMENT.md).
Track remaining Android/iOS QR/connectivity checks, real-provider/device workflows,
interactive terminal/shutdown behavior on other supported developer platforms and
network/tunnel reliability separately. No working-script rewrite is needed now.

### Phase C — Code quality

Plan ESLint and Prettier, provider diagnostics, dependency ownership review and
targeted refactoring. These are future tasks, not completed checks or authorization
to add dependencies in this documentation pass.

### Phase D — UI/UX foundation

The user approved the [design baseline and Phase 1 criteria](design/README.md) on
2026-11-10. Phase 1 implements used tokens/primitives and Slovenian planning
presentation in the existing single-screen flow. Native fonts, minimal decoration
and no new dependencies/frameworks. The user confirmed a positive iPhone visual
review; detailed device acceptance remains pending. See the
[consolidated UI record](testing/UI_REDESIGN.md).

### Phase E — UI/UX implementation

Redesign Phase 1 is complete at `d700cd6`. The user authorized Phase 2A hiking
results: compact statistics, spatial daily forecast cards with optional details,
and compact POIs in the existing screen. See the [Phase 2A acceptance mapping](design/README.md#phase-2a--hiking-results-authorized-2026-11-10).
The user approved Phase 2A's physical iPhone visual presentation; accessibility
and untested interactions remain pending. After rejecting Phase 2B's single-screen
presentation on an iPhone, the user authorized UX recovery with two focused views:
planner/results and preparation, preserving route and preparation state across
back/forward navigation. Local navigation and the equipment checklist retain
Specification 007 contracts/provider behavior. See the
[UI verification record](testing/UI_REDESIGN.md#phase-2b-ux-recovery--2026-11-10).
Stop for physical iPhone review; no staging/commit/push is authorized. Home,
Discovery, GPS navigation and broader device/accessibility acceptance still
require later approval. The longer-term design direction
is Planning → Route Details → AI Preparation, without bottom tabs. Separate views
and navigation are not part of Phase 1. Preserve route/weather/POI and real Mistral
behavior. Warning generation still needs approved, tested rules.

### Phase F — Mandatory LLM integration (Naloga 4)

**Retired from the product in F5R (2026-12-07).** The implementation is preserved at tag `teh-naloga4-llm`
(`1c7b066`); the user confirmed that the tag is sufficient for the assignment. The text below is historical.

Implemented under [Specification 007](../specs/007-ai-hiking-preparation/spec.md)
and committed/pushed as `1c7b066`. The provider adapter, dynamic prompts, strict
JSON/Zod/PreparationDto validation, structured Slovenian presentation and explicit
Mistral activation exist. The user confirmed real Mistral generation on an iPhone;
this is partial acceptance, not completion of all device/live cases. Follow the
[007 evidence](../specs/007-ai-hiking-preparation/verification.md) for pending checks.
Expo/React Native acceptability was confirmed by the user; no web rewrite is needed.
The assignment deadline/submission acceptance is not inferred. UI Phase 1 does
not alter this integration or authorize additional billable testing.

## Product milestone reference

M0–M7 below retain the original product breakdown. They are not new specifications
or a second chronological roadmap. Phases above set current priorities; 001–003 and 007
have tracked specifications. Existing scope still requires its pending
acceptance checks, and future functionality requires approval.

## M0 – Project Specifications

Status: In progress — documentation alignment continues in Phase A.

Goal: Establish a clear development foundation.

Tasks:
- Review the project brief.
- Review the product requirements.
- Review the architecture.
- Review the API contract.
- Review agent instructions.
- Identify unresolved decisions.

Done when all core documents are consistent and approved.

## M1 – Project Foundation

Status: Implemented — see the evidence and pending acceptance checks above.

Goal: Make the mobile application communicate with the backend.

Tasks:
- Create the Expo mobile project.
- Create the Express TypeScript backend.
- Configure shared TypeScript contracts.
- Add the health endpoint.
- Add a development-only mock hiking plan endpoint (historical; replaced by 002).
- Create a basic mobile screen.
- Connect the mobile app to the backend.
- Configure type checking and testing.

Original completion target: display the mock response on a device. Mock-specific
behavior is now historical; do not restore it for acceptance. Use current device
checks in [TESTING.md](TESTING.md).

## M2 – Route Planning

Status: Implemented — see the evidence and pending acceptance checks above.

Goal: Calculate and display real hiking routes.

Tasks:
- Add location selection on the map.
- Add hiking date selection.
- Integrate openrouteservice.
- Normalize route data.
- Draw the route polyline.
- Display route distance and duration.
- Handle routing errors.

Done when a real route can be calculated and displayed on the mobile map.

## M3 – Weather and POI Integration

Status: Implemented — see the evidence and pending acceptance checks above.

Goal: Enrich hiking routes with contextual information.

Tasks:
- Integrate Open-Meteo.
- Select representative weather sampling points.
- Integrate Overpass.
- Retrieve nearby POIs.
- Normalize external responses.
- Handle partial service failures.

Done when the route includes available weather information and nearby POIs.

## M4 – Complete Core MVP

Planned — no tracked specification yet.

Goal: Deliver a working hiking planner.

Tasks:
- Implement documented weather warning rules.
- Complete the hiking plan summary beyond the existing route/weather/POI display.
- Refine existing loading and error states against approved requirements.
- Extend existing integration tests for the newly approved behavior.
- Verify the main user journey.

Done when users can plan and review a hiking trip from start to finish.

## M5 – Foreground GPS Navigation

Planned — no tracked specification yet.

Goal: Help users visually follow a planned route.

Tasks:
- Implement foreground location permissions.
- Implement Start Hike and End Hike.
- Display current GPS position.
- Update the position while the application is open.
- Allow recentering.
- Handle unavailable or inaccurate GPS.
- Stop location subscriptions correctly.

Done when foreground navigation works on a physical device.

## M6 – Map Export

Implemented as [UI3 "Izvozi"](product/UI3_IZVOZ_PDF.md) (approved 2026-12-24); iPhone and print check pending
([verification](testing/UI3_VERIFICATION.md)). GPX export is not included.

Goal: Let users save and print the planned hiking route.

Tasks:
- Verify map image export capabilities and licensing.
- Capture the complete route.
- Generate a readable PDF.
- Include route information and attribution.
- Support saving and sharing.
- Test Android and iOS export.
- Add GPX export if time permits.

Done when the saved PDF contains the complete route and can be opened without internet access.

## M7 – Final Verification

Planned — no tracked specification yet.

Goal: Prepare a stable demonstration.

Tasks:
- Run automated tests.
- Check TypeScript errors.
- Verify mobile/backend communication.
- Test external service failures.
- Test navigation lifecycle.
- Test exported files.
- Review documentation.

## General Rules

- Complete one milestone at a time.
- Do not add functionality outside the approved scope.
- Use mocked API responses in automated tests.
- Do not hide failed checks.
- Prefer working vertical slices over large unfinished implementations.
- Keep `naloga1`, `naloga2`, and `naloga3` unchanged.

## Mandatory checkpoint verification

Follow [the testing policy](TESTING.md) at every checkpoint. Map each acceptance criterion to a named
test or explicit manual case before implementation; record actual results using
the checkpoint template. A failed or pending required check prevents acceptance.
Never weaken assertions to match implementation output. For 001, fixture-only
criteria are historical and explicitly superseded by 002 real routing.

## UI Milestone 3 / TEH Assignment 5 — catalogue RPC

Separate from historical product M3 weather/POI enrichment. The user approved the
gRPC-Web / Connect-ES / expo/fetch architecture after a successful physical-iPhone
Expo Go + Cloudflare feasibility run (unary, streaming, cancellation, errors).
M3B completes the four-method server service on the same transport and shared
catalogue. See [M3B](../specs/008-grpc-catalogue/M3B.md) and the
[checkpoint evidence](../specs/008-grpc-catalogue/verification.md). M3C integration
and M3D finalization have since been authorized; the panel is removed. No merge
or billable request is authorized.

M3C now integrates all four RPC methods into explicit mobile catalogue/details actions
using existing cards and Details presentation. Bundled Home remains the default;
queries do not automatically fetch. The user confirmed main functionality on the iPhone and authorized M3D finalization;
the redundant panel was removed with equivalent regression coverage. See
[M3C scope/checklist](../specs/008-grpc-catalogue/M3C.md) and checkpoint evidence.

For the final Assignment 5 demonstration and protocol limitation, use the
[current submission guide](../specs/008-grpc-catalogue/spec.md). M3D authorizes commits
and pushing feat/grpc-integration only, without merging or starting later features.
