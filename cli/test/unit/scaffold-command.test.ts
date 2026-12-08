import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scaffold } from '../../src/commands/scaffold';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold } from '../../src/scaffold/run';
import { tempDir } from './helpers';

vi.mock('../../src/scaffold/run', () => ({ runScaffold: vi.fn() }));

let output: string[] = [];
const node = process.versions.node;
const setNode = (version: string) => Object.defineProperty(process.versions, 'node', { value: version, configurable: true });

beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  vi.mocked(runScaffold).mockResolvedValue({ written: ['a'], kept: [], later: [], commandsRecorded: true });
  setNode('24.15.0');
});
afterEach(() => setNode(node));

const project = (patch: (m: ReturnType<typeof loadPreset>) => void = () => {}) => {
  const dir = tempDir();
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
  patch(manifest);
  writeFiles(dir, projectFiles(manifest));
  return dir;
};

describe('scaffold command', () => {
  it('exits 1 on --dry-run for a stack without a tested pack', async () => {
    const dir = project((m) => (m.backend.framework = 'fastify'));
    expect(await scaffold({ dir, dryRun: true, lang: 'en' })).toBe(1);
    expect(output.join('\n')).toContain('backend.framework = fastify');
    expect(runScaffold).not.toHaveBeenCalled();
  });

  it('refuses a Node version the generators do not support', async () => {
    setNode('20.19.0');
    await expect(scaffold({ dir: project(), lang: 'en' })).rejects.toThrow('20.19.0');
    expect(runScaffold).not.toHaveBeenCalled();
  });

  it('reports kept files, a missing commands line and what is left for later', async () => {
    vi.mocked(runScaffold).mockResolvedValue({ written: ['a'], kept: ['.gitignore'], later: [], commandsRecorded: false });
    expect(await scaffold({ dir: project(), lang: 'en' })).toBe(0);
    const text = output.join('\n');
    expect(text).toContain('.gitignore');
    expect(text).toContain('no "Commands" placeholder');
    expect(text).toContain('auth: self-jwt');
  });
});
