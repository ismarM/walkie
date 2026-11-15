# Milestone 3 verification history

Entries below retain the scope/results of each checkpoint. Current M3D audit and
final results are at the end; earlier pending approvals are historical.

# M3A checkpoint — 2026-11-15

Status: architecture/contract draft ready for review; implementation and acceptance pending.

Base inspected: feat/navigation-route-details at e17c23181b0ffc573490f017e4c5a7a61a9f3b1c.
Created feat/grpc-integration directly from that branch. Original thread checkout
was t3/grpc-integration at 0626d4c, so it was not used as the implementation base.
Worktree was clean before switching. No commits, pushes, merges or billable calls.

Read required project documents, M2 handoff/navigation design, catalogue/details/
photo adapters, Express app/server, package manifests, development tunnel lifecycle,
and testing policy. Searched assignment references and inspected project DOCX;
no Assignment 5 marking rubric located. User prompt defines proposed M3 scope.
Consulted official Expo, Connect and gRPC sources linked in spec.md.

Files added: spec.md, catalogue.proto and this record under specs/008-grpc-catalogue.
No runtime changes, dependencies installed or protected environment-template edits.

Verification: git diff --check passed for this documentation checkpoint.
The .proto is a draft, not compiled or generated. No new tests executed; no assertion
that the reported 460-test M2 baseline was rerun here. Typecheck/build/Expo exports,
transport integration tests, physical iPhone/Android checks and GitHub submission
are pending implementation. Documentation review cannot prove Expo Go compatibility.

Approval needed: gRPC-Web architecture (including academic interpretation), bounded
feasibility spike and proposed dependencies; additive RPC panel before M3C. Do not
proceed into M3B until approved. Commit/push/merge authorization remains separate.

## M3B bounded spike — 2026-11-15

User approved only the feasibility spike, not the full four-method feature.
Implemented two methods in a separately named spike protobuf service; draft full
contract remains unimplemented. Added shared canonical catalogue and wire mapping,
Express binary gRPC-Web transport, injected mobile client, opt-in modal panel,
shutdown handler, codegen/probe scripts, focused HTTP and UI tests. Home/Details
styles/assets, existing REST contracts and environment files were not modified.
See SPIKE.md for complete iPhone commands, dependency purposes and limitations.

Executed:

- npm ci --include=dev: passed (existing audit reported 23 vulnerabilities; no
  automatic dependency remediation attempted).
- npm run typecheck: passed. Initial implementation type error corrected.
- npx tsx --test apps/api/test/catalogue-spike.test.ts: 4 passed, exercising real
  HTTP transport and the actual mobile adapter with Node fetch.
- Focused CatalogueSpike UI suite: 2 passed. Initial harness failures corrected by
  awaiting RNTL async interactions and returning a removable AppState subscription;
  assertions were preserved. No implementation behavior was relaxed.
- npm run verify: 466 passed (30 development, 191 backend, 66 mobile unit,
  138 UI, 41 shared); strict typechecks and backend build passed.
- npm run grpc:check: passed; regenerated source SHA-256 unchanged.
- npx expo install --check: dependencies up to date.
- Android/iOS Expo exports to /tmp/walkie-grpc-export: passed.
- git diff --check: passed. Protected apps/api/.env.example diff against e17c231
  empty. Canonical catalogue/type/search text compared exactly with original: passed.

Live transport smoke: started the API directly via PORT=3097 npx tsx
apps/api/src/server.ts without reading provider environment files. Started
cloudflared tunnel --url http://127.0.0.1:3097 --no-autoupdate. Executed npm run
grpc:probe against the temporary HTTPS origin: unary returned four records; stream
produced four distinct protobuf messages and OK terminal status. Node decode times
were 1,794,751,042,871–872 ms (all within roughly 1 ms). This proves protocol
framing through Cloudflare, NOT incremental iPhone rendering or native fetch.
No private tunnel URL stored in the repository. API and tunnel stopped with SIGINT;
subsequent local health connection was refused.

Pending: physical iPhone Expo Go binary-fetch/abort interoperability and observable
incremental rendering, Android device acceptance and native interaction/regression
review. No claim that feasibility gate passed. Production stream has no delays;
small records may coalesce into a single UI commit. Controlled blocked-producer
tests prove pre-completion receipt/cancellation only at the local HTTP boundary.
No commit, push, merge, full catalogue integration or billable provider calls.

## User-reported device result and M3B completion checkpoint

