import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, isAbsolute, join, normalize, sep } from 'node:path';
import { cliVersion } from '../assets-dir';
import type { JsonEntry } from '../merge/json';
import type { BlockStyle } from '../merge/markdown-block';

export const MANAGED_PATH = '.claude-stack/managed.json';

export type ManagedBlock = { hash: string; createdFile: boolean; style: BlockStyle };
export type ManagedJson = { createdFile: boolean; keys: JsonEntry[]; parents: string[]; blanks?: Record<string, string> };

/** What this tool added, with enough detail to detect user edits later and to undo it. */
export type Managed = {
  schemaVersion: 1;
  /** Whole files created by the tool: path -> hash of what was written. */
  files: Record<string, string>;
  /** Marked blocks inside other files. */
  blocks?: Record<string, ManagedBlock>;
  /** Entries added to JSON files. */
  json?: Record<string, ManagedJson>;
  /** The CLI version that last wrote files. Absent in projects set up before 0.10.0. */
  generator?: { version: string };
};

export type OutputFile = { path: string; content: string | Buffer };

export const hashOf = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex');

export const statOrNull = (path: string): Stats | null => {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

// Rejects anything that could land outside the project, including via a symlinked component.
export function resolveTarget(root: string, path: string): string {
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// The file comes from the repository, so its shape is checked before anything acts on it.
function isManaged(data: unknown): data is Managed {
  if (!isRecord(data) || data.schemaVersion !== 1 || !isRecord(data.files)) return false;
  const every = (record: unknown, valid: (entry: Record<string, unknown>) => boolean) =>
    record === undefined || (isRecord(record) && Object.values(record).every((e) => isRecord(e) && valid(e)));
  const { generator } = data;
  return (
    (generator === undefined || (isRecord(generator) && typeof generator.version === 'string')) &&
    every(data.blocks, (b) => typeof b.hash === 'string' && (b.style === 'html' || b.style === 'hash')) &&
    every(data.json, (j) =>
      Array.isArray(j.parents) && Array.isArray(j.keys) &&
      j.keys.every((k) => isRecord(k) && Array.isArray(k.path) && k.path.length === 2),
    )
  );
}

export function readManaged(root: string): Managed {
  const file = resolveTarget(root, MANAGED_PATH);
  if (!statOrNull(file)) return { schemaVersion: 1, files: {} };
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!isManaged(data)) throw new Error('unexpected format');
    return data;
  } catch (error) {
    throw new Error(`Cannot read ${MANAGED_PATH}: ${(error as Error).message}`, { cause: error });
  }
}

/** Marks the record as written by this version. Removing entries does not count. */
export const stamped = (managed: Managed): Managed => ({ ...managed, generator: { version: cliVersion() } });

export function saveManaged(root: string, managed: Managed): void {
  const file = resolveTarget(root, MANAGED_PATH);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(managed, null, 2)}\n`);
}

/** Reads a text file this tool may rewrite; undefined when absent. */
export function readText(root: string, path: string): string | undefined {
  const file = resolveTarget(root, path);
  if (!statOrNull(file)) return undefined;
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  // Rewriting a file in another encoding would damage it.
  if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`${path} is not valid UTF-8; it was left untouched`);
  return text;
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
    managed.files[path] = hashOf(content);
    written.push(path);
  }

  if (written.length) saveManaged(root, stamped(managed));
  return { written, skipped };
}
