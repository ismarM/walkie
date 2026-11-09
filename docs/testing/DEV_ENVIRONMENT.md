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
