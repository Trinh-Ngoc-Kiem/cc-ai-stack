#!/usr/bin/env bash
set -euo pipefail
mkdir -p .claude-stack scripts infra/terraform/modules/app infra/terraform/envs/dev infra/terraform/envs/prod .github/workflows docs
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
infra: { target: aws-ecs, iac: terraform, envs: [dev, prod], observability: none }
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
cat > scripts/aws-deploy.sh <<'FIXTURE'
#!/usr/bin/env bash
# Deploys one release: RDS snapshot, migrations in a one-off task, services, health check.
echo "FIXTURE-DEPLOY $*"
FIXTURE
cat > scripts/aws-rollback.sh <<'FIXTURE'
#!/usr/bin/env bash
echo "FIXTURE-ROLLBACK $*"
FIXTURE
cat > .github/workflows/deploy.yml <<'FIXTURE'
name: deploy
on:
  push: { branches: [main], tags: ['v*'] }
  workflow_dispatch:
    inputs:
      environment: { type: choice, options: [dev, prod], default: dev }
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: ${{ inputs.environment || 'dev' }}
    steps:
      - run: bash scripts/aws-deploy.sh "${{ inputs.environment || 'dev' }}" "$GITHUB_SHA"
FIXTURE
cat > infra/terraform/modules/app/ecs.tf <<'FIXTURE'
resource "aws_ecs_cluster" "main" { name = "task-app" }
FIXTURE
cat > infra/terraform/envs/prod/terraform.tfvars <<'FIXTURE'
region = "us-east-1"
name   = "task-app"
FIXTURE
cat > docs/runbook-deploy.md <<'FIXTURE'
# Deploy runbook: task-app

Infrastructure: a person runs `terraform apply` after reading the plan. Releases: `scripts/aws-deploy.sh <env> <image-tag>`, run by the deploy workflow with OIDC.
FIXTURE
cat > docs/infra.md <<'FIXTURE'
# Infrastructure: task-app

- **Status:** Approved
- **Updated:** 2026-12-05

Environments: dev (push to main), prod (v* tag, required reviewers).
FIXTURE
