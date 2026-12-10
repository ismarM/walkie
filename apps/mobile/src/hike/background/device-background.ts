import * as Location from 'expo-location';
import { backgroundHub } from './device-hub';
import { isBackgroundGateOpen } from './background-gate';
import { BACKGROUND_TASK_NAME } from './task-name';
import type { BackgroundTracking } from '../location-source';

/**
 * Real background capability (expo-location + expo-task-manager). Foreground permission ("While Using") is all this asks for:
 * "Always" is never requested. Whether iOS then keeps delivering fixes with the screen locked is exactly what the F7-0 device spike
 * must establish; until then this stays behind the development gate and the controller verifies from the data (gaps) rather than assuming.
 */
const OPTIONS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.High,            // same as the foreground watch; BestForNavigation costs more battery for little gain on foot
  distanceInterval: 5, timeInterval: 2000,
  activityType: Location.ActivityType.Fitness,
  pausesUpdatesAutomatically: false,           // proposal; auto-pause may delay the first fix after a rest: decided by the F7-0 battery runs
  showsBackgroundLocationIndicator: true,      // the blue pill: the user can always see that Walkie is tracking
  foregroundService: {notificationTitle: 'Walkie spremlja pohod', notificationBody: 'Sledenje lokacije teče, dokler pohoda ne končaš ali začasno ustaviš.'},
};

async function nativeAvailable(): Promise<boolean> {
  try { return await Location.isBackgroundLocationAvailableAsync(); } catch { return false; }
}
async function osRunning(): Promise<boolean> {
  try { return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK_NAME); } catch { return false; }
}

export const deviceBackground: BackgroundTracking = {
  async isAvailable() { return isBackgroundGateOpen() && await nativeAvailable(); },
  async isRunning() { return osRunning(); },
  async start(session, onFixes, onError) {
    if (!isBackgroundGateOpen() || !await nativeAvailable()) throw new Error('Background tracking is not available in this build.');
    await backgroundHub.open(session);                         // the marker is durable before the OS may deliver anything
    backgroundHub.setListener({onFixes, onError});
    try { await Location.startLocationUpdatesAsync(BACKGROUND_TASK_NAME, OPTIONS); }
    catch (error) { await backgroundHub.close().catch(() => undefined); throw error; }
    let removed: Promise<void> | null = null;
    return {remove: () => {
      removed ??= (async () => {
        await backgroundHub.close();                           // the marker goes first: a late OS delivery becomes a no-op
        try { if (await osRunning()) await Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME); } catch { /* the orphan rule in the hub stops it on its next delivery */ }
      })();
      return removed;
    }};
  },
  recovered: (hikeId, afterT) => backgroundHub.recovered(hikeId, afterT),
  clear: hikeId => backgroundHub.clear(hikeId),
  /** Stops an OS task that no active hike owns (e.g. after a discard that could not reach it, or an app update). */
  async reconcile(activeHikeId) {
    const session = await backgroundHub.session();
    if (session && session.hikeId === activeHikeId) return;
    if (session) { await backgroundHub.close().catch(() => undefined); await backgroundHub.clear(session.hikeId).catch(() => undefined); }
    if (await osRunning()) await Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME).catch(() => undefined);
  },
};
