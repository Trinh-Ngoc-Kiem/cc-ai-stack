// Generates in a temporary directory and copies the result in only when every step succeeded.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import { readAsset } from '../assets-dir';
import { readManaged, writeFiles } from '../fs/writer';
import type { Manifest } from '../manifest/schema';
import { render } from '../render/render';
import { applyPack, listFiles } from './overlay';
import { planScaffold, versions, type Step } from './plan';

export type Generate = (step: Step, cwd: string) => Promise<void>;

export const execGenerate: Generate = async (step, cwd) => {
  // CI=1 and a closed stdin keep generators from prompting.
  await execa(step.command, step.args, { cwd, env: { CI: '1' }, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' });
};

const EXISTING_CODE = ['apps', 'package.json', 'pnpm-workspace.yaml'];

const commands = (testRunner: string, mobile: boolean): string => [
  'install `pnpm install`', 'db `pnpm db:up`', 'dev `pnpm dev`', 'lint `pnpm lint`', 'typecheck `pnpm typecheck`',
  `unit + coverage, ${testRunner} (api), Vitest (web)${mobile ? ', jest-expo (mobile)' : ''} \`pnpm test\``, 'api e2e `pnpm test:e2e`', 'browser e2e `pnpm e2e`', 'build `pnpm build`',
].join(' | ');

const DEPLOY_COMMANDS = [
  'deploy `bash scripts/deploy.sh <env> <tag>` on the server (CI: `.github/workflows/deploy.yml`)',
  'rollback `bash scripts/rollback.sh`', 'backup `bash scripts/backup.sh`',
].join(' | ');

// The placeholder line written by "init" in either language.
const PLACEHOLDER = /^(- \*\*(?:Commands|Lệnh):\*\*) (?:not set up yet|chưa có).*$/m;

const sha = (content: Buffer): string => createHash('sha256').update(content).digest('hex');

/** True for a file this tool created and nobody has changed since. */
const isPristine = (root: string, managed: Record<string, string>, path: string): boolean =>
  existsSync(join(root, path)) && managed[path] === sha(readFileSync(join(root, path)));

function recordCommands(root: string, manifest: Manifest, testRunner: string, releaseCommand?: string): boolean {
  const file = join(root, 'CLAUDE.md');
  if (!existsSync(file)) return false;
  const text = readFileSync(file, 'utf8');
  if (!PLACEHOLDER.test(text)) return false;
  const updated = text.replace(PLACEHOLDER, (_, label: string) => `${label} ${commands(testRunner, manifest.mobile !== 'none')}${manifest.infra.target === 'vps-compose' ? ` | ${DEPLOY_COMMANDS}` : ''}${releaseCommand ? ` | ${releaseCommand}` : ''}`);
  if (isPristine(root, readManaged(root).files, 'CLAUDE.md')) {
    writeFiles(root, [{ path: 'CLAUDE.md', content: updated }], { overwrite: new Set(['CLAUDE.md']) });
  } else {
    // Edited by the user: change that one line and leave it marked as theirs.
    writeFileSync(file, updated);
  }
  return true;
}

export async function runScaffold(root: string, manifest: Manifest, generate: Generate = execGenerate) {
  const plan = planScaffold(manifest);
  if (plan.unsupported.length) {
    throw new Error(`No tested stack pack for:\n  ${plan.unsupported.join('\n  ')}\nUse /cc:scaffold in Claude Code.`);
  }
  const existing = EXISTING_CODE.filter((path) => existsSync(join(root, path)));
  if (existing.length) throw new Error(`The project already has ${existing.join(', ')}; scaffold only starts from none.`);

  const staging = mkdtempSync(join(tmpdir(), 'cc-ai-stack-scaffold-'));
  try {
    mkdirSync(join(staging, 'apps'));
    for (const step of plan.steps) await generate(step, join(staging, 'apps'));

    const values = {
      PROJECT_NAME: manifest.name,
      // The apps are always "api", "web" and "mobile", and pnpm filters by package name.
      ROOT_PACKAGE: ['api', 'web', 'mobile'].includes(manifest.name) ? `${manifest.name}-root` : manifest.name,
      COVERAGE: String(manifest.workflow.coverage),
      PNPM_VERSION: versions().pnpm!,
      DEPLOY_ENVIRONMENTS: `[${manifest.infra.envs.join(', ')}]`,
      DEPLOY_DEFAULT_ENV: manifest.infra.envs[0]!,
      DEPLOY_ENV_WORDS: manifest.infra.envs.join(' '),
      ...plan.values,
    };
    for (const pack of plan.packs) applyPack(staging, pack, values);
    for (const step of plan.postSteps) await generate(step, join(staging, 'apps'));
    if (manifest.infra.target === 'vps-compose') {
      // Next to the generic runbook, which the user may already have edited.
      mkdirSync(join(staging, 'docs'), { recursive: true });
      writeFileSync(join(staging, 'docs/runbook-deploy.md'), render(readAsset(`templates/${manifest.ai.lang}/docs/runbook-deploy.md`), manifest));
    }

    const managed = readManaged(root).files;
    const files = listFiles(staging).map((path) => ({ path, content: readFileSync(join(staging, path)) }));
    const overwrite = new Set(files.map((f) => f.path).filter((path) => isPristine(root, managed, path)));
    const { written, skipped } = writeFiles(root, files, { overwrite });
    return { written, kept: skipped, later: plan.later, commandsRecorded: recordCommands(root, manifest, plan.values.TEST_RUNNER!, plan.releaseCommand) };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
