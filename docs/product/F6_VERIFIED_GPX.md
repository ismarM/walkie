# F6 — Verified GPX Hiking Routes

Status: **rev. 3 (2026-12-06) — read-only verified-trail display IMPLEMENTED and MERGED (PR #20, user-approved merge).
iPhone verification not confirmed.** D11, D13, D14, D15, D16 approved as recommended; **D12 (walking-time rule) is NOT
approved** — DIN 33466 must first be validated against more published times (§16.3), so no trail ETA/time is calculated.
Evidence: [F6a source investigation](../testing/F6A_SOURCE_INVESTIGATION.md).

Since [UI5](UI5_PODROBNOSTI_POTI.md) (approved 2026-12-27): Storžič has verified heights from the GURS 5 m model (D13 closed for it, without lidar; D14 no
longer applies to it); both trails are planned on their own line with the time model validated in
[F6B_DURATION_VALIDATION](../testing/F6B_DURATION_VALIDATION.md), which replaces D12; published figures moved to "Opis, viri in licence" (replaces D7).

Approval adjustments (user, 2026-12-06):
1. D1 — OSM + own recordings; investigate PZS permission without blocking F6 on it.
2. D2–D4 — bundle verified trails; validate elevation quality; proposed checks plus manual review.
3. D5 — `fast-xml-parser` as a **development-only** dependency (build script), never in the app bundle.
4. D6 — proposed formula only after its rates are verified against authoritative sources (done in §15.3: it was not
   sourced as written → D12).
5. D7 — measured trail figures **alongside** clearly labelled published figures.
6. D8–D9 — fixed-trail stops deferred; the four catalogue routes first.
7. D10 — return trips only where appropriate for the actual trail (§15.4).
8. Only **F6a** is authorized; F6b/F6c are not.
Baseline: `main` @ `9aa4254` (F5P merged, PR #18/#19).
Sources: [blueprint V3 §2, §4, §7 F6](WALKIE_PRODUCT_BLUEPRINT_V3.md), [route-builder roadmap §F6](WALKIE_ROUTE_BUILDER_ROADMAP.md),
[F5 §4.1, §4.3, §9](F5_SMART_PREPARATION.md), [F5P](F5P_ONBOARDING.md), [F4](F4_POI_STOPS.md), [F2](F2_SAVED_PLANS.md),
`docs/testing/HOME_ROUTE_DATA_REVIEW.md`, `apps/mobile/assets/routes/README.md`, `docs/ARCHITECTURE.md`, `docs/API_CONTRACT.md`.
Carried over: mandatory sign-in, no `/api/v2`, no server snapshot registry, no new database, no background GPS.

## 1. Goal

For a small number of catalogue hikes, Walkie shows **the real, marked trail the published description talks about**
— not a calculated connection between two endpoints — and uses that exact line everywhere:

1. Route Details shows the verified trail on the map, with distance, ascent, descent, the highest point and an elevation
   profile, all measured from that line;
2. 2D/3D preview draws the same line with the same figures;
3. the hiker can plan the trail as it is (date, departure, pace, optional return the same way), get **an honest,
   documented time estimate and ETAs**, hourly weather and preparation advice — without any ORS call;
4. a verified trail and an ORS calculation can never be confused: different badge, wording, colour of the source
   line and data provenance; editing a verified trail explicitly creates a calculated variant.

Non-goals (F6): user GPX import/upload, GPX export, GPS navigation/progress (F7), offline maps (F8), new catalogue
regions beyond §3.5, current trail-condition reports, safety certification.

## 2. What exists today (inspected at `9aa4254`)

| Area | Current behaviour | Consequence for F6 |
|---|---|---|
| Catalogue (`packages/shared/src/catalogue.ts`) | 4 editorial `HomeRoute`s with published duration/distance/ascent, difficulty source, photo licence and an endpoint `preset` (Ojstrica: `null`). No geometry. gRPC "Poti s spleta" serves the same records. F5P added `ROUTE_PROFILE_TAGS` beside the record to keep the wire form unchanged. | Trails are attached the same way: a separate `VERIFIED_TRAILS` registry keyed by route id. `HomeRoute` and the protobuf stay unchanged (§6.1). |
| Route Details (`screens/RouteDetailsScreen.tsx`, `route-details.ts`) | `resolveRouteDetails` already returns `geometry: {status: 'unavailable', reason: 'not-sourced'}`. Map card shows the user's own plan or an automatic ORS preview (`use-route-preview.ts` calls `/api/hikes/plan` on open). Note: "Zemljevid in 3D prikazujeta izračun …". Published metrics strip labelled "po viru". | The `geometry` slot becomes `available` for verified trails; the ORS auto-preview is **not requested** when a verified trail exists (§8.1). |
| 3D (`screens/NavigationPreviewScreen.tsx`) | Takes `plan: HikePlanResponse`; title "Izračunana povezava", ORS note, metrics via `routeFigures`. MapKit flyover with sampled route dots. | Generalise its input to a route view (geometry + figures + origin), keep the screen and its camera logic (§8.2). |
| Planner (`use-planning-session.ts`, `PlannerScreen.tsx`) | Two-point ORS planning; "Uredi pot" from Details copies the preset endpoints. `buildSelectedRoute` always produces `geometryOrigin: 'ors'`, `matchStatus: 'not_verified'` for catalogue routes. | Add a read-only **trail plan** mode; point edits leave it explicitly (§8.3). |
| Selected route (`shared/selected-route.ts`) | Already reserves `geometryOrigin: 'verified-gpx'`, `statsSource: 'gpx-geometry'`, `matchStatus: 'verified'` and validates them. | Mostly ready. Needs a duration-model field (§6.3). |
| Schedule (`shared/schedule.ts`) | Pure `computeSchedule`; null leg durations → `unavailable: no_timing_model`. Pace factors 1.25/1.0/0.85 multiply the provider's leg durations. | A verified trail supplies leg durations from the Walkie model (§7); the schedule function itself does not change. |
| Preparation/forecast API | Stateless snapshot (no geometry) + fingerprint; never calls ORS; origin-agnostic. `NO_TIMING_MODEL` notice exists. | Works for trails once the snapshot is valid; AI context states the origin and the timing model (§8.4). |
| POI discovery (`/api/hikes/pois`) | Accepts any geometry ≤ 3993 vertices / 100 km. | Trail geometry is capped at 3993 vertices so discovery works unchanged (§5.4). |
| Saved plans (`shared/saved-plan.ts`, `firestore.rules`) | `geometrySource: z.literal('openrouteservice')`; payload string `< 350000` chars. | Needs a second, discriminated variant for trail plans (§6.4). |
| Data review (`HOME_ROUTE_DATA_REVIEW.md`, F5 X1) | Storžič: published 3.59 km / 3 h 05 / 1015 m vs ORS 2.43 km / 1 h 07; Lovrenška: published 3 h 35 vs ORS 2 h 04. ORS foot-hiking uses ~5 km/h base speed and ignores climbing for time. | ORS time is unsuitable for mountain ETAs; F6 must not inherit it for trails, and must not fix it by scaling published times (§7). |
| Dependencies | No XML parser, no `react-native-svg`. | Parsing happens in a build script, not on the device (§5.1); the elevation profile uses plain Views (§9). |

## 3. Sources and licensing

### 3.1 Principles

- A trail is only bundled when **its geometry licence is recorded in the repository** (source URL, licence, author/
  maintainer, retrieval date, checksum), exactly like the photograph register in `assets/routes/README.md`.
- "Publicly downloadable" is not a licence. No scraping, no copying from apps or sites whose terms are unknown.
- The published itinerary (Hribi.net, club pages, tourism sites) remains a **text reference** used to verify the trail;
  its GPX is not copied unless its author grants permission in writing (§3.3, tier C).

### 3.2 Source tiers (proposed — **D1**)

| Tier | Source | Licence / obligations | Use in F6 |
|---|---|---|---|
| **A — OpenStreetMap** | Hiking route relations (`type=route`, `route=hiking`, PZS-maintained trails are commonly mapped with `operator`/`ref`/`osmc:symbol`) and the individual `highway=path/footway/track` ways that form an itinerary. Retrieved by Overpass at build time. | ODbL 1.0: attribution "© OpenStreetMap contributors"; a distributed derived database stays under ODbL. Already handled for `places-si.json`. | **Primary source.** Legally clear, covers most marked Slovenian trails, consistent with the existing OSM attribution. Mapping quality varies → must pass §4. |
| **B — Own field recording** | A track recorded by the project team while walking the marked trail (phone/GPS device). | Owned by the recorder; recorded in the register with an explicit licence (proposed CC BY 4.0) and the recorder's consent. Recording timestamps are stripped (§5.2). | Allowed where OSM is missing/insufficient (e.g. Piramida, close to Maribor). Field-walked = strongest evidence of matching the marked trail. |
| **C — Third party with written permission** | PZS trail cadastre / maPZS (PlanGIS), a Hribi.net author's GPX, a tourism board. | Only with a stored written permission naming the use (bundling in an app, modification, attribution text). | **Not used until permission exists.** The PZS cadastre is the authoritative register of marked trails, but its reuse terms were not found publicly (§3.4). An enquiry can be sent by the user; Walkie does not contact anyone automatically. |
| **Excluded** | Wikiloc, Strava, Komoot, AllTrails, Outdooractive, Google, Hribi.net downloads without author permission, scraping maPZS/Geopedia. | Proprietary/ToS-restricted or unknown. | Never. |

Elevation sources (separate from geometry, **D3**):

| Source | Licence | Note |
|---|---|---|
| GPX `<ele>` of a tier-B recording | as the track | GPS altitude is noisy; used only if it passes §5.3 checks. |
| ~~ORS elevation service (line endpoint)~~ | — | **Unavailable (rev. 2):** the old host returns `410 Deprecated`, the current host has no elevation path. |
| EU-DEM v1.1, 25 m (Copernicus), build time via OpenTopoData | Copernicus, free with attribution | Passes on gentle terrain (Lovrenška); flattens sharp summits by 30–70 m (§15.2). |
| Copernicus DEM GLO-90 (via Open-Meteo) | Copernicus free licence + Open-Meteo CC BY 4.0 (non-commercial free tier) | Cross-check only; 100 m artefact steps on Storžič. |
| GURS national lidar DMR, 1 m (Slovenian Surveying and Mapping Authority) | GURS general terms: CC BY 4.0 with source attribution; the lidar download's own terms are not yet confirmed. | Needed for steep routes (Storžič, Ojstrica). Offline tile processing (D13). |

### 3.3 Repository register

`data/trails/README.md` (new) lists every trail: route id, trail version, tier, source URL(s) (OSM relation/way ids
or recorder), licence + link, retrieval date, attribution text shown in the app, raw-file SHA-256, normalisation
changes, elevation source, verification record (§4.3) and reviewer/date. Raw inputs (`*.gpx` / Overpass JSON) are
committed under `data/trails/source/`; normalised outputs are generated (§5) and committed for review.

### 3.4 Spike S1 — resolved in rev. 2

All three questions were investigated on 2026-12-06; results are in §15. A route without a matching, complete line
stays **without a verified trail**; it is never approximated.

## 4. What "verified" means

"Verified" = **this geometry follows the itinerary of the published description this catalogue entry cites**, checked
by a recorded procedure. It never means safe, open, currently passable, suitable for the user, or officially endorsed.

### 4.1 Automated checks (build script, all must pass)

| # | Check | Threshold (proposed, **D4**) |
|---|---|---|
| V1 | Valid GPX/OSM input, WGS84 coordinates inside the Slovenia bounding box (+ 5 km border buffer) | hard fail |
| V2 | Continuous line: segments/members joined only where their ends are ≤ 15 m apart; GPX recordings: no gap > 50 m between consecutive points. Long straight OSM ways (vertex spacing > 50 m on one way) are **not** gaps. | hard fail (gaps are never bridged) |
| V3 | Start within 150 m of the sourced trailhead; end within 75 m of the sourced destination/summit **point**, or — for an **area destination** (lake group, plateau) — ending on/within 75 m of the sourced area outline (D11). A source relation that starts earlier may be **trimmed** at the projection of the sourced trailhead; extending a line is never allowed. | hard fail |
| V4 | Each listed key point of the itinerary (e.g. "Škarjev rob") within 75 m of the line; key-point coordinates are themselves sourced (OSM node id / published coordinate) | hard fail |
| V5 | Length within ±15 % of the published length (when published) | fail → manual explanation required |
| V6 | Ascent within ±20 % of the published ascent (when published) | fail → manual explanation required |
| V7 | GPX recordings: no teleport artefacts and no backtracking spikes (out-and-back of < 20 m) | removed in normalisation, logged |
| V9 | Elevation quality (rev. 2): sampled elevation at the start, end/summit and every OSM/published spot height on the line within **±15 m** of that spot height; no 25 m step > 50 m; ascent within ±20 % of the published ascent | fail → elevation `null` (trail may still be shown, D14) |
| V8 | ≤ 3993 vertices after simplification, ≤ 100 km | hard fail (keeps F4 discovery working) |

### 4.2 Manual review (recorded)

A reviewer compares the line with the published text and the OSM path network on a map (start/end, junctions,
the described ridge/hut), records the result, any V5/V6 explanation, and the date. Tier-B tracks additionally record
the walk date. A failed or unexplained check means **not verified → not bundled**.

### 4.3 Lifecycle

Every trail record has `version` (integer) and `verifiedAt`. Re-verification is due after 12 months (proposed) or
when the source changes; overdue trails remain shown with "Preverjeno {datum}" (honest age), not silently hidden.
A trail can be **withdrawn** (removed from the registry); saved plans that used it keep their stored copy (§6.4).

## 5. GPX parsing, normalisation, elevation and distance

### 5.1 Where parsing happens

Parsing runs **at build time in a Node script** (`scripts/build-trails.mjs`), like `build-places-dataset.mjs`. The app
and API load only validated, normalised JSON. Consequences: no XML parser on the device, no runtime parsing failures,
no user-supplied XML in F6. The parser and normaliser live in `packages/shared/src/trail/` as pure, tested functions so
a later user-import milestone can reuse them.

XML handling (**D5, approved**): `fast-xml-parser` (MIT, pure JS) as a **devDependency of the build script only**, with
entity processing disabled; it never enters the app or API bundle. Additionally:

- reject DOCTYPE/ENTITY declarations (XXE, entity expansion), external references, files > 5 MB, > 200 000 points;
- accept GPX 1.0/1.1 `trk/trkseg/trkpt` and `rte/rtept`; ignore `wpt` except as named key points;
- `lat`/`lon` attributes must be finite numbers within range; `ele` optional; `time` read only to be **discarded**.

### 5.2 Normalisation pipeline (deterministic, logged)

1. Collect segments in file order (OSM: order relation members, honour `forward/backward` roles, join ways end-to-end
   within 15 m, otherwise V2 fails). Multiple tracks/segments are **never connected by an invented line**.
2. Drop exact duplicates and zero-length steps; remove spikes (V7).
3. Strip timestamps, device names, heart-rate and other extensions (privacy and irrelevance).
4. Densify to ≤ 25 m vertex spacing for elevation sampling, then attach elevation (§5.3).
5. Simplify with Douglas–Peucker (2–3 m horizontal tolerance, vertices with elevation turning points preserved) to
   ≤ 3993 vertices.
6. Output GeoJSON order `[longitude, latitude, elevation]`, with direction = published itinerary direction.

### 5.3 Elevation and ascent

- Elevation per vertex from the approved source (D3); provenance stored (`elevationSource`).
- Profile smoothed (moving window ≈ 50–100 m along the line) before cumulative sums.
- Ascent/descent use **hysteresis**: a climb counts only after a ≥ 10 m reversal, so GPS/DEM noise does not inflate
  totals (raw vertex-by-vertex sums can overstate ascent by tens of percent).
- Stored: `ascentMeters`, `descentMeters`, `minElevation`, `maxElevation`, and a downsampled profile (≤ 200 points:
  along-distance, elevation) for the chart.
- Evidence (§15.2): raw per-sample sums overstate Lovrenška ascent by 8–43 % depending on the DEM; the 75 m smoothing +
  10 m threshold brought both DEMs within 2 % of the published 1 050 m.
- If elevation is unavailable or fails checks (missing for > 5 % of vertices, V9),
  elevation fields are `null`, the elevation profile is hidden, and the duration model reports `unavailable` (§7.4).
  Elevation is never filled with a constant or interpolated across large gaps.

### 5.4 Distance

Geodesic (haversine, existing `cumulativeMeters`) on the simplified 2D line; the 3D slope component is ignored
(< 1 % on hiking gradients, documented). Distance of the simplified line must be within 1 % of the densified line,
otherwise tolerance is reduced.

## 6. Domain and contracts (`packages/shared`)

### 6.1 `VerifiedTrail` registry

```ts
VerifiedTrail = {
  routeId: string,                       // catalogue id (HomeRoute.id); one trail per route in F6
  version: number,                       // increments on any geometry/elevation change
  geometry: {type: 'LineString', coordinates: [lon, lat, ele | null][]},   // 2..3993
  direction: 'as-published',             // e.g. "Lovrenc → Lovrenška jezera"
  keyPoints: {label, alongMeters, latitude, longitude, source}[],          // trailhead, summit, huts named in the itinerary
  stats: {distanceMeters, ascentMeters|null, descentMeters|null, minElevation|null, maxElevation|null},
  profile: [alongMeters, elevation][] | null,                               // ≤ 200 points
  provenance: {tier: 'osm' | 'field-recording' | 'permission',
               sources: {label, url}[], licence: {name, url}, attribution: string,
               elevationSource: 'gpx' | 'ors-elevation' | 'gurs-lidar' | null,
               retrievedAt, verifiedAt, reviewer, contentHash},
}
VERIFIED_TRAILS: Readonly<Record<routeId, VerifiedTrail>>     // separate from HomeRoute, like ROUTE_PROFILE_TAGS
```

Validated by a Zod schema in tests and at module load in development. `HomeRoute`, `ROUTE_PROFILE_TAGS` and the
gRPC/protobuf catalogue stay unchanged (gRPC "Poti s spleta" Details resolve the trail by id from the bundled
registry, the same way they resolve photos).

Distribution (**D2**): the normalised JSON is **bundled** (`packages/shared/data/trails/*.json`), so Details/3D work
without a request and offline, and the API can use the same data. Estimated size: ≤ ~120 KB per trail (3993 vertices
worst case), ~20–60 KB typical.

### 6.2 Route origins and vocabulary

| `geometryOrigin` | Meaning | UI name (indicative) |
|---|---|---|
| `verified-gpx` | Unchanged geometry of a `VerifiedTrail` (optionally with its exact reverse for the return) | **Preverjena trasa** |
| `ors` | ORS calculation through user/preset points | **Izračunana povezava** (unchanged) |

`matchStatus: 'verified'` only for `verified-gpx` with a `publishedRouteId` equal to the trail's `routeId` (already
enforced). Any edit of points produces an `ors` route with `matchStatus: 'not_verified'`.

### 6.3 `SelectedRouteSnapshot` change (additive)

Add `durationModel: {id: 'ors'} | {id: 'walkie-hiking', version: 1} | null`:

- `ors` routes: `{id: 'ors'}`;
- `verified-gpx`: `{id: 'walkie-hiking', version: 1}` with non-null leg durations from §7, or `null` with all leg
  durations `null` when the model is unavailable (→ existing `no_timing_model` path);
- refine: `verified-gpx` never carries `{id: 'ors'}`; `ors` never carries the Walkie model.

Rename for clarity in code only: `stats.providerDurationSeconds` keeps its name on the wire ("the route's own
baseline estimate"), documented as "ORS estimate or Walkie model estimate, per `durationModel`". Forecast/preparation
requests stay at `schemaVersion: 2` if the field is optional-with-default; otherwise bump to 3 (decided at
implementation; mobile and API deploy together). `routeFingerprint` input adds the model id/version, so a model
change outdates schedules, forecasts and advice (F5 R8).

Snapshot for a trail plan: waypoints = start, [summit/turn-around as via when "return the same way" is on], end;
legs split at those points along the line; legs sum to the distance (existing refine).

### 6.4 Saved plans

`SavedPlanSchema` becomes a discriminated union on `geometrySource`:

- `'openrouteservice'` — unchanged (all existing records parse unchanged);
- `'verified-trail'` — `trail: {routeId, version, contentHash}`, `direction: 'one-way' | 'return-same-way'`, a **stored
  copy** of the trail geometry/stats/profile used at save time, `durationModel`, `departureDateTime`, `pace`,
  `waypointTimeZones`, `waypointLabels`, summit break (as a `PlannedStop` on the via), `scheduleForecast`,
  `preparation`. No `request`/`results` ORS fields.

Reopening never re-routes and never swaps in a newer trail version silently. If the registry now has a newer version
or the trail was withdrawn, the plan shows "Trasa je bila posodobljena {datum}" with an explicit "Uporabi novo
različico" action (which outdates schedule/advice like any new route). Size: a stored trail ≤ ~120 KB, within the
`< 350000` payload rule; enforced by a schema bound and a test.

## 7. Duration and ETA model

### 7.1 Why a model is needed

- GPX timestamps describe **someone else's past walk** (breaks, fitness, conditions, GPS gaps). They are discarded and
  never used for an ETA.
- ORS foot-hiking time does not account for climbing (Storžič: 1 h 07 vs published 3 h 05).
- Published times are third-party text for a specific direction, unavailable for the return or partial legs, and
  must not be scaled (F5 R2).

### 7.2 Model `walkie-hiking v1` (**D6 → D12**) — corrected in rev. 2

Rev. 1 recommended "4 km/h · 400 m/h ↑ · 800 m/h ↓ combined as `max + min/2`". The F6a rate check (§15.3) showed that
combination **has no source**: it mixes swisstopo's rates with DIN 33466's combination rule. It is withdrawn. The two
sourced candidates are:

| Rule | Source wording | Formula (hours; d in km, up/down in m) |
|---|---|---|
| **DIN 33466** (signpost standard in DE/AT; stated by DAV Sektion München & Oberland and Bergwelten; norm text paywalled) | 4 km level = 1 h; 300 m up = 1 h; 500 m down = 1 h; halve the smaller of horizontal/vertical time and add it to the larger | `max(d/4, up/300 + down/500) + min(…)/2` |
| **swisstopo** (Swiss federal office of topography) | 15 min per km; +15 min per 100 m ascent; +15 min per 200 m medium-steep descent | `d/4 + up/400 + down/800` (additive) |

PZS signpost times come from the maPZS route tool; no public formula was found (asked in the PZS enquiry, §15.5).

Measured against the investigated trails (one-way, Standard pace, no breaks):

| Trail | Published | ORS today | swisstopo | DIN 33466 |
|---|---|---|---|---|
| Storžič čez Škarjev rob (3.54 km, ↑ 1 015 m) | 3 h 05 | 1 h 07 | 3 h 25 (+11 %) | 3 h 50 (+24 %) |
| Lovrenc → Lovrenška jezera (10.22 km, ↑ 1 052 / ↓ 22 m) | 3 h 35 | 2 h 04 | 5 h 13 (+46 %) | 4 h 50 (+35 %) |
| Ojstrica (0.73 km, ↑ ≈ 115–135 m) | ≈ 20 min | — | ≈ 30 min | ≈ 32 min |

Both sourced rules are slower than the Slovenian published times, much more so on the long, gentle Lovrenška ascent.
Neither fits all routes; per-route tuning remains forbidden. **Proposed (D12): DIN 33466** — the codified signpost
norm of the neighbouring Eastern Alps, internally consistent, and errs on the side of a later ETA (earlier start,
daylight reserve). Shown always next to the published time (D7). Alternatives: swisstopo; or no Walkie model
(`no_timing_model`, published time only) until PZS's method is known.

Algorithm (pure, in `packages/shared/src/trail/hiking-time.ts`):

1. Split the smoothed profile into alternating climb/descent sections at threshold turning points (§5.3).
2. Per section compute `t` with the chosen rule; sum per leg (legs split at waypoints along the line).
3. Return per-leg seconds, the total, `model: {id: 'walkie-hiking', version: 1, rule}` and `validated: false`.
4. Pace presets (F5 D3: ×1.25 / ×1.0 / ×0.85) apply on top, unchanged.
5. Rules are global, versioned constants — **never tuned per trail** to match a published time. Primary-source
   citations go in code comments.

### 7.3 Comparison with published times (rev. 2: disclosure, not a pass/fail band)

Rev. 1's ±25 % band cannot be met by any sourced rule (§15.3) and would push towards tuning. Replacement (D12): for
each trail with a published time, the verification record stores model vs published (Standard pace, same direction)
and the difference. When the model is more than 25 % **longer**, Details shows a quiet note
*"Walkijeva ocena je daljša od objavljene — objavljeni časi so pogosto ocene izkušenih pohodnikov."*; when it is more
than 25 % **shorter**, the trail is held for manual review (a shorter estimate than a hiking author's is a possible
data error). A model change requires a spec revision and new version (fingerprints change, advice outdates).

### 7.4 Presentation and honesty

- Label stays **"Predviden čas hoje"** (F5 R3). The baseline in "Podrobnosti" is **"Ocena Walkie (razdalja in vzpon)"**
  instead of "Ocena poti (ORS)". Published value: **"Po viru: {čas}"**, shown next to it for the published direction.
- Fixed note: *"Ocena iz dolžine, vzpona in spusta preverjene trase; brez odmorov. Ne upošteva razmer, tehničnih
  odsekov ali tvoje kondicije."*
- Existing `ESTIMATE_APPROXIMATE` warning stays; ETAs keep the "≈" prefix.
- Return the same way: the reversed line is timed by the same model (descent rates), so "tja in nazaj" has a real
  completion time; the summit/turn-around is a via point that can take a break (F4 break steps).
- Model unavailable (no elevation): schedule `unavailable: no_timing_model` with stops listed (existing path); Details
  shows only "Po viru" time.
- Over 24 h → existing `exceeds_one_day`.

## 8. Integration

### 8.1 Route Details

- Map card: renders the verified trail immediately from the bundle; **no `useRoutePreview` request** for that route
  (existing ORS preview remains for routes without a trail). Card stats: distance · ≈ time (Walkie) · ↑ ascent.
- Badge "Preverjena trasa" (shield-check icon, forest/leaf palette) with "Preverjeno {datum} · vir: {OSM | lastni
  posnetek}". Tapping opens a short explanation sheet: what verified means and does not mean (§4).
- Note under "Raziskuj teren" changes to: *"Zemljevid in 3D prikazujeta preverjeno traso objavljenega opisa."*
- New compact **elevation profile** (distance × elevation, min/max labels, key points such as hut/summit).
- Metric strip (**D7, approved**): measured trail figures ("Na trasi": distance, ascent, highest point) shown
  **alongside** the published figures ("Po viru · {vir}": time, distance, ascent) in one calm two-row block; each value
  carries its label for VoiceOver. A missing measured value (e.g. elevation pending, D14) shows "—" with "višina še ni
  preverjena", never a substituted published number. The Walkie time arrives in F6b.
- Primary CTA "Načrtuj ta pohod" (trail plan, §8.3); secondary "Spremeni potek" (creates a calculated variant after a
  confirmation).
- Sources footer: trail licence/attribution ("Trasa: © OpenStreetMap contributors, ODbL" or the recorder's licence),
  elevation source, links — like photo credits.
- Routes without a verified trail: unchanged behaviour and wording.

### 8.2 Maps and 3D

- `NavigationPreviewScreen` input becomes `{geometry, figures, origin, viaPoints, keyPoints}`; the ORS path maps its
  plan into it, the trail path maps the bundle. Camera logic, flyover dots and 2D/3D toggle are unchanged.
- Sheet title "Preverjena trasa" vs "Izračunana povezava"; note text per origin. Trail elevation is not drawn as
  height (MapKit drapes on its own terrain); the profile is in Details/Planner.
- Origin is also distinguishable without colour: badge text + icon; route line colour stays `colors.route` for both
  (one line on the map at a time), avoiding a colour-only distinction.
- Map attribution for OSM-derived geometry is shown in Details/3D sheet (map tiles keep provider attribution).

### 8.3 Planner (trail plan mode)

- Opening "Načrtuj ta pohod" starts a **trail plan** in the planning session: geometry fixed, no map point editing,
  controls for date, departure time, pace (profile seed per F5P), "Povratek po isti poti" toggle and an optional
  break at the turn-around. No ORS request, ever.
- Draft replacement follows the existing `plannerHandoff` confirm/resume rules.
- "Spremeni potek" (or attempting to move a point): confirmation — *"Spremembe poteka ustvarijo izračunano povezavo
  (ORS). Ta ne bo več preverjena trasa."* → opens Create with the trail's start/end (+ turn-around) as points; result is
  `ors`, `not_verified`; the trail plan is kept until the user saves the variant.
- Save stores the `verified-trail` saved-plan variant (§6.4); "Moje poti" shows the badge.
- F4 POI discovery runs on the trail geometry (unchanged endpoint). Adding a POI as a stop **on the trail** without
  rerouting (projected onto the line as an extra leg split) is proposed for a later step (**D8**); in F6 adding an
  off-trail stop offers only the calculated-variant path.

### 8.4 Preparation, forecast, AI

- `buildSelectedRoute` gains a trail builder producing `verified-gpx`, `gpx-geometry` stats, Walkie leg durations,
  `matchStatus: 'verified'`. Schedule, hourly forecast at ETAs, sunrise/sunset warnings and freshness work unchanged.
- AI context adds `origin: 'verified trail'`, the model id and "times approximate"; the existing guarantee that AI
  never calculates or changes the route stays. `NO_TIMING_MODEL` is used only when the model is unavailable.
- API: forecast/preparation validate the extended snapshot; still no ORS call. No new endpoint (D2 bundled).

### 8.5 Home and catalogue

Cards of routes with a verified trail show a small "Preverjena trasa" marker; F5P ranking unchanged (a future
`length` reason could use the trail estimate — out of scope). gRPC wire unchanged.

## 9. Design brief

Preserve the F5P onboarding/Profile quality: generous spacing, `radii.card` surfaces on `colors.canvas`, forest/leaf
accents, overline kickers, one clear primary action per section, calm plain-language copy, no technical terms
(no "GPX", "ODbL", "hysteresis" in primary UI — they live in the sources footer). Fixed by this spec: the honesty rules
(§4, §7.4), the origin vocabulary (§6.2), accessibility (VoiceOver labels for badge/profile, 48 pt targets, large text
wrapping, non-colour origin cue). Designer freedom: badge styling, the elevation-profile look (plain Views/bars, no new
chart dependency), explanation sheet, trail-plan control layout. Not redesigned: Home layout, Create, Saved plans,
Profile, onboarding, Preparation structure.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| GPX with several tracks/segments with a gap | Not joined; trail fails V2 → not bundled. |
| Malformed XML, DOCTYPE/entities, > 5 MB, out-of-range coordinates, NaN | Build fails with a named error; nothing is bundled. |
| GPX with timestamps / heart-rate | Stripped; never used. |
| No elevation / implausible elevation | Elevation fields `null`, profile hidden, schedule `no_timing_model`, Details shows "Po viru" time only. |
| Trail direction opposite to the published itinerary | Normalised to the published direction; reverse used only for the return. |
| Loop trail (start ≈ end) | Supported as `verified-gpx` (trail plans do not use `HikePlanRequest`'s start≠end rule); the calculated-variant path for a loop needs an intermediate point. |
| Out-and-back / return the same way | Reverse appended; via at turn-around; time by model; fingerprint differs from one-way. |
| Route has no OSM/recorded trail (e.g. Ojstrica without coordinates) | No trail; existing behaviour; no approximation. |
| Trail exceeds 3993 vertices | Simplification tolerance tightened until ≤ 3993; else hard fail. |
| Trail version updated / withdrawn after a plan was saved | Saved copy stays; update notice + explicit action (§6.4). |
| User edits points on a trail plan | Confirmation → ORS variant, `not_verified`, badge gone. |
| Account switch mid trail plan | Existing per-UID remount discards the session. |
| Offline | Details/3D/trail plan work (bundled); forecast/advice show existing offline errors. |
| Device time zone ≠ hike zone; cross-zone | Existing F5 per-waypoint zone handling. |
| Model > 24 h | `exceeds_one_day`. |
| Model vs published outside ±25 % | Documented in record; both shown; no tuning. |
| Overdue re-verification | Still shown with the honest verification date. |
| gRPC "Poti s spleta" Details for a route with a trail | Same bundled trail by id; server catalogue unchanged. |

## 11. Acceptance criteria

**Sources & verification**
- AC1 Every bundled trail has a complete register entry (tier, licence, attribution, checksum, elevation source,
  verification record, reviewer, date); a test fails if any field is missing.
- AC2 Build rejects inputs violating V1–V4/V8; V5/V6 failures require a recorded explanation.
- AC3 No excluded source appears in the register; OSM-derived trails show ODbL attribution in Details and 3D.

**Parsing & geometry**
- AC4 Parser fixtures: GPX 1.0/1.1, trk/rte, multi-segment, gaps, duplicates, spikes, missing ele, timestamps,
  DOCTYPE/entities, oversized, invalid coordinates — each with the specified outcome.
- AC5 Output is `[lon, lat, ele]`, ≤ 3993 vertices, distance within 1 % of the densified line; ascent with hysteresis
  matches hand-computed fixtures.

**Duration**
- AC6 `walkie-hiking v1` matches hand-computed section fixtures (flat, climb, descent, mixed, return); deterministic.
- AC7 Timestamps never influence any duration (fixture with timestamps = same result as without).
- AC8 (rev. 2) Each verified trail's record stores model vs published time and difference; the > 25 % longer note
  and > 25 % shorter hold (§7.3) behave as specified; no per-trail constant exists. (Rev. 1 required ±25 %; superseded
  because no sourced rule meets it — §15.3.)
- AC9 Pace presets and breaks apply exactly as F5; missing elevation → `no_timing_model` with stops listed.

**Integration**
- AC10 Details of a route with a trail makes **zero** `/api/hikes/plan` requests and shows trail geometry, stats,
  profile, badge, sources; routes without a trail behave exactly as today (regression tests).
- AC11 Details map, 3D, trail plan, schedule and preparation show identical distance/ascent/time for the same
  fingerprint (single `routeFigures` path).
- AC12 Trail plan: date/departure/pace/return/turn-around break work with no ORS call; ETAs and hourly forecast
  available; save/reopen restores the exact stored trail copy without rerouting.
- AC13 Editing points requires confirmation and produces `ors` / `not_verified`; the badge never appears on an ORS route.
- AC14 Saved `openrouteservice` plans from F2–F5P parse and behave unchanged; Firestore rules unchanged or rules tests
  extended if the payload bound changes.
- AC15 Updated/withdrawn trail versions never silently change a saved plan.
- AC16 F4 discovery on a trail geometry works (mocked Overpass) and respects existing coverage states.

**UX & quality gates**
- AC17 VoiceOver announces origin ("Preverjena trasa") and the profile summary; layout holds at large text and 320 pt.
- AC18 `npm run verify` and `npm run test:rules` pass; Expo compatibility unchanged; no new runtime/native dependency
  (so no new EAS build expected); any dev dependency approved (D5).
- AC19 iPhone review on the EAS development build: Details, profile, 3D, trail plan with return, save/reopen, calculated
  variant, offline Details.

## 12. Tests and implementation outline (after approval)

Automated (no live providers; Overpass/ORS elevation mocked or fixtures):
- shared: trail schema, GPX parser/normaliser fixtures, hysteresis ascent, simplification bounds, hiking-time model
  table tests, trail `SelectedRoute` builder and refinements, saved-plan union (old records parse), fingerprints.
- scripts: `build-trails` end-to-end on committed fixtures; register completeness test.
- API: forecast/preparation accept trail snapshots, reject inconsistent origin/model combinations, no routing call.
- mobile: Details with/without trail (no preview request), badge/explanation, profile, 3D input mapping, trail plan
  state machine, calculated-variant confirmation, save/reopen, version-update notice, account switch.

Suggested slices (each its own checkpoint, **D9**):
1. **F6a** — spike S1 (**done**, §15), then registry + parser + build script + the ready trails (§15.1), Details + 3D
   read-only display (§15.6).
2. **F6b** — duration model, trail plan mode, return the same way, schedule/forecast/preparation, saved plans.
3. **F6c** (optional, D8) — on-trail POI stops without rerouting.

Docs to update at implementation: `ARCHITECTURE.md`, `API_CONTRACT.md` (snapshot field), `NEXT_STEPS.md`,
`DEVELOPMENT_PLAN.md`, `data/trails/README.md`, `docs/testing/F6_VERIFICATION.md`.

## 13. Decisions

### 13.1 Approved (user, 2026-12-06), with adjustments

- **D1** OSM (tier A) + own recordings (tier B); tier C only with written permission. PZS permission is investigated
  in parallel (draft enquiry in the evidence record) and **does not block** F6.
- **D2** Bundle normalised trails (`packages/shared`), no new endpoint.
- **D3** Elevation is validated (V9) before use. *Rev. 2:* the ORS elevation endpoint no longer exists; see D13.
- **D4** V1–V9 with manual review; 12-month re-verification. *Rev. 2:* V2 wording fixed, V3 extended (D11), V9 added.
- **D5** `fast-xml-parser` as a development-only dependency of the build script.
- **D6** The hiking-time formula only after verifying its rates. *Rev. 2:* the rev. 1 hybrid is unsourced → D12.
- **D7** Measured trail figures shown **alongside** clearly labelled published figures ("Na trasi" / "Po viru").
- **D8** Fixed-trail stops deferred (F6c). **D9** The four catalogue routes first.
- **D10** Return the same way only where appropriate for the actual trail (§15.4).

### 13.2 Decisions added in rev. 2

**Rev. 3 (user, 2026-12-06):** D11, D13, D14, D15, D16 approved as recommended. D12 not approved — validate first (§16.3).

- **D11 — Trimming and area destinations (V3).** Allow trimming a source relation at the projection of the sourced
  trailhead (never extending it), and accept an area destination (lake group) when the line ends on/within 75 m of
  its sourced outline. *Recommended: yes.* Needed for Lovrenška (relation starts 504 m earlier in Gornji trg; the
  Hribi.net destination point lies 235 m inside the lakes area while the trail ends on the boardwalk at its edge).
- **D12 — Hiking-time rule.** DIN 33466 (*recommended*), swisstopo additive, or no Walkie model until PZS's method is
  known; and replace the ±25 % band by the disclosure rule of §7.3. Affects F6b only, but fixes the data recorded in F6a.
- **D13 — Elevation source.** EU-DEM 25 m for gentle terrain plus GURS 1 m lidar for steep trails (*recommended*), or
  lidar for all trails (one source, more processing), or EU-DEM only (Storžič/Ojstrica stay without elevation).
  Lidar needs the licence of the download confirmed (GURS terms say CC BY 4.0) and possibly a free registration by
  the user; no data has been downloaded.
- **D14 — Geometry before elevation.** May a trail whose geometry passes but whose elevation does not yet pass V9 be
  shown in F6a (line, measured distance, published ascent only, no profile, no Walkie time)? *Recommended: yes* —
  lets Storžič ship in F6a; F6b timing stays unavailable for it until D13 is done.
- **D15 — Ojstrica start.** The PD Bled relation reaches the summit, but its first ~280 m (road → forest road) differ
  from Turizem Bled's description (footpath from the south of Velika Zaka joining a wider path). Options: a short
  field/photo check of which footpath is waymarked, then compose that footpath + the relation (*recommended*); or
  verify the PD Bled relation as-is and cite PD Bled as the itinerary. Blocked until decided.
- **D16 — Piramida.** No specific published itinerary exists. Options: choose one marked approach editorially and
  record it ourselves (tier B) with a dated walk (*recommended if someone can walk it*), or leave Piramida without a
  verified trail in F6.

## 14. Out of scope

User GPX import/export, GPS navigation and progress (F7), offline map tiles (F8), trail-condition data, closures,
difficulty re-grading, new catalogue regions (unless D9), changes to Home layout/Profile/onboarding, gRPC wire changes,
server-side trail storage, background location.

## 15. F6a investigation findings (2026-12-06)

Full evidence, numbers and pinned OSM versions: [F6A_SOURCE_INVESTIGATION.md](../testing/F6A_SOURCE_INVESTIGATION.md).

### 15.1 Readiness per catalogue route

| Route | Geometry source | Matches the **published** itinerary? | Elevation (V9) | Status |
|---|---|---|---|---|
| **Storžič čez Škarjev rob** | OSM rel. 16114976 v2, *PD Tržič* (maintaining club) | Yes: continuous, 3 539 m (−1.4 %), starts at Dom pod Storžičem (79 m from source trailhead), summit 1 m; Planina Jesenje 24 m, Škarjev rob ridge 6 m; leaves the Žrelo route after 400 m and stays 665 m from Vrh Žrela | **Fail**: summit 66–77 m too low on 25/90 m DEMs | **Geometry ready**; elevation needs lidar (D13); shippable in F6a only with D14 |
| **Lovrenc → Lovrenška jezera** | OSM rel. 1675080 v13 | Yes after trimming (D11): passes church (47 m) and Hribi.net trailhead (15 m); 10 215 m trimmed (−2.0 %); Vrelenk 6 m, Planinka 28 m, Rogla junction 276 m before the end (text: "~5 min"); ends on the boardwalk at the lakes' edge | **Pass** (EU-DEM 25 m): ascent 1 052 m vs 1 050 m; endpoints within 10 m | **Ready for integration** once D11 is approved |
| **Ojstrica** | OSM rel. 17497615 v2, *PD Bled* | Partly: summit 4 m, continuous 731 m; first ~280 m differ from the Turizem Bled description | **Fail**: summit 29–68 m too low | **Blocked** (D15, D13) |
| **Piramida** | none usable (educational loop rel. 14508265: 8 fragments, different route) | No specific published itinerary to match | — | **Blocked** (D16) |

So F6a can integrate **Lovrenška jezera** fully, and **Storžič** as geometry-only if D14 is approved.

### 15.2 Elevation

- The ORS elevation endpoint is retired (`410 Deprecated HeiGIT API URL`; no path on `api.heigit.org`). D3 as
  approved cannot be executed → D13.
- 25 m and 90 m global DEMs reproduce gentle Pohorje terrain well but flatten sharp summits (Storžič −66/−77 m,
  Ojstrica −29/−68 m). The GLO-90 profile also shows 100 m artefact steps. Steep routes need the 1 m national lidar.
- Raw sample-to-sample ascent overstates by up to 43 %; smoothing + threshold is required (§5.3).

### 15.3 Hiking-time rates

Verified wording: swisstopo (additive 15 min/km + 15 min/100 m up + 15 min/200 m down) and DIN 33466 (4 km/h,
300 m/h up, 500 m/h down, larger + half the smaller, per DAV). The rev. 1 hybrid is unsourced and withdrawn. Both
sourced rules exceed the published Slovenian times (Lovrenška +35 % / +46 %), so the ±25 % band is replaced (§7.3, D12).

### 15.4 Return the same way (D10)

Criteria: a linear (non-loop) trail; no one-way restriction tagged or published; no source discourages descending it;
the return is timed by the model's descent rates. Assessment (applies in F6b):
- **Lovrenška** — appropriate (easy marked path; hikers report returning the same way).
- **Storžič** — appropriate with a fixed caution (*"Spust čez izpostavljeno grapo z varovali je zahtevnejši od vzpona"*);
  the published itinerary includes protected, rockfall-exposed sections and snow risk.
- **Ojstrica** — appropriate (short dead-end summit) once D15 is resolved.
- **Piramida** — n/a until D16.

### 15.5 Licences and PZS

OSM: ODbL, bundled trail JSON stays ODbL with attribution. EU-DEM / Copernicus: free with attribution (Copernicus +
Open-Meteo/OpenTopoData credit in the sources footer). GURS lidar: CC BY 4.0 per GURS general terms, product terms to
confirm. PZS: no public reuse licence for the cadastre/maPZS found; a draft enquiry (permission + maPZS time method)
is in the evidence record for the user to send. Hribi.net and linked private GPX files are not used.

### 15.6 F6a implementation scope once D11–D16 are decided

Registry + Zod schema, `scripts/build-trails.mjs` (Overpass JSON / GPX via `fast-xml-parser` dev-only), register
`data/trails/README.md`, verification report output, bundled trails for the ready routes, Route Details trail map +
badge + elevation profile + "Na trasi / Po viru" figures + sources, 3D with trail input — no ORS preview request for
trail routes. No trail plan, schedule, saved-plan or preparation changes (F6b).

## 16. Implementation record (rev. 3, 2026-12-06)

### 16.1 Scope and naming

The user authorized this step as "F6b". Its content — verified trails in Route Details and 3D with measured figures,
no ETAs — is the read-only display slice this spec calls F6a (§12, §15.6). The spec's F6b (trail plan mode, ETAs,
schedule/forecast/preparation, saved trail plans) stays **not implemented**, because it depends on D12.

### 16.2 What exists

| Area | Implementation |
|---|---|
| Sources | `data/trails/<id>/{config,overpass,elevation}.json`, register `data/trails/README.md` |
| Pipeline | `packages/shared/src/trail/pipeline.ts` (chain, trim, densify, smoothing, threshold ascent, profile) and `build.ts` (V1–V6, V8, V9 checks, deterministic build, throws on any failed check); `scripts/build-trails.ts` (`trails:build`, `trails:check` in `npm run verify`, manual `--fetch-osm` / `--fetch-elevation`) |
| Contract | `VerifiedTrailSchema` (no duration field; pending elevation carries no elevation values), `VERIFIED_TRAILS`, `verifiedTrail(routeId)`; `HomeRoute`, gRPC and API contracts unchanged |
| Trails | **Lovrenška jezera**: 486 vertices, 10 214 m, trimmed 504 m (D11), EU-DEM 25 m elevation (ascent 1 053 m, 482–1 524 m), 200-point profile. **Storžič**: 211 vertices, 3 539 m, elevation pending (D14). Ojstrica/Piramida: none (D15/D16) |
| Route Details | Trail routes do not request the ORS auto-preview. "Na trasi · izmerjeno" figures beside "Po viru · {source}" figures (D7); "Preverjena trasa" badge; trail map card; plain-View elevation profile (verified elevation only); verification checklist and meaning in "Zemljevid in točke"; OSM relation, ODbL and elevation-licence links; attribution line; note that "Uredi pot" creates an ORS calculation, not the trail |
| 3D | `NavigationPreviewScreen` accepts a trail; from Details a trail route always shows its trail (distance, measured ascent or "Ni preverjen", "Čas po viru"); Planner/Create 3D unchanged |
| Unchanged | ORS planning ("Uredi pot" → Planner), Create, saved plans, favorites, preparation, ORS preview for Piramida, Home layout, onboarding/Profile |

Deviations: no `fast-xml-parser` was added — no GPX source exists yet (OSM JSON only); it will be added (dev-only, D5)
with the first tier-B recording. The Home "Preverjena trasa" card marker (§8.5) is not implemented. No return-trip
or descent suggestion exists anywhere (D10 + user instruction for Storžič).

### 16.3 D12 validation plan (before any trail ETA)

Compare DIN 33466 and swisstopo against a documented sample of ≥ 20 Slovenian itineraries with published time,
length and ascent (Hribi.net figures as facts, PZS signpost times if PZS answers), stratified by terrain (gentle/
alpine) and length; report median and spread of the error per rule; no per-route constants. The user approves the
rule and the disclosure thresholds (§7.3) before F6b uses it for ETAs, weather or preparation.

## References consulted (2026-12-06)

- OSM: [Slovenian hiking routes (wiki)](https://wiki.openstreetmap.org/wiki/Sl:Slovenian_Hiking_Routes),
  [Mapping trails in Slovenia](https://wiki.openstreetmap.org/wiki/Mapping_Trails_In_Slovenia), ODbL as in `apps/api/data/README.md`.
- PZS: [Planinski GIS project](https://www.pzs.si/javno/Spletne%20strani%20PZS/Izvedbeni%20projekt%20za%20Planinski%20GIS_koncni.pdf),
  [signpost guidelines 2025](https://dp.wp.pzs.si/wp-content/uploads/dp/dokumenti/202504-PZS-KPP-Navodila%20za%20pripravo%20usmerjevalnih%20tabel-POTRJENO.pdf)
  — no public reuse licence for cadastre data was found.
- GURS: [access to geodetic data](https://www.e-prostor.gov.si/en/access-to-geodetic-data/),
  [lidar release 2026-06-03](https://www.gov.si/novice/2026-06-03-lidarski-podatki-za-celotno-slovenijo-dostopni-v-pregledovalniku-3d-podatkov/).
- Walking-time rules: [Alpenverein München-Oberland on DIN 33466](https://www.alpenverein-muenchen-oberland.de/mitgliederservice/alpine-beratung-dav/bergwissen/tourenplanung-einstieg/woher-kommt-die-gehzeit-auf-den-wanderschildern),
  [Bergwelten](https://www.bergwelten.com/a/berg-know-how-wie-lange-geht-s-noch), [swisstopo time management](https://www.swisstopo.admin.ch/en/time-management).
  Rates verified in rev. 2 (§15.3); the DIN 33466 norm text itself is paywalled and was read via DAV.
- Elevation: [Open-Meteo Elevation API](https://open-meteo.com/en/docs/elevation-api) (Copernicus GLO-90),
  [OpenTopoData EU-DEM](https://www.opentopodata.org/datasets/eudem/).
- Itineraries: Hribi.net (Lovrenška, Storžič), [Turizem Bled – Ojstrica](https://www.bled.si/sl/kaj-videti-poceti/znamenitosti/4/ojstrica/),
  [Marprom – Piramida](https://www.marprom.si/vozni-redi/mestni-vlakec/).
