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
// F5P profile boundary. By default an existing, skipped, empty profile: the app opens exactly as before F5P.
const existingProfile = () => ({kind: 'found', data: {schemaVersion: 1, onboarding: {status: 'skipped', version: 1, at: '2026-12-01T00:00:00.000Z'},
  homeRegion: null, preferredAreas: [], experience: null, pace: null, hikeLength: null, updatedAt: '2026-12-01T00:00:00.000Z'}});
jest.mock('../src/profile/cloud', () => ({fetchProfile: jest.fn(), saveProfile: jest.fn()}));
// UI7 account deletion boundary; the real one runs against the Firestore emulator (test/firestore.test.mjs).
jest.mock('../src/account/cloud-data', () => ({deleteCloudData: jest.fn(async () => {})}));
beforeEach(async () => {await require('@react-native-async-storage/async-storage').clear();});
beforeEach(() => {
  const cloud = require('../src/saved/cloud');
  cloud.fetchRecords.mockResolvedValue([]);
  cloud.pushRecord.mockResolvedValue(undefined);
  const profile = require('../src/profile/cloud');
  profile.fetchProfile.mockReset(); profile.saveProfile.mockReset();
  profile.fetchProfile.mockImplementation(async () => existingProfile());
  profile.saveProfile.mockResolvedValue(undefined);
});
// No UI test may reach the network by accident (the catalogue provider fetches on mount when an API URL is set).
// Tests that need a response install their own fetch.
global.fetch = jest.fn(async () => { throw new Error('Network is disabled in UI tests.'); });
// F7 native boundaries: the hike files live in a memory map and keep-awake is a no-op in unit/UI tests.
jest.mock('../src/hike/hike-files', () => {
  const data = new Map();
  return {nativeHikeFiles: {
    read: async name => data.get(name) ?? null, write: async (name, text) => { data.set(name, text); }, append: async (name, text) => { data.set(name, (data.get(name) ?? '') + text); }, remove: async name => { data.delete(name); },
    rename: async (from, to) => { const v = data.get(from); if (v !== undefined) { data.delete(from); data.set(to, v); } }, list: async () => [...data.keys()],
  }};
});
jest.mock('expo-keep-awake', () => ({activateKeepAwakeAsync: jest.fn(async () => {}), deactivateKeepAwake: jest.fn(async () => {})}));
