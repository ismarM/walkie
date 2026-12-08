# F6b-0 — Independent validation of the walking-time model (2026-12-08)

**Verdict: model `walkie-din33466` v1 (DIN 33466 × 0.75) FAILED the pre-registered validation. No ETA is shown, stored or used for catalogue trails.**
The record is committed in `packages/shared/src/route-catalogue/duration-validation-record.ts` (`verdict: 'failed'`) and a test keeps it equal to a re-evaluation of the committed reference data (fail closed, AC4).

## 1. What was validated

The frozen model of F6b spec §7.1: whole-trip time = DIN 33466 (4 km/h level, 300 m/h up, 500 m/h down, the larger of horizontal and vertical time plus half the smaller) × 0.75, rounded to 5 minutes, using the **catalogue's own measured** distance, ascent and descent (never the source's figures). Nothing was changed after any result was seen.

## 2. Protocol (fixed before any model error was computed)

- **Reference data:** published walking times for the **same itinerary** of a catalogue route, found by four research agents that were given only route names, ends and length (no model values). 68 candidate rows were collected from 16 sites (`data/catalogue/validation/research/`).
- **Match rules** (`scripts/catalogue/build-duration-reference.ts`, applied mechanically): direction start→end or loop; the route has measured elevation; the source states at least a length or an ascent (otherwise identity cannot be checked); a stated length must agree with the catalogue line within 20 % and a stated ascent within 25 %; a range is taken at its midpoint.
- **One reference per route;** a source outside hribi.net wins over hribi.net (the 57 itineraries used to fit the 0.75 factor all came from hribi.net).
- **Terrain class** by the catalogue's own ascent per km, fixed before comparing: ≥ 100 m/km alpine, else gentle.
- **Criteria** (`VALIDATION_CRITERIA`): ≥ 30 routes, ≥ 10 per class, ≥ 2 sources, median signed error within ±5 %, ≥ 80 % within ±25 %, each class biased by at most ±15 %.
- 13 rows were excluded by the rules (identity could not be checked, or a stated ascent disagreed); the reasons are listed in `duration-reference.json`.

## 3. Result

| Measure | Result | Limit | |
|---|---|---|---|
| Routes (independent) | 40 | ≥ 30 | ✓ |
| Sources | 15 sites (hribi.net and its mirrors count as one) | ≥ 2 | ✓ |
| Median signed error (model − published) | **−5.1 %** | ±5 % | ✗ |
| Within ±25 % | 82.5 % | ≥ 80 % | ✓ |
| Gentle routes (14), median error | **−15.9 %** | ±15 % | ✗ |
| Alpine routes (26), median error | 0.0 % | ±15 % | ✓ |

Both failures are small in size and share one cause: the model is **too fast on gentle, long routes**. The result is the same in both source families (hribi.net only, 24 routes: gentle −13.8 %, median −6.1 %; other sites only, 16 routes: gentle −23.8 %, median −4.6 %).
A narrow miss is still a miss: the criteria were set in advance and are not relaxed after the fact.

## 4. Reference data and per-route errors (model − published, signed)

Times are h:mm. "Published" is the source's walking time; none of the sources says whether breaks are included (assumed excluded, the usual convention).

