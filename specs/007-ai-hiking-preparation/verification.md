# 007 specification checkpoint — 2026-11-09

Status: **Approved functional specification — user approval dated 2026-11-09.**
Provider preflight, application implementation and feature verification remain
pending. Earlier checkpoints below are historical, not current execution gates. R2
supersedes their requirement to finish live preflight before any coding; Mistral
and the original functional baseline remain, with live acceptance still pending.
This is a documentation-only checkpoint under docs/TESTING.md's M0 rule. Writing
a test plan is not executing tests or implementing the feature.

## Approved revision R2 — Mistral with offline development, 2026-11-09

The user approved R2 on 2026-11-09, withdrawing the uncommitted R1 migration.
R2 restores the committed Mistral direction and replaces the all-implementation
live-preflight gate with separate offline and live gates. Specification 007 and
R2 are Approved; application implementation and real-provider acceptance remain
pending. Approval authorizes finalization and one documentation-only commit of
these six files on main, preserving unrelated changes; no push is authorized.
No live LLM calls, credentials, billing setup or application changes are authorized
in this task. Offline development needs no LLM account or API key.

## Baseline inspection — passed

- `pwd`, `git branch --show-current`, `git rev-parse HEAD`, `git status --short`:
  expected worktree, branch `t3/specify-ai-hiking-assistant`, HEAD
  `c95251f80bccac1722686111921e85f004a4fb48`, initially clean.
- `git worktree list --porcelain`, `git log -6 --oneline`,
  `git diff --stat HEAD 9d7fa10`, `git show 9d7fa10:docs/DEVELOPMENT_PLAN.md`
  and README/API/TESTING/lifecycle source review: main is `9d7fa10`, eight tracked
  documentation files differ, application runtime is the same between these refs.
- Read AGENTS.md, required project/PRD/architecture/API/roadmap/testing documents,
  001–003 specifications, 003 cases/evidence/provider notes, shared schemas and
  current API/provider/mobile clients, screen, state helpers and manifests.
- `find` and `git log --all --oneline -- specs/004-points-of-interest
  specs/005-recommendations specs/006-mobile-integration`: historical main
  directories empty; no local tracked history found for those paths. User
  explicitly approved ID 007. Existing directories and specifications preserved.
- Main checkout status showed a modified `apps/api/.env.example`. Contents were
  not needed for this task; it was not changed or copied.
- Official provider pages opened/fetched read-only; research limits and sources
  recorded in provider-notes.md. No account/key/live call used.

## Original Draft documentation review and checks

Executed `git diff --check`: passed. Because new untracked files are not covered
by that command, also ran a read-only Python check over all six new Markdown
files: trailing whitespace, local-link resolution and balanced code fences
passed. Parsed the standalone JSON examples with Python's JSON parser: passed.
Final `git status --short` / `git diff HEAD --name-only` confirmed only the new
007 documentation directory is changed here, with no tracked source/config edits.
Main checkout status still contains only its pre-existing environment-example
modification; historical empty specification directories remain present/empty.

Review targets: five university requirements, A1–A10 mapped to T/D cases, shared
contract/provider/runtime separation, error budgets and size limits, missing-data
semantics, original-plan preservation, stale success/error/finally protection,
backend-only credentials, honest live/device evidence and explicit open decisions.

## Original Draft unexecuted checks (decision list superseded below)

- Application typecheck/tests/build/native exports: not run for this documentation
  task; no source, dependency or config change. No passing runtime claim made.
- Proposed T1–T12 and D1–D5: not implemented/executed; all pending.
- Real LLM, ORS/weather/Overpass smoke and Android/iOS device checks: pending.
- User approval, account eligibility, schema/model access, quota/budget and
  instructor class/deadline decisions: pending.
- No dependencies installed, environment changes, application implementation,
  `naloga4/`, commits, pushes, submission or UI redesign performed.

## Final refinement checkpoint — Draft, formal approval pending

User decisions incorporated across the same six documents; no seventh document
or application file was created. The feature/flow, Slovenian output, provisional
Mistral Small 4, versioned model/EU preference, USD 5 initial demonstration budget,
stateless backend retrieval, explicit DTO class, bounded seven-section content,
supplementary AI warnings and Expo acceptance are settled in principle.
Deadline remains unknown until the university provides the presentation date.

### Exact design changes

- spec.md: resolved class/frontend/language decisions, authoritative retrieval
  tradeoffs and original-plan isolation, Slovenian notices, provider preflight
  gate, realistic complete-request deadlines and manual budget control policy.
- contract.md: client now supplies selections/preferences only; strict server
  context returned alongside seven unchanged bounded suggestion sections;
  Slovenian JSON examples; validating DTO factory/deserialization path; fresh
  context ID resolution, distinct facts/warnings, size/deadline/error semantics.
