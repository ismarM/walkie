# F6C — Catalogue Expansion & Discovery

Status: **rev. 5 (2026-12-08). C0–C3 merged (#23, #24, #25, #26 = `8c89652`); C3 passed the user's iPhone testing. C4 (Home & Discover) merged (#27 = `47d8bda`, on the user's approval; individual iPhone cases not recorded). C5 (map exploration) merged (#28 = `5ecde0e`) after the user's iPhone review; C6 is not started. F6b is specified separately ([F6B spec](F6B_CATALOGUE_TRAIL_PLANNING.md)), not implemented.** (rev. 4 text follows.) **rev. 4 (2026-12-07). C0 research DONE and merged (#23). C1 (data pipeline) and its approved follow-ups verified on draft PR #24. C2 (static distribution) IMPLEMENTED on a draft PR, not merged. C3–C6 are not started.**
The decisions in §17 need the user's approval before C1. Rev. 2 adds the C0 findings (§19) and changes the catalogue
delivery recommendation: **versioned static files filtered on the device** replace the server-side query API (§7–§8).
Evidence: [F6C source study](../testing/F6C_SOURCE_STUDY.md).

**Changed by [UI4](UI4_VSE_POTI.md) (2026-12-25):** "Raziskuj" is now "Vse poti" and also holds the photo routes; the filters are a sheet with four groups;
the Home rails, area tiles and collections are gone; the walking time is shown. Sections 10, 24 and 25 describe the earlier version.

Baseline: `main` @ `3131b30` (F5R merged, PR #22, after the user's iPhone approval).
Sources: [roadmap §F6C](ROADMAP.md#f6c--catalogue-expansion), [project brief](../PROJECT_BRIEF.md),
[F6 spec](F6_VERIFIED_GPX.md) (sourcing, verification, pipeline), [F6a evidence](../testing/F6A_SOURCE_INVESTIGATION.md),
[F5P spec](F5P_ONBOARDING.md) (profile and ranking), [F5S](LOCATION_SEARCH.md) (OSM gazetteer precedent),
[API contract](../API_CONTRACT.md) (catalogue RPC M3B), [architecture](../ARCHITECTURE.md).

Rules carried over: no generative AI, no social features, no fabricated route, time, difficulty or photo, published
and measured figures stay apart, "verified" never means safe, no new database without approval, no background
location, no new dependency without explanation, gRPC catalogue wire form unchanged unless DC4 says otherwise.

## 1. Goal

Walkie today has 4 hand-written routes. F6C turns it into a real discovery product:

1. **Many routes.** A catalogue of hundreds of diverse Slovenian hikes, with room to grow to thousands. They come
   from OpenStreetMap hiking relations through a reproducible, checked pipeline, plus a small editorial layer.
2. **Honest data.** Every route records its source, licence, retrieval date, verification level and the checks it
   passed. Measured figures (from the line and the elevation model) are never mixed with published ones.
3. **Served from outside the app.** The app no longer bundles the catalogue. It downloads a versioned catalogue
   (static files, rev. 2) and searches it on the device. It keeps a small bundled seed and a device cache, so it works
   offline.
4. **Discovery that feels good.** A Home with personal recommendations, nearby hikes and regional discovery. Search
   with filters (difficulty, distance, duration, ascent, area). Map-based exploration. All of it in the F5P design
   language.
5. **One route everywhere.** A catalogue route opens in the existing Route Details, 2D/3D preview and planning, using
   its real line.

Non-goals: user-uploaded or user-created public routes, ratings, reviews, comments, friends (social, S1–S4); GPS
navigation (F7); offline maps (F8); trail-condition reports or closures; season or "open now" data; GPX import or
export; generated text or images; a production hosting decision for the API (§9.6).

## 2. What exists today (inspected at `1140abc`)

| Area | Today | Consequence for F6C |
|---|---|---|
| Catalogue data (`packages/shared/src/catalogue.ts`) | 4 editorial `HomeRoute`s with published duration, distance and ascent, a sourced difficulty, a Commons photo, and a `preset` (start/end for ORS). Tags for F5P are kept apart in `ROUTE_PROFILE_TAGS`. `filterHomeRoutes` searches name, region and itinerary. | Becomes the **editorial layer** of a larger catalogue. A new, more general record type is added (§6). `HomeRoute` stays for the seed and gRPC. |
| Verified trails (`packages/shared/src/trail/*`, `data/trails/*`, `scripts/build-trails.ts`) | F6 pipeline: chain OSM members, trim, densify, smooth, threshold ascent, profile, checks V1–V9, content hash. Output is bundled TS modules. 2 trails (Lovrenška full, Storžič without elevation). | **Reused as the core of the catalogue build** (§5). The chain and check code scales. Per-route configs do not, so batch curation replaces them for bulk routes. |
| Home (`screens/HomeScreen.tsx`) | Forest header with a search field and Favourites filter. A featured card, 2 suggestions, a regional section and a sources disclosure. Lists show all 4 routes. Search runs locally. | Redesigned with new sections (§10.1). The visual language is kept. |
| F5P ranking (`shared/recommendations.ts`) | Pure and explainable. Reorders by area, home region, length band (from published duration) and easy-for-beginners. Demotes hard routes for beginners. Never hides a route. | Generalised to catalogue summaries. Runs **on the server** so pagination stays correct (§11). The length band needs a duration, which depends on DC7. |
| Remote catalogue (gRPC-Web `CatalogueSpikeService`, `catalogue/CatalogueScreen.tsx`, "Poti s spleta") | List, search, details and stream over the same 4 records. Responses are capped at 64 KiB. This is assignment evidence (spec 008, M3B). | Cannot carry a large catalogue as designed (ListRoutes returns all records in one message). DC4 decides its future. |
| Route Details (`route-details.ts`, `RouteDetailsScreen.tsx`, `VerifiedTrail.tsx`) | Resolves a route from bundled `homeRoutes` and `VERIFIED_TRAILS`. Trail routes show the line, measured and published figures, a badge, a profile and sources. Other routes ask ORS for a preview. | Resolves from the catalogue client. Every OSM route **has a real line**, so the ORS auto-preview is only used for editorial routes without one. |
| Favourites (`use-favorites.ts`, `saved/use-cloud-favorites.ts`) | IDs are filtered against `homeRoutes` (an allowlist of known IDs). | The allowlist must become an ID format check plus a lookup that tolerates withdrawn routes (§9.3). |
| Saved plans / planning session | Reopening looks up `homeRoutes.find(r => r.id === saved.routeId) ?? null`. | Already tolerates a missing route. It moves to the catalogue cache (§9.3). |
| Onboarding (`OnboardingFlow.tsx`) | Preview of the top 3 ranked `homeRoutes`. | Uses the seed or the cached catalogue (§9.3). |
| Photos (`assets/routes/*.jpg`, `route-photos.ts`) | 4 bundled, licensed images. | Bundling does not scale. See DC10. |
| OSM precedent (`apps/api/data/places-si.json`) | Build-time Overpass extract, ODbL attribution, kept in the API. | Same pattern for the catalogue dataset (§7). |
| Hosting | The API runs on the developer machine behind a Cloudflare tunnel (`npm run device`). | A backend catalogue makes Home depend on that tunnel. The seed and cache cover this (§9.2). Production hosting is out of scope. |
| Mobile dependencies | `react-native-maps`, `expo-location`, `expo-file-system`, AsyncStorage are present. No `expo-image`, no map clustering library. | Map exploration, nearby and caching need **no new runtime dependency** (§12). |
| Repository | Private on GitHub. | Affects how ODbL share-alike is met (DC12). |

## 3. Concepts

### 3.1 Catalogue route

A **catalogue route** is a named, walkable line in Slovenia with a stable ID, a source, a licence, measured figures
and a verification level. It always has a line (geometry). The only exception is an editorial route that has no
sourced line yet (Ojstrica and Piramida today). Those keep today's behaviour.

Kinds:

| Kind | Origin | Example |
|---|---|---|
| `osm` | One OSM `route=hiking` relation that passed the pipeline (§5) | "Koča na Golici – Golica" |
| `editorial` | Hand-curated record with a cited published itinerary, optionally with an F6 verified trail | The current 4 routes |

### 3.2 Verification levels (DC1)

The F6 word "verified" keeps its strict meaning. A second, lower level is added for bulk routes.

| Level | Meaning | Required | UI (indicative) |
|---|---|---|---|
| `reviewed` | The line follows the **published itinerary** the record cites. Checked by the F6 procedure (V1–V9 plus manual review). | F6 §4 in full, with a named reviewer | **Preverjena trasa** (shield-check, leaf palette) |
| `checked` | The line is a **continuous, marked OSM hiking route** that passed all automated checks (§5.3). Its batch passed sampled human review (§5.4). It is not compared with a published description. | §5.3 + §5.4 | **Označena pot · OSM** (signpost icon, neutral palette) |
| `rejected` | Failed a hard check or review | — | Never shown; kept in the build report |

Rules:
- `checked` is never called "verified", "preverjena" or "official". The explanation sheet says what it means and what
  it does not.
- A route can move up from `checked` to `reviewed` when someone does the F6 review against a cited itinerary.
- Neither level means safe, open, currently passable or suitable for the user (same as F6 §4).

## 4. Route sourcing strategy

### 4.1 Source tiers (F6 D1, unchanged)

| Tier | Use in F6C |
|---|---|
| **A — OpenStreetMap** (ODbL 1.0) | **Primary.** Hiking route relations in Slovenia, their member ways and tags, plus nearby peaks and huts for key points. |
| **B — Own field recordings** | Only where an editorial route has no usable OSM line (Piramida, D16). Not used for bulk growth. |
| **C — Third party with written permission** (PZS cadastre, Hribi.net authors, tourism boards) | Not used until written permission exists. Hribi.net and tourism pages stay **text references** for `reviewed` routes only. Nothing is copied. |
| **Excluded** | Wikiloc, Strava, Komoot, AllTrails, Outdooractive, Google, maPZS/Geopedia scraping, Hribi.net GPX without permission. |

### 4.2 Which OSM relations become catalogue routes (DC2)

Candidates: every `type=route` + `route=hiking` relation (plus `route=foot` with a hiking `network`) **whose start lies
inside the OSM national boundary of Slovenia**, read from a pinned Geofabrik `slovenia-latest.osm.pbf` (rev. 2, §5.1).
C0 used Overpass for two areas. Its mirror and area-filtered queries failed with 502/504, and OSM guidance sends
country-sized extracts to regional dumps.

Inclusion:
- has `name`, or both `from` and `to`;
- is not a super-route (has way members, not only relation members);
- no `state=proposed`, no `disused:*`/`abandoned:*`, no `access=no` or `private` on member ways;
- the members chain into **one continuous line** under F6 V2 (ends ≤ 15 m apart, gaps never bridged). Rev. 2: if
  member order is broken but the ways form one simple path, they are re-ordered by their geometry. In C0, 64 of 152
  broken relations were such cases. Real gaps are still never bridged;
- length between **1 km and 35 km** (proposed). Long-distance trails (Slovenska planinska pot, E6/E7, Alpe Adria) are
  only included as their **stage relations** if those exist in OSM. They are never cut by us;
- starts in Slovenia, with ≥ 90 % of the line inside the real national boundary (border hikes allowed). C0 showed that
  the buffered Geofabrik outline lets in Italian CAI and Austrian routes;
- ≤ 15 % of the length on `highway=primary|secondary|trunk|motorway` (proposed). Beyond that, it is a road walk, not a
  hike;
- not a via ferrata (`highway=via_ferrata` > 0 m → excluded in F6C; the explanation and gear needs are out of scope).

- rev. 2, **a standalone hike** (quality over count): the start is reachable (a road, track end, car park, settlement,
  trailhead or hut within 75 m), and the end is a destination (a peak, hut, lake, saddle, viewpoint or settlement within
  75 m) or the start again (loop). Section relations between two anonymous junctions are kept in the build report and
  are not published (DC2).

Measured yield (C0, §19.1): the two pilot areas have 642 hiking relations in Slovenia. **344** pass the rules above
except the standalone-hike rule (Julijske Alpe 229, Pohorje–Kozjak 95, border 20). The standalone-hike rule will
reduce this further; C1 measures how much. **Quality and diversity take priority over count.** The pilot publishes
only routes that pass every check and the batch review, with diversity targets (§5.2).

### 4.3 Derived facts and their provenance

Every fact on a catalogue route is one of: **measured** (computed by the pipeline from the line and elevation),
**OSM tag** (copied from the relation or member ways, ODbL), **editorial** (written by the team, cited) or
**published** (a figure from a cited source, editorial routes only). The field type records which (§6).

| Fact | How | Provenance |
|---|---|---|
| Name, from, to, operator (e.g. PD Tržič), `ref`, `osmc:symbol` | Relation tags | OSM tag |
| Line, distance, loop/linear, start/end | F6 pipeline (chain, densify, simplify ≤ 3993 vertices) | Measured |
| Ascent, descent, min/max elevation, profile | F6 pipeline on **GURS DMV 5 m** (DC6, §19.2), V9 against OSM peak `ele` along the line (highest DMV value within 30 m) | Measured. `null` when V9 fails (F6 D14). |
| Highest named point, huts, peaks, saddles on the way (key points) | `natural=peak`, `tourism=alpine_hut|wilderness_hut`, `natural=saddle` within 75 m of the line (same gazetteer kinds as F5S) | OSM tag + measured position along the line |
| Difficulty | DC8: from `sac_scale` on member ways. C0: almost no Pohorje ways carry it (2 of 95 routes reach 60 % coverage). | OSM tag, labelled as such; otherwise `unknown` |
| Home region | Start point inside an OSM municipality boundary, mapped to its SURS statistical region (DC9) | Measured + public table |
| Hiking area | Highest point inside one of eight editorial area polygons (DC9) | Measured + editorial |
| Duration | DC7: the Walkie model (DIN 33466, optionally calibrated ×0.75, §19.3) once approved; none before that | Measured (model) or published (editorial only) |
| Description | DC11: a template filled with the facts above, plus the OSM `description` tag if present | Template / OSM tag / editorial |
| Photo | DC10 | Photo licence record |

Nothing on this list is generated by a language model. Templates are fixed Slovenian sentences with slots
(e.g. *"Označena pot {operatorja} od {from} do {to}. Na poti: {key points}."*).

### 4.4 Licensing

- **OSM / ODbL.** Every screen that shows catalogue data shows "© OpenStreetMap contributors" with a link, as
  `places-si.json` does. The catalogue dataset is a **derived database** under ODbL. When the app or API makes it
  available to the public, ODbL §4.6 requires us to offer that derived database (or a way to recreate it) under ODbL.
  The repository is private, so a separate offer is needed. C0 confirmed that a served route dataset is a derivative
  database, not a Produced Work, and that a country-wide extract is "substantial". See DC12.
- **Elevation.** GURS data is CC BY 4.0 (GURS General Terms 2020). Credit: *"Geodetska uprava RS, Digitalni model
  višin DMV 5 m (2007–2016), CC BY 4.0"*, shown in the sources footer and in the register.
- **Photos.** Per-image licence record (author, title, URL, licence, licence URL). Only CC0, PD, CC BY and CC BY-SA.
  "Shown cropped" is noted as today.
- **Templates and area polygons** are our own work, CC BY 4.0 (proposed).
- Each catalogue release has a register (`data/catalogue/README.md`) listing the OSM snapshot timestamp, the DEM, the
  photo register, the check thresholds and the review record.

## 5. Pipeline, data quality and verification

### 5.1 Build (no runtime OSM calls)

`scripts/build-catalogue.ts` (new, `tsx`, manual network steps like `build-trails.ts`):

1. `--fetch-osm`: download a dated Geofabrik `slovenia-latest.osm.pbf` (about 301 MB) and record its date and
   SHA-256. Extract the hiking relations, their member ways and nodes, peaks, huts and the national boundary into
   compact per-batch source files (DC17 decides the PBF reader). Overpass is used only for spot checks.
2. `--fetch-elevation`: sample GURS DMV 5 m (bilinear) on the 25 m densified lines. The grids are downloaded once
   (about 3.6 GB) and kept **outside** the repository. Only the sampled elevations are committed.
3. `build` (offline, deterministic): candidates (§4.2) → chain → checks (§5.3) → dedup (§5.5) → measure → tag →
   key points → status → content hash → output dataset (§7) and a **build report** (every rejected relation with its
   failed check).
4. `--check` (in `npm run verify`): the committed dataset is exactly the build of the committed sources, and every
   record parses with the shared schema.

The F6 functions in `packages/shared/src/trail/pipeline.ts` and `build.ts` are reused. Per-route `config.json` stays
only for `reviewed` routes. Bulk routes use one batch config (thresholds, exclusions, manual overrides by relation
ID).

### 5.2 Batches

Routes are built and reviewed in **batches** (proposed: one per hiking area). A batch has an ID, the OSM snapshot,
the sample, the reviewer and the result. A batch is published only as a whole.

**Diversity targets (rev. 2).** For each published area, the build report shows the spread by length (1–5, 5–10,
> 10 km), measured ascent, difficulty, destination type (peak, hut, lake or valley, loop) and operator. These are
review targets, not quotas that admit weaker routes. Examples: the pilot should include short family walks as well as
full-day summits, and Pohorje should not be only forest-track sections. Gaps are noted, not filled with routes that
fail a check.

### 5.3 Automated checks (all must pass for `checked`)

| # | Check | Threshold (proposed) |
|---|---|---|
| C1 | Valid relation, tags per §4.2, WGS84 inside Slovenia + 5 km | hard |
| C2 | Continuous chain (F6 V2): ends ≤ 15 m, no bridging, member roles honoured | hard |
| C3 | Length 1–35 km. Simplified line within 1 % of the densified line. ≤ 3993 vertices (F6 V8, keeps F4 POI discovery working). | hard |
| C4 | Standalone hike (§4.2): the start is reachable by road or track, and the end is a destination or the start again (loop). C0: the F5S gazetteer alone is too sparse for this (72 of 344 have both ends at a named place), so the check uses the road/track network plus OSM POIs. | hard |
| C5 | No self-overlap > 20 % of the length, except a declared out-and-back (`roundtrip=no` with an identical return) | hard |
| C6 | Road share ≤ 15 % (§4.2) | hard |
| C7 | `sac_scale` coverage ≥ 60 % of the length, else difficulty is `unknown` (never guessed) | soft → difficulty `unknown` |
| C8 | Elevation V9 on DMV 5 m: each OSM spot height on the line within ±15 m of the highest DMV value within 30 m; the step-artefact rule re-tuned for cliffs | soft → elevation `null`, ascent filter excludes it, card shows "vzpon ni izmerjen" |
| C11 | Display name: `name` unless it is a code (e.g. "JK12b", "019 ~ …"); then `from – to`. The code is kept as `ref`. | hard if no usable name |
| C9 | Relation edited in the last 15 years (proposed) or confirmed by review. C0: 321 of 344 candidates were edited in 2024–2026. | soft → flagged for review |
| C10 | Name is not a placeholder (`Pot`, a number only) | hard unless `from`/`to` exist |

### 5.4 Sampled human review (DC1)

- Per batch, a random sample of **10 %, at least 5 routes**, chosen by a seeded draw recorded in the batch record.
- The reviewer opens each sampled line on a map with the OSM path network and the waymark symbol. They confirm: it
  follows marked paths; the start and end make sense as a hike; the name matches; nothing is plainly wrong
  (e.g. it crosses a lake or uses a motorway).
- **Batch rule:** if any sampled route fails for a reason that the automated checks could have caught, the checks are
  fixed and the batch is rebuilt. If more than one sampled route fails for any reason, the whole batch is rejected
  and fully reviewed.
- The reviewer is a named person. An AI-assisted desk review may prepare the review sheet, but a human signs it.
  This is part of DC1.

### 5.5 Deduplication and overlap

- Two relations whose lines overlap ≥ 80 % in both directions: the one with an `operator`, a `ref` or a newer
  version is kept. The other is recorded as a duplicate.
- An editorial route and an OSM relation for the same itinerary: the editorial record wins and links the relation.
  Lovrenška and Storžič already do this.
- Overlap below the threshold is allowed. Many routes share an approach.

### 5.6 Lifecycle and IDs

- **ID:** editorial routes keep their IDs (`lovrenska-jezera`, …). OSM routes get `osm-r{relationId}` (stable,
  `[a-z0-9-]{1,64}`, matches the existing gRPC and favourites rule). A slug is used for display only.
- **Version:** a route record has `version` and `contentHash`. Any change to its geometry or figures increments the
  version.
- **Dataset version:** `catalogueVersion` (`YYYY-MM-DD.n`) per release. The API serves exactly one at a time.
- **Withdrawal:** a route that disappears or fails in a later release is withdrawn. Favourites and saved plans that
  point to it keep working (§9.3).
- **Re-verification:** a full rebuild every 12 months (proposed), or sooner when a batch is reported wrong. A route's
  "checked on" date is shown honestly and is never refreshed without a rebuild.

## 6. Data model (`packages/shared`)

Zod schemas, validated in the build, the API, the mobile cache and tests. Names are indicative.

```ts
Provenanced<T> = {value: T, source: 'measured' | 'osm-tag' | 'editorial' | 'published', ref?: string}

CatalogueRouteSummary = {                         // list item, ≤ ~1 KB
  id, version, kind: 'osm' | 'editorial', status: 'reviewed' | 'checked',
  name, from: string | null, to: string | null, operator: string | null,
  start: {lat, lon}, end: {lat, lon}, loop: boolean,
  homeRegion: HomeRegion | null, area: HikingArea | null,
  distanceMeters: number | null,                 // measured; null only for editorial routes without a line
  ascentMeters: number | null, maxElevationMeters: number | null,   // measured, null when C8 fails
  difficulty: {level: 'easy'|'demanding'|'very-demanding'|'unknown', basis: 'sac-scale' | 'published'} ,
  duration: {seconds, upperSeconds?, basis: 'published' | 'walkie-model'} | null,   // DC7
  published: {durationSeconds?, distanceMeters?, ascentMeters?, sourceName, sourceUrl} | null,   // editorial only
  overview: string,                               // encoded polyline, ≤ 48 points, for thumbnails and map preview
  keyPointNames: string[],                        // ≤ 6, for search and cards
  photo: PhotoCredit & {url} | null,              // DC10
  checkedAt: 'YYYY-MM-DD',
}

CatalogueRouteDetail = CatalogueRouteSummary & {
  description: {text, basis: 'template' | 'osm-tag' | 'editorial'},
  geometry: LineString [lon, lat, ele|null][],    // ≤ 3993 vertices, GeoJSON order
  profile: [alongMeters, elevation][] | null,     // ≤ 200 points
  keyPoints: {label, kind, alongMeters, lat, lon, osmId}[],
  provenance: {osm?: {relationId, version, timestamp, url}, osmBase, licence, attribution,
               elevation: {dataset, licence, attribution} | null, itinerary?: {name, url}},
  checks: {id, label, passed, detail}[],
  batch: {id, reviewedAt, reviewer} ,
  contentHash,
}
```

Notes:
- Editorial routes map to these types with an adapter. `HomeRoute`, `ROUTE_PROFILE_TAGS`, `VerifiedTrail` and the
  protobuf stay unchanged. Lovrenška and Storžič become `reviewed`, with their F6 trail as the line. Ojstrica and
  Piramida stay editorial with `distanceMeters` from the published source and no line.
- A summary carries **no** full geometry. Details loads it on demand.
- The detail record is also the unit for later features (§20): planning (F6b), GPS navigation (F7) and offline route
  packs (F8). It carries a `[lon, lat, ele]` line, a profile, key points with distance along the line, the version and
  a content hash. Saved plans store a copy of it, never just a reference.
- F5P `RecommendationReason` gains no new kinds in F6C, except optionally `nearby` (DC13).

## 7. Storage and delivery (DC3, rev. 2)

**Proposed: no database, and no query server for the catalogue.** C0 measured that the catalogue is small (§19.4).
The 344 pilot candidates take 2.4 MB of detail JSON (0.5 MB gzip), median 6 KB per route. All of Slovenia is
estimated at about 10–15 MB of details, with a summaries index under 1 MB. So the catalogue is published as
**versioned static files**:

```
catalogue/v1/
  manifest.json                     current catalogueVersion, file hashes, osmBase, attribution, licence links
  <catalogueVersion>/index.json     all summaries (canonical order), the on-device search index
  <catalogueVersion>/routes/<id>.json   details: line, profile, key points, provenance, checks
  <catalogueVersion>/catalogue.geojson  the ODbL derived database in one file (DC12)
```

- **Repository:**
  - `data/catalogue/` holds the batch configs and review records, plus compact per-batch OSM source files (gzip)
    pinned to a Geofabrik PBF date and SHA-256.
  - The PBF itself (301 MB) and the DMV grids (3.6 GB) are **not committed**.
  - The generated `catalogue/v1/<version>/` output is committed, so it can be reviewed and `--check` can verify it.
    Budget: ≤ 25 MB per release, compressed sources included.
- **Serving during development:** the existing Express API serves the same files statically at
  `/catalogue/v1/…`, so `npm run device` works unchanged.
- **Serving in production (later):** any static host or CDN (Firebase Hosting, Cloudflare R2/Pages, GCS). There is
  no compute and no cold start for the catalogue, and the API stays small. Hosting is chosen separately (DC18).
- **When to revisit:** a database or a query server is only needed if the index outgrows about 1–2 MB gzip
  (roughly 10 000+ routes), for full-geometry spatial queries, or for user-generated routes (social). All of these
  are out of scope. The mobile catalogue module hides the source behind a `CatalogueSource` interface, so that change
  stays local.

## 8. Catalogue interface (DC4, rev. 2)

### 8.1 Files instead of query endpoints

| File | Use | Caching |
|---|---|---|
| `manifest.json` | Checked on app start and on pull-to-refresh. A new `catalogueVersion` triggers a download of `index.json`. | `max-age=300`, ETag |
| `index.json` | All summaries. Search, filters, sort, ranking, nearby and map markers are computed **on the device** with shared pure functions. | Immutable per version |
| `routes/<id>.json` | Detail with the line. Fetched when Details opens; prefetched for favourites and saved plans. | Immutable per version; device cache keyed by `id@version` |
| `catalogue.geojson` | ODbL derived-database download (DC12) | Immutable per version |

Shared code (`packages/shared/src/catalogue/`): Zod schemas for every file, plus pure functions `searchCatalogue`,
`filterCatalogue`, `sortCatalogue`, `rankCatalogue`, `clusterMarkers` and `nearby`. The same functions run in the
build (for tests and report statistics) and on the device.

Filters and parameters keep the semantics of rev. 1:
- query text over name, from, to, operator, area, region and key-point names;
- area, region, difficulty (`unknown` only when asked for), distance, ascent, duration (after DC7), status, loop, bbox
  and near;
- an `excludedUnknown` count when ascent or duration filters hide routes with unknown values;
- sorts: recommended, relevance, distance, ascent, nearest, name, with ties broken by ID.

"Pagination" becomes list virtualisation over the filtered array. There is no cursor and no `CATALOGUE_CHANGED`
state, because a list always uses one index version.

**Privacy gains:**
- The profile answers used for ranking never leave the device. DC14 of rev. 1 becomes unnecessary.
- The nearby location never leaves the device (DC13).

### 8.2 Validation and failure handling

- The app validates `manifest.json`, `index.json` and every detail against the shared schemas.
- A file that fails validation or its hash is ignored, and the previous cached version stays. It is never partially
  applied.
- Network errors keep the cached version and show the stale state (§9.2). Timeouts: 10 s for the manifest and
  details, 30 s for the index.
- At build time, `--check` validates the whole output, and a size budget test fails on regressions (§12).

### 8.3 gRPC catalogue (DC4)

Proposed: **frozen.** `CatalogueSpikeService` keeps serving the 4 editorial records with an unchanged wire form and
tests. It remains the Naloga 3 assignment evidence. "Poti s spleta" stays reachable as today. Alternative: retire it
after grading is confirmed closed.

### 8.4 Later growth path

If the catalogue outgrows on-device filtering:
- split `index.json` per area (the manifest lists the shards);
- or add `/api/catalogue/v1/routes` query endpoints with the rev. 1 contract. That contract is kept in the git history
  of this document for that case.

Both keep the summary and detail schemas unchanged.

## 9. Mobile architecture

### 9.1 Modules

`apps/mobile/src/catalogue/` (existing folder) gains:
- `catalogue-source.ts`: fetches the manifest, index and details with `AbortController`, timeouts and typed errors.
  The base URL comes from configuration (dev: the API origin; production: the static host). No API logic in
  components.
- `catalogue-cache.ts`: the current index as a file in `expo-file-system` (one version kept, plus the previous one
  until the new one validates). Details as files (LRU, ≤ 10 MB, keyed by `id@version`). Favourite and saved-plan
  routes are pinned in the cache.
- `use-catalogue.ts`, `use-catalogue-route.ts`: loading, empty, error, stale and offline states. Search and filtering
  run in memory on the index (a few hundred to a few thousand items; memoised).
- `seed.ts`: the bundled seed (§9.2).

### 9.2 Seed, offline and stale (DC5)

- **Seed:** the 4 editorial routes and 2 F6 trails stay bundled, mapped to the new types. A fresh install with no API
  still shows a complete Home with them, plus a calm note: *"Več poti se naloži, ko bo povezava na voljo."*
- **Cache first:** Home renders from the cached index immediately, then checks the manifest. A failed refresh
  keeps the cached content and shows *"Prikazujem shranjene poti · posodobljeno {datum}"*. It never shows an empty
  screen when cache exists.
- **Detail offline:** a route whose detail was opened before works offline (line, figures, 3D needs network for
  tiles). Other routes show a "needs connection" state with retry.
- The cache is not per account. The catalogue is public data. Favourites and plans stay per account as today.

### 9.3 Identity, favourites, saved plans, onboarding

- **Favourites:** the known-ID allowlist (`homeRoutes.map(r => r.id)`) becomes a format check
  (`[a-z0-9-]{1,64}`, ≤ 500 IDs, unchanged storage size limits). The favourites view reads summaries from the cached
  index. Withdrawn routes show *"Ta pot ni več v katalogu"* with a remove action. Unknown IDs are kept, not silently
  dropped. Firestore rules do not change: `firestore.rules` checks ownership of `favorites`, not route IDs (checked at
  `1140abc`).
- **Saved plans:** they already store their own route data. Reopening resolves `routeId` through seed → cache →
  API. A missing route only removes the link to Details.
- **Onboarding:** the preview of 3 matches uses the ranked cached index, or the seed when no index is cached yet.

### 9.4 Route Details, 2D/3D, planning

- **Details** accepts any catalogue route. Layout and sections are the approved Details design. Per status:
  - `reviewed`: unchanged F6 presentation (badge "Preverjena trasa", "Na trasi" + "Po viru").
  - `checked`: badge "Označena pot · OSM". Figures under "Na trasi · izmerjeno" only (no published block). An
    explanation sheet tells what was checked and that the line was not compared with a written description. Key points
    with distances along the line. The elevation profile appears when elevation passed C8.
  - Editorial without a line: today's behaviour (ORS preview, published figures).
- **No ORS auto-preview for any route with a line** (generalises F6 AC10). This removes most ORS preview traffic.
- **3D:** `NavigationPreviewScreen` already accepts trail input. The catalogue detail maps to it.
- **Planning:** "Načrtuj ta pohod" keeps today's path. It opens the Planner with the line's start and end and makes
  the existing, clearly labelled ORS calculation ("Izračunana povezava"), until F6b adds trail plans. Loops: see DC15.
- **POI stops (F4)** work on the catalogue line unchanged (≤ 3993 vertices).
- **Sources footer** in Details: OSM relation link, ODbL, DEM licence, photo licence, batch review date.

### 9.5 Navigation structure (DC16)

Proposed: **no new tab.** The bottom bar stays Domov · Načrt · Profil. A new **Raziskuj** screen (search, filters,
list and map) opens from the Home search field, from "Prikaži vse", and from a map button on Home. It is part of the
Home stack, so the Domov tab stays selected. "Poti s spleta" (gRPC) stays reachable from the list view as today.

### 9.6 Hosting caveat

Until the catalogue files are hosted somewhere other than the developer machine, the bigger catalogue is only
visible while `npm run device` (or the dev API) runs. After one successful download, the cache keeps it available.
C0 recommends static hosting for the catalogue and Cloud Run for the API (DC18, §19.6). Deploying is not part of F6C.

## 10. Discovery experience — design brief

**Direction:** the F5P language stays. That means the forest header, cards on `colors.canvas` with `radii.card`,
forest and leaf accents, overline kickers, generous spacing, one clear primary action per section, and calm,
plain Slovenian copy. Technical words (OSM, ODbL, SAC, DEM, relation) appear only in the sources and explanation
sheets. The designer has **creative freedom** over layout, section order, illustration (e.g. a stylised Slovenia
map for areas), card variants, the "terrain card" without a photo (§10.5) and motion. The fixed parts are listed in
§10.6.

### 10.1 Home

Sections (order indicative; empty sections are hidden, never padded with unrelated routes):

1. **Header and search**: the existing forest header. Tapping the search field opens Raziskuj with the keyboard up.
   Favourites stay where they are.
2. **Za tebe**: one featured card plus a short horizontal row. Ranked by the profile (§11). Each card shows its
   first reason ("Rad hodiš tod: Julijske Alpe"). There is a "Prilagodi predloge" entry when the profile is empty
   (F5P behaviour).
3. **V bližini**: before permission, a compact invitation card: *"Pokaži pohode blizu tebe"*. After a one-shot
   foreground location (DC13, computed on the device), up to 6 routes sorted by straight-line distance to the start
   (*"12 km do izhodišča"*, explicitly not driving distance). On denial: a quiet note and a link to settings. It does
   not ask again.
4. **Raziskuj po območjih**: tiles for the eight hiking areas with real counts from the index
   (*"Julijske Alpe · 64 poti"*). Tapping opens Raziskuj filtered by area. The user's home region is highlighted.
5. **Zbirke**: deterministic collections defined by rules, not by taste:
   - *Preverjene trase*: `status=reviewed`;
   - *Kratki pohodi*: distance ≤ 6 km and measured ascent ≤ 400 m;
   - *Na vrh*: the line ends within 75 m of an OSM `natural=peak`;
   - *Do koče*: the line ends within 75 m of an OSM hut;
   - *Krožne poti*: `loop=true`.
   A collection appears only if it has ≥ 3 routes.
6. **Create entry** ("Ustvari svojo pot") stays.
7. **Sources** disclosure: catalogue attribution and `catalogueVersion`, plus photo credits for visible cards.

### 10.2 Raziskuj (search, filters, list)

- A search field with recent searches stored on the device (≤ 8, clearable). Results update after a 300 ms pause and
  on submit. In-flight requests are cancelled.
- **Filter chips row** under the search field: Težavnost · Razdalja · Vzpon · Trajanje (after DC7) · Območje · more.
  Each chip opens a bottom sheet with presets and an exact range.
  - Razdalja: < 5 km, 5–10, 10–15, > 15 km.
  - Vzpon: < 300 m, 300–700, 700–1 200, > 1 200 m.
  - Trajanje: < 2 h, 2–4 h, 4–6 h, > 6 h (with the model's label).
  - Težavnost: Lahka · Zahtevna · Zelo zahtevna · Neznana (separate, off by default in the filter but routes are
    listed when no difficulty filter is set).
  - More: only verified trails, loops only, area, region.
- A result count with the honest exclusion note: *"128 poti · 14 brez izmerjenega vzpona ni prikazanih"*.
- Sort: Priporočeno · Najbližje (with location) · Najkrajše · Najmanj vzpona · Ime.
- A virtualised list over the filtered index. Skeleton cards while the index first loads. Explicit empty state with "Ponastavi filtre".
  Error state with retry. The offline state uses the cache.
- A **List / Zemljevid** segmented toggle keeps the same query and filters.

### 10.3 Map exploration

- `react-native-maps` (already used), standard OSM-attributed provider as today.
- Markers at trailheads, coloured by difficulty **and** shaped by status (not colour alone). Clustering by a pure
  grid function in `packages/shared` (no dependency). Clusters show a count and zoom in on tap.
- Markers come from the cached index (no request while panning). Clustering is recomputed per zoom level.
- Tapping a marker shows a bottom card (photo or terrain card, figures, badge) and draws the route's overview line
  immediately. The full line loads when Details opens.
- A "Išči na tem območju" button appears after panning, so the user stays in control.
- A "my location" control appears only after permission. The map never asks for location on open.

### 10.4 Cards

Card content (designer arranges): photo or terrain card, name, area, badge (status), distance, ascent, duration if
available, difficulty with its basis, favourite heart and, on Home, the recommendation reason. Missing values show
"—" with an accessible label (*"vzpon ni izmerjen"*). They never borrow a published or estimated number.

### 10.5 Routes without a photo

Most OSM routes have no licensed photo. Proposed (DC10): a designed **terrain card**. It shows the route's overview
line as a clean silhouette on an area-tinted background, with a mini elevation profile when measured. It is
generated in the app from real data, contains no stock imagery and looks intentional rather than "missing".

### 10.6 Fixed by this spec

The honesty rules (§3.2, §4.3, §10.4), status vocabulary, OSM attribution placement, no location request without a
user action, VoiceOver labels for status, difficulty basis and missing values, 48 pt targets, layout that holds at
320 pt width and large text, non-colour cues on the map, and every loading, empty, error, stale and offline state
listed above.

## 11. Ranking and personalisation

- `rankHomeRoutes` is generalised to `rankCatalogue(summaries, answers)` in `packages/shared`. The reasons stay the
  same: `area`, `home`, `length`, `easy`, plus demotion of hard routes for beginners. It still only reorders and never
  hides.
- The **length** reason needs a duration band. With DC7 approved, it uses the model duration (labelled), so routes
  from the whole catalogue can get it. Until then it
  uses published duration for editorial routes only, and other routes get no length reason. A distance-based band is
  not used, because it would misrepresent alpine routes.
- `unknown` difficulty is never treated as easy (F5P rule).
- Ranking runs **on the device** over the whole index (rev. 2). The profile never leaves the device.
- Diversity: within the first 10 results, at most 3 routes from the same area unless the user filtered by area.
  This is a deterministic post-pass, documented and tested.
- No popularity, no history and no tracking-based ranking in F6C.

## 12. Performance budgets

| Item | Budget |
|---|---|
| Summary | ≤ 1.4 KB JSON (overview ≤ 48 points; rev. 4) |
| `index.json` | ≤ 1.3 MB raw / ≤ 400 KB gzip for 1 000 routes (CI budget test; rev. 4, restated from the C2 measurement: 1.16 KB and 0.33 KB gzip per route, because the encoded overview and the hashes do not compress). Revisit shards (§8.4) beyond about 2 500 routes |
| Filter + sort + rank on device | < 16 ms for 1 000 summaries on an iPhone (one frame); measured in C3 |
| Detail | ≤ 120 KB (≤ 3993 vertices), typical 20–60 KB |
| Home first paint from cache | no network wait. Sections render from the cache, then revalidate. |
| Requests on Home open | 1 conditional manifest request; the index only when its version changed |
| Device cache | ≤ 10 MB details (LRU) + 2 index versions |
| Lists | `FlatList` with stable keys, memoised cards, no per-card network |
| Images | Thumbnail URLs sized to the card (Commons `…px-` thumbnails). Never full-size originals. |
| No new runtime dependency | Clustering, polyline decoding, search and caching are written in-house. `expo-image` only with approval. |

## 13. Edge cases

| Case | Behaviour |
|---|---|
| Fresh install, API unreachable | Seed Home (4 routes) + offline note. Raziskuj shows the seed with "Za več poti potrebuješ povezavo". |
| New catalogue version while browsing | The new index is applied when the user returns to Home or pulls to refresh, never in the middle of a list. |
| Favourite route withdrawn | Shown as "Ta pot ni več v katalogu" with remove. Never silently dropped. |
| Saved plan's route withdrawn | Plan opens. Details link hidden. Note shown. |
| Route without elevation (C8 failed) | Ascent "—", profile hidden, excluded from ascent/duration filters with a count note. |
| Difficulty unknown | Label "Težavnost ni navedena". Never ranked as easy. Excluded when a difficulty filter is active, unless "Neznana" is chosen. |
| Loop route and "Načrtuj" | DC15. |
| Border route (part in AT/IT/HR) | Allowed within the 5 km buffer. Areas and regions computed from the start or highest point. Weather and time zones use the existing per-waypoint handling. |
| Location denied or unavailable | V bližini shows a quiet note. Sort "Najbližje" is disabled with a reason. No repeated prompts. |
| Location far from Slovenia | Nearby shows "V bližini ni poti iz kataloga" and offers areas. |
| Map zoomed out over all Slovenia | Clusters only, `truncated` note when needed. |
| Search with no results | Empty state with "Ponastavi filtre" and up to 3 suggestions from the same area (clearly labelled). |
| Very long names or large text | Cards wrap and do not truncate the badge or difficulty. |
| Index download fails or fails validation | The previous version stays. A stale note is shown. Nothing is partially applied. |
| Account switch | The catalogue cache stays (public). Favourites and plans switch as today. Recent searches are cleared (device-local, may be personal). |
| Editorial and OSM duplicate | Editorial wins (§5.5). The OSM relation is linked in provenance. |
| gRPC "Poti s spleta" | Unchanged 4 routes (DC4). |

## 14. Acceptance criteria

**Sourcing and data**
- AC1 Every route in a release has source, licence, attribution, retrieval date (`osmBase`), status, batch and
  checks. A test fails on any missing field.
- AC2 The build is deterministic. `--check` fails when the committed output differs from the build of the committed
  sources.
- AC3 Every rejected relation appears in the build report with its failed check. No route with a failed hard check is
  published.
- AC4 No figure is invented. A test asserts that each figure's provenance is one of the allowed kinds, that
  `published` occurs only on editorial routes, and that `null` stays `null` through the API and UI.
- AC5 Each batch has a seeded sample, a named reviewer and a result. A batch failing §5.4 is not published.
- AC6 Excluded sources never appear in the register or the dataset.

**API**
- AC7 Every published file validates against the shared schemas. A corrupt or hash-mismatched file is rejected on
  the device, and the previous version stays.
- AC8 Search, filters, sort, ranking and `excludedUnknown` counts match hand-computed fixtures. The build and the
  device use the same functions.
- AC9 No request ever carries the user's location or profile answers (network mock assertion). The index size budget
  test passes.
- AC10 The gRPC catalogue tests pass unchanged (DC4 frozen).

**Mobile**
- AC11 Home renders from the seed when the catalogue host is unreachable, and from the cache when stale, with the states in §9.2.
- AC12 Search, each filter, sort, list/map toggle and pagination work against a mocked API, including empty, error,
  offline and rate-limited states.
- AC13 Details, 2D and 3D for an `osm` route show the same distance and ascent, make **zero** `/api/hikes/plan`
  requests and show the `checked` badge and explanation, never "Preverjena trasa".
- AC14 Existing `reviewed` and editorial routes behave as before (F6 regression tests pass).
- AC15 Favourites and saved plans survive withdrawn and unknown IDs as specified. F2–F5P saved plans still parse.
- AC16 Location is requested only after a user action, foreground only, used on the device only, and never stored.
- AC17 VoiceOver announces status, difficulty basis and missing values. Layout holds at 320 pt and large text.
  The map has non-colour cues.

**Quality gates**
- AC18 `npm run verify` (incl. `catalogue:check`) and `npm run test:rules` pass. Expo compatibility is unchanged.
  No new runtime or native dependency without approval (so no new EAS build is expected).
- AC19 iPhone review on the EAS development build at checkpoints C3, C4 and C5.

## 15. Tests (outline)

No live providers in automated tests. Overpass and DEM inputs are committed fixtures.
- **shared:** schemas; candidate filter; checks C1–C10 with boundary fixtures; dedup; tagging (region, area,
  difficulty mapping); template descriptions; ranking and diversity; clustering; polyline encoding; query param
  parsing.
- **scripts:** `build-catalogue` end-to-end on a small fixture extract (e.g. 12 relations covering each rejection
  reason); determinism; register completeness.
- **api:** static catalogue serving (paths, content types, caching headers, no directory listing); gRPC unchanged.
- **mobile:** catalogue source (timeouts, abort, validation, hash); cache (stale, LRU, version swap); seed fallback; Home sections and
  states; Raziskuj filters and sheets; map marker query debounce and cancellation (native map mocked); Details per
  status; favourites and saved-plan migration; nearby permission flow (mocked `expo-location`).

## 16. Implementation phases

Each phase is its own checkpoint with `npm run verify` and a verification record in
`docs/testing/F6C_VERIFICATION.md`. Each needs explicit approval to start.

| Phase | Scope | Output | Gate |
|---|---|---|---|
| **C0 — Sourcing study** — **DONE 2026-12-07** | Two pilot areas (OSM availability and quality), elevation (DMV 5 m), D12 study (57 itineraries), licensing, dataset size, hosting | [F6C_SOURCE_STUDY.md](../testing/F6C_SOURCE_STUDY.md), §19 | User approves §17 |
| **C1 — Catalogue pipeline** — **implemented (draft PR), §21** | Shared schemas, `build-catalogue`, checks, dedup, tagging, templates, register, pilot batch (1–2 areas) with sampled review, editorial adapter | Dataset v1 (pilot), tests | Batch review signed |
| **C2 — Catalogue delivery** — **implemented (draft PR), §22** | Versioned static files, `--check`, size budget, static serving from the dev API, shared search/filter/rank functions, contract docs. gRPC unchanged. | Files + `API_CONTRACT.md` | `verify` |
| **C3 — Mobile data layer** — **merged `8c89652`, iPhone-approved, §23** | Client, cache, seed, migration of Home, Details, favourites, saved plans and onboarding off `homeRoutes`. **No visual change.** | Regression-equal app on the new data path | iPhone checkpoint |
| **C4 — Discovery UX** — **merged `47d8bda`, §24** | New Home sections, Raziskuj with search and filters, Details/3D for `checked` routes, terrain cards | Designed screens | iPhone design review |
| **C5 — Map and nearby** — **merged `5ecde0e`, §25** | Map exploration, markers, clustering, nearby section | | iPhone checkpoint |
| **C6 — Growth** | Remaining area batches, photos for a curated subset, a documented release process | Dataset releases | Batch reviews |

Proposed PR structure: C0 docs PR; C1 + C2 one PR (data + API, no app change); C3 one PR; C4 + C5 one PR, or two if
large; each C6 release its own small PR.

F5R is merged (`3131b30`), so C1 has no pending conflict.

## 17. Decisions requiring approval (rev. 2, after C0)

| # | Decision | Recommendation | Alternatives |
|---|---|---|---|
| **DC1** | Verification levels and review | Two levels: `reviewed` ("Preverjena trasa", F6 standard) and `checked` ("Označena pot · OSM"). `checked` means the automated checks passed plus a 10 % / ≥ 5 human sample per batch with the §5.4 batch rule. A named human signs each batch. | Only `reviewed` (small, slow growth); review every route (high effort) |
| **DC2** | Inclusion scope (rev. 2) | §4.2 rules, plus the national boundary, geometric re-ordering of broken member order (never bridging) and the **standalone-hike rule** (a reachable start and a real destination or a loop). Pilot = Julijske Alpe + Pohorje–Kozjak, publishing only routes that pass everything, with diversity reported per area. No fixed count; C0 found 344 candidates before the standalone-hike rule. | Also publish route sections between junctions; via ferratas with a warning |
| **DC3** | Storage | No database. Committed batch sources (compressed) and generated static output, ≤ 25 MB per release. The PBF and DEM grids are not committed (pinned by date and checksum). | Git LFS; output only, with sources rebuilt from the pinned PBF |
| **DC4** | Delivery (rev. 2) | **Versioned static catalogue files with on-device search, filter and ranking.** Served by the dev API now and by a static host later. gRPC frozen on the 4 editorial routes. | Rev. 1 server-side REST query API (more infrastructure; sends profile and location to the server) |
| **DC5** | Offline behaviour | Bundled seed (4 editorial routes + 2 trails) + cached index + LRU details, with favourites and saved-plan routes pinned | Cache only; bundle the whole index in the app |
| **DC6** | Elevation (rev. 2, supersedes D13) | **GURS DMV 5 m for all routes** (CC BY 4.0). One-time ≈ 3.6 GB download outside the repository. V9 compares spot heights with the highest value within 30 m. Lidar 1 m only for a specific trail that fails V9 (needs a bulk GURS request and a new tool). New `elevationSource: 'gurs-dmv5'`. | EU-DEM (fails all 16 Julian summits tested); 2023–25 lidar for everything (≈ 4 000–5 000 sheets per two areas, needs `.laz` gridding) |
| **DC7** | Walking time (resolves D12) | **DIN 33466 × 0.75**, a single global calibration against 57 Slovenian published times (median error 0 %, 54 of 57 within ±25 %). Labelled "≈ ocena Walkie", always shown beside a published time when one exists. Enables the duration filter, the length reason and F6b. | **Plain DIN 33466** (sourced norm, but about 30 % slower than Slovenian published times; the §7.3 note would show on most routes); swisstopo (splits by terrain); no model (no duration filter) |
| **DC8** | Difficulty from OSM | The highest `sac_scale` covering ≥ 100 m: T1 → Lahka, T2–T3 → Zahtevna, T4+ → Zelo zahtevna. Labelled "po oznakah v OSM". Below 60 % coverage → unknown. | SAC grade only, without mapping to Slovenian categories |
| **DC8a** | Pohorje difficulty gap (new) | Accept "Težavnost ni navedena" for routes without tags (honest). Optionally, the team adds `sac_scale` to OSM after walking or desk-checking paths, which helps everyone and comes back in the next build. | Infer T1 from `highway=track/unclassified` without `sac_scale` (an inference, so it must be labelled as one) |
| **DC9** | Region and area tagging | Region: OSM municipality boundary + the SURS municipality→region table. Area: eight editorial area polygons (CC BY), assigned by the highest point. | Bounding boxes; OSM `natural=mountain_range` |
| **DC10** | Photos | Terrain card by default. Commons photos for a curated subset, with licence metadata resolved at build time, human review, standard-width thumbnails mirrored on our static host, attribution one tap away. Never bundled. | Only the 4 editorial photos; hotlink Commons thumbnails (possible, not recommended by Commons) |
| **DC11** | Descriptions | Fixed Slovenian templates from facts + the OSM `description` tag (15 of 344 have one) + editorial text for featured routes. No generated text. | Name and facts only |
| **DC12** | ODbL share-alike | Publish `catalogue.geojson` for each version at a public URL under ODbL, linked from the sources screen. Optionally publish the build script. | A public mirror repository; "on request" (weakest, not recommended) |
| **DC13** | Nearby | One-shot foreground location after a tap, **used only on the device** against the cached index; straight-line distance, labelled as such | Send a rounded location to a server (rev. 1) |
| **DC15** | Planning a loop route before F6b | Disable "Načrtuj" for loops (16 of 344) with an honest note and offer "Ustvari svojo pot" from the start. If DC7 is approved, F6b trail plans solve this properly. | Plan loops through ORS with the farthest point as a via (labelled approximation) |
| **DC16** | Navigation | No new tab; Raziskuj (list + map) opens from Home | A fourth tab |
| **DC17** | PBF reader for the build (new) | The `osmium-tool` CLI as a documented system prerequisite for the manual `--fetch-osm` step only. `npm run verify` stays offline and never needs it. | An npm devDependency PBF parser (pure JS, slower; needs dependency approval); keep using Overpass for small areas only |
| **DC18** | Production hosting (new, outside F6C) | Catalogue on static hosting (Firebase Hosting or Cloudflare R2, about $0). API on Cloud Run europe-west1 (free tier at low traffic, ORS key in Secret Manager). Decide before a public release; F6C only makes the base URL configurable. | Fly.io (≈ $4–8, no cold start); Hetzner VPS (self-managed) |
| **DC19** | DMV download (new) | Approve a one-time ≈ 3.6 GB download of the four DMV quadrant ZIPs for C1, kept outside the repository | Download only the quadrants that cover the pilot areas (SZ + SV ≈ 2.1 GB) |

Also: the attribution wording for GURS (§4.4), and whether to e-mail GURS (`gic.gu@gov.si`) about bulk 2023–25
lidar for the steepest trails (optional; the user would send it).

## 18. Out of scope

Social features (public user routes, ratings, comments, friends, feed), generative AI of any kind, GPS navigation
(F7), offline maps (F8), trail plans and Walkie ETAs on trails (F6b, D12), trail conditions and closures, seasons,
via ferratas, GPX import or export, PZS cadastre data without written permission, production hosting of the API, a
database.

## 19. C0 findings (2026-12-07)

Full evidence, method and numbers: [F6C_SOURCE_STUDY.md](../testing/F6C_SOURCE_STUDY.md).

### 19.1 Route availability and quality (Julijske Alpe, Pohorje–Kozjak)

- **Volume.** 1 003 hiking relations touch the two research boxes; 642 lie ≥ 90 % in Slovenia. 423 are continuous
  in member order, and 344 pass the proposed inclusion rules (Julijske 229, Pohorje 95, border 20).
- **Freshness and markings.** 321 of 344 were edited in 2024–2026. 295 have a waymark symbol and 209 an operator
  (56 operators, mostly PD clubs).
- **Mostly club sections.** PZS-style section relations dominate. Only 72 of 344 have both ends at a named gazetteer
  place, so the standalone-hike rule (C4) is needed. Some names are codes (C11).
- **Two areas, two characters.** Julijske Alpe is diverse: 134 short, 70 medium and 25 long routes; 76 end at a peak
  and 66 at a hut; SAC T1 24, T2–T3 122, T4+ 37. Pohorje–Kozjak is gentle and **almost untagged for difficulty**:
  2 of 95 have ≥ 60 % `sac_scale` coverage (DC8a).
- **Known overlap.** The F6 Lovrenška relation reappears as a candidate. The editorial record wins (§5.5).

### 19.2 Elevation

GURS DMV 5 m: free, no registration, CC BY 4.0. At 27 OSM summits its mean absolute error was 2.2 m in Julijske Alpe
and 1.3 m on Pohorje (highest value within 30 m). EU-DEM 25 m was 71 m low on average in the Alps, with 0 of 16
summits within ±15 m. The 2023–25 lidar is distributed as `.laz` points with a 20-downloads-per-day limit, and the
ARSO 1 m server returned 503. → DC6, DC19.

### 19.3 Walking time

57 Hribi.net itineraries (31 gentle, 26 alpine). DIN 33466: median +32 %. swisstopo: median +33 %, uneven across
terrain. A single factor of 0.75 on DIN gives median 0 % and 54 of 57 within ±25 %. No public PZS formula exists;
maPZS times are rounded by bands. → DC7.

### 19.4 Size

344 routes: 59 713 vertices after simplification (max 779 per route), 2.4 MB of detail JSON, 0.5 MB gzip, median
6 KB per route. All of Slovenia is estimated at 10–15 MB of details and under 1 MB of index. → DC3, DC4.

### 19.5 Licensing

- The served catalogue is an ODbL derivative database, and a country-wide extract is substantial. Share-alike needs a
  public offer even though the repository is private (DC12).
- Build from a Geofabrik PBF rather than Overpass.
- Commons: standard-width thumbnails, a descriptive User-Agent and `extmetadata`.
- `tile.openstreetmap.org` forbids offline use, so F8 needs a separately licensed tile source.

### 19.6 Hosting

Cloud Run (europe-west1, free tier) for the API and static hosting for the catalogue. Cloudflare Workers is unsuitable
for the in-memory approach (128 MB) but fine for static files. Render's free tier sleeps. → DC18.

## 20. Readiness for planning, GPS navigation and offline

The catalogue is designed so later milestones reuse it without a format change:

| Later milestone | What it needs | Provided by F6C |
|---|---|---|
| **F6b** trail plans and ETAs | The exact line with elevation, a timing model, versioned identity | Detail `[lon, lat, ele]` line, profile, `id@version` + `contentHash`, DC7 model. Saved plans store a copy (F6 §6.4). |
| **F7** GPS navigation | A dense enough line to snap to, distance along the line, key points, direction | ≤ 2.5 m simplification tolerance (accurate to within GPS noise), key points with `alongMeters`, published direction, loop flag. The line is **never** an ORS approximation for catalogue routes. |
| **F8** offline | A self-contained route pack, separate from map tiles | Detail files are self-contained and small (median 6 KB). A pack = detail + POI/stop snapshot + last forecast + checklist + attribution + dataset version. Tiles come from a separately licensed source (§19.5) and are never assumed by the catalogue. |
| F9 history | A stable route reference for completed hikes | Stable IDs; withdrawn routes stay resolvable from stored copies. |

## 21. C1 implementation record (2026-12-07)

User decisions (2026-12-07): DC2 completeness over count; DC4 static versioned files with on-device search, filtering and
personalisation; DC6 GURS DMV 5 m with attribution; DC19 approved download (≈ 2.1 GB, quadrants SZ + SV); DC8a unknown difficulty
when tags are insufficient; DC17 `osmium` as a build-time dependency; DC18 Cloud Run and static hosting stay candidates, nothing
deployed; DC7 DIN × 0.75 stays **provisional** until validated on independent routes before any production ETA.

Evidence and numbers: [F6C verification](../testing/F6C_VERIFICATION.md). Reproduction and register: [data/catalogue/README.md](../../data/catalogue/README.md).

### What exists

| Area | Implementation |
|---|---|
| Extraction | `scripts/catalogue/osm_extract.py` (pyosmium, the Python binding of libosmium) from a pinned Geofabrik PBF. Used instead of the `osmium` CLI because it installs without root; DC17's intent (a build-time OSM library, never in `verify`) is unchanged |
| Pure logic | `packages/shared/src/route-catalogue/`: `types`, `spatial`, `geometry` (assembly, 3D simplification, polyline), `classify` (difficulty, provisional time, names, templates), `candidates` (C1–C6, C10, orientation, duplicates), `elevation` (gap filling), `compose` (route record, checks, review sample), `schema` (Zod, exported from `@walkie/shared`) |
| Build | `scripts/build-catalogue.ts` (`fetch-pbf`, `fetch-dmv`, `extract`, `prepare`, `build`, `check`), `scripts/catalogue/{dmv,release}.ts` (GURS ZIP/XYZ reader and D96/TM projection, offline release builder) |
| Data | `data/catalogue/` (config, per-batch sources, rejections, README) and `catalogue/v1/` (manifest, index, per-route details, report, review sheets) |
| Gate | `npm run catalogue:check` is part of `npm run verify` |

### Changes against the specification

- **Status `unreviewed`.** A build alone never produces `checked`. A route is `checked` only when `data/catalogue/reviews/<batch>.json`
  names a reviewer and exactly the current seeded sample. All 124 routes are `unreviewed`.
- **Direction.** Rule added (§4.2 C4): the published "A – B" name decides the direction; otherwise the only valid direction, the lower
  start, then gateway strength. A route is never published as a descent under an ascent's name.
- **Difficulty.** `sac-scale-partial` added: with < 60 % tagging, a known T2+ section still shows its level instead of `unknown`.
- **Elevation.** Runs of ≤ 4 missing samples (≤ 5 % of a line) are interpolated; anything else leaves the route without elevation (C8).
  Spot heights compare the highest DMV value within 30 m with the OSM `ele`.
- **Area.** Assigned by the highest point inside **approximate editorial polygons** (`batches.json`), not official outlines.
- **`homeRegion`** was `null` in the first C1 run. Rev. 4 sources it (§22.2): municipality from the OSM boundary, region from the Eurostat LAU–NUTS table.
- **Duration** is `estimate: {model: 'din33466-x0.75', provisional: true}`, present only with measured ascent. `version` is the OSM relation
  version; caches should key on `contentHash`.
- **Names** that are only codes use from/to; names shared by several routes are disambiguated.
- Editorial routes (Lovrenška, Storžič) are excluded by relation id and are not yet part of the index (adapter in C3).

### Decisions requiring approval after C1

1. **Human review** of the two seeded samples (and whether long-distance stages and educational paths belong).
2. **Area polygons**: approve or replace the approximate outlines before wider use.
3. **Next batch areas** (Karavanke, Kamniško-Savinjske Alpe, Pohorje remainder, …) and whether to start C2.
4. **`homeRegion`**: approve sourcing the SURS municipality → region table (and the OSM municipality boundaries).
5. **DC7** validation set: which independent routes (not the 57 used for the 0.75 factor).
6. **Recovering rejected routes**: 137 end at an unnamed junction/farm and 160 branch; options are per-relation editorial overrides or accepting the loss.


## 22. C2 implementation record and C1 follow-ups (2026-12-07)

User decisions on C1 (2026-12-07): merge the C0 docs PR (#23, done) and retarget #24; fix the known direction issue and complete
the two review samples, documenting findings honestly and **not marking unreviewed routes as individually verified**; keep long-distance
stages and educational paths only when they are useful standalone hikes; keep the approximate area boundaries provisional; source official
municipality → region mappings; validate DIN × 0.75 on independent routes before any production ETA; do not recover rejected routes
automatically; keep `pyosmium` if reproducible. C2 authorised: versioned hosting/distribution contracts, caching and offline fallback; no
paid infrastructure, no dependency on the developer's laptop being online; existing routes, favourites, saved plans and the F5P design
unchanged. Do not merge #24 or C2; do not start C3–C6.

### 22.1 C1 follow-ups

| Decision | Result |
|---|---|
| Direction fix | Name vote reaches a named place within 600 m of a trail end. `Stara Fužina – Pl. Blatce` no longer published as a descent. Three more mis-oriented routes surfaced (church as destination) and are rejected rather than repaired. Tests added |
| Samples | 13 routes desk-checked against the live OSM API and the data. **No batch signed; all 118 routes `unreviewed`.** Record: [F6C_REVIEW_C1.md](../testing/F6C_REVIEW_C1.md). Two sampled routes are road-heavy or lack elevation; one is T6 and very steep. Those are questions for the human reviewer |
| Stages and educational paths | New rejection `long-distance-fragment` (check C4): an `iwn`/`nwn` or "stage" route needs named start and end (or a loop). Four fragments dropped. Juliana Trail Stage 6, Alpe Adria Trail E26 and eight educational or themed paths remain |
| Area boundaries | Unchanged and **provisional** (approximate editorial polygons) |
| Home region | `data/catalogue/municipality-regions.json` (212 municipalities, Eurostat LAU–NUTS 2023, CC BY 4.0, `scripts/catalogue/municipality_regions.py`) plus OSM municipality boundaries from the extract. All 118 routes have a region (gorenjska, goriska, podravska, savinjska, koroska). Manifest and route files carry the attribution |
| DIN × 0.75 | **Not validated.** An acceptance gate exists (`duration-validation.ts`: ≥ 30 independent routes, ≥ 10 gentle and ≥ 10 alpine, ≥ 2 sources, median error ≤ 5 %, ≥ 80 % within ±25 %, terrain bias ≤ 15 %) with an empty reference file, so `catalogue:validate-duration` reports `insufficient-data`. The time stays `provisional: true` and is not used for recommendations |
| Rejected routes | No automatic recovery. 833 rejections remain listed with reasons |
| `pyosmium` | Kept. The full extract was re-run in this session from the pinned PBF and produced the same 951 relations, so the extraction is reproducible |

Net: 124 → **118** published routes (Julijske Alpe 66, Pohorje–Kozjak 52). The removed six were wrongly oriented, fragments or duplicates of fragments.

### 22.2 What C2 adds

- **Contract** (API_CONTRACT.md "Static catalogue files"): `manifest.json` (mutable, pins the index by SHA-256 and size) → `<version>/index.json` (pins every
  detail by SHA-256 and size) → `<version>/routes/<id>.json`. Format 1; breaking changes would move to `/catalogue/v2/` while v1 stays online.
- **Caching:** manifest `max-age=300, must-revalidate`; everything below a version directory `immutable`; strong ETags; 304 and HEAD supported.
- **Offline and stale handling (client rules, tested):** cache first; the last good catalogue is kept on every failure (network, timeout, HTTP, schema,
  hash, older version); the previous version's index is kept as a fallback; a failed update changes nothing; a route opened before works offline; a
  route never opened says it needs a connection; an older cached copy is offered, labelled outdated, if the newer cannot be fetched; the detail cache is
  ≤ 10 MB with LRU eviction and pinned favourites/saved-plan routes; simultaneous requests share one download.
- **Serving:** the dev API serves the files read-only (`/catalogue/v1/…`); hosting is a documented, undeployed decision (DC18, `docs/CATALOGUE_HOSTING.md`).
  Any static host works; nothing depends on a laptop once one is chosen.
- **Shared on-device functions:** `queryCatalogue` (text over name, ends, operator, area, region, key points; filters for area, region, difficulty, status, loop,
  distance, ascent, provisional duration, bbox, near; sorts), `nearby` and `rankCatalogue` (F5P reasons for area, home region and easy; the length reason is
  omitted while duration is provisional; diversity window of 3 per area in the first 10).
- **Compatibility:** no change to `/api/hikes/*`, `/api/places/search`, gRPC, favourites, saved plans, Firestore rules or any screen. The new route ids are
  `osm-r<relation id>` and cannot collide with the editorial ids.

### 22.3 Deviations from §16 and open items

- `clusterMarkers` is not written: it is only needed by the map in C5.
- `catalogue.geojson` (ODbL derived-database export, DC12) is not produced; the per-route files already carry data and attribution. It is scheduled with the first public hosting decision.
- `rankCatalogue` has no duration-band reason (§11) until DC7 is validated.
- The index is larger than the rev. 3 budget because it now carries the detail digests; §12 was restated from the measurement.

### 22.4 Decisions requiring approval after C2

1. **Review:** a named person signs the two samples (`reviews/<batch>.json`), deciding on the road-heavy routes (Mangart, Dravograd) and the T6 route.
2. **Hosting (DC18):** which static host, and when to deploy (nothing is deployed; no credentials exist in the repository).
3. **DC7 reference set:** which independent source supplies at least 30 routes with citable times and an acceptable licence.
4. **Area polygons** and the next areas (Karavanke, Kamniško-Savinjske Alpe, Pohorje remainder) for C6, and whether to start C3 (mobile data layer).
5. **DC12:** publish the single-file ODbL export with the first hosted release, or later.
6. **Rejected routes:** keep accepting the loss, or write per-relation editorial overrides (not planned).


## 23. C3 implementation record — mobile catalogue integration (2026-12-08)

User decisions (2026-12-08): merge #24 then #25 after CI (done: `3fc325c`, `adbc894`); keep all 118 routes `unreviewed` and claim no human verification; **exclude
questionable road-heavy and T6 routes from ordinary recommendations pending review**; keep the static architecture and evaluate Firebase Hosting against
alternatives without deploying; DIN × 0.75 stays provisional and unvalidated times are not used for ETAs; produce the ODbL export before the first public release;
area boundaries stay provisional (Karavanke and Kamniško-Savinjske Alpe later). Proceed with C3 only; do not merge before iPhone approval; do not start C4–C6.

### 23.1 What C3 adds

| Area | Implementation |
|---|---|
| Data layer | `apps/mobile/src/catalogue/`: `CatalogueProvider` (cache first, then a manifest check; states loading / ready / unavailable / unconfigured), `file-store.ts` + `native-fs.ts` (the shared client's cache as files in the document directory), `catalogue-config.ts` (API origin + `/catalogue/v1`), `catalogue-format.ts` (Slovenian text, measured figures only), `preview-line.ts` (3D). SHA-256 for verification is `packages/shared/.../sha256.ts`, plain TypeScript, tested against `node:crypto` |
| Home | Existing sections untouched. New section **"Več poti iz kataloga"**: up to four ranked routes (`rankCatalogue`, F5P rules, at most 3 per area), the note "Prikazujem shranjene poti · posodobljeno {datum}" when shown from the device, "Prikaži vse" (pages of 20), search results "Iz kataloga" beside the editorial matches |
| Details | `routeDetails` gains `source: 'catalogue'`. `CatalogueRouteDetails` (loading, needs a connection, no longer in the catalogue, failed) and `CatalogueRouteDetailsScreen` (header, **Nepregledano** chip, difficulty, description, measured figures, map, profile, key points, machine checks, sources and licences, hold notice). 3D shows the same line via a new `line` prop on `NavigationPreviewScreen` |
| Favourites | Ids `osm-r<digits>` are accepted next to the editorial ids (device file, account records, Firestore document ids unchanged). A catalogue favourite is kept when the catalogue no longer lists it and is shown as "Ta pot ni več v katalogu" with a remove button |
| Recommendations | New summary field `holds` (`road-heavy` ≥ 40 % paved roads by length, `very-difficult` = any T5/T6 section, `review-flag` = reviewer note in `batches.json` `editorialHolds`). 15 of 118 routes are held (road-heavy 6, very-difficult 7, review-flag 2). Held routes never appear in `rankCatalogue` results (unless `includeHeld`), stay searchable and openable and say why |
| Time | The walking time is **not shown anywhere** in the app (cards, Details, 3D). The field stays in the files |
| ODbL export | `<version>/catalogue.geojson` (118 features, licence notice and attribution, pinned in the manifest as `files.export`, served as `application/geo+json`) |
| Release | Content changed, so the release is **`2026-12-06.2`**; the never-published `.1` directory was removed |
| Hosting | [CATALOGUE_HOSTING.md](../CATALOGUE_HOSTING.md) evaluates Firebase Hosting, Cloudflare R2, GCS and GitHub Pages; recommends Firebase Hosting first (with a Blaze budget alert, because Spark switches the product off when its allowance is used), R2 as fallback. **Nothing deployed** |
| Test isolation | UI tests no longer reach the network by accident (`test/setup.cjs` installs a rejecting `fetch`) |

### 23.2 Not in C3 (deliberate)

- Planner and preparation handoff for catalogue routes (the "Načrtuj ta pohod" path): Details says it comes later. The selected-route machinery is typed to the four editorial routes.
- Raziskuj (filters, sorts, map exploration), terrain cards with images, nearby, clustering: C4/C5.
- Saved plans referencing catalogue routes and offline map tiles: later phases.
- Photos for catalogue routes.

### 23.3 Decisions requiring approval after C3

1. ~~iPhone approval of C3~~ — given 2026-12-08 ([test plan](../testing/F6C_C3_IPHONE.md)).
2. Hosting choice and when to deploy (DC18); nothing is deployed.
3. A named reviewer signing the two samples, and whether held routes may be released after review.
4. The independent reference set for the walking time (the gate exists, the data does not).
5. Whether C4 (Raziskuj) starts next, and the order of the next areas (Karavanke, Kamniško-Savinjske Alpe).


## 24. C4 implementation record — Home & Discover (2026-12-08)

User decisions (2026-12-08): C3 passed iPhone testing and was merged (#26, `8c89652`). C4 goal: a Home and a dedicated Raziskuj that make Walkie feel like a real hiking
discovery app; personalised recommendations, regional collections and interesting hikes; search, useful filters, sorting; consistent cards in the F5P design direction; smooth
browsing of the 118 routes with cached/offline states; honest difficulty, source and verification labels; held routes stay out of ordinary recommendations; no invented
walking times or route information; no generative AI, no social features, no C5 map exploration. Do not merge C4 before iPhone review.

### 24.1 What C4 adds

| Area | Implementation |
|---|---|
| Collections | `packages/shared/.../collections.ts`: `buildCollections` = rules over measured data, never editorial claims: *Poti v regiji* (start in the user's statistical region), *Kratke in blage poti* (≤ 4 km, ≤ 250 m measured ascent), *Krožne poti*, *Za močne noge* (≥ 900 m ascent), *Do koče*, *Ob jezerih*. Held routes are never included; fewer than 3 routes hides a collection; each rail is capped at 6. Each collection has a Raziskuj preset that lists exactly its routes (tested) |
| Query | `CatalogueQuery` gains `destinations` and `includeHeld`; sorts gain `distance-desc` and `ascent-desc`; `rankCatalogue` puts held routes last when they are included |
| Home | New order: existing sections unchanged → **"Raziskuj n poti"** entry (area chips with counts, button) → rail **"Za tebe iz kataloga"** (F5P ranking, reasons, ≤ 3 per area among the first routes) → collection rails. Inline search shows up to six catalogue matches and "Vseh n v Raziskuj". The C3 "page by page" list was replaced by Raziskuj |
| Raziskuj | `DiscoverScreen`: forest header with search; Filtri (Območje, Zahtevnost, Dolžina, Izmerjen vzpon, Cilj, Krožne, V moji regiji, held toggle) with a count badge and removable chips; Razvrsti (Priporočeno, Najkrajše, Najdaljše, Najmanj vzpona, Največ vzpona, Ime); `FlatList` of rows; count; empty, loading, stale-from-device and unavailable states with retry. **No time filter or sort.** An ascent filter hides routes without measured elevation and says how many |
| Held routes | Browsing and recommendations exclude them; a text search or the explicit toggle shows them, each with its caution |
| Cards | `RailCard` and `RouteRow` (and the C3 grid card): mint terrain panel with the route's own **trace** (from the encoded overview, drawn with plain Views, thinned to ≤ 26 points), "Nepregledano" chip, difficulty badge ("Neocenjena" when untagged), measured distance and ascent, heart, F5P reason. No walking time, never "verified" |
| Navigation | New `discover` destination (validated: known area, known collection, query ≤ 80 characters). It belongs to the Home stack: the "Domov" tab stays selected; Raziskuj keeps its state while a route's Details are open |
| Tests | `f6c-collections.test.ts` (5), `discover-data.test.ts` (7), `Discover.ui.test.tsx` (9), C4 app flow in `CatalogueApp.ui.test.tsx`, Home tests updated (rails instead of a grid) |

### 24.2 Not in C4 (deliberate)

- Map exploration, markers, nearby (C5). Planner/preparation for catalogue routes, saved plans with catalogue routes, photos, walking times.
- Editorial routes are not part of Raziskuj (they stay on Home); Raziskuj lists the 118 catalogue routes only.
- Regional collections exist for regions that have routes (Gorenjska, Goriška, Podravska, Savinjska, Koroška today); others fall back to the general rails.

### 24.3 Decisions requiring approval after C4

1. ~~iPhone review of C4~~: the user approved the merge (2026-12-08) without reporting individual cases; density of Home, filter-panel clarity and the choice of collections remain open to feedback.
2. Whether to start C5 (map exploration, markers, nearby) next.
3. Hosting (DC18), the named reviewer for the held routes and samples, and the independent walking-time reference set remain open.


## 25. C5 implementation record — map exploration (2026-12-08)

User decisions (2026-12-08): C4 merged (#27, `47d8bda`) on the user's approval; individual iPhone cases are not recorded as passed. C5 goal: an interactive map of the catalogue
with marker clustering and smooth performance, list/map switching in Raziskuj that preserves filters and search, route preview and Details from the map, an optional "Near me" using
foreground location only when requested, personalised discovery with clear difficulty/verification labels, proper offline behaviour from the cached catalogue; held routes stay out
of normal recommendations; no invented data; existing map infrastructure used where practical. Do not merge C5 before iPhone review; do not start C6.

### 25.1 What C5 adds

| Area | Implementation |
|---|---|
| Clustering | `packages/shared/.../map-cluster.ts`: `clusterPoints` (grid sized as 14 % of the visible region, a margin outside the view, no clustering below 0.045° of latitude, deterministic), `regionForPoints`, `SLOVENIA_REGION`. No dependency |
| Map | `DiscoverMap` on `react-native-maps` (the Planner/Details map stack): one pin per route at its start, coloured by tagged difficulty (grey = not rated), clusters with counts that zoom in on tap, a selected pin enlarges and draws the route's own line (the overview), a ring marks routes matching the F5P profile, framing follows the result set (not the user's panning) |
| Preview | Bottom card: name, area, measured distance/ascent, difficulty badge, **Nepregledano**, F5P reason, heart, "Podrobnosti"; held routes (shown only when searched or requested) carry their caution |
| List ⇄ map | One `FilterState` and one result set for both views (`Seznam | Zemljevid`); the map frame and selected pin survive a visit to Details; the Domov tab stays selected |
| Near me | `Blizu mene` calls the existing `currentPoint()` (one foreground fix, only on the tap; never stored or sent). Result: a radius filter (10/25/50 km), a removable chip, the sort "Najbližje meni", "n km od tebe" on rows, the user's dot on the map. Denied, blocked, services off, timeout and outside-Slovenia answers are explained; Settings link when blocked |
| Offline | The map works from the cached catalogue; from the device cache it says the base map may be unavailable (Apple Maps tiles are not cached by Walkie) while pins, previews and filters keep working |
| Native map budget | The Raziskuj map renders only while its screen is active, so it never shares the screen with Details or 3D maps |
| Tests | `f6c-map-cluster.test.ts` (5), `DiscoverMap.ui.test.tsx` (10), a real-`App` map flow, near-me unit test; earlier suites unchanged |

### 25.2 Not in C5 (deliberate)

- Offline map tiles, route-following GPS navigation (F7/F8), saved plans or the planner for catalogue routes, photos, walking times, a drawn search-area "search here" button.
- The user's position is not used for ranking; "Near me" is an explicit filter.
- The preview draws the simplified overview (≤ 48 points); the full measured line is in Details.

### 25.3 Decisions requiring approval after C5

1. ~~iPhone review of C5~~: the user reported it works as expected on the iPhone (2026-12-08).
2. Whether to start C6 (more areas: Karavanke, Kamniško-Savinjske Alpe, rest of Pohorje; photos for a curated subset; release process).
3. Still open: hosting (DC18), a named reviewer for the held routes and samples, the independent walking-time reference set.