| Route | Terrain | km | Up m | Down m | Published | Model | Error | Source |
|---|---|---|---|---|---|---|---|---|
| Soriška peč – Kačji rob | alpine | 3.3 | 330 | 0 | 2:30 | 1:10 | -53 % | hribi.net (and mirrors) |
| Vršič – Razor | alpine | 7.9 | 1264 | 281 | 5:30 | 4:20 | -21 % | hribi.net (and mirrors) |
| Zreče – Ančka – Golek | alpine | 3.5 | 373 | 11 | 1:35 | 1:15 | -21 % | hribi.net (and mirrors) |
| Vršič – Mala Mojstrovka | alpine | 2.0 | 701 | 0 | 2:15 | 1:55 | -15 % | vnaravo.si |
| Pišnica – Koča v Krnici – Špik | alpine | 9.2 | 1625 | 10 | 5:30 | 4:55 | -11 % | hribi.net (and mirrors) |
| Socka – Kislica – Špičasti vrh | alpine | 4.3 | 650 | 26 | 2:15 | 2:05 | -7 % | hribi.net (and mirrors) |
| Vršič – Slemenova špica | alpine | 2.8 | 328 | 43 | 1:15 | 1:10 | -7 % | pdkranj.si |
| Bovec – Čukla – Rombon | alpine | 5.6 | 1695 | 0 | 5:00 | 4:45 | -5 % | druzina.si |
| Vitanje – Stenica | alpine | 3.5 | 624 | 0 | 2:00 | 1:55 | -4 % | vnaravi.si |
| Mojstrana – Vrtaško Sleme | alpine | 6.1 | 1395 | 0 | 4:15 | 4:05 | -4 % | visitmojstrana.si |
| Pišnica – Kačji graben – Špik | alpine | 5.5 | 1615 | 0 | 4:40 | 4:35 | -2 % | hribi.net (and mirrors) |
| Soča – Bavški Grintavec | alpine | 5.8 | 1847 | 0 | 5:15 | 5:10 | -2 % | hribi.net (and mirrors) |
| Kal-Koritnica – Svinjak | alpine | 3.7 | 1170 | 0 | 3:15 | 3:15 | 0 % | hribi.net (and mirrors) |
| Oplotnica – Trije kralji | alpine | 7.4 | 821 | 12 | 2:45 | 2:45 | 0 % | hribi.net (and mirrors) |
| Kupljenik – Babji zob | alpine | 2.9 | 473 | 39 | 1:30 | 1:30 | 0 % | hribi.net (and mirrors) |
| Drežnica – Krn (južna) | alpine | 7.7 | 1700 | 0 | 5:00 | 5:00 | 0 % | pdkobarid.com |
| Bohinjska Bistrica – Pl. za Črno goro – Črna prst | alpine | 7.8 | 1310 | 0 | 4:00 | 4:00 | 0 % | hribi.net (and mirrors) |
| Bohinjska Bistrica – Soriška pl. | alpine | 6.9 | 751 | 0 | 2:30 | 2:30 | 0 % | hribi.net (and mirrors) |
| Rudno polje – Viševnik | alpine | 3.2 | 701 | 0 | 2:00 | 2:05 | 4 % | hribi.net (and mirrors) |
| Polje – Črna prst | alpine | 6.9 | 1308 | 0 | 3:45 | 3:55 | 4 % | hribi.net (and mirrors) |
| Trenta – Trebiščina – Prehodavci | alpine | 10.7 | 1442 | 10 | 4:15 | 4:35 | 8 % | vnaravo.si |
| Trenta – Zadnjica – Pogačnikov dom | alpine | 9.1 | 1399 | 0 | 4:00 | 4:20 | 8 % | svethribov.si |
| Kobarid – Stol | alpine | 12.4 | 1461 | 35 | 4:15 | 4:50 | 14 % | hribi.net (and mirrors) |
| Mislinja – Črni vrh | alpine | 7.8 | 951 | 0 | 2:30 | 3:05 | 23 % | td-mislinja.si |
| Podbrdo – Črna prst | alpine | 5.9 | 1324 | 0 | 3:00 | 3:50 | 28 % | pdpodbrdo.si |
| Gozdna učna pot Kozlov rob | alpine | 1.8 | 202 | 0 | 0:30 | 0:40 | 33 % | hribi.net (and mirrors) |
| Zlatorogova pravljična pot | gentle | 2.4 | 0 | 0 | 1:00 | 0:25 | -58 % | bohinj.si |
| Škratova pot | gentle | 3.7 | 105 | 97 | 1:30 | 0:55 | -39 % | druzinski-izleti.si |
| Dom na Paškem Kozjaku – Basališče | gentle | 4.3 | 369 | 63 | 2:00 | 1:25 | -29 % | hribi.net (and mirrors) |
| Zgornja Polskava – Ruška koča | gentle | 14.7 | 960 | 12 | 5:30 | 4:00 | -27 % | pdpohorje.si |
| Mislinja – Rogla | gentle | 12.6 | 928 | 41 | 4:30 | 3:35 | -20 % | pohorje-slovenija.si |
| Oplotnica – Brinjeva gora | gentle | 4.6 | 268 | 32 | 1:30 | 1:15 | -17 % | hribi.net (and mirrors) |
| Zreče – Bork – Golek | gentle | 3.8 | 362 | 0 | 1:30 | 1:15 | -17 % | hribi.net (and mirrors) |
| Šmartno – Ruška koča | gentle | 7.8 | 579 | 115 | 2:45 | 2:20 | -15 % | hribi.net (and mirrors) |
| Fram – Areh | gentle | 12.6 | 924 | 0 | 4:00 | 3:30 | -13 % | hribi.net (and mirrors) |
| Zreče – Golek | gentle | 3.7 | 358 | 0 | 1:25 | 1:15 | -12 % | hribi.net (and mirrors) |
| Vitanje – Rogla | gentle | 11.0 | 1028 | 0 | 4:00 | 3:35 | -10 % | rogla-pohorje.si |
| Jelovec – Žavcarjev vrh | gentle | 7.2 | 634 | 0 | 2:25 | 2:15 | -7 % | hribi.net (and mirrors) |
| Mislinja – Črepič – Fričev vrh | gentle | 4.5 | 360 | 91 | 1:35 | 1:30 | -5 % | hribi.net (and mirrors) |
| Vuzenica – Kremžarjev vrh | gentle | 11.7 | 909 | 77 | 3:30 | 3:30 | 0 % | pohorje-slovenija.si |

