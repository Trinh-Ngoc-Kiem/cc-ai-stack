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
import { choices, defaultValue } from '../../src/questions/engine';
import { projectFiles } from '../../src/render/project';
import { planScaffold, versions, versionValues, type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { BACKENDS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const preset = (mutate: (m: Manifest) => void = () => {}, name = 'demo') => {
  const manifest = loadPreset('gin-next-pg', { name, lang: 'en' });
  mutate(manifest);
  return manifest;
};
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

const scaffolded = async (mutate?: (m: Manifest) => void, name?: string) => {
  const root = tempDir();
  const manifest = preset(mutate, name);
  writeFiles(root, projectFiles(manifest));
  const ran: Step[] = [];
  // Stands in for the generators of the web apps and for "go mod tidy", which must see the go.mod of the pack.
  const generate: Generate = async (step, cwd) => {
    ran.push(step);
    if (step.command === 'go') {
      expect(existsSync(join(cwd, 'api/go.mod'))).toBe(true);
      writeFileSync(join(cwd, 'api/go.sum'), '');
      return;
    }
    mkdirSync(join(cwd, step.app), { recursive: true });
    writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
  };
  const result = await runScaffold(root, manifest, generate);
  return { root, ran, result };
};

describe('Gin scaffold plan', () => {
  it.each([['nextjs', 'ts-nextjs'], ['react-vite', 'ts-react-vite'], ['vue-vite', 'ts-vue-vite'], ['nuxt', 'ts-nuxt']])(
    '[C-PL-02] supports Gin with %s',
    (framework, webPack) => {
      const plan = planScaffold(preset((m) => { m.frontend.framework = framework as Manifest['frontend']['framework']; }));
      expect(plan.unsupported).toEqual([]);
      expect(plan.packs).toEqual([
        'monorepo-turbo', 'go-gin', 'pg-gorm-goose', webPack, 'web-e2e', framework === 'vue-vite' || framework === 'nuxt' ? 'web-common-vue' : 'web-common',
        'infra-vps-compose', 'deploy-vps-compose', 'ci-github', 'deploy-github-vps',
      ]);
      expect(plan.steps.map((s) => s.app)).toEqual(['web']);
      expect(plan.postSteps).toEqual([{ app: 'api', command: 'go', args: ['-C', 'api', 'mod', 'tidy'] }]);
    },
  );

  it('[C-PL-02] adds the CORS pack with Expo, the Sentry pack with Sentry and the AWS pack with aws-ecs', () => {
    const expo = planScaffold(preset((m) => { m.type = 'web-mobile'; m.mobile = 'expo'; }));
    expect(expo.unsupported).toEqual([]);
    expect(expo.packs.indexOf('pg-gorm-goose')).toBeLessThan(expo.packs.indexOf('cors-gin'));
    expect(planScaffold(preset((m) => { m.infra.observability = 'sentry'; })).packs).toContain('sentry-gin');
    const aws = planScaffold(preset((m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; }));
    expect(aws.unsupported).toEqual([]);
    expect(aws.packs).toContain('infra-aws-terraform');
    expect(aws.values.API_COMMAND_HCL).toBe('["/app/api", "serve"]');
    expect(aws.values.MIGRATE_COMMAND_HCL).toBe('["/app/api", "migrate"]');
    expect(aws.values.API_MEMORY).toBe('512');
  });

  it.each([
    ['language', (m: Manifest) => { m.language = 'typescript'; }, 'language = typescript (tested: go)'],
    ['data.orm', (m: Manifest) => { m.data.orm = 'sqlc'; }, 'data.orm = sqlc (tested: gorm)'],
    ['workflow.unit', (m: Manifest) => { m.workflow.unit = 'jest'; }, 'workflow.unit = jest (tested: go-test)'],
  ])('[C-PL-03] names a %s that does not belong to Gin', (_, mutate, message) => {
    expect(planScaffold(preset(mutate)).unsupported).toEqual([message]);
  });

  it.each([
    ['echo', (m: Manifest) => { m.backend.framework = 'echo'; }, 'backend.framework = echo'],
    ['chi', (m: Manifest) => { m.backend.framework = 'chi'; }, 'backend.framework = chi'],
    ['no ORM', (m: Manifest) => { m.data.orm = 'none'; }, 'data.orm = none'],
  ])('[C-PL-04] refuses Go with %s', (_, mutate, message) => {
    expect(planScaffold(preset(mutate)).unsupported.join('\n')).toContain(message);
  });

  it('[C-PL-05] fails on a placeholder the backend does not provide and writes nothing', async () => {
    const values = BACKENDS.gin!.values as Record<string, string>;
    const saved = values.API_SENTRY_DEPENDENCY!;
    delete values.API_SENTRY_DEPENDENCY;
    try {
      const root = tempDir();
      const manifest = preset();
      writeFiles(root, projectFiles(manifest));
      await expect(runScaffold(root, manifest, async () => {})).rejects.toThrow('Unknown placeholder __API_SENTRY_DEPENDENCY__');
      expect(existsSync(join(root, 'apps'))).toBe(false);
    } finally {
      values.API_SENTRY_DEPENDENCY = saved;
    }
  });

  it('[C-PL-05] turns every pinned tool into a version placeholder, and skips scoped packages', () => {
    const values = versionValues({ go: '1.2.3', 'eas-cli': '4.5.6', '@nestjs/cli': '1.0.0' });
    expect(values).toEqual({ GO_VERSION: '1.2.3', EAS_CLI_VERSION: '4.5.6' });
    expect(planScaffold(preset()).values).toMatchObject({ GO_VERSION: versions().go, ALPINE_VERSION: versions().alpine, UV_VERSION: versions().uv });
  });
});

describe('Gin generated project', () => {
  it('writes every file of apps/api, runs go mod tidy after the packs and leaves no placeholder', async () => {
    const { root, ran, result } = await scaffolded();
    expect(ran.map((s) => s.command)).toEqual(['npx', 'go']);
    for (const path of [
      'apps/api/go.mod', 'apps/api/go.sum', 'apps/api/main.go', 'apps/api/.gitignore', 'apps/api/Dockerfile', 'apps/api/turbo.json',
      'apps/api/migrations/00001_init.sql', 'apps/api/openapi/openapi.yaml', 'apps/api/scripts/coverage.sh',
      'apps/api/internal/server/server.go', 'apps/api/internal/items/handler.go', 'apps/api/internal/db/db.go',
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
    expect(result.written.map((p) => read(root, p)).join('\n')).not.toMatch(/__[A-Z][A-Z_]+__/);
  });

  it('[C-PL-06] always uses the module "api", whatever the project is called', async () => {
    for (const name of ['go', '1-shop', 'my_app', 'type']) {
      const { root } = await scaffolded(undefined, name);
      expect(read(root, 'apps/api/go.mod'), name).toMatch(/^module api$/m);
      expect(read(root, 'apps/api/openapi/openapi.yaml'), name).toContain(`title: ${name}`);
    }
  });

  it('pins Go, the coverage threshold and the image tags from one place', async () => {
    const { root } = await scaffolded((m) => { m.workflow.coverage = 85; });
    expect(read(root, 'apps/api/go.mod')).toMatch(new RegExp(`^go ${versions().go!.replaceAll('.', '\\.')}$`, 'm'));
    expect(read(root, 'apps/api/scripts/coverage.sh')).toContain('minimum=${1:-85}');
    const dockerfile = read(root, 'apps/api/Dockerfile');
    expect(dockerfile).toContain(`FROM golang:${versions().go}-alpine${versions().alpine} AS build`);
    expect(dockerfile).toMatch(new RegExp(`^FROM alpine:${versions().alpine!.replaceAll('.', '\\.')}$`, 'm'));
  });

  it('keeps build output out of Prettier and the Docker build context', async () => {
    const { root } = await scaffolded();
    expect(read(root, '.prettierignore')).toMatch(/^apps\/api$/m);
    expect(read(root, '.dockerignore')).toContain('**/bin\n**/coverage.out');
  });

  // The root commands, the browser tests and docker compose call these names for every backend.
  it('offers the same package scripts as the other APIs', async () => {
    const { root } = await scaffolded();
    const { name, scripts } = JSON.parse(read(root, 'apps/api/package.json'));
    expect(name).toBe('api');
    expect(Object.keys(scripts)).toEqual(
      expect.arrayContaining(['dev', 'build', 'lint', 'typecheck', 'test', 'test:e2e', 'start:prod', 'db:migrate', 'db:deploy']),
    );
  });

  it('sets up Go in CI before pnpm install', async () => {
    const { root } = await scaffolded();
    const ci = parseYaml(read(root, '.github/workflows/ci.yml'));
    const steps: { uses?: string; run?: string; with?: Record<string, unknown> }[] = ci.jobs.test.steps;
    const go = steps.findIndex((s) => s.uses?.startsWith('actions/setup-go@'));
    expect(steps[go]!.with).toEqual({ 'go-version-file': 'apps/api/go.mod', 'cache-dependency-path': 'apps/api/go.sum' });
    expect(go).toBeLessThan(steps.findIndex((s) => s.run?.startsWith('pnpm install')));
  });

  it('[C-DEP-02] migrates with its own step and starts the API apart in the production compose file', async () => {
    const { root } = await scaffolded();
    const { services } = parseYaml(read(root, 'docker-compose.prod.yml'));
    expect(services.migrate.command).toEqual(['/app/api', 'migrate']);
    expect(services.api.command).toEqual(['/app/api', 'serve']);
  });

  it('builds a runtime image that has wget for the compose health check and does not run as root', async () => {
    const { root } = await scaffolded();
    const dockerfile = read(root, 'apps/api/Dockerfile');
    expect(dockerfile).toContain('CGO_ENABLED=0');
    expect(dockerfile).toContain('USER app');
    expect(dockerfile).not.toMatch(/FROM (scratch|gcr\.io\/distroless)/);
    expect(parseYaml(read(root, 'docker-compose.yml')).services.api.healthcheck.test[1]).toBe('wget');
  });

  it('never lets GORM create tables', async () => {
    const { root, result } = await scaffolded();
    const code = result.written.filter((p) => p.endsWith('.go')).map((p) => read(root, p).replace(/^\s*\/\/.*$/gm, '')).join('\n');
    expect(code).not.toContain('AutoMigrate');
  });
});

describe('[C-DEP-03] the runbook explains goose only for Gin', () => {
  it.each([['vps-compose', 'none'], ['aws-ecs', 'terraform']] as [Manifest['infra']['target'], Manifest['infra']['iac']][])('has the goose paragraph on %s, and not in a Spring project', async (target, iac) => {
    const setup = (m: Manifest) => { m.infra.target = target; m.infra.iac = iac; };
    const { root } = await scaffolded(setup);
    const runbook = read(root, 'docs/runbook-deploy.md');
    expect(runbook).toMatch(/^- goose \(Gin\):.*NO TRANSACTION/m);
    expect(runbook).not.toContain('{{');
    expect(runbook).toMatch(/Flyway \(Spring Boot\)[^\n]*\n- goose/);
    const spring = tempDir();
    const manifest = loadPreset('spring-next-pg', { name: 'demo', lang: 'en' });
    setup(manifest);
    writeFiles(spring, projectFiles(manifest));
    await runScaffold(spring, manifest, async (step, cwd) => {
      mkdirSync(join(cwd, step.app), { recursive: true });
      writeFileSync(join(cwd, step.app, 'package.json'), '{"name":"g","scripts":{}}');
    });
    expect(read(spring, 'docs/runbook-deploy.md')).not.toContain('goose');
  });

  it('is translated', async () => {
    const root = tempDir();
    const manifest = preset((m) => { m.ai.lang = 'vi'; });
    writeFiles(root, projectFiles(manifest));
    await runScaffold(root, manifest, async (step, cwd) => {
      if (step.command === 'go') return;
      mkdirSync(join(cwd, step.app), { recursive: true });
      writeFileSync(join(cwd, step.app, 'package.json'), '{"name":"g","scripts":{}}');
    });
    expect(read(root, 'docs/runbook-deploy.md')).toMatch(/^- goose \(Gin\):.*Migration chỉ đi tới/m);
  });
});

describe('[C-TF-01] Gin on AWS', () => {
  it('gives the api task 512 MiB and runs the api and the migration as two commands of the same image', async () => {
    const { root } = await scaffolded((m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; });
    expect(read(root, 'infra/terraform/envs/dev/terraform.tfvars')).toMatch(/^api_memory\s+= 512$/m);
    const tasks = read(root, 'infra/terraform/modules/app/ecs.tf');
    expect(tasks).toContain('["/app/api", "migrate"]');
    expect(tasks).toContain('["/app/api", "serve"]');
  });
});

describe('Gin with Sentry and Expo', () => {
  const sentry = (m: Manifest) => { m.infra.observability = 'sentry'; };
  const expo = (m: Manifest) => { m.type = 'web-mobile'; m.mobile = 'expo'; };

  it('[C-SEN-03] has no Sentry dependency without Sentry', async () => {
    const { root } = await scaffolded();
    expect(read(root, 'apps/api/go.mod')).not.toContain('sentry');
    expect(read(root, 'apps/api/internal/observability/observability.go')).not.toContain('getsentry');
  });

  it('[C-SEN-01] pins the Sentry packages, ships its tests and wires the DSN', async () => {
    const { root } = await scaffolded(sentry);
    expect(read(root, 'apps/api/go.mod')).toMatch(/github\.com\/getsentry\/sentry-go v\d/);
    expect(read(root, 'apps/api/go.mod')).toMatch(/github\.com\/getsentry\/sentry-go\/gin v\d/);
    expect(read(root, 'apps/api/internal/observability/observability.go')).toContain('sentrygin');
    expect(read(root, 'apps/api/internal/observability/observability_test.go')).toContain('C-SEN-02');
    expect(read(root, '.env.example')).toContain('SENTRY_DSN=');
    expect(parseYaml(read(root, 'docker-compose.yml')).services.api.environment.SENTRY_DSN).toBe('${SENTRY_DSN:-}');
  });

  it('[C-COR-01] adds the CORS middleware only with a mobile app', async () => {
    const without = await scaffolded();
    expect(read(without.root, 'apps/api/internal/server/cors.go')).not.toContain('Access-Control');
    const { root } = await scaffolded(expo);
    expect(read(root, 'apps/api/internal/server/cors.go')).toContain('Access-Control-Allow-Origin');
    expect(read(root, '.env.example')).toContain('CORS_ORIGINS=');
    expect(parseYaml(read(root, 'docker-compose.yml')).services.api.environment.CORS_ORIGINS).toBe('${CORS_ORIGINS:-}');
  });

  it('builds every combination without a placeholder left over', async () => {
    const { root, result } = await scaffolded((m) => { sentry(m); expo(m); });
    expect(result.written.map((p) => read(root, p)).join('\n')).not.toMatch(/__[A-Z][A-Z_]+__/);
  });
});

const question = (field: string) => QUESTIONS.find((q) => q.field === field)!;

describe('Gin in the catalog', () => {
  it.each(['en', 'vi'] as const)('[C-CAT-01] marks the tested choices T1 and Echo and chi not (%s)', (lang) => {
    const tier = (field: string, id: string) => {
      const option = question(field).options!.find((o) => o.id === id)!;
      expect(option.label[lang]).toBeTruthy();
      return option.tier;
    };
    expect([tier('language', 'go'), tier('backend.framework', 'gin'), tier('data.orm', 'gorm'), tier('workflow.unit', 'go-test')]).toEqual(['T1', 'T1', 'T1', 'T1']);
    expect(tier('backend.framework', 'echo')).not.toBe('T1');
    expect(tier('backend.framework', 'chi')).not.toBe('T1');
    expect(tier('data.orm', 'sqlc')).not.toBe('T1');
  });

  it('[C-CAT-01] defaults to Gin, GORM and go test once Go is chosen', () => {
    const answers = { type: 'fullstack', language: 'go', 'data.db': 'postgres' };
    expect(defaultValue(question('backend.framework'), answers)).toBe('gin');
    expect(defaultValue(question('data.orm'), { ...answers, 'backend.framework': 'gin' })).toBe('gorm');
    expect(defaultValue(question('workflow.unit'), answers)).toBe('go-test');
    const frameworks = choices(question('backend.framework'), answers).map((c) => c.id);
    expect(frameworks).toContain('gin');
    expect(frameworks).not.toContain('nestjs');
  });
});

describe('[C-DOC-01] doctor with a Gin manifest', () => {
  const check = async (go: { ok: boolean; output: string }, manifest = preset()) => {
    const runner: Runner = async (command) => (command === 'go' ? go : { ok: true, output: '99.0.0' });
    const report = await runDoctor({ runner, manifest, nodeVersion: '24.15.0' });
    return { report, go: report.checks.find((c) => c.name === 'go') };
  };

  it('fails without Go and says how to install it', async () => {
    const { report, go } = await check({ ok: false, output: '' });
    expect(report.ok).toBe(false);
    expect(go).toMatchObject({ ok: false, required: true, hint: expect.stringContaining('go.dev/doc/install') });
  });

  it('fails on a Go older than the pinned one and names the minimum', async () => {
    const { report, go } = await check({ ok: true, output: 'go version go1.26.4 linux/amd64' });
    expect(report.ok).toBe(false);
    expect(go).toMatchObject({ ok: false, hint: expect.stringContaining(`older than ${versions().go}`) });
  });

  it.each([`go version go${versions().go} linux/amd64`, 'go version go1.28.0 darwin/arm64', 'go version go1.99 linux/amd64'])('accepts %s', async (output) => {
    const { report, go } = await check({ ok: true, output });
    expect(report.ok).toBe(true);
    expect(go).toMatchObject({ ok: true });
  });

  it('treats a release candidate of the pinned minor as older than the release', async () => {
    const { go } = await check({ ok: true, output: 'go version go1.27rc1 linux/amd64' });
    expect(go).toMatchObject({ ok: false });
  });

  it('does not look for Go in a NestJS project', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    expect((await check({ ok: false, output: '' }, manifest)).go).toBeUndefined();
  });
});

describe('[C-DET-01] detect on a generated Gin project', () => {
  it('recognises the backend, ORM, test runner and language with evidence', async () => {
    const { root } = await scaffolded();
    const { fields } = detect(diskRepo(root), { name: 'demo', lang: 'en' });
    for (const [field, value] of [['backend.framework', 'gin'], ['data.orm', 'gorm'], ['workflow.unit', 'go-test']] as const) {
      expect(fields[field], field).toMatchObject({ value, confidence: 'high' });
      expect(fields[field]!.evidence.join(), field).toContain('apps/api/');
    }
    expect(fields.language!.value).toBe('go');
  });

  it('adopt would write a manifest that names the same Go stack', async () => {
    const { root } = await scaffolded();
    const { manifest, apps } = detect(diskRepo(root), { name: 'demo', lang: 'en' });
    expect([manifest.language, manifest.backend.framework, manifest.data.orm, manifest.data.db]).toEqual(['go', 'gin', 'gorm', 'postgres']);
    expect(apps.find((app) => app.path === 'apps/api')).toMatchObject({ language: 'go', frameworks: ['gin'] });
  });
});
