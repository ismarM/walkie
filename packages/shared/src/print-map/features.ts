import { z } from 'zod';
import type { LngLat } from '../geo';
import { COORDINATE_SCALE, FEATURE_TILE_ZOOM, type AreaKind, type LineKind, type MapFeatures, type PointKind } from './contract';
import { tileFrame, type TileXY } from './frame';

// OpenStreetMap elements -> compact drawable features, cut into tiles. The API (Overpass answers) and the catalogue script
// (the pinned Slovenia extract) use the same code, so both give the same map. Nothing is repaired or invented: broken
// geometry is left out.
const PositionSchema = z.object({lat: z.number(), lon: z.number()});
const GeometrySchema = z.array(PositionSchema.nullable());
export const OsmElementSchema = z.object({
  type: z.enum(['node', 'way', 'relation']), id: z.number(), tags: z.record(z.string(), z.string()).optional(),
  lat: z.number().optional(), lon: z.number().optional(), geometry: GeometrySchema.optional(),
  members: z.array(z.object({type: z.string(), ref: z.number(), role: z.string().optional(), geometry: GeometrySchema.optional()})).optional(),
});
export type OsmElement = z.infer<typeof OsmElementSchema>;
type Tags = Record<string, string>;
export type RawFeatures = {
  lines: {kind: LineKind; line: LngLat[]}[];
  areas: {kind: AreaKind; rings: LngLat[][]}[];
  points: {kind: PointKind; at: LngLat; name: string | null}[];
};

const ROADS: Record<string, LineKind> = {
  motorway: 'major', trunk: 'major', primary: 'major', secondary: 'major', motorway_link: 'major', trunk_link: 'major', primary_link: 'major', secondary_link: 'major',
  tertiary: 'road', tertiary_link: 'road', unclassified: 'road', residential: 'road', living_street: 'road', road: 'road',
  service: 'service', pedestrian: 'service', cycleway: 'service', track: 'track',
  path: 'path', footway: 'path', steps: 'path', bridleway: 'path', via_ferrata: 'ferrata',
};
const LIFTS = new Set(['cable_car', 'gondola', 'chair_lift', 'mixed_lift']);
export function lineKinds(tags: Tags, marked: boolean): LineKind[] {
  const highway = tags.highway ? ROADS[tags.highway] : undefined;
  if (highway) {
    if (tags.area === 'yes' || tags.footway === 'sidewalk' || tags.footway === 'crossing' || tags.service === 'parking_aisle' || tags.indoor === 'yes') return [];
    if (highway === 'path') return [marked ? 'trail' : 'path'];
    return marked && highway !== 'ferrata' && highway !== 'major' ? [highway, 'marked'] : [highway];
  }
  if (tags.tunnel === 'yes' || tags.tunnel === 'culvert') return [];
  if (tags.waterway === 'river' || tags.waterway === 'canal') return ['river'];
  if (tags.waterway === 'stream') return ['stream'];
  if (tags.natural === 'cliff') return ['cliff'];
  if (tags.aerialway && LIFTS.has(tags.aerialway)) return ['lift'];
  if (tags.railway === 'rail' || tags.railway === 'narrow_gauge') return ['rail'];
  return [];
}
export function areaKind(tags: Tags): AreaKind | null {
  if (tags.building && tags.building !== 'no') return 'building';
  if (tags.natural === 'wood' || tags.landuse === 'forest') return 'forest';
  if (tags.natural === 'scree' || tags.natural === 'bare_rock') return 'rock';
  if (tags.natural === 'water' || tags.waterway === 'riverbank' || tags.landuse === 'reservoir') return 'water';
  return null;
}
export function pointKind(tags: Tags): PointKind | null {
  if (tags.information === 'guidepost') return 'signpost';
  if (tags.amenity === 'parking' && tags.access !== 'private' && tags.access !== 'no') return 'parking';
  if (tags.amenity === 'drinking_water' || (tags.natural === 'spring' && tags.drinking_water !== 'no')) return 'drinking';
  if (tags.place === 'town' || tags.place === 'city') return 'town';
  if (tags.place === 'village') return 'village';
  if (tags.place === 'hamlet' || tags.place === 'isolated_dwelling' || tags.place === 'locality') return 'hamlet';
  return null;
}
const isHikingRoute = (tags: Tags) => tags.type === 'route' && (tags.route === 'hiking' || tags.route === 'foot');

