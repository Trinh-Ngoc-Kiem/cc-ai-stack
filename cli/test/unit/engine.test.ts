import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import {
  back, buildManifest, choices, defaultValue, defaults, isVisible, nextQuestion, validateAnswer,
  type Answers,
} from '../../src/questions/engine';
import { loadPreset } from '../../src/presets';

const q = (field: string) => QUESTIONS.find((x) => x.field === field)!;
const ids = (field: string, answers: Answers) => choices(q(field), answers).map((c) => c.id);
const base: Answers = { name: 'my-app', type: 'fullstack', language: 'typescript' };

describe('question engine', () => {
  it('asks the first unanswered visible question and ends with null', () => {
    expect(nextQuestion({})?.field).toBe('name');
    expect(nextQuestion({ name: 'a' })?.field).toBe('description');
    expect(nextQuestion(defaults({ name: 'a' }))).toBeNull();
  });

  it.each([
    ['backend.framework', { type: 'frontend' }, false],
    ['backend.framework', { type: 'api' }, true],
    ['frontend.framework', { type: 'api' }, false],
    ['data.orm', { 'backend.framework': 'nestjs', 'data.db': 'none' }, false],
    ['data.orm', { 'backend.framework': 'nestjs', 'data.db': 'postgres' }, true],
    ['layout.tool', { 'layout.kind': 'polyrepo' }, false],
    ['layout.packageManager', { language: 'python', 'frontend.framework': 'none' }, false],
    ['layout.packageManager', { language: 'python', 'frontend.framework': 'nextjs' }, true],
    ['backend.api', { 'backend.framework': 'none' }, false],
  ] as const)('shows %s for %j: %s', (field, answers, visible) => {
    expect(isVisible(q(field), answers)).toBe(visible);
  });

  it('filters ORM, framework and CI options by earlier answers', () => {
    const python = { ...base, language: 'python' };
    expect(ids('data.orm', python)).toEqual(['sqlalchemy', 'sqlmodel', 'django-orm', 'auto', 'none', 'other']);
    expect(ids('backend.framework', python)).toEqual(['fastapi', 'django', 'auto', 'none', 'other']);
    expect(ids('workflow.ci', { 'workflow.git': 'gitlab' })).toContain('gitlab-ci');
    expect(ids('workflow.ci', { 'workflow.git': 'gitlab' })).not.toContain('github-actions');
    expect(ids('data.orm', { ...base, language: 'auto' })).toEqual(expect.arrayContaining(['prisma', 'gorm']));
  });

  it('derives defaults from earlier answers', () => {
    expect(defaultValue(q('data.orm'), { ...base, language: 'python' })).toBe('sqlalchemy');
    expect(defaultValue(q('data.orm'), { ...base, language: 'python', 'backend.framework': 'django' })).toBe(
      'django-orm',
    );
    expect(defaultValue(q('data.db'), { ...base, 'infra.target': 'vercel' })).toBe('neon');
    expect(defaultValue(q('infra.iac'), { ...base, 'infra.target': 'aws-ecs' })).toBe('terraform');
    expect(defaultValue(q('infra.iac'), { ...base, 'infra.target': 'vps-compose' })).toBe('none');
    expect(defaultValue(q('data.db'), { ...base, 'backend.framework': 'nestjs' })).toBe('postgres');
    expect(defaultValue(q('workflow.unit'), { ...base, 'backend.framework': 'none' })).toBe('vitest');
    expect(defaultValue(q('workflow.tasks'), { 'workflow.git': 'gitlab' })).toBe('gitlab-issues');
  });

  it('uses the first remaining choice when the default is filtered out', () => {
    expect(defaultValue(q('backend.framework'), { ...base, language: 'rust' })).toBe('axum');
  });

  it('steps back, forgetting the answer and its note', () => {
    const state = { history: ['name', 'type'], answers: { name: 'a', type: 'other' }, notes: { type: 'x' } };
    expect(back(state)).toEqual({ history: ['name'], answers: { name: 'a' }, notes: {} });
    expect(back({ history: [], answers: {}, notes: {} })).toEqual({ history: [], answers: {}, notes: {} });
  });

  it('validates names, coverage and exclusive multi choices', () => {
    expect(validateAnswer(q('name'), 'ok-1')).toBeNull();
    expect(validateAnswer(q('name'), 'Not OK')).toBe('error.name');
    expect(validateAnswer(q('workflow.coverage'), 101)).toBe('error.coverage');
    expect(validateAnswer(q('backend.api'), ['rest', 'auto'])).toBe('error.exclusive');
    expect(validateAnswer(q('ai.agents'), [])).toBe('error.required');
  });

  it('builds a manifest equal to the preset from the defaults', () => {
    const built = buildManifest(defaults({ name: 'my-app', 'ai.lang': 'en' }));
    expect(built).toEqual(loadPreset('nest-next-pg', { name: 'my-app', lang: 'en' }));
  });

  it('fills hidden fields with "none" or empty lists', () => {
    const m = buildManifest(defaults({ name: 'x', type: 'cli-library', language: 'go' }));
    expect(m.backend).toEqual({ framework: 'none', api: [] });
    expect(m.data.orm).toBe('none');
    expect(m.layout.packageManager).toBe('none');
  });

  it('produces a valid manifest for every single choice of every question', () => {
    for (const question of QUESTIONS.filter((x) => x.kind === 'select')) {
      for (const option of question.options!) {
        // The language must allow the option, e.g. gorm only exists for Go.
        const language = [option.requires ?? {}].flat()[0]?.language?.in?.[0] ?? 'typescript';
        const answers = defaults({ name: 'x', language, [question.field]: option.id });
        expect(() => buildManifest(answers), `${question.field}=${option.id}`).not.toThrow();
      }
    }
  });
});
