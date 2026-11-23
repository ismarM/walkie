module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/test/setup.cjs'],
  testMatch: ['<rootDir>/test/**/*.ui.test.tsx'],
  moduleNameMapper: {'^@walkie/shared$': '<rootDir>/../../packages/shared/src/index.ts'},
  clearMocks: true,
};