const coordinates = (geometry: z.infer<typeof GeometrySchema> | undefined): LngLat[] => (geometry ?? []).flatMap(p => p ? [[p.lon, p.lat] as LngLat] : []);
const same = (a: LngLat, b: LngLat) => a[0] === b[0] && a[1] === b[1];
/** Joins member ways into closed rings; rings that do not close are left out. */
export function closeRings(parts: LngLat[][]): LngLat[][] {
  const open = parts.filter(part => part.length >= 2).map(part => [...part]), rings: LngLat[][] = [];
  while (open.length) {
    const ring = open.pop()!;
    while (!same(ring[0]!, ring.at(-1)!)) {
      const end = ring.at(-1)!;
      const index = open.findIndex(part => same(part[0]!, end) || same(part.at(-1)!, end));
      if (index < 0) break;
      const [part] = open.splice(index, 1) as [LngLat[]];
      ring.push(...(same(part[0]!, end) ? part : [...part].reverse()).slice(1));
    }
    if (ring.length >= 4 && same(ring[0]!, ring.at(-1)!)) rings.push(ring);
  }
  return rings;
}

export function extractFeatures(elements: readonly OsmElement[]): RawFeatures {
  const marked = new Set<number>();
  for (const element of elements) if (element.type === 'relation' && isHikingRoute(element.tags ?? {}))
    for (const member of element.members ?? []) if (member.type === 'way') marked.add(member.ref);
  const result: RawFeatures = {lines: [], areas: [], points: []};
  const seen = new Set<string>();
  for (const element of elements) {
    const tags = element.tags ?? {}, key = `${element.type}/${element.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const point = pointKind(tags), area = areaKind(tags);
    if (element.type === 'node') {
      if (point && element.lon !== undefined && element.lat !== undefined) addPoint(point, [element.lon, element.lat], tags);
      continue;
    }
    if (element.type === 'way') {
      const line = coordinates(element.geometry);
      if (line.length < 2) continue;
      for (const kind of lineKinds(tags, marked.has(element.id))) result.lines.push({kind, line});
      const closed = line.length >= 4 && same(line[0]!, line.at(-1)!);
      if (area && closed) result.areas.push({kind: area, rings: [line]});
      if (point === 'parking') addPoint(point, centre(line), tags);
      continue;
    }
    if (area && tags.type === 'multipolygon') {
      const rings = closeRings((element.members ?? []).filter(member => member.type === 'way').map(member => coordinates(member.geometry)));
      if (rings.length) result.areas.push({kind: area, rings});
    }
  }
  return result;

  function addPoint(kind: PointKind, at: LngLat, tags: Tags) {
    const settlement = kind === 'town' || kind === 'village' || kind === 'hamlet';
    // Only names of settlements are drawn. Signposts are sometimes named after businesses.
    const name = settlement ? tags.name?.trim().slice(0, 120) || null : null;
    if (settlement && !name) return;
    result.points.push({kind, at, name});
  }
}
const centre = (line: readonly LngLat[]): LngLat => {
  const xs = line.map(p => p[0]), ys = line.map(p => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** Douglas–Peucker in metres, without recursion so long forest edges are safe. */
export function simplifyLine(line: readonly LngLat[], toleranceMeters: number): LngLat[] {
  if (line.length < 3) return [...line];
  const kx = 111320 * Math.cos(line[0]![1] * Math.PI / 180), ky = 110574;
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    const ax = line[from]![0] * kx, ay = line[from]![1] * ky, dx = line[to]![0] * kx - ax, dy = line[to]![1] * ky - ay, length2 = dx * dx + dy * dy;
    let worst = -1, distance = toleranceMeters * toleranceMeters;
    for (let i = from + 1; i < to; i++) {
      const px = line[i]![0] * kx - ax, py = line[i]![1] * ky - ay;
      const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > distance) { distance = d; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([from, worst], [worst, to]); }
  }
  return line.filter((_, i) => keep[i]);
}

type Box = [west: number, south: number, east: number, north: number];
/** The pieces of a line inside a box (Liang–Barsky). */
export function clipLine(line: readonly LngLat[], [west, south, east, north]: Box): LngLat[][] {
  const pieces: LngLat[][] = [];
  let current: LngLat[] = [];
  const flush = () => { if (current.length > 1) pieces.push(current); current = []; };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!, dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1, visible = true;
    for (const [p, q] of [[-dx, ax - west], [dx, east - ax], [-dy, ay - south], [dy, north - ay]] as const) {
      if (p === 0) { if (q < 0) visible = false; continue; }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    if (!visible || t0 > t1) { flush(); continue; }
    if (t0 > 0 || !current.length) { flush(); current.push([ax + t0 * dx, ay + t0 * dy]); }
    current.push([ax + t1 * dx, ay + t1 * dy]);
    if (t1 < 1) flush();
  }
  flush();
  return pieces;
}
/** A ring cut to a box (Sutherland–Hodgman). */
export function clipRing(ring: readonly LngLat[], [west, south, east, north]: Box): LngLat[] {
  let points: LngLat[] = [...ring];
  const edges: [(p: LngLat) => boolean, (a: LngLat, b: LngLat) => LngLat][] = [
    [p => p[0] >= west, (a, b) => [west, a[1] + (b[1] - a[1]) * (west - a[0]) / (b[0] - a[0])]],
    [p => p[0] <= east, (a, b) => [east, a[1] + (b[1] - a[1]) * (east - a[0]) / (b[0] - a[0])]],
    [p => p[1] >= south, (a, b) => [a[0] + (b[0] - a[0]) * (south - a[1]) / (b[1] - a[1]), south]],
    [p => p[1] <= north, (a, b) => [a[0] + (b[0] - a[0]) * (north - a[1]) / (b[1] - a[1]), north]],
  ];
  for (const [inside, cross] of edges) {
    const output: LngLat[] = [];
    points.forEach((point, i) => {
      const previous = points[(i + points.length - 1) % points.length]!;
      if (inside(point) !== inside(previous)) output.push(cross(previous, point));
      if (inside(point)) output.push(point);
    });
    points = output;
    if (!points.length) return [];
  }
  return points;
}

export function packLine(line: readonly LngLat[]): number[] {
  const packed: number[] = [];
  let x = 0, y = 0;
  for (const [lon, lat] of line) {
    const nx = Math.round(lon * COORDINATE_SCALE), ny = Math.round(lat * COORDINATE_SCALE);
    if (packed.length && nx === x && ny === y) continue;
    packed.push(nx - x, ny - y); x = nx; y = ny;
  }
  return packed;
}
export function unpackLine(packed: readonly number[]): LngLat[] {
  const line: LngLat[] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < packed.length; i += 2) { x += packed[i]!; y += packed[i + 1]!; line.push([x / COORDINATE_SCALE, y / COORDINATE_SCALE]); }
  return line;
}

export const emptyFeatures = (): MapFeatures => ({lines: {}, areas: {}, points: []});
const AREA_OVERLAP_DEGREES = 0.00004; // neighbouring tiles overlap a little, so no white line shows between them
const boxOf = (parts: readonly (readonly LngLat[])[]): Box => {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const part of parts) for (const [x, y] of part) { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; }
  return box;
};
const overlaps = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** Simplifies once per element (so pieces meet exactly at tile borders) and cuts the result into the requested tiles. */
export function tileFeatures(raw: RawFeatures, tiles: readonly TileXY[]): Map<string, MapFeatures> {
  const lines = raw.lines.map(({kind, line}) => ({kind, line: simplifyLine(line, 1.5), box: boxOf([line])}));
  const areas = raw.areas.map(({kind, rings}) => ({kind, box: boxOf(rings),
    rings: rings.map(ring => simplifyLine(ring, kind === 'building' ? 0.7 : 3)).filter(ring => ring.length >= 4)}));
  const result = new Map<string, MapFeatures>();
  for (const tile of tiles) {
    const frame = tileFrame(tile, FEATURE_TILE_ZOOM), features = emptyFeatures();
    const box: Box = [frame.west, frame.south, frame.east, frame.north];
    const wide: Box = [box[0] - AREA_OVERLAP_DEGREES, box[1] - AREA_OVERLAP_DEGREES, box[2] + AREA_OVERLAP_DEGREES, box[3] + AREA_OVERLAP_DEGREES];
    for (const item of lines) if (overlaps(item.box, box)) for (const piece of clipLine(item.line, box)) {
      const packed = packLine(piece);
      if (packed.length >= 4) (features.lines[item.kind] ??= []).push(packed);
    }
    for (const item of areas) {
      if (!overlaps(item.box, wide) || !item.rings.length) continue;
      if (item.kind === 'building') { // small: kept whole in the tile of its first corner
        if (ownsPoint(box, item.rings[0]![0]!)) (features.areas.building ??= []).push(item.rings.map(ring => packLine(ring.slice(0, -1))));
        continue;
      }
      const rings = item.rings.map(ring => packLine(clipRing(ring.slice(0, -1), wide))).filter(ring => ring.length >= 6);
      if (rings.length) (features.areas[item.kind] ??= []).push(rings);
    }
    for (const {kind, at, name} of raw.points) if (ownsPoint(box, at))
      features.points.push([kind, Math.round(at[0] * COORDINATE_SCALE), Math.round(at[1] * COORDINATE_SCALE), name]);
    result.set(`${tile.x}/${tile.y}`, features);
  }
  return result;
}
const ownsPoint = ([west, south, east, north]: Box, [x, y]: LngLat) => x >= west && x < east && y > south && y <= north;

export function mergeFeatures(parts: readonly MapFeatures[]): MapFeatures {
  const merged = emptyFeatures();
  for (const part of parts) {
    for (const [kind, lines] of Object.entries(part.lines) as [LineKind, number[][]][]) (merged.lines[kind] ??= []).push(...lines);
    for (const [kind, areas] of Object.entries(part.areas) as [AreaKind, number[][][]][]) (merged.areas[kind] ??= []).push(...areas);
    merged.points.push(...part.points);
  }
  return merged;
}
