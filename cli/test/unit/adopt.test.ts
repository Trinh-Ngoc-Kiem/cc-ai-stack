import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as clack from '@clack/prompts';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { git } from '../../src/git/git';
import { CANCEL, type Request } from '../../src/questions/flow';
import { tempDir } from './helpers';

const answer = vi.fn((request: Request): unknown => request.initial);
vi.mock('../../src/questions/ui', () => ({ clackPrompter: () => ({ ask: async (r: Request) => answer(r) }) }));
vi.mock('@clack/prompts', () => ({
  select: vi.fn(),
  confirm: vi.fn(),
  isCancel: (v: unknown) => typeof v === 'symbol',
}));
// Real git, but never a real claude.
const claude = vi.fn();
vi.mock('execa', async (original) => {
  const real = await original<typeof import('execa')>();
  return {
    execa: vi.fn((command: string, args: string[], options: object) =>
      command === 'claude' ? claude(args) : real.execa(command, args, options),
    ),
  };
});

let output: string[] = [];
const text = () => output.join('\n');
const tty = (value: boolean) => {
  process.stdin.isTTY = value;
  process.stdout.isTTY = value;
};
const confirms = (...values: unknown[]) => {
  for (const v of values) vi.mocked(clack.confirm).mockResolvedValueOnce(v as never);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(clack.confirm).mockReset();
  vi.mocked(clack.select).mockReset();
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('XDG_CONFIG_HOME', '/dev/null');
  vi.stubEnv('GIT_AUTHOR_NAME', 't');
  vi.stubEnv('GIT_AUTHOR_EMAIL', 't@example.com');
  vi.stubEnv('GIT_COMMITTER_NAME', 't');
  vi.stubEnv('GIT_COMMITTER_EMAIL', 't@example.com');
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  answer.mockImplementation((r) => r.initial);
  tty(true);
});
afterEach(() => {
  tty(false);
  vi.unstubAllEnvs();
});

async function repo(files: Record<string, string> = { 'README.md': '# x\n' }): Promise<string> {
  const dir = tempDir();
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'init']]) {
    await execa('git', args, { cwd: dir });
  }
  return dir;
}
const status = async (dir: string) => String((await execa('git', ['status', '--porcelain'], { cwd: dir })).stdout);
const read = (dir: string, path: string) => readFileSync(join(dir, path), 'utf8');

