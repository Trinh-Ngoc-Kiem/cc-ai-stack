import { describe, expect, it } from 'vitest';
import { loadPreset } from '../../src/presets';
import { render } from '../../src/render/render';
import { projectFiles } from '../../src/render/project';

describe('render', () => {
  it('replaces paths and joins lists', () => {
    expect(render('{{a.b}} / {{list}}', { a: { b: 'x' }, list: ['p', 'q'] })).toBe('x / p, q');
  });

  it.each([['none'], [''], [[]], [undefined]])('drops an if block for %j, including nested ones', (v) => {
    expect(render('a{{#if v}}b{{#if w}}c{{/if}}{{/if}}d', { v, w: 'y' })).toBe('ad');
  });

  it('keeps an if block for a real value and does not re-expand values', () => {
    expect(render('{{#if v}}{{v}}{{/if}}', { v: '{{w}}' })).toBe('{{w}}');
  });

  it('fails on an unknown variable or an unbalanced block', () => {
    expect(() => render('{{nope}}', {})).toThrow('nope');
    expect(() => render('{{#if a}}x', { a: 1 })).toThrow();
  });
});

describe('project files', () => {
  it.each([
    ['nest-next-pg', 'en'], ['nest-next-pg', 'vi'], ['nest-react-pg', 'en'], ['nest-react-pg', 'vi'],
  ] as const)('renders %s in %s', (preset, lang) => {
    const files = projectFiles(loadPreset(preset, { name: 'demo', lang }));
    expect(Object.fromEntries(files.map((f) => [f.path, f.content]))).toMatchSnapshot();
  });

  it('adds AGENTS.md only for other agents and Claude settings only for Claude Code', () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    const paths = () => projectFiles(manifest).map((f) => f.path);
    expect(paths()).not.toContain('AGENTS.md');
    expect(paths()).toContain('.claude/settings.json');
    manifest.ai.agents = ['codex'];
    expect(paths()).toContain('AGENTS.md');
    expect(paths()).not.toContain('.claude/settings.json');
  });

  // Found in the pilot: Redis and husky were declared but missing from the profile agents read.
  it.each(['en', 'vi'] as const)('mentions every declared choice in the %s profile', (lang) => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang });
    Object.assign(manifest.data, { cache: 'redis', queue: 'bullmq', search: 'meilisearch', storage: 's3' });
    manifest.aiFeatures = 'claude';
    manifest.infra.iac = 'terraform';
    manifest.infra.observability = 'sentry';
    Object.assign(manifest.workflow, { commitHooks: 'husky', dependencyBot: 'renovate', loadTest: 'k6' });
    const profile = String(projectFiles(manifest).find((f) => f.path === 'CLAUDE.md')!.content);
    for (const id of ['redis', 'bullmq', 'meilisearch', 's3', 'claude', 'terraform', 'sentry', 'husky', 'renovate', 'k6']) {
      expect(profile, id).toContain(id);
    }
  });

  it('writes the verified plugin settings', () => {
    const files = projectFiles(loadPreset('nest-next-pg', { name: 'demo', lang: 'en' }));
    const settings = JSON.parse(String(files.find((f) => f.path === '.claude/settings.json')!.content));
    expect(settings).toEqual({
      extraKnownMarketplaces: { 'cc-ai-stack': { source: { source: 'github', repo: 'kiemtn-98/cc-ai-stack' } } },
      enabledPlugins: { 'cc@cc-ai-stack': true },
    });
  });
});
