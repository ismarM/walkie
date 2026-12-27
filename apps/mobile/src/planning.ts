import type { RouteGeometry } from '@walkie/shared';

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
