# Development environment checkpoint — 2026-11-09

Scope: explicit development API environment loading, Node pin, safe health/config
checks, API/Expo launcher and physical-device networking documentation. No runtime
API contract or UI behavior changes. No new dependencies.

## Expected behavior and verification

- API loads optional apps/api/.env before imports; shell values override file
  values. Scripts never load .env.example. Environment precedence and missing-file
  behavior: scripts/test/dev-config.test.mjs.
- Node 24.22.2 is pinned in .nvmrc, root package engines, lockfile and CI. Launcher
  and checker reject a different runtime. Upgrade these together deliberately.
- dev:check validates key presence (not authenticity), port, public origin and
  exact health contract; errors omit configuration values. Configuration and mocked
  HTTP/JSON/network failures: scripts/test/dev-config.test.mjs.
- LAN selection uses one external IPv4 or an explicit local WALKIE_DEV_HOST;
  ambiguous addresses fail safely. Tests cover single/multiple interfaces,
  loopback exclusion and invalid overrides.
- Real local smoke: npm run dev:api started the watch process on a temporary port;
  npm run dev:check passed against its health endpoint using a synthetic key.
  After API shutdown the checker failed nonzero as expected. Output was checked
  for absence of the synthetic credential. No routing/provider call was made.

## Actual results

- npm run test:dev: passed all four development configuration tests.
- npm run verify: passed strict workspace type checks, four dev-tooling tests,
  existing 62 application tests and backend build (66 total; none skipped).
- npx expo install --check: passed from root and apps/mobile.
- git diff --check: passed.
- Combined API/Metro smoke: not run because port 8081 was already occupied.
  The existing process was preserved. Full combined-launcher behavior remains a
  pending manual check; no successful combined startup is claimed.

No local .env files were written. The pre-existing modified API .env.example was
preserved byte-for-byte; it remains unsuitable for staging while containing a
credential-looking value. The mobile template value was preserved with an added
comment explaining the explicit LAN mode. No staging, commits or pushes performed.

## Pending manual checks and limitations

- Scan Expo QR on Android and iOS on shared Wi-Fi; confirm both Metro and API
  connectivity, including explicit interface override on a multi-interface host.
- Confirm combined launcher's interactive Expo terminal and Ctrl+C behavior on
  supported developer platforms. Local API lifecycle smoke is not full Expo/device
  validation. Native bundles were not regenerated for tooling/docs changes.
- Recheck the existing two-tunnel fallback on a restricted network. Cloudflared
  and the optional Expo ngrok helper remain external prerequisites. Quick Tunnel
  URLs still require a local update when restarted; no account/DNS setup added.
- Health checks run from the computer, not the phone, and do not validate ORS keys
  with the provider. No live service or phone acceptance claimed.
- Milestone 003 manual acceptance D1–D5 remains pending and unchanged.

## LAN selection correction — 2026-11-09

The initial launcher rejected this Linux host because Wi-Fi, VMware and Docker
all exposed IPv4 addresses. Linux selection now uses an iproute2 route lookup
(no packet sent) to select the local interface/source used by the system route.
Missing/unsupported route tooling retains the single-address or explicit-host
fallback. An explicit WALKIE_DEV_HOST still takes precedence, including for VPNs.

Added a regression test with Wi-Fi plus VMware/Docker interfaces, explicit-host
precedence, missing tooling, invalid output and non-local route sources. Actual
host auto-selection succeeded. npm run verify passed all 67 tests, strict checks
and backend build; git diff --check passed. Phone connectivity and full combined
Expo startup remain pending; this verifies address selection, not Wi-Fi isolation.

## Confirmed-network workflow correction — 2026-11-09

The user's working setup requires two tunnels because direct Wi-Fi access fails.
The earlier LAN-oriented default did not address that requirement. npm run dev
now defaults to the API + Cloudflare + Expo/ngrok workflow. --tunnel is equivalent;
--lan remains optional, and --configured retains a separately managed API URL.

