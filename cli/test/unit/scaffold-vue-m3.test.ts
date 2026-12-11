// Phase 3d, M3: Vue + Vite and Nuxt become tested stacks, with their presets and detection.
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { detect } from '../../src/detect/detect';
import type { RepoView } from '../../src/detect/repo';
import { loadPreset, PRESETS } from '../../src/presets';
import { planScaffold } from '../../src/scaffold/plan';

const frontend = QUESTIONS.find((q) => q.field === 'frontend.framework')!.options!;
const option = (id: string) => frontend.find((o) => o.id === id)!;

describe('[C-CAT-01] catalog', () => {
  it.each(['vue-vite', 'nuxt'])('marks %s as tested and adds TanStack Query', (id) => {
    expect(option(id).tier).toBe('T1');
    expect(option(id).implies).toEqual({ 'frontend.state': ['tanstack-query'] });
  });

  it.each([['react-router', 'T2'], ['angular', 'T3'], ['sveltekit', 'T3'], ['astro', 'T3']])('leaves %s at %s', (id, tier) => {
    expect(option(id).tier).toBe(tier);
    expect(option(id).implies).toBeUndefined();
  });
});

describe.each([['nest-vue-pg', 'vue-vite'], ['nest-nuxt-pg', 'nuxt']])('preset %s', (name, framework) => {
  it('[C-PL-02] is a supported stack', () => {
    expect(PRESETS).toContain(name);
    const manifest = loadPreset(name, { name: 'demo', lang: 'vi' });
    expect(manifest.frontend).toMatchObject({ framework, state: ['tanstack-query'] });
    expect(manifest.backend.framework).toBe('nestjs');
    expect(planScaffold(manifest).unsupported).toEqual([]);
  });

  it('differs from nest-react-pg only in the frontend framework', () => {
    const base = loadPreset('nest-react-pg', { name: 'demo', lang: 'en' });
    expect(loadPreset(name, { name: 'demo', lang: 'en' })).toEqual({ ...base, frontend: { ...base.frontend, framework } });
  });
});

const repoOf = (files: Record<string, string>): RepoView => ({
  files: Object.keys(files).sort(),
  read: (path) => files[path],
  truncated: false,
});
const pkg = (...names: string[]) => JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, '1'])) });
const frontendOf = (files: Record<string, string>) =>
  detect(repoOf(files), { name: 'demo', lang: 'en' }).fields['frontend.framework']!;

describe('[C-DET-01] detect Sentry', () => {
  it.each(['@sentry/vue', '@sentry/nuxt'])('reports observability from %s', (name) => {
    const detection = detect(repoOf({ 'package.json': pkg('vue', 'vite', name) }), { name: 'demo', lang: 'en' });
    expect(detection.fields['infra.observability']!.value).toBe('sentry');
  });
});

describe('[C-DET-01] detect', () => {
  it('names the Nuxt config as evidence', () => {
    const found = frontendOf({ 'package.json': pkg('nuxt', 'vue'), 'nuxt.config.ts': '', 'app/app.vue': '' });
    expect(found).toMatchObject({ value: 'nuxt', confidence: 'high' });
    expect(found.evidence).toEqual(expect.arrayContaining(['package.json: nuxt', 'nuxt.config.ts']));
  });

  it('does not take a Nuxt app with Vite for Vue + Vite', () => {
    const files = { 'apps/web/package.json': pkg('nuxt', 'vue', 'vite'), 'apps/web/nuxt.config.ts': '', 'apps/web/vite.config.ts': '' };
    const detection = detect(repoOf(files), { name: 'demo', lang: 'en' });
    expect(detection.fields['frontend.framework']).toMatchObject({ value: 'nuxt', confidence: 'high' });
    expect(detection.warnings.join()).not.toContain('frontend.framework');
  });

  it('finds Nuxt from its config alone', () => {
    expect(frontendOf({ 'package.json': pkg(), 'nuxt.config.js': '' })).toMatchObject({ value: 'nuxt' });
  });

  it('finds Vue + Vite from its dependencies, not from every component', () => {
    const found = frontendOf({ 'package.json': pkg('vue', 'vite'), 'src/App.vue': '', 'src/Other.vue': '' });
    expect(found).toMatchObject({ value: 'vue-vite', confidence: 'high' });
    expect(found.evidence).toEqual(['package.json: vue + vite']);
  });
});
