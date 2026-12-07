// F6C C1: offline, deterministic release build. Input: committed sources, review sign-offs and rejections.
// Output: a map of file path -> content for `catalogue/v1/`. No clock, no network, no randomness.
import { createHash } from 'node:crypto';
import { displayName } from '../../packages/shared/src/route-catalogue/classify';
import { composeRoute, REGION_TABLE_SOURCE, reviewState, type BatchesConfig, type Composed, type ReviewRecord } from '../../packages/shared/src/route-catalogue/compose';
import { CatalogueIndexSchema, ManifestSchema, RouteDetailSchema, type CatalogueManifest, type RouteSummary } from '../../packages/shared/src/route-catalogue/schema';
import type { Rejection, SourceFile } from '../../packages/shared/src/route-catalogue/types';

export type RejectionsFile = {
  osmBase: string; pbf: {file: string; sha256: string};
  extractedRelations: number; structuralSurvivors: number; published: number;
  items: Rejection[];
};

const json = (value: unknown, pretty = false) => (pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value)) + '\n';
const count = <T>(items: readonly T[], key: (item: T) => string) => {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
};
const bin = (value: number | null, edges: readonly number[], labels: readonly string[]) => {
  if (value === null) return 'unknown';
  const i = edges.findIndex(edge => value < edge);
  return i < 0 ? labels.at(-1)! : labels[i]!;
};

export function diversity(routes: readonly RouteSummary[]) {
  return {
    routes: routes.length,
    length: count(routes, r => bin(r.distanceMeters, [5000, 10000, 15000], ['1-5 km', '5-10 km', '10-15 km', '15-35 km'])),
    ascent: count(routes, r => bin(r.ascentMeters, [300, 700, 1200], ['< 300 m', '300-700 m', '700-1200 m', '> 1200 m'])),
    difficulty: count(routes, r => r.difficulty.level),
    destination: count(routes, r => r.destination.kind),
    startAccess: count(routes, r => r.startAccess),
    loops: routes.filter(r => r.loop).length,
    operators: new Set(routes.map(r => r.operator).filter(Boolean)).size,
    withMeasuredAscent: routes.filter(r => r.ascentMeters !== null).length,
    withSacDifficulty: routes.filter(r => r.difficulty.level !== 'unknown').length,
  };
}

