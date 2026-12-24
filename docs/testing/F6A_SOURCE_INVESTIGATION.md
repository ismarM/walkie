# F6a — Verified-trail source investigation (evidence record)

Date: 2026-12-06. Baseline: `main` @ `9aa4254`. Scope: research only (spec [F6 §15](../product/F6_VERIFIED_GPX.md#15-f6a-investigation-findings-2026-12-06)).
No application code, catalogue data, `.env` file or dependency was changed. No trail was bundled.

## Method

- **Published itineraries** (text reference only, nothing copied): Hribi.net Lovrenc → Lovrenška jezera (pohodnik38) and
  Dom pod Storžičem → Storžič čez Škarjev rob; Turizem Bled "Ojstrica"; Marprom "Piramida". Fetched 2026-12-06.
- **OSM geometry**: Overpass (a public mirror that is no longer used, and `overpass-api.de`; `overpass-api.de` was intermittently at capacity),
  OSM base `2026-12-06T20:41:38Z`. Hiking/foot relations were searched in a bounding box around each route. Candidate
  relation members were chained in member order, reversing ways where needed, joining ends ≤ 15 m apart and never
  bridging gaps. Key points are OSM nodes/ways (peaks, huts, localities, guideposts, wetland outline).
  Distances use haversine/local-plane projection (same maths as `packages/shared/src/geo.ts`).
- **Elevation**: the line was densified to 25 m and sampled from (a) Open-Meteo Elevation API = Copernicus DEM GLO-90 (90 m),
  (b) OpenTopoData `eudem25m` = EU-DEM v1.1 (25 m). Ascent = 75 m moving-average smoothing + 10 m threshold accumulator.
  **The ORS standalone elevation endpoint could not be used**: `api.openrouteservice.org/elevation/line` returns
  `410 Deprecated HeiGIT API URL`, and the current host `api.heigit.org` serves no elevation path (404 on three variants).
  The ORS key from the main checkout was read by the script and never printed.
- Scripts and raw responses were kept outside the repository (`/tmp/f6a`). They are not evidence of current trail
  conditions. All provider calls were build-time-style research calls, not app traffic.

## Pinned OSM sources

| Relation | Version · last edit | Name | Operator / network |
|---|---|---|---|
| [16114976](https://www.openstreetmap.org/relation/16114976) | v2 · 2024-04-05 | Dom pod Storžičem – Škarjev rob – Storžič | PD Tržič · lwn |
| [15770257](https://www.openstreetmap.org/relation/15770257) | v4 · 2024-04-05 | Dom pod Storžičem – Žrelo – Storžič (negative control) | PD Tržič · lwn |
| [1675080](https://www.openstreetmap.org/relation/1675080) | v13 · 2024-04-05 | Lovrenc na Pohorju – Lovrenška jezera | — · rwn |
| [2122851](https://www.openstreetmap.org/relation/2122851) | v5 · 2024-04-05 | Rogla – Lovrenška jezera (junction check) | — · rwn |
| [17497615](https://www.openstreetmap.org/relation/17497615) | v2 · 2026-07-03 | Zaka – Ojstrica – Mala Osojnica | PD Bled · lwn |
| [14508265](https://www.openstreetmap.org/relation/14508265) | v4 · 2026-09-09 | Naravoslovna učna pot Piramida – Kalvarija | — · lwn |

Licence: © OpenStreetMap contributors, ODbL 1.0.

## Results per route

### Storžič čez Škarjev rob — geometry PASS, elevation FAIL

| Check | Result |
|---|---|
| V2 continuity | 11 ways, 1 continuous segment, 211 vertices |
| V5 length | 3 539 m vs published 3 590 m (−1.4 %) |
| V3 start | relation starts at Dom pod Storžičem; 79 m from the Hribi.net trailhead coordinate; hut 26 m from line |
| V3 end | 6 m from the Hribi.net summit coordinate; OSM peak `Storžič` (2132 m) 1 m from line |
| V4 key points | Planina Jesenje 24 m (at 248 m along); Škarjev rob ridge way 6 m (at 2 807 m along) |
| Not the Žrelo route | shares the first 400 m with the Žrelo relation, then diverges; Vrh Žrela saddle is 665 m from the line |
| Difficulty consistency | final ways tagged `sac_scale=demanding_mountain_hiking` → `alpine_hiking`, matching "zahtevna" |
| Elevation (GLO-90) | start 1 102 m, summit **2 055 m** (true 2 132), 25 m steps up to **100 m** → FAIL |
| Elevation (EU-DEM 25) | start 1 128 m, summit **2 066 m** (−66 m), ascent 933 m (−8 %) → FAIL (summit spot height) |

### Lovrenc → Lovrenška jezera — geometry PASS after trimming, elevation PASS

| Check | Result |
|---|---|
| V2 continuity | 32 ways, 1 continuous segment, 497 vertices (one 278 m vertex spacing on a straight road = not a gap) |
| V3 start | relation begins 480 m away in Gornji trg; passes the church of sv. Lovrenc (47 m, at 258 m) and the Hribi.net trailhead coordinate (15 m, at 504 m). **Trimmed at the trailhead projection.** |
| V5 length (trimmed) | 10 215 m vs 10 420 m (−2.0 %) |
| V3 end | ends on the wooden boardwalk (`surface=wood`) at the lookout tower, 8 m from the `Lovrenška jezera` wetland outline and inside its extent; **235 m** from the Hribi.net destination point, which lies inside the wetland |
| V4 key points | Vrelenk clearing 6 m (5.9 km along); Planinka plateau 28 m; Fokov kogel 133 m (the text says the path passes *under* it); Rogla path joins 276 m before the end (text: junction, turn left, ~5 min to the lakes) |
| Elevation (EU-DEM 25) | start 483 m (published 493), end 1 524 m (published 1 520); ascent **1 052 m** vs 1 050 (+0.2 %); max 25 m step 7.7 m → PASS |
| Elevation (GLO-90) | ascent 1 070 m (+1.9 %), ends 483/1 522 m → PASS |
| Noise evidence | raw per-sample ascent: 1 506 m (GLO-90) / 1 130 m (EU-DEM) → smoothing + threshold is required |

### Ojstrica — geometry PARTIAL (start unresolved), elevation FAIL

| Check | Result |
|---|---|
| Source detail | Turizem Bled: path "left of Camp Zaka"; "at the south part of Velika Zaka follow the marked path into the forest; after a few minutes it joins a wider path, turn right; follow it into a small valley until the sign to Ojstrica points right". No distance/ascent/coordinates. |
| Relation | PD Bled 17497615: first segment 731 m, continuous, ends 4 m from OSM peak `Ojstrica` (610 m); a 55 m gap lies beyond Ojstrica (towards Mala Osojnica, unused) |
| Start mismatch | the relation starts on Kidričeva cesta (asphalt) → forest road → track → path. Two OSM footpaths (126 m and 166 m) lead from ≈ 46.36089, 14.08339 (south part of Velika Zaka) into the forest and join the relation at 283 m / 126 m — consistent with the text, but which one is waymarked cannot be determined from data |
| Elevation | GLO-90 summit 542–550 m, EU-DEM 25 summit 581 m vs 610 m → FAIL |

### Piramida (Maribor) — BLOCKED

Marprom: "do razglednega vrha vodi lahka označena pot, 15–30 min" — no start, path or distance. Several marked approaches
exist. The only OSM hiking relation is the Piramida–Kalvarija educational loop (8 disconnected segments, gaps up to
604 m), a different route. No candidate can be verified against "the published trail" because none is specified.

## Hiking-time rules — verified rates

| Rule | Authoritative wording found | Rates and combination |
|---|---|---|
| swisstopo (Swiss federal office of topography) | 15 min per 1 km; +15 min per 100 m ascent; +15 min per 200 m medium-steep descent | **additive**: `d/4 + up/400 + down/800` h |
| DIN 33466 (signpost standard, as stated by DAV Sektion München & Oberland and Bergwelten; DIN text itself is paywalled) | 300 Hm up = 1 h; 500 Hm down = 1 h; 4 km level = 1 h; smaller of (vertical, horizontal) halved and added to the larger | `max(h, v) + min(h, v)/2`, `v = up/300 + down/500` |
| PZS | Signpost guidelines (2025) refer to the maPZS route tool for walking times; no formula was found publicly | unknown |

The rev. 1 spec combined swisstopo rates with the DIN combination; that hybrid has **no source** and is withdrawn.

Measured trails (one-way, as published, Standard pace, no breaks):

| Trail (measured input) | Published | swisstopo | DIN 33466 |
|---|---|---|---|
| Storžič (3.539 km, ascent 1 015 m published — DEM rejected) | 3 h 05 | 3 h 25 (+11 %) | 3 h 50 (+24 %) |
| Lovrenška (10.215 km, ↑ 1 052 / ↓ 22 m, EU-DEM) | 3 h 35 | 5 h 13 (+46 %) | 4 h 50 (+35 %) |
| Ojstrica (0.73 km, ↑ ≈ 115–135 m, summit 610 m OSM) | ≈ 20 min | ≈ 30 min (+50 %) | ≈ 32 min (+60 %) |

Both sourced rules are slower than the published times; the approved ±25 % acceptance band fails for Lovrenška and
Ojstrica under either rule. Return legs (descent the same way): Storžič 2 h 09 / 2 h 28; Lovrenška 4 h 00 / 3 h 42;
Ojstrica ≈ 21 / 22 min (swisstopo / DIN).

## Licences checked

| Data | Licence / status |
|---|---|
| OSM relations and ways | ODbL 1.0, attribution "© OpenStreetMap contributors"; bundled trail JSON is a derived database under ODbL (same as `places-si.json`) |
| Copernicus DEM GLO-90 via Open-Meteo | Copernicus free licence with attribution; Open-Meteo data CC BY 4.0, free tier non-commercial (Walkie is a non-commercial student project); attribution to Copernicus and Open-Meteo required |
| EU-DEM v1.1 via OpenTopoData | Copernicus Land Monitoring Service, free with attribution; public API rate-limited |
| GURS lidar DMR (1 m) | GURS general terms: public information, CC BY 4.0 with source attribution. The licence text on the lidar download itself (clss.si / ipi.eprostor.gov.si) was **not** confirmed; download may require registration. Not downloaded. |
| PZS cadastre / maPZS | No public reuse licence found. maPZS lets users export their own composed routes as GPX (personal use). A 2010 Geopedia rule prohibited copying. The register is kept under the 2008 government decree on mountain-trail records — a lead to raise with PZS, not a licence. |
| Hribi.net GPX / linked third-party GPX | Not used (author rights, no licence). A comment on the Lovrenška page links a private GPX; ignored. |

## PZS enquiry (draft for the user — not sent by Walkie)

> Spoštovani, smo študentski (nekomercialni) projekt Walkie, mobilni načrtovalnik pohodov po Sloveniji. Za majhen nabor
> poti (npr. Dom pod Storžičem – Škarjev rob – Storžič) bi radi prikazali preverjeno traso markirane poti. Ali je mogoče
> pridobiti dovoljenje za uporabo geometrije iz Kataster planinskih poti/PlanGIS (prikaz v aplikaciji, s priznanjem vira)?
> Zanima nas tudi, po kateri metodi maPZS izračunava čase hoje, da bi naše ocene uskladili z vašimi tablami. Hvala.

## Not verified here

Current trail condition, waymarking on the ground, lidar accuracy, the PZS time method, OSM data after the pinned
versions, and anything on a device. No live provider was used by the app.
