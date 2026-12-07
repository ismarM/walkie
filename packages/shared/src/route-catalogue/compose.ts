import { fingerprintOf } from '../fingerprint';
import { cumulativeMeters, nearestOnLine, type LngLat } from '../geo';
import type { HikingArea } from '../hiker-profile';
import { densify, downsampleProfile, lineMeters, smoothAlong, thresholdClimb } from '../trail/pipeline';
import { classifyDifficulty, describeRoute, displayName, provisionalDurationSeconds } from './classify';
import { KEY_POINT_KINDS } from './candidates';
import { assembleLine, encodePolyline, overviewPoints, simplifyWithinLimit } from './geometry';
import { inRings } from './spatial';
import type { RouteDetail, RouteSummary } from './schema';
import type { LonLat, RouteSource, SourceFile } from './types';

// F6C C1: deterministic composition of a catalogue route from its committed source record (offline, pure).

export type AreaConfig = {id: HikingArea; name: string; polygon: LonLat[]};
export type BatchesConfig = {
  version: 1;
  areas: AreaConfig[];
  batches: {id: string; area: HikingArea; bbox: [number, number, number, number]}[];
  editorialRelations: Record<string, string>;
  review: {sampleFraction: number; minSample: number; seed: string};
  release: {revision: number};
  thresholds: {spotHeightMeters: number; maxStepMeters: number; maxRelationAgeYears: number; pavedRoadHoldShare?: number};
  /** Routes a reviewer flagged (relation id -> why). They stay in the catalogue but are not recommended until a person decides. */
  editorialHolds?: Record<string, string>;
};
export type ReviewRecord = {batch: string; result: 'passed' | 'failed'; reviewer: string; reviewedAt: string; sampleIds: string[]; notes?: string};
export type ReviewState = {state: 'pending' | 'passed' | 'failed'; sampleIds: string[]; reviewer: string | null; reviewedAt: string | null};

/** Source of the municipality -> statistical region table (data/catalogue/municipality-regions.json; a test keeps the two in step). */
export const REGION_TABLE_SOURCE = {dataset: 'Eurostat LAU–NUTS correspondence table (2023), Slovenia', licence: {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'},
  attribution: '© European Union – Eurostat, LAU–NUTS correspondence table'} as const;

const PAVED = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'living_street']);
export const DEFAULT_PAVED_HOLD = 0.4;
/**
 * Why a route is not recommended by default (it can still be searched and opened). Rule-based and explainable:
 * `road-heavy` = at least 40 % of the length on paved public roads; `very-difficult` = any T5 or T6 section; `review-flag` = a reviewer's note.
 * These are cautions pending human review, not findings about the ground.
 */
export function routeHolds(input: {pavedShare: number; sacScale: string | null; editorial: boolean; threshold?: number}): RouteSummary['holds'] {
  const holds: RouteSummary['holds'] = [];
  if (input.pavedShare >= (input.threshold ?? DEFAULT_PAVED_HOLD)) holds.push('road-heavy');
  if (input.sacScale === 'T5' || input.sacScale === 'T6') holds.push('very-difficult');
  if (input.editorial) holds.push('review-flag');
  return holds;
}

export class CatalogueBuildError extends Error { constructor(message: string) { super(message); this.name = 'CatalogueBuildError'; } }

const KIND_PRIORITY = ['peak', 'hut', 'saddle', 'pass', 'lake', 'shelter', 'viewpoint', 'waterfall', 'cave', 'castle', 'church', 'place'];
const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
export const routeId = (relationId: number) => `osm-r${relationId}`;
export const osmIdOf = (id: string) => id as `node/${number}`;

export function areaAt(point: LonLat, areas: readonly AreaConfig[]): HikingArea | null {
  return areas.find(area => inRings(point, [area.polygon]))?.id ?? null;
}

/** Seeded, deterministic review sample: ≥ `minSample` routes or `sampleFraction` of the batch. */
export function reviewSample(ids: readonly string[], review: BatchesConfig['review']): string[] {
  const count = Math.min(ids.length, Math.max(review.minSample, Math.ceil(ids.length * review.sampleFraction)));
  return [...ids].sort((a, b) => fingerprintOf(`${review.seed}:${a}`).localeCompare(fingerprintOf(`${review.seed}:${b}`)) || a.localeCompare(b)).slice(0, count).sort();
}

