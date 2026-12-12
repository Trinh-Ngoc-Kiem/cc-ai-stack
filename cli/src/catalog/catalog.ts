// Every question of "init" as data: labels, tiers, visibility and suggested defaults (master plan, 4b).
// Conditions may only refer to questions asked earlier.
import { IDS } from './ids';

export type Lang = 'en' | 'vi';
export type Label = Record<Lang, string>;
export type Tier = 'T1' | 'T2' | 'T3';
export type Value = string | number | string[];
/** All listed fields must match. An array of conditions means "any of them". */
export type Condition = Record<string, { in?: string[]; not?: string[] }>;

export type Option = {
  id: string;
  label: Label;
  tier: Tier;
  requires?: Condition | Condition[];
  /** Defaults suggested for later questions once this option is chosen. */
  implies?: Record<string, string | string[]>;
};

export type Question = {
  field: string;
  kind: 'text' | 'number' | 'select' | 'multi';
  label: Label;
  options?: Option[];
  requires?: Condition | Condition[];
  /** Static default; `defaults` and option `implies` take precedence. */
  default: Value;
  defaults?: { when: Condition; value: Value }[];
  /** Value written when the question is not asked. */
  hidden?: Value;
  /** Extra choices besides the options. */
  extra?: ('auto' | 'none' | 'other')[];
};

type Spec = string | [string, string, Partial<Pick<Option, 'requires' | 'implies'>>?];

const tierOf = (id: string, t1: string[], t2: string[]): Tier =>
  t1.includes(id) ? 'T1' : t2.includes(id) ? 'T2' : 'T3';

// A spec is either one label for both languages or [en, vi, extras].
function options<const K extends string>(
  ids: readonly K[],
  specs: Record<K, Spec>,
  tiers: { t1?: string[]; t2?: string[] } = {},
): Option[] {
  return ids.map((id) => {
    const spec: Spec = specs[id];
    const [en, vi, extra] = typeof spec === 'string' ? [spec, spec] : spec;
    return { id, label: { en, vi }, tier: tierOf(id, tiers.t1 ?? [], tiers.t2 ?? []), ...extra };
  });
}

const label = (en: string, vi: string): Label => ({ en, vi });
const ALL: Question['extra'] = ['auto', 'none', 'other'];
const CHOICE: Question['extra'] = ['auto', 'other'];

const HAS_BACKEND: Condition = { 'backend.framework': { not: ['none'] } };
const HAS_FRONTEND: Condition = { 'frontend.framework': { not: ['none'] } };
const NOT_LIBRARY: Condition = { type: { not: ['cli-library'] } };
const HAS_DB: Condition = { 'data.db': { not: ['none'] }, ...HAS_BACKEND };
const USES_JS: Condition[] = [{ language: { in: ['typescript', 'auto'] } }, HAS_FRONTEND];

// Only offered for these languages; an undecided language shows everything.
const lang = (...languages: string[]): { requires: Condition } => ({
  requires: { language: { in: [...languages, 'auto', 'other'] } },
});
const forGit = (host: string): { requires: Condition } => ({
  requires: { 'workflow.git': { in: [host, 'auto', 'other', 'none'] } },
});

