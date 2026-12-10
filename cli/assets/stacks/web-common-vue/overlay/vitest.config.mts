import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    coverage: { include: ['src/items/**'], thresholds: { lines: __COVERAGE__, statements: __COVERAGE__ } },
  },
});
