import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { fixtureText, tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const gitEnv = {
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
const cli = (args: string[], cwd: string, env: Record<string, string> = {}) =>
  execa(process.execPath, [bin, ...args], {
    cwd, reject: false, extendEnv: false, env: { PATH: process.env.PATH!, ...gitEnv, ...env },
  });

const tree = (root: string, dir = root): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.name !== '.git')
    .flatMap((e) => (e.isDirectory() ? tree(root, join(dir, e.name)) : [relative(root, join(dir, e.name))]))
    .sort();

const GOLDEN = [
  '.claude-stack/managed.json', '.claude-stack/project.yaml', '.claude/settings.json', '.claude/test-checklist.md',
  '.editorconfig', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/task.yml',
  '.github/pull_request_template.md', '.gitignore', 'CLAUDE.md', 'docs/adr/0000-template.md', 'docs/plan.md', 'docs/prd.md',
  'docs/runbook.md', 'docs/test-matrix.md',
];
const manifestOf = (root: string) => parse(readFileSync(join(root, '.claude-stack/project.yaml'), 'utf8'));

describe('init', () => {
  it.each([['nest-next-pg', 'nextjs'], ['nest-react-pg', 'react-vite']])(
    'creates a committed project from %s',
    async (preset, framework) => {
      const cwd = tempDir();
      const result = await cli(['init', 'my-app', '--preset', preset, '--yes'], cwd);
      expect(result.stderr).toBe('');
      expect(result.exitCode).toBe(0);
      const root = join(cwd, 'my-app');
      expect(tree(root)).toEqual(GOLDEN);
      expect(manifestOf(root)).toMatchObject({ name: 'my-app', frontend: { framework } });
      expect(result.stdout).toContain('/cc:kickoff');
      const log = await execa('git', ['log', '--format=%s', 'main'], { cwd: root });
      expect(log.stdout).toBe('chore: initialize project with cc-ai-stack');
      const status = await execa('git', ['status', '--porcelain'], { cwd: root });
      expect(status.stdout).toBe('');
    },
  );

  it('works with --yes and no preset in the current directory', async () => {
    const cwd = join(tempDir(), 'My Tool');
    mkdirSync(cwd);
    expect((await cli(['init', '--yes'], cwd)).exitCode).toBe(0);
    expect(manifestOf(cwd).name).toBe('my-tool');
  });

  it.each([
    [['--lang', 'vi'], {}, 'vi', 'Bước tiếp theo'],
    [['--lang', 'en'], { LANG: 'vi_VN.UTF-8' }, 'en', 'Next step'],
    [[], { LANG: 'vi_VN.UTF-8' }, 'vi', 'Bước tiếp theo'],
  ])('picks the language for %j %j', async (flags, env, lang, text) => {
    const cwd = tempDir();
    const result = await cli(['init', 'a', '--yes', ...flags], cwd, env as Record<string, string>);
    expect(result.stdout).toContain(text);
    expect(manifestOf(join(cwd, 'a')).ai.lang).toBe(lang);
  });

  it('stops on a non-empty directory, and --force only adds missing files', async () => {
    const cwd = tempDir();
    writeFileSync(join(cwd, 'CLAUDE.md'), 'mine');
    writeFileSync(join(cwd, 'secret.txt'), 's');
    const refused = await cli(['init', '--yes'], cwd);
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain('--force');
    expect(tree(cwd)).toEqual(['CLAUDE.md', 'secret.txt']);

    const forced = await cli(['init', '--yes', '--force'], cwd);
    expect(forced.exitCode).toBe(0);
    expect(readFileSync(join(cwd, 'CLAUDE.md'), 'utf8')).toBe('mine');
    expect(forced.stdout).toContain('CLAUDE.md');
    // Only files created by the tool are committed.
    const committed = await execa('git', ['ls-files'], { cwd });
    expect(committed.stdout.split('\n')).not.toContain('secret.txt');
    expect(committed.stdout.split('\n')).not.toContain('CLAUDE.md');
  });

  it('reuses the existing manifest with --force', async () => {
    const cwd = tempDir();
    mkdirSync(join(cwd, '.claude-stack'));
    writeFileSync(join(cwd, '.claude-stack/project.yaml'), fixtureText);
    expect((await cli(['init', '--yes', '--force', '--preset', 'nest-react-pg'], cwd)).exitCode).toBe(0);
    expect(manifestOf(cwd).frontend.framework).toBe('nextjs');
    expect(readFileSync(join(cwd, 'CLAUDE.md'), 'utf8')).toContain('my-app');
  });

  it('does not create a nested repository', async () => {
    const cwd = tempDir();
    await execa('git', ['init'], { cwd });
    expect((await cli(['init', 'sub', '--yes'], cwd)).exitCode).toBe(0);
    expect(existsSync(join(cwd, 'sub/.git'))).toBe(false);
  });

  it('succeeds with a warning when git cannot commit', async () => {
    const cwd = tempDir();
    const result = await cli(['init', 'a', '--yes'], cwd, {
      GIT_AUTHOR_NAME: '', GIT_COMMITTER_NAME: '', GIT_AUTHOR_EMAIL: '', GIT_COMMITTER_EMAIL: '',
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('git commit');
  });

  it('accepts --config and reports a bad one by field without writing', async () => {
    const cwd = tempDir();
    writeFileSync(join(cwd, 'good.yaml'), fixtureText);
    writeFileSync(join(cwd, 'bad.yaml'), fixtureText.replace('orm: prisma', 'orm: nope'));
    expect((await cli(['init', 'a', '--config', 'good.yaml', '--yes'], cwd)).exitCode).toBe(0);
    expect(manifestOf(join(cwd, 'a'))).toMatchObject({ name: 'my-app', ai: { lang: 'vi' } });
    const bad = await cli(['init', 'b', '--config', 'bad.yaml', '--yes'], cwd);
    expect(bad.exitCode).toBe(1);
    expect(bad.stderr).toContain('data.orm');
    expect(existsSync(join(cwd, 'b'))).toBe(false);
  });

  it.each([
    [['init', '--preset', 'nope', '--yes'], 'nest-next-pg'],
    [['init', '--preset', 'nest-next-pg', '--config', 'x', '--yes'], '--config'],
    [['init', '--lang', 'fr', '--yes'], 'fr'],
    [['init', 'a', 'b', '--yes'], 'b'],
    [['init'], '--yes'],
  ])('rejects %j', async (args, message) => {
    const cwd = tempDir();
    const result = await cli(args, cwd);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
    expect(readdirSync(cwd)).toEqual([]);
  });
});

describe('scaffold', () => {
  it('lists the steps on --dry-run without touching anything', async () => {
    const cwd = tempDir();
    await cli(['init', '--preset', 'nest-react-pg', '--yes'], cwd);
    const before = tree(cwd);
    const result = await cli(['scaffold', '--dry-run'], cwd);
    expect(result.exitCode).toBe(0);
    for (const text of ['@nestjs/cli@', 'create-vite@', 'ts-react-vite', 'auth: self-jwt']) {
      expect(result.stdout).toContain(text);
    }
    expect(tree(cwd)).toEqual(before);
  });

  it('needs a project manifest', async () => {
    const result = await cli(['scaffold'], tempDir());
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('cc-ai-stack init');
  });
});
