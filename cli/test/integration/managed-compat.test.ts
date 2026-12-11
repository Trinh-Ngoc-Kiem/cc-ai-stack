import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { tempDir } from '../unit/helpers';

const current = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
// The published CLI, pinned as a development dependency.
const released = fileURLToPath(new URL('../../node_modules/cc-ai-stack-0-9/dist/index.js', import.meta.url));
const version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version as string;
const env = {
  PATH: process.env.PATH!, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
const run = (script: string, args: string[], cwd: string) =>
  execa(process.execPath, [script, ...args], { cwd, reject: false, extendEnv: false, env });
const managed = (root: string) => JSON.parse(readFileSync(join(root, '.claude-stack/managed.json'), 'utf8'));

describe('managed.json across versions', () => {
  it('records the version of the CLI that wrote the files', async () => {
    const cwd = tempDir();
    expect((await run(current, ['init', 'my-app', '--preset', 'nest-next-pg', '--yes'], cwd)).exitCode).toBe(0);
    expect(managed(join(cwd, 'my-app')).generator).toEqual({ version });
  });

  it('[C-MGD-01] CLI 0.9.0 reads it and can remove the project setup', async () => {
    const cwd = tempDir();
    await run(current, ['init', 'my-app', '--preset', 'nest-next-pg', '--yes'], cwd);
    const root = join(cwd, 'my-app');
    const result = await run(released, ['remove', '--yes'], root);
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false);
  });
});