The user reports that unary RPC, server streaming, cancellation and error handling
worked on a physical iPhone using Expo Go through Cloudflare, and explicitly approves
the gRPC-Web / Connect-ES / expo/fetch architecture for continued development. This
supersedes the earlier pending architecture approval. Device model/iOS/Expo Go
versions and frame-level incremental render evidence were not supplied; Android
acceptance is not implied. No repeat live/billable provider request was made here.

M3B scope and requirement-to-test mapping: M3B.md. The single existing service now
has ListRoutes, GetRouteDetails, SearchRoutes and StreamRoutes. Historical namespace
and existing paths are retained. All records/provenance originate in the shared
catalogue. New details responses mark geometry/waypoints not-sourced. Domain logic
(service.ts) has no transport dependencies. The temporary mobile panel and all
existing Home/Details/Planner/Preparation UI are unchanged from the accepted spike.

Changes in this M3B completion step:

- Added apps/api/src/catalogue/service.ts and test/catalogue-service.test.ts.
- Extended apps/api/src/catalogue/transport.ts and test/catalogue-spike.test.ts.
- Extracted/tested bounded shutdown in apps/api/src/shutdown.ts.
- Extended packages/shared/proto/walkie/spike/v1/catalogue.proto and regenerated
  packages/shared/src/gen/walkie/spike/v1/catalogue_pb.ts.
- Added scripts/check-grpc-codegen.mjs; package.json now includes non-mutating
  generation drift checking in npm run verify (also used by existing CI).
- Updated docs/API_CONTRACT.md, ARCHITECTURE.md, DEVELOPMENT_PLAN.md, TESTING.md,
  ROUTE_PLANNING.md;
  added M3B.md and updated spec.md, SPIKE.md, historical catalogue.proto and this
  record under specs/008-grpc-catalogue. No additional dependencies in this step.

The malformed-byte test initially expected INVALID_ARGUMENT. Installed Connect's
binary deserializer returns INTERNAL before handler invocation. M3B.md records the
explicit specification correction, old/new expectation and boundary rationale.
Tests still require every malformed request to reject with the exact documented
code; decoded invalid values still require INVALID_ARGUMENT. Oversized messages
require RESOURCE_EXHAUSTED. An initial strict-typecheck error in the new test's
partial-result array was fixed with an explicit string[] annotation.

M3C readiness: server and protobuf contract are ready for approved mobile adapter/UI
work. Four-method user-triggered presentation and device regression checks are M3C;
full GitHub submission remains M3D and requires separate commit/push authorization.
Current strict wire-to-domain validator accepts only the current catalogue version;
remote catalogue evolution needs an explicit later contract/validation decision.
Small streamed records can coalesce into a network chunk or React commit; protocol
messages are separate and no artificial delays are introduced. No native HTTP/2
gRPC, client/bidirectional streaming or Android-device claim is made.

M3B completion verification (2026-11-15, Linux / Node 24.22.2):

- npm ci --include=dev: passed. Existing audit reports 23 vulnerabilities; no
  dependency versions/remediation changed in this completion step.
- npx tsx --test apps/api/test/catalogue-service.test.ts apps/api/test/catalogue-spike.test.ts:
  13 passed after the documented malformed-byte expectation correction.
- npm run verify: passed, including non-mutating protobuf build/codegen drift check,
  strict workspace typechecks, 475 tests (30 dev, 200 API, 66 mobile unit, 138 UI,
  41 shared) and backend build. Build emits its existing bundle-size warning at
  approximately 1.1 MB; no build failure. No remote CI run implied.
- npx --no-install expo install --check (apps/mobile): dependencies up to date.
- CI=1 npx --no-install expo export --platform android --platform ios
  --output-dir /tmp/walkie-m3b-export (apps/mobile): passed both platforms.
  An earlier Expo command overlapped npm ci and was stopped when npm reported the
  local package temporarily unavailable; the successful run followed installation.
- npm run grpc:check: passed after documentation updates; generated sources match.
- git diff --check: passed. git diff --exit-code e17c231 -- apps/api/.env.example:
  passed/empty. No other environment file was edited.

No new device pass is inferred for GetRouteDetails/SearchRoutes or Android. M3B
server implementation is complete for review; stop before M3C pending approval.
No commits, pushes, merges or billable Mistral requests were made.

## M3C mobile integration checkpoint — 2026-11-15

