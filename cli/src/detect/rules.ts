// Detection rules as data (master plan, section 4c). Supporting a new signal means adding a row.
export type Confidence = 'high' | 'medium' | 'low';

export type Rule = {
  field: string;
  id: string;
  /** Any of these dependencies. */
  deps?: string[];
  /** Every one of these dependencies, in the same package. */
  all?: string[];
  /** A path that exists. */
  file?: RegExp;
  /** A path whose content matches. */
  content?: [RegExp, RegExp];
  confidence?: Confidence;
};

type Extra = Omit<Rule, 'field' | 'id' | 'deps'>;
const dep = (field: string, id: string, ...deps: string[]): Rule => ({ field, id, deps });
const file = (field: string, id: string, pattern: RegExp, extra: Extra = {}): Rule => ({ field, id, file: pattern, ...extra });
const text = (field: string, id: string, path: RegExp, pattern: RegExp, extra: Extra = {}): Rule => ({
  field,
  id,
  content: [path, pattern],
  ...extra,
});

// File names, matched at any depth.
const COMPOSE = /(^|\/)(docker-)?compose[\w.-]*\.ya?ml$/;
const BUILD = /(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/;
const CSPROJ = /\.csproj$/;
const PRISMA = /(^|\/)schema\.prisma$/;
const named = (names: string): RegExp => new RegExp(`(^|/)(${names})$`);

const image = (field: string, id: string, name: string): Rule =>
  text(field, id, COMPOSE, new RegExp(`image:[ \\t]{0,10}["']?(?:[\\w.:-]{1,100}/){0,5}${name}\\b`), { confidence: 'medium' });
const provider = (id: string, name: string): Rule =>
  text('data.db', id, PRISMA, new RegExp(`datasource[^}]{0,500}?provider\\s{0,10}=\\s{0,10}"${name}"`));
const driver = (id: string, ...deps: string[]): Rule => ({ field: 'data.db', id, deps, confidence: 'medium' });

export const RULES: Rule[] = [
  dep('backend.framework', 'nestjs', '@nestjs/core'),
  dep('backend.framework', 'fastify', 'fastify'),
  dep('backend.framework', 'hono', 'hono'),
  dep('backend.framework', 'express', 'express'),
  dep('backend.framework', 'elysia', 'elysia'),
  dep('backend.framework', 'fastapi', 'fastapi'),
  dep('backend.framework', 'django', 'django'),
  file('backend.framework', 'django', named('manage\\.py'), { confidence: 'medium' }),
  dep('backend.framework', 'gin', 'github.com/gin-gonic/gin'),
  dep('backend.framework', 'echo', 'github.com/labstack/echo'),
  dep('backend.framework', 'chi', 'github.com/go-chi/chi'),
  text('backend.framework', 'spring-boot', BUILD, /spring-boot|org\.springframework\.boot/),
  text('backend.framework', 'aspnet-core', CSPROJ, /Microsoft\.NET\.Sdk\.Web|Microsoft\.AspNetCore/),
  dep('backend.framework', 'laravel', 'laravel/framework'),
  dep('backend.framework', 'axum', 'axum'),
  dep('backend.framework', 'rails', 'rails'),

  dep('frontend.framework', 'nextjs', 'next'),
  dep('frontend.framework', 'nuxt', 'nuxt'),
  file('frontend.framework', 'nuxt', named('nuxt\\.config\\.(js|mjs|ts)')),
  dep('frontend.framework', 'angular', '@angular/core'),
  dep('frontend.framework', 'sveltekit', '@sveltejs/kit'),
  dep('frontend.framework', 'astro', 'astro'),
  dep('frontend.framework', 'react-router', '@react-router/dev'),
  { field: 'frontend.framework', id: 'react-vite', all: ['react', 'vite'] },
  { field: 'frontend.framework', id: 'vue-vite', all: ['vue', 'vite'] },

  dep('mobile', 'expo', 'expo', 'expo-router'),
  file('mobile', 'expo', named('eas\\.json'), { confidence: 'medium' }),
  // "app.json" alone is not enough: other platforms use that name too.
  text('mobile', 'expo', named('app\\.json'), /"expo"\s{0,10}:/, { confidence: 'medium' }),
  text('mobile', 'expo', named('app\\.config\\.(js|ts)'), /ExpoConfig|['"]expo\/config['"]/, { confidence: 'medium' }),
  text('mobile', 'flutter', named('pubspec\\.yaml'), /sdk:\s*flutter/),

  dep('backend.api', 'graphql', 'graphql', '@nestjs/graphql', 'strawberry-graphql'),
  dep('backend.api', 'trpc', '@trpc/server'),
  dep('backend.api', 'grpc', '@grpc/grpc-js', 'grpcio', 'google.golang.org/grpc'),
  dep('backend.api', 'realtime', 'socket.io', 'ws', '@nestjs/websockets'),

  dep('frontend.ui', 'tailwind', 'tailwindcss'),
  file('frontend.ui', 'shadcn', named('components\\.json'), { confidence: 'medium' }),
  dep('frontend.ui', 'mui', '@mui/material'),
  dep('frontend.ui', 'antd', 'antd'),
  dep('frontend.ui', 'chakra', '@chakra-ui/react'),
  dep('frontend.state', 'tanstack-query', '@tanstack/react-query', '@tanstack/vue-query'),
  dep('frontend.state', 'tanstack-router', '@tanstack/react-router'),
  dep('frontend.state', 'zustand', 'zustand'),

  dep('data.orm', 'prisma', 'prisma', '@prisma/client'),
  file('data.orm', 'prisma', PRISMA),
  dep('data.orm', 'drizzle', 'drizzle-orm'),
  file('data.orm', 'drizzle', /(^|\/)drizzle\.config\.\w+$/),
  dep('data.orm', 'typeorm', 'typeorm'),
  file('data.orm', 'typeorm', /(^|\/)ormconfig\.\w+$/),
  dep('data.orm', 'mikroorm', '@mikro-orm/core'),
  dep('data.orm', 'kysely', 'kysely'),
  dep('data.orm', 'sqlalchemy', 'sqlalchemy'),
  file('data.orm', 'sqlalchemy', named('alembic\\.ini'), { confidence: 'medium' }),
  dep('data.orm', 'sqlmodel', 'sqlmodel'),
  dep('data.orm', 'django-orm', 'django'),
  dep('data.orm', 'eloquent', 'laravel/framework'),
  dep('data.orm', 'gorm', 'gorm.io/gorm'),
  dep('data.orm', 'ent', 'entgo.io/ent'),
  file('data.orm', 'sqlc', named('sqlc\\.ya?ml')),
  text('data.orm', 'hibernate', BUILD, /hibernate|starter-data-jpa/),
  text('data.orm', 'ef-core', CSPROJ, /Microsoft\.EntityFrameworkCore/),

  provider('postgres', 'postgresql'),
  provider('mysql', 'mysql'),
  provider('mongodb', 'mongodb'),
  provider('sqlite', 'sqlite'),
  provider('sqlserver', 'sqlserver'),
  image('data.db', 'postgres', 'postgres'),
  image('data.db', 'mysql', '(mysql|mariadb)'),
  image('data.db', 'mongodb', 'mongo'),
  driver('postgres', 'pg', 'postgres', 'asyncpg', 'psycopg', 'psycopg2', 'psycopg2-binary', 'github.com/jackc/pgx'),
  driver('mysql', 'mysql2', 'mysqlclient', 'pymysql'),
  driver('mongodb', 'mongoose', 'mongodb', 'pymongo', 'motor'),
  driver('sqlite', 'better-sqlite3', 'sqlite3'),

  dep('data.cache', 'redis', 'redis', 'ioredis'),
  image('data.cache', 'redis', 'redis'),
  image('data.cache', 'valkey', 'valkey'),
  dep('data.queue', 'bullmq', 'bullmq', '@nestjs/bullmq'),
  dep('data.queue', 'rabbitmq', 'amqplib', 'pika'),
  image('data.queue', 'rabbitmq', 'rabbitmq'),
  dep('data.queue', 'kafka', 'kafkajs', 'confluent-kafka'),
  dep('data.queue', 'nats', 'nats'),
  dep('data.search', 'meilisearch', 'meilisearch'),
  dep('data.search', 'elasticsearch', '@elastic/elasticsearch', 'elasticsearch'),
  dep('data.search', 'opensearch', '@opensearch-project/opensearch'),
  dep('data.search', 'qdrant', '@qdrant/js-client-rest', 'qdrant-client'),
  dep('data.search', 'pgvector', 'pgvector'),
  dep('data.storage', 's3', '@aws-sdk/client-s3', 'boto3'),
  dep('data.storage', 'minio', 'minio'),
  dep('data.storage', 'gcs', '@google-cloud/storage', 'google-cloud-storage'),

  dep('auth', 'authjs', 'next-auth', '@auth/core'),
  dep('auth', 'better-auth', 'better-auth'),
  dep('auth', 'clerk', '@clerk/nextjs', '@clerk/clerk-react', '@clerk/backend'),
  dep('auth', 'auth0', 'auth0', '@auth0/auth0-react', '@auth0/nextjs-auth0'),
  dep('auth', 'supabase-auth', '@supabase/auth-helpers-nextjs', '@supabase/ssr'),
  dep('auth', 'keycloak', 'keycloak-js', 'keycloak-connect'),
  { field: 'auth', id: 'self-jwt', deps: ['@nestjs/jwt', 'passport-jwt', 'jsonwebtoken', 'pyjwt'], confidence: 'medium' },
  { field: 'auth', id: 'self-session', deps: ['express-session'], confidence: 'medium' },

  dep('aiFeatures', 'claude', '@anthropic-ai/sdk', 'anthropic'),
  dep('aiFeatures', 'openai', 'openai'),
  dep('aiFeatures', 'gemini', '@google/genai', 'google-genai'),
  dep('aiFeatures', 'ollama', 'ollama'),

  file('infra.target', 'vercel', named('vercel\\.json')),
  file('infra.target', 'netlify', named('netlify\\.toml')),
  file('infra.target', 'cloudflare', named('wrangler\\.(toml|jsonc?)')),
  file('infra.target', 'fly', named('fly\\.toml')),
  file('infra.target', 'render', named('render\\.yaml')),
  file('infra.target', 'railway', named('railway\\.(toml|json)')),
  file('infra.target', 'kubernetes', /(^|\/)(k8s|helm|charts)\//, { confidence: 'medium' }),
  file('infra.iac', 'terraform', /\.tf$/),
  text('infra.target', 'aws-ecs', /\.tf$/, /resource\s{1,10}"aws_ecs_service"/, { confidence: 'medium' }),
  file('infra.iac', 'pulumi', named('Pulumi\\.ya?ml')),
  file('infra.iac', 'cdk', named('cdk\\.json')),
  dep('infra.observability', 'sentry', '@sentry/node', '@sentry/nextjs', '@sentry/react', '@sentry/vue', '@sentry/nuxt', '@sentry/nestjs', 'sentry-sdk'),
  dep('infra.observability', 'otel-grafana', '@opentelemetry/sdk-node', 'opentelemetry-sdk'),
  dep('infra.observability', 'datadog', 'dd-trace', 'ddtrace'),
  dep('infra.observability', 'newrelic', 'newrelic'),

  file('workflow.ci', 'github-actions', /^\.github\/workflows\/[^/]+\.ya?ml$/),
  file('workflow.ci', 'gitlab-ci', /^\.gitlab-ci\.yml$/),
  file('workflow.ci', 'bitbucket-pipelines', /^bitbucket-pipelines\.yml$/),
  file('workflow.ci', 'azure-pipelines', /^azure-pipelines\.yml$/),

  dep('workflow.unit', 'jest', 'jest'),
  file('workflow.unit', 'jest', /(^|\/)jest\.config\.\w+$/),
  dep('workflow.unit', 'vitest', 'vitest'),
  file('workflow.unit', 'vitest', /(^|\/)vitest\.config\.\w+$/),
  dep('workflow.unit', 'pytest', 'pytest'),
  file('workflow.unit', 'pytest', named('pytest\\.ini|conftest\\.py')),
  text('workflow.unit', 'pytest', named('pyproject\\.toml'), /\[tool\.pytest/),
  file('workflow.unit', 'go-test', /_test\.go$/),
  // Spring Boot 4 splits the test starter by module: spring-boot-starter-webmvc-test.
  text('workflow.unit', 'junit', BUILD, /junit|starter(-[a-z]+)*-test/),
  file('workflow.unit', 'junit', /(^|\/)src\/test\/java\/.*Tests?\.java$/),
  text('workflow.unit', 'xunit', CSPROJ, /xunit/),
  dep('workflow.unit', 'phpunit', 'phpunit/phpunit'),
  dep('workflow.unit', 'rspec', 'rspec', 'rspec-rails'),

  dep('workflow.e2e', 'playwright', '@playwright/test', 'pytest-playwright'),
  file('workflow.e2e', 'playwright', /(^|\/)playwright\.config\.\w+$/),
  dep('workflow.e2e', 'cypress', 'cypress'),
  file('workflow.e2e', 'cypress', /(^|\/)cypress\.config\.\w+$/),
  file('workflow.loadTest', 'k6', /(^|\/)k6\//, { confidence: 'medium' }),

  dep('workflow.lint', 'eslint-prettier', 'eslint', 'prettier'),
  file('workflow.lint', 'eslint-prettier', /(^|\/)(eslint\.config\.\w+|\.eslintrc(\.\w+)?|\.prettierrc(\.\w+)?)$/),
  dep('workflow.lint', 'biome', '@biomejs/biome'),
  file('workflow.lint', 'biome', named('biome\\.jsonc?')),
  dep('workflow.commitHooks', 'husky', 'husky'),
  file('workflow.commitHooks', 'husky', /^\.husky\//),
  dep('workflow.commitHooks', 'lefthook', 'lefthook'),
  file('workflow.commitHooks', 'lefthook', named('\\.?lefthook\\.ya?ml')),
  file('workflow.dependencyBot', 'renovate', /^(\.github\/)?(renovate\.json5?|\.renovaterc(\.json)?)$/),
  file('workflow.dependencyBot', 'dependabot', /^\.github\/dependabot\.ya?ml$/),

  file('layout.tool', 'turborepo', /^turbo\.json$/),
  file('layout.tool', 'nx', /^nx\.json$/),
  file('layout.packageManager', 'pnpm', named('pnpm-lock\\.yaml')),
  file('layout.packageManager', 'npm', named('package-lock\\.json')),
  file('layout.packageManager', 'yarn', named('yarn\\.lock')),
  file('layout.packageManager', 'bun', named('bun\\.lockb?')),
];

/** A framework built on another one hides it when both are declared by the same package. */
export const SUPERSEDES: Record<string, string[]> = {
  nestjs: ['express', 'fastify'],
  nextjs: ['react-vite'],
  'react-router': ['react-vite'],
  astro: ['react-vite', 'vue-vite'],
  nuxt: ['vue-vite'],
  sqlmodel: ['sqlalchemy'],
};

/** Stacks outside the catalog, recognised only to describe them. */
export const OTHER_STACKS: [RegExp, string][] = [
  [named('project\\.godot'), 'Godot'],
  [named('mix\\.exs'), 'Elixir'],
  [named('Package\\.swift'), 'Swift'],
  [named('build\\.sbt'), 'Scala'],
  [named('CMakeLists\\.txt'), 'C/C++'],
];

export const AGENT_FILES: [RegExp, string | undefined][] = [
  [/^(CLAUDE\.md|\.claude\/.+)$/, 'claude-code'],
  [/^(\.cursorrules|\.cursor\/rules\/.+)$/, 'cursor'],
  [/^\.github\/copilot-instructions\.md$/, 'copilot'],
  [/^\.windsurf(rules|\/rules\/.+)$/, 'windsurf'],
  [/^GEMINI\.md$/, 'gemini-cli'],
  // Read by several agents, so it names none of them.
  [/^AGENTS\.md$/, undefined],
];
