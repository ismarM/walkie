import * as Location from 'expo-location';
import type { Fix } from '@walkie/shared';

/** F7-3 foreground location boundary. The hike engine never imports expo-location: it only sees `Fix` values. */
export type AccessResult = {ok: true} | {ok: false; reason: 'denied' | 'blocked' | 'services_off' | 'unavailable'};
export type FixSubscription = {remove(): void};
export interface LocationSource {
  /** Checks services and the While Using permission, asking only when the system will show the dialog. */
  ensureAccess(): Promise<AccessResult>;
  /** The current permission without asking (used when the app returns to the foreground during a hike). */
  checkAccess(): Promise<AccessResult>;
  watch(onFix: (fix: Fix) => void, onError: (error: unknown) => void): Promise<FixSubscription>;
}

const failure = (permission: {status: string; canAskAgain: boolean}): AccessResult => ({ok: false, reason: permission.status === 'denied' && !permission.canAskAgain ? 'blocked' : 'denied'});

/**
 * Foreground only (F7-2/3): no `startLocationUpdatesAsync`, no task, no background permission. The F7-0 spike has not been verified
 * on a device, so nothing here enables background tracking.
 */
export const deviceLocationSource: LocationSource = {
  async checkAccess() {
    try {
      if (!await Location.hasServicesEnabledAsync()) return {ok: false, reason: 'services_off'};
      const permission = await Location.getForegroundPermissionsAsync();
      return permission.granted ? {ok: true} : failure(permission);
    } catch { return {ok: false, reason: 'unavailable'}; }
  },
  async ensureAccess() {
    try {
      if (!await Location.hasServicesEnabledAsync()) return {ok: false, reason: 'services_off'};
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.granted) return {ok: true};
      if (permission.status === 'denied' && !permission.canAskAgain) return {ok: false, reason: 'blocked'};
      permission = await Location.requestForegroundPermissionsAsync();
      return permission.granted ? {ok: true} : failure(permission);
    } catch { return {ok: false, reason: 'unavailable'}; }
  },
  async watch(onFix, onError) {
    try {
      const subscription = await Location.watchPositionAsync(
        // High (not BestForNavigation: more battery for little gain on foot); 5 m distance filter; Android also gets a 2 s time interval.
        {accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 2000},
        location => onFix({t: location.timestamp, latitude: location.coords.latitude, longitude: location.coords.longitude,
          accuracyM: location.coords.accuracy ?? null, speedMps: location.coords.speed !== null && location.coords.speed >= 0 ? location.coords.speed : null}));
      return subscription;
    } catch (error) { onError(error); return {remove() {}}; }
  },
};
