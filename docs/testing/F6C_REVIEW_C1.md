# F6C C1 — review of the seeded samples (2026-12-07)

**Result: no batch is signed. All 118 routes stay `unreviewed`. No route is marked as individually verified.**

The spec (§5.4) asks a *named person* to open each sampled route on a map and confirm that the line follows marked
paths, that start and end make sense, that the name matches and that the figures are sane. That person does not exist
in this session, and an AI-assisted desk check is not that sign-off, so `data/catalogue/reviews/` stays empty and the
build keeps both batches `pending`. What follows is the desk check an assistant could do **without a map**, recorded
honestly so that the human reviewer starts from it and is not misled by it.

## What was checked, and how

For each of the 13 sampled routes (seed `f6c-c1`, 7 in Julijske Alpe, 6 in Pohorje–Kozjak; the draw is unchanged by the
rebuild) the committed route file, its source record and the **live OSM API** were read (`scripts/…` one-off, not committed):

| Check | Method | Could it be done without a map? |
|---|---|---|
| Relation still exists, same version and name as committed | OpenStreetMap API, 13 requests | yes |
| Member ways are marked/maintained paths, not motorways or private | `highway` and `sac_scale` of each member way | partly (tags, not the ground) |
| Start is reachable, end is a real destination | gateway evidence in the source record | yes |
| Direction matches the name (ascent under an ascent's name) | start and end elevation from the profile | yes (10 of 11 with elevation) |
| Figures sane | ascent/distance, steepest 25 m step, DMV vs OSM `ele` of the summit | yes |
| Line follows the real path, crosses no water or fence, no closed section | looking at a map | **no — still to do** |

## Findings

| Route | Result of the desk check | Notes |
|---|---|---|
| osm-r16124723 Log – Mangartska pl. – Mangartsko sedlo | structurally fine, **no elevation** | 7.6 km, 12 of 29 member ways are `tertiary` road and 3 `secondary`; it is largely the Mangart road. Below the 25 % "major road" limit, so it passes, but a human should decide whether it is a hike. DMV has no data for 52 of 672 points (border), so no ascent or time is shown |
| osm-r16667332 Vršič – Slemenova špica | fine | 1615 m → 1904 m, summit DMV 1907 m vs OSM 1911 m |
| osm-r17497340 Kupljenik – Babji zob | fine | destination is a viewpoint (a stamp point), no summit `ele` to compare |
| osm-r18045560 Poljubinske Ravne – Kobilja glava | fine | summit 1474.7 m vs 1475 m |
| osm-r18965635 Bavšica – Kanja – Bavški Grintavec | fine, **extreme** | T6, 1636 m up in 5.1 km (average 32 %, 19 steps steeper than 60 % at 25 m sampling). Elevation agrees with the summit (2347.1 m vs 2347 m). A human should confirm that a route this steep belongs in a general catalogue; the app demotes `very-demanding` routes for beginners |
| osm-r19118862 Soriška peč – Kačji rob | fine | DMV 1544 m vs OSM 1552 m (8 m, inside the 15 m limit) |
| osm-r19169575 Jasna – Bedančev dom – Ciprnik | fine | three summit heights agree within 6 m |
| osm-r215548 Skomarje – Rogla | fine | ends at the resort place Rogla, not a summit; difficulty `unknown` (not tagged) |
| osm-r1671436 Mislinja – Rogla | fine | 48 member ways including one `primary` way; difficulty `unknown` |
| osm-r2864621 Dravograd – Goriški vrh – Košenjak | structurally fine, **no elevation**, road-heavy | 50 member ways: 11 `service`, 7 `residential`, 2 `primary`. DMV has no data for 16 of 601 points in one gap longer than the 100 m the build will interpolate |
| osm-r14098002 Čebelarska pot | fine | an educational loop in Ruše, 2.6 km |
| osm-r17324956 Vitanje – Stenica | fine | starts on `living_street`/`footway` in the village |
| osm-r19337785 Paka – Paški Kozjak – Špik | fine | summit 1105.6 m vs OSM 1108 m |

All 13 relations are unchanged in OSM (same version and name). No sampled route failed in a way an automated check
could have caught; therefore the batch rule "fix the check and rebuild" had no trigger from this sample. **That is not a pass.**

## What the desk check does not establish

- That a line follows the real path, is open, passable or safe.
- That road-heavy routes (Mangart, Dravograd) are acceptable hikes: a human decision.
- That routes outside the sample are good: the sample bounds the batch's error rate only when a person signs it.

## Defects found by reading the full output (not only the sample)

These were fixed in this follow-up because the output was inspected route by route, and are covered by tests:

| Defect | Cause | Fix |
|---|---|---|
| `Stara Fužina – Pl. Blatce` was published as a descent | the village centre is far from the trail end, so the name vote saw nothing | the name vote now also looks for a named place within 600 m. This route is now **rejected** (`end-not-destination`) because the end ("Pl. Blatce", an alp) is not an OSM feature |
| Three more routes were mis-oriented and labelled with a church as destination: `Stara Fužina – Korita Mostnice – Dom na Vojah`, `Kr. Gora – Jasna`, `Via Alpina Purple A2` | same cause | rejected, not "repaired" (their published start and destination were the wrong way round) |
| Four fragments `Pot kurirjev in vezistov NOV Slovenije (OSM id)` were published under a relation id | long-distance sections without a named start and end | new rejection `long-distance-fragment` (check C4) |

Net effect: 124 → **118 published** (Julijske Alpe 66, Pohorje–Kozjak 52), each loss documented in `rejections.json`.
Long-distance stages and educational paths stay **only when they stand alone as a hike** (named ends, or a loop):
Juliana Trail Stage 6, Alpe Adria Trail E26 and eight educational or themed paths remain (`Učna pot Mrzli studenec`, `Gozdna učna pot Kozlov rob`, `Naravoslovna učna pot Kebelj`, `Rozkina gozdna učna pot`, `Krožna pot na grad`, `Čebelarska pot`, and two `Pot kurirjev …` stages that have named ends). Two `Uršlja gora` relations changed from `duplicate` to `outside-batch-area` only because the fragment they duplicated is now rejected.

## To sign off (human)

Open each OpenStreetMap relation link in `catalogue/v1/<version>/review-<batch>.md`, look at the line on a map with the
waymarked-trail layer, then create `data/catalogue/reviews/<batch>.json` as shown in the sheet with your own name.
A sign-off whose sample differs from the sample the build would draw is ignored on purpose.
