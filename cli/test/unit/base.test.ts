import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { hashOf } from '../../src/fs/writer';
import { findBase } from '../../src/update/base';
import { tempDir } from './helpers';

const env = {
  PATH: process.env.PATH!, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};

function repo() {
  const root = tempDir();
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  const write = (path: string, content: string | Buffer) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'x');
  };
  return { root, git, write, commit };
}

const find = async (root: string, path: string, content: string | Buffer) =>
  (await findBase(root, path, hashOf(content)))?.toString();

describe('[C-BASE-01] the base of a file is found in git history by its recorded hash', () => {
  it('in an older commit', async () => {
    const { root, write, commit } = repo();
    write('scripts/deploy.sh', 'first\n');
    commit();
    write('scripts/deploy.sh', 'tool wrote this\n');
    commit();
    write('scripts/deploy.sh', 'edited by the user\n');
    commit();
    expect(await find(root, 'scripts/deploy.sh', 'tool wrote this\n')).toBe('tool wrote this\n');
  });

  it('in the first commit only, with exact bytes and no final newline', async () => {
    const { root, write, commit } = repo();
    write('a', 'no newline');
    commit();
    write('a', 'changed\n');
    commit();
    expect(await find(root, 'a', 'no newline')).toBe('no newline');
  });

  it('also when the file was deleted in between', async () => {
    const { root, write, commit } = repo();
    write('a', 'v1\n');
    commit();
    rmSync(join(root, 'a'));
    commit();
    write('a', 'mine\n');
    commit();
    expect(await find(root, 'a', 'v1\n')).toBe('v1\n');
  });

  it('of a project that is a folder inside the repository', async () => {
    const { root, write, commit } = repo();
    write('app/turbo.json', '{}\n');
    commit();
    expect(await find(join(root, 'app'), 'turbo.json', '{}\n')).toBe('{}\n');
  });

  it('reads a path with git pathspec characters literally', async () => {
    const { root, write, commit } = repo();
    write('apps/web/[id].ts', 'page\n');
    commit();
    expect(await find(root, 'apps/web/[id].ts', 'page\n')).toBe('page\n');
  });

  it('is undefined when it was never committed, or the path was renamed from another one', async () => {
    const { root, git, write, commit } = repo();
    write('old', 'content\n');
    commit();
    git('mv', 'old', 'new');
    commit();
    write('never', 'only on disk\n');
    expect(await find(root, 'never', 'only on disk\n')).toBeUndefined();
    expect(await find(root, 'new', 'something else\n')).toBeUndefined();
  });

  it('is undefined without a commit or without a repository', async () => {
    expect(await find(repo().root, 'a', 'x')).toBeUndefined();
    expect(await find(tempDir(), 'a', 'x')).toBeUndefined();
  });
});
