import { toGeoJsonCoordinate, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';

// Deliberately synthetic connection fixture. These are not calculated hiking statistics.
export function createMockPlan(request: HikePlanRequest): HikePlanResponse {
  return {
    route: {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: null,
      geometry: {type: 'LineString', coordinates: [toGeoJsonCoordinate(request.start), toGeoJsonCoordinate(request.end)]}},
    weather: {status: 'unavailable', samples: []},
    pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
  };
}
