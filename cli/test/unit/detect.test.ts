import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detect } from '../../src/detect/detect';
import { diskRepo, memoryRepo, type GitInfo } from '../../src/detect/repo';
import { parseManifest } from '../../src/manifest/schema';
import { tempDir } from './helpers';

const run = (files: Record<string, string>, git?: Partial<GitInfo>) =>
  detect(memoryRepo(files, git), { name: 'demo', lang: 'en' });
const pkg = (value: object) => JSON.stringify(value);
const deps = (...names: string[]) => pkg({ dependencies: Object.fromEntries(names.map((n) => [n, '1.0.0'])) });

describe('detect', () => {
  it('[D-01] produces a valid adopt manifest even for an empty repo', () => {
    const { manifest, fields } = run({});
    expect(parseManifest(manifest)).toMatchObject({ ok: true });
    expect(manifest.origin).toBe('adopt');
    expect(fields['workflow.tasks']).toMatchObject({ value: 'auto', confidence: 'low' });
    expect(fields['data.db']).toMatchObject({ value: 'auto', confidence: 'low' });
  });

  it.each([
    [{ 'package.json': deps('@nestjs/core') }, 'backend.framework', 'nestjs'],
    [{ 'package.json': deps('hono') }, 'backend.framework', 'hono'],
    [{ 'requirements.txt': 'Django==5.0\n' }, 'backend.framework', 'django'],
    [{ 'go.mod': 'module x\nrequire github.com/gin-gonic/gin v1.10.0\n' }, 'backend.framework', 'gin'],
    [{ 'pom.xml': '<artifactId>spring-boot-starter-web</artifactId>' }, 'backend.framework', 'spring-boot'],
    [{ 'composer.json': pkg({ require: { 'laravel/framework': '^11' } }) }, 'backend.framework', 'laravel'],
    [{ 'Gemfile': "gem 'rails', '~> 8'\n" }, 'backend.framework', 'rails'],
    [{ 'package.json': deps('nuxt', 'vue') }, 'frontend.framework', 'nuxt'],
    [{ 'package.json': deps('@angular/core') }, 'frontend.framework', 'angular'],
    [{ 'package.json': deps('expo', 'react-native') }, 'mobile', 'expo'],
    [{ 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n' }, 'mobile', 'flutter'],
    [{ 'package.json': deps('drizzle-orm') }, 'data.orm', 'drizzle'],
    [{ 'prisma/schema.prisma': 'datasource db {\n provider = "mysql"\n}' }, 'data.db', 'mysql'],
    [{ 'compose.yaml': 'services:\n  c:\n    image: redis:7\n' }, 'data.cache', 'redis'],
    [{ 'package.json': deps('bullmq') }, 'data.queue', 'bullmq'],
    [{ 'package.json': deps('next-auth') }, 'auth', 'authjs'],
    [{ 'package.json': deps('@anthropic-ai/sdk') }, 'aiFeatures', 'claude'],
    [{ 'vercel.json': '{}' }, 'infra.target', 'vercel'],
    [{ 'infra/main.tf': '' }, 'infra.iac', 'terraform'],
    [{ 'infra/main.tf': 'resource "aws_ecs_service" "api" {}' }, 'infra.target', 'aws-ecs'],
    [{ 'bitbucket-pipelines.yml': '' }, 'workflow.ci', 'bitbucket-pipelines'],
    [{ 'pytest.ini': '' }, 'workflow.unit', 'pytest'],
    [{ 'cypress.config.ts': '' }, 'workflow.e2e', 'cypress'],
    [{ 'biome.json': '{}' }, 'workflow.lint', 'biome'],
    [{ 'lefthook.yml': '' }, 'workflow.commitHooks', 'lefthook'],
    [{ 'renovate.json': '{}' }, 'workflow.dependencyBot', 'renovate'],
    [{ 'bun.lock': '', 'package.json': '{}' }, 'layout.packageManager', 'bun'],
    [{ 'Cargo.toml': '[package]\n' }, 'language', 'rust'],
    [{ 'src/App.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"/>' }, 'language', 'csharp'],
  ] as const)('[D-02] %j sets %s = %s', (files, field, value) => {
    const finding = run(files).fields[field]!;
    expect(finding.value).toBe(value);
    expect(finding.evidence.length).toBeGreaterThan(0);
  });

  it('[D-03] collects list fields', () => {
    const { manifest } = run({ 'package.json': deps('express', 'graphql', 'socket.io', 'react', 'vite', '@mui/material', 'zustand') });
    expect(manifest.backend.api).toEqual(['rest', 'graphql', 'realtime']);
    expect(manifest.frontend).toMatchObject({ framework: 'react-vite', ui: ['mui'], state: ['zustand'] });
  });

  it('[D-04] lowers confidence and warns when one package has two answers', () => {
    const { fields, warnings } = run({
      'package.json': pkg({ devDependencies: { jest: '1', vitest: '1' } }),
      'package-lock.json': '',
      'yarn.lock': '',
    });
    expect(fields['workflow.unit']!.confidence).toBe('low');
    expect(fields['layout.packageManager']!.confidence).toBe('low');
    expect(warnings.join('\n')).toMatch(/workflow\.unit/);
    expect(warnings.join('\n')).toMatch(/layout\.packageManager/);
  });

  it('[D-05] the packageManager field settles two lockfiles', () => {
    const { fields } = run({ 'package.json': pkg({ packageManager: 'yarn@4.0.0' }), 'package-lock.json': '', 'yarn.lock': '' });
    expect(fields['layout.packageManager']).toMatchObject({ value: 'yarn', confidence: 'high' });
  });

  it('[D-06] picks apps/api and apps/web as primary and notes the other apps', () => {
    const { manifest, apps, warnings } = run({
      'package.json': pkg({ workspaces: ['apps/*'] }),
      'apps/admin/package.json': deps('vue', 'vite'),
      'apps/api/package.json': pkg({ dependencies: { '@nestjs/core': '1' }, devDependencies: { jest: '1' } }),
      'apps/web/package.json': pkg({ dependencies: { next: '1' }, devDependencies: { vitest: '1' } }),
    });
    expect(manifest.layout.kind).toBe('monorepo');
    expect(manifest.backend.framework).toBe('nestjs');
    expect(manifest.frontend.framework).toBe('nextjs');
    expect(manifest.workflow.unit).toBe('jest');
    expect(manifest.notes.layout).toContain('apps/admin (vue-vite)');
    expect(apps.map((a) => a.path)).toEqual(['apps/admin', 'apps/api', 'apps/web']);
    expect(warnings.join('\n')).not.toMatch(/workflow\.unit/);
  });

  it('[D-07] plain JavaScript and unknown stacks become "other" with a note', () => {
    const js = run({ 'package.json': deps('express') }).manifest;
    expect(js).toMatchObject({ language: 'other', notes: { language: 'JavaScript' } });
    const godot = run({ 'project.godot': '' }).manifest;
    expect(godot).toMatchObject({ language: 'other', type: 'other' });
    expect(godot.notes.language).toContain('project.godot');
    expect(godot.notes.type).toBeTruthy();
  });

  it('[D-08] reads the git host from the remote, else from the CI file', () => {
    expect(run({}, { remotes: ['git@gitlab.com:a/b.git'] }).fields['workflow.git']).toMatchObject({ value: 'gitlab', confidence: 'high' });
    expect(run({ '.github/workflows/ci.yml': '' }).fields['workflow.git']).toMatchObject({ value: 'github', confidence: 'medium' });
  });

  it('[D-09] never echoes remote URLs, which can carry tokens', () => {
    const result = run({}, { remotes: ['https://user:s3cret@github.com/a/b.git'] });
    expect(JSON.stringify(result)).not.toContain('s3cret');
    expect(result.manifest.workflow.git).toBe('github');
  });

  it('[D-10] warns about tracked env files but not examples', () => {
    const tracked = ['.env', 'apps/api/.env.production', '.env.example'];
    const { warnings } = run({ '.env': '', '.env.example': '' }, { tracked });
    expect(warnings.filter((w) => w.includes('.env'))).toHaveLength(1);
    expect(warnings[0]).toContain('apps/api/.env.production');
    expect(warnings[0]).not.toContain('.env.example');
  });

  it('[D-11] lists existing agent configuration', () => {
    const result = run({ 'CLAUDE.md': '', '.cursor/rules/a.mdc': '', '.github/copilot-instructions.md': '', 'AGENTS.md': '' });
    expect(result.existingAgents).toEqual(['.cursor/rules/a.mdc', '.github/copilot-instructions.md', 'AGENTS.md', 'CLAUDE.md']);
    expect(result.manifest.ai.agents).toEqual(['claude-code', 'cursor', 'copilot']);
  });

  it('[D-12] survives broken marker files', () => {
    const { warnings, manifest } = run({ 'package.json': '{ nope' });
    expect(parseManifest(manifest).ok).toBe(true);
    expect(warnings.join('\n')).toContain('package.json');
  });
});

describe('diskRepo', () => {
  it('[D-13] skips junk, symlinks, deep paths, env contents and large files', () => {
    const root = tempDir();
    const outside = tempDir();
    writeFileSync(join(outside, 'secret.txt'), 'x');
    for (const dir of ['node_modules/a', 'a/b/c/d/e']) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, 'node_modules/a/package.json'), '{}');
    writeFileSync(join(root, 'a/b/c/d/e/deep.txt'), '');
    writeFileSync(join(root, '.env'), 'TOKEN=1');
    writeFileSync(join(root, 'big.txt'), 'x'.repeat(300 * 1024));
    writeFileSync(join(root, 'ok.txt'), 'hi');
    symlinkSync(outside, join(root, 'link'));
    symlinkSync(join(outside, 'secret.txt'), join(root, 'file-link'));

    const repo = diskRepo(root);
    expect(repo.files).toEqual(['.env', 'big.txt', 'ok.txt']);
    expect(repo.read('ok.txt')).toBe('hi');
    expect(repo.read('.env')).toBeUndefined();
    expect(repo.read('big.txt')).toBeUndefined();
    expect(repo.read('file-link')).toBeUndefined();
    expect(repo.read('../x')).toBeUndefined();
  });

  it('[D-14] caps the listing and says so', () => {
    const root = tempDir();
    for (let i = 0; i < 1005; i++) writeFileSync(join(root, `f${i}`), '');
    const repo = diskRepo(root);
    expect(repo.files).toHaveLength(1000);
    expect(repo.truncated).toBe(true);
  });
});

