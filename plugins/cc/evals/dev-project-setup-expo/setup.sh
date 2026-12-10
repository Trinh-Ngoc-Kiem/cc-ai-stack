#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: web-mobile
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: expo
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
cat > 'CLAUDE.md' <<'FIXTURE'
# task-app

A small task tracker.
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "dev": "turbo run dev", "test": "turbo run test", "lint": "turbo run lint", "typecheck": "turbo run typecheck", "build": "turbo run build" } }
FIXTURE
cat > 'pnpm-workspace.yaml' <<'FIXTURE'
packages:
  - apps/*
FIXTURE
mkdir -p 'apps/mobile'
cat > 'apps/mobile/package.json' <<'FIXTURE'
{ "name": "mobile", "private": true, "main": "expo-router/entry", "scripts": { "dev": "expo start", "lint": "expo lint", "typecheck": "tsc --noEmit", "test": "jest --coverage", "build": "expo export --platform android --platform ios" }, "dependencies": { "expo": "~58.0.0", "expo-router": "~58.0.0" }, "devDependencies": { "jest-expo": "~58.0.0", "@testing-library/react-native": "14.1.1" } }
FIXTURE
mkdir -p 'apps/mobile'
cat > 'apps/mobile/app.json' <<'FIXTURE'
{ "expo": { "name": "task-app", "slug": "task-app", "ios": { "bundleIdentifier": "com.example.taskapp" }, "android": { "package": "com.example.taskapp" } } }
FIXTURE
mkdir -p 'apps/web'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "scripts": { "test": "vitest run" }, "dependencies": { "next": "16.5.1" } }
FIXTURE
