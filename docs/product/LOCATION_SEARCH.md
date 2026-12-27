# F5S — Location Search (trailheads, huts, peaks, addresses, places)

> **UI6 (2026-12-27):** search is one field over the map of "Nova pot". A result becomes the new end, with one tap to move it before the earlier end; the role buttons
> for start, end and between are gone, and so is the Planner. See [UI6_NOVA_POT](UI6_NOVA_POT.md).

Status: **APPROVED (D1–D5), IMPLEMENTED and MERGED — PR #17, `main` @ `b6fcb97` (2026-12-06), after the user's iPhone review ("works as expected") and passing CI.**
Rev. 2 records the approvals, the results of spikes S1–S3 (see the
[verification record](../testing/LOCATION_SEARCH_VERIFICATION.md)) and the deviations found during implementation (§12).
Baseline: `main` @ `ac57a91` (F5 merged). The milestone is **F5S**; **F6 stays reserved for GPX**.

Approvals (user, 2026-12-06): D1 hybrid local OSM gazetteer + ORS geocoding, verify provider quality, quotas, licensing and
dataset size first; D2 optional "Use my location", foreground permission requested only on tap; D3 persist waypoint
names via optional `waypointLabels`; D4 preserve the existing route while editing and mark it stale until recalculated;
D5 name the milestone F5S.

Sources: [F3](F3_PLANNER.md), [F4](F4_POI_STOPS.md), [F5](F5_SMART_PREPARATION.md),
`docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`, `docs/TESTING.md`, and the code listed in §1.
Carried over: sign-in is mandatory; no `/api/v2`; no server snapshot registry; no new database;
the app never talks to a geocoding provider directly; no fabricated data.

## 1. Audit of the existing code (facts)

| # | Observation (evidence) | Consequence |
|---|---|---|
| A1 | Points are chosen **only by map tap**. Create: `CreateRouteScreen` → `session.addPoint(coordinate)`; Planner: `PlannerScreen` map `onPress`. `docs/product/WALKIE_ROUTE_BUILDER_ROADMAP.md` §2 and `F3_PLANNER.md` §2 explicitly defer "place search/geocoding" as a separate provider decision. | This spec is that decision. |
| A2 | Points are bare coordinates: `DraftPoint = {id, point: GeoPoint}`; `SavedPlan.orderedWaypoints` is `GeoPoint[]`. The UI shows coordinates or "Izhodišče / Vmesna točka N / Cilj". **No point has a name.** | A selected place's name needs somewhere to live (D3). |
| A3 | Create keeps the old calculation as *stale* when points change (`edit()` in `use-route-draft.ts`; `currentResult()` compares `draftFingerprint`). Calculation happens only on **Izračunaj pot**. | Search can reuse `addPoint` and inherits AC "no auto-recalculation". |
| A4 | **Planner map tap calls `invalidate()`** (`PlannerScreen.tsx`, `use-planning-session.ts`): it clears `plan`, `plannedHike` and the schedule's route. A search selection routed through the same path would **destroy the displayed route**. | Requirement 5 is **not met by the current Planner**. A Planner change is required (§5.2, D4). |
| A5 | The Planner has a two-slot `target: 'start' \| 'end'` model; Create has an ordered list of 2–10 points (`MAX_ROUTE_POINTS = 10`), 1st tap = start, 2nd = finish, later taps insert a via before the finish. | Search must respect each screen's existing role model. |
| A6 | All external providers sit behind the API (`apps/api`); mobile validates responses with shared Zod schemas; private keys stay server-side; ORS is called with `ORS_API_KEY` from `routing/ors.ts` with a 20 s deadline. No ORS geocoding call exists. | A new `places` module on the API, same pattern. |
| A7 | Reusable API patterns: bounded in-memory LRU+TTL cache and single-flight (`poi-discovery.ts`), preparation rate limit (6/min, 100/day, one in flight), identifying Overpass User-Agent, `ApiError` envelope, `INVALID_REQUEST`. | Reuse; do not invent new infrastructure. |
| A8 | `POI_BOUNDS` (Slovenia + buffer: lat 45.2–47.1, lon 13.2–16.8) already exists in `packages/shared/src/poi.ts`. The router has no Slovenia restriction on points. | One shared bounds constant for search. |
| A9 | `expo-location` is **not** a dependency (`apps/mobile/package.json`). `AGENTS.md`: respect location permissions; no background tracking; foreground only. | "Use my location" needs a new dependency (D2). |
| A10 | Home catalogue (`packages/shared/src/catalogue.ts`) holds named published routes with anchors. Overpass is already queried for huts/shelters/viewpoints (F4). | Both are existing, sourced data usable as search sources. |

