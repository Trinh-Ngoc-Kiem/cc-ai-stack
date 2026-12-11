import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const manifestFor = (preset: string, mutate: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(preset, { name: 'demo', lang: 'en' });
  manifest.frontend.framework = 'vue-vite';
  mutate(manifest);
  return manifest;
};

const fakeGenerate: Generate = async (step, cwd) => {
  if (step.command === 'uv') return;
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const scaffold = async (manifest: Manifest) => {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  const { written } = await runScaffold(root, manifest, fakeGenerate);
  return {
    written,
    read: (path: string) => readFileSync(join(root, path), 'utf8'),
    has: (path: string) => existsSync(join(root, path)),
  };
};

const BACKEND_PRESETS = ['nest-react-pg', 'fastapi-next-pg'];

describe.each(BACKEND_PRESETS)('Vue + Vite with %s', (preset) => {
  it.each(['none', 'expo'])('[C-PL-02] is supported with mobile %s', (mobile) => {
    const plan = planScaffold(manifestFor(preset, (m) => {
      m.mobile = mobile as Manifest['mobile'];
      if (mobile === 'expo') m.type = 'web-mobile';
    }));
    expect(plan.unsupported).toEqual([]);
    expect(plan.steps.filter((s) => s.app === 'web').map((s) => s.args[1])).toEqual([expect.stringMatching(/^create-vue@\d/)]);
    const at = plan.packs.indexOf('ts-vue-vite');
    expect(plan.packs.slice(at, at + 3)).toEqual(['ts-vue-vite', 'web-e2e', 'web-common-vue']);
    expect(plan.packs).not.toContain('web-common');
  });

  it('[C-PL-06] serves the web on port 80 behind Caddy', async () => {
    const manifest = manifestFor(preset);
    expect(planScaffold(manifest).values.WEB_CONTAINER_PORT).toBe('80');
    const { read } = await scaffold(manifest);
    expect(read('Caddyfile')).toContain('reverse_proxy web:80');
    const compose = parseYaml(read('docker-compose.yml'));
    expect(compose.services.web.ports.join()).toContain(':80');
  });
});

describe('Vue + Vite plan', () => {
  it.each([[['tailwind']], [['shadcn']]])('[C-PL-04] leaves frontend.ui %j for later', (ui) => {
    const { later, unsupported } = planScaffold(manifestFor('nest-react-pg', (m) => { m.frontend.ui = ui as Manifest['frontend']['ui']; }));
    expect(unsupported).toEqual([]);
    expect(later).toContain(`frontend.ui: ${ui.join()}`);
  });
});

describe('Vue + Vite generated project', () => {
  it('has the Vue app, the shared e2e files and no React data layer', async () => {
    const { read, has } = await scaffold(manifestFor('nest-react-pg'));
    for (const path of ['playwright.config.ts', 'e2e/smoke.spec.ts', 'src/items/ItemsPanel.vue', 'src/items/items-panel.test.ts', 'vitest.config.mts', 'Dockerfile', 'nginx.conf']) {
      expect(has(`apps/web/${path}`), path).toBe(true);
    }
    expect(has('apps/web/src/items/items-panel.tsx')).toBe(false);
    const pkg = JSON.parse(read('apps/web/package.json'));
    expect(pkg.scripts).toMatchObject({ dev: 'vite', build: 'vite build', typecheck: 'vue-tsc --build', test: 'vitest run --coverage', e2e: 'playwright test' });
    expect(Object.keys(pkg.dependencies)).toContain('@tanstack/vue-query');
    expect(Object.keys(pkg.dependencies)).not.toContain('@tanstack/react-query');
  });

  // pnpm fails the install on a dependency whose install script is not listed.
  it.each(['none', 'sentry-expo'])('lists the install script of vue-demi (%s)', async (variant) => {
    const { read } = await scaffold(manifestFor('nest-react-pg', (m) => {
      if (variant === 'none') return;
      m.type = 'web-mobile';
      m.mobile = 'expo';
      m.infra.observability = 'sentry';
    }));
    const { allowBuilds } = parseYaml(read('pnpm-workspace.yaml'));
    expect(allowBuilds['vue-demi']).toBe(false);
    if (variant !== 'none') expect(allowBuilds['@sentry/cli']).toBe(false);
  });

  it('[C-PL-07] keeps the API client identical to the React one', () => {
    expect(readAsset('stacks/web-common-vue/overlay/src/items/api.ts')).toBe(readAsset('stacks/web-common/overlay/src/items/api.ts'));
  });

  it('serves the build exactly as the React + Vite one', () => {
    expect(readAsset('stacks/ts-vue-vite/overlay/nginx.conf')).toBe(readAsset('stacks/ts-react-vite/overlay/nginx.conf'));
    expect(readAsset('stacks/ts-vue-vite/overlay/Dockerfile')).toBe(readAsset('stacks/ts-react-vite/overlay/Dockerfile'));
    expect(existsSync(assetUrl('stacks/web-common/overlay/playwright.config.ts'))).toBe(false);
  });

  it('[C-PL-05] without Sentry: no dependency, an empty hook file', async () => {
    const manifest = manifestFor('nest-react-pg', (m) => { m.infra.observability = 'none'; });
    expect(planScaffold(manifest).packs).not.toContain('sentry-vue');
    const { read, written } = await scaffold(manifest);
    expect(read('apps/web/package.json')).not.toContain('@sentry/');
    expect(written).toContain('apps/web/src/observability.ts');
    expect(read('apps/web/src/observability.ts')).not.toMatch(/sentry/i);
  });

  it('[C-PL-05] with Sentry: the SDK, the DSN in the build and the pack', async () => {
    const manifest = manifestFor('nest-react-pg', (m) => { m.infra.observability = 'sentry'; });
    expect(planScaffold(manifest).packs).toContain('sentry-vue');
    const { read } = await scaffold(manifest);
    expect(Object.keys(JSON.parse(read('apps/web/package.json')).dependencies)).toContain('@sentry/vue');
    expect(read('apps/web/Dockerfile')).toContain('ARG VITE_SENTRY_DSN');
    expect(read('apps/web/src/observability.ts')).toContain('@sentry/vue');
  });
});

const nuxt = (preset: string, mutate: (m: Manifest) => void = () => {}) =>
  manifestFor(preset, (m) => {
    m.frontend.framework = 'nuxt';
    mutate(m);
  });

describe.each(BACKEND_PRESETS)('Nuxt with %s', (preset) => {
  it.each(['none', 'expo'])('[C-PL-02] is supported with mobile %s', (mobile) => {
    const plan = planScaffold(nuxt(preset, (m) => {
      m.mobile = mobile as Manifest['mobile'];
      if (mobile === 'expo') m.type = 'web-mobile';
    }));
    expect(plan.unsupported).toEqual([]);
    expect(plan.steps.filter((s) => s.app === 'web').map((s) => s.args[1])).toEqual([expect.stringMatching(/^create-nuxt@\d/)]);
    const at = plan.packs.indexOf('ts-nuxt');
    expect(plan.packs.slice(at, at + 3)).toEqual(['ts-nuxt', 'web-e2e', 'web-common-vue']);
    expect(plan.packs).not.toContain('web-common');
  });

  it('[C-PL-06] serves the web on port 3000 behind Caddy', async () => {
    const manifest = nuxt(preset);
    expect(planScaffold(manifest).values.WEB_CONTAINER_PORT).toBe('3000');
    const { read } = await scaffold(manifest);
    expect(read('Caddyfile')).toContain('reverse_proxy web:3000');
    expect(parseYaml(read('docker-compose.yml')).services.web.ports.join()).toContain(':3000');
    const { web } = parseYaml(read('docker-compose.prod.yml')).services;
    expect(web.healthcheck.test.join()).toContain('127.0.0.1:3000/');
  });

  it('keeps the Nuxt build output out of Prettier and the images, next to the backend entries', async () => {
    const { read } = await scaffold(nuxt(preset));
    for (const entry of ['.nuxt', '.output']) {
      expect(read('.prettierignore').split('\n')).toContain(entry);
      expect(read('.dockerignore').split('\n')).toContain(`**/${entry}`);
    }
    if (preset.startsWith('fastapi')) expect(read('.prettierignore').split('\n')).toContain('apps/api');
  });
});

describe('Nuxt generated project', () => {
  it('has the Nuxt app with the shared items screen and e2e files', async () => {
    const { read, has } = await scaffold(nuxt('nest-react-pg'));
    for (const path of ['nuxt.config.ts', 'app/app.vue', 'e2e/smoke.spec.ts', 'src/items/ItemsPanel.vue', 'src/items/items-panel.ssr.test.ts', 'vitest.config.mts']) {
      expect(has(`apps/web/${path}`), path).toBe(true);
    }
    const pkg = JSON.parse(read('apps/web/package.json'));
    expect(pkg.scripts).toMatchObject({ dev: 'nuxt dev', build: 'nuxt build', typecheck: 'nuxt typecheck', lint: 'eslint .', postinstall: 'nuxt prepare' });
    const { allowBuilds } = parseYaml(read('pnpm-workspace.yaml'));
    expect(allowBuilds).toMatchObject({ 'vue-demi': false, esbuild: false });
  });

  // The proxy rule is fixed at build time, so the image needs the address of the API container.
  it('builds the proxy rule against the API container and runs the Node server', async () => {
    const { read } = await scaffold(nuxt('nest-react-pg'));
    const dockerfile = read('apps/web/Dockerfile');
    expect(dockerfile).toContain('ARG API_URL=http://api:3001');
    expect(dockerfile).toContain('RUN API_URL=$API_URL pnpm --filter web build');
    expect(dockerfile).toContain('CMD ["node", ".output/server/index.mjs"]');
    expect(read('apps/web/nuxt.config.ts')).toContain("'/api/**': { proxy: `${apiUrl}/api/**` }");
    // Turbo must see the variable, or a cached build keeps the old address.
    expect(JSON.parse(read('apps/web/turbo.json')).tasks.build).toEqual({ env: ['API_URL'], outputs: ['.output/**'] });
  });

  it('[C-PL-05] without Sentry: no dependency, empty hook files', async () => {
    const manifest = nuxt('nest-react-pg', (m) => { m.infra.observability = 'none'; });
    expect(planScaffold(manifest).packs).not.toContain('sentry-nuxt');
    const { read } = await scaffold(manifest);
    expect(read('apps/web/package.json')).not.toContain('@sentry/');
    for (const file of ['src/observability.ts', 'src/server-observability.ts']) {
      expect(read(`apps/web/${file}`)).not.toMatch(/sentry/i);
    }
  });

  it('[C-PL-05] with Sentry: both SDKs, the DSN in the build and the pack', async () => {
    const manifest = nuxt('nest-react-pg', (m) => { m.infra.observability = 'sentry'; });
    expect(planScaffold(manifest).packs).toContain('sentry-nuxt');
    const { read } = await scaffold(manifest);
    expect(Object.keys(JSON.parse(read('apps/web/package.json')).dependencies)).toEqual(expect.arrayContaining(['@sentry/vue', '@sentry/node']));
    expect(read('apps/web/Dockerfile')).toContain('ARG NUXT_PUBLIC_SENTRY_DSN');
    expect(read('apps/web/src/observability.ts')).toContain('@sentry/vue');
    expect(read('apps/web/src/server-observability.ts')).toContain('@sentry/node');
    // A renamed setting would turn error reporting off without any failure.
    expect(read('apps/web/nuxt.config.ts')).toContain('sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN');
    expect(read('apps/web/app/plugins/observability.client.ts')).toContain('useRuntimeConfig().public.sentryDsn');
    expect(read('apps/web/server/plugins/observability.ts')).toContain('observeServer(nitroApp)');
    expect(read('apps/web/src/server-observability.ts')).toContain('process.env.SENTRY_DSN');
  });

  it('shares the Sentry privacy options with the Vue + Vite pack', () => {
    for (const file of ['sentry-options.ts', 'observability.test.ts']) {
      expect(readAsset(`stacks/sentry-nuxt/overlay/src/${file}`)).toBe(readAsset(`stacks/sentry-vue/overlay/src/${file}`));
    }
  });
});
