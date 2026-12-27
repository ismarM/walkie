// UI3: roads, paths and signposts for the printed map of every catalogue route (docs/product/UI3_IZVOZ_PDF.md §3.4)
// and of the verified trails of the photo routes (UI5 §4).
//   npx tsx scripts/build-print-map.ts prepare   manual: pinned Slovenia extract (+ Overpass for tiles that cross the border)
//   npx tsx scripts/build-print-map.ts check     offline, part of `npm run verify`: every catalogue route has its data
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { FEATURE_TILE_ZOOM, MapFeaturesSchema, extractFeatures, layoutSheets, tileFeatures, tileFrame, tilesInFrame, type LngLat, type MapFeatures, type OsmElement, type TileXY } from '../packages/shared/src';
import { VERIFIED_TRAILS } from '../packages/shared/src/trail/registry';
import { fetchMapElements } from '../apps/api/src/print-map/overpass';

const ROOT = join(__dirname, '..');
const OUT = join(ROOT, 'catalogue/print-map/v1');
const CACHE = process.env.WALKIE_CATALOGUE_CACHE ?? join(homedir(), '.cache/walkie-catalogue');
const PBF = join(CACHE, 'osm/slovenia-latest.osm.pbf');
const POLY = join(CACHE, 'osm/slovenia.poly');
const WORK = join(CACHE, 'print-map');
type Manifest = {format: 1; zoom: number; osmBase: string; attribution: string; licence: {name: string; url: string}; tiles: string[]; borderTiles: {osmBase: string; tiles: string[]}};
const keyOf = ({x, y}: TileXY) => `${x}/${y}`;
const read = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

function catalogueTiles(): Map<string, string[]> {
  const version = read<{catalogueVersion: string}>(join(ROOT, 'catalogue/v1/manifest.json')).catalogueVersion;
  const dir = join(ROOT, 'catalogue/v1', version, 'routes'), tiles = new Map<string, string[]>();
  type Route = {id: string; geometry: {coordinates: readonly (readonly [number, number, (number | null)?])[]}};
  const routes = [...readdirSync(dir).sort().map(file => read<Route>(join(dir, file))), ...Object.values(VERIFIED_TRAILS).map((trail): Route => ({id: trail.routeId, geometry: trail.geometry}))];
  for (const route of routes) {
    const line = route.geometry.coordinates.map(([lon, lat]): LngLat => [lon, lat]);
    const {sheets, reducedScale} = layoutSheets(line);
    if (!sheets.length || reducedScale) throw new Error(`${route.id}: needs more map pages than allowed`);
    for (const tile of sheets.flatMap(sheet => tilesInFrame(sheet.frame, FEATURE_TILE_ZOOM))) tiles.set(keyOf(tile), [...new Set([...tiles.get(keyOf(tile)) ?? [], route.id])]);
  }
  return new Map([...tiles].sort(([a], [b]) => a.localeCompare(b, 'en', {numeric: true})));
}
const parse = (key: string): TileXY => { const [x, y] = key.split('/').map(Number); return {x: x!, y: y!}; };

/** Tiles that reach outside the area of the Slovenia extract, where it has no data. */
function crossesBorder(polygon: LngLat[], key: string) {
  const {west, east, south, north} = tileFrame(parse(key), FEATURE_TILE_ZOOM);
  const inside = (x: number, y: number) => polygon.reduce((odd, [ax, ay], i) => {
    const [bx, by] = polygon[(i + polygon.length - 1) % polygon.length]!;
    return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd; }, false);
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) if (!inside(west + (east - west) * i / 20, south + (north - south) * j / 20)) return true;
  return false;
}
/** Neighbouring tiles are asked for together, at most 3 × 3 at a time. */
function groups(keys: string[]) {
  const result = new Map<string, TileXY[]>();
  for (const tile of keys.map(parse)) { const id = `${Math.floor(tile.x / 3)}/${Math.floor(tile.y / 3)}`; result.set(id, [...result.get(id) ?? [], tile]); }
  return [...result.values()];
}

