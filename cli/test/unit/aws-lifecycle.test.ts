// "update" and "add" for the AWS target (phase 5a, M3): C-UPD-01 and C-ADD-01.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { add } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { update } from '../../src/commands/update';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { ownershipOf } from '../../src/update/ownership';
import { tempDir } from './helpers';
import { asOlder, commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';
import { parse } from 'yaml';

vi.mock('@clack/prompts', async (original) => ({ ...(await original()), confirm: vi.fn() }));

let output: string[];
beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const text = () => output.join('\n');
const aws = (change: (m: Manifest) => void = () => {}): Manifest => {
  const manifest = loadPreset('nest-next-aws', { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};
const manifestOf = (root: string) => parse(read(root, '.claude-stack/project.yaml'));
const addDeploy = (root: string) => add({ dir: root, lang: 'en', yes: true, module: 'deploy', id: 'aws-ecs' });

describe('ownership of the Terraform files', () => {
  it.each([
    ['infra/terraform/modules/app/ecs.tf', 'tracked'],
    ['infra/terraform/bootstrap/main.tf', 'tracked'],
    ['infra/terraform/.tflint.hcl', 'tracked'],
    ['scripts/aws-deploy.sh', 'tracked'],
    ['.github/workflows/terraform.yml', 'tracked'],
    ['infra/terraform/envs/dev/terraform.tfvars', 'seed'],
    ['infra/terraform/envs/prod/main.tf', 'seed'],
    ['infra/terraform/envs/dev/backend.tf', 'seed'],
  ])('%s is %s', (path, expected) => expect(ownershipOf(path)).toBe(expected));
});

describe('[C-UPD-01] update of an AWS project', () => {
  const MODULE = 'infra/terraform/modules/app/ecs.tf';
  const TFVARS = 'infra/terraform/envs/dev/terraform.tfvars';

  it('merges the module with the edit of the user, never touches the environments, and reminds to read the plan', async () => {
    const root = await project({ manifest: aws() });
    const latest = read(root, MODULE);
    // An older version of the module, and the user's own edits in two places.
    asOlder(root, MODULE, (c) => c.replace('retention_in_days = 30', 'retention_in_days = 14'));
    commit(root); // the base of the merge is found in the history
    write(root, MODULE, `${read(root, MODULE)}# mine\n`);
    write(root, TFVARS, read(root, TFVARS).replace('desired_count     = 1', 'desired_count     = 3'));
    commit(root);
    const tfvars = read(root, TFVARS);

    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, MODULE)).toBe(`${latest}# mine\n`);
    expect(read(root, TFVARS)).toBe(tfvars);
    expect(text()).toContain('terraform plan');
    // The environments are recorded once and never again as the tool's own.
    expect(managedOf(root).generator.version).not.toBe('0.9.0');
  });

  it('says nothing about Terraform when no Terraform file changes', async () => {
    const root = await project({ manifest: aws() });
    commit(root);
    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(text()).not.toContain('terraform plan');
  });
});

describe('[C-ADD-01] add deploy aws-ecs', () => {
  const noTarget = (m: Manifest) => { m.infra.target = 'none'; m.infra.iac = 'none'; };

  it('adds the pack, one directory per environment, and sets the target and the tool', async () => {
    const root = await project({ manifest: aws(noTarget) });
    expect(has(root, 'infra/terraform/modules/app/ecs.tf')).toBe(false);
    expect(await addDeploy(root)).toBe(0);
    for (const path of ['infra/terraform/modules/app/ecs.tf', 'infra/terraform/envs/dev/main.tf', 'infra/terraform/envs/prod/terraform.tfvars', 'scripts/aws-deploy.sh', '.github/workflows/deploy.yml', 'docs/runbook-deploy.md']) {
      expect(has(root, path), path).toBe(true);
    }
    expect(manifestOf(root).infra).toMatchObject({ target: 'aws-ecs', iac: 'terraform' });
    expect(git(root, 'branch', '--show-current').trim()).toBe('chore/cc-ai-stack-add-deploy-aws-ecs');
    // The Sentry variables are no business of a deploy module.
    expect(text()).not.toContain('SENTRY_DSN');
  });

  it('keeps the files of a project built for AWS from the start identical', async () => {
    const root = await project({ manifest: aws(noTarget) });
    await addDeploy(root);
    const fresh = await project({ manifest: aws() });
    for (const path of ['infra/terraform/modules/app/ecs.tf', 'infra/terraform/envs/dev/terraform.tfvars', 'scripts/aws-deploy.sh', '.github/workflows/deploy.yml', 'docs/runbook-deploy.md']) {
      expect(read(root, path), path).toBe(read(fresh, path));
    }
  });

  it('gives a Spring Boot project the 1024 MiB task and the Flyway commands, like one built for AWS from the start', async () => {
    const spring = (change: (m: Manifest) => void): Manifest => {
      const manifest = loadPreset('spring-next-pg', { name: 'demo', lang: 'en' }) as Manifest;
      change(manifest);
      return manifest;
    };
    const toAws = (m: Manifest) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; };
    const root = await project({ manifest: spring(noTarget) });
    expect(await addDeploy(root)).toBe(0);
    const fresh = await project({ manifest: spring(toAws) });
    for (const path of ['infra/terraform/modules/app/ecs.tf', 'infra/terraform/envs/dev/terraform.tfvars']) {
      expect(read(root, path), path).toBe(read(fresh, path));
    }
    expect(read(root, 'infra/terraform/envs/dev/terraform.tfvars')).toMatch(/^api_memory\s+= 1024$/m);
    expect(read(root, 'infra/terraform/modules/app/ecs.tf')).toContain('--spring.profiles.active=migrate');
  });

  it('says it is enabled when the target is already AWS', async () => {
    const root = await project({ manifest: aws() });
    expect(await addDeploy(root)).toBe(0);
    expect(text()).toContain('already');
    expect(git(root, 'branch', '--show-current').trim()).toBe('main');
  });

  it('does not switch a project that deploys to a VPS', async () => {
    const root = await project({ manifest: loadPreset('nest-next-pg', { name: 'demo', lang: 'en' }) as Manifest });
    await expect(addDeploy(root)).rejects.toThrow(/infra\.target is already "vps-compose"/);
    expect(has(root, 'infra/terraform/modules/app/ecs.tf')).toBe(false);
  });

  it('does not replace another IaC tool', async () => {
    const root = await project({ manifest: aws((m) => { noTarget(m); m.infra.iac = 'pulumi'; }) });
    await expect(addDeploy(root)).rejects.toThrow(/infra\.iac is already "pulumi"/);
  });

  it('refuses an adopted project: it changes code', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    await expect(addDeploy(root)).rejects.toThrow(/adopted project/);
  });

  it('is listed with its status', async () => {
    const root = await project({ manifest: aws(noTarget) });
    await add({ dir: root, lang: 'en', yes: true });
    expect(text()).toMatch(/deploy aws-ecs\s+\(available\)/);
  });
});