- provider-notes.md: Mistral is provisional selection; mandatory live access,
  region, quota/schema checks before implementation; manual billing alerts and
  usage review against USD 5, with no guaranteed provider hard-limit claim.
- test-cases.md: named coverage for repeat authoritative retrieval, changed
  context versus preserved original plan, DTO instances/factory rejection,
  Slovenian output, new deadlines/bounds and manual budget evidence. All five
  assignment requirements retain explicit acceptance/test/demo mappings.
- tasks.md: gates separated from the first application step (shared strict
  contracts and validating DTO), then four further small logical commits.
- verification.md: retained original checkpoint history and recorded this
  refinement, superseding the original class/language/context/budget decisions.

### Verification results

Executed from the current worktree; all documentation checks passed:

- `git diff --check`: passed. Files are still untracked, so also ran
  `git diff --no-index --check` for each of the six files against a temporary
  pre-refinement snapshot: no whitespace errors. Diff exits indicating changed
  content were distinguished from check failures; nothing was staged.
- Read-only Python checks: exactly the same six Markdown files, all six changed,
  Draft status retained, relative links resolve, no trailing whitespace, balanced
  fenced blocks, and both standalone JSON examples parse.
- JSON example assertions: selection/preference-only request; response context
  matches captured hike/preferences; exact seven suggestion properties and
  deterministic unavailable notices. These are document-example checks, not
  execution of application Zod schemas or DTO code.
- Coverage consistency checks: A1–A10, T1–T12, D1–D5 and all five university
  requirement evidence mappings are present; DTO factories, Slovenian output and
  40s endpoint / 45s preparation client / unchanged 25s plan client agree.
- `git diff HEAD --name-only` and `git diff --cached --name-only`: empty;
  `git status --short`: only `?? specs/007-ai-hiking-preparation/` here. No tracked
  source/config/previous-spec changes or staged files. Main checkout still shows
  only its pre-existing `M apps/api/.env.example`, which was left untouched.

Application typechecks/tests/builds were not run: this refinement changes only
Markdown. No runtime, provider/schema access, language quality or device pass is
claimed by these documentation checks.

### Remaining gates and limits

Formal specification approval is pending. Account access, regional model
availability, quotas and exact JSON Schema compatibility still require a
separately authorized live preflight before application implementation. No live
verification, account/key creation, billing alert setup or model call occurred.
No new external provider facts were researched during this refinement; earlier
public-source observations remain dated, provisional and subject to that gate.
USD 5 is the initial demo budget; alerts/counters are not a guaranteed hard cap.
The DTO and all T/D cases remain planned, not implemented/passed. Application
checks, real-provider and Android/iOS checks remain pending. The unknown deadline
and unrecorded devices do not prevent formal specification approval.

Documentation checks passed; ready for formal approval. Status remains Draft.
No source/dependency/environment/previous-spec changes, `naloga4/`, staging,
commit, merge or push are authorized or performed by this refinement.

## Approval and integration checkpoint — 2026-11-09

The user explicitly approved the functional scope and authorized one commit of
only these six documents, followed by safe integration on main. This does not
complete implementation tasks or verify provider access, quotas, regional model
availability or exact JSON Schema compatibility. Mistral Small 4 remains
provisional; the live preflight gate and all planned automated/device/live tests
remain pending. No account, key, dependency, environment or application changes
are authorized by this integration task. No push or `naloga4/` creation.

Final review retains all five university requirement mappings: real provider
integration, dynamic context prompts, structured JSON, strict Zod plus explicit
DTO deserialization, and meaningful typed Expo processing. Generated prose is
Slovenian; technical names/documentation remain English. AI failures preserve
the existing plan; AI cautions never replace factual/deterministic warnings.
Requirements/contracts/tasks/tests agree on stateless authoritative context,
bounded content, timeouts and stale-result protection. Official requirements
are mapped from the supplied brief; no unseen instructor rubric is claimed verified.

Integration baseline: this worktree was at c95251f; main at 9d7fa10, exactly one
Phase A.1 documentation commit ahead, with the same merge base. Both indexes
were empty. Main's sole local modification was apps/api/.env.example; record
its hash privately and compare after integration without printing its contents.
Plan: commit only the six specification files, rebase that single commit onto
main, then fast-forward main. Stop on unexpected conflicts. Verify that the
main tree outside the six files matches the original 9d7fa10 tree exactly and
that the uncommitted environment-file content and Git status are preserved.
Actual commit hash/main ancestry are reported after integration, avoiding a
self-referential commit hash in this file.

Documentation checks passed: exactly six files with Approved status/date; local
links, whitespace and code-fence checks; both standalone JSON examples parsed;
request/response context and seven-section response checks; A1–A10, T1–T12,
D1–D5 and all five requirement evidence mappings; Slovenian/DTO/deadline review.
All implementation checkboxes remain unchecked. `git diff --check` passed.
After staging the six explicit paths, `git diff --cached --check` passed and
`git diff --cached --name-only` listed exactly these six specification documents.
No application typechecks/tests/builds or provider calls were run for this
Markdown-only task. Recheck the staged diff after recording this evidence and
before the authorized commit; report actual commit/main verification separately.