export function buildRelease(input: {config: BatchesConfig; sources: readonly SourceFile[]; reviews: Readonly<Record<string, ReviewRecord | undefined>>; rejections: RejectionsFile}): Record<string, string> {
  const {config, sources, reviews, rejections} = input;
  const osmBase = rejections.osmBase;
  const version = `${osmBase.slice(0, 10)}.${config.release.revision}`;
  const base = `catalogue/v1/${version}`;
  const files: Record<string, string> = {};
  const nameCounts = count(sources.flatMap(file => file.routes), route => displayName(route.relation.tags).name ?? '');
  const endNames: Record<string, number> = {};
  const composed: Composed[] = [];
  const batches: CatalogueManifest['batches'] = [];
  const reviewSheets: string[] = [];

  for (const file of [...sources].sort((a, b) => a.batch.localeCompare(b.batch))) {
    if (file.osmBase !== osmBase) throw new Error(`Batch ${file.batch} is from ${file.osmBase}, rejections from ${osmBase}; rerun prepare.`);
    const batch = config.batches.find(item => item.id === file.batch);
    if (!batch) throw new Error(`Unknown batch ${file.batch}.`);
    const ids = file.routes.map(route => `osm-r${route.relation.id}`);
    const state = reviewState(ids, reviews[file.batch] ?? null, config.review);
    const status = state.state === 'passed' ? 'checked' : 'unreviewed';
    const inBatch = file.routes.map(route => {
      const shared = (nameCounts[displayName(route.relation.tags).name ?? ''] ?? 0) > 1;
      let result = composeRoute(route, file, config, status, shared ? {disambiguate: 'ends'} : {});
      if (shared && (endNames[result.summary.name] ??= 0, ++endNames[result.summary.name]!) > 1) result = composeRoute(route, file, config, status, {disambiguate: 'id'});
      if (result.area !== batch.area) throw new Error(`Relation ${route.relation.id} belongs to area ${result.area}, not ${batch.area}; rerun prepare.`);
      return result;
    });
    composed.push(...inBatch);
    batches.push({id: file.batch, area: batch.area, routes: inBatch.length, review: state});
    reviewSheets.push(`${base}/review-${file.batch}.md`);
    files[`${base}/review-${file.batch}.md`] = reviewSheet(file.batch, state, inBatch, config);
  }
  composed.sort((a, b) => a.summary.id.localeCompare(b.summary.id));
  const ids = composed.map(item => item.summary.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate route ids across batches.');

  const summaries = composed.map(item => item.summary);
  const detailTexts = new Map(composed.map(item => [item.summary.id, json(RouteDetailSchema.parse(item.detail))]));
  const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
  const details = Object.fromEntries(summaries.map(summary => [summary.id, {sha256: sha256(detailTexts.get(summary.id)!), bytes: Buffer.byteLength(detailTexts.get(summary.id)!)}]));
  const index = CatalogueIndexSchema.parse({format: 1, catalogueVersion: version, routes: summaries, details});
  const indexText = json(index);
  files[`${base}/index.json`] = indexText;
  for (const [id, text] of detailTexts) files[`${base}/routes/${id}.json`] = text;

  // ODbL derived-database export (DC12): the whole catalogue as one GeoJSON file with its licence notice, built from the same records.
  const exportText = json({
    type: 'FeatureCollection', name: 'Walkie hiking route catalogue', catalogueVersion: version, osmBase,
    licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'},
    notice: 'This file is a Derived Database of OpenStreetMap data and is made available under the Open Database Licence 1.0. ' +
      'Route lines and names come from OpenStreetMap; elevations come from GURS DMV 5 m (CC BY 4.0); statistical regions from the Eurostat LAU–NUTS table (CC BY 4.0). ' +
      'Every route is "unreviewed" unless its status says otherwise: a program assembled it; this is not a statement that a path is safe, open or passable.',
    attribution: ['© OpenStreetMap contributors', sources[0]?.elevation.attribution ?? '', REGION_TABLE_SOURCE.attribution].filter(Boolean),
    features: composed.map(({summary, detail}) => ({
      type: 'Feature', id: summary.id, geometry: detail.geometry,
      properties: {name: summary.name, from: summary.from, to: summary.to, operator: summary.operator, ref: summary.ref, network: summary.network, status: summary.status,
        area: summary.area, homeRegion: summary.homeRegion, distanceMeters: summary.distanceMeters, ascentMeters: summary.ascentMeters, descentMeters: summary.descentMeters,
        difficulty: summary.difficulty, loop: summary.loop, holds: summary.holds, osm: detail.provenance.osm, osmTags: detail.provenance.osmTags}})),
  });
  files[`${base}/catalogue.geojson`] = exportText;

  const manifest = ManifestSchema.parse({
    format: 1, catalogueVersion: version, osmBase,
    licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, attribution: '© OpenStreetMap contributors',
    elevation: {dataset: sources[0]?.elevation.dataset ?? 'none', licence: sources[0]?.elevation.licence ?? {name: 'n/a', url: 'https://creativecommons.org/licenses/by/4.0/'},
      attribution: sources[0]?.elevation.attribution ?? 'n/a'},
    regions: REGION_TABLE_SOURCE,
    routeCount: summaries.length,
    counts: {byStatus: count(summaries, r => r.status), byArea: count(summaries, r => r.area ?? 'none'), byDifficulty: count(summaries, r => r.difficulty.level)},
    batches,
    files: {index: {path: `${version}/index.json`, sha256: createHash('sha256').update(indexText).digest('hex'), bytes: Buffer.byteLength(indexText)},
      routes: {pattern: `${version}/routes/{id}.json`, count: summaries.length},
      export: {path: `${version}/catalogue.geojson`, sha256: createHash('sha256').update(exportText).digest('hex'), bytes: Buffer.byteLength(exportText)}},
  });
  files['catalogue/v1/manifest.json'] = json(manifest, true);

  const byCode = count(rejections.items, item => item.code);
  const softFailures = {C7: 0, C8: 0, C9: 0};
  for (const item of composed) for (const check of item.detail.checks) if (!check.passed && check.id in softFailures) softFailures[check.id as keyof typeof softFailures]++;
  files[`${base}/report.json`] = json({
    catalogueVersion: version, osmBase, source: rejections.pbf, thresholds: config.thresholds,
    funnel: {extractedRelations: rejections.extractedRelations, structuralSurvivors: rejections.structuralSurvivors, published: summaries.length,
      rejectedByReason: byCode},
    published: {all: diversity(summaries), byArea: Object.fromEntries(batches.map(batch => [batch.area, diversity(summaries.filter(r => r.area === batch.area))]))},
    softCheckFailures: {'C7 difficulty from sac_scale unavailable': softFailures.C7, 'C8 elevation unusable': softFailures.C8, 'C9 relation older than limit': softFailures.C9},
    review: Object.fromEntries(batches.map(batch => [batch.id, batch.review])),
    rejections: rejections.items,
  }, true);
  return files;
}

function reviewSheet(batch: string, state: ReturnType<typeof reviewState>, routes: readonly Composed[], config: BatchesConfig): string {
  const sample = routes.filter(item => state.sampleIds.includes(item.summary.id));
  const lines = [
    `# Review sheet — batch \`${batch}\``, '',
    `Review state: **${state.state}**${state.reviewer ? ` (${state.reviewer}, ${state.reviewedAt})` : ''}.`,
    `Sample: ${sample.length} of ${routes.length} routes, seeded draw \`${config.review.seed}\` (10 %, at least ${config.review.minSample}).`, '',
    'For each route open the OSM relation and the line on a map with the OSM path network and the waymark symbol. Confirm:',
    '1. the line follows marked paths and does not cross water, private land or a motorway;',
    '2. the start and end make sense as a hike (a reachable start, a real destination or a loop);',
    '3. the name matches the route;', '4. nothing is plainly wrong in the figures.', '',
    'Batch rule (spec §5.4): if a sampled route fails for a reason an automated check could have caught, fix the check and rebuild. More than one failure rejects the batch.', '',
    'To sign off, create `data/catalogue/reviews/' + batch + '.json`:',
    '```json', JSON.stringify({batch, result: 'passed', reviewer: 'Full Name', reviewedAt: 'YYYY-MM-DD', sampleIds: state.sampleIds}, null, 2), '```', '',
    '| Route | Distance | Ascent | Difficulty | Start → end | OSM | OK? |', '|---|---|---|---|---|---|---|',
    ...sample.map(({summary: s}) => `| ${s.id} ${s.name} | ${(s.distanceMeters / 1000).toFixed(1)} km | ${s.ascentMeters ?? '—'} m | ${s.difficulty.level} | ${s.startAccess} → ${s.destination.kind}${s.destination.name ? ` ${s.destination.name}` : ''} | https://www.openstreetmap.org/relation/${s.id.slice(5)} | |`),
    '',
  ];
  return lines.join('\n');
}
