// F6C C1: reproducible catalogue data pipeline (docs/product/F6C_CATALOGUE_DISCOVERY.md §5, data/catalogue/README.md).
//
//   Manual steps (network / large files, OUTSIDE the repository, in $WALKIE_CATALOGUE_CACHE or ~/.cache/walkie-catalogue):
//     npx tsx scripts/build-catalogue.ts fetch-pbf        download the Geofabrik Slovenia extract (≈ 315 MB)
//     npx tsx scripts/build-catalogue.ts fetch-dmv        download the GURS DMV 5 m quadrants (≈ 2.1 GB, pilot areas)
//     npx tsx scripts/build-catalogue.ts extract          PBF -> raw extract (pyosmium, see README)
//     npx tsx scripts/build-catalogue.ts prepare          extract + DMV -> data/catalogue/sources + rejections.json
//   Offline, deterministic (part of `npm run verify`):
//     npx tsx scripts/build-catalogue.ts build            committed sources -> catalogue/v1/<version>/
//     npx tsx scripts/build-catalogue.ts check            fail when the committed output is not the exact build
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { nearestOnLine } from '../packages/shared/src/geo';
import { buildLocator, type MunicipalityTable } from '../packages/shared/src/route-catalogue/regions';
import { areaAt, type BatchesConfig, type ReviewRecord } from '../packages/shared/src/route-catalogue/compose';
import { fillShortGaps } from '../packages/shared/src/route-catalogue/elevation';
import { buildContext, evaluateRelation, findDuplicates, type Evaluated } from '../packages/shared/src/route-catalogue/candidates';
import type { ExtractFile, LonLat, Rejection, RouteSource, SourceFile } from '../packages/shared/src/route-catalogue/types';
import { densify } from '../packages/shared/src/trail/pipeline';
import { Dmv } from './catalogue/dmv';
import { buildRelease, type RejectionsFile } from './catalogue/release';

const ROOT = join(__dirname, '..');
const DATA = join(ROOT, 'data/catalogue');
const CACHE = process.env.WALKIE_CATALOGUE_CACHE ?? join(homedir(), '.cache/walkie-catalogue');
const PBF = join(CACHE, 'osm/slovenia-latest.osm.pbf');
const EXTRACT = join(CACHE, 'osm/extract.json.gz');
const AGENT = 'walkie-catalogue-build/0.1 (student project)';
const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const config = () => read<BatchesConfig & {elevation: SourceFile['elevation'] & {files: {name: string; id: number; bytes: number; sha256: string}[]}}>(join(DATA, 'batches.json'));

async function download(url: string, target: string) {
  mkdirSync(dirname(target), {recursive: true});
  const response = await fetch(url, {headers: {'User-Agent': AGENT}, redirect: 'follow'});
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(target));
  console.log(`${target}: ${statSync(target).size} bytes`);
}
async function sha256File(path: string) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

async function fetchDmv() {
  for (const file of config().elevation.files) {
    const target = join(CACHE, 'dmv', file.name);
    if (existsSync(target) && statSync(target).size === file.bytes) { console.log(`${file.name}: already downloaded`); continue; }
    const token = await fetch(`https://ipi.eprostor.gov.si/jgp-service-api/display-views/groups/113/files/${file.id}`, {headers: {'User-Agent': AGENT}});
    const {url} = await token.json() as {url: string};
    await download(url, target);
    const sha = await sha256File(target);
    if (sha !== file.sha256) throw new Error(`${file.name}: SHA-256 ${sha} differs from the pinned value in batches.json; review before updating the pin.`);
  }
}

function extract() {
  const cfg = config();
  const venv = join(ROOT, '.venv-catalogue/bin/python');
  const python = process.env.WALKIE_CATALOGUE_PYTHON ?? (existsSync(venv) ? venv : 'python3');
  const args = [join(__dirname, 'catalogue/osm_extract.py'), '--pbf', PBF, '--out', EXTRACT, ...cfg.batches.flatMap(batch => ['--bbox', batch.bbox.join(',')])];
  const result = spawnSync(python, args, {stdio: 'inherit'});
  if (result.status !== 0) throw new Error('osm_extract.py failed (is pyosmium installed? see data/catalogue/README.md)');
}