## Historical R2 preparation checkpoint — 2026-11-09, before approval

Status: specification revision prepared for approval; no application implemented.
Reviewed the uncommitted six-document provider migration against HEAD. Restored
only those documents from the committed Mistral baseline in memory, then applied
R2. Pre-revision copies were saved outside the repository for review. No blanket
reset/checkout, staging, merge or destructive Git operation was used. The withdrawn
provider's model/routing/billing/key assumptions and preflight recipe are removed
from the active specification; no former account result establishes Mistral access.

Changes: intended Mistral adapter/model/EU/schema direction restored; offline
contracts/DTO/prompts/mock/adapter/service/HTTP/Expo tests no longer depend on live
preflight. Live requests and acceptance still require access, explicit approval
and actual compatibility/quality/usage evidence. No new external research or
provider/API request was performed in this revision; restored public provider
notes are historical observations, not fresh verification. USD 5 remains future
live planning only; no current spend/credential/payment authorization.

Simple architecture: provider-independent service + one injected generation
function, one injectable Mistral fetch adapter, explicit mock implementation.
Backend modes disabled(default)/mock/mistral never auto-fallback; client cannot
activate live mode. R2 adds required backend-owned source=mock|mistral to the HTTP
envelope and mock-specific Slovenian labels, preserving all seven suggestion
fields/bounds, safety/state behavior and model content. Mock JSON goes through
the same DTO and contextual validation. Tests with source=mistral remain synthetic
fixtures, not real-provider evidence. Mocking generation does not fabricate live
route/weather/POIs; fully disconnected tests inject labelled context fixtures.

Launcher hardening and file/shell inheritance/synthetic public-variable regression
tests are planned before credential-bearing development. No key is required now.
Existing API planning and prior pending acceptance remain unchanged. All A/T/D
mappings remain and mocked passes cannot satisfy the live gates.

Verification results follow after execution. Application tests/types/builds,
Mistral preflight and real/device demonstrations have not run in this task.
Only the six existing specification documents may change; unrelated environment
changes are preserved. No new dependencies, environment edits, naloga4/,
application code, credentials, live LLM request, commit, merge or push.

R2 documentation checks executed — passed:

- `git diff --check`: no whitespace errors.
- Read-only Python checks over all six existing Markdown files: R2 status present;
  withdrawn-provider identifiers/URLs absent; balanced fences, no trailing
  whitespace, relative links resolved and both JSON examples parsed.
- Compared contract TypeScript blocks against HEAD: identical after removing only
  the documented new response source enum. All original request/context/model
  fields, bounds/refinements and DTO design retained; seven suggestion fields,
  matching example selections/preferences and mock provenance verified.
- A1–A10, T1–T12 and D1–D5 remain mapped; offline/live mode assertions added
  without deleting original failure, bounds or semantic checks.
- Private SHA-256 comparisons before/after: apps/api/.env.example and apps/api/.env
  unchanged. No hash or secret printed. Changed tracked paths are exactly the
  six specification documents plus the pre-existing environment-example change;
  `git diff --cached --name-only` remains empty.

Application tests/typechecks/builds were not run for this documentation-only
change. Mistral requests, compatibility, real Slovenian quality, cost/latency and
required device checks remain pending. R2 is ready for approval; offline task 1
can follow revision approval and implementation authorization without API access.

## R2 approval and main integration checkpoint — 2026-11-09

The user approved R2 and authorized one commit of only the six existing 007
documents, followed by safe main integration. Specification 007 and R2 remain
Approved; no implementation checkbox is completed. All implementation, real
provider/schema compatibility, language quality and required device/live checks
remain pending. No live request, credential/account setup or application change.

Final review confirms: unset mode is disabled even if a key exists; mock must be
explicit and server-allowed only for exact NODE_ENV=development|test. Production,
unset or unknown environments reject mock with safe 503 and no provider call.
Mistral requires a nonblank backend-only key. Source=mock and persistent Slovenian
mock heading/notice distinguish synthetic responses. Failure never falls back
to mock; all offline generation uses injected mocks/fetch and makes no live LLM
request. Full shared Zod/DTO/bounds/semantic/state/safety requirements remain.
Launcher filtering and regression cases remain planned, not implemented.

The six documents were checked against the committed functional baseline:
seven suggestions fields and bounds, strict request/context validation, DTO
factories, Slovenian text, real authoritative context retrieval, weather/POI
semantics, separate plan state, revision protection, all byte/deadline limits,
error mappings and A1–A10/T1–T12/D1–D5 are retained. R2 explicitly adds response
source and execution-mode provenance, not fabricated route or LLM evidence.

