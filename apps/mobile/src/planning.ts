import type { RouteGeometry, WeatherSample } from '@walkie/shared';
import { strings } from './strings';

export function mapSelectionHint(target: 'start' | 'end', start: {latitude: number; longitude: number} | null,
  end: {latitude: number; longitude: number} | null): string {
  if (start && end) return target === 'start' ? strings.bothStartHint : strings.bothEndHint;
  if (target === 'start') return start ? strings.replaceStartHint : strings.startHint;
  return end ? strings.replaceEndHint : strings.endHint;
}

// 003 returns distinct start / midpoint vertex / end samples in route order.
// Match endpoints by location so deduplication never shifts the end into middle.
export function routeWeatherSamples(geometry: RouteGeometry, samples: WeatherSample[]) {
  const at = (coordinate: number[] | undefined) => samples.find(sample =>
    sample.longitude === coordinate?.[0] && sample.latitude === coordinate?.[1]);
  const start = at(geometry.coordinates[0]);
  const end = at(geometry.coordinates[geometry.coordinates.length - 1]);
  const middle = samples.find(sample => sample !== start && sample !== end);
  return [start, middle, end] as const;
}

export function localCalendarDate(now = new Date()): string {
  return [String(now.getFullYear()).padStart(4, '0'), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}
export function mapCoordinates(geometry: RouteGeometry) {
  return geometry.coordinates.map(([longitude, latitude]) => ({latitude, longitude}));
}
// Each input edit or request supersedes every earlier asynchronous result.
export function createRequestVersion() {
  let version = 0;
  return {next: () => ++version, isCurrent: (candidate: number) => candidate === version};
}
// Static region framing a whole route with margin, for non-interactive previews.
export function routeRegion(points: {latitude: number; longitude: number}[]) {
  const latitudes = points.map(point => point.latitude), longitudes = points.map(point => point.longitude);
  const south = Math.min(...latitudes), north = Math.max(...latitudes);
  const west = Math.min(...longitudes), east = Math.max(...longitudes);
  return {latitude: (south + north) / 2, longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * 1.6, 0.01), longitudeDelta: Math.max((east - west) * 1.6, 0.01)};
}
