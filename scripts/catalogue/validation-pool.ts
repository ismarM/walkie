// F6b-0c: a VALIDATION-ONLY pool of OSM hiking relations outside the published catalogue (northern Slovenia, where the GURS DMV 5 m exists).
// It uses the catalogue's own geometry assembly, densification, DMV sampling, smoothing and ascent/descent rule, so the numbers a model is
// scored on are the numbers the app would compute. Nothing here is published, added to the catalogue or shown in the app.
//   .venv-catalogue/bin/python scripts/catalogue/osm_extract.py --pbf <pbf> --out ~/.cache/walkie-catalogue/osm/validation-extract.json.gz --bbox 13.30,45.95,16.65,46.90
//   npx tsx scripts/catalogue/validation-pool.ts        -> data/catalogue/validation/pool-ext/pool.json (+ chunks for the research step)
// Exclusions (each counted): relations already published in catalogue/v1, relations used in earlier research rows, cycling/non-hiking networks,
// no geometry, via ferrata, restricted access, road walks, outside Slovenia, out-and-back self-overlap, no elevation, length outside 1-35 km.
// Editorial checks C4 (start reachable / end a named destination) are NOT applied: a validation line only needs a measurable track and a name.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cumulativeMeters, lineLengthMeters } from '../../packages/shared/src/geo';
import { displayName } from '../../packages/shared/src/route-catalogue/classify';
import { LIMITS, buildContext, evaluateRelation, findDuplicates } from '../../packages/shared/src/route-catalogue/candidates';
import { fillShortGaps } from '../../packages/shared/src/route-catalogue/elevation';
import { assembleLine } from '../../packages/shared/src/route-catalogue/geometry';
import { approxMeters, inRings, PointGrid, samplePolyline } from '../../packages/shared/src/route-catalogue/spatial';
import type { ExtractFile, LonLat } from '../../packages/shared/src/route-catalogue/types';
import { densify, lineMeters, smoothAlong, thresholdClimb } from '../../packages/shared/src/trail/pipeline';
import { Dmv } from './dmv';

const ROOT = join(__dirname, '../..');
const CACHE = process.env.WALKIE_CATALOGUE_CACHE ?? join(homedir(), '.cache/walkie-catalogue');
const raw = JSON.parse(gunzipSync(readFileSync(join(CACHE, 'osm/validation-extract.json.gz'))).toString('utf8')) as ExtractFile;
const dmvDir = join(CACHE, 'dmv');
const dmv = new Dmv(['DMV0050_SZ.ZIP', 'DMV0050_SV.ZIP'].map(name => join(dmvDir, name)), join(dmvDir, 'sheets.json'));
const published = new Set<number>(); // relation ids of the published catalogue
for (const route of (JSON.parse(readFileSync(join(ROOT, `catalogue/v1/${JSON.parse(readFileSync(join(ROOT, 'catalogue/v1/manifest.json'), 'utf8')).catalogueVersion}/index.json`), 'utf8')) as {routes: {id: string}[]}).routes) published.add(Number(route.id.replace('osm-r', '')));
const used = new Set<number>();   // any relation that already had a research row (development or first fresh set)
for (const dir of ['research', 'research-v2']) for (const file of readdirSync(join(ROOT, 'data/catalogue/validation', dir)).filter(f => /^(hribi|other|fresh)-\d+\.json$/.test(f))) {
  for (const row of JSON.parse(readFileSync(join(ROOT, 'data/catalogue/validation', dir, file), 'utf8')) as {id: string}[]) used.add(Number(row.id.replace('osm-r', '')));
}
const context = buildContext(raw);
const tally = new Map<string, number>();
const count = (key: string) => tally.set(key, (tally.get(key) ?? 0) + 1);
const nearName = (p: LonLat) => context.features.near(p, 600).filter(f => f.item.name && ['place', 'hut', 'peak', 'pass', 'saddle', 'lake', 'viewpoint'].includes(f.item.kind))
  .sort((a, b) => a.meters - b.meters)[0]?.item.name ?? null;
type Entry = {id: string; relationVersion: number; name: string; ref: string | null; operator: string | null; osmComment: string | null; distanceMeters: number; ascentMeters: number; descentMeters: number; loop: boolean;
  orientation: 'catalogue-rule' | 'unknown'; a: {latitude: number; longitude: number; elevationMeters: number; near: string | null}; b: {latitude: number; longitude: number; elevationMeters: number; near: string | null}; geometryPoints: number};
