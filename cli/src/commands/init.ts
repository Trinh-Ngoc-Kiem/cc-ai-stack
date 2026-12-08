import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { execa } from 'execa';
import type { Lang, Value } from '../catalog/catalog';
import { writeFiles } from '../fs/writer';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import type { Manifest } from '../manifest/schema';
import { loadPreset } from '../presets';
import { defaults, buildManifest } from '../questions/engine';
import { Cancelled, runQuestions } from '../questions/flow';
import { clackPrompter } from '../questions/ui';
import { projectFiles } from '../render/project';
import { nextStep, summary } from '../render/summary';
import { runDoctor } from './doctor';

export type InitOptions = {
  dir?: string;
  preset?: string;
  config?: string;
  yes?: boolean;
  force?: boolean;
  lang?: string;
};

const COMMIT_MESSAGE = 'chore: initialize project with cc-ai-stack';
// Left by a fresh "git init" or an editor; they do not make a directory "in use".
const IGNORED_ENTRIES = ['.git', '.idea', '.vscode', '.DS_Store'];

export const toProjectName = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+|-+$/g, '') || 'my-app';

const isInUse = (root: string): boolean => {
  if (!existsSync(root)) return false;
  if (!statSync(root).isDirectory()) throw new Error(`${root} is not a directory`);
  return readdirSync(root).some((entry) => !IGNORED_ENTRIES.includes(entry));
};

const cancelIf = <T>(answer: T): Exclude<T, symbol> => {
  if (clack.isCancel(answer)) throw new Cancelled();
  return answer as Exclude<T, symbol>;
};

async function commit(root: string, files: string[]): Promise<{ done: boolean; reason?: string }> {
  const git = (...args: string[]) => execa('git', args, { cwd: root, reject: false });
  const inside = await git('rev-parse', '--is-inside-work-tree');
  // Never create a nested repository, and skip silently when git is not installed.
  if (inside.exitCode === 0 || inside.exitCode === undefined) return { done: false };
  for (const args of [['init', '-b', 'main'], ['add', '--', ...files], ['commit', '-m', COMMIT_MESSAGE]]) {
    const result = await git(...args);
    if (result.exitCode !== 0) return { done: false, reason: String(result.stderr).split('\n').at(-1) };
  }
  return { done: true };
}

export async function init(options: InitOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  const interactive = !options.yes;
  const detected = detectLang(options.lang, process.env);
  let lang: Lang = detected ?? 'en';

  if (options.preset && options.config) throw new Error('Use either --preset or --config, not both.');
  if (interactive && !(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(translate(lang)('init.noTty'));
  if (isInUse(root) && !options.force) throw new Error(translate(lang)('init.notEmpty', { dir: root }));

  try {
    if (interactive && !detected) {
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

    const name = toProjectName(basename(root));
    const existing = join(root, MANIFEST_PATH);
    let manifest: Manifest;
    if (existsSync(existing)) {
      manifest = loadManifest(existing);
      console.log(translate(lang)('manifest.reused'));
    } else if (options.preset) {
      manifest = loadPreset(options.preset, { name, lang });
    } else if (options.config) {
      manifest = loadManifest(resolve(options.config));
      if (options.lang) manifest.ai.lang = lang;
    } else if (interactive) {
      manifest = await runQuestions(clackPrompter(), { name, lang });
    } else {
      const seed: Record<string, Value> = { name, 'ai.lang': lang };
      manifest = buildManifest(defaults(seed));
    }

    const t = translate(lang);
    const buttons = { active: t('yes'), inactive: t('no') };
    const files = projectFiles(manifest);
    const present = files.filter((f) => existsSync(join(root, f.path))).map((f) => f.path);
    if (interactive) {
      const create = files.map((f) => f.path).filter((path) => !present.includes(path));
      clack.note(summary(manifest, lang, { dir: root, create, keep: present }), t('summary.title'));
      if (!cancelIf(await clack.confirm({ message: t('confirm'), ...buttons }))) throw new Cancelled();
    }

    const { written, skipped } = writeFiles(root, files);
    console.log(t('done', { count: String(written.length), dir: root }));
    if (skipped.length) console.log(`${t('summary.kept')}: ${skipped.join(', ')}`);

    if (written.length) {
      const result = await commit(root, [...written, '.claude-stack/managed.json']);
      if (result.done) console.log(t('git.committed'));
      else if (result.reason !== undefined) console.log(t('git.failed', { reason: result.reason }));
    }

    const report = await runDoctor({ manifest });
    const missing = report.checks.filter((c) => c.required && !c.ok).map((c) => c.name);
    if (missing.length) console.log(t('tools.missing', { list: missing.join(', ') }));

    const usesClaude = manifest.ai.agents.includes('claude-code');
    console.log(`\n${nextStep(lang, { dir: options.dir, usesClaude })}`);

    if (interactive && usesClaude && !missing.includes('claude')) {
      // Never started without asking: it spends tokens.
      const run = await clack.confirm({ message: t('kickoff.ask'), initialValue: false, ...buttons });
      if (run === true) await execa('claude', ['/cc:kickoff'], { cwd: root, stdio: 'inherit', reject: false });
    }
    return 0;
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;
    console.log(translate(lang)('cancelled'));
    return 1;
  }
}