The launcher captures Cloudflare's fresh URL, waits for public API health, then
passes it directly to Expo with --clear and dotenv loading disabled. No manual
mobile URL edits are needed. Ignored .expo session metadata lets dev:check find
the active URL without printing it. Dead/invalid metadata is ignored. API/Expo
port checks avoid disturbing existing services; WALKIE_EXPO_PORT supports an
explicit alternate Metro port. Child failure or Ctrl+C cleans up the owned API,
Cloudflare and Expo process groups on the tested Linux host.

Initial live attempts received Cloudflare URLs but public DNS was not ready in
the short retry window. A diagnostic confirmed ENOTFOUND. Public readiness now
waits up to 90 seconds (plus any in-flight bounded request); Expo never starts
with an unhealthy URL. The initial Node --watch process also asserted on shutdown;
returned to the original tsx watch runner, retaining explicit Node env-file loading.

Added mocked tests for split URL log chunks, missing binary, premature exit,
timeout/cancellation, process startup order, fresh-URL injection, stale mobile URL
override, delayed public readiness, secret exclusion from public child processes,
cleanup on public failure/child exit, optional modes and checker session metadata.
Automated tests make no live provider/tunnel requests.

Final actual results:

- npm run verify: passed strict checks, 75 tests (13 development tooling,
  33 API, 13 mobile unit, 10 screen, 6 shared), and backend build; none skipped.
- Live combined smoke using a synthetic key and unused ports: API ready,
  Cloudflare public health ready, real Expo/ngrok tunnel connected and Metro
  health ready. SIGINT closed API and Metro ports. Synthetic key absent from logs.
  No ORS routing call was made. Existing processes were preserved.
- git diff --check: passed.
- Hash comparison: all pre-existing environment files/templates unchanged.

These local live-process results do not establish Android/iOS phone acceptance.
Scan the new Expo QR and request a real route to verify the user's device path.
Milestone 003 D1–D5 remain pending. Cloudflare/ngrok availability and network
policy remain external dependencies; failures stop the session with safe errors.

## Occupied-port recovery — 2026-11-09

The user reported that npm run dev stopped with a generic occupied-port error.
Inspection found an orphaned Walkie API listening on 3000 and no Metro on 8081.
The launcher now treats configured ports as preferences, chooses available ports
within the next 100 port numbers (bounded by 65535), reports substitutions, and
preserves existing processes. This supersedes the earlier fail-on-occupied-port
behavior to support the requested one-command startup. Other bind failures still
stop startup. Port selection cannot reserve a port against a concurrent process;
a later child startup failure still stops the owned session safely.

Acceptance mapping in scripts/test/dev-session.test.mjs:

- Free preferences remain unchanged; occupied and overlapping ports are avoided.
- Search is bounded; non-occupancy errors propagate rather than being hidden.
- A real occupied local listener is preserved and selected ports can be bound.
- Selected ports reach API environment, Cloudflare arguments, local health,
  Expo arguments and checker session metadata. The LAN checker also uses the
  active session's selected API port.

Actual Linux results:

- npm run verify: passed strict workspace checks, all 79 tests (17 development
  tooling, 33 API, 13 mobile unit, 10 screen, 6 shared), and backend build.
- Live npm run dev with a synthetic backend key: detected occupied 3000,
  started API on 3001, passed public Cloudflare health and connected Expo/ngrok
  on 8081. Local API health and Metro status both passed. No route/provider
  request was made.
- npm run dev:check with the synthetic key: passed configuration, local health
  and public health using session metadata for port 3001.
- SIGINT to the smoke launcher: exited successfully and released 3001/8081;
  the pre-existing listener on 3000 remained running.
- git diff --check: passed. No environment files or dependencies changed.

Phone QR/device confirmation and milestone 003 D1–D5 remain pending.

## Orphaned development groups — 2026-11-10

User report: tsx, cloudflared and Expo group leaders were reparented to PID 1 after
Ctrl+C, with backend/ngrok descendants still alive. The listed PIDs were already
absent when investigated; no unrelated Claude or existing development process was
signalled. Earlier port-release smoke evidence above was insufficient to establish
complete process-tree cleanup and is superseded by the checks below.

### Root cause and reproduction

