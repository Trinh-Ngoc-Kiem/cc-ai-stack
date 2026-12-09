// The interactive loop, independent of the terminal library.
import { QUESTIONS, type Lang, type Value } from '../catalog/catalog';
import { translate } from '../i18n/i18n';
import type { Manifest } from '../manifest/schema';
import { back, buildManifest, choices, defaultValue, nextQuestion, validateAnswer, type State } from './engine';

export const BACK = Symbol('back');
export const CANCEL = Symbol('cancel');

export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

export type Request = {
  field: string;
  kind: 'text' | 'select' | 'multi';
  message: string;
  initial: Value;
  choices?: { id: string; label: string; hint?: string }[];
  canGoBack: boolean;
  backLabel: string;
  validate?: (value: Value) => string | undefined;
};

export type Prompter = { ask(request: Request): Promise<Value | typeof BACK | typeof CANCEL> };

const HINTS = { T1: 'tier.t1', T2: 'tier.t2', T3: 'tier.t3' } as const;

export async function runQuestions(prompter: Prompter, seed: { name: string; lang: Lang }): Promise<Manifest> {
  const state = await askQuestions(prompter, seed);
  return buildManifest(state.answers, state.notes);
}

/** Asks every visible question that `preset` does not answer already. */
export async function askQuestions(
  prompter: Prompter,
  seed: { name: string; lang: Lang },
  preset: Partial<Pick<State, 'answers' | 'notes'>> & { initial?: Record<string, Value> } = {},
): Promise<State> {
  const t = translate(seed.lang);
  let state: State = { history: [], answers: { ...preset.answers }, notes: { ...preset.notes } };
  // Remembers what was picked, so going back preselects the previous answer.
  const previous: Record<string, Value> = { name: seed.name, 'ai.lang': seed.lang, ...preset.initial };

  const ask = async (request: Omit<Request, 'canGoBack' | 'backLabel'>) => {
    const answer = await prompter.ask({ ...request, canGoBack: state.history.length > 0, backLabel: t('back') });
    if (answer === CANCEL) throw new Cancelled();
    return answer;
  };

  for (let question = nextQuestion(state.answers); question; question = nextQuestion(state.answers)) {
    const { field } = question;
    const available = choices(question, state.answers);
    const remembered = previous[field];
    const stillOffered =
      remembered !== undefined &&
      (question.kind === 'text' ||
        question.kind === 'number' ||
        [remembered].flat().every((id) => available.some((c) => c.id === id)));
    const q = question;
    const validate = (value: Value) => {
      const key = validateAnswer(q, value);
      return key ? t(key) : undefined;
    };

    const answer = await ask({
      field,
      kind: question.kind === 'number' ? 'text' : question.kind,
      message: question.label[seed.lang],
      initial: stillOffered ? remembered : defaultValue(question, state.answers),
      choices: question.options
        ? available.map(({ id, option }) => ({
            id,
            label: option ? option.label[seed.lang] : t(`choice.${id}`),
            hint: option ? t(HINTS[option.tier]) : undefined,
          }))
        : undefined,
      validate,
    });

    if (answer === BACK) {
      state = back(state);
      continue;
    }
    const value = question.kind === 'number' ? Number(answer) : answer;

    if ([value].flat().includes('other')) {
      const note = await ask({
        field: `note:${field}`,
        kind: 'text',
        message: t('note', { question: question.label[seed.lang] }),
        initial: state.notes[field] ?? '',
        validate: (v) => (String(v).trim() ? undefined : t('error.required')),
      });
      // Going back from the note re-asks the same question.
      if (note === BACK) continue;
      state.notes[field] = String(note).trim();
    }

    previous[field] = value;
    state.answers[field] = value;
    state.history.push(field);
  }

  return state;
}

export const questionLabel = (field: string, lang: Lang): string =>
  QUESTIONS.find((q) => q.field === field)?.label[lang] ?? field;