Initial current branch and local main both point to cf5a57035f2b59f7f699036892c32f8b5996b574.
This thread is already in main's checkout; the approved single commit directly
advances main, so no merge/cherry-pick or branch switch is necessary. Recheck main
and scope before committing; stop if the baseline unexpectedly changes. No remote
fetch/push or destructive Git operation is needed. Preserve environment file
contents with private before/after hash checks; never print secrets or hashes.
Actual commit/main HEAD and final status are reported after the commit rather
than recording a self-referential hash here.


Final approval/integration verification executed before commit:

- `git diff --check` and `git diff --cached --check`: passed. Staged diff reviewed
  across all six files; only the six explicit 007 paths are staged.
- Read-only Python checks: all six retain Approved specification status and dated
  Approved R2; links/fences/whitespace and both JSON examples passed; original
  contract TypeScript blocks unchanged except documented response source enum.
- A1–A10/T1–T12/D1–D5 mappings retained; no checked implementation items. Disabled
  default, production mock rejection, backend-key requirement, labelled synthetic
  results and pending live acceptance agree across specification/contract/tests.
- Local main/current HEAD rechecked against the original baseline before commit.
  Protected environment-file content hashes unchanged; unrelated environment
  example remains unstaged. Recheck scope and whitespace after this evidence is
  staged, then create exactly the authorized documentation commit.
- No application tests/typechecks/builds run for this documentation-only commit;
  no dependencies, application code, credentials or live requests introduced.

Offline task 1 (shared strict Zod contracts and PreparationDto) is ready for a
separate implementation task without Mistral access. No task is marked complete.

## Step 1 implementation and final review checkpoint — 2026-11-09

- Date/tester: 2026-11-09, Codex.
- Platform/runtime: Linux, Node v24.22.2, npm 11.19.1; automated tests only.
- Scope: approved implementation Step 1; no endpoint, provider, prompt builder or
  mobile feature implemented. Specification approval remains distinct from feature
  acceptance. No external API requests, credentials or new dependencies needed.
- Fixtures: explicitly synthetic hike, weather, POIs and Slovenian suggestions
  in `packages/shared/test/preparation.test.ts`; never real-provider evidence.

### Requirements and evidence

Expected results derive from the approved 007 R2 contract and T1/T4/T5 cases.

- T1: strict selection-only request; existing calendar, finite coordinate and
  distinct-endpoint validation; required nullable preferences; enum/minute bounds.
  Named request/preferences tests cover accepted values and rejection of missing,
  unknown, coerced and out-of-range fields.
- T1: strict authoritative context with explicit nullable elevation, finite
  statistics, 1–3 available forecast samples, date/coordinate uniqueness, empty
  unavailable arrays, bounded unique POI subset and consistent omission counts.
  Named context/forecast/POI tests cover failures and exact boundary values.
- T4: seven required bounded suggestion fields and strict nested objects; text
  nonblank checks, exact minimum/maximum text and list boundaries, invalid types,
  missing/extra fields and invalid POI IDs. Parameterized tests name every text
  field and array.
- T4: both DTO factories produce actual equivalent instances; malformed/fenced
  JSON and invalid content fail; input is parsed/cloned, and `toJSON` emits only
  validated suggestion fields. Constructor is private and suggestions readonly.
  Structural JSON Schema has required properties, closed objects and runtime
  structural parity; the local nonblank refinement is preserved.
- T4/R2: required mock/Mistral envelope provenance; request/model content cannot
  supply provenance. Shared preparation error vocabulary is available; no runtime
  error mapping or mode selection implemented.
- T5: full-envelope validation rejects unknown/duplicate POI references and
  unavailable-weather considerations; requires exact unique context-derived
  notices in enum order. DTO validates suggestions only, not HTTP metadata.

### Executed commands and actual results

- `npm run test -w @walkie/shared`: passed, 33 tests (27 new, 6 existing).
- `npm run typecheck`: passed across API, mobile and shared after correcting
  JSON Schema test type narrowing. The initial run failed on test-only accesses
  to boolean-or-object schema types; explicit object assertions fixed the harness
  typing without changing expected behavior or weakening assertions.
- `npm run verify`: passed: strict workspace types; 17 development tooling tests,
  33 API tests, 13 mobile unit tests, 10 mobile UI tests, 33 shared tests;
  backend build. Total: 106 passed, zero failed/skipped.
- `git diff --check`: passed. New files also checked individually against
  `/dev/null` with `git diff --no-index --check`.
- Initial implementation `git diff --cached --name-only`: empty; final-review
  staging is limited to the six Step 1 files listed in the commit.

Existing shared definitions moved to `src/contracts.ts` with their public exports
preserved via `src/index.ts`, avoiding circular imports from preparation schemas.
Only the approved preparation error enum values extend the existing definitions.
API ownership documentation is updated; approved functional requirements are unchanged.
The unrelated `apps/api/.env.example` modification is preserved untouched.

