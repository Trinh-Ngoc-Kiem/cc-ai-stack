#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: go
backend: { framework: gin, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: gorm, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: go-test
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
{ "name": "api", "private": true, "scripts": { "test": "go test -coverprofile=coverage.out ./... && sh scripts/coverage.sh", "test:e2e": "go test -tags e2e -count=1 -p 1 ./...", "lint": "test -z \"$(gofmt -l .)\" && go tool staticcheck -tags e2e ./...", "typecheck": "go vet ./... && go vet -tags e2e ./..." } }
FIXTURE
cat > 'apps/api/go.mod' <<'FIXTURE'
module api

go 1.27.5

require (
	github.com/gin-gonic/gin v1.12.0
	gorm.io/gorm v1.31.2
)
FIXTURE
mkdir -p 'apps/api/internal/app'
cat > 'apps/api/internal/app/e2e_test.go' <<'FIXTURE'
//go:build e2e

package app

// Runs against DATABASE_URL_TEST and refuses a name that does not end with "_test".
FIXTURE
cat > '.env.example' <<'FIXTURE'
DATABASE_URL=postgresql://app:app@localhost:5432/app
DATABASE_URL_TEST=postgresql://app:app@localhost:5433/app_test
FIXTURE
mkdir -p 'apps/web'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "scripts": { "test": "vitest run" } }
FIXTURE
