// Planning and file layout of the AWS ECS + Terraform target (phase 5a, M1).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { awsName } from '../../src/scaffold/templates';
import { tempDir } from './helpers';

const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const aws = (name: string, patch: (m: Manifest) => void = () => {}): Manifest => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' });
  manifest.infra.target = 'aws-ecs';
  manifest.infra.iac = 'terraform';
  patch(manifest);
  return manifest;
};

describe('[C-CAT-01] catalog', () => {
  it('marks AWS ECS Fargate and Terraform as tested in both languages', async () => {
    const { QUESTIONS } = await import('../../src/catalog/catalog');
    const option = (field: string, id: string) => QUESTIONS.find((q) => q.field === field)!.options!.find((o) => o.id === id)!;
    for (const [field, id] of [['infra.target', 'aws-ecs'], ['infra.iac', 'terraform']] as const) {
      expect(option(field, id).tier).toBe('T1');
      expect(option(field, id).label.en).toBeTruthy();
      expect(option(field, id).label.vi).toBeTruthy();
    }
    expect(option('infra.target', 'aws-ecs').implies).toEqual({ 'infra.iac': 'terraform' });
  });
});

describe('[C-PL-02] aws-ecs + terraform', () => {
  it.each(['nest-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg', 'fastapi-next-pg'])('%s: has the AWS pack and no VPS pipeline', (preset) => {
    const plan = planScaffold(aws(preset));
    expect(plan.unsupported).toEqual([]);
    expect(plan.packs).toContain('infra-aws-terraform');
    expect(plan.packs).not.toContain('deploy-vps-compose');
    expect(plan.packs).not.toContain('deploy-github-vps');
    expect(plan.later.filter((line) => line.startsWith('infra.'))).toEqual([]);
  });
});

describe('[C-PL-03] aws-ecs with another IaC tool', () => {
  it.each(['none', 'pulumi', 'cdk'])('infra.iac = %s is unsupported', (iac) => {
    const plan = planScaffold(aws('nest-next-pg', (m) => { m.infra.iac = iac as Manifest['infra']['iac']; }));
    expect(plan.unsupported).toEqual([`infra.iac = ${iac} (tested: terraform)`]);
  });

  it('terraform with vps-compose is still deferred, not refused', () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    manifest.infra.iac = 'terraform';
    const plan = planScaffold(manifest);
    expect(plan.unsupported).toEqual([]);
    expect(plan.later).toContain('infra.iac: terraform');
  });
});

describe('[C-PL-04] aws-ecs without GitHub', () => {
  it('keeps the Terraform pack and reports the CI as deferred', () => {
    const plan = planScaffold(aws('nest-next-pg', (m) => { m.workflow.git = 'gitlab'; m.workflow.ci = 'gitlab-ci'; }));
    expect(plan.packs).toContain('infra-aws-terraform');
    expect(plan.later).toContain('workflow.ci: gitlab-ci');
  });
});

