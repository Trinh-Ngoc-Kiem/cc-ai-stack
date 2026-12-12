import { readChangelog } from '../assets-dir';
import { MANAGED_PATH } from '../fs/writer';
import { createBranch } from '../git/git';
import { updateNextStep } from '../render/summary';
import { planBlocks, planSettings, SETTINGS, type Note } from '../update/adopted';
import { applyUpdate, changesProject } from '../update/apply';
import { operationsBetween } from '../update/changelog';
import { retiredPaths } from '../update/ownership';
import { planUpdate, type UpdatePlan } from '../update/plan';
import { renderManaged } from '../update/render';
import { detectProject, printable } from './detect';
import {
  assertWritable, confirmed, describeItems, hasRecords, openProject, pathsOf, reportLeftovers, targetBranch, type ChangeOptions,
} from './session';

export type UpdateOptions = ChangeOptions;

// Projects set up before the version was recorded may be of any earlier release.
const UNRECORDED = '0.0.0';

export async function update(options: UpdateOptions): Promise<number> {
  const session = openProject(options);
  const { root, manifest, lang, t, managed, version, previous, adopted, code } = session;
  if (!hasRecords(managed)) {
    console.log(t('update.nothingManaged', { path: MANAGED_PATH }));
    return 0;
  }
  if (!manifest && !adopted) throw new Error(t('update.noManifest', { dir: root }));
  await assertWritable(session, options);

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
  // A change of the module can replace resources (the database, the load balancer): the plan has to be read before apply.
  if (plan.items.some((item) => item.path.startsWith('infra/terraform/') && ['create', 'replace', 'merge', 'conflict'].includes(item.status))) {
    notes.push({ key: 'update.terraform', values: {} });
  }

  const report = () => {
    for (const note of notes) console.log(printable(`! ${t(note.key, note.values)}`));
  };
  const writes = changesProject(plan);
  // Nothing to write and nothing to hand over: say what was skipped, without asking anything.
  if (!writes && !pathsOf(plan.items, 'pending').length) {
    if (plan.items.length) console.log(describeItems(plan.items, t));
    report();
    console.log(t('update.upToDate', { version }));
    return 0;
  }

  const branch = writes ? await targetBranch(session, options, `chore/cc-ai-stack-update-${version}`) : undefined;
  console.log(`${t('adopt.changes', { dir: root })}:\n${describeItems(plan.items, t)}`);
  report();
  if (options.dryRun) {
    console.log(t('adopt.dryRun'));
    return 0;
  }
  if (!(await confirmed(options, t))) return 1;

  if (branch) await createBranch(root, branch);
  applyUpdate(root, plan);

  const { conflicts } = reportLeftovers(plan.items, t);
  const operations = operationsBetween(readChangelog(), previous ?? UNRECORDED, version);
  if (operations.length) console.log(`\n${t('update.operations')}:\n${operations.join('\n')}`);
  console.log(t('update.plugin'));
  if (writes) console.log(`\n${updateNextStep(lang, { dir: options.dir, branch, conflicts })}`);
  return conflicts ? 2 : 0;
}