### Limits and remaining work

Final review confirms Step 1 matches the approved R2 contract. The user authorized
one scoped commit on main; no push or Step 2 implementation is authorized. No contract
contradictions found. Optional preferences mean required fields holding null,
matching the approved wire contract; there are no permissive defaults.

T1 retrieval/projection, body byte limits, forecast horizon at retrieval time,
request/response matching, prompts, provider/service/HTTP and Expo behavior remain
for later steps. No schema proves generated language, grounding or safety.
Mistral schema compatibility, mode enforcement, live access/quality/cost and
Android/iOS checks remain pending; this checkpoint claims no feature acceptance
or full T1/T4/T5 integration coverage. Previous 002/003 pending acceptance is
unchanged. Step 2 can follow in a separately authorized task without live Mistral
access. Backend provenance assignment/mode enforcement remain integration work;
shared validation defines the boundary but cannot authenticate an arbitrary envelope.

### Final review and documentation consolidation

Reviewed the exact implementation and tests against the approved contract,
including strict nested fields, inferred types, structural export, DTO factories,
provenance separation and malformed/oversized-field rejection. No implementation
correction or contract ambiguity found. Structural export makes no claim to enforce
nonblank text, contextual semantics, language, truthfulness or raw-body byte limits.

Consolidated the uncommitted `docs/testing/007_STEP_1.md` here because both documents
serve the same checkpoint-evidence purpose; the separate file is removed. Prior
historical checkpoints remain unchanged. Re-ran shared tests and the full verify
gate for final review; results are recorded above and confirmed before staging.
Reviewed staged file scope and whitespace before the authorized commit. This is
already main's checkout; no worktree merge or branch switch is needed. Protected
environment-file fingerprints are compared privately before and after committing.

## Implementation Step 2 — offline context and dynamic prompts, 2026-11-09

Status: **Implemented; automated verification passed; ready for review.** This
checkpoint implements only the user-authorized Step 2 transformations and prompt
construction. It does not declare Specification 007 Verified or Accepted.

### Baseline and exact file scope

- Checkout: `/home/ismarm/FERI/3.letnik/1_SEMESTER/TEH/Projekt/walkie`, branch
  `main`, HEAD `c25c1d8b2b522a88c8cc6800cb6dc170b8504265` (completed Step 1).
- Initial status: only the pre-existing `apps/api/.env.example` modification.
  Its contents were not read or copied; a private before/after SHA-256 comparison
  passed. No environment files, dependencies or shared contracts changed.
- Added `apps/api/src/preparation/context.ts` and `prompt.ts`.
- Added `apps/api/test/preparation-context.test.ts`,
  `preparation-prompt.test.ts` and `preparation-fixtures.ts`.
- Updated this existing verification record; no duplicate testing document.

### Design and requirement evidence

- **A2 / T1 projection:** `createPreparationContext` validates the existing
  preparation request and normalized `HikePlanResponse`, then uses small route,
  weather and POI projection functions. It copies real statistics without
  rounding/deriving metadata and maps absent elevation to null. Geometry, POI
  coordinates, warnings, correlation ID and unrelated internal fields are omitted.
  Preferences remain required nullable values. Projection performs no retrieval.
- **T1 forecast invariants:** preserve available daily maximum samples, dates,
  coordinates and units; use the existing Ljubljana horizon policy with explicit
  injected retrieval time. Available out-of-horizon or malformed data is rejected,
  not silently converted to unavailable. Unsupported dates with unavailable
  weather remain valid. The existing retrieval adapters are unchanged.
- **T1 POI bounds:** validate all IDs and uniqueness before selecting, including
  omitted items; at most 1000 retrieved items, ASCII ID sort of a copy, first ten
  selected, exact omittedCount, names at most 120 UTF-16 units without splitting
  surrogate pairs, category fallback for blank names. Available empty and
  unavailable remain distinct; frozen inputs prove projection does not mutate
  the retrieved plan or selections.
- **A2 / T2 prompts:** version 1 stable system instructions plus a separate
  JSON-serialized, strictly validated context message and the existing shared
  structural suggestions JSON Schema. Every generated string must be Slovenian;
  keys/IDs stay unchanged. Instructions specify units, unknown-data semantics,
  output field/count/length limits, 16 KiB model content, no invented facts or
  safety guarantees, and separation of authoritative facts from AI suggestions.
- **T2 untrusted text/privacy:** malicious POI text remains escaped JSON data in
  the data message; static instructions cannot be changed by it. Allowlisted
  projection excludes synthetic configuration/key/device/warning sentinels and
  raw geometry/POI locations. Strict prompt validation rejects extra fields.
  These assertions prove construction and the exercised field exclusion, not
  universal model resistance to prompt injection or arbitrary secret detection
  inside an allowed source name. Neither runtime module reads configuration,
  logs context nor performs network I/O.