const pool: Entry[] = [];
const geometries: Record<string, [number, number][]> = {};
raw.relations.forEach(relation => {
  if (published.has(relation.id)) { count('already published'); return; }
  if (used.has(relation.id)) { count('already researched'); return; }
  const tags = relation.tags;
  const named = displayName(tags);
  if (!named.name) { count('no name'); return; }
  const result = evaluateRelation(relation, raw, context, {elevationAt: (lon, lat) => dmv.elevationAt(lon, lat)});
  let line: LonLat[]; let orientation: Entry['orientation'] = 'catalogue-rule';
  if (result.ok) line = result.line;
  else if (['end-not-destination', 'start-not-reachable', 'long-distance-fragment'].includes(result.rejection.code)) {
    const ways = relation.members.filter(([type, , role]) => type === 'w' && !/^(stop|platform|guidepost|information|alternative|excursion|approach)/.test(role)).map(([, ref]) => ({id: ref, coordinates: raw.ways[String(ref)]!.coords}));
    const assembled = assembleLine(ways); if (assembled.status !== 'ok') { count('assembly'); return; }
    line = assembled.line; orientation = 'unknown';
  } else { count(result.rejection.code); return; }
  const length = lineLengthMeters(line);
  const dense = densify(line);
  const filled = fillShortGaps(dense.map(p => dmv.elevationAt(p[0], p[1])));
  if (filled.remaining > 0) { count('no elevation (outside DMV)'); return; }
  const elevation = (filled.values as number[]).map(v => Math.round(v * 10) / 10);
  const step = Math.max(...elevation.slice(1).map((v, i) => Math.abs(v - elevation[i]!)), 0);
  if (step > 60) { count('elevation step above 60 m'); return; }
  const climb = thresholdClimb(smoothAlong(elevation, cumulativeMeters(dense)));
  const loop = approxMeters(line[0]!, line.at(-1)!) <= LIMITS.loopMeters;
  const end = (p: LonLat, e: number) => ({latitude: p[1], longitude: p[0], elevationMeters: Math.round(e), near: nearName(p)});
  pool.push({id: `osm-r${relation.id}`, relationVersion: relation.version, name: named.name, ref: named.ref, operator: tags.operator ?? null, osmComment: tags.description?.slice(0, 160) ?? null,
    distanceMeters: Math.round(lineMeters(line)), ascentMeters: Math.round(climb.ascent), descentMeters: Math.round(climb.descent), loop, orientation,
    a: end(line[0]!, elevation[0]!), b: end(line.at(-1)!, elevation.at(-1)!), geometryPoints: line.length});
  geometries[`osm-r${relation.id}`] = line.map(p => [p[0], p[1]] as [number, number]);
  void length; void samplePolyline; void inRings; void PointGrid;
});
// Independence from the catalogue and from each other: a line that overlaps a published catalogue route (>= 80 % both ways within 25 m, the catalogue's own duplicate rule)
// or another pool line is dropped; the catalogue route always wins. This keeps a development route from re-entering through a different OSM relation.
const version = JSON.parse(readFileSync(join(ROOT, 'catalogue/v1/manifest.json'), 'utf8')).catalogueVersion as string;
const catalogueLines = [...published].map(id => ({id, line: (JSON.parse(readFileSync(join(ROOT, `catalogue/v1/${version}/routes/osm-r${id}.json`), 'utf8')) as {geometry: {coordinates: number[][]}}).geometry.coordinates.map(c => [c[0]!, c[1]!] as LonLat),
  operator: true, ref: true, timestamp: '9999'}));
const lineOfPool = new Map(raw.relations.map(r => [`osm-r${r.id}`, r]));
const dupes = findDuplicates([...catalogueLines, ...pool.map(entry => ({id: Number(entry.id.replace('osm-r', '')), line: geometries[entry.id]! as LonLat[], operator: Boolean(lineOfPool.get(entry.id)!.tags.operator), ref: Boolean(lineOfPool.get(entry.id)!.tags.ref), timestamp: lineOfPool.get(entry.id)!.timestamp}))], new Map());
const dropIds = new Set(dupes.map(d => `osm-r${d.id}`));
for (const id of dropIds) { if (geometries[id]) { count('duplicate of a catalogue or pool route'); delete geometries[id]; } }
pool.splice(0, pool.length, ...pool.filter(entry => !dropIds.has(entry.id)));
pool.sort((a, b) => a.id.localeCompare(b.id));
const out = join(ROOT, 'data/catalogue/validation/pool-ext');
mkdirSync(out, {recursive: true});
writeFileSync(join(out, 'pool.json'), JSON.stringify({format: 1, osmBase: raw.source.osmBase, pbfSha256: raw.source.sha256, dem: 'GURS DMV 5 m (2007–2016), CC BY 4.0', bbox: raw.bboxes,
  extractedRelations: raw.relations.length, excluded: Object.fromEntries([...tally].sort()), routes: pool}, null, 1) + '\n');
writeFileSync(join(CACHE, 'osm/validation-pool-geometry.json'), JSON.stringify(geometries));   // derived, not committed
console.log(`extract relations ${raw.relations.length}; pool ${pool.length}; excluded`, Object.fromEntries([...tally].sort()));
