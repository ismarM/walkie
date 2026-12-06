# Stabilization evidence — 2026-12-06

Scope: diagnose the user's iPhone “Načrtovanje ni na voljo” report, stabilize
planning and document the existing system. No F5, redesign, `.env` changes,
Mistral calls or PR #13 merge.

## Findings and limits

**The original iPhone failure has not yet been reproduced or attributed.** No
current API/Metro/tunnel processes existed at inspection. The retained
`/tmp/walkie-device.log` belonged to the earlier session and contained startup
output, not the failed planning request. The error text maps several HTTP /
transport failures to the same safe message; it cannot identify ORS as the cause.
No physical device was attached to Metro's inspector during the checks below.

Confirmed current connection failures:

- First fresh startup: system DNS initially returned ENOTFOUND for the newly
  issued Cloudflare hostname. Both 1.1.1.1 and 8.8.8.8 resolved it; an HTTPS
  request with explicit address resolution returned health 200. Local DNS later
  resolved it and startup advanced. System DNS settings were not changed.
- That session's Metro/ngrok startup timed out and the launcher cleaned up.
- Second startup printed a valid local Metro manifest and QR, but its public
  ngrok origin subsequently timed out, then returned HTTP 404 with
  `ngrok-error-code: ERR_NGROK_3200`. Expo logged “Tunnel connection has been
  closed”. The API Cloudflare tunnel continued serving successful plans.
  A printed QR/local Metro manifest therefore does not prove a working public
  Metro connection.

These demonstrate development transport instability. They are **not proof** of
what produced the user's earlier in-app planning error. Pending: fresh iPhone
request, screen/route/points, time, mobile HTTP result, matching backend result,
and successful rendering/recalculation through that same device connection.

## Changes

- API planning responses carry a generated `X-Walkie-Request-Id`. Development
  logs record only ID, status and elapsed time. Existing ORS logs retain safe
  reason/status fields; no request coordinates, credentials or provider bodies.
- Mobile development logs record planning origin, status/request ID/timing and
  controlled failure category. No UI redesign or route behavior change.
- Replaced obsolete architecture assumptions with a code-based ownership/data-flow
  map; updated device runbook and milestone/Git handoff.

## Live checks (computer through the public API tunnel; not device acceptance)

Used real `apps/mobile/src/api.ts` → Cloudflare → Express → ORS → response
validation. No fake route fixtures, Overpass mirror changes or Mistral calls.

| Request | Result | Client elapsed | Request ID |
|---|---|---|---|
| Lovrenška jezera preset | 200; 10351.2 m; 395 vertices; 1 leg | 8459 ms | `bcd46d75-ba0b-4504-9776-8326284147c5` |
| Storžič preset | 200; 2426.9 m; 178 vertices; 1 leg | 462 ms | `f7c79edd-9d60-4aa4-a476-6f8beaa27a0e` |
| Piramida preset | 200; 1043.7 m; 67 vertices; 1 leg | 174 ms | `c2dcf4d4-e292-45c0-a1ee-8e174255b335` |
| Storžič + via at actual returned geometry vertex | 200; 2616 m; 178 vertices; 2 legs | 8240 ms | `50634607-238c-4233-9ee1-72963dc1b8cf` |

All three presets returned available weather and unavailable legacy POIs.
The route remained successful as required. Direct ORS with this worktree's
configured key also returned 200. This rules out a continuously invalid key in
this inspected configuration, not intermittent quota/provider problems elsewhere.

`mobile:check` passed against the active API origin: Node, dependency versions,
Firebase/Google variable presence and backend health. The local iOS Metro manifest
reported Walkie / scheme `walkie` / bundle ID `si.walkie.app`; public Metro bundle
retrieval failed with the ngrok connection problem. Thus bundle origin and
physical device execution were not established by that check.

## Automated checkpoint

- Initial `npm run verify`: failed after the new diagnostic used React Native's
  `__DEV__` without a declaration in Node's cross-app contract-test compilation.
  Fixed the declaration; no assertions removed.
- Subsequent `npm run verify`: passed (protobuf drift, strict types, dev 41,
  API 227, mobile unit 88, UI 183, shared 57, backend build).
- `npm run test:rules`: passed (1 test, Firestore emulator).
- `cd apps/mobile && npx expo install --check`: passed, dependencies up to date.
- `git diff --check`: passed at the checkpoint.

The API diagnostic regression checks correlation for success/failure and verifies
that only the three permitted log fields appear. These results do not prove a
physical iPhone flow or acceptance of F4. Later edits/checks are recorded below.

## Confirmed transport correction

