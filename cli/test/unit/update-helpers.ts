import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hashOf, writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold } from '../../src/scaffold/run';
import { tempDir } from './helpers';
import { fakeGenerate } from './render-matrix';

export const gitEnv = {
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
export const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, env: { PATH: process.env.PATH!, ...gitEnv }, encoding: 'utf8', stdio: 'pipe' });

export const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');
export const has = (root: string, path: string): boolean => existsSync(join(root, path));
export const write = (root: string, path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
export const managedOf = (root: string) => JSON.parse(read(root, '.claude-stack/managed.json'));
export const commit = (root: string): void => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'x');
};

/** Rewrites a managed file as an older version of the tool would have written it. */
export function asOlder(root: string, path: string, change: (current: string) => string): void {
  const content = change(read(root, path));
  write(root, path, content);
  const managed = managedOf(root);
  managed.files[path] = hashOf(content);
  managed.generator = { version: '0.9.0' };
  write(root, '.claude-stack/managed.json', `${JSON.stringify(managed, null, 2)}\n`);
}

export async function project({ code = true, manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' }) as Manifest } = {}): Promise<string> {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  if (code) await runScaffold(root, manifest, fakeGenerate);
  git(root, 'init', '-q', '-b', 'main');
  commit(root);
  return root;
}
