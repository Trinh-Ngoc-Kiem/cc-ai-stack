// Pure question logic: visibility, choices, defaults, stepping back and building the manifest.
import { QUESTIONS, type Condition, type Option, type Question, type Value } from '../catalog/catalog';
import { parseManifest, type Manifest } from '../manifest/schema';

export type Answers = Record<string, Value>;
export type Notes = Record<string, string>;
export type State = { history: string[]; answers: Answers; notes: Notes };

export type Choice = { id: string; option?: Option };

const NAME = /^[a-z0-9][a-z0-9._-]*$/;

// A question that is not asked counts as its `hidden` value; one still to be asked never blocks anything.
function valueOf(field: string, answers: Answers): Value | undefined {
  const question = QUESTIONS.find((q) => q.field === field)!;
  return isVisible(question, answers) ? answers[field] : question.hidden;
}

function matches(condition: Condition, answers: Answers): boolean {
  return Object.entries(condition).every(([field, rule]) => {
    const value = valueOf(field, answers);
    if (value === undefined) return true;
    const id = String(value);
    return (!rule.in || rule.in.includes(id)) && !rule.not?.includes(id);
  });
}

const holds = (requires: Condition | Condition[] | undefined, answers: Answers): boolean =>
  !requires || [requires].flat().some((condition) => matches(condition, answers));

export const isVisible = (question: Question, answers: Answers): boolean => holds(question.requires, answers);

export const choices = (question: Question, answers: Answers): Choice[] => [
  ...(question.options ?? []).filter((o) => holds(o.requires, answers)).map((option) => ({ id: option.id, option })),
  ...(question.extra ?? []).map((id) => ({ id })),
];

// Suggestions made by options already chosen; later questions win.
function implied(field: string, answers: Answers): Value | undefined {
  let suggestion: Value | undefined;
  for (const question of QUESTIONS) {
    if (question.field === field) break;
    const chosen = [answers[question.field] ?? []].flat();
    for (const option of question.options ?? []) {
      if (chosen.includes(option.id)) suggestion = option.implies?.[field] ?? suggestion;
    }
  }
  return suggestion;
}

export function defaultValue(question: Question, answers: Answers): Value {
  const conditional = question.defaults?.find((d) => matches(d.when, answers))?.value;
  const wanted = conditional ?? implied(question.field, answers) ?? question.default;
  if (question.kind === 'text' || question.kind === 'number') return wanted;

  const ids = choices(question, answers).map((c) => c.id);
  if (question.kind === 'multi') return [wanted].flat().map(String).filter((id) => ids.includes(id));
  return ids.includes(String(wanted)) ? wanted : ids[0]!;
}

export const nextQuestion = (answers: Answers): Question | null =>
  QUESTIONS.find((q) => answers[q.field] === undefined && isVisible(q, answers)) ?? null;

/** Fills every unanswered visible question with its default. */
export function defaults(answers: Answers): Answers {
  const result = { ...answers };
  for (let q = nextQuestion(result); q; q = nextQuestion(result)) result[q.field] = defaultValue(q, result);
  return result;
}

export function back({ history, answers, notes }: State): State {
  const field = history.at(-1);
  if (field === undefined) return { history, answers, notes };
  const nextAnswers = { ...answers };
  const nextNotes = { ...notes };
  delete nextAnswers[field];
  delete nextNotes[field];
  return { history: history.slice(0, -1), answers: nextAnswers, notes: nextNotes };
}

/** Returns an i18n key describing the problem, or null. */
export function validateAnswer(question: Question, value: Value): string | null {
  if (question.field === 'name') return NAME.test(String(value)) ? null : 'error.name';
  if (question.kind === 'number') {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 && number <= 100 ? null : 'error.coverage';
  }
  if (question.kind === 'multi') {
    const list = [value].flat().map(String);
    if (list.length > 1 && list.some((id) => id === 'auto' || id === 'none')) return 'error.exclusive';
    // Lists without "none" (environments, agents) need at least one entry.
    if (!list.length && !question.extra) return 'error.required';
  }
  return null;
}

export function buildManifest(answers: Answers, notes: Notes = {}): Manifest {
  const result: Record<string, unknown> = { schemaVersion: 1 };
  for (const question of QUESTIONS) {
    const visible = isVisible(question, answers);
    const value = visible ? answers[question.field] : question.hidden;
    if (value === undefined || (question.field === 'description' && value === '')) continue;
    const path = question.field.split('.');
    const key = path.pop()!;
    let target = result;
    for (const part of path) target = (target[part] ??= {}) as Record<string, unknown>;
    target[key] = value;
  }
  const parsed = parseManifest({ ...result, notes });
  if (!parsed.ok) throw new Error(`Invalid answers:\n  ${parsed.errors.join('\n  ')}`);
  return parsed.manifest;
}
