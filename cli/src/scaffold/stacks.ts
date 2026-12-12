// The tested stack packs. Adding a stack means adding an entry here and its overlays; plan.ts holds no stack names.

/**
 * An official generator, run with npx at the version pinned in assets/stacks/versions.json.
 * An argument ending in "@" is pinned from that file too, e.g. a template package.
 */
export type Generator = { name: string; args: string[] };

export type BackendPack = {
  language: string;
  orm: string;
  unit: string;
  generators: Generator[];
  /** Name of the test runner, for the commands recorded in CLAUDE.md. */
  testRunner: string;
  /** Run after the packs are applied, from the "apps" directory: they need files the packs wrote. */
  postSteps: { command: string; args: string[] }[];
  /** Applied in this order, each over what the earlier ones wrote. */
  packs: string[];
  /** Added with a mobile app: lets the Expo web build call the API from another origin in development. */
  cors: string;
  /** Added when the project reports errors to Sentry; "values" fills the placeholders that pack relies on. */
  sentry: { pack: string; values: Record<string, string> };
  /** Placeholders that shared packs leave to the backend. */
  values: {
    /** Command of the one-off "migrate" service in docker-compose.prod.yml, as a YAML list. */
    MIGRATE_COMMAND: string;
    /** Command of the "api" service in docker-compose.prod.yml, as a YAML list. */
    API_COMMAND: string;
    /** Extra lines of the root .prettierignore; each starts with a newline. */
    PRETTIER_IGNORES: string;
    /** Extra lines of the root .dockerignore; each starts with a newline. */
    DOCKER_IGNORES: string;
    /** Extra steps of the generated CI after the Node setup; each starts with a newline. */
    CI_BACKEND_SETUP: string;
    /** Memory of the api task on AWS, in MiB: a JVM needs more than the other runtimes. */
    API_MEMORY: string;
    /** Extra line of the api dependency file (pyproject.toml, pom.xml); filled by "sentry.values", empty otherwise. */
    API_SENTRY_DEPENDENCY: string;
  };
};

export type WebPack = {
  generator: Generator;
  pack: string;
  /** Items screen and its tests, shared by the frameworks of one UI library. */
  common: string;
  sentry: {
    pack: string;
    /** Environment variable holding the DSN that is built into the web bundle. */
    dsnVariable: string;
  };
  /** Port the web container listens on. */
  port: string;
  /** Extra "allowBuilds" lines of pnpm-workspace.yaml; each starts with a newline. */
  allowBuilds?: string;
  /** Extra lines of the root .prettierignore and .dockerignore for build output; each starts with a newline. */
  ignores?: { prettier: string; docker: string };
};

export type MobilePack = {
  generator: Generator;
  pack: string;
  /** Added when the project runs its CI on GitHub Actions: builds for the stores, started by hand. */
  release: { pack: string; command: string };
  /** Added when the project reports errors to Sentry; "values" fills the placeholders of the mobile pack, empty otherwise. */
  sentry: { pack: string; values: Record<string, string> };
  /** Placeholders the mobile overlays need; they depend on the project name. */
  values: (name: string) => Record<string, string>;
};

// A Java keyword cannot be a segment of an Android package name.
const JAVA_KEYWORDS = new Set(
  ('abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import ' +
    'instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while').split(' '),
);

/** Usable as a segment of an iOS bundle id and an Android package, and as a URL scheme. */
export function appIdentifier(name: string): string {
  const letters = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return /^[a-z]/.test(letters) && !JAVA_KEYWORDS.has(letters) ? letters : `app${letters}`;
}

