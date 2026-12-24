# F6C C0 — Source study (evidence record)

Date: 2026-12-07. Baseline: `main` @ `3131b30` (F5R merged, PR #22). Scope: **research only** ([F6C spec](../product/F6C_CATALOGUE_DISCOVERY.md) §16, C0).
No application code, dataset, dependency or `.env` file was changed. Nothing was bundled or committed except this
record and the specification update.

User approval (2026-12-07): one-time OpenStreetMap/Overpass and elevation-data downloads for investigating the
pilot areas **Julijske Alpe** and **Pohorje–Kozjak**.

Raw responses, scripts and intermediate files were kept outside the repository (`/tmp/f6c-c0`). They are not
evidence of current trail conditions.

## 1. OpenStreetMap route availability and quality

### 1.1 Method

- **Overpass extract.** One `out geom meta` query against `overpass-api.de` for `type=route` + `route=hiking|foot`
  relations in two research boxes:
  - Julijske Alpe: lon 13.40–14.20, lat 46.15–46.55
  - Pohorje–Kozjak: lon 15.00–15.75, lat 46.35–46.70

  Result: 54 MB of JSON, 1 003 relations.
- **Slovenia filter.** A relation was kept when ≥ 90 % of its member vertices lie inside the Geofabrik `slovenia.poly`
  outline. That outline has a small buffer outside the border.
- **Way tags.** A second query (`way(r); out tags`, 2.5 MB) fetched the tags of every member way, for difficulty
  (`sac_scale`), road share, via ferrata and access.
- **Endpoints.** Start and end points were matched against the committed F5S gazetteer `apps/api/data/places-si.json`
  (ODbL).
- **Continuity.** Members were chained in member order, with ends ≤ 15 m apart and gaps never bridged (F6 V2).
  Overlap was measured as the share of sampled points within 25 m of the other line.
- **Area labels.** "Julijske" and "Pohorje" below mean the start point lies in that research box. "Other" means a
  relation that reaches into a box from outside it.
- **Mirror.** A public Overpass mirror (no longer used) and an area-filtered query both failed with 502/504. The final data
  came from `overpass-api.de`.

### 1.2 Funnel (proposed DC2 inclusion rules)

| Step | All | Julijske | Pohorje |
|---|---|---|---|
| In a research box, ≥ 90 % in Slovenia | 642 | 402 | 206 |
| Hiking network (not a cycling `lcn`) | 639 | 400 | 205 |
| Named (`name`, or `from` + `to`) | 575 | 356 | 187 |
| **Continuous in member order (≤ 15 m)** | **423** | 290 | 112 |
| Length 1–35 km | 384 | 263 | 101 |
| No via ferrata | 367 | 246 | 101 |
| No `access`/`foot` = `no`/`private` | 349 | 230 | 99 |
| Major-road share ≤ 15 % | 347 | 230 | 97 |
| Near-duplicates removed (≥ 80 % overlap both ways; 3 pairs) | **344** | 229 | 95 (+20 "other") |

Findings:
- **Continuity is the biggest filter.** 152 named relations have gaps in member order. 64 of them would form one
  connected line if member order were ignored, so careful re-ordering could recover up to about 15 % more routes.
  The rest have real gaps, which F6 never bridges.
- **Pohorje is thinner.** It loses 40 % of its relations at the continuity step, against 19 % in Julijske Alpe.
- **The Slovenia filter needs a tight border.** The buffered Geofabrik outline lets in a few Italian CAI paths
  (operator "Club Alpino Italiano") and cross-border routes run by Austrian municipalities or Alpenverein.
  C1 needs the real OSM national boundary, with "the start lies in Slovenia" as the rule.
- **Freshness is good.** 321 of the 344 candidates were edited in 2024–2026.

### 1.3 Diversity of the 344 candidates

| Measure | Julijske Alpe (229) | Pohorje–Kozjak (95) |
|---|---|---|
| Length 1–5 / 5–10 / > 10 km | 134 / 70 / 25 | 46 / 35 / 14 |
| Highest `sac_scale` over ≥ 100 m: T1 / T2–T3 / T4+ / none | 24 / 122 / 37 / 46 | 60 / 9 / 0 / 26 |
| `sac_scale` on ≥ 60 % of the length | 135 | **2** |
| Ends at a peak / at a hut (≤ 75 m, gazetteer) | 76 / 66 | 26 / 23 |

Across both areas:
- Loops: 16 of 344.
- Operator tag: 209 of 344, from 56 distinct operators, mostly Slovenian clubs (PD Bovec, PD Bled, PD Za Selško
  dolino Železniki, …); `via-alpina.org` on 10.
- `osmc:symbol` (waymark): 295 of 344.
- `description` tag: 15. `wikidata`: 4.
- Surface by length: path 985 km, track 512 km, unclassified road 254 km, tertiary 81 km, residential 60 km,
  service 56 km, secondary + primary 10 km.

What this means:
- **Julijske Alpe** gives a rich, varied pool: valley walks, hut approaches, summits and some alpine (T4+) routes.
- **Pohorje–Kozjak** gives gentle forest and track routes with a few summits. Its member ways have almost no
  `sac_scale`, so under the proposed DC8 rule (≥ 60 % coverage) **nearly every Pohorje route would show "difficulty
  unknown".** This is a real data gap, not a pipeline fault (DC8a).

### 1.4 Typical records and pitfalls (sample)

PZS-style **section relations** dominate (`network=lwn`, operator = the maintaining club). Examples:
"Vršič – Mala Mojstrovka" (2.0 km, PD Jesenice), "Pišnica – Koča v Krnici – Špik" (9.2 km, PD Gozd Martuljk),
"Valvasorjev dom – Stol (Žirovniška pot)" (4.1 km), "Rogla – Lovrenška jezera" (7.0 km), "Oplotnica – Črno jezero"
(9.3 km).

Pitfalls:
- **Endpoints.** Only 72 of 344 have both ends within 150 m of a named place in the gazetteer, and 258 have at least
  one. Many sections end at an unnamed junction or road end. The gazetteer is too sparse to judge C4 ("a sensible
  start and end"), so C1 must test against the path and road network instead. Some sections are not hikes on their
  own: they are pieces of a longer itinerary.
- **Names.** Many relations are named only by `from`/`to`, or by codes such as "JK12b" (Julius Kugy trail stages) or
  "019 ~ Pot kurirjev in vezistov NOV Slovenije". Display names need clean-up rules (`from – to` before codes).
- **Mislabelled networks.** A few relations are educational paths ("Gozdna učna pot Dobrna") or `via-alpina` stages.
  These are valid, but should be labelled as such.
- **Known overlap.** The F6 trail Lovrenška jezera (relation 1675080) appears as a candidate: continuous, 10.7 km
  before F6's 504 m trim. The editorial record must win (spec §5.5). This is a useful dedup test case.

### 1.5 Dataset size (measured on the 344 candidates)

| Item | Value |
|---|---|
| Raw member vertices | 139 277 |
| After Douglas–Peucker 2.5 m | 59 713 (max 779 per route; F4 limit is 3 993) |
| Detail JSON with elevation and a ≤ 200-point profile | 2.4 MB total, median 6 KB, p95 14 KB per route |
| Same, gzip | 0.5 MB |
| Raw Overpass extract for two areas | 54 MB (relations with geometry) + 2.5 MB (way tags) |

Extrapolated to all of Slovenia (about 4–6× the pilot): detail data of about 10–15 MB uncompressed, or 2–3 MB gzip,
plus summaries under 1 MB. The generated output is small. Raw sources are the repository cost: Overpass JSON is
bulky. Committing per-route trimmed sources compressed (about 10–20 MB for Slovenia, estimate) or a pinned Geofabrik
PBF checksum keeps it manageable (DC3).

## 2. Elevation

### 2.1 Products checked (2026-12-07)

| Product | Access | Format | Result |
|---|---|---|---|
| **GURS DMV 5 m (DMV0050)**, via Javni geodetski podatki (`ipi.eprostor.gov.si`) | **No registration** (token link) | XYZ text in D96/TM (EPSG:3794), one file per map sheet, packed into 4 quadrant ZIPs (SZ 783 MB, SV about 1.3 GB, JZ about 825 MB, JV 662 MB; about 3.6 GB in total; no range requests) | **Usable.** Built 2011–14 from aerial imagery, not lidar. Stated accuracy: 1 m on open ground, 3 m under vegetation. |
| GURS 2023–25 lidar (`clss.si` viewer) | No registration. 20 downloads/day × 10 sheets of 1 km²; bulk by e-mail to GURS | Terrain model (DMR) delivered as **`.laz` points**, not a grid | Not tested. A gridding tool (PDAL/LAStools) would be a new dependency. Two areas ≈ 4 000–5 000 sheets, so it needs a bulk request. |
| ARSO lidar 2011–15 DMR1 (`gis.arso.gov.si/lidar`) | Public | XYZ text, about 25 MB/km² | **HTTP 503 on every request today** |
| EU-DEM 25 m / Mapzen (OpenTopoData public API) | 100 points/call, 1 call/s, 1 000 calls/day | API | Used as comparison |
| Copernicus GLO-30 / GLO-90 | Public AWS copy / Open-Meteo | GeoTIFF / API | Used as comparison. GLO-30 is a **surface** model (includes forest). |

Licence: the [GURS General Terms (2020)](https://www.e-prostor.gov.si/fileadmin/struktura/EGP/General_terms.pdf) put GURS
data under **CC BY 4.0**, including commercial use. The required credit names GURS, the type of data and the date.
Proposed credit: *"Geodetska uprava RS, Digitalni model višin DMV 5 m (2007–2016), CC BY 4.0"*. The `clss.si` viewer
states no licence of its own; it is assumed to be covered by the General Terms.

### 2.2 Accuracy at 27 OSM summits (model − OSM `ele`, metres)

| Set | DMV 5 m (point) | DMV 5 m (highest within 30 m) | EU-DEM 25 m | GLO-30 | GLO-90 | Mapzen |
|---|---|---|---|---|---|---|
| Julijske Alpe, 16 peaks: mean error | −3.6 | −0.7 | −71 | −46 | −88 | −45 |
| Julijske Alpe: mean absolute error / within ±15 m | 3.7 / 15 | 2.2 / **16** | 71 / **0** | 46 / 4 | 88 / 0 | 45 / 0 |
| Pohorje–Kozjak, 11 peaks: mean absolute error / within ±15 m | 1.8 / 11 | 1.3 / 11 | 7.1 / 10 | 7.6 / 9 | 8.8 / 9 | 5.8 / 10 |

Examples (DMV point / EU-DEM): Triglav 2864 m +0 / −84; Jalovec −2 / −166; Krn −1 / −120; Begunjski vrh −18 / −60
(the OSM node may be off the true top); Rogla −1 / +4.

Caveat: some OSM `ele` values may be copied from GURS maps, so the comparison is not fully independent.

### 2.3 Conclusions

- **The global 25–90 m models fail in the Alps.** None of the 16 Julian summits is within F6 V9's ±15 m on EU-DEM.
  That would leave about two thirds of the Julian candidates without a measured ascent.
- **DMV 5 m passes everywhere tested.** It fixes the problem behind D13 without lidar processing. One source can serve
  all of Slovenia: about 3.6 GB of ZIPs, about 1 GB as GeoTIFF, processed once outside the repository. Only the
  elevations sampled on the routes are committed.
- **Two adjustments to V9:**
  - compare a spot height with the highest DMV value within 15–30 m, because bilinear sampling can read a sharp
    summit 10–18 m low;
  - revisit the "> 50 m step per 25 m" artefact check beside cliffs (e.g. Škarjev rob).
- **Ascent effect is not yet measured.** On gentle routes little change is expected; EU-DEM was already within 2 % on
  Lovrenška. On alpine routes it should improve by an estimated 5–10 %. This is reasoning only: the downloaded sheets
  do not cover Lovrenška or Storžič.
- **Download volume.** DMV is only offered as whole quadrant ZIPs with no range support. To keep 27 sheets (140 MB),
  about **1 GB** was streamed from two quadrants, more than the intended "few tiles". The files are outside the
  repository (`/tmp/f6c-c0/elevation`).

## 3. Walking-time methods (D12)

### 3.1 Method

- **Sample:** 57 Slovenian one-way itineraries from Hribi.net, retrieved 2026-12-07. Only the published figures were
  used: time, length, "višinska razlika po poti" and net height difference. No text was copied.
  - 2 known routes (Lovrenška, Storžič).
  - 39 picked systematically at even positions in 7 range lists.
  - 16 picked on purpose to fill the long stratum.
  - Strata: 31 gentle / 26 alpine; 27 short (< 2 h), 14 medium, 16 long (> 4 h).
- **Excluded:** 28 itineraries — 22 with no length, 5 starting abroad and 1 wrong peak.
- **Descent:** "po poti" ascent minus the net difference (arithmetic on the published numbers).
- **Rules compared:**
  - DIN 33466: `max(h, v) + min(h, v)/2` with h = d/4, v = up/300 + down/500.
  - swisstopo: `d/4 + up/400 + down/800`.
- **PZS:** no published PZS formula was found. Excerpts of the 2025 PZS signpost guidance say sign times come from
  the maPZS tool, rounded by bands (5 min up to about 45 min, 15–30 min for 2–4 h, 30 min above 4 h). The PDF itself
  could not be opened.
- **Data:** the full table with URLs is kept with the research files. The two known routes now show 10.42 km for
  Lovrenška and 3.59 km for Storžič, a little different from the F6 record. Their times are unchanged.

### 3.2 Results (signed error, positive = model slower than published)

| Group | n | DIN 33466 median [IQR] (min/max) | swisstopo median [IQR] (min/max) |
|---|---|---|---|
| All | 57 | **+32 %** [+18, +43] (−5 / +98) | +33 % [+15, +46] (−4 / +95) |
| Gentle | 31 | +35 % [+12, +47] | +42 % [+26, +52] |
| Alpine | 26 | +29 % [+19, +38] | +22 % [+9, +35] |
| Short (< 2 h) | 27 | +37 % | +42 % |
| Medium | 14 | +34 % | +29 % |
| Long (> 4 h) | 16 | +20 % | +13 % |

Within ±25 % unscaled: 22 of 57 (DIN). Both rules are slower than the published time on 55 of 57 itineraries.

**One global factor.** The median ratio of published time to model is 0.757 for DIN.
- `0.75 × DIN 33466` puts 54 of 57 within ±25 %: median 0 %, IQR [−11, +8], gentle +2 %, alpine −3 %, range
  −28 / +50 %.
- It is the same as DIN's combination with rates of 5.33 km/h, 400 m/h up and 667 m/h down.
- swisstopo × 0.75 also gets 54 of 57, but splits by terrain (gentle +7 %, alpine −8 %).

**Caveats.**
- Published times are authors' walking times without breaks, rounded to 5 min. Rounding alone is ±12 % on a
  20-minute route.
- There is one source site, few Karavanke routes and few gentle long routes.
- The lengths are the authors' figures.
- Walkie would apply the rule per section of a smoothed profile, which can differ from a whole-route figure.

**Conclusion:** DIN 33466 is the more even rule across terrain. A single, documented global calibration of 0.75
matches Slovenian published practice. Plain DIN is about 30 % slower than that practice. These are the DC7 options
(spec §17).

## 4. Licensing

Sources checked 2026-12-07:
- OSMF Licence FAQ and its Produced Work, Substantial, Collective Database and Attribution guidelines.
- ODbL 1.0.
- The Overpass API wiki and the Geofabrik Slovenia page.
- Wikimedia's User-Agent and robot policies, and Commons' reuse guide.
- The OSMF tile usage policy.

| Topic | Finding | Consequence |
|---|---|---|
| Is the catalogue a Derivative Database? | **Yes.** It serves route geometry and tags as data that can be extracted. Under the OSMF Produced Work guideline, extractable data is a database, not a Produced Work. A country-wide extract of all hiking relations is "substantial". | ODbL applies in full to the catalogue dataset. The rendered map is a Produced Work. |
| Share-alike while the repository is private | ODbL §4.6: public use requires offering the entire derivative database, or the alteration method, free over the internet. A private repository does not remove this. Internal use is exempt (§4.5c). | DC12: publish the dataset, and optionally the build script, at a public URL under ODbL, linked in the app. |
| Collective database | Our own data (editorial texts, area polygons, Firestore user data) stays outside share-alike if it is kept separate. Data merged into OSM features is covered by share-alike. | Keep editorial fields and polygons as separate, own-licensed layers (CC BY 4.0). |
| Attribution | "© OpenStreetMap" linked to `openstreetmap.org/copyright`, visible by default on maps. It may collapse after 5 s or on interaction. A credit on route detail screens is recommended. | Matches spec §4.4. Add the credit to the Raziskuj map and the Details sources. |
| Build-time source | Overpass is for "non-substantial" use. Guidance is about 10 000 requests or < 1 GB per day. The wiki points country-sized extracts to regional dumps. In this study, the mirror and the area-filtered query failed with 502/504. | Use **Geofabrik `slovenia-latest.osm.pbf`** (about 301 MB, updated daily), pinned by date and checksum, for C1. Filter it locally. Overpass is for spot checks only. |
| Wikimedia Commons photos | Hotlinking is possible but not recommended. Use standard thumbnail widths only (non-standard widths are rate-limited since 2026). A descriptive User-Agent is required. Licence and author come from the API's `extmetadata`. | DC10: resolve metadata at build time. Mirror the reviewed thumbnails on our own static host, with attribution one tap away. Never bundle them in the app. |
| Offline map tiles (F8) | `tile.openstreetmap.org` forbids offline and bulk use by apps. Options: OpenFreeMap (offline allowed with limits, or self-hosted), Protomaps PMTiles self-hosted (a Slovenia extract on R2), or MapTiler commercial offline licences. | The catalogue must not assume tiles. A route pack holds geometry, profile, key points, stops, attribution and dataset version, plus an optional reference to a separately licensed tile pack. |

## 5. Hosting

Prices were checked on vendor pages on 2026-12-07. The Cloud Run figures come from quotes of its pricing page,
because the page itself did not load. Items marked † were not verified.

| Option | Low-traffic cost/month | Notes |
|---|---|---|
| **Google Cloud Run** (europe-west1, request billing) | **$0** within the free tier (2 M requests, 180 k vCPU-s, 360 k GiB-s) | Same GCP project as Firebase. Secret Manager for the ORS key. Cold start when scaled to zero. Up to many GiB of memory. Deploy with a Dockerfile and a GitHub Action. |
| Fly.io (Frankfurt) | About $4–8 (512 MB–1 GB) | No cold start if always on. `fly secrets`. |
| Render | Free tier sleeps after 15 min (about 1 min to wake). $7 for 512 MB. | Free tier unsuitable for an app. |
| Railway | $5 Hobby, including $5 usage | Always on. EU region †. |
| Hetzner VPS (EU) | About €5.5 | Self-managed: TLS, patches, CI. The plan was reportedly hard to order in autumn 2026 †. |
| Cloudflare Workers | Free / $5 | **128 MB per isolate.** Unsuitable for an in-memory catalogue, but a good fit for static files. |
| Static files on Cloudflare R2 / Pages, Firebase Hosting, or GCS + CDN | About $0 (R2: no egress fees, 10 GB free) | Suits a **versioned static catalogue**: index, per-route files and later offline packs. |

Size check: the measured catalogue (§1.5) is small. A whole-Slovenia summaries index is likely **under 1 MB raw, or a
few hundred KB gzip**. That changes the architecture recommendation (spec §7–§8, revised): publish the catalogue as
**versioned static files** on a CDN, and have the app filter the index on the device. The Express API keeps only
dynamic work (ORS, weather, POIs).

Recommendation:
- **Cloud Run** (europe-west1, 512 MiB–1 GiB, min-instances 0, with a budget alert) for the API.
- **Static hosting** (Firebase Hosting or R2) for the catalogue files.
- Fly.io is the fallback if cold starts hurt.

Hosting is not part of F6C. It is recorded here because the catalogue design should not depend on the developer
tunnel.
