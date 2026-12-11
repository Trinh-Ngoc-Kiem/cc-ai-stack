// What "update" and "add" have in common: the checks before changing a project and how a plan is shown.
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { createTwoFilesPatch } from 'diff';
import { cliVersion } from '../assets-dir';
import type { Lang } from '../catalog/catalog';
import { readManaged, type Managed } from '../fs/writer';
import { branchExists, currentBranch, hasCommit, isClean } from '../git/git';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import type { Manifest } from '../manifest/schema';
import { CONFLICT } from '../update/merge';
import { PENDING_DIR, readBytes, type Item, type Status } from '../update/plan';
import { compareVersions } from '../update/version';
import { printable } from './detect';

export type ChangeOptions = { dir?: string; lang?: string; yes?: boolean; dryRun?: boolean; noBranch?: boolean };

export type Translate = ReturnType<typeof translate>;

export type Session = {
  root: string;
  manifest?: Manifest;
  lang: Lang;
  t: Translate;
  managed: Managed;
  /** The version of this CLI, and the one that last wrote files of the project. */
  version: string;
  previous?: string;
  /** An adopted project has a block in its CLAUDE.md instead of a CLAUDE.md of this tool. */
  adopted: boolean;
  /** "scaffold" is the only way this tool creates files under apps/. */
  code: boolean;
};

const MARKS: Record<Status, string> = {
  create: '+', replace: '~', merge: '~', conflict: '!', delete: '-', pending: '?',
  'user-deleted': '=', 'retired-kept': '=', symlink: '=', record: '',
};

export const hasRecords = ({ files, blocks, json }: Managed): boolean =>
  [files, blocks, json].some((record) => Object.keys(record ?? {}).length > 0);

export function openProject(options: ChangeOptions): Session {
  const root = resolve(options.dir ?? '.');
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a directory`);
  const file = join(root, MANIFEST_PATH);
  const manifest = existsSync(file) ? loadManifest(file) : undefined;
  const lang: Lang = detectLang(options.lang, process.env) ?? manifest?.ai.lang ?? 'en';
  const managed = readManaged(root);
  return {
    root,
    manifest,
    lang,
    t: translate(lang),
    managed,
    version: cliVersion(),
    previous: managed.generator?.version,
    adopted: Boolean(managed.blocks?.['CLAUDE.md']) || manifest?.origin === 'adopt',
    code: Object.keys(managed.files).some((path) => path.startsWith('apps/')),
  };
}

function unresolved(root: string, managed: Managed): string[] {
  return Object.keys(managed.files).filter((path) => {
    try {
      return CONFLICT.test(readBytes(root, path)?.toString('utf8') ?? '');
    } catch (error) {
      if ((error as Error).message.includes('is a symlink')) return false;
      throw error;
    }
  });
}

export const isInteractive = (options: ChangeOptions): boolean => !options.yes && !options.dryRun;

/** Throws unless the project can be changed and every change can be reviewed with git. */
export async function assertWritable({ root, managed, version, previous, t }: Session, options: ChangeOptions): Promise<void> {
  if (previous && compareVersions(previous, version) > 0) throw new Error(t('update.newer', { previous, version }));
  if (isInteractive(options) && !(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(t('update.noTty'));
  if (!(await hasCommit(root))) throw new Error(t('update.notGit', { dir: root }));
  // Before the clean check: right after a run with conflicts this is the more useful message.
  const conflicted = unresolved(root, managed);
  if (conflicted.length) throw new Error(t('update.unresolved', { files: conflicted.join(', ') }));
  if (!(await isClean(root))) throw new Error(t('update.dirty'));
}

/** The branch to create, or undefined to write on the current one. */
export async function targetBranch({ root, t }: Session, options: ChangeOptions, target: string): Promise<string | undefined> {
  // A second run on the branch of the first one, for example after resolving conflicts, stays there.
  if (options.noBranch || (await currentBranch(root)) === target) return undefined;
  if (await branchExists(root, target)) throw new Error(t('adopt.branchExists', { branch: target }));
  return target;
}

const diffOf = ({ path, before, after }: Item): string =>
  createTwoFilesPatch(path, path, String(before ?? ''), String(after ?? ''), undefined, undefined, { context: 2 });

export function describeItems(items: Item[], t: Translate, extra: string[] = []): string {
  const shown = items.filter((item) => item.status !== 'record');
  const list = shown.map((item) => `  ${MARKS[item.status]} ${item.path}  (${t(`update.status.${item.status}`)})`);
  // New files are only listed.
  const diffs = shown.filter((item) => item.before && item.after).map(diffOf);
  const lines = diffs.join('\n').split('\n').filter((line) => !/^(=+$|Index: )/.test(line));
  return [...list, ...extra, '', ...lines].map(printable).join('\n');
}

export const pathsOf = (items: Item[], status: Status): string[] =>
  items.filter((item) => item.status === status).map((item) => item.path);

/** What the user still has to do by hand after the plan was written. */
export function reportLeftovers(items: Item[], t: Translate): { conflicts: boolean } {
  const pending = pathsOf(items, 'pending');
  if (pending.length) console.log(printable(t('update.pending', { files: pending.map((p) => `${PENDING_DIR}/${p}`).join(', ') })));
  const conflicts = pathsOf(items, 'conflict');
  if (conflicts.length) console.log(printable(t('update.conflicts', { files: conflicts.join(', ') })));
  return { conflicts: conflicts.length > 0 };
}

export async function confirmed(options: ChangeOptions, t: Translate): Promise<boolean> {
  if (!isInteractive(options)) return true;
  const answer = await clack.confirm({ message: t('adopt.confirm'), active: t('yes'), inactive: t('no') });
  if (!clack.isCancel(answer) && answer) return true;
  console.log(t('cancelled'));
  return false;
}