The installed Expo CLI supports `--tunnel expo` and `--tunnel ngrok`; the launcher
had forced the legacy ngrok provider. An isolated run with `--tunnel expo`
returned the iOS manifest and its JavaScript bundle over public HTTPS (both 200,
9,567,736 bundle characters). In memory, the served bundle contained the active
API origin and neither configured ORS nor Mistral private key value. Only boolean
results were printed; no bundle or secrets were committed.

The launcher now explicitly uses the installed Expo provider and checks the iOS
manifest through the advertised public URL before issuing a QR. A failed public
manifest causes cleanup and no QR. This fixes the demonstrated startup path; it
does not establish the original in-app error's cause or guarantee future uptime.
No native code or dependency was changed; these edits do not require another EAS
build.

Specification correction: previous launcher tests asserted `--tunnel ngrok` as
an implementation choice. Their provider expectation now asserts `expo` following
the measured ngrok failure/Expo success. All existing ordering, configuration,
secret isolation and cleanup assertions remain. A new test checks public-manifest
success, HTTP/HTML/network failures, mismatched asset origins and no-QR cleanup.
`npm run test:dev` passed 42/42 after this change.

## Final local checkpoint

- `npm run verify`: passed after all source/launcher changes (dev 42, API 227,
  mobile unit 88, UI 183, shared 57; protobuf check, types and backend build pass).
- Corrected `npm run device`: running, with API public health and public iOS Metro
  manifest checks passing before QR generation. Repeated `mobile:check`: passed.
- Fresh public Expo manifest and iOS bundle both returned 200. The served bundle
  includes the fresh API origin; neither configured private provider value appears.
- Firestore rules test and Expo compatibility check passed as recorded above;
  subsequent changes did not alter rules or dependencies.
- Source changes are uncommitted/local. No push or merge. Root EAS/app files that
  existed at task start remain untouched. PR #13 remains open/draft.
- **Still pending**: the user's original failing device request and physical-device
  end-to-end pass. A fresh QR and targeted device checklist have been provided;
  the session is left running for that reproduction. Stabilization is not declared
  complete until this evidence exists.

## User device evidence after the corrected session

- User confirms the current API health URL opens successfully in iPhone Safari.
- Both Planner and Create produced the original planning error (exact points not
  yet supplied).
- The next phone launch fails while naming the **old ngrok Metro origin**, not the
  current Expo origin. This is a stale development-server launch; its source
  (previous QR image versus dev-client history) has not been established.
- Decoded the current on-disk QR with `zbarimg --quiet --raw`: it contains the
  current Expo tunnel URL. Rechecked public iOS manifest (200, Walkie/walkie) and
  `mobile:check` (pass). Provided a separate immutable QR file and manual Metro URL
  to avoid ambiguity from repeatedly embedding a replaced image at the same path.
- Still pending: successful launch into that current session and a correlated
  physical-device planning request. This launch error occurs before planning and
  does not explain the earlier planning failure by itself.

## Root cause established from the physical iPhone

The user's repeat attempt reached the current Metro session and produced five
mobile `Walkie planning failed` entries. Every entry named a different, obsolete
API tunnel; none reached the current backend. Failures occurred in 93–341 ms,
classified as `unexpected_transport`. The user independently confirmed that the
**current** backend health URL works in iPhone Safari.

Inspection of the real development bundle found both the fresh API origin in
Expo's process environment prelude and the old API origin in its imported `.env`
module. The installed SDK 58 Metro transformer (`expo/virtual/env`) explicitly
merges `.env` values **over** `process.env` during development, even when CLI dotenv
loading is disabled. Thus `EXPO_NO_DOTENV=1` plus a fresh shell value did not ensure
the value read by application code. The earlier “current origin present in bundle”
check was insufficient and is superseded by this runtime evidence.

Correction: `apps/mobile/babel.config.js` narrowly inlines reads of
`process.env.EXPO_PUBLIC_API_URL` from the launcher environment before Expo's
virtual-env rewrite. All existing planning, discovery, catalogue and Preparation
consumers benefit without changing their API contracts. Missing configuration
stays undefined. Other public environment variables keep Expo behavior. No `.env`
file or dependency changed; no new native build is needed.

Regression: the real Expo Babel preset transforms an iOS development module for
two successive fresh origins and for missing configuration. Assertions require
the intended literal/undefined value and no dependency on the dotenv-overridable
virtual env. Targeted test passed (1/1). A full verification and fresh device
session are being run after this correction; device acceptance is still pending.

During the full gate, the first Babel configuration also inlined configuration in
Jest, whose existing screen tests vary environment values at runtime. That run
failed (113 UI cases); no assertions or expected behavior were changed. The
plugin is now scoped to Metro callers, the actual bundling boundary. Node/Jest
keep runtime configuration, while the separate Babel regression exercises the
real Metro caller. The full gate is rerun with this correction.

