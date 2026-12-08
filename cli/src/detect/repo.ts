// A read-only view of a repository, so detection itself never touches the disk.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';

export type GitInfo = { remotes: string[]; tracked: string[] };

export type RepoView = {
  /** Relative POSIX paths, sorted. */
  files: string[];
  read: (path: string) => string | undefined;
  git?: GitInfo;
  truncated?: boolean;
};

const MAX_FILES = 1000;
const MAX_DEPTH = 4;
const MAX_BYTES = 256 * 1024;
const SKIPPED = new Set([
  '.git', 'node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', '.venv', 'venv',
  '__pycache__', '.next', '.nuxt', '.turbo', '.idea', '.vscode', 'bin', 'obj', '.godot',
  // Sample projects used by tests are not part of the application.
  'fixtures', '__fixtures__',
]);

const withoutBom = (text: string | undefined): string | undefined => text?.replace(/^\uFEFF/, '');

// Environment files hold secrets: their presence matters, their contents never do.
const isSecret = (path: string): boolean => /(^|\/)\.env(\.|$)/.test(path);

export function memoryRepo(contents: Record<string, string>, git?: Partial<GitInfo>): RepoView {
  return {
    files: Object.keys(contents).sort(),
    read: (path) => (isSecret(path) ? undefined : withoutBom(contents[path])),
    git: git && { remotes: [], tracked: [], ...git },
  };
}

export function diskRepo(root: string, git?: GitInfo): RepoView {
  const files: string[] = [];
  let truncated = false;
  // Breadth first, so the cap drops deep files before top-level markers. Symlinks are never followed.
  const queue: string[][] = [[]];
  for (let dir = queue.shift(); dir; dir = queue.shift()) {
    let entries;
    try {
      entries = readdirSync(join(root, ...dir), { withFileTypes: true });
    } catch (error) {
      if (!dir.length) throw error;
      continue;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const parts = [...dir, entry.name];
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name) && parts.length < MAX_DEPTH) queue.push(parts);
      } else if (entry.isFile()) {
        if (files.length < MAX_FILES) files.push(parts.join('/'));
        else truncated = true;
      }
    }
  }
  const listed = new Set(files);
  return {
    files: files.sort(),
    git,
    truncated,
    read: (path) => {
      if (!listed.has(path) || isSecret(path)) return undefined;
      const file = join(root, path);
      try {
        return lstatSync(file).size > MAX_BYTES ? undefined : withoutBom(readFileSync(file, 'utf8'));
      } catch {
        return undefined;
      }
    },
  };
}

export async function readGit(root: string): Promise<GitInfo | undefined> {
  // fsmonitor is a command taken from the repository's own config; never run it.
  const git = (...args: string[]) => execa('git', ['-c', 'core.fsmonitor=false', ...args], { cwd: root, reject: false });
  const tracked = await git('ls-files', '-z');
  if (tracked.exitCode !== 0) return undefined;
  const remotes = await git('remote', '-v');
  return {
    tracked: String(tracked.stdout).split('\0').filter(Boolean),
    remotes: [...new Set(String(remotes.stdout).split('\n').map((line) => line.split(/\s+/)[1] ?? '').filter(Boolean))],
  };
}
