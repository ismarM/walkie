import { homeRoutes } from '../catalogue';
import { fingerprintOf } from '../fingerprint';
import { cumulativeMeters, nearestOnLine, type LngLat } from '../geo';
import { chainWays, densify, downsampleProfile, lineMeters, lngLatDistance, MAX_TRAIL_VERTICES, smoothAlong, thresholdClimb, trimStartAt } from './pipeline';
import { VerifiedTrailSchema, type TrailCheck, type VerifiedTrail } from './schema';

// Deterministic build of one verified trail from committed sources (data/trails/<id>/):
// config.json (curation + thresholds), overpass.json (pinned OSM data), elevation.json
// (DEM samples on the densified line, or absent while elevation is pending).

type OsmRef = {type: 'node' | 'way' | 'relation'; id: number};
export type TrailConfig = {
  routeId: string; version: number; relationId: number; relationVersion: number;
  itinerary: {name: string; url: string};
  trailhead: {label: string; latitude: number; longitude: number; maxMeters: number; trim: boolean};
  destination: {kind: 'point'; label: string; latitude: number; longitude: number; maxMeters: number}
    | {kind: 'area'; label: string; osm: OsmRef; maxMeters: number};
  keyPoints: {label: string; osm: OsmRef; maxMeters: number}[];
  avoid: {label: string; osm: OsmRef; minMeters: number}[];
  spotHeights: {label: string; latitude: number; longitude: number; elevationMeters: number; source: string}[];
  elevation: {status: 'verified'; dataset: string; provider: string; resolutionMeters: number; licence: {name: string; url: string}; attribution: string}
    | {status: 'pending'; reason: string};
  verifiedAt: string; review: string;
  thresholds: {lengthPercent: number; ascentPercent: number; spotHeightMeters: number; maxStepMeters: number};
};
type OsmGeometry = {lat: number; lon: number};
type OsmElement = {type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; version?: number; timestamp?: string;
  tags?: Record<string, string>; geometry?: OsmGeometry[]; members?: {type: string; ref: number; role?: string; geometry?: OsmGeometry[]}[]};
export type OverpassFile = {osm3s?: {timestamp_osm_base?: string}; retrievedAt: string; elements: OsmElement[]};
export type ElevationFile = {dataset: string; provider: string; retrievedAt: string; coordinates: LngLat[]; elevations: (number | null)[]};

export class TrailBuildError extends Error {
  constructor(message: string, readonly checks: TrailCheck[] = []) { super(message); this.name = 'TrailBuildError'; }
}

const SLOVENIA_BOX = {minLat: 45.38, maxLat: 46.92, minLon: 13.32, maxLon: 16.66}; // + ~5 km buffer
const toLngLat = (g: OsmGeometry): LngLat => [g.lon, g.lat];
const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
const percent = (value: number, reference: number) => 100 * (value - reference) / reference;
const fmt = (value: number) => `${Math.round(value)} m`;

function find(overpass: OverpassFile, ref: OsmRef): OsmElement {
  const element = overpass.elements.find(item => item.type === ref.type && item.id === ref.id);
  if (!element) throw new TrailBuildError(`Source data lacks ${ref.type} ${ref.id}; refetch the trail sources.`);
  return element;
}
/** What a key point is, from its own OSM tags. */
const kindOf = ({tags = {}}: OsmElement) => tags.tourism === 'alpine_hut' ? 'hut' : tags.place ? 'place' : tags.natural ?? 'place';
/** Points describing an OSM element: a node, a way's vertices or a relation's member vertices. */
function elementPoints(element: OsmElement): LngLat[] {
  if (element.type === 'node') return [[element.lon!, element.lat!]];
  if (element.type === 'way') return (element.geometry ?? []).map(toLngLat);
  return (element.members ?? []).flatMap(member => (member.geometry ?? []).map(toLngLat));
}
function minDistanceToLine(points: readonly LngLat[], line: readonly LngLat[]) {
  return Math.min(...points.map(([longitude, latitude]) => nearestOnLine({latitude, longitude}, line).distanceMeters));
}

/** The source line exactly as built: chained relation members, trimmed at the sourced trailhead (V3). */
export function sourceLine(config: TrailConfig, overpass: OverpassFile) {
  const relation = find(overpass, {type: 'relation', id: config.relationId});
  if (relation.version !== config.relationVersion) {
    throw new TrailBuildError(`OSM relation ${config.relationId} is v${relation.version}, config pins v${config.relationVersion}; re-review before updating.`);
  }
  const ways = (relation.members ?? []).filter(member => member.type === 'way' && member.geometry?.length)
    .map(member => ({id: member.ref, coordinates: member.geometry!.map(toLngLat)}));
  const chained = chainWays(ways);
  let line = chained.segments[0] ?? [];
  const head = {latitude: config.trailhead.latitude, longitude: config.trailhead.longitude};
  let trimmedMeters = 0, startOffsetMeters: number;
  if (config.trailhead.trim) {
    const cut = trimStartAt(line, head);
    line = cut.line; trimmedMeters = cut.removedMeters; startOffsetMeters = cut.offsetMeters;
  } else startOffsetMeters = line.length ? lngLatDistance(line[0]!, [head.longitude, head.latitude]) : Infinity;
  return {relation, ways, chained, line, trimmedMeters, startOffsetMeters};
}
/** Points at which elevation must be sampled for this trail (25 m spacing, all vertices kept). */
export const elevationSamplePoints = (config: TrailConfig, overpass: OverpassFile) => densify(sourceLine(config, overpass).line);

