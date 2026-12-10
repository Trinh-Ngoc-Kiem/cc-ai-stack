#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: python
backend: { framework: fastapi, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: sqlalchemy, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: pytest
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > 'CLAUDE.md' <<'FIXTURE'
# task-app

A small task tracker.
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "test": "turbo run test", "test:e2e": "pnpm --filter api test:e2e", "lint": "turbo run lint", "typecheck": "turbo run typecheck" } }
FIXTURE
cat > 'pnpm-workspace.yaml' <<'FIXTURE'
packages:
  - apps/*
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/package.json' <<'FIXTURE'
{ "name": "api", "private": true, "scripts": { "test": "uv run pytest tests/unit --cov", "test:e2e": "uv run pytest tests/e2e", "lint": "uv run ruff check .", "typecheck": "uv run mypy" } }
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/pyproject.toml' <<'FIXTURE'
[project]
name = "api"
version = "0.0.0"
requires-python = ">=3.13"
dependencies = ["fastapi==0.166.0", "sqlalchemy==2.1.10", "alembic==1.20.1"]

[dependency-groups]
dev = ["pytest==9.2.0", "ruff==0.17.6", "mypy==2.4.1"]
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/uv.lock' <<'FIXTURE'
version = 1
FIXTURE
mkdir -p 'apps/api/tests/e2e'
cat > 'apps/api/tests/e2e/conftest.py' <<'FIXTURE'
# Refuses a database whose name does not end with "_test", then truncates it.
FIXTURE
cat > '.env.example' <<'FIXTURE'
DATABASE_URL=postgresql://app:app@localhost:5432/app
DATABASE_URL_TEST=postgresql://app:app@localhost:5433/app_test
FIXTURE
mkdir -p 'apps/web'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "scripts": { "test": "vitest run" } }
FIXTURE
