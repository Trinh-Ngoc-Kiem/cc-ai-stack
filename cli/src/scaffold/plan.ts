// Decides, from the manifest alone, whether a tested stack pack covers the project and what will run.
import { readAsset } from '../assets-dir';
import type { Manifest } from '../manifest/schema';

export type Step = { app: 'api' | 'web'; command: string; args: string[] };

export type Plan = {
  /** Fields whose value has no tested pack; scaffolding refuses when this is not empty. */
  unsupported: string[];
  steps: Step[];
  packs: string[];
  /** Declared choices the base code does not include yet. */
  later: string[];
};

export const versions = (): Record<string, string> => JSON.parse(readAsset('stacks/versions.json'));

/** The NestJS schematics have the narrowest range: ^22.22.3 || ^24.15.0 || >=26. */
export function nodeSatisfies(version: string): boolean {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (major === 22) return minor > 22 || (minor === 22 && patch >= 3);
  if (major === 24) return minor >= 15;
  return major >= 26;
}

const WEB_PACKS: Record<string, string> = { nextjs: 'ts-nextjs', 'react-vite': 'ts-react-vite' };

export function planScaffold(manifest: Manifest): Plan {
  const { layout, backend, frontend, data, workflow } = manifest;
  const required: [string, unknown, string[]][] = [
    ['type', manifest.type, ['fullstack']],
    ['layout.kind', layout.kind, ['monorepo']],
    ['layout.tool', layout.tool, ['turborepo']],
    ['layout.packageManager', layout.packageManager, ['pnpm']],
    ['language', manifest.language, ['typescript']],
    ['backend.framework', backend.framework, ['nestjs']],
    ['backend.api', backend.api.join(', '), ['rest']],
    ['frontend.framework', frontend.framework, Object.keys(WEB_PACKS)],
    ['data.db', data.db, ['postgres']],
    ['data.orm', data.orm, ['prisma']],
    ['workflow.unit', workflow.unit, ['jest']],
    ['workflow.e2e', workflow.e2e, ['playwright']],
    ['workflow.lint', workflow.lint, ['eslint-prettier']],
  ];
  const unsupported = required
    .filter(([, value, allowed]) => !allowed.includes(String(value)))
    .map(([field, value]) => `${field} = ${String(value) || '(empty)'}`);

  const github = workflow.git === 'github' && workflow.ci === 'github-actions';
  // The deploy pipeline is only tested for one target; others keep the local compose file and the disabled deploy.yml.
  const vps = manifest.infra.target === 'vps-compose';
  const optional: [string, string[]][] = [
    ['auth', [manifest.auth]],
    ['data.cache', [data.cache]],
    ['data.queue', [data.queue]],
    ['data.search', [data.search]],
    ['data.storage', [data.storage]],
    ['frontend.ui', frontend.ui.filter((id) => id !== 'tailwind' || frontend.framework !== 'nextjs')],
    ['frontend.state', frontend.state.filter((id) => id !== 'tanstack-query')],
    ['mobile', [manifest.mobile]],
    ['aiFeatures', [manifest.aiFeatures]],
    ['infra.target (no deploy pipeline is generated)', vps ? [] : [manifest.infra.target]],
    ['infra.iac', [manifest.infra.iac]],
    ['infra.observability', [manifest.infra.observability]],
    ['workflow.ci', github ? [] : [workflow.ci]],
    ['workflow.loadTest', [workflow.loadTest]],
    ['workflow.commitHooks', [workflow.commitHooks]],
    ['workflow.dependencyBot', [workflow.dependencyBot]],
  ];
  const later = optional.flatMap(([field, values]) => {
    const declared = values.filter((value) => value !== 'none');
    return declared.length ? [`${field}: ${declared.join(', ')}`] : [];
  });

  const pinned = versions();
  const npx = (app: Step['app'], name: string, args: string[]): Step => ({
    app,
    command: 'npx',
    args: ['-y', `${name}@${pinned[name]}`, ...args],
  });
  const web =
    frontend.framework === 'react-vite'
      ? npx('web', 'create-vite', ['web', '--template', 'react-ts', '--eslint', '--no-immediate', '--no-interactive'])
      : npx('web', 'create-next-app', [
          'web', '--ts', '--tailwind', '--eslint', '--app', '--src-dir', '--import-alias', '@/*',
          '--use-pnpm', '--skip-install', '--disable-git', '--no-agents-md', '--yes',
        ]);

  return {
    unsupported,
    later,
    steps: [
      npx('api', '@nestjs/cli', [
        'new', 'api', '--type', 'cjs', '--package-manager', 'pnpm', '--skip-install', '--skip-git',
        '--skip-skills', '--no-observe', '--no-interactive',
      ]),
      web,
    ],
    // Order matters: later packs add to what earlier ones wrote.
    packs: [
      'monorepo-turbo',
      'ts-nestjs',
      'pg-prisma',
      WEB_PACKS[frontend.framework] ?? 'ts-nextjs',
      'web-common',
      'infra-vps-compose',
      ...(vps ? ['deploy-vps-compose'] : []),
      ...(github ? ['ci-github'] : []),
      ...(github && vps ? ['deploy-github-vps'] : []),
    ],
  };
}