- **T1/T2 byte bounds:** UTF-8 serialization guards enforce 12 KiB context and
  24 KiB serialized prompt bundle including messages/schema. Independent guard
  cases allow exactly each boundary and reject +1 using Slovenian diacritics;
  maximal escaped-name fixtures with three forecasts fit both budgets. Current
  structural field limits bound these fixtures below the byte ceilings. The
  future provider adapter must recheck the complete wire body including its own
  model/options/envelope against 24 KiB; this step cannot measure absent adapter
  fields. No provider payload or compatibility claim is made.

### Executed checks and actual results

Environment: Linux, Node `v24.22.2`, npm `11.19.1`, 2026-11-09. Existing installed
dependencies only; no LLM account, API key, provider request or network fixture
fetch was required.

- `node_modules/.bin/tsx --test apps/api/test/preparation-context.test.ts apps/api/test/preparation-prompt.test.ts`:
  passed, **22 new tests** (13 context and 9 prompt tests), zero failures/skips.
  Covers independent endpoint/date/statistics/preference/forecast/status changes,
  nulls and time boundaries, exact factual values, deterministic property order
  and requestId independence, partial availability, POI subset/name bounds,
  malformed inputs, injected Ljubljana midnight, immutability, byte guards,
  untrusted names, Slovenian instructions and sensitive-field exclusion.
- `npm run typecheck`: passed for API, mobile and shared.
- `npm run verify`: passed, workspace strict types, **17 tooling + 55 API +
  13 mobile unit + 10 mobile UI + 33 shared = 128 tests**, zero failed/skipped;
  backend build passed. Existing planning/regression assertions remain intact.
- `git diff --check`: passed; new untracked source/test files additionally
  checked using `git diff --no-index --check` against `/dev/null`.
- Final Git scope/staging review and protected environment fingerprint check:
  passed. No staging, commit, merge or push performed.

### Scope limits, remaining work and decisions

No contract ambiguity or approval decision arose within Step 2. Existing backend
data supplies only elevation gain; no descent, difficulty, location names or
other unavailable route metadata was invented. Nullable preferences follow the
approved Step 1 wire contract.

Step 3 remains pending: authoritative retrieval orchestration and safe HTTP error
mapping, complete provider request byte guard, Mistral adapter/modes/mock provider,
endpoint/deadlines/rate limits, response processing and launcher filtering. This
step intentionally consumes already retrieved results; no new route or endpoint
calls, HTTP handler, provider, mock generation or mobile UI was added. Existing
tests still cover routing and enrichment sequencing/failure independently; this
checkpoint does not claim new preparation integration coverage for those paths.
Live Mistral schema access, Slovenian quality, factual grounding, spend and device
acceptance remain pending, as do previous 002/003 manual checks. No LLM calls or
API spend occurred. Step 2 is ready for review and a separately authorized commit.

### Step 2 final review and authorized commit — 2026-11-09

The user authorized final review and one six-file Step 2 commit, without push or
Step 3 implementation. Reviewed the exact source/tests/documentation against R2;
no blocking deviation or contract ambiguity found and no code correction needed.
Confirmed preserved factual statistics, explicit unavailable/available-empty
semantics, dynamic route/date/preferences, strict bounded context and separate
untrusted JSON data. Only required endpoint/forecast sample coordinates remain;
geometry, POI coordinates, correlation IDs and sensitive configuration are
excluded. No configuration read, network call or LLM dependency exists in these
transformations. Tests demonstrate unchanged system messages under hostile POI
text; live model compliance remains unverified.

Re-ran `npm run verify`: passed strict types, all **128 tests** (17 tooling,
55 API, 13 mobile unit, 10 mobile UI, 33 shared), and backend build.
`git diff --check` passed. Checked the six-file staged scope and staged whitespace
before committing. Current checkout is already `main` at Step 1's `c25c1d8`;
no worktree integration, merge or branch switch is needed. The pre-existing
environment-example modification is excluded and its fingerprint is checked
before/after the commit. Step 3 and all previously recorded live/device checks
remain pending; no push is authorized or performed.

## Implementation Step 3A — mock provider, backend integration and development security, 2026-11-09

Status: **Implemented; offline automated verification passed; ready for review.**
This is the user-authorized Step 3A subset, not completion or acceptance of the
whole Step 3, Specification 007 or the university assignment.

### Baseline and exact change scope

Linux, Node v24.22.2, npm 11.19.1; branch `main`, initial HEAD
`a6d2eaa7549be3b15f4824ec1417e5973d63555a`. Initial status contained only the
pre-existing `apps/api/.env.example` modification, preserved untouched. Private
before/after fingerprint checks confirm both existing API environment files are
unchanged. No secrets or fingerprints printed, dependencies installed, mobile or
assignment directories changed, or staging/commit/merge/push performed.

