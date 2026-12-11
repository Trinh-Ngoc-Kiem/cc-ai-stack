// The git operations shared by "init" and "adopt".
import { execa } from 'execa';

// fsmonitor is a command taken from the repository's own config; never run it.
export const git = (cwd: string, ...args: string[]) => {
  // Appended after any settings the user already passes this way.
  const count = Number(process.env.GIT_CONFIG_COUNT) || 0;
  return execa('git', args, {
    cwd,
    reject: false,
    env: {
      GIT_CONFIG_COUNT: String(count + 1),
      [`GIT_CONFIG_KEY_${count}`]: 'core.fsmonitor',
      [`GIT_CONFIG_VALUE_${count}`]: 'false',
    },
  });
};

const succeeds = async (cwd: string, ...args: string[]): Promise<boolean> => (await git(cwd, ...args)).exitCode === 0;

export const hasCommit = (root: string): Promise<boolean> => succeeds(root, 'rev-parse', '--verify', '-q', 'HEAD');

export async function isClean(root: string): Promise<boolean> {
  const status = await git(root, 'status', '--porcelain', '--untracked-files=all');
  return status.exitCode === 0 && String(status.stdout) === '';
}

export const branchExists = (root: string, name: string): Promise<boolean> =>
  succeeds(root, 'rev-parse', '--verify', '-q', `refs/heads/${name}`);

export const currentBranch = async (root: string): Promise<string> => String((await git(root, 'branch', '--show-current')).stdout);

export async function createBranch(root: string, name: string): Promise<void> {
  const result = await git(root, 'switch', '-c', name);
  if (result.exitCode !== 0) throw new Error(`Cannot create branch ${name}: ${String(result.stderr)}`);
}

export const isIgnored = (root: string, path: string): Promise<boolean> => succeeds(root, 'check-ignore', '-q', '--', path);

/** Returns why the commit failed, or undefined on success. */
export async function commitFiles(root: string, files: string[], message: string): Promise<string | undefined> {
  for (const args of [['add', '--', ...files], ['commit', '-m', message]]) {
    const result = await git(root, ...args);
    if (result.exitCode !== 0) return String(result.stderr || result.stdout).split('\n').at(-1) ?? '';
  }
  return undefined;
}
