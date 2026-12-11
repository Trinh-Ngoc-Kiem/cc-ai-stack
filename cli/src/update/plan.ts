// Decides, file by file, what "update" would do. Only reads; apply.ts writes.
import { readFileSync } from 'node:fs';
import { cliVersion } from '../assets-dir';
import { hashOf, resolveTarget, statOrNull, type Managed, type OutputFile } from '../fs/writer';
import { findBase } from './base';
import { mergeText } from './merge';
import { ownershipOf } from './ownership';

/** Where the version rendered by the tool is kept for files that also hold edits of the user. */
export const BASE_DIR = '.claude-stack/base';
/** New versions that could not be applied, for the user to merge by hand. Ignored by git. */
export const PENDING_DIR = '.claude-stack/pending';

export type Status =
  | 'create' | 'replace' | 'merge' | 'conflict' | 'delete'
  // Not written; reported to the user.
  | 'pending' | 'user-deleted' | 'retired-kept' | 'symlink'
  // Only managed.json or the stored base changes.
  | 'record';

export type Item = {
  path: string;
  status: Status;
  before?: Buffer;
  /** The new content of the file, or for "pending" the version of this tool. */
  after?: Buffer;
  /** What to keep as the base: a content to store, null to drop a stored one, undefined to leave it. */
  base?: Buffer | null;
};

export type UpdatePlan = { items: Item[]; managed: Managed };

export const readBytes = (root: string, path: string): Buffer | undefined => {
  const file = resolveTarget(root, path);
  return statOrNull(file) ? readFileSync(file) : undefined;
};

const toLf = (content: Buffer): Buffer => Buffer.from(content.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
const toCrlf = (content: Buffer): Buffer => Buffer.from(content.toString('latin1').replaceAll('\n', '\r\n'), 'latin1');

async function baseOf(root: string, path: string, hash: string): Promise<Buffer | undefined> {
  const stored = readBytes(root, `${BASE_DIR}/${path}`);
  if (stored && hashOf(stored) === hash) return stored;
  // A checkout with CRLF line endings changes the stored copy; the git history has the exact bytes.
  if (stored && hashOf(toLf(stored)) === hash) return toLf(stored);
  return (await findBase(root, path, hash)) ?? (await findBase(root, `${BASE_DIR}/${path}`, hash));
}

async function decide(
  root: string,
  path: string,
  next: Buffer,
  recorded: string | undefined,
  previous: Buffer | undefined,
): Promise<Item | undefined> {
  const raw = readBytes(root, path);
  if (raw === undefined) {
    if (recorded !== undefined) return { path, status: 'user-deleted' };
    return { path, status: 'create', after: next };
  }
  // Line endings set by the checkout are not an edit, and are kept.
  // A file that mixes both is left as the user wrote it.
  const crlf = raw.includes('\r\n') && !next.includes('\r\n') && toCrlf(toLf(raw)).equals(raw);
  const current = crlf ? toLf(raw) : raw;
  const out = (content: Buffer) => (crlf ? toCrlf(content) : content);
  const stored = readBytes(root, `${BASE_DIR}/${path}`) !== undefined;
  const settled = { base: stored ? null : undefined };

  if (current.equals(next)) {
    if (recorded === undefined) return undefined;
    return recorded !== hashOf(next) || stored ? { path, status: 'record', ...settled } : undefined;
  }
  const pending: Item = { path, status: 'pending', before: raw, after: next };
  const replace: Item = { path, status: 'replace', before: raw, after: out(next), ...settled };
  if (previous && current.equals(previous)) return replace;
  if (recorded === undefined) return pending;
  if (hashOf(current) === recorded || hashOf(raw) === recorded) {
    return recorded === hashOf(next) ? undefined : replace;
  }
  // The tool has nothing new; the difference is the user's.
  if (recorded === hashOf(next)) return undefined;

  // "add" merges what the module changes. A seed file only gets that, so the previous render is its base.
  // A tracked file must be merged from what was written, or "update" would later skip what it still lacks.
  const rendered = previous && (ownershipOf(path) === 'seed' || hashOf(previous) === recorded);
  const base = rendered ? previous : await baseOf(root, path, recorded);
  const merged = base && (await mergeText(current, base, next, cliVersion()));
  if (!merged) return pending;
  const keep = merged.content.equals(next) ? settled.base : next;
  if (merged.content.equals(current)) return { path, status: 'record', base: keep };
  return { path, status: merged.conflict ? 'conflict' : 'merge', before: raw, after: out(merged.content), base: keep };
}

export async function planUpdate(
  root: string,
  input: {
    managed: Managed;
    /** The files this version wants. */
    rendered: OutputFile[];
    retired: string[];
    /** For "add": what this version renders for the manifest without the new module. */
    previous?: Map<string, Buffer>;
  },
): Promise<UpdatePlan> {
  const managed = structuredClone(input.managed);
  const items: Item[] = [];
  const linked = (path: string): boolean => {
    try {
      resolveTarget(root, path);
      return false;
    } catch (error) {
      if (!(error as Error).message.includes('is a symlink')) throw error;
      return true;
    }
  };

  for (const { path, content } of input.rendered) {
    const next = Buffer.from(content);
    const recorded = managed.files[path];
    // A symlinked target would write somewhere else; leave it to the user.
    if (linked(path)) {
      items.push({ path, status: 'symlink' });
      continue;
    }
    const item = await decide(root, path, next, recorded, input.previous?.get(path));
    if (!item) continue;
    items.push(item);
    // A pending or deleted file keeps its old record, which is still what the user's copy came from.
    if (!['pending', 'user-deleted'].includes(item.status)) managed.files[path] = hashOf(next);
  }

  const wanted = new Set(input.rendered.map((file) => file.path));
  for (const path of input.retired) {
    const recorded = managed.files[path];
    if (recorded === undefined || wanted.has(path) || linked(path)) continue;
    const current = readBytes(root, path);
    if (current && hashOf(current) !== recorded && hashOf(toLf(current)) !== recorded) {
      items.push({ path, status: 'retired-kept' });
      continue;
    }
    items.push({ path, status: current ? 'delete' : 'record', before: current, base: null });
    delete managed.files[path];
  }
  return { items, managed };
}
