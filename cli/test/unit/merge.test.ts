import { describe, expect, it } from 'vitest';
import { mergeJson, unmergeJson } from '../../src/merge/json';
import { findBlock, removeBlock, upsertBlock } from '../../src/merge/markdown-block';

const wrapped = '<!-- cc-ai-stack:begin -->\nbody\n<!-- cc-ai-stack:end -->';

describe('marked blocks', () => {
  it.each(['', 'a\n', 'a', 'a\n\n', '# T\r\n\r\ntext\r\n', '# T\r\ntext'])('[M-01] round-trips %j byte for byte', (text) => {
    const added = upsertBlock(text, 'body', 'html');
    expect(findBlock(added, 'html')?.replace(/\r/g, '')).toBe(wrapped);
    expect(removeBlock(added, 'html')).toBe(text);
  });

  it('[M-02] keeps CRLF line endings', () => {
    expect(upsertBlock('a\r\n', 'x\ny', 'html')).not.toMatch(/(?<!\r)\n/);
  });

  it('[M-03] replaces an existing block in place', () => {
    const text = `top\n\n${wrapped}\nbottom\n`;
    expect(upsertBlock(text, 'new', 'html')).toBe(text.replace('body', 'new'));
  });

  it('[M-04] uses comment lines for ignore files', () => {
    const added = upsertBlock('dist/\n', '.claude/settings.local.json', 'hash');
    expect(added).toBe('dist/\n\n# cc-ai-stack:begin\n.claude/settings.local.json\n# cc-ai-stack:end\n');
    expect(removeBlock(added, 'hash')).toBe('dist/\n');
  });

  it.each([
    `${wrapped}\n${wrapped}\n`,
    '<!-- cc-ai-stack:begin -->\nbody\n',
    'body\n<!-- cc-ai-stack:end -->\n',
    '<!-- cc-ai-stack:end -->\n<!-- cc-ai-stack:begin -->\n',
  ])('[M-05] refuses broken markers %j', (text) => {
    expect(() => upsertBlock(text, 'x', 'html')).toThrow(/cc-ai-stack/);
    expect(() => removeBlock(text, 'html')).toThrow(/cc-ai-stack/);
  });

  it('[M-06] ignores markers mentioned inside a sentence', () => {
    expect(findBlock('see `<!-- cc-ai-stack:begin -->` here\n', 'html')).toBeUndefined();
  });
});

const patch = {
  extraKnownMarketplaces: { mk: { source: { source: 'github', repo: 'o/r' } } },
  enabledPlugins: { 'cc@mk': true },
};

describe('JSON settings', () => {
  it.each([
    '{}',
    '{}\n',
    '{\n  "permissions": { "allow": ["Bash(ls:*)"], "deny": [] }\n}\n',
    '{\n    "enabledPlugins": {\n        "x@y": true\n    },\n    "model": "opus"\n}',
    '{\n\t"enabledPlugins": {},\n\t"a": "}{\\"["\n}\n',
    '{"enabledPlugins":{"x@y":false}}\n',
    '{\r\n  "a": 1\r\n}\r\n',
    '\uFEFF{\n  "a": [\n    {}\n  ]\n}\n',
    '{\n}\n',
    '{ }',
    '{\n  "enabledPlugins": {\n  },\n  "extraKnownMarketplaces": { }\n}\n',
    '{\n  "a": 1,\n  "a": 2\n}\n',
  ])('[M-10] round-trips %j byte for byte', (text) => {
    const result = mergeJson(text, patch);
    const data = JSON.parse(result.text.replace('\uFEFF', ''));
    expect(data.enabledPlugins['cc@mk']).toBe(true);
    expect(data.extraKnownMarketplaces.mk).toEqual(patch.extraKnownMarketplaces.mk);
    expect(unmergeJson(result.text, result.added, result.parents, undefined, result.blanks).text).toBe(text);
  });

  it('[M-11] creates a new document', () => {
    const result = mergeJson(undefined, patch);
    expect(JSON.parse(result.text)).toEqual(patch);
    expect(result.text.endsWith('}\n')).toBe(true);
    expect(unmergeJson(result.text, result.added, result.parents).text).toBe('{}\n');
  });

  it('[M-12] never overwrites an existing value', () => {
    const text = '{\n  "enabledPlugins": { "cc@mk": false },\n  "extraKnownMarketplaces": []\n}\n';
    const result = mergeJson(text, patch);
    expect(result).toMatchObject({ text, added: [], conflicts: ['extraKnownMarketplaces', 'enabledPlugins.cc@mk'] });
  });

  it('[M-13] an identical value is neither added nor recorded', () => {
    const first = mergeJson(undefined, patch);
    expect(mergeJson(first.text, patch)).toMatchObject({ text: first.text, added: [], conflicts: [] });
  });

  it('[M-14] keeps values changed or added by the user', () => {
    const { text, added, parents } = mergeJson('{}\n', patch);
    const edited = text.replace('"cc@mk": true', '"cc@mk": false,\n    "mine@x": true');
    const result = unmergeJson(edited, added, parents);
    expect(result.kept).toEqual(['enabledPlugins.cc@mk']);
    expect(JSON.parse(result.text)).toEqual({ enabledPlugins: { 'cc@mk': false, 'mine@x': true } });
    const forced = unmergeJson(edited, added, parents, new Set(['enabledPlugins.cc@mk']));
    expect(JSON.parse(forced.text)).toEqual({ enabledPlugins: { 'mine@x': true } });
  });

  it.each(['{oops', '// c\n{}', '[1]', '"x"'])('[M-15] rejects %j', (text) => {
    expect(() => mergeJson(text, patch)).toThrow(/JSON/);
  });
});
