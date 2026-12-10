import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold, versions } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

type Manifest = ReturnType<typeof loadPreset>;
type Eas = { build: Record<string, { env?: { EXPO_PUBLIC_API_URL?: string } }> };
type App = { expo: { ios: { bundleIdentifier: string }; android: { package: string } } };

const preset = (mutate: (m: Manifest) => void = () => {}, name = 'nest-next-expo-pg') => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' });
  mutate(manifest);
  return manifest;
};

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), '{}');
};

const scaffold = async (manifest = preset()) => {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return root;
};

const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
const WORKFLOW = '.github/workflows/mobile-release.yml';

describe('[C-EAS-01] eas.json', () => {
  it('has the three profiles, pins pnpm and holds no secret', async () => {
    const root = await scaffold();
    const eas = JSON.parse(read(root, 'apps/mobile/eas.json'));
    expect(Object.keys(eas.build)).toEqual(['development', 'preview', 'production']);
    for (const profile of Object.values<{ pnpm: string }>(eas.build)) expect(profile.pnpm).toBe(versions().pnpm);
    expect(eas.cli).toEqual({ version: `>= ${versions()['eas-cli']}`, appVersionSource: 'remote' });
    expect(eas.build.development).toMatchObject({ developmentClient: true, distribution: 'internal' });
    expect(eas.build.preview.distribution).toBe('internal');
    expect(eas.build.production.autoIncrement).toBe(true);
    // The domain is not known when scaffolding; the release workflow refuses this value.
    for (const name of ['preview', 'production']) expect(eas.build[name].env).toEqual({ EXPO_PUBLIC_API_URL: 'https://example.com' });
    expect(eas).not.toHaveProperty('submit');
  });
});

describe('[C-EAS-01] mobile-release.yml', () => {
  const workflow = async () => parseYaml(read(await scaffold(), WORKFLOW));

  it('runs only by hand, and production waits for the mobile-prod environment', async () => {
    const { on, jobs, permissions } = await workflow();
    expect(Object.keys(on)).toEqual(['workflow_dispatch']);
    expect(on.workflow_dispatch.inputs.profile.options).toEqual(['preview', 'production']);
    expect(on.workflow_dispatch.inputs.profile.default).toBe('preview');
    expect(on.workflow_dispatch.inputs.platform.options).toEqual(['all', 'android', 'ios']);
    expect(permissions).toEqual({ contents: 'read' });
    expect(Object.keys(jobs)).toEqual(['build']);
    expect(jobs.build.environment).toBe("${{ inputs.profile == 'production' && 'mobile-prod' || 'mobile-preview' }}");
  });

  it('builds with a pinned action and CLI, never submits, and keeps inputs out of the scripts', async () => {
    const { jobs } = await workflow();
    const steps = jobs.build.steps as { uses?: string; run?: string; with?: Record<string, string>; env?: Record<string, string> }[];
    const action = steps.find((step) => step.uses?.startsWith('expo/expo-github-action@'))!;
    // Every third-party action of the job that holds the token is pinned by commit.
    for (const { uses } of steps) if (uses && !uses.startsWith('actions/')) expect(uses).toMatch(/@[0-9a-f]{40}$/);
    expect(action.with).toMatchObject({ 'eas-version': versions()['eas-cli'], token: '${{ secrets.EXPO_TOKEN }}' });
    const scripts = steps.map((step) => step.run ?? '').join('\n');
    expect(scripts).toContain('eas build --platform "$PLATFORM" --profile "$PROFILE" --non-interactive --no-wait');
    expect(scripts).not.toMatch(/submit|\$\{\{/);
  });

  /** Runs the guard step of the generated workflow against the generated app. */
  const guard = async (profile: string, change: (eas: Eas, app: App) => void = () => {}, token = 'token') => {
    const root = await scaffold();
    const dir = join(root, 'apps/mobile');
    const eas = JSON.parse(read(dir, 'eas.json'));
    const app = JSON.parse(read(dir, 'app.json'));
    change(eas, app);
    writeFileSync(join(dir, 'eas.json'), JSON.stringify(eas));
    writeFileSync(join(dir, 'app.json'), JSON.stringify(app));
    const step = parseYaml(read(root, WORKFLOW)).jobs.build.steps.find((s: { name?: string }) => s.name === 'Check the release settings');
    return spawnSync('bash', ['-eo', 'pipefail', '-c', step.run], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, PROFILE: profile, EXPO_TOKEN: token },
    });
  };

  const url = (value: string | undefined) => (eas: Eas) => {
    for (const name of ['preview', 'production']) eas.build[name]!.env!.EXPO_PUBLIC_API_URL = value;
  };
  const realApp = (eas: Eas, app: App) => {
    url('https://shop.acme.test')(eas);
    app.expo.ios.bundleIdentifier = app.expo.android.package = 'test.acme.shop';
  };

  it.each(['preview', 'production'])('refuses the placeholder, empty or plain-http API address (%s)', async (profile) => {
    for (const value of ['https://example.com', 'https://api.example.com', 'https://', 'not a url', '', undefined, 'http://shop.acme.test']) {
      const result = await guard(profile, (eas, app) => {
        realApp(eas, app);
        url(value)(eas);
      });
      expect([value, result.status]).toEqual([value, 1]);
      expect(result.stderr).toContain('::error::Set EXPO_PUBLIC_API_URL');
      expect(result.stderr).not.toContain('Invalid URL');
    }
  });

  it('refuses the default bundle id for production only', async () => {
    const defaultId = (eas: Eas) => url('https://shop.acme.test')(eas);
    expect((await guard('preview', defaultId)).status).toBe(0);
    const result = await guard('production', defaultId);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('com.example.demo');
  });

  it('passes a configured project and fails without EXPO_TOKEN', async () => {
    expect((await guard('production', realApp)).status).toBe(0);
    const result = await guard('production', realApp, '');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('EXPO_TOKEN');
  });
});

describe('which projects get the release workflow', () => {
  it('adds it last, for a mobile app with GitHub Actions', () => {
    expect(planScaffold(preset()).packs.at(-1)).toBe('eas-github');
    expect(planScaffold(preset(() => {}, 'nest-next-pg')).packs).not.toContain('eas-github');
  });

  it('keeps eas.json but adds no workflow without GitHub Actions', async () => {
    const manifest = preset((m) => (m.workflow.git = 'gitlab'));
    expect(planScaffold(manifest).packs).not.toContain('eas-github');
    const root = await scaffold(manifest);
    expect(existsSync(join(root, 'apps/mobile/eas.json'))).toBe(true);
    expect(existsSync(join(root, WORKFLOW))).toBe(false);
    expect(read(root, 'CLAUDE.md')).not.toContain('mobile-release');
  });

  it('records the release command in the project profile', async () => {
    expect(read(await scaffold(), 'CLAUDE.md')).toContain('`gh workflow run mobile-release.yml -f profile=preview`');
    expect(read(await scaffold(preset(() => {}, 'nest-next-pg')), 'CLAUDE.md')).not.toContain('mobile-release');
  });
});