## 5. Investigation of the failure and of alternatives (diagnostic only)

These numbers are **not a validation**: any candidate fitted or chosen on these 40 routes needs a fresh independent set. Leave-one-out cross-validation (LOO) is used so a candidate is at least not scored on a row it was fitted on.

| Candidate | Median error (LOO) | Within ±25 % | Gentle | Alpine | Median absolute error |
|---|---|---|---|---|---|
| **v1 DIN × 0.75 (frozen)** | −5.1 % | 82.5 % | −15.9 % | 0.0 % | 9.4 % |
| DIN × k (single factor refitted) | 0.0 % | 85.0 % | −10.1 % | +5.9 % | 8.0 % |
| swisstopo (d/4 + up/400 + down/800) × k | 0.0 % | 82.5 % | +1.5 % | −1.7 % | 10.5 % |
| Additive model a·km + b·up + c·down (grid-fitted) | 0.0 % | 82.5 % | −1.5 % | +1.7 % | 6.8 % |
| DIN with 3.5 km/h on the flat, vertical × 0.75 | +6.3 % | 82.5 % | +8.1 % | +5.9 % | 11.1 % |

What the evidence says:
1. The **vertical part of DIN × 0.75 is right** (alpine routes: median 0 %, 26 routes, both source families). The **flat part is too fast**: 5.3 km/h after calibration on gentle forest roads and ridges (Pohorje) where published times imply about 4 km/h.
2. A single refitted factor does not fix it (gentle −10 %, alpine +6 %): the error is a **shape** problem, not a scale problem.
3. Additive models (swisstopo-type, or a fitted Naismith-type) remove the terrain split in LOO and are the most promising v2 candidates. This is a hypothesis from 40 routes, not a result.
4. Weak points of the data itself: the two educational loops (Zlatorogova pravljična pot −58 %, Škratova pot −39 %) carry loose published times ("an hour or a whole day"; "60–120 min") and Soriška peč – Kačji rob (−53 %) has a published time that looks long for 3.3 km. Without these three rows v1 would show median −4.2 % and gentle −13.8 %: **still failing**, so the failure is not an artefact of three rows. (Removing them is shown only for transparency; the verdict stands on all 40.)
5. The earlier source study (F6C_SOURCE_STUDY §3) fitted 0.75 on 57 hribi.net itineraries using the **authors' own** lengths and ascents, and found gentle +2 %. On measured OSM lines the gentle result is −16 %. Authors' round figures and measured lines differ, so a model must be validated the way the app uses it: on measured lines. That is what this set does.

## 6. Consequence and next step