async function prepare() {
  mkdirSync(WORK, {recursive: true});
  const keys = [...catalogueTiles().keys()];
  if (!existsSync(POLY)) {
    const response = await fetch('https://download.geofabrik.de/europe/slovenia/slovenia.poly', {headers: {'User-Agent': 'walkie-catalogue-build/0.1 (student project)'}});
    if (!response.ok) throw new Error(`slovenia.poly: HTTP ${response.status}`);
    writeFileSync(POLY, await response.text());
  }
  const polygon = readFileSync(POLY, 'utf8').split('\n').flatMap(line => { const n = line.trim().split(/\s+/).map(Number); return n.length === 2 && n.every(Number.isFinite) ? [[n[0]!, n[1]!] as LngLat] : []; });
  const border = keys.filter(key => crossesBorder(polygon, key)), inner = keys.filter(key => !border.includes(key));
  console.log(`${keys.length} tiles, ${border.length} cross the border of the extract`);

  const boxes = join(WORK, 'boxes.json'), elementsFile = join(WORK, 'elements.json.gz');
  const boxesOf = inner.map(key => { const f = tileFrame(parse(key), FEATURE_TILE_ZOOM); return [f.west, f.south, f.east, f.north]; }), wanted = JSON.stringify(boxesOf);
  // The extraction takes minutes; it is repeated only when new areas are needed or the pinned extract changes.
  const extracted = new Set(existsSync(boxes) ? read<number[][]>(boxes).map(String) : []);
  const done = existsSync(elementsFile) && boxesOf.every(box => extracted.has(String(box))) && statSync(elementsFile).mtimeMs > statSync(PBF).mtimeMs;
  if (!done) {
    writeFileSync(boxes, wanted);
    const python = join(ROOT, '.venv-catalogue/bin/python');
    const run = spawnSync(existsSync(python) ? python : 'python3', [join(__dirname, 'catalogue/print_map_extract.py'), '--pbf', PBF, '--boxes', boxes, '--out', elementsFile], {stdio: 'inherit'});
    if (run.status !== 0) { rmSync(elementsFile, {force: true}); throw new Error('print_map_extract.py failed (is pyosmium installed? see data/catalogue/README.md)'); }
  }
  const extract = JSON.parse(gunzipSync(readFileSync(elementsFile)).toString('utf8')) as {osmBase: string; elements: OsmElement[]};
  const tiles = new Map<string, MapFeatures>(tileFeatures(extractFeatures(extract.elements), inner.map(parse)));

  const bases: string[] = [], failed: string[] = [];
  for (const group of groups(border)) {
    const names = group.map(tile => keyOf(tile).replace('/', '-'));
    // An earlier answer for these tiles (or for more of them) is used again.
    const cached = readdirSync(WORK).find(name => name.startsWith('border-') && names.every(tile => name.slice(7, -8).split('_').includes(tile)));
    const file = join(WORK, cached ?? `border-${names.join('_')}.json.gz`);
    if (!cached) {
      console.log(`Overpass: ${group.map(keyOf).join(' ')}`);
      try { writeFileSync(file, gzipSync(JSON.stringify(await fetchMapElements(group, {timeoutMs: 90_000})))); }
      catch (error) { console.warn(`  failed: ${error instanceof Error ? error.message : error}`); failed.push(...group.map(keyOf)); continue; }
    }
    const {elements, osmBase} = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as {elements: OsmElement[]; osmBase: string};
    bases.push(osmBase);
    for (const [key, features] of tileFeatures(extractFeatures(elements), group)) tiles.set(key, features);
  }

  // Finished groups are kept, so a second run asks only for what is missing. Nothing is written with gaps.
  if (failed.length) throw new Error(`Overpass did not answer for ${failed.join(', ')}. Run the same command again later.`);

  rmSync(join(OUT, String(FEATURE_TILE_ZOOM)), {recursive: true, force: true});
  let bytes = 0;
  for (const key of keys) {
    const path = join(OUT, String(FEATURE_TILE_ZOOM), `${key}.json.gz`), data = gzipSync(JSON.stringify(tiles.get(key)!), {level: 9});
    mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, data); bytes += data.length;
  }
  const manifest: Manifest = {format: 1, zoom: FEATURE_TILE_ZOOM, osmBase: extract.osmBase, attribution: '© OpenStreetMap contributors',
    licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, tiles: keys, borderTiles: {osmBase: bases.sort()[0] ?? '', tiles: border}};
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`wrote ${keys.length} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
}

function check() {
  const problems: string[] = [], needed = catalogueTiles(), manifest = read<Manifest>(join(OUT, 'manifest.json')), listed = new Set(manifest.tiles);
  for (const [key, routes] of needed) if (!listed.has(key)) problems.push(`missing tile ${key} for ${routes.join(', ')}`);
  for (const key of listed) {
    if (!needed.has(key)) problems.push(`tile ${key} is not used by any route`);
    try {
      const features = MapFeaturesSchema.parse(JSON.parse(gunzipSync(readFileSync(join(OUT, String(manifest.zoom), `${key}.json.gz`))).toString('utf8')));
      if (!Object.keys(features.lines).length) problems.push(`tile ${key} has no lines`);
    } catch (error) { problems.push(`tile ${key}: ${error instanceof Error ? error.message.slice(0, 100) : 'unreadable'}`); }
  }
  if (problems.length) { console.error(`Printed map data does not match the catalogue:\n  ${problems.slice(0, 20).join('\n  ')}\nRun: npm run printmap:prepare`); process.exit(1); }
  console.log(`printmap:check ok — ${listed.size} tiles cover all catalogue routes`);
}
void (async () => {
  if (process.argv[2] === 'prepare') await prepare();
  else if (process.argv[2] === 'check') check();
  else { console.error('Usage: build-print-map.ts prepare | check'); process.exit(2); }
})();
