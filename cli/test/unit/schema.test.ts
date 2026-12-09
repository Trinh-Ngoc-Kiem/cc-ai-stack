import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../src/manifest/schema';
import { validManifest } from './helpers';

const errorsOf = (input: unknown): string[] => {
  const result = parseManifest(input);
  return result.ok ? [] : result.errors;
};

describe('manifest schema', () => {
  it('accepts the example manifest and fills optional fields', () => {
    const result = parseManifest(validManifest());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.data.search).toBe('none');
    expect(result.manifest.workflow.commitHooks).toBe('none');
    expect(result.manifest.notes).toEqual({});
  });

  it('accepts the optional hook switches and rejects unknown ones', () => {
    const m = validManifest();
    m.ai.hooks = { format: false };
    expect(errorsOf(m)).toEqual([]);
    m.ai.hooks = { format: 'no', guard: false };
    const errors = errorsOf(m).join('\n');
    expect(errors).toMatch(/^ai\.hooks\.format: /m);
    expect(errors).toMatch(/^ai\.hooks: .*guard/m);
  });

  it('reports a missing field by path', () => {
    const m = validManifest();
    delete m.backend.framework;
    expect(errorsOf(m).join('\n')).toMatch(/^backend\.framework: /m);
  });

  it('rejects an unknown value and an unknown key', () => {
    const m = validManifest();
    m.frontend.framework = 'jquery';
    m.infra.regoin = 'x';
    const errors = errorsOf(m).join('\n');
    expect(errors).toMatch(/^frontend\.framework: /m);
    expect(errors).toMatch(/^infra: .*regoin/m);
  });

  it.each(['auto', 'none'])('accepts %s for a selectable field', (value) => {
    const m = validManifest();
    m.auth = value;
    m.data.db = value;
    expect(errorsOf(m)).toEqual([]);
  });

  it('requires a note for "other"', () => {
    const m = validManifest();
    m.backend.framework = 'other';
    expect(errorsOf(m).join('\n')).toMatch(/^notes\.backend\.framework: /m);
    m.notes = { 'backend.framework': 'Phoenix' };
    expect(errorsOf(m)).toEqual([]);
  });

  it('requires a note for "other" inside a list', () => {
    const m = validManifest();
    m.frontend.ui = ['tailwind', 'other'];
    expect(errorsOf(m).join('\n')).toMatch(/^notes\.frontend\.ui: /m);
  });

  it('does not allow auto or none to be combined with other values in a list', () => {
    const m = validManifest();
    m.backend.api = ['rest', 'auto'];
    expect(errorsOf(m).join('\n')).toMatch(/^backend\.api: /m);
  });

  it.each([-1, 101, 80.5])('rejects coverage %s', (coverage) => {
    const m = validManifest();
    m.workflow.coverage = coverage;
    expect(errorsOf(m).join('\n')).toMatch(/^workflow\.coverage: /m);
  });

  it.each(['My App', '../evil', '', '-x'])('rejects the project name %j', (name) => {
    const m = validManifest();
    m.name = name;
    expect(errorsOf(m).join('\n')).toMatch(/^name: /m);
  });

  it('rejects another schema version and a non-object', () => {
    expect(errorsOf({ ...validManifest(), schemaVersion: 2 }).join('\n')).toMatch(/^schemaVersion: /m);
    expect(errorsOf(null)).not.toEqual([]);
  });
});
