import type { HikePlanResponse, PointOfInterest, PreparationRequest } from '@walkie/shared';

// Synthetic data only. No fixtures are used by application runtime modules.
export const now = new Date('2026-11-09T12:00:00Z');
export function preparationRequest(): PreparationRequest {
  return {
    schemaVersion: 1, requestId: 'preparation_1',
    hike: {start: {latitude: 46.53, longitude: 15.60}, end: {latitude: 46.52, longitude: 15.59}, date: '2026-11-12'},
    preferences: {experience: null, availableMinutes: null},
  };
}
export function planningResult(): HikePlanResponse {
  return {
    route: {distanceMeters: 5200, durationSeconds: 7200,
      geometry: {type: 'LineString', coordinates: [[15.60, 46.53], [15.59, 46.52]]}},
    weather: {status: 'unavailable', samples: []},
    pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
  };
}
export function poi(id: number, name = 'Koča'): PointOfInterest {
  return {id: `osm-node-${id}`, name, type: 'mountain_hut', latitude: 46.53, longitude: 15.60};
}
export function forecast() {
  return {latitude: 46.53, longitude: 15.60, date: '2026-11-12',
    temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12};
}
export function deepFreeze(value: unknown): void {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
}
