# Route-preview repair — 2026-11-17

## Scope and request trace

User authorized investigation and repair of automatic Details previews only, with
no commits, pushes, merges, protected environment edits or synthetic geometry.
`useRoutePreview` → `requestRoutePreview` (alias of `requestPlan`) →
`POST /api/hikes/plan` → `createRouter` → ORS foot-hiking GeoJSON → validated
shared response → Details map/cache → existing 3D action. Published catalogue
information does not call ORS and can succeed independently.

## Findings and application fixes

- Both workspaces declare and resolve `@connectrpc/connect@2.3.0`; `npm ls
  @connectrpc/connect --depth=1` passed. The earlier missing dependency was not
  reproduced. No dependencies were added.
- Backend ORS key was present and matched the private file; values were never
  printed. Expo's runtime API origin matched the active Cloudflare session and
  `EXPO_NO_DOTENV=1`. Original public `/api/health` returned 200. Health does not
  verify routing.
- The old hardcoded `api.openrouteservice.org/v2/directions/foot-hiking/geojson`
  returned HTTP 500 after approximately 10.2 seconds for both exact presets,
  with a provider proxy failure. The application aborted at 10 seconds and
  returned HTTP 503 / ROUTING_UNAVAILABLE, mapped to the reported Slovenian copy.
- ORS's [official migration notice](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912)
  retires that hostname and specifies
  `api.heigit.org/openrouteservice/v2/directions`. Updated the fixed adapter URL.
- The replacement returned valid geometry with the same key. An initial
  Lovrenška request took 15.7 seconds, exceeding the original ten-second deadline.
  Routing is now bounded at 20 seconds; mobile at 35 seconds to allow unchanged
  parallel eight-second enrichment plus transport. Updated the specifications
  and API/development documentation explicitly; deadline assertions retain exact
  boundary checks and add slow-success cases.
- Added controlled backend diagnostics for missing credentials, HTTP status,
  timeout, network and malformed responses. No raw errors, bodies or secrets are
  logged; public envelopes and mobile network/timeout messages remain unchanged.
- The replacement endpoint subsequently also returned intermittent HTTP failures
  and timeouts. An application fix cannot guarantee upstream availability.

## Live evidence and limits

Through the actual mobile request function and running local Express API, both
exact catalogue presets passed with real ORS geometry and shared validation:

- Lovrenška: 395 coordinates, 10,351.2 m, 7,452.8 s, 1,162.4 m ascent;
  end-to-end 2.702 seconds in the successful local check.
- Storžič: 178 coordinates, 2,426.9 m, 4,022.4 s, 1,016.4 m ascent;
  end-to-end 1.956 seconds in the successful local check.
- Weather was available and POIs unavailable in those successful responses;
  partial enrichment correctly preserved the route.

A final fresh in-process Express check through the same mobile client passed
both real routes again: Lovrenška in 583 ms and Storžič in 500 ms, with the
same coordinate counts and statistics. The temporary verification server closed
after the check.

Later HTTPS tunnel requests reached Express but returned routing-unavailable
responses during upstream failures; no successful full public preview is claimed.
During startup, a newly generated Cloudflare hostname briefly failed local DNS
while public DNS resolved it. A second startup eventually passed public health
and Expo/ngrok connected. HTTPS health also passed with verified TLS and explicit
public DNS resolution. No DNS settings or environment files were changed.

Available original Expo JSONL logs show a successful iOS bundle and a later
60-second device connection timeout. They do not contain the original preview's
HTTP error. Original API stdout was attached to another terminal without a
persistent routing log; the API failure was reproduced directly instead. New
routing diagnostics make subsequent upstream failures inspectable.

Physical iPhone map rendering and interaction remain pending. Existing screen
regressions verify that valid automatic geometry enables “Ogled v 3D”, the same
geometry reaches 3D, and failures keep it disabled. This is automated evidence,
not a claim of a physical-device pass. Android device verification also pending.

## Verification

- PASS `npm run verify`: protobuf drift, strict workspace types, 30 development
  tests, 204 API tests, 68 mobile unit tests, 157 mobile UI tests (8 suites),
  41 shared tests, API build.
- PASS focused `npm run test:ui -w @walkie/mobile -- --runTestsByPath
  test/NavigationPreview.ui.test.tsx test/RoutePreview.ui.test.tsx`: 9 tests.
- PASS `npx expo install --check` from apps/mobile: dependencies up to date.
- PASS `CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-preview-fix-export` from apps/mobile.
- PASS `git diff --check`.

Changed implementation: apps/api/src/routing/ors.ts, apps/api/src/app.ts,
apps/mobile/src/api.ts. Changed regressions: apps/api/test/routing.test.ts and
apps/mobile/test/api.test.ts. Documentation: docs/API_CONTRACT.md,
docs/ROUTE_PLANNING.md, specs/002-route-planning/spec.md,
specs/003-weather-and-pois/spec.md and this record.

Remaining work: repeat the complete public-tunnel/iPhone workflow while ORS is
available. No decision requiring user approval; no commit/push/merge performed.
