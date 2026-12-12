// Freezes what "scaffold" produces for the web-only stacks, so moving data between packs cannot change a byte unnoticed.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { BACKENDS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const variants: [string, string, (m: Manifest) => void][] = [
  ['nest-next-pg', 'nest-next-pg', () => {}],
  ['nest-react-pg', 'nest-react-pg', () => {}],
  ['fastapi-next-pg', 'fastapi-next-pg', () => {}],
  ['nest-next-pg without a deploy target', 'nest-next-pg', (m) => { m.infra.target = 'aws-lambda'; }],
];

describe('[C-PL-01] NestJS output is unchanged', () => {
  it.each(variants)('%s: same packs, steps and files', async (_, name, mutate) => {
    const manifest = loadPreset(name, { name: 'demo', lang: 'en' });
    mutate(manifest);
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    const files = written.sort().map((path) => `${path} ${createHash('sha256').update(readFileSync(join(root, path))).digest('hex')}`);
    const { packs, steps } = planScaffold(manifest);
    expect({ packs, steps, files }).toMatchSnapshot();
  });
});

describe('[C-PL-06] a backend that does not provide a placeholder value', () => {
  it.each(['MIGRATE_COMMAND', 'API_COMMAND', 'CI_BACKEND_SETUP', 'PRETTIER_IGNORES', 'DOCKER_IGNORES'])('fails on %s and writes nothing', async (key) => {
    const values = BACKENDS.nestjs!.values as Record<string, string>;
    const saved = values[key]!;
    delete values[key];
    try {
      const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
      const root = tempDir();
      writeFiles(root, projectFiles(manifest));
      const before = readdirSync(root).sort();
      await expect(runScaffold(root, manifest, fakeGenerate)).rejects.toThrow(`Unknown placeholder __${key}__`);
      expect(readdirSync(root).sort()).toEqual(before);
    } finally {
      values[key] = saved;
    }
  });
});
