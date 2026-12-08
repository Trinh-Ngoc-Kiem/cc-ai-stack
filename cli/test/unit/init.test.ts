import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as clack from '@clack/prompts';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { init } from '../../src/commands/init';
import { CANCEL, type Request } from '../../src/questions/flow';
import { fixtureText, tempDir } from './helpers';

const answer = vi.fn((request: Request): unknown => request.initial);
vi.mock('../../src/questions/ui', () => ({ clackPrompter: () => ({ ask: async (r: Request) => answer(r) }) }));
vi.mock('@clack/prompts', () => ({
  select: vi.fn(),
  confirm: vi.fn(),
  note: vi.fn(),
  isCancel: (v: unknown) => typeof v === 'symbol',
}));
// No git, claude or tool probes: every command reports "not installed" unless a test says otherwise.
vi.mock('execa', () => ({ execa: vi.fn() }));

const commands = () => vi.mocked(execa).mock.calls.map((c) => [c[0], ...((c[1] as unknown as string[]) ?? [])].join(' '));
let output: string[] = [];
const tty = (value: boolean) => {
  process.stdin.isTTY = value;
  process.stdout.isTTY = value;
};

beforeEach(() => {
  vi.clearAllMocks();
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  vi.mocked(execa).mockImplementation((async () => ({ exitCode: 0, stdout: '1.0.0' })) as never);
  answer.mockImplementation((r) => r.initial);
  tty(true);
});
afterEach(() => tty(false));

const manifestIn = (dir: string) => parse(readFileSync(join(dir, '.claude-stack/project.yaml'), 'utf8'));
const confirms = (...values: unknown[]) => {
  for (const v of values) vi.mocked(clack.confirm).mockResolvedValueOnce(v as never);
};

describe('interactive init', () => {
  it('shows the summary, writes after confirmation and does not start kickoff unasked', async () => {
    const dir = tempDir();
    confirms(true, false);
    expect(await init({ dir, lang: 'vi' })).toBe(0);
    expect(vi.mocked(clack.note).mock.lastCall![0]).toContain('+ CLAUDE.md');
    expect(manifestIn(dir).ai.lang).toBe('vi');
    expect(commands()).not.toContain('claude /cc:kickoff');
  });

  it('localizes the confirmation buttons', async () => {
    confirms(true, false);
    await init({ dir: tempDir(), lang: 'vi' });
    for (const [options] of vi.mocked(clack.confirm).mock.calls) {
      expect(options).toMatchObject({ active: 'Có', inactive: 'Không' });
    }
  });

  it('starts kickoff only when confirmed', async () => {
    confirms(true, true);
    await init({ dir: tempDir(), lang: 'en' });
    expect(commands()).toContain('claude /cc:kickoff');
  });

  it('asks for the language when it cannot be detected', async () => {
    const env = { ...process.env };
    process.env.LANG = 'C';
    delete process.env.LC_ALL;
    delete process.env.LC_MESSAGES;
    vi.mocked(clack.select).mockResolvedValue('vi' as never);
    const dir = tempDir();
    confirms(true, false);
    await init({ dir });
    process.env = env;
    expect(manifestIn(dir).ai.lang).toBe('vi');
  });

  it.each([
    ['during the questions', () => answer.mockReturnValue(CANCEL)],
    ['at the summary', () => confirms(false)],
    ['with Ctrl+C at the summary', () => confirms(Symbol('cancel'))],
  ])('writes nothing when cancelled %s', async (_, setup) => {
    setup();
    const dir = join(tempDir(), 'app');
    expect(await init({ dir, lang: 'en' })).toBe(1);
    expect(existsSync(dir)).toBe(false);
    expect(output.join('\n')).toContain('Nothing was written');
  });

  it('skips the questions with a preset but still confirms', async () => {
    confirms(true, false);
    await init({ dir: tempDir(), preset: 'nest-react-pg', lang: 'en' });
    expect(answer).not.toHaveBeenCalled();
    expect(clack.confirm).toHaveBeenCalledTimes(2);
  });

  it('refuses to run without a terminal', async () => {
    tty(false);
    await expect(init({ dir: tempDir(), lang: 'en' })).rejects.toThrow('--yes');
  });
});

describe('non-interactive init', () => {
  beforeEach(() => tty(false));

  it('lets --lang override the language of --config', async () => {
    const dir = tempDir();
    const config = join(tempDir(), 'p.yaml');
    writeFileSync(config, fixtureText);
    await init({ dir, config, yes: true, lang: 'en' });
    expect(manifestIn(dir).ai.lang).toBe('en');
  });

  it('reports missing tools and a failed commit without failing', async () => {
    vi.mocked(execa).mockImplementation((async (command: string, args: string[]) => {
      if (command === 'claude') return { exitCode: undefined };
      if (args[0] === 'rev-parse') return { exitCode: 128 };
      if (args[0] === 'commit') return { exitCode: 128, stderr: 'no identity' };
      return { exitCode: 0, stdout: '' };
    }) as never);
    expect(await init({ dir: tempDir(), yes: true, lang: 'en' })).toBe(0);
    expect(output.join('\n')).toMatch(/no identity/);
    expect(output.join('\n')).toMatch(/Missing tools: claude/);
  });

  it('rejects a target that is a file', async () => {
    const file = join(tempDir(), 'f');
    writeFileSync(file, '');
    await expect(init({ dir: file, yes: true })).rejects.toThrow('not a directory');
  });
});
