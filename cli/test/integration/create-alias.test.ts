import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const alias = fileURLToPath(new URL('../../../packages/create-cc-ai-stack/index.js', import.meta.url));
const env = {
  PATH: process.env.PATH!, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
const run = (script: string, args: string[], cwd: string) =>
  execa(process.execPath, [script, ...args], { cwd, reject: false, extendEnv: false, env });

// managed.json and the manifest hold the run's own metadata, so they are left out of the comparison.
const files = (root: string, dir = root): [string, string][] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.name !== '.git' && e.name !== '.claude-stack')
    .flatMap((e): [string, string][] => {
      const path = join(dir, e.name);
      return e.isDirectory() ? files(root, path) : [[relative(root, path), readFileSync(path, 'utf8')]];
    })
    .sort(([a], [b]) => a.localeCompare(b));

describe('create-cc-ai-stack', () => {
  it('[C-REL-09] creates the same project as cc-ai-stack init', async () => {
    const viaInit = tempDir();
    const viaAlias = tempDir();
    const args = ['my-app', '--preset', 'nest-next-pg', '--yes'];
    expect((await run(bin, ['init', ...args], viaInit)).exitCode).toBe(0);
    const result = await run(alias, args, viaAlias);
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(files(join(viaAlias, 'my-app'))).toEqual(files(join(viaInit, 'my-app')));
  });

  it('[C-REL-09] passes the exit code of the CLI through', async () => {
    const cwd = tempDir();
    const expected = await run(bin, ['init', 'x', '--preset', 'nope', '--yes'], cwd);
    const result = await run(alias, ['x', '--preset', 'nope', '--yes'], cwd);
    expect(expected.exitCode).not.toBe(0);
    expect(result.exitCode).toBe(expected.exitCode);
    expect(result.stderr).toBe(expected.stderr);
  });
});
