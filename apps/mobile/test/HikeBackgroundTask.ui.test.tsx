import { beforeEach, expect, jest, test } from '@jest/globals';

// The OS task entry point: mockDefined once at module load, only forwards to the hub, and an orphan (no session marker) stops itself.
type Handler = (body: {data?: {locations?: unknown[]}; error?: {message: string} | null}) => Promise<void>;
const mockDefined = new Map<string, Handler>();
const mockStop = jest.fn(async (_name: string) => undefined);
let mockStarted = true;
jest.mock('expo-task-manager', () => ({isTaskDefined: (name: string) => mockDefined.has(name), defineTask: (name: string, handler: Handler) => { mockDefined.set(name, handler); }}));
jest.mock('expo-location', () => ({
  Accuracy: {High: 4}, ActivityType: {Fitness: 3},
  hasStartedLocationUpdatesAsync: jest.fn(async () => mockStarted), stopLocationUpdatesAsync: (name: string) => { mockStarted = false; return mockStop(name); },
  isBackgroundLocationAvailableAsync: jest.fn(async () => true),
}));

const location = (t: number, speed = 1.2) => ({timestamp: t, coords: {latitude: 46.05, longitude: 14.5, accuracy: 8, speed, altitude: null, altitudeAccuracy: null, heading: null}});
beforeEach(() => { mockStarted = true; mockStop.mockClear(); });

test('the task is mockDefined under one name; importing twice does not redefine it', () => {
  jest.isolateModules(() => { require('../src/hike/background/background-task'); });
  const names = [...mockDefined.keys()];
  expect(names).toEqual(['walkie-f7-hike-location']);
});

test('without an active hike (no session marker) the task records nothing and stops the OS tracking', async () => {
  jest.isolateModules(() => { require('../src/hike/background/background-task'); });
  const handler = mockDefined.get('walkie-f7-hike-location')!;
  await handler({data: {locations: [location(1000)]}});
  expect(mockStop).toHaveBeenCalledWith('walkie-f7-hike-location');
});

test('an OS error and an empty batch are harmless', async () => {
  jest.isolateModules(() => { require('../src/hike/background/background-task'); });
  const handler = mockDefined.get('walkie-f7-hike-location')!;
  await expect(handler({error: {message: 'boom'}})).resolves.toBeUndefined();
  await expect(handler({data: {locations: []}})).resolves.toBeUndefined();
  expect(mockStop).not.toHaveBeenCalled();
});

test('a speed of -1 (unknown) becomes null in the fix mapping', () => {
  const { fixFromLocation } = require('../src/hike/background/location-mapping') as typeof import('../src/hike/background/location-mapping');
  expect(fixFromLocation(location(5, -1) as never).speedMps).toBeNull();
  expect(fixFromLocation(location(5, 1.5) as never)).toEqual({t: 5, latitude: 46.05, longitude: 14.5, accuracyM: 8, speedMps: 1.5});
});