Files changed by Step 3A:

- `apps/api/src/preparation/mock.ts` (new)
- `apps/api/src/preparation/service.ts` (new)
- `apps/api/src/app.ts`
- `apps/api/test/preparation-service.test.ts` (new)
- `scripts/dev-session.mjs`
- `scripts/test/dev-session.test.mjs`
- `specs/007-ai-hiking-preparation/verification.md` (this existing record)

### Design, acceptance mapping and actual evidence

Tests derive from approved R2 contracts and T1/T4/T5/T7/T8/T11/T12, with T2
regressions retained. The 43 new API cases are named with the corresponding test
plan IDs in `preparation-service.test.ts`; two launcher regressions extend the
existing dev-session test file. External boundaries use explicitly synthetic
fixtures; no fixture is served by runtime routing/enrichment as a fallback.

- **T1/T8 retrieval and isolation:** Express validates the strict shared request,
  then the service checks configuration and atomically reserves an attempt before
  routing. It reuses the same injected ORS/weather/POI functions as planning,
  validates the route before starting enrichments in parallel, and calls the
  existing context projection and prompt builder. No loopback HTTP, stored plan,
  duplicated provider adapters or generic provider framework. Rejected or timed
  out enrichment becomes independently unavailable; malformed successful normalized
  data fails safely. Tests assert exact statistics, correlation, fresh retrieval,
  no generation after routing failure, and unchanged original planning behavior.
- **T4/T5 mock and output processing:** a small deterministic function validates
  context and returns Slovenian example JSON reflecting the real date/statistics,
  optional time/experience, weather availability and supplied POI IDs. It performs
  no network/configuration access and makes no unavailable factual claims.
  The service bounds content, constructs an actual `PreparationDto` from JSON,
  creates ordered context-derived notices and validates the complete envelope,
  including contextual POI membership/uniqueness and unavailable-weather rules.
  Backend-assigned `source: 'mock'` identifies synthetic generation. Generated
  provenance fields, broken/fenced JSON, blank/oversized prose, extra fields,
  unknown/duplicate POIs and unsupported weather output fail with safe 502.
  All weather/POI availability combinations, available-empty and truncated/sorted
  POIs are covered. Authoritative context stays separate from suggestions.
- **T8 modes:** unset/disabled/unknown modes return safe 503; key presence never
  enables generation. Mock requires exact NODE_ENV=development or test. Production,
  unset, empty and other environments reject it before retrieval/reservation.
  Mock does not read Mistral credentials (a throwing getter verifies this).
  `mistral` is reserved and always unavailable in Step 3A, including when a
  synthetic nonblank key is present; there is no real adapter or fallback.
- **T1/T4 bounds:** the preparation route uses its own 2 KiB JSON parser before
  the unchanged 16 KiB planning parser. Exact 2048-byte JSON with whitespace is
  accepted; +1 and multibyte excess return 413 before retrieval. Existing 12 KiB
  context and 24 KiB prompt guards execute before generation. Model content is
  bounded at 16 KiB UTF-8 before JSON.parse (exact boundary/+1 tested); serialized
  final success is bounded at 32 KiB, mapped to 502. A direct boundary test covers
  the defensive final-size guard; strict valid context/suggestion fields normally
  fit below that cap. The mock has no upstream HTTP body; the 64 KiB provider-body,
  complete Mistral wire-body and token limits await its future adapter.
- **T7/T8 deadlines and limits:** routing 10s, each parallel enrichment 8s,
  generation 20s, overall 40s. Bounded races settle even if injected operations
  ignore cancellation; expiry prevents subsequent stages and aborts generation's
  signal. Existing external adapters retain their own abort/body deadlines.
  Monotonic elapsed-time checks also cover time spent in synchronous processing.
  Fake-timer tests assert exactly 20s/40s, controlled shorter tests cover routing,
  partial enrichment and late completions; HTTP timeout is safe 504. In-flight
  slots release in finally on success/failure/timeout. A process-wide guard across
  service instances permits one in flight, six attempts per rolling minute and
  100 per UTC day, with integer Retry-After and midnight reset. Invalid/configuration
  failures consume no attempts; failed dispatched routing/generation does.
  These restartable single-process limits are not a monetary hard cap.
- **T11 credentials:** public child filtering strips ORS/Mistral and explicitly
  recognized future provider key variables, their EXPO_PUBLIC aliases and backend
  mode configuration. It also removes variables whose values contain known shell
  or effective backend credential values. API configuration is preserved. Tests
  load temporary synthetic files, exercise file-only and shell precedence, inject
  process spawning, and inspect both Cloudflare and Expo environments. This
  recognizes configured credentials, not arbitrary secrets in unrelated text.
  Service tests prohibit global fetch and capture console calls: zero LLM network
  requests, no logs and no synthetic keys in success/error envelopes. Real plan
  retrieval remains network-backed outside disconnected tests.

