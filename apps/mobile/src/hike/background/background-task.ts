import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import { fixFromLocation } from './location-mapping';
import { backgroundHub } from './device-hub';
import { BACKGROUND_TASK_NAME } from './task-name';

/**
 * Imported once at app start (`index.ts`), and only when the development gate is open: a task must be defined at module load, before
 * React, so the OS can run it. The task only forwards fixes to the hub; the hub decides (session marker) whether anything may happen.
 */
if (!TaskManager.isTaskDefined(BACKGROUND_TASK_NAME)) {
  TaskManager.defineTask<{locations?: Location.LocationObject[]}>(BACKGROUND_TASK_NAME, async ({data, error}) => {
    if (error) { backgroundHub.fail(error); return; }
    await backgroundHub.deliver((data?.locations ?? []).map(fixFromLocation));
  });
}
