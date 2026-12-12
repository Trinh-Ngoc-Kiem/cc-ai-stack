import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scaffold } from '../../src/commands/scaffold';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold } from '../../src/scaffold/run';
import { tempDir } from './helpers';

vi.mock('../../src/scaffold/run', () => ({ runScaffold: vi.fn() }));
let uv = { ok: true, output: 'uv 0.13.13' };
vi.mock('../../src/commands/doctor', async (original) => ({
  ...(await original<typeof import('../../src/commands/doctor')>()),
  execRunner: vi.fn(async () => uv),
}));

let output: string[] = [];
const node = process.versions.node;
const setNode = (version: string) => Object.defineProperty(process.versions, 'node', { value: version, configurable: true });

beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  vi.mocked(runScaffold).mockResolvedValue({ written: ['a'], kept: [], later: [], commandsRecorded: true });
  setNode('24.15.0');
  uv = { ok: true, output: 'uv 0.13.13' };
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

  it('stops before the generators when a FastAPI project has no uv', async () => {
    const dir = project((m) => Object.assign(m, loadPreset('fastapi-next-pg', { name: 'demo', lang: 'en' })));
    uv = { ok: false, output: '' };
    await expect(scaffold({ dir, lang: 'en' })).rejects.toThrow('needs uv 0.13.13');
    expect(runScaffold).not.toHaveBeenCalled();
    uv = { ok: true, output: 'uv 0.13.13' };
    expect(await scaffold({ dir, lang: 'en' })).toBe(0);
  });

  // The Dockerfile and CI install from the lockfile with the pinned uv.
  it('refuses a uv older than the pinned one', async () => {
    const dir = project((m) => Object.assign(m, loadPreset('fastapi-next-pg', { name: 'demo', lang: 'en' })));
    uv = { ok: true, output: 'uv 0.9.30' };
    await expect(scaffold({ dir, lang: 'en' })).rejects.toThrow('0.13.13');
    expect(runScaffold).not.toHaveBeenCalled();
  });

  it('lists the uv step in --dry-run', async () => {
    const dir = project((m) => Object.assign(m, loadPreset('fastapi-next-pg', { name: 'demo', lang: 'en' })));
    expect(await scaffold({ dir, dryRun: true, lang: 'en' })).toBe(0);
    expect(output.join('\n')).toContain('uv lock --directory api');
  });

  // The mocked runner answers every command with the same output, so "uv" stands for javac here.
  it.each([
    ['without javac (a JRE only)', { ok: false, output: '' }],
    ['with JDK 21', { ok: true, output: 'javac 21.0.8' }],
  ])('[C-DOC-01] stops before writing anything when a Spring project is scaffolded %s', async (_, javac) => {
    const dir = project((m) => Object.assign(m, loadPreset('spring-next-pg', { name: 'demo', lang: 'en' })));
    uv = javac;
    await expect(scaffold({ dir, lang: 'en' })).rejects.toThrow('needs a JDK (not only a JRE) 25 or newer');
    expect(runScaffold).not.toHaveBeenCalled();
    for (const output of ['javac 25.0.5.1', 'javac 25']) {
      uv = { ok: true, output };
      expect(await scaffold({ dir, lang: 'en' })).toBe(0);
    }
  });

  it('does not ask for a JDK when the project is not a Spring one', async () => {
    uv = { ok: false, output: '' };
    expect(await scaffold({ dir: project(), lang: 'en' })).toBe(0);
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