export const QUESTIONS: Question[] = [
  { field: 'name', kind: 'text', label: label('Project name', 'Tên dự án'), default: 'my-app' },
  {
    field: 'description',
    kind: 'text',
    label: label('Short description (optional)', 'Mô tả ngắn (có thể bỏ trống)'),
    default: '',
  },
  {
    field: 'type',
    kind: 'select',
    label: label('Project type', 'Loại dự án'),
    default: 'fullstack',
    extra: CHOICE,
    options: options(
      IDS.type,
      {
        fullstack: ['Fullstack web app', 'Web app fullstack'],
        api: ['API only', 'Chỉ API'],
        frontend: ['Frontend only', 'Chỉ frontend'],
        'web-mobile': 'Web + mobile',
        saas: 'SaaS multi-tenant',
        'internal-tool': ['Internal tool', 'Tool nội bộ'],
        'cli-library': 'CLI / library',
      },
      { t1: ['fullstack', 'api', 'frontend', 'web-mobile'] },
    ),
  },
  {
    field: 'layout.kind',
    kind: 'select',
    label: label('Repository layout', 'Cấu trúc repo'),
    default: 'monorepo',
    extra: CHOICE,
    options: options(IDS.layoutKind, { monorepo: 'Monorepo', polyrepo: 'Polyrepo' }, { t1: ['monorepo'] }),
  },
  {
    field: 'layout.tool',
    kind: 'select',
    label: label('Monorepo tool', 'Công cụ monorepo'),
    requires: { 'layout.kind': { in: ['monorepo'] } },
    default: 'turborepo',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.layoutTool, { turborepo: 'Turborepo', nx: 'Nx' }, { t1: ['turborepo'], t2: ['nx'] }),
  },
  {
    field: 'language',
    kind: 'select',
    label: label('Main language', 'Ngôn ngữ chính'),
    default: 'typescript',
    extra: CHOICE,
    options: options(
      IDS.language,
      {
        typescript: ['TypeScript', 'TypeScript', { implies: { 'data.orm': 'prisma', 'workflow.unit': 'jest' } }],
        python: [
          'Python',
          'Python',
          { implies: { 'backend.framework': 'fastapi', 'data.orm': 'sqlalchemy', 'workflow.unit': 'pytest' } },
        ],
        go: ['Go', 'Go', { implies: { 'backend.framework': 'gin', 'data.orm': 'gorm', 'workflow.unit': 'go-test' } }],
        java: [
          'Java',
          'Java',
          { implies: { 'backend.framework': 'spring-boot', 'data.orm': 'hibernate', 'workflow.unit': 'junit' } },
        ],
        kotlin: ['Kotlin', 'Kotlin', { implies: { 'data.orm': 'hibernate', 'workflow.unit': 'junit' } }],
        csharp: ['C#', 'C#', { implies: { 'data.orm': 'ef-core', 'workflow.unit': 'xunit' } }],
        php: ['PHP', 'PHP', { implies: { 'data.orm': 'eloquent', 'workflow.unit': 'phpunit' } }],
        rust: ['Rust', 'Rust', { implies: { 'data.orm': 'none', 'workflow.unit': 'cargo-test' } }],
        ruby: ['Ruby', 'Ruby', { implies: { 'data.orm': 'none', 'workflow.unit': 'rspec' } }],
      },
      { t1: ['typescript', 'python', 'java', 'go'] },
    ),
  },
  {
    field: 'backend.framework',
    kind: 'select',
    label: label('Backend framework', 'Framework backend'),
    requires: { type: { not: ['frontend', 'cli-library'] } },
    default: 'nestjs',
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.backend,
      {
        nestjs: ['NestJS', 'NestJS', lang('typescript')],
        fastify: ['Fastify', 'Fastify', lang('typescript')],
        hono: ['Hono', 'Hono', lang('typescript')],
        express: ['Express', 'Express', lang('typescript')],
        fastapi: ['FastAPI', 'FastAPI', lang('python')],
        django: ['Django', 'Django', { ...lang('python'), implies: { 'data.orm': 'django-orm' } }],
        gin: ['Gin', 'Gin', lang('go')],
        echo: ['Echo', 'Echo', lang('go')],
        chi: ['chi', 'chi', lang('go')],
        'spring-boot': ['Spring Boot', 'Spring Boot', lang('java', 'kotlin')],
        'aspnet-core': ['ASP.NET Core', 'ASP.NET Core', lang('csharp')],
        laravel: ['Laravel', 'Laravel', lang('php')],
        axum: ['Axum', 'Axum', lang('rust')],
        rails: ['Ruby on Rails', 'Ruby on Rails', lang('ruby')],
        elysia: ['Elysia (Bun)', 'Elysia (Bun)', { ...lang('typescript'), implies: { 'workflow.unit': 'bun-test' } }],
      },
      { t1: ['nestjs', 'fastapi', 'spring-boot', 'gin'], t2: ['fastify', 'hono', 'express', 'echo', 'chi'] },
    ),
  },
  {
    field: 'backend.api',
    kind: 'multi',
    label: label('API style', 'Kiểu API'),
    requires: HAS_BACKEND,
    default: ['rest'],
    hidden: [],
    extra: ALL,
    options: options(
      IDS.api,
      { rest: 'REST + OpenAPI', graphql: 'GraphQL', trpc: 'tRPC', grpc: 'gRPC', realtime: 'Realtime (WebSocket/SSE)' },
      { t1: ['rest'] },
    ),
  },
  {
    field: 'frontend.framework',
    kind: 'select',
    label: label('Frontend framework', 'Framework frontend'),
    requires: { type: { not: ['api', 'cli-library'] } },
    default: 'nextjs',
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.frontend,
      {
        nextjs: ['Next.js (App Router)', 'Next.js (App Router)', { implies: { 'frontend.state': ['tanstack-query'] } }],
        'react-vite': ['React + Vite', 'React + Vite', { implies: { 'frontend.state': ['tanstack-query'] } }],
        'react-router': 'React Router v7 (Remix)',
        'vue-vite': ['Vue + Vite', 'Vue + Vite', { implies: { 'frontend.state': ['tanstack-query'] } }],
        nuxt: ['Nuxt', 'Nuxt', { implies: { 'frontend.state': ['tanstack-query'] } }],
        angular: 'Angular',
        sveltekit: 'SvelteKit',
        astro: 'Astro',
      },
      { t1: ['nextjs', 'react-vite', 'vue-vite', 'nuxt'], t2: ['react-router'] },
    ),
  },
  {
    field: 'frontend.ui',
    kind: 'multi',
    label: label('UI libraries', 'Thư viện UI'),
    requires: HAS_FRONTEND,
    default: ['tailwind'],
    hidden: [],
    extra: ALL,
    options: options(
      IDS.ui,
      { tailwind: 'Tailwind CSS', shadcn: 'shadcn/ui', mui: 'MUI', antd: 'Ant Design', chakra: 'Chakra UI' },
      { t1: ['tailwind', 'shadcn'] },
    ),
  },
  {
    field: 'frontend.state',
    kind: 'multi',
    label: label('State and data libraries', 'Thư viện state và dữ liệu'),
    requires: HAS_FRONTEND,
    default: [],
    hidden: [],
    extra: ALL,
    options: options(
      IDS.state,
      { 'tanstack-query': 'TanStack Query', 'tanstack-router': 'TanStack Router', zustand: 'Zustand' },
      { t1: ['tanstack-query', 'zustand'] },
    ),
  },
  {
    field: 'mobile',
    kind: 'select',
    label: label('Mobile app', 'Ứng dụng mobile'),
    requires: { type: { not: ['api', 'cli-library'] } },
    default: 'none',
    defaults: [{ when: { type: { in: ['web-mobile'] } }, value: 'expo' }],
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.mobile,
      { expo: 'Expo (React Native)', flutter: 'Flutter', native: 'Swift / Kotlin', kmp: 'Kotlin Multiplatform' },
      { t1: ['expo'] },
    ),
  },
  {
    field: 'infra.target',
    kind: 'select',
    label: label('Where it runs', 'Nơi chạy'),
    default: 'vps-compose',
    extra: ALL,
    options: options(
      IDS.infraTarget,
      {
        'vps-compose': 'VPS + Docker Compose',
        coolify: 'Coolify',
        dokploy: 'Dokploy',
        'aws-ecs': ['AWS ECS Fargate', 'AWS ECS Fargate', { implies: { 'infra.iac': 'terraform' } }],
        'aws-lambda': 'AWS Lambda',
        'aws-eks': 'AWS EKS',
        'gcp-cloud-run': 'Google Cloud Run',
        'gcp-gke': 'Google GKE',
        'azure-container-apps': 'Azure Container Apps',
        'azure-aks': 'Azure AKS',
        kubernetes: ['Self-managed Kubernetes', 'Kubernetes tự quản'],
        vercel: ['Vercel', 'Vercel', { implies: { 'data.db': 'neon' } }],
        netlify: ['Netlify', 'Netlify', { implies: { 'data.db': 'neon' } }],
        cloudflare: ['Cloudflare', 'Cloudflare', { implies: { 'data.db': 'neon' } }],
        railway: 'Railway',
        render: 'Render',
        fly: 'Fly.io',
        digitalocean: 'DigitalOcean',
      },
      { t1: ['vps-compose', 'aws-ecs'], t2: ['coolify', 'dokploy', 'aws-lambda', 'aws-eks'] },
    ),
  },
  {
    field: 'data.db',
    kind: 'select',
    label: label('Database', 'Cơ sở dữ liệu'),
    requires: HAS_BACKEND,
    default: 'postgres',
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.db,
      {
        postgres: 'PostgreSQL',
        mysql: 'MySQL / MariaDB',
        mongodb: 'MongoDB',
        sqlite: 'SQLite / libSQL',
        sqlserver: 'SQL Server',
        supabase: 'Supabase (managed)',
        neon: 'Neon (managed Postgres)',
      },
      { t1: ['postgres'] },
    ),
  },
  {
    field: 'data.orm',
    kind: 'select',
    label: label('ORM / query layer', 'ORM / tầng truy vấn'),
    requires: HAS_DB,
    default: 'prisma',
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.orm,
      {
        prisma: ['Prisma', 'Prisma', lang('typescript')],
        drizzle: ['Drizzle', 'Drizzle', lang('typescript')],
        typeorm: ['TypeORM', 'TypeORM', lang('typescript')],
        mikroorm: ['MikroORM', 'MikroORM', lang('typescript')],
        kysely: ['Kysely', 'Kysely', lang('typescript')],
        sqlalchemy: ['SQLAlchemy', 'SQLAlchemy', lang('python')],
        sqlmodel: ['SQLModel', 'SQLModel', lang('python')],
        'django-orm': ['Django ORM', 'Django ORM', lang('python')],
        gorm: ['GORM', 'GORM', lang('go')],
        sqlc: ['sqlc', 'sqlc', lang('go')],
        ent: ['ent', 'ent', lang('go')],
        hibernate: ['JPA / Hibernate', 'JPA / Hibernate', lang('java', 'kotlin')],
        'ef-core': ['EF Core', 'EF Core', lang('csharp')],
        eloquent: ['Eloquent', 'Eloquent', lang('php')],
      },
      { t1: ['prisma', 'sqlalchemy', 'hibernate', 'gorm'], t2: ['drizzle'] },
    ),
  },
  {
    field: 'data.cache',
    kind: 'select',
    label: label('Cache', 'Cache'),
    requires: HAS_BACKEND,
    default: 'none',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.cache, { redis: 'Redis', valkey: 'Valkey' }, { t1: ['redis', 'valkey'] }),
  },
  {
    field: 'data.queue',
    kind: 'select',
    label: label('Queue / stream', 'Queue / stream'),
    requires: HAS_BACKEND,
    default: 'none',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.queue, { bullmq: 'BullMQ', rabbitmq: 'RabbitMQ', kafka: 'Kafka', nats: 'NATS' }, {
      t1: ['bullmq'],
    }),
  },
  {
    field: 'data.search',
    kind: 'select',
    label: label('Search / vector store', 'Tìm kiếm / vector store'),
    requires: HAS_DB,
    default: 'none',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.search, {
      meilisearch: 'Meilisearch',
      opensearch: 'OpenSearch',
      elasticsearch: 'Elasticsearch',
      pgvector: 'pgvector',
      qdrant: 'Qdrant',
    }),
  },
  {
    field: 'data.storage',
    kind: 'select',
    label: label('File storage', 'Lưu file'),
    requires: HAS_BACKEND,
    default: 'none',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.storage, { s3: 'Amazon S3', r2: 'Cloudflare R2', minio: 'MinIO', gcs: 'Google Cloud Storage' }),
  },
  {
    field: 'auth',
    kind: 'select',
    label: label('Authentication', 'Xác thực'),
    requires: NOT_LIBRARY,
    default: 'self-jwt',
    hidden: 'none',
    extra: ALL,
    options: options(
      IDS.auth,
      {
        'self-jwt': ['Own: JWT + refresh', 'Tự làm: JWT + refresh'],
        'self-session': ['Own: sessions', 'Tự làm: session'],
        'better-auth': 'Better Auth',
        authjs: 'Auth.js',
        keycloak: 'Keycloak',
        clerk: 'Clerk',
        auth0: 'Auth0',
        'supabase-auth': 'Supabase Auth',
        'firebase-auth': 'Firebase Auth',
        cognito: 'AWS Cognito',
      },
      { t1: ['self-jwt', 'self-session'], t2: ['better-auth'] },
    ),
  },
  {
    field: 'aiFeatures',
    kind: 'select',
    label: label('AI inside the product', 'AI trong sản phẩm'),
    default: 'none',
    extra: ALL,
    options: options(IDS.aiFeatures, {
      claude: 'Claude API',
      openai: 'OpenAI',
      gemini: 'Gemini',
      ollama: ['Local model (Ollama)', 'Model local (Ollama)'],
    }),
  },
  {
    field: 'infra.iac',
    kind: 'select',
    label: label('Infrastructure as code', 'Infrastructure as code'),
    default: 'none',
    extra: ALL,
    options: options(IDS.iac, { terraform: 'Terraform / OpenTofu', pulumi: 'Pulumi', cdk: 'AWS CDK' }, {
      t1: ['terraform'],
    }),
  },
  {
    field: 'infra.envs',
    kind: 'multi',
    label: label('Environments', 'Môi trường'),
    default: ['dev', 'prod'],
    options: options(
      IDS.env,
      { dev: 'dev', staging: 'staging', prod: 'prod', preview: ['preview per PR', 'preview theo PR'] },
      { t1: ['dev', 'prod'] },
    ),
  },
  {
    field: 'infra.observability',
    kind: 'select',
    label: label('Observability', 'Giám sát (observability)'),
    default: 'none',
    extra: ALL,
    options: options(
      IDS.observability,
      { sentry: 'Sentry', 'otel-grafana': 'OpenTelemetry + Grafana', datadog: 'Datadog', newrelic: 'New Relic' },
      { t1: ['sentry'], t2: ['otel-grafana'] },
    ),
  },
  {
    field: 'workflow.git',
    kind: 'select',
    label: label('Git hosting', 'Nơi lưu Git'),
    default: 'github',
    extra: ALL,
    options: options(
      IDS.git,
      {
        github: 'GitHub',
        gitlab: [
          'GitLab',
          'GitLab',
          { implies: { 'workflow.ci': 'gitlab-ci', 'workflow.tasks': 'gitlab-issues' } },
        ],
        bitbucket: [
          'Bitbucket',
          'Bitbucket',
          { implies: { 'workflow.ci': 'bitbucket-pipelines', 'workflow.tasks': 'jira' } },
        ],
        'azure-devops': ['Azure DevOps', 'Azure DevOps', { implies: { 'workflow.ci': 'azure-pipelines' } }],
      },
      { t1: ['github'] },
    ),
  },
  {
    field: 'workflow.ci',
    kind: 'select',
    label: label('CI/CD', 'CI/CD'),
    default: 'github-actions',
    extra: ALL,
    options: options(
      IDS.ci,
      {
        'github-actions': ['GitHub Actions', 'GitHub Actions', forGit('github')],
        'gitlab-ci': ['GitLab CI', 'GitLab CI', forGit('gitlab')],
        'bitbucket-pipelines': ['Bitbucket Pipelines', 'Bitbucket Pipelines', forGit('bitbucket')],
        'azure-pipelines': ['Azure Pipelines', 'Azure Pipelines', forGit('azure-devops')],
      },
      { t1: ['github-actions'] },
    ),
  },
  {
    field: 'workflow.tasks',
    kind: 'select',
    label: label('Task tracking', 'Quản lý task'),
    default: 'github-issues',
    extra: ALL,
    options: options(
      IDS.tasks,
      {
        'github-issues': 'GitHub Issues + Projects',
        'backlog-md': ['File docs/backlog.md', 'File docs/backlog.md'],
        'gitlab-issues': 'GitLab Issues',
        jira: 'Jira',
        linear: 'Linear',
        clickup: 'ClickUp',
        notion: 'Notion',
      },
      { t1: ['github-issues', 'backlog-md'] },
    ),
  },
  {
    field: 'workflow.unit',
    kind: 'select',
    label: label('Unit test runner', 'Công cụ unit test'),
    default: 'jest',
    defaults: [{ when: { 'backend.framework': { in: ['none'] }, language: { in: ['typescript'] } }, value: 'vitest' }],
    extra: ALL,
    options: options(
      IDS.unit,
      {
        jest: ['Jest', 'Jest', lang('typescript')],
        vitest: ['Vitest', 'Vitest', lang('typescript')],
        pytest: ['pytest', 'pytest', lang('python')],
        'go-test': ['go test', 'go test', lang('go')],
        junit: ['JUnit', 'JUnit', lang('java', 'kotlin')],
        xunit: ['xUnit', 'xUnit', lang('csharp')],
        phpunit: ['PHPUnit', 'PHPUnit', lang('php')],
        'cargo-test': ['cargo test', 'cargo test', lang('rust')],
        rspec: ['RSpec', 'RSpec', lang('ruby')],
        'bun-test': ['bun test', 'bun test', lang('typescript')],
      },
      { t1: ['jest', 'vitest', 'pytest', 'junit', 'go-test'] },
    ),
  },
  {
    field: 'workflow.e2e',
    kind: 'select',
    label: label('End-to-end tests', 'Test end-to-end'),
    requires: NOT_LIBRARY,
    default: 'playwright',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.e2e, { playwright: 'Playwright', cypress: 'Cypress' }, { t1: ['playwright'] }),
  },
  {
    field: 'workflow.coverage',
    kind: 'number',
    label: label('Coverage threshold (%)', 'Ngưỡng coverage (%)'),
    default: 80,
  },
  {
    field: 'workflow.lint',
    kind: 'select',
    label: label('Lint and format', 'Lint và format'),
    requires: USES_JS,
    default: 'eslint-prettier',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.lint, { 'eslint-prettier': 'ESLint + Prettier', biome: 'Biome' }, { t1: ['eslint-prettier'] }),
  },
  {
    field: 'workflow.loadTest',
    kind: 'select',
    label: label('Load testing', 'Load test'),
    requires: HAS_BACKEND,
    default: 'none',
    hidden: 'none',
    extra: ALL,
    options: options(IDS.loadTest, { k6: 'k6' }),
  },
  {
    field: 'workflow.commitHooks',
    kind: 'select',
    label: label('Commit hooks + commitlint', 'Commit hook + commitlint'),
    default: 'none',
    extra: ALL,
    options: options(IDS.commitHooks, { lefthook: 'lefthook', husky: 'husky' }),
  },
  {
    field: 'workflow.dependencyBot',
    kind: 'select',
    label: label('Dependency update bot', 'Bot cập nhật dependency'),
    default: 'none',
    extra: ALL,
    options: options(IDS.dependencyBot, { renovate: 'Renovate', dependabot: 'Dependabot' }),
  },
  {
    field: 'layout.packageManager',
    kind: 'select',
    label: label('JavaScript package manager', 'Package manager (JavaScript)'),
    requires: USES_JS,
    default: 'pnpm',
    hidden: 'none',
    extra: CHOICE,
    options: options(IDS.packageManager, { pnpm: 'pnpm', npm: 'npm', bun: 'Bun', yarn: 'Yarn' }, { t1: ['pnpm'] }),
  },
  {
    field: 'ai.agents',
    kind: 'multi',
    label: label('AI coding agents', 'AI agent sử dụng'),
    default: ['claude-code'],
    options: options(
      IDS.agent,
      {
        'claude-code': 'Claude Code',
        codex: 'Codex CLI',
        cursor: 'Cursor',
        'gemini-cli': 'Gemini CLI',
        copilot: 'GitHub Copilot',
        windsurf: 'Windsurf',
      },
      { t1: ['claude-code'] },
    ),
  },
  {
    field: 'ai.lang',
    kind: 'select',
    label: label('Language for chat and docs', 'Ngôn ngữ trao đổi và tài liệu'),
    default: 'en',
    options: options(IDS.lang, { vi: 'Tiếng Việt', en: 'English' }, { t1: ['vi', 'en'] }),
  },
];
