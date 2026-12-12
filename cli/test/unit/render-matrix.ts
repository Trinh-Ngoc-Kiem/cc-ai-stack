// Every stack combination "scaffold" supports, built from the presets.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import type { Generate } from '../../src/scaffold/run';

export const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const PRESETS = ['nest-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg', 'fastapi-next-pg', 'spring-next-pg', 'gin-next-pg'] as const;

const build = (preset: string, lang: 'en' | 'vi', mutate: (m: Manifest) => void): Manifest => {
  const manifest = loadPreset(preset, { name: 'demo', lang });
  mutate(manifest);
  return manifest;
};

export const matrix: [string, Manifest][] = [
  ...PRESETS.flatMap((preset) =>
    [false, true].flatMap((sentry) =>
      [false, true].map((mobile): [string, Manifest] => [
        `${preset}${sentry ? ' +sentry' : ''}${mobile ? ' +expo' : ''}`,
        build(preset, 'en', (m) => {
          if (sentry) m.infra.observability = 'sentry';
          if (mobile) m.mobile = 'expo';
        }),
      ]),
    ),
  ),
  ['nest-next-expo-pg', build('nest-next-expo-pg', 'en', () => {})],
  ['nest-next-pg vi', build('nest-next-pg', 'vi', () => {})],
  ['nest-next-pg without a deploy target', build('nest-next-pg', 'en', (m) => { m.infra.target = 'aws-lambda'; })],
  ['nest-next-pg without GitHub', build('nest-next-pg', 'en', (m) => { m.workflow.ci = 'none'; })],
  ['nest-next-pg with renovate and codex', build('nest-next-pg', 'en', (m) => {
    m.workflow.dependencyBot = 'renovate';
    m.ai.agents = ['claude-code', 'codex'];
  })],
];
