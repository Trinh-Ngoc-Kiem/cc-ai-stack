// The tested stack packs. Adding a stack means adding an entry here and its overlays; plan.ts holds no stack names.

/** An official generator, run with npx at the version pinned in assets/stacks/versions.json. */
export type Generator = { name: string; args: string[] };

export type BackendPack = {
  language: string;
  orm: string;
  unit: string;
  generators: Generator[];
  /** Applied in this order, each over what the earlier ones wrote. */
  packs: string[];
  /** Placeholders that shared packs leave to the backend. */
  values: {
    /** Command of the one-off "migrate" service in docker-compose.prod.yml, as a YAML list. */
    MIGRATE_COMMAND: string;
    /** Extra steps of the generated CI after the Node setup; each starts with a newline. */
    CI_BACKEND_SETUP: string;
  };
};

export type WebPack = {
  generator: Generator;
  pack: string;
  /** Port the web container listens on. */
  port: string;
};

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
    packs: ['ts-nestjs', 'pg-prisma'],
    values: {
      MIGRATE_COMMAND: "['node_modules/.bin/prisma', 'migrate', 'deploy']",
      CI_BACKEND_SETUP: '',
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
    port: '3000',
  },
  'react-vite': {
    generator: { name: 'create-vite', args: ['web', '--template', 'react-ts', '--eslint', '--no-immediate', '--no-interactive'] },
    pack: 'ts-react-vite',
    port: '80',
  },
};
