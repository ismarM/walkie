module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/test/**/*.ui.test.tsx'],
  moduleNameMapper: {'^@walkie/shared$': '<rootDir>/../../packages/shared/src/index.ts'},
  clearMocks: true,
};
