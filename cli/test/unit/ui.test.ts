import * as clack from '@clack/prompts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BACK, CANCEL } from '../../src/questions/flow';
import { clackPrompter } from '../../src/questions/ui';

vi.mock('@clack/prompts', () => ({
  select: vi.fn(),
  multiselect: vi.fn(),
  text: vi.fn(),
  isCancel: (v: unknown) => typeof v === 'symbol',
}));

const choice = (id: string) => ({ id, label: id.toUpperCase() });
const request = { field: 'f', message: 'm', canGoBack: true, backLabel: 'Back', choices: [choice('a')] };

describe('clack prompter', () => {
  beforeEach(() => vi.clearAllMocks());
  const ui = clackPrompter();

  it('adds a back option to selects and maps it', async () => {
    vi.mocked(clack.select).mockImplementation(async (o) => o.options.at(-1)!.value);
    expect(await ui.ask({ ...request, kind: 'select', initial: 'a' })).toBe(BACK);
    vi.mocked(clack.select).mockResolvedValue('a');
    expect(await ui.ask({ ...request, kind: 'select', initial: 'a', canGoBack: false })).toBe('a');
    expect(vi.mocked(clack.select).mock.lastCall![0].options).toHaveLength(1);
  });

  it('treats a ticked back entry in a multiselect as back', async () => {
    vi.mocked(clack.multiselect).mockImplementation(async (o) => ['a', o.options.at(-1)!.value]);
    expect(await ui.ask({ ...request, kind: 'multi', initial: [] })).toBe(BACK);
  });

  it('treats "<" as back, an empty text as the initial value, and Ctrl+C as cancel', async () => {
    const text = { ...request, kind: 'text' as const, initial: 'x' };
    vi.mocked(clack.text).mockResolvedValue('<');
    expect(await ui.ask(text)).toBe(BACK);
    vi.mocked(clack.text).mockResolvedValue('');
    expect(await ui.ask(text)).toBe('x');
    vi.mocked(clack.text).mockResolvedValue(Symbol('cancel') as never);
    expect(await ui.ask(text)).toBe(CANCEL);
  });

  it('passes the initial value as default so the answered line shows it', async () => {
    vi.mocked(clack.text).mockResolvedValue('x');
    await ui.ask({ ...request, kind: 'text', initial: 'x' });
    expect(vi.mocked(clack.text).mock.lastCall![0].defaultValue).toBe('x');
  });

  it('validates text input but lets "<" through', async () => {
    vi.mocked(clack.text).mockResolvedValue('y');
    await ui.ask({ ...request, kind: 'text', initial: '', validate: (v) => (v === 'bad' ? 'nope' : undefined) });
    const validate = vi.mocked(clack.text).mock.lastCall![0].validate as (v: string) => string | undefined;
    expect([validate('bad'), validate('<'), validate('good')]).toEqual(['nope', undefined, undefined]);
  });
});