- Catalogue trail plans ship **without ETAs, weather timeline or time-based packing rules** until a model passes. Nothing is invented; no manual duration entry is offered (decision of 2026-12-08).
- Next: freeze a v2 candidate (the additive family above, parameters chosen on **these 40 routes as development data**) and validate it on a **new** set of ≥ 30 catalogue routes with published times that were not in this set, in two or more sources, ideally including own field recordings (optional) and PZS signpost times (maPZS pages are rendered by JavaScript and could not be read automatically; their times appeared only in search snippets and were not used).
- A new model version changes fingerprints, so existing schedules, forecasts and advice would be outdated with the existing "outdated" states.

## 6b. Round 2: freezing a v2 candidate and collecting a fresh set (2026-12-08, later)

**Candidate chosen on the 40 development routes only** (`scripts/catalogue/fit-duration-v2.ts` → `data/catalogue/validation/v2-candidate.json`, committed before any fresh row existed):
additive `t = 12 min/km + 12 min per 100 m ascent + 5 min per 100 m descent`, rounded to 5 min (5 km/h flat, 500 m/h up, 1200 m/h down). The grid was bounded by the published models (flat 12–18 min/km,
ascent 7.5–15, descent 0–7.5 min/100 m): an unbounded fit chose a physically implausible 6 km/h on the flat and was rejected. On the development routes (not a result): median 0.0 %, gentle +0.8 %, alpine −0.1 %,
leave-one-out median absolute error 9.0 %. The code is `additiveDurationSeconds` (`ADDITIVE_V2`); **nothing in the app uses it**.

**Fresh set.** Only routes that never appeared in any earlier research row were eligible: 64 of the 118 catalogue routes had measured elevation and no earlier row. Four research agents searched for a published author's time per route
(PZS, mountain clubs, tourism boards, vnaravi.si, outdoor sites, hribi.net and its mirrors), under the same match rules as §2 (stated length within 20 %, ascent within 25 %, start-to-end or loop, one row per route, a non-hribi.net source preferred) and one added rule:
a time that had to be **added up from legs** is not a published total and is excluded. Rows: `data/catalogue/validation/research-v2/fresh-*.json`; assembled by `build-duration-reference.ts --fresh` into `duration-reference-fresh.json`.

**Yield: 16 routes** (5 gentle, 11 alpine) from 21 rows; 48 of the 64 routes had no matching published time at all (local circular and educational paths, short connections, sections of long itineraries). Of the 16, **15 are hribi.net mirrors (one source family)**
and 1 is a tourist board. The gate needs ≥ 30 routes, ≥ 10 per terrain class and ≥ 2 sources: **it cannot be met from the current catalogue, so the verdict is `insufficient-data`** and ETAs stay off. The thresholds were not changed.

Preliminary readout, **not a validation** (n = 16, gentle n = 5, dominated by one source family, one row of doubtful identity):

| Model | Median | Within ±25 % | Gentle (n = 5) | Alpine (n = 11) |
|---|---|---|---|---|
| v1 DIN × 0.75 | −7.3 % | 75 % | +3.7 % | −7.4 % |
| v2 additive (frozen) | +2.4 % | 69 % | +22.2 % | −3.7 % |

Neither model clearly wins and the sample cannot separate them: v2's gentle result is driven by three rows (Bresternica – Žavcarjev vrh +80 %, whose page's start point is doubtful; Dravograd – Šteharski vrh +22 %; Mislinja – Završe +29 %), v1's alpine result by long, steep routes. **The earlier hypothesis (additive models fix the gentle bias) is not confirmed by this data**; it is not refuted either.
Reproduce: `npm run catalogue:validate-duration -- --fresh --model walkie-additive` (and `walkie-din33466`). `--write` refuses anything but v1 on the development set.

**(Round 2 conclusion; round 3 below changed the outcome.) What would unblock a verdict:** (a) own field recordings, (b) PZS signpost times with written permission, (c) a catalogue release with more routes that have well-documented published times (data pipeline, a separate approval),
or (d) a second, independent human check of published times for popular routes. Until one of these gives ≥ 30 fresh routes in ≥ 2 source families, no model can be validated.

## 6c. Round 3: routes beyond the catalogue (protocol fixed before any time was looked up)

**Why:** the published catalogue has only 118 routes and round 2 reached 16 usable ones. Round 3 widens the pool with OSM hiking relations that are **not published** (catalogue editorial checks are not needed to validate a time model), for northern Slovenia where the GURS DMV 5 m terrain model exists.

