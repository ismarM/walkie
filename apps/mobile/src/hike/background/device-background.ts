import * as Location from 'expo-location';
import { backgroundHub } from './device-hub';
import { isBackgroundGateOpen } from './background-gate';
import { createBackgroundTracking, type OsLocationTask } from './background-tracking';
import { BACKGROUND_TASK_NAME } from './task-name';

/**
 * Real background capability (expo-location + expo-task-manager). Foreground permission ("While Using") is all this asks for:
 * "Always" is never requested. Whether iOS then keeps delivering fixes with the screen locked is exactly what the F7-0 device spike
 * must establish; until then this stays behind the development gate and the controller verifies from the data (gaps) rather than assuming.
 */
const options = (): Location.LocationTaskOptions => ({
  accuracy: Location.Accuracy.High,            // same as the foreground watch; BestForNavigation costs more battery for little gain on foot
  distanceInterval: 5, timeInterval: 2000,
  activityType: Location.ActivityType.Fitness,
  pausesUpdatesAutomatically: false,           // proposal; auto-pause may delay the first fix after a rest: decided by the F7-0 battery runs
  showsBackgroundLocationIndicator: true,      // the blue pill: the user can always see that Walkie is tracking
  foregroundService: {notificationTitle: 'Walkie spremlja pohod', notificationBody: 'Sledenje lokacije teče, dokler pohoda ne končaš ali začasno ustaviš.'},
});

export const expoLocationTask: OsLocationTask = {
  async available() { return isBackgroundGateOpen() && await Location.isBackgroundLocationAvailableAsync(); },
  running: () => Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK_NAME),
  start: () => Location.startLocationUpdatesAsync(BACKGROUND_TASK_NAME, options()),
  stop: () => Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME),
};
export const deviceBackground = createBackgroundTracking(backgroundHub, expoLocationTask);
