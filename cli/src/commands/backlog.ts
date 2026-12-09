import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execa } from 'execa';
import { isReady, realGh, type GhRunner } from '../backlog/gh';
import { parseBacklog } from '../backlog/parse';
import { syncBacklog } from '../backlog/sync';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';

export type BacklogOptions = { dir?: string; lang?: string; repo?: string; apply?: boolean; gh?: GhRunner; today?: string };

export const BACKLOG_PATH = 'docs/backlog.md';

export const repoFromUrl = (url: string): string | undefined => url.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];

async function remoteRepo(root: string): Promise<string | undefined> {
  const result = await execa('git', ['-c', 'core.fsmonitor=false', 'remote', 'get-url', 'origin'], { cwd: root, reject: false });
  return result.exitCode === 0 ? repoFromUrl(String(result.stdout).trim()) : undefined;
}

export async function backlogSync(options: BacklogOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  const manifestFile = join(root, MANIFEST_PATH);
  const manifest = existsSync(manifestFile) ? loadManifest(manifestFile) : undefined;
  const t = translate(detectLang(options.lang, {}) ?? manifest?.ai.lang ?? detectLang(undefined, process.env) ?? 'en');

  const file = join(root, BACKLOG_PATH);
  if (!existsSync(file)) throw new Error(t('backlog.missing', { path: BACKLOG_PATH }));
  const parsed = parseBacklog(readFileSync(file, 'utf8'));
  if (!parsed.ok) throw new Error([t('backlog.invalid', { path: BACKLOG_PATH }), ...parsed.errors.map((e) => `  ${BACKLOG_PATH}:${e.line}: ${e.message}`)].join('\n'));
  const { backlog } = parsed;

  const tracker = manifest?.workflow.tasks && manifest.workflow.tasks !== 'auto' ? manifest.workflow.tasks : (backlog.tracker ?? 'github-issues');
  if (tracker !== 'github-issues') {
    console.log(t('backlog.tracker', { tracker, path: BACKLOG_PATH }));
    return 0;
  }
  if (backlog.status === 'draft') throw new Error(t('backlog.notApproved', { path: BACKLOG_PATH }));
  const repo = options.repo ?? backlog.repo ?? (await remoteRepo(root));
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(t('backlog.noRepo'));

  const gh = options.gh ?? realGh;
  if (!(await isReady(gh))) throw new Error(t('backlog.noGh'));
  await syncBacklog({
    file, backlog, gh, repo, apply: Boolean(options.apply), t,
    today: options.today ?? new Date().toISOString().slice(0, 10),
    log: (line) => console.log(line),
  });
  return 0;
}
