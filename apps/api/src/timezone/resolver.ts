import tzLookup from '@photostructure/tz-lookup';
import { isValidTimeZone } from '@walkie/shared';

// F5: offline coordinate → IANA zone. Pure lookup (no network, no device/home-region input).
// Near borders the library's polygons are approximate; an unresolved point yields null and the
// schedule is then explicitly unavailable instead of guessing a zone.
export type TimeZoneResolver = (point: {latitude: number; longitude: number}) => string | null;
export function createTimeZoneResolver(lookup: (latitude: number, longitude: number) => string = tzLookup): TimeZoneResolver {
  return ({latitude, longitude}) => {
    try {
      const zone = lookup(latitude, longitude);
      return isValidTimeZone(zone) ? zone : null;
    } catch { return null; }
  };
}
/** All-or-nothing: a partial list would silently mislabel waypoints. */
export function resolveWaypointZones(resolve: TimeZoneResolver, points: {latitude: number; longitude: number}[]): string[] | null {
  const zones = points.map(resolve);
  return zones.every((zone): zone is string => zone !== null) ? zones : null;
}
