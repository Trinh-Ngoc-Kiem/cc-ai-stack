import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../src/manifest/schema';
import { tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const repos = fileURLToPath(new URL('../fixtures/repos', import.meta.url));
const names = readdirSync(repos).sort();

const git = (cwd: string, ...args: string[]) => execa('git', args, { cwd });

// A committed copy of a fixture, named like the fixture so the manifest name is stable.
async function checkout(name: string): Promise<string> {
  const dir = join(tempDir(), name);
  mkdirSync(dir);
  cpSync(join(repos, name), dir, { recursive: true });
  // Ignored by this repository, so it cannot live in the fixture itself.
  if (name === 'js-express-no-tests') writeFileSync(join(dir, '.env'), 'API_KEY=fixture-value\n');
  await git(dir, 'init', '-q', '-b', 'main');
  await git(dir, 'add', '-A', '-f');
  await git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'init');
  return dir;
}

const cli = (args: string[], cwd: string) => execa(process.execPath, [bin, ...args], { cwd, reject: false });

describe('cc-ai-stack detect', () => {
  it('[D-20] fixtures carry no git directory', () => {
    expect(names.length).toBe(7);
    for (const name of names) expect(existsSync(join(repos, name, '.git'))).toBe(false);
  });

  it.each(names)('[D-21] %s matches its golden output and writes nothing', async (name) => {
    const dir = await checkout(name);
    const result = await cli(['detect', dir, '--json', '--lang', 'en'], tempDir());
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(parseManifest(output.manifest)).toMatchObject({ ok: true });
    // A missing golden must fail instead of being created from whatever the code prints.
    expect(existsSync(fileURLToPath(new URL(`../fixtures/golden/${name}.json`, import.meta.url)))).toBe(true);
    await expect(`${JSON.stringify(output, null, 2)}\n`).toMatchFileSnapshot(`../fixtures/golden/${name}.json`);
    expect((await git(dir, 'status', '--porcelain', '--ignored')).stdout).toBe('');
  });

  it('[D-22] prints a readable report in Vietnamese without secret contents', async () => {
    const dir = await checkout('js-express-no-tests');
    const result = await cli(['detect', '--dir', dir, '--lang', 'vi'], tempDir());
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('backend.framework');
    expect(result.stdout).toContain('Cảnh báo');
    expect(result.stdout).toContain('.env');
    expect(result.stdout).not.toContain('fixture-value');
  });

  it('[D-23] works outside a git repository and fails clearly on a missing directory', async () => {
    const plain = tempDir();
    expect((await cli(['detect', plain], plain)).exitCode).toBe(0);
    const missing = await cli(['detect', join(plain, 'nope')], plain);
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr).toContain('nope');
    expect(missing.stderr).not.toContain('    at ');
  });
});
