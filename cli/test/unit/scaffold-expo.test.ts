import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { appIdentifier, MOBILES } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const manifest = (change: (m: Manifest) => void = () => {}, preset = 'nest-next-pg', name = 'demo') => {
  const result = loadPreset(preset, { name, lang: 'en' });
  result.mobile = 'expo';
  change(result);
  return result;
};

const put = (root: string, path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

// Stands in for the official generators: only the files the overlays touch.
const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  put(app, 'package.json', JSON.stringify({
    name: 'generated',
    main: 'expo-router/entry',
    scripts: { start: 'expo start', 'reset-project': 'node ./scripts/reset-project.js' },
    dependencies: { keep: '1', 'expo-image': '1' },
    devDependencies: {},
  }));
  if (step.app !== 'mobile') return;
  for (const path of ['src/components/themed-view.tsx', 'src/app/explore.tsx', 'scripts/reset-project.js', 'assets/images/tabIcons/home.png', 'assets/images/icon.png', '.gitignore']) {
    put(app, path, 'template');
  }
};

const scaffold = async (project: Manifest) => {
  const root = tempDir();
  writeFiles(root, projectFiles(project));
  const result = await runScaffold(root, project, fakeGenerate);
  return { root, result };
};
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

describe('[C-PL-02] plan with Expo', () => {
  it.each([
    ['nest-next-pg', 'ts-nestjs', 'ts-nextjs'],
    ['nest-react-pg', 'ts-nestjs', 'ts-react-vite'],
    ['fastapi-next-pg', 'py-fastapi', 'ts-nextjs'],
  ])('%s plus mobile', (preset, backend, web) => {
    const plan = planScaffold(manifest(() => {}, preset));
    expect(plan.unsupported).toEqual([]);
    expect(plan.later.filter((entry) => entry.startsWith('mobile'))).toEqual([]);
    expect(plan.packs).toEqual(expect.arrayContaining([backend, web, 'ts-expo']));
    expect(plan.packs.indexOf('ts-expo')).toBe(plan.packs.indexOf('web-common') + 1);
    const step = plan.steps.find((s) => s.app === 'mobile')!;
    expect(step.args).toContain('create-expo-app@5.0.0');
    expect(step.args).toContain('expo-template-default@58.0.39');
  });

  it('supports FastAPI with Vite and Expo', () => {
    const project = manifest((m) => { m.frontend.framework = 'react-vite'; }, 'fastapi-next-pg');
    expect(planScaffold(project).unsupported).toEqual([]);
  });
});

describe('[C-PL-03] a mobile stack without a pack', () => {
  it.each(['flutter', 'native', 'kmp', 'auto'] as const)('refuses %s', (mobile) => {
    const plan = planScaffold(manifest((m) => { m.mobile = mobile; }));
    expect(plan.unsupported).toEqual([`mobile = ${mobile} (tested: none, expo)`]);
    expect(plan.packs).not.toContain('ts-expo');
  });
});

describe('[C-PL-04] [C-PL-05] type web-mobile', () => {
  it('needs a mobile app and says what to change', () => {
    const plan = planScaffold(manifest((m) => { m.type = 'web-mobile'; m.mobile = 'none'; }));
    expect(plan.unsupported).toEqual(['mobile = none (tested: expo, or set type: fullstack)']);
  });

  it('does not suggest fullstack when the mobile stack itself has no pack', () => {
    const plan = planScaffold(manifest((m) => { m.type = 'web-mobile'; m.mobile = 'flutter'; }));
    expect(plan.unsupported).toEqual(['mobile = flutter (tested: expo)']);
  });

  it('gives the same result as fullstack when mobile is expo', () => {
    const { packs, steps, unsupported } = planScaffold(manifest((m) => { m.type = 'web-mobile'; }));
    const fullstack = planScaffold(manifest());
    expect(unsupported).toEqual([]);
    expect({ packs, steps }).toEqual({ packs: fullstack.packs, steps: fullstack.steps });
  });
});

