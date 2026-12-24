import { cumulativeMeters, nearestOnLine, type LngLat } from '../geo';
import type { MapFrame } from './contract';
import { latitudeAt, longitudeAt, mercatorX, mercatorY, metersPerUnit } from './frame';

// Splits a route into A4 map pages (spec §3.3). Pure, so the catalogue script prepares exactly the areas the app will ask for.
export const MAP_SIZES_MM = {portrait: {width: 190, height: 240}, landscape: {width: 270, height: 156}} as const;
export type Orientation = keyof typeof MAP_SIZES_MM;
/** Whole-number scales; the first one that fits is used. 25 000 is the smallest scale unless the page limit is reached. */
const FINE_SCALES = [10_000, 12_500, 15_000, 20_000, 25_000] as const;
const COARSE_SCALES = [30_000, 40_000, 50_000, 75_000, 100_000, 150_000, 200_000] as const;
export const SMALLEST_DETAIL_SCALE = 25_000;
export const MAX_MAP_SHEETS = 6;
/** Free border around the route, so pins and the surroundings of the route stay visible. */
const MARGIN_MM = 9;
const OVERLAP_METERS = 400;
/** A page is only turned sideways when it stays upright at a clearly smaller scale. */
const GOOD_PORTRAIT_SCALE = 20_000;

export type MapSheet = {frame: MapFrame; orientation: Orientation; widthMm: number; heightMm: number; scale: number; fromMeters: number; toMeters: number};
export type SheetLayout = {sheets: MapSheet[]; reducedScale: boolean};

type XY = {x: number; y: number; along: number};
type Box = {x0: number; y0: number; x1: number; y1: number};
const grow = (box: Box | null, p: XY): Box => box
  ? {x0: Math.min(box.x0, p.x), y0: Math.min(box.y0, p.y), x1: Math.max(box.x1, p.x), y1: Math.max(box.y1, p.y)}
  : {x0: p.x, y0: p.y, x1: p.x, y1: p.y};

/** The route in Mercator units, with each plan point placed where it belongs along the line. */
function pathOf(line: readonly LngLat[], points: readonly LngLat[]): XY[] {
  const cumulative = cumulativeMeters(line);
  const path = line.map(([lon, lat], i) => ({x: mercatorX(lon), y: mercatorY(lat), along: cumulative[i]!}));
  const extra = points.map(([longitude, latitude]) => ({x: mercatorX(longitude), y: mercatorY(latitude),
    along: nearestOnLine({latitude, longitude}, line, cumulative).alongMeters}));
  return [...path, ...extra].sort((a, b) => a.along - b.along);
}
function frameAround(box: Box, scale: number, orientation: Orientation, unitMeters: number): MapFrame {
  const size = MAP_SIZES_MM[orientation], unitPerMm = scale / 1000 / unitMeters;
  const x = (box.x0 + box.x1) / 2, y = (box.y0 + box.y1) / 2, w = size.width * unitPerMm / 2, h = size.height * unitPerMm / 2;
  return {west: longitudeAt(x - w), east: longitudeAt(x + w), north: latitudeAt(y - h), south: latitudeAt(y + h)};
}
function fits(box: Box, scale: number, orientation: Orientation, unitMeters: number) {
  const size = MAP_SIZES_MM[orientation], unitPerMm = scale / 1000 / unitMeters;
  return box.x1 - box.x0 <= (size.width - 2 * MARGIN_MM) * unitPerMm && box.y1 - box.y0 <= (size.height - 2 * MARGIN_MM) * unitPerMm;
}
const sheet = (box: Box, scale: number, orientation: Orientation, unitMeters: number, from: number, to: number): MapSheet => ({
  frame: frameAround(box, scale, orientation, unitMeters), orientation, widthMm: MAP_SIZES_MM[orientation].width, heightMm: MAP_SIZES_MM[orientation].height,
  scale, fromMeters: Math.round(from), toMeters: Math.round(to)});

