import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashOf, writeFiles } from '../../src/fs/writer';
import { projectFiles } from '../../src/render/project';
import { runScaffold } from '../../src/scaffold/run';
import { tempDir } from './helpers';
import { fakeGenerate, matrix } from './render-matrix';

// Taken before the rendering was shared with "update", so the refactor cannot change a byte unnoticed.
describe('[C-RND-02] init and scaffold output', () => {
  it.each(matrix)('%s is unchanged', async (_, manifest) => {
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    const all = [...new Set([...projectFiles(manifest).map((f) => f.path), ...written])].sort();
    expect(all.map((path) => `${path} ${hashOf(readFileSync(join(root, path)))}`)).toMatchSnapshot();
  });
});
