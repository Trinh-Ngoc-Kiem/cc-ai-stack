// Regressions found by the independent review of the detect command.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDetection } from '../../src/commands/detect';
import { detect } from '../../src/detect/detect';
import { diskRepo, memoryRepo } from '../../src/detect/repo';
import { tempDir } from './helpers';

const run = (files: Record<string, string>) => detect(memoryRepo(files), { name: 'demo', lang: 'en' });

describe('detect review findings', () => {
  it.each([
    ['docker-compose.yml', 'image:'.repeat(40_000)],
    ['schema.prisma', 'datasource'.repeat(25_000)],
    ['go.mod', 'a'.repeat(250_000)],
    ['go.mod', 'a.bc/'.repeat(50_000)],
    ['requirements.txt', '\n'.repeat(250_000)],
    ['Gemfile', '\n'.repeat(250_000)],
    ['pyproject.toml', `[project]\ndependencies = [\n${'"a'.repeat(100_000)}`],
  ])('[R-01] a hostile %s does not hang', (name, content) => {
    const start = Date.now();
    run({ [name]: content });
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('[R-02] never prints control characters taken from file names', () => {
    const result = run({ '.github/workflows/x\u001b[2J\u0007.yml': '', '.cursor/rules/a\nb.mdc': '' });
    // eslint-disable-next-line no-control-regex
    expect(formatDetection(result, 'en')).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]|a\nb/);
  });

  it('[R-03] a package.json for assets does not change the language', () => {
    const { manifest } = run({
      'requirements.txt': 'Django==5.0\n',
      'manage.py': '',
      'package.json': '{"devDependencies":{"tailwindcss":"4","typescript":"6"}}',
      'tsconfig.json': '{}',
    });
    expect(manifest.language).toBe('python');
  });

  it('[R-04] reads only dependency tables of pyproject.toml', () => {
    const { manifest, warnings } = run({
      'pyproject.toml': [
        '[project]',
        'name = "x"',
        'dependencies = [',
        '  "uvicorn[standard]>=0.3", # the server',
        '  "flask",',
        ']',
        '[project.optional-dependencies]',
        'test = ["pytest"]',
        '[tool.ruff.lint.isort]',
        'known-third-party = ["fastapi", "django"]',
        '[tool.poetry.group.dev.dependencies]',
        'sqlmodel = "^0.0.2"',
      ].join('\n'),
    });
    expect(manifest.backend.framework).not.toMatch(/fastapi|django/);
    expect(manifest.data.orm).toBe('sqlmodel');
    expect(manifest.workflow.unit).toBe('pytest');
    expect(warnings).toEqual([]);
  });

  it('[R-05] reads requirements/*.txt', () => {
    const { manifest, apps } = run({ 'requirements/base.txt': 'Django\npsycopg2\n', 'requirements/dev.txt': 'pytest\n' });
    expect(manifest).toMatchObject({ language: 'python', data: { db: 'postgres' }, workflow: { unit: 'pytest' } });
    expect(apps.map((a) => a.path)).toEqual(['.']);
  });

  it('[R-06] tells Java from Kotlin in Gradle Kotlin scripts', () => {
    expect(run({ 'build.gradle.kts': 'plugins { java }' }).manifest.language).toBe('java');
    expect(run({ 'build.gradle.kts': 'plugins { kotlin("jvm") }' }).manifest.language).toBe('kotlin');
  });

  it('[R-07] names Elixir even when assets have a package.json', () => {
    const { manifest } = run({ 'mix.exs': '', 'assets/package.json': '{"devDependencies":{"esbuild":"1"}}' });
    expect(manifest).toMatchObject({ language: 'other', type: 'other' });
    expect(manifest.notes.language).toContain('Elixir');
  });

  it('[R-08] accepts a UTF-8 byte order mark', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), '﻿{"dependencies":{"express":"5"}}');
    const result = detect(diskRepo(root), { name: 'demo', lang: 'en' });
    expect(result.warnings).toEqual([]);
    expect(result.manifest.backend.framework).toBe('express');
  });

  it('[R-09] knows the built-in tools of Rust and Laravel', () => {
    expect(run({ 'Cargo.toml': '[package]\n' }).manifest.workflow.unit).toBe('cargo-test');
    expect(run({ 'composer.json': '{"require":{"laravel/framework":"11"}}' }).manifest.data.orm).toBe('eloquent');
  });

  it('[R-10] warns when a manifest is too large to read', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), `{"x":"${'x'.repeat(300 * 1024)}"}`);
    expect(detect(diskRepo(root), { name: 'demo', lang: 'en' }).warnings.join()).toContain('package.json');
  });
});
