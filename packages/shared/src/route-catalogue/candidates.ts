import { cumulativeMeters, lineLengthMeters } from '../geo';
import { assembleLine } from './geometry';
import { displayName } from './classify';
import { approxMeters, assembleRings, inRings, PointGrid, samplePolyline } from './spatial';
import type { ExtractFile, ExtractRelation, Gateway, LonLat, Rejection, RejectionCode, RouteSource } from './types';

// F6C C1: structural evaluation of one OSM hiking relation against the raw extract (spec §4.2, §5.3).
// Pure and deterministic. The result either carries a rebuildable source record or one named rejection.

export const LIMITS = {minLengthMeters: 1000, maxLengthMeters: 35_000, majorRoadShare: 0.15, insideSloveniaShare: 0.9, selfOverlapShare: 0.2,
  loopMeters: 150, startAccessMeters: 75, endDestinationMeters: 75, featureCorridorMeters: 100} as const;

const MAJOR_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link']);
const EXCLUDED_ROLES = /^(stop|platform|guidepost|information|alternative|excursion|approach)/;
const CYCLING = new Set(['lcn', 'rcn', 'ncn', 'icn']);
const NETWORKS = new Set(['lwn', 'rwn', 'nwn', 'iwn']);
const DESTINATION_PRIORITY = ['peak', 'hut', 'lake', 'saddle', 'pass', 'shelter', 'viewpoint', 'waterfall', 'cave', 'castle', 'church', 'place'];
const DESTINATION_STRENGTH: Record<string, number> = {peak: 5, hut: 4, lake: 4, saddle: 3, pass: 3, shelter: 3, viewpoint: 3, waterfall: 3, cave: 3, castle: 3, church: 3, place: 1};
const START_PRIORITY = ['trailhead', 'parking', 'bus-stop', 'hut', 'shelter', 'pass', 'place'];
const START_STRENGTH: Record<string, number> = {trailhead: 3, parking: 3, 'bus-stop': 2, place: 2, road: 1, hut: 1, shelter: 1, pass: 1};
export const KEY_POINT_KINDS = new Set(['peak', 'saddle', 'pass', 'hut', 'shelter', 'lake', 'viewpoint', 'waterfall', 'cave', 'castle', 'church', 'place']);

type FeatureItem = {id: string; kind: string; name: string | null; ele: string | null; lat: number; lon: number};
export type Context = {boundary: LonLat[][]; features: PointGrid<FeatureItem>; roads: PointGrid<string>};

export function buildContext(extract: ExtractFile): Context {
  const features = new PointGrid<FeatureItem>();
  for (const [id, kind, name, lat, lon, ele] of extract.features) features.add([lon, lat], {id, kind, name, ele, lat, lon});
  for (const area of extract.areas) for (const p of area.p) features.add(p, {id: area.id, kind: area.kind, name: area.name, ele: null, lat: p[1], lon: p[0]});
  const roads = new PointGrid<string>();
  for (const road of extract.roads) for (const p of samplePolyline(road.p, 20)) roads.add(p, road.c);
  return {boundary: assembleRings(extract.boundary), features, roads};
}

export type Evaluated =
  | {ok: true; source: Omit<RouteSource, 'elevation'>; line: LonLat[]; peaks: {osmId: string; name: string | null; lat: number; lon: number; ele: number}[]; assembly: 'member-order' | 'geometry-order'}
  | {ok: false; rejection: Rejection};

const reject = (relation: ExtractRelation, name: string | null, code: RejectionCode, check: string, detail: string): Evaluated =>
  ({ok: false, rejection: {relationId: relation.id, version: relation.version, name, code, check, detail}});

const gateway = (item: FeatureItem | null, kind: string, meters: number): Gateway => ({kind, name: item?.name ?? null, osmId: item?.id ?? null, distanceMeters: Math.round(meters)});

function startAccess(context: Context, point: LonLat): Gateway | null {
  const near = context.features.near(point, 100).filter(f => START_PRIORITY.includes(f.item.kind));
  const best = START_PRIORITY.map(kind => near.find(f => f.item.kind === kind)).find(Boolean);
  if (best) return gateway(best.item, best.item.kind, best.meters);
  const road = context.roads.near(point, LIMITS.startAccessMeters)[0];
  return road ? gateway(null, 'road', road.meters) : null;
}
function endDestination(context: Context, point: LonLat): Gateway | null {
  const near = context.features.near(point, LIMITS.endDestinationMeters).filter(f => DESTINATION_PRIORITY.includes(f.item.kind));
  const best = DESTINATION_PRIORITY.map(kind => near.find(f => f.item.kind === kind)).find(Boolean);
  return best ? gateway(best.item, best.item.kind, best.meters) : null;
}