/** Best page for one stretch of the route: upright if the scale stays good, otherwise whichever way shows more detail. */
function pageFor(path: readonly XY[], unitMeters: number, scales: readonly number[]): MapSheet {
  const box = path.reduce<Box | null>(grow, null)!;
  const best = (orientation: Orientation) => scales.find(scale => fits(box, scale, orientation, unitMeters)) ?? Number.POSITIVE_INFINITY;
  const portrait = best('portrait'), landscape = best('landscape');
  const orientation: Orientation = portrait <= GOOD_PORTRAIT_SCALE || portrait <= landscape ? 'portrait' : 'landscape';
  return sheet(box, Math.min(orientation === 'portrait' ? portrait : landscape, scales.at(-1)!), orientation, unitMeters, path[0]!.along, path.at(-1)!.along);
}
function split(path: readonly XY[], unitMeters: number, scale: number): MapSheet[] | null {
  const sheets: MapSheet[] = [];
  for (let start = 0; ;) {
    let end = start;
    for (const orientation of ['portrait', 'landscape'] as const) {
      let box: Box | null = null, i = start;
      for (; i < path.length; i++) { const next = grow(box, path[i]!); if (!fits(next, scale, orientation, unitMeters)) break; box = next; }
      end = Math.max(end, i - 1);
    }
    sheets.push(pageFor(path.slice(start, end + 1), unitMeters, scale === SMALLEST_DETAIL_SCALE ? FINE_SCALES : [scale]));
    if (end >= path.length - 1) return sheets;
    if (sheets.length >= MAX_MAP_SHEETS) return null;
    // The next page repeats the last stretch, so the reader can find the place again.
    let next = end;
    while (next > start + 1 && path[end]!.along - path[next - 1]!.along <= OVERLAP_METERS) next--;
    if (next <= start) return null;
    start = next;
  }
}
/** Long straight stretches get extra vertices, so a page never has to end far from where it could. */
function densified(path: XY[], stepMeters = 100): XY[] {
  return path.flatMap((point, i) => {
    const previous = path[i - 1];
    const parts = previous ? Math.min(2000, Math.ceil((point.along - previous.along) / stepMeters)) : 1;
    return Array.from({length: Math.max(1, parts)}, (_, k) => { const t = (k + 1) / Math.max(1, parts);
      return previous ? {x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t, along: previous.along + (point.along - previous.along) * t} : point; });
  });
}

export function layoutSheets(line: readonly LngLat[], points: readonly LngLat[] = []): SheetLayout {
  if (line.length < 2) return {sheets: [], reducedScale: false};
  const path = densified(pathOf(line, points));
  const unitMeters = metersPerUnit(line[Math.floor(line.length / 2)]![1]);
  for (const scale of [SMALLEST_DETAIL_SCALE, ...COARSE_SCALES]) {
    const sheets = split(path, unitMeters, scale);
    if (sheets) return {sheets, reducedScale: scale > SMALLEST_DETAIL_SCALE};
  }
  return {sheets: [], reducedScale: true};
}

/** One frame around the whole route for a map of any size (the overview on page 1). */
export function overviewFrame(line: readonly LngLat[], points: readonly LngLat[], widthMm: number, heightMm: number, marginMm = 9): MapFrame {
  const box = pathOf(line, points).reduce<Box | null>(grow, null)!;
  const minimum = 1000 / metersPerUnit(line[0]![1]);
  const perMm = Math.max(Math.max(box.x1 - box.x0, minimum) / (widthMm - 2 * marginMm), (box.y1 - box.y0) / (heightMm - 2 * marginMm));
  const x = (box.x0 + box.x1) / 2, y = (box.y0 + box.y1) / 2;
  return {west: longitudeAt(x - perMm * widthMm / 2), east: longitudeAt(x + perMm * widthMm / 2), north: latitudeAt(y - perMm * heightMm / 2), south: latitudeAt(y + perMm * heightMm / 2)};
}