The launcher intentionally detaches each child into its own process group. They
therefore do not receive the terminal's foreground-group Ctrl+C automatically.
Old stop() merely sent one SIGTERM per group, swallowed kill errors, and returned
without checking termination or escalating. Its handlers used process.once, so a
second signal could terminate the launcher while children were still running;
explicit stop() also removed signal handlers immediately. Group-leader exit does
not establish descendant exit. The old tests only asserted calls to an injected
kill function and port closure, not actual process disappearance.

An isolated reproduction using the original implementation launched three native
process groups, each with a descendant and SIGTERM handlers that kept it alive.
After stop() returned, the launcher stayed alive; sending it SIGINT after its
handlers had been removed ended it with all six owned processes still alive.
Exact test-owned PGIDs were then cleaned with SIGKILL. This demonstrates the
launcher defect without making claims about which dependency ignored a signal in
the user's past run, which had no signal trace available.

### Implementation and acceptance mapping

- Shutdown is one idempotent, awaitable promise. It cancels startup and prevents
  further launches, clears only its own session metadata, sends group SIGTERM,
  waits up to 1.5 seconds, escalates still-owned groups to SIGKILL and checks for
  another second. Referenced timers keep cleanup running after leader/stdio exit.
- Persistent SIGINT/SIGTERM handlers remain until cleanup finishes, then are
  removed. dev.mjs waits on the session's completion and preserves failure status.
- Only child groups created by the current startSession are considered. No saved
  metadata PID, occupied port, command-name match, user session or global process
  scan supplies termination targets. Finished groups are retired before escalation.
  Invalid/missing PIDs and ESRCH are safe; other signalling errors are reported.
- POSIX native regressions: scripts/test/dev-shutdown.test.mjs and isolated
  fixtures under scripts/test/fixtures. Actual leaders AND descendants must cease
  to exist after SIGINT/SIGTERM, repeated/mixed signals, startup interruption,
  leader exit, child failure and explicit stop. A second session running the same
  commands must remain alive until separately stopped. An npm wrapper receives
  a foreground-group SIGINT, reproducing terminal signal delivery to npm/shell.
- Injected regressions check idempotence/awaitability, exact TERM/KILL targets,
  no escalation to finished groups, signal-listener disposal, bounded error
  reporting and synchronous startup-failure cleanup. Existing startup, port,
  environment and credential filtering tests now await session.stop().

All fixtures use harmless local Node processes; health/tunnel boundaries are
injected. No real API/tunnel, Mistral request or environment-file read is needed.
POSIX native cases explicitly skip on Windows; Windows taskkill tree cleanup is
implemented but has no live-platform acceptance. SIGKILL or a crash of the launcher
cannot invoke handlers; daemons that deliberately create a new session/group are
outside the inherited process-group guarantee. Existing orphans are not adopted.

Phase 2A tracked diff and new HikingResults.tsx were checksummed before this task
and remain unchanged. apps/api/.env.example SHA-256 at task start:
`80eea73e4f985dc1cae55c0ea03bcdc53bab3e3d247e02b90b334064679e7e18`.
No staging, commit or push is authorized or performed.

### Final results — Linux, Node 24.22.2

- **Passed:** original-code isolated orphan reproduction (all three leaders and
  their descendants survived old stop; test-owned groups subsequently removed).
- **Passed:** `node --test scripts/test/dev-shutdown.test.mjs` during development:
  first seven native/lifecycle cases, then eight including npm foreground-group
  shutdown. The two later failure-path cases passed in the full verification.
- **Passed:** `npm run test:dev` during development (27 cases at that point).
- **Passed:** final `npm run verify`: strict types, **356 tests**, zero failed or
  skipped (30 tooling, 186 API, 41 mobile unit, 58 mobile UI, 41 shared), API build.
  Ten tooling regressions added; application assertions and Phase 2A are intact.
- **Passed:** independent `npm run typecheck`; `git diff --check`.
- **Passed:** no test worker/driver processes remained after verification.
- **Passed:** environment template checksum matches the initial value. Phase 2A
  tracked-diff SHA-256 remains
  `48b6365dc9ff7b02819989742ec8ab546e3b8fc1be45d768daae852e19d9c491`;
  new HikingResults.tsx remains
  `56bad7ba7db52c39b4325ca0c5a914028ca0f3055022fa15f66bae621761e8e0`.
  Git staging remains empty.

