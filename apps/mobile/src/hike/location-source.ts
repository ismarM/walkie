import * as Location from 'expo-location';
import type { Fix } from '@walkie/shared';
import { deviceBackground } from './background/device-background';
import { isBackgroundGateOpen } from './background/background-gate';
import { fixFromLocation } from './background/location-mapping';

/** F7-3 foreground location boundary. The hike engine never imports expo-location: it only sees `Fix` values. */
export type AccessResult = {ok: true} | {ok: false; reason: 'denied' | 'blocked' | 'services_off' | 'unavailable'};
export type FixSubscription = {remove(): void | Promise<void>};
/**
 * F7-4 (experimental, development gate). Present on a `LocationSource` only when background tracking may be offered at all; the
 * controller treats every failure as "not available" and falls back to foreground tracking with an explicit notice.
 */
export interface BackgroundTracking {
  /** Gate open AND the native build contains the background location mode. */
  isAvailable(): Promise<boolean>;
  /** The OS location updates are registered right now. */
  isRunning(): Promise<boolean>;
  /** Writes the session marker, then starts OS updates. `remove()` closes the marker first, then stops the OS updates. Rejects when unavailable. */
  start(session: {uid: string; hikeId: string}, onFixes: (fixes: Fix[]) => void, onError: (error: unknown) => void): Promise<FixSubscription>;
  /** Fixes the OS recorded for this hike after `afterT` (used by restore after the app was terminated). */
  recovered(hikeId: string, afterT: number): Promise<Fix[]>;
  /** Deletes the hike's journal. */
  clear(hikeId: string): Promise<void>;
  /** Stops any OS tracking that no active hike owns. */
  reconcile(activeHikeId: string | null): Promise<void>;
}
export interface LocationSource {
  /** Checks services and the While Using permission, asking only when the system will show the dialog. */
  ensureAccess(): Promise<AccessResult>;
  /** The current permission without asking (used when the app returns to the foreground during a hike). */
  checkAccess(): Promise<AccessResult>;
  watch(onFix: (fix: Fix) => void, onError: (error: unknown) => void): Promise<FixSubscription>;
  background?: BackgroundTracking;
}

const failure = (permission: {status: string; canAskAgain: boolean}): AccessResult => ({ok: false, reason: permission.status === 'denied' && !permission.canAskAgain ? 'blocked' : 'denied'});

/**
 * Foreground by default (F7-2/3): `watchPositionAsync`, no background permission. Background tracking exists only as the optional
 * `background` capability, present only when the development gate is open (F7-4); the F7-0 spike has not been verified on a device.
 */
export const deviceLocationSource: LocationSource = {
  background: isBackgroundGateOpen() ? deviceBackground : undefined,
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
        location => onFix(fixFromLocation(location)));
      return subscription;
    } catch (error) { onError(error); return {remove() {}}; }
  },
};
