import * as Location from 'expo-location';
import { nativeHikeFiles } from '../hike-files';
import { createBackgroundHub } from './background-hub';
import { BACKGROUND_TASK_NAME } from './task-name';

/** The process-wide hub over the real files. Shared by the OS task (headless) and by the controller's capability. */
export const backgroundHub = createBackgroundHub({
  files: nativeHikeFiles, now: () => Date.now(),
  stopOs: async () => { if (await Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK_NAME)) await Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME); },
});