Interactive Expo raw-terminal Ctrl+C and actual cloudflared/ngrok shutdown still
need a manual user session check. The npm foreground signal and actual OS process
cleanup tests establish local POSIX lifecycle behavior, not remote tunnel service
availability. No live provider or billable Mistral request was made. No new
runtime dependencies or mobile changes; native exports were not rerun for this
launcher-only fix. Windows/macOS native acceptance remains pending.

### Authorized finalization review — 2026-11-10

The user authorized a separate `fix(dev): clean up development processes on shutdown`
commit, followed by the Phase 2A UI commit, with no push. Earlier no-commit notes
above describe the implementation checkpoint. Review includes launcher code,
all ten new regressions, both native fixtures and related documentation. Only
scripts/dev.mjs, scripts/dev-session.mjs, scripts/test/dev-session.test.mjs,
scripts/test/dev-shutdown.test.mjs, scripts/test/fixtures/dev-session-driver.mjs,
scripts/test/fixtures/dev-worker.mjs, docs/ROUTE_PLANNING.md and this record belong
to the launcher commit; UI files and the environment template are excluded.

Fresh combined-working-tree verification passed: `npm run verify` (**356 tests**,
zero failed/skipped, strict types and API build), independent `npm run typecheck`,
Expo dependency compatibility and Android/iOS exports outside the repository,
and `git diff --check`. These include the uncommitted Phase 2A tests; this is not
a claim of a separate baseline-only launcher verification run.

The user's physical iPhone UI review does not confirm real launcher shutdown.
**Manual Ctrl+C cleanup remains pending** until the user explicitly confirms a
post-shutdown process check. Automated process-group regressions remain passed.
No Mistral request, unrelated-process termination or environment-file edit was
performed during finalization. The environment checksum still matches the value
recorded above. No push is authorized.

## Development-client launcher — 2026-11-23

User-authorized tooling scope; no application milestone or API contract change.
`npm run dev -- --dev-client` selects the installed native development build,
with `walkie` scheme, API/Cloudflare and Metro/ngrok tunnels. Expo Go stays the
default. The explicit mode refuses an occupied API port instead of selecting a
fallback; previous occupied-port recovery remains for Expo Go. Both modes now
report a missing apps/api/.env before reading credentials or spawning children.
This supersedes optional-file launcher behavior; low-level environment readers
and the standalone API still support shell configuration as before.

Acceptance mapping (scripts/test/dev-session.test.mjs):

- `development build options compose...`: default, explicit mode, combined LAN,
  invalid, duplicate and conflicting flags.
- `missing private env is explicit...`: required file, occupied 3000, other bind
  errors and successful preflight; no termination of existing processes.
- `development build waits for Metro...`: API -> Cloudflare -> Metro, exact CLI
  arguments, fresh API URL, transient Metro readiness, requested deep-link QR using
  the bundle tunnel rather than the API origin, suppression of Expo's alternative QR.
- `invalid Metro links never become QR codes...`: malformed/unsafe links, old and
  new Expo link forms, failed readiness and owned-child cleanup.

The installed Expo CLI uses a newer `walkie://?__expo_url=…` link. The launcher
reads GET /_expo/open and reuses Expo's installed QR renderer to emit the requested
`walkie://expo-development-client/?url=…` form. No dependencies added; these CLI
internals should be rechecked when upgrading Expo.

Actual Linux/Node 24.22.2 checks: port 3000 had no listening process (`lsof -nP
-iTCP:3000 -sTCP:LISTEN`). `npm run dev -- --dev-client` exited 1 with the explicit
missing apps/api/.env message before starting children. No env files were changed.
Live API/tunnel startup and QR scanning on an installed native client remain
pending: private API configuration is absent in this checkout. Automated tunnel
and Metro tests use controlled boundaries and do not establish device acceptance.

Final verification: `npm ci --include=dev` completed; `npm run verify` passed
protobuf drift/compilation, strict workspace typechecks, 511 tests (34 tooling,
204 API, 70 mobile unit, 162 UI, 41 shared; zero failed/skipped), and API build.
`git diff --check` passed. No new dependency or environment-file changes.
