import { createBranch } from '../git/git';
import { MANIFEST_PATH } from '../manifest/io';
import { addNextStep } from '../render/summary';
import { nodeSatisfies, planScaffold } from '../scaffold/plan';
import { execGenerate, type Generate } from '../scaffold/run';
import { addsMobile, MOBILE_DIR, planAdd, planMobileApp, type AddInput } from '../update/add';
import { applyUpdate } from '../update/apply';
import { moduleChange, MODULES, usage, type Project } from '../update/modules';
import type { UpdatePlan } from '../update/plan';
import { compareVersions } from '../update/version';
import { detectProject, printable } from './detect';
import {
  assertWritable, confirmed, describeItems, openProject, reportLeftovers, targetBranch, type ChangeOptions,
} from './session';

export type AddOptions = ChangeOptions & { module?: string; id?: string };

/** What the user still has to run or set; the tool never installs dependencies. */
function followUp(input: AddInput): { commands: string[]; variables: string[] } {
  if (!input.code) return { commands: [], variables: [] };
  const [field] = input.edit.path;
  const scaffold = planScaffold(input.to);
  // Deploying to AWS adds files only: Terraform is applied by a person, following docs/runbook-deploy.md.
  if (input.edit.path[1] === 'target' || (field !== 'infra' && field !== 'mobile')) return { commands: [], variables: [] };
  const commands = ['pnpm install', ...scaffold.postSteps.map((s) => `(cd apps && ${s.command} ${s.args.join(' ')})`)];
  const mobileDsn = input.to.mobile === 'expo' && input.to.infra.observability === 'sentry' ? ['EXPO_PUBLIC_SENTRY_DSN'] : [];
  const variables =
    field === 'infra' ? ['SENTRY_DSN', scaffold.values.ENV_SENTRY!.match(/(\w+)=$/)![1]!, ...mobileDsn] : ['CORS_ORIGINS', ...mobileDsn];
  return { commands, variables };
}

export async function add(options: AddOptions, generate: Generate = execGenerate): Promise<number> {
  const session = openProject(options);
  const { root, manifest, lang, t, managed, version, previous, adopted, code } = session;
  const { module: name, id } = options;
  const project: Project | undefined = manifest && { root, manifest, adopted, code };
  const list = usage().map((line) => `  ${line}`).join('\n');

  if (!name) {
    console.log(`${t('add.modules')}:`);
    for (const [module, ids] of Object.entries(MODULES)) {
      const status = (ids.length ? ids : ['']).map((option) => {
        const result = project && moduleChange(module, option, project);
        const state = !result ? '' : result.kind === 'already' ? t('add.status.enabled') : result.kind === 'change' ? t('add.status.available') : t(result.key, result.values);
        return `  ${[module, option].filter(Boolean).join(' ')}${state && `  (${state})`}`;
      });
      console.log(printable(status.join('\n')));
    }
    return 0;
  }
  const ids = Object.hasOwn(MODULES, name) ? MODULES[name]! : undefined;
  if (!ids || (ids.length ? !ids.includes(id ?? '') : id !== undefined)) {
    throw new Error(`${t('add.unknown', { module: [name, id].filter(Boolean).join(' ') })}\n${list}`);
  }
  if (!project) throw new Error(t('add.noManifest', { path: MANIFEST_PATH, dir: root }));

  const result = moduleChange(name, id ?? '', project);
  const label = [name, id].filter(Boolean).join(' ');
  if (result.kind === 'already') {
    console.log(t('add.already', { module: label }));
    return 0;
  }
  if (result.kind === 'refused') throw new Error(t(result.key, result.values));

  const input: AddInput = {
    root,
    managed,
    from: project.manifest,
    to: result.manifest,
    edit: result.edit,
    adopted,
    code,
    existingAgents: adopted && name === 'agent' ? (await detectProject(root, lang)).existingAgents : [],
  };
  await assertWritable(session, options);
  // Checked before anything is shown: the generator takes minutes to fail on an old Node.
  if (addsMobile(input) && !options.dryRun && !nodeSatisfies(process.versions.node)) {
    throw new Error(t('scaffold.node', { version: process.versions.node }));
  }
  const planned = await planAdd(input);
  let plan: UpdatePlan = planned;
  const { notes } = planned;
  const branch = await targetBranch(session, options, `chore/cc-ai-stack-add-${result.slug}`);

  const generated = addsMobile(input) ? [`  + ${MOBILE_DIR}  (${t('add.generated')})`] : [];
  console.log(`${t('adopt.changes', { dir: root })}:\n${describeItems(plan.items, t, generated)}`);
  const report = () => {
    for (const note of notes) console.log(printable(`! ${t(note.key, note.values)}`));
  };
  report();
  if (planned.outdated && (previous === undefined || compareVersions(previous, version) < 0)) console.log(t('add.updateFirst', { version }));
  if (options.dryRun) {
    console.log(t('adopt.dryRun'));
    return 0;
  }
  if (!(await confirmed(options, t))) return 1;

  // Everything is prepared before the first write, so a failing generator leaves the project as it was.
  if (addsMobile(input)) plan = await planMobileApp(input, plan, generate);
  if (branch) await createBranch(root, branch);
  applyUpdate(root, plan, { stamp: false });

  const { conflicts } = reportLeftovers(plan.items, t);
  const { commands, variables } = followUp(input);
  if (variables.length) console.log(t('add.variables', { names: variables.join(', ') }));
  console.log(`\n${addNextStep(lang, { dir: options.dir, branch, conflicts, commands })}`);
  return conflicts ? 2 : 0;
}
