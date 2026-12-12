#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: java
backend: { framework: spring-boot, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: hibernate, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: junit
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
{ "name": "api", "private": true, "scripts": { "test": "sh ./mvnw -q test jacoco:report jacoco:check", "test:e2e": "sh ./mvnw -q test-compile failsafe:integration-test failsafe:verify", "lint": "sh ./mvnw -q spotless:check", "typecheck": "sh ./mvnw -q test-compile" } }
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/pom.xml' <<'FIXTURE'
<project><modelVersion>4.0.0</modelVersion><parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>4.2.0</version></parent><groupId>com.example</groupId><artifactId>api</artifactId><version>0.0.0</version><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-data-jpa</artifactId></dependency><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc-test</artifactId><scope>test</scope></dependency></dependencies></project>
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/mvnw' <<'FIXTURE'
#!/bin/sh
# Maven wrapper (only-script)
FIXTURE
mkdir -p 'apps/api/src/test/java/com/example/api'
cat > 'apps/api/src/test/java/com/example/api/ApiIT.java' <<'FIXTURE'
// Runs with the e2e profile, which reads DATABASE_URL_TEST and refuses a name that does not end with "_test".
FIXTURE
cat > '.env.example' <<'FIXTURE'
DATABASE_URL=postgresql://app:app@localhost:5432/app
DATABASE_URL_TEST=postgresql://app:app@localhost:5433/app_test
FIXTURE
mkdir -p 'apps/web'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "scripts": { "test": "vitest run" } }
FIXTURE
