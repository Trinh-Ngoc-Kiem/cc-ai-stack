import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { hashOf } from '../../src/fs/writer';
import { MODULES } from '../../src/update/modules';
import { tempDir } from '../unit/helpers';
import { commit, git, gitEnv, has, managedOf, read } from '../unit/update-helpers';

const current = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const released = fileURLToPath(new URL('../../node_modules/cc-ai-stack-0-9/dist/index.js', import.meta.url));
const run = (script: string, args: string[], cwd: string) =>
  execa(process.execPath, [script, ...args, '--lang', 'en'], { cwd, reject: false, extendEnv: false, env: { PATH: process.env.PATH!, ...gitEnv } });

async function releasedProject(): Promise<string> {
  const cwd = tempDir();
  expect((await run(released, ['init', 'my-app', '--preset', 'nest-next-pg', '--yes'], cwd)).exitCode).toBe(0);
  return join(cwd, 'my-app');
}

describe('cc-ai-stack update of a project made by CLI 0.9.0', () => {
  it('[C-UPD-14] has nothing to change when 0.9.0 wrote the same files', async () => {
    const root = await releasedProject();
    const result = await run(current, ['update', '--yes'], root);
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('[C-UPD-03] exits 2 on a conflict', async () => {
    const root = await releasedProject();
    const path = '.claude/settings.json';
    const latest = read(root, path);
    const older = latest.replace('true', 'false');
    writeFileSync(join(root, path), older);
    const managed = managedOf(root);
    managed.files[path] = hashOf(older);
    writeFileSync(join(root, '.claude-stack/managed.json'), JSON.stringify(managed));
    commit(root);
    writeFileSync(join(root, path), latest.replace('true', '"mine"'));
    commit(root);

    const result = await run(current, ['update', '--yes'], root);
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(2);
    expect(readFileSync(join(root, path), 'utf8')).toContain('<<<<<<< yours');
    expect(has(root, `.claude-stack/base/${path}`)).toBe(true);
  });

  it('[C-UPD-09] --dry-run through the binary writes nothing', async () => {
    const root = await releasedProject();
    appendFileSync(join(root, '.claude/settings.json'), '\n');
    commit(root);
    const result = await run(current, ['update', '--dry-run'], root);
    expect(result.exitCode).toBe(0);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('is listed in the help', async () => {
    expect((await run(current, ['--help'], tempDir())).stdout).toContain('update [dir]');
  });

  it('lists every module of add in the help', async () => {
    const help = (await run(current, ['--help'], tempDir())).stdout;
    const line = help.split('\n').find((l) => l.includes('sentry |')) ?? '';
    for (const [module, ids] of Object.entries(MODULES)) {
      expect(line, module).toContain(module === 'mobile' ? 'mobile expo' : module);
      for (const id of module === 'agent' || module === 'dependency-bot' ? [] : ids) expect(line, id).toContain(id);
    }
  });
});
