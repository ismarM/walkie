# UI redesign — consolidated verification

## Phase 1 — planning foundation, 2026-11-10

Status: **Implemented; iPhone visual review passed (user-confirmed).** The user
reported that the updated Slovenian planning interface looks good on their iPhone.
Required automated gates passed on Linux. Detailed D1–D4 checks and Android review
remain **pending**; general visual approval does not establish those results. Design and acceptance mapping:
[approved baseline](../design/README.md#phase-1-acceptance-and-verification-mapping).
Baseline: `1c7b066`, 331 passing tests recorded by Specification 007.

### Scope and review

- Added native-font theme tokens and four used primitives (Button, Card,
  FormField, InlineStatus). Forest header, two restrained content cards, clearer
  endpoint mode, scalable/wrapping text, 48-point minimum controls and no shadows.
- Localized planning controls, marker categories, coordinates, date instructions,
  route statistics, weather, POI states, attribution, safety and errors. Existing
  shared formatters supply Slovenian numbers and hours/minutes. ISO date values
  and source names are unchanged. Daily forecasts remain spatial daily maxima.
- Safe client errors map known codes without showing raw backend text; malformed
  responses, unknown failures, configuration/network/timeout paths remain failures.
  This intentionally replaces English errors and raw HTTP-status messages.
- Reviewed actual App/client/test diff: original state, request versions, plan
  revision, invalidation and stale success/error/finally handling are preserved.
  Map callbacks, markers, geometry, initial region, readiness, fit coordinates and
  padding remain; only route color and localized marker text change. Fit control
  moves next to the map. Map remains 340 points high in this phase.
- PreparationPanel.tsx, preparation client, backend, shared contracts and dependencies
  are unchanged. No navigation, added screen, live provider request, state framework,
  environment edit, staging, commit or push. Existing API `.env.example` diff SHA-256
  was identical before/after: `df1afecf3862000bfaf4257817e60525d597edf5109d080f84443f56c92354de`.

### Automated results

All final commands below **passed**:

- Root `npm run verify`: strict workspace typechecks, tooling tests, application
  tests and API build. **340 tests passed**, zero failed/skipped: 20 tooling,
  186 API, 40 mobile unit, 53 mobile UI, 41 shared. Nine new cases over baseline:
  six client error/input cases and three screen accessibility/localization cases.
- Root `npm run typecheck`: independently passed all three workspaces.
- In apps/mobile, `EXPO_NO_DOTENV=1 npx expo install --check`: dependencies up to date.
- In apps/mobile, `EXPO_NO_DOTENV=1 CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-ui-foundation-export`:
  both bundles exported outside the repository. This is compilation evidence only.
- Root `git diff --check`: passed.
- One-off WCAG luminance calculation against actual theme constants: all checked
  normal text/control pairs exceed 4.5:1. White/forest 12.06, white/primary 9.33,
  white/disabled 5.17, text/white 12.37, muted/white 9.35, muted/canvas 8.65,
  error/canvas 7.55, control border/white 5.05, soft/forest 10.68. Device rendering,
  pressed-state appearance and map contrast still require manual inspection.

P1-A through P1-F retain 002/003/007 behavior assertions. Explicit new coverage
checks selected/disabled/busy state, minimum target dimensions, unconstrained font
props, safe unexpected errors, three daily samples including zero/negative values,
localized categories, proper names and visible source/safety notices. These props
cannot establish actual 320-point layout, screen-reader usability or map pixels.

Development checks also executed: `npm run test -w @walkie/mobile` twice. Initial
runs failed while translating selectors and safe-error expectations. The first
run found identical plan/AI weather headings causing ambiguous selectors and
one old English POI category expectation; leftover one-shot mocks then caused
cascading failures. The plan heading was made context-specific; AI copy and all
race assertions stayed intact. The second run exposed one remaining raw-error
expectation and an exact-text attribution expectation; both were corrected to
approved full localized strings. No tests/assertions were removed or skipped,
no snapshots changed, and no freshness expectations relaxed. Final full verify
passed every original and new case.

### Pending phone cases — do not mark passed without evidence

For each case record device, OS, Expo Go version, date and actual result. Use the
existing `npm run dev` workflow from ROUTE_PLANNING.md; no environment-file edit
is required. No additional paid Mistral call was made for this checkpoint.

- **D1 (iPhone/Android pending):** small display/320-point layout, landscape, largest
  useful accessibility text, wrapping, date keyboard, scrolling and visible actions.
- **D2 (iPhone/Android pending):** VoiceOver/TalkBack labels/order, selected endpoint,
  disabled/busy/error feedback, readable contrast and comfortable touch targets.
- **D3 (iPhone/Android pending):** real map rendering, pan/zoom, replacing both
  markers, full route fitting after readiness, fit button and unobscured attribution.
- **D4 (iPhone/Android pending):** real route/date/units, weather and POI availability,
  service failure/retry, input edits during a request and retained independent AI
  functionality/disclosures. Existing 007 live/device limitations remain tracked in
  its original verification record; they are not duplicated or passed here.

Continue this same consolidated record for future approved UI checkpoints.

### Final Git review and authorized Phase 1 commit — 2026-11-10

The user authorized safely separated commits after reviewing the Slovenian planner
on their iPhone. Initial HEAD and local origin/main both point to `1c7b066`, which
already contains Step 5 live Mistral activation, prompt v3, integration/screen tests
and 007 verification. No uncommitted Step 5 implementation remains; no duplicate
commit, history rewrite or hunk splitting is needed. Changes to existing AI screen
tests in Phase 1 translate planning selectors/factual display expectations while
preserving their AI behavior assertions. Roadmap corrections describe existing
007 evidence and do not introduce new AI functionality.

The scoped Phase 1 commit contains exactly App.tsx, src/api.ts, src/theme.ts,
src/strings.ts, src/components/ui.tsx, test/App.ui.test.tsx and test/api.test.ts
under apps/mobile, plus docs/design/README.md, docs/DEVELOPMENT_PLAN.md and this
record. No backend/shared-contract/AI implementation or environment files are staged.
The unrelated apps/api/.env.example modification remains excluded and unchanged.
No billable requests or Phase 2 work are authorized/performed; push is withheld.

Final review reruns npm run verify, npm run typecheck and git diff --check; results
are recorded below after completion. Existing Expo compatibility and dual-platform
export evidence above remains applicable: runtime code has not changed since then.

Final Git-review results on Linux: **npm run verify passed**, with **340 tests
passed** (20 tooling, 186 API, 40 mobile unit, 53 mobile UI, 41 shared), zero failed
or skipped, strict types and backend build. Independent **npm run typecheck passed**
for all three workspaces. **git diff --check passed**. The user-confirmed iPhone
visual review is the only newly reported device result; detailed cases stay pending.
