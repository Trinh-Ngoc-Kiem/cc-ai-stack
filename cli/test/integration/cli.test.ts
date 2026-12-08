import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { describe, expect, it } from 'vitest';
import { fixtureText, tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));

// PATH containing only stub tools, so results do not depend on the host.
const stubPath = (...tools: string[]): string => {
  const dir = tempDir();
  for (const tool of tools) {
    writeFileSync(join(dir, tool), '#!/bin/sh\necho "1.2.3"\n');
    chmodSync(join(dir, tool), 0o755);
  }
  return [dir].join(delimiter);
};
const allTools = ['git', 'claude', 'pnpm', 'gh', 'docker'];

const cli = (args: string[], options: { cwd?: string; path?: string } = {}) =>
  execa(process.execPath, [bin, ...args], {
    cwd: options.cwd ?? tempDir(),
    env: { PATH: options.path ?? stubPath(...allTools) },
    extendEnv: false,
    reject: false,
  });

const projectWith = (yaml: string): string => {
  const dir = tempDir();
  mkdirSync(join(dir, '.claude-stack'));
  writeFileSync(join(dir, '.claude-stack/project.yaml'), yaml);
  return dir;
};

describe('cc-ai-stack binary', () => {
  it('prints help without arguments and the version on --version', async () => {
    expect(await cli([])).toMatchObject({ exitCode: 0, stdout: expect.stringContaining('doctor') });
    expect((await cli(['--version'])).stdout).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it.each([[['bogus']], [['doctor', '--bogus']]])('fails clearly on %j', async (args) => {
    const result = await cli(args);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('bogus');
    expect(result.stderr).not.toContain('    at ');
  });

  it('says scaffold is not available yet', async () => {
    const result = await cli(['scaffold']);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not available yet');
  });

  it('doctor passes with all tools', async () => {
    expect((await cli(['doctor'])).exitCode).toBe(0);
  });

  it('doctor fails when a required tool is missing', async () => {
    const result = await cli(['doctor'], { path: stubPath('git') });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('✖ claude');
  });

  it('doctor reads the manifest from --dir', async () => {
    const path = stubPath('git', 'claude', 'pnpm', 'gh');
    expect((await cli(['doctor'], { path })).exitCode).toBe(0);
    expect((await cli(['doctor', '--dir', projectWith(fixtureText)], { path })).exitCode).toBe(1);
  });

  it('doctor reports an invalid manifest by field', async () => {
    const result = await cli(['doctor'], { cwd: projectWith(fixtureText.replace('lang: vi', 'lang: fr')) });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('ai.lang');
  });
});
