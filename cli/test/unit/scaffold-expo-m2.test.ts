import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { assetUrl } from '../../src/assets-dir';
import { QUESTIONS } from '../../src/catalog/catalog';
import { runDoctor, type Runner } from '../../src/commands/doctor';
import { detect as detectRepo } from '../../src/detect/detect';
import { memoryRepo } from '../../src/detect/repo';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset, PRESETS } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const preset = (name = 'nest-next-expo-pg') => loadPreset(name, { name: 'demo', lang: 'en' });

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), '{}');
};

const scaffold = async (name: string) => {
  const root = tempDir();
  const manifest = preset(name);
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return (path: string) => readFileSync(join(root, path), 'utf8');
};

const withMobile = async (name: string) => {
  const root = tempDir();
  const manifest = preset(name);
  manifest.mobile = 'expo';
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return (path: string) => readFileSync(join(root, path), 'utf8');
};

describe('preset nest-next-expo-pg', () => {
  it('is listed, loads and is fully tested', () => {
    expect(PRESETS).toContain('nest-next-expo-pg');
    const manifest = preset();
    expect([manifest.type, manifest.mobile]).toEqual(['web-mobile', 'expo']);
    expect(planScaffold(manifest).unsupported).toEqual([]);
  });
});

describe('[C-CAT-01] Expo in the catalog', () => {
  const tier = (field: string, id: string) => QUESTIONS.find((q) => q.field === field)!.options!.find((o) => o.id === id)!.tier;

  it('marks Expo and web + mobile T1, and nothing else on mobile', () => {
    expect([tier('mobile', 'expo'), tier('type', 'web-mobile')]).toEqual(['T1', 'T1']);
    for (const id of ['flutter', 'native', 'kmp']) expect(tier('mobile', id)).not.toBe('T1');
  });
});

describe('[C-CORS-01] CORS is wired only for a project with a mobile app', () => {
  it.each([
    ['nest-next-pg', 'cors-nestjs', 'apps/api/src/configure-app.ts', 'apps/api/src/cors.spec.ts', 'enableCors'],
    ['fastapi-next-pg', 'cors-fastapi', 'apps/api/src/app/main.py', 'apps/api/tests/unit/test_cors.py', 'CORSMiddleware'],
  ])('%s', async (name, pack, entry, test, call) => {
    expect(planScaffold(preset(name)).packs).not.toContain(pack);
    const mobile = preset(name);
    mobile.mobile = 'expo';
    expect(planScaffold(mobile).packs).toContain(pack);

    const read = await withMobile(name);
    expect(read(entry)).toContain(call);
    expect(read(test)).toContain('localhost:8081');
    expect(read('.env.example')).toContain('\nCORS_ORIGINS=\n');
    expect(parseYaml(read('docker-compose.yml')).services.api.environment.CORS_ORIGINS).toBe('${CORS_ORIGINS:-}');
    // Development only: the production stack never receives it.
    expect(read('docker-compose.prod.yml')).not.toContain('CORS_ORIGINS');

    const web = await scaffold(name);
    for (const path of [entry, '.env.example', 'docker-compose.yml']) expect(web(path)).not.toMatch(/CORS/);
  });

  // The mobile packs replace whole files, so a change to the base file must reach them too.
  it.each([
    ['ts-nestjs', 'cors-nestjs', 'src/configure-app.ts'],
    ['py-fastapi', 'cors-fastapi', 'src/app/main.py'],
    ['py-fastapi', 'cors-fastapi', 'src/app/config.py'],
  ])('%s and %s agree on %s', (base, pack, path) => {
    const read = (name: string) => readFileSync(assetUrl(`stacks/${name}/overlay/${path}`), 'utf8');
    // In order: reordering the base file has to reach the replacement as well.
    const replacement = read(pack).split('\n');
    let from = 0;
    const missing = read(base).split('\n').filter((line) => {
      const at = replacement.indexOf(line, from);
      if (at >= 0) from = at + 1;
      return at < 0;
    });
    expect(missing).toEqual([]);
  });
});

describe('Sentry together with a mobile app', () => {
  it('passes both variables to the local API container', async () => {
    const root = tempDir();
    const manifest = preset();
    manifest.infra.observability = 'sentry';
    writeFiles(root, projectFiles(manifest));
    await runScaffold(root, manifest, fakeGenerate);
    const compose = parseYaml(readFileSync(join(root, 'docker-compose.yml'), 'utf8'));
    expect(compose.services.api.environment).toMatchObject({ SENTRY_DSN: '${SENTRY_DSN:-}', CORS_ORIGINS: '${CORS_ORIGINS:-}' });
  });
});

describe('[C-DET-01] detect an Expo app', () => {
  const detect = (files: Record<string, string>) => detectRepo(memoryRepo(files), { name: 'demo', lang: 'en' });
  const deps = (...names: string[]) => JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, '1'])) });

  it('finds it in a monorepo, with evidence', () => {
    const result = detect({
      'pnpm-workspace.yaml': "packages: ['apps/*']\n",
      'apps/api/package.json': deps('@nestjs/core'),
      'apps/web/package.json': deps('next', 'react'),
      'apps/mobile/package.json': deps('expo', 'expo-router', 'react', 'react-native'),
      'apps/mobile/eas.json': '{}',
    });
    expect(result.fields.mobile).toMatchObject({ value: 'expo', confidence: 'high' });
    expect(result.fields.mobile!.evidence.join()).toContain('apps/mobile');
    expect(result.manifest.type).toBe('web-mobile');
  });

  it.each([
    ['apps/mobile/app.json', '{ "expo": { "name": "x" } }'],
    ['app.config.ts', "import type { ExpoConfig } from 'expo/config';\n"],
    ['eas.json', '{}'],
  ])('recognises %s', (path, content) => {
    expect(detect({ [path]: content }).manifest.mobile).toBe('expo');
  });

  // Heroku also uses app.json.
  it('does not take any app.json for Expo', () => {
    expect((detect({ 'app.json': '{ "name": "heroku-app" }' })).manifest.mobile).toBe('none');
  });
});

describe('[C-DOC-01] doctor with a mobile app', () => {
  const run = (name: string, platform: NodeJS.Platform, missing: string[] = []) => {
    const runner: Runner = async (command) => ({ ok: !missing.includes(command), output: '99.0.0' });
    return runDoctor({ runner, manifest: preset(name), nodeVersion: '24.15.0', platform });
  };
  const names = (report: Awaited<ReturnType<typeof run>>) => report.checks.map((c) => c.name);

  it('only warns when there is no simulator tooling', async () => {
    const report = await run('nest-next-expo-pg', 'darwin', ['adb', 'xcodebuild']);
    expect(report.ok).toBe(true);
    for (const name of ['adb', 'xcodebuild']) {
      expect(report.checks.find((c) => c.name === name)).toMatchObject({ ok: false, required: false, hint: expect.stringContaining('Expo Go') });
    }
  });

  it('checks Xcode only on macOS, and nothing for a web project', async () => {
    expect(names(await run('nest-next-expo-pg', 'linux'))).toContain('adb');
    expect(names(await run('nest-next-expo-pg', 'linux'))).not.toContain('xcodebuild');
    expect(names(await run('nest-next-pg', 'darwin'))).not.toContain('adb');
  });
});
