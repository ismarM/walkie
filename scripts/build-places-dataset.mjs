// F5S: builds apps/api/data/places-si.json (the local hiking gazetteer) from raw Overpass JSON files.
// Not part of the runtime. Usage: node scripts/build-places-dataset.mjs <dir-with-overpass-json> [out.json]
// The raw files come from Overpass queries restricted to Slovenia (area:3600218657), one query per category
// (peaks must be fetched in latitude/longitude bands because one query times out). See
// docs/testing/LOCATION_SEARCH_VERIFICATION.md (S2) for the exact queries. Data © OpenStreetMap contributors (ODbL).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [dir, out = 'apps/api/data/places-si.json'] = process.argv.slice(2);
if (!dir) { console.error('Usage: node scripts/build-places-dataset.mjs <dir> [out.json]'); process.exit(1); }

/** Kind per OSM tags; first match wins. Mirrors PlaceKind in packages/shared/src/places.ts. */
function kindOf(tags) {
  if (tags.natural === 'peak') return 'peak';
  if (tags.tourism === 'alpine_hut' || tags.tourism === 'wilderness_hut' || tags.amenity === 'shelter') return 'hut';
  if (tags.highway === 'trailhead') return 'trailhead';
  if (tags.natural === 'saddle' || tags.mountain_pass === 'yes') return 'pass';
  if (tags.natural === 'water' && tags.water === 'lake') return 'lake';
  if (tags.place === 'locality') return 'place';
  return null;
}
const bounds = {minLat: 45.3, maxLat: 46.95, minLon: 13.3, maxLon: 16.7};
const seen = new Map();
let base = null;
for (const file of readdirSync(dir).filter(name => name.endsWith('.json')).sort()) {
  const json = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  base = [base, json.osm3s?.timestamp_osm_base].filter(Boolean).sort().at(-1) ?? base;
  for (const element of json.elements ?? []) {
    const tags = element.tags ?? {};
    const kind = kindOf(tags);
    const lat = element.lat ?? element.center?.lat, lon = element.lon ?? element.center?.lon;
    const name = (tags['name:sl'] ?? tags.name ?? '').trim();
    if (!kind || !name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < bounds.minLat || lat > bounds.maxLat || lon < bounds.minLon || lon > bounds.maxLon) continue;
    const ele = Number(String(tags.ele ?? '').replace(',', '.').replace(/[^0-9.]/g, ''));
    const elevation = Number.isFinite(ele) && ele > 0 && ele <= 3000 ? Math.round(ele) : null;
    const alt = [tags.alt_name, tags.int_name, tags['name:de'], tags['name:en'], tags.name !== name ? tags.name : null]
      .flatMap(value => (value ?? '').split(';')).map(value => value.trim()).filter(value => value && value !== name).slice(0, 3);
    seen.set(`${element.type}/${element.id}`, [name, kind, Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, elevation, [...new Set(alt)]]);
  }
}
// Stable order so regenerating gives a reviewable diff.
const entries = [...seen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, value]) => [id, ...value]);
const counts = {};
for (const entry of entries) counts[entry[2]] = (counts[entry[2]] ?? 0) + 1;
mkdirSync(dirname(out), {recursive: true});
// Row: [osmId, name, kind, lat, lon, elevationMeters|null, altNames[]]
writeFileSync(out, JSON.stringify({license: 'ODbL 1.0; © OpenStreetMap contributors', source: 'OpenStreetMap via Overpass',
  osmBaseTimestamp: base, rows: entries}) + '\n');
console.log(JSON.stringify({entries: entries.length, counts, osmBaseTimestamp: base}));
