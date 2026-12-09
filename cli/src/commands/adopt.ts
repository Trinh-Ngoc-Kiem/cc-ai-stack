import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { createTwoFilesPatch } from 'diff';
import { execa } from 'execa';
import { applyPlan, planAdoption, type Change, type Level } from '../adopt/plan';
import { QUESTIONS, type Lang, type Value } from '../catalog/catalog';
import type { Detection } from '../detect/detect';
import { readManaged } from '../fs/writer';
import { branchExists, commitFiles, createBranch, hasCommit, isClean, isIgnored } from '../git/git';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import { parseManifest, type Manifest } from '../manifest/schema';
import { askQuestions, Cancelled, type Prompter } from '../questions/flow';
import { clackPrompter } from '../questions/ui';
import { adoptNextStep } from '../render/summary';
import { detectProject, printable } from './detect';

export type AdoptOptions = {
  dir?: string;
  lang?: string;
  level?: string;
  yes?: boolean;
  dryRun?: boolean;
  noBranch?: boolean;
};

const BRANCH = 'chore/adopt-cc-ai-stack';
const COMMIT_MESSAGE = 'chore: adopt cc-ai-stack';
// Guesses that have no "auto" form keep their default.
const NO_AUTO = ['workflow.coverage', 'infra.envs', 'ai.agents'];

const cancelIf = <T>(answer: T): Exclude<T, symbol> => {
  if (clack.isCancel(answer)) throw new Cancelled();
  return answer as Exclude<T, symbol>;
};

const valueAt = (data: object, path: string): Value | undefined =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], data) as Value | undefined;

function setAt(data: object, path: string, value: Value): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  let target = data as Record<string, unknown>;
  for (const key of keys) target = target[key] as Record<string, unknown>;
  target[last] = value;
}

const lowFields = (detection: Detection): string[] =>
  Object.entries(detection.fields)
    .filter(([field, finding]) => finding.confidence === 'low' || field === 'workflow.tasks')
    .map(([field]) => field);

function checked(manifest: Manifest): Manifest {
  for (const path of Object.keys(manifest.notes)) {
    // "layout" holds the list of secondary apps rather than describing an "other" choice.
    if (path !== 'layout' && ![valueAt(manifest, path)].flat().includes('other')) delete manifest.notes[path];
  }
  const result = parseManifest(manifest);
  if (!result.ok) throw new Error(`Invalid manifest:\n  ${result.errors.join('\n  ')}`);
  return result.manifest;
}

/** Without a user to confirm them, low confidence guesses are left to the AI. */
export function unattended(detection: Detection): Manifest {
  const manifest = structuredClone(detection.manifest);
  for (const field of lowFields(detection).filter((f) => !NO_AUTO.includes(f))) {
    setAt(manifest, field, Array.isArray(valueAt(manifest, field)) ? ['auto'] : 'auto');
  }
  return checked(manifest);
}

export async function confirmDetection(prompter: Prompter, detection: Detection, lang: Lang): Promise<Manifest> {
  const manifest = structuredClone(detection.manifest);
  const ask = new Set(lowFields(detection));
  const answers: Record<string, Value> = {};
  const initial: Record<string, Value> = {};
  for (const question of QUESTIONS) {
    const value = valueAt(manifest, question.field) ?? question.default;
    if (ask.has(question.field)) initial[question.field] = value;
    else answers[question.field] = value;
  }
  const state = await askQuestions(prompter, { name: manifest.name, lang }, { answers, initial, notes: manifest.notes });
  for (const field of state.history) setAt(manifest, field, state.answers[field]!);
  manifest.notes = state.notes;
  return checked(manifest);
}

function describe(changes: Change[]): string {
  const list = changes.map((c) => `  ${c.before === undefined ? '+' : '~'} ${c.path}`);
  const diffs = changes
    // New files that are plain templates are only listed.
    .filter((c) => c.before !== undefined || /^(CLAUDE|AGENTS)\.md$|settings\.json$/.test(c.path))
    .map((c) => createTwoFilesPatch(c.path, c.path, c.before ?? '', c.after, undefined, undefined, { context: 2 }));
  return [...list, '', ...diffs.join('\n').split('\n').filter((line) => !/^(=+$|Index: )/.test(line))].map(printable).join('\n');
}

