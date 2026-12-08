module.exports = {
  ...require('../jest.config.js'),
  rootDir: '..',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  globalSetup: '<rootDir>/test/global-setup.js',
  setupFiles: ['<rootDir>/test/use-test-database.js'],
  collectCoverageFrom: undefined,
  coverageThreshold: undefined,
};