export const BACKENDS: Record<string, BackendPack> = {
  nestjs: {
    language: 'typescript',
    orm: 'prisma',
    unit: 'jest',
    generators: [
      {
        name: '@nestjs/cli',
        args: [
          'new', 'api', '--type', 'cjs', '--package-manager', 'pnpm', '--skip-install', '--skip-git',
          '--skip-skills', '--no-observe', '--no-interactive',
        ],
      },
    ],
    testRunner: 'Jest',
    postSteps: [],
    packs: ['ts-nestjs', 'pg-prisma'],
    cors: 'cors-nestjs',
    sentry: { pack: 'sentry-nestjs', values: {} },
    values: {
      API_MEMORY: '512',
      MIGRATE_COMMAND: "['node_modules/.bin/prisma', 'migrate', 'deploy']",
      API_COMMAND: "['node', 'dist/main']",
      PRETTIER_IGNORES: '',
      DOCKER_IGNORES: '',
      CI_BACKEND_SETUP: '',
      API_SENTRY_DEPENDENCY: '',
    },
  },
  fastapi: {
    language: 'python',
    orm: 'sqlalchemy',
    unit: 'pytest',
    // There is no official generator: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'pytest',
    postSteps: [{ command: 'uv', args: ['lock', '--directory', 'api'] }],
    packs: ['py-fastapi', 'pg-sqlalchemy'],
    cors: 'cors-fastapi',
    sentry: { pack: 'sentry-fastapi', values: { API_SENTRY_DEPENDENCY: '\n  "sentry-sdk[fastapi]==3.0.2",' } },
    values: {
      API_SENTRY_DEPENDENCY: '',
      API_MEMORY: '512',
      MIGRATE_COMMAND: "['alembic', 'upgrade', 'head']",
      API_COMMAND: "['python', 'src/serve.py']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/.venv\n**/__pycache__\n**/.mypy_cache\n**/.ruff_cache\n**/.pytest_cache',
      CI_BACKEND_SETUP: [
        '',
        // setup-uv publishes no major tag, so the release is pinned by commit.
        '      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2',
        '        with:',
        "          version: '__UV_VERSION__'",
        '          enable-cache: true',
      ].join('\n'),
    },
  },
  'spring-boot': {
    language: 'java',
    orm: 'hibernate',
    unit: 'junit',
    // There is no official generator that can be pinned: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'JUnit',
    // Maven has no lockfile to create.
    postSteps: [],
    packs: ['java-spring', 'pg-jpa-flyway'],
    cors: 'cors-spring',
    sentry: { pack: 'sentry-spring', values: { API_SENTRY_DEPENDENCY: '\n    <dependency>\n      <groupId>io.sentry</groupId>\n      <artifactId>sentry-spring-boot-4</artifactId>\n      <version>8.68.0</version>\n    </dependency>' } },
    values: {
      API_SENTRY_DEPENDENCY: '',
      // The JVM and the Service Connect proxy do not fit 512 MiB.
      API_MEMORY: '1024',
      // Flyway runs as its own step (profile "migrate"), never when the application starts.
      MIGRATE_COMMAND: "['java', '-jar', 'app.jar', '--spring.profiles.active=migrate']",
      API_COMMAND: "['java', '-jar', 'app.jar']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/target',
      CI_BACKEND_SETUP: [
        '',
        '      - uses: actions/setup-java@v6',
        '        with:',
        '          distribution: temurin',
        "          java-version: '__JAVA_VERSION__'",
        '          cache: maven',
      ].join('\n'),
    },
  },
  gin: {
    language: 'go',
    orm: 'gorm',
    unit: 'go-test',
    // There is no official generator: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'go test',
    // Writes go.sum, and the entries of the Sentry packages when they were added.
    postSteps: [{ command: 'go', args: ['-C', 'api', 'mod', 'tidy'] }],
    packs: ['go-gin', 'pg-gorm-goose'],
    cors: 'cors-gin',
    sentry: {
      pack: 'sentry-gin',
      values: { API_SENTRY_DEPENDENCY: '\n\tgithub.com/getsentry/sentry-go v0.50.1\n\tgithub.com/getsentry/sentry-go/gin v0.50.1' },
    },
    values: {
      API_SENTRY_DEPENDENCY: '',
      API_MEMORY: '512',
      // goose runs as its own step ("api migrate"), never when the server starts.
      MIGRATE_COMMAND: "['/app/api', 'migrate']",
      API_COMMAND: "['/app/api', 'serve']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/bin\n**/coverage.out\n**/coverage.filtered.out',
      CI_BACKEND_SETUP: [
        '',
        '      - uses: actions/setup-go@v6',
        '        with:',
        '          go-version-file: apps/api/go.mod',
        '          cache-dependency-path: apps/api/go.sum',
      ].join('\n'),
    },
  },
};