function prepare() {
  const cfg = config();
  const raw = JSON.parse(gunzipSync(readFileSync(EXTRACT)).toString('utf8')) as ExtractFile;
  const dmvDir = join(CACHE, 'dmv');
  const dmv = new Dmv(cfg.elevation.files.map(file => join(dmvDir, file.name)), join(dmvDir, 'sheets.json'));
  console.log(`extract ${raw.source.osmBase}: ${raw.relations.length} relations; DMV sheets ${dmv.sheetCount()}`);
  const context = buildContext(raw);
  const regionTable = JSON.parse(readFileSync(join(DATA, 'municipality-regions.json'), 'utf8')) as MunicipalityTable;
  const locate = buildLocator(raw.municipalities ?? [], regionTable);
  const rejections: Rejection[] = [];
  const survivors: (Evaluated & {ok: true})[] = [];
  raw.relations.forEach((relation, i) => {
    const result = evaluateRelation(relation, raw, context, {elevationAt: (lon, lat) => dmv.elevationAt(lon, lat)});
    if (result.ok) survivors.push(result); else rejections.push(result.rejection);
    if ((i + 1) % 200 === 0) console.log(`  evaluated ${i + 1}/${raw.relations.length}`);
  });
  const duplicates = findDuplicates(survivors.map(item => ({id: item.source.relation.id, line: item.line, operator: !!item.source.relation.tags.operator,
    ref: !!item.source.relation.tags.ref, timestamp: item.source.relation.timestamp})), new Map(Object.entries(cfg.editorialRelations).map(([id, name]) => [Number(id), name])));
  const dropped = new Set(duplicates.map(item => item.id));
  for (const item of duplicates) {
    const found = survivors.find(s => s.source.relation.id === item.id)!;
    rejections.push({relationId: item.id, version: found.source.relation.version, name: found.source.relation.tags.name ?? null, code: item.code, check: 'C5', detail: item.detail});
  }
  const kept = survivors.filter(item => !dropped.has(item.source.relation.id));
  console.log(`structural survivors ${survivors.length}, after duplicates ${kept.length}; sampling elevation`);

  const files = new Map<string, RouteSource[]>(cfg.batches.map(batch => [batch.id, []]));
  for (const item of kept) {
    const dense = densify(item.line);
    const samples = dense.map(p => dmv.elevationAt(p[0], p[1]));
    const filled = fillShortGaps(samples);
    const missing = filled.remaining;
    let elevation: RouteSource['elevation'];
    let highest: LonLat = item.line[0]!;
    if (missing === 0) {
      const values = (filled.values as number[]).map(v => Math.round(v * 10) / 10);
      const top = dense[values.indexOf(Math.max(...values))]!;
      highest = [top[0], top[1]];
      const spotHeights = item.peaks.map(peak => ({osmId: peak.osmId, name: peak.name, osmEle: peak.ele,
        dmvMax: Math.round((dmv.maxWithin(peak.lon, peak.lat, 30) ?? Number.NaN) * 10) / 10,
        distanceMeters: Math.round(nearestOnLine({latitude: peak.lat, longitude: peak.lon}, item.line).distanceMeters)}))
        .filter(spot => Number.isFinite(spot.dmvMax));
      elevation = {status: 'verified', samples: values, interpolated: filled.interpolated, spotHeights};
    } else elevation = {status: 'unavailable', reason: `GURS DMV has no data for ${missing} of ${dense.length} line points.`};
    const area = areaAt(highest, cfg.areas);
    const locality = locate(item.line[0]!);
    const batch = cfg.batches.find(b => b.area === area);
    if (!batch) {
      rejections.push({relationId: item.source.relation.id, version: item.source.relation.version, name: item.source.relation.tags.name ?? null, code: 'outside-batch-area', check: 'C1',
        detail: `The ${elevation.status === 'verified' ? 'highest' : 'start'} point lies outside the pilot area polygons (${cfg.batches.map(b => b.id).join(', ')}).`});
      continue;
    }
    files.get(batch.id)!.push({...item.source, municipality: locality.municipality, homeRegion: locality.homeRegion, elevation});
  }
  mkdirSync(join(DATA, 'sources'), {recursive: true});
  let published = 0;
  for (const [batch, routes] of files) {
    routes.sort((a, b) => a.relation.id - b.relation.id);
    published += routes.length;
    const file: SourceFile = {format: 1, batch, osmBase: raw.source.osmBase, elevation: {...cfg.elevation}, routes};
    delete (file.elevation as Record<string, unknown>).files;
    writeFileSync(join(DATA, 'sources', `${batch}.json.gz`), gzipSync(Buffer.from(JSON.stringify(file)), {level: 9}));
    console.log(`${batch}: ${routes.length} routes`);
  }
  rejections.sort((a, b) => a.relationId - b.relationId);
  const out: RejectionsFile = {osmBase: raw.source.osmBase, pbf: {file: raw.source.file, sha256: raw.source.sha256}, extractedRelations: raw.relations.length,
    structuralSurvivors: survivors.length, published, items: rejections};
  const lines = rejections.map(item => '    ' + JSON.stringify(item));
  writeFileSync(join(DATA, 'rejections.json'), `{\n  "osmBase": ${JSON.stringify(out.osmBase)},\n  "pbf": ${JSON.stringify(out.pbf)},\n  "extractedRelations": ${out.extractedRelations},\n  "structuralSurvivors": ${out.structuralSurvivors},\n  "published": ${out.published},\n  "items": [\n${lines.join(',\n')}\n  ]\n}\n`);
  console.log(`published ${published}; rejected ${rejections.length}`);
}