describe('[C-PL-05] one directory per environment', () => {
  const generate = async (envs: string[]) => {
    const manifest = aws('nest-next-pg', (m) => { m.infra.envs = envs as Manifest['infra']['envs']; });
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    return { root, dirs: [...new Set(written.map((path) => /^infra\/terraform\/envs\/([^/]+)\//.exec(path)?.[1]).filter(Boolean))].sort() };
  };

  it('dev + staging + prod', async () => expect((await generate(['dev', 'staging', 'prod'])).dirs).toEqual(['dev', 'prod', 'staging']));

  it('preview has no infrastructure of its own', async () => expect((await generate(['dev', 'prod', 'preview'])).dirs).toEqual(['dev', 'prod']));

  it('fills the name, the environment and the NAT default', async () => {
    const { root } = await generate(['dev', 'prod']);
    const dev = readFileSync(join(root, 'infra/terraform/envs/dev/terraform.tfvars'), 'utf8');
    const prod = readFileSync(join(root, 'infra/terraform/envs/prod/terraform.tfvars'), 'utf8');
    expect(dev).toContain('name   = "demo"');
    expect(dev).toContain('nat_gateway = false');
    expect(prod).toContain('nat_gateway = true');
    expect(dev).not.toMatch(/__[A-Z_]+__/);
  });
});

describe('files of the Terraform pack', () => {
  const generate = async (preset: string, patch: (m: Manifest) => void = () => {}) => {
    const manifest = aws(preset, patch);
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    return { root, written, read: (path: string) => readFileSync(join(root, path), 'utf8') };
  };

  it('writes the bootstrap, the module, the linter config and an ignore file for the state', async () => {
    const { written } = await generate('nest-next-pg');
    expect(written).toEqual(expect.arrayContaining([
      'infra/terraform/bootstrap/main.tf', 'infra/terraform/modules/app/ecs.tf', 'infra/terraform/modules/app/tests/security.tftest.hcl',
      'infra/terraform/.tflint.hcl', 'infra/terraform/.gitignore', 'infra/terraform/envs/dev/backend.tf', 'infra/terraform/envs/dev/main.tf',
    ]));
  });

  it('leaves no placeholder in any Terraform file', async () => {
    const { written, read } = await generate('fastapi-next-pg', (m) => { m.infra.observability = 'sentry'; });
    for (const path of written.filter((p) => p.startsWith('infra/terraform/'))) expect(read(path), path).not.toMatch(/__[A-Z][A-Z_]*__/);
  });

  it('[C-PL-02] passes the container commands of the backend to the task definitions', async () => {
    const nest = await generate('nest-next-pg');
    expect(nest.read('infra/terraform/modules/app/ecs.tf')).toContain('command          = ["node", "dist/main"]');
    expect(nest.read('infra/terraform/modules/app/ecs.tf')).toContain('["node_modules/.bin/prisma", "migrate", "deploy"]');
    const python = await generate('fastapi-next-pg');
    expect(python.read('infra/terraform/modules/app/ecs.tf')).toContain('["python", "src/serve.py"]');
    expect(python.read('infra/terraform/modules/app/ecs.tf')).toContain('["alembic", "upgrade", "head"]');
  });

  it.each([['nest-next-pg', '3000'], ['nest-react-pg', '80']])('%s: the web port is the one the container listens on', async (preset, port) => {
    const { read } = await generate(preset);
    expect(read('infra/terraform/modules/app/variables.tf')).toContain(`default     = ${port}`);
  });

  it('keeps the name of the AWS resources within the limits of the load balancer', async () => {
    const { read } = await generate('nest-next-pg', (m) => { m.name = 'my_very.long-project-name-2026'; });
    expect(read('infra/terraform/envs/dev/terraform.tfvars')).toContain('name   = "my-very-long-project"');
    expect(read('infra/terraform/bootstrap/main.tf')).toContain('default     = "my-very-long-project"');
    expect(read('infra/terraform/envs/prod/backend.tf')).toContain('key          = "my-very-long-project/prod/terraform.tfstate"');
  });

  // terraform test cannot read lifecycle blocks or list every rule of a security group, so these guards read the files.
  it('[C-TF-02] keeps prevent_destroy on the database and the state bucket', async () => {
    const { read } = await generate('nest-next-pg');
    expect(read('infra/terraform/modules/app/database.tf')).toMatch(/resource "aws_db_instance" "main" \{[\s\S]*?prevent_destroy = true/);
    expect(read('infra/terraform/bootstrap/main.tf')).toMatch(/resource "aws_s3_bucket" "state" \{[\s\S]*?prevent_destroy = true/);
  });

  it('keeps the deployment script in charge of the task definition and the task count', async () => {
    const { read } = await generate('nest-next-pg');
    const services = read('infra/terraform/modules/app/ecs.tf').match(/resource "aws_ecs_service"[\s\S]*?\n\}\n/g) ?? [];
    expect(services).toHaveLength(2);
    for (const service of services) expect(service).toContain('ignore_changes = [task_definition, desired_count]');
  });

  it('[C-TF-03] opens a security group to the internet only for the load balancer ports', async () => {
    const { read } = await generate('nest-next-pg');
    const rules = read('infra/terraform/modules/app/security.tf').match(/resource "aws_vpc_security_group_ingress_rule" "\w+" \{[\s\S]*?\n\}\n/g) ?? [];
    expect(rules.length).toBeGreaterThanOrEqual(6);
    const open = rules.filter((rule) => /cidr_ipv[46]/.test(rule)).map((rule) => /"(\w+)" \{/.exec(rule)![1]);
    expect(open.sort()).toEqual(['alb_http', 'alb_https']);
  });

  it('pads a one-letter project name to a valid AWS name', () => {
    expect([awsName('x'), awsName('7up'), awsName('my_app')]).toEqual(['x-app', 'a7up', 'my-app']);
  });

  it('turns the Sentry secret on only with Sentry', async () => {
    expect((await generate('nest-next-pg')).read('infra/terraform/envs/dev/terraform.tfvars')).toContain('sentry = false');
    expect((await generate('nest-next-pg', (m) => { m.infra.observability = 'sentry'; })).read('infra/terraform/envs/dev/terraform.tfvars')).toContain('sentry = true');
  });
});

describe('vps-compose does not get Terraform files', () => {
  it('has no infra/terraform directory', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    const { written } = await runScaffold(root, manifest, fakeGenerate);
    expect(written.filter((path) => path.startsWith('infra/'))).toEqual([]);
  });
});