## 2. Goal and scope

Goal: instead of finding a spot on the map, the user types a name — "Triglav", "Aljažev dom", "Vrata",
"Bled", "Cankarjeva 1, Ljubljana" — picks a result, and it becomes a start, destination or intermediate
point of their current draft. Map tapping stays fully available.

In scope: place search + autocomplete in Create and Planner; result → point with a label; "my location"
as an optional one-shot source; error/empty/ambiguity handling; caching, rate limiting, attribution; tests.

Out of scope: searching along a route, POI search for stops (F4), reverse-geocode labels for map taps
(optional later), recent/favorite places, offline search of addresses, background or continuous GPS,
route calculation changes, visual design (open), multi-country search, voice input.

## 3. User flow (behaviour; layout is open)

1. A **search field** is reachable from the point-selection area on both screens. Focusing it with fewer
   than 3 characters shows nothing intrusive (no list of invented suggestions). The map remains usable.
2. **Typing** (≥ 3 characters after trimming, debounce ≈ 300 ms) shows ranked results. Each result shows:
   name, a type cue (peak / hut / trailhead / place / address — never colour alone), and a short
   disambiguating context (e.g. municipality or region, optionally elevation for peaks/huts).
   Previous in-flight request is cancelled when the text changes.
3. **Choosing a result** assigns it a **role**:
   - *Create:* the result is added through the existing `addPoint` semantics (1st = start, 2nd = finish,
     otherwise a via point before the finish). The user can instead target a specific role: "set as start /
     set as finish / add as via point" from the result, and may replace an existing point's location by
     starting the search from that point's row ("Spremeni"). All via the existing ordered list.
   - *Planner:* the result fills the currently selected target (`start`/`end`), then advances target as map
     taps do today.
4. The map **centres/fits the new point** (fit never alters the draft). A marker is shown like a map-tapped
   point. The draft shows the stale state exactly as after a map edit; **the user presses Izračunaj pot /
   Izračunaj**. Nothing is calculated, replaced or saved by selecting.
5. **Map tap remains** the manual alternative at any moment, and is offered inside empty/error states
   ("Izberi na zemljevidu"). A point from the map has no name (coordinates label, as today).
6. **My location** (optional row/button, never auto-requested): requests foreground permission on first
   tap, takes one position fix, and uses it as the chosen point after a "Moja lokacija" label. No tracking
   continues afterwards (AGENTS.md). See §6.4.
7. **Editing:** removing, reordering or replacing a point keeps its label with the point (label follows
   `DraftPoint.id`); replacing a location replaces its label; map-adjusting is not possible (a point's
   coordinates only change by choosing another result or tap).
8. Reopening a saved plan restores labels if stored (D3), else shows today's role names.

## 4. Provider decision

### 4.1 What ORS offers (verified vs unverified)

Verified (ORS docs, 2026-12-06): the hosted ORS exposes a geocoder "served by a Pelias instance" with
four endpoints — forward search, **autocomplete**, structured forward (beta), reverse. The geocoder is
**not available in a self-hosted ORS**. Walkie already uses the hosted ORS and one `ORS_API_KEY`.

