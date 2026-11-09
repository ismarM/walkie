# Provider contract review — 2026-11-09

Reviewed official [Open-Meteo forecast documentation](https://open-meteo.com/en/docs):
daily maximum temperature, precipitation probability and wind speed; explicit
Europe/Ljubljana timezone, celsius/kmh units and start/end calendar dates. Walkie's
seven-day window is its approved product policy, even though the provider offers
longer horizons. Requests specify a single selected day per representative point.
Grid-cell coordinates may differ; displayed sample coordinates are requested points.

Reviewed the Overpass manual's [polyline around filter](https://dev.overpass-api.de/overpass-doc/en/full_data/polygon.html)
and [output formats](https://dev.overpass-api.de/overpass-doc/en/targets/formats.html).
Use latitude/longitude polyline pairs with around:500, nwr tag unions and out center.
Centers are bounding-box centers rather than verified entrance coordinates.
Local tangent-plane distance filtering is an approximation appropriate to the
Slovenia corridor, with boundary tests; it does not establish trail accessibility.

No live-provider data was used in automated tests. Network availability and physical
map rendering remain separate manual acceptance checks.
