// Everything "scaffold" writes from this tool's own assets, as opposed to what the generators create.
// "update" renders the same way, so both always agree on the content of a file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAsset } from '../assets-dir';
import type { Manifest } from '../manifest/schema';
import { render } from '../render/render';
import { applyEnvironment, applyPack } from './overlay';
import { versions, type Plan } from './plan';
import { TARGETS } from './stacks';

// Lowercase letters, digits and hyphens, from 2 to 20 characters, starting with a letter: it prefixes the names of the AWS resources.
export const awsName = (name: string): string => {
  const clean = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^(?![a-z])/, 'a').slice(0, 20).replace(/-+$/, '');
  return clean.length < 2 ? `${clean}-app` : clean;
};

const packValues = (manifest: Manifest, plan: Plan): Record<string, string> => ({
  PROJECT_NAME: manifest.name,
  // The apps are always "api", "web" and "mobile", and pnpm filters by package name.
  ROOT_PACKAGE: ['api', 'web', 'mobile'].includes(manifest.name) ? `${manifest.name}-root` : manifest.name,
  COVERAGE: String(manifest.workflow.coverage),
  // JaCoCo takes a ratio.
  COVERAGE_RATIO: String(manifest.workflow.coverage / 100),
  PNPM_VERSION: versions().pnpm!,
  DEPLOY_ENVIRONMENTS: `[${manifest.infra.envs.join(', ')}]`,
  DEPLOY_DEFAULT_ENV: manifest.infra.envs[0]!,
  DEPLOY_ENV_WORDS: manifest.infra.envs.join(' '),
  AWS_NAME: awsName(manifest.name),
  TERRAFORM_VERSION: versions().terraform!,
  ...plan.values,
});

/** Applies the packs of the plan and the deploy runbook on top of what the directory already holds. */
export function applyTemplates(directory: string, manifest: Manifest, plan: Plan): void {
  const values = packValues(manifest, plan);
  for (const pack of plan.packs) applyPack(directory, pack, values);
  // One directory per environment, in the files the user edits afterwards. A preview environment has no fixed infrastructure.
  const envPack = TARGETS[manifest.infra.target]?.envPack;
  if (envPack) {
    for (const env of manifest.infra.envs.filter((id) => id !== 'preview')) {
      applyEnvironment(directory, envPack, `infra/terraform/envs/${env}`, { ...values, ENV_NAME: env, ENV_IS_PROD: String(env === 'prod'), ENV_SENTRY: String(manifest.infra.observability === 'sentry') });
    }
  }
  if (manifest.infra.target === 'vps-compose' || manifest.infra.target === 'aws-ecs') {
    // Next to the generic runbook, which the user may already have edited.
    mkdirSync(join(directory, 'docs'), { recursive: true });
    writeFileSync(join(directory, 'docs/runbook-deploy.md'), render(readAsset(`templates/${manifest.ai.lang}/docs/runbook-deploy${manifest.infra.target === 'aws-ecs' ? '-aws' : ''}.md`), { ...manifest, goose: manifest.backend.framework === 'gin' }));
  }
}
