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

## Implementation Step 3B — Mistral adapter and offline readiness, 2026-11-09

Status: **Offline implementation verified; ready for review and a separately
approved commit. Live schema compatibility/preflight and runtime activation pending.**
This checkpoint does not declare Specification 007 Verified/Accepted. The user
explicitly authorized one read-only authenticated model-list check, implementation
and mocked verification, but no billable generation or Git mutation.

### Baseline and files

Linux, Node v24.22.2, npm 11.19.1; branch `main`, initial HEAD
`0380d9a0b01f56d2c36f8d48e01632d1a6219b5c`. Initial status contained only the
unrelated `apps/api/.env.example` modification. Both API environment files were
preserved; private before/after fingerprint comparisons passed without printing
contents, keys or fingerprints. No dependencies, mobile/assignment code,
environment files, staging, commits, merge or push changed.

Exact Step 3B file scope:

- Added `apps/api/src/preparation/provider.ts`.
- Updated `apps/api/src/preparation/service.ts`.
- Added `apps/api/test/preparation-provider.test.ts`.
- Updated this existing `verification.md`.

### Provider readiness — read-only results

- Parsed `apps/api/.env` privately: nonblank MISTRAL_API_KEY configured. The key
  was used only in the Authorization header, never printed or passed on a CLI.
- **One GET** `https://api.eu.mistral.ai/v1/models`, redirects rejected, 15s
  timeout: **HTTP 200**. Exact `mistral-small-2603` present; reported context
  limit **262144 tokens**, chat completion and reasoning capabilities true.
  This proves accepted authentication and EU model-list visibility at check time;
  it does not prove generation authorization, capacity or exact schema acceptance.
- No other authenticated provider request, global/US endpoint, model fallback,
  generation, billing configuration change or credit purchase occurred. The
  reported EUR 10 balance is user supplied, not independently verified.