Fresh corrected-session checks: public iOS manifest 200; six application URL
assignments in the served iOS bundle all contain the launcher-selected current
origin. This directly checks the consumers rather than merely searching for an
origin somewhere in the bundle. `mobile:check` passes. A separate computer smoke
request through the new tunnel returns 200 (Storžič, 2426.9 m, 178 vertices;
request ID `be2c4ec3-8cbe-4844-a2b8-0f3ab98c54e8`). A fresh uniquely named QR and
manual development-server URL were provided. User device retest remains pending.

The Jest harness identifies its caller as `name: metro, bundler: jest`; actual
Metro uses `bundler: metro`. The Babel correction now checks the actual bundler,
so the production/development bundle fix and dynamic Jest setup both apply at
the correct boundaries. A second full run had exposed this distinction; no
screen assertions were changed or removed.

Final gate after the origin correction: `npm run verify` **passed** (dev 43,
API 227, mobile unit 88, UI 183 across 17 suites, shared 57; protobuf check,
typechecks and backend build pass). `git diff --check` passes. No assertions were
weakened. This supersedes the two intermediate failing harness runs above.

## Physical-device planning success; POI degraded availability

The iPhone reconnected to the corrected session. Its planning response names the
current API origin, HTTP 200, elapsed 900 ms and request ID
`c77ce8d6-5d73-4fd3-ae0f-50737f7dfb54`. The backend recorded the same ID, HTTP 200,
426 ms. The user now reports the POI-unavailable section rather than the planning
failure. This is correlated physical-device evidence that the origin fix works;
full visual/statistics, both-screen and via-recalculation confirmation remains
separately pending.

The automatic Planner POI adapter previously swallowed every reason. Added safe
reason/status/vertex-count/timing diagnostics without changing its response,
limits, provider selection or failure behavior. A fresh **computer** probe through
the current public API (real Storžič preset) recorded Overpass HTTP **502** in
241 ms, 178 route vertices; `/api/hikes/plan` still returned HTTP **200**. Therefore
this observed POI failure was an upstream HTTP error, not a timeout or vertex skip.
The exact earlier phone lookup did not have these diagnostics and its provider
status is not retroactively inferred.

API regression suite after this diagnostic change: **227/227 passed**. No
Overpass mirror or private environment configuration was changed. The displayed
Slovenian POI message is an unavailable-data state, not an empty-result claim.

## F4 device feedback: retain candidate choices after adding stops

User requirement change: accepting one POI stop must not hide the remaining choices
and force another Overpass search. This supersedes F4's original D5 clearing rule;
D5, AC11 and manual M2 are updated in the approved specification.

The Create session now carries completed discovery through accepted stops, keeps
original OSM source/time/coverage, and locally recalculates candidate distances and
along-route order against the current geometry. Candidates outside the original
300 m corridor remain selectable. A Slovenian notice identifies previous-search
results and explains optional refresh for new candidates. Added POIs show “V
načrtu”; successive candidates can be added through the normal proposal flow.
Undo restores the prior candidate search state as well as the route/stops.
Manual point edits and reset/restore retain their existing invalidation boundaries.
No API/shared schema changes, new dependencies or native changes.

Focused verification: candidate UI 8/8 passed; mobile unit 89/89 passed; workspace
strict typechecks and `git diff --check` passed. Tests cover two successive
additions with one discovery call, failed proposal retention, original partial
coverage/source, updated distances, duplicate-add UI prevention, undo, manual
point invalidation, and retaining distant candidates without mutating source data.
Full verification follows below. Physical iPhone review of this change is pending.

Candidate retention full gate: `npm run verify` **passed** (dev 43, API 227,
mobile unit 89, mobile UI 184 across 17 suites, shared 57; protobuf check, strict
types and backend build pass). `mobile:check` passed through the active public API
origin. `git diff --check` passes. The existing Metro session serves this
JavaScript-only update; no new native build, restart/tunnel change, push or merge.
Remaining check: physical iPhone review of successive candidate additions and undo.


## User acceptance and merge authorization — 2026-12-06

After the candidate-retention fix, the user reported “It works great”, then
requested PR finalization and merge if all step functionality is implemented,
without Co-Authored-By attribution. This supersedes the prior no-merge instruction.
The F4 scope is implemented and local `npm run verify` is green (600 tests,
strict types, protobuf drift and backend build). Finalization reran
`npm run test:rules` (1/1 pass) and `npx expo install --check` (pass).
Existing correlated iPhone logs and user confirmation establish the reviewed
flow; individually unrecorded device cases are not retroactively marked passed.
Remote CI is checked on the final pushed head before merge. Pre-existing root
app/EAS configuration files remain excluded from the commit.