**Not verified from official documents** (HeiGIT's terms and plans pages are JavaScript-rendered and could not be read; see §12 for what the live service itself reported): free-plan geocoding quota per day/minute, whether autocomplete shares the geocoding
quota, exact request parameters for the current host (`api.heigit.org/openrouteservice`; Walkie's
directions already use this host, an old `api.openrouteservice.org` host is reported retired), and the
attribution/caching terms. Pelias normally accepts `boundary.country`, `boundary.rect`, `focus.point`,
`layers`, `sources`, `size`; this must be confirmed against the live ORS endpoint, not assumed.
**Do not implement before the spike S1 (§4.4) confirms these.** The quota and Slovenian hiking quality
must be measured, not claimed.

### 4.2 Comparison

| Provider | Autocomplete | Hiking features in Slovenia | Cost / limits | Terms that matter | Verdict |
|---|---|---|---|---|---|
| **ORS geocoding (Pelias)** | Yes (separate endpoint) | Data = OSM + other Pelias sources; peaks/huts present only if OSM-named and indexed; ranking tuned for addresses/places | Same key and vendor as routing; quota unverified | ODbL-derived data → OSM attribution; ORS attribution; caching terms unverified | **Use for addresses and places**; verify quality |
| **Local OSM gazetteer** (generated from OSM, shipped with API; peaks, huts, alpine huts, shelters, trailheads/parking, passes, saddles, lakes, plus catalogue anchors) | Yes — in-memory prefix/token match, diacritic-insensitive (č/š/ž ↔ c/s/z) | **Best**: exactly the hiking vocabulary, includes elevation, Slovenian and alt names (`name`, `name:sl`, `alt_name`, `int_name`) | €0; no quota; instant; works when ORS is down | ODbL: attribution "© OpenStreetMap contributors", share-alike applies to the derived dataset (dataset is ours to publish; app code is not affected by a *collective* database use — confirm, D1) | **Use as primary for hiking features** |
| Nominatim public (OSMF) | **No** — OSMF policy forbids client-side autocomplete and periodic/bulk use; requires identifying User-Agent | Good OSM data | Free but unsuitable | Policy violation risk | Rejected for as-you-type |
| Photon public (komoot) | Yes | Good OSM data | Public API is explicitly demo/testing, no availability guarantee; self-hosting needs a server | Same ODbL | Rejected for production; fallback only if self-hosted (not proposed: adds infrastructure) |
| Geoapify | Yes | OSM-based | Free 3 000 credits/day, ≤5 req/s; visible "Powered by Geoapify" required on free tier | Storage/caching terms not confirmed from primary source | **Fallback candidate** if S1 fails ORS |
| MapTiler geocoding | Yes | OSM-based + others | Free plan is non-commercial/R&D only | A competitor claims no permanent storage; unverified | Not chosen |
| Mapbox / Google Places | Yes | Strong general data, weaker hiking features | Paid beyond free credit; per-session billing | Mapbox permanent-storage tier; Google requires Google-branded map display | Rejected: cost, licensing, second vendor |

### 4.3 Decision (proposed — D1)

**Hybrid behind one API facade `POST /api/places/search`:**

1. **Local OSM gazetteer first** for hiking features (peaks, huts, trailheads, passes, lakes) and the
   bundled catalogue anchors. It is the source of truth for names the app can vouch for, and it needs no
   network provider.
2. **ORS geocoding (autocomplete + search)** for addresses, settlements and general places, called only when
   needed (§7.2), restricted to Slovenia.
3. A **provider interface** (`PlaceProvider`: `search(query, options) → PlaceCandidate[]`) so ORS can be
   swapped for Geoapify without touching mobile or contracts. Merging, de-duplication, ranking and
   restriction to Slovenia happen in one pure module.
4. Failure of ORS never blocks gazetteer results (and vice versa); partial availability is explicit (§5.1).

Why not ORS alone: it is not tuned for peaks/huts and its Slovenian hiking coverage is unmeasured. Why
not gazetteer alone: no addresses, no streets, no villages beyond what is in OSM `place=*` — which the
gazetteer can include for settlements but not house numbers.

### 4.4 Required spikes before implementation (acceptance gates, not assumptions)

- **S1 (ORS):** with the private key, run a fixed test set (≥ 40 queries: 10 peaks incl. Triglav, Škrlatica,
  Storžič; 8 huts incl. Aljažev dom, Kocbekov dom, Koča pri Triglavskih jezerih; 8 trailheads/parking
  incl. Vrata, Pokljuka Rudno polje, Krma; 8 places incl. Bled, Kranjska Gora, Bohinj; 6 addresses; 4
  diacritic/typo variants "Skrlatica", "Zlatorog"). Record per query: top-1 and top-3 hit, wrongly
  non-Slovenian results, latency, response headers/rate-limit values, and the observed daily/minute
  quota. Pass criterion: addresses/places ≥ 90 % top-3; if hiking features < 90 % that is expected and
  motivates the gazetteer. Record in `docs/testing/LOCATION_SEARCH_VERIFICATION.md`. Never print the key.
- **S2 (gazetteer):** generate from an OSM Slovenia extract; record counts per category, file size
  (must stay small enough to load in memory and ship in the API image; budget ≤ 2 MB gzipped, to be
  confirmed), and ODbL attribution requirements. Missing/unnamed OSM features are excluded, not guessed.
- **S3:** confirm ORS autocomplete/search parameters and the attribution/caching text on the live
  service and in the ORS terms; update §7.4.

If S1 shows ORS geocoding is unfit or its quota too low, the provider behind the interface changes to
Geoapify (needs a new private key → D1 follow-up approval), contracts unchanged.

## 5. Behaviour contracts

### 5.1 API (`packages/shared` + `apps/api`) — additive, v1

`POST /api/places/search` (POST so queries and focus points do not appear in URLs/logs; body ≤ 1 KB):

```ts
PlaceSearchRequest = {
  query: string,                    // trimmed, 3..80 chars, control characters rejected
  focus?: GeoPoint,                 // map centre or last chosen point; bias only, never a filter; inside POI_BOUNDS or ignored
  limit?: number,                   // 1..10, default 8
  kinds?: PlaceKind[],              // optional filter (hiking chips); default all
  includeRemote?: boolean,          // default true; false = gazetteer only (offline-cheap / quota-saving)
}
PlaceKind = 'peak' | 'hut' | 'trailhead' | 'pass' | 'lake' | 'place' | 'address'
PlaceCandidate = {
  id: string,                       // stable within a response: `${source}:${providerId}`; not a route identity
  name: string,                     // as stored by the source (Slovenian name preferred)
  kind: PlaceKind,
  latitude: number, longitude: number,   // GeoJSON order is preserved internally; fields named explicitly
  context: string | null,           // e.g. "Občina Kranjska Gora", "Triglavski narodni park"; null if unknown
  elevationMeters: number | null,   // only when the source states it
  source: 'gazetteer' | 'ors',
  attribution: 'osm' | 'ors',       // drives the displayed notice
}
PlaceSearchResponse = {
  query: string,
  results: PlaceCandidate[],                      // ranked, de-duplicated, all inside POI_BOUNDS
  coverage: 'complete' | 'partial' | 'local_only',
  unavailable: {provider: 'ors', reason: 'timeout' | 'rate_limited' | 'upstream' | 'disabled'}[],
  attributions: ('osm' | 'ors')[],
}
```
Rules:
- Strict Zod validation both ways; provider responses are validated before use; unexpected shapes drop the
  item, never crash and never fabricate fields. Results outside `POI_BOUNDS` are removed.
- `coverage`: `complete` = all attempted providers answered; `partial` = ORS failed/limited but local
  results returned; `local_only` = remote not attempted (`includeRemote:false` or not needed).
  An empty `results` with `partial` means **"could not check everything"**, never "no such place".
- Errors use `ApiError`: `INVALID_REQUEST` (400), `RATE_LIMITED` (429, `Retry-After`), `SEARCH_UNAVAILABLE`
  (503 only if every provider failed **and** the gazetteer failed to load). Provider failure alone is 200 +
  `partial`. New codes are additive to `ApiError.code` and documented in `API_CONTRACT.md` at implementation.
- ORS deadline 4 s (autocomplete must feel immediate; routing's 20 s does not apply). Gazetteer is local.
- Ranking (pure, tested): exact name match > prefix > token match; kind weight when the query implies one
  ("dom", "koča" → huts; "vrh", "špik" → peaks); proximity to `focus` as tie-break only; gazetteer and
  catalogue before ORS on equal score; duplicates within ≈ 150 m with equal normalised names merged,
  preferring the source with elevation/context.
- Matching normalisation: Unicode NFD, strip diacritics, lowercase, collapse whitespace/punctuation, so
  "skrlatica" finds "Škrlatica". Display always uses the original spelling.
- No request logging of queries or coordinates; only status, latency and provider outcome.

### 5.2 Mobile contracts

- `src/places-api.ts` (new, like `poi-api.ts`): `searchPlaces(url, request, fetch, timeoutMs=8000, signal)`
  with the shared schema and `PlanClientError`-style safe messages.
- `src/use-place-search.ts` (new hook, **no UI imports**): owns debounce (300 ms), min length, cancellation,
  stale-response protection (monotonic request id), client cache of the last 20 queries for the session,
  and states `idle | loading | results | empty | error(offline|unavailable|rate_limited) | partial`.
  Components only render this state.
- **Label model (D3):** `DraftPoint = {id, point, label?: PointLabel}` with
  `PointLabel = {name: string (≤100), kind: PlaceKind | 'my_location', source}`. Labels are display-only,
  **not part of `draftFingerprint` or `routeFingerprint`** — choosing a name for the same coordinates never
  makes a calculation stale. Optional additive `SavedPlan.waypointLabels?: (PointLabel|null)[]`, same
  length as `orderedWaypoints`; absent in old plans and ignored by older readers.
- **Route draft preservation (R-search-1..4):**
  - R1 `route-draft.ts` gains pure `addPoint(…, label)` and `replacePoint(draft, index, point, label)`;
    both leave `calculated`, `stops`, `origin` and `date` untouched except removing stops whose point was
    *replaced* (a stop belongs to the old place; the user is told).
  - R2 Selecting a result **never** calls `requestPlan`, `calculate`, `propose`, `save` or discovery.
  - R3 Replacing an interior point invalidates F4 candidates/proposal exactly as `edit()` does today
    (existing behaviour), and the previous calculation remains visible as stale with **Razveljavi
    spremembe** available.
  - R4 In-flight searches are cancelled when the screen unmounts, the account changes, or a result is
    chosen; search state is not saved or persisted; closing the search keeps the draft as it was.
- **Planner (D4):** a point edit — map tap or search — must **keep the displayed `plan`** and mark it
  *stale* (inputs differ from `plannedHike`) instead of calling `invalidate()`. The schedule/forecast/3D
  built from the old `selectedPlanRoute` remain tied to the old route's fingerprint and are labelled
  outdated, mirroring Create. Calculate replaces them. Without this change requirement 5 cannot hold in
  the Planner (A4).

## 6. Edge cases

### 6.1 Ambiguous names
Same name, several places ("Sv. Jakob", "Planina", "Črna prst" ×N): all candidates are listed, each with
`kind` + `context` (and elevation for peaks/huts) so they can be told apart; ordering follows §5.1, not
alphabetic. Never auto-pick a single candidate, even when only one remote result exists for an address
query that matched loosely ("exact" is only the user's tap). Identical-looking rows (same name, kind and
context) are merged; if still indistinguishable, the distance from the current map centre is shown.
A result chosen from a very broad type (e.g. a municipality) is allowed, but its label says "kraj" and the
user can still move it by tapping the map instead.

### 6.2 No results
Distinct states with different actions: (a) query too short — nothing shown; (b) `complete` + empty —
"Ni zadetkov", suggest checking spelling and **Izberi na zemljevidu**; (c) `partial` + empty — "Iskanje
ni bilo popolno", retry + map selection; (d) results exist only outside Slovenia — they are dropped, and
the user is told search covers Slovenia. Results are never replaced by example data.

### 6.3 Network and provider failures
Offline or API unreachable: error state with retry; **map tap and already-typed draft keep working**;
no results are cached across app restarts. ORS timeout/429/5xx with gazetteer hits: results shown, a quiet
"partial" note; 429 from our own limiter shows `Retry-After`. A stale/cancelled response never changes
state. The user's draft, calculation and form text are never altered by a failure.

### 6.4 Location permissions ("Moja lokacija")
- Permission is requested **only on tap** of the "my location" action, foreground, one-shot, never at
  launch, never to improve ranking silently. Search itself needs **no** permission.
- Denied: explain once, offer "Odpri nastavitve" and keep search + map selection; do not ask again
  automatically. "Don't ask again"/restricted is handled the same.
- Location services off, timeout (≤10 s) or low accuracy: inform; no point is added. A fix outside Slovenia
  (or bounds) is rejected with an explanation — it is not clamped.
- The fix becomes one point labelled "Moja lokacija" with the *time-of-fix* coordinates; no watching,
  no background updates, nothing stored beyond the plan the user saves. Device coordinates are **not** sent
  to the places API; `focus` uses the map centre, not the GPS fix, unless the user already chose it as a point.

### 6.5 Other
- Duplicate/consecutive identical points: the planner/shared schema rejects identical consecutive points;
  choosing the place already used as the neighbour is blocked with a message (existing validation).
- 10-point limit: the "add" action is disabled with the same message as for the map.
- Rapid typing, double-tap on a result, switching screens mid-request: only the last request may apply; a
  result is applied at most once.
- Very long/odd names are truncated visually, never in data; RTL/emoji/control characters are rejected or
  stripped by the schema.
- Large font sizes and screen readers: each result exposes name, kind and context in one accessible label;
  loading/empty/error changes are announced; no information by colour alone.
- Account change remounts the planning subtree, which drops search state.
- Slovenian UI strings, English code and docs.

## 7. API limits, caching, attribution, cost

### 7.1 Cost
Gazetteer and ORS free tier cost €0. The limiting factor is the **unverified** ORS geocoding quota. No paid
provider is introduced without approval (D1 follow-up).

### 7.2 Limits and quota control (all measurable)
- Client: min 3 chars, 300 ms debounce, one in-flight request, cancel on change, no request when the text is
  unchanged since the last result, session cache of last 20 queries.
- **Local-first:** ORS is called only if the gazetteer returns fewer than 5 results **or** the query contains
  a digit (address-like) **or** the user taps "Išči naslove in kraje". Hiking-name queries therefore consume
  no ORS quota in the common case.
- Server limiter per source IP/instance: ≤ 30 requests/min and ≤ 600/day to ORS in total (constants, to be
  reconciled with S1); over limit → ORS skipped, `partial`, never an error for the user. Single-flight on
  identical normalised queries.
- Server cache: bounded in-memory LRU, key = normalised query + `kinds` + focus rounded to ~5 km, TTL 24 h for
  ORS results (names/addresses rarely change; limited by S3's confirmed caching terms), max 500 entries;
  failures are **not** cached. The gazetteer is immutable per release (no TTL).
- No persistent search history or database (approved scope).

### 7.3 Gazetteer generation and freshness
A repository script (not part of the runtime, documented) derives `apps/api/data/places-si.json` from an OSM
Slovenia extract with a recorded extraction date; `PLACES_DATASET_VERSION` is reported by the health-adjacent
log line only. Refreshing is a manual, reviewed change (small diff-able JSON). Record counts per kind in the
verification document. Features without a name are excluded. Elevation is copied only from `ele` and only if
numeric and plausible (0–3000 m).

### 7.4 Attribution and licensing
- OSM-derived results (gazetteer, ORS/Pelias OSM data) require **"© OpenStreetMap contributors"** (ODbL).
  The UI shows the notice wherever search results are displayed (tappable to the OSM copyright page); the
  `attributions` array drives what is shown, so ORS-only results show the ORS credit too (exact wording per
  S3). Design is open; visibility is required and testable.
- Dataset: ODbL share-alike applies to the generated dataset; it must remain a separately identifiable
  file with a licence note (`docs/` or file header).
- The identifying User-Agent rule applies to any OSM-operated service; this design calls none at runtime.

## 8. Dependencies and files (preview, not authorization)

New dependencies: **none required** for search. `expo-location` (Expo-SDK-aligned, ~SDK 58) only if D2 is
approved. Expected touch points: `packages/shared` (places schemas, bounds), `apps/api/src/places/*`
(provider interface, gazetteer, ORS adapter, ranking, cache, route), `apps/api/src/app.ts` (route, limiter),
`apps/mobile/src/{places-api,use-place-search,route-draft,use-route-draft,use-planning-session,strings}.ts`,
`CreateRouteScreen.tsx`, `PlannerScreen.tsx`, a `PlaceSearch` component, docs (`API_CONTRACT.md`,
`ARCHITECTURE.md`, `TESTING.md` record).

## 9. Testable acceptance criteria

Automated tests mock ORS and native location; no live provider in the suite (docs/TESTING.md).

**Contract / API**
- AC-A1 Request validation: query < 3 or > 80 chars, control chars, `limit` outside 1–10, `focus` malformed or
  outside bounds (ignored, not an error), body > 1 KB → `INVALID_REQUEST`.
- AC-A2 Response always passes `PlaceSearchResponseSchema`; every result lies in `POI_BOUNDS`; coordinates are
  correct for `latitude`/`longitude` when the provider returns `[lon, lat]`.
- AC-A3 Malformed ORS items are dropped; a fully malformed ORS body ⇒ `partial` + gazetteer results, no 5xx.
- AC-A4 ORS timeout (4 s), 429, 5xx, network error each ⇒ 200 + `partial` with the right `unavailable.reason`;
  gazetteer results unaffected; failure not cached.
- AC-A5 Diacritic-insensitive: "skrlatica", "SKRLATICA", "Škrlatica" return the same top result.
- AC-A6 Ranking: exact > prefix > token; "dom" query favours huts; proximity only breaks ties; duplicates
  within 150 m merged with elevation/context preserved.
- AC-A7 Local-first: a query answered with ≥ 5 gazetteer results makes **zero** ORS calls; a digit query calls
  ORS; `includeRemote:false` never calls ORS.
- AC-A8 Cache: identical normalised query within TTL ⇒ one ORS call; after TTL or different `kinds`/focus
  bucket ⇒ new call; cache bounded at 500 entries.
- AC-A9 Limiter: the 31st request/min is answered without an ORS call and flagged `rate_limited`; own-API
  limit returns 429 with `Retry-After`.
- AC-A10 No query or coordinate appears in log output (spy on console).

**Draft preservation (core requirement)**
- AC-D1 Choosing a result in Create with a current calculation leaves `calculated` unchanged, marks the draft
  stale only if coordinates changed, calls `requestPlan`/save/discover **0** times.
- AC-D2 Same coordinates + different label ⇒ `draftFingerprint`/`routeFingerprint` identical; not stale.
- AC-D3 `replacePoint` keeps order, ids, other labels and stops; removes only the replaced point's stop;
  **Razveljavi spremembe** restores the calculated points with labels.
- AC-D4 Planner: choosing a result or tapping the map **keeps `plan`**, shows it as stale, keeps the schedule
  bound to the old fingerprint labelled outdated; pressing Izračunaj replaces them; no request before.
- AC-D5 Choosing results in Planner fills `target` then advances it exactly like map taps; start == end is
  rejected by the existing validation message.
- AC-D6 Point limit: the 11th point is refused for map and search alike.
- AC-D7 A failed/cancelled search leaves draft, calculation, date, stops and unsaved-text unchanged.
- AC-D8 Saved plan round-trip stores and reloads labels; plans without labels still load and render.

**Search UX state**
- AC-U1 Typing < 3 chars sends no request; typing "Triglav" sends exactly one request after the debounce;
  further typing cancels the earlier one; a late older response is ignored.
- AC-U2 Distinct rendered states for idle, loading, results, empty (complete), empty (partial), offline,
  rate-limited, with a map-selection action in empty/error.
- AC-U3 Ambiguous results show name + kind + context per row; two same-name rows are distinguishable.
- AC-U4 Results are applied at most once on double-tap; selecting then closing the search keeps the point.
- AC-U5 Account change/unmount cancels the in-flight request; no state update after unmount.
- AC-U6 Attribution notice is present whenever results are shown and reflects `attributions`.
- AC-U7 Accessibility: each row has one accessible label (name, kind, context); state changes announced.

**Location permission (mocked native module)**
- AC-L1 No permission request on launch or while only typing.
- AC-L2 Granted ⇒ exactly one position request, a labelled point, no subscription left active.
- AC-L3 Denied/blocked/services off/timeout ⇒ explanation, no point, search and map still work, no repeated
  automatic prompt.
- AC-L4 A fix outside Slovenia is rejected, not clamped.
- AC-L5 Device coordinates never appear in a places request.

**Manual / device (recorded separately, not claimed by automated tests)**
- AC-M1 Spike S1 results recorded with the pass criteria (§4.4); S2 counts and size recorded; S3 terms
  recorded.
- AC-M2 iPhone EAS build: search "Aljažev dom", "Vrata", "Bled", an address; choose as start/via/finish in
  Create and in Planner with an existing calculated route; route stays visible/stale; calculate works.
- AC-M3 Airplane mode during typing; location denied flow; large font size.

## 10. Decisions (all approved 2026-12-06)

| # | Decision | Outcome |
|---|---|---|
| D1 | Hybrid: local OSM gazetteer for hiking features + ORS geocoding for addresses/places behind one API facade; ODbL accepted for the generated file. Spikes S1–S3 first. | **Approved.** S1–S3 supported the design (§12). |
| D2 | Optional one-shot "Uporabi mojo lokacijo" via `expo-location` (foreground only; asked only on tap). | **Approved, implemented.** Needs a new EAS development build (native module). |
| D3 | Display-only `waypointLabels` additive in `SavedPlan`, not part of route identity. | **Approved, implemented.** |
| D4 | Planner point edits (map and search) keep the route and mark it stale instead of clearing it. | **Approved, implemented** (§12.3). |
| D5 | Milestone name **F5S**; F6 remains GPX. | **Approved.** |

## 11. Verification record

See [`docs/testing/LOCATION_SEARCH_VERIFICATION.md`](../testing/LOCATION_SEARCH_VERIFICATION.md), using `CHECKPOINT_TEMPLATE.md`: per AC the command or
case, actual result, platform, date, and status (passed / failed / pending / superseded). Provider spikes and
device cases stay **pending** until actually run. Commands: `npm run verify` and the `npm run mobile:check`
preflight before device testing.

## 12. Rev. 2 — spike results and deviations from rev. 1 (authoritative where they differ from §1–§11)

### 12.1 Spike results (details and numbers in the verification record)
- **S1 (ORS):** the geocoder exists on the **new** host only: `https://api.heigit.org/pelias/v1/{search,autocomplete}`
  (existing keys work, `Authorization: <key>` header). `api.openrouteservice.org` answers **HTTP 410**; the `/openrouteservice/geocode/*`
  paths on the new host answer 404. Live quota header: **`x-ratelimit-limit: 3000`** with a 24 h reset window. Latency p50 ≈ 100 ms.
  Quality on a 45-query Slovenian test set (gold coordinates approximate): places and addresses good, **peaks/huts/trailheads incomplete** (autocomplete top-3:
  peaks 6/10, huts 7/8, trailheads 5/8, places 7/8, addresses 5/6) — confirming the need for the local gazetteer.
- **S2 (gazetteer):** 13 679 named OSM features (10 934 peaks, 313 huts, 326 passes, 97 lakes, 2 007 localities, 2 trailheads),
  **907 KB raw / 287 KB gzip** (budget ≤ 2 MB gzip). Known gaps: OSM tagging is incomplete (e.g. *Kocbekov dom na Korošici*,
  *Krma* are not in the extract; `highway=trailhead` is almost unused) — ORS fills them; gazetteer rows have no municipality context.
- **S3 (terms):** HeiGIT's ToS/plans pages could not be read (JS-rendered). Pelias responses carry an `attribution` URL
  (`openrouteservice.org/terms-of-service/#attribution-geocode`); a staff reply states results are CC-BY-SA 4.0 and commercial use is
  allowed on the Standard plan. **Caching and storage terms for geocoding results are not stated anywhere readable.**

### 12.2 Changes to rev. 1 (all verified in code and tests)
- Remote provider path is `api.heigit.org/pelias/v1/autocomplete` (§4.1/§5.1 host and endpoint); layers sent explicitly (`address` only
  for digit queries because the provider excludes it by default); `boundary.country=SI`; `focus.point` = map centre.
- `PlaceCandidate.source` is `'gazetteer' | 'ors'` (no catalogue source: catalogue anchors are coordinates without place names).
- `PlaceSearchRequest` gained `forceRemote` (explicit "Išči tudi naslove in kraje"); `includeRemote:false` = gazetteer only.
- **Cache TTL is 1 hour (not 24 h)**, in-process memory only, bounded to 500 entries, failures never cached — because the caching terms
  are unverified. **Quota guard** is 40 remote calls/min and 1 500/day (half the observed 3 000/day), not 30/600. Own API limit: 60
  searches/min per client IP (`429 PLACES_RATE_LIMITED` + `Retry-After`). New `ApiError` codes: `PLACES_RATE_LIMITED`,
  `PLACES_UNAVAILABLE`. Remote deadline 4 s; mobile deadline 8 s.
- Role chips read "Kot izhodišče / Kot cilj / Kot vmesno točko / Samodejno". Per-point **"Zamenjaj lokacijo"** replaces one point.
  Replacing a point removes only that point's F4 stop.
- A place equal to its neighbour is not blocked at selection; the existing draft validation ("Zaporedni točki ne smeta biti enaki")
  shows and disables calculation, as for map taps.
- Search state is not persisted; choosing a result clears the query and results (the point and a "Dodano: …" notice remain).

### 12.3 D4 detail (Planner)
Map tap and search no longer call `invalidate()`. The displayed calculation stays: its line is drawn muted and dashed, a
"Prejšnji izračun — ne ustreza več …" notice and **Razveljavi spremembe** appear, and the **result panel with plan-derived actions
(3D, preparation)** is hidden until the user presses **Načrtuj pot** — the same rule Create already used. The pending request is
cancelled by an edit so an obsolete answer cannot arrive. An explicit recalculation still replaces the displayed plan (007 T10),
and a **date** edit still clears it (unchanged). Test `002 AC7` was the only specification this changed and was rewritten as
`002 AC7 (F5S D4)`; every other existing test passes unchanged.

### 12.4 Known limitations
- Gazetteer names carry no municipality; same-name results are separated by kind and elevation only. Exact-name queries that match ≥ 5
  local rows (e.g. "Vrata") do not consult ORS unless the user taps "Išči tudi naslove in kraje".
- ORS caching/storage terms and plan quotas remain unconfirmed in writing (§12.1); the guard and TTL are deliberately conservative.
- Planner labels are display-only and not saved (the Planner does not save plans); Create saves them in `waypointLabels`.
- Device behaviour (iPhone permission prompt text, keyboard, map animation) is **not** covered by the automated suite.
