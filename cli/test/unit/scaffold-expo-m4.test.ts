import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const manifestFor = (observability: Manifest['infra']['observability']) => {
  const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
  manifest.infra.observability = observability;
  return manifest;
};

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), '{}');
};

const scaffold = async (observability: Manifest['infra']['observability']) => {
  const root = tempDir();
  const manifest = manifestFor(observability);
  writeFiles(root, projectFiles(manifest));
  const { written } = await runScaffold(root, manifest, fakeGenerate);
  return { written, read: (path: string) => readFileSync(join(root, path), 'utf8') };
};

describe('Sentry in the Expo app', () => {
  it('[C-SEN-02] without Sentry: no dependency, an empty hook file, no mention', async () => {
    expect(planScaffold(manifestFor('none')).packs).not.toContain('sentry-expo');
    const { written, read } = await scaffold('none');
    for (const path of written.filter((p) => p.startsWith('apps/mobile/'))) expect(read(path), path).not.toMatch(/sentry/i);
    expect(read('apps/mobile/src/observability.ts')).toContain('export {};');
  });

  it('refuses the install script of the Sentry CLI, which nothing here needs', async () => {
    const allowed = async (observability: 'sentry' | 'none') => parse((await scaffold(observability)).read('pnpm-workspace.yaml')).allowBuilds;
    expect((await allowed('sentry'))['@sentry/cli']).toBe(false);
    expect(await allowed('none')).not.toHaveProperty('@sentry/cli');
  });

  it('with Sentry: the pack overwrites the hook of the app pack', () => {
    const { packs } = planScaffold(manifestFor('sentry'));
    expect(packs.indexOf('sentry-expo')).toBeGreaterThan(packs.indexOf('ts-expo'));
  });

  it('with Sentry: SDK, test, DSN variable and no source map upload', async () => {
    const { written, read } = await scaffold('sentry');
    expect(JSON.parse(read('apps/mobile/package.json')).dependencies['@sentry/react-native']).toBe('~8.28.1');
    expect(written).toContain('apps/mobile/src/observability.test.ts');
    expect(read('apps/mobile/src/observability.ts')).toContain('process.env.EXPO_PUBLIC_SENTRY_DSN');
    expect(read('apps/mobile/.env.example')).toMatch(/^EXPO_PUBLIC_SENTRY_DSN=$/m);
    expect(read('apps/mobile/README.md')).toContain('EXPO_PUBLIC_SENTRY_DSN');
    // @sentry/core ships ES modules to React Native, which jest has to transpile.
    expect(read('apps/mobile/jest.config.js')).toContain("replace('@sentry/react-native', '@sentry/')");
    // The config plugin only adds upload steps, which fail a build that has no auth token.
    expect(read('apps/mobile/app.json')).not.toContain('sentry');
    // An empty value is rejected by eas-cli, so eas.json does not declare the variable.
    expect(read('apps/mobile/eas.json')).not.toContain('SENTRY');
  });
});
