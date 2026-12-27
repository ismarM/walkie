# F4 — Koče, POI in postanki (huts, POI and stops)

> **UI6 (2026-12-27):** stops are the sheet "Ob poti" on "Nova pot". The Planner and its automatic POI markers are gone. Search, proposal, accept and undo are unchanged. See [UI6_NOVA_POT](UI6_NOVA_POT.md).

Status: **implemented; user approved the iPhone result and authorized PR #13 merge on 2026-12-06**, subject to passing CI. Original D1–D9 approval: 2026-12-06; D5 was revised after device feedback. Detailed unrecorded device cases are not claimed as passed.
Branch: `feat/f4-poi-stops` (from `origin/main` @ `c695b32`, PR #11 merged).

Sources: blueprint V3 §3 C/C1, §4A (`RouteStop`, `RoutePOI`, rules 1–4), §7 (F4 row);
route-builder roadmap §4 "Geometry-based discovery" and "Add a candidate without
claiming accessibility", §8 F4; `docs/product/F3_PLANNER.md`; `docs/API_CONTRACT.md`.
Overrides from `NEXT_STEPS.md`: sign-in is mandatory (no guest mode); no `/api/v2`
endpoints and no server snapshot registry.

## 0. Audit of the existing POI code (`apps/api/src/enrichment.ts`)

- `createPois` runs automatically inside `POST /api/hikes/plan` for every route.
- One Overpass request, `around:500` over **all** geometry vertices, 4 categories
  (`tourism=alpine_hut`, `amenity=drinking_water`, `amenity=shelter`,
  `tourism=viewpoint`), 8 s deadline, `out center`.
- Routes with **>500 vertices or >100 km are skipped entirely** → `unavailable`, with
  no reason. Dense ORS hiking geometry often exceeds 500 vertices, which is a likely
  cause of the historical "Podatki o točkah ob poti niso na voljo".
- Status is only `available | unavailable`; no partial coverage, no retrieval time,
  no along-route position, no node vs. area-centre distinction, no wilderness huts.
- Way/relation centres are used as markers (fine for display, not for routing).
- The Create screen (F3) does not display POIs at all; the Planner shows markers.

## 1. Goal

On the "Ustvari svojo pot" screen, after a current calculation, the user can ask
for **real OSM candidates along the calculated line**, inspect them (source, kind,
location kind, distance from the line), and explicitly turn one into a **stop**:
the point is inserted into the F3 ordered points, the route is recalculated through
the same router, the delta is shown and the user accepts or rejects it. Stops carry
a planned break duration that is saved in the plan.

## 2. Scope

In scope:

1. **Discovery endpoint** `POST /api/hikes/pois` (v1 namespace, unauthenticated like
   `/api/hikes/plan`, not a v2 endpoint, no snapshot registry). Input is the current
   calculated geometry; output is a coverage-aware candidate list (§3).
2. **Chunked Overpass discovery** replacing the 500-vertex skip *for this endpoint*:
   adjacent chunks sharing a boundary vertex, sequential requests, explicit partial
   coverage. No simplification, no truncated query reported as complete.
3. **Categories** (§4, decision D3), with benches/picnic sites as an opt-in toggle.
4. **Create screen additions** (no redesign of existing sections):
   - "Poišči točke ob poti" button, visible only with a current (non-stale) result.
   - Candidate section: four distinct states — loading, **complete**, **partial**,
     **unavailable**, **empty** (complete with zero items) — plus offline/timeout.
   - Each candidate row: category label, name (or "Brez imena v OSM"), distance from
     the line ("~120 m od trase"), location kind ("točka" / "približno središče
     območja"), source "© OpenStreetMap contributors", retrieval time.
   - Candidate markers on the Create map, visually distinct from point/stop pins.
   - "Dodaj kot postanek" per candidate (§5).
   - Stop editing: break duration stepper per stop, remove stop.
5. **Stops in the draft and saved plan** (`plannedStops`, §6), backward compatible.
6. Permanent disclaimers: proximity ≠ verified access; OSM tag ≠ open/staffed hut;
   `drinking_water`/spring ≠ potable or flowing water.

Out of scope: departure time/ETA/schedule/date picker/weather/gear/AI (F5), GPX (F6),
GPS (F7), paid Mistral calls, authenticated backend endpoints, `/api/v2`, snapshot
registry, changes to the existing Planner/Details/Home screens, changes to the
behaviour of `/api/hikes/plan` (its built-in `pointsOfInterest` stays as is),
discovery on catalogue routes or the Planner (C1 "every route" is deferred, see D8),
rate limiting, new native dependencies, `.env` changes.

## 3. Contract: `POST /api/hikes/pois`

Request (validated with shared zod schema):

```ts
{
  geometry: RouteGeometry;          // LineString [lon, lat], 2..4000 vertices
  includeOptional?: boolean;        // benches + picnic sites, default false
}
```

- Separate JSON body limit **192 kB** for this route only (4000 vertices ≈ 120 kB);
  the global 16 kB limit is unchanged.
- Server computes geodesic length itself; > **100 km** → `unavailable/too_long`.
- Coordinates must be finite and inside a Slovenia+margin bounding box
  (lat 45.2–47.1, lon 13.2–16.8) — Walkie is a Slovenia app and this bounds abuse of
  the public Overpass instance. Outside → 400 `INVALID_REQUEST`.
- The client never supplies Overpass expressions, URLs, radii or raw tags.

Response 200:

```ts
{
  status: 'complete' | 'partial' | 'unavailable';
  reason: null | 'too_long' | 'provider_error' | 'timeout' | 'invalid_response' | 'too_many_results';
  coverage: { coveredMeters: number; totalMeters: number; chunks: number; coveredChunks: number };
  corridorMeters: number;           // 300 (D2)
  retrievedAt: string;              // ISO datetime
  source: 'openstreetmap';
  attribution: '© OpenStreetMap contributors';
  queryVersion: 'f4-1';
  items: RoutePoi[];                // sorted by alongRouteMeters
}
RoutePoi = {
  id: string;                       // "osm-node-123"
  osmType: 'node' | 'way' | 'relation'; osmId: number;
  category: PoiCategory;            // §4
  name: string | null;              // trimmed OSM name, never invented
  latitude: number; longitude: number;
  locationKind: 'node' | 'area_centre';
  distanceFromRouteMeters: number;  // straight-line to the polyline, rounded
  alongRouteMeters: number;         // cumulative position of the nearest point
  shelterType?: string;             // OSM shelter_type when present
  elevationMeters?: number;         // OSM ele when numeric
}
```

- `complete` + `items: []` = empty (successful query, nothing found).
- `partial` = at least one chunk succeeded and at least one failed/timed out; items
  from covered chunks are returned and the UI says the result is incomplete.
- `unavailable` = no chunk succeeded or the route is too long; `items: []`.
- Errors: 400 `INVALID_REQUEST` for invalid input; provider problems never produce
  4xx/5xx — they produce `unavailable`/`partial` with a safe reason code.

Limits (proposed product bounds, not provider guarantees):
≤500 vertices per chunk, ≤8 chunks (so ≤4000 vertices), ≤100 km, sequential
requests, Overpass `[timeout:10]`, **22 s overall deadline**, ≤1000 raw elements per
chunk (more → that chunk fails as `too_many_results`), ≤300 returned items.
Mobile deadline for this call: 30 s, with user cancel.

Post-filtering against the **original full geometry**: dedupe by OSM type/ID, exact
corridor distance ≤ corridorMeters, `alongRouteMeters` from the nearest segment.

Cache (D6): process-local LRU, ≤50 entries, 1 h TTL, key = hash(geometry,
includeOptional, queryVersion); only `complete` results are cached; concurrent
identical requests are coalesced (single-flight).

## 4. Categories (`PoiCategory`)

| Category | OSM tag | Slovenian label | Default |
|---|---|---|---|
| `mountain_hut` | `tourism=alpine_hut` | Planinska koča | on |
| `wilderness_hut` | `tourism=wilderness_hut` | Bivak / zasilno zavetišče | on |
| `shelter` | `amenity=shelter` (+`shelter_type`) | Zavetje | on |
| `viewpoint` | `tourism=viewpoint` | Razgledišče | on |
| `drinking_water` | `amenity=drinking_water` | Vodni vir (oznaka OSM) | on |
| `spring` | `natural=spring` | Izvir | on |
| `bench` | `amenity=bench` | Klop | opt-in |
| `picnic_site` | `tourism=picnic_site` | Prostor za piknik | opt-in |

`amenity=rest_area` is deliberately not used. Water rows always show
"Pitnost in pretok nista preverjena." Hut rows always show "Odprtost in oskrba
nista preverjeni."

## 5. "Dodaj kot postanek" (add a candidate as a stop)

1. Requires a current result and fewer than 10 points; otherwise the button is
   disabled with a reason ("Načrt ima že največ 10 točk").
2. **Insertion position** (pure function, tested): the candidate is projected onto
   the current geometry; the leg containing the nearest projection decides the
   insertion index (insert before that leg's end point). If the candidate is within
   the corridor of **more than one leg** at positions ≥ 1 km apart along the route
   (loop / out-and-back / self-crossing), the user picks "Po točki X" from a short
   list instead of the app guessing.
3. **Area centres** (`locationKind = area_centre`): before routing, a confirmation
   "Lokacija je približno središče objekta, ne preverjen vhod. Pot bo izračunana do
   te točke." with Nadaljuj / Prekliči.
4. A **proposal** is calculated with the same `requestPlan` → `/api/hikes/plan` with
   the new ordered points. The accepted plan, its line and points stay untouched and
   visible while the proposal loads; the proposal line is drawn dashed.
5. Proposal card shows: new totals and **delta** of distance, ORS time and ascent
   ("+1,2 km · +25 min · ↑ +140 m"; ascent "ni na voljo" when either is null), the
   snap offset ("Trasa se točki približa na ~X m", from the leg boundary vertex), and
   **Sprejmi** / **Zavrzi**. If the offset is > 30 m an extra warning says the route
   does not reach the point; accepting is still allowed but the stop is labelled
   "trasa se ne približa točki". The offset is a routing tolerance, never an access
   or safety statement.
6. **Sprejmi** atomically replaces points + calculation and adds the stop with the
   default break (D4). Already found candidates remain available (D5), with distances
   and ordering recalculated locally against the accepted line. No Overpass call is
   made automatically. **Razveljavi dodajanje** (one level) restores the previous
   points, calculation, stops and candidate search state without a request.
7. **Zavrzi**, routing failure, timeout, offline, or cancel → the proposal is dropped
   and the previous plan is unchanged (Slovenian message, "Poskusi znova").
8. Any manual point edit while a proposal is loading cancels the proposal.

## 6. Stops in the domain and saved plan

Draft: `stops: {pointId, breakMinutes, label, source, poi?}[]`, keyed by the F3
`DraftPoint.id`, so move/reorder keeps the stop attached and removing the point
removes its stop. Any **via** point can carry a break (D7); a POI stop always exists
for an accepted candidate even with 0 min. Break: 0–240 min, step 5, stepper with
accessible labels. Break edits never trigger routing and never make the result stale.
The summary shows "Skupaj načrtovanih odmorov: N min" — no ETA, no clock times (F5).

`SavedPlan.plannedStops` (shared schema, replaces `z.array(z.never()).max(0)`):

```ts
PlannedStop = {
  id: string;
  waypointIndex: number;           // index into orderedWaypoints, must be a via point (1..n-2)
  breakMinutes: number;            // int 0..240, multiple of 5
  label: string;                   // 1..100, OSM name or category label or "Vmesna točka N"
  source: 'user' | 'openstreetmap';
  poi?: { id; osmType; osmId; category; name; locationKind; distanceFromRouteMeters; retrievedAt;
          snapOffsetMeters: number | null };
}
```

Refinements: unique `waypointIndex`, ≤8 stops, `source === 'openstreetmap'` iff `poi`
present, stops only on `editor: 'create'` plans. Saving a plan with changed stops
but the same route bumps the revision (F2 rule).

**Migration:** additive. Every existing F2/F3 record has `plannedStops: []`, which
stays valid — no rewrite of stored records, no data loss (tested with fixtures of
real F2 and F3 payloads). A client from before F4 shows a plan with stops as
"Nepodprta različica načrta" (same mechanism as F3), it does not delete it.
Firestore rules are unaffected (payload is an opaque string).

Reopening a saved plan restores points, result and stops without routing or
discovery calls.

## 7. Slovenian UI states (Create screen)

- Discovery idle: "Poišči točke ob poti" + hint "Iskanje koč, zavetij, razgledišč in vode v pasu 300 m ob izračunani trasi."
- Loading: "Iščem točke ob poti …" + Prekliči.
- Complete: "Najdenih N točk ob poti · © OpenStreetMap contributors · pridobljeno HH:MM".
- Empty: "Ob tej trasi ni najdenih točk v OpenStreetMap. To ne pomeni, da jih na terenu ni."
- Partial: "Pregledanih X od Y km trase. Seznam je nepopoln." + Poskusi znova.
- Unavailable: reason-specific — too long ("Trasa je predolga za iskanje točk (največ 100 km)."),
  provider/timeout ("Storitev OpenStreetMap trenutno ni dosegljiva. Načrt poti ostaja nespremenjen.").
- Offline/network, timeout, invalid response: reuse the F3 wording style.
- After accepting a stop: retain candidates, mark them as previously found, and
  display distances to the current route. Source/time/coverage refer to the original
  search; no claim of complete discovery for the changed route. Explicit refresh
  searches the current line. Manual point edits still hide invalidated candidates.
- Disclaimer always under the list: "Bližina trase ne pomeni preverjenega dostopa. Oznake OSM ne potrjujejo odprtosti koče ali pitnosti vode."

## 8. Decisions requiring approval

- **D1 Endpoint shape:** new `POST /api/hikes/pois` taking the client's current
  geometry (recommended). Alternative: re-route on the server from points (extra ORS
  call, geometry may differ) or v2 + snapshot registry (excluded by you).
- **D2 Corridor:** fixed **300 m** (recommended; current enrichment uses 500 m; the
  blueprint warns that 500 m ≠ "on the route"). Distance is always shown per item.
  Alternative: user-selectable 150 / 300 / 500 m.
- **D3 Categories:** table in §4 — huts, wilderness huts, shelters, viewpoints,
  `drinking_water`, `natural=spring` on by default; benches + picnic sites opt-in.
- **D4 Default break:** 15 min for huts/wilderness huts, 10 min for shelters/
  viewpoints/benches/picnic sites, 5 min for water; editable 0–240 min.
- **D5 Revised by user feedback, 2026-12-06:** accepting a stop retains already
  found candidates and locally recomputes distance/along-route order for the new
  geometry. Keep candidates even when they are now outside 300 m. Added candidates
  show "V načrtu" and cannot be added twice. Label the list as previously found,
  preserve original source/time/coverage, and offer optional explicit refresh for
  new candidates. Undo restores the previous discovery state. Manual point edits,
  reset and opening another plan do not carry the list to an unrelated route.
  This supersedes the original clear-after-accept rule; no API/schema change.
- **D6 Small in-memory result cache** (1 h, 50 entries, complete results only) to
  reduce public Overpass load. It is a response cache, not a snapshot registry.
- **D7 Breaks on user via points too** (recommended), not only on POI stops.
- **D8 Create screen only** in F4. The Planner keeps its existing automatic POI
  markers unchanged; discovery for catalogue/Planner geometries is a later step.
- **D9 Slovenia bounding box** on the endpoint input (recommended).

## 9. Acceptance criteria

Automated (Overpass and ORS mocked, no network):

- AC1 Chunking: a 1 200-vertex geometry produces 3 Overpass requests whose vertex
  ranges are contiguous and share boundary vertices; a 4 001-vertex geometry → 400;
  a 101 km geometry → `unavailable/too_long` with zero Overpass calls.
- AC2 Categories: fixtures for every category in §4 map to the right category;
  benches/picnic only with `includeOptional`; unrelated tags are ignored; names are
  trimmed and missing names stay `null`.
- AC3 Post-filter: element exactly at 300 m kept, 301 m dropped; duplicates across
  chunks deduped by type/ID; way/relation → `area_centre`, node → `node`; items sorted
  by `alongRouteMeters`.
- AC4 Coverage: all chunks OK → `complete`; all OK, zero items → `complete` + `[]`;
  one of three fails → `partial` with correct `coveredMeters`; all fail / HTTP 5xx /
  malformed JSON / `remark` / timeout → `unavailable` with the right reason; the
  overall deadline stops remaining chunks.
- AC5 Endpoint: invalid geometry / outside bbox / too large body → 400; never 5xx for
  provider failures; `/api/hikes/plan` behaviour unchanged (existing tests stay green).
- AC6 Cache: identical second request → zero Overpass calls; partial not cached;
  concurrent identical requests → one provider sequence.
- AC7 Insertion: candidate near leg 2 of A→B→C→D inserts between B and C; loop /
  out-and-back fixture yields two choices; area centre requires confirmation.
- AC8 Proposal: accept replaces points/result atomically and adds the stop with the
  default break; reject, routing error, offline and cancel keep the previous plan,
  points and stops byte-identical; delta values computed correctly incl. null ascent;
  offset > 30 m shows the warning; superseded proposal responses are ignored;
  one-level undo restores the previous state without a request.
- AC9 Stops: move keeps the stop attached; removing the point removes the stop;
  break edits do not mark the result stale and do not call the router.
- AC10 Saved plan: F2 and F3 fixtures still parse unchanged; plan with stops
  round-trips; invalid stops (start/end index, duplicate index, non-multiple of 5,
  OSM stop without `poi`, stops on a `planner` plan) are rejected; reopening restores
  stops with zero routing and zero discovery calls; save after break edit bumps revision.
- AC11 UI: each discovery state renders its Slovenian text; source/attribution and
  disclaimers visible; buttons have accessibility labels; discovery button hidden
  while stale/no result; candidate list retained after accept with updated distances,
  previous-search notice, unchanged provenance/coverage and zero new discovery calls.
  A second candidate can be proposed/accepted; undo restores the prior search state;
  failed proposals preserve candidates; manual point edits invalidate their display.
- `npm run verify`, `npm run test:rules`, `cd apps/mobile && npx expo install --check` pass.

Manual on the iPhone (EAS dev build via `npm run device`):

- M1 Create a route near a known hut (e.g. Kamniška Bistrica → Kamniško sedlo) →
  Poišči točke ob poti → real OSM huts listed with distance and source.
- M2 Dodaj kot postanek → proposal with delta → Sprejmi → route passes through the
  hut; other candidates remain visible and selectable without searching again.
  Add a second candidate and verify updated distances and the previous-search
  notice. Razveljavi dodajanje restores the previous route and candidates without loading.
- M3 Set break to 30 min → Shrani → kill app → reopen → plan shows the stop and break.
- M4 Airplane mode → Poišči → offline message; Dodaj kot postanek → offline, plan unchanged.
- M5 One bounded live check recorded (route, vertex count, chunk count, status,
  OSM IDs). If Overpass is down, record it and retry later — never fabricate.

## 10. Planned files

- `packages/shared/src/poi.ts` (new: request/response/RoutePoi/PoiCategory schemas),
  `saved-plan.ts` (`PlannedStop`), `index.ts`, tests in `packages/shared/test/`
- `apps/api/src/poi-discovery.ts` (new: chunking, query, post-filter, cache),
  `app.ts` (route + body limit); `enrichment.ts` only exports reused helpers
- `apps/mobile/src/poi-api.ts` (client), `route-stops.ts` (pure: insertion,
  delta, stop ops), `route-draft.ts` / `use-route-draft.ts` (stops, proposal, undo),
  `components/PoiCandidates.tsx`, `CreateRouteScreen.tsx` (new sections), `strings.ts`,
  `saved/SavedPlansScreen.tsx` (optional "N postankov" label only)
- Tests: `apps/api/test/f4-poi-discovery.test.ts`, `apps/mobile/test/route-stops.test.ts`,
  `apps/mobile/test/CreateRoutePoi.ui.test.tsx`, additions to existing F3 tests
- `docs/API_CONTRACT.md`, this file (verification record), `docs/product/NEXT_STEPS.md`

No new dependencies. No native changes → the existing EAS development build should
be sufficient.

## 11. Spec corrections during implementation (2026-12-06)

1. **Vertex cap 3993, not 4000:** 8 chunks of 500 vertices that share boundary vertices
   cover 8·499+1 = 3993 vertices. More → 400.
2. **Time budgets** (old → new): Overpass `[timeout:10]` → `[timeout:25]`, per chunk
   12 s → 30 s, overall 22 s → 40 s, mobile 30 s → 45 s. Reason: measured live latency of
   public Overpass instances on 2026-12-06 was 10–30 s for a single 178-vertex query
   (one request at ~10.6 s, one at ~29.8 s, several above 30 s). With the old budgets
   nearly every live request would have been reported as unavailable.
3. **Overpass `User-Agent`:** public `overpass-api.de` now answers anonymous clients with
   HTTP 406. Both F4 discovery and the existing Planner enrichment (`createPois`) now send
   `Walkie/0.1 (student hiking planner; <repo URL>)`. This was a root cause of the
   historical "Podatki o točkah ob poti niso na voljo".
4. **`OVERPASS_URL`** (optional, server-only, HTTPS) selects the Overpass instance. The
   default is still `overpass-api.de`. Which public instance to use, or whether to run
   our own, is your operational decision.

5. **iPhone feedback round 1 — chunking and query (old → new):** ≤500-vertex chunks with an
   `around:300,<all vertices>` query → chunks of ≤12.5 km (shared boundary vertex; ≤8 chunks
   for ≤100 km) queried by the chunk's bounding box padded by 300 m, with exact tags and
   `out center qt`. Every element is still filtered against the full line at exactly 300 m,
   so results are unchanged. Reason: the iPhone session logged `timeout` for both chunks on
   `overpass-api.de`. Measured on the same 395-vertex route: bbox 12.7 s vs `around` 20.7 s;
   the request body is 254 B instead of 47 kB. `queryVersion` is now `f4-2`.
6. **Bounded retry/failover:** with one instance, a fast transient failure
   (429/502/503/504/network) is retried once after 2 s (Retry-After, capped at 5 s), only if
   ≥8 s of budget remain. `OVERPASS_URL` may list up to 3 HTTPS instances; a failed chunk moves
   to the next one and the remaining budget is shared between attempts. Default: only
   `overpass-api.de`.
7. **Failure wording:** each reason has its own Slovenian message that starts with "Iskanje ni
   uspelo …" and says "To ni prazen rezultat". An empty result starts with "Iskanje je uspelo".
8. **Navigation (iPhone round 1):** the "Načrtuj pot" tab returns to the planning screen used
   last (Planner or Create) and is highlighted on Create. This replaces F3 §7's "bottom bar
   highlights Domov on Create". The Planner shows "Nadaljuj osnutek »Ustvari svojo pot«" while
   the Create draft has points. The draft itself was never lost; it lives in app memory (it
   does not survive the app being killed).

## 12. Verification record (2026-12-06, Linux)

Current update: the Expo dependency failure below is historical. PR #14's SDK 58
patch alignment and PR #12's F2 fix are now merged and included in this branch;
`expo install --check` passes. F4/PR #13 remains draft and unmerged. The current
iPhone planning failure is under [stabilization](../testing/STABILIZATION_2026-12-06.md);
previous automated/live checks do not establish device acceptance.

| Command | Result |
|---|---|
| `npm run verify` | pass — see PR description for counts |
| `npm run test:rules` | pass (1/1) |
| `cd apps/mobile && npx expo install --check` | **fails on `main` too**: Expo published SDK 58 patch releases (`expo ~58.1.1`, `expo-dev-client ~58.0.22`, `expo-file-system ~58.0.16`, `jest-expo ~58.0.16`). Not caused by F4; upgrade is a separate decision (may require a new EAS dev build). |

New tests: `apps/api/test/f4-poi-discovery.test.ts` (AC1–AC6, User-Agent, endpoint setting),
`packages/shared/test/f4-poi.test.ts` (AC10 migration fixtures, schemas, geometry),
`apps/mobile/test/route-stops.test.ts` (AC7–AC10 pure logic, POI client),
`apps/mobile/test/CreateRoutePoi.ui.test.tsx` (AC8, AC9, AC11 UI flows).

Live check (bounded, real ORS, real Overpass, no Mistral):
- ORS: Storžič preset 2.43 km / 178 vertices / ↑1016 m; Lovrenška jezera 10.35 km /
  395 vertices / ↑1162 m — both 200.
- Overpass `overpass-api.de`: 406 without User-Agent (fixed). With it, the instance was
  overloaded (status endpoint timed out; queries >30 s or 504).
- Direct Overpass probes with the F4 query shape on a public mirror (no longer used) returned
  real OSM objects along the Storžič line: `way/483402029` alpine_hut "Dom pod Storžičem",
  `way/483491369` wilderness_hut "Bivak v Storžiču", `node/5912418417` drinking_water.
- First round: the end-to-end call did not complete (provider timeout/504; correctly
  reported as `unavailable/timeout`).
- **After corrections 5–6 (M5 done, end-to-end through `/api/hikes/pois`, mirror configured
  as second instance for this run only):**
  - Lovrenška jezera: `overpass-api.de` 502 → failover → `complete` in 7.8 s, 10 springs
    (e.g. `node/561309133` at 0 m).
  - Storžič: `overpass-api.de` timeout → failover → `complete` in 27.4 s: Dom pod Storžičem
    (`way/483402029`, area centre, 106 m) and drinking water (`node/5912418417`, 30 m).
    Detour via the hut through real ORS: 2.43 → 2.65 km, ↑ +10.5 m, snap offset ~12 m.
  - With only the default instance, Storžič timed out in that window. Reliability depends on
    public Overpass load; the instance list is your operational decision.
- The existing Planner enrichment (v1 `pointsOfInterest`, 8 s, `around`) was not redesigned
  and will often stay unavailable under load.

User feedback correction (2026-12-06): D5 and AC11 above now require candidate
retention after accepting stops. This is an approved behavior change, not a test
harness relaxation. The discovery endpoint and its corridor/coverage contracts
remain unchanged.


## Finalization — 2026-12-06

The user reported “It works great” after the candidate-retention correction and
then explicitly authorized finalizing/merging F4, provided the step is implemented.
All scoped functionality is implemented with automated coverage. PR #13 contains
F4, the device stabilization and the current architecture/runbook documentation.
No F5, new native dependency, private environment edit or paid Mistral call.

Final local gates: `npm run verify` passed (dev 43, API 227, mobile unit 89,
mobile UI 184, shared 57; strict types, protobuf and backend build pass),
`npm run test:rules` passed (1/1), and `npx expo install --check` passed.
Physical evidence includes a correlated successful iPhone planning response and
the user's successful review of candidate retention. Individual save/kill/reopen,
airplane-mode and platform cases without explicit results remain unrecorded;
they are not converted into passed checks by the merge approval.

Known operational limit: public Overpass can fail/timeout. The API reports
partial/unavailable data and retains calculated routes. Retained candidates are
previously discovered data with current local distances, not a fresh search of
the revised route. No additional product decision is needed for this merge.
