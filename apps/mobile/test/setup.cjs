// Native persistence boundary; domain hooks and their serialization remain real.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../src/saved/cloud', () => ({fetchRecords: jest.fn(async () => []), pushRecord: jest.fn(async () => {})}));
beforeEach(async () => {await require('@react-native-async-storage/async-storage').clear();});
beforeEach(() => {
  const cloud = require('../src/saved/cloud');
  cloud.fetchRecords.mockResolvedValue([]);
  cloud.pushRecord.mockResolvedValue(undefined);
});
