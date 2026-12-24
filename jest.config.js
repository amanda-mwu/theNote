const moduleNameMapper = { '^@/(.*)$': '<rootDir>/src/$1' };
const live = '<rootDir>/tests/data/live.test.ts';

/** Database tests (`tests/db`) run with Node's own test runner: `npm run test:db`. */
module.exports = {
  reporters: ['default', 'github-actions', '<rootDir>/jest.failures.js'],
  projects: [
    {
      displayName: 'app',
      preset: 'jest-expo',
      testMatch: ['<rootDir>/tests/**/*.test.{ts,tsx}', '<rootDir>/src/**/*.test.{ts,tsx}'],
      testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/db/', live],
      moduleNameMapper,
    },
    {
      // Plain Node: the React Native preset replaces `fetch` with a stand-in.
      displayName: 'live',
      testEnvironment: 'node',
      testMatch: [live],
      transform: { '\\.[jt]sx?$': ['babel-jest', { caller: { name: 'metro', bundler: 'metro', platform: 'ios' } }] },
      moduleNameMapper,
    },
  ],
};
