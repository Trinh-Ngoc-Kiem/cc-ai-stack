module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testEnvironment: 'node',
  testRegex: 'src/.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  // The generated Prisma client imports its own files with a .js extension.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  collectCoverageFrom: ['src/**/*.ts', '!src/generated/**', '!src/main.ts', '!src/env.ts', '!src/**/*.module.ts', '!src/configure-app.ts', '!src/**/*.dto.ts'],
  coverageThreshold: { global: { lines: __COVERAGE__, statements: __COVERAGE__ } },
};
