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
