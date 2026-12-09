import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const repos = fileURLToPath(new URL('../fixtures/repos', import.meta.url));
const names = readdirSync(repos).sort();
const BRANCH = 'chore/adopt-cc-ai-stack';

const env = {
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  // Keeps the developer's global ignore rules and hooks out of the tests.
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  XDG_CONFIG_HOME: '/dev/null',
};
const git = async (cwd: string, ...args: string[]) => String((await execa('git', args, { cwd, env })).stdout);
const cli = (args: string[], cwd: string) => execa(process.execPath, [bin, ...args, '--lang', 'en'], { cwd, env, reject: false });

async function commitAll(dir: string): Promise<string> {
  await git(dir, 'add', '-A', '-f');
  await git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

async function checkout(name?: string, prepare?: (dir: string) => void): Promise<string> {
  const dir = join(tempDir(), name ?? 'plain');
  mkdirSync(dir);
  if (name) cpSync(join(repos, name), dir, { recursive: true });
  else writeFileSync(join(dir, 'README.md'), '# plain\n');
  prepare?.(dir);
  await git(dir, 'init', '-q', '-b', 'main');
  return commitAll(dir);
}

const read = (dir: string, path: string) => readFileSync(join(dir, path), 'utf8');
const changed = async (dir: string, filter: string) =>
  (await git(dir, 'diff', '--name-only', `--diff-filter=${filter}`, 'main')).split('\n').filter(Boolean).sort();
const withoutBlock = (text: string) => text.replace(/\n*(<!--|#) cc-ai-stack:begin[\s\S]*cc-ai-stack:end( -->)?\n?/, '');

describe('cc-ai-stack adopt and remove', () => {
  it.each(names)('[A-01] %s: adopt only adds, a second run is empty, remove restores everything', async (name) => {
    const dir = await checkout(name);
    const first = await cli(['adopt', '--yes'], dir);
    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    expect(await git(dir, 'branch', '--show-current')).toBe(BRANCH);
    expect(await git(dir, 'status', '--porcelain')).toBe('');
    expect(await changed(dir, 'DR')).toEqual([]);
    expect(await changed(dir, 'A')).toContain('.claude-stack/project.yaml');
    for (const path of await changed(dir, 'M')) {
      const before = await git(dir, 'show', `main:${path}`);
      const after = read(dir, path);
      // Existing text survives byte for byte: only a block or JSON entries were added.
      if (path.endsWith('.json')) expect(JSON.parse(after)).toMatchObject(JSON.parse(before));
      else expect(withoutBlock(after).trimEnd()).toBe(before.trimEnd());
    }

    const head = await git(dir, 'rev-parse', 'HEAD');
    const second = await cli(['adopt', '--yes'], dir);
    expect(second.stdout).toContain('Nothing was changed');
    expect(second.exitCode).toBe(0);
    expect(await git(dir, 'rev-parse', 'HEAD')).toBe(head);
    expect(await git(dir, 'status', '--porcelain')).toBe('');

    const removed = await cli(['remove', '--yes'], dir);
    expect(removed.stderr).toBe('');
    expect(removed.exitCode).toBe(0);
    expect(await git(dir, 'diff', 'main')).toBe('');
    expect(await git(dir, 'status', '--porcelain', '--untracked-files=all')).not.toMatch(/\?\?/);
    expect(existsSync(join(dir, '.claude-stack'))).toBe(false);
  });

  it.each(names)('[A-02] %s: --dry-run changes nothing', async (name) => {
    const dir = await checkout(name);
    const result = await cli(['adopt', '--dry-run'], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('CLAUDE.md');
    expect(await git(dir, 'status', '--porcelain', '--ignored')).toBe('');
    expect(await git(dir, 'branch', '--format=%(refname:short)')).toBe('main');
  });

  it('[A-12] the block has no gaps left by unknown values', async () => {
    for (const name of ['unknown-stack', 'py-fastapi', undefined]) {
      const dir = await checkout(name);
      const result = await cli(['adopt', '--yes'], dir);
      const block = read(dir, 'CLAUDE.md');
      expect(block).not.toMatch(/\S {2,}|\*\* {2,}|[ \t]$/m);
      expect(block).not.toMatch(/\*\*[^*]+:\*\*$/m);
      expect(result.stdout).not.toContain('Index:');
    }
  });

  it('[A-03] keeps existing agent settings and gives existing rules priority', async () => {
    const dir = await checkout('existing-agents');
    expect((await cli(['adopt', '--yes'], dir)).exitCode).toBe(0);
    const before = JSON.parse(await git(dir, 'show', 'main:.claude/settings.json'));
    const after = JSON.parse(read(dir, '.claude/settings.json'));
    expect(after.permissions).toEqual(before.permissions);
    expect(after.hooks).toEqual(before.hooks);
    expect(after.enabledPlugins['cc@cc-ai-stack']).toBe(true);
    expect(read(dir, 'CLAUDE.md')).toContain('`.cursorrules`, `AGENTS.md`');
  });

  it.each([
    ['0', ['.claude-stack/managed.json', '.claude/settings.json', 'CLAUDE.md']],
    ['1', ['.claude-stack/managed.json', '.claude-stack/project.yaml', '.claude/settings.json', '.claude/test-checklist.md', '.gitignore', 'CLAUDE.md', 'docs/adr/0000-template.md', 'docs/plan.md', 'docs/runbook.md', 'docs/test-matrix.md']],
    ['2', ['.claude-stack/managed.json', '.claude-stack/project.yaml', '.claude/settings.json', '.claude/test-checklist.md', '.gitignore', 'CLAUDE.md', 'docs/adr/0000-template.md', 'docs/plan.md', 'docs/runbook.md', 'docs/test-matrix.md']],
  ])('[A-04] level %s writes its own set of files', async (level, expected) => {
    const dir = await checkout();
    const result = await cli(['adopt', '--yes', '--level', level], dir);
    expect(result.exitCode).toBe(0);
    expect(await changed(dir, 'A')).toEqual(expected);
    expect(result.stdout).toContain(level === '2' ? '/cc:onboard' : '/cc:dev-project-setup');
    expect(read(dir, 'CLAUDE.md').includes('project.yaml')).toBe(level !== '0');
  });

  describe('GitHub templates', () => {
    const PR = '.github/pull_request_template.md';
    const ISSUES = ['.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/task.yml'];
    const onGithub = async (files: Record<string, string> = {}) => {
      const dir = await checkout(undefined, (d) => {
        for (const [path, content] of Object.entries(files)) {
          mkdirSync(join(d, path, '..'), { recursive: true });
          writeFileSync(join(d, path), content);
        }
      });
      await git(dir, 'remote', 'add', 'origin', 'https://github.com/acme/app.git');
      return dir;
    };
    const added = async (dir: string) => (await changed(dir, 'A')).filter((p) => p.startsWith('.github/'));

    it('[A-40] adds the PR template and issue forms to a project without them, and remove takes them away', async () => {
      const dir = await onGithub();
      expect((await cli(['adopt', '--yes'], dir)).exitCode).toBe(0);
      expect(await added(dir)).toEqual([...ISSUES, PR].sort());
      expect(read(dir, PR)).toContain('Closes #');
      expect((await cli(['remove', '--yes'], dir)).exitCode).toBe(0);
      expect(await git(dir, 'diff', 'main')).toBe('');
      expect(existsSync(join(dir, '.github'))).toBe(false);
    });

    it.each([
      ['root', 'PULL_REQUEST_TEMPLATE.md'],
      ['docs', 'docs/pull_request_template.md'],
      ['folder', '.github/PULL_REQUEST_TEMPLATE/hotfix.md'],
    ])('[A-41] keeps a PR template that lives in %s and still adds the issue forms', async (_, path) => {
      const dir = await onGithub({ [path]: 'mine\n' });
      expect((await cli(['adopt', '--yes'], dir)).exitCode).toBe(0);
      expect(await added(dir)).toEqual(ISSUES);
      expect(read(dir, path)).toBe('mine\n');
    });

    it('[A-42] keeps existing issue templates, in any letter case', async () => {
      const dir = await onGithub({ '.github/issue_template/bug_report.md': 'mine\n' });
      expect((await cli(['adopt', '--yes'], dir)).exitCode).toBe(0);
      expect(await added(dir)).toEqual([PR]);
    });

    it('[A-43] adds nothing for a project that is not on GitHub', async () => {
      const dir = await checkout(undefined, (d) => writeFileSync(join(d, '.gitlab-ci.yml'), 'x: 1\n'));
      expect((await cli(['adopt', '--yes'], dir)).exitCode).toBe(0);
      expect(await added(dir)).toEqual([]);
    });
  });

  it('[A-05] --no-branch writes without committing and remove leaves a clean tree', async () => {
    const dir = await checkout('ts-nest-next-monorepo');
    expect((await cli(['adopt', '--yes', '--no-branch'], dir)).exitCode).toBe(0);
    expect(await git(dir, 'branch', '--show-current')).toBe('main');
    expect(await git(dir, 'status', '--porcelain')).not.toBe('');
    expect((await cli(['remove', '--yes'], dir)).exitCode).toBe(0);
    expect(await git(dir, 'status', '--porcelain', '--untracked-files=all')).toBe('');
  });

  it('[A-06] stops on a dirty tree, an existing branch, no git, or a bad level', async () => {
    const dirty = await checkout();
    writeFileSync(join(dirty, 'new.txt'), 'x');
    const first = await cli(['adopt', '--yes'], dirty);
    expect(first.exitCode).toBe(1);
    expect(first.stderr).toContain('uncommitted');
    expect(existsSync(join(dirty, 'CLAUDE.md'))).toBe(false);

    const taken = await checkout();
    await git(taken, 'branch', BRANCH);
    expect((await cli(['adopt', '--yes'], taken)).stderr).toContain(BRANCH);
    expect(await git(taken, 'status', '--porcelain')).toBe('');

    const plain = tempDir();
    expect((await cli(['adopt', '--yes'], plain)).stderr).toContain('not a git repository');
    expect((await cli(['adopt', '--level', '3'], plain)).stderr).toContain('--level');
    expect((await cli(['adopt'], dirty)).stderr).toContain('--yes');
  });

  it('[A-07] a broken settings.json stops adopt before anything is written', async () => {
    const dir = await checkout(undefined, (d) => {
      mkdirSync(join(d, '.claude'));
      writeFileSync(join(d, '.claude/settings.json'), '// comment\n{}\n');
    });
    const result = await cli(['adopt', '--yes'], dir);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('.claude/settings.json');
    expect(await git(dir, 'status', '--porcelain')).toBe('');
    expect(await git(dir, 'branch', '--show-current')).toBe('main');
  });

  it('[A-08] leaves a symlinked CLAUDE.md alone', async () => {
    const dir = await checkout(undefined, (d) => {
      writeFileSync(join(d, 'AGENTS.md'), '# rules\n');
      symlinkSync('AGENTS.md', join(d, 'CLAUDE.md'));
    });
    const result = await cli(['adopt', '--yes'], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('CLAUDE.md is a symlink');
    expect(await changed(dir, 'M')).not.toContain('CLAUDE.md');
  });

  it('[A-09] does not commit ignored files and says so', async () => {
    const dir = await checkout(undefined, (d) => writeFileSync(join(d, '.gitignore'), '.claude/\n'));
    const result = await cli(['adopt', '--yes'], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('.claude/settings.json');
    expect(await changed(dir, 'A')).not.toContain('.claude/settings.json');
    expect(await changed(dir, 'M')).toEqual([]);
  });

  it('[A-10] edited blocks and files survive a rerun and remove --yes', async () => {
    const dir = await checkout();
    await cli(['adopt', '--yes', '--no-branch'], dir);
    writeFileSync(join(dir, 'CLAUDE.md'), read(dir, 'CLAUDE.md').replace('### Project profile', '### My profile'));
    appendFileSync(join(dir, 'docs/runbook.md'), 'mine\n');
    await commitAll(dir);

    const rerun = await cli(['adopt', '--yes', '--no-branch'], dir);
    expect(rerun.stdout).toContain('was edited');
    expect(read(dir, 'CLAUDE.md')).toContain('### My profile');

    const dry = await cli(['remove', '--dry-run'], dir);
    expect(dry.stdout).toContain('docs/runbook.md');
    expect(await git(dir, 'status', '--porcelain')).toBe('');

    const result = await cli(['remove', '--yes'], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Kept');
    expect(read(dir, 'CLAUDE.md')).toContain('### My profile');
    expect(read(dir, 'docs/runbook.md')).toContain('mine');
    expect(existsSync(join(dir, 'docs/plan.md'))).toBe(false);
    const managed = JSON.parse(read(dir, '.claude-stack/managed.json'));
    expect(Object.keys(managed.files)).toEqual(['docs/runbook.md']);
    expect(Object.keys(managed.blocks)).toEqual(['CLAUDE.md']);
  });

  it('[A-11] remove also undoes init, and reports when there is nothing', async () => {
    const dir = join(tempDir(), 'fresh');
    mkdirSync(dir);
    expect((await cli(['init', '--yes'], dir)).exitCode).toBe(0);
    expect((await cli(['adopt', '--yes'], dir)).stdout).toContain('init');
    expect((await cli(['remove', '--yes'], dir)).exitCode).toBe(0);
    expect(readdirSync(dir).filter((f) => f !== '.git')).toEqual([]);
    expect((await cli(['remove', '--yes'], dir)).stdout).toContain('nothing to remove');
  });
});