**Geometry and numbers.** `osm_extract.py` (box 13.30–16.65 E, 45.95–46.90 N) from the same pinned Geofabrik PBF (osmBase 2026-12-06), then `scripts/catalogue/validation-pool.ts`: the catalogue's own assembly, 25 m densification, DMV sampling, smoothing and 10 m-threshold ascent/descent. Exclusions are counted in `pool-ext/pool.json`:
1 758 relations → 688 usable lines (118 already published; 253 branching, 212 incomplete, 141 unnamed, 94 outside 1–35 km, 91 outside the DEM, 39 gaps, 37 restricted, 28 outside Slovenia, 26 via ferrata, 16 road walks, 7 duplicates of a catalogue or pool route, 5 self-overlap, 3 non-hiking networks).
**Independence from the development set:** a line that overlaps a catalogue route by ≥ 80 % both ways within 25 m is dropped, and no relation that had an earlier research row is eligible.

**Sample (fixed seed `f6b-0c-sample`, before any search):** from the 524 pool routes named "A – B" (≥ 1.5 km, not an "učna pot"), 80 alpine (≥ 100 m/km) and 80 gentle were drawn at random. Ten research agents searched each chunk of 16 under the §2 match rules (stated length within 20 %, ascent within 25 %, a source must state a length or an ascent, one reference per route, non-hribi.net preferred, no computed or summed times) and recorded which end the published time starts at (`startsAt`); a time whose direction could not be established is excluded, never guessed. The reverse direction swaps ascent and descent.

**Decision rule (pre-registered):**
1. The fresh set is `fresh-*.json` (catalogue routes, round 2) plus `ext-*.json` (pool routes), assembled by `build-duration-reference.ts --fresh`.
2. **Only the frozen v2 is eligible.** v1 already failed its own gate, so a lucky pass on a second set would be a repeated test; it is reported for information only.
3. The acceptance criteria are unchanged (≥ 30 routes, ≥ 10 per terrain class, ≥ 2 source families, median ±5 %, ≥ 80 % within ±25 %, each class within ±15 %). No parameter of v2 changes after the fresh data is seen. A fail means v2 stays off and any v3 needs a third set.
4. Reported as well, not gating: errors per terrain and per source family, the largest outliers with their provenance, a bootstrap interval of the median, and the same readout without any hribi.net mirror.

### 6c.1 Result of round 3 (2026-12-08)

**Data.** 10 agents searched 160 sampled pool routes (112 chunk rows in `ext-*.json`, of which 104 usable files rows) plus the 16 catalogue routes of round 2. 114 rows → **91 routes** after the fixed match rules (33 gentle, 58 alpine), 16 rows excluded with reasons in `duration-reference-fresh.json`
(7 stated-ascent mismatches, 5 sources stating neither length nor ascent, 2 other variants, 1 unknown direction, 1 summed time). Provenance per row: source name, exact URL, retrieval date, licence ("facts only, no text or data reproduced"), identity note, cross-checks (7 routes have a second source).
Sources: hribi.net and its mirrors (hike.uno) 80 routes, plus visitsavinjska.com, sloveniahiking.rocks (2 each), visitmojstrana.si, visitpolhovgradec.si, lepote-slovenije.si, rtvslo.si, visitljubljana.com, ich-geh-wandern.de and maPZS (1 each).
Not used: computed or auto-estimated times (iso-maps, Komoot), leg sums, pages that copy another. Duplicates: lines overlapping a catalogue route are excluded by geometry; a test asserts the fresh set shares no route id with the development set.

**Gate on the pre-registered set (frozen v2, unchanged parameters): `validated`.**

| Criterion | Limit | v2 result |
|---|---|---|
| Routes / gentle / alpine / source names | ≥ 30 / ≥ 10 / ≥ 10 / ≥ 2 | 91 / 33 / 58 / 10 |
| Median signed error | within ±5 % | **+4.8 %** |
| Within ±25 % | ≥ 80 % | 83.5 % |
| Gentle / alpine median | within ±15 % | +8.3 % / +1.4 % |

**What the margin looks like (descriptive, not gating; `scripts/catalogue/analyse-duration-validation.ts`, seeded bootstrap):**