/** A sign-off only counts when it names exactly the sample this batch would draw now. */
export function reviewState(ids: readonly string[], record: ReviewRecord | null, review: BatchesConfig['review']): ReviewState {
  const sampleIds = reviewSample(ids, review);
  if (record && record.reviewer.trim() && JSON.stringify([...record.sampleIds].sort()) === JSON.stringify(sampleIds)) {
    return {state: record.result, sampleIds, reviewer: record.reviewer, reviewedAt: record.reviewedAt};
  }
  return {state: 'pending', sampleIds, reviewer: null, reviewedAt: null};
}

export type Composed = {summary: RouteSummary; detail: RouteDetail; area: HikingArea | null; elevationUsable: boolean};

export function composeRoute(source: RouteSource, file: Pick<SourceFile, 'batch' | 'osmBase' | 'elevation'>, config: BatchesConfig, status: RouteSummary['status'], options: {disambiguate?: 'ends' | 'id'} = {}): Composed {
  const {relation, evidence} = source;
  const tags = relation.tags;
  const assembled = assembleLine(source.ways.map(way => ({id: way.id, coordinates: way.coords})));
  if (assembled.status !== 'ok') throw new CatalogueBuildError(`Relation ${relation.id}: stored ways no longer assemble (${assembled.detail}).`);
  const line: LonLat[] = source.reversed ? [...assembled.line].reverse() : assembled.line;
  const dense = densify(line);
  const distance = lineMeters(line);
  const along = cumulativeMeters(dense);

  // Elevation (C8): stored DMV samples must belong to exactly this densified line.
  let elevation: number[] | null = null;
  let elevationNote = 'No elevation samples were available.';
  let elevationUsable = false;
  if (source.elevation.status === 'verified') {
    if (source.elevation.samples.length !== dense.length) throw new CatalogueBuildError(`Relation ${relation.id}: ${source.elevation.samples.length} elevation samples for ${dense.length} line points; rebuild the sources.`);
    const raw = source.elevation.samples;
    const step = Math.max(...raw.slice(1).map((value, i) => Math.abs(value - raw[i]!)), 0);
    const badSpots = source.elevation.spotHeights.filter(spot => Math.abs(spot.dmvMax - spot.osmEle) > config.thresholds.spotHeightMeters);
    const spots = source.elevation.spotHeights.map(spot => `${spot.name ?? spot.osmId} ${Math.round(spot.dmvMax)}/${Math.round(spot.osmEle)} m`).join('; ');
    elevationUsable = badSpots.length === 0 && step <= config.thresholds.maxStepMeters;
    const filled = source.elevation.interpolated > 0 ? `; ${source.elevation.interpolated} short gap sample(s) interpolated` : '';
    elevationNote = `max 25 m step ${step.toFixed(1)} m${filled}${spots ? `; DMV highest within 30 m / OSM spot height: ${spots}` : '; no OSM spot height on the line'}`;
    if (elevationUsable) elevation = raw;
    else elevationNote += badSpots.length ? ` — ${badSpots.length} spot height(s) differ by more than ${config.thresholds.spotHeightMeters} m` : ` — step above ${config.thresholds.maxStepMeters} m`;
  } else elevationNote = source.elevation.reason;

  let ascent: number | null = null, descent: number | null = null, minEle: number | null = null, maxEle: number | null = null;
  let profile: [number, number][] | null = null;
  let vertexElevation: (number | null)[] = line.map(() => null);
  if (elevation) {
    const smooth = smoothAlong(elevation, along);
    const climb = thresholdClimb(smooth);
    ascent = Math.round(climb.ascent); descent = Math.round(climb.descent);
    minEle = Math.round(Math.min(...elevation)); maxEle = Math.round(Math.max(...elevation));
    profile = downsampleProfile(along, smooth);
    let j = 0;
    vertexElevation = line.map(vertex => {
      while (j < dense.length && (dense[j]![0] !== round(vertex[0], 6) || dense[j]![1] !== round(vertex[1], 6))) j++;
      return j < dense.length ? round(elevation![j]!, 1) : null;
    });
  }
  const simplified = simplifyWithinLimit(line.map((p, i) => [p[0], p[1], vertexElevation[i] ?? null] as [number, number, number | null]));

  // Area by the highest point (spec §4.3); the start point when elevation is unusable.
  const highest = elevation ? dense[elevation.indexOf(Math.max(...elevation))]! : line[0]!;
  const area = areaAt(highest as LonLat, config.areas);

  // Key points within 75 m of the line, nearest per name, at most 12.
  const cumulative = cumulativeMeters(line);
  const candidates = source.features.map(([osmId, kind, label, lat, lon]) => ({osmId, kind, label: label!, lat, lon,
    near: nearestOnLine({latitude: lat, longitude: lon}, line, cumulative)})).filter(item => item.label && KEY_POINT_KINDS.has(item.kind) && item.near.distanceMeters <= 75);
  const byName = new Map<string, typeof candidates[number]>();
  for (const item of candidates) { const key = `${item.kind}:${item.label}`; const old = byName.get(key); if (!old || item.near.distanceMeters < old.near.distanceMeters) byName.set(key, item); }
  const priority = (kind: string) => KIND_PRIORITY.indexOf(kind) < 0 ? 99 : KIND_PRIORITY.indexOf(kind);
  const keyPoints = [...byName.values()].sort((a, b) => priority(a.kind) - priority(b.kind) || a.near.distanceMeters - b.near.distanceMeters || a.osmId.localeCompare(b.osmId))
    .slice(0, 12).sort((a, b) => a.near.alongMeters - b.near.alongMeters || a.osmId.localeCompare(b.osmId))
    .map(item => ({label: item.label, kind: item.kind, osmId: item.osmId, alongMeters: Math.round(item.near.alongMeters), latitude: item.lat, longitude: item.lon}));
  const keyPointNames = [...keyPoints].sort((a, b) => priority(a.kind) - priority(b.kind) || a.alongMeters - b.alongMeters).slice(0, 6).map(item => item.label);

  const sections = source.ways.map(way => ({sacScale: way.tags.sac_scale, meters: lineMeters(way.coords)}));
  const difficulty = classifyDifficulty(sections);
  const taggedShare = sections.reduce((sum, s) => sum + (s.sacScale ? s.meters : 0), 0) / (sections.reduce((sum, s) => sum + s.meters, 0) || 1);
  const paved = sections.reduce((sum, way, i) => sum + (PAVED.has(source.ways[i]!.tags.highway ?? '') ? way.meters : 0), 0) / (sections.reduce((sum, s) => sum + s.meters, 0) || 1);
  const holds = routeHolds({pavedShare: paved, sacScale: difficulty.sacScale, editorial: Boolean(config.editorialHolds?.[String(relation.id)]), threshold: config.thresholds.pavedRoadHoldShare ?? DEFAULT_PAVED_HOLD});
  const shown = displayName(tags);
  const {ref} = shown;
  const name = options.disambiguate ? `${shown.name} (${options.disambiguate === 'ends' && evidence.startName && evidence.endName ? `${evidence.startName} – ${evidence.endName}` : `OSM ${relation.id}`})` : shown.name;
  const loop = evidence.end.loop;
  const description = describeRoute({from: evidence.startName, to: evidence.endName, operator: tags.operator ?? null, loop, distanceMeters: distance, keyPointNames,
    osmDescription: tags.description ?? null});
  const ageYears = (Date.parse(file.osmBase) - Date.parse(relation.timestamp)) / (365.25 * 86400_000);
  const id = routeId(relation.id);
  const destinationKind = (evidence.end.loop ? 'loop' : evidence.end.kind) as RouteSummary['destination']['kind'];
  const checks: RouteDetail['checks'] = [
    {id: 'C1', label: 'Veljavne koordinate v Sloveniji', passed: evidence.insideSloveniaShare >= 0.9, detail: `${Math.round(evidence.insideSloveniaShare * 100)} % of the line inside Slovenia; the start is inside.`},
    {id: 'C2', label: 'Neprekinjena trasa', passed: true, detail: `${source.ways.length} ways joined into one line (${assembled.method}).`},
    {id: 'C3', label: 'Dolžina in velikost', passed: simplified.points.length <= 3993, detail: `${Math.round(distance)} m, ${line.length} OSM vertices, ${simplified.points.length} after simplification.`},
    {id: 'C4', label: 'Samostojen pohod', passed: true, detail: `Start: ${evidence.start.kind}${evidence.start.name ? ` ${evidence.start.name}` : ''} ${evidence.start.distanceMeters} m; end: ${evidence.end.loop ? `loop, ${evidence.end.distanceMeters} m from the start` : `${evidence.end.kind}${evidence.end.name ? ` ${evidence.end.name}` : ''} ${evidence.end.distanceMeters} m`}.`},
    {id: 'C5', label: 'Brez dvojnega poteka', passed: evidence.selfOverlapShare <= 0.2, detail: `${Math.round(evidence.selfOverlapShare * 100)} % overlap with itself.`},
    {id: 'C6', label: 'Brez cestnega hoda', passed: evidence.majorRoadShare <= 0.15, detail: `${Math.round(evidence.majorRoadShare * 100)} % on primary or secondary roads.`},
    {id: 'C7', label: 'Težavnost iz oznak sac_scale', passed: difficulty.basis === 'sac-scale', detail: `${Math.round(taggedShare * 100)} % of the length has sac_scale${difficulty.sacScale ? `; highest ${difficulty.sacScale} on ≥ 100 m` : ''}.`},
    {id: 'C8', label: 'Višinski podatki (GURS DMV 5 m)', passed: elevationUsable, detail: elevationNote},
    {id: 'C9', label: 'Nedavno urejena v OSM', passed: ageYears <= config.thresholds.maxRelationAgeYears, detail: `Relation v${relation.version}, last edited ${relation.timestamp.slice(0, 10)}.`},
    {id: 'C10', label: 'Ime poti', passed: true, detail: tags.name ? `OSM name "${tags.name}".` : 'Built from from/to.'},
    {id: 'C11', label: 'Prikazno ime', passed: true, detail: shown.name !== tags.name ? `Display name derived${ref ? `; code ${ref} kept as reference` : ''}.` : 'OSM name used as is.'},
  ];
  const checkedAt = file.osmBase.slice(0, 10);
  const summaryCore = {
    id, version: relation.version, kind: 'osm' as const, status,
    name: name!, from: evidence.startName, to: evidence.endName, operator: tags.operator?.slice(0, 150) ?? null, ref,
    network: (tags.network && ['lwn', 'rwn', 'nwn', 'iwn'].includes(tags.network) ? tags.network : null) as RouteSummary['network'],
    start: {latitude: line[0]![1], longitude: line[0]![0]}, end: {latitude: line.at(-1)![1], longitude: line.at(-1)![0]}, loop,
    area, homeRegion: source.homeRegion ?? null,
    distanceMeters: Math.round(distance), ascentMeters: ascent, descentMeters: descent, minElevationMeters: minEle, maxElevationMeters: maxEle,
    difficulty, estimate: ascent === null || descent === null ? null : {seconds: provisionalDurationSeconds(distance, ascent, descent), model: 'din33466-x0.75' as const, provisional: true as const},
    destination: {kind: destinationKind, name: evidence.endName},
    startAccess: evidence.start.kind as RouteSummary['startAccess'],
    overview: encodePolyline(overviewPoints(line as LngLat[], 48)),
    keyPointNames, holds, checkedAt, batch: file.batch,
  };
  const contentHash = fingerprintOf({s: summaryCore, g: simplified.points, p: profile});
  const summary: RouteSummary = {...summaryCore, contentHash};
  const detail: RouteDetail = {
    ...summary,
    description,
    geometry: {type: 'LineString', coordinates: simplified.points},
    profile,
    keyPoints,
    provenance: {
      osm: {relationId: relation.id, version: relation.version, timestamp: relation.timestamp, url: `https://www.openstreetmap.org/relation/${relation.id}`,
        wayCount: source.ways.length, assembly: assembled.method},
      osmBase: file.osmBase, licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, attribution: '© OpenStreetMap contributors',
      elevation: elevation ? {dataset: file.elevation.dataset, provider: file.elevation.provider, resolutionMeters: file.elevation.resolutionMeters,
        licence: file.elevation.licence, attribution: file.elevation.attribution} : null,
      municipality: source.municipality ?? null,
      osmTags: tags,
    },
    checks,
    simplification: {horizontalMeters: simplified.horizontal, verticalMeters: simplified.vertical, sourceVertices: line.length},
  };
  return {summary, detail, area, elevationUsable};
}
