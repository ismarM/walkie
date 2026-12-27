// F6 verified trails: deterministic build from committed sources in data/trails/<routeId>/.
//
//   npx tsx scripts/build-trails.ts                 build every trail, write packages/shared/src/trail/data/*.ts
//   npx tsx scripts/build-trails.ts --check         build and fail if the committed output differs
//   npx tsx scripts/build-trails.ts --fetch-osm <id>        refresh overpass.json (network, Overpass)
//   npx tsx scripts/build-trails.ts --fetch-elevation <id>  refresh elevation.json (OpenTopoData over the network, or the GURS DMV files of the catalogue build)
//
// Fetching is a manual curation step; a changed relation version fails the build until the
// config is re-reviewed. The app never calls these services for trails.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Dmv } from './catalogue/dmv';
import { buildTrail, elevationSamplePoints, TrailBuildError, type ElevationFile, type OverpassFile, type TrailConfig } from '../packages/shared/src/trail/build';

const ROOT = join(__dirname, '..');
const SOURCES = join(ROOT, 'data/trails');
const OUTPUT = join(ROOT, 'packages/shared/src/trail/data');
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter'];
const AGENT = {'User-Agent': 'walkie-trail-build'};

const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const trailIds = () => readdirSync(SOURCES).filter(id => existsSync(join(SOURCES, id, 'config.json'))).sort();
const identifier = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchOsm(id: string) {
  const config = read<TrailConfig>(join(SOURCES, id, 'config.json'));
  const refs = [{type: 'relation', id: config.relationId}, ...config.keyPoints.map(p => p.osm), ...config.avoid.map(p => p.osm),
    ...(config.destination.kind === 'area' ? [config.destination.osm] : [])];
  const query = `[out:json][timeout:120];(${refs.map(ref => `${ref.type === 'relation' ? 'rel' : ref.type}(${ref.id});`).join('')});out geom meta;`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length]!;
    try {
      const response = await fetch(url, {method: 'POST', headers: {...AGENT, 'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({data: query}), signal: AbortSignal.timeout(180_000)});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json() as OverpassFile;
      const data = {osm3s: body.osm3s, retrievedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), elements: body.elements};
      writeFileSync(join(SOURCES, id, 'overpass.json'), JSON.stringify(data, null, 1) + '\n');
      console.log(`${id}: ${data.elements.length} OSM elements from ${url}`);
      return;
    } catch (error) {
      console.warn(`${id}: Overpass attempt ${attempt + 1} failed (${(error as Error).message})`);
      await sleep(5000 * 2 ** attempt);
    }
  }
  throw new Error('Overpass unavailable.');
}

/** Steep trails: the 5 m model of the catalogue build (`build-catalogue.ts fetch-dmv`), read from the local cache. */
function readGurs(id: string, points: [number, number][], dataset: string) {
  const dir = join(process.env.WALKIE_CATALOGUE_CACHE ?? join(homedir(), '.cache/walkie-catalogue'), 'dmv');
  const dmv = new Dmv(['DMV0050_SZ.ZIP', 'DMV0050_SV.ZIP'].map(name => join(dir, name)), join(dir, 'sheets.json'));
  const elevations = points.map(([lon, lat]) => { const value = dmv.elevationAt(lon, lat); return value === null ? null : Math.round(value * 10) / 10; });
  const file: ElevationFile = {dataset, provider: 'DMV0050_SZ.ZIP, DMV0050_SV.ZIP (SHA-256 in data/catalogue/batches.json)',
    retrievedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), coordinates: points, elevations};
  writeFileSync(join(SOURCES, id, 'elevation.json'), JSON.stringify(file) + '\n');
  console.log(`${id}: ${elevations.length} elevation samples from GURS`);
}

async function fetchElevation(id: string) {
  const config = read<TrailConfig>(join(SOURCES, id, 'config.json'));
  if (config.elevation.status !== 'verified') throw new Error(`${id}: elevation is ${config.elevation.status}; nothing to fetch.`);
  const points = elevationSamplePoints(config, read<OverpassFile>(join(SOURCES, id, 'overpass.json')));
  if (config.elevation.dataset.startsWith('GURS')) return readGurs(id, points, config.elevation.dataset);
  const elevations: (number | null)[] = [];
  for (let start = 0; start < points.length; start += 100) {
    const chunk = points.slice(start, start + 100);
    const url = `https://api.opentopodata.org/v1/eudem25m?locations=${chunk.map(([lon, lat]) => `${lat},${lon}`).join('|')}`;
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, {headers: AGENT, signal: AbortSignal.timeout(60_000)});
      if (response.ok) {
        const body = await response.json() as {results: {elevation: number | null}[]};
        elevations.push(...body.results.map(result => result.elevation === null ? null : Math.round(result.elevation * 10) / 10));
        break;
      }
      if (attempt >= 4) throw new Error(`OpenTopoData HTTP ${response.status}`);
      await sleep(5000 * (attempt + 1));
    }
    await sleep(1200); // public API: 1 request per second
  }
  const file: ElevationFile = {dataset: 'eudem25m', provider: 'https://api.opentopodata.org', retrievedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    coordinates: points, elevations};
  writeFileSync(join(SOURCES, id, 'elevation.json'), JSON.stringify(file) + '\n');
  console.log(`${id}: ${elevations.length} elevation samples`);
}

export function renderTrailModule(id: string) {
  const config = read<TrailConfig>(join(SOURCES, id, 'config.json'));
  const overpass = read<OverpassFile>(join(SOURCES, id, 'overpass.json'));
  const elevationPath = join(SOURCES, id, 'elevation.json');
  const elevation = existsSync(elevationPath) ? read<ElevationFile>(elevationPath) : null;
  const {trail, checks} = buildTrail(config, overpass, elevation);
  const source = `// Generated by scripts/build-trails.ts from data/trails/${id}/ — do not edit.\n` +
    `// Geometry © OpenStreetMap contributors, ODbL 1.0 (this data file is a derived database under ODbL).\n` +
    `import type { VerifiedTrail } from '../schema';\n\n` +
    `export const ${identifier(id)}: VerifiedTrail = ${JSON.stringify(trail)};\n`;
  return {source, checks, trail};
}

async function main() {
  const [flag, id] = process.argv.slice(2);
  if (flag === '--fetch-osm' && id) return fetchOsm(id);
  if (flag === '--fetch-elevation' && id) return fetchElevation(id);
  let stale = false;
  for (const trailId of trailIds()) {
    try {
      const {source, checks, trail} = renderTrailModule(trailId);
      const target = join(OUTPUT, `${trailId}.ts`);
      for (const c of checks) console.log(`  ${trailId} ${c.id} ${c.passed ? 'pass' : 'FAIL'} — ${c.detail}`);
      console.log(`${trailId}: ${trail.geometry.coordinates.length} vertices, ${trail.stats.distanceMeters} m, ascent ${trail.stats.ascentMeters ?? '—'}`);
      if (flag === '--check') {
        if (!existsSync(target) || readFileSync(target, 'utf8') !== source) { stale = true; console.error(`${trailId}: committed output is stale.`); }
      } else writeFileSync(target, source);
    } catch (error) {
      if (error instanceof TrailBuildError) for (const c of error.checks) console.error(`  ${trailId} ${c.id} ${c.passed ? 'pass' : 'FAIL'} — ${c.detail}`);
      throw error;
    }
  }
  if (stale) process.exitCode = 1;
}

if (process.argv[1]?.endsWith('build-trails.ts')) main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