| | n | Median | 95 % interval of the median | Within ±15 % | Within ±25 % | Median abs. error |
|---|---|---|---|---|---|---|
| v2, all | 91 | +4.8 % | 0 … +10 % | 58 % | 84 % | 11.1 % |
| v2, gentle | 33 | +8.3 % | 0 … +18.6 % | 58 % | 82 % | 11.1 % |
| v2, alpine | 58 | +1.4 % | −3.7 … +9.2 % | 59 % | 85 % | 11.5 % |
| v2, hribi.net family | 80 | +5.9 % | 0 … +11.1 % | 58 % | 85 % | 11.1 % |
| v2, other sources | 11 | +2.8 % | −11.1 … +30 % | 64 % | 73 % | 12.5 % |
| v2, < 3 km / 3–8 km / > 8 km | 23 / 58 / 10 | 0 % / +7.9 % / +10.3 % | | 65 / 59 / 40 % | 87 / 83 / 80 % | 8.3 / 11.1 / 18.7 % |
| v1 (information only), all | 91 | −3.8 % | −7.1 … 0 % | 66 % | 89 % | 10.5 % |
| v1, gentle / alpine | 33 / 58 | −8.3 % / 0.0 % | | | | |

Largest v2 outliers: Bresternica – Žavcarjev vrh +80 % (the page's start is doubtful), Šentjur – Rifnik +67 %, Ljubno – Sv. Primož +50 %, Oplotnica – Brinjeva gora −44 %, Nemilje – Sv. Mohor +44 %, Suhadolnik – Kokrska Kočna −33 %.

**Fragility, stated plainly.**
1. The median passes by 0.2 percentage points and its interval reaches +10 %: the pass is real under the pre-registered rule but **not comfortable**.
2. On the 75 new pool routes alone the same v2 gives +5.6 % and would **fail** the median limit; the 16 catalogue routes lift it under. On the 58 rows without a doubt flag it is 0.0 % and passes. v1 passes on all 91 (−3.8 %) although it failed the development set (−5.1 %): both models bracket the truth, v1 about 4 % short, v2 about 5 % long.
3. 80 of 91 routes come from one site family; the 11 routes from other sources are too few to judge them separately (the interval is −11 … +30 %).
4. v2 is systematically slow on gentle terrain (+8 %), i.e. cautious: for planning a day and daylight an overestimate is the safer side, but it is still a bias.
5. Published times are authors' own, rounded, and may or may not include breaks; the sources do not say.

**Decision.** The rule was fixed before any time was looked up (§6c) and v2 satisfies it, so v2 is **recorded as validated** (`duration-validation-record.ts`: `walkie-additive` v2, 91 routes, SHA-256 of the reference file; a test recomputes it) and automatic ETAs, weather along the trail and time-based packing rules are enabled for catalogue trails.
The thresholds were not weakened and v2's parameters were not touched after seeing the fresh data. Because the margin is thin, the app states the accuracy in the trail workspace ("v 8 od 10 primerov znotraj ±25 %, v povprečju okoli +5 % počasnejša, preverjanje večinoma iz enega vira"), labels all times "≈" and keeps the existing "Približna ocena" disclosure.
Switching ETAs off again is a one-line record change (`--write` with a failing set, or edit the verdict) and the UI already has the fail-closed state (tested).

**What would make this solid (recommended, none done):** a further ≥ 30 routes from sources other than hribi.net (PZS signpost times with permission, tourism boards, own recordings), after which the same gate is re-run on the union; and a v3 only on a third, untouched set.

## 7. Limitations

- The list of the 57 fitting itineraries was not retained, so overlap with hribi.net rows cannot be excluded (probability small: 57 of thousands, and these are OSM relations); the sensitivity analysis above shows the result does not depend on hribi.net.
- Matches rely on start, end and stated length/ascent; some pages state only an ascent. No match was confirmed on the ground.
- 40 routes cover 2 areas (Julijske Alpe and Pohorje–Kozjak); the Karavanke and Kamniško-Savinjske Alpe are not in the catalogue yet.
- Published times are rounded by their authors (5 minutes or more), which alone is ±12 % on a 20-minute route.
