import type * as Location from 'expo-location';
import type { Fix } from '@walkie/shared';

/** The single place where an expo location becomes a `Fix` (foreground watch and background task share it). A speed of -1 means unknown. */
export const fixFromLocation = (location: Location.LocationObject): Fix => ({
  t: location.timestamp, latitude: location.coords.latitude, longitude: location.coords.longitude,
  accuracyM: location.coords.accuracy ?? null, speedMps: location.coords.speed !== null && location.coords.speed >= 0 ? location.coords.speed : null,
});