User approved M3B and authorized meaningful four-method mobile integration, preserving
bundled Home/Details, planning/Preparation, transport and developer-panel access.
Implemented the scoped [M3C UX, exact file manifest and iPhone checklist](M3C.md).
No dependencies, protobuf/generated files, backend implementation, environment files
or source facts were changed in this step. Existing REST and Mistral behavior remain.

UI -> adapter mapping: expanded Home Poti s spleta opens a retained catalogue with
no fetch; Naloži poti calls ListRoutes, submitted search calls SearchRoutes,
Prikazuj sproti calls StreamRoutes, online-card selection calls GetRouteDetails.
Only validated remote records are rendered. Source/photograph attribution remains
accessible. Remote Details reuse the original presentation and shared favorites;
explicit bundled fallback is labelled. No automatic plan or AI generation.

Request hook uses synchronous ownership keys, AbortController, per-request identity,
active-screen guard and background/unmount cleanup. Query changes clear mismatched
results without sending requests; partial streams retain visibly incomplete rows
on cancellation/error. Retry starts cleanly. No artificial production delays.
The strict current-catalogue response validator remains an intentional version bound.

Executed successfully on Linux / Node 24.22.2:

- npm run verify: 486 tests passed (30 dev, 202 API, 67 mobile unit, 146 UI,
  41 shared), protobuf compilation/drift check, strict typechecks and backend build.
- npm run typecheck: separately passed after final code changes.
- npm run grpc:check: passed after documentation updates; no generated-source drift.
- npx --no-install expo install --check (apps/mobile): dependencies up to date.
- CI=1 npx --no-install expo export --platform android --platform ios
  --output-dir /tmp/walkie-m3c-export (apps/mobile): passed both platforms.
- git diff --check: passed. Protected apps/api/.env.example diff against e17c231
  empty. No environment file writes were made.
- Focused UI suite and real binary mobile-adapter HTTP cases were run before full
  verification. The initial new UI harness had exact-text matcher expectations
  written as substrings and lacked a safe-area provider for standalone Details;
  corrected to exact documented Slovenian messages and the production-equivalent
  provider setup. Assertions were not weakened; existing tests remain intact.

Evidence includes all four adapter calls from user actions, all four actual RPC paths
from the mobile adapter over HTTP, validation/unknown IDs, malformed/duplicate/wrong-ID
responses, query races, in-flight duplicate suppression, message-by-message processing,
cancel/retry/partial failure, navigation/background cleanup, explicit bundled access,
and retained complete plan/map/Preparation checklist/favorites through online browsing.
Existing feasibility UI/transport tests are retained. No remote CI or physical M3C
acceptance is inferred from these results.

Physical-iPhone M3C UX review remains pending. Optional EXPO_PUBLIC_GRPC_SPIKE=1
logs real-catalogue message/terminal events in the development console; logs prove
decoded messages, not separate painted frames. Actual intermediate rendering must
be recorded independently on the phone, and may coalesce for this small catalogue.
Android device, responsiveness/accessibility and M3D submission remain pending.
No paid Mistral requests, commits, pushes or merges. Stop for user iPhone review.

## M3D final assignment audit — 2026-11-15

The user confirms M3C's main real-catalogue functionality on a physical iPhone:
load, search, route details and streaming via Expo Go/Cloudflare. M3D final verification,
commits and pushing feat/grpc-integration are authorized; merging/later milestones
remain out of scope. Device model/OS/version and intermediate painted frames were
not supplied. Earlier spike cancellation/error confirmation remains separate evidence.
Academic acceptance of gRPC-Web has not been explicitly confirmed by the instructor.

Current professor-facing guide and requirement mapping: [spec.md](spec.md).
M3B/M3C and earlier entries are historical checkpoints, not current approval gates.
The redundant M3A proposal proto was removed so there is one active proto contract.
SPIKE.md is now a short historical pointer rather than obsolete launch instructions.

Final code/architecture review:

- Shared catalogue is the only authoritative factual dataset. Records/types/search
  are unchanged from e17c231; only the final blank line was trimmed for Git whitespace.
- Single walkie.spike.v1.CatalogueSpikeService registers four methods. Active proto
  and generated descriptors encode binary structured messages; service namespace
  stays compatible. No native HTTP/2 gRPC or REST-to-gRPC bridge is claimed.
- Domain validation/search/lookup is isolated from Connect/Express/protobuf.
  ID, query, missing-data and source/photo/preset semantics are preserved.
- The mobile adapter constructs records from received fields after strict current-
  catalogue validation, checks details identity and rejects duplicate lists/stream
  sequences. Local availability is never silently reported as remote success.
