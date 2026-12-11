import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashOf, writeFiles } from '../../src/fs/writer';
import { projectFiles } from '../../src/render/project';
import { runScaffold } from '../../src/scaffold/run';
import { ownershipOf } from '../../src/update/ownership';
import { renderManaged } from '../../src/update/render';
import { tempDir, validManifest } from './helpers';
import { fakeGenerate, matrix } from './render-matrix';
import { parseManifest } from '../../src/manifest/schema';

describe('[C-RND-01] renderManaged matches what scaffold writes', () => {
  it.each(matrix)('%s', async (_, manifest) => {
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    const rendered = renderManaged(manifest, { code: true });
    const paths = rendered.map((f) => f.path);

    expect(new Set(paths).size).toBe(paths.length);
    // CLAUDE.md gets the project commands after rendering; it belongs to the user.
    for (const file of rendered.filter((f) => f.path !== 'CLAUDE.md')) {
      expect(`${file.path} ${hashOf(file.content)}`).toBe(`${file.path} ${hashOf(readFileSync(join(root, file.path)))}`);
    }
    // Nothing scaffold writes is forgotten, apart from what generators and package managers own.
    const missing = written.filter((path) => !paths.includes(path) && !/(^|\/)package\.json$/.test(path));
    expect(missing).toEqual([]);
  });

  it('never contains the manifest or a package.json, which the user owns', () => {
    const paths = renderManaged(matrix[0]![1], { code: true }).map((f) => f.path);
    expect(paths.filter((p) => p === '.claude-stack/project.yaml' || p.endsWith('package.json'))).toEqual([]);
  });

  it('without code holds only the files of init', () => {
    const manifest = matrix[0]![1];
    const expected = projectFiles(manifest).map((f) => f.path).filter((p) => p !== '.claude-stack/project.yaml');
    expect(renderManaged(manifest, { code: false }).map((f) => f.path).sort()).toEqual(expected.sort());
  });

  it('refuses code for a stack without a tested pack', () => {
    const raw = validManifest();
    raw.frontend.framework = 'angular';
    const parsed = parseManifest(raw);
    if (!parsed.ok) throw new Error('the fixture manifest must stay valid');
    const { manifest } = parsed;
    expect(() => renderManaged(manifest, { code: true })).toThrow(/No tested stack pack/);
  });
});

describe('ownership of rendered files', () => {
  it.each([
    '.github/workflows/ci.yml', '.github/pull_request_template.md', 'scripts/deploy.sh', 'docker-compose.yml',
    'docker-compose.prod.yml', 'Caddyfile', 'apps/api/Dockerfile', 'apps/web/nginx.conf', '.dockerignore', '.env.example', '.env.prod.example', 'apps/mobile/.env.example',
    'turbo.json', 'apps/web/turbo.json', 'apps/mobile/eas.json', 'docs/runbook-deploy.md', '.claude/settings.json',
  ])('%s is tracked', (path) => expect(ownershipOf(path)).toBe('tracked'));

  it.each([
    'CLAUDE.md', 'AGENTS.md', 'docs/prd.md', 'docs/runbook.md', '.claude/test-checklist.md', '.gitignore',
    '.editorconfig', 'apps/api/src/app.module.ts', 'apps/web/e2e/items.spec.ts', 'apps/api/eslint.config.mjs',
  ])('%s is seed', (path) => expect(ownershipOf(path)).toBe('seed'));

  // A new file of a pack has to be classified on purpose: this list is what "update" may rewrite.
  it('the tracked files of all stacks are the reviewed ones', () => {
    const tracked = new Set(matrix.flatMap(([, manifest]) =>
      renderManaged(manifest, { code: true }).filter((f) => f.ownership === 'tracked').map((f) => f.path)));
    expect([...tracked].sort()).toMatchSnapshot();
  });

  it('the seed files of all stacks are the reviewed ones', () => {
    const seed = new Set(matrix.flatMap(([, manifest]) =>
      renderManaged(manifest, { code: true }).filter((f) => f.ownership === 'seed').map((f) => f.path)));
    expect([...seed].sort()).toMatchSnapshot();
  });
});
