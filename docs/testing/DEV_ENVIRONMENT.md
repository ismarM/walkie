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
