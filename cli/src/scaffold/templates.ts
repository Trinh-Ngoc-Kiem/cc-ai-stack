// Everything "scaffold" writes from this tool's own assets, as opposed to what the generators create.
// "update" renders the same way, so both always agree on the content of a file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAsset } from '../assets-dir';
import type { Manifest } from '../manifest/schema';
import { render } from '../render/render';
import { applyPack } from './overlay';
import { versions, type Plan } from './plan';

const packValues = (manifest: Manifest, plan: Plan): Record<string, string> => ({
  PROJECT_NAME: manifest.name,
  // The apps are always "api", "web" and "mobile", and pnpm filters by package name.
  ROOT_PACKAGE: ['api', 'web', 'mobile'].includes(manifest.name) ? `${manifest.name}-root` : manifest.name,
  COVERAGE: String(manifest.workflow.coverage),
  PNPM_VERSION: versions().pnpm!,
  DEPLOY_ENVIRONMENTS: `[${manifest.infra.envs.join(', ')}]`,
  DEPLOY_DEFAULT_ENV: manifest.infra.envs[0]!,
  DEPLOY_ENV_WORDS: manifest.infra.envs.join(' '),
  ...plan.values,
});

/** Applies the packs of the plan and the deploy runbook on top of what the directory already holds. */
export function applyTemplates(directory: string, manifest: Manifest, plan: Plan): void {
  const values = packValues(manifest, plan);
  for (const pack of plan.packs) applyPack(directory, pack, values);
  if (manifest.infra.target === 'vps-compose') {
    // Next to the generic runbook, which the user may already have edited.
    mkdirSync(join(directory, 'docs'), { recursive: true });
    writeFileSync(join(directory, 'docs/runbook-deploy.md'), render(readAsset(`templates/${manifest.ai.lang}/docs/runbook-deploy.md`), manifest));
  }
}
