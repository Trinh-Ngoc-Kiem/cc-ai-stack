import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { QUESTIONS } from '../../src/catalog/catalog';
import { runDoctor, type Runner } from '../../src/commands/doctor';
import { detect } from '../../src/detect/detect';
import { diskRepo } from '../../src/detect/repo';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { choices, defaultValue } from '../../src/questions/engine';
import { planScaffold, versions, type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const preset = (mutate: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset('fastapi-next-pg', { name: 'demo', lang: 'en' });
  mutate(manifest);
  return manifest;
};
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

const scaffolded = async (mutate?: (m: Manifest) => void) => {
  const root = tempDir();
  const manifest = preset(mutate);
  writeFiles(root, projectFiles(manifest));
  const ran: Step[] = [];
  // Stands in for create-next-app and "uv lock"; the latter must see the pyproject of the pack.
  const generate: Generate = async (step, cwd) => {
    ran.push(step);
    if (step.command === 'uv') {
      expect(existsSync(join(cwd, 'api/pyproject.toml'))).toBe(true);
      writeFileSync(join(cwd, 'api/uv.lock'), 'version = 1\n');
      return;
    }
    mkdirSync(join(cwd, step.app), { recursive: true });
    writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
  };
  const result = await runScaffold(root, manifest, generate);
  return { root, ran, result };
};

describe('FastAPI scaffold plan', () => {
  it.each([['nextjs', 'ts-nextjs'], ['react-vite', 'ts-react-vite']])('[C-PL-02] supports FastAPI with %s', (framework, webPack) => {
    const plan = planScaffold(preset((m) => { m.frontend.framework = framework as Manifest['frontend']['framework']; }));
    expect(plan.unsupported).toEqual([]);
    expect(plan.packs).toEqual([
      'monorepo-turbo', 'py-fastapi', 'pg-sqlalchemy', webPack, 'web-e2e', 'web-common',
      'infra-vps-compose', 'deploy-vps-compose', 'ci-github', 'deploy-github-vps',
    ]);
    expect(plan.steps.map((s) => s.app)).toEqual(['web']);
    expect(plan.postSteps).toEqual([{ app: 'api', command: 'uv', args: ['lock', '--directory', 'api'] }]);
  });

  it.each([
    ['language', (m: Manifest) => { m.language = 'typescript'; }, 'language = typescript (tested: python)'],
    ['data.orm', (m: Manifest) => { m.data.orm = 'prisma'; }, 'data.orm = prisma (tested: sqlalchemy)'],
    ['workflow.unit', (m: Manifest) => { m.workflow.unit = 'jest'; }, 'workflow.unit = jest (tested: pytest)'],
  ])('[C-PL-03] names a %s that belongs to another backend', (_, mutate, message) => {
    expect(planScaffold(preset(mutate)).unsupported).toEqual([message]);
  });

  it('[C-PL-04] refuses SQLModel and points to SQLAlchemy', () => {
    expect(planScaffold(preset((m) => { m.data.orm = 'sqlmodel'; })).unsupported).toEqual(['data.orm = sqlmodel (tested: sqlalchemy)']);
  });

  it('[C-PL-05] adds no deploy pipeline for another target', () => {
    const plan = planScaffold(preset((m) => { m.infra.target = 'aws-lambda'; }));
    expect(plan.packs).not.toContain('deploy-vps-compose');
    expect(plan.packs).not.toContain('deploy-github-vps');
    expect(plan.later).toContain('infra.target (no deploy pipeline is generated): aws-lambda');
  });
});

describe('FastAPI generated project', () => {
  it('runs uv lock after the packs and leaves no placeholder', async () => {
    const { root, ran, result } = await scaffolded();
    expect(ran.map((s) => s.command)).toEqual(['npx', 'uv']);
    expect(result.written).toContain('apps/api/uv.lock');
    const everything = result.written.map((p) => read(root, p)).join('\n');
    expect(everything).not.toMatch(/__[A-Z][A-Z_]+__/);
    expect(existsSync(join(root, 'apps/api/prisma'))).toBe(false);
    expect(read(root, 'apps/api/pyproject.toml')).toContain('fail_under = 80');
    expect(read(root, 'apps/api/Dockerfile')).toContain(`ghcr.io/astral-sh/uv:${versions().uv}`);
    expect(read(root, '.prettierignore')).toMatch(/^apps\/api$/m);
    expect(read(root, 'CLAUDE.md')).toContain('pytest (api), Vitest (web)');
  });

  it('names the Python package marker __init__.py, not as a dotfile', async () => {
    const { root } = await scaffolded();
    expect(existsSync(join(root, 'apps/api/src/app/__init__.py'))).toBe(true);
    expect(existsSync(join(root, 'apps/api/src/app/._init__.py'))).toBe(false);
  });

  it('keeps local Python caches out of the Docker build context', async () => {
    const { root } = await scaffolded();
    for (const name of ['.venv', '__pycache__', '.mypy_cache', '.ruff_cache', '.pytest_cache']) {
      expect(read(root, '.dockerignore')).toContain(`**/${name}\n`);
    }
  });

  // The root commands, the browser tests and docker compose call these names for either backend.
  it('offers the same package scripts as the NestJS api', async () => {
    const { root } = await scaffolded();
    const { name, scripts } = JSON.parse(read(root, 'apps/api/package.json'));
    expect(name).toBe('api');
    expect(Object.keys(scripts)).toEqual(
      expect.arrayContaining(['dev', 'build', 'lint', 'typecheck', 'test', 'test:e2e', 'start:prod', 'db:migrate', 'db:deploy']),
    );
  });

  it('writes a CI workflow that parses and installs the pinned uv before pnpm install', async () => {
    const { root } = await scaffolded();
    const ci = parseYaml(read(root, '.github/workflows/ci.yml'));
    const steps: { uses?: string; run?: string; with?: Record<string, unknown> }[] = ci.jobs.test.steps;
    const uv = steps.findIndex((s) => s.uses?.startsWith('astral-sh/setup-uv@'));
    expect(steps[uv]!.with).toEqual({ version: versions().uv, 'enable-cache': true });
    expect(uv).toBeLessThan(steps.findIndex((s) => s.run?.startsWith('pnpm install')));
    expect(steps.find((s) => s.uses?.startsWith('actions/setup-node'))!.with).toEqual({ 'node-version': 24, cache: 'pnpm' });
  });

  it('migrates with Alembic and starts the API in the production compose file', async () => {
    const { root } = await scaffolded();
    const { services } = parseYaml(read(root, 'docker-compose.prod.yml'));
    expect(services.migrate.command).toEqual(['alembic', 'upgrade', 'head']);
    expect(services.api.command).toEqual(['python', 'src/serve.py']);
  });
});

const question = (field: string) => QUESTIONS.find((q) => q.field === field)!;

describe('FastAPI in the catalog', () => {
  it.each(['en', 'vi'] as const)('[C-CAT-01] marks the tested choices T1 (%s)', (lang) => {
    const tier = (field: string, id: string) => {
      const option = question(field).options!.find((o) => o.id === id)!;
      expect(option.label[lang]).toBeTruthy();
      return option.tier;
    };
    expect([tier('language', 'python'), tier('backend.framework', 'fastapi'), tier('data.orm', 'sqlalchemy'), tier('workflow.unit', 'pytest')])
      .toEqual(['T1', 'T1', 'T1', 'T1']);
    expect([tier('frontend.framework', 'vue-vite'), tier('frontend.framework', 'nuxt'), tier('infra.target', 'aws-lambda')])
      .toEqual(['T1', 'T1', 'T2']);
  });

  it('[C-CAT-02] offers only the Python ORMs and defaults to pytest', () => {
    const answers = { type: 'fullstack', language: 'python', 'backend.framework': 'fastapi', 'data.db': 'postgres' };
    const orms = choices(question('data.orm'), answers).map((c) => c.id);
    expect(orms.filter((id) => !['auto', 'none', 'other'].includes(id))).toEqual(['sqlalchemy', 'sqlmodel', 'django-orm']);
    expect(defaultValue(question('workflow.unit'), answers)).toBe('pytest');
  });
});

describe('[C-DOC-01] doctor with a FastAPI manifest', () => {
  const check = async (uv: { ok: boolean; output: string }, manifest = preset()) => {
    const runner: Runner = async (command) => (command === 'uv' ? uv : { ok: true, output: '99.0.0' });
    const report = await runDoctor({ runner, manifest, nodeVersion: '24.15.0' });
    return { report, uv: report.checks.find((c) => c.name === 'uv') };
  };

  it('fails without uv and says how to install it', async () => {
    const { report, uv } = await check({ ok: false, output: '' });
    expect(report.ok).toBe(false);
    expect(uv).toMatchObject({ ok: false, required: true, hint: expect.stringContaining('docs.astral.sh/uv') });
  });

  it('only warns about an old uv', async () => {
    const { report, uv } = await check({ ok: true, output: 'uv 0.9.30' });
    expect(report.ok).toBe(true);
    expect(uv).toMatchObject({ ok: false, required: false, hint: expect.stringContaining('uv self update') });
  });

  it.each([versions().uv!, '1.0.0'])('accepts uv %s', async (version) => {
    expect((await check({ ok: true, output: `uv ${version} (x86_64)` })).uv).toMatchObject({ ok: true, detail: version });
  });

  it('does not look for uv in a NestJS project', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    expect((await check({ ok: false, output: '' }, manifest)).uv).toBeUndefined();
  });
});

describe('[C-DET-01] detect on a generated FastAPI project', () => {
  it('recognises the backend, ORM, test runner and language with evidence', async () => {
    const { root } = await scaffolded();
    const { fields } = detect(diskRepo(root), { name: 'demo', lang: 'en' });
    for (const [field, value] of [['backend.framework', 'fastapi'], ['data.orm', 'sqlalchemy'], ['workflow.unit', 'pytest']] as const) {
      expect(fields[field], field).toMatchObject({ value, confidence: 'high' });
      expect(fields[field]!.evidence.join(), field).toContain('apps/api/');
    }
    expect(fields.language!.value).toBe('python');
  });
});