export function buildTrail(config: TrailConfig, overpass: OverpassFile, elevationFile: ElevationFile | null): {trail: VerifiedTrail; checks: TrailCheck[]} {
  const published = homeRoutes.find(route => route.id === config.routeId);
  if (!published) throw new TrailBuildError(`Unknown catalogue route ${config.routeId}.`);
  const source = sourceLine(config, overpass);
  const {relation, ways, chained} = source;
  let line = source.line;
  const trimmed = source.trimmedMeters, startOffset = source.startOffsetMeters;
  const checks: TrailCheck[] = [];
  const check = (id: TrailCheck['id'], label: string, passed: boolean, detail: string) => checks.push({id, label, passed, detail});
  check('V2', 'Neprekinjena trasa', chained.gaps.length === 0 && chained.segments.length === 1,
    chained.gaps.length ? `Gaps: ${chained.gaps.map(gap => `${fmt(gap.meters)} after way ${gap.afterWay}`).join(', ')}` : `${ways.length} ways joined into one line`);
  const all = line.every(([lon, lat]) => lat >= SLOVENIA_BOX.minLat && lat <= SLOVENIA_BOX.maxLat && lon >= SLOVENIA_BOX.minLon && lon <= SLOVENIA_BOX.maxLon);
  check('V1', 'Veljavne koordinate v Sloveniji', line.length >= 2 && all, `${line.length} vertices inside the Slovenia bounding box`);
  const end = line.at(-1)!;
  let endOffset: number;
  if (config.destination.kind === 'point') endOffset = lngLatDistance(end, [config.destination.longitude, config.destination.latitude]);
  else {
    const outline = elementPoints(find(overpass, config.destination.osm));
    endOffset = Math.min(...outline.slice(1).map((_, i) => nearestOnLine({latitude: end[1], longitude: end[0]}, [outline[i]!, outline[i + 1]!]).distanceMeters));
  }
  check('V3', 'Začetek in cilj ustrezata viru', startOffset <= config.trailhead.maxMeters && endOffset <= config.destination.maxMeters,
    `Start ${fmt(startOffset)} from ${config.trailhead.label}${trimmed ? ` (trimmed ${fmt(trimmed)})` : ''}; end ${fmt(endOffset)} from ${config.destination.label}`);

  const cumulative = cumulativeMeters(line);
  const keyResults = config.keyPoints.map(point => {
    const points = elementPoints(find(overpass, point.osm));
    const projections = points.map(([longitude, latitude]) => ({p: [longitude, latitude] as LngLat, n: nearestOnLine({latitude, longitude}, line, cumulative)}));
    const best = projections.reduce((a, b) => b.n.distanceMeters < a.n.distanceMeters ? b : a);
    return {point, best};
  });
  const avoidResults = config.avoid.map(item => ({item, meters: minDistanceToLine(elementPoints(find(overpass, item.osm)), line)}));
  check('V4', 'Trasa poteka mimo ključnih točk opisa',
    keyResults.every(({point, best}) => best.n.distanceMeters <= point.maxMeters) && avoidResults.every(({item, meters}) => meters >= item.minMeters),
    [...keyResults.map(({point, best}) => `${point.label} ${fmt(best.n.distanceMeters)}`), ...avoidResults.map(({item, meters}) => `not via ${item.label}: ${fmt(meters)} away`)].join('; '));

  const length = lineMeters(line);
  if (published.distanceMeters !== undefined) {
    const diff = percent(length, published.distanceMeters);
    check('V5', 'Dolžina ustreza objavljeni', Math.abs(diff) <= config.thresholds.lengthPercent,
      `${fmt(length)} vs published ${fmt(published.distanceMeters)} (${diff.toFixed(1)} %)`);
  }
  check('V8', 'Velikost trase', line.length <= MAX_TRAIL_VERTICES && length <= 100_000, `${line.length} vertices, ${fmt(length)}`);

  // Elevation (§5.3, V9). Samples must belong to exactly this densified line.
  const dense = densify(line);
  let elevations: (number | null)[] = line.map(() => null);
  let stats = {ascentMeters: null as number | null, descentMeters: null as number | null, minElevationMeters: null as number | null, maxElevationMeters: null as number | null};
  let profile: [number, number][] | null = null;
  if (config.elevation.status === 'verified') {
    if (!elevationFile || JSON.stringify(elevationFile.coordinates) !== JSON.stringify(dense)) {
      throw new TrailBuildError(`Elevation samples for ${config.routeId} do not match the current line; refetch elevation.`);
    }
    if (elevationFile.elevations.some(value => value === null)) throw new TrailBuildError('Elevation samples contain gaps.');
    const raw = elevationFile.elevations as number[];
    const along = cumulativeMeters(dense);
    const smooth = smoothAlong(raw, along);
    const climb = thresholdClimb(smooth);
    const maxStep = Math.max(...raw.slice(1).map((value, i) => Math.abs(value - raw[i]!)));
    const spots = config.spotHeights.map(spot => {
      const index = dense.reduce((best, p, i) => lngLatDistance(p, [spot.longitude, spot.latitude]) < lngLatDistance(dense[best]!, [spot.longitude, spot.latitude]) ? i : best, 0);
      return {spot, sampled: raw[index]!, offset: lngLatDistance(dense[index]!, [spot.longitude, spot.latitude])};
    });
    const ascentDiff = published.ascentMeters === undefined ? null : percent(climb.ascent, published.ascentMeters);
    check('V9', 'Kakovost višinskih podatkov',
      maxStep <= config.thresholds.maxStepMeters && spots.every(s => s.offset <= 75 && Math.abs(s.sampled - s.spot.elevationMeters) <= config.thresholds.spotHeightMeters),
      `max 25 m step ${maxStep.toFixed(1)} m; ${spots.map(s => `${s.spot.label} ${Math.round(s.sampled)}/${s.spot.elevationMeters} m`).join('; ')}`);
    if (ascentDiff !== null) {
      check('V6', 'Vzpon ustreza objavljenemu', Math.abs(ascentDiff) <= config.thresholds.ascentPercent,
        `${fmt(climb.ascent)} vs published ${fmt(published.ascentMeters!)} (${ascentDiff.toFixed(1)} %)`);
    }
    // Every original vertex is kept by densify, in order.
    let j = 0;
    elevations = line.map(vertex => {
      while (j < dense.length && (dense[j]![0] !== round(vertex[0], 6) || dense[j]![1] !== round(vertex[1], 6))) j++;
      return round(raw[j]!, 1);
    });
    stats = {ascentMeters: Math.round(climb.ascent), descentMeters: Math.round(climb.descent),
      minElevationMeters: Math.round(Math.min(...raw)), maxElevationMeters: Math.round(Math.max(...raw))};
    profile = downsampleProfile(along, smooth);
  }
  if (checks.some(item => !item.passed)) throw new TrailBuildError(`Trail ${config.routeId} failed verification.`, checks);

  const coordinates = line.map((vertex, i) => [vertex[0], vertex[1], elevations[i] ?? null] as [number, number, number | null]);
  const operator = relation.tags?.operator ?? null;
  const candidate = {
    routeId: config.routeId, version: config.version,
    geometry: {type: 'LineString' as const, coordinates},
    stats: {distanceMeters: Math.round(length), ...stats},
    profile,
    elevation: config.elevation.status === 'verified' ? {...config.elevation, retrievedAt: elevationFile!.retrievedAt} : config.elevation,
    keyPoints: keyResults.map(({point, best}) => ({label: point.label, kind: kindOf(find(overpass, point.osm)), osmId: `${point.osm.type}/${point.osm.id}`, alongMeters: Math.round(best.n.alongMeters),
      latitude: best.p[1], longitude: best.p[0]})).sort((a, b) => a.alongMeters - b.alongMeters),
    trimmedStartMeters: Math.round(trimmed),
    provenance: {tier: 'osm' as const,
      relation: {id: config.relationId, version: relation.version!, timestamp: relation.timestamp!, name: relation.tags?.name ?? config.itinerary.name,
        operator, url: `https://www.openstreetmap.org/relation/${config.relationId}`, wayCount: ways.length},
      osmBase: overpass.osm3s?.timestamp_osm_base ?? overpass.retrievedAt,
      licence: {name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, attribution: '© OpenStreetMap contributors',
      itinerary: config.itinerary, retrievedAt: overpass.retrievedAt, verifiedAt: config.verifiedAt, review: config.review},
    checks,
    contentHash: fingerprintOf({c: coordinates, p: profile}),
  };
  const parsed = VerifiedTrailSchema.safeParse(candidate);
  if (!parsed.success) throw new TrailBuildError(`Built trail ${config.routeId} is invalid: ${parsed.error.issues[0]?.message}`, checks);
  return {trail: parsed.data, checks};
}
