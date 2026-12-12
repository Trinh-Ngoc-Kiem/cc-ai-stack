import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

type Web = 'nextjs' | 'react-vite';
const STACKS: [string, Web, string, string, string][] = [
  ['nest-next-pg', 'nextjs', 'sentry-nestjs', 'sentry-nextjs', 'NEXT_PUBLIC_SENTRY_DSN'],
  ['nest-react-pg', 'react-vite', 'sentry-nestjs', 'sentry-react-vite', 'VITE_SENTRY_DSN'],
  ['fastapi-next-pg', 'nextjs', 'sentry-fastapi', 'sentry-nextjs', 'NEXT_PUBLIC_SENTRY_DSN'],
];

const manifestFor = (name: string, observability: Manifest['infra']['observability']) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' });
  manifest.infra.observability = observability;
  return manifest;
};

const fakeGenerate: Generate = async (step, cwd) => {
  if (step.command === 'uv') return;
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const scaffold = async (manifest: Manifest) => {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  const { written } = await runScaffold(root, manifest, fakeGenerate);
  return { written, read: (path: string) => readFileSync(join(root, path), 'utf8'), has: (path: string) => existsSync(join(root, path)) };
};

const hooks = (name: string, web: Web) => [
  name.startsWith('fastapi') ? 'apps/api/src/app/observability.py' : 'apps/api/src/instrument.ts',
  ...(name.startsWith('fastapi') ? [] : ['apps/api/src/observability.module.ts']),
  web === 'nextjs' ? 'apps/web/src/instrumentation.ts' : 'apps/web/src/observability.ts',
];

describe.each(STACKS)('%s with %s', (name, web, apiPack, webPack, variable) => {
  it('[C-SEN-03] without Sentry: no dependency, empty hook files', async () => {
    const manifest = manifestFor(name, 'none');
    expect(planScaffold(manifest).packs.filter((pack) => pack.startsWith('sentry'))).toEqual([]);
    const { written, read } = await scaffold(manifest);
    for (const path of written.filter((p) => !p.startsWith('docs/') && !p.endsWith('.md') && !p.includes('.env') && !p.endsWith('docker-compose.prod.yml'))) {
      expect(read(path), path).not.toMatch(/sentry/i);
    }
    for (const path of hooks(name, web)) expect(written).toContain(path);
  });

  it('[C-SEN-01] with Sentry: packs after the local stack, before CI and deploy', () => {
    const { packs, later } = planScaffold(manifestFor(name, 'sentry'));
    const at = packs.indexOf('infra-vps-compose');
    expect(packs.slice(at + 1, at + 3)).toEqual([apiPack, webPack]);
    expect(later.join()).not.toContain('observability');
  });

  it('[C-SEN-01] with Sentry: the DSN reaches the web build and both containers', async () => {
    const { read } = await scaffold(manifestFor(name, 'sentry'));
    expect(read('.env.example')).toMatch(/^SENTRY_DSN=$/m);
    expect(read('.env.example')).toMatch(new RegExp(`^${variable}=$`, 'm'));
    expect(read('apps/web/Dockerfile')).toContain(`ARG ${variable}\nENV ${variable}=$${variable}\n`);
    const compose = parseYaml(read('docker-compose.yml'));
    expect(compose.services.api.environment.SENTRY_DSN).toBe('${SENTRY_DSN:-}');
    expect(compose.services.web.environment.SENTRY_DSN).toBe('${SENTRY_DSN:-}');
    expect(compose.services.web.build.args[variable]).toBe(`\${${variable}:-}`);
    const deploy = parseYaml(read('.github/workflows/deploy.yml'));
    const build = deploy.jobs.build.steps.find((step: { with?: { file?: string } }) => step.with?.file === 'apps/web/Dockerfile');
    expect(build.with['build-args']).toBe(`${variable}=\${{ vars.${variable} }}`);
  });

  it('[C-SEN-01] with Sentry: each app depends on the SDK', async () => {
    const { read } = await scaffold(manifestFor(name, 'sentry'));
    const dependencies = (app: string) => Object.keys(JSON.parse(read(`apps/${app}/package.json`)).dependencies ?? {});
    expect(dependencies('web')).toContain(web === 'nextjs' ? '@sentry/nextjs' : '@sentry/react');
    if (name.startsWith('fastapi')) expect(read('apps/api/pyproject.toml')).toContain('"sentry-sdk[fastapi]==');
    else expect(dependencies('api')).toContain('@sentry/nestjs');
  });

  it('[C-SEN-02] with Sentry: the project carries a test for each app', async () => {
    const { written } = await scaffold(manifestFor(name, 'sentry'));
    const tests = written.filter((path) => /(observability|instrument)[^/]*(spec|test)\.ts$|test_observability\.py$/.test(path));
    expect(tests.map((path) => path.split('/')[1]).sort()).toContain('api');
    expect(tests.map((path) => path.split('/')[1]).sort()).toContain('web');
  });
});

describe('another target', () => {
  it('still gets the SDK', () => {
    const manifest = manifestFor('nest-next-pg', 'sentry');
    manifest.infra.target = 'aws-lambda';
    expect(planScaffold(manifest).packs).toContain('sentry-nestjs');
  });

  it('lists an observability tool that has no pack under "later"', () => {
    expect(planScaffold(manifestFor('nest-next-pg', 'datadog')).later).toContain('infra.observability: datadog');
  });
});
