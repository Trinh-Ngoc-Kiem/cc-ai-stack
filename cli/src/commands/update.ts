import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { createTwoFilesPatch } from 'diff';
import { cliVersion, readChangelog } from '../assets-dir';
import type { Lang } from '../catalog/catalog';
import { MANAGED_PATH, readManaged, type Managed } from '../fs/writer';
import { branchExists, createBranch, currentBranch, hasCommit, isClean } from '../git/git';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import { updateNextStep } from '../render/summary';
import { planBlocks, planSettings, SETTINGS, type Note } from '../update/adopted';
import { applyUpdate, changesProject } from '../update/apply';
import { operationsBetween } from '../update/changelog';
import { CONFLICT } from '../update/merge';
import { ownershipOf, retiredPaths } from '../update/ownership';
import { PENDING_DIR, planUpdate, readBytes, type Item, type Status, type UpdatePlan } from '../update/plan';
import { renderManaged } from '../update/render';
import { compareVersions } from '../update/version';
import { detectProject, printable } from './detect';

export type UpdateOptions = { dir?: string; lang?: string; yes?: boolean; dryRun?: boolean; noBranch?: boolean };

// Projects set up before the version was recorded may be of any earlier release.
const UNRECORDED = '0.0.0';
const MARKS: Record<Status, string> = {
  create: '+', replace: '~', merge: '~', conflict: '!', delete: '-', pending: '?',
  'user-deleted': '=', 'retired-kept': '=', symlink: '=', record: '',
};

function unresolved(root: string, managed: Managed): string[] {
  return Object.keys(managed.files).filter((path) => {
    try {
      return ownershipOf(path) === 'tracked' && CONFLICT.test(readBytes(root, path)?.toString('utf8') ?? '');
    } catch (error) {
      if ((error as Error).message.includes('is a symlink')) return false;
      throw error;
    }
  });
}

const diffOf = ({ path, before, after }: Item): string =>
  createTwoFilesPatch(path, path, String(before ?? ''), String(after ?? ''), undefined, undefined, { context: 2 });

function describe(items: Item[], t: ReturnType<typeof translate>): string {
  const shown = items.filter((item) => item.status !== 'record');
  const list = shown.map((item) => `  ${MARKS[item.status]} ${item.path}  (${t(`update.status.${item.status}`)})`);
  // New files are only listed.
  const diffs = shown.filter((item) => item.before && item.after).map(diffOf);
  const lines = diffs.join('\n').split('\n').filter((line) => !/^(=+$|Index: )/.test(line));
  return [...list, '', ...lines].map(printable).join('\n');
}

export async function update(options: UpdateOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a directory`);
  const file = join(root, MANIFEST_PATH);
  const manifest = existsSync(file) ? loadManifest(file) : undefined;
  const lang: Lang = detectLang(options.lang, process.env) ?? manifest?.ai.lang ?? 'en';
  const t = translate(lang);
  const managed = readManaged(root);
  const records = [managed.files, managed.blocks, managed.json].flatMap((record) => Object.keys(record ?? {}));
  if (!records.length) {
    console.log(t('update.nothingManaged', { path: MANAGED_PATH }));
    return 0;
  }
  // An adopted project has a block in its CLAUDE.md instead of a CLAUDE.md of this tool.
  const adopted = Boolean(managed.blocks?.['CLAUDE.md']);
  if (!manifest && !adopted) throw new Error(t('update.noManifest', { dir: root }));

  const version = cliVersion();
  const previous = managed.generator?.version;
  if (previous && compareVersions(previous, version) > 0) throw new Error(t('update.newer', { previous, version }));
  const interactive = !options.yes && !options.dryRun;
  if (interactive && !(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(t('update.noTty'));
  if (!(await hasCommit(root))) throw new Error(t('update.notGit', { dir: root }));
  // Before the clean check: right after a run with conflicts this is the more useful message.
  const conflicted = unresolved(root, managed);
  if (conflicted.length) throw new Error(t('update.unresolved', { files: conflicted.join(', ') }));
  if (!(await isClean(root))) throw new Error(t('adopt.dirty'));

  // "scaffold" is the only way this tool creates files under apps/.
  const code = Object.keys(managed.files).some((path) => path.startsWith('apps/'));
  const rendered = manifest
    ? renderManaged(manifest, { code }).filter((f) => f.ownership === 'tracked' && !(f.path === SETTINGS && managed.json?.[SETTINGS]))
    : [];
  const files = await planUpdate(root, {
    managed,
    // An adopted project only has its own files refreshed.
    rendered: adopted ? rendered.filter((f) => managed.files[f.path] !== undefined) : rendered,
    retired: retiredPaths(),
  });
  const detection = adopted && manifest ? await detectProject(root, lang) : undefined;
  const blocks = planBlocks(root, files.managed, manifest, detection?.existingAgents ?? []);
  const settings = planSettings(root, files.managed);
  const plan: UpdatePlan = { items: [...files.items, ...blocks.items, ...settings.items], managed: files.managed };
  const notes: Note[] = [...blocks.notes, ...settings.notes];

  const of = (status: Status) => plan.items.filter((item) => item.status === status).map((item) => item.path);
  const report = () => {
    for (const note of notes) console.log(printable(`! ${t(note.key, note.values)}`));
  };
  const writes = changesProject(plan);
  // Nothing to write and nothing to hand over: say what was skipped, without asking anything.
  if (!writes && !of('pending').length) {
    if (plan.items.length) console.log(describe(plan.items, t));
    report();
    console.log(t('update.upToDate', { version }));
    return 0;
  }

  const target = `chore/cc-ai-stack-update-${version}`;
  // A second run on the branch of the first one, for example after resolving conflicts, stays there.
  const branch = options.noBranch || !writes || (await currentBranch(root)) === target ? undefined : target;
  if (branch && (await branchExists(root, branch))) throw new Error(t('adopt.branchExists', { branch }));
  console.log(`${t('adopt.changes', { dir: root })}:\n${describe(plan.items, t)}`);
  report();
  if (options.dryRun) {
    console.log(t('adopt.dryRun'));
    return 0;
  }
  const buttons = { active: t('yes'), inactive: t('no') };
  if (interactive) {
    const answer = await clack.confirm({ message: t('adopt.confirm'), ...buttons });
    if (clack.isCancel(answer) || !answer) {
      console.log(t('cancelled'));
      return 1;
    }
  }

  if (branch) await createBranch(root, branch);
  applyUpdate(root, plan);

  const pending = of('pending');
  if (pending.length) console.log(printable(t('update.pending', { files: pending.map((p) => `${PENDING_DIR}/${p}`).join(', ') })));
  const conflicts = of('conflict');
  if (conflicts.length) console.log(printable(t('update.conflicts', { files: conflicts.join(', ') })));
  const operations = operationsBetween(readChangelog(), previous ?? UNRECORDED, version);
  if (operations.length) console.log(`\n${t('update.operations')}:\n${operations.join('\n')}`);
  console.log(t('update.plugin'));
  if (writes) console.log(`\n${updateNextStep(lang, { dir: options.dir, branch, conflicts: conflicts.length > 0 })}`);
  return conflicts.length ? 2 : 0;
}
