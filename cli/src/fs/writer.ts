import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, isAbsolute, join, normalize, sep } from 'node:path';

export const MANAGED_PATH = '.claude-stack/managed.json';

/** Files created by this tool, with the hash of what was written (used to detect user edits later). */
export type Managed = { schemaVersion: 1; files: Record<string, string> };

export type OutputFile = { path: string; content: string | Buffer };

const statOrNull = (path: string): Stats | null => {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

// Rejects anything that could land outside the project, including via a symlinked component.
function resolveTarget(root: string, path: string): string {
  const clean = normalize(path);
  if (!path || isAbsolute(path) || clean === '.' || clean.split(sep)[0] === '..') {
    throw new Error(`Invalid project path: "${path}"`);
  }
  let current = root;
  for (const part of clean.split(sep)) {
    current = join(current, part);
    if (statOrNull(current)?.isSymbolicLink()) {
      throw new Error(`Refusing to write "${path}": ${current} is a symlink`);
    }
  }
  return current;
}

export function readManaged(root: string): Managed {
  const file = resolveTarget(root, MANAGED_PATH);
  if (!statOrNull(file)) return { schemaVersion: 1, files: {} };
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as Managed;
    if (data.schemaVersion !== 1 || typeof data.files !== 'object' || !data.files) throw new Error('unexpected format');
    return data;
  } catch (error) {
    throw new Error(`Cannot read ${MANAGED_PATH}: ${(error as Error).message}`, { cause: error });
  }
}

/** Writes files that do not exist yet; existing ones are only replaced when listed in `overwrite`. */
export function writeFiles(
  root: string,
  files: OutputFile[],
  options: { overwrite?: ReadonlySet<string> } = {},
): { written: string[]; skipped: string[] } {
  // Validate everything up front so a bad entry cannot leave a half-written project.
  const targets = files.map((file) => {
    if (normalize(file.path) === normalize(MANAGED_PATH)) throw new Error(`${MANAGED_PATH} is reserved`);
    return { ...file, target: resolveTarget(root, file.path) };
  });
  const managed = readManaged(root);
  const written: string[] = [];
  const skipped: string[] = [];

  for (const { path, content, target } of targets) {
    const exists = statOrNull(target) !== null;
    if (exists && !options.overwrite?.has(path)) {
      skipped.push(path);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, { flag: exists ? 'w' : 'wx' });
    managed.files[path] = createHash('sha256').update(content).digest('hex');
    written.push(path);
  }

  if (written.length) {
    const file = join(root, MANAGED_PATH);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(managed, null, 2)}\n`);
  }
  return { written, skipped };
}