describe('interactive adopt', () => {
  it('[A-20] asks only the unsure fields, prefilled, plus the level', async () => {
    const dir = await repo();
    vi.mocked(clack.select).mockResolvedValue('1' as never);
    answer.mockImplementation((r) => (r.field === 'workflow.tasks' ? 'github-issues' : r.initial));
    confirms(true);
    expect(await adopt({ dir, lang: 'en' })).toBe(0);
    const asked = answer.mock.calls.map(([r]) => r.field);
    expect(asked).toContain('workflow.tasks');
    expect(asked).not.toContain('name');
    expect(asked).not.toContain('data.cache');
    const manifest = parse(read(dir, '.claude-stack/project.yaml'));
    expect(manifest.origin).toBe('adopt');
    expect(manifest.workflow.tasks).toBe('github-issues');
  });

  it('[A-21] keeps a described "other" choice', async () => {
    const dir = await repo();
    vi.mocked(clack.select).mockResolvedValue('1' as never);
    answer.mockImplementation((r) => {
      if (r.field === 'auth') return 'other';
      return r.field === 'note:auth' ? 'LDAP' : r.initial;
    });
    confirms(true);
    expect(await adopt({ dir, lang: 'en' })).toBe(0);
    expect(parse(read(dir, '.claude-stack/project.yaml')).notes.auth).toBe('LDAP');
  });

  it.each([
    ['during the questions', () => answer.mockReturnValue(CANCEL)],
    ['at the level', () => vi.mocked(clack.select).mockResolvedValue(Symbol('c') as never)],
    ['at the diff', () => (vi.mocked(clack.select).mockResolvedValue('1' as never), confirms(false))],
  ])('[A-22] writes nothing when cancelled %s', async (_, setup) => {
    setup();
    const dir = await repo();
    expect(await adopt({ dir, lang: 'en' })).toBe(1);
    expect(await status(dir)).toBe('');
    expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(false);
    expect(text()).toContain('Nothing was written');
  });

  it('[A-23] asks for the language and starts onboarding only when confirmed', async () => {
    vi.stubEnv('LC_ALL', 'C');
    const dir = await repo();
    vi.mocked(clack.select).mockResolvedValue('vi' as never);
    confirms(true, true);
    expect(await adopt({ dir, level: '2' })).toBe(0);
    expect(read(dir, 'CLAUDE.md')).toContain('Quy trình AI');
    expect(claude).toHaveBeenCalledWith(['/cc:onboard']);
  });

  it('[A-24] writes the AGENTS.md block for other agents and shows the diff of changed files', async () => {
    const dir = await repo({ 'CLAUDE.md': '# Rules\n\nKeep it.\n', '.cursorrules': 'x\n' });
    expect(await adopt({ dir, lang: 'en', yes: true })).toBe(0);
    expect(read(dir, 'AGENTS.md')).toContain('`.cursorrules`');
    expect(read(dir, 'CLAUDE.md').startsWith('# Rules\n\nKeep it.\n\n<!-- cc-ai-stack:begin -->')).toBe(true);
    expect(text()).toContain('+## AI workflow');
  });

  it('[A-25] updates an untouched block when the manifest changes and reports conflicting settings', async () => {
    const dir = await repo({ '.claude/settings.json': '{ "enabledPlugins": { "cc@cc-ai-stack": false } }\n' });
    await adopt({ dir, lang: 'en', yes: true, noBranch: true });
    expect(text()).toContain('already has another value');
    const manifest = join(dir, '.claude-stack/project.yaml');
    writeFileSync(manifest, read(dir, '.claude-stack/project.yaml').replace('kind: polyrepo', 'kind: monorepo'));
    await execa('git', ['add', '-A'], { cwd: dir });
    await execa('git', ['commit', '-q', '-m', 'x'], { cwd: dir });
    expect(await adopt({ dir, lang: 'en', yes: true, noBranch: true })).toBe(0);
    expect(read(dir, 'CLAUDE.md')).toContain('monorepo');
    expect(await remove({ dir, lang: 'en', yes: true })).toBe(0);
    expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(false);
    expect(read(dir, '.claude/settings.json')).toBe('{ "enabledPlugins": { "cc@cc-ai-stack": false } }\n');
  });

  it('[A-26] reports a rejected commit', async () => {
    const dir = await repo();
    mkdirSync(join(dir, '.git/hooks'), { recursive: true });
    writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\necho "no thanks" >&2\nexit 1\n', { mode: 0o755 });
    expect(await adopt({ dir, lang: 'en', yes: true })).toBe(1);
    expect(text()).toContain('no thanks');
  });

  it('[A-27] refuses to rewrite a file that is not UTF-8', async () => {
    const dir = await repo();
    writeFileSync(join(dir, 'CLAUDE.md'), Buffer.from([0xff, 0xfe, 0x23, 0x00]));
    await execa('git', ['add', '-A'], { cwd: dir });
    await execa('git', ['commit', '-q', '-m', 'x'], { cwd: dir });
    await expect(adopt({ dir, lang: 'en', yes: true })).rejects.toThrow('UTF-8');
    expect(await status(dir)).toBe('');
  });
});