describe('detect edge cases', () => {
  it('[D-15] recognises pytest configured only in pyproject.toml', () => {
    const { fields } = run({ 'pyproject.toml': '[tool.pytest.ini_options]\ntestpaths = ["tests"]\n' });
    expect(fields['workflow.unit']!.value).toBe('pytest');
  });

  it('[D-16] ignores test fixtures and survives unreadable files', () => {
    const root = tempDir();
    mkdirSync(join(root, 'test/fixtures'), { recursive: true });
    writeFileSync(join(root, 'test/fixtures/package.json'), '{}');
    writeFileSync(join(root, 'package.json'), '{}');
    chmodSync(join(root, 'package.json'), 0o000);
    const repo = diskRepo(root);
    expect(repo.files).toEqual(['package.json']);
    expect(repo.read('package.json')).toBeUndefined();
  });
});

describe('static sites', () => {
  const run = (files: Record<string, string>) => detect(memoryRepo(files), { name: 'x', lang: 'en' });

  it('[D-30] names a site made of HTML files without any package manifest', () => {
    const { manifest, fields } = run({ 'new.html': '', 'script.js': '' });
    expect(manifest.language).toBe('other');
    expect(manifest.notes.language).toBe('HTML/CSS/JavaScript static site (new.html)');
    expect(fields['backend.framework']!.value).toBe('none');
  });

  it('[D-31] HTML next to a package manifest does not make it a static site', () => {
    expect(run({ 'index.html': '', 'package.json': '{}' }).manifest.notes.language).toBe('JavaScript');
    expect(run({ 'docs/page.html': '' }).manifest.language).toBe('auto');
  });
});
