import { execa } from 'execa';
import type { Lang } from '../catalog/catalog';
import { translate } from '../i18n/i18n';
import type { Manifest } from '../manifest/schema';
import { versions } from '../scaffold/plan';

export type Runner = (command: string, args: string[]) => Promise<{ ok: boolean; output: string }>;

export type Check = { name: string; ok: boolean; required: boolean; detail: string; hint: string };

export const MIN_NODE = '20.12.0';

export const GO_HINT = 'https://go.dev/doc/install';

export const UV_HINT = 'https://docs.astral.sh/uv/getting-started/installation/';

export const execRunner: Runner = async (command, args) => {
  const result = await execa(command, args, { reject: false, timeout: 15_000, stdin: 'ignore' });
  return { ok: result.exitCode === 0, output: String(result.stdout ?? '') };
};

export const versionOf = (output: string): string => output.match(/\d+(?:\.\d+)*/)?.[0] ?? '';

export const atLeast = (version: string, minimum: string): boolean =>
  version.localeCompare(minimum, 'en', { numeric: true }) >= 0;

const PACKAGE_MANAGER_HINTS: Record<string, string> = {
  pnpm: 'corepack enable pnpm, or npm install -g pnpm',
  npm: 'ships with Node.js: https://nodejs.org',
  yarn: 'corepack enable yarn',
  bun: 'https://bun.sh',
};

export const JDK_HINT = 'https://adoptium.net/temurin/releases/?version=25 (a JDK, not only a JRE)';

const TERRAFORM_HINT = 'Terraform >= 1.11 (https://developer.hashicorp.com/terraform/install) or OpenTofu (https://opentofu.org/docs/intro/install/)';

const COMPOSE_TARGETS = ['vps-compose', 'coolify', 'dokploy'];

export async function runDoctor(options: {
  runner?: Runner;
  manifest?: Manifest;
  nodeVersion?: string;
  platform?: NodeJS.Platform;
}): Promise<{ ok: boolean; checks: Check[] }> {
  const { runner = execRunner, manifest, nodeVersion = process.versions.node, platform = process.platform } = options;

  const probe = async (name: string, line: string, required: boolean, hint: string, showVersion = true) => {
    const [command, ...args] = line.split(' ') as [string, ...string[]];
    const { ok, output } = await runner(command, args);
    return { name, ok, required, hint, detail: ok && showVersion ? versionOf(output) : '' };
  };

  // Without a manifest we assume the defaults: Claude Code and pnpm, everything else optional.
  const agents = manifest?.ai.agents ?? ['claude-code'];
  const packageManager = manifest?.layout.packageManager ?? 'pnpm';
  const needsGh = manifest?.workflow.git === 'github' && manifest.workflow.tasks === 'github-issues';
  const needsDocker = COMPOSE_TARGETS.includes(manifest?.infra.target ?? '');
  const ghHint = 'https://cli.github.com';
  const dockerHint = 'https://docs.docker.com/engine/install/';

  const checks: Check[] = [
    {
      name: 'node',
      ok: atLeast(nodeVersion, MIN_NODE),
      required: true,
      detail: nodeVersion,
      hint: `Node.js >= ${MIN_NODE}: https://nodejs.org`,
    },
    await probe('git', 'git --version', true, 'https://git-scm.com/downloads'),
    await probe('claude', 'claude --version', agents.includes('claude-code'), 'npm install -g @anthropic-ai/claude-code'),
  ];

  const managerHint = PACKAGE_MANAGER_HINTS[packageManager];
  if (managerHint) {
    let check = await probe(packageManager, `${packageManager} --version`, true, managerHint);
    if (!check.ok && packageManager === 'pnpm') {
      const corepack = await probe('pnpm', 'corepack --version', true, managerHint, false);
      if (corepack.ok) check = { ...corepack, detail: 'via corepack' };
    }
    checks.push(check);
  }

  // uv manages Python itself, so it is the only extra tool a FastAPI project needs.
  if (manifest?.backend.framework === 'fastapi') {
    const minimum = versions().uv!;
    const uv = await probe('uv', 'uv --version', true, UV_HINT);
    const current = uv.ok && atLeast(uv.detail, minimum);
    checks.push(
      uv.ok && !current
        ? { ...uv, ok: false, required: false, hint: `uv ${uv.detail} is older than ${minimum}: uv self update` }
        : uv,
    );
  }

  // go.mod names this version, and "go mod tidy" runs while scaffolding.
  if (manifest?.backend.framework === 'gin') {
    const minimum = versions().go!;
    const go = await probe('go', 'go version', true, `Go ${minimum}+: ${GO_HINT}`);
    const current = go.ok && atLeast(go.detail, minimum);
    checks.push(go.ok && !current ? { ...go, ok: false, hint: `Go ${go.detail} is older than ${minimum}: ${GO_HINT}` } : go);
  }

  // Maven comes with the project (the wrapper downloads it); the JDK has to be installed. A JRE has no javac.
  if (manifest?.backend.framework === 'spring-boot') {
    const minimum = versions().java!;
    const javac = await probe('java', 'javac -version', true, `JDK ${minimum}+: ${JDK_HINT}`);
    const current = javac.ok && atLeast(javac.detail, minimum);
    checks.push(javac.ok && !current ? { ...javac, ok: false, hint: `JDK ${javac.detail} is older than ${minimum}: ${JDK_HINT}` } : javac);
  }

  // Only to run the app on this computer: a phone with Expo Go needs neither.
  if (manifest?.mobile === 'expo') {
    const phone = 'or open the app with Expo Go on a phone';
    checks.push(await probe('adb', 'adb --version', false, `Android emulator: https://developer.android.com/studio, ${phone}`));
    if (platform === 'darwin') {
      checks.push(await probe('xcodebuild', 'xcodebuild -version', false, `iOS simulator: install Xcode from the App Store, ${phone}`));
    }
  }

  // Scaffolding writes the Terraform files without these tools: only applying them needs both.
  if (manifest?.infra.target === 'aws-ecs') {
    const terraform = await probe('terraform', 'terraform version', false, TERRAFORM_HINT);
    checks.push(terraform.ok ? terraform : await probe('tofu', 'tofu version', false, TERRAFORM_HINT));
    checks.push(await probe('aws', 'aws --version', false, 'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html'));
  }

  checks.push(
    await probe('gh', 'gh --version', needsGh, ghHint),
    // The output of "gh auth status" contains account details, so only the exit code is used.
    await probe('gh auth', 'gh auth status', needsGh, 'gh auth login', false),
    await probe('docker', 'docker --version', needsDocker, dockerHint),
    await probe('docker compose', 'docker compose version', needsDocker, dockerHint),
  );

  return { ok: checks.every((c) => c.ok || !c.required), checks };
}

export function formatReport({ ok, checks }: { ok: boolean; checks: Check[] }, lang: Lang = 'en'): string {
  const t = translate(lang);
  const width = Math.max(...checks.map((c) => c.name.length));
  const lines = checks.map((c) => {
    const mark = c.ok ? '✔' : c.required ? '✖' : '!';
    const info = c.ok ? c.detail : `${t(c.required ? 'doctor.required' : 'doctor.optional')}: ${c.hint}`;
    return `${mark} ${c.name.padEnd(width)}  ${info}`.trimEnd();
  });
  return [...lines, '', t(ok ? 'doctor.ok' : 'doctor.missing')].join('\n');
}
