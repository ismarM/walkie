# Map data for the printed plan (UI3)

Roads, paths, water, forest, rock, buildings, signposts and settlement names around every catalogue route, used by
`POST /api/hikes/map-area` to draw the map pages of the exported PDF. Specification: [UI3](../../docs/product/UI3_IZVOZ_PDF.md).

- `v1/manifest.json`: format, date of the OpenStreetMap data and the list of tiles.
- `v1/13/<x>/<y>.json.gz`: one Web Mercator tile (zoom 13, about 3.4 km wide), schema `MapFeaturesSchema` in
  `packages/shared/src/print-map/contract.ts`. Coordinates are differences in 0.00001 degrees.

**Licence:** © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This folder is a
derived database under the same licence. Every exported page carries the credit.

## Making it again

Needed when the catalogue gets a new version with other routes, or to refresh the data. Do not edit the files by hand.

1. Get the Slovenia extract and the Python environment as described in [data/catalogue/README.md](../../data/catalogue/README.md).
2. `npm run printmap:prepare`. It works out which tiles the map pages of all routes need, reads them from the extract
   (`scripts/catalogue/print_map_extract.py`) and writes this folder.
3. `npm run printmap:check` (offline, part of `npm run verify`): every catalogue route has all its tiles.

The extract ends at the Slovenian border. Tiles that cross it (19 of 220) are loaded from Overpass instead. Public
servers often refuse such requests. Answers are kept in `~/.cache/walkie-catalogue/print-map`, and nothing is written
until all of them are there, so the same command can simply be run again later. `OVERPASS_URL` selects the servers.