### Executed commands and results

- `npm run test -w @walkie/api`: passed; final suite **98 tests** (55 existing,
  43 new), zero failures/skips, also run within final verify below.
- `npm run test:dev`: passed, **19 tests** (17 existing, 2 new), no failures/skips.
- `npm run typecheck`: passed for API, mobile and shared.
- `npm run verify`: passed strict workspace types, **19 tooling + 98 API +
  13 mobile unit + 10 mobile UI + 33 shared = 173 tests**, zero failures/skips,
  and backend build.
- `git diff --check`: passed; new untracked source/test files also checked
  individually against `/dev/null` with `git diff --no-index --check`.
- Protected API environment file fingerprints unchanged; staging remains empty.

During development, type checking identified that the injected environment type
needed optional properties to represent unset configuration; this was corrected
without changing mode behavior. One launcher fixture initially retained an alias
of an overridden file credential unavailable in the effective backend environment.
The fixture now aliases the effective key in each file/shell precedence case;
all assertions that known synthetic keys are absent from public child environments
remain. No approved behavior, existing assertion or shared contract was weakened.

### Safe local endpoint smoke procedure (not executed as a live-provider check)

Use the already configured backend ORS key; no Mistral key is needed and no
existing environment file needs editing. Start only the backend from root:

```sh
NODE_ENV=development PREPARATION_MODE=mock npm run dev:api
```

Then submit the approved selection-only shape, choosing actual endpoints/date
for the intended hike (the selections below are illustrative):

```sh
curl --fail-with-body http://127.0.0.1:3000/api/hikes/preparation \
  -H 'Content-Type: application/json' \
  --data '{"schemaVersion":1,"requestId":"local_1","hike":{"start":{"latitude":46.53,"longitude":15.60},"end":{"latitude":46.52,"longitude":15.59},"date":"2026-11-12"},"preferences":{"experience":"beginner","availableMinutes":180}}'
```

Expect HTTP 200 with `source: "mock"` only if real routing succeeds. Weather/POIs
may independently be unavailable. Missing ORS configuration or a routing failure
returns safe 503. Start without PREPARATION_MODE (or with disabled) to check safe
503; production mock and reserved Mistral also return 503. Health and ordinary
planning retain their previous behavior. For entirely disconnected verification,
run the automated API tests; they inject labelled synthetic route/enrichment
boundaries as well as mock generation. Do not interpret their fixtures as live
route or model evidence. Stop the backend after the smoke check.

### Remaining scope and decisions

No specification contradiction, dependency addition or approval decision arose.
Mistral HTTP request/envelope/refusal/truncation parsing, upstream 429 cooldown,
provider-specific limits and live compatibility/access are deliberately deferred
with the real adapter, as requested for Step 3A. Mobile UI/client, fixed Slovenian
notice rendering and freshness checks remain the subsequent mobile step. Native
artifact scans and real-provider/device demonstrations remain pending; none was
claimed or run. Source metadata is present now; no mock heading/UI is implemented
in this backend-only step. Previous 002/003 pending live/device acceptance is
unchanged. Step 3A is ready for review and a separately authorized commit.

### Step 3A final review and authorized commit — 2026-11-09

The user authorized final review and exactly the seven Step 3A files above for
one scoped commit, without push or Step 3B implementation. Reviewed all seven
files against approved Specification 007 R2 and the narrower Step 3A scope;
no blocking finding, contract contradiction or implementation correction found.
Confirmed disabled default independent of key presence, exact development/test
mock allowlist and production rejection before retrieval, deterministic
context-based Slovenian JSON with backend-owned mock provenance, strict DTO and
contextual checks, byte/deadline/concurrency/rate boundaries, safe errors and
preserved planning behavior. Reviewed Expo/Cloudflare filtering, effective
backend and shell credential aliases, and retention of private API configuration.
Default application wiring contains no real LLM adapter/request path; Mistral
mode always rejects safely. Existing routing/enrichment network access is distinct
from LLM access and remains unchanged.

Re-ran `npm run verify`: passed strict workspace types, all **173 tests**
(19 tooling, 98 API, 13 mobile unit, 10 mobile UI, 33 shared), and backend build.
`git diff --check` passed. No assertions changed or additional dependencies added.
Checked the exact seven-file staged scope and staged whitespace before committing;
protected API environment fingerprints are checked before and after the commit.
The current checkout is already `main` at Step 2's `a6d2eaa`, so the scoped commit
advances main directly without merge, cherry-pick or worktree integration.
The unrelated environment-example modification is excluded. No push, live LLM
request or Step 3B work is authorized or performed. Step 3B can be separately
scoped and authorized; live execution still requires its approved preflight gate.
