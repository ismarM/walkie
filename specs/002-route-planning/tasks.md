# Specification 002 – Implementation tasks

- [x] Read project requirements and inspect foundation contracts and configuration.
- [x] Prepare scope, acceptance criteria, and verification plan.
- [ ] Complete outstanding M1 device acceptance.
- [x] Verify official ORS endpoint, error codes, attribution, and map/Expo compatibility.
- [x] Implement testable routing adapter and provider response validation.
- [x] Replace endpoint fixture behavior with real routing and safe error mapping.
- [x] Add map selection, date input, real API client, route display, and route fit.
- [x] Handle input changes, stale requests, loading, validation, and retry.
- [x] Update mocked tests, API contract, environment example, and development guide.
- [x] Run workspace checks and native exports; document actual results.
- [ ] Verify a live route and supported-device workflows; record pending checks.

Implementation is present; device and live-provider acceptance remain pending. This milestone does not include LLM or M3 services.

## Required tests at each checkpoint

Use ../../docs/TESTING.md for per-acceptance-criterion test mappings and the
checkpoint evidence template.

- Specification review: confirm each requirement has a test or manual case.
- Dependency/API research: official contract review plus Expo install --check.
- Routing adapter: routing.test.ts schema, units, coordinates, elevation, timeout,
  no-route and other failure cases.
- HTTP endpoint: app.test.ts and planning-contract.test.ts for validation before
  calls, exact envelopes, no fallback, secret-safe failures and real-client HTTP flow.
- Mobile selection and rendering: App.ui.test.tsx plus planning.test.ts for
  endpoints, dates, units, route geometry and fit; native pixels remain manual.
- Request lifecycle: api.test.ts and App.ui.test.tsx for errors/retry, bounded
  deadlines, duplicate taps and obsolete responses.
- Documentation: compare setup instructions to the manual connectivity cases;
  verify no secrets appear in examples or evidence.
- Automated completion: npm run verify, Expo compatibility check and both exports.
- Final acceptance: record each live-provider and supported-device case separately;
  pending checks prevent full milestone acceptance.
