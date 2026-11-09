# 007 implementation breakdown

Status: **Approved implementation plan — functional specification approved 2026-11-09.**
All application tasks below remain unstarted and unchecked. The current task
only authorizes finalizing and integrating the six specification documents.
Slovenian output, provisional Mistral Small 4, versioned model/EU preference,
USD 5 initial demonstration budget, stateless backend retrieval and the validating
DTO class are approved functional requirements. Provider-specific validation
remains pending. Existing Zod 4 and Node fetch are sufficient; no dependency
installation or application work is authorized now.

## Gates before application implementation

Functional specification approval is recorded on 2026-11-09; it is not an
implementation completion checkbox. Remaining gates:
- [ ] Arrange a separately authorized live provider preflight: account access,
  regional versioned-model availability, quotas and exact generated JSON Schema
  compatibility must be verified before application implementation. Verify raw
  REST fields, completion/refusal behavior, token accounting and Slovenian output.
  Do not create accounts/keys or make live calls under this documentation task.
- [ ] Record usage visibility, manual billing alerts/checkpoints and the USD 5
  initial demo budget. Alerts and application limits are not a guaranteed hard
  provider spending limit. Unsupported region/model/schema requires review.
- [ ] Establish the Phase A.1 implementation baseline without unauthorized staging,
  merging or overwriting changes, especially main's modified environment example.
  The deadline stays unknown until the university provides the presentation date;
  class and Expo frontend suitability are resolved, not gates to ask about again.

## First implementation step — shared contracts and validating DTO

After the gates above, begin commit 1 below. Define and test the contract/DTO
before provider, Express or UI work. This is the first application change; the
live preflight is a prerequisite verification step, not an extra product feature.
Each numbered item proposes a small logical commit, not authorization to commit.

## 1. feat(shared): define preparation contracts and validating DTO

Proposed files: `packages/shared/src/preparation.ts`, shared export and tests;
`docs/API_CONTRACT.md` during approved implementation.
Define strict selection/preference request, authoritative context, bounded model
content and response envelope schemas, inferred types and error vocabulary.
Add the small `PreparationDto` with private constructor, readonly typed content,
validating `fromUnknown` / `fromJson` factories and wire-only `toJSON`. Define
structural JSON Schema export without weakening runtime validation. Test valid
class instances, invalid factories, bounds and contextual invariants (T1/T4/T5).
Run shared tests/strict types and record actual checkpoint results.

## 2. feat(api): retrieve context and construct dynamic preparation prompts

Proposed files: `apps/api/src/preparation/context.ts`, `prompt.ts`, tests.
Reuse existing backend route/enrichment adapters, validate authoritative facts,
project bounded context and build versioned prompts with Slovenian text
instructions/English keys. No client statistics, loopback planning HTTP request,
new route catalogue, persistence or changes to planning behavior. Test exact
context, partial enrichment, no-route, prompt differences and untrusted names
(T1/T2/T5). Run API tests/types and record checkpoint. No new dependencies.

## 3. feat(api): integrate bounded provider and isolated preparation endpoint

Proposed files: `apps/api/src/preparation/provider.ts`, `service.ts`, existing
`app.ts`, provider and HTTP integration tests, approved development/API docs.
Implement fixed verified model/EU endpoint/schema, DTO deserialization, bounded
body and 20s LLM/40s total deadlines, atomic usage limits before any retrieval,
manual-retry/cooldown mappings, fixed notices and returned authoritative context.
Keep `/api/hikes/plan` unchanged. Cover T3–T8/T11 with mocked external boundaries
and actual client-through-HTTP checks; run workspace verify and record results.
No environment edit is authorized by this integration task; any later configuration work
must preserve unrelated user changes and follow its then-authorized scope.

## 4. feat(mobile): display Slovenian typed preparation with freshness protection

Proposed files: dedicated preparation client/revision helpers, focused component,
minimal `App.tsx` addition and tests.
Send captured selections/preferences; validate response through schema/DTO,
resolve POIs from refreshed context, show its compact facts/difference notice,
Slovenian generated sections/labels, fixed safety notices and explicit retry.
Retain original plan/maps/forecasts/deterministic warnings; no AI markers or new
route state. Add stale success/error/finally protection and 45s preparation client
deadline while plan client stays 25s. Cover T8–T11; run mobile tests/types and
workspace verify. No redesign, whole-app translation or native dependency.

## 5. docs(testing): record verification and university evidence

Run T12, native exports and sentinel scans. Perform D1–D5 with separately
authorized provider access/devices and actual budget reviews. Record Slovenian
language checks, exact schema access, DTO deserialization and meaningful Expo
processing. Update README/roadmap/testing/API ownership docs consistently with
resolved frontend/class/language decisions. Record actual failures/pending cases;
existing 002/003 acceptance is not inferred. `naloga4/` creation and submission
require a later task; runtime stays in apps/packages. No automatic staging,
commit, merge, push or submission. Request feature acceptance only after required
verification, independently of specification approval.

At each checkpoint fix implementation failures instead of weakening assertions.
No LLM key must be needed for the original route-planning flow. Navigation,
exports, deterministic warning thresholds and UI redesign remain separate work.
