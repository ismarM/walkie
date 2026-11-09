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
