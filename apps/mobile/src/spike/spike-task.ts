import { AppState } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import type * as Location from 'expo-location';
import { appendEvent } from './log';

// F7-0 spike only. The task must be defined at module load (top level), before any React code runs, so the OS can wake the app for it.
export const SPIKE_TASK = 'walkie-f7-0-location';
export const LAUNCH_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const fixEvent = (src: 'watch' | 'task', location: Location.LocationObject) => ({
  t: Date.now(), launch: LAUNCH_ID, appState: (AppState.currentState ?? 'unknown'), kind: 'fix' as const, src, ts: location.timestamp,
  lat: location.coords.latitude, lon: location.coords.longitude, acc: location.coords.accuracy, alt: location.coords.altitude,
  altAcc: location.coords.altitudeAccuracy, speed: location.coords.speed,
});

TaskManager.defineTask<{locations: Location.LocationObject[]}>(SPIKE_TASK, async ({data, error}) => {
  if (error) { appendEvent({t: Date.now(), launch: LAUNCH_ID, appState: (AppState.currentState ?? 'unknown'), kind: 'mark', note: `task error: ${error.message}`}); return; }
  for (const location of data?.locations ?? []) appendEvent(fixEvent('task', location));
});