describe('review findings', () => {
  it('[R-02] reports uncommitted instead of failing when git ignores every file', async () => {
    const dir = await repo({ '.gitignore': '*\n!.gitignore\n!README.md\n', 'README.md': 'x\n' });
    expect(await adopt({ dir, lang: 'en', yes: true })).toBe(0);
    expect(text()).toContain('commit yourself');
  });

  it('[R-03] stops on an existing branch before asking anything', async () => {
    const dir = await repo();
    await execa('git', ['branch', 'chore/adopt-cc-ai-stack'], { cwd: dir });
    await expect(adopt({ dir, lang: 'en' })).rejects.toThrow('already exists');
    expect(answer).not.toHaveBeenCalled();
  });

  it.each([
    '{"schemaVersion":1,"files":{},"blocks":{"a":{"hash":"x","createdFile":false,"style":"bad"}}}',
    '{"schemaVersion":1,"files":{},"json":{"a":{"createdFile":false,"keys":1,"parents":[]}}}',
    '{"schemaVersion":1,"files":{},"blocks":[1]}',
  ])('[R-04] rejects a malformed managed.json %s', async (content) => {
    const dir = await repo({ '.claude-stack/managed.json': content });
    await expect(remove({ dir, lang: 'en', yes: true })).rejects.toThrow('Cannot read .claude-stack/managed.json');
  });

  it('[R-05] keeps git settings passed through the environment', async () => {
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'user.signature');
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'kept');
    const dir = await repo();
    expect(String((await git(dir, 'config', 'user.signature')).stdout)).toBe('kept');
    expect(String((await git(dir, 'config', 'core.fsmonitor')).stdout)).toBe('false');
  });

  it('[R-06] an interactive dry run asks but writes nothing', async () => {
    const dir = await repo();
    vi.mocked(clack.select).mockResolvedValue('1' as never);
    expect(await adopt({ dir, lang: 'en', dryRun: true })).toBe(0);
    expect(answer).toHaveBeenCalled();
    expect(await status(dir)).toBe('');
    expect(clack.confirm).not.toHaveBeenCalled();
  });

  it.each(['en', 'vi'])('[R-07] %s blocks match their snapshot', async (lang) => {
    const dir = await repo({ '.cursorrules': 'x\n', 'package.json': '{"dependencies":{"express":"5.0.0","pg":"8.0.0"}}\n' });
    await adopt({ dir, lang, yes: true });
    expect(`${read(dir, 'CLAUDE.md')}---\n${read(dir, 'AGENTS.md')}`).toMatchSnapshot();
  });
});

describe('interactive remove', () => {
  async function adopted(): Promise<string> {
    const dir = await repo();
    await adopt({ dir, lang: 'en', yes: true, noBranch: true });
    appendFileSync(join(dir, 'docs/plan.md'), 'mine\n');
    writeFileSync(join(dir, 'CLAUDE.md'), read(dir, 'CLAUDE.md').replace('Never commit', 'Do not commit'));
    const settings = read(dir, '.claude/settings.json').replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false');
    writeFileSync(join(dir, '.claude/settings.json'), settings);
    output = [];
    return dir;
  }

  it('[A-30] removes edited items when each one is confirmed', async () => {
    const dir = await adopted();
    confirms(true, true, true, true);
    expect(await remove({ dir, lang: 'en' })).toBe(0);
    expect(await status(dir)).toBe('');
    expect(clack.confirm).toHaveBeenCalledTimes(4);
  });

  it('[A-31] keeps what is declined', async () => {
    const dir = await adopted();
    confirms(false, false, false, true);
    expect(await remove({ dir, lang: 'en' })).toBe(0);
    expect(read(dir, 'docs/plan.md')).toContain('mine');
    expect(read(dir, '.claude/settings.json')).toContain('"cc@cc-ai-stack": false');
    expect(read(dir, '.claude/settings.json')).not.toContain('extraKnownMarketplaces');
  });

  it.each([
    ['at an edited item', [Symbol('c')]],
    ['at the final question', [false, false, false, false]],
  ])('[A-32] changes nothing when cancelled %s', async (_, values) => {
    const dir = await adopted();
    const before = await status(dir);
    confirms(...values);
    expect(await remove({ dir, lang: 'en' })).toBe(1);
    expect(await status(dir)).toBe(before);
  });

  it('[A-33] forgets entries that are already gone', async () => {
    const dir = await repo();
    await adopt({ dir, lang: 'en', yes: true, noBranch: true });
    writeFileSync(join(dir, 'CLAUDE.md'), 'rewritten\n');
    writeFileSync(join(dir, '.claude/settings.json'), '{}\n');
    expect(await remove({ dir, lang: 'en', yes: true })).toBe(0);
    expect(read(dir, 'CLAUDE.md')).toBe('rewritten\n');
    expect(existsSync(join(dir, '.claude-stack'))).toBe(false);
  });

  it('[A-34] needs a terminal or --yes', async () => {
    const dir = await adopted();
    tty(false);
    await expect(remove({ dir, lang: 'en' })).rejects.toThrow('--yes');
  });
});