function loadInputs() {
  const cfg = config();
  const sources = readdirSync(join(DATA, 'sources')).filter(name => name.endsWith('.json.gz')).sort()
    .map(name => JSON.parse(gunzipSync(readFileSync(join(DATA, 'sources', name))).toString('utf8')) as SourceFile);
  const reviews: Record<string, ReviewRecord> = {};
  const reviewDir = join(DATA, 'reviews');
  if (existsSync(reviewDir)) for (const name of readdirSync(reviewDir).filter(n => n.endsWith('.json'))) { const record = read<ReviewRecord>(join(reviewDir, name)); reviews[record.batch] = record; }
  return {config: cfg, sources, reviews, rejections: read<RejectionsFile>(join(DATA, 'rejections.json'))};
}
function walk(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir, {withFileTypes: true}).flatMap(entry => entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]) : [];
}

function build(check: boolean) {
  const files = buildRelease(loadInputs());
  const versionDir = Object.keys(files).find(path => path.endsWith('/index.json'))!.replace(/\/index\.json$/, '');
  if (check) {
    const problems: string[] = [];
    for (const [path, content] of Object.entries(files)) {
      const file = join(ROOT, path);
      if (!existsSync(file)) problems.push(`missing ${path}`);
      else if (readFileSync(file, 'utf8') !== content) problems.push(`differs ${path}`);
    }
    for (const file of walk(join(ROOT, versionDir))) { const rel = relative(ROOT, file); if (!(rel in files)) problems.push(`stale ${rel}`); }
    if (problems.length) { console.error(`catalogue output is not the exact build of data/catalogue:\n  ${problems.slice(0, 20).join('\n  ')}\nRun: npx tsx scripts/build-catalogue.ts build`); process.exit(1); }
    console.log(`catalogue:check ok — ${Object.keys(files).length} files in ${versionDir}`);
    return;
  }
  rmSync(join(ROOT, versionDir), {recursive: true, force: true});
  for (const [path, content] of Object.entries(files)) { mkdirSync(dirname(join(ROOT, path)), {recursive: true}); writeFileSync(join(ROOT, path), content); }
  console.log(`wrote ${Object.keys(files).length} files to ${versionDir}`);
}

const command = process.argv[2];
void (async () => {
  if (command === 'fetch-pbf') await download('https://download.geofabrik.de/europe/slovenia-latest.osm.pbf', PBF);
  else if (command === 'fetch-dmv') await fetchDmv();
  else if (command === 'extract') extract();
  else if (command === 'prepare') prepare();
  else if (command === 'build') build(false);
  else if (command === 'check') build(true);
  else { console.error('Usage: build-catalogue.ts fetch-pbf | fetch-dmv | extract | prepare | build | check'); process.exit(2); }
})();