- Explicit actions call each RPC; no startup RPC, automatic query fetch, ORS request
  or paid Mistral generation is introduced. Home/Details pixels and assets remain;
  the small online catalogue reuses existing cards and Details presentation.
- Synchronous in-flight ownership guards reject repeated pending actions; obsolete
  callbacks cannot overwrite new results. Edits, hidden catalogue, background,
  unmount and explicit cancellation abort resources. Partial/error states stay clear.
- Stream is a real async generator of distinct responses, not a delayed array.
  Tests cover pre-completion delivery, abort propagation, trailers/deadlines,
  partial error and bounded five-second server shutdown.
- Planner/native map and revision-keyed Preparation stay owned by the existing
  session; regression tests preserve plan/map/checklist/favorites through browsing.
- Source/asset licences remain accessible; missing geometry/waypoints stay not-sourced.
  No source facts, ORS/Mistral behavior, protected environment templates or assignment
  directories naloga1/2/3 changed.

Panel retirement: removed SpikePanel, its flag/logging branch and narrow adapter
alias after real-interface device acceptance. Both original UI test cases were
migrated to CatalogueRegression.ui.test.tsx with real catalogue controls: partial
append, cancellation, stale rejection, four-record unary retry, network error and
explicit successful retry. English technical diagnostics are replaced by the
specified safe Slovenian error, not an exposed raw failure. Total assertion scope
is preserved; existing transport and seven catalogue UI cases remain.

Staged whitespace inspection found extra final blank lines in new catalogue and
generated source. Codegen now applies the same EOF normalization during explicit
generation and temporary-directory drift checking, preserving the whole descriptor
content. This fixes output reproducibly instead of bypassing whitespace checks.

Live final smoke: API started directly without dotenv/provider calls on local port
3097; temporary Cloudflare HTTPS tunnel created. npm run grpc:probe against that
origin passed all four methods: ListRoutes=4, SearchRoutes(STORZIC)=Storžič,
GetRouteDetails(ojstrica)=Ojstrica/not-sourced, StreamRoutes=4 distinct decoded
messages and OK terminal status. Messages decoded within about 2 ms. No private
origin stored here. This proves wire messages through the tunnel, not physical
frame timing. Both owned processes stopped with SIGINT after the smoke check.

Final reproducible verification on Linux / Node 24.22.2:

- npm ci --include=dev: passed. Existing dependency audit reports 23 vulnerabilities;
  no unrelated dependency remediation was performed.
- npm run verify: passed, including protobuf build/drift, strict workspace typechecks,
  all 486 tests (30 development, 202 API, 67 mobile unit, 146 UI, 41 shared) and backend
  build. Nonfatal build bundle-size warning remains approximately 1.1 MB.
- npm run typecheck: separately passed after final source changes.
- npm run grpc:generate: regenerated normalized descriptors; npm run grpc:check passed.
- npx --no-install expo install --check (apps/mobile): dependencies up to date.
- CI=1 npx --no-install expo export --platform android --platform ios
  --output-dir /tmp/walkie-m3d-export (apps/mobile): both passed after final changes.
- git diff --check AND git diff --cached --check: passed after adding new files and
  applying reproducible EOF normalization (the unstaged check alone omits untracked files).
- Protected apps/api/.env.example and naloga1/2/3 diff against e17c231: empty.
- SHA-256 comparison of local apps/*/.env* files before/after finalization: unchanged.
  Private values were not printed or stored in repository evidence.
- Staged-source scan for known privately configured credentials, credential patterns,
  environment files and build artifacts: passed. Generated shared TypeScript is
  necessary source, not a committed build bundle. Mobile Android/iOS exported bundles
  also passed the known-secret byte scan. These bounded checks do not claim a formal
  security audit of every historical repository file.
- Fresh Cloudflare all-four-method probe passed as described above. Owned API and
  tunnel stopped; no billable Mistral or other provider request was made.

Implementation commit: 9adb1ce3f62248d89dbc84526d87362816af3ba0. Documentation is recorded in a separate final
commit. Submission is the authorized normal push to origin/feat/grpc-integration;
remote ref confirmation and final hashes/status are reported after that operation.
No main merge, other-branch change, new milestone or independent remote-CI pass is
claimed. Instructor protocol acceptance, Android-device acceptance and unspecified
physical error/race/accessibility/frame scenarios remain open, despite main iPhone
functionality being user-confirmed. No academic submission portal action is implied
by publishing the branch to GitHub.
