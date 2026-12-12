// Decides, from the manifest alone, whether a tested stack pack covers the project and what will run.
import { readAsset } from '../assets-dir';
import type { Manifest } from '../manifest/schema';
import { BACKENDS, MOBILES, TARGETS, WEBS, type Generator } from './stacks';

export type Step = { app: 'api' | 'web' | 'mobile'; command: string; args: string[] };

export type Plan = {
  /** Fields whose value has no tested pack; scaffolding refuses when this is not empty. */
  unsupported: string[];
  steps: Step[];
  /** Run after the packs, in the same directory as the generators. */
  postSteps: Step[];
  packs: string[];
  /** Placeholder values that depend on the chosen stacks. */
  values: Record<string, string>;
  /** Declared choices the base code does not include yet. */
  later: string[];
  /** Command of the mobile release workflow, when one is generated. */
  releaseCommand?: string;
};

export const versions = (): Record<string, string> => JSON.parse(readAsset('stacks/versions.json'));

/** Every pinned tool as a placeholder: "uv" is UV_VERSION, "eas-cli" is EAS_CLI_VERSION. Scoped npm packages have none. */
export const versionValues = (pinned: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(pinned)
      .filter(([name]) => /^[a-z][a-z0-9-]*$/.test(name))
      .map(([name, version]) => [`${name.toUpperCase().replaceAll('-', '_')}_VERSION`, version]),
  );

/** The NestJS schematics have the narrowest range: ^22.22.3 || ^24.15.0 || >=26. */
export function nodeSatisfies(version: string): boolean {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (major === 22) return minor > 22 || (minor === 22 && patch >= 3);
  if (major === 24) return minor >= 15;
  return major >= 26;
}

/** Wiring of the DSNs into the local stack and the image builds; every value is empty without Sentry. */
function sentryValues(enabled: boolean, variable: string): Record<string, string> {
  const wiring = {
    ENV_SENTRY: `\n\n# Error reporting (Sentry). Empty disables it.\nSENTRY_DSN=\n# Built into the web bundle. "docker compose build" reads it here; for "pnpm build", export it in the shell.\n${variable}=`,
    API_COMPOSE_ENV: '\n      SENTRY_DSN: ${SENTRY_DSN:-}',
    WEB_COMPOSE_ENV: '\n    environment:\n      SENTRY_DSN: ${SENTRY_DSN:-}',
    WEB_COMPOSE_ARGS: `, args: { ${variable}: '\${${variable}:-}' }`,
    WEB_BUILD_ENV: `ARG ${variable}\nENV ${variable}=$${variable}\n`,
    WEB_BUILD_ARGS: `\n          build-args: ${variable}=\${{ vars.${variable} }}`,
  };
  return enabled ? wiring : Object.fromEntries(Object.keys(wiring).map((key) => [key, '']));
}

/** Wiring of CORS_ORIGINS into the local stack. The production compose file never receives it. */
function corsValues(enabled: boolean): { ENV_CORS: string; API_COMPOSE_ENV: string } {
  if (!enabled) return { ENV_CORS: '', API_COMPOSE_ENV: '' };
  return {
    ENV_CORS: '\n\n# Browser origins allowed to call the API directly, comma separated. Only Expo web in development needs it\n# (http://localhost:8081); a native app does not use CORS. Empty disables it.\nCORS_ORIGINS=',
    API_COMPOSE_ENV: '\n      CORS_ORIGINS: ${CORS_ORIGINS:-}',
  };
}

/** A YAML flow list of quoted words as a Terraform list. A value a backend forgot stays empty: its own placeholder reports it. */
const hclList = (yaml: string | undefined): string => (yaml ?? '').replaceAll("'", '"');

