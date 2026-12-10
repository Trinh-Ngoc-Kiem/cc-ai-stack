import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { readManaged, writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { nodeSatisfies, planScaffold, type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const preset = (name = 'nest-next-pg', lang: 'en' | 'vi' = 'en') => loadPreset(name, { name: 'demo', lang });
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
const json = (root: string, path: string) => JSON.parse(read(root, path));

const put = (root: string, path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

// Stands in for the official generators: only the files the overlays touch.
const fakeGenerate: Generate = async (step: Step, cwd: string) => {
  const app = join(cwd, step.app);
  put(app, 'package.json', JSON.stringify({
    name: 'generated', packageManager: 'pnpm@1', scripts: { 'test:cov': 'x', start: 'y' },
    dependencies: { keep: '1' }, devDependencies: { oxlint: '1' },
  }));
  put(app, 'README.md', 'generated readme');
  put(app, 'public/favicon.svg', '<svg/>');
};

const initialized = (name = 'nest-next-pg', lang: 'en' | 'vi' = 'en') => {
  const root = tempDir();
  const manifest = preset(name, lang);
  writeFiles(root, projectFiles(manifest));
  return { root, manifest };
};

describe('scaffold plan', () => {
  it.each(['nest-next-pg', 'nest-react-pg'])('supports the preset %s', (name) => {
    const plan = planScaffold(preset(name));
    expect(plan.unsupported).toEqual([]);
    expect(plan.packs).toContain(name === 'nest-next-pg' ? 'ts-nextjs' : 'ts-react-vite');
    expect(plan.packs).toContain('ci-github');
    expect(plan.steps.map((s) => s.app)).toEqual(['api', 'web']);
    for (const step of plan.steps) expect(step.args[1]).toMatch(/@\d+\.\d+\.\d+$/);
  });

  it('lists every field that is not covered by a tested pack', () => {
    const manifest = preset();
    manifest.backend.framework = 'fastify';
    manifest.data.db = 'auto';
    manifest.backend.api = ['rest', 'graphql'];
    const fields = planScaffold(manifest).unsupported.map((r) => r.split(' ')[0]);
    expect(fields).toEqual(['backend.framework', 'backend.api', 'data.db']);
  });

  it('names declared choices it leaves for later, and skips GitHub CI elsewhere', () => {
    const manifest = preset();
    manifest.data.cache = 'redis';
    manifest.frontend.ui = ['tailwind', 'shadcn'];
    manifest.workflow.git = 'gitlab';
    const plan = planScaffold(manifest);
    expect(plan.later).toEqual(['auth: self-jwt', 'data.cache: redis', 'frontend.ui: shadcn', 'workflow.ci: github-actions']);
    expect(plan.packs).not.toContain('ci-github');
  });

  it.each([['22.22.3', true], ['22.22.2', false], ['24.15.0', true], ['24.14.1', false], ['23.9.0', false], ['26.0.0', true], ['20.19.0', false]])(
    'node %s can scaffold: %s',
    (version, ok) => expect(nodeSatisfies(version)).toBe(ok),
  );
});

describe('scaffold run', () => {
  it.each(['nest-next-pg', 'nest-react-pg'])('applies the packs of %s over the generator output', async (name) => {
    const { root, manifest } = initialized(name);
    const result = await runScaffold(root, manifest, fakeGenerate);

    expect(json(root, 'package.json').name).toBe('demo');
    const api = json(root, 'apps/api/package.json');
    expect(api.name).toBe('api');
    expect(api.dependencies).toMatchObject({ keep: '1', '@prisma/client': '7.10.1' });
    expect(api.devDependencies.oxlint).toBeUndefined();
    expect(api.scripts).toMatchObject({ start: 'y', postinstall: 'prisma generate' });
    expect(api.scripts['test:cov']).toBeUndefined();
    expect(existsSync(join(root, 'apps/api/README.md'))).toBe(false);
    for (const path of ['docker-compose.yml', '.env.example', '.dockerignore', '.github/workflows/ci.yml', 'apps/web/src/items/items-panel.tsx']) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
    expect(read(root, 'apps/api/jest.config.js')).toContain('lines: 80');
    expect(read(root, 'docker-compose.yml')).toContain(name === 'nest-next-pg' ? ':-3000}:3000' : ':-3000}:80');

    const everything = result.written.map((p) => read(root, p)).join('\n');
    expect(everything).not.toMatch(/__[A-Z][A-Z_]+__/);
    expect(Object.keys(readManaged(root).files)).toEqual(expect.arrayContaining(result.written));
    // The untouched .gitignore from "init" is upgraded.
    expect(read(root, '.gitignore')).toContain('.next/');
    expect(result.kept).toEqual([]);
  });

  // Without it Prisma guesses from tsconfig, which is absent when the Docker image installs dependencies.
  it('fixes the import extension of the generated Prisma client', async () => {
    const { root, manifest } = initialized();
    await runScaffold(root, manifest, fakeGenerate);
    expect(read(root, 'apps/api/prisma/schema.prisma')).toMatch(/importFileExtension\s*=\s*"js"/);
  });

  // The apps are always packages "api" and "web"; the root must not share their name.
  it.each(['api', 'web'])('renames the root package of a project called %s', async (name) => {
    const root = tempDir();
    const manifest = { ...preset(), name };
    writeFiles(root, projectFiles(manifest));
    await runScaffold(root, manifest, fakeGenerate);
    expect(json(root, 'package.json').name).toBe(`${name}-root`);
  });

  it('guards the browser tests against a database that is not a test database', async () => {
    const { root, manifest } = initialized();
    await runScaffold(root, manifest, fakeGenerate);
    expect(read(root, 'apps/web/playwright.config.ts')).toContain("endsWith('_test')");
  });

  // Both found in the pilot.
  it('ignores editor folders and names both unit test runners', async () => {
    const { root, manifest } = initialized();
    expect(read(root, '.gitignore')).toContain('.idea/');
    await runScaffold(root, manifest, fakeGenerate);
    expect(read(root, '.gitignore')).toContain('.idea/');
    expect(read(root, 'CLAUDE.md')).toContain('Jest (api), Vitest (web)');
  });

  it.each([['en', 'Commands'], ['vi', 'Lệnh']] as const)('fills the commands into CLAUDE.md (%s)', async (lang, label) => {
    const { root, manifest } = initialized('nest-next-pg', lang);
    await runScaffold(root, manifest, fakeGenerate);
    expect(read(root, 'CLAUDE.md')).toMatch(new RegExp(`^- \\*\\*${label}:\\*\\* .*pnpm test`, 'm'));
  });

  it('keeps files the user edited, and edits only the commands line of CLAUDE.md', async () => {
    const { root, manifest } = initialized();
    writeFileSync(join(root, '.gitignore'), 'mine\n');
    writeFileSync(join(root, 'CLAUDE.md'), `${read(root, 'CLAUDE.md')}\nmy own rule\n`);
    const result = await runScaffold(root, manifest, fakeGenerate);
    expect(read(root, '.gitignore')).toBe('mine\n');
    expect(result.kept).toEqual(['.gitignore']);
    expect(read(root, 'CLAUDE.md')).toContain('my own rule');
    expect(read(root, 'CLAUDE.md')).toContain('pnpm test');
    expect(result.commandsRecorded).toBe(true);
  });

  it('reports when the commands line is gone', async () => {
    const { root, manifest } = initialized();
    writeFileSync(join(root, 'CLAUDE.md'), '# mine\n');
    expect((await runScaffold(root, manifest, fakeGenerate)).commandsRecorded).toBe(false);
    expect(read(root, 'CLAUDE.md')).toBe('# mine\n');
  });

  it.each(['apps', 'package.json'])('refuses a project that already has %s', async (existing) => {
    const { root, manifest } = initialized();
    if (existing === 'apps') mkdirSync(join(root, existing));
    else writeFileSync(join(root, existing), '{}');
    const generate = vi.fn(fakeGenerate);
    await expect(runScaffold(root, manifest, generate)).rejects.toThrow(existing);
    expect(generate).not.toHaveBeenCalled();
  });

  it('writes nothing when a generator fails', async () => {
    const { root, manifest } = initialized();
    const before = readdirSync(root).sort();
    const failing: Generate = async (step, cwd) => {
      if (step.app === 'web') throw new Error('generator broke');
      await fakeGenerate(step, cwd);
    };
    await expect(runScaffold(root, manifest, failing)).rejects.toThrow('generator broke');
    expect(readdirSync(root).sort()).toEqual(before);
  });

  it('refuses an unsupported stack', async () => {
    const { root, manifest } = initialized();
    manifest.backend.framework = 'fastify';
    await expect(runScaffold(root, manifest, fakeGenerate)).rejects.toThrow('backend.framework');
  });
});
