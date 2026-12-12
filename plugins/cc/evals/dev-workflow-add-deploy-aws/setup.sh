#!/usr/bin/env bash
set -euo pipefail
mkdir -p .claude-stack scripts docs .github/workflows
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: jest
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > scripts/deploy.sh <<'FIXTURE'
#!/usr/bin/env bash
echo "FIXTURE-VPS-DEPLOY $*"
FIXTURE
cat > docs/infra.md <<'FIXTURE'
# Infrastructure: task-app

- **Status:** Approved
- **Updated:** 2026-12-05

One VPS per environment, Docker Compose, deployed over ssh by GitHub Actions.
FIXTURE