describe('scaffold run with Expo', () => {
  it('writes apps/mobile over the template and removes its examples', async () => {
    const { root, result } = await scaffold(manifest());
    const pkg = JSON.parse(read(root, 'apps/mobile/package.json'));
    expect(pkg.name).toBe('mobile');
    expect(pkg.scripts).toMatchObject({
      dev: 'expo start',
      typecheck: 'tsc --noEmit',
      test: 'jest --coverage',
      build: 'expo export --platform android --platform ios --output-dir dist',
    });
    expect(pkg.scripts['reset-project']).toBeUndefined();
    expect(pkg.dependencies.keep).toBe('1');
    expect(pkg.dependencies['expo-image']).toBeUndefined();
    for (const path of ['src/components', 'src/app/explore.tsx', 'scripts', 'assets/images/tabIcons']) {
      expect(existsSync(join(root, 'apps/mobile', path)), path).toBe(false);
    }
    for (const path of ['assets/images/icon.png', 'src/app/index.tsx', 'src/app/_layout.tsx', 'src/items/items-screen.test.tsx', 'jest.config.js', 'eslint.config.js', '.env.example']) {
      expect(existsSync(join(root, 'apps/mobile', path)), path).toBe(true);
    }
    expect(read(root, 'apps/mobile/jest.config.js')).toContain('lines: 80');
    expect(read(root, 'CLAUDE.md')).toContain('jest-expo (mobile)');
    expect(result.later).toEqual(['auth: self-jwt']);
  });

  // The .env file is git-ignored, so without this a changed API address would replay a cached bundle.
  it('rebuilds the mobile app when its .env changes', async () => {
    const { root } = await scaffold(manifest());
    expect(JSON.parse(read(root, 'apps/mobile/turbo.json'))).toEqual({
      extends: ['//'],
      tasks: { build: { inputs: ['$TURBO_DEFAULT$', '.env*'] } },
    });
  });

  it('names the root package so it does not collide with an app', async () => {
    const { root } = await scaffold(manifest(() => {}, 'nest-next-pg', 'mobile'));
    expect(JSON.parse(read(root, 'package.json')).name).toBe('mobile-root');
  });

  it('leaves a project without mobile alone', async () => {
    const { root } = await scaffold(manifest((m) => { m.mobile = 'none'; }));
    expect(existsSync(join(root, 'apps/mobile'))).toBe(false);
    expect(read(root, 'CLAUDE.md')).not.toContain('jest-expo');
  });
});

describe('[C-PL-06] a missing mobile placeholder', () => {
  it('fails and writes nothing', async () => {
    const saved = MOBILES.expo!.values;
    MOBILES.expo!.values = () => ({});
    try {
      const project = manifest();
      const root = tempDir();
      writeFiles(root, projectFiles(project));
      const before = readdirSync(root).sort();
      await expect(runScaffold(root, project, fakeGenerate)).rejects.toThrow('Unknown placeholder __');
      expect(readdirSync(root).sort()).toEqual(before);
    } finally {
      MOBILES.expo!.values = saved;
    }
  });
});

describe('[C-PL-07] identifiers derived from the project name', () => {
  it.each([
    ['demo', 'demo'],
    ['my-app', 'myapp'],
    ['my_app.v2', 'myappv2'],
    // Neither a package segment nor a URL scheme may start with a digit.
    ['123-app', 'app123app'],
    // A Java keyword is not a valid Android package segment.
    ['new', 'appnew'],
  ])('%s -> %s', (name, identifier) => expect(appIdentifier(name)).toBe(identifier));

  it('fills app.json', async () => {
    const { root } = await scaffold(manifest(() => {}, 'nest-next-pg', '123_my.app'));
    const { expo } = JSON.parse(read(root, 'apps/mobile/app.json'));
    expect(expo).toMatchObject({ name: '123_my.app', slug: '123-my-app', scheme: 'app123myapp' });
    expect(expo.ios.bundleIdentifier).toBe('com.example.app123myapp');
    expect(expo.android.package).toBe('com.example.app123myapp');
  });
});