- Official [model documentation](https://docs.mistral.ai/models/mistral-small-4-0-26-03)
  lists structured outputs and standard USD 0.15 input / 0.60 output per million
  tokens. [Regional documentation](https://docs.mistral.ai/inference/regional-inference)
  specifies regional model listing and a 1.1x premium: EU estimates USD 0.165 /
  0.66 per million tokens. Regional inference does not regionalize all metadata.
- Rechecked the [chat API](https://docs.mistral.ai/api/endpoint/chat),
  [official raw OpenAPI](https://docs.mistral.ai/openapi.yaml) and
  [custom structured output guide](https://docs.mistral.ai/inference/conversations/structured-output/custom).
  Raw REST format is `response_format: {type: 'json_schema', json_schema:
  {name, strict: true, schema}}`, not the SDK's `schema_definition` spelling.
  OpenAPI was fetched read-only through Python urllib because the web reader
  rejected YAML content. No new dependency was installed.
- [Model-specific reasoning documentation](https://docs.mistral.ai/inference/conversations/reasoning)
  confirms `reasoning_effort: 'none'` for Small 4, with plain string content;
  high effort returns thinking chunks and costs additional tokens. Request uses
  none, temperature 0, n=1, stream=false, max_tokens=4096, no tools/history.
  [Standard tier](https://docs.mistral.ai/inference/priority-tier) is explicit via
  `service_tier: 'standard_only'`. Prompt tokens plus max_tokens must fit context.
- Account-specific model rate limits, spending settings, usage visibility,
  privacy/retention settings and exact generated schema keyword support remain
  **pending**. The model-list response contains no account quotas. Official
  [usage-limit documentation](https://docs.mistral.ai/admin/billing-usage/usage-limits)
  places model TPM/request limits in the account admin panel; no assumed quota,
  balance, retention setting or separate model maximum-output allowance is claimed.

### Implementation and acceptance mapping

Before implementation, mapped this scope to existing T3/T4/T5/T6/T7/T8/T11:
fixed authenticated EU/schema request; completed bounded JSON -> DTO -> contextual
validation; safe error/deadline mappings; provider cooldown; zero calls in other
modes; credential isolation and single-attempt/no-fallback assertions.

- Native fetch adapter accepts an injected fetch and explicit key, with no network
  or environment read at construction. It uses the existing dynamic prompt/schema
  builder. Complete serialized request <=24 KiB; upstream streamed body <=64 KiB
  counted from actual bytes regardless of Content-Length; JSON content <=16 KiB.
  Invalid UTF-8/JSON/envelope, wrong model/index/role, zero/multiple choices,
  non-stop finishes, refusal, tool/function calls, empty/chunk content and invalid
  DTO output fail safely. No JSON repair or partial output.
- Deadline is 20 seconds including headers/body and cancellation. A bounded race
  settles even if fetch ignores abort; stalled readers are canceled, late headers
  discarded, timers/listeners cleared. Caller/overall cancellation also aborts.
  HTTP/network/body transport failures map to safe 503; invalid output to 502;
  timeout to 504. Raw provider errors and causes never enter the public error.
- Provider 429 accepts only positive integer Retry-After, clamps to 1..86400,
  otherwise 60. Service applies a process-wide cooldown before retrieval/reservation;
  existing one-in-flight, six/minute and 100/day guards remain. No queue, retries,
  fallback model/region/mock, background generation or automatic top-up.
- Service accepts a distinct explicitly injected `mistralGenerate` only in exact
  Mistral mode with a nonblank key; mock uses its existing independent generator
  without reading credentials. DTO validation and shared contextual response checks
  enforce fresh POI subset/uniqueness, weather availability and ordered notices;
  only backend configuration assigns `source: 'mistral'`.
- **Activation boundary:** default `createApp`/server wiring has no real adapter
  injection and continues to return safe 503 for Mistral even with mode/key set.
  Disabled/mock and ordinary planning remain unchanged. Runtime default activation
  is deliberately deferred until exact schema preflight passes, per R2's live gate;
  no environment activation flag, public endpoint behavior expansion or UI added.

### Executed verification

- `node_modules/.bin/tsx --test apps/api/test/preparation-provider.test.ts apps/api/test/preparation-service.test.ts`:
  **101 passed** (58 new provider cases + 43 retained service cases), no failures/skips.
- `npm run typecheck`: passed all workspaces.
- `npm run verify`: passed strict types, **19 tooling + 156 API + 13 mobile unit
  + 10 mobile UI + 33 shared = 231 tests**, zero failures/skips; backend build passed.
- `git diff --check`: passed. Added untracked source/test files also checked
  against `/dev/null` with `git diff --no-index --check`.
- Private environment-file fingerprint comparison: passed; staging empty.

The initial new size test incorrectly assumed a valid maximal escaped POI context
would exceed the byte cap. It fits the approved cap. Corrected the harness to
assert that maximal valid input fits, independently exercise the exact 24576/+1
UTF-8 serialization boundaries, and retain zero-fetch assertions for invalid or
missing configuration. No application bounds/expected specification behavior or
existing assertions were weakened. Final request includes explicit standard tier;
all gates above were rerun on that final payload.

### ONE proposed live preflight — NOT EXECUTED; explicit approval required

Send exactly one POST to `https://api.eu.mistral.ai/v1/chat/completions` with
`model: 'mistral-small-2603'`, using `buildMistralRequest` and the implemented
adapter. No endpoint activation, routing/weather/Overpass calls or follow-up calls.
Synthetic context (not real hiking/provider evidence):

```json
{
  "hike": {
    "start": {"latitude": 46.53, "longitude": 15.6},
    "end": {"latitude": 46.52, "longitude": 15.59},
    "date": "2026-11-12"
  },
  "route": {"distanceMeters": 5200, "durationSeconds": 7200, "elevationGainMeters": null},
  "weather": {"status": "unavailable", "samples": []},
  "pointsOfInterest": {"status": "unavailable", "items": [], "omittedCount": 0},
  "preferences": {"experience": null, "availableMinutes": null}
}
```

The complete builder payload is **4890 UTF-8 bytes**, including dynamic messages,
exact shared schema and adapter parameters. Enforced caps: 24 KiB request,
4096 output tokens, one completion, no reasoning trace, standard tier, 20s total,
64 KiB upstream body, 16 KiB content. No tools, redirects, retries or fallback.
The existing 4096 cap is preserved to exercise the exact adapter without a second
preflight-only request configuration; concise output is explicitly prompted.

At the reviewed EU rates, the 24 KiB byte-as-token heuristic plus full output cap
estimates **USD 0.0067584**. Bytes are not exact tokens and provider schema prompt
injection can add overhead. A deliberately conservative successful-request upper
estimate uses the entire 262144-token context window, reserving 4096 output:
`258048 * 0.165 / 1e6 + 4096 * 0.66 / 1e6 = USD 0.04528128`.
Proposed one-request authorization ceiling: **USD 0.05 before applicable taxes**;
no EUR conversion or provider-enforced monetary ceiling is claimed. Expected actual
cost is substantially lower; a timeout/cancellation can still be billed. Review
account balance/limits before execution and usage/billing afterward; stop after
this one request regardless of success. Delayed billing remains a limitation.

Expected validation: exact schema accepted; one stop-completed assistant string;
JSON -> actual PreparationDto; all seven required fields with closed objects and
bounds; no POI suggestions/weather considerations for this context; shared
contextual checks pass. Manually review all prose for Slovenian, unknown-data
handling and absence of invented facts/safety claims. Record sanitized model,
usage/cost and latency only; never Authorization, raw provider errors or key.
The private key will be loaded from the existing API environment file in-process,
used only in the fixed EU Authorization header, without shell arguments, logs,
file edits or exposure to mobile/Cloudflare. Synthetic coordinates contain no
personal hiking/GPS data. EU listing success does not replace this live check.

Remaining work: user approval for this one billable request; account-specific
quota/privacy/billing review and exact schema/latency/usage/language verification;
then separately scoped runtime activation. Expo UI/client, artifact scans, real
plan demonstrations and previous 002/003 live/device checks remain pending.
No billable generation was sent in this checkpoint.

## Step 3B authorized single live preflight — 2026-11-09

Status: **Technical API/schema preflight passed; content-quality review has
concerns; full feature acceptance remains pending.** The user explicitly approved
exactly one generation request with maximum estimated USD 0.05 before tax, the
prepared synthetic context, fixed EU endpoint/model, strict schema, 4096 output
tokens and 20s timeout. No retry, fallback or additional paid request was authorized.

### Actual execution and validation

A temporary runner outside the repository invoked the existing unmodified
`createMistralProvider`, `buildMistralRequest`, `PreparationDto.fromJson` and
`PreparationResponseSchema.parse`. It used the exact prepared synthetic context
above. A fetch wrapper observed allowlisted diagnostics from the same bounded
response stream, without another request. An exclusive attempt marker and a
single-dispatch guard prevented rerunning the paid attempt. No application code,
environment file, runtime activation, dependency or Git index was changed.

The initial runner stopped during local ESM module loading because the shared
workspace package did not expose the requested named export in that runner mode.
This happened before credential loading, attempt reservation or network access.
The temporary runner was corrected to use the existing tsx CommonJS loader; no
application fix or provider retry was involved.

- Generation requests sent: **exactly 1**; retries/fallbacks/additional paid
  requests: **0**. No new model-list, routing, weather or POI request was made.
- Endpoint: `https://api.eu.mistral.ai/v1/chat/completions`.
- Request/response model: **mistral-small-2603**, exact match.
- Complete request: **4890 bytes**; strict shared JSON Schema; max_tokens=4096;
  reasoning_effort=none; n=1; stream=false; service_tier=standard_only;
  redirects rejected; adapter deadline 20s.
- HTTP **200**; elapsed **7710 ms** including body/validation; headers arrived
  at **7693 ms**. Upstream body **2441 bytes**, within the 64 KiB cap.
- Exactly one choice; index/assistant role accepted; finish reason **stop**;
  no refusal or tool call; completed content is a plain JSON string.
- `PreparationDto.fromJson`: **passed**, actual class instance confirmed.
- Shared `PreparationResponseSchema` and contextual checks: **passed**; all
  seven suggestion fields valid; unavailable weather/POIs correctly produced
  empty `weatherConsiderations` and `poiSuggestions`; context-derived notices
  matched WEATHER_UNAVAILABLE, POIS_UNAVAILABLE and ELEVATION_UNAVAILABLE.
- Usage reported: **755 prompt + 637 completion = 1392 total tokens**;
  cached input **0**, reasoning tokens **0**; service tier **standard**.
- API-reported monetary cost: **not supplied** (no numeric cost field observed).
  Token-based calculation at the reviewed EU rates:
  `(755 * 0.165 + 637 * 0.66) / 1000000 = USD 0.000544995 before tax`,
  well below the authorized USD 0.05 estimate. This is a calculated estimate,
  not a billing receipt. Account usage/billing reconciliation remains pending;
  no dashboard balance, final debit or account quota was independently verified.

### Manual Slovenian and content review

Generated prose is recognizably Slovenian with unchanged English JSON keys.
It correctly describes the supplied 5.2 km distance, leaves unavailable-weather
and POI suggestion lists empty, and acknowledges missing weather, POI and
elevation information. No specific invented forecast or named POI was observed.

Quality concerns prevent treating this as polished/accepted hiking advice:
several grammatical errors and typos occur, for example “Za varno hoje”,
“med hoje” and “Poteha”. The output includes rescue-signaling and first-aid
packing suggestions despite the prompt's restriction on emergency/medical advice;
these require scope/content review rather than a claim of full prompt compliance.
General precautionary wording does not establish factual reliability or safety.
No prompt, validator, schema or test was changed to hide these concerns, and no
second generation was attempted.

### Security, verification and remaining work

Key loaded privately from the existing API environment file and used only in
Authorization to the fixed EU endpoint; no key, header or raw error body printed.
The sanitized result was checked against the actual key before printing/writing
its temporary diagnostic record. Before/after fingerprints confirmed both API
environment files and the two application source files unchanged. Only this
verification record was appended in the repository. `git diff --check` passed;
Git staging remained empty. No commit or push performed.

The prior offline gates (231 tests, workspace types and backend build) remain
recorded passes; they were not rerun for a documentation-only live checkpoint.
The exact EU/model/schema combination is now demonstrated by one successful live
call. Step 3B adapter implementation is ready for review and a separately
approved scoped implementation commit, with these content limitations recorded.
This does not authorize runtime activation or constitute full content/feature
acceptance. Any prompt/content change, further live request, runtime activation,
Expo implementation and real-plan/device demonstrations remain separate work.

## Step 3B final review and authorized implementation commit — 2026-11-09

The user authorized final review and one scoped implementation commit of only
`apps/api/src/preparation/provider.ts`, `apps/api/src/preparation/service.ts`,
`apps/api/test/preparation-provider.test.ts` and this verification record, using
`feat(007): integrate Mistral provider with validated JSON responses`. No push,
additional live request, runtime activation or Step 4 implementation was authorized.

Reviewed the four files against approved R2 and the narrower Step 3B scope.
No blocking implementation finding or specification conflict was identified;
no application/test correction was needed. Confirmed the fixed EU endpoint and
versioned model, exact structural JSON Schema, non-streaming single completion,
4096-token cap, no reasoning trace, request/body/content/final-envelope bounds,
20s provider and existing 40s overall deadlines, strict completed-answer parsing,
DTO validation and shared contextual checks. Invalid JSON/schema, refusal,
truncation, transport/HTTP/quota failures and timeouts produce safe errors.
Credential data is confined to upstream Authorization; no provider body/cause
or prompt logging, retry, model/region fallback or mock fallback was introduced.
Existing launcher isolation remains covered by its regression tests.

Disabled/default and development/test-only mock behavior remains unchanged;
mock does not read the Mistral key. Mistral requires explicit mode, nonblank key
and the distinct injected real generator; default application wiring supplies
no real generator. Key presence alone cannot activate it. Ordinary planning
remains independent. The documented single live result accurately distinguishes
successful technical API/schema validation from Slovenian/content acceptance
and calculated cost from unreported actual billing cost.

Re-ran `npm run verify`: **passed** workspace strict types, **231 tests**
(19 tooling, 156 API, 13 mobile unit, 10 mobile UI, 33 shared), no failed/skipped
tests, and backend build. `git diff --check` passed; added untracked source/test
files were also checked individually against `/dev/null`. Exact four-file staged
scope and staged whitespace are checked before committing; both protected API
environment-file fingerprints are checked before and after the commit without
printing their contents or hashes. Existing environment-example changes are
excluded. Current checkout is `main`; no branch change or merge is needed.
No additional live provider request was made during this review.

Remaining acceptance concerns: Slovenian grammar/typos; potentially inappropriate
or unsupported emergency/first-aid/safety advice; live factual grounding with
available weather/POIs and different real plans; account-specific quotas,
privacy/retention and billing reconciliation; native artifact scans and device
acceptance. One successful preflight cannot establish universal model compliance
or continued availability. Specification 007 is not marked fully accepted.

Step 4 is ready to begin as separately authorized offline/mock Expo UI/client
work against the approved shared contracts and endpoint. Default Mistral runtime
activation and further paid/live demonstrations remain separate authorized work.
No Step 4 code was implemented in this commit.
