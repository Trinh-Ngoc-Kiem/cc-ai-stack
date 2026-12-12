import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { QUESTIONS, type Condition } from '../../src/catalog/catalog';
import en from '../../src/i18n/en.json';
import vi from '../../src/i18n/vi.json';
import { parseManifest } from '../../src/manifest/schema';

const fields = new Map(QUESTIONS.map((q) => [q.field, q]));
const allowed = (field: string): string[] => {
  const q = fields.get(field)!;
  return [...(q.options ?? []).map((o) => o.id), 'auto', 'none', 'other'];
};
const conditions = (c: Condition | Condition[] | undefined): Condition[] => (c ? [c].flat() : []);

describe('catalog', () => {
  it('has both labels and a tier everywhere', () => {
    for (const q of QUESTIONS) {
      expect(q.label.en && q.label.vi, q.field).toBeTruthy();
      for (const o of q.options ?? []) {
        expect(o.label.en && o.label.vi, `${q.field}.${o.id}`).toBeTruthy();
        expect(['T1', 'T2', 'T3']).toContain(o.tier);
      }
    }
  });

  it('only refers to existing earlier fields and ids', () => {
    const seen = new Set<string>();
    for (const q of QUESTIONS) {
      const all = [
        ...conditions(q.requires),
        ...(q.options ?? []).flatMap((o) => conditions(o.requires)),
        ...(q.defaults ?? []).map((d) => d.when),
      ];
      for (const condition of all) {
        for (const [field, rule] of Object.entries(condition)) {
          expect(seen.has(field), `${q.field} depends on later or unknown ${field}`).toBe(true);
          for (const id of rule.in ?? rule.not ?? []) expect(allowed(field), `${field}=${id}`).toContain(id);
        }
      }
      seen.add(q.field);
    }
    for (const o of QUESTIONS.flatMap((q) => q.options ?? [])) {
      for (const [field, value] of Object.entries(o.implies ?? {})) {
        for (const id of [value].flat()) expect(allowed(field), `implies ${field}=${id}`).toContain(id);
      }
    }
  });

  it('has the same i18n keys in en and vi', () => {
    expect(Object.keys(vi).sort()).toEqual(Object.keys(en).sort());
  });

  it('ships presets that are valid manifests', () => {
    const dir = new URL('../../assets/presets/', import.meta.url);
    const names = readdirSync(dir).sort();
    expect(names).toEqual([
      'fastapi-next-pg.yaml', 'gin-next-pg.yaml', 'nest-next-aws.yaml', 'nest-next-expo-pg.yaml', 'nest-next-pg.yaml', 'nest-nuxt-pg.yaml', 'nest-react-pg.yaml', 'nest-vue-pg.yaml', 'spring-next-pg.yaml',
    ]);
    for (const name of names) {
      const result = parseManifest(parse(readFileSync(new URL(name, dir), 'utf8')));
      expect(result.ok ? [] : result.errors, name).toEqual([]);
    }
  });
});
