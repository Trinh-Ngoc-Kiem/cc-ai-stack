import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCommand, detectProject, formatDetection } from '../../src/commands/detect';
import { tempDir } from './helpers';

afterEach(() => vi.restoreAllMocks());

const project = async () => {
  const root = tempDir();
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { express: '1', ws: '1', graphql: '1' } }));
  writeFileSync(join(root, 'CLAUDE.md'), '');
  writeFileSync(join(root, '.env'), '');
  await execa('git', ['init', '-q'], { cwd: root });
  await execa('git', ['remote', 'add', 'origin', 'git@github.com:a/b.git'], { cwd: root });
  await execa('git', ['add', '-A', '-f'], { cwd: root });
  return root;
};

describe('detect command', () => {
  it('[D-24] reads git and formats every section', async () => {
    const result = await detectProject(await project(), 'en');
    expect(result.manifest.workflow.git).toBe('github');
    const text = formatDetection(result, 'en');
    expect(text).toContain('rest, graphql, realtime');
    for (const title of ['Apps:', 'Existing agent configuration:', 'Warnings:']) expect(text).toContain(title);
  });

  it('[D-25] prints a table or JSON', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const root = await project();
    expect(await detectCommand({ dir: root, lang: 'en' })).toBe(0);
    expect(await detectCommand({ dir: root, lang: 'en', json: true })).toBe(0);
    expect(log.mock.calls[0]![0]).toContain('Confidence');
    expect(JSON.parse(log.mock.calls[1]![0] as string).manifest.origin).toBe('adopt');
  });

  it('[D-26] rejects a missing directory', async () => {
    await expect(detectProject(join(tempDir(), 'nope'), 'en')).rejects.toThrow('not a directory');
  });
});