export async function adopt(options: AdoptOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  // A dry run without a terminal has nobody to ask.
  const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const interactive = !options.yes && !(options.dryRun && !tty);
  const detected = detectLang(options.lang, process.env);
  let lang: Lang = detected ?? 'en';

  if (options.level !== undefined && !['0', '1', '2'].includes(options.level)) throw new Error(translate(lang)('adopt.badLevel'));
  if (interactive && !tty) throw new Error(translate(lang)('adopt.noTty'));
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a directory`);
  if (!(await hasCommit(root))) throw new Error(translate(lang)('adopt.notGit', { dir: root }));
  if (!(await isClean(root))) throw new Error(translate(lang)('adopt.dirty'));
  if (readManaged(root).files['CLAUDE.md']) {
    console.log(translate(lang)('adopt.byInit'));
    return 0;
  }

  try {
    const existing = join(root, MANIFEST_PATH);
    const reused = existsSync(existing) ? loadManifest(existing) : undefined;
    if (reused) lang = detected ?? reused.ai.lang;
    else if (interactive && !detected) {
      lang = cancelIf(
        await clack.select<Lang>({
          message: 'Language / Ngôn ngữ',
          options: [
            { value: 'en', label: 'English' },
            { value: 'vi', label: 'Tiếng Việt' },
          ],
        }),
      );
    }
    const t = translate(lang);
    const branch = options.noBranch ? undefined : BRANCH;
    const checkBranch = async () => {
      if (branch && (await branchExists(root, branch))) throw new Error(t('adopt.branchExists', { branch }));
    };
    // Better to stop now than after the questions. A reused manifest may need no changes at all.
    if (interactive && !reused && !options.dryRun) await checkBranch();
    const detection = await detectProject(root, lang);
    for (const warning of detection.warnings) console.log(printable(`! ${warning}`));

    let level = Number(options.level ?? 1) as Level;
    let manifest = reused;
    if (reused) console.log(t('manifest.reused'));
    else if (interactive) manifest = await confirmDetection(clackPrompter(), detection, lang);
    else manifest = unattended(detection);
    if (interactive && options.level === undefined) {
      level = Number(
        cancelIf(
          await clack.select({
            message: t('adopt.level'),
            options: ['0', '1', '2'].map((value) => ({ value, label: t(`adopt.level.${value}`) })),
            initialValue: '1',
          }),
        ),
      ) as Level;
    }

    const plan = planAdoption({
      root,
      manifest: manifest!,
      level,
      existingAgents: detection.existingAgents,
      ignoresLocalSettings: await isIgnored(root, '.claude/settings.local.json'),
    });
    for (const note of plan.notes) console.log(printable(`! ${note}`));
    if (!plan.changes.length) {
      console.log(t('adopt.nothing'));
      return 0;
    }
    await checkBranch();

    console.log(`${t('adopt.changes', { dir: root })}:\n${describe(plan.changes)}`);
    if (options.dryRun) {
      console.log(t('adopt.dryRun'));
      return 0;
    }
    const buttons = { active: t('yes'), inactive: t('no') };
    if (interactive && !cancelIf(await clack.confirm({ message: t('adopt.confirm'), ...buttons }))) throw new Cancelled();

    if (branch) await createBranch(root, branch);
    const written = applyPlan(root, plan);
    console.log(t('adopt.done', { count: String(plan.changes.length) }));

    if (branch) {
      const ignored: string[] = [];
      for (const path of written) if (await isIgnored(root, path)) ignored.push(path);
      if (ignored.length) console.log(t('adopt.ignored', { files: ignored.join(', ') }));
      const tracked = written.filter((p) => !ignored.includes(p));
      if (!tracked.length) console.log(t('adopt.uncommitted'));
      else {
        const reason = await commitFiles(root, tracked, COMMIT_MESSAGE);
        if (reason !== undefined) {
          console.log(t('adopt.commitFailed', { reason }));
          return 1;
        }
        console.log(t('adopt.committed', { branch }));
      }
    } else console.log(t('adopt.uncommitted'));

    console.log(`\n${adoptNextStep(lang, { dir: options.dir, level, branch })}`);
    if (interactive && level === 2) {
      // Never started without asking: it spends tokens.
      const run = await clack.confirm({ message: t('onboard.ask'), initialValue: false, ...buttons });
      if (run === true) await execa('claude', ['/cc:onboard'], { cwd: root, stdio: 'inherit', reject: false });
    }
    return 0;
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;
    console.log(translate(lang)('cancelled'));
    return 1;
  }
}
