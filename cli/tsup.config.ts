import { copyFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  // "update" prints the operation notes of the releases in between.
  onSuccess: async () => copyFileSync('../CHANGELOG.md', 'dist/CHANGELOG.md'),
});
