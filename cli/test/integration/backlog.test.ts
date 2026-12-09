import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { SAMPLE } from '../unit/backlog-parse.test';
import { tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const stub = fileURLToPath(new URL('../support/gh-stub.mjs', import.meta.url));

function setup(authenticated = true) {
  const root = tempDir();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/backlog.md'), SAMPLE);
  // The stub is installed as "gh" at the front of PATH.
  const tools = join(root, 'tools');
  mkdirSync(tools);
  copyFileSync(stub, join(tools, 'gh'));
  chmodSync(join(tools, 'gh'), 0o755);
  const state = join(root, 'state.json');
  writeFileSync(state, JSON.stringify({ authenticated, labels: [], milestones: [], issues: [], calls: [] }));
  const sync = (...args: string[]) =>
    execa(process.execPath, [bin, 'backlog', 'sync', ...args, '--lang', 'en'], {
      cwd: root,
      reject: false,
      env: { PATH: `${tools}:${process.env.PATH}`, GH_STUB_STATE: state },
    });
  const calls = (): string[][] => JSON.parse(readFileSync(state, 'utf8')).calls;
  const created = () => calls().filter(([a, b]) => b === 'create' || (a === 'api' && b !== '--paginate'));
  return { root, sync, calls, created, backlog: () => readFileSync(join(root, 'docs/backlog.md'), 'utf8') };
}

describe('cc-ai-stack backlog sync (real binary, stubbed gh)', () => {
  it('[B-01] a dry run writes nothing; --apply creates issues once and a second --apply creates none', async () => {
    const { sync, created, backlog } = setup();
    const dry = await sync();
    expect(dry.exitCode).toBe(0);
    expect(dry.stdout).toContain('Issues to create (2)');
    expect(created()).toEqual([]);
    expect(backlog()).toBe(SAMPLE);

    const first = await sync('--apply');
    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    expect(first.stdout).toContain('Done: 2 issue(s) created.');
    const count = created().length;
    expect(count).toBe(7 + 1 + 2);
    expect(backlog()).toMatch(/\| #1 \| todo \| passwords \|/);
    expect(backlog()).toContain('Synced');

    const second = await sync('--apply');
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain('Nothing to create');
    expect(created()).toHaveLength(count);
  });

  it('[B-02] fails with a clear message when gh is not logged in, and when the backlog is not approved', async () => {
    const out = setup(false);
    const result = await out.sync('--apply');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not logged in');
    expect(out.created()).toEqual([]);

    const draft = setup();
    writeFileSync(join(draft.root, 'docs/backlog.md'), SAMPLE.replace('Approved', 'Draft'));
    const refused = await draft.sync('--apply');
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain('not approved');
    expect(draft.calls()).toEqual([]);
  });

  it('[B-03] is listed in --help and rejects extra arguments', async () => {
    const help = await execa(process.execPath, [bin, '--help']);
    expect(help.stdout).toContain('backlog sync');
    const bad = await execa(process.execPath, [bin, 'backlog', 'nope'], { reject: false });
    expect(bad.exitCode).toBe(1);
    expect(bad.stderr).toContain('Unknown command');
  });
});
