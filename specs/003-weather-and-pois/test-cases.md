# 003 test coverage

Automated cases below are implemented using mocked external services and an
injected clock. Test names identify executable assertions, not live-provider or
physical-device evidence. Current command results are in verification.md.

## Implemented automated cases

Backend cases W1–W5, P1–P5 and I1–I3 reside in
`apps/api/test/enrichment.test.ts` (not separate weather/POI test files).

| ID | Executable test name(s) | Assertions exercised |
|---|---|---|
| W1 | `W1 representative sampling uses cumulative distance and deduplicates`; `W1 halfway route sampling ties choose the earlier vertex` | Unequal segments, zero-length duplicate geometry, coordinate conversion; equal equatorial segments choose the earlier vertex, and perturbations to either side choose the nearer vertex |
| W2 | `W2 normalizes daily maxima and explicit query units/date/coordinates` | Three exact normalized samples, selected date, timezone, km/h query unit and call count |
| W3 | `W3 forecast horizon uses Ljubljana calendar including midnight and DST` | Today/+6 supported, yesterday/+7 unsupported, Ljubljana midnight/DST, unsupported date makes zero weather calls |
| W4/W5 | `W4/W5 malformed, missing, wrong dates, HTTP/network and one-sample failures are unavailable` | Missing daily structure, null temperature, wrong date, probability above 100, negative wind, HTTP 429, network and malformed JSON; one failed sample invalidates coverage |
| W5/P5 | `W5/P5 deadlines cover stalled headers and body without retry` | Both adapters abort at exactly eight seconds for stalled headers and body; available call counts show no retry |
| P1/P2 | `P1/P2 POI categories, centers, names, deduplication and empty success` | All four categories, precedence, node/way/relation coordinates, IDs, names/fallbacks, duplicate removal, unrelated tags, available empty response; endpoint, POST, corridor coordinate order and center output |
| P3/P4 | `P3/P4 invalid elements, response limits and bounded routes` | Missing elements, provider remark, relevant missing coordinates, 1000/1001 response elements, 500/501 route vertices, 100km/over, no calls for excessive routes, inside/outside filtering |
| P4 | `P4 corridor includes exactly 500 meters and excludes just outside` | Inclusive distance boundary and just-outside exclusion |
| P5 | `P5 Overpass HTTP errors return unavailable and preserve the plan` | HTTP 400/429/500/503, including parseable empty elements: exact unavailable result, no retry, HTTP 200 plan with unchanged route and available weather |
| P5 | `P5 Overpass network failures return unavailable and preserve the plan` | Thrown network failure: exact unavailable result, no retry, unchanged route and weather |
| P3/P5 | `P3/P5 Overpass malformed JSON returns unavailable and preserves the plan` | Invalid JSON with HTTP 200: exact unavailable result, no retry, unchanged route and weather |
| I1 | `I1 independent real adapter failures preserve route and successful section` | Four success/failure combinations, HTTP 200, unchanged route, independent section statuses and empty warnings |
| I2 | `I2 invalid input and route failure never call enrichment` | Invalid request and routing failure make zero enrichment calls |
| I3 | `I3 both adapters start before either enrichment completes` | Weather and POIs start before either resolves; plan returns HTTP 200 |

Other relevant executable coverage:

- `apps/api/test/planning-contract.test.ts`: `002 AC2` validates invalid-input
  boundaries before provider access; `002 AC3/5/8` exercises the actual mobile
  client through HTTP and routing with mocked unavailable enrichment. This is
  client compatibility coverage; I3 itself does not invoke the mobile client.
- `apps/mobile/test/App.ui.test.tsx`: `003 U1` verifies forecast/date/location/units,
  all category marker titles, a marker latitude, attribution, full-route fit and
  enrichment clearing on date edits. `003 U2` distinguishes empty and unavailable
  sections while retaining the route and forecast-horizon explanation.
- The same screen file's existing `002 AC6`, `002 AC7`, and parameterized stale
  success/failure tests cover retained inputs/retry, endpoint/date edits and stale
  whole-plan responses. They use the existing unavailable-enrichment fixture.
- `apps/mobile/test/api.test.ts`: `003 client deadline allows twenty-five seconds
  for routing and enrichment` verifies the exact 25-second deadline. Other client
  tests retain response validation, error and network handling.
- `packages/shared/test/contracts.test.ts`: shared coordinate/date validation and
  unavailable-section empty-array invariants.

This mapping describes actual assertions. For example, it does not claim every
possible invalid POI ID/type or every forecast numeric boundary has its own test.
Native pixels, actual upstream compatibility and real route coverage require the
manual cases below; mocks cannot establish those results.

## Manual cases (all pending)

Record device, OS, Expo version, date, actual outcome and remaining issues using
docs/testing/CHECKPOINT_TEMPLATE.md. Never record secrets or private tunnel URLs.

- D1: complete the 002 selection/replacement, complete route fit, endpoint changes,
  error/retained-input/retry and stale-request checklist on Android and iOS.
- D2: real forecast and all available POI markers render with readable labels;
  inspect attribution and route visibility after fitting, panning and zooming.
- D3: unsupported forecast date preserves a real route and available POIs.
- D4: independently disable each enrichment upstream, then both; verify route
  remains usable and messages distinguish unavailable from empty.
- D5: independently smoke-test real Open-Meteo and Overpass request semantics;
  successful mocks are not evidence of provider compatibility or live data quality.
