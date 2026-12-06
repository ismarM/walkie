// Native persistence boundary; domain hooks and their serialization remain real.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// Native location boundary (F5S). The real wrapper in src/device-location.ts stays under test; nothing grants permission by default.
jest.mock('expo-location', () => ({
  Accuracy: {Balanced: 3},
  hasServicesEnabledAsync: jest.fn(async () => true),
  getForegroundPermissionsAsync: jest.fn(async () => ({granted: false, status: 'undetermined', canAskAgain: true})),
  requestForegroundPermissionsAsync: jest.fn(async () => ({granted: false, status: 'denied', canAskAgain: true})),
  getCurrentPositionAsync: jest.fn(async () => ({coords: {latitude: 46.3692, longitude: 14.1136}})),
  watchPositionAsync: jest.fn(),
}));
jest.mock('../src/saved/cloud', () => ({fetchRecords: jest.fn(async () => []), pushRecord: jest.fn(async () => {})}));
beforeEach(async () => {await require('@react-native-async-storage/async-storage').clear();});
beforeEach(() => {
  const cloud = require('../src/saved/cloud');
  cloud.fetchRecords.mockResolvedValue([]);
  cloud.pushRecord.mockResolvedValue(undefined);
});
