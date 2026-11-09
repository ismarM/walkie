# 007 implementation breakdown

Status: **Approved implementation plan — functional specification approved 2026-11-09.**
All application tasks remain unstarted. This task authorizes documentation
finalization, one scoped commit and main integration only; no application changes.
Mistral Small 4, versioned model/EU preference and schema-based JSON are restored
from the committed baseline; live compatibility/access remain unverified. No LLM key,
payment or live LLM request is needed to implement offline behavior. Existing Node
fetch and Zod 4 suffice; no new dependencies or multi-provider framework.

## Approved revision R2 — Mistral with offline development, 2026-11-09

The user approved R2 on 2026-11-09, withdrawing the uncommitted R1 migration.
R2 restores the committed Mistral direction and replaces the all-implementation
live-preflight gate with separate offline and live gates. Specification 007 and
R2 are Approved; application implementation and real-provider acceptance remain
pending. Approval authorizes finalization and one documentation-only commit of
these six files on main, preserving unrelated changes; no push is authorized.
No live LLM calls, credentials, billing setup or application changes are authorized
in this task. Offline development needs no LLM account or API key.

## A — Offline development, no live preflight prerequisite

R2 is approved. After separate implementation authorization, complete
steps 1–4 below using injected provider/fetch and external-service mocks. Begin
with strict shared contracts and PreparationDto. Include source=mock|mistral in
the strict server response and persistent Slovenian mock labels; keep suggestion
fields/bounds unchanged. No missing-key failure may silently become mock success.
Explicit backend modes: disabled (default), mock, mistral. Client cannot select
mode/model; real mode/key presence alone never authorizes live calls. Unset mode
stays disabled even with a key. Mock requires exact NODE_ENV=development|test;
production/unset/unknown NODE_ENV rejects mock with safe 503 and zero provider
calls. Implement/test this backend allowlist before enabling mock development.
Mistral requires a nonblank backend-only MISTRAL_API_KEY; offline tests inject
synthetic credentials only when testing real-adapter configuration.

Add launcher filtering and regression tests to step 3: API retains backend
credentials, Expo/Cloudflare receive no private provider variables from files or
inherited shell; public variables must not contain synthetic secret sentinels.
Use mocked process spawning, no real tunnel/provider. Current publicEnvironment
removes only ORS_API_KEY. Include MISTRAL_API_KEY and other private provider keys
in a narrow backend-secret policy; no need to introduce any credential now.

Fully disconnected tests inject routing/weather/POI fixtures and clearly identify
them as synthetic. Normal development may mock only generation while keeping
existing real retrieval. Do not add mock planning endpoints or fake context
fallbacks; existing planning and its pending live checks remain unchanged.

## B — Live integration and acceptance, blocked on access

- [ ] Obtain Mistral account/key access privately; no key/payment setup now.
- [ ] Recheck exact model/EU/schema/raw payload support, quotas, terms/privacy,
  usage visibility and an explicitly approved live budget. The committed USD 5
  is planning only, not current spending approval or a promised hard ceiling.
- [ ] Explicitly authorize a bounded live preflight. Verify exact schema acceptance,
  completion/refusal/token accounting, Slovenian generation and actual latency.
- [ ] Enable real mode only for authorized sessions after preflight succeeds;
  perform real-plan/provider/device demonstrations and record actual usage/cost.
- [ ] Complete A1–A10/T1–T12/D1–D5 before feature/university acceptance. Mocked
  green checks do not satisfy real-provider requirements or live/device evidence.

Current baseline already includes Phase A.1 and committed specification 007;
preserve unrelated local/environment changes. Deadline remains unknown; class
and Expo suitability are resolved. Only the six-document R2 commit/main
integration is authorized now; no implementation commit or push is authorized.

## Offline phases and first implementation step

Steps 1–4 are offline-capable, followed by the offline portion of step 5. The
live portion of step 5 waits for gate B. Each step is a reviewable change proposal,
not authorization to commit. No application code is implemented in this task.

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
Implement provider-independent service with an injected generation function,
Mistral-specific adapter with injected fetch and provisional fixed model/EU/schema,
and explicit mock provider/mode with no key/network. Test the real adapter through
mocked fetch only until gate B. Add backend-owned source, DTO deserialization, bounded
body and 20s LLM/40s total deadlines, atomic usage limits before any retrieval,
manual-retry/cooldown mappings, fixed notices and returned authoritative context.
Keep `/api/hikes/plan` unchanged. Cover T3–T8/T11 with mocked external boundaries
and actual client-through-HTTP checks; run workspace verify and record results.
No environment edit is authorized by this integration task; any later configuration work
must preserve unrelated user changes and follow its then-authorized scope.

## 4. feat(mobile): display Slovenian typed preparation with freshness protection

Proposed files: dedicated preparation client/revision helpers, focused component,
minimal `App.tsx` addition and tests. Validate response source and render the
persistent mock notice/heading; test both mock and real-source fixture states
without claiming the latter came from live Mistral.
Send captured selections/preferences; validate response through schema/DTO,
resolve POIs from refreshed context, show its compact facts/difference notice,
Slovenian generated sections/labels, fixed safety notices and explicit retry.
Retain original plan/maps/forecasts/deterministic warnings; no AI markers or new
route state. Add stale success/error/finally protection and 45s preparation client
deadline while plan client stays 25s. Cover T8–T11; run mobile tests/types and
workspace verify. No redesign, whole-app translation or native dependency.

## 5. docs(testing): record verification and university evidence

Run T12, native exports and sentinel scans offline where the platform permits;
record remaining tooling/device dependencies. Perform D1–D5 only with separately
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