const normalise = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Loose place-name match: equal after removing accents and punctuation, or one contains the other (≥ 4 letters). */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = normalise(a), y = normalise(b);
  return x.length > 0 && y.length > 0 && (x === y || (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))));
}
const PLACE_NAME_METERS = 600;
export type EvaluateOptions = {elevationAt?: (longitude: number, latitude: number) => number | null};

export function evaluateRelation(relation: ExtractRelation, extract: ExtractFile, context: Context, options: EvaluateOptions = {}): Evaluated {
  const tags = relation.tags;
  const {name} = displayName(tags);
  if (tags.network && CYCLING.has(tags.network)) return reject(relation, name, 'not-hiking-network', 'C1', `network=${tags.network} is a cycling network`);
  if (tags.network && !NETWORKS.has(tags.network)) return reject(relation, name, 'not-hiking-network', 'C1', `network=${tags.network}`);
  if (!name) return reject(relation, null, 'no-name', 'C10', 'No usable name and no from/to.');

  const members = relation.members.filter(([type, , role]) => type === 'w' && !EXCLUDED_ROLES.test(role));
  if (!members.length) return reject(relation, name, 'no-geometry', 'C2', 'The relation has no way members.');
  const ways = members.map(([, ref]) => ({id: ref, way: extract.ways[String(ref)]}));
  const missing = ways.filter(item => !item.way);
  if (missing.length) return reject(relation, name, 'incomplete-geometry', 'C1', `${missing.length} member way(s) are not in the Slovenia extract (outside the country or without geometry).`);

  const assembled = assembleLine(ways.map(item => ({id: item.id, coordinates: item.way!.coords})));
  if (assembled.status !== 'ok') return reject(relation, name, assembled.status === 'gap' ? 'assembly-gap' : assembled.status === 'branching' ? 'assembly-branching' : 'no-geometry', 'C2', assembled.detail);
  let line = assembled.line;
  const length = lineLengthMeters(line);
  if (length < LIMITS.minLengthMeters || length > LIMITS.maxLengthMeters) {
    return reject(relation, name, 'length-out-of-range', 'C3', `${Math.round(length)} m (allowed ${LIMITS.minLengthMeters}–${LIMITS.maxLengthMeters} m)`);
  }

  const lengths = ways.map(item => lineLengthMeters(item.way!.coords));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  if (ways.some(item => item.way!.tags.highway === 'via_ferrata' || item.way!.tags.via_ferrata_scale)) return reject(relation, name, 'via-ferrata', 'C1', 'Contains a via ferrata (out of scope for F6C).');
  if (ways.some(item => ['no', 'private'].includes(item.way!.tags.access ?? '') || ['no', 'private'].includes(item.way!.tags.foot ?? ''))) {
    return reject(relation, name, 'restricted-access', 'C1', 'A member way is tagged access/foot = no or private.');
  }
  const major = ways.reduce((sum, item, i) => sum + (MAJOR_ROADS.has(item.way!.tags.highway ?? '') ? lengths[i]! : 0), 0) / total;
  if (major > LIMITS.majorRoadShare) return reject(relation, name, 'road-walk', 'C6', `${Math.round(major * 100)} % of the length is on primary or secondary roads.`);

  const samples = samplePolyline(line, 25);
  const inside = samples.filter(p => inRings(p, context.boundary)).length / samples.length;
  if (!context.boundary.length || !inRings(line[0]!, context.boundary) || inside < LIMITS.insideSloveniaShare) {
    return reject(relation, name, 'outside-slovenia', 'C1', `Start inside Slovenia: ${context.boundary.length ? inRings(line[0]!, context.boundary) : 'no boundary'}; ${Math.round(inside * 100)} % of the line inside.`);
  }

  // C5 self-overlap: samples with another sample within 10 m that is more than 150 m away along the line.
  const along = cumulativeMeters(samples);
  const grid = new PointGrid<number>();
  samples.forEach((p, i) => grid.add(p, i));
  const overlapping = samples.filter((p, i) => grid.near(p, 10).some(other => Math.abs(along[other.item]! - along[i]!) > 150)).length / samples.length;
  if (overlapping > LIMITS.selfOverlapShare) return reject(relation, name, 'self-overlap', 'C5', `${Math.round(overlapping * 100)} % of the line overlaps itself (out-and-back).`);

  // C4 standalone hike. Orientation: the assembled direction, or reversed when only that way round makes sense.
  const looksLoop = approxMeters(line[0]!, line.at(-1)!) <= LIMITS.loopMeters;
  // A village node sits at its centre, so a route that starts at the edge of a village needs a wider reach than a summit.
  const nameNear = (point: LonLat) => context.features.near(point, 150).find(f => f.item.name && ['place', 'hut', 'peak', 'pass', 'saddle'].includes(f.item.kind))?.item.name
    ?? context.features.near(point, PLACE_NAME_METERS).filter(f => f.item.name && f.item.kind === 'place').sort((a, b) => a.meters - b.meters)[0]?.item.name ?? null;
  const forward = {start: startAccess(context, line[0]!), end: looksLoop ? null : endDestination(context, line.at(-1)!)};
  const backward = {start: startAccess(context, line.at(-1)!), end: looksLoop ? null : endDestination(context, line[0]!)};
  const ok = (o: typeof forward) => o.start !== null && (looksLoop || o.end !== null);
  const score = (o: typeof forward) => (o.end ? DESTINATION_STRENGTH[o.end.kind] ?? 0 : 2) - 0.5 * (START_STRENGTH[o.start?.kind ?? 'road'] ?? 1);
  // Direction: the published "A – B" name decides whenever it matches the places at the two ends (never publish a
  // descent under an ascent's name). Otherwise the only valid direction, then the lower start, then gateway strength.
  const parts = (name ?? '').split(' – ');
  const nameFrom = parts.length >= 2 ? parts[0]! : tags.from ?? null, nameTo = parts.length >= 2 ? parts.at(-1)! : tags.to ?? null;
  const first = nameNear(line[0]!), last = nameNear(line.at(-1)!);
  const vote = (a: string | null, b: string | null) => (sameName(nameFrom, a) ? 1 : 0) + (sameName(nameTo, b) ? 1 : 0);
  const names = looksLoop ? 0 : vote(first, last) - vote(last, first);
  let reversed = false;
  if (names !== 0) reversed = names < 0;
  else if (!ok(forward) && ok(backward)) reversed = true;
  else if (ok(forward) && ok(backward) && !looksLoop) {
    const low = options.elevationAt?.(line[0]![0], line[0]![1]), high = options.elevationAt?.(line.at(-1)![0], line.at(-1)![1]);
    const climb = low != null && high != null && Math.abs(high - low) >= 20 ? high - low : 0;
    if (climb !== 0) reversed = climb < 0;
    else reversed = score(backward) > score(forward) + 0.01;
  }
  const chosen = reversed ? backward : forward;
  if (reversed) line = [...line].reverse();
  if (chosen.start === null) return reject(relation, name, 'start-not-reachable', 'C4', 'Neither end has a road, trailhead, car park, bus stop, hut or place within reach.');
  if (!looksLoop && chosen.end === null) return reject(relation, name, 'end-not-destination', 'C4', 'The end is not a peak, hut, lake, saddle, viewpoint or other named destination (a section between junctions).');
  // Long-distance trails are published only as stages that stand alone: both ends need a name (a fragment with no named
  // ends cannot be told apart from its siblings, and nobody plans a day around it).
  const longDistance = (tags.network === 'iwn' || tags.network === 'nwn') || /\b(stage|etapa)\b/i.test(name ?? '');
  const endsNamed = looksLoop || (Boolean(names !== 0 ? nameFrom : nameNear(line[0]!)) && Boolean(names !== 0 ? nameTo : chosen.end?.name || nameNear(line.at(-1)!)));
  if (longDistance && !endsNamed) return reject(relation, name, 'long-distance-fragment', 'C4', 'A section of a long-distance trail whose start and end are not both named places, so it is not a stand-alone hike.');
  const loopEnd = {loop: true as const, kind: 'loop' as const, name: null, osmId: null, distanceMeters: Math.round(approxMeters(line[0]!, line.at(-1)!))};
  const end = looksLoop ? loopEnd : {...chosen.end!, loop: false as const};

  // Features within the corridor, for key points and spot heights.
  const seen = new Map<string, [string, string, string | null, number, number]>();
  const peaks = new Map<string, {osmId: string; name: string | null; lat: number; lon: number; ele: number}>();
  for (const p of samplePolyline(line, 25)) for (const {item, meters} of context.features.near(p, LIMITS.featureCorridorMeters)) {
    if (KEY_POINT_KINDS.has(item.kind) && item.name && !seen.has(item.id)) seen.set(item.id, [item.id, item.kind, item.name, item.lat, item.lon]);
    if (item.kind === 'peak' && item.ele && meters <= 40 && !peaks.has(item.id) && Number.isFinite(Number.parseFloat(item.ele))) {
      peaks.set(item.id, {osmId: item.id, name: item.name, lat: item.lat, lon: item.lon, ele: Number.parseFloat(item.ele)});
    }
  }
  const sourceWays = ways.map(item => ({id: item.id, tags: item.way!.tags, coords: item.way!.coords}));
  const startName = looksLoop ? tags.from?.trim() || nameNear(line[0]!) : names !== 0 ? nameFrom : nameNear(line[0]!);
  const endName = looksLoop ? null : names !== 0 ? nameTo : chosen.end?.name || nameNear(line.at(-1)!) || null;
  return {
    ok: true, assembly: assembled.method, line,
    peaks: [...peaks.values()].sort((a, b) => a.osmId.localeCompare(b.osmId)),
    source: {
      reversed, relation: {id: relation.id, version: relation.version, timestamp: relation.timestamp, tags: pruneTags(tags)}, ways: sourceWays,
      evidence: {start: chosen.start, end, startName: startName || null, endName,
        insideSloveniaShare: round3(inside), selfOverlapShare: round3(overlapping), majorRoadShare: round3(major)},
      features: [...seen.values()].sort((a, b) => a[0].localeCompare(b[0])),
    },
  };
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const KEEP_TAGS = ['name', 'from', 'to', 'ref', 'operator', 'network', 'description', 'osmc:symbol', 'roundtrip', 'distance', 'wikidata', 'website', 'colour'];
function pruneTags(tags: Record<string, string>): Record<string, string> {
  return Object.fromEntries(KEEP_TAGS.filter(key => tags[key] !== undefined).map(key => [key, tags[key]!.slice(0, 400)]));
}

/**
 * Near-duplicate removal (spec §5.5): two routes whose lines overlap ≥ 80 % in both directions (within 25 m) are
 * one route; the one with an operator/ref (then the newer relation) is kept. Editorial relations always win.
 */
export function findDuplicates(routes: readonly {id: number; line: readonly LonLat[]; operator: boolean; ref: boolean; timestamp: string}[],
  editorialRelations: ReadonlyMap<number, string>): {id: number; code: 'duplicate' | 'duplicate-of-editorial'; detail: string}[] {
  const samples = routes.map(route => samplePolyline(route.line, 25));
  const grid = new PointGrid<number>();
  samples.forEach((points, index) => points.forEach(p => grid.add(p, index)));
  const covered = routes.map(() => new Map<number, number>());
  samples.forEach((points, a) => points.forEach(p => {
    for (const other of new Set(grid.near(p, 25).map(hit => hit.item))) if (other !== a) covered[a]!.set(other, (covered[a]!.get(other) ?? 0) + 1);
  }));
  const share = (a: number, b: number) => (covered[a]!.get(b) ?? 0) / samples[a]!.length;
  const out = new Map<number, {id: number; code: 'duplicate' | 'duplicate-of-editorial'; detail: string}>();
  routes.forEach((route, i) => {
    const editorial = editorialRelations.get(route.id);
    if (editorial) out.set(route.id, {id: route.id, code: 'duplicate-of-editorial', detail: `Covered by the editorial route ${editorial}.`});
  });
  const rank = (i: number) => [Number(routes[i]!.operator) * 2 + Number(routes[i]!.ref), routes[i]!.timestamp, -routes[i]!.id] as const;
  const better = (a: number, b: number) => { const x = rank(a), y = rank(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2]; };
  for (let a = 0; a < routes.length; a++) for (let b = a + 1; b < routes.length; b++) {
    if (out.has(routes[a]!.id) || out.has(routes[b]!.id)) continue;
    if (share(a, b) >= 0.8 && share(b, a) >= 0.8) {
      const [keep, drop] = better(a, b) ? [a, b] : [b, a];
      out.set(routes[drop]!.id, {id: routes[drop]!.id, code: 'duplicate', detail: `Overlaps relation ${routes[keep]!.id} by ${Math.round(share(drop, keep) * 100)} %.`});
    }
  }
  return [...out.values()].sort((x, y) => x.id - y.id);
}
