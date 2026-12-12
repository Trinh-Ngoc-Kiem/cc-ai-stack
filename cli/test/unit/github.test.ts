import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadPreset } from '../../src/presets';
import { dependabotConfig, dependencyBotFiles, githubTemplates, hasGithubTemplate, renovateConfig } from '../../src/render/github';
import { tempDir } from './helpers';

const manifest = (workflow: object = {}, language = 'typescript') => {
  const base = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
  return { ...base, language, workflow: { ...base.workflow, ...workflow } } as ReturnType<typeof loadPreset>;
};

describe('GitHub templates', () => {
  it('[G-01] renders the PR template and issue forms with the coverage threshold', () => {
    const files = githubTemplates(manifest({ git: 'github', coverage: 85 }));
    expect(files.map((f) => f.path)).toEqual([
      '.github/pull_request_template.md', '.github/ISSUE_TEMPLATE/task.yml', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml',
    ]);
    expect(String(files[0]!.content)).toContain('at or above 85%');
    expect(String(files[1]!.content)).toMatch(/options:\n\s+- S\n\s+- M\n\s+- L/);
  });

  it('[G-10] every generated YAML file parses', () => {
    const files = [
      ...githubTemplates(manifest({ git: 'github' })),
      ...dependencyBotFiles(manifest({ git: 'github', dependencyBot: 'dependabot' })),
    ].filter((f) => f.path.endsWith('.yml'));
    expect(files).toHaveLength(4);
    for (const f of files) expect(() => parse(String(f.content))).not.toThrow();
    expect(parse(String(files[0]!.content)).body.map((b: { id: string }) => b.id)).toEqual(['goal', 'acceptance', 'size', 'depends']);
  });

  it.each(['gitlab', 'bitbucket', 'auto', 'none'])('[G-02] writes nothing for git=%s', (git) => {
    expect(githubTemplates(manifest({ git }))).toEqual([]);
  });
});

describe('dependency bot files', () => {
  it('[G-03] dependabot groups minor and patch updates for the language and GitHub Actions', () => {
    const file = dependencyBotFiles(manifest({ git: 'github', ci: 'github-actions', dependencyBot: 'dependabot' }))[0]!;
    expect(file.path).toBe('.github/dependabot.yml');
    expect(String(file.content)).toContain('package-ecosystem: npm');
    expect(String(file.content)).toContain('package-ecosystem: github-actions');
    expect(String(file.content)).toContain('update-types: [minor, patch]');
  });

  it('[G-04] dependabot skips GitHub Actions without that CI and has no entry for an unsupported language', () => {
    expect(dependabotConfig(manifest({ ci: 'gitlab-ci' }, 'python'))).not.toContain('github-actions');
    expect(dependabotConfig(manifest({ ci: 'gitlab-ci' }, 'kotlin'))).toBeUndefined();
    expect(dependencyBotFiles(manifest({ git: 'github', ci: 'gitlab-ci', dependencyBot: 'dependabot' }, 'kotlin'))).toEqual([]);
  });

  // Each place that holds a dependency file gets its own entry, with the directory the bot has to look in.
  it.each([
    ['java', ['npm /', 'maven /apps/api', 'github-actions /']],
    ['python', ['npm /', 'uv /apps/api', 'github-actions /']],
    ['go', ['npm /', 'gomod /apps/api', 'github-actions /']],
    ['typescript', ['npm /', 'github-actions /']],
  ])('[C-BOT-01] dependabot for a %s monorepo', (language, expected) => {
    const config = parse(dependabotConfig(manifest({ ci: 'github-actions' }, language))!);
    expect(config.updates.map((u: { 'package-ecosystem': string; directory: string }) => `${u['package-ecosystem']} ${u.directory}`)).toEqual(expected);
  });

  it('[G-05] renovate writes renovate.json on any host', () => {
    const file = dependencyBotFiles(manifest({ git: 'gitlab', dependencyBot: 'renovate' }))[0]!;
    expect(file.path).toBe('renovate.json');
    expect(JSON.parse(String(file.content))).toMatchObject({ extends: ['config:recommended'] });
    expect(renovateConfig().endsWith('\n')).toBe(true);
  });

  it.each([
    [{ git: 'github', dependencyBot: 'none' }],
    [{ git: 'github', dependencyBot: 'auto' }],
    [{ git: 'gitlab', dependencyBot: 'dependabot' }],
  ])('[G-06] writes nothing for %o', (workflow) => {
    expect(dependencyBotFiles(manifest(workflow))).toEqual([]);
  });
});

describe('existing template lookup', () => {
  const repoWith = (...paths: string[]) => {
    const root = tempDir();
    for (const path of paths) {
      mkdirSync(join(root, dirname(path)), { recursive: true });
      writeFileSync(join(root, path), 'x');
    }
    return root;
  };

  it.each([
    'pull_request_template.md', 'PULL_REQUEST_TEMPLATE.md', 'docs/pull_request_template.md', '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/PULL_REQUEST_TEMPLATE/a.md', 'pull_request_template.txt',
  ])('[G-07] finds a PR template at %s', (path) => {
    const root = repoWith(path);
    expect(hasGithubTemplate(root, 'pullRequest')).toBe(true);
    expect(hasGithubTemplate(root, 'issue')).toBe(false);
  });

  it.each(['ISSUE_TEMPLATE.md', '.github/ISSUE_TEMPLATE/bug.yml', 'docs/issue_template/x.md'])('[G-08] finds an issue template at %s', (path) => {
    expect(hasGithubTemplate(repoWith(path), 'issue')).toBe(true);
  });

  it('[G-09] ignores unrelated files and missing folders', () => {
    const root = repoWith('README.md', '.github/workflows/ci.yml', 'src/pull_request_template.md');
    expect(hasGithubTemplate(root, 'pullRequest')).toBe(false);
    expect(hasGithubTemplate(join(root, 'missing'), 'issue')).toBe(false);
  });
});