export const WEBS: Record<string, WebPack> = {
  nextjs: {
    generator: {
      name: 'create-next-app',
      args: [
        'web', '--ts', '--tailwind', '--eslint', '--app', '--src-dir', '--import-alias', '@/*',
        '--use-pnpm', '--skip-install', '--disable-git', '--no-agents-md', '--yes',
      ],
    },
    pack: 'ts-nextjs',
    common: 'web-common',
    sentry: { pack: 'sentry-nextjs', dsnVariable: 'NEXT_PUBLIC_SENTRY_DSN' },
    port: '3000',
  },
  'react-vite': {
    generator: { name: 'create-vite', args: ['web', '--template', 'react-ts', '--eslint', '--no-immediate', '--no-interactive'] },
    pack: 'ts-react-vite',
    common: 'web-common',
    sentry: { pack: 'sentry-react-vite', dsnVariable: 'VITE_SENTRY_DSN' },
    port: '80',
  },
  'vue-vite': {
    // Without a router and a store; the pack drops the extra linter and the dev tools.
    generator: { name: 'create-vue', args: ['web', '--ts', '--eslint', '--vitest', '--bare'] },
    pack: 'ts-vue-vite',
    common: 'web-common-vue',
    sentry: { pack: 'sentry-vue', dsnVariable: 'VITE_SENTRY_DSN' },
    port: '80',
    // It only switches between Vue 2 and 3, and Vue 3 is what it ships with.
    allowBuilds: "\n  # Only needed for Vue 2.\n  vue-demi: false",
  },
  nuxt: {
    // No extra modules: the pack adds what the tests and the lint need.
    generator: {
      name: 'create-nuxt',
      args: ['web', '--template', 'minimal', '--packageManager', 'pnpm', '--no-install', '--no-gitInit', '--no-shell', '-M', ''],
    },
    pack: 'ts-nuxt',
    common: 'web-common-vue',
    sentry: { pack: 'sentry-nuxt', dsnVariable: 'NUXT_PUBLIC_SENTRY_DSN' },
    port: '3000',
    allowBuilds: "\n  # Only needed for Vue 2.\n  vue-demi: false\n  # Ships prebuilt binaries.\n  esbuild: false",
    ignores: { prettier: '\n.nuxt\n.output', docker: '\n**/.nuxt\n**/.output' },
  },
};

export const MOBILES: Record<string, MobilePack> = {
  expo: {
    // The template is the official default one (Expo Router), pinned like the generator.
    generator: { name: 'create-expo-app', args: ['mobile', '--template', 'expo-template-default@', '--no-install', '--no-agents-md', '--yes'] },
    pack: 'ts-expo',
    sentry: {
      pack: 'sentry-expo',
      values: {
        // Source maps are not uploaded, so the binary of the Sentry CLI is not needed.
        ALLOW_BUILDS: "\n  # Source maps are not uploaded.\n  '@sentry/cli': false",
        MOBILE_JEST_REQUIRE: "const { transformIgnorePatterns } = require('jest-expo/jest-preset');\n\n",
        // The preset transpiles only @sentry/react-native; its @sentry dependencies ship ES modules too.
        MOBILE_JEST: "\n  transformIgnorePatterns: transformIgnorePatterns.map((pattern) => pattern.replace('@sentry/react-native', '@sentry/')),",
        MOBILE_ENV_SENTRY: '\n# Error reporting (Sentry). Empty disables it.\nEXPO_PUBLIC_SENTRY_DSN=\n',
        MOBILE_README_SENTRY: [
          '',
          '',
          '## Error reporting (Sentry)',
          '',
          'Set `EXPO_PUBLIC_SENTRY_DSN` in `.env` for development and in the `env` of a profile in `eas.json` for EAS builds. Without it nothing is sent. It is built into the app, so changing it needs a new build.',
          '',
          'Source maps are not uploaded: stack traces of a release build stay minified. Native crashes are only captured in a development or EAS build, not in Expo Go.',
        ].join('\n'),
      },
    },
    release: { pack: 'eas-github', command: 'mobile build `gh workflow run mobile-release.yml -f profile=preview` (store builds: `profile=production`; submitting is manual)' },
    values: (name) => ({
      APP_ID: `com.example.${appIdentifier(name)}`,
      APP_SCHEME: appIdentifier(name),
      // Kept to letters, digits and "-", as in a URL.
      APP_SLUG: name.replace(/[._]/g, '-'),
    }),
  },
};

/** What a deploy target adds to the project. A target missing from TARGETS has no tested pipeline. */
export type DeployTarget = {
  /** Set when the target works with one infrastructure-as-code tool only: any other value is unsupported. */
  requiresIac?: string;
  /** Applied after the local compose pack, in this order. */
  packs: string[];
  /** Added when the project runs its CI on GitHub Actions: the deploy workflow and its script. */
  githubPacks: string[];
  /** Files of this target that are written once per environment, from stacks/<pack>/env. */
  envPack?: string;
};

export const TARGETS: Record<string, DeployTarget> = {
  'vps-compose': { packs: ['deploy-vps-compose'], githubPacks: ['deploy-github-vps'] },
  'aws-ecs': { requiresIac: 'terraform', packs: ['infra-aws-terraform'], githubPacks: ['deploy-github-aws'], envPack: 'infra-aws-terraform' },
};
