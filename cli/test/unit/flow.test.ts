import { describe, expect, it } from 'vitest';
import { BACK, CANCEL, runQuestions, type Prompter } from '../../src/questions/flow';

type Script = (field: string, initial: unknown) => unknown;

const prompter = (script: Script): { asked: string[]; p: Prompter } => {
  const asked: string[] = [];
  return {
    asked,
    p: {
      async ask(request) {
        asked.push(request.field);
        return script(request.field, request.initial) as never;
      },
    },
  };
};

describe('interactive flow', () => {
  it('accepting every default yields a valid manifest', async () => {
    const { p } = prompter((_f, initial) => initial);
    const manifest = await runQuestions(p, { name: 'demo', lang: 'vi' });
    expect(manifest).toMatchObject({ name: 'demo', ai: { lang: 'vi' }, backend: { framework: 'nestjs' } });
  });

  it('goes back and re-asks, so dependent answers follow the new choice', async () => {
    let wentBack = false;
    const { p, asked } = prompter((field, initial) => {
      if (field === 'language') return wentBack ? 'python' : 'typescript';
      if (field === 'backend.framework' && !wentBack) {
        wentBack = true;
        return BACK;
      }
      return initial;
    });
    const manifest = await runQuestions(p, { name: 'demo', lang: 'en' });
    expect(asked.filter((f) => f === 'language')).toHaveLength(2);
    expect(manifest).toMatchObject({ language: 'python', backend: { framework: 'fastapi' } });
  });

  it('asks for a note after "other"', async () => {
    const { p } = prompter((field, initial) => {
      if (field === 'auth') return 'other';
      if (field === 'note:auth') return 'LDAP';
      return initial;
    });
    expect((await runQuestions(p, { name: 'demo', lang: 'en' })).notes).toEqual({ auth: 'LDAP' });
  });

  it('returns to the question when going back from the note', async () => {
    let first = true;
    const { p } = prompter((field, initial) => {
      if (field === 'auth') return first ? 'other' : 'clerk';
      if (field === 'note:auth') {
        first = false;
        return BACK;
      }
      return initial;
    });
    expect((await runQuestions(p, { name: 'demo', lang: 'en' })).auth).toBe('clerk');
  });

  it('throws on cancel', async () => {
    const { p } = prompter(() => CANCEL);
    await expect(runQuestions(p, { name: 'demo', lang: 'en' })).rejects.toThrow('cancelled');
  });
});
