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
import { planScaffold, versions, type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { BACKENDS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const preset = (mutate: (m: Manifest) => void = () => {}, name = 'demo') => {
  const manifest = loadPreset('spring-next-pg', { name, lang: 'en' });
  mutate(manifest);
  return manifest;
};
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

const scaffolded = async (mutate?: (m: Manifest) => void, name?: string) => {
  const root = tempDir();
  const manifest = preset(mutate, name);
  writeFiles(root, projectFiles(manifest));
  const ran: Step[] = [];
  // Stands in for the generators of the web apps.
  const generate: Generate = async (step, cwd) => {
    ran.push(step);
    mkdirSync(join(cwd, step.app), { recursive: true });
    writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
  };
  const result = await runScaffold(root, manifest, generate);
  return { root, ran, result };
};

describe('Spring Boot scaffold plan', () => {
  it.each([['nextjs', 'ts-nextjs'], ['react-vite', 'ts-react-vite'], ['vue-vite', 'ts-vue-vite'], ['nuxt', 'ts-nuxt']])(
    '[C-PL-02] supports Spring Boot with %s',
    (framework, webPack) => {
      const plan = planScaffold(preset((m) => { m.frontend.framework = framework as Manifest['frontend']['framework']; }));
      expect(plan.unsupported).toEqual([]);
      expect(plan.packs).toEqual([
        'monorepo-turbo', 'java-spring', 'pg-jpa-flyway', webPack, 'web-e2e', framework === 'vue-vite' || framework === 'nuxt' ? 'web-common-vue' : 'web-common',
        'infra-vps-compose', 'deploy-vps-compose', 'ci-github', 'deploy-github-vps',
      ]);
      expect(plan.steps.map((s) => s.app)).toEqual(['web']);
      expect(plan.postSteps).toEqual([]);
    },
  );

  it('[C-PL-02] adds the CORS pack with Expo and the AWS pack with aws-ecs', () => {
    const expo = planScaffold(preset((m) => { m.type = 'web-mobile'; m.mobile = 'expo'; }));
    expect(expo.unsupported).toEqual([]);
    expect(expo.packs).toContain('cors-spring');
    expect(expo.packs.indexOf('pg-jpa-flyway')).toBeLessThan(expo.packs.indexOf('cors-spring'));
    const aws = planScaffold(preset((m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; }));
    expect(aws.unsupported).toEqual([]);
    expect(aws.packs).toContain('infra-aws-terraform');
    expect(aws.values.API_COMMAND_HCL).toBe('["java", "-jar", "app.jar"]');
    expect(aws.values.MIGRATE_COMMAND_HCL).toBe('["java", "-jar", "app.jar", "--spring.profiles.active=migrate"]');
  });

  it.each([
    ['language', (m: Manifest) => { m.language = 'kotlin'; }, 'language = kotlin (tested: java)'],
    ['data.orm', (m: Manifest) => { m.data.orm = 'prisma'; }, 'data.orm = prisma (tested: hibernate)'],
    ['workflow.unit', (m: Manifest) => { m.workflow.unit = 'jest'; }, 'workflow.unit = jest (tested: junit)'],
  ])('[C-PL-03] names a %s that does not belong to Spring Boot', (_, mutate, message) => {
    expect(planScaffold(preset(mutate)).unsupported).toEqual([message]);
  });

  it.each([
    ['echo', (m: Manifest) => { m.backend.framework = 'echo'; }],
    ['no ORM', (m: Manifest) => { m.data.orm = 'none'; }],
  ])('[C-PL-04] refuses Java with %s', (field, mutate) => {
    const unsupported = planScaffold(preset(mutate)).unsupported;
    expect(unsupported.join('\n')).toContain(field === 'echo' ? 'backend.framework = echo' : 'data.orm = none');
  });

  it('[C-PL-05] fails on a placeholder the backend does not provide and writes nothing', async () => {
    const values = BACKENDS['spring-boot']!.values as Record<string, string>;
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
});

describe('Spring Boot generated project', () => {
  it('writes every file of apps/api and leaves no placeholder', async () => {
    const { root, ran, result } = await scaffolded();
    expect(ran.map((s) => s.app)).toEqual(['web']);
    for (const path of [
      'apps/api/pom.xml', 'apps/api/mvnw', 'apps/api/mvnw.cmd', 'apps/api/.mvn/wrapper/maven-wrapper.properties', 'apps/api/.mvn/jvm.config',
      'apps/api/.gitignore', 'apps/api/Dockerfile', 'apps/api/turbo.json', 'apps/api/src/main/resources/db/migration/V1__init.sql',
      'apps/api/src/main/java/com/example/api/Application.java',
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
    // The Maven wrapper scripts hold text that looks like a placeholder and are copied as they are.
    const text = result.written.filter((p) => !/mvnw/.test(p)).map((p) => read(root, p)).join('\n');
    expect(text).not.toMatch(/__[A-Z][A-Z_]+__/);
    expect(read(root, 'apps/api/mvnw.cmd')).toContain('__MVNW_CMD__');
  });

  it('[C-PL-06] always uses the same Java package, whatever the project is called', async () => {
    for (const name of ['class', '1-shop', 'my_app']) {
      const { root } = await scaffolded(undefined, name);
      expect(read(root, 'apps/api/src/main/java/com/example/api/Application.java'), name).toContain('package com.example.api;');
      expect(read(root, 'apps/api/pom.xml'), name).toContain('<artifactId>api</artifactId>');
    }
  });

  it('pins Java, the coverage ratio and the image tag from one place', async () => {
    const { root } = await scaffolded((m) => { m.workflow.coverage = 85; });
    const pom = read(root, 'apps/api/pom.xml');
    expect(pom).toContain(`<java.version>${versions().java}</java.version>`);
    expect(pom).toContain('<jacoco.minimum>0.85</jacoco.minimum>');
    const dockerfile = read(root, 'apps/api/Dockerfile');
    expect(dockerfile).toContain(`FROM eclipse-temurin:${versions().temurin}-jdk-alpine AS build`);
    expect(dockerfile).toContain(`FROM eclipse-temurin:${versions().temurin}-jre-alpine`);
  });

  it('keeps the Maven wrapper and the Maven version in step', async () => {
    const { root } = await scaffolded();
    expect(read(root, 'apps/api/.mvn/wrapper/maven-wrapper.properties')).toMatch(/distributionType=only-script/);
  });

  it('keeps build output out of Prettier and the Docker build context', async () => {
    const { root } = await scaffolded();
    expect(read(root, '.prettierignore')).toMatch(/^apps\/api$/m);
    expect(read(root, '.dockerignore')).toContain('**/target\n');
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

  it('sets up Java in CI before pnpm install', async () => {
    const { root } = await scaffolded();
    const ci = parseYaml(read(root, '.github/workflows/ci.yml'));
    const steps: { uses?: string; run?: string; with?: Record<string, unknown> }[] = ci.jobs.test.steps;
    const java = steps.findIndex((s) => s.uses?.startsWith('actions/setup-java@'));
    expect(steps[java]!.with).toEqual({ distribution: 'temurin', 'java-version': versions().java, cache: 'maven' });
    expect(java).toBeLessThan(steps.findIndex((s) => s.run?.startsWith('pnpm install')));
  });

  it('[C-DEP-02] migrates with its own Flyway step and starts the API apart in the production compose file', async () => {
    const { root } = await scaffolded();
    const { services } = parseYaml(read(root, 'docker-compose.prod.yml'));
    expect(services.migrate.command).toEqual(['java', '-jar', 'app.jar', '--spring.profiles.active=migrate']);
    expect(services.api.command).toEqual(['java', '-jar', 'app.jar']);
  });
});

describe('[C-TF-01] Spring Boot on AWS', () => {
  const aws = (m: Manifest) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; };

  it('gives the api task 1024 MiB, and the other backends keep 512', async () => {
    const { root } = await scaffolded(aws);
    expect(read(root, 'infra/terraform/envs/dev/terraform.tfvars')).toMatch(/^api_memory\s+= 1024$/m);
    const nest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    aws(nest);
    const nestRoot = tempDir();
    writeFiles(nestRoot, projectFiles(nest));
    await runScaffold(nestRoot, nest, async (step, cwd) => {
      mkdirSync(join(cwd, step.app), { recursive: true });
      writeFileSync(join(cwd, step.app, 'package.json'), '{"name":"g","scripts":{}}');
    });
    expect(read(nestRoot, 'infra/terraform/envs/dev/terraform.tfvars')).toMatch(/^api_memory\s+= 512$/m);
  });

  it('runs the api and the migration as two commands of the same image', async () => {
    const { root } = await scaffolded(aws);
    const tasks = read(root, 'infra/terraform/modules/app/ecs.tf');
    expect(tasks).toContain('["java", "-jar", "app.jar", "--spring.profiles.active=migrate"]');
    expect(tasks).toContain('["java", "-jar", "app.jar"]');
  });
});

describe('Spring Boot with Sentry and Expo', () => {
  const sentry = (m: Manifest) => { m.infra.observability = 'sentry'; };
  const expo = (m: Manifest) => { m.type = 'web-mobile'; m.mobile = 'expo'; };

  it('[C-SEN-03] has no Sentry dependency or settings without Sentry', async () => {
    const { root } = await scaffolded();
    expect(read(root, 'apps/api/pom.xml')).not.toContain('sentry');
    expect(existsSync(join(root, 'apps/api/src/main/resources/config/application.yml'))).toBe(false);
  });

  it('[C-SEN-01] adds the Sentry starter, its private settings and the DSN wiring', async () => {
    const { root } = await scaffolded(sentry);
    expect(read(root, 'apps/api/pom.xml')).toContain('<artifactId>sentry-spring-boot-4</artifactId>');
    const settings = read(root, 'apps/api/src/main/resources/config/application.yml');
    expect(settings).toContain('dsn: ${SENTRY_DSN:}');
    expect(settings).toContain('send-default-pii: false');
    expect(settings).toContain('max-breadcrumbs: 0');
    expect(read(root, '.env.example')).toContain('SENTRY_DSN=');
    expect(parseYaml(read(root, 'docker-compose.yml')).services.api.environment.SENTRY_DSN).toBe('${SENTRY_DSN:-}');
    expect(existsSync(join(root, 'apps/api/src/test/java/com/example/api/observability/SentryReportingTest.java'))).toBe(true);
  });

  it('[C-COR-01] adds CORS_ORIGINS handling only with a mobile app', async () => {
    const without = await scaffolded();
    expect(existsSync(join(without.root, 'apps/api/src/main/java/com/example/api/config/CorsConfig.java'))).toBe(false);
    const { root } = await scaffolded(expo);
    expect(read(root, 'apps/api/src/main/java/com/example/api/config/CorsConfig.java')).toContain('CORS_ORIGINS');
    expect(read(root, '.env.example')).toContain('CORS_ORIGINS=');
    expect(parseYaml(read(root, 'docker-compose.yml')).services.api.environment.CORS_ORIGINS).toBe('${CORS_ORIGINS:-}');
  });

  it('builds every combination without a placeholder left over', async () => {
    const { root, result } = await scaffolded((m) => { sentry(m); expo(m); });
    const text = result.written.filter((p) => !/mvnw/.test(p)).map((p) => read(root, p)).join('\n');
    expect(text).not.toMatch(/__[A-Z][A-Z_]+__/);
  });
});

const question = (field: string) => QUESTIONS.find((q) => q.field === field)!;

describe('Spring Boot in the catalog', () => {
  it.each(['en', 'vi'] as const)('[C-CAT-01] marks the tested choices T1 and Kotlin not (%s)', (lang) => {
    const tier = (field: string, id: string) => {
      const option = question(field).options!.find((o) => o.id === id)!;
      expect(option.label[lang]).toBeTruthy();
      return option.tier;
    };
    expect([tier('language', 'java'), tier('backend.framework', 'spring-boot'), tier('data.orm', 'hibernate'), tier('workflow.unit', 'junit')])
      .toEqual(['T1', 'T1', 'T1', 'T1']);
    expect(tier('language', 'kotlin')).not.toBe('T1');
  });

  it('[C-CAT-01] defaults to Spring Boot, JPA / Hibernate and JUnit once Java is chosen', () => {
    const answers = { type: 'fullstack', language: 'java', 'data.db': 'postgres' };
    expect(defaultValue(question('backend.framework'), answers)).toBe('spring-boot');
    expect(defaultValue(question('data.orm'), { ...answers, 'backend.framework': 'spring-boot' })).toBe('hibernate');
    expect(defaultValue(question('workflow.unit'), answers)).toBe('junit');
    const frameworks = choices(question('backend.framework'), answers).map((c) => c.id);
    expect(frameworks).toContain('spring-boot');
    expect(frameworks).not.toContain('nestjs');
  });
});

describe('[C-DOC-01] doctor with a Spring Boot manifest', () => {
  const check = async (javac: { ok: boolean; output: string }, manifest = preset()) => {
    const runner: Runner = async (command) => (command === 'javac' ? javac : { ok: true, output: '99.0.0' });
    const report = await runDoctor({ runner, manifest, nodeVersion: '24.15.0' });
    return { report, java: report.checks.find((c) => c.name === 'java') };
  };

  it('fails without a JDK (a JRE has no javac) and says how to install one', async () => {
    const { report, java } = await check({ ok: false, output: '' });
    expect(report.ok).toBe(false);
    expect(java).toMatchObject({ ok: false, required: true, hint: expect.stringContaining('adoptium.net') });
  });

  it('fails on JDK 21 and names the minimum', async () => {
    const { report, java } = await check({ ok: true, output: 'javac 21.0.8' });
    expect(report.ok).toBe(false);
    expect(java).toMatchObject({ ok: false, required: true, hint: expect.stringContaining('older than 25') });
  });

  it.each(['25', '25.0.5.1', '26', '26.0.1'])('accepts JDK %s', async (version) => {
    const { report, java } = await check({ ok: true, output: `javac ${version}` });
    expect(report.ok).toBe(true);
    expect(java).toMatchObject({ ok: true });
  });

  it('does not look for Java in a NestJS project', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    expect((await check({ ok: false, output: '' }, manifest)).java).toBeUndefined();
  });
});

describe('[C-DET-01] detect on a generated Spring Boot project', () => {
  it('recognises the backend, ORM, test runner and language with evidence', async () => {
    const { root } = await scaffolded();
    const { fields } = detect(diskRepo(root), { name: 'demo', lang: 'en' });
    for (const [field, value] of [['backend.framework', 'spring-boot'], ['data.orm', 'hibernate'], ['workflow.unit', 'junit']] as const) {
      expect(fields[field], field).toMatchObject({ value, confidence: 'high' });
      expect(fields[field]!.evidence.join(), field).toContain('apps/api/');
    }
    expect(fields.language!.value).toBe('java');
  });
});