export function planScaffold(manifest: Manifest): Plan {
  const { layout, backend, frontend, data, workflow } = manifest;
  // An untested framework still gets the other fields checked, against NestJS and Next.js.
  const api = BACKENDS[backend.framework] ?? BACKENDS.nestjs!;
  const web = WEBS[frontend.framework] ?? WEBS.nextjs!;
  const mobile = MOBILES[manifest.mobile];
  const webMobile = manifest.type === 'web-mobile';
  const target = TARGETS[manifest.infra.target];
  const required: [string, unknown, string[]][] = [
    ['type', manifest.type, ['fullstack', 'web-mobile']],
    ['layout.kind', layout.kind, ['monorepo']],
    ['layout.tool', layout.tool, ['turborepo']],
    ['layout.packageManager', layout.packageManager, ['pnpm']],
    ['language', manifest.language, [api.language]],
    ['backend.framework', backend.framework, Object.keys(BACKENDS)],
    ['backend.api', backend.api.join(', '), ['rest']],
    ['frontend.framework', frontend.framework, Object.keys(WEBS)],
    ['mobile', manifest.mobile, webMobile ? Object.keys(MOBILES) : ['none', ...Object.keys(MOBILES)]],
    ['data.db', data.db, ['postgres']],
    ['data.orm', data.orm, [api.orm]],
    ['workflow.unit', workflow.unit, [api.unit]],
    ['workflow.e2e', workflow.e2e, ['playwright']],
    ['workflow.lint', workflow.lint, ['eslint-prettier']],
  ];
  // A target tied to one IaC tool has no tested pipeline for another one.
  if (target?.requiresIac) required.push(['infra.iac', manifest.infra.iac, [target.requiresIac]]);
  const unsupported = required
    .filter(([, value, allowed]) => !allowed.includes(String(value)))
    .map(([field, value, allowed]) => {
      const hint = field === 'mobile' && webMobile && value === 'none' ? ', or set type: fullstack' : '';
      return `${field} = ${String(value) || '(empty)'} (tested: ${allowed.join(', ')}${hint})`;
    });

  const github = workflow.git === 'github' && workflow.ci === 'github-actions';
  // The deploy pipeline is only tested for the targets of TARGETS; others keep the local compose file and the disabled deploy.yml.
  const sentry = manifest.infra.observability === 'sentry';
  const optional: [string, string[]][] = [
    ['auth', [manifest.auth]],
    ['data.cache', [data.cache]],
    ['data.queue', [data.queue]],
    ['data.search', [data.search]],
    ['data.storage', [data.storage]],
    ['frontend.ui', frontend.ui.filter((id) => id !== 'tailwind' || frontend.framework !== 'nextjs')],
    ['frontend.state', frontend.state.filter((id) => id !== 'tanstack-query')],
    ['aiFeatures', [manifest.aiFeatures]],
    ['infra.target (no deploy pipeline is generated)', target ? [] : [manifest.infra.target]],
    ['infra.iac', target?.requiresIac ? [] : [manifest.infra.iac]],
    ['infra.observability', sentry ? [] : [manifest.infra.observability]],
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
  const versionNumbers = versionValues(pinned);
  const sentryWiring = sentryValues(sentry, web.sentry.dsnVariable);
  const cors = corsValues(Boolean(mobile));
  const npx = (app: Step['app'], { name, args }: Generator): Step => ({
    app,
    command: 'npx',
    args: ['-y', `${name}@${pinned[name]}`, ...args.map((arg) => (arg.endsWith('@') ? `${arg}${pinned[arg.slice(0, -1)]}` : arg))],
  });

  const release = github ? mobile?.release : undefined;

  return {
    unsupported,
    later,
    releaseCommand: release?.command,
    steps: [...api.generators.map((g) => npx('api', g)), npx('web', web.generator), ...(mobile ? [npx('mobile', mobile.generator)] : [])],
    postSteps: api.postSteps.map((step) => ({ app: 'api', ...step })),
    values: {
      // Backend values may themselves name a pinned version (uv, Java, Go).
      ...Object.fromEntries(
        Object.entries(api.values).map(([key, value]) => [key, value.replace(/__([A-Z][A-Z_]*_VERSION)__/g, (whole, name: string) => versionNumbers[name] ?? whole)]),
      ),
      ...versionNumbers,
      // The same commands as a Terraform list, for the ECS task definitions.
      API_COMMAND_HCL: hclList(api.values.API_COMMAND),
      MIGRATE_COMMAND_HCL: hclList(api.values.MIGRATE_COMMAND),
      WEB_PRETTIER_IGNORES: web.ignores?.prettier ?? '',
      WEB_DOCKER_IGNORES: web.ignores?.docker ?? '',
      TEST_RUNNER: api.testRunner,
      WEB_CONTAINER_PORT: web.port,
      ...sentryWiring,
      ENV_CORS: cors.ENV_CORS,
      API_COMPOSE_ENV: `${sentryWiring.API_COMPOSE_ENV ?? ''}${cors.API_COMPOSE_ENV}`,
      ...(sentry ? api.sentry.values : {}),
      ...mobile?.values(manifest.name),
      ...(mobile ? Object.fromEntries(Object.entries(mobile.sentry.values).map(([key, value]) => [key, sentry ? value : ''])) : {}),
      ALLOW_BUILDS: `${web.allowBuilds ?? ''}${sentry ? (mobile?.sentry.values.ALLOW_BUILDS ?? '') : ''}`,
    },
    // Order matters: later packs add to what earlier ones wrote.
    packs: [
      'monorepo-turbo',
      ...api.packs,
      ...(mobile ? [api.cors] : []),
      web.pack,
      'web-e2e',
      web.common,
      ...(mobile ? [mobile.pack] : []),
      'infra-vps-compose',
      ...(sentry ? [api.sentry.pack, web.sentry.pack, ...(mobile ? [mobile.sentry.pack] : [])] : []),
      ...(target?.packs ?? []),
      ...(github ? ['ci-github'] : []),
      ...(github ? (target?.githubPacks ?? []) : []),
      ...(release ? [release.pack] : []),
    ],
  };
}
