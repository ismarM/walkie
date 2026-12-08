import { registerRootComponent } from 'expo';

// F7-0 spike: `EXPO_PUBLIC_F7_SPIKE=1` replaces the app with the GPS feasibility tool (no sign-in, no network). Normal runs are unchanged.
if (process.env.EXPO_PUBLIC_F7_SPIKE === '1') {
  require('./src/spike/spike-task'); // the background task must be defined at launch, before any component renders
  const {GpsSpikeScreen} = require('./src/spike/GpsSpikeScreen') as typeof import('./src/spike/GpsSpikeScreen');
  const {SafeAreaProvider} = require('react-native-safe-area-context') as typeof import('react-native-safe-area-context');
  const {createElement} = require('react') as typeof import('react');
  registerRootComponent(() => createElement(SafeAreaProvider, null, createElement(GpsSpikeScreen)));
} else {
  const App = (require('./App') as typeof import('./App')).default;
  registerRootComponent(App);
}
