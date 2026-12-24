# F5S — Location Search: verification record

Date: 2026-12-06 · Branch `feat/f5s-location-search` · Specification [LOCATION_SEARCH.md](../product/LOCATION_SEARCH.md) (rev. 2) ·
Status: implemented and **merged (PR #17, `b6fcb97`, 2026-12-06)** after the user's iPhone review ("works as expected"; individual device cases were not recorded one by one) and passing CI. Environment: Linux, Node 24.22.2.

## Provider spikes (live; run once by hand, not part of the automated suite)

### S1 — ORS geocoding (live, 2026-12-06, private key, never printed)
| Check | Result |
|---|---|
| `api.openrouteservice.org/geocode/*` | **HTTP 410** "Deprecated HeiGIT API URL" |
| `api.heigit.org/openrouteservice/geocode/*` | 404 |
| `api.heigit.org/pelias/v1/search` and `/autocomplete`, header `Authorization: <key>` | **200**; `?api_key=` also accepted; `x-powered-by: pelias` |
| Quota headers | `x-ratelimit-limit: 3000`, `x-ratelimit-remaining` decremented by 1 per call, `x-ratelimit-reset` ≈ 24 h ahead → a **daily** quota of 3 000. No per-minute value is exposed. |
| Latency (autocomplete / search, 45 queries each) | p50 ≈ 90–135 ms; max 467 ms; one outlier of 4.1 s on `search` (→ 4 s deadline is right) |
| Non-200 responses | 0 of 90 |
| Provider warnings | `address` layer is excluded by default "for performance" → must be requested explicitly (done only for digit queries) |

Quality, fixed 45-query Slovenian set (10 peaks, 8 huts, 8 trailheads, 8 places, 6 addresses, 5 diacritic/typo variants), `boundary.country=SI`,
`layers=venue,street,locality,localadmin,county,neighbourhood,borough,address`, hit = result within 8 km (25 km trailheads, 3 km addresses) of an
approximate gold coordinate (so a few misses are partly gold-set noise):

| Category | Autocomplete top-1 / top-3 | Search top-1 / top-3 |
|---|---|---|
| Peaks (10) | 5 / 6 | 8 / 8 |
| Huts (8) | 5 / 7 | 3 / 3 |
| Trailheads (8) | 5 / 5 | 4 / 6 |
| Places (8) | 7 / 7 | 8 / 8 |
| Addresses (6) | 5 / 5 | 6 / 6 |
| Variants (5) | 3 / 4 | 5 / 5 |

Misses include *Triglav* (ranked below a ski-jump arena), *Stol*, *Krn*, *Vogel* (street names win) and *Vrata*. **Conclusion:** adequate for places and
addresses (pass criterion ≥ 90 % top-3 holds for them on search; autocomplete is lower), **not** for peaks/huts/trailheads → the local gazetteer is
required, as designed (D1). Autocomplete is used (cheaper, as-you-type); `forceRemote` exists for an explicit second look. **Status: passed (design
supported); not a blocker.**

### S2 — local OSM gazetteer
Source: Overpass queries restricted to Slovenia (`area:3600218657`), through a public mirror that is no longer used (OSM base timestamp 2026-12-06T14:43Z)
because `overpass-api.de` was unreachable from the build sandbox and two other mirrors returned 500. Peaks had to be fetched in latitude/longitude
bands (one query times out). Dataset built by `scripts/build-places-dataset.mjs` (documented, reproducible) into `apps/api/data/places-si.json`.

| Metric | Value |
|---|---|
| Entries | **13 679**: 10 934 peaks, 313 huts (alpine/wilderness hut, named shelter), 326 passes/saddles, 97 lakes, 2 007 localities, 2 trailheads |
| Size | **907 KB** raw JSON, **287 KB** gzip (budget ≤ 2 MB gzip) — bundled into `dist/server.js` (2.3 MB) |
| Load | in-memory, normalised once at start (sub-second); linear scan per query |
| Headline queries (bundled data, tested) | Triglav 2864 m, Škrlatica, Storžič, Aljažev dom v Vratih found top-1 |
| Gaps (not hidden) | *Kocbekov dom na Korošici*, *Krma* absent from OSM tags in the extract; `highway=trailhead` nearly unused; no municipality context in rows. ORS supplies these (live smoke test below). |
| Licence | ODbL 1.0, © OpenStreetMap contributors; attribution shown with results; file header/`license` field and `apps/api/data/README.md` |

Status: **passed**.

### S3 — licensing and terms
| Question | Finding |
|---|---|
| Attribution | Pelias responses embed `attribution: https://openrouteservice.org/terms-of-service/#attribution-geocode`. ToS text itself not readable (JS app). The app shows "© OpenStreetMap contributors" and "Geokodiranje: openrouteservice (HeiGIT)" with results. |
| Results licence | Staff reply (forum, Oct 2026): results are CC-BY-SA 4.0; commercial use allowed on the Standard plan; HeiGIT does not give licensing advice. |
| Caching/storage | **Not stated in anything readable.** Mitigation: in-process memory cache only, 1 h TTL, never persisted, failures not cached. **Pending: written confirmation from HeiGIT if longer retention is ever wanted.** |
| Quotas | Only the live header (3 000/day). `account.heigit.org/info/plans` not readable. Guard set to 40/min and 1 500/day. |
| Old host | `api.openrouteservice.org` is retired (410). The repo's directions call already uses `api.heigit.org`. |

Status: **passed with a documented residual uncertainty** (caching terms) — not a blocker for this design.

## Commands executed

| Command | Result |
|---|---|
| `npm install --include=dev` (fresh worktree), `npx expo install expo-location` | OK (`expo-location ~58.0.24`) |
| `npm run verify` (`grpc:check`, `typecheck`, `test:dev`, `test`, `build:api`) | **exit 0** — dev scripts 43/43, API 168/168, mobile unit 102/102, mobile Jest 196/196 (20 suites), shared 51/51, `dist/server.js` built |
| Built-server smoke test (`PORT=3917`, live ORS key, then stopped) | `Aljažev dom` → gazetteer hut + ORS hut; `Cankarjeva cesta 1, Ljubljana` → address via ORS; `Kocbekov dom` → ORS (gazetteer miss); `Vrata` → `local_only`; `Krma` → mixed local + ORS; all `coverage` as documented |
| `npm run test:rules` | not run (no Firestore rule change) |
| `npm run mobile:check` | **not run** — needs a live tunnel URL; `npm run device` runs it |

## Acceptance coverage (spec §9)

| AC | Test |
|---|---|
| A1 validation | `apps/api/test/places.test.ts` "AC-A1" (+ route test 400/413) |
| A2 bounds, order of coordinates | "AC-A2", "ORS adapter maps [lon, lat]…" |
| A3 malformed provider data | "ORS adapter: request shape … invalid body", mapping test |
| A4 provider failure → partial, not cached | "AC-A4" |
| A5 diacritics | "AC-A5" |
| A6 ranking, merge, same-name | "AC-A6" ×2 |
| A7 local-first | "AC-A7" |
| A8 cache TTL / bucket / bound / single-flight | "AC-A8" ×2 |
| A9 quota guard and own 429 | "AC-A9", route test |
| A10 no query/coordinate in logs | "AC-A10" |
| D1–D3, D6, D8 pure draft behaviour, fingerprints, saved labels | `apps/mobile/test/place-draft.test.ts` |
| D1, D3, D6, D7 in Create (no routing call, stale, revert, replace) | `PlaceSearch.ui.test.tsx` |
| D4, D5 Planner stale/keep, role order | `PlaceSearch.ui.test.tsx` + rewritten `002 AC7 (F5S D4)` in `App.ui.test.tsx` |
| U1, U2, U3, U5, U6 search states, attribution, cancellation | `PlaceSearch.ui.test.tsx`, `places-api.test.ts` |
| U4 double-tap applies once | **partially**: the result list is cleared on choose (a second tap has no target); no dedicated test |
| U7 accessibility | one accessible label per row asserted (U3); announcements via live region, **not** verified with a screen reader |
| L1–L5 location | `PlaceSearch.ui.test.tsx` (mocked `expo-location`) |
| M1 spikes | this file |
| M2, M3 iPhone cases | **pending** (device) |

## Specification changes this milestone made to existing tests
`App.ui.test.tsx` "002 AC7: editing endpoints or date clears an already displayed plan" → **superseded** by approved decision D4. Previous
expectation: an endpoint edit clears the displayed route. New requirement: it stays as a stale line and the result panel is hidden until
recalculation; a date edit still clears it. All other existing tests pass unchanged. The mobile Jest setup gained a default `expo-location` mock
(harness boundary; no assertion weakened).

## Remaining / pending
iPhone cases (AC-M2, AC-M3), VoiceOver check, HeiGIT caching confirmation, refresh policy for the gazetteer (manual regeneration).
