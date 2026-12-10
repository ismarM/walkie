import { registerRootComponent } from 'expo';
import App from './App';
import { isBackgroundGateOpen } from './src/hike/background/background-gate';

// F7-4 (development gate): the OS location task must be defined at module load, before React. Only when the gate is open, and a missing
// native module (a build without expo-task-manager) must never stop the app from starting.
if (isBackgroundGateOpen()) {
  try { require('./src/hike/background/background-task'); } catch { /* background tracking stays unavailable; foreground hikes are unaffected */ }
}
registerRootComponent(App);
