module.exports = {
  preset: 'jest-expo',
  collectCoverageFrom: ['src/items/**/*.{ts,tsx}', 'src/config.ts'],
  coverageThreshold: { global: { lines: __COVERAGE__, statements: __COVERAGE__ } },
};
