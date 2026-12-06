# places-si.json — Slovenian hiking gazetteer (F5S)

Local place index searched by `POST /api/places/search` before any remote provider.

- **Content:** named OpenStreetMap features inside Slovenia: peaks, alpine/wilderness huts and named shelters, passes and saddles, lakes,
  localities and trailheads. Row format: `[osmId, name, kind, latitude, longitude, elevationMeters|null, altNames[]]`.
- **Source and licence:** © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The attribution is shown in
  the app wherever results appear. This file is a derived database: if it is redistributed it must stay under ODbL with attribution.
- **Generation:** `node scripts/build-places-dataset.mjs <dir-with-overpass-json> apps/api/data/places-si.json`. The raw files are Overpass
  results (`out center tags;`) for `natural=peak`, `tourism=alpine_hut|wilderness_hut`, `amenity=shelter` with `shelter_type` basic_hut /
  weather_shelter / lean_to, `natural=saddle`, `mountain_pass=yes`, `natural=water`+`water=lake`, `highway=trailhead`, `place=locality`, all
  with `name`, restricted to `area:3600218657` (Slovenia); peaks are fetched in lat/lon bands because one query times out.
- **Snapshot:** see `osmBaseTimestamp` in the file. Regenerate manually and review the diff; the order is stable.
- **Known gaps:** incomplete OSM tagging (some huts, hamlets and trailheads are missing) and no municipality context. The ORS geocoder
  fills part of this; see `docs/testing/LOCATION_SEARCH_VERIFICATION.md`.
